// T270（2026-12-20）: 脚質が逃げのときに、中団・後方が条件のスキルを外す。run-smoke.mjs の末尾から register270() で呼ばれる
// （塊の見出しはすべて「中団後方」で始まる。`npm run test:visual -- --only=中団後方` で回せる）。
//
// 決め（おいもさん）: 「条件で検索」は一覧の上に「中団・後方除外」のチェックを置く（「除外」は各チェックの末尾に付け、外に見出しを置かない）（逃げのときだけ・既定は除外・保存しない）。
//   オススメサポは「除外」の小窓に「中団・後方」を足す（逃げのときだけ・既定は除外・戻したことだけ保存）。
//   脚質オススメは逃げのとき出さない（切り替えなし）。①の表と Pt の数え方は変えない。
// スキル名は検査の側に書かない（恒久ルール1）。どのスキルかは data/position-condition-skills.json から読む。

import { reloadReady } from './lib/page-ready.mjs';
export async function register270(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const POS = new Set(readJson('data/position-condition-skills.json').entries.map((e) => String(e.skillId)));
	const posIn = (ids) => ids.filter((id) => POS.has(id));
	const SEL = { distance: 'medium', style: 'nige', surface: 'dirt' };

	const openSp = async (w = 390, prep = null) => {
		const sp = await openPage(browser, base, 'special.html', { width: w, height: 800 }, EMPTY);
		if (prep) await prep(sp.page);
		await sp.page.evaluate(() => { localStorage.setItem('umaSkillDeck:stepTab', '1'); });
		await reloadReady(sp.page);
		for (let i = 0; i < 2; i++) if (await sp.page.isVisible('#ui-notice')) await sp.page.click('[data-act="notice-ok"]');
		await sp.page.waitForTimeout(400);
		await sp.page.evaluate(() => UmaSkillDeckCore.loadSkillPtData(false));
		return sp;
	};
	const open = async (page) => { await page.evaluate(() => UmaSkillDeckCore.openSkillPicker([], () => {})); await page.waitForTimeout(500); };
	const filterBy = async (page, axis, value) => { await page.evaluate(({ axis, value }) => { const c = document.querySelector('[data-usd-el="filter-check"][data-axis="' + axis + '"][data-value="' + value + '"]'); if (c && !c.checked) c.click(); }, { axis, value }); await page.waitForTimeout(300); };
	const unfilter = async (page, axis, value) => { await page.evaluate(({ axis, value }) => { const c = document.querySelector('[data-usd-el="filter-check"][data-axis="' + axis + '"][data-value="' + value + '"]'); if (c && c.checked) c.click(); }, { axis, value }); await page.waitForTimeout(300); };
	const read = (page) => page.evaluate(() => {
		const $ = (s) => document.querySelector(s);
		const row = $('.usd-selrow');
		const parts = Array.from(row.children).concat([row.parentElement.lastElementChild]).filter((e) => !e.hidden);
		const mid = parts.map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.y + b.height / 2); });
		return {
			count: $('[data-usd-el="result-count"]').textContent,
			ids: Array.from(document.querySelectorAll('[data-usd-el="results"] label.usd-row:not(.usd-row--excluded) input')).map((x) => x.value),
			shown: !$('[data-usd-el="pos-toggle"]').hidden,
			on: $('[data-usd-act="picker-position"]').checked,
			text: row.parentElement.innerText.replace(/\s+/g, ' ').trim(),
			spread: Math.max(...mid) - Math.min(...mid),
			overflow: row.parentElement.scrollWidth - row.parentElement.clientWidth,
			foot: ($('[data-usd-el="picker-checked-count"]') || {}).textContent,
			overflowX: document.documentElement.scrollWidth > window.innerWidth + 1
		};
	});

	await block('中団後方(1) 条件で検索: 逃げだけのときに「中団・後方」の除外が出て既定は除外／外すと戻る／全て選択は見えている行だけ／開き直すと除外に戻る／ほかの脚質では出ない', async () => {
		const sp = await openSp();
		await open(sp.page);
		await filterBy(sp.page, 'style', 'nige');
		const a = await read(sp.page);
		assert(a.shown && a.on && /ちょっと以下除外 中団・後方除外/.test(a.text) && !a.text.includes('除外：'), '中団後方(1) 逃げで「中団・後方除外」のチェックが出て、既定は除外。文は「ちょっと以下除外」「中団・後方除外」', { shown: a.shown, on: a.on, text: a.text });
		assert(posIn(a.ids).length === 0 && a.count === a.ids.length + '件', '中団後方(1) 中団・後方のスキルは一覧に出ず、件数は行の数（' + a.count + '）', { pos: posIn(a.ids), count: a.count });
		await sp.page.click('[data-usd-act="picker-position"]');
		await sp.page.waitForTimeout(300);
		const b = await read(sp.page);
		assert(posIn(b.ids).length > 0 && b.ids.length === a.ids.length + posIn(b.ids).length && b.count === b.ids.length + '件', '中団後方(1) 外すと、その分（' + posIn(b.ids).length + '件）だけ戻る', { a: a.ids.length, b: b.ids.length });
		await sp.page.click('[data-usd-act="picker-select-all"]');
		await sp.page.waitForTimeout(200);
		await sp.page.click('[data-usd-act="picker-position"]');
		await sp.page.waitForTimeout(300);
		const c = await read(sp.page);
		assert(c.ids.length === a.ids.length && c.foot === a.ids.length + '種選択', '中団後方(1) 全て選択したあとで除外に戻すと、外れた行の選択も外れる', { ids: c.ids.length, foot: c.foot });
		await sp.page.click('[data-usd-act="picker-position"]');
		await sp.page.click('[data-usd-act="picker-close"]');
		await sp.page.waitForTimeout(300);
		await open(sp.page);
		const d = await read(sp.page);
		assert(d.on === true, '中団後方(1) 閉じて開き直すと除外に戻る（保存しない）', d.on);
		await unfilter(sp.page, 'style', 'nige');
		await filterBy(sp.page, 'style', 'sashi');
		const e = await read(sp.page);
		assert(!e.shown && posIn(e.ids).length > 0, '中団後方(1) 差しではチェックを出さず、中団・後方のスキルも出る', { shown: e.shown, pos: posIn(e.ids).length });
		await filterBy(sp.page, 'style', 'nige');
		const f = await read(sp.page);
		assert(!f.shown && posIn(f.ids).length > 0, '中団後方(1) 脚質を2つ選んでいるとき（逃げ＋差し）は、除外しない', { shown: f.shown, pos: posIn(f.ids).length });
		await sp.ctx.close();
	});

	await block('中団後方(2) 条件で検索の一覧の上の行: 360・390px で1行に収まり、横にはみ出さない', async () => {
		for (const w of [360, 390]) {
			const sp = await openSp(w);
			await open(sp.page);
			await filterBy(sp.page, 'style', 'nige');
			const a = await read(sp.page);
			assert(a.shown && a.spread <= 4 && a.overflow <= 0 && a.overflowX === false, '中団後方(2) ' + w + 'px で「' + a.text + '」が1行', { spread: a.spread, overflow: a.overflow, overflowX: a.overflowX });
			await sp.ctx.close();
		}
	});

	await block('中団後方(3) 一覧のデータを読めないときは、チェックを出さず、何も外さない', async () => {
		// 前の読み込みで端末に残った写しがあると使われるので、消してから読めなくする
		const sp = await openSp(390, async (page) => { await page.evaluate(() => localStorage.clear()); await page.route('**/data/position-condition-skills.json*', (r) => r.fulfill({ status: 500, body: 'x' })); });
		await open(sp.page);
		await filterBy(sp.page, 'style', 'nige');
		const a = await read(sp.page);
		assert(!a.shown && posIn(a.ids).length > 0, '中団後方(3) 読めないときは今までどおりの一覧', { shown: a.shown, pos: posIn(a.ids).length });
		await sp.ctx.close();
	});

	await block('中団後方(4) オススメサポの母集団: 逃げは既定で外す／positionIncluded で戻る／差しは外さない／「条件で検索」のチェックは影響しない', async () => {
		const sp = await openSp();
		await sp.page.evaluate(() => UmaSkillDeckCore.loadSkillEffectLevels());
		const pop = (sel, inc) => sp.page.evaluate(({ sel, inc }) => UmaSkillDeckCore.outside.populationOf({ skillFilter: sel, outsideOptions: inc ? { exclude: {}, positionIncluded: true } : { exclude: {} } }).ids, { sel, inc });
		const def = await pop(SEL, false);
		const inc = await pop(SEL, true);
		assert(posIn(def).length === 0 && posIn(inc).length > 0 && inc.length === def.length + posIn(inc).length, '中団後方(4) 逃げは既定で外し、戻すとその分だけ増える', { def: def.length, inc: inc.length, pos: posIn(inc).length });
		const sashi = await pop(Object.assign({}, SEL, { style: 'sashi' }), false);
		assert(posIn(sashi).length > 0, '中団後方(4) 差しは外さない', posIn(sashi).length);
		await open(sp.page);
		await filterBy(sp.page, 'style', 'nige');
		await sp.page.click('[data-usd-act="picker-position"]');
		const after = await pop(SEL, false);
		assert(JSON.stringify(after) === JSON.stringify(def), '中団後方(4) 条件で検索のチェックを外しても、オススメサポの母集団は変わらない', { after: after.length, def: def.length });
		await sp.ctx.close();
	});

	// 因子周回のタブで①の絞り込みを逃げ（中距離・ダート）にする
	const factorNige = async (page) => {
		await page.getByRole('tab', { name: /因子周回/ }).click();
		await page.waitForTimeout(400);
		for (const axis of ['distance', 'style', 'surface']) { await page.selectOption('select[data-usd-act="factor-filter"][data-axis="' + axis + '"]', SEL[axis]); await page.waitForTimeout(300); }
	};

	await block('中団後方(5) オススメサポの「除外」の小窓: 逃げのときだけ「中団・後方」が出て押してある／押すと戻る', async () => {
		const sp = await openSp();
		await factorNige(sp.page);
		await sp.page.click('[data-usd-act="outside-open"]');
		await sp.page.waitForTimeout(2000);
		const head = () => sp.page.evaluate(() => Array.from(document.querySelectorAll('.usd-out-optbtn')).map((x) => x.textContent).find((t) => t.startsWith('除外')) || '');
		const chip = () => sp.page.evaluate(() => { const b = document.querySelector('[data-usd-el="outside-exclude-chip"][data-value="position"]'); return b ? { text: b.textContent, on: b.getAttribute('aria-pressed') } : null; });
		const h1 = await head();
		await sp.page.locator('.usd-out-optbtn', { hasText: '除外' }).first().click();
		await sp.page.waitForSelector('[data-usd-el="outside-exclude-chip"]');
		const c1 = await chip();
		assert(c1 && c1.text === '中団・後方' && c1.on === 'true' && h1.includes('中団・後方'), '中団後方(5) 逃げで「中団・後方」が押してあり、上のボタンの文にも入る', { c1, h1 });
		await sp.page.click('[data-usd-el="outside-exclude-chip"][data-value="position"]');
		await sp.page.waitForTimeout(1500);
		const c2 = await chip();
		const h2 = await head();
		assert(c2 && c2.on === 'false' && !h2.includes('中団・後方'), '中団後方(5) 押すと戻り（押していない形）、上のボタンの文から消える', { c2, h2 });
		await sp.ctx.close();
		const s360 = await openSp(360);
		await factorNige(s360.page);
		await s360.page.click('[data-usd-act="outside-open"]');
		await s360.page.waitForTimeout(2000);
		await s360.page.locator('.usd-out-optbtn', { hasText: '除外' }).first().click();
		await s360.page.waitForSelector('[data-usd-el="outside-exclude-chip"]');
		const tops = await s360.page.evaluate(() => Array.from(document.querySelectorAll('[data-usd-el="outside-exclude-chip"]')).map((b) => Math.round(b.getBoundingClientRect().top)));
		assert(tops.length === 5 && new Set(tops).size === 1, '中団後方(5) 360px でも5つのボタンが1行', tops);
		await s360.ctx.close();
	});

	await block('中団後方(6) 脚質オススメ: 逃げのときは中団・後方のスキルを出さない／差しでは出る', async () => {
		const sp = await openSp();
		await factorNige(sp.page);
		await sp.page.click('[data-usd-act="style-open"]');
		await sp.page.waitForTimeout(2000);
		const ids = () => sp.page.evaluate(() => Array.from(document.querySelectorAll('[data-usd-el="style-row"]')).map((r) => r.getAttribute('data-skill-id')));
		const a = await ids();
		assert(a.length > 0 && posIn(a).length === 0, '中団後方(6) 逃げの一覧に中団・後方のスキルが無い', { n: a.length, pos: posIn(a) });
		await sp.page.click('[data-usd-el="style-btn"][data-style="sashi"]');
		await sp.page.waitForTimeout(800);
		const b = await ids();
		assert(posIn(b).length > 0, '中団後方(6) 差しに替えると中団・後方のスキルが出る（逃げで外しているのが効いていることの確かめ）', posIn(b).length);
		await sp.ctx.close();
	});
}
