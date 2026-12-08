// T245（2026-12-08）の検査。UmaExam の照合の前に OCR の行の文字を直す後処理（exam.html の examFixOcrLine。T243 の案1・T244 の案ア＋イ）。
//  (1) 直し方: 字の表（贄→賞・漂→流・重貴→重賞・鏡錫銅→鋭・庭→序・謙膠→脚）と 閃脚気鋭・序 の決まり（1字目の「閃」と3字目の「気」）・
//      当たらない形は変えない・元の行は変えない・照合に使うすべての名前は変わらない
//  (2) 画像の読み取り（processImages。OCR は作り物）と、564行の照合（matchMelopLines）で、崩れた読みの行が決まる
// 壊して NG になることの確かめ: 環境変数 T245_BREAK=kousai|senkyaku|rule|exam|melop を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register245() で呼ばれる（塊の見出しはすべて「T245」で始まる。`npm run test:visual -- --only=T245`）。

// 壊した写し（T245_BREAK）: [直す前, 直した後]（どれも exam.html）
const BREAKS = {
	kousai: ["[/贄/g, '賞'], [/漂/g, '流'], [/([重量里]\\s*)貴/g, '$1賞'],", ''],
	senkyaku: ["[/[鏡錫銅]/g, '鋭'], [/庭/g, '序'], [/[謙膠]/g, '脚']", ''],
	rule: ['text = EXAM_SENKYAKU_NAME;', ';'],
	exam: ['matchAllSkillsWithStars(UmaSeasonRows.applyToLines(result.lines).map(examFixOcrLine)', 'matchAllSkillsWithStars(UmaSeasonRows.applyToLines(result.lines)'],
	melop: ['applyToLines(lines || []).map(examFixOcrLine).map(', 'applyToLines(lines || []).map(']
};

// 直しが無いと決まらない読み（検査の前提でも確かめる）: [読み, 決まる名前, 何で決まるか]
const CASES = [
	['交漂重贄○', '交流重賞○', '字の表（交流重賞○）'],
	['交流重貴口', '交流重賞○', '重貴→重賞'],
	['閲膠気鏡・庭', '閃脚気鋭・序', '字の表（閃脚気鋭・序）'],
	['閃着気鋼・所', '閃脚気鋭・序', '閃と気の決まり']
];

const STUB = `
window.Tesseract = {
	createWorker: async function () {
		return {
			loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {},
			recognize: async (cv) => { const t = window.__t245 || 'テスト'; return { data: { text: t, lines: [{ text: t, confidence: 88, bbox: { x0: 0, y0: 0, x1: cv.width, y1: 20 }, words: [] }] } }; }
		};
	}
};`;

/** ページの中: 作り物の画像を1人目に1枚入れて processImages を回し、読んだ行と見つかった名前（正規化）を返す */
const OCR = `async (text) => {
	window.__t245 = text;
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

export async function register245(env) {
	const { block, assert, browser, base, fs, path, REPO_ROOT, USER_DATA } = env;
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const MASTER = JSON.parse(read('uma-skill-deck-skills.json')).skills.map((s) => s.name);

	const open = async () => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		const page = await ctx.newPage();
		page.setDefaultTimeout(20000);
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.addInitScript((d) => localStorage.setItem('umaSkillDeck:userData', JSON.stringify(d)), USER_DATA);
		await page.route('**/tesseract.js/4.0.2/tesseract.min.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: STUB }));
		await page.route('**/data/scenario-event-skills.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8',
			body: JSON.stringify({ dataVersion: '2026-10-03a', category: 'scenarioEventSkills', note: 'テスト用の空のファイル', entries: [] }) }));
		const br = BREAKS[process.env.T245_BREAK];
		if (br) await page.route('**/exam.html*', (route) => {
			const body = read('exam.html');
			if (!body.includes(br[0])) throw new Error('壊す所が無い: ' + br[0]);
			return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: body.replace(br[0], () => br[1]) });
		});
		await page.goto(base + '/exam.html', { waitUntil: 'load', timeout: 60000 });
		await page.waitForFunction(() => typeof examFixOcrLine === 'function' && !!window.Tesseract && window.Tesseract.createWorker && typeof processImages === 'function' && typeof persons !== 'undefined');
		await page.evaluate(() => loadMelopSheet());
		return { ctx, page, errors };
	};
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|ERR_FAILED|net::/.test(m));

	await block('T245(1) UmaExam の取り違えの字の直し: 字の表と 閃脚気鋭・序 の決まり・当たらない形と元の行は変えない・照合に使うすべての名前は変わらない', async () => {
		const { ctx, page, errors } = await open();
		const r = await page.evaluate((master) => {
			const f = (text, conf) => examFixOcrLine({ text, conf: conf === undefined ? 88 : conf }).text;
			const line = { text: '交漂重贄○', conf: 88, stars: 2, rowKey: '0:0' };
			const out = examFixOcrLine(line);
			const names = Array.from(new Set([].concat(EXAM_SKILL_NAMES, EXPANDED_EXTRA_SKILL_NAMES, melopSheet.rows.map((x) => x.name), melopSheet.listDict.list,
				SCENARIO_INHERITANCE_FACTORS, APTITUDE_GENES, master)));
			return {
				fix: [f('交漂重贄○'), f('重貴'), f('量 貴'), f('里貴'), f('鏡錫銅'), f('庭'), f('謙膠')],
				keep: [f('高貴な'), f('閃着気鋼・所', 40), f('閲着気鋼・所'), f('閃着鋼気・所'), f('閃着気'), f('閃着気鋼所所所')],
				rule: [f('閃着気鋼・所'), f('閃瞞氣錫', null)],
				orig: line.text === '交漂重贄○' && out !== line && out.stars === 2 && out.rowKey === '0:0',
				names: names.length,
				touched: names.filter((n) => { const one = { text: n, conf: 88 }; return examFixOcrLine(one) !== one && normalizeText(examFixOcrLine(one).text) !== normalizeText(n); })
			};
		}, MASTER);
		assert(JSON.stringify(r.fix) === JSON.stringify(['交流重賞○', '重賞', '量 賞', '里賞', '鋭鋭鋭', '序', '脚脚']), 'T245(1) 字の表のとおりに直る', r.fix);
		assert(JSON.stringify(r.keep) === JSON.stringify(['高貴な', '閃着気鋼・所', '閲着気鋼・所', '閃着鋼気・所', '閃着気', '閃着気鋼所所所']),
			'T245(1) 重の後ろでない「貴」・信頼度の低い読み・1字目や3字目が違う読み・長さが合わない読みは変えない', r.keep);
		assert(JSON.stringify(r.rule) === JSON.stringify(['閃脚気鋭・序', '閃脚気鋭・序']), 'T245(1) 「閃」と3字目の「気」が合えば 閃脚気鋭・序', r.rule);
		assert(r.orig, 'T245(1) 元の行は変えず、★ と行の鍵は同じ写しを返す', r);
		assert(r.names >= 500 && r.touched.length === 0, 'T245(1) 照合に使うすべての名前は、直しを通しても同じ', { names: r.names, touched: r.touched.slice(0, 10) });
		assert(jsErrors(errors).length === 0, 'T245(1) エラー0', errors.slice(0, 3));
		await ctx.close();
	});

	await block('T245(2) UmaExam: 取り違えて読まれた 交流重賞○・閃脚気鋭・序 の行が、画像の読み取りと564行の照合で決まる（読んだ文字は書き換えない）', async () => {
		const { ctx, page, errors } = await open();
		for (const [text, name, how] of CASES) {
			const want = await page.evaluate((n) => normalizeText(n), name);
			const raw = await page.evaluate((t) => Array.from(matchAllSkillsWithStars([{ text: t, conf: 88, rowKey: '0:0' }], melopSheet.listDict.list, melopSheet.listDict.index, {}).detectedSkills), text);
			assert(raw.length === 0, `T245(2) 前提: 直しの無い照合では「${text}」はどれにも決まらない`, raw);
			const got = await page.evaluate(`(${OCR})(${JSON.stringify(text)})`);
			assert(got.lines[0] === text && JSON.stringify(got.found) === JSON.stringify([want]), `T245(2) 画像の読み取り: ${how}で ${name} に決まる`, got);
			const m = await page.evaluate((t) => Array.from(matchMelopLines([{ text: t, conf: 88, rowKey: '0:0' }], melopSheet).detectedSkills).map((n) => normalizeText(n)), text);
			assert(JSON.stringify(m) === JSON.stringify([want]), `T245(2) 564行の照合: ${how}で ${name} に決まる`, m);
		}
		assert(jsErrors(errors).length === 0, 'T245(2) エラー0', errors.slice(0, 3));
		await ctx.close();
	});
}
