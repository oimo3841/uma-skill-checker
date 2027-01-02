// T664: オススメサポの順位の組を直接選ぶ・Deck の脚質は複数選べる。見出しはすべて「T664」で始まる。

export async function register664(env) {
	const { block, assert, browser, base, openPage } = env;
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };

	for (const w of [390, 360]) await block('T664(1) Deck（' + w + 'px）: 順位の組を直接選ぶ・脚質は複数選べる（本育成と因子周回）', async () => {
		const T = 'T664(1) ' + w + ' ';
		const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true });
		const page = await ctx.newPage(); const errors = [];
		page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.goto(base + '/deck-alpha.html?mode=exam'); await page.waitForFunction(() => window.__deckAlpha);
		const settle = async (box) => { await page.waitForTimeout(500); await page.waitForFunction((box) => { const r = document.querySelector(box + ' .r3'); return r && !r.classList.contains('busy') && !/計算中/.test(r.textContent) && (r.querySelector('.r3-t') || r.querySelector('.r3-none')); }, box, { timeout: 90000 }); };
		await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.waitForSelector('#sheet [data-mode]');

		const logic = await page.evaluate(async () => {
			const S = window.DeckAlphaSupport, K = window.DeckAlpha;
			await S.load();
			const read = [undefined, '', 'senko', 'sashi,senko', 'senko,senko', 'x', 'senko,x', ['senko'], 3].map((v) => S.stylesFrom(v).join());
			const toggle = [S.toggleStyle('', 'sashi'), S.toggleStyle('sashi', 'senko'), S.toggleStyle('senko,sashi', 'senko'), S.toggleStyle('broken', 'nige')];
			const ids = Object.keys(K.EFF), sets = ['', 'senko', 'sashi', 'senko,sashi', 'nige', 'nige,oikomi', 'nige,senko,sashi,oikomi'];
			const fit = Object.fromEntries(sets.map((v) => [v, ids.filter(S.facFits(K, { supFacStyle: v }))]));
			const tagged = ids.filter((id) => (K.skill(id).style || []).some((x) => !['nige', 'senko', 'sashi', 'oikomi'].includes(x))).length;
			const or = fit['senko,sashi'].join() === ids.filter((id) => fit.senko.includes(id) || fit.sashi.includes(id)).join();
			const nigeTagged = ids.filter((id) => { const s = K.skill(id).style || []; return !s.length || s.includes('nige') || s.includes('oikomi'); }).join();
			return { read, toggle, or, all: fit['nige,senko,sashi,oikomi'].length === fit[''].length, narrowed: fit.nige.length < nigeTagged.split(',').length, two: fit['nige,oikomi'].join() === nigeTagged, tagged };
		});
		assert(logic.read.join('|') === ['', '', 'senko', 'senko,sashi', 'senko', '', '', '', ''].join('|'), T + '保存の値の読み方（前の1つの値はそのまま・壊れた値は選んでいない）', logic.read);
		assert(logic.toggle.join('|') === 'sashi|senko,sashi|sashi|nige', T + '押すと足し、もう一度押すと外れる', logic.toggle);
		assert(logic.or && logic.all && logic.two && logic.tagged === 0, T + '先行＋差しはどちらかで使えるスキル・4つ全部は指定なしと同じ・逃げの位置の決まりは逃げだけのとき', logic);

		for (const mode of ['own', 'fac']) {
			const a = mode === 'own' ? 'data-r3' : 'data-fc', box = mode === 'own' ? '#r3box' : '#fcbox', name = T + (mode === 'own' ? '本育成' : '因子周回') + ': ';
			await page.click('#sheet [data-mode="' + mode + '"]'); await settle(box);
			const look = () => page.evaluate(([box, a]) => {
				const q = (s) => [...document.querySelectorAll(box + ' ' + s)];
				const ranks = q('[' + a + '="page"]');
				return { text: ranks.map((b) => b.textContent), on: ranks.map((b) => b.getAttribute('aria-pressed')), pos: ranks.map((b) => { const r = b.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width); }).join(' '),
					h: ranks.map((b) => b.getBoundingClientRect().height), cut: ranks.filter((b) => b.scrollWidth > b.clientWidth + 1).length, over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
					first: (q('.r3-t tr.top .r3-rk')[0] || {}).textContent, styles: q('[' + a + '="style"][aria-pressed="true"]').map((b) => b.dataset.v) };
			}, [box, a]);
			const press = async (s) => { await page.click(box + ' ' + s); await settle(box); };
			const first = await look();
			assert(first.text.length >= 2 && first.text[0] === '1–3位' && first.on.filter((x) => x === 'true').length === 1 && first.on[0] === 'true' && first.h.every((h) => h >= 30) && first.cut === 0 && first.over <= 0, name + '順位の組が並び、今の組に印', first);
			const last = first.text.length - 1;
			await press('[' + a + '="page"][data-v="' + last + '"]');
			const end = await look();
			assert(end.on[last] === 'true' && end.first === (last * 3 + 1) + '位' && end.pos === first.pos, name + '押すとその順位へ直接移り、ボタンの位置は動かない', { first, end });
			await press('[' + a + '="page"][data-v="0"]');
			assert((await look()).pos === first.pos, name + '戻っても位置は同じ');
			for (const s of ['senko', 'sashi', 'oikomi']) await press('[' + a + '="style"][data-v="' + s + '"]');
			assert((await look()).styles.join() === 'senko,sashi,oikomi', name + '3つ同時に選べる', (await look()).styles);
			await press('[' + a + '="style"][data-v="sashi"]');
			assert((await look()).styles.join() === 'senko,oikomi', name + 'もう一度押すと外れる', (await look()).styles);
		}
		await page.waitForTimeout(300);
		await page.reload(); await page.waitForFunction(() => window.__deckAlpha);
		await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.waitForSelector('#sheet [data-mode]');
		await page.click('#sheet [data-mode="fac"]'); await settle('#fcbox');
		const kept = await page.evaluate(() => [...document.querySelectorAll('#fcbox [data-fc="style"][aria-pressed="true"]')].map((b) => b.dataset.v).join());
		assert(kept === 'senko,oikomi', T + '読み込み直しても選んだ脚質が残る', kept);
		assert(errors.length === 0, T + 'コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T664(3) Deck（390px）: 「オススメサポ」は、本育成の6枚がそろっていなければ本育成から開く', async () => {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await ctx.newPage(); const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await page.goto(base + '/deck-alpha.html?mode=exam'); await page.waitForFunction(() => window.__deckAlpha);
		const on = () => page.locator('#sheet [data-mode][aria-pressed="true"]').getAttribute('data-mode');
		const open = async () => { await page.click('#supBtn'); await page.click('#sheet [data-rec]'); await page.waitForSelector('#sheet [data-mode][aria-pressed="true"]'); };
		await open();
		assert(await on() === 'own', 'T664(3) 本育成が空なら本育成から開く', await on());
		await page.click('#sheet [data-mode="fac"]'); await page.waitForSelector('#fcbox');
		assert(await on() === 'fac', 'T664(3) 開いたまま因子周回へ切り替えられる');
		await page.reload(); await page.waitForFunction(() => window.__deckAlpha); await open();
		assert(await on() === 'own', 'T664(3) 次に開くと、また決まりのとおり本育成（PC と同じ）', await on());
		await page.waitForSelector('#r3box [data-r3="use"]', { timeout: 90000 });
		await page.click('#r3box [data-r3="use"]'); await page.waitForTimeout(800);
		await open();
		assert(await on() === 'fac', 'T664(3) 本育成の6枚がそろったら因子周回から開く', await on());
		assert(errors.length === 0, 'T664(3) コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T664(2) UmaStar の本育成（390px・360px）: 順位の組を直接選ぶ', async () => {
		for (const w of [390, 360]) {
			const sp = await openPage(browser, base, 'special.html', { width: w, height: 900 }, EMPTY);
			const page = sp.page;
			await page.evaluate(() => { localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify({ umaId: 'uma-0015', cardIds: [] })); localStorage.setItem('umaSkillDeck:stepTab', '0'); });
			await page.reload(); await page.waitForSelector('[data-usd-act="recommend"]', { state: 'attached' });
			for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice')) await page.click('[data-act="notice-ok"]');
			await page.click('[data-usd-act="recommend"]');
			const settle = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => { const s = document.querySelector('.mr-sheet'); return s && s.querySelector('.r3-t') && !s.textContent.includes('計算中'); }, null, { timeout: 90000 }); };
			await settle();
			const look = () => page.evaluate(() => { const q = [...document.querySelectorAll('.mr-sheet [data-mr="page"]')]; return { text: q.map((b) => b.textContent), on: q.findIndex((b) => b.getAttribute('aria-pressed') === 'true'), pos: q.map((b) => { const r = b.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top); }).join(' '), cut: q.filter((b) => b.scrollWidth > b.clientWidth + 1).length }; });
			const first = await look();
			assert(first.text.join() === '1–3位,4–6位,7–9位,10–12位,13–15位' && first.on === 0 && first.cut === 0, 'T664(2) ' + w + ' 5つの組が並ぶ', first);
			await page.click('.mr-sheet [data-mr="page"][data-v="4"]'); await settle();
			const end = await look();
			assert(end.on === 4 && end.pos === first.pos, 'T664(2) ' + w + ' 13–15位へ直接移り、位置は動かない', { first, end });
			assert(sp.errors.length === 0, 'T664(2) ' + w + ' コンソールのエラー0', sp.errors);
			await sp.ctx.close();
		}
	});
}
