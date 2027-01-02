/* js/pc/exam/model.js — UmaExam の対象スキル・結果の表・外へ出すの、画面に触らない処理。
 * 数え方・照合・保存は今のページの関数が行う。ここは読むことと、呼ぶことだけ。画面の要素や幅は書かない。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const exam = UmaPc.exam = UmaPc.exam || {};

	exam.createModel = function (bridge) {
		const g = (n) => bridge.get(n);
		const el = (id) => document.getElementById(id);
		const text = (id) => { const e = el(id); return e ? e.textContent.trim() : ''; };
		const shown = (id) => { const e = el(id); return !!e && !e.hidden && !e.classList.contains('hidden'); };
		const setting = (fn) => { fn(); bridge.changed(); };

		const factors = [
			{ key: 'scenario', label: 'シナリオ因子', list: () => g('SCENARIO_INHERITANCE_FACTORS'), on: () => g('selectedScenarioFactors').size > 0, set: (v) => g('setScenarioFactorsAll')(v) },
			{ key: 'gene', label: '遺伝子', list: () => g('APTITUDE_GENES'), on: () => g('selectedGenes').size > 0, set: (v) => g('setAptitudeGenesAll')(v) },
			{ key: 'race', label: 'レース因子', list: () => g('RACE_FACTORS'), on: () => g('raceFactorsOn'), set: (v) => g('setRaceFactorsOn')(v) },
			{ key: 'other', label: 'その他因子', list: () => g('OTHER_FACTORS'), on: () => g('otherFactorsOn'), set: (v) => g('setOtherFactorsOn')(v) }
		];

		const model = {
			/* ---- ① 対象スキル ---- */
			scope: () => g('targetScopeMode'),
			setScope: (v) => setting(() => g('setTargetScopeMode')(v)),
			scopeCount: (v) => text('scope-count-' + v),
			chips: () => ({ sp70: text('badge-sp70-count'), green: text('badge-green59-count'), added: g('EXPANDED_EXTRA_SKILL_NAMES').length, removed: g('CURATED_EXCLUDED_IDS').length }),
			summary: () => { const s = g('targetListSummary')(); return { skills: s.skills, extra: g('targetListExtraNote')(s), rows: s.rows }; },
			/** 「広げる」「絞る」の足す／外すスキル名。mode は触れている選択肢（null で選んでいるもの） */
			scopeDetail: function (mode) {
				g('previewScopeDetail')(mode);
				const box = el('scope-detail');
				const out = { kind: box.classList.contains('scope-detail--added') ? 'added' : box.classList.contains('scope-detail--removed') ? 'removed' : '', title: '', names: [], text: box.textContent.trim() };
				const title = box.querySelector('.scope-detail-title');
				if (title) out.title = title.textContent;
				box.querySelectorAll('.scope-detail-name').forEach((n) => out.names.push(n.textContent));
				return out;
			},
			effHelp: () => g('EFF_HELP_TEXT'),
			factors: () => factors.map((f) => ({ key: f.key, label: f.label, names: f.list(), on: !!f.on() })),
			setFactor: (key, on) => setting(() => factors.find((f) => f.key === key).set(on)),
			/** 対象スキルが変わったかを見るための印 */
			targetKey: () => JSON.stringify([g('targetScopeMode'), factors.map((f) => !!f.on()), g('effTiers'), g('effBounds'), g('skillList').length]),

			/* ---- 一覧とコピー ---- */
			registry: () => g('buildSkillRegistryRows')(true),
			markKind: (name) => g('skillMarkKind')(name),
			skId: (name) => g('examSkillId')(name),
			sortByEff: () => g('registrySortByEff'),
			toggleSort: () => g('toggleRegistrySort')(),
			effText: (milli) => g('effFormat')(milli),
			tierIcon: (tier) => g('EFF_TIER_ICON_SRCS')[tier],
			/** 今の画面の「スキル名をコピー」と同じ文 */
			skillListText: () => { g('renderSkillCopyTextarea')(); return el('skill-copy-textarea').value; },

			/* ---- ④ 結果の表 ---- */
			countMode: () => g('countMode'),
			setCountMode: (v) => setting(() => g('setCountMode')(v)),
			green59Max: () => g('effectiveGreen59EquivalenceMax')(),
			/** 人ごとの数。indexes は人の番号 */
			counts: function (indexes) {
				const sp70 = new Set(g('effectiveBaseIds')(g('SP70_GREEN_17_IDS')));
				const green = new Set(g('effectiveBaseIds')(g('GREEN_59_IDS')));
				const eq = g('countMode') === 'equivalence';
				const max = eq ? g('effectiveGreen59EquivalenceMax')() : green.size;
				return indexes.map((k) => ({
					k: k, found: text('stat-found-' + (k + 1)),
					sp70: g('countCategory')(k, sp70, false), sp70Max: sp70.size,
					green: g('countCategory')(k, green, eq), greenMax: max,
					// 対象に入れていないか、その人で1つも見つからないときは null（今の画面もカードを出さない）
					lists: [['シナリオ因子', g('scenarioFactorHighlight')(k)], ['遺伝子', g('aptitudeGeneHighlight')(k)]]
				}));
			},
			/** 表の行。並びは今の画面と同じ：レース因子 → スキル・シナリオ因子・遺伝子 → その他因子 */
			rows: function (indexes) {
				const race = g('resultRaceRows')(indexes, g('RACE_FACTORS'), g('raceFactorsOn')).map((r) => ({ name: r.name, vals: r.vals, group: 'race', kind: '' })); // レース因子・その他因子は印なし（◆はシナリオ因子だけ）
				const skills = g('resultSkillList')().map((name) => ({ name: name, vals: indexes.map((k) => g('starsFor')(k, name)), group: 'skill', kind: g('skillMarkKind')(name) }));
				const other = g('resultRaceRows')(indexes, g('OTHER_FACTORS'), g('otherFactorsOn')).map((r) => ({ name: r.name, vals: r.vals, group: 'other', kind: '' }));
				return race.concat(skills, other);
			},
			/** 因子選択の列ごとの★と数。まだ読んでいなければ null */
			selectRead: () => g('factorSelectRead'),
			/** 因子選択の表の行。columns は列（選択肢）の番号 */
			selectRows: function (columns) {
				const read = g('factorSelectRead');
				const of = (key, name) => columns.map((k) => { const m = read.options[k] && read.options[k][key]; return m && m.has(name) ? m.get(name) : undefined; });
				const extra = (names, group) => names.map((name) => ({ name: name, vals: of('races', name), group: group, kind: '' })).filter((r) => r.vals.some((v) => v !== undefined));
				const skills = read.list.map((name) => ({ name: name, vals: of('stars', name), group: 'skill', kind: g('skillMarkKind')(name) }));
				return extra(g('RACE_FACTORS'), 'race').concat(skills, extra(g('OTHER_FACTORS'), 'other'));
			},
			/** 「該当 N／全 M 種」を el に出す。数え方は今の画面と同じ（レース因子・その他因子は別に数える）。全文はカーソルを当てたときに出す */
			count: function (el, indexes, shownRows, state, rowsOf) {
				const n = (g) => shownRows.filter((r) => r.group === g).length;
				const all = (rowsOf || model.rows)(indexes).filter((r) => r.group === 'skill').length;
				const names = indexes.length <= 1 ? { all: 'すべて', found: '検出のみ', none: '未検出のみ', miss: '未検出のみ' } : { all: 'すべて', found: '検出あり', none: '全員未検出', miss: '全員未検出' };
				const extra = (n('race') ? '＋レース因子' + n('race') + '種' : '') + (n('other') ? '＋その他因子' + n('other') + '種' : '');
				el.textContent = n('skill') + '／' + all + '種';
				el.title = '「' + names[state.filter] + '」に該当: ' + n('skill') + '種' + extra + (state.q ? '（絞り込みキーワード適用後）' : '') + ' / 全' + all + '種中';
			},
			// 今の画面の文は段を番号で呼ぶ。この画面に番号は無いので、名前にする
			staleNote: function () { const e = el('result-stale-note'); return e && !e.hidden ? e.textContent.trim().replace(/^①の/, '対象') : ''; },

			/* ---- 外へ出す ---- */
			outputs: () => ({
				melopA: shown('melop-copy-btn-A'), melopB: shown('melop-copy-btn-B'), score: shown('score-copy-btn'),
				melopNote: shown('melop-copy-note') ? text('melop-copy-note') : '', scoreNote: shown('score-copy-note') ? text('score-copy-note') : ''
			}),
			filterKey: (text) => g('skillFilterKey')(text),
			copyStars: () => g('copyToClipboard')(),
			copyMelop: (set) => g('copyMelopSet')(set),
			copyScore: () => g('copyForScoreCalc')(),
			pasteData: () => { const e = el('copy-data'); return e ? e.value : ''; },
			deckSets: () => g('deckAlphaUnsentSets')().map((s) => ({ set: s, people: g('deckAlphaSendIndexes')(s).length })),
			/* 開き直して戻った結果は、起こさないと登録のあとの表示が変わらない（README の9） */
			deckSend: (set) => { g('wakeDeckSend')(); g('sendSetToDeckAlpha')(set); },

			/* ---- 設定 ---- */
			melop: () => g('melopModeEnabled'),
			setMelop: (v) => setting(() => g('setMelopMode')(v)),
			score: () => g('scoreModeEnabled'),
			setScore: (v) => setting(() => g('setScoreMode')(v)),
			stitchShow: () => Object.assign({}, g('stitchShow')),
			setStitchShow: (k, v) => setting(() => g('setStitchShow')(k, v)),
			marks: () => (g('targetScopeMode') === 'efficiency' ? g('effShoesEnabled') : g('attrIconsEnabled')),
			setMarks: (v) => setting(() => g('setAttrIcons')(v)),
			/** 高度な解析オプション（今の画面のチェックをそのまま使う） */
			option: (id) => !!(el(id) && el(id).checked),
			setOption: function (id, v) {
				const e = el(id);
				if (!e) return;
				e.checked = v;
				e.dispatchEvent(new Event('change', { bubbles: true }));
			},

			/** 対象の種類の数（「効率を指定」）は、データを読むまで出ないので、開いたときに読む */
			loadCounts: function () {
				g('loadEffData')().then(() => g('renderTargetScopeControls')()).catch(() => { /* 読めなければ今の画面と同じく「…」のまま */ });
			},
			/* ---- 元に戻す（今の画面に積まれた分） ---- */
			canUndo: () => g('pageUndo').length > 0,
			undo: () => setting(() => g('performPageUndo')()),
			/** いちばん新しい1件の印（無ければ null）。undoOf(印) は、その1件だけを戻す */
			undoMark: () => g('pageUndo')[g('pageUndo').length - 1] || null,
			hasUndo: (mark) => g('pageUndo').includes(mark),
			undoOf: (mark) => setting(() => g('performPageUndo')(mark))
		};
		return model;
	};
})();
