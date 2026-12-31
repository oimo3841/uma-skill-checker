// 新しい画面の「お知らせ」の検査（UmaStar・UmaExam の PC版とスマホ版）。使い方: node tests/pc/run-pc-news.mjs [画像を置くフォルダ]
// 自動で開く・読んだら次から出ない・公開版と同じ既読・更新履歴への行き方。test:visual と同じロックを取る（同時に1本だけ）。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const lock = acquireLock('tests/pc/run-pc-news.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
const shots = process.argv[2] || '';
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer();
const browser = await chromium.launch();
const NOW = new Date('2027-01-05T03:00:00Z');   // お知らせが新しいうちの日

async function open(ctx, file, wait) {
	const page = await ctx.newPage();
	page.errors = [];
	page.on('pageerror', (e) => page.errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
	await page.goto(server.base + '/' + file + '.html', { waitUntil: 'load' });
	if (wait !== false) await page.waitForFunction(() => window.UmaPc && UmaPc.newsShown, null, { timeout: 60000 });
	return page;
}
const seenKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => /-notice$/.test(k)).sort());
const popNow = (page) => page.evaluate(() => {
	const r = UmaPc.shell.root, p = r.querySelector('#pop'), vis = (e) => !!e && e.getClientRects().length > 0;
	if (p.hidden) return null;
	const b = p.getBoundingClientRect();
	return {
		show: p.dataset.show || '', tabs: Array.from(p.querySelectorAll('.notice-tabs button')).map((x) => x.textContent), date: (p.querySelector('.notice-head-date') || {}).textContent,
		text: Array.from(p.querySelectorAll('.announce-sec')).filter(vis).map((x) => x.textContent).join('|'), log: vis(p.querySelector('.ulog-row')),
		count: vis(p.querySelector('.notice-pager')) ? p.querySelector('.notice-pager-count').textContent : '',
		img: Array.from(p.querySelectorAll('.announce-fig img')).filter(vis).length, ok: vis(p.querySelector('.notice-foot .u-btn')),
		inside: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, side: Array.from(p.querySelectorAll('.pc-pop-body')).every((x) => x.scrollWidth <= x.clientWidth)
	};
});
/** 今の画面の小窓に出ている、同じお知らせ（字と日付） */
const oldNow = (page) => page.evaluate(() => {
	const d = document.getElementById('ui-notice'), vis = (e) => e.getClientRects().length > 0;
	return { date: d.querySelector('.notice-head-date').textContent, text: Array.from(d.querySelectorAll('.announce-sec')).filter(vis).map((x) => x.textContent).join('|'), count: d.querySelector('.notice-pager-count').textContent };
});

try {
	for (const file of ['special', 'exam']) {
		const old = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		await old.clock.setFixedTime(NOW);
		const op = await open(old, file, false);
		await op.waitForFunction(() => uiNoticeOpen, null, { timeout: 60000 });
		const want = [await oldNow(op)];
		for (let i = 1; i < 3; i++) { await op.evaluate(() => navUiNotice('older')); want.push(await oldNow(op)); }
		await op.evaluate(() => closeUiNotice());
		const wantKeys = await seenKeys(op), seen = await old.storageState();
		await old.close();

		for (const [form, w, h] of [['pc', 1440, 900], ['sp', 390, 844], ['sp', 844, 390]]) {
			const N = `${file} ${w}×${h}：`;
			const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: shots ? 2 : 1 });
			await ctx.clock.setFixedTime(NOW);
			await ctx.addInitScript(() => { for (const k of ['pc', 'sp']) localStorage.setItem('uma-' + k + ':trial', 'on'); });
			let page = await open(ctx, file);
			const root = page.locator('#' + form + '-root');
			const a = await popNow(page);
			check(!!a && a.show === 'notice' && same(a.tabs, ['更新履歴', 'お知らせ']) && a.img > 0 && a.ok && !a.log, N + '読んでいないお知らせが、画像つきで自動で開く', a);
			check(!!a && same([a.date, a.text, a.count], [want[0].date, want[0].text, want[0].count]), N + '中身・日付・件数が今の画面と同じ', [a, want[0]]);
			check(!!a && a.inside && a.side, N + '画面からはみ出さない', a);
			if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/news-${file}-${w}.png` }); }
			const got = [];
			for (let i = 1; i < want.length; i++) { await root.locator('[data-notice-nav=older]').click(); const x = await popNow(page); got.push([x.date, x.text, x.count]); }
			check(same(got, want.slice(1).map((x) => [x.date, x.text, x.count])), N + '› で古いお知らせへ', got);
			await root.locator('.notice-tabs button', { hasText: '更新履歴' }).click();
			const l = await popNow(page);
			check(l.show === 'log' && l.log && l.text === '' && l.count === '', N + '更新履歴へ移れる', l);
			if (shots) await page.screenshot({ path: `${shots}/log-${file}-${w}.png` });
			await page.keyboard.press('ArrowRight');
			check((await popNow(page)).show === 'notice', N + '← → でタブが替わる');
			check(same(await seenKeys(page), []), N + '閉じるまでは既読を書かない');
			await root.locator('.notice-foot .u-btn').click();
			check((await popNow(page)) === null && same(await seenKeys(page), wantKeys), N + '閉じると、今の画面と同じ既読が付く', [await seenKeys(page), wantKeys]);
			await page.waitForTimeout(300);
			check(await page.evaluate(() => !uiNoticeOpen && document.getElementById('ui-notice').hidden), N + '隠れている今の画面のお知らせも閉じる');

			// メニューから。更新履歴だけ見て閉じても既読にしない
			await page.evaluate((keys) => keys.forEach((k) => localStorage.removeItem(k)), wantKeys);
			if (form === 'pc') await root.locator('[data-pc=news]').click();
			else { if (h > w) await root.locator('[data-sp=menu]').click(); else await page.evaluate(() => UmaPc.shell.openMenu(() => {})); await root.locator('[data-sp=news]').click(); }
			const m = await popNow(page);
			check(m.show === 'log' && m.log, N + 'メニューの「お知らせ」は更新履歴から開く', m);
			await page.keyboard.press('Escape');
			check((await popNow(page)) === null && same(await seenKeys(page), []), N + '更新履歴だけ見て閉じたら、既読にしない');
			await page.close();

			page = await open(ctx, file);
			check(!!(await popNow(page)), N + '読んでいなければ、次に開いたときも出る');
			await page.evaluate(() => UmaPc.shell.closePop());
			await page.close();
			page = await open(ctx, file);
			await page.waitForTimeout(500);
			check((await popNow(page)) === null, N + '読んだら、次からは出ない');
			check(page.errors.length === 0, N + 'エラー0', page.errors);
			await ctx.close();
		}
		// 読んでいる途中で幅や新旧が替わったら、替わった先でも出る（既読にしない）
		{
			const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
			await ctx.clock.setFixedTime(NOW);
			await ctx.addInitScript(() => { for (const k of ['pc', 'sp']) localStorage.setItem('uma-' + k + ':trial', 'on'); });
			const page = await open(ctx, file);
			await page.setViewportSize({ width: 390, height: 844 });
			const again = await page.waitForFunction(() => UmaPc.form() === 'sp' && UmaPc.shell.root && UmaPc.newsShown && UmaPc.shell.root.querySelector('.notice-tabs'), null, { timeout: 30000 }).then(() => true, () => false);
			await page.evaluate(() => UmaPc.choose('old'));
			await page.waitForTimeout(500);
			check(again && await page.evaluate(() => uiNoticeOpen && document.getElementById('ui-notice').getClientRects().length > 0) && same(await seenKeys(page), []), file + '：読んでいる途中で幅や新旧が替わったら、替わった先でも出る', [again, await seenKeys(page)]);
			await ctx.close();
		}
		// 今の画面で読んだものは、新しい画面で出さない
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: seen });
		await ctx.clock.setFixedTime(NOW);
		await ctx.addInitScript(() => { for (const k of ['pc', 'sp']) localStorage.setItem('uma-' + k + ':trial', 'on'); });
		const page = await open(ctx, file);
		await page.waitForTimeout(500);
		check((await popNow(page)) === null, file + '：今の画面で読んだお知らせは、新しい画面で出ない');
		await ctx.close();
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
