// スマホ版の UmaStar の③（取り込み〜結果〜Deck への登録）の検査。使い方: node tests/sp/run-sp-import.mjs [--shots=出力フォルダ]
// 同じ画像・同じ因子周回のスキルを、同じ大きさの今の画面と新しい画面で読み、照合・結合画像・Deck への登録が同じになるかを比べる。
// 画像は test-images/ の実物（Git に入れない。フォルダの名前は環境変数 UMA_PC_IMPORT_SETS でも渡せる）。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const DIRS = (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5,2026-09-17_1').split(',').map((d) => 'test-images/' + d);
if (!DIRS.every((d) => fs.existsSync(d))) { console.error('画像が無いので検査できません: ' + DIRS.join('・')); process.exit(3); }
const [A, B] = DIRS.map((d) => fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).sort().map((f) => d + '/' + f));
const PICK = [[0, A], [1, B], [3, B]];
const lock = acquireLock('tests/sp/run-sp-import.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);

async function open(isNew) {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
	await ctx.addInitScript((n) => { if (sessionStorage.getItem('t')) return; sessionStorage.setItem('t', '1'); if (n) { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); } }, isNew);
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => { try { return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden'); } catch (e) { return false; } }, null, { timeout: 60000 });
	if (isNew) await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	if (isNew) await closeNews(page);
	return { page, errors, R: (q) => page.locator('#sp-root').locator(q) };
}
const idle = async (p) => { await p.waitForTimeout(500); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy, null, { timeout: 240000, polling: 300 }); await p.waitForTimeout(800); };
const snap = (p) => p.evaluate(async () => {
	const png = [];
	for (const i of document.querySelectorAll('#stitch-result-content img')) png.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(i.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join(''));
	return { png: png, copy: document.getElementById('copy-data').value, list: resultSkillList().slice(), read: personResults.map((r) => r && { found: [...r.detectedSkills].sort(), stars: Object.entries(r.skillStars).sort() }), green: personGreen, top: personTop };
});
const parents = (p) => p.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.map((x) => { const y = Object.assign({}, x); delete y.id; delete y.date; delete y.img; delete y.edited; delete y.mark; return y; }); });
const setup = (list) => {
	UmaSkillDeckCore.outside.setRace(UmaSkillDeckCore.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
	deckRosterPanel.ops.setFilter('style', 'senko');
	deckTemplateManager.ops.commitAddPlan('検査', { add: list });
};

try {
	const o = await open(false), n = await open(true), R = n.R;
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await n.page.waitForTimeout(350); await n.page.screenshot({ path: path.join(shots, name + '.png') }); } };
	/** はみ出さない。③の中身は、下の段と重ならない */
	const fits = () => n.page.evaluate(() => {
		const r = UmaPc.shells.sp.root, q = (s) => r.querySelector(s), bar = q('.spi-bar').getBoundingClientRect(), stp = q('.us-stp').getBoundingClientRect(), sc = q('.spi-scroll');
		const wide = [...r.querySelectorAll('.spi button,.spi .slot')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.left < -1); }).length;
		return { x: document.documentElement.scrollWidth - innerWidth, wide: wide, over: bar.bottom > stp.top + 1, rest: sc.scrollHeight - sc.clientHeight };
	});
	await R('[data-a="step"][data-v="3"]').click();
	await R('.spi').waitFor();
	check(await R('.spi .zchip').textContent() === '因子周回', '③が開き、因子周回の札が付く');
	await shot('390-3-empty');
	for (const [k, f] of PICK) {
		const [ch] = await Promise.all([n.page.waitForEvent('filechooser'), R(`.spi .slot[data-slot="${k}"]`).click()]);
		await ch.setFiles(f);
		await o.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'sp-imp-in'; document.body.appendChild(i); });
		await o.page.setInputFiles('#sp-imp-in', f);
		await o.page.evaluate((k) => { const i = document.getElementById('sp-imp-in'); addPersonFiles(k, Array.from(i.files)); i.remove(); }, k);
	}
	const ids = await n.page.evaluate(async () => { await UmaPc.need(['js/pc/umastar/model.js']); return UmaPc.umastar.makeModel(UmaSkillDeckCore).poolIds().slice(0, 120); });
	for (const x of [o, n]) await x.page.evaluate(setup, ids);
	await n.page.waitForTimeout(800);
	await shot('390-3-picked');

	/* 読み取り＋画像結合 */
	await o.page.evaluate(() => { processImagesAndStitch(); });
	await R('[data-run="stitch"]').click();
	await n.page.waitForTimeout(1500);
	check(await R('.spi-prog').isVisible() && await n.page.evaluate(() => UmaPc.switchLocked), '読み取り中は進み具合が出て、新旧の切り替えは止まる');
	await shot('390-3-busy');
	await n.page.setViewportSize({ width: 844, height: 390 });
	await n.page.waitForTimeout(600);
	check(await R('.spi-prog').isVisible(), '読み取り中に回転しても続く');
	await shot('844-3-busy');
	await n.page.setViewportSize({ width: 390, height: 844 });
	await idle(o.page); await idle(n.page);
	const a = await snap(o.page), b = await snap(n.page);
	Object.keys(a).forEach((k) => check(eq(a[k], b[k]) && (k !== 'png' || a.png.length === 2), `読み取り：${k} が今の画面と同じ`, [a[k], b[k]]));
	check(await R('.spi-res').isVisible() && !(await n.page.evaluate(() => UmaPc.switchLocked)), '読み終わると結果の小窓が開き、切り替えが戻る');
	await shot('390-res-img');

	/* 照合結果の表 */
	await R('.spi-tabs button:text-is("照合結果")').click();
	const expect = Object.fromEntries(a.copy.split('\n').map((l) => l.split('\t')).map((v, i) => [a.list[i], v]));
	const who = PICK.map(([k]) => k);
	const got = {};
	for (const s of [0, 1]) {
		await R('.spi-main > .u-seg button').nth(s).click();
		for (const [name, ...v] of await R('.spi-t tbody tr').evaluateAll((L) => L.map((tr) => [tr.cells[0].textContent, ...[...tr.cells].slice(1, -1).map((c) => (c.textContent === '?' ? '' : c.textContent))]))) (got[name] = got[name] || []).push(...v);
	}
	const bad = a.list.filter((x) => !eq(got[x], expect[x]));
	check(a.list.length > 50 && !bad.length && Object.keys(got).length === a.list.length, `照合結果の ${a.list.length} 行が、今の画面の結果と同じ（3人分）`, [who, bad.slice(0, 3).map((x) => [x, got[x], expect[x]])]);
	await shot('390-res-tbl');
	await R('.spi-body .u-input').fill('直線');
	check(await R('.spi-t tbody tr').count() > 0 && await R('.spi-t tbody tr').count() < a.list.length, 'スキル名で絞れる');
	await R('.spi-body .u-input').fill('');
	await R('.spi-body button:text-is("★の数をコピー")').click();
	await n.page.waitForTimeout(200);
	check((await n.page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n') === a.copy, '「★の数をコピー」の中身が今の画面と同じ');
	await R('.spi-sum').click();
	await shot('390-res-miss');

	/* 設定を変えて「画像を更新」 */
	await R('.spi-tabs button:text-is("結合画像")').click();
	await o.page.evaluate(() => { setStitchCols(2); setStitchPart('marker', true); refreshStitchedImages(); });
	await R('.spi-body button:text-is("2列")').click();
	await R('.spi-body label').filter({ hasText: '分類マーカー' }).locator('input').check();
	await n.page.waitForTimeout(300);
	await R('.spi-body button:text-is("画像を更新")').click();
	await idle(o.page); await idle(n.page);
	const a2 = await snap(o.page), b2 = await snap(n.page);
	check(!eq(a.png, a2.png) && eq(a2.png, b2.png), '設定を変えて更新した結合画像が、今の画面と同じ', [a2.png, b2.png]);

	/* 拡大と「戻る」 */
	await R('.spi-pic').click();
	await n.page.waitForTimeout(500);   // 小窓が開ききる前に「戻る」を押すと、ページごと戻ってしまう
	await shot('390-res-zoom');
	check(await R('.spi-zoom img').isVisible(), '結合画像が拡大できる');
	await n.page.goBack();
	await n.page.waitForTimeout(500);
	check(await R('.spi-res').isVisible(), '拡大を「戻る」で閉じると、結果に戻る');

	/* Deck への登録 */
	await o.page.evaluate(() => { sendSetToDeckAlpha(0); });
	await o.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await R('.spi-main > .u-seg button').nth(0).click();
	await R('.spi-act [data-deck="0"]').click();
	await n.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await n.page.waitForTimeout(900);
	const pa = await parents(o.page), pb = await parents(n.page);
	check(pa.length === 1 && eq(pa, pb), 'Deck に登録した親の中身が、今の画面で登録したものと同じ', [pa, pb]);
	await shot('390-res-sent');
	check(await n.page.locator('.dads-band [data-undo]').isVisible(), '登録の帯が出て、取り消せる');
	await n.page.locator('.dads-band [data-undo]').click();
	await n.page.waitForTimeout(900);
	check((await parents(n.page)).length === 0 && await R('.spi-act [data-deck="0"]').count() === 1, '取り消すと、もう一度登録できる');
	await n.page.goBack();
	await n.page.waitForTimeout(500);
	check(!(await R('.spi-res').isVisible()) && await R('.spi-see').isVisible(), '「戻る」で結果を閉じ、「結果を見る」が出る');

	/* 大きさと明暗 */
	for (const [w, h] of [[390, 844], [360, 640], [430, 932], [844, 390]]) {
		await n.page.setViewportSize({ width: w, height: h });
		await n.page.waitForTimeout(500);
		const f = await fits();
		check(f.x <= 0 && f.wide === 0 && !f.over, `${w}×${h}：③がはみ出さない（中で送る長さ ${f.rest}px）`, f);
		await shot(`${w}-3-done`);
		await R('.spi-see').click(); await n.page.waitForTimeout(500); await shot(`${w}-res`);
		await n.page.goBack(); await n.page.waitForTimeout(400);
	}
	await n.page.setViewportSize({ width: 390, height: 844 });
	await n.page.emulateMedia({ colorScheme: 'dark' });
	await n.page.waitForTimeout(400);
	await shot('390-d-3-done');
	await R('.spi-see').click(); await n.page.waitForTimeout(500); await shot('390-d-res');
	await R('.spi-tabs button:text-is("照合結果")').click(); await shot('390-d-res-tbl');
	await n.page.goBack(); await n.page.waitForTimeout(400);
	await n.page.emulateMedia({ colorScheme: 'light' });

	/* ①②へ戻る・今の画面へ切り替え */
	await R('[data-a="step"][data-v="1"]').click();
	await n.page.waitForTimeout(500);
	check(await R('.us-lu').isVisible() && !(await R('.spi').isVisible()), '①へ戻れる');
	await R('.us-tl').waitFor(); await shot('390-1');
	const last = await snap(n.page);
	await n.page.evaluate(() => UmaPc.choose('old'));
	await n.page.waitForTimeout(800);
	check(await n.page.evaluate(() => !!document.querySelector('#result-drawer #deck-alpha-send-note') && document.querySelectorAll('#result-tbody tr').length > 0) && eq(await snap(n.page), last), '今の画面へ切り替えると、同じ結果が出る');
	check(o.errors.length + n.errors.length === 0, 'エラー0', o.errors.concat(n.errors).slice(0, 4));
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); }
clearTimeout(limit);
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
