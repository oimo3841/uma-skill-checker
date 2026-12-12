/* js/effect-mode.js — 取り込む前の「エフェクトを消す」（T251。調べと推奨の案は T248）
 *
 * スマホの縦の録画に写る指の光や輪を、前後の画と比べて減らす。呼ぶのは special.html・exam.html（親A・親B）と js/skill-result.js（本育成結果）で、
 * 今の自動の置き換え（js/video-frames.js の effectVote）がかかる経路（出どころが正確で、PC で撮った画でない）のあとにだけかける。
 *  1. 選んだ画ごとに、前後 1.2秒のコマを 1/30秒ごとに読み、上下の全部の位置で合わせて、横の帯ごとの確かめを通ったものを最大15枚選ぶ
 *     （この段で持つのは、選んだ画の小さい灰色の画と、いま読んでいるコマ1枚だけ。iPhone でメモリを抱えないため）
 *  2. 選んだコマだけを読み直し、画素ごとの中央値とはっきり違う所（基準 12。そこから 5 までつながる所）を中央値で置き換え、縁を 2px なじませる
 *  3. 変えた画素だけを透明な画（PNG）にして画（File）ごとに持つ。**元の画は変えない**ので、継ぎ目と OCR は今までと同じ。
 *     結合画像を組み立てたあとに paint() が、同じ場所へ変えた画素だけを描く
 *  触らない所: 本文の帯の上下 12px・左端・右端のつまみの列。自分と同じ画素のコマが多い所。端で半分しか直せない光（丸ごと残す）
 */
(function (global) {
	'use strict';
	const EFFECT_MODE_JS_VERSION = '2026-12-12a';
	// 普通の住所でもボタンを出す（βテストとして公開。2026-12-12 のおいもさんの決定）。false にすると ?effectmode=1 のページだけになる
	const PUBLIC = true;
	// ?effectmode=1 を付けて開いたページか（取り込みにかかった秒数を画面に出す。実機の確かめで使う）
	const trial = () => !!global.location && /[?&]effectmode=1(?=&|$)/.test(global.location.search);
	const offered = () => PUBLIC || trial();

	const OPT = Object.freeze({
		step: 1 / 30, span: 1.2, minDt: 0.045,   // 比べるコマ: 刻み・前後の秒数・自分とみなす近さ
		costMax: 6, maxShift: 0.85,              // 合わせ: 差の上限・ずれの上限（本文の帯の高さに対する比）
		candMax: 15, bin: 16, perBin: 2, minGap: 0.06,
		thr: 12, low: 5,                         // 「はっきり違う」の基準と、そこから広げる基準
		sliceMs: 40
	});

	const overlays = new WeakMap();   // 画（File）→ { blob, y, w, h }（変えた画素だけの透明な画）

	/* ── 画素の小道具（T248 の試しと同じ計算） ─────────────────────────── */
	function median(a, m) {
		for (let i = 1; i < m; i++) { const v = a[i]; let j = i - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; }
		return m & 1 ? a[m >> 1] : (a[(m >> 1) - 1] + a[m >> 1]) >> 1;
	}
	function grayHalf(data, W, cH) {
		const hw = W >> 1, hh = cH >> 1, g = new Float32Array(hw * hh);
		for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const p = ((y * 2) * W + x * 2) * 4; g[y * hw + x] = (data[p] + data[p + 1] + data[p + 2]) / 3; }
		return { g, hw, hh };
	}
	function quarter(gh) {
		const hw = gh.hw >> 1, hh = gh.hh >> 1, g = new Float32Array(hw * hh);
		for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const p = (y * 2) * gh.hw + x * 2; g[y * hw + x] = (gh.g[p] + gh.g[p + 1] + gh.g[p + gh.hw] + gh.g[p + gh.hw + 1]) / 4; }
		return { g, hw, hh };
	}
	// 相手の行 y-dh が自分の行 y に当たるときの差
	function costAt(me, cd, dh, xa, xb) {
		const { hw, hh } = me;
		let s = 0, n = 0;
		const y0 = Math.max(0, dh), y1 = Math.min(hh, hh + dh);
		if (y1 - y0 < hh * 0.25) return Infinity;
		for (let y = y0; y < y1; y += 2) { const ro = y * hw, rc = (y - dh) * hw; for (let x = xa; x < xb; x += 2) { s += Math.abs(me.g[ro + x] - cd.g[rc + x]); n++; } }
		return s / n;
	}
	// 横の帯ごとの確かめ。1行ずれた合わせは、どの帯でも字が違う。光はいくつかの帯だけ違う
	function stripOk(me, cd, d, xa, xb) {
		const dh = Math.round(d / 2), hw = me.hw, hh = me.hh;
		const y0 = Math.max(0, dh), y1 = Math.min(hh, hh + dh), SH = 48;
		const shares = [];
		for (let s0 = y0; s0 + 24 <= y1; s0 += SH) {
			let bad = 0, n = 0;
			for (let y = s0; y + 8 <= Math.min(s0 + SH, y1); y += 8) for (let x0 = xa; x0 + 8 <= xb; x0 += 8) {
				let s = 0;
				for (let yy = y; yy < y + 8; yy++) for (let x = x0; x < x0 + 8; x++) s += Math.abs(me.g[yy * hw + x] - cd.g[(yy - dh) * hw + x]);
				if (s / 64 > 18) bad++;
				n++;
			}
			if (n) shares.push(bad / n);
		}
		if (!shares.length) return false;
		const so = shares.slice().sort((a, b) => a - b);
		return so[so.length >> 1] <= 0.02 && shares.filter((v) => v > 0.06).length / shares.length <= 0.4;
	}
	// 広く合わせる: 1/4 の画で全部のずれを見て、良い3か所を 1/2 の画で詰める。戻り値 { d（全画素の行）, cost } か null
	function alignWide(me, meQ, cd, cdQ, xa, xb, maxD) {
		const R = Math.round(maxD / 4), qa = xa >> 1, qb = xb >> 1;
		const cs = [];
		for (let dq = -R; dq <= R; dq++) { const c = costAt(meQ, cdQ, dq, qa, qb); if (isFinite(c)) cs.push([dq, c]); }
		cs.sort((a, b) => a[1] - b[1]);
		const tops = [];
		for (const c of cs) { if (tops.length >= 3) break; if (tops.every((t) => Math.abs(t - c[0]) > 4)) tops.push(c[0]); }
		const res = [];
		for (const t of tops) {
			let best = Infinity, bd = null;
			for (let dh = t * 2 - 3; dh <= t * 2 + 3; dh++) { const c = costAt(me, cd, dh, xa, xb); if (c < best) { best = c; bd = dh; } }
			if (bd != null) res.push({ d: bd * 2, cost: best });
		}
		res.sort((a, b) => a.cost - b.cost);
		return res[0] || null;
	}
	// 全画素での ±1 行の合わせ直し。me は RGBA、cd は RGB の帯
	function refineShift(me, cd, W, cH, d, xa, xb) {
		let best = Infinity, bd = d;
		for (const dd of [d - 1, d, d + 1]) {
			let s = 0, n = 0;
			for (let y = Math.max(0, dd); y < Math.min(cH, cH + dd); y += 3) {
				const ro = y * W * 4, rc = (y - dd) * W * 3;
				for (let x = xa; x < xb; x += 3) { const p = ro + x * 4, q = rc + x * 3; s += Math.abs(me[p] + me[p + 1] + me[p + 2] - cd[q] - cd[q + 1] - cd[q + 2]) / 3; n++; }
			}
			if (n && s / n < best) { best = s / n; bd = dd; }
		}
		return bd;
	}
	function boxMean(src, W, H, r) {
		const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
		for (let y = 0; y < H; y++) { let s = 0; const ro = y * W; for (let x = 0; x <= r && x < W; x++) s += src[ro + x]; for (let x = 0; x < W; x++) { tmp[ro + x] = s / (2 * r + 1); if (x + r + 1 < W) s += src[ro + x + r + 1]; if (x - r >= 0) s -= src[ro + x - r]; } }
		for (let x = 0; x < W; x++) { let s = 0; for (let y = 0; y <= r && y < H; y++) s += tmp[y * W + x]; for (let y = 0; y < H; y++) { out[y * W + x] = s / (2 * r + 1); if (y + r + 1 < H) s += tmp[(y + r + 1) * W + x]; if (y - r >= 0) s -= tmp[(y - r) * W + x]; } }
		return out;
	}
	// 画素ごとの中央値（M）・直してよい所（valid）・自分と同じ画素のコマの割合（sup）・覆うコマが3枚以上ある所（has）
	async function medianImage(me, cands, W, cH, breathe) {
		const n = cands.length;
		const M = new Uint8ClampedArray(me), valid = new Uint8Array(W * cH), agree = new Float32Array(W * cH), has = new Uint8Array(W * cH), sup = new Float32Array(W * cH);
		const vals = new Uint8Array(32), ks = new Int32Array(32);
		for (let y = 0; y < cH; y++) {
			let nk = 0;
			for (let k = 0; k < n; k++) { const yy = y - cands[k].df; if (yy >= 0 && yy < cH) ks[nk++] = k; }
			if (nk < 3) continue;
			await breathe();
			for (let x = 0; x < W; x++) {
				const p = (y * W + x) * 4;
				let ag = 1;
				for (let c = 0; c < 3; c++) {
					for (let j = 0; j < nk; j++) { const cd = cands[ks[j]]; vals[j] = cd.data[((y - cd.df) * W + x) * 3 + c]; }
					const md = median(vals, nk);
					M[p + c] = md;
					let a = 0;
					for (let j = 0; j < nk; j++) if (Math.abs(vals[j] - md) <= 20) a++;
					if (a / nk < ag) ag = a / nk;
				}
				agree[y * W + x] = ag;
				has[y * W + x] = 1;
				let same = 0;
				for (let j = 0; j < nk; j++) { const cd = cands[ks[j]], q = ((y - cd.df) * W + x) * 3; if (Math.abs(cd.data[q] - me[p]) <= 8 && Math.abs(cd.data[q + 1] - me[p + 1]) <= 8 && Math.abs(cd.data[q + 2] - me[p + 2]) <= 8) same++; }
				sup[y * W + x] = same / nk;
			}
		}
		const am = boxMean(agree, W, cH, 4);
		for (let i = 0; i < W * cH; i++) valid[i] = has[i] && am[i] >= 0.6 ? 1 : 0;
		return { M, valid, sup, has };
	}
	// 中央値のまわり 3×3 に収まらない分（1画素の合わせ損ねは差に数えない）
	function envelopeDiff(me, M, W, cH) {
		const N = W * cH, D = new Float32Array(N);
		const lo = new Uint8Array(N), hi = new Uint8Array(N), tl = new Uint8Array(N), th = new Uint8Array(N);
		for (let c = 0; c < 3; c++) {
			for (let y = 0; y < cH; y++) for (let x = 0; x < W; x++) {
				const i = y * W + x;
				let a = 255, b = 0;
				for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) { const v = M[(y * W + xx) * 4 + c]; if (v < a) a = v; if (v > b) b = v; }
				tl[i] = a; th[i] = b;
			}
			for (let y = 0; y < cH; y++) for (let x = 0; x < W; x++) {
				const i = y * W + x;
				let a = tl[i], b = th[i];
				if (y > 0) { if (tl[i - W] < a) a = tl[i - W]; if (th[i - W] > b) b = th[i - W]; }
				if (y < cH - 1) { if (tl[i + W] < a) a = tl[i + W]; if (th[i + W] > b) b = th[i + W]; }
				lo[i] = a; hi[i] = b;
			}
			for (let i = 0; i < N; i++) { const v = me[i * 4 + c]; const d = v > hi[i] ? v - hi[i] : v < lo[i] ? lo[i] - v : 0; if (d > D[i]) D[i] = d; }
		}
		return D;
	}
	// 「はっきり違う」所（Db > thr）から「少し違う」所（Db > low）へつないで広げ、3px 太らせた形
	function softMask(Db, valid, W, cH, sup, has) {
		const N = W * cH, hi = OPT.thr, lo = OPT.low;
		const xa = Math.round(W * 0.025), xb = Math.round(W * 0.945), ya = 12, yb = cH - 12;
		const inside = (i) => { const x = i % W, y = (i / W) | 0; return x >= xa && x < xb && y >= ya && y < yb && valid[i]; };
		const seen = new Uint8Array(N), m = new Uint8Array(N);
		for (let i = 0; i < N; i++) {
			if (seen[i] || Db[i] <= hi || !inside(i)) continue;
			const st = [i], comp = [];
			seen[i] = 1;
			let seeds = 0, sp = 0, cut = 0;
			while (st.length) {
				const j = st.pop(), x = j % W, y = (j / W) | 0;
				comp.push(j);
				if ((y >= 4 && !has[j - 4 * W]) || (y < cH - 4 && !has[j + 4 * W])) cut++;
				if (Db[j] > hi) { seeds++; sp += sup[j]; }
				for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) {
					if (xx < 0 || yy < 0 || xx >= W || yy >= cH) continue;
					const k = yy * W + xx;
					if (!seen[k] && Db[k] > lo && inside(k)) { seen[k] = 1; st.push(k); }
				}
			}
			// 小さすぎる塊は直さない。端で半分しか直せない塊は丸ごと残す。自分と同じ画素のコマが多い塊は触らない（無かった色が移るのを防ぐ）
			if (seeds >= 20 && cut < 12 && !(sp / seeds > 0.25)) for (const j of comp) m[j] = 1;
		}
		const f = new Float32Array(N);
		for (let i = 0; i < N; i++) f[i] = m[i];
		const b = boxMean(f, W, cH, 3), out = new Uint8Array(N);
		for (let i = 0; i < N; i++) out[i] = b[i] > 1e-4 ? 1 : 0;
		return out;
	}
	// 形の所を中央値へ寄せる（縁は 2px のなじませ）。戻り値は「変わった画素だけが不透明な」RGBA と、その画素の数
	function blendChanged(me, M, valid, mask, W, cH) {
		const N = W * cH, f = new Float32Array(N);
		for (let i = 0; i < N; i++) f[i] = mask[i];
		const a = boxMean(f, W, cH, 2);
		const xa = Math.round(W * 0.025), xb = Math.round(W * 0.945);
		const out = new Uint8ClampedArray(N * 4), px3 = new Uint8ClampedArray(3);
		let px = 0;
		for (let i = 0; i < N; i++) {
			if (a[i] <= 0.001 || !valid[i]) continue;
			const x = i % W;
			if (x < xa || x >= xb) continue;
			const w = mask[i] ? Math.max(a[i], 0.85) : a[i], p = i * 4;
			for (let c = 0; c < 3; c++) px3[c] = me[p + c] + (M[p + c] - me[p + c]) * w;
			if (px3[0] === me[p] && px3[1] === me[p + 1] && px3[2] === me[p + 2]) continue;
			out[p] = px3[0]; out[p + 1] = px3[1]; out[p + 2] = px3[2]; out[p + 3] = 255;
			px++;
		}
		return { out, px };
	}

	/* ── 本体 ───────────────────────────────────────────── */
	const abortError = () => Object.assign(new Error('取り消し'), { name: 'AbortError' });
	function makeBreather(signal) {
		let last = performance.now();
		return async () => {
			if (signal && signal.aborted) throw abortError();
			if (performance.now() - last < OPT.sliceMs) return;
			await new Promise((res) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); res(); }; ch.port2.postMessage(0); });
			last = performance.now();
		};
	}
	// 開発ログ（ページの devGeometry。無いページでは何もしない）
	const log = (line) => { if (typeof devGeometry !== 'undefined' && devGeometry) devGeometry.push(line); };

	async function run(src, sel, signal, onProgress) {
		const W = src.width, H = src.height, { headerEnd: hE, contentH: cH } = sel.header;
		const stat = { picks: 0, frames: 0, px: 0, cands: 0, reads: 0, maxHeld: 0, ms: 0, readMs: [0, 0], ok: true };
		const started = performance.now(), breathe = makeBreather(signal);
		const report = (r) => { if (onProgress) onProgress(Math.max(0, Math.min(1, r))); };
		const aborted = () => { if (signal && signal.aborted) throw abortError(); };
		// 選んだ画（人の境目の画は2人で同じものを使うので、1回だけ）
		const items = [], seen = new Set();
		for (const p of sel.persons) (p.files || []).forEach((file, i) => {
			const t = p.times && p.times[i];
			if (seen.has(file) || !(t >= 0)) return;
			seen.add(file);
			const k0 = Math.max(0, Math.ceil((t - OPT.span) / OPT.step)), k1 = Math.floor(Math.min(src.duration - 0.05, t + OPT.span) / OPT.step);
			items.push({ file, t, k0, k1, gray: null, q: null, fit: [], cands: [] });
		});
		items.sort((a, b) => a.t - b.t);
		stat.picks = items.length;
		if (!items.length) return stat;
		const draw = document.createElement('canvas'); draw.width = W; draw.height = H;
		const dx = draw.getContext('2d', { willReadFrequently: true });
		const band = document.createElement('canvas'); band.width = W; band.height = cH;
		const bx = band.getContext('2d', { willReadFrequently: true });
		const layer = document.createElement('canvas'); layer.width = W; layer.height = cH;
		const lx = layer.getContext('2d');
		// pass は段（0 = 合わせる・1 = 直す）。読むのにかかった時間は開発ログに出す
		const readFrame = async (k, pass) => {
			aborted();
			const t0 = performance.now();
			await src.drawAt(k * OPT.step, dx, W, H, signal);
			const data = dx.getImageData(0, hE, W, cH).data;
			stat.reads++;
			stat.readMs[pass] += performance.now() - t0;
			return data;
		};
		// 選んだ画の本文の帯（RGBA）。幅が違う画は触らない
		const bandOf = async (file) => {
			const bmp = await createImageBitmap(file);
			try {
				if (bmp.width !== W) return null;
				bx.clearRect(0, 0, W, cH);
				bx.drawImage(bmp, 0, hE, W, cH, 0, 0, W, cH);
				return bx.getImageData(0, 0, W, cH).data;
			} finally { bmp.close(); }
		};
		const hw = W >> 1, xa = Math.floor(hw * 0.22), xb = Math.floor(hw * 0.85);
		try {
			// 1. 合わせる: コマを時刻の順に1回ずつ読み、その時刻を見る画の全部と比べる
			const first = Math.min(...items.map((it) => it.k0)), last = Math.max(...items.map((it) => it.k1));
			for (let k = first; k <= last; k++) {
				const t = k * OPT.step;
				const active = items.filter((it) => k >= it.k0 && k <= it.k1 && Math.abs(t - it.t) >= OPT.minDt);
				for (const it of items) if (k > it.k1) it.gray = it.q = null;
				if (!active.length) continue;
				for (const it of active) if (!it.gray) {
					const me = await bandOf(it.file);
					if (!me) continue;
					it.gray = grayHalf(me, W, cH); it.q = quarter(it.gray);
				}
				const gh = grayHalf(await readFrame(k, 0), W, cH), q = quarter(gh);
				for (const it of active) {
					if (!it.gray) continue;
					await breathe();
					const al = alignWide(it.gray, it.q, gh, q, xa, xb, cH * OPT.maxShift);
					if (al && al.cost <= OPT.costMax && stripOk(it.gray, gh, al.d, xa, xb)) it.fit.push({ k, d: al.d, cost: al.cost });
				}
				report(0.5 * (k - first + 1) / (last - first + 1));
			}
			for (const it of items) {
				it.gray = it.q = null;
				it.fit.sort((a, b) => a.cost - b.cost);
				const bins = new Map(), times = [];
				for (const c of it.fit) {
					if (it.cands.length >= OPT.candMax) break;
					const b = Math.round(c.d / OPT.bin), t = c.k * OPT.step;
					if ((bins.get(b) || 0) >= OPT.perBin || !times.every((x) => Math.abs(x - t) >= OPT.minGap)) continue;
					bins.set(b, (bins.get(b) || 0) + 1);
					times.push(t);
					it.cands.push(c);
				}
				stat.cands += it.cands.length;
				it.fit = null;
			}
			// 2. 直す: 画ごとに、使うコマだけを持つ（前の画と同じコマは持ち越し、ほかは捨てて読み直す）
			const held = new Map();   // k → RGB の帯
			for (let i = 0; i < items.length; i++) {
				const it = items[i];
				report(0.5 + 0.5 * i / items.length);
				if (it.cands.length < 3) continue;
				const need = new Set(it.cands.map((c) => c.k));
				for (const k of Array.from(held.keys())) if (!need.has(k)) held.delete(k);
				for (const k of Array.from(need).sort((a, b) => a - b)) {
					if (held.has(k)) continue;
					await breathe();
					const rgba = await readFrame(k, 1), rgb = new Uint8Array(W * cH * 3);
					for (let p = 0, q = 0; p < rgba.length; p += 4, q += 3) { rgb[q] = rgba[p]; rgb[q + 1] = rgba[p + 1]; rgb[q + 2] = rgba[p + 2]; }
					held.set(k, rgb);
				}
				stat.maxHeld = Math.max(stat.maxHeld, held.size);
				const me = await bandOf(it.file);
				if (!me) continue;
				const cands = [];
				for (const c of it.cands) {
					await breathe();
					const data = held.get(c.k);
					cands.push({ data, df: refineShift(me, data, W, cH, c.d, xa * 2, xb * 2) });
				}
				const { M, valid, sup, has } = await medianImage(me, cands, W, cH, breathe);
				await breathe();
				const D = envelopeDiff(me, M, W, cH);
				await breathe();
				const Db = boxMean(D, W, cH, 2);
				await breathe();
				const mask = softMask(Db, valid, W, cH, sup, has);
				await breathe();
				const x = blendChanged(me, M, valid, mask, W, cH);
				if (!x.px) continue;
				lx.putImageData(new ImageData(x.out, W, cH), 0, 0);
				const blob = await new Promise((res) => layer.toBlob(res, 'image/png'));
				if (!blob) throw new Error('直した画を作れなかった');
				aborted();
				overlays.set(it.file, { blob, y: hE, w: W, h: cH });
				stat.frames++;
				stat.px += x.px;
			}
			report(1);
		} finally { draw.width = draw.height = band.width = band.height = layer.width = layer.height = 0; }
		stat.ms = Math.round(performance.now() - started);
		stat.readMs = stat.readMs.map(Math.round);
		log('[動画] エフェクトを消す: ' + stat.ms + 'ms（うちコマを読む 合わせ ' + stat.readMs[0] + 'ms・直し ' + stat.readMs[1] + 'ms）・画 ' + stat.picks + '・読んだコマ ' + stat.reads + '（同時に持つのは最大 ' + stat.maxHeld + '）・比べたコマ ' + stat.cands + '・直した画 ' + stat.frames + '（' + stat.px + '画素）');
		return stat;
	}

	/**
	 * selectFrames の結果（sel）の画を調べ、直せる画素を画（File）ごとに覚える。元の画は変えない。
	 * o: { signal, onProgress(0〜1) }。取り消しは AbortError。ほかの失敗は取り込みを止めず { ok: false } を返す（結合画像は直さないままになる）
	 */
	async function remove(src, sel, o) {
		try { return await run(src, sel, o && o.signal, o && o.onProgress); }
		catch (e) {
			if ((e && e.name === 'AbortError') || (o && o.signal && o.signal.aborted)) throw abortError();
			console.warn('[エフェクトを消す]', e);
			log('[動画] エフェクトを消す: 失敗（直さずに続ける）: ' + (e && e.message));
			return { ok: false, error: String((e && e.message) || e) };
		}
	}
	/**
	 * 組み立てた画（canvas）に、覚えた画素を同じ場所へ描く。files は組み立てに使った画の並び。置き場所は canvas._sourcePlacements
	 * （1枚だけの画は places で渡す）。覚えが無ければ何もしない
	 */
	async function paint(canvas, files, places) {
		const pl = places || (canvas && canvas._sourcePlacements);
		if (!canvas || !files || !pl || !files.some((f) => overlays.has(f))) return canvas;
		const ctx = canvas.getContext('2d'), cache = new Map();
		for (const p of pl) {
			const ov = overlays.get(files[p.fileIndex]);
			if (!ov || ov.w !== canvas.width) continue;
			const y0 = Math.max(p.srcY0, ov.y), y1 = Math.min(p.srcY1, ov.y + ov.h);
			if (y1 <= y0) continue;
			let bmp = cache.get(ov);
			if (!bmp) { bmp = await createImageBitmap(ov.blob); cache.set(ov, bmp); }
			ctx.drawImage(bmp, 0, y0 - ov.y, ov.w, y1 - y0, 0, p.outY0 + (y0 - p.srcY0), ov.w, y1 - y0);
		}
		cache.forEach((b) => b.close());
		return canvas;
	}

	/* ── 「エフェクトを消す」の切り替え ───────────────────────────────
	 * 親A・親B・本育成結果で1つの状態を共有し、ページを開き直すと解除する（保存しない）。「カーソルを消す」とはどちらか1つ。
	 * 呼ぶ側は、取り込みの画面の行（？の左・「カーソルを消す」の左）に html()、行のすぐ下に noteHtml() を置く。見えるのは動画のときだけ。
	 * この部品は js/pc-capture.js の後に読む（「カーソルを消す」を押したときの処理が先に動くように） */
	let effectOn = false;
	const SVG = (on) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (on ? '2.6' : '2.4') + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/>' + (on ? '<path d="m8 12 3 3 5-6"/>' : '') + '</svg>';
	const attr = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const CSS = [
		// 見た目は「カーソルを消す」（js/pc-capture.js）と同じ
		'.effect-mode-btn{position:relative;display:none;align-items:center;gap:5px;height:30px;padding:0 8px;flex:none;border:1px solid var(--uma-border-strong);border-radius:var(--uma-r-tool);background:var(--uma-surface);color:var(--uma-text-heading);font:inherit;font-size:12px;font-weight:700;line-height:1;white-space:nowrap;cursor:pointer}',
		'.effect-mode-btn::after{content:"";position:absolute;left:0;right:0;top:-7px;bottom:-7px}',
		'.effect-mode-btn[aria-pressed="true"]{background:var(--uma-surface-inverse);color:var(--uma-text-inverse);border-color:var(--uma-surface-inverse)}',
		'.effect-mode-btn svg{width:13px;height:13px;flex:none}',
		'.effect-mode-note{display:none;margin:-2px 0 8px;font-size:11px;line-height:1.5;color:var(--uma-text-muted);text-align:right}',
		'body[data-upload-mode="video"] .effect-mode-btn{display:inline-flex}',
		'body[data-upload-mode="video"] .effect-mode-note{display:block}',
		'@media (max-width:429px){.effect-mode-btn{padding:0 6px;font-size:11px;gap:3px}.effect-mode-btn svg{width:12px;height:12px}}',
		// ?effectmode=1 のページだけの、取り込みにかかった秒数（押すと消える）
		'.effect-time{position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top, 0px) + 8px);z-index:10000;padding:10px 12px;border:1px solid var(--uma-border-strong);border-radius:var(--uma-r-tool);background:var(--uma-surface-inverse);color:var(--uma-text-inverse);font-size:13px;font-weight:700;line-height:1.5;text-align:center;cursor:pointer}'
	].join('\n');
	function injectStyle() {
		if (document.getElementById('effect-mode-style')) return;
		const s = document.createElement('style');
		s.id = 'effect-mode-style';
		s.textContent = CSS;
		document.head.appendChild(s);
	}
	// 画面にある全部のボタンと注意書きを今の状態にする（注意書きは選んでいる間だけ作る）
	function sync() {
		document.querySelectorAll('.effect-mode-btn').forEach((b) => {
			b.setAttribute('aria-pressed', String(effectOn));
			b.querySelector('svg').outerHTML = SVG(effectOn);
			const row = b.parentElement;
			const note = Array.from(row.parentElement.children).find((el) => el.classList.contains('effect-mode-note'));
			if (effectOn && !note) {
				const p = document.createElement('p');
				p.className = 'effect-mode-note';
				p.textContent = b.getAttribute('data-note');
				row.after(p);
			} else if (!effectOn && note) note.remove();
		});
	}
	function set(on) { effectOn = !!on; sync(); }
	/** ?effectmode=1 のページで、取り込みにかかった秒数の文を画面の上に出す（text が無ければ消す） */
	function showTime(text) {
		const old = document.querySelector('.effect-time');
		if (old) old.remove();
		if (!text || !trial()) return;
		injectStyle();
		const el = document.createElement('div');
		el.className = 'effect-time';
		el.setAttribute('role', 'status');
		el.textContent = text;
		el.addEventListener('click', () => el.remove());
		document.body.appendChild(el);
	}
	if (typeof document !== 'undefined' && document.addEventListener) {
		document.addEventListener('click', (e) => {
			if (!e.target.closest) return;
			const cursor = global.UmaPcCapture && global.UmaPcCapture.cursorMode;
			if (e.target.closest('.effect-mode-btn')) {
				if (!effectOn && cursor) cursor.set(false);
				set(!effectOn);
			} else if (e.target.closest('.cursor-mode-btn') && cursor && cursor.on()) set(false);
		});
	}

	global.UmaEffectMode = {
		VERSION: EFFECT_MODE_JS_VERSION, OPT, trial, offered,
		on: () => effectOn,
		set,
		html: (label, note) => {
			if (!offered()) return '';
			injectStyle();
			return '<button type="button" class="effect-mode-btn" aria-pressed="' + effectOn + '" data-note="' + attr(note) + '">' + SVG(effectOn) + '<span>' + attr(label) + '</span></button>';
		},
		noteHtml: (note) => offered() && effectOn ? '<p class="effect-mode-note">' + attr(note) + '</p>' : '',
		remove, paint, showTime,
		has: (file) => overlays.has(file)
	};
})(typeof window !== 'undefined' ? window : globalThis);
