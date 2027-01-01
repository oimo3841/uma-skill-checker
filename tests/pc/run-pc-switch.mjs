// 新旧の切り替え（「新しい画面」のつまみ）の検査。使い方: node tests/pc/run-pc-switch.mjs [--shots=出力フォルダ]
// 切り替えのあいだの全部のコマで、枠・字・つまみの筒の場所と色が動かないこと、つまみがすべること、演出を呼ぶ順を見る。
// スクロールバーを出したブラウザで測る（隠すと、今の画面にだけバーが出ることによるずれが見えない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-switch.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const PAGES = [['UmaStar', 'special.html'], ['UmaExam', 'exam.html'], ['Deck', 'deck-alpha.html']];
const server = await startServer();
const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });

async function open(file, w, h, o = {}) {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: !!o.mobile, hasTouch: !!o.mobile, colorScheme: o.dark ? 'dark' : 'light', reducedMotion: o.still ? 'reduce' : 'no-preference' });
	await ctx.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); localStorage.setItem('uma-sp:trial', 'on'); } });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	const deckSp = file.startsWith('deck') && w < 1200;
	await page.waitForFunction((d) => window.UmaPc && (d ? document.getElementById('spSwitch') : UmaPc.bridge && UmaPc.shell && UmaPc.shell.root), deckSp, { timeout: 30000 });
	if (!deckSp) await page.evaluate(() => UmaPc.bridge.ready());
	if (!deckSp) await closeNews(page);
	if (o.long) await page.addStyleTag({ content: 'html:not([data-ui]) body { min-height: 300vh !important; }' });
	await page.evaluate(() => {
		/** いま見えている切り替えのボタン */
		window.__sw = () => {
			const all = [document.getElementById('spSwitch')];
			for (const id of ['pc-switch', 'sp-root']) { const h = document.getElementById(id); if (h) all.push(h.shadowRoot.querySelector(id === 'pc-switch' ? 'button' : '.sp-hd .u-switch')); }
			return all.filter((b) => b && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden');
		};
		window.__look = () => {
			const list = window.__sw();
			if (list.length !== 1) return { n: list.length };
			const b = list[0], i = b.querySelector('i'), s = b.querySelector('span'), c = getComputedStyle(b);
			const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 100) / 100).join(); };
			return { n: 1, box: R(b), text: R(s), tube: R(i), css: [c.backgroundColor, c.borderTopColor, c.color, c.fontFamily, c.fontSize, c.fontWeight, c.letterSpacing].join(' / '),
				x: new DOMMatrix(getComputedStyle(i, '::after').transform).m41, on: b.getAttribute('aria-checked'), right: innerWidth - b.getBoundingClientRect().right };
		};
		/** 押してから替わり終わるまで、1コマずつ控える */
		window.__press = async (again) => {
			const log = [], t0 = performance.now(), form = UmaPc.form();
			let run = true;
			const tick = () => { log.push(Object.assign(window.__look(), { t: Math.round(performance.now() - t0), form: UmaPc.form() })); if (run) requestAnimationFrame(tick); };
			log.push(Object.assign(window.__look(), { t: 0, form }));
			window.__sw()[0].click();
			requestAnimationFrame(tick);
			if (again) { await new Promise((r) => setTimeout(r, again)); window.__sw()[0].click(); }
			await UmaPc.choose(localStorage.getItem('uma-tools-ui'));
			await new Promise((r) => setTimeout(r, 500));
			run = false;
			return log;
		};
	});
	return { ctx, page, errors };
}
const uniq = (log, k) => [...new Set(log.map((f) => f[k]))];
const SIZES = [[1200, 800], [1440, 900], [1920, 1080], [2560, 1300], [900, 800], [390, 844], [390, 844, true], [360, 640, true]];

try {
	for (const [name, file] of PAGES) for (const dark of [false, true]) for (const [w, h, mobile] of SIZES) {
		const tag = `${name} ${w}${mobile ? '（スマホ）' : ''} ${dark ? '暗' : '明'}`;
		const { ctx, page, errors } = await open(file, w, h, { dark, mobile, long: dark && name !== 'Deck' });   // 暗のときは、今の画面を縦に長くして、かならずバーを出す
		await page.waitForTimeout(400);
		const away = await page.evaluate(() => window.__press());
		const barOld = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
		const over = await page.evaluate(() => { const r = window.__sw()[0].getBoundingClientRect(); return [...document.querySelectorAll('header button, header select, header h1, .hd button, .hd h1')].filter((b) => { const q = b.getBoundingClientRect(); return b.id !== 'spSwitch' && q.width > 0 && q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom; }).map((b) => b.id || b.className); });
		if (shots && !dark) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}-${w}${mobile ? 'm' : ''}-old.png`) }); }
		const back = await page.evaluate(() => window.__press());
		const overNew = await page.evaluate(() => { const b = window.__sw()[0], r = b.getBoundingClientRect(), root = b.getRootNode() === document ? document : (document.getElementById(UmaPc.form() + '-root') || {}).shadowRoot || document; return [...root.querySelectorAll('.u-topbar button, .u-topbar select, .hd button')].filter((x) => { const q = x.getBoundingClientRect(); return x !== b && x.id !== 'spSwitch' && q.width > 0 && q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom; }).map((x) => x.outerHTML.slice(0, 80)); });
		if (shots && !dark) await page.screenshot({ path: path.join(shots, `${name}-${w}${mobile ? 'm' : ''}-new.png`) });
		const all = away.concat(back);
		const same = ['n', 'box', 'text', 'tube', 'css', 'right'].map((k) => [k, uniq(all, k)]).filter(([, v]) => v.length !== 1);
		check(same.length === 0, tag + '：行きも帰りも、全部のコマで枠・字・筒の場所と大きさと色が同じ', same);
		check(away[0].form !== '' && away.at(-1).form === '' && back.at(-1).form !== '', tag + '：今の画面へ行き、新しい画面へ戻る');
		const mono = (log, dir) => log.every((f, i) => !i || (f.x - log[i - 1].x) * dir >= -0.01);
		const mid = (log) => log.filter((f) => f.x > 0.5 && f.x < 11.5).length;
		const before = (log) => log.filter((f) => f.form === log[0].form).at(-1).x;
		check(mono(away, -1) && mono(back, 1) && mid(away) >= 3 && mid(back) >= 3 && before(away) < 0.01 && before(back) > 11.99 && away.at(-1).x < 0.01 && back.at(-1).x > 11.99, tag + '：つまみが途中で戻らずにすべり、すべり終わってから画面が替わる', [away.map((f) => [f.t, f.x, f.form]), back.map((f) => [f.t, f.x, f.form])]);
		check(over.length === 0 && overNew.length === 0, tag + '：切り替えが見出しのボタンに重ならない', [over, overNew]);
		if (dark && name !== 'Deck' && !mobile) check(barOld > 0, tag + '：今の画面にスクロールバーが出た状態で測れている', barOld);
		check(errors.length === 0, tag + '：エラー0', errors);
		await ctx.close();
	}
	for (const [name, file] of PAGES) for (const w of [1440, 390]) {
		const tag = `${name} ${w}`;
		{
			const { ctx, page } = await open(file, w, 844, { still: true });
			await page.evaluate(() => { window.__fx = 0; UmaPc.effect = { busy: () => false, run: async (d, go) => { window.__fx++; await go(); } }; });
			const log = await page.evaluate(() => window.__press());
			check(log.every((f) => f.x === 0 || f.x === 12) && log.at(-1).form === '' && await page.evaluate(() => window.__fx) === 0, tag + '：「動きを減らす」では、すべらず、演出も呼ばずに替わる', uniq(log, 'x'));
			await ctx.close();
		}
		{
			const { ctx, page, errors } = await open(file, w, 844);
			const log = await page.evaluate(() => window.__press(80));
			check(log.at(-1).x === 12 && log.every((f) => f.form !== '') && uniq(log, 'box').length === 1, tag + '：すべっている途中でもう一度押すと、つまみが戻り、画面は替わらない', log.map((f) => [f.t, f.x, f.form]));
			await page.evaluate(() => {
				window.__o = [];
				UmaPc.effect = { busy: () => false, run: async (d, go) => { await new Promise((r) => setTimeout(r, 60)); window.__o.push('begin ' + d.from + '>' + d.to + ' ' + UmaPc.form()); await go(); window.__o.push('end ' + d.from + '>' + d.to + ' ' + UmaPc.form()); } };
			});
			await page.evaluate(() => window.__press());
			await page.evaluate(() => window.__press());
			const f = w === 390 ? 'sp' : 'pc';
			const want = [`begin ${f}> ${f}`, `end ${f}> `, `begin >${f} `, `end >${f} ${f}`];
			check(await page.evaluate(() => window.__o.join('|')) === want.join('|'), tag + '：演出は「始める → 画面が替わる → 終える」の順', await page.evaluate(() => window.__o));
			await page.evaluate(() => { UmaPc.effect = { busy: () => false, run: () => { throw new Error('ためし'); } }; });
			await page.evaluate(() => window.__press());
			check(await page.evaluate(() => UmaPc.form()) === '', tag + '：演出が失敗しても画面は替わる');
			await page.evaluate(() => { window.__o = []; UmaPc.effect = { busy: () => false, run: async (d, go) => { window.__o.push('x'); await go(); } }; });
			await page.setViewportSize({ width: w === 390 ? 1300 : 500, height: 844 });
			await page.waitForTimeout(400);
			check(await page.evaluate(() => window.__o.length) === 0, tag + '：窓の幅が変わっただけでは、演出を呼ばない');
			check(errors.every((e) => e.includes('ためし')), tag + '：エラー0', errors);
			await ctx.close();
		}
	}
} finally {
	await browser.close();
	await server.close();
	lock.release();
}
console.log(`\nOK ${ok} / NG ${ng}\n=== 総合: ${ng ? 'NG' : 'OK'} ===`);
process.exit(ng ? 1 : 0);
