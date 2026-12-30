// T341（2026-12-26）の検査。Deck (αテスト) の技能試験の表の「オススメサポ」。
//  (1) 版と読み込みの順・同じサイトの画像を許す・UmaExam には出さない
//  (2) 候補のカードと「埋まる数」が、UmaStar のオススメサポの計算と同じ
//  (3) 小窓 → 除外・戻す → 表に反映 → 2組を探す・未所持スキル → 開き直し → 反映をやめる（360px と 1280px・ライトとダーク）
//  (4) 端の場合: 片方だけ・未所持スキルなし・全部除外・データを読めない・計算の途中で閉じる・UmaStar 用の表
//  (5) 前からのデータと、前からの形のバックアップがそのまま読める
// T430（2026-12-30）で、操作を UmaStar のオススメサポとそろえた検査を足した。
// T438（2026-12-30）で、2つの組を並べる形を順位表に替え、順位の検査（T438）を足した。
// run-smoke.mjs の末尾から register341() で呼ばれる（`npm run test:visual -- --only=T341`）。
import fs from 'node:fs';
import path from 'node:path';

export async function register341({ block, assert, browser, base, openPage, REPO_ROOT }) {
	const read = (p) => fs.readFileSync(path.join(REPO_ROOT, p), 'utf8');
	const json = (p) => JSON.parse(read(p));
	const LIST = json('data/skill-efficiency.json').entries.filter((e) => e.skillId && e.efficiency >= 4.4).map((e) => e.skillId);
	const UMAS = json('data/training-umamusume.json').entries.slice(0, 12).map((u) => u.id);
	// 合成の親4人。親 k は、一覧の位置を 5 で割った余りが k・k+1 のスキルを持つ（祖2人は何も足さない）
	const person = (uma, skills) => ({ uma, green: null, blue: ['speed', 3], red: ['long', 3], skills: Object.fromEntries(skills.map((id) => [id, 1])), genes: {}, sheet: {}, img: null });
	const parent = (k, has) => [person(UMAS[k * 3], LIST.filter(has)), person(UMAS[k * 3 + 1], []), person(UMAS[k * 3 + 2], [])];
	const FOUR = [0, 1, 2, 3].map((k) => parent(k, (_, i) => i % 5 === k || i % 5 === k + 1));
	/** Deck を開き、親を登録して、技能試験の表で A と B を選んだ状態にする */
	const open = async ({ w = 360, h = 740, theme = 'light', families = FOUR, A = 'p1', B = 'p3' } = {}) => {
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700 });
		const page = await ctx.newPage(); const errors = [];
		page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		const go = async (a = A, b = B, mode = 'exam') => { await page.goto(base + '/deck-alpha.html?theme=' + theme + '&mode=' + mode + (a ? '&A=' + a : '') + (b ? '&B=' + b : '')); await page.waitForFunction(() => window.__deckAlpha); };
		await go('', '');
		await page.addScriptTag({ url: 'js/deck-alpha-send.js' });
		for (const f of families) await page.evaluate(([f, T]) => UmaDeckSend.register({ format: 'uma-deck-send', from: 'exam', send: T, owner: 'self', persons: f }), [f, LIST]);
		await go();
		const view = () => page.evaluate(async () => {
			// 順位が出るたびに表を描き直すので、読む直前に画像がそろうのを待つ
			for (let t = 0; t < 100 && ![...document.querySelectorAll('#sheet img')].every((i) => i.complete && i.naturalWidth > 0); t++) await new Promise((r) => setTimeout(r, 50));
			const q = (s) => document.querySelector(s), t = (s) => (q(s) ? q(s).innerText : null), st = window.__deckAlpha.S.settings;
			const over = (el) => el.scrollWidth - el.clientWidth;
			const cell = (n) => q('#sheet .suprank tbody .supv:nth-child(' + n + ') td.on');
			const sub = cell(1) ? cell(1).textContent + '/' + q('#sheet .suprank .supv small').textContent.replace('／', '') + '種効率' + cell(2).textContent : null;
			return { btn: q('#supBtn').getClientRects().length > 0, on: q('#supBtn').getAttribute('aria-pressed'), cov: t('#cov').replace(/\s+/g, ''), miss: +((/未所持スキル(\d+)種/.exec(t('#miss')) || [])[1] ?? -1),
				sub: q('#sheet').hidden ? null : sub, exb: t('.supexb'), cards: [...document.querySelectorAll('#sheet .supx')].map((b) => b.dataset.x), plus: [...document.querySelectorAll('#sheet .supg')].map((e) => +/\d+/.exec(e.innerText)[0]),
				acts: [...document.querySelectorAll('#sheet .acts .btn')].map((b) => b.innerText), rows: new Set([...document.querySelectorAll('#sheet .acts .btn')].map((b) => Math.round(b.getBoundingClientRect().top))).size,
				rest: t('.supr'), sheet: !q('#sheet').hidden, dots: [...document.querySelectorAll('#vl th.ef')].filter((e) => e.innerText === '●').length, head: t('.chs'),
				over: Math.max(over(document.documentElement), q('#sheet').hidden ? 0 : over(q('#sheet'))), imgs: [...document.querySelectorAll('#sheet img')].every((i) => i.complete && i.naturalWidth > 0), ex: st.supEx || [], sup: st.sup || null };
		});
		const sup = async () => { await page.click('#supBtn'); await page.waitForSelector('#supN'); await page.waitForFunction(() => [...document.querySelectorAll('#sheet img')].every((i) => i.complete)); return view(); };
		const again = async (act) => { await page.evaluate(() => { const e = document.querySelector('#supN'); if (e) e.dataset.old = '1'; }); await act(); await page.waitForSelector('#supN:not([data-old])'); await page.waitForFunction(() => [...document.querySelectorAll('#sheet img')].every((i) => i.complete)); return view(); };
		return { ctx, page, errors, go, view, sup, again };
	};
	const num = (s) => (s.match(/\d+/g) || []).map(Number);

	await block('T341(1) Deck のオススメサポ: 版・読み込みの順・画像の許可・UmaExam には出さない', async () => {
		const html = read('deck-alpha.html'), next = /data-next="([^"]+)"/.exec(html)[1].split(' ');
		const ver = (p, re) => (re.exec(read(p)) || [])[1];
		const want = ['js/support-engine.js?v=' + ver('js/support-engine.js', /SUPPORT_ENGINE_JS_VERSION = '([^']+)'/), 'js/deck-alpha-support.js?v=' + ver('js/deck-alpha-support.js', /DECK_ALPHA_SUPPORT_JS_VERSION = '([^']+)'/), 'js/deck-alpha.js?v=' + ver('js/deck-alpha.js', /DECK_ALPHA_JS_VERSION = '([^']+)'/)];
		assert(JSON.stringify(next.slice(next.indexOf(want[0]), next.indexOf(want[0]) + 3)) === JSON.stringify(want), 'T341(1) 探索の部品 → 計算 → 画面の順に、今の版で読む', next);
		assert(/img-src 'self' data: blob:;/.test(html) && /default-src 'none'/.test(html) && /connect-src 'self'/.test(html), 'T341(1) 画像は同じサイトのものだけを足して許す', null);
		assert(!/オススメサポ|support-engine/.test(read('exam.html')) && !/オススメサポ/.test(read('js/deck-alpha-send-ui.js')), 'T341(1) UmaExam のページと登録の帯に「オススメサポ」が無い', null);
	});

	await block('T341(2) Deck のオススメサポ: 候補のカードと埋まる数が UmaStar の計算と同じ', async () => {
		const sp = await openPage(browser, base, 'special.html', { width: 1280, height: 900 });
		await sp.page.evaluate(async () => { await UmaSkillDeckCore.loadTrainingSources(); await UmaSkillDeckCore.loadSkillPtData(); });
		const { ctx, page } = await open();
		const cases = [1, 3, 6].map((count, k) => ({ count, miss: LIST.filter((_, i) => i % (3 + k) === 0) })).concat([{ count: 6, miss: LIST }]);
		const star = await sp.page.evaluate((cases) => {
			const O = UmaSkillDeckCore.outside, prob = O.build({ roster: {}, exclude: {} });
			return { cands: prob.cands.map((c) => c.id).sort(), got: cases.map(({ miss, count }) => {
				const idx = new Map(miss.map((id, i) => [id, i])), groups = new Map();
				const bits = (ids) => [...prob.expandIds(ids)].map((id) => idx.get(id)).filter((i) => i !== undefined);
				prob.cands.forEach((c) => {
					let sets = [bits(prob.cardSrc.get(c.id).hint)];
					prob.cardSrc.get(c.id).events.concat(prob.commonSrc.get(c.charaName) || []).forEach((ev) => { sets = sets.flatMap((s) => ev.alts.map((al) => [...new Set(s.concat(bits(al)))])); sets = [...new Map(sets.map((s) => [s.slice().sort((a, b) => a - b).join(), s])).values()]; });
					if (!groups.has(c.charaName)) groups.set(c.charaName, []);
					sets.forEach((s) => { if (s.length) groups.get(c.charaName).push({ card: c.id, ssr: c.rarity === 'SSR', bits: s, type: c.typeOrder }); });
				});
				const r = O.solveGroups([...groups].filter(([, o]) => o.length).map(([key, options]) => ({ key, options })), miss.length, count, { friendType: O.FRIEND_TYPE, friendMax: 1, deadlineMs: 20000 });
				return { n: r.score, partial: r.partial };
			}) };
		}, cases);
		const deck = await page.evaluate(async ([cases, all]) => {
			const got = [];
			for (const c of cases) { const r = await DeckAlphaSupport.solve({ miss: c.miss, all, count: c.count, excluded: [] }); const own = new Set(r.cards.flatMap((x) => x.skills)); got.push({ n: r.got, partial: r.partial, cards: r.cards.length, union: c.miss.filter((id) => own.has(id)).length, sum: r.cards.reduce((a, x) => a + x.add.length, 0), rest: r.rest.length + r.never.length, charas: new Set(r.cards.map((x) => x.chara)).size, friends: r.cards.filter((x) => x.typeOrder === 6).length, down: r.cards.every((x, i, a) => !i || a[i - 1].add.length >= x.add.length) }); }
			return { cands: DeckAlphaSupport.candidates().slice().sort(), got };
		}, [cases, LIST]);
		assert(star.cands.length > 300 && JSON.stringify(star.cands) === JSON.stringify(deck.cands), 'T341(2) 候補のカードが同じ（' + star.cands.length + '枚）', { star: star.cands.length, deck: deck.cands.length });
		cases.forEach((c, i) => {
			const d = deck.got[i], s = star.got[i], name = 'T341(2) 未所持' + c.miss.length + '種・' + c.count + '枚: ';
			assert(!d.partial && !s.partial && d.n === s.n && d.n > 0, name + '埋まる数が UmaStar の計算と同じ（' + s.n + '種）', { s, d });
			assert(d.union === d.n && d.sum === d.n && d.rest === c.miss.length - d.n && d.down, name + 'カードごとの数・残りの数が合い、多い順に並ぶ', d);
			assert(d.cards <= c.count && d.charas === d.cards && d.friends <= 1, name + '枚数まで・同じキャラクターは1枚・友人は1枚まで', d);
		});
		await ctx.close(); await sp.ctx.close();
	});

	for (const [w, h] of [[360, 740], [1280, 800]]) for (const theme of ['light', 'dark']) await block('T341(3) Deck のオススメサポ（' + w + 'px・' + theme + '）: 小窓・除外・反映・開き直し', async () => {
		const T = 'T341(3) ' + w + '/' + theme + ' ';
		const { ctx, page, errors, go, view, sup, again } = await open({ w, h, theme });
		const v0 = await view(), [cov0, all] = num(v0.cov);
		assert(v0.btn && v0.on === 'false' && v0.head === null && v0.cov === cov0 + '/' + LIST.length + '親A＋B' && v0.miss === all - cov0, T + '前: 帯にボタンがあり、「サポ」の列は無い', v0);
		const v1 = await sup(), [g1, m1] = num(v1.sub);
		assert(m1 === v0.miss && g1 === v1.plus.reduce((a, b) => a + b, 0) && v1.cards.length === 6 && v1.imgs, T + '小窓: 6枚・種数の合計が見出しと合い、アイコンが出る', v1);
		assert(v1.acts.join() === '再計算,表に反映,閉じる' && v1.rows === 1 && v1.over <= 0, T + '小窓: ボタンは1段・横スクロールなし', v1);
		// 除外と戻す
		const v2 = await again(() => page.click('#sheet .supx'));
		assert(!v2.cards.includes(v1.cards[0]) && v2.ex.join() === v1.cards[0] && num(v2.sub)[0] <= g1 && v2.exb === '除外中 1', T + '×: そのカードが外れて組み直す', v2);
		await page.click('#sheet [data-ex]'); await page.waitForSelector('#sheet [data-r]');
		assert((await view()).over <= 0, T + '除外中の一覧: 横スクロールなし', null);
		await page.click('#sheet [data-r]'); await page.waitForSelector('#supN');
		assert(JSON.stringify((await view()).cards) === JSON.stringify(v1.cards) && (await view()).ex.length === 0, T + '戻す: 元の6枚に戻る', await view());
		// 枚数
		await again(() => page.selectOption('#supN', '3')); const v3 = await view();
		assert(v3.cards.length === 3 && num(v3.sub)[0] < g1, T + '枚数を3枚にすると3枚で組み直す', v3);
		await again(() => page.selectOption('#supN', '6'));
		// 除外を残したまま反映
		const v4 = await again(() => page.click('#sheet .supx')), g4 = num(v4.sub)[0];
		const before = await page.evaluate(() => { const { S, K, covRows } = __deckAlpha; return K.findPairs(S.M, S.doc.parents, covRows(), [], 8).top.map((x) => x.n); });
		await page.click('#sheet [data-on]'); const v5 = await view();
		assert(!v5.sheet && v5.on === 'true' && v5.head === 'サポ' && v5.dots > 0 && v5.cov === cov0 + '親＋' + g4 + 'サポカ/' + all && v5.miss === all - cov0 - g4, T + '表に反映: 「サポ」の列・帯の「親＋サポカ」・未所持スキルの数', v5);
		await page.click('#onlyMiss'); const only = await page.evaluate(() => +/(\d+)種/.exec(document.querySelector('#vc .cnt').innerText)[1]);
		assert(only === v5.miss, T + '「未所持スキル」の行の数が帯と同じ', { only, miss: v5.miss });
		await page.click('#onlyMiss');
		await page.click('#recPair'); const pair = await page.evaluate(() => ({ t: document.querySelector('#sheetTitle').innerText, n: [...document.querySelectorAll('#sheet .rec2 .rn b')].map((e) => +e.innerText), want: (() => { const { S, covRows } = __deckAlpha, su = new Set(S.settings.sup.skills), ps = S.doc.parents, out = []; ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => out.push(covRows().filter((r) => su.has(r.id) || S.M.famHas(a, r.id) || S.M.famHas(b, r.id)).length))); return out.sort((x, y) => y - x).slice(0, 8); })() }));
		assert(pair.t.includes('スキル' + all + '種を親とサポカで多く持つ順') && JSON.stringify(pair.n) === JSON.stringify(pair.want) && pair.n[0] > before[0], T + '2組を探す: サポカで得られるスキルも数えた多い順', { pair, before });
		await page.click('#sheet [data-close]');
		await page.click('#recB'); assert(/先代・サポカが持たない\d+種/.test(await page.innerText('#sheetTitle')), T + '親Bのおすすめ: サポカの分を除いて数える', await page.innerText('#sheetTitle')); await page.click('#sheet [data-close]');
		// 開き直し
		await go('', ''); const v6 = await view();
		assert(v6.btn && v6.on === 'true' && v6.head === 'サポ' && JSON.stringify(v6.sup) === JSON.stringify(v5.sup) && v6.ex.join() === v1.cards[0], T + '開き直しても、反映と除外が残る', v6);
		await go(); const v7 = await sup();
		assert(v7.acts.join() === '再計算,反映をやめる,閉じる' && v7.exb === '除外中 1' && JSON.stringify(v7.cards) === JSON.stringify(v4.cards), T + '反映中の組を開くと「反映をやめる」だけが出る', v7);
		const v8 = await again(() => page.click('#sheet .supx'));
		assert(v8.acts.join() === '再計算,反映をやめる,表に反映,閉じる' && v8.exb === '除外中 2' && v8.rows === 1 && v8.over <= 0, T + '反映中と違う組: 4つのボタンが1段に入る', v8);
		await page.click('#sheet [data-off]'); const v9 = await view();
		assert(v9.on === 'false' && v9.head === null && v9.cov === v0.cov && v9.miss === v0.miss && v9.sup === null, T + '反映をやめる: 前の表に戻る', v9);
		assert(errors.length === 0, T + 'コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T430(1) Deck のオススメサポ（360px）: 種類・指定・ピン止め・対象から外す・属性の除外・開き直し', async () => {
		const T = 'T430(1) ';
		const { ctx, page, errors, go, view, sup, again } = await open();
		await sup(); await again(() => page.selectOption('#supN', '4'));
		const shown = () => page.evaluate(() => { const D = DeckAlphaSupport, ids = [...document.querySelectorAll('#sheet .supl .supo')].map((b) => b.dataset.card);
			return { ids, types: ids.map((id) => D.card(id).typeOrder), charas: ids.map((id) => D.card(id).chara), held: document.querySelectorAll('#sheet [data-unfix]').length, slots: document.querySelectorAll('#sheet .supslot').length,
				sk: [...document.querySelectorAll('#sheet .supl .supk')].map((b) => b.dataset.sk), rest: [...document.querySelectorAll('#sheet .supr .supk')].map((b) => b.dataset.sk), pins: [...document.querySelectorAll('#sheet [data-unpin]')].map((b) => b.dataset.unpin) }; });
		const fits = async (name) => { const v = await view(); assert(v.over <= 0 && v.rows === 1, T + name + ': 横スクロールなし・下のボタンは1段', v); };
		// 種類
		await page.click('#sheet [data-ty]'); await page.click('#sheet [data-t="5"][data-d="1"]'); await page.click('#sheet [data-t="5"][data-d="1"]'); await fits('種類');
		await again(() => page.click('#sheet [data-back]'));
		const a = await shown(); assert(a.types.filter((t) => t === 5).length >= 2 && a.slots === 2, T + '種類: 賢さを2枚以上入れて組み直す', a);
		await page.click('#sheet [data-ty]'); await page.click('#sheet [data-t="5"][data-d="-1"]'); await page.click('#sheet [data-t="5"][data-d="-1"]'); await again(() => page.click('#sheet [data-back]'));
		// 残りの枠のカードを指定
		await page.click('#sheet [data-pick]'); await page.waitForSelector('#sheet [data-f]'); await fits('サポカを選ぶ');
		const picked = await page.getAttribute('#sheet [data-f]', 'data-f'); await again(() => page.click('#sheet [data-f]'));
		const b = await shown(); assert(b.held === 1 && b.slots === 1 && b.ids[0] === picked && b.ids.length === 5 && new Set(b.charas).size === 5, T + '指定: 指定した1枚＋4枚で、同じキャラクターは無い', b);
		await again(() => page.click('#sheet [data-unfix]')); assert((await shown()).held === 0, T + '指定を外す', await shown());
		// カードの中身
		await page.click('#sheet [data-card]'); await page.waitForSelector('#sheet .supinfo'); await fits('カードの中身'); await page.click('#sheet [data-back]'); await page.waitForSelector('#supN');
		// ピン止め
		const want = (await shown()).rest[0];
		await page.click('#sheet .supr [data-sk="' + want + '"]'); await page.waitForSelector('#sheet [data-pin]'); await fits('スキル');
		await again(() => page.click('#sheet [data-pin]'));
		const c = await shown(); assert(c.pins.join() === want && c.sk.includes(want), T + 'ピン止め: そのスキルが入る組になる', { want, c });
		await again(() => page.click('#sheet [data-unpin]')); assert((await shown()).pins.length === 0, T + 'ピン止めを外す', await shown());
		// 対象から外す（再計算を押すまで組は変えない）
		const before = await shown(), m0 = num((await view()).sub)[1], out = before.sk[0];
		await page.click('#sheet .sups [data-sk="' + out + '"]'); await page.click('#sheet [data-skoff]'); await page.waitForSelector('#supN');
		assert(JSON.stringify((await shown()).ids) === JSON.stringify(before.ids) && num((await view()).sub)[1] === m0, T + '対象から外す: 再計算の前は組も数も同じ', await view());
		await again(() => page.click('#sheet [data-recalc]'));
		assert(num((await view()).sub)[1] === m0 - 1 && !(await shown()).sk.includes(out) && (await view()).exb === '除外中 1', T + '再計算: 外したスキルを数えない', await view());
		await page.click('#sheet [data-ex]'); await page.waitForSelector('#sheet [data-all]'); await fits('除外中'); await again(() => page.click('#sheet [data-all]'));
		assert(num((await view()).sub)[1] === m0, T + 'すべて戻す', await view());
		// 属性の除外
		assert((await page.innerText('#sheet [data-at]')).includes('除外：なし'), T + '属性の除外は、最初はどれも外さない', null);
		await page.click('#sheet [data-at]'); await page.check('#sheet [data-a="debuff"]'); await fits('除外'); await again(() => page.click('#sheet [data-back]'));
		const d = await page.evaluate(() => [...document.querySelectorAll('#sheet .supk')].filter((x) => DeckAlphaSupport.excludes(x.dataset.sk, ['debuff'])).length);
		assert(d === 0 && num((await view()).sub)[1] < m0, T + 'デバフを外すと、組と残りに出ず、数からも引く', { d, v: await view() });
		// 開き直し
		await go(); await sup();
		assert((await page.inputValue('#supN')) === '4' && (await page.innerText('#sheet [data-at]')).includes('デバフ'), T + '開き直しても条件が残る', await view());
		// 条件を満たせないピン
		await page.click('#sheet [data-find]'); await page.waitForSelector('#sheet [data-p]'); await fits('スキルを探す');
		const two = await page.evaluate(async () => { const D = DeckAlphaSupport, S = __deckAlpha.S.settings; S.supN = 1; S.supAt = []; const all = __deckAlpha.covRows().map((s) => s.id);
			const miss = [...document.querySelectorAll('#sheet [data-p]')].map((b) => b.dataset.p).filter((id) => D.list().some((c) => c.hint.includes(id)));
			for (const x of miss) for (const y of miss) if (x < y && !(await D.solve({ miss: [x, y], all, count: 1, excluded: [], pins: [x, y] }))) return [x, y];
			return null; });
		assert(!!two, T + '1枚では両方入らない2つがある', two);
		await page.click('#sheet [data-back]'); await page.waitForSelector('#supN');
		await page.click('#sheet [data-close]');
		await page.evaluate((x) => { __deckAlpha.S.settings.supPin = [x]; }, two[0]); await sup();
		await page.click('#sheet [data-find]'); await page.waitForSelector('#sheet [data-p]');
		await page.click('#sheet [data-p="' + two[1] + '"]'); await page.waitForFunction(() => !document.querySelector('#toast').hidden); await page.waitForSelector('#supN');
		assert((await page.innerText('#toast')) === '条件を満たすサポカの組がありません' && (await shown()).pins.join() === two[0], T + '入らないピンは、知らせて付けない', await shown());
		assert(errors.length === 0, T + 'コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T438 Deck のオススメサポ: 順位表（5組・2枚以上違う・順位の順・選んだ順位を反映・360/390/560px で名前が切れない）', async () => {
		for (const [w, theme] of [[360, 'light'], [390, 'dark'], [560, 'light'], [1280, 'light']]) {
			const T = 'T438 ' + w + 'px ';
			const { ctx, page, errors, view, sup } = await open({ w, theme });
			await sup();
			for (const by of ['kind', 'eff']) {
				await page.click('#sheet .supset[data-by="' + by + '"]');
				await page.waitForFunction(() => document.querySelectorAll('#sheet .suprank thead button').length === 5 && !document.querySelector('#sheet .supwait'), null, { timeout: 60000 });
				const sets = [];
				for (let i = 0; i < 5; i++) {
					await page.click('#sheet .suprank thead button[data-rank="' + i + '"]');
					const v = await view(), n = v.sub.match(/[\d.]+/g);
					sets.push({ cards: v.cards, got: +n[0], eff: +n[2], over: v.over });
				}
				const score = (s) => (by === 'eff' ? s.eff * 10000 + s.got : s.got * 100000 + s.eff);
				assert(sets.every((s, i) => !i || score(sets[i - 1]) >= score(s) - 0.5), T + by + ': 上の順位ほど点が高い', sets.map(score));
				assert(sets.every((a, i) => sets.every((b, j) => i === j || a.cards.filter((c) => !b.cards.includes(c)).length >= 2)), T + by + ': どの2組も2枚以上違う', sets.map((s) => s.cards));
				assert(sets.every((s) => s.over <= 0), T + by + ': 横スクロールなし', sets.map((s) => s.over));
				const cut = await page.evaluate(() => [...document.querySelectorAll('#sheet .supnm')].filter((b) => {
					const box = b.querySelector('span:last-child'), mark = [...b.querySelectorAll('.supic img')].map((i) => i.getBoundingClientRect().right), r = document.createRange();
					r.selectNodeContents(box);
					const text = [...r.getClientRects()];
					return box.scrollWidth > box.clientWidth || text.some((t) => t.right > b.closest('th, .supcom').getBoundingClientRect().right + 0.5 || t.left < Math.max(...mark));
				}).map((b) => b.textContent));
				assert(cut.length === 0, T + by + ': 名前が切れず、SR の印と重ならない', cut);
			}
			await page.click('#sheet .suprank thead button[data-rank="2"]');
			const third = (await view()).cards;
			await page.click('#sheet [data-on]');
			const applied = await page.evaluate(() => window.__deckAlpha.S.settings.sup.cards);
			assert(applied.slice().sort().join() === third.slice().sort().join(), T + '表に反映するのは、選んでいる順位の組', { third, applied });
			assert(errors.length === 0, T + 'コンソールのエラー0', errors);
			await ctx.close();
		}
	});

	await block('T341(4) Deck のオススメサポ: 片方だけ・未所持なし・全部除外・UmaStar 用の表', async () => {
		const full = [...FOUR.slice(0, 2), parent(2, () => true)];
		const { ctx, page, errors, go, view, sup, again } = await open({ families: full, A: 'p1', B: '' });
		const a = await sup();
		assert(a.cards.length === 6 && num(a.sub)[1] === a.miss, 'T341(4) 親Aだけ: 小窓が出る', a);
		await page.click('#sheet [data-close]');
		await go('p1', 'p3'); const b = await sup();
		assert(b.sub === '0/0種効率0.0' && b.cards.length === 0 && b.acts.join() === '再計算,閉じる' && b.rest === null, 'T341(4) 未所持スキルが無い: 0種と出て、反映は出ない', b);
		await page.click('#sheet [data-close]');
		await page.click('#clearSel'); await go('p1', ''); await sup();
		await page.evaluate(() => { __deckAlpha.S.settings.supEx = DeckAlphaSupport.candidates(); });
		const c = await again(() => page.selectOption('#supN', '5'));
		assert(c.cards.length === 0 && num(c.sub)[0] === 0 && !c.acts.includes('表に反映') && c.exb === '除外中 ' + c.ex.length && num(/残り\d+/.exec(c.rest)[0])[0] + num(/サポカ外\d+/.exec(c.rest)[0])[0] === c.miss, 'T341(4) 全部除外: 0枚でも壊れず、残りとサポカ外に分かれる', { ...c, ex: c.ex.length });
		assert(/サポカ外(\d+)/.exec(c.rest)[1] === /サポカ外(\d+)/.exec(a.rest)[1], 'T341(4) 「サポカ外」の数は除外で変わらない', [a.rest, c.rest].map((x) => /サポカ外\d+/.exec(x)[0]));
		await page.click('#sheet [data-close]');
		// UmaStar 用の表では、反映中でも列・ボタン・数に出ない
		await page.evaluate(() => { __deckAlpha.S.settings.supEx = []; }); await sup(); await page.click('#sheet [data-on]');
		await page.evaluate(() => __deckAlpha.switchMode('star')); const s = await view();
		assert(!s.btn && s.head === null && !s.cov.includes('サポカ'), 'T341(4) UmaStar 用の表には出ない', s);
		await page.evaluate(() => __deckAlpha.switchMode('exam'));
		assert((await view()).head === 'サポ', 'T341(4) 技能試験の表へ戻ると、反映は残っている', await view());
		assert(errors.length === 0, 'T341(4) コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T341(4) Deck のオススメサポ: データを読めない・途中で閉じる', async () => {
		const { ctx, page, view, sup } = await open();
		await page.route('**/data/support-cards.json*', (r) => r.abort());
		await page.click('#supBtn'); await page.waitForFunction(() => !document.querySelector('#toast').hidden);
		assert((await page.innerText('#toast')) === 'データを読み込めませんでした' && !(await view()).sheet, 'T341(4) データを読めないとき: 知らせて小窓を閉じる', await page.innerText('#toast'));
		await page.unroute('**/data/support-cards.json*');
		let free; const gate = new Promise((r) => { free = r; });
		await page.route('**/data/support-cards.json*', async (r) => { await gate; await r.continue(); });
		await page.click('#supBtn'); await page.click('#sheet [data-close]'); free(); await page.evaluate(() => DeckAlphaSupport.load()); await page.waitForTimeout(400);
		assert(!(await view()).sheet, 'T341(4) 読み込みの途中で閉じたら、あとから勝手に開かない', null);
		assert((await sup()).cards.length === 6, 'T341(4) 読めるようになったら、もう一度押すと出る', null);
		await ctx.close();
	});

	await block('T341(5) Deck のオススメサポ: 前からのデータとバックアップがそのまま読める', async () => {
		const { ctx, page, errors, view, sup, go } = await open();
		// 前の版の設定（supEx・supN・sup が無い）と、おかしな値
		for (const patch of [{ supEx: undefined, supN: undefined, sup: undefined }, { supEx: 'x', supN: 99, sup: null }]) {
			await page.evaluate(async (p) => { const S = __deckAlpha.S.settings; const k = Object.keys(p).length ? p : {}; ['supEx', 'supN', 'sup'].forEach((n) => { if (k[n] === undefined) delete S[n]; else S[n] = k[n]; }); await DeckAlpha.store.putMeta('settings', S); }, patch);
			await go(); const v = await sup();
			assert(v.cards.length === 6 && v.on === 'false', 'T341(5) 前の版の設定・おかしな値でも、6枚・除外なしで始まる', v);
			await page.click('#sheet [data-close]');
		}
		await sup(); await page.click('#sheet .supx'); await page.waitForSelector('#sheet [data-ex]'); await page.click('#sheet [data-on]');
		const r = await page.evaluate(async () => {
			const K = DeckAlpha, S = __deckAlpha.S, text = JSON.stringify(K.buildExport(S.doc)), p = K.parseImport(text);
			await K.store.replaceAll(p.doc); const l = await K.store.load();
			return { err: p.error || null, same: JSON.stringify(l.parents) === JSON.stringify(S.doc.parents), leak: /"sup|card-\d/.test(text), keep: (l.meta.settings.supEx || []).length, sup: !!l.meta.settings.sup };
		});
		assert(!r.err && r.same && !r.leak, 'T341(5) 書き出しの形は前と同じで、読み込むと親がそのまま戻る', r);
		assert(r.keep === 1 && r.sup, 'T341(5) 読み込んでも、この端末の除外と反映は残る', r);
		assert(errors.length === 0, 'T341(5) コンソールのエラー0', errors);
		await ctx.close();
	});
}
