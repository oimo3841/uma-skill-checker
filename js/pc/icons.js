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
		close: '<path d="M6 6l12 12M18 6L6 18"/>',
		// ここから下の形は仮（決まった形に差し替えるときも、名前は変えない）
		'undo': '<path d="M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4"/>',
		'search': '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
		'pen': '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
		'plus': '<path d="M12 5v14M5 12h14"/>',
		'check': '<path d="M5 12l5 5 9-10"/>',
		'reset': '<path d="M4 4v5h5M4.5 9A8 8 0 1 1 4 13"/>',
		'pin': '<path d="M9 3h6l-1 6 3 4H7l3-4zM12 13v8"/>',
		'pin-search': '<path d="M6 3h6l-1 5 2 3H5l2-3zM9 11v6"/><circle cx="16" cy="16" r="3.5"/><path d="M21 21l-2.5-2.5"/>',
		'flag': '<path d="M5 21V4M5 4h12l-3 4 3 4H5"/>',
		'spark': '<path d="M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/>',
		'camera': '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
		'movie': '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 11l6-3v8l-6-3z"/>',
		'table': '<rect x="3" y="5" width="18" height="14"/><path d="M3 10h18M3 14.5h18M9 5v14"/>',
		'self': '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
		'friend': '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14a7 7 0 0 1 4 6"/>',
		'trash': '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
		'copy': '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
		'chevron-down': '<path d="M6 9l6 6 6-6"/>',
		'warn': '<path d="M12 4L2.5 20h19zM12 10v5M12 17.5v.5"/>',
		'type-speed': '<path d="M4 6l6 6-6 6M12 6l6 6-6 6"/>',
		'type-stamina': '<path d="M12 20S4 15 4 9.5A4 4 0 0 1 12 8a4 4 0 0 1 8 1.5C20 15 12 20 12 20z"/>',
		'type-power': '<path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/>',
		'type-guts': '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-6 2 1 3 2 4-5z"/>',
		'type-wit': '<path d="M9 18h6M10 21h4M8.5 15a6 6 0 1 1 7 0v3h-7z"/>',
		'type-friend': '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0M13 15a5.5 5.5 0 0 1 8.5 4"/>',
		'ef-speed': '<path d="M4 6l6 6-6 6M12 6l6 6-6 6"/>',
		'ef-front': '<path d="M4 12h12M11 7l5 5-5 5M20 5v14"/>',
		'ef-accel': '<path d="M4 19L19 5M11 5h8v8"/>',
		'ef-heal': '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
		'ef-passive': '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
		'ef-debuff': '<path d="M12 4v14M6 12l6 6 6-6"/>'
	};
	window.UmaPc.icons = ICONS;
	window.UmaPc.icon = function (name) {
		if (!ICONS[name]) console.warn('[UmaPc] アイコンが無い: ' + name);
		return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
			(ICONS[name] || '<rect x="4" y="4" width="16" height="16"/>') + '</svg>';
	};
})();
