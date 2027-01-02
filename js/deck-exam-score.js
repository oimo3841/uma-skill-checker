/* js/deck-exam-score.js — 技能試験の計画用：サポカ6枚・育成ウマ娘・親から取れるスキルを、決めたスキルPt の範囲で取ったときの評価点（ボーナス込）の合計の最大。
 *
 * ■ 式（一般に知られている形）: 1系統の点 = 基礎評価点の合計 × 適性の倍率 + いちばん上のスキルのボーナス（白 400・金 1200）
 *   - 適性の倍率: S・A 1.1 ／ B・C 0.9 ／ D・E・F 0.8 ／ G 0.7。脚質と距離だけに掛かり、芝・ダートには掛からない。
 *   - 脚質と距離の両方が条件なら掛け合わせる。同じ軸に2つ以上（先行／差し など）あれば、適性の高いほう1つ。条件が無ければ 1。
 *   - ◎ は基礎評価点が増えるだけで、ボーナスは増えない。金を取ると、下の白のボーナスの代わりに金のボーナスが付く。
 * ■ 白の基礎評価点は、公開中の効率のデータから戻した値。データに無いスキルと金は、下のきまりで決める（1件ずつの表は持たない）。
 * ■ 本番の途中の点や、取るスキルの一覧は扱わない。育成の前に編成を比べるための目安。 */
(function (G) {
	'use strict';
	const DECK_EXAM_SCORE_JS_VERSION = '2027-01-02q';
	const RATE = { S: 1.1, A: 1.1, B: 0.9, C: 0.9, D: 0.8, E: 0.8, F: 0.8, G: 0.7 };
	const BONUS = { white: 400, gold: 1200 };
	const DOUBLE = 45; // ○ を ◎ にしたときに増える基礎評価点

	/** 白の基礎評価点（データに無いときのきまり）: 必要Pt と、条件のスキル（緑）か・効果の種類から */
	function whiteBase(pt, tags) {
		const e = tags.effect || [], only = (...k) => e.length > 0 && e.every((x) => k.includes(x));
		if ((tags.passive || []).length) return pt <= 90 ? 129 : pt <= 150 ? 174 : pt <= 250 ? 217 : 434;
		if (pt >= 200) return 263;
		if (only('vision')) return 85;
		if (only('course_sense', 'lane_change', 'start_good')) return pt <= 130 ? 129 : 174;
		if (only('temptation_time') || pt === 150) return 174;
		return 217;
	}
	/** 金を取ったときの、下の白も合わせた基礎評価点: 下の白の合計と、金の必要Pt から */
	function goldTotal(under, pt) {
		if (!under) return 508;
		if (under < 170) return 334;                         // 85・129
		if (under === 174) return pt >= 140 ? 394 : 461;     // 174（○＋◎ の 129+45 も 174。金は 130 Pt なので 461）
		if (under === 217 && pt <= 120) return 334;
		return under >= 263 ? 633 : 508;                     // 217・262（217+45）／263
	}

	/** 説明文の条件が「○m」で書かれたスキル（超長距離回復○ など）を、距離の区分に直す。根幹距離は区分でないので倍率は無い */
	const BAND = { short: [1000, 1400], mile: [1401, 1800], medium: [1801, 2400], long: [2401, 3600] };
	const bandsOf = (r) => (r && (r.min || r.max) ? Object.keys(BAND).filter((k) => (r.min || 0) <= BAND[k][1] && (r.max || 9999) >= BAND[k][0]) : []);
	/** 適性 { nige: 'A', … , short: 'A', … } から、そのスキルの倍率。適性に無い軸は A とみなす */
	function rateOf(tags, apt) {
		const axis = (list) => (list && list.length ? Math.max(...list.map((k) => RATE[(apt && apt[k]) || 'A'])) : 1);
		return axis(tags.style) * axis(tags.distance);
	}

	function make(src) {
		const S = new Map();
		src.master.skills.concat(src.extended.entries).forEach((s) => { const tags = s.tags || {}, d = tags.distance && tags.distance.length ? tags.distance : bandsOf(s.raceDistance); S.set(s.id, { id: s.id, name: s.name, tags: { ...tags, distance: d } }); });
		src.pt.entries.forEach((e) => { const s = S.get(e.skillId); if (s) { s.pt = e.pt; s.rar = e.rarity; } });
		src.stepUp.entries.forEach((e) => { const s = S.get(e.skillId); if (s) { s.prev = e.prevSkillIds || []; s.root = e.hintRootSkillId; } });
		const known = new Map(src.efficiency.entries.map((e) => [e.skillId, e.score]));
		const under = (id) => { const out = []; for (let p = (S.get(id).prev || [])[0]; p && S.has(p); p = (S.get(p).prev || [])[0]) out.push(p); return out; };
		const isDouble = (s) => s.rar === 'white' && s.root && s.root !== s.id;
		S.forEach((s) => {
			if (s.rar !== 'white' || s.pt == null) return;
			// 公開中の評価点は「適性 A のとき」の値。倍率とボーナスを外して基礎に戻す
			s.base = isDouble(s) ? DOUBLE : known.has(s.id) ? Math.round((known.get(s.id) - BONUS.white) / rateOf(s.tags, null)) : whiteBase(s.pt, s.tags);
		});
		const doubleOf = new Map();
		S.forEach((s) => {
			if (s.pt == null) return;
			s.under = under(s.id); s.line = s.under.length ? s.under[s.under.length - 1] : s.id;
			const sum = s.under.reduce((n, p) => n + (S.get(p).base || 0), 0);
			if (s.rar === 'white') s.total = sum + s.base;
			else if (s.rar === 'gold') s.total = goldTotal(sum, s.pt);
			if (isDouble(s)) doubleOf.set(s.root, s.id);
		});
		const R = src.rules, off = R.hintDiscountPercent, cap = R.hintLevelMax;
		const price = (s, lv, status) => Math.floor(s.pt * (100 - (lv ? off[lv - 1] : 0) - status) / 100);

		/* サポカごとの入手元: 練習のヒントと、イベント（選択肢ごと） */
		const row = new Map(src.cardEvents.entries.map((r) => [r.cardId, r])), chara = new Map(src.charaEvents.entries.map((r) => [r.charaName, r]));
		const evs = (r, key) => ((r && r[key]) || []).map((ev) => ev.choices.map((c) => (c.skills || (c.results && c.results[0]) || []).filter((x) => x.skillId).map((x) => [x.skillId, x.hintLevel || 1])));
		const cards = new Map(src.cards.entries.map((c) => [c.id, { hint: (c.hintSkills || []).map((x) => x.skillId).filter(Boolean), events: evs(row.get(c.id), 'chain').concat(evs(chara.get(c.charaName), 'events')) }]));

		/** 系統ごとの取り方 [[必要Pt, 点], …]（必要Pt の小さい順） */
		function lines(ctx, practice, picks) {
			const lv = new Map(), got = new Set(), add = (id, n) => { const s = S.get(id); if (!s || s.total == null || ctx.skip.has(id)) return; got.add(id); const r = s.root || id; lv.set(r, Math.min(cap, (lv.get(r) || 0) + n)); };
			ctx.own.forEach((id) => add(id, R.umaHintLevelDefault)); ctx.parents.forEach((id) => add(id, R.parentHintLevelDefault)); practice.forEach((id) => add(id, R.practiceHintLevel));
			picks.forEach((alt) => alt.forEach(([id, n]) => add(id, n)));
			const at = (id) => lv.get(S.get(id).root || id) || 0, by = new Map();
			const put = (id) => {
				const s = S.get(id), cost = [id].concat(s.under).reduce((n, x) => n + price(S.get(x), at(x), ctx.status), 0);
				if (!by.has(s.line)) by.set(s.line, new Map());
				by.get(s.line).set(id, [cost, s.total * rateOf(s.tags, ctx.apt) + BONUS[s.rar]]);
			};
			got.forEach((id) => { put(id); S.get(id).under.forEach((x) => { if (!ctx.skip.has(x)) put(x); }); });
			[...by.keys()].forEach((id) => { const d = doubleOf.get(id); if (d && by.get(id).has(id) && !ctx.skip.has(d)) put(d); });
			return [...by.values()].map((m) => [...m.values()].sort((a, b) => a[0] - b[0] || b[1] - a[1]));
		}
		/** 速い見積もり: 1Pt あたりの増え方が大きい順に、Pt が尽きるまで取る（最後の1つは割って数える。本当の最大より少し大きいか同じ） */
		function rough(groups, budget) {
			const inc = [];
			groups.forEach((g) => {
				const hull = [[0, 0]];
				g.forEach((o) => {
					if (o[1] <= hull[hull.length - 1][1]) return;
					while (hull.length > 1) { const a = hull[hull.length - 2], b = hull[hull.length - 1]; if ((b[1] - a[1]) * (o[0] - b[0]) <= (o[1] - b[1]) * (b[0] - a[0])) hull.pop(); else break; }
					hull.push(o);
				});
				for (let i = 1; i < hull.length; i++) inc.push([hull[i][0] - hull[i - 1][0], hull[i][1] - hull[i - 1][1]]);
			});
			inc.sort((a, b) => b[1] * a[0] - a[1] * b[0]);
			let left = budget, sum = 0;
			for (const [c, v] of inc) { if (c <= left) { left -= c; sum += v; } else return sum + v * left / c; }
			return sum;
		}
		/** 漏れの無い計算: 使うPt ごとの最大を、系統を1つずつ足しながら求める */
		function exact(groups, budget) {
			let best = new Float64Array(budget + 1);
			for (const g of groups) {
				const next = best.slice();
				for (const [c, v] of g) for (let w = c; w <= budget; w++) { const x = best[w - c] + v; if (x > next[w]) next[w] = x; }
				best = next;
			}
			return best[budget];
		}
		/**
		 * ids: サポカ6枚。opts: { budget, own（育成ウマ娘のスキル）, parents（親から継ぐスキル）, skip（対象外）, apt（適性）, status（切れ者などの割引％） }
		 * イベントの選択肢は、点がいちばん大きくなるものへ1つずつ入れ替えて決める。
		 */
		function score(ids, opts) {
			const ctx = { own: opts.own || [], parents: opts.parents || [], skip: new Set(opts.skip || []), apt: opts.apt || null, status: opts.status || 0 };
			const list = ids.map((id) => cards.get(id)).filter(Boolean), practice = new Set(list.flatMap((c) => c.hint)), events = list.flatMap((c) => c.events);
			const at = events.map(() => 0), picks = () => events.map((e, i) => e[at[i]]);
			let now = rough(lines(ctx, practice, picks()), opts.budget);
			for (let turn = 0, again = true; again && turn < 4; turn++) {
				again = false;
				events.forEach((e, i) => { for (let k = 0; k < e.length; k++) { const old = at[i]; if (k === old) continue; at[i] = k; const v = rough(lines(ctx, practice, picks()), opts.budget); if (v > now + 1e-6) { now = v; again = true; } else at[i] = old; } });
			}
			const g = lines(ctx, practice, picks());
			return { score: exact(g, opts.budget), rough: now, lines: g.length, all: g.reduce((n, x) => n + Math.max(...x.map((o) => o[1])), 0), cost: g.reduce((n, x) => n + x.reduce((m, o) => (o[1] > m[1] ? o : m), [0, 0])[0], 0), events, groups: g, ctx, practice };
		}
		return { score, rough, exact, lines, skill: (id) => S.get(id), skills: S };
	}
	const FILES = { master: 'uma-skill-deck-skills.json', extended: 'data/extended-skills.json', pt: 'data/skill-pt.json', stepUp: 'data/skill-step-up.json', efficiency: 'data/skill-efficiency.json', rules: 'data/skill-pt-rules.json', cards: 'data/support-cards.json', cardEvents: 'data/support-card-event-skills.json', charaEvents: 'data/character-event-skills.json' };
	let loading = null;
	const load = () => loading || (loading = Promise.all(Object.entries(FILES).map(([k, p]) => fetch(p, { cache: 'no-cache' }).then((r) => r.json()).then((j) => [k, j]))).then((x) => make(Object.fromEntries(x))).catch((e) => { loading = null; throw e; }));
	const api = { version: DECK_EXAM_SCORE_JS_VERSION, make, load, rateOf, goldTotal, whiteBase, RATE, FILES };
	if (typeof module !== 'undefined' && module.exports) module.exports = api; else G.DeckExamScore = api;
})(typeof window !== 'undefined' ? window : globalThis);
