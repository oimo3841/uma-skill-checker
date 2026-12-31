/* js/pc/bridge.js — 今のページの変数・関数との「つなぎ」の共通の部分。ページごとの分は bridge-special.js・bridge-exam.js・bridge-deck.js。
 * 今のページの let / const / function は、あとから読むこのファイルたちからも名前で引ける。引いてよい名前は definePage の表に書く
 * （表に無い名前を直接使わない。ページの側で名前が変わったときに、tests/pc/ がこの表で見つけるため）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const names = {};

	/** 使う名前を足す。page は 'special'・'exam'・'both'。table は { 名前: function () { return 名前; } }（この形だけ） */
	UmaPc.definePage = function (page, table) {
		if (page === UmaPc.page || page === 'both') Object.assign(names, table);
	};

	/** cond が真になるまで待つ（ページの準備は終わりを知らせないため）。準備の途中は、まだ宣言が済んでいない名前で例外になる */
	function until(cond, ms) {
		const end = Date.now() + (ms || 60000);
		return new Promise((ok, ng) => {
			(function look() {
				let v = false;
				try { v = cond(); } catch (e) { v = false; }
				if (v) return ok();
				if (Date.now() > end) return ng(new Error('今の画面の準備が終わらない'));
				setTimeout(look, 30);
			})();
		});
	}

	/** 今の画面のトーストを、新しい画面のあいだは新しい画面に出す */
	function hookToast() {
		const old = window.showToast;
		if (typeof old !== 'function' || old.umaPc) return;
		const fn = function (msg, kind) {
			if (UmaPc.isActive()) UmaPc.shell.toast(msg, { kind: kind });
			else old(msg, kind);
		};
		fn.umaPc = true;
		window.showToast = fn;
	}

	let readyPromise = null;
	/** def: { until: 準備が済んだかの関数, init: 済んだあと1回だけ, showOld: 今の画面を出すとき } */
	UmaPc.makeBridge = function (def, extra) {
		const bridge = {
			page: UmaPc.page,
			/** 今の画面の部品とデータが使えるようになったら終わる */
			ready: function () {
				if (!readyPromise) readyPromise = until(def.until).then(() => { hookToast(); if (def.init) return def.init(); });
				return readyPromise;
			},
			/** 今のページの変数の、いまの値 */
			get: function (name) {
				if (!names[name]) throw new Error('definePage に無い名前: ' + name);
				return names[name]();
			},
			/** 今のページの関数を呼ぶ */
			call: function (name) {
				return this.get(name).apply(null, Array.prototype.slice.call(arguments, 1));
			},
			has: function (name) { return !!names[name]; },
			until: until,
			/** 今のページの変数を変えたあとに呼ぶ（作ってある画面の全部に refresh('changed') が届く） */
			changed: function () { UmaPc.shell.refreshAll('changed'); },
			showOld: function () { return def.showOld ? def.showOld() : undefined; }
		};
		// extra の get は、値に直さずそのまま移す（ページの準備が済む前に読むと例外になり、済んだあとも古い値のままになる）
		UmaPc.bridge = Object.defineProperties(bridge, Object.getOwnPropertyDescriptors(extra || {}));
	};
})();
