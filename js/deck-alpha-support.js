/* js/deck-alpha-support.js — Deck (αテスト) の「オススメサポ」の計算。未所持スキルを最も多く埋める（または効率の合計が最も大きくなる）サポートカードの組を出す。
 * 探索の部品は js/support-engine.js（UmaStar のオススメサポと同じもの）。画面は js/deck-alpha.js。
 *
 * ■ 候補と数え方は UmaStar のオススメサポと同じ:
 *   - SSR・SR で、グループでなく、連続イベントを確かめてあるカード。同じキャラクターは1枚、友人は1枚まで。
 *   - ヒント・連続イベント・キャラクター共通のイベントで得られるスキルを数える。選択肢のあるイベントは、そのうち1つの選択肢だけ（結果が分かれるものは成功側）。
 *   - 金スキルを得たら、その前段の白スキルも得られるものとして数える。
 * ■ データ（5つの JSON）は、初めて使うときに読む。
 */
(function () {
	'use strict';
	const DECK_ALPHA_SUPPORT_JS_VERSION = '2026-12-27a';
	const E = window.UmaSupportEngine;
	const FILES = ['data/support-cards.json', 'data/support-card-event-skills.json', 'data/character-event-skills.json', 'data/skill-pt.json', 'data/skill-step-up.json'];
	const get = (p) => fetch(p, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });

	/** 読んだ JSON から、候補のカードごとの「得られるスキル」をまとめる */
	function build([cards, cardEvents, charaEvents, skillPt, stepUp]) {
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
		return { list, byId: new Map(list.map((c) => [c.id, c])) };
	}
	let loading = null, data = null;
	/** データを読む。失敗したら、次に呼んだときに読み直す */
	function load() {
		if (!loading) loading = Promise.all(FILES.map(get)).then((j) => { data = build(j); return data; }).catch((e) => { loading = null; throw e; });
		return loading;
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
	 * 返り値: { cards: [{ id, title, chara, rarity, type, typeOrder, add（新しく埋まる未所持スキル）, skills（得られるスキル全部） }]（埋まる数の多い順）,
	 *   got（埋まる種数）, rest（除外していないカードを足せば得られるもの・除外したカードでだけ得られるもの）, never（どのカードでも得られないもの）, partial（締め切りで止めた） }
	 */
	async function solve({ miss, all, count, excluded, eff }) {
		// 効率は小数第3位まであるので、1000倍の整数で比べる
		const weight = eff ? (id) => Math.round((eff[id] || 0) * 1000) : () => 1;
		const { list, byId } = await load();
		const W = Math.max(1, Math.ceil(miss.length / 32)), idx = new Map(miss.map((id, i) => [id, i]));
		const mk = (ids) => E.outsideMaskOf(ids.map((id) => idx.get(id)).filter((i) => i !== undefined), W);
		// 友人は1枚までなので、友人の選択肢だけを残して友人以外を落とさない
		const canDom = (x, o) => !(x.type === E.OUTSIDE_FRIEND_TYPE && o.type !== E.OUTSIDE_FRIEND_TYPE);
		const ex = new Set(excluded), byChara = new Map();
		list.filter((c) => !ex.has(c.id)).forEach((c) => {
			let o = [{ m: mk(c.hint), card: c.id, ssr: c.rarity === 'SSR' ? 1 : 0, picks: [], type: c.typeOrder }];
			['card', 'chara'].forEach((scope) => { o = E.outsideFoldEvents(o, c.events.filter((ev) => ev.scope === scope), mk, canDom, scope); });
			if (!byChara.has(c.chara)) byChara.set(c.chara, []);
			byChara.get(c.chara).push(...o);
		});
		const groups = [...byChara.keys()].sort().map((key) => ({ key, options: E.outsidePareto(byChara.get(key), canDom).filter((o) => E.outsideMaskPop(o.m) > 0) })).filter((g) => g.options.length);
		const r = await E.outsideRunAsync(E.outsideEngine(groups, W, count, { friendType: E.OUTSIDE_FRIEND_TYPE, friendMax: E.OUTSIDE_FRIEND_MAX, weights: eff ? miss.map(weight) : null }), E.OUTSIDE_DEADLINE_MS, E.OUTSIDE_SLICE_MS);

		const left = new Set(miss), want = new Set(all), cards = [];
		const rem = (r.best ? r.best.picks : []).map((x) => ({ card: byId.get(x.card), skills: skillsOf(byId.get(x.card), x.ref, want) })).sort((a, b) => (a.card.id < b.card.id ? -1 : 1));
		const gain = (x) => x.skills.reduce((n, id) => n + (left.has(id) ? weight(id) : 0), 0);
		while (rem.length) {
			// 1枚決めるごとに並べ直す（同じ数なら前の並びのまま＝未所持スキルをもともと多く持つカードが先）
			rem.sort((a, b) => gain(b) - gain(a));
			const x = rem.shift(), { hint, events, ...info } = x.card;
			const has = new Set(x.skills), add = miss.filter((id) => left.has(id) && has.has(id));
			add.forEach((id) => left.delete(id));
			cards.push({ ...info, add, skills: x.skills });
		}
		const can = new Set(); list.forEach((c) => { c.hint.forEach((id) => can.add(id)); c.events.forEach((ev) => ev.alts.forEach((al) => al.forEach((id) => can.add(id)))); });
		return { cards, got: miss.length - left.size, rest: miss.filter((id) => left.has(id) && can.has(id)), never: miss.filter((id) => !can.has(id)), partial: r.partial };
	}

	window.DeckAlphaSupport = { version: DECK_ALPHA_SUPPORT_JS_VERSION, load, solve, card: (id) => (data && data.byId.get(id)) || null, candidates: () => (data ? data.list.map((c) => c.id) : []) };
})();
