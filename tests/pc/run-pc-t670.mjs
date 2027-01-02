// T670 で直した不具合（番号1〜8。5 は duet-move.test.mjs）を、同じ操作でもう一度起こす検査。新しい PC の画面・スマホの画面・前の画面で見る。
// 使い方: node tests/pc/run-pc-t670.mjs [--wait] [--only=1,2]
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
let lock = acquireLock('tests/pc/run-pc-t670.mjs');
for (let i = 0; !lock.ok && process.argv.includes('--wait') && i < 1400; i++) { await new Promise((r) => setTimeout(r, 5000)); lock = acquireLock('tests/pc/run-pc-t670.mjs'); }
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }

let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const server = await startServer();
const browser = await chromium.launch();
const FORM = { pc: '新しい PC の画面', sp: 'スマホの新しい画面', old: '前の画面', narrow: '前の画面の幅390' };
const VIEW = { pc: { viewport: { width: 1440, height: 900 } }, old: { viewport: { width: 1440, height: 900 } } };
VIEW.sp = VIEW.narrow = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function newCtx(form, view) {
	const ctx = await browser.newContext(Object.assign({ colorScheme: 'light' }, VIEW[form], view));
	await ctx.addInitScript((f) => {
		if (localStorage.getItem('t670-init')) return;
		localStorage.setItem('t670-init', '1');
		if (f === 'sp') localStorage.setItem('uma-sp:trial', 'on');
		localStorage.setItem('uma-pc:trial', 'on');
		localStorage.setItem('uma-tools-ui', f === 'pc' || f === 'sp' ? 'new' : 'old');
	}, form);
	return ctx;
}
async function ready(page, file, form) {
	const fresh = form === 'pc' || form === 'sp', root = form === 'sp' ? '#sp-root' : '#pc-root';
	if (file.startsWith('deck-alpha')) await page.waitForFunction((n) => (n ? window.UmaPc?.deck?.T?.ready : window.__deckAlpha && window.__deckAlpha.S.doc), fresh, { timeout: 90000 });
	else {
		if (fresh) await page.waitForFunction((s) => document.querySelector(s)?.shadowRoot?.querySelector('#us-lu .lr, #us-top, .us-setb, #us-board'), root, { timeout: 90000 });
		await page.waitForFunction(() => window.UmaSkillDeckCore && typeof deckTemplateManager !== 'undefined' && !!deckTemplateManager && typeof deckRosterPanel !== 'undefined' && !!deckRosterPanel, null, { timeout: 90000 });
		await page.evaluate(() => UmaSkillDeckCore.loadTrainingSources());
		if (fresh) await closeNews(page); else await page.evaluate(() => { document.querySelector('#ui-notice-ok')?.click(); });
	}
	await page.waitForTimeout(700);
}
async function open(file, form = 'pc', o = {}) {
	const ctx = o.ctx || await newCtx(form, o.view), page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	await ready(page, file, form);
	const rest = (ms) => page.waitForTimeout(ms || 300), root = form === 'sp' ? '#sp-root' : '#pc-root';
	const S = (q) => page.locator(root).locator(q);
	return { ctx, page, errors, rest, S, form, click: async (q) => { await S(q).first().click({ timeout: 10000 }); await rest(); }, go: async (f) => { await page.goto(server.base + '/' + f); await ready(page, f, form); } };
}

/* ---- 番号1：置き換え ---- */
const PAR = 'uma-pc:umastar.par.';
/** 今の親4人と、置き換えるバックアップ。p1＝バックアップの p2（中身が同じ）、p2＝印が同じで中身を直した p4、p3＝いない、p4＝番号も中身も同じでない。バックアップの p1・p3 は別の親 */
const seedSwap = (page) => page.evaluate(async () => {
	if (window.UmaDeckSendUI) await UmaDeckSendUI.load();
	const D = DeckAlpha, cos = D.D.costumes, by = new Map(); cos.forEach((c) => { if (!by.has(c.chara)) by.set(c.chara, c.id); });
	const u = [...by.values()], P = (id, k, skills, mark) => Object.assign({ id, uma: u[k], date: '2026-12-0' + id.slice(1), no: 1, owner: 'self', sets: [], tags: { style: [] }, blue: ['speed', 3], red: ['turf', 2], skills: skills || {}, genes: {}, gp: [] }, mark ? { mark } : {});
	const sk = [...D.SK.keys()][0], now = D.emptyDoc(), back = D.emptyDoc();
	now.parents = [P('p1', 0), P('p2', 1, { [sk]: 2 }, { id: 'm2', at: '2026-12-10T00:00:00.000Z' }), P('p3', 2), P('p4', 3)]; now.next = 5;
	back.parents = [P('p1', 5), P('p2', 0), P('p3', 6), P('p4', 1, {}, { id: 'm2', at: '2026-12-01T00:00:00.000Z' })]; back.next = 5;
	await D.store.replaceAll(now);
	return JSON.stringify(D.buildExport(back, D.DEFAULT_SETTINGS));
});
const PICKS = { new: { A: 'p1', B: 'p3', basis: 'real' }, tplA: { A: 'p4', B: 'p2', basis: 'plan' }, tplB: { A: 'p3', B: null, basis: 'real' }, tplC: null };
const putPicks = (page) => page.evaluate(([P, v]) => Object.keys(v).forEach((k) => localStorage.setItem(P + k, JSON.stringify(v[k]))), [PAR, PICKS]);
const getPicks = (page) => page.evaluate(([P, ks]) => Object.fromEntries(ks.map((k) => [k, JSON.parse(localStorage.getItem(P + k))])), [PAR, Object.keys(PICKS)]);
const ab = (x) => Object.keys(PICKS).map((k) => (x[k] ? (x[k].A || '-') + (x[k].B || '-') : '無')).join(' ');
async function putBackup(t, text, how) {
	const file = { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) };
	if (t.form === 'pc') {
		await t.click('[data-a="data"]');
		await t.S('[data-w="file"]').setInputFiles(file);
		await t.click(how === 'add' ? '[data-w="add"]' : '[data-w="rep"]');
	} else {
		await t.page.locator('#importFile').setInputFiles(file);
		await t.page.locator(how === 'add' ? '#sheetIn [data-add]' : '#sheetIn [data-rep]').click();
	}
	await t.rest(1000);
}
const undoToast = async (t) => { await (t.form === 'pc' ? t.S('button:text-is("元に戻す")').last() : t.page.locator('button:text-is("元に戻す"):visible').last()).click({ timeout: 5000 }); await t.rest(1000); };

/* ---- 番号2：別のセット ---- */
const ops = "(window.UmaPc?.bridge?.sets?.ops || deckTemplateManager.ops)";
const OPS = {
	貼り付け: (x) => x.S.addFound('paste', x.free.slice(0, 3)),
	脚質オススメ: (x) => x.S.commitAddPlan('検査', { add: x.free.slice(0, 2) }),
	スキルを1つ足す: (x) => x.S.addSkill(x.free[0]),
	スキルを1つ外す: (x) => x.S.removeSkillFromEditing(x.have[0]),
	スキルをリセット: (x) => x.S.clearEditingSkills(),
	継承固有: (x) => x.S.setInheritedUnique('count', 2, { undo: true }),
	共通スキルのヒントLv: (x) => x.S.setParentHintLevel(3, { undo: true }),
	使えるPt: (x) => x.S.setUsablePt(4321),
	オススメサポの追加: (x) => x.S.addOutside({ cardIds: [], skillIds: x.free.slice(0, 2) }),
};
async function case2(form) {
	const t = await open('special.html', form === 'narrow' ? 'narrow' : form), L = FORM[form];
	await t.page.evaluate('window.__t670 = { S: ' + ops + ', run: { ' + Object.entries(OPS).map(([k, f]) => JSON.stringify(k) + ': ' + f).join(', ') + ' } }; 0');
	const r = await t.page.evaluate(async () => {
		const S = window.__t670.S, list = Object.entries(window.__t670.run), c = UmaSkillDeckCore, wait = (ms) => new Promise((x) => setTimeout(x, ms || 60));
		const pool = c.taggedSkillPool().map((s) => s.id).filter((id) => !S.blockedReasonOf(id, 'filter'));
		const all = () => JSON.stringify([c.getTemplates().map((x) => { const y = Object.assign({}, x); delete y.updatedAt; return y; }), Object.assign(JSON.parse(localStorage.getItem('umaSkillDeck:draftScope:special')) || {}, { updatedAt: 0 })]);
		S.commitAddPlan('検査', { add: pool.slice(0, 4) }); S.commitNameEdit('検査A'); await wait();
		S.resetDraft(); S.commitAddPlan('検査', { add: pool.slice(4, 7) }); S.commitNameEdit('検査B'); await wait();
		S.selectSet(''); S.resetDraft(); S.commitAddPlan('検査', { add: pool.slice(7, 9) }); await wait();
		const [a, b] = ['検査A', '検査B'].map((n) => c.getTemplates().find((x) => x.name === n).templateId), out = [];
		for (const [name, act] of list) for (const [from, to] of [[a, b], [a, ''], ['', a]]) {
			c.clearUndo(); S.selectSet(from); await wait();
			const cur = (from ? c.getTemplates().find((x) => x.templateId === from) : JSON.parse(localStorage.getItem('umaSkillDeck:draftScope:special'))), have = cur.skillIds.slice();
			const before = all();
			act({ S, have, free: pool.slice(20, 40) }); await wait();
			const after = all(), n0 = c.undoCount();
			S.selectSet(to); await wait();
			const n1 = c.undoCount(), done1 = c.performUndo(), other = all() === after;
			if (!other) { out.push([name, from === '' ? '下書き' : 'A', to === '' ? '下書き' : to === b ? 'B' : 'A', '別のセットが変わった', n0, n1, done1]); S.selectSet(from); continue; }
			S.selectSet(from); await wait();
			const n2 = c.undoCount(), done2 = c.performUndo();
			if (!(before !== after && n0 === 1 && n1 === 0 && !done1 && n2 === 1 && done2 && all() === before)) out.push([name, from === '' ? '下書き' : 'A', '数か戻りが違う', before !== after, n0, n1, done1, n2, done2, all() === before]);
		}
		/* 貼り付けのあとリセットして別のセットを開くと、失敗の知らせが出続けない。セットの削除は、どのセットからでも戻せる */
		c.clearUndo(); S.selectSet(a); S.addFound('paste', pool.slice(20, 23)); S.clearEditingSkills(); S.selectSet(b); await wait();
		const stuck = [c.undoCount(), c.performUndo()];
		c.clearUndo(); S.deleteTemplate(a); S.selectSet(b); await wait();
		const del = c.performUndo() && c.getTemplates().some((x) => x.templateId === a);
		/* 「＋新規」を空にしたあと、空にする前の操作が残って失敗し続けない */
		c.clearUndo(); S.selectSet(''); S.addSkill(pool[30]); S.resetDraft(); await wait();
		return { out, stuck, del, left: c.undoCount() };
	});
	check(r.out.length === 0, `番号2（${L}）：別のセットを開いているあいだは変わらず、元のセットを開けば戻せる（${Object.keys(OPS).length}つの操作×3通り）`, r.out);
	check(r.stuck[0] === 0 && !r.stuck[1], `番号2（${L}）：貼り付け→リセット→別のセットで、元に戻す対象が無い`, r.stuck);
	check(r.del, `番号2（${L}）：セットの削除は、別のセットを開いていても戻せる`);
	check(r.left === 0, `番号2（${L}）：「＋新規」を空にしたあと、戻せない操作が残らない`, r.left);
	return t;
}

/* ---- 番号8：スマホ幅の Deck のオススメサポ ---- */
async function case8(w, mode) {
	const t = await open('deck-alpha.html?mode=exam', 'narrow', { view: { viewport: { width: w, height: 844 } } }), p = t.page, L = `番号8（幅${w}・${mode === 'own' ? '本育成' : '因子周回'}）`;
	const box = mode === 'own' ? '#r3box' : '#fcbox', at = mode === 'own' ? 'data-r3' : 'data-fc';
	const settle = async () => { await t.rest(500); await p.waitForFunction((b) => { const r = document.querySelector(b + ' .r3'); return r && !/計算中/.test(r.textContent) && (r.querySelector('.r3-t') || r.querySelector('.r3-none')); }, box, { timeout: 60000 }); };
	const openIt = async () => { await p.click('#supBtn'); await p.click('#sheet [data-rec]'); await p.waitForSelector('#sheet [data-mode]'); const m = p.locator(`#sheet [data-mode="${mode}"]`); if (await m.getAttribute('aria-pressed') !== 'true') { await m.click(); await p.waitForSelector(box); } await settle(); };
	const acts = () => p.evaluate((b) => { const a = document.querySelector(b + ' .r3-acts'); return a ? { t: [...a.querySelectorAll('button')].map((x) => x.textContent.trim()), over: [...a.querySelectorAll('button')].some((x) => x.scrollWidth > x.clientWidth + 1) || a.scrollWidth > a.clientWidth + 1 || a.getBoundingClientRect().right > innerWidth, rows: new Set([...a.querySelectorAll('button')].map((x) => Math.round(x.getBoundingClientRect().top))).size } : null; }, box);
	const cards = () => p.evaluate((m) => { const S = window.__deckAlpha.S; return m === 'own' ? ((S.doc.builds.exam || {}).cards || []).filter(Boolean).length : S.settings.sup ? S.settings.sup.cards.length : 0; }, mode);
	await openIt();
	const a0 = await acts();
	check(!a0.t.includes('リセット'), L + '：何も入っていないときは「リセット」が無い', a0);
	await p.click(`${box} [${at}="use"]`); await t.rest(700);
	if (await p.evaluate((b) => document.querySelector('#sheet').hidden || !document.querySelector(b), box)) await openIt();
	check((await cards()) === 6 && (await acts()).t.join() === 'リセット,スキル ▾', L + '：入れた組を見ているあいだは、前と同じ', [await cards(), await acts()]);
	await p.click(`${box} tr.top .r3-col[data-v="1"]`); await settle();
	const a2 = await acts();
	check(a2.t.join() === 'リセット,この編成にする,スキル ▾' && !a2.over && a2.rows === 1, L + '：別の組を見ているあいだも「リセット」が出て、1行に収まる', a2);
	if (process.env.T670_SHOT) await p.screenshot({ path: `${process.env.T670_SHOT}/t670-8-${mode}-${w}.png` });
	if (a2.t.includes('リセット')) { await p.click(`${box} [${at}="clear"]`); await t.rest(700); check((await cards()) === 0, L + '：押すと、入っているサポカが全部外れる', await cards()); }
	return t;
}

const CASES = {
	/* 1：置き換えても、UmaStar で選んだ親が別の親にならない */
	async 1() {
		for (const form of ['pc', 'old', 'narrow']) {
			const t = await open('deck-alpha.html', form), L = `番号1（${FORM[form]}）`;
			const text = await seedSwap(t.page); await putPicks(t.page); await t.go('deck-alpha.html');
			await putBackup(t, text);
			const a = await getPicks(t.page);
			check(ab(a) === 'p2- -p4 -- 無' && a.new.basis === 'real' && a.tplB.basis === 'plan', L + '：同じ親には番号を付け替え、いない親だけを外す', a);
			await undoToast(t);
			check(JSON.stringify(await getPicks(t.page)) === JSON.stringify(PICKS), L + '：置き換えを元に戻すと、選び方も元に戻る', await getPicks(t.page));
			/* 置き換えたあとに選び直した分は、元に戻しても同じ親のまま */
			await putBackup(t, text);
			await t.page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ A: 'p4', B: 'p1', basis: 'real' })), PAR + 'new');
			await undoToast(t);
			const c = await getPicks(t.page);
			check(ab(c) === 'p2- p4p2 p3- 無', L + '：置き換えたあとに選び直した分も、元に戻したあと同じ親を指す', c);
			check(t.errors.length === 0, L + '：ページのエラーが無い', t.errors.slice(0, 2));
			await t.ctx.close();
		}
		/* UmaStar を開いたまま、別のタブで置き換える */
		const t = await open('special.html'), text = await seedSwap(t.page);
		await t.page.evaluate(() => { UmaPc.bridge.sets.ops.commitAddPlan('検査', { add: UmaSkillDeckCore.taggedSkillPool().slice(0, 5).map((s) => s.id) }); UmaPc.shell.refreshAll('show'); });
		await t.S('.u-parent').first().waitFor({ timeout: 30000 }); await t.rest(700);
		const pick = (id) => t.click(`#us-sh [data-a="ab"][data-k="A"][data-v="${id}"]`), cur = () => t.page.evaluate((k) => (JSON.parse(localStorage.getItem(k)) || {}).A, PAR + 'new');
		await pick('p3'); await pick('p1');
		const d = await open('deck-alpha.html', 'pc', { ctx: t.ctx });
		await putBackup(d, text); await t.rest(1200);
		const on = () => t.page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('#us-sh .u-parent.on')].map((e) => e.dataset.p).join());
		check((await cur()) === 'p2' && (await on()) === 'p2', '番号1（UmaStar を開いたまま）：同じ親が選ばれたまま', [await cur(), await on()]);
		await t.page.evaluate(() => UmaSkillDeckCore.performUndo()); await t.rest(500);
		check((await cur()) === 'p2', '番号1（UmaStar を開いたまま）：「元に戻す」で、いなくなった親の番号の別の親にならない', await cur());
		await pick('p4'); await t.page.evaluate(() => UmaSkillDeckCore.performUndo()); await t.rest(500);
		check((await cur()) === 'p2', '番号1（UmaStar を開いたまま）：置き換えたあとの選び直しは「元に戻す」で戻る', await cur());
		t.errors.push(...d.errors);
		return t;
	},

	async 2() {
		let t = null;
		for (const form of ['pc', 'sp', 'narrow']) { if (t) { check(t.errors.length === 0, '番号2：ページのエラーが無い', t.errors.slice(0, 2)); await t.ctx.close(); } t = await case2(form); }
		return t;
	},

	/* 3：「今のデータに足す」のあと、直前の登録の取り消しで、足した一覧が消えない */
	async 3() {
		let t = null;
		for (const form of ['pc', 'narrow']) {
			if (t) await t.ctx.close();
			t = await open('deck-alpha.html', form);
			const text = await t.page.evaluate(async () => {
				const D = DeckAlpha, sk = [...D.SK.keys()], doc = D.emptyDoc(), back = D.emptyDoc(), P = (id, k) => ({ id, uma: D.D.costumes[k].id, date: '2026-12-01', no: 1, owner: 'self', sets: [], tags: { style: [] }, blue: null, red: null, skills: {}, genes: {}, gp: [] });
				doc.parents = [P('p1', 0)]; doc.next = 2; doc.none = Object.assign(D.newNoneList(), { skills: { [sk[0]]: 1 }, sends: 1 });
				back.parents = [P('p1', 9)]; back.next = 2; back.none = Object.assign(D.newNoneList(), { skills: { [sk[1]]: 1, [sk[2]]: 1 }, sends: 1 });
				await D.store.replaceAll(doc);
				await D.store.putMeta(D.UNDO_KEY, { id: 'u1', at: Date.now(), added: ['p1'], before: [], lists: [{ key: 'none', prev: null }], settings: {} });
				return JSON.stringify(D.buildExport(back, D.DEFAULT_SETTINGS));
			});
			await t.go('deck-alpha.html');
			await putBackup(t, text, 'add');
			const r = await t.page.evaluate(async () => { const D = DeckAlpha, u = await D.lastUndo(), ok = u ? await D.undoLast('u1') : false; const d = D.assemble(await D.store.load()); return { undo: !!u, ok, n: Object.keys((d.none || { skills: {} }).skills).length, p: d.parents.length }; });
			check(!r.undo && r.n === 3 && r.p === 2, `番号3（${FORM[form]}）：足したあとは「直前の登録を取り消す」が無く、足した一覧が残る`, r);
			const shown = await t.page.evaluate((pc) => { if (!pc) return window.__deckAlpha.S.undo || null; return UmaPc.deck.T.undoRec || null; }, form === 'pc');
			check(!shown, `番号3（${FORM[form]}）：画面が持つ控えも消えている`, shown);
		}
		return t;
	},

	/* 4：終わったレースの付け替えを、登録や持ち主の変更の側がしても、サポカの編成が一緒に移る */
	async 4() {
		const t = await open('special.html');
		const seed = () => t.page.evaluate(async () => {
			await UmaDeckSendUI.load();
			const D = DeckAlpha, doc = D.emptyDoc(), race = { id: 'owatta', name: '検査', surface: 'turf', distanceCategory: 'mile', date: '2026-01-01' }, set = D.newRaceSet(race);
			doc.sets.push(set); set.sends = 1;
			doc.parents.push({ id: 'p1', uma: D.D.costumes[0].id, date: '2026-12-01', no: 1, owner: 'self', sets: [set.id], tags: { style: [] }, blue: null, red: null, skills: {}, genes: {}, gp: [] }); doc.next = 2;
			doc.builds = D.cleanBuilds({ sets: { [set.id]: { uma: D.D.costumes[0].id, own: [], fac: [], cards: [] } } });
			await D.store.replaceAll(doc);
			return [set.id, Object.keys(doc.builds.sets)];
		});
		const look = () => t.page.evaluate(async () => { const d = DeckAlpha.assemble(await DeckAlpha.store.load()); return { builds: Object.keys(d.builds.sets), sets: d.sets.map((s) => s.id), owner: d.parents[0].owner, p: d.parents[0].sets }; });
		const s0 = await seed();
		check(s0[1].length === 1, '番号4：（準備）終わったレースにサポカの編成がある', s0);
		await t.page.evaluate(() => UmaDeckSend.setOwner('p1', 'friend'));
		const a = await look();
		check(a.owner === 'friend' && a.builds.join() === 'arc:mile' && a.sets.join() === 'arc:mile', '番号4：持ち主を変えたとき、編成も終了レースへ移る', a);
		await seed();
		await t.page.goto(server.base + '/deck-alpha-register.html'); await t.page.waitForFunction(() => window.__deckAlphaRegister, null, { timeout: 60000 }); await t.rest(500);
		const b = await look();
		check(b.builds.join() === 'arc:mile' && b.sets.join() === 'arc:mile', '番号4：登録の画面を開いたときも、編成が終了レースへ移る', b);
		return t;
	},

	/* 6：別の編成で決めた枚数で、6枚を超えない */
	async 6() {
		const t = await open('special.html');
		const r = await t.page.evaluate(async () => {
			const c = UmaSkillDeckCore, O = c.outside, X = c.screen, S = UmaPc.bridge.sets.ops, R = UmaPc.bridge.roster.ops, wait = () => new Promise((x) => setTimeout(x, 300));
			const cards = c.getTrainingSources().supportCard.entries.map((e) => X.findCard(e.id)).filter(Boolean), guts = cards.find((k) => k.typeOrder === 4).id;
			const sum = (o) => { const m = Object.values(o.typeMin).reduce((a, b) => a + b, 0); return o.pinned.length + m + (o.friend && !o.pinned.some((id) => X.findCard(id).typeOrder === 6) ? 1 : 0); };
			const raw = (n) => (c.getUserData().rosters.find((x) => x.rosterId === (c.getTemplates().find((y) => y.name === n) || {}).baseRosterId) || {}).outsideOptions || {};
			const uma = c.getTrainingSources().trainingUmamusume.entries[0].id;
			for (const n of ['検査A', '検査B']) { S.selectSet(''); S.resetDraft(); R.setUma(uma); await wait(); S.commitNameEdit(n); await wait(); }
			const id = (n) => c.getTemplates().find((x) => x.name === n).templateId;
			S.selectSet(id('検査B')); await wait(); O.setOptions({ pinned: [guts] }); await wait();
			const b0 = O.getOptions();
			S.selectSet(id('検査A')); await wait(); O.setOptions({ typeMin: { 1: 3, 3: 2 }, friend: 1 }); await wait();
			const a1 = O.getOptions();
			S.selectSet(id('検査B')); await wait(); const b1 = O.getOptions();
			/* 枚数に関わらない変更で、借りた枚数を B の保存に写さない */
			O.setOptions({ kinds: 3 }); await wait(); const rawB = raw('検査B');
			O.setOptions({ pinned: [] }); await wait(); const b2 = O.getOptions(), rawB2 = raw('検査B');
			/* B で自分で決めた枚数が6枚を超えるときは、そのまま（知らせが出る） */
			O.setOptions({ typeMin: { 1: 4, 2: 2 }, friend: 1 }); O.setOptions({ pinned: [guts] }); await wait(); const b3 = O.getOptions();
			return { b0: sum(b0), a1: [sum(a1), a1.typeMin], b1: [sum(b1), b1.typeMin, b1.pinned.length], rawB, b2: b2.typeMin, rawB2, b3: [sum(b3), b3.typeMin] };
		});
		check(r.a1[0] === 6 && r.b1[0] <= 6, '番号6（因子周回）：別の編成で決めた枚数と、選んであるサポカを足して6枚を超えるときは、その枚数を使わない', r);
		check(!('typeMin' in r.rawB) && !('typeMin' in r.rawB2), '番号6（因子周回）：ほかの変更で、別の編成の枚数を保存に写さない', [r.rawB, r.rawB2]);
		check(JSON.stringify(r.b2) === '{"1":3,"3":2}', '番号6（因子周回）：収まるときは、残した枚数を使う', r.b2);
		check(JSON.stringify(r.b3[1]) === '{"1":4,"2":2}', '番号6（因子周回）：その編成で決めた枚数は、超えていてもそのまま', r.b3);
		return t;
	},
	/* 6 と同じ働き：本育成のオススメサポ */
	async '6b'() {
		const t = await open('special.html', 'narrow'), p = t.page;
		const ids = await p.evaluate(async () => {
			const c = UmaSkillDeckCore, S = deckTemplateManager.ops, R = deckRosterPanel.ops, X = c.screen, wait = () => new Promise((x) => setTimeout(x, 300));
			const umas = c.getTrainingSources().trainingUmamusume.entries;
			for (const n of ['検査A', '検査B']) { S.selectSet(''); S.resetDraft(); R.setUma(umas[0].id); await wait(); S.commitNameEdit(n); await wait(); }
			return ['検査A', '検査B'].map((n) => c.getTemplates().find((x) => x.name === n).templateId);
		});
		const settle = async () => { await t.rest(600); await p.waitForFunction(() => { const r = document.querySelector('.mr-sheet .r3'); return r && !/計算中/.test(r.textContent) && (r.querySelector('.r3-t') || r.querySelector('.r3-none')); }, null, { timeout: 120000 }); };
		const openOwn = async (id) => { await p.evaluate((x) => deckTemplateManager.ops.selectSet(x), id); await t.rest(500); await p.evaluate(() => UmaMainRecommend.openSheet(deckRosterPanel, { core: UmaSkillDeckCore, toast() {} })); await settle(); };
		const close = async () => { await p.click('.mr-sheet [data-mr="close"]'); await t.rest(400); };
		const look = () => p.evaluate(() => ({ none: (document.querySelector('.mr-sheet .r3-none') || {}).textContent || '', n: [1, 2, 3, 4, 5, 6].map((k) => +document.querySelector(`.mr-sheet [data-mr="type"][data-v="${k}"] b`).textContent) }));
		const press = async (q) => { await p.click('.mr-sheet ' + q); await settle(); };
		/* B：根性のサポカを必ず入れる */
		await openOwn(ids[1]);
		for (const k of [1, 2, 3, 5]) for (let i = 0; i < 6 && (await look()).n[k - 1]; i++) await p.click(`.mr-sheet [data-mr="type"][data-v="${k}"]`);
		await p.click('.mr-sheet [data-mr="type"][data-v="4"]'); await settle();
		const guts = await p.evaluate(() => [...document.querySelectorAll('.mr-sheet [data-mr="card"]')].map((b) => b.dataset.v).find((id) => UmaSkillDeckCore.screen.findCard(id).typeOrder === 4));
		await press(`[data-mr="card"][data-v="${guts}"]`); await press(`[data-mr="must"][data-v="${guts}"]`);
		await close();
		/* A：スピード3・パワー2・友人1（合計6） */
		await openOwn(ids[0]);
		await p.click('.mr-sheet [data-mr="type"][data-v="4"]');
		for (let i = 0; i < 8 && (await look()).n[3]; i++) await p.click('.mr-sheet [data-mr="type"][data-v="4"]');
		for (let i = 0; i < 3; i++) await p.click('.mr-sheet [data-mr="type"][data-v="1"]');
		for (let i = 0; i < 2; i++) await p.click('.mr-sheet [data-mr="type"][data-v="3"]');
		await settle();
		const a = await look(); await close();
		await openOwn(ids[1]);
		const b = await look();
		check(a.n.join() === '3,0,2,0,0,1' && !a.none && !b.none, '番号6（本育成）：別の編成で決めた枚数のせいで「指定が6枚を超えています」にならない', [a, b]);
		await press(`[data-mr="unmust"][data-v="${guts}"]`);
		check((await look()).n.join() === '3,0,2,0,0,1', '番号6（本育成）：収まるようになったら、残した枚数を使う', await look());
		return t;
	},

	/* 7：本育成のオススメサポのスキル名に、カーソルを合わせると内容が出る */
	async 7() {
		const t = await open('special.html', 'old'), p = t.page;
		await p.evaluate(async () => { deckRosterPanel.ops.setUma(UmaSkillDeckCore.getTrainingSources().trainingUmamusume.entries[0].id); await new Promise((x) => setTimeout(x, 400)); UmaMainRecommend.openSheet(deckRosterPanel, { core: UmaSkillDeckCore, toast() {} }); });
		await p.waitForSelector('.mr-sheet .r3-t', { timeout: 120000 }); await t.rest(800);
		await p.click('.mr-sheet [data-mr="open"]'); await t.rest(300);
		const s = p.locator('.mr-sheet [data-mr="skill"]').first(); await s.scrollIntoViewIfNeeded(); await s.hover(); await t.rest(900);
		const r = await p.evaluate(() => { const e = document.querySelector('#us-tip'); return { shown: !!e && !e.hidden, text: e ? e.textContent.slice(0, 80) : '', name: document.querySelector('.mr-sheet [data-mr="skill"] span').textContent }; });
		check(r.shown && /\d Pt$/.test(r.text), '番号7：スキル名に合わせると、内容が出る', r);
		return t;
	},

	async 8() {
		let t = null;
		for (const w of [390, 360]) for (const m of ['fac', 'own']) { if (t) { check(t.errors.length === 0, '番号8：ページのエラーが無い', t.errors.slice(0, 2)); await t.ctx.close(); } t = await case8(w, m); }
		return t;
	},
};

try {
	for (const [n, run] of Object.entries(CASES)) {
		if (only.length && !only.includes(n)) continue;
		let t = null;
		try { t = await run(); } catch (e) { check(false, `番号${n}：検査が最後まで進む`, String(e.stack || e).split('\n').slice(0, 5)); }
		if (t) check(t.errors.length === 0, `番号${n}：ページのエラーが無い`, t.errors.slice(0, 2));
		for (const c of browser.contexts()) await c.close();
	}
} finally {
	await browser.close(); await server.close(); lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
