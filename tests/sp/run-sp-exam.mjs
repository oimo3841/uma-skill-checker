// スマホ版の UmaExam の検査。使い方: node tests/sp/run-sp-exam.mjs --part=settings|read|video [--shots=出力フォルダ]
// settings：同じ操作を今の画面と新しい画面でして、対象スキルの数・一覧・コピーの文・保存した中身が同じになるか。大きさと明暗のはみ出し。印が切なら今の画面のまま。
// read：同じ画像を読んで、照合・結合画像・コピー・Deck への登録が同じになるか。画像は test-images/ の実物（Git に入れない。UMA_PC_IMPORT_SETS でも渡せる）。
// video：作り物の動画を取り込んで、結合画像と枠に入る枚数が今の画面と同じになり、結果の小窓の中に出るか。
// test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { SYNTH85 } from '../visual/blocks-100.mjs';
import { FACTOR } from '../visual/blocks-189.mjs';
import { closeNews } from '../pc/lib/news.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const part = arg('part') || 'settings', shots = arg('shots');
let A = [], B = [];
if (part === 'read') {
	const DIRS = (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5,2026-09-17_1').split(',').map((d) => 'test-images/' + d);
	if (!DIRS.every((d) => fs.existsSync(d))) { console.error('画像が無いので検査できません: ' + DIRS.join('・')); process.exit(3); }
	[A, B] = DIRS.map((d) => fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).sort().map((f) => d + '/' + f));
}
const PICK = [[0, A], [1, B], [3, B]];
const lock = acquireLock('tests/sp/run-sp-exam.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 500))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);

async function open(isNew) {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
	await ctx.addInitScript((n) => { if (sessionStorage.getItem('t')) return; sessionStorage.setItem('t', '1'); if (n) { localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); } }, isNew);
	const page = await ctx.newPage(), errors = [], urls = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	page.on('request', (r) => urls.push(r.url()));
	await page.goto(server.base + '/exam.html', { waitUntil: 'load' });
	await page.waitForFunction(() => { try { return skillList.length > 0; } catch (e) { return false; } }, null, { timeout: 60000 });
	if (isNew) await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.sx-opt'), null, { timeout: 60000 });
	if (isNew) await closeNews(page);
	await page.waitForTimeout(1500);
	return { page, errors, urls, R: (q) => page.locator('#sp-root').locator(q) };
}
const shot = async (o, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await o.page.waitForTimeout(350); await o.page.screenshot({ path: path.join(shots, name + '.png') }); } };

/** 対象スキルの状態：数・一覧・コピーの文・保存した中身 */
const target = (p) => p.evaluate(() => {
	renderSkillCopyTextarea();
	const s = targetListSummary();
	return {
		mode: targetScopeMode, head: '対象スキル ' + s.skills + '種' + targetListExtraNote(s), sum: s.skills + targetListExtraNote(s), list: skillList.length,
		counts: ['default', 'expanded', 'curated', 'efficiency'].map((v) => document.getElementById('scope-count-' + v).textContent),
		rows: buildSkillRegistryRows(true).map((r) => [r.name, r.state, r.milli]),
		copy: document.getElementById('skill-copy-textarea').value,
		ls: Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('uma-exam') && !/-notice$/.test(k)).sort().map((k) => [k, localStorage.getItem(k)]))
	};
});

/** 見えている枠の中で、画面の幅をはみ出す物と、下の帯の位置 */
const fits = (p) => p.evaluate(() => {
	const r = UmaPc.shells.sp.root, bar = r.querySelector('.spi-bar').getBoundingClientRect(), sc = r.querySelector('.spi-scroll');
	const wide = [...r.querySelectorAll('#app button,#app .slot,#app .eff-bar,#pop button,#pop table')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > innerWidth + 1 || b.left < -1); }).map((e) => e.className);
	return { x: document.documentElement.scrollWidth - innerWidth, wide: wide, barBottom: Math.round(bar.bottom), h: innerHeight, rest: sc.scrollHeight - sc.clientHeight };
});
const SIZES = [[390, 844], [360, 640], [430, 932], [844, 390]];

async function settingsPart() {
	const o = await open(false), n = await open(true), R = n.R;
	const same = async (name) => {
		await n.page.waitForTimeout(500);
		const a = await target(o.page), b = await target(n.page);
		Object.keys(a).forEach((k) => { if (!eq(a[k], b[k])) check(false, `${name}：${k} が今の画面と同じ`, [a[k], b[k]]); });
		check(eq(a, b), `${name}：対象スキルの数・一覧・コピーの文・保存が今の画面と同じ（${a.sum}）`);
		check(await R('.sx-h h2').textContent() === a.head, `${name}：見出しの数が同じ`, [await R('.sx-h h2').textContent(), a.head]);
		return a;
	};
	const scope = async (v) => { await o.page.evaluate((v) => setTargetScopeMode(v), v); await R(`[data-scope="${v}"]`).click(); await o.page.waitForTimeout(600); };
	// 「効率を指定」の種数は、新しい画面では開いたときに読む（PC版と同じ）。今の画面もそろえて読んでから比べる
	await o.page.evaluate(() => loadEffData().then(() => renderTargetScopeControls()));
	await same('開いたまま');
	for (const v of ['expanded', 'curated', 'efficiency', 'default']) {
		await scope(v);
		await same('範囲 ' + v);
	}
	await scope('efficiency');
	for (const [i, label] of [[1, '2つめ'], [3, '4つめ']]) {
		await o.page.evaluate((i) => toggleEffTier(i), i);
		await n.page.locator('.eff-hit').nth(i).click();
		await same(`効率の${label}の区間を切り替え`);
	}
	await R('[data-open="reg"]').click();
	await R('.sx-reg').waitFor();
	const a = await target(n.page);
	check(await R('.sx-reg > div').count() === a.rows.length, '一覧の行の数が同じ', [await R('.sx-reg > div').count(), a.rows.length]);
	await R('.sx-regfoot button').click();
	await n.page.waitForTimeout(300);
	check((await n.page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n') === a.copy, '「スキル名をコピー」の中身が同じ');
	await R('#pop .u-seg button').nth(1).click();
	await o.page.evaluate(() => toggleRegistrySort());
	await same('効率の高い順');
	await R('#pop .x').click();
	await R('[data-open="reg"]').click();
	await R('#pop .u-seg button').nth(0).click();
	await o.page.evaluate(() => toggleRegistrySort());
	await R('#pop .x').click();
	await scope('default');
	const FACTORS = [['シナリオ因子', 'setScenarioFactorsAll'], ['遺伝子', 'setAptitudeGenesAll'], ['レース因子', 'setRaceFactorsOn'], ['その他因子', 'setOtherFactorsOn']];
	for (const [label, fn] of FACTORS) {
		await o.page.evaluate((f) => window.eval(f)(true), fn);
		await R('.sx-f').filter({ hasText: label }).locator('input').check();
		await same(label + 'を入れる');
	}
	await R('.sx-f button').first().click();
	check((await R('.sx-tags span').count()) > 10, '因子の「?」で一覧が出る');
	await R('#pop .x').click();
	for (const [label, fn] of FACTORS) {
		await o.page.evaluate((f) => window.eval(f)(false), fn);
		await R('.sx-f').filter({ hasText: label }).locator('input').uncheck();
		await same(label + 'を外す');
	}

	/* 大きさと明暗 */
	for (const [w, h] of SIZES) {
		for (const scheme of ['light', 'dark']) {
			await n.page.emulateMedia({ colorScheme: scheme });
			await n.page.setViewportSize({ width: w, height: h });
			for (const v of ['default', 'curated', 'efficiency']) {
				await R(`[data-scope="${v}"]`).click();
				await n.page.waitForTimeout(500);
				const f = await fits(n.page);
				check(f.x <= 0 && f.wide.length === 0 && f.barBottom <= f.h, `${w}×${h} ${scheme} ${v}：はみ出さず、開始のボタンが見える（中で送る長さ ${f.rest}px）`, f);
				if (v !== 'curated') await shot(n, `${w}x${h}-${scheme}-${v}`);
			}
			await R('[data-scope="default"]').click();
			await R('.sx-confbtn').click();
			await n.page.waitForTimeout(500);
			check((await fits(n.page)).wide.length === 0, `${w}×${h} ${scheme}：設定の小窓がはみ出さない`);
			await shot(n, `${w}x${h}-${scheme}-conf`);
			await R('#pop .x').click();
		}
	}
	/* 動画の入れ方・本育成結果・因子選択（部品は js/sp/import/）。どの大きさでも開けて、はみ出さない */
	await n.page.emulateMedia({ colorScheme: 'light' });
	for (const [w, h] of SIZES) {
		await n.page.setViewportSize({ width: w, height: h });
		await n.page.waitForTimeout(400);
		await R('.spi-h .u-seg button').nth(1).click();
		await n.page.waitForTimeout(600);
		const f = await fits(n.page);
		check(await R('[data-video="0"]').isVisible() && f.wide.length === 0 && f.barBottom <= f.h, `${w}×${h} 動画：「動画を選ぶ」が出て、はみ出さない（中で送る長さ ${f.rest}px）`, f);
		await shot(n, `${w}x${h}-video`);
		for (const [k, label] of [['result', '本育成結果'], ['select', '因子選択']]) {
			await R(`[data-solo-open="${k}"]`).click();
			await n.page.waitForTimeout(600);
			check(await R('.spi-solo').isVisible() && (await fits(n.page)).wide.length === 0, `${w}×${h}：${label}の小窓が開いて、はみ出さない`);
			await shot(n, `${w}x${h}-${k}`);
			await R('#pop .x').click();
			await n.page.waitForTimeout(300);
		}
		await R('.spi-h .u-seg button').nth(0).click();
		await n.page.waitForTimeout(300);
	}
	await n.page.setViewportSize({ width: 360, height: 640 });
	await n.page.waitForTimeout(400);
	await R('[data-open="reg"]').click(); await shot(n, '360-reg');
	await R('#pop .x').click();

	/* 印が切なら、今の画面のまま */
	const off = o.urls.filter((u) => /\/js\/sp\/(?!shell|pager)|\/css\/sp\/(?!base)/.test(u));
	check(off.length === 0 && !(await o.page.evaluate(() => { const e = document.getElementById('sp-root'); return !!e && getComputedStyle(e).display !== 'none'; })), '印が切なら、スマホの新しい画面は読み込まれず、今の画面のまま', off.slice(0, 3));
	check(o.errors.length + n.errors.length === 0, 'エラー0', o.errors.concat(n.errors).slice(0, 4));
}

async function readPart() {
	const o = await open(false), n = await open(true), R = n.R;
	const idle = async (p) => { await p.waitForTimeout(500); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy, null, { timeout: 240000, polling: 300 }); await p.waitForTimeout(800); };
	const snap = (p) => p.evaluate(async () => {
		const png = [];
		for (const i of document.querySelectorAll('#stitch-result-content img')) png.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(i.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join(''));
		return { png: png, copy: document.getElementById('copy-data').value, list: resultSkillList().slice(), read: personResults.map((r) => r && { found: [...r.detectedSkills].sort(), stars: Object.entries(r.skillStars).sort() }), found: [1, 2, 3, 4, 5, 6].map((k) => { const e = document.getElementById('stat-found-' + k); return e ? e.textContent : null; }) };
	});
	const parents = (p) => p.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.map((x) => { const y = Object.assign({}, x); delete y.id; delete y.date; delete y.img; delete y.edited; delete y.mark; return y; }); });
	// 「めろっぷ！拡張」は読み取りの前に入れる（今の画面と同じく、読んだあとで専用のコピーが出る）
	await R('.sx-confbtn').click();
	await R('.sx-conf label').filter({ hasText: 'めろっぷ！拡張' }).locator('input').check();
	await R('#pop .x').click();
	await o.page.evaluate(() => setMelopMode(true));
	for (const [k, f] of PICK) {
		const [ch] = await Promise.all([n.page.waitForEvent('filechooser'), R(`.spi .slot[data-slot="${k}"]`).click()]);
		await ch.setFiles(f);
		await o.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'sp-imp-in'; document.body.appendChild(i); });
		await o.page.setInputFiles('#sp-imp-in', f);
		await o.page.evaluate((k) => { const i = document.getElementById('sp-imp-in'); addPersonFiles(k, Array.from(i.files)); i.remove(); }, k);
	}
	await n.page.waitForTimeout(800);
	await shot(n, '390-picked');
	await o.page.evaluate(() => { processImagesAndStitch(); });
	await R('[data-run="stitch"]').click();
	await n.page.waitForTimeout(1500);
	check(await R('.spi-prog').isVisible() && await n.page.evaluate(() => UmaPc.switchLocked), '読み取り中は進み具合が出て、新旧の切り替えは止まる');
	await idle(o.page); await idle(n.page);
	const a = await snap(o.page), b = await snap(n.page);
	Object.keys(a).forEach((k) => check(eq(a[k], b[k]) && (k !== 'png' || a.png.length === 2), `読み取り：${k} が今の画面と同じ`, [a[k], b[k]]));
	await R('.sx-res').waitFor({ timeout: 10000 });
	check(!(await n.page.evaluate(() => UmaPc.switchLocked)), '読み終わると結果の小窓が開き、切り替えが戻る');
	await shot(n, '390-res-img');

	/* 照合結果の表 */
	await R('.spi-tabs button:text-is("照合結果")').click();
	const expect = await o.page.evaluate(() => resultSkillList().map((name) => [name, [0, 1, 2, 3, 4, 5].map((k) => (personResults[k] ? starsFor(k, name) : undefined))]));
	const got = {};
	for (const s of [0, 1]) {
		await R('.spi-main > .u-seg button').nth(s).click();
		for (const [name, ...v] of await R('.sx-rt tbody tr').evaluateAll((L) => L.map((tr) => [tr.cells[0].lastChild.textContent, ...[...tr.cells].slice(1).map((c) => c.textContent)]))) (got[name] = got[name] || []).push(v);
	}
	const want = (s, v) => (v === null ? '?' : v ? String(v) : '');
	const bad = expect.filter(([name, vals]) => {
		const g = got[name] || [];
		const who = [[0, 1], [3]];
		return !who.every((ks, s) => ks.every((k, i) => (g[s] || [])[i] === want(s, vals[k])));
	});
	check(expect.length > 100 && !bad.length, `照合結果の ${expect.length} 行が、今の画面の結果と同じ`, bad.slice(0, 3).map(([x]) => [x, got[x]]));
	await shot(n, '390-res-tbl');
	const hi = await R('.sx-hi tbody tr').allTextContents();
	check(hi.length === 2, 'ハイライトの表が出る', hi);
	await R('.sx-res .spi-body button:text-is("59種個別")').click();
	await o.page.evaluate(() => setCountMode('individual'));
	await n.page.waitForTimeout(500);
	check(await n.page.evaluate(() => localStorage.getItem('uma-exam-count-mode')) === 'individual', '緑の数え方の保存が今の画面と同じ鍵に入る');
	await R('.sx-res .spi-body button:text-is("★の数をコピー（3列）")').click();
	await n.page.waitForTimeout(300);
	check((await n.page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n') === a.copy, '「★の数をコピー」の中身が今の画面と同じ');
	await R('.sx-res .spi-body button:text-is("めろっぷ用（親Aセット）")').click();
	await n.page.waitForTimeout(500);
	const mn = await n.page.evaluate(() => navigator.clipboard.readText());
	await o.page.evaluate(() => copyMelopSet(0));
	await o.page.waitForTimeout(500);
	check(mn.length > 10 && (await o.page.evaluate(() => navigator.clipboard.readText())) === mn, '「めろっぷ用」の中身が今の画面と同じ', mn.slice(0, 120));

	/* 数え方は元に戻す（数え方を変えた結果は、今の画面と同じく OCR からやり直し） */
	await R('.sx-res .spi-body button:text-is("実質53種（既定）")').click();
	await o.page.evaluate(() => setCountMode('equivalence'));
	await n.page.waitForTimeout(400);

	/* 結合画像の設定を変えて「画像を更新」 */
	await R('.spi-tabs button:text-is("結合画像")').click();
	await o.page.evaluate(() => { setStitchCols(2); refreshStitchedImages(); });
	await R('.sx-res .spi-body button:text-is("2列")').click();
	await n.page.waitForTimeout(300);
	await R('.sx-res .spi-body button:text-is("画像を更新")').click();
	await idle(o.page); await idle(n.page);
	const a2 = await snap(o.page), b2 = await snap(n.page);
	check(!eq(a.png, a2.png) && eq(a2.png, b2.png), '設定を変えて更新した結合画像が、今の画面と同じ', [a2.png, b2.png]);
	await R('.spi-pic').click(); await n.page.waitForTimeout(500);
	check(await R('.spi-zoom img').isVisible(), '結合画像が拡大できる');
	await n.page.goBack(); await n.page.waitForTimeout(500);
	check(await R('.sx-res').isVisible(), '拡大を「戻る」で閉じると、結果に戻る');

	/* 対象を変えると「もう一度 OCR」の知らせが出る */
	await n.page.goBack(); await n.page.waitForTimeout(500);
	check(await R('.sx-see button').isVisible(), '「戻る」で結果を閉じ、「結果を見る」が出る');

	/* Deck への登録 */
	await o.page.evaluate(() => { sendSetToDeckAlpha(0); });
	await o.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await R('.sx-see button').click();
	await R('.spi-main > .u-seg button').nth(0).click();
	await R('.spi-act [data-deck="0"]').click();
	await n.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await n.page.waitForTimeout(900);
	const pa = await parents(o.page), pb = await parents(n.page);
	const diff = (x, y, at) => (eq(x, y) ? [] : x && y && typeof x === 'object' && typeof y === 'object' ? [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => diff(x[k], y[k], at + '.' + k)) : [[at, x, y]]);
	check(pa.length === 1 && eq(pa, pb), 'Deck に登録した親の中身が、今の画面で登録したものと同じ', diff(pa, pb, ''));
	await shot(n, '390-res-sent');
	check(await n.page.locator('.dads-band [data-undo]').isVisible(), '登録の帯が出て、取り消せる');
	await n.page.locator('.dads-band [data-undo]').click();
	await n.page.waitForTimeout(900);
	check((await parents(n.page)).length === 0 && await R('.spi-act [data-deck="0"]').count() === 1, '取り消すと、もう一度登録できる');
	await n.page.goBack(); await n.page.waitForTimeout(500);

	/* 大きさと明暗 */
	for (const [w, h] of SIZES) {
		await n.page.setViewportSize({ width: w, height: h });
		await n.page.waitForTimeout(500);
		const f = await fits(n.page);
		check(f.x <= 0 && f.wide.length === 0 && f.barBottom <= f.h, `${w}×${h}：読み取ったあとの画面がはみ出さず、開始のボタンが見える（中で送る長さ ${f.rest}px）`, f);
		await shot(n, `${w}-done`);
		await R('.sx-see button').click();
		for (const tab of ['結合画像', '照合結果']) {
			await R(`.spi-tabs button:text-is("${tab}")`).click();
			await n.page.waitForTimeout(400);
			check((await fits(n.page)).wide.length === 0, `${w}×${h}：結果の「${tab}」がはみ出さない`, (await fits(n.page)).wide.slice(0, 4));
			await shot(n, `${w}-res-${tab === '結合画像' ? 'img' : 'tbl'}`);
		}
		await n.page.goBack(); await n.page.waitForTimeout(400);
	}
	await n.page.setViewportSize({ width: 390, height: 844 });
	await n.page.emulateMedia({ colorScheme: 'dark' });
	await n.page.waitForTimeout(400);
	await R('.sx-see button').click(); await shot(n, '390-d-res-tbl');
	await n.page.goBack(); await n.page.waitForTimeout(400);
	await n.page.emulateMedia({ colorScheme: 'light' });

	/* 今の画面へ切り替え */
	const last = await snap(n.page);
	await n.page.evaluate(() => UmaPc.choose('old'));
	await n.page.waitForTimeout(800);
	check(await n.page.evaluate(() => !!document.querySelector('#deck-alpha-send-note') && !document.querySelector('#deck-alpha-send-note[slot]') && !document.querySelector('#eff-panel[slot]')) && eq(await snap(n.page), last), '今の画面へ切り替えると、借りた部品が戻り、同じ結果が出る');
	check(o.errors.length + n.errors.length === 0, 'エラー0', o.errors.concat(n.errors).slice(0, 4));
}

async function videoPart() {
	const o = await open(false), n = await open(true), R = n.R;
	const dummy = [{ name: 'a.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') }];
	const choose = async (x, click) => { const [ch] = await Promise.all([x.page.waitForEvent('filechooser'), click()]); await ch.setFiles(dummy); };
	const hashOf = (p) => p.evaluate(async () => {
		const img = document.querySelector('#personset-A-wrap .video-result img');
		if (!img) return null;
		await img.decode();
		return [img.naturalWidth, img.naturalHeight, Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(img.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join('')];
	});
	const idle = async (p) => { await p.waitForTimeout(500); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy && !videoBusy, null, { timeout: 200000, polling: 300 }); await p.waitForTimeout(1200); };
	// 動画の中身を、作り物の画に差し替える（どちらの画面も同じもの）
	for (const x of [o, n]) {
		for (const c of [SYNTH85, FACTOR]) await x.page.addScriptTag({ content: c });
		await x.page.evaluate(() => { window.UmaVideoFrames = Object.assign({}, window.UmaVideoFrames, { openSource: async () => window.__fl.src1() }); });
	}
	await R('.spi-h .u-seg button:text-is("動画")').click();
	await n.page.waitForTimeout(600);
	// 今の画面は ② を開く（お知らせは閉じる）
	await o.page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); selectStepTab(2); setUploadMode('video'); });
	await choose(o, () => o.page.click('#personset-A-wrap .video-pick-btn'));
	await choose(n, () => R('[data-video="0"]').click());
	await idle(o.page); await idle(n.page);
	const [a, b] = [await hashOf(o.page), await hashOf(n.page)];
	check(!!a && eq(a, b), '動画から作った画像が、今の画面と同じ', [a, b]);
	const files = await Promise.all([o, n].map((x) => x.page.evaluate(() => persons.map((p) => p.files.length))));
	check(files[0][0] > 0 && eq(files[0], files[1]), '動画から各人の枠に入った枚数が同じ', files);
	check(await R('.sx-res').isVisible() && await n.page.locator('.video-result img').isVisible(), '取り込みが終わると小窓が開き、動画の結合画像が見える', await R('.spi-vres').count());
	await shot(n, '390-video-res');
	check(await n.page.locator('.video-result a.video-dl-btn').isVisible() && await n.page.locator('[data-video-refresh]').count() > 0, '保存と「画像を更新」が小窓の中にある');
	await R('#pop .x').click();
	await n.page.waitForTimeout(600);
	const main = await n.page.evaluate(() => ({ inScroll: !!UmaPc.shells.sp.root.querySelector('.spi-scroll .video-result'), slot: document.querySelector('#personset-A-wrap').getAttribute('slot') }));
	check(!main.inScroll && main.slot === null && await R('.sx-see button').isVisible(), '閉じると画像は元の欄に戻り、画面の縦には置かれず、「結果を見る」が出る', main);
	const f = await fits(n.page);
	check(f.x <= 0 && f.wide.length === 0 && f.barBottom <= f.h, `動画を取り込んだあとも、はみ出さない（中で送る長さ ${f.rest}px）`, f);
	await shot(n, '390-video-done');
	check(o.errors.length + n.errors.length === 0, 'エラー0', o.errors.concat(n.errors).slice(0, 4));
}

try {
	await (part === 'read' ? readPart() : part === 'video' ? videoPart() : settingsPart());
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); }
clearTimeout(limit);
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
