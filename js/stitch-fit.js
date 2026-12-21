/* js/stitch-fit.js — 結合画像を、画面の高さに収まる大きさで出す部品（T272・おいもさんの決定 2026-12-21「1案」）。
 *
 * 目的: 結合画像が「幅いっぱい・高さ自動」で出ていて、PC では画面からはみ出していた。
 *       出した時点で、画面に収まる大きさ（px）を決めて、そのあとの拡大・縮小は普通の拡大に任せる。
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
 * 使い方: UmaStitchFit.attach(img[, { avail: () => 見える高さ(px) }])。画像を DOM に入れたあとで呼ぶ。同じ画像に2回呼んでも1回分。
 * 凍結の js/common.js・js/stitch.js・index.html は触らない。 */
(function () {
	'use strict';
	const STITCH_FIT_JS_VERSION = '2026-12-21a';
	const CSS = [
		'.stitch-fit-box{overflow-x:auto;overflow-y:hidden;text-align:center;line-height:0}',
		'.stitch-fit-box>img{display:inline-block;max-width:none;height:auto;vertical-align:top}'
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
		const go = () => fit(it, true);
		img.addEventListener('load', go);
		if (img.complete && img.naturalWidth) go();
		if (ro) { ro.observe(box); if (it.scroller) ro.observe(it.scroller); }
	}

	/** 並べる表示の出入りなど、配置が変わったあとに呼ぶ（拡大が変わっていなければ決め直す） */
	function refresh() { items.forEach((it) => { if (!it.img.isConnected) { items.delete(it); return; } fit(it, false); }); }

	window.UmaStitchFit = Object.freeze({ version: STITCH_FIT_JS_VERSION, attach, refresh });
})();
