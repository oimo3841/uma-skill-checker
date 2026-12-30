// T484 の検査。結合画像の決め直しが、縦のスクロールバーの出る・消えるでくり返されないこと（画像が揺れる不具合）。
// ふだんの検査はスクロールバーを隠して動くので、ここだけ隠さないブラウザを起こす。
// 壊して NG になることの確かめ: 環境変数 T484_BREAK=gutter（バーの場所を先に取るのをやめる）。
// run-smoke.mjs の末尾から register484() で呼ばれる。
const FIT = 'js/stitch-fit.js';
const LINE = "if (sc.style.scrollbarGutter !== 'stable') sc.style.scrollbarGutter = 'stable';";

export async function register484({ block, assert, base, chromium, fs, path, REPO_ROOT }) {
	// 直す前に揺れた高さ（合成の結合画像 1000×1100・幅 1366）
	const CASES = [['exam.html', [820, 824, 828, 832, 836]], ['special.html', [720, 724, 728, 732, 736]]];
	for (const [file, heights] of CASES) {
		await block('T484 ' + file + ': スクロールバーが場所を取る画面で、結合画像の幅が描画ごとに変わらない', async () => {
			const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
			try {
				const ctx = await browser.newContext({ viewport: { width: 1366, height: heights[0] } }), page = await ctx.newPage(), errors = [];
				page.on('pageerror', (e) => errors.push(e.message));
				if (process.env.T484_BREAK === 'gutter') {
					await page.route('**/' + FIT + '*', (route) => {
						const src = fs.readFileSync(path.join(REPO_ROOT, FIT), 'utf8');
						if (!src.includes(LINE)) throw new Error('壊す所が無い');
						return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: src.replace(LINE, '') });
					});
				}
				await page.goto(base + '/' + file);
				await page.waitForFunction(() => !!window.UmaStitchFit);
				await page.waitForTimeout(800);
				const bar = await page.evaluate(() => {
					['ui-notice', 'ui-notice-backdrop'].forEach((i) => { const n = document.getElementById(i); if (n) n.remove(); });
					document.body.style.overflow = '';
					const d = document.createElement('div'); d.style.cssText = 'width:100px;height:50px;overflow:scroll'; document.body.appendChild(d);
					const w = d.offsetWidth - d.clientWidth; d.remove();
					const c = document.createElement('canvas'); c.width = 1000; c.height = 1100; c.getContext('2d').fillRect(0, 0, 10, 10);
					c._personMeta = ['親A', '祖A1', '祖A2'].map((label) => ({ label, sp70Count: 1, greenCount: 1, countMode: 'equivalence' }));
					document.getElementById('stitch-result-wrap').classList.remove('hidden');
					appendStitchResultBlock(document.getElementById('stitch-result-content'), { id: 'set1', label: 'セット1' }, c, {});
					setSectionReady('result', true); setSectionReady('stitch', true); openDrawer('result');
					return w;
				});
				assert(bar > 0, 'T484 ' + file + ': この検査のブラウザはスクロールバーが場所を取る', bar);
				await page.waitForTimeout(500);
				const seen = [];
				for (const height of heights) {
					await page.setViewportSize({ width: 1366, height });
					await page.evaluate(() => window.UmaStitchFit.refresh());
					await page.waitForTimeout(200);
					const widths = await page.evaluate(() => new Promise((res) => {
						const img = document.querySelector('#stitch-result-content img'), a = [];
						const step = () => { a.push(img.getBoundingClientRect().width); if (a.length < 60) requestAnimationFrame(step); else res(a); };
						requestAnimationFrame(step);
					}));
					seen.push([height, Math.min(...widths), Math.max(...widths)]);
				}
				assert(seen.every(([, lo, hi]) => lo > 200 && hi - lo < 0.5), 'T484 ' + file + ': どの高さでも、60回の描画で画像の幅が同じ', seen);
				assert(errors.length === 0, 'T484 ' + file + ': ページのエラー0', errors.slice(0, 3));
			} finally { await browser.close(); }
		});
	}
}
