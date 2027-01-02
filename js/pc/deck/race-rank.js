/* js/pc/deck/race-rank.js — レース別の2人の組と「旧データ」の判定（画面に触らない。PC版とスマホの新画面が使う）。
 * 数え方: そのレースを開いた「2組を探す」と同じ行と親。
 * どちらも無いレース（まだ使っていないレース）は、「デフォルト」の一覧からそのレースで発動しないスキルを除いた行と、「デフォルト」に出る親。脚質では絞らない。
 * 発動しないかどうかは UmaStar と同じ関数（js/uma-skill-deck-core.js の raceBlocksSkill）で決める。使うときだけ読む（load）。
 */
(function (root) {
	'use strict';
	/** 親の印と説明（読んだ範囲の記録が無い親・祖）と、表のマスの言葉（そのスキルが読んだ範囲の外）。言葉はここだけ */
	const OLD = '旧データ';
	const OLD_NOTE = '以前の登録では選んでいた対象スキルだけを記録していたため、スキルが欠けている場合があります。もう一度OCRして登録すると補完されます。';
	const UNKNOWN = '持っているか不明';
	const RULE_FILES = ['js/support-engine.js', 'js/uma-skill-deck-styles.js', 'js/uma-skill-deck-core.js'];
	let races = null, loading = null, failed = false;

	/** レースの判定の規則を読む。失敗したら、次に呼ぶまで何もしない */
	function load() {
		if (!loading) {
			failed = false;
			loading = (async () => {
				if (!root.UmaSkillDeckCore) for (const f of RULE_FILES) await root.UmaPc.loadJs(f);
				const list = await root.UmaSkillDeckCore.screen.loadRaceRules();
				if (!list) throw new Error('レースの一覧を読み込めない');
				races = new Map(list.map((r) => [r.id, r]));
			})().catch((e) => { loading = null; failed = true; throw e; });
		}
		return loading;
	}
	const ready = () => !!races;

	/** そのセットがまだ使われていないレースか（一覧も、入れた親も無い） */
	const untouched = (doc, set) => !!set && set.kind === 'race' && !Object.keys(set.skills).length && !doc.parents.some((p) => (p.sets || []).includes(set.id));

	/** まだ使っていないレースの行の id。規則を読めていないか「デフォルト」の一覧が無ければ null */
	function derivedIds(c, raceId) {
		const def = c.K.defaultList(c.doc), race = races && races.get(raceId);
		if (!def || !race) return null;
		const info = root.DECK_ALPHA_DATA.raceInfo, core = root.UmaSkillDeckCore.screen;
		return Object.keys(def.skills).filter((id) => !core.raceBlocksSkill(Object.assign({ id }, info[id]), race));
	}

	/** 親と祖（紐づけた祖は、紐づけた先の親。消えていれば null）。読んだ範囲はこの形から見る（M.fam の祖は持たない） */
	const peopleOf = (M, p) => [p].concat((p.gp || []).map((g) => (g && g.link != null ? M.byId.get(g.link) || null : g)));
	/** 読めた因子を全部残した印があるか */
	const kept = (m) => !!(m && m.read && typeof m.read.ids === 'string');
	/** 親と祖のだれかに印が無い */
	const unread = (M, p) => !peopleOf(M, p).every(kept);
	/** 表のマス: 数に入れる人のうち、読んだ範囲を持っていて、そのスキルを読んでいない人がいる（6人の列はその1人だけ見る） */
	function unreadCell(K, M, col, sid) {
		const all = peopleOf(M, col.p);
		const people = col.kind === 'p' ? all.slice(0, M.gpOn ? 3 : 1) : [all[col.k]];
		return people.some((m) => kept(m) && K.wasRead(m, sid) !== true);
	}
	const unreadMember = (M, p, k) => !kept(peopleOf(M, p)[k]);

	/** view(セット) は、そのセットを開いたときの { total: 行の数, top: 2組を探すの上位 } を返す（画面ごとに、開いたときと同じ絞り込みと並びで数える）。
	 *  返すのは、セットの一覧に出るレースのうち行があるもの。並びもその一覧の順 */
	function raceRanking(K, doc, view) {
		return K.activeRaces().map((r) => {
			const set = doc.sets.find((s) => s.id === 'r:' + r.id) || null;
			const x = view(set || K.newRaceSet(r));
			return x.total ? { race: r, set, total: x.total, top: x.top } : null;
		}).filter(Boolean);
	}
	root.UmaDeckRaceRank = { OLD, OLD_NOTE, UNKNOWN, load, ready, failed: () => failed, untouched, derivedIds, unread, unreadMember, unreadCell, raceRanking };
})(typeof window !== 'undefined' ? window : globalThis);
