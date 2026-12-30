// T411 の検査（UmaExam の「因子スコア計算機用にコピー」）。画像は使わず、読めた行を作り物で渡す。
//  - 必ず100行・読んだ人のいる所までの人数×2列（親Aだけ＝2列。あいだの読んでいない人の列は空けたまま、うしろの列は出さない）。空の行は名前が空で★1
//  - 固有の右隣、読んだ順。緑因子（継承固有）は入れず、知らせもしない。字は貼り付け先に直す。貼り付け先に無い名前・★の読めない因子は入れずに知らせる
//  - レース因子・その他因子は、チェックしている種類だけが入り、外している種類は知らせる。表・めろっぷ用のコピー・★の数のコピーは変わらない
//  - 収録している名前が、すべて「直して出す」か「入れない」に分かれる
// run-smoke.mjs の末尾から register411() で呼ばれる（`npm run test:visual -- --only=T411`）。

import { waitNoticeSettled } from './lib/notice.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const row = (k, stars, text) => ({ text, conf: 95, rowKey: '0:' + k, stars, starsReliable: true });

export async function register411({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const open = async (width, height) => {
		const sp = await openPage(browser, base, 'exam.html', { width, height }, EMPTY);
		await sp.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
		await sp.page.waitForFunction(() => typeof processImages === 'function' && skillList.length > 0);
		await waitNoticeSettled(sp.page);
		if (await sp.page.evaluate(() => uiNoticeOpen)) await sp.page.keyboard.press('Escape');
		await sp.page.waitForFunction(() => !uiNoticeOpen);
		return sp;
	};
	// lines: 人の番号 → 読めた行。green: 人の番号 → { name, stars } か null。right: 人の番号 → 固有の右隣の行
	const run = (page, { lines, green = {}, right = {}, races = true, others = true }) => page.evaluate(async ({ lines, green, right, races, others }) => {
		window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }) }) };
		window.UmaOcrPool = null;
		const order = Object.keys(lines).map(Number).sort((a, b) => a - b);
		let g = 0, t = 0;
		readGreenFactor = async () => { const i = order[g++]; return green[i] || null; };
		readMelopTopRow = async () => { const i = order[t++]; return { found: true, file: '1.png', uniqueStars: 1, extraLines: right[i] || [], blue: null, red: null }; };
		processPersonImages = async (w, files, label) => ({ lines: JSON.parse(JSON.stringify(lines[PERSON_LABELS.indexOf(label)] || [])), skipped: [], warned: [], geometry: [null] });
		setScoreMode(true);
		setRaceFactorsOn(races);
		setOtherFactorsOn(others);
		const file = new File(['x'], '1.png', { type: 'image/png' });
		const r = captureRun();
		r.files = r.files.map((_, i) => (lines[i] ? [file] : []));
		const ok = await processImages({ run: r });
		selectResultTab('result');
		openDrawer('result');
		return { ok };
	}, { lines, green, right, races, others });
	const press = async (page) => {
		await page.evaluate(() => navigator.clipboard.writeText(''));
		await page.click('#score-copy-btn');
		await page.waitForFunction(async () => (await navigator.clipboard.readText()) !== '');
		return page.evaluate(async () => {
			const n = document.getElementById('score-copy-note');
			return { text: (await navigator.clipboard.readText()).replace(/\r/g, ''), toast: document.body.textContent.includes('因子スコア計算機のP9') ? 'P9' : document.body.textContent.includes('因子スコア計算機のV9') ? 'V9' : null, note: n.hidden ? null : [...n.querySelectorAll('summary, div')].map((e) => e.textContent) };
		});
	};
	const cols = (text) => { const rows = text.split('\n').map((l) => l.split('\t')); return { rows: rows.length, widths: [...new Set(rows.map((r) => r.length))], person: (k) => rows.map((r) => [r[k * 2], r[k * 2 + 1]]) }; };
	const filled = (p) => p.filter((x) => x[0] !== '').map((x) => x.join(':'));
	const blankRest = (p) => p.slice(filled(p).length).every((x) => x[0] === '' && x[1] === '1');

	for (const width of [360, 390, 1280]) {
		await block('T411(1) UmaExam ' + width + 'px: 因子スコア計算機用のコピーは100行・読んだ人の分の2列・字を直す・入れない因子を知らせる', async () => {
			const id = 'T411(1) ' + width + 'px';
			const sp = await open(width, width < 600 ? 844 : 900);
			const { page } = sp;
			assert(await page.evaluate(() => document.getElementById('score-copy-btn').hidden), id + ' 読み取る前はボタンを出さない');
			const INPUT = {
				lines: { 0: [row(0, 2, '日本ダービー'), row(1, 3, '右回り〇'), row(2, 1, '二刀流'), row(3, null, '皐月賞'), row(4, 2, 'ワイルドハント')], 1: [row(0, 1, '奮闘')] },
				green: { 0: { name: 'Gloire à toi!', stars: 3 }, 1: null },
				right: { 0: [{ text: '尻尾上がり', conf: 95, rowKey: 'melop-top:0', stars: 2, starsReliable: true }] }
			};
			const r = await run(page, INPUT);
			const before = await page.evaluate(() => ({ table: document.getElementById('result-tbody').innerHTML, copy: document.getElementById('copy-data').value, melop: buildMelopCopyText(0, melopSheet) }));
			const got = await press(page);
			const c = cols(got.text);
			assert(r.ok && c.rows === 100 && c.widths.join() === '4' && !got.text.endsWith('\n'), id + ' 親A・祖A1: 100行×4列、末尾の改行なし', { rows: c.rows, widths: c.widths });
			assert(filled(c.person(0)).join() === '日本ダービー:2,右回り○:3,尻尾上がり:2,ワイルドハント:2,二刀流:1' && blankRest(c.person(0)), id + ' 緑因子は入れない・固有の右隣・読んだ順。字を直し、2つともオンでレース因子・その他因子が入る', filled(c.person(0)));
			assert(filled(c.person(1)).join() === '奮闘:1' && blankRest(c.person(1)), id + ' 読んでいない祖A2の列は出さない', filled(c.person(1)));
			assert(got.toast === 'P9' && got.note && got.note[0] === '入れなかった因子：1件' && got.note.includes('親A：皐月賞（★が読めない）') && !got.note.some((x) => x.includes('緑因子')), id + ' 貼る所と、入れなかった因子を知らせる', got);
			const after = await page.evaluate(() => ({ table: document.getElementById('result-tbody').innerHTML, copy: document.getElementById('copy-data').value, melop: buildMelopCopyText(0, melopSheet) }));
			assert(JSON.stringify(before) === JSON.stringify(after), id + ' 表・★の数のコピー・めろっぷ用の値は変わらない');
			const box = await page.evaluate(() => { document.querySelector('#score-copy-note details').open = true; const b = document.getElementById('score-copy-btn').getBoundingClientRect(); return { in: b.left >= 0 && b.right <= innerWidth, side: document.documentElement.scrollWidth > document.documentElement.clientWidth }; });
			assert(box.in && !box.side, id + ' ボタンが画面の中にあり、ページは横に動かない', box);
			// チェックの4通り（コピーは押した時点のチェックで決まる）
			for (const [races, others, names, off] of [
				[true, false, '日本ダービー,右回り○,ワイルドハント', 'その他因子'],
				[false, true, '右回り○,二刀流,ワイルドハント', 'レース因子'],
				[false, false, '右回り○,ワイルドハント', 'レース因子・その他因子']
			]) {
				await page.evaluate(({ races, others }) => { setRaceFactorsOn(races); setOtherFactorsOn(others); }, { races, others });
				const g = await press(page);
				const list = filled(cols(g.text).person(0)).map((x) => x.split(':')[0]).filter((n) => n !== '尻尾上がり');
				assert(list.join() === names && g.note && g.note[0] === off + 'は入っていません（①のチェックがオフ）', id + ' レース' + (races ? 'オン' : 'オフ') + '・その他' + (others ? 'オン' : 'オフ') + ': チェックしている種類だけ入り、外した種類を知らせる', { list, note: g.note });
			}
			// 親A・親B
			await run(page, { lines: { 0: [row(0, 2, '日本ダービー')], 3: [row(0, 3, '有馬記念')], 5: [row(0, 1, '策略家')] }, green: {} });
			const both = await press(page);
			const d = cols(both.text);
			assert(d.rows === 100 && d.widths.join() === '12' && both.toast === 'P9' && filled(d.person(0)).join() === '日本ダービー:2' && filled(d.person(3)).join() === '有馬記念:3' && filled(d.person(5)).join() === '策略家:1', id + ' 親A・親B: 100行×12列', { widths: d.widths, a: filled(d.person(0)), b: filled(d.person(3)), b2: filled(d.person(5)) });
			// 人数ごとの列の数。あいだの読んでいない人の列は空けたまま（貼る位置をずらさない）
			for (const [people, columns] of [[[0], 1], [[0, 1], 2], [[0, 2], 3], [[0, 1, 2], 3], [[0, 3], 4], [[0, 1, 2, 3, 4, 5], 6]]) {
				await run(page, { lines: Object.fromEntries(people.map((p) => [p, [row(0, 2, '日本ダービー')]])) });
				const c2 = cols((await press(page)).text);
				const has = Array.from({ length: columns }, (_, k) => filled(c2.person(k)).length > 0);
				assert(c2.rows === 100 && c2.widths.join() === String(columns * 2) && has.every((x, k) => x === people.includes(k)), id + ' 読んだ人 ' + people.join() + ': ' + columns + '人分の列', { widths: c2.widths, has });
			}
			// 親Bだけ
			await run(page, { lines: { 3: [row(0, 3, '有馬記念')] } });
			const onlyB = await press(page);
			assert(cols(onlyB.text).widths.join() === '2' && onlyB.toast === 'V9' && filled(cols(onlyB.text).person(0)).join() === '有馬記念:3', id + ' 親Bだけ: 2列で V9 を知らせる', onlyB.toast);
			assert(sp.errors.filter((m) => !/Failed to load resource|net::/.test(m)).length === 0, id + ' エラー0', sp.errors);
			await sp.ctx.close();
		});
	}

	for (const width of [320, 390, 1280]) {
		await block('T411(3) UmaExam ' + width + 'px: 因子スコア計算機用拡張モードは、めろっぷのモードと択一・2つの因子にチェックを入れる・ボタンはモードの間だけ', async () => {
			const id = 'T411(3) ' + width + 'px';
			const sp = await open(width, width < 600 ? 844 : 900);
			const { page } = sp;
			const read = () => page.evaluate(() => {
				const v = (x) => document.getElementById(x).checked;
				const note = document.getElementById('result-stale-note');
				return { mode: [v('opt-melop'), v('opt-score')].join(), factors: [v('race-factors-all'), v('other-factors-all')].join(),
					stored: [localStorage.getItem('uma-exam-melop-mode'), localStorage.getItem('uma-exam-score-mode')].join(),
					btn: !document.getElementById('score-copy-btn').hidden, melopBtn: !document.getElementById('melop-copy-btn-A').hidden,
					stale: !note.hidden && note.textContent.includes('①のスキルを変えました'), side: document.documentElement.scrollWidth > document.documentElement.clientWidth };
			});
			const reload = async () => {
				await page.reload({ waitUntil: 'load' });
				await page.waitForFunction(() => typeof processImages === 'function' && skillList.length > 0);
				await waitNoticeSettled(page);
				if (await page.evaluate(() => uiNoticeOpen)) await page.keyboard.press('Escape');
			};
			const click = async (x) => { await page.evaluate(() => selectStepTab(2)); await page.click('label:has(#' + x + ')'); };
			const first = await read();
			assert(first.mode === 'false,false' && first.factors === 'false,false' && !first.btn, id + ' 初めは2つともオフで、ボタンは出ない', first);
			await page.evaluate(() => selectStepTab(2));
			for (const x of [null, 'opt-melop', 'opt-score']) {
				if (x) await click(x);
				const look = await page.evaluate(() => ['opt-melop', 'opt-score'].map((i) => { const e = document.getElementById(i), r = e.getBoundingClientRect(); return [r.width, r.height, r.left, e.closest('label').querySelector('span').getBoundingClientRect().left, getComputedStyle(e).accentColor].join(); }));
				assert(look[0] === look[1] && look[0].startsWith('16,16,') && !look[0].endsWith('auto'), id + ' 2つのチェックは、大きさ・左端・色が同じ（' + (x || 'どちらもオフ') + '）', look);
			}
			await page.evaluate(() => { setScoreMode(false); setRaceFactorsOn(false); setOtherFactorsOn(false); });
			await click('opt-score');
			const on = await read();
			assert(on.mode === 'false,true' && on.factors === 'true,true' && on.stored.endsWith(',1') && !on.side, id + ' 付けると、レース因子・その他因子の両方にチェックが入る', on);
			await click('opt-melop');
			const melop = await read();
			assert(melop.mode === 'true,false' && melop.stored === '1,0' && melop.factors === 'true,true', id + ' めろっぷを付けると外れる（因子のチェックは残る）', melop);
			await click('opt-score');
			const back = await read();
			assert(back.mode === 'false,true' && back.stored === '0,1', id + ' 付け直すと、めろっぷが外れる', back);
			await page.evaluate(() => setOtherFactorsOn(false));
			await reload();
			const kept = await read();
			assert(kept.mode === 'false,true' && kept.factors === 'true,false', id + ' 開き直しても、モードと、外した因子はそのまま', kept);
			await click('opt-score');
			const off = await read();
			assert(off.mode === 'false,false' && off.factors === 'true,false', id + ' 両方オフにできる。外しても因子のチェックは残る', off);
			// 読み取ったあとに付ける（因子をまだ読んでいない）
			await page.evaluate(() => { setRaceFactorsOn(false); });
			await run(page, { lines: { 0: [row(0, 2, '日本ダービー'), row(1, 3, '右回り○')] }, races: false, others: false });
			await page.evaluate(() => setScoreMode(false));
			const read0 = await read();
			assert(!read0.btn && !read0.stale, id + ' モードを外している間は、ボタンも知らせも出ない', read0);
			await page.evaluate(() => setScoreMode(true));
			const late = await read();
			assert(late.btn && late.stale && late.factors === 'true,true' && !late.melopBtn && !late.side, id + ' 読み取ったあとに付けると、ボタンと「もう一度OCR」の知らせが出る', late);
			const got = await press(page);
			assert(got.text.includes('日本ダービー\t2') && !(got.note || []).some((x) => x.includes('入っていません')), id + ' 読み直す前でも、コピーにはレース因子が入る', got.note);
			assert(sp.errors.filter((m) => !/Failed to load resource|net::/.test(m)).length === 0, id + ' エラー0', sp.errors);
			await sp.ctx.close();
		});
	}

	await block('T411(2) UmaExam: 収録している名前が、すべて「直して出す」「そのまま出す」「入れない」に分かれる', async () => {
		const sp = await open(1280, 900);
		const names = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/score-calc-names.json'), 'utf8'));
		const r = await sp.page.evaluate(async () => {
			await loadMelopSheet(); await loadGreenNames(); await loadScoreNames();
			const sheetNames = melopSheet.listDict.list;
			return { list: [...new Set([...sheetNames, ...RACE_AND_OTHER_FACTORS, ...greenUniqueNames()])] };
		});
		const missing = new Set(names.missing);
		const out = r.list.filter((n) => !missing.has(n)).map((n) => names.rename[n] || n);
		assert(Object.keys(names.rename).length === 74 && names.missing.length === 39 && names.rows === 100, 'T411(2) 直す名前74・入れない名前39・100行', [Object.keys(names.rename).length, names.missing.length]);
		assert(out.every((n) => !/〇|トリック\(/.test(n)), 'T411(2) 出す名前に、直し残しの丸の字とトリックの半角のかっこが無い', out.filter((n) => /〇|トリック\(/.test(n)));
		await sp.ctx.close();
	});
}
