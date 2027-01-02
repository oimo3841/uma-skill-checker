/* js/pc/shell.js — 新しい画面の囲い（Shadow DOM）と枠（画面の置き場・小窓・知らせ・キー・今の画面の部品を借りる）。
 * PC版とスマホ版（js/sp/shell.js）は、どちらも makeShell で作る。このファイルの終わりで PC版の枠（左の列・上の行）を作る。
 * 囲いの中には、ページの CSS（Tailwind・common.css）は届かない。見た目は css/pc/ だけで決まる。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const root = document.documentElement;
	const TOOLS = [
		{ page: 'special', icon: 'umastar', label: 'UmaStar', href: 'special.html' },
		{ page: 'exam', icon: 'umaexam', label: 'UmaExam', href: 'exam.html' },
		{ page: 'deck', icon: 'deck', label: 'Deck', href: 'deck-alpha.html' }
	];
	const THEME_LABEL = { auto: '自動', light: 'ライト', dark: 'ダーク' };

	/* ---- 今のページの、画面いっぱいの部品 ----
	 * 今のページの部品が body の直下に出す画面（結合画像に色を付ける画面など）を、枠の上にそのまま見せる。出ているあいだ、キーはその部品へ届ける */
	const layers = [];
	UmaPc.pageLayer = function (selector) {
		layers.push('body > ' + selector);
		const st = document.createElement('style');
		st.textContent = 'html[data-ui="pc"] body > ' + selector + ':not(#pc-root):not(#pc-switch), html[data-ui="sp"] body > ' + selector + ':not(#sp-root) { display: flex !important; z-index: 2147483002 !important; }';
		document.head.appendChild(st);
	};
	const layerOpen = () => layers.some((s) => document.querySelector(s));

	/** 枠を1つ作る。opt: { form:'pc'|'sp', home:はじめの画面, css:[読む CSS], html:()=>枠の HTML, wire(枠の部品, 探す関数), onPop(開いているか) }
	 *  html には #top・#screen・#ov・#pop・#toast が要る。[data-pc="theme"] があれば、画面の色の名前を付ける */
	UmaPc.makeShell = function (opt) {
	let host = null, sh = null, frame = null, current = '';
	const mounted = new Map();   // 画面の名前 → { top, body, def, ready }
	const $ = (s) => sh.querySelector(s);

	function addCss(path) {
		const href = UmaPc.url(path);
		const had = Array.from(sh.querySelectorAll('link')).find((l) => l.getAttribute('href') === href);
		if (had) return had.umaReady;
		const l = document.createElement('link');
		l.rel = 'stylesheet';
		l.umaReady = new Promise((ok, ng) => { l.onload = () => ok(); l.onerror = () => ng(new Error('読み込めない: ' + path)); });
		l.href = href;
		sh.insertBefore(l, frame);
		return l.umaReady;
	}

	function syncTheme() {
		if (!frame) return;
		frame.classList.toggle('dark', root.getAttribute('data-theme') === 'dark');
		const b = $('[data-pc="theme"]');
		if (!b) return;
		const mode = window.UmaTheme ? window.UmaTheme.get() : 'auto';
		b.title = '画面の色：' + THEME_LABEL[mode];
		b.setAttribute('aria-label', b.title);
	}

	/** UmaStar の上の帯の色（js/pc/boot.js の setRace） */
	function syncRace() { if (frame && UmaPc.race) frame.dataset.race = UmaPc.race; }

	function nextTheme() {
		if (!window.UmaTheme) return;
		const order = ['auto', 'light', 'dark'];
		window.UmaTheme.set(order[(order.indexOf(window.UmaTheme.get()) + 1) % 3]);
		syncTheme();
	}
	/** 縮めて出すとき（js/pc/boot.js の fitZoom） */
	function syncZoom() {
		if (!host || opt.form !== 'pc') return;
		host.style.zoom = UmaPc.z === 1 ? '' : UmaPc.z;
		host.style.setProperty('--z', UmaPc.z);
	}
	const themeLabel = () => THEME_LABEL[window.UmaTheme ? window.UmaTheme.get() : 'auto'];

	async function start() {
		host = document.createElement('div');
		host.id = opt.form + '-root';
		host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483000;visibility:hidden';
		sh = host.attachShadow({ mode: 'open' });
		sh.addEventListener('click', (e) => {
			const b = e.composedPath()[0].closest && e.composedPath()[0].closest(PRESSABLE);
			if (b) press = { rect: UmaPc.rect(b), inPop: !!b.closest('#pop'), at: Date.now() };
		}, true);
		syncZoom();
		frame = document.createElement('div');
		frame.className = opt.form === 'pc' ? 'pc' : 'pc ' + opt.form;
		frame.dataset.tool = UmaPc.page;   // ツールごとの色（css/pc/tokens.css）
		syncRace();
		frame.innerHTML = opt.html() +
			'<div id="ov"></div><div class="u-pop" id="pop" role="dialog" aria-modal="true" tabindex="-1" hidden></div>' +
			'<div class="u-toast" id="toast" role="status" hidden></div>';
		sh.appendChild(frame);
		if (opt.form === 'pc') window.UmaHoverTip.make(frame);   // スキルの内容の小窓（名前に data-sk を付けるだけで出る）
		const css = Promise.all(opt.css.map(addCss));
		document.body.appendChild(host);

		keepFocus();
		opt.wire(api, $);
		new MutationObserver(syncTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
		window.addEventListener('storage', syncTheme);
		window.addEventListener('keydown', onWindowKey, true);
		host.addEventListener('keydown', onHostKey);
		syncTheme();

		await css;
		// 今の画面から移る途中なら、onShow まで隠しておく。先に見えると、演出が新しい画面から新しい画面への動きになり、替わったように見えない
		if (UmaPc.form() !== opt.form) host.style.display = 'none';
		host.style.visibility = '';
		api.made = go(opt.home);
		api.made.then(() => UmaPc.bridge.ready()).then(autoNews, () => {});   // 待たない（中身の用意に時間がかかっても、枠と切り替えは先に使える）
	}

	/* ---- キー ----
	 * 隠れている今の画面にも document のキーの受け手が残っている（Esc でお知らせを閉じて既読にする、など）。
	 * 新しい画面のあいだは、そこへキーを届かせない */
	const keyFns = [];
	function runKeys(e) {
		if (e.key === 'Escape' && !$('#pop').hidden) { closePop(); return; }
		for (let i = keyFns.length - 1; i >= 0; i--) if (keyFns[i](e) === true) return;
	}
	function onWindowKey(e) {
		if (UmaPc.form() !== opt.form || e.composedPath().includes(host) || layerOpen()) return;
		e.stopImmediatePropagation();
		runKeys(e);
	}
	function onHostKey(e) {
		if (UmaPc.form() !== opt.form) return;
		e.stopPropagation();
		if (!e.defaultPrevented) runKeys(e);
	}

	/* ---- キーボードで選んでいる所 ----
	 * 画面は、押すたびに中身を作り直す。作り直しで選んでいた部品が消えると、ブラウザは選んでいる所を失い、次の Tab が画面の最初からになる。
	 * ここで、同じ物（無くなったときは、いちばん近い物）へ戻す。マウス・指で使っているあいだは何もしない（枠の線を出さないため） */
	function keepFocus() {
		const CAN = 'button,a[href],input,select,textarea,summary,[tabindex]:not([tabindex="-1"])', PAST = 12, WAIT = 250;
		const past = [];   // 選んだ物の控え。いちばん新しいものが最後
		let byKey = false, due = 0, late = 0, putting = false;
		const usable = (e) => e.isConnected && !e.disabled && e.getClientRects().length > 0;
		const data = (e) => (e.id ? '#' + e.id : '') + Object.keys(e.dataset).map((k) => '|' + k + '=' + e.dataset[k]).join('');
		const label = (e) => e.getAttribute('aria-label') || (e.value === undefined || e.tagName === 'BUTTON' ? e.textContent.trim() : '');
		// 同じ物かどうかを見る順（きびしい順）。空の答えは「見分けられない」
		const KEYS = [(e) => data(e) + '/' + label(e), data, label].map((f) => (e) => { const v = f(e); return v && v !== '/' ? e.tagName + v : ''; });
		const within = (box) => Array.from(box.querySelectorAll(CAN));
		function note(e) {
			const up = [];
			for (let c = e, p = e.parentElement; p && c !== frame; c = p, p = p.parentElement) up.push({ box: p, at: Array.prototype.indexOf.call(p.children, c) });
			// 同じ見分け方になる物がほかにもあるときのため、何番目かも控える
			const keys = KEYS.map((f) => f(e)), all = within(frame), like = keys.map((k, i) => (k ? all.filter((x) => KEYS[i](x) === k) : []));
			const nth = up.map((u) => like.map((l) => l.filter((x) => u.box.contains(x)).indexOf(e)));
			const r = { el: e, keys: keys, up: up, nth: nth, pop: $('#pop').contains(e) };
			const i = past.findIndex((x) => x.el === e);
			if (i !== -1) past.splice(i, 1);
			past.push(r);
			if (past.length > PAST) past.shift();
			return r;
		}
		/** 小窓が出ているあいだは、小窓の中だけを探す */
		const inPlay = (e) => usable(e) && ($('#pop').hidden || $('#pop').contains(e));
		function same(r) {
			if (r.pop === $('#pop').hidden) return null;
			if (inPlay(r.el)) return r.el;
			for (let i = 0; i < r.up.length; i++) {
				if (!r.up[i].box.isConnected) continue;
				const all = within(r.up[i].box).filter(inPlay);
				for (let k = 0; k < KEYS.length; k++) {
					const hit = r.keys[k] ? all.filter((x) => KEYS[k](x) === r.keys[k]) : [];
					if (hit.length) return hit[Math.min(Math.max(r.nth[i][k], 0), hit.length - 1)];
				}
			}
			return null;
		}
		/** 同じ場所にある物。並びから1つ消えたときは、つめて来た隣（最後の1つだったときは前の隣） */
		function near(r) {
			const i = r.up.findIndex((u) => u.box.isConnected);
			if (i === -1 || r.pop === $('#pop').hidden) return null;
			let box = r.up[i].box;
			for (let k = i; k >= 0; k--) {
				const next = box.children[Math.min(r.up[k].at, box.children.length - 1)];
				if (!next) break;
				box = next;
			}
			for (; box && box !== frame && box !== r.up[i].box; box = box.parentElement) {
				const hit = (box.matches(CAN) ? [box] : within(box)).filter(inPlay)[0];
				if (hit) return hit;
			}
			return null;
		}
		function put(e) { putting = true; e.focus({ preventScroll: true }); putting = false; }
		const cancel = () => { cancelAnimationFrame(due); clearTimeout(late); due = late = 0; };
		function lost() {
			const r = past[past.length - 1], a = sh.activeElement, d = document.activeElement;
			if (!byKey || !r || !document.hasFocus() || UmaPc.form() !== opt.form || layerOpen()) return null;
			if (d && d !== document.body && d !== host && d !== root) return null;   // 今の画面から借りた部品などに移っている
			return (a && a !== $('#pop') && usable(a)) || inPlay(r.el) || (a === $('#pop') && !r.pop) ? null : r;
		}
		function look() {
			due = 0;
			const r = lost();
			if (!r) return;
			const e = same(r);
			if (e) { clearTimeout(late); late = 0; put(e); return; }
			// 描き直しが2回に分かれることがあるので、少し待ってから近い物を選ぶ
			if (!late) late = setTimeout(() => {
				late = 0;
				const now = lost();
				if (!now || sh.activeElement === $('#pop')) return;   // 別の小窓に替わったときは、その小窓の頭から
				let to = same(now) || near(now);
				for (let i = past.length - 2; !to && i >= 0; i--) to = same(past[i]);   // 欄ごと閉じたときは、その前に選んでいた物
				if (to) put(to);
			}, WAIT);
		}
		sh.addEventListener('focusin', (e) => {
			if (putting) e.stopPropagation();   // 戻しただけなので、選んだときに出る説明の小窓は出さない
			if (e.target !== $('#pop') && e.target.matches(CAN)) note(e.target);
		}, true);
		window.addEventListener('keydown', () => { byKey = true; const a = sh.activeElement; if (a && a !== $('#pop') && a.matches(CAN)) note(a); }, true);
		window.addEventListener('pointerdown', () => { byKey = false; cancel(); }, true);
		new MutationObserver(() => { if (byKey && !due && past.length) due = requestAnimationFrame(look); })
			.observe(frame, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'open', 'class'] });
	}

	/* ---- 画面 ---- */
	async function go(name, arg) {
		const def = UmaPc.screens[name];
		let m = mounted.get(name);
		if (!m) {
			m = { top: document.createElement('div'), body: document.createElement('section'), def: def, ready: false, making: null };
			m.top.className = 'pc-top';
			m.body.className = 'pc-body';
			m.top.dataset.screen = m.body.dataset.screen = name;
			$('#top').appendChild(m.top);
			$('#screen').appendChild(m.body);
			mounted.set(name, m);
		}
		current = name;
		mounted.forEach((x, n) => { x.top.hidden = x.body.hidden = n !== name; });
		if (m.ready) { refreshOne(m, 'show', arg); return; }
		if (!def) return;
		if (!m.making) m.making = make(name, m, arg);
		await m.making;
	}
	async function make(name, m, arg) {
		try {
			await UmaPc.bridge.ready();
			await m.def.mount({ top: m.top, body: m.body, bridge: UmaPc.bridge, shell: api, arg: arg });
			m.ready = true;
		} catch (e) {
			// 新しい画面が作れなくても切り替えで戻れるように、枠は残す
			console.error('[UmaPc] 画面を作れない: ' + name, e);
			m.body.innerHTML = '<div class="u-empty">画面を表示できませんでした。' + (UmaPc.oldKnob ? '右上の「旧画面」を入れると' : '右上の「新しい画面」を切ると') + '、前の画面で使えます。</div>';
		}
	}
	function refreshOne(m, reason, arg) {
		if (!m.ready || !m.def.refresh) return;
		try { m.def.refresh(reason, arg); } catch (e) { console.error('[UmaPc] 描き直しで例外', e); }
	}
	/** 中身が変わったことを、作ってある画面の全部へ知らせる */
	function refreshAll(reason) { mounted.forEach((m) => refreshOne(m, reason)); }

	/* ---- 知らせ ---- */
	let toastTimer = 0;
	/** opts: { kind: 'warn', action: 'ボタンの字', onAction: fn, ms } */
	function toast(msg, opts) {
		const o = opts || {}, t = $('#toast');
		t.textContent = msg;
		t.classList.toggle('warn', o.kind === 'warn');
		if (o.action) {
			const b = document.createElement('button');
			b.type = 'button';
			b.textContent = o.action;
			b.onclick = () => { t.hidden = true; o.onAction(); };
			t.appendChild(b);
		}
		t.hidden = false;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => { t.hidden = true; }, o.ms || (o.action ? 6000 : 2500));
	}

	/* ---- 小窓（1つだけ） ---- */
	let popReturn = null, popClose = null, shown = null;   // shown：開いている小窓の題と場所
	let press = null;   // 直前に押した部品の場所（小窓を置く所）
	const PRESSABLE = 'button,summary,a,label,input,[data-a],[data-col],[data-w],[role="button"],td,th,canvas,img';
	/** ボタンのそばに出す小窓の場所決め。下に入らず、上のほうが広ければ上に出す。右の端は内側へ寄せる。r は押した部品の場所（UmaPc.rect） */
	/** 部品のそばに置く。下か上に全部入ればそこ。入らないとき、PC版は横（高さを全部使える）、横にも幅が無ければ広い側で中を送る。スマホは置けなければ false（下から出る形のまま） */
	function dropPop(p, r, width, side) {
		const vw = UmaPc.vw(), vh = UmaPc.vh(), sp = opt.form === 'sp', w = Math.min(width, vw - 16, sp ? 360 : Infinity);
		if (side === 'right') {   // 左の列のボタン：列の右に、下をそろえて出す（下に出すと列に重なる）
			p.classList.add('drop');
			p.style.cssText = 'left:' + Math.round(r.right + 10) + 'px;width:' + w + 'px;top:auto;bottom:20px;max-height:' + Math.round(vh - 40) + 'px';
			return true;
		}
		const measure = (x, wide) => {   // いったん全部の高さで測る
			p.style.cssText = 'transform:none;bottom:auto;left:' + Math.round(x) + 'px;width:' + wide + 'px;top:0;max-height:none';
			return UmaPc.rect(p).height;
		};
		const put = (x, wide, v) => { p.style.cssText = 'transform:none;left:' + Math.round(x) + 'px;width:' + wide + 'px;' + v; };
		const x = Math.max(8, Math.min(r.left, vw - w - 8)), below = vh - r.bottom - 12, above = r.top - 12;
		p.classList.add('drop');
		const need = measure(x, w);
		const under = () => put(x, w, 'top:' + Math.round(r.bottom + 4) + 'px;bottom:auto;max-height:' + Math.round(below) + 'px');
		const over = () => put(x, w, 'top:auto;bottom:' + Math.round(vh - r.top + 4) + 'px;max-height:' + Math.round(above) + 'px');
		if (need <= below) { under(); return true; }
		if (need <= above) { over(); return true; }
		if (sp) { p.classList.remove('drop'); p.style.cssText = ''; return false; }
		const right = vw - r.right - 12, left = r.left - 12, room = Math.max(right, left), wide = Math.round(Math.min(w, room));
		if (wide >= Math.min(w, 320)) {
			const sx = right >= wide ? r.right + 4 : r.left - wide - 4, h = measure(sx, wide), top = Math.max(8, Math.min(r.top, vh - h - 8));
			put(sx, wide, 'top:' + Math.round(top) + 'px;bottom:auto;max-height:' + Math.round(vh - top - 8) + 'px');
		} else if (below >= above) under(); else over();
		return true;
	}
	/** 小窓は、押した部品のそばに開く（地は暗くしない）。at … { anchor: 部品（か UmaPc.rect の値）, width: 幅, side: 'right' なら横に, center: true なら真ん中（スマホは下） }。
	 *  anchor を省くと、直前に押した部品のそば。同じ題の描き直しと、そばの小窓の中から開いた小窓は、前と同じ場所。
	 *  真ん中にするのは、そばでは足りない理由がある物だけ。
	 *  anchor は場所の控えに替えて at に残すので、同じ at で開き直すと、部品が描き直されて消えても同じ場所に出る */
	function openPop(title, fill, onClose, at) {
		if (at && at.anchor && at.anchor.nodeType) at.anchor = at.anchor.isConnected ? UmaPc.rect(at.anchor) : null;   // 前の小窓の中の部品は、閉じる前に測る
		const prev = $('#pop').hidden ? null : shown;
		let anchor = null, width = (at && at.width) || 560;
		if (!(at && at.center)) {
			if (at && at.anchor) anchor = at.anchor;
			else if (prev && (prev.title === title || (press && press.inPop && prev.anchor))) { anchor = prev.anchor; width = (at && at.width) || prev.width; }
			else if (press && Date.now() - press.at < 3000) anchor = press.rect;
		}
		closePop();
		shown = { title: title, anchor: anchor, width: width };
		const p = $('#pop');
		popReturn = sh.activeElement;
		popClose = onClose || null;
		p.innerHTML = '<div class="pc-pop-head"><b></b><button class="x" type="button" aria-label="閉じる">' + UmaPc.icon('close') + '</button></div><div class="pc-pop-body"></div>';
		p.querySelector('b').textContent = title;
		p.setAttribute('aria-label', title);
		p.querySelector('.x').onclick = closePop;
		$('#ov').className = 'pc-ov';
		$('#ov').onclick = closePop;
		p.hidden = false;
		frame.classList.add('pop-open');   // 知らせを、小窓の字に重ならない所へ
		if (opt.onPop) opt.onPop(true);
		fill(p.querySelector('.pc-pop-body'));
		if (anchor) {
			const now = shown, place = () => { if (shown === now && !p.hidden) $('#ov').className = dropPop(p, anchor, width, at && at.side) ? 'pc-ov clear' : 'pc-ov'; };
			place();
			p.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', place));
			p.querySelectorAll('img').forEach((i) => { if (!i.complete) i.addEventListener('load', place); });
		}
		p.focus();
	}
	function closePop() {
		const p = $('#pop');
		if (p.hidden) return;
		p.hidden = true;
		p.textContent = '';
		p.classList.remove('drop');
		shown = null;
		p.style.cssText = '';
		$('#ov').className = '';
		frame.classList.remove('pop-open');
		if (opt.onPop) opt.onPop(false);
		const f = popReturn, c = popClose;
		popReturn = popClose = null;
		if (f) f.focus();
		if (c) c();
	}

	/* ---- お知らせと更新履歴 ----
	 * お知らせの中身・新しい順・既読は、今のページの関数（showUiNoticeKind・NOTICE_KINDS）と js/announce.js のまま。Deck にはお知らせが無く、更新履歴だけ */
	let hiding = false;   // 枠が隠れる途中か
	/** kind を渡すと、そのお知らせを開いて始める。無ければ更新履歴で始める */
	function openNews(kind) {
		const A = window.UmaAnnounce, Log = window.UmaUpdateLog, B = UmaPc.bridge;
		const hist = A && Log && B.has('NOTICE_KINDS') ? A.history(UmaPc.page) : [];
		if (!hist.length) { openPop('更新履歴', (box) => { if (Log) Log.fill(box); }, undefined, { center: true }); return; }
		const p = $('#pop');
		let now = typeof kind === 'string' ? kind : hist[0].kind, read = false;
		openPop('お知らせ', (body) => {
			const box = document.createElement('div'), foot = document.createElement('div');
			body.classList.add('notice-body');
			body.appendChild(box);
			foot.className = 'pc-pop-foot notice-foot';
			foot.innerHTML = '<button type="button" class="u-btn p">OK</button>';
			foot.firstChild.onclick = closePop;
			p.appendChild(foot);
			const show = (k) => {
				now = k;
				B.call('showUiNoticeKind', k);
				const el = document.getElementById(B.get('NOTICE_KINDS')[k].body).cloneNode(true);
				el.hidden = false;
				box.replaceChildren(el);
				A.decorate(p, UmaPc.page, k, hist);
				body.scrollTop = 0;
			};
			const tab = (name) => { Log.showTab(p, name); if (name === 'notice') read = true; };
			show(now);
			Log.mountTabs(p, tab);
			const bar = p.querySelector('.notice-tabs'), log = p.querySelector('#ui-notice-log');
			p.querySelector('.pc-pop-head b').replaceWith(bar);
			Log.fill(log, { hasNotice: (k) => hist.some((h) => h.kind === k), openNotice: (k) => { show(k); tab('notice'); bar.lastChild.focus(); } });
			// js/update-log.js の ←→ は document の側のフォーカスを見るので、囲いの中では自分で動かす
			bar.addEventListener('keydown', (e) => {
				if (!/^(Arrow(Left|Right)|Home|End)$/.test(e.key)) return;
				e.preventDefault();
				const to = e.key === 'Home' ? bar.firstChild : e.key === 'End' ? bar.lastChild : e.target === bar.firstChild ? bar.lastChild : bar.firstChild;
				to.focus();
				tab(to.dataset.tab);
			});
			foot.addEventListener('click', (e) => {
				const b = e.target.closest('[data-notice-nav]');
				const h = b && hist[hist.findIndex((x) => x.kind === now) + (b.dataset.noticeNav === 'older' ? 1 : -1)];
				if (h) show(h.kind);
			});
			tab(typeof kind === 'string' ? 'notice' : 'log');
		}, () => {
			delete p.dataset.show;
			delete p.dataset.notice;
			if (hiding && read) UmaPc.newsShown = false;   // 読んでいる途中で画面が替わった。既読にせず、替わった先でもう一度出す
			if (!read || hiding) return;   // 更新履歴だけを見て閉じたときは、既読にしない
			if (!A.isForced()) {
				A.allKinds(UmaPc.page).forEach((k) => { const n = B.get('NOTICE_KINDS')[k]; if (n) n.mark(); });
				B.call('markUiNoticeSeen');
			}
			B.call('closeUiNotice');   // 隠れている今の画面でも同じお知らせが開いているので、一緒に閉じる
		}, { center: true });
		p.querySelector('.notice-foot .u-btn').focus();
	}
	/** 読んでいない新しいお知らせがあれば開く（ページを開いて1回だけ） */
	function autoNews() {
		const B = UmaPc.bridge;
		if (UmaPc.newsShown || UmaPc.form() !== opt.form || !$('#pop').hidden || !window.UmaAnnounce || !B.has('NOTICE_KINDS')) return;
		UmaPc.newsShown = true;
		const kind = window.UmaAnnounce.autoOpenKind(UmaPc.page, B.get('noticeSeen'));
		if (kind) openNews(kind);
	}

	/* ---- 今の画面の部品を借りる ----
	 * el を囲いの中の place に見せる（ページの CSS は効いたまま）。返り値の関数で、もとの場所へ戻す。
	 * 今の画面へ切り替えるときは自動で全部戻し、新しい画面に戻ったら借り直す */
	const loans = [];
	let loanSeq = 0;
	function putIn(l) {
		l.mark = document.createComment('uma-pc');
		l.el.parentNode.insertBefore(l.mark, l.el);
		l.el.setAttribute('slot', l.name);
		host.appendChild(l.el);
	}
	function putBack(l) {
		if (!l.mark) return;
		l.el.removeAttribute('slot');
		if (l.mark.parentNode) l.mark.parentNode.replaceChild(l.el, l.mark);
		l.mark = null;
	}
	function borrow(el, place) {
		const l = { el: el, name: 'loan' + (++loanSeq), mark: null, slot: document.createElement('slot') };
		l.slot.name = l.name;
		place.appendChild(l.slot);
		loans.push(l);
		if (UmaPc.form() === opt.form) putIn(l);
		return function () { putBack(l); l.slot.remove(); const i = loans.indexOf(l); if (i !== -1) loans.splice(i, 1); };
	}

	/** 新しい画面が出たとき。again は、できている画面を描き直すか */
	function onShow(again) {
		host.style.display = '';
		loans.forEach((l) => { if (!l.mark) putIn(l); });
		if (again) { refreshAll('resume'); UmaPc.bridge.ready().then(autoNews, () => {}); }
	}
	function onHide() {
		hiding = true;
		closePop();
		hiding = false;
		loans.forEach(putBack);
		host.style.display = 'none';
	}

	const api = {
		form: opt.form, start: start, openNews: openNews, nextTheme: nextTheme, themeLabel: themeLabel, tools: TOOLS, go: go, current: function () { return current; }, refreshAll: refreshAll,
		toast: toast, openPop: openPop, closePop: closePop, borrow: borrow, addCss: addCss,
		/** キーを受ける。使ったら true を返す（あとから登録した方が先）。返り値は外す関数 */
		onKey: function (fn) { keyFns.push(fn); return function () { const i = keyFns.indexOf(fn); if (i !== -1) keyFns.splice(i, 1); }; },
		onShow: onShow, onHide: onHide, syncRace: syncRace, syncZoom: syncZoom,
		/** 囲いの根。検査と、囲いの中の要素を探すとき用 */
		get root() { return sh; }
	};
	return api;
	};

	/* ---- PC版の枠 ---- */
	UmaPc.shells.pc = UmaPc.makeShell({
		form: 'pc', home: UmaPc.home, css: UmaPc.cssFiles,
		html: () => '<div id="app"><nav class="u-rail" aria-label="ツール">' +
			TOOLS.map((t) => '<a href="' + t.href + '"' + (t.page === UmaPc.page ? ' class="on" aria-current="page"' : '') + '>' + UmaPc.icon(t.icon) + t.label + '</a>').join('') +
			'<div id="rail" role="group" hidden></div><i></i>' +
			'<button type="button" data-pc="news">' + UmaPc.icon('news') + 'お知らせ</button>' +
			'<button type="button" data-pc="theme">' + UmaPc.icon('theme') + '明暗</button>' +
			'</nav><main><div class="u-topbar" id="top"></div><div id="screen"></div></main></div>',
		wire: (api, $) => {
			UmaPc.selectList(api.root.querySelector('.pc'));
			// 部品の下に開いた小窓は、窓の大きさが変わると場所がずれるので閉じる
			window.addEventListener('resize', () => { if ($('#pop').classList.contains('drop')) api.closePop(); });
			$('nav').addEventListener('click', (e) => {
				const b = e.target.closest('[data-pc]');
				if (!b) { if (e.target.closest('a[aria-current]')) { e.preventDefault(); api.go(UmaPc.home); } return; }
				if (b.dataset.pc === 'news') api.openNews();
				if (b.dataset.pc === 'theme') api.nextTheme();
			});
			/** 左の列の、ツールの下に、そのページだけのボタンを置く。もう一度呼ぶと全部入れ替わる。[] で消える。
			 *  list: [{ id, icon, label, onClick, mark:'β' など小さい字, title:読み上げと説明, disabled, off:まだ使えない（title に理由）, on:選んでいる印 }] */
			api.rail = (list) => {
				const box = $('#rail'), had = api.root.activeElement, id = had && box.contains(had) ? had.dataset.id : '';
				box.textContent = '';
				box.hidden = !list || !list.length;
				if (box.hidden) return;
				box.appendChild(document.createElement('hr'));
				list.forEach((x) => {
					const b = document.createElement('button'), s = document.createElement('span');
					b.type = 'button';
					b.dataset.id = x.id;
					b.innerHTML = UmaPc.icon(x.icon);
					s.textContent = x.label;
					if (x.mark) s.appendChild(document.createElement('small')).textContent = x.mark;
					b.appendChild(s);
					if (x.title) { b.title = x.title; b.setAttribute('aria-label', x.off ? x.label + '（' + x.title + '）' : x.title); }
					if ('on' in x) { b.classList.toggle('on', !!x.on); b.setAttribute('aria-pressed', String(!!x.on)); }
					b.disabled = !!(x.disabled || x.off);
					b.onclick = () => x.onClick(b);
					box.appendChild(b);
					if (x.id === id) b.focus();   // 押したボタンを入れ替えても、キーボードの位置を保つ
				});
				const id0 = wanted, f = list.find((x) => x.id === id0);
				wanted = '';
				if (f && !f.disabled) f.onClick();
			};
			/** 「静止画」「動画」の入口。3ツールとも同じ場所に置く。onClick(id) は 'still' か 'video' を受ける。more(id) で項目を書き換えられる */
			let wanted = '';   // 画面ができる前に押されたもの。画面が入口を置き直したときに動かす
			api.captureRail = (onClick, more) => api.rail([
				{ id: 'still', icon: 'camera', label: '静止画', title: '静止画を取り込む', mark: '' },
				{ id: 'video', icon: 'movie', label: '動画', title: '動画を取り込む', mark: '' }
			].map((x) => Object.assign(x, { onClick: () => onClick(x.id) }, more ? more(x.id) : null)));
			if (UmaPc.page === 'deck') api.captureRail(() => {}, () => ({ off: true, title: '準備中' }));
			else api.captureRail((id) => { wanted = id; });
		}
	});
})();
