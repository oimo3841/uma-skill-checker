// T260（2026-12-13）の検査。UmaStar の結合画像のパネルに、手で色を付ける（js/manual-color.js）。
//  (1) 色を付けなければ保存の画像はバイトまで変わらない。色を付けると保存の画像に入る。すべて外すと元のバイトに戻る
//  (2) 分類マーカーの枠があるパネルに色を付けると、手の色で描く（外すとマーカーの表示に戻る）
//  (3) UmaExam には「色を付ける」を出さない
// 素材は test-images の静止画（3人×2枚）。OCR は回さず、(2) は読み取り結果を作り物にして入れる。
// run-smoke.mjs の末尾から register260() で呼ばれる（塊の見出しはすべて「T260」で始まる。`npm run test:visual -- --only=T260` で回せる）。

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const RED = [0xD3, 0x2F, 0x2F];   // 手で付ける色の1つめ（赤）の枠
const TEAL = [0x00, 0x80, 0x70];  // 分類マーカー（サポカ）の枠

// ページの中の道具
const TOOLS = String.raw`
window.__t260 = {
	async addPeople() {
		for (let p = 0; p < 3; p++) {
			const files = [];
			for (const n of [p * 2 + 1, p * 2 + 2]) files.push(new File([await (await fetch('/test-images/2026-09-15_3/2026-09-15_3_0' + n + '.png')).blob()], n + '.png', { type: 'image/png' }));
			addPersonFiles(p, files);
		}
	},
	// 親の行の 0〜5 番目を「サポカ」の分類として読めたことにする
	async fakeMarkers() {
		const geo = [];
		for (const f of persons[0].files) {
			const img = await loadImage(f), base = toBaseCanvas(img), diag = [];
			maskVideoFrameMargins(base, diag, false);
			maskScrollbarThumb(base, diag);
			const det = detectSkillRows(base, diag);
			geo.push({ rows: det && det.rows, columnXs: det && det.columnXs, scale: img.naturalWidth / base.width });
		}
		const names = ['あ', 'い', 'う', 'え', 'お', 'か'];
		const lines = names.map((n, i) => ({ text: n, rowKey: '0:' + i }));
		const res = { detectedSkills: new Set(names), skillStars: {}, skillSources: Object.fromEntries(names.map((n, i) => [n, [i]])), matchReasons: {} };
		stitchSnapshot = Object.assign(captureStitchSnapshot(), { kindByName: Object.fromEntries(names.map((n) => [n, 'card'])), geneNames: [], entries: [], results: [res, null, null] });
		personGeometry[0] = geo; personLines[0] = lines; personResults[0] = res;
		stitchParts = Object.assign(stitchPartsAll(false), { marker: true, cols: 3 });
	},
	async saved() {
		const href = document.querySelector('#stitch-result-content a[data-stitch-dl]').getAttribute('href');
		return new Uint8Array(await (await fetch(href)).arrayBuffer()).reduce((s, b) => s + String.fromCharCode(b), '');
	},
	// 枠の左端（パネルの中ほどの高さ）の画素に、その色があるか
	edgeHas(i, rgb) {
		const c = document.querySelector('.mc canvas'), b = UmaManualColor.current().boxes[i];
		const d = c.getContext('2d').getImageData(Math.round(b.x0) - 2, Math.round((b.y0 + b.y1) / 2), 6, 1).data;
		for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - rgb[0]) < 30 && Math.abs(d[k + 1] - rgb[1]) < 30 && Math.abs(d[k + 2] - rgb[2]) < 30) return true;
		return false;
	}
};
`;

export async function register260(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const hasImages = fs.existsSync(path.join(REPO_ROOT, 'test-images', '2026-09-15_3', '2026-09-15_3_01.png'));
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::/.test(m));

	const prepare = async (markers) => {
		const sp = await openPage(browser, base, 'special.html', { width: 1280, height: 900 }, EMPTY);
		const page = sp.page;
		if (await page.isVisible('#ui-notice')) await page.click('#ui-notice-ok');   // お知らせが自動で開く日は閉じておく
		page.setDefaultTimeout(120000);
		await page.addScriptTag({ content: TOOLS });
		await page.evaluate(() => __t260.addPeople());
		await page.waitForTimeout(2500);
		if (markers) await page.evaluate(() => __t260.fakeMarkers());
		await page.evaluate(async (m) => { await runImageStitching({ quiet: true, withMarks: m }); openDrawer('stitch'); }, markers);
		await page.waitForSelector('#stitch-result-content a[data-stitch-dl]');
		await page.waitForTimeout(800);
		return sp;
	};
	const openColor = async (page) => {
		await page.click('#stitch-result-content .stitch-color-btn >> nth=0');
		await page.waitForFunction(() => UmaManualColor.current() && !UmaManualColor.current().busy());
	};
	const closeColor = async (page) => {
		await page.click('.mc-close');
		await page.waitForFunction(() => !document.querySelector('.mc'));
		await page.waitForTimeout(800);
	};
	// i 番目のパネルを押して、描き直しと書き出しを待つ
	const tap = async (page, i) => {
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
	const edgeHas = (page, i, rgb) => page.evaluate(([i, rgb]) => __t260.edgeHas(i, rgb), [i, rgb]);

	await block('T260(1) UmaStar 手で付けた色: 付けなければ保存の画像はバイトまで同じ・付けると入る・すべて外すと元に戻る', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(false);
		const page = sp.page;
		try {
			const before = await page.evaluate(() => __t260.saved());
			await openColor(page);
			const n = await page.evaluate(() => UmaManualColor.current().boxes.length);
			assert(n > 0, 'T260 色を付けられる場所がある', n);
			await closeColor(page);
			assert((await page.evaluate(() => __t260.saved())) === before, 'T260 開いて閉じただけでは保存の画像はバイトまで同じ');
			await openColor(page);
			assert(!(await edgeHas(page, 0, RED)), 'T260 押す前のパネルに赤い枠は無い');
			await tap(page, 0);
			assert(await edgeHas(page, 0, RED), 'T260 押したパネルに赤い枠が付く');
			await closeColor(page);
			const colored = await page.evaluate(() => __t260.saved());
			assert(colored !== before, 'T260 色を付けると保存の画像が変わる');
			// 「画像を更新」と同じく組み直しても、色は残る
			await page.evaluate(async () => { await runImageStitching({ quiet: true }); openDrawer('stitch'); });
			await page.waitForTimeout(800);
			assert((await page.evaluate(() => __t260.saved())) === colored, 'T260 組み直したあとの保存の画像にも色が残る');
			await openColor(page);
			assert(await edgeHas(page, 0, RED), 'T260 閉じて開き直しても色は残る');
			await page.click('.mc-clear');
			await page.waitForFunction(() => !UmaManualColor.current().busy());
			await closeColor(page);
			assert((await page.evaluate(() => __t260.saved())) === before, 'T260 すべて外すと保存の画像は元のバイトに戻る');
			assert(jsErrors(sp.errors).length === 0, 'T260 コンソールのエラーは0', jsErrors(sp.errors));
		} finally { await page.context().close(); }
	});

	await block('T260(2) UmaStar 分類マーカーの枠があるパネルに色を付けると手の色になり、外すとマーカーに戻る', async () => {
		if (!hasImages) { assert(false, '前提: test-images/2026-09-15_3 がある（メインから写す）'); return; }
		const sp = await prepare(true);
		const page = sp.page;
		try {
			const before = await page.evaluate(() => __t260.saved());
			await openColor(page);
			const marked = await page.evaluate((teal) => UmaManualColor.current().boxes.map((b, i) => (__t260.edgeHas(i, teal) ? i : -1)).filter((i) => i >= 0), TEAL);
			assert(marked.length > 0, 'T260 分類マーカーの枠があるパネルがある（前提）', marked.length);
			if (!marked.length) return;
			const i = marked[0];
			await tap(page, i);
			assert((await edgeHas(page, i, RED)) && !(await edgeHas(page, i, TEAL)), 'T260 マーカーの枠があるパネルは手の色（赤）で描く');
			await tap(page, i);
			assert((await edgeHas(page, i, TEAL)) && !(await edgeHas(page, i, RED)), 'T260 もう一度押すとマーカーの枠に戻る');
			await closeColor(page);
			assert((await page.evaluate(() => __t260.saved())) === before, 'T260 外したあとの保存の画像は元のバイトに戻る');
		} finally { await page.context().close(); }
	});

	await block('T260(3) UmaExam には「色を付ける」を出さない', async () => {
		const sp = await openPage(browser, base, 'exam.html', { width: 1280, height: 900 }, EMPTY);
		const page = sp.page;
		page.setDefaultTimeout(120000);
		try {
			// 結合の結果の塊を、作り物の画で作る
			const r = await page.evaluate(() => {
				const box = document.getElementById('stitch-result-content');
				const c = document.createElement('canvas');
				c.width = 40; c.height = 30;
				c.getContext('2d').fillRect(0, 0, 40, 30);
				c._personMeta = []; c._stitchWarnings = [];
				box.textContent = '';
				appendStitchResultBlock(box, PERSON_SETS[0], c);
				return { dl: box.querySelectorAll('a[download]').length, color: document.querySelectorAll('.stitch-color-btn, .sr-color').length, mc: typeof UmaManualColor };
			});
			assert(r.dl > 0 && r.color === 0 && r.mc === 'undefined', 'T260 UmaExam の結合画像に「色を付ける」は無い', r);
		} finally { await page.context().close(); }
	});
}
