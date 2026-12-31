// Tab と Enter だけで使ったとき、押したあとも選んでいる所が残るかの検査（3ツールの PC版）。使い方: node tests/pc/run-pc-keys.mjs [--only=special|exam|deck]
// test:visual と同じロックを取る（同時に1本だけ）。
import { chromium } from 'playwright';
import { closeNews } from './lib/news.mjs';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const lock = acquireLock('tests/pc/run-pc-keys.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 700))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（9分）'); process.exit(1); }, 9 * 60 * 1000);

async function open(file, prepare) {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	if (prepare) await prepare(page);
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shells && UmaPc.shells.pc && UmaPc.shells.pc.root && UmaPc.shells.pc.root.querySelector('.pc-top button'), null, { timeout: 60000 });
	await closeNews(page);
	await page.waitForTimeout(1000);
	const now = () => page.evaluate(() => { const r = UmaPc.shells.pc.root, a = r.activeElement; if (!a) return null; const b = a.getBoundingClientRect(); return { is: a.tagName + JSON.stringify(Object.assign({}, a.dataset)), label: (a.getAttribute('aria-label') || a.textContent).trim().slice(0, 24), line: a.matches(':focus-visible'), seen: b.width > 0, off: a.disabled === true }; });
	const S = (q) => page.locator('#pc-root').locator(q);
	const tabTo = async (q, back) => { for (let i = 0; i < 400; i++) { if (await page.evaluate((s) => { const a = UmaPc.shells.pc.root.activeElement; return !!a && a.matches(s); }, q)) return true; await page.keyboard.press(back ? 'Shift+Tab' : 'Tab'); } return false; };
	const enter = async () => { await page.keyboard.press('Enter'); await page.waitForTimeout(450); };
	const scrolls = () => page.evaluate(() => [...UmaPc.shells.pc.root.querySelectorAll('*')].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e.id || e.className, e.scrollTop, e.scrollLeft]));
	/** q まで Tab で行き、Enter を3回。毎回、同じ物（by で見分ける）を選んだままかを見る */
	const three = async (name, q, by) => {
		if (!(await tabTo(q))) { check(false, name + '：Tab で行ける', q); return; }
		const is = (x) => x && (by ? x[by] : x.is), first = await now(), seen = [], sc = JSON.stringify(await scrolls());
		for (let i = 0; i < 3; i++) { await enter(); seen.push(await now()); }
		check(seen.every((x) => x && x.seen && !x.off && x.line && is(x) === is(first)), name + '：Enter を3回続けて押しても、選んでいる所が残る', [first, seen]);
		const after = JSON.stringify(await scrolls());
		if (sc !== after) console.log('　（送った位置が変わった）' + sc + ' → ' + after);
	};
	return { page, errors, now, S, tabTo, enter, three, done: async (name) => { check(errors.length === 0, name + '：エラーが出ない', errors.slice(0, 2)); await ctx.close(); } };
}

try {
	if (!only || only === 'special') {
		const t = await open('special.html'), { page, S } = t;
		await page.evaluate(() => {
			const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources();
			c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
			B.roster.ops.setFilter('style', 'senko');
			const uma = src.trainingUmamusume.entries[0]; B.roster.ops.setUma(uma.id);
			const used = new Set(), ids = [];
			for (const x of src.supportCard.entries) { if (ids.length === 6) break; const n = c.charactersOfCard(x); if (x.rarity !== 'SSR' || n.some((y) => used.has(y)) || c.umaSharedCharasOf(uma.id, x).length) continue; ids.push(x.id); n.forEach((y) => used.add(y)); }
			B.roster.ops.changeCards(c.sortCardIdsByType(ids));
		});
		await page.waitForTimeout(600);
		await t.three('UmaStar 脚質', '[data-a="style"][data-v="nige"]');
		await t.three('UmaStar 並べ方', '[data-a="view"][data-v="effect"]');
		await t.three('UmaStar カードの行', '[data-a="card"][data-v="2"]');
		await t.three('UmaStar 効果の札', '[data-a="fx"]');
		// スキルの小窓の「取得しない」
		if (await t.tabTo('[data-a="sk"]')) {
			// 押すと小窓が閉じるので、開く→押す を3回。毎回、開いた元のスキルに戻る
			const from = await t.now(), seen = [];
			for (let i = 0; i < 3; i++) { await t.enter(); if (!(await t.tabTo('#pop [data-a="off"]'))) { seen.push('ボタンが無い'); break; } await t.enter(); seen.push(await t.now()); }
			check(seen.length === 3 && seen.every((x) => x && x.is === from.is && x.line), 'UmaStar 取得しない：3回続けて使っても、毎回、元のスキルに戻る', [from, seen]);
		} else check(false, 'UmaStar スキル：Tab で行ける');
		// 未選択の一覧で、続けて選ぶ
		if (await S('.pk-go').count()) {
			await t.tabTo('.pk-go'); await t.enter();
			await t.tabTo('#us-pan [data-a="pkset"]');
			const seen = [];
			for (let i = 0; i < 3; i++) { await t.enter(); seen.push(await t.now()); }
			check(seen.every((x) => x && x.seen && /"k"|"a":"pk/.test(x.is)), 'UmaStar 未選択：選ぶとその行に残る', seen);
		}
		// 名前の最後が「◎」「○」のスキル：名前を選んで Enter → 小窓のボタンで切り替える、を3回
		if (await S('.u-panel [data-a="close"]').count()) { await S('.u-panel [data-a="close"]').first().click(); await page.waitForTimeout(300); }
		const seat = () => page.evaluate(() => { const a = UmaPc.shells.pc.root.activeElement, r = a && a.closest('.u-row'); return r ? { at: [...r.parentElement.querySelectorAll('.u-row')].indexOf(r), id: r.dataset.raw || r.dataset.id, name: a.textContent, line: a.matches(':focus-visible') } : null; });
		if (await t.tabTo('.u-row button:has(.cir)')) {
			const from = await seat(), seen = [];
			for (let i = 0; i < 3; i++) { await t.enter(); if (!(await t.tabTo('#pop [data-a="circr"], #pop [data-a="circf"]'))) { seen.push('ボタンが無い'); break; } await t.enter(); seen.push(await seat()); }
			check(seen.length === 3 && seen.every((x, i) => x && x.line && x.id === from.id && (x.name === from.name) === (i === 1)), 'UmaStar ◎と○：Enter で3回続けて切り替えても、毎回、同じスキルに戻る', [from, seen]);
		} else check(false, 'UmaStar ◎と○のあるスキル：Tab で行ける');
		// マウスで使うときは、選んだ枠の線が出ない
		await S('[data-a="view"][data-v="phase"]').click(); await page.waitForTimeout(400);
		const m = await t.now();
		check(!m || !m.line, 'UmaStar マウスで押したときは、枠の線が出ない', m);
		await t.done('UmaStar');
	}
	if (!only || only === 'exam') {
		const t = await open('exam.html');
		const n = await t.page.evaluate(() => UmaPc.shells.pc.root.querySelectorAll('.pick button, .pick input').length);
		check(n > 1, 'UmaExam の画面の種類が並ぶ', n);
		await t.three('UmaExam 画面の種類', '.pick button:nth-of-type(2), .pick input:not(:checked)', 'label');
		await t.three('UmaExam 上の「対象スキルと画像」', '.steps button', 'label');
		await t.done('UmaExam');
	}
	if (!only || only === 'deck') {
		const t = await open('deck-alpha.html', async (page) => {
			await page.goto(server.base + '/deck-alpha.html'); await page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc);
			await page.addScriptTag({ url: server.base + '/tests/visual/deck-alpha-mock.js' });
			await page.evaluate(async () => { const d = window.__deckAlphaMock.makeMock(12, 7); DeckAlpha.archiveEnded(d); await DeckAlpha.store.replaceAll(d); });
		});
		await t.page.waitForTimeout(800);
		await t.three('Deck 1列', '[data-a="nb"][data-v="1"]');
		await t.three('Deck 親A', '#d-cands [data-a="abA"]');
		await t.three('Deck 親B', '#d-cands [data-a="abB"]:not([data-v="x"])');
		await t.three('Deck 持ち主の絞り込み', '[data-a="powner"], .d-dd summary', 'label');
		const pair = '[data-a="tab"][data-v="pair"], [data-a="tab"]:last-of-type';
		if (await t.tabTo(pair)) { await t.enter(); await t.three('Deck 2人の組', '[data-a="pairpick"]'); } else check(false, 'Deck 2人の組：Tab で行ける');
		await t.done('Deck');
	}
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); }
clearTimeout(limit);
await browser.close(); await server.close();
console.log(`\nOK ${ok} / NG ${ng}`);
console.log(ng ? '=== 総合: NG ===' : '=== 総合: OK ===');
process.exit(ng ? 1 : 0);
