// 道具の検査で使う「関数を移した写し」を作る（T281）。使うもの: run-same-tests.mjs・run-verify-tests.mjs。
// 実際の移動には使わない（説明文を一緒に運ばない・移す順番を選ばない）。
import { jsStatements, htmlTokens, pageScripts, pureInit } from './code.mjs';

/**
 * moveAll の前の形を作る（T303）: 共通ファイル file の関数・定数を全部、両ページのいちばん長い <script> の頭へ戻した写しを返す。
 * 両ページで同じ関数はもう全部 file へ移してあり、今の製品のままでは「移す」ことを試せないため。
 * @returns {{ h: Map, fns: string[] }} fns … 戻した関数の名前
 */
export function moveBack(now, file) {
	const text = (p) => now.get(p).toString('utf8').replace(/\r\n/g, '\n');
	const src = text(file), list = jsStatements(src, file).filter((x) => !x.names.some((n) => /_JS_VERSION$/.test(n)));
	const code = list.map((x) => src.slice(x.node.start, x.node.end)).join('\n');
	const h = new Map(now);
	const back = (p, s) => h.set(p, now.get(p).toString('utf8').includes('\r\n') ? s.replace(/\n/g, '\r\n') : s);
	back(file, [...list].reverse().reduce((s, x) => s.slice(0, x.node.start) + s.slice(x.node.end), src));
	for (const p of ['special.html', 'exam.html']) {
		const html = text(p), main = pageScripts(htmlTokens(html)).filter((s) => s.code).map((s) => s.code).sort((a, b) => b.length - a.length)[0];
		back(p, html.replace(main, () => '\n' + code + '\n' + main));
	}
	return { h, fns: list.filter((x) => x.kind === 'fn').flatMap((x) => x.names) };
}

/**
 * 製品の写し（now: パス → 中身）の両ページで中身の同じ関数と、値だけの定数を、全部1つのファイル file へ移した写しを返す。
 * file がもうあるとき（js/ocr-page-shared.js。T301）は、その後ろに足し、版だけを ver に替える。
 * @param {string} head file の先頭に置く行（版の定数） @param {string} ver ?v= に書く版
 */
export function moveAll(now, file, head, ver) {
	const text = (p) => now.get(p).toString('utf8');
	const top = (p) => pageScripts(htmlTokens(text(p))).filter((s) => s.code !== undefined).flatMap((s) => jsStatements(s.code, p).map((x) => ({ x, code: s.code })));
	const sp = top('special.html'), exKeys = new Map(top('exam.html').map((q) => [q.x.key, q]));
	const picked = [], names = new Set();
	for (const q of sp) {
		if (!exKeys.has(q.x.key) || !q.x.names.length || q.x.names.includes('EXPECTED_COMMON_CSS_VERSION')) continue;
		const refs = [];
		const constOk = q.x.declKind === 'const' && q.x.node.declarations.every((d) => d.id.type === 'Identifier' && pureInit(d.init, refs)) && refs.every((r) => names.has(r));
		if (q.x.kind === 'fn' || constOk) { picked.push(q); q.x.names.forEach((n) => names.add(n)); }
	}
	const h = new Map(now);
	const had = now.has(file) ? text(file).replace(/\r\n/g, '\n').replace(/(_JS_VERSION = ')[^']+/, (m, a) => a + ver) : null;
	h.set(file, (had === null ? head : had + '\n') + picked.map((q) => q.code.slice(q.x.node.start, q.x.node.end)).join('\n') + '\n');
	for (const [p, list] of [['special.html', picked], ['exam.html', picked.map((q) => exKeys.get(q.x.key))]]) {
		const crlf = text(p).includes('\r\n');
		let html = text(p).replace(/\r\n/g, '\n');
		for (const code of new Set(list.map((q) => q.code))) {
			let o = code;
			for (const q of list.filter((q) => q.code === code).sort((a, b) => b.x.node.start - a.x.node.start)) o = o.slice(0, q.x.node.start) + o.slice(q.x.node.end);
			html = html.replace(code, () => o);
		}
		if (had !== null) html = html.replace(new RegExp('(' + file.replace(/[.]/g, '\\.') + '\\?v=)[^"]+'), (m, a) => a + ver);
		else html = html.replace(/(<script src="js\/announce\.js[^>]*><\/script>)/, (m) => m + '\n\t<script src="' + file + '?v=' + ver + '"></script>');
		h.set(p, crlf ? html.replace(/\n/g, '\r\n') : html);
	}
	return { h, picked };
}
