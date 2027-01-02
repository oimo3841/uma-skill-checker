// T265（2026-12-17）の検査。因子一覧の結合画像の字の大きさ「1.5版」と、見出しの顔が欠けないこと（C-457）。
//  (1) UmaStar の6人分: 見出しの顔は、元の画の縦横比のまま・画の中に全部入り・ラベル／遺伝子の字／人の画と重ならず、四隅と辺の色が残る
//      （ランクの札と耳が切れたら、上の辺か隅の色が消える）。星取表あり・なし・狭い列（遺伝子を見出しの下へ置く形）
//  (2) 字の大きさ: 見出しのラベルは本文（遺伝子の字）の約 1.6 倍（墨で 1.5 倍）。星取表なしの6人分は幅 1800px。因子画面（inkKind なし）は今までどおり
//  (3) UmaExam の帯: 因子一覧は ink の大きさ、因子画面（ink なし）は今までどおり
// run-smoke.mjs の末尾から register265() で呼ばれる（`npm run test:visual -- --only=T265`）。
import { reloadReady } from './lib/page-ready.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };

const TOOLS = String.raw`
window.__t265 = function (o) {
	const names = ['スピード','スタミナ','パワー','根性','賢さ','芝','ダート','短距離','マイル','中距離','長距離','逃げ','先行','差し','追込','右回り○','左回り○','直線巧者','コーナー巧者○','末脚'];
	const idxs = [0, 1, 2];
	const people = idxs.map((i) => ({ idx: i, label: PERSON_LABELS[i], present: true }));
	const rows = names.map((n, r) => { const vals = idxs.map((k) => (r + k) % 4); return { id: r, name: n, kind: null, vals, total: vals.reduce((s, v) => s + v, 0), unknown: false }; });
	const table = o.table ? { people, rows, kinds: [15, 15, 15], totalKinds: 20 } : null;
	const canvases = idxs.map(() => { const c = document.createElement('canvas'); c.width = o.w; c.height = 2400; const x = c.getContext('2d'); x.fillStyle = '#f3e7d6'; x.fillRect(0, 0, o.w, 2400); return c; });
	// 顔の代わり: 端まで色のある画（上の辺＝青・下の辺＝赤・左右＝緑）。168×177px は実物の顔の箱の大きさ
	const icon = document.createElement('canvas'); icon.width = 168; icon.height = 177; icon._wholeFace = true;
	const g = icon.getContext('2d'); g.fillStyle = '#888888'; g.fillRect(0, 0, 168, 177);
	g.fillStyle = '#00aa00'; g.fillRect(0, 0, 12, 177); g.fillRect(156, 0, 12, 177);
	g.fillStyle = '#0000ff'; g.fillRect(0, 0, 168, 12); g.fillStyle = '#ff0000'; g.fillRect(0, 165, 168, 12);
	const G = [{ name: 'コーナー巧者○の遺伝子', stars: 3 }, { name: 'ダートの遺伝子', stars: 1 }, { name: '追込の遺伝子', stars: null }];
	const c = stitchComposeWithInk(composeFamilyImage, { idxs, canvases, heads: [icon, icon, icon], table, legend: null, barText: '題', top: null, title: true,
		headK: STITCH_LAYOUT.listHeadK6, list: true, inkKind: o.ink, genes: canvases.map(() => G) });
	const L = c._layout, x = c.getContext('2d');
	const at = (px, py) => Array.from(x.getImageData(Math.round(px), Math.round(py), 1, 1).data).slice(0, 3);
	const hit = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
	return {
		size: [c.width, c.height],
		heads: L.heads.map((h, i) => {
			const r = h.icon;
			return { r, aspect: r.w / r.h, inside: r.x >= 0 && r.y >= 0 && r.x + r.w <= c.width && r.y + r.h <= c.height,
				overlap: [hit(r, h.label), hit(r, h.genes), L.persons.some((p) => hit(r, p)), L.table ? hit(r, L.table) : false, hit(h.label, h.genes)],
				top: at(r.x + r.w / 2, r.y + 2), bottom: at(r.x + r.w / 2, r.y + r.h - 3), left: at(r.x + 2, r.y + r.h / 2), right: at(r.x + r.w - 3, r.y + r.h / 2),
				label: h.label.size, gene: h.genes.font, fits: h.genes.fits };
		})
	};
};
void 0;
`;

export async function register265(env) {
	const { block, assert, browser, base, openPage } = env;
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::/.test(m));

	await block('T265(1) UmaStar 因子一覧の画: 見出しの顔が欠けず重ならない・字の大きさは 1.5版', async () => {
		const sp = await openPage(browser, base, 'special.html?factorlist=1', { width: 1280, height: 900 }, EMPTY);
		const page = sp.page;
		page.setDefaultTimeout(120000);
		await reloadReady(page);
		await page.evaluate(TOOLS);
		const run = (o) => page.evaluate((o) => window.__t265(o), o);
		const cases = { 星取表あり: await run({ w: 660, table: true, ink: 'six' }), 星取表なし: await run({ w: 660, table: false, ink: 'six' }),
			狭い列: await run({ w: 480, table: true, ink: 'six' }) };
		const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 40);
		for (const [name, r] of Object.entries(cases)) {
			for (const h of r.heads) {
				assert(h.inside && Math.abs(h.aspect - 168 / 177) < 0.01, `T265(1) ${name} 顔は画の中に全部入り、縦横比が元のまま`, h);
				assert(near(h.top, [0, 0, 255]) && near(h.bottom, [255, 0, 0]) && near(h.left, [0, 170, 0]) && near(h.right, [0, 170, 0]), `T265(1) ${name} 顔の上下左右の端が残っている（何にも覆われない）`, h);
				assert(h.overlap.every((v) => !v), `T265(1) ${name} 顔・ラベル・遺伝子の字・人の画・星取表が重ならない`, h);
				assert(h.label / h.gene > 1.5 && h.label / h.gene < 1.8, `T265(2) ${name} 見出しのラベルは本文の約 1.6 倍（墨で 1.5 倍）`, { label: h.label, gene: h.gene });
				assert(h.fits === true, `T265(2) ${name} 遺伝子の字が列の右端を越えない`, h);
			}
		}
		assert(cases.星取表なし.size[0] === 2400 && cases.星取表あり.size[0] >= 3000, 'T265(2) 星取表を出さない6人分は幅 2400px（出すときは 3000px 以上。1人のスキルを2列で並べる横長）', [cases.星取表なし.size, cases.星取表あり.size]);
		const plain = await run({ w: 660, table: false, ink: null });
		assert(plain.size[0] === 2206 && plain.heads.every((h) => h.label === 24 && h.gene === 22), 'T265(2) 因子画面の画（inkKind なし）は今までの大きさ', plain);
		assert(jsErrors(sp.errors).length === 0, 'T265 想定の外のコンソールのエラーなし（UmaStar）', jsErrors(sp.errors).slice(0, 3));
		await sp.ctx.close();
	});

	await block('T265(3) UmaExam の帯: 因子一覧は 1.5版の大きさ・因子画面は今までどおり', async () => {
		const sp = await openPage(browser, base, 'exam.html', { width: 1280, height: 900 }, EMPTY);
		const page = sp.page;
		await reloadReady(page);
		const r = await page.evaluate(() => {
			const draw = (ink) => {
				const px = {};
				const ft = CanvasRenderingContext2D.prototype.fillText;
				CanvasRenderingContext2D.prototype.fillText = function (t) { px[String(t)] = Number((this.font.match(/([\d.]+)px/) || [0, 0])[1]); return ft.apply(this, arguments); };
				try { const c = stitchDrawPersonBanner(800, '親A', 12, 3, null, null, { ink }); return { h: c.height, px }; } finally { CanvasRenderingContext2D.prototype.fillText = ft; }
			};
			const ink = { head: 1.5 * 0.0326 / 0.875, big: 1.8 * 0.0326 / 0.766, label: 1.15 * 1.3 * 0.0326 / 0.954, body: 0.0326 / 0.955, sub: 0.85 * 0.0326 / 0.94, list: 1.15 * 0.0326 / 0.955 };
			const note = stitchDrawCountNoteBar(880, 880, ink), two = stitchTwoColNoteMetrics(document.createElement('canvas').getContext('2d'), 880, 880, ink);
			return { note: { h: note.height, two: two.fontSize }, six: draw(ink), plain: draw(null), kinds: [stitchListInk([[]], [null]), !!stitchListInk([[1]], [{ list: { type: 'list1' } }])] };
		});
		assert(r.six.px['親A'] === Math.round(800 * 1.5 * 0.0326 / 0.875) && r.six.px['12'] === Math.round(800 * 1.8 * 0.0326 / 0.766), 'T265(3) 因子一覧の帯の見出しと大きな数は 1.5版の大きさ', r.six);
		assert(r.note.two === Math.round(880 * 0.0326 / 0.955) && r.note.h === Math.round(r.note.two * 1.8) * 2, 'T265(3) 注記の字はパネルの名前と同じ大きさ・幅に入らなければ縮めずに折り返す', r.note);
		assert(r.six.px['検出'] === Math.round(800 * 1.15 * 1.3 * 0.0326 / 0.954), 'T265(3) 因子一覧の札の字は約1.3倍', r.six.px);
		assert(r.plain.px['親A'] === 52 && r.plain.px['12'] === 83, 'T265(3) 因子画面の帯は今までの大きさ（見出し 52px・数 83px）', r.plain);
		assert(r.kinds[0] === null && r.kinds[1] === true, 'T265(3) 因子一覧でない画には当てない・1人分の因子一覧には当てる', r.kinds);
		assert(jsErrors(sp.errors).length === 0, 'T265 想定の外のコンソールのエラーなし（UmaExam）', jsErrors(sp.errors).slice(0, 3));
		await sp.ctx.close();
	});
}
