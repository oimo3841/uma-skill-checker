// PC版の取り込みの画面の「読み取りの順番待ち」の検査。UmaExam と、同じ部品を使う UmaStar（--tool=star）。使い方: node tests/pc/run-pc-exam-queue.mjs [--tool=star] [--part=still|video|capture] [--shots=出力フォルダ]
//  still … 親Aを読んでいる間に親Bを並べる・やめる・片方だけ失敗・画像結合だけ（実物の画像。読み取りの結果が、今の画面でまとめて読んだものと同じになるかを比べる）
//  video … 因子一覧の動画（作り物の画）の自動の開始・読んでいる間の取り込み・取り直し
//  capture … 作り物の映像でのウィンドウの取り込み。撮っている間は読み取りが止まり、撮り終えると続きを読む
// 画像は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import { closeNews } from './lib/news.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { SYNTH85 } from '../visual/blocks-100.mjs';
import { FACTOR } from '../visual/blocks-189.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const only = arg('part'), shots = arg('shots'), STAR = arg('tool') === 'star';
const DIRS = (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5,2026-09-17_1').split(',').map((d) => 'test-images/' + d);
if (!DIRS.every((d) => fs.existsSync(d))) { console.error('画像が無いので検査できません: ' + DIRS.join('・')); process.exit(3); }
const [A, B] = DIRS.map((d) => fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).sort().map((f) => d + '/' + f));
const lock = acquireLock('tests/pc/run-pc-exam-queue.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 1500))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch({ channel: 'chrome' });

/** 取り込みの画面が出るまで待つ。UmaStar は左の列の「動画」から入る */
async function enter(page) {
	if (STAR) {
		await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
		await closeNews(page);
		await page.locator('#pc-root').locator('#rail [data-id="video"]').click();
	}
	await page.waitForFunction(() => window.UmaReadQueue && window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('.xops .xkind'), null, { timeout: 60000 });
	if (!STAR) await closeNews(page);
}
const plan = (page) => page.evaluate(() => {
	const c = UmaSkillDeckCore;
	c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
	deckRosterPanel.ops.setFilter('style', 'senko');
	deckTemplateManager.ops.commitAddPlan('検査', { add: c.taggedSkillPool().slice(0, 120).map((x) => x.id) });
});
async function open(isNew, capture) {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	if (isNew) await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	if (capture) await ctx.addInitScript(() => {
		navigator.mediaDevices.getDisplayMedia = async () => {
			const c = Object.assign(document.createElement('canvas'), { width: 800, height: 600 }), x = c.getContext('2d');
			setInterval(() => { x.fillStyle = '#9ab'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#123'; x.fillText(String(performance.now()), 40, 40); }, 33);
			return (window.__stream = c.captureStream(30));
		};
	});
	const page = await ctx.newPage(), errors = [];
	page.setDefaultTimeout(120000);
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text() + (/Failed to load/.test(m.text()) ? ' ' + String(m.location().url).slice(0, 120) : '')); });
	await page.goto(server.base + (STAR ? '/special.html' : '/exam.html'), { waitUntil: 'load' });
	await page.waitForFunction((star) => { try { return star ? !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden') : skillList.length > 0; } catch (e) { return false; } }, STAR, { timeout: 60000 });
	if (isNew) {
		await enter(page);
	} else await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); selectStepTab(2); });
	/* UmaStar は、因子周回のスキルを両方の画面で同じにする */
	if (STAR) await plan(page);
	/* 誰を何回読んだか */
	await page.evaluate(() => { window.__read = []; const orig = window.processPersonImages; window.processPersonImages = function (w, files, label) { window.__read.push(label); return orig.apply(this, arguments); }; });
	return { ctx, page, errors, R: (q) => page.locator('#pc-root').locator(q) };
}
const idle = async (p) => { await p.waitForTimeout(500); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy && !videoBusy && !(window.UmaReadQueue && (UmaReadQueue.running() || UmaReadQueue.waiting())), null, { timeout: 180000, polling: 300 }).catch(async (e) => {
	// 終わらないときは、何が残っているかを出す
	const state = await p.evaluate(() => ({ busy: busyBtnId, stitching: stitchInProgress, refresh: stitchRefreshBusy, video: videoBusy, read: window.__read, queue: window.UmaReadQueue && [UmaReadQueue.running(), UmaReadQueue.waiting(), UmaReadQueue.paused()], pool: window.UmaOcrPool && UmaOcrPool.state(), err: document.getElementById('video-error') && document.getElementById('video-error').textContent.trim() }));
	throw new Error('終わらない: ' + JSON.stringify(state).slice(0, 900) + ' / ' + e.message.split('\n')[0]);
}); await p.waitForTimeout(900); };
const snap = (p) => p.evaluate(async () => {
	const png = [];
	for (const i of document.querySelectorAll('#stitch-result-content img')) png.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(i.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join(''));
	return { png: png, copy: document.getElementById('copy-data').value, list: resultSkillList().slice(), read: personResults.map((r) => r && { found: [...r.detectedSkills].sort(), stars: Object.entries(r.skillStars).sort() }), green: personGreen, top: typeof personTop === 'undefined' ? personMelop.map((m) => m && m.top) : personTop };
});
const same = (a, b, name) => Object.keys(a).forEach((k) => check(eq(a[k], b[k]), `${name}：${k} が、今の画面でまとめて読んだものと同じ`, [a[k], b[k]]));
const add = async (x, k, files) => {
	await x.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'q-in'; document.body.appendChild(i); });
	await x.page.setInputFiles('#q-in', files);
	await x.page.evaluate((k) => { const i = document.getElementById('q-in'); addPersonFiles(k, Array.from(i.files)); i.remove(); }, k);
	await x.page.waitForTimeout(300);
};
const choose = async (x, click, files) => { const [ch] = await Promise.all([x.page.waitForEvent('filechooser'), click()]); await ch.setFiles(files); };
const dummy = [{ name: 'a.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') }];
const fake = async (p, make) => { await p.evaluate((m) => { const src = new Function('return ' + m); window.__base = window.__base || window.UmaVideoFrames; window.UmaVideoFrames = Object.assign({}, window.__base, { openSource: async () => src() }); }, make); };
/** 「静止画を選ぶ」を開く（読み終わったあとの「開始する」は、開いているときに出る） */
const back = async (x) => { if ((await x.R('[data-still]').getAttribute('aria-expanded')) !== 'true') await x.R('[data-still]').click(); };
const startOff = async (x) => (await x.R('[data-run="start"]:not([disabled])').count()) === 0;
/** 親Bセットを消す（見ている親を親Bにして、上の帯の「リセット」） */
const dropB = async (x) => { const v = x.R('[data-view="1"]'); if (await v.count()) await v.click(); await x.R('[data-reset]').click(); };
const into = (x, label) => x.R('.xlr .u-seg button:text-is("' + label + '")').click();
const shot = async (x, name) => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await x.page.waitForTimeout(300); await x.page.screenshot({ path: path.join(shots, name + '.png') }); };
const errs = (x, name) => check(x.errors.length === 0, name + '：エラー0', x.errors);
const running = (p) => p.waitForFunction(() => UmaReadQueue.running(), null, { polling: 50 });
const inOcr = (p) => p.waitForFunction(() => window.__read.length > 0 && UmaReadQueue.running(), null, { polling: 20 });
const count = (p) => p.evaluate(() => { const o = {}; window.__read.forEach((l) => { o[l] = (o[l] || 0) + 1; }); return o; });

try {
	if (!only || only === 'still') {
		const o = await open(false), n = await open(true), R = n.R;
		await add(o, 0, A); await add(o, 3, B);
		await o.page.evaluate(() => { processImagesAndStitch(); });
		await idle(o.page);
		const want = await snap(o.page);
		check(want.png.length === 2 && want.list.length > 20, '今の画面でまとめて読める（画が2枚）', [want.png.length, want.list.length]);

		check(await startOff(n), '画像が無いと「開始する」は押せない');
		await back(n);
		await add(n, 0, A);
		await shot(n, 'q-ready');
		await R('[data-run="start"]').click();
		await inOcr(n.page);
		const lockedA = await R('.xcell [data-slot="0"]').isDisabled();
		await into(n, '親Bセット');
		check(lockedA && await R('.xcell [data-slot="0"]').isEnabled(), '親Aを読んでいる間、親Aの枠は変えられず、親Bの枠には足せる', lockedA);
		await add(n, 3, B);
		check(await R('[data-run="start"]').isEnabled(), '読んでいる間に足した親Bは、「開始する」で並べられる');
		await shot(n, 'q-reading');
		await R('[data-run="start"]').click();
		await n.page.waitForFunction(() => window.__read.includes('親B'), null, { polling: 30, timeout: 300000 });
		check(await n.page.evaluate(() => !!personResults[0] && personResults[0].detectedSkills.size > 0), '親Bを読んでいる間も、親Aの結果は残っている');
		await idle(n.page);
		await shot(n, 'q-done');
		same(want, await snap(n.page), '順に読む');
		check(eq(await count(n.page), { 親A: 1, 親B: 1 }), '親Aも親Bも1回ずつ読んだ', await count(n.page));
		check(await n.page.evaluate(() => !busyBtnId && !UmaOcrPool.state().session), '読み終わると、処理中の印が残らない');

		/* もう一度「開始する」を押すと、今の画面と同じく全部読み直す */
		await n.page.evaluate(() => { window.__read = []; });
		await back(n);
		await R('[data-run="start"]').click();
		await idle(n.page);
		check(eq(await count(n.page), { 親A: 1, 親B: 1 }), '読み終わったあとの「開始する」は、全部読み直す', await count(n.page));
		same(want, await snap(n.page), '読み直し');

		/* やめる：読み終わっている結果は残り、エラーにならない */
		await n.page.evaluate(() => { window.__read = []; });
		await back(n);
		await R('[data-run="start"]').click();
		await inOcr(n.page);
		await R('[data-run="stop"]:visible').click();
		await idle(n.page);
		const after = await snap(n.page);
		check(eq(after.read, want.read) && after.copy === want.copy, '読み取りを途中でやめても、前の結果が残る');
		check(await n.page.evaluate(() => !busyBtnId && !stitchInProgress && !UmaOcrPool.state().session && document.getElementById('error-wrap').classList.contains('hidden')), 'やめたあとは、処理中の印もエラーの知らせも出ない');
		check(await R('[data-run="start"]').isEnabled(), 'やめたあと、もう一度始められる');

		/* 片方だけ失敗：親Bを読めない画像に差し替える */
		await dropB(n);
		const tiny = await n.page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }); c.getContext('2d').fillRect(0, 0, 60, 60); return c.toDataURL('image/png').split(',')[1]; });
		await add(n, 3, [{ name: 'tiny.png', mimeType: 'image/png', buffer: Buffer.from(tiny, 'base64') }]);
		await n.page.evaluate(() => { window.__read = []; });
		await R('[data-run="start"]').click();
		await idle(n.page);
		// 読み取りは1枚でもでき、画像結合だけが失敗する。失敗の文は新しい画面の上に出る
		const f = await n.page.evaluate(() => ({ a: !!personResults[0], warn: UmaPc.shell.root.querySelector('.xwarnl').textContent, read: window.__read }));
		check(f.a && f.warn.includes('親B は画像が1枚だけです'), '親Bの読み取りに失敗しても、親Aの結果は残り、失敗の文が出る', f);
		await shot(n, 'q-fail');

		/* 画像結合だけ */
		await back(n);
		await dropB(n);
		await n.page.reload({ waitUntil: 'load' });
		await enter(n.page);
		await n.page.evaluate(() => { window.__read = []; const orig = window.processPersonImages; window.processPersonImages = function (w, files, label) { window.__read.push(label); return orig.apply(this, arguments); }; });
		await add(n, 0, A);
		await R('.xgo label:has-text("OCR処理")').click();
		await R('[data-run="start"]').click();
		await idle(n.page);
		const s = await n.page.evaluate(() => ({ img: document.querySelectorAll('#stitch-result-content img').length, read: window.__read.length, view: !!UmaPc.shell.root.querySelector('.xpic img') }));
		check(s.img === 1 && s.read === 0 && s.view, '「OCR処理」を外すと、OCR をせずに画像結合だけして、画面の中に出る', s);
		await shot(n, 'q-stitch-only');
		await R('.xgo label:has-text("画像結合")').click();
		check(await startOff(n), '両方外すと「開始する」は押せない');
		await R('.xgo label:has-text("OCR処理")').click();
		await R('[data-run="start"]').click();
		await idle(n.page);
		check(await n.page.evaluate(() => !!personResults[0]) && (await count(n.page)).親A === 1, '「画像結合」を外すと、OCR だけする');
		// わざと失敗させた画像結合の記録は数えない
		n.errors.splice(0, n.errors.length, ...n.errors.filter((e) => !e.includes('画像が1枚だけ')));
		errs(o, '今の画面'); errs(n, '新しい画面');
		await o.ctx.close(); await n.ctx.close();
	}

	if (!only || only === 'video') {
		const o = await open(false), n = await open(true), R = n.R;
		for (const x of [o, n]) { await x.page.addScriptTag({ content: SYNTH85 }); await x.page.addScriptTag({ content: FACTOR }); await fake(x.page, '__fl.src1()'); }
		await o.page.evaluate(() => setUploadMode('video'));
		await choose(o, () => o.page.click('#personset-A-wrap .video-pick-btn'), dummy);
		await idle(o.page);
		await o.page.evaluate(() => selectPersonSet(1));
		await choose(o, () => o.page.click('#personset-B-wrap .video-pick-btn'), dummy);
		await idle(o.page);
		await o.page.evaluate(() => { processImagesAndStitch(); });
		await idle(o.page);
		const want = await snap(o.page);
		check(want.png.length === 2 && want.list.length > 5, '今の画面で2本の動画を読める', [want.png.length, want.list.length]);

		await choose(n, () => R('[data-video="list"]').click(), dummy);
		await running(n.page);
		check(true, '動画は、取り込みが終わると自動で読み取りが始まる');
		await n.page.waitForFunction(() => window.__read.length > 0, null, { polling: 20 });
		await into(n, '親Bセット');
		check(await R('[data-video="list"]').isEnabled(), '親Aを読んでいる間に、親Bの動画を選べる');
		await n.page.evaluate(() => { window.__paused = false; setInterval(() => { if (videoBusy && UmaOcrPool.state().log.includes('一時停止')) window.__paused = true; }, 20); });
		await choose(n, () => R('[data-video="list"]').click(), dummy);
		await idle(n.page);
		await shot(n, 'q-video-done');
		same(want, await snap(n.page), '読んでいる間に取り込む');
		const c1 = await count(n.page);
		check(c1.親A === 1 && c1.親B === 1, '親Aと親Bを1回ずつ読んだ', c1);
		check(await n.page.evaluate(() => !busyBtnId && !stitchInProgress && !UmaOcrPool.state().session), '処理中の印が残らない');

		/* 取り直し：読んでいる親Aをもう一度取り込むと、打ち切って新しい画で読み直す */
		await n.page.evaluate(() => { window.__read = []; });
		await back(n);
		await R('[data-run="start"]').click();
		await inOcr(n.page);
		await into(n, '親Aセット');
		await choose(n, () => R('[data-video="list"]').click(), dummy);
		await idle(n.page);
		same(want, await snap(n.page), '読んでいる親を取り直す');
		check(await n.page.evaluate(() => !busyBtnId && !stitchInProgress && !UmaOcrPool.state().session && document.getElementById('error-wrap').classList.contains('hidden')), '取り直しのあと、処理中の印もエラーの知らせも残らない');
		errs(o, '今の画面'); errs(n, '新しい画面');
		await o.ctx.close(); await n.ctx.close();
	}

	if (!only || only === 'capture') {
		const n = await open(true, true), R = n.R;
		const record = async (sec) => {
			await R('[data-capture="list"]').click();
			await n.page.waitForFunction(() => document.getElementById('cap-stop'), null, { polling: 30 });
			await n.page.evaluate(() => { window.__info = null; });
			await n.page.waitForTimeout(sec * 1000);
		};
		await n.page.evaluate(() => { const b = UmaPcCapture.begin; UmaPcCapture.begin = async function (h) { const s = await b.call(this, h); window.__session = s; return s; }; });
		await into(n, '親Bセット');
		/* 読み取りが無いときのコマ落ち */
		await record(6);
		const idleInfo = await n.page.evaluate(() => __session.info().frames);
		await R('[data-video-act="abort"]').count();
		await n.page.click('#cap-stop', { force: true }).catch(async () => { await n.page.evaluate(() => __session.stop('stop')); });
		await idle(n.page);
		/* 親Aを読んでいる途中で、親Bを撮る */
		await back(n);
		await add(n, 0, A);
		await R('[data-run="start"]').click();
		await inOcr(n.page);
		await into(n, '親Bセット');
		await record(6);
		const during = await n.page.evaluate(() => ({ frames: __session.info().frames, log: UmaOcrPool.state().log, running: UmaReadQueue.running(), paused: UmaReadQueue.paused(), res: !!personResults[0] }));
		await shot(n, 'q-capture-paused');
		check(during.running && during.paused && during.log.includes('一時停止') && !during.res, '撮っている間は、読み取りが止まる', during);
		await n.page.evaluate(() => __session.stop('stop'));
		await idle(n.page);
		check(await n.page.evaluate(() => !!personResults[0] && personResults[0].detectedSkills.size > 0), '撮り終えると、親Aの続きを読み終える');
		console.log('コマ（読み取りなし）: ' + JSON.stringify(idleInfo));
		console.log('コマ（親Aの読み取り中）: ' + JSON.stringify(during.frames));
		check(during.frames.dropped <= idleInfo.dropped + 1 && during.frames.received >= idleInfo.received * 0.9, '撮っている間のコマ落ちが増えない', [idleInfo, during.frames]);
		n.errors = n.errors.filter((e) => !/取り込み|capture/i.test(e));
		errs(n, '新しい画面');
		await n.ctx.close();
	}
} catch (e) {
	check(false, '最後まで動く', e.stack);
	if (shots) for (const c of browser.contexts()) for (const [i, p] of c.pages().entries()) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, 'fail-' + i + '.png') }).catch(() => {}); }
}
await browser.close(); server.close && await server.close(); lock.release();
console.log(`OK ${ok} / NG ${ng}`);
process.exit(ng ? 1 : 0);
