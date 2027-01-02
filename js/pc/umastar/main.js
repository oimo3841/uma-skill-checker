/* js/pc/umastar/main.js — UmaStar の編成の画面。
 * 登録の形と決まりは js/pc/README.md。保存は sets.ops・roster.ops・core.outside を呼ぶだけで、呼ぶと refresh('changed') が届いて描き直す。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const T = { U: { panel: null, fx: null, q: '', type: 0, flt: null, lim: 40, friend: true, sort: 'cov', miss: false, hs: 'def' }, P: [], pState: 'load', stamp: 0 };
	let A = null, Out = null, Rank = null, timer = 0, stale = true, mounted = null;
	/** 画面が替わる演出の最中は、終わってからにする */
	const calm = (fn) => (UmaPc.effect && UmaPc.effect.after ? UmaPc.effect.after(fn) : fn());
	const soon = () => { if (!timer) timer = setTimeout(() => calm(() => { timer = 0; paint(); }), 0); };

	/* ---- 材料を集めて計算する ---- */
	const parKey = () => 'umastar.par.' + (T.bridge.sets.getCurrent().templateId || 'new');
	/** 親の選び方を替える。「元に戻す」で前の選び方に戻る（そのセットを開いているあいだだけ） */
	const parSet = (v) => {
		const key = parKey(), prev = UmaPc.prefs.get(key, null), put = (x) => { UmaPc.prefs.set(key, x); stale = true; soon(); };
		if (JSON.stringify(prev || { A: null, B: null, basis: 'plan' }) === JSON.stringify(v)) { put(v); return; }
		T.core.pushUndo({ scope: 'list', outside: true, quiet: true, doneLabel: '親の選び方を変えました', undoneLabel: '親の選び方を戻しました',
			baseline: JSON.stringify(prev), probe: () => JSON.stringify(UmaPc.prefs.get(key, null)), available: () => parKey() === key, apply: () => { put(prev); return true; } });
		put(v);
	};
	/** 複製・名前を付けて保存で新しいセットに移るとき、選んでいる親も持っていく */
	const carryPar = (run) => {
		const from = parKey(), v = UmaPc.prefs.get(from, null);
		run();
		const to = parKey();
		if (to === from) return;
		UmaPc.prefs.set(to, v);
		if (from === 'umastar.par.new') UmaPc.prefs.set(from, null);
	};
	function calc() {
		const cur = T.bridge.sets.getCurrent(), sel = UmaPc.prefs.get(parKey(), null) || {}, has = (id) => (id && T.par(id) ? id : null);
		T.roster = T.bridge.roster.getRoster(); T.set = cur.set;
		T.M.forget();
		// 育成ウマ娘と同じキャラになった親は、計算に入れない（覚えた選び方は残すので、育成ウマ娘を戻すと戻る）
		const u = T.roster.noPlan ? null : T.uma(T.roster.umaId), ok = (id) => (has(id) && !(u && T.par(id).chara === u.charaName) ? id : null);
		const a = ok(sel.A), b = ok(sel.B);
		T.D = T.M.build({ roster: T.roster, current: cur, summary: T.bridge.sets.getSetSummary(), view: UmaPc.prefs.get('umastar.view', 'phase'), A: a, B: b, basis: (a || b) && sel.basis === 'real' ? 'real' : 'plan', parent: T.par });
		T.S = T.D.S;
		UmaPc.setRace(T.S.race);
		if (T.dial && T.dial.live() !== undefined) T.S.use = T.dial.live();
		T.D.uqNames = T.Uq.names(T.S);
		T.PT = T.M.valuesOf(T.roster, T.set);
		T.marks = T.bridge.sets.getMarkerKinds() || {};
		// ◎と○を切り替えられるスキル（id → 本育成 r・因子周回 f）。両方にあるものは、本育成の側を切り替える
		const fc = T.S.noPlan ? null : T.bridge.sets.getFactorCircles();
		T.cir = new Map((fc ? fc.candidates : []).map((c) => [c[0], 'f']).concat(T.D.rows.filter((r) => r.circle).map((r) => [r.id, 'r'])));
		T.cirUp = (id) => !(T.cir.get(id) === 'r' ? T.roster.keepCircleIds || [] : T.S.keep).includes(id);
		T.stamp++;
		stale = false;
	}
	/* 「脚質オススメ」の欄は、脚質・レース・距離・バ場が変わったら取り直して、チェックもその脚質の初めの状態に付け直す */
	const styKey = () => JSON.stringify([T.S.style, T.S.race && T.S.race.id, T.S.dist, T.S.surf, T.S.noPlan]);
	async function styLoad(p) {
		const key = p.key = styKey();
		p.plan = null; p.pick = new Set();
		const plan = await T.bridge.sets.ops.getStylePlan();
		if (p.key !== key) return;
		p.plan = plan;
		if (plan.ok) plan.sections.forEach((s) => s.rows.forEach((r) => { if (r.defaultOn && !r.gray) p.pick.add(r.id); }));
		if (T.U.panel === p) T.Panel.draw();
	}
	const styWatch = () => { const p = T.U.panel; if (p && p.t === 'sty' && p.key !== styKey()) styLoad(p); };
	function paint() {
		if (!mounted || !T.body.isConnected || !T.body.clientWidth) { stale = true; return; }
		if (stale) calc();
		// 指定した固有より少ない数は選べない。Deck の側で人が増えていたら、種類の数を上げる（下げはしない）
		if (!T.S.noPlan && T.D.uqNames.length > T.S.uqN) T.bridge.sets.ops.setInheritedUnique('count', T.D.uqNames.length);
		T.Uq.draw();
		Rank.watch(); T.Rec.watch(); Out.watch(); styWatch();
		const wide = !!T.U.panel, was = !!T.$('#us-pan').firstChild;
		const left = T.U.side === 'left', turn = T.body.classList.contains('side-l') !== left, g = (T.gOn || T.pin()) && T.View.canGather();
		T.View.top(); T.View.pt(); T.View.lineup();
		// 欄の開け閉め・左右の入れ替えでは、段階の列が動く。行がどこへ行ったか分かるように動かして見せる
		if (T.D.shown && (wide !== was || turn || g !== V().gather)) T.View.move(g, () => { T.body.classList.toggle('side-l', left); T.Panel.draw(); });
		else { T.body.classList.toggle('side-l', left); V().gather = g; T.Panel.draw(); T.View.board(); }
		T.D.shown = true;
		T.Par.shelf();
		if (wide !== was) T.View.placeGauge();
		if (T.$('#us-ov').firstChild) T.Par.heat();
	}
	/** 因子周回へ足す・入れ替える欄が開いているあいだは、集めた形のままにする（左右どちらでも、結果は右に出る） */
	T.pin = () => !!T.U.panel && ['fcard', 'add', 'paste', 'out', 'sty'].includes(T.U.panel.t);
	T.draw = soon;
	T.open = function (p) { Object.assign(T.U, { q: '', lim: 40, type: 0, flt: null, panel: p }); paint(); const q = T.$('#us-q'); if (q) q.focus({ preventScroll: true }); };
	const same = (t, i) => T.U.panel && T.U.panel.t === t && (i === undefined || T.U.panel.i === i);

	/** 入れ替えたときの合計の差。入れられないときは理由の短い文 */
	T.swapDiff = function (o) {
		const r = JSON.parse(JSON.stringify(T.roster)), core = T.core;
		if (o.uma) { r.umaId = o.uma; if ((r.cardIds || []).some((id) => id && core.umaSharedCharasOf(o.uma, T.card(id)).length)) return '同じキャラ'; }
		else {
			const c = (r.cardIds || []).slice(), mine = core.charactersOfCard(T.card(o.card));
			while (c.length < 6) c.push(null);
			if (c.some((id, i) => i !== o.i && id && core.charactersOfCard(T.card(id)).some((n) => mine.includes(n)))) return '同じキャラ';
			if (r.umaId && core.umaSharedCharasOf(r.umaId, T.card(o.card)).length) return '育成ウマ娘と同じ';
			c[o.i] = o.card;
			r.cardIds = c;
		}
		const t = T.M.totalOf(r, T.set, T.D.fr.map((x) => x.raw));
		return t ? t.total - T.D.total : null;
	};

	/* ---- 押したときの動き（data-a の名前） ---- */
	function actions(ctx) {
		const R = T.bridge.roster.ops, S = T.bridge.sets.ops, core = T.core, U = T.U, sh = ctx.shell, esc = V().esc, fmt = V().fmt, val = (b) => b.dataset.v;
		const warn = (msg) => { if (msg) T.toast(msg, 'warn'); return !msg; }, hide = T.popHide, seg = V().seg;
		const setPar = (n) => parSet(Object.assign({ A: T.S.A, B: T.S.B, basis: T.S.basis }, n));
		return {
			undo() { hide(); core.performUndo(); soon(); }, close() { U.panel = null; soon(); }, side() { U.side = U.side === 'left' ? 'right' : 'left'; UmaPc.prefs.set('umastar.side', U.side); paint(); const b = T.$('[data-a=side]'); if (b) b.focus({ preventScroll: true }); },
			style(b) { R.setFilter('style', T.S.style === val(b) ? '' : val(b), { undo: true }); },
			view(b) { UmaPc.prefs.set('umastar.view', val(b)); stale = true; soon(); },
			fx(b) { U.fx = U.fx === val(b) ? null : val(b); T.View.pt(); T.View.light(); },
			basis(b) { setPar({ basis: val(b) }); },
			/* 編成 */
			uma() { if (same('uma')) { U.panel = null; soon(); } else { T.open({ t: 'uma' }); if (T.S.uma) R.markAcquireSeen(); } },   // 育成ウマ娘のイベントを開いたら、条件つきのイベントは確かめたことにする（今の画面と同じ）
			card(b) { const i = +val(b); if (same('card', i)) { U.panel = null; soon(); } else T.open({ t: 'card', i: i, list: T.View.openCount(i + 1) ? 0 : U.last || 0 }); },   // 未選択のイベントがあるカードは、イベントから開く
			fcard(b) { const i = +val(b); if (same('fcard', i)) { U.panel = null; soon(); } else T.open({ t: 'fcard', i: i }); },
			fr() { U.friend = !U.friend; UmaPc.prefs.set('umastar.friend', U.friend); T.View.board(); T.Panel.draw(); T.Par.shelf(); const b = T.$('#us-sh [data-a=fr]'); if (b) b.focus(); }, mem() { T.open({ t: 'mem' }); }, evo() { T.open({ t: 'evo' }); R.markEvoSeen(); }, add() { T.open({ t: 'add' }); T.condOpen(); }, ncl(b) { T.open({ t: 'ncl', v: val(b) }); },
			plist(b) { U.panel.list = +val(b); U.last = U.panel.list; T.Panel.draw(); }, type(b) { U.type = +val(b); T.Panel.draw(); }, flt(b) { U.flt = U.flt === val(b) ? null : val(b); T.Panel.draw(); }, more() { U.lim += 40; T.Panel.list(); },
			setu(b) { const i = T.S.cards.indexOf(null); U.panel = i >= 0 ? { t: 'card', i: i, list: 1 } : { t: 'uma' }; U.q = ''; const put = () => R.setUma(val(b), { undo: true }); if (T.S.uma) T.bulk(put); else put(); soon(); },
			setc(b) {
				const p = U.panel, id = val(b);
				/* 入っているカードを入れ替えたときだけ、戻せる知らせを出す */
				const swap = (had, run) => (had ? T.bulk(run) : run());
				if (p.t === 'fcard') { if (warn(swap((core.outside.getOptions().cards || [])[p.i], () => S.setFactorCard(p.i, id, { undo: true })))) { const F = (core.outside.getOptions().cards || []).filter(Boolean), i = F.indexOf(id); U.q = ''; U.panel = F.length < 6 ? { t: 'fcard', i: F.length } : { t: 'fcard', i: i < 0 ? p.i : i }; } soon(); return; }
				const L = T.S.cards.slice(), had = L[p.i];
				L[p.i] = id;
				const next = core.sortCardIdsByType(L.filter(Boolean));
				while (next.length < 6) next.push(null);
				if (warn(swap(had, () => R.changeCards(next, { undo: true })))) { const nx = next.indexOf(null); U.q = ''; U.panel = nx >= 0 ? { t: 'card', i: nx, list: 1 } : { t: 'card', i: next.indexOf(id) }; }
				soon();
			},
			unset() { const p = U.panel; U.panel = null; A.drop(p.t, p.i); },
			/** 育成ウマ娘・サポカを1つ外す。t … 'uma'・'card'（本育成）・'fcard'（因子周回） */
			drop(t, i) {
				T.bulk(() => { if (t === 'uma') R.setUma('', { undo: true }); else if (t === 'fcard') S.clearFactorCard(i, { undo: true }); else { const L = T.S.cards.filter((x, k) => k !== i); L.push(null); warn(R.changeCards(L, { undo: true })); } });
				soon();
			},
			/* カードの「×」。本育成のサポカは外すと後ろが詰まるので、同じ種類の欄は閉じる */
			xc(b) { const t = b.dataset.k; if (U.panel && U.panel.t === t) U.panel = null; A.drop(t, +val(b)); },
			/* イベント。選んである選択肢をもう一度押すと、未選択に戻る（自動で選ばれたものは、押すと自分で選んだものになる） */
			evc(b) { const e = T.D.res.events.find((x) => x.eventKey === b.dataset.k), i = +val(b); R.setEventChoice(b.dataset.k, e && e.chosen === i && !e.auto ? null : i, { undo: true }); },
			/* 「未選択」の一覧。印から開いたときは、そのカード（data-m）・そのイベント（data-k）が一番上に来る所まで送る */
			pick(b, e) { hide(); const d = b.dataset; T.open({ t: 'pick', to: d.k || d.m ? { k: d.k, m: d.m, focus: e.detail === 0 } : null }); }, pkopen(b) { U.panel.open.add(b.dataset.k); T.Panel.draw(); },
			pkset(b) {
				const p = U.panel, k = b.dataset.k, x = p.all.find((q) => q.key === k), was = b.getAttribute('aria-checked') === 'true';
				p.open.delete(k);
				if (x.ac) { if (val(b) === '' && !was) p.done.add(k); else p.done.delete(k); R.setAcquirePick(k, val(b) === '' || was ? null : +val(b)); } else R.setEventChoice(k, was ? null : +val(b), { undo: true });
				soon();
			},
			evb(b) { const o = {}, on = b.getAttribute('aria-checked') === 'true'; T.D.evoPlan.b.entries.forEach((e) => { o[e.baseId] = e.baseId === b.dataset.k ? (on ? 'none' : val(b)) : e.choice === 'invalid' ? 'none' : e.choice; }); if (R.evoSetChoices(o, { undo: true }) === false) warn((R.evoView().b.entries.find((e) => String(e.baseId) === b.dataset.k) || {}).reason); },
			/* 条件で検索 */
			cax(b) { U.cax = U.cax === val(b) ? null : val(b); T.Panel.draw(); }, cfo(b) { T.condSet((s) => s.set(U.cax, val(b), b.getAttribute('aria-pressed') !== 'true')); },
			clow() { T.condSet((s, k) => s.setLow(!k.v.low.on)); }, cpos() { T.condSet((s, k) => s.setPosition(!k.v.position.on)); }, cfx() { T.condSet((s) => s.clear()); },
			addall() { T.bulk(() => S.addFound('filter', T.addable())); T.added(); soon(); },
			 evr(b) { R.setResultPick(b.dataset.k, +val(b), { undo: true }); }, eva(b) { R.setAcquirePick(b.dataset.k, val(b) === '' ? null : +val(b), { undo: true }); }, evs(b) { R.evoSetChoices({ [b.dataset.k]: val(b) }, { undo: true }); },
			umalv() { if (!T.S.umaChoices.includes(5)) { T.toast('このウマ娘は、覚醒Lv5までです'); return; } R.setPtSetting('umaHintLevel', T.S.umaLv === 5 ? 3 : 5, { undo: true }); }, status(b) { R.setPtSetting('status', val(b), { undo: true }); },
			/* スキル */
			sk(b) { T.Panel.skill(val(b), b.dataset.src, near(b, 360)); }, off(b) { hide(); R.setSkillTaken(val(b), (T.roster.offSkillIds || []).includes(val(b)) || T.D.rows.some((r) => r.id === val(b) && r.off), { undo: true }); }, offall() { T.bulk(() => R.clearOffSkills({ undo: true })); },
			plan(b) { hide(); if (T.S.plan.includes(val(b))) S.removeSkillFromEditing(val(b)); else S.addSkill(val(b)); }, nofit() { T.toast('レース条件に合わないスキルです'); },
			circr(b) { hide(); R.setCircleKept(val(b), !(T.roster.keepCircleIds || []).includes(val(b)), { undo: true }); }, circf(b) { hide(); S.setFactorCircleKept(val(b), !T.S.keep.includes(val(b)), { undo: true }); },
			cir(b) { const id = val(b), keep = T.cirUp(id); if (T.cir.get(id) === 'r') R.setCircleKept(id, keep, { undo: true }); else S.setFactorCircleKept(id, keep, { undo: true }); },
			async sty() {
				if (same('sty')) { U.panel = null; soon(); return; }
				const p = { t: 'sty', pick: new Set() };
				T.open(p);
				await styLoad(p);
			},
			spick(b) { const s = U.panel.pick; if (!s.delete(val(b))) s.add(val(b)); T.Panel.draw(); }, sadd() { const p = U.panel; U.panel = null; T.bulk(() => S.commitAddPlan('脚質オススメ', Object.assign({ add: [...p.pick] }, p.plan.skip))); T.added(); soon(); },
			paste() { T.open({ t: 'paste' }); },
			pastechk() { const p = U.panel; p.text = T.$('#us-ptx').value; const r = core.matchPastedSkillText(p.text, { searchableOnly: true }); p.find = null; p.rows = Array.isArray(r) ? r : r.rows; p.pick = new Set(p.rows.filter((x) => x.kind === 'exact' && x.matchedId && !T.S.plan.includes(x.matchedId)).map((x) => x.matchedId)); T.Panel.draw(); },
			ppick(b) { const s = U.panel.pick; if (!s.delete(val(b))) s.add(val(b)); T.Panel.draw(); }, pasteok() { const p = U.panel; U.panel = null; T.bulk(() => S.commitAddPlan('貼り付け', { add: [...p.pick] })); T.added(); soon(); },
			/* 親 */
			par(b) { if (U.panel && U.panel.t === 'par' && U.panel.v === val(b)) { U.panel = null; soon(); } else T.open({ t: 'par', v: val(b) }); },
			ab(b) {
				const k = b.dataset.k, v = val(b), o = k === 'A' ? 'B' : 'A', x = T.par(v), y = T.par(T.S[o]), n = { A: T.S.A, B: T.S.B, basis: T.S.basis };
				if (y && y.id !== v && x.chara && x.chara === y.chara) { T.toast('親Aと親Bに同じキャラは選べません'); return; }
				if (n[k] === v) n[k] = null; else { if (n[o] === v) n[o] = null; n[k] = v; }
				n.basis = n.A && n.B ? 'real' : n.A || n.B ? n.basis : 'plan';
				setPar(n);
			},
			pair(b) { const v = val(b).split('|'); T.bulk(() => setPar({ A: v[0], B: v[1], basis: 'real' })); }, clr() { if (same('pdet')) U.panel = null; T.bulk(() => setPar({ A: null, B: null, basis: 'plan' })); }, pdet() { T.open({ t: 'pdet' }); },
			heat() { T.Par.heat(); }, ovc() { T.$('#us-ov').innerHTML = ''; }, ovx(b, e) { if (e.target === b) T.$('#us-ov').innerHTML = ''; }, miss() { U.miss = !U.miss; T.Par.heat(); }, hs(b) { U.hs = val(b); T.Par.heat(); },
			hab(b) { const v = val(b); A.ab({ dataset: { k: T.S.A === v ? 'A' : T.S.B === v ? 'B' : !T.S.A ? 'A' : 'B', v: v } }); },
			/* Pt */
			unconf() { T.pop('イベントスキル未収録', '<ul class="us-unconf">' + T.D.res.unconfirmed.map((u) => `<li>${esc(u.label)} の${esc(u.what)}</li>`).join('') + '</ul>', 'r'); },
			total() {
				const D = T.D, p = D.rPt, s = D.sum, sub = p.subtotals, line = (t) => `<p class="lab" style="white-space:normal">${t}</p>`;
				if (!s) { T.pop('合計', '<p>Pt のデータを読み込めませんでした</p>'); return; }
				const both = s.overlapSureIds.map((id) => T.sn(id)), circ = D.rows.some((r) => r.circle) || D.fr.some((r) => r.shown !== r.raw), un = (p.unknownLevelSkillIds || []).length;
				T.pop('合計', `<dl><dt>本育成</dt><dd>${fmt(D.rTot)} Pt／${D.rKinds}種${sub && D.rTot ? `<br>（ヒント ${fmt(sub.hint)}・イベント ${fmt(sub.event)}・育成ウマ娘 ${fmt(sub.uma)}${p.prevTotal > 0 ? `・下位 ${fmt(p.prevTotal)}` : ''}）` : ''}</dd><dt>因子周回</dt><dd>${fmt(D.fTot)} Pt／${D.fKinds}種<br>（継承固有 ${fmt(D.uq)}・共通スキル ${fmt(D.fTot - D.uq)}）</dd><dt>合計</dt><dd>${fmt(D.total)} Pt${D.unpriced ? `＋未収録 ${D.unpriced}種` : ''}／${s.totalKinds}種${s.crossPaired > 0 ? `<br>（金+白で1種 −${s.crossPaired}）` : ''}${s.overlapKinds > 0 ? `<br>（本育成と因子周回の両方にある −${s.overlapKinds}：${both.join('、')}）` : ''}</dd></dl>` +
					line('理論値（各スキルを最大のヒントLvで得た場合のスキルPt）') + (circ ? line('◎に上げると、○を取得したうえで◎を買う前提でPtを数えます') : '') + (un ? line(`ヒントLvが不明なスキル${un}種は Lv0 として計算しています`) : ''));
			},
			use() { T.dial.open(); },
			uq(b) { const c = [2, 3, 4, 5, 6], max = T.M.rules().hintLevelMax; T.pop('継承固有', `<div class="uq-body"><div><div class="u-subtitle">種類</div>${seg('uqn', c.map((n) => [n, n]), T.S.uqN, '種類')}<div class="u-subtitle">ヒントLv</div>${seg('uql', Array.from({ length: max }, (x, i) => [i + 1, i + 1]), T.S.uqLv, 'ヒントLv')}</div><div class="uq-six"></div></div>`, 'f', near(b, 560), T.Uq.closed, T.Uq.wire); },
			/* 種類とヒントLvの両方を選べるように、小窓は開いたまま。押した印だけ移す */
			uqn(b) { pressOne(b); S.setInheritedUnique('count', +val(b), { undo: true }); soon(); }, uql(b) { pressOne(b); S.setInheritedUnique('hintLevel', +val(b), { undo: true }); soon(); },
			plv(b) { T.pop('共通スキルのヒントLv', seg('plvs', core.parentHintLevelChoices(T.M.rules()).slice().sort((a, b) => a - b).map((n) => [n, n]), T.S.parLv, 'ヒントLv'), 'f', near(b, 280)); }, plvs(b) { hide(); S.setParentHintLevel(+val(b), { undo: true }); soon(); },
			/* レースとセット */
			race(b) {
				const cur = T.S.race, item = (v, on, h) => `<button type="button" class="u-listitem ${on ? 'cur' : ''}" data-a="setr" data-v="${esc(v)}"><span class="tx">${h}</span></button>`;
				T.pop('レース', core.getUpcomingRaces().filter((r) => r.selectable !== false).map((r) => item(r.id, cur && cur.id === r.id, `<small>${esc(T.X.raceDateText(r) || '')} ${esc(r.name)}</small><b>${esc(T.X.raceShortText(r) || '')}</b><small>${esc(V().raceCond(T.X, r))}</small>`)).join('') + item('', !cur && !T.S.noPlan, '<b>レース指定なし</b>') + item('-', T.S.noPlan, `<b>${esc(core.outside.NO_PLAN_LABEL)}</b>`), undefined, near(b, 340));
			},
			setr(b) { const v = val(b); hide(); if (v === '-') core.outside.setNoPlan({ undo: true }); else core.outside.setRace(v ? core.getUpcomingRaces().find((r) => r.id === v) || null : null, { undo: true }); soon(); },
			/** オススメサポ（本育成と因子周回で1つ）。もう一度押すと閉じる。初めに出すのは、本育成の6枚がそろっていなければ本育成、そろっていれば因子周回 */
			recs() { if (same('rec') || same('out')) { U.panel = null; soon(); } else if (T.S.noPlan || T.S.cards.filter(Boolean).length === 6) A.out(); else A.rec(); },
			rsw(b) { if (!same(val(b))) { U.panel = null; A[val(b)](); } },
			rs5() { hide(); U.panel = null; T.bulk(() => warn(R.changeCards([null, null, null, null, null, null], { undo: true }))); soon(); },
			reset(b) {
				const off = T.D.rows.filter((r) => r.off).length, n = T.S.fcards.filter(Boolean).length, k = T.S.plan.length;
				const btn = (a, label, on) => `<button type="button" class="u-btn" data-a="${a}"${on ? '' : ' disabled'}>${label}</button>`;
				T.pop('リセット', `<div class="us-reset">${V().zoneChip('r')}<div class="two">${btn('rs5', `サポカをリセット（${T.S.cards.filter(Boolean).length}枚）`, T.S.cards.some(Boolean))}${btn('rs2', '本育成をリセット', true)}</div>${btn('rs1', `取得しないスキルを戻す（${off}種）`, off)}` +
					`${V().zoneChip('f')}<div class="two">${btn('rs4', `サポカをリセット（${n}枚）`, n)}${btn('rs3', `スキルをリセット（${k}種）`, k)}</div><hr>${btn('rsall', 'すべてリセット', true)}</div>`, undefined, near(b, 420));
			},
			rs1() { hide(); T.bulk(() => R.clearOffSkills({ undo: true })); }, rs2() { hide(); U.panel = null; T.bulk(() => R.resetContent()); soon(); }, rs3() { hide(); T.bulk(() => S.clearEditingSkills()); },
			rs4() { hide(); U.panel = null; T.bulk(() => S.resetFactorCards(), (n) => `因子周回のサポカ${n}枚をリセットしました`); soon(); },
			rsall() { hide(); U.panel = null; T.bulk(() => core.groupUndo('すべてリセットしました', 'すべてのリセットを取り消しました', () => { R.resetContent(); S.resetFactorCards(); S.clearEditingSkills(); })); soon(); },
			sets(b) {
				const cur = T.bridge.sets.getCurrent(), L = core.getTemplates();
				T.pop('編成セット', L.map((t) => `<button type="button" class="u-listitem ${t.templateId === cur.templateId ? 'cur' : ''}" data-a="loads" data-v="${esc(t.templateId)}"><span class="tx"><b>${esc(t.name)}</b></span></button>`).join('') + `<button type="button" class="u-listitem ${cur.templateId ? '' : 'cur'}" data-a="loads" data-v=""><span class="tx"><b>＋新規</b></span></button><div class="row" style="margin-top:var(--panel-space-l)">${cur.templateId ? `<button type="button" class="u-btn s" data-a="dup"${L.length >= 10 ? ' disabled' : ''}>複製</button><button type="button" class="u-btn s" data-a="del">削除</button>` : '<button type="button" class="u-btn s" data-a="rename">名前を付けて保存</button><button type="button" class="u-btn s" data-a="blank">リセット</button>'}</div>`, undefined, near(b, 320));
			},
			loads(b) { hide(); U.panel = null; S.selectSet(val(b)); stale = true; soon(); }, dup() { hide(); carryPar(() => S.duplicateTemplate()); stale = true; soon(); }, del() { hide(); U.panel = null; T.bulk(() => S.deleteTemplate()); stale = true; soon(); },
			blank(b) { T.pop('リセット', '<p>「＋新規」をリセットします。元に戻せません。</p><button type="button" class="u-btn p" data-a="blankok">リセット</button>', undefined, near(b, 300)); }, blankok() { hide(); U.panel = null; S.resetDraft(); UmaPc.prefs.set('umastar.par.new', null); core.dropUndoScope('list'); stale = true; soon(); },
			/* セット名は、上の帯の名前の場所でそのまま入力する。ev は開いたときの押下（その押下では閉じない） */
			rename(b, e) { hide(); U.naming = { v: T.set.name || '', ev: e }; T.View.top(); const i = T.top.querySelector('#us-nmi'); i.focus(); i.select(); },
			nmok() { const v = (U.naming ? U.naming.v : '').trim(); U.naming = null; if (v) carryPar(() => S.commitNameEdit(v, { undo: true })); stale = true; T.View.top(); soon(); }
		};
	}
	/** 「元に戻す」つきの知らせ。足した先の札（T.added）が付いていれば残す */
	function offer(text) {
		const t = T.root.querySelector('#toast'), chip = !t.hidden && t.querySelector('.zchip');
		UmaPc.shell.toast(text, { action: '元に戻す', onAction: () => { T.popHide(); T.core.performUndo(); soon(); } });
		if (chip) t.insertAdjacentElement('afterbegin', chip);
	}
	const V = () => UmaPc.umastar;
	/** 小窓を、押した部品のそばに出す指定（js/pc/README.md） */
	const near = (b, width) => ({ anchor: b, width: width });
	const pressOne = (b) => [...b.parentNode.children].forEach((x) => x.setAttribute('aria-pressed', String(x === b)));

	/* ---- 配線 ---- */
	const press = (box) => (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && box.contains(b) && A[b.dataset.a]) A[b.dataset.a](b, e, box); };
	function wire(box) {
		box.addEventListener('click', press(box));
		box.addEventListener('input', (e) => { const k = e.target.dataset.c; if (k === 'setname') { T.U.naming.v = e.target.value; return; } if (k === 'q') { T.U.q = e.target.value; T.U.lim = 40; T.Panel.list(); } else if (k === 'dist') T.condDist(e.target.value); else if (Out.input[k]) Out.input[k](e.target, box); else if (T.Shots.input[k]) T.Shots.input[k](e.target, box); });
		box.addEventListener('change', (e) => { const k = e.target.dataset.c, v = e.target.value; if (k === 'distance' || k === 'surface') T.bridge.roster.ops.setFilter(k, v, { undo: true }); else if (k === 'sort') { T.U[k] = v; UmaPc.prefs.set('umastar.' + k, v); T.Par.shelf(); } });
		box.addEventListener('keydown', (e) => { const k = e.target.dataset.enter; if (k && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); A[k](e.target, e, box); } });
	}
	/* ---- 因子周回の欄にカーソルを合わせると、因子周回のスキルを右に集める ---- */
	function gatherWire(root) {
		const OPEN = 1000, STAY = 900;
		let tOpen = 0, tClose = 0, near = 0, on = false, key = false, pressed = false;
		const card = (e) => { const b = e && e.closest('.lr2 .fc2:not(.e)'); return b ? +b.dataset.v : null; };
		/** そのカードから得る行だけを目立たせる。1つも無いカードでは何も変えない */
		const focus = (i) => {
			const id = i === null || i === undefined ? null : T.S.fcards[i], s = id ? T.cardSkills(id) : null, n = s && T.D.fr.some((r) => s.has(r.raw)) ? s : null;
			if (n !== (T.fset || null)) { T.fset = n; T.View.light(); }
		};
		const stay = () => { clearTimeout(tClose); tClose = 0; if (T.leaving) { T.leaving = null; T.View.ring(); } };
		/** 集まるまで待っているあいだの予告の枠。集まる前に離れるか、行の中を押すと、線が消えてやめる */
		const wait = () => { T.charge = { at: performance.now(), ms: OPEN }; tOpen = setTimeout(() => { tOpen = 0; const n = T.root.querySelector('.lr2 .fc2:hover'); set(true, card(n)); }, OPEN); T.View.ring(); };
		const drop = () => { clearTimeout(tOpen); tOpen = 0; if (T.charge && !T.charge.gone) { T.charge.gone = performance.now(); T.View.ring(); } };
		const set = (v, i) => { clearTimeout(tOpen); tOpen = 0; T.charge = null; stay(); on = T.gOn = v; T.View.gather((v || T.pin()) && T.View.canGather()); focus(v ? i : null); };
		/** 離れた：枠が薄くなり、消えたら戻す。欄が開いていて集めたままにするときは、枠もそのまま */
		const late = () => {
			if (tClose) return;
			tClose = setTimeout(() => { tClose = 0; T.leaving = null; if (!key) set(false); }, STAY);
			if (V().gather && !T.pin()) { T.leaving = { at: performance.now(), ms: STAY }; T.View.ring(); }
		};
		const zone = (n, e) => (!n || !n.closest ? '' : n.closest('.lr2') ? 'lane' : n.closest('#us-board .gath') || (e && n.closest('#us-lu,.u-mid') && !n.closest('#us-pan') && T.View.inRing(UmaPc.px(e.clientX), UmaPc.px(e.clientY))) ? 'block' : '');
		root.addEventListener('pointermove', (e) => {
			if (e.pointerType === 'touch' || !T.S) return;
			const z = zone(e.target, e);
			if (z !== 'lane') pressed = false;
			// 集める形が無い並びでは、カードの行を目立たせるだけ。並びは動かさない
			if (!T.View.canGather()) { drop(); stay(); on = T.gOn = false; focus(z === 'lane' ? card(e.target) : null); return; }
			if (z) {
				stay(); near = 1e9;
				if (on || V().gather) { clearTimeout(tOpen); tOpen = 0; T.charge = null; on = T.gOn = true; focus(z === 'lane' ? card(e.target) : null); }
				else if (z === 'lane' && !tOpen && !pressed) wait();
				return;
			}
			drop();
			if (!on || key) return;
			focus(null);
			// まとめた並びへ近づいているあいだは、戻さない
			const g = T.$('#us-board .gath'), r = g && UmaPc.rect(g), d = r ? Math.hypot(Math.max(r.left - UmaPc.px(e.clientX), 0, UmaPc.px(e.clientX) - r.right), Math.max(r.top - UmaPc.px(e.clientY), 0, UmaPc.px(e.clientY) - r.bottom)) : 0;
			if (d < near - 1) { near = d; stay(); }
			late();
		});
		root.addEventListener('pointerleave', () => { pressed = false; drop(); focus(null); if (on && !key) late(); });
		root.addEventListener('focusin', (e) => {
			if (!T.S) return;
			const z = zone(e.target);
			if (z && e.target.matches(':focus-visible') && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { key = true; set(true, card(e.target)); }
			else if (key) { key = false; focus(null); late(); }
		});
		root.addEventListener('pointerdown', (e) => { key = false; if (T.S && zone(e.target) === 'lane' && !V().gather) { pressed = true; drop(); } }, true);
		T.body.addEventListener('scroll', (e) => { if (e.target.id === 'us-board' && V().gather) T.View.ring(); }, true);
	}
	function hover(body) {
		let on = null;
		body.addEventListener('mouseover', (e) => {
			const m = e.target.closest('#us-lu [data-mem],.u-parent,.pp');
			if (m === on) return;
			on = m;
			const rows = T.$$('#us-board .u-row'), cols = T.$('#us-board .cols');
			rows.forEach((r) => r.classList.remove('gain', 'lose'));
			T.View.light();
			if (!m || !cols) return;
			if (m.dataset.mem !== undefined) { cols.classList.add('dim'); rows.forEach((r) => r.classList.toggle('hit', (r.dataset.m || '').split(' ').includes(m.dataset.mem))); } else T.Par.hover(m);
		});
	}

	UmaPc.screen('umastar', {
		async mount(ctx) {
			await UmaPc.need(['js/pc/umastar/model.js', 'js/pc/umastar/course.js', 'js/pc/umastar/ruler.js', 'js/pc/umastar/view.js', 'js/pc/umastar/parents.js', 'js/pc/umastar/panel.js', 'js/pc/umastar/rank.js', 'js/pc/umastar/shots.js', 'js/pc/umastar/tip.js', 'js/pc/umastar/dial.js', 'js/pc/umastar/outside.js', 'js/pc/umastar/inherit.js', 'js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js', 'js/pc/import/media.js', 'js/pc/import/howto.js', 'js/pc/exam/solo.js', 'js/pc/umastar/names.js', 'js/pc/umastar/capture.js']);
			const core = ctx.bridge.core, X = core.screen, sh = ctx.shell, W = V();
			Object.assign(T, { toPick: true, core: core, X: X, bridge: ctx.bridge, top: ctx.top, body: ctx.body, root: sh.root, $: (q) => ctx.body.querySelector(q), $$: (q) => [...ctx.body.querySelectorAll(q)] });
			ctx.top.classList.add('us');
			ctx.body.classList.add('us');
			ctx.body.dataset.uma = W.LOOK.uma;
			ctx.body.innerHTML = '<div class="u-ptbar" id="us-pt"></div><div class="u-lineup" id="us-lu"></div><div class="u-mid"><div class="u-board" id="us-board"></div><div class="us-pan" id="us-pan"></div></div><div class="u-shelf" id="us-sh"></div><svg data-chart id="us-ring" aria-hidden="true"></svg><div id="us-imp"></div><div id="us-ov"></div>';
			await Promise.allSettled([core.loadTrainingSources(), core.loadScenarioEvents(), core.loadUpcomingRaces(), core.loadSkillEffectLevels(), X.loadSkillPtData(), X.loadSkillDescriptions(), X.loadSkillEvolutions(), X.loadRecommendedSkills(), X.loadNonSupportSkills(), X.loadExtraCatalog(), W.course.load()]);
			const src = core.getTrainingSources(), solo = new Map();
			T.M = W.makeModel(core);
			T.pool = T.M.poolIds();
			const listOf = (d) => ((d && d.entries) || []).slice();   // 1つだけ読めないときも、残りは使える
			T.umas = listOf(src.trainingUmamusume).sort((a, b) => (b.releaseOrder || 0) - (a.releaseOrder || 0));
			T.cards = listOf(src.supportCard).reverse();
			T.uma = (id) => (id ? X.findUma(id) : null); T.card = (id) => (id ? X.findCard(id) : null); T.par = (id) => T.P.find((p) => p.id === id) || null; T.nameOf = (id) => core.getSkillName(id) || id;
			T.cardSkills = (id) => { if (!solo.has(id)) { const s = new Set(), su = X.skillPtData.stepUp, add = (x) => { if (s.has(x)) return; s.add(x); if (su) su.prevOf(x).forEach(add); }; const res = X.rosterSkillResultOf({ cardIds: [id] }), mine = new Set((res.members || []).filter((m) => m.kind === 'card').map((m) => m.key)); res.sources.filter((x) => mine.has(x.memberKey)).forEach((x) => add(x.skillId)); solo.set(id, s); } return solo.get(id); };   // シナリオのスキル（どのカードでも出る）は数えない
			/** 因子周回のサポカ1枚: 数える行（枠の数・中身の見出しと同じ）と、数えないスキル（理由ごと） */
			T.facOf = (id) => {
				const set = T.cardSkills(id), rows = T.D.fr.filter((r) => set.has(r.raw)), got = new Set(rows.map((r) => r.raw));
				const why = (r) => (r.own ? '本育成で取る' : r.unfit ? '条件に合わない' : '');
				return { cnt: rows.filter((r) => !why(r)), un: rows.filter(why).map((r) => ({ id: r.raw, why: why(r) })).concat([...set].filter((x) => !got.has(x)).map((x) => ({ id: x, why: '計画にない' }))) };
			};
			T.toast = (s, kind) => sh.toast(s, kind ? { kind: kind } : undefined);
			// z … 本育成（r）・因子周回（f）のどちらの小窓か。両方にかかるものは渡さない
			T.pop = (title, html, z, at, onClose, ready) => sh.openPop(title, (box) => { box.classList.add('us'); if (z) box.previousElementSibling.insertAdjacentHTML('afterbegin', W.zoneChip(z)); box.innerHTML = html; wire(box); if (ready) ready(box); const i = box.querySelector('input'); if (i) setTimeout(() => i.focus(), 0); }, onClose, at);
			T.popHide = () => sh.closePop();
			/** 因子周回に足した知らせに、どちらに足したかの札を付ける */
			T.added = () => { const t = sh.root.querySelector('#toast'); if (!t.hidden && !t.querySelector('.zchip')) t.insertAdjacentHTML('afterbegin', W.zoneChip('f')); };
			T.U.side = UmaPc.prefs.get('umastar.side', 'right') === 'left' ? 'left' : 'right';
			T.U.friend = UmaPc.prefs.get('umastar.friend', UmaPc.prefs.get('umastar.own', 'all') !== 'self'); T.U.sort = UmaPc.prefs.get('umastar.sort', 'cov');
			T.View = W.makeView(T); T.Panel = W.makePanel(T); T.Par = W.makeParents(T); Out = W.makeOutside(T, { rank: W.showRank }); Rank = W.makeRank(T, Out.cardPop); T.Rec = W.makeRec(T); T.Shots = W.makeShots(T, sh); T.Cap = W.makeCapture(T, sh); T.Uq = W.makeInherit(T, sh, () => { stale = true; soon(); });
			A = Object.assign(actions(ctx), Out.A, Rank.A, T.Rec.A, T.Shots.A);
			wire(ctx.top); wire(ctx.body);
			// セット名の入力中にほかの所を押したら、決めずに戻す（押した先の働きが済んでから）
			sh.root.querySelector('.pc').addEventListener('click', (e) => { const n = T.U.naming; if (n && n.ev !== e && !e.composedPath().some((x) => x.id === 'us-nmi' || (x.dataset && x.dataset.a === 'nmok'))) { T.U.naming = null; T.View.top(); } }); hover(ctx.body); gatherWire(sh.root.querySelector('.pc')); W.makeTip(T, sh.root.querySelector('.pc'));
			W.ruler.init(sh.root.querySelector('.pc'), ctx.body);
			T.dial = W.makeDial(T, sh.root.querySelector('.pc'), (v) => { ctx.bridge.sets.ops.setUsablePt(v); stale = true; soon(); });
			sh.onKey((e) => {
				if (sh.current() !== 'umastar') return false;
				if (e.key === 'Escape') { if (W.ruler.close()) return true; if (T.U.naming) { T.U.naming = null; T.View.top(); return true; } if (T.$('#us-ov').firstChild) { A.ovc(); return true; } if (T.Cap.isOpen()) { T.Cap.close(); return true; } if (T.U.panel) { A.close(); return true; } return false; }
				if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA|SELECT)$/.test((sh.root.activeElement || {}).tagName || '')) { if (core.undoCount()) A.undo(); return true; }
				return false;
			});
			core.onUndoChanged(() => { if (mounted && T.S) T.View.top(); });
			/** まとめて変わる操作（リセット・外す・入れ替える・組を入れる など）。積んだら、戻せる知らせを出す。同じ所を押せば戻る操作には使わない */
			T.bulk = (run, text) => {
				const seq = () => (core.undoTop() || { seq: 0 }).seq, before = seq(), done = run();
				if (seq() > before) offer((text && text(done)) || core.undoTop().text);
				return done;
			};
			mounted = ctx;
			await new Promise(calm);
			let w = 0;
			new ResizeObserver(() => { const k = ctx.body.clientWidth * 10000 + ctx.body.clientHeight; if (k !== w) { w = k; soon(); } }).observe(ctx.body);
			paint();
			const loadP = () => W.loadParents().then((L) => { T.P = L; T.pState = 'ok'; }, (e) => { console.warn('[UmaPc] 親の読み込み', e); T.pState = 'ng'; }).then(() => { stale = true; soon(); });
			T.Par.watch(loadP);
			T.reloadParents = loadP;
			loadP();
			T.Uq.load().catch((e) => console.warn('[UmaPc] 本育成設計の読み込み', e));
		},
		refresh(reason) {
			stale = true;
			if (T.Cap) T.Cap.update();
			if (reason === 'resume') paint();   // 演出が今の中身へ移るように、動き出す前に1回描く
			if (reason !== 'changed' && T.reloadParents) calm(T.reloadParents);
			if (reason !== 'resume') soon();
		}
	});
})();
