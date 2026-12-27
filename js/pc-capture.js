/* PC のウィンドウの取り込み。special.html・exam.html の親の欄と js/skill-result.js（本育成結果）の、動画のときの「ウィンドウから取り込む」が使う。
 * ゲームのウィンドウの絵を画面共有で読み、枠を除いて切り取り、圧縮して、動画と同じ流れ（出どころ → selectFrames → composePerson）へ渡す。
 * ゲームには干渉しない（読むだけ。操作・書き込み・注入をしない）。映像はこの PC の中だけで使い、外へ送らない。
 * 依存: js/video-frames.js（UmaVideoFrames）・js/stitch.js（stitchRowDiffSignal）の後に読む。試しのページ lab/pc-capture-diag.html もこの部品を使う。 */
(function () {
	'use strict';
	const PC_CAPTURE_JS_VERSION = '2026-12-27a';

	// 取り込みの入口を出すか。取り込みに要る機能があり、スマホでないときに出す。
	// タッチパネルの有無では決めない（Surface はマウスをつないでも「タッチだけ」と判定された）
	function shouldOffer() {
		const nav = navigator, md = nav.mediaDevices;
		if (!(md && typeof md.getDisplayMedia === 'function')) return { offer: false, why: 'getDisplayMedia なし' };
		if (typeof MediaStreamTrackProcessor === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return { offer: false, why: '必要な API なし' };
		const uad = nav.userAgentData;
		if (uad && uad.mobile) return { offer: false, why: 'userAgentData.mobile' };
		return { offer: true, why: '' };
	}
	/* ── ゲームの画面の領域を見つける ─────────────────────────────
	 * 窓の絵（{ data, width, height }）から、枠・タイトルバーを除いた領域を返す。ゲームの中身は読まない（画素の並びだけ）。
	 *  1. 外周の枠: 外側から数 px の線のうち、線の中が揃っていて、内側の線と大きく違う所までを枠とする（Windows 11 は 1〜2px の暗い線）。
	 *  2. 黒い帯: 枠の内側に真っ黒な線が続くなら帯として除く（ゲームが窓より小さく描かれたとき）。
	 *  3. タイトルバー: 上から、同じ色が半分以上を占める行が続く所（文字やボタンがあっても半分は地の色）。
	 *  4. 縦横比: ゲームは縦:横 = 16:9（実測 981×1744 = 1.778）。「タイトルバーあり」「なし」のうち 16:9 に合うほうを取る。
	 *     どちらも合わないときは、スマホの形まで（1.55〜2.5）なら注意つきで通す。それ以外は見つからない。
	 * 戻り値 { ok, reason, x, y, w, h, aspect, title, how, warns[] } */
	const OPT = { aspect16: 16 / 9, aspectTol: 0.012, aspectMin: 1.55, aspectMax: 2.5, dmmMinW: 700, dmmMaxW: 1300 };
	function grayLine(img, horizontal, idx, a, b) {
		const { data, width } = img, out = [];
		for (let k = a; k < b; k += 2) {
			const p = (horizontal ? idx * width + k : k * width + idx) * 4;
			out.push((data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8);
		}
		return out;
	}
	const meanAbs = (u, v) => { let s = 0; for (let i = 0; i < u.length; i++) s += Math.abs(u[i] - v[i]); return s / u.length; };
	const spread = (u) => { let m = 0; for (const x of u) m += x; m /= u.length; let s = 0; for (const x of u) s += Math.abs(x - m); return s / u.length; };
	const meanOf = (u) => { let m = 0; for (const x of u) m += x; return m / u.length; };
	function modeOf(u) {
		const h = new Uint16Array(256); for (const x of u) h[x]++;
		let best = 0; for (let i = 1; i < 256; i++) if (h[i] > h[best]) best = i;
		let near = 0; for (let i = Math.max(0, best - 5); i <= Math.min(255, best + 5); i++) near += h[i];
		return { value: best, frac: near / u.length };
	}
	// 外側から順に見て、枠の線の数を返す。at(k) は外から k 番目の線
	function edgeInset(at, maxEdge) {
		let inset = 0, bestDiff = 0;
		for (let k = 0; k < maxEdge; k++) {
			const u = at(k);
			if (spread(u) > 14) break;         // 中身が揃っていない線 = もう枠ではない
			const d = meanAbs(u, at(k + 1));
			if (d >= 18 && d > bestDiff) { bestDiff = d; inset = k + 1; }
		}
		return inset;
	}
	// 枠の内側の真っ黒な帯
	function blackRun(at, start, limit) {
		let k = start;
		while (k < limit) { const u = at(k); if (meanOf(u) > 12 || Math.max.apply(null, u) > 40) break; k++; }
		return k;
	}
	function detectOne(img) {
		const W = img.width, H = img.height, warns = [];
		if (W < 64 || H < 64) return { ok: false, reason: 'too-small-image', warns };
		{	// 真っ黒・真っ白（最小化・描けていない）
			let tot = 0, ext = 0; const d = img.data;
			for (let p = 0; p < d.length; p += 4 * 97) { const v = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8; tot++; if (v <= 5 || v >= 250) ext++; }
			if (ext / tot >= 0.985) return { ok: false, reason: 'blank', warns };
		}
		const ax = Math.floor(W * 0.05), bx = Math.ceil(W * 0.95), ay = Math.floor(H * 0.1), by = Math.ceil(H * 0.95);
		// 枠の線は細い（実測 1〜2px）。ゲーム自身の端の余白（幅の 1.4% ほど）まで枠と読まないように、4px までしか見ない
		const maxX = 4, maxY = 4;
		const atL = (k) => grayLine(img, false, k, ay, by), atR = (k) => grayLine(img, false, W - 1 - k, ay, by);
		const atB = (k) => grayLine(img, true, H - 1 - k, ax, bx), atT = (k) => grayLine(img, true, k, ax, bx);
		const left = blackRun(atL, edgeInset(atL, maxX), Math.floor(W * 0.45));
		const right = blackRun(atR, edgeInset(atR, maxX), Math.floor(W * 0.45));
		const bottom = blackRun(atB, edgeInset(atB, maxY), Math.floor(H * 0.3));
		const top0 = blackRun(atT, edgeInset(atT, maxY), Math.floor(H * 0.3));
		const w = W - left - right;
		if (w < 32) return { ok: false, reason: 'aspect', warns };
		// DMM版の横画面: 枠と黒い帯を除いた所が横長なら、その中の「ウマ娘詳細」のパネルを js/landscape-panel.js で見つけ、
		// パネルを切り出す矩形（縦画面の DMM版の画と同じ形。outW・outH に拡大・縮小する）を返す。見つからなければ 'aspect'
		if (window.UmaLandscape && UmaLandscape.isLandscapeSize(w, H - bottom - top0)) {
			const region = { x: left, y: top0, w, h: H - bottom - top0 };
			let p = UmaLandscape.findPanel(img, region);
			// 因子一覧（6人分は右の一覧が画の下まで続き、パネルの形に切ると画からはみ出して見つからない）。
			// 今の切り出しが見つけられないときだけ。js/factor-list.js のスイッチが false の間は見ない
			if (!p.ok && window.UmaFactorList && UmaFactorList.ENABLED) {
				const list = UmaFactorList.findListRect(img, region);
				if (list) p = list.rect;
			}
			if (!p.ok) return { ok: false, reason: 'aspect', warns, landscape: p.reason };
			return { ok: true, reason: '', x: p.x, y: p.y, w: p.w, h: p.h, outW: p.outW, outH: p.outH, aspect: +(p.h / p.w).toFixed(3), title: 0, how: 'landscape', warns };
		}
		// タイトルバー
		const atRow = (y) => grayLine(img, true, y, left + Math.floor(w * 0.02), W - right - Math.floor(w * 0.02));
		let titleEnd = top0;
		{
			const first = modeOf(atRow(top0));
			if (first.frac >= 0.5) {
				let y = top0; const lim = Math.min(H, top0 + Math.ceil(H * 0.08));
				while (y < lim) { const m = modeOf(atRow(y)); if (m.frac < 0.5 || Math.abs(m.value - first.value) > 6) break; y++; }
				if (y - top0 >= Math.max(12, W * 0.015)) {
					// 境目は、すぐ近くでいちばん大きく変わる行の間（窓の拡大で境目の行が混ざる）
					let best = y, bestD = -1;
					for (let q = Math.max(top0, y - 2); q <= y + 1 && q + 1 < H; q++) { const d = meanAbs(atRow(q), atRow(q + 1)); if (d > bestD) { bestD = d; best = q + 1; } }
					titleEnd = best;
				}
			}
		}
		const hasTitle = titleEnd > top0;
		const rectOf = (y) => ({ x: left, y, w, h: H - bottom - y, aspect: (H - bottom - y) / w });
		const near16 = (r) => Math.abs(r.aspect - OPT.aspect16) / OPT.aspect16 <= OPT.aspectTol;
		const inRange = (r) => r.aspect >= OPT.aspectMin && r.aspect <= OPT.aspectMax;
		const noTitle = rectOf(top0), withTitle = rectOf(titleEnd);
		let r = null, how = '';
		if (hasTitle && near16(withTitle)) { r = withTitle; how = 'title+16:9'; }
		else if (near16(noTitle)) { r = noTitle; how = 'no-title+16:9'; }
		else if (hasTitle && inRange(withTitle)) { r = withTitle; how = 'title'; warns.push('aspect'); }
		else if (!hasTitle) {
			// タイトルバーの色が読めなくても、下端と幅から 16:9 の上端を出し、そこに境目があれば採る
			const yy = Math.round(H - bottom - w * OPT.aspect16);
			if (yy > top0 && yy < H * 0.12) {
				let best = yy, bestD = -1;
				for (let q = yy - 4; q <= yy + 4; q++) { const d = meanAbs(atRow(q - 1), atRow(q)); if (d > bestD) { bestD = d; best = q; } }
				if (bestD >= 18) { r = rectOf(best); how = 'edge+16:9'; }
			}
			if (!r && inRange(noTitle)) { r = noTitle; how = 'whole'; warns.push('aspect'); }
		}
		if (!r) return { ok: false, reason: 'aspect', warns, title: hasTitle ? titleEnd - top0 : 0, aspect: +withTitle.aspect.toFixed(3) };
		if (r.w < OPT.dmmMinW && near16(r)) warns.push('small');
		if (r.w > OPT.dmmMaxW && near16(r)) warns.push('large');
		return { ok: true, reason: '', x: r.x, y: r.y, w: r.w, h: r.h, aspect: +r.aspect.toFixed(3), title: r.y - top0, how, warns };
	}
	/** 何枚かの結果をまとめる。±2px で揃う組がいちばん多いものの中央値。6割以上で揃わなければ unstable */
	function consensus(list) {
		const use = list.filter((r) => r.reason !== 'blank');
		if (!use.length) return { ok: false, reason: list.length ? 'blank' : 'none', samples: 0, agree: 0 };
		const oks = use.filter((r) => r.ok);
		if (!oks.length) return { ok: false, reason: use[use.length - 1].reason, samples: use.length, agree: 0 };
		let best = [];
		for (const a of oks) {
			const g = oks.filter((b) => Math.abs(a.x - b.x) <= 2 && Math.abs(a.y - b.y) <= 2 && Math.abs(a.w - b.w) <= 2 && Math.abs(a.h - b.h) <= 2);
			if (g.length > best.length) best = g;
		}
		const med = (k) => best.map((r) => r[k]).sort((p, q) => p - q)[best.length >> 1];
		const out = { ok: best.length / use.length >= 0.6, reason: '', x: med('x'), y: med('y'), w: med('w'), h: med('h'), samples: use.length, agree: best.length, how: best[0].how, warns: best[0].warns, title: med('title') };
		out.aspect = +(out.h / out.w).toFixed(3);
		// 横画面: 切り出した画の幅は detectOne と同じ（outW）。高さは中央値の矩形の縦横比で
		if (best[0].outW) { out.outW = best[0].outW; out.outH = Math.round(out.h * out.outW / out.w); }
		if (!out.ok) out.reason = 'unstable';
		return out;
	}
	/* ── 切り取りの出どころ ─────────────────────────────
	 * どの出どころにもかぶせられるように、描く先の座標を動かす（source.drawAt は (0,0)-(dw,dh) に描くので、拡大して左上へずらし、はみ出しを切る）。 */
	// rect.outW があれば、切り取った所をその幅（高さは同じ比）に拡大・縮小した出どころにする（横画面のパネル）
	function cropSource(base, rect) {
		const x = Math.max(0, rect.x), y = Math.max(0, rect.y);
		const w = Math.min(rect.w, base.width - x), h = Math.min(rect.h, base.height - y);
		// 横画面のパネルは録画と同じ切り出し（js/landscape-panel.js の cropSource。どの大きさで頼まれても出す大きさに描いてから写す）
		if (rect.outW && window.UmaLandscape) return UmaLandscape.cropSource(base, { x, y, w, h, outW: rect.outW, outH: Math.round(h * rect.outW / w) });
		return UmaVideoFrames.canvasSource({
			kind: 'crop:' + base.kind, exact: !!base.exact, width: w, height: h, duration: base.duration,
			async draw(t, ctx, dw, dh, how) {
				const sx = dw / w, sy = dh / h;
				ctx.save();
				ctx.beginPath(); ctx.rect(0, 0, dw, dh); ctx.clip();
				ctx.translate(-x * sx, -y * sy);
				try { await base.drawAt(t, ctx, base.width * sx, base.height * sy, null, how); } finally { ctx.restore(); }
			},
			close() { base.close(); }
		});
	}

	/*
	 * 動かない部分を1枚の画にそろえる出どころ（これが無いと selectFrames が「本文の帯」を決められずに止まる）。
	 * selectFrames は上端と下端を「2枚の差が 5 を超える最初の行・途切れる行」で決める。iPhone の画面収録では動かない行の差がほぼ 0 だが、
	 * ここの圧縮（2秒ごとのキーフレーム・最初の1枚の粗さ）では、動かない部分のくっきりした行で差が 5 を超え、最初の1枚は全面で超える。写り込んだカーソルも同じ働きをする。
	 * そこで、ここで多数の組を数えて本文の帯を決め、帯の外を1枚の画で塗り直してから渡す（selectFrames・composePerson は変えない）。
	 * 画面が変わったフレーム（上の部分が基準の画と違う）は塗り直さない。selectFrames の「同じ画面か」の判定をそのまま働かせるため。
	 */
	const BAND = { samples: 48, xs: 6, moved: 12, share: 0.5, minCount: 3, gap: 12, minShare: 0.25, topY: 0.02, topH: 0.36, sameMax: 12 };
	function findMovingBand(counts) {
		let peak = 0; for (const n of counts) if (n > peak) peak = n;
		if (peak < BAND.minCount) return null;
		const need = Math.max(BAND.minCount, peak * BAND.share);
		let best = null, s = -1, e = -1;
		const close = () => { if (s >= 0 && (!best || e - s > best.bottom - best.top)) best = { top: s, bottom: e }; };
		for (let y = 0; y < counts.length; y++) {
			if (counts[y] < need) continue;
			if (s >= 0 && y - e > BAND.gap) { close(); s = -1; }
			if (s < 0) s = y;
			e = y + 1;
		}
		close();
		if (!best || best.bottom - best.top < counts.length * BAND.minShare) return null;
		best.peak = peak; best.need = need;
		return best;
	}
	async function steadySource(src, signal) {
		const W = src.width, H = src.height, sw = Math.max(16, Math.round(W / BAND.xs)), N = BAND.samples;
		const prev = document.createElement('canvas'), cur = document.createElement('canvas');
		prev.width = cur.width = sw; prev.height = cur.height = H;
		const counts = new Uint16Array(H);
		const a = prev.getContext('2d', { willReadFrequently: true }), b = cur.getContext('2d', { willReadFrequently: true });
		for (let k = 0; k < N; k++) {
			await src.drawAt(src.duration * (k + 0.5) / N, b, sw, H, signal);
			if (k > 0) { const d = stitchRowDiffSignal(prev, cur); for (let y = 0; y < H; y++) if (d[y] > BAND.moved) counts[y]++; }
			a.drawImage(cur, 0, 0);
		}
		const band = findMovingBand(counts);
		if (!band) return { src, band: null };
		// 基準の画: 真ん中の時刻の1枚（最初の粗い1枚を避ける）
		const ref = document.createElement('canvas'); ref.width = W; ref.height = H;
		await src.drawAt(src.duration / 2, ref.getContext('2d', { willReadFrequently: true }), W, H, signal);
		// 同じ画面かを見る小さな画（圧縮の揺れとカーソルは縮めると消える）
		const SW = 32, SH = 32, topY = Math.round(H * BAND.topY), topH = Math.round(H * BAND.topH);
		const tiny = document.createElement('canvas'); tiny.width = SW; tiny.height = SH;
		const tx = tiny.getContext('2d', { willReadFrequently: true });
		tx.drawImage(ref, 0, topY, W, topH, 0, 0, SW, SH);
		const refTop = tx.getImageData(0, 0, SW, SH).data.slice();
		const { top, bottom } = band;
		const steady = UmaVideoFrames.canvasSource({
			kind: 'steady:' + src.kind, exact: !!src.exact, width: W, height: H, duration: src.duration,
			async draw(t, ctx, dw, dh, how) {
				await src.drawAt(t, ctx, dw, dh, null, how);
				const q = dh / H;
				tx.drawImage(ctx.canvas, 0, topY * q, dw, topH * q, 0, 0, SW, SH);
				const d = tx.getImageData(0, 0, SW, SH).data;
				let sum = 0; for (let i = 0; i < d.length; i += 4) sum += (Math.abs(d[i] - refTop[i]) + Math.abs(d[i + 1] - refTop[i + 1]) + Math.abs(d[i + 2] - refTop[i + 2])) / 3;
				if (sum / (SW * SH) > BAND.sameMax) return; // 別の画面
				ctx.drawImage(ref, 0, 0, W, top, 0, 0, dw, top * q);
				ctx.drawImage(ref, 0, bottom, W, H - bottom, 0, bottom * q, dw, (H - bottom) * q);
			},
			close() { src.close(); }
		});
		return { src: steady, band };
	}

	/*
	 * 結合の素材の画からカーソルを消す。
	 * カーソルの形や色は決め打ちしない。「スクロールで中身は動くが、カーソルは中身と一緒には動かない」ことを使う:
	 * 同じ中身を写した別のフレーム（スクロール量が違う）を並べて区画ごとに比べ、自分だけが違い、ほかのフレームどうしは合う区画を、そのフレームの画素で置き換える。
	 * カーソルが動いても、アイコンや文字に重なっても、同じ形で扱える。アイコンや文字は中身と一緒に動くので、どのフレームでも合い、置き換わらない。
	 * 比べる相手が足りない区画・相手どうしが合わない区画は、塗らずに残す（壊すほうを避ける）。
	 * iPhone の動画（カーソルが無い）の流れに入れないよう、ここ（取り込みの側）に置く。js/video-frames.js の選ぶ処理は変えない。
	 */
	const POINTER = { poolMax: 40, BH: 16, BW: 16, minD: 80, sep: 60, sepVote: 16, refine: 10, extraMax: 16, extraRefine: 120, wideMin: 0.12, wideRatio: 1.2, wideTol: 6, moveFar: 300, moveRatio: 1.6, moveMax: 5, stuckDiff: 24, stuckShare: 0.5, stuckOther: 0.35, stuckSd: 40, stuckRatio: 1.5, alignNear: 16, alignMax: 9, alignRatio: 1.2, maxW: 96, maxH: 128, learnMax: 8, spriteMinPx: 40, spriteMax: 32, spriteSure: 12, spriteVisible: 0.5, pad: 3, linePad: 4, lineExtra: 2, lineSame: 4, sameGap: 0.2, lineMinH: 6, lineMaxW: 48, lineMaxH: 100, lineWaitH: 32, ring: 12, ringMean: 10, ringHot: 0.03, hot: 40, hotCount: 4, meanMax: 10, maxHits: 4, sliceMs: 24, workers: 2 };
	/*
	 * 行の右の余白（スクロールバーの辺り）のカーソルを消す（スクロールバーを引っ張って撮ると、カーソルがここに来る）。
	 * 上の消し方は「中身と一緒に動く所」でしか使えない（スクロールバーは中身と一緒に動かない）ので、ここは探す範囲からも覚える範囲からも外してある。
	 * 余白には中身が無いので、別の見分け方にする:
	 *  1. 中身が動く列の右端を測り、その右を余白とする（幅の割合で決め打ちしない）。
	 *  2. 余白の地を作る。同じ場所の多数のフレームの中央値（動くつまみとカーソルが消える）。上から下まで同じ色の列はその色（止まったままのカーソルも消える）。
	 *  3. 地と違う長い縦の線が多くのフレームにあれば、スクロールバーのつまみとする。その色と、地とつまみの間の色（つまみの縁）はカーソルに数えない。
	 *  4. 地と違う残りの塊がカーソル。その四角を地で塗り、つまみの場所はつまみの色で塗る。
	 *  5. 塊が余白の左端で切れているときは、行の右端にもかかっている。そこは上の消し方と同じく、まわりが合う別のフレームの画素で置き換える（中身があるので塗らない）。相手が無いときは同じ画の別の行の右端を写す。
	 * 塊の形も色も決め打ちしない。余白の中の塊からもカーソルの形を覚える（スクロールバーを引っ張る間、カーソルは行の上に来ない）。
	 */
	const SCROLLBAR = { moved: 40, bins: 12, binsNeed: 6, share: 0.25, pad: 2, minStart: 0.85, maxStart: 0.99, flat: 0.55, near: 6, diff: 24, blend: 14, thumbRun: 0.06, thumbRunMin: 30, thumbVote: 0.5, thumbNear: 28, thumbMinRows: 24, minPx: 16, hot: 64, hotPx: 8, gap: 2, maxW: 64, maxH: 128, boxPad: 3, smooth: 60, reach: 32, up: 32, down: 16, edgeW: 8, edgeH: 30, selfReach: 20, selfMin: 40, selfMax: 240 };
	// 中身が動く列の右端の次の列（半分の幅の画で）。見つからなければ null。halves は時刻の順の、帯の半分の幅の画
	function findMarginStart(halves, hw, cH) {
		const S = SCROLLBAR, pairs = halves.length - 1;
		if (pairs < 1) return null;
		const need = Math.max(1, pairs * S.share), xMin = Math.floor(hw * S.minStart);
		for (let x = hw - 1; x >= xMin; x--) {
			let moving = 0;
			for (let i = 0; i < pairs; i++) {
				const a = halves[i], b = halves[i + 1];
				// 上から下まで散らばって変わる列が中身（つまみとカーソルは数か所にとどまる）
				const hit = new Uint8Array(S.bins);
				for (let y = 0; y < cH; y++) {
					const p = (y * hw + x) * 4;
					if ((Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2])) / 3 > S.moved) hit[Math.floor(y * S.bins / cH)] = 1;
				}
				if (hit.reduce((u, v) => u + v, 0) >= S.binsNeed) moving++;
			}
			if (moving >= need) {
				const start = x + 1 + S.pad;
				return start <= hw * S.maxStart ? start : null;
			}
		}
		return null;
	}
	/* 中身が動く列の左端（半分の幅の画で）。DMM版の横画面のパネルの切り出し（js/landscape-panel.js）では、一覧の左にパネルの縁と
	 * ゲームの背景が入る。そこは中身と一緒に動かないので、下のカーソルの消し方（中身と一緒に動かない所を探す）で、背景の縦長の帯を
	 * カーソルの形と覚えてしまい、1枚に何百か所も当たって数分かかり、ページが動かなくなる。
	 * 左から見て、上から下まで散らばって変わる列（findMarginStart と同じ数え方）が初めて出る所。幅の 30% までに無ければ 0 */
	function findContentStart(halves, hw, cH) {
		const S = SCROLLBAR, pairs = halves.length - 1;
		if (pairs < 1) return 0;
		const need = Math.max(1, pairs * S.share);
		for (let x = 0; x < Math.floor(hw * 0.3); x++) {
			let moving = 0;
			for (let i = 0; i < pairs; i++) {
				const a = halves[i], b = halves[i + 1], hit = new Uint8Array(S.bins);
				for (let y = 0; y < cH; y++) {
					const p = (y * hw + x) * 4;
					if ((Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2])) / 3 > S.moved) hit[Math.floor(y * S.bins / cH)] = 1;
				}
				if (hit.reduce((u, v) => u + v, 0) >= S.binsNeed) moving++;
			}
			if (moving >= need) return Math.max(0, x - S.pad);
		}
		return 0;
	}
	// 重い繰り返しの途中で、ページに手番を返す（カーソルを消す処理が主のスレッドを長くふさぐと、ページが動かなくなる）。
	// setTimeout(0) は裏のタブで間引かれるので MessageChannel で（js/video-frames.js の yieldNow と同じ）
	let yieldChannel = null;
	const yieldWaiters = [];
	function yieldNow() {
		if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
		if (!yieldChannel) { yieldChannel = new MessageChannel(); yieldChannel.port1.onmessage = () => { const r = yieldWaiters.shift(); if (r) r(); }; }
		return new Promise((r) => { yieldWaiters.push(r); yieldChannel.port2.postMessage(0); });
	}
	function makeBreather(signal, sliceMs) {
		let last = performance.now();
		return async () => {
			if (performance.now() - last < sliceMs) return;
			await yieldNow();
			last = performance.now();
			if (signal && signal.aborted) throw Object.assign(new Error('取り消し'), { name: 'AbortError' });
		};
	}
	// 余白の左の細い帯（strip）で、地（同じ場所の多数のフレームの中央値）と違う画素のある行（上下に boxPad）を地で塗る。違う画素が無ければ何も変えない
	async function paintStripRemnants(dx, margin, hE, cH) {
		const S = SCROLLBAR, { x, w } = margin.strip, bg = margin.bg, mW = margin.mW;
		const d = dx.getImageData(x, hE, w, cH).data, bad = new Uint8Array(cH);
		for (let y = 0; y < cH; y++) for (let i = 0; i < w; i++) {
			const p = (y * w + i) * 4, k = y * mW * 3;
			if ((Math.abs(d[p] - bg[k]) + Math.abs(d[p + 1] - bg[k + 1]) + Math.abs(d[p + 2] - bg[k + 2])) / 3 > S.diff) { bad[y] = 1; break; }
		}
		// 縦に続く線（thumbMinRows 行以上。すき間 gap 行までは続きとみなす）だけを直す。短い点は読む中身に影響しないので、そのままにする
		for (let y = 0; y < cH;) {
			if (!bad[y]) { y++; continue; }
			let e = y, last = y;
			for (let u = y + 1; u < cH && u - last <= S.gap + 1; u++) if (bad[u]) last = u;
			e = last;
			if (e - y + 1 < S.thumbMinRows) for (let u = y; u <= e; u++) bad[u] = 0;
			y = e + 1;
		}
		const rows = new Uint8Array(cH);
		for (let y = 0; y < cH; y++) if (bad[y]) for (let u = Math.max(0, y - S.boxPad); u <= Math.min(cH - 1, y + S.boxPad); u++) rows[u] = 1;
		let any = false;
		for (let y = 0; y < cH; y++) if (rows[y]) { any = true; const k = y * mW * 3; for (let i = 0; i < w; i++) { const p = (y * w + i) * 4; d[p] = bg[k]; d[p + 1] = bg[k + 1]; d[p + 2] = bg[k + 2]; d[p + 3] = 255; } }
		if (any) dx.putImageData(new ImageData(d, w, cH), x, hE);
		return any;
	}
	// 余白の地（RGB を並べた配列）。frames は余白の部分の RGBA（どれも mW×cH）
	function marginBackground(frames, mW, cH) {
		const S = SCROLLBAR, n = frames.length, bg = new Uint8ClampedArray(mW * cH * 3), v = new Uint8Array(n);
		for (let i = 0, k = 0; i < mW * cH; i++, k += 3) for (let c = 0; c < 3; c++) {
			for (let f = 0; f < n; f++) v[f] = frames[f][i * 4 + c];
			v.sort();
			bg[k + c] = v[n >> 1];
		}
		for (let x = 0; x < mW; x++) {
			const hist = new Uint16Array(256);
			for (let y = 0; y < cH; y++) { const k = (y * mW + x) * 3; hist[(bg[k] * 77 + bg[k + 1] * 150 + bg[k + 2] * 29) >> 8]++; }
			let best = 0; for (let g = 1; g < 256; g++) if (hist[g] > hist[best]) best = g;
			let cnt = 0, yA = -1, yB = -1; const sum = [0, 0, 0];
			for (let y = 0; y < cH; y++) {
				const k = (y * mW + x) * 3;
				if (Math.abs(((bg[k] * 77 + bg[k + 1] * 150 + bg[k + 2] * 29) >> 8) - best) > S.near) continue;
				cnt++; sum[0] += bg[k]; sum[1] += bg[k + 1]; sum[2] += bg[k + 2];
				if (yA < 0) yA = y;
				yB = y;
			}
			if (cnt / cH < S.flat) { // 窓の端の写真のような色の揃わない列: 縦のすぐ近くの中央値（止まったままのカーソルが消える）
				const col = new Uint8ClampedArray(cH * 3);
				for (let y = 0; y < cH; y++) for (let c = 0; c < 3; c++) {
					const list = [];
					for (let q = Math.max(0, y - S.smooth); q <= Math.min(cH - 1, y + S.smooth); q += 4) list.push(bg[(q * mW + x) * 3 + c]);
					col[y * 3 + c] = list.sort((u, v) => u - v)[list.length >> 1];
				}
				for (let y = 0; y < cH; y++) for (let c = 0; c < 3; c++) bg[(y * mW + x) * 3 + c] = col[y * 3 + c];
				continue;
			}
			// 帯の端につながる違いはそのまま（スクロールバーの溝の端が帯の中に入っていることがある）。間に挟まれた違いだけ、その色にする
			for (let y = yA; y <= yB; y++) { const k = (y * mW + x) * 3; bg[k] = sum[0] / cnt; bg[k + 1] = sum[1] / cnt; bg[k + 2] = sum[2] / cnt; }
		}
		return bg;
	}
	const rgbDiff = (d, p, e, k) => (Math.abs(d[p] - e[k]) + Math.abs(d[p + 1] - e[k + 1]) + Math.abs(d[p + 2] - e[k + 2])) / 3;
	// つまみ: 地と違う長い縦の線が半分以上のフレームにある列のまとまり。{ x0, x1, colors（列ごとの RGB）, len } か null
	function findThumb(frames, bg, mW, cH) {
		const S = SCROLLBAR, minRun = Math.max(S.thumbRunMin, cH * S.thumbRun), cols = [];
		for (let x = 0; x < mW; x++) {
			const found = [];
			for (const d of frames) {
				let best = 0, bestAt = -1, s = -1;
				for (let y = 0; y <= cH; y++) {
					const on = y < cH && rgbDiff(d, (y * mW + x) * 4, bg, (y * mW + x) * 3) > S.diff;
					if (on && s < 0) s = y;
					if (!on && s >= 0) { if (y - s > best) { best = y - s; bestAt = s; } s = -1; }
				}
				if (best >= minRun) found.push({ d, y: bestAt, len: best });
			}
			cols.push(found.length >= frames.length * S.thumbVote ? found : null);
		}
		let bx = -1, bn = 0;
		for (let x = 0; x < mW; x++) { if (!cols[x]) continue; let e = x; while (e + 1 < mW && cols[e + 1]) e++; if (e - x + 1 > bn) { bn = e - x + 1; bx = x; } x = e; }
		if (bx < 0) return null;
		// 色はつまみ全体で1つ（引っ張る間はカーソルがつまみに乗り続けるので、列ごとだとカーソルの色になることがある）。長さは列ごとのいちばん多い長さの最大
		const r = [], g = [], b = []; let len = 0;
		for (let x = bx; x < bx + bn; x++) {
			const lens = cols[x].map((f) => f.len).sort((u, v) => u - v);
			len = Math.max(len, lens[lens.length >> 1]);
			for (const f of cols[x]) for (let y = f.y; y < f.y + f.len; y += 3) { const p = (y * mW + x) * 4; r.push(f.d[p]); g.push(f.d[p + 1]); b.push(f.d[p + 2]); }
		}
		const mid = (a) => a.sort((u, v) => u - v)[a.length >> 1];
		return { x0: bx, x1: bx + bn - 1, color: [mid(r), mid(g), mid(b)], len };
	}
	// 地とつまみの間の色か（つまみの縁と圧縮のにじみ）。地→つまみの線分からの距離で見る
	function nearThumbLine(d, p, bg, k, c) {
		const vx = c[0] - bg[k], vy = c[1] - bg[k + 1], vz = c[2] - bg[k + 2], vv = vx * vx + vy * vy + vz * vz;
		let t = vv ? ((d[p] - bg[k]) * vx + (d[p + 1] - bg[k + 1]) * vy + (d[p + 2] - bg[k + 2]) * vz) / vv : 0;
		t = t < 0 ? 0 : t > 1 ? 1 : t;
		return (Math.abs(d[p] - bg[k] - t * vx) + Math.abs(d[p + 1] - bg[k + 1] - t * vy) + Math.abs(d[p + 2] - bg[k + 2] - t * vz)) / 3 < SCROLLBAR.blend;
	}
	// 1枚の余白から、カーソルらしい塊を探す。[{ x0, x1, y0, y1, pts: [[x, y], …] }]（余白の中の座標）
	function findMarginBlobs(d, m) {
		const S = SCROLLBAR, { bg, thumb, mW, cH } = m, strong = new Uint8Array(mW * cH), blobs = [];
		for (let y = 0; y < cH; y++) for (let x = 0; x < mW; x++) {
			const i = y * mW + x, p = i * 4, k = i * 3;
			if (rgbDiff(d, p, bg, k) <= S.diff) continue;
			if (thumb && x >= thumb.x0 - 1 && x <= thumb.x1 + 1 && nearThumbLine(d, p, bg, k, thumb.color)) continue;
			strong[i] = 1;
		}
		for (let s = 0; s < strong.length; s++) {
			if (strong[s] !== 1) continue;
			strong[s] = 2;
			const st = [s], pts = [];
			let x0 = mW, x1 = 0, y0 = cH, y1 = 0, hot = 0;
			while (st.length) {
				const i = st.pop(), x = i % mW, y = (i - x) / mW;
				pts.push([x, y]);
				if (rgbDiff(d, i * 4, bg, i * 3) > S.hot) hot++;
				if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
				for (let yy = Math.max(0, y - S.gap); yy <= Math.min(cH - 1, y + S.gap); yy++) for (let xx = Math.max(0, x - S.gap); xx <= Math.min(mW - 1, x + S.gap); xx++) {
					const j = yy * mW + xx;
					if (strong[j] === 1) { strong[j] = 2; st.push(j); }
				}
			}
			// 細く長い塊は、最初の粗い画のつまみの縁（カーソルは幅がある）
			if (thumb && x1 - x0 < S.edgeW && y1 - y0 >= S.edgeH && x0 >= thumb.x0 - S.edgeW && x1 <= thumb.x1 + S.edgeW) continue;
			if (pts.length >= S.minPx && hot >= S.hotPx && x1 - x0 < S.maxW && y1 - y0 < S.maxH) blobs.push({ x0, x1, y0, y1, pts });
		}
		return blobs;
	}
	// 塊の四角（と少しの余裕）を地で塗り、つまみの場所はつまみの色で塗る。d はその画の余白の RGBA
	function paintMarginBlob(ctx, d, b, m, ox, oy) {
		const S = SCROLLBAR, { bg, thumb, mW, cH } = m;
		const X0 = Math.max(0, b.x0 - S.boxPad), X1 = Math.min(mW - 1, b.x1 + S.boxPad), Y0 = Math.max(0, b.y0 - S.boxPad), Y1 = Math.min(cH - 1, b.y1 + S.boxPad);
		let ty0 = -1, ty1 = -1;
		if (thumb) {
			const xc = (thumb.x0 + thumb.x1) >> 1, c = thumb.color;
			let n = 0;
			for (let y = 0; y < cH; y++) {
				const p = (y * mW + xc) * 4;
				if ((Math.abs(d[p] - c[0]) + Math.abs(d[p + 1] - c[1]) + Math.abs(d[p + 2] - c[2])) / 3 >= S.thumbNear) continue;
				if (ty0 < 0) ty0 = y;
				ty1 = y; n++;
			}
			if (n < S.thumbMinRows) ty0 = ty1 = -1;
			else if (ty1 - ty0 + 1 < thumb.len) { // つまみの端がカーソルに隠れている: 長さから戻す
				if (b.y0 <= ty0 + S.boxPad) ty0 = Math.max(0, ty1 - thumb.len + 1);
				else if (b.y1 >= ty1 - S.boxPad) ty1 = Math.min(cH - 1, ty0 + thumb.len - 1);
			}
		}
		const im = ctx.createImageData(X1 - X0 + 1, Y1 - Y0 + 1);
		for (let y = Y0, q = 0; y <= Y1; y++) for (let x = X0; x <= X1; x++, q += 4) {
			const inThumb = thumb && ty0 >= 0 && y >= ty0 && y <= ty1 && x >= thumb.x0 && x <= thumb.x1;
			const c = inThumb ? thumb.color : null, k = (y * mW + x) * 3;
			im.data[q] = c ? c[0] : bg[k]; im.data[q + 1] = c ? c[1] : bg[k + 1]; im.data[q + 2] = c ? c[2] : bg[k + 2]; im.data[q + 3] = 255;
		}
		ctx.putImageData(im, ox + X0, oy + Y0);
		return { x: [ox + X0, ox + X1 + 1], y: [Y0, Y1 + 1] };
	}
	/*
	 * カーソルを消す計算の部品。
	 * removePointer の画素の計算（相手とのずれ・覚える段の区画の比べ・一覧の端・形で探して置き換えの相手を選ぶ）を、主のスレッドと Worker が
	 * 同じ関数で行う。Worker はこの関数の文字列（Function.prototype.toString）から作るので、中は外の変数を読まない（引数 C・breathe・stat だけ）。
	 * Worker が作れないときは、同じ関数を主のスレッドで回す（答えは同じ）。
	 *   C: { P, W, hw, cH, xEnd, x0s, xStart, xLimit, hasMargin, landscape, known: [{ t, pos }], pool: [{ t, pos, still, half, qi }] }
	 *   breathe: 主のスレッドでは画面に息をさせる関数（Worker では何もしない）。stat: { alignCut, cellCut } を数える入れ物
	 */
	function makePointerCore(C, breathe, stat) {
		const P = C.P, hw = C.hw, cH = C.cH, W = C.W, xEnd = C.xEnd, x0s = C.x0s, xLimit = C.xLimit, known = C.known, pool = C.pool;
		const posAt = (t) => { let best = known[0]; for (const f of known) if (Math.abs(f.t - t) < Math.abs(best.t - t)) best = f; return best.pos; };
		// a の行 ya〜 と b の行 yb〜 の区画が合うか（RGB の差の大きい画素が hotCount 以下で、差の平均が meanMax 未満）。速さ: 差の大きい画素が
		// hotCount を超えたか、足し上げの平均が meanMax に達した時点で「合わない」と決める（どちらも数えるほど増えるだけなので、全部を数える形と答えは同じ）
		const cellSame = (a, ya, b, yb, x0, bw, n) => {
			let s = 0, hot = 0;
			const tot = bw * n;
			for (let y = 0; y < n; y++) {
				let p = ((ya + y) * hw + x0) * 4, r = ((yb + y) * hw + x0) * 4;
				for (let x = 0; x < bw; x++, p += 4, r += 4) { const d = (Math.abs(a[p] - b[r]) + Math.abs(a[p + 1] - b[r + 1]) + Math.abs(a[p + 2] - b[r + 2])) / 3; s += d; if (d > P.hot) hot++; }
				if (hot > P.hotCount || s / tot >= P.meanMax) { if (y < n - 1) stat.cellCut++; return false; }
			}
			return true;
		};
		// 自分との正確なずれ（見込み ±win 行）。一覧は行が同じ間隔で並ぶので、1行ぶんずれた所でも欄の形は合う。文字まで合う「はっきりした最小」でなければ相手にしない
		// st: 比べる画素の間引き（行・列とも st ごと。既定 3）。行の上の置き換えの位置の確かめは 6 で軽く測る
		// 速さ: 答え（いちばん合うずれと、広く探すときは ±6 の外の次点）に関わらないずれは、差の足し上げが途中で上限を超えた時点で打ち切り、
		// Infinity とする（足し上げは増えるだけなので、打ち切ったずれの平均は上限より大きい）。上限は、見込みの近く（±refine）では「今までの最小
		// （同じ値なら先のずれが勝つ）」と alignNear、広く探すときは alignMax × alignRatio（これより大きい平均は、最小にも、比の確かめを落とす次点にもならない）。
		// 答えは全部を足し上げる形と同じ
		const alignWide = P.alignMax * P.alignRatio;
		const align = (me, q, d0, win = P.refine, st = 3) => {
			let nx = 0;
			for (let x = 8; x < hw - 24; x += st) nx++;
			const near = win <= P.refine;
			let bestM = Infinity;
			const score = (d) => {
				const y0 = Math.max(0, d), y1 = Math.min(cH, cH + d);
				if (y1 - y0 < 48) return Infinity;
				const c = Math.ceil((y1 - y0) / st) * nx;
				let s = 0;
				for (let y = y0; y < y1; y += st) {
					let p = (y * hw + 8) * 4, r = ((y - d) * hw + 8) * 4;
					for (let x = 8; x < hw - 24; x += st, p += st * 4, r += st * 4) s += Math.abs(me[p + 1] - q[r + 1]);
					// 近く: 今までの最小以上（同じ値なら先のずれが勝つ）か alignNear 超え。広く: alignWide 超え
					if (near ? (s / c >= bestM || s / c > P.alignNear) : s / c > alignWide) { stat.alignCut++; return Infinity; }
				}
				return s / c;
			};
			const list = [];
			for (let d = d0 - win; d <= d0 + win; d++) { const m = score(d); list.push({ d, m }); if (m < bestM) bestM = m; }
			let best = list[0];
			for (const e of list) if (e.m < best.m) best = e;
			let other = Infinity;
			for (const e of list) if (Math.abs(e.d - best.d) >= 6 && e.m < other) other = e.m;
			// 見込みが確かな相手（選ぶ側の記録の位置）は ±refine しか探さないので1行ぶんずれない。広く探す相手だけ厳しく見る
			if (win <= P.refine) return best.m <= P.alignNear ? best.d : null;
			return best.m <= P.alignMax && best.m * P.alignRatio <= other ? best.d : null;
		};
		/* 全範囲で探した位置。一覧は同じ高さの行が並ぶので、見込みの近くだけを見ると、何行かずれた所でも「合う」になり、別の行の名前と★を写し込む。
		 * 画の高さの wideMin 以上が重なるずれを全部比べ、離れた次点よりはっきり合う所（wideRatio 倍）だけを答えにする。決まらなければ null。
		 * 速さ: 横 8・縦 2 画素の平均に縮めた画を、縦は3つおきに比べる（ずれは 2 行きざみ。使う側は ±wideTol 行で突き合わせる） */
		const smalls = new WeakMap();
		const smallOf = (img) => {
			let s = smalls.get(img);
			if (s) return s;
			const w = Math.floor((hw - 32) / 8), h = cH >> 1, g = new Uint8Array(w * h);
			for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) {
				let v = 0;
				for (let r = 0; r < 2; r++) for (let c = 0, p = ((y * 2 + r) * hw + 8 + x * 8) * 4 + 1; c < 8; c++, p += 4) v += img[p];
				g[k] = v >> 4;
			}
			smalls.set(img, s = { w, h, g });
			return s;
		};
		const wide = (me, q, d0, strict) => {
			const A = smallOf(me), B = smallOf(q), w = A.w, h = A.h, max = h - Math.ceil(h * P.wideMin), ms = new Float64Array(max * 2 + 1).fill(Infinity);
			let cap = Infinity, bd = null;
			const ratio = strict ? P.moveRatio : P.wideRatio;
			// 見込みの所（d0）から外へ順に比べる（はじめに小さい値が出るほど、ほかのずれを早く打ち切れる。答えは順番によらない）
			const c0 = Math.max(-max, Math.min(max, Math.round((d0 || 0) / 2)));
			for (let k = 0; k <= max * 4; k++) {
				const d = c0 + (k & 1 ? (k + 1) >> 1 : -(k >> 1));
				if (d < -max || d > max) continue;
				const y0 = Math.max(0, d), y1 = Math.min(h, h + d), n = Math.ceil((y1 - y0) / 3) * w, lim = cap * ratio * n;
				let s = 0;
				for (let y = y0; y < y1 && s <= lim; y += 3) for (let x = 0, p = y * w, r = (y - d) * w; x < w; x++, p++, r++) s += Math.abs(A.g[p] - B.g[r]);
				if (s > lim) continue;
				const m = ms[d + max] = s / n;
				if (m < cap) { cap = m; bd = d; }
			}
			if (bd == null) return null;
			for (let d = -max; d <= max; d++) if (Math.abs(d - bd) > P.wideTol && ms[d + max] < cap * ratio) return null;
			return strict && cap > P.moveMax ? null : bd * 2;
		};
		// 自分とのずれと、その位置が確かか { d, sure }。記録の位置の近く（align）で合い、全範囲（wide）で探しても同じ所がいちばん合うときだけ確か。
		// 違うときは、記録の位置から moveFar 行までで、はっきり合う所（次点の moveRatio 倍・差の平均 moveMax まで）だけ、そちらで測り直す。
		// それより離れた答えは使わない: 本当の所が重なりの外だと、全範囲の答えは似た名前の並ぶ別の行（別の人の一覧など）になる
		const locate = (me, q, d0) => {
			let d = align(me, q, d0);
			// 速く動いている間の画は、記録の位置が少しずれていることがある。広く探す（厳しく見る）
			if (d == null) d = align(me, q, d0, P.extraRefine);
			if (d != null) { const w = wide(me, q, d); if (w != null && Math.abs(d - w) <= P.wideTol) return { d, sure: true }; }
			const w = wide(me, q, d0, true);
			if (w != null && Math.abs(w - d0) <= P.moveFar) { const m = align(me, q, w); if (m != null && Math.abs(m - w) <= P.wideTol) return { d: m, sure: true }; }
			return { d, sure: false };
		};
		// 相手の集まりとのずれ（並べ方は 止まっている画が先・時間の近い順）
		const candsOf0 = async (me, t) => {
			const list = [], myPos = posAt(t);
			for (const q of pool) {
				await breathe();
				const d0 = q.pos - myPos;
				if (Math.abs(d0) < P.minD) continue;
				const { d, sure } = locate(me, q.half, d0);
				if (d != null && Math.abs(d) >= P.minD) list.push({ q, d, dt: Math.abs(q.t - t), sure });
			}
			return list.sort((u, v) => (v.q.still - u.q.still) || (u.dt - v.dt));
		};
		const cell = (a, ya, b, yb, x0) => cellSame(a, ya, b, yb, x0, Math.min(P.BW, xEnd - x0), P.BH);
		const rowsOk = (c, y, n) => y - c.d >= 0 && y - c.d + n <= cH;
		// スクロール量の違う相手のどれも写さない行（一覧の端）の範囲 [{ x0, x1, y0, y1 }]（半分の幅の画の座標）。
		// 塊のまわりの区画（上下 BH）まで写す相手が無いと確かめられないので、写す行の上下の BH も端に入れる
		const uncovered = (cands) => {
			const rows = new Uint8Array(cH), list = [];
			for (const c of cands) if (cH - Math.abs(c.d) > 2 * P.BH) rows.fill(1, c.d > 0 ? c.d + P.BH : 0, c.d < 0 ? cH + c.d - P.BH : cH);
			for (let y = 0; y < cH; y++) {
				if (rows[y]) continue;
				let e = y; while (e + 1 < cH && !rows[e + 1]) e++;
				list.push({ x0: 0, x1: hw, y0: y, y1: e + 1 }); y = e;
			}
			return list;
		};
		// カーソルらしい形（差のある画素の四角が横に寝た細い帯でない。帯の上の端の影・圧縮のにじみを外す）。大きさはカーソルまで（字の帯のような
		// 横に長い塊は置き換えない。横画面の拡大したカーソルで半分の幅の画の 25×39px 前後）
		const pointerLike = (px, minH = P.lineMinH) => {
			let ya = Infinity, yb = -1, xa = Infinity, xb = -1;
			for (const q of px) { if (q[0] < xa) xa = q[0]; if (q[0] > xb) xb = q[0]; if (q[1] < ya) ya = q[1]; if (q[1] > yb) yb = q[1]; }
			const w = xb - xa + 1, h = yb - ya + 1;
			return h >= minH && w <= h * 2 && w <= P.lineMaxW && h <= P.lineMaxH;
		};
		const hotPx = (me, c, y0, y1, x0, x1) => {
			const px = [], h = c.q.half;
			for (let y = y0; y < Math.min(y1, cH); y++) for (let x = x0; x < Math.min(x1, hw); x++) {
				const p = (y * hw + x) * 4, r = ((y - c.d) * hw + x) * 4;
				if ((Math.abs(me[p] - h[r]) + Math.abs(me[p + 1] - h[r + 1]) + Math.abs(me[p + 2] - h[r + 2])) / 3 > P.hot) px.push([x, y, me[p], me[p + 1], me[p + 2]]);
			}
			return px;
		};
		// 画素を写す相手の位置が確か（全範囲で探しても、その位置がはっきりいちばん合う）。確かでない相手の画素は写さない（カーソルが残るほうを取る）。
		// 1つの相手につき1回だけ測る
		const sure = (me, c) => { if (c.sure == null) { const w = wide(me, c.q.half, c.d); c.sure = w != null && Math.abs(w - c.d) <= P.wideTol; } return c.sure; };
		/* 画面に張り付いた塊か: スクロール量の違う相手の、画面の同じ場所に同じ画素がある（置いたままのカーソル）。
		 * ホイールで一気に動く録画では、塊の行を写す相手のスクロール量が1つしか無く、2枚の相手で確かめられないので、これで確かめる。
		 * カーソルは白と黒の差が大きいので、塊の濃淡が相手の画素よりはっきり強いことも見る（逆なら、カーソルは相手のほうにある。写すと増える）。
		 * まわりまで画面の同じ場所と合う（行の間隔ちょうどのスクロール）・相手の側も張り付いている、なら決められないので使わない */
		const stuck = (me, c, px, ring) => {
			const h = c.q.half, eq = (a, p, b, r) => (Math.abs(a[p] - b[r]) + Math.abs(a[p + 1] - b[r + 1]) + Math.abs(a[p + 2] - b[r + 2])) / 3 <= P.stuckDiff;
			let mine = 0, theirs = 0, s = 0, s2 = 0, t = 0, t2 = 0;
			for (const [x, y] of px) {
				const p = (y * hw + x) * 4, r = ((y - c.d) * hw + x) * 4, v = me[p + 1], w = h[r + 1];
				if (eq(me, p, h, p)) mine++;
				if (eq(h, r, me, r)) theirs++;
				s += v; s2 += v * v; t += w; t2 += w * w;
			}
			const n = px.length, sd = (a, b) => Math.sqrt(Math.max(0, b / n - (a / n) * (a / n))), sm = sd(s, s2);
			return mine >= n * P.stuckShare && theirs <= n * P.stuckOther && sm >= P.stuckSd && sm >= sd(t, t2) * P.stuckRatio
				&& ring.filter((e) => cell(me, e.y, h, e.y, e.x)).length <= ring.length * 0.5;
		};
		// 覚える段。out: { samples, lineFix, lineWait }（行の上の置き換えは { x0, x1, y0, y1, t, qi, d, donor }。相手の画素は主のスレッドが donor（または qi）から読む）。
		// only: 確かめ直す所（lineWait の塊と一覧の端の行）。渡したときは、それに重なる塊だけを見て、形は覚えない（覚える段の結果を変えない）
		const learnFrom = async (me, t, cands, out, only) => {
			const odd = new Map();
			for (let y = 0; y + P.BH <= cH; y += P.BH) {
				await breathe();
				const av = cands.filter((c) => !c.same && rowsOk(c, y, P.BH));
				if (av.length) { for (let x0 = x0s; x0 + 6 <= xEnd; x0 += P.BW) if (!av.some((c) => cell(me, y, c.q.half, y - c.d, x0))) odd.set(y + ':' + x0, ''); continue; }
				// 一覧の端の行: 同じ位置の別の時刻の画のどれとも合わない区画。1枚でも合えば置き換えない（カーソルが2か所を行き来すると、
				// どちらが中身か画素からは決められない。相手の側のカーソルを写し込まないほうを取る）
				const sv = cands.filter((c) => c.same);
				if (sv.length < 2) continue;
				for (let x0 = x0s; x0 + 6 <= xEnd; x0 += P.BW) if (!sv.some((c) => cell(me, y, c.q.half, y, x0))) odd.set(y + ':' + x0, 's');
			}
			const seen = new Set();
			for (const [k] of odd) {
				await breathe();
				if (seen.has(k)) continue;
				seen.add(k);
				const list = [], st = [k];
				while (st.length) {
					const [y, x] = st.pop().split(':').map(Number);
					list.push({ y, x });
					for (const dy of [-P.BH, 0, P.BH]) for (const dc of [-P.BW, 0, P.BW]) { const nk = (y + dy) + ':' + (x + dc); if (odd.has(nk) && !seen.has(nk)) { seen.add(nk); st.push(nk); } }
				}
				const ys = list.map((c) => c.y), xs = list.map((c) => c.x);
				const y0 = Math.min(...ys), y1 = Math.max(...ys) + P.BH, x0 = Math.min(...xs), x1 = Math.max(...xs) + P.BW;
				if (x1 - x0 > P.maxW || y1 - y0 > P.maxH) continue;
				if (only && !only.some((r) => r.x0 < x1 && r.x1 > x0 && r.y0 < y1 && r.y1 > y0)) continue;
				const inner = new Set(list.map((c) => c.y + ':' + c.x)), ring = [];
				const ry0 = Math.max(0, y0 - P.BH), ry1 = Math.min(cH, y1 + P.BH);
				for (let y = ry0; y + P.BH <= ry1; y += P.BH) for (let x = Math.max(x0s, x0 - P.BW); x + 6 <= Math.min(xEnd, x1 + P.BW); x += P.BW) if (!inner.has(y + ':' + x)) ring.push({ y, x });
				// まわりが自分と合い、互いにも塊の所が合う2枚の相手。スクロール量の違う相手は量が sep 以上違うこと（カーソルは中身と一緒に動かない）。
				// 行の上の置き換え（fix）は、位置の確かな相手（sure）だけ・塊の所が自分とも合う相手（同じ所にカーソルが写っている）を除く。
				// 同じ位置の相手（c.same。一覧の端の行と、ほかの相手で確かめられなかった塊だけ）は時刻が離れていること（カーソルが同じ所に留まっていない）
				const pair = (same, fix) => {
					const ok = cands.filter((c) => !!c.same === same && rowsOk(c, ry0, ry1 - ry0) && ring.every((r) => cell(me, r.y, c.q.half, r.y - c.d, r.x)) && (!fix || sure(me, c)));
					const apart = (a, b) => (same ? Math.abs(a.q.t - b.q.t) >= P.sameGap : Math.abs(a.d - b.d) >= P.sep);
					const usable = fix ? ok.filter((c) => !list.every((e) => cell(me, e.y, c.q.half, e.y - c.d, e.x))) : ok;
					for (let u = 0; u < usable.length; u++) for (let v = u + 1; v < usable.length; v++) if (apart(usable[u], usable[v]) && list.every((c) => cell(usable[u].q.half, c.y - usable[u].d, usable[v].q.half, c.y - usable[v].d, c.x))) return { donor: usable[u], ok };
					return { donor: null, ok };
				};
				const edge = list.some((c) => odd.get(c.y + ':' + c.x) === 's');
				{
					let { donor, ok } = pair(edge, true);
					if (!donor && !edge && only) ({ donor } = pair(true, true));
					if (!donor && !edge) donor = ok.find((c) => { if (c.same || !sure(me, c)) return false; const px = hotPx(me, c, y0, y1, x0, Math.min(x1, xLimit)); return px.length >= P.spriteMinPx && pointerLike(px, P.lineWaitH) && stuck(me, c, px, ring); }) || null;
					if (donor) {
						// 差のある画素（余白の画素は数えない。余白は下で塗る）がカーソルらしい形・大きさなら、その四角と少しの余裕を相手の画素で置き換える。
						// まわりの区画（ring）は相手と合っているので、そこまではみ出してよい
						const pxL = hotPx(me, donor, y0, y1, x0, Math.min(x1, xLimit));
						if (pxL.length >= P.spriteMinPx && pointerLike(pxL)) {
							let ax = Infinity, bx = -1, ay = Infinity, by = -1;
							for (const q of pxL) { if (q[0] < ax) ax = q[0]; if (q[0] > bx) bx = q[0]; if (q[1] < ay) ay = q[1]; if (q[1] > by) by = q[1]; }
							const X0 = Math.max(x0s, x0 - P.BW, ax - P.linePad), X1 = Math.min(xLimit, hw, x1 + P.BW, bx + 1 + P.linePad);
							const Y0 = Math.max(ry0, ay - P.linePad, donor.d), Y1 = Math.min(ry1, by + 1 + P.linePad, cH + donor.d);
							const list2 = out.lineFix;
							const sx = Math.floor(X0 * W / hw), ex = Math.min(W, Math.ceil(X1 * W / hw));
							if (X1 > X0 && Y1 > Y0 && !list2.some((r) => r.x0 < ex && r.x1 > sx && r.y0 < Y1 && r.y1 > Y0)) list2.push({ x0: sx, x1: ex, y0: Y0, y1: Y1, t: donor.q.t, qi: donor.q.qi, d: donor.d, donor });
						}
					} else if (!only && !edge) {
						// 確かめ直しに回す（相手が1枚しか合わない・まわりの区画まで写す相手が無い）。差を測る相手は、まわりまで合う相手か塊の所を写す相手
						// 位置の確かでない相手しか無い画（スクロールの途中のぶれた画）は、取り直しても確かめられないので回さない
						const ref = ok[0] || cands.find((c) => !c.same && rowsOk(c, y0, y1 - y0));
						// 取り直しは重い（1枚 0.2〜0.3秒）ので、縦に lineWaitH 行以上ある塊だけ（圧縮のにじみの小さな塊を外す。カーソルは縦に長い）
						const px0 = ref && sure(me, ref) ? hotPx(me, ref, y0, y1, x0, Math.min(x1, xLimit)) : [];
						if (px0.length >= P.spriteMinPx && pointerLike(px0, P.lineWaitH)) out.lineWait.push({ x0, x1, y0, y1, ry0, ry1, refD: ref.d });
					}
				}
				// 形を覚える（縦画面だけ。相手の位置の確かさ〔sure〕までは見ない）
				if (only || C.landscape || edge) continue;
				const { donor } = pair(false, false);
				if (!donor) continue;
				const px = hotPx(me, donor, y0, y1, x0, x1);
				if (px.length < P.spriteMinPx) continue;
				const mx = Math.min(...px.map((q) => q[0])), my = Math.min(...px.map((q) => q[1])), w = Math.max(...px.map((q) => q[0])) - mx + 1, h2 = Math.max(...px.map((q) => q[1])) - my + 1;
				if (C.hasMargin && mx + w > xLimit) continue; // 余白にかかる塊は右が切れていて、形が欠けている（余白の形は下で覚える）
				out.samples.push({ t, w, h: h2, x: mx, y: my, px: px.map((q) => [q[0] - mx, q[1] - my, q[2], q[3], q[4]]) });
			}
		};
		// 2. 画の中でカーソルの形を探す（帯の端で一部だけ写っていてもよい）
		// 速さ: 形の画素を型付きの配列に並べ直して（順番はそのまま）、画の中に収まる位置では端の確かめを省く。
		let SP = null;
		const setSprite = (sprite) => {
			const SN = sprite.px.length, SPX = new Int32Array(SN), SPY = new Int32Array(SN), SOFF = new Int32Array(SN), SR = new Uint8Array(SN), SG = new Uint8Array(SN), SB = new Uint8Array(SN);
			let sxMin = Infinity, sxMax = -Infinity, syMin = Infinity, syMax = -Infinity;
			sprite.px.forEach(([x, y, r, g, b], i) => { SPX[i] = x; SPY[i] = y; SOFF[i] = (y * hw + x) * 4; SR[i] = r; SG[i] = g; SB[i] = b; if (x < sxMin) sxMin = x; if (x > sxMax) sxMax = x; if (y < syMin) syMin = y; if (y > syMax) syMax = y; });
			SP = { sprite, SN, SPX, SPY, SOFF, SR, SG, SB, sxMin, sxMax, syMin, syMax, sLim: P.spriteMax * SN, sVis: SN * P.spriteVisible };
		};
		const fits = (img, ox, oy) => {
			const { SN, SPX, SPY, SOFF, SR, SG, SB, sxMin, sxMax, syMin, syMax, sLim, sVis } = SP;
			let s = 0, n = 0;
			if (ox + sxMin >= 0 && ox + sxMax < hw && oy + syMin >= 0 && oy + syMax < cH) {
				const base = (oy * hw + ox) * 4;
				for (let i = 0; i < SN; i++) {
					const p = base + SOFF[i];
					s += (Math.abs(img[p] - SR[i]) + Math.abs(img[p + 1] - SG[i]) + Math.abs(img[p + 2] - SB[i])) / 3; n++;
					if (s > sLim) return Infinity;
				}
			} else {
				for (let i = 0; i < SN; i++) {
					const yy = oy + SPY[i], xx = ox + SPX[i];
					if (yy < 0 || yy >= cH || xx < 0 || xx >= hw) continue;
					const p = (yy * hw + xx) * 4;
					s += (Math.abs(img[p] - SR[i]) + Math.abs(img[p + 1] - SG[i]) + Math.abs(img[p + 2] - SB[i])) / 3; n++;
					if (s > sLim) return Infinity;
				}
			}
			return n >= sVis ? s / n : Infinity;
		};
		// mask（任意）: 探す位置の印（(oy - ya) * (xb - xa) + (ox - xa)）。印の無い位置は当てない
		const findAll = async (img, xa, xb, ya, yb, mask) => {
			const sprite = SP.sprite, hits = [];
			for (let oy = ya; oy < yb; oy++) {
				await breathe();
				const row = (oy - ya) * (xb - xa) - xa;
				for (let ox = xa; ox < xb; ox++) {
					if (mask && !mask[row + ox]) continue;
					const m = fits(img, ox, oy);
					if (m > P.spriteMax) continue;
					const near = hits.find((h) => Math.abs(h.x - ox) < sprite.w && Math.abs(h.y - oy) < sprite.h);
					if (!near) hits.push({ x: ox, y: oy, m });
					else if (m < near.m) { near.x = ox; near.y = oy; near.m = m; }
				}
			}
			return hits;
		};
		// 探す場所を絞る: カーソルが乗った所は、ずらして合わせた相手の画と合わない。覚える段（learnFrom）と同じ区画の比べで
		// どの相手とも合わない区画と、合わせる相手の無い行（一覧の先頭・末尾）・下の端の行・右の端と余白の近くだけに印を付け、そこだけ形を当てる
		const searchMask = async (me, cands, xa, xb, ya, yb) => {
			const sprite = SP.sprite, mw = xb - xa, mh = yb - ya;
			if (mw <= 0 || mh <= 0) return null;
			const mask = new Uint8Array(mw * mh);
			const mark = (x0, x1, y0, y1) => {
				x0 = Math.max(xa, x0); x1 = Math.min(xb, x1); y0 = Math.max(ya, y0); y1 = Math.min(yb, y1);
				if (x1 > x0) for (let y = y0; y < y1; y++) mask.fill(1, (y - ya) * mw + x0 - xa, (y - ya) * mw + x1 - xa);
			};
			for (let y = 0; y + P.BH <= cH; y += P.BH) {
				await breathe();
				const av = cands.filter((c) => rowsOk(c, y, P.BH));
				if (!av.length) { mark(xa, xb, y - sprite.h, y + P.BH); continue; }
				for (let x0 = x0s; x0 + 6 <= xEnd; x0 += P.BW) if (!av.some((c) => cell(me, y, c.q.half, y - c.d, x0))) mark(x0 - sprite.w, x0 + P.BW, y - sprite.h, y + P.BH);
			}
			if (cH % P.BH) mark(xa, xb, cH - (cH % P.BH) - sprite.h, yb);
			mark(xEnd - P.BW - sprite.w, xb, ya, yb);
			if (C.hasMargin) mark(xLimit - sprite.w, xb, ya, yb);
			return mask;
		};
		const findAsync = async (list, pred) => { for (const c of list) if (await pred(c)) return c; return undefined; };
		// 形で探して、置き換えの相手を選ぶ。戻り値 { searchAll, searched, manyHits, fallback, fixes: [{ h, X0, X1, Y0, Y1, c, why, left }] }（c が相手、無ければ left）。
		// sourcesFor（任意）: (hits) => [相手の集まりの外の相手を返す関数, …]（スクロールの途中の取り直し・選んだ画そのもの）。無い（Worker）で相手が
		// 見つからない当たりがあれば、fallback にして主のスレッドで回し直す
		const spriteFix = async (me, cands, sourcesFor) => {
			const sprite = SP.sprite;
			// 行の右端にかかるカーソルも探す。右へ抜けた所は余白のほうで塗る
			const xa = Math.max(0, C.xStart - (sprite.w >> 1)), xb = Math.max(xEnd - (sprite.w >> 1), C.hasMargin ? xLimit : 0), ya = -(sprite.h >> 1), yb = cH - (sprite.h >> 1);
			const mask = await searchMask(me, cands, xa, xb, ya, yb);
			const r = { searchAll: Math.max(0, (xb - xa) * (yb - ya)), searched: mask ? mask.reduce((s, v) => s + v, 0) : 0, manyHits: false, fallback: false, fixes: [] };
			const hits = await findAll(me, xa, xb, ya, yb, mask);
			if (!hits.length) return r;
			// カーソルは1枚に1つ。何か所にも当たるなら、覚えた形はカーソルではない（一覧の縦線・背景の帯など）。置き換えない
			if (hits.length > P.maxHits) { r.manyHits = true; return r; }
			let sources = null;
			// 3. カーソルのまわりまで自分と合い（位置が確か）、その場所にカーソルが写っていない相手の画素で、カーソルの所だけを置き換える
			for (const h of hits) {
				const X0 = Math.max(0, h.x - P.pad), X1 = Math.min(xLimit, h.x + sprite.w + P.pad), Y0 = Math.max(0, h.y - P.pad), Y1 = Math.min(cH, h.y + sprite.h + P.pad);
				if (X1 <= X0) continue;
				const RY0 = Math.max(0, Y0 - P.ring), RY1 = Math.min(cH, Y1 + P.ring), RX0 = Math.max(0, X0 - P.ring), RX1 = Math.min(xEnd, xLimit, X1 + P.ring);
				const good = async (c) => {
					if (!rowsOk(c, RY0, RY1 - RY0)) { why.rows++; return false; }
					if (!sure(me, c)) { why.far.push(c.d); return false; }
					let s = 0, n = 0, hot = 0;
					for (let y = RY0; y < RY1; y++) for (let x = RX0; x < RX1; x++) {
						if (y >= Y0 && y < Y1 && x >= X0 && x < X1) continue;
						const p = (y * hw + x) * 4, r2 = ((y - c.d) * hw + x) * 4, q = c.q.half;
						const v = (Math.abs(me[p] - q[r2]) + Math.abs(me[p + 1] - q[r2 + 1]) + Math.abs(me[p + 2] - q[r2 + 2])) / 3;
						s += v; n++; if (v > P.hot) hot++;
					}
					// 形がはっきり合う（まず間違いなくカーソル）ときは、動いている画の圧縮の崩れを見込んで少しゆるめる
					const loose = h.m < P.spriteSure ? 1.6 : 1;
					if (!n || s / n > P.ringMean * loose || hot / n > P.ringHot * loose * loose) { why.ring.push([c.d, +(s / n).toFixed(1), +(hot / n).toFixed(3)]); return false; }
					if ((await findAll(c.q.half, Math.max(0, X0 - sprite.w), Math.min(hw - 1, X1), Math.max(0, Y0 - c.d - sprite.h), Math.min(cH, Y1 - c.d))).length) { why.sprite.push(c.d); return false; }
					return true;
				};
				const why = { rows: 0, far: [], ring: [], sprite: [] };
				let c = await findAsync(cands, good);
				if (!c) {
					if (!sourcesFor) { r.fallback = true; return r; }
					if (!sources) sources = sourcesFor(hits);
					for (const src of sources) { c = await findAsync(await src(), good); if (c) break; }
				}
				r.fixes.push({ h, X0, X1, Y0, Y1, c: c || null, why, left: !c });
			}
			return r;
		};
		return { pool, posAt, align, locate, sure, cell, rowsOk, candsOf0, learnFrom, uncovered, setSprite, spriteFix };
	}
	// Worker の中身（上の部品の文字列と、この関数の文字列から Blob を作る。外の変数を読まない）。メッセージ: init（設定と相手の集まりを渡す）・
	// learn（画の半分の幅の画素 me と時刻 t → 相手とのずれ・覚える段の結果・一覧の端）・sprite-set（覚えた形）・sprite（me → 形で探した結果）
	function pointerWorkerMain() {
		let core = null;
		const stat = { alignCut: 0, cellCut: 0 };
		const pack = (cands) => cands.map((c) => ({ qi: c.q.qi, d: c.d, dt: c.dt, sure: c.sure }));
		self.onmessage = async (e) => {
			const m = e.data;
			stat.alignCut = 0; stat.cellCut = 0;
			try {
				if (m.op === 'init') {
					m.cfg.pool.forEach((q, i) => { q.qi = i; });
					core = makePointerCore(m.cfg, async () => {}, stat);
					self.postMessage({ id: m.id, ok: true });
					return;
				}
				if (m.op === 'sprite-set') { core.setSprite(m.sprite); self.postMessage({ id: m.id, ok: true }); return; }
				if (m.op === 'learn') {
					const cs = await core.candsOf0(m.me, m.t);
					const out = { samples: [], lineFix: [], lineWait: [] };
					await core.learnFrom(m.me, m.t, cs, out, null);
					self.postMessage({ id: m.id, cands: pack(cs), out: { samples: out.samples, lineFix: out.lineFix.map((f) => ({ x0: f.x0, x1: f.x1, y0: f.y0, y1: f.y1, t: f.t, qi: f.qi, d: f.d })), lineWait: out.lineWait }, edges: core.uncovered(cs), stat: { alignCut: stat.alignCut, cellCut: stat.cellCut } });
					return;
				}
				if (m.op === 'sprite') {
					const cs = m.cands ? m.cands.map((c) => ({ q: core.pool[c.qi], d: c.d, dt: c.dt, sure: c.sure })) : await core.candsOf0(m.me, m.t);
					const r = await core.spriteFix(m.me, cs, null);
					self.postMessage({ id: m.id, r: { searchAll: r.searchAll, searched: r.searched, manyHits: r.manyHits, fallback: r.fallback, fixes: r.fixes.map((f) => ({ h: f.h, X0: f.X0, X1: f.X1, Y0: f.Y0, Y1: f.Y1, qi: f.c ? f.c.q.qi : -1, d: f.c ? f.c.d : 0, why: f.why, left: f.left })) }, stat: { alignCut: stat.alignCut, cellCut: stat.cellCut } });
					return;
				}
				throw new Error('op? ' + m.op);
			} catch (err) { self.postMessage({ id: m.id, err: String((err && err.stack) || err) }); }
		};
	}
	// 主のスレッドから Worker を n 本起こす。戻り値 { run(msg, transfer), all(msg), close() }（run は空いた Worker から順に仕事を取る）。作れない・初めの返事が来ないときは投げる
	async function startPointerWorkers(n, cfg) {
		const url = URL.createObjectURL(new Blob([makePointerCore.toString() + '\n(' + pointerWorkerMain.toString() + ')();'], { type: 'text/javascript' }));
		const ws = [], queue = [], pend = new Map();
		let id = 0, dead = null;
		const close = () => { for (const wk of ws) { try { wk.w.terminate(); } catch (e) { /* 閉じていても */ } } ws.length = 0; try { URL.revokeObjectURL(url); } catch (e) { /* 何もしない */ } };
		const fail = (err) => { dead = dead || err; for (const [, p] of pend) p.rej(err); pend.clear(); for (const j of queue) j.rej(err); queue.length = 0; };
		const send = (wk, msg, tr, res, rej) => { const k = ++id; pend.set(k, { res, rej, wk }); wk.w.postMessage(Object.assign({}, msg, { id: k }), tr || []); };
		const pump = () => {
			for (const wk of ws) {
				if (wk.busy || !queue.length) continue;
				const j = queue.shift();
				wk.busy = true;
				send(wk, j.msg, j.tr, (r) => { wk.busy = false; j.res(r); pump(); }, (e) => { wk.busy = false; j.rej(e); });
			}
		};
		try {
			for (let i = 0; i < n; i++) {
				const w = new Worker(url), wk = { w, busy: false };
				w.onmessage = (e) => { const p = pend.get(e.data.id); if (!p) return; pend.delete(e.data.id); if (e.data.err) p.rej(new Error(e.data.err)); else p.res(e.data); };
				w.onerror = (e) => fail(new Error('Worker: ' + (e && e.message)));
				ws.push(wk);
			}
			const all = (msg) => Promise.all(ws.map((wk) => new Promise((res, rej) => { if (dead) rej(dead); else send(wk, msg, null, res, rej); })));
			await all({ op: 'init', cfg });
			return {
				n,
				run: (msg, tr) => new Promise((res, rej) => { if (dead) { rej(dead); return; } queue.push({ msg, tr, res, rej }); pump(); }),
				all, close
			};
		} catch (e) { close(); throw e; }
	}
	async function removePointer(src, sel, track, signal) {
		const holder = { close: null }; // Worker を使っていれば、終わっても失敗しても閉じる
		try { return await removePointerRun(src, sel, track, signal, holder); } finally { if (holder.close) holder.close(); }
	}
	async function removePointerRun(src, sel, track, signal, holder) {
		const W = src.width, H = src.height, { headerEnd: hE, contentH: cH } = sel.header;
		const hw = Math.round(W / 2), P = POINTER;
		const times = sel.picks, stat = { sprite: null, samples: 0, frames: 0, cells: 0, boxes: [], leftCells: 0, pool: 0, extra: 0, bigLumps: 0, leftBoxes: [], margin: null, xStart: 0, manyHits: 0, searched: 0, searchAll: 0, lines: [], lineExtra: 0, lineSame: 0, candsMemo: 0, alignCut: 0, cellCut: 0 };
		const breathe = makeBreather(signal, P.sliceMs), rp0 = performance.now();
		// 中の小さな段の時間（ミリ秒）。drawAt・loadFile はほかの段の内訳
		const tm = stat.tm = { pool: 0, learn: 0, recheck: 0, learn2: 0, lines: 0, sprite: 0, margin: 0, encWait: 0, encTail: 0, drawAt: 0, loadFile: 0 };
		let tmAt = performance.now();
		const lap = (k) => { const n = performance.now(); tm[k] += n - tmAt; tmAt = n; };
		const timedDraw = async (t, ctx) => { const a = performance.now(); try { await src.drawAt(t, ctx, W, H, signal); } finally { tm.drawAt += performance.now() - a; } };
		// DMM版の横画面の切り出し（kind に landscape: が入る）だけ、一覧の左の動かない所を探す範囲から外す（縦画面は今のまま）
		const landscape = /landscape:/.test(src.kind || '');
		const known = track.filter((f) => f.pos != null).sort((a, b) => a.t - b.t);
		if (!known.length) return stat;
		const interp = (t) => { let a = known[0], b = known[known.length - 1]; for (const f of known) { if (f.t <= t) a = f; if (f.t >= t) { b = f; break; } } return b.t > a.t ? a.pos + (b.pos - a.pos) * (t - a.t) / (b.t - a.t) : a.pos; };
		// 比べる相手の集まり: 止まっている画を先に、位置が離れたものを選ぶ。足りない所を動いている画で埋める
		const pool = [];
		const far = (f, gap) => pool.every((q) => Math.abs(q.pos - f.pos) >= gap);
		for (const f of known) if (f.still && far(f, P.sep)) pool.push({ t: f.t, pos: f.pos, still: true });
		for (const f of known) if (!f.still && far(f, P.sep)) pool.push({ t: f.t, pos: f.pos, still: false });
		pool.sort((a, b) => (b.still - a.still));
		pool.length = Math.min(pool.length, P.poolMax);
		pool.sort((a, b) => a.t - b.t);
		const draw = document.createElement('canvas'); draw.width = W; draw.height = H;
		const dx = draw.getContext('2d', { willReadFrequently: true });
		const half = document.createElement('canvas'); half.width = hw; half.height = cH;
		const hx = half.getContext('2d', { willReadFrequently: true });
		const extraCanvas = document.createElement('canvas'); extraCanvas.width = W; extraCanvas.height = H;
		const dx2d = extraCanvas.getContext('2d', { willReadFrequently: true });
		const halfOf = (c) => { hx.drawImage(c, 0, hE, W, cH, 0, 0, hw, cH); return hx.getImageData(0, 0, hw, cH).data; };
		for (const q of pool) {
			await timedDraw(q.t, dx);
			q.band = document.createElement('canvas'); q.band.width = W; q.band.height = cH;
			q.band.getContext('2d').drawImage(draw, 0, hE, W, cH, 0, 0, W, cH);
			q.half = halfOf(draw);
		}
		stat.pool = pool.length;
		// 行の右の余白。測れないとき（相手が足りない・中身が右端まである）は null で、余白は直さない
		let margin = null;
		const mStart = findMarginStart(pool.map((q) => q.half), hw, cH);
		if (mStart != null) {
			const mX = Math.ceil(mStart * W / hw), mW = W - mX;
			const frames = pool.map((q) => q.band.getContext('2d', { willReadFrequently: true }).getImageData(mX, 0, mW, cH).data);
			const bg = marginBackground(frames, mW, cH);
			margin = { mX, mW, cH, bg, thumb: findThumb(frames, bg, mW, cH), start: mStart };
			// 横画面: 余白の左の、中身が動く列との境（SCROLLBAR.pad の分）の細い帯。録画の始めにスクロールバーの上にあったカーソルの
			// 矢印の左の縁が、ここに縦の線として残る。帯の地は余白の左端の列（mX）の地をそのまま使う（溝は縦に一様）。
			// 帯に入れる列は、カーソルのいないフレームで地とほぼ同じ列だけ（つまみとその縁の列は、どのフレームでも地と違う行が多いので入れない）。
			// 塗るのは「地と違う行」だけで、きれいな行の画素は変えない
			if (landscape) {
				const sMax = Math.min(mX, Math.ceil((SCROLLBAR.pad + 2) * W / hw));
				const sf = pool.map((q) => q.band.getContext('2d', { willReadFrequently: true }).getImageData(mX - sMax, 0, sMax, cH).data);
				const dev = (f, cx, y) => {
					const p = (y * sMax + cx) * 4, k = y * mW * 3;
					return (Math.abs(sf[f][p] - bg[k]) + Math.abs(sf[f][p + 1] - bg[k + 1]) + Math.abs(sf[f][p + 2] - bg[k + 2])) / 3 > SCROLLBAR.diff;
				};
				let sw = 0;
				for (let cx = sMax - 1; cx >= 0; cx--) {
					let least = cH;
					for (let f = 0; f < sf.length; f++) { let n = 0; for (let y = 0; y < cH; y++) if (dev(f, cx, y)) n++; if (n < least) least = n; }
					if (least > cH * 0.03) break;
					sw++;
				}
				if (sw > 0) margin.strip = { x: mX - sw, w: sw };
			}
			stat.margin = { x: mX, thumb: margin.thumb ? [mX + margin.thumb.x0, mX + margin.thumb.x1 + 1] : null, len: margin.thumb ? margin.thumb.len : 0, frames: 0, cells: 0, boxes: [], rowCells: 0, rowSelf: 0, rowLeft: 0 };
			if (margin.strip) stat.margin.strip = [margin.strip.x, margin.strip.w];
		}
		lap('pool');
		const xLimit = margin ? margin.start : hw; // 上の消し方（別のフレームの画素で置き換える）はここより左だけ
		const xStart = landscape ? findContentStart(pool.map((q) => q.half), hw, cH) : 0; // ここより右だけ
		const x0s = Math.ceil(xStart / P.BW) * P.BW; // 区画の左端の始まり（縦画面は 0）
		stat.xStart = xStart;
		const xEnd = Math.floor(hw * 0.965); // 右端はスクロールバー（中身と一緒に動かない本来の絵）なので見ない
		// 画素の計算の部品。主のスレッドと Worker が同じ関数（makePointerCore）を使う。Worker は縦画面の取り込みだけ（横画面は分けられる計算が少ない）。
		// 作れない・途中で失敗したときは、同じ関数を主のスレッドで回す（答えは同じ）
		pool.forEach((q, i) => { q.qi = i; });
		const coreCfg = { P, W, hw, cH, xEnd, x0s, xStart, xLimit, hasMargin: !!margin, landscape, known, pool };
		const core = makePointerCore(coreCfg, breathe, stat);
		const { posAt, align, locate, sure, rowsOk } = core;
		const checkAbort = () => { if (signal && signal.aborted) throw Object.assign(new Error('取り消し'), { name: 'AbortError' }); };
		let PW = null;
		const spriteJobs = new Map();
		const dropWorkers = () => { if (PW) PW.close(); PW = null; spriteJobs.clear(); };
		holder.close = dropWorkers;
		if (!landscape && P.workers > 0 && pool.length && typeof Worker === 'function' && typeof Blob === 'function') {
			try {
				PW = await startPointerWorkers(P.workers, Object.assign({}, coreCfg, { known: known.map((f) => ({ t: f.t, pos: f.pos })), pool: pool.map((q) => ({ t: q.t, pos: q.pos, still: q.still, half: q.half })) }));
				stat.par = PW.n;
			} catch (e) { PW = null; }
		}
		const uniq = Array.from(new Set(sel.persons.flatMap((p) => p.files)));
		const timeOf = (file) => times[sel.files.indexOf(file)];
		const loadFile = async (file) => {
			const lf0 = performance.now();
			const img = await new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = rej; im.src = u; });
			dx.drawImage(img, 0, 0);
			tm.loadFile += performance.now() - lf0;
			const me = halfOf(draw);
			meFile.set(me, file);
			return me;
		};
		// 相手の集まりとのずれ（candsOf）の控え。同じ画（同じ file を読み直した画素・同じ配列）には同じ答えなので、覚える段・確かめ直し・
		// 置き換えの段で測り直さない。行の上を置き換えた画（halfOf(draw) を取り直した配列）は別の画として測る。控えるのは相手への参照とずれだけ
		const meFile = new WeakMap(), candsByFile = new Map(), candsByMe = new WeakMap();
		const candsOf = async (me, t) => {
			const f = meFile.get(me), memo = f ? candsByFile.get(f) : candsByMe.get(me);
			if (memo) { stat.candsMemo++; return memo; }
			const list = await candsOf0(me, t);
			if (f) candsByFile.set(f, list); else candsByMe.set(me, list);
			return list;
		};
		const candsOf0 = (me, t) => core.candsOf0(me, t);
		// 1. カーソルの形を、その動画の中から覚える。自分だけが違い、スクロール量の違う2枚が互いに合う（だから自分の側に何かが乗っている）小さな塊の、差のある画素の形
		const samples = [];
		// 止まっている画の間が離れていて比べる相手が足りないときに使う、スクロールの途中のフレーム（時間の近い順に extraMax 枚）
		// pick: 候補 [{ t, g }] から取り直す画を選ぶ関数（既定は時間の近い順に most 枚）
		const extrasFor = async (me, t, wantedRow, most = P.extraMax, pick = null) => {
			const myPos = posAt(t), wanted = [];
			for (let tt = 0; tt < src.duration - 0.02; tt += 1 / 30) {
				const g = interp(tt) - myPos;
				if (Math.abs(g) < P.minD || !wantedRow(g)) continue;
				if (wanted.every((w) => Math.abs(w.g - g) >= P.sepVote)) wanted.push({ t: tt, g });
			}
			if (pick) { const keep = pick(wanted); wanted.length = 0; wanted.push(...keep); }
			wanted.sort((u, v) => Math.abs(u.t - t) - Math.abs(v.t - t));
			wanted.length = Math.min(wanted.length, most);
			wanted.sort((u, v) => u.t - v.t);
			const list = [];
			for (const w of wanted) {
				await breathe();
				await timedDraw(w.t, dx2d);
				const qh = halfOf(extraCanvas);
				const { d, sure } = locate(me, qh, Math.round(w.g));
				if (d == null || !sure || Math.abs(d) < P.minD) continue;
				const band = document.createElement('canvas'); band.width = W; band.height = cH;
				band.getContext('2d').drawImage(extraCanvas, 0, hE, W, cH, 0, 0, W, cH);
				list.push({ q: { band, half: qh, t: w.t, still: false, pos: myPos + d }, d, dt: Math.abs(w.t - t), sure });
			}
			stat.extra += list.length;
			return list;
		};
		// 一覧の端（先頭・末尾）は1枚にしか写らず、スクロール量の違う相手が無い。一覧が止まっている間にカーソルが動いていれば、
		// 同じ位置の別の時刻の画が相手になる。止まっている時間の中から、自分と離れた時刻を lineSame 枚まで等間隔に
		const sameFor = async (me, t) => {
			const myPos = posAt(t), list0 = known.filter((f) => f.pos === myPos && Math.abs(f.t - t) >= P.sameGap);
			const list = [];
			for (let i = 0; i < Math.min(P.lineSame, list0.length); i++) {
				const f = list0[Math.floor((i + 0.5) * list0.length / Math.min(P.lineSame, list0.length))];
				await breathe();
				await timedDraw(f.t, dx2d);
				const qh = halfOf(extraCanvas);
				if (align(me, qh, 0, 2) !== 0) continue;
				const band = document.createElement('canvas'); band.width = W; band.height = cH;
				band.getContext('2d').drawImage(extraCanvas, 0, hE, W, cH, 0, 0, W, cH);
				list.push({ q: { band, half: qh, t: f.t, still: true, pos: myPos }, d: 0, dt: Math.abs(f.t - t), same: true });
			}
			stat.lineSame += list.length;
			return list;
		};
		// 行の上のカーソルを、覚える段で見つけた塊のまま置き換える。file ごとの [{ x0, x1, y0, y1, data }]（等倍の画の座標・帯の中の行）。
		// 相手が1枚しか合わず、2枚目で確かめられなかった差の大きい塊は lineWait に残し、あとでその行を写すスクロールの途中の画と、
		// 同じ位置の別の時刻の画を相手に足して確かめ直す
		const lineFix = new Map(), lineWait = new Map();
		// 行の上の置き換えの相手の画素（相手の帯の canvas から読む。取り直した相手は、使ったあとで帯を空にするので、見つけたらすぐ読む）
		const resolveLine = (e) => {
			if (e.data) return;
			const q = e.donor ? e.donor.q : pool[e.qi];
			e.data = q.band.getContext('2d', { willReadFrequently: true }).getImageData(e.x0, e.y0 - e.d, e.x1 - e.x0, e.y1 - e.y0);
			delete e.donor;
		};
		// 覚える段（部品の learnFrom）を、この画の結果の入れ物（samples は全体・行の上と確かめ直しの塊は画ごと）につないで回す
		const learnFrom = async (me, t, cands, file, only) => {
			const out = { samples, lineFix: lineFix.get(file) || [], lineWait: lineWait.get(file) || [] };
			await core.learnFrom(me, t, cands, out, only);
			for (const e of out.lineFix) resolveLine(e);
			if (out.lineFix.length) lineFix.set(file, out.lineFix);
			if (out.lineWait.length) lineWait.set(file, out.lineWait);
		};
		// 形で探す仕事を Worker に渡す（その画の行の上の置き換えが決まったあと）。主のスレッドは次の画を描く間に、Worker が探す
		let spriteSent = false;
		const dispatchSprite = async (file, sp) => {
			if (!PW || spriteJobs.has(file)) return;
			try {
				if (!spriteSent) { spriteSent = true; await PW.all({ op: 'sprite-set', sprite: { w: sp.w, h: sp.h, px: sp.px } }); }
				const t = timeOf(file), fixes = lineFix.get(file);
				let me = await loadFile(file);
				if (fixes) { for (const r of fixes) dx.putImageData(r.data, r.x0, hE + r.y0); me = halfOf(draw); }
				const memo = fixes ? null : candsByFile.get(file);
				const job = PW.run({ op: 'sprite', me, t, cands: memo ? memo.map((c) => ({ qi: c.q.qi, d: c.d, dt: c.dt, sure: c.sure })) : null }, [me.buffer]);
				job.catch(() => {});
				spriteJobs.set(file, job);
			} catch (e) { dropWorkers(); }
		};
		// いちばん多い大きさの塊を、カーソルの形とする（2回以上見えたものだけ）
		const pickSprite = () => {
			const groups = new Map();
			for (const m of samples) { const key = Math.round(m.w / 3) + 'x' + Math.round(m.h / 3); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(m); }
			let best = null, count = 0;
			for (const g of groups.values()) if (g.length > count) { count = g.length; best = g.reduce((u, v) => (v.px.length > u.px.length ? v : u)); }
			return count >= 2 ? { sprite: best, count } : { sprite: null, count };
		};
		// DMM版の横画面は、形を覚えて画全体を総当たりで探す所を飛ばす（下で形を使わない）。覚える段の区画の比べは、
		// 行の上のカーソルをその場で置き換えるために、横画面でも回す
		const edges = new Map();
		let learned = false;
		if (PW) {
			// 縦画面: 全部の画を Worker に配って（同時に進む）、画の順に組み直す。失敗したら主のスレッドで回す
			try {
				const jobs = [];
				for (const file of uniq) {
					const t = timeOf(file), me = await loadFile(file);
					const job = PW.run({ op: 'learn', me, t }, [me.buffer]);
					job.catch(() => {});
					jobs.push(job);
				}
				const rs = [];
				for (const job of jobs) { rs.push(await job); checkAbort(); }
				uniq.forEach((file, i) => {
					const r = rs[i], o = r.out;
					candsByFile.set(file, r.cands.map((c) => { const q = { q: pool[c.qi], d: c.d, dt: c.dt }; if (c.sure != null) q.sure = c.sure; return q; }));
					for (const m of o.samples) samples.push(m);
					for (const e of o.lineFix) resolveLine(e);
					if (o.lineFix.length) lineFix.set(file, o.lineFix);
					if (o.lineWait.length) lineWait.set(file, o.lineWait);
					if (r.edges.length) edges.set(file, r.edges);
					stat.cellCut += r.stat.cellCut; stat.alignCut += r.stat.alignCut;
				});
				learned = true;
			} catch (e) {
				if (e && e.name === 'AbortError') throw e;
				dropWorkers();
			}
		}
		if (!learned) for (const file of uniq) {
			const t = timeOf(file), me = await loadFile(file), cands = await candsOf(me, t);
			await learnFrom(me, t, cands, file);
			const e = core.uncovered(cands);
			if (e.length) edges.set(file, e);
		}
		lap('learn');
		// 確かめ直す: 相手が1枚しか合わなかった差の大きい塊（速いスクロールで、止まっている画の間が離れている）と、一覧の端の行。
		// 塊の行を写すスクロールの途中の画を lineExtra 枚まで、同じ位置の別の時刻の画を lineSame 枚まで、相手に足す（形は覚えない）
		// 縦画面で形が決まっているとき（このあとの段で形は変わらない）は、画の確かめ直しが終わるたびに1つ前の画の形探しを Worker に渡し、
		// 主のスレッドが次の画の確かめ直し（画を描く時間が大半）をする間に進める
		const earlySprite = PW ? pickSprite().sprite : null;
		let prevFile = null;
		for (const file of uniq) {
			if (earlySprite && prevFile) await dispatchSprite(prevFile, earlySprite);
			prevFile = file;
			const wait = lineWait.get(file) || [], edge = edges.get(file) || [];
			if (!wait.length && !edge.length) continue;
			const t = timeOf(file), me = await loadFile(file);
			// 取り直すのは、塊ごとに lineExtra 枚まで: 塊のまわりまで写し、1枚目の相手とスクロール量が sep 以上違う画（2枚目の相手になれる画）を、
			// 量が自分（0）とも1枚目の相手とも遠い順に、互いにも sep 以上離して（止まったままのカーソルは、量の小さい画では自分のカーソルがまわりの区画に重なる）
			const fits = (r, g) => r.ry0 - g >= 0 && r.ry1 - g <= cH && Math.abs(g - r.refD) >= P.sep;
			const pick = (list) => {
				const keep = [];
				for (const r of wait) {
					const mine = [], far = (g) => Math.min(Math.abs(g), Math.abs(g - r.refD));
					for (const w of list.filter((w) => fits(r, w.g)).sort((u, v) => far(v.g) - far(u.g))) if (mine.length < P.lineExtra && mine.every((k) => Math.abs(k.g - w.g) >= P.sep)) mine.push(w);
					for (const w of mine) if (!keep.includes(w)) keep.push(w);
				}
				return keep;
			};
			const extra = wait.length ? await extrasFor(me, t, (g) => wait.some((r) => fits(r, g)), P.lineExtra * wait.length, pick) : [];
			const same = await sameFor(me, t);
			stat.lineExtra += extra.length;
			if (extra.length || same.length >= 2) await learnFrom(me, t, (await candsOf(me, t)).concat(extra, same), file, wait.concat(edge));
			for (const c of extra.concat(same)) { c.q.band.width = c.q.band.height = 0; }
		}
		if (earlySprite && prevFile) await dispatchSprite(prevFile, earlySprite);
		lap('recheck');
		// 余白の塊からも覚える（スクロールバーを引っ張る間、カーソルは行の上に来ない）。塊が余白の左端で切れているものは形が欠けているので使わない
		if (!landscape && !pickSprite().sprite && margin) {
			for (const file of uniq) {
				const t = timeOf(file), me = await loadFile(file);
				for (const b of findMarginBlobs(dx.getImageData(margin.mX, hE, margin.mW, cH).data, margin)) {
					if (b.x0 === 0) continue;
					const seen = new Map();
					for (const [x, y] of b.pts) { const hx0 = Math.floor((margin.mX + x) * hw / W); seen.set(y * hw + hx0, [hx0, y]); }
					const px = Array.from(seen.values());
					if (px.length < P.spriteMinPx) continue;
					const mx = Math.min(...px.map((q) => q[0])), my = Math.min(...px.map((q) => q[1]));
					samples.push({ t, w: Math.max(...px.map((q) => q[0])) - mx + 1, h: Math.max(...px.map((q) => q[1])) - my + 1, x: mx, y: my, px: px.map(([x, y]) => { const p = (y * hw + x) * 4; return [x - mx, y - my, me[p], me[p + 1], me[p + 2]]; }) });
				}
			}
		}
		if (!landscape && !pickSprite().sprite) {
			// 止まっている画だけでは覚えられなかった（ホイールを大きく回した）: スクロールの途中のフレームも相手にして、もう一度
			for (const file of uniq.slice(0, P.learnMax)) {
				const t = timeOf(file), me = await loadFile(file);
				const extra = await extrasFor(me, t, () => true);
				await learnFrom(me, t, (await candsOf(me, t)).concat(extra), file);
				for (const c of extra) { c.q.band.width = c.q.band.height = 0; }
				if (pickSprite().sprite) break;
			}
		}
		lap('learn2');
		const { sprite, count } = landscape ? { sprite: null, count: 0 } : pickSprite();
		stat.samples = samples.length; stat.sprite = sprite ? { w: sprite.w, h: sprite.h, px: sprite.px.length, seen: count } : null;
		const out = new Map();
		// 余白の左端で切れた塊の、行の上の部分。まわりが合い、その場所の余白にカーソルが無い相手の画素で置き換える
		const donorHasBlob = (q, ya, yb) => {
			if (!q.mBlobs) q.mBlobs = findMarginBlobs(q.band.getContext('2d', { willReadFrequently: true }).getImageData(margin.mX, 0, margin.mW, cH).data, margin);
			return q.mBlobs.some((b) => b.y0 < yb && b.y1 >= ya);
		};
		const fixStraddle = async (b, t, me) => {
			const S = SCROLLBAR, X1 = xLimit, X0 = Math.max(0, X1 - S.reach), Y0 = Math.max(0, b.y0 - S.up), Y1 = Math.min(cH, b.y1 + 1 + S.down);
			const RY0 = Math.max(0, Y0 - P.ring), RY1 = Math.min(cH, Y1 + P.ring), RX0 = Math.max(0, X0 - P.ring);
			const good = (c) => {
				if (!rowsOk(c, Y0, Y1 - Y0) || !sure(me, c)) return false;
				let s = 0, n = 0, hot = 0;
				for (let y = RY0; y < RY1; y++) for (let x = RX0; x < X1; x++) {
					if ((y >= Y0 && y < Y1 && x >= X0) || y - c.d < 0 || y - c.d >= cH) continue;
					const p = (y * hw + x) * 4, r = ((y - c.d) * hw + x) * 4, q = c.q.half;
					const v = (Math.abs(me[p] - q[r]) + Math.abs(me[p + 1] - q[r + 1]) + Math.abs(me[p + 2] - q[r + 2])) / 3;
					s += v; n++; if (v > P.hot) hot++;
				}
				return n > 0 && s / n <= P.ringMean * 1.6 && hot / n <= P.ringHot * 2.56 && !donorHasBlob(c.q, Y0 - c.d, Y1 - c.d);
			};
			let c = (await candsOf(me, t)).find(good);
			if (!c) c = (await extrasFor(me, t, (g) => Y0 - g >= 0 && Y1 - g <= cH)).find(good);
			if (!c) {
				// 相手が無い（一覧の先頭と末尾は1枚にしか写らない）: 行は等間隔で右端に文字が無いので、同じ画の中の別の行の右端を写す。まわりがはっきり合う所だけ。
				// 写す幅はカーソルの所まで（右から続けて違う列）。中身に届く前に止まるので、文字は写らない
				const xa = Math.max(0, X1 - S.selfReach), rowsDiff = (o, y0, y1, xs, xe) => {
					let sum = 0, n = 0, hot = 0;
					for (let y = y0; y < y1; y++) for (let x = xs; x < xe; x++) {
						const p = (y * hw + x) * 4, r = ((y - o) * hw + x) * 4;
						const v = (Math.abs(me[p] - me[r]) + Math.abs(me[p + 1] - me[r + 1]) + Math.abs(me[p + 2] - me[r + 2])) / 3;
						sum += v; n++; if (v > P.hot) hot++;
					}
					return { sum, n, hot };
				};
				let best = null;
				for (const o of Array.from({ length: S.selfMax - S.selfMin + 1 }, (_, i) => S.selfMin + i).flatMap((v) => [v, -v])) {
					// 写す元はカーソルの塊と重ならない。まわりは上下の行
					if (Y0 - o < 0 || Y1 - o > cH || (Y0 - o < Y1 + S.up && Y1 - o > Y0 - S.up)) continue;
					const u = RY0 - o >= 0 && Y0 > RY0 ? rowsDiff(o, RY0, Y0, xa, X1) : { sum: 0, n: 0, hot: 0 }, v = RY1 - o <= cH && RY1 > Y1 ? rowsDiff(o, Y1, RY1, xa, X1) : { sum: 0, n: 0, hot: 0 };
					const n = u.n + v.n, m = (u.sum + v.sum) / n;
					if (!n || m > P.ringMean || (u.hot + v.hot) / n > P.ringHot) continue;
					if (!best || m < best.m) best = { o, m };
				}
				if (!best) { stat.margin.rowLeft++; return false; }
				let xl = X1;
				for (let x = X1 - 1; x >= xa; x--) { if (!rowsDiff(best.o, Y0, Y1, x, x + 1).hot && !rowsDiff(best.o, Y0, Y1, Math.max(xa, x - 1), x).hot) break; xl = x; }
				if (xl < X1) {
					const sx = Math.round(Math.max(0, xl - 1) * W / hw), sw = margin.mX - sx;
					dx.drawImage(draw, sx, hE + Y0 - best.o, sw, Y1 - Y0, sx, hE + Y0, sw, Y1 - Y0);
				}
				stat.margin.rowSelf++;
				return true;
			}
			const sx = Math.round(X0 * W / hw), sw = margin.mX - sx;
			dx.drawImage(c.q.band, sx, Y0 - c.d, sw, Y1 - Y0, sx, hE + Y0, sw, Y1 - Y0);
			stat.margin.rowCells++;
			return true;
		};
		let fixBySprite = null;
		if (sprite) {
			core.setSprite(sprite);
			// 早く渡せなかった画（形が確かめ直しのあとで決まった）も、ここで Worker に渡す。final の段で順に受け取る
			if (PW) for (const file of uniq) await dispatchSprite(file, sprite);
			// 選んだ画どうしのずれは選ぶ側で測ってある（速く動いている間の画でも確か）。最後の手段として、選んだ画そのものも相手にする
			const posG = [0];
			for (let i = 0; i < sel.seams.length; i++) posG.push(posG[i] + (sel.seams[i].overlap != null ? cH - sel.seams[i].overlap : cH));
			let pickPool = null;
			const pickDonors = async (i) => {
				if (!pickPool) {
					pickPool = [];
					for (let j = 0; j < sel.files.length; j++) {
						const img = await new Promise((res, rej) => { const u = URL.createObjectURL(sel.files[j]), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = rej; im.src = u; });
						dx2d.drawImage(img, 0, 0);
						const band = document.createElement('canvas'); band.width = W; band.height = cH;
						band.getContext('2d').drawImage(extraCanvas, 0, hE, W, cH, 0, 0, W, cH);
						pickPool.push({ band, half: halfOf(extraCanvas), t: times[j], still: false, j });
					}
				}
				return pickPool.filter((q) => q.j !== i && Math.abs(posG[q.j] - posG[i]) >= P.minD).map((q) => ({ q, d: posG[q.j] - posG[i], dt: Math.abs(q.t - times[i]) })).sort((u, v) => u.dt - v.dt);
			};
			// 形で探した結果（部品の spriteFix の戻り）を、画に当てて数える。置き換えの相手の画素は、相手の帯（相手の集まり・取り直し・選んだ画）から写す
			const applySprite = (t, r) => {
				stat.searchAll += r.searchAll; stat.searched += r.searched;
				if (r.stat) { stat.cellCut += r.stat.cellCut; stat.alignCut += r.stat.alignCut; }
				if (r.manyHits) { stat.manyHits++; return 0; }
				let done = 0;
				for (const f of r.fixes) {
					if (f.left) { stat.leftCells++; stat.leftBoxes.push([+t.toFixed(2), f.h.x, f.h.y, +f.h.m.toFixed(1), f.why]); continue; }
					const c = f.c || { q: pool[f.qi], d: f.d };
					const sx = Math.round(f.X0 * W / hw), sw = Math.round(f.X1 * W / hw) - sx;
					dx.drawImage(c.q.band, sx, f.Y0 - c.d, sw, f.Y1 - f.Y0, sx, hE + f.Y0, sw, f.Y1 - f.Y0);
					stat.cells++; done++;
					stat.boxes.push({ t: +t.toFixed(2), x: [sx, sx + sw], y: [f.Y0, f.Y1], m: +f.h.m.toFixed(1), from: +c.q.t.toFixed(2) });
				}
				return done;
			};
			fixBySprite = async (file, t, me) => {
				const job = spriteJobs.get(file);
				if (job) {
					spriteJobs.delete(file);
					let r = null;
					try { r = await job; checkAbort(); } catch (e) { if (e && e.name === 'AbortError') throw e; r = null; }
					if (r && !r.r.fallback) return applySprite(t, Object.assign({}, r.r, { stat: r.stat }));
					// Worker で相手が見つからない当たりがあった（取り直し・選んだ画まで探す）・Worker が失敗した: この画だけ主のスレッドで回す
				}
				const cands = await candsOf(me, t);
				// 相手の集まりの外の相手: スクロールの途中の取り直し → 選んだ画そのもの（順に。前で見つかれば次は読まない）
				return applySprite(t, await core.spriteFix(me, cands, (hits) => {
					let extra = null;
					return [
						async () => extra || (extra = await extrasFor(me, t, (g) => hits.some((h) => h.y - P.pad - g >= 0 && h.y + sprite.h + P.pad - g <= cH))),
						() => pickDonors(sel.files.indexOf(file))
					];
				}));
			};
		}
		const encoding = [], encodeAll = [], ENCODE_MAX = 2;   // 書き出し（PNG）の待ちと、同時に待つ枚数の上限
		for (const file of uniq) {
			const t = timeOf(file);
			let me = await loadFile(file), done = 0;
			// 0. 行の上のカーソル: 覚える段で、自分だけが違い、スクロール量の違う2枚が互いに合う塊を見つけた所は、その相手の画素で置き換える
			lap('lines');
			const fixes = lineFix.get(file);
			if (fixes) {
				for (const r of fixes) {
					dx.putImageData(r.data, r.x0, hE + r.y0);
					stat.lines.push({ t: +t.toFixed(2), x: [r.x0, r.x1], y: [r.y0, r.y1], from: +r.t.toFixed(2) });
				}
				done += fixes.length;
				me = halfOf(draw);
			}
			lap('lines');
			if (fixBySprite) done += await fixBySprite(file, t, me);
			lap('sprite');
			// 4. 行の右の余白のカーソル
			if (margin) {
				const d = dx.getImageData(margin.mX, hE, margin.mW, cH).data;
				const blobs = findMarginBlobs(d, margin);
				for (const b of blobs) {
					if (b.x0 <= 1) await fixStraddle(b, t, me);
					const box = paintMarginBlob(dx, d, b, margin, margin.mX, hE);
					stat.margin.cells++; done++;
					stat.margin.boxes.push({ t: +t.toFixed(2), x: box.x, y: box.y, px: b.pts.length });
				}
				if (blobs.length) stat.margin.frames++;
				// DMM版の横画面: 余白（一覧の右の、中身と一緒に動かない所。スクロールバーの溝とゲームの背景）は、全部を余白の地
				// （同じ場所の多数のフレームの中央値）で塗る。拡大したパネルではカーソルがつまみより大きく、つまみを引っ張る間はカーソルが
				// つまみに乗ったまま動くので、つまみの色がカーソルの色になり、カーソルとつまみが1つの縦長の塊になって大きさの上限で外れ、
				// カーソルが残る。余白には読む中身が無いので、つまみごと塗る（縦画面は塊ごとに塗る）
				if (landscape) {
					if (margin.strip) await paintStripRemnants(dx, margin, hE, cH);
					if (!margin.bgImage) {
						margin.bgImage = dx.createImageData(margin.mW, cH);
						for (let i = 0, k = 0, q = 0; i < margin.mW * cH; i++, k += 3, q += 4) { margin.bgImage.data[q] = margin.bg[k]; margin.bgImage.data[q + 1] = margin.bg[k + 1]; margin.bgImage.data[q + 2] = margin.bg[k + 2]; margin.bgImage.data[q + 3] = 255; }
					}
					dx.putImageData(margin.bgImage, margin.mX, hE);
					stat.margin.whole = (stat.margin.whole || 0) + 1; done++;
				}
			}
			lap('margin');
			if (done) {
				stat.frames++;
				// 書き出し（PNG）を待たずに次の画へ。toBlob は頼んだ時点の画を写すので、draw に次の画を描いても出る File は変わらない。
				// 同時に待つのは ENCODE_MAX 枚まで。out は最後にまとめて入れる（ループの中では使わない）
				while (encoding.length >= ENCODE_MAX) await encoding.shift();
				lap('encWait');
				const name = file.name.replace(/\.[a-z]+$/, '.png');
				const pr = new Promise((res) => draw.toBlob(res, 'image/png')).then((blob) => { out.set(file, new File([blob], name, { type: 'image/png' })); });
				encoding.push(pr);
				encodeAll.push(pr);
			}
		}
		lap('lines');
		dropWorkers();
		await Promise.all(encodeAll);
		lap('encTail');
		for (const q of pool) { q.band.width = q.band.height = 0; q.half = null; }
		extraCanvas.width = extraCanvas.height = 0; draw.width = draw.height = 0; half.width = half.height = 0;
		for (const p of sel.persons) p.files = p.files.map((f) => out.get(f) || f);
		devLog('[動画] カーソル: ' + Math.round(performance.now() - rp0) + 'ms・形 ' + (stat.sprite ? stat.sprite.w + 'x' + stat.sprite.h + '（' + stat.sprite.seen + '回）' : 'なし')
			+ '・行の上 ' + stat.lines.length + (stat.lineExtra ? '（足した相手 ' + stat.lineExtra + '）' : '') + '・置き換え ' + stat.cells + '・残し ' + stat.leftCells + '・余白 ' + (stat.margin ? stat.margin.cells + (stat.margin.whole ? '（全体を塗った画 ' + stat.margin.whole + '）' : '') : '—') + '・直した画 ' + stat.frames
			+ (landscape ? '・中身の左端 ' + stat.xStart + '・横画面は形を探さない' : '') + (stat.manyHits ? '・当たりが多く使わなかった画 ' + stat.manyHits : '')
			+ (stat.searchAll ? '・形を当てた位置 ' + Math.round(stat.searched * 100 / stat.searchAll) + '%' : ''));
		return stat;
	}

	/* ── 「カーソルを消す」を選んだときの重い直し ─────────────────────────
	 * removePointer が残す矢印（左の列・アイコンの所・置いたままの矢印）を、スクロールの量が違う別の時刻の画で直す。
	 * かけるのは選んだ人だけ（呼ぶ側が cursorMode.on を見る）。選んでいないときの画は、これを通らない。
	 *  1. 人ごとに、選んだ画の前後の画を 1/12 秒おきに読む（止まっている間の同じ画は捨てる）
	 *  2. 選んだ画ごとに、中身の位置が合う画を最大12枚（ずれの量が違うもの）
	 *  3. 合った画の過半と違う区画を中央値で埋める。画面に張り付いた塊（置いたままの矢印）も埋める
	 *  一覧の窓の上下の縁・左端・右端のつまみの列は中身と一緒に動かないので元のまま（直すと白い線やかけらが出る） */
	const DEEP = { span: 0.6, step: 1 / 12, poolMax: 110, sameStep: 6, sameDiff: 24, sameShare: 0.004, minDt: 0.08, near: 1.2, search: 150, costMax: 6, ratioMin: 1.4, maxShift: 0.85, maxBad: 0.025, bin: 28, candMax: 12, thr: 24, keepY: 0.04, keepL: 0.025, keepR: 0.06 };
	function median(a, m) {
		for (let i = 1; i < m; i++) { const v = a[i]; let j = i - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; }
		return m & 1 ? a[m >> 1] : (a[(m >> 1) - 1] + a[m >> 1]) >> 1;
	}
	// 帯の半分の大きさの灰色
	function grayHalf(data, W, cH) {
		const hw = W >> 1, hh = cH >> 1, g = new Float32Array(hw * hh);
		for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const p = ((y * 2) * W + x * 2) * 4; g[y * hw + x] = (data[p] + data[p + 1] + data[p + 2]) / 3; }
		return { g, hw, hh };
	}
	// 帯の半分の大きさの RGB（2×2 の平均。ぼけ・圧縮の揺れに強くする）
	function half3(data, W, cH) {
		const hw = W >> 1, hh = cH >> 1, a = new Float32Array(hw * hh * 3);
		for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
			const p = ((y * 2) * W + x * 2) * 4, q = p + W * 4, o = (y * hw + x) * 3;
			for (let c = 0; c < 3; c++) a[o + c] = (data[p + c] + data[p + 4 + c] + data[q + c] + data[q + 4 + c]) / 4;
		}
		return { a, hw, hh };
	}
	// 相手の行 y-dh が自分の行 y に当たるときの差（半分の画・x は [xa, xb)）
	function shiftCost(me, cd, dh, xa, xb) {
		const { hw, hh } = me;
		let s = 0, n = 0;
		const y0 = Math.max(0, dh), y1 = Math.min(hh, hh + dh);
		if (y1 - y0 < hh * 0.25) return Infinity;
		for (let y = y0; y < y1; y += 2) { const ro = y * hw, rc = (y - dh) * hw; for (let x = xa; x < xb; x += 2) { s += Math.abs(me.g[ro + x] - cd.g[rc + x]); n++; } }
		return s / n;
	}
	// 見込み d0（全画素）のまわり ±R（半画素）で合うずれ。ratio は次点との比（一覧は行が同じ間隔なので、はっきりした最小でなければ使わない）
	function alignShift(me, cd, d0, R, xa, xb) {
		let best = Infinity, bd = null;
		const c0 = Math.round(d0 / 2), cs = [];
		for (let dh = c0 - R; dh <= c0 + R; dh++) { const c = shiftCost(me, cd, dh, xa, xb); cs.push([dh, c]); if (c < best) { best = c; bd = dh; } }
		let second = Infinity;
		for (const [dh, c] of cs) if (Math.abs(dh - bd) > 8 && c < second) second = c;
		return { d: bd == null ? null : bd * 2, cost: best, ratio: second / Math.max(0.5, best) };
	}
	// 合わせの確かめ: 1行ずれた合わせでも平均の差は小さいので、8px の区画ごとに見て違う区画の割合を返す
	function badShare(me, cd, d, xa, xb) {
		const dh = Math.round(d / 2), hw = me.hw, hh = me.hh;
		let bad = 0, n = 0;
		for (let y0 = Math.max(0, dh); y0 + 8 <= Math.min(hh, hh + dh); y0 += 8) for (let x0 = xa; x0 + 8 <= xb; x0 += 8) {
			let s = 0;
			for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) s += Math.abs(me.g[y * hw + x] - cd.g[(y - dh) * hw + x]);
			if (s / 64 > 18) bad++;
			n++;
		}
		return n ? bad / n : 1;
	}
	// 全画素での ±1 行の合わせ直し
	function refineShift(me, cd, W, cH, d, xa, xb) {
		let best = Infinity, bd = d;
		for (const dd of [d - 1, d, d + 1]) {
			let s = 0, n = 0;
			for (let y = Math.max(0, dd); y < Math.min(cH, cH + dd); y += 3) { const ro = y * W * 4, rc = (y - dd) * W * 4; for (let x = xa; x < xb; x += 3) { const p = ro + x * 4, q = rc + x * 4; s += Math.abs(me[p] + me[p + 1] + me[p + 2] - cd[q] - cd[q + 1] - cd[q + 2]) / 3; n++; } }
			if (n && s / n < best) { best = s / n; bd = dd; }
		}
		return bd;
	}
	// 合った画の中央値で、自分だけが違う区画（8px）を埋めた帯を返す。差は半分の画で、相手を上下左右 1 ずらした中の
	// いちばん小さい差（ぼけ・1画素の合わせ損ねを差に数えない）
	async function medianRepair(me, meH, cands, W, cH, breathe) {
		const thr = DEEP.thr, BS = 8, cw = Math.ceil(W / BS), ch = Math.ceil(cH / BS);
		const n = cands.length, hw = meH.hw, hh = meH.hh;
		const cover = new Uint8Array(cw * ch), cellDiff = new Float32Array(cw * ch * Math.max(1, n)).fill(-1);
		for (let by = 0; by < ch; by++) {
			await breathe();
			for (let bx = 0; bx < cw; bx++) {
				const i = by * cw + bx;
				const y0 = by * 4, y1 = Math.min(hh, y0 + 4), x0 = bx * 4, x1 = Math.min(hw, x0 + 4);
				if (y1 <= y0 || x1 <= x0) continue;
				for (let k = 0; k < n; k++) {
					const c = cands[k], dh = c.d >> 1;
					if (y0 - dh - 1 < 0 || y1 - dh + 1 > hh) continue;
					let best = Infinity;
					for (let sy = -1; sy <= 1; sy++) for (let sx = -1; sx <= 1; sx++) {
						if (x0 + sx < 0 || x1 + sx > hw) continue;
						let s = 0, m = 0;
						for (let y = y0; y < y1; y++) { const ro = (y * hw) * 3, rc = ((y - dh + sy) * hw) * 3; for (let x = x0; x < x1; x++) { const p = ro + x * 3, q = rc + (x + sx) * 3; s += (Math.abs(meH.a[p] - c.h.a[q]) + Math.abs(meH.a[p + 1] - c.h.a[q + 1]) + Math.abs(meH.a[p + 2] - c.h.a[q + 2])) / 3; m++; } }
						if (s / m < best) best = s / m;
					}
					cellDiff[i * n + k] = best;
					cover[i]++;
				}
			}
		}
		const bigShare = (i, t) => { let big = 0, all = 0; for (let k = 0; k < n; k++) { const v = cellDiff[i * n + k]; if (v < 0) continue; all++; if (v > t) big++; } return all ? big / all : 0; };
		// 中身と一緒に動く列だけ（候補の過半と 6 以内で合う区画が 75% 以上の列）
		const colOk = new Uint8Array(cw);
		for (let bx = 0; bx < cw; bx++) {
			let all = 0, ok = 0;
			for (let by = 0; by < ch; by++) { const i = by * cw + bx; if (cover[i] < 3) continue; all++; if (bigShare(i, 6) <= 0.5) ok++; }
			colOk[bx] = all >= 8 && ok / all >= 0.75 ? 1 : 0;
		}
		// 疑わしい区画（覆う画が3枚以上で、過半と thr より違う）と、その隣で thr/2 より違う区画
		const sus = new Uint8Array(cw * ch), rep = new Uint8Array(cw * ch);
		for (let i = 0; i < cw * ch; i++) if (cover[i] >= 3 && colOk[i % cw] && bigShare(i, thr) > 0.5) sus[i] = 1;
		for (let by = 0; by < ch; by++) for (let bx = 0; bx < cw; bx++) {
			if (!sus[by * cw + bx]) continue;
			for (let yy = Math.max(0, by - 1); yy <= Math.min(ch - 1, by + 1); yy++) for (let xx = Math.max(0, bx - 1); xx <= Math.min(cw - 1, bx + 1); xx++) {
				const j = yy * cw + xx;
				if (cover[j] >= 3 && colOk[xx] && (sus[j] || bigShare(j, thr / 2) > 0.5)) rep[j] = 1;
			}
		}
		const out = new Uint8ClampedArray(me), vals = new Uint8Array(32);
		let cells = 0;
		for (let by = 0; by < ch; by++) for (let bx = 0; bx < cw; bx++) {
			if (!rep[by * cw + bx]) continue;
			await breathe();
			const y0 = by * BS, y1 = Math.min(cH, y0 + BS), x0 = bx * BS, x1 = Math.min(W, x0 + BS);
			const ks = cands.filter((c) => y0 - c.df >= 0 && y1 - c.df <= cH);
			if (ks.length < 3) continue;
			const tmp = new Uint8ClampedArray((y1 - y0) * (x1 - x0) * 3);
			let off = 0, agreeS = 0, agreeN = 0;
			for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
				for (let c3 = 0; c3 < 3; c3++) {
					let m = 0;
					for (const c of ks) vals[m++] = c.data[((y - c.df) * W + x) * 4 + c3];
					const md = median(vals, m);
					tmp[off++] = md;
					if (c3 === 1) { let a = 0; for (let j = 0; j < m; j++) if (Math.abs(vals[j] - md) <= Math.max(16, thr)) a++; agreeS += a / m; agreeN++; }
				}
			}
			// 画どうしが合わない区画（中身と一緒に動かない背景・つまみなど）は触らない
			if (agreeS / agreeN < 0.6) continue;
			off = 0;
			for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const p = (y * W + x) * 4; out[p] = tmp[off++]; out[p + 1] = tmp[off++]; out[p + 2] = tmp[off++]; }
			cells++;
		}
		return { out, cells };
	}
	// 画面に張り付いた塊（置いたままの矢印）: 中身に合わせた画とは違い、同じ画面の位置の画とは同じ画素。その塊を中身に合わせた中央値で埋める
	async function overlayFill(me, out, cands, W, cH, breathe) {
		const far = cands.filter((c) => Math.abs(c.df) >= 60);
		if (far.length < 3) return 0;
		const mask = new Uint8Array(W * cH);
		for (let y = 0; y < cH; y++) {
			const ks = far.filter((c) => y - c.df >= 0 && y - c.df < cH);
			const n = ks.length;
			if (n < 3) continue;
			await breathe();
			const needC = Math.ceil(n * 0.7), needS = Math.ceil(n * 0.5);
			for (let x = 0; x < W; x++) {
				const p = (y * W + x) * 4;
				let dc = 0, ds = 0;
				for (let k = 0; k < n; k++) {
					const c = ks[k], q = ((y - c.df) * W + x) * 4, d = c.data;
					if (Math.abs(me[p] - d[q]) + Math.abs(me[p + 1] - d[q + 1]) + Math.abs(me[p + 2] - d[q + 2]) > 90) dc++;
					if (Math.abs(me[p] - d[p]) + Math.abs(me[p + 1] - d[p + 1]) + Math.abs(me[p + 2] - d[p + 2]) < 60) ds++;
				}
				if (dc >= needC && ds >= needS) mask[y * W + x] = 1;
			}
		}
		const seen = new Uint8Array(W * cH), fill = new Uint8Array(W * cH);
		for (let i = 0; i < W * cH; i++) {
			if (!mask[i] || seen[i]) continue;
			const q = [i], comp = [];
			seen[i] = 1;
			let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
			while (q.length) {
				const j = q.pop(), x = j % W, y = (j / W) | 0;
				comp.push(j);
				if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
				for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) { if (xx < 0 || yy < 0 || xx >= W || yy >= cH) continue; const k = yy * W + xx; if (mask[k] && !seen[k]) { seen[k] = 1; q.push(k); } }
			}
			// 矢印の大きさの塊だけ（小さな画の揺れ・大きな動くものは外す）
			if (comp.length < 120 || comp.length > 6000 || x1 - x0 > 100 || y1 - y0 > 100) continue;
			for (const j of comp) { const x = j % W, y = (j / W) | 0; for (let yy = Math.max(0, y - 3); yy <= Math.min(cH - 1, y + 3); yy++) for (let xx = Math.max(0, x - 3); xx <= Math.min(W - 1, x + 3); xx++) fill[yy * W + xx] = 1; }
		}
		const v = new Uint8Array(32);
		let px = 0;
		for (let i = 0; i < W * cH; i++) {
			if (!fill[i]) continue;
			const x = i % W, y = (i / W) | 0;
			const ks = far.filter((c) => y - c.df >= 0 && y - c.df < cH);
			if (ks.length < 3) continue;
			const o = i * 4;
			for (let c3 = 0; c3 < 3; c3++) { let m = 0; for (const c of ks) v[m++] = c.data[((y - c.df) * W + x) * 4 + c3]; out[o + c3] = median(v, m); }
			px++;
		}
		return px;
	}
	/** removePointer の後にかける。sel の人ごとの画（files）を置き換える。onProgress(何人目, 0〜1) */
	async function removePointerDeep(src, sel, track, signal, onProgress) {
		const W = src.width, H = src.height, { headerEnd: hE, contentH: cH } = sel.header;
		const stat = { frames: 0, pool: 0, cands: 0, cells: 0, px: 0, ms: 0 };
		const known = track.filter((f) => f.pos != null).sort((a, b) => a.t - b.t);
		if (!known.length) return stat;
		const started = performance.now(), breathe = makeBreather(signal, POINTER.sliceMs);
		const posAt = (t) => { let a = known[0], b = known[known.length - 1]; for (const f of known) { if (f.t <= t) a = f; if (f.t >= t) { b = f; break; } } return b.t > a.t ? a.pos + (b.pos - a.pos) * (t - a.t) / (b.t - a.t) : a.pos; };
		const aborted = () => { if (signal && signal.aborted) throw Object.assign(new Error('取り消し'), { name: 'AbortError' }); };
		const draw = document.createElement('canvas'); draw.width = W; draw.height = H;
		const dx = draw.getContext('2d', { willReadFrequently: true });
		const band = new OffscreenCanvas(W, cH), bx = band.getContext('2d', { willReadFrequently: true });
		try {
			for (let pi = 0; pi < sel.persons.length; pi++) {
				const p = sel.persons[pi];
				if (!p.times || !p.times.length) continue;
				const report = (r) => { if (onProgress) onProgress(pi, r); };
				report(0);
				const tA = p.times[0] - DEEP.span, tB = p.times[p.times.length - 1] + DEEP.span;
				const t0 = Math.max(0, tA), t1 = Math.min(src.duration - 0.05, tB);
				const pool = [];
				let prev = null;
				for (let t = t0; t <= t1 && pool.length < DEEP.poolMax; t += DEEP.step) {
					aborted();
					await src.drawAt(t, dx, W, H, signal);
					const data = dx.getImageData(0, hE, W, cH).data;
					const gh = grayHalf(data, W, cH);
					report(0.5 * (t - t0) / Math.max(DEEP.step, t1 - t0));
					await breathe();
					if (prev) { // 前に残した画と同じなら捨てる（止まっている間の画）
						let big = 0, n = 0;
						for (let y = 0; y < gh.hh; y += DEEP.sameStep) for (let x = Math.floor(gh.hw * 0.2); x < gh.hw * 0.85; x += DEEP.sameStep) { if (Math.abs(gh.g[y * gh.hw + x] - prev.g[y * gh.hw + x]) > DEEP.sameDiff) big++; n++; }
						if (big / n < DEEP.sameShare) continue;
					}
					prev = gh;
					pool.push({ t, pos: posAt(t), data, gh, h: null });
				}
				stat.pool += pool.length;
				const files = p.files.slice();
				for (let fi = 0; fi < files.length; fi++) {
					aborted();
					report(0.5 + 0.5 * fi / files.length);
					const t = p.times[fi], pos = posAt(t);
					const full = await createImageBitmap(files[fi]);
					if (full.width !== W) { full.close(); continue; }
					bx.drawImage(full, 0, hE, W, cH, 0, 0, W, cH);
					const me = bx.getImageData(0, 0, W, cH).data;
					const meG = grayHalf(me, W, cH), meH = half3(me, W, cH);
					const xa = Math.floor(meG.hw * 0.22), xb = Math.floor(meG.hw * 0.85);
					const fit = [];
					for (const k of pool) {
						if (Math.abs(k.t - t) < DEEP.minDt || Math.abs(k.pos - pos) > cH * DEEP.near) continue;
						await breathe();
						const al = alignShift(meG, k.gh, k.pos - pos, DEEP.search, xa, xb);
						if (al.d == null || al.cost > DEEP.costMax || al.ratio < DEEP.ratioMin || Math.abs(al.d) > cH * DEEP.maxShift || badShare(meG, k.gh, al.d, xa, xb) > DEEP.maxBad) continue;
						fit.push({ al, k });
					}
					fit.sort((a, b) => a.al.cost - b.al.cost);
					// 中身のずれが違う画を選ぶ（置いたままの矢印は、ずれが違う画からしか消せない）
					const cands = [], bins = new Set();
					for (const { al, k } of fit) {
						if (cands.length >= DEEP.candMax) break;
						const b = Math.round(al.d / DEEP.bin);
						if (bins.has(b)) continue;
						bins.add(b);
						if (!k.h) k.h = half3(k.data, W, cH);
						cands.push({ d: al.d, df: refineShift(me, k.data, W, cH, al.d, xa * 2, xb * 2), data: k.data, h: k.h });
					}
					stat.cands += cands.length;
					const x = await medianRepair(me, meH, cands, W, cH, breathe);
					const px = await overlayFill(me, x.out, cands, W, cH, breathe);
					const mY = Math.round(cH * DEEP.keepY), mL = Math.round(W * DEEP.keepL), mR = Math.round(W * DEEP.keepR);
					for (let y = 0; y < cH; y++) {
						const ro = y * W * 4;
						if (y < mY || y >= cH - mY) { x.out.set(me.subarray(ro, ro + W * 4), ro); continue; }
						x.out.set(me.subarray(ro, ro + mL * 4), ro);
						x.out.set(me.subarray(ro + (W - mR) * 4, ro + W * 4), ro + (W - mR) * 4);
					}
					stat.cells += x.cells; stat.px += px;
					if (x.cells || px) {
						const c = new OffscreenCanvas(full.width, full.height), cx = c.getContext('2d');
						cx.drawImage(full, 0, 0);
						cx.putImageData(new ImageData(x.out, W, cH), 0, hE);
						const blob = await c.convertToBlob({ type: 'image/png' });
						files[fi] = new File([blob], p.files[fi].name.replace(/\.[a-z]+$/, '.png'), { type: 'image/png' });
						stat.frames++;
					}
					full.close();
				}
				p.files = files;
				report(1);
			}
		} finally { draw.width = draw.height = 0; }
		stat.ms = Math.round(performance.now() - started);
		devLog('[動画] カーソルを消す（追加）: ' + stat.ms + 'ms・読んだ画 ' + stat.pool + '・合わせた画 ' + stat.cands + '・直した区画 ' + stat.cells + '・張り付いた矢印の画素 ' + stat.px + '・直した画 ' + stat.frames);
		return stat;
	}

	/* ── 「カーソルを消す」の切り替え ───────────────────────────────
	 * 親A・親B・本育成結果で1つの状態を共有し、ページを開き直すと解除する（保存しない）。
	 * 呼ぶ側（ページと js/skill-result.js）は、取り込みの画面の行（？の左）に html()、行のすぐ下に noteHtml() を置き、
	 * 取り込みの組み立てのときに on() を見て removePointerDeep をかける。見えるのは動画のときだけ（下の CSS） */
	let cursorOn = false;
	const CURSOR_SVG = (on) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (on ? '2.6' : '2.4') + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/>' + (on ? '<path d="m8 12 3 3 5-6"/>' : '') + '</svg>';
	const attr = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const CURSOR_CSS = [
		// 見た目は「静止画｜動画」と同じ作り。高さ 30px・押せる高さは ::after で 44px
		'.cursor-mode-btn{position:relative;display:none;align-items:center;gap:5px;height:30px;padding:0 8px;flex:none;border:1px solid var(--uma-border-strong);border-radius:var(--uma-r-tool);background:var(--uma-surface);color:var(--uma-text-heading);font:inherit;font-size:12px;font-weight:700;line-height:1;white-space:nowrap;cursor:pointer}',
		'.cursor-mode-btn::after{content:"";position:absolute;left:0;right:0;top:-7px;bottom:-7px}',
		'.cursor-mode-btn[aria-pressed="true"]{background:var(--uma-surface-inverse);color:var(--uma-text-inverse);border-color:var(--uma-surface-inverse)}',
		'.cursor-mode-btn svg{width:13px;height:13px;flex:none}',
		'.cursor-mode-note{display:none;margin:-2px 0 8px;font-size:11px;line-height:1.5;color:var(--uma-text-muted);text-align:right}',
		'body[data-upload-mode="video"] .cursor-mode-btn{display:inline-flex}',
		'body[data-upload-mode="video"] .cursor-mode-note{display:block}',
		'@media (max-width:429px){.cursor-mode-btn{padding:0 6px;font-size:11px;gap:3px}.cursor-mode-btn svg{width:12px;height:12px}}'
	].join('\n');
	function injectCursorStyle() {
		if (document.getElementById('cursor-mode-style')) return;
		const s = document.createElement('style');
		s.id = 'cursor-mode-style';
		s.textContent = CURSOR_CSS;
		document.head.appendChild(s);
	}
	const noteEl = (text) => { const p = document.createElement('p'); p.className = 'cursor-mode-note'; p.textContent = text; return p; };
	// 画面にある全部のボタンと注意書きを今の状態にする（注意書きは選んでいる間だけ作る）
	function syncCursorMode() {
		document.querySelectorAll('.cursor-mode-btn').forEach((b) => {
			b.setAttribute('aria-pressed', String(cursorOn));
			b.querySelector('svg').outerHTML = CURSOR_SVG(cursorOn);
			const row = b.parentElement, next = row.nextElementSibling, has = !!next && next.classList.contains('cursor-mode-note');
			if (cursorOn && !has) row.after(noteEl(b.getAttribute('data-note')));
			else if (!cursorOn && has) next.remove();
		});
	}
	function setCursorMode(on) { cursorOn = !!on; syncCursorMode(); }
	const cursorMode = {
		on: () => cursorOn,
		set: setCursorMode,
		html: (label, note) => { injectCursorStyle(); return '<button type="button" class="cursor-mode-btn" aria-pressed="' + cursorOn + '" data-note="' + attr(note) + '">' + CURSOR_SVG(cursorOn) + '<span>' + attr(label) + '</span></button>'; },
		noteHtml: (note) => cursorOn ? '<p class="cursor-mode-note">' + attr(note) + '</p>' : ''
	};
	if (typeof document !== 'undefined' && document.addEventListener) {
		document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.cursor-mode-btn')) setCursorMode(!cursorOn); });
	}

	/* ── 断片化なしの MP4 にする（avc1。B フレームなし。時刻は届いたとおりの可変） ───────────────── */
	const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
	const u16 = (n) => [(n >>> 8) & 255, n & 255];
	const str = (s) => Array.from(s, (c) => c.charCodeAt(0));
	const zeros = (n) => new Array(n).fill(0);
	function box(type, ...parts) {
		const bodies = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
		const len = 8 + bodies.reduce((s, b) => s + b.length, 0);
		const out = new Uint8Array(len);
		out.set(u32(len), 0); out.set(str(type), 4);
		let o = 8; for (const b of bodies) { out.set(b, o); o += b.length; }
		return out;
	}
	const full = (type, version, flags, ...parts) => box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...parts);
	const COLOR_CODE = { primaries: { bt709: 1, bt470bg: 5, smpte170m: 6 }, transfer: { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, matrix: { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 } };
	const colorMatrixCode = (color) => { const m = COLOR_CODE.matrix[color && color.matrix]; return m == null ? 1 : m; };
	const MATRIX = [].concat(u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000));
	/** samples: [{ data: Uint8Array, key, us }]（us 昇順）。endUs は最後のフレームの終わりの時刻。color は圧縮器の知らせ（colr の箱に書く） */
	function muxMp4(samples, description, W, H, endUs, color) {
		const TS = 90000, n = samples.length;
		const t0 = samples[0].us, dts = samples.map((s) => Math.round((s.us - t0) * TS / 1e6));
		const durs = dts.map((d, i) => (i + 1 < n ? Math.max(1, dts[i + 1] - d) : Math.max(1, Math.round((endUs - samples[i].us) * TS / 1e6))));
		const D = dts[n - 1] + durs[n - 1];
		const runs = []; for (const d of durs) { const q = runs[runs.length - 1]; if (q && q[1] === d) q[0]++; else runs.push([1, d]); }
		const keys = []; samples.forEach((s, i) => { if (s.key) keys.push(i + 1); });
		const ftyp = box('ftyp', str('isom'), u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41'));
		const total = samples.reduce((s, x) => s + x.data.length, 0);
		const avc1 = box('avc1', zeros(6), u16(1), u16(0), u16(0), zeros(12), u16(W), u16(H), u32(0x00480000), u32(0x00480000), u32(0), u16(1), zeros(32), u16(24), u16(0xFFFF), box('avcC', description), box('colr', str('nclx'), u16(COLOR_CODE.primaries[color && color.primaries] || 1), u16(COLOR_CODE.transfer[color && color.transfer] || 1), u16(colorMatrixCode(color)), [color && color.fullRange ? 0x80 : 0]));
		const stbl = box('stbl',
			full('stsd', 0, 0, u32(1), avc1),
			full('stts', 0, 0, u32(runs.length), ...runs.map((q) => u32(q[0]).concat(u32(q[1])))),
			full('stss', 0, 0, u32(keys.length), ...keys.map(u32)),
			full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
			full('stsz', 0, 0, u32(0), u32(n), Uint8Array.from(samples.flatMap((s) => u32(s.data.length)))),
			full('stco', 0, 0, u32(1), u32(ftyp.length + 8)));
		const minf = box('minf', full('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl);
		const mdia = box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(TS), u32(D), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), str('vide'), zeros(12), str('VideoHandler'), [0]), minf);
		const tkhd = full('tkhd', 0, 7, u32(0), u32(0), u32(1), u32(0), u32(D), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(W << 16), u32(H << 16));
		const moov = box('moov', full('mvhd', 0, 0, u32(0), u32(0), u32(TS), u32(D), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)), box('trak', tkhd, mdia));
		return new Blob([ftyp, Uint8Array.from(u32(total + 8)), Uint8Array.from(str('mdat')), ...samples.map((s) => s.data), moov], { type: 'video/mp4' });
	}

	/* ── H.264 に圧縮して断片化なしの MP4 にする ───────────────── */
	const H264_CODECS = ['avc1.640033', 'avc1.4d0033', 'avc1.420033', 'avc1.640028', 'avc1.420028'];
	function encodeSink(opts) {
		const bitrate = opts.bitrate || 30e6;
		let enc = null, samples = [], description = null, color = null, W = 0, H = 0, bytes = 0, lastKey = -Infinity, failed = null, out = null, codecName = '';
		return {
			kind: 'encode',
			async begin(w, h) {
				if (enc) { try { enc.close(); } catch (e) { /* 閉じていても */ } }
				samples = []; description = null; color = null; bytes = 0; lastKey = -Infinity; failed = null;
				W = w & ~1; H = h & ~1;
				let cfg = null;
				for (const codec of H264_CODECS) {
					// 画質を優先する（12Mbps・latencyMode 'realtime' では、実際は約 2.4Mbps しか出なかった）
					const c = { codec, width: W, height: H, bitrate, bitrateMode: 'variable', framerate: 30, latencyMode: 'quality', avc: { format: 'avc' } };
					try { const s = await VideoEncoder.isConfigSupported(c); if (s.supported) { cfg = c; break; } } catch (e) { /* 次へ */ }
				}
				if (!cfg) throw new Error('H.264 で圧縮できない: ' + W + '×' + H);
				codecName = cfg.codec;
				enc = new VideoEncoder({
					output: (chunk, meta) => {
						if (meta && meta.decoderConfig && meta.decoderConfig.description && !description) {
							const dc = meta.decoderConfig.description;
							description = dc instanceof ArrayBuffer ? new Uint8Array(dc.slice(0)) : new Uint8Array(dc.buffer.slice(dc.byteOffset, dc.byteOffset + dc.byteLength));
						}
						if (meta && meta.decoderConfig && meta.decoderConfig.colorSpace && !color) color = meta.decoderConfig.colorSpace;
						const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
						samples.push({ data, key: chunk.type === 'key', us: chunk.timestamp }); bytes += data.length;
					},
					error: (e) => { failed = e; }
				});
				enc.configure(cfg);
			},
			frame(f, us) {
				if (failed) throw failed;
				if (enc.encodeQueueSize > 6) return false; // 追いつかないときは捨てる（時刻は可変なので、間の画が抜けるだけ）
				const key = us - lastKey >= 2e6;
				if (key) lastKey = us;
				const vf = new VideoFrame(f, { timestamp: us, visibleRect: { x: 0, y: 0, width: W, height: H } });
				enc.encode(vf, { keyFrame: key }); vf.close();
				return true;
			},
			async end(endUs) {
				if (!enc) throw new Error('フレームが届いていない');
				await enc.flush(); enc.close(); enc = null;
				if (failed) throw failed;
				if (!samples.length || !description) throw new Error('圧縮の結果が無い');
				samples.sort((p, q) => p.us - q.us);
				for (let i = 1; i < samples.length; i++) if (samples[i].us <= samples[i - 1].us) samples[i].us = samples[i - 1].us + 1000;
				out = muxMp4(samples, description, W, H, Math.max(endUs, samples[samples.length - 1].us + 33333), color);
				samples = [];
				return UmaVideoFrames.openSource(out);
			},
			close() { if (enc) { try { enc.close(); } catch (e) { /* 閉じていても */ } enc = null; } samples = []; },
			bytes: () => (out ? out.size : bytes),
			blob: () => out,
			info: () => codecName + '・目標 ' + Math.round(bitrate / 1e6) + 'Mbps・画質優先' + (color ? '・' + (color.fullRange ? 'フルレンジ' : 'ふつうの範囲') : '')
		};
	}
	/* ── 映像を右の余白に出すか ─────────────────────────────
	 * 本文の幅は 720px までは詰めてよい。映像は高さ 400px（枠の中の 200px の2倍）より小さくなるなら、右に出す意味が薄いので枠の中に戻す（幅 971px 以上・高さ 499px 以上で右）。
	 * 戻り値 { side, w, h, mainW, shift }。shift は本文を左へ寄せる量（中央のままで入るなら 0） */
	const SIDE = { mainMin: 720, videoMinH: 400, edge: 16, ratio: 984 / 1804, wrapMax: 1024 };
	function sideLayout(W, Vh, barH) {
		const room = W - SIDE.mainMin - SIDE.edge * 2;           // 本文を一番詰めたときの右の余白
		const byHeight = Vh - SIDE.edge * 2 - barH;              // 画面の高さに合わせた映像の高さ
		const h = Math.floor(Math.min(byHeight, room / SIDE.ratio));
		if (h < SIDE.videoMinH) return { side: false };
		const w = Math.round(h * SIDE.ratio);
		const right = W - w - SIDE.edge * 2;                     // 本文の右端をここまでにする
		const mainW = Math.min(SIDE.wrapMax, right);
		const centerLeft = (W - mainW) / 2;                      // 今の中央寄せの左端
		return { side: true, w, h, mainW, shift: Math.max(0, centerLeft + mainW - right) };
	}

	/* ── 取り込みの一回分 ─────────────────────────────
	 * begin() は押した操作の中で呼ぶ（getDisplayMedia は操作の中でしか開けない）。選ぶのをやめたときは NotAllowedError のまま投げる。
	 * hooks.onTick({ area, width, height, rest })  … 0.5秒ごと。area は今の領域（consensus の結果）、rest は残りの秒
	 * hooks.onStop(reason) … 止まったとき1回。reason は stop（ボタン）・limit（上限）・ended（共有を止めた）・resize（途中で大きさが変わった）・error
	 * 戻り値 { stream, stop(), open(signal), dispose() }。open は止まったあとに呼び、結合の流れへ渡す出どころを返す。見つからないときは capFail の付いたエラーを投げる */
	const config = { limitSec: 180, detectMs: 700 };
	const DISPLAY_OPTIONS = { video: { displaySurface: 'window', frameRate: { ideal: 30, max: 30 }, resizeMode: 'none', cursor: 'never' }, audio: false, selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'exclude', surfaceSwitching: 'exclude', systemAudio: 'exclude' };
	/* 取り込みの前後で、ゲームの画面（パネル）が見つからなかった区間を切り落とす。
	 * ウィンドウを選んでからゲームへ戻るまでの間（全画面のゲームは、ブラウザに切り替えている間に別の画になることがある）が動画の頭に入ると、
	 * 選ぶ側（selectFrames）は最初の画を「同じ画面」の基準にするので、因子の画面の部分を使えず「因子の画面を見つけられませんでした」になりうる。
	 * 窓を調べた結果（0.7秒ごと）のうち、まとめた矩形と同じ（±2px）結果が出た最初と最後の時刻の間だけを使う。差が TRIM.min 秒未満なら切らない
	 * （始めから終わりまで見つかっていれば、最初の結果は 0 秒・最後の結果は終わりの 0.7 秒以内なので切らない）。
	 * 実測（全画面の録画の前に 1.5秒の別の画を足した動画）: 切らないと「本文の帯が想定の範囲の外」（band）、切ると 3人に分かれる */
	const TRIM = { min: 0.5 };
	function matchSpan(list, a, duration) {
		const ts = list.filter((r) => r.ok && r.at != null && Math.abs(r.x - a.x) <= 2 && Math.abs(r.y - a.y) <= 2 && Math.abs(r.w - a.w) <= 2 && Math.abs(r.h - a.h) <= 2).map((r) => r.at);
		if (!ts.length) return null;
		const t0 = Math.max(0, Math.min(...ts)), t1 = Math.min(duration, Math.max(...ts) + config.detectMs / 1000);
		return t1 - t0 >= 1 ? { t0, t1 } : null;   // 1秒も残らないなら切らない（今の案内のまま）
	}
	function trimSource(base, t0, t1) {
		return UmaVideoFrames.canvasSource({
			kind: 'trim:' + base.kind, exact: !!base.exact, width: base.width, height: base.height, duration: t1 - t0,
			draw(t, ctx, dw, dh, how) { return base.drawAt(t0 + t, ctx, dw, dh, null, how); },
			close() { base.close(); }
		});
	}
	const capFail = (kind, msg) => Object.assign(new Error(msg || kind), { capFail: kind });
	// 開発ログ（利用者の環境での取り込みの様子を後から読めるように。js/landscape-panel.js の [横画面] の行と同じ出し方）
	function devLog(s) { try { if (typeof devGeometry !== 'undefined' && devGeometry && devGeometry.push) devGeometry.push(s); } catch (e) { /* 何もしない */ } }
	// 窓を調べた結果のまとめ（大きさ・横画面と判定したか・パネルの見つけ方の結果・かかった時間）
	function describeDetect(w, h, st, a) {
		const kinds = Object.keys(st.kinds).map((k) => k + ' ' + st.kinds[k]).join('／') || 'なし';
		const res = !a ? '結果なし' : a.ok ? '矩形 ' + a.x + ',' + a.y + ' ' + a.w + 'x' + a.h + (a.outW ? ' → ' + a.outW + 'x' + a.outH : '') + '（' + a.how + '・' + a.agree + '/' + a.samples + ' 枚で一致）'
			: '見つからない（' + a.reason + (a.agree != null ? '・' + a.agree + '/' + a.samples : '') + '）';
		return '取り込み ' + w + 'x' + h + '・調べた ' + st.n + ' 回（平均 ' + (st.n ? Math.round(st.ms / st.n) : 0) + 'ms・最大 ' + Math.round(st.max) + 'ms）・判定 ' + kinds + ' → ' + res;
	}
	const AREA_FAIL = { blank: 'blank', none: 'blank', aspect: 'aspect', unstable: 'unstable', 'too-small-image': 'small' };
	/* hooks.finder（省略可。因子選択）… 画（ImageData）から画面の場所を探す関数。渡すと、場所は青い枠を出すためだけに使い、open は切り出さずに取り込んだ映像をそのまま返す（場所を決めるのは受け取る側） */
	async function begin(hooks) {
		const stream = await navigator.mediaDevices.getDisplayMedia(DISPLAY_OPTIONS);
		const track = stream.getVideoTracks()[0];
		// 診断用の控え（映像の設定と、届いた・圧縮したフレームの数と間隔。取り込みの動きは変えない）
		const SETTING_KEYS = ['width', 'height', 'frameRate', 'aspectRatio', 'displaySurface', 'resizeMode', 'logicalSurface', 'cursor', 'screenPixelRatio'];   // deviceId などは控えない
		const settingsNow = () => { try { const s = track.getSettings ? track.getSettings() : {}; const o = {}; SETTING_KEYS.forEach((k) => { if (s[k] !== undefined) o[k] = s[k]; }); return o; } catch (e) { return {}; } };
		const settingsAtStart = settingsNow();
		let settingsAtStop = null;
		const count = { received: 0, encoded: 0, dropped: 0, gapSumUs: 0, gapMaxUs: 0, gaps: 0 };
		// 因子一覧が働くページ（スイッチ・隠しの入口）だけ、圧縮の目標を上げる（値は js/factor-list.js の CAPTURE_BITRATE）。ほかは encodeSink の既定
		const sink = encodeSink(window.UmaFactorList && UmaFactorList.ENABLED && UmaFactorList.CAPTURE_BITRATE ? { bitrate: UmaFactorList.CAPTURE_BITRATE } : {});
		const tap = track.clone();
		const reader = new MediaStreamTrackProcessor({ track: tap }).readable.getReader();
		const c = { w: 0, h: 0, begun: false, lastUs: -1, started: 0 };
		let running = true, reason = '', areas = [], area = null, dc = null, dx = null, tick = 0, stopped = null;
		let dstat = { n: 0, ms: 0, max: 0, kinds: {} };
		const stopStream = () => { stream.getTracks().forEach((t) => t.stop()); tap.stop(); };
		function stop(why) {
			if (!running) return;
			running = false; reason = why || 'stop';
			clearInterval(tick);
			settingsAtStop = settingsNow();
			stopped = (async () => {
				try { await reader.cancel(); } catch (e) { /* 読み終わっていても */ }
				await loop;
				stopStream();
			})();
			if (hooks.onStop) hooks.onStop(reason);
		}
		function detectFrom(frame, w, h, us) {
			const t0 = performance.now();
			if (!dc || dc.width !== w || dc.height !== h) { dc = new OffscreenCanvas(w, h); dx = dc.getContext('2d', { willReadFrequently: true }); }
			dx.drawImage(frame, 0, 0, w, h);
			const r = (hooks.finder || detectOne)(dx.getImageData(0, 0, w, h));
			const k = r.ok ? r.how : r.reason + (r.landscape ? ':' + r.landscape : '');
			const ms = performance.now() - t0;
			dstat.n++; dstat.ms += ms; dstat.max = Math.max(dstat.max, ms); dstat.kinds[k] = (dstat.kinds[k] || 0) + 1;
			r.at = (us - c.us0) / 1e6;   // 圧縮した動画の中の時刻（秒）
			areas.push(r);
			if (areas.length > 300) areas.shift();
			area = hooks.finder ? areas.slice().reverse().find((q) => q.ok) || null : consensus(areas);
		}
		const loop = (async () => {
			let lastDetect = -Infinity, baseUs = null;
			while (running) {
				const { value: f, done } = await reader.read();
				if (done) break;
				try {
					const wall = performance.now(), w = f.displayWidth, h = f.displayHeight;
					if (!c.started) c.started = wall;
					if (baseUs == null) baseUs = f.timestamp;
					const us = Math.max(c.lastUs + 1, f.timestamp - baseUs);
					if (count.received++ > 0) { const gap = us - c.lastUs; count.gapSumUs += gap; count.gaps++; if (gap > count.gapMaxUs) count.gapMaxUs = gap; }
					c.lastUs = us;
					if (c.w !== w || c.h !== h) {
						// 共有を始めた直後は大きさが落ち着かないことがある。そのあとで変わったら、そこまでの映像では結合できない
						if (c.w && wall - c.started >= 2000) { devLog('[横画面] 取り込みの途中で大きさが変わった: ' + c.w + 'x' + c.h + ' → ' + w + 'x' + h); stop('resize'); break; }
						if (c.w) devLog('[横画面] 取り込みの始めに大きさが変わった: ' + c.w + 'x' + c.h + ' → ' + w + 'x' + h);
						c.w = w; c.h = h; areas = []; area = null; c.begun = false; dstat = { n: 0, ms: 0, max: 0, kinds: {} };
						await sink.begin(w, h); c.begun = true; c.us0 = us;
					}
					if (wall - lastDetect >= config.detectMs) { lastDetect = wall; detectFrom(f, w, h, us); }
					if (sink.frame(f, us)) count.encoded++; else count.dropped++;
				} finally { f.close(); }
			}
		})().catch((e) => { console.warn('取り込みの読み取りの失敗', e); stop('error'); });
		const t0 = performance.now();
		tick = setInterval(() => {
			const rest = Math.max(0, config.limitSec - (performance.now() - t0) / 1000);
			if (hooks.onTick) hooks.onTick({ area, width: c.w, height: c.h, rest });
			if (rest <= 0) stop('limit');
		}, 500);
		track.addEventListener('ended', () => stop('ended'));
		// 映像の大きさと設定・フレームの数（診断の文と診断用の保存）
		const info = () => ({ width: c.w, height: c.h, settings: settingsAtStart, settingsAtStop,
			frames: { received: count.received, encoded: count.encoded, dropped: count.dropped,
				meanIntervalMs: count.gaps ? Math.round(count.gapSumUs / count.gaps / 100) / 10 : null, maxIntervalMs: Math.round(count.gapMaxUs / 100) / 10 } });
		return {
			stream, stop, info,
			async open(signal) {
				await UmaVideoFrames.untilAbort(stopped, signal);
				if (reason === 'resize') throw capFail('unstable');
				if (reason === 'error') throw new Error('取り込みの読み取りの失敗');
				if (!c.begun) throw capFail('blank');
				if (hooks.finder) {
					devLog('[取り込み] ' + describeDetect(c.w, c.h, dstat, area));
					return UmaVideoFrames.untilAbort(sink.end(c.lastUs + 33333), signal);
				}
				const a = area || consensus(areas);
				// 横画面と判定した回が1回でもあれば [横画面]、なければ [取り込み] の行にする
				const tag = Object.keys(dstat.kinds).some((k) => /landscape|no-band|panel-cut/.test(k)) ? '[横画面] ' : '[取り込み] ';
				devLog(tag + describeDetect(c.w, c.h, dstat, a));
				if (!a.ok) throw capFail(AREA_FAIL[a.reason] || 'aspect');
				if (a.warns && a.warns.includes('small')) throw capFail('small');
				if (a.warns && a.warns.includes('large')) throw capFail('large');
				const base = await UmaVideoFrames.untilAbort(sink.end(c.lastUs + 33333), signal);
				const span = matchSpan(areas, a, base.duration);
				const cut = span && (span.t0 >= TRIM.min || span.t1 <= base.duration - TRIM.min);
				if (cut) devLog(tag + 'パネルが見つかった区間だけを使う: ' + span.t0.toFixed(1) + '〜' + span.t1.toFixed(1) + '秒（全体 ' + base.duration.toFixed(1) + '秒）');
				const src = cropSource(cut ? trimSource(base, span.t0, span.t1) : base, a);
				try {
					const t1 = performance.now(), st = await steadySource(src, signal);
					devLog(tag + '切り出し ' + src.width + 'x' + src.height + '・動く帯 ' + (st.band ? st.band.top + '〜' + st.band.bottom : 'なし') + '（' + Math.round(performance.now() - t1) + 'ms）');
					// 因子一覧（6人分）はタブの帯を読むので、塗り直す前の出どころも渡す（閉じるのは st.src だけでよい）
					if (st.src !== src && window.UmaFactorList && UmaFactorList.ENABLED) st.src.unsteadied = src;
					// 診断用の保存（隠しの入口だけ）: 圧縮した映像と、その中の切り出しの矩形・使い始めの時刻
					if (window.UmaFactorList && UmaFactorList.TRIAL) st.src.captureDiag = { blob: sink.blob(), offset: cut ? span.t0 : 0, rect: { x: a.x, y: a.y, w: a.w, h: a.h },
						info: Object.assign(info(), { how: a.how, outW: a.outW || null, outH: a.outH || null, durationSec: base.duration, codec: sink.info() }) };
					return st.src;
				} catch (e) { src.close(); throw e; }
			},
			dispose() { if (running) { running = false; reason = 'stop'; clearInterval(tick); reader.cancel().catch(() => {}); } stopStream(); sink.close(); }
		};
	}

	window.UmaPcCapture = { VERSION: PC_CAPTURE_JS_VERSION, config, SIDE, shouldOffer, begin, sideLayout, detectOne, consensus, cropSource, findMovingBand, steadySource, BAND, POINTER, removePointer, removePointerDeep, DEEP, cursorMode, findMarginStart, findContentStart, matchSpan, trimSource, muxMp4, encodeSink };
})();
