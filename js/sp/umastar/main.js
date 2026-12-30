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
	let A = null, Out = null, W = null, rankR = null, rankF = null, timer = 0, stale = true, mounted = null, pager = null;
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
		T.PT = T.M.valuesOf(T.roster, T.set);
		T.marks = T.bridge.sets.getMarkerKinds() || {};
		T.stamp++;
		stale = false;
	}
	const visible = () => !!mounted && UmaPc.form() === 'sp' && T.body.isConnected && !!T.body.clientWidth;
	function paint() {
		if (!visible()) { stale = true; return; }
		if (stale) calc();
		draw.head();
		T.body.classList.toggle('s3', T.U.step === 3);
		if (T.U.step === 3) { T.body.classList.remove('z-r'); T.body.classList.add('z-f'); makeImport(); }
		else { draw.tools(); draw.lineup(); draw.pages(); }
		draw.foot();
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
	function openRaw(title, fill, onClose) {
		swapping = true;
		T.shell.openPop(title, fill, onClose);
		swapping = false;
	}
	const sheetClass = (on) => popBox().classList.toggle('us-sheet', on);
	function panelClosed() {
		panelShown = false;
		sheetClass(false);
		if (!swapping) { T.U.panel = null; rankF.close(); }
	}
	function showPanel() {
		openRaw('', (box) => {
			box.classList.add('us');
			box.innerHTML = '<div id="us-pan"></div>';
			wire(box);
		}, panelClosed);
		panelShown = true;
		sheetClass(true);
	}
	function syncPanel() {
		if (child) return;
		if (rankF && !rankF.isOpen()) rankF.close();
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
	function pop(title, html, z) {
		openRaw(title, (box) => {
			box.classList.add('us');
			if (z) box.previousElementSibling.insertAdjacentHTML('afterbegin', W.zoneChip(z));
			box.innerHTML = html;
			wire(box);
		}, childClosed);
		child = true;
	}
	const popHide = () => { if (child) T.shell.closePop(); };
	/** 今の画面の部品を押して、その小窓をそのまま使う（進化の画面・条件で検索） */
	function pressOld(...acts) {
		popHide();
		T.U.panel = null;
		syncPanel();
		// 閉じた小窓の「戻る」が届いてから押す（先に押すと、開いた小窓がすぐ閉じる）
		setTimeout(() => {
			for (const act of acts) {
				const b = document.querySelector('[data-usd-act="' + act + '"]');
				if (!b) { T.toast('開けませんでした', 'warn'); return; }
				b.click();
			}
		}, 150);
	}
	const canImport = () => !!UmaPc.spImport;
	/** 今の画面の小窓は、そのままだと新しい画面に隠される。隠す決まりから外し、重なりの順を上げる（順番は今の画面と同じ） */
	function raiseOldOverlays() {
		if (document.getElementById('sp-raise-style')) return;
		const s = document.createElement('style');
		s.id = 'sp-raise-style';
		const keep = ['.usd-modal', '.usd-info-pop', '.usd-info-back', '.mc', '#toast', '#skillset-guide-backdrop', '#skillset-guide-box', '#skillset-panel-backdrop', '#skillset-panel-box'];
		document.querySelectorAll('style').forEach((x) => {
			const rule = 'html[data-ui="sp"] body > *:not(#sp-root)';
			if (x.textContent.includes(rule)) x.textContent = x.textContent.replace(rule, rule + keep.map((q) => ':not(' + q + ')').join(''));
		});
		s.textContent = [['.usd-modal', 10], ['.usd-info-back', 14], ['.uma-popover', 15], ['.uma-overlay-backdrop', 20], ['.uma-overlay', 21], ['.mc', 30], ['#toast', 40]]
			.map(([q, z]) => q + '{z-index:' + (2147483000 + z) + ' !important}').join('');
		document.head.appendChild(s);
		// 撮影ガイドと画像の拡大は、新しい画面で隠している所の中にあるので、body の直下へ移す
		['skillset-guide-backdrop', 'skillset-guide-box', 'skillset-panel-backdrop', 'skillset-panel-box'].forEach((id) => { const el = document.getElementById(id); if (el) document.body.appendChild(el); });
	}
	/** スクショで追加。画像を選ぶ所は今の画面の撮影ガイドを使い、進み具合と知らせはこの小窓に借りて出す */
	function addByScreenshot() {
		let back = [];
		openRaw('スクショで追加', (box) => {
			box.classList.add('us');
			back = ['deck-ocr-progress', 'deck-ocr-warn', 'deck-ocr-panels'].map((id) => document.getElementById(id)).filter(Boolean).map((el) => T.shell.borrow(el, box));
			box.insertAdjacentHTML('beforeend', '<button type="button" class="u-btn p" data-a="shotpick">スクショを選ぶ</button>');
			wire(box);
		}, () => { back.forEach((fn) => fn()); childClosed(); });
		child = true;
		window.openSkillsetGuide();
	}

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
		const p = T.X.computeRosterPt({ sources: inp.sources, rules: pd.rules, skillPt: pd.skillPt, stepUp: pd.stepUp, statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, offSkillIds: inp.offIds });
		return p.ok ? p : null;
	}
	function totalHtml() {
		const D = T.D, p = ptDetail(), line = (s) => `<p class="us-note">${s}</p>`;
		let h = `<dl><dt>本育成</dt><dd>${fmt(D.rTot)} Pt／${D.rKinds}種</dd><dt>因子周回</dt><dd>${fmt(D.fTot)} Pt（継承固有 ${fmt(D.uq)}・共通スキル ${fmt(D.fTot - D.uq)}）</dd><dt>合計</dt><dd>${fmt(D.total)} Pt${D.unpriced ? `＋未収録 ${D.unpriced}種` : ''}</dd></dl>`;
		if (!p) return h;
		const f = T.core.outside.resolvedFilterOf(T.roster), axes = T.core.pickableAxes();
		const tags = Object.keys(f).filter((k) => f[k]).map((k) => { const a = axes.find((x) => x.key === k); const o = a && T.core.pickableOptions(a).find((x) => x.v === f[k]); return a && o ? a.label + ' ' + o.t : ''; }).filter(Boolean);
		h += line('理論値（各スキルを最大のヒントLvで得た場合のスキルPt）') + line(`ヒント ${fmt(p.subtotals.hint)} Pt／イベント ${fmt(p.subtotals.event)} Pt／育成ウマ娘 ${fmt(p.subtotals.uma)} Pt${p.prevTotal > 0 ? `／下位 ${fmt(p.prevTotal)} Pt` : ''}`);
		if (tags.length) h += line('絞り込み中：' + tags.join('／'));
		if (p.allUnpricedCount > 0) h += line(`（Pt未収録${p.allUnpricedCount}種を除く）`);
		if (D.res.circleCandidates && D.res.circleCandidates.size > 0) h += line('◎に上げると、○を取得したうえで◎を買う前提でPtを数えます');
		return h;
	}
	/** 因子周回のサポカのイベント（どの選択肢で、どのレベルで得られるか。見るだけ） */
	function cardEvents(id) {
		const res = T.X.rosterSkillResultOf(Object.assign(JSON.parse(JSON.stringify(T.roster)), { cardIds: [id], umaId: null, eventChoices: {} }));
		const mem = (res.members.find((m) => m.kind === 'card' && m.label) || {}).key;
		const list = res.events.filter((e) => e.memberKey === mem).map((e) => `<div class="u-choice"><h4><span>${T.Panel.evName(e)}</span></h4>${e.choices.map((o) => T.Panel.radio('', '', o.index, false, T.Panel.skills(o.skills), true)).join('')}</div>`).join('');
		return list ? '<div class="us-fev"><div class="u-subtitle">イベント</div>' + list + '</div>' : '';
	}
	/** 実装前のカードの日付の印（「12/28〜」） */
	const soonMark = (c) => { const m = c && /^\d{4}-(\d{2})-(\d{2})T[\d:]+\+09:00$/.exec(c.releaseAt || ''); return m && Date.now() < Date.parse(c.releaseAt) ? Number(m[1]) + '/' + Number(m[2]) + '〜' : ''; };
	function markSoon() {
		popBox().querySelectorAll('[data-a="setc"]').forEach((b) => {
			const s = soonMark(T.card(b.dataset.v)), tx = b.querySelector('.tx b');
			if (s && tx && !tx.querySelector('.us-soon')) tx.insertAdjacentHTML('beforeend', ` <span class="us-soon">${s}</span>`);
		});
	}

	/** 本育成の「オススメの組」。閉じたら計算もやめる */
	function openRank() {
		openRaw('オススメの組', (box) => {
			box.classList.add('us');
			box.previousElementSibling.insertAdjacentHTML('afterbegin', W.zoneChip('r'));
			box.innerHTML = '<div></div>';
			wire(box);
			rankR.open(box.firstChild);
		}, () => { rankR.close(); childClosed(); });
		child = true;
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
	const statuses = () => T.X.skillPtData.rules.statuses || [];
	const unfitIds = () => T.S.plan.filter((id) => !T.D.fits(id));
	function counted() {
		const D = T.D;
		if (T.U.step === 2) { const n = unfitIds().length; return n ? btn('ncl', `効かない ${n}`, ' data-v="pbad"') : ''; }
		const off = D.rows.filter((r) => r.off).length, n = notes().length;
		const un = T.Ev.count();
		return (un ? btn('ncl', `未選択 ${un}`, ' data-v="maybe"') : '') + (D.evoPlan && D.evoPlan.b.alert ? btn('evo', '進化を確認 !') : '') + [['maybe', '選び方しだい', D.maybe.length], ['bad', '効かない', D.bad.length], ['offl', '取得しない', off]].filter((x) => x[2]).map((x) => btn('ncl', `${x[1]} ${x[2]}`, ` data-v="${x[0]}"`)).join('') + (n ? btn('note', `注意 ${n}`) : '');
	}
	/** 本育成・因子周回の道具。低い画面では、同じ中身を「⋯」の中に出す */
	function toolsHtml() {
		const S = T.S, D = T.D, V = UmaPc.umastar, view = S.view;
		const c4 = D.evoPlan ? D.evoPlan.count : null, evAny = D.evoPlan && (D.evoPlan.a.length + D.evoPlan.b.entries.length) > 0;
		const st = statuses().find((x) => x.id === S.status);
		if (T.U.step === 3) return '';
		const own = T.U.step === 1
			? `<button type="button" class="u-btn s ${S.cards.some(Boolean) ? '' : 'p'}" data-a="rk">オススメの組</button>` + btn('evo', `進化 ${c4 ? c4.a + c4.b : 0}/${c4 ? c4.max : 4}`, evAny ? '' : ' disabled') + btn('stp', st ? statusName(st) : '割引なし') + btn('umalv', `覚醒Lv${S.umaLv === 5 ? 7 : 5}`)
			: btn('uq', `固有${S.uqN}種 Lv${S.uqLv}`) + btn('plv', `共通 Lv${S.parLv}`) + btn('osu', I('spark') + 'オススメ');
		return counted() + own + `<button type="button" class="u-btn s ${T.U.fx ? 'p' : ''}" data-a="fxs">${T.U.fx ? I('ef-' + T.U.fx) + V.EFN[T.U.fx] : '効果'}</button>` +
			picker('us-view', 'view', '並べ方', [['phase', '段階別'], ['effect', '効果別']], view) +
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
	const openCount = (k) => T.D.res.events.filter((e) => e.memberKey === k && e.pending).length;
	const bang = (k) => (openCount(k) ? `<i class="us-bang" title="未選択 ${openCount(k)}件">!</i>` : '');
	const memCount = (k) => T.D.rows.filter((r) => r.m[k] === 1 && !r.off && !r.child).length;
	draw.lineup = function () {
		const S = T.S, D = T.D, e = q('.us-lu');
		if (T.U.step === 2) {
			e.classList.add('six');
			e.innerHTML = S.fcards.map((id, i) => {
				const c = id && T.card(id);
				if (!c) return `<button type="button" class="us-mh e" data-a="fcard" data-v="${i}" aria-label="因子周回の${i + 1}枚目のサポカを選ぶ">＋</button>`;
				const set = T.cardSkills(id), n = D.fr.filter((r) => set.has(r.raw)).length;
				return `<button type="button" class="us-mh" data-a="fcard" data-v="${i}" aria-label="因子周回の${i + 1}枚目：[${esc(c.title)}]${esc(c.charaName)} ${n}種"><span class="mi">${typeIcon(c.typeOrder)}${n}</span><b>${twoLines(c.charaName)}</b></button>`;
			}).join('');
			return;
		}
		e.classList.remove('six');
		const u = T.uma(S.uma), scen = D.members.find((m) => m.key === 'scenario');
		const tile = (a, v, k, no, icon, name, label) => `<button type="button" class="us-mh" data-a="${a}"${v === null ? '' : ` data-v="${v}"`} aria-label="${label} ${memCount(k)}種">${no ? `<em>${no}</em>` : ''}<span class="mi">${icon}${memCount(k)}</span><b>${name}</b>${bang(k)}</button>`;
		e.innerHTML = (u ? tile('uma', null, 0, '', UmaPc.umastar.umaImg, twoLines(u.charaName), `育成ウマ娘：[${esc(u.title)}]${esc(u.charaName)}`) : '<button type="button" class="us-mh e" data-a="uma" aria-label="育成ウマ娘を選ぶ">＋</button>') +
			S.cards.map((id, i) => { const c = id && T.card(id); return c ? tile('card', i, i + 1, i + 1, typeIcon(c.typeOrder), twoLines(c.charaName), `${i + 1}枚目：[${esc(c.title)}]${esc(c.charaName)}`) : `<button type="button" class="us-mh e" data-a="card" data-v="${i}" aria-label="${i + 1}枚目のサポカを選ぶ">＋</button>`; }).join('') +
			(scen ? tile('mem', null, 'scenario', '', `<span class="u-typebadge k7">祭</span>`, 'シナ<br>リオ', 'シナリオ') : '<button type="button" class="us-mh e" disabled aria-label="シナリオ">－</button>');
	};

	const ptText = (r) => (r.uniq || r.off ? '' : r.own ? '済' : r.unpriced ? '未収録' : r.pt < 0 ? '−' + -r.pt : r.pt);
	const srcMarks = (r) => [0, 1, 2, 3, 4, 5, 6, 'scenario'].filter((k) => r.m[k] !== undefined).slice(0, 3).map((k) => {
		const t = k === 0 ? 0 : k === 'scenario' ? 7 : T.M.typ(T.card(T.S.cards[k - 1]));
		return `<i class="k${t}${r.m[k] === 1 ? '' : ' may'}">${k === 0 ? '育' : k === 'scenario' ? 'シ' : k}</i>`;
	}).join('');
	function cell(r) {
		if (r.uqr) return `<div class="us-q uq" data-id="uq"><span class="c"></span><button type="button" class="nm" data-a="uq">${I('ef-uniq')}<b>継承固有 ${T.S.uqN}種 Lv${T.S.uqLv}</b><em>${fmt(r.pt)}</em></button></div>`;
		const own = T.U.step === 1, ev = T.D.evo.get(r.id), name = ev ? T.M.tagOf(ev).n : r.n;
		const kind = !own ? '' : r.uniq ? 'uq' : ev ? 'evo' : r.gold ? 'gold' : '';
		const check = !own ? `<button type="button" class="c" role="checkbox" aria-checked="true" data-a="plan" data-v="${r.raw}" aria-label="${esc(name)}を因子周回の計画に入れる"><i>${I('check')}</i></button>`
			: r.child ? '<span class="c">└</span>' : r.uniq ? '<span class="c"></span>'
				: `<button type="button" class="c" role="checkbox" aria-checked="${!r.off}" data-a="off" data-v="${r.id}" aria-label="${esc(name)}を取得する"><i>${I('check')}</i></button>`;
		return `<div class="us-q ${kind} ${r.off ? 'off' : ''}" data-id="${r.raw || r.id}">${check}<button type="button" class="nm" data-a="sk" data-v="${r.id}" data-src="${own ? 'r' : 'f'}">${I('ef-' + r.ef[0])}<b>${esc(name)}</b>${r.unfit ? '<span class="out" title="このレースで効かない（合計には入っています）">外</span>' : ''}<em>${ptText(r)}</em>${own ? `<span class="src">${srcMarks(r)}</span>` : ''}</button></div>`;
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
		if (T.U.step === 1) return '<div class="u-empty"><span>育成ウマ娘とサポカを選ぶと、スキルが出ます。</span><button type="button" class="u-btn p" data-a="rk">オススメの組</button><button type="button" class="u-btn" data-a="uma">育成ウマ娘を選ぶ</button></div>';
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
			fxs() { pop('効果で絞り込む', `<div class="us-two">${V.EFO.map((e) => `<button type="button" class="sp-li ${U.fx === e ? 'cur' : ''}" role="radio" aria-checked="${U.fx === e}" data-a="fx" data-v="${e}">${I('ef-' + e)}${V.EFN[e]}</button>`).join('')}</div>${U.fx ? '<button type="button" class="u-btn" data-a="fx" data-v="">絞り込みを外す</button>' : ''}`); },
			fx(b) { hide(); U.fx = !val(b) || U.fx === val(b) ? null : val(b); soon(); },
			rk() { popHide(); openRank(); },
			/* 編成 */
			uma() { T.open({ t: 'uma' }); },
			// 「!」のカードは、前に「入れ替える」を見ていてもイベントを開く
			card(b) { const i = +val(b); T.open({ t: 'card', i: i, list: openCount(i + 1) ? 0 : U.last || 0 }); },
			note() { pop('注意', notes().map((s) => `<p class="us-note">${s}</p>`).join(''), 'r'); },
			uinfo() { T.toast('★3・覚醒レベル最大として扱います。'); },
			impset() { popHide(); T.U.panel = null; syncPanel(); addByScreenshot(); }, shotpick() { window.openSkillsetGuide(); },
			fcard(b) { T.open({ t: 'fcard', i: +val(b) }); },
			mem() { T.open({ t: 'mem' }); }, evo() { pressOld('evo-open'); }, cond() { pressOld('entry-search', 'editor-pick'); }, add() { T.open({ t: 'add' }); },
			ncl(b) {
				if (val(b) === 'maybe') { popHide(); T.open({ t: 'batch' }); return; }
				if (val(b) !== 'pbad') { popHide(); T.open({ t: 'ncl', v: val(b) }); return; }
				pop('このレースで効かない', unfitIds().map((id) => `<div class="u-listitem"><span class="tx"><b>${esc(T.nameOf(id))}</b></span><button type="button" class="u-btn s" data-a="plan" data-v="${id}">因子周回から外す</button></div>`).join(''), 'f');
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
			circr(b) { hide(); R.setCircleKept(val(b), !(T.roster.keepCircleIds || []).includes(val(b)), { undo: true }); }, circf(b) { hide(); S.setFactorCircleKept(val(b), !T.S.keep.includes(val(b)), { undo: true }); },
			/* オススメ（サポカの組・脚質） */
			osu() { popHide(); if (U.osu === 'sty') A.sty(); else A.out(); },
			osut(b) { if (U.panel && U.panel.t === val(b)) return; U.osu = val(b); A.osu(); },
			async sty() {
				const p = { t: 'sty', pick: new Set() };
				T.open(p);
				p.plan = await S.getStylePlan();
				if (p.plan.ok) p.plan.sections.forEach((s) => s.rows.forEach((r) => { if (r.defaultOn && !r.gray) p.pick.add(r.id); }));
				if (U.panel === p && !child) T.Panel.draw();
			},
			spick(b) { const s = U.panel.pick; if (!s.delete(val(b))) s.add(val(b)); T.Panel.draw(); }, sadd() { const p = U.panel; U.panel = null; S.commitAddPlan('脚質オススメ', Object.assign({ add: [...p.pick] }, p.plan.skip)); syncPanel(); T.added(); soon(); },
			paste() { T.open({ t: 'paste' }); },
			pastechk() { const p = U.panel; p.text = T.$('#us-ptx').value; const r = core.matchPastedSkillText(p.text); p.rows = Array.isArray(r) ? r : r.rows; p.pick = new Set(p.rows.filter((x) => x.kind === 'exact' && x.matchedId && !T.S.plan.includes(x.matchedId)).map((x) => x.matchedId)); T.Panel.draw(); },
			ppick(b) { const s = U.panel.pick; if (!s.delete(val(b))) s.add(val(b)); T.Panel.draw(); }, pasteok() { const p = U.panel; U.panel = null; S.commitAddPlan('貼り付け', { add: [...p.pick] }); syncPanel(); T.added(); soon(); },
			/* Pt */
			total() { pop('合計', totalHtml()); },
			use() { const v = T.S.use; pop('使えるPt', `<div class="row"><input class="u-input" id="us-usei" type="number" inputmode="numeric" step="100" min="0" value="${v === null ? '' : v}" aria-label="使えるPt" data-enter="useok"><button type="button" class="u-btn p" data-a="useok">決める</button>${v === null ? '' : '<button type="button" class="u-btn" data-a="usedel">消す</button>'}</div>`); },
			useok(b, e, box) { const s = box.querySelector('#us-usei').value.trim(), n = Math.floor(+s); hide(); if (s && n >= 0) S.setUsablePt(n); soon(); }, usedel() { hide(); S.setUsablePt(null); soon(); },
			uq() { const c = [2, 3, 4, 5, 6], max = T.X.skillPtData.rules.hintLevelMax; pop('継承固有', `<div class="u-subtitle">種類</div>${seg('uqn', c.map((n) => [n, n]), T.S.uqN, '種類')}<div class="u-subtitle">ヒントLv</div>${seg('uql', Array.from({ length: max }, (x, i) => [i + 1, i + 1]), T.S.uqLv, 'ヒントLv')}`, 'f'); },
			uqn(b) { hide(); S.setInheritedUnique('count', +val(b), { undo: true }); soon(); }, uql(b) { hide(); S.setInheritedUnique('hintLevel', +val(b), { undo: true }); soon(); },
			plv() { pop('共通スキルのヒントLv', seg('plvs', core.parentHintLevelChoices(T.X.skillPtData.rules).slice().sort((a, b) => a - b).map((n) => [n, n]), T.S.parLv, 'ヒントLv'), 'f'); }, plvs(b) { hide(); S.setParentHintLevel(+val(b), { undo: true }); soon(); },
			/* レースとセット */
			race() {
				const cur = T.S.race, item = (v, on, h) => `<button type="button" class="u-listitem ${on ? 'cur' : ''}" data-a="setr" data-v="${esc(v)}"><span class="tx">${h}</span></button>`;
				const pick = (axis) => { const a = core.pickableAxes().find((x) => x.key === axis), now = axis === 'distance' ? T.S.dist : T.S.surf; return `<select class="u-input" data-c="${axis}" aria-label="${a.label}"><option value="">${a.label}</option>${core.pickableOptions(a).map((o) => `<option value="${o.v}"${now === o.v ? ' selected' : ''}>${o.t}</option>`).join('')}</select>`; };
				pop('レース', (cur || T.S.noPlan ? '' : `<div class="row">${pick('distance')}${pick('surface')}</div>`) + core.getUpcomingRaces().filter((r) => r.selectable !== false).map((r) => item(r.id, cur && cur.id === r.id, `<small>${esc(T.X.raceDateText(r) || '')} ${esc(r.name)}</small><b>${esc(T.X.raceShortText(r) || '')}</b><small>${esc(V.raceCond(T.X, r))}</small>`)).join('') + item('', !cur && !T.S.noPlan, '<b>レース指定なし</b>') + item('-', T.S.noPlan, `<b>${esc(core.outside.NO_PLAN_LABEL)}</b>`));
			},
			setr(b) { const v = val(b); hide(); if (v === '-') core.outside.setNoPlan(); else core.outside.setRace(v ? core.getUpcomingRaces().find((r) => r.id === v) || null : null, { undo: true }); soon(); },
			reset() {
				if (U.step === 2) { pop('因子周回をリセット', `<button type="button" class="sp-li" data-a="rs3"${T.S.plan.length ? '' : ' disabled'}>因子周回のスキルを空にする</button>`, 'f'); return; }
				const off = T.D.rows.filter((r) => r.off).length;
				pop('本育成をリセット', `<button type="button" class="sp-li" data-a="rs1"${off ? '' : ' disabled'}>取得しないスキルを戻す（${off}種）</button><button type="button" class="sp-li" data-a="rs2">本育成編成を空にする</button>`, 'r');
			},
			rs1() { hide(); R.clearOffSkills({ undo: true }); }, rs2() { hide(); R.resetContent(); soon(); }, rs3() { hide(); S.clearEditingSkills(); },
			sets() {
				const cur = T.bridge.sets.getCurrent(), L = core.getTemplates();
				pop(`編成セット ${L.length}/10`, `<div class="row us-name"><input class="u-input" id="us-nmi" value="${esc(cur.templateId ? cur.name || '' : '')}" maxlength="40" placeholder="セットの名前" aria-label="セットの名前" data-enter="nmok"><button type="button" class="u-btn p" data-a="nmok">${cur.templateId ? '名前を変える' : '名前を付けて保存'}</button></div>` +
					L.map((t) => `<button type="button" class="sp-li ${t.templateId === cur.templateId ? 'cur' : ''}" data-a="loads" data-v="${esc(t.templateId)}">${esc(t.name)}</button>`).join('') + `<button type="button" class="sp-li ${cur.templateId ? '' : 'cur'}" data-a="loads" data-v="">＋新規</button>` +
					`<div class="us-ft">${cur.templateId ? `<button type="button" class="u-btn" data-a="dup"${L.length >= 10 ? ' disabled' : ''}>複製</button><button type="button" class="u-btn" data-a="del">削除</button>` : '<button type="button" class="u-btn" data-a="blank">空にする</button>'}</div>`);
			},
			loads(b) { hide(); S.selectSet(val(b)); stale = true; soon(); }, dup() { hide(); S.duplicateTemplate(); stale = true; soon(); }, del() { hide(); S.deleteTemplate(); stale = true; soon(); },
			blank() { pop('空にする', '<p>「＋新規」の中身を空にします。元に戻せません。</p><button type="button" class="u-btn p" data-a="blankok">空にする</button>'); }, blankok() { hide(); S.resetDraft(); stale = true; soon(); },
			nmok(b, e, box) { const v = box.querySelector('#us-nmi').value.trim(); if (!v) return; hide(); T.shell.closePop(); S.commitNameEdit(v); stale = true; soon(); }
		};
	}

	/* ---- 配線 ---- */
	const press = (box) => (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && box.contains(b) && A[b.dataset.a]) A[b.dataset.a](b, e, box); };
	function wire(box) {
		box.addEventListener('click', press(box));
		box.addEventListener('input', (e) => { const k = e.target.dataset.c; if (k === 'q') { T.U.q = e.target.value; T.U.lim = 40; T.Panel.list(); } else if (Out.input[k]) Out.input[k](e.target, box); });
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
			await UmaPc.need(['js/pc/umastar/model.js', 'js/pc/umastar/view.js', 'js/pc/umastar/panel.js', 'js/pc/umastar/outside.js', 'js/pc/umastar/parents.js', 'js/sp/umastar/rank.js', 'js/sp/umastar/events.js']);
			const core = ctx.bridge.core, X = core.screen, sh = ctx.shell;
			W = UmaPc.umastar;
			Object.assign(T, { core: core, X: X, bridge: ctx.bridge, shell: sh, top: ctx.top, body: ctx.body, root: sh.root, $: (s) => popBox().querySelector(s) || ctx.body.querySelector(s), $$: (s) => [...popBox().querySelectorAll(s), ...ctx.body.querySelectorAll(s)] });
			ctx.body.classList.add('usp');
			ctx.body.innerHTML = '<div class="us-tf"></div><div class="us-tl"></div><div class="us-lu"></div><button type="button" class="us-more" aria-label="セット・道具・切り替え">⋯</button><div class="us-pager"></div><div class="us-imp"></div>' +
				`<div class="us-pn"><div class="us-stj" role="group" aria-label="段階へ移る"></div><i class="sp"></i><button type="button" data-a="pgo" data-v="-1" aria-label="前のページ">‹</button><b class="us-pno"></b><button type="button" data-a="pgo" data-v="1" aria-label="次のページ">›</button></div><nav class="us-stp" aria-label="作業"></nav>`;
			// PC版の欄の見た目。どの指定も .us か囲いの id の中だけに効く
			await Promise.all([sh.addCss('css/pc/umastar.css'), Promise.allSettled([core.loadTrainingSources(), core.loadScenarioEvents(), core.loadUpcomingRaces(), core.loadSkillEffectLevels(), X.loadSkillPtData(), X.loadSkillDescriptions(), X.loadSkillEvolutions(), X.loadRecommendedSkills(), X.loadNonSupportSkills(), X.loadExtraCatalog()])]);
			const src = core.getTrainingSources(), solo = new Map();
			T.M = W.makeModel(core);
			T.pool = T.M.poolIds();
			T.umas = src.trainingUmamusume.entries.slice().sort((a, b) => (b.releaseOrder || 0) - (a.releaseOrder || 0));
			T.cards = src.supportCard.entries.slice().reverse();
			T.uma = (id) => (id ? X.findUma(id) : null); T.card = (id) => (id ? X.findCard(id) : null); T.par = (id) => T.P.find((p) => p.id === id) || null; T.nameOf = (id) => core.getSkillName(id) || id;
			T.cardSkills = (id) => { if (!solo.has(id)) { const s = new Set(), su = X.skillPtData.stepUp, add = (x) => { if (s.has(x)) return; s.add(x); if (su) su.prevOf(x).forEach(add); }; X.rosterSkillResultOf({ cardIds: [id] }).items.forEach((x) => add(x.skillId)); solo.set(id, s); } return solo.get(id); };
			T.toast = (s, kind) => sh.toast(s, kind ? { kind: kind } : undefined);
			T.pop = pop;
			T.popHide = popHide;
			T.draw = soon;
			T.swapDiff = swapDiff;
			T.open = (p) => { popHide(); Object.assign(T.U, { q: '', lim: 40, type: 0, flt: null, panel: p }); paint(); };
			T.added = () => { const t = sh.root.querySelector('#toast'); if (!t.hidden && !t.querySelector('.zchip')) t.insertAdjacentHTML('afterbegin', W.zoneChip('f')); };
			const panel = W.makePanel(T), drawPanel = panel.draw;
			panel.draw = () => {
				if (!popBox().querySelector('#us-pan')) return;
				const batch = T.U.panel && T.U.panel.t === 'batch';
				if (batch) drawBatch(); else drawPanel();
				const p = T.U.panel, body = popBox().querySelector('.u-panelbody');
				// カードごとの欄のイベントは、まとめて選ぶ一覧と同じ中身にする
				const k = p && !batch ? (p.t === 'uma' ? 0 : p.t === 'card' ? p.i + 1 : p.t === 'mem' ? 'scenario' : null) : null;
				if (body && k !== null && !(p.list && p.t !== 'mem') && !body.querySelector('#us-list')) {
					const at = body.querySelector('.u-choice') || body.querySelector('.u-subtitle'), box = document.createElement('div');
					box.innerHTML = T.Ev.html(k);
					body.querySelectorAll(':scope > .u-choice').forEach((x) => { if (x !== at) x.remove(); });
					while (box.firstChild) body.insertBefore(box.firstChild, at);
					if (at && at.classList.contains('u-choice')) at.remove();
					T.Ev.seen(k);
				}
				if (p && body) body.querySelectorAll('[data-a="sk"],[data-a="plan"],[data-a="spick"]').forEach((x) => { const t = T.Ev.tone(x.dataset.v).trim(), n = x.querySelector('.tx b'); if (t && n) n.classList.add('us-sn', t); });
				if (p && p.t === 'add') { const foot = popBox().querySelector('.u-panelfoot'); if (foot) foot.insertAdjacentHTML('afterbegin', '<button type="button" class="u-btn s" data-a="cond">条件で検索</button>'); }
				markSoon();
				if (p && p.t === 'uma') { const h2 = popBox().querySelector('.u-panelhead h2'); if (h2) h2.insertAdjacentHTML('beforeend', ' <button type="button" class="us-info" data-a="uinfo" aria-label="育成ウマ娘の扱い">？</button>'); }
				if (p && body && p.t === 'fcard' && !p.list && T.S.fcards[p.i]) body.insertAdjacentHTML('beforeend', cardEvents(T.S.fcards[p.i]));
				if (p && body && p.t === 'out') rankF.insert(body);
				if (p && body && (p.t === 'out' || p.t === 'sty')) body.insertAdjacentHTML('beforebegin', `<div class="us-tabs">${W.seg('osut', [['out', 'オススメサポ'], ['sty', '脚質オススメ']], p.t, 'オススメ')}</div>`);
			};
			const drawList = panel.list;
			panel.list = () => { drawList(); markSoon(); };
			T.Panel = panel;
			T.Ev = W.makeEvents(T);
			/** まとめて選ぶ一覧 */
			const drawBatch = () => {
				const el = popBox().querySelector('#us-pan'), old = el.querySelector('.u-panelbody'), keep = old ? old.scrollTop : 0, n = T.Ev.count();
				el.innerHTML = `<div class="u-panel u-paper z-r" role="region" aria-label="イベントをまとめて選ぶ"><div class="u-panelhead">${W.zoneChip('r')}<h2>イベント${n ? ' 未選択' + n + '件' : ''}</h2><button type="button" class="x" data-a="close" aria-label="閉じる">${UmaPc.icon('close')}</button></div><div class="u-panelbody">${T.Ev.all()}</div></div>`;
				el.querySelector('.u-panelbody').scrollTop = keep;
				T.Ev.seen();
			};
			raiseOldOverlays();
			rankF = W.makeFactorRank(T, { redraw: () => { const body = popBox().querySelector('.u-panelbody'); if (body && rankF.isOpen()) rankF.insert(body); } });
			Out = W.makeOutside(Object.create(T, { core: { value: rankF.core } }));
			rankR = W.makeRosterRank(T, { apply: (e) => { popHide(); if (T.bridge.roster.ops.applySet(e)) soon(); else T.toast('この組は入れられません', 'warn'); } });
			A = Object.assign(actions(), Out.A, rankF.actions(Out), rankR.A);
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
