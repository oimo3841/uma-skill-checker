// T376: 「因子選択」の結合画像の、列の名前の下の数（UmaStar は選んだスキルの数と★合計、UmaExam は検出と sp70緑）。作り物の画（blocks-359 の SCENE）で見る。
// run-smoke.mjs の末尾から register376() で呼ばれる（`npm run test:visual -- --only=T376`）。印の置き場所は blocks-363 の (3)。
// 描いた字は、canvas の fillText を控えて読む（画の画素から数字は読まない）。
import { openVideoPage } from './blocks-189.mjs';
import { SCENE } from './blocks-359.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|読み取れない/.test(m));
const C = [14, 10, 19, 12, 16, 7];

// __drawn() … 最後に組んだ1枚の、数の段の字 [[列1の字…], …]。__read(names, stars) … 名前と★を読んだことにする（stars[op][i]。null は読めなかった）
const SPY = String.raw`
(() => {
	const texts = new WeakMap(), P = CanvasRenderingContext2D.prototype, fill = P.fillText;
	P.fillText = function (s, x, y) { if (!texts.has(this.canvas)) texts.set(this.canvas, []); const w = this.measureText(s).width; texts.get(this.canvas).push({ s: String(s), x: this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x, w, y, px: parseFloat(/([\d.]+)px/.exec(this.font)[1]) }); return fill.apply(this, arguments); };
	const orig = HTMLCanvasElement.prototype.toBlob;
	HTMLCanvasElement.prototype.toBlob = function (cb, type) { if (type === 'image/png' && texts.has(this) && texts.get(this).some((t) => t.s === '元因子' || /^再獲得因子/.test(t.s))) window.__last = texts.get(this).slice(); return orig.apply(this, arguments); };
	const isName = (t) => t.s === '元因子' || /^再獲得因子\d$/.test(t.s);
	window.__drawn = () => { const out = []; (window.__last || []).forEach((t) => { if (isName(t)) out.push([]); else if (out.length && /^(検出|sp70緑|選んだスキル|★合計|–|\d+)$/.test(t.s)) out[out.length - 1].push(t.s); }); return out; };
	window.__read = (names, stars) => {
		__fsel.fakeRead(names);
		const old = window.processPersonImages;
		window.processPersonImages = async (w, files, label) => { if (window.__fail) throw new Error('読み取れない'); if (window.__gate) await window.__gate; const r = await old(w, files, label), op = Number(/factor-select-(\d+)-/.exec(files[0].name)[1]) - 1; r.lines.forEach((l, i) => { l.stars = stars[op][i]; }); return r; };
	};
})();
`;

export async function register376(env) {
	const { block, assert, base } = env;
	const open = async (file) => { const sp = await openVideoPage(env, base, file, 'on'); sp.page.setDefaultTimeout(30000); await sp.page.setViewportSize({ width: 390, height: 844 }); await sp.page.addScriptTag({ content: SCENE + SPY }); return sp; };
	const openTab = async (page) => { await page.click('#personset-tabs [data-tab-id="fsel"]'); await page.waitForSelector('#fsel-wrap .sr-panel'); };
	const ready = async (page) => { await page.waitForTimeout(500); await page.waitForFunction(() => UmaFactorSelectPanel.peek().png && !UmaFactorSelectPanel.peek().reading && document.querySelector('#fsel-wrap .fs-box img')); };
	const drawn = (page) => page.evaluate(() => __drawn());
	const shape = (page) => page.evaluate(() => { const k = UmaFactorSelectPanel.peek(), b = k.last.boxes[0]; return { h: k.last.h, w: k.last.w, top: b.y0 / (b.y1 - b.y0), counts: k.counts, note: document.querySelector('#fsel-wrap [data-fs-note]').textContent, reads: window.__reads }; });

	await block('T376(1) UmaExam の因子選択: 列の名前の下に検出と sp70緑・読み取り中は「–」・印を外しても出る・検出数カードと同じ設定・効率でも同じ数・列を外す', async () => {
		const sp = await open('exam'), page = sp.page;
		const want = await page.evaluate(async (counts) => {
			await loadFactorSelectData();
			const list = scopeBaseNames('default'), sp70 = list.filter((n) => SP70_GREEN_17_IDS.includes(examSkillId(n))), rest = list.filter((n) => !sp70.includes(n));
			// 列ごとに、sp70緑を op 種・ほかの対象を3種・対象でない名前を混ぜる
			const names = counts.map((c, op) => { const own = sp70.slice(op, op * 2 > sp70.length ? undefined : op * 2).concat(rest.slice(op * 9, op * 9 + 3)).slice(0, c - 3); return Array.from({ length: c - 3 }, (_, i) => own[i] || '対象でない名前'); });
			__read(names, names.map((l) => l.map(() => 1)));
			window.__gate = new Promise((res) => { window.__open = res; });
			return names.map((l) => ['検出', String(l.filter((n) => list.includes(n)).length), 'sp70緑', String(l.filter((n) => sp70.includes(n)).length)]);
		}, C);
		await openTab(page);
		await page.evaluate((c) => __fsel.run(c), C);
		await page.waitForFunction(() => UmaFactorSelectPanel.peek().png);
		const early = await drawn(page), e = await shape(page);
		assert(same(early, C.map(() => ['検出', '–', 'sp70緑', '–'])) && e.note === 'スキルの名前を読み取っています…', 'T376(1) 読み取り中は「–」（0 と分ける）', [early, e]);
		await page.evaluate(() => { window.__gate = null; __open(); });
		await page.waitForFunction(() => UmaFactorSelectPanel.peek().counts);
		await ready(page);
		const d1 = await drawn(page), s1 = await shape(page);
		assert(same(d1, want) && new Set(want.map((w) => w[3])).size > 3 && s1.reads === 6, 'T376(1) 数が、読んだ名前の対象スキルと sp70緑の数と同じ（印は付けていない）', [d1, want]);
		assert(s1.h === e.h && Math.abs(s1.top - e.top) < 1e-9, 'T376(1) 読み取りが終わっても、画の大きさと札の位置は動かない', [e, s1]);
		await page.click('#fsel-wrap [data-fs-col="2"]'); await ready(page);
		assert(same(await drawn(page), want.filter((_, i) => i !== 2)), 'T376(1) 列を外すと、残りの列の数だけ', await drawn(page));
		await page.click('#fsel-wrap [data-fs-col="2"]'); await ready(page);
		await page.evaluate(() => setTargetScopeMode('efficiency')); await page.evaluate(() => UmaFactorSelectPanel.sync()); await ready(page);
		assert(same(await drawn(page), want), 'T376(1) 「効率」でも、親・祖の結合画像と同じく既定の対象で数える', await drawn(page));
		await page.evaluate(() => { setTargetScopeMode('default'); setStitchShow('banner', false); }); await ready(page);
		const s2 = await shape(page);
		assert(same(await drawn(page), C.map(() => [])) && s2.top < s1.top - 1.5, 'T376(1) 「検出数カード」を外すと、数の段ごと無くなる（すぐ作り直す）', [await drawn(page), s1, s2]);
		await page.evaluate(() => setStitchShow('banner', true)); await ready(page);
		assert(same(await drawn(page), want) && (await shape(page)).reads === 6, 'T376(1) 戻すと、読み直さずに数が出る');
		await page.evaluate(() => { window.__fail = true; }); await page.evaluate((c) => __fsel.run(c), C); await ready(page);
		const bad = await shape(page);
		assert(same(await drawn(page), early) && bad.note === 'スキルの名前を読み取れなかったため、数は出せていません。', 'T376(1) 読めなかったときは「–」のままで、知らせる', [await drawn(page), bad.note]);
		assert(jsErrors(sp.errors).length === 0, 'T376(1) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});

	await block('T376(2) UmaStar の因子選択: ②でスキルを選ぶと、選んだスキルの数と★合計・選んでいなければ段ごと無し・★を読めなかった列は「–」・3桁でも枠に収まる', async () => {
		const sp = await open('special'), page = sp.page;
		const set = await page.evaluate(async (counts) => {
			await UmaSkillDeckCore.loadSkillPtData(false).catch(() => {});
			const all = allSkillNamesDictionary().list.filter((n) => /^[぀-ヿ一-龯]{3,7}$/.test(n)), use = UmaSkillDeckCore.getMasterSkills().filter((s) => all.includes(s.name)).slice(0, 40);
			// 1列の中で同じ名前が2度出ないように並べる
			const names = counts.map((c, op) => Array.from({ length: c - 3 }, (_, i) => use[(op * 7 + i * 3) % use.length].name)), stars = names.map((l, op) => l.map((_, i) => (op + i) % 3 + 1));
			window.__pick = use.slice(0, 20); const inn = new Set(__pick.map((s) => s.name));
			const at = names[3].findIndex((n) => inn.has(n)); stars[3][at] = null;   // 4列目は、選んだスキルの1つの★が読めない
			const off = names[4].findIndex((n) => !inn.has(n)); stars[4][off] = null;   // 5列目は、選んでいないスキルの★が読めない（合計に関わらない）
			__read(names, stars);
			return { dup: names.some((l) => new Set(l).size !== l.length), want: names.map((l, op) => { const own = l.map((n, i) => [n, stars[op][i]]).filter((q) => inn.has(q[0])); return ['選んだスキル', String(own.length), '★合計', own.some((q) => q[1] === null) ? '–' : String(own.reduce((a, q) => a + q[1], 0))]; }) };
		}, C);
		await openTab(page);
		await page.evaluate((c) => __fsel.run(c), C); await ready(page);
		const s0 = await shape(page);
		assert(same(await drawn(page), C.map(() => [])) && s0.reads === 0, 'T376(2) ②で1つも選んでいなければ、数の段が無く、名前も読まない', [await drawn(page), s0]);
		await page.evaluate(() => { onDeckScopeSelected({ skillIds: __pick.map((s) => s.id), tiers: {} }); selectPersonSet('0'); }); await page.waitForTimeout(100); await openTab(page);
		await page.waitForFunction(() => UmaFactorSelectPanel.peek().counts); await ready(page);
		const d = await drawn(page), s1 = await shape(page);
		// 名前の並びで決め直す行があるので、名前の照合と同じ札を数えていることも見る
		assert(!set.dup && same(d, set.want) && d[3][3] === '–' && d[4][3] !== '–', 'T376(2) 選んだスキルの数と★合計。★を読めなかった選んだスキルがある列だけ「–」', [d, set.want]);
		assert(s1.top > s0.top + 2, 'T376(2) 段のぶん、札が下がる', [s0.top, s1.top]);
		const fit = await page.evaluate(() => {
			const g = { w: 1000, inset: 6, cardH: 88, pill: null }, pic = Object.assign(document.createElement('canvas'), { width: 1000, height: 100 }), out = [];
			const R = { unit: 1100, geometry: g, options: Array.from({ length: 7 }, (_, i) => ({ label: '再獲得因子' + i, pic, cards: [] })) };
			for (const stack of [true, false]) for (const v of ['8', '88', '128', '1288']) {
				const c = { bg: '#fff', border: '#000', lc: '#000', vc: '#000' }, cells = R.options.map(() => [Object.assign({ label: stack ? '選んだスキル' : '検出', value: v }, c), Object.assign({ label: stack ? '★合計' : 'sp70緑', value: v }, c)]);
				const list = [], fill = CanvasRenderingContext2D.prototype.fillText, rect = CanvasRenderingContext2D.prototype.strokeRect, boxes = [];
				CanvasRenderingContext2D.prototype.strokeRect = function (x, y, w, h) { boxes.push([x, y, x + w, y + h]); return rect.apply(this, arguments); };
				CanvasRenderingContext2D.prototype.fillText = function (s, x, y) { const m = this.measureText(s); if (!/^再/.test(s)) list.push([x - m.actualBoundingBoxLeft, y - m.actualBoundingBoxAscent, x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent]); return fill.apply(this, arguments); };
				try { UmaFactorSelect.compose(R, [0, 1, 2, 3, 4, 5, 6], { counts: { stack, cells } }); } finally { CanvasRenderingContext2D.prototype.fillText = fill; CanvasRenderingContext2D.prototype.strokeRect = rect; }
				const over = boxes.filter((b, i) => { const [p, q] = [list[i * 2], list[i * 2 + 1]]; const inB = (t) => t[0] > b[0] && t[1] > b[1] && t[2] < b[2] && t[3] < b[3]; return !inB(p) || !inB(q) || (p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]); }).length;
				out.push([stack, v, boxes.length, over]);
			}
			return out;
		});
		assert(fit.every((q) => q[2] === 14 && q[3] === 0), 'T376(2) 1〜4桁のどれでも、7列で字と数が枠に収まり、重ならない', fit);
		assert(jsErrors(sp.errors).length === 0, 'T376(2) コンソールのエラーは0', jsErrors(sp.errors));
		await sp.ctx.close();
	});
}
