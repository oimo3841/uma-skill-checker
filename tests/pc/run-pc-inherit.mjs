// UmaStar の新しい PC版の「継承固有」の6人の検査。使い方: node tests/pc/run-pc-inherit.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る。Deck の「本育成設計」と同じ保存を読み書きするか、ほかの中身が消えないかを見る。
import { closeNews } from './lib/news.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-inherit.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const server = await startServer();
const browser = await chromium.launch();
try {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const errors = [];
	const watch = (p) => { p.on('pageerror', (e) => errors.push(e.stack || String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); };
	const page = await ctx.newPage();
	watch(page);
	const ready = async () => { await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr') && window.DeckAlpha, null, { timeout: 60000 }); await closeNews(page); await page.waitForTimeout(400); };
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await ready();
	const rest = (ms) => page.waitForTimeout(ms || 250);
	const S = (q) => page.locator('#pc-root').locator(q);
	const click = async (q) => { await S(q).first().click(); await rest(); };
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(400); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
	/** Deck の保存の中身（そのまま） */
	const store = () => page.evaluate(async () => { const x = await DeckAlpha.store.load(); return { doc: x.meta.doc || null, parents: x.parents, settings: x.meta.settings || null }; });
	/** 別の画面（Deck）が書いたのと同じように、「デフォルト」の1枠を知らせずに書き換える（古い写しを持ったままにする） */
	const deckWrite = (i, id) => page.evaluate(async ([n, v]) => { const D = DeckAlpha, doc = D.assemble(await D.store.load()); doc.plans.none.slots[n] = v; await D.store.putHead(doc); }, [i, id]);
	const ui = () => page.evaluate(() => {
		const $ = (q) => UmaPc.shell.root.querySelector(q), $$ = (q) => [...UmaPc.shell.root.querySelectorAll(q)], c = UmaPc.bridge.sets.getCurrent(), s = UmaPc.bridge.sets.getSetSummary(), old = document.querySelector('[data-usd-el="set-total-num"]');
		return { who: $$('.uq-slot .uq-who b').map((e) => e.textContent), small: $$('.uq-slot .uq-who small').map((e) => e.textContent), rows: $$('#us-board .u-row[data-key^="f|uq"]').map((e) => [e.querySelector('.nm').textContent, Number(e.querySelector('.p').textContent.replace(/\D/g, ''))]), off: $$('#pop [data-a="uqn"]:disabled').map((e) => e.dataset.v), on: $$('#pop [data-a="uqn"][aria-pressed="true"]').map((e) => e.dataset.v), unique: c.set.inheritedUnique || null, uniqPt: s.uniqPt, total: s.total, old: old ? Number(old.textContent.replace(/\D/g, '')) : null, h: $('#pop').hidden ? 0 : Math.round($('#pop').getBoundingClientRect().height) };
	});
	const pick = async (i, text) => { await click('#pop [data-slot="' + i + '"]'); await S('.uq-pick input').fill(text); await S('.uq-pick [data-cos]').first().click(); await rest(); };
	const open = async () => { await click('[data-a="uq"]'); await rest(300); };
	const close = async () => { await page.keyboard.press('Escape'); await rest(); };

	/* ---- 用意：Deck にほかの中身を置く ---- */
	const data = await page.evaluate(() => {
		const D = DeckAlpha, by = new Map();
		D.D.costumes.forEach((c) => { if (!by.has(c.chara)) by.set(c.chara, []); by.get(c.chara).push(c); });
		const pickOf = (name) => by.get(name)[0];
		const p = [...by.keys()].slice(0, 12).map(pickOf);
		const races = UmaSkillDeckCore.getUpcomingRaces().filter((x) => x.selectable !== false).map((r) => r.id);
		const twin = [...by.values()].flat().reduce((m, c) => { const n = D.uniqName(c.id); m.set(n, (m.get(n) || []).concat(c)); return m; }, new Map());
		return { p: p.map((c) => ({ id: c.id, chara: c.chara, title: c.title, uniq: D.uniqName(c.id) })), races, twin: [...twin.values()].find((a) => a.length > 1) || null };
	});
	const q = (c) => c.title;
	await page.evaluate(async ([p, races]) => {
		const D = DeckAlpha;
		await D.store.putParents([{ id: 'p1', no: 1, date: '2027-01-01', uma: p[7].id, owner: 'self', sets: ['r:' + races[1]], skills: {}, genes: {}, gp: [], tags: { style: [] } }]);
		const doc = D.emptyDoc();
		doc.next = 2;
		doc.sets.push(D.newRaceSet(D.RACES.get(races[1])));
		doc.sets[0].skills = { x1: 1 }; doc.sets[0].sends = 1;
		doc.plans.none = { slots: [p[0].id, null, null, p[1].id, null, null], applied: false };
		doc.plans.exam = { slots: p.slice(0, 6).map((c) => c.id), applied: true };
		doc.plans['r:' + races[1]] = { slots: p.slice(6, 12).map((c) => c.id), applied: true };
		await D.store.putHead(doc);
		D.bumpRev();
	}, [data.p, data.races]);
	await page.evaluate(() => { const c = UmaSkillDeckCore; c.outside.setRace(null); UmaPc.bridge.sets.ops.setInheritedUnique('hintLevel', 4); UmaPc.bridge.sets.ops.setInheritedUnique('count', 2); UmaPc.umastar.makeModel(c).poolIds().slice(30, 38).forEach((id) => UmaPc.bridge.sets.ops.addSkill(id)); UmaPc.bridge.sets.ops.commitNameEdit('固有の検査'); });
	await page.reload({ waitUntil: 'load' });
	await ready();

	/* ---- デフォルト：Deck の2人が出る ---- */
	const first = await store();
	await open();
	let u = await ui();
	check(u.who[0] === data.p[0].chara && u.who[3] === data.p[1].chara && u.who.filter((x) => x === '衣装を選ぶ').length === 4, 'Deck の「デフォルト」の本育成設計の6人が出る', u.who);
	check(u.rows.length === 2 + 0 && u.rows[0][0] === `${data.p[0].uniq}（継承固有）Lv4` && u.unique.count === 2 && u.unique.hintLevel === 4, '一覧は固有の名前で1行ずつ。ヒントLvと種類は変わらない', u);
	check(JSON.stringify(await store()) === JSON.stringify(first), '開いただけでは何も書かない');

	/* ---- 3人目：種類が上がる ---- */
	await pick(1, q(data.p[2]));
	u = await ui();
	let after = await store();
	check(after.doc.plans.none.slots[1] === data.p[2].id && after.doc.plans.none.slots[0] === data.p[0].id && after.doc.plans.none.slots[3] === data.p[1].id, '選んだ人が「デフォルト」に入り、前の2人は残る', after.doc.plans.none);
	check(JSON.stringify([after.doc.plans.exam, after.doc.plans['r:' + data.races[1]], after.doc.sets, after.parents, after.settings]) === JSON.stringify([first.doc.plans.exam, first.doc.plans['r:' + data.races[1]], first.doc.sets, first.parents, first.settings]), 'ほかの本育成設計・セット・親・設定は変わらない');
	check(u.unique.count === 3 && u.unique.hintLevel === 4 && String(u.off) === '2' && String(u.on) === '3', '指定が種類の数より多いと上がり、少ない数は押せない。ヒントLvは残る', u);
	check(u.rows.length === 3 && u.uniqPt === u.rows.reduce((s, r) => s + r[1], 0) && u.total === u.old, '行のPtの合計は継承固有のPtと同じ。合計は今の画面と同じ', [u.rows, u.uniqPt, u.total, u.old]);
	await click('#pop [data-a="uqn"][data-v="6"]');
	u = await ui();
	check(u.rows.length === 4 && u.rows[3][0] === '継承固有 3種 Lv4' && u.rows[3][1] === u.rows[0][1] * 3, '残りは「継承固有 3種」の1行', u.rows);
	await shot('1440-light-pop');

	/* ---- Deck の側で変わった分を、古い写しで消さない ---- */
	await deckWrite(4, data.p[3].id);
	await pick(2, q(data.p[4]));
	after = await store();
	check(after.doc.plans.none.slots[4] === data.p[3].id && after.doc.plans.none.slots[2] === data.p[4].id, '知らせが来ていない Deck の変更が、書いたあとも残る', after.doc.plans.none);
	u = await ui();
	check(u.who[4] === data.p[3].chara, '書いたあと、Deck の変更がここにも出る', u.who);

	/* ---- 別のタブの Deck ---- */
	const deck = await ctx.newPage();
	watch(deck);
	await deck.goto(server.base + '/deck-alpha.html', { waitUntil: 'load' });
	await deck.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelectorAll('.d-pslot').length === 6, null, { timeout: 60000 });
	const deckSix = () => deck.evaluate(() => [...UmaPc.shell.root.querySelectorAll('.d-pslot span')].map((e) => e.textContent));
	let six = await deckSix();
	check(six[0] === data.p[0].chara && six[1] === data.p[2].chara && six[2] === data.p[4].chara, 'Deck の画面に、UmaStar で選んだ人が出る', six);
	await deck.evaluate(async (id) => { const D = DeckAlpha, doc = D.assemble(await D.store.load()); doc.plans.none.slots[5] = id; await D.store.putHead(doc); D.bumpRev(); }, data.p[5].id);
	await rest(800);
	u = await ui();
	check(u.who[5] === data.p[5].chara && !(u.unique && u.unique.count), '別のタブの Deck で選んだ人が、開いている小窓にも出る', u.who);
	await S('#pop [data-x="5"]').click(); await rest(900);
	six = await deckSix();
	check(six[5] === '衣装を選ぶ' && six[0] === data.p[0].chara, 'ここで外すと、開いている Deck の画面でも外れる', six);
	u = await ui();
	check(!(u.unique && u.unique.count), '外しても、種類の数は下げない（6は既定なので保存に出ない）', u.unique);

	/* ---- 同じ固有 ---- */
	{
		await pick(5, data.p[0].title);
		u = await ui();
		check(u.small.includes('＝ 重なり') && u.rows.filter((r) => r[0].startsWith(data.p[0].uniq + '（')).length === 1, '同じ固有は1つに数えて「重なり」と出す', u);
	}
	await close();

	/* ---- セットがまだ無いレース ---- */
	const before = await store();
	await page.evaluate((id) => { const c = UmaSkillDeckCore; c.outside.setRace(c.getUpcomingRaces().find((r) => r.id === id)); }, data.races[0]);
	await rest(500);
	await open();
	u = await ui();
	check(u.who.every((x) => x === '衣装を選ぶ') && u.rows.length === 1, 'Deck にそのレースが無ければ、6人は空', u);
	check(JSON.stringify(await store()) === JSON.stringify(before), '開いただけでは、レースのセットを作らない');
	await pick(0, q(data.p[0]));
	after = await store();
	check(after.doc.sets.some((s) => s.id === 'r:' + data.races[0]) && after.doc.plans['r:' + data.races[0]].slots[0] === data.p[0].id && JSON.stringify(after.doc.plans.none) === JSON.stringify(before.doc.plans.none), '人を選ぶと、そのレースのセットに入る', after.doc.sets.map((s) => s.id));
	await close();

	/* ---- セットがあるレース ---- */
	await page.evaluate((id) => { const c = UmaSkillDeckCore; c.outside.setRace(c.getUpcomingRaces().find((r) => r.id === id)); }, data.races[1]);
	await rest(500);
	await open();
	u = await ui();
	check(u.who.join() === data.p.slice(6, 12).map((c) => c.chara).join(), 'そのレースの Deck の6人が出る', u.who);
	await S('#pop [data-x="0"]').click(); await rest(600);
	after = await store();
	check(after.doc.plans['r:' + data.races[1]].applied === false && JSON.stringify(after.doc.sets.find((s) => s.id === 'r:' + data.races[1])) === JSON.stringify(before.doc.sets.find((s) => s.id === 'r:' + data.races[1])), '6人そろわなくなったら絞り込みは外れ、セットの中身は残る', after.doc.plans);
	await S('#pop [data-slot="0"]').click(); await rest();
	check(await S('.uq-pick [data-cos]').count() > 100, '探す欄は、はじめに全部の衣装を出す');
	await page.keyboard.press('Escape'); await rest();
	check(await S('.uq-pick').count() === 0 && await S('#pop').isVisible(), 'Esc は、探す欄だけを閉じる');
	await S('#pop [data-slot="0"]').click(); await rest(); await S('#pop .pc-pop-head b').click(); await rest();
	check(await S('.uq-pick').count() === 0, '小窓のほかの所を押すと、探す欄は閉じる');
	await S('#pop [data-slot="0"]').click(); await rest(); await S('#pop .pc-pop-head .x').click(); await rest();
	check(await S('.uq-pick').count() === 0 && !(await S('#pop').isVisible()), '小窓を閉じると、探す欄も閉じる');

	/* ---- 幅と明暗 ---- */
	await page.evaluate(() => { UmaSkillDeckCore.outside.setRace(null); });
	const popH = [];
	for (const w of [1200, 1440, 1920]) {
		for (const scheme of ['light', 'dark']) {
			await page.setViewportSize({ width: w, height: w === 1200 ? 760 : w === 1440 ? 900 : 1080 });
			await page.emulateMedia({ colorScheme: scheme });
			await rest(700);
			await open();
			const box = await page.evaluate(() => { const $ = (x) => UmaPc.shell.root.querySelector(x), p = $('#pop').getBoundingClientRect(), s = $('#pop .pc-pop-body'); return { h: Math.round(p.height), in: p.left >= 0 && p.right <= innerWidth + 1 && p.top >= 0 && p.bottom <= innerHeight + 1, over: s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1, page: document.documentElement.scrollWidth > innerWidth }; });
			popH.push(box.h);
			check(box.in && !box.over && !box.page, `${w} ${scheme}：小窓が画面に収まり、中で送らない`, box);
			await shot(w + '-' + scheme + '-pop');
			await S('#pop [data-slot="2"]').click(); await rest(); await S('.uq-pick input').fill('スペシャル');
			const p = await S('.uq-pick').boundingBox();
			check(!!p && p.x >= 0 && p.y >= 0 && p.x + p.width <= w + 1 && p.y + p.height <= page.viewportSize().height + 1, `${w} ${scheme}：探す欄が画面に収まる`, p);
			await shot(w + '-' + scheme + '-pick');
			await close(); await close();
			await shot(w + '-' + scheme + '-list');
		}
	}
	console.log('小窓の高さ: ' + popH.join(', '));
	await page.emulateMedia({ colorScheme: 'light' });

	/* ---- 前の Deck の画面（新しい画面を使わない端末）で開く ---- */
	const oldCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	const state = await store();
	const old = await oldCtx.newPage();
	watch(old);
	await old.goto(server.base + '/deck-alpha.html', { waitUntil: 'load' });
	await old.waitForFunction(() => window.__deckAlpha, null, { timeout: 60000 });
	await old.evaluate(async (st) => { const D = window.DeckAlpha; await D.store.putParents(st.parents); await D.store.putMeta('doc', st.doc); }, state);
	await old.reload({ waitUntil: 'load' });
	await old.waitForFunction(() => window.__deckAlpha, null, { timeout: 60000 });
	const o = await old.evaluate(() => ({ slots: window.__deckAlpha.S.doc.plans.none.slots, parents: window.__deckAlpha.S.doc.parents.length, sets: window.__deckAlpha.S.doc.sets.length }));
	check(JSON.stringify(o.slots) === JSON.stringify(state.doc.plans.none.slots) && o.parents === 1 && o.sets === state.doc.sets.length, '前の Deck の画面でも、同じ6人・親・セットが読める', o);
	await oldCtx.close();
	check(errors.length === 0, 'コンソールのエラー0', errors.slice(0, 5));
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); } finally { await browser.close(); if (server.close) await server.close(); if (lock.release) lock.release(); }
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
