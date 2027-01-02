// T595: 因子周回のオススメサポの「種類指定」（絵を押すたびに1枚増える）・「何種類以上」・友人 0／1。
// 今の画面（PC・スマホ）と新しい画面（β）の両方で、実データの1つの条件で確かめる。見出しはすべて「T595」で始まる。

import { reloadReady } from './lib/page-ready.mjs';
export async function register595(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
	const CARDS = readJson('data/support-cards.json');
	const FRIEND = CARDS.latestScenarioFriend;
	const typeOf = new Map(CARDS.entries.map((c) => [c.id, c.typeOrder]));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const ROSTER = { umaId: 'uma-0015', cardIds: [], skillFilter: { style: 'senko' } };

	const openSp = async (w, prep) => {
		const sp = await openPage(browser, base, 'special.html', { width: w, height: 900 }, EMPTY);
		await sp.page.evaluate(({ roster, ui }) => {
			localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify(roster));
			localStorage.setItem('umaSkillDeck:stepTab', '1');
			if (ui) localStorage.setItem('uma-tools-ui', ui);
		}, { roster: ROSTER, ui: prep });
		await reloadReady(sp.page);
		for (let i = 0; i < 3; i++) if (await sp.page.isVisible('#ui-notice')) await sp.page.click('[data-act="notice-ok"]');
		await sp.page.waitForTimeout(600);
		return sp;
	};
	const state = (page) => page.evaluate(() => { const s = UmaSkillDeckCore.outside.typeState(); return { v: s.types.map((x) => x.value).join(), kinds: s.kinds, max: s.maxKinds, off: s.types.filter((x) => !x.plus && !x.value).map((x) => x.name).join() }; });
	const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('umaSkillDeck:draftRoster:special') || '{}').outsideOptions || null);

	for (const [label, w, ui] of [['今の画面 1280px', 1280, null], ['今の画面 390px', 390, null], ['新しい画面 1440px', 1440, 'new']]) {
		await block('T595 種類指定（' + label + '）: 初めは友人1・5種類以上・6枚／押すたびに1枚増えて上限の次は0／押せない絵／「何種類以上」／友人0で組に友人が入らない／6枚を超えると出さない／保存は触った項目だけ', async () => {
			const sp = await openSp(w, ui);
			const page = sp.page, pc = !!ui;
			const ty = (k) => page.locator(pc ? '[data-a="o-ty"][data-v="' + k + '"]' : '[data-usd-el="outside-type"][data-key="' + k + '"]');
			const sel = page.locator(pc ? 'select[data-c="o-kinds"]' : 'select[data-usd-el="outside-kinds"]');
			const cards = async () => [...new Set(await page.locator(pc ? '#us-pan .ocs [data-a="o-exc"], #us-pan .ocs [data-a="o-unpin"]' : '[data-usd-el="outside-cards"] [data-card-id]').evaluateAll((L) => L.map((e) => e.dataset.v || e.dataset.cardId)))];
			const text = () => page.locator(pc ? '#us-pan' : '[data-usd-el="outside-body"]').innerText();
			// 数はすぐ変わり、計算は押し終わってから走る
			const settle = async () => { await page.waitForTimeout(500); for (let i = 0, calm = 0; i < 600 && calm < 5; i++) { calm = (await text()).includes('計算中') ? 0 : calm + 1; await page.waitForTimeout(100); } };
			const press = async (k, n = 1) => { for (let i = 0; i < n; i++) await ty(k).click(); await settle(); };
			const count = (ids, t) => ids.filter((id) => typeOf.get(id) === t).length;
			if (pc) { await page.waitForSelector('[data-a="recs"]', { timeout: 30000 }); for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); } }
			// 新しい画面の入口は「オススメサポ」1つ。欄の上の切り替えで因子周回にする
			const openPc = async () => { await page.locator('[data-a="recs"]').first().click(); await page.locator('[data-a="rsw"][data-v="out"]').first().click(); };
			if (pc) await openPc(); else await page.locator('[data-usd-act="outside-open"]').first().click();
			await settle();
			const s0 = await state(page), c0 = await cards();
			assert(s0.v === '0,0,0,0,0,1' && s0.kinds === 5 && c0.length === 6 && c0.includes(FRIEND) && count(c0, 6) === 1, 'T595 ' + label + ': 初めは友人1（最新シナリオの友人）・5種類以上・6枚', { s0, c0 });
			assert((await saved(page)) === null, 'T595 ' + label + ': 開いただけでは保存しない', await saved(page));
			await press('1', 3); await press('4');
			const s1 = await state(page), c1 = await cards();
			assert(s1.v === '3,0,0,1,0,1' && s1.kinds === 4 && s1.max === 4 && count(c1, 1) >= 3 && count(c1, 4) >= 1 && c1.length === 6, 'T595 ' + label + ': スピード3・根性1で「4種類以上」に下がり、組はその枚数以上', { s1, types: c1.map((i) => typeOf.get(i)) });
			await press('1');
			const s2 = await state(page);
			assert(s2.v === '4,0,0,1,0,1' && s2.off === 'スタミナ,パワー,賢さ', 'T595 ' + label + ': 6枚ぶん指定すると、0枚の種類は押せない', s2);
			await press('1');
			const s3 = await state(page);
			assert(s3.v === '0,0,0,1,0,1' && s3.kinds === 5, 'T595 ' + label + ': 上限の次は0に戻り、「何種類以上」は選んであった値に戻る', s3);
			await press('friend');
			const c4 = await cards(), d4 = await saved(page);
			assert((await state(page)).v === '0,0,0,1,0,0' && count(c4, 6) === 0 && c4.length === 6 && d4.friend === 0, 'T595 ' + label + ': 友人0で組に友人が入らない（保存は friend: 0）', { types: c4.map((i) => typeOf.get(i)), d4 });
			await press('friend');
			await sel.selectOption('3'); await settle();
			const d5 = await saved(page);
			assert((await state(page)).kinds === 3 && d5.kinds === 3 && Object.keys(d5).every((k) => ['typeMin', 'friend', 'friendFree', 'kinds'].includes(k)), 'T595 ' + label + ': 「何種類以上」を選ぶと保存して計算し直す。保存するのは触った項目だけ', d5);
			const power = CARDS.entries.filter((c) => c.typeOrder === 3).slice(0, 3).map((c) => c.id);
			await page.evaluate((pinned) => UmaSkillDeckCore.outside.setOptions({ typeMin: { 1: 3, 2: 2 }, pinned }), power);
			await page.locator(pc ? '[data-a="recs"]' : '[data-usd-act="outside-close"]').first().click();
			if (!pc) await page.locator('[data-usd-act="outside-open"]').first().click(); else await openPc();
			await settle();
			assert((await text()).includes('指定が6枚を超えています'), 'T595 ' + label + ': 指定が6枚を超えると組を出さず「指定が6枚を超えています」', { cards: await cards() });
			assert(sp.errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, 'T595 ' + label + ': コンソールのエラー0', sp.errors.slice(0, 3));
			await sp.ctx.close();
		});
	}
}
