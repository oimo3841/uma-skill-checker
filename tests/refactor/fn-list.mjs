// special.html と exam.html の両方にある同じ名前の関数を並べ、検査が一度も動かしていないものを出す（T281）。
//
//   1) 検査を回しながら、動いた関数を書き残す（検査のファイルは変えない。書き残す仕掛けは lib/fn-cover.mjs）
//        UMA_FN_COVER=output/scratch/fn-cover node --import ./tests/refactor/lib/fn-cover.mjs tests/visual/run-smoke.mjs --only=…
//      ほかの検査（tests/ocr/run-ocr-tests.mjs など、Playwright の chromium.launch を使うもの）も同じ形で回せる。何回かに分けてよい（足し合わせる）。
//   2) npm run list:fn                       … 数と、まだ動いていない関数の名前
//      npm run list:fn -- --blocks           … まだ動いていない関数の名前が本文に出てくる塊の番号（次に回す塊の候補）
//      npm run list:fn -- --json=<path>      … 全部の関数を JSON で書く
//      npm run list:fn -- --dir=<フォルダ>   … 書き残した先（既定 output/scratch/fn-cover）
//
// 「動いた」は、関数が1回でも呼ばれたこと。結果を確かめたことではない。
// 「動いていない」は、回した検査の中で動かなかったこと。全部の塊を回していなければ、残りの塊が動かしているかもしれない（回した塊の数を一緒に出す）。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ensureInternals, htmlTokens, jsStatements, pageScripts } from './lib/code.mjs';
import { REPO } from './lib/source.mjs';

ensureInternals();
const args = process.argv.slice(2);
const opt = (n, d) => { const a = args.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const dir = path.resolve(REPO, opt('dir', 'output/scratch/fn-cover'));

/** ページの中の、いちばん外側の関数: 名前 → { key, sizes（記録に出る中身の字数）, lines, line } */
function functionsOf(file) {
	const out = new Map();
	for (const s of pageScripts(htmlTokens(fs.readFileSync(path.join(REPO, file), 'utf8')))) {
		if (s.src) continue;
		for (const st of jsStatements(s.code, file)) {
			const init = st.kind === 'decl' && st.node.declarations.length === 1 ? st.node.declarations[0].init : null;
			const fn = st.kind === 'fn' ? st.node : init && /^(?:Arrow)?FunctionExpression$/.test(init.type) ? init : null;
			if (!fn) continue;
			const n = fn.end - fn.start;
			// async の関数は、記録の始まりが async の語の前か後かが形で違うので、両方を当てる
			out.set(st.names[0], { key: st.key, sizes: fn.async ? [n, n - 'async '.length] : [n], line: s.line + st.line - 1, lines: st.endLine - st.line + 1 });
		}
	}
	return out;
}
const S = functionsOf('special.html'), E = functionsOf('exam.html');

const hit = new Map(), blocks = new Set(), others = new Set();
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl')) : []) {
	for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean)) {
		const r = JSON.parse(line);
		if (r.block) blocks.add(r.block); else if (!r.run.startsWith('run-smoke.mjs')) others.add(r.run.trim());
		for (const h of r.hits) { if (!hit.has(h)) hit.set(h, new Set()); if (r.block) hit.get(h).add(r.block); }
	}
}
const ran = (page, name, f) => f.sizes.some((n) => hit.has(page + '|' + name + '|' + n));
const list = [...S.keys()].filter((n) => E.has(n)).map((name) => ({
	name, same: S.get(name).key === E.get(name).key, special: ran('special', name, S.get(name)), exam: ran('exam', name, E.get(name)),
	specialLine: S.get(name).line, examLine: E.get(name).line, lines: [S.get(name).lines, E.get(name).lines],
}));

let total = '?';
try { total = execFileSync(process.execPath, ['tests/visual/run-smoke.mjs', '--list-json'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 }).split('BLOCK_LIST ')[1]; total = JSON.parse(total).length; } catch (e) { /* 数が出せないだけ */ }
console.log('関数: UmaStar ' + S.size + '個・UmaExam ' + E.size + '個。同じ名前 ' + list.length + '個（中身も同じ ' + list.filter((x) => x.same).length + '個・違う ' + list.filter((x) => !x.same).length + '個）');
console.log('記録: test:visual の塊 ' + blocks.size + '個／全部で ' + total + '個' + (others.size ? '、ほかの検査 ' + others.size + '本（' + [...others].join('／') + '）' : ''));
for (const [label, same] of [['中身も同じ', true], ['中身が違う', false]]) {
	const g = list.filter((x) => x.same === same);
	const show = (t, f) => { const a = g.filter(f); console.log('  ' + t + ' ' + a.length + '個' + (a.length ? ': ' + a.map((x) => x.name).join(' ') : '')); };
	console.log('■ ' + label + ' ' + g.length + '個（両方のページで動いた ' + g.filter((x) => x.special && x.exam).length + '個）');
	show('どちらのページでも動いていない', (x) => !x.special && !x.exam);
	show('UmaStar だけで動いた', (x) => x.special && !x.exam);
	show('UmaExam だけで動いた', (x) => !x.special && x.exam);
}
if (args.includes('--blocks')) {
	// 塊の場所は test:select の一覧（番号・見出し・ファイル:始まり-終わり）から取る
	const idx = execFileSync(process.execPath, ['scripts/select-blocks.mjs', '--list'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').map((l) => /^(\d+)\t.*\t(\S+):(\d+)-(\d+)\s*$/.exec(l)).filter(Boolean)
		.map((m) => ({ no: Number(m[1]), text: fs.readFileSync(path.join(REPO, m[2]), 'utf8').split('\n').slice(m[3] - 1, m[4]).join('\n') }));
	console.log('■ まだ動いていない関数の名前が本文に出てくる塊（回した塊を除く）');
	for (const x of list.filter((y) => !y.special || !y.exam)) {
		const re = new RegExp('(?<![\\w$])' + x.name.replace(/\$/g, '\\$') + '(?![\\w$])');
		const nos = idx.filter((b) => !blocks.has(b.no) && re.test(b.text)).map((b) => b.no);
		if (nos.length) console.log('  ' + x.name + ': ' + nos.join(','));
	}
}
if (opt('json')) fs.writeFileSync(path.resolve(REPO, opt('json')), JSON.stringify({ blocks: [...blocks].sort((a, b) => a - b), others: [...others], list }, null, 1));
