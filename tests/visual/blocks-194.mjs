// T225（2026-11-30・因子一覧の公開）の検査。決定 961: 並びの終わりで使わなかったコマの札が、ほかの（使った）コマに写っていると確かめられれば
// 「確かでない」の印を付けない。札が失われうる・確かめられないときは、今までどおり印を付ける。作り物の札の並びと作り物の動画で見る（本物の取り込みは
// T225 の調べ）。読み直し（956・958・959）は T224(2)、公開の形（962）は T222(5)・T223・T224(4)。
// run-smoke.mjs の末尾から register194() で呼ばれる（塊の見出しはすべて「T225」で始まる。`npm run test:visual -- --only=T225`）。
//  (1) shownIn と splitPersons: 終わりのコマの札が全部写っていれば印なし・新しい札・並びに無い順・違う中身・札の無いコマは印あり・もう一方のタブの並びでもよい
//  (2) 取り込み（onVideoChosen）: 1人目のタブの終わりに「タブの色はまだ1人目・一覧は2人目の始め」のコマ（おいもさんの PC で出た形）があっても印なし。
//      どのタブにも無い一覧のコマなら印あり
// 壊して NG になることの確かめ: 環境変数 T225_BREAK（mark・cover・cross・wire）を付けて回すと、製品をわざと壊した写しを配る（検査の道具だけ）
import { FACTOR } from './blocks-189.mjs';
import { SIX } from './blocks-190.mjs';
import { TOOLS as T224_TOOLS } from './blocks-193.mjs';
import { SYNTH85 } from './blocks-100.mjs';
import { reloadReady } from './lib/page-ready.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const FAKE_TESSERACT = 'window.Tesseract={createWorker:async()=>({loadLanguage:async()=>{},initialize:async()=>{},setParameters:async()=>{},terminate:async()=>{},recognize:async()=>({data:{text:"",lines:[]}})})};';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 壊した写し（T225_BREAK）: [ファイル, 直す前, 直した後]
const BREAKS = {
	mark: ['js/factor-list.js', 'if (seq.tailSkipped > 0 && !seq.tailCovered) persons', 'if (false) persons'],
	cover: ['js/factor-list.js', 'return runs.every((run) =>', 'return true || runs.every((run) =>'],
	cross: ['js/factor-list.js', 'shownIn(raw.cards.filter(whole), everyChunk, pitch)', 'shownIn(raw.cards.filter(whole), seq.chunks, pitch)'],
	wire: ['js/factor-list.js', 'if (seq.tailSkipped > 0) seq.tailCovered =', 'if (false) seq.tailCovered =']
};

export async function register194(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const unexpected = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|本文の帯|使えるフレームが少なすぎる|すべて同じ場所が写っている|横画面のパネルが見つからない/.test(m));

	async function open(file) {
		const sp = await openPage(browser, base, file + '.html', { width: 375, height: 812 }, EMPTY);
		const page = sp.page;
		page.setDefaultTimeout(180000);
		const br = BREAKS[process.env.T225_BREAK];
		if (br) await page.route('**/' + br[0] + '*', (route) => {
			const body = fs.readFileSync(path.join(REPO_ROOT, br[0]), 'utf8');
			if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
			return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: body.replace(br[1], br[2]) });
		});
		await page.route('**/tesseract.js/4.0.2/tesseract.min.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_TESSERACT }));
		await page.evaluate((f) => {
			localStorage.setItem('umaSkillDeck:stepTab', '2');
			localStorage.setItem(f === 'special' ? 'uma-special-upload-mode' : 'uma-exam-upload-mode', 'video');
			if (f === 'exam') localStorage.setItem('uma-exam-last-step', '2');
		}, file);
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click(file === 'special' ? '[data-act="notice-ok"]' : '#ui-notice-ok').catch(() => {});
		await page.evaluate(() => selectStepTab(2));
		for (const s of [SYNTH85, FACTOR, SIX, T224_TOOLS]) await page.addScriptTag({ content: s });
		return sp;
	}

	await block('T225(1) 並びの終わりで使わなかったコマ: 札が全部ほかのコマに写っていれば印なし・失われうるなら印あり（決定 961）', async () => {
		const sp = await open('special');
		const r = await sp.page.evaluate(async () => {
			const F = UmaFactorList, SW = F.OPT6.sigW, SH = F.OPT6.sigH;
			const sigOf = (id) => { let s = id * 2654435761 >>> 0; const out = new Uint8Array(SW * SH); for (let i = 0; i < out.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; out[i] = (s >>> 0) & 255; } return out; };
			// 画の中の違い（%）が p になる控え（上下1行のずれを許しても違うように、ところどころを反転する）
			const noisy = (id, n) => { const o = sigOf(id).slice(); for (let i = 0; i < n; i++) { const k = (i * 37) % o.length; o[k] = o[k] > 127 ? 0 : 255; } return o; };
			const card = (id, k, o) => Object.assign({ kind: id % 7 === 0 ? 'blue' : 'gray', a: 20 + k * 30, b: 45 + k * 30, sig: sigOf(id) }, o || {});
			const frame = (t, cards) => ({ t, tab: 1, cards });
			const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
			const ids = (a, b) => range(a, b).map((id, k) => card(id, k));
			// 1つのタブ: 0〜20 を3枚ずつ重ねて読み、最後に tail のコマ（読み直しは同じ時刻より後が無いので使わない）
			const run = async (tail, otherChunks) => {
				const frames = [frame(0, ids(0, 5)), frame(0.25, ids(3, 8)), frame(0.5, ids(6, 11)), frame(0.75, ids(9, 14)), frame(1, ids(12, 17)), frame(1.25, ids(15, 20)), frame(1.5, tail)];
				const seq = await F.buildSequence(frames, async (t) => frame(+t.toFixed(3), frames.filter((f) => f.t <= t + 1e-9).pop().cards), 1.55);
				const chunks = seq.chunks.concat(otherChunks || []);
				const covered = seq.tail.length > 0 && seq.tail.every((f) => F.shownIn(f.cards, chunks, 30));
				seq.tailCovered = covered;
				const persons = F.splitPersons(seq, 1000);
				return { tailSkipped: seq.tailSkipped, tail: seq.tail.map((f) => f.t), covered, uncertain: persons.map((p) => p.uncertain), cards: persons.map((p) => p.rows.length) };
			};
			// 離れた所の札（間を大きく空ける＝まとまりごとに確かめる）
			const apart = (list) => list.map((id, k) => card(id, k, { a: 20 + k * 200, b: 45 + k * 200 }));
			const other = (await F.buildSequence([frame(0, ids(100, 105)), frame(0.25, ids(103, 108))], async () => frame(0.25, ids(103, 108)), 0.25)).chunks;
			return {
				covered: await run(apart([2, 9, 16])),
				lost: await run(ids(40, 45)),
				oneNew: await run([card(3, 0), card(4, 1), card(50, 2), card(51, 3)]),
				order: await run([card(3, 0), card(9, 1), card(5, 2), card(12, 3)]),
				kind: await run(apart([2, 9, 16]).map((c, i) => (i === 1 ? Object.assign({}, c, { kind: 'pink' }) : c))),
				cross: await run(ids(101, 106), other),
				crossNone: await run(ids(101, 106)),
				coarse: await run(apart([2, 9, 16]).map((c, i) => Object.assign({}, c, { sig: noisy([2, 9, 16][i], 40) }))),
				tooCoarse: await run(apart([2, 9, 16]).map((c, i) => Object.assign({}, c, { sig: noisy([2, 9, 16][i], 400) }))),
				empty: F.shownIn([], other, 30)
			};
		});
		const mark = (q) => q.uncertain[q.uncertain.length - 1] === true && q.uncertain.slice(0, -1).every((v) => v === false);
		const clean = (q) => q.uncertain.every((v) => v === false);
		assert(Object.entries(r).every(([k, q]) => k === 'empty' || (q.tailSkipped === 1 && same(q.tail, [1.5]) && same(q.cards, [7, 7, 7]))), 'T225(1) 前提: どの場合も終わりのコマ1つを使わず、並びは 7／7／7', r);
		assert(r.covered.covered && clean(r.covered), 'T225(1) 終わりのコマの札が全部写っていれば（離れた所の札でも）印なし', r.covered);
		assert(!r.lost.covered && mark(r.lost) && !r.oneNew.covered && mark(r.oneNew), 'T225(1) 並びに無い札があれば（一部でも）最後の人に印', [r.lost, r.oneNew]);
		assert(!r.order.covered && mark(r.order) && !r.kind.covered && mark(r.kind), 'T225(1) 続いている札が並びに同じ順で無い・札の色が違えば印', [r.order, r.kind]);
		assert(r.cross.covered && clean(r.cross) && !r.crossNone.covered && mark(r.crossNone), 'T225(1) もう一方のタブの並びに写っていれば印なし・どの並びにも無ければ印', [r.cross, r.crossNone]);
		assert(r.coarse.covered && clean(r.coarse) && !r.tooCoarse.covered && mark(r.tooCoarse), 'T225(1) 少し粗いコマ（同じ札とみなせる違い）は写っている扱い・違いの大きい札は印', [r.coarse, r.tooCoarse]);
		assert(r.empty === false, 'T225(1) 札の無いコマは確かめられない', r.empty);
		assert(unexpected(sp.errors).length === 0, 'T225(1) 想定の外のコンソールのエラーなし', unexpected(sp.errors).slice(0, 3));
		await sp.ctx.close();
	});

	await block('T225(2) 取り込み: タブの切り替わりの途中のコマ（タブは1人目・一覧は2人目の始め）では印なし・どのタブにも無い一覧なら印（決定 961）', async () => {
		const sp = await open('special');
		const r = await sp.page.evaluate(async () => {
			const S = __six, P = S.person;
			const docs = { 1: S.doc([P(1, 14), P(2, 9), P(3, 11)]), 2: S.doc([P(4, 10), P(1, 14), P(5, 8)]) };
			const plan1 = S.scroll(1, 0, docs[1].end), plan = plan1.concat(S.scroll(2, 0, docs[2].end));
			const T1 = plan1.reduce((s, q) => s + q.dur, 0), last = Math.floor((T1 - 1e-6) / 0.25) * 0.25;
			const run = async (other) => {
				const src = S.source(docs, plan);
				// 1人目のタブの最後のコマだけ、タブは1人目のままで一覧を other の始めにする
				const swap = S.source({ 1: other, 2: other }, [{ tab: 1, dur: 1, from: 0, to: 0 }]);
				const mixed = UmaVideoFrames.canvasSource({ width: S.W, height: S.H, duration: src.duration, exact: true, async draw(t, ctx, dw, dh) { if (t >= last - 0.01 && t < T1) await swap.drawAt(0, ctx, dw, dh); else await src.drawAt(t, ctx, dw, dh); } });
				devGeometry = []; activePersonSet = 0; renderPersonSetTabs(); videoPending = { setIdx: 0 };
				const res = await onVideoChosen(mixed, {});
				return { ok: !!(res && res.ok), cards: persons.map((p) => p.files.reduce((a, f) => a + (f.factorList6 ? f.factorList6.cards.length : 0), 0)),
					unc: persons.map((p) => (p.video ? p.video.uncertain.filter(Boolean).length : null)), tab1: devGeometry.filter((l) => /1人目のタブ/.test(l)) };
			};
			return { next: await run(docs[2]), foreign: await run(S.doc([P(6, 12), P(7, 9), P(0, 8)])) };
		});
		const want = [14, 9, 11, 10, 14, 8];
		assert(r.next.ok && r.foreign.ok && same(r.next.cards, want) && same(r.foreign.cards, want), 'T225(2) 前提: どちらも6人の札の数がそろう', r);
		assert(r.next.tab1.length === 1 && /使わなかったコマ 1/.test(r.next.tab1[0]) && /ほかのコマに写っている/.test(r.next.tab1[0]), 'T225(2) 2人目の始めが写ったコマは使わず、その札はほかのコマに写っていると確かめる', r.next.tab1);
		assert(same(r.next.unc, [0, 0, 0, 0, 0, 0]), 'T225(2) タブの切り替わりの途中のコマでは「確かでない」が付かない', r.next.unc);
		assert(r.foreign.tab1.length === 1 && /確かめられない/.test(r.foreign.tab1[0]) && same(r.foreign.unc, [0, 0, 1, 0, 0, 0]), 'T225(2) どのタブにも無い一覧のコマがあれば、最後の人（祖A2）に今までどおり印', r.foreign);
		assert(unexpected(sp.errors).length === 0, 'T225(2) 想定の外のコンソールのエラーなし', unexpected(sp.errors).slice(0, 3));
		await sp.ctx.close();
	});
}
