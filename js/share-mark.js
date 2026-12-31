/* js/share-mark.js — 共有コードの白黒の印を描く・画像から読む。special.html・exam.html（js/share-code.js）と Deck のページ（コードで追加）が使う。
 * 印は横1列。左から [静かな白 1][目印 7][白 1][中身 56][白 1][目印 7][静かな白 1]（数字はマスの数）。
 * 目印は 黒1・白1・黒3・白1・黒1。中身は コード8文字（32種の文字＝40ビット）と CRC-16（16ビット）。描く値は固定の型と XOR する（全部同じ色が続くのを避ける）。
 * 読む側は、画像の中のどこにあってもよい（画面の写しでも、周りに別の物があってよい）。向きは上下左右そのまま。CRC が合わないものは読まない。
 */
(function () {
	'use strict';
	const SHARE_MARK_JS_VERSION = '2026-12-29a';
	const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // share-server と同じ32文字
	const FINDER = [1, 0, 1, 1, 1, 0, 1]; // 1＝黒
	const DATA_CELLS = 56;
	const QUIET = 1, GAP = 1;
	const CELLS = QUIET * 2 + FINDER.length * 2 + GAP * 2 + DATA_CELLS; // 74
	const UNITS_BETWEEN = FINDER.length + GAP + DATA_CELLS + GAP; // 左の目印の左端 → 右の目印の左端（65マス）
	const MASK = '10110010011010100101110001101001010110001110010110101100';

	function crc16(bits) {
		let c = 0xFFFF;
		for (const b of bits) {
			const top = ((c >> 15) & 1) ^ b;
			c = (c << 1) & 0xFFFF;
			if (top) c ^= 0x1021;
		}
		return c;
	}
	const bitsOf = (v, n) => Array.from({ length: n }, (_, i) => (v >> (n - 1 - i)) & 1);

	/** コード（8文字）→ 印の列（74マス。1＝黒）。使えない文字があれば null */
	function encode(code) {
		const s = String(code || '').toUpperCase();
		if (s.length !== 8) return null;
		const bits = [];
		for (const ch of s) {
			const v = ALPHABET.indexOf(ch);
			if (v < 0) return null;
			bits.push(...bitsOf(v, 5));
		}
		bits.push(...bitsOf(crc16(bits), 16));
		const data = bits.map((b, i) => b ^ Number(MASK[i]));
		return [].concat(Array(QUIET).fill(0), FINDER, Array(GAP).fill(0), data, Array(GAP).fill(0), FINDER, Array(QUIET).fill(0));
	}

	/** 印の列の読み（56ビット）→ コード。CRC が合わなければ null */
	function decodeBits(data) {
		const bits = data.map((b, i) => b ^ Number(MASK[i]));
		const head = bits.slice(0, 40);
		let want = 0;
		for (const b of bits.slice(40)) want = (want << 1) | b;
		if (crc16(head) !== want) return null;
		let out = '';
		for (let i = 0; i < 40; i += 5) out += ALPHABET[head.slice(i, i + 5).reduce((v, b) => (v << 1) | b, 0)];
		return out;
	}

	/** ctx に印を描く。(x, y) から幅 width・高さ height。マスの境は整数の画素にそろえる */
	function draw(ctx, code, x, y, width, height) {
		const row = encode(code);
		if (!row) throw new Error('share mark: code');
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(x, y, width, height);
		ctx.fillStyle = '#000000';
		for (let i = 0; i < CELLS; i++) {
			if (!row[i]) continue;
			const a = x + Math.round(i * width / CELLS), b = x + Math.round((i + 1) * width / CELLS);
			ctx.fillRect(a, y, b - a, height);
		}
	}

	/* ---------- 読み取り ---------- */
	/** 1行の明るさ（0..255）から、目印の場所の一覧。暗いの境は th。戻り値は { x: 左端, u: 1マスの幅 } */
	function finders(line, th) {
		const runs = []; // [開始, 長さ, 黒か]
		let start = 0, dark = line[0] < th;
		for (let i = 1; i <= line.length; i++) {
			const d = i < line.length && line[i] < th;
			if (i < line.length && d === dark) continue;
			runs.push([start, i - start, dark]);
			start = i; dark = d;
		}
		const out = [];
		for (let i = 0; i + 4 < runs.length; i++) {
			if (!runs[i][2]) continue;
			const len = [runs[i][1], runs[i + 1][1], runs[i + 2][1], runs[i + 3][1], runs[i + 4][1]];
			const u = (len[0] + len[1] + len[2] + len[3] + len[4]) / 7;
			if (u < 1.6) continue;
			const near = (v, k) => Math.abs(v - k * u) <= Math.max(1.1, u * (k === 3 ? 0.9 : 0.55));
			if (near(len[0], 1) && near(len[1], 1) && near(len[2], 3) && near(len[3], 1) && near(len[4], 1)) out.push({ x: runs[i][0], u: u });
		}
		return out;
	}
	const at = (line, p) => {
		const i = Math.max(0, Math.min(line.length - 1, Math.floor(p))), j = Math.min(line.length - 1, i + 1), f = Math.max(0, Math.min(1, p - i));
		return line[i] * (1 - f) + line[j] * f;
	};
	/** 左右の目印から中身を読む */
	function readBetween(line, a, b) {
		const u = (b.x - a.x) / UNITS_BETWEEN;
		if (Math.abs(u - a.u) > a.u * 0.25 || Math.abs(u - b.u) > b.u * 0.25) return null;
		// 目印の黒と白の明るさから、境を決める
		const mid = (k) => at(line, a.x + (k + 0.5) * u - 0.5);
		const dark = (mid(0) + mid(3)) / 2, light = (mid(1) + mid(5)) / 2;
		if (light - dark < 60) return null;
		const th = (dark + light) / 2;
		const data = [];
		for (let i = 0; i < DATA_CELLS; i++) {
			const c = a.x + (FINDER.length + GAP + i + 0.5) * u - 0.5;
			const v = (at(line, c - u * 0.18) + at(line, c) + at(line, c + u * 0.18)) / 3;
			data.push(v < th ? 1 : 0);
		}
		return decodeBits(data);
	}
	/** RGBA の画素から読む。読めたコード、無ければ null。2行以上で同じコードが読めたものを返す */
	function readPixels(data, w, h) {
		const seen = new Map();
		const line = new Float32Array(w);
		// 下の帯に入るので、下の行から見る
		for (let y = h - 1; y >= 0; y -= 2) {
			for (let x = 0, p = y * w * 4; x < w; x++, p += 4) line[x] = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
			for (const th of [128, 100, 160]) {
				const f = finders(line, th);
				if (f.length < 2) continue;
				let code = null;
				for (let i = 0; i < f.length && !code; i++) {
					for (let j = f.length - 1; j > i && !code; j--) code = readBetween(line, f[i], f[j]);
				}
				if (!code) continue;
				const n = (seen.get(code) || 0) + 1;
				if (n >= 2) return code;
				seen.set(code, n);
				break;
			}
		}
		return null;
	}

	/** 画像のファイル（Blob）から読む。大きすぎる画は縮めて読む。読めなければ null */
	async function readFile(file) {
		const url = URL.createObjectURL(file);
		try {
			const img = new Image();
			await new Promise((ok, ng) => { img.onload = ok; img.onerror = ng; img.src = url; });
			const max = 2600, k = Math.min(1, max / img.naturalWidth);
			const c = document.createElement('canvas');
			c.width = Math.max(1, Math.round(img.naturalWidth * k));
			c.height = Math.max(1, Math.round(img.naturalHeight * k));
			const ctx = c.getContext('2d', { willReadFrequently: true });
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(0, 0, c.width, c.height);
			ctx.drawImage(img, 0, 0, c.width, c.height);
			// 縦に長い画（画面の写し）でも時間がかからないように、帯ごとに読む
			const BAND = 800;
			for (let bottom = c.height; bottom > 0; bottom -= BAND - 40) {
				const top = Math.max(0, bottom - BAND);
				const d = ctx.getImageData(0, top, c.width, bottom - top);
				const code = readPixels(d.data, c.width, bottom - top);
				if (code) return code;
				if (top === 0) break;
			}
			return null;
		} catch (e) {
			return null;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	window.UmaShareMark = Object.freeze({ version: SHARE_MARK_JS_VERSION, ALPHABET: ALPHABET, CELLS: CELLS, encode: encode, draw: draw, readPixels: readPixels, readFile: readFile });
})();
