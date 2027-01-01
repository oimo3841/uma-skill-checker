// 新しい画面の結合画像が揺れないかの検査。使い方: node tests/pc/run-pc-steady.mjs
// スクロールバーが場所を取るブラウザ（ふだんの検査は隠して動く）で、窓の高さを少しずつ変え、60回の描画で画像の大きさが変わらないことを見る。
// 今の画面の同じ検査は tests/visual/blocks-484.mjs。画像は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';
import { slot } from './lib/exam-new.mjs';

const DIR = 'test-images/' + (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5').split(',')[0];
if (!fs.existsSync(DIR)) { console.error('画像が無いので検査できません: ' + DIR); process.exit(3); }
const FILES = fs.readdirSync(DIR).filter((f) => /\.png$/i.test(f)).sort().map((f) => DIR + '/' + f);
const lock = acquireLock('tests/pc/run-pc-steady.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer(), browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
	for (const [form, w, from] of [['pc', 1366, 700], ['sp', 390, 640]]) for (const tool of ['special', 'exam']) {
		const name = `${tool} ${form}`, ctx = await browser.newContext({ viewport: { width: w, height: from }, hasTouch: form === 'sp' });
		await ctx.addInitScript((f) => { localStorage.setItem('uma-' + f + ':trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); }, form);
		const page = await ctx.newPage(), errors = [], R = (q) => page.locator(form === 'sp' ? '#sp-root' : '#pc-root').locator(q);
		page.on('pageerror', (e) => errors.push(String(e)));
		await page.goto(server.base + '/' + tool + '.html');
		await page.waitForFunction((f) => window.UmaPc && UmaPc.shells && UmaPc.shells[f] && UmaPc.shells[f].root && UmaPc.shells[f].root.querySelector('button'), form);
		await closeNews(page);
		await page.waitForTimeout(1500);
		if (tool === 'special') await R(form === 'pc' ? '#rail [data-id="still"]' : '[data-a="step"][data-v="3"]').click();
		const cell = form === 'pc' && tool === 'exam' ? await slot(R, 0) : R('.slot[data-slot="0"]');
		const [ch] = await Promise.all([page.waitForEvent('filechooser'), cell.click()]);
		await ch.setFiles(FILES);
		await page.waitForTimeout(500);
		await R(form === 'pc' && tool === 'exam' ? '[data-run="start"]' : '[data-run="stitch"]').click();
		await page.waitForFunction(() => document.querySelector('#stitch-result-content img') && !busyBtnId && !stitchInProgress && !stitchRefreshBusy, null, { timeout: 240000 });
		await page.waitForTimeout(1500);
		const seen = [];
		for (let h = from; h < from + 200; h += 4) {
			await page.setViewportSize({ width: w, height: h });
			await page.waitForTimeout(120);
			seen.push([h].concat(await page.evaluate((f) => new Promise((res) => {
				const src = document.querySelector('#stitch-result-content img').src, L = [...UmaPc.shells[f].root.querySelectorAll('img')].filter((i) => i.src === src && i.getBoundingClientRect().width), a = L.map(() => []);
				let n = 0;
				const step = () => { L.forEach((i, k) => { const b = i.getBoundingClientRect(); a[k].push(b.width + b.height + b.left); }); if (++n < 60) requestAnimationFrame(step); else res([L.length, Math.max(0, ...a.map((v) => Math.max(...v) - Math.min(...v)))]); };
				requestAnimationFrame(step);
			}), form)));
		}
		check(seen.every((s) => s[1] > 0), `${name}：結合画像が見えている`, seen.filter((s) => !s[1]).slice(0, 5));
		check(seen.every((s) => s[2] < 0.5), `${name}：${from}〜${from + 196}px のどの高さでも、60回の描画で画像の大きさと位置が同じ`, seen.filter((s) => s[2] >= 0.5));
		check(errors.length === 0, `${name}：エラーが出ない`, errors);
		await ctx.close();
	}
} catch (e) { check(false, '途中で止まった', String(e.stack || e)); } finally {
	console.log(`${ok} OK / ${ng} NG`);
	await browser.close(); await server.close(); lock.release();
}
process.exit(ng ? 1 : 0);
