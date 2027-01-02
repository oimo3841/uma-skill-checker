// 「UmaSheet（β版）の公開」のお知らせ（js/announce.js の SHEET）の画を、本物の画面から撮り直す。
//   node scripts/sheet-notice-shots.mjs            … img/announce-sheet-*.webp を作り直す（明るい画面と暗い画面）
//   node scripts/sheet-notice-shots.mjs --full=<フォルダ> … 切り出す前の画面も出す
// 新しいサイトの形（share-server/build-site.mjs）を手元に組み立てて撮る。サーバーは作り物で、外へは通信しない。
// 編成・親・共有コードはすべて作り物。人の名前や ID は出ない。画の名前（日付）を変えるときは DATE と js/announce.js の SHEET_IMG を一緒に直す。
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const DATE = '2027-01-03';
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const full = (process.argv.find((a) => a.startsWith('--full=')) || '').slice(7);
if (full) fs.mkdirSync(full, { recursive: true });
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-sheet-shots-'));
execFileSync(process.execPath, [path.join(repo, 'share-server/build-site.mjs')], { env: { ...process.env, DIST: dist }, stdio: 'ignore' });
process.env.UMA_TEST_ROOT = dist;
const { startServer } = await import('../tests/visual/lib/serve.mjs');
const server = await startServer(), browser = await chromium.launch();
const canvasPage = await browser.newPage(); // 切り出しに使う空のページ（引き継ぎのページは、中で画を開けない）
const CODE = 'K7M4WXQ9'; // 作り物のコード

/** 画面を切り出して webp にする。parts は [撮った画(png), 切り出す所(画面の px)] を上から並べたもの。画はどれも幅 780px（画面の2倍） */
async function save(name, theme, parts) {
	const r = await canvasPage.evaluate(async (parts) => {
		const W = 780, hs = parts.map((p) => p.box.height * W / p.box.width), c = document.createElement('canvas'), x = c.getContext('2d');
		c.width = W; c.height = Math.round(hs.reduce((a, b) => a + b, 0)); x.imageSmoothingQuality = 'high';
		let y = 0;
		for (const [i, p] of parts.entries()) {
			const im = new Image(); im.src = 'data:image/png;base64,' + p.png; await im.decode();
			x.drawImage(im, p.box.x * 2, p.box.y * 2, p.box.width * 2, p.box.height * 2, 0, y, W, hs[i]); y += hs[i];
		}
		return [c.toDataURL('image/webp', 0.84), c.width, c.height];
	}, parts.map(([png, box]) => ({ png: png.toString('base64'), box })));
	const file = 'announce-sheet-' + name + '-' + theme + '-' + DATE + '.webp', buf = Buffer.from(r[0].split(',')[1], 'base64');
	fs.writeFileSync(path.join(repo, 'img', file), buf);
	if (full) parts.forEach(([png], i) => fs.writeFileSync(path.join(full, name + '-' + theme + '-' + (i + 1) + '.png'), png));
	console.log(file, r[1] + '×' + r[2], (buf.length / 1024).toFixed(1) + 'KB');
}
const RATIO = 496 / 780;
async function open(theme, file, w = 1400, h = 900, ui = 'new') {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: 'reduce' });
	await ctx.addInitScript((ui) => { if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', ui); localStorage.setItem('uma-usage-off', '1'); }, ui);
	let posted = null;
	await ctx.route('**/api/p/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 1, d: posted }) }));
	await ctx.route('**/api/u', (r) => r.fulfill({ status: 204 }));
	const page = await ctx.newPage();
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	return { ctx, page, give: (d) => { posted = d; } };
}
const S = (page, q) => page.locator('#pc-root').locator(q).first();
const rest = (page, ms = 500) => page.waitForTimeout(ms);
const closeNews = async (page) => {
	await page.waitForFunction(() => window.UmaPc && UmaPc.bridge && (UmaPc.newsShown || !UmaPc.bridge.has('NOTICE_KINDS')), null, { timeout: 60000 });
	await page.evaluate(() => { if (UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('.notice-tabs')) UmaPc.shell.closePop(); });
};

/** UmaStar の新しい画面に、作り物の編成を1つ入れる */
async function star(theme) {
	const o = await open(theme, 'special.html');
	await o.page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await closeNews(o.page);
	await o.page.evaluate(async () => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), umas = src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder);
		c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
		B.roster.ops.setFilter('style', 'senko');
		const uma = umas[3], seen = new Set([uma.charaName]), pick = [];
		B.roster.ops.setUma(uma.id);
		for (const x of src.supportCard.entries.slice().reverse()) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
		B.roster.ops.changeCards(c.sortCardIdsByType(pick));
		const p = await B.sets.ops.getStylePlan();
		B.sets.ops.commitAddPlan('見本', { add: p.sections.flatMap((q) => q.rows.filter((x) => !x.gray).map((x) => x.id)).slice(0, 26) });
	});
	await rest(o.page, 1500);
	return o;
}

for (const theme of ['light', 'dark']) {
	{ // 新しい画面・サポカのオススメ
		const { ctx, page } = await star(theme);
		await page.waitForFunction(() => !UmaPc.shell.root.querySelector('.u-toast'), null, { timeout: 8000 }).catch(() => {});
		await save('screen', theme, [[await page.screenshot(), { x: 56, y: 0, width: 640, height: 640 * RATIO }]]);
		await S(page, '[data-a="recs"]').click(); await S(page, '[data-a="rsw"][data-v="out"]').click().catch(() => {});
		await page.waitForFunction(() => [...UmaPc.shell.root.querySelectorAll('*')].some((e) => !e.children.length && e.textContent === 'この編成にする'), null, { timeout: 30000 }); await rest(page, 1500);
		// 上＝欄の題、下＝選ばれた6枚
		const shot = await page.screenshot(), top = await S(page, '.u-panelhead').boundingBox(), cards = await S(page, '.ocard').boundingBox(), last = await page.locator('#pc-root').locator('.ocard').nth(5).boundingBox();
		const list = last.y + last.height - cards.y, gap = top.width * RATIO - list - top.height; // ほかの画と縦横の比をそろえるため、残りは題の下の余白（6px）を重ねて埋める
		const pad = Array.from({ length: Math.ceil(gap / 6) }, () => [shot, { x: top.x, y: top.y + top.height + 1, width: top.width, height: gap / Math.ceil(gap / 6) }]);
		await save('support', theme, [[shot, { x: top.x, y: top.y, width: top.width, height: top.height }], ...pad, [shot, { x: top.x, y: cards.y, width: top.width, height: list }]]);
		await ctx.close();
	}
	{ // 共有コード（スマホの Deck でコードを入れて開いた所）
		const { ctx, page, give } = await open(theme, 'deck-alpha.html', 390, 844, 'old');
		await page.waitForFunction(() => window.DeckAlpha && window.__deckAlpha && window.__deckAlpha.S.doc && window.UmaDeckShare, null, { timeout: 60000 });
		give(await page.evaluate(() => {
			const K = window.DeckAlpha, ids = (Array.isArray(K.D.skills) ? K.D.skills.map((x) => x.id) : Object.keys(K.D.skills));
			const person = (i, r) => ({ uma: K.D.costumes[i].id, blue: [['speed', 'power', 'stamina'][r], 3], red: [['turf', 'mile', 'long'][r], 3 - r], green: 3 - r, skills: Object.fromEntries([0, 1, 2, 3, 4, 5].map((j) => [ids[(i * 7 + j * 13) % ids.length], 1 + (i + j) % 3])), genes: {} });
			return { p: person(3, 0), gp: [person(8, 1), person(14, 2)] };
		}));
		await page.evaluate(() => window.UmaDeckShare.open()); await rest(page);
		await page.locator('#shareCode').fill(CODE);
		const typed = await page.screenshot(), at = await page.locator('#shareCode').boundingBox();
		await page.locator('[data-open-code]').click(); await rest(page, 1000);
		const head = await page.locator('.share-person').first().boundingBox();
		// 上＝コードを入れた欄、下＝開いた中身
		await save('share', theme, [[typed, { x: 0, y: at.y - 8, width: 390, height: at.height + 16 }], [await page.screenshot(), { x: 0, y: head.y - 4, width: 390, height: 390 * RATIO - at.height - 16 }]]);
		await ctx.close();
	}
	{ // 引き継ぎ（親12人・セット3件の作り物のファイルを選んで、済んだ所）
		const { ctx, page } = await open(theme, 'move.html', 390, 700);
		await page.waitForFunction(() => window.UmaMove && document.getElementById('pick'));
		const json = await page.evaluate(async () => {
			const d = await UmaMove.collect();
			d.deck = { parents: Array.from({ length: 12 }, (_, i) => ({ id: 'p' + (i + 1), skills: {}, genes: {} })), meta: [{ key: 'doc', value: { next: 13 } }] };
			d.local['umaSkillDeck:userData'] = JSON.stringify({ schemaVersion: 7, records: [], customSkills: [], rosters: [], templates: [1, 2, 3].map((n) => ({ templateId: 't' + n, name: '見本' + n, skillIds: [] })) });
			return JSON.stringify(d);
		});
		await page.setInputFiles('#f', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(json) });
		await page.getByText('引き継げました', { exact: true }).waitFor({ timeout: 15000 });
		const t = await page.locator('h1').boundingBox();
		await save('move', theme, [[await page.screenshot(), { x: 16, y: t.y - 10, width: 358, height: 358 * 278 / 780 }]]);
		await ctx.close();
	}
}
await browser.close(); await server.close(); fs.rmSync(dist, { recursive: true, force: true });
