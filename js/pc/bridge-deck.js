/* js/pc/bridge-deck.js — Deck（deck-alpha.html）とのつなぎ。
 * 新しい画面から始めたときは、今の画面の JS（js/deck-alpha.js）を読まない。親のデータと設定は、両方とも保存（window.DeckAlpha.store）から読む。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const failed = function () { return !!document.querySelector('#stage .empty') && !window.DECK_ALPHA_DATA; };
	UmaPc.makeBridge({
		until: function () { return !!window.DeckAlphaSupport || failed(); },
		init: function () {
			if (!window.DeckAlphaSupport) throw new Error('公開データを読めない');
			window.addEventListener('storage', function (e) { if (e.key === window.DeckAlpha.REV_KEY) UmaPc.shell.refreshAll('changed'); });
		},
		showOld: async function () {
			await UmaPc.bridge.ready();
			await window.UMA_PC_ENTRY.restoreSkipped(UmaPc.loadJs);
			// 今の画面が前に動いていれば、新しい画面で変えた分を読み直させる（別のタブで変わったときと同じ道）
			window.dispatchEvent(new StorageEvent('storage', { key: window.DeckAlpha.REV_KEY }));
		}
	}, {
		get core() { return window.DeckAlpha; },
		get support() { return window.DeckAlphaSupport; },
		/** 書いたあとに必ず呼ぶ（別のタブと今の画面が、変わったことを知るため） */
		saved: function () { window.DeckAlpha.bumpRev(); }
	});
})();
