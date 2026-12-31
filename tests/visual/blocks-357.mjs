// T357（2026-12-27）の検査。Deck (αテスト) の表の使い勝手。
//  (1) 表示の★1以上・★2以上は両方OFFにできる（全部の行）。前のデータの読み替え
//  (2) 誰も持たない行は赤、反映中のサポカで得られる行は青（青が優先）
//  (3) オススメサポの「効率」の選び方
//  (4) 効率の段階（sp70緑17種・2段目・3段目）
//  (5) 帯の「親＋サポカ」と未所持スキルの数を足すと135
//  (6) 開き直しても、親A・親Bと絞り込み・並びが残る（消した親は外れる・表ごとに別）
// run-smoke.mjs の末尾から register357() で呼ばれる（`npm run test:visual -- --only=T357`）。
import fs from 'node:fs';
import path from 'node:path';

export async function register357({ block, assert, browser, base, REPO_ROOT }) {
	const json = (p) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, p), 'utf8'));
	const LIST = json('data/skill-efficiency.json').entries.filter((e) => e.skillId && e.efficiency >= 4.4).map((e) => e.skillId);
	const UMAS = json('data/training-umamusume.json').entries.slice(0, 12).map((u) => u.id);
	// 合成の親4人。親 k は、一覧の位置を 9 で割った余りが k のスキルを★1で持つ（親1だけは余り4を★2で持つ）。余り5〜8は誰も持たない
	const person = (uma, skills) => ({ uma, green: null, blue: ['speed', 3], red: ['long', 3], skills, genes: {}, sheet: {}, img: null });
	const has = (k, star) => Object.fromEntries(LIST.filter((_, i) => i % 9 === k).map((id) => [id, star]));
	const FOUR = [0, 1, 2, 3].map((k) => [person(UMAS[k * 3], Object.assign(has(k, 1), k ? {} : has(4, 2))), person(UMAS[k * 3 + 1], {}), person(UMAS[k * 3 + 2], {})]);
	const rest = (...r) => LIST.filter((_, i) => r.includes(i % 9)).length;

	const open = async ({ w = 1280, h = 5200, theme = 'light' } = {}) => {
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700 });
		const page = await ctx.newPage(); const errors = [];
		page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		const go = async (q = 'mode=exam') => { await page.goto(base + '/deck-alpha.html?theme=' + theme + (q ? '&' + q : '')); await page.waitForFunction(() => window.__deckAlpha); await page.waitForTimeout(150); };
		await go();
		await page.addScriptTag({ url: 'js/deck-alpha-send.js' });
		for (const f of FOUR) await page.evaluate(([f, T]) => UmaDeckSend.register({ format: 'uma-deck-send', from: 'exam', send: T, owner: 'self', persons: f }), [f, LIST]);
		await go();
		/** 表の行: スキル名の欄の色の印（z0＝誰も持たない・zs＝サポカ） */
		const rows = () => page.evaluate(() => { const t = [...document.querySelectorAll('#vl th[data-r]')]; return { n: +/(\d+)種/.exec(document.querySelector('#vc .cnt').innerText)[1], drawn: t.length, z0: t.filter((e) => e.classList.contains('z0')).length, zs: t.filter((e) => e.classList.contains('zs')).length, both: t.filter((e) => e.classList.contains('z0') && e.classList.contains('zs')).length, td: document.querySelectorAll('#vb td.z0').length }; });
		const st = () => page.evaluate(() => { const { S } = window.__deckAlpha; return { only: S.settings.only, th: S.settings.th, A: S.A, B: S.B, onlyMiss: S.onlyMiss, six: S.six, rs: S.rs, cs: S.cs, q: S.sf.q, owner: [...S.pf.owner], pressed: [...document.querySelectorAll('[data-th]')].map((b) => b.getAttribute('aria-pressed')).join(), dot: !document.getElementById('dotView').hidden, mode: S.mode }; });
		const star = (v) => page.evaluate((v) => document.querySelector('[data-th="' + v + '"]').click(), v);
		const pick = async (A, B) => page.evaluate(([a, b]) => { const { S, renderAll } = window.__deckAlpha; const ids = S.doc.parents.slice().sort((x, y) => x.no - y.no).map((p) => p.id); S.A = a == null ? null : ids[a]; S.B = b == null ? null : ids[b]; renderAll(); return [S.A, S.B]; }, [A, B]);
		const save = () => page.waitForTimeout(400);
		return { ctx, page, errors, go, rows, st, star, pick, save };
	};
	const reflect = async (page) => { await page.click('#supBtn'); await page.click('#sheet [data-mk="rec"]'); await page.waitForSelector('#sheet [data-on]'); await page.click('#sheet [data-on]'); await page.waitForTimeout(150); };

	await block('T357(1) Deck の★1以上・★2以上: 両方OFFで全部の行・ONで持つ行だけ・前のデータの読み替え', async () => {
		const { ctx, page, errors, go, rows, st, star, save } = await open();
		const s0 = await st(), r0 = await rows();
		assert(s0.only === 0 && s0.pressed === 'false,false' && !s0.dot && r0.n === LIST.length && r0.drawn === LIST.length, 'T357(1) はじめは両方OFFで、135種が全部出る', { s0, r0 });
		await star(1); const s1 = await st(), r1 = await rows();
		assert(s1.only === 1 && s1.pressed === 'true,false' && s1.dot && r1.n === LIST.length - rest(5, 6, 7, 8) && r1.z0 === 0, 'T357(1) ★1以上をON: だれかが持つ行だけ', { s1, r1 });
		await star(2); const s2 = await st(), r2 = await rows();
		assert(s2.only === 2 && s2.th === 2 && s2.pressed === 'false,true' && r2.n === rest(4), 'T357(1) ★2以上をON: ★2で持つ行だけ', { s2, r2 });
		await star(2); const s3 = await st(), r3 = await rows();
		assert(s3.only === 0 && s3.th === 1 && s3.pressed === 'false,false' && r3.n === LIST.length, 'T357(1) もう一度押すとOFF', { s3, r3 });
		for (const [th, want] of [[2, 2], [1, 0]]) {
			await page.evaluate(async (th) => { const S = window.__deckAlpha.S.settings; delete S.only; delete S.view; S.th = th; await DeckAlpha.store.putMeta('settings', S); }, th);
			await save(); await go(); const s = await st();
			assert(s.only === want, 'T357(1) 前のデータ（基準が★' + th + '以上）は' + (want ? '★2以上のONとして' : '両方OFFとして') + '読む', s);
		}
		assert(errors.length === 0, 'T357(1) コンソールのエラー0', errors);
		await ctx.close();
	});

	for (const theme of ['light', 'dark']) await block('T357(2)(5) Deck の行の色と帯の数（' + theme + '）: 赤＝誰も持たない・青＝サポカ（優先）・親＋サポカ＋未所持＝135', async () => {
		const T = 'T357(2)(5) ' + theme + ' ';
		const { ctx, page, errors, rows, pick } = await open({ theme });
		const nobody = rest(5, 6, 7, 8), r0 = await rows();
		assert(r0.z0 === nobody && r0.zs === 0 && r0.td === nobody * 4, T + '誰も持たない行は、名前の欄もマスも赤の印', r0);
		await pick(0, 1); await reflect(page);
		const r1 = await rows(), sup = await page.evaluate(() => window.__deckAlpha.S.settings.sup.skills.length);
		assert(r1.zs > 0 && r1.zs <= sup && r1.both === 0 && r1.z0 < nobody, T + 'サポカで得られる行は青の印。赤とは重ならない', { r1, sup });
		const band = await page.evaluate(() => ({ cov: document.getElementById('cov').innerText.replace(/\s+/g, ''), miss: +/未所持スキル(\d+)種/.exec(document.getElementById('miss').textContent)[1], legend: !document.getElementById('lgSup').hidden }));
		const m = /^(\d+)親＋(\d+)サポカ\/(\d+)$/.exec(band.cov) || [];
		assert(+m[3] === LIST.length && +m[1] + +m[2] + band.miss === LIST.length && +m[2] > 0 && band.legend, T + '帯の「親＋サポカ」と未所持スキルの数を足すと135', band);
		const c = await page.evaluate(() => { const bg = (sel) => getComputedStyle(document.querySelector(sel)).backgroundColor; return { z0: bg('#vl th.z0'), zs: bg('#vl th.zs') }; });
		assert(c.z0 !== c.zs && c.z0 !== 'rgba(0, 0, 0, 0)' && c.zs !== 'rgba(0, 0, 0, 0)', T + '赤と青は別の地の色', c);
		assert(errors.length === 0, T + 'コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T357(3) Deck のオススメサポ: 「効率」の選び方は、効率の合計が種類数の選び方以上になり、開き直しても残る', async () => {
		const { ctx, page, errors, go, pick, save } = await open({ h: 900 });
		await pick(0, 1);
		const read = () => page.evaluate(() => { const s = document.querySelector('.supset[aria-pressed="true"]'), t = s.innerText.replace(/\s+/g, ''), v = s.querySelector('b').textContent + ' ' + s.querySelector('small').textContent, m = /(\d+)\/(\d+)種/.exec(v) || []; return { t, got: +m[1], miss: +m[2], eff: +(/効率([\d.]+)/.exec(v) || [])[1], on: s.dataset.by, g: [...document.querySelectorAll('#sheet .supg')].map((e) => e.innerText.replace(/\s+/g, ' ')) }; });
		await page.click('#supBtn'); await page.click('#sheet [data-mk="rec"]'); await page.waitForSelector('#supN'); const a = await read();
		await page.click('.supset[data-by="eff"]'); await page.waitForSelector('.supset[data-by="eff"][aria-pressed="true"]'); const b = await read();
		assert(a.on === 'kind' && b.on === 'eff' && b.miss === a.miss && b.eff >= a.eff && b.got <= a.got, 'T357(3) 効率を選ぶと、効率の合計は下がらず、種類数は増えない', { a, b });
		assert(a.g.every((x) => /^＋\d+種 ?\d+\.\d$/.test(x)) && b.g.every((x) => /^＋\d+\.\d ?\d+種$/.test(x)), 'T357(3) カードの数は、選び方の数を大きく出す', { a: a.g, b: b.g });
		await page.click('#sheet [data-close]'); await save(); await go(); await page.click('#supBtn'); await page.click('#sheet [data-mk="rec"]'); await page.waitForSelector('#supN');
		assert((await read()).on === 'eff', 'T357(3) 開き直しても選び方が残る', await read());
		assert(errors.length === 0, 'T357(3) コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T357(4) Deck の効率の段階: sp70緑17種・2段目 6.63〜5.88・3段目 5.38〜4.41', async () => {
		const { ctx, page, errors } = await open({ w: 360, h: 800 });
		await page.click((await page.$('.vh th[data-c="0"] .diag-b')) ? '.vh th[data-c="0"] .diag-b' : '.vh th[data-c="0"]'); await page.waitForSelector('#sheetIn .eftier');
		const t = await page.evaluate(() => [...document.querySelectorAll('#sheetIn .eftier .tgr')].map((r) => [...r.querySelectorAll('.tgl small')].map((e) => e.textContent)));
		const all = t.map((x) => +/\/(\d+)種/.exec(x[1])[1]);
		assert(t.length === 3 && /^sp70緑 /.test(t[0][0]) && t[1][0] === '効率6.63〜5.88' && t[2][0] === '効率5.38〜4.41', 'T357(4) 段階の見出し', t);
		assert(all[0] === 17 && all.reduce((a, b) => a + b, 0) === LIST.length, 'T357(4) 3段の種数（17種と、残りで135種）', all);
		const over = await page.evaluate(() => { const e = document.getElementById('sheet'); return Math.max(e.scrollWidth - e.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth); });
		assert(over <= 0, 'T357(4) 360px で横スクロールなし', over);
		assert(errors.length === 0, 'T357(4) コンソールのエラー0', errors);
		await ctx.close();
	});

	await block('T357(6) Deck の開き直し: 親A・親B・絞り込み・並びが残る・表ごとに別・消した親は外れる', async () => {
		const { ctx, page, errors, go, st, pick, save } = await open({ h: 900 });
		const ab = await pick(2, 1);
		await page.evaluate(() => { const { S, renderAll } = window.__deckAlpha; S.rs = 'eff'; S.cs = 'owner'; S.onlyMiss = true; S.six = true; S.pf.owner.add('self'); S.sf.q = 'の'; renderAll(); });
		await save(); await go(); const a = await st();
		assert(a.A === ab[0] && a.B === ab[1] && a.rs === 'eff' && a.cs === 'owner' && a.onlyMiss && a.six && a.owner.join() === 'self' && a.q === 'の' && (await page.inputValue('#sf-q')) === 'の', 'T357(6) 開き直しても同じ選択・絞り込み・並び', a);
		// UmaStar の表は別の記憶
		await page.evaluate(() => window.__deckAlpha.switchMode('star')); await save(); await go(''); const s = await st();
		assert(s.mode === 'star' && s.A === null && s.B === null && !s.onlyMiss && s.q === '', 'T357(6) UmaStar の表には持ち込まない', s);
		await page.evaluate(() => window.__deckAlpha.switchMode('exam')); const back = await st();
		assert(back.A === ab[0] && back.B === ab[1] && back.q === 'の', 'T357(6) UmaExam の表に戻すと残っている', back);
		// 親A を消してから開き直す
		await page.evaluate(async (id) => { await DeckAlpha.store.deleteParent(id); }, ab[0]);
		await go(); const d = await st();
		assert(d.A === null && d.B === ab[1], 'T357(6) 消した親は外れ、残りはそのまま', d);
		// 知らない値は捨てる
		await page.evaluate(async () => { const S = window.__deckAlpha.S.settings; S.view = { exam: { A: 'x', B: 5, rs: 'zz', cs: null, pf: 'bad', sf: { cat: 'x', q: 3 } }, star: 'bad' }; await DeckAlpha.store.putMeta('settings', S); });
		await go(); const u = await st();
		assert(u.A === null && u.B === null && u.rs === 'def' && u.cs === 'def' && u.q === '', 'T357(6) 壊れた値でも、はじめの状態で開く', u);
		assert(errors.length === 0, 'T357(6) コンソールのエラー0', errors);
		await ctx.close();
	});
}
