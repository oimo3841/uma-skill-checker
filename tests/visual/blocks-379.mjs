// T379 の検査。3文字の名前の行の後処理（js/ocr-page-shared.js の fixShortNameChars と pickThreeCharRows。UmaStar・UmaExam）。
// 3文字の名前は1字違いまでしか許さず、1字違いでも信頼度の低い読み（55未満）は照合（js/common.js）が捨てるので、
// 写っていて字もほぼ読めている「一匹狼」の行が抜けていた。読みの文字は、報告の画像の同じ行を大きさを変えて読んだときに出たもの。画像は使わない。
//  (1) 字の直し: 直す前の字を、収録しているどの名前も使っていない・渡した行は書き換えない
//  (2) 拾い直し（UmaStar の照合の入口・UmaExam の全部の名前の照合といつもの判定）: 上下の行の並びで決まる・上下が分からなくても読みがそろえば決まる
//  (3) 拾わないもの: 読みが1つで上下も分からない行・並びと食い違う行・「小回り○」の崩れた行（粘り腰に当てない）
// 壊して NG になることの確かめ: 環境変数 T379_BREAK=chars|star|exam|two を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register379() で呼ばれる（`npm run test:visual -- --only=T379`）。

const BREAKS = {
	chars: ['js/ocr-page-shared.js', "[/[医匿囚區]/g, '匹'], [/[鍋鵜獄狸鵠]/g, '狼']", ''],
	star: ['special.html', 'pickThreeCharRows(res, lines, dict.index,', '[] || (res, lines, dict.index,'],
	exam: ['exam.html', 'pickThreeCharRows(res, lines, sheet.listDict.index,', '[] || (res, lines, sheet.listDict.index,'],
	two: ['js/ocr-page-shared.js', 'const cands = names.filter(s => s === agreed || near(s));', 'const cands = names.filter(s => reads.some(r => levenshtein(r.norm, s.norm) <= 2));']
};

const row = (k, stars, ...reads) => reads.map(([text, conf]) => ({ text, conf, rowKey: '0:' + k, stars, starsReliable: true }));
const UP = row(0, 2, ['シンパシー', 92], ['シンパシー', 93]);
const DOWN = row(2, 3, ['川崎レース場〇', 94], ['川崎レース場〇', 94]);
const CASES = {
	order: [...UP, ...row(1, 3, ['ー匹矮', 39], ['ー匹狩', 45]), ...DOWN],
	chars: [...row(1, 3, ['ー匿鍋', 48], ['一医蜀', 40])],
	agree: [...UP, ...row(1, 3, ['に匹鋼', 40], ['一匹献', 49]), ...row(2, 2, ['ゅ回り〇', 40])],
	single: [...row(1, 3, ['ー匹献', 40])],
	against: [...DOWN.map((l) => ({ ...l, rowKey: '0:0' })), ...row(1, 3, ['ー匹矮', 39], ['ー匹狩', 45])],
	small: [...row(0, 2, ['一匹狼', 80]), ...row(1, 2, ['目りO', 70], ['団り〇', 86]), ...row(2, 3, ['探求心', 94], ['探求心', 94])]
};

export async function register379(env) {
	const { block, assert, browser, base, fs, path, REPO_ROOT, USER_DATA } = env;
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const open = async (file) => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		const page = await ctx.newPage();
		page.setDefaultTimeout(20000);
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		await page.addInitScript((d) => localStorage.setItem('umaSkillDeck:userData', JSON.stringify(d)), USER_DATA);
		const br = BREAKS[process.env.T379_BREAK];
		if (br) await page.route('**/' + br[0] + '*', (route) => {
			const body = read(br[0]);
			if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
			return route.fulfill({ status: 200, contentType: (br[0].endsWith('.html') ? 'text/html' : 'text/javascript') + '; charset=utf-8', body: body.replace(br[1], br[2]) });
		});
		await page.goto(base + '/' + file, { waitUntil: 'load', timeout: 60000 });
		await page.waitForFunction(() => typeof pickThreeCharRows === 'function' && typeof processImages === 'function');
		return { ctx, page, errors };
	};
	const check = (r, who) => {
		assert(r.order.names.includes('一匹狼') && r.order.stars === 3, `T379 ${who}: 信頼度の低い1字違いの行が、上下の行の並びで 一匹狼★3 に決まる`, r.order);
		assert(r.chars.names.join() === '一匹狼', `T379 ${who}: 「匹」「狼」の読み違いの字だけの行も 一匹狼 に決まる`, r.chars);
		assert(r.agree.names.includes('一匹狼'), `T379 ${who}: 下の行が決まらなくても、2つの読みから見ていちばん近い名前がそろえば 一匹狼 に決まる`, r.agree);
		assert(r.single.names.length === 0, `T379 ${who}: 信頼度の低い読みが1つだけで上下も分からない行は拾わない`, r.single);
		assert(!r.against.names.includes('一匹狼'), `T379 ${who}: ゲーム内の並びと食い違う行は拾わない`, r.against);
		assert(!r.small.names.includes('粘り腰') && r.small.names.includes('一匹狼') && r.small.names.includes('探求心'), `T379 ${who}: 「小回り○」の崩れた行を 粘り腰 に当てない`, r.small);
		assert(r.kept, `T379 ${who}: 読んだ行そのものは書き換えない`, r.kept);
	};

	await block('T379(1) 字の直し: 直す前の字は、マスターと data/ のどの名前にも使われていない', async () => {
		const names = new Set();
		const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') Object.keys(o).forEach((k) => { if (k === 'name' && typeof o[k] === 'string') names.add(o[k]); else walk(o[k]); }); };
		['uma-skill-deck-skills.json', ...fs.readdirSync(path.join(REPO_ROOT, 'data')).filter((f) => f.endsWith('.json')).map((f) => 'data/' + f)].forEach((f) => walk(JSON.parse(read(f))));
		const { ctx, page, errors } = await open('exam.html');
		const hit = await page.evaluate((names) => names.filter((n) => fixShortNameChars({ text: n }).text !== n), Array.from(names));
		assert(names.size > 1000 && hit.length === 0, 'T379(1) どの名前も変わらない', { names: names.size, hit });
		assert(errors.length === 0, 'T379(1) エラー0', errors.slice(0, 3));
		await ctx.close();
	});

	await block('T379(2) UmaStar: 3文字の名前の行の拾い直し', async () => {
		const { ctx, page, errors } = await open('special.html');
		await page.waitForFunction(() => { try { return allSkillNamesDictionary().list.length > 400; } catch (e) { return false; } });
		const r = await page.evaluate((cases) => {
			const before = JSON.stringify(cases);
			const dict = allSkillNamesDictionary();
			skillList = dict.list.slice();   // 対象スキルの範囲で落とさない
			const out = {};
			Object.keys(cases).forEach((k) => { const m = matchWithAllSkillNames(cases[k], dict); out[k] = { names: Array.from(m.detectedSkills), stars: m.skillStars['一匹狼'] }; });
			out.kept = JSON.stringify(cases) === before;
			return out;
		}, CASES);
		check(r, 'UmaStar');
		assert(errors.length === 0, 'T379(2) エラー0', errors.slice(0, 3));
		await ctx.close();
	});

	await block('T379(3) UmaExam: 3文字の名前の行の拾い直し（全部の名前の照合と、いつもの判定）', async () => {
		const { ctx, page, errors } = await open('exam.html');
		const r = await page.evaluate(async (cases) => {
			await loadMelopSheet(); await loadSkillDisplayOrder();
			const before = JSON.stringify(cases);
			const d = buildSkillDictionary(EXAM_SKILL_LIST.map((s) => s.name));
			const run = { skillList: d.list, skillIndex: d.index, factors: new Set(), genes: new Set() };
			const full = {}, usual = {};
			Object.keys(cases).forEach((k) => {
				const m = matchMelopLines(cases[k], melopSheet);
				full[k] = { names: Array.from(m.detectedSkills), stars: m.skillStars['一匹狼'] };
				const u = judgeFactorLines(cases[k], run);
				addOrderPicksInScope(u, cases[k], melopSheet, run, m);
				usual[k] = { names: Array.from(u.detectedSkills), stars: u.skillStars['一匹狼'] };
			});
			full.kept = usual.kept = JSON.stringify(cases) === before;
			return { full, usual };
		}, CASES);
		check(r.full, 'UmaExam の全部の名前の照合');
		check(r.usual, 'UmaExam のいつもの判定');
		assert(errors.length === 0, 'T379(3) エラー0', errors.slice(0, 3));
		await ctx.close();
	});
}
