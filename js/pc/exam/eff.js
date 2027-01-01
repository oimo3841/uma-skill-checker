/* js/pc/exam/eff.js — 「効率を指定」の区切りのバーを、PC版の①の枠の中だけ2段に置き直す。
 * 部品と動き（つまむ・キー・区間の入切・↺）は今の画面のものをそのまま使い、場所と線だけを決める。見た目は exam.html の CSS。
 * exam.html の layoutEffPanel・placeEffTips・つまみの移動が、ここの active() を見て呼ぶ。
 */
(function () {
	'use strict';
	const BOX = 62;      // 効率の箱の幅（CSS と同じ値にする）
	const GAP = 8;       // 箱どうし・箱と虹の蹄鉄の間（線を通す）
	const ICON = 20;     // 虹の蹄鉄
	const SEG_MIN = 32;  // 区間の最小の幅（種数の字が入る）
	const MID = 23;      // 箱の縦の中央（帯の下端から）
	const LANE = 3;      // 回り道の横線の段の間隔

	function active(panel) {
		return document.documentElement.getAttribute('data-ui') === 'pc' && panel.hasAttribute('slot');
	}

	/* 区間の縁（px）。幅は種数の比。狭い区間は SEG_MIN まで広げる。idx は境目の段の番号3つ */
	function edges(idx, W) {
		const d = effData;
		const cum = [0, d.cum[idx[0]], d.cum[idx[1]], d.cum[idx[2]], d.total];
		const n = [0, 1, 2, 3].map(k => cum[k + 1] - cum[k]);
		const min = Math.min(SEG_MIN, W / 4);
		let lo = 0, hi = W;
		for (let t = 0; t < 60; t++) {
			const m = (lo + hi) / 2;
			if (n.reduce((a, c) => a + Math.max(min, c * m), 0) > W) hi = m; else lo = m;
		}
		const e = [0];
		n.forEach(c => e.push(e[e.length - 1] + Math.max(min, c * lo)));
		e[4] = W;
		return e;
	}

	/* 箱の左端。境目の少し左に置き、近いときは順番を保って左へ詰め、左端で足りないときは右へ送る */
	function boxLefts(bx, W) {
		const left = [0, 0, 0];
		let next = W - ICON;
		for (let k = 2; k >= 0; k--) {
			left[k] = Math.min(bx[k], next) - GAP - BOX;
			next = left[k];
		}
		for (let k = 0; k < 3; k++) left[k] = Math.max(left[k], k ? left[k - 1] + BOX + GAP : 0);
		return left;
	}

	/* 箱の右端から境目までの線。右隣に当たらなければ、右へ出て上がるだけ。当たるときは箱の上の段を通す。
	 * 段は、右へ向かう線は左の箱ほど上、左へ向かう線は右の箱ほど上にすると、線どうしが交わらない */
	function linePath(k, bx, left, W) {
		const right = left[k] + BOX;
		const next = k < 2 ? left[k + 1] : W - ICON;
		if (bx >= right + 3 && bx <= next - 3) return 'M' + right + ' ' + MID + 'H' + bx + 'V0';
		const rx = right + GAP / 2;
		const y = LANE * (1 + (bx >= rx ? k : 2 - k));
		return 'M' + right + ' ' + MID + 'H' + rx + 'V' + y + 'H' + bx + 'V0';
	}

	function layout(panel) {
		const bar = panel.querySelector('.eff-bar');
		const W = bar.clientWidth;
		if (!(W > 0)) return;
		const idx = effBoundIdx(), e = edges(idx, W), b = effBounds, d = effData;
		const bounds2 = [d.min].concat(b, [d.max]);
		panel.querySelectorAll('.eff-seg').forEach(seg => {
			const k = Number(seg.getAttribute('data-tier'));
			seg.style.left = e[k] + 'px';
			seg.style.width = (e[k + 1] - e[k]) + 'px';
			seg.setAttribute('data-on', effTiers[k] ? 'true' : 'false');
			const num = seg.querySelector('.eff-seg-n');
			num.textContent = String(effTierCount(k));
			num.hidden = false;
		});
		panel.querySelectorAll('.eff-num').forEach(n => { n.hidden = true; });
		panel.querySelectorAll('.eff-mark').forEach(mk => {
			const i = Number(mk.getAttribute('data-idx'));
			mk.style.left = e[i + 1] + 'px';
			mk.classList.toggle('is-active', effDragIdx === i);
		});
		panel.querySelectorAll('.eff-hit').forEach(h => {
			const k = Number(h.getAttribute('data-tier'));
			h.style.left = e[k] + 'px';
			h.style.width = (e[k + 1] - e[k]) + 'px';
			h.setAttribute('aria-pressed', effTiers[k] ? 'true' : 'false');
			h.setAttribute('aria-label', EFF_TIER_LABELS[k] + '（' + effFormat(bounds2[k]) + '〜' + effFormat(bounds2[k + 1]) + '、' + effTierCount(k) + '種）を対象にする');
		});
		const bx = [e[1], e[2], e[3]];
		const left = boxLefts(bx, W);
		const svg = panel.querySelector('.eff-ptrs');
		svg.setAttribute('width', String(W));
		svg.setAttribute('height', '34');
		panel.querySelectorAll('.eff-shoe').forEach(shoe => {
			const k = Number(shoe.getAttribute('data-tier'));
			shoe.setAttribute('data-off', effTiers[k] ? 'false' : 'true');
			if (k > 2) { shoe.style.left = (W - ICON) + 'px'; return; }
			let v = shoe.querySelector('.eff-box-v');
			if (!v) { v = document.createElement('span'); v.className = 'eff-box-v'; shoe.appendChild(v); }
			v.textContent = effFormat2(b[k], true);
			shoe.style.left = left[k] + 'px';
			const rep = effRepresentative(b[k]);
			shoe.setAttribute('aria-label', EFF_TIER_LABELS[k] + 'の境界 ' + effFormat(b[k]));
			shoe.setAttribute('aria-valuemin', effFormat(d.min));
			shoe.setAttribute('aria-valuemax', effFormat(d.max));
			shoe.setAttribute('aria-valuenow', effFormat(b[k]));
			shoe.setAttribute('aria-valuetext', effFormat(b[k]) + (rep ? ' ' + rep.name : ''));
			shoe.classList.toggle('is-drag', effDragIdx === k);
			const path = panel.querySelector('.eff-ptr[data-idx="' + k + '"]');
			path.setAttribute('d', linePath(k, bx[k], left, W));
			path.classList.toggle('is-drag', effDragIdx === k);
		});
		panel.classList.toggle('is-dragging', effDragIdx !== null);
		panel.querySelector('.eff-val[data-val="min"]').textContent = effFormat2(d.min, false);
		panel.querySelector('.eff-val[data-val="max"]').textContent = effFormat2(d.max, true);
		tips(panel);
	}

	/* 吹き出しを境目の上に出す。横は枠の内側に寄せ、重なるときは上の段へ */
	function tips(panel) {
		const bar = panel.querySelector('.eff-bar');
		const W = bar.clientWidth;
		const e = edges(effBoundIdx(), W);
		const lo = -bar.offsetLeft, hi = lo + panel.clientWidth;
		const placed = [];
		for (let i = 0; i < 3; i++) {
			const tip = panel.querySelector('.eff-tip[data-idx="' + i + '"]');
			const rep = effTipVisible(i) ? effRepresentative(effBounds[i]) : null;
			if (!rep) { tip.hidden = true; continue; }
			const v = effBounds[i];
			tip.querySelector('img').src = EFF_TIER_ICON_SRCS[effTierOf(v, effBounds)];
			tip.querySelector('.eff-tip-name').textContent = rep.name;
			tip.querySelector('[data-k="eff"]').textContent = effFormat(v);
			tip.querySelector('[data-k="score"]').textContent = String(rep.score);
			tip.querySelector('[data-k="sp"]').textContent = String(rep.sp);
			tip.hidden = false;
			tip.style.maxWidth = (hi - lo) + 'px';
			const w = tip.offsetWidth;
			const left = Math.min(Math.max(e[i + 1] - w / 2, lo), hi - w);
			let level = 0;
			while (placed.some(p => p.level === level && left < p.r + 4 && p.l < left + w + 4)) level++;
			placed.push({ l: left, r: left + w, level: level });
			tip.style.left = left + 'px';
			tip.style.bottom = 'calc(100% + ' + (6 + level * EFF_TIP_LEVEL_PX) + 'px)';
		}
	}

	/* 箱をつまんで動かすとき：境目の今の位置と、そこから dx（画面の px）動いた先に最も近い段 */
	function pos(panel, i) {
		return edges(effBoundIdx(), panel.querySelector('.eff-bar').clientWidth)[i + 1];
	}
	function stepAt(panel, i, from, dx) {
		const W = panel.querySelector('.eff-bar').clientWidth;
		const target = from + dx / ((window.UmaPc && window.UmaPc.z) || 1);
		const idx = effBoundIdx();
		const lo = i ? idx[i - 1] + 1 : 0, hi = i < 2 ? idx[i + 1] - 1 : effData.steps.length - 2;
		let best = idx[i], far = Infinity;
		for (let k = lo; k <= hi; k++) {
			const q = idx.slice();
			q[i] = k;
			const d = Math.abs(edges(q, W)[i + 1] - target);
			if (d < far) { far = d; best = k; }
		}
		return best;
	}

	window.UmaEffCompact = { active: active, layout: layout, tips: tips, pos: pos, stepAt: stepAt };
})();
