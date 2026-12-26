// test:verify の §1〜§5 が、リファクタリングの変更を正しく数えるか（T281）と、§12・§13 の見張りが効くか（T313）の検査。
//
//   npm run test:verify-self      （約2分。製品は変えない）
//
// リポジトリの写しを output/scratch/verify-tests/ に作り、そこでわざと変えて run-verify.mjs を回し、出た行を見る。
// 写しには CLAUDE.md などが無いので「総合」は見ない（§1〜§5 と §12・§13 の行だけを見る）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ensureInternals, jsStatements, stripComments } from './lib/code.mjs';
import { readProducts, REPO, git } from './lib/source.mjs';
import { moveAll, moveBack } from './lib/sample-move.mjs';

ensureInternals();
let ok = 0, ng = 0;
const check = (c, label, d) => { if (c) ok++; else ng++; console.log((c ? '[OK] ' : '[NG] ') + label + (c ? '' : '  ' + JSON.stringify(d))); };

const DIR = path.join(REPO, 'output', 'scratch', 'verify-tests');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(path.dirname(DIR), { recursive: true });
git(['clone', '--quiet', '--shared', REPO, DIR]);
const inClone = (...a) => git(a, { cwd: DIR });
inClone('config', 'user.name', 'verify-tests');
inClone('config', 'user.email', 'verify-tests');
// 検査の道具と製品は、作業ツリーの今の中身にそろえる
fs.cpSync(path.join(REPO, 'tests'), path.join(DIR, 'tests'), { recursive: true });
const SHARED = 'js/ocr-page-shared.js';
// 同じ関数はもう SHARED へ移してある（T301〜T303）ので、両ページへ戻した写し（移す前の形）を基準にして、移す変更を試す
const now = moveBack(readProducts(null), SHARED).h;
const put = (m) => { for (const [p, c] of m) fs.writeFileSync(path.join(DIR, p), c); };
const commit = (msg) => { inClone('add', '-A'); inClone('commit', '-q', '--allow-empty', '-m', msg); };
put(now);
commit('base');
// §13 が比べる相手。写しの origin/main は手元の main を指し、古いことがあるので、今の commit にそろえる
const mainHere = () => inClone('update-ref', 'refs/remotes/origin/main', 'HEAD');
mainHere();
const reset = () => { inClone('checkout', '-q', '--', '.'); inClone('clean', '-fdq'); };
const verify = () => {
	const r = spawnSync(process.execPath, [path.join(DIR, 'tests/visual/run-verify.mjs')], { cwd: DIR, encoding: 'utf8', maxBuffer: 1 << 26 });
	const out = r.stdout.split('=== 6.')[0].split('\n');
	const part = (n) => ((r.stdout.split('\n=== ' + n + '. ')[1] || '').split('\n\n=== ')[0]).trim().split('\n').slice(1);
	return { out, ng: out.filter((l) => l.startsWith('[NG]')), has: (s) => out.some((l) => l.includes(s)), err: r.stderr, done: r.stdout.includes('=== 6.'), same: part(12), marks: part(13) };
};

const today = new Date().toLocaleDateString('sv-SE');
const VER = today + 'z', HEAD = "const OCR_PAGE_SHARED_JS_VERSION = '" + VER + "';\n";

{
	const r = verify();
	check(r.done && r.ng.length === 0 && r.has(SHARED + ' が構文エラーなし'), '何も変えない写し: §1〜§5 に NG が無い', r.ng.length ? r.ng : r.err);
}
{
	const m = new Map();
	for (const p of now.keys()) if (/\.(html|js)$/.test(p) && !/^(index\.html|js\/common\.js)$/.test(p)) m.set(p, stripComments(p, now.get(p).toString('utf8')));
	put(m);
	const r = verify();
	check(r.done && r.ng.length === 0, '全部の説明文を消した写し: §1〜§5 に NG が無い（exam.html の data-hdr-short を「失われた」と数えない）', r.ng);
	reset();
}
const moved = moveAll(now, SHARED, HEAD, VER).h;
{
	put(moved);
	const r = verify();
	check(r.done && r.ng.length === 0, '両ページで同じ関数を ' + SHARED + ' へ移した写し: §1〜§5 に NG が無い', r.ng);
	check(r.has('[移動] special.html から') && r.has('[移動] exam.html から'), '移った目印を [移動] の行に出す', r.out.filter((l) => l.includes('移動')));
	check(r.has('special.html の ocr-page-shared.js の ?v= が ' + VER) && r.has('exam.html の ocr-page-shared.js の ?v= が ' + VER) && r.has(SHARED + ' が構文エラーなし') && r.has(SHARED + ' に版の定数'), '新しいファイルの版と構文を見ている', r.out.filter((l) => l.includes('shared')));
	commit('moved');
}
{
	// 移したあとの commit から: 版を下げる・画面の要素を本当に消す・共通ファイルの目印を消す
	const s = moved.get(SHARED), html = moved.get('special.html');
	const id = [...s.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]).find((x) => html.includes(' id="' + x + '"') && !html.includes("getElementById('" + x + "')"));
	const data = [...new Set([...s.matchAll(/\b(data-[a-z0-9-]+)/g)].map((m) => m[1]))].pop();
	put([[SHARED, s.replace(VER, '2020-01-01a').replaceAll(data, 'data-zz')], ['special.html', html.replace(' id="' + id + '"', ' ')]]);
	const r = verify();
	check(r.ng.some((l) => l.includes(SHARED + ' の版が HEAD から逆行していない')), '共通ファイルの版を下げた写し → NG', r.ng);
	check(r.ng.some((l) => l.includes('special.html の ocr-page-shared.js の ?v=')) && r.ng.some((l) => l.includes('exam.html の ocr-page-shared.js の ?v=')), '共通ファイルの版と ?v= がずれた写し → NG', r.ng);
	check(!!id && r.ng.some((l) => l.includes('special.html の id が1つも失われていない') && l.includes(id)), '画面の要素（#' + id + '）を消した写し → 共通ファイルに探す所が残っていても NG', r.ng);
	check(r.ng.some((l) => l.includes(SHARED + ' の data-* が1つも失われていない') && l.includes(data)), '共通ファイルから ' + data + ' を消した写し → NG', r.ng);
	reset();
}
{
	fs.rmSync(path.join(DIR, SHARED));
	const r = verify();
	check(r.ng.some((l) => l.includes(SHARED + ' はまだ無く、どのページも読んでいない')), 'ページが読むのに共通ファイルが無い写し → NG', r.ng);
	reset();
	put([[SHARED, moved.get(SHARED).replace(HEAD, '') + '\nfunction (']]);
	put([['exam.html', moved.get('exam.html').replace(/[\t ]*<script src="js\/ocr-page-shared[^\n]*\n/, '')]]);
	const q = verify();
	check(q.ng.some((l) => l.includes('に版の定数')), '共通ファイルに版の定数が無い写し → NG', q.ng);
	check(q.ng.some((l) => l.includes(SHARED + ' が構文エラーなし')), '共通ファイルの構文が壊れた写し → NG', q.ng);
	check(q.ng.some((l) => l.includes('exam.html の ocr-page-shared.js の ?v=')), 'exam.html が共通ファイルを読まない写し → NG', q.ng);
}
{
	// T310: core が作る部品の見た目の指定（js/uma-skill-deck-styles.js）を読み忘れた・core より後に読む・lab/ のモックが core だけを読む写し
	reset();
	const TAG = /[\t ]*<script src="js\/uma-skill-deck-styles[^\n]*\n/, line = TAG.exec(moved.get('special.html').toString())[0], deck = String(moved.get('uma-skill-deck.html'));
	put([['special.html', String(moved.get('special.html')).replace(TAG, '')], ['uma-skill-deck.html', deck.replace(TAG, '').replace(/([\t ]*<script src="js\/uma-skill-deck-core[^\n]*\n)/, (m) => m + line)],
		['lab/t310-mock.html', '<script src="../js/uma-skill-deck-core.js?v=x"></script>\n']]);
	const r = verify(), l = r.ng.find((x) => x.includes('js/uma-skill-deck-styles.js）を core.js より前に読む')) || '', bad = l.slice(l.lastIndexOf('[{'));
	check(r.ng.some((x) => x.includes('special.html の uma-skill-deck-styles.js の ?v=')), '見た目の指定のファイルを読み忘れた写し → NG', r.ng);
	check(['special.html', 'uma-skill-deck.html', 'lab/t310-mock.html'].every((p) => bad.includes('"' + p + '"')) && !bad.includes('card-event-input'), '読み忘れ・順の逆・lab/ のモックの読み忘れを、core を読む全ページの検査が名指しする', l);
}
{
	// T313: 見張り2つ。今の製品（関数を共通のファイルへ移してある形）を基準にして、わざと崩す
	reset();
	const real = readProducts(null), str = (p) => real.get(p).toString('utf8');
	put(real);
	commit('real');
	mainHere();
	const FN = '\nfunction watchSampleA(list) {\n\tconst out = [];\n\tfor (const x of list) if (x && x.id) out.push(x.id + 1); // 説明\n\treturn out;\n}\n';
	const FN2 = FN.replace('watchSampleA', 'watchSampleB').replace(' // 説明', '').replace('\tconst out = [];\n', '\tconst out  =  [];\n\n');
	const add = (p, code) => { const s = str(p), i = s.lastIndexOf('</script>'); return [p, s.slice(0, i) + code + s.slice(i)]; };
	const sharedSrc = str(SHARED).replace(/\r\n/g, '\n'), copied = jsStatements(sharedSrc, SHARED).filter((x) => x.kind === 'fn' && x.endLine - x.line > 5)[0];
	const copy = '\n' + sharedSrc.slice(copied.node.start, copied.node.end) + '\n', name = copied.names[0];
	{
		const r = verify();
		check(r.same.length === 1 && r.same[0].startsWith('[OK]') && r.marks.length === 1 && r.marks[0].startsWith('[OK]'), '今の製品: 見張り2つとも、[OK] の1行だけを出す', [r.same, r.marks]);
	}
	put([add('special.html', FN + copy + '\nfunction watchShortA() { return false; }\n'), add('exam.html', FN2 + '\n// 名前の変更だけ\nfunction watchShortB() { return false; }\n')]);
	{
		const r = verify(), t = r.same.join('\n');
		check(r.same[0].startsWith('[NG]') && t.includes('watchSampleA') && t.includes('watchSampleB') && t.includes('js/ocr-page-shared.js に1つだけ書いて'), '両ページに、名前と説明文だけ違う同じ関数を書いた写し → NG と、場所・直し方', r.same);
		check(t.includes(' ' + name) && t.includes('共通のファイルの ' + name + ' を使う'), '共通のファイルの関数（' + name + '）をページにも書いた写し → NG と、場所・直し方', r.same);
		check(!t.includes('watchShort') && r.same[0].includes('"2組"'), '中身が「return false;」だけの、名前の違う関数は数えない', r.same);
		check(r.marks.length === 1 && r.marks[0].startsWith('[OK]'), '印の無い説明文を足しただけでは、経緯の知らせは出ない', r.marks);
	}
	reset();
	{
		// 説明文に印を足す・文字列の中と版は数えない・同じ印の行を別のファイルへ移すだけなら数えない
		const from = 'js/uma-skill-deck-core.js', line = str(from).split(/\r?\n/).find((l) => /^\s*(?:\/\/|\*).*\bC-\d+/.test(l) && !/\*\//.test(l));
		put([add('special.html', "\n// T9999 で直した（決定 9998・2026-01-02 おいもさん）\nconst watchText = 'T9997 2026-01-03'; // js/x.js?v=2026-01-04a\n"),
			[from, str(from).replace(line, line.replace(/C-\d+/g, ''))], add('exam.html', '\n// ' + line.trim().replace(/^(?:\/\/|\*)/, '') + '\n')]);
		const r = verify(), t = r.marks.join('\n');
		check(r.marks[0].startsWith('[警告]') && ['T9999 +1', '決定9998 +1', '2026-01-02 +1', 'special.html:', '直し方'].every((s) => t.includes(s)), '説明文に管理番号・決定の番号・日付を足した写し → 知らせと、場所・直し方', r.marks);
		check(!/T9997|2026-01-03|2026-01-04/.test(r.marks[0]) && !/C-\d+ \+/.test(r.marks[0]), '文字列の中・ファイルの版・別のファイルへ移した説明文は数えない', r.marks);
		check(!r.marks.some((l) => l.startsWith('[NG]')) && r.same[0].startsWith('[OK]'), '経緯の知らせでは止めない（NG を出さない）', r.marks);
	}
}
{
	// T342: 更新履歴の書き忘れ。写しに本当に commit して、その差で検査を回す
	reset();
	put(readProducts(null));
	commit('real');
	mainHere();
	const start = String(inClone('rev-parse', 'HEAD')).trim(), LOG = 'js/update-log.js', src = fs.readFileSync(path.join(DIR, LOG), 'utf8'), page = fs.readFileSync(path.join(DIR, 'special.html'), 'utf8');
	const day = (n) => new Date(Date.now() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10).replace(/-/g, '/');
	const at = page.lastIndexOf('</script>'), changed = page.slice(0, at) + '\nwindow.t9001Sample = 1;\n' + page.slice(at);
	const row = (date, text = '試しの行。') => src.replace(/(LOG\s*=\s*\[)/, "$1\n{ date: '" + date + "', tools: 'UmaStar', text: '" + text + "', task: 'T9001' },");
	const run = (files, msg) => {
		inClone('checkout', '-q', '--detach', start);
		put(files);
		commit(msg);
		const r = spawnSync(process.execPath, [path.join(DIR, 'tests/refactor/check-update-log.mjs')], { cwd: DIR, encoding: 'utf8' });
		return { code: r.status, out: r.stdout + r.stderr };
	};
	const is = (label, r, code, text) => check(r.code === code && r.out.includes(text), '更新履歴: ' + label, r);
	const P = ['special.html', changed];
	check(row(day(0)) !== src, '更新履歴: 試しの行を足せている', LOG);
	is('製品が変わり、行も理由も無い → 止まる', run([P], '[T9001] change'), 1, '[NG] T9001: 製品が変わったのに');
	is('行がある → 通る', run([P, [LOG, row(day(0))]], '[T9001] change'), 0, '[OK] T9001: 履歴に 1行');
	is('理由がある → 通る', run([P], '[T9001] change\n\nUpdate-Log: none internal - sample'), 0, '[OK] T9001: 載せない（internal: sample）');
	is('理由の種類が決まりに無い → 止まる', run([P], '[T9001] change\n\nUpdate-Log: none other - sample'), 1, '[NG] T9001: 製品が変わったのに');
	is('別の作業の行しか無い → 止まる', run([P, [LOG, row(day(0))]], '[T9002] change'), 1, '[NG] T9002: 製品が変わったのに');
	is('説明文だけの変更 → 行が無くても通る', run([['special.html', page.slice(0, at) + '\n// sample\n' + page.slice(at)]], '[T9001] comment'), 0, '[OK] T9001: 利用者に届く中身は変わっていない');
	is('足した行の日付が古い → 止まる', run([P, [LOG, row(day(0)).replace("date: '" + day(0) + "', tools: 'UmaStar', text: '試しの行。'", "date: '2020/01/01', tools: 'UmaStar', text: '試しの行。'")]], '[T9001] change'), 1, '[NG] ');
	is('行の文に作業の番号がある → 止まる', run([P, [LOG, row(day(0), 'T9001 の行。')]], '[T9001] change'), 1, '[NG] 更新履歴の行の形');
}
fs.rmSync(DIR, { recursive: true, force: true });
console.log('\n=== ' + (ng ? 'NG ' + ng + '件・' : '') + 'OK ' + ok + '件 ===');
process.exit(ng ? 1 : 0);
