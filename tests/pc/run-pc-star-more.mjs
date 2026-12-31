// UmaStar の部品の出口のうち、進化・選択肢しだいのスキル・内訳・条件で検索・スクショで追加・読み替え辞書・色を付ける、の検査。使い方: node tests/pc/run-pc-star-more.mjs [画像を置くフォルダ]
// 中身は、隠れている今の画面の小窓と比べる。test:visual と同じロックを取る（同時に1本だけ）。
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../visual/lib/serve.mjs';
import { acquireLock, describeHolder } from '../visual/lib/lock.mjs';
import { withEventScenarioFirst } from '../visual/lib/scenario-doc.mjs';
import { closeNews } from './lib/news.mjs';

const SCENARIO = JSON.stringify(withEventScenarioFirst(JSON.parse(fs.readFileSync(new URL('../../data/scenario-event-skills.json', import.meta.url), 'utf8'))));   // 進化の候補が3つになるシナリオ

const lock = acquireLock('tests/pc/run-pc-star-more.mjs');
if (!lock.ok) { console.error('ほかの画面の検査が動いています: ' + describeHolder(lock.holder)); process.exit(2); }
const shots = process.argv[2] || '';
let ok = 0, ng = 0;
const check = (c, name, detail) => { if (c === true) { ok++; console.log('[OK] ' + name); } else { ng++; console.log('[NG] ' + name + (detail === undefined ? '' : ' … ' + JSON.stringify(detail))); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const server = await startServer();
const browser = await chromium.launch();
const open = async (w, h) => {
	const ctx = await browser.newContext({ viewport: { width: w, height: h } });
	await ctx.addInitScript(() => { for (const k of ['pc', 'sp']) localStorage.setItem('uma-' + k + ':trial', 'on'); });
	const page = await ctx.newPage(), errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.route('**/data/scenario-event-skills.json*', (r) => r.fulfill({ contentType: 'application/json', body: SCENARIO }));
	await page.goto(server.base + '/special.html', { waitUntil: 'load' });
	await page.waitForFunction(() => window.UmaPc && UmaPc.bridge && UmaPc.shell.root, null, { timeout: 60000 });
	await page.evaluate(() => UmaPc.bridge.ready());
	await closeNews(page);
	return { ctx, page, errors };
};
try {
	const { ctx, page, errors } = await open(1440, 900);
	// シナリオの進化の候補が3つになる編成
	await page.evaluate(async () => {
		const { roster, core } = UmaPc.bridge, ro = roster.ops;
		await Promise.all([core.screen.loadSkillPtData(), core.screen.loadSkillEvolutions(), core.screen.loadSkillDescriptions(), core.loadScenarioEvents()]);
		ro.setUma('uma-0009');
		ro.changeCards(['card-0546', 'card-0543', 'card-0295', 'card-0499', 'card-0427', 'card-0518']);
		core.outside.setRace(core.getUpcomingRaces().find((r) => Object.values(r).includes('race-0001')) || core.getUpcomingRaces()[0]);
		ro.setFilter('style', 'sashi');
		window.__old = (act) => { document.querySelector('[data-usd-act="' + act + '"]').click(); const p = document.querySelector('.usd-info-pop'); return p; };
	});

	// 進化
	const evo = await page.evaluate(() => {
		const { roster, core } = UmaPc.bridge, ro = roster.ops, out = {}, saved = () => JSON.stringify([roster.getRoster().evolutionChoices || null, core.undoCount()]);
		const v = ro.evoView(), b = v.b.entries;
		out.first = [v.alert, v.b.picked, v.b.limit, b.map((e) => [e.on, e.off, e.reason])];
		const s0 = saved();
		out.third = [ro.evoSetChoices({ [b[2].baseId]: b[2].id }, { undo: true }), saved() === s0];
		out.seen = [ro.markEvoSeen(), ro.evoView().alert, ro.markEvoSeen()];
		out.swap = [ro.evoSetChoices({ [b[0].baseId]: 'none' }, { undo: true }), ro.evoSetChoices({ [b[2].baseId]: b[2].id }, { undo: true })];
		const ch = roster.getRoster().evolutionChoices;
		out.keys = b.map((e) => ch[e.baseId] === 'none' ? 0 : 1);
		out.off = ro.evoView().b.entries.map((e) => e.off);
		document.querySelector('[data-usd-act="evo-open"]').click();
		const tab = Array.from(document.querySelectorAll('.usd-info-pop button')).find((x) => /シナリオ/.test(x.textContent));
		if (tab) tab.click();
		out.old = Array.from(document.querySelectorAll('[data-usd-el="evo-brow"]')).map((x) => [x.dataset.baseId, x.querySelector('input').checked, x.querySelector('input').disabled]);
		out.now = ro.evoView().b.entries.map((e) => [e.baseId, e.on, e.off]);
		out.band = [document.querySelector('[data-usd-el="evo-btn"]').textContent.replace(/\D+/g, ' ').trim(), ro.evoView().picked + ' ' + ro.evoView().max];
		document.querySelector('[data-usd-el="evo-close"]').click();
		out.back = [core.performUndo(), core.performUndo(), saved() === s0];
		return out;
	});
	check(same(evo.first, [true, 2, 2, [[true, false, ''], [true, false, ''], [false, true, '2つ選択済みのため選べません']]]), '進化：確認が必要・上限・選べない理由', evo.first);
	check(same(evo.third, [false, true]), '進化：シナリオの3つ目は書かない（元に戻すも増えない）', evo.third);
	check(same(evo.seen, [true, false, false]), '進化：見せたら「確認が必要」が消える', evo.seen);
	check(same(evo.swap, [true, true]) && same(evo.keys, [0, 1, 1]) && same(evo.off, [true, false, false]), '進化：1つ外せば、別の1つを選べる。候補すべてのキーを書く', evo);
	check(evo.old.length === 3 && same(evo.old, evo.now) && evo.band[0] === evo.band[1], '進化：今の画面の小窓と同じ', evo);
	check(same(evo.back, [true, true, true]), '進化：1回ずつ元に戻る', evo.back);

	// 衣装の進化の、選べない進化先と理由
	const evoA = await page.evaluate(() => {
		const { roster, core } = UmaPc.bridge, ro = roster.ops, out = { all: 0, ng: null, wrong: [] };
		const umas = Object.values(core.getTrainingSources()).filter(Boolean).map((v) => v.entries || []).find((v) => v[0] && core.screen.findUma(v[0].id));
		for (const style of ['nige', 'oikomi']) for (const u of umas.slice(0, 40)) {
			ro.setUma(u.id); ro.setFilter('style', style);
			const v = ro.evoView();
			document.querySelector('[data-usd-act="evo-open"]').click();
			const old = Array.from(document.querySelectorAll('[data-usd-el="evo-target"]')).map((x) => [x.dataset.evoValue, x.querySelector('input').checked, x.querySelector('input').disabled, Array.from(x.querySelectorAll('.usd-evo-sub [data-usd-el="evo-ng"]')).map((m) => m.textContent).join()]);
			const close = document.querySelector('[data-usd-el="evo-close"]'); if (close) close.click();
			const now = v.a.flatMap((e) => e.targets.map((t) => [t.id, t.on, t.off, t.marks ? t.marks.lineRanges.map((r) => t.line.slice(r[0], r[1])).join() : '']));
			if (old.length) { out.all++; if (JSON.stringify(old) !== JSON.stringify(now)) out.wrong.push([u.id, old, now]); }
			const x = v.a.flatMap((e) => e.targets.filter((t) => t.off).map((t) => [e.baseId, t.id]))[0];
			if (x && !out.ng) { const s = JSON.stringify(roster.getRoster()); out.ng = [ro.evoSetChoices({ [x[0]]: x[1] }), JSON.stringify(roster.getRoster()) === s]; }
		}
		return out;
	});
	check(evoA.all > 10 && evoA.wrong.length === 0, '進化：衣装の進化先の、選択・選べない印・合わない語が今の小窓と同じ', [evoA.all, evoA.wrong[0]]);
	check(same(evoA.ng, [false, true]), '進化：選べない進化先は書かない', evoA.ng);

	// 未確認・選択肢しだいのスキル・内訳
	const ev = await page.evaluate(() => {
		const { roster, core } = UmaPc.bridge, ro = roster.ops, out = {}, S = core.screen;
		const umas = Object.values(core.getTrainingSources()).filter(Boolean).map((v) => v.entries || []).find((v) => v[0] && S.findUma(v[0].id));
		ro.setFilter('style', '');
		const r0 = roster.getRoster();
		const u = umas.find((x) => S.rosterSkillResultOf(Object.assign({}, r0, { umaId: x.id, acquireSeen: '', acquirePicks: {} })).acquireEvents.some((e) => e.unseen));
		ro.setUma(u.id);
		const key = S.rosterSkillResultOf(roster.getRoster()).members.find((m) => m.kind === 'uma').key;
		const a = ro.memberInfo(key).unsel, n = core.undoCount();
		out.seen = [a > 0, ro.markAcquireSeen(), ro.memberInfo(key).unsel < a, ro.markAcquireSeen(), core.undoCount() === n, ro.memberInfo('nai')];
		// 選択肢を「未選択」に戻す・自動の札
		const res = () => S.rosterSkillResultOf(roster.getRoster());
		const e = res().events.find((x) => x.choices.length > 1 && x.chosen !== x.choices[1].index);
		ro.setEventChoice(e.eventKey, e.choices[1].index); const c1 = res().events.find((x) => x.eventKey === e.eventKey).chosen;
		ro.setEventChoice(e.eventKey, null); const c2 = res().events.find((x) => x.eventKey === e.eventKey);
		out.pick = [c1 === e.choices[1].index, c2.chosen === e.chosen && c2.auto === e.auto];
		out.auto = res().events.some((x) => x.auto);
		// 表の△の行（Pt の参考値）と比べる
		const un = ro.unsureSkills();
		out.un = un.length;
		out.title = un.every((x) => x.from.length > 0 && x.from.every((f) => f.memberKey && f.title && f.labels.length > 0));
		out.bad = un.filter((x) => !x.from.every((f) => f.memberKey && f.title && f.labels.length > 0)).slice(0, 2);
		const cells = Array.from(document.querySelectorAll('[data-usd-el="pt-ref"]')).map((x) => x.textContent).sort();
		out.pt = [cells, un.map((x) => (x.base === null ? 'Pt 未収録' : x.base === 0 ? 'Pt 不要' : x.pt + ' Pt')).sort()];
		const p = __old('pt-help');
		out.sum = [Array.from(p.querySelectorAll('p[data-usd-el^="info-"]')).map((x) => x.textContent), ro.ptBreakdown().lines, Array.isArray(ro.ptBreakdown().unknownLevelSkillIds)];
		__old('pt-help');
		return out;
	});
	check(same(ev.seen, [true, true, true, false, true, null]), 'イベント：見せたら、条件つきのイベントの未確認が消える', ev.seen);
	check(same(ev.pick, [true, true]), 'イベント：null で未選択（自動）に戻る', ev.pick);
	check(ev.un > 0 && ev.title, '選択肢しだいのスキル：持ち主・イベント・選択肢が分かる', [ev.un, ev.bad]);
	check(same(ev.pt[0], ev.pt[1]), '選択肢しだいのスキル：Pt が今の表と同じ', ev.pt);
	check(ev.sum[0].length >= 2 && same(ev.sum[0], ev.sum[1]) && ev.sum[2], '本育成の合計の内訳：今の小窓と同じ文', ev.sum);

	// 条件で検索
	const se = await page.evaluate(async () => {
		const { sets, core } = UmaPc.bridge, ops = sets.ops, s = ops.search, out = {}, ids = () => sets.getCurrent().set.skillIds.slice();
		await s.open();
		const v0 = s.view(), ax = v0.axes.find((a) => a.key === 'style') || v0.axes[0];
		out.axes = v0.axes.map((a) => a.options.length > 0 && !!a.label && !!a.hint).every(Boolean) && v0.axes.some((a) => a.distance);
		out.bad = [s.set('nai', 'x', true), s.set(ax.key, 'nai', true)];
		s.set(ax.key, ax.options[0].value, true);
		s.setDistance('9999'); out.dist = s.view().axes.find((a) => a.distance).distance;
		s.setDistance('２４００ｍ'); out.dist2 = s.view().axes.find((a) => a.distance).distance.state;
		if (s.view().low) s.setLow(true);
		const v = s.view();
		out.fewer = v.rows.length < v0.rows.length && v.count > 1; out.low = v.low; out.pos = v.position;
		// 今の小窓（除外は既定に戻るので、同じにしてから比べる）
		document.querySelector('[data-usd-act="entry-search"]').click();
		document.querySelector('[data-usd-act="editor-pick"]').click();
		if (v.low) document.querySelector('[data-usd-act="picker-low-effect"]').click();
		const box = document.querySelector('[data-usd-el="results"]');
		out.old = Array.from(box.querySelectorAll('.usd-row')).map((x) => [x.querySelector('input').value, (x.querySelector('[data-usd-el="excluded-reason"]') || { textContent: '' }).textContent]);
		out.now = v.rows.map((x) => [x.id, x.blocked]);
		out.count = [document.querySelector('[data-usd-el="result-count"]').textContent, v.count + '種'];
		document.querySelector('[data-usd-act="picker-close"]').click();
		// 足す
		const pick = v.rows.filter((x) => !x.blocked).slice(0, 3).map((x) => x.id), no = v.rows.find((x) => x.blocked), before = ids();
		const add = ops.addFound('filter', pick.concat(no ? no.id : [], 'nai', pick[0]));
		out.add = [add.length, ids().length - before.length, UmaPc.shell.root.querySelector('#toast').textContent, s.view().rows.some((x) => pick.includes(x.id)), ops.blockedReasonOf(pick[0]), no ? ops.blockedReasonOf(no.id, 'filter') === no.blocked : true];
		out.undo = [core.performUndo(), JSON.stringify(ids()) === JSON.stringify(before)];
		ops.addFound('ocr', pick); out.ocr = UmaPc.shell.root.querySelector('#toast').textContent;
		const p = __old('pt-need-help');
		out.total = [Array.from(p.querySelectorAll('p[data-usd-el^="pt-need-"]')).map((x) => x.textContent), ops.ptBreakdown()];
		__old('pt-need-help');
		// ①で得るスキルの前段を②に入れると、Pt がマイナスの行ができる
		ops.addFound('search', core.getMasterSkills().map((x) => x.id));
		const btns = Array.from(document.querySelectorAll('[data-usd-act="factor-overlap-info"]')).map((x) => x.dataset.skillId);
		out.over = [btns.length, btns.every((id) => {
			document.querySelector('[data-usd-act="factor-overlap-info"][data-skill-id="' + id + '"]').click();
			const a = Array.from(document.querySelectorAll('.usd-info-pop [data-usd-el="overlap-info"] p')).map((x) => x.textContent), b = ops.overlapInfo(id);
			return a.length > 2 && !!b && JSON.stringify(a) === JSON.stringify(b.map((x) => x.text));
		}), ops.overlapInfo('nai')];
		core.performUndo();
		s.set('style', 'nige', true); await s.open();
		const all = (on) => { s.setPosition(on); return s.view(); }, on = s.view(), off = all(false);
		out.posn = [!!on.position && on.position.on, off.rows.length > on.rows.length, on.rows.some((x) => core.screen.isPositionSkill(x.id)), off.rows.some((x) => core.screen.isPositionSkill(x.id))];
		s.clear(); const v9 = s.view(); out.clear = v9.axes.every((a) => a.picked === 0) && v9.axes.find((a) => a.distance).distance.text === '';
		return out;
	});
	check(se.axes && same(se.bad, [false, false]), '条件で検索：軸と選択肢が取れる・無いものは変えない', se.bad);
	check(se.dist.state === 'noRace' && /ありません/.test(se.dist.message) && se.dist2 === 'ok', '条件で検索：目標の距離とエラーの文', [se.dist, se.dist2]);
	check(se.fewer && se.old.length > 0 && same(se.old, se.now) && se.count[0] === se.count[1], '条件で検索：並び・選べない理由・種類の数が今の小窓と同じ', [se.old.length, se.now.length, se.count, se.old.slice(0, 3), se.now.slice(0, 3)]);
	check(se.add[0] === 3 && se.add[1] === 3 && /^条件で検索 3種を追加しました/.test(se.add[2]) && se.add[3] === false && se.add[4] === '追加済み' && se.add[5], '条件で検索：まとめて足す（選べないものは除く）', se.add);
	check(same(se.undo, [true, true]) && /^スクショで追加 3種/.test(se.ocr), '条件で検索：1回で元に戻る・スクショの知らせの名前', [se.undo, se.ocr]);
	check(se.total[0].length === 2 && same(se.total[0], se.total[1]), '②の合計の内訳：今の小窓と同じ文', se.total);
	check(se.over[0] > 0 && se.over[1] && se.over[2] === null, '②のマイナスの Pt の説明：今の小窓と同じ文', se.over);
	check(same(se.posn, [true, true, false, true]), '条件で検索：逃げのとき「中団・後方除外」がはじめから入り、位置の条件のスキルが外れる', se.posn);
	check(se.clear, '条件で検索：全部解除');

	// スクショで追加（読み取りの結果は作り物）・読み替え辞書
	const sc = await page.evaluate(async () => {
		const { screenshots: S, dictionary: D } = UmaPc.bridge, out = {}, png = 'data:image/png;base64,iVBORw0KGgo=';
		const merged = { white: { accepted: 2 }, gold: { kinds: 1 }, rows: [{ raw: 'あ', kind: 'review', matchedId: null, candidates: [], panelImage: png }], perImage: [{ name: 'a.png', quality: { ok: true }, kindCounts: { lavender: 0, gold: 0, unknown: 0 } }], unreadableRows: [{ panelImage: png }] };
		const run = SkillsetOcr.runSkillsetOcr, make = Tesseract.createWorker;
		window.SkillsetOcr = Object.assign({}, SkillsetOcr, { runSkillsetOcr: async (f, o) => { out.busy = S.busy; o.onProgress('card', { index: 0, total: f.length, done: 1, cards: 4 }); if (out.fail) throw new Error('検査'); return merged; } });
		Tesseract.createWorker = async () => ({ loadLanguage: async () => {}, initialize: async () => {}, terminate: async () => { out.ended = (out.ended || 0) + 1; } });
		const f = [new File(['x'], 'a.png', { type: 'image/png' })], texts = [];
		out.none = await S.read([]);
		out.r = await S.read(f, (t) => texts.push(t)); out.texts = texts;
		// 新しい画面が出ているあいだは結果の小窓が右の欄に置き換わるので、今の画面の文を読むときだけ止める
		const active = UmaPc.isActive; UmaPc.isActive = () => false;
		showSkillsetScreenshotResult(merged);
		out.old = [document.getElementById('deck-ocr-warn-content').textContent, document.querySelector('[data-usd-el="paste-summary"]').textContent];
		document.querySelector('[data-usd-act="picker-close"]').click(); UmaPc.isActive = active;
		const err = console.error; console.error = () => {};
		out.fail = true; out.bad = await S.read(f, () => {});
		console.error = err; out.after = S.busy; out.guide = (await fetch(S.guideImage)).ok;
		SkillsetOcr.runSkillsetOcr = run; Tesseract.createWorker = make;
		D.set('急隆下 = 急降下\nこわれた行'); out.dict = [D.count, D.warn, /形式が正しくない行が1件/.test(D.status), localStorage.getItem('uma-special-ocr-dict') === D.text];
		D.set(''); out.dict0 = [D.count, D.status, localStorage.getItem('uma-special-ocr-dict')];
		return out;
	});
	check(sc.none === null && sc.busy === true && sc.after === false && sc.ended === 2 && sc.guide, 'スクショで追加：読んでいるあいだの印・終わり・見本の画像', sc);
	check(same(sc.texts, ['OCRエンジンを初期化中…', '読み取り中… 1／1枚（スキルパネル 1／4）']), 'スクショで追加：進み具合の文', sc.texts);
	check(sc.r.error === '' && sc.r.rows.length === 1 && sc.r.unreadable.length === 1 && sc.r.notes.join('\n\n') === sc.old[0] && sc.r.summary === sc.old[1], 'スクショで追加：知らせと要約が今の画面と同じ文', [sc.r, sc.old]);
	check(/失敗しました/.test(sc.bad.error) && sc.bad.rows.length === 0, 'スクショで追加：失敗の文', sc.bad);
	check(same(sc.dict, [1, true, true, true]) && same(sc.dict0, [0, '', '']), '読み替え辞書：入れる・知らせ・保存・空にする', [sc.dict, sc.dict0]);
	check(errors.length === 0, 'エラー0', errors);
	await ctx.close();

	// 色を付ける画面（素材は test-images。無ければ飛ばす）
	if (!fs.existsSync(new URL('../../test-images/2026-09-15_3/2026-09-15_3_01.png', import.meta.url))) console.log('（素材が無いので、色を付ける画面は見ていない）');
	else for (const [w, h] of [[1440, 900], [390, 844]]) {
		const o = await open(w, h), p = o.page, N = `色を付ける ${w}：`;
		p.setDefaultTimeout(120000);
		await p.evaluate(async () => {
			const files = [];
			for (const n of [1, 2]) files.push(new File([await (await fetch('/test-images/2026-09-15_3/2026-09-15_3_0' + n + '.png')).blob()], n + '.png', { type: 'image/png' }));
			addPersonFiles(0, files);
		});
		await p.waitForTimeout(2500);
		await p.evaluate(() => runImageStitching({ quiet: true }));
		await p.waitForSelector('#stitch-result-content a[data-stitch-dl]', { state: 'attached' });
		check(await p.evaluate(() => UmaPc.bridge.openStitchColor(1)) === false, N + '無いセットは開かない');
		const before = await p.evaluate(() => document.querySelector('#stitch-result-content img').src);
		check(await p.evaluate(() => { /* 帯のボタンは読み取りの状態で作り直されるので、消えない物を置いて見る */ const b = document.createElement('button'); UmaPc.shell.root.append(b); b.focus(); window.__back = UmaPc.shell.root.activeElement; return UmaPc.bridge.openStitchColor(0); }) === true, N + '開く');
		await p.waitForFunction(() => UmaManualColor.current() && !UmaManualColor.current().busy() && !UmaManualColor.current().reading());
		if (await p.evaluate(() => UmaManualColor.current().asking())) await p.keyboard.press('Escape');
		const box = await p.evaluate(() => { const m = document.querySelector('body > .mc'), r = m.getBoundingClientRect(), c = m.querySelector('canvas').getBoundingClientRect(); return { r: [r.x, r.y, r.width, r.height], top: m.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2)), c: c.width > 100, focus: m.contains(document.activeElement) }; });
		check(same(box.r, [0, 0, w, h]) && box.top && box.c && box.focus, N + '枠の上に、画面いっぱいに出る', box);
		await p.evaluate(() => { const m = document.querySelector('.mc'), c = m.querySelector('canvas'), r = c.getBoundingClientRect(), b = UmaManualColor.current().boxes[0], k = r.width / c.width; c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.x + (b.x0 + b.x1) / 2 * k, clientY: r.y + (b.y0 + b.y1) / 2 * k })); });
		await p.waitForTimeout(400);
		await p.waitForFunction(() => !UmaManualColor.current().busy());
		if (shots) await p.screenshot({ path: `${shots}/color-${w}.png` });
		await p.keyboard.press('Escape');
		await p.waitForFunction(() => !UmaManualColor.isOpen());
		await p.waitForTimeout(400);
		const after = await p.evaluate(() => [document.querySelector('#stitch-result-content img').src, !!document.querySelector('.mc'), UmaPc.shell.root.activeElement === window.__back]);
		check(after[0] !== before && !after[1] && after[2], N + 'Esc で閉じると、結合画像が差し替わり、元のボタンへ戻る', [after[0] !== before, after[1], after[2]]);
		check(o.errors.length === 0, N + 'エラー0', o.errors);
		await o.ctx.close();
	}
} catch (e) { check(false, '最後まで動く', e.stack); }
await browser.close();
await server.close();
lock.release();
console.log(`${ok} OK / ${ng} NG`);
console.log(ng === 0 ? '総合: OK' : '総合: NG');
process.exitCode = ng === 0 ? 0 : 1;
