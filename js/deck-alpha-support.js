/* js/deck-alpha-support.js — Deck (αテスト) の「オススメサポ」の計算。未所持スキルを最も多く埋める（または効率の合計が最も大きくなる）サポートカードの組を出す。
 * 探索の部品は js/support-engine.js（UmaStar のオススメサポと同じもの）。画面は js/deck-alpha.js。
 *
 * ■ 候補と数え方は UmaStar のオススメサポと同じ:
 *   - SSR・SR で、グループでなく、連続イベントを確かめてあるカード。同じキャラクターは1枚、友人は1枚まで。
 *   - ヒント・連続イベント・キャラクター共通のイベントで得られるスキルを数える。選択肢のあるイベントは、そのうち1つの選択肢だけ（結果が分かれるものは成功側）。
 *   - 金スキルを得たら、その前段の白スキルも得られるものとして数える。
 * ■ 数えるスキルは、効率が基準以上のもの（表の行とは別）。親が持つもの・読んでいないものは数えない。
 * ■ 本育成は、サポカ1枚ごとに先に計算した点の合計がいちばん上の区切り以上の組の中で、スキルの数と平均効率の両方で負けない組を並べる（front）。
 *   点の数そのものは画面に出さない。画面は js/deck-alpha-train.js。
 * ■ データ（JSON）は、初めて使うときに読む。
 */
(function () {
	'use strict';
	const DECK_ALPHA_SUPPORT_JS_VERSION = '2027-01-01o';
	const E = window.UmaSupportEngine;
	const FILES = ['data/support-cards.json', 'data/support-card-event-skills.json', 'data/character-event-skills.json', 'data/skill-pt.json', 'data/skill-step-up.json', 'data/skill-descriptions.json', 'data/deck-alpha/support-card-points.json', 'data/position-condition-skills.json'];
	const get = (p) => fetch(p, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });

	/** 読んだ JSON から、候補のカードごとの「得られるスキル」をまとめる */
	function build([cards, cardEvents, charaEvents, skillPt, stepUp, descs, points, position]) {
		const eventRow = new Map(cardEvents.entries.map((r) => [r.cardId, r]));
		const charaRow = new Map(charaEvents.entries.map((r) => [r.charaName, r]));
		const gold = new Set(skillPt.entries.filter((e) => e.rarity === 'gold').map((e) => e.skillId));
		const prev = new Map(stepUp.entries.map((e) => [e.skillId, e.prevSkillIds || []]));
		const ancestors = E.outsideAncestorsOf((id) => prev.get(id) || []);
		const expand = (ids) => { const out = new Set(); ids.forEach((id) => { out.add(id); if (gold.has(id)) ancestors(id).forEach((p) => out.add(p)); }); return [...out]; };
		const checked = (id) => { const r = eventRow.get(id); return !!r && (r.status === 'done' || r.status === 'none'); };
		const events = (row, key, scope) => E.outsideEventsOf(row, key).map((ev) => ({ scope, idx: ev.idx, alts: ev.alts.map(expand) }));
		const list = cards.entries.filter((c) => (c.rarity === 'SSR' || c.rarity === 'SR') && c.isGroup === false && checked(c.id)).map((c) => ({
			id: c.id, title: c.title, chara: c.charaName, rarity: c.rarity, type: c.type, typeOrder: c.typeOrder,
			hint: expand(c.dataStatus && c.dataStatus.hint === 'done' ? (c.hintSkills || []).map((s) => s.skillId).filter(Boolean) : []),
			events: events(eventRow.get(c.id), 'chain', 'card').concat(events(charaRow.get(c.charaName), 'events', 'chara')),
		})).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
		const desc = new Map(descs.entries.map((e) => [e.skillId, e.text]));
		const order = new Map(cards.entries.map((c, i) => [c.id, i]));   // 実装の順（大きいほど新しい）。サポカを選ぶ一覧の並べ替えに使う
		list.forEach((c) => { c.at = order.get(c.id); });
		return { list, byId: new Map(list.map((c) => [c.id, c])), desc, points, behind: new Set(position.entries.map((e) => e.skillId)) };
	}
	let loading = null, data = null;
	/** データを読む。失敗したら、次に呼んだときに読み直す */
	function load() {
		if (!loading) loading = Promise.all(FILES.map(get)).then((j) => { data = build(j); return data; }).catch((e) => { loading = null; throw e; });
		return loading;
	}

	const RANK_DEADLINE_MS = 5000; // 2位以下は条件が厳しく、遅い端末では 1.5 秒で終わらないことがある

	/* ---------- 数えるスキル（効率の基準） ---------- */
	const FLOORS = { 5.6: 5.6, '5.0': 5, 4.4: 4.4, '4.0': 4, 3.5: 3.5, all: 0 };
	const ORDER = ['5.6', '5.0', '4.4', '4.0', '3.5', 'all'];
	const floorKey = (v) => (ORDER.includes(v) ? v : '4.4');
	/** 効率が基準以上のスキルの id（一覧の順） */
	const floorIds = (K, key) => Object.keys(K.EFF).filter((id) => K.EFF[id] >= FLOORS[floorKey(key)]).sort((a, b) => K.skill(a).order - K.skill(b).order);
	const floorOptions = (K) => ORDER.map((k) => ({ v: k, label: (k === 'all' ? 'すべて' : k + '以上') + '（' + floorIds(K, k).length + '種）' }));
	/** 親と祖のうち、数に入れる人（紐づけた祖は紐づけた先の親） */
	const peopleOf = (M, p) => [p].concat((p.gp || []).map((g) => (g && g.link != null ? M.byId.get(g.link) || null : g))).slice(0, M.gpOn ? 3 : 1);
	/**
	 * 数える対象。parents は選んだ親、table は技能試験の表の行の id（Set）、own は本育成で得るので数えない id（Set か null）。
	 * 返り値: all（対象の id）・miss（親が持たず、読んである id）・unread（親のだれかが読んでいないので数えない数）
	 */
	function targets({ K, M, floor, parents, table, own }) {
		const all = floorIds(K, floor).filter((id) => !(own && own.has(id)));
		const people = parents.flatMap((p) => peopleOf(M, p)).filter(Boolean);
		// 読んだ印の無い人は、表の行だけを読んだものとする
		const read = (m, id) => (m.read && typeof m.read.ids === 'string' ? K.wasRead(m, id) === true : table.has(id));
		const lack = all.filter((id) => !parents.some((p) => M.famHas(p, id)));
		const miss = lack.filter((id) => people.every((m) => read(m, id)));
		return { all, miss, unread: lack.length - miss.length };
	}
	/* 種類・指定・ピン止めは、本育成と因子周回で別々に覚える（除外したカードと外したスキルは共通）。本育成はいつも6枚 */
	const OWN_KEYS = { supTy: 'supOwnTy', supFix: 'supOwnFix', supPin: 'supOwnPin' };
	const keyOf = (mode, k) => (mode === 'own' && OWN_KEYS[k]) || k;
	const modeOf = (settings) => (settings.supMode === 'own' ? 'own' : 'fac');
	const listOf = (settings, k) => { const v = settings[keyOf(modeOf(settings), k)]; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };
	const countOf = (settings) => (modeOf(settings) === 'fac' && settings.supN >= 1 && settings.supN <= 6 ? settings.supN : 6);
	/** 種類の指定。枚数より多くは求めない（友人は1枚まで） */
	const typesOf = (settings) => {
		const src = settings[keyOf(modeOf(settings), 'supTy')] || {}, out = {};
		for (let t = 1; t <= 6; t++) { const n = Math.min(Math.floor(src[t]) || 0, t === 6 ? 1 : countOf(settings)); if (n > 0) out[t] = n; }
		return out;
	};
	/** 因子周回の設定の条件を、solve に渡す形にする。own は本育成で得るので数えないスキル */
	function request({ K, M, settings, parents, table, own }) {
		const t = targets({ K, M, floor: settings.supMin, parents, table, own }), off = new Set(listOf(settings, 'supOff'));
		const req = { miss: t.miss.filter((id) => !off.has(id)), all: t.all, count: countOf(settings), excluded: listOf(settings, 'supEx'), typeMin: typesOf(settings),
			fixed: listOf(settings, 'supFix'), pins: listOf(settings, 'supPin') };
		return { req, unread: t.unread };
	}

	/* ---------- 本育成: 練習性能がいちばん上の段の組の中で、スキルの数と平均効率で勝ち残る組 ---------- */
	/* 脚質のタグが無いスキルと、選んだ脚質のタグがあるスキルを数える。逃げは、中団・後方の位置が要るスキル（UmaStar と同じ一覧）も数えない */
	const STYLES = ['nige', 'senko', 'sashi', 'oikomi'];
	const styleOf = (settings) => (STYLES.includes(settings.supStyle) ? settings.supStyle : '');
	const styled = (K, style) => (id) => { if (!style) return true; const s = K.skill(id).style || []; return (!s.length || s.includes(style)) && !(style === 'nige' && data.behind.has(id)); };
	/**
	 * 本育成の設定の条件を、front に渡す形にする。own は育成ウマ娘だけで得るので数えないスキル、
	 * chara は育成ウマ娘の名前（同じキャラのサポカは出さない）。データを読んだあと（load）に呼ぶ。
	 */
	function trainRequest({ K, M, settings, parents, table, own, chara }) {
		const t = targets({ K, M, floor: settings.supMin, parents, table, own }), off = new Set(listOf(settings, 'supOff')), ok = styled(K, styleOf(settings));
		const req = { miss: t.miss.filter((id) => !off.has(id) && ok(id)), all: t.all, excluded: listOf(settings, 'supEx'), typeMin: typesOf(settings),
			fixed: listOf(settings, 'supFix'), pins: listOf(settings, 'supPin'), eff: K.EFF, chara: chara || '' };
		return { req, unread: t.unread };
	}

	/** ビット列の重みの合計を引く表（8ビットずつ）。重みが無ければ、立っているビットの数 */
	function valueOf(weights, W) {
		if (!weights) return (m) => { let n = 0; for (let i = 0; i < W; i++) n += E.outsidePopcount32(m[i]); return n; };
		const t = new Float64Array(W * 1024);
		for (let b = 0; b < W * 4; b++) for (let v = 1; v < 256; v++) t[b * 256 + v] = t[b * 256 + (v & (v - 1))] + (weights[b * 8 + 31 - Math.clz32(v & -v)] || 0);
		return (m) => { let n = 0; for (let i = 0; i < W; i++) { const x = m[i], b = i * 1024; n += t[b + (x & 255)] + t[b + 256 + ((x >>> 8) & 255)] + t[b + 512 + ((x >>> 16) & 255)] + t[b + 768 + (x >>> 24)]; } return n; };
	}
	/** 長い計算の合間に画面へ順番を返す。stale() が true なら、そこでやめる */
	const STOP = {};
	function breather(stale) {
		let last = Date.now();
		return async () => {
			if (Date.now() - last < 30) return;
			await new Promise((ok) => setTimeout(ok, 0));
			last = Date.now();
			if (stale && stale()) throw STOP;
		};
	}
	/**
	 * 入れ替えを繰り返して良い組を探し（同じ入力なら同じ結果）、途中で条件を満たした組をすべて seen に渡す。opts: [{ card, chara, type, pts, m }]
	 * cons: count・weights（ビット列の添え字 → 重み。null は数）・req（ビット列か null）・typeMin・friendLeft・cut（点の合計の区切り）・starts
	 */
	async function trainSearch(opts, W, cons, seen, rest) {
		const { count, weights, req, typeMin, friendLeft, cut, starts } = cons;
		const types = Object.entries(typeMin).map(([t, n]) => [Number(t), n]);
		const value = valueOf(weights, W);
		const or = (list) => { const m = new Int32Array(W); for (const o of list) for (let i = 0; i < W; i++) m[i] |= o.m[i]; return m; };
		const allowed = (o, others) => !others.some((x) => x.chara === o.chara)
			&& !(o.type === E.OUTSIDE_FRIEND_TYPE && others.filter((x) => x.type === o.type).length >= friendLeft);
		// 小さいほど良い順に比べる鍵: 種類と枚数の不足・区切りに足りない点・入らないピン・（大きいほど良い）重みの合計・点。
		// limit より悪いと分かった所でやめる（null）
		const rate = (picks, limit) => {
			let short = Math.max(0, count - picks.length), pts = 0;
			for (const [t, n] of types) { let have = 0; for (const o of picks) if (o.type === t) have++; short += Math.max(0, n - have); }
			for (const o of picks) pts += o.pts;
			const lack = Math.max(0, cut - pts);
			if (limit && (short > limit[0] || (short === limit[0] && lack > limit[1]))) return null;
			const cov = or(picks);
			let pin = 0; if (req) for (let i = 0; i < W; i++) pin += E.outsidePopcount32(req[i] & ~cov[i]);
			if (!short && !lack && !pin) seen(picks, cov);
			return [short, lack, pin, -value(cov), -pts];
		};
		const less = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
		const unit = weights ? 1000 : 1; // 効率の重み（1000倍）を、種類数とおよそ同じ大きさにする
		const solo = opts.map((o) => [o, value(o.m) / unit]);
		const top = (f, n) => solo.slice().sort((a, b) => f(b) - f(a)).slice(0, n).map((x) => x[0]);
		const pool = [...new Set([].concat(top((x) => x[1] * 100 + x[0].pts, 32), top((x) => x[1] * 15 + x[0].pts, 32), top((x) => x[0].pts, 20), ...types.map(([t]) => top((x) => (x[0].type === t ? 1e6 : 0) + x[0].pts + x[1] * 30, 10))))];
		// 点をどれだけ重く見るかを変えた出発点から、1枚の入れ替えと2枚の入れ替えで良くする
		for (const lambda of starts) {
			const picks = [];
			while (picks.length < count) {
				const cov = or(picks); let pick = null, score = -Infinity;
				for (const o of opts) {
					if (!allowed(o, picks)) continue;
					const lack = types.find(([t, n]) => picks.filter((x) => x.type === t).length < n);
					if (lack && o.type !== lack[0]) continue;
					const gain = value(o.m.map((w, i) => w & ~cov[i])) / unit + lambda * o.pts;
					if (gain > score) { score = gain; pick = o; }
				}
				if (!pick) break;
				picks.push(pick);
				await rest();
			}
			let key = rate(picks);
			for (let again = true; again;) {
				again = false;
				for (let i = 0; i < picks.length; i++) {
					const others = picks.filter((_, k) => k !== i);
					for (const o of opts) {
						if (!allowed(o, others)) continue;
						const next = others.concat(o), k = rate(next, key);
						if (k && less(k, key)) { picks[i] = o; key = k; again = true; }
					}
					await rest();
				}
				if (again) continue;
				for (let i = 0; i < picks.length && !again; i++) for (let j = i + 1; j < picks.length && !again; j++) {
					const others = picks.filter((_, k) => k !== i && k !== j);
					for (let a = 0; a < pool.length && !again; a++) {
						if (!allowed(pool[a], others)) continue;
						const one = others.concat(pool[a]);
						for (let b = a + 1; b < pool.length; b++) {
							if (!allowed(pool[b], one)) continue;
							const next = one.concat(pool[b]), k = rate(next, key);
							if (k && less(k, key)) { picks[i] = pool[a]; picks[j] = pool[b]; key = k; again = true; break; }
						}
						await rest();
					}
				}
			}
		}
	}

	/**
	 * 本育成の組を並べる。練習性能がいちばん上の段の組の中で（無ければ次の段）、埋まる数と平均効率の両方で負ける組を除き、数の多い順に返す。
	 * 返り値: { sets: [{ ids（6枚まで。指定したカードが先）, n（埋まる種数）, avg（埋まるスキルの効率の平均）, parts: [{ id, add }] }], low（上の段の組が無く、下の段から出した） }
	 * stale() が true になったら null。
	 */
	async function front({ miss, excluded, typeMin, fixed, pins, eff, chara }, stale) {
		const { list, byId, points } = await load();
		const W = Math.max(1, Math.ceil(miss.length / 32)), idx = new Map(miss.map((id, i) => [id, i]));
		const mk = (ids) => E.outsideMaskOf(ids.map((id) => idx.get(id)).filter((i) => i !== undefined), W);
		const canDom = (x, o) => !(x.type === E.OUTSIDE_FRIEND_TYPE && o.type !== E.OUTSIDE_FRIEND_TYPE);
		const missSet = new Set(miss), pt = points.points;
		const charas = new Set(chara ? [chara] : []), held = [];
		(fixed || []).forEach((id) => { const c = byId.get(id); if (c && held.length < 6 && !charas.has(c.chara)) { charas.add(c.chara); held.push(c); } });
		const heldSkills = held.map((c) => skillsOf(c, { picks: [] }, missSet)), got = mk(heldSkills.flat());
		const ex = new Set(excluded), opts = [];
		list.filter((c) => !ex.has(c.id) && !charas.has(c.chara) && c.id in pt).forEach((c) => {
			let o = [{ m: mk(c.hint), card: c.id, ssr: c.rarity === 'SSR' ? 1 : 0, picks: [], type: c.typeOrder }];
			['card', 'chara'].forEach((scope) => { o = E.outsideFoldEvents(o, c.events.filter((ev) => ev.scope === scope), mk, canDom, scope); });
			// 指定したカードで埋まる分は、数えない
			o.forEach((x) => opts.push({ card: c.id, chara: c.chara, type: c.typeOrder, pts: pt[c.id], m: x.m.map((w, i) => w & ~got[i]), ref: x }));
		});
		const need = {};
		Object.entries(typeMin || {}).forEach(([t, n]) => { const left = n - held.filter((c) => c.typeOrder === Number(t)).length; if (left > 0) need[t] = left; });
		const thousand = miss.map((id) => Math.round((eff[id] || 0) * 1000));
		const count = 6 - held.length;
		const pin = (pins || []).filter((id) => idx.has(id)), req = pin.length ? mk(pin).map((w, i) => w & ~got[i]) : null;
		const count1 = valueOf(null, W), sumOf = valueOf(thousand, W), n0 = count1(got), s0 = sumOf(got);
		// 効率の重みは、全部の効率の合計と、効率が低いスキルを引く3通り（低いほうから4割・7割・9割の値を引く）
		const order = thousand.slice().sort((a, b) => a - b), at = (r) => order[Math.floor((order.length - 1) * r)] || 0;
		const objectives = [null, thousand].concat([0.4, 0.7, 0.9].map((r) => { const line = at(r); return thousand.map((v) => v - line); }));
		const friendLeft = Math.max(0, E.OUTSIDE_FRIEND_MAX - held.filter((c) => c.typeOrder === E.OUTSIDE_FRIEND_TYPE).length);
		const have = held.reduce((n, c) => n + (pt[c.id] || 0), 0);
		const cuts = points.cuts.slice().reverse().concat(-Infinity);
		const best = new Map(); // 埋まる数 → その数でいちばん効率の合計が大きい組
		const seen = (picks, cov) => {
			const n = n0 + count1(cov), sum = s0 + sumOf(cov), old = best.get(n);
			if (!old || sum > old.sum) best.set(n, { n, sum, picks: picks.slice() });
		};
		const rest = breather(stale);
		let low = false;
		try {
			for (const cut of cuts) {
				const cons = { count, req, typeMin: need, friendLeft, cut: cut - have };
				// 区切りに届くかを、まず数だけで確かめる
				await trainSearch(opts, W, Object.assign({ weights: null, starts: [0.02, 0.15, 1000] }, cons), seen, rest);
				if (!best.size) { low = true; continue; }
				for (const weights of objectives.slice(1)) await trainSearch(opts, W, Object.assign({ weights, starts: [0.02, 0.3] }, cons), seen, rest);
				break;
			}
		} catch (e) { if (e === STOP) return null; throw e; }
		const sets = [];
		let topAvg = -1;
		const most = Math.max(0, ...best.keys());
		// 数がいちばん多い組の半分に届かない組は、平均が高くても出さない
		[...best.values()].filter((x) => x.n * 2 >= most).sort((a, b) => b.n - a.n).forEach((x) => {
			const avg = x.n ? x.sum / x.n / 1000 : 0;
			if (Math.round(avg * 100) <= Math.round(topAvg * 100)) return;
			topAvg = avg;
			// 1枚ずつ、新しく埋まる数の多いカードから数える（指定したカードが先）
			const left = new Set(miss), parts = [];
			const take = (id, skills) => { const add = skills.filter((s) => left.has(s)); add.forEach((s) => left.delete(s)); parts.push({ id, add }); };
			held.forEach((c, i) => take(c.id, heldSkills[i]));
			const want = new Set(miss), free = x.picks.map((o) => ({ id: o.card, skills: skillsOf(byId.get(o.card), o.ref, want) })).sort((a, b) => (a.id < b.id ? -1 : 1));
			while (free.length) {
				free.sort((a, b) => b.skills.filter((s) => left.has(s)).length - a.skills.filter((s) => left.has(s)).length);
				const c = free.shift(); take(c.id, c.skills);
			}
			sets.push({ ids: parts.map((p) => p.id), n: x.n, avg, parts });
		});
		return { sets, low: low && sets.length > 0 };
	}

	/** 選んだ選択肢 o で、そのカードから得られるスキル。未所持スキルに関わらないイベントは、一覧のスキルを最も多く得る選択肢とみなす */
	function skillsOf(card, o, want) {
		const out = new Set(card.hint);
		card.events.forEach((ev) => {
			const p = o.picks.find((x) => x.scope === ev.scope && x.eventIndex === ev.idx);
			const n = (al) => al.filter((id) => want.has(id)).length;
			(p ? ev.alts[p.choiceIndex] : ev.alts.reduce((a, b) => (n(b) > n(a) ? b : a))).forEach((id) => out.add(id));
		});
		return [...out];
	}

	/**
	 * 未所持スキルを最も多く埋める組を探す。eff（スキルの id → 効率）を渡すと、種類数でなく、埋まるスキルの効率の合計が最も大きい組を探す。
	 *   miss … 未所持スキルの id／all … 一覧のスキルの id 全部／count … 枚数（1〜6）／excluded … 除外したカードの id
	 *   typeMin … { 種類の番号: 最低の枚数 }／fixed … 残りの枠（6 − 枚数）に指定したカードの id／pins … 必ず入れるスキルの id
	 *   rankEff … 同点の並びに使う効率（id → 効率）。種類数で選ぶときは種類数が同じ組を効率の順に、効率で選ぶときは効率が同じ組を種類数の順にする
	 *   avoid … 上の順位の組（選んだカードの id の配列）の配列。渡すと、どの組とも2枚以上違う組を探す（2位以下）
	 * 種類の指定と友人の上限は、選ぶカードにだけ効く（指定したカードは数えない）。指定したカードで得られるものは、先に埋まったものとして数える。
	 * 返り値（条件を満たす組が無ければ null）: { fixed・cards: [{ id, title, chara, rarity, type, typeOrder, add（新しく埋まる未所持スキル）, skills（得られるスキル全部） }]（cards は埋まる数の多い順）,
	 *   got（埋まる種数）, rest（除外していないカードを足せば得られるもの・除外したカードでだけ得られるもの）, never（どのカードでも得られないもの）, partial（締め切りで止めた） }
	 */
	async function solve({ miss, all, count, excluded, eff, rankEff, typeMin, fixed, pins, avoid }) {
		// 効率は小数第3位まであるので、1000倍の整数で比べる
		const thousand = (map, id) => Math.round(((map && map[id]) || 0) * 1000);
		// rankEff が無いとき（今の画面）は、同点の並びを決めない
		const weight = !rankEff ? (eff ? (id) => thousand(eff, id) : () => 1) : eff ? (id) => thousand(eff, id) * 1000 + 1 : (id) => 1e7 + thousand(rankEff, id);
		const lower = !!(avoid && avoid.length);
		const { list, byId } = await load();
		const W = Math.max(1, Math.ceil(miss.length / 32)), idx = new Map(miss.map((id, i) => [id, i]));
		const mk = (ids) => E.outsideMaskOf(ids.map((id) => idx.get(id)).filter((i) => i !== undefined), W);
		// 友人は1枚までなので、友人の選択肢だけを残して友人以外を落とさない
		const canDom = (x, o) => !(x.type === E.OUTSIDE_FRIEND_TYPE && o.type !== E.OUTSIDE_FRIEND_TYPE);
		const missSet = new Set(miss), want = new Set(all);
		const info = (c) => { const { hint, events, ...rest } = c; return rest; };
		const charas = new Set(), held = [];
		(fixed || []).forEach((id) => { const c = byId.get(id); if (c && held.length < 6 - count && !charas.has(c.chara)) { charas.add(c.chara); held.push({ ...info(c), skills: skillsOf(c, { picks: [] }, missSet) }); } });
		const ex = new Set(excluded), byChara = new Map();
		list.filter((c) => !ex.has(c.id) && !charas.has(c.chara)).forEach((c) => {
			let o = [{ m: mk(c.hint), card: c.id, ssr: c.rarity === 'SSR' ? 1 : 0, picks: [], type: c.typeOrder }];
			['card', 'chara'].forEach((scope) => { o = E.outsideFoldEvents(o, c.events.filter((ev) => ev.scope === scope), mk, canDom, scope); });
			if (!byChara.has(c.chara)) byChara.set(c.chara, []);
			byChara.get(c.chara).push(...o);
		});
		// 種類の指定を満たすためだけのカードもあるので、指定した種類は、何も埋めなくても残す
		// 2位以下は、同じキャラクターの別のカードどうしでは落とさない（上の順位で使ったカードの代わりになるものが消えるため）
		const groups = [...byChara.keys()].sort().map((key) => ({ key, options: (lower ? byChara.get(key) : E.outsidePareto(byChara.get(key), canDom)).filter((o) => E.outsideMaskPop(o.m) > 0 || (typeMin && typeMin[o.type])) })).filter((g) => g.options.length);
		const cons = { friendType: E.OUTSIDE_FRIEND_TYPE, friendMax: E.OUTSIDE_FRIEND_MAX, typeMin: typeMin || {}, weights: eff || rankEff ? miss.map(weight) : null, bases: [mk(held.flatMap((c) => c.skills))] };
		if (lower) { cons.avoid = avoid.map((ids) => new Set(ids)); cons.maxShare = Math.max(0, count - 2); }
		const req = (pins || []).filter((id) => idx.has(id));
		if (req.length) cons.req = mk(req);
		const r = await E.outsideRunAsync(E.outsideEngine(groups, W, count, cons), lower ? RANK_DEADLINE_MS : E.OUTSIDE_DEADLINE_MS, E.OUTSIDE_SLICE_MS);
		// 指定もピンも無ければ、選ぶカードが無くても「0枚の組」（未所持スキルが無い・全部除外）
		if (!r.best && (lower || req.length || Object.keys(typeMin || {}).length)) return null;
		return finish(r, held);

		function finish(r, held) {
			const left = new Set(miss), cards = [];
			const take = (x) => { const has = new Set(x.skills), add = miss.filter((id) => left.has(id) && has.has(id)); add.forEach((id) => left.delete(id)); x.add = add; return x; };
			held.forEach(take);
			const rem = (r.best ? r.best.picks : []).map((x) => ({ card: byId.get(x.card), skills: skillsOf(byId.get(x.card), x.ref, want) })).sort((a, b) => (a.card.id < b.card.id ? -1 : 1));
			const gain = (x) => x.skills.reduce((n, id) => n + (left.has(id) ? weight(id) : 0), 0);
			while (rem.length) {
				// 1枚決めるごとに並べ直す（同じ数なら前の並びのまま＝未所持スキルをもともと多く持つカードが先）
				rem.sort((a, b) => gain(b) - gain(a));
				const x = rem.shift();
				cards.push(take({ ...info(x.card), skills: x.skills }));
			}
			const can = new Set(); list.forEach((c) => { c.hint.forEach((id) => can.add(id)); c.events.forEach((ev) => ev.alts.forEach((al) => al.forEach((id) => can.add(id)))); });
			return { fixed: held, cards, got: miss.length - left.size, rest: miss.filter((id) => left.has(id) && can.has(id)), never: miss.filter((id) => !can.has(id)), partial: r.partial };
		}
	}

	window.DeckAlphaSupport = { version: DECK_ALPHA_SUPPORT_JS_VERSION, load, solve, front, targets, request, trainRequest, styleOf, floorKey, floorOptions, keyOf, modeOf, countOf, typesOf, desc: (id) => (data && data.desc.get(id)) || '', list: () => (data ? data.list : []), card: (id) => (data && data.byId.get(id)) || null, candidates: () => (data ? data.list.map((c) => c.id) : []) };
})();
