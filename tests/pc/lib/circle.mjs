// 「◎を○のまま取る」を続けて切り替える検査。新しい画面の行の名前の最後の「◎」「○」を押し、今の画面の名前・合計・保存と比べる。
// 使い方: await circleChecks(page, check)（run-pc-parity.mjs から。page は新しい画面を開いたもの）
export async function circleChecks(page, check, shot = async () => {}) {
	const S = (q) => page.locator('#pc-root').locator(q), rest = (ms) => page.waitForTimeout(ms || 250);
	// 切り替えられるスキルが、本育成と因子周回に6つ以上あり、両方にあるものも1つ以上ある編成
	const made = await page.evaluate(() => {
		const c = UmaSkillDeckCore, X = c.screen, B = UmaPc.bridge, src = c.getTrainingSources(), umaId = 'uma-0016', O = B.sets.ops;
		if (B.sets.getCurrent().templateId) O.selectSet('');
		O.resetDraft();
		c.outside.setRace(c.getUpcomingRaces().find((x) => x.selectable !== false));
		B.roster.ops.setFilter('style', 'senko'); B.roster.ops.setUma(umaId);
		const all = src.supportCard.entries.filter((x) => x.rarity === 'SSR' && !c.umaSharedCharasOf(umaId, x).length), ids = [], used = new Set();
		const cands = (L) => { const r = Object.assign({}, B.roster.getRoster(), { cardIds: L }); return [...X.visiblePartOf(r, X.rosterSkillResultOf(r)).circleCandidates.keys()]; };
		while (ids.length < 6) {
			let best = null, top = -1;
			const full = cands(ids).length >= 6;
			for (const x of all) { const who = c.charactersOfCard(x); if (who.some((n) => used.has(n))) continue; const n = (full ? -1 : 1) * cands(ids.concat(x.id)).length + 99; if (n > top) { top = n; best = x; } }
			ids.push(best.id); c.charactersOfCard(best).forEach((n) => used.add(n));
		}
		B.roster.ops.changeCards(c.sortCardIdsByType(ids));
		const mine = cands(B.roster.getRoster().cardIds), ok = (id) => !O.blockedReasonOf(id, 'filter');
		O.commitAddPlan('検査', { add: mine.filter(ok).slice(0, 2) });
		const n = () => { const f = B.sets.getFactorCircles(); return f ? f.candidates.length : 0; };
		for (const s of c.taggedSkillPool()) { if (n() >= 6) break; if (!B.sets.getCurrent().set.skillIds.includes(s.id) && X.skillPtData.stepUp.nextOf(s.id).length && /○$/.test(s.name) && ok(s.id)) O.addSkill(s.id); }
		return { r: mine, f: B.sets.getFactorCircles().candidates.map((x) => x[0]), both: mine.filter((id) => B.sets.getCurrent().set.skillIds.includes(id)) };
	});
	await rest(700);
	check(made.r.length >= 6 && made.f.length >= 6 && made.both.length >= 1, '◎と○を切り替えられるスキルが、本育成と因子周回に6つ以上、両方にあるものが1つ以上ある', made);
	/** 新しい画面と、今の画面（後ろ）と、保存 */
	const now = () => page.evaluate(() => {
		const q = UmaPc.shell.root, rows = (src) => Object.fromEntries([...q.querySelectorAll(`#us-board .nm[data-src="${src}"]`)].map((b) => [b.dataset.v, b.textContent])), n = (e) => Number(e.textContent.replace(/[^\d]/g, ''));
		const old = {}; document.querySelectorAll('.usd-panel[data-skill-id]').forEach((b) => { old[b.dataset.skillId] = b.querySelector('.usd-panel-namebtn').textContent; });
		return { r: rows('r'), f: rows('f'), old: old, total: n(q.querySelector('#us-total')), oldTotal: n(document.querySelector('[data-usd-el="set-total-num"]')), keepR: UmaPc.bridge.roster.getRoster().keepCircleIds || [], keepF: UmaPc.bridge.sets.getCurrent().set.keepCircleIds || [], cir: q.querySelectorAll('#us-board .cir').length, rows: q.querySelectorAll('#us-board .u-row').length, pop: !q.querySelector('#pop').hidden };
	});
	const oldSame = (s) => { const k = Object.keys(s.f); return k.length > 5 && s.total === s.oldTotal && k.every((id) => s.f[id] === s.old[id]); };
	const cirOf = (id, src) => S(`#us-board .u-row${src === 'f' ? '.fa' : ':not(.fa)'} .cir[data-v="${id}"]`).first();
	const s0 = await now();
	check(oldSame(s0), '因子周回の行の名前（◎と○）と合計が、今の画面と同じ', [s0.total, s0.oldTotal, Object.keys(s0.f).filter((id) => s0.f[id] !== s0.old[id]).map((id) => [s0.f[id], s0.old[id]])]);
	check(made.both.every((id) => s0.r[id] === s0.f[id] && /◎$/.test(s0.f[id])), '本育成と因子周回の両方にあるスキルは、どちらの行でも◎', made.both.map((id) => [s0.r[id], s0.f[id]]));
	check(s0.cir === made.r.length + made.f.length + made.both.length, '押せる「◎」が、切り替えられるスキルの行の全部にある', [s0.cir, made]);

	for (const [src, name] of [['r', '本育成'], ['f', '因子周回']]) for (const n of [3, 6]) {
		let press = 0;
		const ids = made[src].slice(0, n);
		for (const id of ids) { await cirOf(id, src).click(); press++; await rest(); }
		const s = await now(), keep = src === 'r' ? s.keepR : s.keepF;
		check(press === n && ids.every((id) => /○$/.test(s[src][id]) && keep.includes(id)) && keep.length === n && !s.pop && s.total < s0.total && oldSame(s) && s.rows === s0.rows, `${name}の「◎」を${n}回押すと、${n}つが○のまま取るになる（今の画面の名前・合計と同じ。小窓は開かない）`, [press, keep, s.total, s.oldTotal, s.pop]);
		if (n === 6) await shot('circle-' + src);
		for (let i = 0; i < n; i++) { await S('[data-a="undo"]').click(); await rest(); }
		const u = await now();
		check(u.total === s0.total && !u.keepR.length && !u.keepF.length && JSON.stringify([u.r, u.f]) === JSON.stringify([s0.r, s0.f]), `${name}：「元に戻す」を${n}回押すと、全部◎に戻る`, [u.total, s0.total]);
	}
	/* 両方にあるもの・もう一度押す・名前を押す・カーソル */
	const both = made.both[0];
	await cirOf(both, 'f').click(); await rest();
	const b1 = await now();
	check(b1.keepR.includes(both) && !b1.keepF.length && /○$/.test(b1.r[both]) && b1.r[both] === b1.f[both] && oldSame(b1), '両方にあるスキルは、因子周回の行で押しても本育成の側が変わり、どちらの行も○になる', [b1.keepR, b1.keepF, b1.r[both], b1.f[both]]);
	await cirOf(both, 'f').click(); await rest();
	check((await now()).total === s0.total, 'もう一度押すと、◎に戻る');
	const id = made.r.find((x) => !made.both.includes(x)), nm = S(`#us-board .u-row:not(.fa) .nm[data-v="${id}"]`).first();
	await page.mouse.move(5, 5); await rest(200);
	await nm.hover({ position: { x: 6, y: 9 } }); await rest(350);
	const t1 = await S('#us-tip').innerText();
	const plain = await page.evaluate(() => [...UmaPc.shell.root.querySelectorAll('#us-board .u-row')].map((r) => getComputedStyle(r).boxShadow));
	await cirOf(id, 'r').hover(); await rest(350);
	const t2 = await S('#us-tip').innerText(), box = await page.evaluate(() => { const q = UmaPc.shell.root, R = [...q.querySelectorAll('#us-board .u-row')]; return R.map((r) => [getComputedStyle(r).boxShadow, !!r.querySelector('.cir')]); });
	check(t1.length > 5 && !/押すと/.test(t1) && t2.startsWith(t1.trim()) && /押すと、○のまま取る/.test(t2), '名前にカーソルを当てた小窓は前のまま、「◎」の上だけ「押すと、○のまま取る」が付く', [t1, t2]);
	check(box.every(([sh, cir], i) => (sh !== plain[i]) === cir) && box.filter((x) => x[1]).length === s0.cir, '「◎」にカーソルを当てると、切り替えられる行だけに枠が付く', box.map((x, i) => [i, x[1], x[0] !== plain[i]]).filter((x) => x[1] !== x[2]));
	await nm.click({ position: { x: 6, y: 9 } }); await rest();
	const p = await now();
	check(p.pop && p.total === s0.total && (await S('#pop .pc-pop-head b').innerText()).length > 1, '「◎」を外して名前を押すと、いつもの小窓が開く（切り替わらない）');
	await S('#pop .x').click(); await rest();

	/* 今の画面との行き来・開き直し */
	const pair = [made.r.find((x) => x !== both), made.f[0]];
	await cirOf(pair[0], 'r').click(); await rest(); await cirOf(pair[1], 'f').click(); await rest();
	const a = await now();
	await page.locator('#pc-switch button').click(); await rest(900);
	check(await page.evaluate((k) => !UmaPc.isActive() && document.querySelector('.usd-panel[data-skill-id="' + k + '"] .usd-panel-namebtn').textContent.endsWith('○'), pair[1]), '今の画面に切り替えると、○のまま');
	await page.locator('#pc-switch button').click(); await rest(900);
	const b = await now(), key = (s) => JSON.stringify([s.r, s.f, s.total, s.keepR, s.keepF]);
	check(key(a) === key(b), '新しい画面に戻っても、同じ', [a.total, b.total]);
	await page.reload({ waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await rest(1200);
	const c = await now();
	check(key(a) === key(c) && oldSame(c), 'ページを開き直しても、同じ', [a.total, c.total, c.keepR, c.keepF]);
}
