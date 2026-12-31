/* js/pc/import/main.js — 画像の取り込みから結果までの画面（W2。UmaStar の③で使う）
 * 登録の形は js/pc/README.md。部品は model.js（画面に触らない処理）と view.js（画面の部品）。UmaExam の画面も同じ2つを読む。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	let parts = null;
	UmaPc.screen('import', {
		async mount(ctx) {
			await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js']);
			const view = UmaPc.imp.view;
			const model = UmaPc.imp.createModel(ctx.bridge);
			const main = view.h('div', { class: 'main2' });
			const side = view.h('aside', { class: 'side' });
			ctx.top.append(view.h('b', { class: 'title' }, '画像を選ぶ'));
			ctx.body.append(view.h('div', { class: 'flow' }, main, side));
			const slots = view.slots(main, model, ctx.shell, {});
			const runBox = view.runBox(side, model);
			const stitchHost = view.h('section', { class: 'stitch' });
			side.append(stitchHost);
			const stitch = view.stitch(stitchHost, model, ctx.shell, {
				settings: () => [
					view.seg([[3, '3列'], [2, '2列']], model.cols(), (n) => { model.setCols(n); }, 'wide'),
					view.h('div', { class: 'lr' }, view.h('span', {}, '入れる人'), view.seg([[3, '3人'], [2, '親と祖1'], [1, '親だけ']], model.personsEffective(), (n) => model.setPersons(n), 'wide'))
				]
			});
			const update = () => { slots.update(); runBox(); stitch.update(); };
			model.onChange(update);
			parts = update;
			update();
		},
		refresh() { if (parts) parts(); }
	});
})();
