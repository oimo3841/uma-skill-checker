// ほかのツールへ移って戻っても結合画像が残ること（js/nav-keep.js）の検査。使い方: node tests/pc/run-pc-keep.mjs [--shots=出力フォルダ]
//  左の列で戻ると画像が残る／別のツールや Deck で変えた保存データが古いまま残らず、上書きもしない／読み取り・画面の共有の途中は読み直す／
//  履歴に無い・Navigation API が無い・Ctrl を押したときは、ふつうのリンクのまま。
// 画像は作り物（test-images は要らない）。ブラウザがページを残せるように、この検査だけの配り方（no-store を付けない）と起動の指定を使う。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { REPO_ROOT } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { SYNTH85 } from '../visual/blocks-100.mjs';
import { closeNews } from './lib/news.mjs';

const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const lock = acquireLock('tests/pc/run-pc-keep.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 900))); } };

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
	const file = path.join(REPO_ROOT, decodeURIComponent(req.url.split('?')[0]));
	fs.readFile(file, (err, buf) => {
		if (err) { res.writeHead(404); res.end(); return; }
		res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
		res.end(buf);
	});
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch(Object.assign({ ignoreDefaultArgs: ['--disable-back-forward-cache'] }, process.env.UMA_CHROME ? { executablePath: process.env.UMA_CHROME, args: ['--headless=new'] } : { channel: 'chrome' }));

async function open(ui, { file = 'special', noNavApi = false } = {}) {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	await ctx.addInitScript(({ ui, noNavApi }) => {
		if (ui === 'new') { localStorage.setItem('uma-pc:trial', 'on'); if (!localStorage.getItem('uma-tools-ui')) localStorage.setItem('uma-tools-ui', 'new'); }
		if (noNavApi) Object.defineProperty(window, 'navigation', { value: undefined });
		// 作り物の画面の共有
		if (navigator.mediaDevices) navigator.mediaDevices.getDisplayMedia = async () => { const c = document.createElement('canvas'); c.getContext('2d').fillRect(0, 0, 1, 1); return c.captureStream(1); };
	}, { ui, noNavApi });
	const page = await ctx.newPage(), errors = [];
	page.setDefaultTimeout(60000);
	page.on('pageerror', (e) => errors.push(String(e)));
	const x = { ctx, page, errors, ui };
	await page.goto(base + '/' + file + '.html');
	await ready(x);
	return x;
}
const where = (x) => new URL(x.page.url()).pathname.slice(1).replace('.html', '');
async function ready(x) {
	const w = where(x);
	await x.page.waitForFunction((w) => {
		try {
			if (w === 'special') return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden');
			if (w === 'exam') return skillList.length > 0;
			return !!(window.DeckAlpha && window.UmaDeckSend);
		} catch (e) { return false; }
	}, w);
	await x.page.waitForTimeout(1200);
	if (w === 'deck-alpha') return;
	if (x.ui === 'new') await closeNews(x.page).catch(() => {});
	else await x.page.evaluate(() => { if (typeof uiNoticeOpen !== 'undefined' && uiNoticeOpen) closeUiNotice(); });
}
/** 左の列（前の画面では、ツールへのリンク）を押して移る */
async function go(x, to, opt) {
	const file = to + '.html';
	const marked = x.page.evaluate(() => { window.__here = 1; });
	await marked;
	await x.page.evaluate(({ file, opt }) => {
		const root = window.UmaPc && UmaPc.shell && UmaPc.shell.root;
		let a = (root && root.querySelector('nav a[href="' + file + '"]')) || null;
		if (!a) { a = document.createElement('a'); a.href = file; a.textContent = file; document.body.appendChild(a); }
		setTimeout(() => a.dispatchEvent(new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true, composed: true }, opt))), 0);
	}, { file, opt: opt || {} });
	await x.page.waitForURL((u) => u.pathname.endsWith('/' + file), { waitUntil: 'commit' });
	await x.page.waitForTimeout(1500);
	await ready(x);
}
/** 作り物の画像を人 0 に入れて、読み取りと結合をする */
async function read(x, wait = true) {
	await x.page.addScriptTag({ content: SYNTH85 });
	await x.page.evaluate(async () => {
		const m = __synth85.make({}), c = document.createElement('canvas'); c.width = m.W; c.height = m.H;
		const g = c.getContext('2d'), files = [];
		for (const y of [0, 520, 1040]) {
			g.drawImage(m.doc, 0, y, m.W, m.CH, 0, m.HE, m.W, m.CH); g.fillStyle = 'rgb(205,195,185)'; g.fillRect(0, 0, m.W, m.HE); g.fillRect(0, m.FS, m.W, m.H - m.FS);
			files.push(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 's' + y + '.png', { type: 'image/png' }));
		}
		addPersonFiles(0, files);
		processImagesAndStitch();
	});
	if (!wait) return;
	await x.page.waitForTimeout(800);
	await x.page.waitForFunction(() => !busyBtnId && !stitchInProgress && (typeof combinedInProgress === 'undefined' || !combinedInProgress), null, { timeout: 180000, polling: 300 });
	await x.page.waitForTimeout(1000);
}
const state = (x) => x.page.evaluate(() => ({
	kept: !!window.__here, img: document.querySelectorAll('#stitch-result-content img').length,
	files: typeof persons === 'undefined' ? 0 : persons[0].files.length, why: sessionStorage.getItem('uma-keep:reload'),
	dark: document.documentElement.getAttribute('data-theme') === 'dark'
}));
const plan = (x, name, from, n) => x.page.evaluate(({ name, from, n }) => {
	const c = UmaSkillDeckCore;
	if (c.outside.setRace) c.outside.setRace(c.getUpcomingRaces().filter((r) => r.selectable !== false)[0]);
	deckTemplateManager.ops.commitAddPlan(name, { add: c.taggedSkillPool().slice(from, from + n).map((s) => s.id) });
}, { name, from, n });
const userData = (x) => x.page.evaluate(() => localStorage.getItem('umaSkillDeck:userData') || '');
const addParent = (x) => x.page.evaluate(async () => {
	const K = window.DeckAlpha, c = K.D.costumes.filter((v) => v.uniq.length)[0];
	const person = { uma: c.id, green: [c.uniq[0], 2], greenCands: null, blue: ['speed', 3], red: ['turf', 2], skills: { 1: 2 }, genes: {}, sheet: {}, read: null, img: null };
	await window.UmaDeckSend.register({ format: 'uma-deck-send', v: 1, sentAt: new Date().toISOString(), from: 'star', race: null, style: null, owner: 'self', send: ['1'], persons: [person, null, null] });
	return (await K.store.load()).parents.length;
});
const parents = (x) => x.page.evaluate(async () => { await UmaDeckSendUI.load(); return (await DeckAlpha.store.load()).parents.length; });
/** UmaStar の新しい画面の下の段に出ている親の数 */
const board = (x) => x.page.evaluate(() => { const m = /親\s*(\d+)人/.exec((UmaPc.shell.root.textContent || '')); return m ? Number(m[1]) : null; });
const shot = async (x, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await x.page.screenshot({ path: SHOTS + '/keep-' + name + '.png' }); };

try {
	for (const ui of ['new', 'old']) {
		const x = await open(ui), P = (t) => `${ui === 'new' ? '新しい画面' : '前の画面'}：${t}`;
		await plan(x, '検査', 0, 20);
		await read(x);
		let s = await state(x);
		check(s.img === 1 && s.files === 3, P('UmaStar で結合画像ができる'), s);

		await go(x, 'exam');
		await read(x);
		await go(x, 'special'); s = await state(x);
		check(s.kept && s.img === 1 && s.files === 3, P('UmaExam から戻ると、UmaStar の画像がそのまま残る'), s);
		await go(x, 'exam'); s = await state(x);
		// 前の画面は、小窓を開くたびに履歴を1つ足すので、先にある履歴（もう片方のページ）は残らないことがある。新しい画面だけで見る
		if (ui === 'new') check(s.kept && s.img === 1 && s.files === 3, P('もう一度移ると、UmaExam の画像も残っている'), s);
		await go(x, 'special');
		await shot(x, ui + '-back');

		await go(x, 'deck-alpha');
		const n1 = await addParent(x);
		await x.page.evaluate(() => UmaTheme.set('dark'));
		await go(x, 'special'); await x.page.waitForTimeout(800); s = await state(x);
		check(s.kept && s.img === 1 && s.dark && await parents(x) === n1, P('Deck で親を足して明暗を変えて戻ると、画像は残り、明暗と親が新しい'), [s, n1]);
		if (ui === 'new') check(await board(x) === n1, P('下の段の親の数も新しい'), [await board(x), n1]);
		await go(x, 'deck-alpha');
		await x.page.evaluate(async () => { const K = DeckAlpha, doc = K.assemble(await K.store.load()); await K.store.commit({ del: doc.parents.map((p) => p.id) }); });   // 画面の削除と同じで、umaDeck:rev は変わらない
		await go(x, 'special'); await x.page.waitForTimeout(800); s = await state(x);
		check(s.kept && await parents(x) === 0, P('Deck で親を消して戻ると、消えたまま'), s);
		if (ui === 'new') check(await board(x) === 0, P('下の段の親の数も 0'), await board(x));
		await plan(x, '戻ったあと', 30, 3);
		check(await parents(x) === 0, P('戻ったあとに操作しても、消した親は戻らない'));

		/* 別のタブで足したスキルは、戻った UmaStar に取り込まれ、上書きしない */
		await go(x, 'exam');
		const other = await x.ctx.newPage(), y = { page: other, ui };
		await other.goto(base + '/special.html');
		await ready(y);
		await plan(y, '別のタブ', 40, 5);
		await other.waitForTimeout(800);
		await other.close();
		await go(x, 'special'); await x.page.waitForTimeout(800); s = await state(x);
		await plan(x, '戻ったあと2', 50, 3);
		await x.page.waitForTimeout(800);
		const lost = await x.page.evaluate(() => {
			const d = JSON.parse(localStorage.getItem('umaSkillDeck:draftScope:special') || '{}'), have = new Set(d.skillIds || []), pool = UmaSkillDeckCore.taggedSkillPool();
			return [[0, 20], [40, 45], [50, 53]].flatMap(([a, b]) => pool.slice(a, b).map((v) => v.id)).filter((id) => !have.has(id));
		});
		check(s.kept && s.img === 1 && lost.length === 0, P('離れている間に別のタブで足したスキルは、戻って足しても残る'), [s, lost]);

		/* UmaStar で保存データを変えても、UmaExam は読まないので、画像を残す */
		await go(x, 'exam');
		await read(x);
		await go(x, 'special');
		await plan(x, 'examを開いたまま', 60, 2);
		await go(x, 'exam'); s = await state(x);
		if (ui === 'new') check(s.kept && s.img === 1, P('UmaStar で保存データを変えたあとも、UmaExam の画像は残る'), s);

		/* ブラウザの「戻る」でも同じ */
		await read(x);
		await x.page.evaluate(() => { window.__here = 1; localStorage.setItem('uma-exam-count-mode', 'x-test'); });
		await x.page.goto(base + '/deck-alpha.html'); await ready(x);
		await x.page.evaluate(() => localStorage.setItem('uma-exam-count-mode', 'y-test'));
		for (let i = 0; i < 3 && where(x) !== 'exam'; i++) { await x.page.goBack({ waitUntil: 'commit' }); await x.page.waitForTimeout(2000); }
		await ready(x); s = await state(x);
		check(!s.kept && s.why === 'uma-exam-count-mode', P('このページの設定が外で変わっていたら、「戻る」でも読み直す'), s);

		/* 読み取りの途中で移る */
		await go(x, 'special');
		await x.page.evaluate(() => sessionStorage.removeItem('uma-keep:reload'));
		await read(x, false);
		await go(x, 'exam');
		await go(x, 'special'); s = await state(x);
		check(!s.kept && s.why === 'busy' && await x.page.evaluate(() => !busyBtnId && !stitchInProgress), P('読み取りの途中で移ると、戻ったときは読み直す（処理中のまま止まらない）'), s);

		/* 画面の共有の途中で移る */
		await x.page.evaluate(async () => {
			const st = await navigator.mediaDevices.getDisplayMedia(); const t = st.getTracks()[0];
			window.addEventListener('pagehide', () => sessionStorage.setItem('track', t.readyState));
			sessionStorage.removeItem('uma-keep:reload');
		});
		await go(x, 'exam');
		const ended = await x.page.evaluate(() => sessionStorage.getItem('track'));
		await go(x, 'special'); s = await state(x);
		// 戻ると読み直し（ブラウザがページを残さなかったときは、わけの控えは付かない）
		check(ended === 'ended' && !s.kept && (ui !== 'new' || s.why === 'busy'), P('画面の共有は離れるときに止め、戻ったときは読み直す'), [ended, s]);

		if (ui !== 'new') {
			/* 前の画面の、実際の「ツール切り替え」のリンクでも同じ */
			const z = await open(ui);
			await read(z);
			await go(z, 'exam');
			await z.page.evaluate(() => { window.__here = 1; });
			await z.page.evaluate(() => setTimeout(() => document.querySelector('a[href="special.html"]').click(), 0));
			await z.page.waitForURL((v) => v.pathname.endsWith('/special.html'), { waitUntil: 'commit' });
			await z.page.waitForTimeout(1500); await ready(z);
			const q = await state(z);
			check(q.kept && q.img === 1, P('UmaExam のページにある UmaStar へのリンクで戻っても、画像が残る'), q);
			await z.ctx.close();
		}

		/* Ctrl を押したリンクは、そのまま */
		const before = x.page.url();
		const popup = x.ctx.waitForEvent('page', { timeout: 10000 }).catch(() => null);
		if (ui !== 'new') await x.page.evaluate(() => { const a = document.createElement('a'); a.id = 'q-a'; a.href = 'exam.html'; a.textContent = 'exam'; a.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;background:#fff'; document.body.appendChild(a); });
		await x.page.locator(ui === 'new' ? '#pc-root nav a[href="exam.html"]' : '#q-a').click({ modifiers: ['Control'] });
		const p2 = await popup;
		check(!!p2 && x.page.url() === before, P('Ctrl を押したリンクは、新しいタブで開く'), [!!p2, x.page.url()]);
		if (p2) await p2.close();
		check(x.errors.length === 0, P('エラー0'), x.errors.slice(0, 3));
		await x.ctx.close();
	}
	{
		const x = await open('new', { noNavApi: true });
		await read(x);
		await go(x, 'exam'); await go(x, 'special');
		const s = await state(x);
		check(!s.kept && x.errors.length === 0, 'Navigation API の無いブラウザは、今までどおり読み直す', [s, x.errors.slice(0, 2)]);
		await x.ctx.close();
	}
} catch (e) { ng++; console.log('[NG] 途中で止まった … ' + (e.stack || e)); } finally {
	await browser.close();
	server.close();
	lock.release && lock.release();
	console.log(`\nOK ${ok} / NG ${ng}`);
	process.exit(ng ? 1 : 0);
}
