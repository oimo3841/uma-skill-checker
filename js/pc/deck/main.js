/* js/pc/deck/main.js — Deck の画面（W4）。登録と決まりは js/pc/README.md。
 * 計算は calc.js（今の画面と同じ数）、保存は window.DeckAlpha の部品だけ。今の画面の JS（js/deck-alpha.js）は読まない。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const D = UmaPc.deck = UmaPc.deck || {};
	const T = { c: null, lv: 1, nb: 2, view: 'table', tab: 'par', memo: {}, q: Promise.resolve(), ready: false };
	D.T = T;
	const $ = (s) => T.body.querySelector(s);

	/* ---------- 保存（書いたあとは bridge.saved で、別のタブと今の画面に知らせる） ---------- */
	const chain = (fn, msg) => { const p = T.q.then(fn).then(() => { T.bridge.saved(); return true; }, () => { T.toast(msg || '保存できませんでした', 'warn'); return false; }); T.q = p; return p; };
	// 別のタブの書き込みを消さないように、書く直前に保存を読み直して、変えた分だけを重ねる
	const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
	/* 表の上の略称は、新しい PC版だけの表（6文字まで）。今の画面は data/deck-alpha/uma-abbrev.json（5文字まで）のまま。読めないときは今の画面の略称 */
	let abbr = new Map();
	const loadAbbr = async () => { try { abbr = new Map((await (await fetch(UmaPc.url('data/deck-alpha/uma-abbrev-pc.json'))).json()).entries.map((e) => [e.id, e.abbr])); } catch (e) { console.warn(e); } };
	T.shortName = (uma) => abbr.get(uma) || T.K.shortName(uma);
	const fresh = async () => T.K.assemble(await T.K.store.load());
	T.saveSettings = () => {
		const now = Object.assign({}, T.c.settings), base = T.base || {};
		const changed = Object.keys(Object.assign({}, base, now)).filter((k) => !same(base[k], now[k]));
		if (!changed.length) return T.q;
		T.base = JSON.parse(JSON.stringify(now));
		return chain(async () => {
			const out = Object.assign({}, await T.K.store.getMeta('settings') || {});
			changed.forEach((k) => {
				if (now[k] === undefined) delete out[k];
				else if (k === 'view') { const v = Object.assign({}, out.view); Object.keys(now.view).forEach((mode) => { if (!base.view || !same(base.view[mode], now.view[mode])) v[mode] = now.view[mode]; }); out.view = v; }
				else out[k] = now[k];
			});
			await T.K.store.putMeta('settings', out);
		}, '設定を保存できませんでした');
	};
	/** 文書の頭（セット・本育成設計）を変える。fn(doc) は画面の写しと、読み直した保存の両方にかける */
	T.editHead = (fn) => { fn(T.c.doc); return chain(async () => { const doc = await fresh(); fn(doc); await T.K.store.putHead(doc); }); };
	/** 親1人を変える。fn(p) は画面の写しと、読み直した保存の両方にかける（ほかの項目は保存の値のまま） */
	T.editParent = (id, fn) => {
		const mine = T.c.doc.parents.find((p) => p.id === id); if (mine) fn(mine);
		return chain(async () => { const p = await window.UmaPc.deck.io.editStored(T.K, await fresh(), id, fn); if (mine) mine.mark = p.mark; });
	};
	T.run = chain;

	/* ---------- 読み込み ---------- */
	T.rebuild = () => { T.c.M = T.K.makeModel(T.c.doc, T.c.settings); };
	const C = () => T.C;
	function restoreViews() {
		const saved = T.c.settings.view || {};
		Object.keys(C().RS_OF).forEach((m) => { T.memo[m] = C().readView(T.K, T.c.doc, saved[m], m); });
		C().PER_MODE.forEach((k) => { T.c.S[k] = T.memo[T.c.mode][k]; });
	}
	/** 今の表の選択・絞り込み・並びを、変わったときだけ書く */
	function saveView() {
		const all = T.c.settings.view || {}, now = C().viewOf(T.c.S), mode = T.c.mode;
		if (JSON.stringify(now) === JSON.stringify(all[mode] || C().viewOf(C().fresh()))) return;
		T.c.settings.view = Object.assign({}, all, { [mode]: now });
		T.saveSettings();
	}
	async function runArchive() {
		const c = T.c, cur = c.settings.cur, curSet = T.K.findSet(c.doc, cur);
		const r = T.K.archiveEnded(c.doc);
		if (!r.moved.length) return;
		await T.run(() => T.K.store.commit({ put: r.changed, meta: Object.assign({ doc: T.K.docHead(c.doc) }, r.builds ? { builds: c.doc.builds } : {}) }));
		if (curSet && curSet.kind === 'race' && !T.K.findSet(c.doc, cur)) c.settings.cur = 'arc:' + (curSet.race.surface === 'dirt' ? 'dirt' : curSet.race.distanceCategory);
		T.toast('終了したレースを付け替えました：' + r.moved.join('、'));
	}
	/** archive … 終わったレースの付け替えもする（最初に開いたときは必ず） */
	async function load(first, archive) {
		await T.q;
		const loaded = await T.K.store.load();
		const c = T.c = T.c || { K: T.K, S: C().fresh() };
		const keep = first ? null : c.mode;
		c.settings = C().readSettings(T.K, loaded.meta.settings);
		T.base = JSON.parse(JSON.stringify(c.settings));
		c.mode = keep || (c.settings.mode === 'exam' ? 'exam' : 'star');
		c.settings.mode = c.mode;
		c.doc = T.K.assemble(loaded);
		if (c.settings.cur === 'exam' || !T.K.findSet(c.doc, c.settings.cur)) c.settings.cur = 'none';
		if (first || archive) await runArchive();
		try { T.undoRec = await T.K.lastUndo(); } catch (e) { T.undoRec = null; }
		restoreViews();
		T.rebuild();
	}
	T.reload = async (archive) => { await load(false, archive); T.render(); };

	/* ---------- 切り替え ---------- */
	T.switchMode = (m) => {
		const c = T.c;
		if (m === c.mode) return;
		const keep = {}; C().PER_MODE.forEach((k) => { keep[k] = c.S[k]; }); T.memo[c.mode] = keep;
		const o = T.memo[m] || C().fresh(); C().PER_MODE.forEach((k) => { c.S[k] = o[k]; });
		const has = (id) => c.doc.parents.some((p) => p.id === id);
		if (c.S.A && !has(c.S.A)) c.S.A = null;
		if (c.S.B && !has(c.S.B)) c.S.B = null;
		c.mode = m; c.settings.mode = m; if (m !== 'exam' && T.view === 'sup') T.view = 'table';
		T.saveSettings(); T.render();
	};
	T.editPlan = (fn) => { const key = C().curKey(T.c); return T.editHead((doc) => { fn(doc.plans[key] || (doc.plans[key] = T.K.emptyPlan())); }); };
	T.addRaceSet = (raceId) => { const id = 'r:' + raceId; if (!T.c.doc.sets.some((s) => s.id === id)) T.editHead((doc) => { if (!doc.sets.some((s) => s.id === id)) doc.sets.push(T.K.newRaceSet(T.K.RACES.get(raceId))); }); };
	T.pickSet = (key) => { T.c.settings.cur = key; T.c.S.sf.list = 'all'; T.saveSettings(); T.render(); };
	/** 親Aにする・親Bにする（もう片方に同じ親がいれば外す） */
	T.pick = (k, id) => { const S = T.c.S, o = k === 'A' ? 'B' : 'A'; if (S[o] === id) S[o] = null; S[k] = id; T.render(); };
	T.togglePick = (k, id) => { const S = T.c.S; if (S[k] === id) { S[k] = null; if (!S.A || !S.B) S.six = false; T.render(); } else T.pick(k, id); };

	/* ---------- 描画 ---------- */
	const esc = (s) => T.K.esc(s);
	const btn = (a, label, on, extra) => '<button type="button" class="u-btn s' + (on ? ' p' : '') + '" data-a="' + a + '"' + (extra || '') + '>' + label + '</button>';
	const off = (cond) => (cond ? ' aria-disabled="true"' : '');
	const seg = (a, items, cur, label) => '<span class="u-seg s" role="group" aria-label="' + label + '">' + items.map(([v, t, dis]) => '<button type="button" data-a="' + a + '" data-v="' + v + '" aria-pressed="' + (String(cur) === String(v)) + '"' + off(dis) + '>' + t + '</button>').join('') + '</span>';
	const select = (name, items, cur, label) => '<select class="u-input d-sel" data-c="' + name + '" aria-label="' + label + '">' + items.map(([v, t]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
	T.ui = { btn: btn, seg: seg, select: select, off: off };

	function nudge() {
		const n = T.c.doc.parents.length, d = T.K.daysSince(T.c.settings.lastExport);
		if (!n) return '';
		if (d == null) return '未書き出し';
		return d >= 7 ? '書き出し ' + d + '日前' : '';
	}
	function drawTop() {
		const c = T.c, K = T.K, s = C().curSet(c), ex = c.mode === 'exam';
		const name = ex ? '技能試験' : K.setShort(s), note = nudge();   // 書き出していないことは「データ出力」の赤い点で知らせる
		T.top.innerHTML = '<b class="setn">Deck</b>' +
			'<button type="button" class="u-btn d-setbtn" data-a="sets" title="' + esc(K.setName(s)) + '" aria-label="' + esc((ex ? 'セット：' : 'レース/周回セット：') + K.setName(s)) + '"><span>' + esc(name) + '</span> ▾</button>' +
			seg('mode', [['star', 'UmaStar'], ['exam', 'UmaExam']], c.mode, '表') +
			select('cs', Object.entries(C().CS_LABEL).map(([v, t]) => [v, '親：' + t]), c.S.cs, '親の並び') +
			select('rs', C().RS_OF[c.mode].filter((v) => v !== 'sup' || C().supOn(c) || c.S.rs === 'sup').map((v) => [v, 'スキル：' + C().RS_LABEL[v]]), c.S.rs, 'スキルの並び') +
			seg('lv', [[0, '全体'], [1, '縮小'], [2, '拡大']], T.lv, '表の大きさ') +
			seg('nb', [[1, '1列', T.lv === 0], [2, '2列', T.lv === 0]], T.lv === 0 ? 1 : T.nb, '表の列数') +
			seg('only', [[1, '★1以上'], [2, '★2以上']], c.settings.only, '表示する★') +
			btn('count', '数え方 ▾') + '<span class="sp"></span>' +
			'<button type="button" class="u-btn" data-a="reg">' + (window.UmaDeckShare ? window.UmaDeckShare.TEXT.add : '親を登録') + '</button><button type="button" class="u-btn d-data" data-a="data"' + (note ? ' title="' + note + '" aria-label="データ出力（' + note + '）"' : '') + '>データ出力' + (note ? '<i class="d-dot"></i>' : '') + '</button>';
	}
	/* 絞り込み。閉じていても何で絞っているかが分かるように、1つならその言葉、2つ以上なら数をボタンに出す */
	const dd = (label, a, dict, set) => { const words = [...set].map((v) => dict[v]); return '<details class="d-dd' + (set.size ? ' on' : '') + '" data-dd="' + label + '"><summary' + (set.size ? ' data-n="' + set.size + '" title="' + esc(label + '：' + words.join('、')) + '"' : '') + '>' + label + (set.size ? '：' + (set.size === 1 ? words[0] : set.size + 'つ') : '') + ' ▾</summary><div class="u-paper">' + chips(a, dict, set) + '</div></details>'; };
	const chips = (a, dict, set) => Object.entries(dict).map(([v, t]) => '<button type="button" class="d-chip" data-a="' + a + '" data-v="' + v + '" aria-pressed="' + set.has(v) + '">' + t + '</button>').join('');
	/* 1行に収まらないか凡例が切れるときは、右の絞り込みから順に言葉を数だけにし、それでも収まらなければ言葉を出さない形（色だけ）にする。全部の言葉はボタンの title に残る */
	function fitFilters() {
		const f = $('#d-flt'), leg = f.querySelector('.d-leg');
		if (!f.clientWidth || !leg) return;
		const tight = () => f.scrollWidth > f.clientWidth || leg.offsetHeight > f.clientHeight || leg.scrollWidth > leg.clientWidth;
		const on = [...f.querySelectorAll('summary[data-n]')].reverse(), name = (s) => s.parentElement.dataset.dd;
		const words = () => {
			on.forEach((s) => { s.textContent = name(s) + '：' + (s.dataset.n === '1' ? s.title.slice(name(s).length + 1) : s.dataset.n + 'つ') + ' ▾'; });
			for (const s of on) { if (!tight()) return; s.textContent = name(s) + '：' + s.dataset.n + 'つ ▾'; }
			for (const s of on) { if (!tight()) return; s.textContent = name(s) + ' ▾'; }
		};
		leg.classList.remove('min');
		words();
		// それでも凡例が入らないときは「？」だけにして、押すか指すと全部を出す。空いた所には言葉を戻す
		if (tight()) { leg.classList.add('min'); words(); }
	}
	const keyOf = (x) => (x.dataset.a ? x.dataset.a + ' ' + (x.dataset.v || '') : x.tagName === 'SUMMARY' ? 'dd ' + x.parentElement.dataset.dd : '');
	function drawFilters() {
		const c = T.c, K = T.K, S = c.S, ex = c.mode === 'exam', s = C().listSet(c), two = K.sendsKind(s) && s.sends > 1;
		const openDd = T.body.querySelector('#d-flt details[open]');
		// 描き直しても、キーボードの位置が同じ部品に残るようにする
		const act = T.body.getRootNode().activeElement, keep = act && $('#d-flt').contains(act) && keyOf(act);
		const key = (cls, t) => '<span class="k"><i class="' + cls + '"></i>' + t + '</span>';
		const notes = key('lu', '★不明') + key('lun', '未読') + (ex ? '' : '<span class="k lo">前回までの一覧</span>') + (S.rs === 'cat' ? key('cb-scenario', 'シナリオスキル') + key('cb-outside', 'サポカ外') + key('cb-factor', 'シナリオ因子') + key('cb-other', 'その他') : '');
		const legend = '<span class="d-leg"><button type="button" class="d-legq u-btn s" aria-label="色の凡例">？</button><span class="d-legin">' + ['0', '1', '2', '3-4', '5-6', '7-8', '9'].map((t, i) => '<span><i class="c' + i + '"></i>' + t + '</span>').join('') + (C().supOn(c) ? '<span><i class="csup"></i>サポカ</span>' : '') + notes + '</span></span>';
		$('#d-flt').innerHTML = '<span class="lab">親</span>' +
			(ex ? '' : dd('脚質', 'pstyle', K.STYLE, S.pf.style)) +
			'<button type="button" class="u-switch frsw" role="switch" aria-checked="' + !C().selfOnly(S.pf) + '" data-a="fr" title="フレンドの親も並べる">フレンド<i></i></button>' +
			'<span class="lab">スキル</span>' +
			(two ? seg('list', [['all', '全部'], ['new', '最新の一覧'], ['old', '前回までだけ']], S.sf.list, 'スキルの一覧') : '') +
			dd('分類', 'scat', Object.fromEntries(Object.entries(K.CAT).filter(([v]) => v !== 'other')), S.sf.cat) +
			dd('距離', 'sdist', K.DIST, S.sf.dist) +
			dd('脚質の区分', 'sstyle', K.STYLE, S.sf.style) +
			'<input class="u-input d-q" data-c="q" type="search" placeholder="スキル名" aria-label="スキル名で探す" autocomplete="off" value="' + esc(S.sf.q) + '">' + legend;
		if (openDd) { const d = T.body.querySelector('#d-flt details[data-dd="' + openDd.dataset.dd + '"]'); if (d) d.open = true; }
		fitFilters();
		if (keep) { const to = [...$('#d-flt').querySelectorAll('button, summary')].find((x) => keyOf(x) === keep); if (to) to.focus({ preventScroll: true }); }
	}
	/* ---------- サポカの編成（本育成と因子周回の2段）。中身は js/deck-alpha-builds.js ---------- */
	const B = () => window.UmaDeckBuilds;
	const putBuilds = (fn) => { fn(T.c.doc.builds); return chain(async () => { const doc = await fresh(); fn(doc.builds); await T.K.store.putMeta('builds', doc.builds); }, '編成を保存できませんでした'); };
	const covIds = () => new Set(C().covered(T.c, C().covRows(T.c)).map((s) => s.id));
	const examRows = () => Object.keys(C().curSet(T.c).skills);
	const host = () => ({
		view: T.c.mode === 'exam' ? null : T.c.doc.builds.sets[C().curKey(T.c)] || { uma: null, own: [], fac: [] },
		exam: () => T.c.doc.builds.exam,
		setExam(o) { putBuilds((b) => { b.exam = o; }); T.render(); },
		fac: () => (T.c.settings.sup ? T.c.settings.sup.cards : []),
		setFac(ids) { const x = T.c.ownX; T.c.settings.sup = B().supOf(ids, examRows().filter((id) => !(x && x.has(id))), covIds()); T.saveSettings(); T.render(); },
		rows: examRows,
		have: covIds,
		popup: { open: (title, html, bind, at) => T.Win.open({ title, html, bind, at }), close: () => T.Win.close(), redraw: () => T.Win.redraw() },
		/** サポカの中身は右の欄に開く。同じカードをもう一度押すと閉じる */
		side: {
			open(title, html, bind, at, key) { if (T.side && T.side.key === key) { this.close(); return; } T.Win.close(); T.side = { key, title, html, bind }; drawSide(); },
			close() { T.side = null; drawSide(); },
			redraw: () => drawSide()
		},
		near: (b) => ({ anchor: b, width: 380 }),
		slot: (z, i) => ({ anchor: $('#d-builds [data-mk="slot"][data-z="' + z + '"][data-i="' + i + '"]'), width: 380 }),
		undoable: withUndo,
		tools: () => '<button type="button" class="u-btn mkall rs" data-mk="reset">' + UmaPc.icon('reset') + '<span>リセット</span></button><button type="button" class="u-btn mkall rec" data-mk="rec" aria-pressed="' + (T.view === 'sup') + '">' + UmaPc.icon('spark') + '<span>オススメ<br>サポ</span></button>',
		/** オススメサポ（本育成と因子周回で1つ）。もう一度押すと閉じる。初めに出すのは、本育成の6枚がそろっていなければ本育成、そろっていれば因子周回 */
		rec() {
			if (T.view === 'sup') { T.view = 'table'; T.render(); return; }
			const o = T.c.doc.builds.exam;
			T.Support.open(o && o.cards.filter(Boolean).length === 6 ? 'fac' : 'own'); T.view = 'sup'; T.render();
		},
		reset(b) { resetWin(b); },
		toast: (s) => T.toast(s, 'warn'),
		redraw: () => T.render()
	});
	T.buildsHost = host;
	/** 編成（本育成と因子周回）を変えて、知らせから戻せるようにする */
	function withUndo(msg, fn) {
		const own = T.c.doc.builds.exam, sup = T.c.settings.sup, spec = OWN_SPEC.map((k) => T.c.settings[k]);
		fn();
		T.toast(msg, null, { action: '元に戻す', onAction: () => { T.c.settings.sup = sup; OWN_SPEC.forEach((k, i) => { if (spec[i] === undefined) delete T.c.settings[k]; else T.c.settings[k] = spec[i]; }); T.saveSettings(); host().setExam(own); } });
	}
	T.withUndo = withUndo;
	/* 本育成のオススメサポの枚数の指定。本育成をリセットしたら消して、初めの値に戻す */
	const OWN_SPEC = ['supOwnMins', 'supOwnFr', 'supOwnFriendFree'];
	/** 編成のリセット（UmaStar の「リセット」と同じ形）。親・本育成設計・絞り込みは変えない */
	function resetWin(at) {
		const o = T.c.doc.builds.exam, n = o ? o.cards.filter(Boolean).length : 0, m = host().fac().length, uma = !!(o && o.uma);
		const b = (v, t, on) => '<button type="button" class="u-btn" data-rs="' + v + '"' + (on ? '' : ' disabled') + '>' + t + '</button>';
		const own = (ids) => { OWN_SPEC.forEach((k) => delete T.c.settings[k]); T.saveSettings(); host().setExam(ids ? B().withCards(T.c.doc.builds.exam, []) : null); }, fac = () => host().setFac([]);
		T.Win.open({ title: 'リセット', at: { anchor: at, width: 420 },
			html: () => '<div class="mkrs"><b class="mkh"><i></i>本育成</b><div class="two">' + b('own', 'サポカをリセット（' + n + '枚）', n) + b('ownall', 'ウマ娘とサポカをリセット', uma || n) + '</div><b class="mkh"><i class="fac"></i>因子周回</b>' + b('fac', 'サポカをリセット（' + m + '枚）', m) + '<hr>' + b('all', 'すべてリセット', uma || n || m) + '</div>',
			bind: (box) => box.querySelectorAll('[data-rs]').forEach((x) => { x.onclick = () => {
				const v = x.dataset.rs; T.Win.close();
				if (v === 'own') withUndo('本育成のサポカ' + n + '枚をリセットしました', () => own(true));
				else if (v === 'ownall') withUndo('本育成の編成をリセットしました', () => own(false));
				else if (v === 'fac') withUndo('因子周回のサポカ' + m + '枚をリセットしました', fac);
				else withUndo('サポカ編成をリセットしました', () => { own(false); fac(); });
			}; }) });
	}
	/** 本育成で得るスキルを出して、表の対象から外す。まだ読めていなければ外さずに描き、読めたら描き直す */
	function syncOwn() {
		const res = T.c.mode === 'exam' ? B().own(T.c.doc.builds.exam, () => T.render()) : null;
		T.c.own = res;
		T.c.ownX = res ? res.x : null;
	}
	function drawBuilds() { $('#d-builds').innerHTML = B().html(host(), T.c.own); }
	function drawSum() {
		const c = T.c, K = T.K, S = c.S, rows = C().covRows(c), cov = C().covered(c, rows), add = C().supAdd(c, rows), sel = C().selected(c);
		const n = cov.length + add.length, sup = C().supOn(c);
		const who = sel.length === 2 ? '親A＋親B' : S.B && !S.A ? '親B' : '親A';
		$('#d-sum').innerHTML = '<div class="d-sumn"><button type="button" class="d-cov" data-a="pairwin" title="' + who + '"><b>' + (sel.length ? n : '—') + '</b><span>/ ' + rows.length + '種' + (sup ? '（親' + cov.length + '＋サポカ' + add.length + '）' : '') + (C().ownX(c) ? '<small>本育成の' + (C().visRowsRaw(c).length - C().targetRows(c).length) + '種を除く</small>' : '') + '</span></button>' +
			'<div class="d-gauge"><i data-w="' + (rows.length && sel.length ? n / rows.length * 100 : 0) + '"></i></div></div>' +
			'<div class="d-acts">' + btn('onlymiss', '未所持の行だけ', S.onlyMiss) + btn('six', '6人で見る', S.six && S.A && S.B, off(!(S.A && S.B))) + btn('clear', '親をリセット', false, off(!sel.length)) + '</div>';
		const g = $('#d-sum .d-gauge i'); g.style.width = g.dataset.w + '%';
	}
	function drawSlots() {
		const c = T.c, K = T.K, S = c.S;
		$('#d-slots').innerHTML = ['A', 'B'].map((k) => {
			const p = S[k] && c.M.byId.get(S[k]);
			if (!p) return '<div class="d-slot ' + k + ' e"><button type="button" data-a="slot" data-v="' + k + '"><span class="nm"><b class="bd">' + k + '</b>未選択</span></button></div>';
			const f = c.M.fam(p);
			return '<div class="d-slot ' + k + '"><button type="button" data-a="slot" data-v="' + k + '" title="' + esc(K.fullName(p.uma)) + ' ' + c.M.code(p) + '"><span class="nm"><b class="bd">' + k + '</b><span class="cn">' + esc(K.charaName(p.uma)) + '</span>' + T.own(p) + unreadTag(p) + cos(p) + '</span>' +
				'<span class="sub">青 ' + esc(K.blueText(p.blue)) + '</span><span class="sub">赤 ' + esc(K.redText(p.red)) + '</span>' + [1, 2].map((i) => '<span class="sub">祖 ' + esc(f[i] ? (f[i].missing ? '（消えた親）' : K.charaName(f[i].uma)) : '—') + '</span>').join('') + '</button></div>';
		}).join('');
	}
	/* 名前の後ろの日付は、全部出すか出さないかのどちらかにする。出さないときも、指すと日付が分かる */
	function fitDates() {
		// 衣装名は、1〜2文字しか出ない幅なら出さない（全部の名前はカーソルで出る）
		T.body.querySelectorAll('.cos').forEach((e) => { e.hidden = false; if (e.clientWidth < 30 && e.scrollWidth > e.clientWidth) e.hidden = true; });
		T.body.querySelectorAll('#d-cands .d-cr:not(.two) .pn').forEach((b) => {
			const s = b.querySelector(':scope > small');
			if (!s) return;
			s.hidden = false;
			if (b.scrollWidth > b.clientWidth) s.hidden = true;
		});
	}
	function missBody() {
		const c = T.c, sel = C().selected(c);
		if (!sel.length) return '<div class="u-empty">表の列か親の一覧で親A・親Bを選ぶ</div>';
		const miss = C().missing(c);
		return (miss.length ? '<div class="d-mh">' + btn('copymiss', 'コピー') + '</div>' : '') + '<div class="d-ml">' + (miss.length ? miss.map((s) => '<button type="button" data-a="skill" data-v="' + esc(s.id) + '">' + esc(s.name) + '</button>').join('') : '<span>なし</span>') + '</div>';
	}
	const unreadTag = (p) => window.UmaDeckRaceRank.unread(T.c.M, p) ? '<span class="d-unread">' + window.UmaDeckRaceRank.UNREAD + '</span>' : '';
	T.own = (p) => (p.owner === 'friend' ? '<span class="d-own" role="img" aria-label="フレンドの親" title="フレンドの親">' + UmaPc.icon('shake') + '</span>' : '');
		const who = (list, p) => '<span>' + esc(T.K.charaName(p.uma)) + '</span>' + T.own(p) + unreadTag(p) + (list.filter((q) => T.K.charaName(q.uma) === T.K.charaName(p.uma)).length > 1 ? ' <small>' + T.c.M.code(p) + '</small>' : '');
	/* 名前の右の衣装名（小さく薄い。幅が足りないときはここから省く。CSS の .cos） */
	const cos = (p) => { const c = T.K.costume(p.uma); return c ? '<i class="cos">' + esc(c.title) + '</i>' : ''; };
	const ab = (p) => ['A', 'B'].map((k) => '<button type="button" class="d-ab" data-a="ab' + k + '" data-v="' + esc(p.id) + '" aria-pressed="' + (T.c.S[k] === p.id) + '" aria-label="親' + k + 'にする">' + k + '</button>').join('');
	function candBody() {
		const c = T.c, K = T.K, S = c.S;
		if (T.tab === 'par') {
			const ps = C().visParents(c), rows = C().visRowsRaw(c);
			if (!ps.length) return '<div class="u-empty">親がいません</div>';
			return ps.map((p) => '<div class="d-cr' + (S.A === p.id || S.B === p.id ? ' on' : '') + '"><button type="button" class="pn" data-a="parent" data-v="' + esc(p.id) + '" title="' + esc(K.fullName(p.uma)) + ' ' + c.M.code(p) + '">' + (c.pm.get(p.id) === 1 ? '◎' : c.pm.get(p.id) === 2 ? '○' : '') + who(ps, p) + cos(p) + (K.checkReasons(p).length ? ' <em title="読み取り要確認">！</em>' : '') + '</button><b>' + C().countOf(c, p, rows) + '</b>' + ab(p) + '</div>').join('');
		}
		if (T.tab === 'rec') {
			const r = C().recommend(c, 30);
			if (!r.P) return '<div class="u-empty">親A（または親B）を選ぶと、足すと増える順に並びます</div>';
			if (!r.list.length) return '<div class="u-empty">候補がいません。</div>';
			return r.list.map((x) => '<div class="d-cr rec"><button type="button" class="pn" data-a="parent" data-v="' + esc(x.p.id) + '" title="' + esc(K.fullName(x.p.uma)) + ' ' + c.M.code(x.p) + '">' + who(r.ps, x.p) + cos(x.p) + '</button><small class="st">★' + x.st + (c.mode === 'exam' ? '' : '・遺伝子★' + x.g) + '</small><b title="' + r.lack.length + '種のうち">+' + x.n + '</b><button type="button" class="d-ab wide" data-a="ab' + r.want + '" data-v="' + esc(x.p.id) + '">' + r.want + 'にする</button></div>').join('');
		}
		if (T.tab === 'pair') {
			const r = C().pairs(c, 8);
			if (!r.top.length) return '<div class="u-empty">親が2人以上いません。</div>';
			return r.top.map((x, k) => '<div class="d-cr two"><span class="pn" title="' + esc(K.fullName(x.a.uma) + ' ＋ ' + K.fullName(x.b.uma)) + '">' + who(r.ps, x.a) + ' ＋ ' + who(r.ps, x.b) + (c.mode === 'exam' ? '' : ' <small>遺伝子★' + x.g + '</small>') + '</span><b>' + (x.n + r.bySup) + '<small>/' + r.all.length + '</small></b><button type="button" class="d-ab wide" data-a="pairpick" data-v="' + esc(x.a.id + '|' + x.b.id) + '">選ぶ</button></div>').join('');
		}
		if (T.tab === 'miss') return missBody();
		return raceBody();
	}
	/** レースの判定の規則がまだなら読み始め、読めたら描き直す。読めていなければ true */
	function needRules() {
		const R = window.UmaDeckRaceRank;
		if (R.ready()) return false;
		if (!R.failed()) R.load().then(() => T.render(), () => T.render());
		return true;
	}
	function raceBody() {
		const c = T.c, K = T.K;
		if (needRules()) return '<div class="u-empty">' + (window.UmaDeckRaceRank.failed() ? 'レースの一覧を読み込めませんでした' : '読み込み中…') + '</div>';
		const L = window.UmaDeckRaceRank.raceRanking(K, c.doc, (set) => C().racePairs(c, set, 3));
		if (!L.length) return '<div class="u-empty">組を出せるレースがありません</div>';
		const cur = c.settings.cur;
		return L.map((x) => '<div class="d-race' + (x.set && x.set.id === cur && c.mode === 'star' ? ' cur' : '') + '"><button type="button" class="rh" data-a="race" data-v="' + esc(x.race.id) + '"><b>' + esc(K.raceShortText(x.race) || x.race.name) + '</b><small>' + (x.race.rule === 'no_debuff' ? 'デバフなし・' : '') + x.total + '種</small></button>' +
			(x.top.length ? x.top.map((t) => '<div class="d-cr two"><span class="pn" title="' + esc(K.fullName(t.a.uma) + ' ＋ ' + K.fullName(t.b.uma)) + '">' + who([t.a, t.b], t.a) + ' ＋ ' + who([t.a, t.b], t.b) + '</span><b>' + t.n + '<small>/' + x.total + '</small></b><button type="button" class="d-ab wide" data-a="racepick" data-v="' + esc(x.race.id + '|' + t.a.id + '|' + t.b.id) + '">選ぶ</button></div>').join('') : '<div class="u-empty">親が2人以上いません。</div>') + '</div>').join('');
	}
	function drawCands() {
		const c = T.c, n = C().visParents(c).length, list = $('#d-cands .d-list'), top = list ? list.scrollTop : 0;
		const tabs = [['par', '親 ' + n + '人'], ['rec', '足すと増える順'], ['pair', '2人の組']];
		if (c.mode === 'star') tabs.push(['race', 'レース別']); else if (T.tab === 'race') T.tab = 'par';
		tabs.push(['miss', '未所持' + (C().selected(c).length ? ' ' + C().missing(c).length : '')]);
		$('#d-cands').innerHTML = seg('tab', tabs, T.tab, '親の一覧') + '<div class="d-list">' + candBody() + '</div>';
		$('#d-cands .d-list').scrollTop = top;
		fitDates();
	}
	function drawPlan() {
		const c = T.c, K = T.K, pl = C().plan(c), s = pl.slots, full = K.planFull(pl), act = C().planActive(c);
		const slot = (i) => { const x = s[i] && K.costume(s[i]); return '<button type="button" class="d-pslot' + (i % 3 ? ' gp' : '') + (x ? '' : ' empty') + '" data-a="pslot" data-v="' + i + '" title="' + esc(x ? K.fullName(s[i]) : '') + '"><b>' + K.POS[i] + '</b><span>' + (x ? esc(x.chara) : '衣装を選ぶ') + '</span></button>'; };
		const left = s.filter((x) => !x).length;
		let sum = left ? 'あと' + left + '人' : '';
		if (act) { C().visParents(c); let n1 = 0, n2 = 0; c.pm.forEach((m) => { if (m === 1) n1++; else n2++; }); sum = '◎ そのまま使える <b>' + n1 + '</b>人・○ 祖にできる <b>' + n2 + '</b>人'; }
		if (c.mode === 'exam' && s.some(Boolean)) { const n = C().planCover(c); sum += '　<b>' + (n == null ? '—' : n) + '/' + C().covRows(c).length + '</b> 6人'; }
		$('#d-plan').innerHTML = '<h3>本育成設計</h3><div class="d-pgrid">' + [0, 3].map((h) => '<div>' + slot(h) + slot(h + 1) + slot(h + 2) + '</div>').join('') + '</div>' +
			'<div class="d-pbtn">' + (act ? btn('planoff', '絞り込みをやめる', true) : btn('plango', '絞り込み', full, off(!full))) + btn('planclear', '本育成設計をリセット', false, off(!s.some(Boolean))) + '</div><div class="d-psum">' + sum + '</div>';
	}
	function drawHm() {
		const box = $('#d-hm');
		box.className = 'd-hm';
		if (T.autoLv) pickLv(box);
		T.Table.draw(box);
	}
	/** サポカの中身の欄。表の上の段から下端まで、右に重ねる */
	function drawSide() {
		const box = $('#d-side'), s = T.side;
		if (!box) return;
		if (!s) { box.hidden = true; box.innerHTML = ''; return; }
		const old = box.querySelector('.d-sideb'), keep = old && box.dataset.key === s.key ? old.scrollTop : 0, body = s.html();
		if (!body) { T.side = null; box.hidden = true; box.innerHTML = ''; return; }
		box.dataset.key = s.key;
		box.hidden = false;
		box.innerHTML = '<div class="d-sideh"><h2>' + esc(s.title) + '</h2><button type="button" class="d-sidex" aria-label="閉じる">' + UmaPc.icon('close') + '</button></div><div class="d-sideb mkwin">' + body + '</div>';
		box.querySelector('.d-sidex').onclick = () => { T.side = null; drawSide(); };
		const b = box.querySelector('.d-sideb');
		s.bind(b);
		b.scrollTop = keep;
	}
	/** オススメサポの欄。編成のすぐ下に、表の上へ重ねて出す */
	function drawRec() {
		const box = $('#d-rec'), on = T.view === 'sup' && T.c.mode === 'exam';
		box.hidden = !on;
		if (on) T.Support.draw(box);
	}
	/* 表の大きさを一度も選んでいないときは、縦横とも収まれば「拡大」、収まらなければ「縮小」。表の種類ごとに最初の1回で決め、保存はしない */
	function pickLv(box) {
		const mode = T.c.mode, was = T.lv;
		if (T.autoLv[mode]) T.lv = T.autoLv[mode];
		else {
			T.lv = 2;
			T.Table.draw(box);
			if (!box.clientWidth || !box.querySelector('table')) { T.lv = was; return; }
			if (box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight) T.lv = 1;
			T.autoLv[mode] = T.lv;
		}
		if (T.lv !== was) drawTop();
	}
	T.render = () => {
		if (!T.ready) return;
		saveView();
		// まだ使っていないレースを出すときは、判定の規則を読んでから描き直す
		const cs = C().curSet(T.c);
		if (cs && T.c.mode !== 'exam' && window.UmaDeckRaceRank.untouched(T.c.doc, cs)) needRules();
		syncOwn();
		drawTop(); drawFilters(); drawSum(); drawSlots(); drawBuilds(); drawCands(); drawPlan(); drawHm(); drawRec();
	};
	T.redrawTable = () => { drawHm(); };
	T.drawCands = drawCands;

	/* ---------- 押したとき ---------- */
	const toggle = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));
	function actions() {
		const S = () => T.c.S, val = (b) => b.dataset.v;
		const redraw = () => T.render();
		const needBoth = () => { if (!(S().A && S().B)) { T.toast('先に親A・親Bを選んでください'); return true; } return false; };
		return {
			mode(b) { T.switchMode(val(b)); },
			view(b) { T.view = val(b); redraw(); },
			lv(b) { T.autoLv = null; T.lv = +val(b); UmaPc.prefs.set('deck.lv', T.lv); drawTop(); drawHm(); },
			nb(b) { if (T.lv === 0) return; T.nb = +val(b); UmaPc.prefs.set('deck.nb', T.nb); drawTop(); drawHm(); },
			only(b) { const s = T.c.settings, v = +val(b); s.only = s.only === v ? 0 : v; s.th = s.only === 2 ? 2 : 1; T.saveSettings(); T.rebuild(); redraw(); },
			count() { T.Win.count(); }, sets() { T.Win.sets(); }, reg() { T.Win.register(); }, data() { T.IO.open(); },
			list(b) { S().sf.list = val(b); redraw(); },
			pstyle(b) { toggle(S().pf.style, val(b)); redraw(); }, fr() { S().pf.owner = new Set(C().selfOnly(S().pf) ? [] : ['self']); redraw(); },
			scat(b) { toggle(S().sf.cat, val(b)); redraw(); }, sdist(b) { toggle(S().sf.dist, val(b)); redraw(); }, sstyle(b) { toggle(S().sf.style, val(b)); redraw(); },
			pairwin() { if (!C().selected(T.c).length) T.toast('親A・親Bを選んでください'); else T.Win.pair(); },
			onlymiss() { S().onlyMiss = !S().onlyMiss; redraw(); },
			six() { if (needBoth()) return; S().six = !S().six; redraw(); },
			clear() { if (!S().A && !S().B) return; S().A = S().B = null; S().onlyMiss = false; S().six = false; redraw(); },
			slot(b) { const k = val(b), p = S()[k] && T.c.M.byId.get(S()[k]); if (p) T.Win.parent(p); else { T.tab = C().selected(T.c).length ? 'rec' : 'par'; drawCands(); } },
			tab(b) { T.tab = val(b); UmaPc.prefs.set('deck.tab', T.tab); drawCands(); },
			parent(b) { const p = T.c.M.byId.get(val(b)); if (p) T.Win.parent(p); },
			abA(b) { T.togglePick('A', val(b)); }, abB(b) { T.togglePick('B', val(b)); },
			pairpick(b) { const [a, z] = val(b).split('|'); S().A = a; S().B = z; redraw(); },
			race(b) { const id = 'r:' + val(b); T.switchMode('star'); T.addRaceSet(val(b)); T.pickSet(id); },
			racepick(b) { const [r, a, z] = val(b).split('|'); S().A = a; S().B = z; this.race({ dataset: { v: r } }); },
			skill(b) { T.Win.skill(T.K.skill(val(b)), b); },
			copymiss() { T.IO.copyMissing(); },
			pslot(b) { T.Win.slot(+val(b)); },
			plango() { if (!T.K.planFull(C().plan(T.c))) return; T.editPlan((pl) => { if (T.K.planFull(pl)) pl.applied = true; }); redraw(); },
			planoff() { T.editPlan((pl) => { pl.applied = false; }); redraw(); },
			planclear() {
				const k = C().curKey(T.c), prev = JSON.parse(JSON.stringify(C().plan(T.c)));
				T.editPlan((pl) => { Object.assign(pl, T.K.emptyPlan()); }); redraw();
				T.toast('本育成設計をリセットしました', null, { action: '元に戻す', onAction: () => { T.editHead((doc) => { doc.plans[k] = JSON.parse(JSON.stringify(prev)); }); redraw(); } });
			},
			reset() {
				const s = S(); s.pf = { style: new Set(), owner: new Set() }; s.sf = { list: 'all', cat: new Set(), dist: new Set(), style: new Set(), q: '' }; s.onlyMiss = false;
				const st = T.c.settings; if (st.only) { st.only = 0; st.th = 1; T.saveSettings(); T.rebuild(); }
				if (T.c.doc.plans[C().curKey(T.c)]) T.editPlan((pl) => { pl.applied = false; });
				redraw();
			},
			none() { T.pickSet('none'); }
		};
	}

	let qT = 0;
	/* 絞り込みの欄は、マウスを当てると開く（選ぶ・外すが1回ずつで済む）。当てて開いた欄は、離れると閉じる */
	function hoverOpen(box) {
		let label = null, openT = 0, shutT = 0;
		const find = (l) => T.body.querySelector('.d-dd[data-dd="' + l + '"]');
		box.addEventListener('pointerover', (e) => {
			const d = e.pointerType === 'mouse' && e.target.closest('.d-dd');
			if (!d) return;
			clearTimeout(shutT); clearTimeout(openT);
			if (d.open) return;
			const l = d.dataset.dd;
			openT = setTimeout(() => {
				const x = find(l);
				if (!x || x.open || !x.matches(':hover')) return;
				T.body.querySelectorAll('.d-dd[open]').forEach((y) => { y.open = false; });
				x.open = true; label = l;
			}, 120);
		});
		box.addEventListener('pointerout', (e) => {
			const d = e.pointerType === 'mouse' && e.target.closest('.d-dd');
			if (!d || d.contains(e.relatedTarget) || d.dataset.dd !== label) return;
			clearTimeout(shutT);
			shutT = setTimeout(() => { const x = find(label); if (x && !x.matches(':hover')) { x.open = false; label = null; } }, 250);
		});
		// 当てて開いた欄の見出しを続けて押しても、閉じないようにする（キーボードの押下は今までどおり開閉する）
		box.addEventListener('click', (e) => {
			const s = e.detail > 0 && e.target.closest('.d-dd > summary');
			if (s && s.parentElement.open && s.parentElement.dataset.dd === label) e.preventDefault();
		});
	}
	function wire(box, A) {
		hoverOpen(box);
		box.addEventListener('click', (e) => {
			const b = e.target.closest('[data-a]');
			// 押すと欄を描き直すので、どの欄の中かは描き直す前に見る
			const d = e.target.closest('details'), kept = d && d.dataset.dd;
			if (b && box.contains(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && A[b.dataset.a]) A[b.dataset.a](b, e);
			// 開いた欄の外を押したら閉じる
			T.body.querySelectorAll('.d-dd[open]').forEach((x) => { if (x.dataset.dd !== kept) x.open = false; });
		});
		box.addEventListener('change', (e) => { const k = e.target.dataset.c; if (k === 'cs' || k === 'rs') { T.c.S[k] = e.target.value; T.render(); } });
		box.addEventListener('input', (e) => {
			if (e.target.dataset.c !== 'q') return;
			T.c.S.sf.q = e.target.value; clearTimeout(qT);
			qT = setTimeout(() => { saveView(); drawSum(); drawBuilds(); drawCands(); drawHm(); }, 150);
		});
	}

	UmaPc.screen('deck', {
		async mount(ctx) {
			await UmaPc.need(['js/pc/deck/calc.js', 'js/pc/deck/race-rank.js', 'js/pc/deck/table.js', 'js/pc/deck/windows.js', 'js/pc/deck/io.js', 'js/pc/deck/support.js', 'css/deck-train.css']);
			const sh = ctx.shell;
			Object.assign(T, { K: ctx.bridge.core, C: window.UmaDeckCalc, bridge: ctx.bridge, top: ctx.top, body: ctx.body, shell: sh });
			T.toast = (s, kind, opts) => sh.toast(s, Object.assign(kind ? { kind: kind } : {}, opts));
			T.lv = UmaPc.prefs.get('deck.lv', 0.5); T.autoLv = T.lv === 0.5 ? {} : null; if (T.autoLv) T.lv = 1; T.nb = UmaPc.prefs.get('deck.nb', 2); T.tab = UmaPc.prefs.get('deck.tab', 'par');
			ctx.top.classList.add('d');
			ctx.body.classList.add('d');
			ctx.body.innerHTML = '<div class="d-grid"><div class="d-slots" id="d-slots"></div><div class="d-sum" id="d-sum"></div><div class="d-builds" id="d-builds"></div><div class="d-cands" id="d-cands"></div><div class="d-flt" id="d-flt"></div><div class="d-hm" id="d-hm"></div><div class="d-rec u-paper" id="d-rec" role="region" aria-label="オススメサポ" hidden></div><div class="d-side u-paper" id="d-side" role="region" aria-label="サポカの中身" hidden></div><div class="d-plan" id="d-plan"></div></div>';
			T.Table = D.makeTable(T); T.Win = D.makeWindows(T); T.IO = D.makeIO(T); T.Support = D.makeSupport(T);
			const A = actions();
			wire(ctx.top, A); wire(ctx.body, A);
			ctx.body.querySelector('#d-builds').addEventListener('click', (e) => { const b = e.target.closest('[data-mk]'); if (b) B().click(host(), b); });
			sh.onKey((e) => { if (sh.current() !== 'deck' || e.key !== 'Escape') return false; const d = ctx.body.querySelector('.d-dd[open]'); if (d) { d.open = false; return true; } if (T.side) { T.side = null; drawSide(); return true; } if (T.view === 'sup') { T.view = 'table'; T.render(); return true; } return false; });
			// 「全体」は1枚の図で、描いたときの色が残る。明暗が替わったら描き直す
			new MutationObserver(() => { if (T.ready && T.lv === 0 && ctx.body.clientWidth) drawHm(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
			await loadAbbr();
			await load(true);
			T.ready = true;
			T.render();
			if (D.useShare) D.useShare(T);
			let w = 0;
			new ResizeObserver(() => { const k = ctx.body.clientWidth * 10000 + ctx.body.clientHeight; if (k !== w) { w = k; if (T.ready && ctx.body.clientWidth) { fitFilters(); fitDates(); drawHm(); } } }).observe(ctx.body);
		},
		refresh(reason) { if (T.ready && (reason === 'changed' || reason === 'resume')) T.reload(); }
	});
})();
