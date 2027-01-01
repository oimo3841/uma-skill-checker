/* menu.js — 「ツール切り替え」に、新しいサイトだけの項目（関連リンク・データの引き継ぎ・データの扱い）を足す。
 * 関連リンクは、今の画面のメニューでは UmaStar と UmaExam だけ。中身（window.UMA_LINKS）が無ければ項目を出さない。
 * 新しい PC版は、Deck を含めて左の列の「お知らせ」の上に置き、ボタンのそばの小窓で開く。 */
(function () {
	'use strict';
	const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
	const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
	const svg = (d, size) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
	const ICON = {
		link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
		move: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
		data: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
		out: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
	};

	/* ---------- β版の印（新しいサイトだけ・1か所＝ツールの切り替えの所） ---------- */
	const beta = () => el('<span class="uma-beta" style="margin-left:4px;padding:0 4px;border:1px solid currentColor;border-radius:3px;font-size:10px;font-weight:700;line-height:15px;white-space:nowrap">β版</span>');
	const toolBtn = document.getElementById('tool-dropdown-btn') || document.getElementById('toolBtn');
	if (toolBtn) {
		const b = beta();
		if (toolBtn.id === 'toolBtn') { // Deck の見出しは幅に余りが無いので、ボタンの中で絵の下に置く（ボタンの大きさは変えない）
			toolBtn.style.flexDirection = 'column';
			b.style.cssText += ';margin:2px 0 0;padding:0 2px;font-size:8px;line-height:10px;letter-spacing:0';
		}
		toolBtn.append(b);
	}
	const railBeta = () => {
		const root = document.getElementById('pc-root');
		const news = root && root.shadowRoot && root.shadowRoot.querySelector('nav [data-pc="news"]');
		if (!news) return false;
		const b = beta();
		b.style.cssText += ';align-self:center;margin:0 0 4px';
		news.before(b);
		return true;
	};
	if (!railBeta()) {
		const seen = new MutationObserver(() => { if (railBeta()) seen.disconnect(); });
		seen.observe(document.body, { childList: true });
	}

	/* ---------- UmaStar・UmaExam のメニュー ---------- */
	const announce = document.getElementById('announce-menu-btn');
	if (announce) {
		const cls = 'flex w-full items-center gap-3 p-2.5 rounded-xl hover:bg-slate-100/80 transition-colors cursor-pointer text-left';
		const body = (icon, label) => '<span class="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">' + svg(ICON[icon], 16) + '</span><span class="text-xs font-bold text-slate-800">' + label + '</span>';
		const items = [];
		if (window.UMA_LINKS) {
			const b = el('<button type="button" id="links-menu-btn" class="' + cls + '">' + body('link', '関連リンク') + '</button>');
			b.onclick = () => { closeMenu(); openLinks(); };
			items.push(b);
		}
		items.push(el('<a href="move.html" id="move-menu-link" class="' + cls + '">' + body('move', 'データの引き継ぎ') + '</a>'));
		items.push(el('<a href="data.html" id="data-menu-link" class="' + cls + '">' + body('data', 'データの扱い') + '</a>'));
		announce.after(...items);
	}
	/* ---------- 関連リンクの中身（今の画面と新しい PC版で同じ形） ---------- */
	const entries = () => window.UMA_LINKS.map((en) => '<section class="links-en">' + en.links.map((l) => '<a class="links-a" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer"><span><b>' + esc(l.title) + (l.tail ? '<span>' + esc(l.tail) + '</span>' : '') + '</b>' + (l.note ? '<small>' + esc(l.note) + '</small>' : '') + '</span>' + svg(ICON.out, 14) + '</a>').join('')
		+ '<p>' + esc(en.text) + '</p><p class="links-by">' + esc(en.by) + '</p></section>').join('');
	const rules = (line, edge, hover, ink, muted, round) => '.links-en{padding:10px 0 12px;border-bottom:2px solid ' + line + '}.links-en:last-child{border-bottom:0}'
		+ '.links-a{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px;padding:7px 10px;border:1px solid ' + edge + ';border-radius:' + round + ';color:' + ink + ';text-decoration:none}'
		+ '.links-a+.links-a{margin-top:8px}.links-a:hover{background:' + hover + '}.links-a svg{flex:none;width:14px;height:14px}.links-a>span{min-width:0}'
		+ '.links-a b{display:block;font-size:14px;line-height:20px}.links-a b span{display:block;white-space:nowrap}.links-a small{display:block;font-size:11px;line-height:16px;color:' + muted + '}'
		+ '.links-en p{margin:10px 0 0;font-size:12px;line-height:19px;color:' + muted + '}.links-en p.links-by{margin-top:6px;font-size:11px;line-height:16px}';

	/* ---------- 新しい PC版。左の列は、あとから作られる ---------- */
	if ((announce || document.getElementById('toolBtn')) && window.UMA_LINKS) {
		const add = () => {
			const root = document.getElementById('pc-root');
			const news = root && root.shadowRoot && root.shadowRoot.querySelector('nav [data-pc="news"]');
			if (!news) return false;
			const b = el('<button type="button" id="links-rail-btn">' + svg(ICON.link, 24) + '関連リンク</button>');
			b.onclick = () => window.UmaPc.shells.pc.openPop('関連リンク', (box) => {
				box.innerHTML = '<style>' + rules('var(--color-line)', 'var(--color-line)', 'var(--color-band)', 'var(--color-ink)', 'var(--color-subink)', '3px') + '</style>' + entries();
			}, null, { anchor: b, width: 440, side: 'right' });
			news.before(b);
			return true;
		};
		if (!add()) {
			const seen = new MutationObserver(() => { if (add()) seen.disconnect(); });
			seen.observe(document.body, { childList: true });
		}
	}

	/* ---------- 新しい PC版のお知らせ・更新履歴の小窓：右上の「×」の左に、引き継ぎとデータの扱い ---------- */
	const newsLinks = (root) => {
		const head = root.querySelector('#pop .pc-pop-head');
		if (!head || head.querySelector('.uma-news-links') || (window.UmaPc.form && window.UmaPc.form() !== 'pc')) return;
		const title = head.querySelector('b');
		if (!head.querySelector('.notice-tabs') && !(title && title.textContent === '更新履歴')) return;
		head.querySelector('.x').before(el('<span class="uma-news-links" style="display:flex;gap:14px;margin-left:auto;margin-right:10px;align-items:center;font-size:12px;font-weight:400;white-space:nowrap">'
			+ '<a href="move.html" style="color:var(--color-subink)">データの引き継ぎ</a><a href="data.html" style="color:var(--color-subink)">データの扱い</a></span>'));
	};
	const watchNews = () => {
		const root = document.getElementById('pc-root');
		if (!root || !root.shadowRoot) return false;
		const sh = root.shadowRoot;
		new MutationObserver(() => newsLinks(sh)).observe(sh, { childList: true, subtree: true });
		newsLinks(sh);
		return true;
	};
	if (!watchNews()) {
		const seen = new MutationObserver(() => { if (watchNews()) seen.disconnect(); });
		seen.observe(document.body, { childList: true });
	}

	function closeMenu() { const m = document.getElementById('tool-dropdown-menu'); if (m) m.classList.add('hidden'); }

	/* ---------- 関連リンクの小窓 ---------- */
	let box = null, shade = null, back = null;
	function build() {
		const style = document.createElement('style');
		style.textContent = '.links-body{padding:0 16px 8px;overflow-y:auto;min-height:0;flex:1}'
			+ rules('var(--uma-border)', 'var(--uma-control-border)', 'var(--uma-surface-muted)', 'var(--uma-text)', 'var(--uma-text-muted)', 'var(--uma-r-md)');
		document.head.appendChild(style);
		shade = el('<div class="uma-overlay-backdrop" id="links-backdrop" hidden></div>');
		box = el('<div id="links-box" class="uma-overlay notice-dialog" hidden role="dialog" aria-modal="true" aria-labelledby="links-title"><div class="help-head"><h2 id="links-title" class="help-title">関連リンク</h2><button id="links-close" type="button" aria-label="閉じる" class="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer">' + svg('<path d="M18 6 6 18M6 6l12 12"/>', 20) + '</button></div><div class="links-body">'
			+ entries() + '</div></div>');
		document.body.append(shade, box);
		shade.onclick = closeLinks;
		box.querySelector('#links-close').onclick = closeLinks;
	}
	function openLinks() {
		if (!box) build();
		back = document.getElementById('tool-dropdown-btn');
		shade.hidden = box.hidden = false;
		box.querySelector('#links-close').focus();
	}
	function closeLinks() { shade.hidden = box.hidden = true; if (back) back.focus(); }
	document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box && !box.hidden) { e.stopImmediatePropagation(); closeLinks(); } }, true);

	/* ---------- Deck の「ツール切り替え」（押すたびに作り直される一覧） ---------- */
	const sheet = document.getElementById('sheetIn');
	if (sheet) {
		new MutationObserver(() => {
			const log = sheet.querySelector('.list > #logOpen');
			if (!log || log.parentElement.querySelector('[href="move.html"]')) return;
			log.after(el('<a href="move.html"><span>データの引き継ぎ</span></a>'), el('<a href="data.html"><span>データの扱い</span></a>'));
		}).observe(sheet, { childList: true, subtree: true });
	}
})();
