/* js/pc/boot.js — 新しい画面（PC版・スマホ版）の始まり。ページの <head> の入口（id="uma-pc-entry"）が、出すときだけ読む。
 * 使い方と決まりは js/pc/README.md。
 * 版は、入口が付けた ?v= の1か所だけ。ここから読むファイルには全部同じ版を付ける（js/pc・css/pc・js/sp・css/sp の中には版を書かない）。
 */
(function () {
	'use strict';
	const E = window.UMA_PC_ENTRY;
	const root = document.documentElement;
	const V = (/[?&]v=([^&]+)/.exec((document.currentScript && document.currentScript.src) || '') || [])[1] || '';
	const PAGE = E.page;   // 'special' | 'exam' | 'deck'

	/* ページごとに読むファイル。画面のスレッドはこの表を直さない（置き場は先に用意してある。増やすファイルは自分の main.js の UmaPc.need で読む） */
	const COMMON_JS = ['js/pc/icons.js', 'js/pc/store.js', 'js/pc/shell.js', 'js/pc/bridge.js'];
	const PAGES = {
		special: { home: 'umastar', js: ['js/pc/bridge-special.js', 'js/pc/umastar/main.js', 'js/pc/import/main.js', 'js/pc/support-rank/main.js'], css: ['umastar', 'import', 'support-rank'] },
		exam: { home: 'exam', js: ['js/pc/bridge-exam.js', 'js/pc/exam/main.js', 'js/pc/import/main.js'], css: ['exam', 'import'] },
		deck: { home: 'deck', js: ['js/pc/bridge-deck.js', 'js/pc/deck/main.js', 'js/pc/support-rank/main.js'], css: ['deck', 'support-rank'] }
	};
	const page = PAGES[PAGE];
	/* スマホ版（1199px 以下）。Deck は枠を作らず、今の画面の JS（js/deck-alpha.js）が html[data-ui="sp"] を見て形を変える */
	const SP_JS = ['js/sp/shell.js', 'js/sp/pager.js'];
	const SP_PAGES = {
		special: { home: 'sp-umastar', js: ['js/pc/bridge-special.js', 'js/sp/umastar/main.js', 'js/sp/import/main.js'], css: ['umastar', 'import'] },
		exam: { home: 'sp-exam', js: ['js/pc/bridge-exam.js', 'js/sp/exam/main.js', 'js/sp/import/main.js'], css: ['exam', 'import'] },
		deck: null
	};
	const spPage = SP_PAGES[PAGE];
	const FILES = { pc: COMMON_JS.concat(page.js), sp: spPage ? COMMON_JS.concat(SP_JS, spPage.js) : null };

	const ver = (p) => p + (V ? '?v=' + V : '');
	const loaded = new Map();
	function loadJs(path, raw) {
		if (!loaded.has(path)) loaded.set(path, new Promise((ok, ng) => {
			const s = document.createElement('script');
			s.src = raw ? path : ver(path);
			s.async = false;   // 並べた順に動かす
			s.onload = () => ok();
			s.onerror = () => { loaded.delete(path); ng(new Error('読み込めない: ' + path)); };
			document.head.appendChild(s);
		}));
		return loaded.get(path);
	}

	const shells = {};   // 枠。{ pc, sp }。js/pc/shell.js と js/sp/shell.js が入れる
	let active = '';     // 出ている（出しかけている）枠の名前
	const UmaPc = window.UmaPc = {
		version: V,
		page: PAGE,
		home: page.home,
		cssFiles: ['tokens', 'parts'].concat(page.css).map((n) => 'css/pc/' + n + '.css'),
		sp: spPage && { home: spPage.home, cssFiles: ['css/pc/tokens.css', 'css/pc/parts.css', 'css/sp/base.css'].concat(spPage.css.map((n) => 'css/sp/' + n + '.css')) },
		shells: shells,
		/** 出ている枠。どちらも出ていないときは、前に出ていたほう */
		get shell() { return shells[active] || shells.pc || shells.sp; },
		screens: {},
		/** 画面を登録する。def は { mount(ctx), refresh(reason) }。形は README */
		screen: function (name, def) { UmaPc.screens[name] = def; },
		/** 画面が使うファイルを順に読む。'.css' は囲いの中へ入れる（css/sp/ はスマホ版、ほかは PC版の囲い） */
		need: function (paths) {
			return paths.reduce((p, f) => p.then(() => (/\.css$/.test(f) ? shells[/^css\/sp\//.test(f) ? 'sp' : 'pc'].addCss(f) : loadJs(f))), Promise.resolve());
		},
		loadJs: loadJs,
		url: ver,
		/** いまの画面。'pc'・'sp'・''（前の画面） */
		form: function () { return root.getAttribute('data-ui') || ''; },
		/** 新しい画面の枠が、前の画面を隠しているか */
		isActive: function () { return !!FILES[UmaPc.form()]; },
		/** 'new' か 'old' に切り替えて、この端末に覚える。止めているあいだは何もしない */
		choose: function (ui) {
			if (UmaPc.switchLocked) return Promise.resolve();
			E.save(ui);
			return apply();
		},
		/** 読み取りの途中など、新旧を切り替えさせないあいだ true にする（切り替えは灰になる。幅による PC版とスマホ版の入れ替わりは止めない） */
		switchLocked: false,
		lockSwitch: function (on) {
			UmaPc.switchLocked = !!on;
			syncSwitch();
			Object.keys(shells).forEach((k) => { if (shells[k].syncSwitch) shells[k].syncSwitch(); });
		}
	};

	const bodyReady = new Promise((ok) => {
		if (document.readyState !== 'loading') ok();
		else document.addEventListener('DOMContentLoaded', () => ok());
	});

	const frames = {};   // 枠の用意の Promise
	function loadFrame(form) {
		if (!frames[form]) {
			frames[form] = Promise.all(FILES[form].map((f) => loadJs(f)).concat(bodyReady)).then(() => shells[form].start());
			frames[form].catch(() => { frames[form] = null; });
		}
		return frames[form];
	}

	/* ---- 新旧の切り替え ----
	 * PC版の幅：右上の端に1つだけ置き、新旧のどちらでも同じ要素を見せる（場所がずれないように）。
	 * スマホ版の幅：新しい画面では枠の上の行が持つ。前の画面では、ページのいちばん上に1行で置く（見出しに重ねる場所が無いため）。Deck は js/deck-alpha.js の見出しが持つ */
	let sw = null;
	function syncSwitch() {
		const form = E.form(), top = form === 'sp' && !!FILES.sp && !UmaPc.isActive();
		const show = form === 'pc' || top;
		if (show && !sw) {
			sw = document.createElement('div');
			sw.id = 'pc-switch';
			const sh = sw.attachShadow({ mode: 'open' });
			sh.innerHTML = '<link rel="stylesheet" href="' + ver('css/pc/tokens.css') + '"><link rel="stylesheet" href="' + ver('css/pc/parts.css') + '">' +
				'<div class="pc pc-inline"><button class="u-switch" type="button" role="switch"><span>新しい画面</span><i></i></button></div>';
			sh.querySelector('button').onclick = () => UmaPc.choose(UmaPc.isActive() ? 'old' : 'new');
			document.body.appendChild(sw);
			// Deck の見出しは右の端までボタンが並ぶので、切り替えの分だけ空ける
			const st = document.createElement('style');
			st.textContent = 'html[data-pc-switch] .app .hd { padding-right: 128px; }';
			document.head.appendChild(st);
		}
		root.toggleAttribute('data-pc-switch', form === 'pc');
		if (!sw) return;
		if (top !== (document.body.firstElementChild === sw)) document.body[top ? 'prepend' : 'append'](sw);
		// 今の画面では小窓・引き出しより下、新しい画面では枠より上
		sw.style.cssText = top ? 'all:initial;display:flex;justify-content:flex-end;padding:4px 8px' :
			'all:initial;position:fixed;right:10px;top:6px;z-index:' + (UmaPc.isActive() ? '2147483001' : '30') + ';display:' + (show ? 'block' : 'none');
		const b = sw.shadowRoot.querySelector('button');
		b.setAttribute('aria-checked', String(UmaPc.isActive()));
		b.setAttribute('aria-disabled', String(UmaPc.switchLocked));
		sw.shadowRoot.querySelector('.pc').classList.toggle('dark', root.getAttribute('data-theme') === 'dark');
	}

	/* ---- 切り替え。続けて押されても、前の切り替えが終わってから次を始める ---- */
	let queue = Promise.resolve();
	function apply() {
		queue = queue.then(run, run);
		return queue;
	}
	async function run() {
		const want = E.choice() === 'new' ? E.form() : '', now = UmaPc.form();
		const wasActive = UmaPc.isActive();
		if (FILES[want]) {
			// 枠を出す。用意ができるまでは、いまの画面を見せておく
			const first = !frames[want], before = active;
			active = want;
			try { await loadFrame(want); } catch (e) {
				active = before;
				const other = now !== want && wasActive;   // もう1つの枠から移ろうとしていた
				if (other) shells[now].onHide();
				E.fail(e);
				await bodyReady;
				if (other) await UmaPc.bridge.showOld();
				syncSwitch();
				return;
			}
			if (now !== want) {
				if (wasActive && shells[now]) shells[now].onHide();
				root.setAttribute('data-ui', want);
				shells[want].onShow(!first);
			} else if (first) shells[want].onShow(false);
		} else {
			// 前の画面を出す（Deck のスマホ版も、前の画面の要素で動く）
			if (wasActive) {
				if (frames[now]) await frames[now].catch(() => {});
				if (shells[now]) shells[now].onHide();
			}
			if (want) root.setAttribute('data-ui', want);
			else root.removeAttribute('data-ui');
			if (wasActive) {
				// 隠れているあいだ幅が 0 だった部品に、測り直させる
				window.dispatchEvent(new Event('resize'));
				if (UmaPc.bridge) await UmaPc.bridge.showOld();
				else await E.restoreSkipped(loadJs);
			}
		}
		await bodyReady;
		syncSwitch();
		if (now !== want) window.dispatchEvent(new CustomEvent('uma-ui', { detail: { form: want, from: now } }));
	}
	E.onWidth(apply);
	if (window.MutationObserver) new MutationObserver(syncSwitch).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
	apply();
})();
