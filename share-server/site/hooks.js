/* hooks.js — 使われ方を数える場所（新しいサイトだけ）。製品のファイルは変えず、ここから製品の関数と部品を見る。
 * 数えるのは usage-names.json の名前だけ。引数や画面の中身（画像・名前・読み取った結果）は読まない。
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
		let n = 0; try { const im = (a[0] && a[0].images) || window.capturePersonImages(); n = im.files.reduce((s, x) => s + x.length, 0); } catch (e) { /* 数えられない */ }
		if (n) { U.hit('ocr_start'); U.bucket('imgs', n); }
		return { n, t: performance.now() };
	}, (ok, a, c) => {
		if (!c || !c.n) return;
		if (ok) { U.hit('ocr_done'); U.bucket('sec', (performance.now() - c.t) / 1000); }
		else { const e = $('#error-wrap'); if (e && !e.classList.contains('hidden')) U.hit('fail_ocr'); }
	});
	wrap('runImageStitching', () => U.hit('stitch_start'), (m) => { if (m && m.anySuccess) U.hit('stitch_done'); if (m && m.anyFailure) U.hit('fail_stitch'); });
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
	];
	// 製品の処理が押した部品を作り直す前に見る（捕まえる側で受ける）
	document.addEventListener('click', (e) => {
		if (!(e.target instanceof Element)) return;
		for (const [sel, name, test] of CLICKS) { const el = e.target.closest(sel); if (el && (!test || test(el))) U.hit(name); }
	}, true);
	document.addEventListener('change', (e) => { if (e.target && e.target.id === 'scope-mode-efficiency' && e.target.checked) U.hit('eff'); }, true);

	/* ---------- 画面に出たものを見る ---------- */
	const SEEN = [
		['.share-code-note:not([hidden])', 'code_make'],
		['#sheetIn [data-put]', 'code_open'],
		['#body .okbox', 'deck_reg_done'],
		['#deck-alpha-send-note .dads-band', 'deck_reg_done'], // 結果の画面からそのまま登録したとき
	];
	const pageKind = document.querySelector('script[data-page]');
	if (pageKind && pageKind.dataset.page === 'deck-reg') U.hit('deck_reg_open');
	const todo = new Set(SEEN);
	const look = () => { for (const s of todo) if ($(s[0])) { U.hit(s[1]); todo.delete(s); } if (!todo.size) mo.disconnect(); };
	const mo = new MutationObserver(look);
	mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
})();
