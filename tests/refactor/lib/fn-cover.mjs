// 検査を回している間に、special.html・exam.html のどの関数が1回でも動いたかを書き残す（T281）。
//
// 検査のファイルは変えない。Node の --import で先に読ませ、Playwright の chromium.launch を包む。使い方は fn-list.mjs の先頭。
//   書く先: 環境変数 UMA_FN_COVER のフォルダに、プロセスごとに1つの .jsonl
//   1行の形: { run, block, hits: ["special|関数の名前|中身の字数", …] }（block は test:visual の塊の番号。ほかの検査では null）
// Chromium の「関数ごとに、動いたかどうか」だけの記録を使う（行ごとではない。動いた ＝ 結果を確かめた、ではない）。
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.env.UMA_FN_COVER;
if (DIR) {
	const { chromium } = await import('playwright');
	fs.mkdirSync(DIR, { recursive: true });
	const file = path.join(DIR, 'hits-' + process.pid + '-' + Date.now() + '.jsonl');
	const run = path.basename(process.argv[1] || '') + ' ' + process.argv.slice(2).join(' ');
	let hits = new Set();
	const flush = (block) => { if (hits.size) fs.appendFileSync(file, JSON.stringify({ run, block, hits: [...hits] }) + '\n'); hits = new Set(); };
	// test:visual は、塊が終わるたびに「[T] #番号 …」を出す。それを区切りにする
	const log = console.log.bind(console);
	console.log = (...a) => { const m = typeof a[0] === 'string' && /^\[T\] #(\d+) /.exec(a[0]); if (m) flush(Number(m[1])); log(...a); };
	process.on('exit', () => flush(null));

	const watch = async (ctx, page) => {
		if (page.__fnTake) return;
		let cdp = null;
		page.__fnTake = async () => {
			if (!cdp) return;
			const { result } = await cdp.send('Profiler.takePreciseCoverage').catch(() => ({ result: [] }));
			for (const s of result) {
				const m = /\/(special|exam)\.html(?:[?#]|$)/.exec(s.url);
				if (m) for (const f of s.functions) if (f.functionName && f.ranges[0].count > 0) hits.add(m[1] + '|' + f.functionName + '|' + (f.ranges[0].endOffset - f.ranges[0].startOffset));
			}
		};
		try {
			cdp = await ctx.newCDPSession(page);
			await cdp.send('Profiler.enable');
			await cdp.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
		} catch (e) { cdp = null; return; }
		// 開き直す・別のページへ移る・閉じる前に、そこまでの分を取る
		for (const k of ['goto', 'reload', 'close']) { const f = page[k].bind(page); page[k] = async (...a) => { await page.__fnTake(); return f(...a); }; }
	};
	const wrapContext = (ctx) => {
		const newPage = ctx.newPage.bind(ctx), close = ctx.close.bind(ctx);
		ctx.newPage = async (...a) => { const p = await newPage(...a); await watch(ctx, p); return p; };
		ctx.close = async (...a) => { for (const p of ctx.pages()) if (p.__fnTake) await p.__fnTake(); return close(...a); };
		return ctx;
	};
	const launch = chromium.launch.bind(chromium);
	chromium.launch = async (...a) => {
		const browser = await launch(...a);
		const newContext = browser.newContext.bind(browser), close = browser.close.bind(browser);
		browser.newContext = async (...b) => wrapContext(await newContext(...b));
		browser.newPage = async (...b) => { const ctx = await browser.newContext(...b), p = await ctx.newPage(); p.once('close', () => ctx.close().catch(() => {})); return p; };
		browser.close = async (...b) => { for (const c of browser.contexts()) for (const p of c.pages()) if (p.__fnTake) await p.__fnTake(); return close(...b); };
		return browser;
	};
}
