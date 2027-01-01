// UmaStar の新しい画面のサポカの順位表の検査。使い方: node tests/pc/run-pc-rank.mjs [--shots=出力フォルダ]
// 同じ条件で、順位ごとの組・種類・Pt、入れたあとの中身、元に戻す1回の結果が、今の画面に順位表があった版と同じかを見る。
// 今の画面の表はもう無いので、その版（0cf2ba2）で取っておいた値 rank-table-expected.json と比べる。取り直しは、その版の写しを UMA_TEST_ROOT に渡して --record。
// data/ を変えて違ったら、差がデータの分だけかを見てから取り直す。
// test:visual と同じロックを取る（同時に1本だけ）。
import { closeNews } from './lib/news.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer, REPO_ROOT } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

/* 順位表は製品で隠している（js/pc/umastar/rank.js の V.showRank = false）間、値の比べは回さない（UMA_RANK_CHECK=1 で回せる）。
 * 順位表を出すときは、製品の側で次を直してから、値を取り直すこと:
 *  - 本育成の組（rankSets）は、決まり C-685（友人0・種類は自由）に合わせる。今は「5種類以上・友人1枚」の初めの値で計算する。
 *  - 2位から下は「N種類以上」を保たない（outsideKindsSteps は1位が満たせば種類を求めないまま返る）。 */
if (process.env.UMA_RANK_CHECK !== '1' && fs.readFileSync(path.join(REPO_ROOT, 'js/pc/umastar/rank.js'), 'utf8').includes('V.showRank = false')) {
	console.log('順位表は隠しているので回さない（UMA_RANK_CHECK=1 で回せる）');
	console.log('UmaStar の新しい画面の順位表の検査: OK 0・NG 0');
	process.exit(0);
}
const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-rank.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const FILE = new URL('./rank-table-expected.json', import.meta.url), record = process.argv.includes('--record');
const saved = record ? { race: null, steps: [] } : JSON.parse(fs.readFileSync(FILE, 'utf8'));
let step = 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);
try {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	// 順位表はいま画面に出していない。中身の検査のときだけ出す
	await ctx.route('**/js/pc/umastar/rank.js*', async (r) => { const t = await (await r.fetch()).text(); if (!t.includes('V.showRank = false')) throw new Error('rank.js の切り替えが見つからない'); await r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: t.replace('V.showRank = false', 'V.showRank = true') }); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await closeNews(page);
	const rest = (ms) => page.waitForTimeout(ms || 200);
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(300); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
	const S = (q) => page.locator('#pc-root').locator(q);
	const click = async (q) => { await S(q).first().click({ timeout: 8000 }); await rest(); };
	const state = () => page.evaluate(() => {
		const B = UmaPc.bridge, r = B.roster.getRoster(), c = B.sets.getCurrent();
		return JSON.stringify([r.umaId, r.cardIds, Object.entries(r.eventChoices || {}).sort(), c.set.skillIds || [], UmaSkillDeckCore.outside.getOptions().cards]);
	});
	const undos = () => page.evaluate(() => UmaSkillDeckCore.undoCount());
	/** 新しい画面の表 */
	const read = () => page.evaluate(() => {
		const root = UmaPc.shell.root, t = root.querySelector('.rk-t');
		if (!t) return null;
		return { done: !t.querySelector('.rk-wait'), on: [...t.querySelectorAll('.rk-r')].findIndex((r) => r.classList.contains('on')), training: [...t.querySelectorAll('.rk-r .tr')].every((d) => d.textContent === 'Coming Soon'),
			rows: [...t.querySelectorAll('.rk-r')].map((r) => { const n = [...r.querySelectorAll('.n')].map((d) => Number(d.textContent.replace(/,/g, ''))); return [n[0], n[1], [...r.querySelectorAll('.rk-m')].map((m) => m.dataset.card).sort().join()]; }) };
	});
	const ready = async () => { let t = null; for (let i = 0; i < 400; i++) { t = await read(); if (t && t.done && t.rows.length) return t; await rest(100); } return t; };
	/** 今の画面の小窓の表（--record のときだけ、実物を読んで取っておく） */
	const old = async (kind, sort) => {
		if (!record) return saved.steps[step++];
		const v = await popup(kind, sort);
		saved.steps.push(v);
		return v;
	};
	/** 今の画面の小窓で、その順位を入れたあとの中身。--record のときは実際に入れる（reset で戻す） */
	const oldApplied = async (kind, sort, press, reset) => {
		if (!record) return saved.steps[step++];
		await popup(kind, sort, press);
		await rest(400);
		const v = await state();
		saved.steps.push(v);
		if (reset) await undo();
		return v;
	};
	const popup = (kind, sort, press) => page.evaluate(async ([k, s, n]) => {
		const wait = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 120000) throw new Error('順位表が終わらない'); await new Promise((r) => setTimeout(r, 50)); } };
		const at = `[data-usd-el="${k === 'set' ? 'setpick-modal' : 'outside-modal'}"]`, q = (x) => document.querySelector(at + ' ' + x), num = (d) => Number(d.textContent.replace(/,/g, ''));
		document.querySelector(`[data-usd-act="${k === 'set' ? 'pick-set' : 'outside-open'}"]`).click();
		const done = () => wait(() => q('.usd-rank-table') && !q('.usd-rank-wait') && q('.usd-rank-v td'));
		await done();
		if (q(`[data-sort="${s}"]`).getAttribute('aria-pressed') !== 'true') { q(`[data-sort="${s}"]`).click(); await done(); }
		const t = q('.usd-rank-table'), v = [...t.querySelectorAll('.usd-rank-v')].map((r) => [...r.querySelectorAll('td')].map(num));
		const common = [...document.querySelectorAll(at + ' .usd-rank-common [data-card-id]')].map((b) => b.dataset.cardId), sets = v[0].map(() => common.slice());
		t.querySelectorAll('.usd-rank-card').forEach((r) => [...r.querySelectorAll('td')].forEach((d, i) => { if (d.querySelector('.usd-rank-mark')) sets[i].push(r.querySelector('[data-card-id]').dataset.cardId); }));
		const rows = v[0].map((x, i) => [x, v[1][i], sets[i].sort().join()]);
		if (n === undefined) { q(`[data-usd-act="${k === 'set' ? 'setpick-close' : 'outside-close'}"]`).click(); return rows; }
		q(`[data-usd-act="outside-rank"][data-rank="${n}"]`).click();
		await new Promise((r) => setTimeout(r, 200));
		q(`[data-usd-act="${k === 'set' ? 'setpick-apply' : 'outside-add'}"]`).click();
		return rows;
	}, [kind, sort, press]);
	const undo = async () => { await click('[data-a="undo"]'); await rest(300); };

	/* ---- 入口 ---- */
	check(await S('#us-lu [data-a="rk"].p').isVisible(), '編成が空のとき、編成の行に「オススメの組」が出る');
	await shot('empty');
	// レースは日がたつと一覧から消えるので、取っておいた物を使う
	const setup = () => page.evaluate((race) => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), races = c.getUpcomingRaces().filter((x) => x.selectable !== false);
		race = race || races[0];
		c.outside.setRace(race);
		B.roster.ops.setFilter('style', 'senko');
		B.roster.ops.setUma(src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder)[3].id);
		return race;
	}, saved.race).then((r) => { saved.race = r; });

	/* ---- 本育成 ---- */
	for (const cond of ['空の編成', '育成ウマ娘とレースのある編成']) {
		if (cond !== '空の編成') { await setup(); await rest(500); }
		await click('#us-lu [data-a="rk"]');
		for (const sort of ['kinds', 'pt']) {
			await click(`[data-a="rk-sort"][data-v="${sort}"]`);
			const mine = await ready(), theirs = await old('set', sort);
			check(mine.rows.length === 5 && same(mine.rows, theirs) && mine.training && mine.on === 0, `オススメの組・${sort}・${cond}：5組とも今の画面の表と同じ`, [mine, theirs]);
			await shot('set-' + sort + (cond === '空の編成' ? '-blank' : ''));
		}
		await click('#us-lu [data-a="rk"]');
		check(await S('.rk-t').count() === 0, 'もう一度押すと欄が閉じる・' + cond);
	}
	await click('#us-lu [data-a="rk"]');
	await click('[data-a="rk-sort"][data-v="kinds"]');
	await ready();
	await click('.rk-r[data-v="2"] th button');
	check((await read()).on === 2 && (await S('.u-panelfoot').innerText()).includes('3位の組'), '順位を押すと、その組が選ばれる');
	await click('[data-a="rk-card"]');
	check((await S('#pop').innerText()).includes('取得できるスキル'), 'サポカを押すと、イベントとスキルの小窓が出る');
	await shot('set-card');
	await page.keyboard.press('Escape');
	await rest();
	const before = await state(), n0 = await undos();
	if (!(await S('.rk-t').count())) { await click('#us-lu [data-a="rk"]'); await ready(); await click('.rk-r[data-v="2"] th button'); }
	await click('[data-a="rk-apply"]');
	await rest(400);
	const mine = await state(), sumNew = await page.evaluate(() => [UmaPc.shell.root.querySelector('#us-total').textContent, document.querySelector('[data-usd-el="set-total-num"]').textContent].map((x) => Number(x.replace(/[^\d]/g, ''))));
	check(mine !== before && await undos() === n0 + 1 && await S('.rk-t').count() === 0, 'この組を入れる：6枚が入り、「元に戻す」は1回ぶん');
	check(sumNew[0] > 0 && sumNew[0] === sumNew[1], '入れたあとの合計が、今の画面の合計と同じ', sumNew);
	await shot('set-applied');
	await undo();
	check(await state() === before, '元に戻す1回で、入れる前と同じになる');
	check(await oldApplied('set', 'kinds', 2) === mine, '今の画面で同じ順位を入れたときと、サポカも選択肢も同じ');
	if (!record) {   // 因子周回は、この組を入れた状態から見る
		await click('#us-lu [data-a="rk"]'); await ready(); await click('.rk-r[data-v="2"] th button'); await click('[data-a="rk-apply"]'); await rest(400);
		check(await state() === mine, '同じ順位をもう一度入れると、同じ中身になる');
	}

	/* ---- 因子周回（本育成はいま入れた組のまま） ---- */
	await click('[data-a="out"]');
	for (const sort of ['kinds', 'pt']) {
		await click(`[data-a="o-rksort"][data-v="${sort}"]`);
		const a = await ready(), b = await old('factor', sort);
		check(a.rows.length === 5 && same(a.rows, b) && a.training, `オススメサポ・${sort}：5組とも今の画面の表と同じ`, [a, b]);
		await shot('out-' + sort);
	}
	// 途中で今の画面の小窓を開いたので、計算し直してから選ぶ
	await click('[data-a="o-rksort"][data-v="kinds"]');
	await ready();
	await click('.rk-r[data-v="1"] th button');
	const sel = await page.evaluate(() => { const r = UmaPc.shell.root, on = r.querySelector('.rk-r.on'); return [[...on.querySelectorAll('.rk-m')].map((m) => m.dataset.card).sort().join(), [...r.querySelectorAll('.ocs .ocard')].map((c) => c.dataset.card).sort().join()]; });
	check(sel[0] === sel[1] && sel[0] !== '', '順位を押すと、下のサポカがその組になる', sel);
	const f0 = await state(), u0 = await undos();
	await click('[data-a="oadd"]');
	await rest(400);
	const f1 = await state();
	check(f1 !== f0 && await undos() === u0 + 1, '追加：選んだ順位のスキルとサポカが入り、「元に戻す」は1回ぶん');
	await undo();
	check(await state() === f0, '追加も、元に戻す1回で戻る');
	const g1 = await oldApplied('factor', 'kinds', 1, true);
	check(g1 === f1, '今の画面で同じ順位を足したときと、スキルもサポカも同じ', [f1, g1]);

	/* ---- 因子周回の条件を変える ---- */
	await click('[data-a="out"]');
	await ready();
	const pinId = await page.evaluate(() => UmaPc.shell.root.querySelector('.or [data-a="o-pin"][aria-pressed="false"]').dataset.v);
	await click(`[data-a="o-pin"][data-v="${pinId}"]`);
	let t = await ready();
	check(same(t.rows, await old('factor', 'kinds')) && await S(`[data-a="o-pin"][data-v="${pinId}"][aria-pressed="true"]`).count() === 1, 'スキルを固定すると計算し直し、今の画面の表と同じ', t);
	const outCard = await page.evaluate(() => UmaPc.shell.root.querySelector('[data-a="o-exc"]').dataset.v);
	await click(`[data-a="o-exc"][data-v="${outCard}"]`);
	t = await ready();
	const excOk = !t.rows.some((r) => r[2].split(',').includes(outCard));
	check(excOk && same(t.rows, await old('factor', 'kinds')), 'サポカを外すと、どの組にも出ず、今の画面の表と同じ', [outCard, t]);
	await click('[data-a="o-count"]');
	await click('[data-a="o-setc"][data-v="4"]');
	t = await ready();
	check(t.rows.every((r) => r[2].split(',').length === 4) && same(t.rows, await old('factor', 'kinds')), '4枚にすると、4枚の組になり、今の画面の表と同じ', t);
	await click('[data-a="o-slot"]');
	await S('[data-a="o-take"]:not([disabled])').nth(5).click();
	await rest();
	t = await ready();
	const pinCard = await page.evaluate(() => UmaSkillDeckCore.outside.getOptions().pinned[0]);
	check(!!pinCard && same(t.rows, await old('factor', 'kinds')), 'サポカを固定すると、今の画面の表と同じ', [pinCard, t]);
	await click(`[data-a="o-unpin"][data-v="${pinCard}"]`);
	await ready();
	await click('[data-a="o-types"]');
	await click('[data-a="o-type"][data-v="1"][data-d="1"]');
	t = await ready();
	check(same(t.rows, await old('factor', 'kinds')), '種類を指定すると、今の画面の表と同じ', t);
	await page.keyboard.press('Escape');
	await rest();
	await click('[data-a="o-allback"]');
	t = await ready();
	check(same(t.rows, await old('factor', 'kinds')) && await page.evaluate(() => UmaSkillDeckCore.outside.getExcluded().length) === 0, 'すべて戻すと、今の画面の表と同じ', t);
	await page.evaluate(() => UmaPc.bridge.roster.ops.setFilter('style', 'sashi'));
	await rest(600);
	t = await ready();
	check(same(t.rows, await old('factor', 'kinds')), '欄を開いたまま脚質を変えると、計算し直す', t);

	/* ---- 途中でやめる ---- */
	await click('[data-a="o-rksort"][data-v="pt"]');
	await page.evaluate(() => UmaPc.shell.root.querySelector('.u-panelhead .x').click());
	await rest(2500);
	check(await S('.u-panel').count() === 0, '計算の途中で閉じると、欄は出てこない');

	/* ---- 3つの幅と明暗 ---- */
	for (const w of [1280, 1440, 1920]) for (const dark of [false, true]) {
		await page.setViewportSize({ width: w, height: w === 1280 ? 720 : w === 1440 ? 900 : 1080 });
		await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
		await rest(500);
		for (const k of ['rk', 'out']) {
			await click(`#us-lu [data-a="${k}"]`);
			await ready();
			await rest();
			const m = await page.evaluate(() => {
				const r = UmaPc.shell.root, t = r.querySelector('.rk'), b = r.querySelector('.u-panelbody'), p = r.querySelector('.u-panel').getBoundingClientRect(), hd = [...r.querySelectorAll('.rk-c')].map((x) => x.getBoundingClientRect().width);
				return { page: document.documentElement.scrollWidth - innerWidth, table: t.scrollWidth - t.clientWidth, body: b.scrollWidth - b.clientWidth, right: Math.round(p.right - innerWidth), minCol: Math.round(Math.min(...hd)), cols: hd.length, dark: r.querySelector('.pc').classList.contains('dark') };
			});
			check(m.page <= 0 && m.table <= 0 && m.body <= 0 && m.right <= 0 && m.minCol >= 22 && m.dark === dark, `${w}・${dark ? 'ダーク' : 'ライト'}・${k}：はみ出さない`, m);
			await shot(`${w}-${dark ? 'dark' : 'light'}-${k}`);
			await click('.u-panelhead .x');
		}
	}
	check(errors.length === 0, 'エラーが出ない', errors);
	if (record && !ng) fs.writeFileSync(FILE, JSON.stringify(saved, null, '\t') + '\n');
	else if (!record) check(step === saved.steps.length, '取っておいた値を全部使った', [step, saved.steps.length]);
} catch (e) { ng++; console.log('[NG] 途中で止まった … ' + (e.stack || e)); } finally {
	clearTimeout(limit);
	await browser.close();
	await server.close();
	lock.release();
}
console.log(`UmaStar の新しい画面の順位表の検査: OK ${ok}・NG ${ng}`);
process.exit(ng ? 1 : 0);
