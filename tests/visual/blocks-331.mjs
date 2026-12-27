// T331（2026-12-25）の検査。総点検で見つかった不具合8件の直し。
//  (1) UmaExam: 幅1200px以上で、左に結合画像・右に照合結果が両方とも見える（1199px 以下はタブのまま）
//  (2) UmaExam: 照合のあとの結合に失敗したら、知らせで分かる
//  (3) 照合結果の絞り込みで ○・〇・◯ を同じ字として比べる（表示の名前は変えない）
//  (4) UmaStar: 左右に並べたとき、左の欄にも右と同じ余白がある
//  (5) 続けて出した知らせが、前の知らせのタイマーで早く消えない
//  (6) 失敗の知らせに注意の印（UmaStar・色を付ける画面）
//  (7) 育成ウマ娘・サポカを選ぶ小窓と、ツール切り替えのメニューが Esc で閉じる
//  (8) 外部の部品を読めないとき、開いた直後に知らせの箱が出ない（理由の案内は出る）
// run-smoke.mjs の末尾から register331() で呼ばれる（`npm run test:visual -- --only=T331`）。

export async function register331({ block, assert, browser, base, openPage, seedSpecialResults }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const PAGES = ['special.html', 'exam.html'];
	const start = async (file, w = 1280, h = 850) => {
		const o = await openPage(browser, base, file, { width: w, height: h });
		await o.page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); });
		return o;
	};
	// 照合結果と、作り物の結合画像1枚
	const seedBoth = async (page, file) => {
		if (file === 'special.html') await seedSpecialResults(page);
		await page.evaluate(async () => {
			const c = document.createElement('canvas'); c.width = 400; c.height = 300; c.getContext('2d').fillRect(0, 0, 400, 300);
			await stitchPngReady(c);
			appendStitchResultBlock(document.getElementById('stitch-result-content'), PERSON_SETS[0], c, { settings: true });
			setSectionReady('result', true); setSectionReady('stitch', true);
		});
	};
	const box = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const q = e.getBoundingClientRect(); return { x: Math.round(q.left), y: Math.round(q.top), w: Math.round(q.width), h: Math.round(q.height), r: Math.round(q.right) }; }, sel);

	for (const w of [1200, 1280, 1600]) await block('T331(1) exam.html（' + w + 'px）: 結合画像と照合結果が左右に両方とも見える', async () => {
		const { ctx, page, errors } = await start('exam.html', w);
		await seedBoth(page, 'exam.html');
		for (const tab of ['stitch', 'result']) {
			const name = 'T331(1) ' + w + 'px ' + tab;
			await page.evaluate((t) => { selectResultTab(t); openDrawer('result'); }, tab);
			await page.waitForTimeout(500);
			const img = await box(page, '#stitch-result-content img'), right = await box(page, '#result-panel-result'), save = await box(page, '#stitch-save-name');
			assert(await page.evaluate(() => isSideMode()), name + ' 前提: 左右に並べる表示', null);
			assert(img.w > 200 && img.h > 150, name + ' 左に結合画像が見える', img);
			assert(right.w > 400 && right.x >= img.r, name + ' 右に照合結果が見え、重ならない', { img, right });
			assert(save.w > 200, name + ' 左に保存するときの名前の欄も見える', save);
			await page.evaluate(() => closeDrawer());
			await page.waitForTimeout(400);
		}
		assert(jsErrors(errors).length === 0, 'T331(1) ' + w + 'px エラー0', jsErrors(errors));
		await ctx.close();
	});
	await block('T331(1) exam.html（1199px・360px と幅の行き来）: 並べない幅ではタブで1つずつ出す', async () => {
		const { ctx, page } = await start('exam.html', 1199);
		await seedBoth(page, 'exam.html');
		await page.evaluate(() => { selectResultTab('result'); openDrawer('result'); });
		const vis = () => page.evaluate(() => ['stitch', 'result'].map((k) => document.getElementById('result-panel-' + k).getClientRects().length > 0).join());
		for (const [w, want] of [[1199, 'false,true'], [1200, 'true,true'], [1199, 'false,true'], [360, 'false,true']]) {
			await page.setViewportSize({ width: w, height: 850 }); await page.waitForTimeout(250);
			assert(await vis() === want, 'T331(1) ' + w + 'px 見えているパネル（結合画像,照合結果）', { got: await vis(), want });
		}
		await page.click('#result-tab-stitch');
		assert(await vis() === 'true,false', 'T331(1) 360px タブを押すと結合画像だけになる', await vis());
		await ctx.close();
	});

	await block('T331(2) exam.html: 照合のあとの結合に失敗したら知らせる', async () => {
		const { ctx, page } = await start('exam.html');
		// 照合と結合は作り物に替え、開始のボタンの流れ（processImagesAndStitch）だけを通す
		const run = (ok, bad) => page.evaluate(async ({ ok, bad }) => {
			const keep = [processImages, runImageStitching], seen = [], show = showToast;
			window.showToast = (t) => { seen.push(t); show(t); };
			window.processImages = async () => { showToast('照合が完了しました'); return true; };
			window.runImageStitching = async () => {
				const box = document.getElementById('stitch-result-content'); box.innerHTML = '';
				for (let i = 0; i < ok; i++) { const c = document.createElement('canvas'); c.width = c.height = 20; appendStitchResultBlock(box, PERSON_SETS[0], c, {}); }
				for (let i = 0; i < bad; i++) appendStitchErrorBlock(box, PERSON_SETS[1], '画像が1枚だけです');
				setSectionReady('stitch', true); return true;
			};
			try { await processImagesAndStitch(); } finally { window.processImages = keep[0]; window.runImageStitching = keep[1]; window.showToast = show; }
			return seen;
		}, { ok, bad });
		const all = await run(0, 1), part = await run(1, 1), fine = await run(1, 0);
		assert(all[all.length - 1] === '照合が完了しました。画像は結合できませんでした', 'T331(2) 1つも結合できなかった', all);
		assert(part[part.length - 1] === '照合が完了しました。一部のセットは結合できませんでした', 'T331(2) 一部だけ結合できなかった', part);
		assert(fine.join() === '照合が完了しました', 'T331(2) 結合できたときの知らせは変わらない', fine);
		await ctx.close();
	});

	for (const file of PAGES) await block('T331(3) ' + file + ': 絞り込みで ○・〇・◯ を同じ字として比べる', async () => {
		const { ctx, page } = await start(file);
		if (file === 'special.html') await seedSpecialResults(page);
		else await page.evaluate(() => { persons[0].files = [new File(['x'], 'a.png')]; personResults[0] = matchAllSkillsWithStars([{ text: '東京レース場〇', stars: 2, starsReliable: true, rowKey: 'r1' }], skillList, skillIndex, {}); renderResults(); });
		const rows = (q) => page.evaluate((q) => { document.getElementById('table-search').value = q; filterResults(); return [...document.querySelectorAll('#result-tbody tr')].map((t) => t.cells[0].textContent.trim()).join('/'); }, q);
		const own = file === 'special.html' ? '○' : '〇';
		const want = await rows('東京レース場' + own);
		assert(want.includes('東京レース場' + own) && !want.includes('/'), 'T331(3) ' + file + ' 前提: 表と同じ字で1件', want);
		for (const c of ['○', '〇', '◯']) assert(await rows('東京レース場' + c) === want, 'T331(3) ' + file + ' 「' + c + '」でも同じ1件（表示の名前はそのまま）', await rows('東京レース場' + c));
		assert(!(await rows('東京レース場◎')).includes('東京レース場'), 'T331(3) ' + file + ' ◎ は別の字のまま', await rows('東京レース場◎'));
		await ctx.close();
	});

	await block('T331(4) special.html（1280px）: 左右に並べたとき、左の欄の左右に余白がある', async () => {
		const { ctx, page } = await start('special.html');
		await seedBoth(page, 'special.html');
		await page.evaluate(() => openDrawer('stitch'));
		await page.waitForTimeout(500);
		const pane = await box(page, '#side-stitch-pane');
		for (const sel of ['label[for=stitch-save-name]', '#stitch-save-name', '#stitch-save-name-preview']) {
			const b = await box(page, sel);
			assert(b.w > 0 && b.x - pane.x === 12 && b.r <= pane.r - 12, 'T331(4) ' + sel + ' の左は12px内側・右もはみ出さない', { pane, b });
		}
		await ctx.close();
	});

	for (const file of PAGES) await block('T331(5) ' + file + ': 続けて出した知らせも、ふつうの長さだけ出る', async () => {
		const { ctx, page } = await start(file);
		const shown = () => page.evaluate(() => { const t = document.getElementById('toast'); return !t.hidden && !t.classList.contains('opacity-0') && document.getElementById('toast-message').textContent; });
		assert(await shown() === false, 'T331(5) ' + file + ' 開いた直後は出ていない', await shown());
		await page.evaluate(() => showToast('1つめ')); await page.waitForTimeout(1800);
		await page.evaluate(() => showToast('2つめ')); await page.waitForTimeout(1400);   // 1つめから 3.2秒・2つめから 1.4秒
		assert(await shown() === '2つめ', 'T331(5) ' + file + ' 2つめは、1つめのタイマーで消えない', await shown());
		await page.waitForTimeout(1600);
		assert(await shown() === false, 'T331(5) ' + file + ' 2つめも 2.5秒で消える', await shown());
		await ctx.close();
	});

	await block('T331(6) special.html: 失敗の知らせには注意の印、成功の知らせには今までの印', async () => {
		const { ctx, page } = await start('special.html');
		const icon = () => page.evaluate(() => [...document.querySelectorAll('#toast [data-toast-icon]')].filter((e) => e.getClientRects().length).map((e) => e.getAttribute('data-toast-icon')).join());
		const combined = (judged, made) => page.evaluate(async ({ judged, made }) => {
			const keep = [processImages, runImageStitching];
			window.processImages = async () => judged; window.runImageStitching = async () => made;
			try { await processImagesAndStitch(); } finally { window.processImages = keep[0]; window.runImageStitching = keep[1]; }
			return document.getElementById('toast-message').textContent;
		}, { judged, made });
		for (const [judged, ok, bad, text, want] of [
			[true, false, true, '照合が完了しました。画像は結合できませんでした', 'warn'], [true, true, true, '照合が完了しました。一部のセットは結合できませんでした', 'warn'],
			[false, false, true, '画像を結合できませんでした', 'warn'], [true, true, false, '照合と画像結合が完了しました', 'ok'], [true, false, false, '照合が完了しました', 'ok'],
		]) {
			const got = await combined(judged, { anyOutput: ok || bad, anySuccess: ok, anyFailure: bad });
			assert(got === text && await icon() === want, 'T331(6) 「' + text + '」の印は ' + want, { got, icon: await icon() });
		}
		// 色を付ける画面: 色を付けられる場所が無い
		const color = await page.evaluate(async () => {
			const keep = buildStitchedSetImage, c = document.createElement('canvas'), btn = document.createElement('button');
			window.buildStitchedSetImage = async () => c;   // hold.persons が空のまま ＝ 色を付けられる場所が0
			try { await openStitchColor({ _canvas: { _recipe: { setIdx: 0, images: { files: persons.map((p) => p.files) }, snap: stitchSnapshot } } }, btn); } finally { window.buildStitchedSetImage = keep; }
			return document.getElementById('toast-message').textContent;
		});
		assert(color.endsWith('見つかりませんでした') && await icon() === 'warn', 'T331(6) 色を付けられる場所が無いときの印は warn', { color, icon: await icon() });
		await ctx.close();
	});

	await block('T331(7) special.html: 育成ウマ娘・サポカを選ぶ小窓が Esc で閉じる', async () => {
		const { ctx, page, errors } = await start('special.html');
		await page.evaluate(() => selectStepTab(0));
		const modal = page.locator('[data-usd-el="modal"]');
		for (const [what, sel] of [['育成ウマ娘', '[data-usd-act="pick-uma"]'], ['サポカ', '[data-usd-el="pick-card"][data-index="0"]']]) {
			const before = await page.evaluate(() => JSON.stringify(localStorage));
			await page.locator('#deck-roster-panel ' + sel).first().click();
			assert(await modal.count() === 1, 'T331(7) 前提: ' + what + 'を選ぶ小窓が開く', null);
			await page.keyboard.press('Escape');
			assert(await modal.count() === 0, 'T331(7) ' + what + 'を選ぶ小窓が Esc で閉じる', null);
			assert(await page.evaluate(() => JSON.stringify(localStorage)) === before, 'T331(7) ' + what + ' 保存データは変わらない', null);
		}
		assert(jsErrors(errors).length === 0, 'T331(7) エラー0', jsErrors(errors));
		await ctx.close();
	});
	for (const file of PAGES) await block('T331(7) ' + file + ': ツール切り替えのメニューが Esc で閉じる', async () => {
		const { ctx, page } = await start(file);
		await page.click('#tool-dropdown-btn');
		assert(await page.locator('#tool-dropdown-menu').isVisible(), 'T331(7) ' + file + ' 前提: メニューが開く', null);
		await page.keyboard.press('Escape');
		assert(!(await page.locator('#tool-dropdown-menu').isVisible()), 'T331(7) ' + file + ' Esc で閉じる', null);
		await page.click('#tool-dropdown-btn');
		assert(await page.locator('#tool-dropdown-menu').isVisible(), 'T331(7) ' + file + ' もう一度開ける', null);
		await ctx.close();
	});

	for (const file of PAGES) await block('T331(8) ' + file + ': 部品（third_party/）を読めないとき、開いた直後に知らせの箱が出ない', async () => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
		const page = await ctx.newPage();
		await page.route((u) => u.hostname !== '127.0.0.1' || u.pathname.includes('/third_party/'), (r) => r.abort());
		await page.goto(base + '/' + file, { waitUntil: 'load' });
		const look = () => page.evaluate(() => { const t = document.getElementById('toast'); return { shown: t.getClientRects().length > 0, text: document.getElementById('toast-message').textContent }; });
		const a = await look();
		assert(!a.shown && a.text === '', 'T331(8) ' + file + ' 開いた直後は箱も字も出ない', a);
		await page.waitForFunction(() => document.getElementById('toast-message').textContent !== '', null, { timeout: 15000 });
		const z = await look();
		assert(z.shown && z.text === '表示に必要なファイルを読み込めませんでした。ページを再読み込みしてください。', 'T331(8) ' + file + ' 理由の案内は出る', z);
		await ctx.close();
	});
}
