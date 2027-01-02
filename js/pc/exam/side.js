/* js/pc/exam/side.js — UmaExam の「本育成結果」「因子選択」。
 * 画像と結合画像は今の部品（js/skill-result.js・js/factor-select-panel.js）が持つ。この画面は、その欄のボタンを押し、
 * 進み具合・取り込みの映像・失敗・できた結合画像は欄を借りて見せる（文も動きも今のまま）。因子選択は、下に「★の数」の表を足す。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const exam = UmaPc.exam = UmaPc.exam || {};

	const KINDS = {
		result: { wrap: 'skillres-wrap', p: 'sr', title: '本育成結果', api: () => window.UmaSkillResult },
		select: { wrap: 'fsel-wrap', p: 'fs', title: '因子選択', api: () => window.UmaFactorSelectPanel }
	};

	/** rerender … 借りた欄の中身が変わったときに呼ぶ */
	exam.side = function (imp, model, shell, rerender) {
		const kit = UmaPc.imp.view, h = kit.h;
		const lender = kit.lender(shell);
		let what = 'select';

		const panel = h('div', { class: 'xsolo' }), lent = h('div', { class: 'lent panel' }), stars = h('div', { class: 'xstars' }), empty = h('div', { class: 'xlow' });
		panel.append(lent, empty, stars);

		const wrapOf = (kind) => document.getElementById(KINDS[kind].wrap);
		const q = (sel, kind) => { const w = wrapOf(kind || what); return w ? w.querySelector(sel) : null; };
		const qa = (sel, kind) => { const w = wrapOf(kind || what); return w ? Array.from(w.querySelectorAll(sel)) : []; };
		const act = (name, kind) => '[data-' + KINDS[kind || what].p + '-act="' + name + '"]';
		const click = (sel) => { const el = q(sel); if (el) el.click(); setTimeout(imp.changed, 0); };
		const apiBusy = (kind) => { const a = KINDS[kind].api(); return !!(a && a.busy()); };
		const busy = () => apiBusy('result') || apiBusy('select');
		const imgs = (kind) => qa('.sr-thumbs img', kind).map((i) => i.getAttribute('src') || '');
		const tile = (kind) => !!q('.sr-thumbs .video-tile', kind);
		const made = (kind) => !!q('.sr-result img, .sr-result canvas', kind);
		const ocrOn = () => !window.UmaReadQueue || window.UmaReadQueue.ocr();
		const picOn = () => !window.UmaReadQueue || window.UmaReadQueue.stitch();

		/* 借りた欄が描き直されたら、この画面も描き直す（読み取りと結合はあとから終わる） */
		let wait = 0;
		const watch = new MutationObserver(() => { if (!wait) wait = setTimeout(() => { wait = 0; if (UmaPc.form() === 'pc') rerender(); }, 80); });
		const watched = new Set();
		function observe(el) {
			if (watched.has(el)) return;
			watched.add(el);
			watch.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-pressed', 'aria-disabled', 'href', 'src'] });
		}

		const dropFiles = (list) => {
			const a = KINDS[what].api();
			if (a && list.length && !apiBusy(what)) { if (a.addFiles) a.addFiles(list); else a.addImages(list); imp.changed(); }
		};
		panel.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
		panel.addEventListener('drop', (e) => {
			e.preventDefault(); e.stopPropagation();
			dropFiles(Array.from(e.dataTransfer.files).filter((f) => /^image\//.test(f.type)));
		});

		/* ---- ★の数（因子選択） ---- */
		const peek = () => (window.UmaFactorSelectPanel ? window.UmaFactorSelectPanel.peek() : null);
		const starsReady = () => { const p = peek(); return !!(p && p.options && p.names && model.selectRead() && model.selectRead().options.length === p.options.length); };
		const columns = () => { const p = peek(); return p && p.options ? p.on : []; };
		const labels = () => { const p = peek(); return p && p.options ? p.options.map((o) => o.label) : []; };
		const table = UmaPc.exam.view.table(stars, model, imp, shell, () => 0, {
			ready: starsReady, columns: columns, labels: labels,
			rows: (ks) => model.selectRows(ks),
			counts: (ks) => ks.map((k) => Object.assign({ k: k, lists: [] }, model.selectRead().options[k]))
		});

		const api = {
			panel: panel, stars: stars,
			busy: busy,
			made: made,
			hasStars: starsReady,
			count: (kind) => (tile(kind) ? 1 : imgs(kind).length),
			hasInput: (kind) => imgs(kind).length > 0 || made(kind),
			start: (kind) => click(act(kind === 'capture' ? 'capture' : 'video')),
			stopCapture: () => click(act('cap-stop')),
			capturing: () => !!(q(act('cap-stop', 'result'), 'result') || q(act('cap-stop', 'select'), 'select')),
			pick: function () { const input = q(what === 'result' ? '[data-sr-input]' : '[data-fs-images]'); if (input && !busy()) input.click(); },
			drop: dropFiles,
			imagesPop: function (anchor) {
				const p = KINDS[what].p;
				kit.imagesPop({
					labels: () => [KINDS[what].title],
					loose: () => imgs(what).map((src, i) => ({ file: src, idx: i })),
					removeImage: (k, i) => click(tile(what) ? act('clear') : '[data-' + p + '-remove="' + i + '"]')
				}, shell, 0, anchor, (src) => src, api.pick);
			},
			/** 本育成結果の「1枚にまとめる」。無ければ null */
			buildState: function () {
				const b = q(act('build', 'result'), 'result');
				if (!b) return null;
				return { text: b.textContent && b.textContent !== 'まとめる' ? b.textContent : '1枚にまとめる', off: b.disabled };
			},
			build: () => click(act('build')),
			/** 画像と結合画像を消す（今の欄の「画像をリセット」） */
			clear: () => click(act('clear')),
			/** できた画像への操作。無ければ null */
			outputs: function () {
				if (what === 'list') return null;
				const dl = q('.sr-dl'), color = q('.sr-color'), clear = q(act('clear'));
				const off = !dl || dl.getAttribute('aria-disabled') === 'true' || !dl.getAttribute('href');
				const has = made(what) || imgs(what).length > 0;
				if (!has || !clear) return null;
				return {
					png: picOn() && dl ? { off: off, click: () => { const a = q('.sr-dl'); if (a) a.click(); } } : null,
					color: picOn() && color ? { text: color.textContent, off: color.disabled, click: () => click('.sr-color') } : null,
					clear: { text: clear.textContent, off: clear.disabled, click: () => click(act('clear')) }
				};
			},
			/** 左の列の下の、結合画像の設定。値は今の欄のものを読み、押すと今の欄の同じ物を押す */
			settings: function (root, kind) {
				const off = apiBusy(kind);
				if (kind === 'result') {
					const two = !!q('[data-sr-cols="2"][aria-pressed="true"]', kind), count = q('[data-sr-opt="count"]', kind);
					kit.keyed(root, JSON.stringify([kind, two, count && count.checked, !!count, off]), () => {
						const form = kit.seg([[1, '1列'], [2, '2列']], two ? 2 : 1, (n) => click('[data-sr-cols="' + n + '"]'), 'wide');
						form.dataset.k = 'cols';
						const ck = kit.check('スキルの数', count && count.checked, () => click('[data-sr-opt="count"]'), { disabled: !count || count.disabled || off, note: '色で数えた目安です' });
						ck.dataset.k = 'count';
						root.append(h('div', { class: 'xlr' }, h('span', {}, '形'), form), ck);
					});
					return;
				}
				const cols = qa('[data-fs-col]', kind).map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed') === 'true']);
				const marker = model.plainSelect ? q('[data-fs-marker]', kind) : null;   // UmaStar の印は、今の欄のチェック1つ
				const show = model.stitchShow(), marks = model.marks(), eff = model.scope() === 'efficiency';
				const redo = () => { if (window.UmaFactorSelectPanel) window.UmaFactorSelectPanel.sync(); };
				const need = !!(marker && marker.checked && model.needTarget && model.needTarget());
				kit.keyed(root, JSON.stringify([kind, cols, marker && marker.checked, show.banner, show.legend, marks, eff, off, need]), () => {
					const ck = (label, on, set, key, title, dis) => { const el = kit.check(label, on, set, { disabled: dis }); el.dataset.k = key; if (title) el.title = title; return el; };
					if (!cols.length) {
						const list = h('div', { class: 'xcols' }, ['再獲得因子2', '再獲得因子1', '元因子'].map((c) => kit.button(c, 'u-btn s', null, { disabled: true })));
						list.dataset.k = 'cols';
						root.append(h('div', { class: 'xlab' }, '並べる列（読み取ると選べます）'), list);
					}
					if (cols.length > 1) {
						const only = cols.filter((c) => c[1]).length === 1;
						const list = h('div', { class: 'xcols' }, cols.map((c, i) => kit.button(c[0], 'u-btn s', () => { click('[data-fs-col="' + i + '"]'); }, { 'aria-pressed': String(c[1]), disabled: off || (only && c[1]) })));
						list.dataset.k = 'cols';
						root.append(h('div', { class: 'xlab' }, '並べる列'), list);
					}
					if (model.plainSelect) {
						if (marker) root.append(h('div', { class: 'xg2' }, ck('分類マーカー', marker.checked, () => click('[data-fs-marker]'), 'mark', '', off), need ? model.markerNote() : null));
						return;
					}
					root.append(h('div', { class: 'xg2' },
						ck('検出数カード', show.banner, (v) => { model.setStitchShow('banner', v); redo(); }, 'card', '検出・sp70緑', off),
						ck(eff ? '蹄鉄（効率の区間）' : '印', marks, (v) => { model.setMarks(v); redo(); }, 'mark', eff ? '効率の区間' : '★●◆◇✕', off),
						eff ? null : ck('凡例', show.legend, (v) => { model.setStitchShow('legend', v); redo(); }, 'leg', '印の見かた', off || !marks)));
				});
			},
			wireOptions: function (kind) {
				if (kind === 'result') {
					const count = q('[data-sr-opt="count"]', kind);
					return { what: 'result', two: !!q('[data-sr-cols="2"][aria-pressed="true"]', kind), count: !!(count && count.checked) };
				}
				const show = model.stitchShow(), eff = model.scope() === 'efficiency', marks = model.marks();
				const cols = qa('[data-fs-col]', kind), own = model.plainSelect ? q('[data-fs-marker]', kind) : null;
				return {
					what: 'select', names: cols.length ? cols.map((b) => b.getAttribute('aria-label')) : ['選択肢1', '選択肢2', '選択肢3'],
					show: cols.map((b, i) => (b.getAttribute('aria-pressed') === 'true' ? i : -1)).filter((i) => i >= 0),
					card: !model.plainSelect && show.banner && ocrOn(), mark: model.plainSelect ? !!(own && own.checked) : marks && ocrOn(), eff: eff, leg: !model.plainSelect && show.legend && marks && !eff && ocrOn()
				};
			},
			/** kind が 'list' のときは欄を返してしまう。lower() は、結果が無いときに下へ出す物 */
			sync: function (kind, lower) {
				if (kind === 'list') { lender.sync([]); return; }
				what = kind;
				const a = KINDS[what].api(), el = wrapOf(what);
				if (!a || !el) return;
				observe(el);
				// 今の画面の同じタブを開いた状態にすると、欄が中身を作って見えるようになる
				if (el.hidden) imp.openTab(what);
				imp.keepCaptureInBox();
				el.classList.add('pc-acts-out');
				el.classList.toggle('pc-no-pic', what === 'select' && !picOn());
				lender.sync([{ el: el, place: lent, kind: 'panel' }]);
				const stage = el.querySelector('.sr-video-stage'), working = !!(stage && stage.childElementCount);
				const done = made(what);
				empty.hidden = done || working || !lower;
				if (!empty.hidden) kit.keyed(empty, JSON.stringify([what, api.wireOptions(what), imp.canCapture()]), () => empty.append.apply(empty, lower()));
				stars.hidden = what !== 'select' || !done || !starsReady();
				if (!stars.hidden) table();
			}
		};
		return api;
	};
})();
