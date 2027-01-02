/* js/pc/umastar/rank.js — サポカの順位表（本育成の「オススメの組」の欄と、オススメサポの欄の上の表）。
 * 画面では計算しない。roster.ops.rankSets / sets.ops.rankOutside を呼ぶだけ（js/pc/README.md の「順位表」）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, fmt = V.fmt;
	/** 順位表を画面に出すか。形を決め直すまで出さない（決まる前に出すと、前からある機能が下へずれる） */
	V.showRank = false;
	const RANKS = 5;
	const SORTS = [['kinds', '種類数順'], ['pt', 'Pt順']];

	/**
	 * 表。順位が行、サポカが列。どの組にも入るサポカは左にまとめて、白抜きの印にする。
	 * st は { ranks, sel, sort, done }、act は { sort, pick, card }（押したときの data-a の名前）
	 */
	V.rankTable = function (T, st, act) {
		const sets = st.ranks.map((r) => r.cardIds), count = new Map();
		sets.forEach((s) => s.forEach((id) => count.set(id, (count.get(id) || 0) + 1)));
		const ids = [...count.keys()], common = sets.length > 1 ? ids.filter((id) => count.get(id) === sets.length) : [], cols = common.concat(ids.filter((id) => !common.includes(id)));
		const edge = (i) => (common.length && i === common.length - 1 ? ' edge' : ''), typ = (id) => (T.card(id) || {}).typeOrder || 0;
		const head = (id, i) => {
			const c = T.card(id) || {}, full = `[${esc(c.title)}]${esc(c.charaName || id)}`;
			return `<th rowspan="2" class="rk-c${edge(i)}"><button type="button" data-a="${act.card}" data-v="${esc(id)}" title="${full}" aria-label="${full}の情報"><span class="ic">${V.typeImg(c.typeOrder)}${c.rarity === 'SR' ? '<i>SR</i>' : ''}</span><span class="nm"><b>${esc(c.charaName || id)}</b><small>${esc(c.title)}</small></span></button></th>`;
		};
		const row = (r, i) => `<tr class="rk-r${i === st.sel ? ' on' : ''}" data-a="${act.pick}" data-v="${i}"><th><button type="button" data-a="${act.pick}" data-v="${i}" aria-pressed="${i === st.sel}">${r.rank}位</button></th><td class="n">${r.values.kinds}</td><td class="n">${r.values.pt === null ? '—' : fmt(r.values.pt)}</td><td class="tr">${r.values.training === null ? 'Coming Soon' : r.values.training}</td>` +
			cols.map((id, k) => `<td class="m${edge(k)}">${r.cardIds.includes(id) ? `<i class="rk-m t${typ(id)}${common.includes(id) ? ' all' : ''}" data-card="${esc(id)}" role="img" aria-label="入る"></i>` : ''}</td>`).join('') + '</tr>';
		return `<div class="rk"><table class="rk-t"><thead><tr><th colspan="4" class="rk-s"><span class="u-seg" role="group" aria-label="並び順">${SORTS.map(([k, n]) => `<button type="button" data-a="${act.sort}" data-v="${k}" aria-pressed="${st.sort === k}">${n}</button>`).join('')}</span></th>${cols.map(head).join('')}</tr>` +
			`<tr class="rk-h"><th>順位</th><th>種類</th><th>Pt</th><th>トレーニング<br>性能</th></tr></thead><tbody>${st.ranks.map(row).join('')}` +
			(st.done ? '' : `<tr class="rk-wait"><td colspan="${4 + cols.length}" style="height:calc(var(--rk-row) * ${RANKS - sets.length})">計算中…</td></tr>`) + '</tbody></table></div>';
	};

	/** 本育成の「オススメサポ」の欄。中身は今の画面と同じ部品（js/main-recommend.js） */
	V.makeRec = function (T) {
		const isOpen = () => !!T.U.panel && T.U.panel.t === 'rec';
		let open = false;
		const view = window.UmaMainRecommend.create({
			core: T.core, phone: false,
			get panel() { return T.bridge.roster; },
			redraw: () => { if (isOpen()) T.Panel.draw(); },
			alive: isOpen,
			toast: (t) => T.toast(t, 'warn'),
			done: () => { T.U.panel = null; T.draw(); },
			/** 「サポカを選ぶ」: 必ず入れるカードを1枚選ぶ（因子周回の「サポカを選ぶ」と同じ形） */
			pick(held, take) {
				let q = '', ty = 0;
				const ch = (c) => T.core.charactersOfCard(c), used = new Set(held.map((id) => T.card(id)).filter((c) => c && c.typeOrder !== 6).flatMap(ch));
				const rows = () => T.cards.filter((c) => (c.rarity === 'SSR' || c.rarity === 'SR') && (!q || c.charaName.includes(q) || c.title.includes(q)) && (!ty || c.typeOrder === ty)).slice(0, 60)
					.map((c) => `<button type="button" class="u-listitem" data-take="${esc(c.id)}"${held.includes(c.id) || ch(c).some((n) => used.has(n)) ? ' disabled' : ''}>${V.typeImg(c.typeOrder)}<span class="tx"><small>[${esc(c.title)}]</small><b>${esc(c.charaName)}</b></span><span class="lab">${c.rarity}</span></button>`).join('');
				const from = T.root.querySelector('[data-mr="pick"]');
				T.pop('サポカを選ぶ', `<input class="u-input" placeholder="サポートカード名で検索"><div class="u-chips">${V.TYN.map((n, i) => `<button type="button" class="u-chip" data-ty="${i}" aria-pressed="${!i}" title="${n}">${i ? V.typeImg(i) : n}</button>`).join('')}</div><div class="olist"></div>`, 'r', { anchor: from, width: 380 }, undefined, (box) => {
					const out = box.querySelector('.olist'), draw = () => { out.innerHTML = rows(); };
					draw();
					box.querySelector('input').oninput = (e) => { q = e.target.value.trim(); draw(); };
					box.addEventListener('click', (e) => {
						const t = e.target.closest('[data-ty]'), c = e.target.closest('[data-take]');
						if (t) { ty = +t.dataset.ty; box.querySelectorAll('[data-ty]').forEach((x) => x.setAttribute('aria-pressed', String(x === t))); draw(); }
						if (c && !c.disabled) { T.popHide(); take(c.dataset.take); }
					});
				});
			},
			close: () => { T.U.panel = null; T.draw(); }
		});
		// PC の画面は囲い（shadow）の中なので、document ではなく囲いの根で受ける
		T.root.addEventListener('click', (e) => {
			if (!isOpen() || !e.target.closest) return;
			const b = e.target.closest('[data-mr]');
			if (b && !b.disabled && b.tagName !== 'SELECT') { if (b.dataset.mr === 'use') T.bulk(() => view.act(b)); else view.act(b); }
		});
		T.root.addEventListener('change', (e) => { if (isOpen() && e.target.dataset.mr === 'kinds') view.act(e.target); });
		return {
			body: view.body, foot: view.foot,
			fit: () => view.fit(T.root),
			/** 描き直すたびに呼ぶ。閉じていれば計算をやめ、編成や条件が変わっていれば計算し直す */
			watch() { if (isOpen()) { open = true; view.ensure(); } else if (open) { open = false; view.cancel(); } },
			A: { async rec() { if (isOpen()) { T.U.panel = null; T.draw(); return; } await UmaPc.need(['css/deck-train.css', 'css/main-recommend.css']); T.open({ t: 'rec' }); view.ensure(); } }
		};
	};

	/** 本育成の「オススメの組」の欄。info(id, result) はカードの中身の小窓を開く */
	V.makeRank = function (T, info) {
		const st = { sort: 'kinds', ranks: [], sel: 0, done: true };
		let job = null, key = '';
		const isOpen = () => !!T.U.panel && T.U.panel.t === 'rk';
		const stop = () => { if (job) job.cancel(); job = null; key = ''; };
		function draw() {
			if (!isOpen()) return;
			const e = st.ranks[st.sel];
			window.UmaHoverTip.card('[data-a="rk-card"]', (b) => { const id = b.dataset.v, c = T.card(id), e = st.ranks.find((r, i) => i === st.sel && r.cardIds.includes(id)) || st.ranks.find((r) => r.cardIds.includes(id)), x = e && e.result && e.result.cards.find((v) => v.cardId === id); return c && V.cardTipOf(T, c, x ? [...new Set(x.skillIds.concat(x.goldIds))] : []); });
			T.U.panel.html = st.ranks.length || !st.done ? V.rankTable(T, st, { sort: 'rk-sort', pick: 'rk-sel', card: 'rk-card' }) : '<p class="lab onote">提案できるサポカがありません</p>';
			T.U.panel.foot = e ? `<span class="rk-sum"><b>${e.rank}位の組 ${e.values.kinds}種${e.values.gold > 0 ? `（金スキル ${e.values.gold}種）` : ''}</b>${e.values.pt === null ? '' : `<span>${fmt(e.values.pt)} Pt</span>`}</span><button type="button" class="u-btn p" data-a="rk-apply">この組を入れる</button>` : '';
			T.Panel.draw();
		}
		function run() {
			stop();
			key = V.rankKey(T);
			Object.assign(st, { ranks: [], sel: 0, done: false });
			draw();
			const mine = job = T.bridge.roster.ops.rankSets({ sort: st.sort, onUpdate: (x) => { if (job !== mine) return; st.ranks = x.ranks; st.done = x.done; draw(); } });
			mine.finished.catch((e) => { if (job !== mine) return; console.error('[UmaPc] オススメの組の計算', e); st.done = true; draw(); });
		}
		return {
			/** 描き直すたびに呼ぶ。閉じていれば計算をやめ、材料が変わっていれば計算し直す */
			watch() { if (!isOpen()) stop(); else if (key && key !== V.rankKey(T)) run(); },
			A: {
				rk() { if (isOpen()) { T.U.panel = null; stop(); T.draw(); return; } T.open({ t: 'rk' }); run(); },
				'rk-sort'(b) { if (st.sort !== b.dataset.v) { st.sort = b.dataset.v; run(); } },
				'rk-sel'(b) { st.sel = +b.dataset.v; draw(); },
				'rk-card'(b) { const e = st.ranks.find((r, i) => i === st.sel && r.cardIds.includes(b.dataset.v)) || st.ranks.find((r) => r.cardIds.includes(b.dataset.v)); info(b.dataset.v, e && e.result, 'r'); },
				'rk-apply'() {
					const e = st.ranks[st.sel];
					if (!e) return;
					stop();
					T.U.panel = null;
					if (!T.bulk(() => T.bridge.roster.ops.applySet(e))) T.toast('この組は入れられません', 'warn');
					T.draw();
				}
			}
		};
	};
})();
