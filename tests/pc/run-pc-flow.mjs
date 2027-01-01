// 3ツールを通した流れの検査。使い方: node tests/pc/run-pc-flow.mjs [--only=pc|sp|old] [--shots=出力フォルダ]
// 画像を入れる → 読み取って結合する → Deck に登録する → Deck で見る、を UmaStar・UmaExam のそれぞれで、
// 新しい画面（PC版・スマホ版）と今の画面、明・暗で通す。Deck に入る親の中身は、同じツールの間で全部同じになるはず。
// 画像は test-images/ の実物（Git に入れない。フォルダの名前は環境変数 UMA_PC_IMPORT_SETS でも渡せる）。無ければ止まる。test:visual と同じロックを取る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';
import { slot } from './lib/exam-new.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const DIR = 'test-images/' + (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5').split(',')[0];
if (!fs.existsSync(DIR)) { console.error('画像が無いので検査できません: ' + DIR); process.exit(3); }
const FILES = fs.readdirSync(DIR).filter((f) => /\.png$/i.test(f)).sort().map((f) => DIR + '/' + f);
const lock = acquireLock('tests/pc/run-pc-flow.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer(), browser = await chromium.launch(), SHOTS = arg('shots');
const FORMS = [['pc', 'PC版', 1440, 900], ['sp', 'スマホ版', 390, 844], ['old', '今の画面', 1440, 900]].filter((f) => !arg('only') || f[0] === arg('only'));
const TOOLS = [['special', 'UmaStar'], ['exam', 'UmaExam']];
const seen = {};

async function flow(tool, toolName, form, formName, w, h, scheme) {
	const name = `${toolName} ${formName} ${scheme === 'dark' ? '暗' : '明'}`, isNew = form !== 'old';
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: form === 'sp' });
	if (isNew) await ctx.addInitScript((f) => { localStorage.setItem('uma-' + f + ':trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); }, form);
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	page.setDefaultTimeout(60000);
	const shot = async (n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${tool}-${form}-${scheme}-${n}.png` }); } };
	const ready = () => page.waitForFunction((f) => window.UmaPc && UmaPc.shells && UmaPc.shells[f] && UmaPc.shells[f].root && UmaPc.shells[f].root.querySelector('button'), form);
	/** 地の明るさ（0〜255）。明・暗が効いているかを見る */
	const ground = () => page.evaluate((f) => { const s = window.UmaPc && UmaPc.shells && UmaPc.shells[f], e = s && s.root ? [...s.root.children].find((x) => !/^(STYLE|LINK|SLOT)$/.test(x.tagName)) : document.body; for (let x = e; x; x = x.parentElement || (x.getRootNode().host || null)) { const m = getComputedStyle(x).backgroundColor.match(/[\d.]+/g); if (m && (m.length < 4 || +m[3] > 0)) return (+m[0] + +m[1] + +m[2]) / 3; } return 255; }, form).catch(() => null);
	try {
		await page.goto(server.base + '/' + tool + '.html', { waitUntil: 'load' });
		await page.waitForFunction((t) => { try { return t === 'special' ? !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden') : skillList.length > 0; } catch (e) { return false; } }, tool);
		if (isNew) { await ready(); await closeNews(page); }
		await page.waitForTimeout(1200);
		const R = (q) => page.locator(form === 'sp' ? '#sp-root' : '#pc-root').locator(q);
		if (tool === 'special') await page.evaluate(() => {
			UmaSkillDeckCore.outside.setRace(UmaSkillDeckCore.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
			deckRosterPanel.ops.setFilter('style', 'senko');
			// 読み取る相手（因子周回のスキル）を足しておく
			deckTemplateManager.ops.commitAddPlan('検査', { add: UmaSkillDeckCore.taggedSkillPool().filter((s) => !/[◎×]$/.test(s.name)).slice(0, 200).map((s) => s.id) });
		});
		if (isNew) {
			if (tool === 'special') await R(form === 'pc' ? '#rail [data-id="still"]' : '[data-a="step"][data-v="3"]').click();
			const cell = form === 'pc' && tool === 'exam' ? await slot(R, 0) : R('.slot[data-slot="0"]');
			const [ch] = await Promise.all([page.waitForEvent('filechooser'), cell.click()]);
			await ch.setFiles(FILES);
			await page.waitForTimeout(500);
			if (form === 'sp') {
				await R('[data-run="only"]').click();
				await page.waitForFunction(() => document.querySelectorAll('#stitch-result-content img').length === 1 && !stitchInProgress && !stitchRefreshBusy);
				await page.waitForTimeout(800);
				check(await R('.spi-res img').first().isVisible(), `${name}：「結合だけ」で結合画像が出る`);
				await shot('0-only');
				await R('#pop .x').first().click();
				await page.waitForTimeout(500);
			}
			await R(form === 'pc' && tool === 'exam' ? '[data-run="start"]' : '[data-run="stitch"]').click();
		} else {
			await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'flow-in'; document.body.appendChild(i); });
			await page.setInputFiles('#flow-in', FILES);
			await page.evaluate(() => { const i = document.getElementById('flow-in'); addPersonFiles(0, Array.from(i.files)); i.remove(); processImagesAndStitch(); });
		}
		await page.waitForTimeout(800);
		await page.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy, null, { timeout: 300000, polling: 300 });
		await page.waitForTimeout(1200);
		const got = await page.evaluate(() => ({ found: personResults[0] ? personResults[0].detectedSkills.size || [...personResults[0].detectedSkills].length : 0, img: document.querySelectorAll('#stitch-result-content img').length }));
		check(got.found > 5 && got.img === 1, `${name}：読み取りと結合ができる（${got.found}種）`, got);
		await shot('1-result');
		if (isNew) {
			// PC版の UmaExam は、読み終わると結合画像が大きく開く。そのときは、その中のボタンを押す
			const inner = R('.view button:has-text("Deck (αテスト)に登録する")').locator('visible=true');
			await (await inner.count() ? inner : R('button:has-text("Deck (αテスト)に登録する")').locator('visible=true')).first().click();
		} else await page.evaluate(() => { sendSetToDeckAlpha(0); });
		await page.waitForFunction(() => document.querySelector('.dads-band'));
		await page.waitForTimeout(1200);
		await shot('2-sent');
		const g1 = await ground();

		await page.goto(server.base + '/deck-alpha.html', { waitUntil: 'load' });
		// Deck のスマホ版は、今の画面の JS が形を変えて出す（枠は無い）
		if (form === 'pc') await ready(); else await page.waitForFunction(() => window.__deckAlpha);
		await page.waitForTimeout(1500);
		const doc = await page.evaluate(async () => {
			const d = await DeckAlpha.store.load(), drop = ['id', 'date', 'img', 'mark', 'ed'];
			return d.parents.map((p) => JSON.stringify(p, (k, v) => (drop.includes(k) ? undefined : v)));
		});
		check(doc.length === 1, `${name}：Deck に親が1人入る`, doc);
		(seen[tool] = seen[tool] || []).push([name, doc[0]]);
		/* 技能試験の表を選んでから見る（UmaExam から来た親） */
		const text = await page.evaluate((f) => (f === 'pc' ? [...UmaPc.shells.pc.root.children].filter((e) => !/^(STYLE|LINK)$/.test(e.tagName)).map((e) => e.innerText).join('\n') : document.body.innerText), form);
		const names = await page.evaluate(async () => { const d = await DeckAlpha.store.load(), s = JSON.stringify(d.parents[0]); return DECK_ALPHA_DATA.skills.filter((x) => s.includes('"' + x.id + '"')).map((x) => x.name); });
		const shown = names.filter((n) => text.includes(n)).length;
		check(names.length > 5 && shown > 3, `${name}：Deck の表に、読み取ったスキルが並ぶ（${shown}／${names.length}種が画面の中）`, [names.slice(0, 5), text.slice(0, 300)]);
		const g2 = await ground();
		check(g1 !== null && g2 !== null && (scheme === 'dark' ? g1 < 110 && g2 < 110 : g1 > 180 && g2 > 180), `${name}：両方のページの地が${scheme === 'dark' ? '暗' : '明る'}い`, [g1, g2]);
		const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
		check(over <= 0, `${name}：Deck がページの横にはみ出さない`, over);
		await shot('3-deck');
	} catch (e) { check(false, `${name}：流れが止まらずに終わる`, String(e.message || e).slice(0, 600)); await shot('x').catch(() => {}); }
	check(errors.length === 0, `${name}：エラーが出ない`, errors.slice(0, 3));
	await ctx.close();
}

try {
	for (const [form, formName, w, h] of FORMS) for (const [tool, toolName] of TOOLS) for (const scheme of ['light', 'dark']) await flow(tool, toolName, form, formName, w, h, scheme);
	for (const [tool, toolName] of TOOLS) {
		const L = seen[tool] || [], odd = L.filter((x) => x[1] !== L[0][1]);
		check(L.length > 0 && odd.length === 0, `${toolName}：Deck に入る中身が、どの画面から登録しても同じ（${L.length}通り）`, odd.concat(L.slice(0, 1)));
	}
} finally {
	console.log(`${ok} OK / ${ng} NG`);
	await browser.close(); await server.close(); lock.release();
}
process.exit(ng ? 1 : 0);
