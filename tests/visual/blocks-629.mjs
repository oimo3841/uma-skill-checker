// T629: 友人が1枚以上なら、どの操作のあともオススメサポの組に最新シナリオの友人が入る（UmaStar の本育成と因子周回・Deck の本育成と因子周回）。
// 例外は利用者の操作だけ: 友人を0枚にする・指定を外す・除外する（持っていない）・別の友人を指定する。見出しはすべて「T629」で始まる。

import { reloadReady } from './lib/page-ready.mjs';
export async function register629(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
	const CARDS = readJson('data/support-cards.json');
	const FRIEND = CARDS.latestScenarioFriend;
	const OTHER = CARDS.entries.find((c) => c.typeOrder === 6 && c.rarity === 'SSR' && c.isGroup === false && c.id !== FRIEND && c.dataStatus.hint !== undefined && c.charaName !== CARDS.entries.find((x) => x.id === FRIEND).charaName);
	const typeOf = new Map(CARDS.entries.map((c) => [c.id, c.typeOrder]));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };

	await block('T629(1) UmaStar の本育成: 初めの全部の組に最新シナリオの友人・条件を変えても入る・外す／0枚／持っていないが効き、戻すと入る', async () => {
		const sp = await openPage(browser, base, 'special.html', { width: 390, height: 900 }, EMPTY);
		const page = sp.page;
		await page.evaluate(() => { localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify({ umaId: 'uma-0015', cardIds: [] })); localStorage.setItem('umaSkillDeck:stepTab', '0'); });
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice')) await page.click('[data-act="notice-ok"]');
		await page.click('[data-usd-act="recommend"]');
		const settle = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => { const s = document.querySelector('.mr-sheet'); return s && !s.textContent.includes('計算中'); }, null, { timeout: 90000 }); };
		const press = async (sel) => { await page.click('.mr-sheet ' + sel); await settle(); };
		/** 全部のページの組（カードの id の配列） */
		const sets = async () => {
			const out = [];
			for (;;) {
				out.push(...await page.evaluate(() => {
					const common = [...document.querySelectorAll('.mr-sheet tr.common [data-mr="card"]')].map((b) => b.dataset.v);
					return [...document.querySelectorAll('.mr-sheet tr.diff td')].map((td) => common.concat([...td.querySelectorAll('[data-mr="card"]')].map((b) => b.dataset.v)));
				}));
				const next = page.locator('.mr-sheet [data-mr="page"][aria-pressed="true"] + [data-mr="page"]');
				if (!await next.count()) break;
				await next.click();
			}
			if (await page.locator('.mr-sheet [data-mr="page"]').count()) await page.click('.mr-sheet [data-mr="page"][data-v="0"]');
			return out;
		};
		const friends = (s) => s.filter((id) => typeOf.get(id) === 6);
		const all = async (name) => { const L = await sets(); assert(L.length > 0 && L.every((s) => friends(s).join() === FRIEND), 'T629(1) ' + name + ': ' + L.length + '組すべてに最新シナリオの友人', L.map(friends)); return L; };
		const none = async (name, ok) => { const L = await sets(); assert(L.length > 0 && L.every(ok), 'T629(1) ' + name, L.map(friends)); };
		await settle();
		// 表の上の文・選んでいる所の字の色・横のはみ出し（明るい画面と暗い画面）
		for (const theme of ['light', 'dark']) {
			await page.emulateMedia({ colorScheme: theme });
			await page.waitForTimeout(200);
			const v = await page.evaluate(() => {
				const r = document.querySelector('.mr-sheet .r3.mr'), of = (s, k) => getComputedStyle(r.querySelector(s))[k], right = r.getBoundingClientRect().right;
				return { lead: r.querySelector('.r3-lead').textContent, pt: [of('tr.top td.on .mr-pt', 'color'), of('tr.top td.on', 'backgroundColor')], ex: [of('.r3-st[aria-pressed="true"]', 'color'), of('.r3-st[aria-pressed="true"]', 'backgroundColor')],
					over: [...r.querySelectorAll('button, select')].filter((b) => b.getBoundingClientRect().right > right + 1).length };
			});
			assert(!v.lead.includes('<'), 'T629(1) ' + theme + ': 表の上の文に記号が出ない', v.lead);
			assert(v.pt[0] !== v.pt[1] && v.ex[0] !== v.ex[1], 'T629(1) ' + theme + ': 選んでいる列の Pt と「除外」の字の色が、地の色と違う', v);
			assert(v.over === 0, 'T629(1) ' + theme + ': 幅390で条件のボタンが欄の外に出ない', v.over);
		}
		const first = await all('初め');
		assert(first.length > 3, 'T629(1) 「4–6位」の先の組もある', first.length);
		await press('[data-mr="ex"][data-v="stamina"]'); await all('除外を押したあと');
		await press('[data-mr="type"][data-v="1"]'); await all('種類の枚数を足したあと');
		const drop = (await sets())[0].find((id) => id !== FRIEND);
		await press('[data-mr="card"][data-v="' + drop + '"]'); await press('[data-mr="no"][data-v="' + drop + '"]'); await all('別のカードを持っていないにしたあと');
		// 指定を外す → 足し直さない。友人を 0 → 1 で戻る
		await page.click('.mr-sheet [data-mr="card"][data-v="' + FRIEND + '"]'); await press('[data-mr="must"][data-v="' + FRIEND + '"]');
		assert(await page.locator('.mr-sheet [data-mr="type"][data-v="6"] b').innerText() === '1', 'T629(1) 指定を外しても友人の枚数は1', null);
		await press('[data-mr="type"][data-v="6"]'); await none('友人0枚: どの組にも友人が入らない', (s) => friends(s).length === 0);
		await press('[data-mr="type"][data-v="6"]'); await all('友人を1枚に戻したあと');
		await page.click('.mr-sheet [data-mr="card"][data-v="' + FRIEND + '"]'); await press('[data-mr="no"][data-v="' + FRIEND + '"]');
		await none('持っていない: 最新シナリオの友人は入らない', (s) => !s.includes(FRIEND));
		await press('[data-mr="unex"][data-v="' + FRIEND + '"]'); await all('持っていないを戻したあと');
		// ほかの5枚を必ず入れるにしても、残りの1枚は最新シナリオの友人
		for (let i = 0; i < 5; i++) {
			const L = await sets(), id = L[0].find((x) => x !== FRIEND && typeOf.get(x) !== 6 && !L.pinned);
			const pinned = await page.evaluate(() => [...document.querySelectorAll('.mr-sheet [data-mr="unmust"]')].map((b) => b.dataset.v));
			const next = L[0].find((x) => x !== FRIEND && !pinned.includes(x)) || id;
			await page.click('.mr-sheet [data-mr="card"][data-v="' + next + '"]'); await press('[data-mr="must"][data-v="' + next + '"]');
		}
		await all('ほかの5枚を指定したあと');
		assert(sp.errors.length === 0, 'T629(1) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});

	await block('T629(2) UmaStar の因子周回と Deck: 5枚を指定しても6枚目は最新シナリオの友人。指定を外す・除外は効く', async () => {
		const sp = await openPage(browser, base, 'special.html', { width: 1280, height: 900 }, EMPTY);
		const star = await sp.page.evaluate(async ([friend, other]) => {
			await UmaSkillDeckCore.loadTrainingSources();
			const O = UmaSkillDeckCore.outside, ids = UmaSkillDeckCore.getTrainingSources().supportCard.entries.filter((c) => c.rarity === 'SSR' && c.typeOrder !== 6);
			const chara = new Set(), five = ids.filter((c) => !chara.has(c.charaName) && chara.add(c.charaName)).slice(0, 5).map((c) => c.id);
			const got = (options) => { const r = UmaSkillDeckCore.outside.optionsOf({ outsideOptions: options }); return { pinned: r.pinned, count: r.count }; };
			return { five: got({ pinned: five }), none: got({ pinned: five, friend: 0 }), free: got({ pinned: five, friendFree: true }), other: got({ pinned: five.slice(0, 4).concat(other) }), O: !!O };
		}, [FRIEND, OTHER.id]);
		assert(star.five.pinned.includes(FRIEND) && star.five.count === 0, 'T629(2) UmaStar の因子周回: 5枚を指定したら、6枚目は最新シナリオの友人', star.five);
		assert(!star.none.pinned.includes(FRIEND) && !star.free.pinned.includes(FRIEND) && !star.other.pinned.includes(FRIEND), 'T629(2) 友人0枚・指定を外した・別の友人を指定したときは足さない', star);
		// 画面でも: 5枚を指定した保存で②のオススメサポを開くと、6枚が出て、6枚目は最新シナリオの友人
		await sp.page.evaluate(() => {
			const chara = new Set(), five = UmaSkillDeckCore.getTrainingSources().supportCard.entries.filter((c) => c.rarity === 'SSR' && c.typeOrder !== 6 && !chara.has(c.charaName) && chara.add(c.charaName)).slice(0, 5).map((c) => c.id);
			localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify({ umaId: 'uma-0015', cardIds: [], outsideOptions: { pinned: five } }));
			localStorage.setItem('umaSkillDeck:stepTab', '1');
		});
		await reloadReady(sp.page);
		for (let i = 0; i < 3; i++) if (await sp.page.isVisible('#ui-notice')) await sp.page.click('[data-act="notice-ok"]');
		await sp.page.locator('[data-usd-act="outside-open"]').first().click();
		await sp.page.waitForTimeout(800);
		await sp.page.waitForFunction(() => { const e = document.querySelector('[data-usd-el="outside-body"]'); return e && !e.textContent.includes('計算中'); }, null, { timeout: 90000 });
		const shown = await sp.page.locator('[data-usd-el="outside-cards"] [data-card-id]').evaluateAll((L) => [...new Set(L.map((e) => e.dataset.cardId))]);
		assert(shown.length === 6 && shown.includes(FRIEND), 'T629(2) UmaStar の因子周回の画面: 5枚を指定すると6枚が出て、6枚目は最新シナリオの友人', shown);
		await sp.page.addScriptTag({ url: 'js/deck-alpha-support.js' });
		const deck = await sp.page.evaluate(async ([friend, other]) => {
			const S = window.DeckAlphaSupport;
			await S.load();
			const chara = new Set(), five = S.list().filter((c) => c.rarity === 'SSR' && c.typeOrder !== 6 && !chara.has(c.chara) && chara.add(c.chara)).slice(0, 5).map((c) => c.id);
			const eff = (await (await fetch('data/skill-efficiency.json')).json()).entries.filter((e) => e.skillId && e.efficiency >= 4.4);
			const miss = eff.map((e) => e.skillId), EFF = Object.fromEntries(eff.map((e) => [e.skillId, e.efficiency]));
			const out = {};
			for (const mode of ['own', 'fac']) {
				const k = (x) => S.keyOf(mode, x), base = { supMode: mode };
				const held = (extra) => S.heldOf(Object.assign({}, base, extra));
				const run = async (extra) => {
					const s = Object.assign({}, base, extra), t = S.typesOf(s), fixed = S.heldOf(s), excluded = s.supEx || [];
					if (mode === 'own') return (await S.front({ miss, excluded, fixed, pins: [], eff: EFF, chara: '', fr: t.fr, kinds: t.kinds, mins: t.mins })).sets.map((x) => x.ids);
					const r = await S.solve({ miss, all: miss, count: 6 - fixed.length, excluded, fixed, pins: [], ...t });
					return r ? [r.fixed.concat(r.cards).map((c) => c.id)] : [];
				};
				out[mode] = {
					first: await run({}), five: await run({ [k('supFix')]: five }), ex: await run({ supEx: [friend] }), zero: await run({ [k('supFr')]: 0 }),
					freeHeld: held({ [k('supFriendFree')]: true }), otherHeld: held({ [k('supFix')]: [other] }),
				};
			}
			return out;
		}, [FRIEND, OTHER.id]);
		for (const [mode, name] of [['own', '本育成'], ['fac', '因子周回']]) {
			const d = deck[mode];
			assert(d.first.length > 0 && d.first.every((s) => s.includes(FRIEND)), 'T629(2) Deck の' + name + ': 初めの組すべてに最新シナリオの友人', d.first);
			assert(d.five.length > 0 && d.five.every((s) => s.length === 6 && s.includes(FRIEND)), 'T629(2) Deck の' + name + ': 5枚を指定しても6枚目は最新シナリオの友人', d.five);
			assert(d.ex.length > 0 && d.ex.every((s) => !s.includes(FRIEND)) && d.zero.length > 0 && d.zero.every((s) => s.every((id) => typeOf.get(id) !== 6)), 'T629(2) Deck の' + name + ': 除外したら入らず、友人0枚なら友人は入らない', d);
			assert(!d.freeHeld.includes(FRIEND) && !d.otherHeld.includes(FRIEND), 'T629(2) Deck の' + name + ': 指定を外した・別の友人を指定したときは足さない', d);
		}
		assert(sp.errors.length === 0, 'T629(2) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});
}
