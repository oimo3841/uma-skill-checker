// UmaStar の部品の出口（sets.ops・roster.ops・core.outside）を、新しい画面の側から呼ぶ検査。使い方: node tests/pc/run-pc-exits.mjs
// 部品はブラウザの中でしか作れないので、run-pc-tests.mjs でなくここで見る。test:visual と同じロックを取る（同時に1本だけ）。
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { closeNews } from './lib/news.mjs';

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
	await closeNews(page);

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

	// { undo: true }：1回ずつ積まれ、中身が全部戻る。付けなければ積まない
	const und = await page.evaluate(async () => {
		const { sets, core, roster } = UmaPc.bridge, st = sets.ops, ro = roster.ops, res = {};
		const strip = (o) => JSON.stringify(o, (k, v) => (['updatedAt', 'createdAt', 'rosterId', 'baseRosterId'].includes(k) ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
		const all = () => strip([roster.getRoster(), sets.getCurrent().set]);
		const lists = Object.values(core.getTrainingSources()).filter(Boolean).map((v) => v.entries || []);
		const umas = lists.find((v) => v[0] && core.screen.findUma(v[0].id)), cards = lists.find((v) => v[0] && core.screen.findCard(v[0].id));
		const free = cards.filter((c) => umas.slice(0, 2).every((u) => !core.umaSharedCharasOf(u.id, c).length));
		const run = async (name, f) => {
			const before = all(), n0 = core.undoCount(); f({ undo: true }); await new Promise((r) => setTimeout(r, 30));
			const mid = all(), n1 = core.undoCount(), back = core.performUndo(), after = all();
			f(); await new Promise((r) => setTimeout(r, 30)); const n2 = core.undoCount(), same2 = all() === mid;
			res[name] = [mid !== before, n1 - n0, back, after === before, n2 - n0, same2];
		};
		const place = async (tag) => {
			await run(tag + ' setUma', (o) => ro.setUma(umas[0].id, o));
			await run(tag + ' setUma 替える', (o) => ro.setUma(umas[1].id, o));
			await run(tag + ' changeCards', (o) => ro.changeCards([free[0].id, free[1].id, null, null, null, null], o));
			const sk = roster.getSkillIds();
			await run(tag + ' setSkillTaken', (o) => ro.setSkillTaken(sk[0], false, o));
			await run(tag + ' clearOffSkills', (o) => ro.clearOffSkills(o));
			await run(tag + ' setPtSetting', (o) => ro.setPtSetting('umaHintLevel', roster.getRoster().pt && roster.getRoster().pt.umaHintLevel === 1 ? 2 : 1, o));
			await run(tag + ' evoSetChoices', (o) => ro.evoSetChoices({ 'x-test': 'y' }, o));
			await run(tag + ' setEventChoice', (o) => ro.setEventChoice('x-test', 1, o));
			await run(tag + ' changeCards 替える', (o) => ro.changeCards([free[2].id, null, null, null, null, null], o));
			await run(tag + ' setFactorCard', (o) => st.setFactorCard(0, free[7].id, o));
			await run(tag + ' setFactorCard 替える', (o) => st.setFactorCard(0, free[8].id, o));
			await run(tag + ' clearFactorCard', (o) => st.clearFactorCard(0, o));
			const iu = (sets.getCurrent().set.inheritedUnique || {}).hintLevel;
			await run(tag + ' setInheritedUnique', (o) => st.setInheritedUnique('hintLevel', iu === 1 ? 2 : 1, o));
			const lv = sets.getCurrent().set.parentHintLevel;
			await run(tag + ' setParentHintLevel', (o) => st.setParentHintLevel(lv === 1 ? 2 : 1, o));
		};
		st.selectSet(''); st.resetDraft(); await place('下書き');
		st.commitNameEdit('元に戻すの検査'); ro.resetContent(); await place('セット');
		// 別の項目をあとから（積まずに）変えていても、そちらは残る
		ro.setUma(umas[0].id, { undo: true }); ro.setFilter('style', 'nige'); core.performUndo();
		const later = [roster.getRoster().umaId === umas[1].id, !!roster.getRoster().skillFilter];
		const n = core.undoCount(); ro.setUma(umas[1].id, { undo: true }); const same0 = core.undoCount() - n;
		return { res, later, same0 };
	});
	for (const [name, v] of Object.entries(und.res)) check(same(v, [true, 1, true, true, 0, true]), '元に戻す：' + name + '（変わる・1回だけ積む・全部戻る・付けなければ積まない・結果は同じ）', v);
	check(same(und.later, [true, true]) && und.same0 === 0, '元に戻す：あとから変えた別の項目は残る・変わらない操作は積まない', [und.later, und.same0]);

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
	// 順位表（本育成編成の「オススメの組」・因子周回）。今の画面の小窓の表と比べる
	await page.evaluate(() => {
		const wait = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 120000) throw new Error('順位表が終わらない'); await new Promise((r) => setTimeout(r, 50)); } };
		const num = (d) => Number(d.textContent.replace(/,/g, ''));
		window.__rk = {
			/** 今の小窓の順位表を読む */
			async table(kind, sort) {
				const { roster } = UmaPc.bridge, at = '[data-usd-el="' + (kind === 'set' ? 'setpick-modal' : 'outside-modal') + '"]', q = (x) => document.querySelector(at + ' ' + x);
				document.querySelector('[data-usd-act="' + (kind === 'set' ? 'pick-set' : 'outside-open') + '"]').click();
				const done = () => wait(() => q('.usd-rank-table') && !q('.usd-rank-wait') && q('.usd-rank-v td'));
				await done();
				if (q('[data-sort="' + sort + '"]').getAttribute('aria-pressed') !== 'true') { q('[data-sort="' + sort + '"]').click(); await done(); }
				const t = q('.usd-rank-table'), v = [...t.querySelectorAll('.usd-rank-v')].map((r) => [...r.querySelectorAll('td')].map(num));
				const common = [...document.querySelectorAll(at + ' .usd-rank-common [data-card-id]')].map((b) => b.dataset.cardId), sets = v[0].map(() => common.slice());
				t.querySelectorAll('.usd-rank-card').forEach((r) => [...r.querySelectorAll('td')].forEach((d, i) => { if (d.querySelector('.usd-rank-mark')) sets[i].push(r.querySelector('[data-card-id]').dataset.cardId); }));
				q('[data-usd-act="' + (kind === 'set' ? 'setpick-close' : 'outside-close') + '"]').click();
				return v[0].map((k, i) => [k, v[1][i], sets[i].sort().join()]);
			},
			/** 出口で計算する */
			async exit(kind, sort) {
				const { roster, sets } = UmaPc.bridge, seen = [];
				let st = null;
				await (kind === 'set' ? roster.ops.rankSets : sets.ops.rankOutside)({ sort, onUpdate: (x) => { st = x; seen.push(x.ranks.length); } }).finished;
				window.__rk.last = st;
				return { rows: st.ranks.map((e) => [e.values.kinds, e.values.pt, e.cardIds.slice().sort().join()]), seen, done: st.done, training: st.ranks.every((e, i) => e.values.training === null && e.rank === i + 1) };
			}
		};
	});
	const rk = (kind, sort) => page.evaluate(async ([k, s]) => ({ ui: await __rk.table(k, s), ex: await __rk.exit(k, s) }), [kind, sort]);
	for (const cond of ['空の編成', '育成ウマ娘とサポカとスキルのある編成']) {
		await page.evaluate(async (full) => {
			const { core, roster, sets } = UmaPc.bridge;
			sets.ops.selectSet(''); sets.ops.resetDraft();
			if (!full) return;
			const X = core.screen, ids = (p, n) => Array.from({ length: n }, (x, i) => p + String(i + 1).padStart(4, '0'));
			roster.ops.setUma(ids('uma-', 60).find((id) => X.findUma(id)));
			const cards = ids('card-', 300).filter((id) => X.findCard(id)), pick = [];
			for (const id of cards) { if (pick.length === 6) break; if (roster.ops.changeCards(pick.concat(id)) === '') pick.push(id); }
			
			await __rk.exit('factor', 'kinds');
			sets.ops.commitAddPlan('検査', { add: __rk.last.ranks[0].result.skills.slice(0, 5).map((x) => x.skillId) });
			window.__rk.added = sets.getCurrent().set.skillIds.length;
			core.outside.setOptions({ count: 5 });
		}, cond !== '空の編成');
		if (cond !== '空の編成') check(await page.evaluate(() => __rk.added === 5 && UmaPc.bridge.roster.getRoster().cardIds.filter(Boolean).length === 6 && !!UmaPc.bridge.roster.getRoster().umaId), '順位表：試す編成に、育成ウマ娘・サポカ6枚・スキル5つが入っている');
		for (const sort of ['kinds', 'pt']) for (const kind of ['set', 'factor']) {
			const x = await rk(kind, sort), name = '順位表：' + (kind === 'set' ? 'オススメの組' : '因子周回') + '・' + (sort === 'pt' ? 'Pt順' : '種類数順') + '・' + cond;
			check(x.ui.length === 5 && same(x.ui, x.ex.rows), name + 'が、今の画面の表と同じ', x);
			check(same(x.ex.seen, [1, 2, 3, 4, 5]) && x.ex.done && x.ex.training, name + '：1組ずつ届く', x.ex);
		}
	}
	const cx = await page.evaluate(async () => {
		const { roster, sets } = UmaPc.bridge, out = [];
		for (const f of [roster.ops.rankSets, sets.ops.rankOutside]) {
			let n = 0;
			const h = f({ onUpdate: () => { n++; if (n === 2) h.cancel(); } });
			await h.finished; await new Promise((r) => setTimeout(r, 300)); out.push(n);
			let m = 0; const g = f({ onUpdate: () => { m++; } }); g.cancel(); await g.finished; out.push(m);
		}
		return out;
	});
	check(same(cx, [2, 0, 2, 0]), '順位表：取りやめると、それからは届かない', cx);
	const ap = await page.evaluate(async () => {
		const { core, roster, sets } = UmaPc.bridge, out = {}, now = () => { const r = roster.getRoster(); return JSON.stringify([r.cardIds, Object.entries(r.eventChoices || {}).sort()]); };
		sets.ops.resetDraft();
		await __rk.exit('set', 'kinds');
		const e = __rk.last.ranks[1], before = now(), n0 = core.undoCount();
		out.ok = [roster.ops.applySet(e), core.undoCount() - n0, roster.getRoster().cardIds.slice().sort().join() === e.cardIds.slice().sort().join()];
		const choices = roster.getRoster().eventChoices || {}, key = Object.keys(choices).sort()[0], after = now();
		out.choices = Object.keys(choices).length;
		const taken = new Set(core.screen.visiblePartOf(roster.getRoster(), core.screen.rosterSkillResultOf(roster.getRoster())).takenIds);
		out.kinds = [core.countSkillKinds(e.result.skills.concat(e.result.golds).map((s) => s.skillId).filter((id) => taken.has(id))), e.values.kinds];
		out.back = [core.performUndo(), now() === before];
		roster.ops.applySet(e); out.again = now() === after;
		if (key) {
			const mine = choices[key] === 0 ? 1 : 0;
			roster.ops.setEventChoice(key, mine); out.set = (roster.getRoster().eventChoices || {})[key] === mine;
			roster.ops.applySet(e); out.mine = (roster.getRoster().eventChoices || {})[key] === mine;
		}
		out.bad = [roster.ops.applySet(null), roster.ops.applySet({ result: { ok: false } })];
		return out;
	});
	check(same(ap.ok, [true, 1, true]) && ap.choices > 0 && ap.again, 'オススメの組：サポカと選択肢が入り、「元に戻す」は1回ぶん', ap);
	check(ap.kinds[0] === ap.kinds[1], 'オススメの組：入れたあとに①で得られる数が、順位表と同じ', ap.kinds);
	check(same(ap.back, [true, true]), 'オススメの組：元に戻すと、サポカも選択肢も戻る', ap.back);
	check(ap.set && ap.mine, 'オススメの組：選んであった選択肢は変えない', ap);
	check(same(ap.bad, [false, false]), 'オススメの組：結果の無いものは入れない', ap.bad);
	const af = await page.evaluate(async () => {
		const { core, sets } = UmaPc.bridge, O = core.outside, out = {}, now = () => JSON.stringify([sets.getCurrent().set.skillIds || [], O.getOptions().cards]);
		await __rk.exit('factor', 'kinds');
		const e = __rk.last.ranks[2], before = now(), ids = sets.ops.selectOutsideRank(e, __rk.last.none);
		out.held = O.heldProblem().result === e.result;
		out.ids = [ids.length, e.result.skills.filter((s) => !s.added).length];
		out.added = sets.ops.addOutsideRank(e, ids).length;
		out.cards = O.getOptions().cards.slice().sort().join() === e.cardIds.slice().sort().join();
		out.back = [core.performUndo(), now() === before];
		out.pins = [sets.ops.pinsSurvive({ count: 4 })];
		O.setOptions({ skillPins: [ids[0]] }); out.pins.push(sets.ops.pinsSurvive({ count: 5 })); O.setOptions({ skillPins: [] });
		return out;
	});
	check(af.held && af.ids[0] > 0 && af.ids[0] === af.ids[1] && af.added === af.ids[0] && af.cards, '因子周回の順位：選んだ組のスキルとカードが入る', af);
	check(same(af.back, [true, true]), '因子周回の順位：元に戻すと1回で戻る', af.back);
	check(same(af.pins, [true, true]), '因子周回の順位：ピンが残るかを聞ける', af.pins);

	// 左の帯の、ページだけのボタン（rail）
	await page.evaluate(() => { const S = UmaPc.shells.pc; window.__hit = []; window.__rail = (o) => S.rail([{ id: 'still', icon: 'camera', label: '静止画', title: '静止画を取り込む', onClick: () => __hit.push('still') }, Object.assign({ id: 'video', icon: 'movie', label: '動画', mark: 'β', title: '動画を取り込む（βテスト）', onClick: () => __hit.push('video') }, o)]); });
	const railNow = () => page.evaluate(() => { const S = UmaPc.shells.pc, q = (s) => S.root.querySelector(s), r = (e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }; return { hidden: q('#rail').hidden, btn: [...S.root.querySelectorAll('#rail button')].map(r), hr: q('#rail hr') && r(q('#rail hr')), deck: r(q('.u-rail a:nth-of-type(3)')), news: r(q('[data-pc=news]')) }; });
	const own = await page.evaluate(() => { const S = UmaPc.shells.pc, ids = [...S.root.querySelectorAll('#rail button')].map((b) => b.dataset.id); S.rail([]); return ids; });
	check(same(own, ['still', 'video']), '左の帯：UmaStar は「静止画」「動画」を足している', own);
	const r0 = await railNow();
	check(r0.hidden && r0.btn.length === 0, '左の帯：空なら何も出ない', r0);
	await page.evaluate(() => __rail());
	const r1 = await railNow(), end = r1.deck[1] + r1.deck[3];
	check(same(r1.btn, [[2, end + 13, 52, 50], [2, end + 65, 52, 50]]) && same(r1.hr, [8, end + 6, 40, 1]) && same(r1.news, r0.news), '左の帯：Deck の下に線とボタンが並び、お知らせ・明暗は動かない', r1);
	const railBtn = (id) => page.locator('#pc-root').locator('#rail [data-id=' + id + ']');
	await railBtn('still').click();
	await railBtn('still').focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.keyboard.press('Space');
	check(same(await page.evaluate(() => __hit), ['still', 'still', 'video']), '左の帯：押す・Enter・Tab で次へ移って Space で動く', await page.evaluate(() => __hit));
	await page.evaluate(() => __rail({ on: true }));
	const r2 = await page.evaluate(() => { const S = UmaPc.shells.pc; return [S.root.querySelectorAll('#rail button').length, S.root.querySelectorAll('#rail hr').length, S.root.activeElement.dataset.id, S.root.activeElement.getAttribute('aria-pressed'), S.root.activeElement.getAttribute('aria-label')]; });
	check(same(r2, [2, 1, 'video', 'true', '動画を取り込む（βテスト）']), '左の帯：もう一度呼ぶと入れ替わり、キーボードの位置が残る', r2);
	await page.evaluate(() => { __hit.length = 0; __rail({ disabled: true }); });
	await railBtn('video').click({ force: true });
	check((await page.evaluate(() => __hit.length)) === 0, '左の帯：disabled は押しても動かない');
	await page.evaluate(() => UmaPc.shells.pc.rail([]));
	check(same(await railNow(), r0), '左の帯：[] で消える');
	await page.evaluate(() => __rail());
	await page.locator('#pc-root').locator('.u-rail a', { hasText: 'UmaExam' }).click();
	await page.waitForFunction(() => window.UmaPc && UmaPc.page === 'exam' && UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('#rail'), null, { timeout: 30000 });
	check(await page.evaluate(() => UmaPc.shell.root.querySelector('#rail').hidden), '左の帯：ツールを切り替えると消える');
	check(errors.length === 0, 'エラー0', errors);
	await ctx.close();
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
