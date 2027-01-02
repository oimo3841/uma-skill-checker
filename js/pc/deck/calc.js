/* js/pc/deck/calc.js — Deck の画面の計算（画面に触らない）。今の画面（js/deck-alpha.js）と同じ数・同じ並びにする。
 * c は { K: window.DeckAlpha, doc, settings, M: K.makeModel(doc, settings), S: 画面の選択, pm: Map, ownX? }。S の形は fresh()。ownX は技能試験の本育成で得るスキルの id（対象から外す）。
 * 直すときは、今の画面の同じ関数と見比べる（tests/pc/deck.test.mjs）。
 */
(function (root) {
	'use strict';
	const PER_MODE = ['A', 'B', 'rs', 'cs', 'pf', 'sf', 'onlyMiss', 'six'];
	const RS_OF = { star: ['def', 'few', 'max', 'cat', 'set'], exam: ['def', 'few', 'max', 'eff', 'sup', 'set'] };
	const RS_LABEL = { def: '既定（ゲーム内）', few: '所持率の低い順', max: '★数の大きい順', cat: '分類ごと', eff: '効率の高い順', sup: 'サポカの番号順', set: 'スキルセット順' };
	const CS_LABEL = { def: '登録日の新しい順', many: '対象スキルの多い順', owner: '持ち主ごと' };

	const fresh = () => ({ A: null, B: null, rs: 'def', cs: 'def', pf: { style: new Set(), owner: new Set() }, sf: { list: 'all', cat: new Set(), dist: new Set(), style: new Set(), q: '' }, onlyMiss: false, six: false });
	const viewOf = (o) => ({ A: o.A, B: o.B, rs: o.rs, cs: o.cs, onlyMiss: o.onlyMiss, six: o.six, pf: { style: [...o.pf.style], owner: [...o.pf.owner] }, sf: { list: o.sf.list, cat: [...o.sf.cat], dist: [...o.sf.dist], style: [...o.sf.style], q: o.sf.q } });

	/** 「フレンド」が OFF か。保存の形は公開版と同じ持ち主の選択のままにして、「自分」だけのときを OFF とする */
	const selfOnly = (pf) => pf.owner.size === 1 && pf.owner.has('self');

	/** 保存してある表ごとの選択を読む。いない親・知らない値は捨てる */
	function readView(K, doc, v, mode) {
		const o = fresh();
		if (!v || typeof v !== 'object') return o;
		const has = (id) => doc.parents.some((p) => p.id === id);
		const pick = (a, dict) => new Set((Array.isArray(a) ? a : []).filter((x) => Object.prototype.hasOwnProperty.call(dict, x)));
		const pf = v.pf || {}, sf = v.sf || {};
		o.A = has(v.A) ? v.A : null; o.B = has(v.B) && v.B !== o.A ? v.B : null;
		if (RS_OF[mode].includes(v.rs)) o.rs = v.rs;
		if (['def', 'many', 'owner'].includes(v.cs)) o.cs = v.cs;
		o.onlyMiss = v.onlyMiss === true; o.six = v.six === true;
		o.pf = { style: pick(pf.style, K.STYLE), owner: pick(pf.owner, { self: 1, friend: 1 }) };
		o.sf = { list: ['new', 'old'].includes(sf.list) ? sf.list : 'all', cat: pick(sf.cat, K.CAT), dist: pick(sf.dist, K.DIST), style: pick(sf.style, K.STYLE), q: typeof sf.q === 'string' ? sf.q : '' };
		return o;
	}

	/** 保存してある設定を、今の形で読む。知らない項目は残す */
	function readSettings(K, saved) {
		const s = Object.assign({}, K.DEFAULT_SETTINGS, saved || {});
		if (s.only !== 0 && s.only !== 1 && s.only !== 2) s.only = s.th === 2 ? 2 : 0;
		s.th = s.only === 2 ? 2 : 1;
		return s;
	}

	/* ---------- セット ---------- */
	const isExam = (c) => c.mode === 'exam';
	const curSet = (c) => isExam(c) ? c.K.findSet(c.doc, 'exam') : c.K.findSet(c.doc, c.settings.cur);
	const curKey = (c) => isExam(c) ? 'exam' : (curSet(c) ? c.settings.cur : 'none');
	const listSet = (c) => { const s = curSet(c); if (s && s.kind === 'norace') return s.sends ? s : null; return s || c.K.defaultList(c.doc); };
	function cond(c) { const x = c.K.setCond(curSet(c)); return { dist: x.dist, surface: x.surface, styles: [...c.S.pf.style] }; }
	function grows(c) {
		if (isExam(c)) return [];
		const g = c.M.geneRowsOf(cond(c));
		const s = curSet(c);
		if (s && s.kind !== 'norace') return g;
		const st = g.find((r) => r.key === 'style');
		return [{ key: 'dist', keys: [], label: '距離', off: true }, st || { key: 'style', keys: [], label: '脚質', off: true }, { key: 'surface', keys: [], label: 'バ場', off: true }];
	}

	/* ---------- 本育成設計 ---------- */
	const plan = (c) => { const k = curKey(c); return c.doc.plans[k] || (c.doc.plans[k] = c.K.emptyPlan()); };
	const planActive = (c) => { const pl = c.doc.plans[curKey(c)]; return !!pl && pl.applied && c.K.planFull(pl); };

	/* ---------- ★の数え方 ---------- */
	const lv5 = (n) => n <= 0 ? 0 : n <= 2 ? n : n <= 4 ? 3 : n <= 6 ? 4 : n <= 8 ? 5 : 6;
	const starOf = (c, v) => v == null || v === 0 ? 0 : v < 0 ? (c.M.th === 1 ? 1 : 0) : v >= c.M.th ? v : 0;
	function famSum(c, p, sid) {
		const f = c.M.fam(p), mem = c.M.gpOn ? f.slice(0, 3) : f.slice(0, 1);
		const parts = mem.map((m) => (m && m.skills[sid]) || 0);
		return { n: parts.reduce((a, v) => a + starOf(c, v), 0), own: parts[0], unk: parts.some((v) => v < 0), parts };
	}
	const rowMaxOf = (c, par, sid) => par.reduce((m, p) => Math.max(m, famSum(c, p, sid).n), 0);

	/* ---------- 見える親・行 ---------- */
	/** まだ使っていないレースのセットは、「デフォルト」の親と一覧から出す（race-rank.js） */
	const unusedRace = (c, s) => !!root.UmaDeckRaceRank && !isExam(c) && root.UmaDeckRaceRank.untouched(c.doc, s);
	function visParents(c) {
		const M = c.M, K = c.K, f = c.S.pf, s = curSet(c), pa = planActive(c), pl = pa ? plan(c) : null;
		c.pm = new Map();
		const fresh = unusedRace(c, s);
		let ps = c.doc.parents.filter((p) => {
			if (fresh && !K.inNoneList(p)) return false;
			if (s && !fresh && !(isExam(c) ? K.inExamTable(c.doc, p) : (p.sets || []).includes(s.id))) return false;
			if (!s && !K.inNoneList(p)) return false;
			if (f.style.size && !(p.tags.style || []).some((x) => f.style.has(x))) return false;
			if (selfOnly(f) && p.owner === 'friend') return false;
			if (pa) { const m = K.planMatch(M, p, pl); if (!m) return false; c.pm.set(p.id, m); }
			return true;
		});
		const rows = targetRows(c);
		if (c.S.cs === 'def') ps.sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no);
		else if (c.S.cs === 'many') { const n = (p) => rows.reduce((t, x) => t + (M.famHas(p, x.id) ? 1 : 0), 0); const cc = new Map(ps.map((p) => [p.id, n(p)])); ps.sort((a, b) => cc.get(b.id) - cc.get(a.id) || b.date.localeCompare(a.date)); }
		else if (c.S.cs === 'owner') ps.sort((a, b) => (a.owner === b.owner ? (b.date.localeCompare(a.date) || b.no - a.no) : a.owner === 'self' ? -1 : 1));
		if (pa) ps = ps.filter((p) => c.pm.get(p.id) === 1).concat(ps.filter((p) => c.pm.get(p.id) === 2));
		return ps;
	}
	/** 対象のスキルの一覧が無いまとまりの行: そのまとまりの親（と祖）が持つスキル */
	function heldRows(c, key) {
		const set = new Set();
		c.doc.parents.forEach((p) => { if ((p.sets || []).includes(key)) c.M.fam(p).forEach((m) => Object.keys(m.skills || {}).forEach((id) => set.add(id))); });
		return [...set].map(c.K.skill).sort((a, b) => a.order - b.order);
	}
	function visRowsRaw(c) {
		const K = c.K, f = c.S.sf, q = f.q.trim(), s = listSet(c), cs = curSet(c);
		// 読み取った親がいるのに一覧が空のセット（②を空のまま登録した）も、持っているスキルを行にする
		const unsent = s && (s.kind === 'race' || s.kind === 'arc') && !Object.keys(s.skills).length && c.doc.parents.some((p) => p.read && (p.sets || []).includes(s.id));
		const ids = unusedRace(c, cs) ? root.UmaDeckRaceRank.derivedIds(c, cs.raceId) || [] : null;
		const base = ids ? ids.map(K.skill).sort((a, b) => a.order - b.order) : s && !unsent ? Object.keys(s.skills).map(K.skill).sort((a, b) => a.order - b.order) : cs ? heldRows(c, cs.id) : c.M.rows;
		const two = K.sendsKind(s) && s.sends > 1;
		return base.filter((x) => {
			if (two && f.list !== 'all') { const old = K.oldOnly(s, x.id); if (f.list === 'new' ? old : !old) return false; }
			if (f.cat.size && !f.cat.has(x.cat)) return false;
			if (f.dist.size && !x.dist.some((d) => f.dist.has(d))) return false;
			if (f.style.size && !x.style.some((d) => f.style.has(d))) return false;
			if (q && !x.name.includes(q)) return false;
			return true;
		});
	}
	const selected = (c) => [c.S.A, c.S.B].map((id) => id && c.M.byId.get(id)).filter(Boolean);
	/** 技能試験の表で、本育成で得るので対象から外す id。無ければ null */
	const ownX = (c) => (isExam(c) && c.ownX && c.ownX.size ? c.ownX : null);
	const isOwn = (c, id) => !!ownX(c) && ownX(c).has(id);
	/** 親の数え方の対象になる行（名前の絞り込みは効かせる） */
	const targetRows = (c) => { const x = ownX(c), rows = visRowsRaw(c); return x ? rows.filter((s) => !x.has(s.id)) : rows; };
	const supOn = (c) => (isExam(c) && c.settings.sup) || null;
	const supIds = (c) => new Set(supOn(c) ? supOn(c).skills : []);
	/** 反映中のサポカ（因子周回の6枚）が、行のスキルを持っている枠。id → [{ n: 枠の番号1〜6, type: 種類, may: イベントの選び方しだい, card }]。
	 * 番号の決まりは UmaStar と同じ（練習のヒントか、どの選択肢でも得るイベントは実線。選択肢によるものは may） */
	function supMarks(c) {
		const on = supOn(c), out = new Map(), S = root.DeckAlphaSupport;
		if (!on || !S) return out;
		on.cards.forEach((id, i) => {
			const card = S.card(id);
			if (!card) return;
			const hint = new Set(card.hint);
			on.skills.forEach((sid) => {
				const sure = hint.has(sid) || card.events.some((ev) => ev.alts.every((a) => a.includes(sid)));
				if (!sure && !card.events.some((ev) => ev.alts.some((a) => a.includes(sid)))) return;
				if (!out.has(sid)) out.set(sid, []);
				out.get(sid).push({ n: i + 1, type: card.typeOrder, may: !sure, card });
			});
		});
		return out;
	}
	const covered = (c, rows) => { const sel = selected(c); return rows.filter((s) => sel.some((p) => c.M.famHas(p, s.id))); };
	function supAdd(c, rows) { const cov = new Set(covered(c, rows).map((s) => s.id)), su = supIds(c); return rows.filter((s) => su.has(s.id) && !cov.has(s.id)); }
	/** 充足の分母（UmaExam は名前で絞っていても一覧の全部） */
	function covRows(c) { return isExam(c) ? Object.keys(curSet(c).skills).filter((id) => !isOwn(c, id)).map(c.K.skill).sort((a, b) => a.order - b.order) : visRowsRaw(c); }

	const effOf = (c, id) => c.K.EFF[id] || 0;
	const byEff = (c, list) => (isExam(c) ? list.slice().sort((a, b) => effOf(c, b.id) - effOf(c, a.id)) : list);
	/** 未所持スキル（親A・親Bと反映中のサポカに無い行。技能試験は効率の高い順） */
	function missing(c) {
		const rows = covRows(c), cov = covered(c, rows), add = supAdd(c, rows);
		return byEff(c, rows.filter((s) => !cov.includes(s) && !add.includes(s)));
	}

	function visRows(c, ps) {
		const M = c.M, K = c.K, S = c.S;
		let rows = visRowsRaw(c);
		if (S.onlyMiss && selected(c).length) { const cov = new Set(covered(c, rows).concat(supAdd(c, rows)).map((s) => s.id)); rows = rows.filter((s) => !cov.has(s.id)); }
		else if (S.onlyMiss) rows = rows.filter((s) => !rowMaxOf(c, ps, s.id));
		else if (c.settings.only) { const par = S.six && S.A && S.B ? selected(c) : ps; rows = rows.filter((s) => rowMaxOf(c, par, s.id)); }
		if (S.rs === 'few') {
			const pool = isExam(c) ? c.doc.parents.filter((p) => K.inExamTable(c.doc, p)) : c.doc.parents.filter((p) => K.inNoneList(p) || (p.sets || []).some((x) => x !== 'exam'));
			const n = (s) => pool.reduce((t, p) => t + (M.famHas(p, s.id) ? 1 : 0), 0); const cc = new Map(rows.map((s) => [s.id, n(s)])); rows.sort((a, b) => cc.get(a.id) - cc.get(b.id) || a.order - b.order);
		}
		else if (S.rs === 'max') { const mx = new Map(rows.map((s) => [s.id, rowMaxOf(c, ps, s.id)])); rows.sort((a, b) => mx.get(b.id) - mx.get(a.id) || a.order - b.order); }
		else if (S.rs === 'eff') { const ef = (s) => K.EFF[s.id] == null ? -1 : K.EFF[s.id]; rows.sort((a, b) => ef(b) - ef(a) || a.order - b.order); }
		else if (S.rs === 'sup') {
			// サポカの番号順（1つのスキルを何枚も持つときは、いちばん小さい番号）。同じ番号の中と、サポカに無い行は、効率の高い順
			const mk = supMarks(c), key = (s) => (mk.has(s.id) ? mk.get(s.id)[0].n : 9), ef = (s) => K.EFF[s.id] == null ? -1 : K.EFF[s.id];
			if (mk.size) rows.sort((a, b) => key(a) - key(b) || ef(b) - ef(a) || a.order - b.order);
		}
		else if (S.rs === 'set') rows.sort((a, b) => K.setPos(a.id) - K.setPos(b.id) || a.order - b.order);
		else if (S.rs === 'cat') { const o = { scenario: 0, outside: 1, factor: 2, other: 3 }; rows.sort((a, b) => o[a.cat] - o[b.cat] || a.order - b.order); }
		// 本育成で取る行は、下にまとめて見出しを付ける。「未所持の行だけ」では出さない
		const x = ownX(c), out = x ? rows.filter((s) => x.has(s.id)) : [];
		if (out.length) { rows = rows.filter((s) => !x.has(s.id)); if (!S.onlyMiss) rows = rows.concat({ id: '__own', head: true, name: '本育成で取る ' + out.length + '種', cat: 'other', order: 1e9, dist: [], style: [] }, out); }
		return rows;
	}
	function columns(c, ps) {
		const S = c.S;
		if (S.six && S.A && S.B) {
			const out = [];
			[S.A, S.B].forEach((id, si) => { const p = c.M.byId.get(id); if (!p) return; c.M.fam(p).forEach((m, k) => out.push({ kind: 'm', p, m, k, role: (si ? 'B' : 'A') + (k ? k : ''), pos: c.K.POS[si * 3 + k] })); });
			return out;
		}
		return ps.map((p) => ({ kind: 'p', p }));
	}
	/** 本育成設計の6人の充足。どちらの側にも合う親がいなければ null */
	function planCover(c) {
		const M = c.M, s = plan(c).slots, rows = covRows(c);
		const side = (k) => { const a = s[k * 3], g1 = s[k * 3 + 1], g2 = s[k * 3 + 2]; if (!a || !g1 || !g2) return []; return c.doc.parents.filter((p) => c.K.inExamTable(c.doc, p)).filter((p) => { const f = M.fam(p).map((m) => m.uma); return f[0] === a && f[1] && f[2] && ((f[1] === g1 && f[2] === g2) || (f[1] === g2 && f[2] === g1)); }); };
		const A = side(0), B = side(1); if (!A.length && !B.length) return null;
		let best = 0; (A.length ? A : [null]).forEach((a) => (B.length ? B : [null]).forEach((b) => { const n = rows.filter((r) => (a && M.famHas(a, r.id)) || (b && M.famHas(b, r.id))).length; if (n > best) best = n; }));
		return best;
	}
	/** 親A・親Bのおすすめ（親Bだけのときは親A） */
	const recFor = (c) => (!c.S.A && c.S.B && c.M.byId.get(c.S.B) ? 'A' : 'B');
	function recommend(c, limit) {
		const want = recFor(c), base = want === 'A' ? 'B' : 'A', P = c.M.byId.get(c.S[base]);
		if (!P) return { want, base, P: null, ps: [], lack: [], list: [] };
		const ps = visParents(c), su = supIds(c), rows = targetRows(c).filter((s) => !su.has(s.id));
		const r = c.K.recommendB(c.M, P, ps, rows, grows(c), limit);
		return { want, base, P, ps, lack: r.lack, list: r.list };
	}
	function pairs(c, limit) {
		const ps = visParents(c), all = targetRows(c), su = supIds(c), rows = all.filter((s) => !su.has(s.id)), bySup = all.length - rows.length;
		const r = c.K.findPairs(c.M, ps, rows, grows(c), limit);
		return { ps, all, bySup, top: r.top, total: r.total };
	}
	/** レース別の1件: そのレースのセットを開いたときの、行の数と「2組を探す」の上位（今の絞り込み・並びのまま。開いてはいない） */
	function racePairs(c, set, limit) {
		const doc = c.doc.sets.some((s) => s.id === set.id) ? c.doc : Object.assign({}, c.doc, { sets: c.doc.sets.concat([set]) });
		const r = pairs(Object.assign({}, c, { mode: 'star', doc, settings: Object.assign({}, c.settings, { cur: set.id }), pm: new Map() }), limit);
		return { total: r.all.length, top: r.top.map((t) => ({ a: t.a, b: t.b, n: t.n + r.bySup })) };
	}
	/** 親ごとの、対象スキルのうち持っている数（親の一覧の数） */
	const countOf = (c, p, rows) => rows.reduce((n, s) => n + (c.M.famHas(p, s.id) ? 1 : 0), 0);

	root.UmaDeckCalc = { PER_MODE, RS_OF, RS_LABEL, CS_LABEL, fresh, viewOf, readView, readSettings, isExam, curSet, curKey, listSet, cond, grows, plan, planActive, lv5, starOf, famSum, rowMaxOf, selfOnly, visParents, visRowsRaw, heldRows, selected, ownX, isOwn, targetRows, supOn, supIds, supMarks, covered, supAdd, covRows, effOf, byEff, missing, visRows, columns, planCover, recFor, recommend, pairs, racePairs, countOf };
})(typeof window !== 'undefined' ? window : globalThis);
