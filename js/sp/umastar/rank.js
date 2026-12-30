/* js/sp/umastar/rank.js — スマホ版のサポカの順位表（本育成の「オススメの組」と、オススメサポの上の表）。
 * 画面では計算しない。roster.ops.rankSets / sets.ops.rankOutside を呼ぶだけ（js/pc/README.md の「順位表」）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, fmt = V.fmt;
	const RANKS = 5;
	const SORTS = [['kinds', '種類数順'], ['pt', 'Pt順']];
	const sortHtml = (action, cur) => `<span class="u-seg rk-sort" role="group" aria-label="並び順">${SORTS.map(([k, n]) => `<button type="button" data-a="${action}" data-v="${k}" aria-pressed="${cur === k}">${n}</button>`).join('')}</span>`;

	/** 表。サポカが行、順位が列。全部の組に入るサポカは表の上にまとめる */
	function tableHtml(T, st, pick, info, sort) {
		const ranks = st.ranks, sets = ranks.map((r) => r.cardIds), count = new Map();
		sets.forEach((s) => s.forEach((id) => count.set(id, (count.get(id) || 0) + 1)));
		const common = sets.length > 1 ? [...count.keys()].filter((id) => count.get(id) === sets.length) : [];
		const rows = [...count.keys()].filter((id) => !common.includes(id)), charas = [...count.keys()].map((id) => (T.card(id) || {}).charaName);
		const wait = st.done ? 0 : RANKS - ranks.length, on = (i) => (i === st.sel ? ' class="on"' : '');
		const cells = (fn) => sets.map((s, i) => `<td${on(i)}>${fn(s, i)}</td>`).join('') + (wait ? `<td class="rk-wait" colspan="${wait}"></td>` : '');
		const name = (id) => {
			const c = T.card(id) || {}, twice = charas.indexOf(c.charaName) !== charas.lastIndexOf(c.charaName);
			return `<button type="button" class="rk-name" data-a="${info}" data-v="${id}" aria-label="[${esc(c.title)}]${esc(c.charaName)}の情報">${V.typeImg(c.typeOrder)}${c.rarity === 'SR' ? '<i class="rk-sr">SR</i>' : ''}<span>${esc(c.charaName || id)}${twice ? `<small>${esc(c.title)}</small>` : ''}</span></button>`;
		};
		return (common.length ? `<div class="rk-common"><span class="lab">どの組にも</span>${common.map(name).join('')}</div>` : '') +
			`<table class="rk-t"><colgroup><col class="c0">${'<col>'.repeat(sets.length + wait)}</colgroup><thead><tr><th>${sortHtml(sort, st.sort)}</th>` +
			sets.map((s, i) => `<th${on(i)}><button type="button" data-a="${pick}" data-v="${i}" aria-pressed="${i === st.sel}">${i + 1}位</button></th>`).join('') +
			(wait ? `<th class="rk-wait" colspan="${wait}">計算中…</th>` : '') + '</tr></thead><tbody>' +
			`<tr class="rk-v"><th>種類</th>${cells((s, i) => ranks[i].values.kinds)}</tr>` +
			`<tr class="rk-v pt"><th>Pt</th>${cells((s, i) => (ranks[i].values.pt === null ? '—' : fmt(ranks[i].values.pt)))}</tr>` +
			`<tr class="rk-tr"><th>トレーニング性能</th><td colspan="${sets.length + wait}">Coming Soon</td></tr>` +
			rows.map((id) => `<tr class="rk-c"><th>${name(id)}</th>${cells((s) => (s.includes(id) ? `<i class="rk-m t${(T.card(id) || {}).typeOrder || 0}" role="img" aria-label="入る"></i>` : ''))}</tr>`).join('') +
			'</tbody></table>';
	}

	/**
	 * 本育成の「オススメの組」。open(box) で小窓の中に描き、閉じたら close()。
	 * env は { apply(entry), toast(文) }
	 */
	V.makeRosterRank = function (T, env) {
		const st = { sort: 'kinds', ranks: [], sel: 0, done: true, card: null };
		let box = null, run = null;
		const cancel = () => { if (run) run.cancel(); run = null; };
		function cardHtml(id) {
			const c = T.card(id), e = st.ranks[st.sel], x = e && e.result.cards.find((v) => v.cardId === id), tg = new Set(x ? x.skillIds.concat(x.goldIds) : []), ch = {};
			if (x) x.picks.forEach((k) => { ch[(k.scope === 'chara' ? 'chara:' + (k.chara || c.charaName) : 'card:' + id) + '#' + k.eventIndex] = k.choiceIndex; });
			const res = T.X.rosterSkillResultOf(Object.assign(JSON.parse(JSON.stringify(T.bridge.roster.getRoster())), { cardIds: [id], umaId: null, eventChoices: ch }));
			const mem = (res.members.find((m) => m.kind === 'card' && m.label) || {}).key, ids = [...new Set(res.sources.filter((s) => s.memberKey === mem).map((s) => s.skillId).concat([...tg]))];
			const evs = res.events.filter((v) => v.memberKey === mem).map((v) => `<div class="u-choice"><h4><span>${T.Panel.evName(v)}</span></h4>${v.choices.map((o) => T.Panel.radio('', '', o.index, v.chosen === o.index, T.Panel.skills(o.skills), true)).join('')}</div>`).join('');
			return `<button type="button" class="u-btn s" data-a="rk-back">‹ 順位表</button><p class="rk-title"><small>[${esc(c.title)}]</small><b>${esc(c.charaName)}</b></p>${evs ? '<div class="u-subtitle">イベント</div>' + evs : ''}<div class="u-subtitle">取得できるスキル</div>${ids.map((i) => { const t = T.M.tagOf(i); return `<div class="u-listitem">${V.eg(t.ef)}<span class="tx"><b>${esc(t.n)}</b></span><span class="lab">${tg.has(i) ? '対象' : ''}</span></div>`; }).join('')}`;
		}
		function draw() {
			if (!box || !box.isConnected) { cancel(); return; }
			if (st.card) { box.innerHTML = `<div class="rk">${cardHtml(st.card)}</div>`; return; }
			const e = st.ranks[st.sel];
			box.innerHTML = `<div class="rk">${st.ranks.length ? tableHtml(T, st, 'rk-sel', 'rk-card', 'rk-sort') : `<p class="lab onote">${st.done ? '提案できるサポカがありません' : '計算中…'}</p>`}` +
				(e ? `<div class="rk-foot u-paper"><span><b>${st.sel + 1}位の組 ${e.values.kinds}種${e.values.gold > 0 ? `（金スキル ${e.values.gold}種）` : ''}</b>${e.values.pt === null ? '' : `<small>${fmt(e.values.pt)} Pt</small>`}</span><button type="button" class="u-btn p" data-a="rk-apply">この組を入れる</button></div>` : '') + '</div>';
		}
		function start() {
			cancel();
			Object.assign(st, { ranks: [], sel: 0, done: false, card: null });
			draw();
			run = T.bridge.roster.ops.rankSets({ sort: st.sort, onUpdate: (x) => { st.ranks = x.ranks; st.done = x.done; if (!st.card) draw(); else if (!box || !box.isConnected) cancel(); } });
			run.finished.catch((e) => { console.error('[UmaPc] 順位の計算', e); st.done = true; draw(); });
		}
		return {
			open(el) { box = el; start(); },
			close() { cancel(); box = null; },
			A: {
				'rk-sort'(b) { if (st.sort !== b.dataset.v) { st.sort = b.dataset.v; start(); } },
				'rk-sel'(b) { st.sel = +b.dataset.v; draw(); },
				'rk-card'(b) { st.card = b.dataset.v; draw(); },
				'rk-back'() { st.card = null; draw(); },
				'rk-apply'() { const e = st.ranks[st.sel]; if (e) env.apply(e); }
			}
		};
	};

	/**
	 * オススメサポ（js/pc/umastar/outside.js）の上に順位表を足す。欄の中身と操作はそのまま使い、
	 * 欄が「計算し直す」所で、順位表の計算を始めて1位（または選んだ順位）の結果を返す。
	 * 返り値の core を outside.js に渡し、insert() で欄に表を入れる
	 */
	V.makeFactorRank = function (T, env) {
		const st = { sort: 'kinds', ranks: [], sel: 0, done: true };
		let run = null, first = null, none = [], picked = null;
		const cancel = () => { if (run) run.cancel(); run = null; };
		const open = () => !!T.U.panel && T.U.panel.t === 'out';
		const html = () => (st.ranks.length || !st.done ? `<div class="rk">${st.ranks.length ? tableHtml(T, st, 'rk-fsel', 'o-card', 'rk-fsort') : '<p class="lab onote">計算中…</p>'}</div>` : '');
		function insert(panel) {
			const bar = panel.querySelector('.obar');
			if (!bar) return;
			const old = panel.querySelector('.rk');
			if (old) old.remove();
			bar.insertAdjacentHTML('afterend', html());
		}
		function start() {
			cancel();
			Object.assign(st, { ranks: [], sel: 0, done: false });
			none = [];
			first = new Promise((resolve) => {
				const tell = (x) => {
					st.ranks = x.ranks; st.done = x.done; none = x.none;
					if (x.result || x.done) resolve(x.result || { ok: false });
					if (x.ranks.length !== 1 || x.done) env.redraw();
				};
				run = T.bridge.sets.ops.rankOutside({ sort: st.sort, onUpdate: tell });
				run.finished.catch((e) => { console.error('[UmaPc] 順位の計算', e); st.done = true; resolve({ ok: false }); });
			});
			return first;
		}
		async function solve(args) {
			if (picked !== null) { const e = st.ranks[picked]; picked = null; if (e) return e.result; }
			// 組が無いピンを除いた呼び直しは、同じ結果を返す
			const again = none.length && !(args.pinSkillIds || []).some((id) => none.includes(id));
			const r = await (again ? first : start());
			if (!none.length || !r || !r.ok) return r;
			const pins = Object.assign({}, r.pins, { rejected: ((r.pins && r.pins.rejected) || []).concat(none.map((id) => ({ skillId: id, reason: 'none' }))) });
			return Object.assign({}, r, { pins: pins, pinInfeasible: (args.pinSkillIds || []).some((id) => none.includes(id)) });
		}
		const O = T.core.outside;
		// 引数に onPrepared があるのは欄の計算し直しだけ。ピンの確かめ（無いほう）は、そのまま今の計算へ
		const outside = Object.assign({}, O, { solve: (args) => (args.onPrepared ? solve(args) : O.solve(args)) });
		return {
			core: Object.assign({}, T.core, { outside: outside }),
			insert: insert,
			close: cancel,
			isOpen: open,
			actions: (Out) => ({
				'rk-fsort'(b) { if (st.sort !== b.dataset.v) { st.sort = b.dataset.v; picked = null; Out.run(); } },
				'rk-fsel'(b) {
					const i = +b.dataset.v;
					if (i === st.sel || !st.ranks[i]) return;
					T.bridge.sets.ops.selectOutsideRank(st.ranks[i], none);
					st.sel = picked = i;
					Out.run();
				}
			})
		};
	};
})();
