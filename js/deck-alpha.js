/* js/deck-alpha.js — Deck (αテスト) の本体（ヒートマップの表・親の小窓・2組・本育成設計・レース/周回セット・データ出力）。
 * データの形と計算は js/deck-alpha-core.js、見た目は css/deck-alpha.css。
 *
 * ■ 2つの表: UmaStar 用と UmaExam 用（技能試験）を、セットの小窓の「UmaStar｜UmaExam」で切り替える。親の選択・絞り込み・並びは表ごとに覚え、
 *   開き直しても残す（設定の view。親のデータとバックアップの形は変えない）。
 *   - UmaStar 用の「デフォルト」の行は、「デフォルト」・すべてのレースのセット・「レース指定なし／本育成編成なし」で送った一覧を合わせたもの。
 *   - UmaExam から登録した親は技能試験の表にだけ出し、「デフォルト」には出さない。レースのセットには親の小窓で選んだときだけ入る。
 *   - 技能試験の充足の分母は、名前で絞っても一覧の全部の種数。
 * ■ オススメサポ（技能試験の表だけ）: 未所持スキルを最も多く埋めるサポートカード。計算は js/deck-alpha-support.js。
 *   上の切り替え（supMode）で本育成の6枚と因子周回の6枚。効率の基準は supMin。条件（除外したカード supEx・枚数 supN・選び方 supBy〔'eff'＝効率の合計、ほかは種類数〕・種類 supTy・指定したカード supFix・
 *   ピン止め supPin・対象から外したスキル supOff）と、表に反映した組（sup）は設定（meta の settings）に持つ。親のデータとバックアップの形は変えない。
 * ■ 「表示」の★1以上・★2以上は settings.only（0＝どちらもOFF・1・2）。ON はその★を誰かが持つ行だけに絞る。OFF の数え方は★1以上。
 *   settings.th は数え方（1か2）で、only から決める。only の無い保存データは、th が 2 なら ★2以上の ON、ほかは OFF。
 * ■ 表は見える範囲だけ描く。列の見出し・左上の欄・名前の列は css の position: sticky で固定する
 *   （スクロールの知らせを待って JS で動かすと、1コマ遅れて見出しがずれ、すきまにマスが見える）。
 * ■ 別のタブで登録・取り消しをしたら読み直す。
 * ■ URL: ?theme=light|dark（見た目の固定）・?lv=0|1|2・?pane=parent|skill|view|sort|plan・?set=none|r:race-0002|arc:medium・?A=p3&B=p9・?six=1・
 *      ?sheet=data|card:p3|pair|set|tool・?mode=star|exam（撮影用）
 */
(function () {
	'use strict';
	const DECK_ALPHA_JS_VERSION = '2027-01-01z';
	const K = window.DeckAlpha;
	const $ = (s) => document.querySelector(s);
	const Q = new URLSearchParams(location.search);
	const stage = $('#stage');
	const isNarrow = () => matchMedia('(max-width: 720px)').matches;
	/* ---------- スマホの新しい画面（印 uma-sp-ui が on で、新しい画面を選んだとき）。この分かれ道の外は、前の画面のまま ---------- */
	const isSp = () => document.documentElement.getAttribute('data-ui') === 'sp';
	/** 今の画面をスマホの幅で出している */
	const isPhone = () => !isSp() && isNarrow();
	/** 「未読」の判定とレース別の数え方（js/pc/deck/race-rank.js）。スマホの新しい画面と、今の画面のセットの一覧（2人の組）で使う */
	const RR = () => (window.UmaDeckRaceRank || null);
	const lazyFiles = (document.querySelector('script[data-race]') || { dataset: {} }).dataset.race;
	const loadScript = (src) => new Promise((ok, ng) => { const e = document.createElement('script'); e.src = src; e.async = false; e.onload = ok; e.onerror = () => { e.remove(); ng(new Error(src)); }; document.head.append(e); });
	let raceLoading = null;
	/** 今の画面では UmaPc が無いので、要るファイルを版つきでここから読む（race-rank.js は、規則が読み込み済みなら UmaPc を使わない） */
	function loadRaceFiles() {
		if (!raceLoading) raceLoading = (lazyFiles || '').split(' ').filter((f) => !(window.UmaSkillDeckCore && /uma-skill-deck-(core|styles)\.js/.test(f))).reduce((p, f) => p.then(() => loadScript(f)), Promise.resolve()).catch((e) => { raceLoading = null; throw e; });
		return raceLoading;
	}
	async function spLoad() {
		if (!isSp() || window.UmaDeckRaceRank) return;
		for (let i = 0; !window.UmaPc && i < 200; i++) await new Promise((r) => setTimeout(r, 25));
		if (window.UmaPc) await window.UmaPc.loadJs('js/pc/deck/race-rank.js').catch(() => toast('読み込めませんでした'));
	}
	/** セットの一覧で組を数えるあいだだけ true。今の画面の表は、まだ使っていないレースでも前のとおり（親がいないと出す） */
	let ranking = false;
	/** まだ使っていないレースのセットは、「デフォルト」の親と一覧から出す */
	const spUnused = (s) => (isSp() || ranking) && !!RR() && !isExam() && RR().untouched(S.doc, s);
	/** そのレースの判定の規則がまだなら読み、読めたら描き直す */
	function spRules() {
		const R = RR();
		if (!R || R.ready() || R.failed() || !spUnused(curSet())) return;
		R.load().then(() => renderAll(), () => toast('レースの一覧を読み込めませんでした'));
	}
	const spUnreadTag = (p, k) => (isSp() && RR() && (k == null ? RR().unread(S.M, p) : RR().unreadMember(S.M, p, k)) ? '<span class="sp-unread">' + RR().UNREAD + '</span>' : '');
	const spStar = (c) => isSp() && !!RR() && (c.kind === 'p' ? RR().unread(S.M, c.p) : RR().unreadMember(S.M, c.p, c.k));

	const S = { doc: null, settings: null, M: null, lv: 1, pane: null, A: null, B: null, rs: 'def', cs: 'def',
		pf: { style: new Set(), owner: new Set() }, sf: { list: 'all', cat: new Set(), dist: new Set(), style: new Set(), q: '' },
		onlyMiss: false, six: false, fixedTheme: null, perf: {}, pm: new Map() };

	/* ---------- 起動 ---------- */
	async function init() {
		const th = Q.get('theme'); if (th === 'light' || th === 'dark') S.fixedTheme = th;
		let loaded;
		try { loaded = await K.store.load(); } catch (e) { stage.innerHTML = '<div class="empty">この端末では保存が使えません（' + K.esc(e.message) + '）</div>'; return; }
		S.perf.load = loaded.ms;
		S.settings = readSettings(loaded.meta.settings);
		if (Q.get('mode')) S.settings.mode = Q.get('mode');
		S.mode = S.settings.mode === 'exam' ? 'exam' : 'star';
		// 色は js/theme.js が <head> で付けてある。?theme= のときだけ上書きする（撮影用）
		if (S.fixedTheme) K.applyTheme(S.fixedTheme);
		S.doc = K.assemble(loaded);
		await runArchive();
		await loadUndo();
		if (Q.has('set')) S.settings.cur = Q.get('set');
		if (S.settings.cur === 'exam' || !K.findSet(S.doc, S.settings.cur)) S.settings.cur = 'none';
		S.lv = Q.has('lv') ? +Q.get('lv') : 1;
		applySetDefaults();
		restoreViews();
		if (Q.get('A')) S.A = Q.get('A'); if (Q.get('B')) S.B = Q.get('B'); if (Q.get('six') === '1') S.six = true;
		rebuild();
		await spLoad();
		renderAll();
		if (Q.get('pane')) { S.pane = Q.get('pane'); applyPanes(); renderStage(true); }
		const sh = Q.get('sheet'); if (sh === 'data') openData(); else if (sh && sh.startsWith('card:')) { const p = S.M.byId.get(sh.slice(5)); if (p) nav(() => parentSheet(p)); } else if (sh === 'pair') openPairDetail(); else if (sh === 'set') openSetPicker(); else if (sh === 'tool') openTool();
		// 「親を追加」（js/deck-alpha-share.js）が使う小窓と読み直し
		window.__deckAlphaUI = { state: S, openSheet, closeSheet, toast, reload };
		// 検査から読む口（画面には出ない）
		window.__deckAlpha = { version: DECK_ALPHA_JS_VERSION, S, K, measure, draw: () => renderStage(true), openData, switchMode, renderAll, covRows, planCover, inertia: () => inert !== 0 };
	}
	/* ---------- ほかのタブ（UmaStar・UmaExam の結果の画面）で登録・取り消しをしたら読み直す ---------- */
	/** 保存してある設定を、今の形で読む（★の ON/OFF は only、数え方は th） */
	function readSettings(saved) {
		const s = Object.assign({}, K.DEFAULT_SETTINGS, saved || {});
		if (s.only !== 0 && s.only !== 1 && s.only !== 2) s.only = s.th === 2 ? 2 : 0;
		s.th = s.only === 2 ? 2 : 1;
		return s;
	}
	const readRev = () => { try { return localStorage.getItem(K.REV_KEY); } catch (e) { return null; } };
	let seenRev = readRev();
	async function loadUndo() { try { S.undo = await K.lastUndo(); } catch (e) { S.undo = null; } }
	/** views … 表の選択・絞り込み・並びも、保存してある形に合わせる（新しい画面から切り替えたとき） */
	async function reload(views) {
		const loaded = await K.store.load();
		S.doc = K.assemble(loaded);
		S.settings = readSettings(loaded.meta.settings); S.settings.mode = S.mode;
		if (S.settings.cur === 'exam' || !K.findSet(S.doc, S.settings.cur)) S.settings.cur = 'none';
		await loadUndo();
		const has = (id) => S.doc.parents.some((p) => p.id === id);
		if (S.A && !has(S.A)) S.A = null;
		if (S.B && !has(S.B)) S.B = null;
		closeSheet();
		if (views) { const pane = S.pane; restoreViews(); S.pane = pane; }
		rebuild(); renderAll();
	}
	async function reloadIfChanged() { const r = readRev(); if (!S.M || r === seenRev) return; seenRev = r; await reload(); }
	window.addEventListener('storage', (e) => { if (e.key === K.REV_KEY) reloadIfChanged(); });
	window.addEventListener('pageshow', reloadIfChanged);
	document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reloadIfChanged(); });
	/** 直前の登録に含まれる親か */
	const inLastReg = (id) => !!S.undo && (S.undo.added.includes(id) || S.undo.before.some((p) => p.id === id));
	async function undoRegistration() {
		let ok = false;
		try { ok = await K.undoLast(S.undo && S.undo.id); } catch (e) { /* 下の知らせ */ }
		seenRev = readRev();
		await reload();
		toast(ok ? '取り消しました' : '取り消せませんでした');
	}
	/** 衣装を修正（二つ名かキャラ名で探して選ぶ）。target は親そのものか、親と一緒に登録した祖 */
	function costumeSheet(p, target, who) {
		const cur = target.uma;
		openSheet('<h2 id="sheetTitle">' + who + '衣装を修正<span class="sub">' + K.esc(K.fullName(cur)) + '</span></h2>' +
			'<input class="txt" id="cosQ" type="search" placeholder="二つ名かキャラ名で探す" aria-label="二つ名かキャラ名で探す" autocomplete="off" />' +
			'<div class="list" id="cosList"></div><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>', '#cosQ');
		bindCostumeSearch(cur, (uma) => { K.touch(S.doc, p); target.uma = uma; saveParents([p]); rebuild(); back(); renderAll(); });
		bindClose();
	}
	/** 読み取り要確認の欄と「衣装を修正」。「Deck (αテスト)に登録する」で登録した親（check がある）だけに出す */
	function checkBox(p) {
		if (!p.check) return '';
		const why = K.checkReasons(p);
		const btn = '<button class="btn" type="button" data-fix>衣装を修正</button>';
		return why.length ? '<div class="ckbox"><p><b>読み取り要確認</b>　' + K.esc(why.join('・')) + '</p>' + btn + '</div>' : '<div class="row">' + btn + '</div>';
	}
	/** 終了したレースを終了レースのカテゴリへ（開いたときと、バックアップを読み込んだとき） */
	async function runArchive() {
		const cur = S.settings.cur; const curSet = K.findSet(S.doc, cur);
		const r = K.archiveEnded(S.doc);
		if (!r.moved.length) return;
		try { await K.store.commit({ put: r.changed, meta: Object.assign({ doc: K.docHead(S.doc) }, r.builds ? { builds: S.doc.builds } : {}) }); } catch (e) { toast('保存できませんでした'); }
		if (curSet && curSet.kind === 'race' && !K.findSet(S.doc, cur)) S.settings.cur = 'arc:' + (curSet.race.surface === 'dirt' ? 'dirt' : curSet.race.distanceCategory);
		toast('終了したレースを付け替えました：' + r.moved.join('、'));
	}
	function rebuild() { const t0 = performance.now(); S.M = K.makeModel(S.doc, S.settings); S.perf.model = performance.now() - t0; }
	const saveSettings = () => K.store.putMeta('settings', S.settings).catch(() => toast('設定を保存できませんでした'));
	const saveHead = () => K.store.putHead(S.doc).catch(() => toast('保存できませんでした'));
	const saveParents = (list) => K.store.putParents(list).catch(() => toast('保存できませんでした'));

	/* ---------- レース/周回セット ---------- */
	const isExam = () => S.mode === 'exam';
	const curSet = () => isExam() ? K.findSet(S.doc, 'exam') : K.findSet(S.doc, S.settings.cur);
	const curKey = () => isExam() ? 'exam' : (curSet() ? S.settings.cur : 'none');
	/** セットを選んだとき: 「一覧」の絞りだけ戻す。脚質の絞りは利用者が自分で選ぶ（①の脚質は入れない。選んだ脚質はセットを変えても残る） */
	function applySetDefaults() { S.sf.list = 'all'; }
	function pickSet(key) { S.settings.cur = key; saveSettings(); applySetDefaults(); renderAll(); }
	/** 遺伝子の行の条件: 距離とバ場はセットの条件、脚質は親(列)の脚質の絞り */
	function cond() { const c = K.setCond(curSet()); return { dist: c.dist, surface: c.surface, styles: [...S.pf.style] }; }
	/** 「デフォルト」と「レース指定なし／本育成編成なし」では 距離・脚質・バ場 の3行を出し、条件の無い行は無効にする（off: 行の名前もマスも薄く・マスは空）。
	 *  脚質の行は、親(列)の脚質の絞りがあれば数える。無効の行は keys が空なので★の数はどれも 0（2組を探す・おすすめの並べ方に影響しない） */
	function grows() {
		if (isExam()) return []; // 技能試験の表に遺伝子の行は無い
		const g = S.M.geneRowsOf(cond());
		if (curSet() && curSet().kind !== 'norace') return g;
		const st = g.find((r) => r.key === 'style');
		return [{ key: 'dist', keys: [], label: '距離', off: true }, st || { key: 'style', keys: [], label: '脚質', off: true }, { key: 'surface', keys: [], label: 'バ場', off: true }];
	}
	/** 行の一覧を持つもの: セットを選んでいればそのセット、「デフォルト」なら送った一覧を全部合わせたもの（一度も送っていなければ無い） */
	const listSet = () => { const c = curSet(); if (c && c.kind === 'norace') return c.sends ? c : null; return c || K.defaultList(S.doc); };

	/* ---------- 本育成設計（セットごとに1つ保存） ---------- */
	function plan() { const k = curKey(); return S.doc.plans[k] || (S.doc.plans[k] = K.emptyPlan()); }
	const planActive = () => { const pl = S.doc.plans[curKey()]; return !!pl && pl.applied && K.planFull(pl); };

	/* ---------- 見える親・行 ---------- */
	function visParents() {
		const M = S.M, f = S.pf, s = curSet(), pa = planActive(), pl = pa ? plan() : null;
		S.pm = new Map();
		const unused = spUnused(s);
		let ps = S.doc.parents.filter((p) => {
			if (unused && !K.inNoneList(p)) return false;
			if (s && !unused && !(isExam() ? K.inExamTable(S.doc, p) : (p.sets || []).includes(s.id))) return false;
			if (!s && !K.inNoneList(p)) return false; // UmaExam から登録した親は「デフォルト」に出さない
			if (f.style.size && !(p.tags.style || []).some((x) => f.style.has(x))) return false;
			if (f.owner.size && !f.owner.has(p.owner)) return false;
			if (pa) { const m = K.planMatch(M, p, pl); if (!m) return false; S.pm.set(p.id, m); }
			return true;
		});
		const rows = targetRows();
		if (S.cs === 'def') ps.sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no);
		else if (S.cs === 'many') { const c = (p) => rows.reduce((n, x) => n + (M.famHas(p, x.id) ? 1 : 0), 0); const cc = new Map(ps.map((p) => [p.id, c(p)])); ps.sort((a, b) => cc.get(b.id) - cc.get(a.id) || b.date.localeCompare(a.date)); }
		else if (S.cs === 'owner') ps.sort((a, b) => (a.owner === b.owner ? (b.date.localeCompare(a.date) || b.no - a.no) : a.owner === 'self' ? -1 : 1));
		if (pa) ps = ps.filter((p) => S.pm.get(p.id) === 1).concat(ps.filter((p) => S.pm.get(p.id) === 2)); // (1) そのまま使える → (2) 祖にできる
		return ps;
	}
	/** スキルの一覧を送っていないまとまり（「レース指定なし／本育成編成なし」・②を選ばずに登録したレース）の行: そのまとまりの親（と祖）が持つスキル */
	function heldRows(key) {
		const set = new Set();
		S.doc.parents.forEach((p) => { if ((p.sets || []).includes(key)) S.M.fam(p).forEach((m) => Object.keys(m.skills || {}).forEach((id) => set.add(id))); });
		return [...set].map(K.skill).sort((a, b) => a.order - b.order);
	}
	/** 行の母集団: セットを選んでいればそのセットのスキルの一覧、「デフォルト」なら送った一覧を全部合わせたもの。一度も送っていなければ親が持っているスキル全部 */
	function visRowsRaw() {
		const f = S.sf, q = f.q.trim(), s = listSet();
		const unsent = s && (s.kind === 'race' || s.kind === 'arc') && !Object.keys(s.skills).length && S.doc.parents.some((p) => p.read && (p.sets || []).includes(s.id));
		const ids = spUnused(curSet()) ? (RR().ready() && RR().derivedIds({ K, doc: S.doc }, curSet().raceId)) || [] : null;
		const base = ids ? ids.map(K.skill).sort((a, b) => a.order - b.order) : s && !unsent ? Object.keys(s.skills).map(K.skill).sort((a, b) => a.order - b.order) : curSet() ? heldRows(curSet().id) : S.M.rows;
		const twoLists = K.sendsKind(s) && s.sends > 1;
		return base.filter((x) => {
			if (twoLists && f.list !== 'all') { const old = K.oldOnly(s, x.id); if (f.list === 'new' ? old : !old) return false; }
			if (f.cat.size && !f.cat.has(x.cat)) return false;
			if (f.dist.size && !x.dist.some((d) => f.dist.has(d))) return false;
			if (f.style.size && !x.style.some((d) => f.style.has(d))) return false;
			if (q && !x.name.includes(q)) return false;
			return true;
		});
	}
	function selected() { return [S.A, S.B].map((id) => id && S.M.byId.get(id)).filter(Boolean); }
	/** 表に反映中のサポカ（技能試験の表だけ。無ければ null）と、そこから得られるスキルの id */
	const supOn = () => (isExam() && S.settings.sup) || null;
	const supIds = () => new Set(supOn() ? supOn().skills : []);
	/** 技能試験の表で、本育成で得るので対象から外す id。無ければ null（js/pc/deck/calc.js と同じ） */
	const ownX = () => (isExam() && S.ownX && S.ownX.size ? S.ownX : null);
	const isOwn = (id) => !!ownX() && ownX().has(id);
	/** 親の数え方の対象になる行 */
	const targetRows = () => { const x = ownX(), rows = visRowsRaw(); return x ? rows.filter((s) => !x.has(s.id)) : rows; };
	/** 反映中のサポカで埋まるスキル（選んだ親が持つものは除く） */
	function supAdd(rows) { const cov = new Set(covered(rows).map((s) => s.id)), su = supIds(); return rows.filter((s) => su.has(s.id) && !cov.has(s.id)); }
	function covered(rows) { const sel = selected(); return rows.filter((s) => sel.some((p) => S.M.famHas(p, s.id))); }
	function visRows(ps) {
		const M = S.M; let rows = visRowsRaw();
		// 「未所持スキル」: 親を選んでいれば選んだ親（と反映中のサポカ）に無い行、選んでいなければ出ている親のだれも持たない行。押している間は★の ON で絞らない（何も残らないため）
		if (S.onlyMiss && selected().length) { const cov = new Set(covered(rows).concat(supAdd(rows)).map((s) => s.id)); rows = rows.filter((s) => !cov.has(s.id)); }
		else if (S.onlyMiss) rows = rows.filter((s) => !rowMaxOf(ps, s.id));
		else if (S.settings.only) { const par = S.six && S.A && S.B ? selected() : ps; rows = rows.filter((s) => rowMaxOf(par, s.id)); }
		if (S.rs === 'few') { const pool = isExam() ? S.doc.parents.filter((p) => K.inExamTable(S.doc, p)) : S.doc.parents.filter((p) => K.inNoneList(p) || (p.sets || []).some((x) => x !== 'exam')); const c = (s) => pool.reduce((n, p) => n + (M.famHas(p, s.id) ? 1 : 0), 0); const cc = new Map(rows.map((s) => [s.id, c(s)])); rows.sort((a, b) => cc.get(a.id) - cc.get(b.id) || a.order - b.order); }
		else if (S.rs === 'max') { const mx = new Map(rows.map((s) => [s.id, rowMaxOf(ps, s.id)])); rows.sort((a, b) => mx.get(b.id) - mx.get(a.id) || a.order - b.order); }
		else if (S.rs === 'eff') { const ef = (s) => K.EFF[s.id] == null ? -1 : K.EFF[s.id]; rows.sort((a, b) => ef(b) - ef(a) || a.order - b.order); }
		else if (S.rs === 'set') { rows.sort((a, b) => K.setPos(a.id) - K.setPos(b.id) || a.order - b.order); }
		else if (S.rs === 'cat') { const o = { scenario: 0, outside: 1, factor: 2, other: 3 }; rows.sort((a, b) => o[a.cat] - o[b.cat] || a.order - b.order); }
		// 本育成で取る行は、下にまとめて見出しを付ける。「未所持スキル」では出さない
		const x = ownX(), out = x ? rows.filter((s) => x.has(s.id)) : [];
		if (out.length) { rows = rows.filter((s) => !x.has(s.id)); if (!S.onlyMiss) rows = rows.concat({ id: '__own', head: true, name: '本育成で取る ' + out.length + '種', cat: 'other', order: 1e9, dist: [], style: [] }, out); }
		return rows;
	}
	function columns(ps) {
		if (S.six && S.A && S.B) {
			const out = []; [S.A, S.B].forEach((id, si) => { const p = S.M.byId.get(id); if (!p) return; S.M.fam(p).forEach((m, k) => out.push({ kind: 'm', p, m, k, role: (si ? 'B' : 'A') + (k ? k : ''), pos: K.POS[si * 3 + k] })); });
			return out;
		}
		return ps.map((p) => ({ kind: 'p', p }));
	}

	/* ---------- 文言の部品（青・赤・緑の因子は色で分かるので「青」「赤」「緑」の字は出さない） ---------- */
	function nameOf(p) { return K.fullName(p.uma); }
	function fzHtml(p) {
		const g = p.green == null ? '—' : K.starText(p.green);
		return '<span class="fz b' + (p.blue ? '' : ' none') + '" title="青因子">' + K.esc(K.blueText(p.blue)) + '</span>' +
			'<span class="fz r' + (p.red ? '' : ' none') + '" title="赤因子">' + K.esc(K.redText(p.red)) + '</span>' +
			'<span class="fz g' + (p.green == null ? ' none' : '') + '" title="緑因子">' + K.esc(K.uniqName(p.uma) || '固有') + ' ' + g + '</span>';
	}

	/* ---------- 引き出しの部品 ---------- */
	/** 複数選べる欄: 角の四角い札（見た目は css の .tag） */
	function chips(el, items, isOn, onTap) { el.innerHTML = ''; items.forEach(([v, t, dis]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tag'; b.textContent = t; b.disabled = !!dis; b.setAttribute('aria-pressed', isOn(v) ? 'true' : 'false'); b.onclick = () => { onTap(v); renderAll(); }; el.appendChild(b); }); }
	/** 1つだけ選ぶ欄: 1本につながった帯（選んだ所だけ塗る） */
	function segOf(el, items, isOn, onTap, label) { el.innerHTML = ''; const g = document.createElement('span'); g.className = 'seg sm'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); items.forEach(([v, t]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-pressed', isOn(v) ? 'true' : 'false'); b.onclick = () => { onTap(v); renderAll(); }; g.appendChild(b); }); el.appendChild(g); }
	const toggleSet = (set, v) => set.has(v) ? set.delete(v) : set.add(v);
	/** 充足の分母（UmaExam は名前で絞っていても一覧の全部） */
	function covRows() { return isExam() ? Object.keys(curSet().skills).filter((id) => !isOwn(id)).map(K.skill).sort((a, b) => a.order - b.order) : visRowsRaw(); }
	/** どちらの表かで出す項目を変える（data-for="star"＝UmaStar 用だけ・data-for="exam"＝UmaExam 用だけ） */
	function syncModeUi() {
		document.querySelectorAll('[data-for]').forEach((el) => { el.hidden = el.dataset.for !== S.mode; });
		const sel = $('#rs');
		if (sel.dataset.mode !== S.mode) {
			sel.dataset.mode = S.mode;
			const rs = [['def', '既定（ゲーム内）'], ['few', '所持率の低いスキル順'], ['max', '★数の大きい順'], isExam() ? ['eff', '効率の高い順'] : ['cat', '分類ごと'], ['set', 'スキルセット順']];
			sel.innerHTML = rs.map(([v, t]) => '<option value="' + v + '">' + t + '</option>').join('');
		}
		$('#colMax').setAttribute('aria-pressed', S.settings.colMax ? 'true' : 'false');
		$('#colEff').setAttribute('aria-pressed', S.settings.colEff ? 'true' : 'false');
	}
	function renderFilters() {
		syncModeUi();
		chips($('#pf-style'), Object.entries(K.STYLE), (v) => S.pf.style.has(v), (v) => toggleSet(S.pf.style, v));
		chips($('#pf-owner'), [['self', '自分'], ['friend', 'フレンド']], (v) => S.pf.owner.has(v), (v) => toggleSet(S.pf.owner, v));
		const s = listSet(), two = K.sendsKind(s) && s.sends > 1;
		$('#sf-listRow').hidden = !two;
		if (two) segOf($('#sf-list'), [['all', '全部'], ['new', '最新の一覧'], ['old', '前回までだけ']], (v) => S.sf.list === v, (v) => { S.sf.list = v; }, 'スキルの一覧');
		// 分類の「そのほか」の札は出さない
		chips($('#sf-cat'), Object.entries(K.CAT).filter(([v]) => v !== 'other'), (v) => S.sf.cat.has(v), (v) => toggleSet(S.sf.cat, v));
		chips($('#sf-dist'), Object.entries(K.DIST), (v) => S.sf.dist.has(v), (v) => toggleSet(S.sf.dist, v));
		chips($('#sf-style'), Object.entries(K.STYLE), (v) => S.sf.style.has(v), (v) => toggleSet(S.sf.style, v));
		$('#cs').value = S.cs; $('#rs').value = S.rs;
		$('#catLegendRow').hidden = S.rs !== 'cat'; // 分類の色の凡例は「分類ごと」のときだけ
		document.querySelectorAll('[data-th]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.th === S.settings.only ? 'true' : 'false'));
		$('#dotView').hidden = !S.settings.only;
		document.querySelectorAll('[data-lv]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.lv === S.lv ? 'true' : 'false'));
		$('#gpToggle').setAttribute('aria-pressed', S.settings.gp ? 'true' : 'false');
		$('#geneToggle').setAttribute('aria-pressed', S.settings.geneRows ? 'true' : 'false');
		$('#dotParent').hidden = !(S.pf.style.size || S.pf.owner.size);
		$('#dotSkill').hidden = !(S.sf.cat.size || S.sf.dist.size || S.sf.style.size || S.sf.q.trim() || (two && S.sf.list !== 'all'));
		$('#dotSort').hidden = S.cs === 'def' && S.rs === 'def';
		$('#dotPlan').hidden = !planActive();
	}
	/** 「レース指定なし／本育成編成なし」の見出し: 入るなら長い形、入らなければ短い形（レース／本育成編成なし）、それでも入らなければ短い形を2行で */
	function fitNoRaceLabel(s) {
		const b = $('#setBtn'), t = $('#setText');
		b.classList.remove('rsel--two');
		if (!s || s.kind !== 'norace') return;
		t.textContent = K.setName(s);
		if (t.scrollWidth <= t.clientWidth + 1) return;
		t.textContent = K.setShort(s);
		if (t.scrollWidth > t.clientWidth + 1) b.classList.add('rsel--two');
	}
	function renderHeader() {
		spHeader();
		const s = curSet();
		$('#setText').textContent = K.setShort(s);
		fitNoRaceLabel(s);
		$('#setBtn').setAttribute('aria-label', (isExam() ? 'セット：' : 'レース/周回セット：') + K.setName(s));
		$('#setBtn').title = K.setName(s);
		// アイコンは利用者の選択（自動／ライト／ダーク）を示す。今の色ではない（svg は data-theme-state で出し分け）
		const st = window.UmaTheme && window.UmaTheme.get ? window.UmaTheme.get() : (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
		$('#themeBtn').setAttribute('data-theme-state', st === 'light' || st === 'dark' ? st : 'auto');
	}

	/* ---------- 本育成設計の系譜図（横向き: 親A → 祖A1・祖A2、親B → 祖B1・祖B2） ---------- */
	const pedHtml = (s, cur) => {
		const slot = (i) => { const c = s[i] && K.costume(s[i]); return '<button class="pslot' + (i % 3 === 0 ? ' pp' : '') + (c ? '' : ' empty') + (i === cur ? ' cur' : '') + '" type="button" data-slot="' + i + '" aria-label="' + K.POS[i] + '：' + K.esc(c ? K.fullName(s[i]) : '未指定') + '"' + (i === cur ? ' aria-current="true"' : '') + '><span class="pl">' + K.POS[i] + '</span>' + (c ? '<span class="pn">' + K.esc(c.chara) + '</span><span class="pt">［' + K.esc(c.title) + '］</span>' : '<span class="pn muted">未指定</span>') + '</button>'; };
		const grp = (k) => '<div class="grp">' + slot(k * 3) + '<span class="br" aria-hidden="true"></span><div class="gps">' + slot(k * 3 + 1) + slot(k * 3 + 2) + '</div></div>';
		return grp(0) + grp(1);
	};
	function renderPlan() {
		const pl = plan(), s = pl.slots;
		$('#planTree').innerHTML = pedHtml(s, -1);
		$('#planTree').querySelectorAll('[data-slot]').forEach((b) => { b.onclick = () => nav(() => slotSheet(+b.dataset.slot)); });
		// PC の左の列: 6枠を縦に並べた簡単な形。押すと系譜図の小窓
		$('#planList').innerHTML = s.map((u, i) => { const c = u && K.costume(u); return '<button class="pslot' + (i % 3 ? ' gp' : '') + (c ? '' : ' empty') + '" type="button" data-slot="' + i + '" aria-label="' + K.POS[i] + '：' + K.esc(c ? K.fullName(u) : '未指定') + '"><span class="pl">' + K.POS[i] + '</span>' + (c ? '<span class="pn">' + K.esc(c.chara) + '</span><span class="pt">［' + K.esc(c.title) + '］</span>' : '<span class="pn muted">未指定</span>') + '</button>'; }).join('');
		$('#planList').querySelectorAll('[data-slot]').forEach((b) => { b.onclick = () => nav(() => slotSheet(+b.dataset.slot, true)); });
		const full = K.planFull(pl), act = planActive();
		$('#planGo').disabled = !full || act; $('#planOff').hidden = !act; $('#planClear').disabled = !s.some(Boolean);
		const left = s.filter((x) => !x).length;
		if (act) { visParents(); let n1 = 0, n2 = 0; S.pm.forEach((m) => { if (m === 1) n1++; else n2++; }); $('#planSum').innerHTML = '◎ そのまま使える <b>' + n1 + '</b>人・○ 祖にできる <b>' + n2 + '</b>人'; }
		else $('#planSum').textContent = left ? 'あと' + left + '人' : '';
		if (isExam() && s.some(Boolean)) { const c = planCover(); $('#planSum').insertAdjacentHTML('beforeend', '<div class="plancov"><b class="mono">' + (c == null ? '—' : c) + '/' + covRows().length + '</b><small>6人</small></div>'); }
	}
	/** 本育成設計の6人の充足: 片側の3人と衣装が全部合う親（◎そのまま使える）のうち、いちばん多く埋まる組み合わせの種数。片側に合う親がいなければその側は 0 種。どちらにもいなければ null */
	function planCover() {
		const M = S.M, s = plan().slots, rows = covRows();
		const side = (k) => { const a = s[k * 3], g1 = s[k * 3 + 1], g2 = s[k * 3 + 2]; if (!a || !g1 || !g2) return []; return S.doc.parents.filter((p) => K.inExamTable(S.doc, p)).filter((p) => { const f = M.fam(p).map((m) => m.uma); return f[0] === a && f[1] && f[2] && ((f[1] === g1 && f[2] === g2) || (f[1] === g2 && f[2] === g1)); }); };
		const A = side(0), B = side(1); if (!A.length && !B.length) return null;
		let best = 0; (A.length ? A : [null]).forEach((a) => (B.length ? B : [null]).forEach((b) => { const n = rows.filter((r) => (a && M.famHas(a, r.id)) || (b && M.famHas(b, r.id))).length; if (n > best) best = n; }));
		return best;
	}
	function setSlot(i, uma) { const pl = plan(); pl.slots[i] = uma; if (!K.planFull(pl)) pl.applied = false; saveHead(); }
	$('#planGo').onclick = () => { const pl = plan(); if (!K.planFull(pl)) return; pl.applied = true; saveHead(); renderAll(); };
	$('#planOff').onclick = () => { plan().applied = false; saveHead(); renderAll(); };
	$('#planClear').onclick = () => {
		const k = curKey(), prev = JSON.parse(JSON.stringify(plan()));
		S.doc.plans[k] = K.emptyPlan(); saveHead(); renderAll();
		toast('本育成設計をリセットしました', { label: '元に戻す', run: () => { S.doc.plans[k] = prev; saveHead(); renderAll(); } });
	};
	/** 枠を押したとき: テキスト検索で衣装を指定 */
	const kata = (t) => t.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
	/** tree: PC の左の列の枠から開いたとき。上に横向きの系譜図を出し、枠を押すとその枠の衣装を探す */
	function slotSheet(i, tree) {
		const pl = plan(); const cur = pl.slots[i];
		openSheet((tree ? '<div class="ped" id="sheetPed">' + pedHtml(pl.slots, i) + '</div>' : '') + '<h2 id="sheetTitle">' + K.POS[i] + 'の衣装<span class="sub">' + K.esc(cur ? K.fullName(cur) : '未指定') + '</span></h2>' +
			'<input class="txt" id="cosQ" type="search" placeholder="二つ名かキャラ名で探す" aria-label="二つ名かキャラ名で探す" autocomplete="off" />' +
			'<div class="list" id="cosList"></div>' +
			'<div class="acts">' + (cur ? '<button class="btn" type="button" data-unset>指定を外す</button>' : '') + '<button class="btn" type="button" data-close>閉じる</button></div>', '#cosQ');
		bindCostumeSearch(cur, (uma) => { setSlot(i, uma); back(); renderAll(); });
		if (tree) $('#sheetPed').querySelectorAll('[data-slot]').forEach((b) => { b.onclick = () => { const j = +b.dataset.slot; curView = () => slotSheet(j, true); slotSheet(j, true); }; });
		const un = $('#sheetIn [data-unset]'); if (un) un.onclick = () => { setSlot(i, null); back(); renderAll(); };
		bindClose();
	}
	/** 衣装を探す欄（#cosQ と #cosList）。本育成設計の枠と「衣装を修正」が使う */
	function bindCostumeSearch(cur, pick) {
		const all = K.D.costumes.slice().sort((a, b) => (a.chara + a.title).localeCompare(b.chara + b.title, 'ja'));
		const draw = () => {
			const q = kata($('#cosQ').value.trim());
			const hit = q ? all.filter((c) => kata('［' + c.title + '］' + c.chara).includes(q)) : [];
			$('#cosList').innerHTML = q ? (hit.slice(0, 40).map((c) => '<button type="button" data-cos="' + c.id + '"' + (c.id === cur ? ' aria-current="true"' : '') + '><span>［' + K.esc(c.title) + '］' + K.esc(c.chara) + '</span>' + (c.id === cur ? '<span class="sc">指定中</span>' : '') + '</button>').join('') + (hit.length > 40 ? '<div><span class="muted small">ほか' + (hit.length - 40) + '件</span></div>' : '') || '<div><span class="muted">見つかりません</span></div>') : '';
			$('#cosList').querySelectorAll('[data-cos]').forEach((b) => { b.onclick = () => pick(b.dataset.cos); });
		};
		$('#cosQ').oninput = draw; draw();
	}

	/* ---------- 表 ---------- */
	let V = null; // 描いている表の状態
	function dims() {
		const n = isNarrow(), six = S.six && S.A && S.B;
		if (S.lv === 1) return { cw: 18, rh: 18, nw: n ? 76 : 112, mw: 24, ew: 26, hh: six ? 92 : 76, fs: 10 };
		return { cw: 30, rh: 30, nw: n ? 128 : 184, mw: 30, ew: 38, hh: six ? 150 : 136, fs: 12 };
	}
	/* マスの塗り: 親と祖の合計（親★＋祖1★＋祖2★、0〜9）の5段。1-2／3-4／5-6／7-8／9。0 は空のマス。
	 * 合計に入れるのは基準（★1以上／★2以上）を満たす★だけ。★不明は「★1以上」なら★1として足し、「★2以上」なら足さない（どちらも印を付ける）。
	 * 「祖2人も数える」を切ったときは親本人だけ（0〜3）。6人で見るときは1人ずつ（0〜3）。 */
	const lv5 = (n) => n <= 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 5;
	const starOf = (v) => v == null || v === 0 ? 0 : v < 0 ? (S.M.th === 1 ? 1 : 0) : v >= S.M.th ? v : 0;
	/** 親と祖の合計: { n: 合計, own: 親本人の★（0 は持たない・-1 は★不明）, unk: 合計に★不明が入るか（★2以上のときは入らない）, parts: [親・祖1・祖2 の生の値] } */
	function famSum(p, sid) {
		const M = S.M, f = M.fam(p), mem = M.gpOn ? f.slice(0, 3) : f.slice(0, 1);
		const parts = mem.map((m) => (m && m.skills[sid]) || 0);
		return { n: parts.reduce((a, v) => a + starOf(v), 0), own: parts[0], unk: parts.some((v) => v < 0), parts };
	}
	/** 左上の親本人の★（持たないときは空）。縮小では中央の数字を出さずこれだけ出す */
	const ownHtml = (v) => v ? '<i class="own">' + (v < 0 ? '?' : v) + '</i>' : '';
	/** [塗りの class, 拡大の中身, 縮小の中身] */
	function cellInfo(col, sid) {
		if (col.kind === 'm') { const v = col.m.skills[sid] || 0, n = starOf(v); return ['c' + lv5(n) + (v < 0 ? ' unk' : ''), n ? n + (v < 0 ? '?' : '') : (v < 0 ? '?' : ''), '']; }
		const r = famSum(col.p, sid);
		const own = S.M.gpOn ? ownHtml(r.own) : '';
		return ['c' + lv5(r.n) + (r.unk ? ' unk' : ''), own + (r.n ? r.n + (r.unk && S.M.th === 1 ? '?' : '') : ''), ownHtml(r.own)];
	}
	const rowMaxOf = (par, sid) => par.reduce((m, p) => Math.max(m, famSum(p, sid).n), 0);
	/* 遺伝子の行: 列 c の行 g の★の数。親の列は「祖2人も数える」なら祖2人も足す。6人で見るときは1人ずつ。塗りはマスと同じ5段 */
	function geneAt(c, g) { return c.kind === 'p' ? S.M.geneFam(c.p, g) : S.M.geneStar(c.m, g); }
	/** 遺伝子の行のマスの中身（マスと同じ表し方: 拡大は合計＋左上の親本人の★、縮小は左上の親本人の★だけ） */
	function geneCell(c, g, n) {
		if (c.kind !== 'p') return S.lv === 2 && n ? String(n) : '';
		const own = S.M.geneStar(S.M.fam(c.p)[0], g);
		if (S.lv === 2) return (S.M.gpOn ? ownHtml(own) : '') + (n ? n : '');
		return ownHtml(own);
	}
	function geneLv(c, n) { return lv5(n); }
	function renderStage(force) {
		const t0 = performance.now();
		const ps = visParents(), rows = visRows(ps), cols = columns(ps);
		stage.classList.toggle('ov', S.lv === 0); stage.classList.toggle('lv2', S.lv === 2);
		stage.onscroll = null;
		if (isExam() && !S.doc.parents.some((p) => K.inExamTable(S.doc, p))) { V = null; stage.innerHTML = '<div class="empty"><span>技能試験の親はまだいません。UmaExam の照合結果から登録できます。</span></div>'; return; }
		if (S.doc.parents.length && !isExam() && !curSet() && !S.doc.parents.some(K.inNoneList)) { V = null; stage.innerHTML = '<div class="empty"><span>UmaStar の親はまだいません。UmaStar の照合結果から登録できます。</span></div>'; return; }
		if (!S.doc.parents.length && isSp()) {
			V = null;
			stage.innerHTML = '<div class="empty sp-empty"><span>まだ親がいません</span><a class="btn pri" href="special.html">UmaStar で読み取る</a><a class="btn pri" href="exam.html">UmaExam で読み取る</a><button class="btn" type="button" id="emptyLoad">書き出したファイルを読み込む</button></div>';
			$('#emptyLoad').onclick = () => { $('#importFile').value = ''; $('#importFile').click(); };
			if (window.UmaDeckShare) window.UmaDeckShare.empty(stage.querySelector('.empty'));
			return;
		}
		if (!S.doc.parents.length) { V = null; stage.innerHTML = '<div class="empty"><span>まだ親がいません。UmaStar・UmaExam の照合結果から登録できます。</span><button class="btn" type="button" id="emptyData">バックアップ</button>' + (isPhone() ? '<a class="btn" href="special.html">UmaStar で読み取る</a><a class="btn" href="exam.html">UmaExam で読み取る</a>' : '') + '</div>'; $('#emptyData').onclick = openData; if (window.UmaDeckShare) window.UmaDeckShare.empty(stage.querySelector('.empty')); return; }
		const s = curSet();
		if (s && !isExam() && !spUnused(s) && !S.doc.parents.some((p) => (p.sets || []).includes(s.id))) { V = null; stage.innerHTML = '<div class="empty"><span>このセットにはまだ親がいません。</span><button class="btn" type="button" id="emptyNone">デフォルトで見る</button></div>'; $('#emptyNone').onclick = () => pickSet('none'); return; }
		if (!cols.length || !rows.length) { V = null; stage.innerHTML = '<div class="empty"><span>条件に合う親かスキルがありません。</span><button class="btn" type="button" id="emptyClear">絞り込みをリセット</button></div>'; $('#emptyClear').onclick = () => { S.pf = { style: new Set(), owner: new Set() }; S.sf = { list: 'all', cat: new Set(), dist: new Set(), style: new Set(), q: '' }; $('#sf-q').value = ''; S.onlyMiss = false; if (S.settings.only) { S.settings.only = 0; S.settings.th = 1; saveSettings(); rebuild(); } const pl = S.doc.plans[curKey()]; if (pl) { pl.applied = false; saveHead(); } renderAll(); }; return; }
		if (S.lv === 0) drawOverview(ps, rows, cols); else drawTable(ps, rows, cols, force);
		S.perf.lastRender = performance.now() - t0;
	}
	const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
	function drawOverview(ps, rows, cols) {
		const M = S.M; stage.innerHTML = ''; V = null;
		const G = S.settings.geneRows ? grows() : [];
		const W = stage.clientWidth - 2, barT = 22, barR = 26, gap = 2;
		const cw = Math.max(3, Math.floor((W - barR - gap) / cols.length)), ch = Math.max(3, Math.min(cw, rows.length > 80 ? 8 : 12));
		const GR = G.length, GH = GR ? ch * GR + 4 : 0;
		const w = cw * cols.length, h = ch * rows.length;
		const cv = document.createElement('canvas'); const dpr = window.devicePixelRatio || 1; const CW = w + gap + barR, CH = barT + gap + GH + h;
		cv.className = 'ov'; cv.width = CW * dpr; cv.height = CH * dpr; cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
		cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', '全体（スキル' + rows.length + '行×' + cols.length + '列）。押した所を縮小で開く');
		const g = cv.getContext('2d'); g.scale(dpr, dpr);
		const C = { h0: cssv('--dk-h0'), h1: cssv('--dk-s1'), h2: cssv('--dk-s2'), h3: cssv('--dk-s3'), h4: cssv('--dk-s4'), h5: cssv('--dk-s5'), unk: cssv('--dk-unk'), sel: cssv('--dk-sel') };
		const heat = (n) => C['h' + n];
		const counted = rows.filter((s) => !s.head && !isOwn(s.id));
		const colN = cols.map((c) => counted.reduce((n, s) => n + ((c.kind === 'p' ? M.famHas(c.p, s.id) : M.ok(c.m.skills[s.id])) ? 1 : 0), 0));
		const maxC = Math.max(1, ...colN);
		g.fillStyle = C.h3;
		cols.forEach((c, x) => { const bh = Math.round((barT - 4) * colN[x] / maxC); g.fillRect(x * cw + 1, barT - bh, Math.max(1, cw - 2), bh); });
		const par = (S.six && S.A && S.B) ? selected() : ps;
		const su = supIds();
		rows.forEach((s, y) => { if (s.head) { g.fillStyle = C.sel; g.fillRect(0, barT + gap + GH + y * ch, w + gap + barR, 1); } if (s.head || isOwn(s.id)) return; const tint = su.has(s.id) ? '--gp-sup' : rowMaxOf(par, s.id) ? '' : '--gp-none'; if (tint) { g.fillStyle = cssv(tint); g.fillRect(0, barT + gap + GH + y * ch, w + gap + barR, ch); } });
		g.fillStyle = C.h3;
		rows.forEach((s, y) => { if (s.head) return; const n = rowMaxOf(par, s.id); const bw = Math.round((barR - 4) * n / 9); g.fillRect(w + gap, barT + gap + GH + y * ch + 1, bw, Math.max(1, ch - 2)); });
		if (GR) cols.forEach((c, x) => { G.forEach((gr, k) => { g.fillStyle = heat(geneLv(c, geneAt(c, gr))); g.fillRect(x * cw, barT + gap + k * ch, cw, ch); }); });
		rows.forEach((s, y) => cols.forEach((c, x) => {
			if (s.head) return;
			const [cls] = cellInfo(c, s.id); const X = x * cw, Y = barT + gap + GH + y * ch; const k = cls.split(' ')[0];
			g.fillStyle = heat(k.slice(1)); g.fillRect(X, Y, cw, ch);
			if (cls.includes('unk')) { g.fillStyle = C.unk; g.fillRect(X + cw / 4, Y + ch / 4, cw / 2, ch / 2); }
		}));
		if (!(S.six && S.A && S.B)) ['A', 'B'].forEach((k) => { const x = cols.findIndex((c) => c.p.id === S[k]); if (x < 0) return; g.strokeStyle = C.sel; g.lineWidth = 1.5; g.strokeRect(x * cw + .75, barT + gap + .75, cw - 1.5, GH + h - 1.5); });
		cv.addEventListener('click', (e) => { const rc = cv.getBoundingClientRect(); const x = Math.floor((e.clientX - rc.left) / cw), y = Math.floor((e.clientY - rc.top - barT - gap - GH) / ch); if (x < 0 || x >= cols.length) return; setLevel(1, { row: Math.max(0, Math.min(rows.length - 1, y)), col: x }); });
		stage.appendChild(cv);
	}
	/** 名前の列: 表の右に空きがあれば、いちばん長いスキル名が切れない幅まで広げる。空きが無いときは dims() の幅 */
	function fitName(d, rows, cols, rest) {
		const cx = fitName.cx || (fitName.cx = document.createElement('canvas').getContext('2d'));
		cx.font = '500 ' + d.fs + 'px ' + getComputedStyle(document.body).fontFamily;
		const want = Math.ceil(rows.reduce((m, s) => Math.max(m, cx.measureText(s.name).width), 0)) + 14, room = stage.clientWidth - cols.length * d.cw - rest;
		d.nw = Math.max(d.nw, Math.min(want, room));
		return d;
	}
	function drawTable(ps, rows, cols, force) {
		const rest = (d) => (!isExam() || S.settings.colMax ? d.mw : 0) + (isExam() && S.settings.colEff ? d.ew : 0) + (supOn() ? d.mw : 0);
		const d0 = dims(), M = S.M, d = fitName(d0, rows, cols, rest(d0)), six = S.six && S.A && S.B, G = S.settings.geneRows ? grows() : [], GR = G.length, s0 = listSet();
		const par = six ? selected() : ps;
		const rowMax = rows.map((s) => rowMaxOf(par, s.id));
		const counted = rows.filter((s) => !s.head && !isOwn(s.id));
		const colN = cols.map((c) => counted.reduce((n, s) => n + ((c.kind === 'p' ? M.famHas(c.p, s.id) : M.ok(c.m.skills[s.id])) ? 1 : 0), 0));
		const R = GR + rows.length, showM = !isExam() || S.settings.colMax, showE = isExam() && S.settings.colEff, mw = showM ? d.mw : 0, ew = showE ? d.ew : 0, su = supOn() ? supIds() : null, sw = su ? d.mw : 0, L = d.nw + mw + ew + sw, totalW = L + cols.length * d.cw, totalH = d.hh + R * d.rh;
		const tintOf = (s, n) => isOwn(s.id) ? 'own' : su && su.has(s.id) ? 'zs' : n ? '' : 'z0';
		const keep = V && !force && V.key === S.lv + ':' + six + ':' + cols.length + ':' + rows.length;
		// 入れ物（.vs）の方眼の目の起点は本体の左上（名前の列の幅 L・見出しの高さ）。css で領域いっぱいに広がる
		stage.innerHTML = '<div class="vs" style="width:' + totalW + 'px;height:' + totalH + 'px;background-position:' + L + 'px ' + d.hh + 'px"><div class="vhr" style="width:' + totalW + 'px;height:' + d.hh + 'px"><div class="vp vh" id="vh"></div><div class="vp vc" id="vc" style="width:' + L + 'px;height:' + d.hh + 'px"></div></div><div class="vp vb" id="vb"></div><div class="vlw" style="width:' + totalW + 'px;height:' + totalH + 'px"><div class="vp vl" id="vl" style="width:' + L + 'px"></div></div></div>';
		const vb = $('#vb'), vh = $('#vh'), vl = $('#vl'), vc = $('#vc');
		if (!keep) { stage.scrollTop = 0; stage.scrollLeft = 0; }
		V = { key: S.lv + ':' + six + ':' + cols.length + ':' + rows.length, ps, rows, cols, r: [-1, -1], c: [-1, -1] };
		// 角: 親(列)の数・スキル(行)の数と「最大」（押すと大きい順）
		vc.innerHTML = '<div class="cnt mono">' + (six ? '6人' : ps.length + '人') + '<br>' + counted.length + '種</div>' + (isExam()
			? '<div class="chd"><span class="chn"' + (S.lv === 2 ? '' : ' hidden') + '>スキル ＼ 親</span>' +
				(showM ? '<button type="button" id="sortMax" class="' + (S.rs === 'max' ? 'sorted' : '') + '" style="width:' + mw + 'px" aria-pressed="' + (S.rs === 'max') + '" title="先代を含む★の合計のうち最大。押すと大きい順">最大</button>' : '') +
				(showE ? '<button type="button" id="sortEff" class="' + (S.rs === 'eff' ? 'sorted' : '') + '" style="width:' + ew + 'px" aria-pressed="' + (S.rs === 'eff') + '" title="技能試験の効率。押すと大きい順">効率</button>' : '') +
				(su ? '<span class="chs" style="width:' + sw + 'px" title="反映中のサポカで得られるスキル">サポ</span>' : '') + '</div>'
			: '<button type="button" id="sortMax" class="' + (S.rs === 'max' ? 'sorted' : '') + '" title="先代を含む★の合計のうち最大。押すと大きい順">' + (S.lv === 2 ? 'スキル ＼ 親　' : '') + '最大' + (S.rs === 'max' ? '▼' : '') + '</button>');
		if (window.UmaDeckShare) window.UmaDeckShare.corner(vc); // 「＋親」（共有コードの場所があるときだけ）
		if (S.lv === 1 && isPhone()) { const k = d.hh - 19; vc.style.clipPath = 'polygon(0 0,' + (L - k) + 'px 0,' + L + 'px ' + k + 'px,' + L + 'px 100%,0 100%)'; }
		if ($('#sortMax')) $('#sortMax').onclick = () => { S.rs = S.rs === 'max' ? 'def' : 'max'; renderAll(); };
		if ($('#sortEff')) $('#sortEff').onclick = () => { S.rs = S.rs === 'eff' ? 'def' : 'eff'; renderAll(); };
		const fz = (w) => 'width:' + w + 'px;min-width:' + w + 'px;max-width:' + w + 'px';
		const OV = 4;
		// 斜めの見出しの字の大きさと置き場所。字の形で墨の高さと基準線が変わるので、実際の行で測る。
		// fs は墨が斜めの線と線の間（両側 1px の空き）に収まる大きさ、shift は行の高さ 0 の箱の中心から墨の中心が下へずれる量
		const DIAG_INK = '秋鳥国嫁';
		const diagFit = (most) => {
			const probe = document.createElement('span');
			probe.className = 'diag-t';
			probe.style.cssText = 'visibility:hidden;transform:none;font-weight:700';
			probe.innerHTML = DIAG_INK + '<i style="display:inline-block;width:0;height:0"></i>';
			vh.appendChild(probe);
			const g = document.createElement('canvas').getContext('2d');
			const room = (d.cw - 1) / Math.SQRT2 - 2;
			let fs = most, m, base;
			for (;; fs -= 0.5) {
				probe.style.fontSize = fs + 'px';
				g.font = '700 ' + fs + 'px ' + getComputedStyle(probe).fontFamily;
				m = g.measureText(DIAG_INK);
				base = probe.lastChild.getBoundingClientRect().top - probe.getBoundingClientRect().top;
				if (fs <= 8 || !(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > room)) break;
			}
			probe.remove();
			const v = base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
			return { fs, shift: Number.isFinite(v) ? Math.round(v * 100) / 100 : 0 };
		};
		const glabel = (g) => (S.lv === 1 ? '遺·' : '遺伝子：') + g.label;
		function render(r0, r1, c0, c1) {
			V.r = [r0, r1]; V.c = [c0, c1];
			// 上の見出し（本育成設計で絞り込んでいるときは ◎＝そのまま使える・○＝祖にできる）
			const colg = ('<col style="width:' + d.cw + 'px">').repeat(c1 - c0);
			let hh = '<table style="width:' + ((c1 - c0) * d.cw) + 'px"><colgroup>' + colg + '</colgroup><thead><tr style="height:' + d.hh + 'px">';
			for (let x = c0; x < c1; x++) { const c = cols[x]; const uma = c.kind === 'p' ? c.p.uma : c.m.uma; const fr = (c.kind === 'p' ? c.p.owner : c.m.owner) === 'friend';
				const sel = c.kind === 'p' ? (c.p.id === S.A ? ' sA' : c.p.id === S.B ? ' sB' : '') : (c.k === 0 ? (c.role === 'A' ? ' sA' : ' sB') : '');
				const nm = S.lv === 1 ? K.shortName(uma) : K.charaName(uma);
				const pm = c.kind === 'p' ? S.pm.get(c.p.id) : 0;
				const ck = c.kind === 'p' && K.checkReasons(c.p).length ? '<span class="ck" title="読み取り要確認" aria-label="読み取り要確認">！</span>' : '';
				const pre = (pm === 1 ? '◎' : pm === 2 ? '○' : '') + (c.kind === 'm' ? c.role + ' ' : (S.lv === 2 ? (c.p.id === S.A ? 'A ' : c.p.id === S.B ? 'B ' : '') : ''));
				const star = spStar(c) ? '＊' : '';
				const hfs = isSp() && S.lv === 1 ? (Array.from(pre + nm).length >= 6 ? 10 : 12) : d.fs;
				if (S.lv === 1 && isPhone()) {
					const t = pre + nm, len = Array.from(t).length, room = d.hh - 19, fs = Math.min(11, Math.floor(((room - 4) / Math.SQRT1_2 - 6) / len * 2) / 2);
					// 字の線の位置は字の形で違うので測って、斜めの線と線の真ん中に墨の中心を置く
					const fit = diagFit(fs);
					const at = 'right:' + (d.cw / 2 - 0.5) + 'px;transform:rotate(45deg) translateY(' + (-fit.shift) + 'px)';
					hh += '<th class="diag ' + (fr ? 'fr' : '') + sel + (c.kind === 'm' ? ' role' : '') + (pm ? ' m' + pm : '') + '" data-c="' + x + '" style="' + fz(d.cw) + '" title="' + K.esc(K.fullName(uma)) + '"><div class="diag-w" style="height:' + room + 'px"><i class="diag-b"></i><span class="diag-t" style="font-size:' + fit.fs + 'px;' + at + '">' + K.esc(t) + '</span>' + ck + '</div><span class="cn">' + colN[x] + '</span></th>'; continue; }
				hh += '<th class="' + (fr ? 'fr' : '') + sel + (c.kind === 'm' ? ' role' : '') + (pm ? ' m' + pm : '') + '" data-c="' + x + '" style="' + fz(d.cw) + ';font-size:' + hfs + 'px" title="' + K.esc(K.fullName(uma)) + '">' + ck + '<div class="vt">' + K.esc(pre + nm + star) + '</div><span class="cn">' + colN[x] + '</span></th>'; }
			vh.innerHTML = hh + '</tr></thead></table>';
			// 角の斜めの切り口は、最初の列の斜めの線に合わせる（少しでもずれると、その列の字が角に隠れる）
			const dw = S.lv === 1 && isPhone() && vh.isConnected && vh.querySelector('.diag-w');
			if (dw) { const k = dw.getBoundingClientRect().bottom - vc.getBoundingClientRect().top; vc.style.clipPath = 'polygon(0 0,' + (L - k) + 'px 0,' + L + 'px ' + k + 'px,' + L + 'px 100%,0 100%)'; }
			// 左の名前と最大（前回までの一覧にだけあるスキルは .old）
			let lh = '<table style="width:' + L + 'px"><colgroup><col style="width:' + d.nw + 'px">' + (showM ? '<col style="width:' + mw + 'px">' : '') + (showE ? '<col style="width:' + ew + 'px">' : '') + (su ? '<col style="width:' + sw + 'px">' : '') + '</colgroup><tbody>';
			for (let y = r0; y < r1; y++) {
				if (y < GR && G[y].off) { lh += '<tr style="height:' + d.rh + 'px"><th class="gl off' + (y === GR - 1 ? ' gsep' : '') + '" data-gr="' + y + '" aria-disabled="true" style="' + fz(d.nw) + ';font-size:' + d.fs + 'px">' + K.esc(glabel(G[y])) + '</th><th class="mx off' + (y === GR - 1 ? ' gsep' : '') + '" style="' + fz(d.mw) + '"></th></tr>'; continue; }
				if (y < GR) { const g = G[y]; let mx = 0, lvm = 0; cols.forEach((c) => { const n = geneAt(c, g); if (n > mx) { mx = n; lvm = geneLv(c, n); } }); lh += '<tr style="height:' + d.rh + 'px"><th class="gl' + (y === GR - 1 ? ' gsep' : '') + '" data-gr="' + y + '" style="' + fz(d.nw) + ';font-size:' + d.fs + 'px" title="' + K.esc(g.label) + 'の遺伝子の★の数">' + K.esc(glabel(g)) + '</th><th class="mx c' + lvm + (y === GR - 1 ? ' gsep' : '') + '" style="' + fz(d.mw) + '">' + mx + '</th></tr>'; continue; }
				const s = rows[y - GR], n = rowMax[y - GR], lv = lv5(n), z = tintOf(s, n);
				if (s.head) { lh += '<tr class="own-head" style="height:' + d.rh + 'px"><th style="' + fz(d.nw) + ';font-size:' + d.fs + 'px">' + K.esc(s.name) + '</th>' + (showM ? '<th></th>' : '') + (showE ? '<th></th>' : '') + (su ? '<th></th>' : '') + '</tr>'; continue; }
				// 「分類ごと」のときは、スキル名の欄の左端に分類の色の帯
				const kc = z + ' ' + (K.oldOnly(s0, s.id) ? 'old' : '') + (S.rs === 'cat' ? ' cb cb-' + s.cat : '');
				lh += '<tr style="height:' + d.rh + 'px"><th data-r="' + (y - GR) + '"' + (kc ? ' class="' + kc.trim() + '"' : '') + ' style="' + fz(d.nw) + ';font-size:' + d.fs + 'px" title="' + K.esc(s.name) + '">' + K.esc(s.name) + '</th>' + (showM ? '<th class="mx c' + lv + ' ' + z + '" style="' + fz(mw) + '">' + n + '</th>' : '') + (showE ? '<th class="ef ' + z + '" style="' + fz(ew) + '">' + (K.EFF[s.id] == null ? '—' : K.EFF[s.id].toFixed(S.lv === 2 ? 3 : 2)) + '</th>' : '') + (su ? '<th class="ef ' + z + '" style="' + fz(sw) + '">' + (su.has(s.id) && !isOwn(s.id) ? '●' : '') + '</th>' : '') + '</tr>';
			}
			vl.innerHTML = lh + '</tbody></table>';
			// 本体
			let bh = '<table style="width:' + ((c1 - c0) * d.cw) + 'px"><colgroup>' + colg + '</colgroup><tbody>';
			for (let y = r0; y < r1; y++) {
				bh += '<tr style="height:' + d.rh + 'px">';
				for (let x = c0; x < c1; x++) { const c = cols[x]; const sel = c.kind === 'p' ? (c.p.id === S.A ? ' sA' : c.p.id === S.B ? ' sB' : '') : '';
					if (y < GR && G[y].off) { bh += '<td class="c0 off' + (y === GR - 1 ? ' gsep' : '') + sel + '" data-g="' + y + '" data-c="' + x + '" style="' + fz(d.cw) + '"></td>'; continue; } // 無効の遺伝子の行: マスは空
					if (y < GR) { const n = geneAt(c, G[y]); bh += '<td class="c' + geneLv(c, n) + (y === GR - 1 ? ' gsep' : '') + sel + '" data-g="' + y + '" data-c="' + x + '" style="' + fz(d.cw) + '">' + geneCell(c, G[y], n) + '</td>'; continue; }
					const s = rows[y - GR];
					if (s.head) { bh += '<td class="own-head" style="' + fz(d.cw) + '"></td>'; continue; }
					const [cls, txt, txt1] = cellInfo(c, s.id);
					const un = isSp() && RR() && cls.indexOf('c0') === 0 && cls.indexOf('unk') < 0 && RR().unreadCell(K, M, c, s.id) ? ' un' : '';
					bh += '<td class="' + cls + ' ' + tintOf(s, rowMax[y - GR]) + un + sel + '" data-r="' + (y - GR) + '" data-c="' + x + '" style="' + fz(d.cw) + '">' + (S.lv === 2 ? txt : txt1) + '</td>'; }
				bh += '</tr>';
			}
			vb.innerHTML = bh + '</tbody></table>';
			vb.style.transform = 'translate(' + (L + c0 * d.cw) + 'px,' + (d.hh + r0 * d.rh) + 'px)';
			// 見出しと名前の列は css の sticky が固定する。ここで決めるのは、描いた範囲の始まりの位置だけ
			vh.style.transform = 'translateX(' + (L + c0 * d.cw) + 'px)';
			vl.style.transform = 'translateY(' + (d.hh + r0 * d.rh) + 'px)';
		}
		function update() {
			const st = stage.scrollTop, sl = stage.scrollLeft, vhh = stage.clientHeight, vww = stage.clientWidth;
			const r0 = Math.max(0, Math.floor((st - d.hh) / d.rh)), r1 = Math.min(R, Math.ceil((st + vhh - d.hh) / d.rh) + 1);
			const c0 = Math.max(0, Math.floor((sl - L) / d.cw)), c1 = Math.min(cols.length, Math.ceil((sl + vww - L) / d.cw) + 1);
			if (r0 < V.r[0] || r1 > V.r[1] || c0 < V.c[0] || c1 > V.c[1]) render(Math.max(0, r0 - OV), Math.min(R, r1 + OV), Math.max(0, c0 - OV), Math.min(cols.length, c1 + OV));
		}
		update();
		let raf = 0; stage.onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
		// 押したとき（部品ごとに1つ）
		// 斜めの見出しは、ブラウザが指の位置を隣の列や左上の角へ寄せるので、指を置いた座標から列を決める
		stage.diagPick = (px, py) => {
			const w = S.lv === 1 && isPhone() && vh.isConnected && vh.querySelector('.diag-w');
			if (!w) return null;
			const b = w.getBoundingClientRect(), up = b.bottom - py;
			if (up < 0 || py < b.top || px + up < vc.getBoundingClientRect().right) return null;
			const x = +w.parentElement.dataset.c + Math.floor((px + up - b.left) / d.cw);
			return x < cols.length ? cols[x] : null;
		};
		if (!stage.diagOn) {
			stage.diagOn = true;
			let touch = null;
			stage.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; touch = [t.clientX, t.clientY]; }, { capture: true, passive: true });
			stage.addEventListener('click', (e) => {
				const p = touch || [e.clientX, e.clientY];
				touch = null;
				const c = stage.diagPick && stage.diagPick(p[0], p[1]);
				if (!c) return;
				e.stopPropagation();
				if (c.kind === 'm' && c.k) nav(() => memberOrLinked(c.p, c.k)); else nav(() => parentSheet(c.p));
			}, true);
		}
		vh.onclick = (e) => { const th = e.target.closest('th[data-c]'); if (!th) return; const c = cols[+th.dataset.c]; if (isSp() && !six && c.kind === 'p') { spPick(c.p.id); return; } if (c.kind === 'm' && c.k) nav(() => memberOrLinked(c.p, c.k)); else nav(() => parentSheet(c.p)); };
		spHold(vh, (th) => { const c = cols[+th.dataset.c]; if (six || c.kind !== 'p') return false; nav(() => parentSheet(c.p)); return true; });
		vl.onclick = (e) => { const th = e.target.closest('th[data-r]'); if (th) { nav(() => skillSheet(rows[+th.dataset.r])); return; } const gl = e.target.closest('th[data-gr]'); if (gl && !G[+gl.dataset.gr].off) toast(G[+gl.dataset.gr].label + 'の遺伝子の★の数' + (six ? '（1人ずつ）' : S.M.gpOn ? '（親＋祖2人）' : '（親だけ）')); };
		vb.onclick = (e) => { const td = e.target.closest('td'); if (!td) return; const c = cols[+td.dataset.c];
			if (td.dataset.g != null) { const g = G[+td.dataset.g]; if (g.off) return; if (c.kind === 'm') { toast(c.pos + ' ' + K.charaName(c.m.uma) + '：' + g.label + 'の遺伝子 ★' + M.geneStar(c.m, g)); return; } const f = M.fam(c.p); toast(K.charaName(c.p.uma) + '：' + g.label + 'の遺伝子 ★' + geneAt(c, g) + '（親 ★' + M.geneStar(f[0], g) + (M.gpOn ? '・祖1 ★' + M.geneStar(f[1], g) + '・祖2 ★' + M.geneStar(f[2], g) : '') + '）'); return; }
			if (td.dataset.r == null) return;
			const s = rows[+td.dataset.r]; const st = (v) => v > 0 ? '★' + v : v < 0 ? '★不明' : 'なし';
			if (c.kind === 'm') { toast(c.pos + ' ' + K.charaName(c.m.uma) + '／' + s.name + '：' + st(c.m.skills[s.id])); return; }
			const r = famSum(c.p, s.id);
			toast(K.charaName(c.p.uma) + '／' + s.name + '：' + (M.gpOn ? '合計 ' + r.n + '（親 ' + st(r.parts[0]) + '・祖1 ' + st(r.parts[1]) + '・祖2 ' + st(r.parts[2]) + '）' : st(r.parts[0]))); };
		V.focusTo = (row, col) => { const y = d.hh + (GR + row) * d.rh, x = L + col * d.cw; stage.scrollTop = Math.max(0, y - stage.clientHeight / 2); stage.scrollLeft = Math.max(0, x - stage.clientWidth / 2); update(); const td = vb.querySelector('td[data-r="' + row + '"][data-c="' + col + '"]'); if (td) td.style.outline = '2px solid var(--dk-sel)'; };
	}
	/* 見出しの切り替えと色。新旧の切り替えは、スマホ版を出せる端末でだけ、画面の右上の同じ所に置く（新しい画面では見出しの右端、前の画面では見出しの上に1行空ける） */
	function spHeader() {
		const E = window.UMA_PC_ENTRY, can = !!E && E.form() === 'sp', on = isSp();
		const root = document.documentElement, hd = $('.hd');
		let sw = $('#spSwitch');
		// 新しい画面だけの「未」のマスの凡例
		const lun = $('#lgUn');
		if (on && !lun) $('#legend .fr').insertAdjacentHTML('beforebegin', '<span id="lgUn"><i class="sw lun"></i>未読</span>'); else if (!on && lun) lun.remove();
		if (can && !sw) {
			sw = document.createElement('button');
			sw.id = 'spSwitch'; sw.type = 'button'; sw.className = 'sp-switch pc'; sw.dataset.tool = 'deck'; sw.setAttribute('role', 'switch');
			sw.innerHTML = '<span>新しい画面 β</span><i></i>';
			sw.onclick = () => { if (window.UmaPc) window.UmaPc.toggle(); };
			hd.before(sw);
		}
		if (sw) {
			sw.hidden = !can;
			sw.setAttribute('aria-checked', String(window.UmaPc ? window.UmaPc.switchOn() : on));
			sw.classList.toggle('dark', root.getAttribute('data-theme') === 'dark');
			sw.parentNode.classList.toggle('sp-row', can && !on);
		}
		let tool = $('#spTool');
		if (on && !tool) {
			tool = document.createElement('button');
			tool.id = 'spTool'; tool.type = 'button'; tool.className = 'sp-tool'; tool.setAttribute('aria-haspopup', 'dialog');
			tool.innerHTML = 'Deck<span aria-hidden="true">▾</span>';
			tool.onclick = openTool;
			hd.prepend(tool);
		}
		if (tool) tool.hidden = !on;
		// 色は css/pc/tokens.css の Deck の値を使う（.pc の名前で決めてあるので、ページのいちばん外に付ける）
		if (can && !$('#spTokens')) {
			const l = document.createElement('link');
			l.id = 'spTokens'; l.rel = 'stylesheet'; l.href = window.UmaPc ? window.UmaPc.url('css/pc/tokens.css') : 'css/pc/tokens.css';
			l.onload = () => renderAll();
			document.head.appendChild(l);
		}
		root.classList.toggle('pc', on);
		root.classList.toggle('dark', on && root.getAttribute('data-theme') === 'dark');
		if (on) root.setAttribute('data-tool', 'deck'); else root.removeAttribute('data-tool');
	}
	window.addEventListener('uma-ui', () => { if (!S.doc) return; closeSheet(); spLoad().then(() => renderAll()); });
	/** 見出しを短く押す: 親A・親B に入れる（もう一度押すと外れる。2人とも入っているときは親B を入れ替える） */
	function spPick(id) {
		if (S.A === id) S.A = null; else if (S.B === id) S.B = null; else if (!S.A) S.A = id; else S.B = id;
		if (!(S.A && S.B)) S.six = false;
		const top = stage.scrollTop, left = stage.scrollLeft;
		renderAll();
		stage.scrollTop = top; stage.scrollLeft = left;
		if (stage.onscroll) stage.onscroll();
	}
	/** 約0.5秒の長押し。長押しで開いたあとの「押した」は1回捨てる（指を離した瞬間に小窓が閉じないように） */
	function spHold(el, run) {
		let t = 0, x = 0, y = 0;
		const stop = () => clearTimeout(t);
		el.onpointerdown = (e) => {
			stop(); const th = isSp() && e.target.closest('th[data-c]'); if (!th) return;
			x = e.clientX; y = e.clientY;
			t = setTimeout(() => {
				if (!run(th)) return;
				const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); done(); };
				const done = () => { document.removeEventListener('click', eat, true); document.removeEventListener('pointerup', up, true); };
				const up = () => setTimeout(done, 60);
				document.addEventListener('click', eat, true); document.addEventListener('pointerup', up, true);
			}, 500);
		};
		el.onpointermove = (e) => { if (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10) stop(); };
		el.onpointerup = el.onpointercancel = stop;
		el.oncontextmenu = (e) => { if (isSp()) e.preventDefault(); };
	}
	function setLevel(lv, focus) { S.lv = lv; document.querySelectorAll('[data-lv]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.lv === lv ? 'true' : 'false')); renderStage(true); if (focus && V && V.focusTo) V.focusTo(focus.row, focus.col); }
	document.querySelectorAll('[data-lv]').forEach((b) => { b.onclick = () => setLevel(+b.dataset.lv); });

	/* 段階は「表示」の「全体／縮小／拡大」のボタンだけで変える。表の上の2本指（ピンチ）とトラックパッドの ctrl+ホイールは段階に使わず、
	 * ブラウザ標準の拡大・縮小に任せる（css の .stage の touch-action に pinch-zoom がある）。
	 * スマホ: 1本指の移動を縦か横の一方に固定する（最初に大きく動いた向き）。2本目の指が触れたら止め、ピンチはブラウザに任せる。
	 * 指を離したあとも、離す直前の速さで惰性で進み、だんだん遅くなって止まる（向きは固定したまま）。
	 * 速さは離す直前 100ms の動きの平均（最後の1回の動きだけだと、離す瞬間の指の止まりで 0 に近くなり、すぐ止まる）。
	 * 指を止めてから離したとき（最後の動きから 80ms より後）は惰性を付けない。減り方は 1ms ごとに 0.998 倍（iPhone の標準のスクロールと同じくらい）。端に着いたら止める。
	 * 間隔と速さは、指が動いた・離れた時刻（イベントの timeStamp）で測る。処理した時刻で測ると、間に描き直しが入ったとき、払っても「止めてから離した」と読み違える。
	 * timeStamp は差だけを使うので、基準が performance.now() と違ってもよい。値が無い・戻る・進まないときは、処理した時刻で測る。
	 * 動かしている間に表の見える範囲を描き直すと、指の下のマスの要素が入れ替わり、以後の touchmove・touchend が表（stage）まで上がってこない
	 * （外された要素に届く）。そのため、受け口は触り始めた要素そのものに付ける（外されたあとも、その要素自身には届く）。 */
	let pan = null, inert = 0;
	const FRICTION = 0.998, SAMPLE_MS = 100, HOLD_MS = 80, V_STOP = 0.02, V_MAX = 6;
	stage.addEventListener('touchstart', (e) => {
		cancelAnimationFrame(inert); inert = 0; if (pan) panOff();
		if (!isNarrow() || e.touches.length !== 1 || S.lv === 0) return;
		const t = e.touches[0]; pan = { x: t.clientX, y: t.clientY, sl: stage.scrollLeft, st: stage.scrollTop, axis: null, hist: [], tg: e.target, clock: 'ev', ts: 0 };
		pan.tg.addEventListener('touchmove', panMove, { passive: false }); pan.tg.addEventListener('touchend', panEnd); pan.tg.addEventListener('touchcancel', panOff);
	}, { passive: true });
	function panOff() { if (!pan) return; pan.tg.removeEventListener('touchmove', panMove, { passive: false }); pan.tg.removeEventListener('touchend', panEnd); pan.tg.removeEventListener('touchcancel', panOff); pan = null; }
	/** イベントの時刻（ev）と処理した時刻（now）。ev が使えない値なら、この指の動きは now で測る */
	function panTime(e) { const ev = e.timeStamp; if (!(ev > 0) || ev < pan.ts) pan.clock = 'now'; pan.ts = ev; return { ev, now: performance.now() }; }
	function panMove(e) { if (!pan || e.touches.length !== 1) return; const t = e.touches[0]; const dx = t.clientX - pan.x, dy = t.clientY - pan.y; if (!pan.axis) { if (Math.hypot(dx, dy) < 6) return; pan.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; } e.preventDefault(); const at = panTime(e), c = pan.clock; if (pan.axis === 'x') stage.scrollLeft = pan.sl - dx; else stage.scrollTop = pan.st - dy; pan.hist.push({ t: at, p: pan.axis === 'x' ? t.clientX : t.clientY }); while (pan.hist.length > 2 && at[c] - pan.hist[0].t[c] > SAMPLE_MS) pan.hist.shift(); }
	function panEnd(e) {
		if (!pan || !pan.axis) { panOff(); return; }
		const axis = pan.axis, h = pan.hist, at = panTime(e); let c = pan.clock; panOff();
		if (h.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const a = h[0], b = h[h.length - 1];
		if (b.t[c] - a.t[c] < 1) c = 'now';
		const span = b.t[c] - a.t[c];
		if (at[c] - b.t[c] > HOLD_MS || span < 1) return;
		let v = Math.max(-V_MAX, Math.min(V_MAX, (b.p - a.p) / span)); // px/ms（指の動き。スクロールは逆向き）
		let last = at.now, pos = axis === 'x' ? stage.scrollLeft : stage.scrollTop;
		const max = axis === 'x' ? stage.scrollWidth - stage.clientWidth : stage.scrollHeight - stage.clientHeight;
		const step = (ts) => {
			const dt = Math.min(50, Math.max(0, ts - last)); last = ts;
			if (Math.abs(v) < V_STOP) { inert = 0; return; }
			pos -= v * dt;
			const end = pos <= 0 || pos >= max; pos = Math.max(0, Math.min(max, pos));
			if (axis === 'x') stage.scrollLeft = pos; else stage.scrollTop = pos;
			if (end) { inert = 0; return; }
			v *= Math.pow(FRICTION, dt);
			inert = requestAnimationFrame(step);
		};
		inert = requestAnimationFrame(step);
	}

	/* ---------- 小窓（下から出る）。nav で開いた小窓は積み重なり、「戻る」で前の小窓へ戻る ---------- */
	let stack = [], curView = null;
	function nav(fn) { if (curView) stack.push(curView); curView = fn; fn(); }
	function back() { const fn = stack.pop(); curView = fn || null; if (fn) fn(); else closeSheet(); }
	function openSheet(html, focusSel) {
		$('#sheetIn').innerHTML = html; $('#sheet').hidden = false; $('#scrim').hidden = false; $('#sheet').scrollTop = 0; $('#sheet').classList.remove('imgsheet');
		const acts = $('#sheetIn .acts'); if (acts && stack.length) { const b = document.createElement('button'); b.className = 'btn'; b.type = 'button'; b.textContent = '戻る'; b.setAttribute('data-back', ''); b.style.flex = '0 0 auto'; acts.insertBefore(b, acts.firstChild); }
		const c = $('#sheetIn ' + (focusSel || '.acts .btn')); if (c) c.focus({ preventScroll: true });
	}
	function closeSheet() { $('#sheet').hidden = true; $('#scrim').hidden = true; stack = []; curView = null; }
	$('#scrim').onclick = closeSheet; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
	function bindClose() { $('#sheetIn').querySelectorAll('[data-close]').forEach((b) => { b.onclick = closeSheet; }); $('#sheetIn').querySelectorAll('[data-back]').forEach((b) => { b.onclick = back; }); }
	/** act = { label, run } を渡すと、知らせの右にボタンを付け、押せるように長めに出す */
	let toastT; function toast(t, act) {
		const el = $('#toast'); el.textContent = t; el.classList.toggle('has-act', !!act); el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, act ? 8000 : 2200);
		if (!act) return;
		const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = act.label;
		b.onclick = () => { el.hidden = true; act.run(); }; el.append(b);
	}

	/** 効率の段階（技能試験の表）。境目は、値の無いすき間に置く（check:catalog が確かめる）。範囲の数と種数は、一覧のスキルの値から出す */
	const TIER_MIN = [7, 5.6];
	const effOf = (id) => K.EFF[id] || 0;
	const tierOf = (id) => (effOf(id) >= TIER_MIN[0] ? 0 : effOf(id) >= TIER_MIN[1] ? 1 : 2);
	/** 技能試験の表では効率の高い順（同じ値は一覧の順のまま）。ほかの表はそのまま */
	const byEff = (list) => (isExam() ? list.slice().sort((a, b) => effOf(b.id) - effOf(a.id)) : list);
	/** 3段階の列挙は、スマホでは見出しの列の下まで使う（項目の並びの中で、次の行に置く） */
	const kvWide = () => (isExam() ? '</dd><dd class="kvwide">' : '');
	function tierHtml(m, rows) {
		const names = (list) => list.map((s) => K.esc(s.name) + '<span class="st">' + K.starText(m.skills[s.id]) + '</span>').join('、') || '<span class="muted">なし</span>';
		return '<div class="tgt eftier">' + [0, 1, 2].map((k) => {
			const all = rows.filter((s) => tierOf(s.id) === k); if (!all.length) return '';
			const hit = byEff(all.filter((s) => S.M.ok(m.skills[s.id]))), v = all.map((s) => effOf(s.id)), hi = Math.max(...v).toFixed(2), lo = Math.min(...v).toFixed(2);
			return '<div class="tgr"><span class="tgl">Tier ' + (k + 1) + '<small>' + (k ? '効率' : 'sp70緑 ') + (hi === lo ? hi : hi + '〜' + lo) + '</small><small>' + hit.length + '/' + all.length + '種</small></span><span class="tgn">' + names(hit) + '</span></div>';
		}).join('') + '</div>';
	}
	/** 対象スキル（表示中のスキルのうち、その人が基準を満たして持つもの）を★付きで「序盤」「中盤」「終盤」「その他」に分けて列挙する。空の区分は出さない */
	function targetHtml(m, rows) {
		const hit = rows.filter((s) => S.M.ok(m.skills[s.id]));
		if (!hit.length) return '<span class="muted">なし</span>';
		if (isExam()) return tierHtml(m, rows);
		return '<div class="tgt">' + K.PHASE.map((ph, k) => { const a = hit.filter((s) => s.phase === k); return a.length ? '<div class="tgr"><span class="tgl">' + ph + '</span><span class="tgn">' + a.map((s) => K.esc(s.name) + '<span class="st">' + K.starText(m.skills[s.id]) + '</span>').join('、') + '</span></div>' : ''; }).join('') + '</div>';
	}
	function parentSheet(p) {
		const M = S.M, G = grows();
		if (!M.byId.has(p.id)) { back(); return; }
		const rows = targetRows(); const n = rows.filter((s) => M.ok(p.skills[s.id])).length;
		const fam = M.fam(p);
		const gpHtml = fam.slice(1).map((m, i) => {
			const k2 = i + 1; const gpp = M.gpParents(m); const mm = rows.filter((s) => M.ok(m.skills[s.id])).length;
			const who = m.missing ? '（消えた親）' : K.fullName(m.uma);
			const det = m.missing ? '' : '<button class="btn" type="button" data-det="' + k2 + '" style="min-height:44px;padding:0 10px;font-size:12px">詳細</button>';
			const gg = gpp ? '<div class="gg">祖' + k2 + 'の親</div><ul class="gpl">' + gpp.map((y) => '<li>' + K.esc(K.fullName(y.uma)) + ' <span class="fz r" title="赤因子">' + K.esc(K.redText(y.red)) + '</span></li>').join('') + '</ul>' : '<div class="gg">祖' + k2 + 'の親：分からない（紐づけなし）</div>';
			return '<div class="gpb"><div class="gph"><span><b>祖' + k2 + '：' + K.esc(who) + '</b><br><span class="muted small">' + (m.linked ? (m.missing ? '紐づけ先なし' : '登録済み ' + M.code(M.byId.get(m.id))) : 'この親と一緒に登録') + '・対象スキル' + mm + '種</span></span>' + det + '</div>' +
				'<div class="row">' + fzHtml(m) + '</div><div class="gg">遺伝子 ' + K.esc(M.geneText(m, isExam() ? null : G)) + '</div>' + gg + '</div>';
		}).join('');
		const sets = K.orderedSets(S.doc);
		openSheet('<h2 id="sheetTitle"><span class="' + (p.owner === 'friend' ? 'fr' : '') + '">' + K.esc(nameOf(p)) + '</span><span class="sub mono">' + M.codeFull(p) + '</span></h2>' +
			'<div class="row">' + fzHtml(p) + '</div>' + checkBox(p) +
			'<dl class="kv"><dt>セット</dt><dd class="row">' + (sets.map((s) => '<button class="tag" type="button" data-set="' + K.esc(s.id) + '" aria-pressed="' + ((p.sets || []).includes(s.id) ? 'true' : 'false') + '">' + K.esc(K.setName(s)) + '</button>').join('') || '<span class="muted">なし</span>') + '</dd>' +
			(isExam() ? '' : '<dt>脚質</dt><dd class="row">' + Object.entries(K.STYLE).map(([v, tx]) => '<button class="tag" type="button" data-style="' + v + '" aria-pressed="' + ((p.tags.style || []).includes(v) ? 'true' : 'false') + '">' + tx + '</button>').join('') + '</dd>') +
			'<dt>持ち主</dt><dd><span class="seg sm" role="group"><button type="button" data-owner="self" aria-pressed="' + (p.owner === 'self') + '">自分</button><button type="button" data-owner="friend" aria-pressed="' + (p.owner === 'friend') + '">フレンド</button></span></dd>' +
			'<dt>遺伝子</dt><dd>' + K.esc(M.geneText(p, isExam() ? null : G)) + '</dd><dt>対象スキル</dt><dd>表示中の' + rows.length + '種のうち' + n + '種（本人・★' + M.th + '以上）' + kvWide() + targetHtml(p, rows) + '</dd></dl>' +
			gpHtml +
			'<div class="acts">' + (inLastReg(p.id) ? '<button class="btn" type="button" data-undo>直前の登録を取り消す</button>' : '') + '<button class="btn pri" type="button" data-pick="A">親Aにする</button><button class="btn pri" type="button" data-pick="B">親Bにする</button><button class="btn danger" type="button" data-del style="flex:0 0 auto">削除</button><button class="btn" type="button" data-close style="flex:0 0 auto">閉じる</button></div>');
		const inn = $('#sheetIn');
		const fx = inn.querySelector('[data-fix]'); if (fx) fx.onclick = () => {
			// 親の衣装は決まっていて、未定の祖がいるときは、その祖を直す
			const k = p.uma ? (p.gp || []).findIndex((g) => g.link == null && !g.uma) : -1;
			nav(() => costumeSheet(p, k < 0 ? p : p.gp[k], k < 0 ? '' : '祖' + (k + 1) + 'の'));
		};
		const un = inn.querySelector('[data-undo]'); if (un) un.onclick = undoRegistration;
		inn.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => { const k2 = b.dataset.pick, o = k2 === 'A' ? 'B' : 'A'; if (S[o] === p.id) S[o] = null; S[k2] = p.id; closeSheet(); renderAll(); }; });
		inn.querySelectorAll('[data-set]').forEach((b) => { b.onclick = () => { K.touch(S.doc, p); const id = b.dataset.set; const a = p.sets || (p.sets = []); const i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); b.setAttribute('aria-pressed', i < 0); saveParents([p]); rebuild(); renderAll(); }; });
		inn.querySelectorAll('[data-style]').forEach((b) => { b.onclick = () => { K.touch(S.doc, p); const v = b.dataset.style; const a = p.tags.style || (p.tags.style = []); const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); b.setAttribute('aria-pressed', i < 0); saveParents([p]); rebuild(); renderAll(); }; });
		inn.querySelectorAll('[data-owner]').forEach((b) => { b.onclick = () => { K.touch(S.doc, p); p.owner = b.dataset.owner; inn.querySelectorAll('[data-owner]').forEach((x) => x.setAttribute('aria-pressed', x === b)); saveParents([p]); rebuild(); renderAll(); }; });
		inn.querySelectorAll('[data-det]').forEach((b) => { b.onclick = () => nav(() => memberOrLinked(p, +b.dataset.det)); });
		inn.querySelector('[data-del]').onclick = () => nav(() => confirmDelete(p));
		bindClose();
	}
	/** 祖の「詳細」: 紐づいていればその親の小窓、そうでなければ祖だけの小窓 */
	function memberOrLinked(p, k) { const m = S.M.fam(p)[k]; if (m && m.linked && !m.missing) parentSheet(S.M.byId.get(m.id)); else memberSheet(p, k); }
	function memberSheet(p, k) {
		const M = S.M, m = M.fam(p)[k], rows = targetRows();
		if (!m) { toast('祖がいません'); back(); return; }
		openSheet('<h2 id="sheetTitle">祖' + k + '：' + K.esc(m.missing ? '（消えた親）' : K.fullName(m.uma)) + '<span class="sub">' + K.esc(nameOf(p)) + ' の祖</span></h2><div class="row">' + fzHtml(m) + '</div>' + (p.check && !m.linked ? '<div class="row"><button class="btn" type="button" data-fix>衣装を修正</button></div>' : '') +
			'<dl class="kv"><dt>遺伝子</dt><dd>' + K.esc(M.geneText(m, isExam() ? null : grows())) + '</dd><dt>スキル</dt><dd>' + Object.keys(m.skills).length + '種</dd>' +
			'<dt>対象スキル</dt><dd>表示中の' + rows.length + '種のうち' + rows.filter((s) => M.ok(m.skills[s.id])).length + '種（★' + M.th + '以上）' + kvWide() + targetHtml(m, rows) + '</dd></dl>' +
			'<div class="acts">' + (stack.length ? '' : '<button class="btn pri" type="button" data-open>親の詳細</button>') + '<button class="btn" type="button" data-close>閉じる</button></div>');
		const o = $('#sheetIn [data-open]'); if (o) o.onclick = () => nav(() => parentSheet(p));
		const fx = $('#sheetIn [data-fix]'); if (fx) fx.onclick = () => nav(() => costumeSheet(p, p.gp[k - 1], '祖' + k + 'の'));
		bindClose();
	}
	function confirmDelete(p) {
		const M = S.M, deps = K.dependents(S.doc, p.id);
		const depList = deps.length ? '<div class="list">' + deps.map((q) => '<div><span>' + K.esc(nameOf(q)) + ' <span class="muted mono small">' + M.code(q) + '</span></span><span class="sc">祖として紐づけ</span></div>').join('') + '</div>' : '';
		const body = deps.length ? '<div class="warnbox">' + deps.length + '人の祖になっています。消しても祖の中身は残りますが、祖の親の赤因子は分からなくなります。</div>' + depList : '<p class="small muted">この親を消します。元に戻せません。</p>';
		openSheet('<h2 id="sheetTitle">削除<span class="sub">' + K.esc(nameOf(p)) + ' ' + M.codeFull(p) + '</span></h2>' + body +
			'<div class="acts"><button class="btn danger" type="button" data-go>削除</button><button class="btn" type="button" data-close>やめる</button></div>', '[data-close]');
		$('#sheetIn [data-go]').onclick = async () => { const before = JSON.parse(JSON.stringify(S.doc)), gone = K.bury(S.doc, p), r = K.removeParent(S.doc, p.id); try { await K.store.commit({ del: [p.id], put: r.changed, gone }); } catch (e) { await backToSaved(before); toast('削除できませんでした'); return; } if (S.A === p.id) S.A = null; if (S.B === p.id) S.B = null; closeSheet(); rebuild(); renderAll(); toast('削除しました' + (r.changed.length ? '（' + r.changed.length + '人の祖に写しました）' : '')); };
		bindClose();
	}
	function skillSheet(s) {
		const M = S.M, ps = visParents(), rows = targetRows();
		// 親ごとの対象スキル数（親の小窓の「対象スキル」と同じ数え方）の多い順。同じ数なら登録日の新しい順
		const list = ps.map((p) => { const f = M.fam(p); const v = f[0].skills[s.id]; const go = M.gpOnly(p, s.id); return { p, v: v == null ? 0 : v, go, t: rows.filter((x) => M.ok(p.skills[x.id])).length }; }).filter((x) => x.v !== 0 || x.go)
			.sort((a, b) => b.t - a.t || b.p.date.localeCompare(a.p.date) || b.p.no - a.p.no);
		const tags = isExam() ? (K.EFF[s.id] == null ? [] : ['効率 ' + K.EFF[s.id].toFixed(3)]) : [K.CAT[s.cat]].concat(s.dist.map((d) => K.DIST[d]), s.style.map((d) => K.STYLE[d]), s.surface.map((d) => K.SURF[d]));
		const old = K.oldOnly(listSet(), s.id);
		openSheet('<h2 id="sheetTitle">' + K.esc(s.name) + '<span class="sub">' + K.esc(tags.join('・')) + (old ? '・前回までの一覧にだけある' : '') + '／表示中の親' + ps.length + '人のうち' + list.length + '人</span></h2>' +
			'<div class="list">' + (list.map((x) => '<button type="button" data-p="' + x.p.id + '"><span><span class="' + (x.p.owner === 'friend' ? 'fr' : '') + '">' + K.esc(K.charaName(x.p.uma)) + '</span> <span class="muted mono small">' + M.code(x.p) + '</span></span><span class="sc">対象スキル' + x.t + '種・' + (x.v > 0 ? '★' + x.v : x.v < 0 ? '★不明' : '祖が持つ') + '</span></button>').join('') || '<div><span class="muted">持っている親はいません</span></div>') + '</div>' +
			'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>');
		$('#sheetIn').querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => nav(() => parentSheet(M.byId.get(b.dataset.p))); }); bindClose();
	}
	/* 親を並べる行（おすすめ・2組を探す・空いた枠）: 数 → 名前 → 小さなボタン。行のどこを押しても選べる。
	 * 登録日の番号は、同じキャラが2人以上いるときだけ出す */
	const dupCode = (list, p) => (list.filter((q) => K.charaName(q.uma) === K.charaName(p.uma)).length > 1 ? ' <span class="muted mono small">' + S.M.code(p) + '</span>' : '');
	const whoHtml = (list, p) => '<span' + (p.owner === 'friend' ? ' class="fr"' : '') + '>' + K.esc(K.charaName(p.uma)) + '</span>' + spUnreadTag(p) + dupCode(list, p);
	const titledHtml = (list, p) => { const c = K.costume(p.uma); return '<span class="ro">' + (c ? '［' + K.esc(c.title) + '］' : '') + '</span>' + whoHtml(list, p); };
	const recRow = (attr, n, all, body, go) => '<button class="rec2" type="button" ' + attr + '><span class="rn"><b>' + n + '</b>/' + all + '</span>' + body + '<span class="go">' + go + '</span></button>';
	/* 親Bのおすすめ（本育成設計で絞り込んでいるときは、絞り込まれた親の中から）。
	 * 親Bだけを選んでいるとき（親Aを外して親Bだけが残ったときも）は「親Aのおすすめ」: 親B の親と祖に対して親Aの候補を出す */
	const recFor = () => (!S.A && S.B && S.M.byId.get(S.B) ? 'A' : 'B');
	$('#recB').onclick = () => {
		const want = recFor(), base = want === 'A' ? 'B' : 'A';
		if (!S[base]) { toast('先に親Aを選んでください（列の見出しから）'); return; }
		nav(() => {
			const M = S.M, P = M.byId.get(S[base]), ps = visParents(), su = supIds(), rows = targetRows().filter((s) => !su.has(s.id));
			const r = K.recommendB(M, P, ps, rows, grows(), 8);
			openSheet('<h2 id="sheetTitle">親' + want + 'のおすすめ<span class="sub">親' + base + ' ' + K.esc(nameOf(P)) + ' と先代' + (supOn() ? '・サポカ' : '') + 'が持たない' + r.lack.length + '種を多く埋める順' + (isExam() ? '（同数なら★の合計）' : '（同数なら★の合計、次に遺伝子の★）') + (planActive() ? '・本育成設計で絞った' + ps.length + '人から' : '') + '</span></h2>' +
				'<div class="recs">' + r.list.map((x) => recRow('data-b="' + x.p.id + '"', x.n, r.lack.length, '<span class="rt">' + titledHtml(ps, x.p) + '<span class="rs">★' + x.st + (isExam() ? '' : '・遺伝子★' + x.g) + '</span></span>', want + 'にする')).join('') + '</div>' +
				// 候補がいないときの文は「閉じる」と同じ行に置く（小窓の高さを増やさない）
				'<div class="acts">' + (r.list.length ? '' : '<span class="small muted" style="align-self:center">候補がいません。</span>') + '<button class="btn" type="button" data-close>閉じる</button></div>');
			$('#sheetIn').querySelectorAll('[data-b]').forEach((b) => { b.onclick = () => { S[want] = b.dataset.b; closeSheet(); renderAll(); }; }); bindClose();
		});
	};
	/* 2組を探す（同じく絞り込まれた親の中から。並べ方は 充足 → 遺伝子の★） */
	$('#recPair').onclick = () => nav(() => {
		const M = S.M, ps = visParents(), all = targetRows(), su = supIds(), rows = all.filter((s) => !su.has(s.id)), bySup = all.length - rows.length;
		const t0 = performance.now(); const r = K.findPairs(M, ps, rows, grows(), 8); S.perf.pairs = performance.now() - t0;
		openSheet('<h2 id="sheetTitle">2組を探す<span class="sub">' + (planActive() ? '本育成設計で絞った' : '表示中の') + '親' + ps.length + '人から2組（6人）を選ぶ' + r.total.toLocaleString() + '通り。スキル' + all.length + '種を' + (supOn() ? '親とサポカで' : '') + '多く持つ順' + (isExam() ? '' : '（同数なら遺伝子の★）') + '</span></h2>' +
			'<div class="recs">' + (r.top.map((x, k) => recRow('data-k="' + k + '"', x.n + bySup, all.length, '<span class="rt two"><span>' + whoHtml(ps, x.a) + '</span><span><span class="pl">＋</span>' + whoHtml(ps, x.b) + '</span>' + (isExam() ? '' : '<span class="rs">遺伝子★' + x.g + '</span>') + '</span>', 'この2組')).join('') || '<p class="small muted">親が2人以上いません。</p>') + '</div>' +
			'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>');
		$('#sheetIn').querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { const x = r.top[+b.dataset.k]; S.A = x.a.id; S.B = x.b.id; closeSheet(); renderAll(); }; }); bindClose();
	});
	/* 2組の詳細（充足の数を押す） */
	function openPairDetail() {
		const M = S.M, sel = selected(); if (!sel.length) { toast('列の見出しを押して親A・親Bを選ぶ'); return; }
		nav(() => {
			const rows = covRows(), cov = covered(rows), add = supAdd(rows), miss = byEff(rows.filter((s) => !cov.includes(s) && !add.includes(s))), G = grows();
			const parts = []; [S.A, S.B].forEach((id, si) => { const p = id && M.byId.get(id); if (!p) return; M.fam(p).forEach((m, k) => parts.push('<div><span>' + K.POS[si * 3 + k] + '　' + K.esc(K.charaName(m.uma)) + ' <span class="muted small">' + K.esc(K.uniqName(m.uma)) + '</span></span><span class="sc">' + K.starText(m.green) + '</span></div>')); });
			const gsum = G.filter((g) => !g.off).map((g) => g.label + ' ★' + sel.reduce((a, p) => a + M.fam(p).reduce((b, m) => b + M.geneStar(m, g), 0), 0)).join('・') || '条件の指定なし';
			const reds = (list) => { const m = {}; list.forEach((r) => { if (!r) return; const k = K.RED[r[0]]; m[k] = (m[k] || 0) + Math.max(0, r[1]); }); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '★' + v).join('・') || 'なし'; };
			const lv1 = [], lv2 = []; let unknown = 0; sel.forEach((p) => { M.fam(p).forEach((m, k) => { lv1.push(m.red); if (k) { const gp = M.gpParents(m); if (gp) gp.forEach((y) => lv2.push(y.red)); else unknown += 2; } }); });
			openSheet('<h2 id="sheetTitle">' + pairName() + '<span class="sub mono">' + (supOn() ? '親' + cov.length + '＋サポカ' + add.length + '＝' : '') + (cov.length + add.length) + '/' + rows.length + '（' + (S.settings.gp ? '親＋祖' : '親だけ') + '・★' + M.th + '以上）</span></h2>' +
				'<div class="list">' + parts.join('') + '</div>' +
				'<dl class="kv">' + (isExam() ? '' : '<dt>遺伝子</dt><dd>' + K.esc(gsum) + '（6人の合計）</dd>') + '<dt>赤因子</dt><dd>親と祖：' + K.esc(reds(lv1)) + '<br>祖の親：' + K.esc(reds(lv2)) + (unknown ? '（' + unknown + '人は分からない）' : '') + '</dd><dt>未所持スキル</dt><dd>' + miss.length + '種：' + K.esc(miss.map((s) => s.name).join('、') || 'なし') + '</dd></dl>' +
				'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>');
			bindClose();
		});
	}
	$('#cov').onclick = openPairDetail; $('#cov').style.cursor = 'pointer';

	/* ---------- 下の帯（親A・親B と充足） ---------- */
	/** 数を出している人（選んでいなければ両方の名前） */
	const pairName = () => { const a = !!(S.A && S.M.byId.get(S.A)), b = !!(S.B && S.M.byId.get(S.B)); return a && !b ? '親A' : b && !a ? '親B' : '親A＋親B'; };
	/** 帯の数。反映中は「親の数＋サポカの数/分母」に分け、下に「親」「サポカ」。反映していなければ「数/分母」と、だれの数か */
	function covHtml(c, a, all) {
		if (!supOn()) return (selected().length ? c + '/' + all : '—') + '<small>' + pairName().replace('＋親', '＋') + '</small>';
		return '<span class="cv2"><span>' + c + '<small>親</small></span><i>＋</i><span class="cs">' + a + '<small>サポカ</small></span><i>/' + all + '</i></span>';
	}
	/** まだ使えないボタンは、破線にして押せるままにする（押すと先にすることを知らせる） */
	const lock = (el, off) => { if (off) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled'); };
	function renderDock() {
		const M = S.M, sel = selected(), both = !!(S.A && S.B);
		['A', 'B'].forEach((k) => { const p = S[k] && M.byId.get(S[k]); const el = $('#slot' + k + ' .nm'); el.textContent = p ? K.charaName(p.uma) + ' ' + M.code(p) : '未選択'; el.classList.toggle('none', !p); el.classList.toggle('fr', !!p && p.owner === 'friend'); const star = el.parentNode.querySelector('.sp-star'); if (star) star.remove(); if (p && spUnreadTag(p)) el.insertAdjacentHTML('afterend', '<i class="sp-star" title="' + RR().UNREAD + '">＊</i>'); });
		lock($('#recB'), !sel.length); lock($('#sixCols'), !both); lock($('#clearSel'), !sel.length);
		const sent = !isExam() && S.doc.builds.sets[curKey()];
		$('#supBtn').hidden = !isExam() && !sent; $('#supBtn').setAttribute('aria-pressed', supOn() ? 'true' : 'false');
		if (!$('#supBtn').hidden) $('#supBtn').innerHTML = '<span>サポカ</span><span>編成</span>' + B().dots(sent ? sent.own : (S.doc.builds.exam || {}).cards) + B().dots(sent ? sent.fac : supOn() ? supOn().cards : []);
		if (!$('#supBtn').hidden && (sent || S.doc.builds.exam || supOn()) && !window.DeckAlphaSupport.list().length) window.DeckAlphaSupport.load().then(() => renderDock(), () => {});
		$('#lgSup').hidden = !supOn();
		$('#onlyMiss').setAttribute('aria-pressed', S.onlyMiss ? 'true' : 'false'); $('#sixCols').setAttribute('aria-pressed', S.six && both ? 'true' : 'false');
		$('#recB').innerHTML = '<span>親' + recFor() + 'の</span><span>おすすめ</span>';
		if (!sel.length) { const rows = covRows(); $('#cov').innerHTML = covHtml(0, supAdd(rows).length, rows.length); $('#miss').textContent = '列の見出しを押して親A・親Bを選ぶ'; return; }
		const rows = covRows(), cov = covered(rows), add = supAdd(rows), miss = byEff(rows.filter((s) => !cov.includes(s) && !add.includes(s)));
		$('#cov').innerHTML = covHtml(cov.length, add.length, rows.length);
		const missText = '未所持スキル' + miss.length + '種：' + (miss.map((s) => s.name).join('、') || 'なし');
		$('#miss').textContent = missText;
		if (miss.length && (isSp() || isNarrow())) {
			$('#miss').innerHTML = '<span class="sp-misst">' + K.esc(missText) + '</span><button class="sp-copy" type="button">コピー</button>';
			$('#miss .sp-copy').onclick = () => spCopy(miss.map((s) => s.name).join('、'), miss.length);
		}
	}
	/** 未所持スキルの名前を写す（copy のイベント → クリップボードの口 → だめなら文を出す） */
	async function spCopy(text, n) {
		const done = () => toast(n + '種（' + Array.from(text).length + '字）をコピーしました');
		let ok = false;
		const put = (e) => { e.clipboardData.setData('text/plain', text); e.preventDefault(); ok = true; };
		document.addEventListener('copy', put);
		try { document.execCommand('copy'); } catch (e) { /* 次の手段へ */ }
		document.removeEventListener('copy', put);
		if (ok) { done(); return; }
		try { await navigator.clipboard.writeText(text); done(); return; } catch (e) { /* 下の小窓で手でコピーする */ }
		nav(() => { openSheet('<h2 id="sheetTitle">コピーできませんでした<span class="sub">下の文を全部選んでコピーしてください。</span></h2><textarea class="txt" id="copyArea" readonly rows="6" style="width:100%"></textarea><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>'); $('#copyArea').value = text; $('#copyArea').select(); bindClose(); });
	}
	/** 空いている A・B の枠を押したとき: 片方を選んでいればおすすめ、どちらも空なら対象スキルの多い順に親を並べて選ぶ */
	function pickSheet(k) {
		if (selected().length) { $('#recB').click(); return; }
		const ps = visParents(), rows = covRows(), list = ps.map((p) => ({ p, n: rows.filter((s) => S.M.famHas(p, s.id)).length })).sort((a, b) => b.n - a.n);
		if (!list.length) { toast('列の見出しを押して親' + k + 'を選ぶ'); return; }
		nav(() => {
			openSheet('<h2 id="sheetTitle">親' + k + '</h2><div class="recs">' + list.map((x) => recRow('data-p="' + x.p.id + '"', x.n, rows.length, '<span class="rt">' + titledHtml(ps, x.p) + '</span>', k + 'にする')).join('') + '</div><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>');
			$('#sheetIn').querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { S[k] = b.dataset.p; closeSheet(); renderAll(); }; });
			bindClose();
		});
	}
	['A', 'B'].forEach((k) => { $('#slot' + k).onclick = () => { const p = S[k] && S.M.byId.get(S[k]); if (p) nav(() => parentSheet(p)); else pickSheet(k); }; });
	$('#onlyMiss').onclick = () => { S.onlyMiss = !S.onlyMiss; renderAll(); };
	$('#sixCols').onclick = () => { if (!(S.A && S.B)) { toast('先に親A・親Bを選んでください（列の見出しから）'); return; } S.six = !S.six; renderAll(); };
	$('#clearSel').onclick = () => { if (!S.A && !S.B) { toast('列の見出しを押して親A・親Bを選ぶ'); return; } S.A = S.B = null; S.onlyMiss = false; S.six = false; renderAll(); };

	/* ---------- オススメサポ（技能試験の表だけ）: 未所持スキルを最も多く埋めるサポートカード。操作は UmaStar のオススメサポとそろえる ---------- */
	const SUP_ICON = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	const SUP_TYPES = ['', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
	const DS = () => window.DeckAlphaSupport;
	const supMode = () => DS().modeOf(S.settings);
	/** 枚数・種類・指定・ピン止めは、本育成と因子周回で別の設定 */
	const supKey = (k) => DS().keyOf(supMode(), k);
	const supList = (k) => (Array.isArray(S.settings[supKey(k)]) ? S.settings[supKey(k)].filter((v) => typeof v === 'string') : []);
	const supEx = () => supList('supEx');
	const supN = () => DS().countOf(S.settings);
	const supTy = () => DS().typesOf(S.settings);
	const supImg = (kind, key, alt) => '<img src="img/osusume-' + kind + '-' + key + '-2026-10-21.png" alt="' + K.esc(alt) + '">';
	const supIcon = (c) => '<span class="supi">' + supImg('type', SUP_ICON[c.typeOrder], c.type) + supImg('rarity', c.rarity.toLowerCase(), c.rarity) + '</span>';
	const supName = (c) => '<span class="supn"><span class="t">［' + K.esc(c.title) + '］</span><b>' + K.esc(c.chara) + '</b></span>';
	const supCard = (c) => K.esc('［' + c.title + '］' + c.chara);
	const supEff = () => S.settings.supBy === 'eff';
	const effSum = (ids) => ids.reduce((n, id) => n + effOf(id), 0).toFixed(1);
	/** スキル名（押すと、ピン止め・対象から外す）。ピン止めは太字、外したものは打ち消し線 */
	const supSk = (id) => '<button type="button" class="supk' + (supList('supPin').includes(id) ? ' pin' : '') + (supList('supOff').includes(id) ? ' off' : '') + '" data-sk="' + id + '">' + K.esc(K.skill(id).name) + '</button>';
	const supSks = (ids) => byEff(ids.map(K.skill)).map((s) => supSk(s.id)).join('、');
	const supSet = (k, v) => { S.settings[supKey(k)] = v; saveSettings(); };
	const supToggle = (k, id) => supSet(k, supList(k).includes(id) ? supList(k).filter((x) => x !== id) : supList(k).concat(id));
	let supRun = 0;
	/* 出している結果（keep のときは計算し直さずに出す。「対象から外す」は「再計算」を押すまで組に反映しない）と、押したばかりのピン */
	let supLast = null, supKeep = false, supNewPin = null;
	/** 2つの選び方（種類数・効率）の組を計算する。条件を満たす組が無ければ、その側は null */
	async function supSolve() {
		await window.DeckAlphaSupport.load();
		const { req, unread } = DS().request({ K, M: S.M, settings: S.settings, parents: selected(), table: new Set(examRows()), own: S.ownX });
		const kind = await window.DeckAlphaSupport.solve(req);
		const eff = await window.DeckAlphaSupport.solve({ ...req, eff: K.EFF });
		return { miss: req.miss, all: req.all, unread, kind, eff };
	}
	/** 計算して小窓を出す。計算の間に閉じた・別の小窓へ移った・もう一度計算し始めたときは、出さない。focusSel は描き直したあとにフォーカスを置く所 */
	async function supSheet(focusSel) {
		const run = ++supRun, view = curView, keep = supKeep && supLast, first = !focusSel && !keep;
		supKeep = false;
		if (supMode() === 'own') return supOwnSheet();
		if (first) { openSheet('<h2 id="sheetTitle">オススメサポ</h2><p class="small muted">読み込み中…</p><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>'); bindClose(); }
		let data;
		try { data = keep ? supLast : await supSolve(); } catch (e) { if (run === supRun && curView === view) { closeSheet(); toast('データを読み込めませんでした'); } return; }
		if (run !== supRun || curView !== view) return;
		// 押したばかりのピンが入らないときは、付けない
		if (supNewPin) {
			const pin = supNewPin; supNewPin = null;
			if (!data.kind && supList('supPin').includes(pin)) { supToggle('supPin', pin); toast('条件を満たすサポカの組がありません'); return supSheet(focusSel); }
		}
		supLast = data;
		supRender(data, focusSel, first);
	}
	function supRender({ miss, unread, kind, eff }, focusSel, first) {
		const r = supEff() ? eff : kind, top = $('#sheet').scrollTop, n = supN();
		const picked = r ? r.fixed.concat(r.cards) : [];
		const now = { cards: picked.map((c) => c.id), skills: [...new Set(picked.flatMap((c) => c.skills))] };
		const key = (x) => x.cards.slice().sort().join() + '/' + x.skills.slice().sort().join();
		const same = !!supOn() && key(supOn()) === key(now);
		const floor = DS().floorKey(S.settings.supMin);
		const exCards = supEx().filter(window.DeckAlphaSupport.card), offs = supList('supOff'), tyN = Object.values(supTy()).reduce((a, b) => a + b, 0);
		const got = (x) => (x ? x.got + '/' + miss.length + '種' : '—'), sum = (x) => (x ? '効率' + effSum(x.fixed.concat(x.cards).flatMap((c) => c.add)) : '');
		const tile = (by, label, x) => '<button type="button" class="supset" data-by="' + by + '" aria-pressed="' + (supEff() === (by === 'eff')) + '"><span>' + label + '</span><b>' + (by === 'eff' ? sum(x) || '—' : got(x)) + '</b><small>' + (by === 'eff' ? got(x) : sum(x)) + '</small></button>';
		const row = (c, held) => '<div class="supc"><div class="supm">' + supIcon(c) + '<button type="button" class="supo" data-card="' + c.id + '">' + supName(c) + '<span class="supg">' + (supEff() ? '＋' + effSum(c.add) + '<small>' + c.add.length + '種</small>' : '＋' + c.add.length + '種<small>' + effSum(c.add) + '</small>') + '</span></button><span class="sups">' + supSks(c.add) + '</span></div>' +
			'<button type="button" class="supx" data-' + (held ? 'unfix' : 'x') + '="' + c.id + '" aria-label="' + supCard(c) + (held ? 'の指定を外す' : 'を除外') + '" title="' + (held ? '指定を外す' : '除外') + '">×</button></div>';
		let slots = '';
		for (let i = (r ? r.fixed.length : 0) + n; i < 6; i++) slots += '<button type="button" class="supslot" data-pick><span>' + (i + 1) + '</span>サポカを選ぶ</button>';
		openSheet('<h2 id="sheetTitle" class="suph"><span>オススメサポ</span><button type="button" class="suphelp" data-help aria-label="オススメサポの説明">?</button></h2>' +
			supModes() +
			'<div class="supsets" role="group" aria-label="選び方">' + tile('kind', '種類数で選んだ組', kind) + tile('eff', '効率で選んだ組', eff) + '</div>' +
			(unread ? '<p class="small muted supunread">未読の' + unread + '種は数えません</p>' : '') +
			'<div class="suptools"><label class="supmin"><span>効率</span><select class="sel" id="supMin">' + DS().floorOptions(K).map((o) => '<option value="' + o.v + '"' + (o.v === floor ? ' selected' : '') + '>' + o.label + '</option>').join('') + '</select></label><button type="button" class="btn" data-ty>種類' + (tyN ? ' ' + tyN : '') + ' ▾</button>' +
			'<select class="sel" id="supN" aria-label="枚数">' + [1, 2, 3, 4, 5, 6].map((v) => '<option value="' + v + '"' + (v === n ? ' selected' : '') + '>' + v + '枚</option>').join('') + '</select></div>' +
			(r ? '<div class="supl">' + r.fixed.map((c) => row(c, true)).join('') + r.cards.map((c) => row(c, false)).join('') + slots + '</div>' : '<p class="supnone">条件を満たすサポカの組がありません</p>') +
			'<div class="suppins"><button type="button" class="btn supfind" data-find aria-label="スキルを探してピン止め" title="スキルを探してピン止め"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15.5 15.5L21 21"/></svg></button>' +
			supList('supPin').map((id) => '<button type="button" class="btn suppin" data-unpin="' + id + '" aria-label="' + K.esc(K.skill(id).name) + 'のピン止めを外す">📌' + K.esc(K.skill(id).name) + ' ×</button>').join('') +
			(exCards.length + offs.length ? '<button type="button" class="btn supexb" data-ex>除外中 ' + (exCards.length + offs.length) + '</button>' : '') + '</div>' +
			(r && (r.rest.length || r.never.length || offs.length) ? '<div class="supr">' + (r.rest.length ? '<div><b>残り' + r.rest.length + '種</b>' + supSks(r.rest) + '</div>' : '') + (r.never.length ? '<div><b>サポカ外' + r.never.length + '種</b>' + byEff(r.never.map(K.skill)).map((s) => K.esc(s.name)).join('、') + '</div>' : '') + (offs.length ? '<div><b>外した' + offs.length + '種</b>' + supSks(offs) + '</div>' : '') + '</div>' : '') +
			'<div class="acts supa"><button class="btn" type="button" data-recalc>再計算</button>' + (supOn() ? '<button class="btn" type="button" data-off>編成をリセット</button>' : '') + (picked.length && !same ? '<button class="btn pri" type="button" data-on>この編成にする</button>' : '') + '<button class="btn" type="button" data-close>閉じる</button></div>', focusSel || '[data-close]');
		if (!first) $('#sheet').scrollTop = top;
		const inn = $('#sheetIn'), bindAll = (sel, fn) => { inn.querySelectorAll(sel).forEach((b, i) => { b.onclick = () => fn(b, i); }); };
		const apply = (v) => { S.settings.sup = v; saveSettings(); closeSheet(); renderAll(); };
		const redo = (sel) => supSheet(sel);
		bindAll('[data-x]', (b, i) => { supToggle('supEx', b.dataset.x); redo('.supc:nth-child(' + (i + 1) + ') .supx'); });
		bindAll('[data-unfix]', (b) => { supToggle('supFix', b.dataset.unfix); redo('[data-pick]'); });
		bindAll('[data-by]', (b) => { supSet('supBy', b.dataset.by); supRender(supLast, '[data-by="' + b.dataset.by + '"]'); });
		$('#supN').onchange = (e) => { supSet('supN', +e.target.value); redo('#supN'); };
		bindAll('[data-on]', () => apply(now)); bindAll('[data-off]', () => apply(null));
		bindModes(inn);
		$('#supMin').onchange = (e) => { S.settings.supMin = e.target.value; saveSettings(); redo('#supMin'); };
		bindAll('[data-recalc]', () => redo('[data-recalc]'));
		bindAll('[data-unpin]', (b) => { supToggle('supPin', b.dataset.unpin); redo('[data-find]'); });
		const sub = (fn) => { supKeep = false; nav(fn); };
		bindAll('[data-ex]', () => sub(supExSheet)); bindAll('[data-ty]', () => sub(supTypeSheet)); bindAll('[data-find]', () => sub(supFindSheet)); bindAll('[data-pick]', () => sub(supPickSheet));
		bindAll('[data-help]', () => { supKeep = true; nav(supHelpSheet); }); bindAll('[data-card]', (b) => { supKeep = true; nav(() => supCardSheet(b.dataset.card)); }); bindAll('[data-sk]', (b) => { supKeep = true; nav(() => supSkillSheet(b.dataset.sk)); });
		bindClose();
	}
	/* ---------- 本育成｜因子周回の切り替えと、本育成の画面（中身は js/deck-alpha-train.js） ---------- */
	const supModes = () => '<span class="seg sm supmode" role="group" aria-label="育成の種類">' + [['own', '本育成'], ['fac', '因子周回']].map(([v, t]) => '<button type="button" data-mode="' + v + '" aria-pressed="' + (supMode() === v) + '">' + t + '</button>').join('') + '</span>';
	const bindModes = (inn) => inn.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { S.settings.supMode = b.dataset.mode; saveSettings(); supKeep = false; supLast = null; supSheet('[data-mode="' + b.dataset.mode + '"]'); }; });
	let train = null, ownTop = 0;
	const trainView = () => train || (train = window.DeckAlphaTrain.create({
		phone: true, K: () => K, settings: () => S.settings, save: saveSettings,
		async inputs() {
			const build = S.doc.builds.exam, uma = build && build.uma ? K.costume(build.uma) : null;
			return { M: S.M, parents: selected(), table: new Set(examRows()), own: await B().umaOwn(build), chara: uma ? uma.chara : '' };
		},
		saved: () => (S.doc.builds.exam && S.doc.builds.exam.cards) || [],
		alive: () => !!$('#r3box') && !$('#sheet').hidden,
		paint: paintOwn, toast: (t) => toast(t),
		help: () => ownSub(supHelpSheet), pick: () => ownSub(supPickSheet), skill: (id) => ownSub(() => supSkillSheet(id)), excluded: () => ownSub(supExSheet),
		use: (ids) => applyOwn(ids, '本育成の編成を入れ替えました'), clear: () => applyOwn([], '本育成のサポカを空にしました'),
	}));
	/** 本育成の6枚は、手で入れた編成を置き換えるので、知らせから戻せるようにする */
	function applyOwn(ids, msg) {
		const prev = S.doc.builds.exam;
		closeSheet(); buildsHost().setExam(B().withCards(prev, ids));
		if (prev && prev.cards.some(Boolean)) toast(msg, { label: '元に戻す', run: () => buildsHost().setExam(prev) });
	}
	/** 本育成の画面の中から開く小窓。戻ったときに同じ所が見えるように、送った位置を覚える */
	function ownSub(fn) { ownTop = $('#sheet').scrollTop; supLast = trainView().view() || { miss: [], all: [] }; nav(fn); }
	function paintOwn() {
		const box = $('#r3box');
		if (!box) return;
		const top = $('#sheet').scrollTop, f = box.contains(document.activeElement) ? document.activeElement.dataset : null;
		const again = f && f.r3 ? '[data-r3="' + f.r3 + '"][data-v="' + f.v + '"]' : f && f.s ? '[data-s="' + f.s + '"]' : '';
		box.innerHTML = trainView().html(); trainView().fit(box);
		$('#sheet').scrollTop = top;
		const el = again && box.querySelector(again); if (el) el.focus({ preventScroll: true });
	}
	async function supOwnSheet() {
		const run = supRun;
		openSheet('<h2 id="sheetTitle">オススメサポ</h2>' + supModes() + '<div id="r3box"><p class="small muted">読み込み中…</p></div><div class="acts supa"><button class="btn" type="button" data-close>閉じる</button></div>', '[data-mode="own"]');
		bindModes($('#sheetIn')); bindClose();
		const box = $('#r3box');
		box.onclick = (e) => { const b = e.target.closest('[data-r3]'); if (b && !b.disabled) trainView().act(b.dataset.r3, b.dataset.v); };
		box.onchange = (e) => { if (e.target.dataset.s === 'min') { S.settings.supMin = e.target.value; saveSettings(); trainView().compute(); } };
		// 表は、データ（サポカとスキル）を読んでから描く
		try { await DS().load(); } catch (e) { if (run === supRun) { closeSheet(); toast('データを読み込めませんでした'); } return; }
		if (run !== supRun || $('#r3box') !== box) return;
		paintOwn(); $('#sheet').scrollTop = ownTop;
		trainView().compute();
	}
	const SUP_CLOSE = '<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>';
	/** オススメサポの中から開く小窓（「戻る」で戻る） */
	function supOpen(title, body, focusSel) { openSheet('<h2 id="sheetTitle">' + title + '</h2>' + body + SUP_CLOSE, focusSel); bindClose(); return $('#sheetIn'); }
	function supHelpSheet() {
		const text = supMode() === 'own' ? trainView().helpText() : '親が持っていないスキルを多く得られるサポカの組です。スキル名を押すと、ピン止め（必ず入れる）か、対象から外すかを選べます。';
		supOpen('オススメサポ', '<p class="small">' + text + '</p>');
	}
	/** 除外したカードと、対象から外したスキル。「戻す」で、また候補に入れる */
	function supExSheet() {
		const cards = supEx().map(window.DeckAlphaSupport.card).filter(Boolean), offs = supList('supOff');
		if (!cards.length && !offs.length) { back(); return; }
		const inn = supOpen('除外中', '<div class="supl">' + cards.map((c) => '<div class="supc"><div class="supm">' + supIcon(c) + supName(c) + '</div><button class="btn" type="button" data-r="' + c.id + '" aria-label="' + supCard(c) + 'を戻す">戻す</button></div>').join('') +
			offs.map((id) => '<div class="supc"><div class="supm one">' + K.esc(K.skill(id).name) + '</div><button class="btn" type="button" data-rs="' + id + '" aria-label="' + K.esc(K.skill(id).name) + 'を戻す">戻す</button></div>').join('') + '</div><button class="btn" type="button" data-all>すべて戻す</button>');
		inn.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { supToggle('supEx', b.dataset.r); supExSheet(); }; });
		inn.querySelectorAll('[data-rs]').forEach((b) => { b.onclick = () => { supToggle('supOff', b.dataset.rs); supExSheet(); }; });
		inn.querySelector('[data-all]').onclick = () => { supSet('supEx', []); supSet('supOff', []); back(); };
	}
	/** 種類ごとの最低の枚数 */
	function supTypeSheet(focusSel) {
		const ty = supTy(), total = Object.values(ty).reduce((a, b) => a + b, 0);
		const step = (t, d, off) => '<button class="btn" type="button" data-t="' + t + '" data-d="' + d + '" aria-label="' + SUP_TYPES[t] + (d > 0 ? 'を増やす' : 'を減らす') + '"' + (off ? ' disabled' : '') + '>' + (d > 0 ? '＋' : '−') + '</button>';
		const inn = supOpen('種類<span class="sub">最低の枚数</span>', '<div class="list">' + [1, 2, 3, 4, 5, 6].map((t) => '<div><span>' + SUP_TYPES[t] + '</span><span class="supstep">' + step(t, -1, !ty[t]) + '<b>' + (ty[t] || 0) + '</b>' + step(t, 1, total >= supN() || (t === 6 && ty[t])) + '</span></div>').join('') + '</div>', focusSel);
		inn.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => {
			const t = +b.dataset.t, next = supTy(); next[t] = (next[t] || 0) + +b.dataset.d;
			if (next[t] <= 0) delete next[t];
			supSet('supTy', next); supTypeSheet('[data-t="' + t + '"][data-d="' + b.dataset.d + '"]:not(:disabled)');
		}; });
	}
	function supSkillSheet(id) {
		const pinned = supList('supPin').includes(id), off = supList('supOff').includes(id), desc = window.DeckAlphaSupport.desc(id);
		const inn = supOpen(K.esc(K.skill(id).name) + '<span class="sub">効率' + effOf(id) + '</span>', (desc ? '<p class="small supdesc">' + K.esc(desc) + '</p>' : '') +
			(off ? '<button class="btn" type="button" data-skoff>対象に戻す</button>' : '<button class="btn" type="button" data-pin>' + (pinned ? 'ピン止めを外す' : 'ピン止め（必ず入れる）') + '</button><button class="btn" type="button" data-skoff>対象から外す</button>'), '[data-pin], [data-skoff]');
		const p = inn.querySelector('[data-pin]');
		if (p) p.onclick = () => { supToggle('supPin', id); if (!pinned) { if (supMode() === 'own') trainView().pinned(id); else supNewPin = id; } supKeep = false; back(); };
		inn.querySelector('[data-skoff]').onclick = () => {
			if (!off && pinned) supToggle('supPin', id);
			supToggle('supOff', id); supKeep = true; back();
		};
	}
	/** カードから得られるスキル。今の表に無いものは薄い字 */
	function supCardSheet(cid) {
		const c = window.DeckAlphaSupport.list().find((x) => x.id === cid), want = new Set(supLast ? supLast.all : []), miss = new Set(supLast ? supLast.miss : []);
		const names = (ids) => byEff(ids.map(K.skill)).map((s) => '<span class="' + (miss.has(s.id) ? 'tg' : want.has(s.id) ? '' : 'muted') + '">' + K.esc(s.name) + '</span>').join('、') || 'なし';
		const ev = [...new Set(c.events.flatMap((e) => e.alts.flat()))];
		supOpen(supCard(c), '<div class="supr supinfo"><div><b>練習のヒント</b>' + names(c.hint) + '</div><div><b>イベント</b>' + names(ev) + '</div></div><p class="small muted">太字は未所持スキル。イベントは、選択肢で変わるものも全部出しています。</p>');
	}
	/** 検索の欄と一覧の小窓（打つたびに一覧だけを描き直す） */
	function supSearch(title, label, rows, bind, sortable) {
		const inn = supOpen(title, '<input type="search" class="supq" aria-label="' + label + '" placeholder="' + label + '"><div class="supl one"></div>', '.supq');
		const q = inn.querySelector('.supq'), box = inn.querySelector('.supl');
		const fill = () => { box.innerHTML = rows(q.value.trim()); bind(box); };
		q.oninput = fill; fill();
		if (sortable) B().pickSortBar(box, fill);
	}
	function supFindSheet() {
		const targets = byEff((supLast ? supLast.miss : []).map(K.skill));
		supSearch('スキルを探してピン止め', 'スキル名',
			(q) => targets.filter((s) => s.name.includes(q)).map((s) => '<div class="supc"><div class="supm one">' + K.esc(s.name) + '</div><button class="btn" type="button" data-p="' + s.id + '" aria-pressed="' + supList('supPin').includes(s.id) + '" aria-label="' + K.esc(s.name) + 'をピン止め">📌</button></div>').join(''),
			(box) => box.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { const id = b.dataset.p, on = supList('supPin').includes(id); supToggle('supPin', id); if (!on) supNewPin = id; back(); }; }));
	}
	/** 残りの枠のカードを選ぶ。未所持スキルを多く持つ順。指定したカードと同じキャラクターは出さない */
	function supPickSheet() {
		const held = supList('supFix').map(window.DeckAlphaSupport.card).filter(Boolean), used = new Set(held.map((c) => c.chara)), miss = new Set(supLast ? supLast.miss : []);
		if (supMode() === 'own' && supLast && supLast.chara) used.add(supLast.chara);
		const all = window.DeckAlphaSupport.list().filter((c) => !used.has(c.chara)).map((c) => ({ c, n: new Set(c.hint.concat(c.events.flatMap((e) => e.alts.flat())).filter((id) => miss.has(id))).size })).sort((a, b) => b.n - a.n || (a.c.id < b.c.id ? -1 : 1));
		supSearch('サポカを選ぶ', 'ウマ娘・二つ名',
			(q) => B().pickOrdered(all, (x) => x.c.at).filter((x) => (x.c.chara + ' ' + x.c.title).includes(q)).slice(0, 40).map((x) => '<div class="supc"><div class="supm">' + supIcon(x.c) + supName(x.c) + '<span class="supg">' + x.n + '種</span></div><button class="btn" type="button" data-f="' + x.c.id + '" aria-label="' + supCard(x.c) + 'を選ぶ">選ぶ</button></div>').join(''),
			(box) => box.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => {
				// 枠より多く残っている古い指定（枚数を増やしたあと）は、新しく選んだカードに置き換える
				supSet('supFix', supList('supFix').slice(0, supMode() === 'own' ? 5 : Math.max(0, 6 - supN() - 1)).concat(b.dataset.f)); back();
			}; }), true);
	}
	/* ---------- サポカの編成（本育成と因子周回の2段）。中身は js/deck-alpha-builds.js ---------- */
	const B = () => window.UmaDeckBuilds;
	const openSup = () => { if (DS() && S.settings.supMode !== 'fac') { S.settings.supMode = 'fac'; saveSettings(); } stack = []; curView = null; supKeep = false; supLast = null; ownTop = 0; nav(() => supSheet()); };
	const covIds = () => new Set(covered(covRows()).map((s) => s.id));
	const examRows = () => Object.keys(curSet().skills);
	/** 変えた所だけを、読み直した保存に重ねて書く */
	async function putBuilds(fn) {
		fn(S.doc.builds);
		try { const doc = K.assemble(await K.store.load()); fn(doc.builds); await K.store.putMeta('builds', doc.builds); K.bumpRev(); } catch (e) { toast('編成を保存できませんでした'); }
	}
	function buildsRedraw() { renderAll(); if (curView) curView(); }
	const buildsHost = () => ({
		view: isExam() ? null : S.doc.builds.sets[curKey()] || { uma: null, own: [], fac: [] },
		exam: () => S.doc.builds.exam,
		setExam(o) { putBuilds((b) => { b.exam = o; }); buildsRedraw(); },
		fac: () => (S.settings.sup ? S.settings.sup.cards : []),
		setFac(ids) { const x = S.ownX; S.settings.sup = B().supOf(ids, examRows().filter((id) => !(x && x.has(id))), covIds()); saveSettings(); buildsRedraw(); },
		rows: examRows,
		have: covIds,
		popup: {
			open(title, html, bind) {
				nav(() => {
					openSheet('<h2 id="sheetTitle">' + K.esc(title) + '</h2><div class="mkbody">' + html() + '</div><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>', '[data-close]');
					bind($('#sheetIn .mkbody')); bindClose();
				});
			},
			close: back,
			redraw() { if (curView) curView(); }
		},
		rec: openSup,
		toast: (s) => toast(s),
		redraw: buildsRedraw
	});
	function buildsSheet() {
		const top = $('#sheet').scrollTop;
		openSheet('<h2 id="sheetTitle">サポカ編成</h2><div class="mkbody">' + B().html(buildsHost(), S.own) + '</div><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>', '[data-close]');
		$('#sheet').scrollTop = top;
		$('#sheetIn .mkbody').onclick = (e) => { const b = e.target.closest('[data-mk]'); if (b) B().click(buildsHost(), b); };
		bindClose();
	}
	$('#supBtn').onclick = () => nav(buildsSheet);
	/** 本育成で得るスキルを出して、表の対象から外す。まだ読めていなければ外さずに描き、読めたら描き直す */
	function syncOwn() {
		const res = isExam() ? B().own(S.doc.builds.exam, () => buildsRedraw()) : null;
		S.own = res; S.ownX = res ? res.x : null;
	}

	/* ---------- 見出しの行（レース/周回セット・ツールの切り替え・ライト／ダーク） ---------- */
	const PER_MODE = ['A', 'B', 'rs', 'cs', 'pf', 'sf', 'onlyMiss', 'six', 'pane'];
	const FRESH = () => ({ A: null, B: null, rs: 'def', cs: 'def', pf: { style: new Set(), owner: new Set() }, sf: { list: 'all', cat: new Set(), dist: new Set(), style: new Set(), q: '' }, onlyMiss: false, six: false, pane: null });
	const memo = {};
	/* 表ごとに覚えるもののうち、開き直しても残すもの（引き出しの開け閉めは残さない） */
	const RS_OF = { star: ['def', 'few', 'max', 'cat', 'set'], exam: ['def', 'few', 'max', 'eff', 'set'] };
	const viewOf = (o) => ({ A: o.A, B: o.B, rs: o.rs, cs: o.cs, onlyMiss: o.onlyMiss, six: o.six, pf: { style: [...o.pf.style], owner: [...o.pf.owner] }, sf: { list: o.sf.list, cat: [...o.sf.cat], dist: [...o.sf.dist], style: [...o.sf.style], q: o.sf.q } });
	/** 保存してある形を読む。いない親・知らない値は捨てる */
	function readView(v, mode) {
		const o = FRESH();
		if (!v || typeof v !== 'object') return o;
		const has = (id) => S.doc.parents.some((p) => p.id === id);
		const pick = (a, dict) => new Set((Array.isArray(a) ? a : []).filter((x) => Object.prototype.hasOwnProperty.call(dict, x)));
		const pf = v.pf || {}, sf = v.sf || {};
		o.A = has(v.A) ? v.A : null; o.B = has(v.B) && v.B !== o.A ? v.B : null;
		if (RS_OF[mode].includes(v.rs)) o.rs = v.rs;
		if (['def', 'many', 'owner'].includes(v.cs)) o.cs = v.cs;
		o.onlyMiss = v.onlyMiss === true; o.six = v.six === true;
		o.pf = { style: pick(pf.style, K.STYLE), owner: pick(pf.owner, { self: 1, friend: 1 }) };
		o.sf = { list: ['new', 'old'].includes(sf.list) ? sf.list : 'all', cat: pick(sf.cat, K.CAT), dist: pick(sf.dist, K.DIST), style: pick(sf.style, K.STYLE), q: typeof sf.q === 'string' ? sf.q : '' };
		return o;
	}
	function restoreViews() {
		const saved = S.settings.view || {};
		Object.keys(RS_OF).forEach((m) => { memo[m] = readView(saved[m], m); });
		PER_MODE.forEach((k) => { S[k] = memo[S.mode][k]; });
		$('#sf-q').value = S.sf.q;
	}
	/** 今の表の選択・絞り込み・並びを、変わったときだけ書く */
	function saveView() {
		const all = S.settings.view || {}, now = viewOf(S);
		if (JSON.stringify(now) === JSON.stringify(all[S.mode] || viewOf(FRESH()))) return;
		S.settings.view = Object.assign({}, all, { [S.mode]: now });
		saveSettings();
	}
	/** UmaStar 用と UmaExam 用を切り替える。親の選択・絞り込み・並びは表ごとに覚える */
	function switchMode(m) {
		if (m === S.mode) return;
		const keep = {}; PER_MODE.forEach((k) => { keep[k] = S[k]; }); memo[S.mode] = keep;
		const o = memo[m] || FRESH(); PER_MODE.forEach((k) => { S[k] = o[k]; });
		if (S.A && !S.doc.parents.some((p) => p.id === S.A)) S.A = null;
		if (S.B && !S.doc.parents.some((p) => p.id === S.B)) S.B = null;
		S.mode = m; S.settings.mode = m; saveSettings(); $('#sf-q').value = S.sf.q; renderAll();
	}
	function modeRowHtml() { return '<div class="modeline"><span class="seg sm" role="group" aria-label="表"><button type="button" data-mode="star" aria-pressed="' + !isExam() + '">UmaStar</button><button type="button" data-mode="exam" aria-pressed="' + isExam() + '">UmaExam</button></span></div>'; }
	function examListHtml() { const n = S.doc.parents.filter((p) => K.inExamTable(S.doc, p)).length; return '<div class="rlist" role="radiogroup" aria-label="セット"><label class="ropt on"><input type="radio" name="setpick" value="exam" checked><span class="rtx"><span class="l1">技能試験</span></span><span class="rn">親' + n + '人</span></label></div>'; }
	function openSetPicker() {
		nav(() => {
			openSheet('<h2 id="sheetTitle">' + (isExam() ? 'セット' : 'レース/周回セット') + '</h2>' + modeRowHtml() + (isExam() ? examListHtml() : K.setListHtml(S.doc, curKey(), { counts: true })) +
				'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>', '.rlist input:checked');
			$('#sheetIn').querySelectorAll('.modeline [data-mode]').forEach((b) => { b.onclick = () => { const m = b.dataset.mode; if (m === S.mode) return; switchMode(m); closeSheet(); if (m === 'star') openSetPicker(); }; });
			$('#sheetIn').querySelectorAll('input[name="setpick"]').forEach((el) => { el.onchange = () => {
				const key = el.value; closeSheet();
				if (key === 'exam') return;
				if (key.startsWith('r:') && !S.doc.sets.some((s) => s.id === key)) { const r = K.RACES.get(key.slice(2)); S.doc.sets.push(K.newRaceSet(r)); saveHead(); }
				pickSet(key);
			}; });
			bindClose();
			if (!isExam() && isSp()) spPairs();
			else if (!isExam() && isNarrow()) {
				const list = $('#sheetIn .rlist');
				loadRaceFiles().then(() => { if (list.isConnected && !$('#sheet').hidden) spPairs(); }, () => toast('レースの一覧を読み込めませんでした'));
			}
		});
	}
	/** そのレースのセットを開いたときの、行の数と「2組を探す」の1位（今の絞り込み・並びのまま。開いてはいない） */
	function spRaceView(set) {
		const cur = S.settings.cur, pm = S.pm, has = S.doc.sets.some((s) => s.id === set.id);
		if (!has) S.doc.sets.push(set);
		S.settings.cur = set.id;
		ranking = true;
		try {
			const ps = visParents(), rows = visRowsRaw();
			return { total: rows.length, top: ps.length > 1 ? K.findPairs(S.M, ps, rows, grows(), 1).top : [], ps };
		} finally {
			ranking = false;
			S.settings.cur = cur; S.pm = pm;
			if (!has) S.doc.sets.splice(S.doc.sets.indexOf(set), 1);
		}
	}
	/** セットの一覧のレースの行の下に「いちばん多い組」と「この2組」を足す */
	function spPairs() {
		const R = RR(); if (!R) return;
		const list = $('#sheetIn .rlist');
		if (!R.ready()) { if (!R.failed()) R.load().then(() => { if (list.isConnected && !$('#sheet').hidden) spPairs(); }, () => toast('レースの一覧を読み込めませんでした')); return; }
		let ps = [];
		const out = R.raceRanking(K, S.doc, (set) => { const v = spRaceView(set); ps = v.ps; v.top.forEach((t) => { t.ps = ps; }); return v; });
		out.forEach((x) => {
			const t = x.top[0], input = list.querySelector('input[value="r:' + x.race.id + '"]');
			const next = input && input.closest('label').nextElementSibling;
			if (!t || !input || next && (next.classList.contains('sp-pair') || next.classList.contains('deck-pair'))) return;
			const key = 'r:' + x.race.id;
			const div = document.createElement('div');
			// 今の画面は字だけ（押せる所と行の高さを変えない）
			if (!isSp()) {
				const ab = (p) => '<span' + (p.owner === 'friend' ? ' class="fr"' : '') + '>' + K.esc(K.shortName(p.uma)) + '</span>';
				div.className = 'deck-pair';
				div.innerHTML = '<span><b>' + t.n + '</b>/' + x.total + ' ' + ab(t.a) + '＋' + ab(t.b) + '</span>';
				input.closest('label').after(div);
				return;
			}
			div.className = 'sp-pair';
			div.innerHTML = '<b class="sp-n">' + t.n + '<small>/' + x.total + '</small></b><span class="sp-who"><span>' + whoHtml(t.ps, t.a) + '</span><span>＋' + whoHtml(t.ps, t.b) + '</span></span><button class="btn" type="button">この2組</button>';
			div.querySelector('button').onclick = () => {
				closeSheet();
				if (!S.doc.sets.some((s) => s.id === key)) { S.doc.sets.push(K.newRaceSet(K.RACES.get(x.race.id))); saveHead(); }
				S.A = t.a.id; S.B = t.b.id; pickSet(key);
			};
			input.closest('label').after(div);
		});
	}
	$('#setBtn').onclick = openSetPicker;
	function openTool() {
		nav(() => {
			openSheet('<h2 id="sheetTitle">ツール切り替え</h2><div class="list"><a href="special.html" data-tool><span>UmaStar OCR</span></a><a href="exam.html" data-tool><span>UmaExam</span></a><div><span><b>Deck (αテスト)</b></span><span class="sc">選択中</span></div><button type="button" id="logOpen"><span>更新履歴</span></button></div>' +
				'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>', '[data-close]');
			$('#logOpen').onclick = openLog;
			if (isSp()) {
				const b = document.createElement('button');
				b.type = 'button'; b.className = 'btn sp-theme';
				const name = () => { b.textContent = '画面の色：' + (document.documentElement.getAttribute('data-theme') === 'dark' ? '暗い' : '明るい'); };
				b.onclick = () => { $('#themeBtn').click(); name(); };
				name();
				$('#sheetIn .list').append(b);
			}
			bindClose();
		});
	}
	/** 更新履歴（UmaStar・UmaExam のお知らせの小窓と同じ一覧。js/update-log.js） */
	function openLog() {
		nav(() => {
			openSheet('<h2 id="sheetTitle">更新履歴</h2><div id="updateLog"></div><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>', '[data-close]');
			window.UmaUpdateLog.fill($('#updateLog'));
			// imgsheet … 小窓の下の余白を下のボタンの帯の側で持つ（送ったとき、帯の下に字がのぞかないように）
			$('#sheet').classList.add('imgsheet');
			bindClose();
		});
	}
	$('#toolBtn').onclick = openTool;
	// ライト／ダークは、ほかのツールと同じ設定（js/theme.js の uma-tools-theme）。描き直しは下の「色が変わったとき」が受け持つ。
	// 保存データの settings.theme は読まない（形を変えないために残してある）
	$('#themeBtn').onclick = () => {
		const dark = document.documentElement.getAttribute('data-theme') === 'dark';
		S.fixedTheme = null; window.UmaTheme.set(dark ? 'light' : 'dark');
		renderHeader(); // 自動 → ライトのように色が変わらないときもアイコンを付け替える
	};

	/* ---------- 書き出しを促す（まだ書き出していない・最後の書き出しから7日以上） ---------- */
	function renderNudge() {
		const el = $('#nudge'); const n = S.doc.parents.length; const d = K.daysSince(S.settings.lastExport);
		if (!n) { el.hidden = true; return; }
		if (d == null) { el.hidden = false; el.textContent = '未書き出し'; return; }
		if (d >= 7) { el.hidden = false; el.textContent = '書き出し ' + d + '日前'; return; }
		el.hidden = true;
	}
	$('#nudge').onclick = openData;

	/* ---------- 表・テキストの書き出し。表計算ソフトでの管理と、利用者が自分で AI などに渡す用。読み込みには使えない（戻すのは JSON のバックアップ）。
	   表は1行に1人（親・祖1・祖2）で、スキルは1つを1列にして★の数を入れる。★が読めなかったものは ?、持っていないものは空。
	   範囲 view＝今の表のとおり（セット・絞り込み・並び・「祖2人も数える」を反映）／all＝保存している親とスキルの全部 ---------- */
	const X = { table: 'view', text: 'view' };
	const ROLE = ['親', '祖1', '祖2'];
	function exportData(range) {
		const M = S.M, all = range === 'all';
		const parents = all ? S.doc.parents.slice().sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no) : visParents();
		const gp = all || S.settings.gp;
		const sheetOf = (p, k) => { if (!k) return p.sheet; const g = (p.gp || [])[k - 1]; if (!g) return null; const q = g.link != null ? M.byId.get(g.link) : g; return q && q.sheet; };
		const members = (p) => M.fam(p).slice(0, gp ? 3 : 1).map((m, k) => ({ m, k, sheet: sheetOf(p, k) || {} }));
		let cols = [], extra = [];
		if (all) {
			const ids = new Set(), names = new Set();
			S.doc.parents.forEach((p) => members(p).forEach((x) => { Object.keys(x.m.skills || {}).forEach((id) => ids.add(id)); Object.keys(x.sheet).forEach((n) => names.add(n)); }));
			const lists = [K.defaultList(S.doc), S.doc.exam];
			lists.forEach((l) => { if (l) Object.keys(l.skills).forEach((id) => ids.add(id)); });
			cols = [...ids].map(K.skill).sort((a, b) => a.order - b.order); extra = [...names];
		} else cols = visRows(parents).filter((s) => !s.head);
		return { all, parents, gp, members, cols, extra };
	}
	const starCell = (v) => v == null ? '' : v < 0 ? '?' : v;
	const setNames = (p) => (p.sets || []).map((id) => K.findSet(S.doc, id)).filter(Boolean).map(K.setName);
	const styleNames = (p) => ((p.tags && p.tags.style) || []).map((v) => K.STYLE[v]).filter(Boolean);
	const uniqOf = (m) => (m.uma && K.uniqName(m.uma)) || '';
	const umaParts = (m) => { const c = m.uma && K.costume(m.uma); return c ? [c.chara, c.title] : ['', '']; };
	function exportTable(d) {
		const gene = !isExam();
		const head = ['親No', '役', '持ち主', '登録日', 'ウマ娘', '衣装', '脚質', 'レース/周回セット', '青因子', '青★', '赤因子', '赤★', '固有スキル', '緑★'].concat(gene ? ['遺伝子'] : [], d.cols.map((s) => s.name), d.extra);
		const rows = [head];
		d.parents.forEach((p) => d.members(p).forEach(({ m, k, sheet }) => {
			const u = umaParts(m), b = m.blue, r = m.red;
			const row = [+String(p.id).replace(/^p/, ''), ROLE[k], p.owner === 'friend' ? 'フレンド' : '自分', p.date, u[0], u[1], k ? '' : styleNames(p).join('・'), k ? '' : setNames(p).join('／'),
				b ? K.BLUE[b[0]] || '' : '', b ? starCell(b[1]) : '', r ? K.RED[r[0]] || '' : '', r ? starCell(r[1]) : '', uniqOf(m), starCell(m.green)];
			if (gene) { const t = S.M.geneText(m, null); row.push(t === 'なし' ? '' : t); }
			d.cols.forEach((s) => row.push(starCell((m.skills || {})[s.id])));
			d.extra.forEach((n) => row.push(starCell(sheet[n])));
			rows.push(row);
		}));
		return rows;
	}
	/** 表計算ソフトが式と読まないように、= + - @ で始まる文字には ' を付ける */
	const cellText = (v) => { const t = String(v).replace(/[\t\r\n]+/g, ' '); return typeof v === 'string' && /^[=+\-@]/.test(t) ? "'" + t : t; };
	const toTsv = (rows) => rows.map((r) => r.map(cellText).join('\t')).join('\n');
	/** CSV は Excel が文字化けしないように BOM 付きの UTF-8・改行は CRLF */
	const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map((v) => { const t = cellText(v); return /[",]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(',')).join('\r\n') + '\r\n';
	function exportText(d) {
		const star = (v) => v == null ? '' : '★' + (v < 0 ? '?' : v);
		const factor = (names, f) => f ? (names[f[0]] || '不明') + star(f[1]) : '不明';
		const set = d.all ? null : curSet();
		const L = ['# ウマ娘の因子の登録データ（Deck から書き出し）', '', '- 書き出した日: ' + today('-'), '- 親: ' + d.parents.length + '人'];
		if (!d.all) {
			L.push('- 表: ' + (isExam() ? 'UmaExam（技能試験）' : 'UmaStar') + (isExam() ? '' : '／レース・周回セット: ' + K.setName(set) + (set && set.kind === 'race' && K.raceShortText(set.race) ? '（' + K.raceShortText(set.race) + '）' : '')));
			if (d.parents.length < S.doc.parents.length) L.push('- 画面の絞り込みで、保存している' + S.doc.parents.length + '人のうち' + d.parents.length + '人を出しています');
		}
		L.push('', '## 読み方', '- ★は因子の星の数。★? は星の数が読めなかったもの。', '- 青因子＝能力、赤因子＝適性、緑因子＝固有スキル、白因子＝スキル。', '- 「白:」の行などで並ぶ名前は ／ で区切っている（名前の中の「、」は区切りではない）。');
		if (d.gp) L.push('- 祖1・祖2 は、その親を育てたときに継承元にした2人。');
		if (!d.all && d.cols.length) L.push('- 親と祖の「白:」は、下の対象のスキルだけを書いている。');
		const fams = d.parents.map((p) => d.members(p));
		if (d.cols.length) {
			L.push('', '## 対象のスキル（' + d.cols.length + '種）', '（）内は、そのスキルの因子を持つ親の人数' + (d.gp ? '（祖が持つ場合を含む）' : '') + '。');
			const held = [], none = [];
			d.cols.forEach((s) => { const n = fams.filter((f) => f.some((x) => x.m.skills && s.id in x.m.skills)).length; const eff = !d.all && isExam() && K.EFF[s.id] != null ? '・効率' + K.EFF[s.id] : ''; if (n) held.push('- ' + s.name + '（' + n + '人' + eff + '）'); else none.push(s.name + (eff ? '（' + eff.slice(1) + '）' : '')); });
			L.push(...held);
			if (none.length) L.push('', '### 持っている親がいないスキル（' + none.length + '種）', none.join('／'));
		}
		L.push('', '## 親の一覧');
		const shown = new Set(d.cols.map((s) => s.id));
		d.parents.forEach((p, i) => {
			L.push('', '### 親No.' + String(p.id).replace(/^p/, '') + ' ' + (p.owner === 'friend' ? '（フレンド）' : '（自分）') + ' ' + K.fullName(p.uma) + ' ' + p.date + '登録');
			if (styleNames(p).length) L.push('- 脚質: ' + styleNames(p).join('・'));
			if (setNames(p).length) L.push('- レース/周回セット: ' + setNames(p).join('／'));
			fams[i].forEach(({ m, k, sheet }) => {
				L.push('- ' + ROLE[k] + (k ? ' ' + (m.missing ? '（消えた親）' : K.fullName(m.uma)) : '') + ': 青 ' + factor(K.BLUE, m.blue) + '／赤 ' + factor(K.RED, m.red) + '／緑 ' + (m.green == null ? '不明' : (uniqOf(m) || '固有') + star(m.green)));
				{
					const white = Object.keys(m.skills || {}).filter((id) => shown.has(id)).map(K.skill).sort((a, b) => a.order - b.order).map((s) => s.name + star(m.skills[s.id]));
					d.extra.forEach((n) => { if (n in sheet) white.push(n + star(sheet[n])); });
					L.push('  - 白: ' + (white.join('／') || 'なし'));
				}
				if (!isExam()) { const t = S.M.geneText(m, null); if (t !== 'なし') L.push('  - 遺伝子: ' + t); }
			});
		});
		return L.join('\n') + '\n';
	}
	const today = (sep) => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(sep || ''); };
	/** 共有の小窓が使えれば共有（iPhone の「ファイル」に保存など）、なければダウンロード。共有をやめたときは false */
	async function saveFile(name, text, type) {
		const blob = new Blob([text], { type });
		try { if (navigator.canShare && navigator.share) { const f = new File([blob], name, { type }); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return true; } } } catch (e) { if (e && e.name === 'AbortError') return false; }
		const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
		return true;
	}
	async function copyText(text, what) {
		try { await navigator.clipboard.writeText(text); toast(what + 'をコピーしました'); return; } catch (e) { /* 下の小窓で手でコピーする */ }
		nav(() => { openSheet('<h2 id="sheetTitle">コピーできませんでした<span class="sub">下の文を全部選んでコピーしてください。</span></h2><textarea class="txt" id="copyArea" readonly rows="10" style="width:100%"></textarea><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>'); $('#copyArea').value = text; $('#copyArea').select(); bindClose(); });
	}
	async function runExport(kind) {
		const d = exportData(X[kind === 'tsv' || kind === 'csv' ? 'table' : 'text']);
		if (!d.parents.length) { toast('出せる親がいません'); return; }
		if (kind === 'tsv') await copyText(toTsv(exportTable(d)), '表');
		else if (kind === 'text') await copyText(exportText(d), 'テキスト');
		else {
			const csv = kind === 'csv', name = 'uma-deck-list-' + today() + (csv ? '.csv' : '.txt');
			if (await saveFile(name, csv ? toCsv(exportTable(d)) : exportText(d), csv ? 'text/csv' : 'text/plain')) toast('書き出しました（' + name + '）');
		}
	}
	/* ---------- データ出力（バックアップ・表データ・テキストデータ） ---------- */
	const OUT = { backup: 'バックアップ', table: '表データ', text: 'テキストデータ' };
	const KINDS = ['backup', 'table', 'text'];
	const lastDay = () => { const t = new Date(S.settings.lastExport || NaN); return isNaN(t) ? '-/-/-' : t.getFullYear() + '/' + (t.getMonth() + 1) + '/' + t.getDate(); };
	const BTN = (attr, label, pri) => '<button class="btn' + (pri ? ' pri' : '') + '" type="button" ' + attr + '>' + label + '</button>';
	function outBody(kind) {
		if (kind === 'backup') {
			return '<div class="x2">' + BTN('id="importBtn"', '読み込む') + BTN('id="exportBtn"', '書き出す (JSON)', true) + '</div>' +
				'<p class="xd">α版でデータの形が変わることがあります。iPhone の Safari は、しばらく開かないとデータを消すことがあります。ときどき書き出して保存してください。</p>';
		}
		const off = S.doc.parents.length ? '' : ' disabled'; // 登録が0件のときは、欄は出して押せなくする
		const opt = (v, label) => { const d = exportData(v); return '<button type="button" role="radio" data-range="' + v + '" data-kind="' + kind + '" aria-checked="' + (X[kind] === v) + '"' + off + '><b>' + label + '</b><span>親' + d.parents.length + '人・スキル' + (d.cols.length + d.extra.length) + '種</span></button>'; };
		const [copy, file, ext] = kind === 'table' ? ['tsv', 'csv', 'CSV'] : ['text', 'txt', 'TXT'];
		return '<div class="xrange" role="radiogroup" aria-label="' + OUT[kind] + 'に出力する内容">' + opt('view', '画面の表示どおり') + opt('all', 'すべて') + '</div>' +
			'<div class="x2">' + BTN('data-xp="' + copy + '"' + off, 'コピー') + BTN('data-xp="' + file + '"' + off, '書き出す (' + ext + ')', true) + '</div>';
	}
	const outSection = (kind) => '<section class="xsec" data-sec="' + kind + '"><h3 class="xh">' + OUT[kind] + (kind === 'backup' ? '<small>最後の書き出し：' + lastDay() + '</small>' : '') + '</h3>' + outBody(kind) + '</section>';
	function bindOut() {
		const q = (sel) => $('#sheetIn').querySelectorAll(sel);
		q('[data-xp]').forEach((b) => { b.onclick = () => runExport(b.dataset.xp); });
		q('[data-range]').forEach((b) => { b.onclick = () => { X[b.dataset.kind] = b.dataset.range; curView(); }; });
		q('#exportBtn').forEach((b) => { b.onclick = doExport; });
		q('#importBtn').forEach((b) => { b.onclick = () => { $('#importFile').value = ''; $('#importFile').click(); }; });
		bindClose();
	}
	function openData() { if (curView !== dataView) nav(dataView); else dataView(); }
	function dataView() {
		openSheet('<div class="xout"><h2 id="sheetTitle" class="xt">データ出力</h2>' + KINDS.map(outSection).join('') + '</div><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>', '[data-close]');
		bindOut();
	}
	$('#moreBtn').onclick = openData;
	async function doExport() {
		const doc = K.buildExport(S.doc, S.settings); const text = JSON.stringify(doc); const name = K.exportFileName();
		if (!await saveFile(name, text, 'application/json')) return;
		S.settings.lastExport = new Date().toISOString(); saveSettings(); renderNudge(); toast('書き出しました（' + name + '・' + Math.round(text.length / 1024) + 'KB）'); (curView || dataView)();
	}
	/** 保存日時（buildExport の 2026-12-25T20:42:38+09:00）を 2026/12/25 20:42 の形に。書いてある時刻のまま出す */
	const savedAtText = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s || ''); return m ? m[1] + '/' + m[2] + '/' + m[3] + ' ' + m[4] + ':' + m[5] : String(s || '不明'); };
	const savedNow = async () => K.assemble(await K.store.load());
	/** 書き込みに失敗したとき、画面を保存されている中身に合わせる（読めなければ、書き換える前の控えにする） */
	async function backToSaved(before) {
		try { S.doc = await savedNow(); } catch (e) { S.doc = before; }
		rebuild(); renderAll();
	}
	/** バックアップで置き換える。知らせの「元に戻す」で、置き換える前のデータと選択に戻せる */
	async function replaceWith(doc, sup) {
		// 消した親の記録は端末のもので、バックアップには入っていないので引き継ぐ
		if (S.doc.gone) doc.gone = S.doc.gone;
		const before = { doc: await savedNow(), A: S.A, B: S.B, cur: S.settings.cur, memo: Object.assign({}, memo), view: S.settings.view, sup: S.settings.sup };
		try { await K.store.replaceAll(doc); } catch (e) { toast('保存できませんでした'); return; }
		S.undo = null; S.doc = await savedNow(); await runArchive();
		// 置き換えたデータでは同じ番号が別の親になるので、覚えていた選択は捨てる
		S.A = S.B = null; S.onlyMiss = false; S.six = false; Object.keys(memo).forEach((k) => { delete memo[k]; }); delete S.settings.view; if (sup) S.settings.sup = sup; saveSettings();
		if (!K.findSet(S.doc, S.settings.cur)) S.settings.cur = 'none';
		applySetDefaults(); rebuild(); closeSheet(); renderAll();
		const after = JSON.stringify(await savedNow());
		toast('置き換えました（親' + doc.parents.length + '人）', { label: '元に戻す', run: () => undoReplace(before, after) });
	}
	async function undoReplace(before, after) {
		try {
			// 置き換えたあとに親を足した・直したときは、それを消さないように戻さない
			if (JSON.stringify(await savedNow()) !== after) { toast('元に戻せませんでした'); return; }
			await K.store.replaceAll(before.doc); S.undo = null; S.doc = await savedNow();
		} catch (e) { toast('元に戻せませんでした'); return; }
		S.A = before.A; S.B = before.B; S.settings.cur = before.cur; Object.assign(memo, before.memo); S.settings.view = before.view; S.settings.sup = before.sup; saveSettings();
		applySetDefaults(); rebuild(); closeSheet(); renderAll(); toast('元に戻しました');
	}
	/** 同じ親かを見る中身: 本人と祖の衣装・因子。id・登録日・持ち主・送り先のセットは見ない。登録済みの親に紐づけた祖は、その親の中身で見る */
	function parentBody(p, list) {
		const sorted = (o) => Object.keys(o || {}).sort().map((k) => [k, o[k]]);
		const one = (g) => { const q = g.link ? list.find((x) => x.id === g.link) || {} : g; return [q.uma || null, q.blue || null, q.red || null, q.green == null ? null : q.green, sorted(q.skills), sorted(q.genes)]; };
		return JSON.stringify([one(p)].concat((p.gp || []).map(one)));
	}
	$('#importFile').onchange = async () => {
		const f = $('#importFile').files[0]; if (!f) return; const text = await f.text(); const r = K.parseImport(text);
		if (r.error) { nav(() => { openSheet('<h2 id="sheetTitle">読み込めません</h2><div class="errbox">' + K.esc(r.error) + '</div><p class="small muted">' + K.esc(f.name) + '</p><div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>'); bindClose(); }); return; }
		const doc = r.doc;
		nav(() => {
			openSheet('<h2 id="sheetTitle">読み込む<span class="sub">' + K.esc(f.name) + '</span></h2><dl class="kv"><dt>親</dt><dd>' + doc.parents.length + '人（今は' + S.doc.parents.length + '人）</dd><dt>保存日時</dt><dd>' + K.esc(savedAtText(doc.savedAt)) + '</dd><dt>版</dt><dd>' + r.fromSchema + (r.migrated ? '（今の形に直して読みます）' : '') + '</dd></dl>' +
				'<div class="acts"><button class="btn pri" type="button" data-rep>置き換える</button><button class="btn" type="button" data-add>今のデータに足す</button><button class="btn" type="button" data-close>やめる</button></div>', '[data-close]');
			$('#sheetIn [data-rep]').onclick = () => replaceWith(doc, r.sup);
			$('#sheetIn [data-add]').onclick = async () => {
				const before = JSON.parse(JSON.stringify(S.doc));
				// すでにいる同じ親は足さず、バックアップの側だけが入っているセットに、いる方の親を入れる（その親を祖に紐づけた親は、いる方の親に付け替える）。新しい id は、どちらのデータでも使っていない番号から
				const have = new Set(S.doc.parents.map((p) => p.id)), marks = new Set(S.doc.parents.filter((p) => p.mark).map((p) => p.mark.id)), mine = new Map(S.doc.parents.map((p) => [parentBody(p, S.doc.parents), p])), joined = new Set();
				let next = Math.max(S.doc.next, doc.next, ...S.doc.parents.concat(doc.parents).map((p) => (+String(p.id).replace(/^p/, '') || 0) + 1)); const map = {}; const add = [];
				doc.parents.forEach((p) => {
					const same = mine.get(parentBody(p, doc.parents)); if (same) { map[p.id] = same.id; if (!same.mark && p.mark && !marks.has(p.mark.id)) { same.mark = p.mark; marks.add(p.mark.id); joined.add(same); } const more = (p.sets || []).filter((id) => !(same.sets || []).includes(id)); if (more.length) { K.touch(S.doc, same); same.sets = (same.sets || []).concat(more); joined.add(same); } return; }
					const q = JSON.parse(JSON.stringify(p)); if (have.has(q.id)) { map[p.id] = 'p' + next; q.id = 'p' + next; next++; }
					if (q.mark && marks.has(q.mark.id)) q.mark = Object.assign(K.newMark(), { at: q.mark.at }); // 同じ親を直す前の控え。1つの端末に同じ印の親を2人作らない
					add.push(q);
				});
				add.forEach((q) => { (q.gp || []).forEach((g) => { if (g.link && map[g.link]) g.link = map[g.link]; }); });
				// セットは同じ id なら一覧を OR でまとめる（区別は読み込んだ側の回をそのまま使わず、今のセットの回に揃える）
				doc.sets.forEach((s) => { const t = S.doc.sets.find((x) => x.id === s.id); if (!t) S.doc.sets.push(s); else Object.keys(s.skills).forEach((id) => { if (!(id in t.skills)) t.skills[id] = Math.max(1, t.sends - 1); }); });
				// 「デフォルト」「レース指定なし／本育成編成なし」の一覧も同じ形で OR でまとめる
				if (doc.none) { if (!S.doc.none) S.doc.none = doc.none; else Object.keys(doc.none.skills).forEach((id) => { if (!(id in S.doc.none.skills)) S.doc.none.skills[id] = Math.max(1, S.doc.none.sends - 1); }); }
				if (doc.norace) { if (!S.doc.norace) S.doc.norace = doc.norace; else Object.keys(doc.norace.skills).forEach((id) => { if (!(id in S.doc.norace.skills)) S.doc.norace.skills[id] = Math.max(1, S.doc.norace.sends - 1); }); }
				if (doc.exam) { if (!S.doc.exam) S.doc.exam = doc.exam; else Object.keys(doc.exam.skills).forEach((id) => { if (!(id in S.doc.exam.skills)) S.doc.exam.skills[id] = S.doc.exam.sends; }); }
				S.doc.next = Math.max(next, S.doc.next); S.doc.parents = S.doc.parents.concat(add);
				// サポカの編成は、今の端末に無いものだけを足す
				if (!S.doc.builds) S.doc.builds = K.cleanBuilds();
				const addedBuilds = K.mergeBuilds(S.doc.builds, doc.builds);
				if (r.sup && !S.settings.sup) { S.settings.sup = r.sup; saveSettings(); }
				try { await K.store.commit({ put: add.concat([...joined]), meta: Object.assign({ doc: K.docHead(S.doc) }, addedBuilds ? { builds: S.doc.builds } : {}) }); } catch (e) { await backToSaved(before); toast('保存できませんでした'); return; }
				await runArchive(); rebuild(); closeSheet(); renderAll(); toast('足しました（親' + add.length + '人）');
			};
			bindClose();
		});
	};

	/* ---------- 道具・引き出し（スマホ: 押した1つだけ開く。PC: 左の列に5つの欄を全部並べる） ---------- */
	function applyPanes() {
		const pc = !isNarrow();
		document.querySelectorAll('[data-pane]').forEach((el) => { el.hidden = !pc && el.dataset.pane !== S.pane; });
		$('#panes').hidden = !pc && !S.pane;
		document.getElementById('app').classList.toggle('has-pane', pc || !!S.pane);
		document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === S.pane ? 'true' : 'false'));
	}
	$('#moreBtnPc').onclick = openData;
	matchMedia('(max-width: 720px)').addEventListener('change', () => { if (S.doc) applyPanes(); });
	document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { S.pane = S.pane === b.dataset.tab ? null : b.dataset.tab; applyPanes(); renderStage(true); }; });
	/* スマホ: 5つの引き出しのどれかが開いているとき、開いている領域の外を押すと閉じる。そのタップは閉じるだけに使い、表のマスなどへは届けない。
	 * 受けるのは click（指を動かさずに離したときだけ起きる）なので、表のスワイプ・スクロールでは閉じない。タブのボタンと小窓（とその下の幕）はそのまま通す。
	 * 見出しの帯のボタンと道具の行の「⋯」も、そのまま通して1回で効かせる。そのとき引き出しは開いたまま */
	document.addEventListener('click', (e) => {
		if (!S.pane || !isNarrow() || !$('#sheet').hidden) return;
		const t = e.target instanceof Element ? e.target : null;
		if (!t || t.closest('#panes, [data-tab], #sheet, #scrim, #toast, .hd button, #moreBtn')) return;
		e.preventDefault(); e.stopPropagation();
		S.pane = null; applyPanes(); renderStage(true);
	}, true);
	$('#cs').onchange = (e) => { S.cs = e.target.value; renderAll(); };
	$('#rs').onchange = (e) => { S.rs = e.target.value; renderAll(); };
	let qT; $('#sf-q').oninput = (e) => { S.sf.q = e.target.value; clearTimeout(qT); qT = setTimeout(() => { renderFilters(); renderStage(true); renderDock(); saveView(); }, 150); };
	document.querySelectorAll('[data-th]').forEach((b) => { b.onclick = () => { const v = +b.dataset.th; S.settings.only = S.settings.only === v ? 0 : v; S.settings.th = S.settings.only === 2 ? 2 : 1; saveSettings(); rebuild(); renderAll(); }; });
	$('#gpToggle').onclick = () => { S.settings.gp = !S.settings.gp; saveSettings(); rebuild(); renderAll(); };
	$('#colMax').onclick = () => { S.settings.colMax = !S.settings.colMax; if (!S.settings.colMax && S.rs === 'max') S.rs = 'def'; saveSettings(); renderAll(); };
	$('#colEff').onclick = () => { S.settings.colEff = !S.settings.colEff; if (!S.settings.colEff && S.rs === 'eff') S.rs = 'def'; saveSettings(); renderAll(); };
	$('#geneToggle').onclick = () => { S.settings.geneRows = !S.settings.geneRows; saveSettings(); renderAll(); };
	let rzT; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { fitNoRaceLabel(curSet()); renderStage(true); }, 150); });
	// 色が変わったとき（ライト／ダークのボタン・ほかのタブでの切り替え・OS の設定の変化。どれも js/theme.js が <html data-theme> を付け替える）に描き直す。
	// ?theme= で固定しているあいだは、ほかから付け替えられても固定の色に戻す（撮影用）
	new MutationObserver(() => {
		if (S.fixedTheme && document.documentElement.getAttribute('data-theme') !== S.fixedTheme) { K.applyTheme(S.fixedTheme); return; }
		if (!S.doc || !S.M) return; renderHeader(); renderStage(true); // 表のモデルを作る前（?theme= で開いた直後）は描かない
	}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

	function renderAll() { syncOwn(); saveView(); spRules(); renderHeader(); renderFilters(); renderPlan(); applyPanes(); renderStage(true); renderDock(); renderNudge(); fitNoRaceLabel(curSet()); /* 「未書き出し」が出ると見出しのボタンの幅が変わるので、そのあとで測る */ }

	/* ---------- 確かめる用（検査。window.__deckAlpha から呼ぶ。画面には出ない） ---------- */
	const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
	async function measure() {
		const out = { parents: S.doc.parents.length, set: curKey(), cols: visParents().length, rows: visRowsRaw().length, load: S.perf.load, model: S.perf.model };
		for (const lv of [0, 1, 2]) { const t0 = performance.now(); setLevel(lv); await frame(); out['lv' + lv] = +(performance.now() - t0).toFixed(1); }
		setLevel(1); await frame();
		const sw = stage.scrollWidth - stage.clientWidth, sh = stage.scrollHeight - stage.clientHeight; let sum = 0;
		for (let k = 1; k <= 10; k++) { stage.scrollTop = Math.round(sh * k / 10); stage.scrollLeft = Math.round(sw * ((k * 3) % 10) / 10); const t0 = performance.now(); stage.dispatchEvent(new Event('scroll')); await frame(); sum += performance.now() - t0; }
		out.scroll = +(sum / 10).toFixed(1);
		// 絞り込む（脚質を1つ切り替えて描き直す）
		{ const t0 = performance.now(); toggleSet(S.pf.style, 'nige'); renderAll(); await frame(); out.filter = +(performance.now() - t0).toFixed(1); toggleSet(S.pf.style, 'nige'); renderAll(); await frame(); }
		const ps = visParents(), rows = visRowsRaw(); const t1 = performance.now(); const r = K.findPairs(S.M, ps, rows, grows(), 8); out.pairs = +(performance.now() - t1).toFixed(1); out.pairsTotal = r.total;
		const t2 = performance.now(); K.recommendB(S.M, ps[0], ps, rows, grows(), 8); out.recB = +(performance.now() - t2).toFixed(1);
		const t3 = performance.now(); JSON.stringify(K.buildExport(S.doc)); out.export = +(performance.now() - t3).toFixed(1);
		return out;
	}

	init();
})();
