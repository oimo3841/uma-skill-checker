/* js/pc/exam/view.js — UmaExam の①対象スキル・④結果の表の、画面の部品。数や文は model.js が今のページから読む。 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const exam = UmaPc.exam = UmaPc.exam || {};
	const view = exam.view = {};

	const P_SCOPE = [['default', '既定', ''], ['expanded', '対象を広げる', '既定に5種を足します'], ['curated', '対象を絞る', '既定から12種を外します'], ['efficiency', '効率を指定', '']];
	const MARKS = { sp70: ['★', 'sp70緑'], green: ['●', 'その他緑'], plain: ['●', 'その他の対象スキル'], factor: ['◆', 'シナリオ因子'], gene: ['◇', '遺伝子'] };

	/* コピー。今の画面の copySkillList() は隠れた入力欄を使うので呼べない。文は今の画面と同じものを、ここで写す。
	 * navigator.clipboard は断られることがあるので、だめなら execCommand、それもだめなら文を選んだ欄を出す */
	function copyText(shell, text, done) {
		const fallback = () => {
			const h = UmaPc.imp.view.h;
			const ta = h('textarea', { class: 'u-input ta', readonly: true });
			ta.value = text;
			const holder = shell.root.querySelector('.pc');
			holder.append(ta);
			ta.focus();
			ta.select();
			let ok = false;
			try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
			ta.remove();
			if (ok) { shell.toast(done); return; }
			shell.openPop('選んでコピーしてください', (box) => { box.append(ta); ta.focus(); ta.select(); });
		};
		if (!navigator.clipboard || !navigator.clipboard.writeText) { fallback(); return; }
		navigator.clipboard.writeText(text).then(() => shell.toast(done), fallback);
	}

	/* ---- ① 対象スキル ---- */
	view.target = function (root, model, shell) {
		const h = UmaPc.imp.view.h, kit = UmaPc.imp.view;
		const step = h('div', { class: 'step' });
		root.append(step);
		const head = h('div', {}), detail = h('div', { class: 'detail', 'aria-live': 'polite' });
		// 効率の区切りのバーは、今の画面のものをそのまま借りる（出し入れは今の画面がする）
		const eff = h('div', { class: 'effp' });
		const old = document.getElementById('eff-panel');
		if (old) shell.borrow(old, eff);
		const facts = h('div', { class: 'facts' });
		step.append(h('h2', {}, '対象スキル'), h('div', { class: 'sbody' }, head, detail, eff, facts));

		function showDetail(mode) {
			const d = model.scopeDetail(mode);
			detail.textContent = '';
			if (!d.title) { detail.textContent = d.text; return; }
			const cls = d.kind === 'added' ? 'dadd' : 'ddel';
			detail.append(h('b', {}, d.title), '：');
			d.names.forEach((n, i) => detail.append(i ? '・' : '', h('span', { class: cls, 'data-sk': model.skId(n) }, n)));
		}

		function popList(title, names) {
			shell.openPop(title + '（' + names.length + '種）', (box) => box.append(h('div', { class: 'tagl' }, names.map((n) => h('span', { 'data-sk': model.skId(n) }, n)))));
		}

		function registryBody(box) {
			box.textContent = '';
			const rows = model.registry();
			const sum = model.summary();
			const eff = model.scope() === 'efficiency';
			const kinds = new Set(rows.filter((r) => r.state !== 'eff').map((r) => model.markKind(r.name)));
			const legend = h('span', { class: 'legend' });
			if (!eff) Object.keys(MARKS).filter((k) => kinds.has(k)).forEach((k) => legend.append(h('span', {}, h('i', { class: 'mk k-' + k }, MARKS[k][0]), ' = ' + MARKS[k][1] + ' ' + rows.filter((r) => model.markKind(r.name) === k).length + '種　')));
			if (rows.some((r) => r.state === 'scopeAdded')) legend.append(h('br'), h('span', { class: 'reg-added' }, '下線'), ' = 「対象を広げる」で足したスキル');
			if (rows.some((r) => r.state === 'scopeRemoved')) legend.append(h('br'), h('span', { class: 'reg-removed' }, '取り消し線'), ' = 「対象を絞る」で対象から外したスキル（判定には使いません）');
			const lines = sum.rows.length;
			box.append(h('div', { class: 'r' }, legend, h('span', { class: 'sp' }),
				kit.button('効率の高い順', 'u-btn s' + (model.sortByEff() ? ' p' : ''), () => { model.toggleSort(); registryBody(box); }, { 'aria-pressed': String(model.sortByEff()) }),
				kit.button('スキル名をコピー（' + lines + '行）', 'u-btn p', () => copyText(shell, model.skillListText(), 'スキル名をコピーしました'))),
			h('div', { class: 'reg' }, rows.map((r) => {
				const kind = r.state === 'eff' ? null : model.markKind(r.name);
				const mark = r.state === 'eff' ? h('img', { alt: '', src: model.tierIcon(r.tier) }) : h('i', { class: 'mk k-' + (kind || '') }, kind && MARKS[kind] ? MARKS[kind][0] : '');
				const milli = r.milli === null || r.milli === undefined ? '' : model.effText(r.milli);
				return h('div', { title: r.name + (milli ? '　' + milli : '') + (r.provisional ? '（仮の値）' : '') + (r.isNew ? '（新しく足したスキル）' : '') }, mark, h('span', { class: r.state, 'data-sk': model.skId(r.name) }, r.name),
					r.isNew ? h('b', { class: 'mk-new' }, 'NEW') : null, milli && r.provisional ? h('b', { class: 'mk-prov' }, '仮') : null, milli ? h('em', {}, milli) : null);
			})));
		}

		return function () {
			const scope = model.scope(), chips = model.chips(), sum = model.summary(), factors = model.factors();
			const key = JSON.stringify([scope, chips, sum.skills, sum.extra, P_SCOPE.map((s) => model.scopeCount(s[0])), factors.map((f) => f.on)]);
			kit.keyed(head, key, () => {
				head.append(h('div', { class: 'chips' }, h('span', { class: 'c70' }, chips.sp70), h('span', { class: 'cg' }, chips.green),
					null,
					h('span', { class: 'sp' }), h('b', { class: 'now' }, '対象 ' + sum.skills + '種' + sum.extra)),
				h('div', { class: 'opts' }, P_SCOPE.map((s) => {
					const input = h('input', { type: 'radio', name: 'scope', value: s[0], onchange: () => model.setScope(s[0]), onfocus: () => showDetail(s[0]), onblur: () => showDetail(null) });
					input.checked = scope === s[0];
					return h('label', { class: 'opt' + (scope === s[0] ? ' on' : ''), 'data-scope': s[0], onmouseenter: () => showDetail(s[0]), onmouseleave: () => showDetail(null) },
						input, h('span', {}, h('b', {}, s[1] + '（' + model.scopeCount(s[0]) + '種）'), s[2] ? h('small', {}, s[2]) : null),
						s[0] === 'efficiency' ? kit.button('?', 'u-btn s help', (e) => { e.preventDefault(); shell.openPop('効率を指定', (box) => box.append(h('p', { class: 'pre' }, model.effHelp())), undefined, { width: 420 }); }, { 'aria-label': '効率を指定の説明' }) : null);
				})));
				facts.textContent = '';
				facts.append.apply(facts, factors.map((f) => h('span', { class: 'fc' },
					kit.check(f.label, f.on, (v) => model.setFactor(f.key, v)), h('i', {}, f.names.length + '種'),
					kit.button('?', 'u-btn s help', () => popList(f.label, f.names), { 'aria-label': f.label + 'の一覧を見る' }))));
				facts.append(h('span', { class: 'sp' }), kit.button('対象スキルの一覧・コピー', 'u-btn s', () => {
					const s = model.summary();
					shell.openPop('対象スキル' + s.skills + '種' + s.extra + 'の一覧', (box) => registryBody(box));
				}, { 'data-open': 'reg' }));
				showDetail(null);
			});
			detail.hidden = scope === 'efficiency';
		};
	};

	/* ---- ④ 外へ出す・人ごとの数・表 ---- */
	/** current() は見ている親セット（0・1）。「3人」はその親セット、「6人」は読んだ全員 */
	/* source … 因子選択の列を並べるとき { ready(), columns(), labels(), rows(ks), counts(ks) }。無ければ因子一覧の人 */
	view.table = function (root, model, imp, shell, current, source, actions) {
		const h = UmaPc.imp.view.h, kit = UmaPc.imp.view;
		const state = { q: '', filter: model.firstFilter || 'all', six: false, sort: 'list' };
		const pp = h('div', { class: 'pp' }), bar = h('div', { class: 'view-bar' });
		const board = h('div', { class: 'board' });
		const hits = h('span', { class: 'hits' });
		root.append(bar, pp, board);

		const q = h('input', { class: 'u-input s', placeholder: 'スキル名で絞り込む…', oninput: () => { state.q = q.value.trim(); update(); } });

		/* 表に出す人。見ている親セットの人か、読んだ全員 */
		const bothRead = () => { if (source) return false; const all = imp.readIndexes(); return all.some((k) => k < 3) && all.some((k) => k >= 3); };
		const labelsNow = () => (source ? source.labels() : imp.labels());
		const rowsOf = (ks) => (source ? source.rows(ks) : model.rows(ks));
		function people() {
			if (source) return source.columns();
			const all = imp.readIndexes();
			if (state.six && bothRead()) return all;
			const mine = all.filter((k) => Math.floor(k / 3) === current());
			return mine.length ? mine : all;
		}

		const star = (v) => (v === undefined ? h('span', { class: 'stars n' }, '−') : v === null ? h('span', { class: 'stars n' }, '?') : h('span', { class: 'stars' }, h('i', {}, '★'.repeat(v)), '★'.repeat(3 - v)));

		function renderBoard(ks) {
			let list = rowsOf(ks).map((r) => Object.assign(r, { total: r.vals.reduce((a, v) => a + (typeof v === 'number' ? v : v === null ? model.unread || 0 : 0), 0), any: r.vals.some((v) => v !== undefined) }));
			const key = model.filterKey; // 今の画面と同じそろえ方（丸の3種・全角半角・かな）
			list = list.filter((x) => (!state.q || key(x.name).includes(key(state.q))) && (state.filter === 'all' || (state.filter === 'found' ? x.any : !x.any)));
			// レース因子・その他因子はスキルと分け、並べ替えても組は混ぜない
			const order = { race: 0, skill: 1, other: 2 };
			if (state.sort === 'total') list.sort((a, b) => order[a.group] - order[b.group] || b.total - a.total);
			// 因子選択は、選んだ列の★が多い順（その列を外したらリスト順に戻る）
			if (source && state.sort !== 'list') {
				const i = ks.indexOf(Number(state.sort));
				if (i < 0) state.sort = 'list';
				else list.sort((a, b) => order[a.group] - order[b.group] || (typeof b.vals[i] === 'number' ? b.vals[i] : -1) - (typeof a.vals[i] === 'number' ? a.vals[i] : -1));
			}
			model.count(hits, ks, list, state, rowsOf);
			const headOf = (x) => (x.group === 'race' ? 'レース因子' : x.group === 'other' ? 'その他因子' : list.some((r) => r.group === 'race') ? 'スキル' : '');
			const total = !source && ks.length >= 2;
			const width = board.clientWidth || 900;
			/* 因子選択は列が多いので、4列を超えたら1列を狭くして名前の幅を残す */
			const narrow = source && ks.length > 4;
			const one = source ? 140 + ks.length * (narrow ? 36 : 46) : 150 + ks.length * 30 + (total ? 26 : 0);
			const cols = Math.max(1, Math.floor((width - 14) / (one + 6)));
			const items = [];
			list.forEach((x, i) => { const t = headOf(x); if (t && (!i || list[i - 1].group !== x.group)) items.push({ head: t }); items.push(x); });
			const per = Math.ceil(items.length / cols) || 1;
			const labels = labelsNow();
			const edge = (i) => (!source && i && ks[i] >= 3 && ks[i - 1] < 3 ? ' bd' : ''); // 親Aセットと親Bセットの境
			const sig = JSON.stringify([ks, cols, total, list.map((r) => [r.name, r.group, r.vals])]);
			kit.keyed(board, sig, () => {
				if (!list.length) { board.append(h('div', { class: 'u-empty' }, '該当するスキルが見つかりません')); return; }
				for (let c = 0; c < cols && c * per < items.length; c++) {
					const col = h('div', { class: 'col' + (total ? '' : ' one') + (narrow ? ' many' : '') }, h('div', { class: 'h' }, h('span', {}, 'スキル名'), ks.map((k, i) => h('span', { class: (!source && k >= 3 ? 'pb' : 'pa') + edge(i) }, labels[k])), total ? h('span', {}, '★計') : null));
					col.style.setProperty('--n', ks.length);
					items.slice(c * per, (c + 1) * per).forEach((x) => col.append(x.head ? h('div', { class: 'grp' }, x.head) : h('div', { class: 'row' + (x.group === 'skill' ? '' : ' fac') },
						model.nameEl ? model.nameEl(x) : h('span', { class: 'nm', title: x.name, 'data-sk': model.skId(x.name) }, h('i', { class: 'mk k-' + (x.kind || '') }, x.kind && MARKS[x.kind] ? MARKS[x.kind][0] : ''), x.name),
						x.vals.map((v, i) => { const e = star(v); if (edge(i)) e.classList.add('bd'); return e; }), total ? h('b', {}, String(x.total)) : null)));
					board.append(col);
				}
				// 入りきらない名前は、字の間を詰めてから少し小さくする
				board.querySelectorAll('.nm').forEach((n) => {
					if (n.scrollWidth > n.clientWidth + 1) n.classList.add('tight');
					if (n.scrollWidth > n.clientWidth + 1) n.classList.add('tighter');
				});
			});
		}

		function update() {
			if (source ? !source.ready() : !imp.hasResult()) return;
			const all = source ? source.columns() : imp.readIndexes();
			const ks = people();
			const labels = labelsNow();
			const counts = source ? source.counts(ks) : model.counts(ks);
			kit.keyed(pp, JSON.stringify(counts), () => counts.forEach((c) => pp.append(h('div', { class: !source && c.k >= 3 ? 'pB' : 'pA' },
				h('b', {}, labels[c.k]), h('span', {}, '検出 ', h('em', {}, c.found), c.more || ''),
				c.sp70Max === undefined ? null : [h('span', { class: 'c70' }, 'sp70緑 ' + c.sp70 + '/' + c.sp70Max), h('span', { class: 'cg' }, '緑 ' + c.green + '/' + c.greenMax)],
				c.lists.map((l) => (l[1] ? h('span', { class: 'fl' }, h('small', {}, l[0]), l[1].items.map((x) => h('i', { title: x.text }, x.text)), l[1].more ? h('i', {}, '他') : null) : null))))));
			const found = ks.length <= 1 ? ['検出のみ', '未検出のみ'] : ['検出あり', '全員未検出'];
			kit.keyed(bar, JSON.stringify([state.filter, state.six, state.sort, model.countMode && [model.countMode(), model.green59Max()], all, source && labels]), () => {
				bar.append(h('b', { class: 'view-h' }, '★の数'),
					...(actions ? actions() : []),
					bothRead() ? kit.seg([[false, '3人'], [true, '6人']], state.six, (v) => { state.six = v; update(); }) : '',
					kit.seg([['all', 'すべて'], ['found', found[0]], ['none', found[1]]], state.filter, (v) => { state.filter = v; update(); }),
					hits, h('span', { class: 'sp' }),
					...(!model.countMode ? [] : [kit.seg([['equivalence', '実質' + model.green59Max() + '種（既定）'], ['individual', '59種個別']], model.countMode(), (v) => model.setCountMode(v)),
					kit.button('?', 'u-btn s', () => shell.openPop('ハイライトの補足', (b) => b.append(h('p', {}, '※「〇〇の目覚め」系スキルは、実質53種モードでは対応する緑スキルとペアで1カウントします。')), undefined, { width: 300 }), { 'aria-label': 'ハイライトの補足を見る' })]),
					source ? h('select', { class: 'u-input xsort', 'aria-label': '並び順', onchange: (e) => { state.sort = e.target.value; update(); } },
						h('option', { value: 'list' }, 'リスト順'),
						all.map((k) => h('option', { value: String(k), selected: state.sort === String(k) }, labels[k] + 'の★の多い順')))
						: kit.seg([['list', 'リスト順'], ['total', '★の多い順']], state.sort, (v) => { state.sort = v; update(); }),
					q);
			});
			renderBoard(ks);
		}
		return update;
	};
})();
