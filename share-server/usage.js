// 使われ方の記録（/api/u）と、合言葉で開く集計の画面（/usage）。残すのは日ごとの回数だけ。
import NAMES from './site/usage-names.json' with { type: 'json' };
import { busy, warn } from './share/share.js';

const PAGES = new Set(['special', 'exam', 'deck', 'deck-reg', 'move', 'other']), DEV = new Set(['phone', 'pc']), FROM = new Set(['direct', 'inside', 'x', 'search', 'old', 'other']);
// 1行は「日・ページ・スマホかPC」で、1日に最大12行。機能の回数・どこから来たか・続けて使われているかは、行の中の c に数で持つ
const TABLE = 'CREATE TABLE IF NOT EXISTS use_count (day TEXT, page TEXT, dev TEXT, n INTEGER NOT NULL, c TEXT NOT NULL, w INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (day, page, dev)) WITHOUT ROWID';
const MAIN = new Set(['special', 'exam', 'deck']);
const RET = { first: 'この端末では初めて', d7: '前回から7日以内', d30: '8〜30日ぶり', d31: '31日以上ぶり' };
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
	if (!b || !PAGES.has(b.page) || !DEV.has(b.dev) || !FROM.has(b.from) || typeof b.first !== 'boolean' || !Array.isArray(b.use) || b.use.some((k) => typeof k !== 'string' || !Object.hasOwn(NAMES, k))) return text('', 400);
	if ((b.ret !== undefined && (typeof b.ret !== 'string' || !Object.hasOwn(RET, b.ret))) || (b.month !== undefined && typeof b.month !== 'boolean')) return text('', 400);
	const n = b.first ? 1 : 0;
	const keys = [...new Set(b.use), ...(b.first ? ['src_' + b.from] : []), ...(b.ret ? ['ret_' + b.ret] : []), ...(b.month ? ['ret_month'] : [])];
	// D1 が1つの関数に渡せる値は127個まで。1回に足すのは62個まで（名前54個＋3個）。超えるときは入れ子に分ける
	const add = keys.length ? 'json_set(c, ' + keys.map((k) => `'$.${k}', coalesce(json_extract(c, '$.${k}'), 0) + 1`).join(', ') + ')' : 'c';
	// 1行が1日に書ける回数の上限。書く1回の中で見るので、超えたら何も書かない。6ページ×2で合計 66,000回が上限になり、共有コードの枠は残る
	const cap = +(MAIN.has(b.page) ? env.USAGE_ROW_MAIN ?? 10000 : env.USAGE_ROW_OTHER ?? 1000);
	if (!(cap > 0)) return new Response(null, { status: 204 });
	const run = () => env.USE.prepare(`INSERT INTO use_count (day, page, dev, n, c) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + ${n}, w = w + 1, c = ${add} WHERE w < ?`)
		.bind(jst(now), b.page, b.dev, n, JSON.stringify(Object.fromEntries(keys.map((k) => [k, 1]))), cap).run();
	try {
		try { await run(); } catch (e) { if (!/no such table/i.test(String(e))) throw e; await env.USE.prepare(TABLE).run(); await run(); }
	} catch (e) { warn('usage', e); return text('', 503); }
	return new Response(null, { status: 204 });
}

export async function report(env, now) {
	const today = jst(now), since = jst(now - 29 * 864e5);
	/** 表がまだ無いときは空。画面の一部が読めなくても、残りは出す */
	const all = async (d1, sql, ...args) => { try { return await d1.prepare(sql).bind(...args).all(); } catch (e) { if (!/no such table/i.test(String(e))) warn('report', e); return { results: [], meta: {} }; } };
	const used = await all(env.USE, 'SELECT * FROM use_count WHERE day >= ?', since), rows = used.results;
	const sum = {}, tot = { all: 0, phone: 0 }, page = {};
	let written = 0;
	for (const r of rows) {
		tot.all += r.n; if (r.dev === 'phone') tot.phone += r.n;
		page[r.page] = (page[r.page] || 0) + r.n; if (r.day === today) written += r.w;
		for (const [k, v] of Object.entries(JSON.parse(r.c))) sum[k] = (sum[k] || 0) + v;
	}
	const count = await all(env.DB, 'SELECT n FROM share_total WHERE id = 1');
	const issued = await all(env.DB, 'SELECT n FROM share_day WHERE day = ?', Math.floor(now / 864e5));
	const swept = await all(env.DB, "SELECT at FROM job WHERE name = 'cleanup'");
	const size = count.meta.size_after ?? issued.meta.size_after ?? swept.meta.size_after;
	const mb = (x) => x === undefined ? '—' : (x / 1e6).toFixed(1) + 'MB';
	const at = swept.results[0] ? new Date(swept.results[0].at + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : 'まだ';
	const of = (v, max) => Number(v).toLocaleString('en-US') + ' / ' + Number(max).toLocaleString('en-US');
	const rowCap = 6 * +(env.USAGE_ROW_MAIN ?? 10000) + 6 * +(env.USAGE_ROW_OTHER ?? 1000);
	const tr = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
	const table = (list) => `<table>${list || tr('まだ記録がありません', '')}</table>`;
	const room = tr('今日の新しい共有コード', of(issued.results[0]?.n || 0, env.SHARE_DAILY ?? 2000))
		+ tr('預かっている共有コード', of(count.results[0]?.n || 0, env.SHARE_TOTAL ?? 100000))
		+ tr('共有コードの置き場', mb(size) + ' / ' + mb(+(env.SHARE_MAX_BYTES ?? 400e6)))
		+ tr('使われ方の記録の置き場', mb(used.meta.size_after) + ' / 500.0MB')
		+ tr('今日の使われ方の書き込み', of(written, rowCap));
	const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>使われ方｜UmaSheet</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;color-scheme:light dark}h1{font-size:19px}h2{font-size:15px;margin:0 0 4px}table{border-collapse:collapse;width:100%;margin:0 0 20px}td{border-bottom:1px solid #8886;padding:4px 8px}td+td{text-align:right}</style></head><body><h1>使われ方（${since} から）</h1>${table(tr('開かれた回数', tot.all) + tr('うちスマホ', tot.phone))}<h2>機能（使われた訪問の数）</h2>${table(Object.keys(NAMES).map((k) => tr(NAMES[k], sum[k] || 0)).join(''))}<h2>続けて使われているか（端末と日の数）</h2>${table(Object.entries(RET).map(([k, v]) => tr(v, sum['ret_' + k] || 0)).join('') + tr('その月に初めて', sum.ret_month || 0))}<h2>ページ</h2>${table(Object.entries(page).map(([k, v]) => tr(PAGE_NAMES[k] || k, v)).join(''))}<h2>どこから来たか</h2>${table(Object.entries(FROM_NAMES).filter(([k]) => sum['src_' + k]).map(([k, v]) => tr(v, sum['src_' + k])).join(''))}<h2>枠の残り</h2>${table(room)}<h2>最後に掃除した時刻</h2>${table(tr('日本時間', at))}</body></html>`;
	return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" } });
}
