/* js/pc/umastar/parents.js — 親の行・2人の組・親の表。親は Deck の保存（この端末）を読むだけで、書かない。
 * 選んだ親A・親Bは、この端末の表示の好みとしてセットごとに覚える（編成の保存データには入れない）
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, fmt = V.fmt, sgn = V.sgn, I = (n) => UmaPc.icon(n), REV = 'umaDeck:rev', NAMES = ['親', '祖1', '祖2'];

	/** Deck の親を、この画面の形にして返す。is は同じ親かを見る印（直しても変わらない）。{ id, is, name, chara, code, at, owner, fam:[{uma,name,st,blue,red}]×3, sum } */
	V.loadParents = async function () {
		if (!window.DeckAlpha) { if (!window.UmaDeckSendUI) return []; await window.UmaDeckSendUI.load(); }
		const D = window.DeckAlpha;
		if (!D) return [];
		const M = D.makeModel(D.assemble(await D.store.load()), { gp: true, th: 1 });
		return M.doc.parents.map((p, i) => {
			const fam = [0, 1, 2].map((k) => { const m = M.fam(p)[k]; return m ? { uma: m.uma, name: D.shortName(m.uma), st: Object.assign({}, m.skills), blue: D.blueText(m.blue), red: D.redText(m.red) } : { uma: null, name: '—', st: {}, blue: '—', red: '—' }; });
			const sum = {};
			fam.forEach((m) => Object.keys(m.st).forEach((id) => { const v = m.st[id]; if (v) sum[id] = (sum[id] || 0) + (v < 0 ? 1 : v); }));
			return { id: p.id, is: (p.mark && !p.mark.was && p.mark.id) || D.contentKey(M.doc, p), name: fam[0].name, chara: p.uma ? D.charaName(p.uma) : null, code: M.code(p), at: String(p.date) + String(p.no || 0).padStart(4, '0') + String(i).padStart(5, '0'), owner: p.owner === 'friend' ? 'friend' : 'self', fam: fam, sum: sum };
		});
	};

	/** 今並べている親。「フレンド」を切ると、フレンドの親は一覧・組の候補・人数に入れない */
	V.listed = (T) => T.P.filter((p) => T.U.friend !== false || p.owner !== 'friend');

	V.makeParents = function (T) {
		const W = {};
		/** 育成ウマ娘と同じキャラクターは親にできない */
		const usable = W.usable = (p) => { const u = T.uma(T.S.uma); return !u || p.chara !== u.charaName; };
		const listed = () => V.listed(T);
		const cov = (p) => T.S.plan.filter((id) => p.sum[id]).length;
		const real = (a, b) => { const h = V.heldBy(a, b), S = T.S; return T.M.totalOf(T.roster, T.set, S.plan.filter((id) => h.has(id)).concat([...h].filter((id) => !S.plan.includes(id) && T.PT.has(id) && T.D.fits(id)))); };
		let key = '', pairs = null;
		/** 組の候補。持つスキルの Pt の和で12組に絞ってから、合計を計算する */
		function pairsTop() {
			const k = T.stamp + '|' + T.P.length + '|' + (T.U.friend !== false);
			if (k === key) return pairs;
			const ps = listed().filter(usable), L = [], value = (h) => { let s = 0; h.forEach((id) => { s += T.PT.get(id) || 0; }); return s; };
			for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if ((ps[i].chara !== ps[j].chara || !ps[i].chara) && !(ps[i].owner === 'friend' && ps[j].owner === 'friend')) L.push([ps[i], ps[j], value(V.heldBy(ps[i], ps[j]))]);
			L.sort((x, y) => y[2] - x[2]);
			key = k;
			pairs = L.slice(0, 12).map(([a, b]) => ({ a: a, b: b, r: real(a, b) })).filter((x) => x.r).sort((x, y) => y.r.total - x.r.total);
			return pairs;
		}
		const pairRow = (x, cur) => {
			const S = T.S, h = V.heldBy(x.a, x.b), base = cur === null ? S.use : cur, d = base === null ? null : x.r.total - base;
			return `<button type="button" class="pp u-pair ${(S.A === x.a.id && S.B === x.b.id) || (S.A === x.b.id && S.B === x.a.id) ? 'cur' : ''}" data-a="pair" data-v="${esc(x.a.id)}|${esc(x.b.id)}"><span class="nn">${esc(x.a.name)} ＋ ${esc(x.b.name)}</span><span class="have">${S.plan.filter((id) => h.has(id)).length}<small>/${S.plan.length}種</small></span><span class="v">${fmt(x.r.total)}</span><span class="v ${d === null ? '' : d >= 0 ? 'up' : 'dn'}">${d === null ? '' : sgn(d)}</span></button>`;
		};
		W.shelf = function () {
			const S = T.S, U = T.U, el = T.$('#us-sh'), a = T.par(S.A), b = T.par(S.B), n = S.plan.length, old = el.querySelector('.u-parents'), keep = old ? old.scrollLeft : 0;
			const L = listed(), gv = (p) => Object.keys(p.sum).reduce((s, id) => s + (T.PT.get(id) || 0), 0);
			if (U.sort === 'cov') L.sort((x, y) => cov(y) - cov(x)); else if (U.sort === 'pt') { const m = new Map(L.map((p) => [p.id, gv(p)])); L.sort((x, y) => m.get(y.id) - m.get(x.id)); } else L.sort((x, y) => (y.at > x.at ? 1 : -1));
			// 取り込みの枠から登録した親は、先頭に出して印を付ける
			const isNew = (p) => !!T.fresh && !T.fresh.has(p.id);
			if (T.fresh) L.sort((x, y) => isNew(y) - isNew(x));
			const both = a && b, r = both ? real(a, b) : null, cur = r ? r.total : null, one = both ? null : a || b;
			let right;
			if (!T.P.length) right = `<div class="lab" style="margin:auto">${T.pState === 'load' ? '読み込み中…' : T.pState === 'ng' ? '親を読み込めませんでした。' : 'Deck に登録した親が、ここに並びます。'}</div>`;
			else if (!n) right = '<div class="lab" style="margin:auto">因子周回のスキルを足すと、組の候補が出ます。</div>';
			else right = `<div class="u-pairshead"><span class="who">${a || b ? `${a ? `<i>A</i>${esc(a.name)}　` : ''}${b ? `<i>B</i>${esc(b.name)}` : ''}` : `2人の組（持つ数・Pt${S.use === null ? '' : '・使えるPtとの差'}）`}</span>${both ? `<b>${fmt(cur)} Pt</b><button type="button" class="u-btn s" data-a="pdet">2人の詳細</button>` : ''}${a || b ? '<button type="button" class="u-btn s" data-a="clr">親をリセット</button>' : ''}</div>${pairsTop().map((x) => pairRow(x, cur)).join('')}`;
			const card = (p) => {
				const ok = usable(p), c = cov(p), mine = one && one.id !== p.id ? S.plan.filter((id) => p.sum[id] && !one.sum[id]).length : null, dup = mine === null ? c : c - mine;
				return `<div class="u-parent ${p.id === S.A || p.id === S.B ? 'on' : ''} ${ok ? '' : 'bad'} ${isNew(p) ? 'fresh' : ''}" data-p="${esc(p.id)}"><button type="button" class="m" data-a="par" data-v="${esc(p.id)}"><span class="nn">${V.ownMark(p.owner)}<b>${esc(p.name)}</b></span><span class="nums"><span class="cv">${c}<small>/${n}種</small></span>${mine === null ? '' : `<span class="add" title="親${one.id === S.A ? 'A' : 'B'}に足すと増える数">＋${mine}</span>`}</span><span class="bar2" title="狙う${n}種のうち持つ数"><i style="width:${n ? 100 * dup / n : 0}%"></i><u style="width:${n && mine !== null ? 100 * mine / n : 0}%"></u></span></button><div class="ab">${['A', 'B'].map((k) => `<button type="button" data-a="ab" data-k="${k}" data-v="${esc(p.id)}" aria-pressed="${S[k] === p.id}" aria-label="親${k}にする"${ok ? '' : ' disabled title="育成ウマ娘と同じキャラクターは親にできません"'}>${k}</button>`).join('')}</div></div>`;
			};
			el.innerHTML = `<div class="u-shelfhead"><div class="row"><h2><span class="zmark"></span>親<small>${L.length}人</small></h2><button type="button" class="u-btn s" data-a="heat"${T.P.length ? '' : ' disabled'}>${I('table')}表で見る</button></div><div class="row"><button type="button" class="u-switch frsw" role="switch" aria-checked="${!!U.friend}" data-a="fr" title="フレンドの親も並べる">フレンド<i></i></button><select class="u-input" style="height:var(--shelf-select-h);font-size:var(--shelf-select-size);padding:0;flex:1" data-c="sort" aria-label="並び">${[['cov', '計画の数'], ['pt', 'Pt'], ['new', '新しい順']].map(([k, t]) => `<option value="${k}"${U.sort === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div><div class="u-parents">${L.map(card).join('')}</div><div class="u-pairs">${right}</div>`;
			el.querySelector('.u-parents').scrollLeft = keep;
			T.$$('#us-sh .u-parent .nn b').forEach((x) => { const box = x.parentElement; T.View.squeeze(x, UmaPc.rect(box).right - parseFloat(getComputedStyle(box).paddingRight) - UmaPc.rect(x).left, 0.6); });
		};

		/* ---- 右の欄：1人・2人 ---- */
		const starCell = (v) => `<td class="c${v === -1 ? 1 : v || 0}">${v === -1 ? '?' : v || ''}</td>`;
		W.panel = function (p) {
			const S = T.S;
			if (p.t === 'par') {
				const x = T.par(p.v);
				if (!x) return null;
				const ids = Object.keys(x.sum).sort((m, n) => (S.plan.includes(n) ? 1 : 0) - (S.plan.includes(m) ? 1 : 0) || x.sum[n] - x.sum[m]), dis = usable(x) ? '' : ' disabled';
				return { title: `${x.name}　${x.code}`, mark: V.ownMark(x.owner), body: `<table class="u-stars"><thead><tr><th>名前</th>${x.fam.map((m, i) => `<th>${NAMES[i]}<br><small>${esc(m.name)}</small></th>`).join('')}<th>計</th></tr></thead><tbody><tr><td class="lab">青因子</td>${x.fam.map((m) => `<td>${m.blue}</td>`).join('')}<td></td></tr><tr><td class="lab">赤因子</td>${x.fam.map((m) => `<td>${m.red}</td>`).join('')}<td></td></tr>${ids.map((id) => { const nm = T.sn(id, T.nameOf(id)); return `<tr><td>${S.plan.includes(id) ? `<b>${nm}</b>` : `${nm}<span class="lab"> 計画外</span>`}</td>${x.fam.map((m) => starCell(m.st[id])).join('')}<td><b>${x.sum[id]}</b></td></tr>`; }).join('')}</tbody></table>`,
					foot: ['A', 'B'].map((k) => `<button type="button" class="u-btn ${S[k] === x.id ? 'p par-on' : ''}" data-a="ab" data-k="${k}" data-v="${esc(x.id)}"${dis}>${S[k] === x.id ? `親${k}から外す` : `親${k}にする`}</button>`).join('') };
			}
			const a = T.par(S.A), b = T.par(S.B);
			if (!a || !b) return null;
			const h = V.heldBy(a, b), m = S.plan.filter((id) => !h.has(id));
			return { title: '2人の詳細', body: [a, b].map((x, i) => `<div class="u-subtitle"><span class="u-typebadge par-on" style="--tb:var(--color-selected);--tt:var(--color-selected-ink);--tl:var(--color-selected)">${'AB'[i]}</span>${V.ownMark(x.owner)}${esc(x.name)}（${esc(x.code)}）</div>${x.fam.map((f, j) => `<div class="u-listitem" style="min-height:var(--list-detail-h);padding:var(--list-detail-pad)"><span class="tx"><b style="font-weight:600">${NAMES[j]}　${esc(f.name)}</b></span><span class="lab">青 ${f.blue}　赤 ${f.red}</span></div>`).join('')}`).join('') +
				`<div class="u-subtitle">計画にあって、2人にないスキル ${m.length}種</div>${m.map((id) => { const t = T.M.tagOf(id); return `<div class="u-listitem${T.rk(id)}" style="min-height:var(--list-detail-h);padding:var(--list-detail-pad)">${V.eg(t.ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(id)}">${esc(t.n)}</b></span><span class="lab">${T.M.whereOf(t)}</span><span class="d">${listed().filter((q) => q.sum[id]).length}人が持つ</span></div>`; }).join('') || 'なし'}` };
		};

		/* ---- 表で見る（親を横に並べた★の表） ---- */
		W.heat = function () {
			const S = T.S, U = T.U, a = T.par(S.A), b = T.par(S.B), h = V.heldBy(a, b), L = listed(), num = (id) => L.filter((p) => p.sum[id]).length;
			let ids = S.plan.slice();
			if (U.miss && (a || b)) ids = ids.filter((id) => !h.has(id));
			if (U.hs === 'few') ids.sort((x, y) => num(x) - num(y)); else if (U.hs === 'phase') ids.sort((x, y) => T.M.tagOf(x).ph - T.M.tagOf(y).ph);
			T.$('#us-ov').innerHTML = `<div class="u-overlay" data-a="ovx"><div class="u-dialog" role="dialog" aria-label="親の表"><div class="u-panelhead"><h2>親 ${L.length}人 × 因子周回のスキル ${ids.length}種</h2><button type="button" class="u-btn s ${U.miss ? 'p' : ''}" data-a="miss"${a || b ? '' : ' disabled'}>まだ無いスキルだけ</button>${V.seg('hs', [['def', '既定の並び'], ['phase', '区間の順'], ['few', '持つ人が少ない順']], U.hs || 'def', '並び')}<button type="button" class="x" data-a="ovc" aria-label="閉じる">${I('close')}</button></div><div class="u-panelbody" style="padding:0"><table class="u-heat"><thead><tr><th>スキル名</th>${L.map((p) => `<th class="${p.id === S.A || p.id === S.B ? 'on' : ''}"><button type="button" data-a="hab" data-v="${esc(p.id)}"${usable(p) ? '' : ' disabled'}>${p.id === S.A ? 'A ' : p.id === S.B ? 'B ' : ''}${V.ownMark(p.owner)}${esc(p.name)}<br><small>${cov(p)}種</small></button></th>`).join('')}<th>人数</th></tr></thead><tbody>${ids.map((id) => { const t = T.M.tagOf(id); return `<tr><td>${V.eg(t.ef)} ${T.sn(id)}</td>${L.map((p) => { const v = p.sum[id] || 0; return `<td class="c${v > 5 ? 4 : v > 3 ? 3 : v > 1 ? 2 : v ? 1 : 0}" title="${p.fam.map((m, i) => NAMES[i] + '★' + (m.st[id] === -1 ? '?' : m.st[id] || 0)).join('・')}">${v || ''}</td>`; }).join('')}<td><b>${num(id)}</b></td></tr>`; }).join('')}</tbody></table></div></div></div>`;
		};
		/** 盤の上で、この親・この組にしたら増えるスキルと減るスキルを示す */
		W.hover = function (el) {
			const S = T.S, cur = V.heldBy(T.par(S.A), T.par(S.B)), any = S.A || S.B;
			let h;
			if (el.classList.contains('pp')) { const v = el.dataset.v.split('|'); h = V.heldBy(T.par(v[0]), T.par(v[1])); }
			else { const x = T.par(el.dataset.p); h = S.A && !S.B && S.A !== x.id ? V.heldBy(T.par(S.A), x) : V.heldBy(x); }
			T.$$('#us-board .u-row.fa').forEach((r) => { const id = r.dataset.raw; if (!id) return; r.classList.toggle('gain', h.has(id) && !cur.has(id)); r.classList.toggle('lose', !!any && !h.has(id) && cur.has(id)); });
		};
		/** Deck で親が変わったら読み直す（別のタブ） */
		W.watch = function (load) { window.addEventListener('storage', (e) => { if (e.key === REV) load(); }); };
		return W;
	};
})();
