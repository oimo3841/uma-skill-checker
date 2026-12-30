// スマホ版の UmaStar の照合結果の表が、今のページのスマホと同じ中身かを確かめる（T514）。6人・親Aセットだけ・親Bセットだけ。
// 使い方: node tests/sp/run-sp-table.mjs [画の出力先]。静止画は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const dir = 'test-images/2026-09-15_5', out = process.argv[2] || '';
if (!fs.existsSync(dir)) { console.error('画像が無いので検査できません: ' + dir); process.exit(3); }
const IMAGES = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort().map((f) => dir + '/' + f);
const lock = acquireLock('tests/sp/run-sp-table.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（9分）'); process.exit(1); }, 9 * 60 * 1000);
const WIDTHS = [360, 390, 430];
const info = [];
if (out) fs.mkdirSync(out, { recursive: true });

/** 画面を開いて、persons の番号の人に画像を1枚ずつ入れる */
async function open(trial, persons) {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light' });
	if (trial) await ctx.addInitScript(() => { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction((t) => (t ? !!(window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button')) : typeof addPersonFiles === 'function'), trial, { timeout: 60000 });
	if (trial) await closeNews(page);
	await page.waitForTimeout(1500);
	if (!trial) await page.evaluate(() => closeUiNotice());   // 今のページは、お知らせの閉じ方が違う
	if (trial) {
		await page.locator('#sp-root [data-a="step"][data-v="3"]').first().click();
		await page.locator('#sp-root .spi').waitFor();
	}
	await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'table-check-files'; i.style.display = 'none'; document.body.append(i); });
	for (const k of persons) {
		await page.setInputFiles('#table-check-files', [IMAGES[k % IMAGES.length]]);
		await page.evaluate((n) => addPersonFiles(n, Array.from(document.getElementById('table-check-files').files)), k);
		await page.waitForTimeout(400);
	}
	await page.waitForTimeout(800);
	const run = trial ? page.locator('#sp-root [data-run="stitch"]') : page.locator('#process-stitch-btn');
	if (trial) await run.click(); else await page.evaluate(() => { processImagesAndStitch(); });
	await page.waitForTimeout(1500);
	await page.waitForFunction(() => !busyBtnId && !stitchInProgress, null, { timeout: 180000, polling: 300 });
	await page.waitForTimeout(1500);
	if (!trial) await page.evaluate(() => closeUiNotice());
	return { ctx, page, errors };
}

const readPublic = () => {
	const rows = [...document.querySelectorAll('#result-tbody tr')].map((tr) => ({
		name: tr.cells[0].textContent.replace(/^[◆◇\s]+/, '').trim(),
		v: [...tr.querySelectorAll('td.hm-cell .hm-num')].map((e) => e.textContent.trim()),
		sum: (tr.querySelector('td.hm-total') || {}).textContent || null
	})).filter((r) => r.v.length);
	const head = [...document.querySelectorAll('#result-thead th')].slice(1).map((e) => e.textContent.trim());
	const counts = activePersonIndexes().map((k) => document.getElementById('stat-found-' + (k + 1)).textContent.trim());
	const t = document.querySelector('#result-tbody').closest('table');
	const cut = [...document.querySelectorAll('#result-tbody tr td:first-child')].filter((e) => e.scrollWidth > e.clientWidth).length;
	return { rows, head, counts, over: Math.max(0, t.scrollWidth - t.parentElement.clientWidth), cut };
};
const readPhone = () => {
	const t = UmaPc.shells.sp.root.querySelector('table.spi-t');   // 新しい画面は影の DOM の中
	const rows = [...t.querySelectorAll('tbody tr:not(.spi-desc)')].map((tr) => ({
		name: tr.cells[0].textContent.replace(/^[◆◇\s]+/, '').trim(),
		v: [...tr.cells].slice(1).filter((c) => !c.classList.contains('sum')).map((e) => e.textContent.trim()),
		sum: (tr.querySelector('td.sum') || {}).textContent || null
	}));
	const th = [...t.querySelectorAll('thead th')].slice(1);
	const head = th.map((e) => (e.classList.contains('sum') ? '★合計' : e.childNodes[0].textContent.trim()));
	const counts = th.filter((e) => !e.classList.contains('sum')).map((e) => e.querySelector('small').textContent.trim());
	const body = t.closest('.spi-body');
	const cut = [...t.querySelectorAll('.spi-nm>span:last-child')].filter((e) => e.scrollWidth > e.clientWidth).length;
	const spill = [...t.querySelectorAll('th,td:not(:first-child)')].filter((e) => e.scrollWidth > e.clientWidth).length;
	return { rows, head, counts, over: Math.max(0, body.scrollWidth - body.clientWidth, document.documentElement.scrollWidth - innerWidth), cut, spill };
};

try {
	for (const [key, label, persons] of [['both', '6人', [0, 1, 2, 3, 4, 5]], ['a', '親Aセットだけ', [0, 1, 2]], ['b', '親Bセットだけ', [3, 4, 5]]]) {
		const pub = await open(false, persons), sp = await open(true, persons);
		await pub.page.evaluate(() => { if (!document.getElementById('result-drawer').offsetParent) openDrawer('result'); });
		await pub.page.waitForTimeout(600);
		if (!(await sp.page.locator('#sp-root .spi-res').count())) await sp.page.locator('#sp-root button:text-is("結果を見る")').click();
		await sp.page.locator('#sp-root .spi-tabs button:text-is("照合結果")').click();
		await sp.page.waitForTimeout(500);
		const all = sp.page.locator('#sp-root .spi-res .u-seg button:text-is("すべて")');
		if (await all.count()) await all.first().click();
		for (const w of WIDTHS) {
			await pub.page.setViewportSize({ width: w, height: 844 });
			await sp.page.setViewportSize({ width: w, height: 844 });
			await pub.page.waitForTimeout(600);
			await sp.page.waitForTimeout(600);
			const a = await pub.page.evaluate(readPublic), b = await sp.page.evaluate(readPhone);
			const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
			check(a.rows.length > 0 && same(a.rows, b.rows), label + ' ' + w + 'px：名前・★・合計が今のページと同じ（' + a.rows.length + '行）', [a.rows.slice(0, 3), b.rows.slice(0, 3), a.rows.length, b.rows.length]);
			check(same(a.head, b.head) && same(a.counts, b.counts), label + ' ' + w + 'px：列の並びと人ごとの数が同じ', [a.head, b.head, a.counts, b.counts]);
			check(b.over === 0 && b.spill === 0, label + ' ' + w + 'px：横のはみ出しと、数の欄の字の切れが無い', [a.over, b.over, b.spill]);
			info.push({ label, w, publicCut: a.cut, phoneCut: b.cut, rows: a.rows.length, head: b.head, counts: b.counts });
			console.log('[info] ' + label + ' ' + w + 'px：名前が「…」になる行は、今のページ ' + a.cut + '・新しい画面 ' + b.cut);
			if (out) {
				await pub.page.screenshot({ path: out + '/' + key + '-' + w + '-pub.png' });
				await sp.page.screenshot({ path: out + '/' + key + '-' + w + '-new.png' });
			}
		}
		check(pub.errors.length === 0 && sp.errors.length === 0, label + '：画面のエラーが0件', [pub.errors.slice(0, 2), sp.errors.slice(0, 2)]);
		await pub.ctx.close();
		await sp.ctx.close();
	}
	if (out) fs.writeFileSync(out + '/info.json', JSON.stringify(info));
} catch (e) {
	check(false, '検査の途中で例外', String(e && e.stack || e));
} finally {
	clearTimeout(limit);
	await browser.close();
	server.close && server.close();
	lock.release && lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exit(ng === 0 ? 0 : 1);
