// T307（2026-12-23）の検査。
//  (1) UmaExam: 動画から入れた人は、処理中に画像を足しても・消しても、押した時の画を動画のずれで組み立てる（UmaStar は T306 (3)）
// run-smoke.mjs の末尾から register307() で呼ばれる（`npm run test:visual -- --only=T307`）。
import { SYNTH } from './blocks-80.mjs';
import { pickVideo } from './lib/video-entry.mjs';
import { reloadReady } from './lib/page-ready.mjs';

export async function register307({ block, assert, browser, base, openPage }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };

	await block('T307(1) UmaExam: 動画から入れた人は、処理中に画像を足しても消しても、押した時の画を動画のずれで組み立てる', async () => {
		const { ctx, page, errors } = await openPage(browser, base, 'exam.html', { width: 1280, height: 900 }, EMPTY);
		await page.evaluate(() => { localStorage.setItem('uma-exam-last-step', '2'); localStorage.setItem('uma-exam-upload-mode', 'video'); });
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		await page.addScriptTag({ content: SYNTH });
		await page.evaluate(() => {
			window.UmaOcrPool = null;
			window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {} }) };
			// __t … at の場所を最初に通ったときに1回だけ fn を呼ぶ。compose＝動画のずれで組み立てた人と枚数、one＝ふつうのつなぎ方にした人と枚数
			const T = window.__t = { at: null, fn: null, compose: [], one: [], read: [] };
			T.hit = (at) => { if (T.at === at && T.fn) { const fn = T.fn; T.fn = null; fn(); T.fired = true; } };
			T.start = (at, fn) => Object.assign(T, { at, fn, fired: false, compose: [], one: [], read: [] });
			T.file = () => new File(['x'], 'x.png', { type: 'image/png' });
			processPersonImages = async (worker, files, label) => {
				T.hit('読み取り中:' + label);
				T.read.push([label, files.length]);
				return { lines: files.length ? [{ text: skillList[0], stars: 2, starsReliable: true, rowKey: '0:0' }] : [], skipped: [], warned: [], geometry: files.map(() => null) };
			};
			readMelopTopRow = async () => ({ found: false, extraLines: [] });
			readGreenFactor = async () => null;
			const vf = window.UmaVideoFrames = Object.assign({}, UmaVideoFrames), c = vf.composePerson;
			vf.composePerson = function (files, shifts, uncertain, label) { T.compose.push([label, files.length]); T.hit('組み立て中:' + label); return c.apply(this, arguments); };
			const one = stitchOnePerson;
			stitchOnePerson = async (files, label) => { T.one.push([label, files.length]); return one(files, label); };
		});
		const take = async () => {
			await page.evaluate(() => { closeDrawer(); clearPersonSet(0); });
			await page.waitForTimeout(400);
			await pickVideo(page);
			return page.evaluate(async () => { const r = await onVideoChosen(__synth.make({}).source); return !!(r && r.ok); });
		};
		const CASES = [
			['何も変えない', '読み取り中', () => {}, 0],
			['読み取り中に親の画像を足す', '読み取り中', () => addPersonFiles(0, [__t.file()]), 1],
			['読み取り中に親の1枚目を消す', '読み取り中', () => removePersonImage(0, 0), -1],
			['結合中に、これから結合する人の画像を足す', '組み立て中', () => addPersonFiles(1, [__t.file()]), 1],
		];
		for (const [name, at, act, d] of CASES) {
			assert(await take(), 'T307(1) ' + name + ': 前提: 動画を取り込める');
			const r = await page.evaluate(async ({ at, act }) => {
				__t.start(at + ':' + PERSON_LABELS[0], new Function('return (' + act + ')()'));
				const n = () => persons.reduce((s, p) => s + p.files.length, 0);
				const n0 = n(), want = JSON.stringify([0, 1, 2].map((i) => [PERSON_LABELS[i], persons[i].files.length]));
				await processImagesAndStitch();
				return { want, read: JSON.stringify(__t.read), compose: JSON.stringify(__t.compose), one: JSON.stringify(__t.one), moved: n() - n0, fired: __t.fired, imgs: document.querySelectorAll('#stitch-result-content img').length };
			}, { at, act: act.toString() });
			assert(r.fired && r.moved === d, 'T307(1) ' + name + ': 前提: 処理中に1回だけ枚数が変わる', r);
			assert(r.read === r.want && r.compose === r.want && r.one === '[]' && r.imgs === 1, 'T307(1) ' + name + ': 3人とも、押した時の画を読み、動画のずれで組み立てる', r);
		}
		assert(jsErrors(errors).length === 0, 'T307(1) エラー0', jsErrors(errors));
		await ctx.close();
	});
}
