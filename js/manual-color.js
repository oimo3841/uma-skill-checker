/* 結合画像に手で色を付ける。special.html（UmaStar）だけが読む。
 *
 * 持つもの:
 *  - 8色と、付けた色の控え（人ごと。ページを開き直すと消える。保存データは増やさない）
 *  - パネルの位置の求め方（因子の画面）: 行の検出（js/common.js の detectSkillRows・因子一覧は detectRows6）を呼び、
 *    足りない所（青・赤の因子、固有の緑とその隣、行が取れなかった画）は、まわりのパネルを画素で確かめて足す（格子で足す）。
 *  - 色を付ける画面（拡大／全体・下の1行に8色・パネルを押すと同じスキル名のパネル全部に色が付き、もう一度押すと外れる・すべて外したあとに元に戻せる）
 * 結合画像の組み立て直しは呼び出し側（special.html・js/skill-result.js）が持つ。この画面は渡された関数を呼んで出来た画像を出すだけ。
 * 描き方は special.html の分類マーカーと同じ（tintFactorPanel・strokeFactorFrame）。
 */
(function () {
	'use strict';
	const MANUAL_COLOR_JS_VERSION = '2027-01-01a';

	// 色（名前は読み上げ用。frame＝左端の線・tint＝白や灰の地に重ねる色。下の表の塗りは、白との差を1.5倍にして使う）
	const deeper = (hex) => '#' + [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 1.5).toString(16).padStart(2, '0')).join('').toUpperCase();
	const COLORS = [
		['赤', '#D32F2F', '#FDE3E3'], ['橙', '#D9600A', '#FDEBD6'], ['黄土', '#9C6A00', '#FFF6CD'], ['緑', '#2F9E1F', '#E6F5DA'],
		['青緑', '#008070', '#E2F6F0'], ['青', '#1565C0', '#E0EDFB'], ['紫', '#7A3FB0', '#F0E6FA'], ['桃', '#BE185D', '#FCE7F0']
	].map((c) => Object.freeze({ name: c[0], frame: c[1], tint: deeper(c[2]) }));

	const TEXTS = Object.freeze({
		title: '色を付ける',
		close: '閉じる',
		clear: '色をすべて外す',
		saveColors: '色を保存',
		ocrBusy: 'OCR中…',
		ocrFail: 'OCRできませんでした',
		noName: 'スキル名を読み取れたパネルに色がありません',
		savedSkip: '色を保存しました（名前を読み取れなかった{n}つを除く）',
		saved: '色を保存しました',
		saveFail: '色を保存できませんでした',
		askApply: '前回と同じ色を付けますか？',
		askOverwrite: '保存された組み合わせを上書きしますか？',
		yes: 'はい',
		no: 'いいえ',
		undo: '元に戻す',
		zoomOut: '全体',
		zoomIn: '拡大',
		palette: '色',
		image: '結合画像',
		download: 'ダウンロード',
		busy: '準備中…',
		noPanels: '色を付けられる場所が見つかりませんでした',
		fail: '色を付ける画面を開けませんでした'
	});

	/* ───────── 保存した色の組み合わせ ─────────
	 * 「色を保存」: 色を付けたパネルのスキル名（OCR で読み取れたもの）と色を、1つの組み合わせとして残す（上書き）。
	 * 次の結合画像で「色を付ける」を開いたとき、同じ名前のパネルに同じ色を付ける。名前が読み取れていないパネルは保存も付与もしない。
	 * 保存先は localStorage（このブラウザの中だけ）。 */
	const SAVE_KEY = 'uma-special-color-saved';
	/** 保存した組み合わせ（{ 名前: 色の番号 }。無い・読めないときは空） */
	function loadSaved() {
		try {
			const v = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
			const out = {};
			if (v && v.v === 1 && Array.isArray(v.list)) v.list.forEach((e) => { if (e && typeof e.n === 'string' && e.n && COLORS[e.c]) out[e.n] = e.c; });
			return out;
		} catch (e) { return {}; }
	}
	/** 組み合わせを上書きして保存する。できたら true */
	function storeSaved(map) {
		try {
			localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, list: Object.keys(map).map((n) => ({ n: n, c: map[n] })) }));
			return true;
		} catch (e) { return false; }
	}

	/* ───────── 控え ───────── */
	const store = new Map();   // 人の番号 → { files, list: [{ box, c }] }
	const sameList = (a, b) => a.length === b.length && a.every((f, i) => f === b[i]);
	/** 2つの箱が同じパネルか（中心のずれが、箱の半分より小さい） */
	function sameBox(a, b) {
		return Math.abs((a.left + a.right) - (b.left + b.right)) < (a.right - a.left) && Math.abs((a.top + a.bottom) - (b.top + b.bottom)) < (a.bottom - a.top);
	}
	/** その人に付けた色（画像が入れ替わっていれば空） */
	function colorsFor(idx, files) {
		const e = store.get(idx);
		return e && sameList(e.files, files) ? e.list : [];
	}
	function setColors(idx, files, list) {
		if (list.length) store.set(idx, { files: files.slice(), list: list.slice() });
		else store.delete(idx);
	}
	/** 箱（{ left, right, top, bottom, starFrom, starTo, line }）に色を描く。塗りを先に全部、枠をあとに全部（分類マーカーと同じ順） */
	function draw(ctx, list) {
		list.forEach((m) => tintFactorPanel(ctx, m.box, COLORS[m.c].tint));
		list.forEach((m) => strokeFactorFrame(ctx, m.box, COLORS[m.c].frame));
	}
	/** canvas の写し（_sourcePlacements などの添え書きも写す） */
	function cloneCanvas(src) {
		const c = document.createElement('canvas');
		c.width = src.width;
		c.height = src.height;
		c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0);
		return Object.assign(c, src);
	}

	/* ───────── パネルの位置（因子の画面） ───────── */
	/** 格子で足す: 見つかったパネルの上下左右に、同じ大きさのパネルがあるかを画素の色で確かめて足す。one … 因子一覧（6人分。1列の札） */
	function growGrid(canvas, boxes, one) {
		const W = canvas.width, H = canvas.height;
		const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
		// 範囲の中の、条件に当たる画素の割合。outside … 画の外を分母に数えるか
		const share = (x0, y0, x1, y1, stepX, outside, test) => {
			let n = 0, hit = 0;
			for (let y = Math.round(y0); y < y1; y += 2) for (let x = Math.round(x0); x < x1; x += stepX) {
				if (x < 0 || y < 0 || x >= W || y >= H) { if (outside) n++; continue; }
				const i = (y * W + x) * 4;
				n++;
				if (test(data[i], data[i + 1], data[i + 2])) hit++;
			}
			return n ? hit / n : 0;
		};
		// パネル＝中の色が一覧の地（242 前後）や白と違う（灰のパネル・色のパネル）
		const panel = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx - mn > 45 || (mx <= 240 && mx - mn < 26 && mn > 150); };
		const vivid = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) > 30;
		const gold = (r, g, b) => r > 225 && g > 160 && g < 235 && b < 110;   // ★の金色
		const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
		const hgt = med(boxes.map((b) => b.bottom - b.top));
		let step = med(boxes.map((b) => b.step).filter(Boolean));
		if (!step) {
			const ys = boxes.map((b) => b.cy).sort((a, b) => a - b);
			const d = ys.slice(1).map((y, i) => y - ys[i]).filter((v) => v > hgt * 0.8);
			step = d.length ? med(d.filter((v) => v <= Math.min(...d) * 1.3)) : 0;
		}
		if (!step) return;
		const cols = [];
		boxes.forEach((b) => { if (!cols.some((c) => Math.abs(c.left - b.left) < hgt)) cols.push(b); });
		const has = (l, cy) => boxes.some((q) => Math.abs(q.left - l) < hgt && Math.abs(q.cy - cy) < step / 2);
		const queue = boxes.slice();
		while (queue.length) {
			const b = queue.shift();
			const cand = [[b, b.cy - step], [b, b.cy + step]].concat(cols.map((c) => [c, b.cy]));
			for (const [c, cy] of cand) {
				if (has(c.left, cy)) continue;
				const dy = cy - c.cy;
				const n = Object.assign({}, c, { cy: cy, top: c.top + dy, bottom: c.bottom + dy });
				if (n.top < 0 || n.bottom > H) continue;
				const h = n.bottom - n.top, w = n.right - n.left;
				// 下の端の左寄りがパネルの色で、左端に丸い玉（色のある画素）がある（何も無い地を外す）
				if (share(n.left + w * 0.03, n.top + h * 0.7, n.left + w * 0.18, n.top + h * 0.88, 3, true, panel) < 0.9) continue;
				if (share(n.left + w * 0.02, n.top + h * 0.2, n.left + w * 0.13, n.top + h * 0.7, 2, false, vivid) < 0.12) continue;
				// ★の金色がある（因子のパネルには必ず1つ以上。2列の札は下の中ほど・6人分の札は右）
				const star = one ? share(n.left + w * 0.6, n.top, n.left + w * 0.95, n.bottom, 2, false, gold)
					: share(n.starFrom, n.top + h * 0.65, n.starTo, n.top + h * 1.15, 2, false, gold);
				if (star < (one ? 0.01 : 0.03)) continue;
				// パネルの中ほどの行が全部パネルの色（列の間の地をまたぐ置き方を外す）
				if (share(n.left + w * 0.02, n.top + h * 0.08, n.right - w * 0.02, n.top + h * 0.16, 3, true, panel) < 0.93) continue;
				boxes.push(n);
				queue.push(n);
			}
		}
	}

	/** 1人分の結合した画（canvas。枠を描く前）のパネルの箱。files … その人の画像、video … 動画から来た人の控え（persons[].video） */
	async function factorBoxes(canvas, files, video) {
		const geo = [];
		for (let i = 0; i < files.length; i++) {
			const file = files[i], diag = [];
			const img = await loadImage(file);
			const base = toBaseCanvas(img);
			const six = (window.UmaFactorList && file.factorList6) || null;
			const g = { rows: null, columnXs: null, scale: img.naturalWidth / base.width };
			geo.push(g);
			const vk = video ? video.files.indexOf(file) : -1;
			maskVideoFrameMargins(base, diag, vk >= 0);
			let det = null;
			if (six) det = UmaFactorList.detectRows6(base, file, img.naturalHeight, diag);
			else if (vk >= 0 && video.list && video.list.type === 'list1') det = UmaFactorList.detectRows(base, diag, video.list.range);
			else {
				const saved = maskScrollbarThumb(base, diag);
				det = detectSkillRows(base, diag);
				if (!det) restoreScrollbarThumb(base, saved, diag);
			}
			if (det) { g.rows = det.rows; g.columnXs = det.columnXs; if (det.list6) g.list6 = true; }
		}
		const l6 = !!canvas._factorList6;
		const places = l6 ? canvas._factorList6.places : (canvas._sourcePlacements && canvas._sourcePlacements.length) ? canvas._sourcePlacements
			: [{ fileIndex: 0, srcY0: 0, srcY1: canvas.height, outY0: 0 }];
		const steps = geo.map((g) => (g.list6 || !g.rows) ? null : factorFrameStepOf(g));
		const known = steps.filter((s) => s > 0).sort((a, b) => a - b);
		const fallback = known.length ? known[known.length >> 1] : 0;
		const boxes = [];
		// 行の写し方は分類マーカー（drawFactorFramesOnPerson）と同じ
		[true, false].forEach((inRangeOnly) => {
			places.forEach((p) => {
				const g = geo[p.fileIndex];
				if (!g || !g.rows) return;
				const step = steps[p.fileIndex] || fallback;
				const two = g.columnXs && g.columnXs.length === 2;
				const pitch = two ? (g.columnXs[1] - g.columnXs[0]) * g.scale : 0;
				g.rows.forEach((row) => {
					const cySrc = (row.y + row.h / 2) * g.scale;
					if (inRangeOnly !== (cySrc >= p.srcY0 && cySrc < p.srcY1)) return;
					if (g.list6) {
						const k = p.k || 1;
						const c = row.card;
						if (c.x0 === undefined) return;
						const b = factorFrameCardBox(c, (x) => x * g.scale * k, (y) => p.outY0 + (y * g.scale - p.srcY0) * k, k);
						if (b.cy < 0 || b.cy >= canvas.height || boxes.some((q) => Math.abs(q.colX - b.colX) < (b.bottom - b.top) / 2 && Math.abs(q.cy - b.cy) < (b.bottom - b.top) / 2)) return;
						boxes.push(b);
						return;
					}
					if (!two || !step) return;
					const colX = g.columnXs[row.col] * g.scale, cy = p.outY0 + (cySrc - p.srcY0);
					if (cy < 0 || cy >= canvas.height) return;
					if (boxes.some((q) => Math.abs(q.colX - colX) < step / 2 && Math.abs(q.cy - cy) < step / 2)) return;
					boxes.push(Object.assign(factorFramePanelBox(colX, pitch, cy, step), { colX: colX, cy: cy, step: step }));
				});
			});
		});
		if (boxes.length) growGrid(canvas, boxes, l6);
		return boxes;
	}

	/* ───────── 色を付ける画面 ───────── */
	const CSS = [
		'.mc{position:fixed;inset:0;z-index:200;display:flex;flex-direction:column;background:var(--uma-surface);color:var(--uma-text-heading)}',
		'.mc-top{display:flex;align-items:center;gap:6px;flex:none;padding:6px 8px;border-bottom:1px solid var(--uma-border)}',
		'.mc-top>.uma-btn{flex:none;min-height:36px;padding:0 10px;font-size:12px;white-space:nowrap}',
		'.mc-gap{flex:1}',
		'@media (max-width:389px){.mc-top{gap:4px}.mc-top>.uma-btn{padding:0 6px;font-size:11px}}',
		'.mc-scroll{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:var(--uma-surface-sunken)}',
		'.mc-scroll canvas{display:block;margin:0 auto;cursor:pointer;touch-action:pan-x pan-y}',
		'.mc-pal{display:flex;justify-content:space-between;flex:none;width:100%;max-width:480px;margin:0 auto;padding:4px 8px;padding-bottom:calc(4px + env(safe-area-inset-bottom))}',
		'.mc-sw{flex:1;max-width:44px;height:48px;padding:0;border:0;background:none;display:flex;align-items:center;justify-content:center;cursor:pointer}',
		'.mc-sw>span{width:32px;height:32px;border-radius:var(--uma-r-tool,3px);display:flex;align-items:center;justify-content:center;color:#fff;font-size:20px;font-weight:700}',
		'.mc-sw[aria-pressed="true"]>span::after{content:"✓"}',
		'.mc-top>a[aria-disabled="true"]{opacity:.5}',
		'.mc-ask{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.5)}',
		'.mc-ask-box{width:100%;max-width:320px;padding:16px;border:1px solid var(--uma-border);border-radius:var(--uma-r-md);background:var(--uma-surface);color:var(--uma-text-heading)}',
		'.mc-ask-text{margin:0 0 16px;font-size:14px;font-weight:700;line-height:1.5}',
		'.mc-ask-btns{display:flex;gap:8px}',
		'.mc-ask-btns>.uma-btn{flex:1;min-height:44px}',
		'.mc-note{position:absolute;left:50%;bottom:72px;z-index:1;transform:translateX(-50%);max-width:calc(100% - 32px);padding:8px 14px;border-radius:var(--uma-r-tool,3px);background:rgba(0,0,0,.8);color:#fff;font-size:13px;pointer-events:none}'
	].join('\n');
	function addCss() {
		if (document.getElementById('manual-color-css')) return;
		const s = document.createElement('style');
		s.id = 'manual-color-css';
		s.textContent = CSS;
		document.head.appendChild(s);
	}

	let current = null;   // 開いている画面
	let lastColor = 0;    // 選んでいる色（開き直しても残す）

	/**
	 * 色を付ける画面を開く。target:
	 *   canvas   … いまの色を描いた結合画像
	 *   boxes    … 押せる場所（結合画像の座標の { x0, x1, y0, y1 }）
	 *   colors   … { 場所の番号: 色の番号 }
	 *   render(colors) … 色を控えて、その色を描いた結合画像（canvas）を作って返す
	 *   close(canvas, changed) … 閉じたときに呼ぶ（画面の結合画像を差し替える）
	 *   saveLink(a)    … 保存のリンクの中身と名前を付ける。getBlob を渡して呼ぶ
	 *   namesReady()・readNames() … 全員のパネルの名前を読み終えているか・読む関数（②の選択は使わない。省けば読まない）
	 *   nameOf(i)      … i 番目の場所のスキル名（OCR で読み取れたもの。「色を保存」に使う）。読み取れていなければ null。関数ごと省けば保存の機能は出さない
	 */
	function open(target) {
		if (current) return;
		addCss();
		const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
		const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
		const root = el('div', 'mc');
		root.setAttribute('role', 'dialog');
		root.setAttribute('aria-modal', 'true');
		root.setAttribute('aria-label', TEXTS.title);
		const top = el('div', 'mc-top');
		const closeBtn = button('uma-btn uma-btn--secondary mc-close', TEXTS.close);
		const clearBtn = button('uma-btn uma-btn--secondary mc-clear', TEXTS.clear);
		const saveBtn = button('uma-btn uma-btn--secondary mc-save', TEXTS.saveColors);
		const zoomBtn = button('uma-btn uma-btn--secondary mc-zoom', TEXTS.zoomOut);
		const save = el('a', 'uma-btn uma-btn--primary mc-dl');
		const scroll = el('div', 'mc-scroll');
		const pal = el('div', 'mc-pal');
		pal.setAttribute('role', 'group');
		pal.setAttribute('aria-label', TEXTS.palette);

		const st = { colors: Object.assign({}, target.colors), undo: null, zoomed: true, canvas: null, changed: false, png: null, running: null, dirty: false, reading: null, taps: [] };

		const swatches = COLORS.map((c, i) => {
			const b = button('mc-sw');
			b.setAttribute('aria-label', c.name);
			const q = el('span');
			q.style.background = c.frame;
			b.appendChild(q);
			b.addEventListener('click', () => { lastColor = i; sync(); });
			pal.appendChild(b);
			return b;
		});
		top.append(closeBtn, clearBtn, el('span', 'mc-gap'));
		if (target.nameOf) top.appendChild(saveBtn);
		top.append(zoomBtn, save);
		root.append(top, scroll, pal);

		// 保存のリンク。PNG は色を変えるたびに作り直し、できるまで押せない（共有のシートは押した瞬間に画像が要る。js/stitch-share.js）
		save.addEventListener('click', (e) => { if (!st.png) { e.preventDefault(); e.stopImmediatePropagation(); } });
		target.saveLink(save, () => st.png && st.png.blob);
		let pngTurn = 0;
		function makePng() {
			const turn = ++pngTurn, canvas = st.canvas;
			setPng(null);
			canvas.toBlob((blob) => { if (turn === pngTurn && current === api && blob) setPng({ blob: blob, url: URL.createObjectURL(blob) }); }, 'image/png');
		}
		function setPng(png) {
			if (st.png) URL.revokeObjectURL(st.png.url);
			st.png = png;
			if (png) save.href = png.url; else save.removeAttribute('href');
			save.setAttribute('aria-disabled', String(!png));
		}

		const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
		const ph = median(target.boxes.map((b) => b.y1 - b.y0)), pw = median(target.boxes.map((b) => b.x1 - b.x0));
		// 拡大の倍率: パネルの高さが画面で約27px（1人の2列が幅360px に収まる）
		function zoomNow() {
			const vw = scroll.clientWidth || 360;
			if (!st.zoomed) return vw / st.canvas.width;
			return Math.max(vw / st.canvas.width, Math.min(27 / ph, (vw - 16) / pw));
		}
		function layout(toStart) {
			const z = zoomNow();
			st.canvas.style.width = Math.round(st.canvas.width * z) + 'px';
			st.canvas.style.height = Math.round(st.canvas.height * z) + 'px';
			zoomBtn.textContent = st.zoomed ? TEXTS.zoomOut : TEXTS.zoomIn;
			if (toStart) {
				const first = target.boxes.reduce((a, b) => (b.y0 < a.y0 - 4 || (Math.abs(b.y0 - a.y0) <= 4 && b.x0 < a.x0) ? b : a), target.boxes[0]);
				scroll.scrollLeft = st.zoomed ? Math.max(0, first.x0 * z - 8) : 0;
				scroll.scrollTop = st.zoomed ? Math.max(0, first.y0 * z - 40) : 0;
			}
		}
		function show(canvas) {
			canvas.setAttribute('role', 'img');
			canvas.setAttribute('aria-label', TEXTS.image);
			canvas.onclick = onTap;
			const left = scroll.scrollLeft, topPos = scroll.scrollTop;
			const first = !st.canvas;
			st.canvas = canvas;
			scroll.textContent = '';
			scroll.appendChild(canvas);
			layout(first);
			if (!first) { scroll.scrollLeft = left; scroll.scrollTop = topPos; }
			root.setAttribute('data-mc-renders', String(Number(root.getAttribute('data-mc-renders') || 0) + 1));
			makePng();
		}
		function sync() {
			swatches.forEach((b, i) => b.setAttribute('aria-pressed', String(i === lastColor)));
			clearBtn.textContent = st.undo ? TEXTS.undo : TEXTS.clear;
			clearBtn.disabled = !st.undo && !Object.keys(st.colors).length;
			saveBtn.disabled = !Object.keys(st.colors).length || !!st.asking || !!st.reading;
		}
		// 色を変えるたびに作り直す。作っている間にまた変わったら、終わってからもう1回
		function rerender() {
			st.changed = true;
			sync();
			if (st.running) { st.dirty = true; return; }
			st.running = (async () => {
				do {
					st.dirty = false;
					const canvas = await target.render(Object.assign({}, st.colors));
					show(canvas);
				} while (st.dirty);
			})().catch((e) => { console.error(e); }).finally(() => { st.running = null; });
		}
		function onTap(e) {
			const r = st.canvas.getBoundingClientRect();
			const x = (e.clientX - r.left) * st.canvas.width / r.width, y = (e.clientY - r.top) * st.canvas.height / r.height;
			let hit = -1, best = Infinity;
			target.boxes.forEach((b, i) => {
				const pad = (b.y1 - b.y0) * 0.08;
				if (x < b.x0 - pad || x > b.x1 + pad || y < b.y0 - pad || y > b.y1 + pad) return;
				const d = Math.hypot(x - (b.x0 + b.x1) / 2, y - (b.y0 + b.y1) / 2);
				if (d < best) { best = d; hit = i; }
			});
			if (hit < 0) return;
			st.undo = null;
			const off = st.colors[hit] === lastColor;
			st.taps = st.taps.filter((k) => k !== hit).concat(hit);
			group(hit).forEach((i) => { if (off) delete st.colors[i]; else st.colors[i] = lastColor; });
			rerender();
		}
		clearBtn.addEventListener('click', () => {
			if (st.undo) { st.colors = st.undo; st.undo = null; }
			else { st.undo = st.colors; st.colors = {}; }
			rerender();
		});
		zoomBtn.addEventListener('click', () => { st.zoomed = !st.zoomed; layout(true); });

		/* ── 色の保存 ── */
		const nameAt = (i) => (target.nameOf ? target.nameOf(i) : null) || null;
		const namesMissing = () => !!(target.readNames && target.namesReady && !target.namesReady());
		let noteTimer = 0;
		function note(text) {
			const old = root.querySelector('.mc-note');
			if (old) old.remove();
			const n = el('div', 'mc-note', text);
			n.setAttribute('role', 'status');
			root.appendChild(n);
			clearTimeout(noteTimer);
			noteTimer = setTimeout(() => n.remove(), 2000);
		}
		// はい／いいえの確認（この画面の中。Esc と外側の押下は「いいえ」）
		function ask(text) {
			return new Promise((resolve) => {
				const back = el('div', 'mc-ask'), box = el('div', 'mc-ask-box'), msg = el('p', 'mc-ask-text', text), btns = el('div', 'mc-ask-btns');
				const no = button('uma-btn uma-btn--secondary', TEXTS.no), yes = button('uma-btn uma-btn--primary', TEXTS.yes);
				back.setAttribute('role', 'alertdialog');
				back.setAttribute('aria-modal', 'true');
				back.setAttribute('aria-label', text);
				btns.append(no, yes);
				box.append(msg, btns);
				back.appendChild(box);
				const done = (v) => { back.remove(); st.asking = null; sync(); resolve(v); if (!st.closing) saveBtn.focus({ preventScroll: true }); };
				no.addEventListener('click', () => done(false));
				yes.addEventListener('click', () => done(true));
				st.asking = { no: () => done(false) };
				root.appendChild(back);
				sync();
				yes.focus({ preventScroll: true });
			});
		}
		// 同じ名前のパネル（名前が読み取れていなければ、そのパネルだけ）
		const group = (i) => {
			const n = nameAt(i);
			return n ? target.boxes.map((b, k) => k).filter((k) => nameAt(k) === n) : [i];
		};
		// 名前が読めたあと: 付いている色を同じ名前のパネル全部に広げる（押した順。あとに押した色が勝つ）
		function spread() {
			const keys = Object.keys(st.colors).map(Number);
			const order = keys.filter((k) => st.taps.indexOf(k) < 0).concat(st.taps.filter((k) => keys.indexOf(k) >= 0));
			const next = {};
			order.forEach((k) => { group(k).forEach((i) => { next[i] = st.colors[k]; }); });
			if (Object.keys(next).length === keys.length && keys.every((k) => next[k] === st.colors[k])) return;
			st.colors = next;
			rerender();
		}
		// パネルのスキル名を読む（「OCR中…」の間は保存のボタンを押せない）。画面が閉じられたら null・読めたら true・読めなければ false
		function readNames() {
			if (st.reading) return st.reading;
			saveBtn.textContent = TEXTS.ocrBusy;
			st.reading = (async () => {
				let ok = false;
				try { ok = await target.readNames(); } catch (e) { console.error(e); }
				st.reading = null;
				if (current !== api || st.closing) return null;
				saveBtn.textContent = TEXTS.saveColors;
				sync();
				if (ok) spread(); else note(TEXTS.ocrFail);
				return ok;
			})();
			sync();
			return st.reading;
		}
		const collect = () => {
			const map = {};
			let skipped = 0;
			Object.keys(st.colors).forEach((k) => { const n = nameAt(Number(k)); if (n) map[n] = st.colors[k]; else skipped++; });
			return { map: map, skipped: skipped };
		};
		// 付けた色を保存の組み合わせにする（名前が読み取れたパネルだけ。同じ名前が違う色なら、あとのパネルの色）
		async function saveColors() {
			if (namesMissing() && !(await readNames())) return;
			const got = collect();
			if (!Object.keys(got.map).length) { note(TEXTS.noName); return; }
			if (Object.keys(loadSaved()).length && !(await ask(TEXTS.askOverwrite))) return;
			note(storeSaved(got.map) ? (got.skipped ? TEXTS.savedSkip.replace('{n}', String(got.skipped)) : TEXTS.saved) : TEXTS.saveFail);
		}
		saveBtn.addEventListener('click', saveColors);
		// 開いたとき: 名前をまだ読んでいなければ読む。開いた時点で色が無く、保存の組み合わせに当たるパネルがあれば、同じ色を付けるかを聞く
		async function start() {
			const fresh = !Object.keys(st.colors).length;
			if (namesMissing() && !(await readNames())) return;
			if (!fresh || current !== api || st.closing || st.asking) return;
			const saved = loadSaved();
			const hits = {};
			target.boxes.forEach((b, i) => { const n = nameAt(i); if (n && saved[n] !== undefined) hits[i] = saved[n]; });
			if (!Object.keys(hits).length) return;
			if (!(await ask(TEXTS.askApply)) || current !== api || st.closing) return;
			st.undo = null;
			st.colors = Object.assign({}, st.colors, hits);
			rerender();
		}
		async function close() {
			if (current !== api || st.closing) return;
			st.closing = true;
			closeBtn.disabled = true;
			if (st.running) await st.running;
			// 差し替えが失敗しても閉じる（閉じている途中のまま、閉じるも Esc も効かなくなる）
			try { await target.close(st.canvas, st.changed); } catch (e) { console.error(e); }
			current = null;
			setPng(null);
			document.removeEventListener('keydown', onKey, true);
			window.removeEventListener('resize', onResize);
			root.remove();
			document.body.style.overflow = overflow;
			if (opener && opener.isConnected) opener.focus({ preventScroll: true });
		}
		closeBtn.addEventListener('click', close);
		// Esc は色を付ける画面だけを閉じる（下の引き出しは閉じない）。Tab も下の引き出しに渡さない
		const onKey = (e) => {
			if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (st.asking) st.asking.no(); else close(); return; }
			if (e.key !== 'Tab') return;
			e.stopPropagation();
			const list = Array.from((st.asking ? root.querySelector('.mc-ask') : root).querySelectorAll('button:not(:disabled), a[href]'));
			if (!list.length) return;
			e.preventDefault();
			const i = list.indexOf(document.activeElement);
			list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length].focus();
		};
		const onResize = () => layout(false);

		const api = { close: close, root: root, boxes: target.boxes, colors: () => Object.assign({}, st.colors), busy: () => !!st.running || !st.png, asking: () => !!st.asking, reading: () => !!st.reading, nameOf: nameAt };
		current = api;
		const opener = document.activeElement;
		const overflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		document.body.appendChild(root);
		document.addEventListener('keydown', onKey, true);
		window.addEventListener('resize', onResize);
		show(target.canvas);
		sync();
		closeBtn.focus({ preventScroll: true });
		if (target.nameOf) start().catch((e) => { console.error(e); });
	}

	window.UmaManualColor = Object.freeze({
		version: MANUAL_COLOR_JS_VERSION, COLORS: Object.freeze(COLORS), TEXTS: TEXTS,
		colorsFor: colorsFor, setColors: setColors, sameBox: sameBox, draw: draw, cloneCanvas: cloneCanvas,
		factorBoxes: factorBoxes, open: open, isOpen: () => !!current, current: () => current
	});
})();
