// スマホ版の UmaStar（本育成・因子周回）の通しの検査。使い方: node tests/sp/run-sp-umastar.mjs [--shots=出力フォルダ]
// test:visual と同じロックを取る（同時に1本だけ）。編成5つの合計が今の画面と同じか、操作が保存に届くか、元に戻すが効くか、
// 横めくりと < > だけで全部見られるか、今の画面へ切り替えても中身が同じか、エラーが出ないかを見る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/sp/run-sp-umastar.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);
try {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light', deviceScaleFactor: 2 });
	await ctx.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); } });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	const rest = (ms) => page.waitForTimeout(ms || 150);
	const up = () => page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await up();
	await rest(500);
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(350); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
	const S = (q) => page.locator('#sp-root').locator(q);
	const click = async (q) => {
		const e = S(q).first();
		if (q.startsWith('.us-q')) { const b = await e.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); } else await e.click({ timeout: 8000 });
		await rest();
	};
	/** 保存されている中身と、新しい画面・今の画面（後ろにある）の合計 */
	const now = () => page.evaluate(() => {
		const root = UmaPc.shells.sp.root, B = UmaPc.bridge, c = B.sets.getCurrent(), r = B.roster.getRoster(), s = B.sets.getSetSummary(), old = document.querySelector('[data-usd-el="set-total-num"]'), n = (e) => (e ? Number(e.textContent.replace(/[^\d−-]/g, '').replace('−', '-')) : null);
		const m = UmaPc.umastar.makeModel(UmaSkillDeckCore).totalOf(r, c.set, c.set.skillIds || []);
		return { total: n(root.querySelector('.us-tot')), sum: s && s.total, old: n(old), trial: m && m.total, plan: (c.set.skillIds || []).length, uma: r.umaId || null, cards: (r.cardIds || []).filter(Boolean).length, name: c.name, off: (r.offSkillIds || []).length, pop: !root.querySelector('#pop').hidden, set: c.set, roster: r };
	});
	const same = (a, b) => JSON.stringify([a.set.skillIds, a.roster.umaId, a.roster.cardIds, a.roster.offSkillIds || [], a.roster.race, a.roster.skillFilter]) === JSON.stringify([b.set.skillIds, b.roster.umaId, b.roster.cardIds, b.roster.offSkillIds || [], b.roster.race, b.roster.skillFilter]);
	/** 横にはみ出さない・縦に送る所がない */
	const fits = () => page.evaluate(() => {
		const r = UmaPc.shells.sp.root, p = r.querySelector('.sp-pages'), pages = [...p.children];
		return { x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight, v: Math.max(0, ...pages.map((e) => e.scrollHeight - e.clientHeight)), pages: pages.length, lu: [...r.querySelectorAll('.us-mh b')].filter((b) => b.scrollWidth > b.parentNode.clientWidth).length, tf: r.querySelector('.us-tf').scrollWidth - r.querySelector('.us-tf').clientWidth };
	});
	const good = (f) => f.x <= 0 && f.y <= 0 && f.v <= 1 && f.lu === 0 && f.tf <= 0;
	await shot('empty-1');
	await click('[data-a="step"][data-v="2"]');
	await shot('empty-2');
	await click('[data-a="step"][data-v="1"]');

	/* ---- 編成5つの合計 ---- */
	for (let n = 0; n < 5; n++) {
		await page.evaluate(async (k) => {
			const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), races = c.getUpcomingRaces().filter((x) => x.selectable !== false), umas = src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder);
			if (B.sets.getCurrent().templateId) { B.sets.ops.selectSet(''); B.sets.ops.resetDraft(); }
			c.outside.setRace(k === 4 ? null : races[k % races.length]);
			B.roster.ops.setFilter('style', ['senko', 'nige', 'sashi', 'oikomi', 'senko'][k]);
			if (k === 4) B.roster.ops.setFilter('distance', 'mile');
			const uma = umas[3 + k * 9], seen = new Set([uma.charaName]), pick = [];
			B.roster.ops.setUma(uma.id);
			for (const x of src.supportCard.entries.slice().reverse().slice(k * 12)) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
			B.roster.ops.changeCards(c.sortCardIdsByType(pick));
			const p = await B.sets.ops.getStylePlan();
			B.sets.ops.commitAddPlan('検査', { add: p.sections.flatMap((q) => q.rows.filter((x) => !x.gray).map((x) => x.id)).slice(0, 24 + k * 3) });
			if (k === 1) B.roster.ops.setPtSetting('status', 'kire');
			if (k === 2) B.sets.ops.setInheritedUnique('count', 3);
			B.sets.ops.commitNameEdit('検査' + (k + 1));
		}, n);
		await rest(400);
		const s = await now();
		check(s.total > 0 && s.total === s.old && s.total === s.sum && s.total === s.trial && s.cards === 6 && s.plan > 5, `編成${n + 1}：合計が今の画面と同じ（${s.total} Pt）`, [s.total, s.old, s.sum, s.trial, s.cards, s.plan]);
	}

	/* ---- 大きさと明暗：はみ出さない・縦に送らない ---- */
	for (const [w, h] of [[390, 844], [360, 640], [430, 932], [844, 390], [768, 1024]]) {
		await page.setViewportSize({ width: w, height: h });
		await rest(500);
		for (const step of [1, 2]) {
			await click(`[data-a="step"][data-v="${step}"]`);
			await rest(300);
			const f = await fits();
			check(good(f), `${w}×${h} ${step === 1 ? '本育成' : '因子周回'}：はみ出さず、縦に送らない（${f.pages}ページ）`, f);
			await shot(`${w}x${h}-${step}`);
		}
	}
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await rest(400);
	for (const step of [1, 2]) { await click(`[data-a="step"][data-v="${step}"]`); await shot(`390x844-d-${step}`); }
	await page.emulateMedia({ colorScheme: 'light' });
	await click('[data-a="step"][data-v="1"]');

	/* ---- ‹ › だけで全部の行が見られる ---- */
	for (const step of [1, 2]) {
		await click(`[data-a="step"][data-v="${step}"]`);
		await rest(300);
		const seen = new Set();
		for (let i = 0; i < 40; i++) {
			const r = await page.evaluate(() => { const root = UmaPc.shells.sp.root, p = root.querySelector('.sp-pages'), box = p.getBoundingClientRect(); return { ids: [...p.querySelectorAll('.us-q')].filter((e) => { const b = e.getBoundingClientRect(); return b.left >= box.left - 1 && b.right <= box.right + 1 && b.bottom <= box.bottom + 1; }).map((e) => e.dataset.id), end: root.querySelector('[data-a="pgo"][data-v="1"]').disabled }; });
			r.ids.forEach((x) => seen.add(x));
			if (r.end) break;
			await S('[data-a="pgo"][data-v="1"]').click();
			await rest(700);
		}
		const all = await page.evaluate(() => UmaPc.shells.sp.root.querySelectorAll('.sp-pages .us-q').length);
		check(all > 5 && seen.size === all, `${step === 1 ? '本育成' : '因子周回'}：‹ › だけで、全部の行が見られる`, [seen.size, all]);
		while (!(await S('[data-a="pgo"][data-v="-1"]').isDisabled())) { await S('[data-a="pgo"][data-v="-1"]').click(); await rest(500); }
	}
	await click('[data-a="step"][data-v="1"]');

	/* ---- 操作：押す → 保存と今の画面に届く → 元に戻す ---- */
	const cycle = async (name, act, moved) => {
		const a = await now();
		await act();
		await rest(300);
		const b = await now();
		check(moved(b, a) && b.total === b.old, name + '：保存と今の画面に届く', [a.plan, b.plan, a.total, b.total, b.old, a.off, b.off, a.cards, b.cards]);
		await page.evaluate(() => { if (!UmaPc.shells.sp.root.querySelector('#pop').hidden) UmaPc.shells.sp.closePop(); });
		await rest(200);
		await click('.us-tl [data-a="undo"]');
		await rest(300);
		const c = await now();
		check(same(a, c) && c.total === a.total && c.total === c.old, name + '：元に戻すで、前と同じ', [a.total, c.total, c.old]);
	};
	await cycle('本育成の行で、取得しない', () => click('.us-q .c[data-a="off"]'), (b, a) => b.off === a.off + 1 && b.total < a.total);
	await click('[data-a="step"][data-v="2"]');
	await cycle('因子周回の行で、外す', () => click('.us-q .c[data-a="plan"]'), (b, a) => b.plan === a.plan - 1);
	await cycle('スキルを足す', async () => { await click('[data-a="add"]'); await shot('panel-add'); await click('#us-list [data-a="plan"][aria-checked="false"]'); check((await now()).pop, '選んでも、小窓は開いたまま'); }, (b, a) => b.plan === a.plan + 1);
	await click('[data-a="step"][data-v="1"]');
	await cycle('脚質', async () => { await S('select.us-style').selectOption('oikomi'); await rest(); }, (b) => b.roster.skillFilter.style === 'oikomi');
	await cycle('レース', async () => { await click('[data-a="race"]'); await shot('pop-race'); await click('#pop [data-a="setr"]:not(.cur)'); }, (b, a) => JSON.stringify(b.roster) !== JSON.stringify(a.roster));
	await cycle('サポカを外す', async () => { await click('.us-lu [data-a="card"][data-v="0"]'); await shot('panel-card'); await click('#pop [data-a="unset"]'); }, (b) => b.cards === 5);
	await cycle('サポカを入れ替える', async () => { await click('.us-lu [data-a="card"][data-v="1"]'); await click('#pop [data-a="plist"][data-v="1"]'); await rest(1500); await shot('panel-swap'); const id = await page.evaluate(() => [...UmaPc.shells.sp.root.querySelectorAll('#us-list [data-a="setc"]:not([disabled])')].find((x) => /[＋−±]/.test((x.querySelector('.d') || x).textContent)).dataset.v); await click(`#us-list [data-v="${id}"]`); }, (b, a) => b.cards === 6 && JSON.stringify(a.roster.cardIds) !== JSON.stringify(b.roster.cardIds));

	/* ---- 小窓：重ねた小窓を閉じると欄に戻り、「戻る」は1つずつ閉じる ---- */
	const head = () => page.evaluate(() => { const r = UmaPc.shells.sp.root, p = r.querySelector('#pop'); return p.hidden ? '' : ((p.querySelector('#us-pan .u-panelhead h2') || p.querySelector('.pc-pop-head')).textContent || '').trim(); });
	await click('.us-lu [data-a="uma"]');
	const h1 = await head();
	await shot('panel-uma');
	await page.goBack();
	await rest(300);
	check(h1 !== '' && await head() === '' && page.url().endsWith('/special.html'), '欄の小窓は、「戻る」で閉じる', [h1, await head()]);
	await click('.us-lu [data-a="card"][data-v="0"]');
	const h2 = await head(), sk = S('#us-pan [data-a="sk"]');
	if (await sk.count()) {
		await sk.first().click(); await rest(300);
		const h3 = await head();
		await shot('pop-skill-over');
		await page.goBack(); await rest(300);
		check(h3 !== h2 && await head() === h2, '欄の上の小窓は、「戻る」で欄へ戻る', [h2, h3, await head()]);
	}
	await click('#us-pan [data-a="close"]');
	check(await head() === '', '欄の × で閉じる', await head());
	for (const [n, q] of [['skill', '.us-pg [data-a="sk"]'], ['total', '[data-a="total"]'], ['use', '[data-a="use"]'], ['sets', '[data-a="sets"]'], ['fx', '[data-a="fxs"]'], ['status', '[data-a="stp"]'], ['reset', '.us-tl [data-a="reset"]']]) {
		if (await S(q).first().isDisabled()) continue;
		await click(q); await rest(300);
		check(await head() !== '', '小窓が開く：' + n);
		await shot('pop-' + n);
		await page.goBack(); await rest(300);
		check(await head() === '', '「戻る」で閉じる：' + n, await head());
	}
	// 進化は、今の画面の進化の画面をそのまま使う
	if (!(await S('.us-tl [data-a="evo"]').first().isDisabled())) {
		await click('.us-tl [data-a="evo"]'); await rest(900);
		check(await page.locator('[data-usd-el="evo-sheet"]').isVisible(), '小窓が開く：evo');
		await page.locator('[data-usd-el="evo-close"]').click(); await rest(600);
		check(await page.locator('[data-usd-el="evo-sheet"]').count() === 0 || !(await page.locator('[data-usd-el="evo-sheet"]').isVisible()), '「閉じる」で閉じる：evo');
	}
	await click('[data-a="step"][data-v="2"]');
	for (const [n, q] of [['osu', '.us-tl [data-a="osu"]'], ['fcard', '.us-lu [data-a="fcard"]'], ['uq', '.us-tl [data-a="uq"]'], ['plv', '.us-tl [data-a="plv"]']]) {
		await click(q); await rest(700);
		check(await head() !== '', '小窓が開く：' + n);
		await shot('pop-' + n);
		if (n === 'osu') { await click('#pop [data-a="osut"][data-v="sty"]'); await rest(700); await shot('pop-sty'); }
		await page.goBack(); await rest(300);
		check(await head() === '', '「戻る」で閉じる：' + n, await head());
	}

	/* ---- 低い画面 ---- */
	await page.setViewportSize({ width: 844, height: 390 });
	await rest(500);
	await click('[data-a="step"][data-v="1"]');
	await click('.us-more');
	await shot('low-menu');
	check(await S('#pop .us-menu-tools [data-a="sets"]').count() === 1 && await S('#pop [data-a="undo"]').count() === 1 && await S('#pop [data-sp="old"]').count() === 1, '低い画面の「⋯」に、セット・道具・切り替えがある');
	await page.goBack(); await rest(300);
	await click('.us-lu [data-a="card"][data-v="0"]'); await shot('low-panel');
	await page.goBack(); await rest(300);
	await page.setViewportSize({ width: 390, height: 844 });
	await rest(400);

	/* ---- 今の画面へ切り替えても中身が同じ ---- */
	const before = await now();
	await page.evaluate(() => UmaPc.choose('old'));
	await rest(500);
	const old = await page.evaluate(() => { const c = UmaPc.bridge.sets.getCurrent(), r = UmaPc.bridge.roster.getRoster(), e = document.querySelector('[data-usd-el="set-total-num"]'); return { set: c.set, roster: r, old: Number(e.textContent.replace(/[^\d−-]/g, '').replace('−', '-')), shown: e.getBoundingClientRect().height > 0 }; });
	await shot('old-screen');
	check(old.shown && same(before, old) && old.old === before.total, '今の画面に切り替えても、中身と合計が同じ', [before.total, old.old, old.shown]);
	await page.reload({ waitUntil: 'load' });
	await rest(800);
	await page.evaluate(() => UmaPc.choose('new'));
	await up();
	await rest(600);
	const after = await now();
	check(same(before, after) && after.total === before.total, '読み直しても、中身と合計が同じ', [before.total, after.total]);
	check(errors.length === 0, 'エラー0', errors.slice(0, 5));
	await ctx.close();
} catch (e) { check(false, '最後まで動く', e.stack); }
clearTimeout(limit);
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
