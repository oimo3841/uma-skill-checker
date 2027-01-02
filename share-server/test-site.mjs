// 新しいサイトの通しの検査。合言葉・各ページ・読み取りと結合画像・共有コード・Deck・関連リンク・引き継ぎ・使われ方の記録を、本物の部品で確かめる。
//   WRANGLER=<wrangler の bin/wrangler.js> node share-server/test-site.mjs            … 手元（wrangler dev --local）で全部
//   BASE=<新しいサイト/> PASS_FILE=<合言葉を書いたファイル> node share-server/test-site.mjs … 置いた場所で
// OLD_DIR に「今のサイト」のファイル（git archive origin/main を展開したもの）を指定する。SHOTS に画の出し先。
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { chromium, webkit, devices } from 'playwright';
import { USER_DATA } from '../tests/visual/lib/fixtures.mjs';

const root = path.dirname(fileURLToPath(import.meta.url)), repo = path.join(root, '..');
if (!process.env.OLD_DIR) throw new Error('OLD_DIR を指定する'); const OLD_DIR = path.resolve(process.env.OLD_DIR);
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'uma-site-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const REMOTE = process.env.BASE, W = process.env.WRANGLER;
const NEW = REMOTE || 'http://127.0.0.1:8912/', OLD_ORIGIN = 'http://localhost:8911', OLD = OLD_ORIGIN + '/uma-skill-checker/';
const PASS = REMOTE ? fs.readFileSync(process.env.PASS_FILE, 'utf8').split(/\r?\n/).find((l) => /^([a-z]{4} ){5}[a-z]{4}$/.test(l)).replace(/ /g, '') : 'testonlypassword';
const NAMES = JSON.parse(fs.readFileSync(path.join(root, 'site/usage-names.json'), 'utf8'));
const links = JSON.parse(fs.readFileSync(path.join(root, 'links.json'), 'utf8'));

let ng = 0, total = 0;
const ok = (c, n, d) => { total++; if (!c) ng++; console.log((c ? '[OK] ' : '[NG] ') + n + (d !== undefined ? ' ' + JSON.stringify(d).replaceAll(PASS, '***').slice(0, 400) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 今のサイト（別の住所）と、切り替えの日の案内のページ ---------- */
const guide = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-guide-'));
execFileSync(process.execPath, [path.join(root, 'build-old.mjs')], { env: { ...process.env, OUT: guide, NEW_URL: NEW }, stdio: 'ignore' });
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', wasm: 'application/wasm', gz: 'application/gzip' };
const oldServer = http.createServer((q, s) => {
	const u = decodeURIComponent(q.url.split(/[?#]/)[0]);
	const [base, rel] = u.startsWith('/guide/') ? [guide, u.slice(7)] : [OLD_DIR, u.replace('/uma-skill-checker/', '')];
	const f = path.join(base, rel || 'index.html');
	if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
	s.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
await new Promise((r) => oldServer.listen(8911, r));

/* ---------- 新しいサイト（手元のとき） ---------- */
let proc = null, log = '';
if (!REMOTE) {
	if (!W) throw new Error('WRANGLER を指定する');
	execFileSync(process.execPath, [path.join(root, 'build-site.mjs')], { env: { ...process.env, NEW_URL: NEW, OLD_URL: OLD }, stdio: 'ignore' });
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-site-'));
	for (const d of ['share', 'dist', 'site']) fs.cpSync(path.join(root, d), path.join(tmp, d), { recursive: true });
	for (const f of ['worker.js', 'usage.js']) fs.copyFileSync(path.join(root, f), path.join(tmp, f));
	const cfg = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '')); delete cfg.build; // 置き場の3つも、この設定のまま手元に作られる
	cfg.ratelimits.forEach((r) => { r.simple.limit = 100000; });
	fs.writeFileSync(path.join(tmp, 'w.json'), JSON.stringify(cfg));
	fs.writeFileSync(path.join(tmp, '.dev.vars'), 'PASS_HASH=' + crypto.createHash('sha256').update(PASS).digest('hex'));
	proc = spawn(process.execPath, [W, 'dev', '-c', path.join(tmp, 'w.json'), '--local', '--port', '8912', '--inspector-port', '9912', '--persist-to', path.join(tmp, 'state')], { cwd: tmp, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
	proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
	for (let i = 0; ; i++) { try { await fetch(NEW + 'robots.txt', { signal: AbortSignal.timeout(2000) }); break; } catch { if (i > 120) throw new Error(log); await wait(500); } }
}
const stop = () => { oldServer.close(); if (proc) { try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); else proc.kill(); } catch { /* 終了済み */ } } };

/* ---------- 共通 ---------- */
const auth = { authorization: 'Basic ' + Buffer.from('uma:' + PASS).toString('base64') };
const errors = [], bad = [], hosts = new Set();
let shooting = false; // WebKit は画を撮るときに Playwright が様式を差し込み、CSP が断る
function watch(p, tag) {
	p.on('console', (m) => { if (m.type() === 'error' && !(shooting && /Refused to apply a stylesheet/.test(m.text()))) errors.push(tag + ' ' + m.text()); });
	p.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
	p.on('response', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) hosts.add(u.host); if (r.status() >= 400 && r.status() !== 401) bad.push(r.status() + ' ' + u.pathname); });
}
async function context(browser, form, theme, br, tag) {
	const dev = form === 'phone' ? (br === 'webkit' ? devices['iPhone 14'] : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }) : { viewport: { width: 1280, height: 900 } };
	const c = await browser.newContext({ ...dev, colorScheme: theme, acceptDownloads: true, httpCredentials: { username: 'uma', password: PASS } });
	c.on('page', (p) => watch(p, tag));
	// 新しいサイトの PC は新しい画面から始まる。この検査は今の画面の部品を押すので、今の画面を選んでおく
	if (form !== 'phone') await c.addInitScript(() => { try { if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'old'); } catch (e) { /* 保存の使えないページ */ } });
	// 置いた場所の検査では、使われ方の記録を送らせない（sendBeacon は通信の差し止めが効かないので、ページの側で置き換える。呼ばれた回数だけ覚える）
	if (REMOTE) await c.addInitScript(() => { const real = Navigator.prototype.sendBeacon; Object.defineProperty(Navigator.prototype, 'sendBeacon', { configurable: true, value(u, d) { if (!String(u).includes('/api/u')) return real.call(this, u, d); try { localStorage.setItem('uma-test-beacons', String(+(localStorage.getItem('uma-test-beacons') || 0) + 1)); } catch (e) { /* 数えないだけ */ } return true; } }); });
	return c;
}
const dismiss = async (p) => { for (let i = 0; i < 4; i++) if (await p.isVisible('#ui-notice').catch(() => false)) { await p.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {}); await p.waitForTimeout(300); } };
const noSideScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (p, n) => { shooting = true; try { await p.screenshot({ path: path.join(SHOTS, n + '.png') }); await p.waitForTimeout(200); } finally { shooting = false; } };
/** 作り物の親を n 人入れる（製品の保存の関数を使う） */
const seedDeck = async (p, n, sets = []) => {
	await p.waitForFunction(() => window.DeckAlpha && window.__deckAlpha && window.__deckAlpha.S.doc);
	await p.evaluate(async ({ n, sets }) => {
		const K = window.DeckAlpha, D = K.D, cos = D.costumes, sk = Array.isArray(D.skills) ? D.skills.map((x) => x.id) : Object.keys(D.skills);
		const person = (i) => ({ uma: cos[i % cos.length].id, blue: ['speed', 1 + i % 3], red: ['turf', 1 + i % 3], green: 1 + i % 3, skills: Object.fromEntries([0, 1, 2, 3, 4].map((j) => [sk[(i * 7 + j * 13) % sk.length], 1 + (i + j) % 3])), genes: {} });
		const parents = Array.from({ length: n }, (_, i) => Object.assign({ id: 'p' + (i + 1), date: '2026-12-20', no: i + 1, owner: 'self', sets, tags: { style: [] }, gp: [person(i + 50), person(i + 90)] }, person(i)));
		await K.store.replaceAll(Object.assign(K.emptyDoc(), { next: n + 1, parents }, sets.includes('exam') ? { exam: { id: 'exam', kind: 'exam', sends: 1, skills: Object.fromEntries(Object.keys(K.EFF).slice(0, 40).map((k) => [k, 1])) } } : {}));
	}, { n, sets });
};
const closeSheets = async (p) => { for (let i = 0; i < 6 && await p.evaluate(() => !document.getElementById('sheet').hidden); i++) { await p.evaluate(() => { const b = document.querySelector('#sheetIn [data-close]'); (b || document.getElementById('scrim')).click(); }); await p.waitForTimeout(300); } };
const deckCount = (p) => p.evaluate(async () => (await window.DeckAlpha.store.load()).parents.length);

/* ---------- 1. 合言葉なしでは、足した所も何も見えない ---------- */
{
	const paths = ['', 'special.html', 'exam.html', 'deck-alpha.html', 'move.html', 'move.js', 'move-config.js', 'data.html', '404.html', 'site/menu.js', 'site/links.js', 'site/hooks.js', 'site/usage.js', 'usage', 'api/u', 'api/p/22222222', 'robots.txt', 'no-such-page'];
	const st = await Promise.all(paths.map(async (u) => { const r = await fetch(NEW + u, { redirect: 'manual' }); const t = await r.text(); return [u, r.status, /UmaSheet|関連|引き継/.test(t)]; }));
	ok(st.every((s) => s[1] === 401 && !s[2]), '合言葉なしは全部401で中身が出ない', st.filter((s) => s[1] !== 401 || s[2]));
	const st2 = await Promise.all(paths.filter((u) => !['api/u', 'api/p/22222222', 'no-such-page'].includes(u)).map(async (u) => [u, (await fetch(NEW + u, { headers: auth })).status]));
	ok(st2.every((s) => s[1] === 200), '合言葉を入れると全部開く', st2.filter((s) => s[1] !== 200));
	const n = await fetch(NEW + 'no-such-page', { headers: auth }); ok(n.status === 404 && /ページがありません/.test(await n.text()), '無いページは「ページがありません」', n.status);
}

/* ---------- 2. 通し（ブラウザごと） ---------- */
const RUNS = (process.env.RUNS || 'chromium:special:pc:light,chromium:exam:phone:dark,webkit:special:phone:light,webkit:exam:phone:light').split(',').map((s) => s.split(':'));
for (const [br, tool, form, theme] of RUNS) {
	const tag = [br, tool, form, theme].join('-'), browser = await (br === 'webkit' ? webkit : chromium).launch();
	try {
		const ctx = await context(browser, form, theme, br, tag);
		const page = await ctx.newPage();
		await page.goto(NEW + tool + '.html'); await page.waitForLoadState('networkidle');
		await page.evaluate(({ t, d }) => { localStorage.setItem(t === 'special' ? 'uma-special-upload-mode' : 'uma-exam-upload-mode', 'image'); if (t === 'special') localStorage.setItem('umaSkillDeck:userData', JSON.stringify(d)); else localStorage.setItem('uma-exam-last-step', '2'); }, { t: tool, d: USER_DATA });
		await page.reload(); await page.waitForLoadState('load'); await page.waitForTimeout(2500); await dismiss(page);

		// ツール切り替えと関連リンク
		await page.click('#tool-dropdown-btn');
		ok(await page.isVisible('#links-menu-btn') && await page.isVisible('#move-menu-link') && await page.isVisible('#data-menu-link'), tag + ' ツール切り替えに3つの項目が出る');
		ok(await noSideScroll(page), tag + ' メニューを開いても横に動かない'); await shot(page, tag + '-menu');
		await page.click('#links-menu-btn');
		const got = await page.$$eval('#links-box .links-en', (e) => e.map((x) => ({ links: [...x.querySelectorAll('a')].map((a) => a.getAttribute('href')), text: x.querySelector('p').textContent, by: x.querySelector('.links-by').textContent })));
		ok(JSON.stringify(got) === JSON.stringify(links.map((e) => ({ links: e.links.map((l) => l.url), text: e.text, by: e.by }))), tag + ' 関連リンクの中身が links.json と同じ');
		ok(await noSideScroll(page), tag + ' 関連リンクを開いても横に動かない'); await shot(page, tag + '-links');
		await page.keyboard.press('Escape'); ok(await page.isHidden('#links-box'), tag + ' Esc で閉じる');

		// 本物の文字認識と結合画像
		await page.evaluate(() => selectStepTab(2));
		if (tool === 'special') await page.evaluate((id) => deckTemplateManager.setSelectedId(id), USER_DATA.templates[0].templateId);
		await page.waitForFunction(() => typeof skillList !== 'undefined' && skillList.length > 0);
		const dir = path.join(repo, 'test-images/2026-09-15_3');
		const imgs = [1, 2, 3, 4, 5, 6].map((n) => fs.readFileSync(path.join(dir, `2026-09-15_3_0${n}.png`)).toString('base64'));
		await page.evaluate((list) => { const f = (b, n) => new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], n + '.png', { type: 'image/png' }); for (let p = 0; p < 3; p++) addPersonFiles(p, [f(list[p * 2], p + 'a'), f(list[p * 2 + 1], p + 'b')]); }, imgs);
		await page.waitForFunction(() => !document.getElementById('process-stitch-btn').disabled, null, { timeout: 30000 });
		const t1 = Date.now(); await page.click('#process-stitch-btn');
		const btn = '#stitch-result-content .share-code-btn';
		await page.waitForSelector(btn, { timeout: 300000 }); await page.waitForFunction((s) => document.querySelector(s).getAttribute('aria-disabled') === 'false', btn, { timeout: 120000 });
		ok(true, tag + ' 読み取りと結合画像ができる（' + Math.round((Date.now() - t1) / 1000) + '秒）');
		await page.waitForTimeout(600); await shot(page, tag + '-stitch');
		await page.locator(btn).first().scrollIntoViewIfNeeded(); await page.click(btn);
		await page.waitForSelector('#stitch-result-content .share-code-note:not([hidden])', { timeout: 30000 });
		const code = (await page.textContent('#stitch-result-content .share-code-note span')).match(/[2-9A-Z]{8}/)[0];
		ok(!!code, tag + ' 共有コードが出る');
		const link = '#stitch-result-content .stitch-set-head a[download]';
		await page.waitForFunction((s) => !!document.querySelector(s)._shareShown, link, { timeout: 30000 }); // 帯を足した画像に差し替わるまで（文が出るのが少し先）
		const saved = path.join(SHOTS, tag + '-saved.png');
		const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(link)]); await dl.saveAs(saved);
		ok(fs.statSync(saved).size > 10000, tag + ' 結合画像を保存できる');
		// T429: 「QRコード」にチェックした結合画像。読み取りは node share-server/read-qr.py が画像から行う
		await page.check('#stitch-result-content .share-code-note input[type=checkbox]');
		await page.waitForFunction((s) => { const a = document.querySelector(s); return a._shareShown && a._shareShown.qr; }, link, { timeout: 30000 });
		const savedQr = path.join(SHOTS, tag + '-saved-qr.png');
		const [dlq] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(link)]); await dlq.saveAs(savedQr);
		const read = execFileSync('python', ['-I', path.join(root, 'read-qr.py'), savedQr], { encoding: 'utf8' }).trim();
		ok(read === (new URL(NEW).origin + '/C/' + code).toUpperCase(), tag + ' 画像の QRコードを読むと、そのコードの住所になる', read);
		await page.uncheck('#stitch-result-content .share-code-note input[type=checkbox]');
		// 照合結果の画面の「コピー」と、Deck に登録
		await page.evaluate(() => { if (typeof selectResultTab === 'function') selectResultTab('result'); openDrawer('result'); }); await page.waitForTimeout(800);
		if (br !== 'webkit') await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(NEW).origin });
		if (await page.isVisible('#result-copy-btn')) await page.click('#result-copy-btn');
		if (await page.isVisible('#deck-alpha-send-btn')) {
			await page.click('#deck-alpha-send-btn');
			const band = await page.waitForSelector('#deck-alpha-send-note .dads-band', { timeout: 60000 }).catch(() => null);
			ok(!!band, tag + ' 結果の画面から Deck に登録できる');
		} else ok(false, tag + ' Deck に登録のボタンが無い');
		// 因子スコア計算機用のコピー（UmaExam だけ）
		if (tool === 'exam') {
			await page.evaluate(() => setScoreMode(true)); await page.waitForTimeout(300); // ボタンは拡張モードを付けている間だけ出る
			const sb = await page.isVisible('#score-copy-btn');
			ok(sb, tag + ' 因子スコア計算機用のコピーのボタンが出る');
			if (sb) { await page.click('#score-copy-btn'); await page.waitForTimeout(800); ok(/因子スコア計算機の(P9|V9)に貼り付けて/.test(await page.textContent('body')), tag + ' 貼るコピーの知らせが出る'); await shot(page, tag + '-score'); }
		}
		await page.goto('about:blank');

		// Deck: コードと画像で取り込む・オススメサポ・2組を探す・親Bのおすすめ・本育成設計・データ出力
		const deck = await ctx.newPage();
		await deck.goto(NEW + 'deck-alpha.html'); await deck.waitForFunction(() => window.UmaDeckShare && window.__deckAlphaUI && window.__deckAlphaUI.state.doc); await deck.waitForTimeout(600); await dismiss(deck);
		const openAdd = async () => { await deck.goto(NEW + 'deck-alpha.html'); await deck.waitForFunction(() => window.UmaDeckShare && window.__deckAlphaUI && window.__deckAlphaUI.state.doc); await deck.waitForTimeout(600); await dismiss(deck); if (await deck.isHidden('#shareAddBtn')) await deck.click('[data-tab="parent"]'); await deck.locator('#shareAddBtn').scrollIntoViewIfNeeded(); await deck.click('#shareAddBtn'); };
		const before = await deckCount(deck);
		await openAdd(); await deck.setInputFiles('#shareFile', saved); await deck.waitForSelector('#sheetIn [data-put]', { timeout: 90000 }).catch(async (e) => { throw new Error('画像から開けない: ' + (await deck.textContent('#shareErr').catch(() => '小窓なし')) + ' ' + e.message.split('\n')[0]); }); await deck.click('#sheetIn [data-put]');
		await deck.waitForFunction(() => /追加しました|この親は登録済みです/.test(document.body.textContent), null, { timeout: 20000 });
		ok(await deckCount(deck) >= before, tag + ' 保存した画像から取り込める', [before, await deckCount(deck)]);
		await openAdd(); await deck.fill('#shareCode', code); await deck.click('#sheetIn [data-open-code]'); await deck.waitForSelector('#sheetIn [data-put]', { timeout: 20000 });
		ok(true, tag + ' 8文字のコードで開ける'); await closeSheets(deck);
		await openAdd(); await deck.setInputFiles('#shareFile', savedQr); await deck.waitForSelector('#sheetIn [data-put]', { timeout: 90000 }); ok((await deck.textContent('#sheetTitle')).includes(code), tag + ' QRコード入りの画像から取り込める'); await closeSheets(deck);
		await deck.goto(read); await deck.waitForFunction((c) => (document.querySelector('#sheetTitle') || {}).textContent?.includes(c), code, { timeout: 30000 });
		ok(/deck-alpha(\.html)?$/.test(new URL(deck.url()).pathname) && !new URL(deck.url()).search && !new URL(deck.url()).hash, tag + ' QRコードの住所を開くと Deck でそのコードの中身が出る', new URL(deck.url()).pathname); await dismiss(deck); await closeSheets(deck);
		// 消す
		await openAdd(); await deck.click('#sheetIn [data-remove="' + code + '"]'); await deck.waitForTimeout(9500);
		await openAdd(); await deck.fill('#shareCode', code); await deck.click('#sheetIn [data-open-code]');
		await deck.waitForFunction(() => document.querySelector('#shareErr') && document.querySelector('#shareErr').textContent, null, { timeout: 10000 });
		ok((await deck.textContent('#shareErr')) === 'このコードは開けません。', tag + ' 消したコードは開けない'); await closeSheets(deck);

		await deck.waitForLoadState('networkidle'); await deck.evaluate(async () => { await window.DeckAlpha.store.replaceAll(window.DeckAlpha.emptyDoc()); }); await deck.reload(); await deck.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc); await deck.evaluate(() => window.__deckAlpha.switchMode('star')); await deck.waitForSelector('#stage .empty .share-add-empty', { timeout: 20000 }); await dismiss(deck);
		await deck.waitForLoadState('networkidle'); await deck.click('#stage .empty .share-add-empty'); ok((await deck.textContent('#sheetTitle')) === '親を追加', tag + ' 親が0人の画面の「親を追加」で小窓が開く'); await closeSheets(deck);
		await deck.waitForLoadState('networkidle'); await seedDeck(deck, 12); await deck.reload(); await deck.waitForFunction(() => window.__deckAlphaUI && window.__deckAlphaUI.state.doc && window.__deckAlphaUI.state.doc.parents.length === 12); await deck.waitForTimeout(800);
		await deck.click('#vc .share-add'); ok((await deck.textContent('#sheetTitle')) === '親を追加', tag + ' 表の角の「＋親」で小窓が開く'); await shot(deck, tag + '-addparent'); await closeSheets(deck);
		await deck.click('#toolBtn');
		ok(await deck.isVisible('#sheetIn a[href="move.html"]') && await deck.isVisible('#sheetIn a[href="data.html"]'), tag + ' Deck のツール切り替えに2つの項目が出る'); await shot(deck, tag + '-deckmenu'); await closeSheets(deck);
		const sheetTitle = () => deck.textContent('#sheetTitle').catch(() => '');
		await deck.evaluate(() => window.__deckAlpha.switchMode('star')); await deck.waitForTimeout(500);
		await deck.click('#recPair'); await deck.waitForTimeout(1500);
		ok(/2組/.test(await sheetTitle()), tag + ' 2組を探すが出る', (await sheetTitle()).slice(0, 60)); await shot(deck, tag + '-pair'); await closeSheets(deck);
		await deck.click('#slotA'); await deck.click('#sheetIn [data-p]'); await deck.waitForTimeout(500);
		await deck.click('#recB'); await deck.waitForTimeout(1500);
		ok(/おすすめ/.test(await sheetTitle()), tag + ' 親Bのおすすめが出る'); await closeSheets(deck);
		// オススメサポは技能試験の表だけ
		await seedDeck(deck, 12, ['exam']); await deck.reload(); await deck.waitForFunction(() => window.__deckAlphaUI && window.__deckAlphaUI.state.doc && window.__deckAlphaUI.state.doc.parents.length === 12); await deck.waitForTimeout(800);
		await deck.click('#setBtn'); await deck.click('#sheetIn [data-mode="exam"]'); await deck.waitForTimeout(800);
		if (await deck.isVisible('#supBtn')) {
			await deck.click('#supBtn'); await deck.click('#sheetIn [data-rec]'); await deck.waitForFunction(() => /オススメサポ/.test((document.querySelector('#sheetTitle') || {}).textContent || '') && !/読み込み中|計算中/.test(document.querySelector('#sheetIn').textContent), null, { timeout: 30000 });
			ok(/1位\s*[1-9]\d*/.test(await deck.textContent('#sheetIn')), tag + ' オススメサポが出る', (await deck.textContent('#sheetIn')).slice(0, 60)); await shot(deck, tag + '-sup'); await closeSheets(deck);
		} else ok(false, tag + ' オススメサポのボタンが出ない');
		if (await deck.isVisible('[data-tab="plan"]')) { await deck.click('[data-tab="plan"]'); await deck.waitForTimeout(500); await deck.click('[data-tab="plan"]'); }
		await deck.locator('#moreBtn:visible, #moreBtnPc:visible').first().click(); await deck.waitForSelector('#exportBtn');
		const [ex] = await Promise.all([deck.waitForEvent('download', { timeout: 20000 }).catch(() => null), deck.click('#exportBtn')]);
		ok(br === 'webkit' || !!ex, tag + ' バックアップを書き出せる');
		await deck.goto('about:blank');

		// 同じ親を入れて、行の並び（T434）とオススメサポ（T430）が公開版と同じか
		const oc3 = await context(browser, form, theme, br, tag + ' same'), res = [];
		for (const base of [NEW, OLD]) {
			const d = await oc3.newPage(), r = {}; await d.goto(base + 'deck-alpha.html'); await d.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc); await d.waitForTimeout(600); await dismiss(d);
			for (const exam of [false, true]) {
				await seedDeck(d, 12, exam ? ['exam'] : []); await d.reload(); await d.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc && window.__deckAlpha.S.doc.parents.length === 12); await d.waitForTimeout(800); await dismiss(d);
				await d.evaluate((m) => window.__deckAlpha.switchMode(m), exam ? 'exam' : 'star'); await d.waitForTimeout(600);
				for (const v of await d.$$eval('#rs option', (o) => o.map((x) => x.value))) {
					await d.evaluate((v) => { const e = document.querySelector('#rs'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, v); await d.waitForTimeout(400);
					r[(exam ? 'exam ' : 'star ') + v] = await d.evaluate(() => [window.__deckAlpha.S.rs, ...window.__deckAlpha.covRows().map((x) => x.id || x.key || x.name || String(x))].join(' ') + '\n' + (() => { const c = document.querySelector('#stage').cloneNode(true); c.querySelectorAll('.share-add').forEach((e) => e.remove()); return c.textContent; })());
				}
			}
			if (await d.isVisible('#supBtn')) {
				await d.click('#supBtn'); await d.click('#sheetIn [data-rec], #sheetIn [data-mk="rec"]'); await d.waitForFunction(() => /オススメサポ/.test((document.querySelector('#sheetTitle') || {}).textContent || '') && !/読み込み中|計算中/.test(document.querySelector('#sheetIn').textContent), null, { timeout: 30000 }); await d.waitForTimeout(1500);
				r.support = await d.textContent('#sheetIn');
			}
			res.push(r); await d.close();
		}
		await oc3.close();
		const diff = Object.keys(res[1]).filter((k) => k !== 'support' && res[0][k] !== res[1][k]); // オススメサポは出し方が違う（T613）
		ok(Object.keys(res[1]).length >= 11 && res[0].support && !diff.length, tag + ' 行の並びが公開版と同じ（オススメサポは開く）', { n: Object.keys(res[1]).length, diff, len: res[1].support && res[1].support.length });

		// 今のサイトの Deck で書き出したバックアップを、新しいサイトで読み込む
		const oc = await context(browser, form, theme, br, tag + ' old');
		const oldDeck = await oc.newPage(); await oldDeck.goto(OLD + 'deck-alpha.html'); await seedDeck(oldDeck, 7); await oldDeck.reload(); await oldDeck.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc && window.__deckAlpha.S.doc.parents.length === 7); await oldDeck.waitForTimeout(500);
		const json = await oldDeck.evaluate(() => JSON.stringify(window.DeckAlpha.buildExport(window.__deckAlpha.S.doc)));
		await oc.close();
		const bak = path.join(SHOTS, tag + '-backup.json'); fs.writeFileSync(bak, json);
		await deck.goto(NEW + 'deck-alpha.html'); await deck.waitForFunction(() => window.__deckAlphaUI && window.__deckAlphaUI.state.doc); await deck.waitForTimeout(600);
		await deck.locator('#moreBtn:visible, #moreBtnPc:visible').first().click(); await deck.waitForSelector('#importBtn');
		await deck.setInputFiles('#importFile', bak); await deck.waitForTimeout(800); await shot(deck, tag + '-import');
		const yes = await deck.$('#sheetIn [data-yes], #sheetIn .btn.pri'); if (yes && await deckCount(deck) !== 7) await yes.click().catch(() => {});
		await deck.waitForTimeout(1500);
		ok(await deckCount(deck) === 7, tag + ' 今のサイトのバックアップが読み込める', await deckCount(deck));
		await deck.goto('about:blank');

		// 引き継ぎ（ファイル）: 新しい側で控えを作り、消してから選ぶ
		const mv = await ctx.newPage(); await mv.goto(NEW + 'move.html'); await mv.waitForSelector('#pick');
		ok(await noSideScroll(mv), tag + ' 引き継ぎの画面は横に動かない'); await shot(mv, tag + '-move');
		const file = path.join(SHOTS, tag + '-move.json');
		fs.writeFileSync(file, await mv.evaluate(async () => { const d = await window.UmaMove.collect(); return JSON.stringify(d); }));
		await mv.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('uma-deck'); q.onsuccess = q.onerror = q.onblocked = () => r(); }); });
		await mv.reload(); await mv.waitForSelector('#pick'); await mv.setInputFiles('#f', file); await mv.waitForSelector('h1:has-text("引き継げました")', { timeout: 20000 }).catch(async (e) => { throw new Error('ファイルの引き継ぎが済まない: ' + (await mv.textContent('body')).replace(/\s+/g, ' ').slice(0, 300) + ' / ' + e.message.slice(0, 80)); });
		ok(/Deck の親\s*7人/.test(await mv.textContent('dl')), tag + ' ファイルで引き継げる', await mv.textContent('dl')); await shot(mv, tag + '-moved');
		if (!REMOTE) {
			// 窓で引き継ぐ（今のサイトに案内のページを置いた場合）。違う住所の間で
			const oc2 = await context(browser, form, theme, br, tag + ' guide');
			const od = await oc2.newPage(); await od.goto(OLD + 'deck-alpha.html'); await seedDeck(od, 9); await od.close();
			const nd = await oc2.newPage(); await nd.goto(NEW + 'move.html'); await nd.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('uma-deck'); q.onsuccess = q.onerror = q.onblocked = () => r(); }); }); await nd.close();
			const g = await oc2.newPage(); await g.goto(OLD_ORIGIN + '/guide/deck-alpha.html'); await g.waitForSelector('#mv'); await shot(g, tag + '-guide');
			const [popup] = await Promise.all([oc2.waitForEvent('page'), g.click('#mv')]);
			await popup.waitForSelector('h1:has-text("引き継げました")', { timeout: 30000 });
			ok(/9人/.test(await popup.textContent('dl')), tag + ' 前のサイトの窓から引き継げる'); await shot(popup, tag + '-guidedone');
			await popup.close();
			await g.click('#save').catch(() => {}); await g.close(); await oc2.close();
		}
		await mv.goto('about:blank');

		// データの扱い: 記録を止めると送らない
		const dp = await ctx.newPage(); await dp.goto(NEW + 'data.html'); await dp.waitForSelector('#use-on');
		ok(await noSideScroll(dp), tag + ' データの扱いは横に動かない'); await shot(dp, tag + '-data');
		ok(await dp.isChecked('#use-on'), tag + ' 記録は始めはオン');
		await dp.click('#use-on'); await dp.reload(); ok(!(await dp.isChecked('#use-on')), tag + ' 切ると覚える');
		await dp.goto('about:blank');
		const posts = []; const q = await ctx.newPage(); q.on('request', (r) => { if (r.url().endsWith('/api/u')) posts.push(r.url()); });
		await q.goto(NEW + 'special.html'); await q.waitForTimeout(1500); await q.goto('about:blank'); await q.waitForTimeout(500);
		if (REMOTE) { // 置き換えた sendBeacon が呼ばれた回数で見る
			const beacons = async () => { await q.goto(NEW + 'data.html'); return q.evaluate(() => +(localStorage.getItem('uma-test-beacons') || 0)); };
			const n0 = await beacons(); await q.goto(NEW + 'special.html'); await q.waitForTimeout(1500); const n1 = await beacons(); ok(n1 === n0, tag + ' 切ると何も送らない', [n0, n1]);
		} else ok(posts.length === 0, tag + ' 切ると何も送らない', posts.length);
		await q.goto(NEW + 'data.html'); await q.click('#use-on'); ok(await q.isChecked('#use-on'), tag + ' 戻せる'); await q.goto('about:blank');
		await ctx.close();
	} catch (e) { ok(false, tag + ' 途中で止まった ' + String(e.stack).replaceAll(PASS, '***').slice(0, 900)); }
	await browser.close();
}

/* ---------- 3. 集計の画面 ---------- */
{
	const browser = await chromium.launch(), ctx = await context(browser, 'phone', 'light', 'chromium', 'usage'), p = await ctx.newPage();
	await wait(1500); await p.goto(NEW + 'usage');
	const rows = await p.$$eval('table:nth-of-type(2) tr', (t) => t.map((r) => [...r.children].map((c) => c.textContent)));
	const zero = Object.values(NAMES).filter((n) => !rows.some((r) => r[0] === n && +r[1] > 0));
	ok(rows.length === Object.keys(NAMES).length, '集計の画面に全部の名前が並ぶ', rows.length);
	console.log('数えられた名前: ' + rows.filter((r) => +r[1] > 0).map((r) => r[0] + ' ' + r[1]).join('／'));
	console.log('この通しで数えていない名前: ' + zero.join('／'));
	ok(await noSideScroll(p), '集計の画面は横に動かない'); await shot(p, 'usage');
	await browser.close();
}
ok(!bad.filter((x) => !/^404 \/(api\/p\/|favicon)/.test(x)).length, '読めない部品なし', [...new Set(bad)].slice(0, 10));
ok([...hosts].every((h) => h === new URL(NEW).host || h === new URL(OLD).host), 'ほかの場所との通信なし', [...hosts]);
const er = errors.filter((e) => !/401|404|ResizeObserver loop/.test(e)); ok(!er.length, '画面のエラー0', er.slice(0, 8)); fs.writeFileSync(path.join(SHOTS, 'errors.txt'), errors.join('\n').replaceAll(PASS, '***'));
stop();
console.log(`${total - ng}/${total} 合格　画: ${SHOTS}`);
process.exit(ng ? 1 : 0);
