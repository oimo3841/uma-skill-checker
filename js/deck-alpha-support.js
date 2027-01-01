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
	const DECK_ALPHA_SUPPORT_JS_VERSION = '2027-01-02e';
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
		return { list, byId: new Map(list.map((c) => [c.id, c])), desc, points, behind: new Set(position.entries.map((e) => e.skillId)), latestFriend: cards.latestScenarioFriend };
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
	/* 種類の数・友人・指定・ピン止めは、本育成と因子周回で別々に覚える（除外したカードと外したスキルは共通） */
	const OWN_KEYS = { supKinds: 'supOwnKinds', supFr: 'supOwnFr', supFix: 'supOwnFix', supPin: 'supOwnPin', supMins: 'supOwnMins', supFriendFree: 'supOwnFriendFree' };
	const keyOf = (mode, k) => (mode === 'own' && OWN_KEYS[k]) || k;
	const modeOf = (settings) => (settings.supMode === 'own' ? 'own' : 'fac');
	const listOf = (settings, k) => { const v = settings[keyOf(modeOf(settings), k)]; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };
	/** 友人の枚数（0 か 1）と、種類の数（何種類以上か。1 は指定なし。友人を入れないときは 5 まで） */
	const frOf = (settings) => (settings[keyOf(modeOf(settings), 'supFr')] === 0 ? 0 : 1);
	const minsOf = (settings) => { const v = settings[keyOf(modeOf(settings), 'supMins')] || {}, out = {}; [1, 2, 3, 4, 5].forEach((t) => { if (v[t] > 0) out[t] = Math.min(6, Math.floor(v[t])); }); return out; };
	/** 枚数の勘定。held＝入っているカードの id、mins＝種類ごとの「以上」（組全体）、fr＝友人の枚数 */
	function slotsOf(held, mins, fr) {
		const FR = E.OUTSIDE_FRIEND_TYPE, count = {};
		held.forEach((id) => { const c = data && data.byId.get(id); if (c) count[c.typeOrder] = (count[c.typeOrder] || 0) + 1; });
		let need = 0; [1, 2, 3, 4, 5].forEach((t) => { need += Math.max(0, (mins[t] || 0) - (count[t] || 0)); });
		const friendNeed = fr && !count[FR] ? 1 : 0, rest = 6 - held.length - need - friendNeed;
		const have = new Set(Object.keys(count).map(Number)); [1, 2, 3, 4, 5].forEach((t) => { if (mins[t]) have.add(t); }); if (fr) have.add(FR);
		const others = [1, 2, 3, 4, 5].filter((t) => !have.has(t)).length;
		return { used: held.length + need + friendNeed, rest, maxKinds: Math.max(1, Math.min(5 + fr, have.size + Math.min(Math.max(0, rest), others))) };
	}
	/** 種類の指定。kinds は枚数の指定に合わせて下がる。plus は「＋」を押せるか（1〜5 が種類、6 が友人） */
	const typesOf = (settings) => {
		const fr = frOf(settings), mins = minsOf(settings), held = heldOf(settings), s = slotsOf(held, mins, fr);
		const wanted = Math.floor(settings[keyOf(modeOf(settings), 'supKinds')]) || 5;
		const plus = { 6: !fr && slotsOf(held, mins, 1).rest >= 0 };
		[1, 2, 3, 4, 5].forEach((t) => { plus[t] = (mins[t] || 0) < 6 && slotsOf(held, Object.assign({}, mins, { [t]: (mins[t] || 0) + 1 }), fr).rest >= 0; });
		return { fr, mins, kinds: Math.max(1, Math.min(wanted, s.maxKinds)), maxKinds: s.maxKinds, used: s.used, over: s.rest < 0, plus };
	};
	const latestFriend = () => (data && data.latestFriend) || '';
	const isFriend = (id) => { const c = data && data.byId.get(id); return !!c && c.typeOrder === E.OUTSIDE_FRIEND_TYPE; };
	/** 必ず入れるカード。本育成も因子周回も、友人が1枚で自分で指定した友人が無ければ、最新シナリオの友人（除外・指定を外したときは入れない） */
	function heldOf(settings) {
		const ex = new Set(listOf(settings, 'supEx')), fr = frOf(settings);
		const fix = listOf(settings, 'supFix').filter((id) => !ex.has(id) && (fr || !isFriend(id)));
		if (fr && !settings[keyOf(modeOf(settings), 'supFriendFree')] && fix.length < 6 && !fix.some(isFriend) && data && !ex.has(data.latestFriend) && data.byId.has(data.latestFriend)) fix.push(data.latestFriend);
		return fix.slice(0, 6);
	}
	const countOf = (settings) => (modeOf(settings) === 'fac' ? 6 - heldOf(settings).length : 6);
	/** 因子周回の設定の条件を、solve に渡す形にする。own は本育成で得るので数えないスキル */
	function request({ K, M, settings, parents, table, own }) {
		const t = targets({ K, M, floor: settings.supMin, parents, table, own }), off = new Set(listOf(settings, 'supOff'));
		const req = { miss: t.miss.filter((id) => !off.has(id)), all: t.all, count: countOf(settings), excluded: listOf(settings, 'supEx'), ...typesOf(settings),
			fixed: heldOf(settings), pins: listOf(settings, 'supPin') };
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
		const req = { miss: t.miss.filter((id) => !off.has(id) && ok(id)), all: t.all, excluded: listOf(settings, 'supEx'), ...typesOf(settings),
			fixed: heldOf(settings), pins: listOf(settings, 'supPin'), eff: K.EFF, chara: chara || '' };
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
	 * cons: count・weights（ビット列の添え字 → 重み。null は数）・req（ビット列か null）・typeMin・kinds（何種類以上か）・held（指定したカードの種類）・friendLeft・cut（点の合計の区切り）・starts
	 */
	async function trainSearch(opts, W, cons, seen, rest) {
		const { count, weights, req, typeMin, friendLeft, cut, starts, kinds, held } = cons;
		const missing = (picks) => { const s = new Set(held); for (const o of picks) s.add(o.type); return Math.max(0, kinds - s.size); };
		const types = Object.entries(typeMin).map(([t, n]) => [Number(t), n]);
		const value = valueOf(weights, W);
		const or = (list) => { const m = new Int32Array(W); for (const o of list) for (let i = 0; i < W; i++) m[i] |= o.m[i]; return m; };
		const allowed = (o, others) => !others.some((x) => x.chara === o.chara)
			&& !(o.type === E.OUTSIDE_FRIEND_TYPE && others.filter((x) => x.type === o.type).length >= friendLeft);
		// 小さいほど良い順に比べる鍵: 種類と枚数の不足・区切りに足りない点・入らないピン・（大きいほど良い）重みの合計・点。
		// limit より悪いと分かった所でやめる（null）
		const rate = (picks, limit) => {
			let short = Math.max(0, count - picks.length) + missing(picks), pts = 0;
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
		const pool = [...new Set([].concat(top((x) => x[1] * 100 + x[0].pts, 32), top((x) => x[1] * 15 + x[0].pts, 32), top((x) => x[0].pts, 20), ...[1, 2, 3, 4, 5, 6].map((t) => top((x) => (x[0].type === t ? 1e6 : 0) + x[0].pts + x[1] * 30, 8))))];
		// 点をどれだけ重く見るかを変えた出発点から、1枚の入れ替えと2枚の入れ替えで良くする
		for (const lambda of starts) {
			const picks = [];
			while (picks.length < count) {
				const cov = or(picks); let pick = null, score = -Infinity;
				for (const o of opts) {
					if (!allowed(o, picks)) continue;
					const lack = types.find(([t, n]) => picks.filter((x) => x.type === t).length < n);
					if (lack && o.type !== lack[0]) continue;
					// 残りの枚数が足りない種類の数と同じになったら、まだ無い種類だけを選ぶ
					if (!lack && count - picks.length <= missing(picks) && missing(picks.concat(o)) === missing(picks)) continue;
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
	async function front({ miss, excluded, fixed, pins, eff, chara, kinds = 1, fr: friends = 1, mins = {}, over = false }, stale) {
		if (over) return { sets: [], low: false };
		const typeMin = Object.assign({}, mins, friends ? { [E.OUTSIDE_FRIEND_TYPE]: 1 } : {}), friendMax = friends;
		const { list, byId, points } = await load();
		const W = Math.max(1, Math.ceil(miss.length / 32)), idx = new Map(miss.map((id, i) => [id, i]));
		const mk = (ids) => E.outsideMaskOf(ids.map((id) => idx.get(id)).filter((i) => i !== undefined), W);
		const typed = Object.keys(typeMin || {}).length > 0;
		const canDom = typed ? (x, o) => x.type === o.type : (x, o) => !(x.type === E.OUTSIDE_FRIEND_TYPE && o.type !== E.OUTSIDE_FRIEND_TYPE);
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
		const friendLeft = Math.max(0, friendMax - held.filter((c) => c.typeOrder === E.OUTSIDE_FRIEND_TYPE).length);
		const have = held.reduce((n, c) => n + (pt[c.id] || 0), 0);
		const room = new Set(charas), pool = list.filter((c) => !ex.has(c.id) && c.id in pt).sort((x, y) => pt[y.id] - pt[x.id]);
		let top = have, free = count, fr = friendLeft;
		const takeTop = (ok) => { const c = pool.find((x) => !room.has(x.chara) && ok(x)); if (!c) return; room.add(c.chara); top += pt[c.id]; free--; if (c.typeOrder === E.OUTSIDE_FRIEND_TYPE) fr--; };
		Object.keys(need).forEach((t) => { for (let i = 0; i < need[t]; i++) takeTop((c) => c.typeOrder === Number(t)); });
		const got6 = new Set([...held.map((c) => c.typeOrder), ...Object.keys(need).map(Number)]);
		while (free > 0 && got6.size < kinds) { const was = free; takeTop((c) => !got6.has(c.typeOrder) && (fr > 0 || c.typeOrder !== E.OUTSIDE_FRIEND_TYPE)); if (free === was) break; const last = [...room].pop(); got6.add(pool.find((c) => c.chara === last && !held.some((h) => h.id === c.id)).typeOrder); }
		while (free > 0) { const was = free; takeTop((c) => fr > 0 || c.typeOrder !== E.OUTSIDE_FRIEND_TYPE); if (free === was) break; }
		const steps = points.cuts.slice().reverse(), line = Math.max(Math.floor((points.base + top) * 0.9 - points.base), steps.find((c) => c <= top) ?? -Infinity);
		const cuts = [line].concat(steps.filter((c) => c < line), -Infinity);
		const best = new Map(); // 埋まる数 → その数でいちばん効率の合計が大きい組
		const seen = (picks, cov) => {
			const n = n0 + count1(cov), sum = s0 + sumOf(cov), old = best.get(n);
			if (!old || sum > old.sum) best.set(n, { n, sum, picks: picks.slice() });
		};
		const build = () => {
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
		return sets;
		};
		const rest = breather(stale);
		let low = false, sets = [], tried = 0;
		try {
			for (const cut of cuts) {
				const cons = { count, req, typeMin: need, friendLeft, cut: cut - have, kinds, held: held.map((c) => c.typeOrder) };
				// 区切りに届くかを、まず数だけで確かめる
				await trainSearch(opts, W, Object.assign({ weights: null, starts: [0.02, 0.15, 1000] }, cons), seen, rest);
				if (!best.size) { low = true; continue; }
				tried++;
				for (const weights of objectives.slice(1)) await trainSearch(opts, W, Object.assign({ weights, starts: [0.02, 0.3] }, cons), seen, rest);
				sets = build();
				// 比べられるように、3組に満たないときは1段だけ広げる
				if (sets.length >= 3 || tried > 1) break;
			}
		} catch (e) { if (e === STOP) return null; throw e; }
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
	async function solve(req) {
		if (req.kinds === undefined) return solveOne(req);
		if (req.over) return null;
		const { byId } = await load();
		const typeAt = (id) => byId.get(id).typeOrder, fixedTypes = (req.fixed || []).filter((id) => byId.has(id)).map(typeAt), held = new Set(fixedTypes);
		const FR = E.OUTSIDE_FRIEND_TYPE, mins = req.mins || {}, base = {};
		[1, 2, 3, 4, 5].forEach((t) => { const n = (mins[t] || 0) - fixedTypes.filter((x) => x === t).length; if (n > 0) base[t] = n; });
		if (req.fr && !held.has(FR)) base[FR] = 1;
		const friendMax = req.fr && !held.has(FR) ? 1 : 0;
		const kindsOf = (r) => new Set(r.fixed.concat(r.cards).map((c) => c.typeOrder)).size;
		const meets = (r) => r && [1, 2, 3, 4, 5].every((t) => r.fixed.concat(r.cards).filter((c) => c.typeOrder === t).length >= (mins[t] || 0));
		const first = await solveOne(Object.assign({}, req, { typeMin: base, friendMax }));
		if (meets(first) && kindsOf(first) >= req.kinds) return first;
		// 足りない種類の選び方をすべて試して、いちばん良い組を取る
		const have = new Set([...held, ...Object.keys(base).map(Number)]), rest = [1, 2, 3, 4, 5].filter((t) => !have.has(t)), m = req.kinds - have.size;
		const combos = [], pick = (from, acc) => { if (acc.length === m) { combos.push(acc); return; } for (let i = from; i < rest.length; i++) pick(i + 1, acc.concat(rest[i])); };
		if (m > 0) pick(0, []);
		let best = null, key = null;
		for (const c of combos) {
			const typeMin = Object.assign({}, base); c.forEach((t) => { typeMin[t] = 1; });
			const r = await solveOne(Object.assign({}, req, { typeMin, friendMax }));
			if (!meets(r) || kindsOf(r) < req.kinds) continue;
			const ids = r.fixed.concat(r.cards).flatMap((x) => x.add), sum = (map) => ids.reduce((n, id) => n + ((map && map[id]) || 0), 0);
			const k = req.eff ? [sum(req.eff), ids.length] : [ids.length, sum(req.rankEff)];
			if (!key || k[0] > key[0] + 1e-9 || (Math.abs(k[0] - key[0]) <= 1e-9 && k[1] > key[1])) { best = r; key = k; }
		}
		return best;
	}
	async function solveOne({ miss, all, count, excluded, eff, rankEff, typeMin, fixed, pins, avoid, friendMax = E.OUTSIDE_FRIEND_MAX }) {
		// 効率は小数第3位まであるので、1000倍の整数で比べる
		const thousand = (map, id) => Math.round(((map && map[id]) || 0) * 1000);
		// rankEff が無いとき（今の画面）は、同点の並びを決めない
		const weight = !rankEff ? (eff ? (id) => thousand(eff, id) : () => 1) : eff ? (id) => thousand(eff, id) * 1000 + 1 : (id) => 1e7 + thousand(rankEff, id);
		const lower = !!(avoid && avoid.length);
		const { list, byId } = await load();
		const W = Math.max(1, Math.ceil(miss.length / 32)), idx = new Map(miss.map((id, i) => [id, i]));
		const mk = (ids) => E.outsideMaskOf(ids.map((id) => idx.get(id)).filter((i) => i !== undefined), W);
		// 友人は1枚までなので、友人の選択肢だけを残して友人以外を落とさない
		const strict = Object.keys(typeMin || {}).some((t) => Number(t) !== E.OUTSIDE_FRIEND_TYPE);
		const canDom = strict ? (x, o) => x.type === o.type : (x, o) => !(x.type === E.OUTSIDE_FRIEND_TYPE && o.type !== E.OUTSIDE_FRIEND_TYPE);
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
		const cons = { friendType: E.OUTSIDE_FRIEND_TYPE, friendMax, typeMin: typeMin || {}, weights: eff || rankEff ? miss.map(weight) : null, bases: [mk(held.flatMap((c) => c.skills))] };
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
			Object.entries(typeMin || {}).forEach(([t, n]) => {
				const type = Number(t), used = new Set(held.concat(cards).map((c) => c.chara));
				while (cards.filter((c) => c.typeOrder === type).length < n && cards.length < count) {
					const pt = (c) => (data.points && data.points.points[c.id]) || 0;
					const c = list.filter((x) => x.typeOrder === type && !ex.has(x.id) && !used.has(x.chara) && !charas.has(x.chara)).sort((a, b) => pt(b) - pt(a))[0];
					if (!c) break;
					used.add(c.chara); cards.push(take({ ...info(c), skills: skillsOf(c, { picks: [] }, want) }));
				}
			});
			const can = new Set(); list.forEach((c) => { c.hint.forEach((id) => can.add(id)); c.events.forEach((ev) => ev.alts.forEach((al) => al.forEach((id) => can.add(id)))); });
			return { fixed: held, cards, got: miss.length - left.size, rest: miss.filter((id) => left.has(id) && can.has(id)), never: miss.filter((id) => !can.has(id)), partial: r.partial };
		}
	}

	window.DeckAlphaSupport = { heldOf, isFriend, latestFriend, points: (ids) => (data && data.points && ids.every((id) => id in data.points.points) ? ids.reduce((n, id) => n + data.points.points[id], 0) : null), version: DECK_ALPHA_SUPPORT_JS_VERSION, load, solve, front, targets, request, trainRequest, styleOf, floorKey, floorOptions, keyOf, modeOf, countOf, typesOf, desc: (id) => (data && data.desc.get(id)) || '', list: () => (data ? data.list : []), card: (id) => (data && data.byId.get(id)) || null, candidates: () => (data ? data.list.map((c) => c.id) : []) };
})();

/* 因子周回の順位の比べ方（PC版とスマホ版で同じ中身）。本育成の表（.r3）と同じ見た目・操作 */
(function () {
	'use strict';
	const S = window.DeckAlphaSupport;
	const POOL = 15, PER = 3, LIMIT_MS = 8000;
	const TYPE_ICON = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	const TYPE_NAME = ['', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
	const METRICS = [['kind', 'スキル'], ['eff', '効率'], ['pt', '練習性能']];
	const picked = (r) => r.fixed.concat(r.cards);
	const byOf = (v) => (METRICS.some((m) => m[0] === v) ? v : 'kind');

	/** 比べる組を集める: 種類数で選んだ順の上位と、効率の合計で選んだ順の上位（どれも上の順位の組と2枚以上違う）。同じ組は1つ */
	async function pool(req, K, first, stale) {
		const out = new Map(), t0 = performance.now();
		const add = (r) => {
			const ids = picked(r).map((c) => c.id), key = ids.slice().sort().join();
			if (out.has(key)) return;
			const sum = picked(r).flatMap((c) => c.add).reduce((n, id) => n + (K.EFF[id] || 0), 0);
			out.set(key, { key, r, ids, n: r.got, avg: r.got ? sum / r.got : 0, pt: S.points(ids) });
		};
		const heads = [first.kind, first.eff];
		heads.forEach((r) => r && add(r));
		for (let side = 0; side < 2; side++) {
			if (!heads[side] || !heads[side].cards.length) continue;
			const ranks = [heads[side]];
			while (ranks.length < POOL && performance.now() - t0 < LIMIT_MS) {
				await new Promise((ok) => setTimeout(ok, 0));
				if (stale()) return null;
				const held = new Set(ranks[0].fixed.map((c) => c.id));
				const next = await S.solve(Object.assign({}, req, { eff: side ? K.EFF : undefined, rankEff: K.EFF, avoid: ranks.map((r) => r.cards.map((c) => c.id).filter((id) => !held.has(id))) }));
				if (!next || !next.cards.length) break;
				ranks.push(next); add(next);
			}
		}
		const sets = [...out.values()];
		/* 順位は項目ごと。同じ値は、ほかの項目の順で並べる（順位が重ならないので、下の「1–3位」と合う） */
		const val = { kind: (x) => x.n, eff: (x) => +x.avg.toFixed(2), pt: (x) => (x.pt === null ? -1e9 : x.pt) };
		const order = {};
		METRICS.forEach(([m]) => {
			const keys = [m].concat(METRICS.map((x) => x[0]).filter((x) => x !== m));
			order[m] = sets.slice().sort((a, b) => keys.reduce((d, k) => d || val[k](b) - val[k](a), 0) || (a.key < b.key ? -1 : 1));
			order[m].forEach((x, i) => { (x.rank = x.rank || {})[m] = i + 1; });
		});
		return { sets, order };
	}

	const make = () => ({ page: 0, sel: 0, menu: null, open: false, keep: false });
	/** 計算し直したあとの見ている所。除外などのあとは、同じページにとどまる（次の組がその場で繰り上がる） */
	const reset = (v) => (v && v.keep ? Object.assign(v, { menu: null, keep: false }) : Object.assign(make(), { open: !!(v && v.open) }));
	const shown = (p, by, v) => { v.page = Math.max(0, Math.min(Math.ceil(p.sets.length / PER) - 1, v.page)); return p.order[byOf(by)].slice(v.page * PER, (v.page + 1) * PER); };
	const current = (p, by, v) => { const f = shown(p, by, v); return f[v.sel] || f[0] || null; };
	const arr = (x) => (Array.isArray(x) ? x.filter((i) => typeof i === 'string') : []);

	/* ---------- 種類の数・友人・指定・除外（本育成と因子周回で同じ小窓） ---------- */
	/** 「必ず入れる」: 5枚まで。友人を指定したら、前の友人と入れ替える */
	function fix(get, set, id) {
		const friend = S.isFriend(id);
		set('supFix', arr(get('supFix')).filter((x) => x !== id && !(friend && S.isFriend(x))).slice(-4).concat(id));
		if (friend) { set('supFr', 1); set('supFriendFree', false); }
		if (arr(get('supEx')).includes(id)) set('supEx', arr(get('supEx')).filter((x) => x !== id));
	}
	function unfix(get, set, id) {
		set('supFix', arr(get('supFix')).filter((x) => x !== id));
		if (id === S.latestFriend()) set('supFriendFree', true);
	}
	function exclude(get, set, id) {
		set('supFix', arr(get('supFix')).filter((x) => x !== id));
		if (!arr(get('supEx')).includes(id)) set('supEx', arr(get('supEx')).concat(id));
	}
	const kindText = (k) => (k <= 1 ? '種類数は自由' : k >= 6 ? '6種類' : k + '種類以上');
	/** 種類ごとの枚数の1行（UmaStar と同じ）。押すたびに1枚増える。太枠＝指定済み・点線＝押せない。attr は押したときの印（data-fc か data-r3） */
	const typeRow = ({ fr, mins = {}, plus = {} }, attr) => '<div class="fc-tys" role="group" aria-label="種類ごとの枚数">' + [1, 2, 3, 4, 5, 6].map((t) => {
		const v = t === 6 ? fr : mins[t] || 0, name = TYPE_NAME[t];
		return '<button type="button" class="fc-ty' + (v ? ' on' : '') + '" ' + attr + '="ty" data-v="' + t + '" title="' + name + '" aria-label="' + name + ' ' + v + '枚"' + (v || plus[t] ? '' : ' disabled') + '><img src="img/osusume-type-' + TYPE_ICON[t] + '-2026-10-21.png" alt=""><b>' + v + '</b></button>';
	}).join('') + '</div>';
	const kindSelect = ({ kinds, maxKinds }, cls) => '<select class="' + cls + ' fc-kinds" data-s="kinds" aria-label="種類の数">' + [1, 2, 3, 4, 5, 6].map((k) => '<option value="' + k + '"' + (k === kinds ? ' selected' : '') + (k > maxKinds ? ' disabled' : '') + '>' + kindText(k) + '</option>').join('') + '</select>';
	/** 種類の絵を押したとき: 1枚増やす。これ以上増やせない枚数の次は 0 に戻る。get・set は、いまの育成の設定 */
	function cycle(get, set, t, mode = 'fac') {
		const now = { supMode: mode };
		['supKinds', 'supFr', 'supFix', 'supEx', 'supMins', 'supFriendFree'].forEach((k) => { now[S.keyOf(mode, k)] = get(k); });
		const st = S.typesOf(now), old = t === 6 ? st.fr : st.mins[t] || 0, v = st.plus[t] ? old + 1 : 0;
		if (v === old) return;
		// 友人 0 は「友人を入れない」。自分で入れた友人も外す
		if (t === 6) { set('supFr', v); if (v) set('supFriendFree', false); else set('supFix', arr(get('supFix')).filter((x) => !S.isFriend(x))); return; }
		const mins = Object.assign({}, st.mins); if (v) mins[t] = v; else delete mins[t];
		set('supMins', mins);
	}

	const FLOOR_OPTS = [['5.6', '効率5.6以上'], ['5.0', '効率5.0以上'], ['4.4', '効率4.4以上'], ['4.0', '効率4.0以上'], ['3.5', '効率3.5以上'], ['all', '効率：すべて']];
	const BY_OPTS = [['kind', 'スキルの多い順'], ['eff', '効率の高い順'], ['pt', '練習性能の高い順']];

	/**
	 * 因子周回の画面（本育成の js/deck-alpha-train.js と同じ並び・同じ見た目）。PC版とスマホで同じ中身。
	 * o: { phone, busy（計算し直している間。出ているのは前の指定の組）, data: { pool, miss, unread }, by, view, get(key), set, saved（今の因子周回の6枚）, esc, card(id), skill(id), eff, byEff（id を効率の順に） }
	 */
	function html(o) {
		const { esc, card, view: v, data } = o, by = byOf(o.by), get = o.get;
		const b = (a, val, cls, extra, body) => '<button type="button" class="' + cls + '" data-fc="' + a + '" data-v="' + esc(val) + '"' + (extra || '') + '>' + body + '</button>';
		const img = (kind, k, alt) => '<img src="img/osusume-' + kind + '-' + k + '-2026-10-21.png" alt="' + esc(alt) + '">';
		const plain = (o.phone ? 'btn' : 'u-btn s') + ' r3-b', main = (o.phone ? 'btn pri' : 'u-btn p') + ' r3-b';
		const sel = (key, label, opts, val) => '<select class="' + (o.phone ? 'sel' : 'u-input') + '" data-s="' + key + '" aria-label="' + label + '">' + opts.map(([k, t]) => '<option value="' + k + '"' + (k === val ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
		const now0 = { supMode: 'fac', supKinds: get('supKinds'), supFr: get('supFr'), supFix: get('supFix'), supEx: get('supEx'), supFriendFree: get('supFriendFree'), supMins: get('supMins') };
		const held = S.heldOf(now0), n = 6 - held.length;
		const ty = S.typesOf(now0), tys = typeRow(ty, 'data-fc'), kinds = kindSelect(ty, o.phone ? 'sel' : 'u-input');
		const order = sel('by', '並び順', BY_OPTS, by);
		const floor = sel('min', '数えるスキル', FLOOR_OPTS, S.floorKey(get('supMin')));
		const tail = b('find', '', plain, '', 'ピン止め') + b('pick', '', plain, '', 'サポカを選ぶ') + b('help', '', plain + ' r3-q', ' aria-label="説明"', '?');
		const busy = o.busy ? '計算中…' : '';
		const ctl = o.phone ? tys + '<div class="r3-ctl">' + kinds + order + '</div><div class="r3-top">' + floor + '<span class="r3-lead">' + busy + '</span>' + tail + '</div>'
			: '<div class="r3-ctl">' + tys + kinds + order + '<div class="r3-top">' + floor + tail + '</div></div>';
		const ex = arr(get('supEx')).filter(card);
		const chips = (ex.length > 3 ? [['除外', ex.length + '枚', 'exlist', '']] : ex.map((id) => ['除外', card(id).chara, 'unex', id]))
			.concat(held.filter((id) => id !== S.latestFriend() && card(id)).map((id) => ['必ず入れる', card(id).chara, 'unfix', id]), arr(get('supPin')).map((id) => ['ピン止め', o.skill(id).name, 'unpin', id]), arr(get('supOff')).map((id) => ['対象外', o.skill(id).name, 'unoff', id]));
		const chipRow = chips.length ? '<div class="r3-chips">' + chips.map(([t, name, a, id]) => b(a, id, plain, '', esc(t + '：' + name) + (a === 'exlist' ? ' ▸' : ' ✕'))).join('') + '</div>' : '';
		const p = data.pool;
		if (!p) return '<div class="r3' + (o.phone ? ' sp' : '') + '">' + ctl + chipRow + '<p class="r3-none">' + (o.busy ? busy : ty.over ? '指定が6枚を超えています。' : 'この指定で作れる組がありません。') + '</p></div>';

		const front = shown(p, by, v), k = front.length, all = p.sets.length, start = v.page * PER;
		if (v.sel >= k) v.sel = 0;
		const now = front[v.sel], fixed = held;
		const to = (i) => { const e = Math.min(all, i + PER); return e > i + 1 ? (i + 1) + '–' + e + '位' : e + '位'; };
		// PC は、計算中の知らせを順位を送るボタンの行に出す
		const note = !o.phone && o.busy ? '<span class="r3-lead">' + busy + '</span>' : '';
		const pager = all > PER ? '<div class="fc-pg">' + (start ? b('page', -1, plain, '', '‹ ' + to(start - PER)) : '<span></span>') + note + (start + PER < all ? b('page', 1, plain, '', to(start + PER) + ' ›') : '<span></span>') + '</div>' : note && '<div class="fc-pg">' + note + '</div>';
		const byType = (x, y) => card(x).typeOrder - card(y).typeOrder || (x < y ? -1 : 1);
		const common = front[0].ids.filter((id) => front.every((s) => s.ids.includes(id))).sort(byType);
		const lists = front.map((s) => s.ids.filter((id) => !common.includes(id)).sort(byType));
		const tile = (id, icon) => { const c = card(id); return '<div class="fc-cw">' + b('card', id, 'r3-c', ' aria-expanded="' + (v.menu === id) + '" title="' + esc('［' + c.title + '］' + c.chara) + '"', (icon ? img('type', TYPE_ICON[c.typeOrder], c.type) : '') + '<span><b>' + esc(c.chara) + '</b></span>') + b('remove', id, 'fc-x', ' aria-label="' + esc(c.chara) + 'を除外" title="除外"', '×') + '</div>'; };
		const cell = (body, i) => '<td class="' + (i === v.sel ? 'on' : '') + '">' + body + '</td>';
		const head = (i, body) => b('sel', i, 'r3-col', ' aria-pressed="' + (i === v.sel) + '"', body);
		const most = { kind: Math.max(...front.map((s) => s.n)), eff: Math.max(...front.map((s) => +s.avg.toFixed(2))), pt: Math.min(...front.map((s) => s.rank.pt)) };
		const best = (on) => (k > 1 && on ? ' class="best"' : '');
		const rk = (s, m) => '<small class="r3-rk">' + s.rank[m] + '位</small>';
		/* 並びの基準の行をいちばん上に置く（組の頭の「○位」が、今の並びの順位になる） */
		const rows = { kind: ['スキル<small>/' + data.miss.length + '</small>', (s) => rk(s, 'kind') + '<b' + best(s.n === most.kind) + '>' + s.n + '</b>'],
			eff: ['スキル効率', (s) => rk(s, 'eff') + '<b' + best(+s.avg.toFixed(2) === most.eff) + '>' + (s.n ? s.avg.toFixed(2) : '—') + '</b>'],
			pt: ['練習性能', (s) => '<b' + best(s.rank.pt === most.pt) + '>' + (s.pt === null ? '—' : s.rank.pt + '位') + '</b>'] };
		const keys = [by].concat(METRICS.map((m) => m[0]).filter((m) => m !== by));
		const len = lists[0].length;
		const metric = keys.map((m, j) => '<tr class="' + (j ? '' : 'top') + (m === 'pt' ? ' pt' : '') + (j === 2 && !len ? ' end' : '') + '"><th scope="row"' + (j ? '' : ' class="fc-by" aria-sort="descending"') + '>' + rows[m][0] + '</th>' + front.map((s, i) => cell(head(i, rows[m][1](s)), i)).join('') + '</tr>').join('');
		/* 種類の絵は1つの決まり: 組ごとに違う行は名前の横、全部の組に共通の行は左の列 */
		const diff = lists[0].map((_, j) => '<tr class="c' + (j === len - 1 ? ' diff' : '') + '"><th scope="row" class="ic"></th>' + lists.map((l, i) => cell(l[j] ? tile(l[j], true) : '', i)).join('') + '</tr>').join('');
		const both = common.map((id) => '<tr class="c both"><th scope="row" class="ic">' + img('type', TYPE_ICON[card(id).typeOrder], card(id).type) + '</th><td colspan="' + k + '">' + tile(id) + '</td></tr>').join('');
		const slots = Array.from({ length: Math.max(0, 6 - now.r.fixed.length - n) }, () => '<tr class="c both"><th></th><td colspan="' + k + '">' + b('pick', '', 'r3-c fc-slot', '', '<span><b>＋ サポカを選ぶ</b></span>') + '</td></tr>').join('');
		const c = v.menu && card(v.menu);
		const menu = c ? '<div class="r3-menu">' + img('rarity', c.rarity.toLowerCase(), c.rarity) + '<span><small>［' + esc(c.title) + '］</small>' + esc(c.chara) + '</span>' + b('detail', c.id, plain, '', 'スキル') + b('fix', c.id, plain, '', fixed.includes(c.id) ? '指定を外す' : '必ず入れる') + '</div>' : '';
		const same = arr(o.saved).slice().sort().join() === now.ids.slice().sort().join();
		const names = (ids) => o.byEff(ids).map((id) => b('sk', id, 'supk' + (arr(get('supPin')).includes(id) ? ' pin' : ''), '', esc(o.skill(id).name))).join('、');
		const skills = v.open ? '<div class="r3-sks">' + now.r.fixed.concat(now.r.cards).map((x) => '<div>' + img('type', TYPE_ICON[x.typeOrder], x.type) + '<b>' + esc(x.chara) + '</b> ' + x.add.length + '種<p>' + names(x.add) + '</p></div>').join('') + '</div>' : '';
		const rest = now.r.rest.length || now.r.never.length ? '<div class="r3-sks fc-rest">' + (now.r.rest.length ? '<div><b>残り' + now.r.rest.length + '種</b><p>' + names(now.r.rest) + '</p></div>' : '') + (now.r.never.length ? '<div><b>サポカ外' + now.r.never.length + '種</b><p>' + o.byEff(now.r.never).map((id) => esc(o.skill(id).name)).join('、') + '</p></div>' : '') + '</div>' : '';
		return '<div class="r3 fc-wrap' + (o.phone ? ' sp' : '') + '">' + ctl + chipRow + (data.unread ? '<p class="r3-note">未読の' + data.unread + '種は数えません</p>' : '') + pager +
			'<table class="r3-t fc-t"><colgroup><col class="r3-l">' + '<col>'.repeat(k) + '</colgroup><tbody>' + metric + diff + both + slots + '</tbody></table>' + menu +
			'<div class="r3-acts">' + (same ? b('clear', '', plain, '', 'リセット') : b('use', '', main, '', 'この編成にする')) + b('open', '', plain, ' aria-expanded="' + v.open + '"', 'スキル ' + (v.open ? '▴' : '▾')) + '</div>' + skills + rest + '</div>';
	}
	/** 表の中で完結する操作。扱ったら true */
	function act(p, v, a, val) {
		if (a === 'sel') { v.sel = +val; v.menu = null; }
		else if (a === 'page') { v.page += +val; v.sel = 0; v.menu = null; }
		else if (a === 'card') v.menu = v.menu === val ? null : val;
		else if (a === 'open') v.open = !v.open;
		else return false;
		return true;
	}
	function fit(root) {
		const wt = root.querySelector('.r3.sp .r3-t');
		if (wt) { const cols = [...wt.querySelectorAll('col')], on = wt.querySelector('tr.top td.on'), i = on ? on.cellIndex : 0, free = wt.clientWidth - cols[0].offsetWidth || wt.clientWidth - 56;
			if (cols.length === 4) cols.slice(1).forEach((c, k) => { c.style.width = (free * (k + 1 === i ? 0.38 : 0.31)) + 'px'; }); }
		root.querySelectorAll('.fc-t .r3-c span').forEach((x) => { const b = x.firstChild; b.style.transform = ''; const w = x.clientWidth, need = b.offsetWidth; if (w && need > w) b.style.transform = 'scaleX(' + (w / need) + ')'; });
	}
	window.DeckAlphaFarm = { typeRow, kindSelect, pool, make, reset, shown, current, html, act, fit, byOf, fix, unfix, exclude, cycle };
})();
