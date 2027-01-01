/* js/share-guide.js — 前のサイト（GitHub Pages）だけの案内。共有コードは新しいサイトで使えることと、移り方を出し、ツールの切り替えの所に「旧サイト」の印を付ける。
 * special.html・exam.html は share-code.js のあと、Deck は data-next の deck-alpha-share.js のあとに読む。
 * 新しいサイトは共有コードの場所（js/share-config.js）が入るので何もしない。手元と検査は住所が違うので何もしない。
 * 移り方の行き先（hikitsugi.html）は、share-server/build-old.mjs が作って前のサイトに置くページ。置く前にこの部品を公開しない。
 */
(function () {
	'use strict';
	const SHARE_GUIDE_JS_VERSION = '2027-01-01v';
	if (location.hostname !== 'oimo3841.github.io' || (window.UmaShare && window.UmaShare.enabled)) return;

	const TEXT = {
		site: '旧サイト',
		siteDeck: '旧版', // Deck のボタンは幅が狭いので短くする
		button: '共有コード',
		deck: 'コードで追加',
		title: 'このサイトでは共有コードを使えません',
		lead: '新しいサイト（UmaSheet）で使えます。移り方：',
		step1: '下の「引き継ぎのページへ」を押す',
		step2: '開いたページで「引き継いで開く」を押す',
		keep: '登録した親やセット、設定も引き継げます。',
		image: 'いまの結合画像は引き継がれません。新しいサイトで作り直してください。',
		go: '引き継ぎのページへ',
		close: '閉じる',
	};
	const GUIDE_URL = 'hikitsugi.html';

	/* 中身。色と大きさは置く画面ごと（.sg は下の CSS と、PC版の小窓の中の CSS） */
	const body = (stitch) => '<p>' + TEXT.lead + '</p><ol><li>' + TEXT.step1 + '</li><li>' + TEXT.step2 + '</li></ol><p>' + TEXT.keep + '</p>' + (stitch ? '<p>' + TEXT.image + '</p>' : '');
	const link = (cls) => '<a class="' + cls + '" href="' + GUIDE_URL + '" target="_blank" rel="noopener">' + TEXT.go + '</a>';
	const CSS = '.sg{font-size:13px;line-height:1.7}.sg p{margin:0 0 6px}.sg ol{margin:0 0 6px;padding-left:1.4em;list-style:decimal}';

	/* ---------- UmaStar・UmaExam（前の画面） ---------- */
	let box = null, shade = null, back = null;
	function build() {
		shade = document.createElement('div');
		shade.className = 'uma-overlay-backdrop';
		shade.id = 'share-guide-backdrop';
		box = document.createElement('div');
		box.id = 'share-guide';
		box.className = 'uma-overlay notice-dialog';
		box.setAttribute('role', 'dialog');
		box.setAttribute('aria-modal', 'true');
		box.setAttribute('aria-labelledby', 'share-guide-title');
		box.innerHTML = '<div class="help-head"><h2 id="share-guide-title" class="help-title">' + TEXT.title + '</h2><button type="button" class="sg-x" aria-label="' + TEXT.close + '">✕</button></div>' +
			'<div class="sg sg-pad">' + body(true) + link('uma-btn uma-btn--primary sg-go') + '</div>';
		shade.hidden = box.hidden = true;
		document.body.append(shade, box);
		shade.onclick = close;
		box.querySelector('.sg-x').onclick = close;
		box.querySelector('.sg-go').addEventListener('click', close);
	}
	function open(from) {
		if (!box) build();
		back = from;
		shade.hidden = box.hidden = false;
		box.querySelector('.sg-x').focus();
	}
	function close() { shade.hidden = box.hidden = true; if (back && back.isConnected) back.focus(); }
	document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box && !box.hidden) { e.stopImmediatePropagation(); close(); } }, true);

	/** 結合画像の見出しの行。保存のリンクの前にボタンを置く（新しいサイトの［共有コード］と同じ場所） */
	function attach(header, downloadLink) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'uma-btn uma-btn--secondary share-guide-btn';
		b.textContent = TEXT.button;
		b.onclick = () => open(b);
		header.insertBefore(b, downloadLink);
	}

	/* ---------- 新しい PC版（囲いの中。ページの CSS は届かない） ---------- */
	const pcShell = () => window.UmaPc && window.UmaPc.shells.pc;
	function openPc() {
		pcShell().openPop(TEXT.title, (el) => {
			el.innerHTML = '<style>' + CSS + '.sg .u-btn{display:flex;justify-content:center;text-decoration:none;margin-top:10px}</style><div class="sg">' + body(true) + link('u-btn p') + '</div>';
		});
	}
	/** 結合画像の列（js/pc/import/view.js が呼ぶ） */
	const pcButton = (view) => view.button(TEXT.button, 'u-btn lg', openPc, { 'data-sg': '' });
	/** Deck の「親を登録」の小窓（js/pc/deck/windows.js が、開いたあとに呼ぶ） */
	function pcRegister() {
		const root = document.getElementById('pc-root');
		const at = root && root.shadowRoot && root.shadowRoot.querySelector('#pop .pc-pop-body');
		if (!at) return;
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'u-btn';
		b.textContent = TEXT.deck;
		b.onclick = () => pcShell().openPop(TEXT.title, (el) => {
			el.innerHTML = '<style>' + CSS + '.sg .u-btn{display:flex;justify-content:center;text-decoration:none;margin-top:10px}</style><div class="sg">' + body(false) + link('u-btn p') + '</div>';
		});
		const p = document.createElement('p');
		p.append(b);
		at.append(p);
	}

	/* ---------- 新しいサイトができた知らせ。1回だけ出し、ほかの小窓が開いている間は待つ ---------- */
	const NEWS = { title: 'UmaSheet（β版）ができました', lead: '登録した親やセットを引き継いで使えます。このサイトもそのまま使えます。', go: '引き継いで開く', later: 'あとで' };
	const NEWS_KEY = 'uma-sheet-launch-notice', NEWS_ID = '2027-01-01-umasheet';
	const newsBody = (go, later) => '<div class="sg"><p>' + NEWS.lead + '</p><a class="' + go + '" href="' + GUIDE_URL + '">' + NEWS.go + '</a><button type="button" class="' + later + '" data-sg-later>' + NEWS.later + '</button></div>';
	function showNews() {
		const form = document.documentElement.dataset.ui === 'pc' && window.UmaPc && window.UmaPc.form ? window.UmaPc.form() : '';
		if (document.documentElement.dataset.ui === 'pc') {
			const sh = pcShell() && pcShell().root;
			if (form !== 'pc' || !sh || !sh.querySelector('nav [data-pc="news"]') || !sh.querySelector('#pop').hidden) return false;
			pcShell().openPop(NEWS.title, (el) => {
				el.innerHTML = '<style>' + CSS + '.sg .u-btn{display:flex;justify-content:center;width:100%;text-decoration:none;margin-top:10px}</style>' + newsBody('u-btn p', 'u-btn');
				el.querySelector('[data-sg-later]').onclick = () => pcShell().closePop();
			});
			return true;
		}
		const ui = window.__deckAlphaUI;
		if (document.getElementById('toolBtn')) { // Deck（前の画面）
			const sheet = document.getElementById('sheet');
			if (!ui || !sheet || !sheet.hidden) return false;
			ui.openSheet('<h2 id="sheetTitle">' + NEWS.title + '</h2><div class="sg"><p>' + NEWS.lead + '</p></div><div class="acts"><a class="btn pri" href="' + GUIDE_URL + '">' + NEWS.go + '</a><button class="btn" type="button" data-sg-later>' + NEWS.later + '</button></div>');
			document.querySelector('#sheetIn [data-sg-later]').onclick = () => ui.closeSheet();
			return true;
		}
		const other = document.querySelectorAll('.uma-overlay, .uma-overlay-backdrop, [role="dialog"]');
		if ([...other].some((x) => x.offsetParent !== null || getComputedStyle(x).display !== 'none' && !x.hidden && x.getClientRects().length)) return false;
		const dim = document.createElement('div'), win = document.createElement('div');
		dim.className = 'uma-overlay-backdrop';
		win.id = 'sheet-news';
		win.className = 'uma-overlay notice-dialog';
		win.setAttribute('role', 'dialog');
		win.setAttribute('aria-modal', 'true');
		win.setAttribute('aria-label', NEWS.title);
		win.innerHTML = '<div class="help-head"><h2 class="help-title">' + NEWS.title + '</h2></div><div class="sg-pad">' + newsBody('uma-btn uma-btn--primary sg-go', 'sg-later') + '</div>';
		document.body.append(dim, win);
		const done = () => { dim.remove(); win.remove(); document.removeEventListener('keydown', esc, true); };
		const esc = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); done(); } };
		document.addEventListener('keydown', esc, true);
		dim.onclick = done;
		win.querySelector('[data-sg-later]').onclick = done;
		win.querySelector('.sg-go').focus();
		return true;
	}
	function announceSheet() {
		try { if (localStorage.getItem(NEWS_KEY) === NEWS_ID) return; } catch (e) { return; }
		let tries = 0;
		const tick = () => {
			if (showNews()) { try { localStorage.setItem(NEWS_KEY, NEWS_ID); } catch (e) { /* 覚えられない端末では次も出る */ } return; }
			if (++tries < 600) setTimeout(tick, 500);
		};
		// ページ自身のお知らせが先に開くのを待つ
		setTimeout(tick, 1500);
	}

	const style = document.createElement('style');
	style.textContent = CSS +
		'#share-guide .sg-pad{padding:0 16px 16px;overflow-y:auto;min-height:0}#share-guide .help-title{font-size:15px;line-height:1.5}' +
		'#share-guide .sg-x{flex:none;width:32px;height:32px;border:0;background:none;color:inherit;font-size:16px;cursor:pointer}' +
		'#share-guide .sg-go{display:flex;justify-content:center;margin-top:10px;text-decoration:none}' +
		'#sheet-news .sg-pad{padding:0 16px 16px}#sheet-news .help-title{font-size:15px;line-height:1.5}#sheet-news .sg-go{display:flex;justify-content:center;width:100%;margin-top:10px;text-decoration:none}' +
		'#sheet-news .sg-later{display:block;width:100%;min-height:40px;margin-top:6px;border:0;background:none;color:inherit;font-weight:700;cursor:pointer}' +
		'#sheetIn .acts a.btn{display:flex;align-items:center;justify-content:center;text-decoration:none}' +
		'.share-guide-btn{flex:none;white-space:nowrap}' +
		/* 共有コードのボタンと同じく、狭い幅ではセット名を出さない（js/share-code.js） */
		'@media (max-width:429px){.stitch-set-head:has(> .share-guide-btn) > p{display:none}.stitch-set-head:has(> .share-guide-btn){justify-content:flex-end}}' +
		'.uma-old{margin-left:4px;padding:0 4px;border:1px solid currentColor;border-radius:3px;font-size:10px;font-weight:700;line-height:13px;white-space:nowrap}' +
		/* Deck の見出しは幅に余りが無い（セット名が削れる）ので、34px のボタンの中で図の下に置く。札の形と字は新しいサイトの「β版」と同じ */
		'#toolBtn:has(> .uma-old){flex-direction:column}#toolBtn > .uma-old{margin:2px 0 0;padding:0 2px;font-size:8px;line-height:10px;letter-spacing:0}';
	document.head.appendChild(style);

	/* ---------- 画面の部品ができてから（special・exam は <head> で読むので、まだ無い） ---------- */
	function place() {
		/* ---------- Deck（前の画面） ---------- */
		const pane = document.querySelector('.pane[data-pane="parent"]');
		if (pane) {
			const line = document.createElement('div');
			line.className = 'it';
			line.innerHTML = '<span class="opts"><button class="btn" type="button" id="shareGuideBtn">' + TEXT.deck + '</button></span>';
			pane.appendChild(line);
			line.querySelector('button').onclick = function openDeck() {
				const ui = window.__deckAlphaUI;
				if (!ui) return;
				ui.openSheet('<h2 id="sheetTitle">' + TEXT.title + '</h2><div class="sg">' + body(false) + '</div><div class="acts">' + link('btn pri') + '<button class="btn" type="button" data-sg-close>' + TEXT.close + '</button></div>');
				const sheet = document.getElementById('sheetIn');
				sheet.querySelector('[data-sg-close]').onclick = () => ui.closeSheet();
				sheet.querySelector('a[href="' + GUIDE_URL + '"]').addEventListener('click', () => ui.closeSheet());
			};
		}

		/* ---------- 「旧サイト」の印（新しいサイトの「β版」と同じ場所・同じ形。share-server/site/menu.js） ---------- */
		const badge = () => { const s = document.createElement('span'); s.className = 'uma-old'; s.textContent = TEXT.site; return s; };
		const toolBtn = document.getElementById('tool-dropdown-btn') || document.getElementById('toolBtn');
		if (toolBtn) {
			const b = badge();
			if (toolBtn.id === 'toolBtn') { // Deck。読み上げの名前には「旧サイト」を残す
				b.textContent = TEXT.siteDeck;
				const name = toolBtn.getAttribute('aria-label') + '（' + TEXT.site + '）';
				toolBtn.setAttribute('aria-label', name);
				toolBtn.title = name;
			}
			toolBtn.append(b);
		}
		const railBadge = () => {
			const root = document.getElementById('pc-root');
			const news = root && root.shadowRoot && root.shadowRoot.querySelector('nav [data-pc="news"]');
			if (!news) return false;
			const b = badge();
			b.style.cssText = 'align-self:center;margin:0 0 4px;padding:0 4px;border:1px solid currentColor;border-radius:3px;font-size:10px;font-weight:700;line-height:15px;white-space:nowrap';
			news.before(b);
			/* 結合画像の列は幅が狭いので、ボタンの字は折り返さず、入らないボタンを次の行へ送る */
			const st = document.createElement('style');
			st.textContent = '.acts>.u-btn[data-sg],.acts>.u-btn[data-sg]~.u-btn{white-space:nowrap}' +
				'.us .imp-st .acts:has(>[data-sg]){gap:4px}.us .imp-st .acts>.u-btn[data-sg],.us .imp-st .acts>.u-btn[data-sg]~.u-btn{flex:1 1 auto;width:auto;padding:4px 3px;white-space:nowrap}';
			root.shadowRoot.append(st);
			return true;
		};
		if (!railBadge()) {
			const seen = new MutationObserver(() => { if (railBadge()) seen.disconnect(); });
			seen.observe(document.body, { childList: true });
		}
	}
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place);
	else place();

	announceSheet();

	window.UmaShareGuide = Object.freeze({ version: SHARE_GUIDE_JS_VERSION, TEXT: TEXT, attach: attach, pcButton: pcButton, pcRegister: pcRegister });
})();
