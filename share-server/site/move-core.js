/* move-core.js — 保存データの引き継ぎの中身（集める・確かめる・書き込む・元に戻す）。画面は持たない。
 * 旧サイトの案内ページと、新サイトの move.html の両方が同じものを使う。外部の読み込みなし。
 *
 * 移すもの: Deck (αテスト) の IndexedDB「uma-deck」と、このツール群の接頭辞を持つ localStorage。
 * 移さないもの: 公開データの控え（新サイトで取り直せる）・ほかのタブへの知らせの印・画像（uma-deck-images。3日で消える一時的なもの）。
 * 鍵の名前を1つずつ並べず接頭辞で選ぶのは、あとから増えた設定の鍵を移し忘れないため。 */
(function (global) {
	'use strict';
	const FORMAT = 'uma-move', V = 1;
	const DB = 'uma-deck', UNDO_DB = 'uma-move-undo';
	const PREFIX = /^(?:uma-|umaSkillDeck:|umaDeck:|umaShare:|umaCardEventInput:)/;
	const SKIP = /^(?:umaSkillDeck:(?:masterCache|extraCatalogCache)(?::fetchedAt)?|umaDeck:rev|uma-usage-last)$/;
	const REV_KEY = 'umaDeck:rev', USER_KEY = 'umaSkillDeck:userData';
	const MAX_CHARS = 12000000, MAX_PARENTS = 20000;
	const SHARE = /^umaShare:/, COLOR_KEY = 'uma-special-color-saved', DICT_KEY = 'uma-special-ocr-dict';
	// この端末で選んだもの（使い方の記録を送らない・新しい画面と前の画面のどちら）。引き継ぎで置き換えない
	const OWN_KEYS = ['uma-usage-off', 'uma-tools-ui'];
	const DRAFT_SET = 'umaSkillDeck:draftScope:', DRAFT_ROSTER = 'umaSkillDeck:draftRoster:';
	const movable = (k) => typeof k === 'string' && k.length < 200 && PREFIX.test(k) && !SKIP.test(k);
	const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

	/* ---------- IndexedDB ---------- */
	/** 版を指定せずに開く（製品側で版が上がっても開ける）。無いとき create が false なら作らずに null */
	function openDb(create) {
		return new Promise((res, rej) => {
			let made = true;
			const q = indexedDB.open(DB);
			q.onupgradeneeded = () => {
				if (!create) { made = false; q.transaction.abort(); return; }
				q.result.createObjectStore('parents', { keyPath: 'id' }); q.result.createObjectStore('meta', { keyPath: 'key' });
			};
			q.onsuccess = () => res(q.result);
			q.onerror = (e) => { if (!made) { e.preventDefault(); res(null); } else rej(q.error); };
			q.onblocked = () => rej(new Error('blocked'));
		});
	}
	async function readDeck() {
		const db = await openDb(false); if (!db) return { parents: [], meta: [] };
		try {
			if (!db.objectStoreNames.contains('parents') || !db.objectStoreNames.contains('meta')) return { parents: [], meta: [] };
			return await new Promise((res, rej) => {
				const t = db.transaction(['parents', 'meta'], 'readonly'), a = t.objectStore('parents').getAll(), b = t.objectStore('meta').getAll();
				t.oncomplete = () => res({ parents: a.result, meta: b.result }); t.onerror = t.onabort = () => rej(t.error);
			});
		} finally { db.close(); }
	}
	/** 全部を1つのトランザクションで入れ替える（途中で失敗したら何も変わらない） */
	async function writeDeck(deck) {
		if (!deck.parents.length && !deck.meta.length && !(await openDb(false).then((d) => { if (d) d.close(); return d; }))) return;
		const db = await openDb(true);
		try {
			await new Promise((res, rej) => {
				const t = db.transaction(['parents', 'meta'], 'readwrite'), p = t.objectStore('parents'), m = t.objectStore('meta');
				p.clear(); m.clear(); deck.parents.forEach((x) => p.put(x)); deck.meta.forEach((x) => m.put(x));
				t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error || new Error('abort'));
			});
		} finally { db.close(); }
	}

	/* ---------- localStorage ---------- */
	function readLocal() { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (movable(k)) o[k] = localStorage.getItem(k); } return o; }
	function writeLocal(o) { Object.keys(readLocal()).forEach((k) => localStorage.removeItem(k)); Object.keys(o).forEach((k) => localStorage.setItem(k, o[k])); }

	/* ---------- 集める・確かめる ---------- */
	/** rev は Deck を最後に保存した時刻（「最後に保存した日」を出すためだけ。引き継がない） */
	async function collect() { const rev = parseInt(localStorage.getItem(REV_KEY) || '', 36); return { format: FORMAT, v: V, savedAt: new Date().toISOString(), rev: rev > 0 ? rev : null, local: readLocal(), deck: await readDeck() }; }

	/* 中の形。画面が開けなくなる形（一覧でないもの・人でないもの）を書かない */
	const opt = (v, f) => v === undefined || v === null || f(v);
	const objs = (a, f) => Array.isArray(a) && a.every((x) => isObj(x) && (!f || f(x)));
	const strs = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string');
	const member = (g) => opt(g.skills, isObj) && opt(g.genes, isObj) && opt(g.link, (x) => typeof x === 'string');
	const parentOk = (p) => member(p) && opt(p.sets, strs) && opt(p.gp, (a) => objs(a, member)) && opt(p.tags, (t) => isObj(t) && opt(t.style, strs));
	const list = (s) => isObj(s) && opt(s.skills, isObj);
	/* 知っている項目（doc・settings）は中の形まで見る。知らない項目（製品にあとから増えた物）は、鍵と値が素直な形なら
	 * そのまま運ぶ（1つ増えただけで引き継ぎ全体が失敗しないように。画面は自分の知っている鍵しか読まない） */
	function metaOk(m) {
		if (!isObj(m) || typeof m.key !== 'string' || !m.key || m.key.length >= 100) return false;
		if (m.key !== 'doc') return opt(m.value, isObj);
		const d = m.value;
		return isObj(d) && opt(d.sets, (a) => objs(a, (s) => typeof s.id === 'string' && list(s))) && opt(d.plans, isObj) && opt(d.data, isObj) && opt(d.next, (n) => typeof n === 'number') && opt(d.none, list) && opt(d.exam, list) && opt(d.norace, list);
	}
	const userOk = (u) => isObj(u)
		&& opt(u.templates, (a) => objs(a, (t) => opt(t.skillIds, Array.isArray)))
		&& opt(u.records, (a) => objs(a, (r) => opt(r.skillIds, Array.isArray) && opt(r.candidates, (c) => objs(c)) && opt(r.cells, isObj)))
		&& opt(u.rosters, (a) => objs(a)) && opt(u.customSkills, (a) => objs(a));

	/* スキル・遺伝子の番号の形。合わない番号だけを除く（データの番号と、前に作れたスキルの番号 custom_… は全部この形に入る） */
	const skillId = (id) => typeof id === 'number' || (typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id));
	const tidyKeys = (o) => { if (isObj(o)) Object.keys(o).forEach((id) => { if (!skillId(id)) delete o[id]; }); };
	const tidyIds = (o, keys) => { if (isObj(o)) keys.forEach((k) => { if (Array.isArray(o[k]) && !o[k].every(skillId)) o[k] = o[k].filter(skillId); }); };
	/** 保存したセット・比較シート・下書きの番号。直す所が無ければ、元の文字列をそのまま返す */
	function tidyText(s, key) {
		let v; try { v = JSON.parse(s); } catch (e) { return s; }
		if (!isObj(v)) return s;
		const before = JSON.stringify(v), ids = ['skillIds', 'keepCircleIds'];
		if (key === USER_KEY) {
			[].concat(v.templates || [], v.records || []).forEach((t) => tidyIds(t, ids));
			if (Array.isArray(v.customSkills)) v.customSkills = v.customSkills.filter((c) => skillId(c.customId));
		} else tidyIds(v, ids);
		const after = JSON.stringify(v);
		return after === before ? s : after;
	}
	function tidyMeta(m) {
		if (!isObj(m.value)) return;
		if (m.key === 'doc') [m.value.none, m.value.exam, m.value.norace].concat(m.value.sets || []).forEach((s) => { if (s) tidyKeys(s.skills); });
		if (m.key === 'settings') { tidyIds(m.value, ['supOff', 'supPin']); tidyIds(m.value.sup, ['skills']); }
	}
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

	/** 受け取ったものを、知っている形だけに作り直して返す。だめなら { error } */
	function check(x) {
		if (!isObj(x) || x.format !== FORMAT) return { error: 'format' };
		if (typeof x.v !== 'number' || x.v > V) return { error: 'version' };
		if (!isObj(x.local) || !isObj(x.deck) || !Array.isArray(x.deck.parents) || !Array.isArray(x.deck.meta)) return { error: 'broken' };
		if (x.deck.parents.length > MAX_PARENTS) return { error: 'size' };
		const local = {}; let n = 0;
		for (const k of Object.keys(x.local)) { if (!movable(k)) continue; if (typeof x.local[k] !== 'string') return { error: 'broken' }; n += x.local[k].length; local[k] = x.local[k]; }
		if (n > MAX_CHARS) return { error: 'size' };
		if (!x.deck.parents.every((p) => isObj(p) && typeof p.id === 'string' && /^p\d+$/.test(p.id) && parentOk(p)) || !x.deck.meta.every(metaOk)) return { error: 'broken' };
		if (local[USER_KEY] !== undefined) { try { if (!userOk(JSON.parse(local[USER_KEY]))) return { error: 'broken' }; } catch (e) { return { error: 'broken' }; } }
		x.deck.parents.forEach(tidyParent); x.deck.meta.forEach(tidyMeta);
		Object.keys(local).forEach((k) => { if (k === USER_KEY || k.startsWith(DRAFT_SET)) local[k] = tidyText(local[k], k); });
		return { data: { format: FORMAT, v: V, savedAt: typeof x.savedAt === 'string' ? x.savedAt : null, rev: typeof x.rev === 'number' && x.rev > 0 ? x.rev : null, local, deck: { parents: x.deck.parents, meta: x.deck.meta } } };
	}

	const parsed = (s, d) => { try { return JSON.parse(s) || d; } catch (e) { return d; } };
	/** 最後に保存した時刻（ミリ秒）。分からなければ 0 */
	function lastSaved(d) {
		const u = parsed(d.local[USER_KEY], {}), codes = parsed(d.local['umaShare:list'], []);
		const times = [d.rev || 0].concat(d.deck.parents.map((p) => Date.parse(p.date + 'T00:00:00') || 0),
			[].concat(u.templates || [], u.records || [], u.rosters || []).map((x) => Date.parse(x && x.updatedAt) || 0),
			Array.isArray(codes) ? codes.map((c) => +(c && c.at) || 0) : []);
		return times.reduce((a, b) => Math.max(a, b), 0);
	}

	/* 編成の下書きで、利用者が触ると持つ項目（uma-skill-deck-core.js の rosterHasContent と同じ） */
	const ROSTER_MADE = ['pt', 'eventChoices', 'skillFilter', 'offSkillIds', 'evolutionChoices', 'keepCircleIds', 'resultPicks', 'acquirePicks', 'outsideCardExcluded', 'outsideSkillExcluded', 'race', 'noPlan', 'outsideOptions', 'noPlanFactor'];
	/** 中身のある下書き（保存していないセットと編成）の鍵 */
	function drafts(local) {
		return Object.keys(local).filter((k) => {
			const v = parsed(local[k], {});
			if (k.startsWith(DRAFT_SET)) return !!((v.skillIds || []).length || v.name);
			if (k.startsWith(DRAFT_ROSTER)) return !!(v.umaId || v.name || (v.cardIds || []).some(Boolean) || ROSTER_MADE.some((x) => v[x] !== undefined && v[x] !== null));
			return false;
		});
	}

	/** 利用者が書いた読み替えの辞書（UmaStar）。空なら '' */
	const dict = (d) => String(d.local[DICT_KEY] || '').trim();

	/** 画面に出す数。parents＝Deck の親、sets＝UmaStar のセット、any＝移すものが1つでもあるか、own＝利用者が作ったデータがあるか（設定だけなら false） */
	function summary(d) {
		let sets = 0, other = 0;
		try { const u = JSON.parse(d.local[USER_KEY] || 'null'); if (u) { sets = (u.templates || []).length; other = (u.records || []).length + (u.rosters || []).length + (u.customSkills || []).length; } } catch (e) { /* 壊れた値は数えない */ }
		const doc = (d.deck.meta.find((m) => m.key === 'doc') || {}).value || {};
		const builds = (d.deck.meta.find((m) => m.key === 'builds') || {}).value || {}; // サポカの編成
		const deckSets = (doc.sets || []).length + ['none', 'exam', 'norace'].filter((k) => doc[k]).length + Object.keys(builds.sets || {}).length + (builds.exam ? 1 : 0);
		// 出した共有コードと、結合画像に付けて保存した色と、読み替えの辞書も、利用者が作ったデータ
		const codes = parsed(d.local['umaShare:list'], []), colors = (parsed(d.local[COLOR_KEY], {}).list) || [];
		const made = (Array.isArray(codes) ? codes.length : 0) + (Array.isArray(colors) ? colors.length : 0);
		return { parents: d.deck.parents.length, sets, saved: lastSaved(d), any: d.deck.parents.length + d.deck.meta.length + Object.keys(d.local).length > 0, own: d.deck.parents.length + sets + other + deckSets + made + drafts(d.local).length + (dict(d) ? 1 : 0) > 0 };
	}
	const sorted = (x) => Array.isArray(x) ? x.map(sorted) : isObj(x) ? Object.keys(x).sort().reduce((o, k) => { o[k] = sorted(x[k]); return o; }, {}) : x;
	const byKey = (k) => (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);
	const canon = (d) => JSON.stringify(sorted({ local: d.local, p: d.deck.parents.slice().sort(byKey('id')), m: d.deck.meta.slice().sort(byKey('key')) }));
	const same = (a, b) => canon(a) === canon(b);
	const text = (x) => JSON.stringify(sorted(x));
	/* 利用者が作ったものだけを文にする（見た目の設定などが変わっても、同じとみなす） */
	function madeLocal(d) {
		const u = parsed(d.local[USER_KEY], {});
		return text([u.templates || [], u.records || [], u.rosters || [], u.customSkills || [], d.local['umaShare:list'] || null, d.local[COLOR_KEY] || null, drafts(d.local).sort().map((k) => [k, d.local[k]])].concat(dict(d) ? [dict(d)] : []));
	}
	const madeDeck = (d) => text([d.deck.parents.slice().sort(byKey('id')), d.deck.meta.filter((m) => m.key === 'doc' || m.key === 'builds').sort(byKey('key'))]);
	const made = (d) => madeDeck(d) + madeLocal(d);
	/** 書きかけか。親（IndexedDB）と localStorage の片方ずつが、書く前か書く後のどちらかと同じ */
	const half = (cur, w) => !!w && [w.from, w.to].some((x) => madeDeck(x) === madeDeck(cur)) && [w.from, w.to].some((x) => madeLocal(x) === madeLocal(cur));

	/* ---------- 書き込む・元に戻す ---------- */
	function undoStore(mode, fn) {
		return new Promise((res, rej) => {
			const q = indexedDB.open(UNDO_DB, 1);
			q.onupgradeneeded = () => q.result.createObjectStore('one');
			q.onerror = () => rej(q.error);
			q.onsuccess = () => { const db = q.result, t = db.transaction('one', mode), r = fn(t.objectStore('one')); t.oncomplete = () => { db.close(); res(r && r.result); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; };
		});
	}
	async function put(d) {
		await writeDeck(d.deck); writeLocal(d.local);
		const now = await collect(); if (!same(now, d)) throw new Error('verify');
		try { localStorage.setItem(REV_KEY, Date.now().toString(36)); } catch (e) { /* ほかのタブへの知らせだけ */ }
	}
	/** 共有コードの控え（出したコードと、消すための鍵）は、こちらにあれば入れ替えない。鍵が変わると、出したコードを消せなくなる。
	 * OWN_KEYS も、こちらにあれば残す */
	function keepShare(d, cur) {
		const hasKey = cur.local['umaShare:key'] !== undefined, local = {};
		Object.keys(d.local).forEach((k) => { if (!(hasKey && SHARE.test(k))) local[k] = d.local[k]; });
		Object.keys(cur.local).forEach((k) => { if (SHARE.test(k) || OWN_KEYS.includes(k)) local[k] = cur.local[k]; });
		return Object.assign({}, d, { local });
	}
	const get = (k) => undoStore('readonly', (s) => s.get(k));
	const set = (k, v) => undoStore('readwrite', (s) => s.put(v, k));
	const del = (k) => undoStore('readwrite', (s) => s.delete(k));
	/** 入れ替える。書いたあと読み直して一致を確かめ、だめなら元の中身に戻してから投げる。
	 * swap は「元に戻す」。控えは書き終えてから入れ替える（途中で閉じられても、戻す先が残る） */
	async function apply(d, swap) {
		const before = await collect(), to = keepShare(d, before);
		if (!swap) {
			const old = await get('before'), wrote = await get('writing'), last = await get('applied');
			// 控えを残すのは、今の中身が書きかけのときと、前に引き継いだまま何も足していないとき
			if (!(old && summary(old).own && (half(before, wrote) || made(before) === last))) await set('before', before);
		}
		await set('writing', { from: before, to });
		try { await put(to); } catch (e) { await put(before); await del('writing'); throw e; }
		if (swap) { await set('before', Object.assign({}, before, { moved: !d.moved })); await del('applied'); } else await set('applied', made(to));
		await del('writing');
		try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* 使えない環境では何もしない */ }
	}
	/** 控え（入れ替える前の中身）。利用者が作ったデータが無ければ null。moved … 「元に戻す」で入れ替わった、引き継いだ後の中身か */
	async function backup() { const b = await get('before'); return b && summary(b).own ? b : null; }
	/** 控えに戻す。戻す前の中身を新しい控えにするので、もう一度押せば行き来できる（後から足した分が消えない） */
	async function undo() { const b = await get('before'); if (!b) return false; await apply(b, true); return true; }

	global.UmaMove = { collect, check, summary, same, apply, undo, backup, keepShare, movable };
})(window);
