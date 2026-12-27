// T363: 「因子選択」の選択肢が7つある画面（ゲームの更新で最大7つになる）。作り物の画（blocks-359 の SCENE）で見る。
// run-smoke.mjs の末尾から register363() で呼ばれる（`npm run test:visual -- --only=T363`）。
//  (1) 7列の名前・札の並び・★・横画面の録画・点の間隔が今と違う画面・8つ以上でも止まらない・1列の幅が6列のときと同じ・列の名前のボタンが幅360pxで1段に収まる・外す／戻す
import { openVideoPage } from './blocks-189.mjs';
import { SCENE } from './blocks-359.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

export async function register363(env) {
	const { block, assert, base } = env;
	const open = async (file) => { const sp = await openVideoPage(env, base, file, 'on'); sp.page.setDefaultTimeout(30000); await sp.page.addScriptTag({ content: SCENE }); return sp; };
	const openTab = async (page) => { await page.click('#personset-tabs [data-tab-id="fsel"]'); await page.waitForSelector('#fsel-wrap .sr-panel'); };
	const ready = (page) => page.waitForFunction(() => UmaFactorSelectPanel.peek().png && document.querySelector('#fsel-wrap .fs-box img'));
	const back = (page) => page.evaluate(async () => { const r = await __fsel.readBack(); delete r.px; return r; });
	const want = (page, counts, on) => page.evaluate(([c, o]) => __fsel.want(c, o), [counts, on || counts.map((_, i) => i)]);

	await block('T363(1) 因子選択の選択肢が7つ: 列の名前・札の並び・★・1列の幅・幅360pxのボタン・外す／戻す・点の間隔が違う画面・8つ', async () => {
		const sp = await open('special'), page = sp.page, C7 = [14, 10, 19, 12, 34, 16, 7];
		await page.setViewportSize({ width: 360, height: 800 });
		await openTab(page);
		// かなが全角幅の字体（スマホに近い幅）で測る
		await page.addStyleTag({ content: '#fsel-wrap, #fsel-wrap * { font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", sans-serif !important; }' });
		const six = await page.evaluate(async (c) => { await __fsel.run(c); const q = UmaFactorSelectPanel.peek().last; return { w: q.boxes[0].x1 - q.boxes[0].x0, area: q.w * q.h }; }, C7.slice(1));
		const r = await page.evaluate((c) => __fsel.run(c), C7);
		await ready(page);
		const p = await page.evaluate(() => UmaFactorSelectPanel.peek()), b = await back(page), w7 = await want(page, C7);
		assert(r.r.ok && r.warn.length === 0 && same(p.options.map((o) => o.label), ['再獲得因子6', '再獲得因子5', '再獲得因子4', '再獲得因子3', '再獲得因子2', '再獲得因子1', '元因子']), 'T363(1) 7つとも取り込めて、列の名前が付き、注意は出ない', [r, p.options]);
		assert(same(p.options.map((o) => [o.cards, o.count]), C7.map((c) => [c, c])) && same(b.cols, w7) && b.glow < 40, 'T363(1) どの列も、札の並びと★が元の画面と同じ', b.cols);
		const one = p.last.boxes[0].x1 - p.last.boxes[0].x0;
		assert(Math.abs(one - six.w) < six.w * 0.01 && six.area > 11.9e6 && p.last.w * p.last.h < 16.7e6, 'T363(1) 1列の幅は6列のときと同じ（画像の大きさは iPhone の上限の内側）', { one, six, px: p.last.w * p.last.h });
		const ui = await page.evaluate(() => { const bs = [...document.querySelectorAll('#fsel-wrap .fs-col')]; return { n: bs.length, top: new Set(bs.map((x) => Math.round(x.getBoundingClientRect().top))).size, h: Math.min(...bs.map((x) => x.offsetHeight)), cut: bs.filter((x) => x.scrollWidth > x.clientWidth || [...x.children].some((s) => s.getBoundingClientRect().width > x.clientWidth)).length, over: document.documentElement.scrollWidth - innerWidth, w: bs.map((x) => x.clientWidth) }; });
		assert(ui.n === 7 && ui.top === 1 && ui.h >= 44 && ui.cut === 0 && ui.over <= 0, 'T363(1) 360px で、列の名前のボタンが7つ1段に並び、字が切れない', ui);
		// 列のボタンの規則はあとから足されるので、ページの側の形（墨色の塗り・線・角 0）が勝っていること
		const look = await page.evaluate(() => { const c = (q) => getComputedStyle(document.querySelector('#fsel-wrap ' + q)); return [c('.fs-col[aria-pressed="true"]').backgroundColor, c('.fs-cols').borderTopColor, c('.fs-cols').borderTopLeftRadius, c('.sr-show').boxShadow]; });
		assert(same(look, ['rgb(38, 34, 28)', 'rgb(38, 34, 28)', '0px', 'rgb(38, 34, 28) 0px -2px 0px 0px inset']), 'T363(1) 列のボタンは墨色の塗りと線・角 0、設定の下は太い線', look);
		const flip = async (i) => { const old = await page.evaluate(() => document.querySelector('#fsel-wrap [data-fs-dl]').href); await page.click(`#fsel-wrap [data-fs-col="${i}"]`); await page.waitForFunction((o) => { const im = document.querySelector('#fsel-wrap .fs-box img'), a = document.querySelector('#fsel-wrap [data-fs-dl]'); return im && a.href && a.href !== o && im.src === a.href; }, old); };
		await flip(0); await flip(5);
		assert(same((await back(page)).cols, await want(page, C7, [1, 2, 3, 4, 6])), 'T363(1) 列を外すと、残りの列だけが並ぶ');
		await flip(5); await flip(0);
		const again = await back(page);
		assert(again.w === b.w && again.h === b.h && same(again.cols, b.cols), 'T363(1) 戻すと、はじめと同じ画像', [again.w, again.h, b.w, b.h]);
		// 横画面・点の間隔が今と違う画面・8つ（数が想定と違っても、止まらずに画像ができる）
		const C2 = [5, 9, 6, 7, 10, 5, 8];
		for (const [name, c, o] of [['横画面の録画', C2, { wide: true }], ['点の間隔が狭い画面', C2, { dot: 0.8 }], ['点の間隔が広い画面', C2, { dot: 1.3 }], ['選択肢が8つの画面', C2.concat(6), {}]]) {
			const q = await page.evaluate(([c, o]) => __fsel.run(c, o), [c, o]);
			await ready(page);
			const bq = await back(page);
			assert(q.r.ok && q.r.options === c.length && q.warn.length === 0 && same(bq.cols, await want(page, c)), 'T363(1) ' + name + 'でも、全部の列が元の画面と同じ', [q, bq.cols]);
		}
		assert(jsErrors(sp.errors).length === 0, 'T363(1) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});
}
