// PC版の Deck の表の見出しで、フレンドの握手の印と略称の字が重ならないことの検査。使い方: node tests/pc/run-pc-deck-names.mjs [--wait]
// 登録できる全部の略称（data/deck-alpha/uma-abbrev-pc.json）を、フレンドの印と「未読」の＊を付けた列に1回ずつ入れて測る。
// 画面の検査と同じロックを取る（--wait を付けると、空くまで待つ）。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

const ROOT = process.env.UMA_TEST_ROOT || new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const LIST = JSON.parse(fs.readFileSync(ROOT + '/data/deck-alpha/uma-abbrev-pc.json', 'utf8')).entries.map((e) => e.abbr);
let lock = acquireLock('tests/pc/run-pc-deck-names.mjs');
for (let i = 0; !lock.ok && process.argv.includes('--wait') && i < 1400; i++) { await new Promise((r) => setTimeout(r, 5000)); lock = acquireLock('tests/pc/run-pc-deck-names.mjs'); }
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }

let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };

/* 親14人（全員フレンド・因子を読んでいないので「未読」の＊が付く）。2人目まで先代の衣装も別にする */
const seed = async () => {
	const K = window.DeckAlpha, D = K.D;
	const skills = Object.fromEntries(D.skills.slice(0, 40).map((s) => [s.id, 1]));
	const doc = K.emptyDoc();
	doc.none = { id: 'none', kind: 'none', skills: skills, sends: 1 };
	const person = (u) => ({ uma: u, blue: ['speed', 3], red: ['medium', 2], green: 1, skills: {}, genes: {} });
	const cos = D.costumes.map((c) => c.id);
	doc.parents = Array.from({ length: 14 }, (_, i) => Object.assign({ id: 'p' + i, no: i + 1, date: '2026-12-' + String(1 + i).padStart(2, '0'), owner: 'friend', tags: { style: [] }, sets: [] }, person(cos[i]), { gp: [person(cos[14 + i * 2]), person(cos[15 + i * 2])] }));
	doc.next = 30;
	await K.store.replaceAll(doc);
};

const server = await startServer();
const browser = await chromium.launch();
try {
	for (const width of [1200, 1366, 2560]) for (const scheme of ['light', 'dark']) {
		const ctx = await browser.newContext({ viewport: { width, height: width > 2000 ? 1000 : 768 }, colorScheme: scheme });
		const page = await ctx.newPage(), errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
		await page.goto(server.base + '/deck-alpha.html');
		await page.waitForFunction(() => window.__deckAlpha, null, { timeout: 150000 });
		await page.evaluate(seed);
		await page.evaluate(() => localStorage.setItem('uma-pc:trial', 'on'));
		await page.evaluate(() => localStorage.setItem('uma-tools-ui', 'new'));
		await page.reload();
		await page.waitForFunction(() => window.UmaPc?.deck?.T?.ready, null, { timeout: 150000 });
		await page.waitForTimeout(500);
		await closeNews(page);
		/* pre: 見出しの頭の印（本育成設計の ◎）。ck: 読み取り要確認の「！」。six: 6人で見る */
		for (const v of [{ name: '名前だけ', pre: '' }, { name: '◎つき', pre: '◎' }, { name: '要確認の！つき', pre: '', ck: true }, { name: '6人で見る', pre: '', six: true }]) {
			const r = await page.evaluate(async ({ LIST, v }) => {
				const T = UmaPc.deck.T, root = document.getElementById('pc-root').shadowRoot;
				const ids = []; T.c.doc.parents.forEach((p) => [p].concat(p.gp).forEach((m) => ids.push(m.uma)));
				T.c.S.A = 'p0'; T.c.S.B = 'p1'; T.c.S.six = !!v.six;
				const origin = T.origin = T.origin || T.shortName;
				const seen = new Set(), bad = [], heights = new Set();
				let off = 0, frCols = 0;
				const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.1;
				for (let round = 0; round < LIST.length && seen.size < LIST.length; round++) {
					T.shortName = (uma) => v.pre + LIST[(off + Math.max(0, ids.indexOf(uma))) % LIST.length];
					T.render();
					// 6人で見るときのフレンドは2列だけ。略称の数が3の倍数だと、6つずつでは一部しか回らないので、1つずつずらす
					off += v.six ? 1 : 14;
					for (const th of root.querySelectorAll('.d-t thead th.who.fr')) {
						const own = th.querySelector('.d-own'), span = th.querySelector('button>span:not(.d-own)'), button = th.querySelector('button');
						if (v.ck) { const em = document.createElement('em'); em.className = 'ck'; em.textContent = '！'; button.insertBefore(em, span); }
						const a = own.getBoundingClientRect(), b = span.getBoundingClientRect(), all = button.getBoundingClientRect();
						const num = button.querySelector('em:not(.ck)'), ck = button.querySelector('em.ck');
						frCols++; heights.add(Math.round(th.getBoundingClientRect().height));
						const name = LIST.find((n) => span.textContent.endsWith(n));
						LIST.forEach((n) => { if (span.textContent === v.pre + n || (v.six && span.textContent.endsWith(' ' + v.pre + n))) seen.add(n); });
						const why = [];
						if (hit(a, b)) why.push('印と名前が重なる ' + (a.bottom - b.top).toFixed(1) + 'px');
						if (span.scrollHeight > span.clientHeight + 0.5) why.push('名前が切れる');
						if (ck && hit(ck.getBoundingClientRect(), b)) why.push('！と名前が重なる');
						if (b.top < all.top - 0.5 || num.getBoundingClientRect().bottom > all.bottom + 0.5) why.push('見出しからはみ出す');
						if (!/＊/.test(num.textContent)) why.push('＊が無い');
						if (why.length) bad.push((name || span.textContent) + ':' + why.join('・'));
					}
				}
				T.shortName = origin;
				return { seen: seen.size, bad: bad.length, sample: [...new Set(bad)].slice(0, 5), heights: [...heights], frCols };
			}, { LIST, v });
			const at = width + ' ' + scheme + ' ' + v.name;
			check(r.seen === LIST.length, at + '：全部の略称を測った（' + r.seen + '/' + LIST.length + '）', r);
			check(r.bad === 0, at + '：印と字の重なり・切れが0', r);
			check(r.heights.length === 1 && r.heights[0] === 78, at + '：見出しの高さが78px', r.heights);
		}
		check(errors.length === 0, width + ' ' + scheme + '：コンソールのエラーが無い', errors.slice(0, 3));
		await ctx.close();
	}
} finally {
	await browser.close();
	await server.close();
}
console.log(ok + ' OK / ' + ng + ' NG');
process.exit(ng ? 1 : 0);
