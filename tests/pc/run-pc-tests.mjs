// 新しい画面（PC版 js/pc/・css/pc/、スマホ版 js/sp/・css/sp/）の、ブラウザを使わない検査。使い方: node tests/pc/run-pc-tests.mjs
// 画面のスレッドが何度でも回せる速さに保つ（1秒以内）。自分の画面の計算の検査は tests/pc/<画面>.test.mjs（スマホ版は tests/sp/）に足すと、ここから一緒に回る。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.UMA_TEST_ROOT ? path.resolve(process.env.UMA_TEST_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let ok = 0, ng = 0;
export function check(cond, name, detail) {
	if (cond === true) { ok++; return; }
	ng++;
	console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail)));
}
const walk = (dir, ext) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
	e.isDirectory() ? walk(dir + '/' + e.name, ext) : e.name.endsWith(ext) ? [dir + '/' + e.name] : []);

/* ---- 1. 3ページの入口 ---- */
const PAGES = { special: 'special.html', exam: 'exam.html', deck: 'deck-alpha.html' };
const html = Object.fromEntries(Object.entries(PAGES).map(([k, f]) => [k, read(f)]));
const entry = {}, mode = {}, spMode = {};
for (const k of Object.keys(PAGES)) {
	entry[k] = (/<script id="uma-pc-entry">([\s\S]*?)<\/script>/.exec(html[k]) || [])[1] || '';
	mode[k] = (/<meta name="uma-pc-ui" content="([^"]*)"/.exec(html[k]) || [])[1];
	spMode[k] = (/<meta name="uma-sp-ui" content="([^"]*)"/.exec(html[k]) || [])[1];
	check(html[k].indexOf('name="uma-sp-ui"') < html[k].indexOf('id="uma-pc-entry"'), k + ' のスマホ版の切り替えの値が入口より前にある');
	check(!/js\/sp\/|css\/sp\//.test(html[k].replace(/\/\*[\s\S]*?\*\//g, '')), k + ' は js/sp/・css/sp/ を直接読まない（boot.js だけが読む）');
	check(entry[k].includes(`page: '${k}'`), k + ' に入口がある');
	check(html[k].indexOf('name="uma-pc-ui"') < html[k].indexOf('id="uma-pc-entry"'), k + ' の切り替えの値が入口より前にある');
	check((html[k].match(/js\/pc\//g) || []).length - (entry[k].match(/js\/pc\//g) || []).length === 0, k + ' の js/pc/ は入口からだけ読む');
}
const flat = (k) => entry[k].replace(`page: '${k}'`, "page: ''");
check(flat('special') === flat('exam') && flat('special') === flat('deck'), '入口の文が3ページで同じ（page のほか）');
check(['off', 'opt-in', 'on'].includes(mode.special) && mode.special === mode.exam && mode.special === mode.deck, '切り替えの値が3ページで同じ', mode);
check(['off', 'opt-in', 'on'].includes(spMode.special) && spMode.special === spMode.exam && spMode.special === spMode.deck, 'スマホ版の切り替えの値が3ページで同じ', spMode);
check(mode.special === 'off' || !/^\t\tdraft: true,/m.test(read('js/announce.js')), '入口を開けるとき、お知らせの文が仮のまま（draft）になっていない');
const csp = /script-src ([^;]+);/.exec(html.deck)[1];
check(csp.includes("'sha256-" + crypto.createHash('sha256').update(entry.deck, 'utf8').digest('base64') + "'"), 'Deck の CSP の sha256 が入口の文と一致', csp);
const skip = (/data-next="([^"]+)" data-pc-skip="([^"]+)"/.exec(html.deck) || []);
check(!!skip[1] && skip[1].split(' ').filter((p) => p.split('?')[0] === skip[2]).length === 1, 'Deck の data-pc-skip が data-next の中の1つを指す', skip[2]);

/* ---- 2. 読むファイルがある ---- */
const boot = read('js/pc/boot.js');
for (const f of new Set(boot.match(/js\/(?:pc|sp)\/[a-z/-]+\.js/g))) check(exists(f), 'boot.js の表のファイルがある: ' + f);
const [pcTable, spTable] = boot.split('const SP_PAGES');
for (const [dir, src] of [['css/pc/', pcTable], ['css/sp/', spTable]]) for (const m of src.matchAll(/css: \[('[^\]]+)\]/g)) for (const n of m[1].match(/[a-z-]+/g)) check(exists(dir + n + '.css'), dir + n + '.css がある');

/* ---- 3. つなぎの名前が、ページの側にある ---- */
const jsFiles = walk('js/pc', '.js').concat(walk('js/sp', '.js'));
const decl = {};
for (const k of ['special', 'exam']) {
	const srcs = [...html[k].matchAll(/<script[^>]* src="(js\/[^"?]+)/g)].map((m) => read(m[1]));
	const inline = [...html[k].matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
	decl[k] = new Set();
	// ページのインラインは2タブ、共有の JS は行の頭の宣言だけが、ほかのファイルから見える
	inline.forEach((s) => { for (const m of s.matchAll(/^\t\t(?:async function|function|let|const|var|class) ([\w$]+)/gm)) decl[k].add(m[1]); });
	srcs.forEach((s) => { for (const m of s.matchAll(/^(?:async function|function|let|const|var|class) ([\w$]+)/gm)) decl[k].add(m[1]); });
}
let names = 0;
for (const f of jsFiles) {
	const src = read(f);
	try { new vm.Script(src, { filename: f }); } catch (e) { check(false, '文法: ' + f, e.message); continue; }
	if (f === 'js/pc/bridge.js') continue;
	for (const m of src.matchAll(/definePage\('(\w+)', \{([\s\S]*?)\n\t\}\);/g)) {
		const pages = m[1] === 'both' ? ['special', 'exam'] : [m[1]];
		const rows = m[2].split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
		for (const l of rows) {
			const r = /^([\w$]+): function \(\) \{ return ([\w$]+); \},?$/.exec(l);
			check(!!r && r[1] === r[2], f + ' の definePage の行の形', l);
			if (!r) continue;
			names++;
			for (const p of pages) check(!!decl[p] && decl[p].has(r[1]), f + ' の名前が ' + p + ' にある: ' + r[1]);
		}
	}
	check((src.match(/definePage\(/g) || []).length === (src.match(/definePage\('(\w+)', \{([\s\S]*?)\n\t\}\);/g) || []).length, f + ' の definePage が検査で読める形');
}
check(names > 0, 'つなぎの名前を1つ以上調べた');

/* ---- 4. 決まり: 保存の書き手・外への通信・色・アイコン ---- */
for (const f of jsFiles) {
	const src = read(f).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
	if (f !== 'js/pc/store.js') check(!/localStorage\s*\.\s*(setItem|removeItem|clear)|indexedDB/.test(src), f + ' は保存を直接書かない');
	check(!/https?:\/\//.test(src.replace(/xmlns='http:\/\/www\.w3\.org\/2000\/svg'/g, '')), f + ' に外の URL が無い');
	check(!/\beval\(|new Function\(/.test(src), f + ' に eval が無い（CSP）');
	if (f !== 'js/pc/icons.js') check(!/<svg/.test(src) || /data-chart/.test(src), f + ' に SVG のアイコンを直接書かない（icons.js へ。図は data-chart を付ける）');
	check(!/(#[0-9a-fA-F]{6}\b|rgba?\()/.test(src), f + ' に色を直接書かない');
}
const tokens = read('css/pc/tokens.css');
const defined = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
for (const f of walk('css/pc', '.css').concat(walk('css/sp', '.css'))) {
	const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
	const here = new Set([...src.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
	for (const m of src.matchAll(/var\((--(?:imp-name|uma-mark)-[\w-]+),/g)) here.add(m[1]);   // 今のページの色を借りる所。無いときの色も書いてある
	here.add('--z');   // js/pc/shell.js が、拡大した PC で画面を縮める割合を付ける
	for (const v of ['--switch-shift', '--bar-w']) here.add(v);   // js/pc/boot.js が、スクロールバーの幅に合わせて付ける
	const lost = [...new Set([...src.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))].filter((v) => !defined.has(v) && !here.has(v));
	check(lost.length === 0, f + ' の変数が tokens.css にある', lost);
	if (f !== 'css/pc/tokens.css') check(!/#[0-9a-fA-F]{3,8}\b(?=[^{}]*\})|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|:[^;{}]*\b(?:white|black|brown|tan|sienna|gray|grey|red|blue|green|purple|orange|yellow)\b(?!-)[^;{}]*[;}]/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\([^)]*\)/g, '')), f + ' に色を直接書かない');
	check(!/:root|html[.[]|(^|[\s,}>])body[\s,.{:]/m.test(src), f + ' に囲いの外の指定（:root・html・body）が無い');
}

/* ---- 5. 計算と保存の部品（js/uma-skill-deck-core.js）の出口と、保存データの往復 ---- */
export function loadCore(saved) {
	const mem = new Map(Object.entries(saved || {}));
	const timers = [];
	const noop = () => {};
	const elem = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : elem()), apply: () => elem(), set: () => true });
	const win = {
		console: { log: noop, info: noop, warn: noop, error: (...a) => check(false, 'core がエラーを出さない', a.map(String)) },
		localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } },
		setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: noop, addEventListener: noop, removeEventListener: noop,
		document: { hidden: false, addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: elem, head: elem(), body: elem(), documentElement: elem() },
		navigator: { userAgent: '' }, location: { href: 'http://localhost/', search: '' }, URL, performance, structuredClone,
	};
	win.window = win.self = win.globalThis = win;
	vm.createContext(win);
	for (const f of ['js/theme.js', 'js/uma-skill-deck-styles.js', 'js/support-engine.js', 'js/uma-skill-deck-core.js']) {
		if (f === 'js/theme.js') continue;   // 画面の色は計算に要らない
		vm.runInContext(read(f), win, { filename: f });
	}
	return { core: win.UmaSkillDeckCore, mem, win, flush: () => { while (timers.length) timers.shift()(); } };
}
{
	const KEY = 'umaSkillDeck:userData';
	const seed = { version: 7, templates: [{ templateId: 't1', name: 'あ', skillIds: ['1'], updatedAt: '2026-01-01T00:00:00.000Z', futureField: { a: 1 } }], records: [], customSkills: [], futureTop: [1, 2] };
	const { core, mem, flush } = loadCore({ [KEY]: JSON.stringify(seed) });
	check(!!core && !!core.screen, 'core に出口 screen がある');
	for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(core.screen))) if (!d.get) check(typeof d.value === 'function', 'core.screen.' + k + ' が関数');
	core.configure({ syncTabs: true, toast: () => {} });
	let n = 0;
	const off = core.onChanged(() => n++);
	const u = core.getUserData();
	u.templates[0].name = 'い';
	core.saveUserData();
	core.saveUserData();
	flush();
	check(n === 1, '続けて保存しても、知らせは1回にまとまる', n);
	let now = JSON.parse(mem.get(KEY));
	check(now.version === 7, '保存データの版は 7 のまま', now.version);
	check(now.templates[0].name === 'い' && now.templates[0].futureField.a === 1 && now.futureTop.length === 2, '知らない項目が残る');
	// 部品の外からの書き込み → refreshFromSaved → 部品の次の保存で消えない
	now.templates.push({ templateId: 't2', name: 'う', skillIds: ['2'], updatedAt: '2026-01-02T00:00:00.000Z' });
	mem.set(KEY, JSON.stringify(now));
	core.refreshFromSaved();
	flush();
	core.getUserData().templates[0].name = 'え';
	core.saveUserData();
	flush();
	now = JSON.parse(mem.get(KEY));
	check(now.templates.length === 2 && now.templates[0].name === 'え' && now.futureTop.length === 2, 'refreshFromSaved のあとの保存で、外からの変更が消えない', now.templates.map((t) => t.name));
	const before = n;
	off();
	core.saveUserData();
	flush();
	check(n === before, 'onChanged の返り値で登録を外せる');
}

/* ---- 6. 画面ごとの検査（tests/pc/<画面>.test.mjs・tests/sp/<画面>.test.mjs）。export default (t) => {…} の t は { check, read, loadCore, ROOT } ---- */
for (const f of ['tests/pc', 'tests/sp'].flatMap((d) => (exists(d) ? walk(d, '.test.mjs') : []))) {
	try { await (await import(pathToFileURL(path.join(ROOT, f)))).default({ check, read, loadCore, ROOT }); }
	catch (e) { check(false, f + ' が最後まで動く', e.stack); }
}

console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
