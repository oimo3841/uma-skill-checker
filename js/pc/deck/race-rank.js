/* js/pc/deck/race-rank.js — レース別の2人の組（画面に触らない。スマホの画面でも使える形にする）。
 * 数え方は T450: レースに保存したセットがあればその一覧（2組を探すと同じ順・同じ数）。無いレースは「デフォルト」の一覧から、
 * そのレースで発動しないスキルを除いた一覧。除く判定（rejects）は呼ぶ側が渡す。渡さないときは、セットの無いレースを出さない
 * （Deck の公開データだけでは、UmaStar と同じ判定ができないため）。親は「デフォルト」に出る親。脚質では絞らない。
 */
(function (root) {
	'use strict';
	/** c は calc.js の c（star の表）。opts: { limit, rejects(skillId, race) } */
	function raceRanking(c, opts) {
		const K = c.K, o = opts || {}, limit = o.limit || 3;
		const def = K.defaultList(c.doc);
		const parents = c.doc.parents.filter(K.inNoneList);
		return K.activeRaces().map((r) => {
			const set = c.doc.sets.find((s) => s.id === 'r:' + r.id);
			let ids = null;
			if (set && Object.keys(set.skills).length) ids = Object.keys(set.skills);
			else if (def && o.rejects) ids = Object.keys(def.skills).filter((id) => !o.rejects(id, r));
			if (!ids || !ids.length) return null;
			const rows = ids.map(K.skill).sort((a, b) => a.order - b.order);
			const ps = set && (set.sends || Object.keys(set.skills).length) ? parents.filter((p) => (p.sets || []).includes(set.id)) : parents;
			const grows = c.M.geneRowsOf(K.setCond(set || K.newRaceSet(r)));
			const res = ps.length > 1 ? K.findPairs(c.M, ps, rows, grows, limit) : { top: [] };
			return { race: r, set: set || null, total: rows.length, parents: ps.length, top: res.top };
		}).filter(Boolean);
	}
	root.UmaDeckRaceRank = { raceRanking };
})(typeof window !== 'undefined' ? window : globalThis);
