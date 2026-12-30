// スマホ版の UmaStar の順位表の検査。使い方: node tests/sp/run-sp-rank.mjs [--shots=出力フォルダ]
// 同じ条件で、今の画面（後ろにある）の順位表と、順位ごとの組・種類・Pt、入れたあとの中身、元に戻す1回の結果が同じかを見る。
// test:visual と同じロックを取る（同時に1本だけ）。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/sp/run-sp-rank.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);
try {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light', deviceScaleFactor: 2 });
	await ctx.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); } });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	const rest = (ms) => page.waitForTimeout(ms || 200);
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await closeNews(page);
	await rest(800);
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(350); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
	const S = (q) => page.locator('#sp-root').locator(q);
	const click = async (q) => { await S(q).first().click({ timeout: 8000 }); await rest(); };
	const state = () => page.evaluate(() => {
		const B = UmaPc.bridge, r = B.roster.getRoster(), c = B.sets.getCurrent();
		return JSON.stringify([r.cardIds, Object.entries(r.eventChoices || {}).sort(), r.umaId, c.set.skillIds || [], UmaSkillDeckCore.outside.getOptions().cards || c.set.cardIds || null]);
	});
	/** 順位表の中身：順位ごとの 種類・Pt・入っているサポカ。old は今の画面の小窓 */
	const read = (old) => page.evaluate((o) => {
		const root = o ? document : UmaPc.shells.sp.root;
		const table = [...root.querySelectorAll(o ? '.usd-rank-table' : '.rk-t')].find((t) => (o ? t.closest('.usd-modal:not([hidden])') : true));
		if (!table) return null;
		const box = table.parentElement, idOf = (b) => (o ? b.dataset.cardId : b.dataset.v);
		const common = [...box.querySelectorAll(o ? '.usd-rank-common button' : '.rk-common button')].map(idOf);
		const n = table.querySelectorAll('thead th:not(:first-child) button').length;
		const vals = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.className.includes(o ? 'usd-rank-v' : 'rk-v')).map((tr) => [...tr.querySelectorAll('td:not([class*="wait"])')].map((td) => td.textContent.replace(/[^\d—]/g, '')));
		const rows = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('th button'));
		const sets = Array.from({ length: n }, (x, i) => common.concat(rows.filter((tr) => tr.querySelectorAll('td')[i].querySelector('i')).map((tr) => idOf(tr.querySelector('th button')))).sort());
		return { n: n, done: !table.querySelector('[class*="rank-wait"],.rk-wait'), vals: vals, sets: sets };
	}, old);
	const ready = async (old) => { for (let i = 0; i < 300; i++) { const t = await read(old); if (t && t.done && t.n > 0) return t; await rest(200); } return read(old); };
	const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
	const oldClick = (q) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].pop(); if (e) e.click(); return !!e; }, q);
	const undo = async () => { await page.evaluate(() => UmaSkillDeckCore.performUndo()); await rest(500); };

	/* ---- 本育成（空の編成から） ---- */
	check(await S('.u-empty [data-a="rk"]').isVisible(), '何も選んでいないとき、本育成の画面の中に「オススメの組」が出る');
	await shot('390-blank');
	await page.evaluate(() => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), races = c.getUpcomingRaces().filter((x) => x.selectable !== false);
		c.outside.setRace(races[0]);
		B.roster.ops.setFilter('style', 'senko');
		B.roster.ops.setUma(src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder)[3].id);
	});
	await rest(600);
	check(await S('.us-tl [data-a="rk"].p').isVisible(), 'サポカが空のとき、道具の行の先頭に「オススメの組」が出る');
	await shot('390-empty');
	for (const sort of ['kinds', 'pt']) {
		await click('[data-a="rk"]');
		if (sort === 'pt') await click('[data-a="rk-sort"][data-v="pt"]');
		const mine = await ready(false);
		await shot('390-rank-' + sort);
		check(await oldClick('[data-usd-act="pick-set"]'), '今の画面の「オススメの組」を開く');
		await rest(300);
		if (sort === 'pt') await oldClick('.usd-modal:not([hidden]) [data-usd-act="outside-sort"][data-sort="pt"]');
		await rest(400);
		const theirs = await ready(true);
		check(!!mine && mine.n >= 2 && same(mine, theirs), `本育成（${sort}）：順位ごとの組・種類・Pt が今の画面と同じ（${mine && mine.n}組）`, { mine, theirs });
		const before = await state();
		await oldClick('.usd-modal:not([hidden]) [data-usd-act="outside-rank"][data-rank="1"]');
		await oldClick('.usd-modal:not([hidden]) [data-usd-act="setpick-apply"]');
		await rest(600);
		const byOld = await state();
		await undo();
		check(before === await state(), '今の画面で入れて、元に戻すと元どおり');
		await click('[data-a="rk-sel"][data-v="1"]');
		await click('[data-a="rk-apply"]');
		await rest(600);
		const byNew = await state();
		check(byNew === byOld && byNew !== before, `本育成（${sort}）：2位の組を入れたあとの中身が今の画面と同じ`, { byNew, byOld });
		await shot('390-applied-' + sort);
		await click('.us-tl [data-a="undo"]');
		await rest(500);
		check(await state() === before, '新しい画面の「元に戻す」1回で戻る');
	}
	await click('[data-a="rk"]');
	await ready(false);
	await click('.rk-t .rk-name');
	check(await S('.rk [data-a="rk-back"]').isVisible(), 'サポカの名前を押すと、イベントと取得できるスキルが出る');
	await shot('390-rank-card');
	await click('[data-a="rk-back"]');
	check(await S('.rk-t').isVisible(), '順位表へ戻れる');
	await page.goBack();
	await rest(600);
	await click('[data-a="rk"]');
	await page.goBack();
	await rest(1500);
	check(await page.evaluate(() => UmaPc.shells.sp.root.querySelector('#pop').hidden), '計算中に閉じられて、閉じたままになる');

	/* ---- 因子周回 ---- */
	await click('[data-a="step"][data-v="2"]');
	for (const sort of ['kinds', 'pt']) {
		await click('.us-tl [data-a="osu"]');
		await ready(false);
		if (sort === 'pt') { await click('[data-a="rk-fsort"][data-v="pt"]'); await rest(600); }
		const mine = await ready(false);
		await shot('390-factor-' + sort);
		check(await oldClick('[data-usd-act="outside-open"]'), '今の画面のオススメサポを開く');
		await rest(500);
		if (await page.evaluate(() => { const b = document.querySelector('.usd-modal:not([hidden]) [data-usd-act="outside-sort"][aria-pressed="false"]'); return !!b; }) && sort === 'pt') await oldClick('.usd-modal:not([hidden]) [data-usd-act="outside-sort"][data-sort="pt"]');
		if (sort === 'kinds') await oldClick('.usd-modal:not([hidden]) [data-usd-act="outside-sort"][data-sort="kinds"]');
		await rest(600);
		const theirs = await ready(true);
		check(!!mine && mine.n >= 2 && same(mine, theirs), `因子周回（${sort}）：順位ごとの組・種類・Pt が今の画面と同じ（${mine && mine.n}組）`, { mine, theirs });
		const before = await state();
		await oldClick('.usd-modal:not([hidden]) [data-usd-act="outside-rank"][data-rank="1"]');
		await rest(300);
		await oldClick('.usd-modal:not([hidden]) [data-usd-act="outside-add"]');
		await rest(600);
		const byOld = await state();
		await undo();
		check(before === await state(), '今の画面で追加して、元に戻すと元どおり');
		await click('[data-a="rk-fsel"][data-v="1"]');
		await rest(800);
		await click('[data-a="oadd"]');
		await rest(600);
		const byNew = await state();
		check(byNew === byOld && byNew !== before, `因子周回（${sort}）：2位の組を足したあとの中身が今の画面と同じ`, { byNew, byOld });
		await click('.us-tl [data-a="undo"]');
		await rest(500);
		check(await state() === before, '新しい画面の「元に戻す」1回で戻る');
	}
	await click('.us-tl [data-a="osu"]');
	const t1 = await ready(false);
	await click('.ocs [data-a="o-exc"]');
	await rest(500);
	const t2 = await ready(false);
	check(!!t2 && !same(t1.sets, t2.sets), 'サポカを外すと、順位表も計算し直す');
	await click('[data-a="o-allback"]');
	await rest(500);
	check(same((await ready(false)).sets, t1.sets), '戻すと元の順位表になる');
	await click('[data-a="o-count"]');
	await click('[data-a="o-setc"][data-v="3"]');
	await rest(600);
	const t3 = await ready(false);
	check(!!t3 && t3.sets.every((s) => s.length === 3), '枚数を3枚にすると、順位表の組も3枚', t3 && t3.sets);

	/* ---- 大きさと明暗 ---- */
	for (const [w, h] of [[360, 640], [390, 844], [430, 932], [844, 390]]) {
		for (const scheme of ['light', 'dark']) {
			await page.setViewportSize({ width: w, height: h });
			await page.emulateMedia({ colorScheme: scheme });
			await rest(700);
			const fit = await page.evaluate(() => {
				const r = UmaPc.shells.sp.root, t = r.querySelector('.rk-t'), b = t && t.closest('.u-panelbody');
				return { x: document.documentElement.scrollWidth - innerWidth, t: t ? t.getBoundingClientRect().right - b.getBoundingClientRect().right : null, bx: b ? b.scrollWidth - b.clientWidth : null };
			});
			check(fit.x <= 0 && fit.t !== null && fit.t <= 0.5 && fit.bx <= 1, `${w}×${h} ${scheme}：順位表がはみ出さない`, fit);
			const seen = await page.evaluate(() => { const r = UmaPc.shells.sp.root, t = r.querySelector('.rk-t'), b = t.closest('.u-panelbody'); b.scrollTop = 0; const v = b.getBoundingClientRect(); return [...t.querySelectorAll('tbody tr.rk-v')].filter((e) => { const q = e.getBoundingClientRect(); return q.top >= v.top - 1 && q.bottom <= v.bottom + 1; }).length; });
			check(seen === 2, `${w}×${h} ${scheme}：開いた所で種類と Pt の行が見える`, seen);
			await shot(`${w}-${scheme}-factor`);
		}
	}
	check(errors.length === 0, '画面のエラーが0件', errors.slice(0, 3));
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
