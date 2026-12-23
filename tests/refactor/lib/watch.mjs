// test:verify の見張り2つ（§12・§13）の中身（T313）。中身を渡すと当たった所を返すだけで、読み書きも表示もしない。
// 使うもの: watch-cli.mjs。決まりは tests/refactor/README.md の「見張り」。
import { stripComments } from './code.mjs';
import { functionsOf } from './functions.mjs';

const text = (m, p) => String(m.get(p)).replace(/\r\n?/g, '\n');

// ── 見張り1: 両ページ・共通ファイルに、同じ中身の関数が2か所以上ある ──
export const PAGES = ['special.html', 'exam.html'];
export const SHARED = 'js/ocr-page-shared.js';
/** 中身の字句がこの数より少ない関数は、名前も同じときだけ数える（「return false;」だけのような関数は、別の役目でもたまたま同じになる） */
export const SHORT = 8;

/** @returns {{ name, file, line, lines, shared }[][]} 同じ中身の関数の組 */
export function sameFunctions(files) {
	const by = new Map();
	for (const file of [...PAGES, SHARED]) {
		if (!files.has(file)) continue;
		for (const f of functionsOf(file, text(files, file))) {
			const k = f.bodyKey + (f.size < SHORT ? '\u0003' + f.name : '');
			if (!by.has(k)) by.set(k, []);
			by.get(k).push({ name: f.name, file, line: f.line, lines: f.lines, shared: file === SHARED });
		}
	}
	// 1つのファイルの中だけで同じものは見ない（見張るのは、ページどうし・ページと共通ファイルの重なり）
	return [...by.values()].filter((g) => new Set(g.map((f) => f.file)).size > 1);
}

// ── 見張り2: 説明文の中の、作業の経緯の印（管理番号・決定の番号・日付）が増えた ──
export const isWatched = (p) => /\.(?:html|js|css)$/.test(p) && !p.startsWith('data/');
// 日付の後ろに英字が付くものはファイルの版（?v= など）なので数えない
const MARK = /(?<![\w-])(?:T\d{2,4}(?!\w)|C-\d+|20\d\d-\d\d-\d\d(?![\w-]))|決定 ?\d{1,4}(?![\d-])/g;
const marksIn = (s) => [...s.matchAll(MARK)].map((m) => m[0].replace(/^決定 /, '決定'));

/** 説明文の中の印: { mark, file, line, text }[] */
function commentMarks(file, src) {
	const live = stripComments(file, src).split('\n'), out = [];
	src.split('\n').forEach((l, i) => {
		const all = marksIn(l);
		if (!all.length) return;
		const rest = marksIn(live[i]);
		for (const mark of all) { const k = rest.indexOf(mark); if (k >= 0) rest.splice(k, 1); else out.push({ mark, file, line: i + 1, text: l.trim() }); }
	});
	return out;
}

/**
 * 印ごとに、全部のファイルを合わせた数を前と比べ、増えた印だけを返す（説明文を別のファイルへ移しただけなら増えない）。
 * @returns {{ mark, added, places: { file, line, text }[] }[]} places … 前には無かった行
 */
export function newMarks(before, after) {
	const files = [...new Set([...before.keys(), ...after.keys()])].filter((p) => isWatched(p) && !(before.has(p) && after.has(p) && text(before, p) === text(after, p)));
	const marks = (m) => files.filter((p) => m.has(p)).flatMap((p) => commentMarks(p, text(m, p)));
	const old = marks(before), now = marks(after);
	const oldLines = new Set(old.map((x) => x.mark + '\u0001' + x.text));
	return [...new Set(now.map((x) => x.mark))].map((mark) => {
		const here = now.filter((x) => x.mark === mark), fresh = here.filter((x) => !oldLines.has(mark + '\u0001' + x.text));
		return { mark, added: here.length - old.filter((x) => x.mark === mark).length, places: (fresh.length ? fresh : here).map(({ file, line, text: t }) => ({ file, line, text: t })) };
	}).filter((x) => x.added > 0);
}
