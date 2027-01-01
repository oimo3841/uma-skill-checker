// UmaStar の新しい画面の「取り込み」の検査（動画・本育成結果・因子選択・ウィンドウからの取り込み）。
// 使い方: node tests/pc/run-pc-import-more.mjs --part=video|real|solo|capture|fit [--shots=出力フォルダ]
//  video … 因子一覧の動画（作り物の画）を読み取り・Deck への登録まで　　real … 同じことを実物の動画で（UMA_PC_VIDEO に、素材フォルダからの道を渡す）
//  solo … 本育成結果・因子選択の画像と動画　　capture … 作り物の映像でのウィンドウからの取り込み（表示・停止・失敗）　　fit … 幅と明暗
// video・real・solo は、今の画面と新しい画面に同じ素材を入れて、できた画像・読み取り・Deck の中身が同じになるかを比べる。test:visual と同じロックを取る。
import { closeNews } from './lib/news.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { assetsRoot } from '../skillset/lib/assets.mjs';
import { SYNTH85 } from '../visual/blocks-100.mjs';
import { FACTOR } from '../visual/blocks-189.mjs';
import { SCENE } from '../visual/blocks-359.mjs';
import { SKILL_SYNTH } from '../visual/blocks-180.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const part = arg('part'), shots = arg('shots');
if (!['video', 'real', 'solo', 'capture', 'fit'].includes(part)) { console.error('--part=video|real|solo|capture|fit を指定してください'); process.exit(3); }
const mp4 = part === 'real' ? path.join(assetsRoot(), process.env.UMA_PC_VIDEO || '-') : '';
if (mp4 && !fs.existsSync(mp4)) { console.error('UMA_PC_VIDEO の動画がありません'); process.exit(3); }
const lock = acquireLock('tests/pc/run-pc-import-more.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 900))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch({ channel: 'chrome' });
const limit = setTimeout(() => { console.log('[NG] 時間の上限（9分）'); lock.release(); process.exit(1); }, 9 * 60 * 1000);

async function open(isNew, { width = 1440, height = 900, dark = false, capture = '' } = {}) {
	const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
	if (isNew) await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	if (capture) await ctx.addInitScript(() => {
		window.__cap = 'ok';
		navigator.mediaDevices.getDisplayMedia = async () => {
			if (window.__cap === 'deny') throw new DOMException('x', 'NotAllowedError');
			const c = Object.assign(document.createElement('canvas'), { width: 800, height: 600 }), x = c.getContext('2d');
			setInterval(() => { x.fillStyle = '#9ab'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#123'; x.fillText(String(Date.now()), 40, 40); }, 100);
			return (window.__stream = c.captureStream(10));
		};
	});
	const page = await ctx.newPage(), errors = [];
	page.setDefaultTimeout(60000);
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => { try { return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden'); } catch (e) { return false; } }, null, { timeout: 60000 });
	await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); });
	if (isNew) await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	if (isNew) await closeNews(page);
	else await page.evaluate(() => selectStepTab(2));
	return { ctx, page, errors, R: (q) => page.locator('#pc-root').locator(q) };
}
const idle = async (p) => { await p.waitForTimeout(500); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy && !videoBusy && !(window.UmaSkillResult && UmaSkillResult.busy()) && !(window.UmaFactorSelectPanel && UmaFactorSelectPanel.busy()), null, { timeout: 420000, polling: 300 }); await p.waitForTimeout(900); };
const hashOf = (p, sel) => p.evaluate(async (sel) => {
	const img = document.querySelector(sel);
	if (!img) return null;
	await img.decode();
	return [img.naturalWidth, img.naturalHeight, Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(img.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join('')];
}, sel);
const snap = (p) => p.evaluate(async () => {
	const png = [];
	for (const i of document.querySelectorAll('#stitch-result-content img')) png.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(i.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join(''));
	return { png: png, copy: document.getElementById('copy-data').value, list: resultSkillList().slice(), read: personResults.map((r) => r && { found: [...r.detectedSkills].sort(), stars: Object.entries(r.skillStars).sort() }), green: personGreen, top: personTop };
});
/* mark は、親ごとに無作為に付く印 */
const parents = (p) => p.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.map((x) => { const y = Object.assign({}, x); ['id', 'date', 'img', 'mark'].forEach((k) => delete y[k]); return y; }); });
const setup = (ids) => {
	const c = UmaSkillDeckCore;
	c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
	deckRosterPanel.ops.setFilter('style', 'senko');
	deckTemplateManager.ops.commitAddPlan('検査', { add: ids });
};
/** 押すとファイルの選択が開く所に、files を入れる */
const choose = async (x, click, files) => { const [ch] = await Promise.all([x.page.waitForEvent('filechooser'), click()]); await ch.setFiles(files); };
const dummy = [{ name: 'a.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') }];
/** 動画の中身を、作り物の画に差し替える（どちらの画面も同じもの） */
const fake = async (p, scripts, make) => { for (const s of scripts) await p.addScriptTag({ content: s }); await p.evaluate((m) => { const src = new Function('return ' + m); window.UmaVideoFrames = Object.assign({}, window.UmaVideoFrames, { openSource: async () => src() }); }, make); };
const shot = async (x, name) => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await x.page.waitForTimeout(400); await x.page.screenshot({ path: path.join(shots, name + '.png') }); };
const press = (x, id) => x.R(`.imp-h [data-imp="${id}"]`).click();
/** 枠と、見えているボタンが画面の中にあり、横にはみ出さず、ボタンどうしが重ならない */
const fit = async (x, tag) => {
	const f = await x.page.evaluate(() => {
		const r = document.getElementById('pc-root').shadowRoot, box = r.querySelector('.imp').getBoundingClientRect(), bad = [];
		const btns = Array.from(r.querySelectorAll('.imp button')).filter((e) => e.getClientRects().length && !e.closest('.imp-col,.imp-t,.imp-side')).map((e) => [e.textContent.trim().slice(0, 14) || e.getAttribute('aria-label'), e.getBoundingClientRect()]);
		btns.forEach(([t, b]) => { if (b.left < box.left - 1 || b.right > box.right + 1 || b.top < box.top - 1 || b.bottom > box.bottom + 1) bad.push(['外', t, Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]); });
		r.querySelectorAll('.imp-h,.imp-f,.imp-side,.set,.so-f,.sh').forEach((e) => { if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1) bad.push(['幅', e.className, e.scrollWidth, e.clientWidth]); });
		if (document.documentElement.scrollWidth > innerWidth) bad.push(['横スクロール']);
		return { bad: bad, n: btns.length };
	});
	check(!f.bad.length && f.n > 4, tag + '：ボタンが全部枠の中にあり、はみ出さない', f);
};
const errs = (x, name) => check(x.errors.length === 0, name + '：エラー0', x.errors);

try {
	if (part === 'video' || part === 'real') {
		const o = await open(false), n = await open(true), both = [o, n];
		if (part === 'video') for (const x of both) await fake(x.page, [SYNTH85, FACTOR], '__fl.src1()');
		const files = part === 'video' ? dummy : mp4;
		const ids = await n.page.evaluate(() => UmaPc.umastar.makeModel(UmaSkillDeckCore).poolIds());
		for (const x of both) await x.page.evaluate(setup, ids.slice(0, 120));
		await n.R('#rail [data-id="video"]').click();
		check(await n.R('.imp').isVisible() && await n.R('.imp [data-video]').count() === 2 && await n.R('.imp-h [data-imp="video"]').getAttribute('aria-pressed') === 'true', '左の列の「動画」で、動画の枠が開き、親セットごとの「動画を選ぶ」が出る');
		await shot(n, 'video-empty');
		await o.page.evaluate(() => setUploadMode('video'));
		await choose(o, () => o.page.click('#personset-A-wrap .video-pick-btn'), files);
		/* 作り物の動画はすぐ終わるので、押せなくなった時をページの中で見張る */
		await n.page.evaluate(() => { const h = document.getElementById('pc-root').shadowRoot.querySelector('.imp-h'); new MutationObserver(() => { const off = (id) => h.querySelector('[data-imp="' + id + '"]').disabled; if (videoBusy && off('result') && off('select') && off('shot')) window.__locked = true; }).observe(h, { subtree: true, childList: true }); });
		await choose(n, () => n.R('.imp [data-video="0"]').click(), files);
		const locked = await n.page.waitForFunction(() => window.__locked === true, null, { timeout: 60000 }).then(() => true, () => false);
		check(locked, '動画の処理中は、種類と入れ方を変えられない');
		await shot(n, 'video-busy');
		await idle(o.page); await idle(n.page);
		const sel = '#personset-A-wrap .video-result img', va = await hashOf(o.page, sel), vb = await hashOf(n.page, sel);
		check(!!va && eq(va, vb), '動画から作った画像が、今の画面と同じ', [va, vb]);
		const cnt = await Promise.all(both.map((x) => x.page.evaluate(() => persons.map((p) => p.files.length))));
		check(cnt[0][0] > 0 && eq(cnt[0], cnt[1]), '動画から各人の枠に入った枚数が同じ', cnt);
		check(await n.page.locator('.video-result img').first().isVisible(), '動画の画像が、枠の中に見える');
		await shot(n, 'video-done');
		await fit(n, '動画の画像ができたあと');
		await o.page.evaluate(() => { processImagesAndStitch(); });
		await n.R('.imp-f [data-run="stitch"]').click();
		await idle(o.page); await idle(n.page);
		const a = await snap(o.page), b = await snap(n.page);
		Object.keys(a).forEach((k) => check(eq(a[k], b[k]) && (k !== 'list' || a.list.length > 5), `動画の読み取り：${k} が今の画面と同じ`, [a[k], b[k]]));
		check(await n.R('.imp-res').isVisible(), '読み取りのあと、照合結果と結合画像が出る');
		await shot(n, 'video-res');
		await fit(n, '動画の結果');
		await n.R('.imp-h [data-imp="in"]').click();
		check(await n.page.locator('.video-result img').first().isVisible(), '「読み取る」に戻すと、動画の画像がまた見える');
		await n.R('.imp-h [data-imp="res"]').click();
		await o.page.evaluate(() => { wakeDeckSend(); sendSetToDeckAlpha(0); });
		await o.page.waitForFunction(() => document.querySelector('.dads-band'));
		await n.R('.imp-deck .u-btn').first().click();
		await n.page.waitForFunction(() => document.querySelector('.dads-band'));
		await n.page.waitForTimeout(800);
		const pa = await parents(o.page), pb = await parents(n.page);
		check(pa.length === 1 && eq(pa, pb), '動画から読んだ親の Deck の中身が、今の画面と同じ', [pa, pb]);
		if (part === 'real') {
			await n.R('.imp-h [data-imp="in"]').click();
			await choose(n, () => n.R('.imp [data-video="1"]').click(), files);
			await n.page.locator('#video-progress [data-video-act="abort"]').click();
			await idle(n.page);
			check(await n.page.evaluate(() => persons.slice(3).every((p) => !p.files.length) && !document.getElementById('video-progress')), '途中で取り消すと、親Bは空のまま');
		}
		await n.page.locator('#pc-switch button').click();
		await n.page.waitForTimeout(700);
		check(await n.page.evaluate(() => !document.querySelector('#pc-root > :not([data-pc-keep])[slot]') && document.querySelector('#personset-A-wrap .video-result img') !== null), '前の画面へ戻すと、動画の画像が元の場所へ戻る');
		errs(o, '今の画面'); errs(n, '新しい画面');
	}

	if (part === 'solo') {
		const o = await open(false), n = await open(true), both = [o, n];
		await n.R('#rail [data-id="still"]').click();
		for (const x of both) await x.page.addScriptTag({ content: SKILL_SYNTH });
		const stills = (await o.page.evaluate(async () => Promise.all((await __skillSynth.make(3, 14)).map((f) => new Promise((r) => { const v = new FileReader(); v.onload = () => r(v.result.split(',')[1]); v.readAsDataURL(f); }))))).map((s, i) => ({ name: 'skill-' + i + '.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }));
		const sr = '#skillres-wrap .sr-result img', fs1 = '#fsel-wrap .fs-box img';
		const same = async (sel, name, not) => { const a = await hashOf(o.page, sel), b = await hashOf(n.page, sel); check(!!a && eq(a, b) && (!not || !eq(a, not)), name + 'が、今の画面と同じ', [a, b]); return a; };
		await press(n, 'result');
		await n.page.waitForTimeout(600);
		await shot(n, 'fin-empty');
		await o.page.evaluate(() => selectPersonSet('skill'));
		await o.page.locator('#skillres-wrap [data-sr-input]').setInputFiles(stills);
		await choose(n, () => n.R('[data-solo="0"]').click(), stills);
		await n.R('.imp-solo .thumbs img').nth(2).waitFor();
		await shot(n, 'fin-picked');
		await fit(n, '本育成結果（画像を入れたあと）');
		await o.page.click('#skillres-wrap [data-sr-act="build"]');
		await n.R('[data-run="solo"]').click();
		await idle(o.page); await idle(n.page);
		const s1 = await same(sr, '本育成結果（画像）の結合画像');
		check(await n.page.locator(sr).isVisible(), '本育成結果の結合画像が、枠の中に見える');
		await shot(n, 'fin-done');
		await fit(n, '本育成結果（できたあと）');
		await o.page.click('#skillres-wrap [data-sr-cols="2"]');
		await n.R('.imp-side section:not([hidden]) button:text-is("2列")').click();
		await idle(o.page); await idle(n.page);
		await same(sr, '本育成結果（2列）', s1);
		await shot(n, 'fin-2col');
		await n.R('[data-solo-clear]').click();
		await o.page.click('#skillres-wrap [data-sr-act="clear"]');
		await n.page.waitForTimeout(700);
		check(await n.page.locator(sr).count() === 0, '本育成結果をクリアできる');

		await o.page.evaluate(() => setUploadMode('video'));
		await press(n, 'video');
		await n.page.waitForTimeout(500);
		await shot(n, 'fin-video-empty');
		for (const x of both) await fake(x.page, [], '__skillSynth.video(30, 21)');
		await choose(o, () => o.page.click('#skillres-wrap [data-sr-act="video"]'), dummy);
		await choose(n, () => n.R('[data-solo-video]').click(), dummy);
		await idle(o.page); await idle(n.page);
		await same(sr, '本育成結果（動画）の画像');
		await shot(n, 'fin-video');
		await fit(n, '本育成結果（動画のあと）');

		for (const x of both) await fake(x.page, [SCENE], '__fsel.source([9, 15, 11], __fsel.planOf([9, 15, 11]))');
		await o.page.evaluate(() => selectPersonSet('fsel'));
		await press(n, 'select');
		await n.page.waitForTimeout(500);
		await shot(n, 'fsel-video-empty');
		await choose(o, () => o.page.click('#fsel-wrap [data-fs-act="video"]'), dummy);
		await choose(n, () => n.R('[data-solo-video]').click(), dummy);
		await idle(o.page); await idle(n.page);
		const f1 = await same(fs1, '因子選択（動画）の画像');
		await shot(n, 'fsel-video');
		await fit(n, '因子選択（動画のあと）');
		await o.page.click('#fsel-wrap [data-fs-col="0"]');
		await n.R('.imp-side section:not([hidden]) button:text-is("選ぶ")').click();
		await n.R('.imp-side .fcols button').first().click();
		await o.page.waitForTimeout(1500); await n.page.waitForTimeout(1500);
		await same(fs1, '因子選択（列を外したあと）', f1);
		await shot(n, 'fsel-cols');
		await fit(n, '因子選択（列を選ぶ）');
		await o.page.click('#fsel-wrap [data-fs-act="clear"]');
		await n.R('[data-solo-clear]').click();
		await n.page.waitForTimeout(500);
		await o.page.evaluate(() => setUploadMode('shot'));
		await press(n, 'shot');
		await n.page.waitForTimeout(500);
		await shot(n, 'fsel-empty');
		const frames = (await o.page.evaluate(async () => {
			const out = [];
			for (let op = 0; op < 3; op++) {
				const src = __fsel.source([9, 15, 11], [{ op, from: 0, to: 0, dur: 1 }]), cv = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
				await src.drawAt(0.5, cv.getContext('2d'), cv.width, cv.height);
				out.push(cv.toDataURL('image/png').split(',')[1]);
			}
			return out;
		})).map((s, i) => ({ name: 'fsel-' + i + '.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }));
		await o.page.locator('#fsel-wrap [data-fs-images]').setInputFiles(frames);
		await choose(n, () => n.R('[data-solo="0"]').click(), frames);
		await n.page.waitForTimeout(2500);
		await idle(o.page); await idle(n.page);
		await same(fs1, '因子選択（画像）の画像');
		await shot(n, 'fsel-done');
		await press(n, 'list');
		await n.page.waitForTimeout(400);
		check(await n.R('.imp-slots .slot').count() === 6 && await n.page.evaluate(() => persons.every((p) => !p.files.length)), '因子一覧へ戻ると、親の枠が空のまま出る');
		await press(n, 'select');
		await n.page.locator('#pc-switch button').click();
		await n.page.waitForTimeout(700);
		check(await n.page.evaluate(() => ['skillres-wrap', 'fsel-wrap'].every((id) => { const e = document.getElementById(id); return !e.slot && e.parentElement.id !== 'pc-root'; })), '前の画面へ戻すと、借りた欄が元の場所へ戻る');
		errs(o, '今の画面'); errs(n, '新しい画面');
	}

	if (part === 'capture') {
		const n = await open(true, { capture: 'ok' });
		await n.R('#rail [data-id="video"]').click();
		await n.page.evaluate(() => { __cap = 'deny'; });
		await n.R('[data-capture="0"]').click();
		await n.page.waitForTimeout(800);
		check(await n.page.evaluate(() => !videoBusy) && await n.R('[data-capture="0"]').isEnabled(), 'ウィンドウを選ぶのをやめると、元の入口に戻る');
		await n.page.evaluate(() => { __cap = 'ok'; });
		await n.R('[data-capture="0"]').click();
		await n.page.waitForTimeout(3000);
		await shot(n, 'cap-list');
		const inPanel = await n.page.evaluate(() => { const v = document.querySelector('.cap-box video'), p = document.getElementById('pc-root').shadowRoot.querySelector('.imp').getBoundingClientRect(), r = v && v.getBoundingClientRect(), s = document.getElementById('cap-stop').getBoundingClientRect(); return { ok: !!r && r.width > 100 && r.left >= p.left && r.right <= p.right && r.top >= p.top && r.bottom <= p.bottom && s.bottom <= p.bottom && s.height > 0, r, s, p }; });
		check(inPanel.ok, '因子一覧：映像と「取り込みを止める」が枠の中に見える', inPanel);
		check(await n.R('.imp-h [data-imp="result"]').isDisabled(), '取り込みの途中は、ほかの種類を選べない');
		await n.R('.imp-x').click();
		await n.page.waitForTimeout(400);
		check(await n.page.evaluate(() => !!videoBusy) && (await n.R('#rail [data-id="video"]').innerText()).includes('処理中'), '枠を閉じても取り込みは続き、左の列に「処理中」と出る', await n.R('#rail [data-id="video"]').innerText());
		await n.R('#rail [data-id="video"]').click();
		check(await n.page.locator('.cap-box video').isVisible(), '開き直すと、映像がまた見える');
		await n.page.locator('#cap-stop').click();
		await idle(n.page);
		await shot(n, 'cap-list-fail');
		check(await n.page.locator('#cap-fail').isVisible(), '因子一覧：止めたあと、失敗の知らせと「もう一度」が見える');
		await fit(n, '因子一覧の失敗のあと');
		for (const [k, name] of [['result', '本育成結果'], ['select', '因子選択']]) {
			await press(n, k);
			await n.page.waitForTimeout(400);
			await n.R('[data-solo-capture]').click();
			await n.page.waitForTimeout(3000);
			await shot(n, 'cap-' + k);
			const stop = n.page.locator('[data-pc-lent] .cap-box button').first();
			check(await stop.isVisible() && await n.page.locator('[data-pc-lent] .cap-box video').isVisible(), name + '：映像と「取り込みを止める」が見える');
			await stop.click();
			await idle(n.page);
			await shot(n, 'cap-' + k + '-fail');
			check(await n.page.locator('[data-pc-lent] :is(.cap-fail,.sr-video-error,.fs-error)').first().isVisible(), name + '：止めたあと、失敗の知らせが見える');
			await fit(n, name + 'の失敗のあと');
		}
		/* ゲームの側でウィンドウが閉じたとき */
		await press(n, 'list');
		await n.R('[data-capture="1"]').click();
		await n.page.waitForTimeout(2500);
		await n.page.evaluate(() => { const t = __stream.getVideoTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); });
		await idle(n.page);
		check(await n.page.locator('#personset-B-wrap #cap-fail').isVisible(), '親B：ウィンドウが閉じたときも、止まって知らせが出る');
		errs(n, '新しい画面');
	}

	if (part === 'fit') {
		for (const [w, h, dark] of [[1200, 800, false], [1366, 641, false], [1440, 900, false], [1440, 900, true], [1920, 1080, false], [1200, 800, true], [1920, 1080, true]]) {
			const n = await open(true, { width: w, height: h, dark }), tag = w + 'x' + h + (dark ? '-dark' : '');
			await n.R('#rail [data-id="still"]').click();
			for (const k of ['list', 'result', 'select']) for (const m of ['shot', 'video']) {
				await press(n, k); await press(n, m);
				await n.page.waitForTimeout(400);
				await shot(n, `w-${tag}-${k}-${m}`);
				await fit(n, `${tag} ${k} ${m}`);
				const start = m === 'shot' ? (k === 'list' ? '.imp-f [data-run="stitch"]' : '.imp-solo [data-solo="0"] .add') : k === 'list' ? '.imp [data-video="0"]' : '[data-solo-video]';
				check(await n.R(start).isVisible(), `${tag} ${k} ${m}：開始のボタンが見える`);
				const how = n.R('.imp-how'), pic = n.R(m === 'shot' ? '.imp-l .slot.next .hp svg' : '.imp-how .hp svg');
				const side = n.R('.imp-side'), low = h < 700;   // 低い画面では、右の欄の中だけを送る
				check(await how.isVisible() && (await how.locator('p').count()) > 1 && (low || await side.evaluate((e) => e.scrollHeight <= e.clientHeight)) && await pic.count() === 1 && await pic.isVisible(), `${tag} ${k} ${m}：撮り方と撮る画面の絵が${low ? '見える' : '、送らずに見える'}`);
				const set = await n.page.evaluate(() => {
					const r = document.getElementById('pc-root').shadowRoot, seen = (e) => e.getClientRects().length > 0, side = r.querySelector('.imp-side'), foot = r.querySelector('.imp-f'), box = side.getBoundingClientRect();
					const heads = Array.from(side.querySelectorAll('h3')).filter(seen).map((e) => e.textContent), last = Array.from(side.querySelectorAll('button,input')).filter(seen).pop();
					last.scrollIntoView({ block: 'nearest' });
					const b = last.getBoundingClientRect(), f = foot.getBoundingClientRect();
					const got = { heads: heads, foot: Array.from(foot.querySelectorAll('input,.u-seg')).filter(seen).length, reach: b.bottom <= box.bottom && b.top >= box.top, start: f.bottom <= innerHeight && f.top >= box.bottom };
					side.scrollTop = 0;
					return got;
				});
				check(eq(set, { heads: ['撮り方', '結合画像の設定'], foot: 0, reach: true, start: true }), `${tag} ${k} ${m}：結合画像の設定は撮り方の下にあり、送れば最後まで届き、枠の下は始めるボタンだけ`, set);
			}
			errs(n, tag);
			await n.ctx.close();
		}
	}
} catch (e) {
	check(false, '最後まで動く', e.stack);
	if (shots) for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(shots, 'fail-' + (await p.evaluate(() => (document.getElementById('pc-root') ? 'new' : 'old'))) + '.png') }).catch(() => {});
}
clearTimeout(limit);
await browser.close();
await server.close();
lock.release();
console.log(`${part}: ${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
