/**
 * support-engine.js
 * オススメサポの探索の部品（得られるスキルの種類が最も多くなるサポートカードの組を探す計算）だけを持つ。
 * js/uma-skill-deck-core.js（UmaStar・スキル Deck）と Deck (αテスト) が同じものを使う。
 *
 * - core より前に読む（読み忘れると core が止まってエラーを出す。読むページの一覧は run-verify.mjs の PAGE_SHARED）。
 * - 画面・保存・データの読み込みを持たない。どのスキルを数えるか、どのカードを候補にするかは、呼び出し側が決めて渡す。
 */
(function (global) {
	'use strict';

	// このファイルの版。読むページの ?v= と必ず一緒に上げる（test:verify §1 が一致を見る）
	const SUPPORT_ENGINE_JS_VERSION = '2027-01-02m';

	const OUTSIDE_FRIEND_TYPE = 6;          // 種類の番号（友人・グループ）
	const OUTSIDE_FRIEND_MAX = 1;           // 友人は1枚まで
	const OUTSIDE_DEADLINE_MS = 1500;       // 探索の締め切り。達したら、そのときの最良を返す
	const OUTSIDE_SLICE_MS = 8;             // 画面へ譲るまでの時間

	/* ---- データの形の読み方 ---- */
	/**
	 * イベントの1つの選択肢の「成功側」。選択肢の形は2つ ――
	 * (ア) `{ skills: [...] }`（成否に分かれない）と (イ) `{ results: [[...], [...], ...] }`
	 * （結果が分かれる。**先頭がいちばん良い結果＝成功**）。(イ) の2番目以降（失敗側）は
	 * 編成では使わない（失敗したときのスキルは基本的に下位のスキルで、利用者の関心の外）。
	 */
	function eventChoiceSuccessSkills(choice) {
		return eventChoiceSkillsAt(choice, 0);
	}
	/**
	 * イベントの1つの選択肢の、結果の位置 pos（0始まり）のスキル（結果の切り替え。roster.resultPicks）。`{ skills }` は位置によらずそのまま。
	 * `{ results }` は results[pos]。**その選択肢の結果の数が pos より少ないときは、最後の結果にまるめる**。pos が 0 なら eventChoiceSuccessSkills と同じ。
	 */
	function eventChoiceSkillsAt(choice, pos) {
		if (!choice) return [];
		if (Array.isArray(choice.skills)) return choice.skills;
		if (Array.isArray(choice.results) && choice.results.length > 0) {
			const i = Math.min(Math.max(Number.isInteger(pos) ? pos : 0, 0), choice.results.length - 1);
			return Array.isArray(choice.results[i]) ? choice.results[i] : [];
		}
		return [];
	}
	/** イベントの行 → [{ idx, alts: [[skillId…]…] }]。done のときだけ。選択肢は成功側。スキルを得ない選択肢も空の選択肢として残す */
	function outsideEventsOf(row, eventsKey) {
		if (!row || row.status !== 'done') return [];
		const out = [];
		(row[eventsKey] || []).forEach((ev, idx) => {
			const alts = ((ev && ev.choices) || []).map(ch => eventChoiceSuccessSkills(ch).map(s => s && s.skillId).filter(Boolean));
			if (alts.length > 0) out.push({ idx: idx, alts: alts });
		});
		return out;
	}
	/** 前段の鎖（直前から根まで）を返す関数を作る。prevOf(skillId) は直前のスキルの配列。無ければ（null）どのスキルも空 */
	function outsideAncestorsOf(prevOf) {
		const memo = new Map();
		return function (id) {
			if (memo.has(id)) return memo.get(id);
			const out = [];
			if (prevOf) {
				const seen = new Set([id]);
				const walk = (x) => prevOf(x).forEach(p => { if (seen.has(p)) return; seen.add(p); out.push(p); walk(p); });
				walk(id);
			}
			memo.set(id, out);
			return out;
		};
	}

	/* ---- ビット列と選択肢 ---- */
	function outsideNow() {
		return (global.performance && typeof global.performance.now === 'function') ? global.performance.now() : Date.now();
	}
	function outsidePopcount32(x) {
		x = x - ((x >>> 1) & 0x55555555);
		x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
		return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
	}
	/** 番号（0〜）の配列 → ビット列（Int32Array。W 語） */
	function outsideMaskOf(bits, W) {
		const m = new Int32Array(Math.max(1, W || 1));
		(bits || []).forEach(i => { m[i >> 5] |= (1 << (i & 31)); });
		return m;
	}
	function outsideMaskPop(m) { let n = 0; for (let i = 0; i < m.length; i++) n += outsidePopcount32(m[i]); return n; }
	function outsideMaskOr(a, b) { const r = new Int32Array(a.length); for (let i = 0; i < a.length; i++) r[i] = a[i] | b[i]; return r; }
	function outsideMaskSubset(a, b) { for (let i = 0; i < a.length; i++) if ((a[i] & ~b[i]) !== 0) return false; return true; }
	function outsideMaskGain(m, cov) { let n = 0; for (let i = 0; i < m.length; i++) n += outsidePopcount32(m[i] & ~cov[i]); return n; }
	/** 重みの表（weights: 番号 → 0以上の整数）。8ビットずつの値の合計を、語×4 の並びに 256 個ずつ持つ */
	function outsideWeightTable(weights, W) {
		const t = new Float64Array(Math.max(1, W) * 4 * 256);
		for (let b = 0; b < Math.max(1, W) * 4; b++) {
			for (let v = 1; v < 256; v++) { const low = 31 - Math.clz32(v & -v); t[b * 256 + v] = t[b * 256 + (v & (v - 1))] + (weights[b * 8 + low] || 0); }
		}
		return t;
	}
	/** ビット列 m の重みの合計。cov を渡すと、cov に無いビットだけ */
	function outsideWeightOf(t, m, cov) {
		let n = 0;
		for (let i = 0; i < m.length; i++) {
			const x = cov ? m[i] & ~cov[i] : m[i];
			if (x !== 0) { const b = i * 1024; n += t[b + (x & 255)] + t[b + 256 + ((x >>> 8) & 255)] + t[b + 512 + ((x >>> 16) & 255)] + t[b + 768 + (x >>> 24)]; }
		}
		return n;
	}
	/**
	 * 他の選択肢の部分集合になる選択肢を落とす（中身が同じなら先に出たものを残す。入力の並びが決まっていれば結果も決まる）。
	 * canDom(x, o) … x が o を落としてよいか（種類の指定があるときは同じ種類どうしだけ、無いときも友人は友人以外を落とさない。
	 * 友人は最大1枚なので、友人の選択肢しか残っていないと、別の友人を選んだ枝でそのキャラクターを使えなくなるため）。無ければ常に落とす。
	 */
	function outsidePareto(list, canDom) {
		const dom = typeof canDom === 'function' ? canDom : () => true;
		const out = [];
		list.forEach(o => {
			if (out.some(x => dom(x, o) && outsideMaskSubset(o.m, x.m))) return;
			for (let i = out.length - 1; i >= 0; i--) if (dom(o, out[i]) && outsideMaskSubset(out[i].m, o.m)) out.splice(i, 1);
			out.push(o);
		});
		return out;
	}

	/**
	 * カードごとの選択肢に、イベントを足す。イベントごとに選択肢（部分集合になるものは落とす）の直積を取る。
	 * mk(ids) … スキルid の配列 → ビット列／canDom … outsidePareto と同じ／picks は選んだ選択肢（2つ以上あるイベントだけ）
	 */
	function outsideFoldEvents(opts, events, mk, canDom, scope, chara) {
		events.forEach(ev => {
			if (ev.alts.length === 1) {
				const am = mk(ev.alts[0]);
				opts = opts.map(o => Object.assign({}, o, { m: outsideMaskOr(o.m, am) }));
				return;
			}
			const alts = outsidePareto(ev.alts.map((al, ci) => ({ m: mk(al), ci: ci })));
			if (alts.every(x => outsideMaskPop(x.m) === 0)) return;
			const next = [];
			opts.forEach(o => alts.forEach(x => next.push(Object.assign({}, o, { m: outsideMaskOr(o.m, x.m),
				picks: outsideMaskPop(x.m) > 0 ? o.picks.concat([Object.assign({ scope: scope, eventIndex: ev.idx, choiceIndex: x.ci }, chara ? { chara: chara } : {})]) : o.picks }))));
			opts = outsidePareto(next, canDom);
		});
		return opts;
	}

	/* ---- 探索の部品（データを知らない。groups だけを見る）----
	   groups: [{ key, options: [{ card, ssr, m（Int32Array）か bits（番号の配列）, type（種類の番号。無くてもよい）}] }]。グループ＝キャラクター（1グループから高々1枚）。
	   選ぶ枚数は K まで。評価は ビットの数（和集合）。cons.weights があれば、ビットの重みの合計（和集合）。
	   cons（無くてもよい）:{ typeMin: { 種類: 最低の枚数 }, friendType, friendMax, fill: [{ key, types: [種類…] }], avoid: [Set(カードid)…], maxShare }
     - avoid: どの Set とも、同じカードが maxShare 枚までの組だけを数える（2位以下を出すときに、上の順位の組と似た組を外す）
	     - friendType の選択肢は、選ぶ組の中で friendMax 枚まで（種類の指定に関係なく）
	     - typeMin: 選んだ組（増分が正のカード）に、残りの枚数で「使っていないキャラクター」（fill。無ければ groups から作る）を種類ごとに足して満たせる組だけを数える
	       （満たせない枝は落とす。照合は二部グラフの増加路。不足を埋めるカードは増分0 として、組み立てで足す）。根から満たせなければ state().infeasible */
	function outsideEngine(groupsIn, W, K, consIn) {
		const weights = consIn && consIn.weights ? outsideWeightTable(consIn.weights, W) : null;
		const pop = weights ? (m) => outsideWeightOf(weights, m, null) : outsideMaskPop;
		const gain = weights ? (m, cov) => outsideWeightOf(weights, m, cov) : outsideMaskGain;
		const groups = groupsIn.map(g => ({ key: g.key, opts: g.options.map(o => ({ card: o.card, ssr: o.ssr ? 1 : 0, m: o.m || outsideMaskOf(o.bits, W), ref: o, type: typeof o.type === 'number' ? o.type : null })) }));
		groups.forEach(g => g.opts.forEach(o => { o.pc = pop(o.m); }));
		const G = groups.length;
		const zero = () => new Int32Array(Math.max(1, W));
		// 友人の上限と、種類の最低枚数
		const cons = consIn || {};
		const friendType = typeof cons.friendType === 'number' ? cons.friendType : null;
		const friendMax = typeof cons.friendMax === 'number' ? cons.friendMax : Infinity;
		const typeMin = new Map();
		Object.keys(cons.typeMin || {}).forEach(k => { const n = cons.typeMin[k]; if (typeof n === 'number' && n > 0) typeMin.set(Number(k), n); });
		const minTypes = Array.from(typeMin.keys()).sort((a, b) => a - b);
		const fill = (Array.isArray(cons.fill) ? cons.fill : groups.map(g => ({ key: g.key, types: g.opts.map(o => o.type) })))
			.map(e => ({ key: e.key, types: new Set((e.types || []).filter(t => typeof t === 'number')) }));
		const fillIdxOfKey = new Map(fill.map((e, i) => [e.key, i]));
		const fillByType = new Map(minTypes.map(t => [t, fill.map((e, i) => (e.types.has(t) ? i : -1)).filter(i => i >= 0)]));
		const groupFill = groups.map(g => (fillIdxOfKey.has(g.key) ? fillIdxOfKey.get(g.key) : -1));
		const avoid = cons.avoid || [];
		const allowed = (o, picks) => {
			for (const s of avoid) { if (!s.has(o.card)) continue; let n = 1; for (const p of picks) if (s.has(p.card)) n++; if (n > cons.maxShare) return false; }
			if (friendType === null || o.type !== friendType) return true;
			let n = 0; picks.forEach(p => { if (p.type === friendType) n++; });
			return n < friendMax;
		};
		/** picks（選んだ選択肢）と、その群の番号 pickGroups で、残り left 枚を使って種類の不足を埋められるか */
		function feasible(picks, pickGroups, left) {
			if (minTypes.length === 0) return true;
			const need = [];
			for (const t of minTypes) {
				const want = typeMin.get(t);
				if (t === friendType && want > friendMax) return false;
				let have = 0; picks.forEach(o => { if (o.type === t) have++; });
				for (let i = have; i < want; i++) need.push(t);
			}
			if (need.length === 0) return true;
			if (need.length > left) return false;
			const used = new Set(pickGroups.map(g => groupFill[g]).filter(i => i >= 0));
			const owner = new Map();
			const aug = (ni, seen) => {
				for (const fi of fillByType.get(need[ni])) {
					if (used.has(fi) || seen.has(fi)) continue;
					seen.add(fi);
					const cur = owner.get(fi);
					if (cur === undefined || aug(cur, seen)) { owner.set(fi, ni); return true; }
				}
				return false;
			};
			for (let ni = 0; ni < need.length; ni++) if (!aug(ni, new Set())) return false;
			return true;
		}
		// 出発点の被覆（cons.bases。指定したカードで得られるもの。選び方が複数あれば複数）。無ければ空の1つ。
		// どの出発点から探しても同じ枝刈りの基準（best）を使う。最良の組には出発点の番号（base）を付ける
		const bases = (Array.isArray(cons.bases) && cons.bases.length > 0 ? cons.bases : [zero()]).map(m => (m instanceof Int32Array ? m : outsideMaskOf(m, W)));
		let best = null;       // { score, size, ssr, ids（昇順）, picks: [option], base }
		let nodes = 0, finished = false, timedOut = false, infeasible = false;
		const cmpIds = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
		const better = (a, b) => {
			if (!b) return true;
			if (a.score !== b.score) return a.score > b.score;
			if (a.size !== b.size) return a.size < b.size;
			if (a.ssr !== b.ssr) return a.ssr > b.ssr;
			const c = cmpIds(a.ids, b.ids);
			if (c !== 0) return c < 0;
			return a.base < b.base;
		};
		const candidateOf = (score, picks, base) => ({ score: score, size: picks.length, ssr: picks.reduce((s, o) => s + o.ssr, 0),
			ids: picks.map(o => o.card).sort(), picks: picks.slice(), base: base || 0 });
		// 必ず含むビット（cons.req。ピン止めしたスキル）。あれば、最良の候補にするのは req をすべて含む組だけ
		const req = cons.req ? (cons.req instanceof Int32Array ? cons.req : outsideMaskOf(cons.req, W)) : null;
		const reqOk = (cov) => req === null || outsideMaskSubset(req, cov);
		// 1つの選択肢が含められる req のビットの最大（残りの枚数で不足を埋められるかの見積もり）
		let reqMaxPer = 0;
		if (req !== null) groups.forEach(g => g.opts.forEach(o => { let n = 0; for (let i = 0; i < W; i++) n += outsidePopcount32(o.m[i] & req[i]); if (n > reqMaxPer) reqMaxPer = n; }));
		// (a) 貪欲法の解を出発点にして、枝刈りを早く効かせる（種類の不足を埋められる途中までの組だけを使う）
		bases.forEach((bm, bi) => {
			let cov = bm, covN = pop(bm); const used = new Set(); const picks = [], pg = [];
			if (covN > 0 && reqOk(cov) && feasible(picks, pg, K)) { const c0 = candidateOf(covN, picks, bi); if (better(c0, best)) best = c0; }
			for (let k = 0; k < K; k++) {
				let bg = 0, bo = null, bgi = -1;
				for (let g = 0; g < G; g++) {
					if (used.has(g)) continue;
					for (const o of groups[g].opts) { if (!allowed(o, picks)) continue; const gn = gain(o.m, cov); if (gn > bg) { bg = gn; bo = o; bgi = g; } }
				}
				if (!bo) break;
				used.add(bgi); picks.push(bo); pg.push(bgi); cov = outsideMaskOr(cov, bo.m); covN += bg;
				if (reqOk(cov) && feasible(picks, pg, K - picks.length)) { const c = candidateOf(covN, picks, bi); if (better(c, best)) best = c; }
			}
		});
		// 判定（outsidePinFeasible）が見つけた組（cons.seed＝{ base, picks: [{ g, oi }] }）を出発点に、貪欲法で残りの枠を埋めた組を最初の最良にする
		// （req を含む組が最初から最良にあるので、締め切りで止まった途中の結果も必ずピンを含む）
		if (req !== null && cons.seed &&Array.isArray(cons.seed.picks)) {
			const bi = typeof cons.seed.base === 'number' && cons.seed.base >= 0 && cons.seed.base < bases.length ? cons.seed.base : 0;
			let cov = bases[bi], covN = pop(cov); const used = new Set(); const picks = [], pg = [];
			let valid = true;
			cons.seed.picks.forEach(s => {
				const o = groups[s.g] && groups[s.g].opts[s.oi];
				if (!o || used.has(s.g) || !allowed(o, picks)) { valid = false; return; }
				used.add(s.g); picks.push(o); pg.push(s.g); cov = outsideMaskOr(cov, o.m);
			});
			if (valid && picks.length <= K) {
				covN = pop(cov);
				const consider = () => { if (covN > 0 && reqOk(cov) && feasible(picks, pg, K - picks.length)) { const c = candidateOf(covN, picks, bi); if (better(c, best)) best = c; } };
				consider();
				for (let k = picks.length; k < K; k++) {
					let bg = 0, bo = null, bgi = -1;
					for (let g = 0; g < G; g++) {
						if (used.has(g)) continue;
						for (const o of groups[g].opts) { if (!allowed(o, picks)) continue; const gn = gain(o.m, cov); if (gn > bg) { bg = gn; bo = o; bgi = g; } }
					}
					if (!bo) break;
					used.add(bgi); picks.push(bo); pg.push(bgi); cov = outsideMaskOr(cov, bo.m); covN += bg;
					consider();
				}
			}
		}
		const stack = [];
		const pickStack = [];
		const pickGroupStack = [];
		const popFrame = (f) => { if (f.picked) { pickStack.pop(); pickGroupStack.pop(); } stack.pop(); };
		// 出発点ごとに根を積む（番号の小さいものから探す）
		for (let bi = bases.length - 1; bi >= 0; bi--) {
			stack.push({ cands: groups.map((_, g) => g), left: K, cov: bases[bi], covN: pop(bases[bi]), order: null, gains: null, i: 0, os: null, oi: 0, picked: false, root: true, base: bi });
		}
		const worth = (ub, f) => {
			const B = best ? best.score : 0;
			if (ub > B) return true;
			if (ub < B) return false;
			// req を含まない f は候補にしていないので、同点でも、枚数で負けない範囲は調べる
			if (req !== null && !reqOk(f.cov)) return best === null || pickStack.length + 1 <= best.size;
			// 同点: すでに f の時点の組が B に届いていれば、深くなるだけの組は負ける。届いていないときだけ、枚数で負けない範囲で調べる
			return f.covN < B && (best === null || pickStack.length + 1 <= best.size);
		};
		/** 時間（ms）まで進める。'done'（探索が終わった）／'yield'（譲る時間）／'timeout'（締め切り）。 */
		function step(sliceMs, deadlineAt) {
			const sliceEnd = outsideNow() + sliceMs;
			let iter = 0;
			while (stack.length > 0) {
				if ((++iter & 63) === 0) {
					const t = outsideNow();
					if (t >= deadlineAt) { timedOut = true; return 'timeout'; }
					if (t >= sliceEnd) return 'yield';
				}
				const f = stack[stack.length - 1];
				if (f.order === null) {
					nodes++;
					const d = pickStack.length;
					// 種類の不足を、残りの枚数と使っていないキャラクターで埋められない枝は落とす（この先の組もすべて埋められない）
					if (!feasible(pickStack, pickGroupStack, f.left)) { if (f.root) infeasible = true; popFrame(f); continue; }
					if (f.covN > 0 && reqOk(f.cov) && (!best || f.covN > best.score || (f.covN === best.score && d <= best.size))) {
						const c = candidateOf(f.covN, pickStack, f.base);
						if (better(c, best)) best = c;
					}
					if (f.left === 0) { popFrame(f); continue; }
					// 種類の不足（この時点で、まだ足りない種類と枚数）。上限の見積もりに使う
					f.need = null;
					if (minTypes.length > 0) {
						const nd = [];
						minTypes.forEach(t => { let have = 0; pickStack.forEach(o => { if (o.type === t) have++; }); if (typeMin.get(t) > have) nd.push([t, typeMin.get(t) - have]); });
						if (nd.length > 0) f.need = nd;
					}
					const gs = [];
					for (const g of f.cands) {
						let mx = 0;
						const tg = f.need ? {} : null;   // 不足している種類ごとの、この群の最大の増分
						for (const o of groups[g].opts) {
							if (!allowed(o, pickStack)) continue;
							if (tg && o.type !== null && f.need.some(x => x[0] === o.type)) { const gn0 = gain(o.m, f.cov); if (gn0 > (tg[o.type] || 0)) tg[o.type] = gn0; if (gn0 > mx) mx = gn0; continue; }
							if (o.pc <= mx) continue;
							const gn = gain(o.m, f.cov); if (gn > mx) mx = gn;
						}
						if (mx > 0) gs.push([mx, g, tg]);
					}
					if (gs.length === 0) { popFrame(f); continue; }
					gs.sort((a, b) => (b[0] - a[0]) || (a[1] - b[1]));
					f.order = gs.map(x => x[1]);
					f.gains = gs.map(x => x[0]);
					f.tgains = f.need ? gs.map(x => x[2]) : null;
					f.i = 0; f.os = null;
					// req の不足を、残りの枚数と残りのグループで埋められない枝は落とす。
					// 不足のビットごとに「そのビットを持つグループが order の何番目まであるか」の最小（reqLast）を持ち、f.i がそれを越えたら、この先の組はどれも req を含まない
					f.reqLast = Infinity;
					if (req !== null) {
						const miss = new Int32Array(W); let mc = 0;
						for (let i = 0; i < W; i++) { miss[i] = req[i] & ~f.cov[i]; mc += outsidePopcount32(miss[i]); }
						if (mc > 0) {
							if (mc > f.left * reqMaxPer) { popFrame(f); continue; }
							// 並べ方: 不足のビットのうち持つグループが最も少ないもの（rarest）を持つグループを先に試す（その中と残りは増分の順のまま）。
							// どの組も、そのビットを持つグループを少なくとも1つ含むので、先頭の数グループを試し終えた時点で reqLast により枝が閉じる。
							// 並べ替えた frame は、上限の見積もりを「order[f.i..] の増分の上位」で計算し直す（f.reordered）
							const holders = new Map();
							f.order.forEach(g => {
								for (const o of groups[g].opts) {
									if (!allowed(o, pickStack)) continue;
									for (let i = 0; i < W; i++) { let x = o.m[i] & miss[i]; while (x !== 0) { const b = x & -x; const bit = i * 32 + 31 - Math.clz32(b); if (!holders.has(bit)) holders.set(bit, new Set()); holders.get(bit).add(g); x ^= b; } }
								}
							});
							if (holders.size < mc) { popFrame(f); continue; }
							let rare = null;
							holders.forEach(s => { if (rare === null || s.size < rare.size) rare = s; });
							const idx0 = f.order.map((g, j) => j);
							const first = idx0.filter(j => rare.has(f.order[j])), rest = idx0.filter(j => !rare.has(f.order[j]));
							if (first.length > 0 && first[first.length - 1] !== first.length - 1) {
								const perm = first.concat(rest);
								f.order = perm.map(j => f.order[j]);
								f.gains = perm.map(j => f.gains[j]);
								if (f.tgains) f.tgains = perm.map(j => f.tgains[j]);
								f.reordered = true;
							}
							const last = new Map();
							f.order.forEach((g, j) => {
								for (const o of groups[g].opts) {
									if (!allowed(o, pickStack)) continue;
									for (let i = 0; i < W; i++) { let x = o.m[i] & miss[i]; while (x !== 0) { const b = x & -x; last.set(i * 32 + 31 - Math.clz32(b), j); x ^= b; } }
								}
							});
							if (last.size < mc) { popFrame(f); continue; }
							last.forEach(j => { if (j < f.reqLast) f.reqLast = j; });
						}
					}
				}
				if (f.os === null) {
					if (f.i >= f.order.length) { popFrame(f); continue; }
					if (f.i > f.reqLast) { popFrame(f); continue; }
					// 上限の見積もり: 残り left 枚のうち、不足を埋めるのに要る枚数（不足の合計）は、その種類のカードにしか使えない。
					// ＝「自由に選べる left − 不足の合計 枚の、増分の上位」＋「不足している種類ごとに、その種類の増分の上位（不足の枚数ぶん）」（同じ群を両方で数えても上限としては正しい）
					let ub = f.covN;
					const needTotal = f.need ? f.need.reduce((s, x) => s + x[1], 0) : 0;
					const freeN = Math.max(0, f.left - needTotal);
					let ubPick = null;   // 並べ替えた frame で、この枝（order[f.i] を選ぶ）だけの上限
					if (f.reordered) {
						const gsuf = f.gains.slice(f.i).sort((a, b) => b - a);
						for (let j = 0; j < Math.min(freeN, gsuf.length); j++) ub += gsuf[j];
						if (freeN >= 1) {
							const rest = f.gains.slice(f.i + 1).sort((a, b) => b - a);
							ubPick = ub - gsuf.slice(0, Math.min(freeN, gsuf.length)).reduce((s, x) => s + x, 0) + f.gains[f.i];
							for (let j = 0; j < Math.min(freeN - 1, rest.length); j++) ubPick += rest[j];
						}
					}
					else for (let j = f.i; j < Math.min(f.i + freeN, f.gains.length); j++) ub += f.gains[j];
					if (f.need) f.need.forEach(([t, n]) => {
						const vals = [];
						for (let j = f.i; j < f.tgains.length; j++) { const v = f.tgains[j][t]; if (v > 0) vals.push(v); }
						vals.sort((a, b) => b - a);
						for (let k = 0; k < Math.min(n, vals.length); k++) ub += vals[k];
					});
					if (!worth(ub, f)) { popFrame(f); continue; }
					// 並べ替えた frame:この枝だけの上限で届かなければ、この枝だけ飛ばす（種類の不足があるときは使わない。不足の枠を数え分けられないため）
					if (ubPick !== null && !f.need && !worth(ubPick, f)) { f.i++; continue; }
					const g = f.order[f.i];
					f.os = groups[g].opts.map(o => ({ o: o, gn: gain(o.m, f.cov) })).filter(x => x.gn > 0 && allowed(x.o, pickStack))
						.sort((a, b) => (b.gn - a.gn) || (a.o.card < b.o.card ? -1 : a.o.card > b.o.card ? 1 : 0)).map(x => x.o);
					f.oi = 0;
				}
				if (f.oi < f.os.length) {
					const o = f.os[f.oi++];
					const nc = outsideMaskOr(f.cov, o.m);
					pickStack.push(o);
					pickGroupStack.push(f.order[f.i]);
					stack.push({ cands: f.order.slice(f.i + 1), left: f.left - 1, cov: nc, covN: pop(nc), order: null, gains: null, i: 0, os: null, oi: 0, picked: true, base: f.base });
				} else { f.i++; f.os = null; }
			}
			finished = true;
			return 'done';
		}
		return { step: step, state: function () { return { best: best, nodes: nodes, finished: finished, timedOut: timedOut, groups: G, infeasible: infeasible }; } };
	}
	/** 締め切りまで一気に回す（譲らない。検査・node 用） */
	function outsideRunSync(engine, deadlineMs) {
		const t0 = outsideNow();
		const st = engine.step(Infinity, t0 + deadlineMs);
		const s = engine.state();
		return { best: s.best, nodes: s.nodes, partial: st === 'timeout', ms: outsideNow() - t0, groups: s.groups, infeasible: !!s.infeasible };
	}
	/** 時間で区切って、区切りごとに画面へ譲る（締め切りに達したら、そのときの最良を返す） */
	async function outsideRunAsync(engine, deadlineMs, sliceMs) {
		const t0 = outsideNow();
		const deadlineAt = t0 + deadlineMs;
		let st;
		for (;;) {
			st = engine.step(sliceMs, deadlineAt);
			if (st !== 'yield') break;
			await new Promise(function (resolve) { global.setTimeout(resolve, 0); });
		}
		const s = engine.state();
		return { best: s.best, nodes: s.nodes, partial: st === 'timeout', ms: outsideNow() - t0, groups: s.groups, infeasible: !!s.infeasible };
	}

	/* ---- 練習性能（カード1枚ごとの点の合計）が上位の組を、正確に数える ---- */
	/**
	 * cards: [{ id, pts, type, charas: [名前] }]。この中から slots 枚を選び、点の合計の大きい順に limit 組まで返す（同じ合計は id の並びの順）。
	 * need … { 種類: あと何枚以上 }／friendType・friendCap … 友人の種類の番号と、選べる枚数／kinds … 何種類以上か（have の種類を含む）／
	 * have … 指定したカードの種類／taken … 使えない名前／covers … [Set(id)…] それぞれ1枚以上を入れる／ok(組) … 最後の条件
	 * rest() は長い計算の合間に呼ぶ。返り値: [{ cards, sum }]
	 */
	async function outsideTopSets(q, rest) {
		const { slots, need = {}, friendType = OUTSIDE_FRIEND_TYPE, friendCap = OUTSIDE_FRIEND_MAX, kinds = 1, have = [], taken = [], covers = [], ok, limit = 15 } = q;
		const pool = q.cards.slice().sort((a, b) => b.pts - a.pts || (a.id < b.id ? -1 : 1));
		const best = [], picks = [], used = new Set(taken), banned = new Set();
		let sum = 0, friends = 0, nodes = 0;
		const worst = () => (best.length < limit ? -Infinity : best[limit - 1].sum);
		const fits = (c) => !banned.has(c) && !picks.includes(c) && !(c.type === friendType && friends >= friendCap) && !c.charas.some((x) => used.has(x));
		const push = (c) => { picks.push(c); c.charas.forEach((x) => used.add(x)); sum += c.pts; if (c.type === friendType) friends++; };
		const pop = () => { const c = picks.pop(); c.charas.forEach((x) => used.delete(x)); sum -= c.pts; if (c.type === friendType) friends--; };
		/** from から後のカードで、残りの枚数を埋めたときの点の上限。埋められなければ null（キャラクターの重なりは見ないので、実際以上になる） */
		const bound = (from) => {
			let left = slots - picks.length, value = 0;
			if (!left) return 0;
			const lack = {}, types = new Set(have);
			picks.forEach((c) => types.add(c.type));
			let needed = 0;
			for (const t of Object.keys(need)) { const n = need[t] - picks.filter((c) => c.type === +t).length; if (n > 0) { lack[t] = n; needed += n; types.add(+t); } }
			let more = Math.max(0, kinds - types.size), free = left - needed - more;
			if (free < 0) return null;
			for (let j = from; j < pool.length; j++) {
				const c = pool[j];
				if (!fits(c)) continue;
				if (lack[c.type] > 0) lack[c.type]--;
				else if (more > 0 && !types.has(c.type)) { types.add(c.type); more--; }
				else if (free > 0) free--;
				else continue;
				value += c.pts;
				if (!--left) return value;
			}
			return null;
		};
		const add = () => {
			for (const t of Object.keys(need)) if (picks.filter((c) => c.type === +t).length < need[t]) return;
			if (new Set(have.concat(picks.map((c) => c.type))).size < kinds) return;
			if (ok && !ok(picks)) return;
			const x = { cards: picks.slice(), sum, key: picks.map((c) => c.id).sort().join() };
			let i = best.length;
			while (i > 0 && (best[i - 1].sum < x.sum || (best[i - 1].sum === x.sum && best[i - 1].key > x.key))) i--;
			best.splice(i, 0, x);
			if (best.length > limit) best.pop();
		};
		const pause = async () => { if (rest && !(++nodes & 255)) await rest(); };
		const search = async (from) => {
			if (picks.length === slots) { add(); return; }
			for (let j = from; j < pool.length; j++) {
				const b = bound(j);
				if (b === null || sum + b < worst()) break;
				const c = pool[j];
				if (!fits(c)) continue;
				push(c);
				await pause();
				await search(j + 1);
				pop();
			}
		};
		// 必ず要るもの（covers）は、先に1枚ずつ決める。前の枝で試したカードは外すので、同じ組は二度数えない
		const withCovers = async () => {
			const open = covers.find((set) => !picks.some((c) => set.has(c.id)));
			if (!open) { await search(0); return; }
			if (picks.length === slots) return;
			const out = [];
			for (const c of pool) {
				if (!open.has(c.id) || !fits(c)) continue;
				push(c);
				const b = bound(0);
				if (b !== null && sum + b >= worst()) { await pause(); await withCovers(); }
				pop();
				banned.add(c); out.push(c);
			}
			out.forEach((c) => banned.delete(c));
		};
		if (slots >= 0) await withCovers();
		return best.map((x) => ({ cards: x.cards, sum: x.sum }));
	}

	global.UmaSupportEngine = { version: SUPPORT_ENGINE_JS_VERSION,
		OUTSIDE_FRIEND_TYPE, OUTSIDE_FRIEND_MAX, OUTSIDE_DEADLINE_MS, OUTSIDE_SLICE_MS, eventChoiceSkillsAt, eventChoiceSuccessSkills, outsideEventsOf, outsideAncestorsOf,
		outsideNow, outsidePopcount32, outsideMaskOf, outsideMaskPop, outsideMaskOr, outsidePareto, outsideFoldEvents, outsideEngine, outsideRunSync, outsideRunAsync, outsideTopSets };
})(window);
