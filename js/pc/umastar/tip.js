/* js/pc/umastar/tip.js — UmaStar の分を、共通の小窓（js/hover-tip.js）に渡す。
 * 説明文と Pt は編成の計算が読んだもの、当てている間はコースの帯も合わせる。
 */
(function () {
	'use strict';
	const V = window.UmaPc.umastar;

	/** root は画面の全部（小窓も含む）が入っている要素 */
	V.makeTip = function (T, root) {
		return window.UmaHoverTip.make(root, {
			text: (id) => T.X.desc && T.X.desc.get(id),
			name: (id) => T.nameOf(id),
			pt: (id) => T.M.ptRow(id),
			band: (from) => { if (T.View.band) T.View.band(from); },
			sideTop: () => Math.max(8, ...[...T.root.querySelectorAll('#us-board .efc')].map((x) => UmaPc.rect(x).bottom + 2))
		});
	};
})();
