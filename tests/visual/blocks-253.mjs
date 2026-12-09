// T253（2026-12-09）の検査。UmaStar の因子一覧（6人分）の結合画像は、同じ役目の字が1枚の画の中で列によらず同じ大きさ（字の大きさの標準ルール・T252 の答え）。
//  (1) 6人分（見出しの倍率 listHeadK6 のとき）: 見出しのラベル 24px・遺伝子の字 22px が3列とも同じ（列の幅に合わせて縮めない）・3人のスキルのパネルの倍率が同じ
//      （星取表の幅の狭い列でも字を縮めない。収まる幅では遺伝子の字が列の右端を越えない）
//  (2) 星取表の「画像なし」の列の人の名前は、ほかの列の見出しと同じ大きさ（6人分）。6人分でない従来の画は 0.8 倍のまま・3人の倍率も別々のまま（変えない）
// 作り物の人の画（高さの違う3枚）を composeFamilyImage に直接渡して見る。見出しの顔は null（ラベルだけ）。
// 壊して NG になることの確かめ: 環境変数 T253_BREAK（shrink・label・unify・noimg）を付けて回すと、製品をわざと壊した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register253() で呼ばれる（塊の見出しはすべて「T253」で始まる。`npm run test:visual -- --only=T253` で回せる）。
import { reloadReady } from './lib/page-ready.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LABEL_PX = 24;   // 6人分の見出しのラベル（おいもさんの決定。固定値で書く）
const GENE_PX = 22;    // 6人分の遺伝子の字（同上）

// 壊した写し（T253_BREAK）: [ファイル, 直す前, 直した後]
const BREAKS = {
	shrink: ['special.html', 'if (!six) while (fs > fsMin && widthAt(fs) > room) fs--;', 'while (fs > fsMin && widthAt(fs) > room) fs--;'],
	label: ['special.html', 'const size = Math.round(L.headFont * (k > 1 ? 1 : k));', 'const size = Math.round(L.headFont * k);'],
	unify: ['special.html', 'const fit = stitchFitPersons(people, avail, hk > 1);', 'const fit = stitchFitPersons(people, avail, false);'],
	noimg: ['special.html', 'stitchDrawTable(data, mid.rowH, hk > 1 || !!parts.list)', 'stitchDrawTable(data, mid.rowH, false)']
};

// ページの中の道具: 作り物の1枚を組み立てて、字の大きさ・列ごとの値を返す
const TOOLS = String.raw`
window.__t253 = (async function (o) {
	const names = ['スピード','スタミナ','パワー','根性','賢さ','芝','ダート','短距離','マイル','中距離','長距離','逃げ','先行','差し','追込','右回り○','左回り○','直線巧者','コーナー巧者○','末脚'];
	const present = [0, 1, 2].map((k) => o.absent !== k);
	const idxs = [0, 1, 2];
	const people = idxs.map((i, k) => ({ idx: i, label: PERSON_LABELS[i], present: present[k] }));
	const rows = names.map((n, r) => { const vals = people.map((p, k) => p.present ? ((r + k) % 4) : undefined); return { id: r, name: n, kind: null, vals, total: vals.reduce((s, v) => s + (v || 0), 0), unknown: false }; });
	const table = { people, rows, kinds: people.map((p, k) => p.present ? rows.filter((r) => r.vals[k] > 0).length : undefined), totalKinds: rows.filter((r) => r.vals.some((v) => v > 0)).length };
	const canvases = [[o.w[0], o.h[0]], [o.w[1], o.h[1]], [o.w[2], o.h[2]]].map(([w, h], k) => {
		if (!present[k]) return null;
		const c = document.createElement('canvas'); c.width = w; c.height = h;
		const x = c.getContext('2d'); x.fillStyle = '#f3e7d6'; x.fillRect(0, 0, w, h); x.fillStyle = '#6b3b1a'; x.font = '20px sans-serif'; x.fillText('スキル ' + k, 20, 40);
		return c;
	});
	const G3 = [{ name: 'コーナー巧者○の遺伝子', stars: 3 }, { name: 'ダートの遺伝子', stars: 1 }, { name: '追込の遺伝子', stars: null }];
	const px = [];
	const ft = CanvasRenderingContext2D.prototype.fillText;
	CanvasRenderingContext2D.prototype.fillText = function (t) { if (inTable) px.push({ t: String(t), px: Number((this.font.match(/([\d.]+)px/) || [0, 0])[1]) }); return ft.apply(this, arguments); };
	let c, inTable = false;
	const dt = stitchDrawTable;
	stitchDrawTable = function () { inTable = true; try { return dt.apply(this, arguments); } finally { inTable = false; } };
	try {
		c = composeFamilyImage({ idxs, canvases, heads: [null, null, null], table, legend: null, barText: '', top: null, title: true, headK: o.headK, list: !!o.list,
			genes: canvases.map((cv) => (cv ? G3 : null)) });
	} finally { CanvasRenderingContext2D.prototype.fillText = ft; stitchDrawTable = dt; }
	const L = c._layout;
	const labels = people.map((p) => p.label);
	const noImg = px.filter((r) => r.t === labels[o.absent]).map((r) => r.px);
	const othersHead = px.filter((r) => labels.includes(r.t) && r.t !== labels[o.absent]).map((r) => r.px);
	return {
		size: [c.width, c.height], persons: L.persons.map((p) => ({ k: p.k, scale: Math.round(p.scale * 10000) / 10000, w: p.w })),
		label: L.heads.map((h) => h.label && h.label.size), gene: L.heads.map((h) => h.genes && h.genes.font), fits: L.heads.map((h) => h.genes && h.genes.fits),
		room: L.heads.map((h) => h.genes && h.genes.room), geneW: L.heads.map((h) => h.genes && h.genes.w), noImg, othersHead
	};
});
void 0;
`;

export async function register253(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500|ERR_FAILED|net::/.test(m));

	await block('T253(1) UmaStar 因子一覧（6人分）の画: 見出しのラベル・遺伝子の字は3列とも同じ大きさで縮めず、3人のスキルのパネルは同じ倍率', async () => {
		const sp = await openPage(browser, base, 'special.html?factorlist=1', { width: 1280, height: 900 }, EMPTY);
		const page = sp.page;
		page.setDefaultTimeout(120000);
		const br = BREAKS[process.env.T253_BREAK];
		if (br) await page.route((u) => u.pathname.endsWith('/' + br[0]), (route) => {
			const body = read(br[0]);
			if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
			return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: body.replace(br[1], () => br[2]) });
		});
		await reloadReady(page);
		await page.evaluate(TOOLS);
		const run = (o) => page.evaluate((o) => window.__t253(o), o);
		// 高さの違う3人（祖が親より高い。従来の作りでは高い祖だけ小さくなる）・幅は近い。幅 700 前後＝因子一覧の人の画の幅。狭い列は 340〜380（遺伝子の字が収まらない幅。縮めずに 22px のまま）
		const wide = await run({ headK: 2, w: [700, 690, 680], h: [2000, 2600, 3400], absent: -1 });
		const narrow = await run({ headK: 2, w: [380, 360, 340], h: [2000, 2600, 3400], absent: -1 });
		const six2 = await run({ headK: 2, w: [700, 690, 680], h: [2000, 2600, 3400], absent: 2 });
		const six1 = await run({ headK: 2, w: [700, 690, 680], h: [2000, 2600, 3400], absent: 1 });
		const old = await run({ headK: 1, w: [700, 690, 680], h: [2000, 2600, 3400], absent: 2 });
		const oldAll = await run({ headK: 1, w: [1500, 1500, 1500], h: [2000, 2600, 3400], absent: -1 });
		const eq = (a) => a.every((v) => v === a[0]);
		const spread = (a) => Math.max(...a) - Math.min(...a);   // 倍率は列の幅の切り捨てで 0.002 ほどずれる
		for (const [name, r] of [['広い列', wide], ['狭い列', narrow]]) {
			assert(r.label.length === 3 && r.label.every((v) => v === LABEL_PX), `T253(1) ${name} 見出しのラベルは3列とも ${LABEL_PX}px（倍率を掛けない）`, r.label);
			assert(r.gene.length === 3 && r.gene.every((v) => v === GENE_PX), `T253(1) ${name} 遺伝子の字は3列とも ${GENE_PX}px で同じ（列の幅に合わせて縮めない）`, { gene: r.gene, room: r.room, geneW: r.geneW });
			assert(r.persons.length === 3 && spread(r.persons.map((p) => p.scale)) < 0.005, `T253(1) ${name} 3人のスキルのパネルは同じ倍率（字の大きさが列で違わない）`, r.persons);
		}
		assert(wide.fits.every((v) => v === true), 'T253(1) 広い列（人の画の幅 680〜700）では、遺伝子の字が列の右端を越えない', { room: wide.room, w: wide.geneW });
		for (const [name, r] of [['2人目が画像なし', six2], ['1人目の祖が画像なし', six1]]) {
			assert(r.noImg.length >= 1 && r.othersHead.length >= 1 && r.noImg.every((v) => v === r.othersHead[0]) && eq(r.othersHead),
				`T253(2) 星取表の「画像なし」の列の人の名前は、ほかの列の見出しと同じ大きさ（${name}）`, { noImg: r.noImg, others: r.othersHead });
			assert(eq(r.gene.filter((v) => v != null)) && r.gene.filter((v) => v != null).every((v) => v === GENE_PX), `T253(2) ${name}でも、いる列の遺伝子の字は ${GENE_PX}px`, r.gene);
		}
		// 6人分でない従来の画は変えない: 画像なしの名前は 0.8 倍・3人の倍率は別々（親の高さに合わせて祖が小さくなる）・遺伝子は倍率なしの大きさ
		assert(old.noImg.length >= 1 && old.noImg.every((v) => v < old.othersHead[0]), 'T253(2) 6人分でない従来の画は、画像なしの名前を 0.8 倍のまま（変えない）', { noImg: old.noImg, others: old.othersHead });
		assert(spread(oldAll.persons.map((p) => p.scale)) > 0.05, 'T253(1) 6人分でない従来の画は、3人の倍率をそろえない（変えない）', oldAll.persons);
		assert(jsErrors(sp.errors).length === 0, 'T253 想定の外のコンソールのエラーなし', jsErrors(sp.errors).slice(0, 3));
		await sp.ctx.close();
	});
}
