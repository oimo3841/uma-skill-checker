/* js/share-qr.js — 共有コードの QRコードを作る（結合画像の帯。js/share-code.js が使う）。外部の部品は使わない。
 * 英数字モード・型番3（29×29マス）・誤り訂正 M だけ。入る字は 0-9 A-Z 空白 $%*+-./: で 61字まで。
 * 中身は「開くと Deck の取り込みに進む住所」（<サイト>/C/<コード>。大文字にすると英数字モードに入る）。読む側は端末のカメラ。
 */
(function () {
	'use strict';
	const SHARE_QR_JS_VERSION = '2026-12-30a';
	const AL = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
	const N = 29, DATA = 44, ECC = 26;
	const EXP = [], LOG = [];
	for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
	const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
	function rs(data, n) {
		let gen = [1];
		for (let i = 0; i < n; i++) {
			const next = new Array(gen.length + 1).fill(0);
			gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
			gen = next;
		}
		const rem = new Array(n).fill(0);
		for (const d of data) {
			const f = d ^ rem.shift(); rem.push(0);
			for (let i = 0; i < n; i++) rem[i] ^= mul(gen[i + 1], f);
		}
		return rem;
	}
	function codewords(text) {
		const bits = [];
		const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
		put(2, 4); put(text.length, 9);
		for (let i = 0; i < text.length; i += 2) {
			const a = AL.indexOf(text[i]), b = i + 1 < text.length ? AL.indexOf(text[i + 1]) : -2;
			if (a < 0 || b === -1) throw new Error('char');
			if (b >= 0) put(a * 45 + b, 11); else put(a, 6);
		}
		if (bits.length > DATA * 8) throw new Error('long');
		for (let i = 0; i < 4 && bits.length < DATA * 8; i++) bits.push(0);
		while (bits.length % 8) bits.push(0);
		const out = [];
		for (let i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8).join(''), 2));
		for (let p = 0xec; out.length < DATA; p ^= 0xec ^ 0x11) out.push(p);
		return out.concat(rs(out, ECC));
	}
	function make(text) {
		const m = Array.from({ length: N }, () => new Array(N).fill(0));
		const fn = Array.from({ length: N }, () => new Array(N).fill(false));
		const set = (x, y, v) => { m[y][x] = v ? 1 : 0; fn[y][x] = true; };
		for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
		[[3, 3], [N - 4, 3], [3, N - 4]].forEach(([cx, cy]) => {
			for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
				const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
				if (x >= 0 && x < N && y >= 0 && y < N) set(x, y, d !== 2 && d !== 4);
			}
		});
		for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(22 + dx, 22 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
		const format = (mask) => {
			const data = mask; // M = 00
			let r = data;
			for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
			const b = ((data << 10) | r) ^ 0x5412, bit = (i) => (b >>> i) & 1;
			for (let i = 0; i <= 5; i++) set(8, i, bit(i));
			set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
			for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
			for (let i = 0; i < 8; i++) set(N - 1 - i, 8, bit(i));
			for (let i = 8; i < 15; i++) set(8, N - 15 + i, bit(i));
			set(8, N - 8, 1);
		};
		format(0);
		const cw = codewords(text);
		let i = 0;
		for (let right = N - 1; right >= 1; right -= 2) {
			if (right === 6) right = 5;
			for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) {
				const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - v : v;
				if (!fn[y][x] && i < cw.length * 8) { m[y][x] = (cw[i >>> 3] >>> (7 - (i & 7))) & 1; i++; }
			}
		}
		const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
			(x, y) => (x * y) % 2 + (x * y) % 3, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2];
		const flip = (k) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!fn[y][x] && MASKS[k](x, y) === 0) m[y][x] ^= 1; };
		const penalty = () => {
			let p = 0, dark = 0;
			for (let pass = 0; pass < 2; pass++) for (let a = 0; a < N; a++) {
				const line = Array.from({ length: N }, (_, b) => (pass ? m[b][a] : m[a][b]));
				let run = 1;
				for (let b = 1; b <= N; b++) { if (b < N && line[b] === line[b - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } }
				const s = line.join('');
				for (let b = 0; b + 11 <= N; b++) { const w = s.substr(b, 11); if (w === '10111010000' || w === '00001011101') p += 40; }
			}
			for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { dark += m[y][x]; if (x < N - 1 && y < N - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3; }
			return p + Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10;
		};
		let best = 0, score = Infinity;
		for (let k = 0; k < 8; k++) { flip(k); format(k); const s = penalty(); if (s < score) { score = s; best = k; } flip(k); }
		flip(best); format(best);
		return m;
	}
	/** 周りの白4マスを含めた一辺のマス数 */
	const SIDE = N + 8;
	/** 周りの白つきで (x, y) に一辺 SIDE*cell で描く。作れない中身なら例外 */
	function draw(ctx, text, x, y, cell) {
		const m = make(text);
		ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, SIDE * cell, SIDE * cell);
		ctx.fillStyle = '#000000';
		m.forEach((row, j) => row.forEach((v, i) => { if (v) ctx.fillRect(x + (i + 4) * cell, y + (j + 4) * cell, cell, cell); }));
	}
	window.UmaShareQr = Object.freeze({ version: SHARE_QR_JS_VERSION, SIDE: SIDE, make: make, draw: draw, rs: rs });
})();
