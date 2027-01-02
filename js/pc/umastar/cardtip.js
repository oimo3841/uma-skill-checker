/* js/pc/umastar/cardtip.js — サポカの絵・名前・枠に当てたときの小窓（js/hover-tip.js）の中身。カードの名前と、その所で数えるスキル。 */
(function () {
	'use strict';
	const V = window.UmaPc.umastar;

	/* スキル名だけが分かる所（固有の名前など）に付ける印 */
	let byName = null;
	V.skMark = function (name) {
		if (!byName) byName = new Map([...window.DeckAlpha.SK.values()].map((x) => [x.name, x.id]));
		const id = byName.get(name);
		return id ? ` data-sk="${V.esc(id)}"` : '';
	};

	/** c はカード（title・charaName）、ids は数えるスキル */
	V.cardTipOf = function (T, c, ids, pre) {
		const rows = ids.map((id) => { const t = T.M.tagOf(id); return `<div class="sd-r${T.rk(id) === ' k-gold' ? ' gold' : ''}">${V.eg(t.ef)}<span class="nm">${V.esc(t.n)}</span></div>`; });
		return { title: `［${c.title}］${c.charaName}`, html: `<div class="sd-n"><span>数える</span><b>${ids.length ? pre || '' : ''}${ids.length}</b>種</div><div class="sd-l">${rows.join('')}</div>` };
	};
	V.cardTips = function (T) {
		const tip = window.UmaHoverTip.card;
		/* 本育成の枠：枠の「N種」と同じ（取得する行） */
		tip('.u-card[data-a="card"]', (el) => {
			const i = +el.dataset.v, c = T.card(T.S.cards[i]);
			return c && V.cardTipOf(T, c, T.D.rows.filter((r) => r.m[i + 1] === 1 && !r.off).map((r) => r.shown));
		});
		/* 因子周回の枠：枠の「N種」と同じ */
		tip('.fc2[data-a="fcard"]:not(.e)', (el) => {
			const id = T.S.fcards[+el.dataset.v], c = id && T.card(id);
			return c && V.cardTipOf(T, c, T.facOf(id).cnt.map((r) => r.raw), '＋');
		});
		/* 選ぶ欄の候補と、ほかの一覧の行：計画のうち、このカードから得る分 */
		tip('[data-a="setc"],[data-cardtip]', (el) => {
			const id = el.dataset.cardtip || el.dataset.v, c = T.card(id);
			if (!c) return null;
			const set = T.cardSkills(id);
			return V.cardTipOf(T, c, T.S.plan.filter((x) => set.has(x)));
		});
	};
})();
