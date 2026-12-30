// スマホ版の UmaStar の取り込みで、今のページの「②」の文が名前（因子周回）で出るかを確かめる（T478 の続き）。
// 使い方: node tests/sp/run-sp-words.mjs。静止画は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const dir = 'test-images/2026-09-15_5';
if (!fs.existsSync(dir)) { console.error('画像が無いので検査できません: ' + dir); process.exit(3); }
const IMAGES = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort().map((f) => dir + '/' + f);
const lock = acquireLock('tests/sp/run-sp-words.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 600))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（6分）'); process.exit(1); }, 6 * 60 * 1000);
const errors = [];
try {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
	await ctx.addInitScript(() => { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await closeNews(page);
	await page.waitForTimeout(800);
	const rest = (ms) => page.waitForTimeout(ms || 400);
	const S = (q) => page.locator('#sp-root').locator(q);
	const add = (n) => page.evaluate((from) => {
		const c = UmaSkillDeckCore, X = c.screen, have = new Set(UmaPc.bridge.sets.getCurrent().set.skillIds || []);
		const L = c.taggedSkillPool().filter((s) => { const p = X.skillPtData.skillPt.get(s.id); return p && p.rarity === 'white' && !/[◎×]$/.test(s.name) && !have.has(s.id); });
		UmaPc.bridge.sets.ops.commitAddPlan('検査', { add: L.slice(0, from).map((s) => s.id) });
	}, n);
	await add(30);
	await S('[data-a="step"][data-v="3"]').first().click();
	await S('.spi').waitFor();
	const [ch] = await Promise.all([page.waitForEvent('filechooser'), S('.spi .slot[data-slot="0"]').click()]);
	await ch.setFiles(IMAGES);
	await rest(900);
	await S('[data-run="stitch"]').click();
	await page.waitForTimeout(1500);
	await page.waitForFunction(() => !busyBtnId && !stitchInProgress, null, { timeout: 240000, polling: 300 });
	await rest(1500);
	await page.goBack();
	await rest(700);
	await add(5);
	await rest(900);
	await S('button:text-is("結果を見る")').click();
	await rest(900);
	const raw = await page.evaluate(() => { const e = document.getElementById('result-stale-note'); return e && !e.hidden ? e.textContent.trim() : ''; });
	const warn = (await S('.spi-res .spi-warn').allInnerTexts()).join(' / ');
	check(/②のスキルを変えました/.test(raw), '（前提）今のページの知らせは「②のスキルを変えました」', raw);
	check(/因子周回のスキルを変えました/.test(warn) && !/[①②③]/.test(warn), '結果の知らせは「因子周回のスキルを変えました」', warn);
	await page.goBack();
	await rest(900);
	/* 因子選択の知らせ（作り物の文を今のページの欄に入れる） */
	await S('[data-solo-open="select"]').click();
	await rest(900);
	if (await S('#pop').isVisible()) {
		await page.evaluate(() => { const e = document.querySelector('#fsel-wrap [data-fs-note]'); if (e) { e.hidden = false; e.innerHTML = '<span>②でスキルを選ぶと、選んだスキルに枠が付きます。</span>'; } });
		await rest(900);
		const own = (await S('#pop > * .spi-warn, #pop .spi-warn').allInnerTexts()).join(' / ');
		const shown = await page.evaluate(() => { const e = document.querySelector('#fsel-wrap [data-fs-note]'); return e ? getComputedStyle(e).display : 'none'; });
		check(/因子周回でスキルを選ぶと/.test(own) && shown === 'none', '因子選択の知らせは、番号の文を隠して「因子周回で…」を出す', [own, shown]);
	} else check(false, '因子選択の欄が開く');
	check(errors.length === 0, '画面のエラーが0件', errors.slice(0, 3));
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
