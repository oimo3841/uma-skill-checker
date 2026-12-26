// T342 の検査。更新履歴（js/update-log.js）の画面。
//  (1) UmaStar・UmaExam: メニューの「お知らせ」で「更新履歴」のタブが先に開き、新しい10件ほどが出る。「前の更新を見る」で最後まで足せる
//  (2) タブ（押す・矢印キー）と「くわしく」で、お知らせに移れる
//  (3) 「更新履歴」だけを見て閉じたときは既読にしない。「お知らせ」を見て閉じたら既読にする。自動で開くときは「お知らせ」のタブ
//  (4) お知らせが0件でも、更新履歴は開く
//  (5) Deck: 「ツール切り替え」の「更新履歴」から同じ一覧が開き、「戻る」で戻れる
//  どれも幅360・390・1280で、横にはみ出さず、字が切れない。
// run-smoke.mjs の末尾から register342() で呼ばれる（`npm run test:visual -- --only=T342`）。
// T342_SHOTS=<フォルダ> を付けて回すと、各場面の画像をそのフォルダに残す。
import fs from 'node:fs';
import path from 'node:path';

export async function register342({ block, assert, browser, base, openPage }) {
	const SHOTS = process.env.T342_SHOTS || '';
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const PAGES = [['special.html', 'special'], ['exam.html', 'exam']];
	const SIZES = [[360, 640], [390, 844], [1280, 800]];
	const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
	const theme = (page, t) => page.evaluate((v) => window.UmaTheme.set(v), t);
	const start = async (file, w = 1280, h = 800) => {
		const o = await openPage(browser, base, file, { width: w, height: h });
		await o.page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); });
		return o;
	};
	const fromMenu = async (page) => { await page.click('#tool-dropdown-btn'); await page.click('#announce-menu-btn'); await page.waitForTimeout(150); };
	/** 箱 sel の中の一覧の様子（見えるものだけ） */
	const look = (page, sel) => page.evaluate((s) => {
		const d = document.querySelector(s), body = d.querySelector('.notice-body') || d, vis = (e) => !!e && e.getClientRects().length > 0;
		const all = (q) => [...d.querySelectorAll(q)].filter(vis), r = d.getBoundingClientRect(), log = window.UmaUpdateLog.LOG;
		const rows = all('.ulog-row').map((e) => { const c = e.cloneNode(true); c.querySelectorAll('button').forEach((b) => b.remove()); return c.textContent; });
		return {
			open: vis(d), rows: rows.length, total: log.length, same: rows.every((t, i) => t === log[i].tools + '：' + log[i].text), nextOther: !rows.length || rows.length === log.length || log[rows.length].date !== log[rows.length - 1].date,
			dates: all('.ulog-date').map((e) => e.textContent), more: all('.ulog-more').length, moreText: (d.querySelector('.ulog-more') || {}).textContent, links: all('.ulog-link').length,
			tab: (d.querySelector('.notice-tabs [aria-selected="true"]') || {}).textContent, tabs: all('.notice-tabs [role="tab"]').map((e) => e.textContent), pager: all('.notice-pager').length, head: all('.notice-head').length,
			name: (document.getElementById(d.getAttribute('aria-labelledby')) || {}).textContent, top: body.scrollTop,
			wide: [document.documentElement.scrollWidth - innerWidth, body.scrollWidth - body.clientWidth, all('.ulog-row,.ulog-date,.ulog-more,.drawer-tab').filter((e) => e.scrollWidth > e.clientWidth + 1).length].map((n) => Math.max(0, n)),
			inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 1,
		};
	}, sel);
	const fits = (s) => s.wide.join() === '0,0,0' && s.inside;
	const seenKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => /-notice$/.test(k)).sort().join());

	for (const [file, key] of PAGES) {
		for (const [w, h] of SIZES) await block('T342(1) ' + file + '（' + w + 'px）: メニューの「お知らせ」で更新履歴が先に開き、「前の更新を見る」で最後まで足せる。横にはみ出さない', async () => {
			const { ctx, page, errors } = await start(file, w, h), tag = 'T342(1) ' + file + ' ' + w + 'px ';
			for (const t of ['light', 'dark']) {
				await theme(page, t);
				await fromMenu(page);
				await shot(page, key + '-' + w + '-' + t);
				const a = await look(page, '#ui-notice');
				assert(a.open && a.tab === '更新履歴' && a.tabs.join() === '更新履歴,お知らせ' && a.name === '更新履歴' && !a.pager && !a.head, tag + t + ' 「更新履歴」のタブが先に開く', a);
				assert(a.rows >= 10 && a.rows < a.total && a.same && a.nextOther && a.more === 1 && a.moreText === '前の更新を見る' && a.top === 0, tag + t + ' 新しい10件ほどを、LOG の文のまま、日付の途中で切らずに出す', a);
				assert(fits(a), tag + t + ' 横にはみ出さず、字が切れない', { wide: a.wide, inside: a.inside });
				let n = a.rows, z = a;
				for (let i = 0; i < 12 && z.more; i++) {
					await page.locator('#ui-notice .ulog-more').click();
					z = await look(page, '#ui-notice');
					const f = await page.evaluate((k) => document.activeElement === document.querySelectorAll('#ui-notice .ulog-row')[k], n);
					assert(z.rows > n && z.same && z.nextOther && f, tag + t + ' 押すと続きが足され、足した最初の行へフォーカスが移る（' + n + '→' + z.rows + '件）', z);
					n = z.rows;
				}
				assert(z.rows === z.total && !z.more && new Set(z.dates).size === z.dates.length && fits(z), tag + t + ' 最後まで出るとボタンが消える。同じ日付の見出しは1つ', z);
				await page.evaluate(() => { document.querySelector('#ui-notice .notice-body').scrollTop = 9999; });
				await page.keyboard.press('Escape');
				await fromMenu(page);
				const again = await look(page, '#ui-notice');
				assert(again.rows === a.rows && again.top === 0, tag + t + ' 開き直すと、はじめの件数で一番上から', again);
				await page.keyboard.press('Escape');
			}
			assert(jsErrors(errors).length === 0, tag + 'エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T342(2) ' + file + ': タブ（押す・矢印キー）と「くわしく」で、お知らせに移れる', async () => {
			const { ctx, page, errors } = await start(file, 390, 844), tag = 'T342(2) ' + file + ' ';
			await fromMenu(page);
			await page.click('#ui-notice-tab-notice');
			const b = await look(page, '#ui-notice');
			await shot(page, key + '-390-notice');
			assert(b.tab === 'お知らせ' && b.rows === 0 && b.head === 1 && b.name === 'お知らせ' && fits(b), tag + '「お知らせ」を押すと、今までのお知らせが出る', b);
			const step = async (k) => { await page.keyboard.press(k); return page.evaluate(() => [document.getElementById('ui-notice').dataset.show, document.activeElement.id].join()); };
			assert(await step('ArrowRight') === 'log,ui-notice-tab-log' && await step('ArrowLeft') === 'notice,ui-notice-tab-notice' && await step('Home') === 'log,ui-notice-tab-log' && await step('End') === 'notice,ui-notice-tab-notice', tag + '矢印・Home・End でタブが移る', null);
			await page.click('#ui-notice-tab-log');
			while (await page.locator('#ui-notice .ulog-more').isVisible()) await page.locator('#ui-notice .ulog-more').click();
			const want = await page.evaluate((p) => { const h = UmaAnnounce.history(p).map((x) => x.kind); return UmaUpdateLog.LOG.filter((r) => h.includes(r.notice)).map((r) => r.notice); }, key);
			assert(want.length > 0 && (await look(page, '#ui-notice')).links === want.length, tag + '「くわしく」は、このツールのお知らせがある行にだけ出る', want);
			for (let i = 0; i < want.length; i++) {
				await page.click('#ui-notice-tab-log');
				await page.locator('#ui-notice .ulog-link').nth(i).click();
				const r = await page.evaluate(() => [uiNoticeKind, document.getElementById('ui-notice').dataset.show, document.activeElement.id].join());
				assert(r === want[i] + ',notice,ui-notice-tab-notice', tag + '「くわしく」で、その行のお知らせが開く（' + want[i] + '）', r);
			}
			assert(jsErrors(errors).length === 0, tag + 'エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T342(3) ' + file + ': 更新履歴だけを見て閉じても既読にならない。お知らせを見て閉じると既読になる。自動で開くときは「お知らせ」のタブ', async () => {
			const { ctx, page, errors } = await start(file, 390, 844), tag = 'T342(3) ' + file + ' ';
			const wipe = () => page.evaluate(() => Object.keys(localStorage).filter((k) => /-notice$/.test(k)).forEach((k) => localStorage.removeItem(k)));
			const ways = { ok: () => page.click('#ui-notice-ok'), x: () => page.click('#ui-notice .notice-close'), back: () => page.mouse.click(195, 5), esc: () => page.keyboard.press('Escape') };
			for (const [way, shut] of Object.entries(ways)) {
				await wipe(); await fromMenu(page); await shut();
				assert(await page.isHidden('#ui-notice') && await seenKeys(page) === '', tag + way + ' 更新履歴だけを見て閉じても、既読の印を書かない', await seenKeys(page));
			}
			await fromMenu(page); await page.click('#ui-notice-tab-notice'); await page.click('#ui-notice-tab-log'); await page.keyboard.press('Escape');
			const k = await seenKeys(page);
			assert(k.includes('video-notice') && k.includes('ui-notice'), tag + '「お知らせ」のタブを見てから閉じると、既読になる', k);
			await wipe();
			await page.evaluate((p) => openUiNotice(UmaAnnounce.history(p)[0].kind), key);   // 自動で開くときと同じ呼び方
			const a = await look(page, '#ui-notice');
			assert(a.tab === 'お知らせ' && a.rows === 0, tag + '自動で開いたときは「お知らせ」のタブ', a);
			await page.click('#ui-notice-ok');
			assert((await seenKeys(page)).includes('video-notice'), tag + '自動で開いたお知らせは、閉じると既読になる', null);
			await wipe(); await fromMenu(page); await page.keyboard.press('Escape');
			assert(await seenKeys(page) === '', tag + '前の回に「お知らせ」を見ていても、次の回には持ち越さない', await seenKeys(page));
			await page.goto(new URL(file + '?notice=force', page.url()).href);
			await page.waitForSelector('#ui-notice', { state: 'visible', timeout: 15000 });
			const f = await look(page, '#ui-notice');
			assert(f.open && f.tab === 'お知らせ' && f.rows === 0 && f.tabs.join() === '更新履歴,お知らせ', tag + 'ページを開いたときに自動で出る小窓も、「お知らせ」のタブで開く', f);
			assert(jsErrors(errors).length === 0, tag + 'エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T342(4) ' + file + ': お知らせが0件でも更新履歴は開く（「お知らせ」のタブは出ない）', async () => {
			const { ctx, page, errors } = await start(file, 390, 844), tag = 'T342(4) ' + file + ' ';
			await page.evaluate(() => { UmaAnnounce.NOTICE_LIST.length = 0; });
			await fromMenu(page);
			const a = await look(page, '#ui-notice');
			assert(a.open && a.tab === '更新履歴' && a.tabs.join() === '更新履歴' && a.rows >= 10 && a.links === 0 && fits(a), tag + '更新履歴だけが開く', a);
			await page.focus('#ui-notice-tab-log'); await page.keyboard.press('ArrowRight');
			assert((await look(page, '#ui-notice')).tab === '更新履歴', tag + '矢印キーで、無いタブへ移らない', null);
			await page.keyboard.press('Escape');
			assert(await page.isHidden('#ui-notice') && jsErrors(errors).length === 0, tag + '閉じられる・エラー0', jsErrors(errors));
			await ctx.close();
		});
	}

	for (const [w, h] of SIZES) await block('T342(5) deck-alpha.html（' + w + 'px）: 「ツール切り替え」の「更新履歴」から同じ一覧が開き、「戻る」で戻れる', async () => {
		const { ctx, page, errors } = await openPage(browser, base, 'deck-alpha.html', { width: w, height: h }), tag = 'T342(5) ' + w + 'px ';
		await page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc, null, { timeout: 15000 });
		for (const t of ['light', 'dark']) {
			await theme(page, t);
			await page.click('#toolBtn');
			await shot(page, 'deck-' + w + '-' + t + '-menu');
			const menu = await page.evaluate(() => [...document.querySelectorAll('#sheetIn .list > *')].map((e) => e.textContent).join());
			assert(menu === 'UmaStar OCR,UmaExam,Deck (αテスト)選択中,更新履歴', tag + t + ' 最後の行が「更新履歴」', menu);
			await page.click('#logOpen');
			await shot(page, 'deck-' + w + '-' + t);
			const a = await look(page, '#sheet');
			assert(a.open && a.name === '更新履歴' && a.rows >= 10 && a.same && a.nextOther && a.more === 1 && a.links === 0 && a.top === 0 && fits(a), tag + t + ' 同じ一覧が出る（「くわしく」は出ない・横にはみ出さない）', a);
			// 途中まで送ったとき、下のボタンの帯の下に字がのぞかない
			const gap = await page.evaluate(() => { const s = document.getElementById('sheet'); s.scrollTop = 60; return Math.round(s.getBoundingClientRect().bottom - s.querySelector('.acts').getBoundingClientRect().bottom); });
			assert(gap <= 1, tag + t + ' 下のボタンの帯が、小窓の下の端に付いている', gap);
			while (await page.locator('#sheet .ulog-more').isVisible()) await page.locator('#sheet .ulog-more').click();
			const z = await look(page, '#sheet');
			assert(z.rows === z.total && z.same && fits(z), tag + t + ' 「前の更新を見る」で最後まで出る', z);
			await page.click('#sheetIn [data-back]');
			const back = await page.evaluate(() => [document.getElementById('sheetTitle').textContent, document.getElementById('sheet').className].join());
			assert(back === 'ツール切り替え,sheet', tag + t + ' 「戻る」でツール切り替えに戻る（余白の指定も残らない）', back);
			await page.click('#sheetIn [data-close]');
			assert(await page.isHidden('#sheet'), tag + t + ' 閉じられる', null);
		}
		assert(jsErrors(errors).length === 0, tag + 'エラー0', jsErrors(errors));
		await ctx.close();
	});
}
