// 製品のファイルの前後を比べ、「説明文だけの差」「関数を移しただけの差」「違う」を判定する（T281）。
// 迷うものは「違う」に倒す。判定の決まりは tests/refactor/README.md。
import { jsStatements, pureInit, cssNormal, htmlTokens, keepWsRule, pageScripts, isJsScript, toLf } from './code.mjs';

/** 比べる対象（公開される製品のファイル）か */
export const isProduct = (p) => /^(?:[^/]+\.html|css\/.+|js\/.+|data\/.+|img\/.+|[^/]+\.json)$/.test(p) && !/^(?:package(?:-lock)?|\.[^/]*)\.json$/.test(p) && !p.startsWith('.');

const eolOf = (s) => { const crlf = (s.match(/\r\n/g) || []).length, lf = (s.match(/\n/g) || []).length - crlf; return crlf && lf ? 'CRLF と LF が混ざる' : crlf ? 'CRLF' : lf ? 'LF' : 'なし'; };
const short = (s) => { s = String(s).replace(/[\u0001-\u0003]/g, ' ').replace(/\s+/g, ' '); return s.length > 90 ? s.slice(0, 90) + '…' : s; };
const stName = (s) => (s.names.length ? s.names.join('・') : short(s.texts.join(' ')));
const verOf = (s) => [...s.matchAll(/([A-Z0-9_]+_VERSION = '|[\w-]+\.(?:js|css|html)\?v=|--[\w-]*css-version:\s*")(\d{4}-\d{2}-\d{2}[a-z]*)/g)].map((m) => m[1].replace(/ = '$|:\s*"$|\?v=$/, '') + ' ' + m[2]);

function firstDiff(a, b) {
	let i = 0;
	while (i < a.texts.length && i < b.texts.length && a.texts[i] === b.texts[i]) i++;
	const at = (x) => (i < x.texts.length ? { line: x.lines[i], text: short(x.texts.slice(i, i + 6).join(' ')) } : { line: x.endLine, text: '（終わり。または、改行の位置で文の切れ目が変わった）' });
	return { before: at(a), after: at(b) };
}

/**
 * @param {Map<string,string|Buffer>} base 直す前の製品のファイル（パス→中身）
 * @param {Map<string,string|Buffer>} head 直したあと
 * @returns {{ verdict: 'identical'|'comments'|'moved'|'different', files: object[], moves: object[], versions: object[], notes: string[] }}
 */
export function compareProducts(base, head) {
	const files = [], problems = [], versions = [], notes = [], moves = [];
	const bad = (file, what, detail) => problems.push({ file, what, ...(detail || {}) });
	const T = (m, p) => { const v = m.get(p); return v === undefined ? null : typeof v === 'string' ? v : v.toString('utf8'); };
	const all = [...new Set([...base.keys(), ...head.keys()])].sort();
	const pages = all.filter((p) => p.endsWith('.html'));
	const wsRule = keepWsRule([base, head].flatMap((m) => [...m.keys()].flatMap((p) => (p.endsWith('.css') ? [T(m, p)] : p.endsWith('.html') ? [...T(m, p).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((x) => x[1]) : []))));

	const same = (p) => { const a = base.get(p), b = head.get(p); return a !== undefined && b !== undefined && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0; };
	const changed = all.filter((p) => !same(p));
	if (!changed.length) return { verdict: 'identical', files, moves, versions, notes, problems };

	const stCache = new Map();
	const statements = (side, id, code) => {
		const k = side + '|' + id;
		if (!stCache.has(k)) stCache.set(k, jsStatements(code, id));
		return stCache.get(k);
	};
	const keysOf = (l) => l.map((s) => s.key).join('\u0004');

	/** HTML の、JS の中身を除いた字句の並び。added（新しく足した <script src>）は抜いてから比べる */
	const htmlSeq = (tokens, dropSrc) => {
		const out = [];
		for (let i = 0; i < tokens.length; i++) {
			const t = tokens[i];
			if (t.t === 'tag' && t.name === 'script' && t.open && dropSrc) {
				const src = (/\bsrc="([^"?]*)/.exec(t.v) || [])[1];
				if (src && dropSrc.has(src)) { i += 2; continue; }   // 開くタグ・（空の）中身・閉じるタグ
			}
			if (t.t === 'raw') { out.push(t.name === 'script' && isJsScript(t.attrs) ? 'JS' : t.name === 'style' ? 'CSS ' + cssNormal(t.v) : 'RAW ' + t.v); continue; }
			const v = t.t + '\u0001' + t.v;
			const prev = out[out.length - 1];
			// 足した <script> を抜くと、前後の空白の文字が2つ並ぶ
			if (t.t === 'text' && !t.keep && prev && prev.startsWith('text\u0001')) out[out.length - 1] = (prev + t.v).replace(/ +/g, ' ');
			else out.push(v);
		}
		return out;
	};

	// ── ファイルごと ──
	const jsDiffer = new Set();     // 中身の違う（または足した・消した）JS のファイルとページ
	const addedScripts = new Map(); // ページ → 足した <script src>
	for (const p of changed) {
		const a = T(base, p), b = T(head, p);
		const text = /\.(html|js|css|json)$/.test(p);
		if (a !== null && b !== null && text) {
			const ea = eolOf(a), eb = eolOf(b);
			if (ea !== eb) bad(p, '行の終わりの形が変わった（' + ea + ' → ' + eb + '）');
			const va = verOf(a), vb = verOf(b);
			const gone = va.filter((x) => !vb.includes(x)), came = vb.filter((x) => !va.includes(x));
			if (gone.length || came.length) versions.push({ file: p, before: gone, after: came });
		}
		if (p.endsWith('.js')) {
			if (a !== null && b !== null && keysOf(statements('base', p, a)) === keysOf(statements('head', p, b))) { files.push({ file: p, kind: 'comments' }); continue; }
			jsDiffer.add(p);
			files.push({ file: p, kind: a === null ? 'added' : b === null ? 'removed' : 'js' });
			continue;
		}
		if (a === null || b === null) { bad(p, a === null ? 'ファイルが増えた' : 'ファイルが消えた'); files.push({ file: p, kind: 'different' }); continue; }
		if (p.endsWith('.css')) {
			const na = cssNormal(a), nb = cssNormal(b);
			if (na === nb) files.push({ file: p, kind: 'comments' });
			else { let i = 0; while (na[i] === nb[i]) i++; bad(p, 'CSS が違う', { before: short(na.slice(Math.max(0, i - 40), i + 50)), after: short(nb.slice(Math.max(0, i - 40), i + 50)) }); files.push({ file: p, kind: 'different' }); }
			continue;
		}
		if (p.endsWith('.html')) {
			const ta = htmlTokens(a, wsRule), tb = htmlTokens(b, wsRule);
			const sa = pageScripts(ta), sb = pageScripts(tb);
			const add = sb.filter((s) => s.src && !sa.some((q) => q.src === s.src));
			const dropSrc = new Set(add.map((s) => s.src));
			const ha = htmlSeq(ta), hb = htmlSeq(tb, dropSrc);
			let i = 0;
			while (i < ha.length && ha[i] === hb[i]) i++;
			const htmlOk = i === ha.length && i === hb.length;
			if (!htmlOk) bad(p, 'HTML（またはページの中の CSS）が違う', { before: short(ha.slice(i, i + 3).join(' ⏐ ')), after: short(hb.slice(i, i + 3).join(' ⏐ ')) });
			for (const s of add) if (!s.plain || !s.src.startsWith('js/')) bad(p, '足した <script src="' + s.src + '"> が、順番どおりに動く読み方でないか、js/ の外にある');
			if (add.length) addedScripts.set(p, add.map((s) => s.src));
			const ia = sa.filter((s) => s.code !== undefined), ib = sb.filter((s) => s.code !== undefined);
			const jsSame = !add.length && ia.length === ib.length && ia.every((s, k) => keysOf(statements('base', p + '#' + k, s.code)) === keysOf(statements('head', p + '#' + k, ib[k].code)));
			if (!jsSame) jsDiffer.add(p);
			files.push({ file: p, kind: !htmlOk ? 'different' : jsSame ? 'comments' : 'js' });
			continue;
		}
		bad(p, 'コメントの無い種類のファイル（データ・画像）の中身が違う');
		files.push({ file: p, kind: 'different' });
	}

	// ── 関数の移動 ── ページごとに、読む JS をすべて並べて、いちばん外側の文の集まりとして比べる
	const covered = new Set();
	if (jsDiffer.size) for (const page of pages) {
		const a = T(base, page), b = T(head, page);
		if (a === null || b === null) continue;
		const load = (side, m, html) => pageScripts(htmlTokens(html, wsRule)).filter((s) => s.src === undefined || m.has(s.src)).map((s) => {
			const id = s.src !== undefined ? s.src : page + '#' + s.inline;
			return { id, plain: s.plain, line0: s.line ? s.line - 1 : 0, list: statements(side, id, s.src !== undefined ? T(m, s.src) : s.code) };
		});
		const A = load('base', base, a), B = load('head', head, b);
		if (![...A, ...B].some((s) => jsDiffer.has(s.id) || jsDiffer.has(s.id.replace(/#\d+$/, '')))) continue;
		for (const s of [...A, ...B]) covered.add(s.id.replace(/#\d+$/, ''));
		const pos = new Map(B.map((s, i) => [s.id, i]));
		const flat = (S) => S.flatMap((s) => s.list.map((x) => ({ x, sid: s.id, line: s.line0 + x.line, script: s })));
		const fa = flat(A), fb = flat(B);
		const group = (l) => { const m = new Map(); for (const q of l) { if (!m.has(q.x.key)) m.set(q.x.key, []); m.get(q.x.key).push(q); } return m; };
		const ga = group(fa), gb = group(fb);
		const lost = [], came = [], moved = [];
		for (const k of new Set([...ga.keys(), ...gb.keys()])) {
			const x = [...(ga.get(k) || [])], y = [...(gb.get(k) || [])];
			for (let i = x.length - 1; i >= 0; i--) { const j = y.findIndex((q) => q.sid === x[i].sid); if (j >= 0) { x.splice(i, 1); y.splice(j, 1); } }
			while (x.length && y.length) moved.push({ from: x.shift(), to: y.shift() });
			lost.push(...x); came.push(...y);
		}
		const where = (q) => q.sid.replace(/#\d+$/, '') + ' ' + q.line + '行';
		// 新しいファイルの版の定数だけは、足してよい
		const cameReal = came.filter((q) => !(!base.has(q.sid) && q.x.kind === 'decl' && q.x.names.length === 1 && /_JS_VERSION$/.test(q.x.names[0]) && q.x.texts.includes("'<版>'")));
		for (const l of lost) {
			const c = cameReal.find((q) => !q.used && q.x.names.length && q.x.names.join() === l.x.names.join()) || (l.x.names.length ? null : cameReal.find((q) => !q.used && q.sid === l.sid && !q.x.names.length));
			if (c) { c.used = true; const d = firstDiff(l.x, c.x); bad(l.sid.replace(/#\d+$/, ''), '中身が変わった: ' + stName(l.x), { page, before: where({ sid: l.sid, line: l.script.line0 + d.before.line }) + ': ' + d.before.text, after: where({ sid: c.sid, line: c.script.line0 + d.after.line }) + ': ' + d.after.text }); }
			else bad(l.sid.replace(/#\d+$/, ''), '無くなった: ' + stName(l.x), { page, before: where(l) });
		}
		for (const c of cameReal) if (!c.used) bad(c.sid.replace(/#\d+$/, ''), '増えた: ' + stName(c.x), { page, after: where(c) });

		// 移した文が、動かしても同じ結果になるものか
		const movedB = new Set(moved.map((m) => m.to.x)), movedA = new Set(moved.map((m) => m.from.x));
		const strict = (S, id) => S.find((s) => s.id === id).list.some((x) => x.directive === 'use strict');
		const namesIn = (S) => { const m = new Map(); S.forEach((s, i) => s.list.forEach((x, j) => x.names.forEach((n) => { if (!m.has(n)) m.set(n, []); m.get(n).push({ i, j, x }); }))); return m; };
		const na = namesIn(A), nb = namesIn(B);
		for (const m of moved) {
			const nm = stName(m.from.x), f = m.to.sid;
			const ng = (why) => bad(m.from.sid.replace(/#\d+$/, ''), '移すと動きが変わりうる: ' + nm + '（' + why + '）', { page, before: where(m.from), after: where(m.to) });
			if (m.from.x.kind === 'other') { ng('関数・定数でない文は、動く順番が変わる'); continue; }
			if (!m.from.script.plain || !m.to.script.plain) ng('defer・async の付いたスクリプト');
			if (!pos.has(m.from.sid)) ng('元のスクリプトが、ページから消えた');
			else if (pos.get(m.to.sid) >= pos.get(m.from.sid)) ng('移した先が、元より後に読まれる');
			if (strict(A, m.from.sid) !== strict(B, m.to.sid)) ng("'use strict' の有無が、元と移した先で違う");
			if (m.from.x.kind === 'decl') {
				const refs = [];
				if (m.from.x.declKind === 'var' || !m.from.x.node.declarations.every((d) => d.id.type === 'Identifier' && pureInit(d.init, refs))) ng('値を作るときに、ほかの処理を呼ぶか、ほかの値の中を読む');
				const ti = pos.get(m.to.sid), tj = B[ti].list.indexOf(m.to.x);
				for (const r of refs) {
					if (['undefined', 'NaN', 'Infinity'].includes(r)) continue;
					const d = nb.get(r) || [];
					if (!(d.length === 1 && d[0].x.declKind !== 'let' && d[0].x.declKind !== 'var' && (d[0].i < ti || (d[0].i === ti && (d[0].x.kind === 'fn' || d[0].j < tj))))) ng('値を作るのに使う ' + r + ' が、移した先より前に決まっていない');
				}
			}
			moves.push({ page, name: nm, kind: m.from.x.kind, from: m.from.sid.replace(/#\d+$/, ''), to: f, line: m.from.line, toLine: m.to.line });
		}
		// 同じ名前が2か所以上で決められているときは、後のものが勝つ順番が同じか
		for (const [n, l] of nb) {
			const o = na.get(n) || [];
			if ((l.length > 1 || o.length > 1) && l.map((q) => q.x.key).join('\u0004') !== o.map((q) => q.x.key).join('\u0004') && l.some((q) => movedB.has(q.x))) bad(page, '同じ名前が2か所以上にあり、どれが効くかが変わる: ' + n);
		}
		// 関数でない文の順番（移した定数を除く）は、スクリプトごとに前と同じか
		for (const s of A) {
			const t = B.find((q) => q.id === s.id);
			const sa = s.list.filter((x) => x.kind !== 'fn' && !movedA.has(x)), sb = t ? t.list.filter((x) => x.kind !== 'fn' && !movedB.has(x)) : [];
			if (sa.length === sb.length && sa.some((x, i) => x.key !== sb[i].key) && [...sa].map((x) => x.key).sort().join() === [...sb].map((x) => x.key).sort().join()) {
				const i = sa.findIndex((x, k) => x.key !== sb[k].key);
				bad(s.id.replace(/#\d+$/, ''), '文の順番が変わった: ' + stName(sa[i]), { page });
			}
		}
		// 前からあるスクリプトの読む順番
		const oa = A.map((s) => s.id), ob = B.map((s) => s.id).filter((id) => oa.includes(id));
		if (oa.join() !== ob.join()) bad(page, 'スクリプトの読む順番が変わったか、減った', { before: oa.join(' → '), after: ob.join(' → ') });
	}
	for (const p of jsDiffer) if (p.endsWith('.js') && !covered.has(p)) bad(p, 'どのページも <script src> で読んでいない JS が変わった（移動かどうかを確かめられない）');

	// 同じことを2つのページで言わない
	const seen = new Map();
	for (const q of problems) { const k = q.file + '|' + q.what + '|' + (q.before || '') + '|' + (q.after || ''); if (!seen.has(k)) seen.set(k, { ...q, pages: q.page ? [q.page] : [] }); else if (q.page) seen.get(k).pages.push(q.page); }
	const uniq = [...seen.values()];
	const verdict = uniq.length ? 'different' : jsDiffer.size ? 'moved' : 'comments';
	return { verdict, files, moves, versions, notes, problems: uniq };
}

export { toLf };
