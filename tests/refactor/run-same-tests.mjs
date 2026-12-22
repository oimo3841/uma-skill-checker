// check-same.mjs の判定そのものの検査（T281）。
//
//   npm run test:same
//
//  (1) 小さな作り物で、判定の決まりを1つずつ見る。
//  (2) 今の製品の写し（メモリの上だけ。ファイルは書かない）で、全部の説明文を消す・両ページで同じ関数を全部1つのファイルへ移す → 「同じ」。
//  (3) 今の製品の写しで、動く部分を1文字だけ変える（場所は決まった乱数で選ぶ）→ 1つ残らず「違う」。
import { ensureInternals, stripComments, parseJs, htmlTokens, pageScripts } from './lib/code.mjs';
import { compareProducts } from './lib/same.mjs';
import { readProducts } from './lib/source.mjs';
import { moveAll, moveBack } from './lib/sample-move.mjs';

ensureInternals();
let ok = 0, ng = 0;
const check = (cond, label, detail) => { if (cond) ok++; else ng++; if (!cond || detail === undefined) console.log((cond ? '[OK] ' : '[NG] ') + label + (cond ? '' : '  ' + JSON.stringify(detail))); };
const M = (o) => new Map(Object.entries(o));
const verdict = (a, b) => compareProducts(M(a), M(b));
// why … 「違う」の理由。別の理由で「違う」になっていないかも見る
const is = (label, want, a, b, why) => { const r = verdict(a, b), good = r.verdict === want && (!why || (r.problems.length > 0 && r.problems.every((p) => why.test(p.what)))); check(good, label + ' → ' + { comments: '同じ（説明文）', moved: '同じ（移動）', different: '違う', identical: '同じ（バイト）' }[want], good ? undefined : { got: r.verdict, problems: r.problems }); return r; };

console.log('=== (1) 決まりごと ===');
const page = (js, o = {}) => (o.pre || '') + '<!DOCTYPE html>\n<html><head>\n<style>' + (o.css || 'p { color: red; }') + '</style>\n' + (o.scripts || []).map((s) => '\t<script src="' + s + '"></script>\n').join('') + '</head>\n<body>' + (o.body || '<p>a</p>') + '\n<script>\n' + js + '\n</script></body></html>\n';
const P = (js, o) => ({ 'a.html': page(js, o) });
is('JS: コメント・字下げ・空行', 'comments', P('/* x */ function f(a) { // y\n\treturn a + 1;\n}'), P('function f(a) {\n\n    return a + 1; }'));
is('JS: 数を1つ変える', 'different', P('const a = 1;'), P('const a = 2;'));
is('JS: 文字列の中の /* */ を変える', 'different', P("const a = '/* x */';"), P("const a = '/* y */';"));
is('JS: テンプレート文字列の中の空白', 'different', P('const a = `x y`;'), P('const a = `x  y`;'));
is('JS: 改行を含むコメントを消して return の切れ目が変わる', 'different', P('function f() { return /*\n*/ 1; }'), P('function f() { return 1; }'));
is('JS: // コメントを消して、次の行とつながらない', 'comments', P('let a = 1 // x\nlet b = 2'), P('let a = 1\nlet b = 2'));
is('JS: 正規表現の中の //', 'different', P('const r = /a\\/\\/b/;'), P('const r = /a\\/\\/c/;'));
is('JS: 括弧の付け外し', 'different', P('const r = (a, b) + 1;'), P('const r = a, b1 = 1;'));
is('版: JS の版の定数と ?v=', 'comments', { 'a.html': page('f();', { scripts: ['js/x.js?v=2026-01-01a'] }), 'js/x.js': "const X_JS_VERSION = '2026-01-01a';" }, { 'a.html': page('f();', { scripts: ['js/x.js?v=2026-01-02b'] }), 'js/x.js': "/* c */ const X_JS_VERSION = '2026-01-02b';" });
is('版: データの版は差に数える', 'different', P("const MASTER_JSON_VERSION = '2026-01-01a';"), P("const MASTER_JSON_VERSION = '2026-01-02a';"));
is('データのファイル', 'different', { 'data/a.json': '{"a":1}' }, { 'data/a.json': '{"a":2}' });
is('行の終わり: CRLF のまま説明文を消す', 'comments', { 'a.html': page('/* x\n y */ f();').replace(/\n/g, '\r\n') }, { 'a.html': page('f();').replace(/\n/g, '\r\n') });
is('行の終わり: CRLF が LF になる', 'different', { 'a.html': page('f();').replace(/\n/g, '\r\n') }, { 'a.html': page('f();') });
is('行の終わり: CRLF と LF が混ざる', 'different', { 'a.html': page('f();').replace(/\n/g, '\r\n') }, { 'a.html': page('f();').replace(/\n/g, '\r\n').replace('\r\n', '\n') });

const C = (s) => ({ 'css/a.css': s });
is('CSS: 値の途中のコメント', 'comments', C(':root { --a: 1px /* x */ 2px; --b: 3px /* y */; }'), C(':root { --a: 1px 2px; --b: 3px; }'));
is('CSS: Deck (αテスト) の版', 'comments', C(':root { --deck-alpha-css-version: "2026-01-01a"; }'), C(':root { --deck-alpha-css-version: "2026-01-02a"; }'));
is('CSS: 版でない値の日付', 'different', C(':root { --deck-alpha-x: "2026-01-01a"; }'), C(':root { --deck-alpha-x: "2026-01-02a"; }'));
is('CSS: 行ごと消すコメント', 'comments', C('/* a */\n.a { color: red; }\n/* b */\n\n.b { top: 0 }'), C('.a { color: red; }\n.b { top: 0 }'));
is('CSS: コメントで区切られた語がつながる', 'different', C('.a/**/b { top: 0 }'), C('.ab { top: 0 }'));
is('CSS: 子孫の空白が無くなる', 'different', C('.a .b { top: 0 }'), C('.a.b { top: 0 }'));
is('CSS: 文字列の中の /* */', 'different', C('.a::before { content: "/* x */" }'), C('.a::before { content: "" }'));
is('CSS: 値を変える', 'different', C('.a { top: 1px }'), C('.a { top: 2px }'));

is('HTML: コメントを行ごと消す', 'comments', P('f();', { body: '\n<!-- x -->\n<p>a</p>\n<p>b</p>' }), P('f();', { body: '\n<p>a</p>\n<p>b</p>' }));
is('HTML: 要素の間の空白が無くなる', 'different', P('f();', { body: '<b>a</b> <b>b</b>' }), P('f();', { body: '<b>a</b><b>b</b>' }));
is('HTML: pre の中の空白', 'different', P('f();', { body: '<pre>a\n\nb</pre>' }), P('f();', { body: '<pre>a\nb</pre>' }));
is('HTML: CSS で white-space:pre-line を付けた所の改行', 'different', P('f();', { css: '.k { white-space: pre-line }', body: '<p class="k">a\n\nb</p>' }), P('f();', { css: '.k { white-space: pre-line }', body: '<p class="k">a\nb</p>' }));
is('HTML: 属性の値', 'different', P('f();', { body: '<p class="a b">a</p>' }), P('f();', { body: '<p class="a  b">a</p>' }));
is('HTML: 消したコメントの中の要素は数えない', 'comments', P('f();', { body: '<!-- <p id="x"></p> --><p>a</p>' }), P('f();', { body: '<p>a</p>' }));
is('HTML: JS でない script（JSON）の中身', 'different', P('f();', { body: '<script type="application/json">{"a": 1}</script>' }), P('f();', { body: '<script type="application/json">{"a":1}</script>' }));

const S = 'js/s.js', V = "const S_JS_VERSION = '2026-01-01a';\n";
const mv = (before, after, shared, o = {}) => [{ 'a.html': page(before, { scripts: o.scripts || [] }), ...(o.files || {}) }, { 'a.html': page(after, { scripts: o.after || [...(o.scripts || []), S] }), [S]: V + shared, ...(o.files || {}) }];
is('移動: 関数', 'moved', ...mv('function f() { return 1; }\nf();', 'f();', '/** 説明 */\nfunction f() {\n\treturn 1;\n}'));
is('移動: 関数の中身が1文字違う', 'different', ...mv('function f() { return 1; }\nf();', 'f();', 'function f() { return 2; }'), /^中身が変わった: f/);
is('移動: 移し忘れ（元を消しただけ）', 'different', ...mv('function f() { return 1; }\nf();', 'f();', ''), /^無くなった: f/);
is('移動: 元を消し忘れ（2か所にある）', 'different', ...mv('function f() { return 1; }\nf();', 'function f() { return 1; }\nf();', 'function f() { return 1; }'), /^増えた: f|2か所以上/);
is('移動: 値だけの定数', 'moved', ...mv("const K = { a: [1, 'x'], b: /x/g }; f(K);", 'f(K);', "const K = { a: [1, 'x'], b: /x/g };"));
is('移動: 移した定数を使う定数も、順番どおりに移す', 'moved', ...mv('const A = 1; const B = A + 1; f(B);', 'f(B);', 'const A = 1;\nconst B = A + 1;'));
is('移動: 使う定数より前へ移る', 'different', ...mv('const A = 1; const B = A + 1; f(B);', 'f(B);', 'const B = A + 1;\nconst A = 1;'), /^移すと動きが変わりうる: B.*A が/);
is('移動: 使う定数を元に残す', 'different', ...mv('const A = 1; const B = A + 1; f(B);', 'const A = 1; f(B);', 'const B = A + 1;'), /^移すと動きが変わりうる: B.*A が/);
is('移動: 画面を読む定数', 'different', ...mv("const E = document.getElementById('x'); f(E);", 'f(E);', "const E = document.getElementById('x');"), /^移すと動きが変わりうる: E.*値を作るときに/);
is('移動: 実行する文', 'different', ...mv('g(); f();', 'f();', 'g();'), /関数・定数でない文/);
is("移動: 'use strict' のあるファイルへ", 'different', { 'a.html': page('function f() { return 1; }') }, { 'a.html': page('', { scripts: [S] }), [S]: "'use strict';\nfunction f() { return 1; }" }, /use strict/);
is('移動: 関数で包んだ中へ', 'different', ...mv('function f() { return 1; }\nf();', 'f();', '(function () { function f() { return 1; } })();'), /^無くなった: f|^増えた/);
is('移動: 間のファイルに同じ名前がある（どれが効くかが変わる）', 'different', ...mv('function f() { return 1; }\nf();', 'f();', 'function f() { return 1; }', { files: { 'js/l.js': 'function f() { return 9; }' }, scripts: ['js/l.js'], after: [S, 'js/l.js'] }), /2か所以上/);
is('移動: 同じ名前があっても、勝つ順番が同じ', 'moved', ...mv('function f() { return 1; }\nf();', 'f();', 'function f() { return 1; }', { files: { 'js/l.js': 'function f() { return 9; }' }, scripts: ['js/l.js'], after: ['js/l.js', S] }));
is('移動: defer の付いた読み方', 'different', { 'a.html': page('function f() { return 1; }') }, { 'a.html': page('').replace('</head>', '\t<script defer src="' + S + '"></script>\n</head>'), [S]: V + 'function f() { return 1; }' }, /defer|順番どおり/);
is('移動: 片方のページだけに、要らない関数が増える', 'different', { 'a.html': page('function f() { return 1; }'), 'b.html': page('g();') }, { 'a.html': page('', { scripts: [S] }), 'b.html': page('g();', { scripts: [S] }), [S]: V + 'function f() { return 1; }' }, /^増えた: f/);
is('移動: 2つのページから1つのファイルへ', 'moved', { 'a.html': page('function f() { return 1; }\nf(1);'), 'b.html': page('/* y */ function f() { return 1; }\nf(2);') }, { 'a.html': page('f(1);', { scripts: [S] }), 'b.html': page('f(2);', { scripts: [S] }), [S]: V + 'function f() { return 1; }' });
is('順番: 実行する文の入れ替え', 'different', P('a();\nb();'), P('b();\na();'), /順番が変わった/);
is('順番: 関数どうしの入れ替え', 'moved', P('function a() {}\nfunction b() {}'), P('function b() {}\nfunction a() {}'));
is('読む順番: <script src> の入れ替え', 'different', { 'a.html': page('f();', { scripts: ['js/x.js', 'js/y.js'] }), 'js/x.js': 'x();', 'js/y.js': 'y();' }, { 'a.html': page('f();', { scripts: ['js/y.js', 'js/x.js'] }), 'js/x.js': 'x();', 'js/y.js': 'y();' });
is('ページが読まない JS の中身', 'different', { 'js/x.js': 'x(1);' }, { 'js/x.js': 'x(2);' });

console.log('\n=== (2) 今の製品の写し ===');
const now = readProducts(null);
const text = (p) => now.get(p).toString('utf8');
{
	const h = new Map(now);
	let cut = 0;
	for (const p of now.keys()) if (/\.(html|js|css)$/.test(p)) { const a = text(p), b = stripComments(p, a); cut += a.length - b.length; h.set(p, b); }
	const r = compareProducts(now, h);
	check(cut > 100000 && r.verdict === 'comments', '全部の説明文を消した写し → 同じ（消した ' + cut.toLocaleString() + '字・' + r.files.length + 'ファイル）', r.verdict === 'comments' ? undefined : { cut, problems: r.problems.slice(0, 5) });
}
// 両ページで中身の同じ関数と、値だけの定数を、全部1つのファイルへ移す（T280 の試作と同じこと）
const SHARED = 'js/zz-same-test.js';
// 同じ関数は全部 js/ocr-page-shared.js へ移してある（T301〜T303）ので、両ページへ戻した写し（移す前の形）を作ってから移す
const { h: before, fns: backFns } = moveBack(now, 'js/ocr-page-shared.js');
const { h: movedCopy, picked } = moveAll(before, SHARED, "const ZZ_SAME_TEST_JS_VERSION = '2026-01-01a';\n", '2026-01-01a');
{
	const real = compareProducts(before, now);
	check(backFns.length >= 145 && real.verdict === 'moved' && real.moves.filter((m) => m.kind === 'fn').length === backFns.length * 2, '両ページに戻した関数 ' + backFns.length + '個を js/ocr-page-shared.js へ移した、今の製品 → 同じ', real.verdict === 'moved' ? undefined : { fns: backFns.length, problems: real.problems.slice(0, 5) });
	const r = compareProducts(before, movedCopy);
	const fns = picked.filter((q) => q.x.kind === 'fn').length;
	const names = new Set(picked.flatMap((q) => q.x.names));
	check(fns >= 145 && backFns.every((n) => names.has(n)) && r.verdict === 'moved' && r.moves.filter((m) => m.kind === 'fn').length === fns * 2, '両ページで同じ関数 ' + fns + '個と定数 ' + (picked.length - fns) + '個を1つのファイルへ移した写し → 同じ', r.verdict === 'moved' ? undefined : { fns, moves: r.moves.length, problems: r.problems.slice(0, 5) });
	const h2 = new Map(movedCopy), f = picked.filter((q) => q.x.kind === 'fn')[7].x;
	const at = movedCopy.get(SHARED).indexOf('function ' + f.names[0]), body = movedCopy.get(SHARED).indexOf('{', at) + 1;
	h2.set(SHARED, movedCopy.get(SHARED).slice(0, body) + ';' + movedCopy.get(SHARED).slice(body));
	check(compareProducts(before, h2).verdict === 'different', '移した先で ' + f.names[0] + ' に1文字足した写し → 違う');
	// 移し忘れ（移した先に無い）・片方のページにだけ書き戻し
	const h3 = new Map(movedCopy); h3.set(SHARED, movedCopy.get(SHARED).replace(picked.find((q) => q.x === f).code.slice(f.node.start, f.node.end), ''));
	const lost = compareProducts(before, h3);
	check(lost.verdict === 'different' && lost.problems.some((p) => p.what.startsWith('無くなった: ' + f.names[0])), '移した先に ' + f.names[0] + ' が無い写し → 違う（無くなった）');
	const h4 = new Map(movedCopy); h4.set('special.html', movedCopy.get('special.html').toString('utf8').replace('</body>', '<script>function ' + f.names[0] + '() {}</script></body>'));
	check(compareProducts(before, h4).verdict === 'different', '片方のページに ' + f.names[0] + ' を書き戻した写し → 違う');
}

console.log('\n=== (3) 動く部分を1文字だけ変える ===');
let seed = 281;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
const flip = (c) => (/[0-8]/.test(c) ? String(Number(c) + 1) : c === '9' ? '8' : /[a-y]/i.test(c) ? String.fromCharCode(c.charCodeAt(0) + 1) : /[zZ]/.test(c) ? 'y' : c === ' ' ? '_' : 'あ' === c ? 'い' : /[^\x00-\x7f]/.test(c) ? 'あ' : null);
const mutate = (s, from, to) => { for (let k = 0; k < 50; k++) { const i = from + rnd(to - from), n = flip(s[i]); if (n && s[i - 1] !== '\\') return { s: s.slice(0, i) + n + s.slice(i + 1), i, was: s[i], now: n }; } return null; };
/** JS の文字列 code の中の、コメントでない字句（名前・数・文字列・テンプレート）を1つ選んで1文字変える。版の文字列は選ばない */
function mutateJs(code) {
	const { tokens } = parseJs(code);
	const t = tokens.filter((q) => ['name', 'num', 'string', 'template'].includes(q.type.label) && q.end > q.start && !/\d{4}-\d{2}-\d{2}/.test(code.slice(q.start, q.end)));
	for (;;) {
		const q = t[rnd(t.length)], str = q.type.label === 'string' ? 1 : 0;
		const m = q.end - str > q.start + str ? mutate(code, q.start + str, q.end - str) : null;
		if (!m) continue;
		try { parseJs(m.s); return m; } catch (e) { /* 予約語になった・構文が壊れた: 選び直す */ }
	}
}
const missed = [], count = { js: 0, inline: 0, css: 0, html: 0 };
const small = (p, extra) => new Map([[p, text(p)], ...(p.endsWith('.js') ? [['t.html', '<script src="' + p + '"></script>']] : []), ...(extra || [])]);
const tryOne = (kind, p, s, m) => {
	const a = small(p), b = new Map(a); b.set(p, s);
	count[kind]++;
	if (compareProducts(a, b).verdict !== 'different') missed.push({ p, ...m, around: s.slice(Math.max(0, m.i - 30), m.i + 30) });
};
for (const p of now.keys()) {
	if (p.endsWith('.js')) for (let k = 0; k < 4; k++) { const m = mutateJs(text(p)); tryOne('js', p, m.s, { i: m.i, was: m.was, now: m.now }); }
	if (p.endsWith('.css')) for (let k = 0; k < 12; k++) {
		const s = text(p), live = stripComments(p, s);   // 長さは変わるので、コメントを消した写しの上で変える
		const at = mutate(live, 0, live.length); if (!at || /\d{4}-\d{2}-\d{2}/.test(live.slice(at.i - 12, at.i + 12)) || /\s/.test(at.was)) { k--; continue; }
		tryOne('css', p, at.s, { i: at.i, was: at.was, now: at.now });
	}
	if (p.endsWith('.html')) {
		const s = text(p);
		for (let k = 0; k < 4; k++) {
			const codes = pageScripts(htmlTokens(s)).filter((q) => q.code).map((q) => q.code);
			if (!codes.length || s.includes('\r\n')) break;
			const code = codes[rnd(codes.length)], m = mutateJs(code);
			tryOne('inline', p, s.replace(code, () => m.s), { i: s.indexOf(code) + m.i, was: m.was, now: m.now });
		}
		for (let k = 0; k < 8; k++) {
			// 本文: コメント・script・style の外の、文字かタグの1文字
			const holes = [...s.matchAll(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi)].map((m) => [m.index, m.index + m[0].length]);
			const m = mutate(s, 0, s.length);
			if (!m || holes.some(([a, b]) => m.i >= a && m.i < b) || /\s/.test(m.was) || /[<>/]/.test(s[m.i - 1]) || /\d{4}-\d{2}-\d{2}/.test(s.slice(m.i - 12, m.i + 12))) { k--; continue; }
			tryOne('html', p, m.s, { i: m.i, was: m.was, now: m.now });
		}
	}
}
check(missed.length === 0 && count.js >= 80 && count.css >= 40 && count.html >= 40 && count.inline >= 10, '1文字だけ変えた ' + Object.values(count).reduce((a, b) => a + b) + '通り（JS のファイル ' + count.js + '・ページの中の JS ' + count.inline + '・CSS ' + count.css + '・HTML ' + count.html + '）→ 全部「違う」', missed.length ? { missed: missed.slice(0, 10), count } : undefined);
{
	// exam.html（CRLF）の中の JS も1文字ずつ
	const s = text('exam.html');
	let miss = 0;
	const a = small('exam.html');
	for (let k = 0; k < 6; k++) {
		const f = [...s.matchAll(/\r\n\t\tfunction (\w+)\(/g)], q = f[rnd(f.length)], i = q.index + q[0].length - 2;
		const b = new Map(a); b.set('exam.html', s.slice(0, i) + flip(s[i]) + s.slice(i + 1));
		if (compareProducts(a, b).verdict !== 'different') miss++;
	}
	check(miss === 0, 'exam.html（CRLF）の関数の名前を1文字変えた6通り → 全部「違う」', miss ? miss : undefined);
}
console.log('\n=== ' + (ng ? 'NG ' + ng + '件・' : '') + 'OK ' + ok + '件 ===');
process.exit(ng ? 1 : 0);
