// 共有コードのサーバーの検査。手元の Cloudflare の再現（wrangler dev --local と手元の D1）で回す。ログインもデプロイもしない。
//   WRANGLER=<wrangler の bin/wrangler.js> node share-server/test.mjs
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict'; import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url)), W = process.env.WRANGLER;
if (!W) throw new Error('WRANGLER に wrangler の bin/wrangler.js を指定する');
execFileSync(process.execPath, [path.join(root, 'build-site.mjs')]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-share-'));
for (const d of ['share', 'dist', 'site']) fs.cpSync(path.join(root, d), path.join(tmp, d), { recursive: true });
for (const f of ['worker.js', 'usage.js']) fs.copyFileSync(path.join(root, f), path.join(tmp, f));
const load = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const base = load('wrangler.public.jsonc');
const env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' };

let port = 8900;
async function start(name, { vars = {}, limits, trial } = {}) {
	const cfg = structuredClone(base); delete cfg.build;
	Object.assign(cfg.vars, vars); if (trial) cfg.assets.run_worker_first = true; // 公開の設定のファイルを、そのまま手元で動かす
	cfg.ratelimits.forEach((r) => { r.simple.limit = limits?.[r.name] ?? 100000; });
	const file = path.join(tmp, name + '.json'), state = path.join(tmp, 'state-' + name), p = ++port;
	fs.writeFileSync(file, JSON.stringify(cfg));
	const proc = spawn(process.execPath, [W, 'dev', '-c', file, '--local', '--port', String(p), '--inspector-port', String(p + 1000), '--persist-to', state, '--test-scheduled'], { cwd: tmp, env });
	let log = ''; proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
	const origin = 'http://127.0.0.1:' + p;
	for (let i = 0; ; i++) { try { await fetch(origin + '/robots.txt'); break; } catch { if (i > 200) throw new Error(log); await new Promise((r) => setTimeout(r, 300)); } }
	const sql = (command, db = 'umasheet-share') => JSON.parse(execFileSync(process.execPath, [W, 'd1', 'execute', db, '-c', file, '--local', '--persist-to', state, '--json', '--command', command], { cwd: tmp, env, stdio: ['ignore', 'pipe', 'ignore'] }))[0];
	const call = async (method, p2, body, headers = {}) => {
		const h = { origin, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers };
		const r = await fetch(origin + p2, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' || body instanceof ReadableStream ? body : JSON.stringify(body), duplex: 'half' });
		const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* 本文なし */ }
		return { status: r.status, json, text, headers: r.headers };
	};
	return { origin, call, sql, log: () => log, stop: () => { try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); else proc.kill(); } catch { /* 終了済み */ } } };
}

const KEY_A = 'a'.repeat(43), KEY_B = 'b'.repeat(43);
const person = (over = {}) => ({ uma: 'uma-0001', blue: ['speed', 3], red: ['turf', 2], green: 1, skills: { 1: 2, 'ex-0001': -1, 'sf-ura': 1 }, genes: { 'ap-turf': 3 }, ...over });
const parent = (over) => ({ p: person(over), gp: [person({ uma: 'uma-0002' }), person({ uma: null, blue: null, red: null, green: null, skills: {}, genes: {} })] });
const today = () => Math.floor(Date.now() / 864e5);

const results = [];
async function test(name, fn) { try { await fn(); results.push([name, true]); console.log('○', name); } catch (e) { results.push([name, false]); console.log('×', name, '\n ', e.message); } }

const servers = [];
const up = async (...a) => { const s = await start(...a); servers.push(s); return s; };
try {
	const s = await up('main');
	const pub = (d = parent(), key = KEY_A, v = 1) => s.call('POST', '/api/p', { v, key, d });
	const exp = (code) => s.sql(`SELECT exp FROM share WHERE code = '${code}'`).results[0]?.exp;
	let code;
	await test('出す→開く: 8文字のコードが出て、同じ中身が返る', async () => {
		const r = await pub(); assert.equal(r.status, 200, r.text); code = r.json.code; assert.match(code, /^[2-9A-HJ-NP-Z]{8}$/);
		const g = await s.call('GET', '/api/p/' + code); assert.equal(g.status, 200, g.text); assert.deepEqual(g.json, { v: 1, d: parent() });
		assert.equal(g.headers.get('cache-control'), 'no-store'); assert.equal(g.headers.get('x-content-type-options'), 'nosniff');
	});
	await test('小文字とハイフン入りのコードでも開ける', async () => { const g = await s.call('GET', '/api/p/' + code.slice(0, 4).toLowerCase() + '-' + code.slice(4)); assert.equal(g.status, 200); });
	await test('期限は今日から99日（92日＋書き直しを減らす余り7日）', async () => assert.equal(exp(code), today() + 99));
	await test('保存されるのは コード・ハッシュ・中身・期限だけ（鍵そのものは残らない）', async () => {
		const row = s.sql(`SELECT * FROM share`).results[0]; assert.deepEqual(Object.keys(row).sort(), ['body', 'code', 'exp', 'own']);
		assert.match(row.own, /^[0-9a-f]{64}$/); assert.ok(!JSON.stringify(row).includes(KEY_A));
	});
	await test('同じ端末が同じ中身（項目の順は違う）を出すと、同じコード。1日の数は増えない', async () => {
		const p = parent(); p.p = Object.fromEntries(Object.entries(p.p).reverse()); p.p.skills = { 'sf-ura': 1, 'ex-0001': -1, 1: 2 };
		assert.equal((await pub(p)).json.code, code); assert.equal(s.sql('SELECT n FROM share_day').results[0].n, 1);
	});
	await test('★が1つ違えば別のコード', async () => assert.notEqual((await pub(parent({ green: 2 }))).json.code, code));
	await test('2人が同じ中身を出す: コードは別々で、片方が消してももう片方は開ける', async () => {
		const b = (await pub(parent(), KEY_B)).json.code; assert.notEqual(b, code);
		assert.equal((await s.call('DELETE', '/api/p/' + b, { key: KEY_B })).status, 200);
		assert.equal((await s.call('GET', '/api/p/' + b)).status, 404);
		assert.equal((await s.call('GET', '/api/p/' + code)).status, 200);
	});
	await test('他人の鍵・鍵なし・ほかのサイトからは消せない', async () => {
		const wrong = await s.call('DELETE', '/api/p/' + code, { key: KEY_B }), none = await s.call('DELETE', '/api/p/22222222', { key: KEY_B });
		assert.equal(wrong.status, 404); assert.equal(wrong.text, none.text); // 「無い」と区別できない
		assert.equal((await s.call('DELETE', '/api/p/' + code, {})).status, 400);
		assert.equal((await s.call('DELETE', '/api/p/' + code)).status, 400);
		assert.equal((await s.call('DELETE', '/api/p/' + code, { key: KEY_A }, { origin: 'https://evil.example' })).status, 403);
		assert.equal((await s.call('GET', '/api/p/' + code)).status, 200);
	});
	await test('壊れたデータ・知らない番号・範囲外の★・自由な文字は、どれも受け取らない', async () => {
		const n = () => s.sql('SELECT count(*) AS n FROM share').results[0].n, before = n();
		const bad = [
			parent({ uma: 'uma-9999' }), parent({ uma: '<img src=x onerror=alert(1)>' }), parent({ blue: ['luck', 3] }), parent({ blue: ['speed', 4] }), parent({ blue: ['speed', '3'] }), parent({ blue: ['speed'] }),
			parent({ red: ['speed', 1] }), parent({ green: 0 }), parent({ green: 1.5 }), parent({ skills: { 99999: 1 } }), parent({ skills: { 1: 9 } }), parent({ skills: [1, 2] }), parent({ genes: { 1: 1 } }),
			parent({ memo: 'こんにちは' }), parent({ sheet: { 名前: 1 } }), { p: person() }, { p: person(), gp: [] }, { p: person(), gp: [person()] }, { p: person(), gp: [person(), person(), person()] }, { p: person(), gp: [{ link: 'p1' }] },
			{ ...parent(), owner: 'self' }, { p: null, gp: [] }, null, [], 'x',
		];
		for (const d of bad) { const r = await pub(d); assert.equal(r.status, 400, JSON.stringify(d)?.slice(0, 80) + ' → ' + r.status); assert.deepEqual(r.json, { error: 'bad' }); }
		const proto = JSON.stringify({ v: 1, key: KEY_A, d: parent() }).replace('"skills":{', '"skills":{"__proto__":1,');
		for (const raw of ['{', '', 'null', proto]) assert.equal((await s.call('POST', '/api/p', raw)).status, 400, raw.slice(0, 40));
		assert.equal((await pub(parent(), 'short')).status, 400); assert.equal((await pub(parent(), KEY_A + '<')).status, 400); assert.equal((await pub(parent(), KEY_A, 2)).status, 400);
		assert.equal((await s.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() }, { 'content-type': 'text/plain' })).status, 400);
		assert.equal(n(), before);
	});
	await test('大きすぎるデータは 413（長さを名乗らない送り方でも）。白因子81個は 400', async () => {
		assert.equal((await s.call('POST', '/api/p', 'x'.repeat(9000))).status, 413);
		const stream = new ReadableStream({ start(c) { for (let i = 0; i < 20; i++) c.enqueue(new TextEncoder().encode('x'.repeat(1000))); c.close(); } });
		assert.equal((await s.call('POST', '/api/p', stream)).status, 413);
		const ids = JSON.parse(fs.readFileSync(path.join(tmp, 'share/ids.json'))).skills;
		const many = (k) => parent({ skills: Object.fromEntries(ids.slice(0, k).map((i) => [i, 3])) });
		assert.equal((await pub(many(81))).status, 400); assert.equal((await pub(many(80))).status, 200);
	});
	await test('ほかのサイトの画面からは出せない・使えない方法は断る', async () => {
		assert.equal((await s.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() }, { origin: 'https://evil.example' })).status, 403);
		assert.equal((await s.call('GET', '/api/p')).status, 405); assert.equal((await s.call('PUT', '/api/p/' + code, {})).status, 405);
		assert.equal((await s.call('GET', "/api/p/' OR 1=1 --")).status, 404); assert.equal((await s.call('GET', '/api/p/a/b')).status, 404);
	});
	await test('開くと期限が延びる。書くのは残りが92日を切ったときだけ', async () => {
		s.sql(`UPDATE share SET exp = ${today() + 92} WHERE code = '${code}'`); await s.call('GET', '/api/p/' + code); assert.equal(exp(code), today() + 92);
		s.sql(`UPDATE share SET exp = ${today()} WHERE code = '${code}'`); assert.equal((await s.call('GET', '/api/p/' + code)).status, 200); assert.equal(exp(code), today() + 99);
	});
	await test('期限が切れたコードは開けない。同じ端末が出し直すと同じコードで生き返る', async () => {
		s.sql(`UPDATE share SET exp = ${today() - 1} WHERE code = '${code}'`); assert.equal((await s.call('GET', '/api/p/' + code)).status, 404);
		assert.equal((await pub()).json.code, code); assert.equal((await s.call('GET', '/api/p/' + code)).status, 200);
	});
	await test('QRコードの住所 /C/<コード> は、コードを控えて Deck へ移るページを返す', async () => {
		for (const u of ['/C/ABCD2345', '/c/abcd2345']) {
			const r = await s.call('GET', u); assert.equal(r.status, 200, u + ' ' + r.status); assert.match(r.text, /src="\/c\.js"/);
		}
		assert.equal((await s.call('GET', '/C/ABC')).status, 404);
		assert.match((await s.call('GET', '/c.js')).text, /umaShare:open/);
	});
	await test('毎日の掃除: 期限切れと古い数えだけが消える（2500件でも1回で）', async () => {
		s.sql(`INSERT INTO share (code, own, body, exp) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2500) SELECT 'X' || i, 'o' || i, '{}', ${today() - 1} FROM n; INSERT INTO share_day VALUES (${today() - 8}, 1)`);
		const live = s.sql(`SELECT count(*) AS n FROM share WHERE exp >= ${today()}`).results[0].n;
		const r = await fetch(s.origin + '/cdn-cgi/handler/scheduled'); assert.equal(r.status, 200, await r.text());
		for (let i = 0; i < 20 && s.sql('SELECT count(*) AS n FROM share').results[0].n !== live; i++) await new Promise((x) => setTimeout(x, 200));
		assert.equal(s.sql('SELECT count(*) AS n FROM share').results[0].n, live); assert.equal(s.sql(`SELECT count(*) AS n FROM share_day WHERE day < ${today() - 7}`).results[0].n, 0);
	});
	await test('公開の設定: 入口（/）は Worker を通さずに、index.html と同じものが返る（X のカードも同じ）', async () => {
		const a = await s.call('GET', '/'), b = await s.call('GET', '/index.html');
		assert.equal(a.status, 200, a.text); assert.equal(a.text, b.text); assert.match(a.text, /og:title/);
		assert.equal((await s.call('GET', '/_redirects')).status, 404);
	});
	await test('robots.txt が配られる', async () => { const r = await s.call('GET', '/robots.txt'); assert.equal(r.status, 200); assert.match(r.text, /User-agent: GPTBot/); });

	const cap = await up('cap', { vars: { SHARE_DAILY: '2' } });
	await test('1日の全体の上限: 超えたら daily。出したものは開ける・同じ中身は通る・消せる', async () => {
		const pub = (g) => cap.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent({ green: g }) });
		const a = await pub(1); assert.equal(a.status, 200); assert.equal((await pub(2)).status, 200);
		const over = await pub(3); assert.equal(over.status, 429); assert.deepEqual(over.json, { error: 'daily' });
		assert.equal((await pub(1)).json.code, a.json.code); assert.equal((await cap.call('GET', '/api/p/' + a.json.code)).status, 200);
		assert.equal((await cap.call('DELETE', '/api/p/' + a.json.code, { key: KEY_A })).status, 200);
	});
	await test('同時に20件出しても、上限を超えない', async () => {
		cap.sql('UPDATE share_day SET n = 0');
		const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => cap.call('POST', '/api/p', { v: 1, key: String(i).padStart(43, 'k'), d: parent() })));
		assert.equal(rs.filter((r) => r.status === 200).length, 2); assert.equal(rs.filter((r) => r.json.error === 'daily').length, 18);
	});

	const tot = await up('total', { vars: { SHARE_TOTAL: '2' } });
	await test('合計の件数の上限: 超えたら full。開く・同じ中身・消すは通り、消すと空く。前からある置き場は件数を数え直して始める', async () => {
		const pub = (g) => tot.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent({ green: g }) });
		const count = () => tot.sql('SELECT n FROM share_total').results[0].n;
		const a = await pub(1); assert.equal(a.status, 200); assert.equal((await pub(2)).status, 200);
		const over = await pub(3); assert.equal(over.status, 429); assert.deepEqual(over.json, { error: 'full' });
		assert.equal((await pub(1)).json.code, a.json.code); assert.equal((await tot.call('GET', '/api/p/' + a.json.code)).status, 200);
		assert.equal((await tot.call('DELETE', '/api/p/' + a.json.code, { key: KEY_A })).status, 200); assert.equal(count(), 1);
		assert.equal((await pub(3)).status, 200); assert.equal(count(), 2);
		tot.sql('DROP TRIGGER share_in; DROP TRIGGER share_out; DROP TABLE share_total'); // 今の試しの場所の置き場の形
		assert.equal((await pub(3)).status, 200); // 同じ中身は通る（件数を見る前に返す）
		assert.deepEqual((await pub(-1)).json, { error: 'full' }); assert.equal(count(), 2);
	});
	await test('共有コードの置き場の大きさが上限を超えたら、新しく出せない（開く・同じ中身は通る）', async () => {
		const big = await up('big', { vars: { SHARE_MAX_BYTES: '1' } });
		assert.deepEqual((await big.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() })).json, { error: 'full' });
		assert.equal((await big.call('GET', '/api/p/22222222')).status, 404);
	});
	await test('集計の画面: 続けて使われているか・最後に掃除した時刻・枠の残りが出る', async () => {
		const pass = 'testonlypassword', hash = (await import('node:crypto')).createHash('sha256').update(pass).digest('hex');
		const rep = await up('report', { vars: { PASS_HASH: hash } });
		const open = () => rep.call('GET', '/usage', undefined, { authorization: 'Basic ' + Buffer.from('uma:' + pass).toString('base64') });
		let r = await open(); assert.equal(r.status, 200, r.text); assert.match(r.text, /最後に掃除した時刻<\/h2><table><tr><td>日本時間<\/td><td>まだ/);
		assert.equal((await rep.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() })).status, 200);
		assert.equal((await rep.call('POST', '/api/u', { page: 'special', dev: 'pc', from: 'direct', first: true, use: [], ret: 'd7', month: true })).status, 204);
		assert.equal((await fetch(rep.origin + '/cdn-cgi/handler/scheduled')).status, 200); await new Promise((x) => setTimeout(x, 800));
		r = await open();
		for (const re of [/前回から7日以内<\/td><td>1</, /その月に初めて<\/td><td>1</, /今日の新しい共有コード<\/td><td>1 \/ 2,000/, /預かっている共有コード<\/td><td>1 \/ 100,000/, /共有コードの置き場<\/td><td>\d+\.\dMB \/ 400\.0MB/, /今日の使われ方の書き込み<\/td><td>1 \/ 66,000/, /日本時間<\/td><td>\d{4}-\d\d-\d\d \d\d[:]\d\d/]) assert.match(r.text, re);
	});
	await test('読み取りの大きな部品だけ、長く持たせる（公開の形と、合言葉の後ろの形）', async () => {
		const part = '/third_party/tesseract.js/4.0.2/tesseract.min.js';
		assert.match((await s.call('GET', part)).headers.get('cache-control'), /^public, max-age=31536000, immutable$/);
		for (const u of ['/special.html', '/js/common.js', '/third_party/lucide/1.62.0/lucide.min.js']) assert.doesNotMatch((await s.call('GET', u)).headers.get('cache-control'), /immutable/, u);
		const pass = 'testonlypassword', hash = (await import('node:crypto')).createHash('sha256').update(pass).digest('hex');
		const tr = await up('trial', { vars: { PASS_HASH: hash, MODE: 'trial' }, trial: true });
		const h = { authorization: 'Basic ' + Buffer.from('uma:' + pass).toString('base64') };
		assert.match((await tr.call('GET', part, undefined, h)).headers.get('cache-control'), /^private, max-age=31536000, immutable$/);
		assert.equal((await tr.call('GET', '/js/common.js', undefined, h)).headers.get('cache-control'), 'private, no-cache');
		assert.equal((await tr.call('GET', part)).status, 401);
	});
	await test('公開の設定の検査: MODE と run_worker_first の組が崩れたら止まる', async () => {
		const { problems } = await import('./check-config.mjs');
		const t = load('wrangler.jsonc'), p = load('wrangler.public.jsonc');
		assert.deepEqual(problems(t, p), []);
		const broken = (f) => { const q = structuredClone(p); f(q); return problems(t, q).length > 0; };
		assert.ok(broken((q) => { q.assets.run_worker_first = true; })); assert.ok(broken((q) => { q.assets.run_worker_first.unshift('/'); }));
		assert.ok(broken((q) => { q.name = t.name; })); assert.ok(broken((q) => { q.d1_databases[0].database_name = t.d1_databases[0].database_name; })); assert.ok(broken((q) => { q.ratelimits[0].namespace_id = t.ratelimits[0].namespace_id; }));
		assert.ok(broken((q) => { q.vars.MODE = 'trial'; })); assert.ok(broken((q) => { q.vars.SHARE_DAILY = '1'; }));
		assert.ok(problems(p, p).length > 0);
	});
	await test('公開の設定: ページは合言葉なしで開き、/usage は合言葉を聞く', async () => {
		for (const u of ['/', '/special.html', '/exam.html', '/deck-alpha.html']) assert.equal((await s.call('GET', u)).status, 200, u);
		assert.equal((await s.call('GET', '/usage')).status, 503); // 手元は PASS_HASH が無いので「準備中」（閉じる側）
	});

	const use = (s, over = {}, headers = {}) => s.call('POST', '/api/u', { page: 'special', dev: 'pc', from: 'direct', first: true, use: ['saved'], ...over }, headers);
	const usql = (s, q) => s.sql(q, 'umasheet-usage');
	const writes = (s) => usql(s, 'SELECT coalesce(sum(w), 0) AS w FROM use_count').results[0].w;
	const u = await up('use', { vars: { USAGE_ROW_MAIN: '3', USAGE_ROW_OTHER: '2' } });
	await test('使われ方の記録: 1行は日・ページ・スマホかPC。行ごとの上限まで書き、超えたら書かない', async () => {
		for (let i = 0; i < 5; i++) assert.equal((await use(u)).status, 204);
		for (let i = 0; i < 5; i++) assert.equal((await use(u, { dev: 'phone', from: 'x' })).status, 204);
		for (let i = 0; i < 5; i++) assert.equal((await use(u, { page: 'move' })).status, 204);
		assert.deepEqual(usql(u, 'SELECT page, dev, w, n FROM use_count ORDER BY page, dev').results, [{ page: 'move', dev: 'pc', w: 2, n: 2 }, { page: 'special', dev: 'pc', w: 3, n: 3 }, { page: 'special', dev: 'phone', w: 3, n: 3 }]);
		assert.equal(usql(u, "SELECT count(*) AS n FROM sqlite_master WHERE name = 'use_count'").results[0].n, 1);
		assert.equal(u.sql("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('use_count','usage')").results[0].n, 0); // 記録は、共有コードと別の置き場
	});
	const all = await up('names');
	await test('使われ方の記録: 名前54個と区分を1回で足せる。区分と来た元は行の中の数になる。知らない区分は断る', async () => {
		const names = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'site/usage-names.json'), 'utf8')));
		assert.equal(names.length, 54);
		for (let i = 0; i < 2; i++) assert.equal((await use(all, { use: names, from: 'x', ret: 'first', month: true })).status, 204);
		assert.equal((await use(all, { first: false, use: ['saved'], ret: 'd30', month: false })).status, 204);
		const c = JSON.parse(usql(all, 'SELECT c FROM use_count').results[0].c);
		assert.equal(Object.keys(c).length, 54 + 4); assert.deepEqual([c.saved, c.js_error, c.src_x, c.ret_first, c.ret_month, c.ret_d30], [3, 2, 2, 2, 2, 1]);
		for (const bad of [{ ret: 'd1' }, { ret: null }, { month: 1 }, { use: ['nope'] }]) assert.equal((await use(all, bad)).status, 400, JSON.stringify(bad));
	});
	await test('使われ方の記録が上限でも、共有コードは出せる', async () => {
		assert.equal((await u.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() })).status, 200);
	});
	const ul = await up('ulimit', { limits: { WRITE_LIMIT: 100000, READ_LIMIT: 100000, USAGE_LIMIT: 3 } });
	await test('使われ方の記録: 接続元ごとの回数の制限', async () => {
		const st = []; for (let i = 0; i < 6; i++) st.push((await use(ul)).status);
		assert.deepEqual(st, [204, 204, 204, 429, 429, 429]); assert.equal(writes(ul), 3);
	});
	const uoff = await up('uoff', { vars: { USAGE_RECORD: 'off' } });
	await test('記録だけを止めるスイッチ: 書かないが、共有コードは出せる', async () => {
		assert.equal((await use(uoff)).status, 204);
		assert.equal(usql(uoff, "SELECT count(*) AS n FROM sqlite_master WHERE name = 'use_count'").results[0].n, 0);
		assert.equal((await uoff.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() })).status, 200);
	});

	const off = await up('off', { vars: { SHARE_ISSUE: 'off' } });
	await test('発行だけを止めるスイッチ: 出せないが、開く・消すは通る', async () => {
		assert.deepEqual((await off.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() })).json, { error: 'unavailable' });
		assert.equal((await off.call('GET', '/api/p/22222222')).status, 404); assert.equal((await off.call('DELETE', '/api/p/22222222', { key: KEY_A })).status, 404);
	});

	const lim = await up('limit', { limits: { WRITE_LIMIT: 10, READ_LIMIT: 60 } });
	await test('1接続元の回数: 出すのは1分10回、開くのは1分60回を超えると busy', async () => {
		const w = []; for (let i = 0; i < 14; i++) w.push(await lim.call('POST', '/api/p', { v: 1, key: KEY_A, d: parent() }));
		assert.equal(w.filter((r) => r.status === 200).length, 10); assert.deepEqual(w[13].json, { error: 'busy' });
		const g = []; for (let i = 0; i < 70; i++) g.push((await lim.call('GET', '/api/p/22222222')).status);
		assert.equal(g.filter((x) => x === 404).length, 60); assert.equal(g[69], 429);
	});

	const trial = await up('trial', { vars: { MODE: 'trial', PASS_HASH: 'a'.repeat(64) } });
	await test('非公開の間は、コードの受け取り口も合言葉の後ろ', async () => assert.equal((await trial.call('GET', '/api/p/22222222')).status, 401));
} finally { servers.forEach((s) => s.stop()); }
const ng = results.filter((r) => !r[1]).length;
console.log(`${results.length - ng}/${results.length} 合格`);
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(ng ? 1 : 0);
