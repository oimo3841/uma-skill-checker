/* js/pc/umastar/capture.js — UmaStar の取り込みの画面。配置・操作・見た目は UmaExam と同じ js/pc/exam/main.js をそのまま使い、
 * ここは UmaStar で中身が違う所（因子周回の対象スキル・結合画像の設定・★の表の印・Deck に登録したあと）だけを渡す。
 * 入口は左の縦の列の「静止画」「動画」。戻るのは上の帯の左端・Esc・左の列の UmaStar。画像と結果は今のページが持つので、戻っても残る。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, REV = 'umaDeck:rev', SCREEN = 'take';
	/* 名前の左の印。今の画面と同じ種類（②の由来の3種と因子の2種） */
	const MARKS = { card: '周回サポカスキル', star: 'サポカ外スキル', other: 'その他（親から継承）', factor: 'スキルではないもの（シナリオ因子）', gene: 'スキルではないもの（遺伝子）' };

	V.makeCapture = function (T, shell) {
		const g = (n) => T.bridge.get(n), kit = UmaPc.imp.view, h = kit.h;
		const text = (id) => { const e = document.getElementById(id); return e && !e.hidden ? V.words(e.textContent.trim()) : ''; };
		const plain = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e.textContent.trim() : ''; };
		const readRev = () => { try { return localStorage.getItem(REV) || ''; } catch (e) { return ''; } };
		const soloBusy = () => [window.UmaSkillResult, window.UmaFactorSelectPanel].some((a) => !!a && a.busy());
		const isOpen = () => shell.current() === SCREEN;
		const back = () => shell.go('umastar');
		const rail = UmaPc.imp.createModel(T.bridge);   // 左の列の進み具合を見るための、取り込みの処理
		let rev = readRev(), still = false, railKey = '';

		/* ---- 今のページとのつなぎ。UmaExam にだけある名前を、UmaStar の同じ働きの物にする ---- */
		function link(ctx) {
			const own = {
				targetChanged: () => false, canRejudge: () => false   // 因子周回のスキルを変えたときの数え直しは、今のページがする
			};
			const bridge = Object.create(ctx.bridge, {
				get: { value: (n) => own[n] || ctx.bridge.get(n) }
			});
			return Object.assign({}, ctx, { bridge: bridge });
		}

		/* ---- 対象スキル・★の表・登録（js/pc/exam/model.js と同じ形） ---- */
		/** 名前 → スキルの id。対象が空のときは、読めた因子の控えで引く。因子（遺伝子・シナリオ因子）は説明が無いので外す */
		function skillIds() {
			const own = g('deckSkillIdByName')(), out = {};
			if (Object.keys(own).length) return own;
			g('personAll').forEach((all) => Object.entries(all ? all.ids : {}).forEach(([name, id]) => { if (!/^(ap|sf)-/.test(id)) out[name] = id; }));
			return out;
		}
		/** 名前 → 印の種類。因子は節の印、対象のスキルは由来 */
		function markKinds() {
			const own = g('deckSkillIdByName')(), from = (T.bridge.sets && T.bridge.sets.getMarkerKinds()) || {}, fac = g('factorMarkByNorm'), norm = g('normalizeText');
			return (name) => fac.get(norm(name)) || from[own[name]] || null;
		}
		const toneOf = (id) => ['heal', 'debuff', 'passive'].find((t) => T.core.skillNameToneClass(id).includes(t)) || '';
		function nameEl(x) {
			const id = x.id || null, tone = id ? toneOf(id) : '', el = h('span', { class: 'nm' + (tone ? ' t-' + tone : ''), title: id ? null : x.name, 'data-sk': id, 'data-src': id ? 'f' : null });
			const mark = h('i', { class: 'mk', role: x.kind ? 'img' : null, 'aria-label': MARKS[x.kind] || null, title: MARKS[x.kind] || null });
			if (x.kind) mark.innerHTML = UmaPc.markIcon(x.kind);
			el.append(mark, x.name);
			return el;
		}
		/** 対象スキルの中身。対象を選んでいなければ names は空 */
		function target() {
			const s = g('captureStitchSnapshot')(), kindOf = markKinds(), fac = (s.scope || []).filter((n) => ['factor', 'gene'].includes(kindOf(n)));
			return { set: s.setName, race: s.raceLabels, skills: s.entries.map((e) => ({ name: e.name, id: e.id, kind: kindOf(e.name) })), factors: fac.map((n) => ({ name: n, kind: kindOf(n) })) };
		}
		function makeModel(bridge, imp) {
			const opt = (id) => document.getElementById(id);
			return {
				loadCounts: () => {}, scope: () => 'deck', summary: () => ({ skills: target().skills.length }), factors: () => [], targetKey: () => g('ocrSkillsKey')(),
				nameEl: nameEl, filterKey: (t) => g('skillFilterKey')(t), firstFilter: 'found', plainSelect: true, needTarget: () => noTierTargets(), markerNote: markerNote, unread: 1,   // unread … 読めなかった★（?）は、合計で★1と数える
				rows: (ks) => { const ids = skillIds(), kindOf = markKinds(); return g('resultSkillList')().map((name) => ({ name: name, id: ids[name], kind: kindOf(name) || '', group: 'skill', vals: ks.map((k) => g('starsFor')(k, name)) })); },
				counts: (ks) => ks.map((k) => ({ k: k, found: plain('stat-found-' + (k + 1)), more: '種' + plain('stat-found-factor-' + (k + 1)), lists: [] })),
				count: (el, ks, list) => { el.textContent = list.length + '／' + g('resultSkillList')().length + '種'; },
				selectRead: () => null, selectRows: () => [],
				staleNote: () => text('result-stale-note'),
				outputs: () => ({}), melop: () => false, score: () => false,
				copyStars: () => g('copyToClipboard')(), pasteData: () => { const e = opt('copy-data'); return e ? e.value : ''; },
				deckSets: () => g('deckAlphaUnsentSets')().map((s) => ({ set: s })),
				deckSend: (s) => { g('wakeDeckSend')(); g('sendSetToDeckAlpha')(s); imp.changed(); },
				stitchShow: () => g('stitchPartsShown')(), marks: () => g('stitchPartsShown')().marker,
				option: (id) => !!(opt(id) && opt(id).checked),
				setOption: (id, v) => { const e = opt(id); if (!e) return; e.checked = v; e.dispatchEvent(new Event('change', { bubbles: true })); },
				/* 「元に戻す」は UmaStar 全体で1つの控えに積まれるので、この画面のリセットは、その1件だけを戻す（編成には触らない） */
				canUndo: () => false, undo: () => {},
				undoMark: () => { const top = T.core.undoTop(); return top && top.seq; },
				hasUndo: (mark) => T.core.hasUndo(mark), undoOf: (mark) => { T.core.performUndoOf(mark); imp.changed(); }
			};
		}
		/** 対象スキルの欄。選ぶのは元の画面（因子周回の編成）なので、ここは中身を見せ、1回で戻れるようにする */
		function targetView(root, model) {
			const body = h('div', { class: 'sbody' });
			root.append(h('div', { class: 'step' }, h('h2', {}, '対象スキル'), body));
			return () => {
				const t = target();
				kit.keyed(body, JSON.stringify(t), () => {
					body.append(h('div', { class: 'chips' }, t.set ? h('span', {}, t.set) : null, t.race.map((x) => h('span', {}, x)), h('span', { class: 'sp' }),
						h('b', { class: 'now' }, t.skills.length ? '対象 ' + t.skills.length + '種' + (t.factors.length ? '＋因子' + t.factors.length + '種' : '') : '対象を選んでいません'),
						kit.button(t.skills.length ? 'UmaStar で選び直す' : 'UmaStar で選ぶ', 'u-btn s', back, { 'data-back': true })));
					if (!t.skills.length) { body.append(h('p', { class: 'xnote' }, '選ばなくても読み取れます。読めた因子を全部出します。')); return; }
					body.append(h('div', { class: 'xnames' }, t.skills.concat(t.factors).map((x) => nameEl(x))));
				});
			};
		}

		const noTierTargets = () => Object.keys(g('deckTierByName')).length === 0;
		/** 分類マーカーは対象スキルが無いと付かないので、入のときだけ理由を出す */
		const markerNote = () => h('p', { class: 'xnote', style: 'grid-column:1/-1;margin:0' }, '対象スキルを選ぶと結合画像に分類マーカーが付きます。');

		/* ---- 結合画像の設定 ---- */
		const checks = (ck) => {
			const on = g('stitchPartsShown')(), names = g('STITCH_PART_LABELS');
			return g('STITCH_CHECK_KEYS').flatMap((k) => {
				const box = ck(names[k], on[k], (v) => { g('setStitchPart')(k, v); rail.changed(); }, k, '', g('noPlanMode') && (k === 'roster' || k === 'sp'));
				return k === 'marker' && on.marker && noTierTargets() ? [box, markerNote()] : [box];
			});
		};
		/* 仕上がりの形の図は、今の画面の図をそのまま借りる（設定を変えると今の画面の仕組みで形が変わる）。図は1つなので、出ている所へ移す */
		const wireHost = document.getElementById('us-stitch-wire') || document.body.appendChild(h('div', { id: 'us-stitch-wire' }));
		document.head.append(h('style', { id: 'us-wire-style' }, '#us-stitch-wire:not([slot]),#us-stitch-wire .stitch-show-body{display:none}#us-stitch-wire .stitch-show{display:block;border:0;padding:0;background:none}#us-stitch-wire .stitch-wire{--u:var(--us-u,2.4px);margin:0 auto}'));
		g('renderStitchPartsPanel')(wireHost, { idPrefix: 'us-' });
		const wire = kit.lentBox(shell, 'us-stitch-wire');
		function wirePlace(root) {
			const all = [...root.querySelectorAll('.xwire[data-place]')].filter((e) => e.offsetParent || e.getClientRects().length);
			const to = all.find((e) => e.closest('.xwf')) || all[0];
			wire.sync(!!to);
			if (!to) return;
			if (wire.node.parentNode !== to) to.append(wire.node);
			wireHost.style.setProperty('--us-u', Math.max(1.8, Math.min(4, to.clientWidth / 104)).toFixed(2) + 'px');
		}
		const wireHot = (key) => wireHost.querySelectorAll('[data-stitch-part]').forEach((x) => x.classList.toggle('is-hot', x.dataset.stitchPart === key));

		/* ---- 高度な解析 ---- */
		/** 誤認識の読み替え辞書。欄の中身は今のページの欄と同じもの（保存も今のページがする） */
		function dict() {
			const D = T.bridge.dictionary, src = document.getElementById('ocr-dict');
			if (!src) return null;
			const note = h('span', { role: 'status' }), show = () => { note.textContent = D.status; note.classList.toggle('bad', D.warn); };
			const area = h('textarea', { class: 'u-input', 'aria-label': '誤認識の読み替え辞書', placeholder: src.placeholder, oninput: () => { D.set(area.value); show(); } });
			area.value = D.text;
			show();
			return h('div', { class: 'xdict' }, h('b', {}, '誤認識の読み替え辞書（任意）'), h('span', {}, '1行に1組ずつ「誤った文字列 = 正しいスキル名」'), area,
				h('div', { class: 'xhd' }, note, kit.button('辞書を削除', 'u-btn s', () => { D.set(''); area.value = ''; show(); })));
		}
		/** 開発用ログ・切り出し画像のプレビュー。今の画面の2つの欄を、中身があるときだけ借りる */
		function dev() {
			const list = ['dev-wrap', 'preview-wrap'].map((id) => ({ el: document.getElementById(id), box: kit.lentBox(shell, id) }));
			return { node: h('div', {}, list.map((d) => d.box.node)), sync: (on) => list.forEach((d) => d.box.sync(on && !!d.el && !d.el.classList.contains('hidden'))) };
		}

		/* 登録の帯は今のページの CSS で出る。登録のボタンは左の列にあるので隠し、色と形はこの画面に合わせる（今の画面に戻すと効かない） */
		document.head.append(h('style', { id: 'us-sent-style' }, '#pc-root > #deck-alpha-send-note{margin:0;--uma-control:var(--color-selected);--uma-control-text:var(--color-selected-ink);--uma-control-border:var(--color-line);--uma-surface:var(--color-surface);--uma-text:var(--color-ink);' +
			'--uma-success-bg:var(--color-surface);--uma-success-text:var(--color-ink);--color-green-200:var(--zone-factor-line);--uma-warn-bg:var(--color-surface);--uma-warn-text:var(--color-short);--uma-warn-border:var(--color-short);--uma-r-lg:0;--uma-r-md:0}' +
			'#pc-root > #deck-alpha-send-note:not(.hidden){display:flex;gap:8px;align-items:stretch}#pc-root > #deck-alpha-send-note > #deck-alpha-send-btn{display:none!important}#pc-root > #deck-alpha-send-note .dads-band p{white-space:normal}#pc-root > #deck-alpha-send-note .dads-band{flex:1 1 0;min-width:0;padding:6px 8px;margin:0}' +
			'#pc-root > #deck-alpha-send-note .dads-acts button{min-height:28px;padding:0 6px;font-size:11px}#pc-root > #deck-alpha-send-note .dads-acts{gap:6px}'));

		/* ---- 左の縦の列の入口。読み取り中は、元の画面に戻っていても進み具合が分かるようにする ---- */
		function drawRail() {
			const busy = rail.busy(), open = isOpen(), state = busy.busy && !busy.video ? busy.pct + '%' : busy.busy || soloBusy() ? '処理中' : '';
			const key = [state, open, still].join('|');
			if (key === railKey) return;
			railKey = key;
			shell.captureRail((id) => { still = id === 'still'; go(id); }, (id) => {
				const mine = still === (id === 'still');
				return Object.assign({ on: open && mine }, id === 'video' && state ? { label: state, mark: '', title: state === '処理中' ? '処理中' : '読み取り中 ' + state } : null);
			});
		}
		async function go(id) { await shell.go(SCREEN, id); drawRail(); }
		function update() {
			// 登録・取り消しで Deck の中身が変わったら、親の行を読み直す
			const now = readRev();
			if (now !== rev) { rev = now; T.fresh = new Set(T.P.map((p) => p.id)); if (T.reloadParents) T.reloadParents(); }
			drawRail();
		}

		UmaPc.exam.define(SCREEN, {
			need: [], prefs: 'umastar.take', ctx: link, model: makeModel, target: targetView, checks: checks, wirePlace: wirePlace, wireHot: wireHot, adv: dict, dev: dev, noExt: true, noRejudge: true, kept: true,
			key: () => [g('stitchPartsShown')(), g('noPlanMode'), noTierTargets()],
			now: () => { const t = target(); return t.skills.length ? t.skills.length + '種' + (t.factors.length ? '＋因子' : '') : '選んでいません'; },
			title: () => { const b = kit.button('', 'title xback', back, { title: 'UmaStar の画面に戻る（Esc）', 'data-back': true }); b.innerHTML = UmaPc.icon('back'); b.append('UmaStar に戻る'); return b; },
			/* できた結合画像に「色を付ける」を足す。開いて閉じるのは今のページの画面 */
			imp: (imp) => {
				const stitches = imp.stitches;
				imp.stitches = () => stitches().map((x) => {
					const b = x.id ? document.querySelector('#stitch-result-content > [data-stitch-block="' + x.id + '"] .stitch-color-btn') : null;
					return b ? Object.assign(x, { color: { label: b.textContent, click: async () => { await T.bridge.openStitchColor('AB'.indexOf(x.id)); imp.changed(); } } }) : x;
				});
			},
			draw: (s) => {
				if (!s) { wire.sync(false); return; }
				still = s.still;
				if (g('personResults').some(Boolean)) g('wakeDeckSend')();   // 開き直して戻った結果は、これを呼ばないと登録したあとの帯が出ない（2回目からは何もしない）
				update();
			}
		});
		shell.onKey((e) => { if (e.key !== 'Escape' || !isOpen()) return false; back(); return true; });
		drawRail();
		rail.onChange(update);
		return { open: (mode) => go(mode === 'shot' ? 'still' : 'video'), close: back, isOpen: isOpen, update: update, model: rail };
	};
})();
