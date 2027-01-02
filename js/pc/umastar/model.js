/* js/pc/umastar/model.js — 編成の画面が使う値を、今の部品（UmaSkillDeckCore・セット・本育成編成）の答えから組み立てる。
 * 今の編成の合計は、部品の getSetSummary() をそのまま使う。totalOf は「入れ替えたら」「この2人なら」の仮の合計だけに使い、
 * 今の編成に当てると getSetSummary() と同じになることを tests/pc/umastar.test.mjs が確かめる。
 */
(function () {
	'use strict';
	const V = window.UmaPc.umastar = window.UmaPc.umastar || {};
	/** 因子周回の行を右の1か所に集めているか（View.move が切り替える） */
	V.gather = false;
	V.MARK = { uma: '', factor: '', scenario: 'シ', corner: 'コ' };
	/** 見た目の選び：uma … 育成ウマ娘の名札（'black' 黒 / 'navy' 黒に近い紺） */
	V.LOOK = { uma: 'black' };
	/** 今のページの文は、段を①②③の番号で呼ぶ。この画面に番号は無いので、名前にして出す */
	const STEP = { '①': '本育成', '②': '因子周回', '③': '取り込み' };
	V.words = (t) => String(t || '').replace(/[①②③]\s*(?=本育成|因子周回)/g, '').replace(/[①②③]/g, (c) => STEP[c]);
	V.EFN = { speed: '速度', front: '前に出る', accel: '加速', nobi: '伸び', heal: '回復', passive: 'パッシブ', debuff: 'デバフ', other: 'その他', uniq: '継承固有' };
	V.EFO = ['speed', 'front', 'accel', 'nobi', 'heal', 'passive', 'debuff'];
	V.PHN = ['序盤', '中盤', '終盤', '区間なし'];
	V.STY = [['nige', '逃げ'], ['senko', '先行'], ['sashi', '差し'], ['oikomi', '追込']];
	const EF = [['target_speed_up', 'speed'], ['move_forward', 'front'], ['accel_up', 'accel'], ['extend', 'nobi'], ['stamina', 'heal'], ['debuff', 'debuff']];

	V.makeModel = function (core) {
		const X = core.screen, M = {};
		const tags = new Map();
		const rowOf = (id) => (X.skillPtData.skillPt instanceof Map && X.skillPtData.skillPt.get(id)) || null;
		M.ptRow = rowOf;

		/** 名前・段階（0〜3）・効果 */
		M.tagOf = function (id) {
			let t = tags.get(id);
			if (t) return t;
			const g = core.getSkillTags(id) || {}, ph = g.phase || [], has = (...k) => k.some((x) => ph.includes(x));
			let p = 3;
			if (has('start', 'early', 'first_half')) p = 0;
			else if (has('mid', 'midpoint', 'second_half')) p = 1;
			else if (ph.length || (g.coursePos || []).some((x) => x === 'final_corner' || x === 'final_straight') || (g.distanceMark || []).some((x) => /^remain_/.test(x))) p = 2;
			let ef = (g.passive || []).length ? ['passive'] : EF.filter((e) => (g.effect || []).includes(e[0])).map((e) => e[1]);
			if (!ef.length) ef = ['other'];
			t = { id: id, n: core.getSkillName(id) || id, ph: p, ef: ef, g: g };
			tags.set(id, t);
			return t;
		};
		/** 上の段の◎（白の次の白がちょうど1つのとき） */
		const isWhite = (id) => { const r = rowOf(id); return !!r && r.rarity === 'white'; };
		M.circleUpOf = function (id) {
			const su = X.skillPtData.stepUp;
			if (!su || !isWhite(id)) return null;
			const up = su.nextOf(id).filter(isWhite);
			return up.length === 1 ? up[0] : null;
		};
		M.typ = (c) => (c && c.typeOrder) || 0;
		const uniq = (a) => a.filter((x, i) => a.indexOf(x) === i);

		/* ---- 仮の合計 ---- */
		let inpKey = '', inpVal = null;
		/** 本育成編成の材料。親の組を替えるだけのときは同じ編成なので、作り直さない */
		function inputsOf(roster) {
			const key = JSON.stringify(roster);
			if (key !== inpKey) { inpVal = X.rosterPtInputsOf(roster); inpKey = key; }
			return inpVal;
		}
		M.forget = () => { inpKey = ''; };
		/** Pt の決まりが読めなかったときも、編成とスキルの名前は出す（Pt は出さず、知らせを出す。今の画面と同じ） */
		const NONE = { hintLevelMax: 5, parentHintLevelDefault: 5, umaHintLevelDefault: 3, statuses: [], parentHintLevelChoices: [] };
		M.rules = () => X.skillPtData.rules || NONE;
		const priced = () => !!X.skillPtData.rules && X.skillPtData.meta.skillPt !== 'failed';
		const resolve = (r) => (X.skillPtData.rules ? X.resolve(r) : { status: '', umaHintLevel: NONE.umaHintLevelDefault, umaChoices: [] });
		const EMPTY = () => ({ status: 'ok', sources: [], enabledIds: [], sureIds: [], offIds: [], lowHintIds: [], circleCandidates: new Map(), circleOf: new Map(), settings: resolve({}) });

		M.totalOf = function (roster, set, allIds) {
			const noPlan = core.outside.isNoPlan(roster), inp = noPlan ? EMPTY() : inputsOf(roster);
			if (inp.status !== 'ok' || !priced()) return null;
			const pd = X.skillPtData, taken = new Set(X.rosterFixedSureIdsOf(inp)), ids = allIds.filter((id) => !taken.has(id));
			// ②の○を◎として数える決まり（部品の factorCirclePlan と同じ）
			const circleOf = new Map(), inSet = new Set(allIds), rs = new Set(inp.sources.map((s) => s.skillId).concat(inp.sureIds)), sure = new Set(inp.sureIds), used = new Set(), keep = new Set(set.keepCircleIds || []);
			let prev = null;
			const prevIds = () => {
				if (prev) return prev;
				const p = inp.sources.length ? X.computeRosterPt({ sources: inp.sources, rules: pd.rules, skillPt: pd.skillPt, stepUp: pd.stepUp, statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, offSkillIds: inp.offIds }) : null;
				return (prev = new Set(p && p.ok ? (p.prevItems || []).map((x) => x.skillId) : []));
			};
			ids.forEach((id) => {
				const up = M.circleUpOf(id);
				if (!up || sure.has(id) || inSet.has(up) || rs.has(up) || used.has(up) || prevIds().has(up)) return;
				used.add(up);
				if (!keep.has(id)) circleOf.set(id, up);
			});
			const tiers = Object.assign({}, set.tiers);
			circleOf.forEach((up, o) => { if (tiers[o] !== undefined) tiers[up] = tiers[o]; });
			const r = X.computeFactorSetPt({ sources: inp.sources, rules: pd.rules, skillPt: pd.skillPt, stepUp: pd.stepUp, statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel,
				enabledSkillIds: inp.enabledIds, offSkillIds: inp.offIds, factorSkillIds: ids.map((id) => circleOf.get(id) || id), tiers: tiers, parentHintLevel: set.parentHintLevel, inheritedUnique: set.inheritedUnique || {} });
			if (!r.ok) return null;
			const uq = core.resolveInheritedUnique(set.inheritedUnique, pd.rules);
			const uqPt = noPlan ? 0 : r.inheritedUniquePt, common = r.cuts[r.cuts.length - 1].total - r.roster.total - r.inheritedUniquePt;
			const low = new Set(inp.lowHintIds), rp = new Set(r.rosterPrevIds || []), overlap = new Set(ids.filter((id) => low.has(id) || rp.has(id)));
			return { rTot: noPlan ? 0 : r.roster.total, uq: uqPt, fTot: uqPt + common, total: (noPlan ? 0 : r.roster.total) + uqPt + common, ids: ids, takenIds: allIds.filter((id) => taken.has(id)),
				uqN: noPlan ? 0 : uq.count, kinds: core.countSkillKinds(ids) + (noPlan ? 0 : uq.count), circleOf: circleOf, rowPts: rowPts(r, circleOf, overlap, ids) };
		};
		/** 行ごとの Pt（id → 数か null）。①にもあるスキルは、②に入れて変わる分だけを出す */
		function rowPts(r, circleOf, overlap, ids) {
			const out = new Map();
			r.skillPts.forEach((x, id) => out.set(id, x.pt));
			circleOf.forEach((up, o) => {
				const u = r.skillPts.get(up), p = r.prevPts ? r.prevPts.get(o) : null;
				out.delete(up);
				if (u) out.set(o, p && u.pt !== null && p.pt !== null ? u.pt + p.pt : u.pt);
			});
			if (!overlap.size) return out;
			const rootOf = X.skillPtData.stepUp && X.skillPtData.stepUp.rootOf ? X.skillPtData.stepUp.rootOf : (id) => id, other = new Set(), seen = new Set();
			ids.forEach((id) => { if (!overlap.has(id)) { other.add(id); if (circleOf.has(id)) other.add(circleOf.get(id)); } });
			const sum = (rows, g) => (rows || []).filter((x) => x.rootSkillId === g && !other.has(x.skillId)).reduce((s, x) => (s === null || x.pt === null || x.pt === undefined ? null : s + x.pt), 0);
			overlap.forEach((id) => {
				const g = rootOf(id), first = !seen.has(g);
				seen.add(g);
				const a = first ? sum(r.rosterRootRows, g) : 0, b = first ? sum(r.widestRootRows, g) : 0;
				out.set(id, a === null || b === null ? null : b - a);
			});
			return out;
		}

		/* ---- 因子にしたときの Pt（スキルを足す一覧・親の並び） ---- */
		M.poolIds = () => core.taggedSkillPool().filter((s) => isWhite(s.id) && !/[◎×]$/.test(s.name)).map((s) => s.id);
		M.valuesOf = function (roster, set) {
			const inp = core.outside.isNoPlan(roster) ? EMPTY() : inputsOf(roster), pd = X.skillPtData, out = new Map();
			if (!priced()) return out;
			const lv = core.resolveParentHintLevel(set.parentHintLevel, pd.rules);
			M.poolIds().forEach((id) => { const p = rowOf(id); if (p && Number.isInteger(p.pt)) out.set(id, core.computeSkillPt(p.pt, lv, inp.settings.status, pd.rules)); });
			return out;
		};

		/* ---- 画面の1回ぶん ---- */
		/** env: { roster, current, summary, view, A, B, basis, parent(id) } */
		M.build = function (env) {
			const ro = env.roster, set = env.current.set, sum = env.summary, res = X.rosterSkillResultOf(ro), vp = X.visiblePartOf(ro, res), noPlan = core.outside.isNoPlan(ro);
			const f = core.outside.resolvedFilterOf(ro), race = core.outside.raceOf(ro), set6 = resolve(ro), uq = core.resolveInheritedUnique(set.inheritedUnique, M.rules());
			const fc = (core.outside.optionsOf(ro).cards || []).slice(0, 6);
			while (fc.length < 6) fc.push(null);
			const cards = (ro.cardIds || []).slice(0, 6);
			while (cards.length < 6) cards.push(null);
			const S = { uma: ro.umaId || null, cards: cards, plan: (set.skillIds || []).slice(), fcards: fc, style: f.style || '', dist: f.distance || '', surf: f.surface || '', race: race, noPlan: noPlan,
				use: typeof set.usablePt === 'number' ? set.usablePt : null, uqN: uq.count, uqLv: uq.hintLevel, parLv: core.resolveParentHintLevel(set.parentHintLevel, M.rules()),
				status: set6.status, umaLv: set6.umaHintLevel, umaChoices: set6.umaChoices || [], keep: set.keepCircleIds || [], A: env.A || null, B: env.B || null, basis: env.basis, view: env.view, name: set.name || '', kind: env.current.kind };
			const D = { S: S, race: race, res: res, evoPlan: vp.evoPlan, members: res.members || [], maybe: vp.visibleItems.filter((x) => !x.sure).map((x) => x.skillId), fits: vp.wanted || (() => true), noPlan: noPlan, };
			const shown = new Set(vp.visibleItems.map((x) => x.skillId)), off = new Set(vp.offList);
			D.bad = res.items.filter((x) => x.sure && !shown.has(x.skillId)).map((x) => x.skillId);
			D.evo = new Map();
			if (vp.evoPlan) Object.keys(vp.evoPlan.choices).forEach((k) => { const c = vp.evoPlan.choices[k]; if (c && c !== 'none' && c !== 'invalid') D.evo.set(k, c); });

			// 本育成の行
			const pd = X.skillPtData, base = new Map();
			vp.circleOf.forEach((up, o) => base.set(up, o));
			const pt = noPlan || !priced() ? { items: [], prevItems: [] } : X.computeRosterPt({ sources: vp.visibleSources, rules: pd.rules, skillPt: pd.skillPt, stepUp: pd.stepUp, statusId: set6.status, umaHintLevel: set6.umaHintLevel, offSkillIds: vp.offList });
			D.pt = pt;
			const item = new Map((pt.items || []).map((x) => [x.skillId, x])), prev = new Map((pt.prevItems || []).map((x) => [x.skillId, x])), mem = new Map();
			vp.visibleSources.forEach((s) => { const id = base.get(s.skillId) || s.skillId, m = mem.get(id) || {}; m[s.memberKey] = m[s.memberKey] || s.sure ? 1 : 0; mem.set(id, m); });
			D.rows = noPlan ? [] : vp.visibleItems.filter((x) => x.sure).map((x) => {
				const id = x.skillId, up = vp.circleOf.get(id), it = item.get(up || id), low = up ? prev.get(id) : null, rar = (rowOf(id) || {}).rarity, isOff = off.has(id);
				if (low) prev.delete(id);
				const un = priced() && !isOff && rar !== 'unique' && (!it || it.pt === null || (low && low.pt === null));
				return Object.assign({}, M.tagOf(up || id), { id: id, shown: up || id, raw: null, src: 'r', pt: isOff || !it ? 0 : (it.pt || 0) + (low ? low.pt || 0 : 0), lv: it ? it.hintLevel : null, gold: rar === 'gold', uniq: rar === 'unique', off: isOff, unpriced: un, m: mem.get(id) || {}, circle: vp.circleCandidates.has(id) });
			});
			// 金スキルの前段として数えている白。親の行の下に付ける
			const ids = new Set(D.rows.map((r) => r.id)), need = new Map([...prev.values()].map((x) => [x.skillId, (x.neededFor || [])[0]]));
			prev.forEach((x, id) => {
				let p = need.get(id), n = 0;
				while (p && !ids.has(base.get(p) || p) && need.has(p) && n++ < 5) p = need.get(p);
				p = p ? base.get(p) || p : null;
				D.rows.push(Object.assign({}, M.tagOf(id), { id: id, shown: id, raw: null, src: 'r', pt: x.pt || 0, lv: x.hintLevel, unpriced: x.pt === null, m: {}, child: p && ids.has(p) ? p : 'none' }));
			});
			if (!noPlan) underGold(D, base);
			// 下位の行は、金の段階と効果のまとまりに置く（絵は自分の効果のまま）
			D.rows.forEach((r) => { if (r.child && r.child !== 'none') { const p = D.rows.find((q) => q.id === r.child); r.ph = p.ph; r.gef = p.ef[0]; } });

			// 因子周回の行
			const a = env.parent(S.A), b = env.parent(S.B), held = V.heldBy(a, b), real = S.basis === 'real' && (a || b);
			let t;
			if (real) {
				const all = S.plan.filter((id) => held.has(id)).concat([...held].filter((id) => !S.plan.includes(id) && isWhite(id) && D.fits(id)));
				t = M.totalOf(ro, set, all);
			} else if (sum) {
				t = { ids: sum.st.ids, takenIds: sum.st.takenIds, circleOf: sum.st.circleOf, rowPts: new Map([...sum.st.rowPts].map(([k, x]) => [k, x.pt])), fTot: sum.factorPt, uq: sum.uniqPt, rTot: sum.rosterPt, total: sum.total, kinds: sum.factorKinds };
			}
			t = t || { ids: S.plan, takenIds: [], circleOf: new Map(), rowPts: new Map(), fTot: 0, uq: 0, rTot: 0, total: 0, kinds: 0 };
			const plan = new Set(S.plan), rc = vp.circleOf, make = (id, own) => {
				// 本育成でも取るスキルは、本育成の側で◎と○を決める（今の画面と同じ）
				const up = t.circleOf.get(id) || rc.get(id) || null, v = t.rowPts.get(id), p = rowOf(id);
				return Object.assign({}, M.tagOf(up || id), { id: id, shown: up || id, raw: id, src: 'f', pt: own ? 0 : v || 0, own: own, unpriced: priced() && !own && (v === null || v === undefined) && (!p || p.pt !== 0), m: {}, extra: !plan.has(id), miss: (a || b) && !real && !held.has(id), unfit: !D.fits(id) });
			};
			D.fr = t.ids.map((id) => make(id, false)).concat(t.takenIds.map((id) => make(id, true)));
			D.gone = real ? S.plan.filter((id) => !held.has(id)).map((id) => Object.assign(make(id, false), { miss: true, gone: true, unpriced: false, pt: 0 })) : [];
			Object.assign(D, { rTot: t.rTot, fTot: t.fTot, uq: t.uq, total: t.total, fKinds: t.kinds, rKinds: sum ? sum.rosterKinds : 0, unpriced: sum ? sum.unpricedCount : 0, ready: !!sum,
				over: new Map(sum ? [...sum.st.rowPts].filter(([, x]) => x && x.overlap) : []), sum: sum, rPt: pt });
			return D;
		};

		/** 取る金スキルの下位の白は、金の下の「└」の1か所にまとめる。「取得しない」の印があっても前段として数えているので、灰色の行は残さない */
		function underGold(D, base) {
			const su = X.skillPtData.stepUp;
			if (!su) return;
			// 同じスキルの灰色の行と「└」の行が両方あるときは、由来の番号を「└」へ移して灰色の行を消す
			const kids = new Map(D.rows.filter((r) => r.child).map((r) => [r.id, r]));
			D.rows = D.rows.filter((r) => { const k = r.off && !r.child && kids.get(r.id); if (k) k.m = r.m; return !k; });
			const byId = new Map(D.rows.map((r) => [r.id, r]));
			D.rows.filter((g) => g.gold && !g.off && !g.child).forEach((g) => {
				const seen = new Set();
				const walk = (id) => su.prevOf(id).forEach((p) => {
					if (seen.has(p)) return;
					seen.add(p);
					const r = byId.get(base.get(p) || p);
					if (r && r !== g && !r.gold && (!r.child || r.child === 'none')) r.child = g.id;
					walk(p);
				});
				walk(g.shown);
			});
		}
		/** 並べる・足すときに使う効果。金の下の行は、金の効果に数える */
		const efOf = (r) => r.gef || r.ef[0];

		/** 効果ごとの Pt。2つ以上の効果を持つスキルは、最初の効果に数える */
		M.split = function (rows) { const o = {}; rows.forEach((r) => { if (!r.off && !r.gone) o[efOf(r)] = (o[efOf(r)] || 0) + r.pt; }); return o; };

		/* ---- 並べ方ごとのまとまり ---- */
		const CATS = M.CATS = ['コーナー', '直線', '坂', '常時', 'その他'];
		M.catOf = function (r) {
			if (r.uqr) return 'その他';
			const p = r.g.coursePos || [], any = (...k) => k.some((x) => p.includes(x));
			return any('uphill', 'downhill') ? '坂' : any('corner', 'third_corner', 'final_corner') ? 'コーナー' : any('straight', 'back_straight', 'final_straight') ? '直線' : (r.g.passive || []).length ? '常時' : 'その他';
		};
		const efi = (x) => { const i = V.EFO.indexOf(x.ef[0]); return i < 0 ? 9 : i; };
		const nest = (L, all) => { const out = []; L.filter((x) => !x.child).forEach((x) => { out.push(x); all.filter((c) => c.child === x.id && x.src === 'r').forEach((c) => out.push(c)); }); all.forEach((c) => { if (c.child && !out.includes(c)) out.push(c); }); return out; };
		M.groups = function (D) {
			const S = D.S, G = [], uqRow = uqRows(D);
			const put = (k, n, fn, o) => G.push(Object.assign({ k: k, n: n, r: D.rows.filter(fn), f: D.fr.filter(fn), m: D.gone.filter(fn), uq: 0 }, o));
			if (S.view === 'effect') V.EFO.concat('other').forEach((e) => put(e, V.EFN[e], (x) => efOf(x) === e, { uq: e === 'other' ? D.uq : 0 }));
			else if (S.view === 'source') {
				D.members.forEach((m) => { if (m.shortLabel && D.rows.some((x) => x.m[m.key] !== undefined)) G.push({ k: 'm' + m.key, n: m.shortLabel, r: D.rows.filter((x) => ((x.child && D.rows.find((q) => q.id === x.child)) || x).m[m.key] === 1), f: [], m: [], uq: 0, no: m.key }); });
				G.push({ k: 'fac', n: '因子周回', r: [], f: D.fr, m: D.gone, uq: D.uq, no: 'f' });
			} else V.PHN.forEach((n, i) => put('p' + i, i === 3 ? 'コース位置・常時' : n, (x) => x.ph === i, { turf: i < 3, uq: i === 3 ? D.uq : 0, phase: i }));
			// 因子周回の欄にカーソルがあるあいだは、因子周回の行を右の1か所に集める
			if (V.gather && S.view !== 'source') {
				G.forEach((g) => { g.f = []; g.m = []; g.uq = 0; });
				G.push({ k: 'fac', n: '因子周回', r: [], f: D.fr, m: D.gone, uq: D.uq, fac: true });
			}
			G.forEach((g) => {
				const byPh = (x, y) => (S.view === 'phase' ? 0 : x.ph - y.ph) || efi(x) - efi(y);
				g.r = nest(g.r.slice().sort((x, y) => (x.off ? 1 : 0) - (y.off ? 1 : 0) || (y.uniq ? 1 : 0) - (x.uniq ? 1 : 0) || byPh(x, y)), g.r);
				g.f = g.fac ? g.f.slice().sort((x, y) => core.compareGameOrder(x.raw, y.raw)) : g.f.slice().sort(byPh);
				const uq = g.uq ? uqRow : [];
				g.pt = [...g.r, ...g.f].reduce((s, x) => s + x.pt, 0) + g.uq;
				g.cnt = g.r.filter((x) => !x.off && !x.child).length + g.f.filter((x) => !x.own).length;
				if (g.fac) g.rows = [...uq, ...g.f, ...g.m];
				else if (g.phase === 3) g.rows = catRows(g, uq);
				else if (S.view === 'source') g.rows = [...g.r, ...uq, ...g.f, ...g.m];
				else g.rows = [...(g.r.length ? [{ h: 'o', n: g.r.filter((x) => !x.off && !x.child).length, p: g.r.reduce((s, x) => s + x.pt, 0) }, ...g.r] : []),
					...(g.f.length || g.uq || g.m.length ? [{ h: 'f', n: g.f.filter((x) => !x.own).length, p: g.f.reduce((s, x) => s + x.pt, 0) + g.uq }, ...uq, ...g.f, ...g.m] : [])];
			});
			return G.filter((g) => g.rows.length || g.turf);
		};
		/** 右の一覧に出す「いつ・どこで」。段階が無いスキルは、働く場所 */
		M.whereOf = (t) => (t.ph < 3 ? V.PHN[t.ph] : M.catOf(t));
		/** 継承固有の行。名前を指定した固有は1つずつ、残りは種類の数でまとめる（1種のPtはどれも同じ） */
		function uqRows(D) {
			if (!D.uq) return [];
			const names = D.uqNames || [], one = D.uq / D.S.uqN, rest = D.S.uqN - names.length;
			const rows = names.map((name, i) => ({ uqr: true, key: i, name: name, pt: one }));
			if (rest > 0) rows.push({ uqr: true, key: '', rest: rest, pt: one * rest });
			return rows;
		}
		/** 段階を問わないスキルを、働く場所で分ける */
		function catRows(g, uq) {
			const all = [...g.r, ...uq, ...g.f, ...g.m], out = [];
			CATS.forEach((cat) => {
				const top = all.filter((x) => !x.child && M.catOf(x) === cat), L = [];
				top.forEach((x) => { L.push(x); if (x.src === 'r') all.filter((c) => c.child === x.id).forEach((c) => L.push(c)); });
				all.forEach((c) => { if (c.child === 'none' && M.catOf(c) === cat) L.push(c); });
				if (L.length) out.push({ h: 'loc', cat: cat, n: L.filter((x) => !x.off && !x.uqr && !x.gone && !x.child && !x.own).length, p: L.reduce((s, x) => s + (x.gone ? 0 : x.pt), 0) }, ...L);
			});
			return out;
		}
		return M;
	};

	/* ---- 親が持つスキル（p.sum は3人の★の合計） ---- */
	V.heldBy = function (a, b) { const s = new Set(); [a, b].forEach((p) => { if (p) Object.keys(p.sum).forEach((id) => s.add(id)); }); return s; };
})();
