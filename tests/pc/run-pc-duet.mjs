// 新しい PC の画面で、直した不具合（番号3・9〜14・16〜18）を同じ操作でもう一度起こす検査。
// 使い方: node tests/pc/run-pc-duet.mjs [--wait] [--only=3,9]
// 画面の検査と同じロックを取る（--wait を付けると、空くまで待つ）。番号9・10・12・13 は、スマホの画面と前の画面でも1回ずつ見る。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
let lock = acquireLock('tests/pc/run-pc-duet.mjs');
for (let i = 0; !lock.ok && process.argv.includes('--wait') && i < 1400; i++) { await new Promise((r) => setTimeout(r, 5000)); lock = acquireLock('tests/pc/run-pc-duet.mjs'); }
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }

let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 400))); } };
const server = await startServer();
const browser = await chromium.launch();

/* ---- 開き方 ---- */
const VIEW = { pc: { viewport: { width: 1440, height: 900 } }, sp: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, old: { viewport: { width: 1440, height: 900 } } };
async function open(file, form = 'pc', before) {
	const ctx = await browser.newContext(Object.assign({ colorScheme: 'light' }, VIEW[form]));
	await ctx.addInitScript((f) => {
		if (sessionStorage.getItem('duet-init')) return;
		sessionStorage.setItem('duet-init', '1');
		localStorage.setItem('uma-pc:trial', 'on');
		if (f === 'sp') localStorage.setItem('uma-sp:trial', 'on');
		localStorage.setItem('uma-tools-ui', f === 'old' ? 'old' : 'new');
	}, form);
	if (before) await before(ctx);
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	const rest = (ms) => page.waitForTimeout(ms || 250);
	const root = form === 'sp' ? '#sp-root' : '#pc-root';
	const S = (q) => page.locator(root).locator(q);
	const click = async (q) => { await S(q).first().click({ timeout: 10000 }); await rest(); };
	if (form !== 'old') {
		if (file === 'deck-alpha.html' && form === 'pc') await page.waitForFunction(() => window.UmaPc?.deck?.T?.ready, null, { timeout: 150000 });
		else await page.waitForFunction((sel) => document.querySelector(sel)?.shadowRoot?.querySelector('#us-lu .lr, #us-top, .us-setb, #us-board'), root, { timeout: 150000 });
		await rest(700);
		if (file !== 'deck-alpha.html') await closeNews(page);
	} else {
		await page.waitForFunction((f) => (f ? window.__deckAlpha && window.__deckAlpha.S.doc : window.UmaSkillDeckCore && typeof deckTemplateManager !== 'undefined' && !!deckTemplateManager), file === 'deck-alpha.html', { timeout: 150000 });
		await rest(1500);
		await page.evaluate(() => { document.querySelector('#ui-notice-ok')?.click(); });
	}
	return { ctx, page, errors, rest, S, click, close: () => ctx.close() };
}

/** Deck の親を入れる。list は { uma, owner, skills } */
const seedParents = (page, list) => page.evaluate(async (list) => {
	if (window.UmaDeckSendUI) await UmaDeckSendUI.load();
	const D = DeckAlpha, doc = D.emptyDoc();
	list.forEach((x, k) => doc.parents.push({ id: 'p' + (k + 1), uma: x.uma, date: '2026-12-0' + (k + 1), no: 1, owner: x.owner || 'self', sets: x.sets || [], tags: { style: [] }, blue: ['speed', 3], red: ['turf', 2], skills: Object.fromEntries((x.skills || []).map((id) => [id, 1])), genes: {}, gp: [] }));
	doc.next = list.length + 1;
	await D.store.replaceAll(doc);
}, list);
/** 衣装の ID を、キャラが重ならない順に n 個 */
const costumes = (page, n) => page.evaluate((n) => {
	const seen = new Set(), out = [];
	for (const u of UmaSkillDeckCore.getTrainingSources().trainingUmamusume.entries) { if (seen.has(u.charaName)) continue; seen.add(u.charaName); out.push(u.id); if (out.length === n) break; }
	return out;
}, n);
/** 「＋新規」に因子周回のスキルを n 種入れて、その ID を返す */
const planSkills = (page, n) => page.evaluate(async (n) => {
	const c = UmaSkillDeckCore, B = UmaPc.bridge;
	B.sets.ops.commitAddPlan('検査', { add: c.taggedSkillPool().map((s) => s.id).filter((id) => !B.sets.ops.blockedReasonOf(id, 'filter')).slice(0, n) });
	return B.sets.getCurrent().set.skillIds.slice();
}, n);
/** 親を3人以上入れた UmaStar。friends はフレンドにする番号 */
async function starWithParents(friends = []) {
	const t = await open('special.html');
	const plan = await planSkills(t.page, 20), umas = await costumes(t.page, 4);
	await seedParents(t.page, umas.map((uma, k) => ({ uma, owner: friends.includes(k) ? 'friend' : 'self', skills: plan.filter((x, i) => i % (k + 2) === 0) })));
	await t.page.evaluate(() => UmaPc.shell.refreshAll('show'));
	await t.page.locator('#pc-root .u-parent').first().waitFor({ timeout: 30000 });
	await t.rest(700);
	return Object.assign(t, { plan, umas });
}
const chosen = (t) => t.page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('#us-sh .u-parent.on')].map((e) => e.dataset.p).sort().join(','));
const pick = async (t, k, id) => t.click(`#us-sh [data-a="ab"][data-k="${k}"][data-v="${id}"]`);
const nameSave = async (t, name) => { await t.click('[data-a="sets"]'); await t.click('#pop [data-a="rename"]'); await t.page.locator('#pc-root #us-nmi').fill(name); await t.click('[data-a="nmok"]'); await t.rest(500); };
const openSet = async (t, name) => {
	await t.click('[data-a="sets"]');
	await t.page.locator('#pc-root [data-a="loads"]').filter({ hasText: name }).first().click();
	await t.rest(500);
};

const CASES = {
	/* 3：置き換えのあとに「直前の登録を取り消す」が別の親に出ない */
	async 3() {
		/* 親の登録は、製品と同じ UmaStar から。そのあと同じ保存のまま Deck を開く */
		const t = await open('special.html');
		const backup = await t.page.evaluate(async () => {
			await UmaDeckSendUI.load();
			const cos = DeckAlpha.D.costumes.map((c) => c.id), send = UmaDeckSend;
			const { doc, settings } = await send.loadDoc();
			const ocr = { from: 'star', send: [], persons: [{ uma: cos[0], blue: ['speed', 3], red: ['turf', 2], greenStar: 1, greenCands: null, skills: {}, genes: {} }] };
			await send.apply({ doc, settings, ocr, scope: 'one', setKey: 'none', styles: [], owner: 'self', persons: ocr.persons.map((o, i) => send.prepPerson(doc, o, i)), check: false });
			const other = DeckAlpha.emptyDoc();
			[1, 2, 3].forEach((k) => other.parents.push({ id: 'p' + k, uma: cos[k * 5], date: '2026-11-0' + k, no: 1, owner: 'self', sets: [], tags: { style: [] }, blue: ['power', 2], red: null, skills: {}, genes: {}, gp: [] }));
			other.next = 4;
			return JSON.stringify(DeckAlpha.buildExport(other, settings));
		});
		await t.page.goto(server.base + '/deck-alpha.html');
		await t.page.waitForFunction(() => window.UmaPc?.deck?.T?.ready, null, { timeout: 150000 });
		await t.rest(700);
		await t.click('[data-a="data"]');
		await t.page.locator('#pc-root [data-w="file"]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
		await t.click('[data-w="rep"]');
		await t.rest(1000);
		await t.page.evaluate(() => UmaPc.deck.T.Win.parent(UmaPc.deck.T.c.M.byId.get('p1')));
		await t.rest(500);
		const n = await t.S('[data-w="del"]').count(), u = await t.S('[data-w="undo"]').count();
		check(n === 1 && u === 0, '番号3：置き換えのあと、同じ番号の親の小窓に「直前の登録を取り消す」が出ない', [n, u]);
		return t;
	},

	/* 9：別のセットで「元に戻す」を押しても失敗せず、その前の操作が戻る（新しい PC・スマホ・前の画面） */
	async 9() {
		for (const form of ['pc', 'sp', 'old']) {
			const t = await open('special.html', form);
			const name = { pc: '新しい PC の画面', sp: 'スマホの画面', old: '前の画面' }[form];
			await t.page.waitForFunction(() => typeof deckTemplateManager !== 'undefined' && !!deckTemplateManager && typeof deckRosterPanel !== 'undefined' && !!deckRosterPanel, null, { timeout: 150000 });
			await t.page.evaluate(async () => {
				await UmaSkillDeckCore.loadTrainingSources();
				const S = window.UmaPc?.bridge?.sets?.ops || deckTemplateManager.ops;
				S.addSkill(UmaSkillDeckCore.taggedSkillPool()[0].id);
				S.commitNameEdit('検査A');
			});
			await t.rest(700);
			/* ＋新規で1つ変え、検査A でも1つ変え、＋新規に戻る */
			const R = await t.page.evaluate(async () => {
				const S = window.UmaPc?.bridge?.sets?.ops || deckTemplateManager.ops, R = window.UmaPc?.bridge?.roster?.ops || deckRosterPanel.ops;
				const a = UmaSkillDeckCore.getTemplates()[0].templateId, umas = UmaSkillDeckCore.getTrainingSources().trainingUmamusume.entries;
				const wait = () => new Promise((r) => setTimeout(r, 400));
				S.selectSet(''); await wait();
				R.setUma(umas[0].id, { undo: true }); await wait();
				S.selectSet(a); await wait();
				R.setUma(umas[5].id, { undo: true }); await wait();
				S.selectSet(''); await wait();
				return { a, u0: umas[0].id };
			});
			const draft = () => t.page.evaluate(() => (window.UmaPc?.bridge?.roster || deckRosterPanel).getRoster().umaId || '');
			const toasts = [];
			await t.page.exposeFunction('duetToast', (s) => toasts.push(s));
			await t.page.evaluate(() => new MutationObserver(() => {
				const all = [document.body].concat([...document.querySelectorAll('#pc-root,#sp-root')].map((h) => h.shadowRoot).filter(Boolean));
				all.forEach((r) => { if ((r.textContent || '').includes('元に戻せませんでした')) window.duetToast('失敗'); });
			}).observe(document.documentElement, { subtree: true, childList: true, characterData: true }));
			await t.page.evaluate(() => [...document.querySelectorAll('#pc-root,#sp-root')].forEach((h) => new MutationObserver(() => { if (h.shadowRoot.textContent.includes('元に戻せませんでした')) window.duetToast('失敗'); }).observe(h.shadowRoot, { subtree: true, childList: true, characterData: true })));
			const before = await draft();
			const press = async () => { if (form === 'old') await t.page.evaluate(() => UmaSkillDeckCore.performUndo()); else { const b = t.S('[data-a="undo"]').first(); if (await b.isEnabled()) await b.click(); } await t.rest(500); };
			await press();
			check(before === R.u0 && (await draft()) === '' && !toasts.length, `番号9（${name}）：別のセットの操作を飛ばして、開いているセットの操作が戻る`, [before, await draft(), toasts.length]);
			await t.page.evaluate((a) => (window.UmaPc?.bridge?.sets?.ops || deckTemplateManager.ops).selectSet(a), R.a);
			await t.rest(500);
			const had = await draft();
			await press();
			check(had !== '' && (await draft()) === '' && !toasts.length, `番号9（${name}）：そのセットを開けば、その操作も戻せる`, [had, await draft(), toasts.length]);
			await t.close();
		}
	},

	/* 10：前の画面と行き来しても、新しい画面で選んだ親A・親B が残る */
	async 10() {
		const t = await open('deck-alpha.html', 'old');
		const cos = await t.page.evaluate(() => DeckAlpha.D.costumes.map((c) => c.id));
		await seedParents(t.page, [0, 5, 10].map((i) => ({ uma: cos[i] })));
		await t.page.reload();
		await t.page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc.parents.length === 3, null, { timeout: 150000 });
		await t.page.evaluate(() => { window.__deckAlpha.S.A = 'p1'; window.__deckAlpha.renderAll(); });
		await t.rest(700);
		const toggle = async () => { await t.page.locator('#pc-switch button').click(); await t.rest(2000); };
		await toggle();
		await t.page.waitForFunction(() => window.UmaPc?.deck?.T?.ready, null, { timeout: 150000 });
		await t.rest(700);
		await t.page.evaluate(() => { const T = UmaPc.deck.T; T.pick('A', 'p2'); T.pick('B', 'p3'); });
		await t.rest(1000);
		await toggle();
		const old = await t.page.evaluate(() => [window.__deckAlpha.S.A, window.__deckAlpha.S.B]);
		check(old[0] === 'p2' && old[1] === 'p3', '番号10：前の画面に切り替えると、新しい画面で選んだ親A・親B が出る', old);
		await toggle();
		const now = await t.page.evaluate(() => [UmaPc.deck.T.c.S.A, UmaPc.deck.T.c.S.B]);
		check(now[0] === 'p2' && now[1] === 'p3', '番号10：新しい画面に戻っても、選んだ親A・親B が残る', now);
		return t;
	},

	/* 11：終わったレースのセットを含むバックアップを読み込むと、その場で終了レースに移る */
	async 11() {
		const t = await open('deck-alpha.html');
		const backup = await t.page.evaluate(async () => {
			const K = DeckAlpha, doc = K.emptyDoc(), race = [...K.RACES.values()][0];
			const set = K.newRaceSet(Object.assign({}, race, { id: 'duet-ended' }));
			set.skills[K.D.skills[0].id] = 1; set.sends = 1;
			doc.sets.push(set);
			doc.parents.push({ id: 'p1', uma: K.D.costumes[0].id, date: '2026-11-01', no: 1, owner: 'self', sets: [set.id], tags: { style: [] }, blue: null, red: null, skills: {}, genes: {}, gp: [] });
			doc.next = 2;
			return JSON.stringify(K.buildExport(doc, {}));
		});
		await t.click('[data-a="data"]');
		await t.page.locator('#pc-root [data-w="file"]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
		await t.click('[data-w="rep"]');
		await t.rest(1500);
		const sets = await t.page.evaluate(() => UmaPc.deck.T.c.doc.parents[0].sets);
		await t.click('[data-a="sets"]');
		const text = await t.page.locator('#pc-root').evaluate((h) => h.shadowRoot.textContent);
		check(sets.length === 1 && sets[0].startsWith('arc:') && text.includes('終了レース'), '番号11：読み込んだ直後に、セットの一覧に終了レースが出る', [sets, text.includes('終了レース')]);
		return t;
	},

	/* 12：名前を付けて保存・複製しても、選んでいた親A・親B が残る（前の画面とスマホの画面には親を選ぶ所が無いので、保存だけを見る） */
	async 12() {
		const t = await starWithParents();
		await pick(t, 'A', 'p1'); await pick(t, 'B', 'p2');
		await nameSave(t, '検査A');
		check((await chosen(t)) === 'p1,p2', '番号12：名前を付けて保存しても、親A・親B が残る', await chosen(t));
		await t.click('[data-a="sets"]'); await t.click('[data-a="dup"]'); await t.rest(700);
		check((await chosen(t)) === 'p1,p2', '番号12：複製しても、親A・親B が残る', await chosen(t));
		await openSet(t, '＋新規');
		check((await chosen(t)) === '', '番号12：「＋新規」には前の親が残らない', await chosen(t));
		await t.close();
		await otherSave('番号12');
	},

	/* 13：育成ウマ娘を親と同じキャラにすると、その親は計算に入らない */
	async 13() {
		const t = await starWithParents();
		await pick(t, 'A', 'p1'); await pick(t, 'B', 'p2');
		const head = () => t.page.evaluate(() => UmaPc.shell.root.querySelector('.u-pairshead .who')?.textContent || '');
		const was = await head();
		await t.click('[data-a="uma"]');
		await t.page.evaluate((id) => UmaPc.bridge.roster.ops.setUma(id, { undo: true }), t.umas[0]);
		await t.rest(900);
		const now = await head(), on = await chosen(t);
		check(/^A/.test(was) && !/^A/.test(now) && /B/.test(now) && on === 'p2', '番号13：同じキャラになった親A は、選びからも合計からも外れる', [was, now, on]);
		await t.page.evaluate((id) => UmaPc.bridge.roster.ops.setUma(id, { undo: true }), t.umas[3]);
		await t.rest(900);
		check((await chosen(t)) === 'p1,p2', '番号13：育成ウマ娘を変え直すと、親A が戻る', await chosen(t));
		return t;
	},

	/* 14：「フレンド」を切ると、組の候補にもフレンドが出ない */
	async 14() {
		const t = await starWithParents([0, 1]);
		const pairs = () => t.page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('#us-sh .pp')].map((e) => e.dataset.v.split('|')));
		const all = await pairs();
		check(all.length > 0 && !all.some((x) => x.includes('p1') && x.includes('p2')), '番号14：フレンド2人の組は出ない', all);
		await t.click('#us-sh [data-a="fr"]');
		const L = await pairs();
		check(L.length > 0 && !L.some((x) => x.includes('p1') || x.includes('p2')), '番号14：「フレンド」を切ると、組の候補にフレンドが出ない', L);
		return t;
	},

	/* 16：「フレンド」を切ったとき、人数はどこも今並べている親で数える */
	async 16() {
		const t = await starWithParents([0, 1]);
		await t.click('#us-sh [data-a="fr"]');
		const head = await t.page.evaluate(() => UmaPc.shell.root.querySelector('#us-sh h2 small').textContent);
		await t.click('#us-sh [data-a="heat"]');
		const heat = await t.page.evaluate(() => UmaPc.shell.root.querySelector('#us-ov h2').textContent);
		await t.click('[data-a="ovc"]');
		/* 4人全員が持つスキル（plan の先頭）。小窓の人数と、盤の行の人数 */
		const id = t.plan[0];
		const row = await t.page.evaluate((id) => { const q = UmaPc.shell.root.querySelector(`#us-board .nm[data-v="${id}"]`)?.closest('.u-row'); return q ? ([...q.querySelectorAll('span.lab')].map((e) => e.textContent).find((x) => /^\d+人$/.test(x)) || '').replace('人', '') : null; }, id);
		await t.click(`#us-board .nm[data-v="${id}"]`);
		const pop = await t.page.evaluate(() => (UmaPc.shell.root.textContent.match(/(\d+)人の親/) || [])[1]);
		check(head === '2人' && /親\s*2人/.test(heat) && row === '2' && pop === '2', '番号16：見出し・表・盤の行・スキルの小窓の人数が、どれもフレンドを除いた数', [head, heat, row, pop]);
		return t;
	},

	/* 17：読めなかった★は、照合結果の表の「計」でも★1と数える */
	async 17() {
		const t = await open('special.html');
		await t.page.locator('#pc-root #rail [data-id="still"]').click();
		await t.rest(700);
		await t.page.evaluate(() => {
			window.resultSkillList = () => ['検査のスキル'];
			window.starsFor = (k) => (k === 0 ? null : 2);
			window.activePersonIndexes = () => [0, 1];
			// eslint-disable-next-line no-undef
			personResults[0] = {}; personResults[1] = {};
			document.body.appendChild(document.createElement('i'));
		});
		await t.rest(900);
		/* 「表」のボタンには撮り方の絵が重なることがあるので、押した扱いにする */
		await t.page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('.imp button')].find((b) => b.textContent === '表' && b.closest('[role="group"], .u-seg')).click());
		await t.rest(500);
		const sum = await t.S('.imp-t td.sum').allTextContents(), cells = await t.S('.imp-t td.q').count();
		check(sum.join() === '3' && cells === 1, '番号17：「?」と★2の「計」は3', [sum, cells]);
		return t;
	},

	/* 18：UmaExam の表で共有コードから親を足すと、その親が表に出る（共有コードは Deck の前の画面とスマホの画面の機能） */
	async 18() {
		let uma = '';
		const t = await open('deck-alpha.html', 'old', async (ctx) => {
			await ctx.route('**/js/share-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.UMA_SHARE_API = "/api/p";' }));
			await ctx.route('**/api/p/**', (r) => {
				const person = { uma, blue: ['speed', 3], red: ['turf', 2], green: 1, skills: {}, genes: {} };
				return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ d: { p: person, gp: [Object.assign({}, person, { uma: null }), Object.assign({}, person, { uma: null })] } }) });
			});
		});
		uma = await t.page.evaluate(() => DeckAlpha.D.costumes[0].id);
		await t.page.evaluate(() => window.__deckAlpha.switchMode('exam'));
		await t.rest(700);
		/* 技能試験の親が0人の表には角のボタンが無いので、親の引き出しの「親を追加」を押す */
		await t.page.evaluate(() => document.querySelector('#shareAddBtn').click());
		await t.page.locator('#shareCode').fill('ABCDEFGH');
		await t.page.locator('#shareCode').press('Enter');
		await t.rest(700);
		if (!(await t.page.locator('[data-put]').count())) await t.page.locator('#sheetIn button').filter({ hasText: /^開く$/ }).click();
		await t.page.locator('[data-put]').click();
		await t.rest(2000);
		const r = await t.page.evaluate(() => { const S = window.__deckAlpha.S; return { n: S.doc.parents.length, mode: S.mode, shown: S.doc.parents.filter((p) => S.mode === 'exam' ? DeckAlpha.inExamTable(S.doc, p) : p.from !== 'exam').length }; });
		check(r.n === 1 && r.shown === 1, '番号18：足した親が、今見ている表に出る', r);
		return t;
	},
};

/** 番号12・13 の「同じ操作を、親を選ぶ所が無い画面でも」。名前を付けて保存して、中身が残ることを見る */
async function otherSave(label) {
	for (const form of ['sp', 'old']) {
		const t = await open('special.html', form);
		const r = await t.page.evaluate(async () => {
			await UmaSkillDeckCore.loadTrainingSources();
			const c = UmaSkillDeckCore, S = window.UmaPc?.bridge?.sets?.ops || deckTemplateManager.ops, R = window.UmaPc?.bridge?.roster?.ops || deckRosterPanel.ops;
			const uma = c.getTrainingSources().trainingUmamusume.entries[0].id, id = c.taggedSkillPool()[0].id, wait = () => new Promise((x) => setTimeout(x, 400));
			R.setUma(uma); S.addSkill(id); await wait();
			S.commitNameEdit('検査S'); await wait();
			const t = c.getTemplates()[0], cur = (window.UmaPc?.bridge?.roster || deckRosterPanel).getRoster();
			return { saved: !!t && t.skillIds.includes(id), uma: cur.umaId === uma };
		});
		check(r.saved && r.uma && !t.errors.length, `${label}（${form === 'sp' ? 'スマホの画面' : '前の画面'}）：名前を付けて保存しても、中身が残る（親を選ぶ所は無い）`, [r, t.errors.slice(0, 2)]);
		await t.close();
	}
}

try {
	for (const [n, run] of Object.entries(CASES)) {
		if (only.length && !only.includes(n)) continue;
		let t = null;
		try { t = await run(); } catch (e) { check(false, `番号${n}：検査が最後まで進む`, String(e.message || e).split('\n').slice(0, 3)); }
		if (t) { check(t.errors.length === 0, `番号${n}：ページのエラーが無い`, t.errors.slice(0, 2)); await t.close(); }
		for (const c of browser.contexts()) await c.close();
	}
} finally {
	await browser.close(); await server.close(); lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
