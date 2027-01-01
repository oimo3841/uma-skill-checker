/* hooks.js — 使われ方を数える場所（新しいサイトだけ）。製品のファイルは変えず、ここから製品の関数と部品を見る。
 * 数えるのは usage-names.json の名前だけ。引数や画面の中身（画像・名前・読み取った結果）は読まない。
 * 新しい画面（js/pc/・js/sp/）の部品は Shadow DOM の中にあるので、押した物は composedPath() で見る。
 * 製品の関数の名前や部品の id を変えると数えなくなる。share-server/test-site.mjs が1つずつ確かめる。 */
(function () {
	'use strict';
	const U = window.UmaUse;
	if (!U) return;
	const $ = (s) => document.querySelector(s);
	/** 製品の関数を包む。戻り値はそのまま返し、済んだあとに after を呼ぶ */
	function wrap(name, before, after) {
		const f = window[name];
		if (typeof f !== 'function') return;
		window[name] = function (...args) {
			let ctx; try { ctx = before && before(args); } catch (e) { /* 数えそこねても、製品は止めない */ }
			const r = f.apply(this, args);
			if (after) Promise.resolve(r).then((v) => { try { after(v, args, ctx); } catch (e) { /* 同上 */ } }, () => {});
			return r;
		};
	}

	/* ---------- UmaStar・UmaExam ---------- */
	wrap('addPersonFiles', () => U.hit('in_image'));
	wrap('onVideoChosen', (a) => { const cap = !!(a[1] && a[1].capture); U.hit(cap ? 'in_window' : 'in_video'); return cap; },
		(v, a, cap) => { if (v && v.ok === false && !v.aborted && v.error) U.hit(cap ? 'fail_window' : 'fail_video'); });
	wrap('showCaptureFail', () => U.hit('fail_window'));
	wrap('processImages', (a) => {
		let n = 0; try { /* UmaExam には capturePersonImages が無く、押した時点の控え（run）か画面の persons を見る */ const im = (a[0] && (a[0].images || a[0].run)) || (window.capturePersonImages ? window.capturePersonImages() : { files: persons.map((p) => p.files) }); n = im.files.reduce((s, x) => s + x.length, 0); } catch (e) { /* 数えられない */ }
		if (n) { U.hit('ocr_start'); U.bucket('imgs', n); }
		return { n, t: performance.now() };
	}, (ok, a, c) => {
		if (!c || !c.n) return;
		if (ok) { U.hit('ocr_done'); U.bucket('sec', (performance.now() - c.t) / 1000); }
		else { const e = $('#error-wrap'); if (e && !e.classList.contains('hidden')) U.hit('fail_ocr'); }
	});
	wrap('runImageStitching', () => U.hit('stitch_start'), (m) => { if (m === true || (m && m.anySuccess)) U.hit('stitch_done'); if (m && m.anyFailure) U.hit('fail_stitch'); });
	wrap('sendToDeckAlpha', () => U.hit('deck_send'));
	wrap('copyToClipboard', () => U.hit('copy'));
	wrap('copySkillList', () => U.hit('copy'));
	wrap('copyMelopSet', () => U.hit('copy'));
	wrap('openStitchSettings', () => U.hit('stitch_set'));
	wrap('openStitchColor', () => U.hit('stitch_color'));

	/* ---------- 押した部品 ---------- */
	const CLICKS = [
		['a[download][href]', 'saved', (el) => /\.png$/i.test(el.getAttribute('download') || '')],
		['[data-act="outside-open"]', 'osusume'],
		['#supBtn', 'osusume'],
		['#recB', 'deck_b'],
		['#cov', 'deck_pair'],
		['[data-tab="plan"]', 'deck_plan'],
		['#exportBtn, [data-xp]', 'deck_out'],
		['#sheetIn [data-put]', 'code_add'],
		['[data-a="tab"][data-v="race"]', 'race_rank'], // PC の Deck の「レース別」
		['[data-a="copymiss"], .sp-copy', 'unowned_copy'],
		['[data-act="name-commit"], [data-a="nmok"]', 'set_save'],
	];
	// 製品の処理が押した部品を作り直す前に見る（捕まえる側で受ける）
	const pressed = (e) => { const t = e.composedPath()[0]; return t instanceof Element ? t : null; };
	document.addEventListener('click', (e) => {
		const t = pressed(e);
		if (!t) return;
		for (const [sel, name, test] of CLICKS) { const el = t.closest(sel); if (el && (!test || test(el))) U.hit(name); }
	}, true);
	// 名前の欄で Enter を押して保存したとき
	document.addEventListener('keydown', (e) => { const t = pressed(e); if (e.key === 'Enter' && !e.isComposing && t && t.matches('#us-nmi, [data-usd-el="name"]')) U.hit('set_save'); }, true);
	document.addEventListener('change', (e) => { if (e.target && e.target.id === 'scope-mode-efficiency' && e.target.checked) U.hit('eff'); }, true);

	/* ---------- 画面に出たものを見る ---------- */
	const SEEN = [
		['.share-code-note:not([hidden])', 'code_make'],
		['#sheetIn [data-put]', 'code_open'],
		['#sheetIn .sp-pair', 'race_rank'], // スマホの Deck のセットの一覧の「2人の組」
		['#body .okbox', 'deck_reg_done'],
		['#deck-alpha-send-note .dads-band', 'deck_reg_done'], // 結果の画面からそのまま登録したとき
	];
	const pageKind = document.querySelector('script[data-page]');
	if (pageKind && pageKind.dataset.page === 'deck-reg') U.hit('deck_reg_open');
	const todo = new Set(SEEN);
	const look = () => { for (const s of todo) if ($(s[0])) { U.hit(s[1]); todo.delete(s); } if (!todo.size) mo.disconnect(); };
	const mo = new MutationObserver(look);
	mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });

	/* ---------- 共有コードの通信（どの画面から出しても通る所） ---------- */
	const send = window.fetch;
	window.fetch = function (input, init) {
		const r = send.apply(this, arguments);
		if (String((input && input.url) || input).startsWith('api/p')) {
			const method = (init && init.method) || 'GET';
			r.then((res) => { if (!res.ok) U.hit('code_fail'); else if (method === 'GET') U.hit('code_open'); else if (method === 'POST') U.hit('code_make'); }, () => U.hit('code_fail'));
		}
		return r;
	};

	/* ---------- 新しい画面と前の画面 ---------- */
	const E = window.UMA_PC_ENTRY;
	function seeForm() {
		const ui = document.documentElement.getAttribute('data-ui');
		const form = ui || (E && E.form()) || (matchMedia('(min-width: 1200px)').matches ? 'pc' : 'sp');
		U.hit(form + (ui ? '_new' : '_old'));
	}
	setTimeout(seeForm, 3000); // 新しい画面が出るのを待ってから見る
	window.addEventListener('uma-ui', seeForm);
	if (E) {
		// 右上の切り替えを押したときだけ E.save を通る（窓の幅で入れ替わったときは通らない）
		const save = E.save;
		E.save = function (ui) { U.hit(ui === 'new' ? 'to_new' : 'to_old'); return save.apply(this, arguments); };
	}

	/* ---------- 画面のエラー（中身は送らない。起きたことだけ） ---------- */
	window.addEventListener('error', (e) => { if (e.filename && e.filename.startsWith(location.origin)) U.hit('js_error'); });
	window.addEventListener('unhandledrejection', () => U.hit('js_error'));
})();
