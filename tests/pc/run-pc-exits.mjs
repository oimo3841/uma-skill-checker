// UmaStar の部品の出口（sets.ops・roster.ops・core.outside）を、新しい画面の側から呼ぶ検査。使い方: node tests/pc/run-pc-exits.mjs
// 部品はブラウザの中でしか作れないので、run-pc-tests.mjs でなくここで見る。test:visual と同じロックを取る（同時に1本だけ）。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';

const lock = acquireLock('tests/pc/run-pc-exits.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer();
const browser = await chromium.launch();
try {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	await ctx.addInitScript(() => localStorage.setItem('uma-pc:trial', 'on'));
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.bridge && UmaPc.shell.root, null, { timeout: 30000 });
	await page.evaluate(() => UmaPc.bridge.ready());

	// 使えるPt（下書き → 名前を付けて保存 → 複製 → 書き出しと取り込み）
	const pt = await page.evaluate(() => {
		const { sets, core } = UmaPc.bridge, ops = sets.ops, now = () => sets.getCurrent().set.usablePt, out = {};
		const verOf = () => { const u = core.getUserData(); return [u.version, u.schemaVersion].join(); }, ver = verOf();
		out.bad = [ops.setUsablePt(-1), ops.setUsablePt(1.5), ops.setUsablePt('5'), ops.setUsablePt(null)];
		out.set = [ops.setUsablePt(1200), now(), ops.setUsablePt(1200)];
		out.undo = [core.performUndo(), now(), 'usablePt' in sets.getCurrent().set];
		ops.setUsablePt(0); out.zero = now(); ops.setUsablePt(3400);
		ops.setScope('genes', true); out.keep = now();
		ops.commitNameEdit('検査'); out.saved = [sets.getCurrent().kind, now()];
		ops.duplicateTemplate(); out.copy = [sets.getCurrent().name, now()];
		const file = JSON.stringify(core.getUserData());
		ops.setUsablePt(null); out.cleared = 'usablePt' in sets.getCurrent().set;
		core.replaceUserData(JSON.parse(file));
		out.back = core.getUserData().templates.map((t) => t.usablePt);
		out.ver = verOf() === ver;
		return out;
	});
	check(pt.bad.every((x) => x === false), '使えるPt：0以上の整数と null のほか・変わらない値は書かない', pt.bad);
	check(same(pt.set, [true, 1200, false]), '使えるPt：下書きに書ける', pt.set);
	check(pt.undo[0] === true && pt.undo[2] === false, '使えるPt：元に戻すと項目ごと消える', pt.undo);
	check(pt.zero === 0 && pt.keep === 3400, '使えるPt：0 も書ける・ほかの操作で消えない', pt);
	check(same(pt.saved, ['template', 3400]) && pt.copy[1] === 3400, '使えるPt：名前を付けて保存・複製で写る', [pt.saved, pt.copy]);
	check(pt.cleared === false && same(pt.back, [3400, 3400]) && pt.ver, '使えるPt：null で消える・書き出した中身を取り込むと戻る・版は同じ', pt);

	// レースと絞り込みの「元に戻す」
	const race = await page.evaluate(() => {
		const { roster, core } = UmaPc.bridge, out = {}, r = () => roster.getRoster();
		UmaPc.bridge.sets.ops.selectSet('');
		const n0 = core.undoCount();
		const rows = core.getUpcomingRaces() || [];
		out.rows = rows.length;
		if (rows.length > 1) {
			out.first = [core.outside.setRace(rows[0], { undo: true }), (r().race || {}).name === rows[0].name];
			out.second = [core.outside.setRace(rows[1], { undo: true }), (r().race || {}).name === rows[1].name];
			out.back1 = [core.performUndo(), (r().race || {}).name === rows[0].name];
			out.back2 = [core.performUndo(), 'race' in r()];
		}
		roster.ops.setFilter('style', 'nige', { undo: true }); out.f1 = r().skillFilter;
		roster.ops.setFilter('style', 'sashi', { undo: true }); out.f2 = r().skillFilter;
		out.f3 = [core.performUndo(), r().skillFilter]; out.f4 = [core.performUndo(), 'skillFilter' in r()];
		out.count = [n0, core.undoCount()];
		roster.ops.setFilter('style', 'nige'); out.none = core.undoCount();
		return out;
	});
	check(race.rows > 1 && same([race.first, race.second, race.back1, race.back2], [[true, true], [true, true], [true, true], [true, false]]), 'レース：1回ずつ元に戻せる', race);
	check(race.f1 && race.f2 && !same(race.f1, race.f2) && race.f3[0] && same(race.f3[1], race.f1) && same(race.f4, [true, false]), '絞り込み：1回ずつ元に戻せる', race);
	check(race.none === race.count[1], '絞り込み：undo を付けなければ積まない（今の画面と同じ）', race);

	// 脚質オススメの中身 → 足す・オススメサポの「この編成を足す」
	const sty = await page.evaluate(async () => {
		const { sets, core, roster } = UmaPc.bridge, out = {}, ids = () => sets.getCurrent().set.skillIds.slice();
		const p = await sets.ops.getStylePlan();
		out.ok = p.ok; out.sections = p.sections.map((s) => [s.label, s.rows.length]); out.style = p.style;
		const pick = p.sections.flatMap((s) => s.rows).filter((x) => x.defaultOn).map((x) => x.id);
		out.pick = pick.length; out.gray = p.sections.flatMap((s) => s.rows).filter((x) => x.gray && !x.reasonText).length;
		const before = ids();
		const cards = Array.from({ length: 60 }, (x, i) => 'card-' + String(i + 1).padStart(4, '0')).filter((id) => core.screen.findCard(id)).slice(0, 6);
		out.cards = cards.length;
		const added = sets.ops.addOutside({ cardIds: cards, skillIds: pick.slice(0, 1).concat(pick.slice(0, 1), 'nai') });
		out.one = [added.length, ids().length - before.length, core.outside.getOptions().cards.length];
		out.again = sets.ops.addOutside({ cardIds: [], skillIds: pick.slice(0, 1) });
		out.undo = [core.performUndo(), JSON.stringify(ids()) === JSON.stringify(before), core.outside.getOptions().cards.length];
		sets.ops.commitAddPlan('脚質オススメ', Object.assign({ add: pick }, p.skip));
		out.toast = UmaPc.shell.root.querySelector('#toast').textContent;
		out.oldNotice = !!document.querySelector('[data-usd-el="add-notice"]:not([hidden])');
		out.plan = ids().length - before.length;
		const q = await sets.ops.getStylePlan();
		out.after = q.sections.flatMap((s) => s.rows).filter((x) => pick.includes(x.id) && x.reason !== 'already').length;
		return out;
	});
	check(sty.ok && sty.pick > 0 && sty.gray === 0, '脚質オススメ：中身と、灰色の理由が取れる', sty);
	check(sty.cards === 6 && same(sty.one, [1, 1, 6]) && same(sty.again, []), 'この編成を足す：カードとスキルが入る・重なりと引けない id は除く', sty);
	check(same(sty.undo, [true, true, 0]), 'この編成を足す：1回の「元に戻す」でカードとスキルが戻る', sty.undo);
	check(sty.plan === sty.pick && sty.after === 0 && /追加しました/.test(sty.toast) && !sty.oldNotice, 'まとめて足した知らせは、新しい画面の側に出る', sty);

	const art = await page.evaluate(async () => {
		const bad = [];
		for (const [n, uri] of Object.entries(UmaPc.effectIcons)) { const im = new Image(); im.src = uri; try { await im.decode(); } catch (e) { bad.push(n); } }
		return { n: Object.keys(UmaPc.effectIcons).length, bad };
	});
	check(art.n === 24 && art.bad.length === 0, '効果の絵が全部読める', art);
	const icons = await page.evaluate(() => {
		const el = UmaPc.shell.root.querySelector('.u-rail .on') || UmaPc.shell.root.querySelector('.u-rail');
		return getComputedStyle(el).webkitTextStrokeWidth;
	});
	check(icons === '0px', 'UmaStar の左の帯の字に、ふちは付かない', icons);
	check(errors.length === 0, 'エラー0', errors);
	await ctx.close();
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
