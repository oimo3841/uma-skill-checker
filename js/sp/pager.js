/* js/sp/pager.js — スマホの横めくり。ページを横に並べ、1枚ずつ止める。
 * 画面の左右の端 20px から始まったなぞりではめくらない（iPhone の「端から戻る」に渡す）。端のボタンも押すのは効く。
 * 何枚めくっても「戻る」の履歴には入れない。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;

	/** place に作る。onChange(いまのページ 0〜, ページの数) は、めくったときと set のあとに呼ぶ */
	UmaPc.makePager = function (place, onChange) {
		const wrap = document.createElement('div');
		wrap.className = 'sp-pager';
		wrap.innerHTML = '<div class="sp-pages" tabindex="0"></div><i class="sp-edge l"></i><i class="sp-edge r"></i>';
		place.appendChild(wrap);
		const el = wrap.firstElementChild, seen = {};   // seen: 一覧の名前 → 見ていたページの先頭の data-id
		let list = '', at = 0, width = 0;
		const count = () => el.children.length;
		const tell = () => { if (onChange) onChange(at, count()); };
		function jump(i) { at = Math.max(0, Math.min(count() - 1, i)); width = el.clientWidth; el.scrollLeft = at * width; }
		function keep() { const p = el.children[at], f = p && p.querySelector('[data-id]'); seen[list] = f ? f.dataset.id : ''; }

		el.addEventListener('scroll', () => {
			if (!width || el.clientWidth !== width) return;   // 幅が変わった直後のずれ。下の ResizeObserver が直す
			const i = Math.round(el.scrollLeft / width);
			if (i === at || Math.abs(el.scrollLeft - i * width) > 2) return;
			at = i;
			keep();
			tell();
		}, { passive: true });
		new ResizeObserver(() => { if (el.clientWidth && el.clientWidth !== width) jump(at); }).observe(el);
		// 端の帯は、なぞりを受けない。押したときだけ、下にある部品へ渡す
		wrap.addEventListener('click', (e) => {
			const s = e.target.closest('.sp-edge');
			if (!s) return;
			e.stopPropagation();
			s.style.pointerEvents = 'none';
			const t = wrap.getRootNode().elementFromPoint(e.clientX, e.clientY);
			s.style.pointerEvents = '';
			if (t && wrap.contains(t)) t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY, detail: e.detail }));
		});

		const pager = {
			el: el,
			/** ページを入れ直す。pages は HTML の配列。name は一覧の名前（①と②で別々に、見ていた所を覚える）。
			 *  前に見ていたページの先頭の data-id があるページに戻る。無くなっていれば、近いページ */
			set: function (pages, name) {
				const same = list === (name || '');
				list = name || '';
				el.innerHTML = pages.map((h) => '<div class="sp-page">' + h + '</div>').join('');
				const id = seen[list], f = id && el.querySelector('[data-id="' + CSS.escape(id) + '"]');
				jump(f ? pager.pageOf(f) : same ? at : 0);
				if (!id) keep();
				tell();
			},
			index: function () { return at; },
			count: count,
			/** その要素が載っているページ */
			pageOf: function (node) { return Array.prototype.indexOf.call(el.children, node.closest('.sp-page')); },
			go: function (i) {
				const n = Math.max(0, Math.min(count() - 1, i));
				el.scrollTo({ left: n * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
			},
			step: function (d) { pager.go(Math.round(el.scrollLeft / (el.clientWidth || 1)) + d); }
		};
		return pager;
	};
})();
