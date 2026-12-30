/* js/pc/store.js — PC の新しい画面だけの設定（この端末の表示の好み）。
 * 編成・セット・親などの保存データは、ここでは扱わない。書くのは今の部品だけ（README の「保存」）。
 * 鍵は 'uma-pc:' ＋ 名前。書き出し・取り込みの対象にならない。
 */
(function () {
	'use strict';
	const P = 'uma-pc:';
	const memo = {};
	window.UmaPc.prefs = {
		get: function (name, fallback) {
			let raw = null;
			try { raw = localStorage.getItem(P + name); } catch (e) { raw = null; }
			if (raw === null) return name in memo ? memo[name] : fallback;
			try { return JSON.parse(raw); } catch (e) { return fallback; }
		},
		set: function (name, value) {
			memo[name] = value;
			try { localStorage.setItem(P + name, JSON.stringify(value)); } catch (e) { /* 保存できなくても、この画面の中では使える */ }
		}
	};
})();
