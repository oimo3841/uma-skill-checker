// T341（2026-12-26）の検査。Deck (αテスト) の技能試験の表の「オススメサポ」。
//  (1) 版と読み込みの順・同じサイトの画像を許す・UmaExam には出さない
//  (2) 候補のカードと「埋まる数」が、UmaStar のオススメサポの計算と同じ
//  (3) 小窓 → 除外・戻す → この編成にする → 2組を探す・未所持スキル → 開き直し → 編成を空にする（360px と 1280px・ライトとダーク）
//  (4) 端の場合: 片方だけ・未所持スキルなし・全部除外・データを読めない・計算の途中で閉じる・UmaStar 用の表
//  (5) 前からのデータと、前からの形のバックアップがそのまま読める
// T430（2026-12-30）で、操作を UmaStar のオススメサポとそろえた検査を足した。
// T570（2027-01-01）: 除外の4つ（属性）を消して効率の段を足し、本育成｜因子周回の切り替えを足した。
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
				sub: t('.supset[aria-pressed="true"]'), exb: t('.supexb'), cards: [...document.querySelectorAll('#sheet .supx')].map((b) => b.dataset.x), plus: [...document.querySelectorAll('#sheet .supg')].map((e) => +/\d+/.exec(e.innerText)[0]),
				acts: [...document.querySelectorAll('#sheet .acts .btn')].map((b) => b.innerText), rows: new Set([...document.querySelectorAll('#sheet .acts .btn')].map((b) => Math.round(b.getBoundingClientRect().top))).size,
				rest: t('.supr'), sheet: !q('#sheet').hidden, dots: [...document.querySelectorAll('#vl th.ef')].filter((e) => e.innerText === '●').length, head: t('.chs'),
				over: Math.max(over(document.documentElement), q('#sheet').hidden ? 0 : over(q('#sheet'))), imgs: [...document.querySelectorAll('#sheet img')].every((i) => i.complete && i.naturalWidth > 0), ex: st.supEx || [], sup: st.sup || null };
		});
		return { ctx, page, errors, go, view };
	};
	const num = (s) => (s.match(/\d+/g) || []).map(Number);

	await block('T341(1) Deck のオススメサポ: 版・読み込みの順・画像の許可・UmaExam には出さない', async () => {
		const html = read('deck-alpha.html'), next = /data-next="([^"]+)"/.exec(html)[1].split(' ');
		const ver = (p, re) => (re.exec(read(p)) || [])[1];
		const want = ['js/support-engine.js?v=' + ver('js/support-engine.js', /SUPPORT_ENGINE_JS_VERSION = '([^']+)'/), 'js/deck-alpha-support.js?v=' + ver('js/deck-alpha-support.js', /DECK_ALPHA_SUPPORT_JS_VERSION = '([^']+)'/), 'js/deck-exam-score.js?v=' + ver('js/deck-exam-score.js', /DECK_EXAM_SCORE_JS_VERSION = '([^']+)'/), 'js/deck-alpha-train.js?v=' + ver('js/deck-alpha-train.js', /DECK_ALPHA_TRAIN_JS_VERSION = '([^']+)'/), 'js/deck-alpha-builds.js?v=' + ver('js/deck-alpha-builds.js', /DECK_ALPHA_BUILDS_JS_VERSION = '([^']+)'/), 'js/deck-alpha.js?v=' + ver('js/deck-alpha.js', /DECK_ALPHA_JS_VERSION = '([^']+)'/)];
		assert(JSON.stringify(next.slice(next.indexOf(want[0]), next.indexOf(want[0]) + want.length)) === JSON.stringify(want), 'T341(1) 探索の部品 → 計算 → 画面の順に、今の版で読む', next);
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

	/* T613（2027-01-01）: オススメサポは、本育成も因子周回も上位の組を3組ずつ比べる形。種類の絵を押すたびに1枚増える */
	/** 計算が終わって表（か「作れる組がありません」）が出るまで待つ */
	const settled = (page, box) => page.waitForFunction((box) => { const r = document.querySelector(box + ' .r3'); if (!r || r.classList.contains('busy')) return false;
		return !/計算中/.test(r.textContent.replace(/約[\d,]+/g, '')) && (!!r.querySelector('.r3-t') || !!r.querySelector('.r3-none')); }, box, { timeout: 60000 });
	/** 押したあと 350ms 待ってから計算が始まるので、少し置いてから待つ */
	const act = async (page, box, fn) => { await fn(); await page.waitForTimeout(450); await settled(page, box); };
	const openFac = async (page) => { await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.click('#sheet [data-mode="fac"]'); await settled(page, '#fcbox'); };
	const peek = (page, box) => page.evaluate((box) => {
		const D = DeckAlphaSupport, r = document.querySelector(box + ' .r3'), q = (s) => [...r.querySelectorAll(s)];
		const col = (i) => q('.r3-t tr.c').map((tr) => (tr.classList.contains('both') ? tr : tr.cells[i + 1])).filter(Boolean).map((td) => td.querySelector('.r3-c[data-v]:not(.fc-slot)')).filter(Boolean).map((b) => b.dataset.v);
		const cols = q('.r3-t tr.top .r3-col').map((_, i) => col(i));
		return { cols, types: cols.map((ids) => ids.map((id) => D.card(id).typeOrder)), charas: cols.map((ids) => new Set(ids.map((id) => D.card(id).chara)).size),
			counts: q('.fc-ty').map((b) => +b.textContent), off: q('.fc-ty').map((b) => b.disabled), kinds: (r.querySelector('.fc-kinds') || {}).value,
			n: q('.r3-t tr.top .r3-col b').map((x) => x.textContent), acts: q('.r3-acts button').map((x) => x.textContent), text: r.textContent,
			over: Math.max(document.querySelector('#sheet').scrollWidth - document.querySelector('#sheet').clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth) };
	}, box);

	for (const [w, h] of [[360, 740], [390, 844], [1100, 800]]) for (const theme of ['light', 'dark']) await block('T341(3) Deck のオススメサポ（' + w + 'px・' + theme + '）: 因子周回の種類と枚数・除外・反映・開き直し', async () => {
		const T = 'T341(3) ' + w + '/' + theme + ' ';
		const { ctx, page, errors, go, view } = await open({ w, h, theme });
		const v0 = await view(), [cov0, all] = num(v0.cov), box = '#fcbox';
		await openFac(page);
		const a = await peek(page, box);
		assert(a.cols.length === 3 && a.cols.every((c) => c.length === 6) && a.charas.every((n) => n === 6) && a.counts.join() === '0,0,0,0,0,1' && a.kinds === '5' && a.over <= 0, T + 'はじめ: 6枚の組が3つ・友人1・5種類以上・横スクロールなし', a);
		assert(a.cols.every((c) => c.includes('card-0564')) && a.types.every((t) => new Set(t).size >= 5), T + '最新シナリオの友人が入り、どの組も5種類以上', a);
		const tap = (t, k = 1) => act(page, box, async () => { for (let i = 0; i < k; i++) await page.click('#fcbox [data-fc="ty"][data-v="' + t + '"]'); });
		await tap(1, 3); await tap(4);
		const b = await peek(page, box);
		assert(b.counts.join() === '3,0,0,1,0,1' && b.kinds === '4' && b.types.length > 0 && b.types.every((t) => t.filter((x) => x === 1).length >= 3 && t.filter((x) => x === 4).length >= 1 && t.filter((x) => x === 6).length === 1), T + 'スピード3・根性1: 指定どおりの組・4種類以上に下がる', b);
		await tap(1);
		const c = await peek(page, box);
		assert(c.counts[0] === 4 && [1, 2, 4].every((i) => c.off[i]) && c.over <= 0, T + 'スピード4: 足せない種類は押せない', c);
		await tap(1);
		assert((await peek(page, box)).counts[0] === 0, T + 'もう1回で0に戻る', null);
		await tap(6);
		const d = await peek(page, box);
		assert(d.counts[5] === 0 && d.types.every((t) => !t.includes(6)), T + '友人0: 組に友人が入らない', d);
		await tap(6);
		await act(page, box, () => page.selectOption('#fcbox select[data-s="kinds"]', '3'));
		assert((await peek(page, box)).kinds === '3', T + '何種類以上を3にできる', null);
		// 除外と戻す
		const first = (await peek(page, box)).cols[0].find((id) => id !== 'card-0564');
		await act(page, box, () => page.click('#fcbox [data-fc="remove"][data-v="' + first + '"]'));
		const e = await peek(page, box);
		assert(e.cols.every((x) => !x.includes(first)) && e.text.includes('除外：'), T + '×: そのカードが外れて組み直す', e);
		await act(page, box, () => page.click('#fcbox [data-fc="unex"]'));
		// 反映とリセット
		await page.click('#fcbox [data-fc="use"]'); const v5 = await view();
		assert(!v5.sheet && v5.on === 'true' && v5.head === 'サポ' && v5.dots > 0 && v5.miss < all - cov0, T + 'この編成にする: 「サポ」の列・未所持スキルの数が減る', v5);
		await go(); await openFac(page);
		const f = await peek(page, box);
		assert(f.acts[0] === 'リセット' && f.counts.join() === '0,0,0,1,0,1' && f.kinds === '3', T + '開き直しても条件が残り、反映中の組は「リセット」', f);
		await page.click('#fcbox [data-fc="clear"]'); const v9 = await view();
		assert(v9.on === 'false' && v9.head === null && v9.cov === v0.cov && v9.sup === null, T + 'リセット: 前の表に戻る', v9);
		assert(errors.length === 0, T + 'コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T341(4) Deck のオススメサポ: 指定が6枚を超える・データを読めない・途中で閉じる', async () => {
		const { ctx, page, errors, view } = await open();
		await page.route('**/data/support-cards.json*', (r) => r.abort());
		await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.waitForFunction(() => !document.querySelector('#toast').hidden);
		assert((await page.innerText('#toast')) === 'データを読み込めませんでした' && !(await view()).sheet, 'T341(4) データを読めないとき: 知らせて小窓を閉じる', await page.innerText('#toast'));
		await page.unroute('**/data/support-cards.json*');
		let free; const gate = new Promise((r) => { free = r; });
		await page.route('**/data/support-cards.json*', async (r) => { await gate; await r.continue(); });
		await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.click('#sheet [data-close]'); free(); await page.evaluate(() => DeckAlphaSupport.load()); await page.waitForTimeout(400);
		assert(!(await view()).sheet, 'T341(4) 読み込みの途中で閉じたら、あとから勝手に開かない', null);
		await page.evaluate(() => { const S = __deckAlpha.S.settings; S.supMins = { 1: 4, 2: 3 }; });
		await openFac(page);
		assert((await peek(page, '#fcbox')).text.includes('指定が6枚を超えています。'), 'T341(4) 6枚を超える指定は、そう知らせる', await peek(page, '#fcbox'));
		await act(page, '#fcbox', () => page.click('#fcbox [data-fc="ty"][data-v="1"]'));
		assert((await peek(page, '#fcbox')).cols.length === 3, 'T341(4) 指定済みの絵を押すと0に戻り、組が出る', await peek(page, '#fcbox'));
		assert(errors.filter((e) => !/support-cards|ERR_FAILED/.test(e)).length === 0, 'T341(4) コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T341(5) Deck のオススメサポ: 前からのデータとバックアップがそのまま読める', async () => {
		const { ctx, page, errors, view, go } = await open();
		// 前の版の設定（supEx・sup が無い）と、おかしな値・使わなくなった鍵
		for (const patch of [{ supEx: undefined, sup: undefined, supN: 3, supTy: { 5: 2 } }, { supEx: 'x', sup: null, supKinds: 99, supFr: 'x', supMins: 'x' }]) {
			await page.evaluate(async (p) => { const S = __deckAlpha.S.settings; Object.assign(S, p); await DeckAlpha.store.putMeta('settings', S); }, patch);
			await go(); await openFac(page); const a = await peek(page, '#fcbox');
			assert(a.cols.length === 3 && a.cols.every((c) => c.length === 6) && a.counts.join() === '0,0,0,0,0,1' && (await view()).on === 'false', 'T341(5) 前の版の設定・おかしな値でも、はじめの指定で始まる', a);
			await page.click('#sheet [data-close]');
		}
		await openFac(page);
		const first = (await peek(page, '#fcbox')).cols[0].find((id) => id !== 'card-0564');
		await act(page, '#fcbox', () => page.click('#fcbox [data-fc="remove"][data-v="' + first + '"]'));
		await page.click('#fcbox [data-fc="use"]');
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

	await block('T591 Deck のオススメサポ: 本育成は3組ずつ比べる形・種類の指定・評価点・この編成にする（390px）', async () => {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await ctx.newPage(); const errors = [];
		page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.goto(base + '/deck-alpha.html?mode=exam'); await page.waitForFunction(() => window.__deckAlpha);
		const box = '#r3box';
		await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.waitForSelector('#sheet [data-mode]');
		await page.click('#sheet [data-mode="own"]'); await settled(page, box);
		await page.waitForFunction(() => /約[\d,]+/.test(document.querySelector('#r3box').textContent), null, { timeout: 60000 });
		const own = await peek(page, box);
		assert(own.cols.length === 3 && +own.n[0] >= +own.n[1] && own.cols.every((c) => c.length === 6) && own.counts.join() === '2,1,1,0,1,1' && own.kinds === '5' && own.over <= 0, 'T591 本育成: 数の多い順に3組・初めの枚数 2・1・1・0・1・友人1・5種類以上・横スクロールなし', own);
		assert(own.text.includes('評価点') && own.text.includes('育成ウマ娘の適性と進化スキルは近日公開予定'), 'T591 評価点の行を出す', own.text.slice(0, 200));
		// 初めは6枚ぶん指定されているので、スピードを押して0にしてから賢さを1つ足す
		await act(page, box, async () => { for (const v of ['1', '5']) await page.click('#r3box [data-r3="ty"][data-v="' + v + '"]'); });
		const w2 = await peek(page, box);
		assert(w2.counts[4] === 2 && w2.types.length > 0 && w2.types.every((t) => t.filter((x) => x === 5).length >= 2), 'T591 賢さを2枚以上入れて組み直す', w2);
		await page.click('#sheet [data-r3="use"]'); await page.waitForFunction(() => document.querySelector('#sheet').hidden);
		/* T664: 本育成が6枚そろったあとは、開き直すと因子周回で開く。本育成へ切り替えると「リセット」 */
		await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await settled(page, '#fcbox');
		await page.click('#sheet [data-mode="own"]'); await settled(page, box);
		assert((await peek(page, box)).acts[0] === 'リセット', 'T591 この編成にしたあとは「リセット」', await peek(page, box));
		assert(errors.length === 0, 'T591 コンソールのエラー0', errors);
		await ctx.close();
	});
}
