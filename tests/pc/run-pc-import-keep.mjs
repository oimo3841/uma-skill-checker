// UmaStar の新しい画面の「取り込み」の検査（因子周回のスキルが空のとき・ページを開き直したとき）。使い方: node tests/pc/run-pc-import-keep.mjs
// 今の画面と新しい画面の両方で同じ画像を読み、結果・表・Deck への登録が同じになるかを比べる。画像とロックは run-pc-import.mjs と同じ。
import { closeNews } from './lib/news.mjs';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const DIRS = (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5,2026-09-17_1').split(',').map((d) => 'test-images/' + d);
if (!DIRS.every((d) => fs.existsSync(d))) { console.error('画像が無いので検査できません: ' + DIRS.join('・')); process.exit(3); }
const [A, B] = DIRS.map((d) => fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).sort().map((f) => d + '/' + f));
const PICK = [[0, A], [3, B]], SHOT = process.env.UMA_PC_SHOT || '';   // SHOT: 画を書き出すフォルダ（確かめるときだけ）
const lock = acquireLock('tests/pc/run-pc-import-keep.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch();

async function boot(page, isNew) {
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => { try { return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden'); } catch (e) { return false; } }, null, { timeout: 60000 });
	if (isNew) await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	if (isNew) await closeNews(page);
}
async function open(isNew) {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
	if (isNew) await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await boot(page, isNew);
	return { page, errors, R: (q) => page.locator('#pc-root').locator(q) };
}
const idle = async (p) => { await p.waitForTimeout(400); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy, null, { timeout: 420000, polling: 300 }); await p.waitForTimeout(700); };
const snap = (p) => p.evaluate(() => ({ list: resultSkillList().slice(), copy: document.getElementById('copy-data').value, all: personAll, read: personResults.map((r) => r && { found: [...r.detectedSkills].sort(), stars: Object.entries(r.skillStars).sort() }), green: personGreen, top: personTop }));
const same = (a, b, name) => Object.keys(a).forEach((k) => check(eq(a[k], b[k]), `${name}：${k} が前の画面と同じ`, [a[k], b[k]]));
const parents = (p) => p.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.map((x) => { const y = Object.assign({}, x); ['id', 'date', 'img', 'mark'].forEach((k) => delete y[k]); return y; }); });

try {
	const o = await open(false), n = await open(true), R = n.R;
	const shot = async (name) => { if (SHOT) await n.page.screenshot({ path: SHOT + '/' + name + '.png' }); };
	const table = async () => {
		await R('.imp-bar button:text-is("表")').click();
		await R('.imp-bar button:text-is("すべて")').click();
		return R('.imp-t tbody tr').evaluateAll((L) => L.map((tr) => [tr.cells[0].textContent, ...[...tr.cells].slice(1, -1).map((c) => (c.textContent === '?' ? '' : c.textContent))]));
	};
	const rowsOf = (s) => { const c = s.copy.split('\n').map((l) => l.split('\t')); return s.list.map((name, i) => [name, ...c[i]]); };

	/* 因子周回が空のまま読む */
	await R('#rail [data-id="still"]').click();
	for (const [k, f] of PICK) {
		const [ch] = await Promise.all([n.page.waitForEvent('filechooser'), R(`.imp .slot[data-slot="${k}"]`).click()]);
		await ch.setFiles(f);
		await o.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'pc-imp-in'; document.body.appendChild(i); });
		await o.page.setInputFiles('#pc-imp-in', f);
		await o.page.evaluate((k) => { const i = document.getElementById('pc-imp-in'); addPersonFiles(k, Array.from(i.files)); i.remove(); }, k);
	}
	await n.page.waitForTimeout(400);
	check(await R('.imp [data-run]:visible').count() === 2 && !(await R('[data-run="ocr"]').isVisible()), '始めるボタンは、今の画面にある2つだけ');
	check(await n.page.evaluate(() => (deckScope && deckScope.skillIds || []).length) === 0, '因子周回のスキルは空');
	await o.page.evaluate(() => { processImagesAndStitch(); });
	await R('[data-run="stitch"]').click();
	await n.page.waitForTimeout(1500);
	check(await R('.imp .prog').isVisible(), '因子周回が空でも、読み取りが始まる');
	await idle(o.page); await idle(n.page);
	const a = await snap(o.page), b = await snap(n.page);
	check(a.list.length > 20 && a.read.filter(Boolean).length === 2, '因子周回が空でも、読めたスキルが並ぶ', a.list.length);
	same(a, b, '空で読み取り');
	const cells = await table();
	check(eq(cells, rowsOf(a)), `空で読み取り：「表」の ${cells.length} 行が、前の画面の結果と同じ`, cells.slice(0, 3));
	const link = await R('.imp-t tbody tr').evaluateAll((L) => L.filter((tr) => tr.querySelector('button.nm')).map((tr) => tr.querySelector('.nm').textContent));
	const want = await o.page.evaluate(() => [...document.querySelectorAll('#result-tbody button[data-result-skill-id]')].map((e) => e.textContent));
	check(want.length > 20 && eq(link, want), '空で読み取り：説明を開けるスキルが、前の画面と同じ', [link.length, want.length]);
	await shot('empty');
	if (link.length) {
		await R('.imp-t button.nm').first().click();
		await n.page.waitForTimeout(400);
		check(await R('.imp-t button.nm').first().evaluate((e) => { const q = [...e.getRootNode().querySelectorAll('*')].filter((x) => x.children.length === 0 && !x.closest('.imp') && x.textContent.trim() === e.textContent && x.getClientRects().length); return q.length > 0; }), '空で読み取り：名前を押すと説明が出る');
		await shot('empty-skill');
		await n.page.keyboard.press('Escape');
	}
	if (!(await R('.imp').isVisible())) await R('#rail [data-id="still"]').click();

	/* 開き直す */
	for (const x of [o, n]) { await x.page.reload({ waitUntil: 'load' }); await boot(x.page, x === n); await x.page.waitForFunction(() => personResults.some(Boolean), null, { timeout: 30000 }); }
	await R('#rail [data-id="still"]').click();
	await n.page.waitForTimeout(600);
	const a2 = await snap(o.page), b2 = await snap(n.page);
	same(a2, b2, '開き直し');
	check(eq(a2.list, a.list) && eq(await table(), rowsOf(a)), '開き直しても、前の照合結果の表が出る');
	check(await n.page.evaluate(() => !persons.some((p) => p.files.length)) && await R('[data-run="stitch"]').isDisabled(), '開き直したあとは画像が0枚で、読み取りのボタンは押せない');
	await shot('reopen');
	await o.page.evaluate(() => { openDrawer('result'); });
	await o.page.waitForTimeout(600);
	await o.page.evaluate(() => { sendSetToDeckAlpha(0); });
	await o.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await R('.imp-deck [data-deck="0"]').click();
	await n.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 15000 }).catch(() => {});
	await n.page.waitForTimeout(900);
	const pa = await parents(o.page), pb = await parents(n.page);
	check(pa.length === 1 && eq(pa, pb), '開き直した結果を登録した親の中身が、前の画面で登録したものと同じ', [pa, pb]);
	const band = n.page.locator('.dads-band');
	check(await band.count() === 1 && await band.locator('[data-undo]').isVisible(), '開き直した結果を登録すると、持ち主と「取り消す」の帯が出る', await band.count());
	check(await R('#us-sh .u-parent').count() === 1 && await R('.imp-deck [data-deck]').count() === 1, '親の行に出て、登録のボタンは残りの1つになる');
	await shot('reopen-deck');
	if (await band.count()) {
		await band.locator('[data-undo]').click();
		await n.page.waitForTimeout(900);
		check((await parents(n.page)).length === 0 && await R('.imp-deck [data-deck]').count() === 2, '取り消すと、もう一度登録できる');
	}

	/* 読んだあとに因子周回を選ぶ */
	const ids = await n.page.evaluate(() => UmaPc.umastar.makeModel(UmaSkillDeckCore).poolIds().slice(0, 60));
	for (const x of [o, n]) await x.page.evaluate((list) => { deckTemplateManager.ops.commitAddPlan('検査', { add: list }); }, ids);
	await n.page.waitForTimeout(900);
	const a3 = await snap(o.page), b3 = await snap(n.page);
	check(!eq(a3.list, a.list), '読んだあとに因子周回を選ぶと、表の対象が変わる', a3.list.length);
	same(a3, b3, '選んだあと');
	check(eq(await table(), rowsOf(a3)), '選んだあと：枠の「表」も、読み直さずに変わる');
	check(o.errors.length + n.errors.length === 0, 'コンソールのエラー0', o.errors.concat(n.errors).slice(0, 4));
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); } finally { await browser.close(); if (server.close) await server.close(); if (lock.release) lock.release(); }
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
