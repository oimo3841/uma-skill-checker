// T251（2026-12-09）の検査。取り込む前の「エフェクトを消す」（js/effect-mode.js）。
//  (1) 直し: 指の光のまね（画面の上を動く淡い丸）が結合画像から減り、中身は壊れない。元の画（File）は変えない
//  (2) 画面: 普通の住所でも ?effectmode=1 のページでも「？」の左にボタン（PC は「カーソルを消す」の左・スマホはこれだけ）。選んでいる間だけ
//      注意書き・「カーソルを消す」とはどちらか1つ・親A／親B／本育成結果で同じ状態・開き直すと解除・静止画には出ない。秒数の文は ?effectmode=1 だけ
//  (3) 流れ: 選んで縦の録画を入れると直しがかかって段と秒数の文が出る。選ばない・横画面・正確でない出どころではかからない（親A と本育成結果）
// 壊して NG になることの確かめ: 環境変数 T251_BREAK=paint|call|public を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register251() で呼ばれる（塊の見出しはすべて「T251」で始まる。`npm run test:visual -- --only=T251`）。
import { SYNTH85 } from './blocks-100.mjs';
import { reloadReady } from './lib/page-ready.mjs';

// 壊した写し（T251_BREAK）: [ファイル, 直す前, 直した後]
const BREAKS = {
	public: [['js/effect-mode.js', 'const PUBLIC = true;', 'const PUBLIC = false;']],
	paint: [['js/effect-mode.js', 'ctx.drawImage(bmp, 0, y0 - ov.y', 'if (0) ctx.drawImage(bmp, 0, y0 - ov.y']],
	call: [
		['special.html', 'videoBusy.fx = fxWanted &&', 'videoBusy.fx = false &&'],
		['exam.html', 'videoBusy.fx = fxWanted &&', 'videoBusy.fx = false &&'],
		['js/skill-result.js', 'st.vbusy.fx = fxWanted &&', 'st.vbusy.fx = false &&']
	]
};
const NOTE = '指の光や輪を減らします。少し時間がかかります';
const LABEL = 'エフェクトを消す';

// 作り物の録画に、指の光のまね（画面の上を行き来する淡い丸）を足す。数えるのは赤紫がかった画素（作り物の画面にこの色は無い）
const GLOW = String.raw`
window.__glow = (function () {
	function wrap(s) {
		const W = s.width, H = s.height;
		return UmaVideoFrames.canvasSource({ kind: 'glow', exact: true, width: W, height: H, duration: s.duration,
			async draw(t, ctx, dw, dh, how) {
				await s.drawAt(t, ctx, dw, dh, null, how);
				const kx = dw / W, ky = dh / H;
				const x = W * (0.55 + 0.2 * Math.sin(t * 5.3)), y = 640 + 720 * (0.5 + 0.34 * Math.sin(t * 3.1));
				ctx.save(); ctx.scale(kx, ky);
				ctx.fillStyle = 'rgba(255,60,220,0.75)'; ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
				ctx.restore();
			},
			close() { s.close(); }
		});
	}
	function count(c) {
		const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
		let n = 0;
		for (let i = 0; i < d.length; i += 4) if (d[i] - d[i + 1] > 50 && d[i + 2] - d[i + 1] > 40) n++;
		return n;
	}
	// 2枚の結合画像で、光でない所の違う画素（RGB の差の合計 > 60）
	function diff(a, b) {
		if (a.width !== b.width || a.height !== b.height) return { size: [a.width, a.height, b.width, b.height] };
		const x = a.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, a.width, a.height).data;
		const y = b.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, b.width, b.height).data;
		let n = 0;
		for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 60) n++;
		return { n, px: x.length / 4 };
	}
	return { wrap, count, diff };
})();
`;

export async function register251(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::/.test(m));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const breakRoutes = async (page) => {
		for (const [file, from, to] of BREAKS[process.env.T251_BREAK] || []) {
			await page.route((u) => u.pathname.endsWith('/' + file), (route) => {
				const body = read(file);
				if (!body.includes(from)) throw new Error('壊す所が無い: ' + from);
				return route.fulfill({ status: 200, contentType: (file.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8', body: body.replace(from, () => to) });
			});
		}
	};
	const open = async (file, { width = 1280, mode = 'video', phone = false, trial = true, theme = null } = {}) => {
		const url = file + '.html' + (trial ? '?effectmode=1' : '');
		const sp = await openPage(browser, base, url, { width, height: 900 }, EMPTY);
		sp.page.setDefaultTimeout(240000);
		await breakRoutes(sp.page);
		if (phone) await sp.page.addInitScript(() => Object.defineProperty(navigator, 'userAgentData', { configurable: true, get: () => ({ mobile: true, brands: [] }) }));
		await sp.page.evaluate(({ m, theme }) => { localStorage.setItem('umaSkillDeck:stepTab', '2'); localStorage.setItem('uma-exam-last-step', '2'); localStorage.setItem('uma-special-upload-mode', m); localStorage.setItem('uma-exam-upload-mode', m); if (theme) localStorage.setItem('uma-tools-theme', theme); }, { m: mode, theme });
		await reloadReady(sp.page);
		for (let i = 0; i < 3; i++) if (await sp.page.isVisible('#ui-notice').catch(() => false)) await sp.page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		await sp.page.evaluate(() => { selectStepTab(2); window.scrollTo(0, 0); });
		return sp;
	};
	const openSkill = (page) => page.click('#personset-tabs [data-tab-id="skill"]');
	const openSetA = (page) => page.click('#personset-tabs [data-tab-id]:not([data-tab-id="skill"])');
	const look = (page, sel) => page.evaluate((sel) => {
		const vis = (el) => !!(el && el.getClientRects().length);
		const p = document.querySelector(sel), row = p.querySelector(sel === '[data-sr-panel]' ? '.sr-head' : '.upload-set-clear');
		const btn = row.querySelector('.effect-mode-btn'), cur = row.querySelector('.cursor-mode-btn'), q = row.querySelector('.video-howto-btn'), clear = row.querySelector('button');
		const notes = Array.from(p.querySelectorAll('.effect-mode-note, .cursor-mode-note')).filter(vis).map((e) => e.textContent);
		const x = (el) => el.getBoundingClientRect();
		const seq = [clear, vis(btn) ? btn : null, vis(cur) ? cur : null, q].filter(Boolean);
		return {
			btn: vis(btn), text: btn && btn.textContent.trim(), pressed: btn && btn.getAttribute('aria-pressed'),
			cur: vis(cur), curPressed: cur && cur.getAttribute('aria-pressed'), notes, q: vis(q),
			order: seq.every((el, i) => i === 0 || x(seq[i - 1]).right <= x(el).left),
			oneLine: seq.every((el) => Math.abs((x(el).top + x(el).bottom) / 2 - (x(q).top + x(q).bottom) / 2) < 8),
			sw: document.documentElement.scrollWidth - document.documentElement.clientWidth
		};
	}, sel);
	const SET_A = '#personset-A-wrap .upload-set-panel';

	await block('T251(1) 直し: 指の光のまねが結合画像から減り、中身と元の画は変わらない', async () => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		const page = await ctx.newPage();
		page.setDefaultTimeout(240000);
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await breakRoutes(page);
		await page.goto(base + '/lab/pc-capture-diag.html');
		await page.addScriptTag({ content: SYNTH85 });
		await page.addScriptTag({ content: GLOW });
		await page.addScriptTag({ url: base + '/js/effect-mode.js' });
		const r = await page.evaluate(async () => {
			const labels = ['親', '祖1', '祖2'];
			const compose = async (sel, paint) => {
				const out = [];
				for (const p of sel.persons) {
					const c = await UmaVideoFrames.composePerson(p.files, p.shifts, p.uncertain, p.label, { still: p.still, anchorY: p.anchorY, ages: p.ages });
					if (paint) await UmaEffectMode.paint(c, p.files);
					out.push(c);
				}
				return out;
			};
			const cleanSrc = __synth85.make({ path: 'stops' }).source;
			const cleanSel = await UmaVideoFrames.selectFrames(cleanSrc, { labels });
			const clean = await compose(cleanSel, false);
			// 直しは画の圧縮でにじんだ縁も元へ寄せるので、中身の比べ先には「光の無い録画に同じ直しをかけたもの」を使う
			await UmaEffectMode.remove(cleanSrc, cleanSel);
			const cleanFx = await compose(cleanSel, true);
			// 差の合計が 200 を超える強い違いの画素
			const strong = (a, b) => {
				const x = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, y = b.getContext('2d').getImageData(0, 0, a.width, a.height).data;
				let n = 0;
				for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 200) n++;
				return n;
			};
			const src = __glow.wrap(__synth85.make({ path: 'stops' }).source);
			const sel = await UmaVideoFrames.selectFrames(src, { labels });
			const files = sel.persons.map((p) => p.files.slice());
			const off = await compose(sel, false);
			const ratios = [];
			const stat = await UmaEffectMode.remove(src, sel, { onProgress: (x) => ratios.push(x) });
			const offAgain = await compose(sel, false);
			const on = await compose(sel, true);
			const ctrl = new AbortController();
			ctrl.abort();
			const aborted = await UmaEffectMode.remove(src, sel, { signal: ctrl.signal }).then(() => 'resolved', (e) => e.name);
			return {
				stat, aborted,
				progress: { n: ratios.length, last: ratios[ratios.length - 1], up: ratios.every((v, i) => i === 0 || v >= ratios[i - 1]) },
				sameFiles: sel.persons.every((p, j) => p.files.every((f, i) => f === files[j][i])),
				off: off.reduce((s, c) => s + __glow.count(c), 0), on: on.reduce((s, c) => s + __glow.count(c), 0),
				offSame: off.map((c, j) => __glow.diff(c, offAgain[j]).n),
				cleanDiff: on.map((c, j) => __glow.diff(c, cleanFx[j])), offDiff: off.map((c, j) => __glow.diff(c, clean[j])),
				harm: cleanFx.map((c, j) => strong(c, clean[j]))
			};
		});
		console.log('      実測: ' + JSON.stringify(r));
		assert(r.off > 2000, 'T251(1) 前提: 指の光のまねは、直さなければ結合画像に写る', r.off);
		assert(r.stat.ok && r.stat.frames > 0 && r.on <= r.off * 0.4, 'T251(1) 光の画素は4割以下に減る', { off: r.off, on: r.on, stat: r.stat });
		assert(r.sameFiles && r.offSame.every((n) => n === 0), 'T251(1) 元の画は変えない（描かずに組み立てると直す前と同じ）', r.offSame);
		const sum = (list) => list.reduce((s, d) => s + (d.n == null ? Infinity : d.n), 0);
		assert(sum(r.cleanDiff) <= sum(r.offDiff) * 0.4, 'T251(1) 光の無い録画との違いは4割以下になる', { on: r.cleanDiff, off: r.offDiff });
		assert(r.harm.every((n) => n === 0), 'T251(1) 光の無い録画に直しをかけても、強い違いは1画素も出ない（中身を壊さない）', r.harm);
		assert(r.stat.maxHeld <= 15 && r.progress.n > 3 && r.progress.up && r.progress.last === 1, 'T251(1) 持つコマは15枚まで・進み具合は 1 まで戻らずに進む', { held: r.stat.maxHeld, progress: r.progress });
		assert(r.aborted === 'AbortError', 'T251(1) 取り消すと AbortError', r.aborted);
		assert(jsErrors(errors).length === 0, 'T251(1) コンソールのエラー0', errors.slice(0, 3));
		await ctx.close();
	});

	for (const file of ['special', 'exam']) {
		const NAME = file === 'special' ? 'UmaStar' : 'UmaExam';
		await block('T251(2) ' + NAME + ' の画面: 普通の住所のボタン・注意書き・どちらか1つ・共通の状態・開き直すと解除', async () => {
			const sp = await open(file, { trial: false });
			const { page, errors } = sp;
			let a = await look(page, SET_A);
			assert(a.btn && a.text === LABEL && a.pressed === 'false' && a.cur && a.notes.length === 0 && a.order && a.oneLine && a.sw <= 0,
				'T251(2) ' + NAME + ' 親A: セットをクリア・エフェクトを消す・カーソルを消す・？の順で1行（注意書きなし）', a);
			await page.click(SET_A + ' .effect-mode-btn');
			a = await look(page, SET_A);
			assert(a.pressed === 'true' && a.notes.join() === NOTE && a.curPressed === 'false', 'T251(2) ' + NAME + ' 押すと選ばれて注意書きが1行', a);
			await page.click(SET_A + ' .cursor-mode-btn');
			a = await look(page, SET_A);
			assert(a.pressed === 'false' && a.curPressed === 'true' && a.notes.length === 1 && a.notes[0] !== NOTE, 'T251(2) ' + NAME + ' 「カーソルを消す」を押すと入れ替わる', a);
			await page.click(SET_A + ' .effect-mode-btn');
			a = await look(page, SET_A);
			assert(a.pressed === 'true' && a.curPressed === 'false' && a.notes.join() === NOTE, 'T251(2) ' + NAME + ' 「エフェクトを消す」を押すと戻る', a);
			await openSkill(page);
			let s = await look(page, '[data-sr-panel]');
			assert(s.btn && s.pressed === 'true' && s.notes.join() === NOTE && s.order && s.oneLine && s.sw <= 0, 'T251(2) ' + NAME + ' 本育成結果: 同じ行で同じ状態', s);
			await page.click('[data-sr-panel] .effect-mode-btn');
			s = await look(page, '[data-sr-panel]');
			assert(s.pressed === 'false' && s.notes.length === 0, 'T251(2) ' + NAME + ' もう一度押すと解除', s);
			await page.click('[data-sr-panel] .effect-mode-btn');
			await page.click('[data-upload-mode-btn="shot"]');
			s = await look(page, '[data-sr-panel]');
			assert(!s.btn && s.notes.length === 0, 'T251(2) ' + NAME + ' 静止画には出さない', s);
			await page.click('[data-upload-mode-btn="video"]');
			await reloadReady(page);
			await page.evaluate(() => selectStepTab(2));
			await openSetA(page);
			a = await look(page, SET_A);
			assert(a.btn && a.pressed === 'false' && a.notes.length === 0, 'T251(2) ' + NAME + ' ページを開き直すと解除する', a);
			assert(jsErrors(errors).length === 0, 'T251(2) ' + NAME + ' コンソールのエラー0', errors.slice(0, 3));
			await page.context().close();

			// ライト・ダーク × 幅 360・390（スマホと PC の狭い窓）・1280
			const seen = [];
			for (const theme of ['light', 'dark']) for (const width of [360, 390, 1280]) for (const phone of width === 1280 ? [false] : [true, false]) {
				const p = await open(file, { width, phone, theme, trial: false });
				await p.page.click(SET_A + ' .effect-mode-btn');
				const x = await look(p.page, SET_A);
				await p.page.click('#personset-tabs [data-tab-id="1"]');
				const z = await look(p.page, '#personset-B-wrap .upload-set-panel');
				await openSkill(p.page);
				const y = await look(p.page, '[data-sr-panel]');
				const ok = [x, z, y].every((v) => v.btn && v.pressed === 'true' && v.cur === !phone && v.order && v.oneLine && v.sw <= 0 && v.notes.length === 1);
				seen.push({ theme, width, phone, ok: ok && jsErrors(p.errors).length === 0, x, z, y, errors: p.errors.slice(0, 2) });
				await p.page.context().close();
			}
			assert(seen.every((v) => v.ok), 'T251(2) ' + NAME + ' ライト・ダーク × 360・390・1280 の親A・親B・本育成結果: 1行・横スクロールなし・エラー0（スマホは「エフェクトを消す」だけ）', seen.filter((v) => !v.ok).slice(0, 2));

			const plain = await open(file, { trial: false });
			const tried = await open(file);
			const p1 = await look(plain.page, SET_A), t1 = await look(tried.page, SET_A);
			await openSkill(plain.page);
			await openSkill(tried.page);
			const p2 = await look(plain.page, '[data-sr-panel]'), t2 = await look(tried.page, '[data-sr-panel]');
			const count = (page) => page.evaluate(() => ({ btn: document.querySelectorAll('.effect-mode-btn').length, note: document.querySelectorAll('.effect-mode-note').length, time: document.querySelectorAll('.effect-time').length }));
			const pc = await count(plain.page), tc = await count(tried.page);
			assert(p1.btn && p2.btn && p1.cur && p2.cur && pc.btn > 0 && pc.note === 0 && pc.time === 0, 'T251(2) ' + NAME + ' 普通の住所にも出る（選ぶ前は注意書きも秒数も無い）', { p1, p2, pc });
			assert(JSON.stringify([p1, p2, pc]) === JSON.stringify([t1, t2, tc]), 'T251(2) ' + NAME + ' ?effectmode=1 のページと同じ画面', { p: [p1, p2, pc], t: [t1, t2, tc] });
			await plain.page.context().close();
			await tried.page.context().close();
		});

		await block('T251(3) ' + NAME + ' の流れ: 選んで縦の録画を入れると直しがかかる・選ばない／横画面／正確でない出どころではかからない（親A と本育成結果）', async () => {
			const sp = await open(file);
			const { page, errors } = sp;
			await page.addScriptTag({ content: SYNTH85 });
			await page.addScriptTag({ content: GLOW });
			const run = (where, mode, kind) => page.evaluate(async ({ where, mode, kind }) => {
				const calls = [];
				const orig = UmaEffectMode.remove, origPaint = UmaEffectMode.paint;
				let painted = 0;
				UmaEffectMode.remove = async (...a) => {
					const box = document.querySelector(where === 'skill' ? '.sr-video-progress' : '#video-progress');
					calls.push(box ? box.innerText.replace(/\s+/g, ' ') : null);
					const x = await orig(...a);
					calls.push(x);
					return x;
				};
				UmaEffectMode.paint = async (canvas, files, places) => {
					const g = canvas.getContext('2d'), before = g.getImageData(0, 0, canvas.width, canvas.height).data;
					await origPaint(canvas, files, places);
					const after = g.getImageData(0, 0, canvas.width, canvas.height).data;
					for (let i = 0; i < before.length; i += 4) if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2]) painted++;
					return canvas;
				};
				UmaEffectMode.set(mode);
				let src = __glow.wrap(__synth85.make({ path: 'stops' }).source);
				if (kind === 'land') src.landscape = { rect: { x: 0, y: 0, w: src.width, h: src.height } };
				if (kind === 'inexact') src = Object.assign({}, src, { exact: false });
				try {
					let res;
					if (where === 'skill') res = await UmaSkillResult.runVideo(src);
					else { videoPending = { setIdx: 0 }; res = await onVideoChosen(src); }
					const time = document.querySelector('.effect-time');
					return { ok: !!(res && res.ok), step: calls[0] || null, stat: calls[1] || null, called: calls.length / 2, painted, time: time && time.textContent };
				} finally { UmaEffectMode.remove = orig; UmaEffectMode.paint = origPaint; }
			}, { where, mode, kind });
			for (const where of ['parent', 'skill']) {
				if (where === 'skill') await openSkill(page);
				const label = where === 'skill' ? '本育成結果' : '親A';
				const on = await run(where, true, 'portrait');
				assert(on.ok && on.called === 1 && on.step && on.step.includes('エフェクトを消しています') && on.stat.ok && on.stat.frames > 0,
					'T251(3) ' + NAME + ' ' + label + ': 選んで縦の録画を入れると直しがかかり、その段が出る', on);
				assert(on.painted > 500, 'T251(3) ' + NAME + ' ' + label + ': 直した画素が結合画像に描かれる', on.painted);
				assert(/^取り込みにかかった時間：[\d.]+秒（エフェクトを消す：あり）$/.test(on.time || ''), 'T251(3) ' + NAME + ' ' + label + ': 秒数の文が出る', on.time);
				const off = await run(where, false, 'portrait');
				assert(off.ok && off.called === 0 && off.painted === 0 && (off.time || '').includes('エフェクトを消す：なし'), 'T251(3) ' + NAME + ' ' + label + ': 選ばなければかからず、何も描かない', off);
				const land = await run(where, true, 'land');
				assert(land.ok && land.called === 0 && (land.time || '').includes('この動画では使いません'), 'T251(3) ' + NAME + ' ' + label + ': 横画面の録画にはかけない', land);
				const inexact = await run(where, true, 'inexact');
				assert(inexact.ok && inexact.called === 0, 'T251(3) ' + NAME + ' ' + label + ': 正確でない出どころ（今の自動の置き換えもかからない）にはかけない', inexact);
			}
			const plain = await open(file, { trial: false });
			await plain.page.addScriptTag({ content: SYNTH85 });
			await plain.page.addScriptTag({ content: GLOW });
			const norm = await plain.page.evaluate(async () => {
				const orig = UmaEffectMode.remove;
				let called = 0, stat = null;
				UmaEffectMode.remove = async (...a) => { called++; stat = await orig(...a); return stat; };
				UmaEffectMode.set(true);
				videoPending = { setIdx: 0 };
				const res = await onVideoChosen(__glow.wrap(__synth85.make({ path: 'stops' }).source));
				UmaEffectMode.remove = orig;
				return { ok: !!(res && res.ok), called, frames: stat && stat.frames, time: document.querySelectorAll('.effect-time').length };
			});
			assert(norm.ok && norm.called === 1 && norm.frames > 0 && norm.time === 0, 'T251(3) ' + NAME + ' 普通の住所: 選ぶと直しがかかり、秒数の文は出ない', norm);
			assert(jsErrors(plain.errors).length === 0, 'T251(3) ' + NAME + ' 普通の住所のコンソールのエラー0', plain.errors.slice(0, 3));
			await plain.page.context().close();
			assert(jsErrors(errors).length === 0, 'T251(3) ' + NAME + ' コンソールのエラー0', errors.slice(0, 3));
			await page.context().close();
		});
	}
}
