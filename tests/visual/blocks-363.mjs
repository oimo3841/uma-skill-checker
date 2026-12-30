// T363: 「因子選択」の選択肢が7つある画面・分けて撮った画像からの取り込み・UmaExam の印。作り物の画（blocks-359 の SCENE）で見る。
// run-smoke.mjs の末尾から register363() で呼ばれる（`npm run test:visual -- --only=T363`）。
//  (1) 7列の名前・札の並び・★・横画面の録画・点の間隔が今と違う画面・8つ以上でも止まらない・1列の幅が6列のときと同じ・列の名前のボタンが幅360pxで1段に収まる・外す／戻す
//  (2) 画像: 1つの選択肢を分けて撮った画像が1列になる・選ぶ順を問わない・複数の選択肢を列に分ける・大きさや余白の違う画像・抜けと一番下の知らせ・関係ない画像・足す／外す／クリア／元に戻す
//  (3) UmaExam: 対象スキルの札の〇の上に印・列を外しても同じ札・「結合画像の設定」と同じ設定・対象の選び方を変えると付け替わり、読み直さない・効率は蹄鉄
import { openVideoPage } from './blocks-189.mjs';
import { SCENE } from './blocks-359.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

// 作り物の画面を1枚の画像（File）にする。shots … [[選択肢, 送った量 0〜1, { scale … 拡大, pad … 上下左右に足す余白, wide, dot }]]
const STILLS = String.raw`
window.__still = async (counts, shots) => {
	const out = [];
	for (const [op, at, o] of shots) {
		const q = o || {}, src = __fsel.source(counts, [{ op, from: at, to: at, dur: 1 }], q), a = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
		await src.drawAt(0.5, a.getContext('2d'), a.width, a.height);
		const k = q.scale || 1, m = q.pad || 0, c = Object.assign(document.createElement('canvas'), { width: Math.round(a.width * k) + 2 * m, height: Math.round(a.height * k) + 2 * m }), x = c.getContext('2d');
		x.fillStyle = 'rgb(60,60,60)'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(a, m, m, Math.round(a.width * k), Math.round(a.height * k));
		out.push(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 's' + op + '-' + at + '-' + k + '.png', { type: 'image/png' }));
	}
	return out;
};
window.__other = async () => { const c = Object.assign(document.createElement('canvas'), { width: 720, height: 1000 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 720, 1000); x.fillStyle = 'rgb(218,218,218)'; for (let i = 0; i < 8; i++) x.fillRect(30, 80 + i * 100, 660, 60); return new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'other.png', { type: 'image/png' }); };
window.__add = async (files) => { const toasts = [], orig = window.showToast; window.showToast = function (m) { toasts.push(String(m)); return orig.apply(this, arguments); }; try { const r = await UmaFactorSelectPanel.addImages(files); return { r, toasts, warn: Array.from(document.querySelectorAll('#fsel-wrap .sr-warn p'), (p) => p.textContent), err: (document.querySelector('#fsel-wrap .fs-error') || {}).textContent || '' }; } finally { window.showToast = orig; } };
`;

export async function register363(env) {
	const { block, assert, base } = env;
	const open = async (file) => { const sp = await openVideoPage(env, base, file, 'on'); sp.page.setDefaultTimeout(30000); await sp.page.addScriptTag({ content: SCENE + STILLS }); return sp; };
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

	await block('T363(2) 因子選択の画像: 1つの選択肢を分けて撮った画像が1列・選ぶ順を問わない・複数の選択肢・大きさの違う画像・抜けの知らせ・足す／外す／クリア／元に戻す', async () => {
		const sp = await open('special'), page = sp.page, C = [14, 10, 24, 12, 16, 7];
		await page.setViewportSize({ width: 390, height: 844 });
		await openTab(page);
		const add = (shots, other) => page.evaluate(async ([c, q, o]) => { const f = await __still(c, q); if (o) f.splice(1, 0, await __other()); return __add(f); }, [C, shots, other]);
		const state = () => page.evaluate(() => { const p = UmaFactorSelectPanel.peek(); return { labels: (p.options || []).map((o) => o.label), n: (p.options || []).map((o) => [o.cards, o.count]), files: p.files, unused: p.unused, thumbs: document.querySelectorAll('#fsel-wrap .sr-thumb').length, cols: document.querySelectorAll('#fsel-wrap .fs-col').length, guide: !!document.querySelector('#fsel-wrap .shot-guide'), over: document.documentElement.scrollWidth - innerWidth }; });
		// 結合画像の列（options の順）が、選択肢 on の札の並びと同じか
		const ok = async (on) => { await ready(page); const b = await back(page), w = await want(page, C, on); return on.every((op, i) => same(b.cols[i], w[op])) && Object.keys(b.cols).length === on.length; };
		// 1つの選択肢（24枚）を4枚に分けて、ばらばらの順で
		const one = await add([[2, 0.66], [2, 0], [2, 1], [2, 0.33]]), s1 = await state();
		assert(one.r.ok && one.warn.length === 0 && same(s1.labels, ['再獲得因子3']) && same(s1.n, [[24, 24]]) && await ok([2]), 'T363(2) 分けて撮った4枚（順はばらばら）が、抜け・重なりなく1列になる', [one, s1]);
		assert(s1.files === 4 && s1.thumbs === 4 && s1.cols === 0 && !s1.guide && s1.over <= 0, 'T363(2) 小さな画が4枚並び、列が1つのときは列の名前のボタンを出さない', s1);
		// 選択肢を足す。スクロールバーの無い短い列・大きさの違う画像・横画面の画像
		const more = await add([[5, 0], [0, 1, { scale: 1.5, pad: 40 }], [0, 0], [0, 0.5, { wide: true }]]), s2 = await state();
		assert(more.r.ok && more.warn.length === 0 && same(s2.labels, ['再獲得因子5', '再獲得因子3', '元因子']) && s2.files === 8 && s2.cols === 3 && await ok([0, 2, 5]), 'T363(2) 選択肢ごとの列に分かれ、画面と同じ順に並ぶ（大きさの違う画像・横画面の画像が混ざっても）', [more, s2]);
		// 外した列は、画像を足しても外したまま
		await page.click('#fsel-wrap [data-fs-col="1"]'); await ready(page);
		const third = await add([[3, 0], [3, 1]]);
		assert(third.r.ok && await page.evaluate(() => { const p = UmaFactorSelectPanel.peek(); return p.options.map((o) => o.label).join() === '再獲得因子5,再獲得因子3,再獲得因子2,元因子' && p.on.join() === '0,2,3'; }), 'T363(2) 画像を足しても、外した列は外したまま');
		// 画面でない画像だけを足すと、前の画像のまま
		const before = await page.evaluate(() => UmaFactorSelectPanel.peek().png.url), extra = await page.evaluate(async () => __add([await __other()])), s3 = await state();
		assert(extra.r.ok && same(extra.warn, ['11枚目 は「因子選択」の画面と分からなかったため、使っていません。']) && s3.files === 11, 'T363(2) 画面でない画像は、何枚目かを知らせて使わない', [extra, s3, before]);
		// 1枚外す（真ん中の抜け）→ クリア → 元に戻す
		await page.click('#fsel-wrap [data-fs-act="clear"]');
		assert(same(await state().then((q) => [q.labels, q.files, q.thumbs, q.guide]), [[], 0, 0, true]), 'T363(2) クリアすると、はじめの画面に戻る');
		await page.click('#deck-undo-btn');
		await ready(page);
		assert((await state()).files === 11 && (await state()).thumbs === 11, 'T363(2) 「元に戻す」で、選んだ画像も戻る', await state());
		const u1 = await page.evaluate(() => ({ btn: document.getElementById('deck-undo-btn').style.display, warn: document.body.innerText.includes('元に戻せませんでした') }));
		assert(u1.btn === 'none' && !u1.warn, 'T472: クリアを戻したら、失敗の知らせは出ず、記録も残らない', u1);
		await page.click('#fsel-wrap [data-fs-act="clear"]');
		const none = await page.evaluate(async () => __add([await __other()])), s4 = await state();
		assert(!none.r.ok && none.err === '画像の中に「因子選択」の画面が見つかりませんでした。画面の全体が写った画像を選んでください。' && s4.files === 0 && s4.guide, 'T363(2) 画面が1枚も無いときの文', [none, s4]);
		const gap = await add([[2, 0], [2, 0.5], [2, 1]]);
		assert(gap.r.ok && gap.warn.length === 0 && !gap.err, 'T363(2) 次に取り込めたら、前の失敗の文は消える', gap);
		await page.click('#fsel-wrap [data-fs-remove="1"]');
		await page.waitForFunction(() => !UmaFactorSelectPanel.busy() && UmaFactorSelectPanel.peek().files === 2);
		await ready(page);
		const lost = await page.evaluate(() => [...document.querySelectorAll('#fsel-wrap .sr-warn p')].map((p) => p.textContent));
		assert(same(lost, ['再獲得因子3 の因子が抜けているか、ずれているかもしれません。抜けていたら、その所の画像を足してください。']), 'T363(2) 間の画像が無いと、抜けを知らせる', lost);
		await page.click('#fsel-wrap [data-fs-remove="1"]');
		await page.waitForFunction(() => !UmaFactorSelectPanel.busy() && UmaFactorSelectPanel.peek().files === 1);
		await ready(page);
		const top = await page.evaluate(() => [...document.querySelectorAll('#fsel-wrap .sr-warn p')].map((p) => p.textContent)), s5 = await state(), b5 = await back(page), w5 = await want(page, C, [2]);
		assert(same(top, ['再獲得因子3 は一番下まで写っていないようです。画像は写っている所までです。']) && s5.n[0][0] === s5.n[0][1] && s5.n[0][0] >= 6 && s5.n[0][0] < 24 && same(b5.cols[0], w5[2].slice(0, s5.n[0][0])), 'T363(2) 上の1枚だけでも作れて、一番下まで写っていないことを知らせる', [top, s5]);
		await page.click('#fsel-wrap [data-fs-remove="0"]');
		assert((await state()).files === 0 && (await state()).guide, 'T363(2) 最後の1枚を外すと、はじめの画面に戻る');
		assert(jsErrors(sp.errors).length === 0, 'T363(2) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});

	await block('T363(3) UmaExam の因子選択: 対象スキルの札に印・列を外しても同じ札・設定は「結合画像の設定」と共通・対象の選び方を変えると付け替わる・効率は蹄鉄', async () => {
		const sp = await open('exam'), page = sp.page, C = [14, 10, 19, 12, 16, 7];
		await page.setViewportSize({ width: 390, height: 844 });
		// 札の名前: 対象スキル・対象でないスキル（ダートに関わらない固有でない名前）を混ぜる
		await page.evaluate(async (counts) => {
			await loadFactorSelectData();
			const eff = effTargets(effAllSnapshot()).map((t) => t.name), list = buildSkillRegistryRows(false).filter((q) => q.group === 'skill').map((q) => q.name), use = [...new Set(list.concat(eff))].slice(0, 60);
			window.__names = counts.map((c, op) => Array.from({ length: c - 3 }, (_, i) => ((op + i) % 4 === 3 ? '対象でない名前' : use[(op * 11 + i * 5) % use.length])));
			__fsel.fakeRead(window.__names);
		}, C);
		await openTab(page);
		const r = await page.evaluate((c) => __fsel.run(c), C);
		await ready(page);
		assert(r.r.ok && r.warn.length === 0 && same((await back(page)).cols, await want(page, C)), 'T363(3) 列と札の並びは、UmaStar と同じく元の画面と同じ', r);
		assert(await page.evaluate(() => !attrIconsEnabled && !document.querySelector('#fsel-wrap [data-fs-marker]').checked && UmaFactorSelectPanel.peek().last.marks === 0), 'T363(3) 印は、結合画像の設定と同じく、はじめは付かない');
		await page.click('#fsel-wrap [data-fs-marker]');
		await page.waitForFunction(() => UmaFactorSelectPanel.peek().names && UmaFactorSelectPanel.peek().last.marks > 0);
		await page.waitForTimeout(400); await ready(page);
		// 札の〇（中心は札の高さの 0.332）の上に、対象の種類どおりの印があるか。印の無い札は〇のまま。札の外（左）は白
		const check = () => page.evaluate(async () => {
			const q = await __fsel.readBack(), run = captureRun(), eff = run.scope === 'efficiency', kinds = {}, bad = [], seen = {}; let on = 0;
			if (eff) effTargets().forEach((t) => { kinds[t.name] = 'eff' + effTierOf(t.milli, run.eff.bounds); });
			else buildSkillRegistryRows(false).forEach((s) => { kinds[s.name] = s.state === 'scopeRemoved' ? 'removed' : stitchMarkKind(s.name, run); });
			const got = UmaFactorSelectPanel.peek().names;
			q.boxes.forEach((b) => {
				const h = b.y1 - b.y0, want = b.i >= 0 ? kinds[__names[b.op][b.i]] || null : null, have = b.i >= 0 ? got[b.op][b.i] : null; let ball = 0, out = 0;
				for (let u = 0.27; u <= 0.39; u += 0.04) for (let v = 0.44; v <= 0.56; v += 0.04) { const c = q.px(b.x0 + h * u, b.y0 + h * v); if (Math.abs(c[0] - 150) + Math.abs(c[1] - 165) + Math.abs(c[2] - 235) < 30) ball++; }
				for (let u = 0.08; u <= 0.2; u += 0.05) { const c = q.px(b.x0 - h * u, b.y0 + h * 0.5); if (Math.min(c[0], c[1], c[2]) < 250) out++; }
				if (want) { on++; seen[want] = (seen[want] || 0) + 1; }
				if (want !== have || (b.i >= 0 && ball !== (want ? 0 : 16)) || out) bad.push([b.op, b.row, b.i >= 0 && __names[b.op][b.i], want, have, ball, out]);
			});
			return { on, seen, bad: bad.slice(0, 6), w: q.w, h: q.h, reads: __reads };
		});
		const m1 = await check();
		assert(m1.on > 20 && m1.bad.length === 0 && m1.reads === 6, 'T363(3) 対象スキルの札だけに、種類どおりの印が付く', m1);
		for (const i of [0, 3]) await page.click(`#fsel-wrap [data-fs-col="${i}"]`);
		await page.waitForTimeout(500); await ready(page);
		const m2 = await check();
		assert(m2.on > 10 && m2.bad.length === 0, 'T363(3) 列を外しても、印は同じ札に付く', m2);
		for (const i of [0, 3]) await page.click(`#fsel-wrap [data-fs-col="${i}"]`);
		// 画面を移るたびに1回ずつ描かせる（同じ処理の中で行って戻ると、見えなくなったことがページに伝わらない。人の操作では起きない）
		const scope = async (mode) => { await page.evaluate((m) => { selectStepTab(1); setTargetScopeMode(m); }, mode); await page.waitForTimeout(200); await page.evaluate(() => selectStepTab(2)); await page.waitForTimeout(900); await ready(page); };
		const label = () => page.evaluate(() => { const e = document.querySelector('#fsel-wrap [data-fs-marker]'); return [e.nextElementSibling.textContent, e.checked, document.querySelector('#fsel-wrap [data-fs-dl]').textContent]; });
		assert(same(await label(), ['印（★●◆◇✕）', true, 'PNGをダウンロード']), 'T363(3) 印のチェックと保存のボタン', await label());
		await scope('curated');
		const m3 = await check();
		assert(m3.seen.removed > 0 && m3.bad.length === 0 && m3.reads === 6, 'T363(3) 「対象を絞る」にすると外した分が ✕ になり、名前は読み直さない', m3);
		await scope('efficiency');
		const m4 = await check(), l4 = await label();
		assert(m4.on > 5 && Object.keys(m4.seen).every((k) => /^eff/.test(k)) && m4.bad.length === 0 && m4.reads === 6 && l4[0] === '蹄鉄（効率の区間）', 'T363(3) 「効率」では、区間の蹄鉄が付く', [m4, l4]);
		await scope('default');
		// 印を消す: 凡例も無くなり、ページの「結合画像の設定」も同じ値になる
		await page.click('#fsel-wrap [data-fs-marker]'); await page.waitForTimeout(500); await ready(page);
		const off = await page.evaluate(() => ({ w: UmaFactorSelectPanel.peek().png.w, h: UmaFactorSelectPanel.peek().png.h, on: attrIconsEnabled, saved: localStorage.getItem(ATTR_ICONS_STORAGE_KEY), marks: UmaFactorSelectPanel.peek().last.marks }));
		assert(off.w === m1.w && off.h < m1.h && off.on === false && off.saved === '0' && off.marks === 0, 'T363(3) 印を外すと、印と見かたが無くなり（列の幅は同じ）、結合画像の設定と同じ値になる', [off, m1.w, m1.h]);
		await page.evaluate(() => { selectPersonSet('0'); setAttrIcons(true); }); await page.waitForTimeout(200); await page.evaluate(() => selectPersonSet('fsel'));
		await page.waitForTimeout(900); await ready(page);
		assert((await label())[1] === true && (await check()).bad.length === 0, 'T363(3) 結合画像の設定で印を入れると、因子選択にも付く');
		assert(await page.evaluate(() => persons.every((q) => q.files.length === 0) && personResults.every((q) => !q)), 'T363(3) 親A・親B の枠と結果には、何も入らない');
		assert(jsErrors(sp.errors).length === 0, 'T363(3) コンソールのエラーは0', jsErrors(sp.errors));
		/* T472: UmaExam の「クリア」→「元に戻す」（ページ側の小さな「元に戻す」） */
		await page.click('#fsel-wrap [data-fs-act="clear"]');
		await page.click('#deck-undo-btn');
		await ready(page);
		const u2 = await page.evaluate(() => ({ btn: document.getElementById('deck-undo-btn').style.display, warn: document.body.innerText.includes('元に戻せませんでした'), options: (UmaFactorSelectPanel.peek().options || []).length }));
		assert(u2.btn === 'none' && !u2.warn && u2.options > 0, 'T472: UmaExam でもクリアを戻せて、失敗の知らせは出ない', u2);
		await sp.ctx.close();
	});
}
