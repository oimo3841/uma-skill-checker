/* js/sp/umastar/extras.js — 進化・条件で検索・スクショで追加の欄。中身と操作はつなぎの出口から受け取る。見た目は仮 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc;

	V.makeExtras = function (T) {
		const R = () => T.bridge.roster.ops, S = () => T.bridge.sets.ops, search = () => S().search;
		const el = () => T.root.querySelector('#us-pan');
		const check = (a, v, on, body, dis) => `<button type="button" class="u-listitem${dis ? ' no' : ''}" role="checkbox" aria-checked="${!!on}"${dis ? ' disabled' : ''} data-a="${a}" data-v="${esc(v)}"><span class="u-check" aria-checked="${!!on}"><i>${UmaPc.icon('check')}</i></span><span class="tx">${body}</span></button>`;
		const nm = (id) => `<b class="us-sn${T.Ev.tone(id)}">${esc(T.nameOf(id))}</b>`;
		function frame(title, body, foot) {
			const box = el(), old = box.querySelector('.u-panelbody'), keep = old && box.dataset.t === T.U.panel.t ? old.scrollTop : 0;
			const act = T.root.activeElement, wasD = act && act.id === 'us-dist', at = wasD ? act.selectionStart : 0;
			box.dataset.t = T.U.panel.t;
			box.innerHTML = `<div class="u-panel u-paper z-r" role="region" aria-label="${esc(title)}"><div class="u-panelhead"><h2>${esc(title)}</h2><button type="button" class="x" data-a="close" aria-label="閉じる">${UmaPc.icon('close')}</button></div><div class="u-panelbody">${body}</div>${foot ? `<div class="u-panelfoot">${foot}</div>` : ''}</div>`;
			box.querySelector('.u-panelbody').scrollTop = keep;
			const d = box.querySelector('#us-dist');
			if (d && wasD) { d.focus({ preventScroll: true }); d.setSelectionRange(at, at); }
		}

		/* ---- 進化 ---- */
		/** 合わない語を赤くする */
		function marked(line, ranges) {
			let out = '', last = 0;
			(ranges || []).forEach(([a, b]) => { out += esc(line.slice(last, a)) + `<em class="us-ng">${esc(line.slice(a, b))}</em>`; last = b; });
			return out + esc(line.slice(last));
		}
		function evo() {
			const v = R().evoView();
			if (!v) return frame('進化スキル', '<p class="lab">進化のデータを読み込んでいます</p>');
			const radio = (base, id, on, off, body) => `<button type="button" role="radio" aria-checked="${!!on}" data-a="evp" data-k="${esc(base)}" data-v="${esc(id)}"${off ? ' disabled' : ''}><span class="u-radio"></span><span>${body}</span></button>`;
			const a = v.a.map((x) => `<div class="u-choice" role="radiogroup"><h4>${nm(x.baseId)}</h4>${x.targets.map((t) => radio(x.baseId, t.id, t.on, t.off, `<b class="us-sn us-evo">${esc(T.nameOf(t.id))}</b><br><small>${marked(t.line || '', t.marks && t.marks.lineRanges)}</small>${t.missing && t.missing.length ? `<br><small class="us-ng">元のスキルが無い：${esc(t.missing.map(T.nameOf).join('・'))}</small>` : ''}`)).join('')}${radio(x.baseId, 'none', x.choice === 'none', false, '進化しない')}</div>`).join('');
			const b = v.b && v.b.entries.length ? `<div class="u-subtitle">シナリオ（選択 ${v.b.picked}／${v.b.limit}）</div>` + v.b.entries.map((x) => check('evq', x.baseId, x.on, `<b class="us-sn us-evo">${esc(T.nameOf(x.id))}</b><small>元: ${esc(T.nameOf(x.baseId))}${x.line ? ' / ' + esc(x.line) : ''}${x.off && x.reason ? ' ' + esc(x.reason) : ''}</small>`, x.off && !x.on)).join('') : '';
			frame(`進化スキル ${v.picked}／${v.max}`, (v.condition ? `<p class="us-cond">${esc(v.condition)}</p>` : '') + a + b || '<p class="lab">進化できるスキルがありません</p>');
			if (v.b && v.b.entries.length) R().markEvoSeen();
		}
		function setEvo(base, id) {
			const v = R().evoView();
			if (R().evoSetChoices({ [base]: id }, { undo: true }) === false) { const e = v.b.entries.find((x) => x.baseId === base); T.toast((e && e.reason) || 'この進化は選べません', 'warn'); }
			T.Panel.draw();
		}
		function toggleEvo(base) {
			const e = R().evoView().b.entries.find((x) => x.baseId === base);
			if (e) setEvo(base, e.on ? 'none' : e.id);
		}

		/* ---- 条件で検索 ---- */
		function cond() {
			const p = T.U.panel;
			if (!p.ready) return frame('条件で検索', '<p class="lab">読み込み中…</p>');
			const s = search().view();
			const chip = (a, k, v, on, body) => `<button type="button" class="u-chip" data-a="${a}" data-k="${esc(k)}" data-v="${esc(v)}" aria-pressed="${!!on}">${body}</button>`;
			const axes = s.axes.map((x) => `<div class="u-subtitle">${esc(x.label)}</div><div class="u-chips">${x.options.map((o) => chip('cax', x.key, o.value, o.on, esc(o.label))).join('')}</div>${x.distance ? `<input class="u-input" id="us-dist" data-c="dist" inputmode="numeric" placeholder="距離（m）" aria-label="距離（m）" value="${esc(x.distance.text || '')}">${x.distance.message ? `<p class="us-cond">${esc(x.distance.message)}</p>` : ''}` : ''}`).join('');
			const ex = [s.low ? chip('clow', '', '', s.low.on, esc(s.low.label)) : '', s.position ? chip('cpos', '', '', s.position.on, esc(s.position.label)) : ''].join('');
			const open = s.rows.filter((r) => !r.blocked);
			p.pick.forEach((id) => { if (!open.some((r) => r.id === id)) p.pick.delete(id); });
			const rows = s.rows.slice(0, p.lim).map((r) => check('cpick', r.id, p.pick.has(r.id), `${nm(r.id)}${r.blocked ? `<small>${esc(r.blocked)}</small>` : ''}`, !!r.blocked)).join('');
			frame('条件で検索', `${axes}${ex ? `<div class="u-chips">${ex}</div>` : ''}<div class="lab">${s.count}件</div>${rows}${s.rows.length > p.lim ? '<button type="button" class="u-btn s" data-a="cmore">もっと見る</button>' : ''}`,
				`<button type="button" class="u-btn s" data-a="call"${open.length ? '' : ' disabled'}>すべて選ぶ</button><button type="button" class="u-btn s" data-a="cclr">条件を消す</button><span class="sp"></span><button type="button" class="u-btn p" data-a="cadd"${p.pick.size ? '' : ' disabled'}>${p.pick.size}種を追加</button>`);
		}
		async function openCond() {
			const p = { t: 'cond', pick: new Set(), lim: 60, ready: false };
			T.open(p);
			await search().open();
			p.ready = true;
			if (T.U.panel === p) T.Panel.draw();
		}

		/* ---- スクショで追加 ---- */
		function shot() {
			const p = T.U.panel, r = p.res, img = T.bridge.screenshots.guideImage;
			if (!r) return frame('スクショで追加', `${img ? `<img class="us-guide" alt="撮る画面の見本" src="${esc(img)}">` : ''}<input type="file" id="us-files" accept="image/*" multiple hidden>${p.progress ? `<p class="lab" role="status">${esc(p.progress)}</p>` : '<button type="button" class="u-btn p us-wide" data-a="shotpick">スクショを選ぶ</button>'}`);
			const rows = r.rows.filter((x) => x.matchedId).map((x) => check('hpick', x.matchedId, p.pick.has(x.matchedId), `${x.panelImage ? `<img class="us-cut" alt="" src="${esc(x.panelImage)}">` : ''}${nm(x.matchedId)}${x.raw && !x.autoAccepted ? `<small>読み取り：${esc(x.raw)}</small>` : ''}${T.S.plan.includes(x.matchedId) ? '<small>追加済み</small>' : ''}`, T.S.plan.includes(x.matchedId))).join('');
			const bad = (r.unreadable || []).map((u) => (u.panelImage ? `<img class="us-cut" alt="読み取れなかったスキルパネル" src="${esc(u.panelImage)}">` : '')).join('');
			frame('スクショで追加', `${r.summary ? `<p class="us-note">${esc(r.summary)}</p>` : ''}${(r.notes || []).map((n) => `<p class="us-cond">${esc(n)}</p>`).join('')}${rows || '<p class="lab">追加できるスキルはありません</p>'}${bad ? `<div class="u-subtitle">文字を読み取れなかったスキルパネル</div>${bad}` : ''}`,
				`<span class="lab">${p.pick.size}種</span><span class="sp"></span><button type="button" class="u-btn p" data-a="hadd"${p.pick.size ? '' : ' disabled'}>追加する</button>`);
		}
		async function read(files) {
			const p = T.U.panel;
			if (!files.length || !p || p.t !== 'shot') return;
			const draw = () => { if (T.U.panel === p) T.Panel.draw(); };
			p.progress = '読み取り中…';
			draw();
			UmaPc.lockSwitch(true);
			let r = null;
			try { r = await T.bridge.screenshots.read(files, (text) => { p.progress = text; draw(); }); } finally { UmaPc.lockSwitch(false); }
			p.progress = '';
			if (!r || r.error) { if (r) T.toast(r.error, 'warn'); draw(); return; }
			p.res = r;
			p.pick = new Set(r.rows.filter((x) => x.matchedId && x.autoAccepted && !T.S.plan.includes(x.matchedId)).map((x) => x.matchedId));
			draw();
		}

		const flip = (set, v) => { if (!set.delete(v)) set.add(v); T.Panel.draw(); };
		const add = (mode) => { const ids = [...T.U.panel.pick]; T.U.panel = null; S().addFound(mode, ids); T.sync(); T.draw(); };
		const redraw = () => T.Panel.draw();
		const actions = {
			evp(b) { setEvo(b.dataset.k, b.dataset.v); }, evq(b) { toggleEvo(b.dataset.v); },
			cond() { openCond(); }, cax(b) { const on = b.getAttribute('aria-pressed') !== 'true'; const x = search().view().axes.find((a) => a.key === b.dataset.k), o = x.options.find((q) => String(q.value) === b.dataset.v); search().set(x.key, o.value, on); redraw(); },
			clow(b) { search().setLow(b.getAttribute('aria-pressed') !== 'true'); redraw(); }, cpos(b) { search().setPosition(b.getAttribute('aria-pressed') !== 'true'); redraw(); },
			cpick(b) { flip(T.U.panel.pick, b.dataset.v); }, cmore() { T.U.panel.lim += 100; redraw(); }, call() { search().view().rows.forEach((r) => { if (!r.blocked) T.U.panel.pick.add(r.id); }); redraw(); }, cclr() { search().clear(); redraw(); }, cadd() { add('filter'); },
			shotadd() { T.open({ t: 'shot', pick: new Set() }); }, shotpick() { el().querySelector('#us-files').click(); }, hpick(b) { flip(T.U.panel.pick, b.dataset.v); }, hadd() { add('ocr'); }
		};
		/** 入力欄の変化（距離・画像） */
		function change(e) {
			const t = e.target;
			if (t.id === 'us-dist') { search().setDistance(t.value); redraw(); }
			if (t.id === 'us-files') { read([...t.files]); t.value = ''; }
		}
		return { panels: { evo: evo, cond: cond, shot: shot }, actions: actions, change: change };
	};
})();
