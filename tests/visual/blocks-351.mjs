// T351（2026-12-26）の検査。1枚のサポートカードに「確かめた連続イベント（chain）」と「名前だけ分かっているスキル（unplaced）」を一緒に持つデータ。
//  (1) 計算: 確かめた分は選択肢を選べて●、名前だけの分はいつも△。Pt・自動の選択・オススメサポの点数に、名前だけの分が入らない
//  (2) 画面（UmaStar の①。390px と 1280px）: 印・取得のチェック・小窓の選択肢・Pt の合計
//  (3) Deck (αテスト) のオススメサポ: 候補と結果が、名前だけの分が無いときと同じ
//  (4) check:catalog: この形を通し、間違った形を止める（サポートカードと、育成ウマ娘のイベント）
//  (5) 育成ウマ娘のイベントの名前だけのスキル: ①の表と小窓で△・Pt に入らない（390px と 1280px）
// カードとスキルは実データから拾い、イベントは作り物に差し替える（名前は書かない。恒久ルール1）。
// run-smoke.mjs の末尾から register351() で呼ばれる（`npm run test:visual -- --only=T351`）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { reloadReady } from './lib/page-ready.mjs';
import { clickEvents } from './lib/col-menu.mjs';

export async function register351({ block, assert, browser, base, openPage, REPO_ROOT }) {
	const json = (p) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, p), 'utf8'));
	const cardsAll = json('data/support-cards.json').entries;
	const rarity = new Map(json('data/skill-pt.json').entries.map((e) => [e.skillId, e.rarity]));
	const [K, B] = cardsAll.filter((c) => c.rarity === 'SSR' && c.isGroup === false && c.dataStatus.hint === 'done').reduce((a, c) => (a.length < 2 && !a.some((x) => x.charaName === c.charaName) ? a.concat(c) : a), []);
	const hinted = new Set([K, B].flatMap((c) => c.hintSkills.map((s) => s.skillId)));
	const steps = json('data/skill-step-up.json').entries;
	const chained = new Set(steps.flatMap((e) => [e.skillId, ...(e.prevSkillIds || [])]));
	// 前段の関係を持たない白。0〜3 … K の3択（3 はどの選択肢にもある）／4 … K の名前だけ／5・6 … B の回／7・8 … B の名前だけ
	const W = json('uma-skill-deck-skills.json').skills.filter((s) => rarity.get(s.id) === 'white' && !hinted.has(s.id) && !chained.has(s.id)).slice(0, 9);
	const ref = (i, lv) => ({ skillId: W[i].id, name: W[i].name, hintLevel: lv }), named = (i) => ({ skillId: W[i].id, name: W[i].name }), id = (i) => W[i].id;
	const split = (i) => ({ results: [[ref(i, 2), ref(3, 2)], [ref(i, 1), ref(3, 1)]] });   // 大成功／成功
	const rows = (withNamed) => [
		{ cardId: K.id, status: 'done', chain: [{ step: 3, choices: [split(0), split(1), split(2)] }], ...(withNamed ? { unplaced: [named(4)] } : {}) },
		{ cardId: B.id, status: 'done', chain: [{ step: 1, choices: [{ skills: [ref(5, 1)] }] }, { step: 3, choices: [{ skills: [ref(6, 3)] }, { skills: [] }] }], ...(withNamed ? { unplaced: [named(7), named(8)] } : {}) },
	];
	const NAMED = [4, 7, 8].map(id), KEY = 'card:' + K.id + '#0';
	const send = (body) => (route) => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
	const routes = async (page, entries) => {
		await page.route('**/data/support-card-event-skills.json*', send({ dataVersion: '2026-12-26a', category: 'supportCardEventSkill', note: '検査用', entries }));
		await page.route('**/data/character-event-skills.json*', send({ dataVersion: '2026-12-26a', category: 'characterEventSkill', note: '検査用', entries: [] }));
	};
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404/.test(m));

	await block('T351(1) 確かめたイベントと名前だけのスキルを一緒に持つカード: ●△・Pt・逆引き・オススメサポの計算', async () => {
		assert(W.length === 9 && K.id !== B.id, 'T351(1) 前提: カード2枚と白スキル9種を拾えた', { W: W.length });
		const calc = async (withNamed) => {
			const { ctx, page, errors } = await openPage(browser, base, 'uma-skill-deck.html');
			await routes(page, rows(withNamed));
			const r = await page.evaluate(async ({ cardIds, KEY, NAMED }) => {
				const C = UmaSkillDeckCore; await C.loadTrainingSources(true); await C.loadSkillPtData();
				const at = (choice) => {
					const o = { eventChoices: choice === null ? {} : { [KEY]: choice }, autoChoose: true }, x = C.computeRosterSkills({ umaId: '', cardIds }, o), pt = C.getRosterPtDetail({ umaId: '', cardIds, eventChoices: o.eventChoices });
					return { sure: x.skillIds.slice().sort(), maybe: x.items.filter((i) => !i.sure).map((i) => i.skillId).sort(), events: x.events, unconfirmed: x.unconfirmed.filter((u) => u.what === 'イベント').length,
						named: x.sources.filter((s) => NAMED.includes(s.skillId)).map((s) => [s.sure, s.hintLevel, s.kind]), pt: { total: pt.total, kinds: pt.kinds, items: pt.items.concat(pt.prevItems).map((i) => i.skillId).sort() } };
				};
				const P = C.outside.build({ roster: {}, exclude: {} });
				return { none: at(null), picks: [0, 1, 2].map(at), by: NAMED.map((s) => C.cardsWithSkill(s).map((c) => c.cardId + c.how)), status: cardIds.map(C.eventStatusOf),
					cands: P.cands.map((c) => c.id).sort(), src: cardIds.map((c) => P.cardSrc.get(c)) };
			}, { cardIds: [K.id, B.id], KEY, NAMED });
			assert(jsErrors(errors).length === 0, 'T351(1) コンソールのエラー0件', errors.slice(0, 3));
			await ctx.close(); return r;
		};
		const [w, o] = await Promise.all([calc(true), calc(false)]);
		const has = (l, i) => l.includes(id(i));
		assert(w.none.events.length === 2 && w.none.events.find((e) => e.eventKey === KEY).choices.length === 3 && JSON.stringify(w.none.events) === JSON.stringify(o.none.events), 'T351(1) 選べるイベントは確かめた回だけ（3択のまま）', w.none.events.map((e) => e.eventKey));
		assert([0, 1, 2].every((i) => has(w.none.maybe, i)) && has(w.none.sure, 3) && has(w.none.sure, 5) && has(w.none.sure, 6), 'T351(1) 選ぶ前: 3択の分は△、どの選択肢にもある分・選択肢の無い回・自動で決まる回は●', w.none);
		w.picks.forEach((p, i) => assert(has(p.sure, i) && [0, 1, 2].every((j) => j === i || (!has(p.sure, j) && !has(p.maybe, j))), 'T351(1) 選択肢' + (i + 1) + 'を選ぶと、その分だけ●', { sure: p.sure, maybe: p.maybe }));
		[w.none, ...w.picks].forEach((p, i) => {
			const q = [o.none, ...o.picks][i], name = 'T351(1) ' + (i ? '選択肢' + i : '選ぶ前') + ': ';
			assert(NAMED.every((s) => p.maybe.includes(s) && !p.sure.includes(s)) && p.named.length === 3 && p.named.every((s) => s[0] === false && s[1] === null && s[2] === 'event'), name + '名前だけの3種は△で、Lv を持たない', p.named);
			assert(p.pt.total > 0 && JSON.stringify(p.pt) === JSON.stringify(q.pt) && JSON.stringify(p.sure) === JSON.stringify(q.sure), name + 'Pt の合計・種数・●が、名前だけの分が無いときと同じ（' + p.pt.total + ' Pt）', { p: p.pt.total, q: q.pt.total });
			assert(JSON.stringify(p.maybe.filter((s) => !NAMED.includes(s))) === JSON.stringify(q.maybe) && p.unconfirmed === 0, name + '△は名前だけの分が増えただけで、「未確認」は出ない', p.maybe);
		});
		assert(new Set(w.picks.map((p) => p.pt.items.join())).size === 3, 'T351(1) 選択肢ごとに、Pt に数えるスキルが変わる', w.picks.map((p) => p.pt.total));
		const of = (r, k, c) => r.by[k].includes(c.id + 'イベント');
		assert(of(w, 0, K) && of(w, 1, B) && of(w, 2, B) && !of(o, 0, K) && !of(o, 1, B), 'T351(1) 名前だけのスキルからも、得られるサポカを引ける', w.by);
		assert(w.status.join() === 'done,done' && w.cands.includes(K.id) && JSON.stringify([w.cands, w.src]) === JSON.stringify([o.cands, o.src]), 'T351(1) オススメサポの候補と点数の元に、名前だけの分は入らない', w.src);
	});

	for (const [w, h] of [[390, 844], [1280, 900]]) await block('T351(2) UmaStar ①の表と小窓（' + w + 'px）: 確かめた分は選べて●、名前だけの分は△で Pt に入らない', async () => {
		const T = 'T351(2) ' + w + 'px ', P = '#deck-roster-panel ';
		const { ctx, page, errors } = await openPage(browser, base, 'special.html', { width: w, height: h });
		await routes(page, rows(true));
		await page.evaluate((cardIds) => localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify({ umaId: '', cardIds })), [K.id, B.id, null, null, null, null]);
		await reloadReady(page);
		for (let i = 0; i < 2; i++) if (await page.isVisible('#ui-notice')) await page.click('[data-act="notice-ok"]');
		await page.evaluate(() => selectStepTab(0));
		await page.waitForSelector(P + '[data-usd-el="pt-total"]', { timeout: 10000 });
		const read = () => page.evaluate((P) => {
			const num = (e) => Number(document.querySelector(P + '[data-usd-el="' + e + '"]').textContent.replace(/[^0-9]/g, ''));
			return { total: num('pt-total'), count: num('pt-count'), over: document.documentElement.scrollWidth - window.innerWidth,
				rows: Object.fromEntries([...document.querySelectorAll(P + '.usd-roster-grow[data-skill-id]')].map((r) => [r.dataset.skillId, { got: r.querySelectorAll('.usd-roster-got').length, maybe: r.querySelectorAll('.usd-roster-maybe').length, box: !!r.querySelector('input:checked') }])) };
		}, P);
		const mark = (v, i) => { const r = v.rows[id(i)]; return !r ? 'なし' : r.got === 1 && !r.maybe && r.box ? '●' : r.maybe === 1 && !r.got && !r.box ? '△' : JSON.stringify(r); };
		const v0 = await read();
		assert([0, 1, 2, 4, 7, 8].every((i) => mark(v0, i) === '△') && [3, 5, 6].every((i) => mark(v0, i) === '●'), T + '選ぶ前: 3択と名前だけの分は△（取得のチェックなし）、決まっている分は●', W.map((_, i) => mark(v0, i)));
		// 列の位置は、種別の順に並ぶので画面から引く
		const key = await page.evaluate(([a, b]) => String(UmaSkillDeckCore.sortCardIdsByType([a, b]).indexOf(a) + 1), [K.id, B.id]);
		await clickEvents(page, P, key);
		const POP = '[data-usd-el="info-pop"]:not([hidden]) ';
		await page.waitForSelector(POP + '[data-usd-el="event"]');
		const pop = () => page.evaluate((POP) => ({ events: document.querySelectorAll(POP + '[data-usd-el="event"]').length, choices: document.querySelectorAll(POP + '[data-usd-el="event-choice"]').length,
			skills: Object.fromEntries([...document.querySelectorAll(POP + '[data-usd-el="ev-skill"]')].map((e) => [e.dataset.skillId, e.dataset.usdMaybe === '1' ? '△' : '●'])) }), POP);
		const p0 = await pop();
		assert(p0.events === 1 && p0.choices === 3 && p0.skills[id(4)] === '△' && p0.skills[id(0)] === '△' && p0.skills[id(3)] === '●', T + '小窓: 確かめた回の3択だけが並び、名前だけの分はスキルの一覧に△で出る', p0);
		await page.locator(POP + '[data-usd-el="event-choice"]').nth(1).click();
		await page.waitForFunction(([POP, s]) => { const e = document.querySelector(POP + '[data-usd-el="ev-skill"][data-skill-id="' + s + '"]'); return e && e.dataset.usdMaybe !== '1'; }, [POP, id(1)]);
		const p1 = await pop();
		assert(p1.skills[id(1)] === '●' && !p1.skills[id(0)] && !p1.skills[id(2)] && p1.skills[id(4)] === '△', T + '小窓: 2つ目を選ぶとその分だけ●になり、名前だけの分は△のまま', p1);
		await page.keyboard.press('Escape');
		const v1 = await read();
		assert(mark(v1, 1) === '●' && mark(v1, 0) === 'なし' && mark(v1, 2) === 'なし' && [4, 7, 8].every((i) => mark(v1, i) === '△'), T + '表: 選んだ分が●、名前だけの分は△のまま', W.map((_, i) => mark(v1, i)));
		// 名前だけの分が無いデータで同じ選択をした合計と比べる
		const plain = await page.evaluate(async (rows) => {
			const saved = JSON.parse(localStorage.getItem('umaSkillDeck:draftRoster:special')), doc = UmaSkillDeckCore.getTrainingSources().supportCardEventSkill;
			const before = UmaSkillDeckCore.getRosterPtDetail(saved), keep = doc.entries;
			doc.entries = rows; const after = UmaSkillDeckCore.getRosterPtDetail(saved); doc.entries = keep;
			return { before: before.total, after: after.total, kinds: after.kinds };
		}, rows(false));
		assert(v1.total > v0.total && v1.total === plain.after && plain.before === plain.after && v1.count === plain.kinds && v1.count === v0.count + 1, T + 'Pt の合計と種数は選んだ分だけ増え、名前だけの分は入らない（' + v0.total + ' → ' + v1.total + ' Pt）', { v0: [v0.total, v0.count], v1: [v1.total, v1.count], plain });
		assert(v0.over <= 0 && v1.over <= 0 && jsErrors(errors).length === 0, T + '横スクロールなし・コンソールのエラー0件', { over: v1.over, errors: errors.slice(0, 3) });
		await ctx.close();
	});

	await block('T351(3) Deck のオススメサポ: 名前だけの分があっても候補と結果が同じ', async () => {
		const solve = async (withNamed) => {
			const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage(), errors = [];
			page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
			await routes(page, rows(withNamed));
			await page.goto(base + '/deck-alpha.html'); await page.waitForFunction(() => window.DeckAlphaSupport);
			const r = await page.evaluate(async (miss) => { const D = DeckAlphaSupport, r = await D.solve({ miss, all: miss, count: 2, excluded: [] }); return { cands: D.candidates(), cards: D.candidates().map((c) => D.card(c)), r }; }, W.map((s) => s.id));
			assert(errors.length === 0, 'T351(3) コンソールのエラー0件', errors.slice(0, 3));
			await ctx.close(); return r;
		};
		const [w, o] = await Promise.all([solve(true), solve(false)]);
		assert(w.cands.length === 2 && w.cands.includes(K.id) && w.cands.includes(B.id) && !w.r.partial && w.r.got === 4, 'T351(3) 2枚とも候補で、確かめた4種だけを数える', { cands: w.cands, got: w.r.got });
		assert(JSON.stringify(w) === JSON.stringify(o), 'T351(3) 候補・組・埋まる数が、名前だけの分が無いときと同じ', null);
	});

	await block('T351(4) check:catalog: 確かめた回と名前だけのスキルを一緒に持つ行を通し、間違った形を止める', async () => {
		// check-catalog の --dir は、リポジトリからの相対
		fs.mkdirSync(path.join(REPO_ROOT, 'output/scratch'), { recursive: true });
		const dir = fs.mkdtempSync(path.join(REPO_ROOT, 'output/scratch/t351-catalog-')), rel = path.relative(REPO_ROOT, dir);
		try {
			fs.cpSync(path.join(REPO_ROOT, 'data'), dir, { recursive: true });
			const file = path.join(dir, 'support-card-event-skills.json'), doc = json('data/support-card-event-skills.json');
			const at = doc.entries.findIndex((e) => e.status === 'done' && e.chain.length), row = doc.entries[at];
			const inChain = row.chain.flatMap((ev) => ev.choices.flatMap((c) => c.skills || c.results.flat()))[0];
			const other = named(W.findIndex((s) => !JSON.stringify(row).includes('"' + s.id + '"')));
			const run = (change) => {
				fs.writeFileSync(file, JSON.stringify({ ...doc, entries: doc.entries.map((e, i) => (i === at ? { ...e, ...change } : e)) }, null, '\t'));
				const r = spawnSync(process.execPath, ['tests/catalog/check-catalog.mjs', '--dir=' + rel], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
				return { code: r.status, ng: r.stdout.split('\n').filter((l) => l.startsWith('[NG]')), out: r.stdout };
			};
			const good = run({ unplaced: [other] });
			assert(good.code === 0 && good.ng.length === 0 && good.out.includes('名前だけのスキルが残る ' + (doc.entries.filter((e, i) => i !== at && e.status === 'done' && e.unplaced).length + 1) + '）'), 'T351(4) done の行に unplaced があっても通り、残っている枚数が出る', good.ng);
			// 育成ウマ娘のイベント
			fs.writeFileSync(file, JSON.stringify(doc, null, '\t'));
			const tFile = path.join(dir, 'training-event-skills.json'), tDoc = json('data/training-event-skills.json');
			const tAt = tDoc.entries.findIndex((e) => e.events.some((ev) => ev.choices.some((c) => (c.skills || []).length))), tRow = tDoc.entries[tAt];
			const tIn = tRow.events.flatMap((ev) => ev.choices.flatMap((c) => c.skills || []))[0], tOther = named(W.findIndex((s) => !JSON.stringify(tRow).includes('"' + s.id + '"')));
			const runT = (change) => {
				fs.writeFileSync(tFile, JSON.stringify({ ...tDoc, entries: tDoc.entries.map((e, i) => (i === tAt ? { ...e, ...change } : e)) }, null, '\t'));
				const r = spawnSync(process.execPath, ['tests/catalog/check-catalog.mjs', '--dir=' + rel], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
				return { code: r.status, ng: r.stdout.split('\n').filter((l) => l.startsWith('[NG]')) };
			};
			const tGood = runT({ unplaced: [tOther] });
			assert(tGood.code === 0 && tGood.ng.length === 0, 'T351(4) 育成ウマ娘の行に unplaced があっても通る', tGood.ng);
			for (const [name, change, re] of [['unplaced が空', { unplaced: [] }, /空でない配列/], ['events にもあるスキル', { unplaced: [{ skillId: tIn.skillId, name: tIn.name }] }, /events にもあるスキル/], ['同じスキルが2回', { unplaced: [tOther, tOther] }, /同じスキルが2回/], ['名前の違い', { unplaced: [{ ...tOther, name: tOther.name + 'x' }] }, /name が引いた先/], ['none の行', { status: 'none', unplaced: [tOther] }, /done の行だけ/]]) {
				const r = runT(change);
				assert(r.code !== 0 && r.ng.length === 1 && re.test(r.ng[0]), 'T351(4) 育成ウマ娘の行で止める: ' + name, r.ng.map((l) => l.slice(0, 160)));
			}
			fs.writeFileSync(tFile, JSON.stringify(tDoc, null, '\t'));
			for (const [name, change, re] of [['unplaced が空', { unplaced: [] }, /unplaced: 空/], ['chain にもあるスキル', { unplaced: [{ skillId: inChain.skillId, name: inChain.name }] }, /chain にもあるスキル/], ['none の行の unplaced', { status: 'none', chain: undefined, unplaced: [other] }, /none なのに/],
				['hintLevel を書いた unplaced', { unplaced: [{ ...other, hintLevel: 1 }] }, /知らないキー.*hintLevel/], ['chain の無い done', { chain: undefined, unplaced: [other] }, /done なのに chain が無い/]]) {
				const r = run(change);
				assert(r.code !== 0 && r.ng.length === 1 && re.test(r.ng[0]), 'T351(4) 止める: ' + name, r.ng.map((l) => l.slice(0, 160)));
			}
		} finally { fs.rmSync(dir, { recursive: true, force: true }); }
	});

	for (const [w, h] of [[390, 844], [1280, 900]]) await block('T351(5) 育成ウマ娘のイベントの名前だけのスキル（' + w + 'px）: △で出て Pt に入らない', async () => {
		const T = 'T351(5) ' + w + 'px ', P = '#deck-roster-panel ';
		const src = json('data/training-event-skills.json'), umaOf = new Map(json('data/training-umamusume.json').entries.map((u) => [u.id, JSON.stringify(u)]));
		const free = (e, s) => !(umaOf.get(e.umaId) + JSON.stringify(e)).includes('"' + s.id + '"');
		const row = src.entries.find((e) => e.events.length && W.filter((s) => free(e, s)).length >= 2), two = W.filter((s) => free(row, s)).slice(0, 2);
		const run = async (withNamed) => {
			const { ctx, page, errors } = await openPage(browser, base, 'special.html', { width: w, height: h });
			await page.route('**/data/training-event-skills.json*', send({ ...src, entries: src.entries.map((e) => (e === row && withNamed ? { ...e, unplaced: two.map((s) => ({ skillId: s.id, name: s.name })) } : e)) }));
			await page.evaluate((umaId) => localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify({ umaId, cardIds: [null, null, null, null, null, null] })), row.umaId);
			await reloadReady(page);
			for (let i = 0; i < 2; i++) if (await page.isVisible('#ui-notice')) await page.click('[data-act="notice-ok"]');
			await page.evaluate(() => selectStepTab(0));
			await page.waitForSelector(P + '[data-usd-el="pt-total"]', { timeout: 10000 });
			const v = await page.evaluate((P) => ({ total: document.querySelector(P + '[data-usd-el="pt-total"]').textContent, count: document.querySelector(P + '[data-usd-el="pt-count"]').textContent, over: document.documentElement.scrollWidth - window.innerWidth,
				rows: [...document.querySelectorAll(P + '.usd-roster-grow[data-skill-id]')].map((r) => r.dataset.skillId + (r.querySelector('.usd-roster-got') ? '●' : r.querySelector('.usd-roster-maybe') ? '△' : '') + (r.querySelector('input:checked') ? '取得' : '')) }), P);
			await clickEvents(page, P, '0');
			await page.waitForSelector('[data-usd-el="info-pop"]:not([hidden]) [data-usd-el="ev-skill"]', { state: 'attached' });   // 狭い幅では「スキル」のタブの中
			v.pop = await page.evaluate(() => ({ events: document.querySelectorAll('[data-usd-el="info-pop"]:not([hidden]) [data-usd-el="event"]').length, skills: [...document.querySelectorAll('[data-usd-el="info-pop"]:not([hidden]) [data-usd-el="ev-skill"]')].map((e) => e.dataset.skillId + (e.dataset.usdMaybe === '1' ? '△' : '●')) }));
			assert(jsErrors(errors).length === 0 && v.over <= 0, T + '横スクロールなし・コンソールのエラー0件', { over: v.over, errors: errors.slice(0, 3) });
			await ctx.close(); return v;
		};
		const [a, o] = await Promise.all([run(true), run(false)]), mine = two.map((s) => s.id + '△');
		assert(mine.every((m) => a.rows.includes(m) && a.pop.skills.includes(m)), T + '名前だけの2種が、表と小窓に△で出る（取得のチェックなし）', { want: mine, rows: a.rows.length });
		assert(a.total === o.total && a.count === o.count && a.pop.events === o.pop.events, T + 'Pt の合計・種数・選べるイベントは、名前だけの分が無いときと同じ（' + a.total + '）', { a: [a.total, a.count], o: [o.total, o.count] });
		assert(JSON.stringify(a.rows.filter((r) => !mine.includes(r))) === JSON.stringify(o.rows) && JSON.stringify(a.pop.skills.filter((r) => !mine.includes(r))) === JSON.stringify(o.pop.skills), T + 'ほかのスキルの行と印は変わらない', null);
	});
}
