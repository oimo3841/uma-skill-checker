/* js/deck-alpha-send.js — Deck (αテスト) への登録の処理。画面の部品は持たない。
 * UmaStar・UmaExam の結果の画面（js/deck-alpha-send-ui.js から。確認の画面を開かずに登録する）と、登録の画面（js/deck-alpha-register.js）の両方が使う。
 * js/deck-alpha-data.js → js/deck-alpha-core.js のあとに読む。送る JSON の形は js/deck-alpha-register.js の冒頭。
 */
(function () {
	'use strict';
	const DECK_ALPHA_SEND_JS_VERSION = '2027-01-02q';
	const K = window.DeckAlpha;
	const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

	/* ---------- 送られたデータ。形が崩れていれば null ---------- */
	function parse(j) {
		if (!j || j.format !== 'uma-deck-send' || !Array.isArray(j.persons) || !j.persons.length) return null;
		const pair = (a) => (Array.isArray(a) && a.length === 2 ? [a[0] == null ? null : String(a[0]), typeof a[1] === 'number' ? a[1] : -1] : null);
		const stars = (o) => { const r = {}; if (o && typeof o === 'object') Object.keys(o).forEach((k) => { if (typeof o[k] === 'number') r[k] = o[k]; }); return r; };
		const img = (a) => (a && typeof a === 'object' && typeof a.slot === 'string' && typeof a.token === 'string' ? { slot: a.slot, token: a.token } : null);
		const read = (r) => (r && typeof r === 'object' && typeof r.ids === 'string' && r.ids ? Object.assign({ v: 1, ids: r.ids }, r.sheet ? { sheet: true } : {}) : null);
		const person = (o) => ({ uma: o && o.uma && K.costume(o.uma) ? o.uma : null, green: pair(o && o.green), greenCands: o && Array.isArray(o.greenCands) && o.greenCands.length ? o.greenCands.map(String) : null,
			blue: pair(o && o.blue), red: pair(o && o.red), skills: stars(o && o.skills), genes: stars(o && o.genes), sheet: stars(o && o.sheet), read: read(o && o.read), img: img(o && o.img) });
		const persons = j.persons.slice(0, 3).map(person);
		if (persons.length === 3) persons[0].gpUma = persons.slice(1).map((p) => p.uma || (p.green && p.green[0] && K.UNIQ.get(p.green[0])) || null);
		return { from: j.from === 'exam' ? 'exam' : 'star', race: j.race || null, noPlan: j.noPlan === true, style: j.style || null, send: Array.isArray(j.send) ? j.send.map(String) : [], owner: j.owner, sentAt: j.sentAt || null, persons, build: parseBuild(j.build) };
	}
	/** UmaStar のサポカの編成。無い（前の版の UmaStar）ときは undefined で、今ある編成は変えない */
	function parseBuild(b) {
		if (!b || typeof b !== 'object') return undefined;
		const ids = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x) : []);
		return { uma: typeof b.uma === 'string' && b.uma ? b.uma : null, own: ids(b.own).slice(0, 6), fac: ids(b.fac).slice(0, 6) };
	}

	/* ---------- 最初の選び方（登録の画面の初期値と同じ） ---------- */
	function prepPerson(doc, o, i) {
		// 白スキルと遺伝子の一覧は既定で開く
		const p = { role: K.POS[i], sheet: o.sheet, read: o.read, gpUma: o.gpUma, uma: o.uma, greenStar: o.green ? o.green[1] : null, greenCands: o.greenCands, blue: o.blue ? o.blue.slice() : null, red: o.red ? o.red.slice() : null, skills: Object.assign({}, o.skills), genes: Object.assign({}, o.genes), open: { sk: true }, link: null, linkMode: null, cands: [] };
		if (!p.uma && o.green && o.green[0]) p.uma = K.UNIQ.get(o.green[0]) || null;
		// 読めなかった・★不明の青赤緑は、最初から直す形で開いておく（衣装が決められない緑は、候補を並べるので開かない）。
		// 読んでいない青赤（null）は閉じたまま
		['blue', 'red'].forEach((k) => { if (p[k] && (!p[k][0] || p[k][1] < 0)) p.open[k] = true; });
		if (p.uma && p.greenStar != null && p.greenStar < 0) p.open.green = true;
		refreshCands(doc, p); // 親Aにも「登録済みの〇〇と同一」を出す
		return p;
	}
	/** 親と祖の候補（同じ衣装の登録済みの親）を引き直す。全部同じ親がいれば先頭（いちばん新しく登録した親）を「同一」を選んだ状態にする（まだ選んでいないときだけ） */
	function refreshCands(doc, p) {
		p.cands = K.matchCandidates(doc, p);
		if (p.link && !p.cands.some((c) => c.p.id === p.link)) { p.link = null; p.linkMode = null; }
		if (!p.linkMode) { const ex = p.cands.find((c) => c.exact); if (ex) { p.link = ex.p.id; p.linkMode = 'auto'; } }
	}
	/** 送り先・脚質の札・持ち主の初期値（UmaStar で今選んでいるレース。一覧に無ければ「デフォルト」。noPlan なら「レース指定なし／本育成編成なし」） */
	function defaults(ocr) {
		const live = K.activeRaces();
		return {
			scope: ocr.persons.length >= 3 ? 'fam' : 'one',
			owner: ocr.owner === 'friend' ? 'friend' : 'self',
			setKey: ocr.from === 'exam' ? 'exam' : ocr.noPlan ? 'norace' : ocr.race && live.some((r) => r.id === ocr.race) ? 'r:' + ocr.race : 'none',
			styles: ocr.style && K.STYLE[ocr.style] ? [ocr.style] : [],
		};
	}

	/** 読み取りの値を登録済みの人に足す（★不明で、分かっている★を消さない。読めなかった因子は今の値のまま） */
	function mergeMember(q, m) {
		const up = (cur, add) => { const r = Object.assign({}, cur); Object.keys(add || {}).forEach((k) => { if (!(add[k] < 0 && r[k] > 0)) r[k] = add[k]; }); return r; };
		q.skills = up(q.skills, m.skills); q.genes = up(q.genes, m.genes); if (m.sheet) q.sheet = up(q.sheet, m.sheet); // 前の版の UmaStar からは sheet が無い（空を足さない）
		if (m.read) q.read = K.joinRead(q.read, m.read);
		// 青・赤: 同じ名前で★が不明なら、分かっている★を残す
		const fac = (cur, add) => (add ? (cur && cur[0] === add[0] && !(add[1] > 0) ? cur : add) : cur);
		q.blue = fac(q.blue, m.blue); q.red = fac(q.red, m.red);
		if (m.green != null && (m.green >= 0 || q.green == null)) q.green = m.green;
	}

	/** 登録済みの人に無いものだけを足す（分かっている値は変えない）。変わったら true */
	function fillMember(q, m) {
		const before = JSON.stringify(q);
		const fill = (cur, add) => { const r = Object.assign({}, cur); Object.keys(add || {}).forEach((k) => { if (!(k in r) || (r[k] < 0 && add[k] > 0)) r[k] = add[k]; }); return r; };
		q.skills = fill(q.skills, m.skills); q.genes = fill(q.genes, m.genes);
		if (m.sheet) q.sheet = fill(q.sheet, m.sheet);
		if (m.read) q.read = K.joinRead(q.read, m.read);
		return JSON.stringify(q) !== before;
	}

	/* ---------- 登録 ----------
	 * o = { doc, settings, ocr, scope, setKey, styles, owner, persons, check }。doc は書く直前に読んだもの。
	 * 親の書き込み・一覧・設定・取り消しの控えを1つのトランザクションで書く。失敗したら例外を出し、保存は何も変わらない。 */
	async function apply(o) {
		const doc = o.doc, settings = o.settings, ocr = o.ocr, exam = ocr.from === 'exam';
		const ps = o.scope === 'fam' ? o.persons : o.persons.slice(0, 1); const main = ps[0];
		const undo = { id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), added: [], before: [], lists: [], settings: { cur: settings.cur || 'none', mode: settings.mode || 'star' } };
		const keep = (key, cur) => undo.lists.push({ key, prev: clone(cur) || null });
		// レースのセット（無ければ作る）へ、②のスキルの一覧（前の一覧と OR）を入れる。脚質はセットに記録しない
		let set = null;
		if (exam) { keep('exam', doc.exam); if (!doc.exam) doc.exam = K.newExamList(); if (ocr.send.length) K.addSend(doc.exam, ocr.send); set = doc.exam; }
		// 「レース指定なし／本育成編成なし」は独立したまとまりへ（一覧の入れ方は「デフォルト」と同じ。空の一覧では作らない）
		else if (o.setKey === 'norace') { if (ocr.send.length) { keep('norace', doc.norace); if (!doc.norace) doc.norace = K.newNoRaceList(); K.addSend(doc.norace, ocr.send); } set = K.findSet(doc, 'norace'); }
		else if (o.setKey !== 'none') { set = doc.sets.find((x) => x.id === o.setKey); keep(o.setKey, set); if (!set) { set = K.newRaceSet(K.RACES.get(o.setKey.slice(2))); doc.sets.push(set); } if (ocr.send.length) K.addSend(set, ocr.send); }
		// 「デフォルト」へ送るときは、②の一覧を「デフォルト」の一覧へ（前の一覧と OR・送りの回の数え方はレースのセットと同じ）。空の一覧では作らない
		else if (ocr.send.length) { keep('none', doc.none); if (!doc.none) doc.none = K.newNoneList(); K.addSend(doc.none, ocr.send); }
		const today = new Date(); const date = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
		const no = doc.parents.filter((p) => p.date === date).length + 1;
		const member = (p) => Object.assign({ uma: p.uma, blue: p.blue && p.blue[0] ? p.blue : null, red: p.red && p.red[0] ? p.red : null, green: p.greenStar, skills: p.skills, genes: p.genes }, exam || p.read ? { sheet: p.sheet } : {}, p.read ? { read: p.read } : {});
		// 祖を登録済みの親と同一にしたとき、その親に無いもの（前は読んでいなかった因子など）は足す
		const filled = [];
		if (o.scope === 'fam') ps.slice(1).forEach((p) => {
			const q = p.link && p.read && p.link !== main.link ? doc.parents.find((x) => x.id === p.link) : null;
			if (!q || p.linkMode !== 'auto') return;
			const prev = clone(q);
			if (!fillMember(clone(q), member(p))) return;
			K.touch(doc, q); fillMember(q, member(p));
			if (!filled.includes(q)) { filled.push(q); undo.before.push(prev); }
		});
		const gp = o.scope === 'fam' ? ps.slice(1).map((p) => (p.link ? { link: p.link } : member(p))) : [];
		let parent;
		// 親Aを登録済みの親と「同一」にしたときは、新しい親を作らず、その親に足す（読み取りの値で上書き・送り先のセットに入る）
		if (main.link) {
			parent = doc.parents.find((x) => x.id === main.link);
			undo.before.push(clone(parent));
			K.touch(doc, parent);
			mergeMember(parent, member(main));
			if (gp.length) parent.gp = gp.map((g) => { if (g.link) return g; const e = (parent.gp || []).find((x) => !x.link && x.uma && x.uma === g.uma); if (!e) return g; const c = clone(e); mergeMember(c, g); return c; });
			const qs = parent.sets || (parent.sets = []); if (set && !qs.includes(set.id)) qs.push(set.id);
			if (exam) settings.mode = 'exam';
			else {
				// UmaStar から送ったので、技能試験だけの親だったなら「デフォルト」にも出す（技能試験の表には sets の 'exam' で残る）
				if (parent.from === 'exam') delete parent.from;
				// 画面で選んだ脚質の札は親の札に足す（前の札は消さない）
				parent.tags = { style: [...new Set(((parent.tags && parent.tags.style) || []).concat(o.styles))] };
				settings.cur = set ? set.id : 'none'; settings.mode = 'star';
			}
		} else {
			const id = 'p' + doc.next; doc.next++;
			parent = Object.assign({ id, date, no, owner: o.owner, sets: set ? [set.id] : [], tags: { style: o.styles.slice() }, gp }, member(main), { mark: K.newMark() });
			// 画面で確かめずに登録した親の印（画像にあったのに種類が読めなかった青赤を覚える）
			if (o.check) parent.check = Object.assign({}, main.blue && !main.blue[0] ? { blue: true } : {}, main.red && !main.red[0] ? { red: true } : {});
			// Deck を開いたときに、送り先のセットを選んだ状態にする
			if (exam) { parent.from = 'exam'; settings.mode = 'exam'; } // UmaExam から登録した親は「デフォルト」に出さない。開いたときは UmaExam 用の表
			else { if (o.setKey === 'norace') parent.from = 'norace'; /* 「レース指定なし／本育成編成なし」から登録した印（「デフォルト」にも出す） */ settings.cur = set ? set.id : 'none'; settings.mode = 'star'; }
			doc.parents.push(parent);
			undo.added.push(id);
		}
		// サポカの編成は、送り先のセットごとに上書きする（3つとも空で届いたら、そのセットの分を消す）。技能試験の編成は Deck で作る
		let builds;
		if (!exam && ocr.build) {
			builds = doc.builds || K.cleanBuilds();
			const key = set ? set.id : o.setKey;
			undo.builds = { key, prev: clone(builds.sets[key]) || null };
			const next = K.cleanBuilds({ sets: { [key]: ocr.build } }).sets[key];
			if (next) builds.sets[key] = next; else delete builds.sets[key];
		}
		await K.store.commit({ put: [parent].concat(filled), meta: Object.assign({ doc: K.docHead(doc), settings, [K.UNDO_KEY]: undo }, builds ? { builds } : {}) });
		K.bumpRev();
		return { parent, merged: !!main.link, no: parent.no, date: parent.date, gp: gp.length, set, undoId: undo.id };
	}

	/** 保存の最新を読む（終了したレースは先に付け替える） */
	async function loadDoc() {
		const loaded = await K.store.load();
		const doc = K.assemble(loaded);
		const ar = K.archiveEnded(doc);
		if (ar.moved.length) await K.store.commit({ put: ar.changed, meta: Object.assign({ doc: K.docHead(doc) }, ar.builds ? { builds: doc.builds } : {}) });
		return { doc, settings: Object.assign({}, K.DEFAULT_SETTINGS, loaded.meta.settings || {}) };
	}
	/** 確かめの画面を出さずに、そのまま登録する（結果の画面の「Deck (αテスト)に登録する」）。
	 *  戻り値は帯に出すもの。persons は親A（と祖A1・祖A2）の衣装の id（未定は null）。紐づけた祖は登録済みの親の衣装 */
	async function register(json) {
		const ocr = parse(json);
		if (!ocr) throw new Error('send format');
		const { doc, settings } = await loadDoc();
		const d = defaults(ocr);
		const persons = ocr.persons.map((o, i) => prepPerson(doc, o, i));
		// 衣装が決まらず白スキルも無い人は、「全部同じ」とは言えないので紐づけない
		persons.forEach((p) => { if (!p.uma && !Object.keys(p.skills).length) { p.link = null; p.linkMode = 'none'; } });
		const r = await apply(Object.assign({ doc, settings, ocr, persons, check: true }, d));
		const gp = d.scope === 'fam' ? (r.parent.gp || []).map((g) => (g.link ? ((doc.parents.find((x) => x.id === g.link) || {}).uma || null) : g.uma || null)) : [];
		return { parentId: r.parent.id, mark: r.parent.mark ? r.parent.mark.id : null, undoId: r.undoId, merged: r.merged, owner: r.parent.owner, persons: [r.parent.uma || null].concat(gp) };
	}
	/** 持ち主を変える（帯の「自分｜フレンド」）。mark は register が返した印。データが置き換わって、同じ番号が別の親になっていたら変えない */
	async function setOwner(parentId, owner, mark) {
		const { doc } = await loadDoc();
		const p = doc.parents.find((x) => x.id === parentId);
		if (!p || (mark && !(p.mark && p.mark.id === mark))) return false;
		K.touch(doc, p);
		p.owner = owner;
		await K.store.putParents([p]);
		K.bumpRev();
		return true;
	}

	window.UmaDeckSend = { VERSION: DECK_ALPHA_SEND_JS_VERSION, parse, prepPerson, refreshCands, defaults, mergeMember, apply, register, setOwner, loadDoc };
})();
