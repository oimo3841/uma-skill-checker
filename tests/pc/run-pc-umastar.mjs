// UmaStar の新しい画面の通しの検査。使い方: node tests/pc/run-pc-umastar.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る（同時に1本だけ）。編成5つの合計が今の画面と同じか、操作が今の画面に届くか、元に戻すが効くか、エラーが出ないかを見る。
import { closeNews } from './lib/news.mjs';
import { dialChecks, dialZoomChecks } from './lib/dial.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-umastar.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 400))); } };
const server = await startServer();
const browser = await chromium.launch();
try {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await closeNews(page);
	const rest = (ms) => page.waitForTimeout(ms || 150);
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(300); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
	const S = (q) => page.locator('#pc-root').locator(q);
	const click = async (q) => { await S(q).first().click(); await rest(); };
	// オススメサポの入口は1つ。開いてから欄の上の切り替えで因子周回にする
	const openOut = async () => { await click('[data-a="recs"]'); if (await S('[data-a="rsw"][data-v="out"]').count()) await click('[data-a="rsw"][data-v="out"]'); };
	/** 今の状態。保存されているものと、新しい画面に出ているものと、今の画面（後ろにある）に出ているもの */
	const now = () => page.evaluate(() => {
		const $ = (q) => UmaPc.shell.root.querySelector(q), B = UmaPc.bridge, c = B.sets.getCurrent(), r = B.roster.getRoster(), s = B.sets.getSetSummary(), old = document.querySelector('[data-usd-el="set-total-num"]'), n = (e) => (e ? Number(e.textContent.replace(/[^\d−-]/g, '').replace('−', '-')) : null);
		const m = UmaPc.umastar.makeModel(UmaSkillDeckCore).totalOf(r, c.set, c.set.skillIds || []);
		return { total: n($('#us-total')), sum: s && s.total, old: n(old), trial: m && m.total, plan: (c.set.skillIds || []).length, uma: r.umaId || null, cards: (r.cardIds || []).filter(Boolean).length, name: c.name, off: (r.offSkillIds || []).length, undo: UmaSkillDeckCore.undoCount(), panel: ($('.u-panelhead h2') || { textContent: '' }).textContent.trim(), pop: !$('#pop').hidden, set: c.set, roster: r };
	});
	const undo = async () => { await click('[data-a="undo"]'); };
	await shot('empty');

	/* ---- 編成5つの合計 ---- */
	for (let n = 0; n < 5; n++) {
		await page.evaluate(async (k) => {
			const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), races = c.getUpcomingRaces().filter((x) => x.selectable !== false), umas = src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder);
			if (B.sets.getCurrent().templateId) { B.sets.ops.selectSet(''); B.sets.ops.resetDraft(); }
			c.outside.setRace(k === 4 ? null : races[k % races.length]);
			B.roster.ops.setFilter('style', ['senko', 'nige', 'sashi', 'oikomi', 'senko'][k]);
			if (k === 4) B.roster.ops.setFilter('distance', 'mile');
			const uma = umas[3 + k * 9], seen = new Set([uma.charaName]), pick = [];
			B.roster.ops.setUma(uma.id);
			for (const x of src.supportCard.entries.slice().reverse().slice(k * 12)) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
			B.roster.ops.changeCards(c.sortCardIdsByType(pick));
			const p = await B.sets.ops.getStylePlan();
			B.sets.ops.commitAddPlan('検査', { add: p.sections.flatMap((q) => q.rows.filter((x) => !x.gray).map((x) => x.id)).slice(0, 24 + k * 3) });
			if (k === 1) B.roster.ops.setPtSetting('status', 'kire');
			if (k === 2) B.sets.ops.setInheritedUnique('count', 3);
			B.sets.ops.commitNameEdit('検査' + (k + 1));
		}, n);
		await rest(300);
		const s = await now();
		check(s.total > 0 && s.total === s.old && s.total === s.sum && s.total === s.trial && s.cards === 6 && s.plan > 5, `編成${n + 1}：合計が今の画面と同じ（${s.total} Pt）`, [s.total, s.old, s.sum, s.trial, s.cards, s.plan]);
	}

	/* ---- 親を入れる（Deck の保存の形で3人） ---- */
	await page.evaluate(async () => {
		await UmaDeckSendUI.load();
		const D = DeckAlpha, doc = D.emptyDoc(), plan = UmaPc.bridge.sets.getCurrent().set.skillIds, umas = UmaSkillDeckCore.getTrainingSources().trainingUmamusume.entries, sk = (f) => Object.fromEntries(plan.filter((x, i) => f(i)).map((x, i) => [x, 1 + (i % 3)]));
		[0, 1, 2, 3, 4, 5].forEach((k) => doc.parents.push({ id: 'p' + (k + 1), uma: umas[k * 5].id, date: '2026-12-0' + (k + 1), no: 1, owner: k % 2 ? 'friend' : 'self', sets: [], tags: { style: [] }, blue: ['speed', 3], red: ['turf', 2], skills: sk((i) => i % (k + 2) === 0), genes: {}, gp: [{ uma: umas[k * 5 + 1].id, blue: ['power', 2], red: null, skills: sk((i) => i % 5 === k % 5), genes: {} }] }));
		doc.next = 7;
		await D.store.replaceAll(doc);
		UmaPc.shell.refreshAll('show');
	});
	await rest(700);
	check(await S('.u-parent').count() === 6, '親の行に、Deck の親が6人並ぶ', await S('.u-parent').count());
	check(await S('.pp').count() > 0, '2人の組の候補が出る');
	await shot('main-1440');
	for (const [w, h] of [[1440, 900], [1920, 1080]]) {
		await page.setViewportSize({ width: w, height: h });
		await rest(500);
		for (const v of ['phase', 'effect', 'source']) {
			await click(`[data-a="view"][data-v="${v}"]`);
			await shot(`view-${v}-${w}`);
			const o = await page.evaluate(() => { const r = UmaPc.shell.root, b = r.querySelector('#us-board'); return { x: document.documentElement.scrollWidth - innerWidth, bx: b.scrollWidth - b.clientWidth, rows: r.querySelectorAll('#us-board .u-row').length }; });
			check(o.x <= 0 && o.bx <= 0 && o.rows > 20, `${w}×${h} 並べ方 ${v}：横にはみ出さない`, o);
		}
	}
	await click('[data-a="view"][data-v="phase"]');
	await rest(300);
	/* ---- 上の帯：効果の6つの枠が収まる・押せない「親A＋B」が読める ---- */
	for (const use of [null, 12000]) {
		await page.evaluate((u) => UmaPc.bridge.sets.ops.setUsablePt(u), use);
		for (const w of [1200, 1280, 1440, 1920]) {
			await page.setViewportSize({ width: w, height: 900 });
			await rest(400);
			const o = await page.evaluate(() => { const $ = (q) => UmaPc.shell.root.querySelector(q), r = (e) => e.getBoundingClientRect(), L = [...UmaPc.shell.root.querySelectorAll('.u-effects button')], b = r($('.u-ptbar')); return { n: L.length, over: Math.round(Math.max(...L.map((e) => r(e).right)) - b.right), gauge: Math.round(r($('.u-gauge')).width), h: b.height, top: Math.round(r($('#us-board')).top * 10) / 10 }; });
			check(o.n === 6 && o.over <= 0 && o.gauge >= 140 && o.h === 42 && o.top === 192.7, `幅${w}・使えるPt ${use === null ? 'なし' : use}：効果の6つの枠が収まり、段の高さと下の行の位置が変わらない`, o);
		}
	}
	await page.evaluate(() => UmaPc.bridge.sets.ops.setUsablePt(null));
	await page.setViewportSize({ width: 1920, height: 1080 });
	await rest(300);
	{
		const o = await S('[data-a="basis"][data-v="real"]').evaluate((e) => { const c = getComputedStyle(e), a = (x) => { const m = x.match(/[\d.]+/g).map(Number); return m.length > 3 ? m[3] : 1; }; return { dis: e.disabled, ink: a(c.color), bg: a(c.backgroundColor), line: c.boxShadow !== 'none', op: c.opacity }; });
		check(o.dis && o.ink === 1 && o.bg > 0 && o.line && o.op === '1', '押せない「親A＋B」は、薄くせず、灰の地・字・線で出る', o);
	}
	/* ---- どちらの領域か：札・一覧のまとまり・組の行 ---- */
	{
		const Z = [['uma', '[data-a="uma"]', '本育成'], ['card', '[data-a="card"][data-v="0"]', '本育成'], ['mem', '[data-a="mem"]', '本育成'], ['evo', '[data-a="evo"]:not([disabled])', '本育成'], ['ncl', '[data-a="ncl"]', '本育成'], ['fcard', '[data-a="fcard"]', '因子周回'], ['add', '[data-a="add"]', '因子周回'], ['paste', '[data-a="paste"]', '因子周回'], ['out', '[data-a="out"]', '因子周回'], ['sty', '[data-a="sty"]', '因子周回'], ['par', '.u-parent [data-a="par"]', '因子周回']], bad = [];
		for (const [k, q, name] of Z) {
			// オススメサポの欄は札の代わりに「本育成／因子周回」の切り替えがあるので、押されている方を読む
			if (k === 'out') await openOut(); else await click(q);
			const t = await S(k === 'out' ? '.u-panelhead [data-a="rsw"][aria-pressed="true"]' : '.u-panelhead .zchip').allTextContents(); if (t.join() !== name) bad.push([k, t]);
		}
		check(bad.length === 0, '右の欄11種の見出しに、本育成か因子周回の札が出る', bad);
		await click('[data-a="close"]');
		const o = await page.evaluate(() => { const r = UmaPc.shell.root, rows = [...r.querySelectorAll('#us-board .u-row')], e = r.querySelector('.u-pairs'), b = e.getBoundingClientRect().bottom, cut = [...e.querySelectorAll('.u-pair')].map((x) => x.getBoundingClientRect()).filter((x) => x.top < b - 1 && x.bottom > b + 1).length; return { wrong: rows.filter((x) => x.classList.contains('fa') !== !!x.closest('.zn.z-f')).length, rows: rows.length, cut: cut }; });
		check(o.rows > 20 && o.wrong === 0, '一覧の因子周回の行だけが、因子周回の領域に入る', o);
		check(o.cut === 0, '「2人の組」の行が途中で切れない', o);
	}
	await page.setViewportSize({ width: 1440, height: 900 });
	await rest(300);

	/* ---- 操作：押す → 今の画面の中身に届く → 元に戻す ---- */
	const base = await now();
	const same = (a, b) => JSON.stringify([a.set.skillIds, a.roster.umaId, a.roster.cardIds, a.roster.offSkillIds || [], a.roster.race, a.roster.skillFilter]) === JSON.stringify([b.set.skillIds, b.roster.umaId, b.roster.cardIds, b.roster.offSkillIds || [], b.roster.race, b.roster.skillFilter]);
	const cycle = async (name, act, moved) => {
		const a = await now();
		await act();
		await rest(250);
		const b = await now();
		check(moved(b, a) && b.total === b.old, name + '：今の画面の中身に届く', [a.plan, b.plan, a.total, b.total, b.old, a.off, b.off]);
		await undo();
		await rest(200);
		const c = await now();
		check(same(a, c) && c.total === a.total && c.total === c.old, name + '：元に戻すで、前と同じ', [a.total, c.total, c.old]);
	};
	await cycle('スキルの行で、因子周回から外す', () => click('#us-board .u-row.fa .ck[data-a="plan"]'), (b, a) => b.plan === a.plan - 1);
	await cycle('スキルの行で、本育成を取得しない', () => click('#us-board .u-row:not(.fa) .ck[data-a="off"]'), (b, a) => b.off === a.off + 1 && b.total < a.total);
	await cycle('脚質', () => click('[data-a="style"][data-v="oikomi"]'), (b) => b.roster.skillFilter.style === 'oikomi');
	await cycle('レース', async () => { await click('[data-a="race"]'); await shot('pop-race'); await click('#pop [data-a="setr"]:not(.cur)'); }, (b) => !!b.roster.race || !!b.roster.raceId || JSON.stringify(b.roster) !== JSON.stringify(base.roster));
	await cycle('スキルを足す', async () => { await click('[data-a="add"]'); await shot('panel-add'); await click('#us-list [data-a="plan"][aria-checked="false"]'); }, (b, a) => b.plan === a.plan + 1);
	await click('[data-a="close"]');
	await cycle('サポカを外す', async () => { await click('[data-a="card"][data-v="0"]'); await shot('panel-card'); await click('[data-a="unset"]'); }, (b) => b.cards === 5);
	await cycle('サポカを入れ替える', async () => { await click('[data-a="card"][data-v="1"]'); await click('[data-a="plist"][data-v="1"]'); await rest(1500); await shot('panel-swap'); const id = await page.evaluate(() => { const L = [...UmaPc.shell.root.querySelectorAll('#us-list [data-a="setc"]:not([disabled])')]; return L.find((x) => /[＋−±]/.test(x.querySelector('.d').textContent)).dataset.v; }); await click(`#us-list [data-v="${id}"]`); }, (b, a) => b.cards === 6 && JSON.stringify(a.roster.cardIds) !== JSON.stringify(b.roster.cardIds));
	await click('[data-a="uma"]');
	if (!(await S('#us-list').count())) await click('[data-a="plist"][data-v="1"]');
	await rest(1200);
	// 入れ替えたときの差が、本当に入れたときの合計の差と同じか
	{
		const a = await now(), pick = await page.evaluate(() => { const b = [...UmaPc.shell.root.querySelectorAll('#us-list [data-a="setu"]:not([disabled])')].find((x) => /[＋−]/.test(x.querySelector('.d').textContent)); return { id: b.dataset.v, d: Number(b.querySelector('.d').textContent.match(/（([^）]*)）/)[1].replace(/,/g, '').replace('＋', '').replace('−', '-')) }; });
		await click(`#us-list [data-v="${pick.id}"]`);
		await rest(300);
		const b = await now();
		check(b.uma === pick.id && b.total === b.old && b.total - a.total === pick.d, '育成ウマ娘：入れる前に出した差と、入れたあとの合計の差が同じ', [pick.d, b.total - a.total]);
		await undo();
		await rest(200);
		check(same(a, await now()), '育成ウマ娘：元に戻すで、前と同じ');
	}
	await click('[data-a="close"]');
	await cycle('使えるPt', async () => { await click('[data-a="use"]'); await page.keyboard.type('9000'); await page.keyboard.press('Enter'); }, (b) => b.set.usablePt === 9000);
	await dialChecks(page, check, shot);
	for (const [name, q, key] of [['勉強家', '[data-a="status"][data-v="benkyo"]', (s) => s.roster.pt && s.roster.pt.status === 'benkyo']]) { await click(q); const s = await now(); check(key(s) && s.total === s.old, name + '：今の画面の合計と同じ', [s.total, s.old]); await click('[data-a="status"][data-v="none"]'); }
	await click('[data-a="uq"]'); await click('#pop [data-a="uqn"][data-v="4"]');
	check(await S('#pop').isVisible() && await S('#pop [data-a="uqn"][data-v="4"]').getAttribute('aria-pressed') === 'true', '継承固有の小窓は、選んでも開いたまま');
	await page.keyboard.press('Escape'); await rest();
	{ const s = await now(); check(s.set.inheritedUnique && s.set.inheritedUnique.count === 4 && s.total === s.old, '継承固有の数：今の画面の合計と同じ', [s.total, s.old]); }
	await click('[data-a="plv"]'); await click('#pop [data-a="plvs"][data-v="3"]');
	{ const s = await now(); check(s.set.parentHintLevel === 3 && s.total === s.old, '共通スキルのヒントLv：今の画面の合計と同じ', [s.total, s.old]); }
	await cycle('因子周回を空にする', async () => { await click('[data-a="reset"]'); await click('#pop [data-a="rs3"]'); }, (b) => b.plan === 0);
	await cycle('本育成編成を空にする', async () => { await click('[data-a="reset"]'); await click('#pop [data-a="rs2"]'); }, (b) => b.cards === 0 && !b.uma);

	/* ---- 脚質オススメ・貼り付け・オススメサポ ---- */
	await click('[data-a="reset"]'); await click('#pop [data-a="rs3"]');
	await cycle('脚質オススメ', async () => { await click('[data-a="sty"]'); await S('[data-a="sadd"]').waitFor({ timeout: 15000 }); await rest(400); await shot('panel-style'); await click('[data-a="sadd"]'); check((await S('#toast .zchip').textContent()) === '因子周回', '追加の知らせに、因子周回の札が出る'); }, (b, a) => b.plan > a.plan);
	await cycle('貼り付け', async () => { await click('[data-a="add"]'); await click('[data-a="paste"]'); const names = await page.evaluate(() => UmaPc.umastar.makeModel(UmaSkillDeckCore).poolIds().slice(20, 24).map((id) => UmaSkillDeckCore.getSkillName(id)).join('\n')); await S('#us-ptx').fill(names + '\nないスキルの名前'); await click('[data-a="pastechk"]'); await shot('panel-paste'); await click('[data-a="pasteok"]'); }, (b, a) => b.plan > a.plan);
	const idle = () => page.waitForFunction(() => { const e = UmaPc.shell.root.querySelector('.ofoot'); return !!e; }, null, { timeout: 60000 });
	const opt = () => page.evaluate(() => { const c = UmaSkillDeckCore, r = UmaPc.bridge.roster.getRoster(); return Object.assign({ ex: c.outside.getExcluded().length, sk: c.outside.recommendExcluded.idsOf(c.outside.recommendExcluded.keyOf(r)).length }, c.outside.getOptions()); });
	await openOut(); await idle(); await shot('panel-outside');
	// T595・T599・T611: 枚数のボタンは無い。提案は「6 − 指定した枚数」で、最新の友人が初めから指定に入る。種類は絵を押すたびに1枚増え、「何種類以上」は選択欄
	const shown = () => page.evaluate(() => {
		const by = new Map(UmaSkillDeckCore.getTrainingSources().supportCard.entries.map((c) => [c.id, c.typeOrder])), ids = (q) => [...UmaPc.shell.root.querySelectorAll(q)].map((x) => x.closest('.ocard').dataset.card);
		const proposed = ids('#us-pan .ocs .ocard [data-a="o-exc"]'), held = ids('#us-pan .ocs .ocard [data-a="o-unpin"]');
		return { proposed: proposed.length, held: held.length, types: proposed.concat(held).map((id) => by.get(id)), latest: held.includes(UmaSkillDeckCore.outside.latestFriendId()), kinds: UmaPc.shell.root.querySelector('[data-c="o-kinds"]').value };
	});
	const six = (x) => x.proposed + x.held === 6, kindsOf = (x) => new Set(x.types).size, friends = (x) => x.types.filter((t) => t === 6).length;
	{ const x = await shown(); check(x.proposed === 5 && x.held === 1 && x.latest && x.kinds === '5' && kindsOf(x) >= 5 && friends(x) === 1 && await S('#us-pan .or').count() > 5, 'オススメサポ：最新の友人と提案5枚（5種類以上・友人1枚）とスキルが出る', x); }
	await click('[data-a="o-slot"]'); await click('#pop [data-a="o-take"]:not([disabled])'); await rest(400); await idle();
	{ const x = await shown(); check((await opt()).pinned.length === 2 && x.held === 2 && six(x), 'オススメサポ：サポカを指定すると、提案がその分だけ減って合わせて6枚', x); }
	await click('[data-a="o-unpin"]:not([data-v="' + (await page.evaluate(() => UmaSkillDeckCore.outside.latestFriendId())) + '"])'); await rest(400); await idle();
	{ const x = await shown(); check((await opt()).pinned.length === 1 && x.held === 1 && x.proposed === 5, 'オススメサポ：指定を解除する', x); }
	const ty = (k) => click('[data-a="o-ty"][data-v="' + k + '"]'), recalc = async () => { await rest(600); await idle(); };
	await ty(1); await ty(1); await recalc();
	{ const x = await shown(); check((await opt()).typeMin[1] === 2 && x.types.filter((t) => t === 1).length >= 2 && six(x), 'オススメサポ：種類の絵を2回押すと、その種類を2枚以上にする', x); }
	for (let i = 0; i < 6 && (await opt()).typeMin[1]; i++) await ty(1);
	await recalc();
	check(!(await opt()).typeMin[1], 'オススメサポ：上限の次は0に戻る');
	await S('[data-c="o-kinds"]').selectOption('3'); await recalc();
	{ const x = await shown(); check((await opt()).kinds === 3 && x.kinds === '3' && kindsOf(x) >= 3 && six(x), 'オススメサポ：「何種類以上」を変える', x); }
	await S('[data-c="o-kinds"]').selectOption('5'); await recalc();
	await ty('friend'); await recalc();
	{ const x = await shown(); check((await opt()).friend === 0 && friends(x) === 0 && six(x) && kindsOf(x) >= 5, 'オススメサポ：友人を0にすると、友人が入らない', x); }
	await ty('friend'); await recalc();
	{ const x = await shown(); check((await opt()).friend === 1 && friends(x) === 1 && x.latest, 'オススメサポ：友人を1に戻すと、最新の友人が入る', x); }
	await click('[data-a="o-exc"]'); await rest(400); await idle();
	check((await opt()).ex === 1, 'オススメサポ：カードを外す');
	await click('#us-pan .ock:not([disabled])');
	check((await opt()).sk === 1, 'オススメサポ：スキルのチェックを外すと、除外に覚える');
	await click('[data-a="o-recalc"]'); await rest(400); await idle(); await click('[data-a="o-extog"]'); await shot('panel-outside-ex'); await click('[data-a="o-allback"]'); await rest(400); await idle();
	{ const o = await opt(); check(o.ex === 0 && o.sk === 0, 'オススメサポ：すべて戻す', o); }
	await click('#us-pan .opin[data-a="o-pin"]'); await rest(400); await idle();
	check((await opt()).skillPins.length === 1 && await S('.opin[aria-pressed="true"]').count() === 1, 'オススメサポ：スキルをピン止めする');
	await click('.opin[aria-pressed="true"]'); await rest(400); await idle();
	check((await opt()).skillPins.length === 0, 'オススメサポ：ピン止めを外す');
	await click('[data-a="o-ex"]'); await click('#pop [data-a="o-setex"][data-v="debuff"]'); await rest(400);
	check(!(((await opt()).exclude.effect || []).includes('debuff')), 'オススメサポ：除外の切り替え');
	await click('#pop [data-a="o-setex"][data-v="debuff"]'); await page.keyboard.press('Escape'); await rest(400); await idle();
	await click('[data-a="o-find"]'); check(await S('#us-ofl .u-listitem').count() > 10, 'オススメサポ：ピン止めするスキルを探す一覧'); await page.keyboard.press('Escape');
	await click('[data-a="o-card"]'); await shot('pop-outside-card'); await page.keyboard.press('Escape');
	await cycle('オススメサポの追加', () => click('[data-a="oadd"]'), (b, a) => b.plan > a.plan);
	// T630: 欄を開いたまま本育成を変えたら、提案も計算し直す（本育成で取るスキルが残らない）
	{
		const rows = () => page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('#us-pan .or[data-skill]')].map((e) => e.dataset.skill).sort().join());
		const fresh = () => page.evaluate(async () => (await UmaSkillDeckCore.outside.solve({ addedSkillIds: UmaPc.bridge.sets.getCurrent().set.skillIds || [] })).skills.map((x) => x.skillId).sort().join());
		const keep = await page.evaluate(() => UmaPc.bridge.roster.getRoster().cardIds);
		await page.evaluate(() => { const c = UmaSkillDeckCore, seen = new Set(), pick = []; for (const x of c.getTrainingSources().supportCard.entries.slice().reverse()) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; } UmaPc.bridge.roster.ops.changeCards(pick); UmaPc.shell.refreshAll('show'); });
		await rest(500); await openOut(); await idle(); await rest(1500);
		const before = await rows();
		check(before === await fresh(), 'オススメサポ：開いた直後の一覧が、計算し直した結果と同じ');
		await click('[data-a="xc"][data-k="card"][data-v="0"]'); await rest(600); await idle(); await rest(1500);
		const want = await fresh(), got = await rows();
		check(want !== before && got === want, 'オススメサポ：欄を開いたまま本育成のサポカを外すと、一覧も計算し直す', [before === got, want === before]);
		await undo(); await rest(600); await idle(); await rest(1500);
		check(await rows() === before, 'オススメサポ：元に戻すと、一覧も元に戻る');
		await click('[data-a="close"]');
		await page.evaluate((k) => { UmaPc.bridge.roster.ops.changeCards(k || []); UmaPc.shell.refreshAll('show'); }, keep);
		await rest(500);
	}
	await click('[data-a="sty"]'); await rest(500); await click('[data-a="sadd"]');

	/* ---- 親 ---- */
	await click('[data-a="pair"]');
	{ const t = await page.evaluate(() => { const r = UmaPc.shell.root, n = (q) => Number(r.querySelector(q).textContent.replace(/[^\d]/g, '')); return { total: n('#us-total'), head: n('.u-pairshead b'), on: r.querySelectorAll('.u-parent.on').length, real: r.querySelector('[data-a="basis"][data-v="real"]').getAttribute('aria-pressed') }; }); check(t.on === 2 && t.real === 'true' && t.total === t.head, '2人の組を選ぶと、2人の持つ因子で合計を出す', t); }
	await shot('pair'); await click('[data-a="pdet"]'); await shot('panel-pair'); await click('[data-a="close"]');
	await click('[data-a="basis"][data-v="plan"]');
	{ const s = await now(); check(s.total === s.old, '計画の全部で数えると、今の画面と同じ', [s.total, s.old]); }
	await click('[data-a="heat"]'); check(await S('.u-heat tbody tr').count() > 3, '親の表が出る'); await shot('heat');
	await click('[data-a="miss"]'); await click('[data-a="hs"][data-v="few"]'); await page.keyboard.press('Escape'); await rest(); check(await S('.u-heat').count() === 0, '親の表は Esc で閉じる');
	await click('.u-parent [data-a="par"]'); await shot('panel-parent'); await click('[data-a="close"]'); await click('[data-a="clr"]');

	/* ---- そのほかの欄 ---- */
	for (const [name, q] of [['進化', '[data-a="evo"]:not([disabled])'], ['シナリオ', '[data-a="mem"]'], ['数えていないスキル', '[data-a="ncl"]'], ['因子周回のカード', '[data-a="fcard"]']]) { await click(q); const s = await now(); check(s.panel.length > 0, name + 'の欄が開く', s.panel); await shot('panel-' + name); await click('[data-a="close"]'); }
	await click('[data-a="mem"]');
	if (await S('[data-a="evc"][aria-checked="false"]').count()) { await click('[data-a="evc"][aria-checked="false"]'); const s = await now(); check(Object.keys(s.roster.eventChoices || {}).length > 0 && s.total === s.old, 'イベントの選択肢：今の画面の合計と同じ', [s.total, s.old]); }
	await page.keyboard.press('Escape'); await rest();
	check((await now()).panel === '', '右の欄は Esc で閉じる');
	await click('#us-board .u-row .nm[data-a="sk"]'); check((await now()).pop, 'スキルの小窓が開く'); await shot('pop-skill'); await page.keyboard.press('Escape');
	await click('[data-a="fx"][data-v="accel"]'); check(await S('#us-board .u-row.hit').count() > 0, '効果を押すと、そのスキルが目立つ'); await click('[data-a="fx"][data-v="accel"]');
	await click('[data-a="total"]'); await shot('pop-total'); await page.keyboard.press('Escape');

	/* ---- 選ぶ操作を、種類ごとに：押す → 保存が変わる → 元に戻す1回で、セットと編成の全部が前と同じ ---- */
	const all = (s) => { const r = Object.assign({}, s.roster); delete r.acquireSeen; delete r.evolutionBSeen; delete r.updatedAt; const t = Object.assign({}, s.set); delete t.updatedAt; return JSON.stringify([t, r], (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? (Object.keys(v).length ? Object.fromEntries(Object.entries(v).sort()) : undefined) : Array.isArray(v) && !v.length ? undefined : v)); };
	const back = async (name, act) => {
		const a = await now();
		await act();
		await rest(250);
		const b = await now();
		check(all(b) !== all(a) && b.total === b.old && (b.undo === a.undo + 1 || (a.undo === 20 && b.undo === 20)), name + '：保存が変わり、合計が今の画面と同じで、元に戻すに1回だけ積む', [a.total, b.total, b.old, a.undo, b.undo]);
		await undo();
		await rest(200);
		const c = await now();
		check(all(c) === all(a) && c.total === a.total && c.total === c.old, name + '：元に戻すで、全部前と同じ', [a.total, c.total, c.old]);
	};
	const off = '[aria-checked="false"]:not([disabled])';
	const esc2 = async () => { await page.keyboard.press('Escape'); await rest(); };
	// 右の欄に、その選択肢が出る育成ウマ娘かサポカを探して入れる
	const seek = async (act, kind) => {
		const ids = await page.evaluate((k) => { const s = UmaSkillDeckCore.getTrainingSources(); return (k === 'uma' ? s.trainingUmamusume : s.supportCard).entries.slice().reverse().filter((x) => k === 'uma' || (x.rarity === 'SSR' && !x.isGroup)).slice(0, 140).map((x) => x.id); }, kind);
		return page.evaluate(async ([list, k, q]) => {
			const B = UmaPc.bridge, root = UmaPc.shell.root, wait = () => new Promise((r) => setTimeout(r, 25));
			for (const id of list) {
				if (k === 'uma') B.roster.ops.setUma(id); else B.roster.ops.changeCards([id]);
				await wait();
				if (!root.querySelector('.u-panelhead h2')) { root.querySelector(k === 'uma' ? '[data-a="uma"]' : '[data-a="card"][data-v="0"]').click(); await wait(); }
				const tab = root.querySelector('[data-a="plist"][data-v="0"]');
				if (tab && tab.getAttribute('aria-pressed') !== 'true') { tab.click(); await wait(); }
				if (root.querySelector(q)) return id;
			}
			return null;
		}, [ids, kind, `[data-a="${act}"]${off}`]);
	};
	for (const [act, kind, name] of [['evc', 'card', 'イベントの選択肢'], ['evr', 'card', 'イベントの結果'], ['eva', 'uma', '取得の段階']]) {
		const id = await seek(act, kind);
		if (id) await back(name, () => click(`[data-a="${act}"]${off}`)); else check(false, name + '：選べる相手が見つからない');
		if (await S('[data-a="close"]').count()) await click('[data-a="close"]');
	}
	await page.evaluate(() => { const c = UmaSkillDeckCore; UmaPc.bridge.sets.ops.selectSet(c.getTemplates().find((t) => t.name === '検査1').templateId); });
	await rest(400);
	await click('[data-a="evo"]:not([disabled])');
	const evoOff = `:is([data-a="evs"], [data-a="evb"])${off}`; // シナリオの進化は、2つ選ぶとほかが押せなくなる
	await back('進化', () => S(evoOff).count().then((n) => click(n ? evoOff : '[data-a="evb"][aria-checked="true"]')));
	await click('[data-a="close"]');
	await page.evaluate(() => { const c = UmaSkillDeckCore, X = c.screen, u = c.getTrainingSources().trainingUmamusume.entries.find((x) => (X.resolve({ umaId: x.id }).umaChoices || []).length > 1); UmaPc.bridge.roster.ops.setUma(u.id); });
	await rest(300);
	await back('覚醒Lv', () => click('[data-a="umalv"]'));
	await back('継承固有の数', async () => { await click('[data-a="uq"]'); await click('#pop [data-a="uqn"][aria-pressed="false"], #pop [data-a="uqn"]:not([aria-pressed="true"])'); await page.keyboard.press('Escape'); await rest(); });
	await esc2();
	await back('共通スキルのヒントLv', async () => { await click('[data-a="plv"]'); await click('#pop [data-a="plvs"]:not([aria-pressed="true"])'); });
	await esc2();
	await back('勉強家・切れ者', () => click('[data-a="status"]:not([aria-pressed="true"])'));
	// ◎○：小窓に切り替えが出る行を探す
	// 履歴は20件で古いものから捨てる（ほかのセットの分も数える）。いっぱいだと件数が増えないので、ここで空にして1件ずつ数える
	await page.evaluate(() => UmaSkillDeckCore.dropUndoScope('list'));
	for (const [act, name] of [['circr', '本育成の◎○'], ['circf', '因子周回の◎○']]) {
		if (act === 'circf') await page.evaluate(() => { const c = UmaSkillDeckCore; c.outside.setRace(null); UmaPc.umastar.makeModel(c).poolIds().filter((id) => /[○◯〇]$/.test(c.getSkillName(id))).slice(0, 12).forEach((id) => UmaPc.bridge.sets.ops.addSkill(id)); });
		await rest(300);
		let found = false;
		for (let i = 0, n = await S('#us-board .u-row .nm[data-a="sk"]').count(); i < n && !found; i++) { await S('#us-board .u-row .nm[data-a="sk"]').nth(i).click(); found = await S(`#pop [data-a="${act}"]`).count() > 0; if (!found) await page.keyboard.press('Escape'); }
		if (found) await back(name, () => click(`#pop [data-a="${act}"]`)); else check(false, name + '：切り替えの出る行が見つからない');
	}

	/* ---- セット ---- */
	await click('[data-a="sets"]'); await shot('pop-sets'); await click('#pop [data-a="loads"]'); check((await now()).name === '検査1', 'セットを開く');
	await click('[data-a="rename"]'); await S('#us-nmi').fill('名前を変えた'); await click('[data-a="nmok"]'); check((await now()).name === '名前を変えた', 'セットの名前を変える');

	/* ---- 今の画面へ切り替える ---- */
	const last = await now();
	await page.emulateMedia({ colorScheme: 'dark' }); await shot('dark'); await page.emulateMedia({ colorScheme: 'light' });
	await page.click('#pc-switch button');
	await page.waitForFunction(() => !document.documentElement.hasAttribute('data-ui'), null, { timeout: 15000 });
	const old = await page.evaluate(() => { const e = document.querySelector('[data-usd-el="set-total-num"]'); return { total: Number(e.textContent.replace(/[^\d]/g, '')), text: document.body.innerText.includes('名前を変えた') }; });
	check(old.total === last.total && old.text, '今の画面に切り替えると、同じセットと同じ合計が出る', [old, last.total]);
	await shot('old');
	await dialZoomChecks(browser, server.base + '/special.html', async (p) => { await p.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 }); await closeNews(p); }, check);
	check(errors.length === 0, 'コンソールのエラー0', errors.slice(0, 5));
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); } finally { await browser.close(); if (server.close) await server.close(); if (lock.release) lock.release(); }
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
