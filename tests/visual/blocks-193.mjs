// T224（2026-11-29・因子一覧の取り込み: 足切り・読み・印なしの抜け・取り込みの圧縮。決定 945〜953）の検査。
// 作り物の画（blocks-191 の手で描いた分けた画）と作り物の札の並びで見る。本物の録画のウィンドウの取り込み（較正した 1920×1080 のまね）と本物の OCR は
// test:video-local の --list（T224 の取り込み）。run-smoke.mjs の末尾から register193() で呼ばれる（塊の見出しはすべて「T224」で始まる。`npm run test:visual -- --only=T224`）。
// スイッチ（js/factor-list.js の FACTOR_LIST_ENABLED）は製品の true（T225）のままで、隠しの入口（URL の ?factorlist=1）から開く。
//  (1) 足切りの下限: 6人分の分けた画は「ぼやけ」の下限が 50（鮮明度 80 なら読む・49 なら今の足切り）。小さすぎは今のまま。印の無い画（今の因子画面の画）は 120 のまま。開発ログの目安
//  (2) 読み直し（T225。決定 956・958・959）: 6人分の画の灰色の札の行は今の大きさで読み、名前が決まらなかった行だけを今の大きさと高さ 108px を並べて読み直す。印の無い画は今のまま
//  (3) 印なしの抜け（T223-4）: 重なりの無い飛びのあと、違う位置につないで人の札が欠けた並びでは、つないだ所の前後の人が「確かでない」。飛びの無い並びは付かない
//  (4) 取り込みの圧縮の目標: 因子一覧が働くページ（公開後は印の無い URL も。決定 954）は 60Mbps・スイッチ false の印の無い URL は今の 30Mbps
// 壊して NG になることの確かめ: 環境変数 T224_BREAK（gate・low・noretry・allretry・onesize・join・rate・top）を付けて回すと、製品をわざと壊した写しを配る（検査の道具だけ）
import { FACTOR } from './blocks-189.mjs';
import { SIX } from './blocks-190.mjs';
import { TOOLS as T222_TOOLS } from './blocks-191.mjs';
import { SYNTH85 } from './blocks-100.mjs';
import { reloadReady } from './lib/page-ready.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const FAKE_TESSERACT = 'window.Tesseract={createWorker:async()=>({loadLanguage:async()=>{},initialize:async()=>{},setParameters:async()=>{},terminate:async()=>{},recognize:async()=>({data:{text:"",lines:[]}})})};';
const PAGES = ['special', 'exam'];
const NAME = { special: 'UmaStar', exam: 'UmaExam' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 決めた値（固定値。製品の定数は読まない）
const LOW = 50, HIGH = 120, READ_H2 = 108, RATE_LIST = 60e6, RATE_NOW = 30e6;

// 壊した写し（T224_BREAK）: [ファイル（{page} はページ）, 直す前, 直した後]
const BREAKS = {
	gate: ['{page}.html', 'const quality = six ? UmaFactorList.quality6(assessImageQuality(base)) : assessImageQuality(base);', 'const quality = assessImageQuality(base);'],
	low: ['js/factor-list.js', 'const LIST6_MIN_SHARPNESS = 50;', 'const LIST6_MIN_SHARPNESS = 30;'],
	noretry: ['{page}.html', 'known: factorListKnownName()', 'known: () => true'],
	allretry: ['{page}.html', 'known: factorListKnownName()', 'known: () => false'],
	// 読み直しを高さ 108px の1つだけにする
	onesize: ['js/factor-list.js', '[Math.max(1, Math.min(4, ROW_TARGET_HEIGHT / r.h)), OPT6R.readH2 / r.h]', '[OPT6R.readH2 / r.h]'],
	join: ['js/factor-list.js', '(at < first.rows.length ? first.rows[at] : next.rows[0]).joined = true;', ''],
	rate: ['js/pc-capture.js', 'UmaFactorList.ENABLED && UmaFactorList.CAPTURE_BITRATE ?', 'false ?'],
	// 上の段（青・赤・固有の緑）の読みの1つ目だけ今の下限に戻す
	top: ['{page}.html', 'if (!((window.UmaFactorList && files[i].factorList6) ? UmaFactorList.quality6(assessImageQuality(base)) : assessImageQuality(base)).ok) continue;', 'if (!assessImageQuality(base).ok) continue;']
};

// ページの中の道具（T225 の blocks-194 も使う）
export const TOOLS = String.raw`
window.__t224 = (function () {
	// 画質の判定を決めた値にする（鮮明度 s・足切りの種類 kinds）
	function fakeQuality(s, kinds) {
		window.assessImageQuality = () => ({ ok: !kinds.length, width: 1000, height: 1000, sharpness: s, reasons: kinds.map((k) => k + ' の理由'), warnings: [], rejectKinds: kinds.slice(), warnKinds: [] });
	}
	// 偽の OCR: 渡された画の高さを控える
	function worker(log) { return { recognize: async (c) => { log.push(c.height); return { data: { text: '', lines: [] } }; } }; }
	// 作り物の札の並び（札の中身の控え sig は札の番号で決まる乱数の画）。kind: 7枚ごとに青い札
	const SW = 200, SH = 16;
	function sigOf(id) { let s = id * 2654435761 >>> 0; const out = new Uint8Array(SW * SH); for (let i = 0; i < out.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; out[i] = (s >>> 0) & 255; } return out; }
	const card = (id, k) => ({ kind: id % 7 === 0 ? 'blue' : 'gray', a: 20 + k * 30, b: 45 + k * 30, sig: sigOf(id) });
	const frame = (t, ids) => ({ t, tab: 1, cards: ids.map((id, k) => card(id, k)) });
	const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
	// 並びをつないで人に分ける。plan: [[時刻, 札の番号の並び]]（時刻の順）。read は plan のうち、時刻以下でいちばん近いもの
	async function sequence(plan, frames) {
		const read = async (t) => { let p = plan[0]; for (const q of plan) if (q[0] <= t + 1e-9) p = q; return frame(+t.toFixed(3), p[1]); };
		const seq = await UmaFactorList.buildSequence(frames.map((t) => frame(t, plan.find((q) => q[0] === t)[1])), read, 2.5);
		const persons = UmaFactorList.splitPersons(seq, 1000);
		return { cards: persons.map((p) => p.rows.length), uncertain: persons.map((p) => p.uncertain), joined: seq.rows.filter((r) => r.joined).length, gaps: seq.gaps, jumped: seq.jumped };
	}
	return { fakeQuality, worker, sequence, range };
})();
`;

export async function register193(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const unexpected = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|本文の帯|使えるフレームが少なすぎる|すべて同じ場所が写っている|横画面のパネルが見つからない|見つけられません|取り込めませんでした/.test(m));

	// switchOff … 製品のスイッチを false に差し替える（T225）
	async function open(file, query, switchOff) {
		const sp = await openPage(browser, base, file + '.html' + (query || ''), { width: 375, height: 812 }, EMPTY);
		const page = sp.page;
		page.setDefaultTimeout(180000);
		if (switchOff) await page.route('**/js/factor-list.js*', (route) => {
			const src = fs.readFileSync(path.join(REPO_ROOT, 'js', 'factor-list.js'), 'utf8'), body = src.replace('const FACTOR_LIST_ENABLED = true;', 'const FACTOR_LIST_ENABLED = false;');
			sp.swapped = src !== body;
			return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body });
		});
		const br = BREAKS[process.env.T224_BREAK];
		if (br) {
			const target = br[0].replace('{page}', file);
			await page.route('**/' + target + '*', (route) => {
				const body = fs.readFileSync(path.join(REPO_ROOT, target), 'utf8');
				if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
				return route.fulfill({ status: 200, contentType: (target.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8', body: body.replace(br[1], br[2]) });
			});
		}
		await page.route('**/tesseract.js/4.0.2/tesseract.min.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_TESSERACT }));
		await page.evaluate((f) => {
			localStorage.setItem('umaSkillDeck:stepTab', '2');
			localStorage.setItem(f === 'special' ? 'uma-special-upload-mode' : 'uma-exam-upload-mode', 'video');
			if (f === 'exam') localStorage.setItem('uma-exam-last-step', '2');
		}, file);
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click(file === 'special' ? '[data-act="notice-ok"]' : '#ui-notice-ok').catch(() => {});
		await page.evaluate(() => selectStepTab(2));
		for (const s of [SYNTH85, FACTOR, SIX, T222_TOOLS, TOOLS]) await page.addScriptTag({ content: s });
		return sp;
	}

	for (const file of PAGES) {
		const N = NAME[file];

		await block(`T224(1) ${N} 6人分の分けた画だけ、ぼやけの下限が ${LOW}（小さすぎと今の因子画面の画は今のまま）`, async () => {
			const sp = await open(file, '?factorlist=1');
			const r = await sp.page.evaluate(async () => {
				const six = (await __t222.piece(['blue', 'pink', 'green', 'gray', 'gray', 'gray'], [2, 1, 3, 2, 3, 1], 'factor-list-A-1-1.jpg')).file;
				const plain = new File([six], 'plain.png', { type: 'image/png' });   // 印（factorList6）の無い同じ画
				const real = window.assessImageQuality, out = {};
				const run = async (name, f, s, kinds) => {
					__t224.fakeQuality(s, kinds); devGeometry = [];
					const o = await processPersonImages(__t224.worker([]), [f], PERSON_LABELS[0], true, true, false, null);
					out[name] = { skipped: o.skipped.map((q) => q.kinds), log: (devGeometry.join('\n').match(/鮮明度スコア \d+（目安 \d+ 以上）/) || [''])[0] };
				};
				await run('six80', six, 80, ['blurry']);
				await run('six50', six, 50, ['blurry']);
				await run('six49', six, 49, ['blurry']);
				await run('sixSmall', six, 80, ['too-small', 'blurry']);
				await run('plain80', plain, 80, ['blurry']);
				await run('plain119', plain, 119, ['blurry']);
				window.assessImageQuality = real;
				const q = { ok: false, sharpness: 70, rejectKinds: ['blurry'], reasons: ['x'], warnings: [], warnKinds: [] }, q2 = UmaFactorList.quality6(q);
				out.unit = { okIn: UmaFactorList.quality6({ ok: true, sharpness: 10, rejectKinds: [] }).ok, kept: q.ok === false && q.reasons.length === 1, ok: q2.ok, kinds: q2.rejectKinds, value: UmaFactorList.MIN_SHARPNESS6 };
				return out;
			});
			assert(same(r.six80.skipped, []) && same(r.six50.skipped, []) && same(r.six49.skipped, [['blurry']]), `T224(1) ${N} 6人分の画: 鮮明度 80・${LOW} は読み、49 は今の足切り`, [r.six80, r.six50, r.six49]);
			assert(same(r.sixSmall.skipped, [['too-small', 'blurry']]), `T224(1) ${N} 6人分の画でも「小さすぎ」は今の足切りのまま`, r.sixSmall);
			assert(same(r.plain80.skipped, [['blurry']]) && same(r.plain119.skipped, [['blurry']]), `T224(1) ${N} 印の無い画（今の因子画面）は今の下限 ${HIGH} のまま`, [r.plain80, r.plain119]);
			assert(r.six80.log === `鮮明度スコア 80（目安 ${LOW} 以上）` && r.plain80.log === `鮮明度スコア 80（目安 ${HIGH} 以上）`, `T224(1) ${N} 開発ログの目安は 6人分の画 ${LOW}・ほかは ${HIGH}`, [r.six80.log, r.plain80.log]);
			assert(r.unit.okIn && r.unit.kept && r.unit.ok && same(r.unit.kinds, []) && r.unit.value === LOW, `T224(1) ${N} quality6 は通る値を新しく返し、元の判定を変えない`, r.unit);
			// 上の段（青・赤・固有の緑）の読みも同じ下限で進む（1920×1080 の画で6人とも読まれなかった。test:video-local の T224 の取り込みで見つけた）
			const top = await sp.page.evaluate(async (file) => {
				const six = (await __t222.piece(['blue', 'pink', 'green', 'gray', 'gray', 'gray'], [2, 1, 3, 2, 3, 1], 'factor-list-A-1-1.jpg')).file;
				const real = window.assessImageQuality, U = window.UmaFactorList, out = {};
				for (const s of [80, 49]) {
					let n = 0;
					window.UmaFactorList = Object.freeze(Object.assign({}, U, { topCards6: function () { n++; return U.topCards6.apply(this, arguments); } }));
					__t224.fakeQuality(s, ['blurry']);
					const w = __t224.worker([]);
					if (file === 'exam') { await readMelopTopRow(w, [six], { blueRows: [], redRows: [] }); await readGreenFactor(w, [six]); }
					else { await readTopBlueRed(w, [six]); await readGreenFactor(w, [six]); }
					out[s] = n;
				}
				window.UmaFactorList = U; window.assessImageQuality = real;
				return out;
			}, file);
			assert(top[80] === 2 && top[49] === 0, `T224(1) ${N} 上の段（青・赤・固有の緑）の読みも、6人分の画は下限 ${LOW} で進む（鮮明度 80 は2つとも読む・49 は読まない）`, top);
			assert(unexpected(sp.errors).length === 0, `T224(1) ${N} 想定の外のコンソールのエラーなし`, unexpected(sp.errors).slice(0, 3));
			await sp.ctx.close();
		});

		// T225（決定 956・958・959）: 全部の行を2回読むのをやめ、1回目の読みで名前が決まらなかった行だけを大きくして読み直す
		await block(`T224(2) ${N} 6人分の灰色の札の行は今の大きさで読み、名前が決まらなかった行だけを今の大きさと高さ ${READ_H2}px を並べて読み直す（印の無い画は今のまま）`, async () => {
			const sp = await open(file, '?factorlist=1');
			const r = await sp.page.evaluate(async (file) => {
				__t222.passQuality();
				// 照合の辞書にある名前を2つ（共通の名前。決まったとみなす読み）
				if (file === 'exam') await loadMelopSheet();
				else for (let i = 0; i < 100 && allSkillNamesDictionary().list.length < 500; i++) await new Promise((res) => setTimeout(res, 100));
				const dictSize = file === 'exam' ? melopSheet.listDict.list.length : allSkillNamesDictionary().list.length;
				allSkillNamesDict = null;
				const [A, B] = ['ペースアップ', '危険回避'];
				const kinds = ['blue', 'pink', 'green', 'gray', 'gray', 'gray', 'gray', 'gray', 'gray', 'gray'];
				const six = (await __t222.piece(kinds, [2, 1, 3, 2, 3, 1, 2, 3, 1, 2], 'factor-list-A-1-1.jpg')).file;
				/* 灰色の札7枚（行 0〜6）の1回目の読み。[二値化の画の読み, 元の画の読み]。決まるのは、どちらかが辞書の名前そのものの行だけ
				 *  0: 両方 A ／ 1: 片方だけ B ／ 2: A の後ろに余分な字 ／ 3: 辞書に無い字 ／ 4: 読めない（行が無い） ／ 5: 1字違い ／
				 *  6: レースの因子（UmaStar の照合の辞書に無く、因子の名前の一覧にある。両ページとも決まる） */
				const FIRST = [[A, A], ['xxxx', B], [A + 'ずず', A + 'ずず'], ['ぬぬぬぬ', 'ぬぬぬぬ'], [null, null], ['ペースアッス', 'ペースアッス'], ['xxxx', '大阪杯']];
				const AGAIN = (i) => 'よみなおし' + i;
				const run = async (files, mode, pooled) => {
					const U = window.UmaFactorList, orig = window.stackRowsWithMeta, calls = [], retry = [];
					let last = null;
					let firstPl = null;
				window.stackRowsWithMeta = function (b, rows) { const o = orig.apply(this, arguments); last = { first: true, canvas: o.canvas, placements: o.placements, n: rows.length }; firstPl = o.placements.map((p) => p.y1 - p.y0); return o; };
					window.UmaFactorList = Object.freeze(Object.assign({}, U, { stackRetry6: function (b, rows, idx) { const o = U.stackRetry6(b, rows, idx); retry.push({ idx: idx.slice(), pl: o.placements.map((p) => [p.rowIndex, p.y1 - p.y0]), canvas: o.canvas }); last = { first: false, canvas: o.canvas, placements: o.placements }; return o; } }));
					let nFirst = 0;
					const recognize = async (c) => {
						if (!last) { calls.push({ retry: false, whole: true }); return { data: { text: '', lines: [] } }; }   // 行を切り出せない画（画像全体）
						const isRetry = !last.first, v = isRetry ? -1 : nFirst++;
						calls.push({ retry: isRetry, same: c === last.canvas, w: c.width, h: c.height });
						const lines = last.placements.map((p) => {
							const t = isRetry ? AGAIN(p.rowIndex) : mode === 'known' ? A : mode === 'none' ? null : FIRST[p.rowIndex][v % 2];
							return t == null ? null : { text: t, confidence: 95, bbox: { y0: p.y0, y1: p.y1 } };
						}).filter(Boolean);
						return { data: { text: '', lines } };
					};
					const worker = pooled ? { recognize, room: async () => {}, prepared: () => {} } : { recognize };
					devGeometry = [];
					const out = await processPersonImages(worker, files, PERSON_LABELS[0], true, true, false, null);
					window.UmaFactorList = U; window.stackRowsWithMeta = orig;
					return { firstPl, calls, retry: retry.map((q) => ({ idx: q.idx, pl: q.pl })), lines: out.lines.map((l) => [l.rowKey, l.text]), log: devGeometry.filter((l) => /読み直した灰色の札/.test(l)) };
				};
				const mixed = await run([six], 'mixed', false), pooled = await run([six], 'mixed', true);
				const known = await run([six], 'known', false), none = await run([six], 'none', true);
				const plain = new File([six], 'plain.png', { type: 'image/png' });
				const p = await run([plain], 'none', false);
				return { dictSize, mixed, pooled, known, none, plain: p };
			}, file);
			assert(r.dictSize >= 500, `T224(2) ${N} 前提: 照合の辞書を読めている`, r.dictSize);
			const want = [2, 3, 4, 5], m = r.mixed;
			assert(m.retry.length === 1 && same(m.retry[0].idx, want) && m.firstPl && m.firstPl.every((h) => h !== READ_H2) && same(m.retry[0].pl, [].concat(...want.map((i) => [[i, m.firstPl[i]], [i, READ_H2]]))), `T224(2) ${N} 読み直すのは名前が決まらなかった行だけ（中に名前を含むだけ・辞書に無い・読めない・1字違い。レースの因子の名前は決まる）で、1行につき1回目と同じ高さと ${READ_H2}px の2つ`, [m.retry, m.firstPl]);
			assert(m.calls.length === 3 && !m.calls[0].retry && !m.calls[1].retry && m.calls[2].retry && m.calls[2].same, `T224(2) ${N} 1回目は今の2通りの前処理、読み直しは大きくした画そのものを1回`, m.calls);
			assert(want.every((i) => m.lines.some((l) => l[0] === '0:' + i && l[1] === 'よみなおし' + i)) && m.lines.some((l) => l[0] === '0:0' && l[1] === 'ペースアップ') && !m.lines.some((l) => l[0] === '0:0' && /よみなおし/.test(l[1])) && m.lines.some((l) => l[0] === '0:1' && l[1] === '危険回避'),
				`T224(2) ${N} 読みの行は元の行の番号に結び付き、1回目の読みも残る`, m.lines);
			assert(m.log.length === 1 && /読み直した灰色の札 4／7枚/.test(m.log[0]), `T224(2) ${N} 開発ログに読み直した枚数`, m.log);
			assert(same(r.pooled.retry, m.retry) && same(r.pooled.lines.slice().sort(), m.lines.slice().sort()) && r.pooled.calls.length === 3, `T224(2) ${N} 池の worker（整えを待たない形）でも同じ行を読み直し、読みも同じ`, [r.pooled.retry, r.pooled.calls]);
			assert(r.known.retry.length === 0 && r.known.calls.length === 2 && r.known.log.length === 0, `T224(2) ${N} 全部の行の名前が決まれば読み直さない`, r.known);
			assert(r.none.retry.length === 1 && same(r.none.retry[0].idx, [0, 1, 2, 3, 4, 5, 6]) && r.none.calls.length === 3, `T224(2) ${N} 全部の行が読めなければ全部を読み直す`, r.none.retry);
			assert(r.plain.retry.length === 0 && r.plain.calls.every((c) => !c.retry), `T224(2) ${N} 印の無い画は読み直さない`, r.plain);
			assert(unexpected(sp.errors).length === 0, `T224(2) ${N} 想定の外のコンソールのエラーなし`, unexpected(sp.errors).slice(0, 3));
			await sp.ctx.close();
		});

		await block(`T224(4) ${N} ウィンドウの取り込みの圧縮の目標: 因子一覧が働くページ（公開後は印の無い URL も。決定 954）${RATE_LIST / 1e6}Mbps・スイッチ false の印の無い URL は ${RATE_NOW / 1e6}Mbps`, async () => {
			const got = {};
			for (const [q, off] of [['?factorlist=1', false], ['', false], ['', true]]) {
				const sp = await open(file, q, off);
				const page = sp.page;
				await page.evaluate(() => {
					window.__cfg = [];
					const c = VideoEncoder.prototype.configure;
					VideoEncoder.prototype.configure = function (x) { window.__cfg.push(x.bitrate); return c.call(this, x); };
					const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
					const g = cv.getContext('2d');
					let n = 0;
					window.__tick = setInterval(() => { g.fillStyle = n++ % 2 ? '#888' : '#999'; g.fillRect(0, 0, 1280, 720); }, 50);
					navigator.mediaDevices.getDisplayMedia = async () => cv.captureStream(30);
				});
				await page.click('#personset-A-wrap .video-capture-btn');
				await page.waitForFunction(() => window.__cfg.length > 0, null, { timeout: 60000 }).catch(() => {});
				await page.click('#cap-stop').catch(() => {});
				await page.waitForFunction(() => !videoBusy && !document.getElementById('video-progress'), null, { timeout: 120000 }).catch(() => {});
				got[off ? 'off' : q || 'none'] = await page.evaluate(() => { clearInterval(window.__tick); return window.__cfg.slice(); });
				if (off) got.swapped = sp.swapped;
				await sp.ctx.close();
			}
			assert(got['?factorlist=1'].length >= 1 && got['?factorlist=1'].every((b) => b === RATE_LIST), `T224(4) ${N} 隠しの入口の取り込みは ${RATE_LIST / 1e6}Mbps`, got);
			assert(got.none.length >= 1 && got.none.every((b) => b === RATE_LIST), `T224(4) ${N} 印の無い URL（公開後）の取り込みも ${RATE_LIST / 1e6}Mbps`, got);
			assert(got.swapped && got.off.length >= 1 && got.off.every((b) => b === RATE_NOW), `T224(4) ${N} スイッチ false の印の無い URL の取り込みは ${RATE_NOW / 1e6}Mbps のまま`, got);
		});
	}

	await block(`T224(3) 印なしの抜け: 飛びのあとに違う位置へつないで札が欠けた人は「確かでない」・飛びの無い並びは付かない`, async () => {
		const sp = await open('special', '?factorlist=1');
		const r = await sp.page.evaluate(async () => {
			const R = __t224.range;
			// 人: 0〜6（青 0）・7〜13（青 7）・14〜20（青 14）。0.75 秒で 10〜13 を飛ばして 14 へ。1.5 秒のコマが 7〜9 と 14〜16 を並べて写す（違う位置につなぐ）
			const bad = await __t224.sequence([[0, R(0, 5)], [0.25, R(2, 7)], [0.5, R(4, 9)], [0.75, R(14, 19)], [0.8, R(15, 20)], [1.5, [7, 8, 9, 14, 15, 16]], [1.75, R(15, 20)]], [0, 0.25, 0.5, 0.75, 1.5]);
			// 飛びの無い並び: 2枚ずつ動く
			const plan = []; for (let k = 0; k <= 8; k++) plan.push([k * 0.25, R(k * 2, Math.min(20, k * 2 + 5))]);
			const good = await __t224.sequence(plan, plan.map((p) => p[0]));
			return { bad, good };
		});
		assert(r.bad.jumped >= 1 && r.bad.joined >= 1 && same(r.bad.cards, [7, 3, 7]), `T224(3) 前提: 飛びのあと違う位置につないで、2人目の札が欠ける（7／3／7）`, r.bad);
		assert(same(r.bad.uncertain, [false, true, true]), `T224(3) つないだ所の前後の人（2人目・3人目）が「確かでない」`, r.bad);
		assert(same(r.good.cards, [7, 7, 7]) && r.good.jumped === 0 && r.good.joined === 0 && same(r.good.uncertain, [false, false, false]), `T224(3) 飛びの無い並びは「確かでない」が付かない（7／7／7）`, r.good);
		await sp.ctx.close();
	});
}
