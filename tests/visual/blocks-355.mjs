// T355: 育成完了直後の小窓の因子一覧（タブが無く、親・祖1・祖2 が1列に続く3人分）の取り込み。作り物の画（canvasSource）で見る。
// run-smoke.mjs の末尾から register355() で呼ばれる（`npm run test:visual -- --only=T355`）。
// 作り物は 6人分（blocks-190 の SIX）の寸法だけを3人分の実測に替えたもの。札の番号（8ビットの升）を取り込んだ画から読み戻し、人ごとの並びを確かめる。
//  (1) 親Aセット: 3人の札の並び・顔・長く止まったカーソルのまねが残らない・知らせ・結合画像・親Bセットは変わらない
//  (2) 親Bセットで始めたら親Bセットに入る。一覧の途中から撮った動画・横画面（PC の録画）の3人分
//  (3) 見分け: 6人分・1人分・札の無い小窓を3人分と間違えない。因子の画面が無い動画は「見つかりませんでした」の文
//  (4) 読み直し: 3人分だけ、そのままの画と、灰色の地を白・字を黒にした画の2つを読む（6人分はそのままの画の1つだけ）
import { openVideoPage } from './blocks-189.mjs';
import { SIX } from './blocks-190.mjs';

const swap = (s, list) => list.reduce((a, [from, to]) => { if (a.split(from).length !== 2) throw new Error('T355: SIX の「' + from + '」が1つでない'); return a.replace(from, () => to); }, s);
const THREE = swap(SIX, [
	['window.__six =', 'window.__three ='],
	['LIST = [T + px(0.165), T + px(1.495)]', 'LIST = [T + px(0.1), T + px(1.522)]'],
	['CH = px(0.089), PITCH = px(0.111), PAD = px(0.022), BOXGAP = px(0.028)', 'CH = px(0.087), PITCH = px(0.107), PAD = px(0.031), BOXGAP = px(0.026)'],
	['px(0.032) + heights.reduce((s, h) => s + h + BOXGAP, 0) + px(0.16)', 'px(0.072) + heights.reduce((s, h) => s + h + BOXGAP, 0)'],
	['let y = px(0.032);', "x.fillStyle = 'rgb(110,190,10)'; x.fillRect(px(0.05), px(0.021), px(0.9), px(0.034)); let y = px(0.072);"],
	['x.fillRect(px(0.19), y, px(0.765), heights[k])', 'x.fillRect(px(0.19), y, px(0.755), heights[k])'],
	["x.fillStyle = '#fff'; x.fillRect(px(0.025), TAB[0], px(0.95), TAB[1] - TAB[0]);", ''],
	["x.fillStyle = 'rgb(110,190,10)'; x.fillRect(px(tab === 1 ? 0.025 : 0.5), TAB[0], px(0.475), TAB[1] - TAB[0]);", ''],
	["x.fillStyle = 'rgb(90,70,60)'; [0.2, 0.68].forEach((f) => x.fillRect(px(f), TAB[0] + px(0.02), px(0.09), px(0.022)));", '']
]);

const RUN = String.raw`
window.__runThree = async function (scene, set) {
	const S = __three, P = S.person, d = S.doc([P(1, 14), P(2, 9), P(3, 11)]), docs = { 1: d, 2: d };
	let plan = S.scroll(1, 0, d.end), effect = null, src;
	// カーソルのまね: 止まっている 3.5秒のほとんどで、同じ札の上に丸がある（止まっている間の控えの多数決では残る）
	if (scene === 'cursor') { plan = [{ tab: 1, dur: 3.5, from: 0, to: 0 }].concat(plan); effect = { t0: 0, t1: 3.4, y: 7 * S.PITCH }; }
	if (scene === 'middle') plan = S.scroll(1, 3 * S.PITCH, d.end);
	if (scene === 'none') src = UmaVideoFrames.canvasSource({ width: S.W, height: S.H, duration: 3, exact: true, draw(t, x, w, h) { x.fillStyle = 'rgb(200,210,230)'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgb(60,70,120)'; for (let i = 0; i < 9; i++) x.fillRect(w * 0.1, h * (0.1 + i * 0.09), w * 0.8, h * 0.03); } });
	else src = S.source(docs, plan, effect);
	if (scene === 'landscape') src = S.landscape(src);
	for (let i = 0; i < 6; i++) {
		const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.fillStyle = 'rgb(' + (i * 40) + ',90,90)'; x.fillRect(0, 0, 24, 24);
		const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
		persons[i].files = [new File([blob], 'old-' + i + '.png', { type: 'image/png' })]; persons[i].video = null; renderPersonImageList(i);
	}
	devGeometry = [];
	const toasts = [], orig = window.showToast;
	window.showToast = function (m) { toasts.push(String(m)); return orig.apply(this, arguments); };
	let result;
	try { activePersonSet = set || 0; renderPersonSetTabs(); videoPending = { setIdx: activePersonSet }; result = await onVideoChosen(src, {}); }
	finally { window.showToast = orig; }
	const slots = [];
	for (let i = 0; i < 6; i++) {
		const p = persons[i], ids = [], faces = [];
		let effectPx = 0, green = 0;
		for (const f of p.files) {
			if (!f.factorList6) continue;
			const bmp = await createImageBitmap(f), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
			const x = c.getContext('2d', { willReadFrequently: true }), k = bmp.width / (S.W * 0.92); x.drawImage(bmp, 0, 0);
			for (const card of f.factorList6.cards) {
				let id = 0;
				for (let b = 0; b < 8; b++) if (x.getImageData(Math.round((S.W * (0.585 + b * 0.016 + 0.006) - Math.round(S.W * 0.025)) * k), Math.round(card.y + card.h * 0.5), 1, 1).data[0] < 128) id |= 1 << b;
				ids.push(id);
			}
			const all = x.getImageData(0, 0, c.width, c.height).data;
			for (let q = 0; q < all.length; q += 4) if (all[q] < 175 && all[q + 1] > 210 && all[q + 2] > 225 && all[q + 1] - all[q] > 60 && all[q + 2] - all[q + 1] < 45) effectPx++;
			const g = f.factorList6.face;
			if (g) { faces.push([g.w, g.h]); const a = x.getImageData(g.x, g.y, g.w, 3).data; for (let q = 0; q < a.length; q += 4) if (a[q + 1] > a[q] + 40 && a[q + 1] > a[q + 2] + 80) green++; }
		}
		slots.push({ n: p.files.length, old: p.files.length === 1 && p.files[0].name === 'old-' + i + '.png', ids, faces: faces.length, green, effectPx, type: p.video && p.video.list ? p.video.list.type : null, unc: p.video ? p.video.uncertain.filter(Boolean).length : null });
	}
	const imgs = [];
	for (const id of ['A', 'B']) { const im = document.querySelector('#personset-' + id + '-wrap .video-result img'); if (im) await im.decode().catch(() => {}); imgs.push(im ? [im.naturalWidth, im.naturalHeight] : null); }
	const e = document.querySelector('#video-error .video-error-text');
	return { ok: !!(result && result.ok), toasts, slots, imgs, partial: videoPartial.slice(), error: e ? e.textContent.trim() : null, logs: devGeometry.filter((l) => /^\[因子一覧\]/.test(l)) };
};
`;

const NAME = { special: 'UmaStar', exam: 'UmaExam' };
const ids = (seed, n) => Array.from({ length: n }, (_, i) => seed * 32 + i);
const FULL = [ids(1, 14), ids(2, 9), ids(3, 11)];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function register355(env) {
	const { block, assert, base } = env;
	const unexpected = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|本文の帯|使えるフレームが少なすぎる|すべて同じ場所が写っている|横画面のパネルが見つからない/.test(m));
	const open = async (file) => {
		const sp = await openVideoPage(env, base, file, 'on');
		sp.page.setDefaultTimeout(180000);
		for (const s of [SIX, THREE, RUN]) await sp.page.addScriptTag({ content: s });
		return sp;
	};
	const run = (page, scene, set) => page.evaluate(([s, k]) => __runThree(s, k), [scene, set || 0]);
	const brief = (r) => ({ ok: r.ok, cards: r.slots.map((s) => s.ids.length), old: r.slots.map((s) => s.old), toasts: r.toasts, partial: r.partial, error: r.error, logs: r.logs });

	for (const file of ['special', 'exam']) {
		const N = NAME[file];
		await block(`T355(1) ${N} 3人分の因子一覧: 親・祖1・祖2 の札の並び・顔・止まったカーソルが残らない・知らせ・結合画像`, async () => {
			const sp = await open(file);
			const r = await run(sp.page, 'cursor');
			assert(r.ok && !r.error && r.logs.some((l) => /見分け: list3/.test(l)), `T355(1) ${N} 3人分と見分けて取り込む`, brief(r));
			assert(same(r.slots.slice(0, 3).map((s) => s.ids), FULL), `T355(1) ${N} 青い札の順に親A・祖A1・祖A2（抜け・重なり・入れ替わりなし）`, r.slots.slice(0, 3).map((s) => s.ids));
			assert(r.slots.slice(0, 3).every((s) => s.type === 'list6' && s.faces === 1 && s.unc === 0) && r.partial.every((p) => p == null), `T355(1) ${N} 3人とも顔があり、確かでない印と「途中まで」の知らせは出ない`, r.slots.map((s) => [s.type, s.faces, s.unc]).concat([r.partial]));
			assert(r.slots[0].green < 20, `T355(1) ${N} 親の顔の上に「因子」の緑の帯が入らない`, r.slots.map((s) => s.green));
			// 地の画にも水色に近い画素（字と縁のぼかし）が少しある。丸が1枚の札に残ると 3,000 を超える
			assert(r.slots.slice(0, 3).every((s) => s.effectPx < 600), `T355(1) ${N} 長く止まったカーソルのまねが残らない`, r.slots.map((s) => s.effectPx));
			assert(r.slots.slice(3).every((s) => s.old) && !r.imgs[1] && !!r.imgs[0] && (file === 'special' ? r.imgs[0][0] === 2400 && r.imgs[0][1] > 600 : r.imgs[0][0] > 800 && r.imgs[0][1] > 800), `T355(1) ${N} 親Aセットの結合画像ができ、親Bセットは変わらない`, [r.imgs, r.slots.map((s) => s.old)]);
			assert(same(r.toasts.filter((t) => t.includes('取得しました')), ['親Aセットを取得しました']), `T355(1) ${N} 知らせは「親Aセットを取得しました」`, r.toasts);
			assert(unexpected(sp.errors).length === 0, `T355(1) ${N} 想定の外のコンソールのエラーなし`, unexpected(sp.errors).slice(0, 3));
			await sp.ctx.close();
		});

		await block(`T355(2) ${N} 親Bセットで始めた3人分・一覧の途中から撮った動画・横画面の録画`, async () => {
			const sp = await open(file);
			const b = await run(sp.page, 'plain', 1);
			assert(b.ok && same(b.slots.slice(3).map((s) => s.ids), FULL) && b.slots.slice(0, 3).every((s) => s.old) && !!b.imgs[1], `T355(2) ${N} 親Bセットに入り、親Aセットは変わらない`, brief(b));
			const m = await run(sp.page, 'middle');
			assert(m.ok && same(m.slots.slice(1, 3).map((s) => s.ids), FULL.slice(1)) && same(m.slots[0].ids, FULL[0].slice(-m.slots[0].ids.length)) && m.slots[0].ids.length >= 10, `T355(2) ${N} 途中から撮っても、写った札だけが順に並ぶ`, brief(m));
			assert(same(m.slots.slice(0, 3).map((s) => s.unc), [1, 0, 0]), `T355(2) ${N} 青い札が写っていない親だけに、確かでない印が付く`, m.slots.map((s) => s.unc));
			const l = await run(sp.page, 'landscape');
			assert(l.ok && same(l.slots.slice(0, 3).map((s) => s.ids.length), FULL.map((x) => x.length)), `T355(2) ${N} 横画面の録画でも3人の札がそろう`, brief(l));
			assert(unexpected(sp.errors).length === 0, `T355(2) ${N} 想定の外のコンソールのエラーなし`, unexpected(sp.errors).slice(0, 3));
			await sp.ctx.close();
		});

		await block(`T355(3) ${N} 見分け: ほかの因子一覧と取り違えない・因子の画面が無い動画の文`, async () => {
			const sp = await open(file);
			const t = await sp.page.evaluate(async () => {
				const type = async (src) => { const r = await UmaFactorList.detect(src, { at: 0 }); return r ? r.type : null; };
				const six = __six, three = __three, d6 = six.doc([six.person(1, 14)]), d3 = three.doc([three.person(1, 14), three.person(2, 9)]);
				const empty = document.createElement('canvas'); empty.width = three.W; empty.height = d3.canvas.height; const x = empty.getContext('2d'); x.fillStyle = 'rgb(240,240,240)'; x.fillRect(0, 0, empty.width, empty.height);
				return { three: await type(three.source({ 1: d3, 2: d3 }, three.scroll(1, 0, 0))), six1: await type(six.source({ 1: d6, 2: d6 }, six.scroll(1, 0, 0))), six2: await type(six.source({ 1: d6, 2: d6 }, six.scroll(2, 0, 0))),
					one: await type(__fl.src1()), empty: await type(three.source({ 1: { canvas: empty }, 2: { canvas: empty } }, three.scroll(1, 0, 0))) };
			});
			assert(same(t, { three: 'list3', six1: 'list6', six2: 'list6', one: 'list1', empty: null }), `T355(3) ${N} 3人分・6人分（両方のタブ）・1人分・札の無い小窓を見分ける`, t);
			const n = await run(sp.page, 'none');
			const want = await sp.page.evaluate(() => videoText('video.err.noscreenList'));
			assert(!n.ok && !!n.error && n.error.startsWith(want) && n.slots.every((s) => s.old), `T355(3) ${N} 因子の画面が無く動きも無い動画は「見つかりませんでした」の文（「読み込めませんでした」ではない）`, [n.error, want]);
			assert(unexpected(sp.errors).length === 0, `T355(3) ${N} 想定の外のコンソールのエラーなし`, unexpected(sp.errors).slice(0, 3));
			await sp.ctx.close();
		});

		await block(`T355(4) ${N} 読み直し: 3人分だけ、地と字の差をはっきりさせた画も読む`, async () => {
			const sp = await open(file);
			const r = await sp.page.evaluate(async () => {
				const one = async (people) => {
					const base = document.createElement('canvas'); base.width = 400; base.height = 60;
					const x = base.getContext('2d'); x.fillStyle = 'rgb(222,222,222)'; x.fillRect(0, 0, 400, 60); x.fillStyle = 'rgb(105,55,20)'; x.fillRect(100, 10, 200, 40);
					const seen = [], worker = { prepared() {}, recognize: async (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, set = new Set(); for (let q = 0; q < d.length; q += 4) set.add(d[q] + ',' + d[q + 1] + ',' + d[q + 2]); seen.push([set.has('222,222,222'), set.has('105,55,20'), set.has('0,0,0')]); return { data: { lines: [] } }; } };
					const got = await UmaFactorList.retry6({ first: [], base, detection: { rows: [{ x: 0, y: 0, w: 400, h: 60 }] }, rowStars: [{ stars: 1, reliable: true }], file: { factorList6: { people } }, imageKey: 0, worker, known: () => false });
					await Promise.all(got.reads.map((q) => q.job));
					return { rows: got.rows, reads: got.reads.length, same: got.reads.every((q) => JSON.stringify(q.placements) === JSON.stringify(got.reads[0].placements)), seen };
				};
				return { three: await one(3), six: await one(6) };
			});
			assert(same(r.three, { rows: [0], reads: 2, same: true, seen: [[true, true, false], [false, false, true]] }), `T355(4) ${N} 3人分は2つ（そのまま・灰色が白で字が黒）を、同じ並びで読む`, r.three);
			assert(same(r.six, { rows: [0], reads: 1, same: true, seen: [[true, true, false]] }), `T355(4) ${N} 6人分はそのままの画の1つだけ`, r.six);
			await sp.ctx.close();
		});
	}
}
