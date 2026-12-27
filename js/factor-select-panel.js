/* 「因子選択」（育成の終わりに、どの因子にするか選ぶ画面）のタブの中身。動画から選択肢を横に並べた1枚の画像を作り、列の名前のボタンで列を外す・戻す。
 * 動画から札の画を作るのと1枚に並べるのは js/factor-select.js。親A〜祖B2 の枠（persons）・照合結果・Deck へ送るぶんには入れない。
 *
 * - 列は最後の1つを外せない（外す列を選び直すときに空の画像にならないように）。外した列はページを開き直すか、新しい動画を取り込むまで覚える。
 * - 枠（②で選んだスキル・分類マーカー）は、ページが host.marks を渡したときだけ付く。名前の読み取り（OCR）は、②でスキルを選んでいるときだけ行う。
 *   画像は読み取りを待たずに出し、読み終わったら枠を付けて描き直す。②の選択を変えたあとは、読んだ文字を照合し直すだけ（読み直さない）。
 * - 枠と手で付けた色は「選択肢の番号・札の番号」で持つので、列を外しても残りの列の同じ札に付く。色を付けた札には分類マーカーを描かない。
 * - 動画だけの画面なので、ページは「静止画」を押せなくする（js/ocr-page-shared.js の applyUploadMode）。
 * 欄の見た目は js/skill-result.js の .sr-* を使う（同じページで先に mount される）。文はすべて FS_TEXTS と、ページの動画の文（host.video.text） */
(function () {
	'use strict';
	const FACTOR_SELECT_PANEL_JS_VERSION = '2026-12-27b';

	const FS_TEXTS = {
		'fs.title': '因子選択',
		'fs.lead': '「因子選択」の動画から、選択肢を横に並べた1枚の画像を作ります。',
		'fs.howto1': '・選択肢ごとに、一番下までゆっくりスクロール。',
		'fs.howto2': '・左右の矢印で、すべての選択肢を映す。',
		'fs.cap': 'ゲームの「因子選択」を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、選択肢ごとに一番下までスクロールして、止めてください。映像はこの PC の中だけで使います。',
		'fs.clear': 'クリア',
		'fs.settings': '結合画像の設定',
		'fs.cols': '並べる列',
		'fs.keep1': '1列は残してください',
		'fs.marker': '分類マーカー',
		'fs.prog.make': '結合画像を作っています',
		'fs.done': '因子選択の画像を作りました',
		'fs.cleared': '因子選択の画像を消しました',
		'fs.restored': '消した画像を戻しました',
		'fs.reading': 'スキルの名前を読み取っています…',
		'fs.readfail': 'スキルの名前を読み取れなかったため、枠は付いていません。',
		'fs.warn.unseen': '{列} は動画に写っていません。',
		'fs.warn.partial': '{列} は一番下まで写っていないようです。画像は写っている所までです。',
		'fs.warn.doubt': '{列} の因子が抜けているか、ずれているかもしれません。抜けていたら動画を撮り直してください。',
		'fs.err.noscreen': '動画の中に「因子選択」の画面が見つかりませんでした。「因子選択」を開いてから撮り直してください。',
		'fs.cap.fail.band': '「因子選択」の画面を見つけられませんでした。「因子選択」を開いてから取り込んでください。'
	};
	const t = (key, vars) => FS_TEXTS[key].replace(/\{([^}]+)\}/g, (m, k) => (vars && k in vars) ? String(vars[k]) : m);
	const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

	const LINE_OVER_CARD = 0.0625;     // 枠の太さ（札の高さの比。因子一覧の枠と同じ）
	const LEGEND_FONT = 33;            // 枠の見かたの字（札の画を標準の大きさにしたときの px。墨の高さが札の名前の 0.85 倍）
	const COL_MIN = 240, RESERVE = 90; // 画面に出すときの1列の幅の下限と、画面の高さから引く分
	const SMALL_U = 570;               // 札の幅がこれより小さい動画は「ウィンドウが小さいため…」を出す（親A の横画面と同じ境）

	const st = {
		host: null, root: null, shown: false,
		R: null,             // UmaFactorSelect.importVideo の戻り値
		off: {},             // 外した列 { 選択肢の番号: true }
		colors: {},          // 手で付けた色 { '選択肢:札の番号': 色の番号 }
		marker: false,
		text: null,          // 読み取った行（host.marks.read の戻り値）
		names: null, nameKey: '', readKey: '',   // names[選択肢][灰色の札の番号] = 名前
		reading: false, readFail: false, readCtrl: null,
		png: null,           // { url, blob, w, h }
		canvas: null, drawn: '', gen: 0,
		vbusy: null, stageEl: null, howto: false, capSession: null
	};
	const vt = (key, vars) => st.host.video.text(key, vars);
	const captureOffered = () => !!(window.UmaPcCapture && st.host.video.captureOffered && st.host.video.captureOffered());
	const onCols = () => st.R.options.map((_, k) => k).filter((k) => !st.off[k]);
	const cardKey = (b) => b.op + ':' + b.row;

	/* ───────── 1枚の画像 ───────── */
	const frameBox = (b) => ({ left: b.x0, right: b.x1, top: b.y0, bottom: b.y1, starFrom: b.x1, starTo: b.x1, line: Math.max(2, Math.round((b.y1 - b.y0) * LINE_OVER_CARD)) });
	const kindsNow = () => (st.names && st.host.marks ? st.host.marks.kinds(st.marker) : {});
	/** 今の列・枠・色（colors を渡せばその色）で1枚を組む */
	function build(colors) {
		const on = onCols(), kinds = kindsNow(), map = colors || st.colors;
		const nameOf = (b) => (b.i >= 0 && st.names && st.names[b.op] ? st.names[b.op][b.i] : null);
		const any = on.some((k) => st.names && st.names[k] && st.names[k].some((n) => n && kinds[n]));
		const out = window.UmaFactorSelect.compose(st.R, on, { legend: st.marker && any ? (w, k) => st.host.marks.legend(w, Math.round(LEGEND_FONT * k)) : null });
		const ctx = out.canvas.getContext('2d', { willReadFrequently: true });
		const marks = [], own = [];
		out.boxes.forEach((b) => {
			const c = map[cardKey(b)];
			if (c !== undefined) { own.push({ box: frameBox(b), c }); return; }
			const name = nameOf(b);
			if (name && kinds[name]) marks.push({ box: frameBox(b), kind: kinds[name] });
		});
		// 枠の線が「トレーナーアビリティ」の字を横切らないよう、枠を描いたあとに印だけを元の画で重ねる
		const tagged = marks.length || own.length ? out.boxes.filter((b) => b.tag) : [];
		let plain = null;
		if (tagged.length) { plain = document.createElement('canvas'); plain.width = out.canvas.width; plain.height = out.canvas.height; plain.getContext('2d').drawImage(out.canvas, 0, 0); }
		if (marks.length) st.host.marks.draw(ctx, marks);
		if (own.length && window.UmaManualColor) window.UmaManualColor.draw(ctx, own);
		if (plain) {
			ctx.save();
			ctx.beginPath();
			tagged.forEach(({ tag: g }) => { const r = (g.y1 - g.y0) / 2; ctx.moveTo(g.x0 + r, g.y0); ctx.arc(g.x1 - r, g.y0 + r, r, -Math.PI / 2, Math.PI / 2); ctx.arc(g.x0 + r, g.y0 + r, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath(); });
			ctx.clip();
			ctx.drawImage(plain, 0, 0);
			ctx.restore();
			plain.width = plain.height = 0;
		}
		out.marks = marks.length;
		return out;
	}
	const signature = () => JSON.stringify([onCols(), st.marker, st.colors, st.nameKey, kindsNow()]);
	function setPng(next) {
		if (st.png) URL.revokeObjectURL(st.png.url);
		st.png = next;
	}
	/** 組み直して画面に出す。PNG ができるまでは描いた画をそのまま見せ、保存のリンクは押せない */
	function redraw() {
		if (!st.R) return Promise.resolve();
		const gen = ++st.gen, out = build(), c = out.canvas;
		st.drawn = signature();
		st.last = { boxes: out.boxes, marks: out.marks, w: c.width, h: c.height, cols: onCols() };
		if (st.canvas) st.canvas.remove();
		st.canvas = c;
		setPng(null);
		renderResult();
		return new Promise((res) => c.toBlob(res, 'image/png')).then((blob) => {
			if (gen !== st.gen || !blob) return;
			setPng({ url: URL.createObjectURL(blob), blob, w: c.width, h: c.height });
			st.canvas = null;
			renderResult();
			c.remove();
		});
	}
	/** 枠の幅・画面の高さ・列の数から、画面に出す幅を決める */
	function fit() {
		const box = st.root && st.root.querySelector('.fs-box'), el = box && box.firstElementChild;
		if (!el || !box.clientWidth || !st.last) return;
		const byHeight = (window.innerHeight - RESERVE) * st.last.w / st.last.h;
		el.style.width = Math.floor(Math.min(box.clientWidth, Math.max(byHeight, COL_MIN * st.last.cols.length))) + 'px';
	}

	/* ───────── スキルの名前（枠を付ける札を決める） ───────── */
	/** ②の選択に合わせて、名前を読む・照合し直す。何も選んでいなければ枠なし */
	async function syncNames() {
		const M = st.host.marks;
		if (!st.R || !M || st.vbusy) return;
		const key = M.key();
		if (!key) { st.names = null; st.nameKey = ''; refresh(); return; }
		if (st.text) {
			if (st.nameKey !== key) { st.names = M.match(st.text); st.nameKey = key; }
			refresh();
			return;
		}
		if (st.reading || st.readFail === key) return;
		const R = st.R, ctrl = st.readCtrl = new AbortController();
		st.reading = true; st.readFail = false;
		renderNote();
		try {
			const text = await M.read(R.options, ctrl.signal);
			if (st.R === R) st.text = text;
		} catch (e) {
			if (st.R === R && !ctrl.signal.aborted) { console.error(e); st.readFail = key; }
		}
		if (st.readCtrl !== ctrl) return;   // 読んでいる間に動画を入れ替えた
		st.reading = false;
		renderNote();
		if (st.text) syncNames();
	}
	function refresh() {
		renderNote();
		if (st.R && signature() !== st.drawn) redraw();
	}

	/* ───────── 欄 ───────── */
	const SPIN = () => st.host.video.svgSpin || '';
	function headHtml() {
		const label = esc(vt('video.howto.btn'));
		return '<div class="sr-head">' +
				(st.R ? '<button type="button" class="text-[11px] text-slate-400 hover:text-red-600 underline underline-offset-2 cursor-pointer" data-fs-act="clear"' + (st.vbusy ? ' disabled' : '') + '>' + esc(t('fs.clear')) + '</button>' : '<span class="fs-gap"></span>') +
				'<button type="button" class="uma-help-btn video-howto-btn" data-fs-act="howto" aria-expanded="' + st.howto + '" aria-label="' + label + '" title="' + label + '">?</button>' +
			'</div>' +
			'<div class="uma-help-box video-howto-box"' + (st.howto ? '' : ' hidden') + '>' + esc(t('fs.lead')) +
				'<br><br><strong>' + esc(vt('video.howto.title')) + '</strong><br>' + esc(t('fs.howto1')) + '<br>' + esc(t('fs.howto2')) +
				(captureOffered() ? '<br><br><strong>' + esc(vt('video.howto.capTitle')) + '</strong><br>' + esc(t('fs.cap')) : '') +
			'</div>';
	}
	function videoRowHtml() {
		const v = st.host.video, dis = st.vbusy ? ' disabled' : '';
		return '<div class="sr-video-row video-pick-row">' +
			'<button type="button" class="video-pick-btn" data-fs-act="video"' + dis + '>' + (v.svg || '') + '<span>' + esc(vt('video.btn.pick')) + '</span></button>' +
			(captureOffered() ? '<button type="button" class="video-capture-btn" data-fs-act="capture"' + dis + '>' + (v.svgWindow || '') + '<span>' + esc(vt('video.btn.capture')) + '</span></button>' : '') +
			'</div>';
	}
	// 列の名前。狭い画面では「再獲得」と「因子N」の2行に分ける
	const nameHtml = (s) => { const m = /^(再獲得)(因子\d+)$/.exec(s); return m ? '<span>' + m[1] + '</span><span>' + m[2] + '</span>' : '<span>' + esc(s) + '</span>'; };
	function settingsHtml() {
		if (!st.R && !st.host.marks) return '';
		return '<div class="sr-show">' +
			'<p class="sr-show-title"><i data-lucide="sliders-horizontal"></i><span>' + esc(t('fs.settings')) + '</span></p>' +
			(st.R ? '<div class="fs-cols" role="group" aria-label="' + esc(t('fs.cols')) + '" style="--fs-n:' + st.R.options.length + '">' + st.R.options.map((op, k) =>
				'<button type="button" class="fs-col" data-fs-col="' + k + '" aria-label="' + esc(op.label) + '" aria-pressed="' + !st.off[k] + '">' + nameHtml(op.label) + '</button>').join('') + '</div>' : '') +
			(st.host.marks ? '<div class="sr-show-list"><label class="sr-show-item"><input type="checkbox" class="sr-show-check" data-fs-marker' + (st.marker ? ' checked' : '') + ' /><span>' + esc(t('fs.marker')) + '</span></label></div>' : '') +
		'</div>';
	}
	function warnings() {
		const R = st.R, join = (list) => list.map((o) => o.label || o).join('・'), out = [];
		if (R.unit < SMALL_U) out.push(vt('video.warn.window'));
		if (R.unseen.length) out.push(t('fs.warn.unseen', { 列: join(R.unseen) }));
		const partial = R.options.filter((o) => o.partial), doubt = R.options.filter((o) => o.missing || o.strange);
		if (partial.length) out.push(t('fs.warn.partial', { 列: join(partial) }));
		if (doubt.length) out.push(t('fs.warn.doubt', { 列: join(doubt) }));
		return out;
	}
	function render() {
		const r = st.root;
		if (!r || !st.shown) return;
		const row = videoRowHtml(), warns = st.R ? warnings() : [];
		r.innerHTML = '<div class="sr-panel fs-panel' + (st.stageEl && st.stageEl.querySelector('.cap-box') ? ' sr-cap-on' : '') + '" data-fs-panel>' + headHtml() +
			(st.R || !window.UmaShotGuide ? row : window.UmaShotGuide.html('factor', row)) +
			'<input type="file" accept="video/*" hidden data-fs-input />' +
			'<div data-fs-stage></div>' + settingsHtml() +
			'<p class="sr-note fs-note" role="status" data-fs-note hidden></p>' +
			(st.R ? '<div class="sr-result"><div class="sr-result-block">' +
				(warns.length ? '<div class="sr-warn" role="status">' + warns.map((s) => '<p>' + esc(s) + '</p>').join('') + '</div>' : '') +
				'<div class="sr-result-head" data-fs-head></div><div class="fs-box"></div></div></div>' : '') +
			'</div>';
		const slot = r.querySelector('[data-fs-stage]');
		if (st.stageEl) {
			slot.replaceWith(st.stageEl);
			const m = st.stageEl.querySelector('video');
			if (m && m.paused) m.play().catch(() => { /* 流れなくても取り込みは続く */ });
		}
		if (window.lucide && r.querySelector('[data-lucide]')) { try { window.lucide.createIcons(); } catch (e) { /* アイコンが無くても動く */ } }
		renderNote();
		renderResult();
	}
	function renderNote() {
		const el = st.root && st.root.querySelector('[data-fs-note]');
		if (!el) return;
		const note = !st.R ? '' : st.reading ? t('fs.reading') : st.readFail ? t('fs.readfail') : (st.marker && st.host.marks && st.host.marks.note ? st.host.marks.note() : '');
		el.innerHTML = (st.reading ? SPIN() : '') + '<span>' + esc(note) + '</span>';
		el.hidden = !note;
	}
	function renderResult() {
		const head = st.root && st.root.querySelector('[data-fs-head]'), box = st.root && st.root.querySelector('.fs-box');
		if (!head || !box) return;
		if (!head.firstChild) {
			if (window.UmaManualColor && st.host.setDlContent) {
				const cb = document.createElement('button');
				cb.type = 'button';
				cb.className = 'uma-btn uma-btn--secondary sr-color';
				cb.textContent = window.UmaManualColor.TEXTS.title;
				cb.setAttribute('data-fs-act', 'color');
				head.appendChild(cb);
			}
			const a = document.createElement('a');
			a.className = 'uma-btn uma-btn--primary sr-dl';
			a.setAttribute('data-fs-dl', '');
			// PNG ができるまで押せない（共有のシートは押した瞬間に画像が要る。js/stitch-share.js）
			a.addEventListener('click', (e) => { if (!st.png) { e.preventDefault(); e.stopImmediatePropagation(); } });
			if (st.host.setDlContent) st.host.setDlContent(a);
			if (st.host.attachSaveName) st.host.attachSaveName(a);
			if (window.UmaStitchShare) window.UmaStitchShare.attach(a, () => st.png && st.png.blob);
			head.appendChild(a);
		}
		const a = head.querySelector('[data-fs-dl]');
		if (st.png) a.href = st.png.url; else a.removeAttribute('href');
		a.setAttribute('aria-disabled', String(!st.png));
		if (st.png) {
			const img = document.createElement('img'), png = st.png;
			img.alt = t('fs.title') + 'の結合画像';
			img.src = png.url;
			// 読み込みが終わってから入れ替える（描いた画との間で、欄が一度つぶれないように）
			img.decode().catch(() => { /* 出すだけ出す */ }).then(() => { if (st.png === png && box.isConnected) { box.replaceChildren(img); fit(); } });
		} else if (st.canvas) box.replaceChildren(st.canvas);
		fit();
	}

	/* ───────── 列・設定・色 ───────── */
	function flip(k) {
		if (!st.off[k] && onCols().length === 1) { if (st.host.toast) st.host.toast(t('fs.keep1'), 'warn'); return; }
		if (st.off[k]) delete st.off[k]; else st.off[k] = true;
		st.root.querySelectorAll('[data-fs-col]').forEach((b) => b.setAttribute('aria-pressed', String(!st.off[b.getAttribute('data-fs-col')])));
		redraw();
	}
	function loadSettings() {
		try { const v = JSON.parse(localStorage.getItem(st.host.storageKey) || 'null'); st.marker = !!(v && v.marker === true); } catch (e) { st.marker = false; }
	}
	function setMarker(on) {
		st.marker = on;
		try { localStorage.setItem(st.host.storageKey, JSON.stringify({ marker: on })); } catch (e) { /* 覚えられなくても動く */ }
		refresh();
	}
	function openColor() {
		const M = window.UmaManualColor;
		if (!M || M.isOpen() || !st.R || st.vbusy) return;
		const first = build(), keys = first.boxes.map(cardKey), colors = {}, hidden = {};
		keys.forEach((key, i) => { if (st.colors[key] !== undefined) colors[i] = st.colors[key]; });
		// 今は外している列の色は、そのまま残す
		Object.keys(st.colors).forEach((key) => { if (keys.indexOf(key) < 0) hidden[key] = st.colors[key]; });
		M.open({
			canvas: first.canvas, boxes: first.boxes, colors,
			render: async (map) => {
				const next = Object.assign({}, hidden);
				Object.keys(map).forEach((i) => { next[keys[i]] = map[i]; });
				st.colors = next;
				return build().canvas;
			},
			close: (now, changed) => (changed ? redraw() : null),
			saveLink: (a, getBlob) => {
				if (st.host.attachSaveName) st.host.attachSaveName(a);
				if (window.UmaStitchShare) window.UmaStitchShare.attach(a, getBlob);
				st.host.setDlContent(a);
			}
		});
	}
	function put(state) {
		if (st.readCtrl) st.readCtrl.abort();
		st.readCtrl = null; st.gen++;
		Object.assign(st, { R: null, off: {}, colors: {}, text: null, names: null, nameKey: '', reading: false, readFail: false, drawn: '', last: null, canvas: null }, state);
		setPng(null);
	}
	function clear() {
		const keep = { R: st.R, off: st.off, colors: st.colors, text: st.text, names: st.names, nameKey: st.nameKey };
		put({});
		clearStage();
		render();
		if (st.host.undo) st.host.undo({ apply: () => { put(keep); render(); redraw(); syncNames(); }, probe: () => String(st.R === keep.R), doneLabel: t('fs.cleared'), undoneLabel: t('fs.restored') });
	}

	/* ───────── 動画 ───────── */
	function stage() {
		if (!st.stageEl) { st.stageEl = document.createElement('div'); st.stageEl.className = 'sr-video-stage'; }
		return st.stageEl;
	}
	function clearStage() { if (st.stageEl) st.stageEl.textContent = ''; }
	function renderProgress(step, ratio) {
		const names = [vt('video.prog.read'), t('fs.prog.make'), vt('video.prog.done')], pct = Math.max(0, Math.min(100, Math.round(ratio * 100))), s = stage();
		let el = s.querySelector('.fs-progress');
		if (!el) {
			el = document.createElement('div');
			el.className = 'fs-progress p-4 rounded-xl bg-green-50 border border-green-200';
			el.setAttribute('role', 'status');
			el.setAttribute('aria-live', 'polite');
			el.innerHTML = '<div class="flex justify-between text-xs font-semibold text-green-900 mb-2"><span class="flex items-center gap-1.5">' + SPIN()
				+ '<span class="video-prog-label"></span></span><span class="video-prog-pct"></span></div>'
				+ '<div class="h-2 bg-green-200/70 rounded-full overflow-hidden"><div class="video-prog-bar h-full bg-green-600 rounded-full"></div></div>'
				+ '<ol class="video-steps"></ol>'
				+ '<div class="video-prog-foot"><small>' + esc(vt('video.prog.foot')) + '</small>'
				+ '<button type="button" class="uma-btn uma-btn--secondary" data-fs-act="abort" style="min-height:44px">' + esc(vt('video.btn.abort')) + '</button></div>';
			s.appendChild(el);
		}
		el.querySelector('.video-prog-label').textContent = names[step] + '…';
		el.querySelector('.video-prog-pct').textContent = pct + '%';
		el.querySelector('.video-prog-bar').style.width = pct + '%';
		el.querySelector('.video-steps').innerHTML = names.map((n, i) => {
			const k = i < step ? 'done' : (i === step ? 'now' : 'todo');
			return '<li data-st="' + k + '"><i>' + (k === 'done' ? '✓' : (k === 'now' ? '▸' : '・')) + '</i>' + esc(n) + '</li>';
		}).join('');
	}
	const notFound = (e) => !!e && (e.code === 'band' || e.code === 'too-few');
	function showError(e) {
		const el = document.createElement('div');
		el.className = 'fs-error rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex gap-2';
		el.setAttribute('role', 'alert');
		el.innerHTML = (st.host.video.svgTri ? st.host.video.svgTri('text-red-500') : '') + '<div>' + esc(notFound(e) ? t('fs.err.noscreen') : vt('video.err.unreadable')) + (st.R ? '<br>' + esc(vt('video.err.keep')) : '') + '</div>';
		stage().appendChild(el);
	}
	function showCaptureFail(kind) {
		stage().innerHTML = '<div class="cap-fail" role="alert">' + (st.host.video.svgTri ? st.host.video.svgTri('text-red-500') : '') + '<p>' + esc(kind === 'band' ? t('fs.cap.fail.band') : vt('video.cap.fail.' + kind)) + '</p><button type="button" class="uma-btn uma-btn--secondary" data-fs-act="capture">' + esc(vt('video.cap.retry')) + '</button></div>';
	}
	/** input … 動画の File・取り込みの一回分（o.capture。UmaPcCapture.begin の戻り値）・フレームの出どころ（drawAt を持つもの）。置き換えるのは成功したときだけ */
	async function runVideo(input, o) {
		const capture = !!(o && o.capture), V = window.UmaVideoFrames;
		if (!input || st.vbusy || !V || !window.UmaFactorSelect) return { ok: false };
		const ctrl = new AbortController(), log = (line) => { if (st.host.log) st.host.log(line); };
		st.vbusy = { ctrl };
		clearStage();
		if (o && o.limit) stage().innerHTML = '<p class="cap-note">' + esc(vt('video.cap.limit')) + '</p>';
		renderProgress(0, 0);
		render();
		let src = null;
		try {
			src = capture ? await V.untilAbort(input.open(ctrl.signal), ctrl.signal) : (typeof input.drawAt === 'function') ? input : await V.openSource(input, { signal: ctrl.signal });
			log('[因子選択] 出どころ ' + (src.kind || '?') + (src.codec ? '・' + src.codec : '') + '・' + src.width + 'x' + src.height + '・' + src.duration.toFixed(1) + '秒');
			const R = await window.UmaFactorSelect.importVideo(src, { signal: ctrl.signal, log, onProgress: (r) => renderProgress(r < 0.62 ? 0 : 1, r) });
			const old = st.R;
			put({ R });
			if (old) old.options.forEach((op) => { op.pic.width = op.pic.height = 0; });
			clearStage();
			st.vbusy = null;
			render();
			await redraw();
			if (st.host.toast) st.host.toast(t('fs.done'));
			syncNames();
			return { ok: true, options: R.options.length };
		} catch (e) {
			clearStage();
			if (V.isAbortError(e)) { if (st.host.toast) st.host.toast(st.R ? vt('video.toast.cancel') : vt('video.toast.cancel').split('。')[0]); return { ok: false, aborted: true }; }
			const kind = capture ? (e && e.capFail) || (notFound(e) ? 'band' : null) : null;
			if (!kind && !notFound(e)) console.error(e);
			log('[因子選択] 取り込めませんでした（' + (kind || (e && e.code) || '不明') + '）: ' + (e && e.message));
			if (kind) showCaptureFail(kind); else showError(e);
			return { ok: false, error: kind || (e && e.code) || 'error' };
		} finally {
			if (src && src !== input && typeof src.close === 'function') { try { src.close(); } catch (e) { /* 閉じられなくてもよい */ } }
			if (capture && typeof input.dispose === 'function') input.dispose();
			if (st.vbusy) { st.vbusy = null; render(); }
		}
	}
	/** 取り込み中の画（ImageData）から「因子選択」の一覧の場所を探す（js/pc-capture.js の hooks.finder） */
	function finder(img) {
		const F = window.UmaFactorSelect, f = F.findList(img, true);
		return f ? Object.assign({ ok: true, reason: '', how: 'factor-select', warns: [] }, F.rectOf(f, img.width, img.height)) : { ok: false, reason: 'band', warns: [] };
	}
	async function startCapture() {
		if (st.vbusy || !window.UmaPcCapture) return;
		st.vbusy = { ctrl: new AbortController() };
		let session = null, stopped = false;
		try {
			session = await window.UmaPcCapture.begin({
				finder, onTick: capTick,
				onStop: (reason) => { if (stopped) return; stopped = true; Promise.resolve().then(() => { st.capSession = null; st.vbusy = null; runVideo(session, { capture: true, limit: reason === 'limit' }); }); }
			});
		} catch (e) {
			st.vbusy = null;
			clearStage();
			if (!e || e.name !== 'NotAllowedError') { console.error(e); showError(e); }   // 選ぶのをやめたときは入口に戻すだけ
			render();
			return;
		}
		st.capSession = session;
		const s = stage();
		s.innerHTML = '<div class="cap-box fs-cap"><div class="cap-video"><video muted playsinline></video><div class="cap-frame" hidden></div></div><div class="cap-body">'
			+ '<p class="cap-howto">' + esc(t('fs.howto1')) + '</p><p class="cap-howto">' + esc(t('fs.howto2')) + '</p>'
			+ '<p class="cap-time" hidden><span class="cap-dot" aria-hidden="true"></span><span></span></p>'
			+ '<div class="cap-actions"><button type="button" class="uma-btn uma-btn--primary" data-fs-act="cap-stop">' + esc(vt('video.cap.stop')) + '</button></div></div></div>';
		const m = s.querySelector('video');
		m.srcObject = session.stream;
		m.play().catch(() => { /* 流れなくても取り込みは続く */ });
		render();
	}
	// 見つかったら青い枠と残り時間を出す
	function capTick(tk) {
		const s = st.stageEl, vid = s && s.querySelector('.cap-video'), time = s && s.querySelector('.cap-time'), frame = s && s.querySelector('.cap-frame');
		if (!vid || !time || !frame) return;
		const found = !!(tk.area && tk.area.w && tk.width);
		time.hidden = !found;
		frame.hidden = !found;
		if (!found) return;
		const sec = Math.ceil(tk.rest), bw = vid.clientWidth, bh = vid.clientHeight, q = Math.min(bw / tk.width, bh / tk.height), ox = (bw - tk.width * q) / 2, oy = (bh - tk.height * q) / 2;
		time.lastChild.textContent = vt('video.cap.remain', { t: Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') });
		Object.assign(frame.style, { left: (ox + tk.area.x * q) + 'px', top: (oy + tk.area.y * q) + 'px', width: (tk.area.w * q) + 'px', height: (tk.area.h * q) + 'px' });
	}

	/* ───────── 操作 ───────── */
	function onClick(e) {
		const el = e.target.closest && e.target.closest('[data-fs-act],[data-fs-col]');
		if (!el || el.disabled) return;
		if (el.hasAttribute('data-fs-col')) { flip(Number(el.getAttribute('data-fs-col'))); return; }
		const act = el.getAttribute('data-fs-act');
		if (act === 'howto') {
			st.howto = !st.howto;
			el.setAttribute('aria-expanded', String(st.howto));
			st.root.querySelector('.video-howto-box').hidden = !st.howto;
		}
		// ファイルの選択は押した操作の中で開く（iPhone の Safari は操作の外からは開かない）
		else if (act === 'video') { const input = st.root.querySelector('[data-fs-input]'); if (!st.vbusy) { input.value = ''; input.click(); } }
		else if (act === 'capture') startCapture();
		else if (act === 'cap-stop') { if (st.capSession) st.capSession.stop('stop'); }
		else if (act === 'abort') { if (st.vbusy) st.vbusy.ctrl.abort(); }
		else if (act === 'clear') clear();
		else if (act === 'color') openColor();
	}
	const FS_CSS = [
		'.fs-panel .fs-gap{margin-right:auto}',
		'.fs-panel .sr-video-row{display:flex}',
		'.fs-panel .video-pick-btn,.fs-panel .video-capture-btn{display:flex}',
		'.fs-cols{display:grid;grid-template-columns:repeat(var(--fs-n),minmax(0,1fr));margin:0 0 var(--uma-sp-1-5);border:1px solid var(--uma-border-strong);border-radius:var(--uma-r-tool);overflow:hidden}',
		'.fs-col{min-width:0;min-height:44px;padding:0;border:0;background:var(--uma-surface);color:var(--uma-text-heading);font:inherit;font-size:11px;font-weight:700;line-height:1.3;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;white-space:nowrap}',
		'.fs-col+.fs-col{border-left:1px solid var(--uma-border-strong)}',
		'.fs-col[aria-pressed="true"]{background:var(--uma-surface-inverse);color:var(--uma-text-inverse)}',
		'.fs-col:focus-visible{outline:2px solid var(--uma-focus-ring);outline-offset:-2px}',
		'@media (min-width:641px){.fs-col{flex-direction:row;font-size:13px}}',
		'.fs-note{display:flex;align-items:center;justify-content:center;gap:6px}',
		'.fs-note[hidden]{display:none}',
		'.fs-box{overflow-x:auto;text-align:center;line-height:0}',
		'.fs-box>canvas,.fs-box>img{display:inline-block;max-width:none;height:auto;vertical-align:top;background:#fff}',
		'.fs-panel .sr-dl[aria-disabled="true"]{cursor:default}'
	].join('\n');
	/** host = { storageKey（分類マーカーを覚える localStorage のキー）, toast(text), log(line), attachSaveName(link), setDlContent(link), undo(entry)（左下の「元に戻す」）,
	 *          video: { text(key, vars), svg, svgWindow, svgSpin, svgTri(cls), captureOffered() },
	 *          marks（無ければ枠を付けない）: { key() 今の②の選択の印（何も無ければ ''）, read(options, signal) 名前を読む, match(text) → names[選択肢][灰色の札の番号],
	 *                 kinds(marker) → { 名前: 種類 }, draw(ctx, [{ box, kind }]), legend(幅, 字の px) → 画, note() 分類マーカーを付けられないときの文 } } */
	function mount(root, host) {
		if (!document.getElementById('fs-style')) {
			const s = document.createElement('style');
			s.id = 'fs-style';
			s.textContent = FS_CSS;
			document.head.appendChild(s);
		}
		st.root = root;
		st.host = host;
		loadSettings();
		root.addEventListener('click', onClick);
		root.addEventListener('change', (e) => {
			if (e.target.hasAttribute('data-fs-marker')) { setMarker(e.target.checked); return; }
			if (!e.target.hasAttribute('data-fs-input')) return;
			const f = e.target.files && e.target.files[0];
			e.target.value = '';
			if (f) runVideo(f);
		});
		// 欄が見えたとき（このタブを開いた・②から戻った）に②の選択と合わせ、幅が変わったら大きさを決め直す
		let wide = 0;
		if (window.ResizeObserver) new ResizeObserver(() => { const w = root.clientWidth; if (w && !wide) syncNames(); if (w && w !== wide) fit(); wide = w; }).observe(root);
		window.addEventListener('resize', fit);
	}
	/** タブを開いた（初めてのときに中身を作る） */
	function show() {
		if (st.shown) return;
		st.shown = true;
		render();
	}

	window.UmaFactorSelectPanel = Object.freeze({
		version: FACTOR_SELECT_PANEL_JS_VERSION, texts: FS_TEXTS, mount, show, runVideo, finder,
		busy: () => !!st.vbusy,
		// 検査用: 今の状態
		peek: () => ({ options: st.R ? st.R.options.map((o) => ({ label: o.label, cards: o.cards.length, count: o.count })) : null, on: st.R ? onCols() : [], marker: st.marker, colors: Object.assign({}, st.colors),
			names: st.names, reading: st.reading, readFail: !!st.readFail, png: st.png ? { url: st.png.url, w: st.png.w, h: st.png.h } : null, last: st.last || null })
	});
})();
