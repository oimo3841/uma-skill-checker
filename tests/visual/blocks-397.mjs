// T397（2026-12-29）の検査。結合画像の共有コード（UmaStar・UmaExam の［共有コード］と帯、Deck の「コードで追加」）。
//  ・場所（js/share-config.js）が空の今の公開版では、ボタンも入口も出ず、/api へ何も送らない。
//  ・場所があるとき: 作る→保存する画像に帯が入る→その画像を Deck で選んで取り込む→中身が一致→消すと開けなくなる。
// サーバーと読み取りは作り物（本物のサーバーの検査は share-server/test.mjs）。run-smoke.mjs の末尾から register397() で呼ばれる（--only=T397）。
// 環境変数 T397_SHOTS にフォルダを入れると、画面を撮る。
import { reloadReady } from './lib/page-ready.mjs';
import { USER_DATA } from './lib/fixtures.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const DIR = '2026-09-15_3';
const TESS_STUB = `window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {},
	recognize: async () => ({ data: { text: '', lines: [] } }) }) };`;
const CODE = 'ABCD2345';

/** 読み取りを作り物にする。3人は別々の中身（衣装は固有の名前 solo から決まる） */
function STUB_READ(solo) {
	if (typeof needsSkillsFirst === 'function') needsSkillsFirst = () => false;
	const names = typeof EXAM_SKILL_NAMES !== 'undefined' ? EXAM_SKILL_NAMES : skillList.slice();
	let p = 0, g = 0, t = 0;
	processPersonImages = async () => { const k = p++ % 3; return { lines: names.slice(k * 2, k * 2 + 4).map((n, i) => ({ text: n, stars: 1 + (i + k) % 3, starsReliable: true, rowKey: '0:' + i })), skipped: [], warned: [], geometry: [null] }; };
	readGreenFactor = async () => { const k = g++ % 3; return { name: solo[k], stars: 3 - k, cands: null }; };
	const top = () => { const k = t++ % 3; return { found: true, blue: { name: ['スピード', 'スタミナ', 'パワー'][k], stars: 3 }, red: { name: ['芝', '中距離', '差し'][k], stars: 2 }, uniqueStars: 3 - k, extraLines: [] }; };
	if (typeof readMelopTopRow === 'function') readMelopTopRow = async () => ({ file: null, ...top() });
	if (typeof readTopBlueRed === 'function') readTopBlueRed = async () => top();
	window.UmaOcrPool = null;
}

export async function register397({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const hasImages = () => fs.existsSync(path.join(REPO_ROOT, 'test-images', DIR, DIR + '_01.png'));
	const shots = process.env.T397_SHOTS;
	const umas = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/training-umamusume.json'), 'utf8')).entries;
	const uniqOf = (u) => [...new Set((u.initialSkills || []).flatMap((r) => (r.skills || []).map((s) => s.name)).filter(Boolean))];
	const owners = new Map();
	umas.forEach((u) => uniqOf(u).forEach((n) => owners.set(n, (owners.get(n) || []).concat(u.id))));
	const SOLO = umas.map((u) => uniqOf(u).find((n) => owners.get(n).length === 1)).filter(Boolean).slice(0, 3);

	/** 共有コードの場所がある状態と、作り物のサーバー */
	const serveShare = async (context, store, log) => {
		await context.route('**/js/share-config.js*', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: "window.UMA_SHARE_API = '/api/p';" }));
		await context.route('**/api/p**', (r) => {
			const req = r.request(), code = new URL(req.url()).pathname.split('/')[3];
			log.push(req.method());
			const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
			if (req.method() === 'POST') { const b = req.postDataJSON(); store.set(CODE, b); return json(200, { code: CODE }); }
			if (req.method() === 'DELETE') { store.delete(code); return json(200, { deleted: true }); }
			return store.has(code) ? json(200, { v: 1, d: store.get(code).d }) : json(404, { error: 'notfound' });
		});
	};

	const run = async (file, width, share) => {
		const store = new Map(), log = [];
		const sp = await openPage(browser, base, file, { width, height: width < 600 ? 844 : 900 }, file === 'special.html' ? USER_DATA : EMPTY);
		const { page } = sp;
		const requests = [];
		page.context().on('request', (q) => { if (new URL(q.url()).pathname.startsWith('/api/')) requests.push(q.url()); });
		if (share) await serveShare(page.context(), store, log);
		await page.evaluate((file) => {
			localStorage.setItem(file === 'special.html' ? 'uma-special-upload-mode' : 'uma-exam-upload-mode', 'image');
			if (file === 'exam.html') localStorage.setItem('uma-exam-last-step', '2');
		}, file);
		await page.route('**/tesseract.js/4.0.2/tesseract.min.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: TESS_STUB }));
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		await page.evaluate(() => selectStepTab(2));
		if (file === 'special.html') await page.evaluate((id) => deckTemplateManager.setSelectedId(id), USER_DATA.templates[0].templateId);
		await page.waitForFunction(() => typeof skillList !== 'undefined' && skillList.length > 0);
		await page.evaluate(STUB_READ, SOLO);
		if (file === 'special.html') await page.evaluate(() => setStitchPart('table', true));
		await page.evaluate(async (dir) => {
			for (let person = 0; person < 3; person++) {
				const files = [];
				for (let n = 1; n <= 2; n++) files.push(new File([await (await fetch('/test-images/' + dir + '/' + dir + '_0' + (person * 2 + n) + '.png')).blob()], person + '-' + n + '.png', { type: 'image/png' }));
				addPersonFiles(person, files);
			}
		}, DIR);
		await page.evaluate(() => processImagesAndStitch());
		await page.waitForFunction(() => !stitchInProgress, null, { timeout: 120000 });
		await page.waitForSelector('#stitch-result-content [data-stitch-block] img', { state: 'attached' });
		await page.waitForTimeout(500);
		sp.jsErrors = () => sp.errors.filter((m) => !/Failed to load resource|net::/.test(m));
		return { sp, page, store, log, requests };
	};
	const size = (page) => page.evaluate(() => { const i = document.querySelector('#stitch-result-content [data-stitch-block] img'); return [i.naturalWidth, i.naturalHeight]; });

	await block('T397(1) 場所が空の今の版: UmaStar・UmaExam・Deck に共有コードのボタンと入口が出ず、/api へ送らない', async () => {
		if (!hasImages()) { assert(false, 'T397: 検証画像が無い', DIR); return; }
		for (const file of ['special.html', 'exam.html']) {
			const { sp, page, requests } = await run(file, 390, false);
			assert((await page.locator('.share-code-btn, .share-code-note').count()) === 0, 'T397(1) ' + file + ': ボタンも帯の知らせも無い');
			await page.goto(base + '/deck-alpha.html');
			await page.waitForFunction(() => window.__deckAlphaUI && window.__deckAlphaUI.state.doc && window.UmaDeckSend);
			await page.waitForTimeout(500);
			assert((await page.locator('#shareAddBtn, #shareFile, .share-add, .share-add-empty').count()) === 0, 'T397(1) deck-alpha.html: 「親を追加」が無い');
			assert(requests.length === 0, 'T397(1) ' + file + ': /api へ何も送らない', requests);
			assert(sp.jsErrors().length === 0, 'T397(1) ' + file + ': コンソールのエラー0', sp.jsErrors());
			await page.context().close();
		}
	});

	await block('T397(2) 場所があるとき: 作る→保存する画像に帯→画像を選んで Deck に取り込む→中身が一致→消すと開けない（UmaStar 390・UmaExam 1280）', async () => {
		if (!hasImages()) { assert(false, 'T397: 検証画像が無い', DIR); return; }
		for (const [file, width] of [['special.html', 390], ['exam.html', 1280]]) {
			const tag = 'T397(2) ' + file + ': ';
			const { sp, page, store, log } = await run(file, width, true);
			const btn = '#stitch-result-content .share-code-btn';
			await page.waitForSelector(btn);
			assert((await page.getAttribute(btn, 'aria-disabled')) === 'false', tag + '3人を読み取った画像ではボタンを押せる');
			const before = await size(page);
			// T459: 帯を付けられなかったときは、文は出て、保存できるのは今までと同じ画像
			const plain = await page.evaluate(() => { window.__mark = window.UmaShareMark; window.UmaShareMark = Object.assign({}, window.__mark, { draw: () => { throw new Error('T459: 作り物の失敗'); } });
				return document.querySelector('#stitch-result-content .stitch-set-head a[download]').href; });
			// 文が出た瞬間の、保存のリンクの状態を控える
			await page.evaluate(() => { const note = document.querySelector('#stitch-result-content .share-code-note'); window.__seen = [];
				new MutationObserver(() => { if (!note.hidden && note.textContent) window.__seen.push(!!document.querySelector('#stitch-result-content .stitch-set-head a[download]')._shareShown); }).observe(note, { childList: true, attributes: true }); });
			await page.click(btn);
			await page.waitForFunction((c) => document.querySelector('#stitch-result-content .share-code-note').textContent.includes(c), CODE);
			assert((await page.getAttribute('#stitch-result-content .stitch-set-head a[download]', 'href')) === plain && (await size(page))[1] === before[1], tag + '帯の差し替えに失敗しても、今までの画像を保存できる');
			await page.evaluate(() => { window.UmaShareMark = window.__mark; const n = document.querySelector('#stitch-result-content .share-code-note'); n.hidden = true; n.textContent = ''; window.__seen = []; UmaShareCode.update(); });
			await page.waitForFunction((c) => document.querySelector('#stitch-result-content .share-code-note').textContent.includes(c), CODE);
			const seen = await page.evaluate(() => window.__seen);
			assert(seen.length > 0 && seen.every(Boolean), tag + '文が出た時には、保存する画像に帯が付いている', seen);
			await page.waitForTimeout(400);
			const after = await size(page);
			assert(after[0] === before[0] && after[1] > before[1], tag + '画像の下に帯が足される', { before, after });
			if (shots) await page.screenshot({ path: path.join(shots, file + '-after.png') });
			const saved = await page.evaluate(async () => {
				const a = document.querySelector('#stitch-result-content .stitch-set-head a[download]');
				const blob = await (await fetch(a.href)).blob();
				const code = await UmaShareMark.readFile(blob);
				const bytes = new Uint8Array(await blob.arrayBuffer());
				let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
				return { code, b64: btoa(s), shared: a._png && a._png.blob.size === blob.size };
			});
			assert(saved.code === CODE, tag + '保存する画像の印からコードが読める', saved.code);
			assert(saved.shared, tag + '共有のシートに渡す画も帯つき');
			// 同じ中身で作り直すと同じ帯、中身が違えば帯は入らない
			await page.evaluate(() => { document.querySelector('.share-code-note'); return UmaShareCode.update(); });
			assert((await size(page))[1] === after[1], tag + '作り直しの呼び出しで帯が二重にならない');
			const sent = store.get(CODE).d;
			// T429: 「QRコード」のチェック（最初はオフ・付けると帯の右に入る・次も覚える）
			const box = '#stitch-result-content .share-code-note input[type="checkbox"]';
			assert(!(await page.isChecked(box)), tag + 'QRコードのチェックは最初はオフ');
			await page.check(box);
			await page.waitForFunction(() => { const i = document.querySelector('#stitch-result-content [data-stitch-block] img'); const a = document.querySelector('#stitch-result-content .stitch-set-head a[download]'); return i.complete && a._shareShown && a._shareShown.qr; });
			await page.waitForTimeout(400);
			const qr = await page.evaluate(async (code) => {
				const a = document.querySelector('#stitch-result-content .stitch-set-head a[download]');
				const img = new Image(); img.src = a.href; await img.decode();
				const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
				const x = c.getContext('2d'); x.drawImage(img, 0, 0);
				const Q = UmaShareQr, W = c.width, cell = Math.max(3, Math.round(W * 0.1 / Q.SIDE)), side = Q.SIDE * cell;
				const bandH = c.height - a._canvas.height, y0 = a._canvas.height + Math.round((bandH - side) / 2);
				const m = Q.make((location.origin + '/C/' + code).toUpperCase());
				let bad = 0;
				m.forEach((row, j) => row.forEach((v, i) => { const d = x.getImageData(W - side + (i + 4) * cell + (cell >> 1), y0 + (j + 4) * cell + (cell >> 1), 1, 1).data; if ((d[0] < 128 ? 1 : 0) !== v) bad++; }));
				return { bad, side, bandH, W, h: c.height, mark: await UmaShareMark.readFile(await (await fetch(a.href)).blob()), saved: localStorage.getItem('umaShare:qr') };
			}, CODE);
			assert(qr.bad === 0, tag + '帯の右の QRコードの中身が「このサイトの /C/コード」', qr);
			assert(qr.mark === CODE, tag + 'QRコードがあっても白黒の印は読める', qr.mark);
			assert(qr.saved === '1', tag + '選び方をこの端末に覚える', qr.saved);
			assert(qr.h - after[1] < after[0] * 0.05, tag + 'QRコードで増える高さは画像の幅の5%未満', { qr, after });
			if (shots) await page.screenshot({ path: path.join(shots, file + '-qr.png') });
			await page.uncheck(box);
			await page.waitForFunction(() => !document.querySelector('#stitch-result-content .stitch-set-head a[download]')._shareShown.qr);
			await page.waitForTimeout(400);
			assert((await size(page))[1] === after[1], tag + 'チェックを外すと元の帯に戻る');

			await page.goto(base + '/deck-alpha.html');
			await page.waitForFunction(() => window.UmaDeckShare && window.__deckAlphaUI && window.__deckAlphaUI.state.doc);
			for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
			if (width < 640) await page.click('[data-tab="parent"]');
			await page.waitForSelector('#stage .empty .share-add-empty');
			assert((await page.textContent('#stage .empty .share-add-empty')) === '親を追加', tag + '親が0人の画面に「親を追加」');
			await page.click('#shareAddBtn');
			assert((await page.textContent('#sheetTitle')) === '親を追加' && (await page.locator('#sheetIn [data-go]').count()) === 2, tag + '小窓は「親を追加」で、UmaStar・UmaExam で登録の2つ');
			await page.setInputFiles('#shareFile', { name: 'saved.png', mimeType: 'image/png', buffer: Buffer.from(saved.b64, 'base64') });
			await page.waitForSelector('#sheetIn [data-put]');
			if (shots) await page.screenshot({ path: path.join(shots, file + '-preview.png') });
			await page.click('#sheetIn [data-put]');
			await page.waitForFunction(() => /追加しました/.test(document.body.textContent));
			const parents = await page.evaluate(async () => (await DeckAlpha.store.load()).parents);
			const shape = (o) => JSON.stringify([o.uma, o.blue, o.red, o.green, Object.entries(o.skills || {}).sort(), Object.entries(o.genes || {}).sort()]);
			const got = parents.length === 1 ? [parents[0]].concat(parents[0].gp || []) : [];
			const want = [sent.p].concat(sent.gp);
			assert(got.length === 3 && got.every((m, i) => shape(m) === shape(want[i])), tag + '取り込んだ親と祖の中身が、出した中身と一致', { got: got.map(shape), want: want.map(shape) });
			assert(parents[0] && parents[0].owner === 'friend', tag + '持ち主はフレンド');
			assert(want.every((m) => m.uma && Object.keys(m.skills).length > 0), tag + '中身は空でない（衣装とスキルがある）', want.map(shape));
			// T429: 表の左上の角の「＋親」（人数の字が欠けない）と、QRコードの住所から来たとき
			await page.waitForSelector('#vc .share-add');
			const corner = await page.evaluate(() => { const c = document.querySelector('#vc').getBoundingClientRect(), n = document.querySelector('#vc .cnt span').getBoundingClientRect(), b = document.querySelector('#vc .share-add').getBoundingClientRect(); return { c: [c.top, c.right, c.bottom], n: [n.top, n.right], b: [b.top, b.right, b.bottom, b.left] }; });
			assert(corner.n[0] >= corner.c[0] && corner.b[0] >= corner.c[0] && corner.b[1] <= corner.c[1] && corner.b[2] <= corner.c[2] && corner.b[3] >= corner.n[1], tag + '「＋親」と人数が角の中に収まって重ならない', corner);
			if (shots) await page.screenshot({ path: path.join(shots, file + '-corner.png') });
			// スマホで引き出しが開いている間の1回目のタップは、閉じるだけ（今の Deck の決まり）。閉じてから押す
			if (width < 640 && (await page.isVisible('#shareAddBtn'))) await page.click('[data-tab="parent"]');
			await page.click('#vc .share-add');
			const opened = await page.evaluate(() => ({ t: (document.querySelector('#sheetTitle') || {}).textContent, hidden: document.querySelector('#sheet').hidden, html: document.querySelector('#sheetIn').innerHTML.slice(0, 200) }));
			assert(opened.t === '親を追加' && !opened.hidden, tag + '「＋親」で小窓が開く', opened);
			await page.click('#sheetIn [data-close]');
			await page.evaluate((c) => sessionStorage.setItem('umaShare:open', c), CODE);
			await page.reload();
			await page.waitForSelector('#sheetIn [data-put]');
			assert((await page.textContent('#sheetTitle')).includes(CODE) && (await page.evaluate(() => sessionStorage.getItem('umaShare:open'))) === null, tag + 'QRコードから来ると、そのコードの中身が開く');
			await page.click('#sheetIn [data-close]');
			if (width < 640 && !(await page.isVisible('#shareAddBtn'))) await page.click('[data-tab="parent"]');
			await page.click('#shareAddBtn');
			await page.click('#sheetIn [data-remove="' + CODE + '"]');
			await page.waitForFunction(() => true);
			assert(!log.includes('DELETE'), tag + '「元に戻す」が出ている間は消しに行かない');
			await page.waitForTimeout(9000);
			assert(log.includes('DELETE') && !store.has(CODE), tag + 'そのあとで消す', log);
			await page.fill('#shareCode', CODE.toLowerCase());
			await page.click('#sheetIn [data-open-code]');
			await page.waitForFunction(() => document.querySelector('#shareErr') && document.querySelector('#shareErr').textContent);
			assert((await page.textContent('#shareErr')) === 'このコードは開けません。', tag + '消したコードは開けない');
			assert(sp.jsErrors().filter((e) => !String(e.message || e).includes('T459: 作り物の失敗')).length === 0, tag + 'コンソールのエラー0', sp.jsErrors());
			await page.context().close();
		}
	});
}
