/* js/deck-alpha-core.js — Deck (αテスト) の共通部分（データの形・保存・計算）。deck-alpha.html・deck-alpha-register.html と、
 * UmaStar・UmaExam の結果の画面（js/deck-alpha-send-ui.js が裏で読む）が使う。先に js/deck-alpha-data.js が公開データを window.DECK_ALPHA_DATA に置く。
 * 保存先は IndexedDB の uma-deck。ほかのツールの保存（localStorage）には触れない。
 *
 * ■ データの形（schema 2）
 *   doc: { format:'uma-deck', schema:2, tool:'star', savedAt, data:{版}, next, sets:[], parents:[], plans:{ セットの鍵: {slots:[6], applied} }, none?, exam?, norace? }
 *   セット: { id, kind:'race'|'arc', raceId?, race?{レースの写し}, cat?(arc の距離 short…long か dirt), skills:{id:最後に入った送りの回}, sends }
 *     レースのセットの id は 'r:<レースの id>'、終了レースのカテゴリは 'arc:short|mile|medium|long|dirt'。「デフォルト」の鍵は 'none'。①の脚質は記録しない。
 *   none・exam・norace: セットと同じ数え方の一覧 { id, kind, skills:{id:回}, sends }（id と kind はどれも自分の鍵と同じ）。一度でも送ったときだけある。
 *     none＝「デフォルト」・exam＝技能試験（UmaExam から）・norace＝「レース指定なし／本育成編成なし」。
 *   親: { id, uma, date, no, owner:'self'|'friend', sets:[セットの id。'exam'・'norace' も入る], tags:{style}, blue:[種類,★]|null, red:[種類,★]|null,
 *         green:★|-1|null, skills:{id:★}, genes:{id:★}, gp:[ {link:id} | {uma, blue, red, green, skills, genes, sheet?, read?} ], from?, sheet?, check?, read? }
 *     ★不明は -1、読めなかった因子は null。衣装が決まらないまま登録した親と祖は uma: null。
 *     from: 'exam'＝UmaExam から新しく登録した親（「デフォルト」に出さない）・'norace'＝「レース指定なし／本育成編成なし」から登録した印（「デフォルト」にも出す）。
 *     sheet: { id の無い因子の名前（レース因子など）: ★ }。祖にも付く。
 *     read: { v:1, ids:'1-445 ex-0531 ap-turf …', sheet?:true }（読んだスキル・因子の範囲。祖にも付く）。範囲に入っていて skills・genes に無い id は「持っていない」。
 *       範囲の外の id と、read の無い親・祖が持っていない id は「読んだかどうか分からない」（wasRead が null）。read の無い親に後から補わない。sheet: true は id の無い因子も読んだ印。
 *     mark: { id: 乱数, at: 直した日時, was?: 印を付ける前の中身（contentKey） }（端末をまたいで同じ親と分かる印。新しく登録したときと、親を直したとき〔touch〕に付ける。印の無い親にまとめて付けない。祖には付けない）。
 *     check: { blue?: true, red?: true }（画像にあったのに種類が読めなかった青赤）。「Deck (αテスト)に登録する」で登録した親だけに付く。
 *   builds: サポカの編成（本育成と因子周回）。保存は meta の 'builds'（文書の頭には入れない。前の版のページは触らないので、開いたままのタブで保存しても残る）。
 *     { v:1, exam:{ uma, cards:[6], eventChoices?, resultPicks?, acquirePicks?, acquireSeen?, offSkillIds?, from? }|null（技能試験の本育成）,
 *       sets:{ セットの鍵: { uma, own:[サポカの id], fac:[サポカの id] } }（UmaStar から送った編成。見るだけ） }。
 *     技能試験の因子周回の6枚は、今までどおり設定の sup。書き出しのファイルには builds と sup を足す（無いファイルは今の端末の値を残す）。
 *   gone: [{ id?: 消した親の mark.id, key: 消した親の contentKey, at }]（消した親の記録。文書の頭〔meta の doc〕にだけ持ち、書き出しのファイルには入れない）。今いる親と同じ id・key の記録は、消していない扱い。
 *   直前の登録を取り消すための控えは meta の 'undo'（3日。書き出しのファイルには入れない）。
 * ? の付いた項目は無くてよい。無いデータも正しいので、読み込み時に補わない・移行しない。書き出しのファイルは2つの表で1つ（tool:'star'）。
 */
(function () {
	'use strict';
	const DECK_ALPHA_CORE_VERSION = '2027-01-03a';
	const D = window.DECK_ALPHA_DATA;
	const DB_NAME = 'uma-deck';
	const DB_VER = 1;
	const SCHEMA = 2;

	/* ---------- 語彙 ---------- */
	const BLUE = { speed: 'スピード', stamina: 'スタミナ', power: 'パワー', guts: '根性', wit: '賢さ' };
	const DIST = { short: '短距離', mile: 'マイル', medium: '中距離', long: '長距離' };
	const STYLE = { nige: '逃げ', senko: '先行', sashi: '差し', oikomi: '追込' };
	const SURF = { turf: '芝', dirt: 'ダート' };
	const RED = Object.assign({}, SURF, DIST, STYLE);
	const CAT = { scenario: 'シナリオスキル', outside: 'サポカ外', factor: 'シナリオ因子', other: 'そのほか' };
	const GENE_KEY = { 'ap-turf': 'turf', 'ap-dirt': 'dirt', 'ap-nige': 'nige', 'ap-senko': 'senko', 'ap-sashi': 'sashi', 'ap-oikomi': 'oikomi', 'ap-short': 'short', 'ap-mile': 'mile', 'ap-medium': 'medium', 'ap-long': 'long' };
	// 終了レースのカテゴリ。ダートは距離にかかわらずダート
	const ARC = { short: '終了レース：短距離', mile: '終了レース：マイル', medium: '終了レース：中距離', long: '終了レース：長距離', dirt: '終了レース：ダート' };
	const ARC_ORDER = ['short', 'mile', 'medium', 'long', 'dirt'];
	// レース場の表示名（UmaStar の core の trackVenue と同じ語）
	const VENUE = { track_sapporo: '札幌', track_hakodate: '函館', track_fukushima: '福島', track_niigata: '新潟', track_nakayama: '中山', track_tokyo: '東京', track_chukyo: '中京', track_kyoto: '京都', track_hanshin: '阪神', track_kokura: '小倉', track_oi: '大井', track_kawasaki: '川崎', track_funabashi: '船橋', track_morioka: '盛岡', track_longchamp: 'ロンシャン', track_santaanita: 'サンタアニタパーク', track_delmar: 'デルマー' };

	/* 対象スキルの列挙の区分: スキルのデータの区分 tags.phase から 0＝序盤・1＝中盤・2＝終盤・3＝その他。
	 * 2つの区分にまたがるスキルは早いほうに1回だけ */
	const PHASE = ['序盤', '中盤', '終盤', 'その他'];
	const PHASE_OF = { early: 0, start: 0, mid: 1, midpoint: 1, late: 2, second_half: 2, final_stage: 2, lastspurt: 2 };
	function phaseOf(tags) { const a = (tags || []).map((t) => PHASE_OF[t]).filter((v) => v != null); return a.length ? Math.min(...a) : 3; }

	/* ---------- 公開データの索引 ---------- */
	const SK = new Map();
	const scen = new Set(D.scenarioSkillIds), outs = new Set(D.nonSupportIds);
	D.skills.forEach((s, i) => {
		const cat = scen.has(s.id) || s.scenario.length ? 'scenario' : outs.has(s.id) ? 'outside' : 'other';
		SK.set(s.id, { id: s.id, name: s.name, dist: s.dist, style: s.style, surface: s.surface, cat, phase: phaseOf(s.phase), order: i });
	});
	D.scenarioFactors.forEach((f, i) => SK.set(f.id, { id: f.id, name: f.name, dist: [], style: [], surface: [], cat: 'factor', phase: 3, order: 10000 + i }));
	// 既定の並びはゲームの因子画面の順。並びのデータに無いものは、そのうしろに上で入れた順
	const DISPLAY_POS = new Map((D.displayOrder || []).map((id, i) => [id, i]));
	SK.forEach((s) => { s.order = DISPLAY_POS.has(String(s.id)) ? DISPLAY_POS.get(String(s.id)) : 100000 + s.order; });
	// 並び替え「スキルセット順」の位置。一覧に無いものは後ろ（そのうしろどうしは既定の並び）
	const SET_POS = new Map((D.setOrder || []).map((id, i) => [id, i]));
	function setPos(id) { const p = SET_POS.get(String(id)); return p === undefined ? SET_POS.size : p; }
	const GENES = new Map(D.genes.map((g) => [g.id, g]));
	const COS = new Map(D.costumes.map((c) => [c.id, c]));
	const UNIQ = new Map(); // 固有スキル名 → 衣装 id
	D.costumes.forEach((c) => c.uniq.forEach((n) => UNIQ.set(n, c.id)));
	const RACES = new Map(D.races.map((r) => [r.id, r]));

	function skill(id) { return SK.get(id) || { id, name: id, dist: [], style: [], surface: [], cat: 'other', phase: 3, order: 99999 }; }
	function costume(id) { return COS.get(id) || null; }
	function fullName(uma) { const c = costume(uma); return c ? '［' + c.title + '］' + c.chara : '（衣装が未定）'; }
	function charaName(uma) { const c = costume(uma); return c ? c.chara : '？'; }
	/** 縮小の列の名前: 衣装ごとの略称（5文字まで。data/deck-alpha/uma-abbrev.json）。無い衣装はキャラ名の頭5文字 */
	const ABBR = new Map((D.abbrev || []).map((e) => [e.id, e.abbr]));
	const ABBR_PHONE = new Map((D.abbrevPhone || []).map((e) => [e.id, e.abbr]));
	/** 今の画面をスマホの幅で出すときは、6文字までの表（data/deck-alpha/uma-abbrev-pc.json）。表の上の名前が斜めで長く入るため */
	const phoneView = () => typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches && !document.documentElement.hasAttribute('data-ui');
	function shortName(uma) { const c = costume(uma); return c ? (phoneView() && ABBR_PHONE.get(uma)) || ABBR.get(uma) || Array.from(c.chara).slice(0, 5).join('') : '？'; }
	function uniqName(uma) { const c = costume(uma); return c ? c.uniq[c.uniq.length - 1] : ''; }
	function starText(v) { return v == null ? '—' : v < 0 ? '★?' : '★' + v; }
	function blueText(b) { return b ? BLUE[b[0]] + starText(b[1]) : '—'; }
	function redText(r) { return r ? RED[r[0]] + starText(r[1]) : '—'; }

	/* ---------- レースの一覧と表記（UmaStar の core の raceDateText・raceShortText・raceCondText と同じ形） ---------- */
	function raceDateText(r) { const m = r && r.date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(r.date) : null; return m ? Number(m[2]) + '/' + Number(m[3]) : (r && r.dateLabel) || ''; }
	function raceShortText(r) {
		if (!r) return '';
		const parts = []; const v = VENUE[r.venue]; if (v) parts.push(v);
		const sf = SURF[r.surface] || '';
		if (r.distance) parts.push(sf + r.distance + 'm'); else { if (sf) parts.push(sf); if (DIST[r.distanceCategory]) parts.push(DIST[r.distanceCategory]); }
		return parts.join(' ');
	}
	/** UmaStar の「レース」の欄に出る行（selectable: false の行は出ない＝Deck では終了とみなす） */
	function activeRaces() { return D.races.filter((r) => r.selectable); }
	function arcCatOf(r) { return r.surface === 'dirt' ? 'dirt' : (DIST[r.distanceCategory] ? r.distanceCategory : 'medium'); }
	const NORACE_NAME = 'レース指定なし／本育成編成なし', NORACE_SHORT = 'レース／本育成編成なし';
	/** セットの条件（遺伝子の行に使う距離・バ場） */
	function setCond(set) {
		if (!set || set.kind === 'exam' || set.kind === 'norace') return { dist: null, surface: null };
		if (set.kind === 'race') return { dist: DIST[set.race.distanceCategory] ? set.race.distanceCategory : null, surface: set.race.surface || null };
		if (set.cat === 'dirt') return { dist: null, surface: 'dirt' };
		return { dist: set.cat, surface: 'turf' };
	}
	/** セットのレースの日付。セットは登録した時のレースの写しを持つので、id が一覧にあれば一覧の日付を出す（延期などで一覧が変わったとき）。表示だけで、保存してある写しは書き換えない */
	function setDateText(set) { return raceDateText(RACES.get(set.raceId) || set.race); }
	function setName(set) { if (!set) return 'デフォルト'; if (set.kind === 'norace') return NORACE_NAME; if (set.kind === 'exam') return '技能試験'; return set.kind === 'race' ? (setDateText(set) ? setDateText(set) + ' ' : '') + set.race.name : ARC[set.cat]; }
	/** 見出しのボタンの短い表記（UmaStar の帯のレースのボタンと同じ「京都 芝3000m」の形。終了レースはカテゴリの名前） */
	function setShort(set) { if (!set) return 'デフォルト'; if (set.kind === 'norace') return NORACE_SHORT; if (set.kind === 'exam') return '技能試験'; return set.kind === 'race' ? (raceShortText(set.race) || set.race.name) : ARC[set.cat]; }
	function newRaceSet(r) { return { id: 'r:' + r.id, kind: 'race', raceId: r.id, race: { id: r.id, name: r.name, date: r.date, dateLabel: r.dateLabel, venue: r.venue, surface: r.surface, distance: r.distance, distanceCategory: r.distanceCategory }, skills: {}, sends: 0 }; }
	function newArcSet(cat) { return { id: 'arc:' + cat, kind: 'arc', cat, skills: {}, sends: 0 }; }
	/** UmaStar の②から送られたスキルの一覧を足す。前の一覧と OR。最新の送りに入っていたかは skills[id] === sends で分かる。①の脚質は記録しない */
	function addSend(set, ids) {
		set.sends = (set.sends || 0) + 1;
		ids.forEach((id) => { set.skills[id] = set.sends; });
	}
	/** 「デフォルト」の一覧（一度も送っていないときに作る） */
	function newNoneList() { return { id: 'none', kind: 'none', skills: {}, sends: 0 }; }
	/** 技能試験の一覧（UmaExam から一度も送っていなければ保存データに無い） */
	function newExamList() { return { id: 'exam', kind: 'exam', skills: {}, sends: 0 }; }
	/** 「レース指定なし／本育成編成なし」の一覧（形は「デフォルト」の一覧と同じ。送ったときだけ保存データに入る） */
	function newNoRaceList() { return { id: 'norace', kind: 'norace', skills: {}, sends: 0 }; }
	function cleanNoRace(n) { return n && typeof n === 'object' && n.skills && typeof n.skills === 'object' && typeof n.sends === 'number' && n.sends > 0 ? { id: 'norace', kind: 'norace', skills: n.skills, sends: n.sends } : null; }
	function cleanExam(n) { return n && typeof n === 'object' && n.skills && typeof n.skills === 'object' && typeof n.sends === 'number' && n.sends > 0 ? { id: 'exam', kind: 'exam', skills: n.skills, sends: n.sends } : null; }
	/* 読んだ範囲（read.ids。空白区切りで、1つの id か「始まり-終わり」） */
	const readCache = new Map();
	function readRanges(ids) {
		let r = readCache.get(ids);
		if (r) return r;
		r = { words: new Set(), ranges: [] };
		String(ids).split(' ').forEach((t) => {
			const m = /^(\D*)(\d+)(?:-(\d+))?$/.exec(t);
			if (m) r.ranges.push({ prefix: m[1], from: Number(m[2]), to: Number(m[3] || m[2]) }); else if (t) r.words.add(t);
		});
		readCache.set(ids, r);
		return r;
	}
	/** その id を読んだか: true＝読んだ・null＝分からない（前に登録した親や、範囲の外） */
	function wasRead(m, id) {
		if (!m || !m.read || typeof m.read.ids !== 'string') return null;
		const r = readRanges(m.read.ids);
		if (r.words.has(id)) return true;
		const x = /^(\D*)(\d+)$/.exec(id);
		return x && r.ranges.some((a) => a.prefix === x[1] && +x[2] >= a.from && +x[2] <= a.to) ? true : null;
	}
	/** 2回の読み取りの範囲を合わせる */
	function joinRead(a, b) {
		if (!a || !b) return a || b || undefined;
		const out = { v: 1, ids: a.ids === b.ids ? a.ids : [...new Set((a.ids + ' ' + b.ids).split(' '))].join(' ') };
		if (a.sheet || b.sheet) out.sheet = true;
		return out;
	}
	/** 技能試験の表に出す親か。UmaStar から登録した親も、読めた因子を全部残してあれば（read）同じように数えられる。
	 *  read の無い UmaStar の親は、技能試験のスキルを読んだかが分からないので出さない */
	function inExamTable(doc, p) { return (p.sets || []).includes('exam') || !!(doc.exam && p.read); }
	/** UmaStar 用の表の「デフォルト」に出す親か（UmaExam から新しく登録した親だけ出さない） */
	function inNoneList(p) { return p.from !== 'exam'; }
	/** 「デフォルト」の行の一覧: デフォルト・保存されているすべてのレースのセット（終了したレースのセットも含む）・新しいモードで送った一覧を合わせる。
	 *  技能試験の一覧は入れない。一度も送っていなければ null（出ている親が持っているスキルになる）。kind が sendsKind に当たらないので「前回」の区別は付かない。保存しない */
	function defaultList(doc) {
		const skills = {};
		[doc.none, doc.norace].concat(doc.sets).forEach((s) => { if (s && s.skills) Object.keys(s.skills).forEach((id) => { skills[id] = 1; }); });
		return Object.keys(skills).length ? { id: 'none', kind: 'default', skills, sends: 1 } : null;
	}
	/** 送りの回を区別する一覧か（レースのセットと「デフォルト」「レース指定なし／本育成編成なし」の一覧。終了レースのカテゴリでは区別しない） */
	function sendsKind(set) { return !!set && (set.kind === 'race' || set.kind === 'none' || set.kind === 'norace'); }
	/** そのスキルが前回までの一覧にだけあるか */
	function oldOnly(set, id) { return sendsKind(set) && set.sends > 1 && id in set.skills && set.skills[id] < set.sends; }
	/** 「デフォルト」の一覧の形を確かめる（崩れていれば無いものとする） */
	function cleanNone(n) { return n && typeof n === 'object' && n.skills && typeof n.skills === 'object' && typeof n.sends === 'number' && n.sends > 0 ? { id: 'none', kind: 'none', skills: n.skills, sends: n.sends } : null; }

	/** サポカの編成（meta の builds）の形を確かめる。崩れた所は無いものとする */
	const slots = (a) => { const out = (Array.isArray(a) ? a : []).slice(0, 6).map((x) => (typeof x === 'string' && x ? x : null)); while (out.length < 6) out.push(null); return out; };
	const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : null);
	const umaId = (v) => (typeof v === 'string' && v ? v : null);
	function cleanOwn(o) {
		if (!plain(o)) return null;
		const r = { uma: umaId(o.uma), cards: slots(o.cards) };
		['eventChoices', 'resultPicks', 'acquirePicks'].forEach((k) => { if (plain(o[k]) && Object.keys(o[k]).length) r[k] = o[k]; });
		if (umaId(o.acquireSeen)) r.acquireSeen = o.acquireSeen;
		if (Array.isArray(o.offSkillIds) && o.offSkillIds.length) r.offSkillIds = o.offSkillIds.filter((x) => typeof x === 'string');
		if (typeof o.from === 'string' && o.from) r.from = o.from;
		return r.uma || r.cards.some(Boolean) ? r : null;
	}
	function cleanSent(o) {
		if (!plain(o)) return null;
		const r = { uma: umaId(o.uma), own: slots(o.own), fac: slots(o.fac) };
		return r.uma || r.own.some(Boolean) || r.fac.some(Boolean) ? r : null;
	}
	function cleanBuilds(b) {
		const out = { v: 1, exam: null, sets: {} };
		if (!plain(b)) return out;
		out.exam = cleanOwn(b.exam);
		if (plain(b.sets)) Object.keys(b.sets).forEach((k) => { const x = cleanSent(b.sets[k]); if (x) out.sets[k] = x; });
		return out;
	}
	const hasBuilds = (b) => !!b && (!!b.exam || Object.keys(b.sets || {}).length > 0);
	/** 読み込んだ編成のうち、今の端末に無いものだけを足す。足したら true */
	function mergeBuilds(mine, theirs) {
		let added = false;
		if (!theirs) return added;
		if (theirs.exam && !mine.exam) { mine.exam = theirs.exam; added = true; }
		Object.keys(theirs.sets || {}).forEach((k) => { if (!mine.sets[k]) { mine.sets[k] = theirs.sets[k]; added = true; } });
		return added;
	}

	/**
	 * 終了したレースを終了レースのカテゴリへ付け替える。レースの一覧から消えたセットが対象。
	 * 親の sets を付け替え、スキルの一覧は OR でまとめ（区別しない）、本育成設計はカテゴリ側に無ければ移す。何度かけても結果は同じ。
	 * 戻り値: 中身を書き換えた親の一覧と、付け替えたセットの名前
	 */
	function archiveEnded(doc) {
		const live = new Set(activeRaces().map((r) => r.id));
		const changed = new Map(), moved = [];
		const planned = (pl) => !!pl && pl.slots.some(Boolean);
		let builds = false;
		doc.sets.filter((s) => s.kind === 'race' && !live.has(s.raceId)).forEach((s) => {
			const cat = arcCatOf(s.race); let a = doc.sets.find((x) => x.id === 'arc:' + cat);
			if (!a) { a = newArcSet(cat); doc.sets.push(a); }
			Object.keys(s.skills).forEach((id) => { a.skills[id] = 1; }); a.sends = Math.max(1, a.sends || 0);
			doc.parents.forEach((p) => { const i = (p.sets || []).indexOf(s.id); if (i < 0) return; p.sets.splice(i, 1); if (!p.sets.includes(a.id)) p.sets.push(a.id); changed.set(p.id, p); });
			if (doc.plans[s.id] && !planned(doc.plans[a.id])) doc.plans[a.id] = doc.plans[s.id];
			delete doc.plans[s.id];
			const sent = doc.builds && doc.builds.sets;
			if (sent && sent[s.id] && !sent[a.id]) { sent[a.id] = sent[s.id]; delete sent[s.id]; builds = true; }
			doc.sets = doc.sets.filter((x) => x !== s);
			moved.push(setName(s) + ' → ' + ARC[cat]);
		});
		return { changed: [...changed.values()], moved, builds };
	}

	/* ---------- 保存（IndexedDB uma-deck。親1人1件 ＋ meta） ---------- */
	let dbP = null;
	function openDb() {
		if (dbP) return dbP;
		dbP = new Promise((res, rej) => {
			if (!window.indexedDB) { rej(new Error('IndexedDB が使えない')); return; }
			const q = indexedDB.open(DB_NAME, DB_VER);
			q.onupgradeneeded = () => { const db = q.result; if (!db.objectStoreNames.contains('parents')) db.createObjectStore('parents', { keyPath: 'id' }); if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' }); };
			q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); q.onblocked = () => rej(new Error('blocked'));
		});
		return dbP;
	}
	function tx(stores, mode, fn) {
		return openDb().then((db) => new Promise((res, rej) => {
			const t = db.transaction(stores, mode); const out = fn(t);
			t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abort'));
		}));
	}
	function getAll(store) { return openDb().then((db) => new Promise((res, rej) => { const q = db.transaction(store, 'readonly').objectStore(store).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); })); }
	const store = {
		async load() {
			const t0 = performance.now();
			const [parents, metas] = await Promise.all([getAll('parents'), getAll('meta')]);
			const meta = {}; metas.forEach((m) => { meta[m.key] = m.value; });
			return { parents, meta, ms: performance.now() - t0 };
		},
		putParents(list) { return tx(['parents'], 'readwrite', (t) => { const s = t.objectStore('parents'); list.forEach((p) => s.put(p)); }).then(persistOnce); },
		deleteParent(id) { return tx(['parents'], 'readwrite', (t) => t.objectStore('parents').delete(id)); },
		putMeta(key, value) { return tx(['meta'], 'readwrite', (t) => t.objectStore('meta').put({ key, value })); },
		putHead(doc) { return tx(['meta'], 'readwrite', (t) => t.objectStore('meta').put({ key: 'doc', value: docHead(doc) })); },
		replaceAll(doc) { return tx(['parents', 'meta'], 'readwrite', (t) => { const s = t.objectStore('parents'); s.clear(); doc.parents.forEach((p) => s.put(p)); t.objectStore('meta').delete(UNDO_KEY); t.objectStore('meta').put({ key: 'doc', value: docHead(doc) }); if (doc.builds) t.objectStore('meta').put({ key: 'builds', value: doc.builds }); }).then((r) => (doc.parents.length ? persistOnce(r) : r)); },
		clear() { return tx(['parents', 'meta'], 'readwrite', (t) => { t.objectStore('parents').clear(); t.objectStore('meta').delete('doc'); t.objectStore('meta').delete('builds'); t.objectStore('meta').delete(UNDO_KEY); }); },
		/** 親の書き込み・削除と meta を1つのトランザクションで（途中で失敗したら何も変わらない） */
		commit(c) {
			const put = c.put || [];   // c.gone … 消した親の記録。保存してある文書の頭に足す（頭のほかの中身は変えない）
			return tx(['parents', 'meta'], 'readwrite', (t) => {
				const s = t.objectStore('parents'), m = t.objectStore('meta');
				put.forEach((p) => s.put(p)); (c.del || []).forEach((id) => s.delete(id));
				if (c.gone) { const q = m.get('doc'); q.onsuccess = () => { const h = q.result ? q.result.value : docHead(emptyDoc()); h.gone = addGone(h.gone, c.gone); m.put({ key: 'doc', value: h }); }; }
				Object.keys(c.meta || {}).forEach((key) => { if (c.meta[key] == null) m.delete(key); else m.put({ key, value: c.meta[key] }); });
			}).then((r) => (put.length ? persistOnce(r) : r));
		},
		getMeta(key) { return openDb().then((db) => new Promise((res, rej) => { const q = db.transaction('meta', 'readonly').objectStore('meta').get(key); q.onsuccess = () => res(q.result ? q.result.value : null); q.onerror = () => rej(q.error); })); },
	};
	/** 親を保存したときに navigator.storage.persist() を1回呼ぶ（ブラウザに保存データを消されにくくする）。ページを開いている間に1回だけ。結果は待たず、失敗しても保存は成り立つ */
	let persistAsked = false;
	function persistOnce(r) {
		if (!persistAsked) { persistAsked = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* 使えない環境では何もしない */ } }
		return r;
	}
	function docHead(doc) { const h = { schema: doc.schema, next: doc.next, sets: doc.sets, plans: doc.plans, data: doc.data }; if (doc.none) h.none = doc.none; if (doc.exam) h.exam = doc.exam; if (doc.norace) h.norace = doc.norace; if (doc.gone && doc.gone.length) h.gone = doc.gone; return h; }

	/* ---------- 設定（表示の状態。データの文書とは別に meta の settings に持つ） ---------- */
	const DEFAULT_SETTINGS = { theme: 'auto', gp: true, th: 1, geneRows: true, lastExport: null, cur: 'none', mode: 'star', colMax: true, colEff: true };

	/* ---------- 文書の組み立て ---------- */
	function emptyDoc() { return { format: 'uma-deck', schema: SCHEMA, tool: 'star', savedAt: null, data: D.versions, next: 1, sets: [], parents: [], plans: {} }; }
	function assemble(loaded) {
		const head = loaded.meta.doc || null;
		const doc = emptyDoc(); doc.parents = loaded.parents.slice();
		if (head) { doc.schema = head.schema || SCHEMA; doc.next = head.next || 1; doc.sets = head.sets || []; doc.plans = head.plans || {}; doc.data = head.data || D.versions; const nn = cleanNone(head.none); if (nn) doc.none = nn; const ne = cleanExam(head.exam); if (ne) doc.exam = ne; const nr = cleanNoRace(head.norace); if (nr) doc.norace = nr; if (Array.isArray(head.gone) && head.gone.length) doc.gone = head.gone; }
		doc.parents.sort((a, b) => numId(a.id) - numId(b.id));
		// 書き込みの途中で閉じると、次の番号が古いまま残り、次の登録が親を上書きする
		if (doc.parents.length) doc.next = Math.max(doc.next, numId(doc.parents[doc.parents.length - 1].id) + 1);
		doc.builds = cleanBuilds(loaded.meta.builds);
		return doc;
	}
	function numId(id) { return +String(id).replace(/^p/, '') || 0; }
	function findSet(doc, key) { if (key === 'norace') return doc.norace || newNoRaceList(); if (key === 'exam') return doc.exam || newExamList(); return key && key !== 'none' ? doc.sets.find((s) => s.id === key) || null : null; }
	/** 選べるセットの並び（レースの一覧の順 → 終了レースのカテゴリ） */
	function orderedSets(doc) {
		const races = activeRaces().map((r) => doc.sets.find((s) => s.id === 'r:' + r.id)).filter(Boolean);
		const arcs = ARC_ORDER.map((c) => doc.sets.find((s) => s.id === 'arc:' + c)).filter(Boolean);
		return races.concat(arcs);
	}

	/* ---------- 親と祖・充足の計算 ---------- */
	function makeModel(doc, settings) {
		const byId = new Map(doc.parents.map((p) => [p.id, p]));
		const th = settings.th, gpOn = settings.gp;
		const ok = (v) => v == null ? false : v < 0 ? th === 1 : v >= th;
		function member(g) {
			if (g.link != null) { const q = byId.get(g.link); if (q) return { uma: q.uma, blue: q.blue, red: q.red, green: q.green, skills: q.skills, genes: q.genes, linked: true, id: q.id, owner: q.owner, gp: q.gp }; return { uma: null, blue: null, red: null, green: null, skills: {}, genes: {}, linked: true, id: g.link, missing: true, gp: [] }; }
			return { uma: g.uma, blue: g.blue, red: g.red, green: g.green, skills: g.skills || {}, genes: g.genes || {}, linked: false, id: null, gp: null };
		}
		const famCache = new Map();
		function fam(p) { let f = famCache.get(p.id); if (!f) { f = [{ uma: p.uma, blue: p.blue, red: p.red, green: p.green, skills: p.skills, genes: p.genes, linked: false, id: p.id, owner: p.owner, gp: p.gp }].concat((p.gp || []).map(member)); famCache.set(p.id, f); } return f; }
		function famHas(p, sid) { const f = fam(p); if (ok(f[0].skills[sid])) return true; if (!gpOn) return false; return ok(f[1] && f[1].skills[sid]) || ok(f[2] && f[2].skills[sid]); }
		function gpOnly(p, sid) { const f = fam(p); if (!gpOn || ok(f[0].skills[sid])) return false; return ok(f[1] && f[1].skills[sid]) || ok(f[2] && f[2].skills[sid]); }
		function triple(p, sid) { const z = (v) => v >= th ? v : 0; const f = fam(p); return z(f[0].skills[sid]) + (gpOn ? z(f[1] && f[1].skills[sid]) + z(f[2] && f[2].skills[sid]) : 0); }
		/* 遺伝子の行: cond = { dist, surface, styles:[...] }。行は 距離・脚質・バ場 のうち条件の指定がある項目だけ */
		function geneRowsOf(cond) {
			const a = [];
			if (cond.dist) a.push({ key: 'dist', keys: [cond.dist], label: DIST[cond.dist] });
			if (cond.styles && cond.styles.length) a.push({ key: 'style', keys: cond.styles.slice(), label: cond.styles.map((s) => STYLE[s]).join('・') });
			if (cond.surface) a.push({ key: 'surface', keys: [cond.surface], label: SURF[cond.surface] });
			return a;
		}
		/** 1人の、行 row に合う遺伝子の★の数（★不明は数えない） */
		function geneStar(m, row) { if (!m) return 0; let n = 0; for (const k in (m.genes || {})) if (row.keys.includes(GENE_KEY[k]) && m.genes[k] > 0) n += m.genes[k]; return n; }
		/** 親の列の値（「祖2人も数える」なら祖2人も足す） */
		function geneFam(p, row) { const f = fam(p); return geneStar(f[0], row) + (gpOn ? geneStar(f[1], row) + geneStar(f[2], row) : 0); }
		/** 親と祖の、合う遺伝子の★の合計（全行。2組を探す・親Bのおすすめの並べ方に使う） */
		function geneTotal(p, grows) { return grows.reduce((a, row) => a + geneFam(p, row), 0); }
		function geneText(m, grows) { const keys = grows ? grows.flatMap((g) => g.keys) : []; const a = []; for (const k in (m.genes || {})) { const g = GENES.get(k); const nm = g ? g.name.replace('の遺伝子', '') : k; const inn = !grows || keys.includes(GENE_KEY[k]); a.push((inn ? '' : '（') + nm + '★' + m.genes[k] + (inn ? '' : '）')); } return a.join(' ') || 'なし'; }
		// 行の母集団（「デフォルト」でスキルの一覧を一度も送っていないとき）: 登録されている全親（と祖）が持つスキル
		const rowSet = new Set();
		doc.parents.forEach((p) => { if (!inNoneList(p)) return; fam(p).forEach((m) => Object.keys(m.skills || {}).forEach((id) => rowSet.add(id))); });
		const rows = [...rowSet].map(skill).sort((a, b) => a.order - b.order);
		// 登録日と番号（同じ日に2人以上いるときだけ番号を付ける）
		const dup = {}; doc.parents.forEach((p) => { dup[p.date] = (dup[p.date] || 0) + 1; });
		function code(p) { return p.date.slice(5).replace('-', '/') + (dup[p.date] > 1 ? '-' + p.no : ''); }
		function codeFull(p) { return p.date + (dup[p.date] > 1 ? '-' + p.no : ''); }
		// 祖の親（曾祖）: 紐づけた祖だけ分かる
		function gpParents(m) { if (!m.linked || !m.gp) return null; return m.gp.map((g) => { const x = member(g); return { uma: x.uma, red: x.red, id: x.id }; }); }
		return { doc, byId, th, gpOn, ok, member, fam, famHas, gpOnly, triple, geneRowsOf, geneStar, geneFam, geneTotal, geneText, rows, code, codeFull, gpParents };
	}

	/* ---------- 本育成設計 ---------- */
	const POS = ['親A', '祖A1', '祖A2', '親B', '祖B1', '祖B2'];
	function emptyPlan() { return { slots: [null, null, null, null, null, null], applied: false }; }
	function planFull(pl) { return !!pl && pl.slots.every(Boolean); }
	/** 親 p が (1) そのまま使える（親と祖3人が片側に完全一致・祖は順不同）なら 1、(2) 祖として構成できる（本人の衣装が6人のどれか）なら 2、どちらでもなければ 0 */
	function planMatch(M, p, pl) {
		const f = M.fam(p).map((m) => m.uma), s = pl.slots;
		for (let side = 0; side < 2; side++) {
			const a = s[side * 3], g1 = s[side * 3 + 1], g2 = s[side * 3 + 2];
			if (f[0] === a && f[1] && f[2] && ((f[1] === g1 && f[2] === g2) || (f[1] === g2 && f[2] === g1))) return 1;
		}
		return s.includes(p.uma) ? 2 : 0;
	}

	/* ---------- 2組を探す（ビット列）。並べ方は 充足 → 遺伝子の★ ---------- */
	function findPairs(M, ps, rows, grows, limit) {
		const S = rows.length, W = Math.ceil(S / 32);
		const bits = ps.map((p) => { const a = new Uint32Array(W); rows.forEach((s, k) => { if (M.famHas(p, s.id)) a[k >> 5] |= 1 << (k & 31); }); return a; });
		const gn = ps.map((p) => M.geneTotal(p, grows));
		const pop = (x) => { x = x - ((x >>> 1) & 0x55555555); x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; };
		const res = [], who = ps.map(charaKey);
		let total = 0;
		for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
			if (who[a] && who[a] === who[b]) continue;
			total++;
			let n = 0; const A = bits[a], B = bits[b]; for (let w = 0; w < W; w++) n += pop((A[w] | B[w]) >>> 0);
			const item = { a: ps[a], b: ps[b], n, g: gn[a] + gn[b] };
			if (res.length < limit) { res.push(item); res.sort(cmpPair); }
			else if (cmpPair(item, res[limit - 1]) < 0) { res[limit - 1] = item; res.sort(cmpPair); }
		}
		return { top: res, total };
	}
	/** 親本人のキャラ。衣装が分からない親は null（どの親とも組める） */
	function charaKey(p) { const c = p.uma ? costume(p.uma) : null; return c ? c.chara : null; }
	function cmpPair(x, y) { return y.n - x.n || y.g - x.g; }

	/* ---------- 親Bのおすすめ。並べ方は 埋める数 → ★の合計 → 遺伝子の★ ---------- */
	function recommendB(M, A, ps, rows, grows, limit) {
		const lack = rows.filter((s) => !M.famHas(A, s.id)).map((s) => s.id);
		const who = charaKey(A);
		const out = ps.filter((p) => p.id !== A.id && !(who && charaKey(p) === who)).map((p) => {
			const fill = lack.filter((id) => M.famHas(p, id));
			const st = fill.reduce((acc, id) => acc + M.triple(p, id), 0);
			return { p, n: fill.length, st, g: M.geneTotal(p, grows) };
		}).sort((a, b) => b.n - a.n || b.st - a.st || b.g - a.g);
		return { lack, list: out.slice(0, limit) };
	}

	/* ---------- 登録の画面: 親・祖が登録済みの親と同一かを判断させる候補。
	 * 衣装が同じ登録済みの親を候補にし（衣装が未定なら白スキルの一致が半分以上の親）、exact（衣装・白スキル・★が全部同じ。または読んだ範囲の違いを除いて同じ＝sameParent）→ 白スキルの一致の多い順に5人まで。
	 * 「同一」を選んだ状態で出すのは exact がいるとき（2人以上なら先頭＝いちばん新しく登録した親）。一致率は画面に出さない（並べる順にだけ使う）。
	 * 緑の★は、登録の画面の人は greenStar・登録済みの人は green に持つ。どちらも分かっていて違うときは exact にしない。
	 * 青・赤（[鍵, ★]）も同じ考え方で比べる: 鍵か★のどちらかが、両方で分かっていて違うときは exact にしない ---------- */
	function factorDiffers(a, b) {
		if (!a || !b) return false;
		if (a[0] && b[0] && a[0] !== b[0]) return true;
		return a[1] > 0 && b[1] > 0 && a[1] !== b[1];
	}
	/** 読み取った人 a が、登録済みの親 p と同じ親だと言い切れるか（読んだスキルの範囲が違っていてもよい）。迷うときは false。
	 *  衣装と、青・赤・緑の因子と★が両方で分かっていて同じ・どちらも持つ因子の★に食い違いが無い・片方が読んで「無い」としたものを他方が持っていない。
	 *  範囲の分からない親（read なし）は、★まで同じ因子が3つ以上あるか、祖2人の衣装が同じときだけ */
	function sameParent(doc, a, p) {
		const green = a.greenStar !== undefined ? a.greenStar : a.green;
		const both = (x, y) => !!x && !!y && !!x[0] && x[0] === y[0] && x[1] > 0 && x[1] === y[1];
		if (!a.uma || a.uma !== p.uma || !(green > 0) || green !== p.green || !both(a.blue, p.blue) || !both(a.red, p.red)) return false;
		if (!a.read) return false;
		const has = (m, id) => (m.skills && id in m.skills) || (m.genes && id in m.genes);
		const star = (m, id) => (m.skills && id in m.skills ? m.skills[id] : m.genes[id]);
		const ids = (m) => Object.keys(m.skills || {}).concat(Object.keys(m.genes || {}));
		let same = 0;
		for (const id of new Set(ids(a).concat(ids(p)))) {
			if (has(a, id) && has(p, id)) { const x = star(a, id), y = star(p, id); if (x > 0 && y > 0) { if (x !== y) return false; same++; } }
			else if (wasRead(has(a, id) ? p : a, id)) return false;
		}
		const A = a.sheet || {}, P = p.sheet || {};
		for (const n of new Set(Object.keys(A).concat(Object.keys(P)))) {
			if (n in A && n in P) { if (A[n] > 0 && P[n] > 0 && A[n] !== P[n]) return false; }
			else if (((n in A ? p : a).read || {}).sheet) return false;
		}
		const gp = (p.gp || []).map((g) => (g.link != null ? (doc.parents.find((x) => x.id === g.link) || {}).uma : g.uma) || null), ga = a.gpUma || [];
		const known = gp.length === 2 && ga.length === 2 && gp.every(Boolean) && ga.every(Boolean);
		const gpSame = known && gp.slice().sort().join() === ga.slice().sort().join();
		if (known && !gpSame) return false;
		return !!p.read || same >= 3 || gpSame;
	}
	function matchCandidates(doc, person) {
		const out = [];
		const green = person.greenStar !== undefined ? person.greenStar : person.green;
		doc.parents.forEach((p) => {
			if (person.uma && p.uma !== person.uma) return;
			const a = person.skills || {}, b = p.skills || {}; const ka = Object.keys(a), kb = Object.keys(b);
			const union = new Set(ka.concat(kb)); let same = 0, starSame = 0, starCmp = 0;
			ka.forEach((id) => { if (id in b) { same++; if (a[id] >= 0 && b[id] >= 0) { starCmp++; if (a[id] === b[id]) starSame++; } } });
			const j = union.size ? same / union.size : 0;
			const score = Math.round(j * 100);
			const exact = person.uma === p.uma && same === union.size && starSame === starCmp && (green == null || p.green == null || green < 0 || p.green < 0 || green === p.green) && !factorDiffers(person.blue, p.blue) && !factorDiffers(person.red, p.red) || sameParent(doc, person, p);
			if (person.uma || j >= .5 || exact) out.push({ p, score, exact });
		});
		return out.sort((x, y) => (y.exact - x.exact) || (y.score - x.score) || numId(y.p.id) - numId(x.p.id)).slice(0, 5);
	}

	/* ---------- バックアップ ---------- */
	function buildExport(doc, settings) {
		const now = new Date();
		const tz = -now.getTimezoneOffset(); const sign = tz >= 0 ? '+' : '-'; const hh = String(Math.floor(Math.abs(tz) / 60)).padStart(2, '0'), mm = String(Math.abs(tz) % 60).padStart(2, '0');
		const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19) + sign + hh + ':' + mm;
		const out = { format: 'uma-deck', schema: SCHEMA, tool: 'star', savedAt: local, data: doc.data, next: doc.next, sets: doc.sets, parents: doc.parents, plans: doc.plans };
		if (doc.none) out.none = doc.none; // 「デフォルト」の一覧（送ったことがあるときだけ）
		if (doc.exam) out.exam = doc.exam; // 技能試験の一覧（送ったことがあるときだけ）
		if (doc.norace) out.norace = doc.norace; // レース指定なし／本育成編成なしの一覧（送ったことがあるときだけ）
		if (hasBuilds(doc.builds)) out.builds = doc.builds; // サポカの編成
		if (settings && settings.sup) out.sup = settings.sup; // 技能試験の因子周回の編成
		return out;
	}
	function exportFileName() { const d = new Date(); return 'uma-deck-star-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json'; }
	/**
	 * 第1版（schema 1）の書き出しからの移行。何度かけても同じ結果になり、schema 2 のデータは変えない。
	 * まとまり（bundles）はレースの一覧の行と結べないので、条件（距離・バ場）から終了レースのカテゴリへ入れる。欲しいスキル（want）はそのカテゴリのスキルの一覧へ。
	 * 親の bundles → sets、tags は style だけ残す。目標の6人（targets.t1）は「デフォルト」の本育成設計へ（次善・必須は捨てる）。
	 */
	function migrate1to2(j) {
		const sets = [], map = {};
		(j.bundles || []).forEach((b) => { const cat = b.surface === 'dirt' ? 'dirt' : (DIST[b.dist] ? b.dist : 'medium'); let a = sets.find((s) => s.cat === cat); if (!a) { a = newArcSet(cat); sets.push(a); } (b.want || []).forEach((id) => { a.skills[id] = 1; }); a.sends = 1; map[b.id] = a.id; });
		const parents = (j.parents || []).map((p) => { const q = Object.assign({}, p); q.sets = [...new Set((p.bundles || []).map((id) => map[id]).filter(Boolean))]; delete q.bundles; q.tags = { style: (p.tags && p.tags.style) || [] }; return q; });
		const plans = {}; const t1 = j.targets && j.targets.t1; if (Array.isArray(t1) && t1.some(Boolean)) plans.none = { slots: t1.slice(0, 6).concat([null, null, null, null, null, null]).slice(0, 6), applied: false };
		return { sets, parents, plans };
	}
	const cleanSup = (s) => (s && Array.isArray(s.cards) && Array.isArray(s.skills) ? { cards: s.cards.filter((x) => typeof x === 'string'), skills: s.skills.filter((x) => typeof x === 'string' && skillId(x)) } : null);
	/* スキル・遺伝子の番号の形。読み込むときに確かめ、合わない番号だけを除く（データの番号は全部この形に入る） */
	const skillId = (id) => /^[A-Za-z0-9_-]{1,64}$/.test(id);
	const tidyList = (s) => { if (s && s.skills && typeof s.skills === 'object') Object.keys(s.skills).forEach((id) => { if (!skillId(id)) delete s.skills[id]; }); };
	/* 取り込んだ親の値のうち、画面の文にそのまま入るものの形をそろえる。★と番号は数に、登録日は記号を除いた字にする。
	 * 形の合わない値だけを直し（★は不明の -1）、親そのものは捨てない。正しい値は変えないので、何度かけても同じになる */
	const asNum = (v, other) => (v === undefined || v === null || typeof v === 'number' ? v : typeof v === 'string' && v.trim() && isFinite(v) ? Number(v) : other);
	function tidyPerson(m) {
		if (!m || typeof m !== 'object') return;
		['blue', 'red'].forEach((k) => { if (Array.isArray(m[k]) && m[k].length > 1) m[k][1] = asNum(m[k][1], -1); });
		if (m.green !== undefined) m.green = asNum(m.green, -1);
		['skills', 'genes'].forEach((k) => { const o = m[k]; if (o && typeof o === 'object') Object.keys(o).forEach((id) => { if (skillId(id)) o[id] = asNum(o[id], -1); else delete o[id]; }); });
		if (Array.isArray(m.gp)) m.gp.forEach(tidyPerson);
	}
	function tidyParent(p) {
		if (!p || typeof p !== 'object') return;
		tidyPerson(p);
		if (p.date !== undefined) p.date = typeof p.date === 'string' ? p.date.replace(/[<>&"'`]/g, '') : '';
		if (p.no !== undefined) p.no = asNum(p.no, 0);
	}
	function parseImport(text) {
		let j; try { j = JSON.parse(text); } catch (e) { return { error: 'JSON として読めません' }; }
		if (!j || j.format !== 'uma-deck') return { error: 'Deck のバックアップではありません' };
		if (j.tool !== 'star') return { error: (j.tool === 'exam' ? 'UmaExam' : '別のツール') + ' のファイルです。UmaStar の Deck には読み込めません' };
		if (typeof j.schema !== 'number') return { error: '版が分かりません' };
		if (j.schema > SCHEMA) return { error: '新しい版（' + j.schema + '）のファイルです。ページを開き直してから読み込んでください' };
		if (!Array.isArray(j.parents)) return { error: '親のデータがありません' };
		const migrated = j.schema < SCHEMA;
		const body = migrated ? migrate1to2(j) : { sets: j.sets || [], parents: j.parents, plans: j.plans || {} };
		body.parents.forEach(tidyParent);
		[j.none, j.exam, j.norace].concat(body.sets).forEach(tidyList);
		const doc = { format: 'uma-deck', schema: SCHEMA, tool: 'star', savedAt: j.savedAt || null, data: j.data || D.versions, next: j.next || (j.parents.length + 1), sets: body.sets, parents: body.parents, plans: body.plans };
		const nn = cleanNone(j.none); if (nn) doc.none = nn;
		const ne = cleanExam(j.exam); if (ne) doc.exam = ne;
		const nr = cleanNoRace(j.norace); if (nr) doc.norace = nr;
		if (j.builds) doc.builds = cleanBuilds(j.builds);
		const sup = cleanSup(j.sup);
		return { doc, sup, migrated, fromSchema: j.schema };
	}
	function daysSince(iso) { if (!iso) return null; const t = new Date(iso).getTime(); if (!isFinite(t)) return null; return Math.floor((Date.now() - t) / 86400000); }

	/* ---------- 端末をまたいで同じ親と分かる印 ---------- */
	/** 印。乱数だけで作り、端末・人・登録した順番が分かるものは入れない */
	function newMark() { const b = crypto.getRandomValues(new Uint8Array(12)); return { id: Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''), at: new Date().toISOString() }; }
	/** 保存データに残る値なので、作り方を変えると、前に付けた印と比べられなくなる */
	function hashText(s) {
		const one = (a, b) => {
			for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
			a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
			return (b >>> 0).toString(36) + (a >>> 0).toString(36);
		};
		return one(0xdeadbeef, 0x41c6ce57) + one(0x9e3779b9, 0x7f4a7c15);
	}
	/** 親の中身（本人と祖の衣装・因子）を短い字にしたもの。id・登録日・持ち主・セットは入れない。直したことのある親は、印を付ける前の中身（was）を返すので、直していない端末の同じ親と比べられる */
	function contentKey(doc, p) {
		if (p.mark && p.mark.was) return p.mark.was;
		const sorted = (o) => Object.keys(o || {}).sort().map((k) => [k, o[k]]);
		const own = (q) => (q.mark && q.mark.was ? q.mark.was.split('-')[0] : hashText(JSON.stringify([q.uma || null, q.blue || null, q.red || null, q.green == null ? null : q.green, sorted(q.skills), sorted(q.genes), sorted(q.sheet)])));
		return [p].concat((p.gp || []).map((g) => (g.link ? doc.parents.find((x) => x.id === g.link) || {} : g))).map(own).join('-');
	}
	/** 親を直す前に呼ぶ。印の日時を今にする（時計が戻っていても前より後にする）。印の無い親には、直す前の中身を控えて印を付ける */
	function touch(doc, p) {
		if (!p.mark) { p.mark = Object.assign(newMark(), { was: contentKey(doc, p) }); return; }
		p.mark = Object.assign({}, p.mark, { at: new Date(Math.max(Date.now(), (Date.parse(p.mark.at) || 0) + 1)).toISOString() });
	}
	/** 文書 from の親 id と同じ親の、文書 to での番号（印か中身が同じ親。同じ番号の親を先に見る）。いなければ null */
	function sameParentId(from, id, to) {
		const p = id && from.parents.find((x) => x.id === id);
		if (!p) return null;
		const key = contentKey(from, p), marked = (x) => !!(p.mark && x.mark && x.mark.id === p.mark.id), alike = (x) => contentKey(to, x) === key;
		const at = to.parents.find((x) => x.id === id && (marked(x) || alike(x))) || to.parents.find(marked) || to.parents.find(alike);
		return at ? at.id : null;
	}
	/* UmaStar の新しい画面で選んだ親A・親B（セットごとに1つの鍵。番号だけを持つ） */
	const PICK_PREFIX = 'uma-pc:umastar.par.';
	/**
	 * 文書を from から to に置き換えたあとに呼ぶ。UmaStar で選んだ親を、同じ親の新しい番号に付け替える。同じ親がいなければ、その親だけ外す。
	 * back は、戻すときに渡す前回の返り値（{ 鍵: [付け替える前, 付け替えた後] }）。そのあと選び直していない分は、付け替える前の値に戻す
	 */
	function followPicks(from, to, back) {
		const done = {};
		try {
			Object.keys(localStorage).filter((k) => k.startsWith(PICK_PREFIX)).forEach((k) => {
				const raw = localStorage.getItem(k), old = back && back[k];
				let v = null, next = raw;
				try { v = JSON.parse(raw); } catch (e) { return; }
				if (old && old[1] === raw) next = old[0];
				else if (v && typeof v === 'object' && (v.A || v.B)) {
					const A = sameParentId(from, v.A, to), b = sameParentId(from, v.B, to), B = b === A ? null : b;
					if (A !== (v.A || null) || B !== (v.B || null)) next = JSON.stringify(Object.assign({}, v, { A, B }, A || B ? {} : { basis: 'plan' }));
				}
				if (next === raw) return;
				localStorage.setItem(k, next);
				done[k] = [raw, next];
			});
		} catch (e) { /* 保存が使えないときは、覚えた選び方も無い */ }
		return done;
	}
	const GONE_MAX = 1000;
	function addGone(list, rec) { return (list || []).concat(rec).slice(-GONE_MAX); }
	/** 親を消す前に呼ぶ。消した記録を文書に足して返す */
	function bury(doc, p) {
		const rec = Object.assign(p.mark ? { id: p.mark.id } : {}, { key: contentKey(doc, p), at: new Date().toISOString() });
		doc.gone = addGone(doc.gone, rec);
		return rec;
	}

	/* ---------- 親を消す（紐づいている祖には中身を写してから消す） ---------- */
	function dependents(doc, id) { return doc.parents.filter((p) => (p.gp || []).some((g) => g.link === id)); }
	function removeParent(doc, id) {
		const deps = dependents(doc, id);
		const src = doc.parents.find((p) => p.id === id); if (!src) return { changed: [] };
		const changed = [];
		const keys = deps.map((p) => contentKey(doc, p));
		deps.forEach((p) => { p.gp = p.gp.map((g) => g.link === id ? Object.assign({ uma: src.uma, blue: src.blue, red: src.red, green: src.green, skills: src.skills, genes: src.genes }, src.sheet ? { sheet: src.sheet } : {}, src.read ? { read: src.read } : {}) : g); changed.push(p); });
		// 写しにすると中身の比べが変わる親（紐づけた先を直してあった）は、写す前の中身を控えておく
		deps.forEach((p, i) => { if (!p.mark && contentKey(doc, p) !== keys[i]) p.mark = Object.assign(newMark(), { was: keys[i] }); });
		doc.parents = doc.parents.filter((p) => p.id !== id);
		return { changed };
	}

	/* ---------- 直前の登録を取り消す。控え: { id, at, added:[親の id], before:[書き換えた親の前の形], lists:[{ key, prev }], settings:{cur,mode} }
	 * key は 'exam'・'norace'・'none' かレースのセットの id。prev が null の一覧は、その登録で作ったもの */
	const UNDO_KEY = 'undo';
	const UNDO_MAX_MS = 3 * 24 * 60 * 60 * 1000;
	/** ほかのタブの Deck へ「中身が変わった」を知らせる鍵（storage の知らせを受けて読み直す） */
	const REV_KEY = 'umaDeck:rev';
	function bumpRev() { try { localStorage.setItem(REV_KEY, Date.now().toString(36) + Math.random().toString(36).slice(2, 6)); } catch (e) { /* 知らせられなくても保存は済んでいる */ } }
	async function lastUndo() { const u = await store.getMeta(UNDO_KEY); return u && u.at > Date.now() - UNDO_MAX_MS ? u : null; }
	/** 直前の登録を取り消す。id を渡したときは、控えがその登録のものでなければ何もしない。取り消せたら true */
	async function undoLast(id) {
		const u = await lastUndo();
		if (!u || (id && u.id !== id)) return false;
		const loaded = await store.load(); const doc = assemble(loaded);
		const del = [], put = new Map();
		let builds;
		if (u.builds) {
			builds = doc.builds;
			if (u.builds.prev) builds.sets[u.builds.key] = u.builds.prev; else delete builds.sets[u.builds.key];
		}
		u.added.forEach((pid) => { const x = doc.parents.find((p) => p.id === pid); if (!x) return; bury(doc, x); removeParent(doc, pid).changed.forEach((p) => put.set(p.id, p)); del.push(pid); put.delete(pid); });
		u.before.forEach((old) => { const i = doc.parents.findIndex((p) => p.id === old.id); if (i < 0) return; const mark = doc.parents[i].mark || old.mark; doc.parents[i] = old; if (mark) { old.mark = mark; touch(doc, old); } put.set(old.id, old); });
		u.lists.forEach(({ key, prev }) => {
			if (key === 'exam' || key === 'norace' || key === 'none') { if (prev) doc[key] = prev; else delete doc[key]; return; }
			const i = doc.sets.findIndex((s) => s.id === key); if (i < 0) return;
			if (prev) doc.sets[i] = prev;
			else if (doc.parents.some((p) => (p.sets || []).includes(key))) { doc.sets[i].skills = {}; doc.sets[i].sends = 0; }
			else { doc.sets.splice(i, 1); delete doc.plans[key]; }
		});
		const settings = Object.assign({}, loaded.meta.settings || {}, u.settings || {});
		await store.commit({ put: [...put.values()], del, meta: Object.assign({ doc: docHead(doc), settings, [UNDO_KEY]: null }, builds ? { builds } : {}) });
		bumpRev();
		return true;
	}

	/* ---------- 読み取り要確認（「Deck (αテスト)に登録する」で登録した親＝check のある親だけ） ---------- */
	function checkReasons(p) {
		if (!p || !p.check) return [];
		const a = [];
		if (!p.uma || (p.gp || []).some((g) => g.link == null && !g.uma)) a.push('衣装が未定');
		if (p.check.blue && !p.blue) a.push('青の種類が読めなかった');
		if (p.check.red && !p.red) a.push('赤の種類が読めなかった');
		const n = Object.values(p.skills || {}).filter((v) => v < 0).length; if (n) a.push('★不明 ' + n);
		return a;
	}

	/* ---------- 見た目（テーマ） ---------- */
	function isDark(mode) { return mode === 'dark' || (mode !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); }
	function applyTheme(mode) { document.documentElement.setAttribute('data-theme', isDark(mode) ? 'dark' : 'light'); }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

	/* ---------- レース/周回セットの選択欄（Deck の見出しと登録の画面で共通。UmaStar の「レース」の欄と同じ形: デフォルト → レース指定なし／本育成編成なし → 一覧の行〔1行目＝日付＋名前、2行目＝条件〕） ---------- */
	function setListHtml(doc, cur, opts) {
		const o = opts || {};
		const cnt = (id) => doc.parents.reduce((n, p) => n + ((p.sets || []).includes(id) ? 1 : 0), 0);
		const nNone = doc.parents.filter(inNoneList).length; // 「デフォルト」に出る親の数
		const opt = (key, l1, l2, extra) => '<label class="ropt' + (key === cur ? ' on' : '') + '"><input type="radio" name="setpick" value="' + esc(key) + '"' + (key === cur ? ' checked' : '') + '><span class="rtx"><span class="l1">' + esc(l1) + '</span>' + (l2 ? '<span class="l2">' + esc(l2) + '</span>' : '') + '</span>' + (extra ? '<span class="rn">' + esc(extra) + '</span>' : '') + '</label>';
		let h = '<div class="rlist" role="radiogroup" aria-label="レース/周回セット">' + opt('none', 'デフォルト', '', o.counts ? '親' + nNone + '人' : '') + opt('norace', NORACE_NAME, '', o.counts ? '親' + cnt('norace') + '人' : '');
		activeRaces().forEach((r) => { const id = 'r:' + r.id; const has = doc.sets.some((s) => s.id === id); h += opt(id, (raceDateText(r) ? raceDateText(r) + ' ' : '') + r.name, raceShortText(r), o.counts ? (has ? '親' + cnt(id) + '人' : '親0人') : ''); });
		const arcs = ARC_ORDER.map((c) => doc.sets.find((s) => s.id === 'arc:' + c)).filter(Boolean);
		if (arcs.length && !o.noArc) { h += '<div class="rgh">終了レース</div>'; arcs.forEach((s) => { h += opt(s.id, ARC[s.cat], '', o.counts ? '親' + cnt(s.id) + '人' : ''); }); }
		return h + '</div>';
	}

	window.DeckAlpha = { VERSION: DECK_ALPHA_CORE_VERSION, D, SK, GENES, COS, UNIQ, RACES, BLUE, RED, DIST, STYLE, SURF, CAT, PHASE, GENE_KEY, ARC, ARC_ORDER, POS, skill, costume, fullName, charaName, shortName, uniqName, starText, blueText, redText,
		raceDateText, raceShortText, activeRaces, setCond, setName, setShort, newRaceSet, newArcSet, newNoneList, newNoRaceList, newExamList, inNoneList, inExamTable, wasRead, joinRead, newMark, contentKey, followPicks, touch, bury, defaultList, EFF: D.efficiency, sendsKind, addSend, oldOnly, archiveEnded, findSet, orderedSets, setListHtml,
		store, DEFAULT_SETTINGS, emptyDoc, assemble, makeModel, emptyPlan, planFull, planMatch, findPairs, recommendB, matchCandidates, UNDO_KEY, REV_KEY, bumpRev, lastUndo, undoLast, checkReasons, docHead, cleanBuilds, hasBuilds, mergeBuilds, buildExport, exportFileName, parseImport, migrate1to2, daysSince, dependents, removeParent, isDark, applyTheme, esc, setPos };
})();
