/* js/pc/exam/orders.js — UmaExam の「コピーする並び」の中身。PC版とスマホ版の両方が使う。画面の要素は書かない（小窓は copy-pop.js）。
 * 並びの行は build() の1か所だけで作る。1行は { id, group, name }。名前と順は data/ から取り、ここには書かない。
 * ★は内部で「持っていない（undefined）」と「読めなかった（null）」を分けて持つ。コピーでは、どちらも空欄にする（ツール連携用だけは、読めなかった所を「?」にする）。
 * 「対象スキルだけ」「めろっぷ！のシート」「スコア計算機のシート」の中身は、exam.html が作るものをそのまま使う。
 */
(function () {
	'use strict';
	const exam = window.UmaPc.exam = window.UmaPc.exam || {};
	const STORE = 'uma-exam-copy-orders';
	/* 並びの一覧。[鍵, 一覧での名前, ボタンでの名前] */
	const ORDERS = [
		['target', '対象スキルだけ', '対象スキルの★の数'],
		['select', '因子選択の画面の順', '因子選択の順'],
		['detail', 'ウマ娘詳細の画面の順', 'ウマ娘詳細の順'],
		['set', 'スキルセットの画面の順', 'スキルセットの順'],
		['melop', 'めろっぷ！のシート', 'めろっぷ用'],
		['score', 'スコア計算機のシート', 'スコア計算機用'],
		['custom', 'カスタム順', 'カスタム順'],
		['tool', 'ツール連携用', 'ツール連携用']
	];
	const BY_SET = ['melop', 'tool'];           // 親セットごとに1つのコピー
	const DESCRIBED = ['target', 'select', 'detail', 'set', 'custom'];   // 「AI用の説明を保存」が付く並び
	const ON_FIRST = ['target', 'melop', 'score'];
	/* カスタム順のグループ。初めの順と、初めのチェック */
	const GROUPS = [['レース因子', false], ['スキル', true], ['シナリオ因子', true], ['遺伝子', true], ['その他因子', false], ['青因子', false], ['赤因子', false], ['緑因子', false]];

	/* 「〇」「○」と全角・半角の違いだけをそろえる（＋の有無は別の名前なので残す） */
	const keyOf = (name) => name.normalize('NFKC').replace(/[○◯〇]/g, '〇');

	/** ツールの外へ出す ID。番号だけの物には頭に「sk-」を付ける。一度出した ID と因子の組は変えない（受け取る側が ID で因子を探すため） */
	exam.publicId = (id) => (/^\d+$/.test(id) ? 'sk-' + id : id);

	/** data/ の中身から、並びごとの行を作る。
	 *  d = { sheet, order, skillset, race, excluded, blue, red }（順に、並びのデータ・ゲーム内の並び・スキルセットの並び・スキルでない因子・因子にならないスキルと、青・赤の名前 → 鍵） */
	exam.buildOrders = function (d) {
		const pos = new Map(d.order.entries.map((e, i) => [String(e.id), i]));
		const byPos = (a, b) => pos.get(a.id) - pos.get(b.id) || 0;
		const row = (id, group, name) => ({ id: id, group: group, name: name });
		const raceRows = (kind) => d.race.entries.filter((e) => e.kind === kind);
		const noFactor = new Set(d.excluded.entries.map((e) => String(e.skillId)));   // 因子にならないスキル

		const blue = Object.keys(d.blue).map((n) => row('bl-' + d.blue[n], '青因子', n));
		const red = Object.keys(d.red).map((n) => row('rd-' + d.red[n], '赤因子', n));
		const green = [row('gr-unique', '緑因子', '継承固有')];
		const race = raceRows(undefined).map((e) => row(e.id, 'レース因子', e.name));
		const others = raceRows('other').map((e) => row(e.id, 'その他因子', e.name));
		const power = others.filter((r) => r.id.indexOf('aw-') === 0), rest = others.filter((r) => r.id.indexOf('aw-') !== 0);

		const known = d.sheet.rows.filter((r) => r.id !== undefined && !noFactor.has(String(r.id))).map((r) => ({ id: String(r.id), name: r.name }));
		const unplaced = known.filter((r) => !pos.has(r.id));   // 並びのデータにまだ無い行は、うしろに置く
		const sorted = known.filter((r) => pos.has(r.id)).map((r) => row(r.id, '', r.name)).sort(byPos).concat(unplaced.map((r) => row(r.id, '', r.name)));
		const genes = sorted.filter((r) => r.id.indexOf('ap-') === 0);
		const scenarios = sorted.filter((r) => r.id.indexOf('sf-') === 0);
		const skills = sorted.filter((r) => !/^(ap|sf)-/.test(r.id));
		genes.forEach((r) => { r.group = '遺伝子'; });
		scenarios.forEach((r) => { r.group = 'シナリオ因子'; });
		skills.forEach((r) => { r.group = 'スキル'; });
		const wakes = skills.filter((r) => /の目覚め$/.test(r.name));
		// シナリオ因子の間に並ぶスキル（L'Arcの希望など）は、ゲームの画面ではシナリオの所に出る
		const places = scenarios.map((r) => pos.get(r.id)).filter((x) => x !== undefined), first = Math.min(...places), last = Math.max(...places);
		const amid = skills.filter((r) => pos.get(r.id) > first && pos.get(r.id) < last);
		const plain = skills.filter((r) => wakes.indexOf(r) === -1 && amid.indexOf(r) === -1);
		// L'Arc の個別の因子は、after の id の因子のすぐうしろ
		const items = raceRows('scenario');
		const withItems = (list) => list.reduce((out, r) => out.concat(r, items.filter((e) => e.after === r.id).map((e) => row(e.id, 'シナリオ因子', e.name))), []);
		const scene = withItems(scenarios.concat(amid).sort(byPos));

		const setPos = new Map(d.skillset.entries.map((e, i) => [String(e.id), i]));
		const inSet = plain.filter((r) => setPos.has(r.id)).sort((a, b) => setPos.get(a.id) - setPos.get(b.id));
		// 「＋」の付くスキルはスキルセットの画面に出ない。ほかの並びの分からないスキルは末尾
		const tail = plain.filter((r) => !setPos.has(r.id) && !/[+＋]$/.test(r.name));
		const sec = (title, rows) => ({ title: title, rows: rows });
		// 並びの版：その並びの元のデータの中で、いちばん新しい版
		const newest = (...docs) => docs.map((x) => x.dataVersion).sort().pop(), whole = newest(d.order, d.race, d.sheet);
		return {
			versions: { target: whole, select: whole, detail: whole, set: newest(d.skillset, d.sheet), custom: whole },
			select: [sec('遺伝子', genes), sec('シナリオ因子', scene), sec('レース因子', race), sec('スキル', plain), sec('目覚め', power.concat(wakes))],
			detail: [sec('青因子', blue), sec('赤因子', red), sec('緑因子', green), sec('レース因子', race), sec('スキル', plain), sec('シナリオ因子', scene), sec('遺伝子', genes), sec('目覚め', power.concat(wakes)), sec('その他因子', rest)],
			set: [sec('スキル', inSet.concat(tail))],
			groups: {
				'レース因子': race, 'スキル': plain.concat(amid, wakes), 'シナリオ因子': withItems(scenarios), '遺伝子': genes,
				'その他因子': power.concat(rest), '青因子': blue, '赤因子': red, '緑因子': green
			}
		};
	};

	exam.createOrders = function (bridge) {
		const g = (n) => bridge.get(n);
		let built = null, loading = null, left = null;   // left … 直前のスコア計算機用のコピーに入れなかった因子

		/* ---- 利用者の選び方（保存する） ---- */
		const st = (function () {
			let v = null;
			try { v = JSON.parse(g('readStored')(STORE)); } catch (e) { v = null; }
			const keys = ORDERS.map((o) => o[0]), names = GROUPS.map((x) => x[0]);
			const on = v && Array.isArray(v.on) ? keys.filter((k) => v.on.indexOf(k) !== -1) : ON_FIRST.slice();
			const saved = (v && Array.isArray(v.custom) ? v.custom : []).filter((c, i, a) => Array.isArray(c) && names.indexOf(c[0]) !== -1 && a.findIndex((x) => Array.isArray(x) && x[0] === c[0]) === i);
			return {
				on: new Set(on), names: !!(v && v.names),
				custom: saved.map((c) => ({ group: c[0], on: !!c[1] })).concat(GROUPS.filter((x) => !saved.some((c) => c[0] === x[0])).map((x) => ({ group: x[0], on: x[1] })))
			};
		})();
		const save = () => {
			g('writeStored')(STORE, JSON.stringify({ v: 1, on: ORDERS.map((o) => o[0]).filter((k) => st.on.has(k)), custom: st.custom.map((c) => [c.group, c.on]), names: st.names }));
			bridge.changed();
		};

		/* ---- データ ---- */
		async function read(path) {
			const res = await fetch(path + '?v=' + encodeURIComponent(g('EXAM_DATA_JSON_VERSIONS')[path]));
			if (!res.ok) throw new Error('HTTP ' + res.status);
			return res.json();
		}
		/** コピーの前に読んでおく（押してから読むと、ブラウザがクリップボードへの書き込みを断る） */
		function load() {
			if (built) return Promise.resolve(true);
			if (!loading) {
				loading = (async () => {
					const files = await Promise.all(['data/skill-display-order.json', 'data/deck-alpha/skillset-order.json', 'data/race-factors.json', 'data/search-excluded-skills.json'].map(read)
						.concat([g('loadMelopSheet')(), g('loadSkillDisplayOrder')(), g('loadScoreNames')()]));
					built = exam.buildOrders({ sheet: g('melopSheet'), order: files[0], skillset: files[1], race: files[2], excluded: files[3], blue: g('DECK_ALPHA_BLUE_KEY'), red: g('DECK_ALPHA_RED_KEY') });
					bridge.changed();
					return true;
				})();
				loading.catch((e) => { loading = null; console.warn('コピーする並びのデータを読み込めませんでした', e); });
			}
			return loading.catch(() => false);
		}

		/* ---- ★ ---- */
		const cache = new WeakMap();   // 1人分の判定の結果 → 因子ごとの★
		/** 1人分の、因子の名前 → ★の数（読めなければ null）。画面の表と同じく、いつもの判定を先にする */
		function starsOf(p) {
			const res = g('personResults')[p];
			if (!res) return null;
			if (cache.has(res)) return cache.get(res);
			const num = (v) => (typeof v === 'number' && v > 0 ? v : null), out = new Map();
			g('scorePersonFactors')(p, true).forEach((f) => { if (!out.has(keyOf(f.name))) out.set(keyOf(f.name), num(f.stars)); });
			const top = (g('personMelop')[p] || {}).top;
			if (top && top.found) {
				if (top.blue && top.blue.name) out.set('青因子:' + top.blue.name, num(top.blue.stars));
				if (top.red && top.red.name) out.set('赤因子:' + top.red.name, num(top.red.stars));
				out.set('緑因子:継承固有', num(top.uniqueStars));
			}
			cache.set(res, out);
			return out;
		}
		/** ツール連携用の★。青・赤・緑の因子の名前が読めなかった人は、その色の行を全部「読めなかった」にする（空欄だと、持っていないことになる） */
		function toolStar(r, p) {
			if (!g('personResults')[p]) return '';
			const top = (g('personMelop')[p] || {}).top, hit = top && top.found ? { '青因子': top.blue, '赤因子': top.red }[r.group] : null;
			const lost = /^[青赤]因子$/.test(r.group) ? !(hit && hit.name) : r.group === '緑因子' && !(top && top.found);
			const v = lost ? null : starOf(r, p);
			return v === undefined ? '' : v === null ? '?' : String(v);
		}
		const cellText = (v) => (v === undefined || v === null ? '' : String(v));
		const starOf = (r, p) => { const m = starsOf(p); return m ? m.get(/^[青赤緑]因子$/.test(r.group) ? r.group + ':' + r.name : keyOf(r.name)) : undefined; };

		/* ---- 並びごとの中身 ---- */
		const people = () => [0, 1, 2, 3, 4, 5].filter((i) => g('personResults')[i]);
		const count = (secs) => secs.reduce((n, s) => n + s.rows.length, 0);
		const idOf = (name) => { const r = g('melopSheet').rows.find((x) => x.id !== undefined && keyOf(x.name) === keyOf(name)); return r ? String(r.id) : ''; };
		/** 対象スキルだけ：今の結果の対象スキル（因子と遺伝子は入らない） */
		function targetSections() {
			const list = (people().length ? g('resultSkillList')() : g('skillList')).filter((n) => !g('isScenarioFactor')(n) && !g('isAptitudeGene')(n)).map((n) => ({ id: idOf(n), group: 'スキル', name: n }));
			const wake = (r) => /の目覚め$/.test(r.name);
			return [{ title: 'スキル', rows: list.filter((r) => !wake(r)) }, { title: '目覚め', rows: list.filter(wake) }].filter((s) => s.rows.length);
		}
		const customSections = () => st.custom.filter((c) => c.on).map((c) => ({ title: c.group, rows: built.groups[c.group] }));
		const sections = (key) => (key === 'target' ? targetSections() : key === 'custom' ? customSections() : key === 'tool' ? built.detail : built[key]);

		/** めろっぷ！のシートの行を、見分けのための区分に分ける（順はシートのまま） */
		function melopSections() {
			const kind = (r) => (r.slot === 'unique' ? '緑因子' : /^(青因子|赤因子|遺伝子|目覚め)$/.test(r.group) ? r.group : /^レース因子/.test(r.group) ? 'レース因子' : /^シナリオ/.test(r.group) ? 'シナリオ因子' : 'スキル');
			return g('melopSheet').rows.reduce((out, r) => {
				const t = kind(r);
				if (!out.length || out[out.length - 1].title !== t) out.push({ title: t, rows: [] });
				out[out.length - 1].rows.push({ id: '', group: t, name: r.name, row: r.row });
				return out;
			}, []);
		}
		const readSets = () => [0, 1].filter((s) => people().some((p) => Math.floor(p / 3) === s));
		const setLabels = (set) => [0, 1, 2].map((k) => g('PERSON_LABELS')[set * 3 + k]);
		const scoreNow = () => g('buildScoreCopy')(g('scoreCopySets')(), true);

		/** ツール連携用：1行目は見出し。列はいつも5つ */
		const toolText = (set) => [['ID', '因子'].concat(setLabels(set))].concat(sections('tool').flatMap((s) => s.rows).map((r) => [exam.publicId(r.id), r.name].concat([0, 1, 2].map((k) => toolStar(r, set * 3 + k)))))
			.map((c) => c.join('\t')).join('\n');

		function textOf(key) {
			if (key === 'target' && !st.names) return document.getElementById('copy-data').value;
			const ps = people(), star = key === 'target' ? (r, p) => g('starsFor')(p, r.name) : starOf;
			return sections(key).flatMap((s) => s.rows).map((r) => (st.names ? [r.name] : []).concat(ps.map((p) => cellText(star(r, p)))).join('\t')).join('\n');
		}

		/** 「AI用の説明を保存」の中身。今の並び・今の列から作る */
		function guideOf(key) {
			const rows = sections(key).flatMap((s) => s.rows), ps = people(), L = g('PERSON_LABELS'), star = key === 'target' ? (r, p) => g('starsFor')(p, r.name) : starOf;
			const at = Math.max(0, rows.findIndex((r) => ps.some((p) => cellText(star(r, p)) !== ''))), ex = rows[at];
			const head = {
				format: 'umasheet-factor-order', formatVersion: 1, orderName: ORDERS.find((x) => x[0] === key)[1], orderVersion: built.versions[key], rowCount: rows.length,
				columns: (st.names ? ['因子の名前'] : []).concat(ps.map((p) => L[p])),
				howToRead: [
					'貼り付けデータは、rows の上から順に1行ずつ対応する（rows の1番目＝データの1行目）。',
					'列は左から columns の順。',
					'★の数は 1〜3。空欄は、その因子を持っていない、または★を読めなかった。',
					'因子を探すときは id を使う。name と行の位置は、ゲームの更新で変わることがある。id は変わらない。',
					'データの行数が rowCount と違うときは、並びが違う。読み込まずに知らせる。'
				],
				example: { row: at + 1, data: textOf(key).split('\n')[at], meaning: ex.name + '：' + ps.map((p) => { const v = cellText(star(ex, p)); return L[p] + 'は' + (v === '' ? '空欄' : '★' + v); }).join('、') }
			};
			// 行は1行に1つ。順番が意味を持つので、配列のまま書く
			return JSON.stringify(head, null, 1).replace(/\n\}$/, ',\n "rows": [\n' + rows.map((r) => '  ' + JSON.stringify({ id: exam.publicId(r.id), group: r.group, name: r.name })).join(',\n') + '\n ]\n}\n');
		}

		const api = {
			load: load,
			ready: () => !!built && !!g('lastOcrRun') && people().length > 0,
			key: () => JSON.stringify([!!built, [...st.on], st.custom, st.names]),
			/* ---- 選び方 ---- */
			list: () => ORDERS.map((o) => ({ key: o[0], label: o[1], on: st.on.has(o[0]), rows: !built ? null : o[0] === 'melop' ? g('melopSheet').rows.length : o[0] === 'score' ? g('scoreNames').rows : count(sections(o[0])) + (o[0] === 'tool' ? 1 : 0) })),
			toggle: (key, v) => { if (v) st.on.add(key); else st.on.delete(key); save(); },
			groups: () => st.custom.map((c) => ({ group: c.group, on: c.on, rows: built ? built.groups[c.group].length : null })),
			toggleGroup: (i, v) => { st.custom[i].on = v; save(); },
			moveGroup: (i, by) => { st.custom.splice(i + by, 0, st.custom.splice(i, 1)[0]); save(); },
			names: () => st.names,
			setNames: (v) => { st.names = v; save(); },

			/* ---- 出す物 ---- */
			/** チェックした並びのボタン。めろっぷ用とツール連携用は親セットごとに1つ */
			buttons: () => ORDERS.filter((o) => st.on.has(o[0])).map((o) => {
				if (BY_SET.indexOf(o[0]) === -1) return [{ key: o[0], set: null, text: o[2] + 'をコピー' }];
				const sets = readSets();
				return sets.map((s) => ({ key: o[0], set: s, text: o[2] + (sets.length > 1 ? '（' + g('PERSON_LABELS')[s * 3] + '）' : '') + 'をコピー' }));
			}).flat(),
			/** 小窓で見せる中身。{ title, rows, cols, labels, sections, named } か、スコア計算機用の { people } */
			view: function (key, set) {
				const o = ORDERS.find((x) => x[0] === key), L = g('PERSON_LABELS'), ps = people();
				if (key === 'score') {
					const made = scoreNow(), lines = made.text.split('\n').map((l) => l.split('\t')), n = lines[0].length / 2, at = g('scoreCopySets')()[0] * 3;
					return { title: o[1], rows: lines.length, cols: n * 2, omitted: made.omitted.map((x) => L[x.person] + '：' + x.text),
						people: Array.from({ length: n }, (_, i) => ({ label: L[at + i], rows: lines.map((l) => [l[i * 2], l[i * 2 + 1]]) })) };
				}
				if (key === 'melop') {
					const secs = melopSections(), vals = [0, 1, 2].map((k) => g('melopPersonValues')(set * 3 + k, g('melopSheet')));
					return { title: o[1] + (readSets().length > 1 ? '（' + L[set * 3] + '）' : ''), rows: count(secs), cols: 3, labels: [0, 1, 2].map((k) => L[set * 3 + k]),
						sections: secs, named: false, cell: (r, c) => (vals[c][r.row] === undefined ? '' : vals[c][r.row]) };
				}
				if (key === 'tool') {
					const secs = sections(key);
					return { title: o[1] + (readSets().length > 1 ? '（' + L[set * 3] + '）' : ''), rows: count(secs) + 1, cols: 5, labels: setLabels(set), sections: secs, named: true, ids: true, cell: (r, c) => toolStar(r, set * 3 + c) };
				}
				const secs = sections(key), star = key === 'target' ? (r, p) => g('starsFor')(p, r.name) : starOf;
				return { title: o[1], rows: count(secs), cols: ps.length + (st.names ? 1 : 0), labels: ps.map((p) => L[p]), sections: secs, named: st.names, cell: (r, c) => cellText(star(r, ps[c])) };
			},
			/** 貼り付ける文字列（検査でも使う） */
			text: (key, set) => (key === 'melop' ? g('buildMelopCopyText')(set, g('melopSheet')) : key === 'score' ? scoreNow().text : key === 'tool' ? toolText(set) : textOf(key)),
			described: (key) => DESCRIBED.indexOf(key) !== -1,
			/** AI用の説明を、ファイルで保存する */
			guide: guideOf,
			saveGuide: function (key) {
				if (key === 'custom' && !st.custom.some((c) => c.on)) { g('showToast')('因子が選ばれていません'); return; }
				const a = document.createElement('a');
				a.href = URL.createObjectURL(new Blob([guideOf(key)], { type: 'application/json' }));
				a.download = 'umasheet-' + ORDERS.find((x) => x[0] === key)[1] + '.json';
				document.body.appendChild(a);
				a.click();
				setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
			},
			copy: function (key, set) {
				const o = ORDERS.find((x) => x[0] === key), toast = g('showToast');
				if (key === 'custom' && !st.custom.some((c) => c.on)) { toast('コピーする因子が選ばれていません'); return; }
				const done = key === 'melop' ? 'めろっぷ用の★（' + g('PERSON_SETS')[set].label + '）をクリップボードにコピーしました'
					: key === 'score' ? '因子スコア計算機の' + (g('scoreCopySets')()[0] === 0 ? 'P9' : 'V9') + 'に貼り付けてください（コピーしました）'
						: o[2] + 'をコピーしました';
				if (key === 'score') left = { of: g('personResults'), list: api.view('score').omitted };
				g('copyPlainText')(api.text(key, set), () => toast(done));
				if (key === 'score') bridge.changed();
			},
			/** めろっぷ用で空欄や「?」になる所の知らせ */
			omitted: () => (left && st.on.has('score') && left.of === g('personResults') ? left.list : []),
			warnings: () => (st.on.has('melop') && g('melopSheet') ? g('melopCopyWarnings')() : [])
		};
		return api;
	};
})();
