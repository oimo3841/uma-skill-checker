// 新しい画面の UmaExam（PC版・スマホ版）の、画像を1枚ずつ外す・保存する名前・拡大・開発用ログ・共有・緑の補足の検査。
// 使い方: node tests/pc/run-pc-extras.mjs [--shots=出力フォルダ]。画像は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const DIR = 'test-images/2026-09-15_5';
if (!fs.existsSync(DIR)) { console.error('画像が無いので検査できません: ' + DIR); process.exit(3); }
const IMG = fs.readdirSync(DIR).filter((f) => /\.png$/i.test(f)).sort().map((f) => DIR + '/' + f);
const NOTE = '※「〇〇の目覚め」系スキルは、実質53種モードでは対応する緑スキルとペアで1カウントします。';
const lock = acquireLock('tests/pc/run-pc-extras.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 400))); } };
const server = await startServer(), browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

async function run(form) {
	const sp = form === 'sp';
	const ctx = await browser.newContext(sp ? { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2, userAgent: IPHONE, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] }
		: { viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
	await ctx.addInitScript((sp) => {
		localStorage.setItem(sp ? 'uma-sp:trial' : 'uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new');
		if (sp) { navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = d.files.map((f) => [f.name, f.type, f.size]); }; }
	}, sp);
	const p = await ctx.newPage(), errors = [];
	p.on('pageerror', (e) => errors.push(e.stack || String(e)));
	p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await p.goto(server.base + '/exam.html', { waitUntil: 'load' });
	await p.waitForFunction(() => { try { return skillList.length > 0; } catch (e) { return false; } }, null, { timeout: 60000 });
	const R = (q) => p.locator(sp ? '#sp-root' : '#pc-root').locator(q);
	await R(sp ? '.sx-opt, .sx-t' : '.slot[data-slot="0"]').first().waitFor({ timeout: 60000 });
	await closeNews(p);
	await p.waitForTimeout(1500);
	const F = form.toUpperCase() + ' ';
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.waitForTimeout(400); await p.screenshot({ path: path.join(shots, form + '-' + name + '.png') }); } };
	const files = (k) => p.evaluate((k) => persons[k].files.map((f) => f.name), k);

	/* 画02 1枚ずつ外す */
	let [c] = await Promise.all([p.waitForEvent('filechooser'), R('.slot[data-slot="0"]').click()]);
	await c.setFiles(IMG.slice(0, 3).concat(IMG[0]));
	await p.waitForTimeout(800);
	const before = await files(0);
	await R('.slot[data-slot="0"] .thumbs').click();
	await R('#pop .imgl figure').first().waitFor();
	await shot('images');
	check(await R('#pop .imgl figure').count() === before.length, F + '画02 小さい画を押すと、その人の画像が全部出る', [before.length, await R('#pop .imgl figure').count()]);
	await R('#pop .imgl .u-btn').last().click();
	await p.waitForTimeout(300);
	const after = await files(0);
	check(after.length === before.length - 1 && JSON.stringify(after) === JSON.stringify(before.slice(0, -1)), F + '画02 ×でその1枚だけ外れる', [before, after]);
	check(await R('#pop .imgl figure').count() === after.length, F + '画02 小窓の一覧も減る');
	await R('#pop .x').click();

	/* 画10 開発用ログ */
	if (sp) await R('.spi-adv .spi-link').click();
	await R('label:has-text("開発用ログ出力")').click();
	await R('label:has-text("切り出し画像のプレビュー")').click();
	await R(sp ? '[data-run="stitch"]' : '[data-run="start"]').click();
	await p.waitForFunction(() => document.querySelector('#stitch-result-content img') && !busyBtnId, null, { timeout: 180000 });
	await p.waitForTimeout(1500);
	if (sp && await R('#pop .x').count()) { await R('#pop .x').click(); await p.waitForTimeout(400); }
	if (!sp) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); await R('.pc-top button:text-is("読み取る")').click(); }
	await p.waitForTimeout(500);
	const dev = await p.evaluate(() => ({ lent: !!document.querySelector('#new-devlog-slot[data-pc-lent]'), log: document.getElementById('dev-log').textContent.length, pre: document.querySelectorAll('#debug-preview img, #debug-preview canvas').length }));
	check(dev.lent && dev.log > 100 && dev.pre > 0, F + '画10 開発用ログと切り出しプレビューが中身つきで置かれる', dev);
	const copy = p.locator('#new-devlog-slot button:has-text("ログをコピー")');
	// PC版で右の欄に収まらないときは「高度な解析オプション」が畳まれる。1回押せば出る
	if (!sp && !await copy.isVisible()) { await R('.adv-btn').click(); await p.waitForTimeout(400); }
	await copy.scrollIntoViewIfNeeded();
	check(await copy.isVisible() && await p.locator('#debug-preview').isVisible(), F + '画10 「ログをコピー」とプレビューが見える');
	await shot('devlog');
	await copy.click();
	if (!sp) check((await p.evaluate(() => navigator.clipboard.readText())).length > 100, F + '画10 押すとログがコピーされる');

	/* 結果を開く */
	if (sp) await R('[data-see]').click();
	else await R('.pc-top button:text-is("結果")').click();
	await p.waitForTimeout(600);

	/* 結04 保存する名前（結06 スマホは共有に渡る） */
	const input = p.locator('#stitch-save-name');
	await input.scrollIntoViewIfNeeded();
	check(await input.isVisible(), F + '結04 保存するときの名前の欄が見える');
	await input.fill('9月因子/テスト');
	await p.waitForTimeout(300);
	const preview = await p.locator('#stitch-save-name-preview').textContent();
	check(/_9月因子／テスト$/.test(preview), F + '結04 使えない字を直して、名前の見本が出る', preview);
	await shot('result');
	const png = R('button:text-is("PNGをダウンロード")').first();
	if (sp) {
		await png.click();
		await p.waitForTimeout(800);
		const shared = await p.evaluate(() => window.__shared || null);
		check(!!shared && shared[0][1] === 'image/png' && shared[0][2] > 1000 && /_9月因子／テスト\.png$/.test(shared[0][0]), F + '結06 iPhone では共有の画面に PNG が指定の名前で渡る', shared);
	} else {
		const [d] = await Promise.all([p.waitForEvent('download'), png.click()]);
		check(/_9月因子／テスト\.png$/.test(d.suggestedFilename()), F + '結04 指定の名前で保存される', d.suggestedFilename());
		/* 結03 全画面の拡大・縮小 */
		await R('button:text-is("拡大")').click();
		await p.waitForTimeout(600);
		const top = await p.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!e.closest('.stitch-zoom'); });
		check(top, F + '結03 「拡大」で全画面の拡大が一番上に開く', await p.evaluate(() => { const z = document.querySelector('.stitch-zoom'); const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return { z: z && [getComputedStyle(z).zIndex, z.parentNode.tagName, z.offsetWidth], at: e && [e.tagName, e.id, e.className], host: getComputedStyle(UmaPc.shell.root.host).zIndex, style: !!document.getElementById('pc-lent-style') }; }));
		const s0 = await p.locator('.stitch-zoom-stage').getAttribute('data-zoom-scale');
		await p.locator('[data-zoom="in"]').click();
		await p.waitForTimeout(300);
		const s1 = await p.locator('.stitch-zoom-stage').getAttribute('data-zoom-scale');
		check(+s1 > +s0, F + '結03 倍率を上げられる', [s0, s1]);
		await shot('zoom');
		await p.locator('[data-zoom="close"]').click();
		check(await p.locator('.stitch-zoom').count() === 0, F + '結03 閉じられる');
		await R('.pic').first().click();
		await p.waitForTimeout(500);
		check(await input.isVisible(), F + '結04 大きく開いた画面にも名前の欄が出る');
		await shot('large');
		await p.keyboard.press('Escape');
		await p.waitForTimeout(500);
		check(await input.isVisible(), F + '結04 閉じると元の場所に戻る');
	}

	/* 試08 緑の補足 */
	if (sp) await R('.spi-tabs button:text-is("照合結果")').click();
	await p.waitForTimeout(500);
	await R('[aria-label="ハイライトの補足を見る"]').first().click();
	await p.waitForTimeout(500);
	const text = await R('#pop p').first().textContent().catch(() => '');
	check(text === NOTE, F + '試08 「?」で今の画面と同じ補足が出る', text);
	await shot('note');
	await R('#pop .x').click();
	await p.waitForTimeout(600);
	if (sp) check(await R('.sx-res').count() === 1, F + '試08 閉じると結果の小窓へ戻る');

	/* 今の画面へ戻すと、借りた欄が元の場所へ戻る */
	if (sp && await R('#pop .x').count()) { await R('#pop .x').click(); await p.waitForTimeout(400); }
	if (sp) await R('[data-sp="old"]').first().click(); else await p.locator('#pc-switch button, button#pc-switch').first().click();
	await p.waitForTimeout(1500);
	const back = await p.evaluate(() => ({ ui: localStorage.getItem('uma-tools-ui'), name: !!document.querySelector('#stitch-save-name') && !document.getElementById('stitch-name-wrap').hasAttribute('slot'), dev: !document.getElementById('new-devlog-slot').hasAttribute('slot') }));
	check(back.ui !== 'new' && back.name && back.dev, F + '今の画面へ戻すと、借りた欄が元の場所に戻る', back);
	check(errors.length === 0, F + 'コンソールのエラーが無い', errors.slice(0, 3));
	await ctx.close();
}
try { await run('pc'); await run('sp'); } catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); }
clearTimeout(limit);
await browser.close(); await server.close?.(); lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log('総合: ' + (ng ? 'NG' : 'OK'));
process.exit(ng ? 1 : 0);
