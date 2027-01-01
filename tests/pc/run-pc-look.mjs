// UmaStar の新しい画面の見せ方の検査。使い方: node tests/pc/run-pc-look.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る。行の札・Pt の列・カーソルを当てたときの帯・フレンドの ON/OFF・親が多いときの欄を、2つの幅の明暗で見る。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-look.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
if (shots) fs.mkdirSync(shots, { recursive: true });
const s = await startServer(), b = await chromium.launch(), errors = [];
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c) ok++; else ng++; console.log(`[${c ? 'OK' : 'NG'}] ${name}${c || detail === undefined ? '' : ' … ' + JSON.stringify(detail)}`); };

/** 編成・計画・親 n 人（1人おきにフレンド）を入れた画面。own … 前の画面で選んでいた絞り込み */
async function open({ w = 1440, h = 900, dark = false, n = 6, own = null }) {
	const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light' });
	await c.addInitScript((v) => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); if (v) localStorage.setItem('uma-pc:umastar.own', JSON.stringify(v)); }, own);
	const p = await c.newPage(); p.setDefaultTimeout(15000);
	p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push(String(e)));
	await p.goto(s.base + '/special.html');
	await p.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await p.evaluate(async (n) => {
		if (typeof uiNoticeOpen !== 'undefined' && uiNoticeOpen) closeUiNotice();
		const c = UmaSkillDeckCore, B = UmaPc.bridge, R = B.roster.ops;
		c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]); R.setFilter('style', 'senko'); R.setUma('uma-0016');
		R.changeCards(['card-0573', 'card-0572', 'card-0546', 'card-0535', 'card-0429', 'card-0574']);
		const pl = await B.sets.ops.getStylePlan(); B.sets.ops.commitAddPlan('x', { add: pl.sections.flatMap((q) => q.rows.filter((x) => !x.gray).map((x) => x.id)).slice(0, 26) });
		await UmaDeckSendUI.load();
		const D = DeckAlpha, doc = D.emptyDoc(), plan = B.sets.getCurrent().set.skillIds, umas = c.getTrainingSources().trainingUmamusume.entries, sk = (f) => Object.fromEntries(plan.filter((x, i) => f(i)).map((x, i) => [x, 1 + (i % 3)]));
		for (let k = 0; k < n; k++) doc.parents.push({ id: 'p' + (k + 1), uma: umas[k * 5 % umas.length].id, date: '2026-12-' + String(k % 28 + 1).padStart(2, '0'), no: 1, owner: k % 2 ? 'friend' : 'self', sets: [], tags: { style: [] }, blue: ['speed', 3], red: ['turf', 2], skills: sk((i) => i % (k + 2) === 0), genes: {}, gp: [{ uma: umas[(k * 5 + 1) % umas.length].id, blue: ['power', 2], red: null, skills: sk((i) => i % 5 === k % 5), genes: {} }] });
		doc.next = n + 1; await D.store.replaceAll(doc); UmaPc.shell.refreshAll('show');
	}, n);
	await p.waitForTimeout(1500);
	await p.evaluate(() => { const r = UmaPc.shell.root, x = r.querySelector('#pop:not([hidden]) .x'); if (x) x.click(); r.querySelector('#toast').hidden = true; });
	await p.mouse.move(5, 5); await p.waitForTimeout(400);
	const t = `${w}${dark ? '-dark' : ''}${n > 6 ? '-p' + n : ''}`;
	return { p, c, S: (q) => p.locator('#pc-root').locator(q), rest: (ms = 350) => p.waitForTimeout(ms), shot: (k) => shots && p.screenshot({ path: `${shots}/look-${t}-${k}.png` }), t };
}
try {
	for (const [w, h, dark] of [[1440, 900, false], [1440, 900, true], [1920, 1080, false], [1920, 1080, true]]) {
		const { p, c, S, rest, shot, t } = await open({ w, h, dark });
		await shot('main');
		const m = await p.evaluate(() => {
			const o = { pt: new Set(), cut: [], chips: [], none: [] };
			UmaPc.shell.root.querySelectorAll('#us-board .u-row').forEach((e) => {
				const P = e.querySelector('.p'), n = e.querySelector('.nm'), i = n.querySelector('span'), k = (e.dataset.m || '').split(' ').filter(Boolean);
				o.pt.add((e.getBoundingClientRect().right - P.getBoundingClientRect().right).toFixed(1));
				if (i.getBoundingClientRect().width > n.clientWidth + 1 || P.scrollWidth > P.clientWidth + 1) o.cut.push(i.textContent);
				e.querySelectorAll('.lc,.lv0').forEach((x) => o.chips.push(x.textContent));
				if (!e.classList.contains('fa') && !e.querySelector('.w').children.length && !e.querySelector('.ck').textContent.includes('└') && k.join() !== '0') o.none.push(i.textContent);
			});
			return { ...o, pt: [...o.pt], band: [...UmaPc.shell.root.querySelectorAll('#us-board svg.cs text')].map((x) => x.textContent).join(), wide: document.documentElement.scrollWidth - innerWidth };
		});
		check(m.pt.length === 1, t + '：Pt の右端が、全部の行で同じ', m.pt);
		check(!m.cut.length && m.wide <= 0, t + '：名前と Pt が切れず、横にはみ出さない', [m.cut, m.wide]);
		check(!m.none.length, t + '：入手元の印が無い行は、育成ウマ娘だけのものと下位のスキルだけ', m.none);
		check(m.chips.includes('コ') && !m.chips.includes('角') && /1角/.test(m.band), t + '：行の札は「コ」、コースの帯は「1角」', [m.chips, m.band]);
		await S('#us-board .u-row[data-loc="c"] .nm').last().hover(); await rest(400); await shot('hover');
		const q = await p.evaluate(() => {
			const r = UmaPc.shell.root, e = r.querySelector('#us-tip'), B = e.getBoundingClientRect(), hit = (a) => a.left < B.right && a.right > B.left && a.top < B.bottom && a.bottom > B.top;
			return { on: !e.hidden, over: hit(r.querySelector('#us-board .u-row:hover').getBoundingClientRect()) || [...r.querySelectorAll('#us-board svg.cs')].some((x) => hit(x.getBoundingClientRect())), dim: !!r.querySelector('#us-board .cols.part'), here: r.querySelectorAll('.cs-s.here').length, all: r.querySelectorAll('.cs-s').length };
		});
		check(q.on && !q.over && q.dim && q.here > 0 && q.here < q.all, t + '：当てると小窓が横に出て、コースの帯は効かない所だけ薄い', q);
		await p.mouse.move(5, 5); await rest();
		check(await p.evaluate(() => { const r = UmaPc.shell.root; return r.querySelector('#us-tip').hidden && !r.querySelector('.part,.here'); }), t + '：離れると、小窓も帯も元に戻る');
		await S('[data-a=pick]').first().click(); await rest(); await shot('pick');
		const over = await p.evaluate(() => [...UmaPc.shell.root.querySelectorAll('.u-panelbody .pk-s')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText));
		check(!over.length, t + '：選択肢の行がはみ出さない', over);
		if (w === 1440 && !dark) {
			await S('.u-panelhead .x').click(); await rest();
			const sw = S('#us-sh [data-a=fr]'), count = () => S('.u-parent').count();
			check(await count() === 6 && await S('.u-parent .own').count() === 3, 'はじめは全員。印はフレンドの親だけ');
			await sw.click(); await rest();
			check(await count() === 3 && await S('.u-parent .own').count() === 0 && await p.evaluate(() => UmaPc.shell.root.activeElement.dataset.a) === 'fr', 'フレンドを OFF にすると自分の親だけ。キーボードの位置も残る');
			await S('[data-a=heat]').click(); await rest();
			check(await S('.u-heat thead th').count() === 5, '親の表も、同じ絞り込み', await S('.u-heat thead th').count());
			await S('.u-dialog .x').click(); await rest(); await sw.click(); await rest();
			check(await count() === 6, 'ON に戻すと全員');
			await p.evaluate(() => { UmaPc.shell.root.querySelector('.us[data-uma]').dataset.uma = 'navy'; UmaPc.shell.refreshAll('show'); }); await rest(600); await shot('alt');
			const alt = await p.evaluate(() => { const r = UmaPc.shell.root; return [r.querySelectorAll('#us-board .fm').length === 0, getComputedStyle(r.querySelector('.u-card.k0 .n')).backgroundColor]; });
			check(alt[0] && alt[1] === 'rgb(21, 32, 59)', '選びを変えると、名札が紺になる。ふだんの並びの行に由来の印は出ない', alt);
		}
		await c.close();
	}
	for (const [own, on] of [['self', 'false'], ['friend', 'true'], ['all', 'true']]) { const { c, S } = await open({ own }); check(await S('#us-sh [data-a=fr]').getAttribute('aria-checked') === on, `前の絞り込み「${own}」からの引き継ぎ`); await c.close(); }
	const { p, S, rest, shot } = await open({ n: 26 }); await shot('main');
	const L = await p.evaluate(() => { const e = UmaPc.shell.root.querySelector('.u-parents'); return { n: e.children.length, scroll: e.scrollWidth > e.clientWidth, cut: [...e.querySelectorAll('.nn')].filter((x) => x.lastChild.getBoundingClientRect().right > x.getBoundingClientRect().right + 1).length, wide: document.documentElement.scrollWidth - innerWidth }; });
	check(L.n === 26 && L.scroll && !L.cut && L.wide <= 0, '親が26人：欄の中だけを横に送り、名前が切れない', L);
	await S('#us-sh [data-a=fr]').click(); await rest(); check(await S('.u-parent').count() === 13, '親が26人：OFF で13人');
	check(!errors.length, 'コンソールのエラー 0', errors);
} catch (e) { check(false, '途中で止まった', e.message.slice(0, 600)); } finally { await b.close(); await s.close(); lock.release(); }
console.log(`総合: ${ng ? 'NG' : 'OK'}（OK ${ok} / NG ${ng}）`);
process.exit(ng ? 1 : 0);
