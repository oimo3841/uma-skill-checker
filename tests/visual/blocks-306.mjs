// T306（2026-12-23）の検査。UmaStar OCR の処理中に画像を足した・消した・入れ替えたとき、その回の読み取り・結合・Deck へ渡す画像の印が、
// どれも「押した時の画像」だけを使い、終わったあとに今ある「やり直し」の案内が出る（条件と証拠は T305 の報告の「処理中に足した・消した画像」）。
//  (1) OCR処理＋画像結合: 足す・消す・空の枠・親Bセット・クリア・順番の入れ替え × 起きる時（準備中・読み取り中・因子の読み取り中・結合の直前・結合中）
//  (2) 「画像を結合する（OCRしない）」と「画像を更新」
//  (3) 動画から入れた人: 処理中に足しても、動画のずれで組み立てる。③には古い画像を出さない。取り込みの自動の結合の途中で足すと、③に案内が出る
//  (4) 手で付けた色
// run-smoke.mjs の末尾から register306() で呼ばれる（`npm run test:visual -- --only=T306`）。
import { SYNTH } from './blocks-80.mjs';
import { pickVideo } from './lib/video-entry.mjs';
import { reloadReady } from './lib/page-ready.mjs';

export async function register306({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const J = JSON.stringify;
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const ids = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'uma-skill-deck-skills.json'), 'utf8')).skills.slice(0, 12).map((s) => s.id);
	const DATA = { schemaVersion: 2, records: [], customSkills: [], templates: [{ templateId: 'tpl_t306', name: 'T306', skillIds: ids, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }] };

	/** 開いて、因子セットを選び、読み取りと1人分の結合を作り物に差し替える。どの画像を読んだか・結合したかを __t に残す */
	const open = async ({ video = false } = {}) => {
		const o = await openPage(browser, base, 'special.html', { width: 1280, height: 900 }, DATA);
		const page = o.page;
		if (video) {
			await page.evaluate(() => { localStorage.setItem('umaSkillDeck:stepTab', '2'); localStorage.setItem('uma-special-upload-mode', 'video'); });
			await reloadReady(page);
		}
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		await page.evaluate(() => { deckTemplateManager.openEditor('tpl_t306'); });
		await page.waitForFunction(() => deckMode && deckScope && deckScope.skillIds.length > 0 && skillList.length > 0);
		await page.evaluate(() => {
			selectStepTab(2);
			window.UmaOcrPool = null;
			const names = (files) => files.map((f) => f.name.replace('.png', '')).join('+');
			const T = window.__t = { read: {}, top: [], green: [], stitch: {}, at: null, fn: null };
			// at … 起きる時。その場所を最初に通ったときに1回だけ fn を呼ぶ
			T.hit = (at) => { if (T.at === at && T.fn) { const fn = T.fn; T.fn = null; fn(); T.fired = true; } };
			T.reset = () => { T.read = {}; T.top = []; T.green = []; T.stitch = {}; T.fired = false; };
			window.Tesseract = { createWorker: async () => { T.hit('準備中'); return { loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {} }; } };
			processPersonImages = async (worker, files, label) => {
				T.hit('読み取り中:' + label);
				T.read[label] = names(files);
				return { lines: files.length ? [{ text: skillList[0], stars: 2, starsReliable: true, rowKey: '0:0' }] : [], skipped: [], warned: [], geometry: files.map(() => null) };
			};
			readGreenFactor = async (worker, files) => { T.green.push(names(files)); return null; };
			readTopBlueRed = async (worker, files) => { T.hit('因子の読み取り中'); T.top.push(names(files)); return null; };
			const ris = runImageStitching;
			runImageStitching = function () { T.hit('結合の直前'); return ris.apply(this, arguments); };
			const draw = (files) => { const c = document.createElement('canvas'); c.width = 600; c.height = 300 + files.length * 100; const x = c.getContext('2d'); x.fillStyle = '#f0f0f0'; x.fillRect(0, 0, c.width, c.height); c._stitchWarnings = []; c._sourcePlacements = []; return c; };
			stitchOnePerson = async (files, label) => { T.hit('結合中:' + label); T.stitch[label] = names(files); return draw(files); };
			T.file = (n) => new File([n], n + '.png', { type: 'image/png' });
			T.set = (lists) => { persons.forEach((p, i) => { p.files = (lists[i] || []).map(T.file); p.video = null; }); [0, 1, 2, 3, 4, 5].forEach(renderPersonImageList); updateProcessBtn(); };
			T.now = () => persons.map((p) => names(p.files)).join('|');
			T.look = () => {
				const note = document.getElementById('stitch-refresh-note'), btn = document.getElementById('stitch-refresh-btn');
				return { state: stitchRefreshState(), note: note ? !note.hidden : null, dis: btn ? btn.disabled : null, imgs: document.querySelectorAll('#stitch-result-content img').length, err: document.querySelectorAll('#stitch-result-content .stitch-err').length, busy: !!busyBtnId, badge: document.getElementById('image-count-badge').textContent };
			};
			T.out = () => {
				const by = (o) => PERSON_LABELS.map((l) => o[l] || '').join('|');
				return Object.assign({ read: by(T.read), stitch: by(T.stitch), top: T.top.join('|'), green: T.green.join('|'), found: personResults.map((r) => (r ? 1 : 0)).join(''), img: [0, 1, 2, 3, 4, 5].map((i) => (deckAlphaImgOf(i) ? 1 : 0)).join(''), now: T.now(), fired: !!T.fired }, T.look());
			};
		});
		return o;
	};

	// 始める前の画像: 親A 2枚・祖A1 2枚（祖A2 は空）・親B 1枚
	const START = { 0: ['a1', 'a2'], 1: ['b1', 'b2'], 3: ['d1'] };
	const CASES = [
		['何も変えない', '読み取り中:祖1', null, false],
		['準備中に親の画像を足す', '準備中', () => addPersonFiles(0, [__t.file('x')]), true],
		['読み取り中に親の画像を足す', '読み取り中:祖1', () => addPersonFiles(0, [__t.file('x')]), true],
		['結合の直前に親の画像を足す', '結合の直前', () => addPersonFiles(0, [__t.file('x')]), true],
		['結合中に、これから結合する人の画像を足す', '結合中:親', () => addPersonFiles(1, [__t.file('x')]), true],
		['空の枠（祖2）に1枚だけ足す', '因子の読み取り中', () => addPersonFiles(2, [__t.file('x')]), true],
		['親の1枚目を消す', '因子の読み取り中', () => removePersonImage(0, 0), true],
		['祖1の画像を全部消す', '因子の読み取り中', () => { removePersonImage(1, 0); removePersonImage(1, 0); }, true],
		['親Aセットをクリアする', '読み取り中:祖1', () => clearPersonSet(0), true],
		['親Bセットの画像を足す', '読み取り中:祖1', () => addPersonFiles(3, [__t.file('x')]), true],
		['順番を入れ替える', '読み取り中:祖1', () => { persons[0].files.reverse(); renderPersonImageList(0); updateProcessBtn(); }, true],
		['足して、処理中に消して元に戻す', '準備中', () => { addPersonFiles(0, [__t.file('x')]); removePersonImage(0, 2); }, false],
	];
	await block('T306(1) UmaStar: 処理中に画像を足す・消す・入れ替えても、読み取り・結合・Deck の画像の印は押した時の画像だけ。変えたときだけ「やり直し」の案内が出て、やり直すと新しい画像を読む', async () => {
		const { ctx, page, errors } = await open();
		const labels = await page.evaluate(() => PERSON_LABELS.slice());
		// 上の「親」「祖1」は親Aセットの人の名前に置き換える
		const at = (s) => s.replace(':親', ':' + labels[0]).replace(':祖1', ':' + labels[1]);
		for (const [name, when, act, changed] of CASES) {
			const r = await page.evaluate(async ({ lists, at, act }) => {
				__t.reset(); __t.set(lists); __t.at = at; __t.fn = act ? new Function('return (' + act + ')()') : () => {};
				const before = __t.now();
				await processImagesAndStitch();
				const first = __t.out();
				__t.reset(); __t.at = null;
				await processImagesAndStitch();
				return { before, first, again: __t.out() };
			}, { lists: START, at: at(when), act: act ? act.toString() : null });
			const t = 'T306(1) ' + name + ': ', f = r.first;
			assert(r.before === 'a1+a2|b1+b2||d1||' && f.fired && (f.now !== r.before) === changed, t + '前提: 処理中に1回だけ画像が変わる', { before: r.before, now: f.now, fired: f.fired });
			assert(f.read === r.before && f.stitch === r.before, t + '読んだ画像と結合した画像は、どちらも押した時の画像', { read: f.read, stitch: f.stitch });
			assert(f.top === 'a1+a2|b1+b2|d1' && f.green === 'a1+a2|b1+b2|d1', t + '因子を読む画像も、押した時の画像', { top: f.top, green: f.green });
			assert(f.found === '110100' && f.img === '110100', t + 'Deck へ渡す画像の印は、読んだ3人に付く', { found: f.found, img: f.img });
			assert(f.imgs === 2 && f.err === 0 && !f.busy, t + '結合画像は親Aセットと親Bセットの2枚・失敗の帯は無い', f);
			assert(f.state === (changed ? 'stale' : 'same') && f.note === changed && f.dis === true, t + (changed ? '「やり直し」の案内が出る' : '案内は出ない'), f);
			const again = r.again;
			assert(again.read === f.now && again.stitch === f.now && again.state !== 'stale' && !again.note, t + 'もう一度押すと、今の画像を読み、案内は消える', again);
		}
		assert(jsErrors(errors).length === 0, 'T306(1) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T306(2) UmaStar: 「画像を結合する（OCRしない）」と「画像を更新」も、押した時の画像だけで作る。処理中に祖の画像を消しても「入れる人」は減らない', async () => {
		const { ctx, page, errors } = await open();
		const r = await page.evaluate(async (lists) => {
			const out = {};
			const go = async (key, at, fn, run) => { __t.reset(); __t.at = at; __t.fn = fn; await run(); out[key] = __t.out(); };
			__t.set(lists);
			await go('plain', '結合中:' + PERSON_LABELS[0], () => addPersonFiles(1, [__t.file('x')]), () => runImageStitching());
			__t.set(lists);
			await go('gone', '結合中:' + PERSON_LABELS[0], () => { removePersonImage(1, 0); removePersonImage(1, 0); }, () => runImageStitching());
			// 判定と結合 → 設定を変えて「画像を更新」 → 更新している間に足す
			__t.set(lists);
			await processImagesAndStitch();
			setStitchPart('title', !stitchParts.title);
			out.ready = stitchRefreshState();
			await go('refresh', '結合中:' + PERSON_LABELS[0], () => addPersonFiles(1, [__t.file('x')]), () => refreshStitchedImages());
			return out;
		}, START);
		const all = 'a1+a2|b1+b2||d1||';
		for (const k of ['plain', 'gone', 'refresh']) {
			assert(r[k].fired && r[k].now !== all && r[k].stitch === all, 'T306(2) ' + k + ': 結合したのは押した時の画像', r[k]);
			assert(r[k].state === 'stale' && r[k].note && r[k].dis, 'T306(2) ' + k + ': 「やり直し」の案内が出る', r[k]);
		}
		assert(r.ready === 'ready', 'T306(2) 前提: 設定を変えると「画像を更新」が押せる', r.ready);
		assert(jsErrors(errors).length === 0, 'T306(2) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T306(3) UmaStar: 動画から入れた人は、処理中に画像を足しても動画のずれで組み立てる・③に古い画像を出さない。取り込みの自動の結合の途中で足すと③に案内が出る', async () => {
		const { ctx, page, errors } = await open({ video: true });
		await page.addScriptTag({ content: SYNTH });
		await page.evaluate(() => {
			const vf = window.UmaVideoFrames = Object.assign({}, UmaVideoFrames), c = vf.composePerson;
			window.__c = [];
			vf.composePerson = function (files, shifts, uncertain, label) { __c.push([label, files.length]); __t.hit('組み立て中:' + label); return c.apply(this, arguments); };
		});
		const take = async (act) => {
			await page.evaluate(() => { closeDrawer(); clearPersonSet(0); });
			await page.waitForTimeout(400);
			await pickVideo(page);
			return page.evaluate(async (act) => {
				__t.reset(); __c.length = 0; __t.at = '組み立て中:' + PERSON_LABELS[0]; __t.fn = act ? new Function('return (' + act + ')()') : null;
				const res = await onVideoChosen(__synth.make({}).source);
				const box = document.querySelector('#personset-A-wrap .video-result'), note = box && box.querySelector('.video-refresh-note');
				return { ok: res && res.ok, stitched: res && res.stitched, compose: J2(__c), one: Object.keys(__t.stitch).length, counts: persons.map((p) => p.files.length).join(), box: !!box, note: note ? !note.hidden : null, state: videoRefreshState(0) };
				function J2(x) { return JSON.stringify(x); }
			}, act ? act.toString() : null);
		};
		const plain = await take(null);
		assert(plain.ok && plain.stitched && plain.one === 0 && plain.box && plain.note === false && plain.state === 'same', 'T306(3) 何も変えない取り込み: ③に結合画像・案内なし', plain);
		// 取り込んだまま判定する。読み取り中に親へ1枚足す
		const run = (act) => page.evaluate(async (act) => {
			__t.reset(); __c.length = 0; __t.at = '読み取り中:' + PERSON_LABELS[1]; __t.fn = new Function('return (' + act + ')()');
			const n0 = persons.slice(0, 3).map((p) => p.files.length);
			await processImagesAndStitch();
			return { want: JSON.stringify([0, 1, 2].map((i) => [PERSON_LABELS[i], n0[i]])), compose: JSON.stringify(__c), one: Object.keys(__t.stitch).length, read: PERSON_LABELS.slice(0, 3).map((l) => (__t.read[l] || '').split('+').length).join(), n0: n0.join(), box: !!document.querySelector('#personset-A-wrap .video-result'), cols: !document.querySelector('#personset-A-wrap .upload-cols').hidden, look: __t.look() };
		}, act.toString());
		for (const [name, act, changed] of [['変えない', () => {}, false], ['親へ1枚足す', () => addPersonFiles(0, [__t.file('x')]), true]]) {
			const r = await run(act), t = 'T306(3) 動画の人を判定・' + name + ': ';
			assert(r.compose === r.want && r.one === 0 && r.read === r.n0, t + '3人とも、押した時の画を読み、動画のずれで組み立てる', r);
			assert(r.look.state === (changed ? 'stale' : 'same') && r.look.note === changed, t + (changed ? '案内が出る' : '案内は出ない'), r.look);
			assert(r.box === !changed && (!changed || r.cols), t + (changed ? '③には古い画像を出さず、3人の枠を出す' : '③にも結合画像を出す'), r);
		}
		// 消したとき
		await take(null);
		const del = await run(() => removePersonImage(0, 0));
		assert(del.compose === del.want && del.one === 0 && del.read === del.n0 && del.look.note, 'T306(3) 動画の人の1枚目を消す: 押した時の画のまま組み立て、案内が出る', del);
		const mid = await take(() => addPersonFiles(1, [__t.file('x')]));
		assert(mid.ok && mid.stitched && mid.one === 0 && mid.compose === plain.compose, 'T306(3) 自動の結合の途中で足す: 取り込んだ画だけで組み立てる', { mid, plain });
		assert(mid.box && mid.note === true && mid.state === 'stale', 'T306(3) 自動の結合の途中で足す: ③に「やり直し」の案内が出る', mid);
		assert(jsErrors(errors).length === 0, 'T306(3) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T306(4) UmaStar: 手で付けた色は、処理中に画像を足しても、押した時の画像に付いたまま描かれる。もう一度押して画像が変わると外れる', async () => {
		const { ctx, page, errors } = await open();
		const r = await page.evaluate(async (lists) => {
			__t.set(lists);
			const draw = UmaManualColor.draw;
			let n = 0;
			window.UmaManualColor = Object.assign({}, UmaManualColor, { draw: (ctx, list) => { n += list.length; return draw(ctx, list); } });
			UmaManualColor.setColors(0, persons[0].files, [{ box: { left: 40, right: 260, top: 40, bottom: 90, starFrom: 200, starTo: 250, line: 3 }, c: 0 }]);
			const go = async (fn) => { __t.reset(); __t.at = '因子の読み取り中'; __t.fn = fn; n = 0; await processImagesAndStitch(); return { n, stitch: __t.out().stitch, note: __t.look().note }; };
			return { same: await go(() => {}), added: await go(() => addPersonFiles(0, [__t.file('x')])), next: await go(() => {}) };
		}, START);
		assert(r.same.n === 1 && !r.same.note, 'T306(4) 前提: 付けた色が描かれる', r.same);
		assert(r.added.n === 1 && r.added.stitch === 'a1+a2|b1+b2||d1||' && r.added.note, 'T306(4) 処理中に足しても、その回は付けた色のまま', r.added);
		assert(r.next.n === 0 && r.next.stitch === 'a1+a2+x|b1+b2||d1||', 'T306(4) 次の回は、画像が変わったので色は付かない（今までどおり）', r.next);
		assert(jsErrors(errors).length === 0, 'T306(4) エラー0', jsErrors(errors));
		await ctx.close();
	});
}
