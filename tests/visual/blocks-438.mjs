// T438 の検査。UmaStar の順位表（本育成編成の「オススメの組」と、因子周回の「オススメサポ」）。
// 確かめること: 1位〜5位の並び（同じ種類数は Pt の高い順・Pt の順は同じ Pt なら種類数の多い順）・どの2組も2枚以上違う・
// 選んだ順位の組が①に入り「元に戻す」で戻る・育成ウマ娘と同じキャラクターのサポカは出ない・因子周回で順位を選ぶと下の合計がその組になる。
// T466: 「この組を入れる」で順位表が数えた選択肢も入り、①の数が順位表と合う。利用者が選んでいた選択肢は変えず、「元に戻す」1回で全部戻る。
// 壊して NG になることの確かめ: 環境変数 T438_BREAK=tie（同じ種類数を Pt の低い順にする）／apply（①に入れない）／choices（選択肢を入れない）／keep（利用者の選択も上書きする）／baseline（T472: 戻るべき姿を渡さない）を付けて回す。
// run-smoke.mjs の末尾から register438() で呼ばれる。
const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const CORE = 'js/uma-skill-deck-core.js';
const BREAKS = {
	tie: ['kind(id) * OUTSIDE_TIE_UNIT + price(id)', 'kind(id) * OUTSIDE_TIE_UNIT + (100000 - price(id))'],
	apply: ['u.host.apply(r);', 'void r;'],
	choices: ['Object.assign({}, before, written)', 'Object.assign({}, before)'],
	keep: ['&& kept.has(', '&& false && kept.has('],
	baseline: ['baseline: baseline,\n				apply: () => {\n					if (roster.rosterId !== rid) return false;\n					// 入れた', 'apply: () => {\n					if (roster.rosterId !== rid) return false;\n					// 入れた']
};
/* 検査が①の数え方をそのまま呼ぶための出口（検査のときだけ足す） */
const EXPOSE = 'global.__t466 = { computeRosterSkills, visiblePartOf, filterPredicateOf, countSkillKinds, outsideSolve };\n';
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
		await sp.page.route('**/' + CORE + '*', (route) => {
			let src = fs.readFileSync(path.join(REPO_ROOT, CORE), 'utf8').replace(/\r\n/g, '\n');
			if (br) {
				if (!src.includes(br[0])) throw new Error('壊す所が無い: ' + br[0]);
				src = src.replace(br[0], br[1]);
			}
			const at = src.indexOf('global.UmaSkillDeckCore = {');
			if (at < 0) throw new Error('出口を足す所が無い');
			return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: src.slice(0, at) + EXPOSE + src.slice(at) });
		});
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

	/** ①の下書きの今の中身で、skillIds のうち①が得るものを数える（①の計算をそのまま呼ぶ） */
	const kindsInRoster = (page, ids) => page.evaluate((want) => {
		const T = window.__t466, r = JSON.parse(localStorage.getItem('umaSkillDeck:draftRoster:special'));
		const res = T.computeRosterSkills(r, { eventChoices: r.eventChoices || {}, autoChoose: true, isWanted: T.filterPredicateOf(r) });
		const taken = new Set(T.visiblePartOf(r, res).takenIds);
		return T.countSkillKinds(want.filter((id) => taken.has(id)));
	}, ids);
	const choicesOf = async (page) => ((await draft(page)) || {}).eventChoices || {};
	const sortedJson = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
	const applyFirst = async (page) => {
		await page.click('[data-usd-act="pick-set"]'); await done(page, P);
		const first = (await readRanks(page, P))[0];
		await page.click(P + ' [data-usd-act="setpick-apply"]');
		return first;
	};

	await block('T466 「この組を入れる」: ①の数が順位表と合う・利用者が選んだ選択肢は変えない・「元に戻す」1回で全部戻る', async () => {
		const sp = await openSp(375), page = sp.page;
		/* ①が数える集まりは、順位表の1位の6枚から得るスキル。順位表の種類数と合うかを、①の計算で数え直す */
		const first = await applyFirst(page);
		/* 順位表が数えたスキルは、同じ条件で計算し直して取る */
		const tableIds = await page.evaluate(async () => {
			const none = { umaId: '', cardIds: [null, null, null, null, null, null], outsideOptions: { count: 6, exclude: {}, positionIncluded: false } };
			const r = await window.__t466.outsideSolve({ roster: none, addedSkillIds: [], pinSkillIds: [], noLowHint: true, sortBy: 'rosterKinds', pricePercent: 0 });
			return Array.from(new Set(r.cards.flatMap((c) => c.skillIds.concat(c.goldIds))));
		});
		const written = await choicesOf(page);
		assert(Object.keys(written).length > 0, 'T466: 順位表が数えた選択肢が①に入る', written);
		const after = await kindsInRoster(page, tableIds);
		assert(after === first.kinds, 'T466: ①で数える種類数が、順位表の種類数と合う', { table: first.kinds, roster: after });
		await page.getByRole('button', { name: /元に戻す/ }).first().click();
		assert((await cardsOf(page)) === '' && sortedJson(await choicesOf(page)) === '[]', 'T466: 「元に戻す」1回で、カードも選択肢も前に戻る', { cards: await cardsOf(page), choices: await choicesOf(page) });
		/* もう一度入れて、利用者が1つ選び直したことにする */
		await applyFirst(page);
		const key = Object.keys(await choicesOf(page)).sort()[0];
		await page.evaluate((k) => {
			const at = 'umaSkillDeck:draftRoster:special', r = JSON.parse(localStorage.getItem(at));
			r.eventChoices[k] = r.eventChoices[k] === 0 ? 1 : 0;
			localStorage.setItem(at, JSON.stringify(r));
		}, key);
		await page.reload();
		await page.waitForFunction(() => !!document.querySelector('[data-usd-act="pick-set"]'));
		await closeNotice(page);
		const mine = await choicesOf(page), mineCards = await cardsOf(page);
		await applyFirst(page);
		assert((await choicesOf(page))[key] === mine[key], 'T466: 前から入っているカードで利用者が選んだ選択肢は変えない', { key, mine: mine[key], now: (await choicesOf(page))[key] });
		assert((await cardsOf(page)) === mineCards && sortedJson(await choicesOf(page)) === sortedJson(mine) && !(await page.locator('#deck-undo-btn').isVisible()), 'T466: 同じ組を入れ直しても中身は変わらず、「元に戻す」の記録も増えない', await choicesOf(page));
		assert(sp.errors.length === 0, 'T466: コンソールのエラー0', sp.errors.slice(0, 3));
		await sp.ctx.close();
	});

	await block('T472 「この組を入れる」のあと「元に戻す」: 中身が戻る・成功の知らせ・残りの数・その前の操作にも続けて戻れる', async () => {
		const sp = await openSp(375), page = sp.page;
		const failed = [];
		page.on('console', (m) => { if (m.text().includes('元に戻せませんでした')) failed.push(m.text()); });
		const left = () => page.evaluate(() => document.getElementById('deck-undo-btn').style.display === 'none' ? 0 : Number(document.getElementById('deck-undo-count').textContent));
		const state = async () => (await cardsOf(page)) + ' ' + sortedJson(await choicesOf(page));
		const apply = async (rank) => {
			await page.click('[data-usd-act="pick-set"]'); await done(page, P);
			if (rank) await page.click(P + ' [data-usd-act="outside-rank"][data-rank="' + rank + '"]');
			await page.click(P + ' [data-usd-act="setpick-apply"]');
		};
		const undo = async () => { await page.click('#deck-undo-btn'); await page.waitForTimeout(300); };
		const s0 = await state(), n0 = await left();
		await apply(0); const s1 = await state();
		await apply(1); const s2 = await state();
		assert(s1 !== s0 && s2 !== s1 && (await left()) === n0 + 2, 'T472: 2回入れると、記録が2つ増える', { n: await left(), n0 });
		await apply(1);
		assert((await left()) === n0 + 2 && (await state()) === s2, 'T472: 同じ組を入れ直しても、記録は増えない', await left());
		await undo();
		assert((await state()) === s1 && (await left()) === n0 + 1 && await page.getByText('サポカを前の組に戻しました').first().isVisible(), 'T472: 「元に戻す」1回で、前の組に戻り、知らせが出て、記録が1つ減る', { n: await left(), s: await state() });
		await undo();
		assert((await state()) === s0 && (await left()) === n0, 'T472: 続けて、その前の操作にも戻れる', { n: await left(), s: await state() });
		assert(failed.length === 0, 'T472: 「元に戻せませんでした」が出ない', failed);
		assert(sp.errors.length === 0, 'T472: コンソールのエラー0', sp.errors.slice(0, 3));
		await sp.ctx.close();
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
