// スマホ版の UmaStar の③の検査（続き）。使い方: node tests/sp/run-sp-import-more.mjs --part=video|solo|empty [--shots=出力フォルダ]
//  video … 因子一覧の動画の取り込み　solo … 本育成結果・因子選択（画像と動画）　empty … ②が空のときの読み取りと登録・開き直し
// 今の画面と新しい画面に同じ素材を入れて、できた画像・読み取り・Deck の中身が同じになるかを比べる。動画と本育成結果・因子選択は作り物の画。
// empty は test-images/ の実物を使う。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { SYNTH85 } from '../visual/blocks-100.mjs';
import { FACTOR } from '../visual/blocks-189.mjs';
import { SCENE } from '../visual/blocks-359.mjs';
import { SKILL_SYNTH } from '../visual/blocks-180.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const part = arg('part'), shots = arg('shots');
if (!['video', 'solo', 'empty'].includes(part)) { console.error('--part=video|solo|empty を指定してください'); process.exit(3); }
const lock = acquireLock('tests/sp/run-sp-import-more.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 600))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);

async function open(isNew) {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });
	await ctx.addInitScript((n) => { if (sessionStorage.getItem('t')) return; sessionStorage.setItem('t', '1'); localStorage.setItem('umaSkillDeck:stepTab', '2'); if (n) { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); } }, isNew);
	const page = await ctx.newPage(), errors = [];
	page.setDefaultTimeout(90000);
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await ready(page, isNew);
	return { page, errors, isNew, R: (q) => page.locator('#sp-root').locator(q) };
}
async function ready(page, isNew) {
	await page.waitForFunction(() => { try { return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden'); } catch (e) { return false; } }, null, { timeout: 60000 });
	if (isNew) await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	if (isNew) await closeNews(page);
	else await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); selectStepTab(2); });
}
const idle = async (p) => { await p.waitForTimeout(500); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy && !videoBusy && !(window.UmaSkillResult && UmaSkillResult.busy()) && !(window.UmaFactorSelectPanel && UmaFactorSelectPanel.busy()), null, { timeout: 200000, polling: 300 }); await p.waitForTimeout(800); };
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
const parents = (p) => p.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.map((x) => { const y = Object.assign({}, x); delete y.id; delete y.date; delete y.img; delete y.edited; delete y.mark; return y; }); });
const register = async (o, n) => {
	await o.page.evaluate(() => { wakeDeckSend(); sendSetToDeckAlpha(0); });
	await o.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await n.R('.spi-act [data-deck="0"]').click();
	await n.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await n.page.waitForTimeout(800);
};
const setup = (ids) => {
	UmaSkillDeckCore.outside.setRace(UmaSkillDeckCore.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
	deckRosterPanel.ops.setFilter('style', 'senko');
	if (ids) deckTemplateManager.ops.commitAddPlan('検査', { add: ids });
};
/** 押すとファイルの選択が開く所に、files を入れる */
const choose = async (x, click, files) => { const [ch] = await Promise.all([x.page.waitForEvent('filechooser'), click()]); await ch.setFiles(files); };
const dummy = [{ name: 'a.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') }];
/** 動画の中身を、作り物の画に差し替える（どちらの画面も同じもの） */
const fake = (p, scripts, make) => (async () => { for (const s of scripts) await p.addScriptTag({ content: s }); await p.evaluate((m) => { const src = new Function('return ' + m); window.UmaVideoFrames = Object.assign({}, window.UmaVideoFrames, { openSource: async () => src() }); }, make); })();

try {
	const o = await open(false), n = await open(true), R = n.R, both = [o, n];
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await n.page.waitForTimeout(400); await n.page.screenshot({ path: path.join(shots, name + '.png') }); } };
	const step3 = async () => { await R('[data-a="step"][data-v="3"]').click(); await R('.spi').first().waitFor(); };
	await step3();

	if (part === 'video') {
		for (const x of both) { await x.page.evaluate(setup, null); await fake(x.page, [SYNTH85, FACTOR], '__fl.src1()'); }
		const ids = await n.page.evaluate(async () => { await UmaPc.need(['js/pc/umastar/model.js']); return UmaPc.umastar.makeModel(UmaSkillDeckCore).poolIds().slice(0, 60); });
		for (const x of both) await x.page.evaluate(setup, ids);
		await R('.spi .u-seg button:text-is("動画")').click();
		await n.page.waitForTimeout(600);
		check(await R('.spi-vids [data-video]').count() === 2 && await R('.spi-video').isVisible() !== null, '「動画」で、親Aセット・親Bセットの「動画を選ぶ」が出る');
		await shot('390-video-empty');
		await o.page.evaluate(() => setUploadMode('video'));
		await choose(o, () => o.page.click('#personset-A-wrap .video-pick-btn'), dummy);
		await choose(n, () => R('.spi-vids [data-video="0"]').click(), dummy);
		await n.page.waitForTimeout(700);
		await shot('390-video-busy');
		await idle(o.page); await idle(n.page);
		const sel = '#personset-A-wrap .video-result img';
		const [va, vb] = [await hashOf(o.page, sel), await hashOf(n.page, sel)];
		check(!!va && eq(va, vb), '動画から作った画像が、今の画面と同じ', [va, vb]);
		const files = await Promise.all(both.map((x) => x.page.evaluate(() => persons.map((p) => p.files.length))));
		check(files[0][0] > 0 && eq(files[0], files[1]), '動画から各人の枠に入った枚数が同じ', files);
		await n.page.waitForTimeout(800);
		check(await R('.spi-res').isVisible() && await R('.spi-vres').count() === 1 && await R('.video-result img').isVisible(), '取り込みが終わると小窓が開き、動画の結合画像が見える');
		const tools = await n.page.evaluate(() => { const w = document.querySelector('#personset-A-wrap'); const dl = w.querySelector('a.video-dl-btn'); return { slot: w.getAttribute('slot') !== null, refresh: !!w.querySelector('[data-video-refresh]'), color: !!w.querySelector('.stitch-color-btn'), dl: !!dl, bg: dl ? getComputedStyle(dl).backgroundColor : '' }; });
		check(tools.slot && tools.refresh && tools.color && tools.dl && tools.bg !== 'rgb(67, 50, 26)', '「画像を更新」「色を付ける」・保存が小窓の中にあり、保存は焦げ茶でない', tools);
		await shot('390-video-res');
		const [dl] = await Promise.all([n.page.waitForEvent('download', { timeout: 30000 }).catch(() => null), R('.video-result a.video-dl-btn').click()]);
		check(!!dl, '小窓の中から保存できる');
		await n.page.goBack(); await n.page.waitForTimeout(700);
		const room = await n.page.evaluate(() => { const r = UmaPc.shells.sp.root, c = r.querySelector('.spi-conf .u-seg').getBoundingClientRect(), b = r.querySelector('.spi-bar').getBoundingClientRect(); return { img: !!r.querySelector('.spi-scroll .video-result'), seen: c.bottom <= b.top + 1, c: c.bottom, b: b.top, back: document.querySelector('#personset-A-wrap').getAttribute('slot') }; });
		check(!room.img && room.seen && room.back === null, '閉じた③には結合画像が残らず、結合画像の設定が見える', room);
		await shot('390-video-done');
		await o.page.evaluate(() => { processImagesAndStitch(); });
		await R('[data-run="stitch"]').click();
		await idle(o.page); await idle(n.page);
		const a = await snap(o.page), b = await snap(n.page);
		Object.keys(a).forEach((k) => check(eq(a[k], b[k]), `動画の読み取り：${k} が今の画面と同じ`, [a[k], b[k]]));
		if (await R('.spi-res').isVisible()) { await shot('390-video-res2'); await register(o, n); const pa = await parents(o.page), pb = await parents(n.page); check(pa.length === 1 && eq(pa, pb), '動画から読んだ親の Deck の中身が、今の画面と同じ', [pa, pb]); }
		else check(false, '読み取りのあと、結果の小窓が開く');
	}

	if (part === 'solo') {
		/* 本育成結果（画像） */
		await n.page.addScriptTag({ content: SKILL_SYNTH });
		const stills = (await n.page.evaluate(async () => Promise.all((await __skillSynth.make(3, 14)).map((f) => new Promise((r) => { const v = new FileReader(); v.onload = () => r(v.result.split(',')[1]); v.readAsDataURL(f); }))))).map((s, i) => ({ name: 'skill-' + (i + 1) + '.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }));
		await o.page.evaluate(() => selectPersonSet('skill'));
		await o.page.locator('#skillres-wrap [data-sr-input]').setInputFiles(stills);
		await choose(n, () => R('[data-solo-open="result"]').click(), stills);
		await n.page.waitForTimeout(1500);
		await shot('390-fin-picked');
		await o.page.click('#skillres-wrap [data-sr-act="build"]');
		await R('[data-run="solo"]').click();
		await idle(o.page); await idle(n.page);
		let a = await hashOf(o.page, '#skillres-wrap .sr-result img'), b = await hashOf(n.page, '#skillres-wrap .sr-result img');
		check(!!a && eq(a, b), '本育成結果（画像）の結合画像が、今の画面と同じ', [a, b]);
		await shot('390-fin-done');
		await o.page.click('#skillres-wrap [data-sr-cols="2"]');
		await R('.spi-solo .u-seg button:text-is("2列")').click();
		await idle(o.page); await idle(n.page);
		const a2 = await hashOf(o.page, '#skillres-wrap .sr-result img'), b2 = await hashOf(n.page, '#skillres-wrap .sr-result img');
		check(!!a2 && eq(a2, b2) && !eq(a, a2), '2列に変えた画像も同じ', [a2, b2]);
		await n.page.goBack();
		await n.page.waitForTimeout(600);
		check(!(await R('.spi-solo').isVisible()) && (await R('[data-solo-open="result"]').textContent()).includes('作成済み'), '「戻る」で閉じると、ボタンに「作成済み」が出る', await R('[data-solo-open="result"]').textContent());
		await shot('390-3-fin-made');
		await R('[data-solo-open="result"]').click();
		await n.page.waitForTimeout(600);
		check(await R('.sr-result img').isVisible() && eq(await hashOf(n.page, '#skillres-wrap .sr-result img'), b2), 'もう一度開くと、同じ画像が出る');
		await R('[data-solo-clear]').click();
		await n.page.waitForTimeout(800);
		check(await R('.sr-result img').count() === 0, 'クリアできる');
		await n.page.goBack(); await n.page.waitForTimeout(500);
		await o.page.click('#skillres-wrap [data-sr-act="clear"]');

		/* 本育成結果（動画）・因子選択（動画） */
		await o.page.evaluate(() => setUploadMode('video'));
		await R('.spi .u-seg button:text-is("動画")').click();
		await fake(o.page, [SKILL_SYNTH], '__skillSynth.video(30, 21)');
		await fake(n.page, [], '__skillSynth.video(30, 21)');
		await choose(o, () => o.page.click('#skillres-wrap [data-sr-act="video"]'), dummy);
		await choose(n, () => R('[data-solo-open="result"]').click(), dummy);
		await idle(o.page); await idle(n.page);
		a = await hashOf(o.page, '#skillres-wrap .sr-result img'); b = await hashOf(n.page, '#skillres-wrap .sr-result img');
		check(!!a && eq(a, b), '本育成結果（動画）の画像が、今の画面と同じ', [a, b]);
		await shot('390-fin-video');
		await n.page.goBack(); await n.page.waitForTimeout(500);

		const fs1 = '__fsel.source([9, 15, 11], __fsel.planOf([9, 15, 11]))';
		for (const x of both) await fake(x.page, [SCENE], fs1);
		await o.page.evaluate(() => selectPersonSet('fsel'));
		await choose(o, () => o.page.click('#fsel-wrap [data-fs-act="video"]'), dummy);
		await choose(n, () => R('[data-solo-open="select"]').click(), dummy);
		await idle(o.page); await idle(n.page);
		const png = '#fsel-wrap .fs-box img';
		a = await hashOf(o.page, png); b = await hashOf(n.page, png);
		check(!!a && eq(a, b), '因子選択（動画）の画像が、今の画面と同じ', [a, b]);
		await shot('390-fsel-video');
		await o.page.click('#fsel-wrap [data-fs-col="0"]');
		await R('.spi-solo .lr .u-seg button:text-is("選ぶ")').click();
		await R('.spi-solo .fcols button').first().click();
		await n.page.waitForTimeout(1500); await o.page.waitForTimeout(1500);
		const c = await hashOf(o.page, png), d = await hashOf(n.page, png);
		check(!!c && eq(c, d) && !eq(a, c), '列を外した画像も同じ', [c, d]);
		await shot('390-fsel-cols');
		await n.page.goBack(); await n.page.waitForTimeout(500);

		/* 因子選択（画像） */
		for (const x of both) await x.page.evaluate(() => { UmaFactorSelectPanel.peek(); });
		await o.page.click('#fsel-wrap [data-fs-act="clear"]');
		await R('[data-solo-open="select"]').click().catch(() => {});
		await n.page.waitForTimeout(300);
		if (await R('[data-solo-clear]').isVisible()) await R('[data-solo-clear]').click();
		await n.page.goBack(); await n.page.waitForTimeout(500);
		await o.page.evaluate(() => setUploadMode('shot'));
		await R('.spi .u-seg button:text-is("静止画")').click();
		const frames = (await n.page.evaluate(async () => {
			const out = [];
			for (let op = 0; op < 3; op++) {
				const src = __fsel.source([9, 15, 11], [{ op, from: 0, to: 0, dur: 1 }]), cv = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
				await src.drawAt(0.5, cv.getContext('2d'), cv.width, cv.height);
				out.push(cv.toDataURL('image/png').split(',')[1]);
			}
			return out;
		})).map((s, i) => ({ name: 'fsel-' + (i + 1) + '.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }));
		await o.page.locator('#fsel-wrap [data-fs-images]').setInputFiles(frames);
		await choose(n, () => R('[data-solo-open="select"]').click(), frames);
		await n.page.waitForTimeout(2500);
		await idle(o.page); await idle(n.page);
		a = await hashOf(o.page, png); b = await hashOf(n.page, png);
		check(!!a && eq(a, b), '因子選択（画像）の画像が、今の画面と同じ', [a, b, await Promise.all(both.map((x) => x.page.evaluate(() => [document.querySelector('#fsel-wrap').innerText.slice(0, 300), document.querySelectorAll('#fsel-wrap .sr-thumbs img').length, document.querySelector('#fsel-wrap').hidden, document.body.getAttribute('data-upload-mode')])))]);
		await shot('390-fsel-still');
		await n.page.setViewportSize({ width: 844, height: 390 }); await shot('844-fsel');
		await n.page.setViewportSize({ width: 390, height: 844 });
		await n.page.goBack(); await n.page.waitForTimeout(500);
		check(await R('.spi .sets').isVisible() && await n.page.evaluate(() => persons.every((p) => !p.files.length)), '閉じると③に戻り、親の枠は空のまま');
	}

	if (part === 'empty') {
		const DIRS = (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5,2026-09-17_1').split(',').map((d) => 'test-images/' + d);
		const [A, B] = DIRS.map((d) => fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).sort().map((f) => d + '/' + f));
		for (const x of both) await x.page.evaluate(setup, null);
		for (const [k, f] of [[0, A], [3, B]]) {
			await choose(n, () => R(`.spi .slot[data-slot="${k}"]`).click(), f);
			await o.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'sp-imp-in'; document.body.appendChild(i); });
			await o.page.setInputFiles('#sp-imp-in', f);
			await o.page.evaluate((k) => { const i = document.getElementById('sp-imp-in'); addPersonFiles(k, Array.from(i.files)); i.remove(); }, k);
		}
		await n.page.waitForTimeout(500);
		await o.page.evaluate(() => { processImagesAndStitch(); });
		await R('[data-run="stitch"]').click();
		await idle(o.page); await idle(n.page);
		const a = await snap(o.page), b = await snap(n.page);
		Object.keys(a).forEach((k) => check(eq(a[k], b[k]), `②が空の読み取り：${k} が今の画面と同じ`, [a[k], b[k]]));
		check(a.list.length > 10 && await R('.spi-res').isVisible(), `②が空でも読めて、読んだ因子が出る（${a.list.length}行）`, a.list.length);
		await shot('390-empty-res-img');
		check((await R('.spi-sum').textContent()).includes('読み取った'), '②が空のときの合計の行は、読み取った数', await R('.spi-sum').textContent());
		await R('.spi-tabs button:text-is("照合結果")').click();
		check(await R('.spi-t .spi-ic svg').count() > 5, '照合結果の表にスキルの絵が付く', await R('.spi-t .spi-ic svg').count());
		await shot('390-empty-res-tbl');
		await register(o, n);
		const pa = await parents(o.page), pb = await parents(n.page);
		check(pa.length === 1 && eq(pa, pb), '②が空のときの Deck の中身が、今の画面と同じ', [pa, pb]);
		await n.page.locator('.dads-band [data-undo]').click();
		await n.page.waitForTimeout(900);
		await n.page.goBack(); await n.page.waitForTimeout(500);
		await shot('390-empty-3');
		for (const [w, h] of [[360, 640], [430, 932], [844, 390]]) {
			await n.page.setViewportSize({ width: w, height: h });
			await n.page.waitForTimeout(500);
			const f = await n.page.evaluate(() => { const r = UmaPc.shells.sp.root; return { x: document.documentElement.scrollWidth - innerWidth, over: r.querySelector('.spi-bar').getBoundingClientRect().bottom > r.querySelector('.us-stp').getBoundingClientRect().top + 1, rows: new Set([...r.querySelectorAll('.spi-acts .u-btn')].map((e) => Math.round(e.getBoundingClientRect().top))).size }; });
			check(f.x <= 0 && !f.over && f.rows === 1, `${w}×${h}：「結果を見る」と実行のボタンが1段で、はみ出さない`, f);
			await shot(`${w}-3-done`);
			await R('.spi-see').click(); await R('.spi-tabs button:text-is("照合結果")').click(); await shot(`${w}-res-tbl`);
			const seen = await n.page.evaluate(() => { const r = UmaPc.shells.sp.root, b = r.querySelector('.spi-res .spi-body').getBoundingClientRect(); return [...r.querySelectorAll('.spi-t tbody tr')].filter((e) => { const q = e.getBoundingClientRect(); return q.top >= b.top - 1 && q.bottom <= b.bottom + 1; }).length; });
			check(seen >= 3, `${w}×${h}：照合結果を開いた所で、表の行が見える（${seen}行）`, seen);
			await n.page.goBack(); await n.page.waitForTimeout(400);
		}
		await n.page.setViewportSize({ width: 390, height: 844 });
		/* 開き直し：表だけが戻る。そこから登録できる */
		await n.page.reload({ waitUntil: 'load' });
		await ready(n.page, true);
		await step3();
		await n.page.waitForTimeout(800);
		check(await R('.spi-see').count() === 1 && await n.page.evaluate(() => persons.every((p) => !p.files.length)), '開き直すと、画像は無く「結果を見る」が出る');
		if (await R('.spi-see').count()) {
			await R('.spi-see').click();
			await n.page.waitForTimeout(500);
			await shot('390-restored');
			check(await R('.spi-t tbody tr').count() > 10 && await R('.spi-tabs button:text-is("結合画像")').isDisabled(), '戻った結果は表が出て、「結合画像」は灰色');
			await R('.spi-act [data-deck="0"]').click();
			await n.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 }).catch(() => {});
			await n.page.waitForTimeout(800);
			check(await n.page.locator('.dads-band [data-undo]').isVisible() && (await parents(n.page)).length === 1, '開き直した結果から Deck に登録でき、帯が出る', (await parents(n.page)).length);
		}
	}
	check(o.errors.length + n.errors.length === 0, 'エラー0', o.errors.concat(n.errors).slice(0, 4));
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); }
clearTimeout(limit);
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
