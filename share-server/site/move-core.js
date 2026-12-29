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
	const SKIP = /^(?:umaSkillDeck:(?:masterCache|extraCatalogCache)(?::fetchedAt)?|umaDeck:rev)$/;
	const REV_KEY = 'umaDeck:rev', USER_KEY = 'umaSkillDeck:userData';
	const MAX_CHARS = 12000000, MAX_PARENTS = 20000;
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
	async function collect() { return { format: FORMAT, v: V, savedAt: new Date().toISOString(), local: readLocal(), deck: await readDeck() }; }

	/** 受け取ったものを、知っている形だけに作り直して返す。だめなら { error } */
	function check(x) {
		if (!isObj(x) || x.format !== FORMAT) return { error: 'format' };
		if (typeof x.v !== 'number' || x.v > V) return { error: 'version' };
		if (!isObj(x.local) || !isObj(x.deck) || !Array.isArray(x.deck.parents) || !Array.isArray(x.deck.meta)) return { error: 'broken' };
		if (x.deck.parents.length > MAX_PARENTS) return { error: 'size' };
		const local = {}; let n = 0;
		for (const k of Object.keys(x.local)) { if (!movable(k)) continue; if (typeof x.local[k] !== 'string') return { error: 'broken' }; n += x.local[k].length; local[k] = x.local[k]; }
		if (n > MAX_CHARS) return { error: 'size' };
		if (!x.deck.parents.every((p) => isObj(p) && typeof p.id === 'string' && /^p\d+$/.test(p.id)) || !x.deck.meta.every((m) => isObj(m) && ['doc', 'settings', 'undo'].includes(m.key))) return { error: 'broken' };
		if (local[USER_KEY] !== undefined) { try { if (!isObj(JSON.parse(local[USER_KEY]))) return { error: 'broken' }; } catch (e) { return { error: 'broken' }; } }
		return { data: { format: FORMAT, v: V, savedAt: typeof x.savedAt === 'string' ? x.savedAt : null, local, deck: { parents: x.deck.parents, meta: x.deck.meta } } };
	}

	/** 画面に出す数。parents＝Deck の親、sets＝UmaStar のセット、any＝移すものが1つでもあるか、own＝利用者が作ったデータがあるか（設定だけなら false） */
	function summary(d) {
		let sets = 0, other = 0;
		try { const u = JSON.parse(d.local[USER_KEY] || 'null'); if (u) { sets = (u.templates || []).length; other = (u.records || []).length + (u.rosters || []).length + (u.customSkills || []).length; } } catch (e) { /* 壊れた値は数えない */ }
		const doc = (d.deck.meta.find((m) => m.key === 'doc') || {}).value || {};
		const deckSets = (doc.sets || []).length + ['none', 'exam', 'norace'].filter((k) => doc[k]).length;
		return { parents: d.deck.parents.length, sets, any: d.deck.parents.length + d.deck.meta.length + Object.keys(d.local).length > 0, own: d.deck.parents.length + sets + other + deckSets > 0 };
	}
	const sorted = (x) => Array.isArray(x) ? x.map(sorted) : isObj(x) ? Object.keys(x).sort().reduce((o, k) => { o[k] = sorted(x[k]); return o; }, {}) : x;
	const byKey = (k) => (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0);
	const canon = (d) => JSON.stringify(sorted({ local: d.local, p: d.deck.parents.slice().sort(byKey('id')), m: d.deck.meta.slice().sort(byKey('key')) }));
	const same = (a, b) => canon(a) === canon(b);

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
	/** 入れ替える。書いたあと読み直して一致を確かめ、だめなら元の中身に戻してから投げる */
	async function apply(d) {
		const before = await collect();
		await undoStore('readwrite', (s) => s.put(before, 'before'));
		try { await put(d); } catch (e) { await put(before); throw e; }
		try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* 使えない環境では何もしない */ }
	}
	async function undo() { const b = await undoStore('readonly', (s) => s.get('before')); if (!b) return false; await put(b); await undoStore('readwrite', (s) => s.delete('before')); return true; }

	global.UmaMove = { collect, check, summary, same, apply, undo, movable };
})(window);
