// T341（2026-12-26）の検査。Deck (αテスト) の技能試験の表の「オススメサポ」。
//  (1) 版と読み込みの順・同じサイトの画像を許す・UmaExam には出さない
//  (2) 候補のカードと「埋まる数」が、UmaStar のオススメサポの計算と同じ
//  (3) 小窓 → 除外・戻す → 表に反映 → 2組を探す・未所持スキル → 開き直し → 反映をやめる（360px と 1280px・ライトとダーク）
//  (4) 端の場合: 片方だけ・未所持スキルなし・全部除外・データを読めない・計算の途中で閉じる・UmaStar 用の表
//  (5) 前からのデータと、前からの形のバックアップがそのまま読める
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
		const view = () => page.evaluate(() => {
			const q = (s) => document.querySelector(s), t = (s) => (q(s) ? q(s).innerText : null), st = window.__deckAlpha.S.settings;
			const over = (el) => el.scrollWidth - el.clientWidth;
			return { btn: q('#supBtn').getClientRects().length > 0, on: q('#supBtn').getAttribute('aria-pressed'), cov: t('#cov').replace(/\s+/g, ''), miss: +((/未所持スキル(\d+)種/.exec(t('#miss')) || [])[1] ?? -1),
				sub: t('.suph .sub'), cards: [...document.querySelectorAll('#sheet .supx')].map((b) => b.dataset.x), plus: [...document.querySelectorAll('#sheet .supg')].map((e) => +/\d+/.exec(e.innerText)[0]),
				acts: [...document.querySelectorAll('#sheet .acts .btn')].map((b) => b.innerText), rows: new Set([...document.querySelectorAll('#sheet .acts .btn')].map((b) => Math.round(b.getBoundingClientRect().top))).size,
				rest: t('.supr'), sheet: !q('#sheet').hidden, dots: [...document.querySelectorAll('#vl th.ef')].filter((e) => e.innerText === '●').length, head: t('.chs'),
				over: Math.max(over(document.documentElement), q('#sheet').hidden ? 0 : over(q('#sheet'))), imgs: [...document.querySelectorAll('#sheet img')].every((i) => i.complete && i.naturalWidth > 0), ex: st.supEx || [], sup: st.sup || null };
		});
		const sup = async () => { await page.click('#supBtn'); await page.waitForSelector('#supN'); await page.waitForFunction(() => [...document.querySelectorAll('#sheet img')].every((i) => i.complete)); return view(); };
		const again = async (act) => { await page.evaluate(() => { document.querySelector('#supN').dataset.old = '1'; }); await act(); await page.waitForSelector('#supN:not([data-old])'); return view(); };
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
		assert(v1.acts.join() === '表に反映,閉じる' && v1.rows === 1 && v1.over <= 0, T + '小窓: ボタンは1段・横スクロールなし', v1);
		// 除外と戻す
		const v2 = await again(() => page.click('#sheet .supx'));
		assert(!v2.cards.includes(v1.cards[0]) && v2.ex.join() === v1.cards[0] && num(v2.sub)[0] <= g1 && v2.acts[0] === '除外中 1枚', T + '×: そのカードが外れて組み直す', v2);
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
		assert(v7.acts.join() === '除外中 1枚,反映をやめる,閉じる' && JSON.stringify(v7.cards) === JSON.stringify(v4.cards), T + '反映中の組を開くと「反映をやめる」だけが出る', v7);
		const v8 = await again(() => page.click('#sheet .supx'));
		assert(v8.acts.join() === '除外中 2枚,反映をやめる,表に反映,閉じる' && v8.rows === 1 && v8.over <= 0, T + '反映中と違う組: 4つのボタンが1段に入る', v8);
		await page.click('#sheet [data-off]'); const v9 = await view();
		assert(v9.on === 'false' && v9.head === null && v9.cov === v0.cov && v9.miss === v0.miss && v9.sup === null, T + '反映をやめる: 前の表に戻る', v9);
		assert(errors.length === 0, T + 'コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T341(4) Deck のオススメサポ: 片方だけ・未所持なし・全部除外・UmaStar 用の表', async () => {
		const full = [...FOUR.slice(0, 2), parent(2, () => true)];
		const { ctx, page, errors, go, view, sup, again } = await open({ families: full, A: 'p1', B: '' });
		const a = await sup();
		assert(a.cards.length === 6 && num(a.sub)[1] === a.miss, 'T341(4) 親Aだけ: 小窓が出る', a);
		await page.click('#sheet [data-close]');
		await go('p1', 'p3'); const b = await sup();
		assert(b.sub.replace(/\s+/g, '') === '0/0種効率0.0' && b.cards.length === 0 && b.acts.join() === '閉じる' && b.rest === null, 'T341(4) 未所持スキルが無い: 0種と出て、反映は出ない', b);
		await page.click('#sheet [data-close]');
		await page.click('#clearSel'); await go('p1', ''); await sup();
		await page.evaluate(() => { __deckAlpha.S.settings.supEx = DeckAlphaSupport.candidates(); });
		const c = await again(() => page.selectOption('#supN', '5'));
		assert(c.cards.length === 0 && num(c.sub)[0] === 0 && !c.acts.includes('表に反映') && c.acts[0] === '除外中 ' + c.ex.length + '枚' && num(/残り\d+/.exec(c.rest)[0])[0] + num(/サポカ外\d+/.exec(c.rest)[0])[0] === c.miss, 'T341(4) 全部除外: 0枚でも壊れず、残りとサポカ外に分かれる', { ...c, ex: c.ex.length });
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
			return { err: p.error || null, same: JSON.stringify(l.parents) === JSON.stringify(S.doc.parents), leak: /supEx|"sup"|supN|card-\d/.test(text), keep: (l.meta.settings.supEx || []).length, sup: !!l.meta.settings.sup };
		});
		assert(!r.err && r.same && !r.leak, 'T341(5) 書き出しの形は前と同じで、読み込むと親がそのまま戻る', r);
		assert(r.keep === 1 && r.sup, 'T341(5) 読み込んでも、この端末の除外と反映は残る', r);
		assert(errors.length === 0, 'T341(5) コンソールのエラー0', errors);
		await ctx.close();
	});
}
