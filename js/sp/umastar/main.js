/* js/sp/umastar/main.js — スマホ版の画面：UmaStar の本育成・因子周回と小窓。登録の形は js/pc/README.md の 10。
 * 計算と、小窓の中身は js/pc/umastar/ のファイルを読んで使う。右の欄（T.Panel）は、下から出る小窓の中に描く。
 * 保存は sets.ops・roster.ops・core.outside を呼ぶだけで、呼ぶと refresh('changed') が届いて描き直す。
 * ③の中身は js/sp/import/ が作る（UmaPc.spImport）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const I = (n) => UmaPc.icon(n);
	const T = { U: { panel: null, step: 1, fx: null, q: '', type: 0, flt: null, lim: 40, osu: 'out' }, P: [], stamp: 0 };
	let A = null, Out = null, W = null, timer = 0, stale = true, mounted = null, pager = null;
	/* ③。imp は置き場を作ったあとの部品、impState は段の下の小さい字に使う */
	let imp = null, impMaking = false, impState = { any: false, busy: false };
	/* 小窓は1つだけ。欄の小窓（panel）の上に重ねる小窓（child）は、閉じると欄の小窓に戻す */
	let panelShown = false, child = false, swapping = false;
	const soon = () => { if (!timer) timer = setTimeout(() => { timer = 0; paint(); }, 0); };

	function calc() {
		const cur = T.bridge.sets.getCurrent();
		T.roster = T.bridge.roster.getRoster(); T.set = cur.set;
		T.M.forget();
		T.D = T.M.build({ roster: T.roster, current: cur, summary: T.bridge.sets.getSetSummary(), view: UmaPc.prefs.get('umastar.view', 'phase') === 'effect' ? 'effect' : 'phase', A: null, B: null, basis: 'plan', parent: () => null });
		T.S = T.D.S;
		UmaPc.setRace(T.S.race);
		T.PT = T.M.valuesOf(T.roster, T.set);
		T.marks = T.bridge.sets.getMarkerKinds() || {};
		// ◎と○を切り替えられるスキル（id → 本育成 r・因子周回 f）。両方にあるものは、本育成の側を切り替える（PC版と同じ）
		const fc = T.S.noPlan ? null : T.bridge.sets.getFactorCircles();
		T.cir = new Map((fc ? fc.candidates : []).map((c) => [c[0], 'f']).concat(T.D.rows.filter((r) => r.circle).map((r) => [r.id, 'r'])));
		T.cirUp = (id) => !(T.cir.get(id) === 'r' ? T.roster.keepCircleIds || [] : T.S.keep).includes(id);
		T.stamp++;
		stale = false;
	}
	const visible = () => !!mounted && UmaPc.form() === 'sp' && T.body.isConnected && !!T.body.clientWidth;
	/* 「脚質オススメ」の欄は、脚質・レース・距離・バ場が変わったら取り直して、チェックもその脚質の初めの状態に付け直す */
	const styKey = () => JSON.stringify([T.S.style, T.S.race && T.S.race.id, T.S.dist, T.S.surf, T.S.noPlan]);
	async function styLoad(p) {
		const key = p.key = styKey();
		p.plan = null; p.pick = new Set();
		const plan = await T.bridge.sets.ops.getStylePlan();
		if (p.key !== key) return;
		p.plan = plan;
		if (plan.ok) plan.sections.forEach((s) => s.rows.forEach((r) => { if (r.defaultOn && !r.gray) p.pick.add(r.id); }));
		if (T.U.panel === p && !child) T.Panel.draw();
	}
	const styWatch = () => { const p = T.U.panel; if (p && p.t === 'sty' && p.key !== styKey()) styLoad(p); };
	function paint() {
		if (!visible()) { stale = true; return; }
		if (stale) calc();
		draw.head();
		T.body.classList.toggle('s3', T.U.step === 3);
		if (T.U.step === 3) { T.body.classList.remove('z-r'); T.body.classList.add('z-f'); makeImport(); }
		else { draw.tools(); draw.lineup(); draw.pages(); }
		draw.foot();
		styWatch();
		syncPanel();
	}

	function makeImport() {
		if (imp) { imp.update(); return; }
		if (impMaking) return;
		impMaking = true;
		UmaPc.spImport.create(q('.us-imp'), { bridge: T.bridge, shell: T.shell, onChange: (s) => {
			if (s.any === impState.any && s.busy === impState.busy) return;
			impState = s;
			if (mounted && !stale) draw.foot();
		} }).then((x) => { imp = x; }, (e) => { impMaking = false; console.error('[UmaPc] 取り込み', e); });
	}

	/* ---- 小窓 ---- */
	const popBox = () => T.root.querySelector('#pop');
	function openRaw(title, fill, onClose, at) {
		swapping = true;
		T.shell.openPop(title, fill, onClose, at);
		swapping = false;
	}
	const sheetClass = (on) => popBox().classList.toggle('us-sheet', on);
	function panelClosed() {
		panelShown = false;
		sheetClass(false);
		if (!swapping) T.U.panel = null;
	}
	function showPanel() {
		openRaw('', (box) => {
			box.classList.add('us');
			box.innerHTML = '<div id="us-pan"></div>';
			wire(box);
		}, panelClosed, { center: true });
		panelShown = true;
		sheetClass(true);
	}
	function syncPanel() {
		if (child) return;
		if (!T.U.panel) { if (panelShown) T.shell.closePop(); return; }
		if (!panelShown) showPanel();
		T.Panel.draw();
	}
	function childClosed() {
		if (swapping) return;
		child = false;
		if (T.U.panel && UmaPc.form() === 'sp') { showPanel(); T.Panel.draw(); }
	}
	/** 名前の小窓（選ぶ・確かめる）。z は本育成（r）か因子周回（f）の札 */
	function pop(title, html, z, at) {
		openRaw(title, (box) => {
			box.classList.add('us');
			if (z) box.previousElementSibling.insertAdjacentHTML('afterbegin', W.zoneChip(z));
			box.innerHTML = html;
			wire(box);
		}, childClosed, at);
		child = true;
	}
	const popHide = () => { if (child) T.shell.closePop(); };
	const canImport = () => !!UmaPc.spImport;
	/** 本育成の知らせ（今の画面の①に出る文） */
	function notes() {
		const res = T.D.res, L = [], pd = T.X.skillPtData, u = res.unconfirmed || [], lack = res.missing || [];
		if (u.length) L.push('αテスト中：イベントスキル未収録（' + new Set(u.map((x) => x.cardId)).size + '種）<br>' + u.map((x) => esc(x.label + ' の' + x.what)).join('<br>'));
		if (lack.length) L.push('読み込めないものがあります（収録データが変わった可能性があります）: ' + esc(lack.map((x) => x.id).join(' / ')));
		const p = ptDetail();
		if (!p) L.push('Pt のデータを読み込めませんでした');
		else {
			if (pd.meta && pd.meta.stepUp === 'failed') L.push('下位のデータを読み込めませんでした');
			if (p.unknownLevelSkillIds.length) L.push('ヒントLvが不明なスキル' + p.unknownLevelSkillIds.length + '種は Lv0 として計算しています');
		}
		return L;
	}
	/** 今の画面の「合計」の小窓と同じ内訳。読めなければ null */
	function ptDetail() {
		const inp = T.X.rosterPtInputsOf(T.roster);
		if (inp.status !== 'ok') return null;
		const pd = T.X.skillPtData;
		if (!pd.rules) return null;
		const p = T.X.computeRosterPt({ sources: inp.sources, rules: pd.rules, skillPt: pd.skillPt, stepUp: pd.stepUp, statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, offSkillIds: inp.offIds });
		return p.ok ? p : null;
	}
	function totalHtml() {
		const D = T.D, line = (s) => `<p class="us-note">${s}</p>`;
		let h = `<dl><dt>本育成</dt><dd>${fmt(D.rTot)} Pt／${D.rKinds}種</dd><dt>因子周回</dt><dd>${fmt(D.fTot)} Pt（継承固有 ${fmt(D.uq)}・共通スキル ${fmt(D.fTot - D.uq)}）</dd><dt>合計</dt><dd>${fmt(D.total)} Pt${D.unpriced ? `＋未収録 ${D.unpriced}種` : ''}</dd></dl>`;
		const b = T.bridge.roster.ops.ptBreakdown();
		return h + ((b && b.lines) || []).map(line).join('');
	}
	/** 入れ替えたときの合計の差。入れられないときは理由の短い文 */
	function swapDiff(o) {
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
	}

	/* ---- 描く ---- */
	const draw = {};
	const esc = (s) => W.esc(s), fmt = (n) => W.fmt(n);
	const q = (s) => T.body.querySelector(s);
	const btn = (a, text, extra) => `<button type="button" class="u-btn s" data-a="${a}"${extra || ''}>${text}</button>`;
	const isEmpty = () => !T.S.uma && !T.S.cards.some(Boolean);
	/** 見える字は小さい札にして、上に透明な選択欄（16px。iPhone が押したときに拡大しない）を重ねる */
	const picker = (cls, key, label, list, cur) => `<label class="us-sel ${cls}"><span>${(list.find((x) => x[0] === cur) || list[0])[1]}</span>${I('chevron-down')}<select class="${cls}" data-c="${key}" aria-label="${label}">${list.map(([k, n]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
	const raceName = () => (T.S.noPlan ? T.core.outside.NO_PLAN_LABEL : T.S.race ? T.X.raceShortText(T.S.race) || T.S.race.name || '' : 'レースを選ぶ');

	draw.head = function () {
		const S = T.S, D = T.D, t = D.total, u = S.use, lack = u === null ? null : u - t, mx = Math.max(t, u || 0, 1) * 1.04, w = (v) => (100 * v / mx).toFixed(2) + '%';
		T.top.innerHTML = `<button type="button" class="us-setb" data-a="sets"><span>${esc(S.name || '無題（新規）')}</span>${I('chevron-down')}</button>`;
		q('.us-tf').innerHTML = `<button type="button" class="us-tot ${lack !== null && lack < 0 ? 'short' : ''}" data-a="total" aria-label="合計の式">${fmt(t)}</button>` +
			`<button type="button" class="us-use" data-a="use" aria-label="使えるPt を変える"><span>/ ${u === null ? '使えるPt' : fmt(u) + ' Pt'}</span>${lack === null ? '' : `<b class="${lack < 0 ? 'short' : ''}">${lack < 0 ? '不足' : '余り'} ${fmt(Math.abs(lack))}</b>`}</button><i class="sp"></i>` +
			`<button type="button" class="us-rc" data-a="race"><span>${esc(raceName())}</span>▾</button>` +
			picker('us-style', 'style', '脚質', [['', '脚質']].concat(UmaPc.umastar.STY), S.style || '') +
			`<span class="us-g" aria-hidden="true"><i class="o" style="width:${w(D.rTot)}"></i><i class="f" style="width:${w(D.fTot)}"></i>${u === null ? '' : `<i class="gate" style="left:${w(u)}"></i>`}</span>`;
	};

	const statusName = (x) => (x.id === 'none' ? '割引なし' : x.label);
	const statuses = () => T.M.rules().statuses || [];
	const unfitIds = () => T.S.plan.filter((id) => !T.D.fits(id));
	function counted() {
		const D = T.D;
		if (T.U.step === 2) { const n = unfitIds().length; return n ? btn('ncl', `効かない ${n}`, ' data-v="pbad"') : ''; }
		const off = D.rows.filter((r) => r.off).length, n = notes().length;
		const un = T.openEvents().length;
		return (un ? btn('pick', `未選択 ${un}`) : '') + (D.evoPlan && D.evoPlan.b.alert ? btn('evo', '進化を確認 !') : '') + [['maybe', '選び方しだい', D.maybe.length], ['bad', '効かない', D.bad.length], ['offl', '取得しない', off]].filter((x) => x[2]).map((x) => btn('ncl', `${x[1]} ${x[2]}`, ` data-v="${x[0]}"`)).join('') + (n ? btn('note', `注意 ${n}`) : '');
	}
	/** 本育成・因子周回の道具。低い画面では、同じ中身を「⋯」の中に出す */
	function toolsHtml() {
		const S = T.S, D = T.D, V = UmaPc.umastar, view = S.view;
		const c4 = D.evoPlan ? D.evoPlan.count : null, evAny = D.evoPlan && (D.evoPlan.a.length + D.evoPlan.b.entries.length) > 0;
		const st = statuses().find((x) => x.id === S.status);
		if (T.U.step === 3) return '';
		const own = T.U.step === 1
			? btn('evo', `進化 ${c4 ? c4.a + c4.b : 0}/${c4 ? c4.max : 4}`, evAny ? '' : ' disabled') + btn('stp', st ? statusName(st) : '割引なし') + btn('umalv', `覚醒Lv${S.umaLv === 5 ? 7 : 5}`)
			: btn('uq', `固有${S.uqN}種 Lv${S.uqLv}`) + btn('plv', `共通 Lv${S.parLv}`) + btn('osu', I('spark') + 'オススメ');
		return counted() + own + `<button type="button" class="u-btn s ${T.U.fx ? 'p' : ''}" data-a="fxs">${T.U.fx ? I('ef-' + T.U.fx) + V.EFN[T.U.fx] : '効果'}</button>` +
			picker('us-view', 'view', '並べ方', [['phase', '区間別'], ['effect', '効果別']], view) +
			btn('undo', I('undo'), ` aria-label="元に戻す"${T.core.undoCount() ? '' : ' disabled'}`) +
			btn('reset', I('reset'), ` aria-label="${V.zoneName[T.U.step === 1 ? 'r' : 'f']}をリセット"`);
	}
	draw.tools = function () {
		const e = q('.us-tl'), keep = e.scrollLeft, z = T.U.step === 1 ? 'r' : 'f';
		e.innerHTML = toolsHtml();
		e.scrollLeft = keep;
		T.body.classList.toggle('z-r', z === 'r');
		T.body.classList.toggle('z-f', z === 'f');
	};

	const twoLines = (name) => { const n = (name || '').replace(/[・＝ ]/g, ''); return esc(n.slice(0, 3)) + '<br>' + esc(n.slice(3, 6)); };
	const typeIcon = (t) => UmaPc.umastar.typeImg(t);
	const openCount = (k) => T.openEvents().filter((x) => x.m === k).length;
	const bang = (k) => (openCount(k) ? `<i class="us-bang" title="未選択 ${openCount(k)}件">!</i>` : '');
	const memCount = (k) => T.D.rows.filter((r) => r.m[k] === 1 && !r.off && !r.child).length;
	draw.lineup = function () {
		const S = T.S, D = T.D, e = q('.us-lu');
		if (T.U.step === 2) {
			e.classList.add('six');
			e.innerHTML = S.fcards.map((id, i) => {
				const c = id && T.card(id);
				if (!c) return `<button type="button" class="us-mh e" data-a="fcard" data-v="${i}" aria-label="因子周回の${i + 1}枚目のサポカを選ぶ">＋</button>`;
				const n = T.facOf(id).cnt.length;
				return `<button type="button" class="us-mh" data-a="fcard" data-v="${i}" aria-label="因子周回の${i + 1}枚目：[${esc(c.title)}]${esc(c.charaName)} ${n}種"><span class="mi">${typeIcon(c.typeOrder)}${n}</span><b>${twoLines(c.charaName)}</b></button>`;
			}).join('');
			return;
		}
		e.classList.remove('six');
		const u = T.uma(S.uma), scen = D.members.find((m) => m.key === 'scenario');
		const tile = (a, v, k, no, icon, name, label) => `<button type="button" class="us-mh" data-a="${a}"${v === null ? '' : ` data-v="${v}"`} aria-label="${label} ${memCount(k)}種">${no ? `<em>${no}</em>` : ''}<span class="mi">${icon}${memCount(k)}</span><b>${name}</b>${bang(k)}</button>`;
		e.innerHTML = (u ? tile('uma', null, 0, '', UmaPc.umastar.umaImg(u.charaName, 16), twoLines(u.charaName), `育成ウマ娘：[${esc(u.title)}]${esc(u.charaName)}`) : '<button type="button" class="us-mh e" data-a="uma" aria-label="育成ウマ娘を選ぶ">＋</button>') +
			S.cards.map((id, i) => { const c = id && T.card(id); return c ? tile('card', i, i + 1, i + 1, typeIcon(c.typeOrder), twoLines(c.charaName), `${i + 1}枚目：[${esc(c.title)}]${esc(c.charaName)}`) : `<button type="button" class="us-mh e" data-a="card" data-v="${i}" aria-label="${i + 1}枚目のサポカを選ぶ">＋</button>`; }).join('') +
			(scen ? tile('mem', null, 'scenario', '', `<span class="u-typebadge k7">${W.MARK.scenario}</span>`, 'シナ<br>リオ', 'シナリオ') : '<button type="button" class="us-mh e" disabled aria-label="シナリオ">－</button>');
	};

	const ptText = (r) => (r.uniq || r.off ? '' : r.own ? '済' : r.unpriced ? '未収録' : r.pt < 0 ? '−' + -r.pt : r.pt);
	/* 行の右の札。字は PC版と同じ所（model.js の V.MARK）で決まる。字が空の出どころには札を出さない */
	const srcMarks = (r) => [0, 1, 2, 3, 4, 5, 6, 'scenario'].filter((k) => r.m[k] !== undefined && (k !== 0 || W.MARK.uma)).slice(0, 3).map((k) => {
		const t = k === 0 ? 0 : k === 'scenario' ? 7 : T.M.typ(T.card(T.S.cards[k - 1]));
		return `<i class="k${t}${r.m[k] === 1 ? '' : ' may'}">${k === 0 ? W.MARK.uma : k === 'scenario' ? W.MARK.scenario : k}</i>`;
	}).join('');
	function cell(r) {
		if (r.uqr) return `<div class="us-q uq" data-id="uq"><span class="c"></span><button type="button" class="nm" data-a="uq">${I('ef-uniq')}<b>継承固有 ${T.S.uqN}種 Lv${T.S.uqLv}</b><em>${fmt(r.pt)}</em></button></div>`;
		const own = T.U.step === 1, ev = T.D.evo.get(r.id), name = ev ? T.M.tagOf(ev).n : r.n;
		const tone = ['heal', 'passive', 'debuff'].find((t) => r.ef.includes(t)) || '';
		const kind = !own ? '' : r.uniq ? 'uq' : ev ? 'evo' : r.gold ? 'gold' : '';
		const check = !own ? `<button type="button" class="c" role="checkbox" aria-checked="true" data-a="plan" data-v="${esc(r.raw)}" aria-label="${esc(name)}を因子周回の計画に入れる"><i>${I('check')}</i></button>`
			: r.child ? '<span class="c">└</span>' : r.uniq ? '<span class="c"></span>'
				: `<button type="button" class="c" role="checkbox" aria-checked="${!r.off}" data-a="off" data-v="${esc(r.id)}" aria-label="${esc(name)}を取得する"><i>${I('check')}</i></button>`;
		// 名前の最後の「◎」「○」は、押すと入れ替わる別のボタン（切り替えられるスキルだけ。名前のほかの所は、今までどおり説明を開く）
		const id = r.raw || r.id, turn = T.cir && !r.child && !r.off && !r.gone && /[◎○]$/.test(name) && T.cir.has(id) && (r.shown !== id) === T.cirUp(id);
		const open = `data-a="sk" data-v="${esc(r.id)}" data-src="${own ? 'r' : 'f'}"`;
		const head = I('ef-' + r.ef[0]) + `<b>${esc(turn ? name.slice(0, -1) : name)}</b>`;
		const tail = `${r.unfit ? '<span class="out" title="このレースで効かない（合計には入っています）">外</span>' : ''}<em>${ptText(r)}</em>${own ? `<span class="src">${srcMarks(r)}</span>` : ''}`;
		const body = turn ? `<button type="button" class="nm part" ${open}>${head}</button><button type="button" class="nm cir" data-a="cir" data-v="${esc(id)}" aria-label="${esc(name)}"><b>${esc(name.slice(-1))}</b></button><button type="button" class="nm rest" ${open}>${tail}</button>`
			: `<button type="button" class="nm" ${open}>${head}${tail}</button>`;
		return `<div class="us-q ${kind} ${tone ? 't-' + tone : ''} ${r.off ? 'off' : ''}" data-id="${esc(id)}">${check}${body}</div>`;
	}

	/** いまの段の見出しと行 */
	function groups() {
		const D = T.D, own = T.U.step === 1;
		return T.M.groups(D).map((g) => {
			let L = own ? g.r : (g.uq ? [{ uqr: true, pt: D.uq }] : []).concat(g.f);
			if (T.U.fx) L = L.filter((x) => x.ef && x.ef.includes(T.U.fx));
			const n = L.filter((x) => (own ? !x.off && !x.child : !x.uqr && !x.own)).length;
			return { k: g.k, name: g.n, phase: g.phase, rows: L, n: n, pt: L.reduce((s, x) => s + (x.pt || 0), 0) };
		}).filter((g) => g.rows.length);
	}
	const headHtml = (g) => `<div class="us-gh ${g.phase === undefined ? 'px' : 'p' + g.phase}" data-g="${g.k}">${g.phase === undefined ? I('ef-' + g.k) : ''}<b>${esc(g.name)}</b><span>${g.n}種　${fmt(g.pt)}</span></div>`;
	function emptyHtml() {
		if (T.U.step === 1) return '<div class="u-empty"><span>育成ウマ娘とサポカを選ぶと、スキルが出ます。</span><button type="button" class="u-btn p" data-a="uma">育成ウマ娘を選ぶ</button></div>';
		return `<div class="u-empty"><button type="button" class="u-btn p" data-a="osu">${I('spark')}オススメから足す</button><button type="button" class="u-btn" data-a="add">${I('plus')}スキルを足す</button></div>`;
	}
	draw.pages = function () {
		const size = T.shell.size(), G = groups(), empty = T.U.step === 1 ? isEmpty() && !T.S.noPlan : !T.S.plan.length && !T.D.fr.length;
		const list = T.U.step === 1 ? 'roster' : 'factor', h = pager.el.clientHeight, rh = size.w < 380 ? 33 : 34, per = Math.max(3, Math.floor(h / rh));
		pager.el.style.setProperty('--us-rh', rh + 'px');
		if (empty || !G.length) { pager.set([empty ? emptyHtml() : '<div class="u-empty">この効果のスキルはありません</div>'], list); return; }
		const cols = [[]];
		G.forEach((g) => {
			const items = [{ h: g }].concat(g.rows);
			items.forEach((x, i) => {
				let c = cols[cols.length - 1];
				// 見出しと親の行は、次の1行と離さない
				const next = items[i + 1], need = next && (x.h || next.child === x.id) ? 2 : 1;
				if (c.length + need > per) { c = []; cols.push(c); }
				c.push(x);
			});
		});
		const pages = [];
		for (let i = 0; i < cols.length; i += size.cols) pages.push(`<div class="us-pg" style="grid-template-columns:repeat(${size.cols},minmax(0,1fr))">${Array.from({ length: size.cols }, (x, j) => `<div>${(cols[i + j] || []).map((it) => (it.h ? headHtml(it.h) : cell(it))).join('')}</div>`).join('')}</div>`);
		pager.set(pages, list);
	};

	const PH_SHORT = ['序盤', '中盤', '終盤', '常時'];
	draw.foot = function () {
		const D = T.D, U = T.U, have = new Set(U.step === 3 ? [] : groups().map((g) => g.k));
		const jumps = T.S.view === 'phase' ? PH_SHORT.map((n, i) => ['p' + i, n, 'p' + i]) : UmaPc.umastar.EFO.concat('other').filter((e) => have.has(e)).map((e) => [e, I('ef-' + e), '']);
		q('.us-stj').innerHTML = jumps.map(([k, n, c]) => `<button type="button" class="${c}" data-a="jump" data-v="${k}"${have.has(k) ? '' : ' disabled'}${T.S.view === 'phase' ? '' : ` aria-label="${UmaPc.umastar.EFN[k]}"`}>${n}</button>`).join('');
		const tab = (i, n, s) => `<button type="button" data-a="step" data-v="${i}" aria-pressed="${U.step === i}"${i === 3 && !canImport() ? ' disabled' : ''}><b><i>${i}</i>${n}</b><small>${s}</small></button>`;
		q('.us-stp').innerHTML = tab(1, '本育成', fmt(D.rTot) + ' Pt') + tab(2, '因子周回', fmt(D.fTot) + ' Pt') + tab(3, '画像を選ぶ', impState.busy ? '読み取り中' : impState.any ? '選択済み' : '') + `<button type="button" class="pl" data-a="add" aria-label="スキルを足す">${I('plus')}</button>`;
		pageNo(pager.index(), pager.count());
	};
	function pageNo(i, n) {
		if (!mounted) return;
		q('.us-pno').textContent = (i + 1) + ' / ' + n;
		q('[data-a="pgo"][data-v="-1"]').disabled = i <= 0;
		q('[data-a="pgo"][data-v="1"]').disabled = i >= n - 1;
	}

	/* ---- 押したときの動き（data-a の名前） ---- */
	function actions() {
		const R = T.bridge.roster.ops, S = T.bridge.sets.ops, core = T.core, U = T.U, V = UmaPc.umastar, seg = V.seg, val = (b) => b.dataset.v;
		const warn = (msg) => { if (msg) T.toast(msg, 'warn'); return !msg; }, hide = popHide;
		const same = (t, i) => U.panel && U.panel.t === t && (i === undefined || U.panel.i === i);
		const choose = (a, list, cur, label) => `<div role="radiogroup" aria-label="${label}">${list.map(([k, n]) => `<button type="button" class="sp-li ${cur === k ? 'cur' : ''}" role="radio" aria-checked="${cur === k}" data-a="${a}" data-v="${k}">${n}</button>`).join('')}</div>`;
		return {
			undo() { hide(); core.performUndo(); soon(); }, close() { U.panel = null; syncPanel(); },
			step(b) {
				const v = +val(b);
				if (v === 3 && !canImport()) return;
				if (U.step === v) { if (v !== 3) pager.go(0); return; }
				U.step = v; soon();
			},
			jump(b) { const e = pager.el.querySelector('[data-g="' + val(b) + '"]'); if (e) pager.go(pager.pageOf(e)); },
			pgo(b) { pager.step(+val(b)); },
			fxs() { pop('効果で絞り込む', `<div class="us-two">${V.EFO.map((e) => `<button type="button" class="sp-li ${U.fx === e ? 'cur' : ''}" role="radio" aria-checked="${U.fx === e}" data-a="fx" data-v="${e}">${I('ef-' + e)}${V.EFN[e]}</button>`).join('')}</div>${U.fx ? '<button type="button" class="u-btn" data-a="fx" data-v="">絞り込みをリセット</button>' : ''}`); },
			fx(b) { hide(); U.fx = !val(b) || U.fx === val(b) ? null : val(b); soon(); },
			/* 編成 */
			uma() { T.open({ t: 'uma' }); },
			// 「!」のカードは、前に「入れ替える」を見ていてもイベントを開く
			card(b) { const i = +val(b); T.open({ t: 'card', i: i, list: openCount(i + 1) ? 0 : U.last || 0 }); },
			note() { pop('注意', notes().map((s) => `<p class="us-note">${s}</p>`).join(''), 'r'); },
			uinfo() { T.toast('★3・覚醒レベル最大として扱います。'); },
			fcard(b) { T.open({ t: 'fcard', i: +val(b) }); },
			mem() { T.open({ t: 'mem' }); }, evo() { popHide(); T.open({ t: 'evo' }); R.markEvoSeen(); }, add() { T.open({ t: 'add' }); T.condOpen(); },
			/* 「未選択」の一覧（中身は共用の欄） */
			pick() { popHide(); T.open({ t: 'pick' }); }, pkopen(b) { U.panel.open.add(b.dataset.k); T.Panel.draw(); },
			pkset(b) {
				const p = U.panel, k = b.dataset.k, x = p.all.find((q) => q.key === k), was = b.getAttribute('aria-checked') === 'true';
				p.open.delete(k);
				if (x.ac) { if (val(b) === '' && !was) p.done.add(k); else p.done.delete(k); R.setAcquirePick(k, val(b) === '' || was ? null : +val(b)); } else R.setEventChoice(k, was ? null : +val(b), { undo: true });
				soon();
			},
			evb(b) { const o = {}, on = b.getAttribute('aria-checked') === 'true'; T.D.evoPlan.b.entries.forEach((e) => { o[e.baseId] = e.baseId === b.dataset.k ? (on ? 'none' : val(b)) : e.choice === 'invalid' ? 'none' : e.choice; }); if (R.evoSetChoices(o, { undo: true }) === false) warn((R.evoView().b.entries.find((e) => String(e.baseId) === b.dataset.k) || {}).reason); },
			/* 条件で検索 */
			cax(b) { U.cax = U.cax === val(b) ? null : val(b); T.Panel.draw(); }, cfo(b) { T.condSet((x) => x.set(U.cax, val(b), b.getAttribute('aria-pressed') !== 'true')); },
			clow() { T.condSet((x, k) => x.setLow(!k.v.low.on)); }, cpos() { T.condSet((x, k) => x.setPosition(!k.v.position.on)); }, cfx() { T.condSet((x) => x.clear()); },
			addall() { S.addFound('filter', T.addable()); T.added(); soon(); },
			ncl(b) {
				if (val(b) === 'maybe') { popHide(); T.open({ t: 'pick' }); return; }
				if (val(b) !== 'pbad') { popHide(); T.open({ t: 'ncl', v: val(b) }); return; }
				pop('このレースで効かない', unfitIds().map((id) => `<div class="u-listitem"><span class="tx"><b>${esc(T.nameOf(id))}</b></span><button type="button" class="u-btn s" data-a="plan" data-v="${esc(id)}">因子周回から外す</button></div>`).join(''), 'f');
			},
			plist(b) { U.panel.list = +val(b); U.last = U.panel.list; T.Panel.draw(); }, type(b) { U.type = +val(b); T.Panel.draw(); }, flt(b) { U.flt = U.flt === val(b) ? null : val(b); T.Panel.draw(); }, more() { U.lim += 40; T.Panel.list(); },
			setu(b) { const i = T.S.cards.indexOf(null); U.panel = i >= 0 ? { t: 'card', i: i, list: 1 } : { t: 'uma' }; U.q = ''; R.setUma(val(b), { undo: true }); soon(); },
			setc(b) {
				const p = U.panel, id = val(b);
				if (p.t === 'fcard') { if (warn(S.setFactorCard(p.i, id, { undo: true }))) { const i = (core.outside.getOptions().cards || []).indexOf(id); U.panel = { t: 'fcard', i: i < 0 ? p.i : i }; } soon(); return; }
				const L = T.S.cards.slice();
				L[p.i] = id;
				const next = core.sortCardIdsByType(L.filter(Boolean));
				while (next.length < 6) next.push(null);
				if (warn(R.changeCards(next, { undo: true }))) { const nx = next.indexOf(null); U.q = ''; U.panel = nx >= 0 ? { t: 'card', i: nx, list: 1 } : { t: 'card', i: next.indexOf(id) }; }
				soon();
			},
			unset() {
				const p = U.panel;
				U.panel = null;
				if (p.t === 'uma') R.setUma('', { undo: true }); else if (p.t === 'fcard') S.clearFactorCard(p.i, { undo: true }); else { const L = T.S.cards.filter((x, i) => i !== p.i); L.push(null); warn(R.changeCards(L, { undo: true })); }
				syncPanel(); soon();
			},
			// 選んだものをもう一度押すと、未選択に戻る（自動で選ばれたものは、そのまま選んだことになる）
			evc(b) { const e = (T.D.res.events || []).find((x) => x.eventKey === b.dataset.k); R.setEventChoice(b.dataset.k, b.getAttribute('aria-checked') === 'true' && !(e && e.auto) ? null : +val(b), { undo: true }); }, evr(b) { R.setResultPick(b.dataset.k, +val(b), { undo: true }); }, eva(b) { R.setAcquirePick(b.dataset.k, val(b) === '' ? null : +val(b), { undo: true }); }, evs(b) { R.evoSetChoices({ [b.dataset.k]: val(b) }, { undo: true }); },
			umalv() { if (!T.S.umaChoices.includes(5)) { T.toast('このウマ娘は、覚醒Lv5までです'); return; } R.setPtSetting('umaHintLevel', T.S.umaLv === 5 ? 3 : 5, { undo: true }); },
			stp() { pop('勉強家・切れ者', choose('status', statuses().map((x) => [x.id, statusName(x)]), T.S.status, '勉強家・切れ者'), 'r'); },
			status(b) { hide(); R.setPtSetting('status', val(b), { undo: true }); },
			/* スキル */
			sk(b) { T.Panel.skill(val(b), b.dataset.src); }, off(b) { hide(); R.setSkillTaken(val(b), (T.roster.offSkillIds || []).includes(val(b)) || T.D.rows.some((r) => r.id === val(b) && r.off), { undo: true }); }, offall() { R.clearOffSkills({ undo: true }); },
			plan(b) { hide(); if (T.S.plan.includes(val(b))) S.removeSkillFromEditing(val(b)); else S.addSkill(val(b)); }, nofit() { T.toast('レース条件に合わないスキルです'); },
			cir(b) { const id = val(b), keep = T.cirUp(id); if (T.cir.get(id) === 'r') R.setCircleKept(id, keep, { undo: true }); else S.setFactorCircleKept(id, keep, { undo: true }); },
			circr(b) { hide(); R.setCircleKept(val(b), !(T.roster.keepCircleIds || []).includes(val(b)), { undo: true }); }, circf(b) { hide(); S.setFactorCircleKept(val(b), !T.S.keep.includes(val(b)), { undo: true }); },
			/* オススメ（サポカの組・脚質） */
			osu() { popHide(); if (U.osu === 'sty') A.sty(); else A.out(); },
			osut(b) { if (U.panel && U.panel.t === val(b)) return; U.osu = val(b); A.osu(); },
			async sty() {
				const p = { t: 'sty', pick: new Set() };
				T.open(p);
				await styLoad(p);
			},
			spick(b) { const s = U.panel.pick; if (!s.delete(val(b))) s.add(val(b)); T.Panel.draw(); }, sadd() { const p = U.panel; U.panel = null; S.commitAddPlan('脚質オススメ', Object.assign({ add: [...p.pick] }, p.plan.skip)); syncPanel(); T.added(); soon(); },
			paste() { T.open({ t: 'paste' }); },
			pastechk() { const p = U.panel; p.text = T.$('#us-ptx').value; const r = core.matchPastedSkillText(p.text, { searchableOnly: true }); p.rows = Array.isArray(r) ? r : r.rows; p.pick = new Set(p.rows.filter((x) => x.kind === 'exact' && x.matchedId && !T.S.plan.includes(x.matchedId)).map((x) => x.matchedId)); T.Panel.draw(); },
			ppick(b) { const s = U.panel.pick; if (!s.delete(val(b))) s.add(val(b)); T.Panel.draw(); }, pasteok() { const p = U.panel; U.panel = null; S.commitAddPlan('貼り付け', { add: [...p.pick] }); syncPanel(); T.added(); soon(); },
			/* Pt */
			total() { pop('合計', totalHtml()); },
			use() { const v = T.S.use; pop('使えるPt', `<div class="row"><input class="u-input" id="us-usei" type="number" inputmode="numeric" step="100" min="0" value="${v === null ? '' : v}" aria-label="使えるPt" data-enter="useok"><button type="button" class="u-btn p" data-a="useok">決める</button>${v === null ? '' : '<button type="button" class="u-btn" data-a="usedel">リセット</button>'}</div>`); },
			useok(b, e, box) { const s = box.querySelector('#us-usei').value.trim(), n = Math.floor(+s); hide(); if (s && n >= 0) S.setUsablePt(n); soon(); }, usedel() { hide(); S.setUsablePt(null); soon(); },
			uq() { const c = [2, 3, 4, 5, 6], max = T.M.rules().hintLevelMax; pop('継承固有', `<div class="u-subtitle">種類</div>${seg('uqn', c.map((n) => [n, n]), T.S.uqN, '種類')}<div class="u-subtitle">ヒントLv</div>${seg('uql', Array.from({ length: max }, (x, i) => [i + 1, i + 1]), T.S.uqLv, 'ヒントLv')}`, 'f'); },
			uqn(b) { hide(); S.setInheritedUnique('count', +val(b), { undo: true }); soon(); }, uql(b) { hide(); S.setInheritedUnique('hintLevel', +val(b), { undo: true }); soon(); },
			plv() { pop('共通スキルのヒントLv', seg('plvs', core.parentHintLevelChoices(T.M.rules()).slice().sort((a, b) => a - b).map((n) => [n, n]), T.S.parLv, 'ヒントLv'), 'f'); }, plvs(b) { hide(); S.setParentHintLevel(+val(b), { undo: true }); soon(); },
			/* レースとセット */
			race() {
				const cur = T.S.race, item = (v, on, h) => `<button type="button" class="u-listitem ${on ? 'cur' : ''}" data-a="setr" data-v="${esc(v)}"><span class="tx">${h}</span></button>`;
				const pick = (axis) => { const a = core.pickableAxes().find((x) => x.key === axis), now = axis === 'distance' ? T.S.dist : T.S.surf; return `<select class="u-input" data-c="${axis}" aria-label="${a.label}"><option value="">${a.label}</option>${core.pickableOptions(a).map((o) => `<option value="${esc(o.v)}"${now === o.v ? ' selected' : ''}>${o.t}</option>`).join('')}</select>`; };
				pop('レース', (cur || T.S.noPlan ? '' : `<div class="row">${pick('distance')}${pick('surface')}</div>`) + core.getUpcomingRaces().filter((r) => r.selectable !== false).map((r) => item(r.id, cur && cur.id === r.id, `<small>${esc(T.X.raceDateText(r) || '')} ${esc(r.name)}</small><b>${esc(T.X.raceShortText(r) || '')}</b><small>${esc(V.raceCond(T.X, r))}</small>`)).join('') + item('', !cur && !T.S.noPlan, '<b>レース指定なし</b>') + item('-', T.S.noPlan, `<b>${esc(core.outside.NO_PLAN_LABEL)}</b>`));
			},
			setr(b) { const v = val(b); hide(); if (v === '-') core.outside.setNoPlan(); else core.outside.setRace(v ? core.getUpcomingRaces().find((r) => r.id === v) || null : null, { undo: true }); soon(); },
			reset() {
				if (U.step === 2) { pop('因子周回をリセット', `<button type="button" class="sp-li" data-a="rs4"${T.S.fcards.some(Boolean) ? '' : ' disabled'}>サポカをリセット（${T.S.fcards.filter(Boolean).length}枚）</button><button type="button" class="sp-li" data-a="rs3"${T.S.plan.length ? '' : ' disabled'}>スキルをリセット（${T.S.plan.length}種）</button>`, 'f'); return; }
				const off = T.D.rows.filter((r) => r.off).length;
				pop('本育成をリセット', `<button type="button" class="sp-li" data-a="rs1"${off ? '' : ' disabled'}>取得しないスキルを戻す（${off}種）</button><button type="button" class="sp-li" data-a="rs2">本育成をリセット</button>`, 'r');
			},
			rs1() { hide(); R.clearOffSkills({ undo: true }); }, rs2() { hide(); R.resetContent(); soon(); }, rs3() { hide(); S.clearEditingSkills(); }, rs4() { hide(); const n = S.resetFactorCards(); if (n) T.toast(`因子周回のサポカ${n}枚をリセットしました`); soon(); },
			sets() {
				const cur = T.bridge.sets.getCurrent(), L = core.getTemplates();
				pop(`編成セット ${L.length}/10`, `<div class="row us-name"><input class="u-input" id="us-nmi" value="${esc(cur.templateId ? cur.name || '' : '')}" maxlength="40" placeholder="セットの名前" aria-label="セットの名前" data-enter="nmok"><button type="button" class="u-btn p" data-a="nmok">${cur.templateId ? '名前を変える' : '名前を付けて保存'}</button></div>` +
					L.map((t) => `<button type="button" class="sp-li ${t.templateId === cur.templateId ? 'cur' : ''}" data-a="loads" data-v="${esc(t.templateId)}">${esc(t.name)}</button>`).join('') + `<button type="button" class="sp-li ${cur.templateId ? '' : 'cur'}" data-a="loads" data-v="">＋新規</button>` +
					`<div class="us-ft">${cur.templateId ? `<button type="button" class="u-btn" data-a="dup"${L.length >= 10 ? ' disabled' : ''}>複製</button><button type="button" class="u-btn" data-a="del">削除</button>` : '<button type="button" class="u-btn" data-a="blank">リセット</button>'}</div>`);
			},
			loads(b) { hide(); S.selectSet(val(b)); stale = true; soon(); }, dup() { hide(); S.duplicateTemplate(); stale = true; soon(); }, del() { hide(); S.deleteTemplate(); stale = true; soon(); },
			blank() { pop('リセット', '<p>「＋新規」をリセットします。元に戻せません。</p><button type="button" class="u-btn p" data-a="blankok">リセット</button>'); }, blankok() { hide(); S.resetDraft(); T.core.dropUndoScope('list'); stale = true; soon(); },
			nmok(b, e, box) { const v = box.querySelector('#us-nmi').value.trim(); if (!v) return; hide(); T.shell.closePop(); S.commitNameEdit(v); stale = true; soon(); }
		};
	}

	/* ---- 配線 ---- */
	const press = (box) => (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && box.contains(b) && A[b.dataset.a]) A[b.dataset.a](b, e, box); };
	function wire(box) {
		box.addEventListener('click', press(box));
		box.addEventListener('input', (e) => { const k = e.target.dataset.c; if (k === 'q') { T.U.q = e.target.value; T.U.lim = 40; T.Panel.list(); } else if (k === 'dist') T.condDist(e.target.value); else if (Out.input[k]) Out.input[k](e.target, box); else if (T.Shots.input[k]) T.Shots.input[k](e.target, box); });
		box.addEventListener('change', (e) => {
			const k = e.target.dataset.c, v = e.target.value;
			if (k === 'distance' || k === 'surface' || k === 'style') T.bridge.roster.ops.setFilter(k, v, { undo: true });
			else if (k === 'view') { UmaPc.prefs.set('umastar.view', v); stale = true; soon(); }
		});
		box.addEventListener('keydown', (e) => { const k = e.target.dataset.enter; if (k && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); A[k](e.target, e, box); } });
	}
	/** 低い画面の「⋯」の中身 */
	function menu() {
		T.shell.openMenu((box) => {
			box.classList.add('us-menu');
			box.innerHTML = `<div class="us-menu-tools"><button type="button" class="u-btn s" data-a="sets">${esc(T.S.name || '無題（新規）')}</button>${toolsHtml()}</div>`;
			wire(box);
		});
	}

	UmaPc.screen('sp-umastar', {
		async mount(ctx) {
			await UmaPc.need(['js/pc/umastar/model.js', 'js/pc/umastar/view.js', 'js/pc/umastar/panel.js', 'js/pc/umastar/outside.js', 'js/pc/umastar/parents.js', 'js/pc/umastar/shots.js', 'js/pc/umastar/tip.js', 'js/pc/umastar/names.js']);
			const core = ctx.bridge.core, X = core.screen, sh = ctx.shell;
			W = UmaPc.umastar;
			Object.assign(T, { core: core, X: X, bridge: ctx.bridge, shell: sh, top: ctx.top, body: ctx.body, root: sh.root, $: (s) => popBox().querySelector(s) || ctx.body.querySelector(s), $$: (s) => [...popBox().querySelectorAll(s), ...ctx.body.querySelectorAll(s)] });
			ctx.body.classList.add('usp');
			ctx.body.innerHTML = '<div class="us-tf"></div><div class="us-tl"></div><div class="us-lu"></div><button type="button" class="us-more" aria-label="セット・道具・切り替え">⋯</button><div class="us-pager"></div><div class="us-imp"></div>' +
				`<div class="us-pn"><div class="us-stj" role="group" aria-label="区間へ移る"></div><i class="sp"></i><button type="button" data-a="pgo" data-v="-1" aria-label="前のページ">‹</button><b class="us-pno"></b><button type="button" data-a="pgo" data-v="1" aria-label="次のページ">›</button></div><nav class="us-stp" aria-label="作業"></nav>`;
			// PC版の欄の見た目。どの指定も .us か囲いの id の中だけに効く
			await Promise.all([sh.addCss('css/pc/umastar.css'), Promise.allSettled([core.loadTrainingSources(), core.loadScenarioEvents(), core.loadUpcomingRaces(), core.loadSkillEffectLevels(), X.loadSkillPtData(), X.loadSkillDescriptions(), X.loadSkillEvolutions(), X.loadRecommendedSkills(), X.loadNonSupportSkills(), X.loadExtraCatalog()])]);
			const src = core.getTrainingSources(), solo = new Map();
			T.M = W.makeModel(core);
			T.pool = T.M.poolIds();
			const listOf = (d) => ((d && d.entries) || []).slice();   // 1つだけ読めないときも、残りは使える
			T.umas = listOf(src.trainingUmamusume).sort((a, b) => (b.releaseOrder || 0) - (a.releaseOrder || 0));
			T.cards = listOf(src.supportCard).reverse();
			T.uma = (id) => (id ? X.findUma(id) : null); T.card = (id) => (id ? X.findCard(id) : null); T.par = (id) => T.P.find((p) => p.id === id) || null; T.nameOf = (id) => core.getSkillName(id) || id;
			T.cardSkills = (id) => { if (!solo.has(id)) { const s = new Set(), su = X.skillPtData.stepUp, add = (x) => { if (s.has(x)) return; s.add(x); if (su) su.prevOf(x).forEach(add); }; const res = X.rosterSkillResultOf({ cardIds: [id] }), mine = new Set((res.members || []).filter((m) => m.kind === 'card').map((m) => m.key)); res.sources.filter((x) => mine.has(x.memberKey)).forEach((x) => add(x.skillId)); solo.set(id, s); } return solo.get(id); };   // シナリオのスキル（どのカードでも出る）は数えない
			T.toast = (s, kind) => sh.toast(s, kind ? { kind: kind } : undefined);
			T.pop = pop;
			T.popHide = popHide;
			T.draw = soon;
			T.swapDiff = swapDiff;
			T.open = (p) => { popHide(); Object.assign(T.U, { q: '', lim: 40, type: 0, flt: null, panel: p }); paint(); };
			T.added = () => { const t = sh.root.querySelector('#toast'); if (!t.hidden && !t.querySelector('.zchip')) t.insertAdjacentHTML('afterbegin', W.zoneChip('f')); };
			const panel = W.makePanel(T), drawPanel = panel.draw;
			/** 回復・緑・デバフは、名前の字も色を付ける（公開版と同じ） */
			const tint = () => popBox().querySelectorAll('#us-pan [data-sk]').forEach((x) => { const t = ['heal', 'passive', 'debuff'].find((k) => T.M.tagOf(x.dataset.sk).ef.includes(k)); if (t) x.classList.add('us-sn', 't-' + t); });
			panel.draw = () => {
				if (!popBox().querySelector('#us-pan')) return;
				drawPanel();
				tint();
				const p = T.U.panel, body = popBox().querySelector('.u-panelbody');
				if (p && body && (p.t === 'out' || p.t === 'sty')) body.insertAdjacentHTML('beforebegin', `<div class="us-tabs">${W.seg('osut', [['out', 'オススメサポ'], ['sty', '脚質オススメ']], p.t, 'オススメ')}</div>`);
				// 説明は、ほかの名前と同じく長押し（カーソルがあれば当てる）で出る
				const sty = popBox().querySelector('.us-tabs [data-v="sty"]');
				if (sty) sty.dataset.tip = 'レースと脚質に合うスキルを、因子周回へまとめて追加します。';
			};
			const drawList = panel.list;
			panel.list = () => { drawList(); tint(); };
			T.Panel = panel;
			T.Shots = W.makeShots(T, sh);
			// スキルの内容の小窓（名前の長押し。押すと選ぶ行でも、選ばずに読める）
			T.View = {};   // PC版は、小窓が出るあいだコースの帯を薄くする。スマホ版に帯は無い
			W.makeTip(T, sh.root.querySelector('.pc'));
			T.bulk = (run) => run();   // 共有の部品（shots.js・outside.js）が呼ぶ。無いと「追加」が何もしない。戻せる知らせは PC版だけ
			Out = W.makeOutside(T);
			A = Object.assign(actions(), Out.A, T.Shots.A);
			const out = A.out;
			A.out = () => { if (!(T.U.panel && T.U.panel.t === 'out')) out(); };
			pager = UmaPc.makePager(ctx.body.querySelector('.us-pager'), pageNo);
			wire(ctx.top); wire(ctx.body);
			ctx.body.querySelector('.us-more').addEventListener('click', menu);
			sh.onKey((e) => {
				if (sh.current() !== 'sp-umastar') return false;
				if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA|SELECT)$/.test((sh.root.activeElement || {}).tagName || '')) { if (core.undoCount()) A.undo(); return true; }
				return false;
			});
			core.onUndoChanged(soon);
			mounted = ctx;
			paint();
			W.loadParents().then((L) => { T.P = L; }, (e) => console.warn('[UmaPc] 親の読み込み', e));
		},
		refresh(reason) {
			stale = true;
			if (reason === 'resume' && W) W.loadParents().then((L) => { T.P = L; }, () => {});
			soon();
		}
	});
})();
