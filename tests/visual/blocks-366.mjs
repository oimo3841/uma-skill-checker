// T366: Tailwind・Lucide・Tesseract.js・日本語の文字データを自分のサイト（third_party/）から読み、ページの守りの設定（CSP）で
// このサイトに置いたプログラム以外を動かさない。
//   (1) special・exam・uma-skill-deck: 開いても外への通信が0・守りの設定に当たるものが0・見た目とアイコンが出来ている。
//       外のプログラム・外への fetch・外の画像は止まる
//   (2) special・exam: 本物の OCR のエンジンが、自分のサイトの部品だけで動く（SIMD あり・なしの本体の両方）。通信は同じ場所の GET だけ
// 検査は外の配布元に触らない（外へ出そうになったら、そこで切って数える）。

export async function register366({ block, assert, browser, base }) {
	const own = new URL(base).host;
	async function open(file) {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		const outside = [], loaded = [], errors = [];
		await ctx.route((u) => /^https?:$/.test(u.protocol) && u.host !== own, (r) => { outside.push(r.request().url()); return r.abort(); });
		ctx.on('request', (r) => { const u = new URL(r.url()); if (u.host === own) loaded.push(r.method() + ' ' + u.pathname); });
		const page = await ctx.newPage();
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
		await page.goto(base + '/' + file, { waitUntil: 'load' });
		await page.waitForFunction(() => document.documentElement.classList.contains('uma-tw-ready') && document.querySelectorAll('svg.lucide').length > 0);
		return { ctx, page, outside, loaded, errors };
	}

	for (const file of ['special.html', 'exam.html', 'uma-skill-deck.html']) {
		await block('T366(1) ' + file + ': 部品を自分のサイトから読み、外のプログラムは動かない', async () => {
			const { ctx, page, outside, loaded, errors } = await open(file);
			const first = await page.evaluate(() => ({ csp: window.__csp.slice(), icons: document.querySelectorAll('i[data-lucide]').length }));
			assert(outside.length === 0, 'T366(1) ' + file + ' 開いたときの外への通信が0', outside);
			assert(first.csp.length === 0 && errors.length === 0, 'T366(1) ' + file + ' 守りの設定に当たるもの・エラーが0', { csp: first.csp, errors });
			assert(first.icons === 0, 'T366(1) ' + file + ' アイコンが全部描かれている', first.icons);
			assert(loaded.includes('GET /third_party/tailwindcss-browser/4.1.11/index.global.js') && loaded.includes('GET /third_party/lucide/1.62.0/lucide.min.js'), 'T366(1) ' + file + ' Tailwind と Lucide を third_party/ から読む');
			const r = await page.evaluate(async () => {
				const out = { fetch: await fetch('https://example.invalid/x').then(() => '通った', (e) => e.name) };
				const s = document.createElement('script'); s.src = 'https://example.invalid/a.js'; document.head.append(s);
				const i = new Image(); i.src = 'https://example.invalid/a.png';
				const t0 = performance.now();
				while (window.__csp.length < 3 && performance.now() - t0 < 5000) await new Promise((res) => setTimeout(res, 50));
				out.stopped = window.__csp.map((v) => v.split(' ')[0]).sort();
				return out;
			});
			assert(r.fetch === 'TypeError' && r.stopped.join(',') === 'connect-src,img-src,script-src-elem', 'T366(1) ' + file + ' 外への fetch・外のプログラム・外の画像が止まる', r);
			assert(outside.length === 0, 'T366(1) ' + file + ' 止めた3つは、通信にもならない', outside);
			await ctx.close();
		});
	}

	for (const file of ['special.html', 'exam.html']) {
		await block('T366(2) ' + file + ': 本物の OCR のエンジンが、自分のサイトの部品だけで動く', async () => {
			for (const simd of [true, false]) {
				const { ctx, page, outside, loaded, errors } = await open(file);
				const r = await page.evaluate(async (useSimd) => {
					if (!useSimd) WebAssembly.validate = () => false;   // SIMD の動かないブラウザのまね
					const o = ocrEngineOptions(), w = await Tesseract.createWorker(o);
					await w.loadLanguage('jpn');
					await w.initialize('jpn');
					await w.setParameters({ tessedit_pageseg_mode: '6' });
					const c = document.createElement('canvas'); c.width = 520; c.height = 120;
					const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 520, 120); g.fillStyle = '#000'; g.font = '56px sans-serif'; g.fillText('123456', 40, 80);
					const text = (await w.recognize(c)).data.text.normalize('NFKC').replace(/\s/g, '');
					await w.terminate();
					return { core: o.corePath.split('/').pop(), text, csp: window.__csp };
				}, simd);
				const tag = 'T366(2) ' + file + (simd ? '（SIMD あり）' : '（SIMD なし）');
				assert(r.core === (simd ? 'tesseract-core-simd.wasm.js' : 'tesseract-core.wasm.js'), tag + ' 本体を見分ける', r.core);
				assert(r.text === '123456', tag + ' 描いた数字を読める', r.text);
				assert(['tesseract.js/4.0.2/worker.min.js', 'tesseract.js-core/4.0.2/' + r.core, 'tessdata/4.0.0/jpn.traineddata.gz'].every((p) => loaded.includes('GET /third_party/' + p)), tag + ' 作業係・本体・文字データを third_party/ から読む', loaded.filter((l) => /third_party/.test(l)));
				assert(outside.length === 0 && loaded.every((l) => l.startsWith('GET ')), tag + ' 通信は同じ場所の GET だけ', outside);
				assert(r.csp.length === 0 && errors.length === 0, tag + ' 守りの設定に当たるもの・エラーが0', { csp: r.csp, errors });
				await ctx.close();
			}
		});
	}
}
