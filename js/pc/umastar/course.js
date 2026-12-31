/* js/pc/umastar/course.js — コースの絵（区間・坂・段階の帯）。データは js/pc/umastar/race-courses.json だけ。
 * 高低は 0〜heightSteps の段の番号、坂は上り（1）か下り（-1）だけを持つ。勾配の数は持たない
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar = UmaPc.umastar || {};
	const C = V.course = { list: [], steps: 6 };
	C.load = function () {
		return fetch(UmaPc.url('js/pc/umastar/race-courses.json')).then((r) => { if (!r.ok) throw new Error('コースのデータ ' + r.status); return r.json(); })
			.then((d) => { C.list = d.entries || []; C.steps = d.heightSteps || 6; }).catch((e) => console.warn('[UmaPc] ' + e.message));
	};
	C.of = function (race) {
		if (!race || !race.venue || !race.distance || !race.surface) return null;
		const L = C.list.filter((c) => c.venue === race.venue && c.surface === race.surface && c.distance === race.distance);
		const hit = L.find((c) => race.course && c.course === race.course) || L[0] || null;
		// 名前では見分けられない2つの形があるコースは、違う形を見せないよう、形が無いものとして扱う
		return hit && L.filter((c) => c.course === hit.course).length > 1 ? { venue: hit.venue, surface: hit.surface, distance: hit.distance, course: hit.course, phases: hit.phases, segments: null, slopes: null, heights: null } : hit;
	};
	const elev = (c, x) => { const h = c.heights; if (x <= h[0][0]) return h[0][1]; for (let i = 1; i < h.length; i++) if (x <= h[i][0]) { const [a, u] = h[i - 1], [b, v] = h[i]; return u + (v - u) * (x - a) / (b - a); } return h[h.length - 1][1]; };
	/** 向正面＝次が第3コーナーの直線 */
	const isBack = (c, s) => { const n = c.segments[c.segments.indexOf(s) + 1]; return s[0] === 's' && !!n && n[0] === 'c' && n[1] === 3; };
	const LOCK = { corner: ['c', V.MARK.corner, 'コーナー'], third_corner: ['c3', '3', '第3コーナー'], final_corner: ['fc', V.MARK.corner, '最終コーナー'], straight: ['s', '直', '直線'], back_straight: ['bs', '向', '向正面'], final_straight: ['fs', '直', '最終直線'], uphill: ['u', '上', '上り坂'], downhill: ['d', '下', '下り坂'] };
	C.locOf = (tag) => (tag.g.coursePos || []).map((k) => LOCK[k]).filter(Boolean);
	/** コースにその場所があるか。データが無いときは「ある」と見る */
	C.has = function (c, k) {
		if (!c || !c.segments) return true;
		if (k === 'c' || k === 's') return c.segments.some((s) => s[0] === k);
		if (k === 'u' || k === 'd') return !c.slopes || c.slopes.some((s) => (k === 'u' ? s[2] > 0 : s[2] < 0));
		if (k === 'c3') return c.segments.some((s) => s[0] === 'c' && s[1] === 3);
		if (k === 'bs') return c.segments.some((s) => isBack(c, s));
		return true;
	};
	C.catHas = (c, cat) => (cat === 'コーナー' ? C.has(c, 'c') : cat === '直線' ? C.has(c, 's') : cat === '坂' ? !c || !c.slopes || c.slopes.length > 0 : true);
	const f1 = (n) => n.toFixed(1);

	/** 区間 [a,b]（m）を幅 W に描く。i は段（0 序盤・1 中盤・2 終盤） */
	C.slice = function (c, a, b, W, i) {
		W = Math.max(20, Math.floor(W));
		const H = 47, x = (m) => (m - a) / (b - a) * W;
		let o = `<svg data-chart class="cs" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
		if (c) {
			const d = c.distance, bd = [0].concat(c.phases || [Math.floor(d / 6), Math.floor(d * 2 / 3), Math.floor(d * 5 / 6)], d);
			for (let k = 0; k < 4; k++) {
				const p = Math.max(a, bd[k]), q = Math.min(b, bd[k + 1]);
				if (q - p <= b * 0.004) continue;
				const l = x(p), w = x(q) - l;
				o += `<rect class="cs-ph ph${k}" x="${f1(l)}" y="0" width="${f1(w)}" height="9"/>`;
				if (k === 3 && w >= 32) o += `<text class="cs-pht b-p3" x="${f1(l + w / 2)}" y="7.5" text-anchor="middle">最終盤</text>`;
			}
		}
		o += '<g transform="translate(0,5)">';
		if (!c || !c.segments) {
			o += `<rect class="cs-unk" x="0" y="22" width="${W}" height="18"/><line class="cs-unkl" x1="0" y1="12" x2="${W}" y2="12"/>`;
			if (i === 1) o += `<text class="cs-unkt" x="${W / 2}" y="35" text-anchor="middle">${c ? 'コース構成のデータなし' : 'レース指定でコースの形が出ます'}</text>`;
			return o + '</g></svg>';
		}
		if (c.heights && c.slopes) {
			const pts = [...new Set([a, b, ...c.slopes.flatMap((s) => [s[0], s[1]]).filter((m) => m > a && m < b)])].sort((p, q) => p - q), Y = (m) => 19 - elev(c, m) / C.steps * 15;
			o += `<path class="cs-gnd" d="M0 21 ${pts.map((m) => `L${f1(x(m))} ${f1(Y(m))}`).join(' ')} L${W} 21Z"/>`;
			for (let k = 0; k < pts.length - 1; k++) {
				const p = pts[k], q = pts[k + 1], mid = (p + q) / 2, sl = c.slopes.find((s) => s[0] <= mid && mid < s[1]), t = sl ? (sl[2] > 0 ? 'u' : 'd') : 'f';
				o += `<line class="cs-l ${t}" data-k="${t}" x1="${f1(x(p))}" y1="${f1(Y(p))}" x2="${f1(x(q))}" y2="${f1(Y(q))}"/>`;
			}
		}
		const cs = c.segments.filter((s) => s[0] === 'c'), ss = c.segments.filter((s) => s[0] === 's'), fc = cs[cs.length - 1], fs = ss[ss.length - 1];
		c.segments.filter((s) => s[3] > a && s[2] < b).forEach((s) => {
			const [t, n, p, q] = s, l = x(Math.max(p, a)), r = x(Math.min(q, b)), w = r - l;
			if (w <= 0) return;
			const odd = t === 'c' ? (n % 2 ? ' odd' : ' even') : '';
			const key = t === 'c' ? 'c' + (n === 3 ? ' c3' : '') + (s === fc ? ' fc' : '') : t === 's' ? 's' + (isBack(c, s) ? ' bs' : '') + (s === fs ? ' fs' : '') : 'n';
			o += `<rect class="cs-s ${t}${s === fc ? ' fc' : s === fs ? ' fs' : ''}${odd}" data-k="${key}" x="${f1(l)}" y="22" width="${f1(Math.max(0, w - 1))}" height="18"/>`;
			if (t === 'c') o += `<path class="cs-arc" d="M${f1(l + 1)} 25 Q${f1((l + r) / 2)} 20 ${f1(r - 2)} 25"/>`;
			const names = t === 'c' ? (s === fc ? ['最終コーナー', '最終', n > 0 ? `${n}角` : '角'] : [n > 0 ? `コーナー${n}` : 'コーナー', n > 0 ? `${n}角` : '角']) : t === 's' ? (s === fs ? ['最終直線', '最終'] : isBack(c, s) ? ['向正面', '向'] : ['直線', '直']) : ['助走', ''];
			const lab = names.find((v) => v && v.length * 10.3 + 5.8 <= w);
			if (lab) o += `<text data-g="${t}" data-nm="${names.indexOf(lab)}" data-alt="${names[1]}" class="cs-t b-${t === 'c' ? (n % 2 ? 'c13' : 'c24') : 's'}" x="${f1((l + r) / 2)}" y="35" text-anchor="middle">${lab}</text>`;
		});
		return o + '</g></svg>';
	};
	/** 1つでも短い名前になったら、同じ種類（コーナー・直線）は全部短くする。コース全体の帯は、段階の帯とは別にそろえる */
	C.even = function (box, q) {
		['c', 's'].forEach((g) => { const L = [...box.querySelectorAll(`${q || ''} svg.cs text[data-g="${g}"]`)]; if (L.some((t) => +t.dataset.nm > 0)) L.forEach((t) => { if (t.dataset.nm === '0') t.textContent = t.dataset.alt; }); });
	};
	/** 場所の印。コースの帯の塗りと同じ形・同じ色（コーナー＝曲がった帯・直線＝まっすぐな帯・坂＝上りと下り・常時＝端から端まで） */
	C.sign = function (cat) {
		const g = { 'コーナー': '<path class="g-c" d="M1.8 13.2A11.4 11.4 0 0 1 13.2 1.8"/>', '直線': '<path class="g-s" d="M1 7.5H19"/>', '坂': '<path class="g-u" d="M1 12.5L8.6 3"/><path class="g-d" d="M11.4 3L19 12.5"/>', '常時': '<path class="g-a" d="M1.5 3.5V11.5M18.5 3.5V11.5M2 7.5H18"/>' }[cat];
		return g ? `<svg class="gsign" viewBox="0 0 20 15" aria-hidden="true">${g}</svg>` : '';
	};
	/** コース全体を小さく描き、当てはまる区間を塗る */
	C.mini = function (c, cat, W) {
		W = Math.floor(W);
		let o = `<svg data-chart class="ms" width="${W}" height="10" aria-hidden="true"><rect class="ms-bg" x="0" y="2" width="${W}" height="6"/>`;
		if (cat === '常時') return o + `<rect class="ms-on" x="0" y="2" width="${W}" height="6"/></svg>`;
		if (!c || !c.segments) return o + '</svg>';
		const x = (m) => m / c.distance * W;
		if (cat === '坂') (c.slopes || []).forEach(([a, b, g]) => { o += `<rect class="${g > 0 ? 'ms-u' : 'ms-d'}" x="${f1(x(a))}" y="${g > 0 ? 0 : 4}" width="${f1(x(b - a))}" height="6"/>`; });
		else if (cat !== 'その他') c.segments.filter((s) => s[0] === (cat === 'コーナー' ? 'c' : 's')).forEach((s) => { o += `<rect class="ms-on ${s[0] === 'c' ? (s[1] % 2 ? 'odd' : 'even') : ''}" x="${f1(x(s[2]))}" y="2" width="${f1(Math.max(1, x(s[3] - s[2]) - 1))}" height="6"/>`; });
		return o + '</svg>';
	};
})();
