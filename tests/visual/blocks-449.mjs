// T449（2026-12-30）の検査。読めた因子を全部親に残す・②が空でも読む・照合結果の表を戻す。
//  (1) Deck の中核: 読んだ範囲（read）と、読んだ範囲が違う同じ親の見分け（迷うときは同じにしない）
//  (2) 登録: UmaStar → UmaExam の順に登録しても1人・技能試験の表に出る親・前からある親（read なし）は変わらない・控えのファイル
//  (3) UmaStar: ②の外の因子も送る・②を変えると表を数え直す・②が空でも読む・読み直しても表が残る
//  (4) UmaExam: 読み直しても表が残る
// 実物の読みでの数の比べは、この検査では見ない（OCR が要る）。スキル名は書かない（データから引く）。
// run-smoke.mjs の末尾から register449() で呼ばれる（`npm run test:visual -- --only=T449`）。
import { reloadReady } from './lib/page-ready.mjs';

export async function register449({ block, assert, browser, base, openPage, USER_DATA, TEMPLATE_ID }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const openReg = async () => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
		const page = await ctx.newPage();
		const errs = [];
		page.on('pageerror', (e) => errs.push(String(e)));
		await page.goto(base + '/deck-alpha-register.html');
		await page.waitForFunction(() => window.DeckAlpha && window.UmaDeckSend, null, { timeout: 15000 });
		return { ctx, page, errs };
	};

	await block('T449(1) 読んだ範囲と、読んだ範囲が違う同じ親の見分け', async () => {
		const { ctx, page, errs } = await openReg();
		const r = await page.evaluate(() => {
			const K = window.DeckAlpha;
			const uma = K.D.costumes[0].id, uma2 = K.D.costumes[1].id;
			const read = (ids, sheet) => Object.assign({ v: 1, ids }, sheet ? { sheet: true } : {});
			const base = { uma, blue: ['speed', 3], red: ['turf', 2], green: 2, genes: {} };
			const p = Object.assign({ id: 'p1', gp: [], sheet: { X: 2 } }, base, { skills: { 1: 2, 2: 1, 3: 3 }, read: read('1-10', true) });
			const a = Object.assign({}, base, { skills: { 1: 2, 2: 1, 3: 3, 20: 2 }, sheet: { X: 2 }, read: read('1-10 20-30', true) });
			const ex = (da, dp) => { const c = K.matchCandidates({ parents: [Object.assign({}, p, dp || {})] }, Object.assign({}, a, da || {}))[0]; return !!(c && c.exact); };
			const old = { read: undefined, sheet: undefined };
			return {
				was: [K.wasRead(p, '5'), K.wasRead(p, '11'), K.wasRead(p, 'ex-0005'), K.wasRead({}, '5'), K.wasRead({ read: read('ap-turf ex-0003-0005') }, 'ap-turf'), K.wasRead({ read: read('ap-turf ex-0003-0005') }, 'ex-0004')],
				join: K.joinRead(read('1-3'), read('1-3 ap-turf', true)),
				same: ex(),
				no: { star: ex({ skills: { 1: 1, 2: 1, 3: 3, 20: 2 } }), lack: ex({ skills: { 1: 2, 2: 1, 20: 2 } }), more: ex({ skills: { 1: 2, 2: 1, 3: 3, 4: 1 } }), sheet: ex({ sheet: {} }), sheetStar: ex({ sheet: { X: 1 } }),
					blue: ex({ blue: ['speed', 2] }), blueNull: ex({ blue: null }), greenUnknown: ex({ green: -1 }), noRead: ex({ read: undefined }), uma: ex({ uma: uma2 }) },
				old: ex(null, old), oldFew: ex(null, Object.assign({ skills: { 1: 2, 2: 1 } }, old)),
				oldGp: ex({ gpUma: [uma, uma2] }, Object.assign({ skills: { 1: 2 }, gp: [{ uma: uma2 }, { uma }] }, old)),
				gpDiff: ex({ gpUma: [uma, uma] }, { gp: [{ uma: uma2 }, { uma }] })
			};
		});
		assert(JSON.stringify(r.was) === JSON.stringify([true, null, null, null, true, true]), 'T449(1) 範囲に入っている id だけ「読んだ」。前からある親は「分からない」', r.was);
		assert(r.join.sheet === true && /1-3/.test(r.join.ids) && /ap-turf/.test(r.join.ids), 'T449(1) 2回の範囲を合わせる', r.join);
		assert(r.same === true, 'T449(1) 読んだ範囲だけが違う同じ親は1人', r.same);
		assert(Object.values(r.no).every((v) => v === false), 'T449(1) ★の食い違い・読んだのに無い・因子や衣装が違う・分からないものがある → まとめない', r.no);
		assert(r.old === true && r.oldFew === false && r.oldGp === true, 'T449(1) 前からある親は、★まで同じ因子が3つ以上あるか祖の衣装が同じときだけ', { old: r.old, few: r.oldFew, gp: r.oldGp });
		assert(r.gpDiff === false, 'T449(1) 祖の衣装が違えばまとめない', r.gpDiff);
		assert(errs.length === 0, 'T449(1) エラー0', errs);
		await ctx.close();
	});

	await block('T449(2) UmaStar と UmaExam の登録が1人にまとまり、前からある親は変わらない', async () => {
		const { ctx, page, errs } = await openReg();
		const r = await page.evaluate(async () => {
			const K = window.DeckAlpha, S = window.UmaDeckSend;
			const uma = K.D.costumes.find((c) => c.uniq.length), others = K.D.costumes.filter((c) => c.uniq.length).slice(1, 4);
			const old = { id: 'p1', uma: others[2].id, date: '2026-10-11', no: 1, owner: 'self', sets: ['exam'], tags: { style: [] }, gp: [], green: 2, blue: ['speed', 3], red: ['turf', 2], skills: { 1: 2 }, genes: {} };
			const oldStar = Object.assign({}, old, { id: 'p2', no: 2, sets: [], uma: others[1].id });
			await K.store.replaceAll(Object.assign(K.emptyDoc(), { next: 3, parents: [old, oldStar] }));
			const green = (c) => [c.uniq[0], 2];
			const person = (c, skills, ids, sheet) => ({ uma: c.id, green: green(c), greenCands: null, blue: ['speed', 3], red: ['turf', 2], skills, genes: {}, sheet, read: ids ? { v: 1, ids, sheet: true } : null, img: null });
			const json = (from, ids, send, extra) => ({ format: 'uma-deck-send', v: 1, sentAt: new Date().toISOString(), from, race: null, style: null, owner: 'self', send,
				persons: [person(uma, Object.assign({ 1: 2, 2: 1, 3: 3 }, extra), ids, { X: 1 }), person(others[0], { 1: 1 }, ids, {}), person(others[1], { 2: 2 }, ids, {})] });
			const load = async () => { const d = await S.loadDoc(); const doc = d.doc || d; return doc; };
			const out = {};
			await S.register(json('star', '1-10', ['1']));
			let doc = await load();
			out.first = { n: doc.parents.length, skills: doc.parents[2] && doc.parents[2].skills, read: doc.parents[2] && doc.parents[2].read, sheet: doc.parents[2] && doc.parents[2].sheet, exam: !!doc.exam };
			await S.register(json('exam', '1-30', ['1', '2', '20'], { 20: 1 }));
			doc = await load();
			const p = doc.parents[2];
			out.second = { n: doc.parents.length, skills: p.skills, read: p.read, sets: p.sets };
			out.inExam = doc.parents.map((x) => K.inExamTable(doc, x));
			out.oldSame = JSON.stringify(doc.parents[0]) === JSON.stringify(old) && JSON.stringify(doc.parents[1]) === JSON.stringify(oldStar);
			return out;
		});
		assert(r.first.n === 3 && Object.keys(r.first.skills).length === 3 && r.first.read.ids === '1-10' && r.first.sheet.X === 1, 'T449(2) UmaStar から、②の外の因子・読んだ範囲も残る', r.first);
		assert(r.second.n === 3 && r.second.skills['20'] === 1 && r.second.sets.includes('exam') && /1-30/.test(r.second.read.ids), 'T449(2) UmaExam から同じ親を登録しても1人のまま、足りない因子が足される', r.second);
		assert(JSON.stringify(r.inExam) === '[true,false,true]', 'T449(2) 技能試験の表に出るのは、技能試験の親と、全部読んだ親。前からある UmaStar の親は出さない', r.inExam);
		assert(r.oldSame, 'T449(2) 前からある親は1字も変わらない', r.oldSame);
		assert(errs.length === 0, 'T449(2) エラー0', errs);
		await ctx.close();
	});

	/** 偽の OCR で processImages を通す。lines … 人ごとの [名前, ★] */
	const fakeOcr = (page, lines) => page.evaluate(async (lines) => {
		processPersonImages = async (w, files, label) => { const i = PERSON_LABELS.indexOf(label); return { lines: lines[i < 0 ? 0 : i].map(([text, stars], k) => ({ text, stars, starsReliable: stars > 0, rowKey: '0:' + k, x: 0, y: k })), skipped: [], warned: [], geometry: [null] }; };
		readGreenFactor = async () => null;
		if (typeof readTopBlueRed === 'function') readTopBlueRed = async () => ({ blue: { name: 'スピード', text: '', stars: 3 }, red: { name: '芝', text: '', stars: 2 }, extraLines: [] });
		else readMelopTopRow = async () => ({ blue: { name: 'スピード', text: '', stars: 3 }, red: { name: '芝', text: '', stars: 2 }, lines: [], extraLines: [] });
		window.UmaOcrPool = null;
		window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }), terminate: async () => {} }) };
		const c = document.createElement('canvas'); c.width = 60; c.height = 130; c.getContext('2d').fillRect(0, 0, 20, 20);
		const blob = await new Promise((r) => c.toBlob(r));
		if (!persons.some((p) => p.files.length)) lines.forEach((_, i) => addPersonFiles(i, [new File([blob], 'p' + i + '.png', { type: 'image/png' })]));
		return processImages({ keepClosed: true, quiet: true });
	}, lines);
	const table = (page) => page.evaluate(() => ({ rows: [...document.querySelectorAll('#result-tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), shown: !document.getElementById('result-wrap').classList.contains('hidden'),
		names: [...document.querySelectorAll('#result-tbody tr td:first-child')].map((t) => t.getAttribute('title') || t.textContent.trim()), total: (document.getElementById('stat-total') || {}).textContent, note: document.getElementById('result-stale-note') && !document.getElementById('result-stale-note').hidden ? document.getElementById('result-stale-note').textContent : '' }));

	await block('T449(3) UmaStar: ②の外も残す・②を変えると数え直す・②が空でも読む・読み直しても表が残る', async () => {
		const { ctx, page, errors } = await openPage(browser, base, 'special.html', { width: 390, height: 800 });
		await page.evaluate((id) => { if (uiNoticeOpen) closeUiNotice(); deckTemplateManager.openEditor(id); }, TEMPLATE_ID);
		await page.waitForFunction(() => skillOnlyList.length > 0);
		const pick = await page.evaluate(() => {
			const inSet = new Set(skillOnlyList);
			const all = UmaSkillDeckCore.getMasterSkills();
			return { a: all.filter((e) => inSet.has(e.name)).slice(0, 2).map((e) => [e.name, e.id]), b: all.filter((e) => !inSet.has(e.name) && !/[◎○×]/.test(e.name)).slice(0, 2).map((e) => [e.name, e.id]) };
		});
		const lines = [[[pick.a[0][0], 2], [pick.b[0][0], 3], [pick.b[1][0], 1]]];
		assert(await fakeOcr(page, lines) === true, 'T449(3) 偽の OCR が通る', null);
		let t = await table(page);
		assert(t.names.includes(pick.a[0][0]) && !t.names.includes(pick.b[0][0]), 'T449(3) 表に出すのは今までどおり②のスキルだけ', t.names);
		const sent = await page.evaluate(() => buildDeckAlphaSend(0).persons[0]);
		assert(sent.skills[pick.a[0][1]] === 2 && sent.skills[pick.b[0][1]] === 3 && sent.skills[pick.b[1][1]] === 1 && sent.read && sent.read.v === 1, 'T449(3) Deck には②の外の因子と、読んだ範囲も送る', sent);
		// ②を入れ替える
		await page.evaluate(({ id, ids }) => { UmaSkillDeckCore.getUserData().templates.find((x) => x.templateId === id).skillIds = ids; deckTemplateManager.openEditor(id); }, { id: TEMPLATE_ID, ids: [pick.b[0][1], pick.a[1][1]] });
		t = await table(page);
		assert(t.names.includes(pick.b[0][0]) && !t.names.includes(pick.a[0][0]) && t.total === '2', 'T449(3) ②を変えると、OCR をやり直さずに表が変わる', t);
		assert(t.note === '', 'T449(3) 結合画像が無ければ、表の上の1行は出ない', t.note);
		// ②を空にする
		await page.evaluate((id) => { UmaSkillDeckCore.getUserData().templates.find((x) => x.templateId === id).skillIds = []; deckTemplateManager.openEditor(id); }, TEMPLATE_ID);
		t = await table(page);
		assert([pick.a[0][0], pick.b[0][0], pick.b[1][0]].every((n) => t.names.includes(n)) && t.total === '3', 'T449(3) ②が空のときは、読めたスキルを全部並べる', t);
		assert(await page.evaluate(() => { const b = document.getElementById('process-stitch-btn'); return !b.disabled && b.innerText.trim() === 'OCR処理＋画像結合を開始する'; }), 'T449(3) ②が空でもボタンを押せる', null);
		assert(await fakeOcr(page, lines) === true, 'T449(3) ②が空でも読み取れる', null);
		let now = await table(page);
		assert(JSON.stringify(now.rows) === JSON.stringify(t.rows), 'T449(3) ②が空で読んだ表も同じ', now.rows);
		// 読み直し（openPage が保存データを入れ直すので、②は先に元の中身へ戻しておく）
		await page.evaluate(({ id, ids }) => { UmaSkillDeckCore.getUserData().templates.find((x) => x.templateId === id).skillIds = ids; deckTemplateManager.openEditor(id); }, { id: TEMPLATE_ID, ids: USER_DATA.templates.find((x) => x.templateId === TEMPLATE_ID).skillIds });
		now = await table(page);
		await page.waitForFunction(async () => !!(await loadLastResult()));
		const send1 = await page.evaluate(() => { const j = buildDeckAlphaSend(0); delete j.sentAt; return JSON.stringify(j); });
		await reloadReady(page);
		await page.waitForFunction(() => personResults.some(Boolean));
		const back = await table(page);
		assert(back.shown && JSON.stringify(back.rows) === JSON.stringify(now.rows) && back.total === now.total, 'T449(3) 読み直しても同じ表が出る', back);
		assert(await page.evaluate(() => { const j = buildDeckAlphaSend(0); delete j.sentAt; return JSON.stringify(j); }) === send1, 'T449(3) 読み直しても、Deck に送る中身は同じ', null);
		const st = await page.evaluate(() => ({ drawer: openDrawerKey, unseen: fabUnseen.result, files: persons.reduce((s, p) => s + p.files.length, 0), deck: !!window.UmaDeckSend }));
		assert(!st.drawer && !st.unseen && st.files === 0 && !st.deck, 'T449(3) 引き出しは勝手に開かない・新着の印を付けない・画像は戻さない・Deck の部品はまだ読まない', st);
		await page.evaluate(() => openDrawer('result'));
		await page.waitForFunction(() => !!window.UmaDeckSend, null, { timeout: 15000 });
		assert(await page.locator('#deck-alpha-send, [id*="deck-alpha-send"]').first().isVisible(), 'T449(3) 引き出しを開くと「Deck に登録する」が出る', null);
		assert(jsErrors(errors).length === 0, 'T449(3) エラー0', jsErrors(errors));
		await ctx.close();
	});

	await block('T449(4) UmaExam: 読み直しても照合結果の表と「Deck に登録する」が残る', async () => {
		const { ctx, page, errors } = await openPage(browser, base, 'exam.html', { width: 390, height: 800 });
		await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); });
		const pick = await page.evaluate(() => skillOnlyList.filter((n) => !/[◎○×]/.test(n)).slice(0, 3));
		assert(await fakeOcr(page, [[[pick[0], 2], [pick[1], 3]], [[pick[2], 1]]]) === true, 'T449(4) 偽の OCR が通る', null);
		const now = await table(page);
		assert(now.shown && now.rows.length > 0, 'T449(4) 表が出る', now.rows.length);
		await page.waitForFunction(async () => !!(await loadLastResult()));
		const send = () => page.evaluate(() => { const j = buildDeckAlphaSend(0); delete j.sentAt; return JSON.stringify(j); });
		const send1 = await send();
		await reloadReady(page);
		await page.waitForFunction(() => personResults.some(Boolean));
		const back = await table(page);
		assert(back.shown && JSON.stringify(back.rows) === JSON.stringify(now.rows) && back.total === now.total, 'T449(4) 読み直しても同じ表が出る', back.rows.slice(0, 5));
		assert(await send() === send1, 'T449(4) 読み直しても、Deck に送る中身は同じ', null);
		// 版の違う控え・壊れた控えは使わない
		await page.evaluate(() => lastResultTx('readwrite', (s) => s.put({ v: 999 }, PAGE_KEY)));
		await reloadReady(page);
		await page.waitForTimeout(500);
		assert(!(await table(page)).shown, 'T449(4) 形の違う控えは使わず、何も無い画面で開く', null);
		assert(jsErrors(errors).length === 0, 'T449(4) エラー0', jsErrors(errors));
		await ctx.close();
	});
}
