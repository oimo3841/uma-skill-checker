// 新しい画面が全部開くかの早い検査（約1分）。枝を合わせたら最初に回す。使い方: node tests/pc/run-pc-open.mjs [--shots=出力フォルダ]
// 3ツール × PC版・スマホ版を開き、UmaStar・UmaExam は 因子一覧・本育成結果・因子選択 × 静止画・動画 を順に出して、押す所が見えるかとエラー0を見る。
// test:visual と同じロックを取る（同時に1本だけ）。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { closeNews } from './lib/news.mjs';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-open.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const server = await startServer(), browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);
if (shots) fs.mkdirSync(shots, { recursive: true });

for (const [form, formName, w, h] of [['pc', 'PC版', 1440, 900], ['sp', 'スマホ版', 390, 844]]) for (const [file, name] of [['special', 'UmaStar'], ['exam', 'UmaExam'], ['deck-alpha', 'Deck']]) {
	if (form === 'sp' && file === 'deck-alpha') continue;   // Deck のスマホ版は今の画面の JS が出す（枠が無い）
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: form === 'sp' }), page = await ctx.newPage(), errors = [], T = `${name} ${formName}`;
	page.setDefaultTimeout(8000);
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await ctx.addInitScript((f) => { localStorage.setItem('uma-' + f + ':trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); }, form);
	const R = (q) => page.locator('#' + form + '-root').locator(q);
	const shot = (n) => (shots ? page.screenshot({ path: `${shots}/${file}-${form}-${n}.png` }) : null);
	try {
		await page.goto(server.base + '/' + file + '.html', { waitUntil: 'load' });
		await page.waitForFunction((f) => window.UmaPc && UmaPc.shells && UmaPc.shells[f] && UmaPc.shells[f].root && UmaPc.shells[f].root.querySelector('.pc-body > *'), form, { timeout: 40000 });
		await closeNews(page);
		await page.waitForTimeout(1500);
		const text = await R('.pc-body').first().innerText();
		check(!text.includes('画面を表示できませんでした') && text.length > 20, T + '：画面が開く', text.slice(0, 80));
		await shot('0');
		if (file !== 'deck-alpha') {
			const seen = async (q) => { await page.waitForTimeout(350); return await R(q).locator('visible=true').count() > 0; };
			const press = async (q, t) => { await R(q).getByText(t, { exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(350); };
			if (file === 'special' && form === 'sp') await R('[data-a="step"][data-v="3"]').click();
			// UmaExam の PC版の新しい画面（T614）: 「静止画」「動画」の切り替えは無く、左の列に「静止画を選ぶ」の見出しと「動画を選ぶ」のボタンがいつも並ぶ
			const oneColumn = form === 'pc' && file === 'exam' && await R('[data-still]').count() > 0;
			for (const video of [false, true]) {
				const m = video ? '動画' : '静止画';
				if (form === 'pc' && file === 'special') await R(`#rail [data-id="${video ? 'video' : 'still'}"]`).click();
				else if (oneColumn) { const head = R('[data-still]').first(); if (!video && await head.getAttribute('aria-expanded') !== 'true') await head.click(); }
				else await R('button').filter({ hasText: video ? /^動画( β)?$/ : /^静止画$/ }).locator('visible=true').first().click();
				check(await seen(oneColumn ? (video ? '[data-video="list"]' : '.xcell [data-slot="0"]') : video ? '[data-video="0"]' : '.slot[data-slot="0"]'), `${T}：因子一覧・${m} が開く`);
				await shot('list-' + m);
				for (const [kind, label] of [['result', '本育成結果'], ['select', '因子選択']]) {
					if (form === 'sp') await R(`[data-solo-open="${kind}"]`).click(); else await press('button', label);
					const into = await seen(video ? '[data-solo-video]' : oneColumn ? '.xcell [data-slot="0"]' : '[data-solo="0"]'), go = kind === 'select' || await seen('[data-run="solo"]');   // 因子選択は、画像を入れると自動でまとめる（始めるボタンが無い）
					check(into && go, `${T}：${label}・${m} が開き、押す所が見える`, [into, go]);
					await shot(kind + '-' + m);
					if (form === 'sp') { await R('#pop .x').first().click(); await page.waitForTimeout(400); }
				}
				if (form === 'pc') await press('button', '因子一覧');
			}
		}
	} catch (e) { check(false, T + '：途中で止まった', String(e.message || e).slice(0, 400)); }
	check(errors.length === 0, T + '：エラー0', errors.slice(0, 2));
	await ctx.close();
}
clearTimeout(limit);
await browser.close(); await server.close();
console.log(`\nOK ${ok} / NG ${ng}`);
console.log(ng ? '=== 総合: NG ===' : '=== 総合: OK ===');
process.exit(ng ? 1 : 0);
