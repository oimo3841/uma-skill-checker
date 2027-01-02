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
	const COMMON_JS = ['js/hover-tip.js', 'js/pc/icons.js', 'js/pc/store.js', 'js/pc/shell.js', 'js/pc/bridge.js'];
	const PAGES = {
		special: { home: 'umastar', js: ['js/pc/bridge-special.js', 'js/pc/umastar/main.js', 'js/pc/import/main.js', 'js/pc/import/share.js', 'js/pc/support-rank/main.js'], css: ['umastar', 'exam', 'import', 'support-rank', 'share'] },
		exam: { home: 'exam', js: ['js/pc/bridge-exam.js', 'js/pc/exam/main.js', 'js/pc/import/main.js', 'js/pc/import/share.js'], css: ['exam', 'import', 'share'] },
		deck: { home: 'deck', js: ['js/pc/bridge-deck.js', 'js/pc/deck/main.js', 'js/pc/deck/share.js', 'js/pc/support-rank/main.js'], css: ['deck', 'support-rank', 'share'] }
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
	const FILES = { pc: COMMON_JS.concat('js/pc/select.js', page.js), sp: spPage ? COMMON_JS.concat(SP_JS, spPage.js) : null };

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

	const NARROW = 1200;
	/** 縮めても字を読める窓か。outerWidth は拡大の影響を受けない窓の幅。受けるブラウザもあるので、画面の点の数でも見る */
	const roomy = () => innerWidth >= NARROW || (innerWidth >= 720 && 'currentCSSZoom' in Element.prototype && (outerWidth >= 1020 || innerWidth * devicePixelRatio >= 1400));
	const shells = {};   // 枠。{ pc, sp }。js/pc/shell.js と js/sp/shell.js が入れる
	let active = '';     // 出ている（出しかけている）枠の名前
	const UmaPc = window.UmaPc = {
		version: V,
		page: PAGE,
		home: page.home,
		cssFiles: ['tokens', 'parts'].concat(page.css).map((n) => 'css/pc/' + n + '.css').concat('css/hover-tip.css'),
		sp: spPage && { home: spPage.home, cssFiles: ['css/pc/tokens.css', 'css/pc/parts.css', 'css/sp/base.css'].concat(spPage.css.map((n) => 'css/sp/' + n + '.css'), 'css/hover-tip.css') },
		shells: shells,
		/** 出ている枠。どちらも出ていないときは、前に出ていたほう */
		get shell() { return shells[active] || shells.pc || shells.sp; },
		screens: {},
		/** 画面を登録する。def は { mount(ctx), refresh(reason) }。形は README */
		screen: function (name, def) { UmaPc.screens[name] = def; },
		/** 画面が使うファイルを読む（取りに行くのは同時、動かすのは並べた順）。'.css' は囲いの中へ入れる（css/sp/ はスマホ版、ほかは PC版の囲い） */
		need: function (paths) {
			return Promise.all(paths.map((f) => (/\.css$/.test(f) ? shells[/^css\/sp\//.test(f) ? 'sp' : 'pc'].addCss(f) : loadJs(f)))).then(() => {});
		},
		loadJs: loadJs,
		url: ver,
		/* 窓が NARROW より狭い PC（拡大しているとき）は、PC版の枠を NARROW の幅で組み、縮めて出す（css の zoom）。getBoundingClientRect と clientX は縮めたあとの値、
		 * style に書く px は縮める前の値なので、枠の中の場所は必ず rect・px・vw・vh で測る（縮めていないときは、もとの値のまま） */
		z: 1,
		rect: function (el) {
			const r = el.getBoundingClientRect(), z = UmaPc.z;
			return z === 1 ? r : new DOMRect(r.x / z, r.y / z, r.width / z, r.height / z);
		},
		px: function (v) { return v / UmaPc.z; },
		vw: function () { return root.clientWidth / UmaPc.z; },
		vh: function () { return window.innerHeight / UmaPc.z; },
		/** いまの画面。'pc'・'sp'・''（前の画面） */
		form: function () { return root.getAttribute('data-ui') || ''; },
		/** 新しい画面の枠が、前の画面を隠しているか */
		isActive: function () { return !!FILES[UmaPc.form()]; },
		/** 'new' か 'old' に切り替えて、この端末に覚える。止めているあいだは何もしない。つまみがすべり終わってから画面が替わる */
		choose: function (ui) {
			if (UmaPc.switchLocked) return Promise.resolve();
			if (ui === 'new' && E.form() === 'pc' && !roomy()) { tell('窓を広げるか、拡大率を下げると使えます。'); return Promise.resolve(); }
			E.save(ui);
			goal = ui;
			const now = slid = still() ? Promise.resolve() : new Promise((ok) => setTimeout(ok, SLIDE + 30));   // 最後の1コマまで見せる
			knobs().forEach((b) => b.setAttribute('data-slide', ''));
			syncKnobs();
			return apply().then(() => { if (slid === now) goal = ''; });
		},
		/** 切り替えのつまみを押したとき。すべっている途中なら、向きを戻す */
		toggle: function () {
			if (UmaPc.effect && UmaPc.effect.busy()) { UmaPc.effect.skip(); return Promise.resolve(); }   // 演出の途中で押したら、飛ばして終わりの画面にする
			return UmaPc.choose(UmaPc.switchOn() ? 'old' : 'new');
		},
		/** つまみが「入」の側にあるか。押したあと、画面が替わる前から true になる */
		switchOn: function () { return goal ? goal === 'new' : !!UmaPc.form(); },
		/** 画面全体が移る演出（js/pc/switch-fx.js が入れる）。{ run(d, change), busy(), skip(), after(fn) }。d は { from, to }。押して切り替えたときだけ呼ぶ。
		 *  run は、始める → change() を呼んで画面を替える → 終える、の順に動く。「動きを減らす」の端末では呼ばない。無ければ、すぐ替わる */
		effect: null,
		/** UmaStar：選んでいるレースの、上の帯の色（'none'・'turf'・'dirt'）。画面が、数え直すたびに呼ぶ。
		 *  次に開いたとき、データを読み終わる前から同じ色で出せるように控えておく */
		race: '',
		setRace: function (race) {
			const r = race && /^(turf|dirt)$/.test(race.surface) ? race.surface : 'none';
			if (r === UmaPc.race) return;
			UmaPc.race = r;
			UmaPc.prefs.set('race', r);
			Object.keys(shells).forEach((k) => { if (shells[k].syncRace) shells[k].syncRace(); });
			syncSwitch();
		},
		/** 読み取りの途中など、新旧を切り替えさせないあいだ true にする（切り替えは灰になる。幅による PC版とスマホ版の入れ替わりは止めない） */
		switchLocked: false,
		lockSwitch: function (on) {
			UmaPc.switchLocked = !!on;
			syncSwitch();
			Object.keys(shells).forEach((k) => { if (shells[k].syncSwitch) shells[k].syncSwitch(); });
		}
	};

	if (PAGE === 'special') {
		try { UmaPc.race = JSON.parse(localStorage.getItem('uma-pc:race')); } catch (e) { /* 控えなし */ }
		if (!/^(turf|dirt)$/.test(UmaPc.race)) UmaPc.race = 'none';
	}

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
	const FILL = 600;    // 初めて出すとき、中身ができるのを待つ時間の上限。これより遅ければ、枠だけで移る
	const SLIDE = 200;   // つまみがすべる時間。css/pc/parts.css の .u-switch[data-slide] と css/deck-alpha.css の .sp-switch[data-slide] も同じ
	let goal = '', slid = Promise.resolve();   // 押して選んだ先（'new'・'old'）と、つまみがすべり終わる合図
	const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	/** 切り替えのボタンの全部（共通の1つ・スマホ版の枠の中・Deck のスマホ版） */
	const knobs = () => [sw && sw.shadowRoot.querySelector('button'), document.getElementById('spSwitch')]
		.concat(shells.sp && shells.sp.root ? Array.from(shells.sp.root.querySelectorAll('[data-sp="old"]')) : []).filter(Boolean);
	/* 入口の値が on（はじめから新しい画面＝新しいサイト）のときは、右上の1つを「旧画面」にする（入＝前の画面）。UmaPc.switchOn() は「新しい画面の側」のまま */
	const OLD_KNOB = (document.querySelector('meta[name="uma-pc-ui"]') || {}).content === 'on';
	UmaPc.oldKnob = OLD_KNOB;
	const syncKnobs = () => knobs().forEach((b) => b.setAttribute('aria-checked', String(OLD_KNOB && sw && b.getRootNode() === sw.shadowRoot ? !UmaPc.switchOn() : UmaPc.switchOn())));
	/** 縦のスクロールバーの幅（重ねて出す端末は 0）。今の画面にだけバーが出るので、切り替えはバーの分を先によけて、新旧で同じ所に置く */
	function barWidth() {
		const d = document.createElement('div');
		d.style.cssText = 'position:absolute;top:-99px;width:50px;height:50px;overflow:scroll;visibility:hidden';
		root.appendChild(d);
		const w = d.offsetWidth - d.clientWidth;
		d.remove();
		return w;
	}
	let sw = null, bar = -1, styled = false;
	/** 縮める率を決める */
	function fitZoom() {
		const z = E.form() === 'pc' && innerWidth < NARROW ? innerWidth / NARROW : 1;
		if (z === UmaPc.z) return false;
		UmaPc.z = z;
		if (shells.pc && shells.pc.syncZoom) shells.pc.syncZoom();
		return true;
	}
	fitZoom();
	window.addEventListener('resize', () => { if (fitZoom() || barWidth() !== bar) syncSwitch(); });
	/** 前の画面のまま、つまみの下に短く知らせる */
	let telling = 0;
	function tell(text) {
		const box = sw.shadowRoot.querySelector('.pc');
		let t = box.querySelector('.u-switch-note');
		if (!t) { t = document.createElement('div'); t.className = 'u-switch-note'; t.setAttribute('role', 'status'); box.appendChild(t); }
		t.textContent = text;
		clearTimeout(telling);
		telling = setTimeout(() => t.remove(), 4000);
	}
	function syncSwitch() {
		bar = barWidth();
		const gap = Math.max(10, bar + 4);   // PC版：窓の右端からの間
		root.style.setProperty('--switch-shift', gap - 10 + 'px');
		root.style.setProperty('--bar-w', bar + 'px');
		const form = E.form(), row = (form === 'sp' && !!FILES.sp) || (form === 'pc' && UmaPc.z < 1 && PAGE !== 'deck'), top = row && !UmaPc.isActive();
		const show = form === 'pc' || top;
		// スマホ版の新しい画面では使わないが、前の画面へ替えた瞬間に形ができているよう、先に作っておく
		if (form && !sw && document.body) {
			sw = document.createElement('div');
			sw.id = 'pc-switch';
			const sh = sw.attachShadow({ mode: 'open' });
			sh.innerHTML = '<link rel="stylesheet" href="' + ver('css/pc/tokens.css') + '"><link rel="stylesheet" href="' + ver('css/pc/parts.css') + '">' +
				'<div class="pc pc-inline" data-tool="' + PAGE + '"><button class="u-switch" type="button" role="switch"><span>' + (OLD_KNOB ? '旧画面' : '新しい画面 β') + '</span><i></i></button></div>';
			sh.querySelector('button').onclick = UmaPc.toggle;
			// 初めて押したときも中身のある画面へ移れるように、押しそうになったら作り始めておく。中身の用意が長い UmaStar は、ページが落ち着いたら作っておく
			const early = () => { if (E.form() === 'pc' && !UmaPc.isActive() && !UmaPc.switchLocked) loadFrame('pc').catch(() => {}); };
			if (PAGE === 'special' && form === 'pc') {
				const calm = () => setTimeout(() => (window.requestIdleCallback || window.setTimeout)(early), 800);
				if (document.readyState === 'complete') calm(); else window.addEventListener('load', calm);
			}
			['pointerenter', 'focus'].forEach((n) => sh.querySelector('button').addEventListener(n, early));
			Promise.all(Array.from(sh.querySelectorAll('link'), (l) => new Promise((ok) => { l.onload = l.onerror = ok; }))).then(() => { styled = true; syncSwitch(); });
			document.body.appendChild(sw);
			// Deck の見出しは右の端までボタンが並ぶので、切り替えの分だけ空ける
			const st = document.createElement('style');
			st.textContent = 'html[data-pc-switch] .app .hd { padding-right: calc(128px + var(--switch-shift)); }';
			document.head.appendChild(st);
		}
		root.toggleAttribute('data-pc-switch', form === 'pc');
		syncKnobs();
		if (!sw) return;
		// 置き直すと中の CSS を読み直して一瞬くずれるので、動かすのは PC版とスマホ版の幅が替わったときだけ
		if (row !== (document.body.firstElementChild === sw)) document.body[row ? 'prepend' : 'append'](sw);
		// 今の画面では小窓・引き出しより下、新しい画面では枠より上
		// 100vw はバーを含み、100% は含まない。差を引くと、バーが出ていても窓の端から同じ間になる。スマホ版の場所は css/sp/base.css の .sp-hd と同じ
		sw.style.cssText = top ? 'all:initial;display:block;height:38px' + (form === 'pc' ? ';position:relative;z-index:46' : '') :
			'all:initial;' + (UmaPc.isActive() && UmaPc.z < 1 ? 'zoom:' + UmaPc.z + ';' : '') + 'position:fixed;right:calc(' + gap + 'px + 100% - 100vw / ' + (UmaPc.isActive() ? UmaPc.z : 1) + ');top:6px;z-index:' + (UmaPc.isActive() ? '2147483001' : '30') + ';display:' + (show ? 'block' : 'none');
		if (!styled) sw.style.visibility = 'hidden';   // CSS が届く前の形を見せない
		sw.shadowRoot.querySelector('.pc').style.cssText = top ? 'position:absolute;top:8px;right:calc(max(6px, env(safe-area-inset-right)) + ' + bar + 'px + 100% - 100vw)' : '';
		const b = sw.shadowRoot.querySelector('button');
		b.setAttribute('aria-disabled', String(UmaPc.switchLocked));
		if (UmaPc.race) sw.shadowRoot.querySelector('.pc').dataset.race = UmaPc.race;
		sw.shadowRoot.querySelector('.pc').classList.toggle('dark', root.getAttribute('data-theme') === 'dark');
	}

	/* ---- 切り替え。続けて押されても、前の切り替えが終わってから次を始める ---- */
	let queue = Promise.resolve();
	function apply() {
		queue = queue.then(run, run);
		return queue;
	}
	/** 画面を替える所はここだけ。押して切り替えたときは、演出（UmaPc.effect）を通す */
	async function swap(d, change) {
		let done = null;
		const go = () => done || (done = (async () => {
			await change();
			await bodyReady;
			syncSwitch();
			if (d.from !== d.to) window.dispatchEvent(new CustomEvent('uma-ui', { detail: { form: d.to, from: d.from } }));
		})());
		if (goal && d.from !== d.to && !still() && UmaPc.effect) {
			try { await UmaPc.effect.run(d, go); } catch (e) { console.error('[UmaPc] 演出', e); }
		}
		await go();   // 演出が失敗しても、画面は替える
	}
	const wanted = () => (E.choice() === 'new' ? E.form() : '');
	async function run() {
		const want = wanted(), now = UmaPc.form();
		const wasActive = UmaPc.isActive();
		if (FILES[want]) {
			// 枠を出す。用意ができるまでは、いまの画面を見せておく
			const first = !frames[want], before = active;
			active = want;
			try { await Promise.all([loadFrame(want), slid]); } catch (e) {
				active = before;
				const other = now !== want && wasActive;   // もう1つの枠から移ろうとしていた
				if (other) shells[now].onHide();
				E.fail(e);
				await bodyReady;
				if (other) await UmaPc.bridge.showOld();
				syncSwitch();
				return;
			}
			if (goal && now !== want && !still()) await Promise.race([shells[want].made, new Promise((ok) => setTimeout(ok, FILL))]);   // 中身の無い画面へ動かない
			if (wanted() !== want) { active = before; return; }   // 途中で押し直された。次の回が替える
			await swap({ from: now, to: want }, () => {
				if (now !== want) {
					if (wasActive && shells[now]) shells[now].onHide();
					root.setAttribute('data-ui', want);
					syncSwitch();
					shells[want].onShow(true);
				} else if (first) shells[want].onShow(false);
			});
		} else {
			// 前の画面を出す（Deck のスマホ版も、前の画面の要素で動く）
			await slid;
			if (wasActive && frames[now]) await frames[now].catch(() => {});
			if (wanted() !== want) return;
			await swap({ from: now, to: want }, async () => {
				if (wasActive && shells[now]) shells[now].onHide();
				if (want) root.setAttribute('data-ui', want);
				else root.removeAttribute('data-ui');
				if (document.body) syncSwitch();
				if (wasActive) {
					// 隠れているあいだ幅が 0 だった部品に、測り直させる
					window.dispatchEvent(new Event('resize'));
					if (UmaPc.bridge) await UmaPc.bridge.showOld();
					else await E.restoreSkipped(loadJs);
				}
			});
		}
	}
	if (E.form() === 'pc') bodyReady.then(() => loadJs('js/pc/switch-fx.js')).catch(() => {});   // 読めなければ、演出なしで替わる
	E.onWidth(apply);
	if (window.MutationObserver) new MutationObserver(syncSwitch).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
	apply();
})();
