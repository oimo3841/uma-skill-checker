/* data.html の動き: 使われ方の記録を止めるスイッチ（このブラウザの中に覚える）と「戻る」 */
(function () {
	'use strict';
	const U = window.UmaUse, box = document.getElementById('use-on');
	const show = () => { box.checked = !U.isOff(); };
	box.onchange = () => { U.setOff(!box.checked); show(); };
	window.addEventListener('pageshow', show);
	show();
	document.getElementById('back').onclick = () => { if (history.length > 1 && document.referrer) history.back(); else location.href = 'special.html'; };
})();
