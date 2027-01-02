// T632: 本育成のオススメサポは、練習性能の上位15組を出して、値を選んでソートする（Deck と UmaStar）。見出しはすべて「T632」で始まる。

import { reloadReady } from './lib/page-ready.mjs';
export async function register632(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const FRIEND = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/support-cards.json'), 'utf8')).latestScenarioFriend;
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const down = (L) => L.every((v, i) => !i || L[i - 1] >= v);

	await block('T632(1) 上位15組の選び方: 総当たりと同じ組・同じ順（枚数の指定・種類の数・友人・必ず要るもの・使えない名前）', async () => {
		const sp = await openPage(browser, base, 'special.html', { width: 1280, height: 900 }, EMPTY);
		const bad = await sp.page.evaluate(async () => {
			const E = window.UmaSupportEngine, out = [];
			let seed = 632;
			const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
			for (let run = 0; run < 150; run++) {
				const cards = Array.from({ length: 14 }, (_, i) => ({ id: 'c' + String(i).padStart(2, '0'), pts: rnd(9) - 4, type: 1 + rnd(6), charas: ['n' + rnd(11)] }));
				const q = { cards, slots: 1 + rnd(5), need: rnd(2) ? { [1 + rnd(5)]: 1 + rnd(2) } : {}, kinds: 1 + rnd(4), have: rnd(2) ? [1 + rnd(5)] : [], taken: rnd(2) ? ['n' + rnd(11)] : [], friendCap: rnd(2), covers: rnd(3) ? [] : [new Set(cards.filter(() => !rnd(4)).map((c) => c.id))] };
				const all = [];
				const walk = (from, picks) => {
					if (picks.length === q.slots) {
						const names = picks.flatMap((c) => c.charas);
						if (new Set(names).size !== names.length || names.some((n) => q.taken.includes(n))) return;
						if (picks.filter((c) => c.type === 6).length > q.friendCap) return;
						if (Object.entries(q.need).some(([t, n]) => picks.filter((c) => c.type === +t).length < n)) return;
						if (new Set(q.have.concat(picks.map((c) => c.type))).size < q.kinds) return;
						if (q.covers.some((s) => !picks.some((c) => s.has(c.id)))) return;
						all.push({ sum: picks.reduce((n, c) => n + c.pts, 0), key: picks.map((c) => c.id).sort().join() });
						return;
					}
					for (let j = from; j < cards.length; j++) walk(j + 1, picks.concat(cards[j]));
				};
				walk(0, []);
				const want = all.sort((a, b) => b.sum - a.sum || (a.key < b.key ? -1 : 1)).slice(0, 15).map((x) => x.key);
				const got = (await E.outsideTopSets(q)).map((x) => x.cards.map((c) => c.id).sort().join());
				if (JSON.stringify(want) !== JSON.stringify(got)) out.push({ run, want, got });
			}
			return out;
		});
		assert(bad.length === 0, 'T632(1) 150通りとも、総当たりの上位15組と同じ', bad.slice(0, 3));
		await sp.ctx.close();
	});

	for (const w of [390, 360]) await block('T632(2) Deck の本育成（' + w + 'px）: 上位15組を5ページで送り、行の名前でソートし、除外すると15組を選び直す', async () => {
		const T = 'T632(2) ' + w + ' ';
		const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true });
		const page = await ctx.newPage(); const errors = [];
		page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.goto(base + '/deck-alpha.html?mode=exam'); await page.waitForFunction(() => window.__deckAlpha);
		const box = '#r3box';
		const settle = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => { const r = document.querySelector('#r3box .r3'); return r && !r.classList.contains('busy') && !/計算中/.test(r.textContent) && (r.querySelector('.r3-t') || r.querySelector('.r3-none')); }, null, { timeout: 90000 }); };
		await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.waitForSelector('#sheet [data-mode]');
		await page.click('#sheet [data-mode="own"]'); await settle();
		const press = async (sel) => { await page.click(box + ' ' + sel); await settle(); };
		const page1 = () => page.evaluate(() => {
			const q = (s) => [...document.querySelectorAll('#r3box ' + s)];
			const cols = q('.r3-t tr.top .r3-col').map((_, i) => q('.r3-t tr.c').map((tr) => (tr.classList.contains('both') ? tr : tr.cells[i + 1])).map((td) => td.querySelector('.r3-c[data-v]')).filter(Boolean).map((b) => b.dataset.v));
			const row = (k) => q('.r3-t tr').find((tr) => tr.querySelector('.r3-by[data-v="' + k + '"]'));
			const num = (k) => [...row(k).querySelectorAll('.r3-col b')].map((b) => Number(b.textContent.replace(/[^\d.]/g, '')));
			return { cols, n: num('n'), eff: num('eff'), score: num('score'), rank: q('.r3-rk').map((x) => x.textContent), on: q('.r3-by[aria-pressed="true"]').map((b) => b.dataset.v), lead: document.querySelector('#r3box .r3-lead').textContent,
				over: document.documentElement.scrollWidth - document.documentElement.clientWidth, tall: q('.r3-by').map((b) => b.getBoundingClientRect().height) };
		});
		/** 5ページぶん */
		const all = async () => {
			const out = { cols: [], n: [], eff: [], score: [], rank: [] };
			for (let i = 0; i < 5; i++) {
				if (i) await press('[data-r3="page"][data-v="1"]');
				const p = await page1(); for (const k of Object.keys(out)) out[k].push(...p[k]);
			}
			for (let i = 0; i < 4; i++) await press('[data-r3="page"][data-v="-1"]');
			return out;
		};
		const first = await page1();
		const look = await page.evaluate(() => [...document.querySelectorAll('#r3box .r3-by')].map((b) => { const c = getComputedStyle(b); return { on: b.getAttribute('aria-pressed'), fg: c.color, bg: c.backgroundColor, cut: b.scrollWidth > b.clientWidth }; }));
		assert(look.some((b) => b.on === 'true') && look.every((b) => !b.cut && (b.on !== 'true' || b.fg !== b.bg)), T + '行の名前は欠けず、選んだ名前の字が地と違う色', look);
		assert(first.lead === '練習性能の上位15組' && first.on.join() === 'n' && first.over <= 0 && first.tall.every((h) => h >= 32), T + 'はじめ: 短い文・スキル数でソート・横スクロールなし・行名は32px以上', first);
		const sets = (L) => L.cols.map((c) => c.slice().sort().join()).sort().join('|');
		const byN = await all();
		assert(byN.cols.length === 15 && new Set(byN.cols.map((c) => c.slice().sort().join())).size === 15 && byN.rank.join() === Array.from({ length: 15 }, (_, i) => (i + 1) + '位').join(), T + '15組を 1位から15位まで送れる', byN.rank);
		assert(byN.cols.every((c) => c.length === 6 && c.includes(FRIEND)), T + '15組すべてに最新シナリオの友人', byN.cols);
		assert(down(byN.n), T + 'スキル数の多い順', byN.n);
		for (const k of ['eff', 'score']) {
			await press('.r3-by[data-v="' + k + '"]');
			const L = await all();
			assert((await page1()).on.join() === k && down(L[k]) && sets(L) === sets(byN), T + (k === 'eff' ? 'スキル効率' : '評価点') + 'の高い順に、同じ15組が並ぶ', L[k]);
		}
		await press('.r3-by[data-v="n"]');
		const drop = byN.cols[0].find((id) => id !== FRIEND);
		await press('[data-r3="ex"][data-v="' + drop + '"]');
		const after = await all();
		assert(after.cols.length === 15 && after.cols.every((c) => !c.includes(drop)) && down(after.n), T + '×: そのカードを除いて15組を選び直す', after.cols.length);
		assert(errors.length === 0, T + 'コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T632(3) UmaStar の本育成: 上位15組を Pt・金／白・加速でソートする', async () => {
		const sp = await openPage(browser, base, 'special.html', { width: 390, height: 900 }, EMPTY);
		const page = sp.page;
		await page.evaluate(() => { localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify({ umaId: 'uma-0015', cardIds: [] })); localStorage.setItem('umaSkillDeck:stepTab', '0'); });
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice')) await page.click('[data-act="notice-ok"]');
		await page.click('[data-usd-act="recommend"]');
		const settle = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => { const s = document.querySelector('.mr-sheet'); return s && s.querySelector('.r3-t') && !s.textContent.includes('計算中'); }, null, { timeout: 90000 }); };
		await settle();
		const all = async () => {
			const out = { pt: [], n: [], accel: [], sets: [] };
			for (;;) {
				const p = await page.evaluate(() => {
					const q = (s) => [...document.querySelectorAll('.mr-sheet ' + s)];
					const row = (k) => q('.r3-t tr').find((tr) => tr.querySelector('.r3-by[data-v="' + k + '"]'));
					const text = (k) => [...row(k).querySelectorAll('.r3-col')].map((b) => b.textContent);
					const common = q('tr.common [data-mr="card"]').map((b) => b.dataset.v);
					return { pt: text('pt').map((t) => +t.replace(/,/g, '')), n: text('n').map((t) => t.split('／').reduce((a, x) => a + Number(x), 0)), accel: text('accel').map(Number),
						sets: q('tr.diff td').map((td) => common.concat([...td.querySelectorAll('[data-mr="card"]')].map((b) => b.dataset.v)).sort().join()) };
				});
				for (const k of Object.keys(out)) out[k].push(...p[k]);
				if (!await page.locator('.mr-sheet .mr-next').count()) break;
				await page.click('.mr-sheet .mr-next');
			}
			while (await page.locator('.mr-sheet [data-mr="page"][data-v="-1"]').count()) await page.click('.mr-sheet [data-mr="page"][data-v="-1"]');
			return out;
		};
		const look = await page.evaluate(() => [...document.querySelectorAll('.mr-sheet .r3-by')].map((b) => { const c = getComputedStyle(b); return { on: b.getAttribute('aria-pressed'), fg: c.color, bg: c.backgroundColor, cut: b.scrollWidth > b.clientWidth }; }));
		assert(look.some((b) => b.on === 'true') && look.every((b) => !b.cut && (b.on !== 'true' || b.fg !== b.bg)), 'T632(3) 行の名前は欠けず、選んだ名前の字が地と違う色', look);
		const a = await all();
		assert(a.sets.length === 15 && new Set(a.sets).size === 15 && down(a.pt), 'T632(3) はじめ: 15組が Pt の多い順', a.pt);
		for (const [k, name] of [['n', '金／白'], ['accel', '加速'], ['pt', 'Pt']]) {
			await page.click('.mr-sheet .r3-by[data-v="' + k + '"]');
			const L = await all();
			assert(down(L[k]) && L.sets.slice().sort().join('|') === a.sets.slice().sort().join('|') && await page.locator('.mr-sheet .r3-by[aria-pressed="true"]').getAttribute('data-v') === k, 'T632(3) ' + name + ' の多い順に、同じ15組が並ぶ', L[k]);
		}
		assert(sp.errors.length === 0, 'T632(3) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});
}
