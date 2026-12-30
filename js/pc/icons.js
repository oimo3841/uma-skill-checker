/* js/pc/icons.js — PC の新しい画面のアイコン。形はこの表だけに置く（画面の側に SVG を直接書かない。差し替えを1か所で済ませるため）。
 * 使い方: UmaPc.icon('news') → SVG の文字列。無い名前は空の四角になり、コンソールに名前が出る。
 */
(function () {
	'use strict';
	/* 24×24 の線画。値は <svg> の中身 */
	const ICONS = {
		umastar: '<path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.1 1.2 6L12 16.9l-5.4 3 1.2-6-4.5-4.1 6.1-.7z"/>',
		umaexam: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V16c3 2.6 9 2.6 12 0v-4.5"/>',
		deck: '<path d="M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
		news: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
		theme: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
		oldui: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 5 5v1"/>',
		close: '<path d="M6 6l12 12M18 6L6 18"/>'
	};
	window.UmaPc.icons = ICONS;
	window.UmaPc.icon = function (name) {
		if (!ICONS[name]) console.warn('[UmaPc] アイコンが無い: ' + name);
		return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
			(ICONS[name] || '<rect x="4" y="4" width="16" height="16"/>') + '</svg>';
	};
})();
