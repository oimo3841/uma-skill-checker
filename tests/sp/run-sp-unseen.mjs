// 今の収録データや今の端末では出ない状態を作り物で作り、スマホ版の UmaStar で確かめる（T478 の続き）。
// 使い方: node tests/sp/run-sp-unseen.mjs [--shots=出力フォルダ]
// 静止画は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const dir = 'test-images/2026-09-15_5';
if (!fs.existsSync(dir)) { console.error('画像が無いので検査できません: ' + dir); process.exit(3); }
const IMAGES = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort().map((f) => dir + '/' + f);
const lock = acquireLock('tests/sp/run-sp-unseen.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 600))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（6分）'); process.exit(1); }, 6 * 60 * 1000);
const errors = [];
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

const open = async (prepare, context) => {
	const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light', deviceScaleFactor: 2 }, context));
	await ctx.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); } });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	// わざと読み込みを失敗させる回があるので、通信の失敗の行は数えない
	page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
	if (prepare) await prepare(page);
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await closeNews(page);
	await page.waitForTimeout(800);
	const rest = (ms) => page.waitForTimeout(ms || 300);
	const S = (q) => page.locator('#sp-root').locator(q);
	return {
		ctx, page, rest, S,
		click: async (q) => { await S(q).first().click({ timeout: 8000 }); await rest(); },
		back: async () => { await page.goBack(); await rest(600); },
		popText: () => S('#pop').innerText(),
		shot: async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(350); await page.screenshot({ path: path.join(shots, name + '.png') }); } },
		close: () => ctx.close()
	};
};
const rewrite = (p, name, fn) => p.route('**/data/' + name + '*', async (r) => { const d = await (await r.fetch()).json(); fn(d); await r.fulfill({ json: d }); });
/** 注意の小窓の文（無ければ空） */
const note = async (o) => { if (!(await o.S('.us-tl [data-a="note"]').count())) return ''; await o.click('.us-tl [data-a="note"]'); const t = await o.popText(); return t; };

try {
	/* ---- 知らせ：イベントスキル未収録・ヒントLv が不明 ---- */
	let noEvent = null, noLevel = [];
	let o = await open(async (p) => {
		await rewrite(p, 'support-card-event-skills.json', (d) => {
			const L = d.entries.filter((e) => e.status === 'done' && (e.chain || []).length === 1 && e.chain[0].choices.length === 1 && (e.chain[0].choices[0].skills || []).length === 1);
			noEvent = L[0].cardId; L[0].status = 'pending'; delete L[0].chain;
			noLevel = L.slice(1).map((e) => { e.chain[0].choices[0].skills[0].hintLevel = null; return e.cardId; });
		});
	});
	const found = await o.page.evaluate((x) => {
		const R = UmaPc.bridge.roster.ops; R.setFilter('style', '');
		for (const id of x[1]) {
			R.changeCards([x[0], id, null, null, null, null]);
			const X = UmaSkillDeckCore.screen, i = X.rosterPtInputsOf(UmaPc.bridge.roster.getRoster()), d = X.skillPtData;
			if (i.sources.length && X.computeRosterPt({ sources: i.sources, rules: d.rules, skillPt: d.skillPt, stepUp: d.stepUp, statusId: i.settings.status, umaHintLevel: i.settings.umaHintLevel, offSkillIds: i.offIds }).unknownLevelSkillIds.length) return id;
		}
		return null;
	}, [noEvent, noLevel]);
	await o.rest(800);
	let t = await note(o);
	check(/イベントスキル未収録/.test(t), '本27：イベントスキルが未収録のカードがあると「注意」に出る', [noEvent, t.slice(0, 200)]);
	check(!!found && /ヒントLvが不明なスキル\d+種は Lv0 として計算しています/.test(t), '本26：ヒントLv が不明なスキルがあると「注意」に出る', [found, t.slice(0, 300)]);
	await o.shot('390-notice');
	await o.close();

	/* ---- 知らせ：Pt のデータ・下位のデータ・収録データに無いカード ---- */
	o = await open((p) => p.route('**/data/skill-pt-rules.json*', (r) => r.abort()));
	const board = await o.page.evaluate(() => UmaPc.shells.sp.root.querySelector('.pc').innerText);
	t = await note(o);
	check(/Pt のデータを読み込めませんでした/.test(board + t), '本28：Pt のデータが読めないと知らせが出る', [t, board.slice(0, 200)]);
	await o.shot('390-notice-pt');
	await o.close();

	let drop = '';
	o = await open(async (p) => { await rewrite(p, 'support-cards.json', (d) => { d.entries = d.entries.filter((e) => e.id !== drop); }); });
	drop = await o.page.evaluate(() => { const x = UmaSkillDeckCore.getTrainingSources().supportCard.entries.filter((e) => e.rarity === 'SSR').pop(); UmaPc.bridge.roster.ops.changeCards([x.id, null, null, null, null, null]); return x.id; });
	await o.rest(800);
	await o.page.reload({ waitUntil: 'load' });
	await o.page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await closeNews(o.page);
	await o.rest(900);
	t = await note(o);
	check(/読み込めないものがあります/.test(t), '本28：収録データに無いカードがあると知らせが出る', t.slice(0, 200));
	await o.close();

	/* ---- 進化：2つまでと、選べない理由 ---- */
	o = await open();
	const uma = await o.page.evaluate(() => {
		const c = UmaSkillDeckCore, X = c.screen, B = UmaPc.bridge, src = c.getTrainingSources(), L = src.trainingUmamusume.entries;
		c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
		B.roster.ops.setFilter('style', 'senko');
		const u = L.find((x) => { const r = Object.assign({}, B.roster.getRoster(), { umaId: x.id }), p = X.visiblePartOf(r, X.rosterSkillResultOf(r)).evoPlan; return p && p.a.some((e) => e.choice !== 'invalid' && e.targets.some((t) => { if (t.fit !== 'no') return false; const m = c.getEvolutionNgMarks(t.id, c.outside.resolvedFilterOf(r), c.outside.raceOf(r)); return m && ((m.descRanges || []).length || (m.appended || []).length); })); });
		if (u) B.roster.ops.setUma(u.id);
		// シナリオの進化の候補が3つ以上になるサポカを足していく
		const ids = [], used = new Set();
		const count = (x) => { const r = Object.assign({}, B.roster.getRoster(), { cardIds: ids.concat(x.id) }), p = X.visiblePartOf(r, X.rosterSkillResultOf(r)).evoPlan; return p ? p.b.entries.filter((e) => e.choice !== 'invalid' && e.targets.some((t) => t.fit !== 'no')).length : 0; };
		const cards = src.supportCard.entries.filter((x) => x.rarity === 'SSR' && !(u && c.umaSharedCharasOf(u.id, x).length));
		for (let n = 1; n <= 6; n++) { const x = cards.find((y) => !ids.includes(y.id) && !c.charactersOfCard(y).some((m) => used.has(m)) && count(y) >= n); if (x) { ids.push(x.id); c.charactersOfCard(x).forEach((m) => used.add(m)); } }
		B.roster.ops.changeCards(c.sortCardIdsByType(ids));
		return u ? u.id : null;
	});
	await o.rest(900);
	await o.click('[data-a="evo"]');
	await o.rest(800);
	const ev = await o.page.evaluate(() => { const ro = UmaPc.bridge.roster.getRoster(), X = UmaSkillDeckCore.screen, p = X.visiblePartOf(ro, X.rosterSkillResultOf(ro)).evoPlan, B = p.b.entries.filter((e) => e.choice !== 'invalid' && e.targets.some((t) => t.fit !== 'no')); return { n: B.length, on: B.filter((e) => e.choice !== 'none').length }; });
	const off = await o.S('#us-pan [data-a="evb"][disabled]').count();
	check(ev.n > 2 && ev.on === 2 && off === ev.n - 2 && /選択 2／2/.test(await o.popText()), '本17：シナリオの進化は2つまで（3つ目は押せない）', [ev, off]);
	const why = await o.S('#us-pan .pk[disabled] .ng').allInnerTexts();
	check(!!uma && why.length > 0, '本18：選べない衣装の進化に、合わない条件の字が出る', [uma, why]);
	await o.shot('390-evo-limit');
	await o.back();

	/* ---- スキル名の長押しで内容（イベントの選択肢の中） ---- */
	await o.click('.us-tl [data-a="pick"]');
	await o.rest(800);
	const name = o.S('#us-pan [data-a="pkset"] [data-sk]').first();
	check(await name.count() > 0, '選択肢の中のスキル名に内容がつながっている');
	await name.scrollIntoViewIfNeeded();
	const box = await name.boundingBox();
	const cdp = await o.ctx.newCDPSession(o.page);
	const pt = [{ x: box.x + Math.min(20, box.width / 2), y: box.y + box.height / 2 }];
	const chosen = () => o.S('#us-pan [data-a="pkset"][aria-checked="true"], #us-pan .pkb.shut').count();
	const c0 = await chosen();
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
	await o.rest(700);
	const held = await o.page.evaluate(() => { const e = UmaPc.shells.sp.root.querySelector('.u-tip'); if (!e || e.hidden) return ''; const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && b.width > 40 ? e.innerText : 'はみ出し'; });
	await o.shot('390-longpress');
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await o.rest(600);
	check(held.length > 4 && held !== 'はみ出し' && await chosen() === c0, '長押しで内容が出て、選ばれない', [held, c0, await chosen()]);
	await name.tap();
	await o.rest(700);
	check(await chosen() > c0, '短く押すと、今までどおり選ばれる', [c0, await chosen()]);
	await o.back();

	/* ---- デバフの名前の色 ---- */
	await o.click('[data-a="step"][data-v="2"]');
	const debuff = await o.page.evaluate(() => {
		const c = UmaSkillDeckCore, X = c.screen;
		const s = c.taggedSkillPool().find((x) => { const p = X.skillPtData.skillPt.get(x.id); return p && p.rarity === 'white' && !/[◎×]$/.test(x.name) && c.getSkillDeckTags && (c.getSkillDeckTags(x.id).effect || []).includes('debuff'); })
			|| c.taggedSkillPool().find((x) => ((x.tags || {}).effect || []).includes('debuff'));
		return s ? s.name : null;
	});
	await o.click('[data-a="add"]');
	await o.rest(1200);
	await o.click('#us-pan [data-a="cax"][data-v="effect"]');
	await o.click('#us-pan [data-a="cfo"][data-v="debuff"]');
	await o.rest(600);
	const colors = await o.page.evaluate(() => { const r = UmaPc.shells.sp.root, c = (e) => (e ? getComputedStyle(e).color : null); const d = r.querySelector('#us-pan [data-sk].t-debuff'); const plain = [...r.querySelectorAll('.us-q .nm b, #us-pan .onm')].find((e) => !e.closest('.t-heal,.t-passive,.t-debuff')); const host = r.querySelector('.pc'); const i = host.appendChild(document.createElement('i')); i.style.color = 'var(--sp-name-debuff)'; const want = c(i); i.remove(); return { debuff: c(d), want: want, text: d && d.textContent }; });
	check(colors.debuff !== null && colors.debuff === colors.want, 'デバフの名前に色が付く', [debuff, colors]);
	await o.shot('390-debuff');
	await o.back();

	/* ---- 画像を1枚ずつ外す・開発用ログ・共有 ---- */
	await o.close();
	o = await open((p) => p.addInitScript(() => {
		window.__shared = [];
		Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: (d) => !!(d && d.files && d.files.length) });
		Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: (d) => { window.__shared.push(d.files.map((f) => [f.name, f.type, f.size])); return Promise.resolve(); } });
	}), { userAgent: IPHONE });
	await o.click('[data-a="step"][data-v="3"]');
	await o.S('.spi').waitFor();
	const [ch] = await Promise.all([o.page.waitForEvent('filechooser'), o.S('.spi .slot[data-slot="0"]').click()]);
	await ch.setFiles(IMAGES);
	await o.rest(900);
	const names = () => o.page.evaluate(() => persons[0].files.map((f) => f.name));
	const n0 = await names();
	await o.click('.spi .slot[data-slot="0"] .thumbs');
	check(await o.S('#pop .imgl figure').count() === n0.length, '画02：小さい画を押すと、その人の画像が全部出る', [n0.length, await o.S('#pop .imgl figure').count()]);
	await o.shot('390-images');
	await o.click('#pop .imgl .u-btn');
	const n1 = await names();
	check(n1.length === n0.length - 1 && !n1.includes(n0[0]), '画02：×で1枚だけ外れる', [n0, n1]);
	await o.back();

	await o.S('.spi-adv .spi-link').click();
	await o.rest();
	await o.S('.spi-adv label:has-text("開発用ログ出力")').click();
	await o.rest();
	// 結合だけ（OCR しない）
	await o.S('[data-run="only"]').click();
	await o.page.waitForTimeout(1500);
	await o.page.waitForFunction(() => !busyBtnId && !stitchInProgress, null, { timeout: 240000, polling: 300 });
	await o.rest(1500);
	check(await o.S('.spi-res .spi-pic img').count() > 0, '「結合だけ」で結合画像が出る');
	if (await o.S('#pop').isVisible()) await o.back();
	await o.S('[data-run="stitch"]').click();
	await o.page.waitForTimeout(1500);
	await o.page.waitForFunction(() => !busyBtnId && !stitchInProgress, null, { timeout: 240000, polling: 300 });
	await o.rest(1500);
	await o.S('.spi-res button:text-is("PNGをダウンロード")').click();
	await o.rest(900);
	const shared = await o.page.evaluate(() => window.__shared);
	check(shared.length === 1 && shared[0].length === 1 && /\.png$/.test(shared[0][0][0]) && shared[0][0][1] === 'image/png' && shared[0][0][2] > 1000, '結06：iPhone の端末名では「PNGをダウンロード」で、画像つきの共有が呼ばれる', shared);
	if (await o.S('#pop').isVisible()) await o.back();
	const log = o.page.locator('#dev-wrap button:has-text("ログをコピー")');
	if (!(await log.isVisible())) { await o.S('.spi-adv .spi-link').click(); await o.rest(); }
	await log.scrollIntoViewIfNeeded().catch(() => {});
	const dev = await o.page.evaluate(() => document.getElementById('dev-log').textContent.length);
	check(await log.isVisible() && dev > 100, '画10：開発用ログと「ログをコピー」が出る', dev);
	await o.shot('390-devlog');
	await o.close();

	check(errors.length === 0, '画面のエラーが0件', errors.slice(0, 3));
} catch (e) {
	check(false, '検査の途中で例外', String(e && e.stack || e));
	if (errors.length) console.log('画面のエラー: ' + errors.slice(0, 3).join(' / ').slice(0, 900));
} finally {
	clearTimeout(limit);
	await browser.close();
	server.close && server.close();
	lock.release && lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exit(ng === 0 ? 0 : 1);
