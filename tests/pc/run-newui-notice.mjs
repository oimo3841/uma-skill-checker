// 「PC の新しい画面」のお知らせの検査（UmaStar・UmaExam）。使い方: node tests/pc/run-newui-notice.mjs [--shots=フォルダ]
// 入口の値（uma-pc-ui）を、配るときに opt-in・off に差し替えて見る。test:visual と同じロックを取る（同時に1本だけ）。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const lock = acquireLock('tests/pc/run-newui-notice.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };
const server = await startServer();
const browser = await chromium.launch();
const errors = [];

async function context(mode, w, h, scheme, now = '2027-01-05T12:00:00+09:00', store = {}) {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme || 'light' });
	await ctx.clock.setFixedTime(new Date(now));
	await ctx.route(/\/(special|exam)\.html/, async (route) => {
		const res = await route.fetch();
		await route.fulfill({ response: res, body: (await res.text()).replace(/(name="uma-pc-ui" content=")[^"]*/, '$1' + mode) });
	});
	await ctx.addInitScript((s) => { if (!sessionStorage.getItem('__in')) { sessionStorage.setItem('__in', '1'); for (const k in s) localStorage.setItem(k, s[k]); } }, store);
	return ctx;
}
/** 開いて、自動のお知らせが出るか決まるまで待つ。返り値は、出ている小窓の様子（無ければ null） */
async function open(ctx, file) {
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/' + file + '.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && document.documentElement.getAttribute('data-ui') === 'pc' ? UmaPc.newsShown : typeof uiNoticeOpen !== 'undefined' && !document.documentElement.hasAttribute('data-boot'), null, { timeout: 60000 });
	await page.waitForTimeout(1500);
	return page;
}
const now = (page) => page.evaluate(async () => {
	const pc = document.documentElement.getAttribute('data-ui') === 'pc';
	const d = pc ? UmaPc.shell.root.querySelector('#pop') : document.getElementById('ui-notice');
	if (d.hidden) return null;
	const vis = (e) => !!e && e.getClientRects().length > 0, b = d.getBoundingClientRect(), body = d.querySelector('.notice-body');
	const sec = [...d.querySelectorAll('.announce-sec')].filter(vis)[0];
	const imgs = sec ? [...sec.querySelectorAll('img')] : [];
	await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
	return { pc, pics: imgs.map((i) => [i.getAttribute('src'), i.naturalWidth, i.alt, Math.abs(i.clientWidth / i.clientHeight - i.naturalWidth / i.naturalHeight) < 0.1]), title: sec && sec.querySelector('.announce-h').textContent, text: sec && sec.textContent, count: d.querySelector('.notice-pager-count').textContent, ok: d.querySelector('.notice-foot > button').textContent.trim(),
		scroll: body.scrollHeight - body.clientHeight, wide: body.scrollWidth - body.clientWidth, inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight };
});
const close = (page) => page.evaluate(() => (document.documentElement.getAttribute('data-ui') === 'pc' ? UmaPc.shell.root.querySelector('#pop .notice-foot > button') : document.getElementById('ui-notice-ok')).click());

try {
	for (const file of ['special', 'exam']) {
		for (const [w, h] of [[360, 640], [390, 667], [390, 844], [1440, 900]]) for (const scheme of ['light', 'dark']) for (const ui of w >= 1200 ? ['old', 'new'] : ['old']) {
			const N = `${file} ${w}×${h} ${scheme === 'dark' ? '暗' : '明'} ${ui === 'new' ? '新しい画面' : '今の画面'}：`;
			const ctx = await context('opt-in', w, h, scheme, undefined, { 'uma-tools-ui': ui });
			let page = await open(ctx, file);
			const want = await page.evaluate(() => UmaAnnounce.NEWUI);
			const s = await now(page);
			check(!!s && s.pc === (ui === 'new') && s.title === want.sections[0].heading && s.count === '1 / 3' && s.ok === want.ok, N + '自動で開き、題・ボタンの字が定義どおり', s);
			check(!!s && s.text.includes(want.sections[0].lead) && s.text.includes(want.sections[0].tail), N + '本文と最後の1文が出る');
			check(!!s && s.pics.length === 1 && s.pics[0][0].includes(file === 'special' ? '-star-' : '-exam-') && s.pics[0][1] > 0 && s.pics[0][2] && s.pics[0][3], N + '画はこのツールの1枚で、読み込めて、代わりの文がある', s && s.pics);
			check(!!s && s.scroll <= 0 && s.wide <= 0 && s.inside, N + 'スクロールせずに読める', s);
			if (SHOTS) await page.screenshot({ path: `${SHOTS}/${file}-${w}-${scheme}-${ui}.png` });
			await close(page);
			await page.waitForTimeout(300);
			check(await now(page) === null, N + '閉じられる');
			await page.close();
			page = await open(ctx, file);
			check(await now(page) === null, N + '開き直しても、もう出ない', await now(page));
			await page.close();
			page = await open(ctx, file === 'special' ? 'exam' : 'special');
			const o = await now(page);
			check(!o || o.title !== want.sections[0].heading, N + 'もう片方のツールでも、同じお知らせは繰り返さない', o);
			await ctx.close();
		}
		const off = await context('off', 390, 844);
		const p = await open(off, file), s = await now(p);
		check(!!s && !(await p.evaluate(() => UmaAnnounce.history(PAGE_KEY).some((x) => x.kind === 'newui'))) && !s.text.includes('新しい画面'), file + '：入口を閉じると、このお知らせも出ない（前のお知らせに戻る）', s);
		await close(p);
		check(await p.evaluate(() => { navUiNotice('older'); openAnnounceFromMenu(); return !document.getElementById('ui-notice').textContent.includes('新しい画面（β）のご案内'); }), file + '：入口を閉じると、メニューの「お知らせ」にも無い');
		await off.close();
		const read = await context('opt-in', 1440, 900, 'light', '2027-02-10T12:00:00+09:00');
		check(await now(await open(read, file)) === null, file + '：31日を過ぎたら、自動では出ない');
		await read.close();
	}
	check(errors.length === 0, 'エラー0', [...new Set(errors)].slice(0, 5));
} catch (e) {
	check(false, '最後まで動く', String(e && e.stack || e).slice(0, 600));
}
await browser.close();
await server.close();
lock.release();
console.log('OK ' + ok + ' / NG ' + ng);
console.log(ng ? '=== 総合: NG ===' : '=== 総合: OK ===');
process.exit(ng ? 1 : 0);
