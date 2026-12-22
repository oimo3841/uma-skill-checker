// 製品の動く部分が、直す前と同じかを判定する（T281）。
//
//   npm run check:same                                 … origin/main と作業ツリーを比べる
//   npm run check:same -- --base=<commit> --head=<commit>
//   npm run check:same -- --expect=comments            … 説明文だけの作業。関数の移動も「違う」にする
//   npm run check:same -- --json=<出力先>              … 結果を JSON にも書く
//
// 終わりの値: 0 = 同じ（バイトまで同じ・説明文だけの差・関数を移しただけの差）、1 = 違う。決まりは README.md。
import fs from 'node:fs';
import { ensureInternals } from './lib/code.mjs';
import { compareProducts } from './lib/same.mjs';
import { readProducts, git } from './lib/source.mjs';

ensureInternals();
const args = process.argv.slice(2);
const opt = (n, d) => { const a = args.filter((x) => x.startsWith('--' + n + '=')).pop(); return a ? a.slice(n.length + 3) : d; };
const unknown = args.filter((a) => !/^--(base|head|expect|json)=/.test(a));
const expect = opt('expect', 'any');
if (unknown.length || !['any', 'comments'].includes(expect)) { console.error('知らない指定です: ' + (unknown.join(' ') || '--expect=' + expect)); process.exit(2); }
const baseRef = opt('base', 'origin/main'), headRef = opt('head', null);

const t0 = Date.now();
const r = compareProducts(readProducts(baseRef), readProducts(headRef));
console.log('前: ' + baseRef + '（' + String(git(['rev-parse', '--short', baseRef])).trim() + '）／後: ' + (headRef ? headRef + '（' + String(git(['rev-parse', '--short', headRef])).trim() + '）' : '作業ツリー'));
const LABEL = { comments: '説明文・空白・版だけの差', js: 'JS に説明文以外の差', added: '足した JS', removed: '消した JS', different: '違う' };
for (const f of r.files) console.log('  ' + f.file + ': ' + LABEL[f.kind]);
if (r.versions.length) {
	console.log('版の差（判定には数えない）:');
	for (const v of r.versions) console.log('  ' + v.file + ': ' + ([...new Set(v.before)].join('、') || 'なし') + ' → ' + ([...new Set(v.after)].join('、') || 'なし'));
}
if (r.moves.length) {
	const by = new Map();
	for (const m of r.moves) { const k = m.page + ': ' + m.from + ' → ' + m.to; if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
	console.log('移した文:');
	for (const [k, l] of by) console.log('  ' + k + '  関数 ' + l.filter((m) => m.kind === 'fn').length + '個・定数など ' + l.filter((m) => m.kind !== 'fn').length + '個: ' + l.map((m) => m.name).join(' '));
}
let ng = r.verdict === 'different';
if (r.problems.length) {
	console.log('違う所（' + r.problems.length + '件' + (r.problems.length > 60 ? '。先頭の60件だけ' : '') + '）:');
	for (const p of r.problems.slice(0, 60)) {
		console.log('  [違う] ' + p.file + ': ' + p.what + (p.pages.length ? '〔' + p.pages.join('・') + '〕' : ''));
		if (p.before) console.log('      前: ' + p.before);
		if (p.after) console.log('      後: ' + p.after);
	}
}
if (expect === 'comments' && r.verdict === 'moved') { ng = true; console.log('  [違う] 説明文だけの作業（--expect=comments）なのに、関数が移っている'); }
if (opt('json', null)) fs.writeFileSync(opt('json'), JSON.stringify(r, null, '\t'));
const WORD = { identical: '同じ（バイトまで同じ）', comments: '同じ（説明文・空白・版だけの差）', moved: '同じ（関数と定数を移しただけの差）', different: '違う' };
console.log('=== 判定: ' + (ng ? '違う' : WORD[r.verdict]) + ' ===  ' + ((Date.now() - t0) / 1000).toFixed(1) + '秒');
process.exit(ng ? 1 : 0);
