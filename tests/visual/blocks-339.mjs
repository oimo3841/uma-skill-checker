// T339（2026-12-26）の検査。総点検の答え（問1〜問4）と、聞かずに直した8件。
//  (1) UmaStar: 画像はあるが②のスキルが空のとき、開始のボタンが「先に②でスキルを選ぶ」になり、押すと②へ移る
//  (2) スマホの「戻る」で、開いている引き出し・小窓だけが閉じる（画像は残る）。開け閉めしても押す回数は増えない
//  (3) 幅の狭いスマホ: 手順のタブは数だけで1段・「セットをクリア」は名前の1つ上の行／横向き: ボタン2つと「＋」が横1列
//  (4) 照合結果の上の1行（②のスキル・画像を変えたとき）
//  (5) 保存するときの名前・動画の失敗の文・「画像を更新」の失敗・注意の印・辞書の場所・レースの欄
//  (6) 「セットをクリア」の「元に戻す」
//  (7) UmaStar を2つのタブで開いたとき
//  (8) Deck のバックアップの読み込み
//  (9) 画面の文言（結果の画面の名前・何も無いときの文）と、Deck「親Bのおすすめ」の候補がいないときの高さ
// run-smoke.mjs の末尾から register339() で呼ばれる（`npm run test:visual -- --only=T339`）。

export async function register339({ block, assert, browser, base, openPage, seedSpecialResults, USER_DATA, TEMPLATE_ID }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const PAGES = ['special.html', 'exam.html'];
	const EMPTY = { ...USER_DATA, templates: [], records: [] };
	const start = async (file, w = 360, h = 740, ud) => {
		const o = await openPage(browser, base, file, { width: w, height: h }, ud);
		await o.page.evaluate((id) => { if (uiNoticeOpen) closeUiNotice(); if (id) deckTemplateManager.openEditor(id); }, file === 'special.html' && ud !== EMPTY ? TEMPLATE_ID : null);
		await o.page.waitForTimeout(150);
		return o;
	};
	const addFiles = (page, idx, n, tag = 'p') => page.evaluate(async ({ idx, n, tag }) => {
		const out = [];
		for (let i = 0; i < n; i++) {
			const c = document.createElement('canvas'); c.width = 60; c.height = 130; c.getContext('2d').fillRect(0, 0, 20 + i, 20);
			out.push(new File([await new Promise((r) => c.toBlob(r))], tag + idx + '-' + i + '.png', { type: 'image/png' }));
		}
		addPersonFiles(idx, out);
	}, { idx, n, tag });
	const box = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const q = e.getBoundingClientRect(); return { x: Math.round(q.left), y: Math.round(q.top), w: Math.round(q.width), h: Math.round(q.height), r: Math.round(q.right), b: Math.round(q.bottom) }; }, sel);
	const toast = (page) => page.evaluate(() => ({ text: document.getElementById('toast-message').textContent, icon: [...document.querySelectorAll('#toast [data-toast-icon]')].filter((e) => e.getClientRects().length).map((e) => e.getAttribute('data-toast-icon')).join() }));
	const files = (page) => page.evaluate(() => persons.map((p) => p.files.length).join());
	// 作り物の結合画像（ok 枚）と失敗の帯（bad 本）
	const seedStitch = (page, ok, bad = 0) => page.evaluate(async ({ ok, bad }) => {
		const at = document.getElementById('stitch-result-content'); at.innerHTML = '';
		for (let i = 0; i < ok; i++) { const c = document.createElement('canvas'); c.width = 400; c.height = 300; c.getContext('2d').fillRect(0, 0, 400, 300); await stitchPngReady(c); appendStitchResultBlock(at, PERSON_SETS[i], c, { settings: true }); }
		for (let i = 0; i < bad; i++) appendStitchErrorBlock(at, PERSON_SETS[1], '画像が1枚だけです');
		setSectionReady('stitch', ok + bad > 0);
	}, { ok, bad });

	/* ---------- (1) ---------- */
	await block('T339(1) special.html: ②が空なら、開始のボタンが②へ案内する', async () => {
		const { ctx, page, errors } = await start('special.html', 360, 740, EMPTY);
		const btn = () => page.evaluate(() => { const b = document.getElementById('process-stitch-btn'); return { text: b.innerText.trim(), off: b.disabled, icon: [...b.querySelectorAll('svg')].filter((s) => s.getClientRects().length).length }; });
		await page.evaluate(() => selectStepTab(2));
		let b = await btn();
		assert(b.off && b.text === 'OCR処理＋画像結合を開始する', 'T339(1) 画像が無いうちは今までどおり押せない', b);
		await addFiles(page, 0, 1);
		b = await btn();
		assert(!b.off && b.text === '先に②でスキルを選ぶ' && b.icon === 1, 'T339(1) 画像を入れると「先に②でスキルを選ぶ」になり押せる', b);
		await page.click('#process-stitch-btn');
		const t = await toast(page);
		assert(await page.locator('#step-panel-1').isVisible(), 'T339(1) 押すと②へ移る', null);
		assert(t.text === '②でスキルを選んでください' && t.icon === 'warn', 'T339(1) 注意の印つきで知らせる', t);
		assert(await files(page) === '1,0,0,0,0,0', 'T339(1) 画像は残る', await files(page));
		await page.evaluate(() => { setUploadMode('video'); });
		assert((await btn()).text === '先に②でスキルを選ぶ' || !(await page.locator('#step-panel-2').isVisible()), 'T339(1) 動画に切り替えても字は同じ', await btn());
		await page.evaluate(() => { setUploadMode('shot'); });
		await page.evaluate((ud) => { UmaSkillDeckCore.replaceUserData(ud); deckTemplateManager.openEditor(ud.templates[0].templateId); selectStepTab(2); }, USER_DATA);
		b = await btn();
		assert(!b.off && b.text === 'OCR処理＋画像結合を開始する' && b.icon === 1, 'T339(1) ②を選ぶと、いつものボタンに戻る', b);
		assert(jsErrors(errors).length === 0, 'T339(1) エラー0', jsErrors(errors));
		await ctx.close();
	});

	/* ---------- (2) ---------- */
	const color = `UmaManualColor.open((() => { const c = document.createElement('canvas'); c.width = 300; c.height = 600; return { canvas: c, boxes: [{ x0: 10, x1: 90, y0: 10, y1: 40 }], colors: {}, render: async () => c, close: () => {}, saveLink: () => {} }; })())`;
	const LAYERS = {
		'special.html': [
			['照合結果の引き出し', 'openDrawer("result")', 1], ['結合画像の引き出し', 'openDrawer("stitch")', 1],
			['引き出し＋結合画像の設定', 'openDrawer("stitch"); openStitchSettings(document.querySelector(".stitch-set-btn"))', 2],
			['右下のメニュー', 'setFabOpen(true)', 1], ['右下からの設定', 'openFabStitchSettings()', 1], ['ツール切り替え', 'toggleToolDropdown()', 1],
			['お知らせ', 'openUiNotice("video")', 1], ['スクショで追加の案内', 'openSkillsetGuide()', 1],
			['育成ウマ娘を選ぶ小窓', 'selectStepTab(0); document.querySelector("#deck-roster-panel [data-usd-act=pick-uma]").click()', 1],
			['セットの一覧', 'document.querySelector("[data-usd-act=set-list]").click()', 1], ['レースの選択', 'document.querySelector("[data-usd-act=set-race]").click()', 1],
			['スキルを選ぶ画面', 'UmaSkillDeckCore.openSkillPicker([], () => {})', 1],
			['色を付ける画面', color, 1], ['引き出し＋色を付ける画面', 'openDrawer("stitch"); ' + color, 2],
		],
		'exam.html': [
			['照合結果の引き出し', 'selectResultTab("result"); openDrawer("result")', 1],
			['引き出し＋結合画像の設定', 'selectResultTab("stitch"); openDrawer("result"); document.querySelector(".stitch-set-btn").click()', 2],
			['右下のメニュー', 'setFabOpen(true)', 1], ['右下からの設定', 'openStitchSettings("fab", document.getElementById("fab-toggle"))', 1], ['ツール切り替え', 'toggleToolDropdown()', 1],
			['シナリオ因子の一覧', 'openFactorList()', 1], ['遺伝子の一覧', 'openGeneList()', 1], ['効率の説明', 'selectStepTab(1); document.getElementById("eff-help-btn").click()', 1],
			['お知らせ', 'openUiNotice("video")', 1],
		],
	};
	const layers = (page) => page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"], .uma-popover, .usd-modal, #tool-dropdown-menu:not(.hidden), #fab-nav.open')].filter((e) => !e.hidden && e.getClientRects().length && !(e.classList.contains('uma-drawer') && !e.classList.contains('open')) && !(e.parentElement && e.parentElement.closest('.usd-modal'))).length);
	for (const file of PAGES) await block('T339(2) ' + file + ': 「戻る」で開いているものだけが閉じ、画像は残る', async () => {
		const { ctx, page, errors } = await start(file);
		await addFiles(page, 0, 2);
		await seedStitch(page, 1);
		await page.evaluate(() => { setSectionReady('result', true); window.__mark = 1; selectStepTab(2); });
		await page.waitForTimeout(100);
		for (const [name, open, n] of LAYERS[file]) {
			const len0 = await page.evaluate(() => history.length);
			await page.evaluate((o) => { (0, eval)(o); }, open);
			await page.waitForTimeout(150);
			const opened = await layers(page);
			assert(opened === n, 'T339(2) ' + file + ' 前提: ' + name + ' が開く（' + n + '）', { opened, n });
			for (let left = n - 1; left >= 0; left--) {
				await page.goBack({ waitUntil: 'commit' }).catch(() => {});
				await page.waitForTimeout(550);
				const alive = await page.evaluate(() => window.__mark === 1).catch(() => false);
				if (!alive) { assert(false, 'T339(2) ' + file + ' ' + name + ' 「戻る」でページを離れてしまう', page.url()); await ctx.close(); return; }
				assert(await layers(page) === left, 'T339(2) ' + file + ' ' + name + ' 「戻る」1回で1つだけ閉じる（残り ' + left + '）', await layers(page));
			}
			assert(await files(page) === '2,0,0,0,0,0' && await page.locator('#stitch-result-content img').count() === 1, 'T339(2) ' + file + ' ' + name + ' 画像と結果が残る', await files(page));
			const st = await page.evaluate(() => (history.state && history.state.umaLayer) || 0);
			assert(st === 0, 'T339(2) ' + file + ' ' + name + ' 履歴の印も残らない', { st, len0 });
		}
		assert(!/[?#]/.test(page.url()), 'T339(2) ' + file + ' URL に ? も # も付かない', page.url());
		assert(jsErrors(errors).length === 0, 'T339(2) ' + file + ' エラー0', jsErrors(errors));
		await ctx.close();
	});
	for (const file of PAGES) await block('T339(2) ' + file + ': 開け閉めしたあとの「戻る」は1回で前のページへ戻る', async () => {
		const { ctx, page } = await start(file);
		await page.goto(base + '/README.md').catch(() => {});
		await page.goto(base + '/' + file, { waitUntil: 'load' });
		await page.waitForFunction(() => typeof openDrawer === 'function' && document.documentElement.classList.contains('uma-tw-ready'));
		await page.waitForTimeout(600);
		await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); });
		await page.waitForTimeout(300);
		for (let i = 0; i < 4; i++) {
			await page.evaluate(() => { setSectionReady('result', true); openDrawer('result'); }); await page.waitForTimeout(120);
			if (i % 2) await page.keyboard.press('Escape'); else await page.evaluate(() => closeDrawer());
			await page.waitForTimeout(120);
		}
		// 引き出しを開いたまま、もう一方へ切り替えて閉じる・メニューの項目から引き出しを開いて閉じる
		await page.evaluate(() => { setFabOpen(true); }); await page.waitForTimeout(80);
		await page.evaluate(() => { fabGoTo('result'); }); await page.waitForTimeout(500);
		await page.evaluate(() => closeDrawer()); await page.waitForTimeout(500);
		// ページの途中で小窓を開け閉めしても、スクロールの位置が動かない
		await page.evaluate(() => { document.body.style.minHeight = '3000px'; window.scrollTo(0, 400); toggleToolDropdown(); }); await page.waitForTimeout(100);
		await page.evaluate(() => { window.scrollTo(0, 900); toggleToolDropdown(); }); await page.waitForTimeout(400);
		const y = await page.evaluate(() => Math.round(scrollY));
		assert(y === 900, 'T339(2) ' + file + ' 閉じてもスクロールの位置は動かない', y);
		assert(await page.evaluate(() => history.scrollRestoration) === 'auto', 'T339(2) ' + file + ' 閉じ終わるとブラウザの位置の復元は元どおり', null);
		const at = await page.evaluate(() => ({ st: history.state && history.state.umaLayer, n: openBackLayers().length }));
		assert(!at.st && at.n === 0, 'T339(2) ' + file + ' 何も開いていなければ履歴の印は無い', at);
		await page.goBack({ waitUntil: 'commit' }).catch(() => {});
		await page.waitForTimeout(300);
		assert(!page.url().endsWith(file), 'T339(2) ' + file + ' 1回の「戻る」で前のページへ戻る', page.url());
		// 開いたまま別のページへ移り、戻ってきたとき（履歴の印だけが残る）
		await page.goForward({ waitUntil: 'load' }).catch(() => {});
		await page.waitForTimeout(900);
		const back = await page.evaluate(() => ({ st: (history.state && history.state.umaLayer) || 0, n: openBackLayers().length }));
		assert(back.st === back.n, 'T339(2) ' + file + ' 進んで戻っても印の数は開いている数と同じ', back);
		await ctx.close();
	});

	for (const file of PAGES) await block('T339(2) ' + file + ': 自動で出るお知らせ・更新履歴も「戻る」で閉じ、ページに残る', async () => {
		const { ctx, page, errors } = await start(file), tag = 'T339(2) ' + file + ' ';
		const st = () => page.evaluate(() => ({ open: uiNoticeOpen, mark: (history.state && history.state.umaLayer) || 0, n: openBackLayers().length, menu: !document.getElementById('tool-dropdown-menu').classList.contains('hidden') }));
		const back = async () => { await page.goBack({ waitUntil: 'commit' }).catch(() => {}); await page.waitForTimeout(550); };
		// ページを開いたときに自動で出る小窓（読み込みの途中で開く）
		await page.goto(base + '/README.md').catch(() => {});
		await page.goto(base + '/' + file + '?notice=force', { waitUntil: 'load' });
		await page.waitForSelector('#ui-notice', { state: 'visible', timeout: 15000 }); await page.waitForTimeout(600);
		const a = await st(), url = page.url();
		assert(a.open && a.mark === 1 && a.n === 1, tag + '自動で開いた小窓も、履歴の印は1つ', a);
		await back();
		const b = page.url() === url ? await st() : null;
		assert(b && !b.open && b.mark === 0, tag + '「戻る」で自動の小窓だけが閉じ、ページに残る', b || page.url());
		await back();
		assert(page.url().endsWith('README.md'), tag + '閉じたあとの「戻る」は1回で前のページへ戻る', page.url());
		// メニューから更新履歴を開く（メニューが閉じて小窓が開く）
		await page.goto(base + '/' + file, { waitUntil: 'load' }); await page.waitForTimeout(600);
		const seen = () => page.evaluate(() => Object.keys(localStorage).filter((k) => /-notice$/.test(k)).sort().join());
		await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); Object.keys(localStorage).filter((k) => /-notice$/.test(k)).forEach((k) => localStorage.removeItem(k)); });
		await page.waitForTimeout(300);
		for (const [name, more, read] of [['更新履歴', null, false], ['「お知らせ」のタブ', '#ui-notice-tab-notice', true]]) {
			await page.click('#tool-dropdown-btn'); await page.waitForTimeout(120); await page.click('#announce-menu-btn'); await page.waitForTimeout(400);
			if (more) { await page.click(more); await page.waitForTimeout(150); }
			const c = await st();
			assert(c.open && !c.menu && c.mark === 1, tag + name + ' メニューから開いても、履歴の印は1つ', c);
			await back();
			const d = await st();
			assert(!d.open && !d.menu && d.mark === 0 && ((await seen()) !== '') === read, tag + name + ' 「戻る」1回で閉じる。既読になるのは「お知らせ」を見たときだけ', { d, seen: await seen() });
		}
		assert(jsErrors(errors).length === 0, tag + 'お知らせと「戻る」でエラー0', jsErrors(errors));
		await ctx.close();
	});
	/* ---------- (3) ---------- */
	for (const file of PAGES) for (const w of [320, 360, 390]) await block('T339(3) ' + file + '（' + w + 'px）: 手順のタブが1段・「セットをクリア」が名前に重ならない', async () => {
		const { ctx, page } = await start(file, w, 740);
		await addFiles(page, 0, 12);
		await page.evaluate((f) => {
			if (f === 'special.html') { setTabCount(document.getElementById('skill-count-badge'), 182, '種'); updateRosterBadge(82); }
			else document.getElementById('genes-all').click();
			selectStepTab(2);
		}, file);
		const m = await page.evaluate(() => [...document.querySelectorAll('.step-tab')].map((t) => {
			const mid = (e) => { const q = e.getBoundingClientRect(); return (q.top + q.bottom) / 2; };
			const l = t.querySelector('.step-tab-label'), b = t.querySelector('.step-tab-badge'), n = t.querySelector('.step-tab-num');
			return { label: l.textContent, cut: l.scrollWidth > l.clientWidth + 1, one: !b || !b.getClientRects().length || Math.abs(mid(b) - mid(l)) < 6, badge: b && b.getClientRects().length ? b.innerText : '', num: Math.round(n.getBoundingClientRect().width), h: Math.round(t.getBoundingClientRect().height) };
		}));
		assert(m.every((t) => t.one), 'T339(3) ' + file + ' ' + w + 'px 数が名前と同じ段にある', m);
		if (w >= 360) assert(m.every((t) => !t.cut), 'T339(3) ' + file + ' ' + w + 'px 名前が切れない', m);
		assert(m.map((t) => t.badge).join() === (file === 'special.html' ? '82,182,12' : '調整 135種,12'), 'T339(3) ' + file + ' ' + w + 'px 出る数', m.map((t) => t.badge));
		const c = await box(page, '.upload-set-clear > button:first-child'), names = await page.evaluate(() => [...document.querySelectorAll('.upload-col > p')].slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().top)));
		assert(c.b <= names[2] + 2, 'T339(3) ' + file + ' ' + w + 'px 「セットをクリア」は名前の上の行', { c, names });
		const set = await box(page, '.upload-set-panel');
		assert(set.r - c.r >= 4 && set.r - c.r <= 24, 'T339(3) ' + file + ' ' + w + 'px 右寄せのまま', { set, c });
		assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'T339(3) ' + file + ' ' + w + 'px 横スクロールが出ない', null);
		await ctx.close();
	});
	for (const file of PAGES) for (const [w, h] of [[568, 320], [740, 360], [844, 390], [932, 430]]) await block('T339(3) ' + file + '（横向き ' + w + '×' + h + '）: ボタン2つと「＋」が横1列', async () => {
		const { ctx, page } = await start(file, w, h);
		await addFiles(page, 0, 1);
		await page.evaluate(() => selectStepTab(2));
		await page.waitForTimeout(150);
		const btns = await page.evaluate(() => [...document.querySelectorAll('.upload-bar-in > .uma-btn')].map((e) => { const q = e.getBoundingClientRect(); return { x: Math.round(q.left), y: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom), cut: e.scrollWidth > e.clientWidth + 1 || q.height > 52 }; }));
		const bar = await box(page, '#upload-bar'), fab = await box(page, '#fab-toggle');
		assert(btns.length === 2 && btns[0].y === btns[1].y && btns[0].r <= btns[1].x, 'T339(3) ' + file + ' ' + w + ' ボタンが横に並ぶ', btns);
		assert(btns.every((b) => !b.cut), 'T339(3) ' + file + ' ' + w + ' ボタンの字が切れない・折れない', btns);
		assert(fab.x >= btns[1].r + 4, 'T339(3) ' + file + ' ' + w + ' 「＋」がボタンに重ならない', { fab, btns });
		assert(fab.y >= bar.y - 2 && fab.b <= bar.b + 2, 'T339(3) ' + file + ' ' + w + ' 「＋」が下の欄の中にある', { fab, bar });
		assert(bar.h <= 80, 'T339(3) ' + file + ' ' + w + ' 下の欄は1段の高さ', bar);
		await ctx.close();
	});

	/* ---------- (4) ---------- */
	await block('T339(4) special.html: ②のスキルか画像を変えると、照合結果の上に1行出る', async () => {
		const { ctx, page } = await start('special.html');
		await addFiles(page, 0, 2);
		const note = () => page.evaluate(() => { const e = document.getElementById('result-stale-note'); return e && !e.hidden ? e.textContent : ''; });
		await page.evaluate(() => { renderResults(); setOcrBasis(capturePersonImages().files, ocrSkillsKey()); });
		assert(await note() === '', 'T339(4) OCR のすぐあとは出ない', await note());
		const ids = await page.evaluate((id) => UmaSkillDeckCore.getUserData().templates.find((t) => t.templateId === id).skillIds.slice(), TEMPLATE_ID);
		const set = (list) => page.evaluate(({ id, list }) => { UmaSkillDeckCore.getUserData().templates.find((t) => t.templateId === id).skillIds = list; deckTemplateManager.openEditor(id); }, { id: TEMPLATE_ID, list });
		await set(ids.slice(1));
		assert(await note() === '②のスキルを変えました。もう一度OCRをすると反映されます。', 'T339(4) ②のスキルを外すと出る', await note());
		await set(ids.slice().reverse());
		assert(await note() === '', 'T339(4) 元に戻す（並べ替えだけ）と消える', await note());
		await page.evaluate(() => { persons[0].files.pop(); updateProcessBtn(); });
		assert(await note() === '画像を変えました。もう一度OCRをすると反映されます。', 'T339(4) 画像を外すと出る', await note());
		await page.evaluate(() => setOcrBasis(capturePersonImages().files, ocrSkillsKey()));
		assert(await note() === '', 'T339(4) OCR をやり直すと消える', await note());
		await page.evaluate(() => { persons[0].files.pop(); updateProcessBtn(); setSectionReady('result', true); openDrawer('result'); });
		await page.waitForTimeout(450);
		const n = await box(page, '#result-stale-note'), wrap = await box(page, '#result-wrap');
		assert(n && n.y === wrap.y && n.w > 250, 'T339(4) 照合結果のいちばん上に出る', { n, wrap });
		await ctx.close();
	});
	await block('T339(4) exam.html: ①のスキルか画像を変えると、照合結果の上に1行出る', async () => {
		const { ctx, page } = await start('exam.html');
		await addFiles(page, 0, 2);
		const note = () => page.evaluate(() => { const e = document.getElementById('result-stale-note'); return e && !e.hidden ? e.textContent : ''; });
		await page.evaluate(() => setOcrBasis(captureRun().files, ocrSkillsKey()));
		assert(await note() === '', 'T339(4) exam OCR のすぐあとは出ない', await note());
		await page.evaluate(() => document.getElementById('genes-all').click());
		assert(await note() === '①のスキルを変えました。もう一度OCRをすると反映されます。', 'T339(4) exam ①を変えると出る', await note());
		await page.evaluate(() => document.getElementById('genes-all').click());
		assert(await note() === '', 'T339(4) exam 元に戻すと消える', await note());
		await page.evaluate(() => { persons[0].files.pop(); updateProcessBtn(); });
		assert(await note() === '画像を変えました。もう一度OCRをすると反映されます。', 'T339(4) exam 画像を外すと出る', await note());
		await ctx.close();
	});

	/* ---------- (5) ---------- */
	for (const file of PAGES) await block('T339(5) ' + file + ': 保存するときの名前・「画像を更新」の失敗・動画の失敗の文・ツール切り替え', async () => {
		const { ctx, page } = await start(file);
		await page.evaluate((f) => { if (f === 'exam.html') selectResultTab('stitch'); openDrawer(f === 'exam.html' ? 'result' : 'stitch'); }, file);
		const name = () => page.locator('#stitch-save-name').isVisible();
		await seedStitch(page, 0, 1);
		assert(!(await name()), 'T339(5) ' + file + ' 結合に失敗しただけなら、保存するときの名前は出ない', null);
		await seedStitch(page, 1, 1);
		assert(await name(), 'T339(5) ' + file + ' 1枚でもできていれば出る', null);
		// 「画像を更新」: 結合を作り物に替える
		const refresh = (ok, bad, boom) => page.evaluate(async ({ ok, bad, boom }) => {
			const keep = [runImageStitching, stitchRefreshState];
			window.stitchRefreshState = () => 'ready';
			if (typeof lastStitchShown !== 'undefined') lastStitchShown = { withMarks: false, images: capturePersonImages(), parts: {}, snap: null };
			window.runImageStitching = async () => {
				if (boom) throw new Error('作り物の失敗');
				const at = document.getElementById('stitch-result-content'); at.innerHTML = '';
				for (let i = 0; i < ok; i++) { const c = document.createElement('canvas'); c.width = c.height = 20; appendStitchResultBlock(at, PERSON_SETS[0], c, {}); }
				for (let i = 0; i < bad; i++) appendStitchErrorBlock(at, PERSON_SETS[1], 'x');
				return typeof lastStitchShown !== 'undefined' ? { anyOutput: true, anySuccess: ok > 0, anyFailure: bad > 0 } : true;
			};
			try { await refreshStitchedImages(); } catch (e) { /* 直す前は外へ出る */ } finally { window.runImageStitching = keep[0]; window.stitchRefreshState = keep[1]; }
		}, { ok, bad, boom });
		for (const [ok, bad, boom, text, icon] of [[1, 0, 0, '結合画像を更新しました', 'ok'], [0, 1, 0, '画像を結合できませんでした', 'warn'], [1, 1, 0, '一部のセットは結合できませんでした', 'warn'], [0, 0, 1, '画像を結合できませんでした', 'warn']]) {
			await page.evaluate(() => { document.getElementById('toast-message').textContent = ''; });
			await refresh(ok, bad, boom);
			const t = await toast(page);
			assert(t.text === text && t.icon === icon, 'T339(5) ' + file + ' 更新の結果（成功 ' + ok + '・失敗 ' + bad + (boom ? '・途中で止まる' : '') + '）は「' + text + '」', t);
		}
		// 動画の失敗の文
		await page.evaluate(() => { closeDrawer(); selectStepTab(2); setUploadMode('video'); });
		const err = () => page.evaluate(() => { const old = document.getElementById('video-error'); if (old) old.remove(); showVideoError({ code: 'x' }); return document.getElementById('video-error').innerText; });
		assert(!(await err()).includes('そのまま'), 'T339(5) ' + file + ' 画像が無いときは「入っていた画像はそのままです。」を出さない', await err());
		await addFiles(page, 0, 1);
		assert((await err()).includes('入っていた画像はそのままです。'), 'T339(5) ' + file + ' 画像が入っていれば出す', await err());
		const tool = await page.evaluate(() => { const b = document.getElementById('tool-dropdown-btn'); return [b.title, b.getAttribute('aria-label')].join(); });
		assert(tool === 'ツール切り替え,ツール切り替え', 'T339(5) ' + file + ' ツール切り替えの名前がそろう', tool);
		await ctx.close();
	});
	await block('T339(5) exam.html: 失敗・注意の知らせには注意の印、できたときは今までの印', async () => {
		const { ctx, page } = await start('exam.html');
		await page.evaluate(() => showToast('照合が完了しました'));
		assert((await toast(page)).icon === 'ok', 'T339(5) exam 成功の印', await toast(page));
		await page.evaluate(() => toggleTableSet(0)); await page.evaluate(() => toggleTableSet(1));
		const t = await toast(page);
		assert(t.text === '少なくとも一方のセットは表示してください' && t.icon === 'warn', 'T339(5) exam 注意の印', t);
		await page.evaluate(() => showToast('照合が完了しました'));
		assert((await toast(page)).icon === 'ok', 'T339(5) exam 注意のあとの成功は、成功の印に戻る', await toast(page));
		await ctx.close();
	});
	for (const w of [360, 1280]) await block('T339(5) exam.html（' + w + 'px）: 結合画像ができたら、結合画像のほうを開く', async () => {
		const { ctx, page } = await start('exam.html', w, 800);
		await addFiles(page, 0, 1);
		const run = (ok) => page.evaluate(async (ok) => {
			const keep = [processImages, runImageStitching];
			window.processImages = async () => { setSectionReady('result', true); return true; };
			window.runImageStitching = async () => {
				const at = document.getElementById('stitch-result-content'); at.innerHTML = '';
				if (ok) { const c = document.createElement('canvas'); c.width = c.height = 20; appendStitchResultBlock(at, PERSON_SETS[0], c, {}); } else appendStitchErrorBlock(at, PERSON_SETS[0], 'x');
				setSectionReady('stitch', true); return true;
			};
			try { await processImagesAndStitch(); } finally { window.processImages = keep[0]; window.runImageStitching = keep[1]; }
			const tab = resultTab; closeDrawer(); return tab;
		}, ok);
		assert(await run(true) === 'stitch', 'T339(5) exam ' + w + 'px 結合画像ができたら結合画像', null);
		assert(await run(false) === 'result', 'T339(5) exam ' + w + 'px できなかったら照合結果', null);
		await ctx.close();
	});
	await block('T339(5) special.html: 誤認識の読み替え辞書は③の「!」の中', async () => {
		const { ctx, page } = await start('special.html');
		const where = await page.evaluate(() => ({ adv: !!document.querySelector('#adv-opts-panel #ocr-dict-box'), guide: !!document.querySelector('#skillset-guide-box #ocr-dict-box'), n: document.querySelectorAll('#ocr-dict').length }));
		assert(where.adv && !where.guide && where.n === 1, 'T339(5) 辞書の場所', where);
		await page.evaluate(() => selectStepTab(2));
		assert(!(await page.locator('#ocr-dict-box').isVisible()), 'T339(5) 「!」を押す前は出ない', null);
		await page.click('#adv-opts-btn');
		await page.click('#ocr-dict-box summary');
		await page.fill('#ocr-dict', '急隆下 = 急降下');
		await page.reload({ waitUntil: 'load' });
		await page.waitForFunction(() => document.getElementById('ocr-dict') && document.getElementById('ocr-dict').value !== '');
		assert(await page.evaluate(() => document.getElementById('ocr-dict').value) === '急隆下 = 急降下', 'T339(5) 書いた中身は今までどおり保存される', null);
		assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'T339(5) 横スクロールが出ない', null);
		await ctx.close();
	});
	for (const w of [320, 330, 340, 360, 375, 390]) await block('T339(5) special.html（' + w + 'px）: レースの欄が「レース／本育成編成なし」を最後まで出す', async () => {
		const { ctx, page } = await start('special.html', w);
		const r = await page.evaluate(async () => {
			const b = document.querySelector('.usd-setbar-race');
			b.click(); await new Promise((r) => setTimeout(r, 200));
			const no = [...document.querySelectorAll('.uma-popover button, .uma-popover label, .uma-popover [role=option]')].find((e) => /本育成編成なし/.test(e.textContent) && e.getClientRects().length);
			if (!no) return { miss: true };
			no.click(); await new Promise((r) => setTimeout(r, 300));
			const t = document.querySelector('.usd-setbar-race-text');
			const g = document.createRange(); g.selectNodeContents(t);   // 1px に満たない不足でも「…」になるので、丸めない幅で見る
			return { text: t.textContent, cut: +(g.getBoundingClientRect().width - t.getBoundingClientRect().width).toFixed(2), size: getComputedStyle(t).fontSize, over: document.documentElement.scrollWidth - innerWidth };
		});
		assert(/本育成編成なし$/.test(r.text) && r.cut <= 0.01 && r.over <= 0, 'T339(5) ' + w + 'px 字が切れず、はみ出さない', r);
		await ctx.close();
	});

	/* ---------- (6) ---------- */
	const undoBtn = (page) => page.evaluate(() => { const b = document.getElementById('deck-undo-btn'); return b && b.getClientRects().length ? b.innerText.replace(/\s+/g, ' ').trim() : ''; });
	const names = (page, idx) => page.evaluate((i) => persons[i].files.map((f) => f.name).join(), idx);
	for (const file of PAGES) await block('T339(6) ' + file + ': 「セットをクリア」のあと、左下の「元に戻す」で画像が戻る', async () => {
		const { ctx, page, errors } = await start(file);
		await page.evaluate(() => selectStepTab(2));
		const clear = () => page.click('.upload-set-panel:not([hidden]) .upload-set-clear > button:first-child');
		await clear();
		assert(await undoBtn(page) === '', 'T339(6) ' + file + ' 空のセットを消しても「元に戻す」は出ない', await undoBtn(page));
		await addFiles(page, 0, 2); await addFiles(page, 1, 1); await addFiles(page, 3, 1);
		const was = await names(page, 0);
		await clear();
		assert(await files(page) === '0,0,0,1,0,0', 'T339(6) ' + file + ' 確認を出さずにすぐ消え、もう片方のセットは残る', await files(page));
		assert(await undoBtn(page) === '元に戻す 1', 'T339(6) ' + file + ' 左下に「元に戻す」が出る', await undoBtn(page));
		const b = await box(page, '#deck-undo-btn'), bar = await box(page, '#upload-bar');
		assert(b.x < 40 && b.b <= bar.y, 'T339(6) ' + file + ' 左下・下の欄に重ならない', { b, bar });
		await page.evaluate((f) => { setSectionReady('result', true); openDrawer('result'); }, file);
		assert(await undoBtn(page) === '', 'T339(6) ' + file + ' 引き出しを開いている間は隠れる', null);
		await page.evaluate(() => closeDrawer()); await page.waitForTimeout(400);
		await page.click('#deck-undo-btn');
		assert(await files(page) === '2,1,0,1,0,0' && await names(page, 0) === was, 'T339(6) ' + file + ' 押すと、画像が並びも同じで戻る', await files(page));
		assert(await page.locator('.person-image-list[data-person="0"] img').count() === 2, 'T339(6) ' + file + ' サムネイルも戻る', null);
		assert(await undoBtn(page) === '' && (await toast(page)).text === '消した画像を戻しました', 'T339(6) ' + file + ' ボタンが消え、戻したと知らせる', await toast(page));
		// クリアのあとに足した画像は消えない
		await clear(); await addFiles(page, 0, 1, 'new'); await page.click('#deck-undo-btn');
		assert(await names(page, 0) === was + ',new0-0.png', 'T339(6) ' + file + ' あとから足した画像は、戻した画像の後ろに残る', await names(page, 0));
		// 2回消して2回戻す
		await clear(); await addFiles(page, 0, 1, 'x'); await clear();
		assert(await undoBtn(page) === '元に戻す 2', 'T339(6) ' + file + ' 2回ぶん積まれる', await undoBtn(page));
		await page.click('#deck-undo-btn');
		assert(await names(page, 0) === 'x0-0.png', 'T339(6) ' + file + ' 新しいほうから戻る', await names(page, 0));
		await page.click('#deck-undo-btn');
		assert(await names(page, 0) === was + ',new0-0.png,x0-0.png', 'T339(6) ' + file + ' もう1回で、その前の画像も戻る', await names(page, 0));
		assert(jsErrors(errors).length === 0, 'T339(6) ' + file + ' エラー0', jsErrors(errors));
		await ctx.close();
	});
	for (const file of PAGES) await block('T339(6) ' + file + ': 動画から入れた画像と、その場に出ている結合画像も戻る', async () => {
		const { ctx, page } = await start(file);
		await page.evaluate(() => { selectStepTab(2); setUploadMode('video'); });
		await addFiles(page, 0, 1); await addFiles(page, 1, 1); await addFiles(page, 2, 1);
		await page.evaluate(async () => {
			for (let i = 0; i < 3; i++) persons[i].video = { mock: i };
			const c = document.createElement('canvas'); c.width = 200; c.height = 100; c.getContext('2d').fillRect(0, 0, 200, 100);
			stitchInProgress = true;   // 結合の最中は、作ったばかりの画像を手放さない（製品と同じ）
			await stitchPngReady(c); showVideoResult(0, c); stitchInProgress = false;
		});
		const look = () => page.evaluate(async () => { const p = videoSetPanel(0), i = p.querySelector('.video-result img'); let ok = false; if (i) { try { const m = new Image(); m.src = i.src; await m.decode(); ok = m.naturalWidth > 0; } catch (e) { /* 手放された */ } } return { shown: videoShown[0], has: p.classList.contains('video-has-result'), img: ok, video: persons.slice(0, 3).map((q) => !!q.video).join() }; });
		const a = JSON.stringify(await look());
		assert(JSON.parse(a).img, 'T339(6) 動画 ' + file + ' 前提: ③に結合画像が出ている', a);
		await page.evaluate(() => clearPersonSet(0));
		const mid = await look();
		assert(!mid.has && !mid.img, 'T339(6) 動画 ' + file + ' クリアで結合画像も消える', mid);
		await page.click('#deck-undo-btn');
		assert(JSON.stringify(await look()) === a && (await files(page)).startsWith('1,1,1'), 'T339(6) 動画 ' + file + ' 画像・結合画像・動画の印が戻る', await look());
		await ctx.close();
	});

	/* ---------- (7) ---------- */
	const two = async (ud) => {
		const a = await start('special.html', 1280, 900, ud);
		const p2 = await a.ctx.newPage();
		p2.setDefaultTimeout(5000);
		p2.on('pageerror', (e) => a.errors.push(String(e)));
		await p2.goto(base + '/special.html', { waitUntil: 'load' });
		await p2.waitForFunction(() => typeof deckRosterPanel !== 'undefined' && deckRosterPanel && document.documentElement.classList.contains('uma-tw-ready'));
		await p2.evaluate((id) => { if (uiNoticeOpen) closeUiNotice(); if (id) deckTemplateManager.openEditor(id); }, ud === EMPTY ? null : TEMPLATE_ID);
		await p2.waitForTimeout(200);
		return Object.assign(a, { p2 });
	};
	// 相手の変更がまだ届いていない状態（裏に回っているタブと同じ）にする／戻す
	const hide = (page, on) => page.evaluate((v) => { if (v) Object.defineProperty(document, 'hidden', { value: true, configurable: true }); else { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); } }, on);
	const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('umaSkillDeck:userData')));
	const drop = (page, k) => page.evaluate((k) => { const id = deckScope.skillIds[k]; deckTemplateManager.removeSkillsFromSelection([id]); return id; }, k);
	const pickUma = async (page, nth) => {
		await page.evaluate(() => selectStepTab(0));
		await page.click('#deck-roster-panel [data-usd-act="pick-uma"]');
		const b = page.locator('[data-usd-el="modal"] [data-usd-act="take"]').nth(nth);
		const id = await b.getAttribute('data-entry-id'); await b.click(); await page.waitForTimeout(200);
		return id;
	};
	const pickCard = async (page, slot, nth) => {
		await page.click('#deck-roster-panel [data-usd-act="pick-card"][data-index="' + slot + '"]');
		const b = page.locator('[data-usd-el="modal"] [data-usd-act="take"]').nth(nth);
		const id = await b.getAttribute('data-entry-id'); await b.click(); await page.waitForTimeout(200);
		return id;
	};
	const count2 = (page) => page.evaluate(() => deckScope ? deckScope.skillIds.length : 0);
	await block('T339(7) 2つのタブ: 片方の変更が、もう片方の画面にも出る', async () => {
		const { ctx, page, p2, errors } = await two();
		const n = await count2(page);
		await addFiles(p2, 0, 1); await p2.evaluate(() => clearPersonSet(0));   // 画像の「元に戻す」は、取り込みで消えない
		await drop(page, 0); await p2.waitForTimeout(250);
		assert(await count2(p2) === n - 1, 'T339(7) ②のスキルを外すと、もう片方でも外れる', { n, got: await count2(p2) });
		assert(await undoBtn(p2) === '元に戻す 1' && await undoBtn(page) === '元に戻す 1', 'T339(7) 画像の「元に戻す」は残る', await undoBtn(p2));
		await page.click('#deck-undo-btn'); await p2.waitForTimeout(250);
		assert(await count2(p2) === n, 'T339(7) 元に戻すと、もう片方でも戻る', await count2(p2));
		const uma = await pickUma(page, 1); await p2.waitForTimeout(250);
		const u2 = await p2.evaluate(() => deckRosterPanel.getRoster().umaId);
		assert(u2 === uma, 'T339(7) ①の育成ウマ娘も、もう片方に出る', { uma, u2 });
		// 片方で別のセットを開いても、もう片方の開いているセットは変わらない
		await page.evaluate(() => deckTemplateManager.openEditor('tpl_demo02')); await p2.waitForTimeout(200);
		assert(await p2.evaluate(() => deckScope.id) === TEMPLATE_ID, 'T339(7) 開いているセットはタブごとのまま', null);
		assert(jsErrors(errors).length === 0, 'T339(7) エラー0', jsErrors(errors));
		await ctx.close();
	});
	await block('T339(7) 2つのタブ: 同時に変えても、どちらの内容も消えない', async () => {
		const { ctx, page, p2, errors } = await two();
		await hide(page, true); await hide(p2, true);
		const n = await count2(page);
		// ②: 別々のスキルを外す。①: 別々のところを変える（同じセット・①は空だった）。もう1つのセットの名前
		const x = await drop(page, 0), y = await drop(p2, 1);
		const uma = await pickUma(page, 0);
		await p2.evaluate(() => selectStepTab(0));
		const card = await pickCard(p2, 0, 3);
		await page.evaluate(() => { UmaSkillDeckCore.getUserData().templates[1].name = '名前A'; UmaSkillDeckCore.saveUserData(); });
		let d = await stored(page), t = d.templates.find((q) => q.templateId === TEMPLATE_ID), r = d.rosters.filter((q) => q.rosterId === t.baseRosterId);
		assert(t.skillIds.length === n - 2 && !t.skillIds.includes(x) && !t.skillIds.includes(y), 'T339(7) 同時 ②の変更が両方残る', { n, got: t.skillIds.length });
		assert(r.length === 1 && r[0].umaId === uma && r[0].cardIds.includes(card), 'T339(7) 同時 ①の育成ウマ娘とサポカが両方残る', { r: r.map((q) => [q.umaId, q.cardIds]), uma, card });
		assert(d.rosters.length === 1 && d.templates.length === 2 && d.templates[1].name === '名前A', 'T339(7) 同時 編成が重なって増えない・ほかのセットの変更も残る', d.rosters.length);
		await hide(page, false); await hide(p2, false); await page.waitForTimeout(250);
		const view = (p) => p.evaluate(() => { const r = deckRosterPanel.getRoster(); return JSON.stringify([deckScope.skillIds.slice().sort(), r.umaId, r.cardIds]); });
		assert(await view(page) === await view(p2), 'T339(7) 同時 2つの画面が同じ中身になる', [await view(page), await view(p2)]);
		// 続けて片方だけ変えても、もう片方の変更は消えない
		await page.evaluate(() => selectStepTab(0));
		const c2 = await pickCard(page, 1, 8); await p2.waitForTimeout(250);
		d = await stored(p2); r = d.rosters[0];
		assert(r.umaId === uma && r.cardIds.includes(card) && r.cardIds.includes(c2), 'T339(7) 続けて変えても全部残る', r.cardIds);
		// 片方で消したセットを、もう片方で直していたら残る。直していなければ消える
		await hide(p2, true);
		await page.evaluate(() => { const u = UmaSkillDeckCore.getUserData(); u.templates.splice(0, 2); u.rosters.length = 0; UmaSkillDeckCore.saveUserData(); });
		await p2.evaluate(() => selectStepTab(0)); await pickCard(p2, 2, 14);
		d = await stored(p2);
		assert(d.templates.map((q) => q.templateId).join() === TEMPLATE_ID && d.rosters.length === 1 && d.rosters[0].cardIds.filter(Boolean).length === 3, 'T339(7) 消したセットは、直していたほうだけ残る', d.templates.map((q) => q.templateId));
		assert(jsErrors(errors).length === 0, 'T339(7) 同時 エラー0', jsErrors(errors));
		await ctx.close();
	});
	await block('T339(7) 2つのタブ: まだ保存していない新しいセット（下書き）でも、どちらの内容も消えない', async () => {
		const { ctx, page, p2 } = await two(EMPTY);
		await hide(page, true); await hide(p2, true);
		const uma = await pickUma(page, 0);
		await p2.evaluate(() => selectStepTab(0));
		const card = await pickCard(p2, 0, 3);
		const d = await p2.evaluate(() => JSON.parse(localStorage.getItem('umaSkillDeck:draftRoster:special')));
		assert(d.umaId === uma && d.cardIds.includes(card), 'T339(7) 下書き ①の両方が残る', { d: [d.umaId, d.cardIds], uma, card });
		await hide(page, false); await hide(p2, false); await page.waitForTimeout(250);
		const v = await page.evaluate(() => deckRosterPanel.getRoster().cardIds.filter(Boolean).join());
		assert(v === card, 'T339(7) 下書き もう片方の画面にも出る', v);
		await ctx.close();
	});
	await block('T339(7) 前からの保存データは、そのまま読め、開くだけでは変わらない', async () => {
		const { ctx, page } = await start('special.html', 1280, 900);
		const migrated = await page.evaluate(() => localStorage.getItem('umaSkillDeck:userData'));
		const p2 = await ctx.newPage(); await p2.goto(base + '/special.html', { waitUntil: 'load' });
		await p2.waitForFunction(() => typeof deckRosterPanel !== 'undefined' && deckRosterPanel);
		await p2.evaluate(() => { window.dispatchEvent(new Event('focus')); }); await p2.waitForTimeout(300);
		assert(await p2.evaluate(() => localStorage.getItem('umaSkillDeck:userData')) === migrated, 'T339(7) もう1つのタブで開いても、保存データは1文字も変わらない', null);
		// 保存が消された・壊れたときに、こちらの中身まで空にしない
		await p2.evaluate(() => localStorage.removeItem('umaSkillDeck:userData')); await page.waitForTimeout(200);
		assert(await page.evaluate(() => UmaSkillDeckCore.getUserData().templates.length) === 2, 'T339(7) 保存が消されても、開いている画面の中身は空にしない', null);
		await ctx.close();
	});

	/* ---------- (8) ---------- */
	await block('T339(8) Deck: 置き換えの「元に戻す」・足すときの重なり・保存日時の形', async () => {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
		const page = await ctx.newPage(); const errors = [];
		page.setDefaultTimeout(5000); page.on('pageerror', (e) => errors.push(String(e)));
		await page.goto(base + '/deck-alpha.html', { waitUntil: 'load' });
		const ready = () => page.waitForFunction(() => window.__deckAlpha);
		await ready(); await page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
		await page.evaluate(async () => { await window.DeckAlpha.store.replaceAll(window.__deckAlphaMock.makeMock(12, 11)); });
		await page.reload(); await ready(); await page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
		const open = async (doc) => {
			await page.evaluate(() => window.__deckAlpha.openData());
			await page.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) });
			await page.waitForSelector('#sheetIn [data-rep]');
		};
		const all = () => page.evaluate(async () => { const d = window.DeckAlpha.assemble(await window.DeckAlpha.store.load()); return { n: d.parents.length, ids: new Set(d.parents.map((p) => p.id)).size, body: JSON.stringify(d), show: window.__deckAlpha.S.doc.parents.length, bad: d.parents.flatMap((p) => (p.gp || []).filter((g) => g.link && !d.parents.some((q) => q.id === g.link))).length }; });
		const msg = () => page.evaluate(() => { const t = document.getElementById('toast'); return t.hidden ? '' : [...t.childNodes].map((e) => e.textContent).join(' '); });
		const before = await all();
		const mine = await page.evaluate(() => window.DeckAlpha.buildExport(window.__deckAlpha.S.doc));
		const other = await page.evaluate(() => Object.assign(window.DeckAlpha.buildExport(window.__deckAlphaMock.makeMock(20, 77)), { savedAt: '2026-12-25T20:42:38+09:00' }));
		// 62
		await open(other);
		const at = await page.evaluate(() => [...document.querySelectorAll('#sheetIn dl dt')].find((e) => e.textContent === '保存日時').nextElementSibling.textContent);
		assert(at === '2026/12/25 20:42', 'T339(8) 保存日時の形', at);
		// 29 置き換える → 元に戻す
		await page.evaluate(() => { const S = window.__deckAlpha.S; S.A = S.doc.parents[2].id; });
		await page.click('#sheetIn [data-rep]'); await page.waitForFunction(() => window.__deckAlpha.S.doc.parents.length === 20);
		await page.waitForTimeout(200);
		assert(await msg() === '置き換えました（親20人） 元に戻す', 'T339(8) 置き換えの知らせに「元に戻す」が付く', await msg());
		const tb = await box(page, '#toast'), ub = await box(page, '#toast button');
		const words = await page.evaluate(() => { const r = document.createRange(); r.selectNode(document.getElementById('toast').firstChild); const b = r.getBoundingClientRect(); return { r: b.right, b: b.bottom, h: b.height }; });
		assert(tb && tb.x >= 0 && tb.r <= 390 && ub && ub.h >= 32 && (ub.x >= words.r || ub.y >= words.b) && words.h < 24, 'T339(8) 知らせが画面に収まり、ボタンは押せる大きさで、字に重ならない', { tb, ub, words });
		await page.waitForTimeout(2600);
		assert(await msg() !== '', 'T339(8) 「元に戻す」がある知らせは、すぐには消えない', null);
		await page.click('#toast button'); await page.waitForFunction(() => window.__deckAlpha.S.doc.parents.length === 12); await page.waitForTimeout(150);
		const back = await all();
		assert(back.body === before.body && back.show === 12, 'T339(8) 押すと、置き換える前のデータに戻る', { n: back.n });
		assert(await msg() === '元に戻しました' && await page.evaluate(() => window.__deckAlpha.S.A === window.__deckAlpha.S.doc.parents[2].id), 'T339(8) 選んでいた親も戻る', await msg());
		// 置き換えたあとに直したら、その直しを消してまで戻さない
		await open(other); await page.click('#sheetIn [data-rep]'); await page.waitForSelector('#toast button');
		await page.evaluate(async () => { await window.DeckAlpha.store.deleteParent(window.__deckAlpha.S.doc.parents[0].id); });
		await page.click('#toast button'); await page.waitForTimeout(250);
		assert((await all()).n === 19 && await msg() === '元に戻せませんでした', 'T339(8) あとから変えた内容は消さない', await msg());
		// 足す: 同じデータなら0人
		await open(mine); await page.click('#sheetIn [data-rep]'); await page.waitForTimeout(400);
		await open(mine); await page.click('#sheetIn [data-add]'); await page.waitForTimeout(400);
		let z = await all();
		assert(z.n === 12 && await msg() === '足しました（親0人）', 'T339(8) 同じバックアップを足しても増えない', { n: z.n, msg: await msg() });
		// 半分だけ重なる（id は同じでも中身が違う親は足す）
		const mix = { ...mine, parents: mine.parents.slice(0, 5).concat(other.parents.map((p) => ({ ...p, gp: (p.gp || []).map((g) => ({ ...g })) }))).map((p, i) => p) };
		mix.parents = mix.parents.map((p, i) => (i < 5 ? p : { ...p, id: 'p' + (100 + i), gp: (p.gp || []).map((g) => (g.link ? { ...g, link: 'p' + (105 + other.parents.findIndex((q) => q.id === g.link)) } : g)) })); mix.next = 200;
		await open(mix); await page.click('#sheetIn [data-add]'); await page.waitForTimeout(400);
		z = await all();
		assert(z.n === 32 && z.ids === 32 && z.bad === 0 && await msg() === '足しました（親20人）', 'T339(8) いない親だけを足し、足した人数を知らせる', { n: z.n, ids: z.ids, bad: z.bad, msg: await msg() });
		// 番号が重なる別の親（直す前は、新しい番号がバックアップの番号とぶつかって消えることがあった）
		await open(mine); await page.click('#sheetIn [data-rep]'); await page.waitForTimeout(400);
		await open(other); await page.click('#sheetIn [data-add]'); await page.waitForTimeout(400);
		z = await all();
		assert(z.n === 32 && z.ids === 32 && z.show === 32 && z.bad === 0, 'T339(8) 番号が重なる別の親も、1人も欠けずに足される', { n: z.n, ids: z.ids, show: z.show, bad: z.bad });
		assert(errors.length === 0, 'T339(8) エラー0', errors);
		await ctx.close();
	});

	await block('T339(8) Deck: 「今のデータに足す」で同じ親がいたら、バックアップの側のセットの所属を今の親に足す', async () => {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
		const page = await ctx.newPage(); const errors = [];
		page.setDefaultTimeout(5000); page.on('pageerror', (e) => errors.push(String(e)));
		const ready = () => page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc);
		await page.goto(base + '/deck-alpha.html'); await ready(); await page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
		// 今の Deck: 1人目は A だけ・2人目はどこにも入っていない・3人目は A。バックアップ: 1人目は B だけ・2人目は B・3人目は A（同じ）
		const backup = await page.evaluate(async () => {
			const K = window.DeckAlpha, race = K.activeRaces(), A = K.newRaceSet(race[0]), B = K.newRaceSet(race[1]);
			const d = window.__deckAlphaMock.makeMock(6, 11); d.sets = [A]; d.parents.forEach((p) => { p.sets = []; });
			const b = JSON.parse(JSON.stringify(d)); b.sets = [JSON.parse(JSON.stringify(A)), B];
			d.parents[0].sets = [A.id]; d.parents[2].sets = [A.id]; b.parents[0].sets = [B.id]; b.parents[1].sets = [B.id]; b.parents[2].sets = [A.id];
			await K.store.replaceAll(d); window.__ids = { A: A.id, B: B.id };
			return { doc: K.buildExport(b), A: A.id, B: B.id, first: d.parents.map((p) => p.id) };
		});
		await page.reload(); await ready();
		const open = async () => {
			await page.evaluate(() => window.__deckAlpha.openData());
			await page.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup.doc)) });
			await page.waitForSelector('#sheetIn [data-rep]');
		};
		const sets = () => page.evaluate(async (ids) => { const d = window.DeckAlpha.assemble(await window.DeckAlpha.store.load()), S = window.__deckAlpha.S.doc; const of = (x) => ids.slice(0, 4).map((id) => (x.parents.find((p) => p.id === id).sets || []).join('+')).join(' / '); return { n: d.parents.length, saved: of(d), shown: of(S) }; }, backup.first);
		const msg = () => page.evaluate(() => { const t = document.getElementById('toast'); return t.hidden ? '' : [...t.childNodes].map((e) => e.textContent).join(' '); });
		const want = [backup.A + '+' + backup.B, backup.B, backup.A, ''].join(' / ');
		await open(); await page.click('#sheetIn [data-add]'); await page.waitForTimeout(400);
		const a = await sets();
		assert(a.n === 6 && a.shown === want && a.saved === want, 'T339(8) 今の所属は残り、バックアップの側だけの所属が足される（保存も）', { a, want });
		assert(await msg() === '足しました（親0人）', 'T339(8) 知らせの文は変わらない', await msg());
		await open(); await page.click('#sheetIn [data-add]'); await page.waitForTimeout(400);
		const b = await sets();
		assert(b.n === 6 && b.saved === want, 'T339(8) もう一度足しても、所属は重ならない', b);
		// 置き換えたあとの「元に戻す」で、所属も戻る
		await open(); await page.click('#sheetIn [data-rep]'); await page.waitForSelector('#toast button');
		const c = await sets();
		await page.click('#toast button'); await page.waitForFunction(() => document.getElementById('toast').textContent === '元に戻しました');
		const d = await sets();
		assert(c.saved === [backup.B, backup.B, backup.A, ''].join(' / ') && d.saved === want && d.shown === want, 'T339(8) 置き換えの「元に戻す」で、セットの所属も元に戻る', { c, d });
		assert(errors.length === 0, 'T339(8) 所属 エラー0', errors);
		await ctx.close();
	});

	await block('T339(9) 結果の画面の名前（右下・題・タブ）と、結果や選んだスキルが無いときの文', async () => {
		const texts = (page, sels) => page.evaluate((sels) => sels.map((q) => { const e = document.querySelector(q); return e ? e.textContent.trim() : null; }), sels);
		const FAB = ['#fab-item-stitch > span', '#fab-item-result > span'], TTL = (id) => '#' + id + ' .uma-drawer-header p';
		const sp = await start('special.html', 360, 740, EMPTY);
		const a = await texts(sp.page, [...FAB, TTL('result-drawer'), TTL('stitch-drawer'), '#result-empty p + p', '#stitch-empty p + p']);
		assert(a.join('|') === '結合画像|照合結果|照合結果|結合画像|②でスキル、③で画像を選んでOCRすると、結果が出ます。|1人につき2枚以上の画像を選んで結合すると、ここに出ます。', 'T339(9) UmaStar の名前と案内', a);
		const list = await sp.page.evaluate(() => { selectStepTab(1); return [...document.querySelectorAll('[data-usd-el="selected-list"]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()); });
		assert(list.join() === '虫めがねからスキルを追加', 'T339(9) ②が空のときの文', list);
		assert(jsErrors(sp.errors).length === 0, 'T339(9) UmaStar エラー0', sp.errors);
		await sp.ctx.close();
		const ex = await start('exam.html');
		const b = await texts(ex.page, [...FAB, TTL('result-drawer'), '#result-tab-stitch-label', '#hl-note']);
		assert(b.slice(0, 4).join('|') === '結合画像|照合結果|結果|結合画像' && /1カウントします。$/.test(b[4]), 'T339(9) UmaExam の名前と注記', b);
		assert(await ex.page.evaluate(() => !document.querySelector('.rc-scroll-note') && document.getElementById('result-drawer').getAttribute('aria-label') === '結果'), 'T339(9) 横スクロールの注意書きが無い・読み上げの名前も「結果」', null);
		assert(jsErrors(ex.errors).length === 0, 'T339(9) UmaExam エラー0', ex.errors);
		await ex.ctx.close();
	});

	await block('T339(9) Deck 「親Bのおすすめ」の候補がいないとき: 文が「閉じる」と同じ行に出て、小窓の高さは増えない', async () => {
		for (const [w, h] of [[320, 568], [360, 740], [1280, 850]]) {
			const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
			const ready = () => page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc);
			await page.goto(base + '/deck-alpha.html'); await ready();
			await page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
			await page.evaluate(async () => { const d = window.__deckAlphaMock.makeMock(12, 11); d.parents = d.parents.filter((p) => !(p.gp || []).some((g) => g.link)).slice(0, 1); await window.DeckAlpha.store.replaceAll(d); });
			await page.reload(); await ready();
			const r = await page.evaluate(() => {
				const S = window.__deckAlpha.S; S.A = S.doc.parents[0].id; document.getElementById('recB').click();
				const sheet = document.getElementById('sheet'), acts = sheet.querySelector('.acts'), t = acts.querySelector('span'), b = acts.querySelector('button');
				const q = (e) => { const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, h: x.height }; };
				const now = q(sheet).h, tb = q(t), bb = q(b), text = t.textContent; t.remove();
				return { n: S.doc.parents.length, text, now, blank: q(sheet).h, tb, bb };
			});
			assert(r.n === 1 && r.text === '候補がいません。' && r.now === r.blank, 'T339(9) ' + w + 'px 文を足しても高さが同じ', r);
			assert(r.tb.t >= r.bb.t && r.tb.b <= r.bb.b && r.tb.r <= r.bb.l && r.tb.h < 24 && r.bb.h >= 32, 'T339(9) ' + w + 'px 「閉じる」と重ならず、1行で並ぶ', r);
			assert(errors.length === 0, 'T339(9) ' + w + 'px エラー0', errors);
			await ctx.close();
		}
	});
}
