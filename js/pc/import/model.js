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
			new MutationObserver(emit).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'style', 'aria-valuenow', 'src'] });   // src は本育成結果・因子選択の小さい画（枠を描いたあとに入る）
		}

		function busyInfo() {
			const id = g('busyBtnId');
			const video = !!g('videoBusy');
			const busy = !!id || !!g('stitchInProgress') || video;
			const btn = id ? el(id) : null;
			const text = btn ? btn.querySelector('[data-busy-text]') : null;
			const pct = btn ? btn.querySelector('[data-busy-pct]') : null;
			return { busy: busy, video: video, text: text ? text.textContent : '', pct: pct ? parseInt(pct.textContent, 10) || 0 : 0 };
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
			/** その人の枠を今は変えられないか／新しい取り込みを始められないか。読み取りの順番待ちがある画面（UmaExam の PC版）は差し替える */
			locked: function () { return busyInfo().busy; },
			importLocked: function () { return busyInfo().busy; },

			/** 1枚ずつ外せる画像（動画から取った画像は、今の画面と同じく外す対象に出さない） */
			loose: function (k) {
				const v = g('persons')[k].video;
				const fromVideo = v && !v.expanded ? new Set(v.files) : null;
				return files(k).map((file, idx) => ({ file: file, idx: idx })).filter((x) => !(fromVideo && fromVideo.has(x.file)));
			},
			removeImage: function (k, idx) {
				if (model.locked(k)) return;
				g('removePersonImage')(k, idx);
				emit();
			},

			add: function (k, list) {
				if (model.locked(k) || !list.length) return false;
				g('addPersonFiles')(k, Array.from(list));
				emit();
				return true;
			},
			/** 1人分の画像を全部消す。返り値は元に戻す関数（画像が無ければ null） */
			removePerson: function (k) {
				if (model.locked(k) || !files(k).length) return null;
				const kept = files(k).slice();
				while (files(k).length) g('removePersonImage')(k, files(k).length - 1);
				emit();
				return function () { model.add(k, kept.filter((f) => files(k).indexOf(f) === -1)); };
			},
			clearSet: function (s) {
				if (model.locked(s * 3)) return null;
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
					const zoom = b.querySelector('.stitch-zoom-open');   // 全画面の拡大・縮小（js/stitch-fit.js）
					b.querySelectorAll('button').forEach((btn) => {
						if (/コメントをコピー$/.test(btn.textContent)) comments.push({ label: btn.textContent, click: () => btn.click() });
					});
					out.push({
						id: b.getAttribute('data-stitch-block'),
						src: img ? img.src : '',
						warnings: warnings,
						zoom: zoom ? () => zoom.click() : null,
						// 保存する名前は、今の部品が押した瞬間（pointerdown）に入れ直すので、同じ順で呼ぶ
						download: link ? () => { link.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); link.click(); } : null,
						comments: comments
					});
				});
				return out;
			},
			/** 動画・取り込みでできたセットごとの結合画像への操作。今の画面の欄の中のボタンを押す。
			 *  { set, label, download(), zoom(), comments: [{ label, click() }], refresh: { disabled, click() } | null, persons: { label, click() } | null } */
			videoOutputs: function () {
				return [0, 1].map((s) => {
					const box = model.setWrap(s).querySelector('.video-result');
					const block = box && box.querySelector('[data-stitch-block]');
					if (!block) return null;
					const link = block.querySelector('a[download]');
					const zoom = block.querySelector('.stitch-zoom-open');
					const rb = box.querySelector('[data-video-refresh]');
					const more = box.querySelector('.video-showcols');
					return {
						set: s,
						src: (block.querySelector('img') || {}).src || '',
						download: link ? () => { link.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); link.click(); } : null,
						zoom: zoom ? () => zoom.click() : null,
						comments: [...block.querySelectorAll('button')].filter((b) => /コメントをコピー$/.test(b.textContent)).map((b) => ({ label: b.textContent, click: () => b.click() })),
						refresh: rb ? { label: rb.textContent.trim(), disabled: rb.disabled, click: () => rb.click() } : null,
						persons: more ? { label: more.textContent, click: () => more.click() } : null
					};
				}).filter(Boolean);
			},
			/** 'none' 結合画像が無い・'stale' 読み取り直しが要る・'ready' 「画像を更新」できる・'same' 同じ */
			stitchState: function () { return g('stitchRefreshState')(); },
			/** 'stale' で「画像を更新」が押せない理由（今の画面の文） */
			staleReason: function () { const e = el('stitch-refresh-note'); return e ? e.textContent.trim() : ''; },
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

			/* ---- 動画・PC の画面の取り込み。処理も進み具合も今の部品のまま ---- */
			/** 'shot' 静止画・'video' 動画（今の画面の「静止画｜動画」と同じ値） */
			mode: function () { return g('uploadMode'); },
			setMode: function (m) { g('setUploadMode')(m); emit(); },
			canCapture: function () { return !!g('captureOffered')(); },
			/** ファイルの選択とウィンドウの選択は、押した操作の中で呼ぶ */
			pickVideo: function (s) { g('selectPersonSet')(s); g('openVideoImport')(); emit(); },
			capture: function (s) { g('selectPersonSet')(s); g('startPcCapture')(); emit(); },
			/** 今の画面の見えていないタブを、この画面で使うものに合わせる。what は 'list'・'result'・'select' */
			openTab: function (what) { g('selectPersonSet')(what === 'result' ? 'skill' : what === 'select' ? 'fsel' : g('activePersonSet')); emit(); },
			/** 今の画面の部品（借りて見せる）。セット s の欄・動画の進み具合・失敗の知らせ */
			setWrap: function (s) { return el('personset-' + g('PERSON_SETS')[s].id + '-wrap'); },
			videoBoxes: function () { return [el('video-progress'), el('video-error')].filter(Boolean); },
			/** セット s の欄に、進み具合・取り込みの映像・失敗・結合画像のどれかがあるか */
			setHasVideoParts: function (s) {
				const w = el('personset-' + g('PERSON_SETS')[s].id + '-wrap');
				const stage = w && w.querySelector('.video-cap-stage');
				return !!(w && ((stage && stage.childElementCount) || w.querySelector('.video-result')));
			},
			/** 今の画面は、横の広い画面で取り込みの映像を右の余白へ出す（0.5秒ごと）。新しい画面では、箱の id を外して枠の中に置いたままにする */
			keepCaptureInBox: function () {
				const box = el('cap-box');
				if (!box) return;
				box.id = 'cap-box-pc';
				document.body.classList.remove('cap-side');
				const v = el('cap-video');
				if (v && v.parentElement !== box) {
					box.prepend(v);
					const m = v.querySelector('video');
					if (m) m.play().catch(function () { /* 流れなくても取り込みは続く */ });
				}
			},
			/** 今の画面へ戻るときは、箱の id を戻す */
			releaseCapture: function () { const box = el('cap-box-pc'); if (box) box.id = 'cap-box'; },
			personsEffective: function () { return g('stitchPersonsEffective')(); },
			/** 「入れる人」の選択肢。画像のある人より多い人数は押せない（今の画面と同じ） */
			personsItems: function () { const m = g('stitchPersonsMax')(); return [[3, '3人'], [2, '親と祖1'], [1, '親だけ']].map((x) => [x[0], x[1], m > 0 && x[0] > m]); }
		};
		return model;
	};
})();
