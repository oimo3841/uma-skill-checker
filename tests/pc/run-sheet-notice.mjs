// 「UmaSheet（β版）の公開」の大きめのお知らせ（js/announce.js の SHEET）の検査。使い方: node tests/pc/run-sheet-notice.mjs [--shots=フォルダ]
// 案内の前（on: false）は何も変わらないことと、出したとき（on: true に差し替えて配る）の出方・閉じ方・見直し方を、今のサイトの形と新しいサイトの形（UMA_SHARE_API あり）で見る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const lock = acquireLock('tests/pc/run-sheet-notice.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };
const server = await startServer(), browser = await chromium.launch(), KEY = 'uma-sheet-launch-notice';

async function context({ on, site, w, h, ui, scheme, store = {} }) {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme || 'light', isMobile: w < 500, hasTouch: w < 500 });
	ctx.pics = []; ctx.errors = [];
	await ctx.clock.setFixedTime(new Date('2027-01-05T12:00:00+09:00'));
	await ctx.route(/\/js\/announce\.js/, async (r) => { const res = await r.fetch(), t = await res.text(); await r.fulfill({ response: res, body: t.replace(/on: (true|false), \/\/ SHEET_ON/, 'on: ' + on + ', // SHEET_ON') }); });
	if (site === 'new') await ctx.route(/\/js\/share-config\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: "window.UMA_SHARE_API = 'api/p';" }));
	await ctx.route(/workers\.dev|hikitsugi\.html|move\.html/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
	ctx.on('request', (q) => { if (/announce-sheet-/.test(q.url())) ctx.pics.push(q.url().split('/').pop()); });
	await ctx.addInitScript((s) => { if (!sessionStorage.getItem('__in')) { sessionStorage.setItem('__in', '1'); for (const k in s) if (!localStorage.getItem(k)) localStorage.setItem(k, s[k]); } }, { 'uma-tools-ui': ui, ...store });
	return ctx;
}
async function open(ctx, file) {
	const page = await ctx.newPage();
	page.on('pageerror', (e) => ctx.errors.push(String(e)));
	await page.goto(server.base + '/' + file + '.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && document.documentElement.getAttribute('data-ui') === 'pc' ? UmaPc.newsShown : typeof uiNoticeOpen !== 'undefined' && !document.documentElement.hasAttribute('data-boot'), null, { timeout: 60000 });
	await page.waitForTimeout(1200);
	return page;
}
/** 出ている小窓の様子（無ければ null） */
const now = (page) => page.evaluate(async () => {
	const pc = document.documentElement.getAttribute('data-ui') === 'pc', d = pc ? UmaPc.shell.root.querySelector('#pop') : document.getElementById('ui-notice');
	if (d.hidden) return null;
	const b = d.getBoundingClientRect(), body = d.querySelector('.notice-body'), pics = [...body.querySelectorAll('.sn img')];
	await Promise.all(pics.map((i) => i.decode().catch(() => {})));
	return { kind: d.dataset.notice, tab: d.dataset.show, count: d.querySelector('.notice-pager-count').textContent, ok: d.querySelector('.notice-foot > button').textContent.trim(), heads: [...body.querySelectorAll('.sn h3')].map((e) => e.firstChild.textContent), only: body.querySelectorAll('.sn-only').length,
		links: [...body.querySelectorAll('.sn a')].map((a) => a.getAttribute('href')), pics: pics.map((i) => i.naturalWidth > 0 && !!i.alt), scroll: body.scrollHeight - body.clientHeight, wide: body.scrollWidth - body.clientWidth, inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, width: Math.round(b.width) };
});
const press = (page, sel) => page.evaluate((s) => (document.documentElement.getAttribute('data-ui') === 'pc' ? UmaPc.shell.root.querySelector('#pop ' + s) : document.querySelector('#ui-notice ' + s)).click(), sel);
const seen = (page) => page.evaluate((k) => localStorage.getItem(k), KEY);

async function shown(file, site, w, h, ui, scheme) {
	const N = `${site === 'new' ? '新しいサイト' : '今のサイト'} ${file} ${w}×${h} ${scheme === 'dark' ? '暗' : '明'} ${ui === 'new' ? '新しい画面' : '今の画面'}：`;
	const ctx = await context({ on: true, site, w, h, ui, scheme });
	let page = await open(ctx, file), s = await now(page);
	const want = await page.evaluate(() => UmaAnnounce.SHEET.items.map((i) => i.heading));
	check(!!s && s.kind === 'sheet' && s.count === '1 / 3' && s.ok === '閉じる' && JSON.stringify(s.heads) === JSON.stringify(want), N + '自動で開き、項目がデータの順に出る', s);
	check(!!s && JSON.stringify(s.links) === JSON.stringify(site === 'new' ? ['move.html'] : ['https://umasheet.oimo3841.workers.dev/', 'hikitsugi.html']) && s.only === (site === 'new' ? 0 : 1), N + 'リンクと「UmaSheet だけ」がサイトに合う', s && [s.links, s.only]);
	check(!!s && s.pics.length === 4 && s.pics.every(Boolean) && new Set(ctx.pics).size === 4 && ctx.pics.every((p) => p.includes('-' + (scheme || 'light') + '-')), N + '画は4枚で、見ている明るさの分だけを読む', ctx.pics);
	check(!!s && s.wide <= 0 && s.inside && (w < 900 || s.scroll <= 0), N + 'はみ出さない（PC はスクロールなし）', s);
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/${site}-${file}-${w}-${ui}-${scheme || 'light'}.png` });
	await press(page, '[data-notice-nav="older"]'); await page.waitForTimeout(200);
	s = await now(page);
	check(!!s && s.kind === 'newui' && s.width <= 560, N + '次のお知らせは、いつもの大きさ', s);
	await press(page, '[data-notice-nav="newer"]'); await press(page, '.notice-foot > button'); await page.waitForTimeout(200);
	check(await now(page) === null && !!(await seen(page)), N + '閉じると既読になる');
	await page.evaluate(() => (document.documentElement.getAttribute('data-ui') === 'pc' ? UmaPc.shell.root.querySelector('nav [data-pc="news"]').click() : openAnnounceFromMenu()));
	await press(page, '[data-tab="notice"]'); await page.waitForTimeout(200);
	s = await now(page);
	check(!!s && s.kind === 'sheet' && s.tab === 'notice', N + '「お知らせ」から、もう一度見られる', s);
	await press(page, '.notice-foot > button');
	await page.close();
	page = await open(ctx, file === 'special' ? 'exam' : 'special'); s = await now(page);
	check(!s || s.kind !== 'sheet', N + 'もう片方のツールでは繰り返さない', s);
	check(ctx.errors.length === 0, N + 'エラーなし', ctx.errors);
	await ctx.close();
}
async function off(file, ui, w) {
	const N = `案内の前 ${file} ${ui === 'new' ? '新しい画面' : '今の画面'}：`, ctx = await context({ on: false, site: 'old', w, h: 900, ui });
	const page = await open(ctx, file), s = await now(page);
	check(!!s && s.kind === 'newui' && s.count === '1 / 3' && ctx.pics.length === 0, N + '今までのお知らせのままで、画も読まない', s);
	await press(page, '.notice-foot > button');
	check(await seen(page) === null, N + '閉じても、出す前のお知らせを既読にしない');
	await ctx.close();
}
async function link(site, ui) {
	const ctx = await context({ on: true, site, w: 1400, h: 900, ui }), page = await open(ctx, 'special'), N = `${site === 'new' ? '新しいサイト' : '今のサイト'} ${ui === 'new' ? '新しい画面' : '今の画面'}：`;
	const a = (ui === 'new' ? page.locator('#pc-root #pop .sn a') : page.locator('#ui-notice .sn a')).last();
	if (site === 'old') {
		const [tab] = await Promise.all([ctx.waitForEvent('page'), a.click()]); await tab.waitForLoadState(); await page.waitForTimeout(300);
		check(/hikitsugi\.html$/.test(tab.url()) && await now(page) === null && !!(await seen(page)), N + '引き継ぎのページが別のタブで開き、お知らせは既読で閉じる', tab.url());
	} else {
		await a.click(); await page.waitForURL(/move\.html$/);
		check(!!(await seen(page)), N + '引き継ぎの画面へ移り、お知らせは既読になる');
	}
	await ctx.close();
}
try {
	const jobs = [
		() => shown('special', 'old', 1050, 755, 'old'), () => shown('exam', 'old', 1050, 755, 'new', 'dark'), () => shown('exam', 'old', 1400, 900, 'old', 'dark'), () => shown('special', 'old', 1400, 900, 'new'),
		() => shown('special', 'old', 390, 844, 'old', 'dark'), () => shown('exam', 'old', 360, 640, 'old'), () => shown('exam', 'new', 1400, 900, 'new'), () => shown('special', 'new', 390, 844, 'old'),
		() => off('special', 'old', 1400), () => off('exam', 'new', 1400), () => link('old', 'old'), () => link('old', 'new'), () => link('new', 'old'), () => link('new', 'new'),
	];
	for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map((f) => f()));
} finally { await browser.close(); await server.close(); lock.release && lock.release(); }
console.log(`OK ${ok} / NG ${ng}`);
process.exit(ng ? 1 : 0);
