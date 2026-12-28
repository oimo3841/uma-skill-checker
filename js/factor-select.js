/**
 * ゲームの「因子選択」の画面（育成完了のあと、いくつかの選択肢から因子を選ぶ画面）の動画か、分けて撮った何枚かの画像を、選択肢ごとの札の並びにする。
 * 公開するグローバルは UmaFactorSelect の1つだけ。画面の部品（ボタン・欄）は持たない（js/factor-select-panel.js）。
 * js/common.js（凍結）の関数は使わない。札の小さな画の比べ方は js/factor-list.js と同じ考え方。
 *
 * 選択肢の数は決め打ちにせず、見出しの下の点の数で決める（ゲームの更新で増えることがある）。
 *
 * 流れ:
 *  1. locate: 見出しの下の点の列（茶色の点が並び、1つだけ黄緑）を探し、その下の札の左右の端から一覧の場所を決める。
 *     画面の向き・余白・録画の大きさに頼らない（位置は、点と札の幅に対する比）。以後は一覧のまわりだけを切り出して読む。
 *  2. 一定の間隔でコマを読み、点の何番目が光っているかで選択肢を分ける。札の左端が決まった場所に無いコマ（横に送っている途中）は使わない。
 *  3. 一覧の右のスクロールバーから、写っている札が上から何番目かを決める。同じ番号の札どうしの中身が合うかも確かめる。
 *     似た名前の札が続いても行がずれず、写らなかった札があれば番号の抜けで分かる。
 *  4. 札ごとに、スクロールの位置の違うコマを重ねて、紙吹雪・指の光・カーソルを除く。
 * 画像（importImages）は、1枚ごとに1 の場所を探して同じ大きさ・同じ場所にそろえ、1枚を1コマとして2 から先へ同じように通す。
 */
(function (global) {
	'use strict';
	const FACTOR_SELECT_JS_VERSION = '2026-12-29a';

	const OPT = Object.freeze({
		// 点の列。U は画面の幅（札の左右の端から決める）
		dotW: [4, 44], dotStep: [1.15, 2.6], dotTol: 0.14, dotMax: 12,
		stepOverU: 24 / 1083,      // 点の間隔
		stepLoose: [1.12, 0.89, 1.26, 0.79, 1.42, 0.7, 1.6],   // 点の間隔が違う画面のとき、札を探す幅に掛ける倍率（近い順）
		cardOverU: 0.912,          // 札の幅
		probeN: 14, needAgree: 3,  // 場所を探すコマの数と、そろうのに要る数
		cropUp: 0.062, cropDown: 1.04,   // 切り出す範囲（点の高さから上・下。U の比）
		step: 0.125, dense: 0.04,  // コマを読む間隔と、写らなかった札を探して読み直す間隔（秒）
		listTop: 0.03, listBottom: 0.985,   // 一覧の上下（点の高さから。U の比）
		cardH: [0.07, 0.105], cardTol: 0.09,
		probeIn: 0.006,            // 札の左端から、札の行を読む列まで
		runHole: 0.004,
		barX: 0.9785, barHalf: 0.006,       // スクロールバーの中心と、見る幅の半分
		view: 0.977,               // スクロールの割合に使う一覧の高さ（U の比）。つまみの長さ＝溝の長さ × view ÷ 中身の高さ
		firstTop: 0.0475,          // 一番上に送ったときの1枚目の札の上端（点の高さから。U の比）
		endPad: 0.0365,            // 中身の高さのうち、札の間隔 × 枚数 より余る分（U の比）
		barTolFew: 0.02,           // つまみの長さの読みの違いの上限（下の barTol の、画像のとき。一番下では3pxほど短く読める。ほかのコマで補えないので広く取る）
		shareLow: 0.35, allPad: 0.0507,            // 同じ余りの細かい実測。画像では、つまみの長さから出した枚数でスクロールの割合を決め直すのに使う（1枚だけで番号を決めるため）
		barTol: 0.012,             // つまみの長さの違いがこれ以内のコマだけ使う（端を越えて引っぱると、つまみが縮む）
		fit: 0.015, off: 0.15,     // スクロールの割合を合わせ込む範囲と、札の位置のずれの上限（札の間隔の比）
		tagUp: 0.0155, under: 0.005, sideOut: 0.006,   // 札の外に足して写す長さ（上は「トレーナーアビリティ」の印の分。U の比）
		look: [170, 30], lookPad: 0.16,     // 札の小さな画の大きさと、上下に足す長さ（札の高さの比）
		sameLevel: 40, sameMax: 12,         // 小さな画の違い: 明るさがこれより違う画素の割合（%）の上限
		stainFlat: 8, stainBase: 2, stainNear: 0.02,
		perPlace: 2, layers: 7, enough: 5,    // 重ねるコマの数: 同じ位置からと、全部と、これより少なければ読み足す数
		mendBox: 7, mendMin: 4, mendAny: 14,    // 重ねた中央値と、この幅のならした差がこれを超える所を塗り直す
		// 札の中の横の位置（札の左端から。U の比）
		nameFrom: 0.043, nameGap: 0.05, namePad: 0.006, starFrom: 0.7165, starTo: 0.8505, infoFrom: 0.892, capFrom: 0.9055, infoHalf: 0.028,   // infoFrom〜capFrom は（i）の丸の右の端がかかる列（丸の無い上下の行は角の丸みとして使う）
		tagFrom: 0.5, tagDown: 0.023,      // 「トレーナーアビリティ」の印がある範囲（左の端と、札の上端から下）
		gap: 0.022, gapRight: 0.007,       // 詰めた札の、名前と★の間・★と右端の間
		groundN: 9,
		// 並べた1枚（札の画の U を outU にそろえたときの px）
		outU: 1180, margin: 20, colGap: 28, labelH: 100, labelFont: 61, chunkH: 3000,
		// 列の名前の下の数の段（札の高さに対する比）。row … 数の字を札の字の右に置く・stack … 札の字の下に置く
		count: { row: { box: 1.53, value: 1.46, label: 0.456 }, stack: { box: 2.125, value: 1.41, label: 0.45 }, under: 0.24, split: 0.18, pad: 0.29 },
		maxArea: 12e6, areaCols: 6, areaTop: 15.5e6,   // 1枚の画素の数の上限（6列まで）と、列がそれより多いときに列の数に合わせて広げる上限（iPhone の canvas は約 16.7e6 まで。下に付く「枠の見かた」の分を空けておく）
		stillSec: 10, stillSameU: 0.003, stillEdge: 3,   // 画像: 1枚を何秒目のコマとして扱うか（離して、続きのコマと見なさないようにする）・拡大縮小しないで重ねる大きさの違い・札の左端のずれの上限（px）
		list3Skip: 0.197           // 3人分の因子一覧の札は、名前と★の間がこれだけ短い（U の比）
	});

	const V = () => global.UmaVideoFrames;
	const fail = (code, msg) => { const e = new Error(msg); e.code = code; return e; };
	const abortCheck = (signal) => { if (signal && signal.aborted) throw new DOMException('取り消しました', 'AbortError'); };
	const median = (a) => { const s = a.slice().sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };

	// 点の色: 1＝光っている点（黄緑）・2＝ほかの点（茶色）・0＝どちらでもない
	function dotPixel(r, g, b) {
		if (g > 165 && b < 110 && r < 200 && g - r > 15) return 1;
		if (r < 160 && g < 105 && b < 80 && r - b > 30 && r - g > 15) return 2;
		return 0;
	}

	/** 画（ImageData の形）の中の点の列。{ n, lit, x（1つ目の中心）, step, y, w } か null */
	function findDots(img) {
		const W = img.width, H = img.height, d = img.data, seen = [];
		const row = new Uint8Array(W);
		for (let y = 0; y < H; y += 2) {
			let any = false, greens = 0;
			for (let x = 0, p = y * W * 4; x < W; x++, p += 4) { const k = dotPixel(d[p], d[p + 1], d[p + 2]); row[x] = k; if (k) any = true; if (k === 1) greens++; }
			if (!any || greens < 3) continue;
			const runs = [];
			let c = null;
			for (let x = 0; x < W; x++) {
				if (!row[x]) { if (c && x - c.b > 2) c = null; continue; }
				if (!c) { c = { a: x, b: x, g: 0 }; runs.push(c); }
				c.b = x; if (row[x] === 1) c.g++;
			}
			const ok = runs.map((r) => ({ c: (r.a + r.b) / 2, w: r.b - r.a + 1, lit: r.g * 2 > r.b - r.a + 1 }));
			for (let i = 0; i < ok.length; i++) {
				if (!ok[i].lit || ok[i].w < OPT.dotW[0] || ok[i].w > OPT.dotW[1]) continue;
				// 光っている点から左右へ、同じ間隔・同じくらいの幅の茶色の点が続く所
				const w0 = ok[i].w, like = (q) => q && !q.lit && q.w > w0 * 0.55 && q.w < w0 * 1.6;
				const near = [ok[i - 1], ok[i + 1]].filter(like).map((q) => Math.abs(q.c - ok[i].c)).filter((s) => s >= w0 * OPT.dotStep[0] && s <= w0 * OPT.dotStep[1]);
				if (!near.length) continue;
				const step = Math.min.apply(null, near), tol = Math.max(1.6, step * OPT.dotTol);
				let l = i, r = i;
				while (like(ok[l - 1]) && Math.abs(ok[l].c - ok[l - 1].c - step) <= tol) l--;
				while (like(ok[r + 1]) && Math.abs(ok[r + 1].c - ok[r].c - step) <= tol) r++;
				const n = r - l + 1;
				if (n < 2 || n > OPT.dotMax) continue;
				seen.push({ y, n, lit: i - l, x: ok[l].c, step: (ok[r].c - ok[l].c) / (n - 1), w: w0 });
			}
		}
		// 縦に続く行を1つの点の列にまとめる。点の縦の長さは横の長さと同じくらい
		let best = null;
		seen.forEach((s) => {
			const own = seen.filter((q) => q.n === s.n && q.lit === s.lit && Math.abs(q.x - s.x) < s.step * 0.3 && Math.abs(q.step - s.step) < s.step * 0.12 && Math.abs(q.y - s.y) <= s.step);
			const y0 = Math.min.apply(null, own.map((q) => q.y)), y1 = Math.max.apply(null, own.map((q) => q.y)), h = y1 - y0 + 2, w = Math.max.apply(null, own.map((q) => q.w));
			if (h < w * 0.4 || h > w * 1.7) return;
			if (!best || own.length > best.rows) best = { rows: own.length, n: s.n, lit: s.lit, x: median(own.map((q) => q.x)), step: median(own.map((q) => q.step)), y: (y0 + y1) / 2, w };
		});
		return best;
	}

	/** 点の列 dots の下の札の左右の端。{ l, r } か null（一覧が横に動いている途中など）。min … 札のある列と見なす、白でない画素の割合 */
	function findCards(img, dots, k, min) {
		const W = img.width, H = img.height, d = img.data, U = dots.step / OPT.stepOverU * (k || 1), cx = dots.x + dots.step * (dots.n - 1) / 2;
		const y0 = Math.round(dots.y + U * 0.045), y1 = Math.min(H, Math.round(dots.y + U * 0.4));
		if (y1 - y0 < U * 0.2) return null;
		const share = (x) => { let n = 0, c = 0; for (let y = y0; y < y1; y += 2) { const p = (y * W + x) * 4; n++; if (Math.min(d[p], d[p + 1], d[p + 2]) < 240) c++; } return c / n; };
		const out = {};
		for (const side of [-1, 1]) {
			let x = Math.round(cx + side * U * 0.3), miss = 0, last = x;
			const end = cx + side * U * 0.56;
			for (; side < 0 ? x > Math.max(0, end) : x < Math.min(W - 1, end); x += side) { if (share(x) > (min || 0.55)) { last = x; miss = 0; } else if (++miss > 3) break; }
			out[side < 0 ? 'l' : 'r'] = last;
		}
		const w = out.r - out.l + 1;
		return Math.abs(w / U - OPT.cardOverU) < 0.06 && Math.abs((out.l + out.r) / 2 - cx) < U * 0.02 ? out : null;
	}

	/**
	 * 1枚の画の「因子選択」の一覧の場所。{ dots, l, r, U } か null。loose … 点の間隔がいつもと違っても、札の幅から探す。
	 * every … 見つからないとき、札の右の「i」の白い所で切れていないかも見る（画像は1枚ずつ必ず見つけたい。動画は見つかったコマの多数で決めるので要らない）
	 */
	function findList(img, loose, every) {
		const dots = findDots(img);
		if (!dots) return null;
		let c = findCards(img, dots);
		for (let i = 0; !c && loose && i < OPT.stepLoose.length; i++) c = findCards(img, dots, OPT.stepLoose[i]);
		for (let i = 0; !c && every && i <= OPT.stepLoose.length; i++) c = findCards(img, dots, i ? OPT.stepLoose[i - 1] : 1, OPT.shareLow);
		return c ? { dots, l: c.l, r: c.r, U: (c.r - c.l + 1) / OPT.cardOverU } : null;
	}
	/** findList の結果 → 切り出しの矩形（js/landscape-panel.js の cropSource の形）。画の大きさは W×H */
	function rectOf(f, W, H) {
		const cx = (f.l + f.r) / 2, U = f.U;
		const x = Math.max(0, Math.round(cx - U / 2)), y = Math.max(0, Math.round(f.dots.y - U * OPT.cropUp));
		const w = Math.min(W - x, Math.round(U)), h = Math.min(H - y, Math.round(U * (OPT.cropUp + OPT.cropDown)));
		return { x, y, w, h, scale: 1, outW: w, outH: h };
	}

	/** 動画の出どころから一覧の場所を決める。見つからなければ code 'band' の例外 */
	async function locate(source, o) {
		const signal = (o && o.signal) || null, W = source.width, H = source.height;
		const c = document.createElement('canvas'); c.width = W; c.height = H;
		const ctx = c.getContext('2d', { willReadFrequently: true }), found = [], loose = [];
		try {
			for (let i = 0; i < OPT.probeN; i++) {
				abortCheck(signal);
				await V().untilAbort(source.drawAt(source.duration * (i + 0.5) / OPT.probeN, ctx, W, H, signal), signal);
				const img = ctx.getImageData(0, 0, W, H), f = findList(img), g = f || findList(img, true);
				if (f) found.push(f);
				if (g) loose.push(g);
			}
		} finally { c.width = c.height = 0; }
		const agree = (list) => list.reduce((best, f) => {
			const t = Math.max(2, f.U * 0.006), own = list.filter((g) => Math.abs(g.l - f.l) <= t && Math.abs(g.r - f.r) <= t && Math.abs(g.dots.y - f.dots.y) <= t);
			return own.length > best.length ? own : best;
		}, []);
		let best = agree(found);
		if (best.length < OPT.needAgree) best = agree(loose);
		if (best.length < Math.min(OPT.needAgree, OPT.probeN)) throw fail('band', '「因子選択」の画面が見つからない（' + best.length + '/' + OPT.probeN + '）');
		const n = median(best.map((f) => f.dots.n)), own = best.filter((f) => f.dots.n === n);
		const mid = (g) => median(own.map(g)), l = mid((f) => f.l), r = mid((f) => f.r);
		const f = { l, r, U: (r - l + 1) / OPT.cardOverU, dots: { n, x: mid((q) => q.dots.x), step: mid((q) => q.dots.step), y: mid((q) => q.dots.y), w: mid((q) => q.dots.w) } };
		const rect = rectOf(f, W, H);
		return { rect, n, agree: own.length, U: f.U, l: f.l - rect.x, r: f.r + 1 - rect.x, dots: { x: f.dots.x - rect.x, step: f.dots.step, y: f.dots.y - rect.y, w: f.dots.w } };
	}

	/**
	 * 画像のファイルの並びを、動画と同じ形の出どころにする。戻り値 { source, place（locate の戻り値の形）, times（使える画像の時刻）, indexOf(時刻) → 何枚目か }。
	 * 画面の大きさや余白が違う画像も、札の左端と点の高さで同じ場所に重ねる。点の数が多数と違う画像・画面が見つからない画像は使わない。1枚も使えなければ code 'band' の例外。
	 * 元の大きさの画は持ち続けず、使うたびに読み直す
	 */
	async function openImages(files, o) {
		const signal = (o && o.signal) || null, all = [];
		const decode = async (file) => {
			const url = URL.createObjectURL(file), img = new Image();
			try { img.src = url; await V().untilAbort(img.decode(), signal); return img; } finally { URL.revokeObjectURL(url); }
		};
		for (let i = 0; i < files.length; i++) {
			abortCheck(signal);
			let img = null;
			try { img = await decode(files[i]); } catch (e) { if (V().isAbortError(e)) throw e; continue; }
			const c = document.createElement('canvas'), W = c.width = img.naturalWidth, H = c.height = img.naturalHeight, x = c.getContext('2d', { willReadFrequently: true });
			x.drawImage(img, 0, 0);
			const f = W && H ? findList(x.getImageData(0, 0, W, H), true, true) : null;
			c.width = c.height = 0;
			if (f) all.push({ i, W, H, f });
		}
		if (!all.length) throw fail('band', '「因子選択」の画面が見つからない（画像 ' + files.length + '枚）');
		const many = (n) => all.filter((q) => q.f.dots.n === n).length, n = all.reduce((a, q) => (many(q.f.dots.n) > many(a) ? q.f.dots.n : a), all[0].f.dots.n), own = all.filter((q) => q.f.dots.n === n);
		// 同じ端末の画像どうしは、1px の読みの揺れをそろえる
		const near = (p, q) => p.W === q.W && p.H === q.H && Math.abs(p.f.l - q.f.l) <= 2 && Math.abs(p.f.r - q.f.r) <= 2 && Math.abs(p.f.dots.y - q.f.dots.y) <= 2;
		own.forEach((q) => { const same = own.filter((p) => near(p, q)), mid = (g) => median(same.map(g)); q.l = mid((p) => p.f.l); q.r = mid((p) => p.f.r); q.y = mid((p) => p.f.dots.y); q.dots = { x: mid((p) => p.f.dots.x), step: mid((p) => p.f.dots.step), w: mid((p) => p.f.dots.w) }; q.U = (q.r - q.l + 1) / OPT.cardOverU; });
		const ref = own.reduce((a, q) => (q.U > a.U ? q : a)), U = ref.U, w = Math.round(U), h = Math.round(U * (OPT.cropUp + OPT.cropDown)), l = Math.round((U - (ref.r - ref.l + 1)) / 2), y = Math.round(U * OPT.cropUp);
		own.forEach((q) => { q.k = Math.abs(q.U / U - 1) < OPT.stillSameU ? 1 : U / q.U; q.x0 = Math.round(l - q.l * q.k); q.y0 = Math.round(y - q.y * q.k); });
		const at = (t) => own.find((q) => q.i === Math.floor(t / OPT.stillSec));
		return {
			source: { kind: '画像', width: w, height: h, duration: files.length * OPT.stillSec, async drawAt(t, ctx) {
				const q = at(t), img = await decode(files[q.i]);
				ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
				ctx.imageSmoothingQuality = 'high';
				ctx.drawImage(img, q.x0, q.y0, q.W * q.k, q.H * q.k);
			} },
			place: { rect: { x: 0, y: 0, w, h, scale: 1, outW: w, outH: h }, n, agree: own.length, U, l, r: l + ref.r + 1 - ref.l, dots: { x: l + ref.dots.x - ref.l, step: ref.dots.step, y, w: ref.dots.w } },
			times: own.map((q) => q.i * OPT.stillSec), indexOf: (t) => Math.floor(t / OPT.stillSec)
		};
	}

	// 札の地の色の種類（札でなければ null）
	function cardPixel(r, g, b) {
		const max = Math.max(r, g, b), min = Math.min(r, g, b);
		if (max - min > 50) return b > 200 && r < 120 ? 'blue' : r > 200 && b > 120 && g < 180 ? 'pink' : g > r && g > b ? 'green' : 'other';
		return max <= 236 && min >= 170 ? 'gray' : null;
	}

	/** 切り出した画（ctx。大きさは rect と同じ）の1コマを読む。{ lit（光っている点の番号。分からなければ -1）, home（札が決まった場所にある）, cards, bar } */
	function readFrame(ctx, L) {
		const U = L.U, H = ctx.canvas.height, W = ctx.canvas.width;
		// 点
		const half = Math.max(1, Math.round(L.dots.w * 0.22)), kinds = [];
		for (let i = 0; i < L.n; i++) {
			const d = ctx.getImageData(Math.round(L.dots.x + L.dots.step * i) - half, Math.round(L.dots.y) - half, half * 2 + 1, half * 2 + 1).data, c = [0, 0, 0];
			for (let p = 0; p < d.length; p += 4) c[dotPixel(d[p], d[p + 1], d[p + 2])]++;
			kinds.push(c[1] * 2 > d.length / 4 ? 1 : c[2] * 2 > d.length / 4 ? 2 : 0);
		}
		const lit = kinds.filter((k) => k === 1).length === 1 ? kinds.indexOf(1) : -1;
		const top = Math.round(L.dots.y + U * OPT.listTop), bottom = Math.min(H, Math.round(L.dots.y + U * OPT.listBottom)), h = bottom - top;
		// 札: 左端のすぐ内側の列の、札の色の続き。左端のすぐ外側は白
		const px = Math.round(L.l + U * OPT.probeIn), qx = Math.max(0, Math.round(L.l - U * 0.012));
		const d = ctx.getImageData(px, top, 1, h).data, e = ctx.getImageData(qx, top, 1, h).data;
		const hole = Math.max(1, Math.round(U * OPT.runHole)), minH = U * OPT.cardH[0], maxH = U * OPT.cardH[1], runs = [];
		let a = -1, last = -1, ks = null, white = 0, on = 0;
		for (let y = 0; y <= h + hole; y++) {
			const p = y * 4, k = y < h ? cardPixel(d[p], d[p + 1], d[p + 2]) : null;
			if (k) { if (a < 0) { a = y; ks = {}; } ks[k] = (ks[k] || 0) + 1; last = y; on++; if (Math.min(e[p], e[p + 1], e[p + 2]) > 236) white++; continue; }
			if (a < 0 || y - last <= hole) continue;
			runs.push({ a: top + a, b: top + last, kind: Object.keys(ks).sort((p1, q) => ks[q] - ks[p1])[0], cut: a <= hole || last >= h - 1 - hole });
			a = -1;
		}
		const cards = runs.filter((r) => r.b - r.a + 1 >= minH && r.b - r.a + 1 <= maxH && !r.cut);
		// 1枚目の札の左端の位置（一覧が横に動き終わっていないコマは、札が決まった場所から少しずれている）
		let left = null;
		if (cards.length) {
			const near = Math.max(4, Math.round(U * 0.012)), x0 = Math.max(0, L.l - near), g = ctx.getImageData(x0, (cards[0].a + cards[0].b) >> 1, near * 2, 1).data;
			for (let x = 0; x < near * 2 && left == null; x++) if (Math.min(g[x * 4], g[x * 4 + 1], g[x * 4 + 2]) < 238) left = x0 + x;
		}
		// スクロールバーのつまみ（濃い灰色）
		const bx = Math.round(U * OPT.barX) - Math.round(U * OPT.barHalf), bw = Math.min(W - bx, Math.round(U * OPT.barHalf) * 2 + 1);
		const b = ctx.getImageData(bx, top, bw, h).data;
		let ba = -1, bb = -1, ta = -1, tb = -1;
		for (let y = 0; y < h; y++) {
			let dark = 255;
			for (let x = 0; x < bw; x++) { const p = (y * bw + x) * 4, v = (b[p] + b[p + 1] + b[p + 2]) / 3; if (v < dark) dark = v; }
			if (dark < 160) { if (ba < 0) ba = y; bb = y; }
			if (dark < 235) { if (ta < 0) ta = y; tb = y; }
		}
		return { lit, home: on > h * 0.4 && white > on * 0.9, cards, left, top, bottom, bar: ba < 0 ? null : { a: top + ba, b: top + bb, ta: top + ta, tb: top + tb } };
	}

	/* ── 札の小さな画（同じ札かの確かめ・汚れの少ないコマを選ぶ） ───────────────── */
	function lookOf(work, canvas, L, c) {
		const [tw, th] = OPT.look, h = c.b - c.a + 1, pad = Math.round(h * OPT.lookPad);
		work.drawImage(canvas, L.l, c.a - pad, L.r - L.l, h + pad * 2, 0, 0, tw, th);
		const d = work.getImageData(0, 0, tw, th).data, out = new Uint8Array(tw * th * 3);
		for (let i = 0; i < tw * th; i++) { out[i * 3] = d[i * 4]; out[i * 3 + 1] = d[i * 4 + 1]; out[i * 3 + 2] = d[i * 4 + 2]; }
		return out;
	}
	// 2つの小さな画の違い（%）。上下1行のずれは見逃す
	function apart(a, b) {
		const [tw, th] = OPT.look, n = tw * th;
		let bad = 0;
		for (let i = 0; i < n; i++) {
			const v = a[i * 3 + 1];
			if (Math.abs(v - b[i * 3 + 1]) <= OPT.sameLevel) continue;
			if (i >= tw && Math.abs(v - b[(i - tw) * 3 + 1]) <= OPT.sameLevel) continue;
			if (i + tw < n && Math.abs(v - b[(i + tw) * 3 + 1]) <= OPT.sameLevel) continue;
			bad++;
		}
		return 100 * bad / n;
	}
	// 同じ種類の札の小さな画の、画素ごとの中央値（札の地。名前と★は札ごとに違うので残らない）
	function groundOf(list) {
		const most = 61, pick = list.length <= most ? list : Array.from({ length: most }, (_, i) => list[Math.floor(i * list.length / most)]);
		const out = new Uint8Array(OPT.look[0] * OPT.look[1] * 3), v = new Uint8Array(pick.length);
		for (let i = 0; i < out.length; i++) { for (let k = 0; k < v.length; k++) v[k] = pick[k][i]; v.sort(); out[i] = v[v.length >> 1]; }
		return out;
	}
	/* 1枚の札の控え samples に、汚れ（紙吹雪・指の光・カーソル）の量 stain を付ける。何も描かれていない所を札の地と比べる。
	 * 控えどうしの多数決だけだと、止まったカーソルが載った控えのほうが多いときに汚れが残る */
	function markStain(samples, ground) {
		const [tw, th] = OPT.look, n = tw * th;
		const off = samples.map((s) => { const o = new Uint8Array(n); for (let i = 0; i < n; i++) { const p = i * 3; o[i] = Math.max(Math.abs(s.look[p] - ground[p]), Math.abs(s.look[p + 1] - ground[p + 1]), Math.abs(s.look[p + 2] - ground[p + 2])); } return o; });
		// 地が平らで、どれかの控えでは、まわりまで地と同じ所
		const blank = new Uint8Array(n);
		for (let y = 1; y < th - 1; y++) for (let x = 2; x < tw - 2; x++) {
			const i = y * tw + x, g0 = ground[i * 3], g1 = ground[i * 3 + 1], g2 = ground[i * 3 + 2];
			let flat = true;
			for (let j = -1; j <= 1 && flat; j++) for (let e = -2; e <= 2; e++) { const p = (i + j * tw + e) * 3; if (Math.abs(ground[p] - g0) > OPT.stainFlat || Math.abs(ground[p + 1] - g1) > OPT.stainFlat || Math.abs(ground[p + 2] - g2) > OPT.stainFlat) { flat = false; break; } }
			for (let k = 0; flat && k < off.length && !blank[i]; k++) {
				const o = off[k];
				let same = o[i] <= OPT.stainBase;
				for (let j = -1; j <= 1 && same; j++) for (let e = -2; e <= 2; e++) if (o[i + j * tw + e] > OPT.stainBase) { same = false; break; }
				if (same) blank[i] = 1;
			}
		}
		samples.forEach((s, k) => { let sum = 0; for (let i = 0; i < n; i++) if (blank[i] && off[k][i] > OPT.stainBase) sum += off[k][i] - OPT.stainBase; s.stain = sum / n; });
	}

	/* ── スクロールの位置 → 札の番号 ───────────────── */
	/**
	 * 1つの選択肢のコマ frames（readFrame の形に t を足したもの）から、スクロールバーのつまみの位置と札の番号の関係を決める。
	 * few … コマが少ない（画像から作る）。割合を合わせ込めないので、一覧の枚数がちょうど整数になる値にする
	 * 戻り値 { pitch, at(コマ) → 札の番号の並び（使えないコマは null）, count（一覧の札の枚数。スクロールバーが無ければ null） } か null
	 */
	function fitScroll(frames, L, pitch, few) {
		const U = L.U, first = L.dots.y + U * OPT.firstTop, bars = frames.filter((f) => f.bar && f.cards.length);
		const lens = bars.map((f) => f.bar.b - f.bar.a + 1).sort((p, q) => p - q);
		const len = lens.length ? median(lens.slice(lens.length >> 2)) : 0;
		const track = median(bars.map((f) => f.bar.tb - f.bar.ta + 1)), top = Math.min.apply(null, bars.map((f) => f.bar.ta).concat(Infinity));
		const still = !len || len >= track * 0.97;   // 1画面に収まる一覧
		const okBar = (f) => still || (f.bar && Math.abs(f.bar.b - f.bar.a + 1 - len) <= Math.max(2, len * (few ? OPT.barTolFew : OPT.barTol)));
		const own = frames.filter((f) => f.cards.length && okBar(f));
		if (!own.length) return null;
		const s1 = still ? 0 : U * OPT.view / len, s0 = few && !still ? (Math.round((s1 * track - U * OPT.endPad) / pitch) * pitch + U * OPT.allPad) / track : s1, wide = few ? 3 : 15;
		// 割合を少しずつ変えて、札の位置が間隔のそろった並びにいちばん合う値にする
		let best = null;
		for (let k = still ? 0 : -wide; k <= (still ? 0 : wide); k++) {
			const s = s0 * (1 + OPT.fit * k / 15);
			let x = 0, y = 0, n = 0;
			own.forEach((f) => f.cards.forEach((c) => { const v = 2 * Math.PI * (c.a - first + (still ? 0 : s * (f.bar.a - top))) / pitch; x += Math.cos(v); y += Math.sin(v); n++; }));
			const score = Math.hypot(x, y) / n - Math.abs(k) * 0.0005;
			if (!best || score > best.score) best = { s, score, shift: Math.atan2(y, x) / (2 * Math.PI) * pitch };
		}
		const at = (f) => {
			if (!f.cards.length || !okBar(f)) return null;
			const pos = f.cards.map((c) => (c.a - first - best.shift + (still ? 0 : best.s * (f.bar.a - top))) / pitch), ids = pos.map(Math.round);
			if (pos.some((v, i) => Math.abs(v - ids[i]) > OPT.off || ids[i] < 0)) return null;
			if (ids.some((v, i) => i && v <= ids[i - 1])) return null;
			return ids;
		};
		return { pitch, at, still, scale: best.s, score: best.score, shift: best.shift, count: still ? null : Math.round((best.s * track - U * OPT.endPad) / pitch) };
	}

	/* ── 札の画を重ねる ───────────────── */
	/**
	 * 同じ札の画 layers（[{ d（RGBA）, sharp }]。幅 w・高さ h・上下は札の上端でそろえてある）を1枚にする。
	 * くっきりした1枚を土台にし、重ねた中央値と広く違う所（汚れ）だけを中央値に置き換える（全部を中央値にすると字がにじむ）
	 */
	function blend(layers, w, h) {
		const base = layers.reduce((p, q) => (q.sharp > p.sharp ? q : p)), out = new Uint8ClampedArray(base.d);
		if (layers.length < 3) return { d: out, mended: 0 };
		const n = w * h;
		// 縦の半端なずれ（±2px）をそろえる
		const shift = layers.map((q) => {
			if (q === base) return 0;
			let best = null;
			for (let e = -2; e <= 2; e++) {
				let sum = 0;
				for (let y = 4; y < h - 4; y += 3) for (let x = 6; x < w; x += 5) sum += Math.min(60, Math.abs(q.d[((y + e) * w + x) * 4 + 1] - base.d[(y * w + x) * 4 + 1]));
				if (!best || sum < best.sum) best = { sum, e };
			}
			return best.e;
		});
		const dif = new Int16Array(n * 3), v = new Uint8Array(layers.length), data = layers.map((q) => q.d), m = layers.length, half = m >> 1, bd = base.d;
		const rowAt = new Int32Array(m);
		let any = false;
		for (let y = 0; y < h; y++) {
			for (let k = 0; k < m; k++) rowAt[k] = Math.max(0, Math.min(h - 1, y + shift[k])) * w * 4;
			for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
				let lo = 255, hi = 0;
				for (let k = 0; k < m; k++) { const t = data[k][rowAt[k] + x * 4 + c]; v[k] = t; if (t < lo) lo = t; if (t > hi) hi = t; }
				if (hi - lo <= 2) continue;
				for (let i = 1; i < m; i++) { const t = v[i]; let j = i - 1; while (j >= 0 && v[j] > t) { v[j + 1] = v[j]; j--; } v[j + 1] = t; }
				const e = bd[(y * w + x) * 4 + c] - v[half];
				if (e) { dif[(y * w + x) * 3 + c] = e; if (e > OPT.mendMin || e < -OPT.mendMin) any = true; }
			}
		}
		// ならした差が大きい所と、そのまわりを置き換える。差の小さい所はどこでも置き換えてよい（字はにじまず、薄い光の輪が消える）
		const r = OPT.mendBox >> 1, W1 = w + 1, sum = new Int32Array(W1 * (h + 1)), mark = new Uint8Array(n), count = new Int32Array(W1 * (h + 1));
		if (any) {
			const area = OPT.mendMin * OPT.mendBox * OPT.mendBox;
			for (let c = 0; c < 3; c++) {
				for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += dif[(y * w + x) * 3 + c]; sum[(y + 1) * W1 + x + 1] = sum[y * W1 + x + 1] + row; } }
				for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) {
					const t = sum[(y + r + 1) * W1 + x + r + 1] - sum[(y - r) * W1 + x + r + 1] - sum[(y + r + 1) * W1 + x - r] + sum[(y - r) * W1 + x - r];
					if (t > area || t < -area) mark[y * w + x] = 1;
				}
			}
		}
		const g = r * 2;   // 印は幅の半分だけ内側にしか付かないので、その分も広げる
		for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += mark[y * w + x]; count[(y + 1) * W1 + x + 1] = count[y * W1 + x + 1] + row; } }
		let mended = 0;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const x0 = x > g ? x - g : 0, x1 = x + g + 1 < w ? x + g + 1 : w, y0 = y > g ? y - g : 0, y1 = y + g + 1 < h ? y + g + 1 : h, p = (y * w + x) * 4, q = (y * w + x) * 3;
			const on = count[y1 * W1 + x1] - count[y0 * W1 + x1] - count[y1 * W1 + x0] + count[y0 * W1 + x0] > 0;
			if (on) mended++;
			for (let c = 0; c < 3; c++) { const e = dif[q + c]; if (e && (on || (e <= OPT.mendAny && e >= -OPT.mendAny))) out[p + c] -= e; }
		}
		return { d: out, mended };
	}
	// くっきりさ（ラプラシアンの分散）。名前の所だけを見る
	function sharpOf(d, w, h, x1) {
		let s = 0, s2 = 0, n = 0;
		for (let y = 8; y < h - 8; y += 2) for (let x = 8; x < x1; x++) { const p = (y * w + x) * 4 + 1, v = 4 * d[p] - d[p - 4] - d[p + 4] - d[p - w * 4] - d[p + w * 4]; s += v; s2 += v * v; n++; }
		return n ? s2 / n - (s / n) * (s / n) : 0;
	}

	/* ── 札の仕上げ ───────────────── */
	const isTagRed = (r, g, b) => r > 205 && g < 70 && b > 50 && b < 160;
	// 名前の字の色か（札の色ごと。赤因子の「指定」の印も名前に続けて残す）
	function isNameInk(kind, r, g, b) {
		if (kind === 'gray') return r * 0.3 + g * 0.59 + b * 0.11 < 135;
		if (Math.min(r, g, b) > 225) return true;
		return kind === 'pink' && r > 215 && g < 85 && b < 150;
	}
	/**
	 * 札 options[].cards[].canvas を、横に詰めた札 pic に置き換える。名前と★はその札の画のまま、ほかの所（地・枠・「トレーナーアビリティ」の印）は
	 * 同じ種類の札どうしの中央値で描き直す（どの札でも同じ画なので、カーソルや指の光が載ったままの札でも消える）。
	 * 名前と★の間は、いちばん長い名前に合わせて詰め、（i）の丸は外す。OCR に渡す画（js/factor-list.js の3人分の一覧と同じ並び）も作る
	 */
	function dress(options, L, g) {
		const U = L.U, w = g.boxW, h = g.boxH, X = (r) => Math.round(g.side + U * r), up = g.up, all = [];
		const x0 = X(OPT.nameFrom), xs = X(OPT.starFrom), xe = X(OPT.starTo), xc = X(OPT.infoFrom), xr = X(OPT.capFrom), mid = up + g.cardH / 2, infoH = U * OPT.infoHalf, tagX = X(OPT.tagFrom), tagB = up + Math.round(U * OPT.tagDown);
		options.forEach((op) => op.cards.forEach((q) => { q.d = q.canvas.getContext('2d').getImageData(0, 0, w, h).data; q.canvas.width = q.canvas.height = 0; q.canvas = null; all.push(q); }));
		all.forEach((q) => {
			const d = q.d;
			// 名前の右端: 字の行だけを見て、字の間より広く空いた所で終わる
			let end = x0, miss = 0;
			for (let x = x0; x < xs - 2; x++) {
				let n = 0;
				for (let y = up + Math.round(g.cardH * 0.27); y < up + g.cardH * 0.77; y++) { const p = (y * w + x) * 4; if (isNameInk(q.kind, d[p], d[p + 1], d[p + 2])) n++; }
				if (n > 1) { end = x; miss = 0; } else if (++miss > U * OPT.nameGap) break;
			}
			q.end = end + Math.round(U * OPT.namePad);
			let red = 0, edge = 0;
			for (let x = tagX; x < xc; x++) { const p = ((up >> 1) * w + x) * 4; if (isTagRed(d[p], d[p + 1], d[p + 2])) red++; }
			for (let y = up + (g.cardH >> 2); y < up + g.cardH * 0.75; y++) { let on = false; for (let x = 0; x < g.side + 5 && !on; x++) { const p = (y * w + x) * 4; if (d[p] > 190 && d[p + 1] < 130 && d[p + 2] < 170 && d[p] - d[p + 1] > 90) on = true; } if (on) edge++; }
			q.tag = red > U * 0.1; q.rim = q.kind !== 'pink' && edge > g.cardH * 0.35;
		});
		const v = new Uint8Array(OPT.groundN);
		const medianAt = (list, p) => { const n = list.length; for (let i = 0; i < n; i++) { const t = list[i].d[p]; let j = i - 1; while (j >= 0 && v[j] > t) { v[j + 1] = v[j]; j--; } v[j + 1] = t; } return v[n >> 1]; };
		const thin = (list) => (list.length <= OPT.groundN ? list : Array.from({ length: OPT.groundN }, (_, i) => list[Math.floor((i + 0.5) * list.length / OPT.groundN)]));
		// 地: 名前がそこまで来ていない、同じ種類の札だけの中央値
		const grounds = {};
		const styleOf = (q) => q.kind + (q.rim ? '+' : '');
		all.forEach((q) => { const k = styleOf(q); (grounds[k] = grounds[k] || { list: [] }).list.push(q); });
		Object.keys(grounds).forEach((k) => {
			const G = grounds[k], d = new Uint8ClampedArray(w * h * 4).fill(255), from = Math.min.apply(null, G.list.map((q) => q.end)), noTag = G.list.filter((q) => !q.tag);
			for (let x = from; x < w; x++) {
				if (x >= xs && x < xe) continue;
				const own = thin(G.list.filter((q) => q.end <= x)), clear = thin(noTag.filter((q) => q.end <= x));
				for (let y = 0; y < h; y++) {
					const list = y < tagB && x >= tagX && clear.length ? clear : own, p = (y * w + x) * 4;
					d[p] = medianAt(list, p); d[p + 1] = medianAt(list, p + 1); d[p + 2] = medianAt(list, p + 2);
				}
			}
			G.d = d; G.own = noTag.length > 0;
		});
		// 「トレーナーアビリティ」の印: 印の付いた札の中央値。行ごとに赤い所の端から端まで
		const tags = {};
		[true, false].forEach((rim) => {
			const same = all.filter((q) => q.tag && q.rim === rim), list = thin(same.length >= 3 ? same : all.filter((q) => q.tag));
			if (!list.length) return;
			const d = new Uint8ClampedArray(w * tagB * 4), span = [];
			for (let y = 0; y < tagB; y++) {
				let a = -1, b = -1;
				for (let x = tagX; x < w; x++) { const p = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[p + c] = medianAt(list, p + c); d[p + 3] = 255; if (isTagRed(d[p], d[p + 1], d[p + 2])) { if (a < 0) a = x; b = x; } }
				span.push(b - a > U * 0.2 ? [a, b + 1] : null);
			}
			tags[rim] = { d, span };
		});
		// 印の場所。左右の端は札の上端より上の行で決める（札にかかる行では、ピンクの枠の線まで赤と数えることがある）
		let pill = null;
		Object.keys(tags).forEach((k) => {
			const on = tags[k].span.map((r, y) => (r ? { y, a: r[0], b: r[1] } : null)).filter(Boolean), high = on.filter((r) => r.y < up - 2);
			if (!high.length) return;
			pill = { x0: Math.min.apply(null, high.map((r) => r.a)), x1: Math.max.apply(null, high.map((r) => r.b)), y0: on[0].y, y1: on[on.length - 1].y + 1 };
			tags[k].span.forEach((r) => { if (r) r[1] = Math.min(r[1], pill.x1 + 1); });
		});
		// 印の付いた札しか無い種類は、印の下に隠れた帯を、印の無い同じ色の札から借りる（無ければ印の左どなりの列を伸ばす）
		Object.keys(grounds).forEach((k) => {
			const G = grounds[k];
			if (G.own) return;
			const src = grounds[k.replace('+', '')], right = pill ? Math.min(w, pill.x1 + 3) : w;   // 印より右は自分の札の画のまま（角のピンクの線がつながる）
			for (let y = 0; y < tagB; y++) for (let x = tagX; x < right; x++) {
				if (x >= xs && x < xe) continue;
				const p = (y * w + x) * 4, rim = k.indexOf('+') >= 0 && y >= up - 1 && y <= up + Math.max(2, Math.round(U * 0.003)) && x < xr + 2;
				const from = rim || !src || !src.own ? { d: G.d, p: (y * w + tagX - 1) * 4 } : { d: src.d, p };
				for (let c = 0; c < 3; c++) G.d[p + c] = from.d[from.p + c];
			}
		});
		// 組み立て
		const cut = Math.min(xs, Math.max.apply(null, all.map((q) => q.end))), gap = Math.round(U * OPT.gap), gapR = Math.round(U * OPT.gapRight), W = cut + gap + (xe - xs) + gapR + (w - xc);
		// 詰めた札の列 → 元の札の列（-1 は地の帯を縮めた所）
		const cols = [];
		for (let x = 0; x < cut; x++) cols.push([x, 0]);
		for (let i = 0; i < gap; i++) cols.push([Math.round(cut + (xs - 1 - cut) * i / Math.max(1, gap - 1)), 1]);
		for (let x = xs; x < xe; x++) cols.push([x, 2]);
		const tail = gapR + xr - xc;   // （i）の丸を外した所は、★の右の列から丸の右の列へなめらかにつなぐ
		for (let i = 0; i < gapR; i++) cols.push([xc, 1, (i + 1) / (tail + 1)]);
		for (let x = xc; x < w; x++) cols.push([x, 1, x < xr ? (gapR + x - xc + 1) / (tail + 1) : 0]);
		// OCR 用: 3人分の一覧の札と同じ幅にする（名前と★の間から、多い分だけ抜く）
		const skip = Math.round(U * OPT.list3Skip), skipAt = xs - skip - Math.round(U * 0.004);
		options.forEach((op) => {
			const pic = document.createElement('canvas'); pic.width = W; pic.height = Math.ceil(op.count * L.pitch);
			const pc = pic.getContext('2d'); pc.fillStyle = '#ffffff'; pc.fillRect(0, 0, W, pic.height);
			const read = document.createElement('canvas'), readUp = Math.round(U * 0.01), white = Math.round(U * 0.24);
			read.width = white * 2 + w - skip; read.height = Math.ceil(op.count * L.pitch) + readUp;
			const rc = read.getContext('2d'); rc.fillStyle = '#ffffff'; rc.fillRect(0, 0, read.width, read.height);
			op.cards.forEach((q) => {
				const G = grounds[styleOf(q)].d, T = q.tag ? tags[q.rim] : null, tagEnd = T ? T.span.reduce((e, r, i) => (r ? i + 3 : e), 0) : 0, out = new Uint8ClampedArray(W * h * 4), full = new Uint8ClampedArray((w - skip) * h * 4), y0 = Math.round(q.row * L.pitch);
				const outside = (y) => y < up - 2 || y > up + g.cardH + Math.round(U * 0.0035);
				const put = (to, tp, x, y, part, mix) => {
					const p = (y * w + x) * 4, own = part === 2 ? !(q.tag && y < tagEnd) : part === 0 && x < q.end;
					if (outside(y)) { to[tp] = to[tp + 1] = to[tp + 2] = to[tp + 3] = 255; return; }
					if (mix && Math.abs(y - mid) < infoH) { const a = (y * w + xe + 1) * 4, b = (y * w + xr) * 4; for (let c = 0; c < 3; c++) to[tp + c] = G[a + c] + (G[b + c] - G[a + c]) * mix; to[tp + 3] = 255; return; }
					const s = own ? q.d : G, sp = part === 2 && !own ? (y * w + xs - 1) * 4 : p;
					to[tp] = s[sp]; to[tp + 1] = s[sp + 1]; to[tp + 2] = s[sp + 2]; to[tp + 3] = 255;
				};
				for (let y = 0; y < h; y++) {
					for (let i = 0; i < W; i++) put(out, (y * W + i) * 4, cols[i][0], y, cols[i][1], cols[i][2]);
					for (let i = 0; i < w - skip; i++) { const x = i < skipAt ? i : i + skip; put(full, (y * (w - skip) + i) * 4, x, y, x >= xs && x < xe ? 2 : x >= xe && x < xr ? 3 : 0); }
					if (T && y < tagB && T.span[y]) {
						const [a, b] = T.span[y];
						for (let x = a; x < b; x++) { const i = x - (w - W), p = (y * w + x) * 4; if (i < 0) continue; const t = (y * W + i) * 4; out[t] = T.d[p]; out[t + 1] = T.d[p + 1]; out[t + 2] = T.d[p + 2]; out[t + 3] = 255; }
					}
				}
				pc.putImageData(new ImageData(out, W, h), 0, y0, 0, 0, W, Math.min(h, pic.height - y0));
				rc.putImageData(new ImageData(full, w - skip, h), white, y0 + readUp);
				q.d = null; q.y = y0 + up; q.h = g.cardH;
			});
			op.pic = pic; op.read = read; op.cards.forEach((q) => { q.readY = Math.round(q.row * L.pitch) + readUp + up; });
		});
		return Object.assign({ w: W, cut, tagB, inset: g.side, pill: pill && { x0: pill.x0 - (w - W), x1: pill.x1 - (w - W), y0: pill.y0 - up, y1: pill.y1 - up } }, g);
	}

	/** OCR に渡す画（File の並び）。3人分の一覧の画（js/factor-list.js の import6）と同じ印を付ける。小さい窓の画は、札の幅が同じになるまで広げる */
	async function readFiles(op, U, signal) {
		const k = Math.max(1, OPT.outU / U), src = op.read, cards = op.cards, files = [], cut = [{ y: 0, cards: [] }];
		cards.forEach((q, i) => {
			let part = cut[cut.length - 1];
			const head = i ? Math.round((cards[i - 1].readY + cards[i - 1].h + q.readY) / 2) : 0;
			if ((q.readY + q.h * 1.3 - part.y) * k > OPT.chunkH && part.cards.length) { part = { y: head, cards: [] }; cut.push(part); }
			part.cards.push({ y: Math.round((q.readY - part.y) * k), h: Math.round(q.h * k), kind: q.kind });
		});
		for (let i = 0; i < cut.length; i++) {
			abortCheck(signal);
			const y = cut[i].y, h = (i + 1 < cut.length ? cut[i + 1].y : src.height) - y, piece = document.createElement('canvas');
			piece.width = Math.round(src.width * k); piece.height = Math.round(h * k);
			const x = piece.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, piece.width, piece.height); x.imageSmoothingQuality = 'high';
			x.drawImage(src, 0, y, src.width, h, 0, 0, piece.width, piece.height);
			const blob = await V().untilAbort(new Promise((res) => piece.toBlob(res, 'image/jpeg', 0.95)), signal);
			piece.width = piece.height = 0;
			if (!blob) throw fail('encode', '静止画にできない');
			const file = new File([blob], 'factor-select-' + (op.index + 1) + '-' + (i + 1) + '.jpg', { type: 'image/jpeg' });
			file.factorList6 = Object.freeze({ part: i, parts: cut.length, scale: 1, cards: cut[i].cards, face: null, screenW: Math.round(OPT.outU), people: 3 });
			files.push(file);
		}
		src.width = src.height = 0;
		return files;
	}

	/* ── 横に並べた1枚 ───────────────── */
	/** 列の名前の下の数の段。x0・y0 … 左上, w … 幅（札と同じ）, h … 札の高さ（px） */
	function drawCounts(x, cells, stack, x0, y0, w, h) {
		const C = OPT.count, q = stack ? C.stack : C.row, gap = Math.round(C.split * h), bh = Math.round(q.box * h), bw = (w - gap * (cells.length - 1)) / cells.length, pad = C.pad * h, line = Math.max(2, Math.round(h * 0.03));
		const lf = Math.round(q.label * h);
		x.save();
		x.textBaseline = 'alphabetic';
		cells.forEach((c, i) => {
			const a = Math.round(x0 + i * (bw + gap)), b = Math.round(x0 + i * (bw + gap) + bw), text = String(c.value);
			x.fillStyle = c.bg; x.fillRect(a, y0, b - a, bh);
			x.strokeStyle = c.border; x.lineWidth = line; x.strokeRect(a + line / 2, y0 + line / 2, b - a - line, bh - line);
			x.font = 'bold ' + lf + 'px sans-serif';
			// 桁が多くて入らないときは、その数だけ縮める
			const room = b - a - pad * 2 - (stack ? 0 : x.measureText(c.label).width + pad * 0.5), full = Math.round(q.value * h);
			x.font = 'bold ' + full + 'px sans-serif';
			const vf = Math.min(full, Math.floor(full * room / x.measureText(text).width)), base = y0 + (stack ? bh - h * 0.25 : bh / 2 + full * 0.36);
			x.font = 'bold ' + lf + 'px sans-serif'; x.fillStyle = c.lc; x.textAlign = stack ? 'center' : 'left';
			x.fillText(c.label, stack ? (a + b) / 2 : a + pad, stack ? y0 + h * 0.6 : base);
			x.font = 'bold ' + vf + 'px sans-serif'; x.fillStyle = c.vc; x.textAlign = stack ? 'center' : 'right';
			x.fillText(text, stack ? (a + b) / 2 : b - pad, base);
		});
		x.restore();
	}

	/**
	 * importVideo の戻り値 R から、選択肢 on（options の番号の並び）を横1段に並べた画を作る。
	 * o: { legend(幅) → 下に置く画（省けば無し）, counts（列の名前の下に置く数の段。省けば段ごと無し）: { stack（字の下に数を置くか）, cells: [{ label, value（数の字）, bg, border, lc（字の色）, vc（数の色） }]（選択肢の番号ごと） } }
	 * 戻り値 { canvas, boxes: [{ op（options の番号）, row, i（OCR の灰色の札の番号。色の札は -1）, kind, x0, x1, y0, y1, tag（「トレーナーアビリティ」の印の場所。無ければ null） }] }。枠の色は呼ぶ側が boxes の場所に描く
	 */
	function compose(R, on, o) {
		const list = on.map((k) => R.options[k]), g = R.geometry, u = OPT.outU / R.unit;   // u … 札の画 → 標準の大きさ
		const counts = (o && o.counts) || null, C = OPT.count, cs = counts && (counts.stack ? C.stack : C.row), ch = g.cardH * u;
		const colW = g.w * u, M = OPT.margin, GAP = OPT.colGap, LAB = OPT.labelH + (cs ? (cs.box + C.under) * ch : 0);
		const W0 = M * 2 + colW * list.length + GAP * (list.length - 1), H0 = M * 2 + LAB + Math.max.apply(null, list.map((op) => op.pic.height * u));
		const area = Math.min(OPT.areaTop, OPT.maxArea * Math.max(1, list.length / OPT.areaCols));   // 7列でも、1列の幅が6列のときと同じになる
		const k = Math.min(1, Math.sqrt(area / (W0 * H0))), W = Math.round(W0 * k), leg = o && o.legend ? o.legend(W - Math.round(M * k) * 2, k) : null;
		const c = document.createElement('canvas'); c.width = W; c.height = Math.round(H0 * k) + (leg ? leg.height + Math.round(M * k) : 0);
		const x = c.getContext('2d', { willReadFrequently: true }), boxes = [];
		x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
		x.imageSmoothingQuality = 'high';
		const font = Math.round(OPT.labelFont * k), s = u * k;
		list.forEach((op, j) => {
			const cx = Math.round((M + j * (colW + GAP)) * k), top = Math.round((M + LAB) * k);
			// 列の名前
			x.font = 'bold ' + font + 'px sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'left';
			const lx = cx + Math.round(g.inset * s), bh = Math.round(font * 1.42), bw = Math.round(x.measureText(op.label).width + font * 0.75), by = Math.round(M * k);
			x.fillStyle = '#444444'; x.beginPath();
			if (x.roundRect) x.roundRect(lx, by, bw, bh, Math.round(font * 0.33)); else x.rect(lx, by, bw, bh);
			x.fill();
			x.fillStyle = '#ffffff'; x.fillText(op.label, lx + Math.round(font * 0.375), by + bh / 2 + font * 0.04);
			if (cs) drawCounts(x, counts.cells[on[j]], !!counts.stack, lx, Math.round((M + OPT.labelH) * k), Math.round((g.w - 2 * g.inset) * s), ch * k);
			x.drawImage(op.pic, 0, 0, op.pic.width, op.pic.height, cx, top, Math.round(op.pic.width * s), Math.round(op.pic.height * s));
			let gray = 0;
			op.cards.forEach((q) => {
				const i = q.kind === 'gray' ? gray++ : -1;
				boxes.push({ op: on[j], row: q.row, i, kind: q.kind, x0: cx + g.inset * s, x1: cx + (g.w - g.inset) * s, y0: top + q.y * s, y1: top + (q.y + q.h) * s,
					tag: q.tag && g.pill ? { x0: cx + g.pill.x0 * s, x1: cx + g.pill.x1 * s, y0: top + (q.y + g.pill.y0) * s, y1: top + (q.y + g.pill.y1) * s } : null });
			});
		});
		if (leg) x.drawImage(leg, Math.round(M * k), c.height - leg.height - Math.round(M * k * 0.6));
		return { canvas: c, boxes, scale: k };
	}

	/** 選択肢の名前: 点の順に、新しく引き直したものから古いものへ並び、最後が元の因子 */
	const labelOf = (k, n) => (k === n - 1 ? '元因子' : '再獲得因子' + (n - 1 - k));

	/**
	 * 動画（js/video-frames.js の出どころ）を、選択肢ごとの札の画にする。
	 * 戻り値 { n（選択肢の数。点の数）, options: [{ index, label, cards: [{ row（上から何番目）, kind, canvas }], count, missing, partial }], unseen（一度も写らなかった選択肢の名前）, unit（札の画の U） }
	 * o: { signal, onProgress(0〜1), log(文), still（画像から作るとき。openImages の戻り値）, total（画像の枚数） }
	 * 画像から作ったときは still（{ unused: 使わなかった画像が何枚目か }）が付く。写っていない選択肢は、撮らなかっただけなので unseen に入れない
	 */
	async function importVideo(source, o) {
		const signal = (o && o.signal) || null, log = (o && o.log) || (() => {}), progress = (r) => { if (o && o.onProgress) o.onProgress(r); };
		const still = (o && o.still) || null, t0 = performance.now(), L = still ? still.place : await locate(source, { signal }), R = L.rect, U = L.U, leftTol = still ? OPT.stillEdge : 1;
		progress(0.08);
		const c = document.createElement('canvas'); c.width = R.w; c.height = R.h;
		const ctx = c.getContext('2d', { willReadFrequently: true });
		const workCanvas = document.createElement('canvas'); [workCanvas.width, workCanvas.height] = OPT.look;
		const work = workCanvas.getContext('2d', { willReadFrequently: true });
		let reads = 0, drawnAt = null;
		async function draw(t) {
			abortCheck(signal);
			if (drawnAt === t) return;
			drawnAt = null;
			ctx.setTransform(1, 0, 0, 1, -R.x, -R.y);
			await V().untilAbort(source.drawAt(t, ctx, source.width, source.height, signal), signal);
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			reads++; drawnAt = t;
		}
		const cache = new Map();
		async function read(t) {
			const at = +Math.max(0, Math.min(source.duration - 0.001, t)).toFixed(3);
			if (!cache.has(at)) { await draw(at); cache.set(at, Object.assign({ t: at }, readFrame(ctx, L))); }
			return cache.get(at);
		}
		let edge = null;   // 札の左端の位置（全部のコマの中央値）
		const usable = (f) => f.lit >= 0 && f.home && f.cards.length > 0 && (edge == null || Math.abs(f.left - edge) <= leftTol);
		// 同じ所に止まっている間は、札の小さな画を間引く
		const places = new Map();
		function takeLooks(f) {
			const key = f.lit + ':' + f.cards.map((q) => Math.round(q.a / 3)).join(','), p = places.get(key) || { n: 0, t: -9 };
			if (p.n >= 3 && f.t - p.t < 0.3) return;
			places.set(key, { n: p.n + 1, t: f.t });
			f.cards.forEach((q) => { q.look = lookOf(work, c, L, q); });
		}
		try {
			// 1. 一定の間隔で読む
			const frames = [], N = still ? still.times.length : Math.max(1, Math.floor((source.duration - 0.02) / OPT.step) + 1), used = new Set();
			for (let i = 0; i < N; i++) {
				const f = await read(still ? still.times[i] : i * OPT.step);
				if (usable(f)) takeLooks(f);
				frames.push(f);
				progress(0.08 + 0.5 * (i + 1) / N);
			}
			edge = median(frames.filter(usable).map((f) => f.left));
			const steps = [];
			frames.filter(usable).forEach((f) => { const q = f.cards; if (q.length > 2) steps.push((q[q.length - 1].a - q[0].a) / Math.round((q[q.length - 1].a - q[0].a) / (U * 0.111))); });
			if (!steps.length) throw fail('too-few', '「因子選択」の札が見つからない');
			const pitch = steps.reduce((a, b) => a + b, 0) / steps.length;
			L.pitch = pitch;
			// 2. 選択肢ごとに、札の番号を決める
			const options = [], unseen = [];
			for (let k = 0; k < L.n; k++) {
				const own = frames.filter((f) => f.lit === k && usable(f)), fit = own.length ? fitScroll(own, L, pitch, !!still) : null;
				if (!fit) { unseen.push(labelOf(k, L.n)); continue; }
				const rows = new Map();
				const put = (f) => { const ids = fit.at(f); if (ids) f.cards.forEach((q, i) => { if (!q.look) return; if (!rows.has(ids[i])) rows.set(ids[i], []); rows.get(ids[i]).push({ t: f.t, a: q.a, b: q.b, kind: q.kind, look: q.look }); }); return ids; };
				const seen = own.map((f) => ({ f, ids: put(f) })).filter((q) => q.ids);
				// 写らなかった札: 番号をまたいで進んだコマの間を細かく読み直す
				const lacks = () => { const top = Math.max.apply(null, Array.from(rows.keys()).concat(-1)), out = []; for (let i = 0; i < Math.max(top + 1, fit.count || 0); i++) { const list = rows.get(i) || [], at = {}; list.forEach((q) => { at[Math.round(q.a / 6)] = 1; }); if (list.length < OPT.enough || Object.keys(at).length < 3) out.push(i); } return out; };
				let extra = 0;
				for (let i = 0; i + 1 < seen.length; i++) {
					const a = seen[i], b = seen[i + 1], lo = Math.min(a.ids[0], b.ids[0]), hi = Math.max(a.ids[a.ids.length - 1], b.ids[b.ids.length - 1]);
					if (b.f.t - a.f.t > 1.5 || (a.ids[0] === b.ids[0] && Math.abs(a.f.cards[0].a - b.f.cards[0].a) < 6) || !lacks().some((v) => v >= lo && v <= hi)) continue;
					for (let t = a.f.t + OPT.dense; t < b.f.t - 0.01; t += OPT.dense) { const f = await read(t); if (f.lit === k && usable(f) && !f.cards[0].look) { takeLooks(f); put(f); extra++; } }
				}
				if (!rows.size) { unseen.push(labelOf(k, L.n)); continue; }
				seen.forEach((q) => used.add(q.f.t));
				options.push({ index: k, label: labelOf(k, L.n), fit, rows, extra, frames: own.length, used: seen.length });
			}
			if (!options.length) throw fail('too-few', '「因子選択」の札が並ばない');
			progress(0.62);
			// 3. 札ごとに使うコマを選ぶ
			const grounds = {}, byKind = {};
			options.forEach((op) => op.rows.forEach((list) => list.forEach((s) => (byKind[s.kind] = byKind[s.kind] || []).push(s.look))));
			Object.keys(byKind).forEach((kind) => { grounds[kind] = groundOf(byKind[kind]); });
			const top = L.dots.y + U * OPT.listTop, up = Math.round(U * OPT.tagUp), side = Math.round(U * OPT.sideOut), cardH = median([].concat.apply([], frames.filter(usable).map((f) => f.cards.map((q) => q.b - q.a + 1))));
			const boxH = up + cardH + Math.round(U * OPT.under), boxX = Math.max(0, L.l - side), boxW = Math.min(R.w, L.r + side) - boxX, starX = Math.round(U * OPT.starFrom);
			for (let oi = 0; oi < options.length; oi++) {
				const op = options[oi], tasks = new Map(), cards = [];
				const last = Math.max.apply(null, Array.from(op.rows.keys()));
				op.strange = 0;
				Array.from(op.rows.keys()).sort((a, b) => a - b).forEach((row) => {
					let list = op.rows.get(row);
					// 種類の違うコマ・中身の違うコマは、番号の読み違いとして使わない。残りと入れ替わるほど多ければ「確かでない」
					const same = list.map((s) => list.filter((q) => q.kind === s.kind && apart(q.look, s.look) <= OPT.sameMax));
					const most = same.reduce((a, b) => (b.length > a.length ? b : a));
					if (most.length < list.length * 0.7) op.strange++;
					list = most;
					markStain(list, grounds[list[0].kind]);
					const inner = list.filter((s) => s.a - up >= top - 2 && s.a - up + boxH <= R.h), pool = inner.length ? inner : list;
					const least = Math.min.apply(null, pool.map((s) => s.stain)), clean = pool.filter((s) => s.stain <= least + OPT.stainNear);
					// スクロールの位置の違うコマを先に、足りなければ同じ位置の時刻の離れたコマを足す
					const pick = [], count = {}, place = (s) => Math.round(s.a / 6);
					for (const cap of [1, OPT.perPlace, OPT.layers]) clean.slice().sort((p, q) => p.stain - q.stain).forEach((s) => { if (pick.length < OPT.layers && pick.indexOf(s) < 0 && (count[place(s)] || 0) < cap) { count[place(s)] = (count[place(s)] || 0) + 1; pick.push(s); } });
					const job = { row, kind: list[0].kind, need: pick.length, layers: [], samples: list.length, clean: clean.length, stain: least };
					// 汚れの少ないコマが足りなければ、まだ使っていない位置のコマを足す（汚れの場所が違うので、重ねると消える）
					if (pick.length < OPT.enough) pool.slice().sort((p, q) => p.stain - q.stain).forEach((s) => { if (pick.length < OPT.enough && !count[place(s)]) { count[place(s)] = 1; pick.push(s); } });
					job.need = pick.length;
					cards.push(job);
					pick.forEach((s) => { if (!tasks.has(s.t)) tasks.set(s.t, []); tasks.get(s.t).push({ job, a: s.a }); });
				});
				const times = Array.from(tasks.keys()).sort((a, b) => a - b);
				for (let i = 0; i < times.length; i++) {
					await draw(times[i]);
					for (const { job, a } of tasks.get(times[i])) {
						const d = ctx.getImageData(boxX, a - up, boxW, boxH).data;
						job.layers.push({ d, sharp: sharpOf(d, boxW, boxH, starX) });
						if (job.layers.length < job.need) continue;
						const made = blend(job.layers, boxW, boxH);
						job.layers = null; job.mended = made.mended;
						job.canvas = document.createElement('canvas'); job.canvas.width = boxW; job.canvas.height = boxH;
						job.canvas.getContext('2d').putImageData(new ImageData(made.d, boxW, boxH), 0, 0);
					}
					progress(0.62 + 0.36 * (oi + (i + 1) / times.length) / options.length);
				}
				op.cards = cards;
				op.count = Math.max(last + 1, op.fit.count || 0);
				op.missing = 0;
				for (let i = 0; i <= last; i++) if (!op.rows.has(i)) op.missing++;
				op.partial = op.count > last + 1;
				if (still) op.count = last + 1;   // 写っていない下の分の余白は空けない
				log('[因子選択] ' + op.label + ': 札 ' + cards.length + '/' + op.count + '枚・コマ ' + op.used + '/' + op.frames + '（読み足し ' + op.extra + '）・並びの合い ' + op.fit.score.toFixed(3)
					+ (op.missing ? '・途中の抜け ' + op.missing : '') + (op.partial ? '・終わりが写っていない' : '') + (op.strange ? '・中身の合わない札 ' + op.strange : ''));
				delete op.rows; delete op.fit;
			}
			const plain = dress(options, L, { up, side: L.l - boxX, cardH, boxW, boxH });
			for (const op of options) { op.files = await readFiles(op, U, signal); delete op.read; }
			progress(1);
			log('[因子選択] 点 ' + L.n + '個・切り出し ' + R.x + ',' + R.y + ' ' + R.w + 'x' + R.h + '・札の間隔 ' + pitch.toFixed(2) + 'px・コマ ' + reads + '回・' + ((performance.now() - t0) / 1000).toFixed(1) + '秒');
			return { n: L.n, options, unseen: still ? [] : unseen, still: still ? { unused: Array.from({ length: o.total }, (_, i) => i + 1).filter((i) => !Array.from(used).some((t) => still.indexOf(t) === i - 1)) } : null, unit: U, pitch, geometry: plain, ms: Math.round(performance.now() - t0), reads };
		} finally { c.width = c.height = 0; workCanvas.width = workCanvas.height = 0; cache.clear(); }
	}

	/** 画像のファイルの並びから作る。戻り値・o は importVideo と同じ */
	async function importImages(files, o) {
		const still = await openImages(files, o);
		return importVideo(still.source, Object.assign({}, o, { still, total: files.length }));
	}

	global.UmaFactorSelect = Object.freeze({ VERSION: FACTOR_SELECT_JS_VERSION, OPT, findDots, findList, rectOf, locate, readFrame, fitScroll, labelOf, importVideo, importImages, compose });
})(typeof window !== 'undefined' ? window : globalThis);
