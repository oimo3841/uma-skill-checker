// Deck の新しい画面の、計算と書き出し・読み込みの検査（ブラウザなし。run-pc-tests.mjs から回る）。
import vm from 'node:vm';

export default async ({ check, read }) => {
	// 新しい画面は、今の画面の部品が全部そろってから作る（途中で作ると「画面を表示できませんでした」になる）
	{
		const chain = /data-next="([^"]+)"/.exec(read('deck-alpha.html'))[1].split(' ').map((p) => p.split('?')[0]);
		const end = ['js/deck-alpha-send.js', 'js/deck-alpha-share.js'];
		check(chain.slice(-2).join() === end.join() && /^\s*window\.UmaDeckSend = /m.test(read(end[0])) && /^\s*window\.UmaDeckShare = /m.test(read(end[1])), 'Deck：新しい画面が待つ部品が、読む順の終わり', chain.slice(-2).join());
		const wait = () => new Promise((ok) => setTimeout(ok, 120));
		// 共有できる公開先（enabled）と、できない公開先（js/deck-alpha-share.js が何も置かない）の両方で見る
		for (const enabled of [true, false]) {
			const name = enabled ? 'Deck（共有あり）' : 'Deck（共有なし）';
			const win = { console, setTimeout, Date, UmaShare: { enabled }, UmaPc: { page: 'deck', isActive: () => false }, document: { querySelector: () => null }, addEventListener: () => {} };
			win.window = win;
			vm.createContext(win);
			for (const f of ['js/pc/bridge.js', 'js/pc/bridge-deck.js']) vm.runInContext(read(f), win, { filename: f });
			let done = false, failed = '';
			win.UmaPc.bridge.ready().then(() => { done = true; }, (e) => { failed = e.message; });
			// 部品が window に置く名前を、data-next の順に足していく。終わりの部品の前までは、作り始めない
			const put = { 'js/deck-alpha-core.js': 'DeckAlpha', 'js/deck-alpha-support.js': 'DeckAlphaSupport', 'js/deck-alpha-builds.js': 'UmaDeckBuilds' };
			for (const f of chain.slice(0, -2)) if (put[f]) win[put[f]] = {};
			await wait();
			check(!done && !failed, name + '：部品を読んでいる途中では、新しい画面を作り始めない', failed);
			win.UmaDeckSend = {};
			await wait();
			if (enabled) {
				check(!done && !failed, name + '：共有の部品を読むまで待つ', failed);
				win.UmaDeckShare = {};
				await wait();
			}
			check(done, name + '：部品がそろったら、新しい画面を作る', failed);
		}
	}
	const win = { console, structuredClone, crypto: globalThis.crypto, UmaPc: {}, document: { currentScript: null }, fetch: async (p) => ({ ok: true, json: async () => JSON.parse(read(p)) }) };
	win.window = win.self = win.globalThis = win;
	vm.createContext(win);
	vm.runInContext(read('js/deck-alpha-data.js'), win, { filename: 'js/deck-alpha-data.js' });
	for (let i = 0; i < 100 && !win.DECK_ALPHA_DATA; i++) await new Promise((ok) => setTimeout(ok, 5));
	for (const f of ['js/deck-alpha-core.js','js/pc/deck/calc.js', 'js/pc/deck/race-rank.js', 'js/pc/deck/io.js']) vm.runInContext(read(f), win, { filename: f });
	const K = win.DeckAlpha, C = win.UmaDeckCalc, io = win.UmaPc.deck.io;

	const sids = K.D.skills.slice(0, 30).map((s) => s.id), cos = K.D.costumes.map((c) => c.id);
	const person = (i, ids) => ({ uma: cos[i * 3], blue: ['speed', 3], red: ['medium', 2], green: 1, skills: Object.fromEntries(ids.map((id) => [id, 2])), genes: {} });
	const doc = K.emptyDoc();
	const parent = (i, ids) => Object.assign({ id: 'p' + i, no: i, date: '2026-12-0' + i, owner: 'self', tags: { style: [] }, sets: [], keep: 'x' + i }, person(i, ids), { gp: [person(i + 10, []), person(i + 20, [])] });
	doc.parents = [parent(1, sids.slice(0, 8)), parent(2, sids.slice(6, 12)), parent(3, sids.slice(0, 3))];
	doc.next = 4;
	const ctx = (A, B) => ({ K, doc, settings: C.readSettings(K, {}), mode: 'star', M: K.makeModel(doc, C.readSettings(K, {})), S: Object.assign(C.fresh(), { A, B }), pm: new Map() });

	const c = ctx('p1', 'p2'), rows = C.covRows(c);
	check(rows.length === 12, 'Deck：行は親と祖が持つスキル', rows.length);
	check(C.covered(c, rows).length === 12 && C.missing(c).length === 0, 'Deck：親2人で全部そろう');
	const one = ctx('p1', null);
	check(C.missing(one).map((s) => s.id).sort().join() === sids.slice(8, 12).sort().join(), 'Deck：未所持は親が持たない行');
	const rec = C.recommend(one, 8);
	check(rec.want === 'B' && rec.list[0].p.id === 'p2' && rec.list[0].n === 4, 'Deck：足すと増える順', rec.list.map((x) => [x.p.id, x.n]));
	const pr = C.pairs(c, 8);
	check(pr.top[0].n === 12 && [pr.top[0].a.id, pr.top[0].b.id].sort().join() === 'p1,p2', 'Deck：2人の組');

	const data = io.exportData(C, c, 'view'), table = io.exportTable(C, c, data);
	check(table.length === 1 + 3 * 3 && table[0].length === 15 + rows.length, 'Deck：表データは親と祖で1行ずつ', [table.length, table[0].length]);
	check(io.exportText(C, c, data).includes('## 対象のスキル（12種）'), 'Deck：テキストデータに対象のスキル');
	check(io.toTsv([['=a', 1]]) === "'=a\t1", 'Deck：式に読まれる文字に \' を付ける');

	const target = JSON.parse(JSON.stringify(doc)), incoming = JSON.parse(JSON.stringify(doc));
	incoming.parents.push(parent(4, sids.slice(12, 14))); incoming.next = 5;
	const r = io.mergeInto(target, incoming, K);
	check(r.add.length === 1 && target.parents.length === 4 && target.parents.every((p) => p.keep), 'Deck：今のデータに足すと、同じ親は増えず、知らない項目が残る', [r.add.length, target.parents.length]);

	const copy = (x) => JSON.parse(JSON.stringify(x));

	// 技能試験の表に出る親: UmaStar から登録した親（sets に exam が無く、read がある）も出る
	{
		const d = copy(doc);
		d.exam = K.newExamList();
		d.exam.sends = 1; sids.slice(0, 12).forEach((id) => { d.exam.skills[id] = 1; });
		d.parents[0].sets = ['exam']; d.parents[1].read = { v: 1, ids: sids.join(' ') };
		const ex = Object.assign(ctx(null, null), { doc: d, mode: 'exam' });
		ex.M = K.makeModel(d, ex.settings);
		const ids = C.visParents(ex).map((p) => p.id).sort().join();
		check(ids === 'p1,p2', 'Deck：技能試験の表に、UmaExam の親と、読み取った UmaStar の親が出る（読んでいない親は出ない）', ids);
		check(C.pairs(ex, 8).top.length === 1, 'Deck：技能試験の2人の組にも、UmaStar の親が入る', C.pairs(ex, 8).top.length);
	}

	// スキルの一覧が空のセット: 親と祖が持つスキルを行にする
	{
		const d = copy(doc), race = K.activeRaces()[0];
		const set = K.newRaceSet(race); d.sets.push(set);
		d.parents[2].sets = [set.id]; d.parents[2].read = { v: 1, ids: sids.join(' ') };
		const rc = ctx(null, null); rc.doc = d; rc.settings = Object.assign({}, rc.settings, { cur: set.id }); rc.M = K.makeModel(d, rc.settings);
		const got = C.visRowsRaw(rc).map((s) => s.id).sort().join();
		check(got === sids.slice(0, 3).sort().join(), 'Deck：②が空のままのレースのセットは、親と祖が持つスキルが行になる', got);
	}

	// 親を直す・消す: 印と、消した記録。触っていない親は変わらない
	{
		const d = copy(doc), wrote = [], keep = K.store;
		let committed = null;
		K.store = { putParents: async (l) => { wrote.push(...copy(l)); }, load: async () => ({}), commit: async (x) => { committed = copy(x); } };
		const assemble = K.assemble; K.assemble = () => copy(d);
		try {
			const before = K.contentKey ? K.contentKey(d, d.parents[0]) : null;
			const p = await io.editStored(K, d, 'p1', (q) => { q.uma = cos[5]; });
			check(!!p.mark && wrote.length === 1 && wrote[0].id === 'p1' && !!wrote[0].mark && wrote[0].keep === 'x1', 'Deck：親を直すと印が付き、直した親だけを書く', wrote.map((x) => x.id));
			check(!before || p.mark.was === before, 'Deck：印には、直す前の中身が控えられる', p.mark.was);
			const res = await io.removeStored(K, 'p2');
			check(committed.del.join() === 'p2' && !!committed.gone && !!committed.gone.key && !!committed.gone.at && res.gone.key === committed.gone.key, 'Deck：親を消すと、消した記録を一緒に書く', committed);
		} finally { K.store = keep; K.assemble = assemble; }
	}

	// バックアップを足す: 印の引き継ぎと、消した親の記録
	{
		const target = copy(doc), incoming = copy(doc);
		target.gone = [{ key: 'k', at: '2026-12-01T00:00:00.000Z' }];
		incoming.gone = [{ key: 'other', at: '2026-12-02T00:00:00.000Z' }];
		incoming.parents[0].mark = { id: 'm1', at: '2026-12-02T00:00:00.000Z' };
		const extra = Object.assign(parent(5, sids.slice(14, 16)), { mark: { id: 'm1', at: '2026-12-01T00:00:00.000Z' } });
		incoming.parents.push(extra); incoming.next = 6;
		const r = io.mergeInto(target, incoming, K);
		const marks = target.parents.filter((p) => p.mark).map((p) => p.mark.id);
		check(target.parents[0].mark && target.parents[0].mark.id === 'm1' && r.put.some((p) => p.id === 'p1'), 'Deck：同じ中身の親は印を引き継いで書く');
		check(marks.length === 2 && new Set(marks).size === 2, 'Deck：同じ印の親を2人作らない', marks);
		check(JSON.stringify(target.gone) === JSON.stringify([{ key: 'k', at: '2026-12-01T00:00:00.000Z' }]), 'Deck：消した親の記録は、今の端末のものを残す', target.gone);
	}

	// サポカの編成（本育成と因子周回の2段）: 前のデータ、書き出しと読み込み、今のデータに足す、本育成の行を外す
	{
		const old = K.assemble({ meta: {}, parents: [] });
		check(old.builds && old.builds.exam === null && Object.keys(old.builds.sets).length === 0, 'Deck：編成の無い前のデータは、空の編成で開く', old.builds);
		const plain = K.buildExport(copy(doc), {});
		check(!('builds' in plain) && !('sup' in plain), 'Deck：編成が無ければ、書き出しに足さない', Object.keys(plain));
		const d = copy(doc);
		d.builds = K.cleanBuilds({ exam: { uma: cos[0], cards: ['card-0001'], eventChoices: { 'uma:x': 1 } }, sets: { 'r:1': { uma: cos[1], own: ['card-0002'], fac: ['card-0003'] } } });
		const out = K.buildExport(d, { sup: { cards: ['card-0004'], skills: [sids[0]] } });
		const back = K.parseImport(JSON.stringify(out));
		check(JSON.stringify(back.doc.builds) === JSON.stringify(d.builds), 'Deck：書き出して読み込むと、編成が残る', back.doc.builds);
		check(!!back.sup && back.sup.cards.join() === 'card-0004', 'Deck：書き出して読み込むと、因子周回の6枚が残る', back.sup);
		check(back.doc.schema === 2, 'Deck：版の番号は変えない', back.doc.schema);
		const t = copy(doc); t.builds = K.cleanBuilds({ exam: { uma: cos[2], cards: [] } });
		const r = io.mergeInto(t, copy(back.doc), K);
		check(r.builds === true && t.builds.exam.uma === cos[2] && !!t.builds.sets['r:1'], 'Deck：今のデータに足すと、今の編成は残り、無い分だけ足す', t.builds);
		const ex = Object.assign(ctx(null, null), { mode: 'exam' });
		ex.doc = copy(doc); ex.doc.exam = K.newExamList(); ex.doc.exam.sends = 1; sids.slice(0, 12).forEach((id) => { ex.doc.exam.skills[id] = 1; });
		ex.M = K.makeModel(ex.doc, ex.settings);
		ex.ownX = new Set(sids.slice(0, 2));
		const cov = C.covRows(ex).map((s) => s.id), vis = C.visRows(ex, C.visParents(ex));
		check(cov.length === 10 && !cov.includes(sids[0]), 'Deck：本育成で得るスキルは、技能試験の対象から外れる', cov.length);
		check(vis.length === 13 && vis[10].head === true && vis[10].name === '本育成で取る 2種', 'Deck：外した行は、表の下にまとめる', [vis.length, vis[10] && vis[10].name]);
		ex.S.onlyMiss = true;
		check(C.visRows(ex, C.visParents(ex)).every((s) => !s.head && !ex.ownX.has(s.id)), 'Deck：「未所持の行だけ」では、外した行を出さない');
		check(C.covRows(Object.assign({}, ex, { mode: 'star', ownX: ex.ownX, S: C.fresh() })).length === 12, 'Deck：UmaStar の表では、行を外さない');
	}
};
