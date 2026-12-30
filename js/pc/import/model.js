/* js/pc/import/model.js — 画像の取り込み・読み取り・結合画像の、画面に触らない処理。
 * 新しい画面の部品や幅はここに書かない（スマホの新しい画面もこのまま読む）。
 * 今のページの変数と、今の画面が作る要素（進み具合・結合画像の箱）は、ここで読む。画像や結果は今の部品が持つ。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const imp = UmaPc.imp = UmaPc.imp || {};

	/** bridge は、今のページとのつなぎ（UmaPc.bridge） */
	imp.createModel = function (bridge) {
		const g = (n) => bridge.get(n);
		const el = (id) => document.getElementById(id);
		const listeners = [];
		let timer = 0;
		function emit() {
			clearTimeout(timer);
			timer = setTimeout(() => listeners.forEach((fn) => fn()), 60);
		}
		// 今の画面の中身（横画面の切り出し・進み具合・結合画像）は、知らせなしで変わる。新しい画面の囲いの中の変化は拾わない
		if (window.MutationObserver) {
			new MutationObserver(emit).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'style', 'aria-valuenow'] });
		}

		function busyInfo() {
			const id = g('busyBtnId');
			const busy = !!id || !!g('stitchInProgress') || !!g('videoBusy');
			const btn = id ? el(id) : null;
			const text = btn ? btn.querySelector('[data-busy-text]') : null;
			const pct = btn ? btn.querySelector('[data-busy-pct]') : null;
			return { busy: busy, text: text ? text.textContent : '', pct: pct ? parseInt(pct.textContent, 10) || 0 : 0 };
		}

		function files(k) { return g('persons')[k].files; }

		const model = {
			onChange: function (fn) { listeners.push(fn); return emit; },
			changed: emit,
			labels: function () { return g('PERSON_LABELS'); },
			setLabel: function (s) { return g('PERSON_SETS')[s].label; },
			setLabelById: function (id) { const s = g('PERSON_SETS').find((x) => x.id === id); return s ? s.label : id; },
			files: files,
			isVideo: function (k) { return !!g('persons')[k].video; },
			/** 画面に出す枚数（動画から取った画像は数えない） */
			shownCount: function (k) { return g('personShownCount')(g('persons')[k]); },
			hasImages: function (k) { return files(k).length > 0; },
			anyImages: function () { return g('persons').some((p) => p.files.length > 0); },
			busy: busyInfo,

			add: function (k, list) {
				if (busyInfo().busy || !list.length) return false;
				g('addPersonFiles')(k, Array.from(list));
				emit();
				return true;
			},
			/** 1人分の画像を全部消す。返り値は元に戻す関数（画像が無ければ null） */
			removePerson: function (k) {
				if (busyInfo().busy || !files(k).length) return null;
				const kept = files(k).slice();
				while (files(k).length) g('removePersonImage')(k, files(k).length - 1);
				emit();
				return function () { model.add(k, kept.filter((f) => files(k).indexOf(f) === -1)); };
			},
			clearSet: function (s) {
				if (busyInfo().busy) return null;
				const kept = [0, 1, 2].map((r) => files(s * 3 + r).slice());
				if (!kept.some((list) => list.length)) return null;
				const before = bridge.has('pageUndo') ? g('pageUndo').length : 0;
				g('clearPersonSet')(s);
				emit();
				// 動画から入れたセットは、今の画面の「元に戻す」に積まれる（動画の印ごと戻る）
				if (bridge.has('pageUndo') && g('pageUndo').length > before) return function () { g('performPageUndo')(); emit(); };
				return function () { kept.forEach((list, r) => { if (list.length) model.add(s * 3 + r, list.filter((f) => files(s * 3 + r).indexOf(f) === -1)); }); };
			},

			/** withStitch: 画像結合までするか。終わると解決する */
			run: async function (withStitch) {
				if (busyInfo().busy || !model.anyImages()) return;
				const done = g(withStitch ? 'processImagesAndStitch' : 'processImages')();
				emit();
				// 進み具合は今の画面のボタンの中に出るので、終わるまで読み直す
				const tick = setInterval(emit, 250);
				try { await done; } finally { clearInterval(tick); emit(); }
			},

			/** 読み取り済みの人の番号（今の画面の結果と同じ） */
			readIndexes: function () {
				const res = g('personResults');
				return g('activePersonIndexes')().filter((k) => res[k]);
			},
			hasResult: function () { return g('personResults').some((r) => r); },

			/** 結合画像。セットごとに { id, src, warnings, download(), comments: [{ label, click() }] }。失敗は { error } */
			stitches: function () {
				const box = el('stitch-result-content');
				if (!box) return [];
				const out = [];
				box.querySelectorAll(':scope > [data-stitch-block], :scope > .stitch-err').forEach((b) => {
					if (b.classList.contains('stitch-err')) {
						out.push({ id: '', src: '', error: (b.querySelector('.stitch-err-text') || b).textContent.trim(), warnings: [], comments: [] });
						return;
					}
					const img = b.querySelector('img');
					const link = b.querySelector('a[download]');
					const warnings = [];
					b.querySelectorAll('.video-warn, .bg-amber-50').forEach((w) => warnings.push(w.textContent.trim()));
					const comments = [];
					b.querySelectorAll('button').forEach((btn) => {
						if (/コメントをコピー$/.test(btn.textContent)) comments.push({ label: btn.textContent, click: () => btn.click() });
					});
					out.push({
						id: b.getAttribute('data-stitch-block'),
						src: img ? img.src : '',
						warnings: warnings,
						// 保存する名前は、今の部品が押した瞬間（pointerdown）に入れ直すので、同じ順で呼ぶ
						download: link ? () => { link.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); link.click(); } : null,
						comments: comments
					});
				});
				return out;
			},
			/** 'none' 結合画像が無い・'stale' 読み取り直しが要る・'ready' 「画像を更新」できる・'same' 同じ */
			stitchState: function () { return g('stitchRefreshState')(); },
			refreshStitch: async function () { await g('refreshStitchedImages')(); emit(); },
			/** 読み取りの失敗の文（今の画面が出しているもの） */
			errorText: function () {
				const wrap = el('error-wrap');
				return wrap && !wrap.classList.contains('hidden') ? el('error-content').textContent.trim() : '';
			},
			qualityText: function () {
				const wrap = el('quality-warn-wrap');
				return wrap && !wrap.classList.contains('hidden') ? el('quality-warn-content').textContent.trim() : '';
			},
			cols: function () { return bridge.has('stitchCols') ? g('stitchCols') : g('stitchParts').cols || 3; },
			setCols: function (n) { g('setStitchCols')(n); emit(); },
			setPersons: function (n) { g('setStitchPersons')(n); emit(); },
			personsEffective: function () { return g('stitchPersonsEffective')(); }
		};
		return model;
	};
})();
