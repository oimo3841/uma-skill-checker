// T242（2026-12-08）の検査。春・夏・秋・冬ウマ娘○ の行だけの後処理（js/season-rows.js。T239 の案S）。
// 4つは先頭の1字しか違わないので、「娘」「○」が崩れて読まれると照合（js/common.js）はどれにも決められない。
// 「ウマ」を含み先頭以外が「ウマ娘○」に近い読みがある行は、先頭の字だけを同じ行の読みの多数決で決める。
//  (1) 決め方: 実際の素材で出た崩れた読み（T239）から季節が決まる・先頭の字が割れる行は何も変えない・行の数と並びは変えない・
//      四季の4つ以外の全部の名前（マスター・UmaExam の一覧）には何もしない
//  (2) スキルセットのカード（SkillsetOcr.readSkillsetCards。変種ごとに読みが違うカード）
//  (3) UmaStar: 照合の入口（matchWithAllSkillNames）と、画像の読み取り（processImages。OCR は作り物）
//  (4) UmaExam: 画像の読み取り（processImages）と、564行の照合（matchMelopLines）
// 壊して NG になることの確かめ: 環境変数 T242_BREAK=pick|special|exam|melop|skillset を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register242() で呼ばれる（塊の見出しはすべて「T242」で始まる。`npm run test:visual -- --only=T242`）。

// 壊した写し（T242_BREAK）: [ファイル, 直す前, 直した後]
const BREAKS = {
	pick: ['js/season-rows.js', 'return ranked[0] + BASE;', 'return null;'],
	special: ['special.html', 'lines = UmaSeasonRows.applyToLines(lines);', ''],
	exam: ['exam.html', 'matchAllSkillsWithStars(UmaSeasonRows.applyToLines(result.lines)', 'matchAllSkillsWithStars(result.lines'],
	melop: ['exam.html', 'UmaSeasonRows.applyToLines(lines || []).map(', '(lines || []).map('],
	skillset: ['js/skillset-ocr.js', 'var row = applySeasonRow(combineCardReads(rows), rows, dict, options);', 'var row = combineCardReads(rows);']
};

const SEASONS = ['春ウマ娘○', '夏ウマ娘○', '秋ウマ娘○', '冬ウマ娘○'];
// この読み1つだけでは、今の照合はどの季節にも決められない（検査の前提でも確かめる）
const BROKEN = '冬ウマ姜';
// 同じ行の2つの読み（T239 の素材で実際に出た組。正解は冬）
const PAIR = ['老ウマ姜', BROKEN];

const stub = (text) => `
window.Tesseract = {
	createWorker: async function () {
		return {
			loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {},
			recognize: async (cv) => ({ data: { text: ${JSON.stringify(text)}, lines: [{ text: ${JSON.stringify(text)}, confidence: 88, bbox: { x0: 0, y0: 0, x1: cv.width, y1: 20 }, words: [] }] } })
		};
	}
};`;

/** ページの中: 作り物の画像を1人目に1枚入れて processImages を回し、見つかった名前（正規化）を返す */
const OCR = `async () => {
	const c = document.createElement('canvas'); c.width = 720; c.height = 1280;
	const x = c.getContext('2d');
	x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
	x.fillStyle = '#222'; x.font = '34px sans-serif';
	for (let i = 0; i < 14; i++) { x.fillText('テストの行 ' + i, 40, 120 + i * 80); x.fillRect(560 - (i % 4) * 30, 96 + i * 80, 120, 30); }
	const b = await new Promise((r) => c.toBlob(r, 'image/png'));
	for (let i = 0; i < persons.length; i++) { persons[i].files = i === 0 ? [new File([b], 'p.png', { type: 'image/png' })] : []; persons[i].video = null; }
	const toast = window.showToast; window.showToast = () => {};
	try { await processImages({ keepClosed: true, quiet: true }); } finally { window.showToast = toast; }
	const res = personResults[0];
	return { lines: (personLines[0] || []).map((l) => l.text).slice(0, 3), found: res ? Array.from(res.detectedSkills).map((n) => normalizeText(n)) : null };
}`;

export async function register242(env) {
	const { block, assert, browser, base, fs, path, REPO_ROOT, USER_DATA } = env;
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const MASTER = JSON.parse(read('uma-skill-deck-skills.json')).skills.map((s) => ({ id: String(s.id), name: s.name }));
	const SEASON_IDS = MASTER.filter((s) => /^[春夏秋冬]ウマ娘[○〇]$/.test(s.name)).map((s) => s.id);

	const open = async (file) => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		const page = await ctx.newPage();
		page.setDefaultTimeout(20000);
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.addInitScript((d) => localStorage.setItem('umaSkillDeck:userData', JSON.stringify(d)), USER_DATA);
		if (file === 'special.html') {
			await page.addInitScript((ids) => {
				localStorage.setItem('umaSkillDeck:draftScope:special', JSON.stringify({ skillIds: ids, name: '', updatedAt: '', skillIcons: {}, parentHintLevel: 5 }));
			}, SEASON_IDS);
		}
		await page.route('**/tesseract.js/4.0.2/tesseract.min.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: stub(BROKEN) }));
		await page.route('**/data/scenario-event-skills.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8',
			body: JSON.stringify({ dataVersion: '2026-10-03a', category: 'scenarioEventSkills', note: 'テスト用の空のファイル', entries: [] }) }));
		const br = BREAKS[process.env.T242_BREAK];
		if (br) await page.route('**/' + br[0] + '*', (route) => {
			const body = read(br[0]);
			if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
			return route.fulfill({ status: 200, contentType: (br[0].endsWith('.html') ? 'text/html' : 'text/javascript') + '; charset=utf-8', body: body.replace(br[1], br[2]) });
		});
		await page.goto(base + '/' + file, { waitUntil: 'load', timeout: 60000 });
		await page.waitForFunction(() => !!window.UmaSeasonRows && !!window.Tesseract && window.Tesseract.createWorker && typeof processImages === 'function' && typeof persons !== 'undefined');
		if (file === 'special.html') await page.waitForFunction(() => typeof skillList !== 'undefined' && skillList.length > 0);
		return { ctx, page, errors };
	};
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|ERR_FAILED|net::/.test(m));

	await block('T242(1) 四季の行の決め方: 崩れた読みから季節が決まる・先頭の字が割れる行は変えない・行の数と並びは変えない・四季の4つ以外の名前には何もしない', async () => {
		const { ctx, page, errors } = await open('special.html');
		const r = await page.evaluate(({ names, seasons, pair }) => {
			const S = UmaSeasonRows;
			const lines = [
				{ text: pair[0], rowKey: '0:0', stars: 2 }, { text: pair[1], rowKey: '0:0', stars: 2 },
				{ text: '垂れウマ回避', rowKey: '0:1' }, { text: '老ウマ姜', rowKey: '0:2' },
				{ text: '春ウマ娘', rowKey: '0:3' }, { text: '夏ウマ娘', rowKey: '0:3' }
			];
			const before = JSON.stringify(lines);
			const out = S.applyToLines(lines);
			const others = names.filter((n) => seasons.map(normalizeText).indexOf(normalizeText(n)) === -1);
			const touched = others.filter((n) => { const one = [{ text: n, rowKey: '0:0' }]; return S.pickName([n]) !== null || S.applyToLines(one) !== one; });
			const exact = seasons.filter((n) => { const one = [{ text: n }]; return S.pickName([n]) !== n || S.applyToLines(one) !== one; });
			return { texts: out.map((l) => l.text), stars: out.map((l) => l.stars), kept: JSON.stringify(lines) === before, same: out === lines,
				names: names.length, others: others.length, touched, exact };
		}, { names: MASTER.map((s) => s.name), seasons: SEASONS, pair: PAIR });
		assert(JSON.stringify(r.texts) === JSON.stringify(['冬ウマ娘○', '冬ウマ娘○', '垂れウマ回避', '老ウマ姜', '春ウマ娘', '夏ウマ娘']),
			'T242(1) 同じ行の2つの読みは冬に決まる・ほかのスキルの行、季節の字が読めない行、季節が割れる行は変えない', r);
		assert(!r.same && r.kept && r.texts.length === 6 && r.stars[0] === 2 && r.stars[1] === 2, 'T242(1) 元の配列は変えず、行の数と並びと ★ は同じ写しを返す', r);
		assert(r.names >= 400 && r.others === r.names - 4 && r.touched.length === 0, 'T242(1) 四季の4つ以外のマスターの名前には何もしない', { names: r.names, others: r.others, touched: r.touched });
		assert(r.exact.length === 0, 'T242(1) 正しく読めた四季の名前はそのまま', r.exact);
		assert(jsErrors(errors).length === 0, 'T242(1) エラー0', errors.slice(0, 3));
		await ctx.close();
	});

	await block('T242(2) スキルセットのカード: 変種ごとの読みが崩れて割れるカードが、その季節の1つに決まる（読みが同じ数で割れるカードは今までどおり決めない）', async () => {
		const { ctx, page, errors } = await open('special.html');
		const r = await page.evaluate(async ({ master, pair }) => {
			const dict = SkillsetOcr.buildMasterDictionary(master);
			const run = async (texts) => {
				let n = 0;
				const worker = { recognize: async () => ({ data: { text: texts[n++ % texts.length], confidence: 80 } }), setParameters: async () => {} };
				const c = document.createElement('canvas'); c.width = 260; c.height = 48;
				const x = c.getContext('2d');
				x.fillStyle = '#e8e0f8'; x.fillRect(0, 0, 260, 48); x.fillStyle = '#222'; x.font = '24px sans-serif'; x.fillText('テストのカード', 20, 32);
				const out = await SkillsetOcr.readSkillsetCards(worker, [{ kind: 'lavender', canvas: c, card: {} }], dict);
				const row = out.white[0];
				return { kind: row.kind, name: row.matchedName ? normalizeText(row.matchedName) : null, auto: !!row.autoAccepted, reads: n };
			};
			return { winter: await run([pair[0], pair[1], pair[0]]), split: await run(['春ウマ姜', '冬ウマ姜', 'ウマ姜']), other: await run(['垂れウマ回避']) };
		}, { master: MASTER, pair: PAIR });
		assert(r.winter.reads >= 2 && r.winter.name === '冬ウマ娘○' && (r.winter.kind === 'exact' || r.winter.auto), 'T242(2) 崩れた読みのカードが冬に決まる', r.winter);
		assert(r.split.name === null, 'T242(2) 季節が割れるカードは決めない', r.split);
		assert(r.other.name === '垂れウマ回避' && r.other.kind === 'exact', 'T242(2) 四季でないカードは今までどおり', r.other);
		assert(jsErrors(errors).length === 0, 'T242(2) エラー0', errors.slice(0, 3));
		await ctx.close();
	});

	await block('T242(3) UmaStar: 崩れて読まれた四季の行が、照合と画像の読み取りで1つの季節に決まる（季節が割れる行は決めない）', async () => {
		const { ctx, page, errors } = await open('special.html');
		const pre = await page.evaluate((broken) => ({
			raw: Array.from(matchAllSkillsWithStars([{ text: broken, rowKey: '0:0' }], skillList, skillIndex, {}).detectedSkills),
			scope: skillList.length
		}), BROKEN);
		assert(pre.scope >= 4 && pre.raw.length === 0, 'T242(3) 前提: 後処理なしの照合では、この読みはどの季節にも決まらない', pre);
		const m = await page.evaluate((pair) => {
			const f = (lines) => Array.from(matchWithAllSkillNames(lines).detectedSkills).map((n) => normalizeText(n));
			return { one: f(pair.map((t) => ({ text: t, rowKey: '0:0' }))), split: f(['春ウマ姜', '冬ウマ姜'].map((t) => ({ text: t, rowKey: '0:0' }))) };
		}, PAIR);
		assert(JSON.stringify(m.one) === JSON.stringify(['冬ウマ娘○']) && m.split.length === 0, 'T242(3) 照合: 冬だけが入る・季節が割れる行は入らない', m);
		const got = await page.evaluate(`(${OCR})()`);
		assert(got.lines[0] === BROKEN && JSON.stringify(got.found) === JSON.stringify(['冬ウマ娘○']), 'T242(3) 画像の読み取り: 崩れた読みの行が冬に決まる（読んだ文字は書き換えない）', got);
		assert(jsErrors(errors).length === 0, 'T242(3) エラー0', errors.slice(0, 3));
		await ctx.close();
	});

	await block('T242(4) UmaExam: 崩れて読まれた四季の行が、画像の読み取りと564行の照合で1つの季節に決まる', async () => {
		const { ctx, page, errors } = await open('exam.html');
		const got = await page.evaluate(`(${OCR})()`);
		const seasons = (got.found || []).filter((n) => /^[春夏秋冬]ウマ娘/.test(n));
		assert(got.lines[0] === BROKEN && JSON.stringify(seasons) === JSON.stringify(['冬ウマ娘○']), 'T242(4) 画像の読み取り: 崩れた読みの行が冬に決まる（読んだ文字は書き換えない）', got);
		const m = await page.evaluate(async (pair) => {
			await loadMelopSheet();
			const res = matchMelopLines(pair.map((t) => ({ text: t, rowKey: '0:0' })), melopSheet);
			return Array.from(res.detectedSkills).map((n) => normalizeText(n));
		}, PAIR);
		assert(JSON.stringify(m) === JSON.stringify(['冬ウマ娘○']), 'T242(4) 564行の照合: 冬だけが入る', m);
		const un = await page.evaluate(() => {
			const names = melopSheet.listDict.list;
			const others = names.filter((n) => !/^[春夏秋冬]ウマ娘/.test(n));
			return { names: names.length, others: others.length, touched: others.filter((n) => { const one = [{ text: n }]; return UmaSeasonRows.applyToLines(one) !== one; }) };
		});
		assert(un.names >= 500 && un.others === un.names - 4 && un.touched.length === 0, 'T242(4) 四季の4つ以外の名前（564行）には何もしない', un);
		assert(jsErrors(errors).length === 0, 'T242(4) エラー0', errors.slice(0, 3));
		await ctx.close();
	});
}
