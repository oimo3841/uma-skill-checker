// 左の列の「静止画」「動画」（3ツール共通）の検査。使い方: node tests/pc/run-pc-capture-rail.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-capture-rail.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer();
const browser = await chromium.launch();
const TOOLS = [['UmaStar', 'special.html'], ['UmaExam', 'exam.html'], ['Deck', 'deck-alpha.html']];
try {
	for (const [w, h] of [[1440, 900], [1200, 641]]) for (const dark of [false, true]) {
		let first = null;
		for (const [name, file] of TOOLS) {
			const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light' });
			// 枠ができた瞬間からの、ボタンの場所の変わり方
			await ctx.addInitScript(() => {
				localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new');
				window.__at = [];
				(function tick() { const p = document.getElementById('pc-root'), r = p && p.style.visibility !== 'hidden' && p.shadowRoot && [...p.shadowRoot.querySelectorAll('#rail button')].map((b) => { const c = b.getBoundingClientRect(); return [c.x, c.y, c.width, c.height]; }); if (r) { const s = JSON.stringify(r); if (window.__at[window.__at.length - 1] !== s) window.__at.push(s); } requestAnimationFrame(tick); })();
			});
			const page = await ctx.newPage(), errors = [], tag = `${name} ${w}×${h} ${dark ? '暗' : '明'}`;
			page.on('pageerror', (e) => errors.push(String(e)));
			page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
			await page.goto(server.base + '/' + file, { waitUntil: 'load' });
			await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#rail button, .xops .xkind'), null, { timeout: 60000 });
			await page.evaluate(() => UmaPc.bridge.ready());
			await closeNews(page);
			await page.waitForTimeout(700);
			const R = (q) => page.locator('#pc-root').locator(q);
			const s = await page.evaluate(() => {
				const q = (x) => UmaPc.shell.root.querySelector(x), r = (e) => { const c = e.getBoundingClientRect(); return [c.x, c.y, c.width, c.height]; };
				return { at: window.__at, btn: [...UmaPc.shell.root.querySelectorAll('#rail button')].map(r), news: r(q('[data-pc="news"]')), theme: r(q('[data-pc="theme"]')), h: innerHeight, text: [...UmaPc.shell.root.querySelectorAll('#rail button')].map((b) => b.textContent.trim()) };
			});
			// UmaExam は取り込みのボタンが左の列にあるので、帯には出さない
			if (name === 'UmaExam') { check(s.text.length === 0, tag + '：帯に取り込みのボタンは無い', s); check(errors.length === 0, tag + '：エラー0', errors); await ctx.close(); continue; }
			check(same(s.text, ['静止画', '動画']) && s.at.length === 1, tag + '：はじめから2つ出ていて、途中で動かない', s);
			if (!first) first = s.btn; else check(same(first, s.btn), tag + '：UmaStar と同じ場所・大きさ', [first, s.btn]);
			check(s.btn[1][1] + s.btn[1][3] < s.news[1] && s.theme[1] + s.theme[3] <= s.h, tag + '：お知らせ・明暗と重ならない', s);
			if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}-${w}-${dark ? 'dark' : 'light'}.png`) }); }
			if (name === 'Deck') {
				const d = await page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('#rail button')].map((b) => [b.disabled, b.title, b.getAttribute('aria-label')]));
				check(same(d, [[true, '準備中', '静止画（準備中）'], [true, '準備中', '動画（準備中）']]), tag + '：押せない。説明は「準備中」。読み上げでも分かる', d);
				await R('.u-rail a').nth(2).focus();
				await page.keyboard.press('Tab');
				check(await page.evaluate(() => UmaPc.shell.root.activeElement.dataset.pc) === 'news', tag + '：Tab の順番に入らない');
			} else if (w === 1440 && !dark) {
				for (const [id, mode] of [['video', 'video'], ['still', 'shot']]) {
					await R(`#rail [data-id="${id}"]`).click();
					await page.waitForTimeout(500);
					if (shots) await page.screenshot({ path: path.join(shots, `${name}-press-${id}.png`) });
					if (name === 'UmaExam') {
						const s = await page.evaluate(() => { const q = [...UmaPc.shell.root.querySelectorAll('.u-rail .on')]; return [q.map((b) => b.dataset.id || b.textContent), getComputedStyle(q[1] || q[0]).backgroundColor]; });
						check(same(s, [['UmaExam', id], 'rgb(241, 237, 228)']), `${tag}：${id} を押すと専用の画面が開き、ツールと2つが点く`, s);
					} else check(await R('.xops').isVisible() && await R('.xback').isVisible() && await R(`#rail [data-id="${id}"]`).getAttribute('aria-pressed') === 'true' && await R('.u-rail .on').count() === 2 && await R(`#rail [data-id="${id}"]`).evaluate((b) => getComputedStyle(b).backgroundColor) === 'rgb(241, 237, 228)', `${tag}：${id} を押すと取り込みの画面になり、ツールと2つが点く`, await R('.u-rail .on').count());
				}
				await R('.xback').click();
				await page.waitForTimeout(400);
				check(await R('.u-rail .on').count() === 1 && await R('#us-lu').isVisible(), tag + '：「UmaStar に戻る」の1回で元の画面に戻り、ツールだけが点く');
			}
			check(errors.length === 0, tag + '：エラー0', errors);
			await ctx.close();
		}
	}
	// 画面ができる前に押しても、できたら開く
	for (const [name, file, want] of [['UmaStar', 'special.html', '.xops']]) {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); const t = setInterval(() => { const p = document.getElementById('pc-root'), b = p && p.shadowRoot && p.shadowRoot.querySelector('#rail [data-id="video"]'); if (b) { clearInterval(t); b.click(); } }, 1); });
		const page = await ctx.newPage();
		await page.goto(server.base + '/' + file, { waitUntil: 'load' });
		await page.waitForFunction((q) => { const e = window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector(q); return e && e.getClientRects().length > 0; }, want, { timeout: 60000 }).catch(() => {});
		await page.waitForTimeout(500);
		check(await page.evaluate(() => UmaPc.shell.root.textContent.includes('動画')) && await page.evaluate(() => (UmaPc.page === 'special' ? UmaPc.shell.root.querySelector('#rail [data-id="video"]').getAttribute('aria-pressed') === 'true' : UmaPc.shell.root.querySelector('#rail [data-id="video"]').getAttribute('aria-pressed') === 'true')), name + '：画面ができる前に「動画」を押しても、できたら開く');
		await ctx.close();
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`\nOK ${ok} / NG ${ng}\n=== 総合: ${ng ? 'NG' : 'OK'} ===`);
process.exitCode = ng ? 1 : 0;
