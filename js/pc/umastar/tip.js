/* js/pc/umastar/tip.js — スキルの内容の小窓。名前（data-sk="スキルの id"）にカーソルを当てるか、キーボードで選ぶと、画面に1つだけ出す。
 * カーソルの無い機器では、名前の長押しで同じ小窓を出す（押すと選ぶ行でも、選ばずに読める）。
 * 名前の中の押せる所は、data-say="文" を付けると、内容の下に1行足して出る。
 * ボタンなどの説明は、data-tip="文" を付けると同じ小窓に出る。
 * 名前を出す所は data-sk を付けるだけでよい。見た目は css/pc/umastar.css の .u-tip だけで決まる。
 */
(function () {
	'use strict';
	const V = window.UmaPc.umastar, WAIT = 120, HOLD = 450, BOX = '#pop,.u-panel,[role=dialog]';

	/** root は画面の全部（小窓も含む）が入っている要素 */
	V.makeTip = function (T, root) {
		const el = document.createElement('div');
		el.className = 'us u-tip'; el.id = 'us-tip'; el.setAttribute('role', 'tooltip'); el.hidden = true;
		root.appendChild(el);
		let timer = 0, on = null, still = '', last = '', held = false;
		const text = (id) => (T.X.desc && T.X.desc.get(id)) || '';
		function hide() { clearTimeout(timer); timer = 0; on = null; if (!el.hidden && T.View.band) T.View.band(null); el.hidden = true; }
		function show(from, ids) {
			if (from.dataset.tip) {
				if (!from.isConnected) return;
				el.innerHTML = `<p>${V.esc(from.dataset.tip)}</p>`;
				el.hidden = false;
				place(from);
				return;
			}
			const say = from.closest('.pk') && from.closest('.pk').querySelector('.pk-d');
			if (say && ids.length === 1 && say.textContent.trim() === text(ids[0]).trim()) return;   // 同じ文がもう横に出ている
			const L = ids.filter(text);
			if (!L.length || !from.isConnected) return;
			el.innerHTML = L.map((id) => { const p = T.M.ptRow(id); return (L.length > 1 ? `<b>${V.esc(T.nameOf(id))}</b>` : '') + `<p>${V.esc(text(id).replace(/\n/g, '')).replace(/＜[^＞]*＞/g, '<span>$&</span>')}</p>${p && p.pt ? `<small>基礎 ${p.pt} Pt</small>` : ''}`; }).join('') + (from.dataset.say ? `<small class="say">${from.dataset.say}</small>` : '');
			el.hidden = false;
			place(from);
			if (T.View.band && !from.closest(BOX)) T.View.band(from);
		}
		/** 行や欄の横（読んでいる一覧を隠さない所）に置く。横に空きが無ければ、名前の下か上 */
		function place(from) {
			const n = from.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, pan = from.closest(BOX), row = (from.closest('.u-row') || from).getBoundingClientRect();
			const side = pan ? pan.getBoundingClientRect() : row, lf = side.left - w - 6, rt = side.right + 6, okL = lf >= 60, okR = rt + w <= innerWidth - 8;
			if ((okL || okR) && !from.dataset.tip) {
				const top = pan ? 8 : Math.max(8, ...[...T.root.querySelectorAll('#us-board .efc')].map((x) => x.getBoundingClientRect().bottom + 2));
				el.style.left = (okL && (pan || !okR || row.left > innerWidth / 2) ? lf : rt) + 'px';
				el.style.top = Math.max(top, Math.min(innerHeight - h - 8, n.top + n.height / 2 - h / 2)) + 'px';
				return;
			}
			el.style.left = Math.max(8, Math.min(n.left, innerWidth - w - 8)) + 'px';
			el.style.top = Math.max(8, n.bottom + 6 + h <= innerHeight - 8 ? n.bottom + 6 : n.top - 6 - h) + 'px';
		}
		const at = (e) => e.clientX + ',' + e.clientY;
		root.addEventListener('pointerover', (e) => {
			if (e.pointerType === 'touch') return;
			const m = e.target.closest('[data-sk],[data-tip]');
			// 描き直しやスクロールで、動かしていないカーソルの下に来た名前では出さない（出たり消えたりさせない）
			if (m === on || (m && at(e) === still)) return;
			hide();
			if (m) { on = m; timer = setTimeout(show, WAIT, m, [m.dataset.sk]); }
		});
		root.addEventListener('pointermove', (e) => { last = at(e); }, { passive: true, capture: true });
		const stay = () => { still = last; hide(); };
		root.addEventListener('pointerleave', hide);
		root.addEventListener('focusin', (e) => {
			hide();
			if (!e.target.matches(':focus-visible') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
			if (e.target.dataset.tip) { on = e.target; show(on, []); return; }
			const L = e.target.dataset.sk ? [e.target] : [...e.target.querySelectorAll('[data-sk]')];
			if (e.target.matches('button') && L.length) { on = e.target; show(e.target, [...new Set(L.map((x) => x.dataset.sk))]); }
		});
		root.addEventListener('focusout', hide);
		root.addEventListener('pointerdown', (e) => {
			hide();
			still = at(e); held = false;
			const m = e.pointerType === 'touch' && e.target.closest('[data-sk],[data-tip]');
			if (m) { on = m; timer = setTimeout(() => { held = true; show(m, [m.dataset.sk]); }, HOLD); }
		}, true);
		['pointerup', 'pointercancel'].forEach((k) => root.addEventListener(k, (e) => { if (e.pointerType === 'touch' && !held) hide(); }, true));
		// 長押しのあとの「押した」と、機器のメニューは止める
		root.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);
		root.addEventListener('contextmenu', (e) => { if (held || (on && timer && e.pointerType === 'touch')) e.preventDefault(); });
		['scroll', 'keydown'].forEach((k) => root.addEventListener(k, stay, true));
		new MutationObserver(() => { if (on && !on.isConnected) stay(); }).observe(root, { childList: true, subtree: true });
		return { hide: hide };
	};
})();
