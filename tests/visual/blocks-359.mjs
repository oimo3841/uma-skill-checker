// T359: タブ「因子選択」（取り込みは UmaStar で見る。UmaExam の印と、画像からの取り込みは blocks-363）と、タブ・「静止画｜動画」の大きさ・撮る画面の絵（UmaStar・UmaExam）。作り物の画（canvasSource）で見る。
// run-smoke.mjs の末尾から register359() で呼ばれる（`npm run test:visual -- --only=T359`）。本物の画面収録は Git に入れないので、ここでは見ない。
//  (1) タブの並び・字・高さ（360・390・1280px）・「静止画｜動画」で入口が替わる・絵
//  (2) 取り込み: 6列の名前・札の並び（札ごとの番号の升を結合画像から読み戻す）・★・指の光が残らない・スクロールバーの無い短い列・横画面の録画・3つの選択肢
//  (3) 列を外す・戻す: 残った列が広がる・保存する画像も同じ・最後の1列は外せない・外した列の色が戻る
//  (4) 枠: ②で選んだスキルの札だけに付く・分類マーカー・列を外したあとも同じ札・「トレーナーアビリティ」の印に線が重ならない・手で付けた色
//  (5) クリアと元に戻す・画面の無い動画の文・取り消し・ウィンドウの取り込み
import { openVideoPage } from './blocks-189.mjs';
import { openPage, withNoticeClock } from './lib/fixtures.mjs';
import { reloadReady } from './lib/page-ready.mjs';

// 作り物の「因子選択」。値は画面の幅に対する比（実際の画面の実測）
export const SCENE = String.raw`
window.__fsel = (function () {
	const U = 720, px = (r) => Math.round(U * r), H = 1000, DOT = 150, STEP = px(24 / 1083), CL = Math.round(U * 0.044), CW = px(0.912), CH = px(0.0877), PITCH = U * 0.111, FIRST = px(0.0475);
	const TOP = DOT + px(0.03), BOT = DOT + px(0.985), VIEW = U * 0.977, BITS = 10;
	const idOf = (op, row) => op * 64 + row + 1, starsOf = (id) => id % 3 + 1, tagOf = (id) => id % 5 === 0;
	const X = { bit: px(0.06), bitW: px(0.012), bitGap: px(0.022), star: px(0.722), starW: px(0.036), starGap: px(0.046) };
	const FILL = ['rgb(40,170,245)', 'rgb(255,110,175)', 'rgb(130,200,40)'], GRAY = 'rgb(218,218,218)';
	function card(x, op, row, y) {
		const id = idOf(op, row), gray = row > 2;
		x.fillStyle = gray ? GRAY : FILL[row]; x.fillRect(CL, y, CW, CH);
		x.fillStyle = 'rgb(150,165,235)'; x.beginPath(); x.arc(CL + px(0.025), y + CH / 2, px(0.012), 0, 7); x.fill();
		x.fillStyle = gray ? 'rgb(105,60,20)' : '#fff';
		for (let b = 0; b < BITS; b++) { const on = id >> b & 1; x.fillRect(CL + X.bit + b * X.bitGap, y + CH * (on ? 0.28 : 0.6), X.bitW, CH * (on ? 0.44 : 0.12)); }
		for (let s = 0; s < 3; s++) { x.fillStyle = s < starsOf(id) ? 'rgb(255,200,40)' : 'rgb(240,238,234)'; x.fillRect(CL + X.star + s * X.starGap, y + CH * 0.3, X.starW, CH * 0.4); }
		x.fillStyle = '#fff'; x.beginPath(); x.arc(CL + CW - px(0.057), y + CH / 2, px(0.007), 0, 7); x.fill();
		if (tagOf(id)) { x.fillStyle = 'rgb(255,10,95)'; const h = px(0.031); x.beginPath(); x.roundRect(CL + px(0.55), y - px(0.0125), px(0.335), h, h / 2); x.fill(); x.fillStyle = '#fff'; x.fillRect(CL + px(0.6), y - px(0.002), px(0.24), px(0.008)); }
	}
	const contentOf = (n) => PITCH * n + U * 0.0365, maxOf = (n) => Math.max(0, contentOf(n) - VIEW);
	/** plan … [{ op, from, to, dur }]（from・to は送った量。0〜1）。間の横の送りは op が変わる所に入れる。o: { wide … 横画面, dot … 点の間隔の倍率 } */
	function source(counts, plan, o) {
		o = o || {};
		const n = counts.length, segs = []; let t0 = 0;
		plan.forEach((p, i) => { if (i && plan[i - 1].op !== p.op) { segs.push({ t0, t1: t0 + 0.25, a: plan[i - 1], b: p, swipe: true }); t0 += 0.25; } segs.push({ t0, t1: t0 + p.dur, a: p }); t0 += p.dur; });
		const list = (x, op, at, dx) => {
			const m = maxOf(counts[op]), s = m * at;
			x.save(); x.beginPath(); x.rect(0, TOP, U, BOT - TOP); x.clip(); x.translate(Math.round(dx), 0);
			for (let r = 0; r < counts[op]; r++) { const y = Math.round(DOT + FIRST + r * PITCH - s); if (y < BOT + 20 && y > TOP - CH - 20) card(x, op, r, y); }
			if (m > 0 && !dx) { const bx = px(0.9785), tr = BOT - TOP - 12, len = tr * VIEW / contentOf(counts[op]); x.fillStyle = 'rgb(222,222,222)'; x.fillRect(bx - 3, TOP + 6, 6, tr); x.fillStyle = 'rgb(120,120,130)'; x.fillRect(bx - 3, Math.round(TOP + 6 + (tr - len) * at), 6, Math.round(len)); }
			x.restore();
		};
		const paint = (t, x) => {
			const g = segs.find((q) => t < q.t1) || segs[segs.length - 1], k = Math.min(1, (t - g.t0) / (g.t1 - g.t0));
			x.fillStyle = '#fff'; x.fillRect(0, 0, U, H); x.fillStyle = 'rgb(155,197,255)'; x.fillRect(0, 0, U, 90);
			const lit = g.swipe ? g.b.op : g.a.op;
			for (let i = 0; i < n; i++) { x.fillStyle = i === lit ? 'rgb(134,210,28)' : 'rgb(122,61,20)'; x.beginPath(); x.arc(U / 2 + (i - (n - 1) / 2) * STEP * (o.dot || 1), DOT, STEP * (o.dot || 1) * 0.31, 0, 7); x.fill(); }
			if (g.swipe) { list(x, g.a.op, g.a.to, -k * U); list(x, g.b.op, g.b.from, (1 - k) * U); return; }
			list(x, g.a.op, g.a.from + (g.a.to - g.a.from) * k, 0);
			// 指の光（スクロールの間だけ、名前の右の地の上を動く）
			if (g.a.from !== g.a.to) { x.fillStyle = 'rgb(90,235,255)'; x.beginPath(); x.arc(CL + CW * 0.55, BOT - 60 - k * 420, 24, 0, 7); x.fill(); }
		};
		const duration = t0;
		if (!o.wide) return UmaVideoFrames.canvasSource({ width: U, height: H, duration, exact: true, draw(t, x, w, h) { const c = this.c || (this.c = Object.assign(document.createElement('canvas'), { width: U, height: H })); paint(t, c.getContext('2d')); x.drawImage(c, 0, 0, w, h); } });
		// 横画面: 右寄りに一覧、左にほかの画面
		const W2 = 1900, H2 = 1040, c = Object.assign(document.createElement('canvas'), { width: U, height: H });
		return UmaVideoFrames.canvasSource({ width: W2, height: H2, duration, exact: true, draw(t, x, w, h) { paint(t, c.getContext('2d')); const kx = w / W2, ky = h / H2; x.fillStyle = 'rgb(70,90,130)'; x.fillRect(0, 0, w, h); x.drawImage(c, 900 * kx, 20 * ky, U * kx, H * ky); } });
	}
	const planOf = (counts) => { const out = []; counts.forEach((c, op) => { out.push({ op, from: 0, to: 0, dur: 0.5 }); if (maxOf(c)) { out.push({ op, from: 0, to: 1, dur: 0.5 + maxOf(c) / 700 }); out.push({ op, from: 1, to: 1, dur: 0.5 }); } }); return out; };
	/** 結合画像（canvas）から、箱ごとの番号と★を読み戻す */
	async function readBack() {
		const P = UmaFactorSelectPanel.peek(), bmp = await createImageBitmap(await (await fetch(P.png.url)).blob()), c = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
		const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0);
		const out = {}, at = (X0, Y) => Array.from(x.getImageData(Math.round(X0), Math.round(Y), 1, 1).data);
		let glow = 0; const all = x.getImageData(0, 0, c.width, c.height).data; for (let p = 0; p < all.length; p += 4) if (all[p] < 125 && all[p + 1] > 215 && all[p + 2] > 235) glow++;
		P.last.boxes.forEach((b) => {
			const s = (b.y1 - b.y0) / CH, h = b.y1 - b.y0; let id = 0, stars = 0;
			for (let q = 0; q < BITS; q++) { const v = at(b.x0 + (X.bit + q * X.bitGap + X.bitW / 2) * s, b.y0 + h * 0.4); if (b.kind === 'gray' ? v[0] < 170 && v[2] < 110 : Math.min(v[0], v[1], v[2]) > 215) id |= 1 << q; }
			// ★は右端から数える（名前と★の間は詰まる）
			const from = b.x1 - (CW - X.star) * s; let first = null;
			for (let q = Math.round(from - 40 * s); q < b.x1; q++) { const v = at(q, b.y0 + h * 0.5); if (v[0] > 235 && v[1] > 170 && v[2] < 110) { first = q; break; } }
			for (let q = 0; q < 3 && first != null; q++) { const v = at(first + (q * X.starGap + X.starW / 2) * s, b.y0 + h * 0.5); if (v[0] > 235 && v[1] > 170 && v[2] < 110) stars++; }
			(out[b.op] = out[b.op] || []).push([id, stars]);
		});
		return { w: c.width, h: c.height, cols: out, glow, boxes: P.last.boxes, px: (X0, Y) => at(X0, Y) };
	}
	const want = (counts, on) => { const o = {}; on.forEach((op) => { o[op] = Array.from({ length: counts[op] }, (_, r) => [idOf(op, r), starsOf(idOf(op, r))]); }); return o; };
	async function run(counts, o) {
		const toasts = [], orig = window.showToast; window.showToast = function (m) { toasts.push(String(m)); return orig.apply(this, arguments); };
		try { const r = await UmaFactorSelectPanel.runVideo(source(counts, planOf(counts), o)); return { r, toasts, warn: Array.from(document.querySelectorAll('#fsel-wrap .sr-warn p'), (p) => p.textContent) }; } finally { window.showToast = orig; }
	}
	/** 名前の読み取りの代わり: names[op][灰色の札の番号] を読んだことにする（本物の OCR は使わない） */
	function fakeRead(names) {
		window.__reads = 0;
		UmaOcrPool.open = async () => ({ worker: () => ({}), close() {} });
		window.processPersonImages = async (w, files, label) => {
			window.__reads++;
			const op = Number(/factor-select-(\d+)-/.exec(files[0].name)[1]) - 1, rows = names[op] || [];
			return { lines: rows.map((n, i) => ({ text: n || '', conf: 95, stars: 1, starsReliable: true, rowKey: '0:' + i })), geometry: [{ rows: rows.map(() => ({})) }], skipped: [], warned: [] };
		};
	}
	return { source, planOf, readBack, want, run, fakeRead, tagOf, idOf, CH, CW };
})();
`;
const COUNTS = [14, 10, 19, 12, 16, 7];
const LABELS = ['再獲得因子5', '再獲得因子4', '再獲得因子3', '再獲得因子2', '再獲得因子1', '元因子'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const GREEN = hex('#2F9E1F'), RED = hex('#E53935');

export async function register359(env) {
	const { block, assert, base } = env;
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const open = async (file) => { const sp = await openVideoPage(env, base, file, 'on'); sp.page.setDefaultTimeout(30000); await sp.page.addScriptTag({ content: SCENE }); return sp; };
	const openTab = async (page) => { await page.click('#personset-tabs [data-tab-id="fsel"]'); await page.waitForSelector('#fsel-wrap .sr-panel'); };
	const ready = (page) => page.waitForFunction(() => UmaFactorSelectPanel.peek().png && document.querySelector('#fsel-wrap .fs-box img'));
	const back = (page) => page.evaluate(async () => { const r = await __fsel.readBack(); delete r.px; return r; });

	for (const file of ['special', 'exam']) {
		const N = file === 'special' ? 'UmaStar' : 'UmaExam';
		await block(`T359(1) ${N} タブの並びと大きさ・「＋」「β」が無い・撮る画面の絵（360・390・1280px）`, async () => {
			const sp = await open(file), page = sp.page;
			const labels = ['親Aセット', '親Bセット', '本育成', '因子選択'];
			for (const w of [360, 390, 1280]) {
				await page.setViewportSize({ width: w, height: 800 });
				const m = await page.evaluate(() => {
					const seen = (e) => { const c = e.cloneNode(true), rest = e.querySelector('.skillres-tab-rest'); if (rest && getComputedStyle(rest).display === 'none') c.querySelector('.skillres-tab-rest').remove(); return c.textContent; };
					const tabs = [...document.querySelectorAll('#personset-tabs .uma-subtab')], mode = document.getElementById('upload-mode').getBoundingClientRect(), b = document.querySelector('[data-upload-mode-btn="video"]');
					const strip = document.querySelector('#personset-tabs .uma-subtabs');
					return { labels: tabs.map((t) => seen(t.querySelector('.uma-subtab-label'))), font: tabs.map((t) => parseFloat(getComputedStyle(t).fontSize)), h: tabs.map((t) => Math.round(t.getBoundingClientRect().height)),
						cut: tabs.filter((t) => { const l = t.querySelector('.uma-subtab-label'); return l.scrollWidth > l.clientWidth + 1; }).length, strip: strip.scrollWidth - strip.clientWidth,
						mode: [Math.round(mode.width), Math.round(mode.height)], modeFont: parseFloat(getComputedStyle(b).fontSize), hit: Math.round(b.offsetHeight - 2 * parseFloat(getComputedStyle(b, '::after').top)), modes: [...document.querySelectorAll('[data-upload-mode-btn]')].map((x) => x.textContent),
						beta: [...document.querySelectorAll('#upload-mode, .video-pick-row')].some((e) => /β/.test(e.textContent)), over: document.documentElement.scrollWidth - innerWidth };
				});
				const phone = w < 641;
				assert(same(m.labels, phone ? labels : labels.map((l) => (l === '本育成' ? '本育成結果' : l))), `T359(1) ${N} ${w}px タブの名前（「＋」は付かない）`, m.labels);
				assert(m.cut === 0 && m.strip <= 0 && m.over <= 0 && m.h.every((h) => h === 30), `T359(1) ${N} ${w}px 1行に収まり、字が切れず、高さは 30px`, m);
				assert(same(m.mode, phone ? [87, 28] : m.mode) && m.modeFont === (phone ? 12 : 13) && m.hit >= 44 && (phone || m.mode[1] === 32), `T359(1) ${N} ${w}px 「静止画｜動画」の枠（スマホは 87×28・字 12px・押せる高さ 44px 以上）`, [m.mode, m.modeFont, m.hit]);
				assert(!phone || (m.font[2] === 10 && m.font[0] === 11), `T359(1) ${N} ${w}px 「本育成」「因子選択」の字は 10px`, m.font);
				assert(!m.beta && same(m.modes, ['静止画', '動画']), `T359(1) ${N} ${w}px 「β」が無い`, m.modes);
			}
			await page.setViewportSize({ width: 390, height: 800 });
			await page.click('#personset-tabs [data-tab-id="skill"]');
			const pic = await page.evaluate(() => { const p = document.querySelector('#skillres-wrap .shot-guide-pic'), b = document.querySelector('#skillres-wrap .video-pick-btn'), r = p.getBoundingClientRect(), q = b.getBoundingClientRect(); return { name: p.getAttribute('aria-label'), size: [Math.round(r.width), Math.round(r.height)], left: r.right < q.left, h: Math.round(q.height), text: p.textContent, img: p.querySelectorAll('image,text').length }; });
			assert(pic.name === '撮る画面：ウマ娘詳細' && same(pic.size, [100, 103]) && pic.left && pic.h >= 44 && !pic.text && !pic.img, `T359(1) ${N} 本育成の選ぶボタンの左に絵（字も写真も無い）`, pic);
			{
				await page.click('[data-upload-mode-btn="shot"]');
				const pick = await page.evaluate(() => { const p = document.querySelector('#skillres-wrap .shot-guide-pic').getBoundingClientRect(), b = document.querySelector('#skillres-wrap .sr-pick').getBoundingClientRect(); return p.right < b.left && b.top >= p.top && b.bottom <= p.bottom && Math.round(b.height); });
				assert(pick, `T359(1) ${N} 静止画でも「画像を選ぶ」の左に絵`);
				await openTab(page);
				const look = () => page.evaluate(() => { const see = (q) => { const e = document.querySelector('#fsel-wrap ' + q), r = e && e.getBoundingClientRect(); return r && r.width ? [Math.round(r.left), Math.round(r.height)] : null; }, p = document.querySelector('#fsel-wrap .shot-guide-pic'); return { image: see('.sr-pick'), video: see('.video-pick-btn'), right: p.getBoundingClientRect().right, pic: p.getAttribute('aria-label'), bar: document.getElementById('upload-bar').hidden, hidden: ['personset-A-wrap', 'personset-B-wrap', 'skillres-wrap'].every((i) => document.getElementById(i).hidden), off: document.querySelectorAll('[data-upload-mode-btn]:disabled').length }; });
				const f = await look();
				assert(f.image && !f.video && f.image[0] > f.right && f.image[1] === pick && f.pic === '撮る画面：因子選択' && f.bar && f.hidden && !f.off, `T359(1) ${N} 因子選択の「静止画」: 絵の右に「画像を選ぶ」だけが出る（本育成と同じ大きさ）・下の処理のボタンは出ない`, [f, pick]);
				await page.click('[data-upload-mode-btn="video"]');
				const v = await look();
				assert(!v.image && v.video && v.video[0] > v.right && v.video[1] >= 44 && !v.off, `T359(1) ${N} 因子選択の「動画」: 絵の右に「動画を選ぶ」`, v);
				await page.click('#personset-tabs [data-tab-id="0"]');
				const g = await page.evaluate(() => ({ mode: document.body.getAttribute('data-upload-mode'), wrap: document.getElementById('fsel-wrap').hidden, a: document.getElementById('personset-A-wrap').hidden }));
				assert(g.mode === 'video' && g.wrap && !g.a, `T359(1) ${N} 親Aセットに戻る（選んだ入れ方のまま）`, g);
			}
			assert(jsErrors(sp.errors).length === 0, `T359(1) ${N} コンソールのエラーは0`, jsErrors(sp.errors));
			await sp.ctx.close();
		});
	}

	await block('T359(2) 因子選択の取り込み: 6列の名前・札の並び・★・指の光が残らない・横画面の録画・3つの選択肢', async () => {
		const sp = await open('special'), page = sp.page;
		await openTab(page);
		const r = await page.evaluate((c) => __fsel.run(c), COUNTS);
		assert(r.r.ok && r.warn.length === 0 && r.toasts.includes('因子選択の画像を作りました'), 'T359(2) 取り込めて、知らせが出て、注意は出ない', r);
		await ready(page);
		const p = await page.evaluate(() => UmaFactorSelectPanel.peek()), b = await back(page);
		assert(same(p.options.map((o) => o.label), LABELS) && same(p.options.map((o) => [o.cards, o.count]), COUNTS.map((c) => [c, c])), 'T359(2) 列の名前と枚数', p.options);
		const want = await page.evaluate((c) => __fsel.want(c, [0, 1, 2, 3, 4, 5]), COUNTS);
		assert(same(b.cols, want), 'T359(2) どの列も、札の並びと★が元の画面と同じ（抜け・重なり・1行ずれなし）', b.cols);
		assert(b.glow < 40, 'T359(2) 指の光が残らない', b.glow);
		assert(await page.evaluate(() => !document.querySelector('#fsel-wrap .shot-guide') && persons.every((q) => q.files.length === 0)), 'T359(2) 取り込んだあとは絵が消え、親A・親B の枠には何も入らない');
		const w = await page.evaluate((c) => __fsel.run(c, { wide: true }), COUNTS);
		await ready(page);
		const bw = await back(page);
		assert(w.r.ok && same(bw.cols, want), 'T359(2) 横画面の録画でも同じ', [w, bw.cols]);
		const c3 = [9, 15, 11], t = await page.evaluate((c) => __fsel.run(c), c3);
		await ready(page);
		const p3 = await page.evaluate(() => UmaFactorSelectPanel.peek()), b3 = await back(page);
		assert(t.r.ok && same(p3.options.map((o) => o.label), ['再獲得因子2', '再獲得因子1', '元因子']) && same(b3.cols, await page.evaluate((c) => __fsel.want(c, [0, 1, 2]), c3)), 'T359(2) 選択肢が3つの画面', [p3.options, b3.cols]);
		// 途中で終わった動画
		const cut = await page.evaluate(async (c) => { const plan = __fsel.planOf(c); plan.splice(4); plan.push({ op: 1, from: 0, to: 0.3, dur: 0.8 }, { op: 1, from: 0.3, to: 0.3, dur: 0.6 }); await UmaFactorSelectPanel.runVideo(__fsel.source(c, plan)); return [...document.querySelectorAll('#fsel-wrap .sr-warn p')].map((e) => e.textContent); }, [14, 19, 12]);
		assert(same(cut, ['元因子 は動画に写っていません。', '再獲得因子1 は一番下まで写っていないようです。画像は写っている所までです。']), 'T359(2) 写っていない列・途中までの列を知らせる', cut);
		assert(jsErrors(sp.errors).length === 0, 'T359(2) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});

	await block('T359(3) 列の名前のボタンで列を外す・戻す: 残りが広がる・保存する画像も同じ・最後の1列は外せない', async () => {
		const sp = await open('special'), page = sp.page;
		await page.setViewportSize({ width: 390, height: 800 });
		await openTab(page);
		await page.evaluate((c) => __fsel.run(c), COUNTS);
		await ready(page);
		const state = () => page.evaluate(() => { const i = document.querySelector('#fsel-wrap .fs-box img'), a = document.querySelector('#fsel-wrap [data-fs-dl]'), bs = [...document.querySelectorAll('#fsel-wrap .fs-col')]; return { src: i && i.src, href: a.href, card: (() => { const q = UmaFactorSelectPanel.peek().last, b = q.boxes[0]; return i ? (b.x1 - b.x0) * i.getBoundingClientRect().width / i.naturalWidth : 0; })(), pressed: bs.map((b) => b.getAttribute('aria-pressed') === 'true'), h: Math.min(...bs.map((b) => b.offsetHeight)), over: document.documentElement.scrollWidth - innerWidth, cut: bs.filter((b) => b.scrollWidth > b.clientWidth + 1).length }; });
		const flip = async (i) => { const old = (await state()).href; await page.click(`#fsel-wrap [data-fs-col="${i}"]`); await page.waitForFunction((o) => { const im = document.querySelector('#fsel-wrap .fs-box img'), a = document.querySelector('#fsel-wrap [data-fs-dl]'); return im && a.href && a.href !== o && im.src === a.href; }, old); };
		const s6 = await state(), png6 = await back(page);
		assert(s6.pressed.every(Boolean) && s6.pressed.length === 6 && s6.h >= 44 && s6.over <= 0 && s6.cut === 0 && s6.src === s6.href, 'T359(3) はじめは6列とも入っている（390px で字が切れない・高さ 44px 以上）', s6);
		for (const i of [0, 1, 3, 4]) await flip(i);
		const s2 = await state(), b2 = await back(page);
		assert(same(b2.cols, await page.evaluate((c) => __fsel.want(c, [2, 5]), COUNTS)) && s2.src === s2.href, 'T359(3) 残した2列だけが元の順に並び、保存する画像も同じ', b2.cols);
		assert(s2.card > s6.card * 2, 'T359(3) 残りの列が広がって字が大きくなる', [s6.card, s2.card]);
		await flip(2);
		await page.click('#fsel-wrap [data-fs-col="5"]');
		assert(await page.evaluate(() => UmaFactorSelectPanel.peek().on.join() === '5' && document.body.innerText.includes('1列は残してください')), 'T359(3) 最後の1列は外せず、知らせが出る');
		for (const i of [4, 3, 2, 1, 0]) await flip(i);
		const again = await back(page);
		assert(again.w === png6.w && again.h === png6.h && same(again.cols, png6.cols), 'T359(3) 全部戻すと、はじめと同じ画像', [again.w, again.h, png6.w, png6.h]);
		assert(jsErrors(sp.errors).length === 0, 'T359(3) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});

	await block('T359(4) 枠と手の色: ②で選んだスキルの札だけ・分類マーカー・列を外しても同じ札・「トレーナーアビリティ」の印に線が重ならない', async () => {
		const sp = await open('special'), page = sp.page;
		await page.setViewportSize({ width: 1280, height: 900 });
		// 札の名前にする白スキルを一覧から取り、前の半分だけを②で選ぶ
		const names = await page.evaluate(async (counts) => {
			await UmaSkillDeckCore.loadSkillPtData(false).catch(() => {});
			const all = allSkillNamesDictionary().list.filter((n) => /^[぀-ヿ一-龯]{3,7}$/.test(n)), M = UmaSkillDeckCore.getMasterSkills().filter((s) => all.includes(s.name));
			const use = M.slice(0, 40), out = counts.map((c, op) => Array.from({ length: c - 3 }, (_, i) => use[(op * 7 + i * 3) % use.length].name));
			__fsel.fakeRead(out);
			window.__pick = use.slice(0, 20);
			return out;
		}, COUNTS);
		await openTab(page);
		await page.evaluate((c) => __fsel.run(c), COUNTS);
		await ready(page);
		assert(await page.evaluate(() => UmaFactorSelectPanel.peek().names === null && window.__reads === 0 && UmaFactorSelectPanel.peek().last.marks === 0), 'T359(4) ②で何も選んでいなければ、名前は読まず枠も付かない');
		const choose = (n) => page.evaluate((n) => { onDeckScopeSelected({ skillIds: __pick.slice(0, n).map((s) => s.id), tiers: {} }); selectPersonSet('0'); }, n).then(async () => { await page.waitForTimeout(100); await openTab(page); });
		await choose(20);
		await page.waitForFunction(() => UmaFactorSelectPanel.peek().names && UmaFactorSelectPanel.peek().last.marks > 0);
		await page.waitForTimeout(400); await ready(page);
		// 札ごとに、左の縁の色が枠の色か・選んだスキルかを突き合わせる
		const check = (rgb) => page.evaluate(async ([names, rgb]) => {
			const r = await __fsel.readBack(), inn = new Set(currentPick()), bad = []; let on = 0;
			function currentPick() { return UmaSkillDeckCore.getSkillEntries(deckScope.skillIds).map((e) => e.name); }
			r.boxes.forEach((b) => { const v = r.px(b.x0, (b.y0 + b.y1) / 2), framed = rgb.every((c, i) => Math.abs(c - v[i]) < 12), want = b.i >= 0 && inn.has(names[b.op][b.i]); if (framed) on++; if (framed !== want) bad.push([b.op, b.row, v]); });
			return { on, bad, n: r.boxes.length };
		}, [names, rgb]);
		const g6 = await check(GREEN);
		assert(g6.on > 20 && g6.bad.length === 0 && g6.n === COUNTS.reduce((a, b) => a + b), 'T359(4) 分類マーカーなし: 選んだスキルの札だけに緑の枠', g6);
		const reads = await page.evaluate(() => window.__reads);
		for (const i of [0, 3]) await page.click(`#fsel-wrap [data-fs-col="${i}"]`);
		await page.waitForTimeout(500); await ready(page);
		const g4 = await check(GREEN);
		assert(g4.on > 10 && g4.bad.length === 0, 'T359(4) 列を外しても、枠は同じ札に付く', g4);
		const tag = await page.evaluate(async () => { const r = await __fsel.readBack(); let n = 0, bad = 0; r.boxes.forEach((b) => { if (!b.tag) return; n++; const v = r.px((b.tag.x0 + b.tag.x1) / 2, b.y0 + (b.tag.y1 - b.y0) * 0.72), u = r.px(b.tag.x0 + (b.tag.x1 - b.tag.x0) * 0.08, b.y0); if (!(u[0] > 225 && u[1] < 60) || !(v[0] > 225 && v[1] < 60)) bad++; }); return { n, bad, want: r.boxes.filter((b) => __fsel.tagOf(__fsel.idOf(b.op, b.row))).length }; });
		assert(tag.n > 3 && tag.n === tag.want && tag.bad === 0, 'T359(4) 「トレーナーアビリティ」の印の上に枠の線が載らない', tag);
		// ②の選択を変えると、読み直さずに付け替える
		await choose(6);
		await page.waitForTimeout(700); await ready(page);
		const g3 = await check(GREEN);
		assert(g3.bad.length === 0 && g3.on > 0 && g3.on < g4.on && (await page.evaluate(() => window.__reads)) === reads && reads === 6, 'T359(4) ②を変えると枠が付け替わり、名前は読み直さない', [g3, reads]);
		// 分類マーカー
		// 種類は②の因子周回から決まる。ここでは、選んだスキルに種類を順に割り当てる
		await page.evaluate(() => { const ids = UmaSkillDeckCore.markers.list.filter((m) => m.imageTint).map((m) => m.id), kinds = {}; __pick.slice(0, 6).forEach((s, i) => { if (i !== 5) kinds[s.id] = ids[i % ids.length]; }); deckTemplateManager.getMarkerKinds = () => kinds; });
		await page.check('#fsel-wrap [data-fs-marker]');
		await page.waitForTimeout(500); await ready(page);
		const mk = await page.evaluate(async (names) => { const kinds = deckMarkerKindByName(), r = await __fsel.readBack(), bad = []; let on = 0; r.boxes.forEach((b) => { const k = b.i >= 0 ? kinds[names[b.op][b.i]] : null; if (!k) return; on++; const h = factorFrameStyleOf(k).frame, v = r.px(b.x0, (b.y0 + b.y1) / 2); if ([1, 3, 5].some((i, q) => Math.abs(parseInt(h.slice(i, i + 2), 16) - v[q]) > 12)) bad.push([b.op, b.row, h, v]); }); return { on, bad, saved: localStorage.getItem('uma-special-fsel-form'), h: r.h }; }, names);
		assert(mk.on > 0 && mk.bad.length === 0 && mk.saved === '{"marker":true}', 'T359(4) 分類マーカー: 種類の色の枠になり、選んだことを覚える', mk);
		await page.uncheck('#fsel-wrap [data-fs-marker]');
		await page.waitForTimeout(500); await ready(page);
		assert((await back(page)).h < mk.h, 'T359(4) 「枠の見かた」は分類マーカーのときだけ出る');
		// 手で付けた色: 列を外して戻しても同じ札に残る
		await page.click('#fsel-wrap [data-fs-act="color"]');
		await page.waitForFunction(() => UmaManualColor.current() && !UmaManualColor.current().busy());
		const n0 = await page.evaluate(() => Number(document.querySelector('.mc').dataset.mcRenders));
		const at = await page.evaluate(() => { const sc = document.querySelector('.mc-scroll'), c = sc.querySelector('canvas'), b = UmaManualColor.current().boxes[1]; sc.scrollTop = 0; sc.scrollLeft = 0; const r = c.getBoundingClientRect(), k = r.width / c.width; return { x: r.left + (b.x0 + b.x1) / 2 * k, y: r.top + (b.y0 + b.y1) / 2 * k }; });
		await page.mouse.click(at.x, at.y);
		await page.waitForFunction((n) => Number(document.querySelector('.mc').dataset.mcRenders) > n && !UmaManualColor.current().busy(), n0);
		await page.click('.mc-close');
		await page.waitForFunction(() => !document.querySelector('.mc'));
		await page.waitForTimeout(500); await ready(page);
		const colored = () => page.evaluate(async () => { const r = await __fsel.readBack(), b = r.boxes.find((q) => q.op === 1 && q.row === 1); return b ? r.px(b.x0, (b.y0 + b.y1) / 2) : null; });
		const c1 = await colored(), list = await page.evaluate(() => UmaFactorSelectPanel.peek().colors);
		assert(same(Object.keys(list), ['1:1']) && !!c1 && c1[0] > 200 && c1[1] < 110, 'T359(4) 押した札（再獲得因子4 の2枚目）に色が付く', [list, c1]);
		for (const step of [1, 0, 1]) { await page.click(`#fsel-wrap [data-fs-col="${step}"]`); await page.waitForTimeout(300); }
		await ready(page);
		assert(same(await colored(), c1), 'T359(4) その列を外して戻しても、ほかの列を足しても、同じ札に色が残る');
		assert(jsErrors(sp.errors).length === 0, 'T359(4) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});

	await block('T359(5) クリアと「元に戻す」・画面の無い動画の文・取り消し・ウィンドウの取り込み', async () => {
		const sp = await open('special'), page = sp.page;
		await openTab(page);
		const none = await page.evaluate(async () => {
			const r = await UmaFactorSelectPanel.runVideo(UmaVideoFrames.canvasSource({ width: 720, height: 1000, duration: 3, exact: true, draw(t, x, w, h) { x.fillStyle = 'rgb(200,210,230)'; x.fillRect(0, 0, w, h); } }));
			return { ok: r.ok, text: document.querySelector('#fsel-wrap .fs-error').textContent.trim(), pic: !!document.querySelector('#fsel-wrap .shot-guide') };
		});
		assert(!none.ok && none.pic && none.text === '動画の中に「因子選択」の画面が見つかりませんでした。「因子選択」を開いてから撮り直してください。', 'T359(5) 画面の無い動画の文', none);
		await page.evaluate((c) => __fsel.run(c), [9, 12, 7]);
		await ready(page);
		assert(await page.evaluate(() => !document.querySelector('#fsel-wrap .fs-error')), 'T359(5) 次に取り込めたら、前の失敗の文は消える');
		const before = await back(page);
		// 取り消し: 前の画像は残る
		const ab = await page.evaluate(async (c) => { const run = UmaFactorSelectPanel.runVideo(__fsel.source(c, __fsel.planOf(c))); await new Promise((r) => setTimeout(r, 300)); document.querySelector('#fsel-wrap [data-fs-act="abort"]').click(); return run; }, COUNTS);
		await ready(page);
		assert(ab.aborted && same((await back(page)).cols, before.cols) && await page.evaluate(() => !document.querySelector('#fsel-wrap .fs-progress') && !UmaFactorSelectPanel.busy()), 'T359(5) 取り消すと、前の画像のまま', ab);
		await page.click('#fsel-wrap [data-fs-act="clear"]');
		assert(await page.evaluate(() => !UmaFactorSelectPanel.peek().options && !!document.querySelector('#fsel-wrap .shot-guide') && !document.querySelector('#fsel-wrap .fs-box')), 'T359(5) クリアすると、はじめの画面に戻る');
		await page.click('#deck-undo-btn');
		await ready(page);
		assert(same((await back(page)).cols, before.cols), 'T359(5) 「元に戻す」で戻る');
		const u1 = await page.evaluate(() => ({ btn: document.getElementById('deck-undo-btn').style.display, warn: document.body.innerText.includes('元に戻せませんでした') }));
		assert(u1.btn === 'none' && !u1.warn, 'T472: クリアを戻したら、失敗の知らせは出ず、記録も残らない', u1);
		// ウィンドウの取り込み: 描いた canvas を画面の共有の代わりに渡し、圧縮から製品のまま通す
		const c2 = [9, 8, 7];
		await page.evaluate((c) => {
			const src = __fsel.source(c, __fsel.planOf(c), { wide: true }), cv = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height }), cx = cv.getContext('2d', { willReadFrequently: true });
			window.__capDone = false;
			navigator.mediaDevices.getDisplayMedia = async () => {
				await src.drawAt(0, cx, cv.width, cv.height);
				const stream = cv.captureStream(30), t0 = performance.now(); let prev = -1;
				(async () => { for (;;) { const t = Math.min((performance.now() - t0) / 1000 - 2.5, prev + 1 / 15); prev = t; await src.drawAt(Math.max(0, Math.min(src.duration - 0.001, t)), cx, cv.width, cv.height); if (t >= src.duration) break; await new Promise((r) => setTimeout(r, 20)); } window.__capDone = true; })();
				return stream;
			};
		}, c2);
		await page.click('#fsel-wrap [data-fs-act="capture"]');
		await page.waitForFunction(() => { const f = document.querySelector('#fsel-wrap .cap-frame'); return f && !f.hidden; });
		const frame = await page.evaluate(() => { const f = document.querySelector('#fsel-wrap .cap-frame').getBoundingClientRect(), v = document.querySelector('#fsel-wrap .cap-video').getBoundingClientRect(); return { x: (f.left - v.left) / v.width, w: f.width / v.width, row: getComputedStyle(document.querySelector('#fsel-wrap .sr-video-row')).display }; });
		assert(Math.abs(frame.w - 720 / 1900) < 0.05 && Math.abs(frame.x - 900 / 1900) < 0.05 && frame.row === 'none', 'T359(5) 取り込み中は、一覧の場所に青い枠が出る', frame);
		await page.waitForFunction(() => window.__capDone);
		await page.click('#fsel-wrap [data-fs-act="cap-stop"]');
		await page.waitForFunction(() => !UmaFactorSelectPanel.busy() && UmaFactorSelectPanel.peek().options && UmaFactorSelectPanel.peek().options.length === 3 && UmaFactorSelectPanel.peek().options[1].cards === 8);
		await ready(page);
		const cap = await back(page), want = await page.evaluate((c) => __fsel.want(c, [0, 1, 2]), c2);
		assert(same(Object.keys(cap.cols), ['0', '1', '2']) && Object.keys(want).every((k) => same(cap.cols[k].map((v) => v[0]), want[k].map((v) => v[0]))), 'T359(5) ウィンドウの取り込みでも、札の並びが同じ', cap.cols);
		assert(jsErrors(sp.errors).filter((m) => !/因子選択|band/.test(m)).length === 0, 'T359(5) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});
	await block('T359(6) お知らせの小窓: UmaStar・UmaExam の文と画像・自動で開いて閉じると既読（390・1280px）', async () => {
		const DAY = '2026-12-27T12:00:00+09:00', LEAD = '育成完了後の「因子選択」の動画や画像から、選択肢を横に並べた1枚の画像を作れるようになりました。', COLS = '列の名前のボタンで、見比べる列だけを残せます。';
		const PAGES = [['special', '③', '②で選んだスキルに枠が付きます。', ['img/announce-fsel-2026-12-27.png', 1100, 526, true]], ['exam', '②', '「印」を選ぶと、対象スキルに印が付きます。', ['img/announce-fsel-exam-2026-12-27.png', 1100, 480, true]]];
		const read = (page) => page.evaluate(() => {
			const d = document.getElementById('ui-notice'), b = [...d.querySelectorAll('.notice-body > div[id^="ui-notice-body-"]')].filter((x) => !x.hidden), sec = b[0] && b[0].querySelector('.announce-sec'), im = b[0] && b[0].querySelector('img'), r = d.getBoundingClientRect(), i = im && im.getBoundingClientRect();
			return { open: !d.hidden, ids: b.map((x) => x.id), rows: sec ? [...sec.querySelectorAll('h3, p, li')].map((e) => e.textContent) : [], img: im && [im.getAttribute('src'), im.naturalWidth, im.naturalHeight, i.left >= r.left && i.right <= r.right], head: d.querySelector('.notice-head-date') ? d.querySelector('.notice-head-date').textContent + ' ' + d.querySelector('.notice-pager-count').textContent : '', label: (document.getElementById(d.getAttribute('aria-labelledby')) || {}).textContent, over: document.documentElement.scrollWidth - innerWidth };
		});
		await withNoticeClock(DAY, async () => {
			for (const [file, tab, mark, pic] of PAGES) for (const w of [390, 1280]) {
				const N = file + ' ' + w + 'px', r = await openPage(env.browser, base, file + '.html', { width: w, height: 844 });
				await r.page.waitForSelector('#ui-notice', { state: 'visible' });
				await r.page.waitForFunction(() => [...document.querySelectorAll('#ui-notice-body-fsel img')].every((i) => i.complete && i.naturalWidth));
				const d = await read(r.page);
				assert(same(d.ids, ['ui-notice-body-fsel']) && same(d.rows, ['「因子選択」の取り込み', LEAD, tab + 'の「因子選択」のタブで動画か画像を選びます。PC では、ゲームのウィンドウから直接取り込めます。', COLS, mark]), `T359(6) ${N} 自動で開き、文が承認された形と同じ`, d);
				assert(same(d.img, pic) && d.head === '2026/12/27 1 / 3' && d.label === 'お知らせ' && d.over <= 0, `T359(6) ${N} 画像・日付・3件のうちの1件目・横にはみ出さない`, d);
				await r.page.click('[data-notice-nav="older"]');
				assert(same((await read(r.page)).ids, ['ui-notice-body-video']), `T359(6) ${N} 次は動画のお知らせ`);
				await r.page.click('#ui-notice-ok');
				assert(await r.page.evaluate((k) => localStorage.getItem(k), 'uma-' + file + '-fsel-notice') === '2026-12-27-factor-select', `T359(6) ${N} 閉じると既読になる`);
				await r.page.waitForTimeout(250); await reloadReady(r.page); await r.page.waitForTimeout(1500);
				assert(!(await read(r.page)).open && jsErrors(r.errors).length === 0, `T359(6) ${N} 開き直しても出ない・エラー0`, jsErrors(r.errors));
				await r.ctx.close();
			}
		}, { fsel: true });
	});
}
