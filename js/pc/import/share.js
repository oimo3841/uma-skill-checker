/* js/pc/import/share.js — 新しい PC版の、結合画像の［共有コード］。コードを出す・消す・画像に入れるのは今の画面の部品（js/share-code.js）のまま。
 * 隠れている今の画面の結合画像にあるボタンと知らせを読んで映し、押されたら同じ物を押す。共有コードのサーバーが無いときは何も出ない。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const imp = UmaPc.imp = UmaPc.imp || {};
	const find = (id, sel) => {
		const b = id && document.querySelector('#stitch-result-content > [data-stitch-block="' + id + '"]');
		return b ? b.querySelector(sel) : null;
	};
	// 知らせは描き直されるので、押す物は押すときに探し直す
	const press = (id, sel) => { const el = find(id, sel); if (el) el.click(); };

	/** そのセットの結合画像の、共有コードのいまの状態。無ければ null */
	imp.shareState = function (id) {
		const btn = find(id, '.share-code-btn'), note = find(id, '.share-code-note');
		if (!btn || !note) return null;
		const text = note.querySelector('span'), qr = note.querySelector('label input'), act = note.querySelector(':scope > button');
		return {
			button: btn.hidden ? null : { text: btn.textContent, off: btn.getAttribute('aria-disabled') === 'true' },
			note: note.hidden || !text ? null : { text: text.textContent, qr: qr ? qr.checked : null, qrText: qr ? qr.parentNode.textContent : '', action: act ? act.textContent : '' }
		};
	};

	/** 画面に置く部品 { button, note }。view は js/pc/import/view.js の部品 */
	imp.shareParts = function (id, view) {
		const s = imp.shareState(id);
		if (!s) return { button: null, note: null };
		const n = s.note;
		return {
			button: s.button && view.button(s.button.text, 'u-btn lg', () => press(id, '.share-code-btn'), { 'aria-disabled': s.button.off ? 'true' : null, 'data-share': id }),
			note: n && view.h('div', { class: 'share-note', role: 'status' }, view.h('span', {}, n.text),
				n.qr === null ? null : view.check(n.qrText, n.qr, () => press(id, '.share-code-note label input')),
				n.action ? view.button(n.action, 'u-btn s', () => press(id, '.share-code-note > button')) : null)
		};
	};

	const listeners = [];
	let watching = false;
	/** 今の画面の共有コードの表示が変わったら fn を呼ぶ（コードはあとから届くため） */
	imp.watchShare = function (fn) {
		const root = document.getElementById('stitch-result-content');
		if (!root || !window.UmaShare || !window.UmaShare.enabled) return;
		listeners.push(fn);
		if (watching) return;
		watching = true;
		let wait = 0;
		new MutationObserver((list) => {
			if (wait || !list.some((m) => (m.target.nodeType === 1 ? m.target : m.target.parentNode).closest('.share-code-btn, .share-code-note, [data-stitch-block]'))) return;
			wait = setTimeout(() => { wait = 0; if (UmaPc.form() === 'pc') listeners.forEach((f) => f()); }, 0);
		}).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'aria-disabled', 'src'] });
	};
})();
