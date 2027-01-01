// UmaStar の新しい画面の、コース図の区切りの距離の目盛り（js/pc/umastar/ruler.js）の検査。使い方: node tests/pc/run-pc-ruler.mjs
// test:visual と同じロックを取る（同時に1本だけ）。数字の重なり0・2行まで・高さ32px以下・表が動かない・外すと消える、を見る。
import { closeNews } from './lib/news.mjs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const lock = acquireLock('tests/pc/run-pc-ruler.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 400))); } };
const server = await startServer();
const browser = await chromium.launch();
try {
	const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await closeNews(page);
	await page.evaluate(() => {
		const C = UmaPc.umastar.course; C.of = () => window.__course;
		const src = UmaSkillDeckCore.getTrainingSources();
		UmaPc.bridge.roster.ops.setUma(src.trainingUmamusume.entries[0].id);
	});
	const S = (q) => page.locator('#pc-root').locator(q);
	const rows = () => page.evaluate(() => JSON.stringify([...UmaPc.shell.root.querySelectorAll('#us-board .u-row, #us-board svg.cs')].slice(0, 40).map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.height]; })));
	// 数字が多く近いコース（中山 芝3600・東京 芝3400）と、上りの直後に下りがある東京 芝2400、形が分からない大井 ダ1800
	const COURSES = [['track_nakayama', 'turf', 3600], ['track_tokyo', 'turf', 3400], ['track_tokyo', 'turf', 2400], ['track_oi', 'dirt', 1800]];
	for (const w of [1200, 1440]) {
		await page.setViewportSize({ width: w, height: w === 1440 ? 900 : 800 });
		await page.waitForTimeout(300);
		for (const view of ['phase', 'effect']) {
			await S(`[data-a="view"][data-v="${view}"]`).click();
			for (const [venue, surface, distance] of COURSES) {
				const name = `幅${w}・${view}・${venue} ${surface}${distance}`;
				await page.evaluate(([v, s, d]) => { window.__course = UmaPc.umastar.course.list.find((c) => c.venue === v && c.surface === s && c.distance === d); UmaPc.shell.refreshAll('show'); }, [venue, surface, distance]);
				await page.mouse.move(5, 5);
				await page.waitForTimeout(250);
				const before = await rows();
				const b = await S('#us-board svg.cs[data-from]').nth(1).boundingBox();
				await page.mouse.move(b.x + b.width / 2, b.y + 30);
				await page.waitForTimeout(60);
				const o = await page.evaluate(() => {
					const svg = UmaPc.shell.root.querySelector('.crl-svg');
					if (!svg) return null;
					const R = (e) => e.getBoundingClientRect(), s = R(svg), G = [...svg.querySelectorAll('.crl-num')].map((g) => ({ row: +g.dataset.row, t: R(g.querySelector('text')) }));
					let gap = 99, out = 0;
					G.forEach((a) => { if (a.t.left < s.left - 0.5 || a.t.right > s.right + 0.5) out++; G.forEach((c) => { if (a !== c && a.row === c.row && c.t.left >= a.t.left) gap = Math.min(gap, c.t.left - a.t.right); }); });
					return { n: G.length, h: s.height, maxRow: Math.max(...G.map((g) => g.row)), gap: Math.round(gap * 10) / 10, out: out };
				});
				check(!!o && o.n >= 5 && o.gap >= 6 && o.out === 0 && o.maxRow <= 1 && o.h <= 32, `${name}：数字が重ならず、2行まで・高さ32px以下`, o);
				check(before === await rows(), `${name}：出している間、表は動かない`);
				await page.mouse.move(5, 5);
				await page.waitForTimeout(250);
				check(await S('.crl').count() === 0, `${name}：外すと消える`);
			}
		}
	}
	check(errors.length === 0, 'エラー0', errors.slice(0, 3));
} finally {
	await browser.close();
	server.close();
	lock.release();
}
console.log(`\n${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
