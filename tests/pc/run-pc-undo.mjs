// UmaStar の新しい画面の「元に戻す」と、金の下位スキルの行の検査。使い方: node tests/pc/run-pc-undo.mjs
// まとめて変わる操作は知らせの「元に戻す」、同じ所を押せば戻る操作は知らせを出さず右上の「元に戻す」で戻る。test:visual と同じロックを取る（同時に1本だけ）。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

/** 画像の編成（東京 芝2400m・先行・6枚）を入れる。サポカは手で入れた形 */
async function setup(page) {
	const info = await page.evaluate(() => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources();
		const race = c.getUpcomingRaces().find((r) => r.id === 'race-0004');
		const uma = src.trainingUmamusume.entries.find((u) => u.title === 'The Changer');
		const titles = ['As if Guided', '天才的ユートピア', '紅蓮を纏いて', 'Time of Departure', '春待月、恵風吹きて', 'いとどめでたき、まつりかな'];
		const cards = titles.map((t) => src.supportCard.entries.find((x) => x.title === t));
		c.outside.setRace(race);
		B.roster.ops.setFilter('style', 'senko');
		B.roster.ops.setUma(uma.id);
		B.roster.ops.changeCards(cards.map((x) => x.id));
		return { race: race && race.name, uma: uma.charaName, cards: cards.map((x) => x && x.charaName) };
	});
	await page.waitForTimeout(1500);
	return info;
}

/** 今の画面の数と、本育成の行 */
function snap(page) {
	return page.evaluate(() => {
		const root = UmaPc.shell.root, B = UmaPc.bridge, s = B.sets.getSetSummary(), r = B.roster.getRoster(), c = UmaSkillDeckCore;
		const rows = [...root.querySelectorAll('#us-board .u-row[data-key^="r|"]')].map((e) => ({ id: e.dataset.id, name: e.querySelector('.nm').textContent, pt: e.querySelector('.p').textContent, off: e.classList.contains('off'), child: (e.querySelector('.ck').textContent || '').includes('└'), w: e.querySelector('.w').textContent }));
		return { total: s.total, roster: s.rosterPt, kinds: s.rosterKinds, head: root.querySelector('.lr1 .lh .x').textContent, notCounted: (root.querySelector('.u-notcounted:not(.alert)') || {}).textContent || '', off: (r.offSkillIds || []).map((i) => c.getSkillName(i)), offIds: r.offSkillIds || [], rows: rows };
	});
}

/** 画面の表（data-a）を押す。ボタンが画面に無い操作も、同じ名前の一時のボタンで同じ働きを呼ぶ */
const press = (page, a, data) => page.evaluate(([a, data]) => {
	const root = UmaPc.shell.root, box = root.querySelector('.pc-body.us, section[data-screen="umastar"]');
	const b = document.createElement('button');
	b.type = 'button';
	b.dataset.a = a;
	Object.assign(b.dataset, data || {});
	box.appendChild(b);
	b.click();
	b.remove();
}, [a, data || {}]);

/** 保存されているもの（日時を除く）と、この画面の好み */
const state = (page) => page.evaluate(() => {
	const strip = (v) => (Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => !/At$|^lastModified$|^exportedAt$/.test(k)).map((k) => [k, strip(v[k])])) : v);
	const out = {};
	for (let i = 0; i < localStorage.length; i++) {
		const k = localStorage.key(i);
		if (!/^uma/i.test(k) || /notice|news|uma-tools-ui|uma-pc:trial|lastTab|last-tab/i.test(k)) continue;
		let v = localStorage.getItem(k);
		try { v = strip(JSON.parse(v)); } catch (e) {}
		if (/^uma-pc:umastar\.par\./.test(k) && v === null) continue;
		out[k] = v;
	}
	const B = UmaPc.bridge, c = B.sets.getCurrent();
	out.screen = strip({ roster: B.roster.getRoster(), set: c.set, options: UmaSkillDeckCore.outside.getOptions ? UmaSkillDeckCore.outside.getOptions() : null });
	delete out.screen.roster.rosterId;
	const u = out['umaSkillDeck:userData'];
	if (u && u.rosters) u.rosters.sort((a, b) => (a.rosterId < b.rosterId ? -1 : 1));
	return JSON.stringify(out);
});
const diff = (a, b) => {
	const x = JSON.parse(a), y = JSON.parse(b), out = [];
	const walk = (p, q, path) => {
		if (JSON.stringify(p) === JSON.stringify(q) || out.length > 4) return;
		if (p && q && typeof p === 'object' && typeof q === 'object') for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) walk(p[k], q[k], path + '.' + k);
		else out.push(path + ': ' + String(JSON.stringify(p)).slice(0, 60) + ' → ' + String(JSON.stringify(q)).slice(0, 60));
	};
	walk(x, y, '');
	return out;
};
async function main(page) {
	await setup(page);
	const wait = (ms) => page.waitForTimeout(ms || 500);
	// 因子周回と親を入れておく
	await page.evaluate(async () => {
		const B = UmaPc.bridge, c = UmaSkillDeckCore, src = c.getTrainingSources();
		const p = await B.sets.ops.getStylePlan();
		B.sets.ops.commitAddPlan('準備', { add: p.sections.flatMap((q) => q.rows.filter((x) => !x.gray).map((x) => x.id)).slice(0, 20) });
		B.sets.ops.setFactorCard(0, src.supportCard.entries.find((x) => x.title === 'As if Guided').id);
		B.sets.ops.commitNameEdit('検査A');
		await UmaDeckSendUI.load();
		const D = DeckAlpha, doc = D.emptyDoc(), plan = B.sets.getCurrent().set.skillIds, umas = src.trainingUmamusume.entries;
		[0, 1].forEach((k) => doc.parents.push({ id: 'p' + (k + 1), uma: umas[k * 5].id, date: '2026-12-01', no: 1, owner: 'self', sets: [], tags: { style: [] }, blue: ['speed', 3], red: ['turf', 2], skills: Object.fromEntries(plan.slice(0, 8 + k).map((x) => [x, 2])), genes: {}, gp: [] }));
		doc.next = 3;
		await D.store.replaceAll(doc);
		UmaPc.shell.refreshAll('show');
	});
	await wait(1500);
	const ids = await page.evaluate(() => {
		const B = UmaPc.bridge, c = UmaSkillDeckCore, src = c.getTrainingSources(), r = B.roster.getRoster(), names = r.cardIds.map((id) => c.screen.findCard(id).charaName);
		const cards = src.supportCard.entries.slice().reverse().filter((x) => x.rarity === 'SSR' && !x.isGroup && !names.includes(x.charaName));
		const uma = src.trainingUmamusume.entries.find((u) => u.title !== 'The Changer' && !names.includes(u.charaName));
		return { a: cards[0].id, b: cards[1].id, uma: uma.id, paste: c.taggedSkillPool().filter((s) => /○$/.test(s.name) && !B.sets.getCurrent().set.skillIds.includes(s.id) && !B.sets.ops.blockedReasonOf(s.id, 'filter')).slice(0, 3).map((s) => s.name).join('\n'), row: r.cardIds.length };
	});
	const look = () => page.evaluate(() => { const t = UmaPc.shell.root.querySelector('#toast'); return { n: UmaSkillDeckCore.undoCount(), toast: t.hidden ? '' : t.textContent, button: !t.hidden && !!t.querySelector('button') }; });
	const hideToast = () => page.evaluate(() => { UmaPc.shell.closePop(); UmaPc.shell.root.querySelector('#toast').hidden = true; });
	/** notice: 知らせに「元に戻す」が出るはず。via: 'toast'（知らせのボタン）・'top'（右上） */
	async function run(name, act, o) {
		await page.waitForTimeout(300);
		await hideToast();
		const s0 = await state(page), u0 = await look();
		await act(); await wait(800);
		const s1 = await state(page), u1 = await look();
		const via = o.notice ? 'toast' : 'top';
		let back = null;
		if (u1.n > u0.n || u1.button) {
			await page.evaluate((v) => UmaPc.shell.root.querySelector(v === 'toast' && UmaPc.shell.root.querySelector('#toast button') ? '#toast button' : '[data-a="undo"]').click(), via);
			await wait(900);
			const s2 = await state(page);
			back = s2 === s0 ? true : diff(s0, s2);
		}
		const ok = s0 !== s1 && back === true && (o.notice ? u1.button : !u1.button);
		if (!ok) ng++;
		console.log(ok ? '[OK]' : '[NG]', name, JSON.stringify({ pushed: u1.n - u0.n, changed: s0 !== s1, toast: u1.toast, button: u1.button, back }));
	}
	const p = (a, d) => () => press(page, a, d);
	const many = { notice: true }, one = { notice: false };
	const need = async (a, d) => { await press(page, a, d); await wait(600); };
	await page.evaluate((a) => UmaPc.bridge.sets.ops.setFactorCard(0, a), ids.a); await wait();
	const skill = await page.evaluate(() => UmaPc.shell.root.querySelector('#us-board .u-row[data-key^="r|"]:not(.off)').dataset.id);
	await run('チェック1つ', p('off', { v: skill }), one);
	await run('指定なし（本育成編成なし）', p('setr', { v: '-' }), one);
	await need('off', { v: skill });
	await run('取得しないを戻す（リセットの小窓）', p('rs1'), many);
	await run('取得しないを戻す（欄の下）', p('offall'), many);
	await run('本育成をリセット', p('rs2'), many);
	await run('因子スキルをリセット', p('rs3'), many);
	await run('因子周回サポカをリセット', p('rs4'), many);
	await run('すべてリセット', p('rsall'), many);
	await run('育成ウマ娘を外す', p('xc', { k: 'uma', v: 0 }), many);
	await run('本育成サポカを外す', p('xc', { k: 'card', v: 0 }), many);
	await run('因子周回サポカを外す', p('xc', { k: 'fcard', v: 0 }), many);
	await run('本育成サポカを入れ替える', async () => { await need('card', { v: 0 }); await press(page, 'setc', { v: ids.b }); }, many);
	await run('因子周回サポカを入れ替える', async () => { await need('fcard', { v: 0 }); await press(page, 'setc', { v: ids.b }); }, many);
	await need('uma');
	await run('育成ウマ娘を入れ替える', () => press(page, 'setu', { v: ids.uma }), many);
	await run('貼り付けで追加', async () => { await need('paste'); await page.evaluate((t) => { UmaPc.shell.root.querySelector('#us-ptx').value = t; }, ids.paste); await need('pastechk'); await press(page, 'pasteok'); }, many);
	await run('親を1人選ぶ', p('ab', { k: 'A', v: 'p1' }), one);
	await run('2人の組を選ぶ', p('pair', { v: 'p1|p2' }), many);
	await need('pair', { v: 'p1|p2' });
	await run('親をリセット', p('clr'), many);
	await run('因子の数え方', p('basis', { v: 'plan' }), one);
	await run('セット名の変更', async () => { await need('rename'); await page.evaluate(() => { const i = UmaPc.shell.root.querySelector('#us-nmi'); i.value = '検査B'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await press(page, 'nmok'); }, one);
	// 複製しても、元のセットの履歴が残るか
	await need('off', { v: skill });
	const n0 = (await look()).n, cur = await page.evaluate(() => UmaPc.bridge.sets.getCurrent().templateId);
	await need('dup');
	const n1 = (await look()).n;
	await need('loads', { v: cur });
	const n2 = (await look()).n;
	console.log(n2 >= n0 ? '[OK]' : '[NG]', '複製して元へ戻る', JSON.stringify({ before: n0, dup: n1, back: n2 }));
	if (n2 < n0) ng++;
	await run('セットの削除', p('del'), many);

	// 金の下位として数えているスキルは、灰色の行に残さない（「取得しない」の印が前から保存されていても）
	const both = () => page.evaluate(() => {
		const rows = [...UmaPc.shell.root.querySelectorAll('#us-board .u-row[data-key^="r|"]')].map((e) => ({ id: e.dataset.id, off: e.classList.contains('off'), child: e.querySelector('.ck').textContent.includes('└') }));
		return { child: rows.filter((r) => r.child).length, gray: rows.filter((r) => r.off).length, both: rows.filter((r) => r.off && rows.some((x) => x.child && x.id === r.id)).length, total: UmaPc.bridge.sets.getSetSummary().total };
	});
	const check = (c, name, detail) => { if (!c) ng++; console.log(c ? '[OK]' : '[NG]', name, JSON.stringify(detail)); };
	const base = await both();
	await page.evaluate(() => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, r = B.roster.getRoster();
		const off = c.screen.rosterSkillResultOf(r).items.map((i) => i.skillId).filter((id) => { const s = c.findSkill(id); return s && c.outside.excludesSkill(s, { extra: ['lowEffect'] }); });
		B.roster.ops.applyMainSet({ cardIds: r.cardIds, eventChoices: r.eventChoices || {}, offSkillIds: off });
		UmaPc.shell.refreshAll('changed');
	});
	await page.waitForTimeout(1200);
	const marked = await both();
	check(base.child > 0 && marked.both === 0, '下位の行と灰色の行が重ならない', { base, marked });
	await page.evaluate(() => { UmaPc.bridge.roster.ops.changeCards([]); });
	await page.waitForTimeout(700);
	const root = page.locator('#pc-root');
	// オススメサポの入口は1つ。開いてから欄の上の切り替えで本育成にする
	await root.locator('[data-a="recs"]').first().click();
	const recTab = root.locator('[data-a="rsw"][data-v="rec"]');
	if (await recTab.count()) await recTab.first().click();
	await root.locator('[data-mr="use"]:not([disabled])').first().waitFor({ timeout: 180000 });
	await root.locator('[data-mr="use"]').first().click();
	await page.waitForTimeout(1500);
	const rec = await both(), notice = await look();
	check(rec.child > 0 && rec.gray === 0, 'オススメサポを入れても灰色の行が出ない', rec);
	check(notice.button, 'オススメサポを入れた知らせに「元に戻す」がある', notice);
}

const lock = acquireLock('tests/pc/run-pc-undo.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ng = 0;
const server = await startServer();
const browser = await chromium.launch();
try {
	const ctx = await browser.newContext({ viewport: { width: 1437, height: 900 } });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await closeNews(page);
	await main(page);
	if (errors.length) { ng++; console.log('[NG] コンソールのエラー', JSON.stringify(errors.slice(0, 5))); }
} finally {
	await browser.close();
	await server.close();
	lock.release();
}
console.log(ng ? 'NG ' + ng + '件' : '総合: OK');
process.exit(ng ? 1 : 0);
