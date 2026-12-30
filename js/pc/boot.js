/* js/pc/boot.js — PC の新しい画面の始まり。ページの <head> の入口（id="uma-pc-entry"）が、出すときだけ読む。
 * 使い方と決まりは js/pc/README.md。
 * 版は、入口が付けた ?v= の1か所だけ。ここから読むファイルには全部同じ版を付ける（js/pc・css/pc の中には版を書かない）。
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

	const UmaPc = window.UmaPc = {
		version: V,
		page: PAGE,
		home: page.home,
		cssFiles: ['tokens', 'parts'].concat(page.css).map((n) => 'css/pc/' + n + '.css'),
		screens: {},
		/** 画面を登録する。def は { mount(ctx), refresh(reason) }。形は README */
		screen: function (name, def) { UmaPc.screens[name] = def; },
		/** 画面が使うファイルを順に読む。'.css' は囲いの中へ入れる */
		need: function (paths) {
			return paths.reduce((p, f) => p.then(() => (/\.css$/.test(f) ? UmaPc.shell.addCss(f) : loadJs(f))), Promise.resolve());
		},
		loadJs: loadJs,
		url: ver,
		isActive: function () { return root.getAttribute('data-ui') === 'pc'; },
		/** 'new' か 'old' に切り替えて、この端末に覚える */
		choose: function (ui) { E.save(ui); return apply(); }
	};

	const bodyReady = new Promise((ok) => {
		if (document.readyState !== 'loading') ok();
		else document.addEventListener('DOMContentLoaded', () => ok());
	});

	let framePromise = null;
	function loadFrame() {
		if (!framePromise) {
			const files = COMMON_JS.concat(page.js);
			framePromise = Promise.all(files.map((f) => loadJs(f)).concat(bodyReady)).then(() => UmaPc.shell.start());
			framePromise.catch(() => { framePromise = null; });
		}
		return framePromise;
	}

	/* ---- 新旧の切り替え。右上の端に1つだけ置き、新旧のどちらでも同じ要素を見せる（場所がずれないように） ---- */
	let sw = null;
	function syncSwitch() {
		const show = E.wide();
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
		root.toggleAttribute('data-pc-switch', show);
		if (!sw) return;
		// 今の画面では小窓・引き出しより下、新しい画面では枠より上
		sw.style.cssText = 'all:initial;position:fixed;right:10px;top:6px;z-index:' + (UmaPc.isActive() ? '2147483001' : '30') + ';display:' + (show ? 'block' : 'none');
		sw.shadowRoot.querySelector('button').setAttribute('aria-checked', String(UmaPc.isActive()));
		sw.shadowRoot.querySelector('.pc').classList.toggle('dark', root.getAttribute('data-theme') === 'dark');
	}

	/* ---- 切り替え。続けて押されても、前の切り替えが終わってから次を始める ---- */
	let queue = Promise.resolve();
	function apply() {
		queue = queue.then(run, run);
		return queue;
	}
	async function run() {
		const wantNew = E.wide() && E.choice() === 'new';
		if (wantNew) {
			const first = !framePromise;
			try { await loadFrame(); } catch (e) { E.fail(e); await bodyReady; syncSwitch(); return; }
			if (!UmaPc.isActive()) {
				root.setAttribute('data-ui', 'pc');
				UmaPc.shell.onShow(!first);
			} else if (first) UmaPc.shell.onShow(false);
		} else if (UmaPc.isActive()) {
			if (framePromise) await framePromise.catch(() => {});
			if (UmaPc.shell) UmaPc.shell.onHide();
			root.removeAttribute('data-ui');
			// 隠れているあいだ幅が 0 だった部品に、測り直させる
			window.dispatchEvent(new Event('resize'));
			if (UmaPc.bridge) await UmaPc.bridge.showOld();
			else await E.restoreSkipped(loadJs);
		}
		await bodyReady;
		syncSwitch();
	}
	E.onWidth(apply);
	if (window.MutationObserver) new MutationObserver(syncSwitch).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
	apply();
})();
