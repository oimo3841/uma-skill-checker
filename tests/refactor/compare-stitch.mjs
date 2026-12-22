// 決まった素材で結合画像を作り、直す前の製品と、直したあとの製品で、PNG がバイトまで同じかを比べる（T281）。
//
//   npm run compare:stitch                       … origin/main と作業ツリー（全部で数分。ブラウザを使うのでロックを取る）
//   npm run compare:stitch -- --base=<commit> --head=<commit>
//   npm run compare:stitch -- --only=作り物      … 名前に当たる場面だけ（カンマ区切り）
//   npm run compare:stitch -- --no-real          … test-images/ の画像を使う場面を外す（OCR をしない）
//   npm run compare:stitch -- --break            … この道具の検査。直したあとの側の色を1だけ変え、全部の場面で「違う」と出れば OK
//
// 基準の値はファイルに持たない。同じ PC・同じブラウザで、その場で両方を作って比べる（字体やブラウザの版で値が変わるため）。
// 素材は2つ:
//   作り物 … 検査の塊（blocks-189）が使う、画面のまねの動画。1人分・6人分の因子一覧と、3人分の因子画面。
//   本物   … test-images/ の直下のケースを名前の順に4つ（親A・祖A1・祖A2・親B）。OCR も本当に行い、分類の印・星取表まで描く。
//            Git に入らない画像なので、無い PC では回らない（回らなかったことを最後に出す）。
// 終わりの値: 0 = 全部同じ、1 = 違うものがある・場面が動かなかった、3 = 同じだが、本物の画像の場面を回していない（--no-real のときを除く）。
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import { acquireOrExit } from '../visual/lib/lock.mjs';
import { openPage } from '../visual/lib/fixtures.mjs';
import { openVideoPage, runImport } from '../visual/blocks-189.mjs';
import { readProducts, REPO } from './lib/source.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const a = args.filter((x) => x.startsWith('--' + n + '=')).pop(); return a ? a.slice(n.length + 3) : d; };
const BREAK = args.includes('--break'), REAL = !args.includes('--no-real');
const only = opt('only', '').split(',').filter(Boolean);
acquireOrExit('npm run compare:stitch ' + args.join(' '));

const OUT = path.join(REPO, 'output', 'scratch', 'compare-stitch');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
/** 読んだ時点の製品の写しを配る（回している間に作業ツリーが変わっても混ざらない） */
function serve(files) {
	return new Promise((resolve) => {
		const server = http.createServer((req, res) => {
			const p = decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html', body = files.get(p);
			res.writeHead(body === undefined ? 404 : 200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
			res.end(body === undefined ? 'not found' : body);
		});
		server.listen(0, '127.0.0.1', () => resolve({ base: 'http://127.0.0.1:' + server.address().port, close: () => server.close() }));
	});
}

// ── 素材 ──
const IMG = /\.(png|jpe?g|webp|bmp)$/i, IMG_DIR = path.join(REPO, 'test-images');
const cases = (fs.existsSync(IMG_DIR) ? fs.readdirSync(IMG_DIR, { withFileTypes: true }) : []).filter((e) => e.isDirectory()).map((e) => e.name).sort()
	.map((n) => ({ name: n, files: fs.readdirSync(path.join(IMG_DIR, n)).filter((f) => IMG.test(f)).sort().map((f) => path.join(IMG_DIR, n, f)) })).filter((c) => c.files.length).slice(0, 4);

const closeNotice = async (page) => { for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click((await page.$('[data-act="notice-ok"]')) ? '[data-act="notice-ok"]' : '#ui-notice-ok').catch(() => {}); };
const jsErrors = (e) => e.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

/** 引き出しに出た結合画像の PNG と、照合結果の表の中身 */
const collect = (page) => page.evaluate(async () => {
	const list = [];
	for (const img of document.querySelectorAll('#stitch-result-content img')) {
		await img.decode().catch(() => {});
		const buf = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
		let s = ''; for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
		list.push({ w: img.naturalWidth, h: img.naturalHeight, b64: btoa(s) });
	}
	const body = document.getElementById('result-tbody');
	return { list, failed: document.querySelectorAll('#stitch-result-content .stitch-err').length, table: body ? body.innerText : '' };
});

async function realScenes(browser, base, file, emit) {
	const ids = JSON.parse(fs.readFileSync(path.join(REPO, 'uma-skill-deck-skills.json'), 'utf8')).skills.map((s) => s.id);
	const special = file === 'special';
	const o = await openPage(browser, base, file + '.html', { width: 1280, height: 900 }, { schemaVersion: 2, records: [], customSkills: [], templates: [{ templateId: 'tpl_t281', name: '結合画像の比べ', skillIds: ids, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }] });
	const page = o.page;
	page.setDefaultTimeout(240000);
	try {
		await closeNotice(page);
		await page.evaluate(() => selectStepTab(2));
		for (let i = 0; i < cases.length; i++) {
			const files = cases[i].files.map((f) => ({ name: path.basename(f), type: TYPES[path.extname(f).toLowerCase()] || 'image/png', b64: fs.readFileSync(f).toString('base64') }));
			await page.evaluate(({ i, files }) => addPersonFiles(i, files.map((f) => new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type, lastModified: 0 }))), { i, files });
		}
		const run = async (label, fn, arg) => { await page.evaluate(fn, arg); emit(label, await collect(page), jsErrors(o.errors)); };
		if (special) {
			const sel = await page.evaluate(() => { deckTemplateManager.openEditor('tpl_t281'); return ((deckTemplateManager && deckTemplateManager.getSelection()) || { skillIds: [] }).skillIds.length; });
			if (!sel) throw new Error('因子セットが選ばれていない');
			await run('本物 UmaStar OCR＋結合・既定', () => processImagesAndStitch());
			await run('本物 UmaStar 全部 ON・3列', () => { ['marker', 'roster', 'factor', 'sp', 'table', 'title'].forEach((k) => setStitchPart(k, true)); return runImageStitching({ keepClosed: true, quiet: true, withMarks: true }).then(() => null); });
			await run('本物 UmaStar 全部 ON・2列', () => { setStitchCols(2); return runImageStitching({ keepClosed: true, quiet: true, withMarks: true }).then(() => null); });
			await run('本物 UmaStar OCRしない結合・親と祖1', () => { setStitchCols(3); setStitchPersons(2); return runImageStitching({ keepClosed: true, quiet: true }).then(() => null); });
		} else {
			await run('本物 UmaExam OCR＋結合・既定', () => processImagesAndStitch());
			await run('本物 UmaExam 2列', () => { setStitchCols(2); return refreshStitchedImages(); });
			await run('本物 UmaExam 親だけ・帯なし', () => { setStitchCols(3); setStitchPersons(1); setStitchShow('banner', false); return refreshStitchedImages(); });
			await run('本物 UmaExam 効率で選ぶ', async () => { setStitchPersons(3); setStitchShow('banner', true); setTargetScopeMode('efficiency'); await ensureEffData(); await processImagesAndStitch(); });
			await run('本物 UmaExam 専用拡張モード', async () => { setTargetScopeMode('default'); setMelopMode(true); await processImagesAndStitch(); });
		}
	} finally { await o.ctx.close(); }
}

/** 1つの側の全部の場面。返り値: Map（場面の名前 → { pngs, table, … }） */
async function runSide(browser, side, files) {
	const srv = await serve(files), out = new Map();
	const env = { browser, openPage, fs, path, REPO_ROOT: REPO };
	const want = (name) => !only.length || only.some((s) => name.includes(s));
	const t0 = Date.now();
	const put = (name, r) => { out.set(name, r); console.log('  [' + side + '] ' + name + ': ' + (r.error ? '動かなかった（' + r.error + '）' : r.pngs.map((p) => p.w + '×' + p.h).join('・')) + '  ' + Math.round((Date.now() - t0) / 1000) + '秒'); };
	try {
		for (const file of ['special', 'exam']) {
			const tool = file === 'special' ? 'UmaStar' : 'UmaExam';
			for (const [kind, label] of [['inherit3', '3人分の因子画面'], ['list1', '1人分の因子一覧'], ['list6', '6人分の因子一覧']]) {
				const name = '作り物 ' + tool + ' ' + label;
				if (!want(name)) continue;
				const sp = await openVideoPage(env, srv.base, file, 'on');
				try {
					const r = await runImport(sp.page, kind);
					// runImport は③・②の中に出た画像のハッシュを返す。引き出しの中の画像があれば、それも比べる
					const c = await collect(sp.page);
					put(name, r.png ? { pngs: [{ w: r.png.w, h: r.png.h, sha: r.png.sha }, ...c.list], table: '', errors: jsErrors(sp.errors) } : { error: r.error || '結合画像が出ない' });
				} catch (e) { put(name, { error: String(e.message || e).split('\n')[0] }); } finally { await sp.ctx.close(); }
			}
			if (REAL && cases.length && want('本物 ' + tool)) {
				try {
					await realScenes(browser, srv.base, file, (name, c, errors) => put(name, c.list.length && !c.failed ? { pngs: c.list, table: c.table, errors } : { error: '結合画像 ' + c.list.length + '枚・失敗の帯 ' + c.failed + '個' }));
				} catch (e) { put('本物 ' + tool + '（途中で止まった）', { error: String(e.message || e).split('\n')[0] }); }
			}
		}
	} finally { srv.close(); }
	return out;
}

const baseFiles = readProducts(opt('base', 'origin/main')), headFiles = readProducts(opt('head', null));
if (BREAK) {
	// 結合画像の地の白（または枠の色）を1だけ変える。比べる道具が、目では見えない差も拾うかを見る
	for (const p of ['special.html', 'exam.html', 'js/video-frames.js', 'js/factor-list.js', 'js/stitch.js', 'js/common.js']) headFiles.set(p, headFiles.get(p).toString('utf8').replace(/fillStyle = (['"])#(?:FFFFFF|ffffff|fff)\1/g, "fillStyle = '#FFFFFE'"));
}
const browser = await chromium.launch();
let same = 0;
const diff = [], broken = [];
try {
	console.log('素材: 作り物の動画3種' + (REAL && cases.length ? '・本物の画像 ' + cases.length + '人分 ' + cases.reduce((a, c) => a + c.files.length, 0) + '枚' : '（本物の画像は使わない）'));
	const A = await runSide(browser, '前', baseFiles), B = await runSide(browser, '後', headFiles);
	for (const name of new Set([...A.keys(), ...B.keys()])) {
		const a = A.get(name), b = B.get(name);
		if (!a || !b || a.error || b.error) { broken.push(name + '（前: ' + (a ? a.error || '動いた' : '無い') + '／後: ' + (b ? b.error || '動いた' : '無い') + '）'); continue; }
		const bad = [];
		if (a.pngs.length !== b.pngs.length) bad.push('画像の数 ' + a.pngs.length + ' → ' + b.pngs.length);
		a.pngs.forEach((p, i) => {
			const q = b.pngs[i];
			if (!q || (p.sha ? p.sha === q.sha : p.b64 === q.b64)) return;
			bad.push((i + 1) + '枚目 ' + p.w + '×' + p.h + ' → ' + q.w + '×' + q.h);
			if (p.b64) for (const [s, x] of [['前', p], ['後', q]]) fs.writeFileSync(path.join(OUT, name.replace(/[^\p{L}\p{N}]+/gu, '_') + '-' + (i + 1) + '-' + s + '.png'), Buffer.from(x.b64, 'base64'));
		});
		if (a.table !== b.table) bad.push('照合結果の表の中身');
		if (JSON.stringify(a.errors) !== JSON.stringify(b.errors)) bad.push('コンソールのエラー ' + a.errors.length + '件 → ' + b.errors.length + '件 ' + (b.errors[0] || ''));
		if (bad.length) diff.push(name + ': ' + bad.join('、')); else same++;
	}
} finally { await browser.close(); }
for (const d of diff) console.log('[違う] ' + d);
for (const d of broken) console.log('[動かない] ' + d);
if (diff.length) console.log('違った画像の前と後: ' + path.relative(REPO, OUT));
const realRan = REAL && cases.length > 0;
if (!realRan) console.log('[注意] 本物の画像の場面は回していない（' + (REAL ? 'test-images/ に画像が無い' : '--no-real') + '）');
const good = BREAK ? same === 0 && !broken.length && diff.length > 0 : !diff.length && !broken.length && same > 0;
console.log('=== 結合画像: 同じ ' + same + '場面・違う ' + diff.length + '・動かない ' + broken.length + (BREAK ? '（--break: 全部違えば OK）' : '') + ' → ' + (good ? 'OK' : 'NG') + ' ===');
process.exit(!good ? 1 : REAL && !realRan ? 3 : 0);
