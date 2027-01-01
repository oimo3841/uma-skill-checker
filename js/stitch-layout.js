/* js/stitch-layout.js — 結合画像の並べ方の共通部品。special.html・exam.html（組み立て）と js/share-code.js（下の帯に共有コードを足す）が使う。
 * - twoUp: 因子一覧の1列の札を、2列に並べ直す。
 * - band: 画像の下の細い帯。左に凡例・注記、右に「UmaSheet」と共有コード（線・字・選んだときは QRコード）。
 */
(function () {
	'use strict';
	const STITCH_LAYOUT_JS_VERSION = '2027-01-01a';

	/** 2列に並べた1人の画の幅の上限（px）。人数が少なくても札の大きさを3人のときと同じにする */
	const TWO_UP_MAX_W = 800;
	/** 共有コードの線の1マスの幅＝画像の長い辺×これ（px）。小さいと、縮んだ画から読めない */
	const MARK_CELL = 0.0027;
	const FONT = 'sans-serif';

	/** 印と星取表の色・線の太さ。見た目を変えるときはここだけを直す（special.html・exam.html が読む） */
	const STYLE = Object.freeze({
		gene: Object.freeze({ frame: '#BE185D', tint: '#FCE7F0', text: '#BE185D' }),   // 遺伝子の枠・塗り・字
		simple: Object.freeze({ frame: '#2F9E1F', tint: '#E6F5DA' }),   // 分類マーカーを使わないときの緑
		kinds: Object.freeze({}),   // 分類ごとに色を差し替えるときは { 分類の id: { frame, tint } }。空なら画面のマーカーの色
		markerLine: 1,   // 人の画の印の枠の太さ（パネルから測った太さに掛ける）
		heatStops: Object.freeze(['#F3F5F8', '#C9DCEE', '#6F9FD0', '#1F4E85']),   // 星取表の★の濃淡
		tableHeadBg: '#555555',
		tableFootBg: '#E8E8E8',
		tableLine: 1 / 14,   // 星取表の名前の枠の太さ（行の高さに対する比）
		tableGap: 2,   // 星取表のマスの間（px）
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
			codeH = markH + textGap + codeFont;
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

	window.UmaStitchLayout = Object.freeze({ version: STITCH_LAYOUT_JS_VERSION, twoUp: twoUp, shiftCards: shiftCards, band: band, withBand: withBand, STYLE: STYLE });
})();
