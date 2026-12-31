// スマホ・タブレットの幅で開いたとき、公開中の版と同じかを比べる検査。使い方: node tests/pc/run-phone-same.mjs [--base=origin/main] [--shots=出力フォルダ] [--pc]
// 公開中の版（Git の --base）を一時フォルダへ書き出し、同じ保存データ・同じ操作で両方を開いて、画（PNG の画素）と画面の字を比べる。
// 変えると決めた違い（KNOWN）だけは、名前を付けて許す。--pc は、PC の幅の「今の画面」（切り替えのつまみを除く）も比べる。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { startServer, REPO_ROOT } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith('--' + k + '=')) || '').slice(k.length + 3) || d;
const BASE = arg('base', 'origin/main'), shots = arg('shots', ''), PC = process.argv.includes('--pc');
/** 変えると決めた違い。字の行で書く（公開中の版にだけある字 / 新しい版にだけある字）。公開したら空に戻す */
const KNOWN = JSON.parse(fs.readFileSync(new URL('./phone-known.json', import.meta.url), 'utf8'));
const lock = acquireLock('tests/pc/run-phone-same.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0, known = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail).slice(0, 1500))); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-base-'));
execFileSync('git', ['archive', '--format=tar', '-o', path.join(dir, 'a.tar'), BASE], { cwd: process.env.UMA_GIT_ROOT || REPO_ROOT });
fs.mkdirSync(path.join(dir, 'site'));
execFileSync('tar', ['-xf', '../a.tar'], { cwd: path.join(dir, 'site') });
const now = await startServer();
const child = spawn(process.execPath, ['--input-type=module', '-e', `import { startServer } from ${JSON.stringify(new URL('../visual/lib/serve.mjs', import.meta.url).href)}; const s = await startServer(); console.log(s.base);`], { env: Object.assign({}, process.env, { UMA_TEST_ROOT: path.join(dir, 'site') }) });
const baseUrl = await new Promise((r) => child.stdout.once('data', (b) => r(String(b).trim())));
const browser = await chromium.launch();

/** 新しい版で保存データを作り、両方の版へ同じ物を入れる */
async function makeState() {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	await ctx.addInitScript(() => { localStorage.setItem('uma-pc:trial', 'on'); localStorage.setItem('uma-tools-ui', 'new'); });
	const page = await ctx.newPage();
	await page.goto(now.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#us-lu .lr'), null, { timeout: 60000 });
	await page.evaluate(async () => {
		const c = UmaSkillDeckCore, B = UmaPc.bridge, src = c.getTrainingSources(), races = c.getUpcomingRaces().filter((x) => x.selectable !== false);
		c.outside.setRace(races[0]);
		B.roster.ops.setFilter('style', 'senko');
		const uma = src.trainingUmamusume.entries[4], seen = new Set([uma.charaName]), pick = [];
		B.roster.ops.setUma(uma.id);
		for (const x of src.supportCard.entries.slice().reverse()) { if (x.rarity !== 'SSR' || x.isGroup || seen.has(x.charaName)) continue; seen.add(x.charaName); pick.push(x.id); if (pick.length === 6) break; }
		B.roster.ops.changeCards(c.sortCardIdsByType(pick));
		const p = await B.sets.ops.getStylePlan();
		B.sets.ops.commitAddPlan('検査', { add: p.sections.flatMap((q) => q.rows.filter((x) => !x.gray).map((x) => x.id)).slice(0, 24) });
		B.sets.ops.commitNameEdit('検査1');
		await UmaDeckSendUI.load();
		const D = DeckAlpha, doc = D.emptyDoc(), plan = B.sets.getCurrent().set.skillIds, umas = src.trainingUmamusume.entries;
		[0, 1, 2, 3, 4, 5].forEach((k) => doc.parents.push({ id: 'p' + (k + 1), uma: umas[k * 5].id, date: '2026-12-0' + (k + 1), no: 1, owner: k % 2 ? 'friend' : 'self', sets: [], tags: { style: [] }, blue: ['speed', 3], red: ['turf', 2], skills: Object.fromEntries(plan.filter((x, i) => i % (k + 2) === 0).map((x, i) => [x, 1 + (i % 3)])), anc: [] }));
		doc.next = 7;
		await D.store.replaceAll(doc);
	});
	await page.waitForTimeout(800);
	const st = await ctx.storageState({ indexedDB: true });
	await ctx.close();
	const drop = (k) => /^uma-(pc|sp)|^uma-tools-ui/.test(k);
	const at = (origin) => ({ cookies: [], origins: st.origins.map((o) => Object.assign({}, o, { origin, localStorage: o.localStorage.filter((x) => !drop(x.name)) })) });
	return { now: at(now.base), base: at(baseUrl) };
}
const STEPS = {
	'special.html': [['①', '#step-tab-0'], ['②', '#step-tab-1'], ['③', '#step-tab-2'], ['道具の一覧', '#tool-dropdown-btn']],
	'exam.html': [['①', '#step-tab-1'], ['②', '#step-tab-2'], ['道具の一覧', '#tool-dropdown-btn']],
	'deck-alpha.html': [['表', null], ['親', '[data-tab="parent"]'], ['スキル', '[data-tab="skill"]'], ['表示', '[data-tab="view"]'], ['ソート', '[data-tab="sort"]'], ['本育成設計', '[data-tab="plan"]']],
};
async function run(url, file, vp, dark, state) {
	const phone = vp.width < 1200, ctx = await browser.newContext({ viewport: vp, colorScheme: dark ? 'dark' : 'light', hasTouch: phone, isMobile: phone, storageState: state, reducedMotion: 'reduce' });
	await ctx.addInitScript(() => { Date.now = ((n) => () => n)(Date.parse('2026-12-31T03:00:00Z')); });
	const page = await ctx.newPage(), req = [], errors = [], out = [];
	page.on('request', (r) => { if (r.url().startsWith(url)) req.push(r.url().slice(url.length + 1).split('?')[0]); });
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(url + '/' + file, { waitUntil: 'load' });
	await page.waitForTimeout(1500);
	await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}#pc-switch{display:none!important}' });
	await page.evaluate(() => { const c = document.querySelector('dialog[open] [data-close], #ui-notice-close, #ui-notice-ok'); if (window.closeUiNotice) try { closeUiNotice(); } catch (e) { /* 開いていない */ } else if (c) c.click(); });
	await page.waitForTimeout(400);
	/* つまみの場所を空けるために Deck の上のボタンが寄るぶんは、わざと変えた所なので外して比べる */
	await page.evaluate(() => document.documentElement.removeAttribute('data-pc-switch'));
	for (const [name, sel] of STEPS[file]) {
		if (sel) await page.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); }, sel);
		await page.waitForTimeout(600);
		out.push({ name, png: await page.screenshot(), text: await page.evaluate(() => document.body.innerText.split('\n').map((x) => x.trim()).filter(Boolean)), wide: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
		if (sel && /tool-dropdown|data-tab/.test(sel)) { await page.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); }, sel); await page.waitForTimeout(200); }
	}
	const ui = await page.evaluate(() => [document.documentElement.getAttribute('data-ui'), !!document.getElementById('sp-root'), !!document.getElementById('pc-root'), !!document.getElementById('pc-switch'), !!document.querySelector('.sp-switch')]);
	await ctx.close();
	return { out, req, errors, ui };
}
/** 違う画素の数と、その範囲 */
async function pixels(a, b) {
	if (a.equals(b)) return null;
	const page = await browser.newPage();
	const r = await page.evaluate(async ([x, y]) => {
		const load = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
		const p = await load(x), q = await load(y);
		if (p.width !== q.width || p.height !== q.height) return { n: -1 };
		let n = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
		for (let i = 0; i < p.data.length; i += 4) if (Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i + 1] - q.data[i + 1]) + Math.abs(p.data[i + 2] - q.data[i + 2]) > 6) { n++; const u = (i / 4) % p.width, v = Math.floor(i / 4 / p.width); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
		return n ? { n, box: [x0, y0, x1, y1] } : null;
	}, [a.toString('base64'), b.toString('base64')]);
	await page.close();
	return r;
}
try {
	const st = await makeState();
	const sizes = PC ? [[1200, 800], [1440, 900]] : [[360, 740], [390, 844], [768, 1024], [1199, 800]];
	for (const file of Object.keys(STEPS)) for (const empty of [false, true]) for (const [w, h] of empty ? sizes.slice(1, 2) : sizes) for (const dark of empty ? [false] : [false, true]) {
		const tag = `${file} ${w} ${dark ? '暗' : '明'}${empty ? ' はじめて' : ''}`, vp = { width: w, height: h };
		const a = await run(baseUrl, file, vp, dark, empty ? undefined : st.base), b = await run(now.base, file, vp, dark, empty ? undefined : st.now);
		if (!empty && file !== 'exam.html') check(b.out.some((x) => x.text.join('').includes(file === 'special.html' ? '検査1' : '12/01') || x.text.length > 60), tag + '：入れた保存データが画面に出ている', b.out.map((x) => x.text.length));
		check(b.errors.length <= a.errors.length, tag + '：エラーが増えていない', b.errors);
		if (!PC) {
			check(b.req.every((x) => !/^(js|css)\/(pc|sp)\//.test(x)), tag + '：新しい画面のファイルを1つも読まない', b.req.filter((x) => /^(js|css)\/(pc|sp)\//.test(x)));
			check(!b.ui[0] && !b.ui.slice(1).some(Boolean), tag + '：新しい画面も、切り替えのつまみも出ない', b.ui);
		}
		for (let i = 0; i < a.out.length; i++) {
			const p = a.out[i], q = b.out[i], d = await pixels(p.png, q.png);
			const gone = p.text.filter((x) => !q.text.includes(x)), add = q.text.filter((x) => !p.text.includes(x));
			const k = KNOWN.find((x) => x.file === file && (!x.step || x.step === p.name) && gone.every((t) => x.gone.includes(t)) && add.every((t) => x.add.includes(t)) && (gone.length + add.length || x.look));
			if ((d || gone.length || add.length) && k) { known++; console.log(`[決めた違い] ${tag} ${p.name}：${k.why}`); } else check(!d && !gone.length && !add.length, `${tag} ${p.name}：公開中の版と同じ`, { d, gone, add });
			if (shots && (d || (w === 390 && !dark))) { fs.mkdirSync(shots, { recursive: true }); const n = `${file.split('.')[0]}-${w}-${dark ? 'dark' : 'light'}${empty ? '-empty' : ''}-${i}`; fs.writeFileSync(path.join(shots, n + '-base.png'), p.png); fs.writeFileSync(path.join(shots, n + '-now.png'), q.png); }
			check(p.wide || !q.wide, `${tag} ${p.name}：横にはみ出さない`);
		}
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
child.kill();
await now.close();
fs.rmSync(dir, { recursive: true, force: true });
lock.release();
console.log(`\nOK ${ok} / NG ${ng} / 決めた違い ${known}\n=== 総合: ${ng ? 'NG' : 'OK'} ===`);
process.exitCode = ng ? 1 : 0;
