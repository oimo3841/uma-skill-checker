// JS・CSS・HTML を「コメントと空白を除いた、動く部分の並び」に直す部品（T281）。
// 使うもの: check-same.mjs（前後の比べ）・strip-cli.mjs（test:verify がコメントを除くとき）・fn-list.mjs（関数の一覧）。
//
// JS の構文を読む部品は Node に付いている acorn を使う（新しいパッケージを入れないため）。
// Node を --expose-internals 付きで起動したときだけ読めるので、入口のファイルは ensureInternals() を最初に呼ぶ。
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);

/** --expose-internals が無ければ、付けて自分を起動し直す（終わりの値もそのまま返す） */
export function ensureInternals() {
	if (process.execArgv.includes('--expose-internals')) return;
	const r = spawnSync(process.execPath, ['--expose-internals', '--no-warnings', ...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit' });
	process.exit(r.status === null ? 1 : r.status);
}

let acorn = null;
function getAcorn() {
	if (acorn) return acorn;
	try { acorn = require('internal/deps/acorn/acorn/dist/acorn'); } catch (e) {
		throw new Error('Node に付いている acorn を読めません（Node ' + process.version + '）。--expose-internals 付きで起動したか、Node の版が変わっていないかを見てください: ' + e.message);
	}
	return acorn;
}

export const toLf = (s) => s.replace(/\r\n?/g, '\n');

// ── 版の文字列 ──
// 直したファイルは版を上げる決まり（恒久ルール4）なので、JS・CSS の版だけは「差」に数えず、別に一覧にする。
// データの版（MASTER_JSON_VERSION・DATA_JSON_VERSIONS）は含めない。データの更新は「違う」と出す。
const VER = String.raw`\d{4}-\d{2}-\d{2}[a-z]*`;
const VER_NAME = /^(?:[A-Z0-9_]+_(?:JS|CSS)_VERSION|DECK_ALPHA_(?:CORE|DATA)_VERSION)$/;
const URL_VER = new RegExp('(\\.(?:js|css|html)\\?v=)' + VER, 'g');
const normUrlVer = (s) => s.replace(URL_VER, '$1<版>');

// ── JS ──
export function parseJs(src, name = '') {
	const comments = [], tokens = [];
	let ast;
	try {
		ast = getAcorn().parse(src, { ecmaVersion: 'latest', sourceType: 'script', locations: true, onComment: comments, onToken: tokens });
	} catch (e) { throw new Error((name ? name + ': ' : '') + 'JS を読めません: ' + e.message); }
	return { ast, comments, tokens: tokens.filter((t) => t.type.label !== 'eof') };
}

/** 構文の木の形だけ（値は字句の並びで比べる）。改行の位置で文の切れ目が変わった場合を拾うために要る */
function shape(node) {
	if (Array.isArray(node)) return '[' + node.map(shape).join(',') + ']';
	if (!node || typeof node !== 'object') return '';
	if (typeof node.type !== 'string') return '';
	let out = node.type + '(';
	for (const k of Object.keys(node)) {
		if (k === 'type' || k === 'start' || k === 'end' || k === 'loc' || k === 'range' || k === 'value' && node.type !== 'Property' && node.type !== 'MethodDefinition' && node.type !== 'PropertyDefinition') continue;
		const v = node[k];
		if (v && typeof v === 'object' && (Array.isArray(v) || typeof v.type === 'string')) out += k + ':' + shape(v) + ';';
		else if (typeof v === 'boolean') out += k + '=' + v + ';';
	}
	return out + ')';
}

function tokenTexts(src, tokens) {
	const out = [];
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i];
		let s = src.slice(t.start, t.end);
		if (t.type.label === 'string' && i >= 2 && src.slice(tokens[i - 1].start, tokens[i - 1].end) === '='
			&& VER_NAME.test(src.slice(tokens[i - 2].start, tokens[i - 2].end)) && new RegExp('^[\'"]' + VER + '[\'"]$').test(s)) s = "'<版>'";
		else if (t.type.label === 'string' || t.type.label === 'template') s = normUrlVer(s);
		out.push(t.type.label === 'template' ? '`' + s : s);
	}
	return out;
}

/**
 * JS を、いちばん外側の文ごとに分ける。
 * 返す各要素: { key（中身。コメント・空白・位置を含まない）, texts, kind: 'fn'|'decl'|'other', names, declKind, node, line }
 */
export function jsStatements(rawSrc, name = '') {
	const src = toLf(rawSrc);
	const { ast, tokens } = parseJs(src, name);
	const texts = tokenTexts(src, tokens);
	const list = [];
	let ti = 0;
	for (const n of ast.body) {
		const from = ti;
		while (ti < tokens.length && tokens[ti].start < n.end) ti++;
		const tx = texts.slice(from, ti);
		const fn = n.type === 'FunctionDeclaration';
		const decl = n.type === 'VariableDeclaration';
		list.push({
			key: tx.join('\u0001') + '\u0002' + shape(n), texts: tx, lines: tokens.slice(from, ti).map((t) => t.loc.start.line), starts: tokens.slice(from, ti).map((t) => t.start),
			kind: fn ? 'fn' : decl ? 'decl' : 'other', declKind: decl ? n.kind : null,
			names: fn || n.type === 'ClassDeclaration' ? [n.id.name] : decl ? n.declarations.flatMap((d) => patternNames(d.id)) : [],
			node: n, line: n.loc.start.line, endLine: n.loc.end.line, directive: n.directive || null,
		});
	}
	return list;
}
/** いちばん外側の文が関数（function 文か、関数を1つだけ入れた定数）なら、その関数の構文の木を返す */
export function functionNode(st) {
	const init = st.kind === 'decl' && st.node.declarations.length === 1 ? st.node.declarations[0].init : null;
	return st.kind === 'fn' ? st.node : init && /^(?:Arrow)?FunctionExpression$/.test(init.type) ? init : null;
}

/** 関数の、名前と書き方（function か => か）を除いた中身の鍵。size は中身の字句の数 */
export function functionBody(st, fn) {
	const inside = (n) => st.texts.filter((t, i) => st.starts[i] >= n.start && st.starts[i] < n.end).map((t) => (t === st.names[0] ? '<自分>' : t));
	const body = inside(fn.body);
	return { bodyKey: [!!fn.async, !!fn.generator, ...fn.params.map((p) => inside(p).join('\u0001')), body.join('\u0001'), shape(fn.params), shape(fn.body)].join('\u0002'), size: body.length };
}

function patternNames(p) {
	if (!p) return [];
	if (p.type === 'Identifier') return [p.name];
	if (p.type === 'ObjectPattern') return p.properties.flatMap((q) => patternNames(q.type === 'RestElement' ? q.argument : q.value));
	if (p.type === 'ArrayPattern') return p.elements.flatMap(patternNames);
	if (p.type === 'AssignmentPattern') return patternNames(p.left);
	if (p.type === 'RestElement') return patternNames(p.argument);
	return [];
}

/** 値を作るだけで、ほかに何も起こさない式か（動かしても同じ結果になる定数か）。refs に、読む名前を足す */
export function pureInit(n, refs) {
	if (!n) return true;
	const all = (a) => a.every((x) => pureInit(x, refs));
	switch (n.type) {
	case 'Literal': case 'FunctionExpression': case 'ArrowFunctionExpression': return true;
	case 'Identifier': refs.push(n.name); return true;
	case 'TemplateLiteral': return all(n.expressions);
	case 'UnaryExpression': return n.operator !== 'delete' && pureInit(n.argument, refs);
	case 'BinaryExpression': case 'LogicalExpression': return pureInit(n.left, refs) && pureInit(n.right, refs);
	case 'ConditionalExpression': return all([n.test, n.consequent, n.alternate]);
	case 'ArrayExpression': return all(n.elements);
	case 'ObjectExpression': return n.properties.every((p) => p.type === 'Property' && (!p.computed || pureInit(p.key, refs)) && pureInit(p.value, refs));
	case 'NewExpression': return n.callee.type === 'Identifier' && ['Set', 'Map', 'WeakSet', 'WeakMap'].includes(n.callee.name) && all(n.arguments);
	case 'CallExpression': return n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.object.name === 'Object' && n.callee.property.name === 'freeze' && all(n.arguments);
	default: return false;
	}
}

// ── CSS ──
/** CSS を、コメントと意味の無い空白を除いた文字列に直す（文字列・url() の中はそのまま） */
export function cssNormal(rawSrc) {
	const src = toLf(rawSrc);
	const parts = [];   // { s, lit }・' '（空白）・''（コメント。間に空白が無い）
	let i = 0, buf = '';
	const flush = () => { if (buf) { parts.push({ s: buf }); buf = ''; } };
	while (i < src.length) {
		const c = src[i];
		if (c === '/' && src[i + 1] === '*') {
			flush(); const e = src.indexOf('*/', i + 2); parts.push({ gap: '' }); i = e < 0 ? src.length : e + 2;
		} else if (c === '"' || c === "'") {
			flush(); let j = i + 1;
			while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
			parts.push({ s: src.slice(i, j + 1), lit: true }); i = j + 1;
		} else if (/^url\(\s*[^"'\s]/i.test(src.slice(i, i + 40)) && !/[\w-]/.test(src[i - 1] || ' ')) {
			flush(); const e = src.indexOf(')', i); parts.push({ s: src.slice(i, e + 1), lit: true }); i = e + 1;
		} else if (/\s/.test(c)) { flush(); parts.push({ gap: ' ' }); i++; } else { buf += c; i += 1; if (c === '\\') buf += src[i++] || ''; }
	}
	flush();
	let out = '', gap = null;
	for (const p of parts) {
		if ('gap' in p) { gap = gap === ' ' || p.gap === ' ' ? ' ' : ''; continue; }
		if (gap !== null) {
			const l = out.slice(-1), r = p.s[0];
			// { } ; の隣の空白は意味を持たない。コメントだけで区切られた所は、つなぐと別の語になるときだけ印を残す
			if (l === '' || '{};'.includes(l) || '{};'.includes(r)) { /* 何も足さない */ }
			else if (gap === ' ') out += ' ';
			else if (/[\w\-#@.%\\+*/<!|~^$=&\u0080-\uffff]/.test(l) && /[\w\-#@.%\\(+*/<!|~^$=&\u0080-\uffff]/.test(r)) out += '\u0003';
		}
		out += p.s; gap = null;
	}
	return normUrlVer(out).replace(new RegExp('(--(?:common|uma-components|uma-shell|deck-alpha)-css-version:\\s*)"' + VER + '"', 'g'), '$1"<版>"');
}

// ── HTML ──
const RAW = new Set(['script', 'style', 'textarea', 'title']);
/**
 * HTML を字句に分ける。コメントは落とす。
 * { t: 'tag', name, open, attrs, v } / { t: 'text', v } / { t: 'raw', name, attrs, v, line }（script・style・textarea・title の中身）
 * keepWs … 空白をそのまま比べる要素か（(名前, 属性) => 真偽）
 */
export function htmlTokens(rawSrc, keepWs = () => false) {
	const src = toLf(rawSrc);
	const out = [];
	let i = 0, text = '';
	let keep = null;   // { name, depth }: 空白をそのまま比べる要素の中
	const flush = () => { if (text) { out.push({ t: 'text', v: keep ? text : text.replace(/[ \t\n\f]+/g, ' '), keep: !!keep }); text = ''; } };
	while (i < src.length) {
		if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i + 4); i = e < 0 ? src.length : e + 3; continue; }
		if (src[i] === '<' && /[a-zA-Z/!?]/.test(src[i + 1] || '')) {
			flush();
			let j = i + 1, q = null;
			for (; j < src.length; j++) { const c = src[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
			const raw = src.slice(i, j + 1);
			const m = /^<(\/?)([a-zA-Z][^\s/>]*)/.exec(raw);
			const name = m ? m[2].toLowerCase() : raw.slice(0, 2), open = !!m && !m[1];
			// 引用符の外の空白は1つにそろえる
			const v = normUrlVer(raw.replace(/"[^"]*"|'[^']*'|\s+/g, (s) => (/^\s/.test(s) ? ' ' : s)).replace(/ (?=\/?>$)/, ''));
			out.push({ t: 'tag', name, open, v });
			i = j + 1;
			if (keep && name === keep.name) { keep.depth += open ? 1 : -1; if (keep.depth === 0) keep = null; } else if (!keep && open && keepWs(name, raw)) keep = { name, depth: 1 };
			if (open && RAW.has(name)) {
				const re = new RegExp('</' + name + '(?=[\\s/>])', 'gi'); re.lastIndex = i;
				const e = re.exec(src), end = e ? e.index : src.length;
				out.push({ t: 'raw', name, attrs: raw, v: src.slice(i, end), line: src.slice(0, i).split('\n').length });
				i = end;
			}
			continue;
		}
		text += src[i++];
	}
	flush();
	// 前後がタグの、空白だけの文字: 有るか無いかは比べる（inline の要素の間のすき間になる）
	return out;
}

/** white-space: pre 系を付ける class・id・要素名を CSS の文字列から集める（そこだけは空白をそのまま比べる） */
export function keepWsRule(cssSources) {
	const names = new Set();
	for (const s of cssSources) {
		for (const m of cssNormal(s).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
			if (!/white-space(?:-collapse)?:\s*(?:pre|break-spaces)/.test(m[2])) continue;
			for (const sel of m[1].split(',')) for (const k of (sel.trim().split(/[\s>+~]+/).pop() || '').matchAll(/([.#])([\w-]+)/g)) names.add(k[1] + k[2]);
		}
	}
	return (name, tag) => {
		if (name === 'pre' || name === 'textarea' || /whitespace-(?:pre|break-spaces)|white-space\s*:\s*(?:pre|break-spaces)/.test(tag)) return true;
		const cls = (/\bclass\s*=\s*"([^"]*)"/.exec(tag) || [])[1] || '', id = (/\bid\s*=\s*"([^"]*)"/.exec(tag) || [])[1];
		return cls.split(/\s+/).some((c) => names.has('.' + c)) || (!!id && names.has('#' + id));
	};
}

const attrOf = (tag, n) => { const m = new RegExp('\\s' + n + '(?:\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+)))?(?=[\\s/>])', 'i').exec(tag); return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null; };
export const isJsScript = (tag) => { const t = attrOf(tag, 'type'); return t === null || t === '' || /^(?:text|application)\/javascript$/i.test(t); };

/** ページが読む JS を、読む順に並べる: { src: 'js/x.js' } か { inline: 番号, code, line }。plain は defer・async・module の無い、順番どおりに動く読み方か */
export function pageScripts(tokens) {
	const list = [];
	let inl = 0;
	for (const t of tokens) {
		if (t.t !== 'raw' || t.name !== 'script' || !isJsScript(t.attrs)) continue;
		const s = attrOf(t.attrs, 'src');
		const plain = attrOf(t.attrs, 'defer') === null && attrOf(t.attrs, 'async') === null;
		if (s !== null) list.push({ src: s.replace(/\?.*$/, ''), plain });
		else list.push({ inline: inl++, code: t.v, line: t.line, plain });
	}
	return list;
}

// ── コメントを除いた写し ──
// 行の番号を変えないよう、コメントの中の改行は残す。
const blank = (s) => ' ' + s.replace(/[^\r\n]/g, '');
export function stripJs(src, name) {
	const { comments } = parseJs(src, name);
	let o = '', i = 0;
	for (const c of comments) { o += src.slice(i, c.start) + blank(src.slice(c.start, c.end)); i = c.end; }
	return o + src.slice(i);
}
export function stripCss(src) {
	return src.replace(/"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|\/\*[\s\S]*?\*\//g, (m) => (m.startsWith('/*') ? blank(m) : m));
}
export function stripHtml(src, name) {
	return src.replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2\s*>)|<!--[\s\S]*?-->/gi, (m, open, tag, body, close) => {
		if (!open) return blank(m);
		if (tag.toLowerCase() === 'style') return open + stripCss(body) + close;
		return open + (isJsScript(open) ? stripJs(body, name) : body) + close;
	});
}
export const stripComments = (name, src) => (/\.html$/.test(name) ? stripHtml(src, name) : /\.css$/.test(name) ? stripCss(src) : /\.m?js$/.test(name) ? stripJs(src, name) : src);
