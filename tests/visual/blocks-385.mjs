// T385（2026-12-29）の検査。画面の操作で起きた不具合8件の直し（番号は T384 の報告と同じ。6番は扱わない）。
//  (1) UmaExam: 処理中に「OCR処理を開始する」をもう一度押しても、読み取りは1回だけ
//  (2) UmaExam: 片方のセットの列を隠して、もう片方だけで読み直しても、人の列が残る
//  (3) 両ページ: 「Deck (αテスト)に登録する」が失敗したら知らせが残る
//  (4) 両ページ: 静止画から作った結合画像は「セットをクリア」で外れ、「元に戻す」で戻る
//  (5) UmaStar: 「色を保存」で読み取りをしたあとも「色を付ける」を開き直せる。本当に古くなったときは今までどおり知らせる
//  (7) 両ページ: 処理中は「静止画｜動画」を押せない
//  (8) UmaStar: ツール切り替えのメニューは「画面の色」を押しても閉じる
//  (9) UmaExam: 効率のデータの読み込みに失敗しても、「効率を指定」を選び直すと読み直す
// OCR は回さず、読み取りを作り物にする。run-smoke.mjs の末尾から register385() で呼ばれる（`npm run test:visual -- --only=T385`）。

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const DIR = '2026-09-15_3';

// 読み取りを作り物にする。__hold を立てると、__release() を呼ぶまで読み取りが終わらない
const FAKE_OCR = String.raw`
window.__t385 = {
	calls: 0, hold: false, waiting: [],
	release() { this.hold = false; this.waiting.splice(0).forEach((r) => r()); },
	install(names) {
		processPersonImages = async () => {
			this.calls++;
			if (this.hold) await new Promise((r) => this.waiting.push(r));
			return { lines: names.slice(0, 4).map((n, i) => ({ text: n, stars: 1, starsReliable: true, rowKey: '0:' + i })), skipped: [], warned: [], geometry: [null] };
		};
		readGreenFactor = async () => null;
		if (typeof readMelopTopRow === 'function') readMelopTopRow = async () => ({ found: false, file: null, blue: null, red: null, uniqueStars: null, extraLines: [] });
		if (typeof readTopBlueRed === 'function') readTopBlueRed = async () => null;
		window.UmaOcrPool = null;
		window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }), terminate: async () => {} }) };
	},
	async files(p, count) {
		const files = [];
		for (let n = 1; n <= count; n++) files.push(new File([await (await fetch('/test-images/${DIR}/${DIR}_0' + (p * 2 + n) + '.png')).blob()], (p * 2 + n) + '.png', { type: 'image/png' }));
		addPersonFiles(p, files);
	}
};
`;

export async function register385({ block, assert, browser, base, openPage, seedSpecialResults, fs, path, REPO_ROOT }) {
	const hasImages = () => fs.existsSync(path.join(REPO_ROOT, 'test-images', DIR, DIR + '_01.png'));
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::|テスト用の失敗|効率のデータを読み込めません|効率の値を読み込めません|Deck \(αテスト\)に登録できません/.test(m));
	const closeNotice = async (page) => {
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
	};
	const start = async (file, width = 1280) => {
		const o = await openPage(browser, base, file, { width, height: 900 }, EMPTY);
		await closeNotice(o.page);
		if (file === 'special.html') await seedSpecialResults(o.page);
		await o.page.waitForFunction(() => typeof skillList !== 'undefined' && skillList.length > 0);
		await o.page.addScriptTag({ content: FAKE_OCR });
		await o.page.evaluate(() => { if (typeof onDeckScopeSelected === 'function') onDeckScopeSelected = () => {}; __t385.install(typeof EXAM_SKILL_NAMES !== 'undefined' ? EXAM_SKILL_NAMES : skillList.slice()); if (typeof needsSkillsFirst === 'function') needsSkillsFirst = () => false; selectStepTab(2); });
		return o;
	};
	const need = () => { assert(hasImages(), '前提: test-images/' + DIR + ' がある（メインから写す）'); return hasImages(); };
	const toast = (page) => page.evaluate(() => document.getElementById('toast-message').textContent);

	await block('T385(1) UmaExam: 処理中にもう一度押しても、読み取りは1回だけ', async () => {
		if (!need()) return;
		const { ctx, page, errors } = await start('exam.html');
		await page.evaluate(async () => { await __t385.files(0, 1); __t385.hold = true; });
		await page.click('#process-btn');
		await page.waitForFunction(() => __t385.waiting.length === 1);
		await page.click('#process-btn', { force: true });
		await page.waitForTimeout(400);
		const calls = await page.evaluate(() => __t385.calls);
		assert(calls === 1, 'T385(1) 読み取りは1回', calls);
		await page.evaluate(() => __t385.release());
		await page.waitForFunction(() => !busyBtnId);
		assert(await page.evaluate(() => !!personResults[0]), 'T385(1) 1回目の結果が出る');
		assert(jsErrors(errors).length === 0, 'T385(1) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T385(2) UmaExam: 親Aの列を隠して親Aだけで読み直しても、親Aの列が出る', async () => {
		if (!need()) return;
		const { ctx, page, errors } = await start('exam.html');
		const columns = () => page.evaluate(() => document.querySelector('#result-tbody').closest('table').querySelectorAll('thead tr:last-child th').length);
		await page.evaluate(async () => { await __t385.files(0, 1); addPersonFiles(3, persons[0].files.slice()); await processImages({ keepClosed: true }); openDrawer('result'); if (typeof selectResultTab === 'function') selectResultTab('result'); });
		const before = await columns();
		await page.click('#table-toggle-A');
		assert(await columns() < before, 'T385(2) 前提: 親Aの列を隠せる', [before, await columns()]);
		await page.evaluate(async () => { closeDrawer(); clearPersonSet(1); await processImages({ keepClosed: true }); });
		assert(await columns() > 1, 'T385(2) 人の列が残る', await columns());
		assert(jsErrors(errors).length === 0, 'T385(2) エラー0', jsErrors(errors));
		await ctx.close();
	});

	for (const file of ['special.html', 'exam.html']) {
		await block('T385(3) ' + file + ': Deck (αテスト)への登録に失敗したら知らせる', async () => {
			if (!need()) return;
			const { ctx, page, errors } = await start(file);
			await page.evaluate(async () => { await __t385.files(0, 1); await processImages({ keepClosed: true }); openDrawer('result'); if (typeof selectResultTab === 'function') selectResultTab('result'); });
			await page.waitForSelector('#deck-alpha-send-btn', { state: 'visible' });
			await page.evaluate(async () => { await UmaDeckSendUI.load(); window.UmaDeckSend.register = () => Promise.reject(new Error('テスト用の失敗')); });
			await page.click('#deck-alpha-send-btn');
			await page.waitForTimeout(600);
			const fail = await page.evaluate(() => { const e = document.querySelector('#deck-alpha-send-note .dads-fail'); return e && e.getClientRects().length ? e.textContent : null; });
			assert(fail === '登録できませんでした。もう一度押してください。', 'T385(3) ' + file + ' 失敗の文が出る', fail);
			assert(await page.isEnabled('#deck-alpha-send-btn'), 'T385(3) ' + file + ' もう一度押せる');
			assert(jsErrors(errors).length === 0, 'T385(3) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T385(4) ' + file + ': 静止画の結合画像は「セットをクリア」で外れ、「元に戻す」で戻る', async () => {
			if (!need()) return;
			const { ctx, page, errors } = await start(file);
			await page.evaluate(async () => { await __t385.files(0, 2); setUploadMode('video'); });
			await page.waitForTimeout(1000);
			await page.evaluate(() => processImagesAndStitch());
			await page.waitForSelector('#personset-A-wrap .video-result', { state: 'attached' });
			await page.evaluate(() => { while (openDrawerKey) closeDrawer(); setUploadMode('shot'); });
			const state = () => page.evaluate(() => { const p = document.getElementById('personset-A-wrap'); return { box: !!p.querySelector('.video-result'), cols: !p.querySelector('.upload-cols').hidden && p.querySelector('.upload-cols').getClientRects().length > 0, files: persons[0].files.length }; });
			await page.click('#personset-A-wrap .upload-set-clear > button >> nth=0');
			const cleared = await state();
			assert(!cleared.box && cleared.cols && cleared.files === 0, 'T385(4) ' + file + ' 結合画像が外れ、画像を選ぶ欄が出る', cleared);
			await page.click('#deck-undo-btn');
			await page.waitForTimeout(400);
			const back = await state();
			assert(back.box && back.files === 2, 'T385(4) ' + file + ' 画像と結合画像が戻る', back);
			assert(await page.evaluate(() => { const i = document.querySelector('#personset-A-wrap .video-result img'); return i.decode().then(() => i.naturalWidth > 0, () => false); }), 'T385(4) ' + file + ' 戻った画が読める');
			assert(jsErrors(errors).length === 0, 'T385(4) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T385(7) ' + file + ': 処理中は「静止画｜動画」を押せない', async () => {
			if (!need()) return;
			const { ctx, page, errors } = await start(file);
			const off = () => page.evaluate(() => [...document.querySelectorAll('[data-upload-mode-btn]')].map((b) => b.disabled));
			await page.evaluate(async () => { await __t385.files(0, 2); __t385.hold = true; });
			await page.evaluate(() => { processImagesAndStitch(); });
			await page.waitForFunction(() => __t385.waiting.length === 1);
			assert((await off()).every(Boolean), 'T385(7) ' + file + ' 処理中は両方押せない', await off());
			await page.evaluate(() => setUploadMode('video'));
			assert(await page.evaluate(() => uploadMode === 'shot' && !!busyBtnId), 'T385(7) ' + file + ' 切り替わらず、進み具合が残る');
			await page.evaluate(() => __t385.release());
			await page.waitForFunction(() => !busyBtnId && !stitchInProgress);
			assert(!(await off()).some(Boolean), 'T385(7) ' + file + ' 終わると押せる', await off());
			await page.evaluate(() => { while (openDrawerKey) closeDrawer(); selectPersonSet('fsel'); });
			assert(!(await off()).some(Boolean), 'T385(7) ' + file + ' 「因子選択」でも両方押せる（今までどおり）', await off());
			assert(jsErrors(errors).length === 0, 'T385(7) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});
	}

	await block('T385(5) UmaStar: 「色を保存」で読み取りをしたあとも開き直せて、色を変えて保存できる', async () => {
		if (!need()) return;
		const { ctx, page, errors } = await start('special.html');
		const stale = await page.evaluate(() => stitchRefreshNoteText());
		// 読み取りは、本物の処理（processImages）を作り物の行で通す
		await page.evaluate(async () => { await __t385.files(0, 2); await __t385.files(1, 2); });
		await page.waitForTimeout(1500);
		await page.evaluate(async () => {
			processPersonImages = async (worker, files) => {
				const lines = [], geometry = [], names = skillList.slice(0, 9);
				for (let fi = 0; fi < files.length; fi++) {
					const img = await loadImage(files[fi]), canvas = toBaseCanvas(img), diag = [];
					maskVideoFrameMargins(canvas, diag, false);
					maskScrollbarThumb(canvas, diag);
					const det = detectSkillRows(canvas, diag);
					geometry.push({ rows: det.rows, columnXs: det.columnXs, scale: img.naturalWidth / canvas.width });
					det.rows.forEach((row, ri) => lines.push({ text: names[(ri + (row.col || 0) * 3) % names.length], stars: 1, starsReliable: true, rowKey: fi + ':' + ri }));
				}
				return { lines, skipped: [], warned: [], geometry };
			};
			await runImageStitching({ quiet: true, withMarks: false });
			openDrawer('stitch');
		});
		await page.waitForSelector('#stitch-result-content a[data-stitch-dl]');
		const openColor = async () => {
			await page.click('#stitch-result-content .stitch-color-btn >> nth=0');
			await page.waitForTimeout(300);
			await page.waitForFunction(() => !stitchInProgress && (!UmaManualColor.current() || (!UmaManualColor.current().busy() && !UmaManualColor.current().reading())));
			return !!(await page.$('.mc'));
		};
		const tap = async (i, color) => {
			await page.click('.mc-sw >> nth=' + color);
			const n = await page.evaluate(() => Number(document.querySelector('.mc').dataset.mcRenders));
			const p = await page.evaluate((i) => {
				const sc = document.querySelector('.mc-scroll'), c = sc.querySelector('canvas'), b = UmaManualColor.current().boxes[i];
				let k = c.getBoundingClientRect().width / c.width;
				sc.scrollLeft = Math.max(0, b.x0 * k - 8); sc.scrollTop = Math.max(0, b.y0 * k - 40);
				const r = c.getBoundingClientRect(); k = r.width / c.width;
				return { x: r.left + (b.x0 + b.x1) / 2 * k, y: r.top + (b.y0 + b.y1) / 2 * k };
			}, i);
			await page.mouse.click(p.x, p.y);
			await page.waitForFunction((n) => Number(document.querySelector('.mc').dataset.mcRenders) > n && !UmaManualColor.current().busy(), n);
		};
		const save = async () => {
			await page.click('.mc-save');
			await page.waitForSelector('.mc-ask, .mc-note');
			const q = await page.evaluate(() => (document.querySelector('.mc-ask-text') || {}).textContent || '');
			if (q) await page.click('.mc-ask-btns button >> nth=1');
			await page.waitForFunction(() => !document.querySelector('.mc-ask') && /色を保存しました/.test((document.querySelector('.mc-note') || {}).textContent || ''));
			return q;
		};
		const close = async () => {
			await page.click('.mc-close');
			await page.waitForFunction(() => !document.querySelector('.mc'));
			await page.waitForTimeout(800);
		};
		const shown = () => page.evaluate(() => document.querySelector('#stitch-result-content a[data-stitch-dl]').href);
		const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('uma-special-color-saved') || 'null'));

		assert(await openColor(), 'T385(5) 前提: 色を付ける画面が開く');
		await tap(0, 0);
		assert(await save() === '', 'T385(5) 前提: 名前を読んだあと、聞かずに保存する');
		await close();
		const first = await shown();
		assert(await openColor(), 'T385(5) 開き直せる', await toast(page));
		if (await page.$('.mc')) {
			await tap(1, 3);
			assert(await save() === '保存された組み合わせを上書きしますか？', 'T385(5) 色を変えて保存できる');
			const s = await stored();
			assert(s && s.list.length === 2 && s.list.some((e) => e.c === 3), 'T385(5) 保存に2色が残る', s);
			await close();
			assert(await shown() !== first, 'T385(5) 閉じると結合画像が差し替わる');
			assert(await openColor(), 'T385(5) もう一度開き直せる', await toast(page));
			await close();
		}
		// 画像を足したら、今までどおり知らせて開かない
		await page.evaluate(() => { document.getElementById('toast-message').textContent = ''; addPersonFiles(2, persons[0].files.slice(0, 1)); });
		await page.waitForTimeout(800);
		assert(!(await openColor()) && await toast(page) === stale, 'T385(5) 画像を足したあとは知らせて開かない', await toast(page));
		// 印のある画像は、②のスキルを変えて読み直したら古くなる（画像を足した分は戻してある）
		await page.evaluate(async () => { persons[2].files = []; renderPersonImageList(2); await runImageStitching({ quiet: true, withMarks: true }); openDrawer('stitch'); });
		await page.waitForTimeout(800);
		await page.evaluate(async () => { document.getElementById('toast-message').textContent = ''; skillList = skillList.slice(1); await processImages({ keepClosed: true, quiet: true }); openDrawer('stitch'); });
		assert(!(await openColor()) && await toast(page) === stale, 'T385(5) 印のある画像は、読み直したあと知らせて開かない', await toast(page));
		assert(jsErrors(errors).length === 0, 'T385(5) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T385(8) UmaStar: ツール切り替えのメニューは「画面の色」を押すと閉じる', async () => {
		const { ctx, page, errors } = await start('special.html');
		const open = () => page.evaluate(() => !document.getElementById('tool-dropdown-menu').classList.contains('hidden'));
		await page.click('#tool-dropdown-btn');
		assert(await open(), 'T385(8) 前提: 開く');
		await page.click('#theme-cycle-btn');
		assert(!(await open()), 'T385(8) 閉じる');
		await page.click('#tool-dropdown-btn');
		await page.click('#tool-dropdown-btn');
		assert(!(await open()), 'T385(8) 同じボタンで開け閉めできる');
		assert(jsErrors(errors).length === 0, 'T385(8) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T385(9) UmaExam: 効率のデータの読み込みに失敗しても、「効率を指定」を選び直すと読み直す', async () => {
		const { ctx, page, errors } = await openPage(browser, base, 'exam.html', { width: 1280, height: 900 }, EMPTY);
		const url = '**/data/skill-efficiency.json*';
		await page.route(url, (r) => r.abort());
		await page.reload();
		await page.waitForFunction(() => typeof setTargetScopeMode === 'function' && typeof skillList !== 'undefined' && skillList.length > 0);
		await closeNotice(page);
		await page.evaluate(() => setTargetScopeMode('efficiency'));
		await page.waitForFunction(() => effLoadFailed);
		await page.unroute(url);
		await page.evaluate(() => { setTargetScopeMode('default'); setTargetScopeMode('efficiency'); });
		const ok = await page.waitForFunction(() => !!effData, null, { timeout: 8000 }).then(() => true, () => false);
		assert(ok, 'T385(9) 選び直すと読める', await page.evaluate(() => ({ failed: effLoadFailed, has: !!effData })));
		assert(jsErrors(errors).length === 0, 'T385(9) エラー0', jsErrors(errors));
		await ctx.close();
	});
}
