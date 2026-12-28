// T308（2026-12-23）の検査。UmaStar OCR と UmaExam OCR で少しだけ違う関数を js/ocr-page-shared.js の1つにした。
// どれも、ページごとに違う値（ツールの名前・お知らせ・鍵・色・押せない条件）がそのページのまま出ることを見る。期待値はここに直に書く（製品の定数を読まない）。
//  (1) 動画を選ぶ・ウィンドウの取り込みの始まり（取り消し・失敗・止める）と、処理中に始まらないこと
//  (2) 共通の見た目・外部の見た目が読めないときの知らせに、そのツールの名前が付く
//  (3) お知らせ: メニューから開く・‹ ›・閉じたときの既読の印
//  (4) 引き出しを閉じると、中の「結合画像の設定」も閉じる・右下のボタンに戻る
//  (5) 入れる人の2択と模式図・触れている間の強調・画像を入れる枠の色
// run-smoke.mjs の末尾から register308() で呼ばれる（`npm run test:visual -- --only=T308`）。

const OF = {
	'special.html': {
		key: 'special', name: 'UmaStar OCR', pre: 'uma-special-', other: 'uma-exam-', drawer: 'stitch', triggers: ['fab-item-stitch'],
		notices: ['fsel', 'scenario', 'stitch', 'ui', 'video'], busy: 'combinedInProgress = true', idle: 'combinedInProgress = false',
		hover: ['hover:bg-green-50/40', 'hover:border-green-400'], iconHover: 'group-hover:text-green-600',
	},
	'exam.html': {
		key: 'exam', name: 'UmaExam OCR', pre: 'uma-exam-', other: 'uma-special-', drawer: 'result', triggers: ['fab-item-result', 'fab-item-stitch'],
		notices: ['edition', 'fsel', 'scenario', 'ui', 'video'], busy: "busyBtnId = 'process-btn'", idle: 'busyBtnId = null',
		hover: ['hover:bg-[var(--uma-control-soft)]/40', 'hover:border-[var(--uma-control-border-strong)]'], iconHover: 'group-hover:text-[var(--uma-control-mark)]',
	},
};

export async function register308({ block, assert, browser, base, openPage }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

	for (const [file, P] of Object.entries(OF)) {
		await block('T308(1) ' + file + ': 動画を選ぶ・ウィンドウの取り込みを始める（取り消し・失敗・止める）。処理中は始まらない', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file);
			const r = await page.evaluate(async ({ busy, idle }) => {
				const run = (s) => (0, eval)(s), out = {}, tick = () => new Promise((q) => setTimeout(q, 0));
				selectStepTab(2); setUploadMode('video');
				const input = document.getElementById('video-file-input'), begin = UmaPcCapture.begin, stopped = window.onCaptureStopped, err = console.error;
				let clicks = 0, begins = 0, got = [], logged = 0;
				input.click = () => { clicks++; };
				window.onCaptureStopped = (i, s, why) => { got.push([i, s && s.id, why]); };
				console.error = () => { logged++; };
				try {
					// 動画を選ぶ
					activePersonSet = 1; openVideoImport(); out.pick = [clicks, videoPending && videoPending.setIdx];
					videoPending = null; activePersonSet = 0;
					// 処理中・結合中・取り込み中は、どちらも始まらない
					UmaPcCapture.begin = async () => { begins++; return null; };
					out.blocked = [];
					for (const [on, off] of [[busy, idle], ['stitchInProgress = true', 'stitchInProgress = false'], ['videoBusy = { setIdx: 0 }', 'videoBusy = null']]) {
						run(on); openVideoImport(); await startPcCapture(); run(off);
						out.blocked.push([clicks - 1, begins, videoPending]);
					}
					// 選ぶのをやめた: 何も出さずに入口へ戻る
					UmaPcCapture.begin = async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); };
					await startPcCapture();
					out.cancel = { busy: videoBusy, box: !!document.getElementById('cap-box'), alert: document.querySelectorAll('.video-error, .video-box-error, [role="alert"]').length, logged };
					// ほかの失敗: 失敗の箱を出す
					const alerts = document.querySelectorAll('[role="alert"]').length;
					UmaPcCapture.begin = async () => { throw new Error('y'); };
					await startPcCapture();
					out.fail = { busy: videoBusy, more: document.querySelectorAll('[role="alert"]').length - alerts, logged };
					clearVideoBoxes();
					// 始まった: 枠が出て、止めると1回だけ終わりの処理へ渡す
					let hooks = null; const calls = [];
					const session = { id: 's', stream: new MediaStream(), stop: (why) => { calls.push(why); hooks.onStop(why); hooks.onStop('again'); } };
					UmaPcCapture.begin = async (h) => { hooks = h; lastCaptureArea = { ok: 1 }; return session; };
					lastCaptureArea = { old: 1 };
					await startPcCapture();
					out.run = { busy: videoBusy && [videoBusy.setIdx, videoBusy.step, videoBusy.capture, videoBusy.ctrl instanceof AbortController], box: !!document.getElementById('cap-box'), tick: hooks.onTick === renderCaptureTick };
					document.getElementById('cap-stop').click(); await tick();
					out.stop = [calls, got];
					videoBusy = null; setVideoBusyUi(false); clearCaptureStage(0); removeCaptureVideo();
				} finally { UmaPcCapture.begin = begin; window.onCaptureStopped = stopped; delete input.click; console.error = err; }
				return out;
			}, P);
			assert(r.pick.join() === '1,1', 'T308(1) ' + file + ' 「動画を選ぶ」で、見ているセットのファイルの選択が開く', r.pick);
			assert(r.blocked.length === 3 && r.blocked.every((b) => b[0] === 0 && b[1] === 0 && b[2] === null), 'T308(1) ' + file + ' 読み取り中・結合中・取り込み中は、動画もウィンドウも始まらない', r.blocked);
			assert(r.cancel.busy === null && !r.cancel.box && r.cancel.alert === 0 && r.cancel.logged === 0, 'T308(1) ' + file + ' 選ぶのをやめたら、案内を出さずに入口へ戻る', r.cancel);
			assert(r.fail.busy === null && r.fail.more === 1 && r.fail.logged === 1, 'T308(1) ' + file + ' 始められなかったら、失敗の箱を1つ出す', r.fail);
			assert(r.run.busy && r.run.busy.join() === '0,0,true,true' && r.run.box && r.run.tick, 'T308(1) ' + file + ' 始まると取り込み中の枠が出る', r.run);
			assert(JSON.stringify(r.stop) === JSON.stringify([['stop'], [[0, 's', 'stop']]]), 'T308(1) ' + file + ' 「止める」で、終わりの処理へ1回だけ渡す', r.stop);
			assert(jsErrors(errors).length === 0, 'T308(1) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T308(2) ' + file + ': 見た目のファイルが古い・読めないときの知らせに、そのツールの名前が付く／②③の「画像を更新」は読み取り中に押せない', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file);
			const r = await page.evaluate(({ busy, idle }) => {
				const run = (s) => (0, eval)(s), out = {}, warn = console.warn, logs = [], loaded = loadedCssVersion, tw = isTailwindLoaded, root = document.documentElement;
				const toast = () => document.getElementById('toast-message').textContent;
				console.warn = (m) => { logs.push(m); };
				try {
					out.ok = [verifyCommonCssVersion(), logs.length];
					loadedCssVersion = (prop) => (prop === '--uma-shell-css-version' ? '' : prop === '--common-css-version' ? '2000-01-01a' : loaded(prop));
					out.bad = [verifyCommonCssVersion(), logs.pop(), toast()];
					root.classList.remove('uma-tw-ready');
					isTailwindLoaded = () => false; verifyTailwindLoaded(0);
					out.tw = [root.classList.contains('uma-tw-ready'), logs.pop(), toast()];
					isTailwindLoaded = () => true; verifyTailwindLoaded(0);
					out.twOk = [root.classList.contains('uma-tw-ready'), logs.length];
				} finally { console.warn = warn; loadedCssVersion = loaded; isTailwindLoaded = tw; }
				// 「画像を更新」: 引き出しのボタンと動画の結果のボタン
				const state = stitchRefreshState, vstate = videoRefreshState, box = document.createElement('div');
				box.className = 'video-result'; box.innerHTML = '<button data-video-refresh="0"><span></span></button><p class="video-refresh-note" hidden></p>';
				document.body.appendChild(box);
				const look = () => { updateStitchRefreshUi(); const v = box.querySelector('button'), s = document.getElementById('stitch-refresh-btn'), n = document.getElementById('stitch-refresh-note'); return [!!s, s && s.disabled, s && s.getAttribute('data-state'), n && n.hidden, v.disabled, v.getAttribute('data-state'), box.querySelector('p').hidden, v.textContent].join(); };
				try {
					out.refresh = {};
					for (const st of ['ready', 'same', 'stale']) { stitchRefreshState = () => st; videoRefreshState = () => st; out.refresh[st] = look(); }
					stitchRefreshState = () => 'ready'; videoRefreshState = () => 'ready';
					stitchInProgress = true; out.stitching = look(); stitchInProgress = false;
					run(busy); videoRefreshBusy = 0; out.videoBusy = [...document.querySelectorAll('[data-video-refresh]')].map((b) => { updateVideoRefreshUi(); return b.disabled + ',' + b.textContent; }).join(); videoRefreshBusy = -1; run(idle);
				} finally { stitchRefreshState = state; videoRefreshState = vstate; box.remove(); updateStitchRefreshUi(); }
				return out;
			}, P);
			assert(r.ok.join() === 'true,0', 'T308(2) ' + file + ' 版が合っていれば何も出さない', r.ok);
			assert(r.bad[0] === false && r.bad[2].startsWith('css/tokens.css が古い版です（読込:2000-01-01a / 期待:') && r.bad[2].endsWith('。css/shell.css を読み込めていません。キャッシュを消して再読み込みしてください。') && r.bad[1] === '[' + P.name + '] ' + r.bad[2],
				'T308(2) ' + file + ' 古い版・読めないファイルの名前を知らせ、記録にはツールの名前が付く', r.bad);
			assert(r.tw[0] === false && r.tw[2] === '表示に必要なファイルを読み込めませんでした。ページを再読み込みしてください。' && r.tw[1] === '[' + P.name + '] ' + r.tw[2] && r.twOk.join() === 'true,0', 'T308(2) ' + file + ' Tailwind が読めないときも同じ・読めたら印を付ける', { tw: r.tw, ok: r.twOk });
			assert(r.refresh.ready === 'true,false,ready,true,false,ready,true,画像を更新' && r.refresh.same === 'true,true,same,true,true,same,true,画像を更新' && r.refresh.stale === 'true,true,stale,false,true,stale,false,画像を更新',
				'T308(2) ' + file + ' 「画像を更新」が押せるのは設定が変わったときだけ・やり直しが要るときだけ案内が出る', r.refresh);
			assert(r.stitching === 'true,true,ready,true,true,ready,true,画像を更新' && r.videoBusy === 'true,更新中…', 'T308(2) ' + file + ' 結合中・読み取り中は押せない', { s: r.stitching, v: r.videoBusy });
			assert(jsErrors(errors).length === 0, 'T308(2) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T308(3) ' + file + ': お知らせをメニューから開く・前後へ送る・閉じると、そのツールの鍵にだけ既読が付く', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file);
			const r = await page.evaluate(({ key, pre, other }) => {
				const out = {}, shown = () => !document.getElementById('ui-notice').hidden, keys = (p) => Object.keys(localStorage).filter((k) => k.startsWith(p) && k.endsWith('-notice')).sort();
				if (uiNoticeOpen) closeUiNotice();
				[...keys('uma-special-'), ...keys('uma-exam-')].forEach((k) => localStorage.removeItem(k));
				out.unseen = hasSeenVideoNotice();
				toggleToolDropdown();
				const hist = UmaAnnounce.history(key).map((h) => h.kind);
				openAnnounceFromMenu();
				document.getElementById('ui-notice-tab-notice').click();   // 先に開くのは「更新履歴」のタブ
				out.open = [shown(), document.getElementById('tool-dropdown-menu').classList.contains('hidden'), uiNoticeKind === hist[0]];
				out.walk = [];
				navUiNotice('newer'); out.walk.push(uiNoticeKind);
				for (let i = 0; i < hist.length; i++) { navUiNotice('older'); out.walk.push(uiNoticeKind); }
				navUiNotice('newer'); out.walk.push(uiNoticeKind);
				out.wantWalk = [hist[0], ...hist.slice(1), hist[hist.length - 1], hist[Math.max(0, hist.length - 2)]];
				out.title = document.querySelector('#ui-notice .notice-head-tool').textContent;
				closeUiNotice();
				out.closed = [shown(), document.getElementById('ui-notice-backdrop').hidden, document.body.style.overflow, uiNoticeOpen, uiNoticeReturnFocus];
				out.mine = keys(pre); out.theirs = keys(other);
				out.video = [localStorage.getItem(pre + 'video-notice') === UmaAnnounce.VIDEO[key].id, UmaAnnounce.VIDEO.special.id !== UmaAnnounce.VIDEO.exam.id || UmaAnnounce.VIDEO.special !== UmaAnnounce.VIDEO.exam, hasSeenVideoNotice()];
				const before = JSON.stringify(localStorage);
				closeUiNotice(); navUiNotice('older'); markVideoNoticeSeen();   // 開いていないときは何もしない
				out.quiet = before === JSON.stringify(localStorage) && !shown();
				return out;
			}, P);
			assert(r.unseen === false && r.open.join() === 'true,true,true', 'T308(3) ' + file + ' メニューの「お知らせ」で、メニューが閉じて最新の1件が開く', r);
			assert(r.walk.join() === r.wantWalk.join() && r.walk.length > 2 && r.title === P.name, 'T308(3) ' + file + ' ‹ › でこのツールのお知らせを順に送る（端では止まる）', { got: r.walk, want: r.wantWalk, title: r.title });
			assert(JSON.stringify(r.closed) === JSON.stringify([false, true, '', false, null]), 'T308(3) ' + file + ' 閉じると本文に戻る', r.closed);
			assert(r.theirs.length === 0 && r.mine.join() === P.notices.map((k) => P.pre + k + '-notice').join() && r.video.join() === 'true,true,true', 'T308(3) ' + file + ' 既読は、このツールの鍵にだけ付く', { mine: r.mine, theirs: r.theirs, video: r.video });
			assert(r.quiet, 'T308(3) ' + file + ' 開いていないときに閉じる・送るを呼んでも何も変わらない', r.quiet);
			assert(jsErrors(errors).length === 0, 'T308(3) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		for (const w of [390, 1280]) await block('T308(4) ' + file + '（' + w + 'px）: 引き出しを閉じると中の「結合画像の設定」も閉じ、右下のボタンへ戻る・未読の丸', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file, { width: w, height: 800 });
			const r = await page.evaluate(async ({ drawer, triggers }) => {
				const out = {}, id = (x) => document.getElementById(x), wait = (ms) => new Promise((q) => setTimeout(q, ms));
				if (uiNoticeOpen) closeUiNotice();
				const c = document.createElement('canvas'); c.width = 40; c.height = 60;
				await stitchPngReady(c);
				appendStitchResultBlock(id('stitch-result-content'), PERSON_SETS[0], c);
				if (!document.querySelector('#stitch-result-content .stitch-set-btn')) id('stitch-result-content').appendChild(makeStitchSetBtn(PERSON_SETS[0]));
				setSectionReady('stitch', true);
				if (typeof selectResultTab === 'function') selectResultTab('stitch');
				// 未読の丸は、畳んでいる間だけ・どちらかが未読のとき
				const dot = () => { updateFabUnseenDot(); return !id('fab-unseen-dot').hidden; };
				out.dot = [];
				for (const [a, b] of [[false, false], [true, false], [false, true], [true, true]]) { fabUnseen.result = a; fabUnseen.stitch = b; out.dot.push(dot()); }
				setFabOpen(true); out.fabOpen = [fabOpen, id('fab-nav').classList.contains('open'), id('fab-toggle').getAttribute('aria-expanded'), !id('fab-unseen-dot').hidden];
				setFabOpen(false); out.fabShut = [fabOpen, id('fab-nav').classList.contains('open'), id('fab-toggle').getAttribute('aria-expanded'), !id('fab-unseen-dot').hidden];
				fabUnseen.result = fabUnseen.stitch = false;
				closeDrawer();   // 開いていなければ何もしない
				openDrawer(drawer); updateDrawerStitchFab();
				const btn = document.querySelector('#stitch-result-content .stitch-set-btn'), pop = id('stitch-drawer-pop');
				const look = () => ({ pop: !pop.hidden, btn: btn.getAttribute('aria-expanded'), btnShown: !btn.hidden, trig: triggers.map((t) => id(t).getAttribute('aria-expanded')).join(), nav: !id('fab-nav').hidden, over: document.body.style.overflow, key: openDrawerKey, undo: id('deck-undo-btn') ? id('deck-undo-btn').hidden : null });
				btn.click(); out.open = look();
				id('toast').style.setProperty('--uma-toast-lift', '99px');
				closeDrawer(); out.shut = look(); out.focus = document.activeElement.id; out.lift = id('toast').style.getPropertyValue('--uma-toast-lift');
				await wait(900);
				out.hidden = [...document.querySelectorAll('.uma-drawer')].every((d) => d.hidden) && id('drawer-backdrop').hidden;
				// 閉じてすぐ開き直しても、あとから隠れない
				openDrawer(drawer); closeDrawer(); openDrawer(drawer); await wait(900);
				out.again = [openDrawerKey === drawer, id(drawer + '-drawer').hidden, id('drawer-backdrop').hidden];
				// 結合画像が無くなったら、設定のボタンも開いていた設定も消える
				btn.click(); out.popAgain = !pop.hidden;
				setSectionReady('stitch', false); updateDrawerStitchFab(); out.none = look();
				closeDrawer();
				return out;
			}, P);
			assert(r.dot.join() === 'false,true,true,true', 'T308(4) ' + file + ' どちらかが未読なら丸を1つ出す', r.dot);
			assert(r.fabOpen.join() === 'true,true,true,false' && r.fabShut.join() === 'false,false,false,true', 'T308(4) ' + file + ' ボタン群を開いている間は丸を隠す', { open: r.fabOpen, shut: r.fabShut });
			assert(r.open.pop && r.open.btn === 'true' && r.open.btnShown && r.open.trig === P.triggers.map(() => 'true').join() && !r.open.nav && r.open.over === 'hidden' && r.open.key === P.drawer && r.open.undo !== false, 'T308(4) ' + file + ' 前提: 引き出しと設定が開いている', r.open);
			assert(!r.shut.pop && r.shut.btn === 'false' && r.shut.trig === P.triggers.map(() => 'false').join() && r.shut.nav && r.shut.over === '' && r.shut.key === null && r.shut.undo !== true && r.focus === 'fab-toggle' && r.lift === '',
				'T308(4) ' + file + ' 閉じると、設定も一緒に閉じ、本文と右下のボタンへ戻る', { shut: r.shut, focus: r.focus, lift: r.lift });
			assert(r.hidden && r.again.join() === 'true,false,false', 'T308(4) ' + file + ' 動きが終わると隠れる・すぐ開き直したら隠れない', { hidden: r.hidden, again: r.again });
			assert(r.popAgain && !r.none.pop && !r.none.btnShown, 'T308(4) ' + file + ' 結合画像が無くなると、設定のボタンと設定が消える', r.none);
			assert(jsErrors(errors).length === 0, 'T308(4) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T308(5) ' + file + ': 入れる人の2択と模式図・触れている間の強調・画像を入れる枠・表の列', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file);
			const r = await page.evaluate(async () => {
				const out = {}, wrap = document.querySelector('[data-stitch-show-panel]');
				const pressed = () => [...wrap.querySelectorAll('[data-stitch-persons]')].map((b) => b.getAttribute('data-stitch-persons') + ':' + b.getAttribute('aria-pressed') + ':' + b.disabled).sort().join();
				const png = (n) => new Promise((q) => { const c = document.createElement('canvas'); c.width = 60; c.height = 100; c.toBlob((b) => q(new File([b], n + '.png', { type: 'image/png' }))); });
				out.p0 = pressed();
				setStitchPersons(1); out.p1 = pressed(); setStitchPersons(9); out.p9 = pressed(); setStitchPersons(3);
				const file = await png('a'), file2 = await png('b');
				await addPersonFiles(0, [file, file2]); out.one = pressed();
				out.shapeCols = [...wrap.querySelectorAll('[data-stitch-wire-cols]')].filter((e) => !e.hidden).map((e) => e.getAttribute('data-stitch-wire-cols')).join();
				// 画像の一覧: 動画の画は1つのタイルにまとまり、ほかの画像だけが並ぶ。× は persons[].files の位置で消す
				persons[0].video = { files: [file], shifts: [], uncertain: [], still: [], ages: null, anchorY: 0, expanded: false }; renderPersonImageList(0);
				const list = document.querySelector('.person-image-list[data-person="0"]');
				out.list = [list.querySelectorAll('.video-tile').length, [...list.querySelectorAll('.person-image-remove')].map((b) => b.getAttribute('onclick')).join('|')];
				clearPersonSet(0);
				// 触れている間の強調
				out.hot = {};
				wrap.querySelectorAll('[data-stitch-hot]').forEach((el) => {
					const hot = () => [...new Set([...wrap.querySelectorAll('.is-hot')].map((e) => e.getAttribute('data-stitch-part')))].sort().join('+');
					el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const on = hot();
					el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); const off = hot();
					el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); const f = hot();
					el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
					out.hot[el.getAttribute('data-stitch-hot')] = [on, off, f, hot()].join('/');
				});
				bindStitchShowHighlight(null);
				// 画像を入れる枠
				const col = document.querySelector('.upload-col[data-person="4"]'), drop = col.querySelector('label'), icon = col.querySelector('label svg, label i');
				out.drop = [col.querySelector('p').textContent.trim(), drop.getAttribute('aria-label'), drop.title, col.querySelectorAll('input[type=file][multiple]').length];
				out.dropClass = drop.className; out.iconClass = icon.getAttribute('class');
				out.panels = [0, 1].map((i) => { const p = document.querySelector('#personset-' + 'AB'[i] + '-wrap .upload-set-panel'); return { cls: p.className.split(/\s+/).sort().join(' '), style: p.getAttribute('style'), bg: getComputedStyle(p).backgroundColor, cols: p.querySelectorAll('.upload-col').length }; });
				// 表の列（区切り線はセットの境目だけ）
				const keep = personResults; personResults = PERSON_LABELS.map((_, i) => (i === 1 ? null : { x: i }));
				out.idx = activePersonIndexes().join(); personResults = keep;
				out.meta = buildColumnMeta([0, 2, 3, 5]).map((m) => [m.idx, m.hue, m.boundary].join(':')).join();
				return out;
			});
			const three = (a, b, c) => ['1:' + a, '2:' + b, '3:' + c].join();
			assert(r.p0 === three('false:false', 'false:false', 'true:false') && r.p1 === three('true:false', 'false:false', 'false:false') && r.p9 === r.p1 && r.one === three('true:false', 'false:true', 'false:true'), 'T308(5) ' + file + ' 入れる人: 選んだ組だけが押された形・画像の無い組は押せない', { p0: r.p0, p1: r.p1, p9: r.p9, one: r.one });
			assert(r.shapeCols === '3', 'T308(5) ' + file + ' 模式図は今の形を1つだけ出す', r.shapeCols);
			assert(r.list[0] === 1 && r.list[1] === 'removePersonImage(0, 1)', 'T308(5) ' + file + ' 動画の画は1つにまとめ、ほかの画像の × は元の並びの番号で消す', r.list);
			const want = file === 'special.html'
				? { marker: 'marker+people', roster: 'roster', factor: 'factor', sp: 'sp', table: 'table', title: 'title' }
				: { banner: 'banner', scenario: 'scenario', marks: 'marks', legend: 'legend', conditions: 'conditions' };
			assert(Object.keys(want).every((k) => r.hot[k] === [want[k], '', want[k], ''].join('/')) && Object.keys(r.hot).length === Object.keys(want).length, 'T308(5) ' + file + ' チェックに触れている間だけ、模式図の対応する所を強調する', r.hot);
			assert(r.drop.join() === '祖B1,祖B1のスクショを選択,祖B1のスクショを選択,1' && P.hover.every((c) => r.dropClass.split(/\s+/).includes(c)) && r.iconClass.split(/\s+/).includes(P.iconHover), 'T308(5) ' + file + ' 画像を入れる枠の名前と、触れたときの色', { drop: r.drop, cls: r.dropClass, icon: r.iconClass });
			const sp = file === 'special.html', cls = (hue) => (sp ? ['border', 'p-4', 'person-col-' + hue, 'rounded-2xl', 'upload-set-panel'] : ['border', 'exam-set-panel', 'p-4', 'rounded-2xl', 'upload-set-panel']).join(' ');
			assert(r.panels.every((p, i) => p.cls === cls(['blue', 'red'][i]) && p.cols === 3 && (sp ? p.style === null : /background-color/.test(p.style))) && r.panels[0].bg !== r.panels[1].bg, 'T308(5) ' + file + ' 親A・親B の枠の色の付け方', r.panels);
			assert(r.idx === '0,2,3,4,5' && r.meta === '0:blue:false,2:blue:false,3:red:true,5:red:false', 'T308(5) ' + file + ' 表の列: 結果のある人だけ・区切り線はセットの境目だけ', { idx: r.idx, meta: r.meta });
			assert(jsErrors(errors).length === 0, 'T308(5) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});
	}
}
