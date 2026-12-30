/* js/sp/umastar/events.js — イベントの中身と選ぶボタン（カードごとの欄と、まとめて選ぶ一覧で同じもの）。見た目は仮 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc;

	V.makeEvents = function (T) {
		const res = () => T.D.res, list = (name) => res()[name] || [];
		const name = (id) => T.nameOf(id);
		const row = (id) => T.M.ptRow(id) || {};
		/** 金スキルと進化スキルは、名前の地の色で分かるようにする */
		const kind = (id) => (T.D.evo.has(id) || /^ev/.test(id) ? ' us-evo' : (T.X.findSkill(id) && row(id).rarity === 'gold') ? ' us-gold' : '');
		/** 金・進化の地と、回復・緑・デバフの名前の色 */
		const tone = (id) => { const t = ['heal', 'passive', 'debuff'].find((k) => T.M.tagOf(id).ef.includes(k)); return kind(id) + (t ? ' t-' + t : ''); };
		const skill = (s) => `<span class="us-sn${tone(s.skillId)}">${esc(name(s.skillId))}${s.hintLevel != null ? ' Lv' + s.hintLevel : ''}${row(s.skillId).pt != null ? `<small> ${row(s.skillId).pt}Pt</small>` : ''}</span>`;
		const skills = (L) => (L || []).map(skill).join(' ') || '（スキルなし）';
		const radio = (a, k, v, on, body) => T.Panel.radio(a, k, v, on, body);
		const head = (e, mark, extra) => `<h4>${mark ? '<span class="us-bang" title="' + mark + '">!</span> ' : ''}<span>${T.Panel.evName(e)}${extra || ''}</span></h4>`;
		const cond = (e) => (e.condition ? `<p class="us-cond">${esc(e.condition)}</p>` : '');
		const mine = (k, name2) => list(name2).filter((e) => e.memberKey === k);

		/** 選んでいないイベントと、まだ確かめていない条件つきのイベントの件数 */
		const count = (k) => (k === undefined ? list('events') : mine(k, 'events')).filter((e) => e.pending).length + (k === undefined ? list('acquireEvents') : mine(k, 'acquireEvents')).filter((e) => e.unseen).length;

		function html(k) {
			const acq = mine(k, 'acquireEvents'), acqKeys = new Set(acq.map((e) => e.eventKey));
			const ch = mine(k, 'events').filter((e) => e.type !== 'fixed').map((e) => `<div class="u-choice" role="radiogroup">${head(e, e.pending ? '未選択' : '', e.chosen !== null && e.chosen !== undefined && e.auto ? ' <span class="us-auto">自動</span>' : '')}${acqKeys.has(e.eventKey) ? '' : cond(e)}${e.choices.map((c) => radio('evc', e.eventKey, c.index, e.chosen === c.index, `<b>${esc(c.label || '選択肢' + (c.index + 1))}</b>${c.state ? ' <small>' + (c.state === 'linked' ? '編成時' : '非編成時') + '</small>' : ''} ${skills(c.skills)}`)).join('')}</div>`);
			const rs = mine(k, 'resultEvents').map((e) => `<div class="u-choice" role="radiogroup"><h4><span>${T.Panel.evName(e)}の結果</span></h4>${Array.from({ length: e.count }, (x, i) => { const c = e.multi ? (mine(k, 'events').find((q) => q.eventKey === e.eventKey) || {}).chosen : 0, L = (e.byChoice[c == null ? 0 : c] || e.byChoice.find(Boolean) || [])[i]; return radio('evr', e.eventKey, i, e.pos === i, `結果${i + 1}：${skills(L)}`); }).join('')}</div>`);
			const ac = acq.map((e) => `<div class="u-choice" role="radiogroup">${head(e, e.unseen ? '未確認' : '')}${e.note ? `<p class="us-cond">${esc(e.note)}</p>` : ''}${e.options.map((o, i) => radio('eva', e.eventKey, i, e.stage === i, (o.label ? `<b>${esc(o.label)}</b> ` : '') + skills(o.skills))).join('')}${radio('eva', e.eventKey, '', e.stage === null, '取得しない')}</div>`);
			// 必ず得られるイベント（条件つき・共通の固定）は、条件と中身を読むだけ
			const fx = mine(k, 'infoEvents').concat(mine(k, 'fixedEvents')).map((e) => `<div class="u-choice">${head(e, '', ' <span class="us-auto">確定</span>')}${cond(e)}<p class="us-cond">${skills(e.skills)}</p></div>`);
			return ch.concat(rs, ac, fx).join('');
		}
		/** 条件つきの取得は、開いて見せたら確かめた扱いにする（今の画面の小窓と同じ。中身は変えない） */
		function seen(k) {
			if (list('acquireEvents').some((x) => (k === undefined || x.memberKey === k) && x.unseen)) T.bridge.roster.ops.markAcquireSeen();
		}
		const label = (k) => (k === 0 ? '育成ウマ娘' : (T.D.members.find((m) => m.key === k) || {}).shortLabel || k);
		/** まとめて選ぶ一覧（編成の並びの順。イベントの無い人は出さない） */
		function all() {
			const keys = [...new Set(T.D.members.map((m) => m.key))];
			return keys.map((k) => { const h = html(k); return h ? `<div class="u-subtitle">${esc(label(k))}</div>${h}` : ''; }).join('') || '<p class="lab">イベントはありません</p>';
		}
		return { html: html, all: all, count: count, seen: seen, tone: tone };
	};
})();
