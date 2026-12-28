// T394（2026-12-29）の検査。読み取りだけ失敗して結合画像ができたとき（UmaStar・UmaExam）:
//  ・動画の取り込みの「OCR処理を開始する」でも、静止画と同じ失敗の文を下の知らせに出す（両方成功・両方失敗は今までどおり）。
//  ・結合画像に前の読み取りの数や表を混ぜない（画面の照合結果は前のまま残す。T371）。
//  ・結合画像の設定を変えると「画像を更新」で作り直せる。
// 読み取りは作り物。run-smoke.mjs の末尾から register394() で呼ばれる（--only=T394）。
// 環境変数 T394_SHOTS にフォルダを入れると、動画の知らせが出た画面を撮る。
import { reloadReady } from './lib/page-ready.mjs';
import { SYNTH } from './blocks-80.mjs';
import { pickVideo } from './lib/video-entry.mjs';
import { USER_DATA } from './lib/fixtures.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const DIR = '2026-09-15_3';
const OCR_FAIL = 'OCR処理に失敗しました。別の画像を試してください。';
const TESS_STUB = `window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {},
	recognize: async () => ({ data: { text: '', lines: [] } }) }) };`;

/** 読み取りを作り物にする。window.__read が 'ok'（4件読める）か 'none'（何も読めない） */
function STUB_READ() {
	if (typeof needsSkillsFirst === 'function') needsSkillsFirst = () => false;
	const names = typeof EXAM_SKILL_NAMES !== 'undefined' ? EXAM_SKILL_NAMES : skillList.slice();
	processPersonImages = async () => ({
		lines: window.__read === 'ok' ? names.slice(0, 4).map((n, i) => ({ text: n, stars: 1, starsReliable: true, rowKey: '0:' + i })) : [],
		skipped: [], warned: [], geometry: [null]
	});
	readGreenFactor = async () => null;
	if (typeof readMelopTopRow === 'function') readMelopTopRow = async () => ({ found: false, file: null, blue: null, red: null, uniqueStars: null, extraLines: [] });
	if (typeof readTopBlueRed === 'function') readTopBlueRed = async () => null;
	window.UmaOcrPool = null;
}

export async function register394({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const hasImages = () => fs.existsSync(path.join(REPO_ROOT, 'test-images', DIR, DIR + '_01.png'));
	const shots = process.env.T394_SHOTS;

	const open = async (file, width, mode) => {
		const sp = await openPage(browser, base, file, { width, height: width < 600 ? 844 : 900 }, file === 'special.html' ? USER_DATA : EMPTY);
		const { page } = sp;
		await page.evaluate(({ mode, file }) => {
			localStorage.setItem(file === 'special.html' ? 'uma-special-upload-mode' : 'uma-exam-upload-mode', mode);
			if (file === 'exam.html') localStorage.setItem('uma-exam-last-step', '2');
		}, { mode, file });
		await page.route('**/tesseract.js/4.0.2/tesseract.min.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: TESS_STUB }));
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		await page.evaluate(() => selectStepTab(2));
		if (file === 'special.html') await page.evaluate((id) => deckTemplateManager.setSelectedId(id), USER_DATA.templates[0].templateId);
		await page.waitForFunction(() => typeof skillList !== 'undefined' && skillList.length > 0);
		await page.evaluate(STUB_READ);
		// UmaStar の結合画像が読み取りの結果を描くのは、星取表（など）を付けているとき
		if (file === 'special.html') await page.evaluate(() => setStitchPart('table', true));
		sp.jsErrors = () => sp.errors.filter((m) => !/Failed to load resource|net::|テスト用の失敗/.test(m));
		return sp;
	};
	const addShots = (page) => page.evaluate(async (dir) => {
		const files = [];
		for (let n = 1; n <= 2; n++) files.push(new File([await (await fetch('/test-images/' + dir + '/' + dir + '_0' + n + '.png')).blob()], n + '.png', { type: 'image/png' }));
		addPersonFiles(0, files);
	}, DIR);
	const importVideo = async (page) => {
		await pickVideo(page);
		await page.addScriptTag({ content: SYNTH });
		await page.evaluate(() => { videoPending = { setIdx: 0 }; return onVideoChosen(__synth.make({}).source); });
		await page.waitForFunction(() => { const im = document.querySelector('#personset-A-wrap .video-result img'); return im && im.complete && im.naturalWidth > 0 && !stitchInProgress; }, null, { timeout: 60000 });
	};
	const combine = async (page, read) => {
		await page.evaluate((read) => { window.__read = read; return processImagesAndStitch(); }, read);
		await page.waitForFunction(() => !stitchInProgress);
		await page.waitForTimeout(300);
	};
	const stitchedHash = (page) => page.evaluate(async () => {
		const img = document.querySelector('#stitch-result-content img');
		if (!img) return null;
		const buf = await (await fetch(img.src)).arrayBuffer();
		return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
	});
	const toast = (page) => page.evaluate(() => {
		const t = document.getElementById('toast');
		return { text: document.getElementById('toast-message').textContent, shown: !t.hidden && !t.classList.contains('opacity-0'), warn: !t.querySelector('[data-toast-icon="warn"]').classList.contains('hidden') };
	});
	const table = (page) => page.evaluate(() => (document.getElementById('stat-grid') || {}).textContent.replace(/\s+/g, ' ').trim());
	// 引き出しの「画像を更新」。設定を1つ変えて、押せるか・押すと画が変わるかを返す
	const refresh = async (page) => {
		const before = await stitchedHash(page);
		const state = await page.evaluate((special) => {
			if (special) setStitchPart('title', false); else setStitchShow('banner', false);
			const b = document.getElementById('stitch-refresh-btn');
			return b && b.getAttribute('data-state');
		}, page.url().includes('special.html'));
		if (state !== 'ready') return { state };
		await page.evaluate(() => refreshStitchedImages());
		await page.waitForFunction(() => !stitchInProgress);
		return { state, changed: (await stitchedHash(page)) !== before, after: await stitchedHash(page) };
	};

	for (const file of ['special.html', 'exam.html']) {
		const NAME = file === 'special.html' ? 'UmaStar' : 'UmaExam';

		await block('T394 ' + NAME + ' 静止画: 読み取りに失敗した結合画像に前の読み取りを混ぜない・画面の照合結果は残す・「画像を更新」で作り直せる', async () => {
			if (!hasImages()) return assert(false, '前提: test-images/' + DIR + ' がある（メインから写す）');
			const id = 'T394 ' + NAME + ' 静止画';
			// 1回目から失敗
			const a = await open(file, 1280, 'shot');
			await addShots(a.page);
			await combine(a.page, 'none');
			const fresh = await stitchedHash(a.page);
			const freshRefresh = await refresh(a.page);
			assert(!!fresh && freshRefresh.state === 'ready' && freshRefresh.changed, id + ' 最初の読み取りが失敗しても「画像を更新」で作り直せる', { fresh, freshRefresh });
			assert(a.jsErrors().length === 0, id + ' 失敗から エラー0', a.jsErrors());
			await a.ctx.close();
			// 成功のあとに失敗
			const b = await open(file, 1280, 'shot');
			await addShots(b.page);
			await combine(b.page, 'ok');
			const okHash = await stitchedHash(b.page), okTable = await table(b.page);
			await combine(b.page, 'none');
			const failHash = await stitchedHash(b.page), failTable = await table(b.page);
			assert(failHash === fresh && failHash !== okHash, id + ' 成功のあとに失敗した結合画像は、最初から失敗したときと同じ（前の数・表を混ぜない）', { okHash, failHash, fresh });
			assert(failTable === okTable, id + ' 画面の照合結果は前のまま残る', { okTable, failTable });
			const r = await refresh(b.page);
			assert(r.state === 'ready' && r.changed && r.after === freshRefresh.after, id + ' 「画像を更新」でも前の読み取りを混ぜない', { r, freshRefresh });
			// もう一度成功すると、ふつうに戻る
			await b.page.evaluate((special) => special ? setStitchPart('title', true) : setStitchShow('banner', true), file === 'special.html');
			await combine(b.page, 'ok');
			assert((await stitchedHash(b.page)) === okHash, id + ' やり直して読めると、結合画像は読めたときのものになる', { okHash, now: await stitchedHash(b.page) });
			assert(b.jsErrors().length === 0, id + ' エラー0', b.jsErrors());
			await b.ctx.close();
		});

		for (const width of [390, 1280]) {
			await block('T394 ' + NAME + ' 動画 ' + width + 'px: 読み取りだけ失敗は失敗の文・両方成功と両方失敗の知らせは今までどおり', async () => {
				const id = 'T394 ' + NAME + ' 動画 ' + width + 'px';
				const run = async (read, stitch) => {
					const sp = await open(file, width, 'video');
					await importVideo(sp.page);
					if (stitch === 'fail') await sp.page.evaluate(() => { buildStitchedSetImage = async () => { throw new Error('テスト用の失敗'); }; });
					await combine(sp.page, read);
					const s = Object.assign(await toast(sp.page), await sp.page.evaluate(() => ({
						stitched: !!document.querySelector('#stitch-result-content img'),
						sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth
					})));
					if (shots) await sp.page.screenshot({ path: path.join(shots, file.replace('.html', '') + '-video-' + width + '-' + read + '-' + stitch + '.png') });
					assert(sp.jsErrors().length === 0, id + ' ' + read + '/' + stitch + ' エラー0', sp.jsErrors());
					await sp.ctx.close();
					return s;
				};
				const fail = await run('none', 'ok');
				assert(fail.stitched && fail.shown && fail.warn && fail.text === OCR_FAIL && !fail.sideScroll, id + ' 読み取りだけ失敗', fail);
				const ok = await run('ok', 'ok');
				assert(ok.stitched && !ok.warn && ok.text === (file === 'special.html' ? '照合と画像結合が完了しました' : '照合が完了しました'), id + ' 両方成功', ok);
				const both = await run('none', 'fail');
				assert(!both.stitched && (file === 'special.html' ? both.shown && both.warn && both.text === '画像を結合できませんでした' : !both.shown || !both.text.includes('OCR')), id + ' 両方失敗', both);
			});
		}
	}
}
