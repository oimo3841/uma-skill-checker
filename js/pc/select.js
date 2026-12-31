/* js/pc/select.js — PC版の「選ぶ欄」（<select>）の、開いた一覧。使い方は js/pc/README.md。
 * <select> はそのまま使い、ブラウザ標準の一覧の代わりに、道具の色の一覧を欄の下へ出す。閉じているあいだの働き（矢印キー・頭文字）は標準のまま。
 * 選ぶと欄の値を替えて、標準と同じ input・change を出すので、画面の側は何も変えなくてよい。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;

	/** frame … 囲いの枠（.pc）。この中の <select> が、みな対象になる */
	UmaPc.selectList = function (frame) {
		let now = null, seq = 0;   // 開いている一覧 { sel, list, back, at, typed, typedAt }
		const usable = (sel) => !sel.disabled && !sel.multiple && sel.size <= 1;
		const enabled = () => now.items.filter((x) => x.getAttribute('aria-disabled') !== 'true');

		function close(focus) {
			const s = now;
			if (!s) return null;
			now = null;
			s.watch.disconnect();
			s.back.remove();
			s.list.remove();
			s.sel.removeAttribute('aria-expanded');
			if (focus && s.sel.isConnected) s.sel.focus({ preventScroll: true });
			return s;
		}
		/** 選んで閉じる。late … Tab で抜けるときは、次の欄へ移ってから知らせる */
		function choose(item, late) {
			const s = close(true);
			if (!s || !item || item.getAttribute('aria-disabled') === 'true') return;
			const i = +item.dataset.i, sel = s.sel;
			if (sel.selectedIndex === i) return;
			sel.selectedIndex = i;
			const tell = () => {
				sel.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
				sel.dispatchEvent(new Event('change', { bubbles: true }));
			};
			if (late) setTimeout(tell, 0); else tell();
		}
		/** 一覧の中だけを送って、item を見える所へ */
		function reveal(item) {
			const l = now.list, a = item.getBoundingClientRect(), b = l.getBoundingClientRect();
			if (a.top < b.top + 6) l.scrollTop -= b.top + 6 - a.top;
			else if (a.bottom > b.bottom - 6) l.scrollTop += a.bottom - b.bottom + 6;
		}
		function mark(item) {
			if (!item) return;
			now.items.forEach((x) => x.classList.toggle('at', x === item));
			now.at = item;
			now.list.setAttribute('aria-activedescendant', item.id);
			reveal(item);
		}
		function place() {
			const r = now.sel.getBoundingClientRect(), l = now.list, vw = document.documentElement.clientWidth, vh = window.innerHeight;
			l.style.minWidth = Math.ceil(r.width) + 'px';
			const h = l.scrollHeight + 4, below = vh - r.bottom - 10, above = r.top - 10;
			const up = h > below && below < 160 && above > below, max = up ? above : below;
			l.style.maxHeight = Math.max(max, 60) + 'px';
			l.style.top = (up ? r.top - 2 - Math.min(h, max) : r.bottom + 2) + 'px';
			l.style.left = Math.max(8, Math.min(r.left, vw - l.offsetWidth - 8)) + 'px';
		}
		function open(sel) {
			close(false);
			const back = document.createElement('div'), list = document.createElement('div'), id = 'u-list' + (++seq);
			back.className = 'u-list-back';
			list.className = 'u-list u-paper';
			list.tabIndex = -1;
			list.setAttribute('role', 'listbox');
			list.setAttribute('aria-label', sel.getAttribute('aria-label') || (sel.labels && sel.labels[0] ? sel.labels[0].textContent.trim() : ''));
			const items = Array.from(sel.options).map((o, i) => {
				const d = document.createElement('div');
				d.id = id + '-' + i;
				d.dataset.i = i;
				d.setAttribute('role', 'option');
				d.setAttribute('aria-selected', String(i === sel.selectedIndex));
				if (o.disabled) d.setAttribute('aria-disabled', 'true');
				d.textContent = o.textContent;
				list.appendChild(d);
				return d;
			});
			const watch = new MutationObserver(() => { if (now && (!sel.isConnected || !sel.getClientRects().length)) close(false); });
			now = { sel: sel, list: list, back: back, items: items, at: null, typed: '', typedAt: 0, watch: watch };
			sel.focus({ preventScroll: true });
			sel.setAttribute('aria-expanded', 'true');
			frame.appendChild(back);
			frame.appendChild(list);
			place();
			list.focus({ preventScroll: true });
			mark(items[sel.selectedIndex] || enabled()[0]);
			watch.observe(frame, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });

			back.addEventListener('mousedown', (e) => { e.preventDefault(); close(true); });
			back.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
			list.addEventListener('mousedown', (e) => e.preventDefault());
			list.addEventListener('mousemove', (e) => { const d = e.target.closest('[role="option"]'); if (d && now && d !== now.at) mark(d); });
			list.addEventListener('click', (e) => { const d = e.target.closest('[role="option"]'); if (d) choose(d); });
			list.addEventListener('keydown', onKey);
			list.addEventListener('blur', () => { if (now && now.list === list) close(false); });
		}
		function onKey(e) {
			if (!now) return;
			if (e.key === 'Tab') { choose(now.at, true); return; }
			e.stopPropagation();   // 枠や画面のキー（小窓を閉じる Esc など）には渡さない
			if (e.ctrlKey || e.metaKey) return;
			e.preventDefault();
			const list = enabled(), i = list.indexOf(now.at), to = (k) => mark(list[Math.max(0, Math.min(list.length - 1, k))]);
			if (e.key === 'Escape') close(true);
			else if (e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || (e.altKey && /^Arrow/.test(e.key))) choose(now.at);
			else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') to(i + 1);
			else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') to(i - 1);
			else if (e.key === 'Home' || e.key === 'PageUp') to(0);
			else if (e.key === 'End' || e.key === 'PageDown') to(list.length - 1);
			else if (e.key.length === 1) {
				const t = Date.now();
				now.typed = (t - now.typedAt > 600 ? '' : now.typed) + e.key.toLowerCase();
				now.typedAt = t;
				// 同じ字を続けて打つと、その字で始まる物を順に回る
				const same = now.typed.split('').every((c) => c === now.typed[0]), q = same ? now.typed[0] : now.typed, from = same ? i + 1 : Math.max(i, 0);
				const hit = list.slice(from).concat(list.slice(0, from)).find((x) => x.textContent.trim().toLowerCase().startsWith(q));
				if (hit) mark(hit);
			}
		}

		frame.addEventListener('mousedown', (e) => {
			const sel = e.target.closest && e.target.closest('select');
			if (!sel || e.button !== 0 || !usable(sel)) return;
			e.preventDefault();   // 標準の一覧は開かない
			open(sel);
		});
		frame.addEventListener('keydown', (e) => {
			const sel = e.target;
			if (sel.tagName !== 'SELECT' || !usable(sel) || e.ctrlKey || e.metaKey) return;
			if (!(e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || (e.altKey && /^Arrow(Up|Down)$/.test(e.key)))) return;
			e.preventDefault();
			e.stopPropagation();
			open(sel);
		});
		window.addEventListener('resize', () => close(false));
	};
})();
