// 因子周回の欄に合わせると、因子周回のスキルが右に集まり、離れると枠が薄くなって戻る検査。選ぶ欄の左右と「コース位置・常時」も見る。
// 使い方: await gatherChecks(page, check, open)（run-pc-parity.mjs から。page は新しい画面を開いたもの）
export async function gatherChecks(page, check, shot = async () => {}) {
	const S = (q) => page.locator('#pc-root').locator(q), rest = (ms) => page.waitForTimeout(ms || 250);
	const made = await page.evaluate(() => {
		const c = UmaSkillDeckCore, X = c.screen, B = UmaPc.bridge, O = B.sets.ops, src = c.getTrainingSources();
		if (B.sets.getCurrent().templateId) O.selectSet('');
		O.resetDraft();
		c.outside.setRace(c.getUpcomingRaces().find((x) => x.selectable !== false));
		B.roster.ops.setFilter('style', 'senko'); B.roster.ops.setUma('uma-0016');
		const used = new Set(), ids = [];
		for (const x of src.supportCard.entries.filter((e) => e.rarity === 'SSR')) { const who = c.charactersOfCard(x); if (who.some((n) => used.has(n)) || c.umaSharedCharasOf('uma-0016', x).length) continue; who.forEach((n) => used.add(n)); ids.push(x.id); if (ids.length === 12) break; }
		B.roster.ops.changeCards(c.sortCardIdsByType(ids.slice(0, 6)));
		ids.slice(6, 9).forEach((id, i) => O.setFactorCard(i, id, { undo: true }));
		const from = ids.slice(6, 9).flatMap((id) => X.rosterSkillResultOf({ cardIds: [id] }).items.map((x) => x.skillId)), pool = c.taggedSkillPool().map((x) => x.id);
		O.commitAddPlan('検査', { add: [...new Set(from.filter((id) => pool.includes(id)).concat(pool.slice(0, 12)))].filter((id) => !O.blockedReasonOf(id, 'filter')).slice(0, 30) });
		UmaPc.shell.refreshAll('changed');
		return B.sets.getCurrent().set.skillIds.length;
	});
	await rest(900);
	for (let i = 0; i < 4; i++) { const ok = S('button:text-is("OK")'); if (await ok.count() && await ok.first().isVisible()) await ok.first().click(); await rest(100); }
	const far = () => page.mouse.move(1435, 5), lane = () => S('.lr2 h2').hover();
	const look = () => page.evaluate(() => {
		const r = UmaPc.shell.root, rows = [...r.querySelectorAll('#us-board .u-row')], ring = r.querySelector('#us-board .ring');
		return { on: UmaPc.umastar.gather, at: rows.map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.key, Math.round(b.left), Math.round(b.top)].join(); }).sort().join('|'), rows: rows.length, f: rows.filter((e) => e.dataset.key[0] === 'f').length, inside: r.querySelectorAll('#us-board .gath .u-row').length, marks: r.querySelectorAll('#us-board .u-row .fm svg').length, hit: r.querySelectorAll('#us-board .u-row.hit').length, dim: !!r.querySelector('#us-board .dim'), ring: ring ? +getComputedStyle(ring).opacity : null };
	});
	/** 位置の違う行（NG のときに、どの行が動いたかを出す） */
	const moved = (a, b) => { const B = new Set(b.at.split('|')), A = new Set(a.at.split('|')); return [...A].filter((x) => !B.has(x)).slice(0, 4).concat('→', [...B].filter((x) => !A.has(x)).slice(0, 4)); };
	/** 画面の動き（CSS・JS のアニメーション）が1つでも出たコマの最大の数 */
	const watch = () => page.evaluate(() => { const w = window.__gw = { on: true, max: 0 }; const k = () => { w.max = Math.max(w.max, document.getAnimations().length, UmaPc.shell.root.getAnimations ? UmaPc.shell.root.getAnimations().length : 0); if (w.on) requestAnimationFrame(k); }; k(); });
	const seen = () => page.evaluate(() => { window.__gw.on = false; return window.__gw.max; });
	/** 行の動きが止まるまで待つ（混んだ PC では、動く時間が延びる）。止まらなければ最後の形を返す */
	const settled = async () => { let a = await look(); for (let i = 0; i < 20; i++) { await rest(150); const b = await look(); if (b.at === a.at) return b; a = b; } return a; };
	const view = async (v) => { await S(`[data-a="view"][data-v="${v}"]`).first().click(); await far(); await rest(1400); };

	await far(); await rest(600);
	const base = await look();
	check(made >= 12 && !base.on && base.f >= 6 && base.marks === 0 && base.ring === null, 'ふだんの並びには、由来の印も枠も出ない', { made, ...base, at: '' });
	await page.mouse.move(400, 5); await S('.lr2 h2').hover(); await rest(60); await far(); await rest(500);
	check(!(await look()).on, '因子周回の欄を通り過ぎただけでは、集まらない');
	await lane(); await rest(1200);
	const g = await settled(); await shot('gather');
	check(g.on && g.rows === base.rows && g.inside === base.f && g.marks >= base.f - 1 && g.ring === 1, '欄に合わせると、因子周回の行が全部1か所に集まり、印と枠が出る', { ...g, at: '' });
	await S('.lr2 .fc2:not(.e)').first().hover(); await rest(300);
	const cd = await look();
	check(cd.at === g.at && cd.hit > 0 && cd.hit < base.f && cd.dim, 'サポカに合わせると、そのカードのスキルだけが目立つ', { hit: cd.hit, f: base.f, moved: moved(g, cd) });
	await far(); await rest(350);
	const mid = await look(); await shot('gather-fade');
	check(mid.on && mid.at === g.at && mid.ring > 0 && mid.ring < 1, '離れると、並びはそのままで枠が薄くなる', { ring: mid.ring, moved: moved(g, mid) });
	await lane(); await rest(150);
	const again = await look();
	check(again.on && again.ring === 1 && again.at === g.at, '途中で戻ると、枠が元の濃さに戻り、行は動かない', { ring: again.ring, moved: moved(g, again) });
	await rest(1100); check((await look()).on, '戻ったあとは、集まったまま');
	await far(); await rest(2000);
	const back = await look();
	check(!back.on && back.ring === null && back.at === base.at, '枠が消えると、元の並びに戻る', { on: back.on });
	await S('.lr2 .fbtns button, .lr2 button').first().focus(); await page.keyboard.press('Tab'); await rest(900);
	check((await look()).on, 'キーボードで欄に入っても集まる');
	await page.evaluate(() => UmaPc.shell.root.activeElement.blur()); await S('.setname').focus(); await rest(2000);
	check(!(await look()).on, 'キーボードで欄から出ると戻る');

	await view('source');
	const s0 = await look(); await watch(); await lane(); await rest(500); await S('.lr2 .fc2:not(.e)').first().hover(); await rest(400);
	const s1 = await look(); await far(); await rest(1300);
	const s2 = await look(), an = await seen();
	check(s0.marks >= s0.f - 1 && s0.f > 0, '「入手元」では、由来の印が初めから出ている', { marks: s0.marks, f: s0.f });
	check(!s1.on && s1.at === s0.at && s2.at === s0.at && an === 0 && s1.ring === null, '「入手元」では、合わせても離れても、何も動かない', { an, on: s1.on });
	check(s1.hit > 0 && s2.hit === 0 && !s2.dim, '「入手元」でも、サポカに合わせるとそのカードのスキルだけが目立つ', { hit: s1.hit });
	/* 効果ごとの数は、どの並べ方・幅でも切れない（切れると、その効果が無いように見える） */
	const size = page.viewportSize(), cut = [];
	for (const w of [1200, size.width]) {
		await page.setViewportSize({ width: w, height: size.height }); await rest(700);
		for (const v of ['source', 'effect', 'phase']) { await view(v); cut.push(...await page.evaluate((t) => [...UmaPc.shell.root.querySelectorAll('#us-board .efc')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => t + ' ' + e.textContent), w + v)); }
	}
	check(!cut.length, '効果ごとの数は、どの並べ方・幅でも切れない', cut);

	/* ---- コース位置・常時 ---- */
	const any = await page.evaluate(() => { const L = [...UmaPc.shell.root.querySelectorAll('#us-board .u-subhead.loc')]; return { heads: L.map((e) => e.dataset.cat), signs: L.filter((e) => e.dataset.cat !== 'その他').every((e) => e.querySelector('.gsign')), band: UmaPc.shell.root.querySelectorAll('#us-board .anycs svg.cs').length, old: UmaPc.shell.root.querySelectorAll('.anyband').length }; });
	check(any.heads.length > 0 && any.signs && any.band === 1 && !any.old, '「コース位置・常時」は、上にコースの帯、小見出しに場所の印。数の枠は無い', any);

	/* ---- 選ぶ欄の左右 ---- */
	const side = () => page.evaluate(() => { const r = UmaPc.shell.root, a = r.querySelector('#us-pan').getBoundingClientRect(), b = r.querySelector('#us-board').getBoundingClientRect(); return { left: a.left < b.left, open: a.width > 100, fits: document.documentElement.scrollWidth <= innerWidth, saved: UmaPc.prefs.get('umastar.side', null) }; });
	await S('.lr2 .fc2:not(.e)').first().click(); await rest(1200);
	const p0 = await side(); await page.mouse.move(300, 500); await rest(1400);
	check(p0.open && !p0.left && (await look()).on, '選ぶ欄は、初めは右。因子周回の欄が開いているあいだは集まったまま', p0);
	await S('[data-a="side"]').click(); await rest(800);
	const p1 = await side(); await shot('side-left');
	check(p1.open && p1.left && p1.fits && p1.saved === 'left' && await page.evaluate(() => UmaPc.shell.root.activeElement.dataset.a) === 'side', '「左へ」で欄が左に移り、覚える', p1);
	await S('#us-pan .x').click(); await far(); await rest(2000);
	check(!(await look()).on, '欄を閉じて離れると、元の並びに戻る');
	await S('.u-card[data-a="card"]').first().click(); await rest(900);
	check((await side()).left && !(await look()).on, '本育成のサポカの欄も、同じ側に出る');
	await S('[data-a="side"]').click(); await rest(700); check(!(await side()).left, '「右へ」で右に戻る'); await S('#us-pan .x').click(); await rest(600);

	/* ---- 因子周回が空 ---- */
	await page.evaluate(() => { const B = UmaPc.bridge.sets; B.getCurrent().set.skillIds.slice().forEach((id) => B.ops.removeSkillFromEditing(id)); UmaPc.shell.refreshAll('changed'); });
	await far(); await rest(900); await watch(); await lane(); await rest(900);
	const e1 = await look(), en = await seen(); await far(); await rest(1200);
	check(!e1.on && en === 0 && e1.ring === null, '因子周回のスキルが無いときは、合わせても何も動かない', { en });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.evaluate(() => { const c = UmaSkillDeckCore, O = UmaPc.bridge.sets.ops; O.commitAddPlan('検査', { add: c.taggedSkillPool().map((x) => x.id).filter((id) => !O.blockedReasonOf(id, 'filter')).slice(0, 8) }); UmaPc.shell.refreshAll('changed'); });
	await rest(900); await lane(); await rest(500);
	const steps = await page.evaluate(() => new Promise((ok) => { const r = UmaPc.shell.root, o = new Set(), t0 = performance.now(); const k = () => { const g = r.querySelector('#us-board .ring'); o.add(g ? (+getComputedStyle(g).opacity).toFixed(2) : 'なし'); if (performance.now() - t0 < 2000) requestAnimationFrame(k); else ok([...o]); }; r.querySelector('.pc').dispatchEvent(new PointerEvent('pointerleave')); k(); }));
	check(steps.includes('なし') && steps.length >= 4 && steps.length <= 6, '「動きを減らす」設定では、枠は段階的に薄くなって戻る', steps);
	await page.emulateMedia({ reducedMotion: 'no-preference' });
}
