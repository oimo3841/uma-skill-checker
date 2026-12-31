/* js/pc/umastar/dial.js — 使えるPt を、数のある場所で回して選ぶ所。千の位と百の位の2列で、上が大きい数。
 * ホイール・引く・前後の数を押す・矢印キー・数字キーで変える。上の帯にはすぐ出し、保存は閉じるときに1回だけにする
 * （core.setUsablePt は呼ぶたびに「元に戻す」に積むので、回すたびに呼ぶと1回で戻せなくなる）。
 * 見た目は css/pc/umastar.css の .us-dial だけで決まる。
 */
(function () {
	'use strict';
	const V = window.UmaPc.umastar;
	const ROW = 26;        // 1行の高さ（css の .us-dial と同じ値）
	const START = 10000;   // 未設定で開いたときに出す数。動かすまでは設定しない
	const UNITS = [1000, 100], NAMES = ['千の位', '百の位'];
	const half = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248));

	/** root は画面の全部が入っている要素。save(値) は、変わったときだけ、閉じるときに1回呼ぶ（消すときは null） */
	V.makeDial = function (T, root, save) {
		const el = document.createElement('div');
		el.className = 'us us-dial';
		el.id = 'us-dial';
		el.hidden = true;
		el.setAttribute('role', 'group');
		el.setAttribute('aria-label', '使えるPt');
		root.appendChild(el);
		const $ = (q) => el.querySelector(q), button = () => T.$('.big .use'), setKey = () => T.bridge.sets.getCurrent().templateId || '';
		let v = null, shown = START, col = 0, key = '', before = null, late = 0, closedAt = -1e9;

		/** n から、その列で k つ動いた先（無ければ null）。百の列は、100 の倍数でない数からは隣の倍数へ */
		function move(n, c, k) {
			if (!k) return n;
			const to = c === 0 ? n + k * 1000 : ((k > 0 ? Math.floor(n / 100) : Math.ceil(n / 100)) + k) * 100;
			return to < 0 ? null : to;
		}
		const text = (n, c) => (n === null ? '' : c === 0 ? String(Math.floor(n / 1000)) : String(n % 1000).padStart(3, '0'));

		function draw(from) {
			$('.w').innerHTML = UNITS.map((u, c) => `<div class="c c${c}" data-c="${c}" tabindex="0" role="spinbutton" aria-label="${NAMES[c]}" aria-valuemin="0" aria-valuenow="${shown}" aria-valuetext="${v === null ? '未設定' : V.fmt(v)}"><div class="s">${
				[3, 2, 1, 0, -1, -2, -3].map((k) => `<span data-k="${k}"${k ? '' : ` class="on${v === null ? ' no' : ''}"`}>${text(move(shown, c, k), c)}</span>`).join('')}</div></div>`).join('<i>,</i>');
			$('.d').disabled = v === null;
			if (from !== undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches) UNITS.forEach((u, c) => {
				const d = Math.sign(Math.floor(shown / u) - Math.floor(from / u));
				if (d) $(`.c${c} .s`).animate([{ transform: `translateY(${-d * ROW}px)` }, { transform: 'none' }], { duration: 110, easing: 'ease-out' });
			});
			if (!$('input')) $(`.c${col}`).focus({ preventScroll: true });
		}
		const mark = () => { const b = button(); if (b) b.setAttribute('aria-expanded', String(!el.hidden)); };
		/** 数を変えて、上の帯をすぐ描き直す。親の組の差は、回すのが止まってから */
		function put(n) {
			if (n === null || n === v) return;
			const from = shown;
			v = shown = n;
			draw(from);
			T.S.use = v;
			T.View.pt();
			mark();
			clearTimeout(late);
			late = setTimeout(() => { if (!el.hidden) T.Par.shelf(); }, 220);
		}
		function type(first) {
			const i = document.createElement('input');
			i.className = 'e';
			i.inputMode = 'numeric';
			i.maxLength = 6;
			i.setAttribute('aria-label', '使えるPt');
			i.value = first === undefined ? String(shown) : first;
			i.oninput = () => { const s = half(i.value).replace(/\D/g, ''); if (s !== i.value) i.value = s; };
			$('.f').appendChild(i);
			i.focus({ preventScroll: true });
			if (first === undefined) i.select();
		}
		/** 打ちかけの数を取り込む */
		function take() {
			const i = $('input');
			if (!i) return;
			const s = i.value;
			i.remove();
			if (s !== '') put(+s);
			if (!el.hidden) $(`.c${col}`).focus({ preventScroll: true });
		}
		function hide(back) {
			if (el.hidden) return;
			clearTimeout(late);
			el.hidden = true;
			el.textContent = '';
			closedAt = performance.now();
			mark();
			if (v !== before && key === setKey()) save(v);
			if (back) setTimeout(() => { const b = button(); if (b) b.focus({ preventScroll: true }); }, 30);
		}
		function open() {
			if (!el.hidden || performance.now() - closedAt < 250) return;
			v = before = T.S.use;
			shown = v === null ? START : v;
			col = 0;
			key = setKey();
			el.innerHTML = '<div class="f"><div class="w"></div></div><button type="button" class="d">消す</button>';
			// 上の帯と同じ色にする（帯の色はレースで変わる）
			const bar = getComputedStyle(T.$('#us-pt'));
			['--tm-bg', '--tm-ink', '--tm-sub', '--tm-line', '--tm-surface', '--tm-on'].forEach((n) => el.style.setProperty(n, bar.getPropertyValue(n)));
			el.hidden = false;
			draw();
			// 真ん中の行を、今の数に重ねる。左の合計は隠さない
			const b = button().getBoundingClientRect(), z = root.getBoundingClientRect(), on = $('.on').getBoundingClientRect(), e = el.getBoundingClientRect();
			el.style.left = Math.max(b.left - z.left - 2, b.right - z.left - e.width + 6) + 'px';
			el.style.top = Math.max(4, b.top + b.height / 2 - z.top - (on.top + on.height / 2 - e.top)) + 'px';
			mark();
		}

		let sum = 0, last = 0;
		el.addEventListener('wheel', (e) => {
			if (e.ctrlKey) return;   // ブラウザの拡大・縮小
			e.preventDefault();
			take();
			const c = e.target.closest('.c');
			if (c) col = +c.dataset.c;
			const d = e.deltaMode ? e.deltaY * 33 : e.deltaY;
			if (e.timeStamp - last > 200 || Math.sign(d) !== Math.sign(sum)) sum = 0;
			last = e.timeStamp;
			sum += d;
			// ホイールの1目盛りは、画面の拡大率で割った値で届く（200% なら 50）。小さい値が続くのはトラックパッド
			const notch = Math.abs(d) * (window.devicePixelRatio || 1) >= 60, n = notch ? Math.sign(d) : Math.trunc(sum / 30);
			if (!n) return;
			sum = notch ? 0 : sum - n * 30;
			put(move(shown, col, -n));
		}, { passive: false });

		let grab = null;
		el.addEventListener('pointerdown', (e) => {
			const c = e.target.closest('.c'), s = e.target.closest('span');
			if (!c || e.button) return;
			e.preventDefault();
			take();
			col = +c.dataset.c;
			$(`.c${col}`).focus({ preventScroll: true });
			grab = { y: e.clientY, k: s ? +s.dataset.k : 0, moved: false };
			el.setPointerCapture(e.pointerId);
		});
		el.addEventListener('pointermove', (e) => {
			if (!grab) return;
			const d = e.clientY - grab.y, n = Math.trunc(d / ROW);
			if (Math.abs(d) > 5) grab.moved = true;
			if (n) { grab.y += n * ROW; put(move(shown, col, n)); }
		});
		el.addEventListener('pointerup', () => {
			if (!grab) return;
			const { k, moved } = grab;
			grab = null;
			if (moved) return;
			if (k) put(move(shown, col, k)); else if (v === null) put(shown); else type();
		});
		el.addEventListener('pointercancel', () => { grab = null; });
		el.addEventListener('click', (e) => { if (e.target.closest('.d')) { v = null; hide(true); } });
		el.addEventListener('keydown', (e) => {
			const k = half(e.key), typing = !!$('input'), own = () => { e.preventDefault(); e.stopPropagation(); };
			if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z' && !typing) { hide(true); return; }   // 保存してから、枠の「元に戻す」に渡す
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			if (k === 'Escape') { own(); if (typing) $('input').remove(); hide(true); return; }
			if (k === 'Enter') { if (e.target.closest('.d')) return; own(); if (typing) take(); else if (v === null) put(shown); hide(true); return; }
			const step = { ArrowUp: [col, 1], ArrowDown: [col, -1], PageUp: [0, 1], PageDown: [0, -1] }[k];
			if (step) { own(); take(); put(move(shown, step[0], step[1])); return; }
			if (typing) return;
			if (k === 'ArrowLeft' || k === 'ArrowRight') { own(); col = k === 'ArrowLeft' ? 0 : 1; $(`.c${col}`).focus({ preventScroll: true }); return; }
			if (/^\d$/.test(k)) { own(); type(k); }
		});
		el.addEventListener('focusin', (e) => { const c = e.target.closest('.c'); if (c) col = +c.dataset.c; });
		el.addEventListener('focusout', (e) => { if (e.relatedTarget && !el.contains(e.relatedTarget)) { take(); hide(false); } });
		T.root.addEventListener('pointerdown', (e) => {
			if (el.hidden || el.contains(e.target)) return;
			take();
			hide(false);
			// 閉じるために外を押したとき、下のカードなどまで押さない
			const eat = (c) => { c.preventDefault(); c.stopPropagation(); };
			window.addEventListener('click', eat, { capture: true, once: true });
			window.addEventListener('pointerup', () => setTimeout(() => window.removeEventListener('click', eat, true), 50), { capture: true, once: true });
		}, true);
		['resize', 'pagehide'].forEach((n) => window.addEventListener(n, () => { if (!el.hidden) { take(); hide(false); } }));
		/** 開いているあいだの数（閉じていれば undefined）。描き直しのときに、保存してある数で上書きしないため */
		return { open: open, live: () => (el.hidden ? undefined : v) };
	};
})();
