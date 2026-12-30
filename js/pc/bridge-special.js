/* js/pc/bridge-special.js — UmaStar（special.html）とのつなぎ。
 * 保存データを書くのは js/uma-skill-deck-core.js の部品だけ。新しい画面は、部品の ops か UmaSkillDeckCore の関数を呼ぶ。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	UmaPc.definePage('special', {
		deckTemplateManager: function () { return deckTemplateManager; },
		deckRosterPanel: function () { return deckRosterPanel; },
		personAll: function () { return personAll; },
		wakeDeckSend: function () { return wakeDeckSend; }
	});
	UmaPc.makeBridge({
		until: function () { return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden'); },
		init: function () {
			const core = window.UmaSkillDeckCore;
			// 部品はページの showToast を設定で受け取っているので、包んだほうを渡し直す
			core.configure({
				toast: window.showToast,
				notice: function (text) { if (!UmaPc.isActive()) return false; UmaPc.shell.toast(text); return true; }
			});
			core.onChanged(function () { UmaPc.shell.refreshAll('changed'); });
		}
	}, {
		get core() { return window.UmaSkillDeckCore; },
		/** セットと②（因子周回）の部品。操作は sets.ops */
		get sets() { return deckTemplateManager; },
		/** ①（本育成編成）の部品。操作は roster.ops */
		get roster() { return deckRosterPanel; }
	});
})();
