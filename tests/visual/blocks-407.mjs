// T407 の検査（UmaExam のレース因子）。画像は使わず、読めた行を作り物で渡す。
//  (2) 「レース因子」「その他因子」のチェック: 場所・保存と復元・前に保存した設定で開く（分ける前のチェックは両方に引き継ぐ）・スキルの件数とコピーに混ざらない・一覧の小窓
//  (3) 照合結果の表: いちばん下に、誰かが持っている因子だけ。絞り込み・検索・列の出し入れ・コピー・Deck への受け渡し・照合の回数
//  (1) レース因子の「策略家」と読めた行を、1字違いの白スキル「戦略家」に数えない。本物の「戦略家」の行は今までどおり読む
// 壊して NG になることの確かめ: 環境変数 T407_BREAK=drop|rest|head|band を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register407() で呼ばれる（`npm run test:visual -- --only=T407`）。

import { reloadReady } from './lib/page-ready.mjs';
import { waitNoticeSettled } from './lib/notice.mjs';

const BREAKS = {
	drop: ['if (!raceRows.size) return lines;', 'return lines;'],
	rest: ['if (!l || !l.rowKey || taken.has(l.rowKey)) return;\r\n\t\t\t\tconst norm = normalizeText(RACE', 'if (!l || !l.rowKey) return;\r\n\t\t\t\tconst norm = normalizeText(RACE'],
	band: ["addRow(r.name, r.vals, ' race-row')", 'addRow(r.name, r.vals)'],
	head: ["currentFilter === 'not-found' ? [] : resultRaceRows", 'resultRaceRows']
};
const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const row = (k, stars, ...reads) => reads.map(([text, conf]) => ({ text, conf, rowKey: '0:' + k, stars, starsReliable: true }));

export async function register407({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const open = async (width = 1280, height = 900) => {
		const sp = await openPage(browser, base, 'exam.html', { width, height }, EMPTY);
		const br = BREAKS[process.env.T407_BREAK];
		if (br) {
			const body = fs.readFileSync(path.join(REPO_ROOT, 'exam.html'), 'utf8');
			if (!body.includes(br[0])) throw new Error('壊す所が無い: ' + br[0]);
			await sp.page.route('**/exam.html', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: body.replace(br[0], br[1]) }));
			await sp.page.goto(base + '/exam.html', { waitUntil: 'load' });
		}
		await sp.page.waitForFunction(() => typeof processImages === 'function' && skillList.length > 0);
		// 自動で開くお知らせの小窓は、押す前に閉じておく
		await waitNoticeSettled(sp.page);
		if (await sp.page.evaluate(() => uiNoticeOpen)) await sp.page.keyboard.press('Escape');
		await sp.page.waitForFunction(() => !uiNoticeOpen);
		return sp;
	};

	await block('T407(1) UmaExam: 「策略家」と読めた行を「戦略家」に数えない・本物の「戦略家」は今までどおり読む', async () => {
		const sp = await open();
		const CASES = {
			race: row(1, 2, ['策略家', 92], ['策略家', 88]),
			raceMixed: row(1, 2, ['策略家', 92], ['第略家', 80]),
			raceLow: row(1, 2, ['策略家', 40], ['策賂家', 40]),
			skill: row(1, 3, ['戦略家', 92], ['戦略家', 90]),
			skillOff: row(1, 3, ['戦賂家', 90], ['戦略冢', 88]),
			skillWithRace: row(1, 3, ['策略家', 90], ['戦略家', 88])
		};
		const r = await sp.page.evaluate(async (cases) => {
			await loadMelopSheet(); await loadSkillDisplayOrder();
			// ゲーム内の並びで「戦略家」のすぐ上・すぐ下の行（並びでの拾い直しが「戦略家」を採れる形）を足した場合も見る
			const names = melopSheet.rows.filter((x) => x.id && skillOrderPosById.has(String(x.id))).sort((a, b) => skillOrderPosById.get(String(a.id)) - skillOrderPosById.get(String(b.id))).map((x) => x.name);
			const at = names.indexOf('戦略家');
			const side = (k, n) => [{ text: n, conf: 95, rowKey: '0:' + k, stars: 1, starsReliable: true }];
			const all = melopSheet.rows.filter((x) => !x.slot).map((x) => x.name);
			const run = Object.assign(captureRun(), { skillList: all, skillIndex: all.map((n) => ({ raw: n, norm: normalizeText(n) })) });
			const out = { at, sides: [names[at - 1], names[at + 1]] };
			for (const k of Object.keys(cases)) for (const withSides of [false, true]) {
				const lines = withSides ? [...side(0, names[at - 1]), ...cases[k], ...side(2, names[at + 1])] : cases[k];
				const before = JSON.stringify(lines);
				const full = matchMelopLines(lines, melopSheet), usual = judgeFactorLines(lines, run);
				addOrderPicksInScope(usual, lines, melopSheet, run, full);
				out[k + (withSides ? '+上下' : '')] = { usual: usual.detectedSkills.has('戦略家'), full: full.detectedSkills.has('戦略家'), stars: usual.skillStars['戦略家'], sides: withSides ? usual.detectedSkills.size : null, kept: JSON.stringify(lines) === before };
			}
			return out;
		}, CASES);
		assert(r.at > 0 && r.sides.every(Boolean), 'T407(1) 前提: 並びに「戦略家」と上下の行がある', r.sides);
		for (const s of ['', '+上下']) {
			for (const k of ['race', 'raceMixed', 'raceLow']) assert(!r[k + s].usual && !r[k + s].full, 'T407(1) ' + k + s + ' は「戦略家」に数えない', r[k + s]);
			for (const k of ['skill', 'skillOff', 'skillWithRace']) assert(r[k + s].usual && r[k + s].full && r[k + s].stars === 3, 'T407(1) ' + k + s + ' は「戦略家」★3 と読む', r[k + s]);
		}
		assert(r['race+上下'].sides === 2, 'T407(1) 上下の行の読みは変わらない', r['race+上下']);
		assert(Object.keys(r).filter((k) => r[k] && r[k].kept !== undefined).every((k) => r[k].kept), 'T407(1) 読んだ行そのものは書き換えない');
		assert(sp.errors.length === 0, 'T407(1) エラー0', sp.errors);
		await sp.ctx.close();
	});

	const counts = (page) => page.evaluate(() => ({
		skillList: skillList.length, registry: document.getElementById('registry-skill-count').parentElement.textContent,
		rows: document.querySelectorAll('#skill-registry-list > div').length, copy: document.getElementById('skill-copy-textarea').value,
		hint: document.getElementById('skill-copy-hint').textContent, deckName: handoffScopeName()
	}));

	for (const width of [360, 390, 1280]) {
		await block('T407(2) UmaExam ' + width + 'px: 「レース因子」「その他因子」は遺伝子の下の2行・初期はオフ・保存と復元・スキルの件数とコピーに混ざらない', async () => {
			const id = 'T407(2) ' + width + 'px';
			const sp = await open(width, width < 600 ? 844 : 900);
			const { page } = sp;
			await page.evaluate(() => selectStepTab(1));
			const read = () => page.evaluate(() => {
				const row = (x) => document.getElementById(x).closest('.uma-checkrow'), g = row('genes-all').getBoundingClientRect(), r = row('race-factors-all').getBoundingClientRect(), f = row('scenario-factors-all').getBoundingClientRect();
				const o = row('other-factors-all').getBoundingClientRect();
				const left = (x) => Math.round(document.getElementById(x).getBoundingClientRect().left);
				const chip = (x) => { const e = document.getElementById(x); return e.classList.contains('hidden') ? null : e.textContent.trim(); };
				const text = (x) => row(x + '-factors-all').querySelector('.uma-checkrow-label span').textContent + document.getElementById(x + '-factors-badge').textContent;
				return { next: row('genes-all').nextElementSibling === row('race-factors-all') && row('race-factors-all').nextElementSibling === row('other-factors-all'),
					h: [g.height, r.height, o.height].map(Math.round), gap: [g.top - f.bottom, r.top - g.bottom, o.top - r.bottom].map(Math.round),
					badgeLeft: [left('genes-badge'), left('race-factors-badge'), left('other-factors-badge')], text: [text('race'), text('other')].join('／'),
					checked: [document.getElementById('race-factors-all').checked, document.getElementById('other-factors-all').checked].join(), on: [raceFactorsOn, otherFactorsOn].join(),
					chip: [chip('badge-race-factors'), chip('badge-other-factors')].join('／'), tab: document.getElementById('step1-skill-badge').textContent,
					stored: [localStorage.getItem('uma-exam-race-factors'), localStorage.getItem('uma-exam-other-factors')].join(), side: document.documentElement.scrollWidth > document.documentElement.clientWidth };
			});
			const off = await read(), offCounts = await counts(page);
			assert(off.next && new Set(off.h).size === 1 && new Set(off.gap).size === 1 && new Set(off.badgeLeft).size === 1 && off.text === 'レース因子37種／その他因子45種', id + ' 遺伝子のすぐ下に、同じ高さ・同じ間・同じ列で並ぶ', off);
			assert(off.checked === 'false,false' && off.on === 'false,false' && off.chip === '／' && off.stored === ',' && off.tab === '137種', id + ' 初期はオフ', off);
			await page.click('label[for="race-factors-all"]');
			const raceOnly = await read();
			assert(raceOnly.on === 'true,false' && raceOnly.stored === '1,0' && raceOnly.chip === 'レース因子：37種／' && /調整/.test(raceOnly.tab), id + ' 片方だけオンにできる', raceOnly);
			await page.click('label[for="other-factors-all"]');
			const on = await read(), onCounts = await counts(page);
			assert(on.checked === 'true,true' && on.on === 'true,true' && on.stored === '1,1' && on.chip === 'レース因子：37種／その他因子：45種' && !on.side && /調整/.test(on.tab), id + ' 2つともオンになり、保存され、バッジが出る', on);
			assert(offCounts.skillList === 137 && JSON.stringify(onCounts) === JSON.stringify(offCounts), id + ' スキルの件数・一覧・スキル名のコピー・Deck に渡す名前は、オンでも変わらない', { on: onCounts.registry, off: offCounts.registry, hint: onCounts.hint });
			// 「?」の一覧
			await page.click('#race-list-btn');
			const list = await page.evaluate(() => { const b = document.getElementById('race-list-box'), r = b.getBoundingClientRect(); return { open: !b.hidden, title: document.getElementById('race-list-title').textContent.trim(), n: document.querySelectorAll('#race-list-names > li').length, first: document.querySelector('#race-list-names > li').textContent, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, checked: document.getElementById('race-factors-all').checked }; });
			assert(list.open && list.title === 'レース因子（37種）' && list.n === 37 && list.first === 'フェブラリーS' && list.top >= 0 && list.bottom <= list.vh && list.checked, id + ' 「?」で37種の一覧が画面の中に開く', list);
			await page.keyboard.press('Escape');
			assert(await page.evaluate(() => document.getElementById('race-list-box').hidden && document.getElementById('race-list-btn').getAttribute('aria-expanded') === 'false'), id + ' Esc で一覧が閉じる');
			await page.click('#other-list-btn');
			const other = await page.evaluate(() => ({ title: document.getElementById('race-list-title').textContent.trim(), n: document.querySelectorAll('#race-list-names > li').length, first: document.querySelector('#race-list-names > li').textContent }));
			assert(other.title === 'その他因子（45種）' && other.n === 45 && other.first === 'スピードの目覚め', id + ' その他因子の「?」で45種の一覧が開く', other);
			await page.keyboard.press('Escape');
			await reloadReady(page);
			assert((await read()).on === 'true,true', id + ' 開き直してもオンのまま');
			await page.evaluate(() => { setRaceFactorsOn(false); setOtherFactorsOn(false); });
			const back = await read();
			assert(back.checked === 'false,false' && back.stored === '0,0' && back.chip === '／' && back.tab === '137種', id + ' 外すとオフに戻る', back);
			// 分ける前の保存値（その他因子の保存値が無い）は、両方に引き継ぐ。あれば、そのまま
			for (const [race, otherValue, want] of [['1', null, 'true,true'], ['0', null, 'false,false'], ['0', '1', 'false,true'], ['1', '0', 'true,false']]) {
				await page.evaluate(({ race, otherValue }) => { localStorage.setItem('uma-exam-race-factors', race); if (otherValue === null) localStorage.removeItem('uma-exam-other-factors'); else localStorage.setItem('uma-exam-other-factors', otherValue); }, { race, otherValue });
				await reloadReady(page);
				const first = (await read()).on;
				await reloadReady(page);
				assert(first === want && (await read()).on === want, id + ' 保存値 ' + race + '／' + otherValue + ' で開くと ' + want, first);
			}
			// 前に保存した設定（レース因子の保存値が無い）で開く
			await page.evaluate(() => { localStorage.removeItem('uma-exam-race-factors'); localStorage.removeItem('uma-exam-other-factors'); localStorage.setItem('uma-exam-target-scope', 'expanded'); localStorage.setItem('uma-exam-scenario-factors', JSON.stringify(SCENARIO_INHERITANCE_FACTORS)); localStorage.setItem('uma-exam-genes', JSON.stringify(APTITUDE_GENES)); });
			await reloadReady(page);
			const old = await page.evaluate(() => ({ scope: targetScopeMode, f: selectedScenarioFactors.size, g: selectedGenes.size, race: raceFactorsOn || otherFactorsOn, n: skillList.length, total: 142 + SCENARIO_INHERITANCE_FACTORS.length + APTITUDE_GENES.length }));
			assert(old.scope === 'expanded' && old.f > 0 && old.g === 10 && !old.race && old.n === old.total, id + ' 前に保存した設定がそのまま開け、レース因子はオフ', old);
			assert(sp.errors.filter((m) => !/Failed to load resource|net::/.test(m)).length === 0, id + ' エラー0', sp.errors);
			await sp.ctx.close();
		});
	}

	await block('T407(3) UmaExam: 照合結果の表のいちばん下に、誰かが持っているレース因子だけを出す・ほかの結果は変わらない', async () => {
		const id = 'T407(3)';
		const sp = await open();
		const { page } = sp;
		// 人ごとの読めた行。親A・祖A1・親B の3人
		const LINES = {
			0: [...row(9, 3, ['右回り○', 95]), ...row(0, 2, ['日本ダービー', 95]), ...row(1, 3, ['連戦連勝', 90]), ...row(2, 1, ['二刀漂', 80]), ...row(3, 2, ['戦略家', 90], ['策略家', 88])],
			1: [...row(0, 1, ['連戦連勝', 90]), ...row(1, 2, ['奮闘', 92]), ...row(2, null, ['旅人', 90])],
			3: [...row(9, 2, ['直線コース○', 95]), ...row(0, 3, ['策略家', 90]), ...row(1, 2, ['有馬記念', 95])]
		};
		const run = (on, lines, other = on) => page.evaluate(async ({ on, lines, other }) => {
			window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }) }) };
			window.UmaOcrPool = null;
			readGreenFactor = async () => null;
			readMelopTopRow = async () => ({ found: false, file: null, blue: null, red: null, uniqueStars: null, extraLines: [] });
			processPersonImages = async (w, files, label) => ({ lines: JSON.parse(JSON.stringify(lines[PERSON_LABELS.indexOf(label)] || [])), skipped: [], warned: [], geometry: [null] });
			if (!window.__m) { const f = matchMelopLines; window.__m = 0; matchMelopLines = (...a) => { window.__m++; return f(...a); }; }
			window.__m = 0;
			setRaceFactorsOn(on);
			setOtherFactorsOn(other);
			setFilter('all');
			const file = new File(['x'], '1.png', { type: 'image/png' });
			const r = captureRun();
			r.files = r.files.map((_, i) => (lines[i] ? [file] : []));
			const ok = await processImages({ run: r });
			const dump = (x) => x && { names: [...x.detectedSkills].sort(), stars: x.skillStars };
			return { ok, calls: window.__m, copy: document.getElementById('copy-data').value, total: document.getElementById('stat-total').textContent, found: [1, 2, 4].map((n) => (document.getElementById('stat-found-' + n) || {}).textContent),
				usual: personResults.map(dump), all: personMelop.map((m) => m && dump(m.res)), melop: [0, 1, 2, 3].map((i) => melopPersonValues(i, melopSheet)), handoff: JSON.parse(localStorage.getItem('umaSkillDeck:ocrHandoff:exam')).persons, races: personRaces.map((m) => m && [...m]) };
		}, { on, lines, other });
		const table = () => page.evaluate(() => {
			const trs = [...document.querySelectorAll('#result-tbody tr')], h = trs.findIndex((t) => t.classList.contains('race-head'));
			const cells = (t) => [...t.children].map((c, i) => i === 0 || !c.querySelector('.hm-num') ? c.textContent.trim() : c.querySelector('.hm-num').textContent.trim());
			const heads = trs.filter((t) => t.classList.contains('race-head')).map((t) => t.textContent.trim());
			return { head: h === -1 ? null : heads.join(), skills: trs.filter((t) => !t.classList.contains('race-head') && !t.classList.contains('race-row')).length, races: trs.filter((t) => t.classList.contains('race-row')).map(cells), count: document.getElementById('filter-result-count').textContent, last: trs[trs.length - 1].textContent.trim() };
		});
		const off = await run(false, LINES), offTable = await table();
		const on = await run(true, LINES), onTable = await table();
		assert(off.ok && off.races.every((x) => x === null) && offTable.head === null && offTable.skills === 137, id + ' オフ: レース因子を調べず、表にも出さない', { races: off.races, offTable });
		const same = (k) => JSON.stringify(on[k]) === JSON.stringify(off[k]);
		assert(['copy', 'total', 'found', 'usual', 'all', 'melop', 'handoff', 'calls'].every(same), id + ' オンでも、★の数のコピー・件数・白スキルの結果・めろっぷ用の値・Deck への受け渡し・照合の回数は同じ', ['copy', 'total', 'found', 'usual', 'all', 'melop', 'handoff', 'calls'].filter((k) => !same(k)));
		assert(off.found.join() !== '0,0,0', id + ' 前提: 白スキルも読めている', off.found);
		assert(onTable.head === 'レース因子,スキル,その他因子' && onTable.skills === 137, id + ' 2つともオン: 137種の行の上に「レース因子」、下に「その他因子」の見出し', onTable);
		// 片方だけオン: その種類だけを読み、表に出す。ほかの結果は変わらない
		for (const [race, other, head, want] of [[true, false, 'レース因子,スキル', '日本ダービー,有馬記念'], [false, true, 'その他因子', '連戦連勝,旅人,策略家,二刀流']]) {
			const one = await run(race, LINES, other), t = await table();
			const read = [...new Set(one.races.flatMap((m) => (m || []).map((x) => x[0])))].sort().join();
			assert(t.head === head && t.races.map((r) => r[0]).join() === want && read === want.split(',').sort().join(), id + ' ' + head + 'だけオン: その種類だけを読んで出す', { t, read });
			assert(['copy', 'total', 'found', 'usual', 'all', 'melop', 'handoff', 'calls'].every((k) => JSON.stringify(one[k]) === JSON.stringify(off[k])), id + ' ' + head + 'だけオン: ほかの結果は、オフのときと同じ');
		}
		await run(true, LINES);
		const names = onTable.races.map((r) => r[0]);
		assert(names.join() === '日本ダービー,有馬記念,連戦連勝,旅人,策略家,二刀流', id + ' 誰かが持っている因子だけが、決めた順に並ぶ', onTable.races);
		const by = Object.fromEntries(onTable.races.map((r) => [r[0], r.slice(1)]));
		assert(by['連戦連勝'].join('|').startsWith('3|1|') && by['連戦連勝'][3] === '4' && by['二刀流'][0] === '1' && by['旅人'][1] === '?' && by['策略家'].slice(0, 3).join('|') === '||3', id + ' ★の数と合計・読めない★は「?」・「戦略家」に使った行は「策略家」に数えない', by);
		assert(onTable.count === '「すべて」に該当: 137種＋レース因子2種＋その他因子4種 / 全137種中', id + ' 件数は足し合わせずに並べて書く', onTable.count);
		await page.evaluate(() => setFilter('found'));
		const found = await table();
		assert(found.races.length === 6 && found.skills < 137, id + ' 「検出あり」でも出る', found.count);
		await page.evaluate(() => setFilter('not-found'));
		const notFound = await table();
		assert(notFound.head === null && notFound.skills > 0, id + ' 「全員未検出」では出さない', notFound.count);
		const search = async (q) => { await page.evaluate((q) => { setFilter('all'); document.getElementById('table-search').value = q; filterResults(); }, q); return table(); };
		const derby = await search('ダービー');
		assert(derby.races.length === 1 && derby.skills === 0 && derby.races[0][0] === '日本ダービー', id + ' 名前の検索が効く', derby);
		const none = await search('右回り');
		assert(none.head === null && none.skills > 0, id + ' 検索に当たる因子が無ければ見出しも出さない', none);
		await search('');
		await page.evaluate(() => toggleTableSet(1));
		const onlyA = await table();
		assert(onlyA.races.map((r) => r[0]).join() === '日本ダービー,連戦連勝,旅人,二刀流', id + ' 親Bセットの列を隠すと、親Bだけが持つ因子の行も隠れる', onlyA.races);
		await page.evaluate(() => toggleTableSet(1));
		// 読み取ったあとに切り替えると、もう一度 OCR をする知らせが出る。外すと行が消え、戻すと出る
		const note = () => page.evaluate(() => { filterResults(); const e = document.getElementById('result-stale-note'); return { hidden: !e.textContent.includes('①のスキルを変えました'), text: e.textContent, head: !!document.querySelector('.race-head') }; });
		await page.evaluate(() => setOtherFactorsOn(false));
		const n1 = await note();
		await page.evaluate(() => setOtherFactorsOn(true));
		const n2 = await note();
		assert(!n1.hidden && n1.head && n2.hidden && n2.head, id + ' 切り替えると「もう一度OCRをすると反映されます」が出て、戻すと消える', { n1, n2 });
		// 次の読み取りが失敗したら、前の結果のまま
		const bad = await run(true, { 0: [] });
		assert(bad.ok === false && (await table()).races.length === 6, id + ' 読み取りに失敗しても、前の表のレース因子は残る', bad.ok);
		assert(sp.errors.filter((m) => !/Failed to load resource|net::/.test(m)).length === 0, id + ' エラー0', sp.errors);
		await sp.ctx.close();
	});

	for (const width of [360, 390, 1280]) {
		await block('T407(5) UmaExam ' + width + 'px: 照合結果の表のレース因子は、帯・名前の地・灰の濃淡で見分けられ、字が読める・スキルの行は変わらない', async () => {
			const id = 'T407(5) ' + width + 'px';
			const sp = await open(width, width < 600 ? 844 : 900);
			const { page } = sp;
			const see = (on, theme) => page.evaluate(async ({ on, theme }) => {
				window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }) }) };
				window.UmaOcrPool = null;
				readGreenFactor = async () => null;
				readMelopTopRow = async () => ({ found: false, file: null, blue: null, red: null, uniqueStars: null, extraLines: [] });
				const names = ['右回り○', '左回り○', '東京レース場○', '中山レース場○', '日本ダービー', '有馬記念', '菊花賞', '旅人'];
				processPersonImages = async (w, files, label) => ({ lines: names.map((text, k) => ({ text, conf: 95, rowKey: '0:' + k, stars: [1, 2, 3, null][k % 4], starsReliable: true })), skipped: [], warned: [], geometry: [null] });
				setRaceFactorsOn(on);
				setOtherFactorsOn(on);
				document.documentElement.dataset.theme = theme;
				const file = new File(['x'], '1.png', { type: 'image/png' });
				const r = captureRun();
				r.files = r.files.map(() => [file]);
				await processImages({ run: r });
				selectResultTab('result');
				openDrawer('result');
				setFilter('found');
				await new Promise((f) => setTimeout(f, 400));
				const rgb = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
				const lum = (c) => { const [a, b, d] = rgb(c).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a + 0.7152 * b + 0.0722 * d; };
				const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round((x + 0.05) / (y + 0.05) * 100) / 100; };
				const cs = (e) => getComputedStyle(e), phone = innerWidth < 640;
				const read = (tr) => { const n = tr.children[0], c = tr.children[1], num = phone ? c.querySelector('.hm-num') : c.querySelector('.star-cell') || c.querySelector('.hm-st span'), t = tr.lastElementChild;
					return { name: n.textContent.trim(), nameBg: cs(n).backgroundColor, nameText: ratio(cs(n).color, cs(n).backgroundColor), left: cs(n).borderLeftWidth, cellBg: cs(c).backgroundColor, cellColor: cs(num).color, cellText: ratio(cs(num).color, cs(c).backgroundColor), totalText: ratio(cs(t).color, cs(t).backgroundColor), h: Math.round(tr.getBoundingClientRect().height * 10) / 10 }; };
				const trs = [...document.querySelectorAll('#result-tbody tr')], h = trs.findIndex((x) => x.classList.contains('race-head')), band = h === -1 ? null : trs[h].firstElementChild;
				return { skills: trs.filter((x) => !x.classList.contains('race-head') && !x.classList.contains('race-row')).map(read), races: trs.filter((x) => x.classList.contains('race-row')).map(read), heads: trs.filter((x) => x.classList.contains('race-head')).map((x) => { const c = x.firstElementChild; return [c.textContent.trim(), cs(c).backgroundColor, cs(c).fontWeight]; }), band: band && { bg: cs(band).backgroundColor, text: ratio(cs(band).color, cs(band).backgroundColor), weight: cs(band).fontWeight, h: band.getBoundingClientRect().height }, side: document.documentElement.scrollWidth > document.documentElement.clientWidth };
			}, { on, theme });
			for (const theme of ['light', 'dark']) {
				const off = await see(false, theme), on = await see(true, theme), n = id + ' ' + theme + ' ';
				assert(off.skills.length === 4 && off.races.length === 0 && JSON.stringify(on.skills) === JSON.stringify(off.skills), n + 'スキルの行の色と高さは、オフのときと同じ', { on: on.skills, off: off.skills });
				assert(on.races.length === 4 && on.band && on.band.text >= 4.5 && on.band.weight === '700' && ![on.skills[0].nameBg, on.races[0].nameBg].includes(on.band.bg) && on.heads.map((x) => x[0]).join() === 'レース因子,スキル,その他因子' && on.heads.every((x) => x[1] === on.band.bg && x[2] === '700'), n + '見出しは、上の行とも下の行とも違う地の太い字の帯', on.band);
				assert(on.races.every((r) => r.nameBg !== on.skills[0].nameBg && r.left === '3px' && r.nameText >= 4.5 && r.totalText >= 4.5), n + 'どの行も、名前の地がスキルと違い、左に線があり、字が読める', on.races);
				const cells = on.races.map((r) => (width < 640 ? r.cellBg : r.cellColor)), skillCells = on.skills.slice(0, 3).map((r) => (width < 640 ? r.cellBg : r.cellColor));
				assert(on.races.slice(0, 3).every((r) => r.cellText >= 4.5) && cells.slice(0, 3).every((c) => !skillCells.includes(c)) && (width >= 640 || new Set(cells.slice(0, 3)).size === 3), n + '★は青（PC は黄）と違う色で、数字が読め、★1〜3の濃さが違う', on.races.map((r) => [r.cellBg, r.cellColor, r.cellText]));
				assert(!on.side, n + '横スクロールなし');
			}
			assert(sp.errors.filter((m) => !/Failed to load resource|net::/.test(m)).length === 0, id + ' エラー0', sp.errors);
			await sp.ctx.close();
		});
	}
	await block('T419(1) UmaStar: 「策略家」と読めた行を「戦略家」に数えない・本物の「戦略家」は今までどおり読む', async () => {
		const sp = await openPage(browser, base, 'special.html', { width: 1280, height: 900 }, EMPTY);
		await sp.page.waitForFunction(() => typeof matchWithAllSkillNames === 'function');
		const CASES = {
			race: row(1, 2, ['策略家', 92], ['策略家', 88]),
			raceMixed: row(1, 2, ['策略家', 92], ['第略家', 80]),
			skill: row(1, 3, ['戦略家', 92], ['戦略家', 90]),
			skillOff: row(1, 3, ['戦賂家', 90], ['戦略冢', 88]),
			skillWithRace: row(1, 3, ['策略家', 90], ['戦略家', 88])
		};
		const r = await sp.page.evaluate(async (cases) => {
			await UmaSkillDeckCore.loadSkillEvolutions(false);
			await UmaSkillDeckCore.loadSkillPtData(false);
			await loadFactorOnlyNames();
			const dict = allSkillNamesDictionary(), out = {};
			for (const k of Object.keys(cases)) {
				const before = JSON.stringify(cases[k]);
				const res = matchWithAllSkillNames(cases[k], dict);
				const hit = res.devOutsideScope.find((o) => o.name === '戦略家');
				out[k] = { found: res.detectedSkills.has('戦略家') || !!hit, stars: hit ? hit.stars : res.skillStars['戦略家'], kept: JSON.stringify(cases[k]) === before };
			}
			return out;
		}, CASES);
		for (const k of ['race', 'raceMixed']) assert(!r[k].found, 'T419(1) ' + k + ' は「戦略家」に数えない', r[k]);
		for (const k of ['skill', 'skillOff', 'skillWithRace']) assert(r[k].found && r[k].stars === 3, 'T419(1) ' + k + ' は「戦略家」★3 と読む', r[k]);
		assert(Object.values(r).every((x) => x.kept), 'T419(1) 読んだ行そのものは書き換えない');
		assert(sp.errors.length === 0, 'T419(1) エラー0', sp.errors);
		await sp.ctx.close();
	});
}
