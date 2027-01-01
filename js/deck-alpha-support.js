/* js/deck-alpha-support.js — Deck (αテスト) の「オススメサポ」の計算。未所持スキルを最も多く埋める（または効率の合計が最も大きくなる）サポートカードの組を出す。
 * 探索の部品は js/support-engine.js（UmaStar のオススメサポと同じもの）。画面は js/deck-alpha.js。
 *
 * ■ 候補と数え方は UmaStar のオススメサポと同じ:
 *   - SSR・SR で、グループでなく、連続イベントを確かめてあるカード。同じキャラクターは1枚、友人は1枚まで。
 *   - ヒント・連続イベント・キャラクター共通のイベントで得られるスキルを数える。選択肢のあるイベントは、そのうち1つの選択肢だけ（結果が分かれるものは成功側）。
 *   - 金スキルを得たら、その前段の白スキルも得られるものとして数える。
 * ■ 数えるスキルは、効率が基準以上のもの（表の行とは別）。親が持つもの・読んでいないものは数えない。
 * ■ データ（JSON）は、初めて使うときに読む。
 */
(function () {
	'use strict';
	const DECK_ALPHA_SUPPORT_JS_VERSION = '2027-01-01n';
	const E = window.UmaSupportEngine;
	const FILES = ['data/support-cards.json', 'data/support-card-event-skills.json', 'data/character-event-skills.json', 'data/skill-pt.json', 'data/skill-step-up.json', 'data/skill-descriptions.json'];
	const get = (p) => fetch(p, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });

	/** 読んだ JSON から、候補のカードごとの「得られるスキル」をまとめる */
	function build([cards, cardEvents, charaEvents, skillPt, stepUp, descs]) {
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
		return { list, byId: new Map(list.map((c) => [c.id, c])), desc };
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
	const listOf = (settings, k) => (Array.isArray(settings[k]) ? settings[k].filter((x) => typeof x === 'string') : []);
	const countOf = (settings) => (settings.supN >= 1 && settings.supN <= 6 ? settings.supN : 6);
	/** 種類の指定。枚数より多くは求めない（友人は1枚まで） */
	const typesOf = (settings) => {
		const src = settings.supTy || {}, out = {};
		for (let t = 1; t <= 6; t++) { const n = Math.min(Math.floor(src[t]) || 0, t === 6 ? 1 : countOf(settings)); if (n > 0) out[t] = n; }
		return out;
	};
	/** 今の設定の条件を、solve に渡す形にする。own は本育成で得るので数えないスキル */
	function request({ K, M, settings, parents, table, own }) {
		const t = targets({ K, M, floor: settings.supMin, parents, table, own }), off = new Set(listOf(settings, 'supOff'));
		const req = { miss: t.miss.filter((id) => !off.has(id)), all: t.all, count: countOf(settings), excluded: listOf(settings, 'supEx'), typeMin: typesOf(settings),
			fixed: listOf(settings, 'supFix'), pins: listOf(settings, 'supPin') };
		return { req, unread: t.unread };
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

	window.DeckAlphaSupport = { version: DECK_ALPHA_SUPPORT_JS_VERSION, load, solve, targets, request, floorKey, floorOptions, countOf, typesOf, desc: (id) => (data && data.desc.get(id)) || '', list: () => (data ? data.list : []), card: (id) => (data && data.byId.get(id)) || null, candidates: () => (data ? data.list.map((c) => c.id) : []) };
})();
