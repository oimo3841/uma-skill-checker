/* js/pc/switch-fx.js — 新旧の画面を替えるときの演出「帯がつながる」。PC版の幅だけ。js/pc/boot.js の swap が run を呼ぶ。
 * 前の画面の上の帯が、そのまま新しい画面の帯の幅・高さ・色へ変わり、左の列が横から入り、中身は溶け込む。帰りは逆向き。
 * 場所と色は、そのつど本物の帯を測って決める（数を書かない）。ブラウザに View Transition が無ければ、演出なしで替わる。
 * このファイルを読まなくても、切り替えは動く。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	if (!document.startViewTransition || !Element.prototype.animate) return;
	const root = document.documentElement, D = 460, STEPS = 28;

	/* 動きの形。t は 0＝前の画面、1＝新しい画面 */
	const clamp = (x) => Math.max(0, Math.min(1, x));
	const seg = (t, a, b) => clamp((t - a) / (b - a));
	function bez(x1, y1, x2, y2) {
		return (x) => {
			if (x <= 0 || x >= 1) return clamp(x);
			let lo = 0, hi = 1, u = 0;
			for (let i = 0; i < 22; i++) { u = (lo + hi) / 2; if (3 * u * (1 - u) * (1 - u) * x1 + 3 * u * u * (1 - u) * x2 + u * u * u < x) lo = u; else hi = u; }
			return 3 * u * (1 - u) * (1 - u) * y1 + 3 * u * u * (1 - u) * y2 + u * u * u;
		};
	}
	const std = bez(0.2, 0, 0, 1), io = bez(0.65, 0, 0.35, 1), out = bez(0, 0, 0.3, 1), inn = bez(0.4, 0.14, 1, 1);

	const st = document.createElement('style');
	st.textContent = [
		'html[data-ui-fx]{view-transition-name:root}',
		'html[data-ui-fx] #pc-switch{view-transition-name:uma-switch!important}',
		'#uma-fx-band{view-transition-name:uma-band}#uma-fx-rail{view-transition-name:uma-rail}',
		'#uma-fx-band,#uma-fx-rail{position:fixed;z-index:2147483000;pointer-events:none;display:block!important}',
		'html[data-ui-fx]::view-transition{pointer-events:none;background-color:var(--uma-fx-page);background-image:var(--uma-fx-grid);background-size:10px 10px}',
		'html[data-ui-fx]::view-transition-group(*),html[data-ui-fx]::view-transition-image-pair(*),html[data-ui-fx]::view-transition-old(*),html[data-ui-fx]::view-transition-new(*){animation:none;mix-blend-mode:normal}',
		'html[data-ui-fx]::view-transition-old(uma-switch){display:none}',
		'html[data-ui-fx]::view-transition-old(uma-band),html[data-ui-fx]::view-transition-new(uma-band){width:100%;height:100%;object-fit:fill}',
		'html[data-ui-fx]::view-transition-group(uma-band){z-index:1}html[data-ui-fx]::view-transition-group(uma-rail){z-index:2}html[data-ui-fx]::view-transition-group(uma-switch){z-index:3}'
	].join('');
	document.head.appendChild(st);

	/** 本物の帯。{ x, y, w, h, color, image } */
	function measure(isNew) {
		if (isNew) {
			const q = (s) => UmaPc.shells.pc.root.querySelector(s), top = q('.u-topbar'), pt = q('.u-ptbar'), r = top.getBoundingClientRect(), c = getComputedStyle(top);
			return { x: 0, y: 0, w: r.right, h: pt && pt.getClientRects().length ? pt.getBoundingClientRect().bottom : r.bottom, color: c.backgroundColor, image: c.backgroundImage };
		}
		// 出した直後は、見出しの字を幅に合わせる仕事（ページの側。次の描画で動く）がまだなので、先に済ませてから測る
		if (typeof window.fitHeaderTagline === 'function') window.fitHeaderTagline();
		const e = document.querySelector('.app .hd') || document.querySelector('header'), r = e.getBoundingClientRect(), c = getComputedStyle(e);
		return { x: r.left, y: Math.max(-r.height, r.top), w: r.width, h: r.height, color: c.backgroundColor, image: c.backgroundImage };   // 送ってあって見えないときは、すぐ上から出る
	}
	function put(id, m) {
		let e = document.getElementById(id);
		if (!m) { if (e) e.remove(); return; }
		if (!e) { e = document.createElement('div'); e.id = id; e.setAttribute('aria-hidden', 'true'); document.body.appendChild(e); }
		e.style.cssText = 'left:' + m.x + 'px;top:' + m.y + 'px;width:' + m.w + 'px;height:' + m.h + 'px;background:' + m.image + ' ' + m.color;
	}
	/** 左の列 */
	function rail() {
		const e = UmaPc.shells.pc.root.querySelector('.u-rail'), r = e.getBoundingClientRect(), c = getComputedStyle(e);
		return { x: r.left, y: r.top, w: r.width, h: r.height, color: c.backgroundColor, image: c.backgroundImage };
	}

	let now = null;   // 動いている演出
	const anims = [], later = [];
	const skip = () => { if (now) now.skipTransition(); };
	window.addEventListener('keydown', (e) => { if (now && e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); skip(); } }, true);

	// 演出のあいだは、写しの下の部品に押したことが届かない。どこを押しても、飛ばして終わりの画面にする
	window.addEventListener('pointerdown', skip, true);

	UmaPc.effect = {
		/** 動いているあいだ true。このあいだに押したら、飛ばして終わりの画面にする */
		busy: function () { return !!now; },
		skip: skip,
		/** 重い仕事を、動きが終わってからにする（途中でするとコマが飛ぶ）。動いていなければ、すぐ呼ぶ */
		after: function (fn) { if (now) later.push(fn); else fn(); },
		/** 画面を替える（change は1回だけ呼ぶ）。d は { from, to } */
		run: async function (d, change) {
			const fwd = d.to === 'pc', part = (d.from || d.to) === 'pc';
			let done = null, a = null, b = null, side = null;
			const once = () => done || (done = change());
			if (!part || document.hidden) return once();
			try {
				a = measure(!fwd);
				put('uma-fx-band', a);
				if (!fwd) put('uma-fx-rail', side = rail());
				root.setAttribute('data-ui-fx', '');
				const page = getComputedStyle(UmaPc.shells.pc.root.querySelector('.pc'));   // 動かない地（方眼紙）
				root.style.setProperty('--uma-fx-page', page.backgroundColor);
				root.style.setProperty('--uma-fx-grid', page.backgroundImage);
				const vt = now = document.startViewTransition(async () => {
					await once();
					b = measure(fwd);
					put('uma-fx-band', b);
					if (fwd) put('uma-fx-rail', side = rail()); else put('uma-fx-rail', null);
				});
				UmaPc.effect.last = { from: a, get to() { return b; } };
				vt.ready.then(() => play(fwd, a, b, side), () => {});
				await vt.finished.catch(() => {});
			} finally {
				now = null;
				anims.splice(0).forEach((x) => x.cancel());
				put('uma-fx-band', null);
				put('uma-fx-rail', null);
				root.removeAttribute('data-ui-fx');
				later.splice(0).forEach((f) => f());
			}
			return once();
		}
	};

	function play(fwd, a, b, side) {
		const old = fwd ? a : b, neu = fwd ? b : a;   // 前の画面の帯・新しい画面の帯
		const go = (pseudo, f, ms) => {
			const frames = [];
			for (let i = 0; i <= STEPS; i++) frames.push(f(fwd ? i / STEPS : 1 - i / STEPS));
			anims.push(root.animate(frames, { duration: ms || D, fill: 'both', pseudoElement: pseudo }));
		};
		const cover = (t) => Math.min(seg(t, 0, 0.08), 1 - io(seg(t, 0.5, 1)));
		const O = fwd ? 'old' : 'new', N = fwd ? 'new' : 'old';   // 前の画面・新しい画面の写し
		go('::view-transition-' + O + '(root)', (t) => ({ opacity: 1 - inn(seg(t, 0.06, 0.42)) }));
		go('::view-transition-' + N + '(root)', (t) => ({ opacity: out(seg(t, 0.24, 0.68)) }));
		go('::view-transition-group(uma-band)', (t) => {
			const m = std(seg(t, 0.04, 0.64)), v = (k) => old[k] + (neu[k] - old[k]) * m;
			return { transform: 'translate(' + v('x') + 'px,' + v('y') + 'px)', width: v('w') + 'px', height: v('h') + 'px', opacity: cover(t) };
		});
		go('::view-transition-' + N + '(uma-band)', () => ({ opacity: 1 }));
		go('::view-transition-' + O + '(uma-band)', (t) => ({ opacity: 1 - io(seg(t, 0.08, 0.56)), zIndex: 1 }));
		go('::view-transition-group(uma-rail)', (t) => ({ transform: 'translateX(' + (side.x - side.w * (1 - std(seg(t, 0.1, 0.64)))) + 'px)', opacity: 1 - io(seg(t, 0.5, 1)) }));
		// 写しが外れる瞬間に、測るための帯が画面に出ないよう、先に消してから終える
		go('::view-transition', () => ({ opacity: 1 }), D + 60);
		setTimeout(() => { ['uma-fx-band', 'uma-fx-rail'].forEach((id) => { const e = document.getElementById(id); if (e) e.style.background = 'none'; }); }, D + 10);
	}
})();
