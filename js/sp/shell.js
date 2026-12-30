/* js/sp/shell.js — スマホの新しい画面の枠。画面の置き場・小窓・知らせ・借りる は js/pc/shell.js の makeShell のまま。
 * ここが持つのは、上の行（ツール・画面の中身・新旧の切り替え）、「戻る」で小窓を閉じること、画面の大きさの決まり。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	let $ = null;
	const LOW = 480, COL = 180;   // 低い画面とみなす高さ・1列の幅

	/* ---- 「戻る」で小窓を1つ閉じる ----
	 * 小窓が開いているあいだだけ、履歴に印を1つ積む（URL は変えない）。小窓を続けて開き直しても印は1つのまま。
	 * history.back() は遅れて効くので、終わる（popstate）まで次を積まない。すぐ積むと、開いたばかりの小窓が閉じる */
	let marked = !!(history.state && history.state.umaSp), leaving = false, timer = 0;
	const isOpen = () => !!$ && !$('#pop').hidden;
	function syncBack() {
		timer = 0;
		if (leaving) return;
		if (isOpen() && !marked) {
			marked = true;
			history.pushState(Object.assign({}, history.state, { umaSp: 1 }), '');
		} else if (!isOpen() && marked && UmaPc.form() !== 'sp') {
			// ここで戻ると、切り替わった先で開いている今のページの小窓が「戻る」で閉じる。積んだ分を今のページの印に替えて渡し、数え直してもらう（js/ocr-page-shared.js の pageshow）
			marked = false;
			history.replaceState({ umaLayer: 1 }, '');
			window.dispatchEvent(new Event('pageshow'));
		} else if (!isOpen() && marked) {
			leaving = true;
			history.back();
		}
	}
	const later = () => { if (!timer) timer = setTimeout(syncBack, 0); };
	window.addEventListener('popstate', () => {
		const mine = leaving;
		leaving = false;
		marked = !!(history.state && history.state.umaSp);
		if (!mine && !marked && isOpen()) api.closePop();
		later();
	});

	/* ---- 画面の大きさ ---- */
	let size = { w: 0, h: 0, low: false, cols: 2 }, held = false;
	function measure() {
		const w = window.innerWidth, h = window.innerHeight;
		return { w: w, h: h, low: h < LOW, cols: Math.max(2, Math.min(6, Math.floor(w / COL))) };
	}
	function onSize() {
		if (UmaPc.form() !== 'sp') return;
		const n = measure();
		if (n.w === size.w && n.h === size.h) return;
		// 字を入れているあいだは、キーボードで高さが変わっても描き直さない（入力欄が消えるため）。終わったら1回だけ合わせる
		const a = api.root && api.root.activeElement;
		if (a && a.matches('input:not([type=checkbox]):not([type=radio]),textarea') && n.w === size.w) { held = true; return; }
		held = false;
		size = n;
		$('#app').parentNode.classList.toggle('low', n.low);
		api.refreshAll('resize');
	}

	function openMenu(fill) {
		api.openPop('メニュー', (box) => {
			const mine = document.createElement('div'), list = document.createElement('div');
			if (fill) fill(mine);
			list.innerHTML = api.tools.map((t) => '<a class="sp-li' + (t.page === UmaPc.page ? ' cur" aria-current="page' : '') + '" href="' + t.href + '">' + UmaPc.icon(t.icon) + t.label + '</a>').join('') +
				'<button class="sp-li" type="button" data-sp="news">' + UmaPc.icon('news') + 'お知らせ</button>' +
				'<button class="sp-li" type="button" data-sp="theme">' + UmaPc.icon('theme') + '<span></span></button>' +
				(size.low ? '<div class="sp-li"><button class="u-switch" type="button" role="switch" aria-checked="true" data-sp="old"><span>新しい画面</span><i></i></button></div>' : '');
			const name = () => { list.querySelector('[data-sp="theme"] span').textContent = '画面の色：' + api.themeLabel(); };
			name();
			list.addEventListener('click', (e) => {
				if (e.target.closest('[aria-current]')) { e.preventDefault(); api.closePop(); return; }
				const b = e.target.closest('[data-sp]');
				if (!b) return;
				if (b.dataset.sp === 'news') api.openNews();
				if (b.dataset.sp === 'theme') { api.nextTheme(); name(); }
				if (b.dataset.sp === 'old') UmaPc.choose('old');
			});
			box.append(mine, list);
			syncSwitch();
		});
	}
	function syncSwitch() {
		if (api.root) api.root.querySelectorAll('[data-sp="old"]').forEach((b) => b.setAttribute('aria-disabled', String(UmaPc.switchLocked)));
	}

	const me = UmaPc.shells.sp = UmaPc.makeShell({
		form: 'sp', home: UmaPc.sp.home, css: UmaPc.sp.cssFiles,
		html: () => '<div id="app"><header class="u-topbar sp-hd"><button type="button" class="sp-tool" data-sp="menu" aria-haspopup="dialog">' + me.tools.find((t) => t.page === UmaPc.page).label + UmaPc.icon('chevron-down') + '</button>' +
			'<div id="top"></div><button class="u-switch" type="button" role="switch" aria-checked="true" data-sp="old"><span>新しい画面</span><i></i></button></header><div id="screen"></div></div>',
		wire: (shell, find) => {
			$ = find;
			$('.sp-hd').addEventListener('click', (e) => {
				const b = e.target.closest('[data-sp]');
				if (!b) return;
				if (b.dataset.sp === 'menu') openMenu();
				if (b.dataset.sp === 'old') UmaPc.choose('old');
			});
			size = measure();
			$('#app').parentNode.classList.toggle('low', size.low);
			window.addEventListener('resize', onSize);
			shell.root.addEventListener('focusout', () => { if (held) setTimeout(onSize, 300); });   // キーボードが閉じるのを待つ
			syncSwitch();
			later();
		},
		onPop: later
	});
	const api = Object.assign(me, {
		openMenu: openMenu, syncSwitch: syncSwitch,
		/** { w, h, low（高さ 480px 未満）, cols（列の数 2〜6） } */
		size: function () { return Object.assign({}, size); }
	});
	const show = api.onShow;
	api.onShow = function (again) { show(again); onSize(); };
})();
