/* js/pc/bridge-deck.js — Deck（deck-alpha.html）とのつなぎ。
 * 新しい画面から始めたときは、今の画面の JS（js/deck-alpha.js）を読まない。親のデータと設定は、両方とも保存（window.DeckAlpha.store）から読む。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const failed = function () { return !!document.querySelector('#stage .empty') && !window.DECK_ALPHA_DATA; };
	UmaPc.makeBridge({
		// 部品は js/deck-alpha-data.js の data-next の順に1つずつ読まれる。画面が使う部品がそろう前に作ると例外になるので、
		// 最後の部品（js/deck-alpha-share.js）まで待つ。並びを変えて最後が替わるときは、ここも直す（tests/pc/ が見る）
		until: function () { return !!window.UmaDeckShare || failed(); },
		init: function () {
			if (!window.UmaDeckShare) throw new Error('公開データを読めない');
			window.addEventListener('storage', function (e) { if (e.key === window.DeckAlpha.REV_KEY) UmaPc.shell.refreshAll('changed'); });
		},
		showOld: async function () {
			await UmaPc.bridge.ready();
			await window.UMA_PC_ENTRY.restoreSkipped(UmaPc.loadJs);
			// 今の画面が前に動いていれば、新しい画面で変えた分（親の選択や絞り込みも）を読み直させる
			if (window.__deckAlphaUI) await window.__deckAlphaUI.reload(true);
		}
	}, {
		get core() { return window.DeckAlpha; },
		get support() { return window.DeckAlphaSupport; },
		/** 書いたあとに必ず呼ぶ（別のタブと今の画面が、変わったことを知るため） */
		saved: function () { window.DeckAlpha.bumpRev(); }
	});
})();
