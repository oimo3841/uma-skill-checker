// QRコードの住所 /C/<コード> から Deck へ移る。住所に ? や # を付けない（恒久ルール32）ので、コードは sessionStorage で渡す（読むのは js/deck-alpha-share.js）。
(function () {
	var m = /^\/c\/([A-Za-z0-9]{8})$/i.exec(location.pathname);
	try { if (m) sessionStorage.setItem('umaShare:open', m[1].toUpperCase()); } catch (e) { /* 渡せないときは Deck を開くだけ */ }
	location.replace('/deck-alpha.html');
})();
