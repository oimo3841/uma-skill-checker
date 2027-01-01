// 読み合わせで見つかった不具合の検査（ブラウザなし。run-pc-tests.mjs から回る）
import vm from 'node:vm';

export default async ({ check, read, loadCore }) => {
	/* ---- セットの複製は、本育成編成も写しにする。つながったセットは読み込むときに切り離す ---- */
	const KEY = 'umaSkillDeck:userData';
	const t0 = '2026-01-01T00:00:00.000Z';
	const seed = { schemaVersion: 7, records: [], customSkills: [], templates: [{ templateId: 't1', name: 'あ', skillIds: ['1'], baseRosterId: 'r1', createdAt: t0, updatedAt: t0 }], rosters: [{ rosterId: 'r1', name: 'あ', umaId: 'u1', cardIds: ['c1'], createdAt: t0, updatedAt: t0 }] };
	{
		const { core, win, mem } = loadCore({ [KEY]: JSON.stringify(seed) });
		core.configure({ toast: () => {} });
		const mgr = core.createTemplateManager(win.document.createElement('div'), {});
		mgr.ops.duplicateTemplate('t1');
		const d = JSON.parse(mem.get(KEY)), [a, b] = d.templates;
		check(d.templates.length === 2 && d.rosters.length === 2 && a.baseRosterId !== b.baseRosterId, '複製：本育成編成は別のもの', d.templates.map((t) => t.baseRosterId));
		const copy = d.rosters.find((r) => r.rosterId === b.baseRosterId);
		check(!!copy && copy.umaId === 'u1' && copy.cardIds[0] === 'c1' && copy.name === b.name, '複製：中身と名前を写す', copy);
	}
	{
		const shared = JSON.parse(JSON.stringify(seed));
		shared.templates.push({ templateId: 't2', name: 'あ（コピー）', skillIds: ['1'], baseRosterId: 'r1', createdAt: t0, updatedAt: t0 });
		const { core, mem } = loadCore({ [KEY]: JSON.stringify(shared) });
		const d = core.getUserData(), [a, b] = d.templates;
		check(a.baseRosterId === 'r1' && b.baseRosterId !== 'r1' && d.rosters.length === 2, 'つながったセット：2つ目に写しを付ける', d.templates.map((t) => t.baseRosterId));
		const saved = mem.get(KEY), again = loadCore({ [KEY]: saved });
		again.core.getUserData();
		check(again.mem.get(KEY) === saved, 'つながったセット：2回目は何も変えない');
		const plain = loadCore({ [KEY]: JSON.stringify(seed) });
		plain.core.getUserData();
		check(plain.mem.get(KEY) === JSON.stringify(seed), 'つながっていないデータは書き換えない');
	}

	/* ---- 「元に戻す」：開いていない編成の項目は飛ばして、その前の操作を戻す ---- */
	{
		const { core } = loadCore({});
		core.configure({ toast: () => {} });
		let a = 1, b = 1, open = true;
		const entry = (get, set, extra) => Object.assign({ scope: 'list', doneLabel: 'x', undoneLabel: 'y', baseline: '0', probe: () => String(get()), apply: () => { set(0); return true; } }, extra);
		core.pushUndo(entry(() => a, (v) => { a = v; }));
		core.pushUndo(entry(() => (open ? b : ''), (v) => { b = v; }, { available: () => open }));
		open = false;
		check(core.undoCount() === 1 && core.performUndo() === true && a === 0 && b === 1, '元に戻す：別のセットの項目があっても、その前の操作を戻せる', [a, b]);
		open = true;
		check(core.undoCount() === 1 && core.performUndo() === true && b === 0, '元に戻す：そのセットを開くと戻せる', [b]);
	}

	/* ---- Deck の計算 ---- */
	const win = { console, structuredClone, crypto: globalThis.crypto, UmaPc: {}, document: { currentScript: null }, fetch: async (p) => ({ ok: true, json: async () => JSON.parse(read(p)) }) };
	win.window = win.self = win.globalThis = win;
	vm.createContext(win);
	vm.runInContext(read('js/deck-alpha-data.js'), win, { filename: 'js/deck-alpha-data.js' });
	for (let i = 0; i < 100 && !win.DECK_ALPHA_DATA; i++) await new Promise((ok) => setTimeout(ok, 5));
	vm.runInContext(read('js/deck-alpha-core.js'), win, { filename: 'js/deck-alpha-core.js' });
	const K = win.DeckAlpha;

	// 次の番号は、いちばん大きい番号より後
	const doc = K.assemble({ parents: [{ id: 'p1' }, { id: 'p5' }], meta: { doc: { next: 2, sets: [], plans: {} } } });
	check(doc.next === 6, 'Deck：次の番号は、いちばん大きい番号＋1 以上', doc.next);

	// 終わったレースの本育成設計は、移し先が空なら上書きする。サポカの編成も移す
	const old = { id: 'r:gone', kind: 'race', raceId: 'gone', race: { distanceCategory: 'mile', surface: 'turf' }, skills: {}, sends: 1 };
	const plan = { slots: ['a', 'b', 'c', 'd', 'e', 'f'], applied: true };
	const ar = { sets: [old, { id: 'arc:mile', kind: 'arc', cat: 'mile', skills: {}, sends: 1 }], parents: [], plans: { 'r:gone': plan, 'arc:mile': K.emptyPlan() }, builds: { sets: { 'r:gone': { x: 1 } } } };
	const moved = K.archiveEnded(ar);
	check(ar.plans['arc:mile'] && ar.plans['arc:mile'].slots.join() === plan.slots.join() && !ar.plans['r:gone'], 'Deck：空の本育成設計には上書きする', ar.plans);
	check(ar.builds.sets['arc:mile'] && ar.builds.sets['arc:mile'].x === 1 && !ar.builds.sets['r:gone'] && moved.builds === true, 'Deck：サポカの編成も移す', ar.builds);
	const full = { sets: [JSON.parse(JSON.stringify(old)), { id: 'arc:mile', kind: 'arc', cat: 'mile', skills: {}, sends: 1 }], parents: [], plans: { 'r:gone': plan, 'arc:mile': { slots: ['z', null, null, null, null, null], applied: false } } };
	K.archiveEnded(full);
	check(full.plans['arc:mile'].slots[0] === 'z', 'Deck：作りかけの本育成設計は残す');

	// 2人の組と親Bのおすすめに、同じキャラの2人は出さない
	const byChara = {};
	K.D.costumes.forEach((c) => { (byChara[c.chara] = byChara[c.chara] || []).push(c.id); });
	const twin = Object.values(byChara).find((l) => l.length > 1), other = K.D.costumes.find((c) => !twin.includes(c.id)).id;
	const person = (i, uma) => ({ id: 'p' + i, no: i, date: '2026-12-01', owner: 'self', tags: { style: [] }, sets: [], uma: uma, blue: ['speed', 3], red: ['medium', 2], green: 1, skills: {}, genes: {}, gp: [] });
	const pd = K.emptyDoc();
	pd.parents = [person(1, twin[0]), person(2, twin[1]), person(3, other)];
	const M = K.makeModel(pd, Object.assign({}, K.DEFAULT_SETTINGS));
	const found = K.findPairs(M, pd.parents, [], [], 10);
	check(found.top.length === 2 && found.total === 2 && !found.top.some((x) => x.a.id === 'p1' && x.b.id === 'p2'), 'Deck：2人の組に同じキャラを出さない', found.top.map((x) => x.a.id + x.b.id));
	const rb = K.recommendB(M, pd.parents[0], pd.parents, [], [], 10);
	check((rb.list || rb.top || rb).every((x) => x.p.id !== 'p2'), 'Deck：親Bのおすすめに同じキャラを出さない');

	/* ---- 共有コード：消すのを待っているあいだに同じコードが出たら、消さない ---- */
	{
		const sent = [], timers = new Map();
		let n = 0;
		const ls = new Map();
		const w = { console, crypto: globalThis.crypto, TextEncoder, URL, UMA_SHARE_API: 'https://share.invalid', localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
			btoa, setTimeout: (fn) => { timers.set(++n, fn); return n; }, clearTimeout: (id) => timers.delete(id), addEventListener: () => {},
			fetch: async (u, o) => { sent.push((o && o.method) || 'GET'); return { ok: true, status: 200, json: async () => (o.method === 'DELETE' ? { deleted: true } : { code: 'ABCD2345' }) }; } };
		w.window = w.self = w.globalThis = w;
		vm.createContext(w);
		vm.runInContext(read('js/share-config.js'), w, { filename: 'js/share-config.js' });
		w.UMA_SHARE_API = 'https://share.invalid';
		vm.runInContext(read('js/share-core.js'), w, { filename: 'js/share-core.js' });
		const S = w.UmaShare;
		const data = { p: { uma: 'u', blue: null, red: null }, gp: [] };
		await S.publish(data);
		S.removeLater('ABCD2345', () => {});
		await S.publish(data);
		for (const fn of [...timers.values()]) await fn();
		check(S.enabled && !sent.includes('DELETE'), '共有コード：出し直したコードは消さない', [S.enabled, sent]);
	}
};
