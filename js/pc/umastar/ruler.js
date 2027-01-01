/* js/pc/umastar/ruler.js — コース図にカーソルを乗せている間だけ出す、区切りの距離の目盛り。
 * 画面に層を重ねるだけで、コース図の中には何も描き足さない（表の位置は動かない）。
 * 盤を描き直す前に close を呼ぶ（コース図の位置が変わる）
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar = UmaPc.umastar || {};
	const R = V.ruler = {};
	const NS = 'http://www.w3.org/2000/svg';
	// 数字の行は、重ならないときは1つ、入りきらないときは2つまで。隣とは字1つぶん（GAP）あける
	const ROW = 13, TOP = 4, BASE = 11, END = 2, GAP = 7, BEAM = 48;
	const CHART = '#us-board svg.cs[data-from]';
	let body = null, course = null, layer = null, timer = 0;

	const mk = (tag, attrs, parent, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; parent.appendChild(e); return e; };
	const uniq = (L) => [...new Set(L)].sort((p, q) => p - q);
	const charts = () => [...body.querySelectorAll(CHART)].map((s) => ({ s: s, a: +s.dataset.from, b: +s.dataset.to })).sort((p, q) => p.a - q.a);
	const phasesOf = (c) => c.phases || [Math.floor(c.distance / 6), Math.floor(c.distance * 2 / 3), Math.floor(c.distance * 5 / 6)];

	/** 上り坂の終わりと下り坂の始まりが同じ所の数字は、左右で色を分ける */
	function gradient(svg, a, b) {
		const id = 'crl-g-' + a + b;
		if (!svg.querySelector('#' + id)) {
			const g = mk('linearGradient', { id: id }, mk('defs', {}, svg));
			[[0, a], [0.5, a], [0.5, b], [1, b]].forEach(([o, c]) => mk('stop', { offset: o, class: 'crl-stop ' + c }, g));
		}
		return 'url(#' + id + ')';
	}
	/** 1行ぶんの横の場所：並び順は変えず、重ならない範囲で本当の位置にいちばん近く置く。返すのは中心の並び */
	function spread(L, W) {
		const blocks = [];
		L.forEach((it) => {
			let b = { list: [it], w: it.w, sum: it.x - it.w / 2 };
			const at = (k) => Math.max(1, Math.min(W - 1 - k.w, k.sum / k.list.length));
			while (blocks.length && at(blocks[blocks.length - 1]) + blocks[blocks.length - 1].w + GAP > at(b)) {
				const p = blocks.pop(), off = p.w + GAP;
				b = { list: p.list.concat(b.list), w: p.w + GAP + b.w, sum: p.sum + b.sum - off * b.list.length };
			}
			blocks.push(b);
		});
		const out = [];
		blocks.forEach((b) => { let x = Math.max(1, Math.min(W - 1 - b.w, b.sum / b.list.length)); b.list.forEach((it) => { out.push(x + it.w / 2); x += it.w + GAP; }); });
		return out;
	}
	/** 縦の線がまっすぐ届かない数字の数を最も少なく、次にずれを最も小さくする、上下の行の分け方を選ぶ。1行で入るなら1行 */
	function arrange(items, W) {
		const cost = (rows) => {
			let bent = 0, move = 0;
			rows.forEach((L, r) => spread(L, W).forEach((cx, i) => {
				const d = Math.abs(cx - L[i].x);
				if (d > L[i].w / 2 + 1) bent++;
				move += d * d + (r ? 1 : 0);
			}));
			return bent * 1e7 + move;
		};
		const one = spread(items, W);
		if (one.every((cx, i) => Math.abs(cx - items[i].x) < 0.5)) return [items];
		let beam = [{ rows: [[], []], c: 0 }];
		items.forEach((it) => {
			const next = [];
			beam.forEach((s) => [0, 1].forEach((r) => {
				if (r === 1 && !s.rows[0].length) return;
				const rows = [s.rows[0], s.rows[1]];
				rows[r] = rows[r].concat(it);
				next.push({ rows: rows, c: cost(rows) });
			}));
			beam = next.sort((p, q) => p.c - q.c).slice(0, BEAM);
		});
		const best = beam[0];
		return best.rows.filter((L) => L.length);
	}
	/** 区間・坂・段階の境目の距離を、コース図の下に1回ずつ書く。線の先は本当の位置 */
	function build() {
		const list = charts();
		if (!list.length) return;
		const segs = course.segments || [], slopes = course.slopes || [];
		// 形が分からないコースは、段階の境目と始まり・終わりだけ
		const values = uniq([0, course.distance].concat(phasesOf(course), segs.flatMap((s) => [s[2], s[3]]), slopes.flatMap((s) => [s[0], s[1]])));
		layer = document.createElement('div');
		layer.className = 'crl';
		body.appendChild(layer);
		const rects = list.map((c) => UmaPc.rect(c.s)), origin = UmaPc.rect(layer), left = rects[0].left, W = rects[rects.length - 1].right - left;
		/* 図と図の境の値は、2つの図のあいだに置く */
		const X = (m) => {
			const on = [];
			list.forEach((c, i) => { if (m >= c.a - 0.5 && m <= c.b + 0.5) on.push(rects[i].left + Math.max(0, Math.min(1, (m - c.a) / (c.b - c.a))) * rects[i].width); });
			return on.reduce((s, x) => s + x, 0) / on.length - left;
		};
		const svg = mk('svg', { class: 'crl-svg', width: W }, layer);
		svg.style.left = (left - origin.left) + 'px';
		svg.style.top = (rects[0].bottom - origin.top - END) + 'px';   // 図の下端の2px上から
		const back = mk('rect', { class: 'crl-back', x: 0, y: 0, width: W }, svg);
		const dirAt = (m, end) => { const s = slopes.find((k) => k[end] === m); return s ? (s[2] > 0 ? 'u' : 'd') : ''; };
		const items = values.map((m) => {
			const out = dirAt(m, 1), into = dirAt(m, 0);   // そこで終わる坂・そこから始まる坂
			const it = { m: m, x: X(m), cls: into || out };
			it.g = mk('g', { class: 'crl-num ' + it.cls, 'data-m': m }, svg);
			it.bg = mk('rect', { class: 'bg', height: ROW }, it.g);
			it.t = mk('text', { 'text-anchor': 'middle' }, it.g, String(m));
			if (out && into && out !== into) it.t.style.fill = gradient(svg, out, into);
			it.w = Math.ceil(it.t.getComputedTextLength());
			return it;
		});
		const plan = arrange(items, W);
		plan.forEach((L, row) => spread(L, W).forEach((cx, i) => {
			const it = L[i], top = TOP + row * ROW;
			it.cx = cx;
			it.row = row;
			it.g.dataset.row = row;
			it.bg.setAttribute('x', (cx - it.w / 2 - 1).toFixed(1));
			it.bg.setAttribute('y', top);
			it.bg.setAttribute('width', it.w + 2);
			it.t.setAttribute('x', cx.toFixed(1));
			it.t.setAttribute('y', top + BASE);
		}));
		const h = TOP + plan.length * ROW + END;
		svg.setAttribute('height', h);
		back.setAttribute('height', h);
		// 本当の位置から数字までの縦の線。下の行への線は、上の行の数字の下を通す（数字より先に描く）
		const first = svg.querySelector('.crl-num');
		items.forEach((it) => {
			const x = Math.max(0.5, Math.min(W - 0.5, it.x)), top = TOP + it.row * ROW;
			// まっすぐ下ろすと数字に当たらないときだけ、行の手前で横に折る（斜めの線は引かない）
			const d = Math.abs(it.x - it.cx) <= it.w / 2 + 1 ? `M${x.toFixed(1)} 0V${top + (it.row ? 1 : 0)}` : `M${x.toFixed(1)} 0V${top - 1}H${it.cx.toFixed(1)}V${top + 1}`;
			svg.insertBefore(mk('path', { class: 'crl-lead ' + it.cls, d: d, 'data-m': it.m }, svg), first);
		});
	}

	const stay = () => { clearTimeout(timer); timer = 0; };
	/** 出していたら true */
	R.close = function () {
		const was = !!layer;
		stay();
		if (layer) layer.remove();
		layer = null;
		return was;
	};
	function show() {
		stay();
		if (course && !layer) build();
	}
	const onChart = (e) => !!(e.target.closest && e.target.closest(CHART));
	const later = () => { if (layer && !timer) timer = setTimeout(R.close, 120); };
	/** 盤を描いたあとに呼ぶ。c はいま描いたコース（無ければ目盛りは出ない） */
	R.set = function (c) { course = c; };
	/** 1回だけ呼ぶ。root はこの画面の枠、el はこの画面の体 */
	R.init = function (root, el) {
		body = el;
		root.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; if (onChart(e)) show(); else later(); });
		root.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') later(); });
		// 指で押したときは出したままにし、ほかの所を押すと閉じる
		root.addEventListener('pointerdown', (e) => { if (onChart(e)) show(); else R.close(); }, true);
		body.addEventListener('scroll', (e) => { if (e.target.id === 'us-board') R.close(); }, true);
		window.addEventListener('resize', R.close);
	};
})();
