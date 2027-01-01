// PC の新しい画面の枠の、画面の検査（3ページの入口だけ）。使い方: node tests/pc/run-pc-screen.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る（同時に1本だけ）。中身の画面の検査は、計算をブラウザなし（run-pc-tests.mjs）へ寄せ、ここには増やさない。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-screen.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };
const PAGES = [['UmaStar', 'special.html', '.step-tabs'], ['UmaExam', 'exam.html', '.step-tabs'], ['Deck', 'deck-alpha.html', '#app']];
const server = await startServer();
const browser = await chromium.launch();

/** trial: この端末だけ「入」にする印。ui: 選んだ画面 */
async function open(file, width, o = {}) {
	const ctx = await browser.newContext({ viewport: { width, height: o.height || 900 }, colorScheme: o.dark ? 'dark' : 'light' });
	const store = Object.assign({}, o.trial ? { 'uma-pc:trial': 'on', 'uma-tools-ui': 'new' } : {}, o.ui ? { 'uma-tools-ui': o.ui } : {});
	await ctx.addInitScript((s) => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); for (const k in s) localStorage.setItem(k, s[k]); } }, store);
	const page = await ctx.newPage();
	const errors = [], reqs = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	page.on('request', (r) => { if (r.url().startsWith(server.base)) reqs.push(r.url().slice(server.base.length)); });
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	return { ctx, page, errors, reqs };
}
const isNew = (page) => page.evaluate(() => {
	const h = document.getElementById('pc-root');
	const r = h && h.getBoundingClientRect();
	return document.documentElement.getAttribute('data-ui') === 'pc' && !!r && r.width === innerWidth && r.height === innerHeight && h.shadowRoot.querySelectorAll('.u-rail a').length === 3;
});
const oldShown = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); const h = document.getElementById('pc-root'); return !!e && e.getBoundingClientRect().height > 0 && (!h || getComputedStyle(h).display === 'none'); }, sel);
const settle = (page) => page.waitForFunction(() => window.UmaPc && window.UmaPc.bridge && window.UmaPc.shell.root, null, { timeout: 30000 }).then(() => page.evaluate(() => window.UmaPc.bridge.ready())).then(() => closeNews(page)).then(() => page.waitForTimeout(200));
const shot = async (page, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name + '.png') }); } };

try {
	for (const [name, file, oldSel] of PAGES) {
		// 切: 何も読まず、何も足さない
		{
			const { ctx, page, errors, reqs } = await open(file, 1440, { ui: 'new' });
			await page.waitForTimeout(500);
			check(!reqs.some((r) => /\/(js|css)\/pc\//.test(r)) && await page.evaluate(() => !document.documentElement.hasAttribute('data-ui') && !document.getElementById('pc-root') && !document.getElementById('pc-switch') && !window.UMA_PC_ENTRY), name + '：切のあいだは js/pc・css/pc を読まず、何も足さない');
			check(errors.length === 0, name + '：切でエラー0', errors);
			await ctx.close();
		}
		// 入: 枠が出て、行き来できる
		for (const width of [1440, 1920]) {
			const { ctx, page, errors } = await open(file, width, { trial: true });
			await settle(page);
			check(await isNew(page), `${name} ${width}：新しい画面の枠が出る`);
			await shot(page, `${name}-${width}-new`);
			const at = () => page.evaluate(() => { const b = document.querySelector('#pc-switch').shadowRoot.querySelector('button'), r = b.getBoundingClientRect(); return [r.right, r.top, r.width, r.height].join(); });
			const place = await at();
			await page.click('#pc-switch button');
			await page.waitForFunction((s) => !document.documentElement.hasAttribute('data-ui') && document.querySelector(s).getBoundingClientRect().height > 0, oldSel, { timeout: 15000 });
			if (name === 'Deck') await page.waitForFunction(() => window.__deckAlpha, null, { timeout: 15000 });
			await page.waitForTimeout(400);
			check(await oldShown(page, oldSel), `${name} ${width}：切り替えを切ると今の画面に戻る`);
			check(await at() === place, `${name} ${width}：切り替えの場所が新旧で同じ`, [place, await at()]);
			await shot(page, `${name}-${width}-old`);
			await page.evaluate(() => { const b = document.getElementById('ui-notice-ok'); if (b && !document.getElementById('ui-notice').hidden) b.click(); });
			check(await page.evaluate(() => { const r = document.querySelector('#pc-switch').getBoundingClientRect(); return ![...document.querySelectorAll('header button, header select, .hd button')].some((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom; }); }), `${name} ${width}：切り替えが今の画面の見出しのボタンに重ならない`);
			await page.click('#pc-switch button');
			await page.waitForFunction(() => document.documentElement.getAttribute('data-ui') === 'pc', null, { timeout: 15000 });
			check(await isNew(page), `${name} ${width}：入れるとまた出る`);
			// 1200px 未満にすると今の画面、広げると戻る
			await page.setViewportSize({ width: 1199, height: 900 });
			await page.waitForFunction(() => !document.documentElement.hasAttribute('data-ui'), null, { timeout: 15000 });
			check(await oldShown(page, oldSel) && await page.evaluate(() => getComputedStyle(document.getElementById('pc-switch')).display === 'none'), `${name} ${width}→1199：今の画面になり、ボタンも出ない`);
			await page.setViewportSize({ width, height: 900 });
			await page.waitForFunction(() => document.documentElement.getAttribute('data-ui') === 'pc', null, { timeout: 15000 });
			check(await isNew(page), `${name} 1199→${width}：新しい画面に戻る`);
			await page.reload({ waitUntil: 'load' });
			await settle(page);
			check(await isNew(page), `${name} ${width}：開き直しても選んだ画面`);
			check(errors.length === 0, `${name} ${width}：入で行き来してもエラー0`, errors);
			await ctx.close();
		}
		// 1200px 未満で開いたときは、入でも何も読まない
		{
			const { ctx, page, errors, reqs } = await open(file, 1199, { trial: true });
			await page.waitForTimeout(500);
			check(!reqs.some((r) => /\/(js|css)\/pc\//.test(r)) && await oldShown(page, oldSel), name + ' 1199：入でも今の画面のまま');
			check(errors.length === 0, name + ' 1199：エラー0', errors);
			await ctx.close();
		}
		// 新しい画面のファイルが読めないときは、今の画面が使える
		{
			const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
			await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
			await ctx.route(/\/js\/pc\/shell\.js/, (r) => r.abort());
			const page = await ctx.newPage();
			await page.goto(server.base + '/' + file, { waitUntil: 'load' });
			await page.waitForTimeout(1500);
			check(await oldShown(page, oldSel) && (name !== 'Deck' || await page.evaluate(() => !!window.__deckAlpha)), name + '：新しい画面のファイルが読めないときは、今の画面が動く');
			await ctx.close();
		}
		// ダーク
		{
			const { ctx, page, errors } = await open(file, 1440, { trial: true, dark: true });
			await settle(page);
			check(await page.evaluate(() => document.getElementById('pc-root').shadowRoot.querySelector('.pc').classList.contains('dark')), name + '：ダークの色になる');
			await shot(page, `${name}-1440-dark`);
			check(errors.length === 0, name + ' ダーク：エラー0', errors);
			await ctx.close();
		}
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
