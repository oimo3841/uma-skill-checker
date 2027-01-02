// UmaStar の新しい画面で、今の画面にある働きが同じように使えるかの検査。使い方: node tests/pc/run-pc-parity.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る（同時に1本だけ）。
import { closeNews } from './lib/news.mjs';
import { circleChecks } from './lib/circle.mjs';
import { gatherChecks } from './lib/gather.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-parity.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（9分）'); process.exit(1); }, 9 * 60 * 1000);
try {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const errors = [];
	const open = async (prepare) => {
		const page = await ctx.newPage();
		page.on('pageerror', (e) => errors.push(e.stack || String(e)));
		page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
		if (prepare) await prepare(page);
		await page.goto(server.base + '/special.html', { waitUntil: 'load' });
		await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 }).catch((e) => { throw new Error(e.message + JSON.stringify(errors.slice(0, 3))); });
		await closeNews(page);
		return page;
	};
	const page = await open();
	const rest = (ms) => page.waitForTimeout(ms || 250);
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(300); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
	const S = (q, o) => page.locator('#pc-root').locator(q, o);
	const click = async (q) => { await S(q).first().click({ timeout: 8000 }); await rest(); };
	// オススメサポの入口は1つ。開いてから欄の上の切り替えで因子周回にする
	const openOut = async () => { await click('[data-a="recs"]'); if (await S('[data-a="rsw"][data-v="out"]').count()) await click('[data-a="rsw"][data-v="out"]'); };
	const text = async (q) => (await S(q).first().innerText()).replace(/\s+/g, ' ');
	const plan = () => page.evaluate(() => (UmaPc.bridge.sets.getCurrent().set.skillIds || []).slice());

	/* ---- 編成を作る（未選択のイベントがあるカードを1枚目に） ---- */
	const made = await page.evaluate(() => {
		const c = UmaSkillDeckCore, X = c.screen, B = UmaPc.bridge, src = c.getTrainingSources(), used = new Set(), ids = [];
		c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
		B.roster.ops.setFilter('style', 'senko');
		// 条件つきで得るイベントのある育成ウマ娘
		const uma = src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder).find((u) => (X.rosterSkillResultOf(Object.assign({}, B.roster.getRoster(), { umaId: u.id })).acquireEvents || []).some((e) => e.unseen));
		B.roster.ops.setUma(uma.id);
		const cards = src.supportCard.entries.filter((x) => x.rarity === 'SSR' && !c.umaSharedCharasOf(uma.id, x).length);
		const pend = (x) => X.rosterSkillResultOf(Object.assign({}, B.roster.getRoster(), { cardIds: [x.id] })).events.some((e) => e.pending && e.memberKey === 1);
		const take = (f) => { const x = cards.find((y) => !ids.includes(y.id) && !c.charactersOfCard(y).some((n) => used.has(n)) && f(y)); if (x) { ids.push(x.id); c.charactersOfCard(x).forEach((n) => used.add(n)); } };
		const gold = (x) => X.rosterSkillResultOf(Object.assign({}, B.roster.getRoster(), { cardIds: [x.id] })).events.some((e) => e.memberKey === 1 && e.choices.some((h) => h.skills.some((k) => (X.skillPtData.skillPt.get(k.skillId) || {}).rarity === 'gold')));
		const evoB = (x) => { const r = Object.assign({}, B.roster.getRoster(), { cardIds: ids.concat(x.id) }), p = X.visiblePartOf(r, X.rosterSkillResultOf(r)).evoPlan; return p ? p.b.entries.filter((e) => e.choice !== 'invalid' && e.targets.some((t) => t.fit !== 'no')).length : 0; };
		take((x) => pend(x) && gold(x)); take(pend); take((x) => !pend(x)); for (let n = 1; n < 4; n++) take((x) => evoB(x) > n); while (ids.length < 6) take(() => true);
		const cards6 = c.sortCardIdsByType(ids);
		B.roster.ops.changeCards(cards6);
		const ev = X.rosterSkillResultOf(B.roster.getRoster()).events, open = (i) => ev.some((e) => e.pending && e.memberKey === i + 1);
		const pool = c.taggedSkillPool().filter((s) => X.skillPtData.skillPt.get(s.id) && X.skillPtData.skillPt.get(s.id).rarity === 'white' && !/[◎×]$/.test(s.name));
		B.sets.ops.commitAddPlan('検査', { add: pool.slice(0, 6).map((s) => s.id) });
		return { ids: ids, bang: cards6.findIndex((x, i) => open(i)), free: cards6.findIndex((x, i) => !open(i)), pool: pool.map((s) => [s.id, s.name]) };
	});
	await rest(500);

	/* ---- 「入れ替える」を見たあと、「!」のカード ---- */
	check(made.bang >= 0 && made.free >= 0, '未選択のあるカードと無いカードが編成にある', made);
	await click(`[data-a="card"][data-v="${made.free}"]`);
	await click('[data-a="plist"][data-v="1"]');
	check(await S('#us-list').isVisible(), '「入れ替える」でサポカの一覧が出る');
	await click(`[data-a="card"][data-v="${made.bang}"]`);
	check(await S('#us-pan .u-choice').first().isVisible() && (await S('#us-list').count()) === 0, 'そのあと「!」のカードを押すと、イベントが開く');
	await click('[data-a="close"]');

	/* ---- 金・進化が見分けられるか：出ているスキル名を全部見る ---- */
	const seenGold = {};
	const colors = async (where) => {
		const r = await page.evaluate(() => {
			const X = UmaSkillDeckCore.screen, kind = new Map();
			X.skillPtData.skillPt.forEach((v, id) => { if (v.rarity === 'gold' || v.rarity === 'evolved') { const n = UmaSkillDeckCore.getSkillName(id); if (n) kind.set(n, (kind.get(n) || new Set()).add(v.rarity)); } });
			const out = { gold: 0, evo: 0, miss: [] }, root = UmaPc.shell.root;
			// 盤の金スキルの行と同じ地の色か（値は、盤と同じ変数を今の明暗で読む）
			const probe = root.querySelector('.us').appendChild(document.createElement('i')); probe.style.background = 'var(--row-gold-bg)';
			const gold = getComputedStyle(probe).backgroundColor; probe.remove();
			root.querySelectorAll('#us-pan .tx > b, #us-pan .pk-s > b, #us-pan .sn, #us-pan .onm, .u-pop .tx > b, .u-pop .pk-s > b, .u-pop .sn, #us-ov .sn').forEach((e) => {
				if (!e.getClientRects().length) return;
				const k = kind.get(e.textContent.trim());
				if (!k) return;
				const box = e.closest('.k-gold,.k-evo'), st = box && getComputedStyle(box);
				if (!box || !st.backgroundImage.includes(gold) || !k.has(box.classList.contains('k-evo') ? 'evolved' : 'gold')) out.miss.push(e.textContent.trim()); else out[box.classList.contains('k-evo') ? 'evo' : 'gold']++;
			});
			return out;
		});
		seenGold[where] = [r.gold, r.evo];
		check(r.miss.length === 0, `金・進化の色：${where}（金 ${r.gold}・進化 ${r.evo}）`, r.miss);
	};

	/* ---- 未選択の一覧 ---- */
	const openN = () => page.evaluate(() => { const r = UmaSkillDeckCore.screen.rosterSkillResultOf(UmaPc.bridge.roster.getRoster()); return r.events.filter((e) => e.pending).length + r.acquireEvents.filter((e) => e.unseen).length; });
	const total = () => page.evaluate(() => UmaPc.bridge.sets.getSetSummary().total);
	const num = (t) => Number(t.replace('＋', '').replace('−', '-').replace(/,/g, '') || 0);
	const n0 = await openN();
	check(n0 >= 2 && (await text('.pk-go')) === `未選択 ${n0}件`, '編成の行に、選んでいない件数が出る', n0);
	const bangs = await S('#us-lu .bang').allInnerTexts();
	check(bangs.reduce((a, b) => a + Number(b), 0) === n0, 'カードの印の数を足すと、選んでいない件数になる', bangs);
	/* どの赤い印からでも「未選択」の一覧が開き、そのカードの分が一番上に来る。印はどれも同じ大きさで、押せる所は 28px 以上 */
	const where = [];
	for (const m of await S('#us-lu .bang').evaluateAll((L) => L.map((e) => e.dataset.m))) {
		await click(`#us-lu .bang[data-m="${m}"]`);
		where.push(await page.evaluate((m) => { const b = UmaPc.shell.root.querySelector('#us-pan .u-panelbody'), h = b && [...b.querySelectorAll('[data-ev]')].find((e) => e.dataset.m === m); return !!h && Math.abs(h.getBoundingClientRect().top - b.getBoundingClientRect().top) < 1.5; }, m));
	}
	check(where.length >= 2 && where.every(Boolean), 'カードの赤い印を押すと、未選択の一覧がそのカードの分から出る', where);
	const inCard = await (async () => { await click(`[data-a="card"][data-v="${made.bang}"]`); const own = await S('#us-pan h2').innerText(), size = await page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('.us .bang i,.us .pk-b')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)].join(); })), hit = await S('#us-lu .bang').evaluateAll((L) => L.map((e) => Math.min(e.offsetWidth, e.offsetHeight))); await click('#us-pan button.pk-b'); return { own, size, hit, to: await S('#us-pan h2').innerText() }; })();
	check(!inCard.own.includes('未選択') && inCard.to.includes(`未選択 ${n0}件`), 'カードのほかの所を押すとカードの欄が開き、その中の印からは一覧が開く', inCard);
	check(new Set(inCard.size).size === 1 && inCard.size[0] === '16,16' && inCard.hit.every((x) => x >= 28), '赤い印はどれも 16px で、押せる所は 28px 以上', inCard);
	await click('.pk-go');
	check((await S('#us-pan .pkb').count()) === n0, '「未選択」を押すと、選んでいないイベントが全部並ぶ');
	await colors('未選択の一覧');
	await shot('pick');
	const key = await S('#us-pan .pkb:has([data-a="pkset"][data-v="0"] .pk-p:not(.z))').first().getAttribute('data-ev'), at = `#us-pan .pkb[data-ev="${key}"]`, t0 = await total(), d0 = num(await text(at + ' [data-v="0"] .pk-p'));
	await click(at + ' [data-v="0"]');
	check(await total() === t0 + d0 && (await text('.pk-go')) === `未選択 ${n0 - 1}件`, '選ぶと、書いてあったとおりに合計が増え、件数が1つ減る', [t0, d0, await total()]);
	check((await S(at + '.shut').count()) === 1, '選んだイベントは1行にたたまれる');
	await click(at + ' [data-a="pkopen"]');
	await click(at + ' [data-v="0"]');
	check(await total() === t0 && await openN() === n0, '選んだものをもう一度押すと、未選択に戻る');
	for (let i = 0; i < 40; i++) { const b = S('#us-pan .pkb:not(.shut) [data-a="pkset"][data-v="0"]'); if (!(await b.count())) break; await b.first().click(); await rest(120); }
	check(await openN() === 0 && (await S('.pk-go').count()) === 0 && (await S('#us-lu .bang').count()) === 0, '全部選ぶと、件数も印も消える', await openN());
	await shot('pick-done');
	await colors('選び終わった一覧');
	await click('[data-a="close"]');

	/* ---- カードの欄・もう一度押して戻す・自動の札 ---- */
	for (const [q, name] of [[`[data-a="card"][data-v="${made.bang}"]`, 'サポカの欄'], ['[data-a="uma"]', '育成ウマ娘の欄'], ['[data-a="mem"]', 'シナリオの欄']]) {
		await click(q); if (await S('[data-a="plist"][data-v="0"]').count()) await click('[data-a="plist"][data-v="0"]'); await colors(name); await shot('panel-' + name);
		if (name === 'サポカの欄') {
			const on = S('#us-pan [data-a="evc"][aria-checked="true"]').first(), k = await on.getAttribute('data-k');
			await on.click(); await rest();
			const after = await page.evaluate((x) => UmaSkillDeckCore.screen.rosterSkillResultOf(UmaPc.bridge.roster.getRoster()).events.find((e) => e.eventKey === x).chosen, k);
			check(after === null, 'カードの欄でも、選んだ選択肢をもう一度押すと未選択に戻る', after);
			await click('[data-a="undo"]');
		}
		await click('[data-a="close"]');
	}
	const auto = await page.evaluate(() => UmaSkillDeckCore.screen.rosterSkillResultOf(UmaPc.bridge.roster.getRoster()).events.filter((e) => e.auto && typeof e.memberKey === 'number' && e.memberKey > 0).map((e) => e.memberKey)[0]);
	if (auto) { await click(`[data-a="card"][data-v="${auto - 1}"]`); check((await text('#us-pan')).includes('自動'), 'ツールが選んだ選択肢に「自動」の札が付く'); await click('[data-a="close"]'); }

	/* ---- 進化 ---- */
	await click('[data-a="evo"]');
	const evo = await page.evaluate(() => { const ro = UmaPc.bridge.roster.getRoster(), X = UmaSkillDeckCore.screen, p = X.visiblePartOf(ro, X.rosterSkillResultOf(ro)).evoPlan, B = p.b.entries.filter((e) => e.choice !== 'invalid' && e.targets.some((t) => t.fit !== 'no')); return { n: B.length, on: B.filter((e) => e.choice !== 'none').length }; });
	const ev = { rows: await S('[data-a="evb"]').count(), on: await S('[data-a="evb"][aria-checked="true"]').count(), off: await S('[data-a="evb"][disabled]').count() };
	check(ev.rows === evo.n && ev.on === evo.on && ev.off === (evo.on >= 2 ? evo.n - evo.on : 0) && (await text('#us-pan')).includes(`選択 ${evo.on}／2`), 'シナリオの進化は2つまで：選んだ数が出て、3つ目は押せない', [evo, ev]);
	await colors('進化スキルの欄');
	await shot('evo');
	if (ev.on) {
		await click('[data-a="evb"][aria-checked="true"]');
		check((await S('[data-a="evb"][aria-checked="true"]').count()) === evo.on - 1 && (await S('[data-a="evb"][disabled]').count()) === 0, 'シナリオの進化を1つ外すと、ほかはそのままで、残りが押せるようになる');
		await click('[data-a="undo"]');
	}
	await click('[data-a="close"]');

	/* ---- 条件で検索 ---- */
	await click('[data-a="add"]');
	await click('[data-a="cax"][data-v="phase"]'); await click('[data-a="cfo"][data-v="late"]'); await click('[data-a="cfo"][data-v="mid"]');
	await click('[data-a="cax"][data-v="effect"]'); await click('[data-a="cfo"][data-v="target_speed_up"]');
	await shot('filter');
	await colors('スキルを足す');
	const f = await page.evaluate(() => {
		const c = UmaSkillDeckCore, X = c.screen, ax = (k) => c.TAG_AXES.find((a) => a.key === k), F = { phase: c.expandMergedValues(ax('phase'), ['late', 'mid']), effect: c.expandMergedValues(ax('effect'), ['target_speed_up']) };
		const ro = UmaPc.bridge.roster.getRoster(), vp = X.visiblePartOf(ro, X.rosterSkillResultOf(ro)), taken = X.rosterFixedSureIdsOf(X.rosterPtInputsOf(ro)), have = new Set(UmaPc.bridge.sets.getCurrent().set.skillIds);
		return { want: c.taggedSkillPool().filter((s) => { const p = X.skillPtData.skillPt.get(s.id); return p && p.rarity === 'white' && !/[◎×]$/.test(s.name) && c.matchesFilters(s, F) && vp.wanted(s.id) && !have.has(s.id) && !taken.includes(s.id); }).map((s) => s.id).sort(), taken: taken };
	}), label = await text('[data-a="addall"]'), had = await plan();
	check(label === `${f.want.length}種をまとめて追加` && (await text('#us-addn')) === `${f.want.length}種`, 'まとめて足すの数は、本育成で取るものと計画にあるものを除いた数', [label, f.want.length]);
	await click('[data-a="addall"]');
	const got = (await plan()).filter((id) => !had.includes(id)).sort();
	check(same(got, f.want) && !got.some((id) => f.taken.includes(id)), 'まとめて足すと、書いてあった数だけ足される', [got.length, f.want.length]);
	await click('[data-a="undo"]');
	check(same(await plan(), had), 'まとめて足したものは、元に戻す1回で戻る');
	await click('[data-a="cfx"]');
	await S('#us-q').fill('コーナー'); await rest();
	check((await text('[data-a="addall"]')) === `${await text('#us-addn')}をまとめて追加`, '名前で探しても、2つの数が同じ');
	await S('#us-q').fill('');
	await click('[data-a="close"]');

	/* ---- 合計の内訳 ---- */
	await click('[data-a="total"]');
	const popText = await text('#pop'), sum = await page.evaluate(() => { const s = UmaPc.bridge.sets.getSetSummary(); return { r: s.rosterPt, f: s.factorPt, uq: s.uniqPt, k: s.totalKinds, t: s.total, rk: s.rosterKinds }; });
	const nums = (popText.match(/本育成.*?ヒント ([\d,]+)・イベント ([\d,]+)・育成ウマ娘 ([\d,]+)(?:・下位 ([\d,]+))?/) || []).slice(1).map((x) => Number((x || '0').replace(/,/g, '')));
	check(nums.length === 4 && nums.reduce((a, b) => a + b, 0) === sum.r, '合計の内訳：ヒント・イベント・育成ウマ娘・下位を足すと本育成の Pt になる', [nums, sum, popText]);
	check(popText.includes(`／${sum.k}種`) && popText.includes('理論値'), '合計の内訳：合計の種数と理論値の説明が出る', popText);
	await shot('total');
	await page.keyboard.press('Escape'); await rest();

	/* ---- 育成ウマ娘の扱い ---- */
	await click('[data-a="uma"]');
	check((await text('#us-pan')).includes('★3・覚醒レベル最大として扱います'), '育成ウマ娘の欄に、★と覚醒レベルの扱いが出る');
	await click('[data-a="close"]');

	/* ---- 因子周回のサポカのイベント ---- */
	const fc = await page.evaluate((used) => {
		const c = UmaSkillDeckCore, X = c.screen, x = c.getTrainingSources().supportCard.entries.find((y) => y.rarity === 'SSR' && !used.includes(y.id) && X.rosterSkillResultOf({ cardIds: [y.id] }).events.some((e) => e.memberKey === 1));
		return [UmaPc.bridge.sets.ops.setFactorCard(0, x.id), x.id, X.rosterSkillResultOf({ cardIds: [x.id] }).events.filter((e) => e.memberKey === 1).length];
	}, made.ids);
	await rest(400);
	await click('[data-a="fcard"][data-v="0"]');
	check((await S('#us-pan .u-choice').count()) >= fc[2] && /Lv\d|ヒント/.test(await text('#us-pan')), '因子周回のサポカに、イベントの選択肢とヒントLv が出る', fc);
	check(await S('#us-pan .u-choice button:not([disabled])').count() === 0, '因子周回のサポカの選択肢は見るだけ（押せない）');
	await shot('fcard');
	await click('[data-a="close"]');

	/* ---- スクショで追加 ---- */
	await click('[data-a="add"]');
	await click('[data-a="impset"]');
	check(await S('.sh-guide').evaluate((i) => i.complete && i.naturalWidth > 0), 'スクショで追加：例の画像つきの案内が出る');
	await shot('shot-guide');
	const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), S('[data-a="sh-file"]').click()]);
	check(chooser.isMultiple(), 'スクショで追加：「スクショを選ぶ」で、複数枚を選ぶ窓が開く');
	const before = await plan(), free = await page.evaluate(() => { const r = UmaPc.bridge.roster.getRoster(), c = UmaSkillDeckCore, got = new Set(c.screen.rosterSkillResultOf(r).items.map((x) => x.skillId)), wanted = c.screen.visiblePartOf(r, c.screen.rosterSkillResultOf(r)).wanted, have = new Set(UmaPc.bridge.sets.getCurrent().set.skillIds); return c.taggedSkillPool().filter((s) => { const p = c.screen.skillPtData.skillPt.get(s.id); return p && p.rarity === 'white' && !/[◎×]$/.test(s.name) && wanted(s.id) && !got.has(s.id) && !have.has(s.id); }).slice(0, 5).map((s) => [s.id, s.name]); });
	const send = (L) => page.evaluate((x) => { const g = UmaPc.bridge.sets.openSkillRowsPickerForSelection; return g.call(UmaPc.bridge.sets, x, { white: x.length, gold: 2 }); }, L);
	const one = (i) => ({ id: free[i][0], name: free[i][1] });
	await send([
		{ raw: free[0][1], kind: 'exact', matchedId: free[0][0], candidates: [] },
		{ raw: before[0], kind: 'exact', matchedId: before[0], candidates: [] },
		{ raw: free[1][1] + 'x', kind: 'review', matchedId: free[1][0], autoAccepted: true, candidates: [one(1)] },
		{ raw: 'よめない', kind: 'review', matchedId: null, candidates: [one(2), one(3)] },
		{ raw: '', kind: 'none', matchedId: null, candidates: [] }]);
	await rest(400);
	const body = await text('#us-pan');
	check(body.includes('白スキル 5種を読み取りました。金スキル（約2種）は対象外です。') && body.includes('要確認 2件') && body.includes('完全一致ではない 1件') && body.includes('見つかったスキル 2種'), 'スクショで追加：読み取りの結果が、要確認・完全一致ではない・見つかったスキルに分かれて出る', body);
	check((await S('#us-pan .u-listitem[aria-checked="true"]').count()) === 2 && /2種/.test(await text('.u-panel .foot, .u-panelfoot').catch(() => '2種')), 'スクショで追加：確かなものだけ最初から選ばれ、追加済みは選べない');
	await click(`[data-a="sh-pick"][data-v="${free[2][0]}"]`);
	await click('[data-a="sh-find"][data-v="4"]');
	await S('#us-shq').fill(free[4][1]);
	await rest();
	await click(`#us-shl [data-v="${free[4][0]}"]`);
	await shot('shot-result');
	await click('[data-a="sh-add"]');
	const want = [0, 1, 2, 4].map((i) => free[i][0]).sort(), after = (await plan()).filter((id) => !before.includes(id)).sort();
	check(same(want, after), 'スクショで追加：選んだものと、名前で探したものだけが足される', [want, after]);
	await click('[data-a="undo"]');
	check(same(await plan(), before), 'スクショで追加：元に戻す1回で全部戻る');

	/* ---- 読み替え辞書 ---- */
	await S('#rail [data-id="still"]').click(); await rest(400);
	await S('.imp button', { hasText: '高度な解析オプション' }).click(); await rest();
	await S('.imp-dict textarea').fill('を回り〇 = 左回り○'); await rest();
	const dict = await page.evaluate(() => [document.getElementById('ocr-dict').value, localStorage.getItem(DICT_STORAGE_KEY)]);
	check(same(dict, ['を回り〇 = 左回り○', 'を回り〇 = 左回り○']) && (await text('.imp-dict [role="status"]')).startsWith('1件の読み替えを設定'), '読み替え辞書：書くと、今の画面の欄と保存に入り、件数が出る', dict);
	await shot('dict');
	await S('.imp-dict button').click(); await rest();
	check(await page.evaluate(() => document.getElementById('ocr-dict').value === '') && (await S('.imp-dict textarea').inputValue()) === '', '読み替え辞書：「辞書をクリア」で空になる');

	/* ---- 残りの所の金・進化と、暗い画面 ---- */
	await page.keyboard.press('Escape'); await rest();
	if (await S('.imp').first().isVisible()) { await page.keyboard.press('Escape'); await rest(); }
	for (const [sel, name] of [['.u-row.gold', '金'], ['.u-row.evo', '進化']]) {
		await S(sel).first().click(); await rest(400);
		check(await S('.k-gold, .k-evo').count() > 0, `${name}スキルの説明の小窓に、${name}と分かる印がある`);
		await colors(name + 'スキルの説明'); await shot('skill-' + name);
		await page.keyboard.press('Escape'); await rest();
	}
	if (await S('.u-notcounted button').count()) { await S('.u-notcounted button').first().click(); await rest(); await colors('数えていないスキル'); await shot('ncl'); await click('[data-a="close"]'); }
	await click('[data-a="fcard"][data-v="0"]'); await colors('因子周回のサポカの欄'); await click('[data-a="close"]');
	/* ---- オススメサポの欄（順位表は形を決め直すまで出さない。欄は順位表を入れる前と同じ） ---- */
	check(await S('[data-a="rk"]').count() === 0, '「オススメの組」のボタンを出していない');
	await openOut(); await S('.or').first().waitFor({ timeout: 60000 });
	const outBox = await page.evaluate(() => { const r = UmaPc.shell.root, y = (q) => { const e = r.querySelector('#us-pan ' + q); return e ? Math.round(e.getBoundingClientRect().top - r.querySelector('#us-pan .u-panelbody').getBoundingClientRect().top) : null; }; return { table: r.querySelectorAll('.rk').length, bar: y('.obar'), card: y('.ocs .ocard'), types: ((e) => (e ? Math.round(e.getBoundingClientRect().height) : 0))(r.querySelector('#us-pan .otys')), kinds: !!r.querySelector('#us-pan select[data-c="o-kinds"]'), acts: ['o-ex', 'o-ty', 'o-help', 'o-exc', 'o-find', 'o-pin', 'o-check', 'o-recalc', 'oadd'].filter((a) => !r.querySelector(`#us-pan [data-a="${a}"]`)) }; });
	// 条件は3行（種類の絵／何種類以上・サポカを選ぶ・？／除外）。欄の幅が狭いので2行目が折り返す
	check(outBox.table === 0 && outBox.acts.length === 0 && outBox.card !== null && outBox.types > 0 && outBox.kinds && outBox.card - outBox.types < 80, 'オススメサポ：順位表は無く、いちばん上に条件とサポカの一覧が並び、前からあるボタンがそろっている', outBox);
	await colors('オススメサポ'); await shot('out'); await S('#us-pan [data-a="o-card"]').first().click(); await rest(400); await colors('オススメサポのサポカの小窓'); await shot('out-card');
	await page.keyboard.press('Escape'); await rest(); await click('[data-a="close"]');
	await page.emulateMedia({ colorScheme: 'dark' }); await rest(400);
	for (const [w, h] of [[1200, 800], [1440, 900], [1920, 1080]]) {
		await page.setViewportSize({ width: w, height: h }); await rest(400);
		for (const [q, name] of [['[data-a="evo"]', 'evo'], ['[data-a="add"]', 'add'], ['[data-a="mem"]', 'mem'], [`[data-a="card"][data-v="${made.bang}"]`, 'card']]) {
			await click(q);
			const over = await page.evaluate(() => { const p = UmaPc.shell.root.querySelector('#us-pan'), r = p.getBoundingClientRect(); return [...p.querySelectorAll('button,.pk-s,.sn,h4')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < r.left - 1 || b.right > r.right + 1); }).length + (document.documentElement.scrollWidth > innerWidth ? 1 : 0); });
			check(over === 0, `${w}・暗い画面・${name}：はみ出さない`, over);
			await shot(`dark-${w}-${name}`);
			await click('[data-a="close"]');
		}
	}

	/* ---- スキルの内容の小窓（名前にカーソルを当てる・キーボードで選ぶ） ---- */
	await page.emulateMedia({ colorScheme: 'light' }); await page.setViewportSize({ width: 1440, height: 900 }); await rest(400);
	const tip = () => page.evaluate(() => { const L = [...UmaPc.shell.root.querySelectorAll('.u-tip')].filter((e) => !e.hidden), b = L[0] && L[0].getBoundingClientRect(); return { n: L.length, text: L.map((e) => [...e.querySelectorAll('p')].map((x) => x.textContent).join('')).join('|'), inside: !b || (b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight) }; });
	const tipAt = async (q, name) => {
		const bad = [], L = S(q), n = Math.min(await L.count(), 6);
		for (let i = 0; i < n; i++) {
			await page.mouse.move(2, 2); await rest(60);
			await L.nth(i).scrollIntoViewIfNeeded(); await rest(60);
			// 進化の一覧は説明文が行に出ているので、同じ文の小窓は出さない
			const want = await L.nth(i).evaluate((e) => { const t = (UmaSkillDeckCore.screen.desc.get(e.dataset.sk) || '').replace(/\s+/g, ''), d = e.closest('.pk') && e.closest('.pk').querySelector('.pk-d'); return d && d.textContent.replace(/\s+/g, '') === t ? '' : t; });
			await L.nth(i).hover({ force: true }); await rest(220);
			const t = await tip();
			if (want ? t.n !== 1 || t.text.replace(/\s+/g, '') !== want || !t.inside : t.n !== 0) bad.push([await L.nth(i).innerText(), want, t]);
		}
		check(n > 0 && !bad.length, `${name}：名前にカーソルを当てると、内容の小窓が1つ出る（${n}か所）`, bad);
	};
	await tipAt('#us-board .nm[data-sk]', '盤'); await shot('tip-board');
	await page.mouse.move(2, 2); await rest(200);
	check((await tip()).n === 0, '離れると消える');
	for (const [q, name] of [['[data-a="evo"]', '進化スキル'], ['[data-a="add"]', 'スキルを足す'], ['[data-a="mem"]', 'シナリオ'], ['[data-a="out"]', 'オススメサポ'], ['[data-a="sty"]', '脚質オススメ'], ['.u-notcounted [data-a="ncl"]', '数えていないスキル']]) {
		if (q === '[data-a="out"]') await openOut(); else await click(q); await S('#us-pan [data-sk]').first().waitFor({ timeout: 60000 }); await rest(300);
		await tipAt('#us-pan [data-sk]', name);
		if (await S('#us-pan [disabled] [data-sk]').count()) await tipAt('#us-pan [disabled] [data-sk]', name + 'の選べない行');
		await shot('tip-' + name); await page.mouse.move(2, 2); await click('[data-a="close"]');
	}
	await S('#us-board .nm').first().focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
	for (let i = 0; i < 4 && (await tip()).n === 0; i++) await page.keyboard.press('Tab');
	check((await tip()).n === 1, 'キーボードで選んだときも出る', await tip());
	await page.keyboard.press('Escape'); await rest(100);

	/* ---- 小窓が、ほかの操作をじゃましないか ---- */
	const popTitle = () => page.evaluate(() => { const p = UmaPc.shell.root.querySelector('#pop'); return p.hidden ? null : p.querySelector('.pc-pop-head b').textContent; });
	const names = S('#us-board .nm[data-sk]');
	const showTip = async (i) => { await page.mouse.move(2, 2); await rest(60); await names.nth(i).hover(); await rest(220); return (await tip()).n === 1; };
	let under = null;
	for (let i = 2; i < 12 && !under; i++) if (await showTip(i)) under = await page.evaluate(() => { const r = UmaPc.shell.root, t = r.querySelector('.u-tip').getBoundingClientRect(); for (const e of r.querySelectorAll('#us-board .nm[data-sk]')) { const b = e.getBoundingClientRect(), x = Math.max(b.left, t.left) + 3, y = b.top + b.height / 2; if (x < Math.min(b.right, t.right) && y > t.top && y < t.bottom) return { x: x, y: y, name: e.textContent }; } return null; });
	if (under) await page.mouse.click(under.x, under.y);
	await rest(400);
	check(!!under && (await popTitle()) === under.name && (await tip()).n === 0, '小窓の下にある行を押せる（押した行の内容が開き、小窓は残らない）', [under, await popTitle()]);
	if (await S('#pop [data-sk]').count()) await tipAt('#pop [data-sk]', '開いた窓の中');
	await page.keyboard.press('Escape'); await rest(500);
	check((await popTitle()) === null && (await tip()).n <= 1, 'Esc で窓が閉じる');
	await showTip(1); await page.keyboard.press('Control+z'); await rest(500);
	check((await tip()).n === 0, '元に戻すと、小窓は残らない', await tip());
	await page.evaluate(() => UmaSkillDeckCore.redo && UmaSkillDeckCore.redo()); await rest();
	await showTip(1); await page.evaluate(() => UmaPc.shell.root.querySelector('[data-a="view"], [data-a="by"], [data-a="g"]')); await S('button:text-is("効果")').first().click(); await rest(500);
	check((await tip()).n === 0, '並べ方を変えても、小窓は残らない');
	await showTip(1); await page.evaluate(() => { const b = UmaPc.shell.root.querySelectorAll('button'); [...b].find((x) => x.textContent === '区間').click(); }); await rest(60);
	const redraw = await page.evaluate(() => { const t = UmaPc.shell.root.querySelector('.u-tip'); return t.hidden; });
	await page.mouse.move(2, 2); await rest(300);
	check((await tip()).n === 0, '小窓が出たまま描き直しても、離れれば消える', redraw);
	await click('[data-a="add"]');
	const addName = S('#us-list [data-a="plan"] [data-sk]').nth(3);
	await addName.hover(); await rest(220);
	const p0 = await plan(), shown1 = (await tip()).n;
	await page.mouse.wheel(0, 120);
	// 送りが画面に届くまでの時間は、PC の混み具合で変わるので、消えるまで少し待つ
	const goneOnScroll = await page.waitForFunction(() => { const t = UmaPc.shell.root.querySelector('.u-tip'); return !t || t.hidden; }, null, { timeout: 500 }).then(() => true, () => false);
	check(shown1 === 1 && goneOnScroll, 'スクロールすると、小窓は消える');
	await page.mouse.move(2, 2); await rest(200);
	await addName.scrollIntoViewIfNeeded(); await addName.click(); await rest(700);
	check((await plan()).length !== p0.length && (await tip()).n === 0, '「スキルを足す」の名前を押すと今までどおり足され、小窓が出直さない', [p0.length, (await plan()).length, await tip()]);
	await S('#us-pan [data-a="plan"]').nth(3).focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); await rest(100);
	const keyTip = await tip(), p1k = (await plan()).length;
	await page.keyboard.press('Enter'); await rest(500);
	check(keyTip.n === 1 && (await plan()).length !== p1k, 'キーボード：Tab で内容が出て、Enter で今までどおり選べる', [keyTip, p1k]);
	await page.keyboard.press('Escape'); await rest();
	check(await S('#us-pan .u-panel').count() === 0 && (await tip()).n === 0, 'Esc で欄が閉じ、小窓も残らない');
	const cost = await page.evaluate(() => { const L = [...UmaPc.shell.root.querySelectorAll('#us-board .nm[data-sk]')], t = performance.now(); let n = 0; for (let k = 0; k < 20; k++) L.forEach((e, i) => { e.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true, pointerType: 'mouse', clientX: i, clientY: k + 1 })); n++; }); return (performance.now() - t) / n; });
	await page.mouse.move(3, 3); await rest(200);
	console.log('名前1つに当てたときの処理：' + cost.toFixed(4) + 'ms');
	check(cost < 1, '名前に当てたときの処理は、1回 1ms 未満', cost);
	/* カーソルの無い機器 */
	const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', hasTouch: true });
	await tctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const tp = await tctx.newPage(); await tp.goto(server.base + '/special.html');
	await tp.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 }); await closeNews(tp);
	await tp.evaluate((x) => { UmaPc.bridge.roster.ops.changeCards(x); }, made.ids); await tp.waitForTimeout(800);
	const TS = (q) => tp.locator('#pc-root').locator(q), tplan = () => tp.evaluate(() => (UmaPc.bridge.sets.getCurrent().set.skillIds || []).length), ttip = () => tp.evaluate(() => { const t = UmaPc.shell.root.querySelector('.u-tip'); return t.hidden ? '' : t.innerText; });
	await TS('#us-board .nm').first().tap(); await tp.waitForTimeout(400);
	check((await TS('#pop p').first().innerText()).length > 4 && !(await ttip()), 'カーソルの無い機器：盤の名前を押すと、内容が開く');
	await tp.keyboard.press('Escape'); await tp.waitForTimeout(300);
	await TS('[data-a="add"]').first().tap(); await tp.waitForTimeout(600);
	const cdp = await tctx.newCDPSession(tp), box = await TS('#us-list [data-a="plan"] [data-sk]').first().boundingBox(), pt = [{ x: box.x + 10, y: box.y + box.height / 2 }], tp0 = await tplan();
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await tp.waitForTimeout(650);
	const heldTip = await ttip();
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await tp.waitForTimeout(400);
	check(heldTip.length > 4 && await tplan() === tp0, 'カーソルの無い機器：押すと選ぶ行は、長押しで内容が出て、選ばれない', [heldTip, tp0, await tplan()]);
	await TS('#us-list [data-a="plan"] [data-sk]').first().tap(); await tp.waitForTimeout(600);
	check(await tplan() === tp0 + 1 && !(await ttip()), 'カーソルの無い機器：短く押すと、今までどおり足される', [tp0, await tplan(), await ttip()]);
	await tctx.close();

	/* ---- 今の収録データには無い場合（中身を差し替えて確かめる） ---- */
	const rewrite = (p, name, fn) => p.route('**/data/' + name + '*', async (r) => { const d = await (await r.fetch()).json(); fn(d); await r.fulfill({ json: d }); });
	let future = null, noEvent = null, noLevel = null;
	const odd = await open(async (p) => {
		await rewrite(p, 'support-cards.json', (d) => { const x = d.entries.filter((e) => e.rarity === 'SSR').pop(); x.releaseAt = '2099-01-28T12:00:00+09:00'; future = x; });
		await rewrite(p, 'support-card-event-skills.json', (d) => {
			const L = d.entries.filter((e) => e.status === 'done' && (e.chain || []).length === 1 && e.chain[0].choices.length === 1 && (e.chain[0].choices[0].skills || []).length === 1);
			noEvent = L[0].cardId; L[0].status = 'pending'; delete L[0].chain;
			noLevel = L.slice(1).map((e) => { e.chain[0].choices[0].skills[0].hintLevel = null; return e.cardId; });
		});
	});
	const O = (q) => odd.locator('#pc-root').locator(q);
	await odd.evaluate((x) => { const R = UmaPc.bridge.roster.ops; R.setFilter('style', ''); for (const id of x[1]) { R.changeCards([x[0], id, null, null, null, null]); const X = UmaSkillDeckCore.screen, i = X.rosterPtInputsOf(UmaPc.bridge.roster.getRoster()), d = X.skillPtData; if (i.sources.length && X.computeRosterPt({ sources: i.sources, rules: d.rules, skillPt: d.skillPt, stepUp: d.stepUp, statusId: i.settings.status, umaHintLevel: i.settings.umaHintLevel, offSkillIds: i.offIds }).unknownLevelSkillIds.length) return id; } return null; }, [noEvent, noLevel]);
	await odd.waitForTimeout(500);
	check((await O('.u-notcounted.alert').innerText()).includes('イベントスキル未収録'), 'イベントスキルが未収録のカードがあると、知らせが出る');
	await O('[data-a="total"]').first().click(); await odd.waitForTimeout(300);
	check(/ヒントLvが不明なスキル\d+種は Lv0 として計算しています/.test(await O('#pop').innerText()), 'ヒントLv が不明なスキルがあると、合計の説明に出る', await O('#pop').innerText());
	await odd.keyboard.press('Escape');
	await O('[data-a="card"][data-v="5"], [data-a="add6"], #us-lu .u-card.empty').last().click().catch(() => {}); await odd.waitForTimeout(500);
	if (await O('[data-a="plist"][data-v="1"]').count()) await O('[data-a="plist"][data-v="1"]').click();
	await O('.u-panel input, #us-pan input').first().fill(future.charaName); await odd.waitForTimeout(500);
	check((await O(`#us-list [data-v="${future.id}"] .soon`).innerText()) === '1/28〜', '実装前のカードに、日付の印が付く');
	await odd.close();

	/* ---- 衣装の進化で選べない理由・必ず得られるイベント・位置の除外 ---- */
	await page.setViewportSize({ width: 1440, height: 900 }); await page.emulateMedia({ colorScheme: 'light' });
	const uma = await page.evaluate(() => {
		const c = UmaSkillDeckCore, X = c.screen, B = UmaPc.bridge, L = c.getTrainingSources().trainingUmamusume.entries;
		const u = L.find((x) => { const r = Object.assign({}, B.roster.getRoster(), { umaId: x.id }), p = X.visiblePartOf(r, X.rosterSkillResultOf(r)).evoPlan; return p && p.a.some((e) => e.choice !== 'invalid' && e.targets.some((t) => { if (t.fit !== 'no') return false; const m = c.getEvolutionNgMarks(t.id, c.outside.resolvedFilterOf(r), c.outside.raceOf(r)); return m && ((m.descRanges || []).length || (m.appended || []).length); })); });
		if (u) B.roster.ops.setUma(u.id);
		return u ? u.id : null;
	});
	await rest(500);
	await click('[data-a="evo"]');
	check(!!uma && (await S('#us-pan .pk[disabled] .ng').count()) > 0 && await S('#us-pan .ng').first().evaluate((e) => getComputedStyle(e).color !== getComputedStyle(e.parentElement).color), '選べない衣装の進化は、合わない条件の字だけが赤くなる', [uma, await S('#us-pan .ng').allInnerTexts()]);
	await colors('進化スキル（衣装）'); await shot('evo-ng');
	await click('[data-a="close"]');
	const fixed = await page.evaluate(() => { const r = UmaSkillDeckCore.screen.rosterSkillResultOf(UmaPc.bridge.roster.getRoster()), L = r.fixedEvents.concat(r.infoEvents || []).filter((e) => e.condition || e.name); return L.map((e) => [e.memberKey, e.condition || '', e.name || '']); });
	console.log('必ず得られるイベント：' + JSON.stringify(fixed.slice(0, 4)));
	const info = await page.evaluate(() => { const c = UmaSkillDeckCore, X = c.screen, B = UmaPc.bridge, u = c.getTrainingSources().trainingUmamusume.entries.find((x) => (X.rosterSkillResultOf(Object.assign({}, B.roster.getRoster(), { umaId: x.id })).infoEvents || []).some((e) => e.condition)); if (!u) return null; B.roster.ops.setUma(u.id); return X.rosterSkillResultOf(B.roster.getRoster()).infoEvents.filter((e) => e.condition).map((e) => e.condition); });
	await rest(500);
	await click('[data-a="uma"]'); if (await S('[data-a="plist"][data-v="0"]').count()) await click('[data-a="plist"][data-v="0"]');
	const umaText = await text('#us-pan');
	check(!!info && info.every((t) => umaText.includes('条件：' + t.replace(/\s+/g, ' '))) && umaText.includes('確定'), '必ず得られるイベントの条件と中身が出る', [info, umaText.slice(0, 300)]);
	await shot('uma-info'); await click('[data-a="close"]');
	await page.evaluate(() => UmaPc.bridge.roster.ops.setFilter('style', 'nige')); await rest(400);
	await click('[data-a="add"]');
	const pos = async () => [await S('[data-a="cpos"]').getAttribute('aria-checked'), parseInt(await text('#us-addn'), 10)];
	const p1 = await pos(); await click('[data-a="cpos"]'); const p2 = await pos();
	check(p1[0] === 'true' && p2[0] === 'false' && p2[1] > p1[1], '脚質が逃げのとき「中団・後方除外」が最初から入っていて、外すと増える', [p1, p2]);
	const lowBefore = p2[1]; await click('[data-a="clow"]');
	check((await pos())[1] < lowBefore, '「ちょっと以下除外」で減る');
	// 条件を1つずつ選び、今の画面の「条件で検索」と比べる。緑のスキルは、今の画面では別のボタンから足すので、新しい画面だけに出る
	const diffs = [];
	let tried = 0;
	for (const ax of await page.evaluate(async () => { const s = UmaPc.bridge.sets.ops.search; return s.view().axes.map((a) => [a.key, a.options.map((o) => o.value)]); })) {
		if (!(await S(`[data-a="cax"][data-v="${ax[0]}"]`).count())) { diffs.push(['軸が無い', ax[0]]); continue; }
		await click(`[data-a="cax"][data-v="${ax[0]}"]`);
		for (const v of ax[1]) {
			const f = `[data-a="cfo"][data-v="${v}"]`;
			if (!(await S(f).count())) { diffs.push(['選択肢が無い', ax[0], v]); continue; }
			await click(f);
			const d = await page.evaluate(async ([k, val]) => {
				const r = UmaPc.shell.root, s = UmaPc.bridge.sets.ops.search, c = UmaSkillDeckCore, green = (id) => c.isPassiveSkill ? c.isPassiveSkill(c.findSkill(id)) : null;
								const rows = s.view().rows, was = rows.filter((x) => !x.blocked).map((x) => x.id), L = [...r.querySelectorAll('#us-list [data-v]')].filter((e) => e.dataset.a === 'plan' || e.dataset.a === 'nofit'), now = L.filter((e) => !e.disabled && e.dataset.a === 'plan' && e.getAttribute('aria-checked') !== 'true').map((e) => e.dataset.v), n = parseInt((r.querySelector('[data-a="addall"]') || { textContent: '0' }).textContent, 10) || 0, nm = (id) => (c.findSkill(id) || {}).name;
				return { less: was.filter((id) => !now.includes(id)).map(nm), more: now.filter((id) => !was.includes(id)).map(nm), was: was.length, n: n, len: L.length };
			}, [ax[0], v]);
			tried++;
			if (d.n !== d.was || (d.len < 140 && (d.less.length || d.more.length))) diffs.push([ax[0], v, d]);
			await click(f);
		}
	}
	await click('[data-a="cax"][data-v="distance"]');
	await S('#us-dist').fill('2400'); await rest(400);
	const far = [parseInt(await text('[data-a="addall"]'), 10), await page.evaluate(() => UmaPc.bridge.sets.ops.search.view().rows.filter((x) => !x.blocked).length)];
	check(far[0] === far[1] && far[0] > 0, '「目標のレースの距離」に入れると、その距離で絞り込む', far);
	await S('#us-dist').fill('2401'); await rest(400);
	check((await text('#us-diste')).length > 0, '無い距離を入れると、理由が出る', await text('#us-diste'));
	await S('#us-dist').fill(''); await rest(300);
	check(tried > 20 && diffs.length === 0, `条件を1つずつ選んだとき（${tried}通り）、まとめて足せるスキルが今の画面の「条件で検索」と同じ`, diffs);

	/* ---- 「パッシブ」（緑スキル）。今の画面の「緑スキルを追加」の一覧と比べる ---- */
	await page.evaluate(() => UmaPc.bridge.roster.ops.setFilter('style', 'senko')); await rest(400);
	const cap = () => page.evaluate(() => { const L = [...UmaPc.shell.root.querySelectorAll('#us-list [data-v]')].filter((e) => /^(plan|nofit)$/.test(e.dataset.a)), G = UmaSkillDeckCore.getPoolExcludedSkills().map((x) => x.id), now = L.map((e) => e.dataset.v); return { n: now.length, g: G.length, less: G.filter((id) => !now.includes(id)), more: now.filter((id) => !G.includes(id)), more2: !!UmaPc.shell.root.querySelector('#us-list [data-a="more"]') }; });
	const allGreen = async () => { while (await S('#us-list [data-a="more"]').count()) await click('#us-list [data-a="more"]'); return cap(); };
	if (await S('[data-a="cfx"]').count()) await click('[data-a="cfx"]');
	await click('[data-a="cax"][data-v="effect"]');
	await click('[data-a="cfo"][data-v="passive"]');
	const g1 = await allGreen();
	check(g1.n === g1.g && g1.g > 0 && !g1.less.length && !g1.more.length, `「パッシブ」を1回押すと、緑スキルだけになる（今の画面の一覧と同じ ${g1.g}種）`, g1);
	await shot('green');
	const planned0 = (await plan()).length, addN = parseInt(await text('[data-a="addall"]'), 10);
	await click('#us-list [data-a="plan"][aria-checked="false"]:not([disabled])');
	check((await plan()).length === planned0 + 1 && await page.evaluate((id) => UmaSkillDeckCore.getPoolExcludedSkills().some((x) => x.id === id), (await plan()).pop()), '緑スキルを1つ足せる');
	check(parseInt(await text('[data-a="addall"]'), 10) === addN - 1, '「まとめて足す」の数が1つ減る', addN);
	await click('[data-a="cfo"][data-v="stamina"]');
	const g2 = await allGreen();
	check(!g2.less.length && g2.more.length > 0 && await page.evaluate((L) => L.every((id) => UmaSkillDeckCore.findSkill(id).tags.effect.includes('stamina')), g2.more), '「パッシブ」と「回復」を選ぶと、どちらかに当たるものが出る', g2);
	await click('[data-a="cfx"]');
	check((await S('[data-a="cfo"][data-v="passive"]').getAttribute('aria-pressed')) === 'false', '「条件を外す」でパッシブも外れる');

	/* ---- 貼り付けで決まらない名前 ---- */
	const two = await page.evaluate(() => UmaPc.umastar.makeModel(UmaSkillDeckCore).poolIds().filter((id) => !UmaPc.bridge.sets.ops.blockedReasonOf(id, 'paste')).slice(10, 12).map((id) => [id, UmaSkillDeckCore.getSkillName(id)]));
	await click('[data-a="paste"]');
	await S('#us-ptx').fill(two[0][1] + '\nないスキルの名前\nこれも無い名前です'); await click('[data-a="pastechk"]');
	check(await S('.us-ask').count() === 2 && await S('[data-a="pfind"]').count() === 2 && await S('[data-a="pskip"]').count() === 2, '見つからない名前の1件ずつに「入力して探す」「無視する」がある');
	await S('[data-a="pskip"]').nth(1).click(); await rest();
	check(await S('.us-ask').count() === 1, '「無視する」で、その名前だけが消える');
	await click('[data-a="pfind"]');
	await S('#us-pf').pressSequentially(two[1][1].slice(0, 3)); await rest();
	check(await S('#us-pfl [data-v="' + two[1][0] + '"]').count() === 1 && await page.evaluate(() => UmaPc.shell.root.activeElement.id) === 'us-pf', '名前の一部を入れると、候補が出る（入力は続けられる）');
	await shot('paste-find');
	await S('#us-pfl [data-v="' + two[1][0] + '"]').click(); await rest();
	check((await S('.us-ask [data-a="ppick"]').getAttribute('aria-checked')) === 'true' && /^2種/.test(await text('.u-panelfoot')), '選ぶと、足すスキルに入る', await text('.u-panelfoot'));
	await click('[data-a="pasteok"]');
	const both = await plan();
	check(two.every(([id]) => both.includes(id)), '「追加する」で、見つかったものと探したものの両方が入る');

	/* ---- 説明の小窓・シナリオの必ず得るもの ---- */
	await page.mouse.move(5, 5); await S('[data-a="sty"]').hover(); await rest(300);
	check(/まとめて追加します/.test(await S('#us-tip').innerText()) && await S('#us-tip').isVisible(), '「脚質オススメ」にカーソルを当てると、説明が出る');
	await shot('sty-tip'); await page.mouse.move(5, 5); await rest();
	check(!(await S('#us-tip').isVisible()), '離すと消える');
	for (const rc of await page.evaluate(() => { const seen = new Set(), c = UmaSkillDeckCore, L = []; c.getUpcomingRaces().filter((x) => x.selectable !== false).forEach((r) => { c.outside.setRace(r); const s = c.screen.rosterSkillResultOf(UmaPc.bridge.roster.getRoster()).scenario; if (s && !seen.has(s.name)) { seen.add(s.name); L.push([r.id, s.name, s.events]); } }); return L; })) {
		await page.evaluate((id) => UmaSkillDeckCore.outside.setRace(UmaSkillDeckCore.getUpcomingRaces().find((r) => r.id === id)), rc[0]); await rest(500);
		if (await S('[data-a="close"]').count()) await click('[data-a="close"]');
		await click('#us-lu [data-a="mem"]');
		const heads = await S('.u-panelbody .pkb h4').allInnerTexts(), fixed = rc[2].filter((e) => e.type === 'fixed');
		check(heads.length === rc[2].length && rc[2].every((e, i) => heads[i].includes(e.name) && (!e.when || heads[i].includes(e.when)) && /確定/.test(heads[i].replace(e.name, '')) === (e.type === 'fixed')), `シナリオ『${rc[1]}』：必ず得るもの ${fixed.length}件に、時期と「確定」が出る`, heads);
		await shot('scenario-' + rc[0]);
	}

	/* ---- 「◎を○のまま取る」を続けて切り替える ---- */
	const circle = await open();
	await circleChecks(circle, check, async (n) => { if (shots) await circle.screenshot({ path: path.join(shots, n + '.png') }); });
	await circle.close();

	/* ---- 因子周回を右に集める・選ぶ欄の左右・コース位置 ---- */
	const gather = await open();
	await gatherChecks(gather, check, async (n) => { if (shots) await gather.screenshot({ path: path.join(shots, n + '.png') }); });
	await gather.close();

	/* ---- 知らせ ---- */
	const noUma = await open((p) => p.route('**/data/training-umamusume.json*', (r) => r.abort()));
	await noUma.waitForTimeout(300);
	const nu = await noUma.evaluate(async () => {
		const r = UmaPc.shell.root, t = r.querySelector('#toast'), cards = UmaSkillDeckCore.getTrainingSources().supportCard.entries;
		const out = { empty: !!r.querySelector('#screen .u-empty'), toast: t.hidden ? '' : t.innerText };
		UmaPc.bridge.roster.ops.changeCards([cards[cards.length - 1].id]);
		await new Promise((ok) => setTimeout(ok, 600));
		out.rows = r.querySelectorAll('#us-board .u-row').length;
		r.querySelector('#us-lu [data-a="uma"]').click();
		await new Promise((ok) => setTimeout(ok, 400));
		out.panel = r.querySelector('.u-panelhead h2').innerText;
		return out;
	});
	check(!nu.empty && nu.rows > 0 && /育成ウマ娘/.test(nu.panel), '育成ウマ娘のデータだけ読めないとき、残りは使える', nu);
	check(/読み込めませんでした/.test(nu.toast), '育成ウマ娘のデータだけ読めないとき、知らせが出る', nu);
	await noUma.close();
	const lost = await open((p) => p.route('**/data/skill-pt-rules.json*', (r) => r.abort()));
	await lost.waitForTimeout(800);
	const alert = await lost.evaluate(() => { const a = UmaPc.shell.root.querySelector('.u-notcounted.alert'); return a ? a.innerText : (UmaPc.shell.root.querySelector('#us-board') || {}).innerText; });
	check(/Pt のデータを読み込めませんでした/.test(alert || ''), 'Pt のデータが読めないとき、知らせが出る', alert);
	await lost.close();
	console.log('金・進化を見た所 [金, 進化]：' + JSON.stringify(seenGold));
	check(errors.length === 0, 'エラーが出ない', errors);
} catch (e) { ng++; console.log('[NG] 途中で止まった: ' + (e.stack || e)); } finally {
	clearTimeout(limit);
	console.log(`合計: OK ${ok} / NG ${ng}`);
	await browser.close(); await server.close();
	if (lock.release) lock.release();
	process.exitCode = ng ? 1 : 0;
}
