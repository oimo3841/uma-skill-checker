// 使われ方の記録（/api/u）と、合言葉で開く集計の画面（/usage）。残すのは日ごとの回数だけ。
import NAMES from './site/usage-names.json' with { type: 'json' };
import { busy, warn } from './share/share.js';

const PAGES = new Set(['special', 'exam', 'deck', 'deck-reg', 'move', 'other']), DEV = new Set(['phone', 'pc']), FROM = new Set(['direct', 'inside', 'x', 'search', 'old', 'other']);
const TABLE = 'CREATE TABLE IF NOT EXISTS usage (day TEXT, page TEXT, dev TEXT, src TEXT, n INTEGER NOT NULL, c TEXT NOT NULL, w INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (day, page, dev, src)) WITHOUT ROWID';
// 1日に書いた回数は1行に持つ（その日の行を全部足すと、回数が増えるほど読みの枠を使う）
const DAY_TABLE = 'CREATE TABLE IF NOT EXISTS usage_day (day TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID';
const PAGE_NAMES = { special: 'UmaStar', exam: 'UmaExam', deck: 'Deck', 'deck-reg': 'Deck の登録', move: '引き継ぎ', other: 'そのほか' };
const FROM_NAMES = { direct: '直接', inside: 'サイトの中', x: 'X', search: '検索', old: '前のサイト', other: 'そのほか' };
const text = (s, status) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const jst = (now) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);

export async function record(req, env, url, now) {
	if (req.method !== 'POST') return text('', 405);
	if (req.headers.get('origin') !== url.origin) return text('', 403);
	if (env.USAGE_RECORD === 'off') return new Response(null, { status: 204 }); // 記録だけを止めるスイッチ
	if (await busy(env.USAGE_LIMIT, req)) return text('', 429); // Origin は偽れるので、接続元ごとの回数も見る
	if (+(req.headers.get('content-length') || 0) > 2000) return text('', 413);
	const raw = await req.text(); if (raw.length > 2000) return text('', 413);
	let b; try { b = JSON.parse(raw); } catch { return text('', 400); }
	if (!b || !PAGES.has(b.page) || !DEV.has(b.dev) || !FROM.has(b.from) || typeof b.first !== 'boolean' || !Array.isArray(b.use) || b.use.some((k) => !Object.hasOwn(NAMES, k))) return text('', 400);
	const use = [...new Set(b.use)], n = b.first ? 1 : 0;
	// D1 が1つの関数に渡せる値は127個まで。名前は36個＝73個で収まる。50個を超えたら入れ子に分ける
	const add = use.length ? 'json_set(c, ' + use.map((k) => `'$.${k}', coalesce(json_extract(c, '$.${k}'), 0) + 1`).join(', ') + ')' : 'c';
	const run = () => env.DB.prepare(`INSERT INTO usage (day, page, dev, src, n, c) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + ${n}, w = w + 1, c = ${add}`)
		.bind(jst(now), b.page, b.dev, b.from, n, JSON.stringify(Object.fromEntries(use.map((k) => [k, 1])))).run();
	try {
		// 全員で1日に書く回数の上限。D1 の1日の書き込みの枠は共有コードと共用なので、残りを必ず空けておく。超えたら読むだけで終わる
		const cap = +(env.USAGE_DAILY || 20000);
		const count = () => env.DB.prepare('INSERT INTO usage_day (day, n) VALUES (?1, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1 WHERE n < ?2 RETURNING n').bind(jst(now), cap).first();
		let counted;
		try { counted = await count(); } catch (e) { if (!/no such table/i.test(String(e))) throw e; await env.DB.prepare(DAY_TABLE).run(); counted = await count(); }
		if (!counted || cap <= 0) return new Response(null, { status: 204 });
		try { await run(); } catch (e) { if (!/no such table/i.test(String(e))) throw e; await env.DB.prepare(TABLE).run(); await run(); }
	} catch (e) { warn('usage', e); return text('', 503); }
	return new Response(null, { status: 204 });
}

export async function report(env, now) {
	const since = jst(now - 29 * 864e5);
	let rows = [];
	try { rows = (await env.DB.prepare('SELECT * FROM usage WHERE day >= ?').bind(since).all()).results; } catch (e) { if (!/no such table/i.test(String(e))) throw e; }
	const sum = {}, tot = { all: 0, phone: 0 }, page = {}, src = {};
	for (const r of rows) {
		tot.all += r.n; if (r.dev === 'phone') tot.phone += r.n;
		page[r.page] = (page[r.page] || 0) + r.n; src[r.src] = (src[r.src] || 0) + r.n;
		for (const [k, v] of Object.entries(JSON.parse(r.c))) if (Object.hasOwn(NAMES, k)) sum[k] = (sum[k] || 0) + v;
	}
	const tr = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
	const table = (list) => `<table>${list || tr('まだ記録がありません', '')}</table>`;
	const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>使われ方｜Uma Tools</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;color-scheme:light dark}h1{font-size:19px}h2{font-size:15px;margin:0 0 4px}table{border-collapse:collapse;width:100%;margin:0 0 20px}td{border-bottom:1px solid #8886;padding:4px 8px}td+td{text-align:right}</style></head><body><h1>使われ方（${since} から）</h1>${table(tr('開かれた回数', tot.all) + tr('うちスマホ', tot.phone))}<h2>機能（使われた訪問の数）</h2>${table(Object.keys(NAMES).map((k) => tr(NAMES[k], sum[k] || 0)).join(''))}<h2>ページ</h2>${table(Object.entries(page).map(([k, v]) => tr(PAGE_NAMES[k] || k, v)).join(''))}<h2>どこから来たか</h2>${table(Object.entries(src).map(([k, v]) => tr(FROM_NAMES[k] || k, v)).join(''))}</body></html>`;
	return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" } });
}
