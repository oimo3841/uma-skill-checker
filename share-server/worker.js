// サイトのサーバー。仕事は、非公開の間の合言葉・共有コード（share/）・使われ方の記録と集計（usage.js）・それ以外はファイルをそのまま返す。
import { handleShare, cleanup } from './share/share.js';
import { record, report } from './usage.js';
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const text = (s, status, h = {}) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...h } });

/** 合言葉（ID は何でもよい）。秘密の値 PASS_HASH に置くのは、100ビット以上の無作為な合言葉の SHA-256 だけ */
async function passed(req, env) {
	const m = /^Basic (.+)$/i.exec(req.headers.get('authorization') || '');
	if (!m) return false;
	let p;
	try { p = atob(m[1]); } catch { return false; }
	p = p.slice(p.indexOf(':') + 1).toLowerCase().replace(/\s/g, ''); // 合言葉は小文字だけ。スマホで大文字や空白が混ざっても通す
	return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(p))) === env.PASS_HASH;
}
async function guard(req, env) {
	if (!/^[0-9a-f]{64}$/.test(env.PASS_HASH || '')) return text('準備中です。', 503); // 設定もれのときは、開けるのでなく閉じる
	return (await passed(req, env)) ? null : text('準備中です。', 401, { 'www-authenticate': 'Basic realm="Uma Tools", charset="UTF-8"' });
}

export default {
	async fetch(req, env, ctx, now = Date.now()) {
		const url = new URL(req.url), open = env.MODE === 'public'; // 'public' と書いてあるときだけ開く
		// 合言葉が暗号化されずに流れないよう、http は合言葉を聞く前に https へ移す（手元の検査は http のまま）
		if (url.protocol === 'http:' && url.hostname.endsWith('.workers.dev')) { url.protocol = 'https:'; return Response.redirect(url.href, 301); }
		// 集計の画面は、公開したあとも合言葉の後ろに置く
		if (!open || url.pathname === '/usage') { const stop = await guard(req, env); if (stop) return stop; }
		if (url.pathname === '/usage') return report(env, now);
		if (url.pathname === '/api/u') return record(req, env, url, now);
		if (url.pathname === '/api/p'|| url.pathname.startsWith('/api/p/')) return handleShare(req, env, url, now);
		// QRコードの住所。中身は c.html（コードを控えて Deck へ移る）
		const qr = /^\/c\/[A-Za-z0-9]{8}$/i.test(url.pathname);
		if (qr) req = new Request(new URL('/c.html', url), req);
		// html_handling が none なので、入口（/）だけは自分で index.html を返す
		const res = await env.ASSETS.fetch(url.pathname === '/' ? new Request(new URL('/index.html', url), req) : req);
		if (open) return res;
		const h = new Headers(res.headers);
		h.set('x-robots-tag', 'noindex');
		// 長く持たせる部品（_headers）は、合言葉の後ろでも持たせる。ほかは毎回確かめる
		h.set('cache-control', /immutable/.test(h.get('cache-control') || '') ? 'private, max-age=31536000, immutable' : 'private, no-cache');
		return new Response(res.body, { status: res.status, headers: h });
	},
	async scheduled(event, env, ctx) { ctx.waitUntil(cleanup(env, Date.now())); },
};
