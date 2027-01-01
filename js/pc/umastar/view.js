/* js/pc/umastar/view.js — 上の2段・編成・スキルの一覧を描く。T は main.js の持ち物（S 編成・U 画面の状態・D 計算の結果・P 親）。
 * ここでは保存も計算もしない。押したときの動きは data-a の名前で main.js の表が受ける
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const I = (n) => UmaPc.icon(n), TYPES = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	V.esc = esc;
	V.fmt = (n) => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US');
	V.sgn = (n) => (n > 0 ? '＋' : n < 0 ? '−' : '±') + Math.abs(n).toLocaleString('en-US');
	V.TYN = ['すべて', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
	V.typeImg = (t) => (TYPES[t] ? `<img src="img/osusume-type-${TYPES[t]}-2026-10-21.png" alt="${V.TYN[t]}">` : '');
	/** レースの条件の文。頭がコース名と同じときは、2回出さないように除く */
	V.raceCond = (X, r) => { const c = X.raceCondText(r) || '', s = X.raceShortText(r) || ''; return s && c.startsWith(s) ? c.slice(s.length).trim() : c; };
	/** 育成ウマ娘の絵。size は表示の px */
	V.umaImg = (name, size) => window.UmaSkillDeckCore.umaIconSvg(name, size);
	/** カードの絵。幅で出し分ける3枚（css/pc/umastar.css の .uma-ico-card） */
	V.umaCardImg = (name) => `<span class="uma-ico-card">${[38, 32, 28].map((s) => V.umaImg(name, s)).join('')}</span>`;
	/** 効果の印。2つめの効果は右下、3つめは右上に小さく重ねる。「速度」と「前に出る」は同じ絵なので重ねない。名前は全部出す */
	V.eg = function (efs) {
		const e = [].concat(efs), sub = e.slice(1).filter((x) => e[0] !== 'speed' || x !== 'front').slice(0, 2), n = e.map((x) => V.EFN[x]).join('・');
		return `<span class="eg e-${e[0]}" role="img" aria-label="${n}" title="${n}">${I('ef-' + e[0])}${sub.map((x) => `<i>${I('ef-' + x)}</i>`).join('')}</span>`;
	};
	/** フレンドの印（握手）。自分の親には印を付けない */
	V.ownMark = (o) => (o === 'friend' ? `<span class="own fr" role="img" aria-label="フレンドの親" title="フレンドの親">${I('shake')}</span>` : '');
	const typeOf = (T, k) => (k === 'f' || k === 0 ? 0 : k === 'scenario' ? 7 : T.M.typ(T.card(T.S.cards[k - 1])));
	V.badge = function (T, k, may) {
		const t = typeOf(T, k), n = k === 0 ? V.MARK.uma : k === 'scenario' ? V.MARK.scenario : k === 'f' ? V.MARK.factor : k;
		if (n === '') return '';
		return `<span class="no u-typebadge k${t}${may ? ' may' : ''}"${may ? ' title="イベントの選び方しだい"' : ''}>${n}</span>`;
	};
	const seg = (a, list, cur, label, extra) => `<span class="u-seg s ${extra || ''}" role="group" aria-label="${label}">${list.map(([k, n, dis]) => `<button type="button" data-a="${a}" data-v="${k}" aria-pressed="${cur === k}"${dis ? ' disabled' : ''}>${n}</button>`).join('')}</span>`;
	V.seg = seg;
	/** 本育成（r）・因子周回（f）のどちらのものかの札と、右の欄の持ち主 */
	V.zoneName = { r: '本育成', f: '因子周回' };
	V.zoneChip = (z) => (z ? `<span class="zchip z-${z}">${V.zoneName[z]}</span>` : '');
	V.zoneOf = (p) => (!p ? '' : ['uma', 'card', 'mem', 'evo', 'ncl', 'rk', 'rec', 'pick'].includes(p.t) ? 'r' : 'f');

	/** 因子の由来の印。形はどれも塗りの1色で、★と同じ大きさ */
	V.FROM = [['other', '親から継承'], ['card', '周回サポカ'], ['star', 'サポカ外']];
	V.from = (k) => { const n = (V.FROM.find((x) => x[0] === k) || V.FROM[0]); return `<span class="fm" role="img" aria-label="${n[1]}" title="${n[1]}">${I('from-' + n[0])}</span>`; };

	V.makeView = function (T) {
		const View = {}, fmt = V.fmt, eg = V.eg, X = T.X;
		const val = (n) => parseFloat(getComputedStyle(T.body).getPropertyValue('--' + n)) || 0;
		const tall = () => innerHeight > 1000, short = () => innerHeight < 860;

		/* ---- 上の行 ---- */
		View.top = function () {
			const S = T.S, r = S.race, X = T.X, n = T.core.getTemplates().length;
			const pick = (axis, cur, w) => { const a = T.core.pickableAxes().find((x) => x.key === axis); return `<select class="u-input u-topbar-sel" style="width:var(--topbar-${w}-w)" data-c="${axis}" aria-label="${a.label}"><option value="">${a.label}</option>${T.core.pickableOptions(a).map((o) => `<option value="${o.v}"${cur === o.v ? ' selected' : ''}>${o.t}</option>`).join('')}</select>`; };
			const nm = T.U.naming, typing = nm && T.root.activeElement && T.root.activeElement.id === 'us-nmi';
			T.top.innerHTML = `${nm ? `<input class="u-input" id="us-nmi" data-c="setname" data-enter="nmok" value="${esc(nm.v)}" maxlength="40" autocomplete="off" aria-label="セットの名前"><button type="button" class="u-btn s" data-a="nmok" aria-label="決める" title="決める">${I('check')}</button>` : `<button type="button" class="setname" data-a="sets" title="編成セットを選ぶ"><span>${esc(S.name || '無題（新規）')}</span>${I('chevron-down')}</button>
<button type="button" class="u-btn s q" data-a="rename" aria-label="セットの名前を変える" title="セットの名前を変える">${I('pen')}</button>`}<span class="lab">${n}/10</span>
<button type="button" class="u-btn s racebtn" data-a="race" title="レースを選ぶ">${I('flag')}<span>${S.noPlan ? esc(T.core.outside.NO_PLAN_LABEL) : r ? esc(X.raceShortText(r) || r.name || '') : 'レース指定なし'}</span>${r ? `<small>${esc(V.raceCond(X, r))}</small>` : ''}</button>
${r || S.noPlan ? '' : pick('distance', S.dist, 'dist') + pick('surface', S.surf, 'surf')}
${seg('style', V.STY, S.style, '脚質')}<span class="sp"></span>
<span class="lab">並べ方</span>${seg('view', [['phase', '区間'], ['effect', '効果'], ['source', '入手元']], S.view, '並べ方')}
<button type="button" class="u-btn s" data-a="undo"${T.core.undoCount() ? '' : ' disabled'}>${I('undo')}元に戻す</button>`;
			if (typing) { const i = T.top.querySelector('#us-nmi'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
		};

		/* ---- Pt の帯 ---- */
		let gauge = null;
		View.pt = function () {
			const D = T.D, S = T.S, t = D.total, u = S.use, d = u === null ? 0 : t - u, mx = Math.max(t, u || 0, 1) * 1.06, w = (v) => (100 * v / mx).toFixed(2) + '%';
			const o = T.M.split([...D.rows, ...D.fr]), B = V.EFO.filter((e) => e !== 'nobi'), m = Math.max(1, ...B.map((e) => o[e] || 0)), hasP = S.A || S.B, st = T.M.rules().statuses;
			T.$('#us-pt').innerHTML = `<div class="big"><button type="button" data-a="total" title="合計の式"><b class="${d < 0 ? 'short' : ''}" id="us-total">${fmt(t)}</b></button><span class="u">Pt</span><button type="button" class="use" data-a="use" title="使えるPt を変える">/ ${u === null ? '使えるPt' : fmt(u)}</button>
<span class="st4row">${seg('status', st.map((x) => [x.id, x.id === 'none' ? 'なし' : x.label]), S.status, '勉強家・切れ者', 'st4')}<span class="u-seg s" role="group" aria-label="因子の数え方" title="因子を、計画の全部で数えるか、選んだ親の持つものだけで数えるか"><button type="button" data-a="basis" data-v="plan" aria-pressed="${S.basis !== 'real' || !hasP}">因子＝計画</button><button type="button" data-a="basis" data-v="real" aria-pressed="${S.basis === 'real' && !!hasP}"${hasP ? '' : ' disabled'}>${S.A && !S.B ? '親A' : S.B && !S.A ? '親B' : '親A＋B'}</button></span></span></div>
<div class="g u-gauge"><span class="tr"></span><span class="s o" style="left:0;width:${w(D.rTot)}"></span><span class="s f" style="left:calc(${w(D.rTot)} + 1px);width:${w(D.fTot)}"></span>${d < 0 ? `<span class="short-n" style="left:${w(t)};width:${w(-d)}"><b>不足 ${fmt(-d)}</b></span>` : ''}${u === null ? '' : `<span class="gate" style="left:${w(u)}"></span><span class="gt">使えるPt</span>`}<span class="gl o" data-n="${fmt(D.rTot)}" data-full="本育成 ${fmt(D.rTot)}"></span><span class="gl f" data-n="${fmt(D.fTot)}" data-full="因子周回 ${fmt(D.fTot)}"></span></div>
<div class="u-effects">${B.map((e) => `<button type="button" data-a="fx" data-v="${e}" aria-pressed="${T.U.fx === e}" title="押すと、このスキルだけを目立たせる"><span class="n">${eg(e)}<span>${V.EFN[e]}</span></span><span class="v">${fmt(o[e] || 0)}</span><span class="m" style="display:block"><i style="width:${100 * (o[e] || 0) / m}%;background:var(--effect-${e})"></i></span></button>`).join('')}</div>`;
			gauge = [D.rTot / mx, D.fTot / mx, u === null ? null : u / mx];
			View.placeGauge();
		};
		/** 横棒の字を、入る所に置く。入らないときは数だけ、それも入らないときは棒の右 */
		View.placeGauge = function () {
			const g = T.$('.u-gauge');
			if (!g || !gauge) return;
			const W = g.clientWidth, [a, b, u] = gauge;
			let out = (a + b) * W + 4;
			// 「不足」の札には地が無いので、横棒の字はいつも札の手前までに収める。札が不足の幅より長いときは、使えるPt の線の左に寄せる
			const sn = g.querySelector('.short-n'), sw = sn ? sn.firstElementChild.offsetWidth : 0, wide = sn && sw > (u - a - b) * W, end = !sn ? Infinity : wide ? u * W - 3 - sw : ((a + b + u) * W - sw) / 2 - 3;
			if (sn) { sn.classList.toggle('wide', !!wide); sn.style.justifyContent = wide ? 'flex-end' : ''; sn.style.paddingRight = wide ? '3px' : ''; }
			[['.gl.o', 0, a * W], ['.gl.f', a * W + 1, b * W]].forEach(([q, x, w]) => {
				const e = g.querySelector(q);
				if (x + w > end) w = Math.max(0, end - x);
				e.classList.remove('out', 'over');
				e.style.left = x + 'px';
				e.textContent = e.dataset.full;
				// 使えるPt の線に字が重なるときは、線の左か右の、入るほうに置く
				const c = u ? u * W - 2 : 0;
				if (c > x && c < x + w && x + e.offsetWidth > c) {
					const put = [e.dataset.full, e.dataset.n].flatMap((t) => [[t, x, c - x], [t, c + 4, x + w - c - 4]]).find(([t, l, r]) => { e.textContent = t; return e.offsetWidth <= r; });
					if (put) { e.style.left = put[1] + 'px'; return; }
					e.classList.add('over');
				}
				if (e.offsetWidth > w) e.textContent = e.dataset.n;
				if (w <= 0 || (wide && e.offsetWidth > w)) { e.textContent = ''; return; }
				if (e.offsetWidth > w) { e.textContent = e.dataset.full; e.classList.add('out'); e.style.left = out + 'px'; out += e.offsetWidth; if (out > Math.min(W, end)) e.textContent = ''; }
			});
			const t = g.querySelector('.gt');
			if (t) t.style.left = Math.max(0, Math.min(W - t.offsetWidth, u * W - t.offsetWidth / 2)) + 'px';
		};

		/* ---- 編成 ---- */
		const memRows = (k) => T.D.rows.filter((r) => r.m[k] === 1 && !r.off);
		View.openCount = (k) => T.openEvents().filter((x) => x.m === k).length;
		View.lineup = function () {
			const S = T.S, D = T.D, p = T.U.panel || {}, u = T.uma(S.uma);
			const sel = (k) => ((p.t === 'card' && p.i === k - 1) || (p.t === 'uma' && k === 0) || (p.t === 'mem' && k === 'scenario') ? 'on' : '');
			const foot = (k) => { const r = memRows(k); return `<span class="k"><span>${r.length}種</span><span>${fmt(r.reduce((a, x) => a + x.pt, 0))}</span></span>`; };
			/* カードの右上の印。カードとは別のボタンにして、印だけは「未選択」の一覧を開く */
			const marked = (k, flex, card, x) => { const n = View.openCount(k); return `<div class="cw${n ? ' has-bang' : ''}" style="flex:${flex} 1 0">${card}${x || ''}${n ? `<button type="button" class="bang" data-a="pick" data-m="${k}" data-mem="${k}" data-tip="未選択 ${n}件を選ぶ" aria-label="未選択 ${n}件を選ぶ"><i>${n}</i></button>` : ''}</div>`; };
			/* カードを外す「×」。カードのボタンの中には置けないので、となりに重ねる */
			const xb = (kind, i, name) => `<button type="button" class="xc" data-a="xc" data-k="${kind}" data-v="${i}" aria-label="${esc(name)}を外す" title="外す">×</button>`;
			const c4 = D.evoPlan ? D.evoPlan.count : null, evn = c4 ? c4.a + c4.b : 0, scen = D.members.find((m) => m.key === 'scenario');
			const evAny = D.evoPlan && (D.evoPlan.a.length + D.evoPlan.b.entries.length) > 0;
			const fcard = (id, i) => {
				const c = id && T.card(id);
				if (!c) return `<button type="button" class="fc2 e" data-a="fcard" data-v="${i}" aria-label="因子周回のサポートカードを選ぶ">＋ サポカ</button>`;
				const set = T.cardSkills(id), rs = D.fr.filter((r) => set.has(r.raw));
				return `<div class="cw fcw"><button type="button" class="fc2 k${T.M.typ(c)} ${p.t === 'fcard' && p.i === i ? 'on' : ''}" data-a="fcard" data-v="${i}" title="[${esc(c.title)}]${esc(c.charaName)}"><span class="a">${V.typeImg(c.typeOrder)}<span class="n"><i>${esc(c.charaName)}</i></span></span><span class="k"><span>${rs.length}種</span><span>${fmt(rs.reduce((s, r) => s + r.pt, 0))}</span></span></button>${xb('fcard', i, c.charaName)}</div>`;
			};
			T.$('#us-lu').dataset.src = p.t && !['par', 'pdet', 'ncl'].includes(p.t) ? V.zoneOf(p) : '';
			const at = (...k) => (k.includes(p.t) ? ' src' : ''), open = T.openEvents().length;
			T.$('#us-lu').innerHTML = `<button type="button" class="u-btn lu-reset" data-a="reset">${I('reset')}<span>リセット</span></button><div class="lr lr1 z-r"><div class="lh u-linehead"><h2>本育成</h2><div class="x">${fmt(D.rTot)}<small> Pt ${D.rKinds}種</small></div>${open ? `<button type="button" class="u-btn s pk-go${at('pick')}" data-a="pick">未選択 ${open}件</button>` : ''}</div>
${marked(0, 'var(--card-uma-ratio)', `<button type="button" class="u-card k0 ${u ? 'has-ico' : 'e'} ${sel(0)}" data-a="uma" data-mem="0">${u ? `${V.umaCardImg(u.charaName)}<span class="row">${V.badge(T, 0)}<span class="t" style="flex:1">[${esc(u.title)}]</span></span><span class="n">${I('shoe')}<i>${esc(u.charaName)}</i></span>${foot(0)}` : '育成ウマ娘を選ぶ'}</button>`, u ? xb('uma', 0, u.charaName) : '')}
<div class="evc"><button type="button" class="u-btn s${at('evo')}" data-a="evo"${evAny ? '' : ' disabled'}${D.evoPlan && D.evoPlan.b.alert ? ' data-tip="確認が必要な進化があります"' : ''} style="flex:1;border-color:var(--card-evo-line)">進化 ${evn}／${c4 ? c4.max : 4}${D.evoPlan && D.evoPlan.b.alert ? '<span class="pk-b">!</span>' : ''}</button><button type="button" class="u-btn s" data-a="umalv" style="flex:1" title="初期・覚醒スキルのヒントLv${S.umaLv}">覚醒Lv${S.umaLv === 5 ? 7 : 5}</button></div>
${V.showRank ? `<button type="button" class="u-btn s rkb${S.cards.some(Boolean) ? '' : ' p'}${at('rk')}" data-a="rk">${I('spark')}<span>オススメ<br>の組</span></button>` : `<button type="button" class="u-btn s rkb${at('rec')}" data-a="rec">${I('spark')}<span>オススメ<br>サポ</span></button>`}
${S.cards.map((id, i) => { const c = id && T.card(id); return c ? marked(i + 1, 1, `<button type="button" class="u-card k${T.M.typ(c)} ${sel(i + 1)}" data-a="card" data-v="${i}" data-mem="${i + 1}"><span class="row">${V.badge(T, i + 1)}${V.typeImg(c.typeOrder)}</span><span class="t">[${esc(c.title)}]</span><span class="n"><i>${esc(c.charaName)}</i></span>${foot(i + 1)}</button>`, xb('card', i, c.charaName)) : marked(i + 1, 1, `<button type="button" class="u-card e ${sel(i + 1)}" data-a="card" data-v="${i}">サポカを選ぶ</button>`); }).join('')}
${scen ? marked('scenario', 'var(--card-scenario-ratio)', `<button type="button" class="u-card k7 ${sel('scenario')}" data-a="mem" data-mem="scenario"><span class="row">${V.badge(T, 'scenario')}<span class="t" style="flex:1">シナリオ</span></span><span class="n"><i>${esc(scen.shortLabel || scen.label || '')}</i></span>${foot('scenario')}</button>`) : ''}</div>
<div class="lr lr2 z-f"><div class="lh u-linehead f"><h2>因子周回</h2><div class="x">${fmt(D.fTot)}<small> Pt ${D.fKinds}種</small></div></div>
<div class="fleft"><div class="fbtns"><button type="button" class="u-btn s" data-a="uq" title="継承固有の種類とヒントLv">継承固有${S.uqN}種 Lv${S.uqLv}</button><button type="button" class="u-btn s" data-a="plv" title="共通スキルのヒントLv">共通 Lv${S.parLv}</button></div><div class="fb2"><button type="button" class="u-btn s${at('add', 'paste')}" data-a="add">${I('search')}スキルを追加</button><button type="button" class="u-btn s${at('out')}" data-a="out">${I('spark')}オススメサポ</button><button type="button" class="u-btn s${at('sty')}" data-a="sty" data-tip="レースと脚質に合うスキルを、因子周回へまとめて追加します。">${I('flag')}脚質オススメ</button></div></div>
<div class="fc2s">${S.fcards.map(fcard).join('')}</div>${scen ? '<div class="fsp"></div>' : ''}</div><div class="lu-ground" aria-hidden="true"></div>`;
			// 因子周回の6枠を本育成の6枚とそろえるため、進化の列の幅を CSS に渡す（進化の印が付くと幅が変わる）
			T.$('#us-lu').style.setProperty('--evo-w', getComputedStyle(T.$('#us-lu .evc')).width);
			T.$$('#us-lu .n i').forEach((s) => {
				const n = s.parentElement, shoe = n.querySelector('svg'), c = shoe && getComputedStyle(n);
				// 育成ウマ娘の名前は、左右の余白と蹄鉄の分を引いた幅に収める
				squeeze(s, n.clientWidth - (shoe ? parseFloat(c.paddingLeft) + parseFloat(c.paddingRight) + (shoe.clientWidth && shoe.clientWidth + parseFloat(c.columnGap)) : 0), shoe ? 0.5 : 0.7, shoe ? 0.9 : 1);
			});
		};
		/** 幅 w に入らない字を、横に縮める（下限 min）。minY を渡すと、縦もそこまで一緒に縮める */
		const squeeze = (s, w, min, minY = 1) => {
			if (s.offsetWidth <= w || w <= 0) return;
			const r = Math.max(min, w / s.offsetWidth);
			s.style.transform = `scale(${r.toFixed(3)},${Math.max(minY, r).toFixed(3)})`;
		};
		View.squeeze = squeeze;

		/* ---- スキルの行 ---- */
		function starChip(p, l, id) {
			if (!p) return '';
			const v = p.sum[id] || 0;
			return `<span class="u-starchip ${v > 5 ? 'q4' : v > 3 ? 'q3' : v > 1 ? 'q2' : v ? '' : 'z'}" title="親${l} ${esc(p.name)}：${p.fam.map((m, i) => ['親', '祖1', '祖2'][i] + '★' + (m.st[id] === -1 ? '?' : m.st[id] || 0)).join('・')}">${l}${v}</span>`;
		}
		const ptText = (r) => (r.uniq ? '—' : r.off ? '' : r.own ? '済' : r.unpriced ? '未収録' : r.gone ? `(${T.PT.get(r.raw) || 0})` : r.pt < 0 ? '−' + -r.pt : r.pt);
		/** 名前の最後の「◎」「○」を、押すと入れ替わる所にする（切り替えられるスキルだけ。T.cir が無い画面では、ふつうの名前） */
		function cirName(r) {
			const id = r.raw || r.id;
			if (!T.cir || r.child || r.off || r.gone || !T.cir.has(id) || (r.shown !== id) !== T.cirUp(id)) return esc(r.n);
			return `${esc(r.n.slice(0, -1))}<i class="cir" data-a="cir" data-v="${id}" data-sk="${r.shown}" data-say="${T.cirUp(id) ? '押すと、○のまま取る' : '押すと、◎に上げる'}">${esc(r.n.slice(-1))}</i>`;
		}
		function rowHtml(r, W, inPhase) {
			const S = T.S, D = T.D, c = D.course;
			if (r.h === 'loc') { const ok = V.course.catHas(c, r.cat); return `<div class="u-subhead loc" data-cat="${r.cat}">${V.course.sign(r.cat)}<b>${r.cat}</b><span>${r.n}種</span>${ok ? '' : '<span class="nocourse">コースに無し</span>'}<span class="sp"></span>${fmt(r.p)}</div>`; }
			if (r.h) return `<div class="u-subhead ${r.h}">${r.h === 'o' ? '本育成' : '因子周回'}<span>${r.n}種</span><span class="sp"></span>${fmt(r.p)}</div>`;
			if (r.uqr) return `<div class="u-row fa" data-key="f|uq${r.key}">${eg('uniq')}<span class="ck n"></span>${marked() ? '<span class="fm"></span>' : ''}<button type="button" class="nm" data-a="uq"><span>${r.name ? `${esc(r.name)}（継承固有）` : `継承固有 ${r.rest}種 `}Lv${S.uqLv}</span></button><span class="p">${fmt(r.pt)}</span><span class="w"></span></div>`;
			const ev = D.evo.get(r.id), nm = ev ? T.M.tagOf(ev).n : r.n, a = T.par(S.A), b = T.par(S.B), tone = ['heal', 'passive', 'debuff'].find((t) => r.ef.includes(t));
			let ck, w;
			if (r.src === 'r') {
				ck = r.child ? '<span class="ck n">└</span>' : `<button type="button" class="ck" role="checkbox" aria-checked="${!r.off}" data-a="off" data-v="${r.id}" aria-label="${esc(nm)}を取得する">${r.off ? '' : I('check')}</button>`;
				w = [0, 1, 2, 3, 4, 5, 6, 'scenario'].filter((k) => r.m[k] !== undefined).map((k) => V.badge(T, k, r.m[k] !== 1)).join('');
			} else {
				ck = r.extra ? `<button type="button" class="ck ex" data-a="plan" data-v="${r.raw}" aria-label="${esc(r.n)}を計画に足す" title="計画に無いスキル。押すと計画に足す">${I('plus')}</button>` : `<button type="button" class="ck" role="checkbox" aria-checked="true" data-a="plan" data-v="${r.raw}" aria-label="${esc(r.n)}を因子周回の計画に入れる">${I('check')}</button>`;
				w = a || b ? starChip(a, 'A', r.raw) + starChip(b, 'B', r.raw) : T.P.length ? `<span class="lab" style="font-size:var(--row-count-size)">${V.listed(T).filter((p) => p.sum[r.raw]).length}人</span>` : '';
			}
			const loc = V.course.locOf(r), miss = loc.length > 0 && c && c.segments && loc.every((l) => !V.course.has(c, l[0]));
			let chip = loc.length && inPhase ? `<span class="lc ${miss ? 'no' : ''}" title="${loc.map((l) => l[2]).join('・')}${miss ? '（このコースに無し）' : ''}">${loc[0][1]}</span>` : '';
			if (r.unfit) chip += '<span class="lc" title="このレースで効かない（合計には入っています）">外</span>';
			return `<div class="u-row ${r.src === 'f' ? 'fa' : ''} ${r.uniq ? 'uq' : ev ? 'evo' : r.gold ? 'gold' : ''} ${r.off ? 'off' : ''} ${r.miss ? 'miss' : ''} t-${tone || ''}" data-key="${r.src}|${r.id}" data-id="${r.id}" data-raw="${r.raw || ''}" data-ef="${r.ef.join(' ')}" data-loc="${loc.map((l) => l[0]).join(' ')}" data-m="${Object.keys(r.m).filter((k) => r.m[k] === 1).join(' ')}">${eg(r.ef)}${ck}${r.src === 'f' && marked() ? V.from(T.marks[r.raw] || 'other') : ''}<button type="button" class="nm" data-a="sk" data-v="${r.id}" data-src="${r.src}" data-sk="${ev || r.shown || r.raw || r.id}"><span>${ev ? esc(nm) : cirName(r)}</span></button>${chip}${r.lv === 0 && r.src === 'r' && !r.uniq && !r.off ? '<span class="lv0" title="ヒントLv0">Lv0</span>' : W > 265 && r.lv ? `<span class="lab" style="font-size:var(--row-lv-size)">Lv${r.lv}</span>` : ''}<span class="p">${ptText(r)}</span><span class="w">${w}</span></div>`;
		}

		/* ---- 一覧の面 ---- */
		/** 因子周回が1か所にまとまっている並びか（由来の印はこのときだけ出す） */
		const marked = () => V.gather || T.S.view === 'source';
		const effCounts = (g, skip) => { const o = {}; [...g.r.filter((x) => !x.off && !x.child), ...g.f].forEach((r) => { o[r.ef[0]] = (o[r.ef[0]] || 0) + 1; if (r.ef.indexOf('nobi') > 0) o.nobi = (o.nobi || 0) + 1; }); const L = { speed: '速', front: '前', accel: '加', nobi: '伸' }; return `<div class="efc">${V.EFO.filter((e) => o[e] && e !== skip).map((e) => `<span>${eg(e)}${L[e] ? `<em>${L[e]}</em>` : ''}${o[e]}</span>`).join('')}</div>`; };
		function notCounted(D) {
			const off = D.rows.filter((r) => r.off).length, L = [];
			if (D.bad.length) L.push(['bad', 'このレースで効かない', D.bad.length]);
			if (off) L.push(['offl', '取得しない', off]);
			const un = D.res.unconfirmed || [], no = D.res.missing || [], bad = [];
			if (un.length) bad.push(`<button type="button" data-a="unconf"><span>αテスト中：イベントスキル未収録</span><b>${new Set(un.map((u) => u.cardId)).size}種</b></button>`);
			if (no.length) bad.push(`<p>読み込めないものがあります（収録データが変わった可能性があります）</p>`);
			if (X.skillPtData.meta.rules !== 'ok' || X.skillPtData.meta.skillPt === 'failed') bad.push('<p>Pt のデータを読み込めませんでした</p>');
			else if (X.skillPtData.meta.stepUp === 'failed') bad.push('<p>下位のデータを読み込めませんでした</p>');
			const alert = bad.length ? `<div class="u-notcounted alert z-r">${bad.join('')}</div>` : '';
			return alert + (!L.length ? '' : `<div class="u-notcounted z-r"><h3>数えていないスキル</h3>${L.map((l) => `<button type="button" data-a="ncl" data-v="${l[0]}"><span>${l[1]}</span><b>${l[2]}種</b></button>`).join('')}</div>`);
		}
		/** まとまりを T 本の列に分ける。段階の並べ方では、長い段から列を増やす */
		function layout(G, n, ph) {
			if (ph) {
				const k = G.map(() => 1);
				for (let s = k.length; s < n; s++) { let bi = 0, bv = -1; G.forEach((g, i) => { const v = Math.ceil(g.rows.length / k[i]); if (v > bv) { bv = v; bi = i; } }); k[bi]++; }
				return { cols: G.map((g, i) => ({ w: k[i], gs: [{ g: g, k: k[i] }] })), max: Math.max(1, ...G.map((g, i) => Math.ceil(g.rows.length / k[i]))) };
			}
			const tot = G.reduce((s, g) => s + g.rows.length + 3, 0);
			for (let cap = Math.max(4, Math.ceil(tot / n)); cap < 400; cap++) {
				const cols = [];
				let cur = null;
				for (const g of G) {
					const c = g.rows.length;
					if (cur && !g.fac && cur.w === 1 && cur.h + c + 3 <= cap) { cur.gs.push({ g: g, k: 1 }); cur.h += c + 3; continue; }
					const k = Math.max(1, Math.ceil(c / (cap - 3)));
					cur = { w: k, h: k > 1 ? cap : c + 3, gs: [{ g: g, k: k }] };
					cols.push(cur);
				}
				if (cols.reduce((s, c) => s + c.w, 0) <= n) return { cols: cols, max: cap };
			}
			return { cols: [{ w: 1, gs: G.map((g) => ({ g: g, k: 1 })) }], max: tot };
		}
		/** 1本の列の行を、本育成と因子周回の続きごとに包む */
		function zoned(L, W, inPhase, fac) {
			let z = null, out = '';
			L.forEach((r) => { const k = fac || r.h === 'f' || r.uqr || r.src === 'f' ? 'f' : r.h === 'loc' ? '' : 'r'; if (k !== z) { if (z !== null) out += '</div>'; out += `<div class="zn${k ? ' z-' + k : ''}">`; z = k; } out += rowHtml(r, W, inPhase); });
			return out + (z === null ? '' : '</div>');
		}
		function boardOnce() {
			const el = T.$('#us-board'), S = T.S, D = T.D, course = D.course = V.course.of(D.race), ph = S.view === 'phase', G = T.M.groups(D);
			const head = ph ? val('course-head-h') : val('board-head-h'), strip = ph ? 0 : 44, W = el.clientWidth - 28, H = el.clientHeight - (tall() ? 17 : 11) - strip;
			const gap = val('board-cols-gap'), minW = val('board-col-min-w'), split = val('board-split-gap'), maxT = Math.max(3, Math.floor((W + gap) / (minW + gap))), rp = tall() ? val('row-pitch-tall') : short() ? val('row-pitch-short') : val('row-pitch');
			let best = null;
			for (let n = Math.min(4, maxT); n <= maxT; n++) { best = layout(G, n, ph); if (best.max * rp + head <= H) break; }
			const RH = Math.max(18, Math.min(val('row-h-max'), Math.floor((H - (ph ? head + 2 : 22)) / best.max))), wide = (c) => (c.gs[0].g.fac ? 1.14 : 1), units = best.cols.reduce((s, c) => s + c.w * wide(c), 0);
			const cw = (W - gap * (best.cols.length - 1) - best.cols.reduce((s, c) => s + (c.w - 1) * split, 0)) / units, nc = notCounted(D);
			const hh = best.cols.map((c) => c.gs.reduce((s, x) => s + x.g.rows.length / x.k + 3, 0)), nci = ph ? 0 : hh.indexOf(Math.min(...hh));
			el.style.setProperty('--row-h-now', RH + 'px');
			el.style.setProperty('--row-name-size-now', val(cw > 240 ? (RH > 23 ? 'row-name-size-roomy' : 'row-name-size-wide') : 'row-name-size') + 'px');
			el.style.setProperty('--row-src-w-now', val(cw > 230 ? 'row-src-w-wide' : 'row-src-w') + 'px');
			el.classList.toggle('tight', (S.view === 'source' && cw < 200) || cw < 150);
			const dist = course ? course.distance : (D.race && D.race.distance) || 1200, bounds = [0, dist / 6, dist * 2 / 3, dist];
			const full = ph ? '' : `<div class="cs-full"><span class="cs-name">コース</span>${V.course.slice(course, 0, bounds[1], W * 0.17 - 50, 0)}${V.course.slice(course, bounds[1], bounds[2], W * 0.5, 1)}${V.course.slice(course, bounds[2], dist, W * 0.33, 2)}</div>`;
			// 集めた因子周回は、画面では右・キーボードの順では先頭（因子周回の欄のすぐ次）
			const order = best.cols.map((c, ci) => ci).sort((x, y) => (best.cols[y].gs[0].g.fac ? 1 : 0) - (best.cols[x].gs[0].g.fac ? 1 : 0) || x - y);
			el.innerHTML = full + `<div class="cols ${T.U.fx ? 'dim' : ''}">${order.map((ci) => {
				const c = best.cols[ci];
				const fw = cw * wide(c), cww = c.w * fw + (c.w - 1) * split;
				return `<div class="st" style="width:${cww}px;flex:none;order:${c.gs[0].g.fac ? 1 : 0}">${c.gs.map(({ g, k }) => {
					const parts = [];
					let rest = g.rows.slice();
					for (let i = 0; i < k; i++) { let n = Math.ceil(rest.length / (k - i)); if (rest[n - 1] && rest[n - 1].h) n--; while (rest[n] && rest[n].child && n > 1) n--; parts.push(rest.slice(0, n)); rest = rest.slice(n); }
					const pi = ph && !g.fac ? g.phase : -1, title = `<header class="u-phasehead ${pi === 3 ? 'any' : ph && !g.fac ? '' : 'z'}"${pi >= 0 && pi < 3 ? ` data-phase="${pi}"` : ''}>${g.no !== undefined ? V.badge(T, g.no) : ''}<b><i>${esc(g.n)}</i></b><span class="sp"></span><span class="v">${fmt(g.pt)}<small> Pt</small></span><span class="kk">${g.cnt}種</span></header>`;
					const always = pi === 3 ? g.rows.find((x) => x.cat === '常時') : null, same = always && always.n === [...g.r.filter((x) => !x.off && !x.child), ...g.f].filter((x) => x.ef[0] === 'passive').length;
					const sub = g.k === 'fac' ? `<div class="chead fhead" data-key="fac">${title}${g.f.length ? `<div class="flegend">${V.FROM.map((x) => `<span>${V.from(x[0])}${x[1]}</span>`).join('')}</div>` : ''}${effCounts(g)}</div>` : ph ? `<div class="chead" data-key="${g.k}">${title}${pi < 3 ? V.course.slice(course, bounds[pi], bounds[pi + 1], cww, pi) : ''}${effCounts(g, same ? 'passive' : '')}</div>` : title + effCounts(g);
					return `<section class="gp${g.k === 'fac' ? ' gz-f' + (g.fac ? ' gath' : '') : S.view === 'source' ? ' gz-r' : ''}${g.no !== undefined && g.k !== 'fac' ? ` by k${typeOf(T, g.no)}` : ''}"${pi >= 0 && pi < 3 ? ` data-ph="${pi}"` : ''}>${sub}<div class="rs">${parts.map((p) => `<div class="rc">${zoned(p, fw, pi >= 0 && pi < 3, g.k === 'fac')}</div>`).join('')}</div></section>`;
				}).join('')}${ci === nci ? nc : ''}</div>`;
			}).join('')}</div>`;
			return el.scrollHeight - el.clientHeight;
		}
		/** 描いたあとの仕上げ（高さは変わらないので、列の幅を決めるための描き直しでは行わない） */
		function finish(el) {
			// 幅は先に全部読み、書くのはあとでまとめる（1つずつ読み書きすると、行の数だけ配置の計算が走る）
			const sq = val('row-name-squeeze');
			T.$$('#us-board .nm span').map((s) => [s, s.offsetWidth, s.parentElement.clientWidth]).forEach(([s, w, max]) => { if (w > max) { if (max > 0) s.style.transform = `scaleX(${Math.max(sq, max / w).toFixed(3)})`; s.parentElement.title = s.textContent; } });
			T.$$('#us-board .u-phasehead b i').forEach((s) => squeeze(s, s.parentElement.clientWidth, 0.5));
			// 効果ごとの数は、切れると「無い」と読める。入るまで、間・字・絵の順に詰める
			T.$$('#us-board .efc').filter((e) => e.scrollWidth > e.clientWidth).forEach((e) => ['t1', 't2', 't3'].some((c) => { e.classList.add(c); return e.scrollWidth <= e.clientWidth; }));
			// 縦の線は最後の行で止める（1本目の列が、隣の列より短いことがある）
			T.$$('#us-board .rc:first-child:not(:last-child)').map((c) => [c.closest('.gp'), UmaPc.rect(c.parentElement).bottom - UmaPc.rect(c).bottom]).forEach(([g, d]) => { if (d > 0) g.style.setProperty('--tail', d + 'px'); });
			V.course.even(el, '.chead>');
			V.course.even(el, '.cs-full>');
			V.ruler.set(T.D.course);
			View.light();
			View.ring();
		}
		View.board = function () {
			V.ruler.close();
			const el = T.$('#us-board'), S = T.S, keep = el.scrollTop;
			if (!S.uma && !S.cards.some(Boolean) && !S.plan.length) { el.innerHTML = '<div class="u-empty"><span>育成ウマ娘とサポカを選ぶと、スキルが出ます。</span><button type="button" class="u-btn p" data-a="uma">育成ウマ娘を選ぶ</button></div>'; View.ring(); return; }
			el.classList.remove('dense');
			T.body.style.removeProperty('--board-col-min-w');
			// 同じ条件で前に決まった列の幅があれば、はじめからそれで描く（集める・戻すを速くする）
			const memo = View.fit = View.fit || new Map(), mk = [V.gather, !!T.U.panel, S.view, el.clientWidth, el.clientHeight, T.stamp].join();
			if (View.fitOf !== T.stamp) { memo.clear(); View.fitOf = T.stamp; }
			if (memo.has(mk)) {
				const w0 = memo.get(mk);
				if (w0) { el.classList.add('dense'); T.body.style.setProperty('--board-col-min-w', w0 + 'px'); }
				boardOnce();
				finish(el);
				el.scrollTop = keep;
				return;
			}
			let used = 0;
			let over = boardOnce();
			// 行が1画面に入らないときだけ、列の幅を詰めて列を増やす
			for (const w of T.U.panel ? [148] : [148, 138, 130]) {
				if ((T.U.panel && !V.gather) || over <= 1) break;
				el.classList.add('dense');
				T.body.style.setProperty('--board-col-min-w', w + 'px');
				over = boardOnce();
				used = w;
			}
			finish(el);
			memo.set(mk, used);
			el.scrollTop = keep;
		};
		/** カーソルを当てたスキルが効かない所を、コースの帯で薄くする。from が無ければ元に戻す */
		View.band = function (from) {
			const cols = T.$('#us-board .cols'), r = from && from.closest('#us-board .u-row'), keys = r ? (r.dataset.loc || '').split(' ').filter(Boolean) : [];
			if (!cols) return;
			cols.classList.remove('part', 'slope');
			T.$$('#us-board .here').forEach((x) => x.classList.remove('here'));
			if (!keys.length) return;
			let a = r;
			while (a.id !== 'us-board' && !a.querySelector('svg.cs')) a = a.parentElement;
			a.querySelectorAll('svg.cs .cs-s,svg.cs .cs-l').forEach((x) => {
				if (!keys.some((k) => (x.dataset.k || '').split(' ').includes(k))) return;
				x.classList.add('here');
				for (let n = x.nextElementSibling; n && n.matches('.cs-t'); n = n.nextElementSibling) n.classList.add('here');
			});
			cols.classList.add('part');
			cols.classList.toggle('slope', keys.some((k) => k === 'u' || k === 'd'));
		};
		/** 効果を選んでいるときの目立たせ */
		View.light = function () {
			const fx = T.U.fx, c = T.$('#us-board .cols'), F = T.fset;
			if (c) c.classList.toggle('dim', !!fx || !!F);
			if (F) { T.$$('#us-board .u-row').forEach((r) => r.classList.toggle('hit', r.dataset.key[0] === 'f' && F.has(r.dataset.raw))); return; }
			T.$$('#us-board .u-row').forEach((r) => r.classList.toggle('hit', !!fx && (r.dataset.ef || '').split(' ').includes(fx)));
		};
		/* ---- 因子周回を右に集める・戻す ---- */
		const MS = 420, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
		const spots = () => new Map(T.$$('#us-board [data-key]').map((e) => [e.dataset.key, UmaPc.rect(e)]));
		/** 並べ替える前の場所から、新しい場所へ動かす。途中で切り替わっても、いま見えている場所から続ける */
		View.gather = function (on) { if (V.gather !== on) View.move(on); };
		/** 集める形があるか。「入手元」はもともと1か所にまとまっていて、因子周回が空なら動く行が無い */
		View.canGather = () => T.S.view !== 'source' && T.D.fr.length > 0;
		/* 因子周回の行と、集めた欄をつなぐ枠。乗せているあいだは行のまわりに線が伸び（T.charge）、集まると欄まで広がり、離れると薄くなって消える（T.leaving）。
		   どれも始めた時刻から数えるので、途中で描き直しても続きから進む */
		const HOLD = 150, GONE = 200, path = (d) => `<path pathLength="1" d="${d}"/>`;
		let ringAn = null, raf = 0, grown = 0, geo = null;
		/** 行（r）と集めた欄（c）の場所。画面の左上から数える */
		const ringAt = () => {
			const b = UmaPc.rect(T.$('.lr2')), g = V.gather && T.$('#us-board .gath'), r = { l: b.left + 3, t: b.top + 1, r: b.right - 6, b: b.bottom - 2 };
			if (!g) return { r: r, c: null };
			const q = UmaPc.rect(g), c = { l: q.left - 4, r: q.right + 4, b: Math.max(r.b, q.bottom + 4) };
			if (Math.abs(r.r - c.r) < 48) c.r = r.r;   // 少しのずれは、行の右端にそろえて段を作らない
			return { r: r, c: c };
		};
		/** その場所が、枠の内側の、行と集めた欄のあいだか */
		View.inRing = (x, y) => { const g = V.gather && geo && geo.c ? geo : null; return !!g && x >= g.c.l && x <= g.c.r && y >= g.r.b && y <= g.c.b; };
		View.ring = function () {
			const el = T.$('#us-ring'), t = T.leaving;
			cancelAnimationFrame(raf);
			if (ringAn) { ringAn.cancel(); ringAn = null; }
			if (!el) return;
			geo = V.gather || T.charge ? ringAt() : null;
			if (!geo || (V.gather && !geo.c)) { geo = null; el.innerHTML = ''; return; }
			// 盤の下の端で切る（盤をスクロールしても、下の親の段にかからない）
			const o = UmaPc.rect(el), { r, c } = geo;
			el.style.height = Math.max(0, UmaPc.rect(T.$('#us-board')).bottom - o.top) + 'px';
			const X = (v) => (v - o.left).toFixed(1), Y = (v) => (v - o.top).toFixed(1), row = `M${X(r.l)} ${Y(r.t)}H${X(r.r)}`, soft = !calm();
			const step = () => {
				const now = performance.now();
				if (V.gather) {
					const k = soft ? Math.min(1, (now - grown) / MS) : 1, y = r.b + (c.b - r.b) * (1 - Math.pow(1 - k, 3));
					el.innerHTML = path(`${row}${c.r < r.r ? `V${Y(r.b)}H${X(c.r)}` : ''}V${Y(y)}H${X(c.l)}V${Y(r.b)}H${X(r.l)}Z`);
					if (k < 1) raf = requestAnimationFrame(step);
					return;
				}
				const ch = T.charge, k = ch && Math.max(0, Math.min(1, ((ch.gone || now) - ch.at - HOLD) / (ch.ms - HOLD))), a = ch && ch.gone ? 1 - (now - ch.gone) / GONE : 1;
				if (!ch || a <= 0) { T.charge = null; el.innerHTML = ''; return; }
				const m = Y((r.t + r.b) / 2);
				el.innerHTML = !k ? '' : soft ? [r.t, r.b].map((y) => path(`M${X(r.l)} ${m}V${Y(y)}H${X(r.r)}V${m}`)).join('') : path(`${row}V${Y(r.b)}H${X(r.l)}Z`);
				[...el.children].forEach((p) => { if (soft) { p.style.strokeDasharray = '1 1'; p.style.strokeDashoffset = 1 - k; } p.style.opacity = a * (soft ? 1 : Math.floor(k * 3 + .001) / 3); });
				raf = requestAnimationFrame(step);
			};
			step();
			if (V.gather && t && el.animate) ringAn = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t.ms, delay: t.at - performance.now(), fill: 'both', easing: calm() ? 'steps(4,end)' : 'linear' });
		};
		/** on … 因子周回を集めた形か。draw … 盤のほかに描き直すもの */
		View.move = function (on, draw) {
			const turn = V.gather !== on, el = T.$('#us-board'), was = spots(), f = T.root.activeElement, fr = f && el.contains(f) && f.closest('[data-key]'), fk = fr && [fr.dataset.key, f.dataset.a];
			V.gather = on;
			if (turn) grown = on ? performance.now() : 0;
			if (draw) draw();
			View.board();
			if (fk) { const n = T.$(`#us-board [data-key="${CSS.escape(fk[0])}"] [data-a="${fk[1]}"]`); if (n) n.focus({ preventScroll: true }); }
			if (calm()) return;
			const box = UmaPc.rect(el), ease = 'cubic-bezier(.3,.1,.2,1)';
			// 集めるときは元の列、戻すときは行き先の列ごとに、右から順に動き出す。本育成の行はそのあいだ薄くして、動く行を見分けやすくする
			const all = T.$$('#us-board [data-key]'), src = (e) => { const x = on ? was.get(e.dataset.key) : UmaPc.rect(e); return x ? Math.round(x.left) : 0; };
			const cols = [...new Set(all.filter((e) => e.dataset.key[0] === 'f' && e.matches('.u-row')).map(src))].sort((x, y) => y - x);
			// 場所は先に全部読む。動かし始めてから読むと、行の数だけ配置の計算が走る
			all.map((e) => [e, was.get(e.dataset.key), UmaPc.rect(e), e.dataset.key[0] === 'f' && e.matches('.u-row'), src(e)]).forEach(([e, a, b, fac, from]) => {
				if (!a) { if (turn) e.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { duration: e.dataset.key === 'fac' ? MS / 3 : MS, easing: 'linear' }); return; }
				const dx = a.left - b.left, dy = a.top - b.top;
				if (turn && !fac && e.matches('.u-row')) e.animate([{ opacity: .3 }, { opacity: .3, offset: .7 }, { opacity: 1 }], { duration: MS + 150 });
				if (Math.abs(dx) + Math.abs(dy) < 1 || (a.top > box.bottom && b.top > box.bottom)) return;
				if (fac && turn) e.classList.add('fly');
				const an = e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: MS, delay: fac && turn ? Math.min(180, cols.indexOf(from) * 30) : 0, easing: ease, fill: 'backwards' });
				an.onfinish = () => e.classList.remove('fly');
			});
			if (turn) T.$$('#us-board .u-subhead').forEach((e) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MS, easing: 'ease-in' }));
		};
		return View;
	};
})();
