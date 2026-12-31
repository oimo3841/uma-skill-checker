// 拡大した PC（窓の幅が 1199px 以下になる）の検査。使い方: node tests/pc/run-pc-zoom.mjs
// 幅 960 で開いた新しい画面が、幅 1200 の画面を 0.8 倍に縮めたものと同じ配置か（小窓・一覧・知らせの場所も）と、入口のボタン・狭すぎる窓・スマホを見る。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock } from '../visual/lib/lock.mjs';

const lock = acquireLock('run-pc-zoom');
if (!lock.ok) { console.error('ほかの検査が動いています'); process.exit(2); }
let ok = 0, ng = 0;
const check = (v, name, detail) => { if (v) ok++; else { ng++; console.log('[NG]', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 600)); } };
const server = await startServer(0), browser = await chromium.launch();
const TOOLS = [['UmaStar', 'special.html'], ['UmaExam', 'exam.html'], ['Deck', 'deck-alpha.html']];

async function open(file, w, h, o = {}) {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', ...o.ctx }), page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	await ctx.addInitScript(([ui, outer]) => {
		Object.defineProperty(window, 'outerWidth', { get: () => outer });
		localStorage.setItem('uma-pc:trial', 'on');
		if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', ui);
	}, [o.ui || 'new', o.outer || 1440]);
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	if ((o.ui || 'new') === 'new') await page.waitForFunction(() => window.UmaPc && UmaPc.shells.pc && UmaPc.shells.pc.root && UmaPc.shells.pc.root.querySelector('.u-topbar button'), null, { timeout: 20000 });
	await page.waitForTimeout(1200);
	for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); }
	await page.evaluate(() => { if (typeof closeUiNotice === 'function') closeUiNotice(); });
	return { ctx, page, errors };
}
const button = (page) => page.evaluate(() => {
	const w = document.getElementById('pc-switch');
	if (!w) return null;
	const b = w.shadowRoot.querySelector('button'), r = b.getBoundingClientRect(), n = w.shadowRoot.querySelector('.u-switch-note'), c = n && n.getBoundingClientRect();
	const top = (x, y) => document.elementFromPoint(x, y) === w;
	return { ui: document.documentElement.dataset.ui || '', x: r.x, y: r.y, w: r.width, h: r.height, seen: top(r.x + r.width / 2, r.y + r.height / 2), note: n && n.textContent, noteSeen: !!c && top(c.x + c.width / 2, c.y + c.height / 2), over: document.documentElement.scrollWidth - innerWidth };
});
/** 見えている部品の場所を、縮める前の値で */
const spots = (page) => page.evaluate(() => {
	const z = UmaPc.z, out = {};
	UmaPc.shells.pc.root.querySelectorAll('.u-topbar,.u-ptbar,.u-rail,#screen,.u-topbar button,.u-topbar select,#us-lu button,#us-board .gp,#us-sh,.u-panel,.u-list,#pop:not([hidden]),#us-dial:not([hidden]),.side,.d-cands,.d-plan').forEach((e, i) => {
		const r = e.getBoundingClientRect();
		if (r.width) out[i + ':' + (e.id || e.className || e.tagName)] = [r.x, r.y, r.width, r.height].map((v) => Math.round(v / z));
	});
	return out;
});
try {
	for (const [name, file] of TOOLS) {
		const a = await open(file, 960, 560), b = await open(file, 1200, 700);
		const same = async (label) => {
			await a.page.waitForTimeout(400);
			const [x, y] = [await spots(a.page), await spots(b.page)], ks = [...new Set([...Object.keys(x), ...Object.keys(y)])];
			const diff = ks.filter((k) => !x[k] || !y[k] || x[k].some((v, i) => Math.abs(v - y[k][i]) > 10));
			check(ks.length > 4 && !diff.length, `${name} ${label}：幅1200と同じ配置`, diff.slice(0, 4).map((k) => [k, x[k], y[k]]));
		};
		check(await a.page.evaluate(() => Math.abs(UmaPc.z - 0.8) < 0.001), name + '：0.8 倍に縮む');
		await same('はじめ');
		const tries = { UmaStar: ['[data-a="race"]', '.u-topbar-sel', '[data-a="use"].use', '[data-a="uma"]', '[data-a="plv"]'], UmaExam: ['.u-rail button'], Deck: ['[data-a="sets"]', '.d-sel', '[data-a="count"]'] }[name];
		for (const s of tries) {
			for (const p of [a.page, b.page]) await p.locator(s).first().click();
			await same(s + ' を押した');
			for (const p of [a.page, b.page]) { await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.mouse.move(2, 2); }
		}
		check(!a.errors.length, name + '：エラー0', a.errors);
		await a.ctx.close(); await b.ctx.close();

		for (const w of [1152, 960]) {
			const { ctx, page, errors } = await open(file, w, 560, { ui: 'old' }), r = await button(page);
			check(r && r.seen && r.over <= 0 && r.x > 0 && r.x + r.w <= w, `${name} ${w} 今の画面：ボタンが隠れずに出る`, r);
			const hit = await page.evaluate((q) => { const s = document.getElementById('pc-switch'); return [...document.querySelectorAll('header button, header a, .hd button, .hd a')].filter((e) => { const c = e.getBoundingClientRect(); return !s.contains(e) && c.width && e.checkVisibility() && c.left < q.x + q.w && c.right > q.x && c.top < q.y + q.h && c.bottom > q.y; }).map((e) => e.id || e.className); }, r);
			check(!hit.length, `${name} ${w} 今の画面：ほかのボタンと重ならない`, hit);
			await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2);
			await page.waitForFunction(() => document.documentElement.dataset.ui === 'pc', null, { timeout: 15000 }).catch(() => {});
			await page.waitForTimeout(600);
			const n = await button(page);
			check(n.ui === 'pc' && n.seen && n.x + n.w <= w, `${name} ${w}：押すと新しい画面になる`, n);
			await page.setViewportSize({ width: 600, height: 560 });
			await page.waitForTimeout(300);
			check((await button(page)).ui === 'pc', `${name}：窓を狭めても、ひとりでに前の画面へ戻らない`);
			check(!errors.length, `${name} ${w}：エラー0`, errors);
			await ctx.close();
		}
		const s = await open(file, 600, 700, { ui: 'old', outer: 620 }), q = await button(s.page);
		await s.page.mouse.click(q.x + q.w / 2, q.y + q.h / 2);
		await s.page.waitForTimeout(400);
		const r = await button(s.page);
		check(r.ui === '' && r.note === '窓を広げるか、拡大率を下げると使えます。' && r.noteSeen, name + ' 狭すぎる窓：替えずに、短い知らせが見える', r);
		await s.ctx.close();
		const t = await open(file, 390, 844, { ui: 'old', ctx: { hasTouch: true, isMobile: true } });
		check(!(await button(t.page)), name + ' スマホ：何も足さない');
		await t.ctx.close();
	}
	const { ctx, page } = await open('special.html', 1440, 800);
	await page.locator('[data-a="add"]').first().click();
	await page.locator('#us-q').fill('コーナー');
	for (const w of [960, 700, 1440]) {
		await page.setViewportSize({ width: w, height: 560 });
		await page.waitForTimeout(300);
		check(await page.locator('#us-q').inputValue() === 'コーナー', `UmaStar 窓を ${w} に変えても、入れた字が残る`);
	}
	await ctx.close();
} catch (e) { ng++; console.log('[NG] 途中で止まった', e); }
await browser.close();
lock.release();
console.log(`OK ${ok} / NG ${ng}`);
console.log(ng ? '=== 総合: NG ===' : '=== 総合: OK ===');
process.exit(ng ? 1 : 0);
