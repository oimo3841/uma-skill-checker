// 親の短いコード: 出す（POST /api/p）・開く（GET /api/p/コード）・消す（DELETE /api/p/コード）と、期限切れの掃除。
// 保存するのは、コード・中身・期限の日・「消すための鍵」を混ぜたハッシュだけ。接続元の番号は保存しない（回数の制限に渡すだけ）。
import { canonical } from './validate.js';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32文字（0 O 1 I を除く）
const CODE = new RegExp('^[' + ALPHABET + ']{8}$');
const KEY = /^[A-Za-z0-9_-]{32,64}$/; // 端末が作る無作為な文字列
export const TTL = 92;   // 最後に開かれてから、少なくともこの日数は残す（3か月は最長92日）
export const SLACK = 7;  // 期限の書き直しは、1つのコードにつき7日に1回まで
export const MAX_BODY = 8000;
const SCHEMA = [
	'CREATE TABLE IF NOT EXISTS share (code TEXT NOT NULL UNIQUE, own TEXT NOT NULL UNIQUE, body TEXT NOT NULL, exp INTEGER NOT NULL)', // WITHOUT ROWID は、1KB前後の行だと1件で約4.8KB使う（実測）ので付けない
	'CREATE INDEX IF NOT EXISTS share_exp ON share (exp)',
	'CREATE TABLE IF NOT EXISTS share_day (day INTEGER PRIMARY KEY, n INTEGER NOT NULL)',
	// 預かっている件数の合計（数え直すと全部の行を読むので、1行に持つ）
	'CREATE TABLE IF NOT EXISTS share_total (id INTEGER PRIMARY KEY, n INTEGER NOT NULL)',
	'CREATE TRIGGER IF NOT EXISTS share_in AFTER INSERT ON share BEGIN UPDATE share_total SET n = n + 1 WHERE id = 1; END',
	'CREATE TRIGGER IF NOT EXISTS share_out AFTER DELETE ON share BEGIN UPDATE share_total SET n = n - 1 WHERE id = 1; END',
	'INSERT OR IGNORE INTO share_total (id, n) SELECT 1, count(*) FROM share',
	// 毎日の仕事が最後に動いた時刻（集計の画面に出す）
	'CREATE TABLE IF NOT EXISTS job (name TEXT PRIMARY KEY, at INTEGER NOT NULL)',
];

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
const fail = (error, status) => json({ error }, status);
const dayOf = (now) => Math.floor(now / 864e5); // 世界標準時の日（切り替わりは日本時間の午前9時）
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((x) => ALPHABET[x & 31]).join('');

/** 表がまだ無いときだけ作って、もう一度実行する */
async function db(env, run) {
	try { return await run(); } catch (e) {
		if (!/no such table/i.test(String(e))) throw e;
		for (const q of SCHEMA) await env.DB.prepare(q).run();
		return run();
	}
}
const first = (env, sql, ...args) => db(env, () => env.DB.prepare(sql).bind(...args).first());
const run = (env, sql, ...args) => db(env, () => env.DB.prepare(sql).bind(...args).run());

/** 同じ知らせは、1つの動作中の Worker で10分に1回だけ残す（D1 の上限のときに、記録が同じ行で埋まらないように） */
const warned = new Map();
export function warn(tag, e) {
	if (Date.now() - (warned.get(tag) || 0) < 600000) return;
	warned.set(tag, Date.now()); console.warn(tag, String(e));
}

/** 回数の制限（Cloudflare の機能。1分あたり・拠点ごとの目安）。設定が無いとき・壊れたときは通す */
export async function busy(limiter, req) {
	if (!limiter) return false;
	const ip = req.headers.get('cf-connecting-ip') || '';
	const key = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; // IPv6 は先頭の4区切りで1つの接続元
	try { return !(await limiter.limit({ key })).success; } catch { return false; }
}

/** 本文を上限まで読む。超えたら null */
async function readBody(req) {
	if (+(req.headers.get('content-length') || 0) > MAX_BODY) return null;
	if (!req.body) return '';
	const reader = req.body.getReader(), parts = []; let size = 0;
	for (;;) {
		const { done, value } = await reader.read(); if (done) break;
		size += value.length; if (size > MAX_BODY) { await reader.cancel(); return null; }
		parts.push(value);
	}
	return new Blob(parts).text();
}

/** 期限を延ばす（残りが TTL を切ったときだけ書く）。書けなくても、開く・出すは成功させる */
async function extend(env, code, exp, today) {
	if (exp >= today + TTL) return;
	try { await run(env, 'UPDATE share SET exp = ?1 WHERE code = ?2', today + TTL + SLACK, code); } catch (e) { warn('extend', e); }
}

async function publish(env, key, body, today) {
	const own = await sha(key + '\n' + body);
	const same = () => first(env, 'SELECT code, exp FROM share WHERE own = ?1', own);
	const had = await same(); // 同じ端末が同じ中身を出したら、同じコード（1日の数には入れない）
	if (had) { await extend(env, had.code, had.exp, today); return json({ code: had.code }); }
	const total = await db(env, () => env.DB.prepare('SELECT n FROM share_total WHERE id = 1').all());
	// 置き場がいっぱいになる前に、新しく出すのを止める（開く・消すは動く）。大きさは D1 が返す値を見る
	if (total.results[0].n >= Number(env.SHARE_TOTAL ?? 100000) || (total.meta.size_after || 0) >= Number(env.SHARE_MAX_BYTES ?? 400e6)) return fail('full', 429);
	const cap = Number(env.SHARE_DAILY ?? 2000);
	const counted = cap > 0 && await first(env, 'INSERT INTO share_day (day, n) VALUES (?1, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1 WHERE n < ?2 RETURNING n', today, cap);
	if (!counted) return fail('daily', 429);
	for (let i = 0; i < 5; i++) {
		const row = await first(env, 'INSERT INTO share (code, own, body, exp) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING RETURNING code', newCode(), own, body, today + TTL + SLACK);
		if (row) return json({ code: row.code });
		const other = await same(); if (other) return json({ code: other.code }); // 同時に2回押された
	}
	return fail('unavailable', 503);
}

export async function handleShare(req, env, url, now) {
	const today = dayOf(now), m = /^\/api\/p(?:\/([^/]*))?$/.exec(url.pathname);
	if (!m) return fail('notfound', 404);
	const code = m[1] === undefined ? null : m[1].replace(/-/g, '').toUpperCase();
	const method = req.method;
	if (code === null ? method !== 'POST' : method !== 'GET' && method !== 'DELETE') return fail('method', 405);
	const write = method !== 'GET';
	if (write && req.headers.get('origin') !== url.origin) return fail('forbidden', 403); // ほかのサイトの画面からは呼べない
	if (await busy(write ? env.WRITE_LIMIT : env.READ_LIMIT, req)) return fail('busy', 429);
	try {
		if (method === 'GET') {
			if (!CODE.test(code)) return fail('notfound', 404);
			const row = await first(env, 'SELECT body, exp FROM share WHERE code = ?1', code);
			if (!row || row.exp < today) return fail('notfound', 404);
			await extend(env, code, row.exp, today);
			return json({ v: 1, d: JSON.parse(row.body) });
		}
		if (!/^application\/json\b/i.test(req.headers.get('content-type') || '')) return fail('bad', 400);
		const raw = await readBody(req); if (raw === null) return fail('big', 413);
		let b; try { b = JSON.parse(raw); } catch { return fail('bad', 400); }
		if (!b || typeof b.key !== 'string' || !KEY.test(b.key)) return fail('bad', 400);
		if (method === 'DELETE') {
			if (!CODE.test(code)) return fail('notfound', 404);
			const row = await first(env, 'SELECT own, body FROM share WHERE code = ?1', code);
			if (!row || row.own !== await sha(b.key + '\n' + row.body)) return fail('notfound', 404); // 「無い」と「鍵が違う」は区別しない
			await run(env, 'DELETE FROM share WHERE code = ?1', code);
			return json({ deleted: true });
		}
		if (env.SHARE_ISSUE === 'off') return fail('unavailable', 503); // 発行だけを止めるスイッチ（開く・消すは動く）
		const body = b.v === 1 ? canonical(b.d) : null;
		if (body === null) return fail('bad', 400);
		return await publish(env, b.key, body, today);
	} catch (e) {
		warn('share', e);
		// D1 の1日の上限を使い切ったときの文言は公式に示されていないので、「limit」を含む失敗を上限とみなす
		return /daily.*limit|limit.*(exceeded|day)/i.test(String(e)) ? fail('daily', 429) : fail('unavailable', 503);
	}
}

/** 1日1回: 期限切れを消す（1回に最大2万件。残りは次の日） */
export async function cleanup(env, now) {
	const today = dayOf(now); let total = 0;
	for (let i = 0; i < 20; i++) {
		const r = await run(env, 'DELETE FROM share WHERE code IN (SELECT code FROM share WHERE exp < ?1 LIMIT 1000)', today);
		const left = await first(env, 'SELECT 1 AS x FROM share WHERE exp < ?1 LIMIT 1', today);
		total += r.meta.changes; if (!left) break;
	}
	await run(env, 'DELETE FROM share_day WHERE day < ?1', today - 7);
	await run(env, "INSERT INTO job (name, at) VALUES ('cleanup', ?1) ON CONFLICT (name) DO UPDATE SET at = ?1", now);
	return total;
}
