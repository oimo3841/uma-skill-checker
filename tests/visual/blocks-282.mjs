// T282（2026-12-23）の検査。公開サイトの入口（index.html）は UmaStar OCR（special.html）へ自動で移すだけのページ。
//  (1) 中身: 行き先は special.html だけ・共有の JS や CSS も外部のファイルも読まない・閉じた画面の部品が無い
//  (2) 移る: 「/」「/index.html」のどちらでも移る・住所に付いた ? と # は渡さない・「戻る」で入口に戻らず、その前のページへ戻る（スマホ幅と PC 幅）
//  (3) JavaScript が動かないときも移る
//  (4) 移れないとき: 「UmaStar OCR を開く」のリンクだけが出る（1秒たつまでは出ない）・横スクロールなし・押すと移る
// special.html の中身は読まない（移った先の住所だけを見る。本物のページは重く、別の塊が見ているため、空のページを返す）。
// run-smoke.mjs の末尾から register282() で呼ばれる（`npm run test:visual -- --only=T282`）。

const WIDTHS = [[390, 844], [1280, 800]];
const PAGE = (title) => ({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><title>${title}</title><p>${title}</p>` });

export async function register282({ block, assert, browser, base, fs, path, REPO_ROOT }) {
	const src = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');

	/** 入口を開くための用意。special.html と、入口の前に見ていたページは空のページで代える */
	const open = async ([width, height], opt = {}) => {
		const ctx = await browser.newContext({ viewport: { width, height }, ...(opt.context || {}) });
		const errors = [], asked = [];
		await ctx.route('**/special.html*', (r) => { asked.push(r.request().url()); return r.fulfill(PAGE('star')); });
		await ctx.route('**/before.html', (r) => r.fulfill(PAGE('before')));
		if (opt.html) await ctx.route((u) => u.pathname === '/' || u.pathname === '/index.html', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: opt.html }));
		const page = await ctx.newPage();
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
		return { ctx, page, errors, asked };
	};

	await block('T282(1) 入口（index.html）の中身: 行き先は special.html だけ・ほかのファイルを読まない・閉じた画面の部品が無い', async () => {
		const live = src.replace(/<!--[\s\S]*?-->/g, '');
		const to = [...live.matchAll(/(?:href="|url=|replace\(')([^"')]+)/g)].map((m) => m[1]);
		assert(to.length === 4 && to.every((u) => u === 'special.html'), 'T282(1) 行き先（canonical・refresh・location.replace・リンク）は4つとも special.html', to);
		assert(!/\bsrc=|rel="stylesheet"|@import|https?:/.test(live), 'T282(1) ほかのファイルを読まない');
		assert(!/<(?:input|textarea|button|table|header|canvas)\b/.test(live) && src.length < 3000, 'T282(1) 閉じた画面の部品が無い', src.length);
	});

	for (const size of WIDTHS) {
		await block('T282(2) ' + size[0] + 'px 入口を開くと UmaStar OCR へ移る（? と # は渡さない）・「戻る」で入口に戻らない', async () => {
			const { ctx, page, errors, asked } = await open(size);
			for (const p of ['/', '/index.html', '/?a=1#b']) {
				await page.goto(base + '/before.html');
				await page.evaluate((u) => { location.href = u; }, p);
				await page.waitForURL('**/special.html*', { timeout: 10000 });
				assert(page.url() === base + '/special.html', 'T282(2) ' + size[0] + 'px「' + p + '」から special.html へ移る', page.url());
				await page.goBack();
				assert(page.url() === base + '/before.html', 'T282(2) ' + size[0] + 'px「' + p + '」から移ったあとの「戻る」は、入口の前のページ', page.url());
			}
			assert(asked.length > 0 && asked.every((u) => u === base + '/special.html') && errors.length === 0, 'T282(2) ' + size[0] + 'px 行き先に ? が付かない・エラー0', { asked, errors });
			await ctx.close();
		});
	}

	await block('T282(3) JavaScript が動かないときも、入口から UmaStar OCR へ移る', async () => {
		const { ctx, page } = await open(WIDTHS[0], { context: { javaScriptEnabled: false } });
		await page.goto(base + '/', { waitUntil: 'commit' });
		await page.waitForURL('**/special.html', { timeout: 10000 });
		assert(page.url() === base + '/special.html', 'T282(3) special.html へ移る', page.url());
		await ctx.close();
	});

	// 移す2つの命令（script と refresh）だけを抜いた写しで、移れないときの画面を見る
	const stuck = src.replace(/<script>[\s\S]*?<\/script>/, '').replace(/<meta http-equiv="refresh"[^>]*>/, '');
	for (const size of WIDTHS) {
		await block('T282(4) ' + size[0] + 'px 移れないときは「UmaStar OCR を開く」のリンクだけが出て、押すと移る', async () => {
			assert(!/location\.replace|http-equiv/.test(stuck), 'T282(4) 移す命令を抜いた写しになっている');
			const { ctx, page, errors } = await open(size, { html: stuck });
			await page.goto(base + '/');
			const read = () => page.evaluate(() => { const a = document.querySelector('a'), r = a.getBoundingClientRect(); return { vis: getComputedStyle(a).visibility, h: r.height, right: r.right, text: document.body.innerText.trim(), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
			// 時計に頼らず、出る前と後を動きの位置で見る
			await page.evaluate(() => { const a = document.getAnimations()[0]; a.pause(); a.currentTime = 900; });
			const early = await read();
			await page.evaluate(() => { document.getAnimations()[0].finish(); });
			const late = await read();
			assert(early.vis === 'hidden', 'T282(4) ' + size[0] + 'px 0.9秒ではまだ出ない（移るまでの間に一瞬見えない）', early);
			assert(late.vis === 'visible' && late.text === 'UmaStar OCR を開く', 'T282(4) ' + size[0] + 'px 出るのは「UmaStar OCR を開く」だけ', late);
			assert(late.h >= 44 && late.right <= late.iw && late.sw <= late.iw, 'T282(4) ' + size[0] + 'px 押せる高さ 44px 以上・横スクロールなし', late);
			await page.click('a');
			await page.waitForURL('**/special.html', { timeout: 10000 });
			assert(page.url() === base + '/special.html' && errors.length === 0, 'T282(4) ' + size[0] + 'px 押すと special.html へ移る・エラー0', { url: page.url(), errors });
			await ctx.close();
		});
	}
}
