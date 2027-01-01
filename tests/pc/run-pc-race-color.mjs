// UmaStar の上の帯の色が、選んでいるレース（未選択・芝・ダート）に付いていくかの検査。使い方: node tests/pc/run-pc-race-color.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る。緑・茶の直書きが残っていないことも、3つの状態で画面の全部の要素の色を読んで見る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-race-color.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 900))); } };
const server = await startServer();
const browser = await chromium.launch();
const BAND = { light: { none: 'rgb(102, 98, 90)', turf: 'rgb(23, 71, 43)', dirt: 'rgb(143, 95, 38)' }, dark: { none: 'rgb(61, 58, 53)', turf: 'rgb(16, 54, 32)', dirt: 'rgb(116, 80, 31)' } };
const RAIL = { light: 'rgb(28, 26, 23)', dark: 'rgb(15, 14, 13)' };
/** 芝だけ・ダートだけの色。ほかの状態で出ていたら直書きの残り */
const ONLY = { turf: ['rgb(23, 71, 43)', 'rgb(31, 90, 55)', 'rgb(15, 54, 32)', 'rgb(16, 54, 32)', 'rgb(143, 214, 168)', 'rgb(185, 230, 200)', 'rgb(63, 154, 99)'], dirt: ['rgb(143, 95, 38)', 'rgb(122, 81, 32)', 'rgb(116, 80, 31)', 'rgb(185, 138, 69)', 'rgb(122, 77, 29)', 'rgb(168, 116, 58)'] };
try {
	for (const theme of ['light', 'dark']) {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme });
		await ctx.addInitScript(() => {
			localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new');
			// 枠ができた瞬間からの、帯の色の名前
			window.__races = [];
			new MutationObserver(() => { const h = document.getElementById('pc-root'), f = h && h.shadowRoot && h.shadowRoot.querySelector('.pc'); if (f && !window.__w) { window.__w = 1; window.__races.push(f.dataset.race); new MutationObserver(() => window.__races.push(f.dataset.race)).observe(f, { attributes: true, attributeFilter: ['data-race'] }); } }).observe(document, { childList: true, subtree: true });
		});
		const page = await ctx.newPage(), errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		const load = async (first) => {
			if (first) await page.goto(server.base + '/special.html', { waitUntil: 'load' }); else await page.reload({ waitUntil: 'load' });
			await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
			await closeNews(page);
			await page.waitForTimeout(500);
		};
		const look = () => page.evaluate(() => { const q = (s) => UmaPc.shell.root.querySelector(s), c = (s) => getComputedStyle(q(s)).backgroundColor; return { race: q('.pc').dataset.race, top: c('.u-topbar'), pt: c('.u-ptbar'), rail: c('.u-rail') }; });
		const race = (kind) => page.evaluate((k) => { const c = UmaSkillDeckCore; c.outside.setRace(k === 'none' ? null : c.getUpcomingRaces().find((r) => r.selectable !== false && r.surface === k)); }, kind);
		const same = (s, k) => s.race === k && s.top === BAND[theme][k] && s.pt === BAND[theme][k] && s.rail === RAIL[theme];
		const strays = (kind) => page.evaluate(([bad]) => {
			const out = new Set();
			for (const e of UmaPc.shell.root.querySelectorAll('*')) { if (!e.getClientRects().length) continue; const c = getComputedStyle(e); for (const p of ['backgroundColor', 'color', 'borderTopColor', 'borderLeftColor', 'borderBottomColor', 'borderRightColor', 'fill', 'stroke']) if (bad.includes(c[p]) && (p.startsWith('border') ? parseFloat(c[p.replace('Color', 'Width')]) > 0 : true)) out.add(p + ' ' + c[p] + ' ' + e.tagName + '.' + (e.getAttribute('class') || '')); }
			return [...out];
		}, [(kind === 'turf' ? [] : ONLY.turf).concat(kind === 'dirt' ? [] : ONLY.dirt)]);
		const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${theme}-${name}.png`) }); } };
		await load(true);
		check(same(await look(), 'none'), theme + '：はじめ（レース未選択）は灰。左の列は黒', await look());
		await page.evaluate(() => {
			const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), uma = src.trainingUmamusume.entries[4], seen = new Set([uma.charaName]), pick = [];
			B.roster.ops.setUma(uma.id);
			for (const x of src.supportCard.entries.slice().reverse()) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
			B.roster.ops.changeCards(c.sortCardIdsByType(pick));
		});
		for (const kind of ['turf', 'dirt', 'none', 'dirt', 'turf']) {
			await race(kind);
			await page.waitForTimeout(700);
			check(same(await look(), kind), `${theme}：レースを ${kind} にすると帯の色が変わる`, await look());
			for (const v of ['区間', '効果', '入手元']) {
				await page.locator('#pc-root .u-topbar').getByRole('button', { name: v, exact: true }).click();
				await page.waitForTimeout(300);
				const s = await strays(kind);
				check(s.length === 0, `${theme} ${kind} 並べ方 ${v}：ほかの状態の緑・茶が残っていない`, s);
				await shot(kind + '-' + v);
			}
		}
		// セットの切り替え・元に戻す・開き直し
		await race('dirt');
		await page.evaluate(() => UmaPc.bridge.sets.ops.commitNameEdit('ダート'));
		await page.waitForTimeout(400);
		await page.evaluate(() => { const B = UmaPc.bridge; B.sets.ops.selectSet(''); B.sets.ops.resetDraft(); UmaSkillDeckCore.outside.setRace(null); });
		await page.waitForTimeout(500);
		check(same(await look(), 'none'), theme + '：新しいセットにすると灰', await look());
		const id = await page.evaluate(() => { const t = UmaSkillDeckCore.getUserData().templates.find((x) => x.name === 'ダート'); UmaPc.bridge.sets.ops.selectSet(t.templateId); return t.templateId; });
		await page.waitForTimeout(500);
		check(!!id && same(await look(), 'dirt'), theme + '：保存したセットを選ぶと土', await look());
		await load();
		check(same(await look(), 'dirt') && await page.evaluate(() => window.__races.every((r) => r === 'dirt')), theme + '：開き直しても土のまま。途中で別の色が出ない', [await look(), await page.evaluate(() => window.__races)]);
		await page.evaluate(() => UmaPc.shell.go('import'));
		await page.waitForTimeout(700);
		check((await strays('dirt')).length === 0, theme + '：読み取りの画面にも、芝の緑が残っていない', await strays('dirt'));
		await shot('import');
		check(errors.length === 0, theme + '：エラー0', errors);
		await ctx.close();
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`\nOK ${ok} / NG ${ng}\n=== 総合: ${ng ? 'NG' : 'OK'} ===`);
process.exitCode = ng ? 1 : 0;
