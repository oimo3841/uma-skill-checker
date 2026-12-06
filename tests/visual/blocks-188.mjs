// T216（2026-11-25・決定 912・913）: 決まりの一覧（tests/visual/design-spec.json）の確かめ。ブラウザは開かない（製品の CSS の文字を読むだけ）。
// run-smoke.mjs の末尾から register188() で呼ばれる（塊の見出しはすべて「T216」で始まる。`npm run test:visual -- --only=T216` で回せる）。
//
// 角の丸みの方針（デ106）。T234（2026-12-06・決定 968・969）で、違いの一覧 47〜53・55 の8種の部品を製品に入れた
// （corner.applied=true・corner.scope='parts'）。範囲が「部品だけ」の間、検査は appliedScope の部品の規則が 3px であることを製品の CSS から読んで要求する（(2)）。
// 8種以外の宣言は、おいもさんが範囲を決めるまで要求しない。scope を 'all' にすると、(3) の形（例外以外で 3px でない宣言が NG）が製品に当たる。
// 例外の確かめは、一覧の写し（メモリの上で崩したもの）で NG が出ることで示す。

import { loadSpec, item, value, scanRadii, cornerViolations, roundCounts, isExceptionSelector, hasPart, alignProblem, cornerApplied, cornerPartsOnly, scopeViolations } from './lib/design-spec.mjs';

export async function register188(env) {
	const { block, assert, REPO_ROOT } = env;
	const clone = (o) => JSON.parse(JSON.stringify(o));

	await block('T216(1) 決まりの一覧: すべての項目に デ○○ の番号・答え・原文があり、値のある項目は読める', async () => {
		const spec = loadSpec();
		const ids = Object.keys(spec.items);
		assert(ids.length >= 20, 'T216(1): 項目が20以上ある', ids.length);
		const bad = ids.filter((id) => { const it = spec.items[id]; return !it.de || !it.answer || !it.quote || !it.topic || !it.kind; });
		assert(bad.length === 0, 'T216(1): 全項目に de・topic・answer・quote・kind がある', bad);
		let ok = true; const miss = [];
		for (const id of ids) { try { if (spec.items[id].value !== undefined) value(spec, id); } catch (e) { ok = false; miss.push(id); } }
		assert(ok, 'T216(1): value のある項目は value() で読める', miss);
		assert(item(spec, 'de60').value.align === 'bottom-left', 'T216(1): デ60「↺ は左下」', item(spec, 'de60').value);
		assert(item(spec, 'toolCorner').value === '3px' && item(spec, 'de62').value === '3px' && item(spec, 'd920').value === '3px', 'T216(1): 道具の部品・帯のボタン・★の表の枠は 3px', null);
		assert(item(spec, 'de105').value === '6px' && item(spec, 'de105').selector === '.stitch-wire-sheet', 'T216(1): デ105「模式図の紙は 6px」', item(spec, 'de105'));
		assert(item(spec, 'd919').value.radius === '0px' && item(spec, 'd919').value.shadow === 'none', 'T216(1): 919「PC の見出しは角なし・影なし」', item(spec, 'd919').value);
		assert(typeof item(spec, 'de106').quote === 'string' && item(spec, 'de106').quote.includes('3px に統一'), 'T216(1): デ106 の原文が入っている', null);
	});

	await block('T216(2) 角の方針は「8種の部品を適用」: 部品の規則がすべて 3px（製品の CSS から読む）／部品以外は要求しない／円・錠剤形の宣言の数が一覧と同じ', async () => {
		const spec = loadSpec();
		const scan = scanRadii(REPO_ROOT);
		assert(scan.length > 200, 'T216(2): 製品から border-radius の宣言を拾えている（200件以上）', scan.length);
		assert(spec.corner.status === 'applied-parts' && cornerApplied(spec) === true && cornerPartsOnly(spec) === true, 'T234(2): 方針の状態は「8種の部品を適用（scope=parts）」（範囲を広げるときは、この確かめも直す）', [spec.corner.status, spec.corner.scope]);
		const sv = scopeViolations(spec, REPO_ROOT);
		const parts = spec.corner.appliedScope;
		assert(parts.length === 10 && new Set(parts.map((p) => p.diffNo)).size === 8, 'T234(2): 適用の部品は違いの一覧 47〜53・55 の8種（47・48・49・50・51・52・53・55）', parts.map((p) => p.diffNo));
		const none = Object.entries(sv.found).filter(([, n]) => n < 1).map(([k]) => k);
		assert(none.length === 0, 'T234(2): 部品ごとに、製品の CSS の中で border-radius を持つ規則が1つ以上見つかる（見つからない部品は検査が空振り）', none);
		assert(sv.violations.length === 0, 'T234(2): 8種の部品の規則はすべて 3px（0 と 3px だけの複数の値を含む）', sv.violations.map((d) => d.file + ':' + d.line + ' ' + d.selector + ' ' + d.value));
		assert(cornerViolations(spec, scan).length === 0, 'T234(2): 範囲が部品だけの間、部品以外の宣言は要求しない（cornerViolations が 0）', cornerViolations(spec, scan).length);
		const have = roundCounts(scan);
		const want = spec.corner.roundDeclCounts;
		const diff = [...new Set([...Object.keys(have), ...Object.keys(want)])].filter((k) => (have[k] || 0) !== (want[k] || 0)).map((k) => k + ': 製品 ' + (have[k] || 0) + '・一覧 ' + (want[k] || 0));
		assert(diff.length === 0, 'T216(2): 円・錠剤形（50%・999px 以上）の宣言のファイルごとの数が、一覧（corner.roundDeclCounts）と同じ。増えたら一覧（roundComponents・roundDeclCounts）に足す', diff);
		const sheet = scan.filter((d) => hasPart(d.selector, '.stitch-wire-sheet'));
		assert(sheet.length >= 1 && sheet.every((d) => d.value === '6px'), 'T216(2): .stitch-wire-sheet は製品で 6px（デ105）', sheet.map((d) => d.file + ':' + d.line + ' ' + d.value));
		const tbl = scan.filter((d) => hasPart(d.selector, '.rc-tbl-wrap'));
		assert(tbl.length >= 1 && tbl.every((d) => d.value === '3px'), 'T216(2): .rc-tbl-wrap は製品で 3px（920）', tbl.map((d) => d.file + ':' + d.line + ' ' + d.value));
	});

	await block('T216(3) 例外の確かめ: 一覧の写しを崩すと NG が出る（模式図の紙の例外を外す・円の例外を外す・紙の値を変える）／適用に切り替えた写しでは 3px でない製品の値が NG', async () => {
		const scan = scanRadii(REPO_ROOT);
		const applied = (mut) => { const s = loadSpec(); s.corner.applied = true; s.corner.scope = 'all'; if (mut) mut(s); return cornerViolations(s, scan); };   // T234: 全部に広げた写し（製品の scope は parts）
		const base = applied();
		assert(base.length > 0, '(c) 適用に切り替えた写しでは、3px でない製品の値が NG になる（検査が働く）', base.length);
		assert(base.filter((d) => d.kind === 'round' || hasPart(d.selector, '.stitch-wire-sheet')).length === 0, '(c) 適用でも、円・錠剤形と、値が 6px の模式図の紙は NG にならない', base.filter((d) => d.kind === 'round' || hasPart(d.selector, '.stitch-wire-sheet')).length);
		const noSheet = applied((s) => { s.corner.exceptions.sheet.selectors = []; });
		assert(noSheet.length === base.length + scan.filter((d) => hasPart(d.selector, '.stitch-wire-sheet')).length, '(a) 模式図の紙（.stitch-wire-sheet）の例外を外した写しでは、紙の 6px が NG になる', noSheet.length - base.length);
		const sheet5 = applied((s) => { s.corner.exceptions.sheet.value = '5px'; });
		assert(sheet5.length > base.length, '(a) 例外の部品の角を 6px から 5px に変えた写しでは、紙の 6px が NG になる', sheet5.length - base.length);
		const noRound = applied((s) => { s.corner.exceptions.round.enabled = false; });
		assert(noRound.length === base.length + scan.filter((d) => d.kind === 'round').length, '(a) 円・錠剤形の例外を外した写しでは、円形の部品が NG になる', noRound.length - base.length);
		const tgt2 = applied((s) => { s.corner.target = '2px'; });
		assert(tgt2.length > base.length, '(a) 目標の値を 3px から 2px に変えた写しでは、3px の部品が NG になる', tgt2.length - base.length);
		// 未適用に戻すと、崩した写しでも要求しない（(b)）
		const off = loadSpec(); off.corner.applied = false; off.corner.exceptions.round.enabled = false; off.corner.exceptions.sheet.selectors = [];
		assert(cornerViolations(off, scan).length === 0, '(b) 未適用の間は、例外を崩した写しでも製品が OK（要求しない）', cornerViolations(off, scan).length);
		// T234: 範囲が「部品だけ」の確かめ。部品の写しを崩すと NG が出る（検査が働く）／製品の本物は OK
		const partsSpec = (mut) => { const s = loadSpec(); if (mut) mut(s); return scopeViolations(s, REPO_ROOT); };
		assert(partsSpec().violations.length === 0, 'T234(3) 部品だけの適用で、製品の本物は NG なし', partsSpec().violations.length);
		assert(partsSpec((s) => { s.corner.target = '2px'; }).violations.length > 0, 'T234(3) 目標を 3px から 2px に変えた写しでは、3px の部品が NG になる', partsSpec((s) => { s.corner.target = '2px'; }).violations.length);
		const moved = partsSpec((s) => { s.corner.appliedScope.push({ file: 'exam.html', selector: '#exam-highlight-grid', diffNo: 0 }); });
		assert(moved.violations.some((d) => d.selector === '#exam-highlight-grid') || moved.found['exam.html #exam-highlight-grid'] > 0, 'T234(3) 8px の規則を持つ部品を足した写しでは、その規則が NG になる（検査が部品の規則を読めている）', moved.violations.map((d) => d.selector));
		const ghost = partsSpec((s) => { s.corner.appliedScope.push({ file: 'exam.html', selector: '.t234-no-such-part', diffNo: 0 }); });
		assert(ghost.found['exam.html .t234-no-such-part'] === 0, 'T234(3) 存在しない部品を足した写しは「規則が見つからない」（0 件）で気づける', ghost.found['exam.html .t234-no-such-part']);
		const scopeAllOnProduct = (() => { const s = loadSpec(); s.corner.scope = 'all'; return cornerViolations(s, scan).length; })();
		assert(scopeAllOnProduct > 0, 'T234(3) 範囲を all に広げた写しでは、部品以外の 3px でない宣言が NG になる（残りの件数: ' + scopeAllOnProduct + '）', scopeAllOnProduct);
		// 例外のセレクタの見分け
		const spec = loadSpec();
		assert(isExceptionSelector(spec, '.stitch-wire-sheet') === 'sheet' && isExceptionSelector(spec, '.stitch-wire-bar') === 'canvas-schema' && isExceptionSelector(spec, '.w2-btn') === 'canvas-schema' && isExceptionSelector(spec, '.hbtn') === null,
			'T216(3): 例外のセレクタの見分け（紙＝sheet・小窓の模式図＝canvas-schema・ふつうの部品＝null）', null);
	});

	await block('T216(4) 置き場所の決まり（デ60）: 左下の部品は右下の決まりで NG・右下の部品は左下の決まりで NG', async () => {
		const bar = { l: 16, r: 316 }, panel = { b: 200 };
		const left = { l: 16, r: 60, b: 190 }, right = { l: 272, r: 316, b: 190 };
		assert(alignProblem('bottom-left', left, bar, panel) === null && alignProblem('bottom-right', right, bar, panel) === null, 'T216(4): 決まりどおりなら通る', null);
		assert(alignProblem('bottom-left', right, bar, panel) !== null && alignProblem('bottom-right', left, bar, panel) !== null, 'T216(4): 逆の端にあれば NG', null);
		assert(alignProblem('bottom-left', { l: 16, r: 60, b: 230 }, bar, panel) !== null, 'T216(4): 下端がパネルの外なら NG', null);
	});
}
