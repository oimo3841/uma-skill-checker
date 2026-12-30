/* js/pc/umastar/panel.js — 右の欄（カード・育成ウマ娘・進化・スキルを足す・脚質オススメ・貼り付け・数えていないスキル）と、スキルの小窓 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, sgn = V.sgn, I = (n) => UmaPc.icon(n);

	V.makePanel = function (T) {
		const N = {}, tag = (id) => T.M.tagOf(id), oneLine = (id) => esc(((T.X.desc && T.X.desc.get(id)) || '').replace(/\n/g, ' '));
		const chip = (a, v, on, body) => `<button type="button" class="u-chip" data-a="${a}" data-v="${v}" aria-pressed="${!!on}">${body}</button>`;
		const frame = (o, z, t) => `<div class="u-panel u-paper z-${z}${t === 'par' || t === 'pdet' ? ' low' : ''}${o.wide ? ' wide' : ''}" role="region" aria-label="${V.zoneName[z]} ${esc(o.title)}"><div class="u-panelhead">${V.zoneChip(z)}<h2>${o.mark || ''} ${esc(o.title)}</h2><button type="button" class="x" data-a="close" aria-label="閉じる">${I('close')}</button></div><div class="u-panelbody">${o.body}</div>${o.foot ? `<div class="u-panelfoot">${o.foot}</div>` : ''}</div>`;
		const lv = (s) => esc(s.name || T.nameOf(s.skillId)) + (s.hintLevel != null ? ' Lv' + s.hintLevel : '');
		const skills = (L) => (L || []).map(lv).join('・') || '（スキルなし）';
		const evName = (e) => esc(e.eventName || e.name || (e.kind === 'event' ? '連続イベント ' + (e.step || '') : e.kind === 'commonEvent' ? '共通イベント' : 'イベント')) + (e.when ? `<small>（${esc(e.when)}）</small>` : '');
		const radio = (a, k, v, on, body, dis) => `<button type="button" role="radio" aria-checked="${!!on}" data-a="${a}" data-k="${esc(k)}" data-v="${esc(v)}"${dis ? ' disabled' : ''}><span class="u-radio"></span><span>${body}</span></button>`;
		N.radio = radio; N.evName = evName; N.skills = skills;

		/** イベントの選択肢・結果・条件つきの取得 */
		function events(k) {
			const r = T.D.res, mine = (L) => (L || []).filter((e) => e.memberKey === k);
			const ch = mine(r.events).map((e) => `<div class="u-choice" role="radiogroup"><h4>${e.pending ? '<span class="u-typebadge" style="--tb:var(--color-short);--tt:var(--color-surface);--tl:var(--color-short)" title="未選択">!</span>' : ''}<span>${evName(e)}</span></h4>${e.choices.map((c) => radio('evc', e.eventKey, c.index, e.chosen === c.index, (c.label ? `<b>${esc(c.label)}</b> ` : '') + skills(c.skills))).join('')}</div>`);
			const rs = mine(r.resultEvents).map((e) => `<div class="u-choice" role="radiogroup"><h4><span>${evName(e)}の結果</span></h4>${Array.from({ length: e.count }, (x, i) => { const c = e.multi ? (mine(r.events).find((q) => q.eventKey === e.eventKey) || {}).chosen : 0, L = (e.byChoice[c == null ? 0 : c] || e.byChoice.find(Boolean) || [])[i]; return radio('evr', e.eventKey, i, e.pos === i, `結果${i + 1}：${skills(L)}`); }).join('')}</div>`);
			const ac = mine(r.acquireEvents).map((e) => `<div class="u-choice" role="radiogroup"><h4><span>${evName(e)}</span></h4>${e.options.map((o, i) => radio('eva', e.eventKey, i, e.stage === i, (o.label ? `<b>${esc(o.label)}</b> ` : '') + skills(o.skills))).join('')}${radio('eva', e.eventKey, '', e.stage === null, '取得しない')}</div>`);
			return ch.concat(rs, ac).join('');
		}
		const skList = (k) => `<div class="u-subtitle">得られるスキル</div>` + (T.D.rows.filter((r) => r.m[k] !== undefined).map((r) => `<button type="button" class="u-listitem" style="min-height:var(--list-skills-h);padding:var(--list-skills-pad) var(--list-skills-pad-x)" data-a="sk" data-v="${r.id}" data-src="r">${V.eg(r.ef)}<span class="tx"><b style="font-weight:600">${esc(r.n)}</b></span><span class="lab">${V.PHN[r.ph]}</span><span class="d" style="min-width:var(--list-skills-num-w)">${r.uniq ? '—' : r.off ? '' : r.pt}</span></button>`).join('') || '<p class="lab">なし</p>');

		const KIND = {
			card: (p) => pickPanel(p), uma: (p) => pickPanel(p), fcard: (p) => pickPanel(p),
			mem: () => ({ title: 'シナリオ ' + ((T.D.members.find((m) => m.key === 'scenario') || {}).shortLabel || ''), body: events('scenario') + skList('scenario') }),
			evo: () => {
				const pl = T.D.evoPlan;
				if (!pl) return { title: '進化スキル', body: '<p class="lab">なし</p>' };
				const E = pl.a.map((x) => [x, '衣装']).concat(pl.b.entries.map((x) => [x, 'シナリオ']));
				return { title: `進化スキル ${pl.count.a + pl.count.b}／${pl.count.max}`, body: E.map(([x, l]) => `<div class="u-choice" role="radiogroup"><h4>${l}：${esc(tag(x.baseId).n)}</h4>${x.targets.map((t) => radio('evs', x.baseId, t.id, x.choice === t.id, `<b>${esc(tag(t.id).n)}</b>${t.fit === 'no' ? '（条件に合いません）' : ''}<br><small>${oneLine(t.id)}</small>`, t.fit === 'no')).join('')}${radio('evs', x.baseId, 'none', x.choice === 'none', '進化しない')}</div>`).join('') || '<p class="lab">進化できるスキルがありません</p>' };
			},
			add: () => ({ title: 'スキルを足す', body: `<input class="u-input" id="us-q" data-c="q" placeholder="スキル名で検索" value="${esc(T.U.q)}"><div class="u-chips">${V.PHN.map((n, i) => chip('flt', 'p' + i, T.U.flt === 'p' + i, n)).join('')}${V.EFO.map((e) => chip('flt', e, T.U.flt === e, V.eg(e) + V.EFN[e])).join('')}</div><div id="us-list"></div>`, foot: `<button type="button" class="u-btn s" data-a="impset">${I('camera')}スクショで追加</button><button type="button" class="u-btn s" data-a="paste">リストを貼り付け</button>` }),
			paste: (p) => ({ title: 'リストを貼り付けて追加', body: `<textarea class="u-input" id="us-ptx" style="height:var(--input-paste-h);padding:var(--input-paste-pad)" placeholder="スキル名を1行に1つ">${esc(p.text || '')}</textarea>${p.rows ? pasteRows(p) : ''}`, foot: p.rows ? `<span class="lab">${p.pick.size}種</span><span class="sp"></span><button type="button" class="u-btn" data-a="pastechk">読み直す</button><button type="button" class="u-btn p" data-a="pasteok"${p.pick.size ? '' : ' disabled'}>追加する</button>` : '<button type="button" class="u-btn p" data-a="pastechk">確かめる</button>' }),
			sty: (p) => styPanel(p), out: (p) => ({ title: 'オススメサポ', body: p.html || '<p class="lab">計算中…</p>', foot: p.foot, wide: true }),
			rk: (p) => ({ title: 'オススメの組', body: p.html || '<p class="lab">計算中…</p>', foot: p.foot, wide: true }),
			ncl: (p) => {
				const D = T.D, L = p.v === 'maybe' ? D.maybe : p.v === 'bad' ? D.bad : D.rows.filter((r) => r.off).map((r) => r.id);
				return { title: { maybe: 'イベントの選び方しだい', bad: 'このレースで効かない', offl: '取得しない' }[p.v], body: L.map((id) => `<div class="u-listitem"><span class="tx"><b>${esc(tag(id).n)}</b><small>${oneLine(id)}</small></span>${p.v === 'offl' ? `<button type="button" class="u-btn s" data-a="off" data-v="${id}">取得する</button>` : ''}</div>`).join('') || 'なし', foot: p.v === 'offl' && L.length ? '<button type="button" class="u-btn s" data-a="offall">すべて取得に戻す</button>' : '' };
			},
			par: (p) => T.Par.panel(p), pdet: (p) => T.Par.panel(p)
		};

		function pickPanel(p) {
			const isU = p.t === 'uma', S = T.S, cur = isU ? T.uma(S.uma) : T.card((p.t === 'card' ? S.cards : S.fcards)[p.i]), list = p.list || !cur, k = isU ? 0 : p.i + 1;
			const title = cur ? `[${cur.title}]${cur.charaName}` : isU ? '育成ウマ娘を選ぶ' : p.t === 'card' ? 'サポートカードを選ぶ' : 'サポートカードを選ぶ';
			let body = cur ? V.seg('plist', [[0, p.t === 'fcard' ? '得られるスキル' : 'イベント・スキル'], [1, '入れ替える']], list ? 1 : 0, '表示') + '<div style="height:var(--panel-space-row)"></div>' : '';
			if (list) body += `<input class="u-input" id="us-q" data-c="q" placeholder="${isU ? 'ウマ娘' : 'サポートカード'}名で検索" value="${esc(T.U.q)}">${isU ? '' : `<div class="u-chips">${V.TYN.map((n, i) => chip('type', i, T.U.type === i, (i ? V.typeImg(i) : '') + n)).join('')}</div>`}<div class="lab" style="margin:6px 0 2px;display:flex;justify-content:space-between"><span id="us-cn"></span><span>${p.t === 'fcard' ? '計画に当たる数' : '入れたときの合計の差'}</span></div><div id="us-list"></div>`;
			else if (p.t === 'fcard') body += [...T.cardSkills(S.fcards[p.i])].map((id) => `<div class="u-listitem" style="min-height:var(--list-detail-h);padding:var(--list-detail-pad)">${V.eg(tag(id).ef)}<span class="tx"><b style="font-weight:600">${esc(tag(id).n)}</b></span><span class="lab">${S.plan.includes(id) ? '計画にある' : ''}</span></div>`).join('');
			else body += events(k) + skList(k);
			return { title: title, body: body, foot: cur ? '<button type="button" class="u-btn" data-a="unset">外す</button>' : '' };
		}
		const suggest = (id, on, dis, right, a) => { const t = tag(id); return `<button type="button" class="u-listitem ${dis ? 'no' : ''}" style="min-height:var(--list-suggest-h);padding:var(--list-suggest-pad)" role="checkbox" aria-checked="${!!on}"${dis ? ' disabled' : ''} data-a="${a}" data-v="${esc(id)}"><span class="u-check" aria-checked="${!!on}"><i>${I('check')}</i></span>${V.eg(t.ef)}<span class="tx"><b style="font-weight:600">${esc(t.n)}</b></span><span class="lab">${right}</span><span class="d" style="min-width:var(--list-num-w)">${dis ? '' : T.PT.get(id) || ''}</span></button>`; };
		function styPanel(p) {
			const st = V.STY.find((s) => s[0] === T.S.style), title = '脚質オススメ' + (st ? '：' + st[1] : '');
			if (!p.plan) return { title: title, body: '<p class="lab">読み込み中…</p>' };
			if (!p.plan.ok) return { title: title, body: `<p class="lab">${esc(p.plan.message)}</p>` };
			return { title: title, body: p.plan.sections.map((s) => (s.rows.length ? `<div class="u-subtitle">${esc(s.label)}</div>${s.note ? `<p class="lab" style="white-space:normal;margin:0 0 4px">${esc(s.note)}</p>` : ''}${s.rows.map((r) => suggest(r.id, !r.gray && p.pick.has(r.id), r.gray, esc(r.gray ? r.reasonText : V.PHN[tag(r.id).ph]), 'spick')).join('')}` : '')).join('') || '<p class="lab">追加できるスキルはありません</p>', foot: `<span class="lab">${p.pick.size}種</span><span class="sp"></span><button type="button" class="u-btn p" data-a="sadd"${p.pick.size ? '' : ' disabled'}>追加する</button>` };
		}
		/** 貼り付けた文の読み取り。似た名前の候補は、利用者が選んだものだけを足す */
		function pasteRows(p) {
			const ng = p.rows.filter((r) => r.kind === 'none' || r.kind === 'error'), rv = p.rows.filter((r) => r.kind === 'review'), ok = p.rows.filter((r) => r.kind === 'exact' && r.matchedId);
			const item = (id) => suggest(id, p.pick.has(id), T.S.plan.includes(id), T.S.plan.includes(id) ? '追加済み' : V.PHN[tag(id).ph], 'ppick');
			return (ok.length ? `<div class="u-subtitle">見つかったスキル ${ok.length}種</div>${ok.map((r) => item(r.matchedId)).join('')}` : '') +
				rv.map((r) => `<div class="u-subtitle">「${esc(r.raw)}」に近いスキル</div>${(r.candidates || []).map((c) => item(typeof c === 'string' ? c : c.id || c.skillId)).join('')}`).join('') +
				(ng.length ? `<div class="u-subtitle">見つからない ${ng.length}件</div>${ng.map((r) => `<div class="u-listitem"><span class="tx"><b>${esc(r.raw)}</b>${r.reason ? `<small>${esc(r.reason)}</small>` : ''}</span></div>`).join('')}` : '');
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
			el.innerHTML = frame(o, V.zoneOf(p), p.t);
			N.list();
			el.querySelector('.u-panelbody').scrollTop = keep;
			const q = T.$('#us-q');
			if (q && wasQ) { q.focus({ preventScroll: true }); q.setSelectionRange(at, at); }
		};
		/** 検索の一覧だけを描く。差は少しずつ計算する */
		N.list = function () {
			const el = T.$('#us-list'), p = T.U.panel, S = T.S, U = T.U;
			if (!el || !p) return;
			const my = ++job, q = U.q.trim();
			if (p.t === 'add') {
				const own = new Set(T.D.rows.map((r) => r.id)), all = T.pool.filter((id) => (!q || tag(id).n.includes(q)) && (!U.flt || (/^p\d$/.test(U.flt) ? tag(id).ph === +U.flt[1] : tag(id).ef.includes(U.flt))) && (q || T.D.fits(id)));
				el.innerHTML = all.slice(0, U.lim + 100).map((id) => { const t = tag(id), on = S.plan.includes(id), bad = !T.D.fits(id) && !on; return `<button type="button" class="u-listitem ${bad ? 'no' : ''}" style="min-height:var(--list-add-h);padding:var(--list-add-pad)" role="checkbox" aria-checked="${on}" data-a="${bad ? 'nofit' : 'plan'}" data-v="${id}"><span class="u-check" aria-checked="${on}"><i>${I('check')}</i></span>${V.eg(t.ef)}<span class="tx"><b style="font-weight:600">${esc(t.n)}</b></span><span class="lab">${bad ? '条件に合わない' : own.has(id) ? '本育成で取得' : V.PHN[t.ph]}</span><span class="d" style="min-width:var(--list-num-w)">${T.PT.get(id) || ''}</span></button>`; }).join('') + (all.length > U.lim + 100 ? '<button type="button" class="u-btn s" data-a="more" style="margin:var(--panel-more-mt) auto">もっと見る</button>' : '') || '<p class="lab">見つかりません</p>';
				return;
			}
			const isU = p.t === 'uma', ids = p.t === 'fcard' ? S.fcards : S.cards;
			const all = (isU ? T.umas : T.cards).filter((c) => (!q || c.charaName.includes(q) || c.title.includes(q)) && (isU || ((!U.type || c.typeOrder === U.type) && (c.rarity === 'SSR' || q))));
			const L = all.slice(0, U.lim);
			T.$('#us-cn').textContent = `${all.length}件${all.length > L.length ? `のうち${L.length}件` : ''}`;
			el.innerHTML = L.map((c) => { const inn = isU ? S.uma === c.id : ids.includes(c.id); return `<button type="button" class="u-listitem ${inn ? 'cur' : ''}"${inn ? ' disabled' : ''} data-a="${isU ? 'setu' : 'setc'}" data-v="${c.id}">${isU ? V.umaImg : V.typeImg(c.typeOrder)}<span class="tx"><small>${isU || c.rarity === 'SSR' ? '' : c.rarity + ' '}[${esc(c.title)}]</small><b>${esc(c.charaName)}</b></span><span class="d" data-d="${c.id}">${inn ? '<span class="lab">編成中</span>' : '…'}</span></button>`; }).join('') + (all.length > L.length ? '<button type="button" class="u-btn s" data-a="more" style="margin:var(--panel-more-mt) auto">もっと見る</button>' : '');
			const todo = L.filter((c) => !(isU ? S.uma === c.id : ids.includes(c.id)));
			const step = () => {
				if (my !== job) return;
				const t0 = performance.now();
				while (todo.length && performance.now() - t0 < 24) {
					const c = todo.shift(), e = el.querySelector(`[data-d="${c.id}"]`);
					if (!e) continue;
					if (p.t === 'fcard') { const set = T.cardSkills(c.id); e.textContent = S.plan.filter((id) => set.has(id)).length + '種'; continue; }
					const d = T.swapDiff(isU ? { uma: c.id } : { i: p.i, card: c.id });
					e.innerHTML = d === null ? '' : typeof d === 'string' ? `<span class="lab">${d}</span>` : `<span class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${sgn(d)}</span>`;
				}
				if (todo.length) setTimeout(step, 0);
			};
			setTimeout(step, 0);
		};

		/** スキルの小窓 */
		N.skill = function (id, src) {
			const D = T.D, f = D.fr.concat(D.gone).find((x) => x.raw === id), r = D.rows.find((x) => x.id === id), row = src === 'f' ? f : src === 'r' ? r : r || f, up = (row && row.shown) || id, t = tag(up), ev = D.evo.get(id), base = T.M.ptRow(up);
			const nm = (k) => (k === 0 ? '育成ウマ娘' : (D.members.find((m) => m.key === k) || {}).shortLabel || k), from = D.res.sources.filter((s) => s.skillId === id || s.skillId === up);
			const white = T.PT.has(id), circ = T.M.circleUpOf(id), canR = r && r.circle, canF = f && T.bridge.sets.getFactorCircles().candidates.some((c) => c[0] === id), keepR = (T.roster.keepCircleIds || []).includes(id), keepF = T.S.keep.includes(id);
			T.pop(ev ? tag(ev).n : t.n, `<p style="white-space:pre-line">${esc((T.X.desc && (T.X.desc.get(ev || up) || T.X.desc.get(id))) || '')}</p><dl><dt>種類</dt><dd>${t.ef.map((e) => V.EFN[e]).join('・')}／${V.PHN[t.ph]}${ev ? `／${esc(t.n)}から進化` : ''}</dd><dt>Pt</dt><dd>${row && !row.uniq && !row.own ? `${row.pt} Pt（` : ''}${base && base.pt != null ? '基礎 ' + base.pt : '未収録'}${row && row.lv != null ? '・ヒントLv' + row.lv : ''}${row && !row.uniq && !row.own ? '）' : ''}</dd>${from.length ? `<dt>本育成</dt><dd>${[...new Set(from.map((s) => esc(nm(s.memberKey)) + (s.hintLevel != null ? ' Lv' + s.hintLevel : s.kind === 'hint' ? ' 練習のヒント' : '') + (s.sure ? '' : '（選び方しだい）')))].join('<br>')}</dd>` : ''}${white && T.P.length ? `<dt>因子</dt><dd>${T.P.filter((p) => p.sum[id]).length}人の親が持つ</dd>` : ''}</dl><div class="row" style="flex-wrap:wrap;gap:6px">${r && !r.child ? `<button type="button" class="u-btn s" data-a="off" data-v="${id}">${r.off ? '取得する' : '取得しない'}</button>` : ''}${canR && circ ? `<button type="button" class="u-btn s" data-a="circr" data-v="${id}">本育成を${keepR ? '◎' : '○'}にする</button>` : ''}${canF && circ ? `<button type="button" class="u-btn s" data-a="circf" data-v="${id}">因子周回を${keepF ? '◎' : '○'}にする</button>` : ''}${white ? `<button type="button" class="u-btn s" data-a="plan" data-v="${id}">${T.S.plan.includes(id) ? '因子周回から外す' : '因子周回に足す'}</button>` : ''}</div>`);
		};
		return N;
	};
})();
