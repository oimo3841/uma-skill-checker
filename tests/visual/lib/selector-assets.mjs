// test:verify §3・§4 が使う、目印（id・data-*・class）の数え方（T281 で run-verify.mjs から分けた。検査: tests/refactor/run-verify-tests.mjs）。
//
//  - 説明文（コメント）の中にしか無いものは数えない。数えると、説明文を消しただけで「失われた」になる。
//  - ページから共通ファイル（js/ocr-page-shared.js など）へ移ったものは「失われた」と数えない。
//    ただし、共通ファイルに同じ使われ方で在ることを見る（id は「要素を作る所 id="x"」と「探す所 getElementById('x')」を別に数える。
//    要素を消したのに、共通ファイルに探す所だけが残っている、という事故を見逃さないため）。

/** class 属性に現れるトークン（テンプレート内の ${...} は除く） */
export function classes(src) {
	const out = new Set();
	for (const m of src.matchAll(/class\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
		for (const t of (m[1] || m[2] || '').split(/\s+/)) {
			if (!t || t.includes('${') || ['+', "'", ':', '?'].includes(t)) continue;
			out.add(t);
		}
	}
	return out;
}
const idDefs = (s) => new Set([...s.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const idUses = (s) => new Set([...s.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]));
export const ids = (s) => new Set([...idDefs(s), ...idUses(s)]);
export const datas = (s) => new Set([...s.matchAll(/\b(data-[a-z0-9-]+)/g)].map((m) => m[1]));

/**
 * 失われた目印。before・after はコメントを除いたページの中身、shared は、いまの共通ファイル（コメントを除いたもの）の中身。
 * @returns {{ ids: string[], datas: string[], moved: string[] }} moved は共通ファイルへ移ったもの
 */
export function lostSelectors(before, after, shared = '') {
	const lostId = [], lostData = [], moved = [];
	const now = ids(after), sd = idDefs(shared), su = idUses(shared), bd = idDefs(before), bu = idUses(before);
	for (const x of ids(before)) {
		if (now.has(x)) continue;
		if ((!bd.has(x) || sd.has(x)) && (!bu.has(x) || su.has(x))) moved.push(x);
		else lostId.push(x);
	}
	const nd = datas(after), dd = datas(shared);
	for (const x of datas(before)) if (!nd.has(x)) (dd.has(x) ? moved : lostData).push(x);
	return { ids: lostId, datas: lostData, moved };
}
