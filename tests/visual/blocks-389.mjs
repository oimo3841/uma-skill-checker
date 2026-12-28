// T389（2026-12-29）の検査。静止画の「OCR処理＋画像結合を開始する」で、読み取りだけ失敗して結合画像はできたとき、
// 赤い枠の文を下の知らせにも出す（UmaStar・UmaExam、390px と 1280px）。両方成功・両方失敗の知らせは今までどおり。
// 読み取りは作り物。結合は test-images の実物を使う。run-smoke.mjs の末尾から register389() で呼ばれる（--only=T389）。
// 環境変数 T389_SHOTS にフォルダを入れると、知らせが出た画面を撮る。

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const DIR = '2026-09-15_3';
const OCR_FAIL = 'OCR処理に失敗しました。別の画像を試してください。';
const INIT_FAIL = 'OCR処理の初期化に失敗しました。ネットワーク接続を確認してください。';

export async function register389({ block, assert, browser, base, openPage, seedSpecialResults, fs, path, REPO_ROOT }) {
	const hasImages = () => fs.existsSync(path.join(REPO_ROOT, 'test-images', DIR, DIR + '_01.png'));
	const shots = process.env.T389_SHOTS;

	// read: 'ok' | 'none'（何も読めない） | 'init'（準備で失敗）。stitch: 'ok' | 'fail'
	const run = async (file, width, read, stitch) => {
		const { ctx, page, errors } = await openPage(browser, base, file, { width, height: width < 600 ? 844 : 900 }, EMPTY);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		if (file === 'special.html') await seedSpecialResults(page);
		await page.waitForFunction(() => typeof skillList !== 'undefined' && skillList.length > 0);
		await page.evaluate(async ({ read, stitch, dir }) => {
			if (typeof needsSkillsFirst === 'function') needsSkillsFirst = () => false;
			if (typeof onDeckScopeSelected === 'function') onDeckScopeSelected = () => {};
			const names = typeof EXAM_SKILL_NAMES !== 'undefined' ? EXAM_SKILL_NAMES : skillList.slice();
			processPersonImages = async () => {
				if (read === 'init') throw new Error('テスト用の失敗');
				const lines = read === 'ok' ? names.slice(0, 4).map((n, i) => ({ text: n, stars: 1, starsReliable: true, rowKey: '0:' + i })) : [];
				return { lines, skipped: [], warned: [], geometry: [null] };
			};
			readGreenFactor = async () => null;
			if (typeof readMelopTopRow === 'function') readMelopTopRow = async () => ({ found: false, file: null, blue: null, red: null, uniqueStars: null, extraLines: [] });
			if (typeof readTopBlueRed === 'function') readTopBlueRed = async () => null;
			window.UmaOcrPool = null;
			window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }), terminate: async () => {} }) };
			if (stitch === 'fail') buildStitchedSetImage = async () => { throw new Error('テスト用の失敗'); };
			selectStepTab(2);
			const files = [];
			for (let n = 1; n <= 2; n++) files.push(new File([await (await fetch('/test-images/' + dir + '/' + dir + '_0' + n + '.png')).blob()], n + '.png', { type: 'image/png' }));
			addPersonFiles(0, files);
		}, { read, stitch, dir: DIR });
		await page.evaluate(() => processImagesAndStitch());
		await page.waitForTimeout(500);
		const state = await page.evaluate(() => {
			const t = document.getElementById('toast');
			const r = t.getBoundingClientRect();
			const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
			return {
				text: document.getElementById('toast-message').textContent,
				shown: !t.hidden && !t.classList.contains('opacity-0'),
				warn: !t.querySelector('[data-toast-icon="warn"]').classList.contains('hidden'),
				onTop: t.contains(top),
				inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
				stitched: !!document.querySelector('#stitch-result-content [data-stitch-block]'),
				sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth
			};
		});
		return { ctx, page, errors: errors.filter((m) => !/Failed to load resource|net::|テスト用の失敗/.test(m)), state };
	};

	for (const file of ['special.html', 'exam.html']) {
		for (const width of [390, 1280]) {
			const id = 'T389 ' + file + ' ' + width + 'px';
			for (const [read, want] of [['none', OCR_FAIL], ['init', INIT_FAIL]]) {
				await block('T389 ' + file + ' ' + width + 'px' + ': 読み取りだけ失敗（' + read + '）は、結合画像の上に失敗の文を出す', async () => {
					if (!hasImages()) return assert(false, '前提: test-images/' + DIR + ' がある（メインから写す）');
					const { ctx, page, errors, state: s } = await run(file, width, read, 'ok');
					assert(s.stitched && s.shown && s.warn && s.onTop && s.inside && !s.sideScroll && s.text === want, id + ' ' + read + ' 失敗の知らせ', s);
					assert(errors.length === 0, id + ' ' + read + ' エラー0', errors);
					if (shots && read === 'none') await page.screenshot({ path: path.join(shots, file.replace('.html', '') + '-' + width + '.png') });
					await ctx.close();
				});
			}
			await block('T389 ' + file + ' ' + width + 'px' + ': 両方成功の知らせは今までどおり', async () => {
				if (!hasImages()) return assert(false, '前提: test-images/' + DIR + ' がある（メインから写す）');
				const { ctx, errors, state: s } = await run(file, width, 'ok', 'ok');
				const want = file === 'special.html' ? '照合と画像結合が完了しました' : '照合が完了しました';
				assert(s.stitched && !s.warn && s.text === want, id + ' 両方成功', s);
				assert(errors.length === 0, id + ' 両方成功 エラー0', errors);
				await ctx.close();
			});
			await block('T389 ' + file + ' ' + width + 'px' + ': 読み取りも結合も失敗の知らせは今までどおり', async () => {
				if (!hasImages()) return assert(false, '前提: test-images/' + DIR + ' がある（メインから写す）');
				const { ctx, errors, state: s } = await run(file, width, 'none', 'fail');
				// UmaStar は結合の結末を知らせる。UmaExam はこの場合の知らせを出さない
				assert(!s.stitched && (file === 'special.html' ? s.shown && s.warn && s.text === '画像を結合できませんでした' : !s.shown), id + ' 両方失敗', s);
				assert(errors.length === 0, id + ' 両方失敗 エラー0', errors);
				await ctx.close();
			});
		}
	}
}
