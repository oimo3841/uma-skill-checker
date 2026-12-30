// js/pc/import/model.js（画面に触らない処理）の、消す・元に戻すの確かめ。今のページの関数は、同じ形の代わりを置く。
import vm from 'node:vm';

export default ({ check, read }) => {
	const UmaPc = {};
	const window = { UmaPc };
	vm.runInNewContext(read('js/pc/import/model.js'), { window, document: { body: null, getElementById: () => null }, setTimeout, clearTimeout, setInterval, clearInterval });

	const persons = [0, 1, 2, 3, 4, 5].map(() => ({ files: [] }));
	const pageUndo = [];
	const names = {
		persons, pageUndo, busyBtnId: null, stitchInProgress: false, videoBusy: false,
		addPersonFiles: (k, list) => persons[k].files.push(...list),
		removePersonImage: (k, i) => persons[k].files.splice(i, 1),
		clearPersonSet: (s) => [0, 1, 2].forEach((r) => { persons[s * 3 + r].files = []; }),
		performPageUndo: () => pageUndo.pop()()
	};
	const model = UmaPc.imp.createModel({ get: (n) => names[n], has: (n) => n in names });
	const state = () => persons.map((p) => p.files.join('')).join('|');

	model.add(0, ['a', 'b']);
	model.add(4, ['c']);
	const undoOne = model.removePerson(0);
	check(state() === '||||c|', '1人分の画像を消す', state());
	undoOne();
	check(state() === 'ab||||c|', '消した画像を戻す', state());
	check(model.removePerson(1) === null && model.clearSet(0) !== null, '画像の無い人は何もしない');
	model.add(0, ['a']);
	const undoSet = model.clearSet(1);
	model.add(3, ['d']);
	undoSet();
	check(persons[4].files.join('') === 'c' && persons[3].files.join('') === 'd', 'セットをクリア→戻す（あとから足した画像は残す）', state());

	// 動画から入れたセットは、今の画面の「元に戻す」を使う
	let called = false;
	const clear = names.clearPersonSet;
	names.clearPersonSet = (s) => { clear(s); pageUndo.push(() => { called = true; }); };
	model.clearSet(1)();
	check(called, 'ページの「元に戻す」に積まれたときは、そちらで戻す');

	names.busyBtnId = 'process-btn';
	check(model.add(0, ['x']) === false && model.removePerson(0) === null, '読み取り中は画像を変えない');
	names.busyBtnId = null;
};
