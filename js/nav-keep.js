/* js/nav-keep.js — ほかのツールへ移って戻っても、読み取った画像と結合画像を残す（UmaStar・UmaExam・Deck が読む）。
 *
 * ■ 移り方
 *   UmaStar・UmaExam へのリンクは、同じタブの履歴にそのページがあれば、新しく開かずにその履歴へ移る（ブラウザの「戻る」と同じ）。
 *   ブラウザがページを残していれば、画像も結合画像もそのまま戻る。残していなければ、読み直しになる（今までと同じ）。
 *   履歴に無い・Navigation API が無い・Ctrl などを押した・新しいタブで開くリンクは、ふつうのリンクのまま。
 * ■ 戻ったページが古いままにならないように（ブラウザの「戻る」「進む」も同じ）
 *   離れるときの localStorage を控え、戻ったときに比べる。
 *   - ほかのタブの変更と同じように取り込めるもの（Deck の親・テーマ。UmaStar の保存データ）は、storage の知らせを出して取り込む。
     Deck の親は、鍵が変わっていなくても毎回知らせる。
 *   - このページに関係の無いものは、そのまま。
 *   - それ以外が変わっていたら、読み直す（画像は消えるが、古い中身で保存データを上書きしない）。
 *   読み取りや取り込みの途中で離れたときも、読み直す。画面の共有は、離れるときに止める。
 * 鍵を足すときは、ほかのページが変えてもこのページに関係しないものだけを下の IGNORE・OTHERS に足す（足し忘れると、読み直しになるだけ）。
 */
(function () {
	'use strict';
	const TOOLS = /\/(special|exam)\.html$/;
	const PAGE = (TOOLS.exec(location.pathname) || [])[1] || '';
	const NOTE = 'uma-keep:reload';   // 読み直したわけ（sessionStorage。確かめ用）

	/* ---------- 画面の共有 ---------- */
	const shared = new Set();
	const md = navigator.mediaDevices;
	if (md && typeof md.getDisplayMedia === 'function') {
		const open = md.getDisplayMedia.bind(md);
		md.getDisplayMedia = function (o) {
			return open(o).then((stream) => { stream.getTracks().forEach((t) => shared.add(t)); return stream; });
		};
	}
	const sharing = () => Array.from(shared).some((t) => t.readyState === 'live');

	/* ---------- 移り方 ---------- */
	window.addEventListener('click', (e) => {
		if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		const a = e.composedPath().find((n) => n instanceof HTMLAnchorElement);
		if (!a || !a.href || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
		const nav = window.navigation;
		if (!nav || !nav.currentEntry || typeof nav.traverseTo !== 'function') return;
		const u = new URL(a.href);
		if (u.origin !== location.origin || u.search || u.hash || !TOOLS.test(u.pathname) || u.pathname === location.pathname) return;
		const now = nav.currentEntry.index;
		const hits = nav.entries().filter((x) => x.url && new URL(x.url).pathname === u.pathname);
		// 手前にあるいちばん近いもの。手前に無ければ、先にあるいちばん近いもの（戻ったあとで、また移るとき）
		const to = hits.filter((x) => x.index < now).pop() || hits.find((x) => x.index > now);
		if (!to) return;
		e.preventDefault();
		nav.traverseTo(to.key).committed.catch(() => { location.assign(a.href); });
	});

	if (!PAGE) return;   // Deck は、戻ったときの読み直しを js/deck-alpha.js と js/pc/deck/ が持つ

	/* ---------- 戻ったとき ---------- */
	// どのページが変えても、このページの中身に関係しない鍵
	const IGNORE = /^(uma-usage-|uma-shared-save-seq$|umaShare:|umaDeck:send$|uma-special-color-saved$|uma-pick-sort:|umaSkillDeck:(masterCache|extraCatalogCache|lastSet:|ocrHandoff:|stepTab))|-notice$/;
	// もう1つのツールと Deck だけが使う鍵
	const OTHERS = {
		special: /^(uma-exam-|uma-pc:(exam|deck)\.|umaSkillDeck:draft(Scope|Roster):exam)/,
		exam: /^(uma-special-|uma-star-|uma-pc:(umastar|deck)\.|umaSkillDeck:)/   // UmaExam は umaSkillDeck: の保存データを読まない
	}[PAGE];
	// ほかのタブの変更を取り込む受け手があるもの。UmaStar の保存データは js/uma-skill-deck-core.js の syncTabs（UmaExam には無い）
	const TAKEN = {
		special: /^(umaDeck:rev$|uma-tools-theme$|umaSkillDeck:(userData$|draft))/,
		exam: /^(umaDeck:rev|uma-tools-theme)$/
	}[PAGE];
	const DECK_REV = 'umaDeck:rev';   // Deck の親は、消す・直すでは鍵が変わらないので、戻るたびに読み直してもらう

	const readAll = () => {
		const o = {};
		try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } } catch (e) { return null; }
		return o;
	};
	/** 読み取り・結合・取り込みの途中か */
	function busy() {
		/* global busyBtnId, stitchInProgress, combinedInProgress, stitchRefreshBusy, videoBusy */
		return !!((typeof busyBtnId !== 'undefined' && busyBtnId)
			|| (typeof stitchInProgress !== 'undefined' && stitchInProgress)
			|| (typeof combinedInProgress !== 'undefined' && combinedInProgress)
			|| (typeof stitchRefreshBusy !== 'undefined' && stitchRefreshBusy)
			|| (typeof videoBusy !== 'undefined' && videoBusy)
			|| (window.UmaSkillResult && window.UmaSkillResult.busy())
			|| (window.UmaFactorSelectPanel && window.UmaFactorSelectPanel.busy())
			|| (window.UmaReadQueue && (window.UmaReadQueue.running() || window.UmaReadQueue.waiting())));
	}

	let left = null;
	window.addEventListener('pagehide', (e) => {
		left = null;
		if (!e.persisted) return;
		const cut = busy() || sharing();
		shared.forEach((t) => t.stop());
		shared.clear();
		left = { saved: readAll(), cut: cut };
	});
	window.addEventListener('pageshow', (e) => {
		if (!e.persisted || !left) return;
		const was = left, now = readAll();
		left = null;
		const changed = was.saved && now ? Array.from(new Set(Object.keys(was.saved).concat(Object.keys(now)))).filter((k) => was.saved[k] !== now[k]) : [];
		const mine = changed.filter((k) => !IGNORE.test(k) && !OTHERS.test(k));
		const stale = mine.filter((k) => !TAKEN.test(k));
		if (was.cut || !was.saved || !now || stale.length) {
			try { sessionStorage.setItem(NOTE, was.cut ? 'busy' : stale.join(' ')); } catch (x) { /* 確かめ用の控えが無いだけ */ }
			location.reload();
			return;
		}
		if (mine.indexOf(DECK_REV) < 0) mine.push(DECK_REV);
		mine.forEach((k) => window.dispatchEvent(new StorageEvent('storage', { key: k, oldValue: k in was.saved ? was.saved[k] : null, newValue: k in now ? now[k] : null, storageArea: localStorage })));
	});
})();
