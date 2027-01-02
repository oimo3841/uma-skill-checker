// UmaStar の PC版の取り込みの画面の検査。使い方: node tests/pc/run-pc-import.mjs [--part=read|keep|solo|same] [--shots=出力フォルダ]
//  read … 因子一覧の画像を、今の画面と新しい画面の両方で読み、★の表・結合画像・設定・Deck への登録が同じになるか。リセット・元に戻す・戻り方も見る
//  keep … 因子周回のスキルが空のとき・ページを開き直したとき・読んだあとに因子周回を選んだとき
//  solo … 本育成結果・因子選択の画像と動画（作り物の画）
//  same … UmaExam の画面と、部品の位置・大きさ・名前・並びが同じか（幅と明暗を変えて、はみ出しも見る）
// 読み取りの順番待ち・動画・ウィンドウからの取り込みは、UmaExam と同じ検査（run-pc-exam-queue.mjs --tool=star）で見る。
// 画像は test-images/ の実物（Git に入れない。フォルダの名前は環境変数 UMA_PC_IMPORT_SETS でも渡せる）。test:visual と同じロックを取る。
import { closeNews } from './lib/news.mjs';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { SCENE } from '../visual/blocks-359.mjs';
import { SKILL_SYNTH } from '../visual/blocks-180.mjs';
import { SYNTH85 } from '../visual/blocks-100.mjs';
import { FACTOR } from '../visual/blocks-189.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const part = arg('part'), SHOTS = arg('shots'), on = (p) => !part || part === p;
const DIRS = (process.env.UMA_PC_IMPORT_SETS || '2026-09-15_5,2026-09-17_1').split(',').map((d) => 'test-images/' + d);
if ((on('read') || on('keep')) && !DIRS.every((d) => fs.existsSync(d))) { console.error('画像が無いので検査できません: ' + DIRS.join('・')); process.exit(3); }
const [A, B] = DIRS.map((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).sort().map((f) => d + '/' + f) : []));
const lock = acquireLock('tests/pc/run-pc-import.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 1500))); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer(), browser = await chromium.launch({ channel: 'chrome' });

async function boot(page, isNew, file) {
	await page.goto(server.base + '/' + file, { waitUntil: 'load' });
	await page.waitForFunction((star) => { try { return star ? !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden') : skillList.length > 0; } catch (e) { return false; } }, file === 'special.html', { timeout: 60000 });
	if (isNew) {
		await page.waitForFunction((q) => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector(q), file === 'special.html' ? '#us-lu .lr' : '.xops .xkind', { timeout: 60000 });
		await closeNews(page);
	} else await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); selectStepTab(2); });
}
async function open(isNew, { file = 'special.html', width = 1440, height = 900, dark = false } = {}) {
	const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'] });
	if (isNew) await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage(), errors = [];
	page.setDefaultTimeout(30000);
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await boot(page, isNew, file);
	return { ctx, page, errors, R: (q) => page.locator('#pc-root').locator(q) };
}
const rest = (x, ms) => x.page.waitForTimeout(ms || 400);
const shot = async (x, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await rest(x, 300); await x.page.screenshot({ path: SHOTS + '/imp-' + name + '.png' }); };
const idle = async (x) => { await rest(x, 500); await x.page.waitForFunction(() => !busyBtnId && !stitchInProgress && !stitchRefreshBusy && !videoBusy && !(window.UmaSkillResult && UmaSkillResult.busy()) && !(window.UmaFactorSelectPanel && UmaFactorSelectPanel.busy()) && !(window.UmaReadQueue && (UmaReadQueue.running() || UmaReadQueue.waiting())), null, { timeout: 180000, polling: 200 }); await rest(x, 800); };
/** 今のページが持つ結果（新しい画面でも同じ所にある） */
const snap = (x) => x.page.evaluate(async () => {
	const png = [];
	for (const i of document.querySelectorAll('#stitch-result-content img')) png.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(i.src)).arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join(''));
	return { png: png, copy: document.getElementById('copy-data').value, list: resultSkillList().slice(), read: personResults.map((r) => r && { found: [...r.detectedSkills].sort(), stars: Object.entries(r.skillStars).sort() }), green: personGreen, top: personTop };
});
const same = (a, b, name) => Object.keys(a).forEach((k) => check(eq(a[k], b[k]), `${name}：${k} が前の画面と同じ`, [a[k], b[k]]));
/* mark は、親ごとに無作為に付く印 */
const parents = (x) => x.page.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.map((p) => { const y = Object.assign({}, p); ['id', 'date', 'img', 'mark'].forEach((k) => delete y[k]); return y; }); });
const choose = async (x, click, files) => { const [ch] = await Promise.all([x.page.waitForEvent('filechooser'), click()]); await ch.setFiles(files); await rest(x, 300); };
const oldAdd = async (x, k, files) => {
	await x.page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'q-in'; document.body.appendChild(i); });
	await x.page.setInputFiles('#q-in', files);
	await x.page.evaluate((k) => { const i = document.getElementById('q-in'); addPersonFiles(k, Array.from(i.files)); i.remove(); }, k);
};
const into = (x, label) => x.R('.xlr .u-seg button:text-is("' + label + '")').click();
const still = async (x) => { if ((await x.R('[data-still]').getAttribute('aria-expanded')) !== 'true') await x.R('[data-still]').click(); };
/** 人 k（0〜5）に画像を入れる */
const add = async (x, k, files) => { await into(x, k < 3 ? '親Aセット' : '親Bセット'); await still(x); await choose(x, () => x.R(`[data-slot="${k % 3}"]`).click(), files); };
const enter = async (x, id) => { await x.R(`#rail [data-id="${id || 'still'}"]`).click(); await x.R('.xops .xkind').waitFor(); await rest(x, 300); };
const plan = (x, n) => x.page.evaluate((n) => {
	const c = UmaSkillDeckCore;
	c.outside.setRace(c.getUpcomingRaces().filter((r) => r.selectable !== false)[0]);
	deckRosterPanel.ops.setFilter('style', 'senko');
	deckTemplateManager.ops.commitAddPlan('検査', { add: c.taggedSkillPool().slice(0, n).map((s) => s.id) });
}, n);
/** ★の表を全部の行で読む（名前・人ごとの★の数・印・色の種類） */
const table = async (x) => {
	await x.R('.xstars .u-seg button:text-is("すべて")').first().click();
	await rest(x, 200);
	return x.R('.xstars .board .row').evaluateAll((L) => L.map((r) => { const nm = r.querySelector('.nm'); return { name: nm.textContent, v: [...r.querySelectorAll('.stars')].map((s) => (s.textContent === '−' ? null : s.textContent === '?' ? '?' : s.querySelector('i').textContent.length)), mark: nm.querySelector('.mk').getAttribute('aria-label') || '', tone: (/t-(heal|debuff|passive)/.exec(nm.className) || [])[1] || '', id: nm.dataset.sk || '' }; }));
};
const wantRows = (x, ks) => x.page.evaluate((ks) => resultSkillList().map((n) => [n, ks.map((k) => { const v = starsFor(k, n); return v === undefined ? null : v === null ? '?' : v; })]), ks);
const errs = (x, name) => check(x.errors.length === 0, name + '：エラー0', x.errors.slice(0, 4));

try {
	if (on('read')) {
		const o = await open(false), n = await open(true), R = n.R;
		for (const x of [o, n]) await plan(x, 120);
		await enter(n, 'still');
		check(await R('.xw').isVisible() && !(await R('#us-lu').isVisible()) && (await R('.xback').textContent()) === 'UmaStar に戻る', '「静止画」で、画面全体が取り込みの画面になる');
		await add(n, 0, A); await add(n, 3, B);
		await oldAdd(o, 0, A); await oldAdd(o, 3, B);

		/* 1枚ずつ外す */
		const names = () => n.page.evaluate(() => persons[0].files.map((f) => f.name)), n0 = await names();
		await into(n, '親Aセット');
		await choose(n, () => R('[data-slot="0"]').click(), B[0]);
		await R('.xcell .xk').first().click();
		check(await R('#pop .imgl figure').count() === n0.length + 1, '枚数を押すと、その人の画像が全部出る');
		await R('#pop .imgl .u-btn').nth(n0.length).click();
		await rest(n);
		check(eq(await names(), n0), '足した1枚を外すと、前と同じ画像だけになる', [n0, await names()]);
		await R('#pop .x').click();

		/* 開発用の出力も出す */
		await R('.xadv summary').click();
		for (const t of ['開発用ログ出力', '切り出し画像のプレビュー']) await R(`.xadv label:has-text("${t}")`).click();

		await o.page.evaluate(() => { processImagesAndStitch(); });
		await R('[data-run="start"]').click();
		await n.page.waitForFunction(() => UmaReadQueue.running(), null, { polling: 30 });
		await n.page.keyboard.press('Escape');
		await rest(n, 300);
		const label = (await R('#rail [data-id="video"]').textContent()).trim();
		check(!(await R('.xops').isVisible()) && await R('#us-lu').isVisible() && /%|処理中/.test(label), 'Esc の1回で元の画面に戻り、読み取りは続き、左の列に進み具合が出る', label);
		await enter(n, 'still');
		await idle(o); await idle(n);
		const a = await snap(o), b = await snap(n);
		check(a.png.length === 2 && a.list.length > 20, '前の画面で2人とも読める', [a.png.length, a.list.length]);
		same(a, b, '読み取り');
		await shot(n, 'read');

		/* ★の表：名前・★の数・印・色が前の画面と同じ */
		const old = await o.page.evaluate(() => {
			const marks = {}, tones = {};
			document.querySelectorAll('#result-tbody tr').forEach((tr) => {
				const td = tr.cells[0], mk = td.querySelector('.usd-mk'), fac = td.querySelector('[title^="スキルではないもの"]'), nm = td.querySelector('.result-skillname');
				marks[td.title] = mk ? mk.title || mk.getAttribute('aria-label') || mk.dataset.marker : fac ? fac.title : '';
				tones[td.title] = nm ? (/--(heal|debuff|passive)/.exec(nm.className) || [])[1] || '' : '';
			});
			return { marks: marks, tones: tones, found: [0, 3].map((k) => document.getElementById('stat-found-' + (k + 1)).textContent.trim()) };
		});
		for (const [s, k] of [[0, 0], [1, 3]]) {
			await R(`[data-view="${s}"]`).click();
			await rest(n);
			const t = await table(n);
			check(eq(t.map((r) => [r.name, r.v]), await wantRows(o, [k])), `親${'AB'[s]}：★の表の ${t.length} 行が、前の画面の結果と同じ`, t.slice(0, 3));
			check(t.every((r) => old.tones[r.name] === r.tone), `親${'AB'[s]}：名前の色の種類が前の画面と同じ`, t.filter((r) => old.tones[r.name] !== r.tone).slice(0, 4));
			check(t.every((r) => !!old.marks[r.name] === !!r.mark) && t.some((r) => r.mark), `親${'AB'[s]}：前の画面で印のある名前に、印が付く`, t.filter((r) => !!old.marks[r.name] !== !!r.mark).slice(0, 4));
			check((await R('.xstars .pp em').first().textContent()) === old.found[s], `親${'AB'[s]}：検出の数が前の画面と同じ`, old.found);
		}
		/* 絞り込み・コピー・小窓 */
		const q = R('.xstars .view-bar input'), word = a.list[0].slice(0, 2);
		await q.fill(word);
		await rest(n, 200);
		check(eq(await R('.xstars .row .nm').allTextContents(), a.list.filter((x) => x.includes(word))), `「${word}」で絞り込める`);
		await q.fill('');
		await rest(n, 200);
		await R('[data-copy-stars]').click();
		await rest(n, 200);
		check((await n.page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n') === a.copy, '「★の数をコピー」の中身が前の画面と同じ');
		await R('.xstars .nm[data-sk]').first().scrollIntoViewIfNeeded();
		await R('.xstars .nm[data-sk]').first().hover();
		await rest(n, 400);
		check(await R('.u-tip').isVisible() && (await R('.u-tip').innerText()).length > 4, '名前にカーソルを当てると、内容の小窓が出る');
		await n.page.mouse.move(700, 2);

		/* 設定 → 画像を更新。対象を絞る設定のチェックは、今の画面と同じ項目が同じ順に並ぶ */
		const parts = await o.page.evaluate(() => STITCH_CHECK_KEYS.map((k) => STITCH_PART_LABELS[k]));
		check(eq(await R('.xconf .xg2 label').allTextContents(), parts), '結合画像の設定の項目が、前の画面と同じ順に全部ある', [parts, await R('.xconf .xg2 label').allTextContents()]);
		await o.page.evaluate(() => { setStitchCols(2); ['marker', 'roster', 'table'].forEach((k) => setStitchPart(k, true)); refreshStitchedImages(); });
		await R('.xconf button:text-is("2列")').click();
		for (const t of ['分類マーカー', '本育成編成', '星取表']) { await R('.xconf label').filter({ hasText: t }).locator('input').check(); await rest(n, 150); }
		await R('[data-refresh]').click();
		await idle(o); await idle(n);
		const a2 = await snap(o), b2 = await snap(n);
		check(!eq(a.png, a2.png), '設定を変えると、結合画像が変わる');
		same({ png: a2.png }, { png: b2.png }, '画像を更新');
		await shot(n, 'refresh');

		/* 高度な解析 */
		const dev = await n.page.evaluate(() => ({ lent: ['dev-wrap', 'preview-wrap'].map((id) => document.getElementById(id).getClientRects().length > 0), log: document.getElementById('dev-log').textContent.length, pre: document.querySelectorAll('#debug-preview img, #debug-preview canvas').length }));
		check(dev.lent.every(Boolean) && dev.log > 100 && dev.pre > 0, '「高度な解析オプション」に、開発用ログと切り出し画像が出る', dev);
		await R('.xdict textarea').fill('を回り〇 = 左回り○');
		await rest(n);
		check(await n.page.evaluate(() => document.getElementById('ocr-dict').value === 'を回り〇 = 左回り○' && localStorage.getItem(DICT_STORAGE_KEY) === 'を回り〇 = 左回り○') && (await R('.xdict [role="status"]').textContent()).startsWith('1件の読み替えを設定'), '読み替え辞書：書くと、今の画面の欄と保存に入り、件数が出る');
		await R('.xdict button').click();
		check(await n.page.evaluate(() => document.getElementById('ocr-dict').value === ''), '読み替え辞書を削除できる');
		await R('.xadv summary').click();

		/* 保存する名前・拡大・色を付ける */
		const nameIn = n.page.locator('#stitch-save-name');
		await nameIn.fill('9月因子/テスト');
		await rest(n, 300);
		await n.page.evaluate(() => document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[download]'); if (a) window.__saved = a.download; }, true));
		const [dl] = await Promise.all([n.page.waitForEvent('download'), R('[data-png]').click()]);
		// 画面の無い Chrome は、日本語の名前を渡してこないことがある。そのときは、押したリンクの名前で見る
		const saved = await n.page.evaluate(() => window.__saved);
		check([dl.suggestedFilename(), saved].some((x) => /_9月因子／テスト\.png$/.test(x || '')), '「保存するときの名前」に書いた名前で保存される', [dl.suggestedFilename(), saved]);
		await nameIn.fill('');
		await R('.xpair button:text-is("拡大")').click();
		await rest(n, 600);
		check(await n.page.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!(e && e.closest('.stitch-zoom')); }), '「拡大」で、全画面の拡大がいちばん上に開く');
		await n.page.locator('[data-zoom="close"]').click();
		await R('[data-color]').click();
		await n.page.waitForSelector('.mc');
		await rest(n, 500);
		check(await n.page.evaluate(() => { const m = document.querySelector('.mc'), r = m.getBoundingClientRect(); return m.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 12)); }), '「色を付ける」が前に開く');
		await n.page.keyboard.press('Escape');
		await rest(n, 500);
		check(await n.page.locator('.mc').count() === 0 && await R('.xops').isVisible(), 'Esc は「色を付ける」だけを閉じる');

		/* Deck への登録 */
		await R('[data-view="0"]').click();
		await o.page.evaluate(() => { sendSetToDeckAlpha(0); });
		await o.page.waitForFunction(() => document.querySelector('.dads-band'));
		await R('[data-deck="0"]').click();
		await n.page.waitForFunction(() => document.querySelector('.dads-band'));
		await rest(n, 900);
		const pa = await parents(o), pb = await parents(n);
		check(pa.length === 1 && eq(pa, pb), 'Deck に登録した親の中身が、前の画面で登録したものと同じ', [pa, pb]);
		check(await n.page.locator('.dads-band [data-undo]').isVisible() && !(await n.page.locator('#deck-alpha-send-btn').isVisible()), '登録した内容の帯が出て、登録のボタンは二重に出ない');
		await shot(n, 'deck');
		await R('.xback').click();
		await rest(n, 700);
		check(await R('#us-sh .u-parent').count() === 1, '「UmaStar に戻る」で戻ると、親の行に登録した親が出る');
		await enter(n, 'video');
		await n.page.locator('.dads-band [data-undo]').click();
		await rest(n, 900);
		await R('[data-view="0"]').click();
		check((await parents(n)).length === 0 && await R('[data-deck="0"]').isEnabled(), '取り消すと、もう一度登録できる');

		/* リセットと元に戻す（見ている親セットだけ） */
		const before = await snap(n);
		await R('[data-reset]').click();
		await rest(n, 600);
		const gone = await n.page.evaluate(() => [persons.map((p) => p.files.length > 0), personResults.map(Boolean), document.querySelectorAll('#stitch-result-content img').length]);
		check(eq(gone, [[false, false, false, true, false, false], [false, false, false, true, false, false], 1]), '親Aセットをリセットすると、画像・★の数・結合画像が親Aだけ消える', gone);
		await shot(n, 'reset');
		await R('[data-undo]:visible').first().click();
		await rest(n, 800);
		same(before, await snap(n), 'リセットを元に戻す');
		check(await n.page.evaluate(() => persons[0].files.length) === n0.length, '元に戻すと、画像も戻る');

		/* 前の画面へ切り替える */
		const last = await snap(n);
		await n.page.click('#pc-switch button');
		await n.page.waitForFunction(() => !document.documentElement.hasAttribute('data-ui'));
		await rest(n, 700);
		const back = await n.page.evaluate(() => ({ home: !!document.querySelector('#result-drawer #deck-alpha-send-note'), lent: !!document.querySelector('#pc-root > :not([data-pc-keep])[slot]'), rows: document.querySelectorAll('#result-tbody tr').length, cols: stitchParts.cols }));
		check(back.home && !back.lent && back.rows > 0 && back.cols === 2 && eq(await snap(n), last), '前の画面へ切り替えると、借りた欄が戻り、同じ結果・同じ設定が出る', back);
		/* 前の画面で、そのまま読み直せる（順番待ちは使わない） */
		await n.page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); processImagesAndStitch(); });
		await o.page.evaluate(() => { processImagesAndStitch(); });
		await idle(o); await idle(n);
		await n.page.evaluate(() => { closeDrawer(); });
		await rest(n, 500);
		same(await snap(o), await snap(n), '切り替えたあとの前の画面の読み取り');
		await n.page.click('#pc-switch button');
		await n.page.waitForFunction(() => document.documentElement.hasAttribute('data-ui'));
		await rest(n, 700);
		if (!(await R('.xops').isVisible())) await enter(n, 'still');
		check(await R('.xpic img').first().isVisible() && await R('.xstars .row').count() > 0, '新しい画面へ戻しても、結合画像と★の表が残っている');
		errs(o, '前の画面'); errs(n, '新しい画面');
		await o.ctx.close(); await n.ctx.close();
	}

	if (on('keep')) {
		const o = await open(false), n = await open(true), R = n.R;
		await enter(n, 'still');
		check((await R('.xtabs').textContent()).includes('選んでいません'), '因子周回が空のとき、対象スキルは「選んでいません」');
		await shot(n, 'empty-before');
		await add(n, 0, A); await add(n, 3, B); await oldAdd(o, 0, A); await oldAdd(o, 3, B);
		await o.page.evaluate(() => { processImagesAndStitch(); });
		await R('[data-run="start"]').click();
		await idle(o); await idle(n);
		const a = await snap(o);
		check(a.list.length > 10 && a.read.filter(Boolean).length === 2, '因子周回が空でも、読めたスキルが並ぶ', a.list.length);
		same(a, await snap(n), '空で読み取り');
		await R('[data-view="0"]').click();
		const t = await table(n), want = await o.page.evaluate(() => [...document.querySelectorAll('#result-tbody button[data-result-skill-id]')].map((e) => e.textContent));
		check(eq(t.map((r) => [r.name, r.v]), await wantRows(o, [0])), '空で読み取り：★の表が前の画面の結果と同じ', t.slice(0, 3));
		check(want.length > 10 && eq(t.filter((r) => r.id).map((r) => r.name), want), '空で読み取り：説明を出せるスキルが前の画面と同じ', [t.filter((r) => r.id).length, want.length]);
		await shot(n, 'empty');
		for (const x of [o, n]) { await boot(x.page, x === n, 'special.html'); await x.page.waitForFunction(() => personResults.some(Boolean)); }
		await enter(n, 'still');
		await rest(n, 600);
		same(await snap(o), await snap(n), '開き直し');
		await R('[data-view="0"]').click();
		check(eq((await table(n)).map((r) => [r.name, r.v]), await wantRows(o, [0])), '開き直しても、前の★の表が出る');
		await still(n);
		check(await n.page.evaluate(() => !persons.some((p) => p.files.length)) && await R('[data-run="start"]:not([disabled])').count() === 0, '開き直したあとは画像が0枚で、「開始する」は押せない');
		await shot(n, 'reopen');
		await o.page.evaluate(() => { openDrawer('result'); });
		await rest(o, 600);
		await o.page.evaluate(() => { sendSetToDeckAlpha(0); });
		await o.page.waitForFunction(() => document.querySelector('.dads-band'));
		await R('[data-deck="0"]').click();
		await n.page.waitForFunction(() => document.querySelector('.dads-band'));
		await rest(n, 900);
		const pa = await parents(o), pb = await parents(n);
		check(pa.length === 1 && eq(pa, pb) && await n.page.locator('.dads-band [data-undo]').isVisible(), '開き直した結果を登録した親の中身が前の画面と同じで、取り消しの帯が出る', [pa, pb]);
		for (const x of [o, n]) await x.page.evaluate(() => { deckTemplateManager.ops.commitAddPlan('検査', { add: UmaSkillDeckCore.taggedSkillPool().slice(0, 60).map((s) => s.id) }); });
		await rest(n, 900);
		const a3 = await snap(o);
		check(!eq(a3.list, a.list), '読んだあとに因子周回を選ぶと、表の対象が変わる', a3.list.length);
		same(a3, await snap(n), '選んだあと');
		await R('[data-view="0"]').click();
		check(eq((await table(n)).map((r) => [r.name, r.v]), await wantRows(o, [0])), '選んだあと：★の表も、読み直さずに変わる');
		errs(o, '前の画面'); errs(n, '新しい画面');
		await o.ctx.close(); await n.ctx.close();
	}

	if (on('solo')) {
		const o = await open(false), n = await open(true), both = [o, n], R = n.R;
		const dummy = [{ name: 'a.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') }], sr = '#skillres-wrap .sr-result img', fs1 = '#fsel-wrap .fs-box img';
		const fake = async (x, scripts, make) => { for (const s of scripts) await x.page.addScriptTag({ content: s }); await x.page.evaluate((m) => { const src = new Function('return ' + m); window.UmaVideoFrames = Object.assign({}, window.UmaVideoFrames, { openSource: async () => src() }); }, make); };
		const hash = (x, sel) => x.page.evaluate(async (sel) => { const i = document.querySelector(sel); if (!i) return null; await i.decode(); return [i.naturalWidth, i.naturalHeight, Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(i.src)).arrayBuffer()))).join()]; }, sel);
		const equal = async (sel, name, not) => { await idle(o); await idle(n); const a = await hash(o, sel), b = await hash(n, sel); check(!!a && eq(a, b) && (!not || !eq(a, not)), name + 'が前の画面と同じ', [a && a.slice(0, 2), b && b.slice(0, 2)]); check(await n.page.locator(sel).first().isVisible(), name + 'が画面の中に見える'); return a; };
		const kind = (t) => R(`.xkind button:text-is("${t}")`).click();
		await enter(n, 'still');
		for (const x of both) { await x.page.addScriptTag({ content: SYNTH85 }); await x.page.addScriptTag({ content: FACTOR }); await x.page.addScriptTag({ content: SKILL_SYNTH }); }
		const stills = (await o.page.evaluate(async () => Promise.all((await __skillSynth.make(3, 14)).map((f) => new Promise((r) => { const v = new FileReader(); v.onload = () => r(v.result.split(',')[1]); v.readAsDataURL(f); }))))).map((s, i) => ({ name: 'skill-' + i + '.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }));
		await kind('本育成結果');
		await shot(n, 'result-before');
		await o.page.evaluate(() => selectPersonSet('skill'));
		await o.page.locator('#skillres-wrap [data-sr-input]').setInputFiles(stills);
		await still(n);
		await choose(n, () => R('[data-slot="0"]').click(), stills);
		await rest(n, 600);
		await o.page.click('#skillres-wrap [data-sr-act="build"]');
		await R('[data-run="solo"]').click();
		const s1 = await equal(sr, '本育成結果（画像）の結合画像');
		await shot(n, 'result');
		await o.page.click('#skillres-wrap [data-sr-cols="2"]');
		await R('.xconf button:text-is("2列")').click();
		await equal(sr, '本育成結果（2列）', s1);
		await R('[data-reset]').click();
		await rest(n, 700);
		check(await n.page.locator(sr).count() === 0, '本育成結果をリセットできる');
		await o.page.click('#skillres-wrap [data-sr-act="clear"]');
		await o.page.evaluate(() => setUploadMode('video'));
		for (const x of both) await fake(x, [], '__skillSynth.video(30, 21)');
		await choose(o, () => o.page.click('#skillres-wrap [data-sr-act="video"]'), dummy);
		await choose(n, () => R('[data-solo-video]').click(), dummy);
		await equal(sr, '本育成結果（動画）の画像');
		await shot(n, 'result-video');

		for (const x of both) await fake(x, [SCENE], '__fsel.source([9, 15, 11], __fsel.planOf([9, 15, 11]))');
		await o.page.evaluate(() => selectPersonSet('fsel'));
		await kind('因子選択');
		await rest(n, 500);
		await shot(n, 'select-before');
		await choose(o, () => o.page.click('#fsel-wrap [data-fs-act="video"]'), dummy);
		await choose(n, () => R('[data-solo-video]').click(), dummy);
		const f1 = await equal(fs1, '因子選択（動画）の画像');
		await shot(n, 'select');
		await o.page.click('#fsel-wrap [data-fs-col="0"]');
		await R('.xcols button').first().click();
		await rest(o, 1200); await rest(n, 1200);
		await equal(fs1, '因子選択（列を外したあと）', f1);
		check(await R('.xconf label').filter({ hasText: '分類マーカー' }).count() === 1, '因子選択の設定に「分類マーカー」がある');
		await kind('因子一覧');
		await rest(n);
		check(await n.page.evaluate(() => persons.every((p) => !p.files.length)) && await R('[data-video="list"]').isEnabled(), '因子一覧へ戻ると、親の枠は空のまま');
		await kind('因子選択');
		await n.page.click('#pc-switch button');
		await rest(n, 900);
		check(await n.page.evaluate(() => ['skillres-wrap', 'fsel-wrap'].every((id) => { const e = document.getElementById(id); return !e.slot && e.parentElement.id !== 'pc-root'; })), '前の画面へ戻すと、借りた欄が元の場所へ戻る');
		errs(o, '前の画面'); errs(n, '新しい画面');
		await o.ctx.close(); await n.ctx.close();
	}

	if (on('same')) {
		/* 同じ部品（名前で探す）が、両方の画面で同じ位置・大きさにあるか。上の帯の左端・対象スキルの中身・設定の項目は、ツールで違うので比べない */
		const geo = (x) => x.page.evaluate(() => {
			const r = UmaPc.shell.root, seen = (e) => e && e.getClientRects().length > 0, box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); }, out = {}, css = (e) => { const c = getComputedStyle(e); return [c.fontSize, c.fontWeight, c.borderTopWidth]; };
			r.querySelectorAll('.xkind button,.xlr button,.xbig button,[data-still],.xgo label,.xgo button,.xcell .xa,.xcks label').forEach((e) => { const t = e.textContent.trim(), b = box(e); if (e.closest('.xconf')) b.splice(1, 1);   // 設定の段は下にそろえて置くので、項目の数で上下の位置が変わる
				if (seen(e)) out[t in out ? t + '（2つ目）' : t] = b.concat(css(e)); });
			[['左の列', '.xops'], ['右の画面', '.xmain'], ['設定の段の左と幅', '.xconf']].forEach(([n, q]) => { const b = box(r.querySelector(q)); out[n] = q === '.xconf' ? [b[0], b[2]] : b; });
			return out;
		});
		const fit = (x) => x.page.evaluate(() => {
			const r = UmaPc.shell.root, ops = r.querySelector('.xops').getBoundingClientRect(), bad = [];
			r.querySelectorAll('.xops button,.xops label,.pc-top button').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.left < 0 || b.right > innerWidth + 1 || (e.closest('.xops') && (b.right > ops.right + 1 || b.left < ops.left - 1)))) bad.push(e.textContent.slice(0, 20)); });
			return { bad: bad, x: document.documentElement.scrollWidth - innerWidth };
		});
		for (const [width, height, dark] of [[1400, 900, false], [1050, 755, true], [1440, 641, false], [1920, 1080, true]]) {
			const tag = `${width}×${height}${dark ? ' 暗い画面' : ''}`, e = await open(true, { file: 'exam.html', width, height, dark }), s = await open(true, { width, height, dark });
			await plan(s, 42);
			await enter(s, 'still');
			for (const k of ['因子一覧', '因子選択', '本育成結果']) {
				for (const x of [e, s]) { await x.R(`.xkind button:text-is("${k}")`).click(); await rest(x, 300); }
				if (k === '因子一覧') for (const x of [e, s]) { await still(x); await rest(x, 200); }
				const a = await geo(e), b = await geo(s);
				// 因子選択の「OCR処理」「画像結合」は、UmaStar では効かないので出さない
				if (k === '因子選択') for (const o of [a, b]) Object.keys(o).filter((n) => !/因子|本育成|ウィンドウ|動画|静止画を|左の列|右の/.test(n)).forEach((n) => delete o[n]);
				const diff = Object.keys(Object.assign({}, a, b)).filter((n) => !a[n] || !b[n] || a[n].some((v, i) => (typeof v === 'number' ? Math.abs(v - b[n][i]) > 1 : v !== b[n][i])));
				check(Object.keys(a).length > 6 && !diff.length, `${tag} ${k}：部品の名前・並び・位置・大きさが UmaExam と同じ`, diff.map((n) => [n, a[n], b[n]]).slice(0, 6));
				const f = await fit(s);
				check(!f.bad.length && f.x <= 0, `${tag} ${k}：はみ出さない`, f);
				await shot(s, `same-${width}-${k}`);
			}
			errs(s, tag);
			await e.ctx.close(); await s.ctx.close();
		}
	}
} catch (e) {
	check(false, '途中で止まった', String(e.stack || e).slice(0, 1200));
	if (SHOTS) for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: SHOTS + '/fail-' + i + '.png' }).catch(() => {});
} finally { await browser.close(); await server.close(); lock.release(); }
console.log(`${ok} OK / ${ng} NG`);
console.log(ng ? '総合: NG' : '総合: OK');
process.exit(ng ? 1 : 0);
