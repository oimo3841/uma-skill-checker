// スマホ版の UmaStar に戻した機能（T475 の欠け）を、画面で1つずつ確かめる。使い方: node tests/sp/run-sp-restore.mjs [--shots=出力フォルダ]
// 静止画は test-images/ の実物（Git に入れない）。test:visual と同じロックを取る。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { closeNews } from '../pc/lib/news.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const shots = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const dir = 'test-images/2026-09-15_5';
if (!fs.existsSync(dir)) { console.error('画像が無いので検査できません: ' + dir); process.exit(3); }
const IMAGES = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort().map((f) => dir + '/' + f);
const lock = acquireLock('tests/sp/run-sp-restore.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 600))); } };
const server = await startServer();
const browser = await chromium.launch();
const limit = setTimeout(() => { console.log('[NG] 時間の上限（5分）'); process.exit(1); }, 5 * 60 * 1000);
try {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light', deviceScaleFactor: 2 });
	await ctx.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('uma-sp:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); } });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(e.stack || String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	const rest = (ms) => page.waitForTimeout(ms || 300);
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shells.sp && UmaPc.shells.sp.root && UmaPc.shells.sp.root.querySelector('.us-stp button'), null, { timeout: 60000 });
	await closeNews(page);
	await rest(800);
	const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await rest(350); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
	const S = (q) => page.locator('#sp-root').locator(q);
	const click = async (q) => { await S(q).first().click({ timeout: 8000 }); await rest(); };
	const back = async () => { await page.goBack(); await rest(600); };
	const popText = () => S('#pop').innerText();
	/** いちばん上に出ている物が、今の画面の q の中か */
	const onTop = (q) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getBoundingClientRect().width); if (!e) return false; const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!t && (e === t || e.contains(t)); }, q);

	/* ---- 本育成 ---- */
	await page.evaluate(() => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), races = c.getUpcomingRaces().filter((x) => x.selectable !== false);
		c.outside.setRace(races[0]);
		B.roster.ops.setFilter('style', 'senko');
		B.roster.ops.setUma(src.trainingUmamusume.entries.slice().sort((a, b) => b.releaseOrder - a.releaseOrder)[3].id);
		const seen = new Set(), pick = [];
		for (const x of src.supportCard.entries.slice().reverse()) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
		B.roster.ops.changeCards(c.sortCardIdsByType(pick));
	});
	await rest(900);
	for (const [w, h] of [[360, 640], [390, 844]]) {
		await page.setViewportSize({ width: w, height: h });
		await rest(700);
		const cut = await page.evaluate(() => { const r = UmaPc.shells.sp.root, tl = r.querySelector('.us-tl').getBoundingClientRect(), undo = r.querySelector('.us-tl [data-a="undo"]').getBoundingClientRect(); return [...r.querySelectorAll('.us-tl [data-a="ncl"]')].map((b) => { const q = b.getBoundingClientRect(); return { t: b.textContent, ok: q.left >= tl.left && q.right <= undo.left + 0.5 }; }); });
		check(cut.length > 0 && cut.every((x) => x.ok), `${w}px：件数のボタン（${cut.map((x) => x.t).join('・')}）が切れない`, cut);
	}
	await shot('390-tools');
	await click('[data-a="total"]');
	check(/理論値（各スキルを最大のヒントLvで得た場合のスキルPt）[\s\S]*ヒント [\d,]+ Pt／イベント/.test(await popText()), '合計の内訳が出る');
	await shot('390-total');
	await back();
	const bang = await page.evaluate(() => [...UmaPc.shells.sp.root.querySelectorAll('.us-mh[data-a="card"]')].filter((b) => b.querySelector('.us-bang')).map((b) => b.dataset.v));
	check(bang.length > 0, '「!」の付くサポカがある', bang);
	if (bang.length) {
		await click('.us-mh[data-a="card"][data-v="0"]');
		await click('[data-a="plist"][data-v="1"]');
		await back();
		await click(`.us-mh[data-a="card"][data-v="${bang[0]}"]`);
		check(await S('#us-pan .u-choice [data-a="evc"]').count() > 0, '「入れ替える」を見たあとでも、「!」のサポカを押すとイベントが開く');
		await shot('390-bang');
		await back();
	}
	const hasNote = await S('.us-tl [data-a="note"]').count();
	if (hasNote) { await click('.us-tl [data-a="note"]'); check((await popText()).length > 10, '「注意」を押すと知らせが読める', await popText()); await shot('390-note'); await back(); }
	else console.log('[--] いまの編成には知らせが無い');
	await click('.us-mh[data-a="uma"], .us-mh[data-a="mem"], .us-mh[aria-label^="育成ウマ娘"]');
	if (await S('#us-pan .us-info').count()) { await click('#us-pan .us-info'); check(/★3・覚醒レベル最大として扱います/.test(await S('#toast').innerText()), '育成ウマ娘の欄の「？」で扱いが分かる'); await back(); }
	else check(false, '育成ウマ娘の欄に「？」がある');

	/* ---- まとめて選ぶ・進化・条件で検索（T476） ---- */
	const unsel = await S('.us-tl [data-a="ncl"][data-v="maybe"]').first().innerText();
	await click('.us-tl [data-a="ncl"][data-v="maybe"]');
	await rest(600);
	const nEv = await S('#us-pan .u-choice').count();
	check(nEv > 3, `「${unsel}」を押すと、編成全部のイベントが1つの一覧に並ぶ（${nEv}件）`);
	check(/選択肢1/.test(await popText()), '選択肢に番号が付く');
	await shot('390-batch');
	const radios = S('#us-pan .u-choice:not(:has(.us-auto)) [data-a="evc"][aria-checked="false"]');
	const key = await radios.first().getAttribute('data-k');
	await radios.first().click();
	await rest(600);
	const on = `#us-pan [data-a="evc"][data-k="${key}"][aria-checked="true"]`;
	check(await S(on).count() === 1, '一覧の中で選べる');
	await click(on);
	await rest(600);
	check(await S(on).count() === 0, 'もう一度押すと未選択に戻る', await page.evaluate((k) => { const e = UmaPc.bridge.roster && UmaSkillDeckCore.screen.rosterSkillResultOf; return { key: k, pressed: [...UmaPc.shells.sp.root.querySelectorAll('#us-pan [data-k="' + k + '"]')].map((b) => [b.dataset.v, b.getAttribute('aria-checked'), b.parentElement.querySelector('h4').textContent]) }; }, key));
	const colored = await S('#us-pan .us-gold').count();
	check(colored > 0, `金スキルの名前に色が付く（${colored}か所）`);
	await back();
	await click(`.us-mh[data-a="card"][data-v="${bang[0]}"]`);
	await rest(400);
	check(await S('#us-pan [data-a="evc"]').count() > 0 && await S('#us-pan .u-subtitle').count() > 0, 'カードごとの欄も同じ中身');
	await back();
	if (await S('[data-a="evo"]').first().isEnabled()) {
		await S('[data-a="evo"]').first().click();
		await rest(1200);
		const t = await popText();
		check(/進化スキル \d+／\d+/.test(t) && await S('#us-pan [data-a="evp"], #us-pan [data-a="evq"]').count() > 0, '進化の欄に選ぶ所が出る', t.slice(0, 200));
		await shot('390-evo');
		await back();
	} else check(false, '進化のボタンが押せる');
	/* 実装前の印（今のデータに無ければ、1枚を先の日付にして見る） */
	await click('.us-mh[data-a="card"][data-v="0"]');
	await click('[data-a="plist"][data-v="1"]');
	await page.evaluate(() => { for (const e of UmaSkillDeckCore.getTrainingSources().supportCard.entries) e.releaseAt = '2099-01-02T12:00:00+09:00'; });
	await S('#us-q').fill('ラ');
	await rest(500);
	const marks = await S('#us-list .us-soon').allInnerTexts();
	check(marks.length > 0 && marks.every((t) => t === '1/2〜'), '実装前のカードに日付の印が付く', marks.slice(0, 3));
	await shot('390-soon');
	await page.evaluate(() => { for (const e of UmaSkillDeckCore.getTrainingSources().supportCard.entries) delete e.releaseAt; });
	await back();

	/* 収録データに無いカードがある編成の知らせ */
	await page.evaluate(() => { const B = UmaPc.bridge, ids = UmaSkillDeckCore.getTrainingSources().supportCard.entries; B.roster.ops.changeCards(['card-none'].concat(ids.slice(0, 1).map((e) => e.id))); });
	await rest(700);
	if (await S('.us-tl [data-a="note"]').count()) { await click('.us-tl [data-a="note"]'); const t = await popText(); check(/読み込めないものがあります/.test(t), '読み込めないカードがあると「注意」で分かる', t.slice(0, 200)); await shot('390-note'); await back(); }
	else console.log('[--] 無いカードは編成に入れられない（知らせは出せない）');

	/* 順位表は出さない（2026-12-30 の決定）。本育成に入口が無く、因子周回のオススメサポは前からある一覧だけ */
	check(await S('[data-a="rk"]').count() === 0, '本育成に「オススメの組」が無い');
	await click('[data-a="step"][data-v="2"]');
	await click('.us-tl [data-a="osu"]');
	await rest(2500);
	check(await S('#us-pan .rk, #us-pan .rk-t').count() === 0 && await S('#us-pan .obar').isVisible(), 'オススメサポは前からある欄だけ（順位表が無い）');
	await shot('390-out');
	await back();
	await click('[data-a="step"][data-v="1"]');

	/* 金・進化の行の左の線と、回復・緑・デバフの名前の色 */
	const look = await page.evaluate(() => {
		const root = document.getElementById('sp-root').shadowRoot || document.getElementById('sp-root');
		const of = (sel, prop) => { const e = root.querySelector(sel); return e ? getComputedStyle(e)[prop] : null; };
		return { gold: of('.us-q.gold', 'boxShadow'), evo: of('.us-q.evo', 'boxShadow'), plain: of('.us-q:not(.gold):not(.evo):not(.uq):not(.t-heal):not(.t-passive):not(.t-debuff) .nm b', 'color'), heal: of('.us-q.t-heal .nm b', 'color'), passive: of('.us-q.t-passive .nm b', 'color'), debuff: of('.us-q.t-debuff .nm b', 'color') };
	});
	for (const [k, name] of [['gold', '金の行の左の線'], ['evo', '進化の行の左の線']]) if (look[k] === null) console.log('[--] ' + name + '：この編成には行が無い'); else check(/inset/.test(look[k]), name, look[k]);
	for (const [k, name] of [['heal', '回復'], ['passive', '緑'], ['debuff', 'デバフ']]) if (look[k] === null) console.log('[--] ' + name + 'の名前の色：この編成には行が無い'); else check(look[k] !== look.plain, name + 'の名前の色が地の字と違う', look);

	/* ---- 因子周回 ---- */
	await click('[data-a="step"][data-v="2"]');
	await click('.us-mh[data-a="fcard"][data-v="0"]');
	await S('#pop [data-a="setc"]').nth(12).click();
	await rest(700);
	if (await S('#us-pan').count()) await back();
	await click('.us-mh[data-a="fcard"][data-v="0"]');
	await rest(500);
	check(await S('#us-pan .us-fev .u-choice').count() > 0, '因子周回のサポカを押すと、イベントと選択肢・レベルが出る');
	await shot('390-fcard');
	await back();
	await click('[data-a="add"]');
	check(await S('[data-a="impset"]').isEnabled(), '「スクショで追加」が押せる');
	await click('[data-a="impset"]');
	check(await S('#us-pan .us-guide').isVisible(), '撮る画面の見本が出る');
	await shot('390-shot-guide');
	const before = await page.evaluate(() => (UmaPc.bridge.sets.getCurrent().set.skillIds || []).length);
	const [chooser] = await Promise.all([page.waitForEvent('filechooser'), S('[data-a="shotpick"]').click()]);
	await chooser.setFiles('img/skillset-guide-2026-09-14.webp');
	await S('#us-pan [data-a="hadd"]').waitFor({ timeout: 180000 });
	await rest(500);
	await shot('390-shot-result');
	await click('#us-pan [data-a="hadd"]');
	await rest(900);
	const after = await page.evaluate(() => (UmaPc.bridge.sets.getCurrent().set.skillIds || []).length);
	check(after > before, `スクショで読んだスキルが因子周回に入る（${before}→${after}種）`);
	if (await S('#us-pan').count()) await back();

	/* 条件で検索 */
	await click('[data-a="add"]');
	await click('[data-a="cond"]');
	await rest(1000);
	check(await S('#us-pan [data-a="cax"]').count() > 5, '「条件で検索」の欄が出る');
	await S('#us-pan [data-a="cax"]').filter({ hasText: /^中盤$/ }).first().click().catch(() => S('#us-pan [data-a="cax"]').first().click());
	await rest(500);
	const before0 = await page.evaluate(() => (UmaPc.bridge.sets.getCurrent().set.skillIds || []).length);
	await click('#us-pan [data-a="cpick"]:not([disabled])');
	await shot('390-cond');
	await click('#us-pan [data-a="cadd"]');
	await rest(600);
	const after0 = await page.evaluate(() => (UmaPc.bridge.sets.getCurrent().set.skillIds || []).length);
	check(after0 === before0 + 1, `条件で検索から追加できる（${before0}→${after0}種）`);
	if (await S('#us-pan').count()) await back();

	/* ---- ③：辞書・色を付ける・スキルの説明 ---- */
	await click('[data-a="step"][data-v="3"]');
	await S('.spi').waitFor();
	await S('.spi-adv .spi-link').click();
	await rest();
	await S('.spi-adv button:text-is("誤認識の読み替え辞書")').click();
	await rest(500);
	const dict = S('#pop .spi-dict');
	check(await dict.isVisible(), '読み替え辞書を開ける');
	await dict.fill('検査の誤字 = 左回り○');
	await rest(300);
	await shot('390-dict');
	check(await page.evaluate(() => Object.values(localStorage).some((v) => String(v).includes('検査の誤字'))), '書いた辞書が保存される');
	await S('#pop button:text-is("クリア")').click();
	await rest(300);
	check(await dict.inputValue() === '', '「クリア」で空になる');
	await back();

	const [ch] = await Promise.all([page.waitForEvent('filechooser'), S('.spi .slot[data-slot="0"]').click()]);
	await ch.setFiles(IMAGES);
	await rest(800);
	await S('[data-run="stitch"]').click();
	await page.waitForTimeout(1500);
	await page.waitForFunction(() => !busyBtnId && !stitchInProgress, null, { timeout: 240000, polling: 300 });
	await rest(1500);
	check(await S('.spi-res').isVisible(), '読み取りと結合が終わると結果が出る');
	check(await S('.spi-res #stitch-name-wrap, .spi-res .lent-stitch-name-wrap').count() > 0 && await page.locator('#stitch-save-name').isVisible(), '結合画像に「保存するときの名前」の欄が出る');
	const srcBefore = await S('.spi-pic img').getAttribute('src');
	await S('.spi-res button:text-is("色を付ける")').click();
	await page.waitForSelector('.mc', { timeout: 60000 });
	await rest(2500);
	check(await onTop('.mc'), '静止画の結合画像でも「色を付ける」の画面が上に出る');
	await shot('390-color');
	const mc = await page.evaluate(() => [...document.querySelectorAll('.mc button')].map((b) => b.textContent.trim()).filter(Boolean));
	check(mc.some((t) => /保存/.test(t)), '色を付ける画面に保存の操作がある', mc);
	await page.evaluate(() => { const b = [...document.querySelectorAll('.mc button')].find((x) => /閉じる|やめる|キャンセル/.test(x.textContent + (x.getAttribute('aria-label') || ''))); if (b) b.click(); });
	await rest(800);
	check(await page.evaluate(() => !document.querySelector('.mc')) && !!srcBefore, '色を付ける画面を閉じて戻れる');
	await S('.spi-tabs button:text-is("照合結果")').click();
	await rest(500);
	await S('.spi-t tbody .spi-nm').first().click();
	await rest(500);
	const desc = await S('.spi-t tr.spi-desc').innerText();
	check(desc.length > 5 && desc !== '説明がありません', 'スキル名を押すと説明が出る', desc);
	await shot('390-desc');
	check(errors.length === 0, '画面のエラーが0件', errors.slice(0, 3));
} catch (e) {
	check(false, '検査の途中で例外', String(e && e.stack || e));
} finally {
	clearTimeout(limit);
	await browser.close();
	server.close && server.close();
	lock.release && lock.release();
}
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exit(ng === 0 ? 0 : 1);
