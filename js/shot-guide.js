/* 撮るゲームの画面を示す小さな絵。「本育成結果」（js/skill-result.js）と「因子選択」（js/factor-select-panel.js）の選ぶボタンの左に置く。
 * ゲームの画面の写しは使わず、領域の色と枠線・丸だけで描く（字と人物は描かない）。位置と色の並びは実際の画面に合わせる。
 *   html(kind, buttons) … kind は 'uma'（ウマ娘詳細）か 'factor'（因子選択）。絵を左、buttons（ボタンの HTML）を右に並べた1行
 *   svg(kind, w, h)     … 絵だけ
 * 色はゲームの画面の色なので、ダークでも変えない */
(function () {
	'use strict';
	const SHOT_GUIDE_JS_VERSION = '2026-12-27b';
	const W = 100, H = 103;
	const NAMES = { uma: '撮る画面：ウマ娘詳細', factor: '撮る画面：因子選択' };
	const rect = (x, y, w, h, fill, rx, stroke, sw) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (rx || 0) + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 4) + '"' : '') + '/>';
	const circle = (x, y, r, fill, stroke, sw) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 4) + '"' : '') + '/>';
	const path = (d, fill, stroke, sw) => '<path d="' + d + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (sw || 4) + '" stroke-linecap="round" stroke-linejoin="round"' : '') + '/>';

	/* ウマ娘詳細（幅 860 の座標）: 緑の題の帯・丸のある上の欄・緑の枠のステータス・適性の3段・左が選ばれている3つのタブ・2列のパネル */
	function uma(height) {
		let s = rect(0, 0, 860, height, '#FAFAFA') + rect(0, 0, 860, 78, '#78C80E');
		s += rect(0, 78, 860, 244, '#8F89A6') + circle(170, 200, 96, '#C9C4D6', '#F2B92C', 16) + rect(392, 186, 286, 50, '#F9A51E', 8) + rect(700, 182, 140, 56, '#FFFFFF', 28, '#5A5674', 5) + rect(318, 258, 522, 44, '#B9B4C8', 10);
		s += rect(20, 342, 820, 96, '#FFFFFF', 10, '#72C527', 6) + path('M20 376V352Q20 342 30 342H830Q840 342 840 352V376Z', '#72C527') + [1, 2, 3, 4].map((i) => rect(20 + i * 164, 342, 5, 96, '#72C527')).join('');
		[[2], [4], [4]].forEach((q, i) => { const y = 456 + i * 48; s += rect(26, y + 8, 132, 24, '#D8C7B4', 12); for (let j = 0; j < q[0]; j++) s += rect(184 + j * 162, y, 146, 39, '#FFFFFF', 7, '#CFC8BF', 4); });
		s += rect(13, 612, 834, 54, '#FFFFFF', 27, '#8A87A0', 5) + path('M292 612H40A27 27 0 0 0 40 666H292Z', '#72C527') + rect(567, 612, 5, 54, '#8A87A0');
		const panel = ['#EFC4F0', '#D4D1E4', '#D4D1E4', '#D4D1E4', '#D4D1E4', '#FFC94A', '#D4D1E4', '#D4D1E4'], icon = ['#F7932A', '#6CC42A', '#6CC42A', '#6CC42A', '#F7932A', '#F7932A', '#F7932A', '#E2464E'];
		for (let i = 0; i < 8 && 684 + (i >> 1) * 90 < height; i++) { const x = i % 2 ? 436 : 26, y = 684 + (i >> 1) * 90; s += rect(x, y, 394, 70, panel[i], 11, '#A9A6C2', 4) + rect(x + 10, y + 12, 46, 46, icon[i], 6); }
		return s;
	}
	/* 因子選択（幅 1083 の座標）: 斜めの帯・題の場所・左右の矢印と点・青／ピンク／緑／灰の札と★ */
	function star(x, y, on) {
		let d = '';
		for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 11 : 25; d += (i ? 'L' : 'M') + (x + q * Math.cos(a)).toFixed(0) + ' ' + (y + q * Math.sin(a)).toFixed(0); }
		return path(d + 'Z', on ? '#FFC928' : '#F1EFEC', on ? '#C27A0A' : '#98948F', 4);
	}
	function factor(height) {
		let s = rect(0, 0, 1083, height, '#FFFFFF') + path('M0 0H1083V150L0 263Z', '#9BC5FF') + path('M0 122L1083 0V13L0 166Z', '#C9F93C') + path('M0 210L1083 25V110L0 250Z', '#27C264') + path('M0 250L1083 110V150L0 263Z', '#8FD60A');
		s += path('M246 170H868L836 290H214Z', '#E4FF5A', '#0F9A52', 18);
		s += [0, 1, 2, 3, 4, 5].map((i) => circle(421 + i * 48, 382, 15, i ? '#7A3D14' : '#86D21C')).join('');
		[[108, -34], [976, 34]].forEach((q) => { const d = 'M' + q[0] + ' 332L' + (q[0] + q[1]) + ' 372L' + q[0] + ' 412'; s += path(d, 'none', '#5DAE1C', 28) + path(d, 'none', '#FFFFFF', 12); });
		const fill = ['#4AB3F5', '#FF82B9', '#8ACD2E'], line = ['#1E93DD', '#E8559A', '#6DB01C'], stars = [2, 1, 2, 2, 3, 2];
		for (let i = 0; i < 6 && 461 + i * 120 < height; i++) {
			const y = 461 + i * 120;
			s += rect(49, y, 986, 97, fill[i] || '#D6D6D6', 14, line[i] || '#BDBDBD', 5) + circle(84, y + 48, 16, i === 2 ? '#FFC02E' : '#9FAEEA', '#FFFFFF', 6) + [0, 1, 2].map((q) => star(826 + q * 56, y + 50, q < stars[i])).join('') + circle(1000, y + 48, 22, '#FFFFFF', '#5A5674', 6);
		}
		return s;
	}
	let seq = 0;
	function svg(kind, w, h) {
		const vw = kind === 'uma' ? 860 : 1083, vh = Math.round(vw * h / w), id = 'shot-guide-' + (++seq);
		return '<svg class="shot-guide-pic" viewBox="0 0 ' + vw + ' ' + vh + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + NAMES[kind] + '"><clipPath id="' + id + '"><rect width="' + vw + '" height="' + vh + '" rx="' + Math.round(vw * 0.03) + '"/></clipPath><g clip-path="url(#' + id + ')">' + (kind === 'uma' ? uma(vh) : factor(vh)) + '</g></svg>';
	}
	const CSS = [
		'.shot-guide{display:flex;gap:8px;align-items:stretch;margin:0 0 8px}',
		'.shot-guide-pic{display:block;flex:none;border-radius:var(--uma-r-tool);box-shadow:0 0 0 1px var(--uma-border-strong)}',
		'.shot-guide-btns{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center}',
		// 動画の2つのボタンは絵の高さいっぱいに。狭い幅では上下に並べる
		'.shot-guide .video-pick-row{flex:1 1 auto;margin:0}',
		'.shot-guide .video-pick-btn,.shot-guide .video-capture-btn{height:auto;margin:0}',
		'@media (max-width:479px){.shot-guide .video-pick-row{flex-direction:column;gap:6px}.shot-guide .video-pick-row>button:not(:only-of-type){flex:1 1 auto;min-height:44px;padding:4px}}',
		'.shot-guide .sr-pick-row{margin:0}',
		'.sr-cap-on .shot-guide{display:none}'
	].join('\n');
	function html(kind, buttons) {
		if (!document.getElementById('shot-guide-style')) {
			const s = document.createElement('style');
			s.id = 'shot-guide-style';
			s.textContent = CSS;
			document.head.appendChild(s);
		}
		return '<div class="shot-guide">' + svg(kind, W, H) + '<div class="shot-guide-btns">' + buttons + '</div></div>';
	}
	window.UmaShotGuide = Object.freeze({ version: SHOT_GUIDE_JS_VERSION, html, svg });
})();
