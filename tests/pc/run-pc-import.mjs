// UmaStar の新しい画面の「取り込み」の検査。使い方: node tests/pc/run-pc-import.mjs [--shots=出力フォルダ]
// 同じ画像・同じ因子周回のスキルを、今の画面と新しい画面の両方で読み、照合・結合画像・Deck への登録が同じになるかを比べる。
// 因子周回のスキルが空のとき・ページを開き直したときは run-pc-import-keep.mjs。
// 画像は test-images/ の実物（Git に入れない。フォルダの名前は環境変数 UMA_PC_IMPORT_SETS でも渡せる）。無ければ止まる。test:visual と同じロックを取る。
import { closeNews } from './lib/news.mjs';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const DIRS = (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5,2026-09-17_1').split(',').map((d) => 'test-images/' + d);
if (!DIRS.every((d) => fs.existsSync(d))) { console.error('画像が無いので検査できません: ' + DIRS.join('・')); process.exit(3); }
const [A, B] = DIRS.map((d) => fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).sort().map((f) => d + '/' + f));
const PICK = [[0, A], [1, B], [3, B]];
const lock = acquireLock('tests/pc/run-pc-import.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 4000))); } };
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch();

async function open(isNew) {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
	if (isNew) await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => { try { return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden'); } catch (e) { return false; } }, null, { timeout: 60000 });
	if (isNew) await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	if (isNew) await closeNews(page);
	return { page, errors, R: (q) => page.locator('#pc-root').locator(q) };
}
const idle = async (p) => { await p.waitForTimeout(400); await p.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy, null, { timeout: 420000, polling: 300 }); await p.waitForTimeout(700); };
/** 今のページが持つ結果（新しい画面でも同じ所にある） */
const snap = (p) => p.evaluate(async () => {
	const png = [];
	for (const i of document.querySelectorAll('#stitch-result-content img')) png.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(i.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join(''));
	return {
		png: png, copy: document.getElementById('copy-data').value, list: resultSkillList().slice(),
		read: personResults.map((r) => r && { found: [...r.detectedSkills].sort(), stars: Object.entries(r.skillStars).sort() }), green: personGreen, top: personTop
	};
});
const same = (a, b, name, need) => Object.keys(a).forEach((k) => check(eq(a[k], b[k]) && (k !== 'png' || a.png.length === need), `${name}：${k} が前の画面と同じ`, [a[k], b[k]]));
const parents = (p) => p.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.map((x) => { const y = Object.assign({}, x); ['id', 'date', 'img', 'mark'].forEach((k) => delete y[k]); return y;   /* mark は、親ごとに無作為に付く印 */ }); });

try {
	const o = await open(false), n = await open(true), R = n.R;
	const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await n.page.waitForTimeout(300); await n.page.screenshot({ path: SHOTS + '/imp-' + name + '.png' }); } };
	/* 編成と因子周回を同じにする */
	const ids = await n.page.evaluate(() => UmaPc.umastar.makeModel(UmaSkillDeckCore).poolIds());
	const setup = (list) => {
		const c = UmaSkillDeckCore, s = c.getTrainingSources(), umas = s.trainingUmamusume.entries;
		c.outside.setRace(c.getUpcomingRaces().filter((x) => x.selectable !== false)[0]);
		deckRosterPanel.ops.setFilter('style', 'senko');
		deckRosterPanel.ops.setUma(umas[3].id);
		if (list) deckTemplateManager.ops.commitAddPlan('検査', { add: list });
	};
	await R('#rail [data-id="still"]').click();
	check(await R('.imp').isVisible() && await R('.imp .zchip').textContent() === '因子周回', '「静止画」で取り込みの枠が開き、因子周回の札が付く');
	for (const [k, f] of PICK) {
		const [ch] = await Promise.all([n.page.waitForEvent('filechooser'), R(`.imp .slot[data-slot="${k}"]`).click()]);
		await ch.setFiles(f);
		await o.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'pc-imp-in'; document.body.appendChild(i); });
		await o.page.setInputFiles('#pc-imp-in', f);
		await o.page.evaluate((k) => { const i = document.getElementById('pc-imp-in'); addPersonFiles(k, Array.from(i.files)); i.remove(); }, k);
	}
	await n.page.waitForTimeout(400);

	/* 小さい画を押すと一覧が出て、1枚ずつ外せる。外すと、足す前と同じ並びに戻る（あとの比べで、読み取りも同じになることを見る） */
	const names = () => n.page.evaluate(() => persons[0].files.map((f) => f.name)), n0 = await names();
	await R('.imp .slot[data-slot="0"] .thumbs').click();
	await R('#pop .imgl figure').first().waitFor({ timeout: 10000 });
	check(await R('#pop .imgl figure').count() === n0.length, `小さい画を押すと、その人の画像 ${n0.length} 枚が全部出る`);
	const [more] = await Promise.all([n.page.waitForEvent('filechooser'), R('#pop button:text-is("＋ 追加")').click()]);
	await more.setFiles(B[0]);
	await n.page.waitForTimeout(500);
	const n1 = await names();
	await R('.imp .slot[data-slot="0"] .thumbs').click();
	await shot('images');
	await R('#pop .imgl .u-btn').nth(n1.length - 1).click();
	await n.page.waitForTimeout(400);
	check(n1.length === n0.length + 1 && eq(await names(), n0) && await R('#pop .imgl figure').count() === n0.length, '足した1枚を×で外すと、前と同じ画像だけになる', [n0, n1, await names()]);
	await R('#pop .x').click();
	/* 開発用ログ・切り出し画像のプレビュー */
	await R('.imp-adv > .imp-link').click();
	await R('.imp-pop label:has-text("開発用ログ出力")').click();
	await R('.imp-pop label:has-text("切り出し画像のプレビュー")').click();
	await n.page.waitForTimeout(300);

	/* 結合だけ */
	await o.page.evaluate(() => { runImageStitching(); });
	await R('[data-run="only"]').click();
	await idle(o.page); await idle(n.page);
	same({ png: (await snap(o.page)).png }, { png: (await snap(n.page)).png }, '画像を結合する（OCRしない）', 2);

	/* 読み取り＋画像結合 */
	for (const x of [o, n]) await x.page.evaluate(setup, ids.slice(0, 120));
	await n.page.waitForTimeout(500);
	await o.page.evaluate(() => { processImagesAndStitch(); });
	await R('[data-run="stitch"]').click();
	await n.page.waitForTimeout(1500);
	check(await R('.imp .prog').isVisible(), '読み取り中は、進み具合が出る');
	await n.page.keyboard.press('Escape');
	check(!(await R('.imp').isVisible()) && /^\d+%$/.test((await R('#rail [data-id="still"]').textContent()).trim()), '枠を閉じても読み取りは続き、入口に進み具合が出る', await R('#rail [data-id="still"]').textContent());
	await R('#rail [data-id="still"]').click();
	await idle(o.page); await idle(n.page);
	const a = await snap(o.page), b = await snap(n.page);
	same(a, b, '読み取り', 2);

	/* 画面に出ているものが、その結果と同じか */
	const expect = a.copy.split('\n').map((l) => l.split('\t'));
	// コピーの行は対象スキルだけ（表に並ぶシナリオ因子・遺伝子の行は入らない）ので、表の側も因子の行を除いて比べる
	const factors = new Set(await o.page.evaluate(() => resultSkillList().filter((x) => factorNormSet.has(normalizeText(x))))), skills = a.list.filter((x) => !factors.has(x));
	await R('.imp-bar button:text-is("表")').click();
	await R('.imp-bar button:text-is("すべて")').click();
	const cells = await R('.imp-t tbody tr').evaluateAll((L) => L.map((tr) => [tr.cells[0].textContent, ...[...tr.cells].slice(1, -1).map((c) => (c.textContent === '?' ? '' : c.textContent))]));
	check(cells.length === a.list.length && expect.length === skills.length && eq(cells.filter((c) => skills.includes(c[0])), skills.map((name, i) => [name, ...expect[i]])), `「表」の ${cells.length} 行が、前の画面の結果と同じ`, cells.slice(0, 3));
	/* スキル名で絞り込む */
	const word = a.list[0].slice(0, 2), hit = a.list.filter((x) => x.includes(word));
	await R('.imp-bar input[type="search"]').fill(word);
	await n.page.waitForTimeout(200);
	check(eq(await R('.imp-t tbody tr').evaluateAll((L) => L.map((tr) => tr.cells[0].textContent)), hit) && hit.length < a.list.length, `「${word}」で絞り込むと、その字を含む ${hit.length} 行だけになる`);
	check(await n.page.evaluate(() => UmaPc.shell.root.activeElement && UmaPc.shell.root.activeElement.type === 'search'), '打っている間、欄から外れない');
	await R('.imp-bar input[type="search"]').fill('');
	await n.page.waitForTimeout(200);
	check(await R('.imp-t tbody tr').count() === cells.length, '消すと全部の行に戻る');
	await R('.imp-bar button:text-is("人ごと")').click();
	const seen = {};
	for (const s of ['親Aセット', '親Bセット']) { await R('.imp-bar button').filter({ hasText: s }).click(); for (const c of await R('.imp-col').evaluateAll((L) => L.map((c) => [c.dataset.person, [...c.querySelectorAll('li')].map((l) => l.querySelector('.nm').textContent)]))) seen[c[0]] = c[1].sort(); }
	check(eq(seen, Object.fromEntries(PICK.map(([k]) => [k, a.list.filter((x) => a.read[k].found.includes(x)).sort()]))) && Object.values(seen).some((L) => L.length > 3), '「人ごと」の名前が、前の画面で見つかったものと同じ', seen);
	/* 対象スキル数・1人ずつの検出数・コピーの列の数・名前の左の印と色が、前の画面と同じ */
	const old = await o.page.evaluate(() => {
		const t = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e.textContent.trim() : ''; }, marks = {}, tones = {};
		document.querySelectorAll('#result-tbody tr').forEach((tr) => {
			const td = tr.cells[0], name = td.title, mk = td.querySelector('.usd-mk'), fac = td.querySelector('[title^="スキルではないもの"]'), nm = td.querySelector('.result-skillname');
			marks[name] = mk ? mk.dataset.marker : fac ? (fac.title.includes('遺伝子') ? 'gene' : 'factor') : '';
			tones[name] = nm ? (/--(heal|debuff|passive)/.exec(nm.className) || [])[1] || '' : '';
		});
		return { total: t('stat-total') + '種' + t('stat-total-factor'), found: [0, 1, 3].map((k) => [t('stat-found-' + (k + 1)) + '種' + t('stat-found-factor-' + (k + 1)), t('stat-found-' + (k + 1))]), label: t('copy-btn-label'), marks: marks, tones: tones };
	});
	const heads = {};
	for (const s of ['親Aセット', '親Bセット']) { await R('.imp-bar button').filter({ hasText: s }).click(); for (const c of await R('.imp-col').evaluateAll((L) => L.map((c) => [c.dataset.person, c.querySelector('h4 small').textContent]))) heads[c[0]] = c[1]; }
	check(eq([0, 1, 3].map((k) => heads[k]), old.found.map((x) => x[0])), '「人ごと」の検出数が、前の画面の上の欄と同じ（因子は分ける）', [heads, old.found]);
	check((await R('.imp-bar .imp-n').textContent()) === '対象 ' + old.total, '「人ごと」の対象スキル数が、前の画面と同じ', [await R('.imp-bar .imp-n').textContent(), old.total]);
	await R('.imp-bar button:text-is("表")').click();
	await R('.imp-bar button:text-is("すべて")').click();
	const now = await R('.imp-t tbody tr').evaluateAll((L) => L.map((tr) => { const c = tr.cells[0], fm = c.querySelector('.fm'), tn = /t-(heal|debuff|passive)/.exec(c.querySelector('.sn').className); return [c.querySelector('.nm').textContent, fm ? fm.classList[1] : '', tn ? tn[1] : '']; }));
	check(now.every((x) => old.marks[x[0]] === x[1]) && now.some((x) => x[1]), '名前の左の印が、前の画面と同じ', now.filter((x) => old.marks[x[0]] !== x[1]).slice(0, 5));
	check(now.every((x) => old.tones[x[0]] === x[2]) && now.some((x) => x[2]), '名前の色の種類が、前の画面と同じ', now.filter((x) => old.tones[x[0]] !== x[2]).slice(0, 5));
	check(eq(await R('.imp-t thead th:not(:first-child) small').evaluateAll((L) => L.slice(0, 3).map((e) => e.textContent)), old.found.map((x) => x[1])), '「表」の見出しの検出数が、前の画面と同じ', old.found);
	const filters = await o.page.evaluate(() => ['all', 'found', 'not-found'].map((k) => document.getElementById('filter-' + k).textContent.trim()));
	check(eq(await R('.imp-bar .u-seg').nth(1).locator('button').allTextContents(), filters), '「表」の絞り込みの呼び名が、前の画面と同じ', filters);
	check((await R('.imp-t thead .imp-n').textContent()) === '対象 ' + old.total, '「表」の対象スキル数が、前の画面と同じ');
	check((await R('.imp-bar button').filter({ hasText: '★の数をコピー' }).textContent()) === old.label && /（\d+列）/.test(old.label), 'コピーのボタンに、前の画面と同じ列の数が出る', old.label);
	const inks = await R('.imp-t .sn[class*="t-"] .nm').evaluateAll((L) => L.map((e) => getComputedStyle(e).color !== getComputedStyle(e.closest('table')).color));
	check(inks.length > 0 && inks.every(Boolean), '回復・デバフ・パッシブの名前に色が付く', inks.length);
	await shot('table');
	await R('.imp-bar button:text-is("人ごと")').click();
	await shot('person');
	await R('.imp-bar button').filter({ hasText: '★の数をコピー' }).click();
	await n.page.waitForTimeout(200);
	check((await n.page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n') === a.copy, '「★の数をコピー」の中身が前の画面と同じ');

	/* 設定を変えて「画像を更新」 */
	await o.page.evaluate(() => { setStitchCols(2); ['marker', 'roster', 'table'].forEach((k) => setStitchPart(k, true)); refreshStitchedImages(); });
	await R('.imp-st button:text-is("2列")').click();
	for (const t of ['分類マーカー', '本育成編成', '星取表']) { await R('.imp-st label').filter({ hasText: t }).locator('input').check(); await n.page.waitForTimeout(150); }
	await R('.imp-st button:text-is("画像を更新")').click();
	await idle(o.page); await idle(n.page);
	const a2 = await snap(o.page), b2 = await snap(n.page);
	check(!eq(a.png, a2.png), '設定を変えると、結合画像が変わる');
	same({ png: a2.png }, { png: b2.png }, '画像を更新', 2);

	/* 開発用ログ */
	await R('.imp-adv > .imp-link').click();
	await n.page.waitForTimeout(400);
	const dev = await n.page.evaluate(() => ({ lent: ['dev-wrap', 'preview-wrap'].every((id) => document.getElementById(id).hasAttribute('data-pc-lent')), log: document.getElementById('dev-log').textContent.length, pre: document.querySelectorAll('#debug-preview img, #debug-preview canvas').length }));
	const copyLog = n.page.locator('#dev-wrap button:has-text("ログをコピー")');
	await copyLog.scrollIntoViewIfNeeded();
	await shot('devlog');
	check(dev.lent && dev.log > 100 && dev.pre > 0 && await copyLog.isVisible(), '「高度な解析オプション」に、開発用ログと切り出し画像が中身つきで出る', dev);
	await copyLog.click();
	check((await n.page.evaluate(() => navigator.clipboard.readText())).length > 100, '「ログをコピー」でコピーされる');
	await R('.imp-adv > .imp-link').click();
	check(!(await n.page.evaluate(() => !!document.querySelector('#dev-wrap[data-pc-lent],#preview-wrap[data-pc-lent]'))), '閉じると、ログの欄を今の画面へ返す');
	/* 名前にカーソルを当てると、内容の小窓が出る */
	await R('.imp-col .nm[data-sk]').first().hover();
	await n.page.waitForTimeout(350);
	check(await R('.u-tip').isVisible() && (await R('.u-tip').innerText()).length > 4, '結果の名前にカーソルを当てると、内容の小窓が出る');
	await shot('tip');
	await n.page.mouse.move(2, 2);
	/* 保存する名前・全画面の拡大 */
	const nameIn = n.page.locator('#stitch-save-name');
	await nameIn.fill('9月因子/テスト');
	await n.page.waitForTimeout(300);
	await shot('name');
	const [dl] = await Promise.all([n.page.waitForEvent('download'), R('.imp-st button:text-is("PNGをダウンロード")').first().click()]);
	check(/_9月因子／テスト\.png$/.test(dl.suggestedFilename()), '「保存するときの名前」に書いた名前で保存される', dl.suggestedFilename());
	await R('.imp-st button:text-is("拡大")').click();
	await n.page.waitForTimeout(600);
	check(await n.page.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!(e && e.closest('.stitch-zoom')); }), '「拡大」で、全画面の拡大がいちばん上に開く');
	const zs = () => n.page.locator('.stitch-zoom-stage').getAttribute('data-zoom-scale'), z0 = await zs();
	await n.page.locator('[data-zoom="in"]').click();
	await n.page.waitForTimeout(300);
	check(+(await zs()) > +z0, '倍率を上げられる', [z0, await zs()]);
	await shot('zoom');
	await n.page.locator('[data-zoom="close"]').click();
	check(await n.page.locator('.stitch-zoom').count() === 0 && await R('.imp').isVisible(), '閉じると、取り込みの枠に戻る');
	await nameIn.fill('');

	/* 大きく開く・閉じる */
	await R('.imp-st .pic').click();
	check(await R('.view img').isVisible(), '結合画像が大きく開く');
	await n.page.keyboard.press('Escape');
	check(await R('.view').count() === 0 && await R('.imp').isVisible(), 'Esc は、大きい画だけを閉じる');

	/* 色を付ける（今のページの画面が、枠の前に開く） */
	await R('.imp-st button:text-is("色を付ける")').first().click();
	await n.page.waitForSelector('.mc', { timeout: 30000 });
	await n.page.waitForTimeout(500);
	const mc = await n.page.evaluate(() => { const m = document.querySelector('.mc'), r = m.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + 12); return { hit: m.contains(t), w: r.width, focus: m.contains(document.activeElement) }; });
	check(mc.hit && mc.focus && mc.w === n.page.viewportSize().width, '静止画の結合画像でも「色を付ける」が開き、枠の前に出る', mc);
	await n.page.keyboard.press('Escape');
	await n.page.waitForTimeout(500);
	check(await n.page.locator('.mc').count() === 0 && await R('.imp').isVisible(), 'Esc は「色を付ける」だけを閉じる');

	/* はみ出し */
	for (const [w, h] of [[1200, 800], [1440, 900], [1920, 1080]]) {
		await n.page.setViewportSize({ width: w, height: h });
		await n.page.waitForTimeout(400);
		const z = await n.page.evaluate(() => {
			const r = UmaPc.shell.root, p = r.querySelector('.imp').getBoundingClientRect(), s = r.querySelector('#us-sh').getBoundingClientRect();
			const bad = [...r.querySelectorAll('.imp button,.imp label,.imp .slot,.imp h3')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && !e.closest('.imp-rows') && (b.left < p.left - 1 || b.right > p.right + 1 || b.bottom > p.bottom + 1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow === 'visible' && e.tagName === 'BUTTON'); }).map((e) => e.textContent.slice(0, 20));
			const st = r.querySelector('.imp-st');
			return { x: document.documentElement.scrollWidth - innerWidth, bad: bad, over: p.bottom > s.top, scroll: st.scrollHeight - st.clientHeight };
		});
		await shot('fit-' + w);
		check(z.x <= 0 && !z.bad.length && !z.over && z.scroll <= 0, `${w}×${h}：枠が親の行の上に収まり、はみ出さない`, z);
	}
	await n.page.setViewportSize({ width: 1440, height: 900 });

	/* Deck への登録 */
	await o.page.evaluate(() => { sendSetToDeckAlpha(0); });
	await o.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await R('.imp-deck [data-deck="0"]').click();
	await n.page.waitForFunction(() => document.querySelector('.dads-band'), null, { timeout: 30000 });
	await n.page.waitForTimeout(800);
	const pa = await parents(o.page), pb = await parents(n.page);
	check(pa.length === 1 && eq(pa, pb), 'Deck に登録した親の中身が、前の画面で登録したものと同じ', [pa, pb]);
	check(await R('#us-sh .u-parent.fresh').count() === 1 && await R('.imp-deck [data-deck]').count() === 1, '親の行に登録した親が出て、登録のボタンは残りの1つになる', [await R('#us-sh .u-parent').count(), await R('.imp-deck [data-deck]').count()]);
	check(!(await n.page.locator('#deck-alpha-send-btn').isVisible()) && await n.page.locator('.dads-band [data-undo]').isVisible(), '登録した内容の帯が出て、登録のボタンは二重に出ない');
	await n.page.locator('.dads-band [data-owner="friend"]').click();
	await n.page.waitForTimeout(700);
	check(await R('#us-sh .u-parent .own.fr').count() === 1, '持ち主を「フレンド」にすると、親の行の印も変わる');
	await n.page.locator('.dads-band [data-undo]').click();
	await n.page.waitForTimeout(900);
	check((await parents(n.page)).length === 0 && await R('#us-sh .u-parent').count() === 0 && await R('.imp-deck [data-deck]').count() === 2, '取り消すと、親の行から消えて、もう一度登録できる');

	/* 切り替え */
	const last = await snap(n.page);
	await n.page.click('#pc-switch button');
	await n.page.waitForFunction(() => !document.documentElement.hasAttribute('data-ui'), null, { timeout: 15000 });
	const back = await n.page.evaluate(() => ({ home: !!document.querySelector('#result-drawer #deck-alpha-send-note'), rows: document.querySelectorAll('#result-tbody tr').length, cols: stitchParts.cols }));
	check(back.home && back.rows > 0 && back.cols === 2 && eq(await snap(n.page), last), '今の画面へ切り替えると、同じ結果・同じ設定が出る', back);
	await n.page.evaluate(() => openDrawer('result'));
	await n.page.waitForTimeout(500);
	check(await n.page.locator('#deck-alpha-send-btn').isVisible(), '今の画面では、登録のボタンが出る');
	await n.page.evaluate(() => closeDrawer());
	await n.page.waitForTimeout(500);
	await n.page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); });   // 今の画面のお知らせが、切り替えに重なることがある
	await n.page.waitForTimeout(500);
	await n.page.click('#pc-switch button');
	await n.page.waitForFunction(() => document.documentElement.hasAttribute('data-ui'), null, { timeout: 15000 });
	await n.page.waitForTimeout(600);
	if (!(await R('.imp').isVisible())) await R('#rail [data-id="still"]').click();
	check(await R('.imp-col li').count() > 0 && await R('.imp-st .pic img').isVisible() && eq(await snap(n.page), last), '新しい画面へ戻しても、画像・結果・結合画像が残っている');
	check(o.errors.length + n.errors.length === 0, 'コンソールのエラー0', o.errors.concat(n.errors).slice(0, 4));
	/* 遺伝子が見つかる1人（レースも脚質も指定しないと、全部の遺伝子が対象になる）。「人ごと」の数は、スキルと遺伝子に分ける */
	const g1 = await open(false), g2 = await open(true);
	for (const x of [g1, g2]) await x.page.evaluate((list) => { deckTemplateManager.ops.commitAddPlan('検査', { add: list }); }, ids.slice(0, 120));
	await g2.R('#rail [data-id="still"]').click();
	const [ch1] = await Promise.all([g2.page.waitForEvent('filechooser'), g2.R('.imp .slot[data-slot="0"]').click()]);
	await ch1.setFiles(A);
	await g1.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'pc-imp-in'; document.body.appendChild(i); });
	await g1.page.setInputFiles('#pc-imp-in', A);
	await g1.page.evaluate(() => { const i = document.getElementById('pc-imp-in'); addPersonFiles(0, Array.from(i.files)); i.remove(); });
	await g2.page.waitForTimeout(600);
	await g1.page.evaluate(() => { processImagesAndStitch(); });
	await g2.R('[data-run="stitch"]').click();
	await idle(g1.page); await idle(g2.page);
	const gOld = await g1.page.evaluate(() => [document.getElementById('stat-found-1').textContent.trim(), document.getElementById('stat-found-factor-1').textContent.trim()]);
	const gNew = await g2.R('.imp-col h4 small').textContent(), rowsN = await g2.R('.imp-col li').count(), genes = await g2.R('.imp-col li .fm.gene').count();
	check(genes > 0 && gNew === gOld[0] + '種' + gOld[1] && Number(gOld[0]) === rowsN - genes, '遺伝子があるとき、「人ごと」の数は前の画面と同じように分かれる', [gNew, gOld, rowsN, genes]);
	await g2.R('.imp-bar button:text-is("表")').click();
	check(await g2.R('.imp-t thead th:not(:first-child) small').first().textContent() === gOld[0], '遺伝子があるとき、「表」の見出しの数にも遺伝子が混ざらない', gOld);
	if (SHOTS) await g2.page.screenshot({ path: SHOTS + '/imp-gene.png' });
	await g2.R('.imp-bar button:text-is("人ごと")').click();
	if (SHOTS) await g2.page.screenshot({ path: SHOTS + '/imp-gene-person.png' });
	check(g1.errors.length + g2.errors.length === 0, '遺伝子の確かめでもコンソールのエラー0', g1.errors.concat(g2.errors).slice(0, 4));
} catch (e) { check(false, '途中で止まった', String(e.stack || e).slice(0, 900)); } finally { await browser.close(); if (server.close) await server.close(); if (lock.release) lock.release(); }
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
