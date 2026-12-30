// スマホ版の UmaStar の行と札の印・脚質オススメの説明・育成ウマ娘のデータが読めないときを確かめる（T478 の続き）。
// 使い方: node tests/sp/run-sp-marks.mjs [--shots=出力フォルダ]。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/sp/run-sp-marks.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 600))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（4分）'); process.exit(1); }, 4 * 60 * 1000);
const errors = [];

const open = async (prepare) => {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light', deviceScaleFactor: 2 });
	await ctx.addInitScript(() => { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
	if (prepare) await prepare(page);
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await closeNews(page);
	await page.waitForTimeout(800);
	const rest = (ms) => page.waitForTimeout(ms || 300);
	const S = (q) => page.locator('#sp-root').locator(q);
	return { ctx, page, rest, S, shot: async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(350); await page.screenshot({ path: path.join(shots, name + '.png') }); } } };
};

try {
	const o = await open();
	await o.page.evaluate(() => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources();
		c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
		B.roster.ops.setFilter('style', 'senko');
		B.roster.ops.setUma(src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder)[3].id);
		const seen = new Set(), pick = [];
		// フレンドのサポカを1枚まぜる
		const all = src.supportCard.entries.slice().reverse(), friend = all.find((x) => x.typeOrder === 6 && x.rarity === 'SSR');
		if (friend) { pick.push(friend.id); seen.add(friend.charaName); }
		for (const x of all) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
		B.roster.ops.changeCards(c.sortCardIdsByType(pick));
	});
	await o.rest(900);
	for (const [w, h] of [[360, 640], [390, 844]]) {
		await o.page.setViewportSize({ width: w, height: h });
		await o.rest(800);
		const m = await o.page.evaluate(() => {
			const r = UmaPc.shells.sp.root, chips = [...r.querySelectorAll('.us-q .src i')].filter((e) => e.getClientRects().length);
			// 字そのものの枠が、自分の欄（札・カードの幅）からはみ出していないか
			const spill = (e) => { const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), b = (e.closest('.us-mh') || e).getBoundingClientRect(); return t.width > 0 && (t.left < b.left - 1 || t.right > b.right + 1 || (!!e.closest('.us-lu') && t.right > innerWidth)); };   // 行は、ほかのページの分が画面の右にある
			const cut = [...r.querySelectorAll('.us-lu .us-mh b, .us-lu .us-mh .mi, .us-q .src i, .us-lu .u-typebadge')].filter((e) => e.getClientRects().length && spill(e)).map((e) => e.className + ':' + e.textContent);
			const out = chips.filter((e) => { const row = e.closest('.us-q').getBoundingClientRect(), b = e.getBoundingClientRect(); return b.right > row.right + 0.5; }).map((e) => e.textContent);
			return { chips: [...new Set(chips.map((e) => e.textContent))], scen: (r.querySelector('.us-mh[data-a="mem"] .u-typebadge') || {}).textContent || '', cut: cut, out: out, wide: document.documentElement.scrollWidth > innerWidth };
		});
		check(!m.chips.includes('育') && !m.chips.includes('継') && !m.chips.includes('祭') && !m.chips.includes(''), `${w}px：行の札に「育」「継」が無い（出た字：${m.chips.join('・')}）`, m.chips);
		check(m.scen === 'シ', `${w}px：上のカードのシナリオの札が「シ」`, m.scen);
		check(m.cut.length === 0 && m.out.length === 0 && !m.wide, `${w}px：札とカードの字が切れない・はみ出さない`, m);
		await o.shot(`${w}-marks`);
	}

	/* 脚質オススメの説明（長押し） */
	await o.S('[data-a="step"][data-v="2"]').first().click();
	await o.rest(600);
	await o.S('.us-tl [data-a="osu"]').click();
	await o.rest(1500);
	const tab = o.S('.us-tabs [data-v="sty"]');
	const box = await tab.boundingBox();
	const cdp = await o.ctx.newCDPSession(o.page);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
	await o.rest(700);
	const tipNow = () => o.page.evaluate(() => { const e = UmaPc.shells.sp.root.querySelector('.u-tip'); if (!e || e.hidden) return ''; const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && b.width > 40 ? e.innerText : 'はみ出し'; });
	const held = await tipNow();
	await o.shot('390-sty-tip');
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await o.rest(600);
	check(/まとめて追加します/.test(held), '「脚質オススメ」を長押しすると説明が出る', held);
	check(await tab.getAttribute('aria-pressed') === 'false', '長押しでは、欄が切り替わらない');
	await tab.tap();
	await o.rest(1500);
	check(await o.S('.us-tabs [data-v="sty"]').getAttribute('aria-pressed') === 'true', '短く押すと、脚質オススメに切り替わる');
	await o.ctx.close();

	/* 育成ウマ娘のデータだけ読めない */
	const p = await open((page) => page.route('**/data/training-umamusume.json*', (r) => r.abort()));
	const up = await p.page.evaluate(() => { const r = UmaPc.shells.sp.root; return { stp: r.querySelectorAll('.us-stp button').length, lineup: r.querySelectorAll('.us-lu .us-mh').length, fail: /画面を作れ/.test(r.querySelector('.pc').innerText) }; });
	check(up.stp > 0 && up.lineup > 0 && !up.fail, '育成ウマ娘のデータだけ読めなくても、画面が出る', up);
	await p.S('.us-mh[data-a="card"], .us-mh[data-a="card"][data-v="0"]').first().click();
	await p.rest(900);
	check(await p.S('#us-pan #us-list [data-a="setc"]').count() > 0, 'サポカは選べる');
	await p.shot('390-no-uma');
	await p.ctx.close();

	check(errors.filter((e) => !/training-umamusume/.test(e)).length === 0, '画面のエラーが0件', errors.slice(0, 3));
} catch (e) {
	check(false, '検査の途中で例外', String(e && e.stack || e));
	if (errors.length) console.log('画面のエラー: ' + errors.slice(0, 3).join(' / ').slice(0, 900));
} finally {
	clearTimeout(limit);
	await browser.close();
	server.close && server.close();
	lock.release && lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exit(ng === 0 ? 0 : 1);
