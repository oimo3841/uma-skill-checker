// 公開版の機能の一覧のうち、UmaExam の新しい画面に「ある」とされた行を、画面で1つずつ確かめる（番号は一覧の行の番号）。
// 使い方: node tests/pc/run-pc-rows.mjs [--form=pc|sp] [--shots=出力フォルダ]。画像は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';
import { openStill, slot } from './lib/exam-new.mjs';

const arg = (n) => (process.argv.find((a) => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const shots = arg('shots'), form = arg('form') || 'pc', sp = form === 'sp';
const DIR = 'test-images/2026-09-15_5';
if (!fs.existsSync(DIR)) { console.error('画像が無いので検査できません: ' + DIR); process.exit(3); }
const IMG = fs.readdirSync(DIR).filter((f) => /\.png$/i.test(f)).sort().map((f) => DIR + '/' + f);
const lock = acquireLock('tests/pc/run-pc-rows.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
const server = await startServer(), browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 400))); } };

const ctx = await browser.newContext({ viewport: sp ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: sp, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript((sp) => { if (sessionStorage.getItem('t')) return; sessionStorage.setItem('t', '1'); localStorage.setItem(sp ? 'uma-sp:trial' : 'uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); }, sp);
const p = await ctx.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(e.stack || String(e)));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const root = () => p.locator(sp ? '#sp-root' : '#pc-root');
const R = (q) => root().locator(q);
const F = form.toUpperCase() + ' ';
const wait = (ms) => p.waitForTimeout(ms);
const ready = async () => {
	await p.waitForFunction(() => { try { return skillList.length > 0; } catch (e) { return false; } }, null, { timeout: 60000 });
	await R(sp ? '.sx-t' : '.xops .xkind').first().waitFor({ timeout: 60000 });
	await closeNews(p);
	await wait(1500);
};
const popOpen = async () => (await R('#pop:not([hidden])').count()) > 0;
const closePop = async () => { if (await popOpen()) { await R('#pop .x').click(); await wait(400); } };
const text = () => p.evaluate((id) => document.getElementById(id).shadowRoot.textContent, sp ? 'sp-root' : 'pc-root');
const clip = () => p.evaluate(() => navigator.clipboard.readText());
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await wait(300); await p.screenshot({ path: path.join(shots, form + '-' + name + '.png') }); } };
const choose = async (loc, files) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), loc.click()]); await c.setFiles(files); };
/** 1行ずつ。失敗しても次の行へ進む */
async function row(id, name, fn) {
	try { const r = await fn(); check(r === true, F + id + ' ' + name, r); } catch (e) { check(false, F + id + ' ' + name, String(e.message || e).slice(0, 300)); }
	await closePop();
}
const menu = async () => { if (sp) { await R('[data-sp="menu"]').first().click(); await wait(400); } };
/** 対象スキルの欄（上の帯から開く）。開いていれば押さない（押すと閉じる） */
const openTarget = async () => { if (!(await R('.xdrop:visible').count())) { await R('.xtab[data-tab="skill"]').click(); await wait(300); } };
const toIn = async () => { if (!sp) { await p.keyboard.press('Escape'); await wait(300); await openTarget(); } };
/** 静止画の枠（PC は静止画の欄を開いてから） */
const cell = async (i) => (sp ? R('.slot[data-slot="' + i + '"]') : await slot(R, i));
const openResultPage = async () => { if (sp) { if (!(await R('.sx-res').count())) { await R('[data-see]').click(); await wait(500); } } else { await R('.xtab[data-tab="pic"]').click(); await wait(500); } };
const tableTab = async () => { await openResultPage(); if (!sp) { await R('.xtab[data-tab="star"]').click(); await wait(400); } if (sp) { await R('.spi-tabs button:text-is("照合結果")').click(); await wait(400); } };

await p.goto(server.base + '/exam.html', { waitUntil: 'load' });
await ready();

await row('共01', 'ツールの切り替え', async () => { await menu(); const t = sp ? await text() : await R('.u-rail').first().textContent(); return t.includes('UmaStar') && t.includes('Deck') || t.slice(0, 200); });
await row('共02', '画面の色（自動・明・暗）', async () => {
	await menu();
	const get = () => p.evaluate(() => UmaTheme.get()), b = sp ? R('[data-sp="theme"]') : R('[data-pc="theme"]');
	const seen = [await get()];
	for (let i = 0; i < 3; i++) { if (sp && !(await popOpen())) await menu(); await b.click(); await wait(300); seen.push(await get()); }
	return new Set(seen).size === 3 && seen[0] === seen[3] || seen;
});
await row('共03', '更新履歴', async () => { await menu(); await R(sp ? '[data-sp="news"]' : '[data-pc="news"]').click(); await wait(800); const t = await R('#pop').textContent(); return t.includes('更新履歴') || t.slice(0, 100); });
await row('共05', 'Esc・外側を押して小窓を閉じる', async () => {
	const open = () => R('[data-open="reg"]').click();
	await open(); await wait(300);
	await p.keyboard.press('Escape'); await wait(400);
	const a = !(await popOpen());
	await open(); await wait(300);
	await p.mouse.click(5, 5); await wait(400);
	const b = !(await popOpen());
	return a && b || { esc: a, outside: b };
});
await row('共07', '別のタブで変えた内容の反映', async () => {
	const other = await ctx.newPage();
	await other.goto(server.base + '/exam.html', { waitUntil: 'load' });
	const before = await p.evaluate(() => document.documentElement.getAttribute('data-theme'));
	await other.waitForFunction(() => window.UmaTheme);
	const to = before === 'dark' ? 'light' : 'dark';
	await other.evaluate((v) => UmaTheme.set(v), to);
	await wait(800);
	const after = await p.evaluate((id) => [document.documentElement.getAttribute('data-theme'), document.getElementById(id).shadowRoot.querySelector('.pc').classList.contains('dark')], sp ? 'sp-root' : 'pc-root');
	await other.evaluate(() => UmaTheme.set('auto'));
	await other.close();
	return after[0] === to && after[1] === (to === 'dark') || after;
});
await row('試01', '対象の選び方4つ・足す／外す名前', async () => {
	const seen = [];
	for (const v of ['expanded', 'curated', 'efficiency', 'default']) { await R(`[data-scope="${v}"]`).click(); await wait(500); seen.push(await p.evaluate(() => targetScopeMode)); }
	await R('[data-scope="expanded"]').click(); await wait(500);
	if (!sp) { await R('[data-scope="expanded"]').hover(); await wait(300); }
	const names = await p.evaluate(() => EXPANDED_EXTRA_SKILL_NAMES[0] || '');
	const t = await text();
	await R('[data-scope="default"]').click(); await wait(400);
	return seen.join() === 'expanded,curated,efficiency,default' && !!names && t.includes(names) || { seen, names, t: t.replace(/\s+/g, ' ').slice(0, 300) };
});
await row('試02', '効率の区切り・初期値に戻す・説明', async () => {
	await R('[data-scope="efficiency"]').click(); await wait(800);
	const sel = () => p.evaluate(() => targetListSummary().skills);
	const a = await sel();
	await p.locator('.eff-hit').nth(1).click(); await wait(500);
	const b = await sel();
	await p.locator('#eff-reset-btn').click(); await wait(500);
	const c = await sel();
	await R('[aria-label="効率を指定の説明"]').click(); await wait(300);
	const help = (await R('#pop').textContent()).length > 40;
	await closePop();
	await R('[data-scope="default"]').click(); await wait(400);
	return a !== b && c === a && help || { a, b, c, help };
});
await row('試03', 'シナリオ因子・遺伝子・レース因子・その他因子と一覧', async () => {
	const labels = await p.evaluate(() => UmaPc.screen ? null : null);
	const out = [], shown = sp ? '' : ':visible', at = sp ? '' : '.xdrop ';
	if (!sp) await openTarget();
	for (const n of ['シナリオ因子', '遺伝子', 'レース因子', 'その他因子']) {
		const sum = () => p.evaluate(() => [targetListSummary().skills + targetListExtraNote(targetListSummary()), raceFactorsOn, otherFactorsOn].join());
		const a = await sum();
		await R(`${at}label:has-text("${n}")` + shown).first().click(); await wait(500);
		const b = await sum();
		await R(`${at}label:has-text("${n}")` + shown).first().click(); await wait(500);
		await R(`${at}[aria-label^="${n}"]` + shown).first().click(); await wait(300);
		const list = (await R('#pop').textContent()).length > n.length + 10;
		await closePop();
		out.push([n, a !== b, list]);
	}
	return out.every((x) => x[1] && x[2]) || out;
});
await row('試04', '対象スキルの一覧・並べ替え・コピー', async () => {
	await R('[data-open="reg"]').click(); await wait(400);
	const first = () => R(sp ? '.sx-reg > div' : '.reg > div').first().textContent();
	const a = await first();
	await R('#pop button:text-is("効率の高い順")').click(); await wait(400);
	const b = await first();
	await R('#pop button:text-is("効率の高い順")').click().catch(() => {});
	await R('#pop button:has-text("スキル名をコピー")').click(); await wait(500);
	const c = (await clip()).split('\n').length;
	return a !== b && c > 30 || { a, b, c };
});
await row('試05', '対象スキルと画像を選ぶ所が同じ画面にある', async () => (await R('.sx-t, [data-open="reg"]').first().isVisible()) && (await R(sp ? '.slot[data-slot="0"]' : '[data-still]').first().isVisible()));
await row('画06', '撮り方の説明', async () => {
	if (sp) { await R('[aria-label="撮り方"]').click(); await wait(300); return (await R('#pop').textContent()).includes('撮り方'); }
	return (await R('.xstage h2:text-is("撮り方"):visible').count()) > 0 && (await R('.xhow:visible').first().textContent()).length > 10;
});
await row('画01', '静止画をドラッグで入れる・親A／親B', async () => {
	if (!sp) await slot(R, 3);
	const b64 = fs.readFileSync(IMG[0]).toString('base64');
	await p.evaluate(({ b64, id }) => {
		const dt = new DataTransfer();
		dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'drop.png', { type: 'image/png' }));
		const slot = document.getElementById(id).shadowRoot.querySelector(id === 'sp-root' ? '.slot[data-slot="3"]' : '.xcell [data-slot="0"]');
		for (const t of ['dragover', 'drop']) slot.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt }));
	}, { b64, id: sp ? 'sp-root' : 'pc-root' });
	await wait(800);
	return await p.evaluate(() => persons[3].files.length) === 1;
});
await row('画03', 'セットをクリア', async () => {
	if (!sp && await R('.xtab[data-tab="pic"]').isEnabled()) { await R('.xtab[data-tab="pic"]').click(); await wait(400); }
	if (sp) await R('.set.sB .gh button').last().click();
	else { const v = R('[data-view="1"]'); if (await v.count()) await v.click(); await R('[data-reset]').click(); const v0 = R('[data-view="0"]'); if (await v0.count()) await v0.click(); }
	await wait(500);
	return await p.evaluate(() => persons[3].files.length) === 0;
});
await row('共08', '元に戻す', async () => {
	if (sp) await R('#toast button:has-text("元に戻す"), .u-toast button').first().click();
	else await R('[data-undo]').click();
	await wait(600);
	return await p.evaluate(() => persons[3].files.length) === 1;
});
// 公開版の UmaExam には「結合だけ」のボタンが無い。PC版は結果の画面の「結合画像を作る」、スマホ版は見本の「結合だけ」を確かめる
if (!sp) await row('画09', '結果の画面の「結合画像を作る」', async () => {
	await choose(await cell(0), IMG.slice(0, 2));
	await wait(800);
	// 「結果」は読み取るまで押せないので、先に読み取りだけする（PC版は「画像結合」の印を外して始める）
		if (sp) await R('[data-run="ocr"]').click();
		else { await R('.xgo label:has-text("画像結合")').click(); await R('[data-run="start"]').click(); }
	await p.waitForFunction(() => personResults[0] && !busyBtnId, null, { timeout: 180000 });
	await wait(1500);
	await openResultPage();
	if (sp) await R('button:text-is("結合画像を作る")').click();
	else { await R('button:text-is("結合画像を作る")').click(); }
	await p.waitForFunction(() => document.querySelector('#stitch-result-content img') && !stitchInProgress && !busyBtnId, null, { timeout: 180000 });
	await wait(1500);
	/* 親B は画像が1枚で作れないので、作れる親A を見る */
	if (!sp) { const v0 = R('[data-view="0"]'); if (await v0.count()) { await v0.click(); await wait(400); } }
	await shot('combine');
	/* 後の行のために「画像結合」の印を戻す */
	if (!sp) { await toIn(); await R('.xgo label:has-text("画像結合")').click(); }
	const shown = (await R('img[alt^="結合画像"]').count()) > 0 || await p.evaluate(() => ({ old: !!document.querySelector('#stitch-result-content img'), box: document.getElementById('pc-root').shadowRoot.querySelector('.stitch') && document.getElementById('pc-root').shadowRoot.querySelector('.stitch').textContent.slice(0, 200), err: document.getElementById('stitch-result-content').textContent.replace(/\s+/g, ' ').slice(0, 200) }));
	await toIn();
	return shown;
});
if (sp) await row('画09', '画像の結合だけをする（見本の「結合だけ」）', async () => {
	await choose(await cell(0), IMG.slice(0, 2));
	await wait(800);
	await R('[data-run="only"]').click();
	await p.waitForFunction(() => document.querySelector('#stitch-result-content img') && !stitchInProgress, null, { timeout: 120000 });
	await wait(1000);
	return (await p.evaluate(() => personResults.every((r) => !r))) || 'OCR も走った';
});
await closePop();
await row('画07', 'OCR処理＋画像結合・進み具合・失敗しない', async () => {
	if (!(await p.evaluate(() => persons[0].files.length))) await choose(await cell(0), IMG.slice(0, 2));
	if (!sp) { await toIn(); await openStill(R); }
	await R(sp ? '[data-run="stitch"]' : '[data-run="start"]').first().click();
	// PC版は、読んだことのあるセットを読み直す間は、上の帯の「読み取り中 N%」で進み具合を見せる
	const prog = await R(sp ? '.spi-prog' : '[role="progressbar"], .xset em:has-text("読み取り中")').first().waitFor({ state: 'attached', timeout: 8000 }).then(() => true, () => false);
	await p.waitForFunction(() => personResults[0] && !busyBtnId && !stitchInProgress, null, { timeout: 180000 });
	await wait(1500);
	return prog || '進み具合が出ない';
});
await row('画15', '読み直されても最後の照合結果が残る', async () => {
	const before = await p.evaluate(() => Object.keys(personResults[0]).length && resultSkillList().length);
	await p.reload({ waitUntil: 'load' });
	await ready();
	const after = await p.evaluate(() => ({ r: !!personResults[0], n: resultSkillList().length }));
	return after.r && after.n === before || { before, after };
});
if (sp) await row('画14', '選んでいるスキルを変えたら「もう一度OCRを」と知らせる', async () => {
	await toIn();
	await R('[data-scope="expanded"]').click(); await wait(800);
	let t = await text();
	if (!t.includes('もう一度OCR')) { await openResultPage(); t = await text(); }
	const ok = t.includes('もう一度OCR');
	await closePop(); await toIn();
	await R('[data-scope="default"]').click(); await wait(500);
	return ok || t.slice(0, 200);
});
else await row('画14', '選んでいるスキルを変えたら、読み直さずに★の数を今の対象にそろえる', async () => {
	const lines = () => p.evaluate(() => [document.getElementById('copy-data').value.split('\n').length, skillOnlyList.length]);
	await toIn();
	await R('[data-scope="expanded"]').click(); await wait(1500);
	const a = await lines(), t = await text();
	await R('[data-scope="default"]').click(); await wait(1500);
	const b = await lines();
	return a[0] === a[1] && b[0] === b[1] && a[1] > b[1] && !t.includes('もう一度OCR') || { a, b };
});
// 読み直したあとの結果でも、以下の行を確かめられるように、もう一度読む
await choose(await cell(0), IMG.slice(0, 2)).catch(() => {});
await wait(1500);
if (await R(sp ? '[data-run="stitch"]' : '[data-run="start"]').first().isEnabled().catch(() => false)) {
	await R(sp ? '[data-run="stitch"]' : '[data-run="start"]').first().click();
	await wait(1000);
	await p.waitForFunction(() => personResults[0] && !busyBtnId && !stitchInProgress && document.querySelector('#stitch-result-content img'), null, { timeout: 180000 });
	await wait(1500);
}
await closePop();
if (!sp) { await p.keyboard.press('Escape'); await wait(400); }
await row('結01', '設定（列・入れる人・入れる部品）', async () => {
	await toIn();
	if (sp) { await R('.sx-confbtn').click(); await wait(400); }
	const st = () => p.evaluate(() => [localStorage.getItem('uma-exam-stitch-cols'), JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('uma-exam')))]);
	const a = (await st())[1];
	await R(`button:text-is("2列")`).first().click(); await wait(400);
	await R(sp ? 'button:text-is("3人")' : '.xconf button:text-is("親だけ")').first().click(); await wait(400);
	await R('label:has-text("検出数カード")').first().click(); await wait(400);
	const b = (await st())[1];
	await R(`button:text-is("3列")`).first().click(); await wait(300);
	await R('label:has-text("検出数カード")').first().click(); await wait(300);
	return a !== b || 'かわらない';
});
await row('結07', '画像を更新・更新が要る印', async () => {
	await openResultPage();
	const btn = R((sp ? '.sx-res' : '.xconf') + ' button:text-is("画像を更新")').first();
	await R((sp ? '.sx-res' : '.xconf') + ' button:text-is("2列")').first().click(); await wait(800);
	const enabled = await btn.isEnabled();
	const src = () => p.evaluate(() => document.querySelector('#stitch-result-content img').src);
	const a = await src();
	await btn.click();
	await p.waitForFunction((a) => document.querySelector('#stitch-result-content img') && document.querySelector('#stitch-result-content img').src !== a, a, { timeout: 60000 });
	await R((sp ? '.sx-res' : '.xconf') + ' button:text-is("3列")').first().click(); await wait(500);
	return enabled || '押せない';
});
await row('結02', '見る・PNG を保存', async () => {
	await openResultPage();
	const img = R(sp ? '.spi-pic img' : '.xpic img').first();
	const seen = await img.isVisible();
	const [d] = await Promise.all([p.waitForEvent('download'), R('button:text-is("PNGをダウンロード")').first().click()]);
	return seen && /\.png$/.test(d.suggestedFilename()) || d.suggestedFilename();
});
await row('結08', 'コメントのコピー', async () => {
	await openResultPage();
	await R(sp ? 'button:has-text("コメントをコピー")' : '.xcm button').first().click(); await wait(500);
	return (await clip()).length > 5;
});
await row('結09', '表・すべて／検出あり／全員未検出', async () => {
	await tableTab();
	const n = () => R(sp ? '.spi-body table tbody tr' : '.board .row').count();
	const all = await n();
	await R('button:text-is("検出のみ"), button:text-is("検出あり")').first().click(); await wait(400);
	const found = await n();
	await R('button:text-is("未検出のみ"), button:text-is("全員未検出")').first().click(); await wait(400);
	const none = await n();
	await R('button:text-is("すべて")').first().click(); await wait(400);
	return found > 0 && none > 0 && found < all && none < all || { all, found, none };
});
await row('結10', 'スキル名で絞り込む', async () => {
	await tableTab();
	const n = () => R(sp ? '.spi-body table:not(.sx-hi) tbody tr' : '.board .row').count();
	const q = R('input[placeholder="スキル名で絞り込む…"]');
	const all = await n();
	await q.fill('コーナー'); await wait(500);
	const some = await n();
	await q.fill(''); await wait(400);
	return some > 0 && some < all || { all, some };
});
await row('結12', '★の数をコピー・コピーする並びを選ぶ', async () => {
	await tableTab();
	const press = async (q) => { await p.evaluate(() => navigator.clipboard.writeText('')); await R(q).first().click(); await wait(500); return (await clip()).replace(/\r\n/g, '\n'); };
	const a = await press('button:text-is("対象スキルの★の数をコピー")');
	const same = a === await p.evaluate(() => document.getElementById('copy-data').value);
	/* 小窓で1つ足すと、ボタンも1つ増える。中身の行数は一覧に出る数と同じ */
	const n0 = await R('[data-copy]').count();
	await R('[data-copy="pick"]').click(); await wait(600);
	await R('.cpo-l input[data-k="select"]').click(); await wait(300);
	const said = parseInt(await R('.cpo-l label:has(input[data-k="select"]) i').textContent(), 10);
	const b = (await press('[data-col="select"] footer button')).split('\n').length;
	/* AI用の説明は、同じ並びのコピーと行数が同じ。ツール連携用は見出しと5列。「?」は、押すと説明が出て、もう一度押すと消える */
	const [file] = await Promise.all([p.waitForEvent('download'), R('[data-guide="select"]').click()]);
	const guide = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
	const guided = guide.rowCount === b && guide.rows.length === b && file.suggestedFilename() === 'umasheet-因子選択の画面の順.json';
	await R('.cpo-l input[data-k="tool"]').click(); await wait(300);
	const tool = (await press('[data-col="tool"] footer button')).split('\n').map((l) => l.split('\t'));
	const tooled = tool.length > 600 && tool.every((r) => r.length === 5) && tool[0].join() === 'ID,因子,親A,祖A1,祖A2';
	const told = [];
	for (let i = 0; i < 2; i++) { await R('[data-k="?tool"]').click(); await wait(200); told.push(await R('.cpo-l .cpo-a').count()); }
	await R('.cpo-l input[data-k="tool"]').click(); await wait(300);
	await R('#pop .x').click(); await wait(600);
	const n1 = await R('[data-copy]').count();
	await p.evaluate(() => localStorage.removeItem('uma-exam-copy-orders'));
	return same && a.split('\n').length > 30 && b === said && b > 500 && n1 === n0 + 1 && guided && tooled && told.join() === '1,0' || { same, said, b, n0, n1, guided, tooled, told };
});
await row('試06', 'めろっぷ用・スコア計算機用のコピー', async () => {
	await tableTab();
	const want = await p.evaluate(() => [buildMelopCopyText(0, melopSheet), buildScoreCopy(scoreCopySets(), true).text]);
	const got = [];
	for (const q of ['[data-copy="melop0"]', '[data-copy="score"]']) {
		await p.evaluate(() => navigator.clipboard.writeText(''));
		await R(q).first().click(); await wait(500);
		got.push((await clip()).replace(/\r\n/g, '\n'));
	}
	return got.every((t, i) => t.length > 10 && t === want[i]) || got.map((t, i) => [t.length, want[i].length]);
});
await row('試07', '緑の数え方（実質53種／59種個別）', async () => {
	await tableTab();
	await R('button:has-text("59種個別")').first().click(); await wait(600);
	const a = await p.evaluate(() => countMode);
	await R('button:has-text("実質")').first().click(); await wait(600);
	return a === 'individual' && await p.evaluate(() => countMode) === 'equivalence' || a;
});
await row('結13', 'Deck に登録・登録後の知らせ・取り消し', async () => {
	await openResultPage();
	if (!sp) await tableTab();
	await p.locator(sp ? '#sp-root [data-deck]' : '#pc-root button:text-is("Deck に登録する")').first().click();
	await p.waitForFunction(() => document.querySelector('#deck-alpha-send-note .dads-band'), null, { timeout: 30000 });
	await wait(800);
	const note = p.locator('#deck-alpha-send-note');
	const shown = await note.isVisible();
	await note.locator('button:has-text("元に戻す"), button:has-text("取り消す")').first().click(); await wait(1500);
	return shown || '知らせが見えない';
});
await row('共06', '保存できなかったときの知らせ', async () => {
	await openResultPage();
	if (!sp) await tableTab();
	await p.evaluate(() => { const t = IDBDatabase.prototype.transaction; window.__t = t; IDBDatabase.prototype.transaction = function (s, m, o) { if (m === 'readwrite') throw new DOMException('full', 'QuotaExceededError'); return t.call(this, s, m, o); }; });
	await p.locator(sp ? '#sp-root [data-deck]' : '#pc-root button:text-is("Deck に登録する")').first().click();
	await wait(2500);
	const t = await p.evaluate(() => (document.getElementById('deck-alpha-send-note') || {}).textContent || '');
	const t2 = await text();
	await p.evaluate(() => { IDBDatabase.prototype.transaction = window.__t; });
	return /保存できません|登録できません/.test(t + t2) || (t + ' / ' + t2.slice(-200));
});
await row('共09', '読み込めなかったファイルの知らせ', async () => {
	await toIn();
	if (sp) { await R('button:text-is("動画")').first().click(); await wait(600); }
	await choose(R(sp ? '[data-video="0"]' : '[data-video="list"]'), [{ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') }]);
	await wait(4000);
	const t = await p.evaluate(() => document.body.textContent + '');
	const shown = await p.locator('[data-pc-lent]:has-text("読み込めませんでした")').first().isVisible().catch(() => false);
	return shown || /読み込めませんでした/.test(t) && '文はあるが見えない';
});
await row('画04', '動画（βテスト）を選ぶ・もう一度', async () => {
	const t = await text();
	return (await R(sp ? '[data-video="0"]' : '[data-video="list"]').isVisible()) && /β/.test(t + await p.evaluate(() => document.body.textContent)) || '入口が無い';
});
if (!sp) await row('画05', 'ゲームのウィンドウから取り込む', async () => (await R('[data-capture="list"]').isVisible()));
await row('画12', '本育成結果の取り込み', async () => {
	if (sp) { await R('button:text-is("静止画")').first().click(); await wait(600); await R('[data-solo-open="result"]').click(); }
	else { await R('.xops .xkind button:text-is("本育成結果")').click(); await wait(400); await openStill(R); }
	await wait(800);
	await choose(R(sp ? '[data-solo="0"]' : '.xcell [data-slot="0"]'), IMG.slice(0, 2));
	await p.waitForFunction(() => document.querySelectorAll('#skillres-wrap .sr-thumbs img').length === 2, null, { timeout: 30000 });
	await wait(800);
	if (sp) return (await R('[data-solo="1"] .thumbs img').count()) === 1 || '小さい画が出ない';
	return (await R('.xcell .xk').first().textContent()) === '2枚' || '枚数が出ない';
});
await row('画13', '因子選択の取り込み', async () => {
	if (sp) await R('[data-solo-open="select"]').click();
	else { await R('.xops .xkind button:text-is("因子選択")').click(); await wait(400); await openStill(R); }
	await wait(800);
	const box = await R(sp ? '[data-solo="0"]' : '.xcell [data-slot="0"]').first().isVisible();
	if (!sp) await R('.xops .xkind button:text-is("因子一覧")').click();
	return box;
});
await shot('end');
const odd = errors.filter((e) => !/QuotaExceeded|画像が1枚だけ|full|読み込め|読めない|broken|DEMUXER|decode/i.test(e));
check(odd.length === 0, F + 'コンソールのエラーが無い（わざと起こした失敗を除く）', odd.slice(0, 3));
clearTimeout(limit);
await browser.close(); lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log('総合: ' + (ng ? 'NG' : 'OK'));
process.exit(ng ? 1 : 0);
