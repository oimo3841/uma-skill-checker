// T247（2026-12-08）の検査。取り込む前の「カーソルを消す」モードと、本育成結果の取り込みの画面を親A とそろえた形。
//  (1) 追加の直し（UmaPcCapture.removePointerDeep）: 置いたままの作り物のカーソルが消えて、中身は壊れない
//  (2) 画面: 「？」の左のボタン（PC の動画のときだけ）・選んでいる間だけの注意書き・親A／親B／本育成結果で同じ状態・開き直すと解除・
//      本育成結果は親A と同じ行（セットをクリア・？）で、説明は？の中（静止画も）
//  (3) 流れ: 選んで横画面の録画を取り込むと追加の直しが呼ばれて段が出る。選ばない・縦画面では呼ばれない（親A と本育成結果）
// 壊して NG になることの確かめ: 環境変数 T247_BREAK=deep|call を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register247() で呼ばれる（塊の見出しはすべて「T247」で始まる。`npm run test:visual -- --only=T247`）。
import { SYNTH85 } from './blocks-100.mjs';
import { FAKE_WINDOW } from './blocks-112.mjs';
import { POINTER } from './blocks-119.mjs';
import { reloadReady } from './lib/page-ready.mjs';

// 壊した写し（T247_BREAK）: [ファイル, 直す前, 直した後]
const BREAKS = {
	deep: [['js/pc-capture.js', 'if (x.cells || px) {', 'if (false) {']],
	call: [
		['special.html', 'videoBusy.deep = !!(pcVideo', 'videoBusy.deep = false && !!(pcVideo'],
		['exam.html', 'videoBusy.deep = !!(pcVideo', 'videoBusy.deep = false && !!(pcVideo'],
		['js/skill-result.js', 'st.vbusy.deep = !!(pcVideo', 'st.vbusy.deep = false && !!(pcVideo']
	]
};
const NOTE = 'マウスの矢印の消し残りを減らします。少し時間がかかります';
const LABEL = 'カーソルを消す';

export async function register247(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::/.test(m));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const breakRoutes = async (page) => {
		for (const [file, from, to] of BREAKS[process.env.T247_BREAK] || []) {
			await page.route('**/' + file + '*', (route) => {
				const body = read(file);
				if (!body.includes(from)) throw new Error('壊す所が無い: ' + from);
				return route.fulfill({ status: 200, contentType: (file.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8', body: body.replace(from, () => to) });
			});
		}
	};
	const open = async (file, { width = 1280, mode = 'video', phone = false } = {}) => {
		const sp = await openPage(browser, base, file + '.html', { width, height: 900 }, EMPTY);
		sp.page.setDefaultTimeout(240000);
		await breakRoutes(sp.page);
		if (phone) await sp.page.addInitScript(() => Object.defineProperty(navigator, 'userAgentData', { configurable: true, get: () => ({ mobile: true, brands: [] }) }));
		await sp.page.evaluate((m) => { localStorage.setItem('umaSkillDeck:stepTab', '2'); localStorage.setItem('uma-exam-last-step', '2'); localStorage.setItem('uma-special-upload-mode', m); localStorage.setItem('uma-exam-upload-mode', m); }, mode);
		await reloadReady(sp.page);
		for (let i = 0; i < 3; i++) if (await sp.page.isVisible('#ui-notice').catch(() => false)) await sp.page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		await sp.page.evaluate(() => { selectStepTab(2); window.scrollTo(0, 0); });
		return sp;
	};
	const openSkill = (page) => page.click('#personset-tabs [data-tab-id="skill"]');
	const openSetA = (page) => page.click('#personset-tabs [data-tab-id]:not([data-tab-id="skill"])');
	// 取り込みの画面の行（親A か 本育成結果）の見え方
	const look = (page, sel) => page.evaluate((sel) => {
		const vis = (el) => !!(el && el.getClientRects().length);
		const p = document.querySelector(sel), row = p.querySelector(sel === '[data-sr-panel]' ? '.sr-head' : '.upload-set-clear');
		const btn = row.querySelector('.cursor-mode-btn'), note = p.querySelector('.cursor-mode-note'), q = row.querySelector('.video-howto-btn'), clear = row.querySelector('button');
		const x = (el) => el.getBoundingClientRect();
		return {
			clear: clear.textContent.trim(), btn: vis(btn), text: btn && btn.textContent.trim(), pressed: btn && btn.getAttribute('aria-pressed'),
			note: vis(note) ? note.textContent : null, q: vis(q),
			order: vis(btn) ? x(clear).right <= x(btn).left && x(btn).right <= x(q).left : x(clear).right <= x(q).left,
			sw: document.documentElement.scrollWidth - document.documentElement.clientWidth
		};
	}, sel);
	const SET_A = '#personset-A-wrap .upload-set-panel';

	await block('T247(1) 追加の直し: 置いたままの作り物のカーソルが消えて、中身は壊れない', async () => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		const page = await ctx.newPage();
		page.setDefaultTimeout(240000);
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await breakRoutes(page);
		await page.goto(base + '/lab/pc-capture-diag.html');
		await page.addScriptTag({ content: SYNTH85 });
		await page.addScriptTag({ content: FAKE_WINDOW });
		await page.addScriptTag({ content: POINTER });
		const r = await page.evaluate(async () => {
			const build = async (src, deep) => {
				const debug = {};
				const sel = await UmaVideoFrames.selectFrames(src, { labels: ['親', '祖1', '祖2'], debug, effectVote: false });
				const stat = deep ? await UmaPcCapture.removePointerDeep(src, sel, debug.track) : null;
				const persons = [];
				for (const p of sel.persons) persons.push(await UmaVideoFrames.composePerson(p.files, p.shifts, p.uncertain, p.label, { still: p.still, anchorY: p.anchorY }));
				return { stat, persons };
			};
			const clean = await build(__synth85.make({ path: 'stops' }).source, false);
			const out = {};
			for (const [name, at] of Object.entries({ '左の列': [60, 900], '文字の上': [340, 980] })) {
				const raw = await build(__ptr.wrap(__synth85.make({ path: 'stops' }).source, () => at), false);
				const done = await build(__ptr.wrap(__synth85.make({ path: 'stops' }).source, () => at), true);
				out[name] = {
					raw: raw.persons.reduce((s, c) => s + __ptr.count(c), 0), left: done.persons.reduce((s, c) => s + __ptr.count(c), 0),
					stat: done.stat, diff: done.persons.map((c, i) => __ptr.diff(c, clean.persons[i]))
				};
			}
			return out;
		});
		for (const [name, v] of Object.entries(r)) {
			assert(v.raw > 500, 'T247(1) 前提: ' + name + 'に置いたカーソルは、直さなければ結合画像に写る', v.raw);
			// 2026-12-08 の実測: 左の列 5554→795・文字の上 5552→1588（作り物は止まる所が少なく、全部は消えない）。直しがかからなければ減らない
			assert(v.left <= v.raw * 0.4 && v.stat.frames > 0, 'T247(1) ' + name + 'のカーソルの画素は4割以下に減る', { raw: v.raw, left: v.left, stat: v.stat });
			assert(v.diff.every((d) => d.ha === d.hb && d.bad <= d.rows * 0.02), 'T247(1) ' + name + ': 中身は壊れない（カーソルの無い画と同じ高さ・違う行は2%以下）', v.diff);
		}
		assert(jsErrors(errors).length === 0, 'T247(1) コンソールのエラー0', errors.slice(0, 3));
		await ctx.close();
	});

	for (const file of ['special', 'exam']) {
		const NAME = file === 'special' ? 'UmaStar' : 'UmaExam';
		await block('T247(2) ' + NAME + ' の画面: 「？」の左の「カーソルを消す」・選んでいる間だけ注意書き・親A と本育成結果で同じ状態・開き直すと解除', async () => {
			const sp = await open(file);
			const { page, errors } = sp;
			let a = await look(page, SET_A);
			assert(a.clear === 'セットをクリア' && a.btn && a.text === LABEL && a.pressed === 'false' && a.note === null && a.q && a.order && a.sw <= 0,
				'T247(2) ' + NAME + ' 親A: セットをクリア・カーソルを消す（選んでいない・注意書きなし）・？の順', a);
			await page.click(SET_A + ' .cursor-mode-btn');
			a = await look(page, SET_A);
			assert(a.pressed === 'true' && a.note === NOTE, 'T247(2) ' + NAME + ' 押すと選ばれて注意書きが出る', a);
			await openSkill(page);
			let s = await look(page, '[data-sr-panel]');
			assert(s.clear === 'セットをクリア' && s.btn && s.text === LABEL && s.pressed === 'true' && s.note === NOTE && s.q && s.order && s.sw <= 0,
				'T247(2) ' + NAME + ' 本育成結果: 親A と同じ行で、同じ状態（選ばれている）', s);
			await page.click('[data-sr-panel] .cursor-mode-btn');
			s = await look(page, '[data-sr-panel]');
			assert(s.pressed === 'false' && s.note === null, 'T247(2) ' + NAME + ' もう一度押すと解除して注意書きが消える', s);
			const howto = () => page.evaluate(() => { const b = document.querySelector('[data-sr-panel] .video-howto-box'); return b.getClientRects().length ? b.innerText : null; });
			assert((await howto()) === null, 'T247(2) ' + NAME + ' 説明は閉じている', null);
			await page.click('[data-sr-panel] .video-howto-btn');
			const v = await howto();
			assert(v && v.includes('1枚の画像にまとめます（OCR はしません）') && v.includes('撮り方') && v.includes('ウィンドウから取り込む'), 'T247(2) ' + NAME + ' 動画の説明は？の中', v);
			await page.click('[data-upload-mode-btn="shot"]');
			const st = await howto();
			s = await look(page, '[data-sr-panel]');
			assert(st && st.includes('スクショを、上から順に') && !st.includes('撮り方') && !s.btn && s.note === null && s.q && s.clear === 'セットをクリア',
				'T247(2) ' + NAME + ' 静止画も同じ行（モードのボタンなし）・静止画の説明は？の中', { st, s });
			// 静止画の「画像を選ぶ」の下は 8px。画像を選ぶ前は、撮る画面の絵とボタンの組（.shot-guide）の下（2026-12-09 おいもさんの決定）。画像の一覧が出るときも同じ
			const gaps = () => page.evaluate(() => {
				const els = ['.shot-guide', '.sr-pick-row', '.sr-thumbs', '.sr-show'].map((c) => document.querySelector('[data-sr-panel] > ' + c)).filter((e) => e && e.getClientRects().length);
				return els.slice(1).map((e, i) => Math.round(e.getBoundingClientRect().top - els[i].getBoundingClientRect().bottom));
			});
			const g0 = await gaps();
			assert(g0.length === 1 && g0[0] === 8, 'T247(2) ' + NAME + ' 静止画: 画像を選ぶ と 結合画像の設定 の間は 8px', g0);
			const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg==', 'base64');
			await page.setInputFiles('[data-sr-input]', [1, 2].map((n) => ({ name: n + '.png', mimeType: 'image/png', buffer: png })));
			await page.waitForSelector('[data-sr-panel] .sr-thumbs');
			const g1 = await gaps();
			assert(g1.length === 2 && g1.every((g) => g === 8), 'T247(2) ' + NAME + ' 静止画で画像の一覧が出るときも、上下とも 8px', g1);
			await openSetA(page);
			const parentShot = await page.evaluate((sel) => { const b = document.querySelector(sel + ' .cursor-mode-btn'); return !!(b && b.getClientRects().length); }, SET_A);
			assert(!parentShot, 'T247(2) ' + NAME + ' 静止画の親A にはモードのボタンを出さない', parentShot);
			await page.click('[data-upload-mode-btn="video"]');
			await page.click(SET_A + ' .cursor-mode-btn');
			await reloadReady(page);
			await page.evaluate(() => selectStepTab(2));
			await openSetA(page);
			a = await look(page, SET_A);
			assert(a.pressed === 'false' && a.note === null, 'T247(2) ' + NAME + ' ページを開き直すと解除する', a);
			assert(jsErrors(errors).length === 0, 'T247(2) ' + NAME + ' コンソールのエラー0', errors.slice(0, 3));
			await page.context().close();

			const ph = await open(file, { width: 390, phone: true });
			const p = await look(ph.page, SET_A);
			await openSkill(ph.page);
			const ps = await look(ph.page, '[data-sr-panel]');
			assert(!p.btn && !ps.btn && p.q && ps.q && p.sw <= 0 && ps.sw <= 0, 'T247(2) ' + NAME + ' スマホ（取り込めない端末）にはモードのボタンを出さない', { p, ps });
			await ph.page.context().close();
		});

		await block('T247(3) ' + NAME + ' の流れ: 選んで横画面の録画を入れると追加の直しがかかる・選ばない／縦画面ではかからない（親A と本育成結果）', async () => {
			const sp = await open(file);
			const { page, errors } = sp;
			await page.addScriptTag({ content: SYNTH85 });
			const run = (where, mode, land) => page.evaluate(async ({ where, mode, land }) => {
				const calls = [];
				const orig = UmaPcCapture.removePointerDeep;
				UmaPcCapture.removePointerDeep = async (...a) => {
					const box = document.querySelector(where === 'skill' ? '.sr-video-progress' : '#video-progress');
					calls.push(box ? box.innerText.replace(/\s+/g, ' ') : null);
					return orig(...a);
				};
				UmaPcCapture.cursorMode.set(mode);
				const src = __synth85.make({ path: 'stops' }).source;
				if (land) src.landscape = { rect: { x: 0, y: 0, w: src.width, h: src.height } };
				try {
					let res;
					if (where === 'skill') res = await UmaSkillResult.runVideo(src);
					else { videoPending = { setIdx: 0 }; res = await onVideoChosen(src); }
					return { ok: !!(res && res.ok), calls };
				} finally { UmaPcCapture.removePointerDeep = orig; }
			}, { where, mode, land });
			for (const where of ['parent', 'skill']) {
				if (where === 'skill') await openSkill(page);
				const label = where === 'skill' ? '本育成結果' : '親A';
				const on = await run(where, true, true);
				assert(on.ok && on.calls.length === 1 && on.calls[0] && on.calls[0].includes(label + ' のカーソルを消しています') && on.calls[0].includes('カーソルを消しています'),
					'T247(3) ' + NAME + ' ' + label + ': 選んで横画面の録画を入れると追加の直しがかかり、その段が出る', on);
				const off = await run(where, false, true);
				assert(off.ok && off.calls.length === 0, 'T247(3) ' + NAME + ' ' + label + ': 選ばなければかからない', off);
				const portrait = await run(where, true, false);
				assert(portrait.ok && portrait.calls.length === 0, 'T247(3) ' + NAME + ' ' + label + ': 縦画面の録画にはかからない', portrait);
			}
			assert(jsErrors(errors).length === 0, 'T247(3) ' + NAME + ' コンソールのエラー0', errors.slice(0, 3));
			await page.context().close();
		});
	}
}
