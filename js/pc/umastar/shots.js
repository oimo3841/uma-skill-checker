/* js/pc/umastar/shots.js — 「スクショで追加」（スキルセット詳細の画面を読んで、因子周回のスキルに足す）。
 * 読み取りと知らせの文は今のページの部品（runSkillsetScreenshots）が作る。ここは入口・進み具合・結果を選ぶ欄だけ。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, I = (n) => UmaPc.icon(n);

	V.makeShots = function (T, shell) {
		const el = (id) => document.getElementById(id), mgr = T.bridge.sets, own = mgr.openSkillRowsPickerForSelection;
		const st = { rows: [], sum: null, pick: new Set(), find: -1, q: '' };
		const isOpen = () => !!T.U.panel && T.U.panel.t === 'shot';
		const text = (id) => { const e = el(id); return e ? e.textContent.trim() : ''; };
		const busy = () => { const e = el('deck-ocr-progress'); return !!e && !e.hidden; };
		const warn = () => (el('deck-ocr-warn') && !el('deck-ocr-warn').classList.contains('hidden') ? text('deck-ocr-warn-content') : '');
		const bad = () => (el('deck-ocr-panels') && !el('deck-ocr-panels').classList.contains('hidden') ? [...el('deck-ocr-panels-list').children] : []);

		const blockOf = (id) => T.bridge.sets.ops.blockedReasonOf(id, 'ocr');
		const accept = (r) => (r.kind === 'exact' || r.autoAccepted === true) && r.matchedId;
		const choose = (r, id) => { const old = r.chosen; r.chosen = id; if (old && !st.rows.some((x) => x.chosen === old)) st.pick.delete(old); if (id && !blockOf(id)) st.pick.add(id); };

		// 結果を選ぶ小窓は、この画面が出ているときだけ、右の欄に置き換える
		mgr.openSkillRowsPickerForSelection = function (rows, summary) {
			if (!UmaPc.isActive() || UmaPc.form() !== shell.form) return own.apply(mgr, arguments);
			Object.assign(st, { rows: (rows || []).map((r) => Object.assign({}, r)), sum: summary, pick: new Set(), find: -1, q: '' });
			st.rows.forEach((r) => { if (accept(r)) choose(r, r.matchedId); });
			T.open({ t: 'shot' });
			return true;
		};
		const seen = new MutationObserver(() => { if (T.U.panel && (T.U.panel.t === 'add' || T.U.panel.t === 'shot')) T.Panel.draw(); });
		if (el('deck-ocr-status')) seen.observe(el('deck-ocr-status'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });

		function summary() {
			const n = (st.sum && st.sum.white) || 0, m = (st.sum && st.sum.gold) || 0;
			if (!n && m) return `金スキル（約${m}種）が見つかりましたが、白スキルはありませんでした。<br>金スキルは対象外です。`;
			return `白スキル ${n}種を読み取りました。${m ? `金スキル（約${m}種）は対象外です。` : ''}`;
		}
		/** 読み取り中・画像ごとの知らせ・読み取れなかったスキルパネル（「スキルを足す」の欄と結果の欄に出す） */
		function status() {
			const L = bad();
			return (busy() ? `<p class="sh-busy" role="status">${esc(text('deck-ocr-progress'))}</p>` : '') + (warn() ? `<p class="sh-warn">${esc(warn())}</p>` : '') +
				(L.length ? `<div class="u-subtitle">文字を読み取れなかったスキルパネル</div><p class="lab" style="white-space:normal">すでに追加済みのものが含まれることがあります。</p><div class="sh-bad">${L.map((x) => { const i = x.querySelector('img'); return i ? `<img src="${esc(i.src)}" alt="${esc(i.alt)}">` : `<span>${esc(x.textContent)}</span>`; }).join('')}</div>` : '');
		}
		const item = (i, id, name) => { const why = blockOf(id), on = st.rows[i].chosen === id && st.pick.has(id); return `<button type="button" class="u-listitem ${why ? 'no' : ''}${T.rk(id)}" role="checkbox" aria-checked="${on}"${why ? ' disabled' : ''} data-a="sh-pick" data-k="${i}" data-v="${esc(id)}"><span class="u-check" aria-checked="${on}"><i>${I('check')}</i></span>${V.eg(T.M.tagOf(id).ef)}<span class="tx"><b style="font-weight:600" data-sk="${esc(id)}">${esc(name || T.M.tagOf(id).n)}</b></span><span class="lab">${why || T.M.whereOf(T.M.tagOf(id))}</span><span class="d" style="min-width:var(--list-num-w)">${why ? '' : T.PT.get(id) || ''}</span></button>`; };
		const finds = () => { const f = T.core.findSkillsByNameFragment(st.q, { searchableOnly: true }); return !f.query ? '' : f.total ? f.hits.map((h) => item(st.find, h.id, h.name)).join('') : '<p class="lab">見つかりません</p>'; };
		function askRow(r) {
			const i = st.rows.indexOf(r), L = (r.candidates || []).filter((c) => c.id !== r.chosen);
			return `<div class="sh-row"><div class="sh-h">${r.panelImage ? `<img src="${esc(r.panelImage)}" alt="読み取ったスキルパネル">` : ''}<span>${r.raw ? `「${esc(r.raw)}」` : '文字を読み取れませんでした'}</span><button type="button" class="u-btn s" data-a="sh-find" data-v="${i}" aria-expanded="${st.find === i}">${I('search')}探す</button></div>` +
				(r.chosen ? item(i, r.chosen) : '') + L.map((c) => item(i, c.id, c.name)).join('') +
				(st.find === i ? `<input class="u-input" id="us-shq" data-c="shq" placeholder="スキル名で検索" value="${esc(st.q)}"><div id="us-shl">${finds()}</div>` : '') + '</div>';
		}
		function panel() {
			const ok = st.rows.filter((r) => r.chosen && r.kind === 'exact'), near = st.rows.filter((r) => r.chosen && r.kind !== 'exact'), ask = st.rows.filter((r) => !r.chosen && (r.kind === 'review' || r.kind === 'none')), ids = new Set();
			const uniq = ok.filter((r) => !ids.has(r.chosen) && ids.add(r.chosen));
			return {
				title: 'スクショで追加', body: `<p class="sh-sum">${summary()}</p>` + status() +
					(ask.length ? `<div class="u-subtitle">要確認 ${ask.length}件</div>${ask.map(askRow).join('')}` : '') +
					(near.length ? `<div class="u-subtitle">完全一致ではない ${near.length}件</div>${near.map(askRow).join('')}` : '') +
					(uniq.length ? `<div class="u-subtitle">見つかったスキル ${uniq.length}種</div>${uniq.map((r) => item(st.rows.indexOf(r), r.chosen)).join('')}` : ''),
				foot: `<span class="lab">${st.pick.size}種</span><span class="sp"></span><button type="button" class="u-btn" data-a="impset"${busy() ? ' disabled' : ''}>選び直す</button><button type="button" class="u-btn p" data-a="sh-add"${st.pick.size ? '' : ' disabled'}>追加</button>`
			};
		}
		return {
			panel: panel, status: status, busy: busy,
			A: {
				impset() { T.pop('スクショで追加', '<p>ゲームの<b>「スキルセット詳細」画面</b>のスクショを選んでください。スクロールして撮った複数枚を、一度に選べます。金スキルは対象外です。</p><img class="sh-guide" src="img/skillset-guide-2026-09-14.webp" alt="スキルセット詳細画面の例"><button type="button" class="u-btn p" data-a="sh-file">スクショを選ぶ</button>', 'f'); },
				'sh-file'() { T.popHide(); T.bridge.call('pickSkillsetScreenshots'); },
				'sh-pick'(b) { const r = st.rows[+b.dataset.k], id = b.dataset.v; if (r.chosen !== id) { choose(r, id); if (st.find === +b.dataset.k) { st.find = -1; st.q = ''; } } else if (!st.pick.delete(id)) st.pick.add(id); T.Panel.draw(); },
				'sh-find'(b) { st.find = st.find === +b.dataset.v ? -1 : +b.dataset.v; st.q = ''; T.Panel.draw(); const q = T.$('#us-shq'); if (q) q.focus({ preventScroll: true }); },
				'sh-add'() { const ids = [...st.pick]; T.U.panel = null; T.bulk(() => mgr.ops.commitAddPlan('スクショ', { add: ids })); T.added(); T.draw(); }
			},
			input: { shq(e, box) { st.q = e.value; const l = box.querySelector('#us-shl'); if (l && !e.isComposing) l.innerHTML = finds(); } },
			isOpen: isOpen
		};
	};
})();
