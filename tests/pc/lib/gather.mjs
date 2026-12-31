// 因子周回の欄に合わせると、枠の線が伸びて1.0秒で因子周回のスキルが右に集まり、離れると枠が薄くなって戻る検査。選ぶ欄の左右と「コース位置・常時」も見る。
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
		const r = UmaPc.shell.root, rows = [...r.querySelectorAll('#us-board .u-row')], svg = r.querySelector('#us-ring'), line = [...svg.children], wait = !UmaPc.umastar.gather && line.length;
		return { on: UmaPc.umastar.gather, at: rows.map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.key, Math.round(b.left), Math.round(b.top)].join(); }).sort().join('|'), rows: rows.length, f: rows.filter((e) => e.dataset.key[0] === 'f').length, inside: r.querySelectorAll('#us-board .gath .u-row').length, marks: r.querySelectorAll('#us-board .u-row .fm svg').length, hit: r.querySelectorAll('#us-board .u-row.hit').length, dim: !!r.querySelector('#us-board .dim'), ring: line.length && !wait ? +getComputedStyle(svg).opacity : null, wait: wait ? { n: line.length, left: +line[0].style.strokeDashoffset, op: +line[0].style.opacity } : null };
	});
	/** 枠の輪郭（1本）が、行と集めた欄を囲み、盤の下へはみ出していないか */
	const fits = () => page.evaluate(() => {
		const r = UmaPc.shell.root, L = [...r.querySelectorAll('#us-ring path')], g = r.querySelector('#us-board .gath'), box = (e) => e.getBoundingClientRect();
		if (L.length !== 1 || !g) return { n: L.length, gath: !!g };
		const p = box(L[0]), a = box(r.querySelector('.lr2')), b = box(g), s = box(r.querySelector('#us-ring')), m = box(r.querySelector('#us-board')), d = L[0].getAttribute('d').match(/-?[\d.]+/g).map(Number).map((v) => +v.toFixed(1)), near = (x, y) => Math.abs(x - y) <= 1.5;
		return { ok: near(p.left, a.left + 3) && near(p.top, a.top + 1) && near(p.right, a.right - 6) && near(p.bottom, b.bottom + 4) && near(s.bottom, m.bottom) && d.some((v) => near(v + s.left, b.left - 4)), p: [p.left, p.top, p.right, p.bottom], a: [a.left, a.right], b: [b.left, b.right, b.bottom], s: s.bottom, m: m.bottom };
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
	check(made >= 12 && !base.on && base.f >= 6 && base.marks === 0 && base.ring === null && !base.wait, 'ふだんの並びには、由来の印も枠も出ない', { made, ...base, at: '' });
	await page.mouse.move(400, 5); await S('.lr2 h2').hover(); await rest(60); await far(); await rest(500);
	const pass = await look();
	check(!pass.on && !pass.wait, '因子周回の欄を通り過ぎただけでは、集まらず、線も残らない', pass.wait);
	/* 時間は画面の中で測る（混んだ PC では、待つ側の時計がずれる） */
	const track = () => page.evaluate(() => { const r = UmaPc.shell.root, t0 = performance.now(), w = window.__gt = { on: true, open: 0, first: 0, off: [] }; const k = () => { const t = performance.now() - t0, l = r.querySelector('#us-ring path'); if (UmaPc.umastar.gather) { w.open = w.open || t; w.on = false; } else if (l) { w.first = w.first || t; w.off.push(+l.style.strokeDashoffset); } if (w.on && t < 6000) requestAnimationFrame(k); }; r.querySelector('.pc').addEventListener('pointermove', () => { if (!w.in) w.in = performance.now() - t0; }, { once: true }); k(); });
	await lane(); await rest(600);
	const w1 = await look(); await shot('gather-wait');
	check(!w1.on && w1.at === base.at && w1.wait && w1.wait.n === 2 && w1.wait.left > 0 && w1.wait.left < 1 && w1.wait.op === 1, '欄に合わせると、集まる前に、行のまわりへ線が伸びる', w1.wait);
	await far(); await rest(500);
	const w2 = await look(); await rest(900);
	check(!w2.wait && !w2.on && !(await look()).on, '集まる前に離れると、線が消えて集まらない', w2.wait);
	await lane(); await rest(400); await page.mouse.down(); await page.mouse.up(); await rest(1500);
	const w3 = await look();
	check(!w3.on && !w3.wait, '行の中を押すと、予告をやめる', w3.wait);
	await far(); await rest(200); await track(); await lane(); await rest(1700);
	const tk = await page.evaluate(() => window.__gt), wt = tk.open - tk.in;
	check(wt >= 980 && wt < 1400 && tk.first - tk.in >= 140 && tk.off.every((v, i) => !i || v <= tk.off[i - 1]), '線は 0.15秒たってから伸び始め、1.0秒で集まる', { wait: wt, first: tk.first - tk.in, n: tk.off.length });
	const g = await settled(); await shot('gather');
	check(g.on && g.rows === base.rows && g.inside === base.f && g.marks >= base.f - 1 && g.ring === 1, '欄に合わせると、因子周回の行が全部1か所に集まり、印と枠が出る', { ...g, at: '' });
	const f1 = await fits(); check(f1.ok === true, '枠は、行と集めた欄をつなぐ1本の線になる', f1);
	{
		const q = await page.evaluate(() => { const r = UmaPc.shell.root, a = r.querySelector('.lr2').getBoundingClientRect(), g = r.querySelector('#us-board .gath').getBoundingClientRect(); return { x: g.left + g.width / 2, y: (a.bottom + g.top) / 2, h: g.top - a.bottom }; });
		await page.mouse.move(q.x, q.y); await rest(1300); const k = await look();
		check(k.on && k.ring === 1, '行と集めた欄のあいだにいても、集まったまま', { ...q, ring: k.ring });
		await lane(); await rest(150);
	}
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
	const any = await page.evaluate(() => { const L = [...UmaPc.shell.root.querySelectorAll('#us-board .u-subhead.loc')]; return { heads: L.map((e) => e.dataset.cat), signs: L.filter((e) => e.dataset.cat !== 'その他').every((e) => e.querySelector('.gsign')), band: L.length ? L[0].closest('.gp').querySelectorAll('svg.cs').length : -1, cs: UmaPc.shell.root.querySelectorAll('#us-board .cols svg.cs').length, old: UmaPc.shell.root.querySelectorAll('.anyband').length }; });
	check(any.heads.length > 0 && any.signs && any.band === 0 && !any.old && any.cs === 3, '「コース位置・常時」は、小見出しに場所の印。コースの帯は序盤・中盤・終盤の3つだけで、同じコースを2回出さない', any);

	/* ---- 選ぶ欄の左右 ---- */
	const side = () => page.evaluate(() => { const r = UmaPc.shell.root, a = r.querySelector('#us-pan').getBoundingClientRect(), b = r.querySelector('#us-board').getBoundingClientRect(); return { left: a.left < b.left, open: a.width > 100, fits: document.documentElement.scrollWidth <= innerWidth, saved: UmaPc.prefs.get('umastar.side', null) }; });
	await S('.lr2 .fc2:not(.e)').first().click(); await rest(1200);
	const p0 = await side(), fr = await fits(); await page.mouse.move(300, 500); await rest(1400);
	check(p0.open && !p0.left && (await look()).on, '選ぶ欄は、初めは右。因子周回の欄が開いているあいだは集まったまま', p0);
	await S('[data-a="side"]').click(); await rest(800);
	const p1 = await side(), fl = await fits(); await shot('side-left');
	check(p1.open && p1.left && p1.fits && p1.saved === 'left' && await page.evaluate(() => UmaPc.shell.root.activeElement.dataset.a) === 'side', '「左へ」で欄が左に移り、覚える', p1);
	check(fr.ok === true && fl.ok === true, '選ぶ欄を開いても、左右どちらでも、枠がついてくる', { fr, fl });
	await S('#us-pan .x').click(); await far(); await rest(2000);
	check(!(await look()).on, '欄を閉じて離れると、元の並びに戻る');
	await S('.u-card[data-a="card"]').first().click(); await rest(900);
	check((await side()).left && !(await look()).on, '本育成のサポカの欄も、同じ側に出る');
	await S('[data-a="side"]').click(); await rest(700); check(!(await side()).left, '「右へ」で右に戻る'); await S('#us-pan .x').click(); await rest(600);

	/* ---- 因子周回が空 ---- */
	await page.evaluate(() => { const B = UmaPc.bridge.sets; B.getCurrent().set.skillIds.slice().forEach((id) => B.ops.removeSkillFromEditing(id)); UmaPc.shell.refreshAll('changed'); });
	await far(); await rest(900); await watch(); await lane(); await rest(1500);
	const e1 = await look(), en = await seen(); await far(); await rest(1200);
	check(!e1.on && en === 0 && e1.ring === null && !e1.wait, '因子周回のスキルが無いときは、合わせても何も動かない', { en });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.evaluate(() => { const c = UmaSkillDeckCore, O = UmaPc.bridge.sets.ops; O.commitAddPlan('検査', { add: c.taggedSkillPool().map((x) => x.id).filter((id) => !O.blockedReasonOf(id, 'filter')).slice(0, 8) }); UmaPc.shell.refreshAll('changed'); });
	await rest(900); await far(); await rest(300);
	const calm = page.evaluate(() => new Promise((ok) => { const r = UmaPc.shell.root, o = new Set(), t0 = performance.now(); const k = () => { const l = r.querySelector('#us-ring path'); if (l && !UmaPc.umastar.gather) o.add((+l.style.opacity).toFixed(2) + (l.style.strokeDashoffset ? '伸' : '')); if (UmaPc.umastar.gather || performance.now() - t0 > 4000) ok([...o]); else requestAnimationFrame(k); }; k(); }));
	await lane();
	const cs = await calm; await rest(300);
	check(cs.join() === '0.00,0.33,0.67' || cs.join() === '0.00,0.33,0.67,1.00', '「動きを減らす」設定では、線は伸びず、3段階で濃くなる', cs);
	const steps = await page.evaluate(() => new Promise((ok) => { const r = UmaPc.shell.root, o = new Set(), t0 = performance.now(); const k = () => { const g = r.querySelector('#us-ring'); o.add(g.firstChild ? (+getComputedStyle(g).opacity).toFixed(2) : 'なし'); if (performance.now() - t0 < 2000) requestAnimationFrame(k); else ok([...o]); }; r.querySelector('.pc').dispatchEvent(new PointerEvent('pointerleave')); k(); }));
	check(steps.includes('なし') && steps.length >= 4 && steps.length <= 6, '「動きを減らす」設定では、枠は段階的に薄くなって戻る', steps);
	await page.emulateMedia({ reducedMotion: 'no-preference' });
}
