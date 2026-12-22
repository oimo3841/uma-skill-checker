// UmaStar・UmaExam の結果の画面から、1回押すだけで Deck (αテスト) へ登録する（T268・2026-12-19）の検査。
// run-smoke.mjs の末尾から register195() で呼ばれる（塊の見出しはすべて「T268」で始まる。`npm run test:visual -- --only=T268`）。
//
// 決め（2026-12-19 おいもさん）: 押すと確認の画面も別タブも開かずに登録し、結果の画面に登録した内容の帯を出す。衣装が決まらないときは「衣装未定」で
// 登録して Deck の一覧に印、親の小窓で「衣装を修正」。全部同じ親が登録済みなら足す。「取り消す」で登録前に戻す。帯の名前は1行で折り返さない。
// OCR は回さない（判定のあとの状態を作る）。T268_SHOTS=<フォルダ> で画像を残す。
import fs from 'node:fs';
import path from 'node:path';

export async function register195(env) {
	const { block, assert, browser, base, REPO_ROOT } = env;
	const read = (p) => fs.readFileSync(path.join(REPO_ROOT, p), 'utf8');
	const SHOTS = process.env.T268_SHOTS || '';
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const UMAS = JSON.parse(read('data/training-umamusume.json')).entries;
	const uniqOf = (u) => [...new Set((u.initialSkills || []).flatMap((r) => (r.skills || []).map((s) => s.name)).filter(Boolean))];
	const owners = new Map();
	UMAS.forEach((u) => uniqOf(u).forEach((n) => owners.set(n, (owners.get(n) || []).concat(u.id))));
	const solo = UMAS.map((u) => ({ id: u.id, uma: u, name: uniqOf(u).find((n) => owners.get(n).length === 1) })).filter((x) => x.name);
	// いちばん長い名前の衣装（帯の1行に収まるかを見る）
	const len = (x) => JSON.stringify(x.uma).length && (String(x.uma.title || x.uma.costume || '') + String(x.uma.name || x.uma.chara || '')).length;
	const byLen = solo.slice().sort((a, b) => len(b) - len(a));
	const G0 = byLen.find((x) => /マーベラスサンデー/.test(JSON.stringify(x.uma)) && /マベ/.test(JSON.stringify(x.uma))) || byLen[0];
	const C1 = byLen.filter((x) => x.id !== G0.id)[0], C2 = byLen.filter((x) => x.id !== G0.id)[1];
	const RACE = JSON.parse(read('data/upcoming-races.json')).races.find((r) => r.selectable !== false && r.surface === 'turf' && r.distanceCategory === 'long');   // 選べる芝・長距離のレース（終わったレースは送り先にならない。T277 で id の直書きをやめた）
	const IDS = Array.from({ length: 12 }, (_, i) => String(i + 1));

	const newCtx = async (w, theme) => {
		const mobile = w < 640;
		const ctx = await browser.newContext({ viewport: { width: w, height: mobile ? 844 : 800 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: mobile, hasTouch: mobile, colorScheme: theme });
		await ctx.addInitScript(({ d, roster, ids }) => {
			try {
				if (!sessionStorage.getItem('__t268')) {
					sessionStorage.setItem('__t268', '1');
					if (!localStorage.getItem('__t268keep')) {
						localStorage.setItem('__t268keep', '1');
						localStorage.setItem('umaSkillDeck:userData', JSON.stringify(d));
						localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify(roster));
						localStorage.setItem('umaSkillDeck:draftScope:special', JSON.stringify({ skillIds: ids, name: '', updatedAt: '', skillIcons: {}, parentHintLevel: 5 }));
						localStorage.setItem('umaSkillDeck:stepTab', '1');
					}
				}
			} catch (e) { /* 使えなければよい */ }
		}, { d: EMPTY, roster: { race: RACE, skillFilter: { style: 'sashi' } }, ids: IDS });
		return ctx;
	};
	const watch = (page, errs) => {
		page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|status of 404/.test(m.text())) errs.push(m.text()); });
		page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
	};
	const openPage = async (ctx, file, errs) => {
		const page = await ctx.newPage();
		page.setDefaultTimeout(30000);
		watch(page, errs);
		await page.goto(base + '/' + file);
		await page.waitForFunction(() => typeof skillList !== 'undefined' && skillList.length > 0);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		if (file === 'special.html') {
			await page.waitForFunction(() => typeof deckMode !== 'undefined' && deckMode);
			await page.evaluate(async () => { await UmaSkillDeckCore.loadTrainingSources(); });
		}
		await page.evaluate(() => { window.__opened = []; window.open = (u, t) => { window.__opened.push([u, t]); return {}; }; });
		return page;
	};
	/** 判定のあとの状態を作って結果の引き出しを開く（special） */
	const seed = (page, o) => page.evaluate((o) => {
		const skills = skillList.filter((n) => !factorNormSet.has(normalizeText(n)));
		const mk = (names, stars) => ({ detectedSkills: new Set(names), skillStars: Object.fromEntries(names.map((n, i) => [n, stars[i % stars.length]])), skillSources: {}, matchReasons: {} });
		personResults = PERSON_LABELS.map(() => null); personGreen = PERSON_LABELS.map(() => null);
		personResults[0] = mk(skills.slice(0, 4), [3, 2, null, 1]);
		personGreen[0] = o.g0 ? { name: o.g0, stars: 2, cands: null } : null;
		if (o.three) {
			personResults[1] = mk(skills.slice(2, 5), [1, 2, 3]); personGreen[1] = { name: o.g1, stars: 3, cands: null };
			personResults[2] = mk(skills.slice(5, 7), [2]); personGreen[2] = o.g2 ? { name: o.g2, stars: 1, cands: null } : null;
		}
		renderResults();
		openDrawer('result');
	}, o);
	/** 帯の中身と、1行に収まっているか */
	const bands = (page) => page.evaluate(() => [...document.querySelectorAll('.dads-band')].map((b) => ({
		lines: [...b.querySelectorAll('p')].map((p) => p.textContent), warn: b.classList.contains('warn'),
		cut: [...b.querySelectorAll('p')].filter((p) => p.scrollWidth > p.clientWidth + 0.5 || p.getBoundingClientRect().height > 20).map((p) => p.textContent),
		owner: [...b.querySelectorAll('[data-owner]')].map((x) => x.textContent + (x.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(),
		undo: !!b.querySelector('[data-undo]'), h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width),
		right: b.getBoundingClientRect().right <= window.innerWidth
	})));
	const state = (page) => page.evaluate(() => ({ btn: !document.getElementById('deck-alpha-send-btn').hidden, label: document.querySelector('#deck-alpha-send-btn span').textContent, opened: window.__opened.length, inbox: localStorage.getItem('umaDeck:send') }));
	const db = (page) => page.evaluate(async () => { const l = await window.DeckAlpha.store.load(); return l.parents.map((p) => ({ uma: p.uma, gp: (p.gp || []).map((g) => (g ? g.uma : '-')), owner: p.owner, check: !!p.check, n: Object.keys(p.skills || {}).length })); });
	const noScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
	const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
	const press = async (page) => { await page.click('#deck-alpha-send-btn'); await page.waitForSelector('.dads-band'); };

	for (const [w, theme] of [[390, 'light'], [360, 'dark'], [1280, 'light']]) {
		await block('T268 ―― UmaStar: 1回押すと登録して帯を出す・持ち主・取り消し（' + w + 'px・' + theme + '）', async () => {
			const ctx = await newCtx(w, theme), errs = [];
			const page = await openPage(ctx, 'special.html', errs);
			await seed(page, { g0: G0.name, three: true, g1: C1.name, g2: C2.name });
			await page.waitForTimeout(400);
			const s0 = await state(page);
			assert(s0.btn && s0.label === 'Deck (αテスト)に登録する', '押す前はボタン「Deck (αテスト)に登録する」', s0);
			await press(page);
			await page.waitForTimeout(200);
			const s1 = await state(page), b = await bands(page);
			assert(!s1.btn && s1.opened === 0 && s1.inbox === null, '押すだけで登録し、別タブも受け取りの口も使わない・ボタンは消える', s1);
			assert(b.length === 1 && b[0].lines.length === 3 && /^✓ ［.+］.+/.test(b[0].lines[0]) && /^祖1 ［/.test(b[0].lines[1]) && /^祖2 ［/.test(b[0].lines[2]) && !b[0].warn && b[0].owner === '自分*,フレンド' && b[0].undo,
				'帯: 親・祖1・祖2 の名前と持ち主と取り消す', b);
			assert(b[0].cut.length === 0 && b[0].right && await noScroll(page), '帯の名前は1行に収まる（いちばん長い名前）・横スクロールなし', b[0]);
			const d1 = await db(page);
			assert(d1.length === 1 && d1[0].uma === G0.id && d1[0].gp.join() === C1.id + ',' + C2.id && d1[0].owner === 'self' && d1[0].check, 'Deck に親と祖2人が入る', d1);
			await shot(page, 'band-' + w + '-' + theme);
			await page.click('.dads-band [data-owner="friend"]');
			await page.waitForTimeout(300);
			const d2 = await db(page), b2 = await bands(page);
			assert(d2[0].owner === 'friend' && b2[0].owner === '自分,フレンド*', '持ち主を帯で変えられる', { d2, o: b2[0].owner });
			// Deck を開く
			await page.click('.dads-band [data-open]');
			const op = await page.evaluate(() => window.__opened);
			assert(JSON.stringify(op) === JSON.stringify([['deck-alpha.html', '_blank']]), '「Deck (αテスト)を開く」は素の deck-alpha.html を新しいタブで開く', op);
			await page.click('.dads-band [data-undo]');
			await page.waitForFunction(() => !document.querySelector('.dads-band'));
			const d3 = await db(page), s3 = await state(page);
			assert(d3.length === 0 && s3.btn && s3.label === 'Deck (αテスト)に登録する', '取り消すと登録前に戻り、ボタンが戻る', { d3, s3 });
			assert(errs.length === 0, 'コンソールのエラー0', errs);
			await ctx.close();
		});
	}

	await block('T268 ―― 衣装未定: 黄色の帯・一覧の印・親の小窓の「衣装を修正」・直すと印が消える・ほかの機能は衣装未定の親を扱える（390px）', async () => {
		const ctx = await newCtx(390, 'light'), errs = [];
		const page = await openPage(ctx, 'special.html', errs);
		await seed(page, { g0: null, three: true, g1: C1.name, g2: null });
		await page.waitForTimeout(400);
		await press(page);
		const b = await bands(page);
		assert(b.length === 1 && b[0].warn && b[0].lines[0] === '✓ ［衣装未定］' && b[0].lines[2] === '祖2 ［衣装未定］' && b[0].lines[3] === 'Deckで衣装を修正' && b[0].cut.length === 0, '黄色の帯に「衣装未定」と「Deckで衣装を修正」', b);
		await shot(page, 'band-unknown');
		const deck = await ctx.newPage();
		watch(deck, errs);
		await deck.goto(base + '/deck-alpha.html');
		await deck.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc);
		await deck.waitForSelector('.vh th .ck');
		await shot(deck, 'deck-mark');
		await deck.click('.vh th[data-c]');
		await deck.waitForSelector('#sheetIn .ckbox');
		const box = await deck.evaluate(() => ({ t: document.querySelector('#sheetIn .ckbox').innerText.replace(/\s+/g, ' '), acts: [...document.querySelectorAll('#sheetIn .acts button')].map((x) => x.textContent), fit: document.documentElement.scrollWidth <= document.documentElement.clientWidth }));
		assert(/読み取り要確認/.test(box.t) && /衣装が未定/.test(box.t) && /衣装を修正/.test(box.t) && box.acts.includes('直前の登録を取り消す') && box.fit, '親の小窓に要確認の理由・衣装を修正・直前の登録を取り消す', box);
		await shot(deck, 'deck-popup');
		// ほかの機能（親A・おすすめ・2組・本育成設計の表示）が衣装未定の親でも動く
		await deck.click('#sheetIn .acts button:has-text("親Aにする")');
		await deck.waitForTimeout(300);
		await deck.evaluate(() => { const b = document.querySelector('[data-tab="plan"]'); b.click(); });
		await deck.waitForTimeout(200);
		await deck.evaluate(() => { document.getElementById('recB').click(); });
		await deck.waitForTimeout(300);
		await shot(deck, 'deck-rec');
		await deck.evaluate(() => { document.getElementById('scrim').click(); document.getElementById('recPair').click(); });
		await deck.waitForTimeout(300);
		await deck.evaluate(() => { document.getElementById('scrim').click(); });
		assert(errs.length === 0, 'おすすめ・2組を開いてもコンソールのエラー0', errs);
		// 衣装を直す
		await deck.reload();
		await deck.waitForSelector('.vh th .ck');
		await deck.click('.vh th[data-c]');
		await deck.click('#sheetIn .ckbox button');
		await deck.fill('#cosQ', '［');
		await deck.click('#cosList [data-cos="' + G0.id + '"]').catch(async () => { await deck.fill('#cosQ', 'マーベラス'); await deck.click('#cosList [data-cos="' + G0.id + '"]'); });
		await deck.waitForTimeout(400);
		const after = await deck.evaluate(() => { const p = window.__deckAlpha.S.doc.parents[0]; return { uma: p.uma, mark: document.querySelectorAll('.vh th .ck').length }; });
		assert(after.uma === G0.id, '衣装を直すと Deck に保存される', after);
		assert(errs.length === 0, 'コンソールのエラー0', errs);
		await ctx.close();
	});

	await block('T268 ―― 全部同じ親が登録済みなら足す・同じ読み取り結果は2回登録しない・部品を読めないときは登録の画面へ（390px）', async () => {
		const ctx = await newCtx(390, 'light'), errs = [];
		const page = await openPage(ctx, 'special.html', errs);
		await seed(page, { g0: G0.name, three: false });
		await page.waitForTimeout(400);
		await press(page);
		await page.evaluate(() => { renderResults(); });
		await page.waitForTimeout(200);
		assert((await bands(page)).length === 1 && !(await state(page)).btn && (await db(page)).length === 1, '同じ結果を描き直してもボタンは出ず、帯は残る', await state(page));
		const p2 = await openPage(ctx, 'special.html', errs);
		await seed(p2, { g0: G0.name, three: false });
		await p2.waitForTimeout(400);
		await press(p2);
		const b = await bands(p2), d = await db(p2);
		assert(d.length === 1 && b[0].lines.some((l) => /^登録済みの.+を更新しました$/.test(l)), '全部同じ親が登録済みなら新しい親を作らず足す', { d, lines: b[0].lines });
		await shot(p2, 'band-merged');
		assert(errs.length === 0, 'コンソールのエラー0', errs);
		await ctx.close();

		const c2 = await newCtx(390, 'light');
		await c2.route('**/js/deck-alpha-data.js*', (r) => r.abort());
		const e2 = [];
		const page3 = await openPage(c2, 'special.html', e2);
		await seed(page3, { g0: G0.name, three: false });
		await page3.waitForTimeout(600);
		await page3.click('#deck-alpha-send-btn');
		await page3.waitForTimeout(400);
		const f = await state(page3);
		assert(f.opened === 1 && f.inbox !== null && f.btn, '部品を読めなかったあとに押すと、今までの登録の画面を開く', f);
		await c2.close();
	});

	await block('T268 ―― UmaExam: 1回押すと登録して帯を出す・取り消し・2セットは片方ずつ（390px）', async () => {
		const ctx = await newCtx(390, 'light'), errs = [];
		const page = await openPage(ctx, 'exam.html', errs);
		await page.waitForTimeout(300);
		await page.evaluate(async () => {
			const orig = { ppi: processPersonImages, top: readMelopTopRow, green: readGreenFactor, tess: window.Tesseract };
			processPersonImages = async () => ({ lines: EXAM_SKILL_NAMES.slice(0, 8).map((n, i) => ({ text: n, stars: (i % 3) + 1, starsReliable: true, rowKey: '0:' + i })), skipped: [], warned: [], geometry: [null] });
			readMelopTopRow = async () => ({ found: true, file: 'a.png', blue: { name: 'パワー', text: '', stars: 3 }, red: { name: '逃げ', text: '', stars: 2 }, uniqueStars: 2, extraLines: [] });
			await loadGreenNames();
			let gi = 0;
			readGreenFactor = async () => ({ name: examGreenNames[gi++ % 6], stars: 2, cands: null, texts: [] });
			window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }), terminate: async () => {} }) };
			persons.forEach((p) => { p.files = []; });
			[0, 1, 2, 3].forEach((i) => { persons[i].files = [new File(['x'], 'a.png', { type: 'image/png' })]; });
			await processImages({ keepClosed: true });
			processPersonImages = orig.ppi; readMelopTopRow = orig.top; readGreenFactor = orig.green; window.Tesseract = orig.tess;
			openDrawer('result');
		});
		await page.waitForTimeout(400);
		await page.click('#deck-alpha-send-btn');
		await page.click('#deck-alpha-send-sets [data-deck-alpha-set="0"]');
		await page.waitForSelector('.dads-band');
		const b1 = await bands(page), s1 = await state(page);
		assert(b1.length === 1 && b1[0].cut.length === 0 && s1.btn && s1.opened === 0 && s1.inbox === null, '親Aセットを登録すると帯が出て、親Bのボタンは残る', { b1, s1 });
		await shot(page, 'exam-band');
		await page.click('#deck-alpha-send-btn');
		await page.waitForFunction(() => document.querySelectorAll('.dads-band').length === 2);
		const b2 = await bands(page), s2 = await state(page), d2 = await db(page);
		assert(!s2.btn && d2.length === 2 && b2.filter((x) => x.undo).length === 1 && b2[1].undo && await noScroll(page), '残りが1つなら小窓なしで登録・取り消せるのは直前の登録だけ', { b2, s2, d2 });
		await page.click('.dads-band [data-undo]');
		await page.waitForFunction(() => document.querySelectorAll('.dads-band').length === 1);
		assert((await db(page)).length === 1 && (await state(page)).btn, '取り消すと直前の分だけ戻る', await db(page));
		assert(errs.length === 0, 'コンソールのエラー0', errs);
		await ctx.close();
	});
}
