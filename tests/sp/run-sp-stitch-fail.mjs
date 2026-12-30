// スマホ版の UmaStar の取り込みで、結合の失敗の文が読めるかを確かめる（T478 の続き）。親A・親Bの両方の失敗と、片方だけの失敗。
// 使い方: node tests/sp/run-sp-stitch-fail.mjs。静止画は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const dir = 'test-images/2026-09-15_5';
if (!fs.existsSync(dir)) { console.error('画像が無いので検査できません: ' + dir); process.exit(3); }
const GOOD = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort().map((f) => dir + '/' + f);
const BAD = { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') };
const lock = acquireLock('tests/sp/run-sp-stitch-fail.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（8分）'); process.exit(1); }, 8 * 60 * 1000);
try {
	for (const [label, a, b] of [['両方失敗', BAD, BAD], ['親Aだけ失敗', BAD, GOOD], ['親Bだけ失敗', GOOD, BAD]]) {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
		await ctx.addInitScript(() => { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
		const page = await ctx.newPage();
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.stack || String(e)));
		await page.goto(server.base + '/special.html', { waitUntil: 'load' });
		await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
		await closeNews(page);
		await page.waitForTimeout(800);
		const rest = (ms) => page.waitForTimeout(ms || 400);
		const S = (q) => page.locator('#sp-root').locator(q);
		await S('[data-a="step"][data-v="3"]').first().click();
		await S('.spi').waitFor();
		for (const [slot, files] of [[0, a], [3, b]]) {
			const [ch] = await Promise.all([page.waitForEvent('filechooser'), S('.spi .slot[data-slot="' + slot + '"]').click()]);
			await ch.setFiles(files);
			await rest(900);
			if (await S('#pop').isVisible()) { await page.goBack(); await rest(600); }
		}
		await S('[data-run="stitch"]').click();
		await page.waitForTimeout(1500);
		await page.waitForFunction(() => !busyBtnId && !stitchInProgress, null, { timeout: 180000, polling: 300 });
		await rest(2000);
		if (!(await S('.spi-res').count())) { const b2 = S('button:text-is("結果を見る")'); if (await b2.count()) { await b2.click(); await rest(900); } }
		const see = async () => ({ pic: await S('.spi-res .spi-pic').count(), text: (await S('.spi-res .spi-warn').allInnerTexts()).join(' / ') });
		const now = await see();
		const has = (t, who) => t.includes(who + 'の画像結合に失敗しました');
		const sets = await page.evaluate(() => PERSON_SETS.map((s) => s.label));
		if (label === '両方失敗') check(has(now.text, sets[0]) && has(now.text, sets[1]) && now.pic === 0, '両方失敗：2つの失敗の文が両方出る', now);
		else {
			const bad = label === '親Aだけ失敗' ? 0 : 1;
			check(now.pic === 1 && has(now.text, sets[bad]) && !has(now.text, sets[1 - bad]), label + '：できた画像が最初に出て、失敗の文も残る', now);
		}
		check(errors.length === 0, label + '：画面のエラーが0件', errors.slice(0, 3));
		await ctx.close();
	}
} catch (e) {
	check(false, '検査の途中で例外', String(e && e.stack || e));
} finally {
	clearTimeout(limit);
	await browser.close();
	server.close && server.close();
	lock.release && lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exit(ng === 0 ? 0 : 1);
