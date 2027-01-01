// 「使えるPt」を回して選ぶ所（js/pc/umastar/dial.js）の検査。使い方: await dialChecks(page, check)／await dialZoomChecks(browser, url, ready, check)（run-pc-umastar.mjs から）
const at = async (S, q) => { const b = await S(q).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const tools = (page) => {
	const S = (q) => page.locator('#pc-root').locator(q), rest = (ms) => page.waitForTimeout(ms || 150);
	return {
		S, rest,
		look: () => page.evaluate(() => { const r = UmaPc.shell.root, d = r.querySelector('#us-dial'), v = UmaPc.bridge.sets.getCurrent().set.usablePt; return { saved: typeof v === 'number' ? v : null, bar: r.querySelector('.big .use').textContent, open: !d.hidden, on: [...d.querySelectorAll('.on')].map((e) => e.textContent).join(), undo: UmaSkillDeckCore.undoCount(), pop: !r.querySelector('#pop').hidden, panel: !!r.querySelector('#us-pan').firstChild }; }),
		open: async () => { await rest(300); await S('.big .use').click(); await rest(); },
		// down は下へ回す数（下が小さい数）
		wheel: async (q, down) => { await page.mouse.move(...await at(S, q)); for (let i = 0; i < Math.abs(down); i++) { await page.mouse.wheel(0, Math.sign(down) * 100); await rest(40); } await rest(); },
		put: (v) => page.evaluate((v) => UmaPc.bridge.sets.ops.setUsablePt(v), v),
	};
};

export async function dialChecks(page, check, shot = async () => {}) {
	const { S, rest, look, open, wheel, put } = tools(page), size = page.viewportSize();
	const undo = async () => { await S('[data-a="undo"]').click(); await rest(250); };
	await put(11000);
	await rest(300);
	let a = await look(), b;
	await open();
	b = await look();
	check(b.open && !b.pop && b.on === '11,000', '使えるPt：数のある場所で開き、中央の小窓は出ない', b);
	await shot('dial');
	await wheel('#us-dial .c0', 1);
	await wheel('#us-dial .c1', 5);
	b = await look();
	check(b.on === '9,500' && b.bar === '/ 9,500' && b.saved === 11000, '使えるPt：千の位を1つ・百の位を5つ回すと 11,000 → 9,500。帯はすぐ変わる', b);
	await page.mouse.click(700, 700);
	await rest(300);
	b = await look();
	check(!b.open && b.saved === 9500 && b.undo === a.undo + 1 && !b.pop && !b.panel, '使えるPt：外を押すと閉じて1回だけ保存し、下の部品は押さない', b);
	await undo();
	b = await look();
	check(b.saved === 11000 && b.bar === '/ 11,000', '使えるPt：何目盛り回しても、1回の「元に戻す」で前の数に戻る', b);

	await open(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape'); await rest(300);
	b = await look();
	check(!b.open && b.saved === 11900, '使えるPt：矢印キーで変わり、位をまたぐと千の位も動く。Esc で閉じる', b);
	check(await page.evaluate(() => UmaPc.shell.root.activeElement.dataset.a === 'use'), '使えるPt：Esc で閉じると、選んでいる所が元のボタンに戻る');
	await open(); await page.keyboard.type('9550'); await page.keyboard.press('Enter'); await rest(300);
	b = await look();
	check(!b.open && b.saved === 9550, '使えるPt：数字キーで、100 の倍数でない数も入る', b);
	await open(); await wheel('#us-dial .c1', 1);
	check((await look()).on === '9,500', '使えるPt：100 の倍数でない数からは、隣の倍数へ動く');
	await page.keyboard.type('77'); await page.keyboard.press('Escape'); await rest(300);
	check((await look()).saved === 9500, '使えるPt：Esc は打ちかけの数だけを捨てる');
	await open();
	{
		const [x, y] = await at(S, '#us-dial .c1 .on');
		await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 30); await page.mouse.move(x, y + 56); await page.mouse.up(); await rest();
		check((await look()).on === '9,700', '使えるPt：下へ引くと、上の大きい数が来る', await look());
		await page.mouse.click(x, y - 26); await rest();
		check((await look()).on === '9,800', '使えるPt：見えている上の数を押すと、その数になる', await look());
	}
	await page.keyboard.press('Control+z'); await rest(300);
	b = await look();
	check(!b.open && b.saved === 9500, '使えるPt：開いたまま Ctrl+Z を押すと、開く前の数に戻る', b);

	a = await look();
	await open(); await S('#us-dial .d').click(); await rest(300);
	b = await look();
	check(!b.open && b.saved === null && b.bar === '/ 使えるPt' && b.undo === a.undo + 1, '使えるPt：同じ所で消せる', b);
	await open();
	a = await look();
	check(a.on === '10,000' && a.bar === '/ 使えるPt' && await S('#us-dial .d').isDisabled(), '使えるPt：未設定では 10,000 から始まり、まだ設定しない', a);
	await page.mouse.click(700, 700); await rest(300);
	b = await look();
	check(b.saved === null && b.undo === a.undo, '使えるPt：未設定で開いて何もせず閉じても、設定しない', b);
	await open(); await wheel('#us-dial .c0', -2); await page.keyboard.press('Enter'); await rest(300);
	check((await look()).saved === 12000, '使えるPt：未設定から 12,000 にできる');
	await open(); await page.keyboard.type('0'); await page.keyboard.press('Enter'); await rest(300);
	await open(); await page.keyboard.press('ArrowDown'); await rest();
	check((await look()).on === '0,000' && (await look()).bar === '/ 0', '使えるPt：0 より下へは動かない', await look());
	await page.keyboard.press('Escape');

	/* 開いているあいだの描き直しと、セットの切り替え */
	await put(11000); await open(); await wheel('#us-dial .c0', 1);
	await page.evaluate(() => UmaPc.shell.refreshAll('changed')); await rest(300);
	b = await look();
	check(b.bar === '/ 10,000' && b.on === '10,000', '使えるPt：開いているあいだに画面が描き直されても、回した数のまま', b);
	const ids = await page.evaluate(() => { const c = UmaSkillDeckCore, now = UmaPc.bridge.sets.getCurrent().templateId || ''; return [now, c.getTemplates().map((t) => t.templateId).find((x) => x !== now)]; });
	const before = await page.evaluate((id) => UmaSkillDeckCore.getTemplates().find((t) => t.templateId === id).usablePt, ids[1]);
	await page.evaluate((id) => UmaPc.bridge.sets.ops.selectSet(id), ids[1]); await page.keyboard.press('Escape'); await rest(300);
	check(await page.evaluate((id) => UmaSkillDeckCore.getTemplates().find((t) => t.templateId === id).usablePt, ids[1]) === before, '使えるPt：開いたままセットが替わったら、替わった先に書かない');
	await put(7000); await rest(300); await open();
	check((await look()).on === '7,000', '使えるPt：セットを切り替えたあとは、そのセットの数で開く', await look());
	await page.keyboard.press('Escape');
	await put(before === undefined ? null : before);
	await page.evaluate((id) => UmaPc.bridge.sets.ops.selectSet(id), ids[0]);

	/* 幅・明暗・帯の色 */
	const BAR = { 今: null, '灰・明': ['#66625a', '#ece8df'], '灰・暗': ['#3d3a35', '#ece8df'], '芝・明': ['#17472b', '#b7cdb9'], '芝・暗': ['#103620', '#b7cdb9'], '土・明': ['#8f5f26', '#fbf1de'], '土・暗': ['#74501f', '#fbf1de'] };
	const bad = [];
	for (const n of [null, 5200, 11000, 100000]) for (const w of [1200, 1280, 1440, 1920, 2560]) {
		await put(n); await page.setViewportSize({ width: w, height: 900 }); await rest(300); await open();
		const o = await page.evaluate(() => { const r = UmaPc.shell.root, R = (q) => r.querySelector(q).getBoundingClientRect(), d = R('#us-dial'), t = R('#us-total'), u = R('#us-pt .big .u'), b = R('.big .use'), c = R('#us-dial .on'); return { left: d.left - Math.max(t.right, u.right), top: d.top, mid: Math.abs(c.top + c.height / 2 - b.top - b.height / 2), x: document.documentElement.scrollWidth - innerWidth, cut: [...r.querySelectorAll('#us-dial .on')].some((e) => e.scrollWidth > e.clientWidth) }; });
		if (o.left < 0 || o.top < 0 || o.mid > 2 || o.x > 0 || o.cut) bad.push([n, w, o]);
		await page.keyboard.press('Escape');
	}
	check(bad.length === 0, '使えるPt：幅 1200〜2560 で、合計の数を隠さず、今の数と同じ高さに開く', bad);
	await page.setViewportSize(size); await put(11000);
	const low = [];
	for (const [name, c] of Object.entries(BAR)) {
		await rest(300);
		await page.evaluate((c) => { const e = UmaPc.shell.root.querySelector('#us-pt'); ['--tm-bg', '--tm-sub'].forEach((n, i) => { if (c) e.style.setProperty(n, c[i]); else e.style.removeProperty(n); }); }, c);
		await open();
		await shot('dial-' + name);
		const o = await page.evaluate(() => {
			const d = UmaPc.shell.root.querySelector('#us-dial'), rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number), lum = (s) => { const [r, g, b] = rgb(s).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
			const bg = getComputedStyle(d).backgroundColor, k = (q) => { const x = lum(getComputedStyle(d.querySelector(q)).color), y = lum(bg); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
			return { bg: rgb(bg), focus: k('.c0 .on'), on: k('.c1 .on'), near: k('.c1 [data-k="1"]') };
		});
		if (o.focus < 3 || o.on < 4.5 || o.near < 4.5 || (c && '#' + o.bg.map((v) => v.toString(16).padStart(2, '0')).join('') !== c[0])) low.push([name, o]);
		await page.keyboard.press('Escape');
	}
	check(low.length === 0, '使えるPt：上の帯が灰・芝・土のどれでも（明・暗）、同じ地になり字が読める', low);
	await page.evaluate(() => { const e = UmaPc.shell.root.querySelector('#us-pt'); ['--tm-bg', '--tm-sub'].forEach((n) => e.style.removeProperty(n)); });
	await put(null);
	await rest(300);
}

/** ブラウザの拡大率。ホイールの1目盛りは拡大率で割った値で届くので、率ごとに1目盛りずつ動くかを見る */
export async function dialZoomChecks(browser, url, ready, check) {
	const got = [];
	for (const z of [1, 1.1, 1.25, 1.5, 1.75, 2]) {
		const ctx = await browser.newContext({ viewport: { width: Math.max(1200, Math.round(2560 / z)), height: Math.round(1440 / z) }, deviceScaleFactor: z });
		await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
		const page = await ctx.newPage();
		await page.goto(url);
		await ready(page);
		const { look, open, wheel, put } = tools(page);
		await put(11000); await open(); await wheel('#us-dial .c0', 1); await wheel('#us-dial .c1', 5);
		got.push([z, (await look()).on]);
		await ctx.close();
	}
	check(got.every((x) => x[1] === '9,500'), '使えるPt：拡大率 100〜200% で、ホイールの1目盛りが1つずつ動く', got);
}
