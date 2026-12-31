/* js/deck-alpha-data.js — Deck (αテスト) が使う公開データを読み、window.DECK_ALPHA_DATA に置いてから、data-next の JS を順に読む。
 * 使い方: <script src="js/deck-alpha-data.js?v=…" data-next="js/deck-alpha-core.js?v=… js/deck-alpha.js?v=…"></script>
 * data-quiet を付けたとき（UmaStar・UmaExam の結果の画面）は、読み終わりを script の要素の 'deck-data-ready'・'deck-data-failed' で知らせ、失敗しても画面は書き換えない。
 * 公開先の Cache-Control（max-age=600）で古い JSON が残らないように、fetch は cache: 'no-cache'（毎回 ETag で確かめる）で読む。
 */
(function () {
	'use strict';
	const DECK_ALPHA_DATA_VERSION = '2026-12-31a';
	const me = document.currentScript;
	const next = ((me && me.dataset.next) || '').split(/\s+/).filter(Boolean);
	const get = (p) => fetch(p, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });

	function build(j) {
		const [master, ext, sf, genes, uma, nonSupport, rec, races, abbrev, eff, order, setOrder, abbrevLong] = j;
		const extName = new Map();
		for (const e of ext.entries || ext.skills || []) extName.set(e.id, e.name);
		const skills = master.skills.map((s) => ({
			id: s.id, name: s.name,
			dist: s.tags.distance || [], style: s.tags.style || [], surface: s.tags.surface || [], scenario: s.tags.scenario || [], phase: s.tags.phase || [],
			passive: (s.tags.passive || []).length > 0,
		}));
		// 拡張スキル（data/extended-skills.json の ex- の id）もマスターと同じ形で足す（並びはマスターのあと）。
		// UmaStar から送られる親のスキルと②の一覧には ex- の id が入るので、Deck でも名前と札を引けるようにする（無いと id のまま出る）
		for (const e of ext.entries || ext.skills || []) {
			const t = e.tags || {};
			skills.push({ id: e.id, name: e.name, dist: t.distance || [], style: t.style || [], surface: t.surface || [], scenario: t.scenario || [], phase: t.phase || [], passive: (t.passive || []).length > 0 });
		}
		// レースで発動しないかの判定が読む項目（新しい画面だけが使う）
		const raceInfo = {};
		for (const s of master.skills.concat(ext.entries || ext.skills || [])) raceInfo[s.id] = { tags: s.tags || {}, raceDistance: s.raceDistance };
		const costumes = uma.entries.map((u) => {
			const uniq = [];
			for (const row of u.initialSkills || []) for (const sk of row.skills || []) {
				const n = sk.name || extName.get(sk.skillId) || '';
				if (n && !uniq.includes(n)) uniq.push(n);
			}
			return { id: u.id, title: u.title, chara: u.charaName, star: u.initialStar, uniq };
		});
		return {
			versions: { master: master.masterVersion, extended: ext.dataVersion, training: uma.dataVersion, genes: genes.dataVersion, scenarioFactors: sf.dataVersion, nonSupport: nonSupport.dataVersion, recommended: rec.dataVersion, races: races.dataVersion, abbrev: abbrev.dataVersion },
			skills,
			// 既定の並び（ゲームの因子画面の順）。独自ID の並び
			displayOrder: order.entries.map((e) => String(e.id)),
			// 並び替え「スキルセット順」。独自ID の並び
			setOrder: setOrder.entries.map((e) => String(e.id)),
			scenarioFactors: sf.entries.map((e) => ({ id: e.id, name: e.name })),
			genes: genes.entries.map((e) => ({ id: e.id, name: e.name })),
			costumes,
			raceInfo,
			nonSupportIds: nonSupport.entries.map((e) => e.skillId),
			scenarioSkillIds: rec.skills.filter((s) => s.section === 'scenario').map((s) => s.skillId),
			// UmaStar の「レース」の欄の一覧（並びはファイルのまま。selectable: false の行は UmaStar の欄に出ない＝Deck では終了とみなす）
			races: races.races.map((r) => ({ id: r.id, name: r.name, date: r.date, dateLabel: r.dateLabel, venue: r.venue, surface: r.surface, distance: r.distance, distanceCategory: r.distanceCategory, rule: r.rule, selectable: r.selectable !== false })),
			// 縮小の列の名前（衣装ごとの略称）
			abbrev: (abbrev.entries || []).map((e) => ({ id: e.id, abbr: e.abbr })),
			abbrevPhone: (abbrevLong.entries || []).map((e) => ({ id: e.id, abbr: e.abbr })),
			// 技能試験の効率（UmaExam 用の表の効率の列。名前だけの行は使わない）
			efficiency: Object.fromEntries((eff.entries || []).filter((e) => e.skillId && typeof e.efficiency === 'number').map((e) => [String(e.skillId), e.efficiency])),
		};
	}
	function loadScript(src) {
		return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.body.appendChild(s); });
	}
	const quiet = !!me && me.dataset.quiet !== undefined;
	function fail(e) {
		if (quiet) { console.warn('Deck α: データの読み込みに失敗', e); me.dispatchEvent(new Event('deck-data-failed')); return; }
		const box = document.getElementById('stage') || document.getElementById('body') || document.body;
		box.innerHTML = '<div class="empty"><span>データを読み込めませんでした。通信できるところで開き直してください。</span></div>';
		console.warn('Deck α: データの読み込みに失敗', e);
	}
	Promise.all([
		'uma-skill-deck-skills.json', 'data/extended-skills.json', 'data/scenario-inheritance-factors.json', 'data/aptitude-genes.json',
		'data/training-umamusume.json', 'data/non-support-skills.json', 'data/recommended-skills.json', 'data/upcoming-races.json', 'data/deck-alpha/uma-abbrev.json', 'data/skill-efficiency.json', 'data/skill-display-order.json', 'data/deck-alpha/skillset-order.json', 'data/deck-alpha/uma-abbrev-pc.json',
	].map(get)).then((j) => {
		window.DECK_ALPHA_DATA = build(j);
		window.DECK_ALPHA_DATA.loaderVersion = DECK_ALPHA_DATA_VERSION;
		return next.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve());
	}).then(() => { if (quiet) me.dispatchEvent(new Event('deck-data-ready')); }).catch(fail);
})();
