// T348: 動画の結合画像に、別の行の因子の名前・★を写し込まない検査と、本育成結果の継ぎ目の横線の検査。塊の見出しはすべて「T348」で始まる
// （`npm run test:visual -- --only=T348`）。run-smoke.mjs の末尾から register343() で呼ばれる。
//
// 一覧は同じ高さの行が並び、★とパネルの形も同じなので、記録の位置が2行ずれた画でも「合う」に見える。前は見込みの近く（±10・±120）だけで確かめていた。
//  (1) カーソルを消す処理（js/pc-capture.js の removePointer）: 1枚の記録の位置が1〜3行ずれていても、名前・★はその画のまま。位置の正しい画のカーソルは消える
//  (2) 光を消す処理（js/video-frames.js の selectFrames の effectVote）は、ずれの確かめ（全範囲）を画のずれ1〜4行で直に見る
//  (3) 本育成結果: コマの一覧の帯の下の縁に入った白い行が継ぎ目に残らず、スキルの数が変わらない。静止画のときと、中身の合わない継ぎ目は触らない
const HOST = '<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>T348 test</title><script>var devGeometry = [];</script>'
	+ ['common', 'stitch', 'video-frames', 'pc-capture', 'skill-result'].map((f) => '<script src="/js/' + f + '.js"></script>').join('') + '</head><body></body></html>';

const SYNTH343 = String.raw`
window.__t348 = (function () {
	const W = 1000, H = 1800, HE = 800, CH = 750, PITCH = 84;
	// 名前は 2〜4 字で、行ごとに違う（決まった種から作る）
	let seed = 20261226; const rnd = (n) => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((seed ^ (seed >>> 13)) >>> 0) % n; };
	const CHARS = '春夏秋冬東西南北天地星雪月花風雲山川海空光影巧者走法直線加速回復見極先行追込差切逃長短距離円熟末脚読心得意地'.split('');
	const uniq = Array.from({ length: 80 }, () => Array.from({ length: 2 + rnd(3) }, () => CHARS[rnd(CHARS.length)]).join(''));
	const stars = uniq.map(() => 1 + rnd(3));
	// よく似た名前が何行かおきに並ぶ一覧（「レースの真髄・力」「レースの真髄・速」のような並び）。全範囲で見ても位置が決まりにくい
	const alike = uniq.map((n, i) => CHARS[(i * 7) % 24] + CHARS[(i * 5 + 3) % 24] + ['巧者', '走法', '直線', '加速', '回復', '見極'][i % 6]);
	function sheet(names) {
		const doc = document.createElement('canvas'); doc.width = W; doc.height = PITCH * 40;
		const c = doc.getContext('2d');
		c.fillStyle = '#f3f4f1'; c.fillRect(0, 0, W, doc.height);
		names.forEach((n, i) => {
			const x = i % 2 ? 580 : 190, y = (i >> 1) * PITCH + 6;
			c.fillStyle = '#b9b7c4'; c.fillRect(x, y, 380, 66); c.fillStyle = '#e2e2e0'; c.fillRect(x, y + 2, 380, 60);
			c.fillStyle = '#7b4a1c'; c.font = 'bold 24px "Yu Gothic", sans-serif'; c.textBaseline = 'middle'; c.fillText(n, x + 52, y + 26);
			c.font = '30px sans-serif';
			for (let s = 0; s < 3; s++) { c.fillStyle = s < stars[i] ? '#f5b81c' : '#cfcfcf'; c.fillText('★', x + 140 + s * 33, y + 56); }
		});
		return doc;
	}
	const docs = { uniq: sheet(uniq), alike: sheet(alike) };
	function cursor(c, x, y) {
		c.beginPath(); [[0, 0], [0, 54], [13, 42], [23, 62], [32, 57], [22, 38], [40, 38]].forEach((p, i) => (i ? c.lineTo(x + p[0], y + p[1]) : c.moveTo(x + p[0], y + p[1])));
		c.closePath(); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#141414'; c.stroke();
	}
	const POS = [0, 170, 360, 540, 740, 910, 1100, 1290], at = [262, 250];   // カーソルは画面の同じ所（左の列の名前の上）に置いたまま
	function frame(k, ptr, doc) {
		const c = document.createElement('canvas'); c.width = W; c.height = H;
		const x = c.getContext('2d', { willReadFrequently: true });
		x.fillStyle = '#dfe6da'; x.fillRect(0, 0, W, H); x.drawImage(doc, 0, POS[k], W, CH, 0, HE, W, CH);
		if (ptr) cursor(x, at[0], HE + at[1]);
		return c;
	}
	const band = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, HE, W, CH).data;
	const blob = (c) => new Promise((r) => c.toBlob(r, 'image/png'));
	/** wrong 枚目の記録の位置を rows 行ずらして、カーソルを消す処理に通す。戻り値は画ごとの、カーソルの無い画と違う画素の数 */
	async function pointer(kind, wrong, rows, list) {
		const doc = docs[list || 'uniq'], fr = POS.map((_, k) => frame(k, true, doc));
		const src = UmaVideoFrames.canvasSource({ kind, exact: true, width: W, height: H, duration: POS.length * 0.5,
			draw(t, ctx, dw, dh) { ctx.drawImage(fr[Math.max(0, Math.min(POS.length - 1, Math.floor(t * 2 + 1e-6)))], 0, 0, dw, dh); } });
		const picks = POS.map((_, k) => k * 0.5 + 0.25), files = [];
		for (let k = 0; k < fr.length; k++) files.push(new File([await blob(fr[k])], k + '.png', { type: 'image/png' }));
		const track = []; POS.forEach((p, k) => { for (const o of [0, 0.25]) track.push({ t: k * 0.5 + o, pos: p + (k === wrong ? rows * PITCH : 0), still: true }); });
		const sel = { header: { headerEnd: HE, contentH: CH }, picks, files, seams: POS.slice(1).map((p, k) => ({ overlap: CH - (p - POS[k]) })), persons: [{ files: files.slice() }] };
		const stat = await UmaPcCapture.removePointer(src, sel, track);
		const out = [];
		for (let k = 0; k < fr.length; k++) {
			const b = await createImageBitmap(sel.persons[0].files[k]), c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d', { willReadFrequently: true }).drawImage(b, 0, 0);
			const a = band(c), z = band(frame(k, false, doc)); let inP = 0, outP = 0;
			for (let y = 0; y < CH; y++) for (let x = 0; x < W; x++) {
				const p = (y * W + x) * 4; if (Math.abs(a[p] - z[p]) + Math.abs(a[p + 1] - z[p + 1]) + Math.abs(a[p + 2] - z[p + 2]) <= 72) continue;
				if (x >= at[0] - 6 && x < at[0] + 46 && y >= at[1] - 8 && y < at[1] + 68) inP++; else outP++;
			}
			out.push([inP, outP]);
		}
		return { out, lines: (stat.lines || []).length, cells: stat.cells };
	}
	/** 縮小画どうしの、全範囲の確かめ（onlyThere）。本当のずれと、そこから ±1〜4 行の答え */
	function only() {
		const plane = (k) => { const c = document.createElement('canvas'); c.width = W / 2; c.height = CH; const x = c.getContext('2d'); x.drawImage(docs.uniq, 0, POS[k], W, CH, 0, 0, W / 2, CH);
			const d = x.getImageData(0, 0, c.width, CH).data, gray = new Uint8Array(c.width * CH); for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000; return { w: c.width, h: CH, gray }; };
		const f = UmaVideoFrames._scan.onlyThere, o = [];
		for (const [i, j] of [[1, 2], [2, 1], [3, 5], [5, 4]]) { const A = plane(i), B = plane(j), d = POS[j] - POS[i]; o.push({ d, ok: f(A, B, d, 3, 4), off: [-4, -3, -2, -1, 1, 2, 3, 4].map((r) => f(A, B, d + r * PITCH, 3, 4)) }); }
		return o;
	}
	/** 本育成結果の継ぎ目: 帯の下の 3 行が白いコマを、そのまま縦に結合した一覧に redrawSeamEdges を掛ける。other … 2つ目の継ぎ目の次のコマだけ中身を別の一覧にする */
	async function seams(other) {
		const files = [], list = document.createElement('canvas'), pl = []; let y = 0;
		const use = [0, 2, 4], hs = [CH, POS[2], POS[4] - POS[2]];
		list.width = W; list.height = POS[4] + CH; const lx = list.getContext('2d', { willReadFrequently: true });
		for (let k = 0; k < use.length; k++) {
			const c = frame(use[k], false, docs.uniq), x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, HE + CH - 3, W, 3);
			const s0 = HE + CH - hs[k]; lx.drawImage(c, 0, s0, W, hs[k], 0, y, W, hs[k]);
			pl.push({ fileIndex: k, srcY0: s0, srcY1: HE + CH, outY0: y }); y += hs[k];
			if (other && k === 2) x.drawImage(docs.alike, 0, POS[4], W, CH, 0, HE, W, CH);
			files.push(new File([await blob(c)], k + '.png', { type: 'image/png' }));
		}
		list._sourcePlacements = pl;
		const lines = () => { const d = lx.getImageData(0, 0, W, y).data, z = docs.uniq.getContext('2d').getImageData(0, 0, W, y).data, o = []; for (let r = 0; r < y - 3; r++) { let n = 0; for (let x = 0; x < W; x++) { const p = (r * W + x) * 4; if (Math.abs(d[p] - z[p]) + Math.abs(d[p + 1] - z[p + 1]) + Math.abs(d[p + 2] - z[p + 2]) > 24) n++; } if (n) o.push(r); } return o; };
		const before = lines(), h0 = list.height, n = UmaSkillResult.redrawSeamEdges ? await UmaSkillResult.redrawSeamEdges(files, list) : null;
		let at = 0; const joined = pl.every((p) => { const ok = p.outY0 === at; at += p.srcY1 - p.srcY0; return ok; }) && at === y;
		return { before, after: lines(), n, joined, sameH: list.height === h0 };
	}
	return { pointer, only, seams };
})();
`;

export async function register343(env) {
	const { block, browser, base } = env;
	const assert = (cond, label, extra) => env.assert(cond, 'T348 ' + label, extra);
	const open = async () => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), page = await ctx.newPage(), errors = [];
		page.setDefaultTimeout(300000);
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.route('**/__t348-host.html', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HOST }));
		await page.goto(base + '/__t348-host.html');
		await page.addScriptTag({ content: SYNTH343 });
		return { ctx, page, errors };
	};
	await block('T348(1) 似た名前が並ぶ一覧でも、カーソルを消す処理が別の行の名前・★を写し込まない（位置が決まらない画のカーソルは残してよい）', async () => {
		const { ctx, page, errors } = await open();
		for (const kind of ['t348', 'landscape:t348']) for (const rows of [2, 3]) {
			const v = await page.evaluate(([k, r]) => __t348.pointer(k, 3, r, 'alike'), [kind, rows]);
			assert(v.out.every((o) => o[1] <= 2), `(1) ${kind}・似た名前・ずれ ${rows} 行: カーソルの所のほかは、どの画も元のまま（${v.out.map((o) => o.join('+')).join(' ')}）`, v);
		}
		assert(errors.length === 0, '(1) 似た名前: コンソールのエラーなし', errors);
		await ctx.close();
	});
	await block('T348(2) 画どうしのずれの確かめは全範囲で見る（1〜4行ずれた所を「合う」としない）', async () => {
		const { ctx, page, errors } = await open();
		const v = await page.evaluate(() => __t348.only());
		assert(v.length === 4 && v.every((o) => o.ok === true), '(2) 本当のずれは「合う」', v);
		assert(v.every((o) => o.off.length === 8 && o.off.every((x) => x === false)), '(2) ±1〜4 行ずれた所は「合わない」', v);
		assert(errors.length === 0, '(2) コンソールのエラーなし', errors);
		await ctx.close();
	});
	await block('T348(3) 本育成結果の継ぎ目: 帯の下の縁の白い横線が残らない。中身の合わない継ぎ目は触らない', async () => {
		const { ctx, page, errors } = await open();
		const v = await page.evaluate(() => __t348.seams(false)), w = await page.evaluate(() => __t348.seams(true));
		assert(v.before.length === 6, '(3) 直す前は継ぎ目2か所に白い行が 3 行ずつある（検査が効いている）', v);
		assert(v.after.length === 0 && v.n === 2, '(3) 描き直したあとは元の一覧と同じ', v);
		assert(v.joined && v.sameH, '(3) 高さと、コマの置き場所のつながりは変わらない', v);
		assert(w.n === 1 && w.after.length === 3, '(3) 次のコマの中身が違う継ぎ目は描き直さない', w);
		assert(errors.length === 0, '(3) コンソールのエラーなし', errors);
		await ctx.close();
	});
	for (const [kind, side] of [['t348', '縦画面'], ['landscape:t348', '横画面']]) {
		await block('T348(1) ' + side + ': 記録の位置が1〜3行ずれた画があっても、カーソルを消す処理が別の行の名前・★を写し込まない', async () => {
			const { ctx, page, errors } = await open();
			for (const rows of [0, 1, -2, 2, 3]) {
				const v = await page.evaluate(([k, r]) => __t348.pointer(k, 3, r), [kind, rows]);
				const show = v.out.map((o) => o.join('+')).join(' ') + '・行の上 ' + v.lines + '・形 ' + v.cells;
				assert(v.out.every((o) => o[1] <= 2), `(1) ${side}・ずれ ${rows} 行: カーソルの所のほかは、どの画も元のまま（違う画素 カーソルの所＋ほか: ${show}）`, v);
				assert(v.out.filter((o, k) => k !== 3 && o[0] === 0).length >= 6, `(1) ${side}・ずれ ${rows} 行: 位置の正しい画のカーソルは消える（${show}）`, v);
			}
			assert(errors.length === 0, `(1) ${side}: コンソールのエラーなし`, errors);
			await ctx.close();
		});
	}
}
