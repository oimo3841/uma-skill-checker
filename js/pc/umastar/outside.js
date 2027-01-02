/* js/pc/umastar/outside.js — オススメサポの欄。計算と保存は今の部品（core.outside）で、操作の決まりも今の小窓と同じ */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, fmt = V.fmt, I = (n) => UmaPc.icon(n);
	const CHIPS = [['extra', 'lowEffect', '低効果'], ['effect', 'debuff', 'デバフ'], ['effect', 'vision', '視野'], ['effect', 'stamina', '持久力回復']];
	const WHY = { none: '組み合わせなし', taken: '本育成で取得', off: '本育成で不要', distance: '条件不一致', style: '条件不一致', surface: '条件不一致', race: 'レース条件不一致' };
	const NG = '条件を満たすサポートカードの組がありません';

	/** opts.rank が真なら、上に順位表を出し、選んだ順位の組を下に出す（js/pc/umastar/rank.js が要る） */
	V.makeOutside = function (T, opts) {
		const ranked = !!(opts && opts.rank), rk = { sort: 'kinds', ranks: [], sel: 0, done: true };
		let job = null, key = '';
		const stop = () => { if (job) job.cancel(); job = null; key = ''; };
		const O = T.core.outside, A = {}, tag = (id) => T.M.tagOf(id), clone = (x) => JSON.parse(JSON.stringify(x));
		let ui = { tok: 0, busy: true, r: null, checked: new Set(), none: [], exOpen: false, applied: null, q: '', type: 0 };
		const isOpen = () => T.U.panel && T.U.panel.t === 'out', roster = () => T.bridge.roster.getRoster(), opt = () => O.getOptions(), front = () => T.S.style === 'nige';
		const sumMin = (o) => Object.values(o.typeMin).reduce((a, b) => a + b, 0), planIds = () => T.bridge.sets.getCurrent().set.skillIds || [];
		const charas = (c) => (c ? T.core.charactersOfCard(c) : []);
		function excluded() { const key = O.recommendExcluded.keyOf(roster()), dist = O.recommendExcluded.idsOf(key), old = O.getSkillExcluded(); return { key: key, ids: dist.concat(old.filter((id) => !dist.includes(id))) }; }

		/** 計算し直す。pressed はいま押したピン（入らなければ付けない）、prev は押す前のピン */
		async function run(pressed, prev) {
			if (ranked) { runRanked(pressed ? prev || [] : null); return; }
			const tok = ++ui.tok, live = () => tok === ui.tok && isOpen();
			ui.busy = true; ui.r = null; ui.applied = excluded(); O.setHeld(null); key = V.rankKey(T);
			draw();
			try { await T.core.loadSkillEffectLevels(); } catch (e) { /* 読めなくても計算は止めない */ }
			let pins = opt().skillPins, none = [], r, prob = null;
			try {
				for (;;) {
					if (!live()) return;
					prob = null;
					r = await O.solve({ addedSkillIds: planIds(), pinSkillIds: pins, onPrepared: (p) => { prob = p; } });
					if (!live()) return;
					if (!(r && r.ok && r.pinInfeasible)) break;
					if (pressed) { O.setOptions({ skillPins: prev || [] }); T.toast(NG, 'warn'); return run(); }
					const ng = (r.pins ? r.pins.rejected : []).filter((x) => x.reason === 'none').map((x) => x.skillId), rest = pins.filter((id) => !ng.includes(id));
					none = [...new Set([...none, ...ng])];
					if (!ng.length || rest.length === pins.length) break;
					pins = rest;
				}
			} catch (e) { console.error('[UmaPc] オススメサポの計算で例外', e); r = { ok: false }; }
			if (!live()) return;
			if (prob && r && r.ok) O.setHeld({ prob: prob.prob, K: prob.K, result: r });
			ui.busy = false; ui.r = r; ui.none = none;
			ui.checked = new Set(r && r.ok ? r.skills.filter((s) => !s.added && !none.includes(s.skillId)).map((s) => s.skillId) : []);
			draw();
		}
		/** 順位表のほうの計算。1位が届いたら下の欄を出し、残りの順位は届くたびに表へ足す */
		function runRanked(prevPins) {
			stop();
			key = V.rankKey(T);
			Object.assign(ui, { busy: true, r: null, none: [], applied: excluded() });
			Object.assign(rk, { ranks: [], sel: 0, done: false });
			draw();
			const mine = job = T.bridge.sets.ops.rankOutside({
				sort: rk.sort, prevPins: prevPins, onPinNg: () => T.toast(NG, 'warn'),
				onUpdate(x) {
					if (job !== mine || !isOpen()) return;
					rk.ranks = x.ranks; rk.done = x.done; ui.none = x.none;
					if (ui.busy) { ui.busy = false; ui.r = x.result || { ok: false }; ui.checked = new Set(x.ranks.length ? T.bridge.sets.ops.selectOutsideRank(x.ranks[0], x.none) : []); }
					draw();
				}
			});
			mine.finished.catch((e) => { if (job !== mine) return; console.error('[UmaPc] オススメサポの計算で例外', e); rk.done = true; if (ui.busy) { ui.busy = false; ui.r = { ok: false }; } draw(); });
		}
		/** カード・枚数・種類を変える前に、ピン止めしたスキルが全部入るかを確かめる。over は変えるものだけ */
		async function change(trial, write, over) {
			if (ranked) {
				if (!T.bridge.sets.ops.pinsSurvive(over, ui.none)) { T.toast(NG, 'warn'); return false; }
				write();
				if (isOpen()) run();
				return true;
			}
			const pins = opt().skillPins.filter((id) => !ui.none.includes(id));
			if (pins.length) {
				const r = clone(roster());
				r.outsideOptions = Object.assign({}, O.rawOptionsOf(r));
				trial(r);
				const x = await O.solve({ roster: r, addedSkillIds: planIds(), pinSkillIds: pins });
				if (x && x.ok && x.pinInfeasible) { T.toast(NG, 'warn'); return false; }
			}
			write();
			if (isOpen()) run();
			return true;
		}
		/** 種類の数と絵は、書く中身を core が決める。書く直前に同じ確かめをする */
		const guardPatch = (patch) => { if (T.bridge.sets.ops.pinsSurvive({ options: patch }, ui.none)) return true; T.toast(NG, 'warn'); return false; };
		const setOpt = (patch) => change((r) => Object.assign(r.outsideOptions, patch), () => O.setOptions(patch), patch);

		/* ---- 描く ---- */
		const ptOf = (id) => { const p = T.M.ptRow(id); if (!p) return 'Pt 未収録'; if (!p.pt) return 'Pt 不要'; const r = O.ptOf([id]); return r.ok ? fmt(r.own) : ''; };
		const target = (c) => (c ? T.core.countSkillKinds((c.skillIds || []).concat(c.goldIds || [])) : 0);
		function cardHtml(id, o) {
			const e = T.card(id) || {};
			return `<div class="ocard u-listitem" data-card="${esc(id)}">${o.no ? `<span class="ono">${o.no}</span>` : ''}${V.typeImg(e.typeOrder)}<button type="button" class="ocm" data-a="o-card" data-v="${esc(id)}"><small>[${esc(e.title)}]</small><b>${esc(e.charaName)}</b></button><span class="ocn">${o.gain !== undefined ? `<b>＋${o.gain}種</b>` : ''}${o.target !== undefined ? `<small>対象${o.target}種</small>` : ''}</span>${o.act === 'o-back' ? `<button type="button" class="u-btn s" data-a="o-back" data-v="${esc(id)}">戻す</button>` : `<button type="button" class="ox" data-a="${o.act}" data-v="${esc(id)}" aria-label="${esc(e.charaName)}を${o.act === 'o-unpin' ? '解除' : '外す'}">${I('close')}</button>`}</div>`;
		}
		function pinRows(r) {
			const rej = new Map(((r.pins && r.pins.rejected) || []).map((x) => [x.skillId, x.reason])), out = [];
			opt().skillPins.forEach((id) => {
				const s = r.skills.find((x) => x.skillId === id);
				if (s && s.added) return;
				if (s && s.pinned) { out.push({ s: s, reason: null }); return; }
				const why = ui.none.includes(id) ? 'none' : rej.get(id);
				if (why && WHY[why]) out.push({ s: s || { skillId: id }, reason: why });
			});
			return out;
		}
		function rowHtml(s, pin) {
			const id = s.skillId, t = tag(id), why = pin && pin.reason, dis = s.added || why, on = !dis && ui.checked.has(id);
			return `<div class="or u-listitem${T.rk(id)}" data-skill="${esc(id)}"><button type="button" class="ock"${dis ? ' disabled' : ''} data-a="o-check" data-v="${esc(id)}" role="checkbox" aria-checked="${on}" aria-label="${esc(t.n)}"><span class="u-check" aria-checked="${on}"><i>${I('check')}</i></span></button>${s.added ? '<span class="opin"></span>' : `<button type="button" class="opin" data-a="o-pin" data-v="${esc(id)}" aria-pressed="${!!pin}" aria-label="${esc(t.n)}をピン止め">${I('pin')}</button>`}${V.eg(t.ef)}<button type="button" class="onm" data-sk="${esc(id)}" data-a="o-skill" data-v="${esc(id)}">${esc(t.n)}</button><span class="opt">${s.added ? '追加済み' : why ? WHY[why] : ptOf(id)}</span></div>`;
		}
		function sumOf(r) {
			const checked = r.skills.filter((s) => !s.added && ui.checked.has(s.skillId)).map((s) => s.skillId), added = r.skills.filter((s) => s.added).map((s) => s.skillId), sel = new Set([...checked, ...added]), su = T.X.skillPtData.stepUp;
			const anc = (id, seen) => su.prevOf(id).flatMap((p) => (seen.has(p) ? [] : (seen.add(p), [p, ...anc(p, seen)])));
			const golds = r.golds.map((g) => g.skillId).filter((g) => anc(g, new Set([g])).some((p) => sel.has(p))), parts = [], p = O.ptOf(checked);
			if (added.length) parts.push(`追加済み ${added.length}種`);
			if (golds.length) parts.push(`金スキル ${golds.length}種`);
			return { checked: checked, kinds: `得られるスキル ${T.core.countSkillKinds([...sel, ...golds])}種${parts.length ? `（${parts.join(', ')}）` : ''}`, pt: p.ok ? `${fmt(p.total)} Pt${p.unpriced.length ? `＋未収録 ${p.unpriced.length}種` : ''}` : '' };
		}
		function draw() {
			if (!isOpen()) return;
			const o = opt(), r = ui.r, ok = !!(!ui.busy && r && r.ok), by = new Map(ok ? r.cards.map((c) => [c.cardId, c]) : []), n = sumMin(o), S = T.S;
			const exL = CHIPS.filter(([k, v]) => (o.exclude[k] || []).includes(v)).map((x) => x[2]);
			if (front() && !o.positionIncluded) exL.push('中団・後方');
			const ob = (a, l, on) => `<button type="button" title="${esc(l)}" class="u-chip ${a === 'o-ex' ? 'ex' : ''}" data-a="${a}" aria-pressed="${!!on}"><span>${esc(l)}</span>${I('chevron-down')}</button>`, note = (t) => `<p class="lab onote">${t}</p>`;
			let h = `<div class="obar same">${typeRow()}${kindSel()}<button type="button" class="u-btn s" data-a="o-slot"${o.pinned.filter((x) => x !== O.latestFriendId()).length >= 5 ? ' disabled' : ''}>サポカを選ぶ</button><button type="button" class="u-btn s" data-a="o-help" aria-label="オススメサポの説明">?</button></div><div class="obar">${ob('o-ex', '除外' + (exL.length ? '：' + exL.join('・') : ''), exL.length)}</div>`;
			if (ranked && (rk.ranks.length || !rk.done)) h += V.rankTable(T, rk, { sort: 'o-rksort', pick: 'o-rksel', card: 'o-rkcard' });
			h += (ranked ? '<div class="ocols"><div>' : '') + '<div class="ocs">';
			if (ok) (r.kindOrder || []).forEach((id) => { const c = by.get(id); if (c && !c.pinned) h += cardHtml(id, { gain: c.kindGain, target: target(c), act: 'o-exc' }); });
			for (let s = o.count + 1; s <= 6; s++) { const id = o.pinned[s - o.count - 1], c = id && by.get(id); h += id ? cardHtml(id, { gain: c ? c.kindGain : undefined, target: c ? target(c) : undefined, act: 'o-unpin', no: s }) : `<button type="button" class="oslot" data-a="o-slot" data-v="${s}"><span class="ono">${s}</span>サポカを選ぶ</button>`; }
			const exC = O.getExcluded(), ap = ui.applied || excluded(), exS = ap.ids;
			h += `</div><div class="oexh"><button type="button" class="ox opins" data-a="o-find" aria-label="ピン止めするスキルを探す" title="ピン止めするスキルを探す">${I('pin-search')}</button>`;
			if (exC.length || exS.length) { const parts = [exC.length ? exC.length + '枚' : '', exS.length ? `${exS.length}種（${O.recommendExcluded.label(ap.key)}）` : ''].filter(Boolean); h += `<button type="button" class="u-chip" data-a="o-extog" aria-expanded="${ui.exOpen}">除外中：${parts.join('・')}${I('chevron-down')}</button><span class="sp"></span><button type="button" class="u-btn s" data-a="o-allback">すべて戻す</button>`; }
			h += '</div>';
			if (ui.exOpen && (exC.length || exS.length)) h += `<div class="oexl">${exC.map((id) => cardHtml(id, { act: 'o-back' })).join('')}${exS.map((id) => `<div class="or u-listitem${T.rk(id)}"><button type="button" class="onm" data-sk="${esc(id)}" data-a="o-skill" data-v="${esc(id)}">${esc(tag(id).n)}</button><button type="button" class="u-btn s" data-a="o-skback" data-v="${esc(id)}">戻す</button></div>`).join('')}</div>`;
			if (ranked) h += '</div><div>';
			if (ui.busy) h += ranked ? '' : note('計算中…');
			else if (!ok) h += note('提案できるサポカがありません');
			else if (r.over) h += note('指定が6枚を超えています');
			else if (r.infeasible) h += note(r.shortTypes.length ? `指定を満たす組み合わせがありません<br>足りない種類：${r.shortTypes.map((t) => V.TYN[t]).join('・')}` : 'この組み合わせでは指定を満たせません');
			else if (!r.cards.length) h += note('提案できるサポカがありません');
			else { const top = pinRows(r), ids = new Set(top.map((x) => x.s.skillId)); if (!r.skills.length && !top.length) h += note('得られるスキルがありません'); h += top.map((x) => rowHtml(x.s, x)).join('') + r.skills.filter((s) => !ids.has(s.skillId)).map((s) => rowHtml(s)).join(''); }
			if (ranked) h += '</div></div>';
			let f = '';
			if (ok && r.cards.length) { const s = sumOf(r); f = `<div class="ofoot">${r.partial ? '<span class="lab">途中の結果です（時間内に探し切れませんでした）</span>' : ''}<span class="ofl"><span>${s.kinds}</span><b>${s.pt}</b></span><span class="ofb"><button type="button" class="u-btn p" data-a="oadd"${s.checked.length ? '' : ' disabled'}>この編成にする</button><button type="button" class="u-btn" data-a="o-recalc">再計算</button></span></div>`; }
			const whole = S.uma && S.cards.filter(Boolean).length === 6 && S.style && S.dist && S.surf;
			T.U.panel.html = (whole ? '' : '<p class="lab onote">本育成編成が完了していません</p>') + h;
			T.U.panel.foot = f;
			T.Panel.draw();
		}

		/* ---- 小窓 ---- */
		/* 押した所のそばに開く（at が無ければ、直前に押した部品のそば）。スマホは下から */
		const fpop = (title, html, at) => T.pop(title, html, 'f', UmaPc.form() !== 'sp' ? at : { center: true });
		/* 除外は、押したボタンのそばに出す。中で押して出し直すときは、b なしで呼ぶと同じ場所に出る */
		const place = {};
		const near = (k, b, width) => (b ? (place[k] = { anchor: b, width: width }) : place[k]);
		/* 種類指定: 絵を押すたびに1枚増え、上限の次は0に戻る。「何種類以上」は上の行の選択欄 */
		const kindName = (k) => (k < 2 ? '種類数は自由' : k > 5 ? '6種類' : k + '種類以上');
		function kindSel() { const st = O.typeState(); return `<select class="u-input okind" data-c="o-kinds" aria-label="種類の数">${[1, 2, 3, 4, 5, 6].map((k) => `<option value="${k}"${k === st.kinds ? ' selected' : ''}${k > st.maxKinds ? ' disabled' : ''}>${kindName(k)}</option>`).join('')}</select>`; }
		function typeRow() {
			return `<div class="otys" role="group" aria-label="種類ごとの枚数">${O.typeState().types.map((x) => `<button type="button" class="oty${x.value ? ' on' : ''}" data-a="o-ty" data-v="${x.key}" title="${x.name}" aria-label="${x.name} ${x.value}枚"${x.plus || x.value ? '' : ' disabled'}>${V.typeImg(x.key === 'friend' ? 6 : +x.key)}<b>${x.value}</b></button>`).join('')}</div>`;
		}
		/** 数はすぐ描き直し、計算は続けて押し終わってから（350ms）1回だけ */
		let tyTimer = 0;
		function typeChanged(sel) {
			if (ranked) stop(); else ui.tok++;
			draw(); const el = T.root.querySelector(sel); if (el) el.focus({ preventScroll: true });
			clearTimeout(tyTimer); tyTimer = setTimeout(() => { if (isOpen()) run(); }, 350);
		}
		const exPop = (b) => { const o = opt(); fpop('除外', `<div class="u-chips">${CHIPS.map(([k, v, l]) => `<button type="button" class="u-chip" data-a="o-setex" data-k="${k}" data-v="${v}" aria-pressed="${(o.exclude[k] || []).includes(v)}">${l}</button>`).join('')}${front() ? `<button type="button" class="u-chip" data-a="o-pos" aria-pressed="${!o.positionIncluded}">中団・後方</button>` : ''}</div>`, near('ex', b, 360)); };
		const li = (c, right, attr) => `<${attr ? 'button type="button"' : 'div'} class="u-listitem" data-cardtip="${esc(c.id)}"${attr || ''}>${V.typeImg(c.typeOrder)}<span class="tx"><small>[${esc(c.title)}]</small><b>${esc(c.charaName)}</b></span><span class="lab">${right}</span></${attr ? 'button' : 'div'}>`;
		function skillPop(id, b) {
			const L = T.X.cardsWithSkill(id);
			fpop(tag(id).n, `<p style="white-space:pre-line">${esc((T.X.desc && T.X.desc.get(id)) || '')}</p><details><summary>このスキルが得られるサポートカード ${L.length}枚</summary><div class="olist">${L.map((x) => { const c = T.card(x.cardId || x.id || (x.card && x.card.id)); return c ? li(c, c.rarity) : ''; }).join('')}</div></details>`, b ? { anchor: b, width: 360 } : null);
		}
		/* 順位の表と、組のカードに当てたときの小窓。数えるのは順位の表の「対象」 */
		window.UmaHoverTip.card('[data-a="o-card"],[data-a="o-rkcard"]', (b) => {
			const id = b.dataset.v, c = T.card(id), r = b.dataset.a === 'o-rkcard' ? (rk.ranks[rk.sel] || {}).result : ui.r, x = r && r.ok && r.cards.find((v) => v.cardId === id);
			return c && V.cardTipOf(T, c, x ? [...new Set(x.skillIds.concat(x.goldIds))] : []);
		});
		function cardPop(id, from, z) {
			const c = T.card(id), r = from || ui.r, x = r && r.ok && r.cards.find((v) => v.cardId === id), tg = new Set(x ? x.skillIds.concat(x.goldIds) : []), ch = {};
			if (x) x.picks.forEach((k) => { ch[(k.scope === 'chara' ? 'chara:' + (k.chara || c.charaName) : 'card:' + id) + '#' + k.eventIndex] = k.choiceIndex; });
			const one = Object.assign(clone(roster()), { cardIds: [id], umaId: null, eventChoices: ch }), res = T.X.rosterSkillResultOf(one), mem = (res.members.find((m) => m.kind === 'card' && m.label) || {}).key;
			const ids = [...new Set(res.sources.filter((s) => s.memberKey === mem).map((s) => s.skillId).concat([...tg]))];
			const evs = T.Panel.events(mem, res);
			/* 数える行は、順位の表の「対象」（金と下の白は1種）。ほかは理由ごと */
			const su = T.X.skillPtData.stepUp, folded = new Set();
			if (su) (x ? x.goldIds : []).forEach((g) => su.prevOf(g).forEach((w) => { if (tg.has(w)) folded.add(w); }));
			const cnt = [...tg].filter((i) => !folded.has(i)), own = new Set(T.D.rows.map((q) => q.id)), others = new Set((r && r.ok ? r.cards : []).filter((v) => v.cardId !== id).flatMap((v) => v.skillIds.concat(v.goldIds)));
			const why = (i) => (own.has(i) ? '本育成で取る' : !T.D.fits(i) ? '条件に合わない' : others.has(i) ? 'ほかのカードと重なる' : '対象外');
			const row = (i) => `<div class="u-listitem${T.rk(i)}">${V.eg(tag(i).ef)}<span class="tx"><b style="font-weight:600" data-sk="${i}">${esc(tag(i).n)}</b></span></div>`;
			const un = new Map();
			ids.filter((i) => !tg.has(i)).forEach((i) => { const w = why(i); if (!un.has(w)) un.set(w, []); un.get(w).push(i); });
			const n = ids.filter((i) => !tg.has(i)).length;
			T.pop(`[${c.title}]${c.charaName}`, `<div class="olist"><div class="sd-n"><span>数える</span><b>${cnt.length}</b>種<i></i></div>${cnt.map(row).join('')}` +
				(evs ? '<div class="sd-t">イベント</div>' + evs : '') +
				(n ? `<div class="sd-n un"><span>数えない</span><b>${n}</b>種</div>` + [...un].map(([w, L]) => `<div class="sd-u"><b>${w}</b><p>${L.map((i) => `<span${T.rk(i) === ' k-gold' ? ' class="gold"' : ''} data-sk="${i}">${esc(tag(i).n)}</span>`).join('')}</p></div>`).join('') : '') + '</div>', z || 'f', undefined, undefined,
				/* イベントの中のスキルにも「対象」の印を付ける */
				(box) => box.querySelectorAll('.pk-s b[data-sk]').forEach((e) => { if (tg.has(e.dataset.sk)) e.insertAdjacentHTML('afterend', '<em class="pl">対象</em>'); }));
		}
		function findRows(q) {
			const ids = T.core.taggedSkillPool().filter((s) => (!q || s.name.includes(q)) && T.M.ptRow(s.id) && !/×$/.test(s.name)).map((s) => s.id), pins = opt().skillPins;
			const pop = O.populationOf(roster(), { addedSkillIds: planIds(), pins: ids }), rej = new Map(((pop && pop.pinRejected) || []).map((x) => [x.skillId, x.reason]));
			return ids.filter((id) => rej.get(id) !== 'unknown').slice(0, 60).map((id) => { const w = rej.get(id), why = w === 'added' ? '追加済み' : T.M.ptRow(id).rarity === 'gold' || w === 'gold' ? '金スキル' : WHY[w] || ''; return `<button type="button" class="u-listitem ${why ? 'no' : ''}${T.rk(id)}" data-a="o-fpin" data-v="${esc(id)}"${why ? ' disabled' : ''}>${V.eg(tag(id).ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(id)}">${esc(tag(id).n)}</b></span><span class="lab">${why || (pins.includes(id) ? 'ピン止め中' : '')}</span></button>`; }).join('') || '<p class="lab">見つかりません</p>';
		}
		function slotRows() {
			const used = opt().pinned, taken = new Set(used.flatMap((id) => charas(T.card(id)))), q = ui.q.trim(), L = T.cards.filter((c) => (c.rarity === 'SSR' || c.rarity === 'SR') && (!q || c.charaName.includes(q) || c.title.includes(q)) && (!ui.type || c.typeOrder === ui.type));
			return `<p class="lab">${L.length}件${L.length > 60 ? 'のうち60件' : ''}</p>` + L.slice(0, 60).map((c) => { const off = used.includes(c.id) || charas(c).some((n) => taken.has(n)); return li(c, c.rarity, ` data-a="o-take" data-v="${esc(c.id)}"${off ? ' disabled' : ''}`); }).join('');
		}
		function pin(id) {
			if (ui.busy) return;
			const saved = opt().skillPins;
			if (saved.includes(id)) { if (O.setOptions({ skillPins: saved.filter((x) => x !== id) })) run(); return; }
			const j = O.pinCheck(saved.filter((x) => !ui.none.includes(x)).concat([id]));
			if (j.result === 'ng') { T.toast(NG, 'warn'); return; }
			if (!O.setOptions({ skillPins: saved.concat([id]) })) return;
			if (j.result === 'ok' && !ranked) run(); else run(id, saved);
		}
		const setEx = (id, on) => { const key = O.recommendExcluded.keyOf(roster()); if (!on && O.getSkillExcluded().includes(id)) O.setSkillExcluded(id, false); O.recommendExcluded.set(key, id, on); };

		Object.assign(A, {
			out() { if (isOpen()) { T.U.panel = null; T.draw(); return; } T.open({ t: 'out' }); ui = Object.assign(ui, { r: null, none: [], exOpen: false }); if (T.D.res.events.some((e) => e.pending)) T.toast('本育成編成に、未選択のスキル取得イベントがあります'); run(); },
			'o-check'(b) { const id = b.dataset.v, on = ui.checked.has(id); if (on) ui.checked.delete(id); else ui.checked.add(id); setEx(id, on); draw(); },
			'o-pin'(b) { pin(b.dataset.v); }, 'o-fpin'(b) { T.popHide(); if (!opt().skillPins.includes(b.dataset.v)) pin(b.dataset.v); },
			'o-exc'(b) { const id = b.dataset.v; change((r) => { r.outsideCardExcluded = (r.outsideCardExcluded || []).concat([id]); }, () => O.setExcluded(id, true), { excludeCardId: id }); }, 'o-back'(b) { O.setExcluded(b.dataset.v, false); run(); },
			'o-unpin'(b) { if (O.release(b.dataset.v)) run(); },
			'o-slot'() { ui.q = ''; ui.type = 0; fpop('サポートカードを選ぶ', `<input class="u-input" data-c="osq" placeholder="サポートカード名で検索"><div class="u-chips">${V.TYN.map((n, i) => `<button type="button" class="u-chip" data-a="o-stype" data-v="${i}" aria-pressed="${!i}">${i ? V.typeImg(i) : ''}${n}</button>`).join('')}</div><div class="olist" id="us-osl">${slotRows()}</div>`); },
			'o-stype'(b, e, box) { ui.type = +b.dataset.v; box.querySelectorAll('[data-a="o-stype"]').forEach((x) => x.setAttribute('aria-pressed', x === b)); box.querySelector('#us-osl').innerHTML = slotRows(); },
			'o-take'(b) { T.popHide(); if (O.hold(b.dataset.v)) run(); },
			'o-ty'(b) { if (O.cycleType(b.dataset.v, guardPatch)) typeChanged(`[data-a="o-ty"][data-v="${b.dataset.v}"]`); }, 
			'o-ex': exPop, 'o-setex'(b) { const cur = clone(opt().exclude), k = b.dataset.k, v = b.dataset.v, a = cur[k] || []; cur[k] = a.includes(v) ? a.filter((x) => x !== v) : a.concat([v]); O.setOptions({ exclude: cur }); run(); exPop(); },
			'o-pos'() { O.setOptions({ positionIncluded: !opt().positionIncluded }); run(); exPop(); },
			'o-help'() { fpop('オススメサポ', '<p class="ohelp"><b>[オススメロジック]</b><br>条件に応じた本育成のサポカで得られないスキルを、できるだけ多く得られる組み合わせを自動計算します。ランダムイベントのスキルやリストに追加済みのスキルも数えます。金スキルは、因子化率の向上を加味して金スキル+白スキルで2個分として数えてオススメしていますが、表示上は金スキル+白スキルを1種類として数えています。</p><p class="ohelp"><b>[除外中]</b><br>ここで除外したスキルは、距離区分（短距離/マイル/中距離/長距離/距離指定なし）ごとに保存され、レース条件が変わっても適用されます。例：京都3000mで除外したスキルは、中山2500mのオススメサポの計算においても除外される。</p>'); },
			'o-extog'() { ui.exOpen = !ui.exOpen; draw(); }, 'o-skback'(b) { setEx(b.dataset.v, false); run(); },
			'o-allback'() { O.clearExcluded(); O.recommendExcluded.clear(ui.applied.key); run(); },
			'o-find'() { fpop('ピン止めするスキル', `<input class="u-input" data-c="ofq" placeholder="スキル名で検索"><div class="olist" id="us-ofl">${findRows('')}</div>`); },
			'o-card'(b) { cardPop(b.dataset.v); }, 'o-skill'(b) { skillPop(b.dataset.v, b); }, 'o-recalc'() { run(); },
			'o-rksort'(b) { if (rk.sort !== b.dataset.v) { rk.sort = b.dataset.v; run(); } },
			'o-rksel'(b) { const i = +b.dataset.v, e = rk.ranks[i]; if (!e || i === rk.sel) return; rk.sel = i; ui.r = e.result; ui.checked = new Set(T.bridge.sets.ops.selectOutsideRank(e, ui.none)); draw(); },
			'o-rkcard'(b) { const id = b.dataset.v, e = [rk.ranks[rk.sel]].concat(rk.ranks).find((r) => r && r.cardIds.includes(id)); cardPop(id, e && e.result); },
			oadd() {
				const r = ui.r, ids = r.skills.filter((s) => !s.added && ui.checked.has(s.skillId)).map((s) => s.skillId), by = new Map(r.cards.map((c) => [c.cardId, c]));
				if (!ids.length) return;
				const cards = (r.kindOrder || []).filter((id) => by.has(id) && !by.get(id).pinned).concat(opt().pinned.filter((id) => by.has(id)));
				T.U.panel = null;
				T.bulk(() => { if (ranked) { stop(); T.bridge.sets.ops.addOutsideRank(rk.ranks[rk.sel], ids); } else T.bridge.sets.ops.addOutside({ cardIds: cards, skillIds: ids }); });
				T.added();
				T.draw();
			}
		});
		return { A: A, draw: draw, run: run, cardPop: cardPop, watch() { if (!isOpen()) { if (ranked) stop(); else key = ''; } else if (key && key !== V.rankKey(T)) run(); }, input: { 'o-kinds'(el) { if (O.setKinds(+el.value, guardPatch)) typeChanged('[data-c="o-kinds"]'); else el.value = String(O.typeState().kinds); }, osq(el, box) { ui.q = el.value; box.querySelector('#us-osl').innerHTML = slotRows(); }, ofq(el, box) { box.querySelector('#us-ofl').innerHTML = findRows(el.value.trim()); } } };
	};
})();
