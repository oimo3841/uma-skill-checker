// PC版の「選ぶ欄」を開いた一覧と、ボタンの下に開く小窓の検査。使い方: node tests/pc/run-pc-select.mjs [--wait]
// 画を残すときは、環境変数 UMA_SHOTS に置き場を渡す。画面の検査と同じロックを取る（--wait を付けると、空くまで待つ）。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const SHOTS = process.env.UMA_SHOTS || '';
let lock = acquireLock('tests/pc/run-pc-select.mjs');
for (let i = 0; !lock.ok && process.argv.includes('--wait') && i < 1400; i++) { await new Promise((r) => setTimeout(r, 5000)); lock = acquireLock('tests/pc/run-pc-select.mjs'); }
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }

let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };

const seed = async () => {
	const K = window.DeckAlpha, D = K.D;
	const skills = Object.fromEntries(D.skills.slice(0, 60).map((s) => [s.id, 1]));
	const doc = K.emptyDoc();
	doc.none = { id: 'none', kind: 'none', skills: skills, sends: 1 };
	const cos = D.costumes.map((c) => c.id);
	const person = (u) => ({ uma: u, blue: ['speed', 3], red: ['medium', 2], green: 1, skills: {}, genes: {} });
	doc.parents = Array.from({ length: 6 }, (_, i) => Object.assign({ id: 'p' + i, no: i + 1, date: '2026-12-0' + (1 + i), owner: i % 3 ? 'self' : 'friend', tags: { style: [] }, sets: [] }, person(cos[i * 3]), { gp: [person(cos[20 + i]), person(cos[30 + i])] }));
	doc.next = 30;
	await K.store.replaceAll(doc);
};

const server = await startServer();
const browser = await chromium.launch();
/* 開いている一覧（または小窓）の場所と、後ろの部品 */
const state = () => {
	const sh = document.getElementById('pc-root').shadowRoot, list = sh.querySelector('.u-list'), pop = sh.querySelector('#pop');
	const box = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
	const a = sh.activeElement;
	return {
		list: list ? Object.assign(box(list), { options: [...list.children].map((o) => o.textContent), selected: [...list.children].findIndex((o) => o.getAttribute('aria-selected') === 'true'), at: [...list.children].findIndex((o) => o.classList.contains('at')), focused: a === list }) : null,
		pop: pop.hidden ? null : Object.assign(box(pop), { drop: pop.classList.contains('drop'), ov: getComputedStyle(sh.querySelector('#ov')).backgroundColor }),
		active: a ? a.tagName + ' ' + (a.dataset.c || a.dataset.a || '') : '', vw: document.documentElement.clientWidth, vh: innerHeight
	};
};
const rect = (page, sel) => page.evaluate((s) => { const r = document.getElementById('pc-root').shadowRoot.querySelector(s).getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; }, sel);

async function openPage(file, width, scheme, errors) {
	const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/deck-alpha.html');
	await page.waitForFunction(() => window.__deckAlpha, null, { timeout: 150000 });
	await page.evaluate(seed);
	await page.evaluate(() => localStorage.setItem('uma-pc:trial', 'on'));
	await page.evaluate(() => localStorage.setItem('uma-tools-ui', 'new'));
	if (file === 'deck-alpha.html') await page.reload(); else await page.goto(server.base + '/' + file);
	await page.waitForFunction(file === 'deck-alpha.html' ? () => window.UmaPc?.deck?.T?.ready : () => document.getElementById('pc-root')?.shadowRoot.querySelector('select[data-c="sort"]'), null, { timeout: 150000 });
	await page.waitForTimeout(700);
	await closeNews(page);
	return { ctx, page };
}
const shot = (page, name) => (SHOTS ? page.screenshot({ path: SHOTS + '/' + name + '.png' }) : null);
const fits = (b, s) => b.l >= 0 && b.t >= 0 && b.r <= s.vw && b.b <= s.vh;

try {
	for (const width of [1440, 1200]) for (const scheme of ['light', 'dark']) {
		const errors = [], at = width + ' ' + scheme, tag = width + '-' + scheme;
		const { ctx, page } = await openPage('deck-alpha.html', width, scheme, errors);

		/* レース/周回セット */
		await page.locator('[data-a="sets"]').click();
		let s = await page.evaluate(state), b = await rect(page, '[data-a="sets"]');
		check(s.pop?.drop === true && s.pop.l === b.l && s.pop.t === b.b + 4 && fits(s.pop, s), at + '：セットの小窓はボタンのすぐ下（左をそろえる）で、画面からはみ出さない', { pop: s.pop, button: b });
		check(s.pop?.ov === 'rgba(0, 0, 0, 0)', at + '：地を暗くしない', s.pop?.ov);
		await shot(page, 'sets-' + tag);
		await page.mouse.click(width - 20, 700);
		check((await page.evaluate(state)).pop === null, at + '：外を押すと閉じる');
		await page.locator('[data-a="sets"]').click();
		await page.keyboard.press('Escape');
		check((await page.evaluate(state)).pop === null, at + '：Esc で閉じる');
		/* いちばん下の物を選んで開き直すと、見える位置まで送られている */
		await page.evaluate(() => { const T = UmaPc.deck.T, r = T.K.activeRaces().at(-1); T.addRaceSet(r.id); T.pickSet('r:' + r.id); });
		await page.locator('[data-a="sets"]').click();
		const seen = await page.evaluate(() => { const sh = document.getElementById('pc-root').shadowRoot, on = sh.querySelector('#pop .ropt.on').getBoundingClientRect(), body = sh.querySelector('#pop .pc-pop-body').getBoundingClientRect(); return { on: [on.top, on.bottom], body: [body.top, body.bottom] }; });
		check(seen.on[0] >= seen.body[0] - 1 && seen.on[1] <= seen.body[1] + 1, at + '：いま選んでいるセットが見える位置で開く', seen);
		await page.keyboard.press('Escape');

		/* 数え方 */
		await page.locator('[data-a="count"]').click();
		s = await page.evaluate(state); b = await rect(page, '[data-a="count"]');
		check(s.pop?.drop === true && s.pop.t === b.b + 4 && fits(s.pop, s), at + '：数え方はボタンのすぐ下に開く', { pop: s.pop, button: b });
		await shot(page, 'count-' + tag);
		await page.keyboard.press('Escape');

		/* 親の並び（選ぶ欄） */
		const sel = page.locator('select[data-c="cs"]');
		await sel.click();
		s = await page.evaluate(state); b = await rect(page, 'select[data-c="cs"]');
		check(!!s.list && s.list.l === b.l && s.list.t === b.b + 2 && fits(s.list, s) && s.list.focused, at + '：並びの一覧は欄のすぐ下に開く', { list: s.list, button: b });
		check(s.list?.selected === 0 && s.list.at === 0 && s.list.options.length === 3 && s.list.options.every((t) => t.startsWith('親：')), at + '：選択肢の文と、選んでいる行', s.list);
		await shot(page, 'sort-' + tag);
		const before = await page.evaluate(() => UmaPc.deck.T.c.S.cs);
		await page.mouse.wheel(0, 400);
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Escape');
		s = await page.evaluate(state);
		check(s.list === null && s.active === 'SELECT cs' && await page.evaluate(() => UmaPc.deck.T.c.S.cs) === before, at + '：Esc は選ばずに閉じて、欄へ戻る', s);
		await page.keyboard.press('Enter');
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Enter');
		await page.waitForTimeout(150);
		s = await page.evaluate(state);
		const after = await page.evaluate(() => [UmaPc.deck.T.c.S.cs, document.getElementById('pc-root').shadowRoot.querySelector('select[data-c="cs"]').selectedIndex]);
		check(s.list === null && after[0] !== before && after[1] === 1 && s.active === 'SELECT cs', at + '：キーボードで選ぶと並びが替わり、欄に残る', { after, active: s.active });
		await sel.click();
		await page.mouse.click(width - 20, 700);
		check((await page.evaluate(state)).list === null, at + '：外を押すと一覧が閉じる');
		await sel.click();
		await page.locator('.u-list [role="option"]').nth(2).click();
		check(await page.evaluate(() => UmaPc.deck.T.c.S.cs) === await sel.inputValue() && await sel.evaluate((e) => e.selectedIndex) === 2, at + '：押して選ぶ');
		await page.locator('select[data-c="rs"]').click();
		s = await page.evaluate(state);
		check(!!s.list && fits(s.list, s), at + '：スキルの並びの一覧', s.list);
		await shot(page, 'skillsort-' + tag);
		await page.keyboard.press('Tab');
		s = await page.evaluate(state);
		check(s.list === null && s.active !== 'SELECT rs', at + '：Tab で閉じて次へ移る', s.active);

		/* 絞り込みの欄 */
		await page.locator('.d-dd[data-dd="距離"] summary').click();
		await page.locator('.d-dd[data-dd="距離"] .d-chip').nth(1).click();
		const dd = await page.evaluate(() => { const d = document.getElementById('pc-root').shadowRoot.querySelector('.d-dd[open]'); if (!d) return null; const r = d.querySelector('div').getBoundingClientRect(); return { open: true, l: r.left, r: r.right, b: r.bottom, vw: document.documentElement.clientWidth, vh: innerHeight, pressed: d.querySelectorAll('[aria-pressed="true"]').length }; });
		check(!!dd && dd.pressed === 1 && dd.r <= dd.vw && dd.b <= dd.vh, at + '：絞り込みの欄は縦の一覧で、画面の中', dd);
		await shot(page, 'dist-' + tag);
		check(errors.length === 0, at + '：Deck のコンソールのエラーが無い', errors.slice(0, 3));
		await ctx.close();

		/* UmaStar の「親」の並び（小さい欄）と、上の行の欄 */
		const errs = [];
		const star = await openPage('special.html', width, scheme, errs);
		for (const q of ['select[data-c="sort"]', 'select.u-topbar-sel']) {
			const el = star.page.locator(q).first();
			if (!await el.isVisible()) continue;
			await el.click();
			const t = await star.page.evaluate(state), r = await el.evaluate((e) => { const x = e.getBoundingClientRect(); return { l: Math.round(x.left), t: Math.round(x.top), b: Math.round(x.bottom) }; });
			check(!!t.list && fits(t.list, t) && (Math.abs(t.list.t - r.b - 2) <= 1 || t.list.b <= r.t), at + '：UmaStar ' + q + ' の一覧', { list: t.list && { l: t.list.l, t: t.list.t, b: t.list.b }, button: r });
			await shot(star.page, (q.includes('sort') ? 'star-sort-' : 'star-top-') + tag);
			await star.page.keyboard.press('Escape');
		}
		check(errs.length === 0, at + '：UmaStar のコンソールのエラーが無い', errs.slice(0, 3));
		await star.ctx.close();
	}
} finally {
	await browser.close();
	server.close();
	lock.release();
}
console.log(ok + ' OK / ' + ng + ' NG');
process.exit(ng ? 1 : 0);
