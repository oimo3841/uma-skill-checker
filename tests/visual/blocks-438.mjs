// T438 の検査。UmaStar の順位表（本育成編成の「オススメの組」と、因子周回の「オススメサポ」）。
// 確かめること: 1位〜5位の並び（同じ種類数は Pt の高い順・Pt の順は同じ Pt なら種類数の多い順）・どの2組も2枚以上違う・
// 選んだ順位の組が①に入り「元に戻す」で戻る・育成ウマ娘と同じキャラクターのサポカは出ない・因子周回で順位を選ぶと下の合計がその組になる。
// 壊して NG になることの確かめ: 環境変数 T438_BREAK=tie（同じ種類数を Pt の低い順にする）／apply（①に入れない）を付けて回す。
// run-smoke.mjs の末尾から register438() で呼ばれる。
const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const CORE = 'js/uma-skill-deck-core.js';
const BREAKS = {
	tie: ['kind(id) * OUTSIDE_TIE_UNIT + price(id)', 'kind(id) * OUTSIDE_TIE_UNIT + (100000 - price(id))'],
	apply: ['u.host.apply(ids);', 'void ids;']
};
const P = '[data-usd-el="setpick-modal"]';
const M = '[data-usd-el="outside-modal"]';

export async function register438(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;

	/** お知らせの小窓が自動で開く間は、閉じてから操作する */
	const closeNotice = async (page) => {
		await page.waitForTimeout(600);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice')) await page.click('[data-act="notice-ok"]');
	};
	const openSp = async (width) => {
		const sp = await openPage(browser, base, 'special.html', { width, height: 850 }, EMPTY);
		const br = BREAKS[process.env.T438_BREAK];
		if (br) {
			await sp.page.route('**/' + CORE + '*', (route) => {
				const src = fs.readFileSync(path.join(REPO_ROOT, CORE), 'utf8').replace(/\r\n/g, '\n');
				if (!src.includes(br[0])) throw new Error('壊す所が無い: ' + br[0]);
				return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: src.replace(br[0], br[1]) });
			});
		}
		/* ①「本育成編成」のタブで開く（openPage は②を開く状態にする） */
		await sp.page.evaluate(() => localStorage.setItem('umaSkillDeck:stepTab', '0'));
		await sp.page.reload();
		await sp.page.waitForFunction(() => !!document.querySelector('[data-usd-act="pick-set"]'));
		await closeNotice(sp.page);
		return sp;
	};
	const done = async (page, m) => {
		await page.waitForSelector(m + ' .usd-rank-table', { timeout: 60000 });
		await page.waitForFunction((s) => !document.querySelector(s + ' .usd-rank-wait'), m, { timeout: 120000 });
	};
	/** 順位表の中身: 順位ごとの種類・Pt・サポカ */
	const readRanks = (page, m) => page.evaluate((sel) => {
		const t = document.querySelector(sel + ' .usd-rank-table');
		const rows = Array.from(t.querySelectorAll('.usd-rank-v')).map((r) => Array.from(r.querySelectorAll('td')).map((d) => Number(d.textContent.replace(/,/g, ''))));
		const common = Array.from(document.querySelectorAll(sel + ' .usd-rank-common [data-card-id]')).map((b) => b.dataset.cardId);
		const sets = rows[0].map(() => common.slice());
		t.querySelectorAll('.usd-rank-card').forEach((r) => {
			const id = r.querySelector('[data-card-id]').dataset.cardId;
			r.querySelectorAll('td').forEach((d, i) => { if (d.querySelector('.usd-rank-mark')) sets[i].push(id); });
		});
		return rows[0].map((kinds, i) => ({ kinds, pt: rows[1][i], cards: sets[i] }));
	}, m);
	const ordered = (list, a, b) => list.every((x, i) => i === 0 || list[i - 1][a] > x[a] || (list[i - 1][a] === x[a] && list[i - 1][b] >= x[b]));
	const apart = (list) => list.every((x, i) => list.every((y, j) => i === j || x.cards.filter((id) => y.cards.indexOf(id) === -1).length >= 2));
	const draft = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('umaSkillDeck:draftRoster:special') || 'null'));
	const cardsOf = async (page) => (((await draft(page)) || {}).cardIds || []).filter(Boolean).slice().sort().join();

	await block('T438 本育成編成の「オススメの組」: 1位〜5位の並び・2枚以上の違い・選んだ組が①に入り、元に戻せる（360px・1280px）', async () => {
		for (const width of [360, 1280]) {
			const sp = await openSp(width), page = sp.page, tag = 'T438 ' + width + 'px: ';
			await page.click('[data-usd-act="pick-set"]'); await done(page, P);
			const byKinds = await readRanks(page, P);
			assert(byKinds.length === 5 && byKinds.every((r) => r.cards.length === 6), tag + '5位まで出て、どの組も6枚', byKinds.map((r) => r.cards.length));
			assert(ordered(byKinds, 'kinds', 'pt'), tag + '種類数順: 種類の多い順。同じ種類数は Pt の高い順', byKinds.map((r) => [r.kinds, r.pt]));
			assert(apart(byKinds), tag + 'どの2組も2枚以上違う', byKinds.map((r) => r.cards));
			await page.click(P + ' [data-sort="pt"]'); await done(page, P);
			const byPt = await readRanks(page, P);
			assert(ordered(byPt, 'pt', 'kinds'), tag + 'Pt順: Pt の高い順。同じ Pt は種類数の多い順', byPt.map((r) => [r.pt, r.kinds]));
			assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), tag + '横にはみ出さない', width);
			const before = await cardsOf(page);
			await page.click(P + ' [data-usd-act="outside-rank"][data-rank="1"]');
			await page.click(P + ' [data-usd-act="setpick-apply"]');
			assert(!(await page.locator(P).isVisible()) && (await cardsOf(page)) === byPt[1].cards.slice().sort().join(), tag + '「この組を入れる」で、選んだ2位の6枚が①に入り、小窓が閉じる', await cardsOf(page));
			await page.getByRole('button', { name: /元に戻す/ }).first().click();
			assert((await cardsOf(page)) === before, tag + '「元に戻す」で前の6枠に戻る', await cardsOf(page));
			assert(sp.errors.length === 0, tag + 'コンソールのエラー0', sp.errors.slice(0, 3));
			await sp.ctx.close();
		}
	});

	await block('T438 「オススメの組」は育成ウマ娘と同じキャラクターのサポカを出さない／因子周回の順位を選ぶと下の合計がその組になる', async () => {
		const sp = await openSp(375), page = sp.page;
		await page.click('[data-usd-act="pick-set"]'); await done(page, P);
		const first = (await readRanks(page, P))[0].cards[0];
		await page.click(P + ' [data-usd-act="setpick-close"]');
		const json = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
		const charaOf = new Map(json('data/support-cards.json').entries.map((c) => [c.id, c.charaName]));
		const found = json('data/training-umamusume.json').entries.find((u) => u.charaName === charaOf.get(first));
		const uma = found ? { id: found.id, chara: found.charaName } : null;
		assert(!!uma, 'T438: 1位の先頭のサポカと同じキャラクターの育成ウマ娘がいる（検査の前提）', first);
		await page.evaluate((u) => {
			const k = 'umaSkillDeck:draftRoster:special';
			localStorage.setItem(k, JSON.stringify({ rosterId: 'roster-t438', name: '', umaId: u, star: 0, awakeningLevel: 0, cardIds: [null, null, null, null, null, null], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }));
		}, uma.id);
		await page.reload();
		await page.waitForFunction(() => !!document.querySelector('[data-usd-act="pick-set"]'));
		await closeNotice(page);
		await page.click('[data-usd-act="pick-set"]'); await done(page, P);
		const ids = Array.from(new Set((await readRanks(page, P)).flatMap((r) => r.cards)));
		const same = ids.filter((id) => charaOf.get(id) === uma.chara);
		assert(same.length === 0, 'T438: 育成ウマ娘と同じキャラクターのサポカは、どの順位にも出ない', same);
		await page.click(P + ' [data-usd-act="setpick-close"]');
		await page.getByText('因子周回').first().click();
		await page.click('[data-usd-act="outside-open"]'); await done(page, M);
		const ranks = await readRanks(page, M);
		await page.click(M + ' [data-usd-act="outside-rank"][data-rank="1"]');
		const total = await page.locator(M + ' [data-usd-el="outside-total"]').innerText();
		assert(ranks.length === 5 && new RegExp('得られるスキル ' + ranks[1].kinds + '種').test(total), 'T438: 因子周回で2位を選ぶと、下の「得られるスキル」が2位の種類数になる', { total, kinds: ranks.map((r) => r.kinds) });
		assert(sp.errors.length === 0, 'T438: コンソールのエラー0', sp.errors.slice(0, 3));
		await sp.ctx.close();
	});
}
