// 新旧の画面が替わるときの演出（js/pc/switch-fx.js「帯がつながる」）の検査。使い方: node tests/pc/run-pc-switch-fx.mjs [--shots=出力フォルダ]
// 帯が本物の帯の場所から本物の帯の場所へつながること、押し直し・連打・Esc・用意が遅いとき・ファイルが無いときに崩れないことを見る。スクロールバーを出したブラウザで測る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-switch-fx.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer();
const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
async function open(file, w, h, o = {}) {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: o.dark ? 'dark' : 'light' });
	await ctx.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); } });
	if (o.block) await ctx.route(o.block, (r) => r.abort());
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.bridge && UmaPc.shell && UmaPc.shell.root, null, { timeout: 60000 });
	await page.evaluate(() => UmaPc.bridge.ready());
	await closeNews(page);
	if (!o.block) await page.waitForFunction(() => UmaPc.effect);
	if (o.long) await page.addStyleTag({ content: 'html:not([data-ui]) body { min-height: 300vh !important; }' });
	return { ctx, page, errors };
}
const press = (page) => page.evaluate(() => document.getElementById('pc-switch').shadowRoot.querySelector('button').click());
const idle = (page) => page.waitForFunction(() => !UmaPc.effect.busy() && !document.documentElement.hasAttribute('data-ui-fx'), null, { timeout: 20000 });
const clean = (page) => page.evaluate(() => !document.getElementById('uma-fx-band') && !document.getElementById('uma-fx-rail') && !document.documentElement.hasAttribute('data-ui-fx'));
const real = (page) => page.evaluate(() => {
	if (UmaPc.form() === 'pc') { const q = (s) => UmaPc.shells.pc.root.querySelector(s), t = q('.u-topbar').getBoundingClientRect(), p = q('.u-ptbar'); return { x: 0, y: 0, w: t.right, h: (p || q('.u-topbar')).getBoundingClientRect().bottom, color: getComputedStyle(q('.u-topbar')).backgroundColor }; }
	const e = document.querySelector('.app .hd') || document.querySelector('header'), r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, color: getComputedStyle(e).backgroundColor };
});
const near = (a, b) => a && b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) < 0.6) && a.color === b.color;
try {
	for (const [name, file] of [['UmaStar', 'special.html'], ['UmaExam', 'exam.html'], ['Deck', 'deck-alpha.html']]) for (const dark of [false, true]) for (const [w, h] of [[1200, 800], [1440, 900], [2560, 1300]]) {
		const tag = `${name} ${w} ${dark ? '暗' : '明'}`, { ctx, page, errors } = await open(file, w, h, { dark, long: name !== 'Deck' });
		for (const dir of ['行き先が今の画面', '行き先が新しい画面']) {
			await page.waitForTimeout(300);
			const from = await real(page);
			// 1コマずつ止めて撮るため、動き始めたらすぐ止める
			const frames = await page.evaluate(async (stop) => {
				const btn = document.getElementById('pc-switch').shadowRoot.querySelector('button');
				btn.click();
				const t0 = performance.now();
				const list = () => document.getAnimations().filter((a) => a.effect && (a.effect.pseudoElement || '').startsWith('::view-transition'));
				while (!list().length && performance.now() - t0 < 15000) await new Promise((r) => requestAnimationFrame(r));
				const n = list().length;
				if (stop) list().forEach((a) => a.pause());
				window.__list = list;
				return n;
			}, !!shots && !dark && w === 1440);
			check(frames >= 6, `${tag} ${dir}：演出が動く`, frames);
			if (shots && !dark && w === 1440) {
				fs.mkdirSync(shots, { recursive: true });
				for (const t of [0, 60, 120, 180, 240, 320, 400, 455]) {
					await page.evaluate((x) => window.__list().forEach((a) => { a.currentTime = x; }), t);
					await page.screenshot({ path: path.join(shots, `${name}-${dir.includes('今') ? 'old' : 'new'}-${String(t).padStart(3, '0')}.png`) });
				}
				await page.evaluate(() => window.__list().forEach((a) => a.play()));
			}
			await idle(page);
			const to = await real(page), last = await page.evaluate(() => ({ from: UmaPc.effect.last.from, to: UmaPc.effect.last.to }));
			check(near(last.from, from) && near(last.to, to), `${tag} ${dir}：本物の帯の場所・大きさ・色から、本物の帯の場所・大きさ・色へつながる`, { last, from, to });
			check(await clean(page), `${tag} ${dir}：終わったら、測るための部品が残らない`);
		}
		check(errors.length === 0, tag + '：エラー0', errors);
		await ctx.close();
	}
	for (const [name, file] of [['UmaStar', 'special.html'], ['Deck', 'deck-alpha.html']]) {
		const { ctx, page, errors } = await open(file, 1440, 900, { long: name === 'UmaStar' });
		const start = async () => { await press(page); await page.waitForFunction(() => UmaPc.effect.busy(), null, { timeout: 15000 }); await page.waitForTimeout(80); };
		const quick = async (how, label, want) => {
			const t0 = Date.now();
			await how();
			await idle(page);
			check(Date.now() - t0 < 1500 && await clean(page) && await page.evaluate(() => UmaPc.form()) === want && await page.evaluate(() => document.getElementById('pc-switch').shadowRoot.querySelector('button').getAttribute('aria-checked')) === String(want === 'pc'), `${name}：${label}`, [Date.now() - t0, await page.evaluate(() => UmaPc.form())]);
		};
		await start();
		const at = await page.evaluate(() => { const r = document.getElementById('pc-switch').shadowRoot.querySelector('button').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
		await quick(() => page.mouse.click(at[0], at[1]), '途中でもう一度押すと、飛ばして今の画面になる', '');
		await start();
		await quick(() => page.keyboard.press('Escape'), '途中で Esc を押すと、飛ばして新しい画面になる', 'pc');
		for (let i = 0; i < 9; i++) { await press(page); await page.waitForTimeout(i % 3 ? 40 : 330); }
		await page.waitForTimeout(2500);
		await idle(page);
		check(await clean(page) && await page.evaluate(() => { const on = document.getElementById('pc-switch').shadowRoot.querySelector('button').getAttribute('aria-checked') === 'true'; return on === (UmaPc.form() === 'pc') && on === (localStorage.getItem('uma-tools-ui') !== 'old'); }), name + '：9回つづけて押しても、つまみ・画面・覚えた選びが合う');
		if (await page.evaluate(() => UmaPc.form()) !== 'pc') { await press(page); await page.waitForTimeout(1500); await idle(page); }
		// 今の画面を送ってから、新しい画面へ
		if (name === 'UmaStar') {
			await press(page); await page.waitForTimeout(1200); await idle(page);
			await page.evaluate(() => window.scrollTo(0, 500));
			await press(page); await page.waitForTimeout(1200); await idle(page);
			const last = await page.evaluate(() => UmaPc.effect.last.from);
			check(last.y >= -last.h && last.y <= 0 && await clean(page), name + '：今の画面を下へ送ってあっても、帯がすぐ上から出る', last);
		}
		// 用意に2秒かかるとき
		await page.evaluate(() => { const b = UmaPc.bridge, f = b.showOld; b.showOld = async function () { await new Promise((r) => setTimeout(r, 2000)); return f.apply(b, arguments); }; });
		await press(page);
		await page.waitForTimeout(3500);
		await idle(page);
		check(await page.evaluate(() => UmaPc.form()) === '' && await clean(page), name + '：用意に2秒かかっても、替わって終わる');
		check(errors.length === 0, name + '：エラー0', errors);
		await ctx.close();
	}
	// 今の画面で開いて、初めて押したとき。動き出す前に新しい画面が見えると、替わったように見えない
	for (const [name, file, box] of [['UmaStar', 'special.html', '#us-board'], ['UmaExam', 'exam.html', '#screen'], ['Deck', 'deck-alpha.html', '#screen']]) {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		await ctx.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'old'); } });
		const page = await ctx.newPage(), errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		await page.goto(server.base + '/' + file, { waitUntil: 'load' });
		await page.waitForFunction(() => window.UmaPc && UmaPc.effect && document.getElementById('pc-switch'));
		await page.waitForTimeout(1500);
		if (name !== 'Deck') await page.evaluate(() => closeUiNotice());   // 今の画面のお知らせ
		/** 押してから終わるまでを1コマずつ見る。early＝動き出す前に新しい画面が見えたコマの数、late＝動いているあいだの中身の描き直しの数 */
		const watch = (q) => page.evaluate((q) => new Promise((ok) => {
			const root = document.documentElement, r = { early: 0, late: 0, text: 0 }, t0 = performance.now();
			let ob = null;
			document.getElementById('pc-switch').shadowRoot.querySelector('button').click();
			(function look() {
				const h = document.getElementById('pc-root'), fx = root.hasAttribute('data-ui-fx');
				if (h && !fx && !ob && !UmaPc.form() && h.getClientRects().length && getComputedStyle(h).visibility === 'visible') r.early++;
				const on = document.getAnimations().some((a) => a.effect && (a.effect.pseudoElement || '').startsWith('::view-transition'));
				if (on && !ob) {
					const el = UmaPc.shell.root.querySelector(q);
					r.text = el ? el.textContent.trim().length : 0;
					(ob = new MutationObserver((l) => { if (UmaPc.effect.busy()) r.late += l.length; })).observe(UmaPc.shell.root.querySelector('#screen'), { subtree: true, childList: true });
				}
				if ((ob && !on && !fx) || performance.now() - t0 > 15000) { if (ob) ob.disconnect(); r.form = UmaPc.form(); ok(r); } else requestAnimationFrame(look);
			})();
		}), q);
		const one = await watch(box);
		check(one.early === 0 && one.form === 'pc', name + ' 初めて押したとき：動き出す前に、新しい画面が見えない', one);
		check(one.text > 0, name + ' 初めて押したとき：中身のある画面へ動く', one);
		await page.waitForTimeout(1500);
		await press(page); await page.waitForTimeout(1500); await idle(page);
		const two = await watch(box);
		check(two.early === 0 && two.text > 0 && two.form === 'pc', name + ' 2回目：動き出す前に見えず、中身のある画面へ動く', two);
		if (name === 'UmaStar') check(one.late === 0 && two.late === 0, name + '：動いているあいだは、中身を描き直さない（コマが飛ぶため）', { one, two });
		check(errors.length === 0, name + ' 初めて押したとき：エラー0', errors);
		await ctx.close();
	}
	{
		const { ctx, page } = await open('special.html', 1440, 900, { block: '**/switch-fx.js*' });
		await press(page);
		await page.waitForTimeout(900);
		check(await page.evaluate(() => UmaPc.form() === '' && !UmaPc.effect), '演出のファイルが読めなくても、画面は替わる');
		await ctx.close();
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`\nOK ${ok} / NG ${ng}\n=== 総合: ${ng ? 'NG' : 'OK'} ===`);
process.exitCode = ng ? 1 : 0;
