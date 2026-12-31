// UmaStar の新しい画面の検査（ブラウザなし）。コースのデータの中身と、入れ替えたときに使う仮の合計（totalOf）
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export default async ({ check, read, loadCore, ROOT }) => {
	/* ---- コースのデータ ---- */
	const data = JSON.parse(read('js/pc/umastar/race-courses.json'));
	const only = (o, keys) => Object.keys(o).every((k) => keys.includes(k));
	check(only(data, ['dataVersion', 'category', 'note', 'heightSteps', 'entries']) && data.entries.length > 100, 'コース：決めた項目だけ', Object.keys(data));
	check(data.entries.every((c) => only(c, ['venue', 'surface', 'distance', 'course', 'phases', 'segments', 'slopes', 'heights'])), 'コース：行も決めた項目だけ');
	check(data.entries.every((c) => (c.slopes || []).every((s) => s.length === 3 && (s[2] === 1 || s[2] === -1))), 'コース：坂は上りか下りかだけ（勾配の数値が無い）');
	check(data.entries.every((c) => (c.heights || []).every((h) => h.length === 2 && Number.isInteger(h[1]) && h[1] >= 0 && h[1] <= data.heightSteps)), 'コース：高さは段の番号だけ（高低差の数値が無い）');
	check(data.entries.every((c) => c.phases.length === 3 && c.phases.every((m, i) => m > (i ? c.phases[i - 1] : 0) && m < c.distance)), 'コース：段階の境目が順に並ぶ');
	check(data.entries.every((c) => (c.segments || []).every((s) => s.length === 4 && /^[scn]$/.test(s[0]) && s[2] < s[3] && s[3] <= c.distance)), 'コース：区間が距離の中に入る');
	const key = (c) => [c.venue, c.surface, c.distance, c.course].join('|');
	const twin = data.entries.filter((c) => data.entries.some((x) => x !== c && key(x) === key(c)));
	check(twin.length === 2, 'コース：名前で見分けられない形は、分かっている1組だけ', twin.map(key));

	/* ---- 計算 ---- */
	const { core, win } = loadCore({});
	win.fetch = async (u) => { const f = path.join(ROOT, String(u).split('?')[0].replace(/^\.?\//, '')); return fs.existsSync(f) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')), text: async () => fs.readFileSync(f, 'utf8') } : { ok: false, status: 404 }; };
	win.UmaPc = { url: (p) => p, icon: () => '' };
	for (const f of ['model', 'course', 'view']) vm.runInContext(read('js/pc/umastar/' + f + '.js'), win, { filename: f });
	const V = win.UmaPc.umastar, X = core.screen;
	await core.loadMasterSkills(false);
	await Promise.all([X.loadExtraCatalog(), core.loadTrainingSources(), core.loadScenarioEvents(), core.loadUpcomingRaces(), X.loadSkillPtData(), X.loadSkillEvolutions(), V.course.load()]);
	check(twin.every((c) => V.course.of(c).segments === null), '見分けられないコースは、形を出さない');
	/* ---- 取り込みの撮り方・段の番号 ---- */
	const exam = read('js/pc/exam/main.js'), how = read('js/pc/import/howto.js'), panel = read('js/factor-select-panel.js') + read('js/skill-result.js') + read('js/ocr-page-shared.js');
	check(exam.includes("'js/pc/import/howto.js'") && !exam.includes('CAPTURE_TEXT'), '取り込みの撮り方の文は、UmaExam も同じ部品から読む');
	const need = ['fs.howto.shot1', 'fs.howto.shot2', 'fs.howto1', 'fs.howto2', 'fs.cap', 'sr.video.cap', 'video.howto.cap', 'sr.video.howto1', 'video.howto.step1', 'video.howto.step2', 'video.howto.list']
		.map((k) => (panel.match(new RegExp("'" + k.replace(/\./g, '\\.') + "': '([^'\n]*)'")) || [])[1] || k);
	const lost = need.filter((x) => !how.includes(x));
	check(!lost.length, '取り込みの撮り方の文に、今の画面の撮るための文がそろっている', lost);
	check(V.words('②のスキルを変えました。結合画像には、もう一度OCRをすると反映されます。') === '因子周回のスキルを変えました。結合画像には、もう一度OCRをすると反映されます。' && V.words('①本育成編成と①で得るため') === '本育成編成と本育成で得るため' && V.words(undefined) === '', '段の番号を名前にする');
	const M = V.makeModel(core), races = core.getUpcomingRaces(), src = core.getTrainingSources();
	check(races.length > 0 && races.every((r) => !r.venue || !!V.course.of(r)), 'レースの一覧の全部に、コースの形がある', races.filter((r) => r.venue && !V.course.of(r)).map((r) => r.name));
	/* 効果の分類「伸び」：伸びだけなら伸びの絵、ほかの効果もあれば主な効果に伸びを重ねる。説明文と印も合う */
	const ex = JSON.parse(read('data/extended-skills.json')).entries, ms = JSON.parse(read('uma-skill-deck-skills.json')).skills, texts = JSON.parse(read('data/skill-descriptions.json')).entries;
	const nobi = [...ms, ...ex].filter((e) => (e.tags.effect || []).includes('extend')).map((e) => e.id), said = texts.filter((e) => /伸びを見せる/.test(Object.values(e).join())).map((e) => e.skillId);
	check(nobi.length >= 11 && nobi.slice().sort().join() === said.slice().sort().join(), '伸び：説明文に「伸びを見せる」があるスキルと、印のあるスキルが同じ', [nobi.length, said.length]);
	check(['374', 'ex-1681', '377', 'ex-1619', 'ex-1620'].map((id) => M.tagOf(id).ef.join('+')).join() === 'nobi,nobi,front+nobi,speed+nobi,front+accel+nobi', '伸び：伸びだけは伸び、ほかは速度・前に出る・加速・伸び・回復・デバフの順', ['374', 'ex-1681', '377', 'ex-1619', 'ex-1620'].map((id) => M.tagOf(id).ef.join('+')));
	check(V.eg(['speed', 'front']).split('<i>').length === 1 && V.eg(['speed', 'front', 'accel']).split('<i>').length === 2 && V.eg(['speed', 'accel', 'heal', 'debuff']).split('<i>').length === 3, '効果の印：同じ絵の2つは重ねず、重ねるのは2つまで');
	check(V.eg(['speed', 'front', 'accel', 'heal']).includes('title="速度・前に出る・加速・回復"'), '効果の印：小窓の名前は全部出す');
	check(nobi.every((id) => M.tagOf(id).ef.includes('nobi')) && V.EFN.nobi === '伸び' && V.EFN.other === 'その他', '伸び：印のあるスキルは全部、伸びに数える');
	const pool = M.poolIds(), umas = src.trainingUmamusume.entries, cards = src.supportCard.entries.filter((c) => c.rarity === 'SSR' && !c.isGroup);
	check(pool.length > 100, 'スキルを足す一覧がある', pool.length);
	for (let n = 0; n < 5; n++) {
		const uma = umas[umas.length - 1 - n * 7], seen = new Set([uma.charaName]), pick = [];
		for (let i = cards.length - 1 - n * 11; i >= 0 && pick.length < 6; i--) if (!seen.has(cards[i].charaName)) { seen.add(cards[i].charaName); pick.push(cards[i].id); }
		const roster = { umaId: uma.id, cardIds: core.sortCardIdsByType(pick), skillFilter: { distance: ['short', 'mile', 'medium', 'long'][n % 4], style: ['nige', 'senko', 'sashi', 'oikomi'][n % 4] } }, set = { skillIds: pool.filter((x, i) => i % 13 === n).slice(0, 20) };
		const t = M.totalOf(roster, set, set.skillIds);
		check(!!t && t.total === t.rTot + t.fTot && t.rTot > 0 && t.fTot > 0, `編成${n + 1}：合計＝本育成＋因子周回`, t && [t.rTot, t.fTot, t.total]);
		const D = M.build({ roster, current: { kind: 'draft', set }, summary: null, view: 'phase', A: 'a', B: null, basis: 'real', parent: (id) => (id ? { sum: Object.fromEntries(set.skillIds.map((x) => [x, 3])) } : null) });
		const sum = (L) => L.reduce((s, r) => s + r.pt, 0);
		check(sum(D.rows) === D.rTot, `編成${n + 1}：本育成の行の和が、本育成の Pt と同じ`, [sum(D.rows), D.rTot]);
		check(sum(D.fr) + D.uq === D.fTot, `編成${n + 1}：因子周回の行の和が、因子周回の Pt と同じ`, [sum(D.fr) + D.uq, D.fTot]);
		const half = M.build({ roster, current: { kind: 'draft', set }, summary: null, view: 'phase', A: 'a', B: null, basis: 'real', parent: (id) => (id ? { sum: Object.fromEntries(set.skillIds.slice(5).map((x) => [x, 3])) } : null) });
		check(half.gone.length === 5 && half.gone.every((r) => !r.unpriced && r.pt === 0) && half.total < D.total, `編成${n + 1}：親が持たない5種は、合計に入らず「未収録」とも出ない`, [half.gone.length, half.total, D.total]);
		for (const view of ['phase', 'effect', 'source']) { D.S.view = view; const G = M.groups(D); if (view !== 'source') check(G.reduce((s, g) => s + g.pt, 0) === D.total, `編成${n + 1}：${view} の見出しの和が、合計と同じ`, [G.reduce((s, g) => s + g.pt, 0), D.total]); }
	}
};
