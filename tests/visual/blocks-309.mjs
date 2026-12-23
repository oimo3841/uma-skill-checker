// T309（2026-12-23）の検査。UmaStar OCR の引き出しを閉じたあとの2つの動き（UmaExam OCR は前から同じ動き。変わっていないことも見る）。
//  (1) 結果が無いときの案内の「入力画面に戻る」を押すと、どのタブを開いていても、実行のボタンのあるタブへ移ってボタンが見える
//  (2) 引き出しを閉じると、左右に並ぶ幅でも並ばない幅でも、中の「結合画像の設定」が一緒に閉じ、開き直しても出ていない
// run-smoke.mjs の末尾から register309() で呼ばれる（`npm run test:visual -- --only=T309`）。

export async function register309({ block, assert, browser, base, openPage }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

	const BACK = [
		{ file: 'special.html', tabs: [0, 1, 2], tabKey: 'umaSkillDeck:stepTab', open: { result: 'process-stitch-btn', stitch: 'stitch-btn' } },
		{ file: 'exam.html', tabs: [1, 2], tabKey: 'uma-exam-last-step', open: { result: 'process-btn', stitch: 'process-stitch-btn' } },
	];
	for (const P of BACK) for (const w of [390, 1600]) await block('T309(1) ' + P.file + '（' + w + 'px）: 「入力画面に戻る」で、実行のボタンのあるタブへ移ってボタンが見える', async () => {
		const { ctx, page, errors } = await openPage(browser, base, P.file, { width: w, height: 800 });
		await page.evaluate(() => { if (uiNoticeOpen) closeUiNotice(); });
		for (const tab of P.tabs) for (const [key, btnId] of Object.entries(P.open)) {
			const name = 'T309(1) ' + P.file + ' ' + w + 'px タブ' + tab + '・' + key;
			const before = await page.evaluate(({ tab, key }) => {
				selectStepTab(tab); scrollTo(0, 0);
				if (typeof selectResultTab === 'function') { selectResultTab(key); openDrawer('result'); } else openDrawer(key);
				return document.getElementById('step-panel-' + tab).hidden === false && !!openDrawerKey;
			}, { tab, key });
			assert(before, name + ' 前提: そのタブを開いたまま引き出しが開いている', before);
			await page.waitForTimeout(500);
			await page.locator('.uma-drawer.open button:visible', { hasText: '入力画面に戻る' }).click();
			await page.waitForTimeout(1200);
			const r = await page.evaluate(({ btnId, tabKey }) => {
				const b = document.getElementById(btnId), q = b.getBoundingClientRect();
				const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
				return {
					open: [0, 1, 2].filter((i) => { const p = document.getElementById('step-panel-' + i); return p && !p.hidden; }).join(),
					tab: document.getElementById('step-tab-2').getAttribute('aria-selected'), saved: localStorage.getItem(tabKey),
					seen: q.height > 0 && q.top >= 0 && q.bottom <= innerHeight && !!hit && (hit === b || b.contains(hit)),
					shut: openDrawerKey === null && [...document.querySelectorAll('.uma-drawer')].every((d) => d.hidden) && document.body.style.overflow === '', focus: document.activeElement.id,
				};
			}, { btnId, tabKey: P.tabKey });
			assert(r.open === '2' && r.tab === 'true' && r.saved === '2', name + ' 実行のボタンのあるタブが開く', r);
			assert(r.seen, name + ' ボタンが画面の中に見える', r);
			assert(r.shut && r.focus === 'fab-toggle', name + ' 引き出しは閉じ、フォーカスは右下のボタンへ戻る', r);
		}
		assert(jsErrors(errors).length === 0, 'T309(1) ' + P.file + ' ' + w + 'px エラー0', jsErrors(errors));
		await ctx.close();
	});

	// 並ぶのは幅 1200px 以上（UmaStar の sideOn）
	for (const [w, side] of [[1600, true], [1200, true], [1199, false], [390, false]]) await block('T309(2) special.html（' + w + 'px）: 引き出しを閉じると「結合画像の設定」も閉じ、開き直しても出ていない', async () => {
		const { ctx, page, errors } = await openPage(browser, base, 'special.html', { width: w, height: 900 });
		await page.evaluate(async () => {
			if (uiNoticeOpen) closeUiNotice();
			const c = document.createElement('canvas'); c.width = 40; c.height = 60;
			await stitchPngReady(c);
			const box = document.getElementById('stitch-result-content');
			appendStitchResultBlock(box, PERSON_SETS[0], c);
			if (!box.querySelector('.stitch-set-btn')) box.appendChild(makeStitchSetBtn(PERSON_SETS[0]));
			setSectionReady('result', true); setSectionReady('stitch', true); updateDrawerStitchFab();
		});
		const look = () => page.evaluate(() => {
			const pop = document.getElementById('stitch-drawer-pop');
			return { key: openDrawerKey, side: sideOn, flag: stitchSettingsOpen, pop: pop.getClientRects().length > 0, btn: document.querySelector('.stitch-set-btn').getAttribute('aria-expanded'), focus: document.activeElement.id };
		});
		const stored = () => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
		const checks = () => page.evaluate(() => [...document.querySelectorAll('#stitch-drawer-pop input')].map((i) => i.checked).join());
		// call … 閉じる処理を直に呼ぶ／ほかは利用者の閉じ方（Esc は1回目で小窓、2回目で引き出し）
		const ways = {
			call: () => page.evaluate(() => closeDrawer()),
			button: () => page.locator('.uma-drawer.open button[id$="-drawer-close"]').click(),
			enter: async () => { await page.locator('.uma-drawer.open button[id$="-drawer-close"]').focus(); await page.keyboard.press('Enter'); },
			esc: async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); },
		};
		for (const [way, shut] of Object.entries(ways)) {
			const name = 'T309(2) ' + w + 'px ' + way;
			await page.evaluate(() => openDrawer('stitch'));
			await page.waitForTimeout(500);
			await page.locator('.uma-drawer.open .stitch-set-btn').first().click();
			await page.locator('#stitch-drawer-pop input:visible:enabled').first().click();   // 選択を1つ変えてから閉じる
			const a = await look(), kept = await stored(), picked = await checks();
			assert(a.key === (side ? 'result' : 'stitch') && a.side === side && a.flag && a.pop && a.btn === 'true', name + ' 前提: 引き出しの中で設定が開いている', a);
			await shut();
			await page.waitForTimeout(600);
			const z = await look();
			assert(z.key === null && !z.flag && !z.pop && z.btn === 'false', name + ' 設定も一緒に閉じる', z);
			assert(z.focus === 'fab-toggle', name + ' フォーカスは右下のボタンへ戻る', z);
			await page.evaluate(() => openDrawer('stitch'));
			await page.waitForTimeout(500);
			const again = await look();
			assert(again.key === a.key && !again.flag && !again.pop, name + ' 開き直しても設定は出ていない', again);
			assert(await stored() === kept && await checks() === picked && picked.includes('true'), name + ' 変えた選択と保存は、そのまま残る', picked);
			await page.evaluate(() => closeDrawer());
			await page.waitForTimeout(500);
			await page.evaluate(() => { if (stitchSettingsOpen) closeStitchSettings({ keepFocus: true }); });   // 次の閉じ方へ持ち越さない
		}
		assert(jsErrors(errors).length === 0, 'T309(2) ' + w + 'px エラー0', jsErrors(errors));
		await ctx.close();
	});
}
