/* js/share-core.js — 共有コードの通信と、この端末の控え。js/share-config.js のあとに読む。
 * UmaStar・UmaExam の結合画像の画面（js/share-code.js）と Deck（コードで追加）が使う。場所（UMA_SHARE_API）が空なら何もしない。
 * 端末の控え: localStorage の umaShare:key（消すための鍵）と umaShare:list（この端末が出したコード）。
 */
(function () {
	'use strict';
	const SHARE_CORE_JS_VERSION = '2027-01-02l';
	const API = String(window.UMA_SHARE_API || '');
	const KEY_STORE = 'umaShare:key', LIST_STORE = 'umaShare:list';
	const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
	const UNDO_MS = 8000; // Deck の知らせ（元に戻す）が出ている間と同じ

	const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
	const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

	/** 端末の鍵。無ければ作って残す（残せなければ null＝消せないコードは出さない） */
	function deviceKey() {
		let k = read(KEY_STORE);
		if (typeof k === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(k)) return k;
		const bytes = crypto.getRandomValues(new Uint8Array(32));
		k = btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		return write(KEY_STORE, k) ? k : null;
	}
	const list = () => { const a = read(LIST_STORE); return Array.isArray(a) ? a.filter((x) => x && typeof x.code === 'string') : []; };
	const remember = (item) => write(LIST_STORE, [item].concat(list().filter((x) => x.code !== item.code)).slice(0, 100));
	const forget = (code) => write(LIST_STORE, list().filter((x) => x.code !== code));

	/** コードの入力を整える（小文字・空白・ハイフン）。8文字の形でなければ null */
	function normalize(s) {
		const c = String(s || '').normalize('NFKC').toUpperCase().replace(/[\s\-ー－]/g, '');
		return c.length === 8 && Array.from(c).every((ch) => ALPHABET.includes(ch)) ? c : null;
	}

	async function call(method, path, body, keepalive) {
		let res;
		try {
			res = await fetch(API + path, { method: method, cache: 'no-store', keepalive: !!keepalive, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
		} catch (e) { return { error: 'network' }; }
		let j = null;
		try { j = await res.json(); } catch (e) { /* 本文が JSON でない */ }
		if (res.ok && j) return j;
		if (j && j.error) return { error: j.error };
		return { error: res.status === 429 ? 'daily' : 'unavailable' }; // サーバーの手前で止まった 429 は、1日の上限として扱う
	}

	/** 親と祖の中身（{ p, gp }）を出す。戻り値 { code } か { error } */
	async function publish(data) {
		const key = deviceKey();
		if (!key) return { error: 'storage' };
		// 同じ中身には同じコードが返る。返事を待つあいだは削除を送らず、出し直したコードの削除はやめる
		const held = Array.from(pending.keys());
		held.forEach((c) => clearTimeout(pending.get(c).timer));
		const r = await call('POST', '', { v: 1, key: key, d: data });
		held.forEach((c) => { const p = pending.get(c); if (!p) return; if (c === r.code) pending.delete(c); else p.timer = setTimeout(() => send(c), UNDO_MS); });
		if (r.code) remember({ code: r.code, at: Date.now(), uma: data.p.uma, blue: data.p.blue, red: data.p.red });
		return r;
	}
	/** コードの中身。戻り値 { d: { p, gp } } か { error } */
	const open = (code) => call('GET', '/' + encodeURIComponent(code));

	/* ---------- 消す。「元に戻す」が出ている間は送らず、そのあとで送る（ページを離れるときは、その場で送る） ---------- */
	const pending = new Map(); // code → { timer, done }
	async function send(code) {
		const p = pending.get(code);
		if (!p) return;
		clearTimeout(p.timer);
		pending.delete(code);
		const r = await call('DELETE', '/' + encodeURIComponent(code), { key: deviceKey() }, true);
		const ok = !!r.deleted || r.error === 'notfound';
		if (ok) forget(code);
		if (p.done) p.done(ok);
	}
	function removeLater(code, done) {
		if (pending.has(code)) return;
		pending.set(code, { done: done, timer: setTimeout(() => send(code), UNDO_MS) });
	}
	/** 消すのをやめる。まだ送っていなければ true */
	function cancelRemove(code) {
		const p = pending.get(code);
		if (!p) return false;
		clearTimeout(p.timer);
		pending.delete(code);
		return true;
	}
	window.addEventListener('pagehide', () => { Array.from(pending.keys()).forEach(send); });

	/**
	 * 「Deck に登録する」の JSON の1人 → コードに入れる1人。衣装は緑（固有）の名前から決める（uniq: 固有スキル名 → 衣装 id）。
	 * 入れるのは 衣装・青赤緑の因子・白因子・遺伝子だけ（めろっぷの名前だけの行 sheet・画像の印は入れない）。
	 */
	function person(o, uniq) {
		const factor = (f) => (f && f[0] ? [f[0], f[1] > 0 ? f[1] : -1] : null);
		const stars = (m) => Object.fromEntries(Object.keys(m || {}).sort().map((k) => [k, m[k] > 0 ? Math.min(3, m[k]) : -1]));
		const green = o.green ? (o.green[1] > 0 ? Math.min(3, o.green[1]) : -1) : null;
		return { uma: o.uma || (o.green && o.green[0] && uniq.get(o.green[0])) || null, blue: factor(o.blue), red: factor(o.red), green: green, skills: stars(o.skills), genes: stars(o.genes) };
	}

	window.UmaShare = Object.freeze({ version: SHARE_CORE_JS_VERSION, enabled: !!API, UNDO_MS: UNDO_MS, normalize: normalize, publish: publish, open: open, list: list, removeLater: removeLater, cancelRemove: cancelRemove, person: person });
})();
