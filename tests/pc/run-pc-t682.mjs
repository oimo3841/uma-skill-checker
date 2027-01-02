// PC の取り込みの画面で、別の親の結合画像が残らないことの検査（T682）。UmaExam と UmaStar、親Aと親B の両方で見る。使い方: node tests/pc/run-pc-t682.mjs [--tool=exam|star] [--part=list|select]
//  1 … リセット → 別の親を読む → 「元に戻す」で、画像・結合画像・★の表が控えの親に入れ替わる（もう片方の組は動かない）
//  2 … 「画像結合」を外したまま別の親を読むと、前の親の結合画像が残らない
//  4 … 「因子選択を元に戻す」は因子選択だけを戻し、ほかの「元に戻す」（UmaStar の編成など）に触らない
// 画像は親ごとに色の違う作り物で、読み取りは作り物の答えを返す（実物の画像は要らない）。test:visual と同じロックを取る。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const only = arg('tool'), part = arg('part');
const lock = acquireLock('tests/pc/run-pc-t682.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch();
const SETS = ['親Aセット', '親Bセット'];

async function open(star) {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.setDefaultTimeout(30000);
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
	await page.goto(server.base + (star ? '/special.html' : '/exam.html'), { waitUntil: 'load' });
	await page.waitForFunction((s) => { try { return s ? !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden') : skillList.length > 0; } catch (e) { return false; } }, star, { timeout: 60000 });
	if (star) {
		await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
		await closeNews(page);
		await page.evaluate(() => {
			const c = UmaSkillDeckCore;
			c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
			deckRosterPanel.ops.setFilter('style', 'senko');
			deckTemplateManager.ops.commitAddPlan('検査', { add: c.taggedSkillPool().slice(0, 30).map((x) => x.id) });
		});
		await page.locator('#pc-root').locator('#rail [data-id="video"]').click();
	}
	await page.waitForFunction(() => window.UmaReadQueue && UmaPc.shell.root.querySelector('.xops .xkind'), null, { timeout: 60000 });
	if (!star) await closeNews(page);
	/* 読み取りは、画像の名前で答えが決まる作り物にする（赤＝1つ目の因子、青＝2つ目、緑＝3つ目、黄＝4つ目） */
	await page.evaluate(() => {
		window.__names = skillList.slice(0, 4);
		window.__colors = { red: '#c81e1e', blue: '#1e1ec8', green: '#1ec81e', yellow: '#c8c81e' };
		processPersonImages = async (w, files) => ({ lines: files.map((f, i) => ({ text: window.__names[Object.keys(window.__colors).indexOf(f.name.split('-')[0])], stars: 2, starsReliable: true, rowKey: i + ':0' })), skipped: [], warned: [], geometry: files.map(() => null) });
		/* 1人分のつなぎ目合わせ（js/stitch.js）だけは、1枚目の画をそのまま使う */
		stitchOnePerson = async (files) => { const b = await createImageBitmap(files[0]), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); return c; };
		readGreenFactor = async () => null;
		if (typeof readTopBlueRed === 'function') readTopBlueRed = async () => null;
		if (typeof readMelopTopRow === 'function') readMelopTopRow = async () => null;
		window.UmaOcrPool = null;
		window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {} }) };
		window.__put = async (s, color, n) => {
			for (let r = 0; r < (n || 3); r++) {
				const c = document.createElement('canvas');
				c.width = 400; c.height = 860;
				const x = c.getContext('2d');
				x.fillStyle = window.__colors[color]; x.fillRect(0, 0, 400, 860);
				const b = await new Promise((res) => c.toBlob(res, 'image/png'));
				addPersonFiles(s * 3 + r, [new File([b], color + '-' + s + r + '.png', { type: 'image/png' })]);
			}
		};
		/** 画の中に、どの親の色があるか */
		window.__seen = async (img) => {
			if (!img) return null;
			if (!img.complete || !img.naturalWidth) await new Promise((r) => { img.onload = img.onerror = r; setTimeout(r, 3000); });
			if (!img.naturalWidth) return '読めない画像';
			const c = document.createElement('canvas'); c.width = 60; c.height = 120;
			const x = c.getContext('2d', { willReadFrequently: true });
			x.imageSmoothingEnabled = false;
			x.drawImage(img, 0, 0, 60, 120);
			const d = x.getImageData(0, 0, 60, 120).data, out = {};
			for (let i = 0; i < d.length; i += 4) for (const k in window.__colors) {
				const v = window.__colors[k];
				if ([1, 3, 5].every((p, j) => Math.abs(parseInt(v.slice(p, p + 2), 16) - d[i + j]) < 12)) out[k] = (out[k] || 0) + 1;
			}
			return Object.keys(out).filter((k) => out[k] > 20).join('・') || '色なし';
		};
	});
	const R = (q) => page.locator('#pc-root').locator(q);
	const idle = async () => { await page.waitForTimeout(350); await page.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy && !videoBusy && !UmaReadQueue.running() && !UmaReadQueue.waiting(), null, { polling: 100 }); await page.waitForTimeout(350); };
	const x = {
		ctx, page, errors, R, idle,
		put: async (s, color, n) => { await page.evaluate(([s, c, n]) => window.__put(s, c, n), [s, color, n]); await page.waitForTimeout(200); },
		take: (s) => page.evaluate((s) => { [0, 1, 2].forEach((r) => { while (persons[s * 3 + r].files.length) removePersonImage(s * 3 + r, 0); }); }, s),
		read: async () => { await page.evaluate(() => UmaReadQueue.start()); await idle(); },
		stitch: (on) => page.evaluate((on) => UmaReadQueue.setOption('stitch', on), on),
		view: async (s) => { const v = R('[data-view="' + s + '"]'); if (await v.count()) await v.click(); await page.waitForTimeout(150); },
		reset: async (s) => { await x.view(s); const t = await R('[data-reset]').textContent(); await R('[data-reset]').click(); await page.waitForTimeout(300); return t; },
		undo: async () => { const t = await R('[data-undo]').textContent(); await R('[data-undo]').click(); await idle(); return t; },
		/** その組の今の様子：入れた画像・引き出しの結合画像・読んだ因子・画面の結合画像 */
		state: async (s) => {
			await x.view(s);
			return page.evaluate(async (s) => {
				const id = PERSON_SETS[s].id, root = UmaPc.shell.root;
				const blocks = [...document.querySelectorAll('#stitch-result-content [data-stitch-block="' + id + '"]')];
				const shown = [...root.querySelectorAll('.xpic img')].filter((i) => i.getClientRects().length);
				return {
					files: [0, 1, 2].map((r) => persons[s * 3 + r].files.map((f) => f.name.split('-')[0]).join('＋')),
					blocks: await Promise.all(blocks.map((b) => window.__seen(b.querySelector('img')))),
					pic: await Promise.all(shown.map(window.__seen)),
					stars: [0, 1, 2].map((r) => { const p = personResults[s * 3 + r]; return p ? [...p.detectedSkills].map((n) => Object.keys(window.__colors)[window.__names.indexOf(n)]).join('＋') : null; })
				};
			}, s);
		}
	};
	return x;
}
const all = (c) => ({ files: [c, c, c], blocks: [c], pic: [c], stars: [c, c, c] });
const none = { files: ['', '', ''], blocks: [], pic: [], stars: [null, null, null] };
const is = async (x, s, want, name) => { const got = await x.state(s); check(eq(got, want), name, got); };

async function lists(tool, star) {
	for (const s of [0, 1]) {
		const n = tool + '・' + SETS[s], o = 1 - s;
		const x = await open(star);
		await x.put(s, 'red');
		await x.read();
		await is(x, s, all('red'), n + '：読むと、入れた親の画像と★が出る');
		const label = await x.reset(s);
		check(label === SETS[s] + 'をリセット', n + '：リセットのボタン', label);
		await is(x, s, none, n + '：リセットで空になる');
		await x.undo();
		await is(x, s, all('red'), n + '：リセット → 元に戻す');

		/* 1：別の親を読んでから戻す */
		await x.reset(s);
		await x.put(s, 'blue');
		await x.read();
		await is(x, s, all('blue'), n + '：リセットして別の親を読む');
		await x.undo();
		await is(x, s, all('red'), n + '：別の親を読んでから「元に戻す」と、前の親だけになる');
		check(await x.page.evaluate(() => document.querySelectorAll('#stitch-result-content [data-stitch-block]').length) === 1, n + '：結合画像は1枚');

		/* 画像を更新しても、戻した親のまま */
		await x.page.evaluate(() => refreshStitchedImages());
		await x.idle();
		await is(x, s, all('red'), n + '：戻したあとに「画像を更新」しても、戻した親のまま');

		/* 2回続けてリセットして、順に戻す */
		await x.reset(s); await x.put(s, 'blue'); await x.read(); await x.reset(s); await x.put(s, 'green'); await x.read();
		await x.undo();
		await is(x, s, all('blue'), n + '：2回リセットして1回戻すと、2人目の親');
		await x.undo();
		await is(x, s, all('red'), n + '：もう1回戻すと、1人目の親');

		/* 枚数の少ない親・読んでいない画像を足したところからも戻る */
		await x.reset(s); await x.put(s, 'blue', 1); await x.undo();
		await is(x, s, all('red'), n + '：別の親を読む前に戻しても、混ざらない');

		/* もう片方の組は動かない（6人分） */
		await x.put(o, 'yellow'); await x.read();
		await is(x, o, all('yellow'), n + '：もう片方の組も読む');
		await x.reset(s); await x.put(s, 'blue'); await x.read();
		await is(x, o, all('yellow'), n + '：別の親に替えても、もう片方の組はそのまま');
		await x.undo();
		await is(x, s, all('red'), n + '：6人分でも、戻すと前の親だけになる');
		await is(x, o, all('yellow'), n + '：6人分でも、もう片方の組はそのまま');
		check(eq(await x.page.evaluate(() => [...document.querySelectorAll('#stitch-result-content [data-stitch-block]')].map((b) => b.getAttribute('data-stitch-block'))), ['A', 'B']), n + '：6人分の結合画像は親A・親Bの順に1枚ずつ');
		/* 戻す間に、もう片方だけを替えた */
		await x.reset(s); await x.take(o); await x.put(o, 'green'); await x.read();
		await x.undo();
		await is(x, s, all('red'), n + '：もう片方を替えたあとでも、戻すと前の親だけになる');
		await is(x, o, all('green'), n + '：戻しても、替えたもう片方はそのまま');
		await x.page.evaluate(() => refreshStitchedImages());
		await x.idle();
		await is(x, s, all('red'), n + '：そのあと「画像を更新」しても、戻した親のまま');
		await is(x, o, all('green'), n + '：そのあと「画像を更新」しても、もう片方もそのまま');

		/* 2：「画像結合」を外して別の親を読む */
		await x.stitch(false);
		await x.take(s); await x.put(s, 'blue'); await x.read();
		await is(x, s, Object.assign(all('blue'), { blocks: [], pic: [] }), n + '：「画像結合」を外して別の親を読むと、前の親の結合画像は残らない');
		await is(x, o, all('green'), n + '：「画像結合」を外しても、読み直していない組の結合画像は残る');
		await x.read();
		await is(x, o, all('green'), n + '：同じ画像を読み直しただけなら、結合画像は残る');
		/* 結合画像の無い結果をリセットして戻す */
		await x.reset(s); await x.stitch(true); await x.put(s, 'yellow'); await x.read(); await x.undo();
		await is(x, s, Object.assign(all('blue'), { blocks: [], pic: [] }), n + '：結合画像の無い結果に戻すと、別の親の結合画像は残らない');
		await is(x, o, all('green'), n + '：そのときも、もう片方はそのまま');
		await x.read();
		await is(x, s, all('blue'), n + '：「画像結合」を付けて読み直すと、今の親の結合画像ができる');
		check(x.errors.length === 0, n + '：エラー0', x.errors);
		await x.ctx.close();
	}
}

async function select(tool, star) {
	const x = await open(star), { page, R } = x;
	/* 因子選択の画像は、作り物の結果にする */
	await page.evaluate(() => {
		const canvas = () => { const c = document.createElement('canvas'); c.width = 300; c.height = 400; c.getContext('2d').fillRect(0, 0, 300, 400); return c; };
		window.UmaOcrPool = { open: async () => ({ size: () => 1, worker: () => ({}), close: () => {} }), setPaused: () => {} };
		window.UmaFactorSelect = Object.assign({}, window.UmaFactorSelect, {
			importImages: async (files) => ({ still: { unused: [] }, unit: 900, unseen: [], n: 1, options: [{ index: 0, label: 'おまかせ', cards: [], count: 0, files: [], pic: canvas() }] }),
			compose: () => ({ canvas: canvas(), boxes: [] })
		});
	});
	const count = () => page.evaluate(() => UmaFactorSelectPanel.peek().files);
	const put = async () => { await page.evaluate(() => UmaFactorSelectPanel.addImages([new File(['x'], 'a.png', { type: 'image/png' })])); await page.waitForTimeout(400); };
	await R('.xkind button:text-is("因子選択")').click();
	await page.waitForTimeout(300);
	await put();
	check(await count() === 1, tool + '：因子選択に画像が入る', await count());
	const label = await R('[data-reset]').textContent();
	await R('[data-reset]').click();
	await page.waitForTimeout(300);
	check(label === '因子選択をリセット' && await count() === 0, tool + '：因子選択をリセット', label);
	const style = () => page.evaluate(() => JSON.stringify(UmaPc.bridge.roster.getRoster().filters || UmaPc.bridge.roster.getRoster()));
	let was = null, now = null;
	if (star) {
		was = await style();
		/* リセットのあとで編成を変える（編成の「元に戻す」が、後ろに積まれる） */
		await page.evaluate(() => UmaPc.bridge.roster.ops.setFilter('style', 'oikomi', { undo: true }));
		await page.waitForTimeout(300);
		now = await style();
		check(now !== was, tool + '：編成の脚質を変えた', [was, now]);
	} else {
		await page.evaluate(() => { const s = { v: 1 }; window.__other = s; s.v = 2; pushPageUndo({ apply: () => { s.v = 1; return true; }, probe: () => String(s.v === 1), doneLabel: '検査', undoneLabel: '検査を戻した' }); });
		await page.waitForTimeout(300);
	}
	const name = (await R('[data-undo]').textContent()).trim();
	await R('[data-undo]').click();
	await page.waitForTimeout(600);
	check(name === '因子選択を元に戻す' && await count() === 1, tool + '：「因子選択を元に戻す」で、因子選択の画像が戻る', [name, await count()]);
	if (star) {
		check(await style() === now, tool + '：「因子選択を元に戻す」で、編成の脚質は変わらない', await style());
		await page.evaluate(() => UmaSkillDeckCore.performUndo());
		await page.waitForTimeout(300);
		check(await style() === was && await count() === 1, tool + '：編成は、編成の「元に戻す」で別に戻せる', [await style(), await count()]);
	} else {
		check(await page.evaluate(() => window.__other.v) === 2, tool + '：「因子選択を元に戻す」で、ほかの操作は戻らない');
	}
	/* 別の画面の「元に戻す」で先に戻したら、この画面のボタンも消える */
	await R('[data-reset]').click();
	await page.waitForTimeout(300);
	if (star) {
		await page.evaluate(() => UmaSkillDeckCore.performUndo());
		await page.waitForTimeout(600);
		await R('.xkind button:text-is("因子一覧")').click();
		await page.waitForTimeout(200);
		const left = (await R('[data-undo]').textContent()).trim();
		check(await count() === 1 && left === '元に戻す', tool + '：別の画面で先に戻したら、この画面の「因子選択を元に戻す」は残らない', [await count(), left]);
	}
	check(x.errors.length === 0, tool + '：因子選択でエラー0', x.errors);
	await x.ctx.close();
}

try {
	for (const star of [false, true]) {
		const tool = star ? 'UmaStar' : 'UmaExam';
		if (only && only !== (star ? 'star' : 'exam')) continue;
		if (!part || part === 'list') await lists(tool, star);
		if (!part || part === 'select') await select(tool, star);
	}
} catch (e) {
	ng++;
	console.error('[NG] 途中で止まった: ' + (e.stack || e));
} finally {
	await browser.close();
	await server.close();
	lock.release();
}
console.log(`結果: OK ${ok} ／ NG ${ng}`);
process.exit(ng ? 1 : 0);
