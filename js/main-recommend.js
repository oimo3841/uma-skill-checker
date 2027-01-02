/* js/main-recommend.js — UmaStar の本育成のオススメサポ。PC版（js/pc/umastar/）と今の画面（special.html の①）で同じ中身を使う。
 * 練習性能がいちばん上の段の組の中で、①の「本育成の合計」と同じ数え方の Pt が大きい順に並べる。
 * 探すときは番号の配列で速く数え、画面に出す数は①と同じ関数で数え直す（入れたあとの①の合計と同じになる）。
 * 表の上の短い文は js/deck-alpha-train.js、形の土台は css/deck-train.css（どちらも Deck と共通）。1枚ごとの点は画面に出さない。
 * 保存するのは「持っていない」（roster.outsideCardExcluded。因子周回のオススメサポと共通）と、入れた組だけ。
 */
(function () {
	'use strict';
	const MAIN_RECOMMEND_JS_VERSION = '2027-01-02h';
	const HELP = {
		top: '練習性能が最上位の組だけを、スキルに使う Pt が多い順に並べています。サポカが1枚しか違わない組は省きます。',
		low: 'この条件で練習性能がいちばん高い組を、スキルに使う Pt が多い順に並べています。サポカが1枚しか違わない組は省きます。'
	};
	const TYPE_ICON = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	const TYPE_NAME = ['', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
	const EXCLUDE = [['low', '低効果'], ['debuff', 'デバフ'], ['vision', '視野'], ['stamina', '持久力回復']];
	const PHASE = ['序盤', '中盤', '終盤', 'コース位置・常時'];
	const FRIEND = 6, SLOTS = 6, PER_PAGE = 3, KEEP = 9, SHARE_MAX = 4;
	const STOP = {};

	let loading = null, points = null;
	const materials = new Map(); // カード id → 得られるスキル（選択肢しだいの分は別に持つ）
	const states = new Map();    // 編成 id → 欄の条件（開き直しても残す。保存はしない）

	const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

	function load(core) {
		if (loading) return loading;
		const X = core.screen;
		loading = (async () => {
			const r = await fetch('data/deck-alpha/support-card-points.json', { cache: 'no-cache' });
			if (!r.ok) throw new Error('support-card-points ' + r.status);
			const doc = await r.json();
			await Promise.all([X.loadSkillPtData(false), core.loadSkillEffectLevels(), core.loadScenarioEvents(false), X.loadSkillEvolutions(false), X.loadSkillDescriptions()]);
			if (!X.skillPtData.rules || !(X.skillPtData.skillPt instanceof Map)) throw new Error('skill-pt');
			points = doc;
		})().catch((e) => { loading = null; throw e; });
		return loading;
	}

	/** 長い計算の合間に画面へ順番を返す。stale() が true なら、そこでやめる */
	function breather(stale) {
		let last = performance.now();
		return async () => {
			if (performance.now() - last < 24) return;
			await new Promise((ok) => setTimeout(ok, 0));
			last = performance.now();
			if (stale()) throw STOP;
		};
	}

	/** 1枚のサポカで得られるスキル。選択肢のあるイベントは、選択肢ごとに分ける */
	function materialOf(core, id) {
		let m = materials.get(id);
		if (m) return m;
		const res = core.computeRosterSkills({ cardIds: [id] }, { autoChoose: false });
		const key = (res.members.find((x) => x.kind === 'card' && x.label) || {}).key;
		const events = (res.events || []).filter((e) => e.memberKey === key).map((e) => ({
			key: e.eventKey, choices: e.choices.map((c) => c.skills.map((s) => ({ id: s.skillId, kind: 2, lv: s.hintLevel || 0, ev: e.eventKey }))), index: e.choices.map((c) => c.index)
		}));
		const picked = new Set(events.map((e) => e.key));
		const src = res.sources.filter((s) => s.memberKey === key && s.sure && !picked.has(s.eventKey))
			.map((s) => ({ id: s.skillId, kind: s.kind === 'hint' ? 0 : s.kind === 'uma' ? 1 : 2, lv: s.hintLevel || 0, ev: s.eventKey }));
		const card = core.screen.findCard(id);
		m = { id: id, src: src, events: events, charas: core.charactersOfCard(card), chara: card.charaName || '', title: card.title || '', rarity: card.rarity, type: card.typeOrder || 0 };
		materials.set(id, m);
		return m;
	}

	/**
	 * 種類の指定の勘定（Deck の本育成と同じ決まり）。held＝必ず入れるカードの種類、mins＝種類ごとの「以上」、fr＝友人 0/1。
	 * used＝指定で埋まる枚数、maxKinds＝今の指定で選べる「何種類以上」の上限
	 */
	function slotsOf(held, mins, fr) {
		const got = {};
		held.forEach((t) => { got[t] = (got[t] || 0) + 1; });
		let used = held.length + (fr && !got[FRIEND] ? 1 : 0);
		const have = new Set(Object.keys(got).map(Number));
		[1, 2, 3, 4, 5].forEach((t) => { const n = mins[t] || 0; used += Math.max(0, n - (got[t] || 0)); if (n) have.add(t); });
		if (fr) have.add(FRIEND);
		const rest = SLOTS - used, others = [1, 2, 3, 4, 5].filter((t) => !have.has(t)).length;
		return { used: used, over: rest < 0, maxKinds: Math.max(1, Math.min(5 + fr, have.size + Math.min(Math.max(0, rest), others))) };
	}

	/**
	 * 番号の配列で速く数える（①の computeRosterPt の totalWithPrev と同じ決まり）。
	 * skills: [{ id, pt, white, gold, root, prev:[id], next:[id], want, off, keepCircle }]
	 */
	function makeCounter(skills, rules, status, umaLv) {
		const N = skills.length, ix = new Map(skills.map((s, i) => [s.id, i]));
		const sp = (rules.statuses.find((s) => s.id === status) || { percent: 0 }).percent, LM = rules.hintLevelMax, W = LM + 1;
		const price = new Int32Array(N * W), has = new Uint8Array(N), root = new Int32Array(N), up = new Int32Array(N).fill(-1), want = new Uint8Array(N), gold = new Uint8Array(N), off = new Uint8Array(N), anc = [];
		skills.forEach((s, i) => {
			if (s.pt !== null) { has[i] = 1; for (let L = 0; L <= LM; L++) price[i * W + L] = Math.floor(s.pt * (100 - Math.min(100, (L ? rules.hintDiscountPercent[L - 1] : 0) + sp)) / 100); }
			root[i] = ix.has(s.root) ? ix.get(s.root) : i; want[i] = s.want ? 1 : 0; gold[i] = s.gold ? 1 : 0; off[i] = s.off ? 1 : 0;
			if (s.white && !s.keepCircle) { const u = s.next.map((x) => ix.get(x)).filter((x) => x !== undefined && skills[x].white); if (u.length === 1) up[i] = u[0]; }
			const out = [], seen = new Set([i]);
			const walk = (x) => skills[x].prev.forEach((p) => { const q = ix.get(p); if (q === undefined || seen.has(q)) return; seen.add(q); walk(q); out.push(q); });
			walk(i);
			anc.push(Int32Array.from(out));
		});
		const evs = new Map(), evOf = (k) => { if (k === null || k === undefined) return 0; if (!evs.has(k)) evs.set(k, evs.size + 1); return evs.get(k); };
		const pack = (list) => {
			const L = list.filter((s) => ix.has(s.id)), a = new Int32Array(L.length * 4);
			L.forEach((s, j) => { a[j * 4] = ix.get(s.id); a[j * 4 + 1] = s.kind; a[j * 4 + 2] = s.lv; a[j * 4 + 3] = evOf(s.ev); });
			return a;
		};
		const sure = new Int32Array(N), pre = new Int32Array(N), inc = new Int32Array(N), cnt = new Int32Array(N), P = new Int32Array(N), U = new Int32Array(N), EA = new Int32Array(N), ES = new Int32Array(N), LE = new Int32Array(N), LL = new Int32Array(N), list = new Int32Array(N);
		const PL = rules.practiceHintLevel;
		let stamp = 0;
		const lvl = (r) => { const n = (P[r] === stamp ? PL : 0) + (U[r] === stamp ? umaLv : 0) + (ES[r] === stamp ? EA[r] : 0); return n > LM ? LM : n; };
		/** arrs: pack した配列の並び（本育成の土台と、サポカ1枚ずつ） */
		function total(arrs) {
			stamp++;
			let a, j, i, k, m, L = 0, sum = 0;
			const n = arrs.length;
			for (k = 0; k < n; k++) { a = arrs[k]; for (j = 0; j < a.length; j += 4) sure[a[j]] = stamp; }
			for (k = 0; k < n; k++) { a = arrs[k]; for (j = 0; j < a.length; j += 4) { i = a[j]; if (gold[i] && want[i] && !off[i]) { const an = anc[i]; for (m = 0; m < an.length; m++) if (sure[an[m]] === stamp) pre[an[m]] = stamp; } } }
			for (k = 0; k < n; k++) {
				a = arrs[k];
				for (j = 0; j < a.length; j += 4) {
					i = a[j];
					if (!(want[i] || pre[i] === stamp)) continue;
					const u = up[i];
					if (u >= 0 && !off[i] && !(sure[u] === stamp && (want[u] || pre[u] === stamp))) i = u;
					if (inc[i] !== stamp) { inc[i] = stamp; list[L++] = i; }
					const r = root[i], kind = a[j + 1];
					if (kind === 0) P[r] = stamp;
					else if (kind === 1) U[r] = stamp;
					else {
						const lv = a[j + 2], e = a[j + 3];
						if (ES[r] !== stamp) { ES[r] = stamp; EA[r] = 0; LE[r] = -1; }
						if (LE[r] === e) { if (lv > LL[r]) { EA[r] += lv - LL[r]; LL[r] = lv; } } else { EA[r] += lv; LE[r] = e; LL[r] = lv; }
					}
				}
			}
			for (k = 0; k < L; k++) { i = list[k]; if (off[i]) { inc[i] = 0; continue; } if (has[i]) sum += price[i * W + lvl(root[i])]; }
			for (k = 0; k < L; k++) {
				i = list[k];
				if (inc[i] !== stamp) continue;
				const an = anc[i];
				for (m = 0; m < an.length; m++) { const q = an[m]; if (inc[q] === stamp || cnt[q] === stamp) continue; cnt[q] = stamp; if (has[q]) sum += price[q * W + lvl(root[q])]; }
			}
			return sum;
		}
		return { total: total, pack: pack };
	}

	/**
	 * 6枚を探す。pool: [{ id, arr, pts, type, charas }]。must は必ず入れるカード。
	 * found(ids 昇順, pt) を見つけた順に呼ぶ。rank 組めは、前の組と2枚以上違う組から選ぶ。
	 */
	function makeSearch(counter, base, pool, must, typeMin, kinds, stale) {
		const rest = breather(stale);
		const count = SLOTS - must.length;
		const need = Object.entries(typeMin).map(([t, n]) => [+t, n - must.filter((c) => c.type === +t).length]).filter(([, n]) => n > 0);
		const friendLeft = Math.max(0, (typeMin[FRIEND] || 0) - must.filter((c) => c.type === FRIEND).length);
		const held = must.map((c) => c.type);
		const taken = new Set([].concat(...must.map((c) => c.charas)));
		const usable = pool.filter((c) => !c.charas.some((x) => taken.has(x)));
		const head = [base].concat(must.map((c) => c.arr)), have = must.reduce((s, c) => s + c.pts, 0);
		const solo = usable.map((c) => [c, counter.total(head.concat([c.arr]))]);
		const top = (f, n) => solo.slice().sort((a, b) => f(b) - f(a)).slice(0, n).map((x) => x[0]);
		const pairPool = [...new Set([].concat(top((x) => x[1] + x[0].pts * 20, 30), top((x) => x[1], 18), top((x) => x[0].pts * 1e4 + x[1], 16), ...(kinds > 1 ? [1, 2, 3, 4, 5].map((t) => top((x) => (x[0].type === t ? 1e9 : 0) + x[1] + x[0].pts * 20, 3)) : []), ...need.map(([t]) => top((x) => (x[0].type === t ? 1e9 : 0) + x[1] + x[0].pts * 20, 8))))];
		const fits = (c, others) => !others.some((o) => o === c || o.charas.some((x) => c.charas.includes(x))) && !(c.type === FRIEND && others.filter((o) => o.type === FRIEND).length >= friendLeft);
		const done = [];  // 出した組（Set）
		const seen = new Map(); // 条件を満たした組 → [pt, cards]
		let cut = 0;
		const overlap = (cards, set) => { let n = 0; for (const c of must) if (set.has(c.id)) n++; for (const c of cards) if (set.has(c.id)) n++; return n; };
		const alike = (cards) => { let n = 0; for (const s of done) n += Math.max(0, overlap(cards, s) - SHARE_MAX); return n; };
		const short = (cards) => { let n = Math.max(0, count - cards.length); for (const [t, k] of need) { let h = 0; for (const c of cards) if (c.type === t) h++; n += Math.max(0, k - h); } if (kinds > 1) { const h = new Set(held); for (const c of cards) h.add(c.type); n += Math.max(0, kinds - h.size); } return n; };
		const lackOf = (cards) => { let p = have; for (const c of cards) p += c.pts; return Math.max(0, cut - p); };
		/** 小さいほど良い。limit より悪いと分かった所でやめる（null） */
		const rate = (cards, limit) => {
			const s = short(cards), a = alike(cards), l = lackOf(cards);
			if (limit && (s - limit[0] || a - limit[1] || l - limit[2]) > 0) return null;
			const arrs = head.slice();
			for (const c of cards) arrs.push(c.arr);
			const pt = counter.total(arrs);
			if (!s && !l && cards.length === count) {
				const key = cards.map((c) => c.id).sort().join();
				if (!seen.has(key)) seen.set(key, [pt, cards.slice()]);
			}
			return [s, a, l, -pt];
		};
		const less = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]) < 0;
		async function climb(lambda) {
			const picks = [];
			while (picks.length < count) {
				let best = null, score = -Infinity;
				const lackType = need.find(([t, k]) => picks.filter((c) => c.type === t).length < k);
				const arrs = head.concat(picks.map((c) => c.arr));
				// 残りの枠を全部ちがう種類にしないと種類の数が足りないときは、まだ無い種類だけから選ぶ
				const have = new Set(held.concat(picks.map((c) => c.type))), newOnly = !lackType && kinds - have.size >= count - picks.length;
				for (const c of usable) {
					if (!fits(c, picks) || (lackType && c.type !== lackType[0]) || (newOnly && have.has(c.type))) continue;
					arrs.push(c.arr);
					const v = counter.total(arrs) + lambda * c.pts;
					arrs.pop();
					if (v > score) { score = v; best = c; }
				}
				if (!best) break;
				picks.push(best);
				await rest();
			}
			let key = rate(picks);
			for (let again = picks.length === count; again;) {
				again = false;
				for (let i = 0; i < picks.length; i++) {
					const others = picks.filter((_, k) => k !== i);
					for (const c of usable) {
						if (c === picks[i] || !fits(c, others)) continue;
						const k = rate(others.concat(c), key);
						if (k && less(k, key)) { picks[i] = c; key = k; again = true; }
					}
					await rest();
				}
				if (again) continue;
				for (let i = 0; i < picks.length && !again; i++) {
					for (let j = i + 1; j < picks.length && !again; j++) {
						const others = picks.filter((_, k) => k !== i && k !== j);
						for (let a = 0; a < pairPool.length && !again; a++) {
							if (!fits(pairPool[a], others)) continue;
							const one = others.concat(pairPool[a]);
							for (let b = a + 1; b < pairPool.length; b++) {
								if (!fits(pairPool[b], one)) continue;
								const next = one.concat(pairPool[b]), k = rate(next, key);
								if (k && less(k, key)) { picks[i] = pairPool[a]; picks[j] = pairPool[b]; key = k; again = true; break; }
							}
							await rest();
						}
					}
				}
			}
		}
		return {
			/** 次の1組。無ければ null。cuts は大きい順の区切り。最初の組で、届く区切りを決める */
			async next(cuts) {
				if (count < 0 || (count === 0 && done.length)) return null;
				const first = !done.length;
				const levels = first ? cuts : [cut];
				for (let li = 0; li < levels.length; li++) {
					cut = levels[li];
					const starts = first ? [0, 60, 250, 4000] : [40, 4000];
					for (const lambda of starts) await climb(lambda);
					let best = null;
					for (const [pt, cards] of seen.values()) {
						if ((best && pt <= best[0]) || lackOf(cards) || alike(cards)) continue;
						best = [pt, cards];
					}
					if (best) {
						const ids = must.concat(best[1]).map((c) => c.id);
						done.push(new Set(ids));
						return { ids: ids, level: li };
					}
				}
				return null;
			}
		};
	}

	/* ---------- 欄 ---------- */
	/**
	 * host: core・panel（①の部品。deckRosterPanel）・phone・redraw()・alive()・toast(文)・done()（入れたあと欄を閉じる）・close()
	 */
	function create(host) {
		const core = host.core, X = core.screen;
		const esc = core.escapeHtml;
		let S = null, rows = [], low = false, over = false, timer = 0, busy = true, failed = false, key = '', run = 0, sel = 0, page = 0, menu = null, open = false, help = false;

		function state() {
			const id = host.panel.getRoster().rosterId;
			if (!states.has(id)) states.set(id, { ex: { low: true, debuff: true, vision: true, stamina: false }, off: new Set(), must: new Set(), types: {}, fr: 1, friendFree: false, kinds: 1 });
			return states.get(id);
		}
		const excludedCards = () => core.outside.getExcluded();
		/** 必ず入れるカードの id。友人が1枚で、自分で指定した友人が無ければ、最新シナリオの友人を足す（除外・指定を外したときは足さない） */
		function heldIds() {
			const ids = [...S.must], f = core.outside.latestFriendId(), ex = excludedCards();
			const friend = (id) => { const c = X.findCard(id); return !!c && c.typeOrder === FRIEND; };
			if (f && S.fr && !S.friendFree && ids.length < SLOTS && !ex.includes(f) && X.findCard(f) && !ids.some((id) => !ex.includes(id) && friend(id))) ids.push(f);
			return ids;
		}
		const conditionKey = () => {
			const r = host.panel.getRoster();
			delete r.updatedAt; delete r.name; delete r.cardIds; delete r.outsideOptions; delete r.outsideSkillExcluded;
			S = state();
			return JSON.stringify([r, S.ex, [...S.off], [...S.must], S.types, S.fr, S.friendFree, S.kinds, excludedCards()]);
		};

		/** 条件が変わっていれば計算し直す */
		function ensure() {
			if (!failed && conditionKey() !== key) compute();
		}
		async function compute(keep) {
			const mine = ++run, stale = () => mine !== run || !host.alive();
			key = conditionKey();
			// 計算し直している間は、前の組を薄く残して「計算中…」を出す（Deck と同じ）
			busy = true; failed = false; sel = 0; page = 0; menu = null;
			host.redraw();
			try {
				await load(core);
				if (stale()) return;
				await search(stale, keep);
			} catch (e) {
				if (e === STOP || stale()) { if (mine === run) key = ''; return; }
				console.error('[UmaMainRecommend]', e);
				failed = true; rows = [];
			}
			if (mine !== run) return;
			busy = false;
			if (keep) {
				const at = rows.findIndex((r) => r.key === keep);
				if (at >= 0) { page = Math.floor(at / PER_PAGE); sel = at % PER_PAGE; }
			}
			host.redraw();
		}

		async function search(stale, keep) {
			const rest = breather(stale);
			const roster = host.panel.getRoster(), rules = X.skillPtData.rules, settings = X.resolve(roster);
			const cards = (core.getTrainingSources().supportCard || { entries: [] }).entries.filter((c) => c && points.points[c.id] !== undefined);
			const mats = [];
			for (const c of cards) { mats.push(materialOf(core, c.id)); await rest(); }
			const base = core.computeRosterSkills(Object.assign({}, roster, { cardIds: [] }), { eventChoices: roster.eventChoices, resultPicks: roster.resultPicks, acquirePicks: roster.acquirePicks, autoChoose: true, isWanted: X.filterPredicateOf(roster) });
			const baseSrc = base.sources.filter((s) => s.sure).map((s) => ({ id: s.skillId, kind: s.kind === 'hint' ? 0 : s.kind === 'uma' ? 1 : 2, lv: s.hintLevel || 0, ev: s.eventKey }));

			// スキルの表: 出てくるものと、その前段・上の段
			const stepUp = X.skillPtData.stepUp, wanted = X.filterPredicateOf(roster), nige = core.outside.resolvedFilterOf(roster).style === 'nige';
			const exclude = { extra: S.ex.low ? ['lowEffect'] : [], effect: ['debuff', 'vision', 'stamina'].filter((k) => S.ex[k]) };
			const keepCircle = new Set(roster.keepCircleIds || []);
			const skills = new Map();
			const add = (id) => {
				if (skills.has(id)) return;
				const row = X.skillPtData.skillPt.get(id), sk = core.findSkill(id);
				const s = { id: id, pt: row ? row.pt : null, white: !!row && row.rarity === 'white', gold: !!row && row.rarity === 'gold', root: stepUp ? stepUp.rootOf(id) : id,
					prev: stepUp ? stepUp.prevOf(id) : [], next: stepUp ? stepUp.nextOf(id) : [], want: !wanted || wanted(id),
					off: S.off.has(id) || (nige && X.isPositionSkill(id)) || (!!sk && core.outside.excludesSkill(sk, exclude)), keepCircle: keepCircle.has(id) };
				skills.set(id, s);
				s.prev.forEach(add); s.next.forEach(add); add(s.root);
			};
			baseSrc.forEach((s) => add(s.id));
			mats.forEach((m) => { m.src.forEach((s) => add(s.id)); m.events.forEach((e) => e.choices.forEach((c) => c.forEach((s) => add(s.id)))); });
			const counter = makeCounter([...skills.values()], rules, settings.status, settings.umaHintLevel);
			const basePacked = counter.pack(baseSrc);

			// 選択肢のあるイベントは、カード1枚ごとに Pt がいちばん大きい選択肢
			const choices = new Map(), all = new Map();
			const umaCharas = roster.umaId ? (id) => core.umaSharedCharasOf(roster.umaId, X.findCard(id)) : null;
			for (const m of mats) {
				const pick = m.events.map(() => 0);
				const srcOf = () => m.events.reduce((L, e, i) => L.concat(e.choices[pick[i]]), m.src);
				for (let i = 0; i < m.events.length; i++) {
					let best = 0, value = -1;
					for (let c = 0; c < m.events[i].choices.length; c++) {
						pick[i] = c;
						const v = counter.total([basePacked, counter.pack(srcOf())]);
						if (v > value) { value = v; best = c; }
					}
					pick[i] = best;
				}
				const ch = {};
				m.events.forEach((e, i) => { ch[e.key] = e.index[pick[i]]; });
				choices.set(m.id, ch);
				const src = srcOf();
				all.set(m.id, { id: m.id, arr: counter.pack(src), src: src, pts: points.points[m.id], type: m.type, charas: m.charas, m: m });
				await rest();
			}
			const no = new Set(excludedCards());
			const shared = (c) => !!umaCharas && umaCharas(c.id).length > 0;
			const held = heldIds();
			const must = held.map((id) => all.get(id)).filter((c) => c && !shared(c) && !no.has(c.id));
			const clash = must.length > SLOTS || must.some((c, i) => must.some((d, j) => j < i && d.charas.some((x) => c.charas.includes(x))));
			const sl = slotsOf(must.map((c) => c.type), S.types, S.fr), kinds = Math.min(S.kinds, sl.maxKinds);
			over = sl.over;
			if (clash || over) { rows = []; return; }
			const pool = [...all.values()].filter((c) => !no.has(c.id) && !held.includes(c.id) && !shared(c) && (S.fr || c.type !== FRIEND));
			const typeMin = Object.assign({}, S.types);
			if (S.fr) typeMin[FRIEND] = 1;
			const finder = makeSearch(counter, basePacked, pool, must, typeMin, kinds, stale);
			const list = [];
			const cuts = points.cuts.slice().reverse().concat(0);
			const reach = new Set(baseSrc.map((s) => s.id));
			const exactOf = (ids) => exact(roster, ids, ids.map((id) => all.get(id)), choices, skills, reach);
			for (let k = 0; k < KEEP; k++) {
				const found = await finder.next(cuts);
				if (!found) break;
				if (k === 0) low = found.level > 0;
				list.push(exactOf(found.ids));
				list.sort((a, b) => b.pt - a.pt);
				if (list.length % PER_PAGE === 0) {
					rows = list;
					if (keep && list.length === PER_PAGE) { const at = list.findIndex((r) => r.key === keep); if (at >= 0) sel = at; }
					host.redraw();
				}
				await rest();
			}
			rows = list;
		}

		/** 画面に出す数。①と同じ関数で数える。plan は「この組を入れる」で書く中身 */
		function exact(roster, ids, list, choices, skills, baseReach) {
			const reach = new Set(baseReach);
			list.forEach((c) => c.src.forEach((s) => reach.add(s.id)));
			[...reach].forEach((id) => { const s = skills.get(id); if (s) s.next.forEach((n) => { const u = skills.get(n); if (u && u.white) reach.add(n); }); });
			const off = [...reach].filter((id) => skills.get(id) && skills.get(id).off);
			const offSkillIds = (roster.offSkillIds || []).filter((id) => !reach.has(id)).concat(off);
			const eventChoices = Object.assign({}, roster.eventChoices);
			ids.forEach((id) => Object.assign(eventChoices, choices.get(id)));
			const next = Object.assign({}, roster, { cardIds: ids.slice(), eventChoices: eventChoices, offSkillIds: offSkillIds });
			const inp = X.rosterPtInputsOf(next);
			const pt = core.computeRosterPt({ sources: inp.sources, rules: X.skillPtData.rules, skillPt: X.skillPtData.skillPt, stepUp: X.skillPtData.stepUp,
				statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, offSkillIds: inp.offIds });
			// 取る金スキルの下位は、前段として必ず数える。「取得しない」とは書かない（書いても合計は同じで、数えていないように見える）
			const prevIds = new Set(pt.prevItems.map((x) => x.skillId)), skip = new Set(off.filter((id) => prevIds.has(id)));
			const own = new Map(pt.items.map((x) => [x.skillId, x.pt || 0]));
			const needed = new Map(pt.prevItems.map((x) => [x.skillId, (x.neededFor || [])[0]]));
			pt.prevItems.forEach((x) => {
				let p = needed.get(x.skillId), n = 0;
				while (p && !own.has(p) && needed.has(p) && n++ < 5) p = needed.get(p);
				if (own.has(p)) own.set(p, own.get(p) + (x.pt || 0));
			});
			const row = { ids: core.sortCardIdsByType(ids), key: ids.slice().sort().join(), pt: pt.totalWithPrev, gold: 0, white: 0, ph: [0, 0, 0, 0], accel: 0, list: [], plan: { cardIds: ids.slice(), eventChoices: eventChoices, offSkillIds: offSkillIds.filter((id) => !skip.has(id)) } };
			own.forEach((value, id) => {
				const info = X.skillPtData.skillPt.get(id);
				if (!info || (info.rarity !== 'gold' && info.rarity !== 'white')) return;
				const t = tagOf(id);
				if (info.rarity === 'gold') row.gold++; else row.white++;
				row.ph[t.phase]++;
				if (t.accel) row.accel++;
				row.list.push({ id: id, pt: value, gold: info.rarity === 'gold', phase: t.phase });
			});
			return row;
		}
		/** 段階（左の盤面と同じ分け方）と、加速か */
		function tagOf(id) {
			const g = core.getSkillTags(id) || {}, ph = g.phase || [], has = (...k) => k.some((x) => ph.includes(x));
			let p = 3;
			if (has('start', 'early', 'first_half')) p = 0;
			else if (has('mid', 'midpoint', 'second_half')) p = 1;
			else if (ph.length || (g.coursePos || []).some((x) => x === 'final_corner' || x === 'final_straight') || (g.distanceMark || []).some((x) => /^remain_/.test(x))) p = 2;
			return { phase: p, accel: !(g.passive || []).length && (g.effect || []).includes('accel_up') };
		}

		/* ---- 描く ---- */
		const shown = () => rows.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
		const current = () => shown()[sel] || shown()[0] || null;
		const plain = () => (host.phone ? 'mr-b' : 'u-btn s') + ' r3-b';
		const btn = (a, v, cls, extra, body) => '<button type="button" class="' + cls + '" data-mr="' + a + '" data-v="' + esc(v) + '"' + (extra || '') + '>' + body + '</button>';
		const img = (kind, k, alt) => '<img src="img/osusume-' + kind + '-' + k + '-2026-10-21.png" alt="' + esc(alt) + '">';
		const cardOf = (id) => materials.get(id);

		function controls() {
			const types = S.types;
			const chips = excludedCards().filter((id) => X.findCard(id)).map((id) => ['持っていない', X.findCard(id).charaName || id, 'unex', id])
				.concat([...S.must].filter((id) => X.findCard(id)).map((id) => ['必ず入れる', X.findCard(id).charaName || id, 'unmust', id]));
			const many = chips.filter((c) => c[2] === 'unex').length > 3 && !S.allChips;
			const list = many ? [['持っていない', chips.filter((c) => c[2] === 'unex').length + '枚', 'chips', '']].concat(chips.filter((c) => c[2] !== 'unex')) : chips;
			const held = heldTypes(), sl = slotsOf(held, types, S.fr), kinds = Math.min(S.kinds, sl.maxKinds);
			const type = (t) => {
				const v = t === FRIEND ? S.fr : types[t] || 0, name = TYPE_NAME[t] + ' ' + v + (t === FRIEND ? '枚' : '枚以上');
				return btn('type', t, 'mr-ty' + (v ? ' on' : ''), ' aria-label="' + name + '" title="' + name + '"' + (v || canAdd(t, held) ? '' : ' disabled'), img('type', TYPE_ICON[t], TYPE_NAME[t]) + '<b>' + v + '</b>');
			};
			const select = '<select class="' + (host.phone ? 'mr-kinds' : 'u-input mr-kinds') + '" data-mr="kinds" aria-label="種類の数">' +
				[1, 2, 3, 4, 5, 6].map((k) => '<option value="' + k + '"' + (k === kinds ? ' selected' : '') + (k > sl.maxKinds ? ' disabled' : '') + '>' + (k === 1 ? '種類数は自由' : k === 6 ? '6種類' : k + '種類以上') + '</option>').join('') + '</select>';
			return '<div class="r3-ctl"><div class="r3-g mr-tg"><span class="r3-lb">種類</span>' + [1, 2, 3, 4, 5, 6].map(type).join('') + select +
				'</div><div class="r3-g"><span class="r3-lb">除外</span>' + EXCLUDE.map(([k, n]) => btn('ex', k, 'r3-st', ' aria-pressed="' + !!S.ex[k] + '"', n)).join('') +
				btn('help', '', plain() + ' r3-q', ' aria-label="説明" aria-expanded="' + help + '"', '?') + '</div></div>' +
				(help ? '<p class="mr-help">' + (low ? HELP.low : HELP.top) + '</p>' : '') +
				(list.length ? '<div class="r3-chips">' + list.map(([t, name, a, id]) => btn(a, id, plain(), '', esc(t + '：' + name) + (a === 'chips' ? ' ▸' : ' ✕'))).join('') + '</div>' : '');
		}
		const heldTypes = () => heldIds().map((id) => X.findCard(id)).filter(Boolean).map((c) => c.typeOrder);
		const canAdd = (t, held) => (t === FRIEND ? !slotsOf(held, S.types, 1).over : !slotsOf(held, Object.assign({}, S.types, { [t]: (S.types[t] || 0) + 1 }), S.fr).over);
		/** 表の上の段: 前の順位・短い文・次の順位（Deck と同じ） */
		function top() {
			const text = (window.DeckAlphaTrain && window.DeckAlphaTrain.TEXT) || {};
			const all = rows.length, start = page * PER_PAGE, next = start + PER_PAGE;
			const to = (s) => { const e = Math.min(all, s + PER_PAGE); return e > s + 1 ? (s + 1) + '–' + e + '位' : e + '位'; };
			if (!all) return '';
			return '<div class="r3-top mr-top">' + (start ? btn('page', -1, plain(), '', '‹ ' + to(start - PER_PAGE)) : '') +
				'<span class="r3-lead">' + (busy ? '計算中…' : (low ? text.leadLow : text.lead) || '') + '</span>' +
				(next < all ? btn('page', 1, plain() + ' mr-next', '', to(next) + ' ›') : '') + '</div>';
		}
		function tile(id, col) {
			const c = cardOf(id), on = menu && menu.id === id && menu.col === col;
			return btn('card', id, 'r3-c', ' data-col="' + col + '" aria-expanded="' + !!on + '" title="' + esc('［' + c.title + '］' + c.chara) + '"',
				img('type', TYPE_ICON[c.type] || 'speed', TYPE_NAME[c.type] || '') + '<span><b>' + esc(c.chara) + '</b></span>' + (c.rarity === 'SR' ? '<i class="mr-sr">SR</i>' : '')) +
				(on ? '<div class="r3-menu">' + btn('no', id, plain(), '', '持っていない') + btn('must', id, plain(), '', heldIds().includes(id) ? '指定を外す' : '必ず入れる') + '</div>' : '');
		}
		function table() {
			const front = shown(), n = front.length;
			if (sel >= n) sel = 0;
			const common = n > 1 ? front[0].ids.filter((id) => front.every((r) => r.ids.includes(id))) : [];
			const cell = (body, i, cls) => '<td class="' + (cls || '') + (i === sel ? ' on' : '') + '">' + body + '</td>';
			const head = (i, body) => btn('sel', i, 'r3-col', ' aria-pressed="' + (i === sel) + '"', body);
			const row = (label, f, cls) => '<tr class="' + (cls || '') + '"><th scope="row">' + label + '</th>' + front.map((r, i) => cell(head(i, f(r)), i)).join('') + '</tr>';
			const ph = (p, body) => '<span class="mr-ph p' + p + '">' + body + '</span>';
			return '<table class="r3-t"><colgroup><col class="r3-l">' + '<col>'.repeat(n) + '</colgroup><tbody>' +
				row('Pt', (r) => '<b class="mr-pt">' + fmt(r.pt) + '</b>', 'top') +
				row('金<small>／</small>白', (r) => '<span class="mr-n"><b class="mr-gold">' + r.gold + '</b><small>／</small>' + r.white + '</span>') +
				row([0, 1, 2].map((p) => ph(p, host.phone ? PHASE[p][0] : PHASE[p])).join(''), (r) => '<span class="mr-n">' + [0, 1, 2].map((p) => ph(p, r.ph[p])).join('') + '</span>') +
				row('加速', (r) => '<span class="mr-n">' + r.accel + '</span>', 'end') +
				'<tr class="diff"><th scope="row"></th>' + front.map((r, i) => cell(r.ids.filter((id) => !common.includes(id)).map((id) => tile(id, i)).join(''), i)).join('') + '</tr>' +
				(common.length ? '<tr class="common"><th scope="row">共通</th><td colspan="' + n + '"><div>' + common.map((id) => '<span class="mr-cw">' + tile(id, -1) + '</span>').join('') + '</div></td></tr>' : '') + '</tbody></table>';
		}
		function skills(r) {
			const item = (id, pt, on, gold) => '<button type="button" class="mr-s' + (gold ? ' gold' : '') + '" role="checkbox" aria-checked="' + on + '" data-mr="skill" data-v="' + esc(id) + '"><i></i><span>' + esc(core.getSkillName(id) || id) + '</span>' + (pt === null ? '' : '<em>' + fmt(pt) + '</em>') + '</button>';
			const section = (name, list) => '<section><h3>' + name + '<small>' + list.length + '</small></h3><div>' + list.join('') + '</div></section>';
			let h = '<div class="mr-sk">';
			PHASE.forEach((name, p) => {
				const L = r.list.filter((x) => x.phase === p).sort((a, b) => (b.gold - a.gold) || (b.pt - a.pt));
				if (L.length) h += section(name, L.map((x) => item(x.id, x.pt, true, x.gold)));
			});
			if (S.off.size) h += section('取らない', [...S.off].map((id) => item(id, null, false, false)));
			return h + '</div>';
		}
		function body() {
			S = state();
			const r = current();
			let h = '<div class="r3 mr' + (host.phone ? ' sp' : '') + (busy && r ? ' busy' : '') + '">' + controls() + top();
			if (!r) return h + '<p class="r3-none">' + (failed ? 'データを読み込めませんでした' : busy ? '計算中…' : over ? '指定が6枚を超えています。' : 'この指定で作れる組がありません。') + '</p></div>';
			return h + table() + (open ? skills(r) : '') + '</div>';
		}
		function foot() {
			const r = current(), off = r && !busy ? '' : ' disabled', cls = (host.phone ? 'mr-b' : 'u-btn s') + ' r3-b';
			return '<div class="r3 mr mr-foot' + (host.phone ? ' sp' : '') + '"><div class="r3-acts">' + btn('use', '', (host.phone ? 'mr-b pri' : 'u-btn p') + ' r3-b', off, 'この組を入れる') +
				btn('open', '', cls, ' aria-expanded="' + open + '"' + off, 'スキル ' + (open ? '▴' : '▾')) + (host.phone ? btn('close', '', cls, '', '閉じる') : '') + '</div></div>';
		}

		function use() {
			const r = current();
			if (!r || busy) return;
			const why = host.panel.ops.applyMainSet(r.plan);
			if (why) { host.toast(why); return; }
			key = '';
			host.done();
		}
		/** data-mr を持つ部品が押されたとき */
		function act(b) {
			const a = b.dataset.mr, v = b.dataset.v;
			S = state();
			if (a === 'sel') { sel = +v; menu = null; }
			else if (a === 'page') { page = Math.max(0, Math.min(Math.ceil(rows.length / PER_PAGE) - 1, page + +v)); sel = 0; menu = null; }
			else if (a === 'card') { const col = +b.dataset.col; menu = menu && menu.id === v && menu.col === col ? null : { id: v, col: col }; if (col >= 0) sel = col; }
			else if (a === 'open') open = !open;
			else if (a === 'help') help = !help;
			else if (a === 'chips') S.allChips = true;
			else if (a === 'use') { use(); return; }
			else if (a === 'close') { host.close(); return; }
			else {
				if (a === 'type') {
					// 押すたびに1枚増える。それ以上増やせない枚数の次は0に戻る。友人は0か1（0にすると必ず入れる友人も外す）
					const t = +v, held = heldTypes();
					if (t === FRIEND) {
						if (S.fr) { S.fr = 0; [...S.must].forEach((id) => { const c = X.findCard(id); if (c && c.typeOrder === FRIEND) S.must.delete(id); }); } else if (canAdd(t, held)) { S.fr = 1; S.friendFree = false; }
					} else if (canAdd(t, held)) S.types[t] = (S.types[t] || 0) + 1; else delete S.types[t];
					later(); return;
				} else if (a === 'kinds') { S.kinds = +b.value; later(); return; }
				else if (a === 'ex') S.ex[v] = !S.ex[v];
				else if (a === 'no') { S.must.delete(v); core.outside.setExcluded(v, true); key = ''; }
				else if (a === 'unex') { core.outside.setExcluded(v, false); key = ''; }
				else if (a === 'must' || a === 'unmust') {
					// 最新シナリオの友人の指定を外したら、足し直さない。友人を指定したら、また足せるようにする
					if (a === 'unmust' || heldIds().includes(v)) { S.must.delete(v); if (v === core.outside.latestFriendId()) S.friendFree = true; }
					else { S.must.add(v); const c = X.findCard(v); if (c && c.typeOrder === FRIEND) { S.fr = 1; S.friendFree = false; } }
				}
				else if (a === 'skill') { const keep = current(); if (S.off.has(v)) S.off.delete(v); else S.off.add(v); compute(keep && keep.key); return; }
				else return;
				compute();
				return;
			}
			host.redraw();
		}
		/** 種類の指定は、数をすぐ描き直し、計算は続けて押し終わってから（350ms）1回だけ */
		function later() {
			run++; busy = true; menu = null; key = ''; host.redraw();
			clearTimeout(timer); timer = setTimeout(() => { if (host.alive()) compute(); }, 350);
		}
		/** 描いたあと: カードの名前は1行。入りきらないときは横だけ詰める */
		function fit(root) {
			root.querySelectorAll('.mr .r3-c span').forEach((x) => { const b = x.firstChild; b.style.transform = ''; const w = x.clientWidth, need = b.offsetWidth; if (w && need > w) b.style.transform = 'scaleX(' + (w / need) + ')'; });
		}
		return { body: body, foot: foot, act: act, fit: fit, ensure: ensure, cancel: () => { run++; key = ''; }, get busy() { return busy; } };
	}

	/* ---------- 今の画面（special.html の①）: 下から出る欄 ---------- */
	let sheet = null;
	/** panel は①の部品（deckRosterPanel）、opts は { core, toast }。①の「オススメサポ」のボタンから開く */
	function openSheet(panel, opts) {
		if (sheet) return;
		const el = sheet = document.createElement('div');
		el.className = 'mr-sheet';
		el.innerHTML = '<div class="mr-box" role="dialog" aria-modal="true" aria-label="オススメサポ"><h2>オススメサポ</h2><div class="mr-bd"></div><div class="mr-ft"></div></div>';
		const bd = el.querySelector('.mr-bd'), ft = el.querySelector('.mr-ft');
		const back = document.activeElement;
		const close = () => {
			if (sheet !== el) return;
			view.cancel(); sheet = null; el.remove();
			document.documentElement.classList.remove('mr-lock');
			document.removeEventListener('keydown', onKey, true);
			if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
		};
		const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
		const draw = () => { const y = bd.scrollTop; bd.innerHTML = view.body(); ft.innerHTML = view.foot(); bd.scrollTop = y; view.fit(bd); };
		const view = create({ core: opts.core, panel: panel, phone: true, redraw: draw, alive: () => sheet === el, toast: opts.toast, done: close, close: close });
		el.addEventListener('click', (e) => {
			if (e.target === el) { close(); return; }
			const b = e.target.closest('[data-mr]');
			if (b && !b.disabled && b.tagName !== 'SELECT') view.act(b);
		});
		el.addEventListener('change', (e) => { if (e.target.dataset.mr === 'kinds') view.act(e.target); });
		document.body.appendChild(el);
		document.documentElement.classList.add('mr-lock');
		document.addEventListener('keydown', onKey, true);
		draw();
		view.ensure();
	}

	window.UmaMainRecommend = { openSheet: openSheet, version: MAIN_RECOMMEND_JS_VERSION, create: create, load: load, HELP: HELP, makeCounter: makeCounter };
})();
