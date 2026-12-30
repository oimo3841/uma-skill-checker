/**
 * 因子・スキルの行を、OCR の字ではなく「字の形」で決める段。special.html・exam.html の processPersonImages（js/ocr-page-shared.js）が、読みがそろったあとに使う。
 * 公開するグローバルは UmaRowGlyph の1つだけ。
 *
 * OCR は、形の似た別の漢字（春→唇・香、秋→釈・転、追→遡 など）に高い信頼度で読み違える。名前の候補は決まっているので、
 * どの読みも名前そのものに当たらなかった行だけ、候補の名前を端末の日本語の太字で描き、切り出した行の画と直接見比べる。
 * はっきり1つに決まったときだけ、その行の読みを名前に置き換える（決まらなければ読みのまま渡すので、照合は今までどおりに進む）。
 *
 * 見比べ方: 字の外接の枠で高さをそろえ、1字ずつ小さなずれを許して相関を取り、字の幅で重みを付けて平均する（m）。
 * 一覧の一番上の段で字の上が切れた行は、候補の名前も同じだけ上を切って見比べる。下が切れた行・指の光がかかった行は、枠の縦横比が合わないか m が下がるので、決まらない側に倒れる。
 */
(function (global) {
	'use strict';
	const ROW_GLYPH_JS_VERSION = '2026-12-30b';
	const H = 28, HC = 14;             // 見比べる画の高さ（細かい段・粗い段）
	const FONT_PX = 40;
	const ASPECT_TOL = 0.2;            // 縦横比の違いの上限（自然対数）
	const REFINE = 12;                 // 粗い段から細かい段へ進める候補の数
	const MIN_SCORE = 0.7;             // 1位の m の下限
	const MIN_SCORE_LONE = 0.65;       // 2位を LONE_LEAD 以上離しているときの、1位の m の下限
	const LONE_LEAD = 0.12;
	const MIN_AT = 0.5;                // 1位の字ごとの点の下限
	const MIN_AT_CUT = 0.55;           // 同じ。上が切れた行（字の下の方だけだと、別の字とも点が高めに出る）
	const MIN_LEAD = 0.05;             // 字数の違う候補との m の差の下限
	const MIN_LEAD_AT = 0.12;          // 字数の同じ候補と、違う字の所だけで比べた差の平均の下限。違う字が n 個なら √n で割る（「○○の目覚め」のように共通の字が多い名前は、m の差が小さい）
	const MIN_AT_DIFF = 0.62;          // 半分以上の字が同じ候補があるとき、違う字の所の1位の点の平均の下限（一覧に無い名前の行を、1字違いの名前に寄せないため）
	const MIN_AT_DIFF_CUT = 0.65;      // 同じ。上が切れた行
	const NEAR = 0.2;                  // 1位から m がこの範囲の候補を、違う字の所で比べる
	const CUT_BELOW = 0.95;            // 一番上の段の行の高さが、行の高さの中央値のこの割合に満たなければ、上が切れた行とみなす
	const CUT_STEPS = [-0.08, -0.04, 0.04, 0.08];   // 残っている割合の測り違いの分
	const YIELD_MS = 12;

	const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
	const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
	const ctxOf = (c) => c.getContext('2d', { willReadFrequently: true });

	// 明るさ → 字の濃さ（0〜1。暗いほど1）。地の明るさは上から4分の1の所、字の明るさは下から3%の所。d は画素（幅 stride）の (x0, y0) からの w×h
	function inkOf(d, stride, x0, y0, w, h) {
		const n = w * h, g = new Uint8Array(n), hist = new Uint32Array(256);
		for (let y = 0, i = 0; y < h; y++) for (let x = 0, p = ((y0 + y) * stride + x0) * 4; x < w; x++, i++, p += 4) { g[i] = (d[p] * 77 + d[p + 1] * 151 + d[p + 2] * 28) >> 8; hist[g[i]]++; }
		const at = (q) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > q * n) return v; } return 255; };
		const lo = at(0.03), hi = at(0.75), k = 1 / Math.max(20, hi - lo), out = new Float32Array(n);
		for (let i = 0; i < n; i++) out[i] = Math.max(0, Math.min(1, (hi - g[i]) * k));
		return out;
	}

	function boxOf(ink, w, h, th) {
		let x0 = w, x1 = -1, y0 = h, y1 = -1;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x] > th) {
			if (x < x0) x0 = x;
			if (x > x1) x1 = x;
			if (y < y0) y0 = y;
			if (y > y1) y1 = y;
		}
		return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
	}

	function blur(a, W, h) {
		const t = new Float32Array(a.length), o = new Float32Array(a.length);
		for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
			const i = y * W + x;
			t[i] = (2 * a[i] + (x ? a[i - 1] : 0) + (x < W - 1 ? a[i + 1] : 0)) / 4;
		}
		for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
			const i = y * W + x;
			o[i] = (2 * t[i] + (y ? t[i - W] : 0) + (y < h - 1 ? t[i + W] : 0)) / 4;
		}
		return o;
	}

	// 長さ n の列を m に縮める（広げる）ときの、行き先ごとの元の範囲と重み
	const scales = new Map();
	function scaleOf(n, m) {
		const key = n * 10000 + m;
		let t = scales.get(key);
		if (t) return t;
		const r = n / m, rad = Math.max(1, r);
		t = [];
		for (let i = 0; i < m; i++) {
			const c = (i + 0.5) * r - 0.5, a = Math.max(0, Math.ceil(c - rad)), b = Math.min(n - 1, Math.floor(c + rad)), w = [];
			let sum = 0;
			for (let j = a; j <= b; j++) { const v = Math.max(1e-6, 1 - Math.abs(j - c) / rad); w.push(v); sum += v; }
			t.push({ a, w: w.map((v) => v / sum) });
		}
		if (scales.size > 4000) scales.clear();
		scales.set(key, t);
		return t;
	}
	// 枠 b の中の濃さの画（ink）を高さ h にそろえたもの / それを幅 W にそろえたもの。画の読み出し（getImageData）は遅い端末があるので、読み出しは1回だけにして、大きさは配列の上で変える
	function tall(ink, b, h) {
		const t = scaleOf(b.h, h), out = new Float32Array(b.w * h);
		for (let y = 0; y < h; y++) t[y].w.forEach((v, k) => { const p = (t[y].a + k) * b.w, q = y * b.w; for (let x = 0; x < b.w; x++) out[q + x] += v * ink[p + x]; });
		return { a: out, w: b.w, h };
	}
	function wide(im, W) {
		const t = scaleOf(im.w, W), out = new Float32Array(W * im.h);
		for (let x = 0; x < W; x++) { const a = t[x].a, w = t[x].w; for (let y = 0; y < im.h; y++) { const p = y * im.w + a; let v = 0; for (let k = 0; k < w.length; k++) v += w[k] * im.a[p + k]; out[y * W + x] = v; } }
		return blur(out, W, im.h);
	}

	/* 候補の名前（端末の字で描いた画）。描くのは、縦横比の合う行が来たときだけ */
	let font = '700 ' + FONT_PX + 'px sans-serif', measure = null;
	const made = new Map();
	function nameOf(name) {
		let t = made.get(name);
		if (t) return t;
		if (!measure) measure = canvasOf(8, 8).getContext('2d');
		measure.font = font;
		const chars = Array.from(name.replace(/[〇◯]/g, '○')), at = [];
		let px = 0, left = 0, right = 0, up = 0, down = 0;
		chars.forEach((ch) => {
			const m = measure.measureText(ch);
			left = Math.min(left, px - m.actualBoundingBoxLeft);
			right = Math.max(right, px + m.actualBoundingBoxRight);
			up = Math.max(up, m.actualBoundingBoxAscent);
			down = Math.max(down, m.actualBoundingBoxDescent);
			at.push([px, px + m.width]);
			px += m.width;
		});
		t = { name, chars, at, aspect: (right - left) / Math.max(1, up + down), px, img: null };
		made.set(name, t);
		return t;
	}
	// まだ描いていない名前をまとめて描き、1回で読み出す
	const LINE = FONT_PX * 2, PAD = 8, SHEET = 32;
	function drawAll(list) {
		const todo = list.filter((t) => !t.img);
		for (let s = 0; s < todo.length; s += SHEET) {
			const some = todo.slice(s, s + SHEET), w = Math.ceil(Math.max.apply(null, some.map((t) => t.px))) + PAD * 2;
			const x = ctxOf(canvasOf(w, LINE * some.length));
			x.fillStyle = '#fff';
			x.fillRect(0, 0, w, LINE * some.length);
			x.fillStyle = '#000';
			x.font = font;
			x.textBaseline = 'alphabetic';
			some.forEach((t, n) => t.chars.forEach((ch, i) => x.fillText(ch, PAD + t.at[i][0], n * LINE + Math.round(FONT_PX * 1.4))));
			const d = x.getImageData(0, 0, w, LINE * some.length).data;
			some.forEach((t, n) => {
				const tw = Math.min(w, Math.ceil(t.px) + PAD * 2), b = drawnBox(d, w, n * LINE, tw);
				if (!b) { t.img = { W: 0 }; return; }
				const ink = inkOf(d, w, b.x, n * LINE + b.y, b.w, b.h);
				t.box = b;
				t.ink = new Uint8Array(ink.length);   // 全部の名前の分を持つので、小さい形で（見比べは濃さの倍率に左右されない）
				for (let i = 0; i < ink.length; i++) t.ink[i] = Math.round(ink[i] * 255);
				t.img = imageOf(t, t.ink, b, b.x);
			});
		}
	}
	// 白い地に黒で描いた名前（画素 d の y0 から LINE 行）の、字の外接の枠
	function drawnBox(d, stride, y0, w) {
		const dark = new Uint8Array(w * LINE);
		for (let y = 0, i = 0; y < LINE; y++) for (let x = 0, p = (y0 + y) * stride * 4; x < w; x++, i++, p += 4) dark[i] = d[p] < 153 ? 1 : 0;
		return boxOf(dark, w, LINE, 0);
	}
	// 字の画 ink（枠 b。x は枠の左端の、描いた所での位置）を、見比べる大きさにする
	function imageOf(t, ink, b, x) {
		const W = Math.max(8, Math.round(b.w * H / b.h)), WC = Math.max(4, Math.round(b.w * HC / b.h));
		const seg = t.at.map(([p, q]) => [Math.max(0, Math.round((p + PAD - x) * W / b.w)), Math.min(W, Math.round((q + PAD - x) * W / b.w))]);
		let fine = null;   // 細かい段は、粗い段で残った候補だけに要る
		return { W, WC, aspect: b.w / b.h, coarse: wide(tall(ink, b, HC), WC), seg, get fine() { return fine || (fine = wide(tall(ink, b, H), W)); } };
	}
	// 描いてある名前の、上を切って keep の割合だけ残した画
	function cutImage(t, keep) {
		const b = t.box;
		if (!b) return { W: 0 };
		const top = Math.round(b.h * (1 - Math.min(1, keep))), h = b.h - top, rest = t.ink.subarray(top * b.w), c = boxOf(rest, b.w, h, 102);
		if (!c || c.h < 6) return { W: 0 };
		const own = new Uint8Array(c.w * c.h);
		for (let y = 0; y < c.h; y++) own.set(rest.subarray((c.y + y) * b.w + c.x, (c.y + y) * b.w + c.x + c.w), y * c.w);
		return imageOf(t, own, c, b.x + c.x);
	}

	function correlation(n, sa, sb, aa, bb, ab) { return (ab - sa * sb / n) / Math.sqrt(Math.max(1e-6, (aa - sa * sa / n) * (bb - sb * sb / n))); }
	function whole(a, b) {
		let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
		for (let i = 0; i < a.length; i++) { const u = a[i], v = b[i]; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; }
		return correlation(a.length, sa, sb, aa, bb, ab);
	}
	function part(a, b, W, s, e) {
		let best = -1;
		for (let dx = -3; dx <= 3; dx++) for (let dy = -2; dy <= 2; dy++) {
			const x0 = Math.max(s, -dx), x1 = Math.min(e, W - dx);
			let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
			for (let y = 2; y < H - 2; y++) {
				const p = y * W, q = (y + dy) * W + dx;
				for (let x = x0; x < x1; x++) { const u = a[p + x], v = b[q + x]; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; }
				n += Math.max(0, x1 - x0);
			}
			if (n < 8) continue;
			const c = correlation(n, sa, sb, aa, bb, ab);
			if (c > best) best = c;
		}
		return best;
	}

	/**
	 * 行の画（canvas の (x, y) からの w×h。省けば全体）と名前の一覧を見比べ、m の大きい順に返す [{ name, m, at（字ごとの点） }]。字が無ければ空。
	 * keep … 上が切れた行の、残っている高さの割合。候補の名前も同じだけ上を切って見比べる（切らずに比べると、「無三」は「無二」に、「右」は「左」に寄る）
	 */
	function rank(canvas, names, part0, keep) {
		const r = part0 || { x: 0, y: 0, w: canvas.width, h: canvas.height };
		const d = ctxOf(canvas).getImageData(r.x, r.y, r.w, r.h).data, b = boxOf(inkOf(d, r.w, 0, 0, r.w, r.h), r.w, r.h, 0.5);
		if (!b || b.h < 6) return [];
		const ink = inkOf(d, r.w, b.x, b.y, b.w, b.h);   // 濃さの基準は、字のある枠の中で取り直す
		const aspect = b.w / b.h, high = {}, cut = new Map();
		const crop = (W, h) => { const k = W * 100 + h; if (!cut.has(k)) cut.set(k, wide(high[h] || (high[h] = tall(ink, b, h)), W)); return cut.get(k); };
		const far = (a) => Math.abs(Math.log(aspect / a)), near = [];
		const some = names.map(nameOf).filter((t) => far(t.aspect / (keep || 1)) <= ASPECT_TOL + 0.05);
		drawAll(some);
		some.forEach((t) => { const g = keep ? cutImage(t, keep) : t.img; if (g.W && far(g.aspect) <= ASPECT_TOL) near.push({ t, g, c: whole(g.coarse, crop(g.WC, HC)) }); });
		near.sort((p, q) => q.c - p.c);
		const score = (t, g) => {
			const img = crop(g.W, H), at = g.seg.map(([s, e]) => (e - s < 3 ? 1 : part(g.fine, img, g.W, s, e)));
			let sum = 0, ws = 0;
			g.seg.forEach(([s, e], i) => { sum += at[i] * (e - s); ws += e - s; });
			return { name: t.name, m: sum / ws, at };
		};
		return near.slice(0, REFINE).map(({ t, g }) => [g].concat(keep ? CUT_STEPS.map((v) => cutImage(t, keep + v)).filter((v) => v.W && far(v.aspect) <= ASPECT_TOL) : []).map((v) => score(t, v)).reduce((p, q) => (q.m > p.m ? q : p))).sort((p, q) => q.m - p.m);
	}

	// 同じ形の字（丸の3種・かっこの全角と半角）は1つとみなす
	const shapeOf = (s) => s.normalize('NFKC').replace(/[〇◯]/g, '○');
	/** 書き方だけが違う同じ名前を1つにする（先にある書き方を残す） */
	function distinct(names) { const m = new Map(); names.forEach((n) => { const k = shapeOf(n); if (n && !m.has(k)) m.set(k, n); }); return Array.from(m.values()); }

	/** rank の結果から、1つに言い切れる名前（言い切れなければ null） */
	function decide(list, keep) {
		const top = list[0];
		if (!top) return null;
		const lead = list[1] ? top.m - list[1].m : 1;
		if (top.m < (lead >= LONE_LEAD ? MIN_SCORE_LONE : MIN_SCORE) || Math.min.apply(null, top.at) < (keep ? MIN_AT_CUT : MIN_AT)) return null;
		const a = Array.from(top.name);
		for (const o of list.slice(1)) {
			if (top.m - o.m > NEAR) break;
			const b = Array.from(o.name);
			if (a.length !== b.length) { if (top.m - o.m < MIN_LEAD) return null; continue; }
			let d = 0, n = 0, own = 0;
			a.forEach((ch, i) => { if (shapeOf(ch) !== shapeOf(b[i])) { d += top.at[i] - o.at[i]; n++; own += top.at[i]; } });
			if (n && (d / n < MIN_LEAD_AT / Math.sqrt(n) || (n <= a.length / 2 && own / n < (keep ? MIN_AT_DIFF_CUT : MIN_AT_DIFF)))) return null;
		}
		return top.name;
	}

	/* 名前の一覧: 因子の画面の灰色の札に出る名前の全部（めろっぷの並び・レース因子とその他因子）。知らない名前の行を似た名前に寄せないよう、読まない名前も入れておく。どちらかを読めなければ、この段は使わない */
	let listPromise = null;
	function loadNames() {
		if (!listPromise) {
			const get = (path) => fetch(path, { cache: 'no-cache' }).then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); });
			listPromise = Promise.all([get('data/melop-sheet-rows.json'), get('data/race-factors.json')])
				.then(([a, b]) => a.rows.filter((r) => r && !r.slot && r.name).map((r) => r.name).concat(b.entries.map((e) => e.name)))
				.then(distinct)
				.catch((err) => { console.warn('名前の一覧を読み込めませんでした（字の形での見比べをしません）', err); listPromise = null; return null; });
		}
		return listPromise;
	}

	// 名前を描く支度。端末が初めて使う字は描くのに時間がかかるので、文字の読み取りを待つ間に少しずつ済ませておく（間に合わなくても settle の結果は同じ）
	let ready = null;
	function prepare() {
		if (!ready) ready = loadNames().then(async (names) => {
			if (!names) { ready = null; return; }
			for (let i = 0; i < names.length; i += 8) { drawAll(names.slice(i, i + 8).map(nameOf)); await new Promise((ok) => setTimeout(ok, 0)); }
		}).catch((err) => { console.warn('名前を描く支度に失敗しました', err); });
		return ready;
	}

	// 読み n が、own でない名前をそっくり含むか、1字違いか
	function hitsOther(n, own, known) {
		for (const k of known) {
			if (k === own || k.length < 3) continue;
			if (n.indexOf(k) !== -1 || (Math.abs(n.length - k.length) <= 1 && levenshtein(n, k) <= 1)) return true;
		}
		return false;
	}

	// 一覧の一番上の段で字の上が切れた行なら、残っている高さの割合（切れていなければ 0）
	function keepOf(rows, i) {
		const r = rows[i], hs = rows.map((q) => q.h).sort((a, b) => a - b), mid = hs[hs.length >> 1];
		return rows.length < 5 || r.h >= mid * CUT_BELOW || rows.some((q) => q.y + q.h <= r.y) ? 0 : r.h / mid;
	}

	/**
	 * 1人分の読みの行 lines（attachStarsToLines の戻り値を画像・前処理の順に並べたもの）のうち、どの読みも名前そのものに当たらない行と、読みが2つの名前に割れた行を決める。
	 * images … [{ key（画像の番号）, canvas（行を積んだ画）, placements, rows（切り出した行）, rowStars, topCut（一番上の段の上が切れているか） }]
	 * 決まった行は、その行の読みを名前1つに置き換える（★はそのまま。読みが1つも無い行は足す）。行の並びは変えない。
	 * 戻り値 { lines, picked: [{ rowKey, name, m, was }], checked, ms }
	 */
	async function settle(lines, images) {
		const t0 = now(), names = await loadNames(), picked = [];
		if (!names) return { lines, picked, checked: 0, ms: 0 };
		const known = new Set(names.map((n) => normalizeText(n)));
		const byRow = new Map();
		lines.forEach((l) => { if (l.rowKey) { if (!byRow.has(l.rowKey)) byRow.set(l.rowKey, []); byRow.get(l.rowKey).push(l); } });
		// 読みだけで★まで取れている名前。同じ名前を崩れた画からも決めたとき、そちらの★で数を変えない
		const starred = new Set(lines.filter((l) => l.stars > 0).map((l) => normalizeText(l.text)).filter((n) => known.has(n)));
		// 名前 → その名前そのものに当たった行（切れた行の名前が、ほかの行でも読めているかを見る）
		const seenAt = new Map();
		lines.forEach((l) => { const n = normalizeText(l.text); if (l.rowKey && known.has(n)) { if (!seenAt.has(n)) seenAt.set(n, new Set()); seenAt.get(n).add(l.rowKey); } });
		const swap = new Map(), add = [];
		let checked = 0, last = now();
		for (const im of images) { let sheet = null; for (const p of im.placements) {
			const key = im.key + ':' + p.rowIndex, reads = byRow.get(key) || [];
			const norms = reads.map((l) => normalizeText(l.text)), exact = new Set(norms.filter((n) => known.has(n)));
			// 名前そのものに当たった読みがあれば決まっている。ただし、もう片方の読みが別の名前にも当たるとき（「非根幹距離○」の片方が「華根幹距離○」）は、画で確かめて1つにする
			const own = exact.size === 1 ? Array.from(exact)[0] : null;
			// 上が切れた行は、名前そのものに当たっても、その名前がほかの行に無ければ画で確かめる（「無三」が「無二」と読める）
			const keep = im.topCut ? keepOf(im.rows, p.rowIndex) : 0, alone = keep && exact.size && !(own && seenAt.get(own).size > 1);
			if (exact.size && !alone && !(own && norms.some((n) => n !== own && hitsOther(n, own, known)))) continue;
			checked++;
			const r = im.rows[p.rowIndex], h = p.y1 - p.y0, w = Math.min(im.canvas.width - 30, Math.round(r.w * h / r.h));
			// 画は GPU の上にあることがあり、行ごとに読み出すと1行に 0.1秒を超える。読み出しやすい写しを1枚につき1回だけ作る
			if (!sheet) { sheet = canvasOf(im.canvas.width, im.canvas.height); ctxOf(sheet).drawImage(im.canvas, 0, 0); }
			const list = rank(sheet, names, { x: 30, y: p.y0, w, h }, keep), name = decide(list, keep);
			if (name && (!own || keep || normalizeText(name) === own)) {
				const star = im.rowStars[p.rowIndex] || null;
				const named = (l) => Object.assign({}, l, { text: name, conf: 99, byGlyph: true });
				// 照合でこの名前に当たっていた読みは、名前だけを替えて数も残す（★は行の多数決で決まるので、数が減ると★が変わる）
				const norm = normalizeText(name), limit = allowedDistance(norm.length);
				let made = reads.filter((l, i) => (l.conf == null || l.conf >= 55) && levenshtein(norms[i], norm) <= limit).map(named);
				if (!made.length) {
					made = [named(reads[0] || { y0: p.y0, y1: p.y1, stars: star ? star.stars : null, starsReliable: star ? star.reliable !== false : false, rowKey: key })];
					if (starred.has(norm)) { made[0].stars = null; made[0].starsReliable = false; }
				}
				if (reads.length) swap.set(key, made); else add.push(...made);
				picked.push({ rowKey: key, name, m: list[0].m, was: reads.map((l) => l.text) });
			}
			if (now() - last > YIELD_MS) { await new Promise((ok) => setTimeout(ok, 0)); last = now(); }
		} }
		if (!picked.length) return { lines, picked, checked, ms: now() - t0 };
		const done = new Set(), out = [];
		lines.forEach((l) => {
			if (!swap.has(l.rowKey)) { out.push(l); return; }
			if (!done.has(l.rowKey)) { done.add(l.rowKey); out.push(...swap.get(l.rowKey)); }
		});
		return { lines: out.concat(add), picked, checked, ms: now() - t0 };
	}

	global.UmaRowGlyph = Object.freeze({
		VERSION: ROW_GLYPH_JS_VERSION,
		settle, prepare, rank, decide, distinct, loadNames,
		setFont(f) { font = f || '700 ' + FONT_PX + 'px sans-serif'; measure = null; ready = null; made.clear(); }   // 検査用（端末の字の違いを試す）
	});
})(typeof window !== 'undefined' ? window : globalThis);
