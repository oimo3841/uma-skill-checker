// UmaExam の PC版の照合結果の検索：丸の3種・全角半角・かなの違いで、出る行が今の画面と同じになる。
// 使い方: node tests/pc/run-pc-exam-search.mjs（画像は test-images/ の実物。Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';
import { slot } from './lib/exam-new.mjs';

const lock = acquireLock('tests/pc/run-pc-exam-search.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 600))); } };
const DIR = 'test-images/' + (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5').split(',')[0];
const files = fs.readdirSync(DIR).filter((f) => /\.png$/i.test(f)).sort().map((f) => DIR + '/' + f);
const server = await startServer(), browser = await chromium.launch();
try {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	await page.goto(server.base + '/exam.html', { waitUntil: 'load' });
	await page.waitForFunction(() => { try { return skillList.length > 0; } catch (e) { return false; } }, null, { timeout: 60000 });
	const R = (q) => page.locator('#pc-root').locator(q);
	await R('.xops .xkind').waitFor({ timeout: 60000 });
	await closeNews(page);
	const c0 = await slot(R, 0);
	const [ch] = await Promise.all([page.waitForEvent('filechooser'), c0.click()]);
	await ch.setFiles(files);
	const x = R('#pop:not([hidden]) .x'); if (await x.count()) await x.click();
	await page.evaluate(() => { setRaceFactorsOn(true); setOtherFactorsOn(true); });
	const c3 = await slot(R, 3);
	const [ch2] = await Promise.all([page.waitForEvent('filechooser'), c3.click()]);
	await ch2.setFiles(files);
	const x2 = R('#pop:not([hidden]) .x'); if (await x2.count()) await x2.click();
	await R('.xgo label:has-text("画像結合")').click();
	await R('[data-run="start"]').click();
	await page.waitForTimeout(1500);
	await page.waitForFunction(() => !busyBtnId && !stitchInProgress, null, { timeout: 420000, polling: 300 });
	await page.waitForTimeout(1500);
	await R('.xtab[data-tab="star"]').click();
	await R('.xstars button:text-is("6人")').first().click();
	await page.waitForTimeout(500);
	const box = R('.xstars input[placeholder="スキル名で絞り込む…"]').first();
	/* 出た行の名前（新しい画面の表は、行ごとに title を持つ） */
	const seen = () => page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('.xstars .board .nm')].map((e) => e.title || e.textContent.trim()).sort());
	const want = (q) => page.evaluate((q) => resultSkillList().filter((n) => skillFilterKey(n).includes(skillFilterKey(q))).sort(), q);
	/* レース因子・その他因子の行と、列の見出し（今の画面と同じ見せ方） */
	const look = await page.evaluate(() => {
		const r = UmaPc.shell.root, st = (e) => getComputedStyle(e), fac = [...r.querySelectorAll('.xstars .row.fac')];
		const star = r.querySelector('.xstars .row.fac .stars i'), probe = document.createElement('span');
		probe.style.color = 'var(--color-subink)'; r.querySelector('.xstars').appendChild(probe);
		const gray = st(probe).color; probe.remove();
		const head = [...r.querySelector('.xstars .col .h').children].slice(1, -1).map((e) => [e.textContent, st(e).backgroundColor, st(e).borderLeftWidth]);
		return { n: fac.length, marks: fac.filter((e) => e.querySelector('.mk').textContent).length, star: star ? st(star).color : '', gray: gray, head: head };
	});
	check(look.n > 0 && look.marks === 0, `レース因子・その他因子の ${look.n} 行に印が無い`, look.marks);
	check(look.star === '' || look.star === look.gray, 'レース因子・その他因子の★は灰', [look.star, look.gray]);
	check(look.head.length === 2 && look.head[0][1] !== look.head[1][1] && look.head[0][2] === '0px' && look.head[1][2] === '2px', '見出しは親Aの青・親Bの赤で、境に線がある', look.head);
	await page.screenshot({ path: process.env.UMA_SHOT || 'output/scratch/t523/table.png' });
	const WORDS = ['○', '◯', '〇', 'ﾚｰｽ場', 'レース場', 'れーす場', 'ＳＰ', 'sp', 'コーナー', 'こーなー'];
	const count = {};
	for (const q of WORDS) {
		await box.fill(q);
		await page.waitForTimeout(400);
		const got = await seen(), exp = await want(q);
		count[q] = got.length;
		check(JSON.stringify(got) === JSON.stringify(exp), `「${q}」で出る行が今の画面と同じ（${got.length}件）`, [got.length, exp.length, exp.filter((n) => !got.includes(n)).slice(0, 5)]);
	}
	check(count['○'] > 0 && count['○'] === count['◯'] && count['○'] === count['〇'], '丸の3種で同じ件数', count);
	check(errors.length === 0, 'エラー0', errors.slice(0, 3));
} catch (e) { check(false, '途中で止まった', String(e.message || e).slice(0, 500)); }
await browser.close(); lock.release();
console.log(`${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
