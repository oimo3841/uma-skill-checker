/* js/pc/deck/share.js — 新しい PC版の Deck の「親を追加」。中身と追加の処理は今の画面の部品（js/deck-alpha-share.js）のまま、
 * 小窓と知らせと読み直しだけを、この画面のものに差し替える。共有コードのサーバーが無いときは何もしない。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const D = UmaPc.deck = UmaPc.deck || {};

	D.useShare = function (T) {
		let root = null;
		const live = () => (root && root.isConnected && !root.closest('#pop[hidden]') ? root : null);
		const host = {
			get state() { return { mode: T.c.mode, doc: T.c.doc }; },
			find: (sel) => (live() ? live().parentNode.querySelector(sel) : null),
			findAll: (sel) => (live() ? Array.from(live().parentNode.querySelectorAll(sel)) : []),
			openSheet(html) {
				// 今の画面の小窓の見出し（#sheetTitle）は、枠の小窓の題にする。題の横の小さい字（コード）は中に残す
				const t = document.createElement('template');
				t.innerHTML = html;
				const head = t.content.querySelector('#sheetTitle'), sub = head.querySelector('.sub');
				const title = head.firstChild.textContent;
				if (sub) head.replaceWith(sub); else head.remove();
				t.content.querySelectorAll('.btn').forEach((b) => { b.className = 'u-btn' + (b.classList.contains('pri') ? ' p' : '') + (b.closest('.list') ? ' s' : ''); });
				t.content.querySelectorAll('.txt').forEach((b) => b.classList.add('u-input'));
				const body = t.innerHTML;
				T.Win.open({ title: title, at: { center: true }, html: () => '<div id="sheetIn" class="dshare">' + body + '</div>', bind: (box) => { root = box.querySelector('#sheetIn'); } });
			},
			closeSheet() { T.Win.close(); },
			toast(text, action) { T.toast(text, '', action ? { action: action.label, onAction: action.run } : undefined); },
			reload: () => T.reload()
		};
		// 部品は Deck の公開データのあとに順に読まれるので、そろうまで待つ
		(function wait(n) {
			if (window.UmaDeckShare) { window.UmaDeckShare.use(host); T.render(); return; }
			if ((window.UmaShare && !window.UmaShare.enabled) || n > 200) return;
			setTimeout(() => wait(n + 1), 100);
		})(0);
	};
})();
