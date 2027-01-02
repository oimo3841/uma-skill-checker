/* js/pc/umastar/panel.js — 右の欄（カード・育成ウマ娘・進化・スキルを足す・脚質オススメ・貼り付け・数えていないスキル）と、スキルの小窓 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, sgn = V.sgn, I = (n) => UmaPc.icon(n);

	V.makePanel = function (T) {
		/** 因子周回のサポカ1枚: 数える行（枠の数・中身の見出しと同じ）と、数えないスキル（理由ごと） */
		T.facOf = (id) => {
			const set = T.cardSkills(id), rows = T.D.fr.filter((r) => set.has(r.raw)), got = new Set(rows.map((r) => r.raw));
			const why = (r) => (r.own ? '本育成で取る' : r.unfit ? '条件に合わない' : '');
			return { cnt: rows.filter((r) => !why(r)), un: rows.filter(why).map((r) => ({ id: r.raw, why: why(r) })).concat([...set].filter((x) => !got.has(x)).map((x) => ({ id: x, why: '計画にない' }))) };
		};
		const N = {}, tag = (id) => T.M.tagOf(id);
		/** 金・進化の地（盤の行と同じ見え方）。shown … 名前を出すスキル、ev … 進化先 */
		T.rk = (id, ev) => { const r = ev ? 'evolved' : (T.M.ptRow(id) || {}).rarity; return r === 'evolved' ? ' k-evo' : r === 'gold' ? ' k-gold' : ''; };
		/** 文の中のスキル名 */
		T.sn = (id, name) => { const k = T.rk(id), n = esc(name || tag(id).n); return `<span class="${k ? 'sn' + k : ''}" data-sk="${esc(id)}">${n}</span>`; };
		const chip = (a, v, on, body) => `<button type="button" class="u-chip" data-a="${a}" data-v="${v}" aria-pressed="${!!on}">${body}</button>`;
		/** 誰の欄か（サポカの種類の色を付ける）。k … 0 育成ウマ娘・'scenario'・サポカの番号 */
		const typeOf = (k) => (k === 0 ? ' tk k0' : k === 'scenario' ? ' tk k7' : ' tk k' + T.M.typ(T.card(T.S.cards[k - 1])));
		const cardOf = (p) => (p.t === 'card' ? T.card(T.S.cards[p.i]) : p.t === 'fcard' ? T.card(T.S.fcards[p.i]) : null);
		const kindOf = (p) => (p.t === 'uma' || p.t === 'evo' ? typeOf(0) : p.t === 'mem' ? typeOf('scenario') : cardOf(p) ? ' tk k' + T.M.typ(cardOf(p)) : '');
		const markOf = (p) => { const c = cardOf(p); return p.t === 'mem' ? V.badge(T, 'scenario') : c ? (p.t === 'card' ? V.badge(T, p.i + 1) : '') + V.typeImg(c.typeOrder) : ''; };
		const frame = (o, z, p) => `<div class="u-panel u-paper z-${z}${kindOf(p)}${p.t === 'par' || p.t === 'pdet' ? ' low' : ''}${o.wide ? ' wide' : ''}" role="region" aria-label="${V.zoneName[z]} ${esc(o.title)}"><div class="u-panelhead">${o.two ? '' : V.zoneChip(z)}<h2>${o.mark || markOf(p)} <span>${esc(o.title)}</span></h2>${o.two ? V.seg('rsw', [['rec', '本育成'], ['out', '因子周回']], p.t, '育成の種類').replace('data-v="rec"', T.S.noPlan ? 'data-v="rec" disabled title="「本育成なし」を選んでいます"' : 'data-v="rec"') : ''}${T.U.side ? `<button type="button" class="u-btn s q sidebtn" data-a="side" title="欄を${T.U.side === 'left' ? '右' : '左'}に出す">${I('side-' + (T.U.side === 'left' ? 'right' : 'left'))}${T.U.side === 'left' ? '右へ' : '左へ'}</button>` : ''}<button type="button" class="x" data-a="close" aria-label="閉じる">${I('close')}</button></div><div class="u-panelbody">${o.body}</div>${o.foot ? `<div class="u-panelfoot">${o.foot}</div>` : ''}</div>`;
		const lv = (s) => esc(s.name || T.nameOf(s.skillId)) + (s.hintLevel != null ? ' Lv' + s.hintLevel : '');
		const skills = (L) => (L || []).map(lv).join('・') || '（スキルなし）';
		const evName = (e) => esc(e.eventName || e.name || (e.kind === 'event' ? '連続イベント ' + (e.step || '') : e.kind === 'commonEvent' ? '共通イベント' : 'イベント')) + (e.when ? `<small>（${esc(e.when)}）</small>` : '');
		const radio = (a, k, v, on, body, dis) => `<button type="button" role="radio" aria-checked="${!!on}" data-a="${a}" data-k="${esc(k)}" data-v="${esc(v)}"${dis ? ' disabled' : ''}><span class="u-radio"></span><span>${body}</span></button>`;
		/** 実装前の行に付ける日付（「12/28〜」） */
		const soon = (c) => { const m = /^\d{4}-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2})?\+09:00$/.exec((c && c.releaseAt) || ''); return m && Date.now() < Date.parse(c.releaseAt) ? `${+m[1]}/${+m[2]}〜` : ''; };
		N.radio = radio; N.evName = evName; N.skills = skills;

		/* ---- イベント ---- */
		/** 選んでいないイベント（選択肢と、条件つきの取得）。編成の行の件数・「未選択」の一覧・カードの欄が、同じここを読む */
		T.openEvents = () => T.D.res.events.filter((e) => e.pending).concat((T.D.res.acquireEvents || []).filter((e) => e.unseen)).map((e) => ({ e: e, key: e.eventKey, m: e.memberKey, ac: !!e.options }));
		/** その選択肢にしたときの、合計の増え方（何も選んでいないときとの差） */
		const gains = new Map();
		function gain(key, i, ac) {
			if (gains.stamp !== T.stamp) { gains.clear(); gains.stamp = T.stamp; }
			const total = (v) => {
				const id = key + '|' + v;
				if (!gains.has(id)) {
					const r = Object.assign({}, T.roster), f = ac ? 'acquirePicks' : 'eventChoices', m = r[f] = Object.assign({}, r[f]);
					if (v === null) { if (ac) delete m[key]; else m[key] = -1; } else m[key] = v;
					const t = T.M.totalOf(r, T.set, T.D.fr.map((x) => x.raw));
					gains.set(id, t ? t.total : null);
				}
				return gains.get(id);
			};
			const a = total(i), b = total(null);
			return a === null || b === null ? null : a - b;
		}
		const gainText = (d) => `<span class="pk-p ${d ? '' : 'z'}">${d === null ? '' : d ? (d > 0 ? '＋' : '−') + V.fmt(Math.abs(d)) : '0'}</span>`;
		/** 選択肢の中のスキル1つ */
		/** 説明文の＜…＞にある条件（距離・脚質・バ場）を1つずつ。[文, 今の条件に合わないか] */
		const KM = (d) => (d < 1401 ? '短距離' : d < 1801 ? 'マイル' : d < 2401 ? '中距離' : '長距離');
		const limits = (id) => {
			const S = T.S, R = S.race || {}, st = V.STY.find((x) => x[0] === S.style), L = [];
			((T.X.desc && T.X.desc.get(id)) || '').replace(/＜([^＞]*)＞/g, (m, t) => t.replace('作戦・', '').split('・').forEach((x) => L.push(x)));
			return L.map((x) => {
				const now = /逃げ|先行|差し|追込/.test(x) ? st && st[1] : /芝|ダート/.test(x) ? R.surface || S.surf : R.distance ? KM(R.distance) : S.dist;
				return [x.replace(/\//g, '・'), !!now && /[^a-z]/.test(now) && !x.includes(now)];
			});
		};
		/** 同じ選択肢の金スキルの下位か */
		const under = (id, L) => { const su = T.X.skillPtData.stepUp; return !!su && L.some((q) => q.skillId !== id && T.rk(q.skillId) && su.prevOf(q.skillId).includes(id)); };
		const skRow = (s, k, L) => {
			const id = s.skillId, own = k !== undefined && T.D.rows.some((r) => r.id === id && Object.keys(r.m).some((q) => q !== String(k) && r.m[q] === 1)), bad = !T.D.fits(id), t = tag(id), lim = limits(id), ng = lim.some((x) => x[1]);
			return `<span class="pk-s ${bad || own ? 'dimx' : ''}${T.rk(id)}">${under(id, L) ? '<i class="low">└</i>' : ''}${V.eg(t.ef)}<b data-sk="${esc(id)}">${esc(t.n)}</b>${s.hintLevel != null ? `<small>Lv${s.hintLevel}</small>` : ''}${lim.map(([x, n]) => `<span class="lim${n ? ' ng' : ''}"${n ? ' title="今の条件に合わない"' : ''}>${esc(x)}</span>`).join('')}${T.S.plan.includes(id) ? '<em class="pl">計画にある</em>' : ''}${bad ? (ng ? '' : '<em>条件に合わない</em>') : own ? '<em>ほかで取得</em>' : ''}</span>`;
		};
		const skBox = (L, k, none, lab) => `<span class="pk-l">${lab ? `<small class="pk-w2">${esc(lab)}</small>` : ''}${(L || []).map((s) => skRow(s, k, L)).join('') || `<span class="pk-s dimx"><b>${none || 'スキルなし'}</b></span>`}</span>`;
		/** 選択肢の1行。o … { a 動き, key, v, on, no 番号, L スキル, k 持ち主, none スキルが無いときの文, dis 見るだけ, d 増え方 } */
		const pk = (o) => `<button type="button" role="radio" class="pk" aria-checked="${!!o.on}" data-a="${o.a}" data-k="${esc(o.key)}" data-v="${esc(o.v)}"${o.dis ? ' disabled' : ''}><span class="u-radio"></span>${o.no ? `<i class="pk-n">${o.no}</i>` : ''}${skBox(o.L, o.k, o.none, o.lab)}${o.d === undefined ? '' : gainText(o.d)}</button>`;
		const bangMark = '<span class="pk-b" title="未選択">!</span>', cond = (t) => (t ? `<p class="pk-c">条件：${esc(t)}</p>` : '');
		/** カードの欄の未選択の印。PC版では、押すと「未選択」の一覧のそのイベントが開く（スマホ版には一覧が無い） */
		const bangOf = (e) => (T.toPick ? `<button type="button" class="pk-b" data-a="pick" data-k="${esc(e.eventKey)}" data-tip="未選択を選ぶ" aria-label="未選択を選ぶ">!</button>` : bangMark);
		/** 選択肢のあるイベント1つの行。a … 押したときの動き */
		const choiceRows = (e, a, dis) => cond(e.condition) + e.choices.map((c) => pk({ a: a, key: e.eventKey, v: c.index, on: e.chosen === c.index, no: c.index + 1, lab: c.label && c.label + (c.state ? (c.state === 'linked' ? '（編成時）' : '（非編成時）') : ''), L: c.skills, k: e.memberKey, dis: dis, d: dis ? undefined : gain(e.eventKey, c.index) })).join('');
		/** 条件つきで得るイベント1つの行。none … 「取得しない」が選んである */
		const acquireRows = (e, a, none, dis) => cond(e.condition) + (e.note ? `<p class="pk-c">${esc(e.note)}</p>` : '') + e.options.map((o, i) => pk({ a: a, key: e.eventKey, v: i, on: e.stage === i, no: e.options.length > 1 ? i + 1 : 0, L: o.skills, k: e.memberKey, dis: dis, d: dis ? undefined : gain(e.eventKey, i, true) })).join('') + pk({ a: a, key: e.eventKey, v: '', on: none, L: [], none: '取得しない', dis: dis, d: dis ? undefined : 0 });
		/** res を渡すと、その計算の選択肢を見せるだけ（因子周回のサポカ・順位表のカード） */
		function events(k, res) {
			const r = res || T.D.res, dis = !!res, mine = (L) => (L || []).filter((e) => e.memberKey === k), head = (e, h, more) => `<div class="u-choice pkb" role="radiogroup"><h4>${h || ''}<span class="pk-e">${evName(e)}</span>${more || ''}</h4>`;
			const ch = mine(r.events).map((e) => head(e, e.pending ? (dis ? bangMark : bangOf(e)) : '', e.auto ? '<span class="pk-a">自動</span>' : '') + choiceRows(e, 'evc', dis) + '</div>');
			const ac = mine(r.acquireEvents).map((e) => head(e, e.unseen && !dis ? bangOf(e) : '') + acquireRows(e, 'eva', e.stage === null, dis) + '</div>');
			const rs = mine(r.resultEvents).map((e) => head(e, '', '<small>結果</small>') + Array.from({ length: e.count }, (x, i) => { const c = e.multi ? (mine(r.events).find((q) => q.eventKey === e.eventKey) || {}).chosen : 0, L = (e.byChoice[c == null ? 0 : c] || e.byChoice.find(Boolean) || [])[i]; return pk({ a: 'evr', key: e.eventKey, v: i, on: e.pos === i, no: i + 1, L: L, k: k, dis: dis }); }).join('') + '</div>');
			// 選ばなくても得られるもの
			const fixed = (e) => head(e, '', '<span class="pk-a">確定</span>') + cond(e.condition) + `<div class="pk">${skBox(e.skills || (e.choices && e.choices[0] && e.choices[0].skills), k)}</div></div>`, fx = mine(r.infoEvents).concat(mine(r.fixedEvents)).map(fixed);
			// シナリオは、選ぶものと必ず得るものを、起きる順のまま並べる
			if (k === 'scenario' && r.scenario) {
				const pickOf = new Map(mine(r.events).map((e, i) => [e.eventKey, ch[i]]));
				return r.scenario.events.map((e) => (e.type === 'fixed' ? fixed(Object.assign({ memberKey: k }, e)) : pickOf.get(e.eventKey) || '')).concat(ac, rs, fx).join('');
			}
			return ch.concat(ac, rs, fx).join('');
		}
		N.events = events;
		/** 編成の1枠の札（アイコンと名前） */
		const who = (k) => { const m = T.D.members.find((x) => x.key === k) || {}, c = k !== 0 && k !== 'scenario' ? T.card(T.S.cards[k - 1]) : null; return `<span class="pk-w">${V.badge(T, k)}${c ? V.typeImg(c.typeOrder) : ''}<b>${esc(k === 0 ? (T.uma(T.S.uma) || {}).charaName || '' : c ? c.charaName : m.shortLabel || m.label || '')}</b></span>`; };
		/** 「未選択」の一覧。開いたときの顔ぶれのまま、選んだものは1行にたたむ */
		function picker(p) {
			const at = (k) => (k === 0 ? 0 : k === 'scenario' ? 99 : k);
			if (!p.all) { p.all = T.openEvents().sort((a, b) => at(a.m) - at(b.m)); p.done = new Set(); p.open = new Set(); }
			const live = p.all.map((x) => ({ x: x, e: (x.ac ? T.D.res.acquireEvents : T.D.res.events).find((e) => e.eventKey === x.key) })).filter((o) => o.e);
			// 選んだかどうかは今の編成から見る（「元に戻す」で戻ったものも、未選択に戻る）。「取得しない」だけは編成に残らないので覚えておく
			live.forEach((o) => { o.none = o.x.ac && o.e.stage === null && p.done.has(o.x.key); o.fin = o.x.ac ? o.e.stage !== null || o.none : o.e.chosen !== null; });
			const left = live.filter((o) => !o.fin).length;
			return { title: `未選択 ${left}件`, body: live.map((o) => {
				const e = o.e, h = who(o.x.m), nm = `<span class="pk-e">${evName(e)}</span>`;
				if (!o.fin || p.open.has(o.x.key)) return `<div class="u-choice pkb${typeOf(o.x.m)}" role="radiogroup" data-ev="${esc(o.x.key)}" data-m="${o.x.m}"><h4>${o.fin ? '' : bangMark}${h}${nm}</h4>${o.x.ac ? acquireRows(e, 'pkset', o.none) : choiceRows(e, 'pkset')}</div>`;
				const L = o.x.ac ? (o.none ? [] : e.options[e.stage].skills) : e.choices[e.chosen].skills, d = o.none ? 0 : gain(o.x.key, o.x.ac ? e.stage : e.chosen, o.x.ac);
				return `<div class="u-choice pkb shut${typeOf(o.x.m)}" data-ev="${esc(o.x.key)}" data-m="${o.x.m}"><button type="button" data-a="pkopen" data-k="${esc(o.x.key)}" aria-expanded="false">${h}<span class="pk-r">${I('check')}${L.map((s) => T.sn(s.skillId)).join('・') || (o.none ? '取得しない' : 'スキルなし')}</span>${gainText(d)}${I('chevron-down')}</button></div>`;
			}).join('') || '<p class="lab">選ぶイベントはありません</p>' };
		}
		/** 選び方しだいで得られるスキル（まだ数えていないもの）。押すと、そのイベントへ */
		function maybeRows(k) {
			const seen = new Set(T.D.rows.filter((r) => r.m[k] !== undefined).map((r) => r.id)), L = [];
			T.openEvents().filter((x) => x.m === k).forEach((x) => (x.ac ? x.e.options : x.e.choices).forEach((c) => c.skills.forEach((s) => { if (!seen.has(s.skillId) && T.D.fits(s.skillId)) { seen.add(s.skillId); L.push([s.skillId, x]); } })));
			return L.map(([id, x]) => { const p = T.M.ptRow(id); return `<button type="button" class="u-listitem pk-may${T.rk(id)}" style="min-height:var(--list-skills-h);padding:var(--list-skills-pad) var(--list-skills-pad-x)" data-a="pick">${V.eg(tag(id).ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(id)}">${esc(tag(id).n)}</b><small>${evName(x.e)}</small></span><span class="lab">未選択</span><span class="d" style="min-width:var(--list-skills-num-w)">${p && p.pt ? '(' + p.pt + ')' : ''}</span></button>`; }).join('');
		}
		const skRowOf = (r) => { const ev = T.D.evo.get(r.id); return `<button type="button" class="u-listitem${T.rk(r.shown, ev)}${r.off ? ' no' : ''}" style="min-height:var(--list-skills-h);padding:var(--list-skills-pad) var(--list-skills-pad-x)" data-a="sk" data-v="${esc(r.id)}" data-src="r">${V.eg(r.ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(ev || r.shown)}">${esc(ev ? tag(ev).n : r.n)}</b></span><span class="lab">${T.M.whereOf(r)}</span><span class="d" style="min-width:var(--list-skills-num-w)">${r.uniq ? '—' : r.off ? '' : r.pt}</span></button>`; };
		/** 見出し（数える N種）と、数えないスキルの理由ごとのまとまり */
		const nHead = (n, pt, pre) => `<div class="sd-n"><span>数える</span><b>${n ? pre || '' : ''}${n}</b>種<i></i><span>${V.fmt(pt)} Pt</span></div>`;
		const unBox = (list) => {
			if (!list.length) return '';
			const g = new Map();
			list.forEach((x) => { if (!g.has(x.why)) g.set(x.why, []); g.get(x.why).push(x.id); });
			return `<div class="sd-n un"><span>数えない</span><b>${list.length}</b>種</div>` + [...g].map(([why, ids]) => `<div class="sd-u"><b>${why}</b><p>${ids.map((id) => `<span class="${T.rk(id) === ' k-gold' ? 'gold' : ''}" data-sk="${esc(id)}">${esc(tag(id).n)}</span>`).join('')}</p></div>`).join('');
		};
		/** 本育成の枠。数える行は、枠の「N種」と同じ（取得する行） */
		const skList = (k) => {
			const all = T.D.rows.filter((r) => r.m[k] !== undefined), cnt = all.filter((r) => r.m[k] === 1 && !r.off);
			return nHead(cnt.length, cnt.reduce((a, r) => a + r.pt, 0)) + cnt.map(skRowOf).join('') +
				unBox(all.filter((r) => !cnt.includes(r)).map((r) => ({ id: r.id, why: r.off ? '取得しない' : !T.D.fits(r.id) ? '条件に合わない' : 'Lvが低い' })));
		};

		/* ---- 進化 ---- */
		/** 選べない進化先の説明文。合わない条件の語だけを赤くする */
		function ngText(id) {
			const m = T.core.getEvolutionNgMarks(id, T.core.outside.resolvedFilterOf(T.roster), T.D.race), mark = (w) => `<i class="ng">${esc(w)}</i>`;
			let at = 0, h = '';
			(m.descRanges || []).slice().sort((a, b) => a[0] - b[0]).forEach((r) => { if (r[0] < at) return; h += esc(m.desc.slice(at, r[0])) + mark(m.desc.slice(r[0], r[1])); at = r[1]; });
			return h + esc(m.desc.slice(at)) + (m.appended || []).map((w) => ' ' + mark(w)).join('');
		}
		function evoPanel() {
			const pl = T.D.evoPlan;
			if (!pl) return { title: '進化スキル', body: '<p class="lab">なし</p>' };
			const on = (x) => x.choice !== 'none' && x.choice !== 'invalid', A = pl.a.filter((x) => x.choice !== 'invalid'), B = pl.b.entries.filter((x) => x.choice !== 'invalid' && x.targets.some((t) => t.fit !== 'no')), n = B.filter(on).length;
			const row = (x, t, act, sel, dis) => `<button type="button" role="${act === 'evb' ? 'checkbox' : 'radio'}" class="pk ${dis ? 'offx' : ''}${T.rk(t.id)}" aria-checked="${sel}"${dis ? ' disabled' : ''} data-a="${act}" data-k="${esc(x.baseId)}" data-v="${esc(t.id)}">${act === 'evb' ? `<span class="u-check" aria-checked="${sel}"><i>${I('check')}</i></span>` : '<span class="u-radio"></span>'}<span class="pk-l"><span class="pk-s">${V.eg(tag(t.id).ef)}<b data-sk="${esc(t.id)}">${esc(tag(t.id).n)}</b>${act === 'evb' ? T.sn(x.baseId) : ''}</span><span class="pk-d">${t.fit === 'no' ? ngText(t.id) : esc((T.X.desc && T.X.desc.get(t.id)) || '')}</span></span></button>`;
			return { title: `進化スキル ${pl.count.a + pl.count.b}／${pl.count.max}`, body: (B.length ? `<div class="u-choice pkb"><h4>シナリオ${pl.b.alert ? '<span class="pk-b" title="確認が必要な進化があります">!</span>' : ''}<span class="sp"></span>選択 ${n}／2</h4>${B.map((x) => { const t = x.targets.find((y) => y.id === x.choice) || x.targets.find((y) => y.fit !== 'no'); return row(x, t, 'evb', on(x), !on(x) && n >= 2); }).join('')}</div>` : '') +
				A.map((x) => `<div class="u-choice pkb" role="radiogroup"><h4>衣装：${T.sn(x.baseId)}</h4>${x.targets.map((t) => row(x, t, 'evs', x.choice === t.id, t.fit === 'no')).join('')}<button type="button" role="radio" class="pk" aria-checked="${x.choice === 'none'}" data-a="evs" data-k="${esc(x.baseId)}" data-v="none"><span class="u-radio"></span><span class="pk-l"><span class="pk-s"><b>進化しない</b></span></span></button></div>`).join('') || '<p class="lab">進化できるスキルがありません</p>' };
		}

		/* ---- スキルを足す ---- */
		/* 絞り込みと「足せるか」は、今の画面の「条件で検索」と同じものを使う（ここでは判定しない） */
		/* 「効果タイプ」に「パッシブ」（緑スキル）を足す。今の画面では別のボタンから足すので、元の絞り込みには無い */
		const GREEN = 'passive';
		let green = false;
		const CS = () => {
			const s = T.bridge.sets.ops.search;
			return Object.assign({}, s, {
				view: () => { const v = s.view(), a = v.axes.find((x) => x.key === 'effect'); if (a) { a.options.push({ value: GREEN, label: V.EFN.passive, on: green }); if (green) a.picked++; } return v; },
				set: (k, v, on) => { if (k !== 'effect' || v !== GREEN) return s.set(k, v, on); green = !!on; return true; },
				clear: (k) => { if (k === undefined || k === 'effect') green = false; s.clear(k); }
			});
		};
		let cst = null;
		T.condOpen = () => { cst = null; CS().open().then(() => { cst = null; if (T.U.panel && T.U.panel.t === 'add') N.draw(); }); };
		T.condSet = (fn) => { fn(CS(), look()); cst = null; N.draw(); };
		T.condDist = (t) => { CS().setDistance(t); cst = null; N.list(); };
		const look = () => { const key = T.S.plan.join() + '|' + T.stamp; if (!cst || cst.key !== key) { cst = { key: key, v: CS().view() }; cst.dist = cst.v.axes.find((a) => a.distance); cst.any = cst.v.axes.some((a) => a.picked) || !!(cst.dist && cst.dist.distance.text.trim()); } return cst; };
		/** 名前と条件に合うスキル。条件が無いときは、今の画面で別のボタンから足す緑のスキルも出す */
		T.addList = () => {
			const c = T.core, k = look(), q = T.U.q.trim(), hit = new Set(k.v.rows.filter((r) => k.any || q || r.blocked !== 'レース条件不一致').map((r) => r.id)), F = {}, low = k.v.low && k.v.low.on, pos = k.v.position && k.v.position.on;
			k.v.axes.forEach((a) => { const L = a.options.filter((o) => o.on && !(a.key === 'effect' && o.value === GREEN)).map((o) => o.value); if (L.length) F[a.key] = c.expandMergedValues(c.TAG_AXES.find((x) => x.key === a.key), L); });
			const rest = (id) => (k.any ? T.S.plan.includes(id) && c.matchesFilters(c.findSkill(id), F) : (q || T.S.plan.includes(id) || T.D.fits(id)) && (!low || !T.X.isLowEffectSkill(id)) && (!pos || !T.X.isPositionSkill(id)));
			// 「パッシブ」を選んだとき：緑スキルは効果タイプ以外の条件で見る。ほかの効果も選んであれば、どちらかに当たるもの
			const G = new Set(green ? c.getPoolExcludedSkills().map((x) => x.id) : []), F2 = Object.assign({}, F, { effect: [] }), far = green && k.dist ? c.evaluateTargetDistance(k.dist.distance.text, F.distance || []) : null, goal = far && far.state === 'ok' ? far : undefined, other = (id) => hit.has(id) || rest(id);
			const pass = (id) => (!green ? other(id) : G.has(id) ? c.matchesFilters(c.findSkill(id), F2, goal) && (!low || !T.X.isLowEffectSkill(id)) : !!F.effect && other(id));
			const extra = new Set(k.v.rows.map((r) => r.id).concat([...G]).filter((id) => !T.pool.includes(id)));
			return (extra.size ? c.taggedSkillPool().map((x) => x.id).filter((id) => extra.has(id) || T.pool.includes(id)) : T.pool).filter((id) => (!q || tag(id).n.includes(q)) && pass(id));
		};
		/** 足せない理由（今の画面と同じ）。足せるなら '' */
		T.blockOf = (id) => T.bridge.sets.ops.blockedReasonOf(id, 'filter');
		/** まとめて足せるもの */
		T.addable = () => T.addList().filter((id) => !T.blockOf(id));
		const addSum = () => { const n = T.addable().length, on = n > 0 && !!(look().any || T.U.q.trim()); return { n: n, foot: `<button type="button" class="u-btn s p" data-a="addall"${on ? '' : ' disabled'}>${n}種をまとめて追加</button><span class="sp"></span><button type="button" class="u-btn s" data-a="impset"${T.Shots && T.Shots.busy() ? ' disabled' : ''}>${I('camera')}スクショで追加</button><button type="button" class="u-btn s" data-a="paste">貼り付け</button>` }; };
		function addPanel() {
			const s = addSum(), k = look(), v = k.v, A = v.axes.find((a) => a.key === T.U.cax), tick = (a, o) => (o ? `<button type="button" class="cf-low" role="checkbox" aria-checked="${o.on}" data-a="${a}"><span class="u-check" aria-checked="${o.on}"><i>${I('check')}</i></span>${esc(o.label)}</button>` : '');
			return { title: 'スキルを追加', body: `<input class="u-input" id="us-q" data-c="q" placeholder="スキル名で検索" value="${esc(T.U.q)}"><div class="cf-t">${v.axes.map((a) => `<button type="button" class="${a === A ? 'on' : ''}" aria-expanded="${a === A}" data-a="cax" data-v="${a.key}">${esc(a.label)}${a.picked ? `<b>${a.picked}</b>` : ''}</button>`).join('')}</div>` +
				(A ? `<div class="u-chips">${A.options.map((o) => chip('cfo', o.value, o.on, esc(o.label))).join('')}</div>${A.distance ? `<label class="cf-d">目標のレースの距離<input class="u-input" id="us-dist" data-c="dist" inputmode="numeric" autocomplete="off" placeholder="例: 2400" value="${esc(A.distance.text)}">m</label><p class="cf-e" id="us-diste" role="alert">${esc(A.distance.message || '')}</p>` : ''}` : '') +
				`<div class="cf-r">${tick('clow', v.low)}${tick('cpos', v.position)}<span class="sp"></span>${k.any ? '<button type="button" class="u-btn s" data-a="cfx">条件をリセット</button>' : ''}<b id="us-addn">${s.n}種</b></div>${T.Shots ? T.Shots.status() : ''}<div id="us-list"></div>`, foot: s.foot };
		}

		const KIND = {
			card: (p) => pickPanel(p), uma: (p) => pickPanel(p), fcard: (p) => pickPanel(p),
			mem: () => ({ title: 'シナリオ ' + ((T.D.members.find((m) => m.key === 'scenario') || {}).shortLabel || ''), body: events('scenario') + skList('scenario') }),
			pick: (p) => picker(p),
			evo: evoPanel,
			add: addPanel,
			paste: (p) => ({ title: 'リストを貼り付けて追加', body: `<textarea class="u-input" id="us-ptx" style="height:var(--input-paste-h);padding:var(--input-paste-pad)" placeholder="スキル名を1行に1つ">${esc(p.text || '')}</textarea>${p.rows ? pasteRows(p) : ''}`, foot: p.rows ? `<span class="lab">${p.pick.size}種</span><span class="sp"></span><button type="button" class="u-btn" data-a="pastechk">読み直す</button><button type="button" class="u-btn p" data-a="pasteok"${p.pick.size ? '' : ' disabled'}>追加</button>` : '<button type="button" class="u-btn p" data-a="pastechk">確かめる</button>' }),
			shot: () => T.Shots.panel(),
			sty: (p) => styPanel(p), out: (p) => ({ title: 'オススメサポ', body: p.html || '<p class="lab">計算中…</p>', foot: p.foot, wide: V.showRank, two: true }),
			rec: () => { requestAnimationFrame(T.Rec.fit); return { title: 'オススメサポ', body: T.Rec.body(), foot: T.Rec.foot(), wide: true, two: true }; },
			rk: (p) => ({ title: 'オススメの組', body: p.html || '<p class="lab">計算中…</p>', foot: p.foot, wide: true }),
			ncl: (p) => {
				const D = T.D, L = p.v === 'bad' ? D.bad : D.rows.filter((r) => r.off).map((r) => r.id);
				return { title: { bad: 'このレースで効かない', offl: '取得しない' }[p.v], body: L.map((id) => `<div class="u-listitem${T.rk(id)}"><span class="tx"><b data-sk="${esc(id)}">${esc(tag(id).n)}</b></span>${p.v === 'offl' ? `<button type="button" class="u-btn s" data-a="off" data-v="${esc(id)}">取得する</button>` : ''}</div>`).join('') || 'なし', foot: p.v === 'offl' && L.length ? '<button type="button" class="u-btn s" data-a="offall">すべて取得に戻す</button>' : '' };
			},
			par: (p) => T.Par.panel(p), pdet: (p) => T.Par.panel(p)
		};

		/* ---- 選ぶ一覧の並べ替え。因子周回は因子周回のスキルの数、ほかは有効スキルのPt合計の多い順 ---- */
		const sortKey = (t) => (t === 'fcard' ? 'plan' : 'pt');
		const sortBtn = (t) => { const on = T.X.pickSortOf(sortKey(t)); return `<button type="button" class="u-btn s us-sort" data-a="psort" data-v="${sortKey(t)}" aria-pressed="${on}">${t === 'fcard' ? 'ほしいスキルの数' : '有効スキルのPt合計'}<span aria-hidden="true">${on ? '▼' : '⇅'}</span></button>`; };
		let sums = { key: '', map: new Map() };
		/** 候補だけを持つ本育成の合計。同じ編成の間は覚えておく */
		const sumOf = (isU, id) => {
			const key = JSON.stringify(T.roster) + (T.X.skillPtData.rules ? 1 : 0);
			if (sums.key !== key) sums = { key: key, map: new Map() };
			if (!sums.map.has(id)) sums.map.set(id, T.X.candidatePtOf(T.roster, isU, id));
			return sums.map.get(id);
		};
		/** 数字の2段（上＝合計、下＝差分か理由）。右端は数字でそろえ、閉じかっこだけを外に出す */
		const numCell = (sum, low, close) => `<b>${sum === null ? '' : V.fmt(sum)}</b><small>${low}</small>${close ? '<i aria-hidden="true">）</i>' : ''}`;
		function pickPanel(p) {
			const isU = p.t === 'uma', S = T.S, cur = isU ? T.uma(S.uma) : T.card((p.t === 'card' ? S.cards : S.fcards)[p.i]), list = p.list || !cur, k = isU ? 0 : p.i + 1;
			const title = cur ? `[${cur.title}]${cur.charaName}` : isU ? '育成ウマ娘を選ぶ' : p.t === 'card' ? 'サポートカードを選ぶ' : 'サポートカードを選ぶ';
			let body = cur ? V.seg('plist', [[0, p.t === 'fcard' ? '得られるスキル' : 'イベント・スキル'], [1, '入れ替える']], list ? 1 : 0, '表示') + '<div style="height:var(--panel-space-row)"></div>' : '';
			if (list) body += `<input class="u-input" id="us-q" data-c="q" placeholder="${isU ? 'ウマ娘' : 'サポートカード'}名で検索" value="${esc(T.U.q)}">${isU ? '' : `<div class="u-chips">${V.TYN.map((n, i) => chip('type', i, T.U.type === i, (i ? V.typeImg(i) : '') + n)).join('')}</div>`}<div class="lab" style="margin:6px 0 2px;display:flex;justify-content:space-between"><span id="us-cn"></span>${sortBtn(p.t)}</div><div id="us-list"></div>`;
			else if (p.t === 'fcard') body += factorCard(p.i);
			else body += events(k) + skList(k);
			if (isU) body += '<p class="lab" style="white-space:normal">★3・覚醒レベル最大として扱います。</p>';
			return { title: title, body: body, foot: cur ? '<button type="button" class="u-btn" data-a="unset">外す</button>' : '' };
		}
		/** 因子周回のサポカ1枚。選択肢は、そのカードを本育成に入れたときと同じ決まりで選んだもの */
		function factorCard(i) {
			const ro = JSON.parse(JSON.stringify(T.roster)), S = T.S;
			ro.cardIds = S.fcards.slice();
			const res = T.X.rosterSkillResultOf(ro), k = i + 1, lv = new Map();
			res.sources.filter((s) => s.memberKey === k).forEach((s) => { const x = lv.get(s.skillId) || new Set(); x.add(s.kind === 'hint' ? 'ヒント' : 'Lv' + (s.hintLevel == null ? '?' : s.hintLevel)); lv.set(s.skillId, x); });
			const f = T.facOf(S.fcards[i]), row = (r) => { const id = r.raw, L = [...(lv.get(id) || [])]; return `<div class="u-listitem${T.rk(id)}" style="min-height:var(--list-detail-h);padding:var(--list-detail-pad)">${V.eg(tag(id).ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(id)}">${esc(tag(id).n)}</b></span><span class="lab">${S.plan.includes(id) ? '計画にある' : ''}</span><span class="d">${L.join('・')}</span></div>`; };
			return events(k, res) + nHead(f.cnt.length, f.cnt.reduce((a, r) => a + r.pt, 0), '＋') + f.cnt.map(row).join('') + unBox(f.un);
		}
		const suggest = (id, on, dis, right, a) => { const t = tag(id); return `<button type="button" class="u-listitem ${dis ? 'no' : ''}${T.rk(id)}" style="min-height:var(--list-suggest-h);padding:var(--list-suggest-pad)" role="checkbox" aria-checked="${!!on}"${dis ? ' disabled' : ''} data-a="${a}" data-v="${esc(id)}"><span class="u-check" aria-checked="${!!on}"><i>${I('check')}</i></span>${V.eg(t.ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(id)}">${esc(t.n)}</b></span><span class="lab">${right}</span><span class="d" style="min-width:var(--list-num-w)">${dis ? '' : T.PT.get(id) || ''}</span></button>`; };
		function styPanel(p) {
			const st = V.STY.find((s) => s[0] === T.S.style), title = '脚質オススメ' + (st ? '：' + st[1] : '');
			if (!p.plan) return { title: title, body: '<p class="lab">読み込み中…</p>' };
			if (!p.plan.ok) return { title: title, body: `<p class="lab">${esc(p.plan.message)}</p>` };
			return { title: title, body: p.plan.sections.map((s) => (s.rows.length ? `<div class="u-subtitle">${esc(s.label)}</div>${s.note ? `<p class="lab" style="white-space:normal;margin:0 0 4px">${esc(V.words(s.note))}</p>` : ''}${s.rows.map((r) => suggest(r.id, !r.gray && p.pick.has(r.id), r.gray, esc(r.gray ? V.words(r.reasonText) : T.M.whereOf(tag(r.id))), 'spick')).join('')}` : '')).join('') || '<p class="lab">追加できるスキルはありません</p>', foot: `<span class="lab">${p.pick.size}種</span><span class="sp"></span><button type="button" class="u-btn p" data-a="sadd"${p.pick.size ? '' : ' disabled'}>追加</button>` };
		}
		/** 貼り付けた文の読み取り。似た名前の候補は、利用者が選んだものだけを足す */
		const pasteBlock = (id) => T.bridge.sets.ops.blockedReasonOf(id, 'paste');
		function pasteRows(p) {
			[...p.pick].forEach((id) => { if (pasteBlock(id)) p.pick.delete(id); });
			const err = p.rows.filter((r) => r.kind === 'error'), ask = p.rows.filter((r) => r.kind === 'none' || r.kind === 'review'), ok = p.rows.filter((r) => r.kind === 'exact' && r.matchedId);
			const item = (id) => { const why = pasteBlock(id); return suggest(id, p.pick.has(id), !!why, why || T.M.whereOf(tag(id)), 'ppick'); };
			return (ok.length ? `<div class="u-subtitle">見つかったスキル ${ok.length}種</div>${ok.map((r) => item(r.matchedId)).join('')}` : '') +
				ask.map((r) => {
					const i = p.rows.indexOf(r), L = [...new Set((r.found ? [r.found] : []).concat((r.candidates || []).map((c) => (typeof c === 'string' ? c : c.id || c.skillId))))];
					return `<div class="us-ask"><div class="u-subtitle"><span class="tx">「${esc(r.raw)}」${r.found ? '' : L.length ? 'に近いスキル' : 'は見つかりません'}</span><button type="button" class="u-btn s" data-a="pfind" data-v="${i}" aria-expanded="${p.find === r}">入力して探す</button><button type="button" class="u-btn s" data-a="pskip" data-v="${i}">無視する</button></div>` +
						(p.find === r ? `<input class="u-input" id="us-pf" placeholder="スキル名で検索" aria-label="「${esc(r.raw)}」のスキル名" autocomplete="off" value="${esc(p.word || '')}"><div id="us-pfl">${foundRows(p.word)}</div>` : '') + L.map(item).join('') + '</div>';
				}).join('') +
				(err.length ? `<div class="u-subtitle">読めない行 ${err.length}件</div>${err.map((r) => `<div class="u-listitem"><span class="tx"><b>${esc(r.raw)}</b>${r.reason ? `<small>${esc(r.reason)}</small>` : ''}</span></div>`).join('')}` : '');
		}
		/** 「入力して探す」の結果。収録の名前の範囲は、今の画面の貼り付けと同じ */
		function foundRows(word) {
			const f = T.core.findSkillsByNameFragment(word || '', { searchableOnly: true });
			return !f.query ? '' : f.hits.map((h) => { const why = pasteBlock(h.id); return suggest(h.id, false, !!why, why || T.M.whereOf(tag(h.id)), 'pset'); }).join('') + (f.more ? `<p class="lab">ほか ${f.more}件</p>` : '') || '<p class="lab">一致するスキルがありません</p>';
		}
		/* 貼り付けの欄だけの動き。スマホ版も同じ欄を使うので、ここで受ける */
		const bound = new WeakSet();
		function bindPaste(el) {
			if (bound.has(el)) return;
			bound.add(el);
			el.addEventListener('click', (e) => {
				const b = e.target.closest('[data-a="psort"]');
				if (!b) return;
				T.X.setPickSort(b.dataset.v, !T.X.pickSortOf(b.dataset.v));
				N.draw();
				const again = el.querySelector('[data-a="psort"]'), body = el.querySelector('.u-panelbody');
				if (again) again.focus({ preventScroll: true });
				if (body) body.scrollTop = 0;
			});
			const at = () => (T.U.panel && T.U.panel.t === 'paste' && T.U.panel.rows ? T.U.panel : null);
			/** その行で選んだものを外す（ほかの行でも挙がっているものは残す） */
			const drop = (p, r) => { const ids = (o) => [o.matchedId, o.found].concat((o.candidates || []).map((c) => c.id || c)), keep = new Set(p.rows.filter((o) => o !== r).flatMap(ids)); ids(r).forEach((id) => { if (!keep.has(id)) p.pick.delete(id); }); };
			el.addEventListener('click', (e) => {
				const p = at(), b = p && e.target.closest('[data-a="pfind"],[data-a="pskip"],[data-a="pset"]');
				if (!b || b.disabled) return;
				const r = p.rows[+b.dataset.v], a = b.dataset.a;
				p.text = T.$('#us-ptx').value;
				if (a === 'pfind') { p.find = p.find === r ? null : r; p.word = ''; } else if (a === 'pskip') { drop(p, r); p.rows.splice(p.rows.indexOf(r), 1); if (p.find === r) p.find = null; } else { drop(p, p.find); p.find.found = b.dataset.v; p.pick.add(b.dataset.v); p.find = null; }
				N.draw();
				const i = T.$('#us-pf');
				if (i) i.focus({ preventScroll: true });
			});
			el.addEventListener('input', (e) => { const p = at(); if (p && e.target.id === 'us-pf') { p.word = e.target.value; T.$('#us-pfl').innerHTML = foundRows(p.word); } });
		}


		let job = 0, last = '';
		N.draw = function () {
			const p = T.U.panel, el = T.$('#us-pan');
			job++;
			const o = p && KIND[p.t](p);
			if (!o) { T.U.panel = null; el.innerHTML = ''; last = ''; return; }
			const key = [p.t, p.i, p.v, p.list].join(), old = el.querySelector('.u-panelbody'), keep = old && key === last ? old.scrollTop : 0;
			last = key;
			const act = T.root.activeElement, wasQ = act && act.id === 'us-q', at = wasQ ? act.selectionStart : 0;
			el.innerHTML = frame(o, V.zoneOf(p), p);
			const ti = el.querySelector('.u-panelhead h2 span:last-child'), hw = ti && UmaPc.rect(ti.parentElement).right - UmaPc.rect(ti).left;
			if (T.U.side && ti) { ti.style.cssText = 'display:inline-block;flex:none;transform-origin:0 50%'; T.View.squeeze(ti, hw, .72); }
			bindPaste(el);
			N.list();
			const body = el.querySelector('.u-panelbody'), to = p.to && [...body.querySelectorAll('[data-ev]')].find((x) => (p.to.k ? x.dataset.ev === p.to.k : x.dataset.m === p.to.m));
			if (to) {
				// 後ろのほうの見出しも一番上まで送れるように、足りない分だけ下を空ける（描き直しても位置が動かない）
				const top = UmaPc.rect(to).top - UmaPc.rect(body).top, lack = Math.ceil(top + body.clientHeight - body.scrollHeight);
				if (lack > 0) body.insertAdjacentHTML('beforeend', `<div style="height:${lack}px"></div>`);
				body.scrollTop = p.went ? keep : top;
				if (!p.went && p.to.focus) to.querySelector('button').focus({ preventScroll: true });
				p.went = true;
			} else body.scrollTop = keep;
			const q = T.$('#us-q');
			if (q && wasQ) { q.focus({ preventScroll: true }); q.setSelectionRange(at, at); }
		};
		/** 検索の一覧だけを描く。差は少しずつ計算する */
		N.list = function () {
			const el = T.$('#us-list'), p = T.U.panel, S = T.S, U = T.U;
			if (!el || !p) return;
			const my = ++job, q = U.q.trim();
			if (p.t === 'add') {
				const all = T.addList(), sum = addSum(), foot = T.$('#us-pan .u-panelfoot'), num = T.$('#us-addn'), err = T.$('#us-diste');
				if (err) err.textContent = look().dist.distance.message || '';
				if (num) num.textContent = sum.n + '種';
				if (foot && foot.innerHTML !== sum.foot) foot.innerHTML = sum.foot;
				el.innerHTML = all.slice(0, U.lim + 100).map((id) => { const t = tag(id), on = S.plan.includes(id), why = on ? '' : T.blockOf(id), bad = !!why; return `<button type="button" class="u-listitem ${bad ? 'no' : ''}${T.rk(id)}" style="min-height:var(--list-add-h);padding:var(--list-add-pad)" role="checkbox" aria-checked="${on}" ${bad && why !== 'レース条件不一致' ? 'disabled ' : ''}data-a="${bad ? 'nofit' : 'plan'}" data-v="${esc(id)}"><span class="u-check" aria-checked="${on}"><i>${I('check')}</i></span>${V.eg(t.ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(id)}">${esc(t.n)}</b></span><span class="lab">${why || T.M.whereOf(t)}</span><span class="d" style="min-width:var(--list-num-w)">${T.PT.get(id) || ''}</span></button>`; }).join('') + (all.length > U.lim + 100 ? '<button type="button" class="u-btn s" data-a="more" style="margin:var(--panel-more-mt) auto">もっと見る</button>' : '') || '<p class="lab">見つかりません</p>';
				return;
			}
			const isU = p.t === 'uma', ids = p.t === 'fcard' ? S.fcards : S.cards;
			const all = (isU ? T.umas : T.cards).filter((c) => (!q || c.charaName.includes(q) || c.title.includes(q)) && (isU || ((!U.type || c.typeOrder === U.type) && (c.rarity === 'SSR' || q))));
			const planN = (id) => { const set = T.cardSkills(id); return S.plan.filter((x) => set.has(x)).length; };
			if (T.X.pickSortOf(sortKey(p.t))) {
				const of = new Map(all.map((c) => [c.id, p.t === 'fcard' ? planN(c.id) : sumOf(isU, c.id)]));
				const v = (c) => (of.get(c.id) === null ? -1 : of.get(c.id));
				all.sort((a, b) => v(b) - v(a));
			}
			const L = all.slice(0, U.lim);
			T.$('#us-cn').textContent = `${all.length}件${all.length > L.length ? `のうち${L.length}件` : ''}`;
			el.innerHTML = L.map((c) => { const main = p.t === 'fcard' && !S.noPlan && ids.indexOf(c.id) < 0 && S.cards.includes(c.id), inn = main || (isU ? S.uma === c.id : ids.includes(c.id)); return `<button type="button" class="u-listitem ${inn && !main ? 'cur' : ''}"${inn ? ' disabled' : ''} data-a="${isU ? 'setu' : 'setc'}" data-v="${esc(c.id)}">${isU ? V.umaImg(c.charaName, 28) : V.typeImg(c.typeOrder)}<span class="tx"><small>${isU || c.rarity === 'SSR' ? '' : c.rarity + ' '}[${esc(c.title)}]${soon(c) ? `<i class="soon">${soon(c)}</i>` : ''}</small><b>${esc(c.charaName)}</b></span>${p.t === 'fcard' ? `<span class="d" data-d="${esc(c.id)}">${inn ? '<span class="lab">編成中</span>' : '…'}</span>` : `<span class="d us-num" data-d="${esc(c.id)}">${numCell(sumOf(isU, c.id), inn ? '編成中' : '…', false)}</span>`}</button>`; }).join('') + (all.length > L.length ? '<button type="button" class="u-btn s" data-a="more" style="margin:var(--panel-more-mt) auto">もっと見る</button>' : '');
			const todo = L.filter((c) => !(isU ? S.uma === c.id : ids.includes(c.id) || (p.t === 'fcard' && !S.noPlan && S.cards.includes(c.id))));
			const step = () => {
				if (my !== job) return;
				const t0 = performance.now();
				while (todo.length && performance.now() - t0 < 24) {
					const c = todo.shift(), e = el.querySelector(`[data-d="${c.id}"]`);
					if (!e) continue;
					if (p.t === 'fcard') { e.textContent = planN(c.id) + '種'; continue; }
					const d = T.swapDiff(isU ? { uma: c.id } : { i: p.i, card: c.id }), diff = typeof d === 'number';
					e.innerHTML = numCell(sumOf(isU, c.id), d === null ? '' : diff ? '（' + (d ? sgn(d) : '±0') : d, diff);
				}
				if (todo.length) setTimeout(step, 0);
			};
			setTimeout(step, 0);
		};

		/** 本育成にもあるスキルを因子にすると安くなるときの、差の出どころ */
		function overlapText(id) {
			const x = T.D.over.get(id), lv = (L) => (L && L.length ? 'ヒントLv' + Math.max(...L.map((p) => p.hintLevel || 0)) : '');
			if (!x || !(x.pt < 0) || typeof x.rosterPt !== 'number' || typeof x.factorPt !== 'number') return '';
			return `<dt>差</dt><dd>本育成 ${lv(x.rosterParts)} (${V.fmt(x.rosterPt)} Pt) → 因子周回 ${lv(x.factorParts)} (${V.fmt(x.factorPt)} Pt) = −${V.fmt(-x.pt)} Pt</dd>`;
		}
		/** 小窓の「系列」の行（無ければ ''） */
		function seriesText(id) {
			const ser = T.core.skillSeries(id);
			if (!ser) return '';
			const nm = (x) => esc(T.nameOf(x));
			return `<dt>系列</dt><dd>${ser.back.map(nm).concat(`<b>${nm(id)}</b>`, ser.fwd.map((g) => g.map(nm).join('／'))).join(' → ')}</dd>`;
		}
		/** スキルの小窓 */
		N.skill = function (id, src, at) {
			const D = T.D, f = D.fr.concat(D.gone).find((x) => x.raw === id), r = D.rows.find((x) => x.id === id), row = src === 'f' ? f : src === 'r' ? r : r || f, up = (row && row.shown) || id, t = tag(up), ev = D.evo.get(id), base = T.M.ptRow(up);
			const nm = (k) => (k === 0 ? '育成ウマ娘' : (D.members.find((m) => m.key === k) || {}).shortLabel || k), from = D.res.sources.filter((s) => s.skillId === id || s.skillId === up);
			const white = T.PT.has(id), circ = T.M.circleUpOf(id), canR = r && r.circle, canF = f && T.bridge.sets.getFactorCircles().candidates.some((c) => c[0] === id), keepR = (T.roster.keepCircleIds || []).includes(id), keepF = T.S.keep.includes(id);
			// ◎として数えている本育成の行は、基礎Ptも○と◎の合算（今の画面と同じ）
			const combo = row && row === r && up !== id && !ev && !row.off ? T.core.circleComboOf(D.pt, id, up) : null, basePt = combo ? combo.base : base && base.pt;
			T.pop(ev ? tag(ev).n : t.n, `<p style="white-space:pre-line">${esc((T.X.desc && (T.X.desc.get(ev || up) || T.X.desc.get(id))) || '')}</p><dl><dt>種類</dt><dd>${{ ' k-gold': '<span class="sn k-gold">金スキル</span>・', ' k-evo': '<span class="sn k-evo">進化スキル</span>・' }[T.rk(up, ev)] || (base && base.rarity === 'white' ? '白スキル・' : '')}${t.ef.map((e) => V.EFN[e]).join('・')}／${T.M.whereOf(t)}${ev ? `／${T.sn(up)}から進化` : ''}</dd><dt>Pt</dt><dd>${row && row.unpriced ? 'Pt 未収録' : `${row && !row.uniq && !row.own ? `${row.pt} Pt（` : ''}${basePt != null ? '基礎 ' + basePt : '未収録'}${row && row.lv != null ? '・ヒントLv' + row.lv : ''}${row && !row.uniq && !row.own ? '）' : ''}${combo ? '<br>リストのPtは○と◎の合算です' : ''}`}</dd>${seriesText(ev || id)}${from.length ? `<dt>本育成</dt><dd>${[...new Set(from.map((s) => esc(nm(s.memberKey)) + (s.hintLevel != null ? ' Lv' + s.hintLevel : s.kind === 'hint' ? ' 練習のヒント' : '') + (s.sure ? '' : '（選び方しだい）')))].join('<br>')}</dd>` : ''}${overlapText(id)}${white && T.P.length ? `<dt>因子</dt><dd>${UmaPc.umastar.listed(T).filter((p) => p.sum[id]).length}人の親が持つ</dd>` : ''}</dl><div class="row" style="flex-wrap:wrap;gap:6px">${r && !r.child ? `<button type="button" class="u-btn s" data-a="off" data-v="${esc(id)}">${r.off ? '取得する' : '取得しない'}</button>` : ''}${canR && circ ? `<button type="button" class="u-btn s" data-a="circr" data-v="${esc(id)}">本育成を${keepR ? '◎' : '○'}にする</button>` : ''}${canF && circ ? `<button type="button" class="u-btn s" data-a="circf" data-v="${esc(id)}">因子周回を${keepF ? '◎' : '○'}にする</button>` : ''}${white ? `<button type="button" class="u-btn s" data-a="plan" data-v="${esc(id)}">${T.S.plan.includes(id) ? '因子周回から外す' : '因子周回に足す'}</button>` : ''}</div>`, undefined, at);
		};
		return N;
	};
})();
