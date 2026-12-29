// T273（2026-12-21）の検査。UmaStar の結合画像の「色を付ける」画面の「色を保存」（js/manual-color.js・special.html）。
//  (1) ボタンは「全体」の左・色が1つも無いと押せない・押すと保存の組み合わせ（スキル名と色）が残る
//  (2) 保存済みで再度押すと「保存された組み合わせを上書きしますか？」（いいえ＝そのまま・はい＝置き換え）
//  (3) 次の結合画像で「色を付ける」を開くと「前回と同じ色を付与しますか？」（いいえ＝付けない・はい＝同じスキル名のパネルに色が付く）
//  (4) T424: OCR していない結合画像は、開くと名前を読む（②は空でよい・聞かない）→同じ名前の全部に色・保存できる・360px で横にはみ出さない
//  (5) T424: 読めないときは知らせて、押した所だけに色。名前が無ければ保存しない
//  (6) T424: OCR をしていない次の結合画像でも「前回と同じ色を付与しますか？」→「はい」で色を付ける
//  (7) T424: 1つ押すと親・祖の同じ名前の全部に付く・別の色・外すも全部。読んでいる間に押した色は読めたあとに広がる
// 素材は test-images の静止画（3人×2枚）。OCR は回さず、読み取り結果を作り物にして入れる（T260 と同じ作り）。
// run-smoke.mjs の末尾から register273() で呼ばれる（塊の見出しはすべて「T273」で始まる。`npm run test:visual -- --only=T273` で回せる）。

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const KEY = 'uma-special-color-saved';

const TOOLS = String.raw`
window.__t273 = {
	async addPeople() {
		for (let p = 0; p < 3; p++) {
			const files = [];
			for (const n of [p * 2 + 1, p * 2 + 2]) files.push(new File([await (await fetch('/test-images/2026-09-15_3/2026-09-15_3_0' + n + '.png')).blob()], n + '.png', { type: 'image/png' }));
			addPersonFiles(p, files);
		}
	},
	// 3人とも、行ごとに作り物のスキル名（'ス0'〜'ス8'）を読み取れたことにする。同じ名前が別の行・別の人にも出る
	async fakeNames() {
		for (let p = 0; p < 3; p++) {
			const geo = [];
			for (const f of persons[p].files) {
				const img = await loadImage(f), base = toBaseCanvas(img), diag = [];
				maskVideoFrameMargins(base, diag, false);
				maskScrollbarThumb(base, diag);
				const det = detectSkillRows(base, diag);
				geo.push({ rows: det && det.rows, columnXs: det && det.columnXs, scale: img.naturalWidth / base.width });
			}
			const lines = [], src = {}, names = [];
			geo.forEach((g, fi) => (g.rows || []).forEach((row, ri) => {
				const name = 'ス' + ((ri + (row.col || 0) * 3) % 9);
				if (!src[name]) { src[name] = []; names.push(name); }
				src[name].push(lines.length);
				lines.push({ text: name, rowKey: fi + ':' + ri });
			}));
			personGeometry[p] = geo; personLines[p] = lines;
			personResults[p] = { detectedSkills: new Set(names), skillStars: {}, skillSources: src, matchReasons: {} };
			keepPanelNames(persons[p].files, geo, lines, { namesAll: { detectedSkills: new Set(names), skillSources: Object.assign({}, src), matchReasons: {} } }, lines);
		}
		stitchSnapshot = Object.assign(captureStitchSnapshot(), { kindByName: {}, geneNames: [], entries: [], results: [null, null, null] });
	}
};
`;

export async function register273(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const hasImages = fs.existsSync(path.join(REPO_ROOT, 'test-images', '2026-09-15_3', '2026-09-15_3_01.png'));
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::/.test(m));

	// ページを開いて結合する。names … 読み取り結果（作り物）を入れるか。ctx を渡すと、同じ場所の保存（localStorage）を引き継ぐ
	const prepare = async (names, width, ctx) => {
		const sp = ctx ? { page: await ctx.newPage(), errors: [] } : await openPage(browser, base, 'special.html', { width: width || 1280, height: 900 }, EMPTY);
		const page = sp.page;
		if (ctx) {
			page.on('pageerror', (e) => sp.errors.push(String(e)));
			page.on('console', (m) => { if (m.type() === 'error') sp.errors.push(m.text()); });
			await page.goto(base + '/special.html');
			await page.waitForTimeout(1500);
		}
		if (await page.isVisible('#ui-notice')) await page.click('#ui-notice-ok');   // お知らせが自動で開く日は閉じておく
		page.setDefaultTimeout(120000);
		await page.addScriptTag({ content: TOOLS });
		await page.evaluate(() => __t273.addPeople());
		await page.waitForTimeout(2500);
		if (names) await page.evaluate(() => __t273.fakeNames());
		await page.evaluate(async () => { await runImageStitching({ quiet: true, withMarks: false }); openDrawer('stitch'); });
		await page.waitForSelector('#stitch-result-content a[data-stitch-dl]');
		await page.waitForTimeout(800);
		return sp;
	};
	const openColor = async (page) => {
		await page.click('#stitch-result-content .stitch-color-btn >> nth=0');
		await page.waitForFunction(() => UmaManualColor.current() && !UmaManualColor.current().busy());
	};
	const idle = (page) => page.waitForFunction(() => !UmaManualColor.current().busy());
	const closeColor = async (page) => {
		await page.click('.mc-close');
		await page.waitForFunction(() => !document.querySelector('.mc'));
		await page.waitForTimeout(500);
	};
	const tap = async (page, i, color) => {
		if (color !== undefined) await page.click('.mc-sw >> nth=' + color);
		const n = await page.evaluate(() => Number(document.querySelector('.mc').dataset.mcRenders));
		const p = await page.evaluate((i) => {
			const sc = document.querySelector('.mc-scroll'), c = sc.querySelector('canvas'), b = UmaManualColor.current().boxes[i];
			let k = c.getBoundingClientRect().width / c.width;
			sc.scrollLeft = Math.max(0, b.x0 * k - 8); sc.scrollTop = Math.max(0, b.y0 * k - 40);
			const r = c.getBoundingClientRect(); k = r.width / c.width;
			return { x: r.left + (b.x0 + b.x1) / 2 * k, y: r.top + (b.y0 + b.y1) / 2 * k };
		}, i);
		await page.mouse.click(p.x, p.y);
		await page.waitForFunction((n) => Number(document.querySelector('.mc').dataset.mcRenders) > n && !UmaManualColor.current().busy(), n);
	};
	const stored = (page) => page.evaluate((k) => { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; }, KEY);
	const askText = (page) => page.evaluate(() => { const e = document.querySelector('.mc-ask-text'); return e ? e.textContent : null; });
	const answer = async (page, yes) => {
		await page.click('.mc-ask-btns button >> nth=' + (yes ? 1 : 0));
		await page.waitForFunction(() => !document.querySelector('.mc-ask'));
	};

	await block('T273(1) UmaStar 色を保存: ボタンは「全体」の左・色が無いと押せない・押すとスキル名と色の組み合わせが残る', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(true);
		const page = sp.page;
		try {
			await openColor(page);
			const order = await page.evaluate(() => Array.from(document.querySelectorAll('.mc-top > *')).map((e) => e.className.split(' ').filter((c) => /^mc-/.test(c))[0] || ''));
			assert(order.indexOf('mc-save') > 0 && order.indexOf('mc-save') + 1 === order.indexOf('mc-zoom'), 'T273 「色を保存」は「全体」のすぐ左にある', order);
			assert((await page.textContent('.mc-save')) === '色を保存', 'T273 ボタンの文言は「色を保存」');
			assert(await page.evaluate(() => document.querySelector('.mc-save').disabled), 'T273 色が1つも無いときは押せない');
			assert((await stored(page)) === null && !(await askText(page)), 'T273 保存が無いときは確認を出さない');
			await tap(page, 0, 0);
			await tap(page, 1, 5);
			assert(!(await page.evaluate(() => document.querySelector('.mc-save').disabled)), 'T273 色を付けると押せる');
			await page.click('.mc-save');
			await page.waitForSelector('.mc-note');
			assert((await page.textContent('.mc-note')) === '色を保存しました', 'T273 保存したことを知らせる');
			const s = await stored(page);
			assert(s && s.v === 1 && s.list.length === 2 && s.list.some((e) => e.c === 0) && s.list.some((e) => e.c === 5) && s.list.every((e) => /^ス\d$/.test(e.n)), 'T273 スキル名と色が2組、保存に残る', s);
			assert(jsErrors(sp.errors).length === 0, 'T273 コンソールのエラーは0', jsErrors(sp.errors));
		} finally { await page.context().close(); }
	});

	await block('T273(2) UmaStar 色を保存: 保存があるときに再度押すと「保存された組み合わせを上書きしますか？」（いいえ＝そのまま・はい＝置き換え）', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(true);
		const page = sp.page;
		try {
			await openColor(page);
			await tap(page, 0, 0);
			await page.click('.mc-save');
			await page.waitForSelector('.mc-note');
			const first = await stored(page);
			await tap(page, 1, 3);
			await page.click('.mc-save');
			await page.waitForSelector('.mc-ask');
			assert((await askText(page)) === '保存された組み合わせを上書きしますか？', 'T273 上書きの確認の文');
			assert((await page.$$eval('.mc-ask-btns button', (b) => b.map((x) => x.textContent))).join() === 'いいえ,はい', 'T273 選べるのは「いいえ」「はい」');
			await answer(page, false);
			assert(JSON.stringify(await stored(page)) === JSON.stringify(first), 'T273 「いいえ」なら保存は変わらない');
			await page.click('.mc-save');
			await page.waitForSelector('.mc-ask');
			await page.keyboard.press('Escape');
			await page.waitForFunction(() => !document.querySelector('.mc-ask'));
			assert(!!(await page.$('.mc')) && JSON.stringify(await stored(page)) === JSON.stringify(first), 'T273 確認の中の Esc は「いいえ」（色を付ける画面は閉じない）');
			await page.click('.mc-save');
			await page.waitForSelector('.mc-ask');
			await answer(page, true);
			await page.waitForSelector('.mc-note');
			const second = await stored(page);
			assert(second.list.length === 2 && second.list.some((e) => e.c === 3), 'T273 「はい」なら今の色の組み合わせに置き換わる', second);
			assert(jsErrors(sp.errors).length === 0, 'T273 コンソールのエラーは0', jsErrors(sp.errors));
		} finally { await page.context().close(); }
	});

	await block('T273(3) UmaStar 色を保存: 次の結合画像で「色を付ける」を開くと「前回と同じ色を付与しますか？」（いいえ＝付けない・はい＝同じスキル名に色）', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(true);
		const page = sp.page, ctx = page.context();
		try {
			await openColor(page);
			await tap(page, 0, 0);
			await tap(page, 1, 5);
			await page.click('.mc-save');
			await page.waitForSelector('.mc-note');
			const s = await stored(page);
			const want = {};
			s.list.forEach((e) => { want[e.n] = e.c; });
			await closeColor(page);
			// 同じセッションで開き直しても、すでに色があるときは聞かない
			await openColor(page);
			assert(!(await askText(page)), 'T273 すでに色が付いている画像を開き直したときは聞かない');
			await closeColor(page);
			// 次の結合画像（ページを開き直す。保存は残る）
			const next = await prepare(true, 1280, ctx);
			const p2 = next.page;
			await p2.click('#stitch-result-content .stitch-color-btn >> nth=0');
			await p2.waitForSelector('.mc-ask');
			assert((await askText(p2)) === '前回と同じ色を付与しますか？', 'T273 次の結合画像で開くと確認が出る');
			assert(await p2.evaluate(() => Object.keys(UmaManualColor.current().colors()).length === 0), 'T273 答えるまでは色を付けない');
			await answer(p2, false);
			await idle(p2);
			assert(await p2.evaluate(() => Object.keys(UmaManualColor.current().colors()).length === 0), 'T273 「いいえ」なら色は付かない');
			await closeColor(p2);
			await p2.click('#stitch-result-content .stitch-color-btn >> nth=0');
			await p2.waitForSelector('.mc-ask');
			await answer(p2, true);
			await idle(p2);
			const got = await p2.evaluate(() => UmaManualColor.current().colors());
			const names = await p2.evaluate(() => UmaManualColor.current().boxes.map((b, i) => i));
			const n = Object.keys(got).length;
			assert(n > 2 && Object.values(got).every((c) => c === 0 || c === 5), 'T273 「はい」なら保存のスキル名と同じパネルすべてに、保存の色が付く（2か所より多い）', { n: n, all: names.length });
			// 付いた色は手で付けたのと同じ（もう一度押すと、同じ名前の全部から外れる・すべて外せる）
			const first = Number(Object.keys(got)[0]);
			const same = await p2.evaluate((i) => { const c = UmaManualColor.current(), n = c.nameOf(i); return c.boxes.filter((b, k) => c.nameOf(k) === n).length; }, first);
			await p2.click('.mc-sw >> nth=' + got[first]);
			await tap(p2, first);
			assert(Object.keys(await p2.evaluate(() => UmaManualColor.current().colors())).length === n - same, 'T424 付いた色は、パネルを押すと同じ名前の全部から外れる', { n: n, same: same });
			await p2.click('.mc-clear');
			await idle(p2);
			assert(Object.keys(await p2.evaluate(() => UmaManualColor.current().colors())).length === 0, 'T273 「色をすべて外す」で全部外れる');
			assert(jsErrors([].concat(sp.errors, next.errors)).length === 0, 'T273 コンソールのエラーは0', jsErrors([].concat(sp.errors, next.errors)));
		} finally { await ctx.close(); }
	});

	// 名前の読み取りの代わり（作り物の読み取り結果を入れる）。本物の OCR（tesseract.js）は検査の環境では動かさない
	// mode … 'ok'（読める）・'fail'（読めない）・'noname'（読めたがスキル名が1つも無い）・'hold'（window.__release() まで待つ）
	const stubRead = (page, mode) => page.evaluate((mode) => {
		window.__ocrCalls = 0;
		let done = false;
		readPanelNames = async () => {
			window.__ocrCalls++;
			if (done) return true;
			if (mode === 'fail') return false;
			if (mode === 'hold') await new Promise((r) => { window.__release = r; });
			if (mode === 'noname') for (let p = 0; p < 3; p++) keepPanelNames(persons[p].files, [], [], { namesAll: { detectedSkills: new Set(), skillSources: {}, matchReasons: {} } }, []);
			else { const snap = stitchSnapshot; await __t273.fakeNames(); stitchSnapshot = snap; }
			done = true;
			return true;
		};
		skillList = [];
	}, mode);
	const colorsNow = (page) => page.evaluate(() => UmaManualColor.current().colors());
	const sameName = (page, i) => page.evaluate((i) => { const c = UmaManualColor.current(), n = c.nameOf(i); return c.boxes.map((b, k) => k).filter((k) => c.nameOf(k) === n); }, i);
	const clickOpen = (page) => page.click('#stitch-result-content .stitch-color-btn >> nth=0');
	const settled = (page) => page.waitForFunction(() => UmaManualColor.current() && !UmaManualColor.current().reading() && !UmaManualColor.current().busy());

	await block('T273(4) UmaStar 色を保存(T424): OCR していない結合画像は、開くと名前を読み、②が空でも保存できる', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(false, 360);
		const page = sp.page;
		try {
			await stubRead(page, 'ok');
			await openColor(page);
			await settled(page);
			assert((await page.evaluate(() => window.__ocrCalls)) === 1 && !(await askText(page)), 'T424 開くと聞かずに名前を1回読む（保存が無いときは何も聞かない）');
			await tap(page, 0, 0);
			await page.click('.mc-save');
			await page.waitForSelector('.mc-note');
			assert((await page.textContent('.mc-note')) === '色を保存しました' && !(await askText(page)), 'T424 ②が空でも、聞かずに保存する');
			await closeColor(page);
			await openColor(page);
			assert((await page.evaluate(() => window.__ocrCalls)) === 1 && !(await page.evaluate(() => UmaManualColor.current().reading())), 'T424 読み終えた画像は、開き直しても読み直さない');
			const s1 = await stored(page);
			assert(s1 && s1.list.length === 1 && s1.list[0].c === 0 && /^ス\d$/.test(s1.list[0].n), 'T424 付けた色が保存される', s1);
			const fit = await page.evaluate(() => { const t = document.querySelector('.mc-top'); return { cw: t.clientWidth, sw: t.scrollWidth, right: Math.round(document.querySelector('.mc-dl').getBoundingClientRect().right) }; });
			assert(fit.sw <= fit.cw && fit.right <= 360, 'T273 360px で上の行が横にはみ出さない', fit);
			assert(jsErrors(sp.errors).length === 0, 'T273 コンソールのエラーは0', jsErrors(sp.errors));
		} finally { await page.context().close(); }
	});

	await block('T273(5) UmaStar 色を保存(T424): 名前が読めないときは知らせて、押した所だけ・保存しない', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(false);
		const page = sp.page;
		try {
			await stubRead(page, 'fail');
			await clickOpen(page);
			await page.waitForSelector('.mc-note');
			assert((await page.textContent('.mc-note')) === 'OCRできませんでした', 'T424 読めなかったことを知らせる');
			await tap(page, 0, 0);
			assert(Object.keys(await colorsNow(page)).length === 1, 'T424 名前が無ければ、押した所だけに付く');
			await page.click('.mc-save');
			await page.waitForFunction(() => window.__ocrCalls === 2);
			assert((await stored(page)) === null, 'T273 何も保存しない（押すともう一度読む）');
			await closeColor(page);
			await stubRead(page, 'noname');
			await openColor(page);
			await settled(page);
			await page.click('.mc-save');
			await page.waitForSelector('.mc-note');
			assert((await page.textContent('.mc-note')) === 'スキル名を読み取れたパネルに色がありません' && (await stored(page)) === null, 'T273 読めても名前が無ければ、そう知らせて保存しない');
			assert(jsErrors(sp.errors).length === 0, 'T273 コンソールのエラーは0', jsErrors(sp.errors));
		} finally { await page.context().close(); }
	});

	await block('T273(6) UmaStar 色を保存(T424): OCR していない次の結合画像でも「前回と同じ色を付与しますか？」→「はい」で付く', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(false);
		const page = sp.page;
		try {
			await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, list: [{ n: 'ス0', c: 0 }, { n: 'ス4', c: 5 }] })), KEY);
			await stubRead(page, 'ok');
			await clickOpen(page);
			await page.waitForSelector('.mc-ask');
			assert((await askText(page)) === '前回と同じ色を付与しますか？', 'T273 OCR をしていなくても、開くと確認が出る');
			await answer(page, true);
			await settled(page);
			const got = await colorsNow(page);
			assert(Object.keys(got).length > 2 && Object.values(got).every((c) => c === 0 || c === 5), 'T273 「はい」なら保存のスキル名と同じパネルすべてに色が付く', Object.keys(got).length);
			assert(jsErrors(sp.errors).length === 0, 'T273 コンソールのエラーは0', jsErrors(sp.errors));
		} finally { await page.context().close(); }
	});

	await block('T273(7) UmaStar 色を付ける(T424): 同じスキル名の親・祖の全部に付く・変える・外す', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(false);
		const page = sp.page;
		try {
			await stubRead(page, 'hold');
			await openColor(page);
			assert((await page.textContent('.mc-save')) === 'OCR中…', 'T424 読んでいる間はボタンに「OCR中…」');
			await tap(page, 0, 0);
			assert(Object.keys(await colorsNow(page)).length === 1, 'T424 読んでいる間も色を付けられる');
			await page.evaluate(() => window.__release());
			await settled(page);
			const g = await sameName(page, 0);
			const people = await page.evaluate((g) => new Set(g.map((k) => UmaManualColor.current().boxes[k].person.idx)).size, g);
			let got = await colorsNow(page);
			assert(people === 3 && Object.keys(got).map(Number).sort((a, b) => a - b).join() === g.join() && g.every((k) => got[k] === 0), 'T424 読めたあと、親と祖2人の同じスキル名の全部に広がる', { people: people, g: g.length });
			// 祖のパネルを別の色で押すと、全員の色が変わる。もう一度押すと全員から外れる
			const last = g[g.length - 1];
			await tap(page, last, 5);
			got = await colorsNow(page);
			assert(g.every((k) => got[k] === 5) && Object.keys(got).length === g.length, 'T424 祖で色を変えると、全員の色が変わる');
			await tap(page, last);
			assert(Object.keys(await colorsNow(page)).length === 0, 'T424 もう一度押すと、全員から外れる');
			assert(jsErrors(sp.errors).length === 0, 'T273 コンソールのエラーは0', jsErrors(sp.errors));
		} finally { await page.context().close(); }
	});
}
