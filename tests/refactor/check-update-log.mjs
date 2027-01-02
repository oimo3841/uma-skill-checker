// 更新履歴（js/update-log.js）の書き忘れを止める検査。test:verify の §14 が呼ぶ。決まりは README.md。
//   node tests/refactor/check-update-log.mjs [--base=origin/main] [--head=HEAD]
// 公開する commit を作業の番号（[T○○]・[DA○○]）ごとにまとめ、製品の動く部分が変わった作業に、
// 更新履歴の行か「載せない理由」が無ければ止める。
// 「変わったか」は check:same と同じ見分け（検査・説明文・版の番号・関数の移動だけなら、変わっていない）。
import vm from 'node:vm';
import { ensureInternals } from './lib/code.mjs';
import { compareProducts } from './lib/same.mjs';
import { readProducts, git } from './lib/source.mjs';

ensureInternals();
const LOG_FILE = 'js/update-log.js';
const TOOLS = ['UmaStar', 'UmaExam', 'Deck', '全ツール', 'UmaSimple'];
const TEXT_MAX = 65;
const NONE = /^Update-Log: none (internal|hidden|minor) - (.+)$/m;   // 見えない・まだ隠している・比べないと分からない微調整
const opt = (n, d) => { const a = process.argv.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const base = String(git(['merge-base', opt('base', 'origin/main'), opt('head', 'HEAD')])).trim(), head = opt('head', 'HEAD');
const jst = (days) => new Date(Date.now() + 9 * 3600e3 - days * 864e5).toISOString().slice(0, 10).replace(/-/g, '/');
let ng = 0;
const sha = (r) => String(git(['rev-parse', '--short', r])).trim();
const check = (ok, text) => { if (!ok) ng++; console.log((ok ? '[OK] ' : '[NG] ') + text); };

function rowsAt(ref) {
	const buf = readProducts(ref, undefined, (p) => p === LOG_FILE).get(LOG_FILE);
	if (!buf) return [];
	const box = { window: {} };
	vm.runInNewContext(String(buf), box);
	return JSON.parse(JSON.stringify(box.window.UmaUpdateLog.LOG));
}
const key = (r) => [r.date, r.tools, r.text, r.task].join('\n');
const now = rowsAt(head), was = rowsAt(base), before = new Set(was.map(key));
const added = now.filter((r) => !before.has(key(r)));

const bad = now.filter((r, i) => !/^\d{4}\/\d{2}\/\d{2}$/.test(r.date) || (i && r.date > now[i - 1].date) || !r.tools.split('・').every((t) => TOOLS.includes(t))
	|| !r.task || !r.text.endsWith('。') || r.text.length > TEXT_MAX || /\b(?:T|DA|C-)\d+|commit|push/.test(r.text));
check(!bad.length, '更新履歴の行の形（新しい順・ツール名・作業の番号・' + TEXT_MAX + '字まで・内部の言葉なし）' + bad.map((r) => '\n     ' + r.date + ' ' + r.text).join(''));
// 前からある行の文だけを直したとき（日付と作業の番号が同じ）と、はじめて一覧を入れるときは、日付を見ない
// 今どちらかのサイトで公開中の版にある行は、比べる土台（origin/main）に無くても公開した日のままでよい。
// 63b96951＝今のサイト、413eb868＝新しいサイト（2027/01/02 に公開した版）。origin/main がこの公開より前で止まっているため。
const PUBLISHED = ['63b96951', '413eb868'];
const shown = new Set(PUBLISHED.flatMap((r) => { try { return rowsAt(r).map(key); } catch (e) { return []; } }));
const late = added.filter((r) => !shown.has(key(r)) && ![jst(0), jst(1)].includes(r.date) && was.length && !was.some((w) => w.date === r.date && w.task === r.task));
check(!late.length, '足した行の日付が、公開する日（日本時間）' + late.map((r) => '\n     ' + r.date + ' ' + r.text + ' → ' + jst(0)).join(''));

const works = new Map();
console.log('     比べた範囲: ' + sha(base) + '..' + sha(head) + '（commit していない変更は見ていない）');
for (const c of String(git(['rev-list', '--reverse', '--no-merges', base + '..' + head])).split('\n').filter(Boolean)) {
	const msg = String(git(['show', '-s', '--format=%B', c])), id = (/^\[((?:T|DA)\d+)/.exec(msg) || [])[1] || '番号なし';
	if (!works.has(id)) works.set(id, { commits: [], changed: false, none: null });
	const w = works.get(id), m = NONE.exec(msg);
	w.commits.push(c.slice(0, 7));
	if (m) w.none = m[1] + ': ' + m[2];
	const notLog = (p) => p !== LOG_FILE;
	w.changed = w.changed || compareProducts(readProducts(c + '^', undefined, notLog), readProducts(c, undefined, notLog)).verdict === 'different';
}
for (const [id, w] of works) {
	const rows = added.filter((r) => r.task.split(' ').includes(id));
	if (!w.changed) console.log('[OK] ' + id + ': 利用者に届く中身は変わっていない（' + w.commits.join(' ') + '）');
	else if (rows.length) console.log('[OK] ' + id + ': 履歴に ' + rows.length + '行\n     ' + rows.map((r) => r.tools + '：' + r.text).join('\n     '));
	else if (w.none) console.log('[OK] ' + id + ': 載せない（' + w.none + '）');
	else check(false, id + ': 製品が変わったのに、更新履歴の行も、載せない理由も無い（' + w.commits.join(' ') + '）\n     直し方: ' + LOG_FILE + ' に1行足す。載せないなら commit の文に「Update-Log: none internal|hidden|minor - 理由」');
}
console.log(ng ? '=== 更新履歴: NG ===' : '=== 更新履歴: OK ===');
process.exit(ng ? 1 : 0);
