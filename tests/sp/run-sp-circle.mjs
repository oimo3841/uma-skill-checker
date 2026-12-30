// スマホ版の UmaStar の行で、名前の最後の「◎」「○」を押して切り替えられるかを確かめる（T514）。
// 使い方: node tests/sp/run-sp-circle.mjs [画の出力先]。test:visual と同じロックを取る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const out = process.argv[2] || '';
const lock = acquireLock('tests/sp/run-sp-circle.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（6分）'); process.exit(1); }, 6 * 60 * 1000);
const errors = [];
if (out) fs.mkdirSync(out, { recursive: true });
try {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'light' });
	await ctx.addInitScript(() => { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await closeNews(page);
	await page.waitForTimeout(800);
	const rest = (ms) => page.waitForTimeout(ms || 500);
	const S = (q) => page.locator('#sp-root').locator(q);
	const step = async (n) => { await S('[data-a="step"][data-v="' + n + '"]').first().click(); await rest(); };
	// ◎○の切り替えは本育成編成があるときだけ（今の画面と同じ）。先に編成を作る
	await page.evaluate(async () => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), umas = src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder);
		const seenC = new Set([umas[3].charaName]), pick = [];
		B.roster.ops.setUma(umas[3].id);
		for (const x of src.supportCard.entries.slice().reverse()) { if (x.rarity !== 'SSR' || x.isGroup || seenC.has(x.charaName)) continue; seenC.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
		B.roster.ops.changeCards(c.sortCardIdsByType(pick));
	});
	await rest(900);
	// 因子周回の計画に、◎のある○のスキルを6つ入れる
	const added = await page.evaluate(() => {
		const c = UmaSkillDeckCore, M = UmaPc.umastar.makeModel(c);
		const pick = c.taggedSkillPool().filter((s) => M.circleUpOf(s.id)).slice(0, 12);
		UmaPc.bridge.sets.ops.commitAddPlan('検査', { add: pick.map((s) => s.id) });
		return pick.map((s) => s.name);
	});
	await rest(900);
	await step(2);
	const rows = () => page.evaluate(() => {
		const r = UmaPc.shells.sp.root, page0 = r.querySelector('.sp-pages'), box = page0.getBoundingClientRect();
		return [...r.querySelectorAll('.us-q .nm.cir')].map((e) => { const q = e.closest('.us-q'), b = e.getBoundingClientRect(); return { id: q.dataset.id, ch: e.textContent, w: Math.round(b.width), h: Math.round(b.height), name: q.querySelector('.nm.part b').textContent + e.textContent, seen: b.left >= box.left - 1 && b.right <= box.right + 1 && b.height > 0 }; });
	});
	const total = () => page.evaluate(() => { const n = (e) => (e ? Number(e.textContent.replace(/\D/g, '')) : null); return { now: n(UmaPc.shells.sp.root.querySelector('.us-tot')), old: n(document.querySelector('[data-usd-el="set-total-num"]')) }; });
	const first = await rows(), seen = first.filter((x) => x.seen);
	check(seen.length >= 6, '因子周回の行に「◎」「○」の押せる所がある（' + seen.length + '行）', [added.length, first.length]);
	check(seen.every((x) => x.w >= 40 && x.h >= 32), '押せる所は、幅40px以上・行の高さ', seen.slice(0, 4).map((x) => [x.w, x.h]));
	const before = await total();
	let taps = 0;
	const tapCir = async (id) => { await S('.us-q[data-id="' + id + '"] .nm.cir').first().tap(); taps++; await rest(700); };
	const ids = seen.slice(0, 6).map((x) => x.id), was = seen.slice(0, 6).map((x) => x.ch);
	for (const [n, list] of [[3, ids.slice(0, 3)], [6, ids.slice(3, 6)]]) {
		for (const id of list) await tapCir(id);
		const now = await rows(), pick = ids.slice(0, n).map((id) => now.find((x) => x.id === id));
		check(taps === n && pick.every((x, i) => x && x.ch !== was[i]), n + 'つを ' + taps + ' 回で切り替えられる', pick.map((x) => x && x.name));
		check((await S('#pop').isVisible()) === false, n + 'つ目まで、小窓は開かない');
	}
	const after = await total();
	check(after.now !== before.now && after.now === after.old, '合計が変わり、今の画面の合計と同じ', [before, after]);
	for (const id of ids) await tapCir(id);
	const back = await total();
	check(back.now === before.now, 'もう一度押すと元に戻る', [before, back]);
	/* 名前のほかの所は、今までどおり説明の小窓が開く */
	await S('.us-q[data-id="' + ids[0] + '"] .nm.part').first().tap();
	await rest(700);
	check(await S('#pop').isVisible(), '名前を押すと、今までどおり小窓が開く');
	await page.goBack();
	await rest(600);
	/* 本育成の行 */
	await rest(900);
	await step(1);
	const own = await rows();
	if (own.length) {
		let x = own.find((y) => y.seen);
		for (let i = 0; !x && i < 30; i++) { await S('[data-a="pgo"][data-v="1"]').click(); await rest(700); x = (await rows()).find((y) => y.seen); }
		const t0 = await total();
		if (!x) check(false, '本育成の◎○の行まで、ページを送れる');
		else {
			await tapCir(x.id);
			const y = (await rows()).find((z) => z.id === x.id), t1 = await total();
			check(!!y && y.ch !== x.ch && t1.now === t1.old, '本育成の行も1回で切り替わり、合計は今の画面と同じ', [x.name, y && y.name, t0, t1]);
		}
	} else console.log('[info] この編成の本育成には、◎○を選べる行が無い');
	for (const w of [360, 390, 430]) {
		await page.setViewportSize({ width: w, height: 844 });
		for (const n of [1, 2]) {
			await step(n);
			const f = await page.evaluate(() => {
				const r = UmaPc.shells.sp.root, vis = [...r.querySelectorAll('.us-q')].filter((e) => e.getClientRects().length);
				const spill = vis.filter((q) => q.scrollWidth > q.clientWidth + 1).length, cut = vis.filter((q) => { const b = q.querySelector('.nm b'); return b && b.scrollHeight > b.clientHeight + 1; }).length;
				return { x: document.documentElement.scrollWidth - innerWidth, spill, cut };
			});
			check(f.x <= 0 && f.spill === 0, w + 'px ' + (n === 1 ? '本育成' : '因子周回') + '：横にはみ出さない', f);
			console.log('[info] ' + w + 'px 段' + n + '：名前が2行を超えて切れる行 ' + f.cut);
			if (out) await page.screenshot({ path: out + '/circle-' + w + '-' + n + '.png' });
		}
	}
	check(errors.length === 0, '画面のエラーが0件', errors.slice(0, 3));
} catch (e) {
	check(false, '検査の途中で例外', String(e && e.stack || e));
} finally {
	clearTimeout(limit);
	await browser.close();
	server.close && server.close();
	lock.release && lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exit(ng === 0 ? 0 : 1);
