/* js/stitch-fit.js — 結合画像を、画面の高さに収まる大きさで出す部品。
 *
 * 目的: 「幅いっぱい・高さ自動」だと PC では画面からはみ出すので、出した時点で、画面に収まる大きさ（px）を決める。
 *       そのあとの拡大・縮小は普通の拡大に任せる。
 *
 * 作り:
 *   - 画像を <div class="stitch-fit-box">（横にだけスクロールできる枠）に入れ、幅を px で決める
 *     幅 = min(枠の幅, 見える高さ ÷ 縦横比)。極端な縦長（1列・6人など）も、そのまま全体を収める（小さくなる）。
 *   - 見える高さ = 画像が入っている「スクロールする箱」（引き出しの本文・並べる表示の左右の枠）の高さ − 画像より上の高さ。
 *     箱が無い場面（ページの中）は、画面の高さ − 90px。
 *   - ブラウザの拡大（Ctrl＋ホイール・Ctrl＋「＋」）は、画面の幅と高さを CSS の px で小さくする。そのとき px で決めた画像は
 *     そのまま大きく見える。**決め直すのは、拡大が変わっていない（devicePixelRatio が同じ）ときだけ**。
 *     ピンチ（スマホ）は devicePixelRatio も画面の大きさも変えないので、何もしなくても細部を見られる。
 *   - 画像の幅が枠より大きくなった（拡大した）ときは、枠の中で横にスクロールして見る。
 *
 * 使い方: UmaStitchFit.attach(img[, { avail: () => 見える高さ(px), zoom: true }])。zoom を付けると「拡大」のボタンと全画面の拡大が付く。画像を DOM に入れたあとで呼ぶ。同じ画像に2回呼んでも1回分。 */
(function () {
	'use strict';
	const STITCH_FIT_JS_VERSION = '2026-12-31a';
	const CSS = [
		'.stitch-fit-box{overflow-x:auto;overflow-y:hidden;text-align:center;line-height:0}',
		'.stitch-fit-box>img{display:inline-block;max-width:none;height:auto;vertical-align:top}',
		'.stitch-fit-box{position:relative}',
		'.stitch-fit-box>.stitch-zoom-open{position:absolute;right:6px;bottom:6px;line-height:1.4}',
		'.stitch-zoom{position:fixed;inset:0;z-index:200;display:flex;flex-direction:column;background:#151412;touch-action:none}',
		'.stitch-zoom-stage{position:relative;flex:1;min-height:0;overflow:hidden;touch-action:none;cursor:grab}',
		'.stitch-zoom-stage>canvas{position:absolute;left:0;top:0;width:100%;height:100%}',
		'.stitch-zoom-bar{display:flex;justify-content:center;gap:8px;padding:8px 8px calc(8px + env(safe-area-inset-bottom));background:var(--uma-band)}',
		'.stitch-zoom-bar>.uma-btn{min-width:64px;min-height:44px;font-size:16px}'
	].join('');
	const BOTTOM = 16;      // 画像の下に残す余白（px）
	const PAGE_RESERVE = 90; // 箱が無い場面で、画面の高さから引く分（見出しの行・右下のナビ）
	const MIN_W = 40;
	const items = new Set(); // { img, box, opts, dpr }

	function injectCss() {
		if (document.getElementById('stitch-fit-css')) return;
		const s = document.createElement('style');
		s.id = 'stitch-fit-css';
		s.textContent = CSS;
		document.head.appendChild(s);
	}

	/** 画像の外側で、縦にスクロールする最も近い箱（data-fit-scroll の箱・overflow-y が auto/scroll の箱）。無ければ null */
	function scrollerOf(img) {
		for (let el = img.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
			if (el.hasAttribute('data-fit-scroll')) return el;
			const oy = getComputedStyle(el).overflowY;
			if (oy === 'auto' || oy === 'scroll') return el;
		}
		return null;
	}

	/** 画像より上の高さを含めた、見える高さ（px）。測れないとき（隠れている）は 0 */
	function availHeight(it) {
		if (it.opts && typeof it.opts.avail === 'function') return it.opts.avail(it.img) || 0;
		const sc = scrollerOf(it.img);
		if (!sc) return Math.max(0, window.innerHeight - PAGE_RESERVE);
		const sr = sc.getBoundingClientRect();
		if (sr.height === 0) return 0;
		const top = it.box.getBoundingClientRect().top - sr.top + sc.scrollTop;
		return Math.max(0, sc.clientHeight - top - BOTTOM);
	}

	function fit(it, force) {
		const img = it.img;
		if (!img.isConnected || !img.naturalWidth) return;
		// スクロールバーが出る・消えるで枠の幅が変わると、決め直しがくり返される（画像が揺れる）。バーの場所を先に取っておく
		const sc = scrollerOf(img) || document.documentElement;
		if (sc.style.scrollbarGutter !== 'stable') sc.style.scrollbarGutter = 'stable';
		const cw = it.box.clientWidth;
		if (!cw) return; // 隠れている。出たときに ResizeObserver が呼ぶ
		const dpr = window.devicePixelRatio || 1;
		// 拡大が変わっているあいだは決め直さない（px で決めた大きさのまま、普通の拡大で大きくなる）
		if (!force && it.dpr && Math.abs(dpr - it.dpr) > 0.001 && it.sized) return;
		const ratio = img.naturalHeight / img.naturalWidth;
		const h = availHeight(it);
		let w = cw;
		if (h > 120) w = Math.min(cw, h / ratio);
		w = Math.max(MIN_W, Math.floor(w));
		img.style.width = w + 'px';
		it.dpr = dpr;
		it.sized = true;
		img.setAttribute('data-fit-w', String(w));
		// 「拡大」は画像の右下。画像が細くて重なるときは、枠の右下に置く
		if (it.button) it.button.style.right = (w >= 160 ? Math.max(0, Math.floor((cw - w) / 2)) + 6 : 6) + 'px';
	}

	let timer = 0, lastW = window.innerWidth, lastH = window.innerHeight;
	function onResize() {
		clearTimeout(timer);
		timer = setTimeout(() => {
			const dw = Math.abs(window.innerWidth - lastW), dh = Math.abs(window.innerHeight - lastH);
			lastW = window.innerWidth; lastH = window.innerHeight;
			// スマホのアドレスバーの出入りくらいの高さの変化は無視する
			if (!dw && dh < 120) return;
			items.forEach((it) => fit(it, false));
		}, 120);
	}
	window.addEventListener('resize', onResize);

	const ro = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
		entries.forEach((e) => {
			items.forEach((it) => { if (it.box === e.target || it.scroller === e.target) fit(it, false); });
		});
	}) : null;

	function attach(img, opts) {
		if (!img || img.closest('.stitch-fit-box')) return;
		injectCss();
		const box = document.createElement('div');
		box.className = 'stitch-fit-box';
		img.parentNode.insertBefore(box, img);
		box.appendChild(img);
		const it = { img, box, opts: opts || null, dpr: 0, sized: false, scroller: scrollerOf(img) };
		items.add(it);
		if (it.opts && it.opts.zoom) addZoom(it);
		const go = () => fit(it, true);
		img.addEventListener('load', go);
		if (img.complete && img.naturalWidth) go();
		if (ro) { ro.observe(box); if (it.scroller) ro.observe(it.scroller); }
	}

	/* ---- 全画面の拡大（attach に { zoom: true } を渡した画像だけ） ----
	 * 画面と同じ大きさの canvas 1枚に、見えている部分だけを描く。画像を CSS で大きくすると、
	 * 大きくした分の描画の面を持つことがあり、iPhone ではページが読み直されるおそれがあるため。 */
	const DOUBLE_MS = 350;
	const READ_SCALE = 0.55;   // 2回続けて押したときの倍率の下限（画像の1px に対する CSS px。字が読める大きさ）
	let viewer = null;

	function addZoom(it) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'uma-btn uma-btn--secondary stitch-zoom-open';
		b.textContent = '拡大';
		b.addEventListener('click', () => openViewer(it.img, b));
		it.img.style.cursor = 'zoom-in';
		it.img.addEventListener('click', () => openViewer(it.img, b));
		it.box.appendChild(b);
		it.button = b;
	}

	function openViewer(img, returnTo) {
		if (viewer || !img.naturalWidth) return;
		const root = document.createElement('div');
		root.className = 'stitch-zoom';
		root.setAttribute('role', 'dialog');
		root.setAttribute('aria-modal', 'true');
		root.setAttribute('aria-label', '結合画像の拡大');
		root.innerHTML = '<div class="stitch-zoom-stage"><canvas></canvas></div><div class="stitch-zoom-bar">'
			+ '<button type="button" class="uma-btn uma-btn--secondary" data-zoom="out" aria-label="縮小">－</button>'
			+ '<button type="button" class="uma-btn uma-btn--secondary" data-zoom="in" aria-label="拡大">＋</button>'
			+ '<button type="button" class="uma-btn uma-btn--secondary" data-zoom="fit">全体</button>'
			+ '<button type="button" class="uma-btn uma-btn--secondary" data-zoom="close">閉じる</button></div>';
		document.body.appendChild(root);
		const stage = root.firstChild, canvas = stage.firstChild;
		const btn = (k) => root.querySelector('[data-zoom="' + k + '"]');
		const iw = img.naturalWidth, ih = img.naturalHeight;
		const z = { s: 1, x: 0, y: 0, fit: 1, max: 1 };
		const pts = new Map();
		let last = null, moved = 0, tapAt = 0, frame = 0;

		function draw() {
			frame = 0;
			const dpr = Math.min(3, window.devicePixelRatio || 1), W = stage.clientWidth, H = stage.clientHeight;
			const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
			if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
			const ctx = canvas.getContext('2d');
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, W, H);
			ctx.imageSmoothingQuality = 'high';
			ctx.drawImage(img, z.x, z.y, iw * z.s, ih * z.s);
		}
		function apply() {
			const W = stage.clientWidth, H = stage.clientHeight, w = iw * z.s, h = ih * z.s;
			z.x = w <= W ? (W - w) / 2 : Math.min(0, Math.max(W - w, z.x));
			z.y = h <= H ? (H - h) / 2 : Math.min(0, Math.max(H - h, z.y));
			const zoomed = z.s > z.fit * 1.01;
			btn('out').disabled = !zoomed;
			btn('fit').disabled = !zoomed;
			btn('in').disabled = z.s >= z.max * 0.999;
			stage.setAttribute('data-zoom-scale', z.s.toFixed(3));
			if (!frame) frame = requestAnimationFrame(draw);
		}
		function reset() {
			z.fit = Math.min(stage.clientWidth / iw, stage.clientHeight / ih);
			z.max = Math.max(1.5, z.fit * 4);
			z.s = z.fit; z.x = 0; z.y = 0;
			apply();
		}
		function zoomTo(s, cx, cy) {
			if (cx === undefined) { cx = stage.clientWidth / 2; cy = stage.clientHeight / 2; }
			s = Math.min(z.max, Math.max(z.fit, s));
			z.x = cx - (cx - z.x) * s / z.s;
			z.y = cy - (cy - z.y) * s / z.s;
			z.s = s;
			apply();
		}
		const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
		const mid = () => {
			const a = [...pts.values()];
			if (a.length < 2) return { c: a[0], d: 0 };
			return { c: [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2], d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) };
		};
		stage.addEventListener('pointerdown', (e) => {
			stage.setPointerCapture(e.pointerId);
			moved = pts.size ? 99 : 0;
			pts.set(e.pointerId, local(e));
			last = mid();
		});
		stage.addEventListener('pointermove', (e) => {
			if (!pts.has(e.pointerId)) return;
			pts.set(e.pointerId, local(e));
			const m = mid(), dx = m.c[0] - last.c[0], dy = m.c[1] - last.c[1];
			moved += Math.abs(dx) + Math.abs(dy);
			if (m.d && last.d) zoomTo(z.s * m.d / last.d, m.c[0], m.c[1]);
			z.x += dx; z.y += dy;
			last = m;
			apply();
		});
		const up = (e) => {
			if (!pts.has(e.pointerId)) return;
			const p = pts.get(e.pointerId);
			pts.delete(e.pointerId);
			if (pts.size) { last = mid(); return; }
			if (e.type !== 'pointerup' || moved > 8) return;
			if (performance.now() - tapAt < DOUBLE_MS) {
				zoomTo(z.s > z.fit * 1.01 ? z.fit : Math.max(READ_SCALE, z.fit * 2), p[0], p[1]);
				tapAt = 0;
			} else tapAt = performance.now();
		};
		stage.addEventListener('pointerup', up);
		stage.addEventListener('pointercancel', up);
		stage.addEventListener('wheel', (e) => {
			e.preventDefault();
			const p = local(e);
			zoomTo(z.s * Math.exp(-e.deltaY * 0.0018), p[0], p[1]);
		}, { passive: false });
		// ページ側の拡大・下に引く読み直しに指の動きを渡さない（iPhone の Safari の gesturestart も止める）
		const stop = (e) => e.preventDefault();
		root.addEventListener('touchmove', stop, { passive: false });
		root.addEventListener('gesturestart', stop);
		root.querySelector('.stitch-zoom-bar').addEventListener('click', (e) => {
			const k = e.target.getAttribute('data-zoom');
			if (k === 'in') zoomTo(z.s * 1.6);
			else if (k === 'out') zoomTo(z.s / 1.6);
			else if (k === 'fit') zoomTo(z.fit);
			else if (k === 'close') close();
		});
		// Esc と「戻る」（ocr-page-shared.js が Escape を送る）。後ろの引き出しまで閉じないように、ここで止める
		const onKey = (e) => {
			if (e.key === 'Escape') close();
			else if (e.key === '+' || e.key === ';') zoomTo(z.s * 1.6);
			else if (e.key === '-') zoomTo(z.s / 1.6);
			else if (e.key === '0') zoomTo(z.fit);
			else return;
			e.preventDefault();
			e.stopImmediatePropagation();
		};
		// 押せなくなったボタンからは焦点が外れるので、画面全体で先に受ける
		window.addEventListener('keydown', onKey, true);
		const onSize = () => reset();
		window.addEventListener('resize', onSize);
		function close() {
			if (!viewer) return;
			viewer = null;
			window.removeEventListener('resize', onSize);
			window.removeEventListener('keydown', onKey, true);
			if (frame) cancelAnimationFrame(frame);
			canvas.width = 0; canvas.height = 0;   // 描画の面をすぐ手放す
			root.remove();
			if (returnTo && returnTo.isConnected) returnTo.focus();
		}
		viewer = { close };
		reset();
		btn('close').focus();
	}

	/** 並べる表示の出入りなど、配置が変わったあとに呼ぶ（拡大が変わっていなければ決め直す） */
	function refresh() { items.forEach((it) => { if (!it.img.isConnected) { items.delete(it); return; } fit(it, false); }); }

	window.UmaStitchFit = Object.freeze({ version: STITCH_FIT_JS_VERSION, attach, refresh });
})();
