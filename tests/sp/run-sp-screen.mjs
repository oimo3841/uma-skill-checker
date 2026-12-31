// スマホの新しい画面の枠の、画面の検査（3ページの入口だけ）。使い方: node tests/sp/run-sp-screen.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る（同時に1本だけ）。中身の画面の検査は、計算をブラウザなし（tests/pc/run-pc-tests.mjs）へ寄せ、ここには増やさない。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from '../pc/lib/news.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/sp/run-sp-screen.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const PAGES = [['UmaStar', 'special.html', '.step-tabs'], ['UmaExam', 'exam.html', '.step-tabs'], ['Deck', 'deck-alpha.html', '#app']];
const SIZES = [[844, 390], [390, 844], [768, 1024], [820, 1180], [1180, 820], [1199, 800], [1200, 800], [1366, 1024], [1024, 1366], [600, 960], [960, 600], [360, 640], [390, 844]];
const server = await startServer();
const browser = await chromium.launch();
const wait = (p, ms) => p.waitForTimeout(ms);

/** trial: 入にする印（'pc'・'sp'）。ui: 選んだ画面 */
async function open(file, w, h, o = {}) {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, colorScheme: o.dark ? 'dark' : 'light', reducedMotion: o.still ? 'reduce' : 'no-preference' });
	const store = Object.assign({}, ...(o.trial || []).map((k) => ({ ['uma-' + k + ':trial']: 'on' })), o.ui ? { 'uma-tools-ui': o.ui } : {});
	await ctx.addInitScript((s) => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); for (const k in s) localStorage.setItem(k, s[k]); } }, store);
	if (o.block) await ctx.route(o.block, (r) => r.abort());
	const page = await ctx.newPage(), errors = [], reqs = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	page.on('request', (r) => { if (r.url().startsWith(server.base)) reqs.push(r.url().slice(server.base.length)); });
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	return { ctx, page, errors, reqs };
}
const ready = async (page) => { await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.bridge && document.getElementById('sp-root').style.visibility !== 'hidden'); await page.evaluate(() => UmaPc.bridge.ready()); await closeNews(page); await wait(page, 150); };
const state = (page, sel) => page.evaluate((s) => {
	const on = (id) => { const h = document.getElementById(id); return !!h && getComputedStyle(h).display !== 'none' && h.getBoundingClientRect().width === innerWidth && h.getBoundingClientRect().height === innerHeight; };
	const old = document.querySelector(s);
	return { ui: document.documentElement.getAttribute('data-ui') || '', sp: on('sp-root'), pc: on('pc-root'), old: !!old && old.getBoundingClientRect().height > 0, over: document.documentElement.scrollWidth - innerWidth };
}, sel);
const sp = (page, q) => page.locator('#sp-root').locator(q);
const shot = async (page, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
const popOpen = (page) => page.evaluate(() => !UmaPc.shells.sp.root.querySelector('#pop').hidden);
const usesNew = (r) => /\/(js|css)\/(pc|sp)\//.test(r);

try {
	for (const [name, file, sel] of PAGES) {
		const deck = name === 'Deck';
		{
			const { ctx, page, errors, reqs } = await open(file, 390, 844, { ui: 'new' });
			await wait(page, 500);
			const s = await state(page, sel);
			check(!reqs.some(usesNew) && s.ui === '' && s.old && await page.evaluate(() => !window.UMA_PC_ENTRY && !document.getElementById('pc-switch')) && !errors.length, name + '：両方の印が off なら、足したファイルを1つも読まず、今の画面のまま', [s, errors]);
			await ctx.close();
		}
		{
			const { ctx, page, errors, reqs } = await open(file, 390, 844, { trial: ['pc'] });
			await wait(page, 500);
			check(!reqs.some(usesNew) && (await state(page, sel)).ui === '' && !errors.length, name + '：PC版の印だけ入なら、390px は今の画面のまま');
			await ctx.close();
		}
		{
			const { ctx, page, errors, reqs } = await open(file, 1280, 800, { trial: ['sp'], ui: 'new' });
			await wait(page, 500);
			check(!reqs.some(usesNew) && (await state(page, sel)).ui === '' && !errors.length, name + '：スマホ版の印だけ入なら、1280px は今の画面のまま');
			await page.setViewportSize({ width: 390, height: 844 });
			await page.waitForFunction(() => document.documentElement.getAttribute('data-ui') === 'sp');
			check(!reqs.some((r) => /\/js\/pc\/(umastar|exam|import|deck)\/main/.test(r)), name + '：スマホ版は、PC版の画面のファイルを読まない');
			await ctx.close();
		}
		// 13の大きさで入れ替わる
		{
			const { ctx, page, errors } = await open(file, 390, 844, { trial: ['pc', 'sp'] });
			if (!deck) { await ready(page); await shot(page, name + '-390'); } else await page.waitForFunction(() => window.__deckAlpha);
			const bad = [];
			for (const [w, h] of SIZES) {
				await page.setViewportSize({ width: w, height: h });
				const want = w >= 1200 ? 'pc' : 'sp';
				await page.waitForFunction((x) => document.documentElement.getAttribute('data-ui') === x && window.UmaPc && (x !== 'pc' || UmaPc.shells.pc.root), want, { timeout: 20000 }).catch(() => {});
				await wait(page, 250);
				const s = await state(page, sel);
				const cols = deck || want === 'pc' ? null : await page.evaluate(() => UmaPc.shells.sp.size());
				const good = s.ui === want && s.pc === (want === 'pc') && s.sp === (want === 'sp' && !deck) && s.old === (want === 'sp' && deck) && s.over <= 0 && (!cols || (cols.cols === Math.max(2, Math.min(6, Math.floor(w / 180))) && cols.low === h < 480));
				if (!good) bad.push([w + 'x' + h, s, cols]);
			}
			check(bad.length === 0, name + '：13の大きさで、1200px を境に PC版とスマホ版が入れ替わり、横にはみ出さない', bad);
			check(errors.length === 0, name + '：入れ替えてもエラー0', errors);
			await ctx.close();
		}
		// 新旧
		{
			const { ctx, page, errors } = await open(file, 390, 844, { trial: ['pc', 'sp'], ui: 'old' });
			await page.waitForFunction(() => window.UmaPc && document.readyState === 'complete');
			await wait(page, 400);
			await page.evaluate(() => { const b = document.getElementById('ui-notice-ok'); if (b && !document.getElementById('ui-notice').hidden) b.click(); });
			check((await state(page, sel)).old, name + '：前の画面を選んだ端末は、スマホの幅でも前の画面');
			if (!deck) {
				await wait(page, 300);
				await shot(page, name + '-390-old');
				await page.locator('#pc-switch button').tap();
				await ready(page);
				check((await state(page, sel)).sp, name + '：前の画面のいちばん上の切り替えで、新しい画面へ');
				// 画面の側は、読み取りの有無に合わせて印を書き直す。ここでは印だけを見るので、書き直しを止めておく
				await page.evaluate(() => { UmaPc.lockSwitch(true); window.__lock = UmaPc.lockSwitch; UmaPc.lockSwitch = () => {}; });
				await sp(page, '.sp-hd .u-switch').tap({ force: true });
				await wait(page, 200);
				check((await state(page, sel)).sp && await sp(page, '.sp-hd .u-switch').getAttribute('aria-disabled') === 'true', name + '：止めているあいだは、切り替えが灰で、押しても変わらない');
				await page.evaluate(() => { UmaPc.lockSwitch = window.__lock; UmaPc.lockSwitch(false); });
				await sp(page, '.sp-hd .u-switch').tap();
			} else {
				await page.evaluate(() => UmaPc.choose('new'));
				check((await state(page, sel)).ui === 'sp' && (await state(page, sel)).old, 'Deck：スマホ版は、今の画面の要素のまま印だけが付く');
				await page.evaluate(() => UmaPc.choose('old'));
			}
			await page.waitForFunction(() => !document.documentElement.hasAttribute('data-ui'));
			await wait(page, 200);
			check((await state(page, sel)).old && await page.evaluate(() => localStorage.getItem('uma-tools-ui')) === 'old', name + '：前の画面へ戻り、選びを覚える');
			await page.setViewportSize({ width: 1280, height: 800 });
			await wait(page, 500);
			check((await state(page, sel)).ui === '' && await page.evaluate(() => { const r = document.getElementById('pc-switch').getBoundingClientRect(); return r.top === 6 && innerWidth - r.right >= 10 && innerWidth - r.right < 30; }), name + '：広げても前の画面のまま。切り替えは右上の端に移る');
			check(errors.length === 0, name + '：新旧を行き来してもエラー0', errors);
			await ctx.close();
		}
		// PC版から始めて狭める（Deck は、止めておいた今の画面の JS をここで読む）
		{
			const { ctx, page, errors } = await open(file, 1280, 800, { trial: ['pc', 'sp'] });
			await page.waitForFunction(() => window.UmaPc && UmaPc.shells.pc && UmaPc.shells.pc.root && UmaPc.bridge);
			await page.evaluate(() => UmaPc.bridge.ready());
			await page.setViewportSize({ width: 390, height: 844 });
			if (deck) await page.waitForFunction(() => window.__deckAlpha && document.documentElement.getAttribute('data-ui') === 'sp');
			else await ready(page);
			await wait(page, 300);
			const s = await state(page, sel);
			check(s.ui === 'sp' && (deck ? s.old : s.sp) && !s.pc && !errors.length, name + '：PC版から始めて狭めても、スマホ版が動く', [s, errors]);
			await ctx.close();
		}
		if (deck) continue;
		// 読めないとき・暗い画面
		{
			const { ctx, page } = await open(file, 390, 844, { trial: ['sp'], block: /\/js\/sp\/shell\.js/ });
			await wait(page, 1200);
			check((await state(page, sel)).old, name + '：スマホ版のファイルが読めないときは、今の画面が動く');
			await ctx.close();
		}
		{
			const { ctx, page, errors } = await open(file, 844, 390, { trial: ['sp'], dark: true });
			await ready(page);
			check(await page.evaluate(() => { const r = UmaPc.shells.sp.root; return r.querySelector('.pc').classList.contains('dark') && getComputedStyle(r.querySelector('.sp-hd')).display === 'none'; }) && !errors.length, name + '：低い画面では上の行を出さない。暗い画面の色になる', errors);
			await page.evaluate(() => UmaPc.shells.sp.openMenu((box) => { box.textContent = '画面の分'; }));
			await wait(page, 150);
			check(await sp(page, '#pop [data-sp="old"]').count() === 1, name + '：低い画面のメニューに、新旧の切り替えがある');
			await shot(page, name + '-844-menu');
			await ctx.close();
		}
	}

	/* ---- 「戻る」・知らせ・横めくり（UmaStar の枠で見る） ---- */
	const { ctx, page, errors } = await open('special.html', 390, 844, { trial: ['sp'] });
	await ready(page);
	const len = () => page.evaluate(() => [history.length, !!(history.state && history.state.umaSp)]);
	const url = page.url();
	await sp(page, '.sp-tool').tap();
	await wait(page, 200);
	await shot(page, 'UmaStar-390-menu');
	check(await popOpen(page) && (await len())[1], '左上のツール名でメニューが開き、「戻る」の印が1つ積まれる');
	await page.goBack();
	await wait(page, 200);
	check(!(await popOpen(page)) && page.url() === url && !(await len())[1], '「戻る」で小窓だけが閉じ、ページは移らない');
	await page.evaluate(() => { const s = UmaPc.shells.sp; s.openPop('1', (b) => { b.textContent = '1'; }); });
	await wait(page, 100);
	const n0 = (await len())[0];
	await page.evaluate(() => { const s = UmaPc.shells.sp; s.openPop('2', (b) => { b.textContent = '2'; }); s.closePop(); s.openPop('3', (b) => { b.textContent = '3'; }); });
	await wait(page, 400);
	check(await popOpen(page) && await sp(page, '.pc-pop-body').innerText() === '3' && (await len())[0] === n0, '小窓を続けて開き直しても、閉じず、印も増えない');
	await sp(page, '#pop .x').tap();
	await page.evaluate(() => new Promise((r) => setTimeout(() => { UmaPc.shells.sp.openPop('4', (b) => { b.textContent = '4'; }); r(); }, 1)));
	await wait(page, 400);
	check(await popOpen(page) && (await len())[1], '✕ で閉じた直後に別の小窓を開いても、開いたまま');
	// 知らせは小窓に重ならない
	for (const [w, h] of [[390, 844], [360, 640], [844, 390], [320, 568]]) {
		await page.setViewportSize({ width: w, height: h });
		await wait(page, 150);
		const r = await page.evaluate(() => { const s = UmaPc.shells.sp; s.openPop('長い中身', (b) => { b.innerHTML = '<p>行</p>'.repeat(80); }); s.toast('スキルを12つ足しました。すでに入っているスキルは足していません', { action: '元に戻す', onAction() {} }); const t = s.root.querySelector('#toast').getBoundingClientRect(), p = s.root.querySelector('#pop').getBoundingClientRect(); return [t.top, t.bottom, p.top, t.left, innerWidth - t.right, s.root.querySelector('#toast button').getClientRects().length === 1 && [...s.root.querySelectorAll('#toast button')].every((b) => { const g = document.createRange(); g.selectNodeContents(b); const q = g.getBoundingClientRect(), o = b.getBoundingClientRect(); return q.top >= o.top && q.bottom <= o.bottom && q.left >= o.left && q.right <= o.right; })]; });
		check(r[5], `${w}×${h}：知らせの「元に戻す」の字が、ボタンからはみ出さない`, r);
		check(r[0] >= 0 && r[1] <= r[2] && r[3] >= 0 && r[4] >= 0, `${w}×${h}：小窓が開いているあいだの知らせが、小窓に重ならない`, r);
		if (w === 390) await shot(page, 'UmaStar-390-toast');
	}
	await page.evaluate(() => UmaPc.shells.sp.closePop());
	await page.setViewportSize({ width: 390, height: 844 });
	await wait(page, 300);
	// 字を入れているあいだは、高さが変わっても描き直さない
	const kb = await page.evaluate(async () => {
		const s = UmaPc.shells.sp, body = s.root.querySelector('.pc-body') || s.root.querySelector('#screen'), i = document.createElement('input'), seen = [];
		const real = s.size().h; body.appendChild(i); i.focus();
		const own = Object.getOwnPropertyDescriptor(window, 'innerHeight'); Object.defineProperty(window, 'innerHeight', { value: 420, configurable: true }); window.dispatchEvent(new Event('resize')); seen.push(s.size().h === real);
		i.blur(); await new Promise((r) => setTimeout(r, 400)); seen.push(s.size().h === 420 && s.size().low);
		Object.defineProperty(window, 'innerHeight', own); window.dispatchEvent(new Event('resize')); seen.push(s.size().h === real); i.remove(); return seen;
	});
	check(kb.every(Boolean), '字を入れているあいだは大きさを変えず、終わったら1回合わせる', kb);
	// 横めくり
	await page.evaluate(() => {
		const s = UmaPc.shells.sp, place = document.createElement('div');
		place.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column';
		s.root.querySelector('#screen').appendChild(place);
		window.__log = []; window.__taps = [];
		window.__p = UmaPc.makePager(place, (i, n) => __log.push([i, n]));
		place.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) __taps.push(b.dataset.id); });
		window.__fill = (per) => { const a = []; for (let i = 0; i < 40; i += per) a.push(Array.from({ length: Math.min(per, 40 - i) }, (x, k) => '<button type="button" data-id="s' + (i + k) + '" style="display:block;width:100%;height:32px">' + (i + k) + '</button>').join('')); __p.set(a, 'a'); };
		__fill(10);
	});
	const cdp = await ctx.newCDPSession(page);
	const swipe = async (x0, x1, y = 400, dy = 0) => {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
		for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 12, y: y + dy * i / 12 }] }); await wait(page, 16); }
		await wait(page, 400);   // 止めずに離すと、画面なしの Chromium はめくりの途中で止まったままになることがある
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await settle();
	};
	// めくりが止まるまで待つ（400ms 動かなければ止まったとみなす。長くても5秒）
	const settle = () => page.evaluate(() => new Promise((r) => { const t0 = performance.now(); let x = -1, t = t0; const f = () => { const n = performance.now(); if (__p.el.scrollLeft !== x) { x = __p.el.scrollLeft; t = n; } if (n - t > 400 || n - t0 > 5000) r(); else setTimeout(f, 30); }; f(); }));
	const at = () => page.evaluate(() => [__p.index(), Math.round(__p.el.scrollLeft / __p.el.clientWidth), history.length].join());
	const h0 = (await page.evaluate(() => history.length));
	check(await at() === '0,0,' + h0, '横めくり：はじめは1ページめ');
	await swipe(300, 80); const a1 = await at(); await swipe(80, 300); const a2 = await at();
	check(a1 === '1,1,' + h0 && a2 === '0,0,' + h0, 'まん中のなぞりで次・前へ。「戻る」の履歴は増えない', [a1, a2]);
	await swipe(300, 80); await swipe(6, 250); const e1 = await at(); await swipe(384, 120); const e2 = await at();
	check(e1 === '1,1,' + h0 && e2 === e1, '左右の端（6px）から始めたなぞりでは、めくれない', [e1, e2]);
	await page.evaluate(() => { __taps.length = 0; });
	const y = await page.evaluate(() => __p.el.getBoundingClientRect().top + 16);
	await page.touchscreen.tap(8, y); await page.touchscreen.tap(382, y + 32);
	check((await page.evaluate(() => __taps.join())) === 's10,s11', '端の帯の下のボタンも、1回の押しで1回だけ効く', await page.evaluate(() => __taps));
	await page.evaluate(() => { __fill(5); });
	check(await at() === '2,2,' + h0, '入れ直しても、見ていた先頭のもの（s10）があるページに戻る', await at());
	await page.setViewportSize({ width: 768, height: 1024 }); await wait(page, 300);
	check(await at() === '2,2,' + h0, '幅が変わっても、同じページのまま', await at());
	await page.evaluate(() => __p.step(1)); await settle(); const s1 = await at(); await page.evaluate(() => __p.go(99)); await settle();
	check(s1 === '3,3,' + h0 && await at() === '7,7,' + h0, 'ボタンの step・go でめくれ、終わりで止まる', [s1, await at()]);
	check(errors.length === 0, '枠の操作でエラー0', errors);
	await ctx.close();
	{
		const o = await open('special.html', 390, 844, { trial: ['sp'], still: true });
		await ready(o.page);
		check(await o.page.evaluate(() => { const d = document.createElement('div'); d.style.height = '200px'; UmaPc.shells.sp.root.querySelector('#screen').appendChild(d); const p = UmaPc.makePager(d); p.el.style.height = '200px'; p.set(['a', 'b', 'c']); p.go(2); return Math.round(p.el.scrollLeft / p.el.clientWidth) === 2; }), '「動きを減らす」の設定では、動きなしで切り替わる');
		await o.ctx.close();
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
