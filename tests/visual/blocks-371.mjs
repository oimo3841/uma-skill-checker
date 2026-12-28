// T371（2026-12-28）の検査。コード整理の調べで見つかった「誤った表示」の直し。
//  (1) UmaStar の読み替え辞書は「=>」でも区切れる
//  (2) コピーできなかったときは「コピーしました」と出さない（★の数・スキル名・めろっぷ用）
//  (3) UmaExam の「◯◯のコメントをコピー」は、結合したときの緑の数え方で説明を書く。コピーできないときは知らせる
//  (4) OCR のやり直しが失敗しても、前の結果の表は列がそろったまま残る
//  (5) OCR のあとに足したスキルは、もう一度 OCR をするまで結果の表に出さない
//  (9) Deck (αテスト) の「読み込む」の保存の失敗を知らせ、画面は保存されている中身に合わせる
//  (10) Deck (αテスト) の「消す」の保存の失敗で、画面から親を消さない
//  (12) 「色を付ける」は、閉じるときの画像の作り直しが失敗しても閉じる
// run-smoke.mjs の末尾から register371() で呼ばれる（`npm run test:visual -- --only=T371`）。

export async function register371({ block, assert, browser, base, openPage, seedSpecialResults, fs, path, REPO_ROOT }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::|テスト用の失敗/.test(m));
	const start = async (file) => {
		const o = await openPage(browser, base, file, { width: 1280, height: 850 });
		await o.page.evaluate(() => { if (typeof uiNoticeOpen !== 'undefined' && uiNoticeOpen) closeUiNotice(); });
		return o;
	};
	const toastText = (page) => page.evaluate(() => document.getElementById('toast-message').textContent);
	// ブラウザがコピーを断る形にする
	const refuseCopy = (page, how) => page.evaluate((how) => {
		document.execCommand = () => false;
		const clip = how === 'reject' ? { writeText: () => Promise.reject(new Error('テスト用の失敗')) } : undefined;
		Object.defineProperty(navigator, 'clipboard', { value: clip, configurable: true });
	}, how);

	await block('T371(1) special.html: 読み替え辞書の「=>」「=」「→」は、どれも正しい名前だけが残る', async () => {
		const { ctx, page } = await start('special.html');
		const got = await page.evaluate(() => {
			document.getElementById('ocr-dict').value = 'あ => 左回り\nい=右回り\nう → 良バ場\nえ=>道悪';
			parseOcrDictionary();
			return ocrErrorDictionary;
		});
		assert(JSON.stringify(got) === JSON.stringify({ 'あ': '左回り', 'い': '右回り', 'う': '良バ場', 'え': '道悪' }), 'T371(1) 読み替えの結果', got);
		await ctx.close();
	});

	for (const how of ['none', 'reject']) await block('T371(2) コピーを断られたら「コピーできませんでした」と出す（' + how + '）', async () => {
		const tag = 'T371(2) ' + how + ' ';
		for (const file of ['special.html', 'exam.html']) {
			const { ctx, page, errors } = await start(file);
			await refuseCopy(page, how);
			await page.evaluate(() => copyToClipboard());
			await page.waitForTimeout(50);
			assert(await toastText(page) === 'コピーできませんでした', tag + file + ' ★の数', await toastText(page));
			if (file === 'exam.html') {
				await page.evaluate(() => { document.getElementById('toast-message').textContent = ''; copySkillList(); });
				await page.waitForTimeout(50);
				assert(await toastText(page) === 'コピーできませんでした', tag + 'スキル名', await toastText(page));
				await page.evaluate(() => { document.getElementById('toast-message').textContent = ''; melopRunReady = () => true; buildMelopCopyText = () => 'x'; copyMelopSet(0); });
				await page.waitForTimeout(50);
				assert(await toastText(page) === 'コピーできませんでした', tag + 'めろっぷ用', await toastText(page));
			}
			assert(jsErrors(errors).length === 0, tag + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		}
	});

	await block('T371(3) exam.html: コメントは結合したときの数え方で書く・コピーできないときは知らせる', async () => {
		const { ctx, page, errors } = await start('exam.html');
		await page.evaluate(async () => {
			window.__clip = [];
			Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__clip.push(t); return Promise.resolve(); } }, configurable: true });
			persons.forEach((p) => { p.files = []; });
			for (const n of [1, 2]) addPersonFiles(0, [new File([await (await fetch('/test-images/2026-09-15_3/2026-09-15_3_0' + n + '.png')).blob()], n + '.png', { type: 'image/png' })]);
		});
		await page.waitForTimeout(1500);
		await page.evaluate(async () => {
			countMode = 'equivalence';
			const c = await buildStitchedSetImage(0, captureRun());
			await stitchPngReady(c);
			appendStitchResultBlock(document.getElementById('stitch-result-content'), PERSON_SETS[0], c, { settings: true });
			countMode = 'individual';
			[...document.querySelectorAll('#stitch-result-content button')].find((b) => /のコメントをコピー$/.test(b.textContent)).click();
		});
		await page.waitForTimeout(100);
		const clip = await page.evaluate(() => window.__clip);
		assert(clip.length === 1 && /（目覚め重複除外）$/.test(clip[0]), 'T371(3) 結合したときの数え方の説明', clip);
		await refuseCopy(page, 'reject');
		await page.evaluate(() => { document.getElementById('toast-message').textContent = ''; [...document.querySelectorAll('#stitch-result-content button')].find((b) => /のコメントをコピー$/.test(b.textContent)).click(); });
		await page.waitForTimeout(100);
		assert(await toastText(page) === 'コピーできませんでした', 'T371(3) コピーできないときの知らせ', await toastText(page));
		assert(jsErrors(errors).length === 0, 'T371(3) エラー0', jsErrors(errors));
		await ctx.close();
	});

	// OCR の読み取りを作り物にして、照合の流れ（processImages）を通す。mode: 'ok'＝読める／'empty'＝1行も読めない／'throw'＝途中で失敗
	const ocr = (page, file, mode) => page.evaluate(async ([file, mode]) => {
		const orig = { ppi: processPersonImages, tess: window.Tesseract, pool: window.UmaOcrPool };
		const names = skillList.slice(0, 4);
		processPersonImages = async () => {
			if (mode === 'throw') throw new Error('テスト用の失敗');
			return { lines: mode === 'ok' ? names.map((n, i) => ({ text: n, stars: 1, starsReliable: true, rowKey: '0:' + i })) : [], skipped: [], warned: [], geometry: [null] };
		};
		window.UmaOcrPool = null;
		window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }), terminate: async () => {} }) };
		persons.forEach((p) => { p.files = []; });
		const f = () => [new File(['x'], 'a.png', { type: 'image/png' })];
		persons[0].files = f(); persons[1].files = f();
		const images = { files: persons.map((p) => p.files), videos: [] };
		const ok = await processImages(file === 'special.html' ? { keepClosed: true, images } : { keepClosed: true });
		processPersonImages = orig.ppi; window.Tesseract = orig.tess; window.UmaOcrPool = orig.pool;
		return ok;
	}, [file, mode]);
	const table = (page) => page.evaluate(() => {
		const rows = [...document.querySelectorAll('#result-tbody tr')];
		return { head: document.querySelector('#result-tbody').closest('table').querySelectorAll('thead tr:last-child th').length, cells: [...new Set(rows.map((r) => r.cells.length))], names: rows.map((r) => r.cells[0].textContent.trim()), copy: document.getElementById('copy-data').value.split('\n').length };
	});
	const seed = async (page, file) => {
		if (file === 'special.html') { await seedSpecialResults(page); await page.evaluate(() => { onDeckScopeSelected = () => {}; }); }
	};

	for (const file of ['special.html', 'exam.html']) {
		await block('T371(4) ' + file + ': OCR のやり直しが失敗しても、絞り込んだ表の列がそろう', async () => {
			const { ctx, page } = await start(file);
			await seed(page, file);
			assert(await ocr(page, file, 'ok') === true, 'T371(4) ' + file + ' 前提: 1回目は読める', null);
			const before = await table(page);
			for (const mode of ['empty', 'throw']) {
				assert(await ocr(page, file, mode) === false, 'T371(4) ' + file + ' ' + mode + ' 前提: 失敗する', null);
				await page.evaluate(() => { setFilter('found'); setFilter('all'); });
				const after = await table(page);
				assert(after.cells.length === 1 && after.cells[0] === after.head && after.names.join() === before.names.join(), 'T371(4) ' + file + ' ' + mode + ' 前の表のまま', { before, after });
			}
			await ctx.close();
		});

		await block('T371(5) ' + file + ': OCR のあとに足したスキルは、結果の表にもコピーの行にも出さない', async () => {
			const { ctx, page } = await start(file);
			await seed(page, file);
			await ocr(page, file, 'ok');
			const before = await table(page);
			await page.evaluate(() => { skillList = skillList.concat(['テストで足したスキル']); renderResults(); });
			const after = await table(page);
			assert(!after.names.some((n) => n.includes('テストで足したスキル')) && after.names.length === before.names.length && after.copy === before.copy, 'T371(5) ' + file + ' 行が増えない', { before: [before.names.length, before.copy], after: [after.names.length, after.copy] });
			await ctx.close();
		});
	}

	const deck = async () => {
		const o = await openPage(browser, base, 'deck-alpha.html', { width: 1280, height: 850 });
		const ready = () => o.page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc);
		await ready();
		await o.page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
		await o.page.evaluate(async () => { await window.DeckAlpha.store.replaceAll(window.__deckAlphaMock.makeMock(12, 11)); });
		await o.page.reload(); await ready();
		await o.page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
		return o;
	};
	// 書き込みだけを失敗させる（読むのは成り立つ）
	const breakWrites = (page) => page.evaluate(() => { const s = window.DeckAlpha.store; ['putParents', 'deleteParent', 'putHead', 'replaceAll', 'commit'].forEach((k) => { s[k] = () => Promise.reject(new Error('テスト用の失敗')); }); });
	const count = (page) => page.evaluate(() => window.__deckAlpha.S.doc.parents.length);
	const deckToast = (page) => page.evaluate(() => (document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent));

	await block('T371(9) deck-alpha.html: 「置き換える」「今のデータに足す」の保存の失敗を知らせる', async () => {
		const { ctx, page, errors } = await deck();
		const n = await count(page);
		const backup = await page.evaluate(() => { const d = window.__deckAlphaMock.makeMock(3, 99); return window.DeckAlpha.buildExport(d); });
		await breakWrites(page);
		for (const [btn, name] of [['[data-add]', '足す'], ['[data-rep]', '置き換える']]) {
			await page.evaluate(() => { document.getElementById('toast').hidden = true; window.__deckAlpha.openData(); });
			await page.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
			await page.click('#sheetIn ' + btn);
			await page.waitForTimeout(300);
			assert(await deckToast(page) === '保存できませんでした', 'T371(9) ' + name + ' 知らせ', await deckToast(page));
			assert(await count(page) === n, 'T371(9) ' + name + ' 画面の親の数が変わらない', { n, got: await count(page) });
		}
		assert(jsErrors(errors).length === 0, 'T371(9) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T371(10) deck-alpha.html: 「消す」の保存に失敗したら、親は画面に残る', async () => {
		const { ctx, page, errors } = await deck();
		const n = await count(page);
		await breakWrites(page);
		await page.click('th[data-c] >> nth=0');
		await page.click('#sheetIn [data-del]');
		await page.click('#sheetIn [data-go]');
		await page.waitForTimeout(300);
		assert(await deckToast(page) === '消せませんでした', 'T371(10) 知らせ', await deckToast(page));
		assert(await count(page) === n, 'T371(10) 親の数が変わらない', { n, got: await count(page) });
		assert(jsErrors(errors).length === 0, 'T371(10) エラー0', jsErrors(errors));
		await ctx.close();
	});

	if (fs.existsSync(path.join(REPO_ROOT, 'test-images', '2026-09-15_3', '2026-09-15_3_01.png'))) await block('T371(12) special.html: 色を付ける画面は、閉じるときの作り直しが失敗しても閉じる', async () => {
		const { ctx, page } = await start('special.html');
		page.setDefaultTimeout(60000);
		await page.evaluate(async () => {
			for (const n of [1, 2]) addPersonFiles(0, [new File([await (await fetch('/test-images/2026-09-15_3/2026-09-15_3_0' + n + '.png')).blob()], n + '.png', { type: 'image/png' })]);
		});
		await page.waitForTimeout(2000);
		await page.evaluate(async () => { await runImageStitching({ quiet: true }); openDrawer('stitch'); });
		await page.click('#stitch-result-content .stitch-color-btn >> nth=0');
		await page.waitForFunction(() => UmaManualColor.current() && !UmaManualColor.current().busy());
		await page.evaluate(() => { document.getElementById('toast-message').textContent = ''; stitchSwapShownImages = async () => { throw new Error('テスト用の失敗'); }; });
		const p = await page.evaluate(() => {
			const c = document.querySelector('.mc canvas'), b = UmaManualColor.current().boxes[0], sc = document.querySelector('.mc-scroll');
			let k = c.getBoundingClientRect().width / c.width;
			sc.scrollLeft = Math.max(0, b.x0 * k - 8); sc.scrollTop = Math.max(0, b.y0 * k - 40);
			const r = c.getBoundingClientRect(); k = r.width / c.width;
			return { x: r.left + (b.x0 + b.x1) / 2 * k, y: r.top + (b.y0 + b.y1) / 2 * k };
		});
		await page.mouse.click(p.x, p.y);
		await page.waitForTimeout(800);
		const palette = await page.$('.mc-pal button');
		if (palette) await page.click('.mc-pal button >> nth=0').catch(() => {});
		await page.waitForTimeout(800);
		await page.click('.mc-close');
		const closed = await page.waitForFunction(() => !document.querySelector('.mc'), null, { timeout: 5000 }).then(() => true, () => false);
		assert(closed, 'T371(12) 画面が閉じる', null);
		assert(await toastText(page) === '画像を更新できませんでした', 'T371(12) 知らせ', await toastText(page));
		await ctx.close();
	});
}
