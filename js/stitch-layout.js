/* js/stitch-layout.js — 結合画像の並べ方の共通部品。special.html・exam.html（組み立て）と js/share-code.js（下の帯に共有コードを足す）が使う。
 * - twoUp: 因子一覧の1列の札を、2列に並べ直す。
 * - band: 画像の下の細い帯。左に凡例・注記、右に「UmaSheet」と共有コード（線・字・選んだときは QRコード）。
 */
(function () {
	'use strict';
	const STITCH_LAYOUT_JS_VERSION = '2027-01-03c';

	/** 2列に並べた1人の画の幅の上限（px）。人数が少なくても札の大きさを3人のときと同じにする */
	const TWO_UP_MAX_W = 800;
	/** 共有コードの線の1マスの幅＝画像の長い辺×これ（px）。小さいと、縮んだ画から読めない */
	const MARK_CELL = 0.0027;
	const FONT = 'sans-serif';

	/** 印と星取表の色・線の太さ。見た目を変えるときはここだけを直す（special.html・exam.html が読む） */
	const STYLE = Object.freeze({
		gene: Object.freeze({ frame: '#BE185D', tint: '#FBD9E6', text: '#BE185D' }),   // 遺伝子の線・塗り・字
		simple: Object.freeze({ frame: '#2F9E1F', tint: '#D7F0C8' }),   // 分類マーカーを使わないときの緑
		kinds: Object.freeze({   // 分類ごとの塗り（frame を足せば線の色も差し替わる。無ければ画面のマーカーの色）
			card: Object.freeze({ tint: '#CDEFE6' }), star: Object.freeze({ tint: '#FBEBB4' }), other: Object.freeze({ tint: '#E9DEFA' }) }),
		barRatio: 0.085,   // パネルの左端の線の幅（パネルの高さに対する比）
		barRatioWide: 0.135,   // 太い線にする種類の幅
		barWide: Object.freeze(['star', 'gene']),
		corner: 0.13,   // パネルの角の丸み（高さに対する比）
		tintBase: 221,   // 塗りは「画素×塗り÷この値」（255 で頭打ち）。パネルの灰が塗りの色そのものになる
		cellStops: Object.freeze(['#E6EDF5', '#CCDDEF', '#A0C0E0', '#659ACB']),   // 星取表の★0〜3のマス
		cellInk: '#1D2F45',
		tableFrame: '#5F7F9F',   // 星取表の外枠・見出しの下線・合計の左の縦線
		tableHeadBg: '#B3C8DD',
		tableHeadInk: '#2B3A4A',
		tableRowLine: '#DCE4EC',   // 名前の列の行の間
		tableTotalBg: '#F3F6FA',
		tableMissingRule: '#B9C3CD',   // 「足りない」の見出しの下線
		tableBarKinds: Object.freeze(['card', 'star']),   // 名前の左に線を付ける種類
	});

	/** 札の場所を、左を dx px 削った画の座標にする */
	const shiftCards = (cards, dx) => (cards ? { boxes: cards.boxes, x0: cards.x0 - dx, x1: cards.x1 - dx } : null);

	const median = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
	const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

	/**
	 * canvas._cards（{ boxes: [[上端, 下端]…]（上から）, x0, x1 }。canvas の座標）の札を、読む順のまま左右の2列に並べる。
	 * _cards が無ければ canvas をそのまま返す。返す画の _twoUp は、
	 *   inkK … 同じ縮尺の1列の画の幅 ÷ 2列の画の幅（字の大きさは1列の幅を物差しにする）
	 *   map(box) … 元の画の上の箱 { left, right, top, bottom } を、返した画の座標へ写す
	 */
	function twoUp(canvas) {
		const c = canvas && canvas._cards;
		if (!c || !c.boxes.length) return canvas;
		const boxes = c.boxes, n = boxes.length;
		const h = median(boxes.map((b) => b[1] - b[0]));
		const pitch = Math.round(n > 1 ? median(boxes.slice(1).map((b, i) => b[0] - boxes[i][0])) : h * 1.12);
		const half = Math.max(0, Math.floor((pitch - h) / 2));
		const side = Math.max(2, Math.round((c.x1 - c.x0) * 0.012));
		const sx0 = Math.max(0, Math.floor(c.x0 - side)), sw = Math.min(canvas.width, Math.ceil(c.x1 + side)) - sx0;
		const gap = Math.round(sw * 0.004);
		const w = sw * 2 + gap, k = Math.min(1, TWO_UP_MAX_W / w);
		const out = newCanvas(w * k, Math.ceil(n / 2) * pitch * k);
		const ctx = out.getContext('2d', { willReadFrequently: true });
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, out.width, out.height);
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		const at = (i) => ({ x: (i % 2) * (sw + gap), y: Math.floor(i / 2) * pitch });
		boxes.forEach((b, i) => {
			const top = Math.round(b[0]) - half, sy = Math.max(0, top), sh = Math.min(canvas.height, top + pitch) - sy, p = at(i);
			if (sh > 0) ctx.drawImage(canvas, sx0, sy, sw, sh, p.x * k, (p.y + sy - top) * k, sw * k, sh * k);
		});
		out._sideCrop = canvas._sideCrop;
		out._profileHeader = canvas._profileHeader;
		out._twoUp = {
			inkK: canvas.width * k / out.width,
			map(box) {
				const cy = (box.top + box.bottom) / 2;
				let i = boxes.findIndex((b) => cy >= b[0] - half && cy < b[0] - half + pitch);
				if (i < 0) i = cy < boxes[0][0] ? 0 : n - 1;
				const p = at(i), top = Math.round(boxes[i][0]) - half;
				const x = (v) => (v - sx0 + p.x) * k, y = (v) => (v - top + p.y) * k;
				return { left: x(box.left), right: x(box.right), top: y(box.top), bottom: y(box.bottom) };
			},
		};
		return out;
	}

	/**
	 * 下の帯の寸法と描き方。o:
	 *   W        … 画像の幅
	 *   longSide … 画像の長い辺（線の太さの基準。省けば W）
	 *   left     … (幅の上限, 字の大きさ) → 左に置く画（凡例・注記）|null。省略可
	 *   code     … 共有コード|null
	 *   qr       … QRコードの中身|null（code があるときだけ）
	 * 戻り値 { height（0 なら帯を置かない）, draw(ctx, y) → 左の画の矩形|null }
	 */
	function band(o) {
		const W = o.W, margin = Math.max(8, Math.round(W * 0.0125));
		const unit = Math.max(14, Math.round(W * 0.0077));
		const codeFont = Math.max(26, Math.round(W * 0.014));
		let cell = 0, markW = 0, markH = 0, textGap = 0, cellQ = 0, side = 0, codeH = 0;
		const Q = window.UmaShareQr, M = window.UmaShareMark;
		if (o.code && M) {
			cell = Math.max(3, Math.min(Math.round(Math.max(W, o.longSide || 0) * MARK_CELL), Math.floor((W - margin * 2) / M.CELLS)));
			markW = cell * M.CELLS;
			markH = Math.max(18, Math.round(cell * 6.2));
			textGap = Math.round(codeFont * 0.2);
			codeH = o.row ? Math.max(markH, codeFont) : markH + textGap + codeFont;   // row … 字を線の左に置く（1段）
			if (o.qr && Q) { try { Q.make(o.qr); cellQ = Math.max(3, Math.round(W * 0.08 / Q.SIDE)); side = Q.SIDE * cellQ; } catch (e) { console.warn('QRコードを作れません', e); } }
		}
		const codeW = markW + (side ? side + margin : 0);
		// 左の画は、コードの左に入る幅で作る。足りないときは帯の左の上に積む
		const room = W - margin * 2 - (codeW ? codeW + margin : 0);
		const stack = !!codeW && room < W * 0.3;
		const left = o.left ? o.left(Math.max(1, stack ? W - margin * 2 : room), unit) : null;
		const leftH = left ? left.height : 0;
		const right = Math.max(codeH, side);
		const content = stack ? leftH + (leftH ? margin : 0) + right : Math.max(leftH, right);
		if (!content) return { height: 0, draw: () => null };
		const padTop = Math.round(unit * 0.9), line = Math.max(2, Math.round(W / 1500));
		const height = line + padTop + content + margin;
		return {
			height,
			draw(ctx, y) {
				ctx.save();
				ctx.fillStyle = '#ffffff';
				ctx.fillRect(0, y, W, height);
				ctx.fillStyle = '#d5d5d5';
				ctx.fillRect(margin, y, W - margin * 2, line);
				const bottom = y + height - margin;
				let rect = null;
				if (left) {
					rect = { x: margin, y: stack ? y + line + padTop : bottom - leftH, w: left.width, h: leftH };
					ctx.drawImage(left, rect.x, rect.y);
				}
				if (o.code && M) {
					const x = W - margin - (side ? side + margin : 0) - markW;
					M.draw(ctx, o.code, x, bottom - codeH, markW, markH);
					if (o.row) {
						const mid = bottom - codeH + markH / 2;
						let tx = x - margin;
						ctx.textBaseline = 'middle';
						ctx.textAlign = 'right';
						[[o.code, codeFont, '#1a1a1a'], ['共有コード：', unit, '#1a1a1a'], ['UmaSheet', Math.round(unit * 0.92), '#555555']].forEach(([t, px, color], i) => {
							if (i === 2) tx -= unit;
							ctx.font = 'bold ' + px + 'px ' + FONT;
							ctx.fillStyle = color;
							ctx.fillText(t, tx, mid);
							tx -= ctx.measureText(t).width;
						});
						if (side) Q.draw(ctx, o.qr, W - margin - side, bottom - side, cellQ);
						ctx.restore();
						return rect;
					}
					const base = bottom - Math.round(codeFont * 0.12);
					ctx.textBaseline = 'alphabetic';
					ctx.fillStyle = '#1a1a1a';
					ctx.textAlign = 'right';
					ctx.font = 'bold ' + codeFont + 'px ' + FONT;
					ctx.fillText(o.code, x + markW - cell, base);
					const codeTextW = ctx.measureText(o.code).width;
					ctx.font = 'bold ' + unit + 'px ' + FONT;
					ctx.fillText('共有コード：', x + markW - cell - codeTextW, base);
					const labelW = ctx.measureText('共有コード：').width;
					ctx.textAlign = 'left';
					ctx.fillStyle = '#555555';
					const small = Math.round(unit * 0.92);
					ctx.font = 'bold ' + small + 'px ' + FONT;
					// 線の幅に収まらないときは、「UmaSheet」を線の左の外へ出す
					const nameW = ctx.measureText('UmaSheet').width;
					const nameX = x + cell + nameW + unit <= x + markW - cell - codeTextW - labelW ? x + cell : x - nameW - unit;
					if (!left || stack || nameX >= rect.x + rect.w + margin || nameX > x) ctx.fillText('UmaSheet', nameX, base);
					if (side) Q.draw(ctx, o.qr, W - margin - side, bottom - side, cellQ);
				}
				ctx.restore();
				return rect;
			},
		};
	}

	/**
	 * body（帯の無い画像）の下に帯を足した canvas を返し、帯を作り直すための控え（_band）を添える。帯に入れる物が無ければ body をそのまま返す。
	 * o … band の left・longSide
	 */
	function withBand(body, o) {
		const W = body.width;
		const b = band({ W, longSide: Math.max(W, body.height), left: o && o.left });
		const src = { body: body, left: (o && o.left) || null };
		if (!b.height) { body._band = src; return body; }
		const out = newCanvas(W, body.height + b.height);
		const ctx = out.getContext('2d', { willReadFrequently: true });
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, out.width, out.height);
		ctx.drawImage(body, 0, 0);
		const rect = b.draw(ctx, body.height);
		out._band = src;
		out._bandRect = rect;
		return out;
	}

	/** canvas の中の、白でない点を含む四角（y0 より下）。無ければ null */
	function inkBox(canvas, y0) {
		const W = canvas.width, h = canvas.height - y0;
		const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, y0, W, h).data;
		let l = W, r = -1, t = h, b = -1;
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < W; x++) {
				const i = (y * W + x) * 4;
				if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; b = y; }
			}
		}
		return r < 0 ? null : { x: l, y: y0 + t, w: r - l + 1, h: b - t + 1 };
	}

	/**
	 * base（共有コードの無い画像）に、共有コードを足した canvas。右下の白い所（凡例・注記の右）へ入れる。
	 * 白い所が足りないときだけ、足りない分だけ縦に伸ばす。線・字・QRコードの大きさと並びは band と同じ。
	 * o … { code, qr }
	 */
	function withCode(base, o) {
		const src = base._band || { body: base, left: null };
		const W = base.width, H = base.height, bodyH = src.body.height;
		const margin = Math.max(8, Math.round(W * 0.0125)), line = Math.max(2, Math.round(W / 1500));
		const data = base.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
		const isLine = (y) => H > bodyH && y >= bodyH && y < bodyH + line;
		/** 共有コードだけを別の画に描いて切り出し、置く所を決める。row … 字を線の左に置く1段の形 */
		function plan(row) {
			const only = band({ W, longSide: Math.max(W, bodyH), code: o.code, qr: o.qr, row: row });
			const tmp = newCanvas(W, only.height);
			const tctx = tmp.getContext('2d', { willReadFrequently: true });
			tctx.fillStyle = '#ffffff';
			tctx.fillRect(0, 0, tmp.width, tmp.height);
			only.draw(tctx, 0);
			const box = inkBox(tmp, line);
			if (!box || box.x < margin) return null;

			/* 右下の、コードが入る幅の列を下から見て、白が続く高さ。下の帯の区切りの線は数えない */
			const x0 = Math.max(0, W - margin - box.w - margin);
			const blank = (y) => {
				if (isLine(y)) return true;
				for (let x = x0; x < W - margin; x++) { const i = (y * W + x) * 4; if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) return false; }
				return true;
			};
			const freeAbove = (from) => { let y = from - 1; while (y >= 0 && blank(y)) y--; return from - 1 - y; };
			let bottom = H - margin, free = freeAbove(bottom);
			/* 下の帯の注記がコードの幅まで伸びているときは、帯の上へ置く */
			if (H > bodyH && free < bottom - bodyH) { bottom = bodyH; free = freeAbove(bottom); }
			return { tmp, box, bottom, extra: Math.max(0, box.h + margin - free) };
		}
		/* 2段（線の下に字）で伸びずに入ればそれ。伸びるときは、1段の方が伸びないなら1段 */
		let best = plan(false);
		if (!best || best.extra) { const one = plan(true); if (one && (!best || one.extra < best.extra)) best = one; }
		if (!best) return base;
		const { tmp, box, bottom, extra } = best;

		const out = newCanvas(W, H + extra);
		const ctx = out.getContext('2d', { willReadFrequently: true });
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, out.width, out.height);
		ctx.drawImage(base, 0, 0, W, bodyH, 0, 0, W, bodyH);
		if (H > bodyH) ctx.drawImage(base, 0, bodyH, W, H - bodyH, 0, bodyH + extra, W, H - bodyH);
		const y = bottom + extra - box.h;
		const x = W - margin - box.w;
		if (H > bodyH && y < bodyH + extra + line) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x - margin, bodyH + extra, box.w + margin, line); }
		ctx.drawImage(tmp, box.x, box.y, box.w, box.h, x, y, box.w, box.h);
		return out;
	}

	window.UmaStitchLayout = Object.freeze({ version: STITCH_LAYOUT_JS_VERSION, twoUp: twoUp, shiftCards: shiftCards, band: band, withBand: withBand, withCode: withCode, STYLE: STYLE });
})();

/* ── 人の画の両側を削る範囲と、見出しに置く顔（UmaStar・UmaExam の結合画像） ── */
const STITCH_ICON_PAD = 8;   // 顔のアイコンの切り出しを広げる幅（px）
// 両側を削る範囲の見つけ方（継承画面の3つの幅と因子一覧の画面で確かめた値）
const STITCH_CROP = {
	bg: 242, bgTol: 6, white: 248,   // 地の灰（242±6）と白（248 以上）は中身に数えない
	fill: 0.15, sd: 10,              // 中身の列: 地でも白でもない画素が 15% 以上・明るさのばらつき 10 以上
	minRun: 0.02, joinGap: 0.03,     // 幅 2% 未満の塊は捨てる・3% 未満の隙間はつなぐ（幅の比）
	pad: 0.006,                      // いちばん広い塊の両端に足す余白（幅の比）
	minKeep: 0.6,                    // いちばん広い塊が幅の 60% 未満なら「見つからない」として削らない
	frameSlack: 0.02                 // OCR の枠が範囲の外にはみ出す幅がこれ以下なら範囲を広げて含める。超えたら削らない
};

/**
 * 人の結合画像のうち、因子のパネルがある横の範囲 [L, R)（数値は STITCH_CROP）。
 * アイコンより下の行（2行おき）で、列ごとに「地（242 の灰）でも白でもない画素」の割合と明るさのばらつきを見る。
 * 割合・ばらつきが基準以上の列を「中身」とし、細い塊（ツリーの線・スクロールの帯・背景の端）を捨て、
 * 狭い隙間（左右のパネルの間）はつなぐ。いちばん広い塊の両端に余白を足す。
 * いちばん広い塊が幅の minKeep 未満なら ok=false（削らない）。
 * OCR の枠の左右の端（drawFactorFramesOnPerson が _frameSpan に残す）があれば、範囲の内側にあるかを確かめる:
 * はみ出しが frameSlack 以内なら範囲を広げて枠を含め、超えたら ok=false（削らない）。
 * 画像を変えない（読むだけ）。返り値 { L, R, ok, reason?, frameChecked }
 */
function stitchPanelRange(canvas, icon) {
	const C = STITCH_CROP;
	const W = canvas.width, H = canvas.height;
	const none = (reason) => ({ L: 0, R: W, ok: false, reason: reason, frameChecked: false });
	const y0 = Math.min(H - 1, icon ? Math.ceil(icon.y1) + 4 : 0);
	const rows = H - y0;
	if (W < 10 || rows < 2) return none('画像が小さい');
	const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, y0, W, rows).data;
	const on = new Array(W);
	for (let x = 0; x < W; x++) {
		let n = 0, far = 0, s = 0, s2 = 0;
		for (let y = 0; y < rows; y += 2) {
			const i = (y * W + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
			n++;
			const white = r >= C.white && g >= C.white && b >= C.white;
			if (!white && (Math.abs(r - C.bg) > C.bgTol || Math.abs(g - C.bg) > C.bgTol || Math.abs(b - C.bg) > C.bgTol)) far++;
			const v = (r + g + b) / 3;
			s += v;
			s2 += v * v;
		}
		const sd = Math.sqrt(Math.max(0, s2 / n - (s / n) * (s / n)));
		on[x] = far / n >= C.fill && sd >= C.sd;
	}
	const runs = [];
	for (let x = 0; x < W;) {
		if (!on[x]) { x++; continue; }
		let e = x;
		while (e + 1 < W && on[e + 1]) e++;
		if (e - x + 1 >= W * C.minRun) runs.push([x, e]);
		x = e + 1;
	}
	const merged = [];
	runs.forEach(r => {
		const last = merged[merged.length - 1];
		if (last && r[0] - last[1] - 1 < W * C.joinGap) last[1] = r[1]; else merged.push(r.slice());
	});
	if (!merged.length) return none('パネルの範囲が見つからない');
	const best = merged.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
	if (best[1] - best[0] + 1 < W * C.minKeep) return none('パネルの範囲が狭すぎる（幅の ' + Math.round((best[1] - best[0] + 1) / W * 100) + '%）');
	const pad = Math.round(W * C.pad);
	let L = Math.max(0, best[0] - pad), R = Math.min(W, best[1] + 1 + pad);
	const span = canvas._frameSpan;
	if (span) {
		const slack = W * C.frameSlack;
		if (span.left < L - slack || span.right > R + slack) return none('OCR の枠がパネルの範囲の外にある');
		if (span.left < L) L = Math.max(0, Math.floor(span.left) - 2);
		if (span.right > R) R = Math.min(W, Math.ceil(span.right) + 2);
	}
	return { L: L, R: R, ok: true, frameChecked: !!span };
}

/**
 * 両側を削った Canvas（範囲は stitchPanelRange。削らないときは元の Canvas をそのまま返す）。
 * 返す Canvas に _sideCrop（{ L, R, ok, reason?, frameChecked, srcW }）を添える。枠を描いた後の Canvas に使う（OCRしない結合でも）。
 */
function stitchSideCrop(canvas, icon) {
	const r = Object.assign({ srcW: canvas.width }, stitchPanelRange(canvas, icon));
	if (!r.ok || (r.L <= 0 && r.R >= canvas.width)) {
		canvas._sideCrop = r;
		return canvas;
	}
	const out = document.createElement('canvas');
	out.width = r.R - r.L;
	out.height = canvas.height;
	out.getContext('2d').drawImage(canvas, r.L, 0, out.width, canvas.height, 0, 0, out.width, canvas.height);
	out._sideCrop = r;
	out._profileHeader = canvas._profileHeader;
	out._cards = UmaStitchLayout.shiftCards(canvas._cards, r.L);
	return out;
}

/**
 * 顔の上の行を足した画。結合の画は1枚目のパネルの上端で始まるので、それより上にある耳の先とランクの札は元の画像にしか無い。
 * 返り値 { canvas, icon }（足さないときは渡されたまま）。
 */
async function stitchHeadSource(canvas, icon, files) {
	const same = { canvas: canvas, icon: icon };
	if (!canvas || !icon || icon.kept || (canvas._factorList6 && canvas._factorList6.face)) return same;
	const pl = (canvas._sourcePlacements || []).find(p => p.outY0 === 0);
	const W = canvas.width;
	const need = pl ? Math.min(pl.srcY0, Math.round(W * 0.03) - Math.floor(icon.y0)) : 0;
	if (need <= 0 || !files[pl.fileIndex]) return same;
	let bmp;
	try { bmp = await createImageBitmap(files[pl.fileIndex]); } catch (e) { return same; }
	if (bmp.width !== W) return same;
	const out = document.createElement('canvas');
	out.width = W;
	out.height = need + Math.min(canvas.height, Math.ceil(icon.y1) + 4);
	const ctx = out.getContext('2d', { willReadFrequently: true });
	ctx.drawImage(bmp, 0, pl.srcY0 - need, W, need, 0, 0, W, need);
	ctx.drawImage(canvas, 0, need);
	bmp.close();
	return { canvas: out, icon: Object.assign({}, icon, { y0: icon.y0 + need, y1: icon.y1 + need }) };
}

/**
 * 人の見出しの行に置く顔のアイコン（削る前の結合画像から切り出す）。ランクの札が箱から数px はみ出すので iconPad 広げる。
 * 因子一覧の画面（icon.kept。顔が画像の中の情報の欄に残る）とアイコンが無いときは null（見出しはラベルだけ。顔が2つにならないように）。
 * 因子一覧（6人分）の画は、顔の置いた所（composeList6 の face）をそのまま切り出す（上のランクの数字と耳を切らない。
 * 右へも広げない＝札の左の縁が縦の線で写らない）。見出しでは高さに合わせて縮め、拡大はしない（stitchDrawPersonHead）
 */
function stitchHeadIconOf(canvas, icon) {
	const face = canvas && canvas._factorList6 && canvas._factorList6.face;
	if (!face && (!canvas || !icon || icon.kept)) return null;
	const p = STITCH_ICON_PAD;
	const x0 = face ? face.x : Math.max(0, Math.floor(icon.x0) - p), x1 = face ? face.x + face.w : Math.min(canvas.width, Math.ceil(icon.x1) + p);
	const y0 = face ? face.y : Math.max(0, Math.floor(icon.y0)), y1 = face ? face.y + face.h : Math.min(canvas.height, Math.ceil(icon.y1) + 2);
	if (x1 <= x0 || y1 <= y0) return null;
	const more = face ? { top: 0, right: 0 } : stitchHeadIconSpill(canvas, x0, y0, x1, y1);
	const out = document.createElement('canvas');
	out.width = x1 - x0 + more.right;
	out.height = y1 - y0 + more.top;
	out.getContext('2d').drawImage(canvas, x0, y0 - more.top, out.width, out.height, 0, 0, out.width, out.height);
	// 見出しでは、はみ出した分を足す前の大きさ（w・h）で縮尺を決める（顔の大きさと位置を変えない）
	if (more.top || more.right) out._base = { w: x1 - x0, h: y1 - y0, top: more.top };
	out._wholeFace = !!face;
	return out;
}

/**
 * 顔の範囲の上と右にはみ出した、耳の先とランクの札の行数・列数。範囲は点の多い行で決めるので、点の少ない先が外に残る。
 * 色の付いた点か濃い点が切れるまで広げる（薄い灰の地の線は数えない）。上限まで切れないときは、隣の部品なので広げない。
 */
function stitchHeadIconSpill(canvas, x0, y0, x1, y1) {
	const W = canvas.width;
	const upMax = Math.min(y0, Math.round(W * 0.03)), rightMax = Math.min(W - x1, Math.round(W * 0.012));
	const w = x1 - x0 + rightMax, h = y1 - y0 + upMax;
	const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0 - upMax, w, h).data;
	const on = (x, y) => { const i = (y * w + x) * 4, lo = Math.min(d[i], d[i + 1], d[i + 2]); return lo < 150 || Math.max(d[i], d[i + 1], d[i + 2]) - lo > 40; };
	// 左の端は欄の枠が写るので、行は内側だけで見る
	const rowOn = (y) => { for (let x = Math.round((x1 - x0) * 0.12); x < x1 - x0; x++) if (on(x, y)) return true; return false; };
	const colOn = (x) => { for (let y = upMax; y < h; y++) if (on(x, y)) return true; return false; };
	let top = 0, right = 0;
	while (top < upMax && rowOn(upMax - 1 - top)) top++;
	while (right < rightMax && colOn(x1 - x0 + right)) right++;
	return { top: top < upMax ? top : 0, right: right < rightMax ? right : 0 };
}

/**
 * 1人分の結合画像の、キャラのアイコンの範囲（結合後の Canvas の座標）。無ければ null。
 * 継承画面: パネルより左の帯（横 1〜18%）の上のほう。因子一覧: 先頭に残したキャラクターの情報の欄の左半分。
 * 地でない画素（アイコンの縁・絵・ランクの札）が多い行のまとまり（高さ 0.04 W 以上）の最初の1つ。
 */
function stitchPersonIconBox(canvas) {
	const W = canvas.width, H = canvas.height;
	const ph = canvas._profileHeader;
	const kept = !!(ph && ph.kept && ph.height > 0);
	const x0 = kept ? 0 : Math.round(W * 0.01);
	const x1 = kept ? Math.round(W * 0.5) : Math.round(W * 0.18);
	const yMax = Math.min(H, kept ? ph.height : Math.round(W * 0.6));
	if (yMax <= 0 || x1 <= x0) return null;
	const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(x0, 0, x1 - x0, yMax).data;
	const w = x1 - x0;
	// 地（白・242 前後の灰）でない画素。銀髪・白い服のアイコンもあるので、彩度ではなく「地でない」で見る
	const sat = (i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; return Math.min(r, g, b) < 200 || Math.max(r, g, b) - Math.min(r, g, b) > 40; };
	const need = Math.max(3, Math.round(w * 0.2));
	const hit = [];
	for (let y = 0; y < yMax; y++) {
		let n = 0;
		for (let x = 0; x < w; x++) if (sat((y * w + x) * 4)) n++;
		hit.push(n >= need);
	}
	const gapMax = Math.round(W * 0.02), minLen = Math.round(W * 0.04);
	let a = -1, last = -1;
	for (let y = 0; y <= yMax; y++) {
		const on = y < yMax && hit[y];
		if (on) { if (a < 0) a = y; last = y; continue; }
		if (a >= 0 && (y >= yMax || y - last > gapMax)) {
			if (last - a + 1 >= minLen) {
				let l = w, r = -1;
				for (let yy = a; yy <= last; yy++) for (let x = 0; x < w; x++) if (sat((yy * w + x) * 4)) { if (x < l) l = x; if (x > r) r = x; }
				// アイコンの下の空き（次に地でない画素が多い行まで）。ラベルの字の大きさを、この空きに収める
				let next = last + 1;
				while (next < yMax && !hit[next]) next++;
				const freeBelow = (next >= yMax && !kept) ? Infinity : next - last - 1;
				return { x0: x0 + l, x1: x0 + r, y0: a, y1: last, freeBelow: freeBelow, kept: kept };
			}
			a = -1;
		}
	}
	return null;
}
