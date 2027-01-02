/* js/pc/import/wire.js — 結合画像の「仕上がりの形」の図。設定に合わせて形が変わり、設定に触れると当たる所が光る。
 * UmaExam の PC版が使う。画面に触らず、渡された値だけで SVG の文字列を作る（UmaStar の③でも同じ部品を使える）。
 *
 * UmaPc.imp.wire(o) → SVG の文字列
 *   o.what    'list' 因子一覧・'result' 本育成結果・'select' 因子選択
 *   o.names   人（または列）の見出し。list は [親, 祖1, 祖2]、select は選択肢の列の名前
 *   o.show    list・select で、見出しを出す番号の配列（入れる人・並べる列）
 *   o.cols2   2列の形（list）・o.two 2列の形（result）・o.count スキルの数（result）
 *   o.card 検出数カード・o.total 効率の合計・o.cond 集計条件・o.mark 印・o.eff 蹄鉄・o.leg 凡例・o.dim 対象外を薄くする・o.fac シナリオ因子・遺伝子の行
 * UmaPc.imp.wireHot(root, key) … root の中の図の、設定 key（'mark'・'card'・'cols' など）に当たる部分を光らせる
 */
(function () {
	'use strict';
	const imp = window.UmaPc.imp = window.UmaPc.imp || {};

	// 図は結合画像（白い地）の写しなので、色は画面の明暗によらず同じ
	const INK = 'var(--wire-ink)', SUB = 'var(--wire-sub)', BAR = 'var(--wire-bar)';
	const MARK = { sp70: ['★', 'var(--wire-gold)'], green: ['●', 'var(--wire-green)'], plain: ['●', 'var(--wire-plain)'], factor: ['◆', 'var(--wire-factor)'], gene: ['◇', 'var(--wire-gene)'], removed: ['✕', 'var(--wire-removed)'], shoe: ['∩', 'var(--wire-shoe)'] };
	const KINDS = ['sp70', '', 'green', 'plain', 'factor', 'gene', '', 'removed'];
	const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
	const R = (x, y, w, h, fill, more) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1.5" fill="' + fill + '" ' + (more || '') + '/>';
	const T = (x, y, text, size, fill, more) => '<text x="' + x + '" y="' + y + '" font-size="' + size + '" font-weight="700" fill="' + fill + '" ' + (more || '') + '>' + esc(text) + '</text>';
	const g = (key, body) => '<g data-p="' + key + '">' + body + '</g>';

	imp.wire = function (o) {
		let body = '', H = 0, w;
		const names = o.names || [];
		function mark(x, y, kind) {
			const k = o.eff ? (kind === 'sp70' || kind === 'green' ? 'shoe' : '') : kind;
			return o.mark && k ? g('mark', T(x, y + 3.6, MARK[k][0], 10, MARK[k][1], 'text-anchor="middle"')) : '<circle cx="' + x + '" cy="' + y + '" r="2.6" fill="var(--wire-dot)"/>';
		}
		function row(x, y, width, kind) {
			const t = R(x, y, width, 12, '#fff', 'stroke="var(--wire-rowline)" stroke-width=".7"') + mark(x + 7, y + 6, kind) + R(x + 14, y + 4, width - 20, 4, BAR);
			return !kind && o.dim ? g('dim', '<g opacity=".25">' + t + '</g>') : t;
		}
		function rows(x, y, width, n, two, shift) {
			const q = two ? (width - 3) / 2 : width;
			let t = '';
			for (let i = 0; i < n; i++) t += row(x + (two ? (i % 2) * (q + 3) : 0), y + (two ? i >> 1 : i) * 15, q, KINDS[(i + shift) % 8]);
			return [t, y + (two ? Math.ceil(n / 2) : n) * 15];
		}
		const card = (x, y, width, text, bg, line, ink) => R(x, y, width, 17, bg, 'stroke="' + line + '"') + T(x + 3, y + 11, text, 6.4, ink) + R(x + width - 11, y + 5.5, 8, 6, ink);
		function head(x, y, width, name) {
			let t = g('who', T(x + 1, y + 11, name, 10.5, INK)) + R(x, y + 15, width, 1, 'var(--wire-headline)');
			y += 20;
			if (o.card) {
				const c = (width - 4) / 2;
				t += g('card', card(x, y, c, '検出', 'var(--wire-card1-bg)', 'var(--wire-card1-line)', 'var(--wire-card1-ink)') + card(x + c + 4, y, c, 'sp70緑', 'var(--wire-card2-bg)', 'var(--wire-card2-line)', 'var(--wire-card2-ink)'));
				y += 22;
			}
			if (o.total) { t += g('total', R(x, y, width, 10, 'var(--exam-eff-total-bg)', 'stroke="var(--exam-eff-total-border)"') + R(x + 4, y + 3, width * 0.5, 4, 'var(--exam-eff-total-text)')); y += 14; }
			if (o.what === 'list' && o.fac) { t += g('fac', R(x, y, width * 0.7, 4, MARK.factor[1]) + R(x, y + 6.5, width * 0.5, 4, MARK.gene[1])); y += 14; }
			return [t, y];
		}
		/* 因子一覧の3列の見出しは1行（顔・名前・検出数カード） */
		function headRow(x, y, width, name) {
			let t = '<circle cx="' + (x + 7) + '" cy="' + (y + 8.5) + '" r="7" fill="var(--wire-dot)"/>' + g('who', T(x + 16, y + 12, name, 9, INK));
			if (o.card) {
				const c = (width - 40) / 2, small = (cx, text, bg, line, ink) => R(cx, y, c, 17, bg, 'stroke="' + line + '"') + T(cx + c / 2, y + 11, text, 5.6, ink, 'text-anchor="middle"');
				t += g('card', small(x + 38, '検出', 'var(--wire-card1-bg)', 'var(--wire-card1-line)', 'var(--wire-card1-ink)') + small(x + 40 + c, 'sp70緑', 'var(--wire-card2-bg)', 'var(--wire-card2-line)', 'var(--wire-card2-ink)'));
			}
			t += R(x, y + 20, width, 1, 'var(--wire-headline)');
			y += 25;
			if (o.fac) { t += g('fac', R(x, y, width * 0.7, 4, MARK.factor[1]) + R(x, y + 6.5, width * 0.5, 4, MARK.gene[1])); y += 14; }
			if (o.total) { t += g('total', R(x, y, width, 10, 'var(--exam-eff-total-bg)', 'stroke="var(--exam-eff-total-border)"') + R(x + 4, y + 3, width * 0.5, 4, 'var(--exam-eff-total-text)')); y += 14; }
			return [t, y];
		}
		const legend = (x, y, width) => g('leg', ['sp70', 'green', 'factor', 'gene'].map((m, i) => T(x + 4 + i * 10, y + 8, MARK[m][0], 9, MARK[m][1], 'text-anchor="middle"')).join('') + R(x + 42, y + 3, width - 46, 4, BAR));

		if (o.what === 'result') {
			const colW = o.two ? 92 : 150;
			w = o.two ? 204 : 166;
			H = 8;
			if (o.count) {
				body += g('count', T(8, 18, 'スキル', 8, INK) + R(36, 11, 10, 8, INK) + ['固有', '進化', '金', '白'].map((t, i) => T(54 + i * 28, 18, t, 7, SUB) + R(55 + i * 28 + t.length * 7, 12, 7, 6, SUB)).join(''));
				H = 26;
			}
			let list = '';
			for (let i = 0; i < (o.two ? 16 : 13); i++) {
				const x = 8 + (o.two ? (i % 2) * (colW + 4) : 0), y = H + (o.two ? i >> 1 : i) * 15;
				list += R(x, y, colW, 12, i < 1 ? 'var(--wire-row1)' : i < 2 ? 'var(--wire-row2)' : 'var(--wire-row3)', 'stroke="var(--wire-band)" stroke-width=".7"') + R(x + 5, y + 4, colW * 0.55, 4, BAR);
			}
			body += g('form', list);
			H += (o.two ? 8 : 13) * 15;
		} else if (o.what === 'select') {
			const show = o.show && o.show.length ? o.show : names.map((_, i) => i), width = 78;
			w = 12 + show.length * (width + 6);
			show.forEach((p, i) => {
				const x = 8 + i * (width + 6), z = head(x, 6, width, names[p]);
				const r = rows(x, z[1] + 2, width, 11, false, i * 3);
				body += g('off' + p, z[0]) + r[0];
				H = Math.max(H, r[1]);
			});
			if (o.leg) { body += legend(8, H + 2, w - 16); H += 15; }
		} else {
			const show = o.show && o.show.length ? o.show : [0, 1, 2];
			if (!o.cols2 || show.length < 2) {
				const width = show.length === 1 ? 150 : 92;
				w = 10 + show.length * (width + 6);
				show.forEach((p, i) => {
					const x = 8 + i * (width + 6), z = headRow(x, 6, width, names[p]);
					const r = rows(x, z[1] + 2, width, 14, true, i * 3);
					body += z[0] + r[0];
					H = Math.max(H, r[1]);
				});
				if (o.leg || o.cond) { body += R(8, H + 1, w - 16, 1, 'var(--wire-frame)'); H += 5; }
				if (o.leg) { body += legend(8, H, w - 16); H += 14; }
				if (o.cond) { body += g('cond', R(8, H + 1, (w - 16) * 0.92, 4, BAR) + R(8, H + 8, (w - 16) * 0.7, 4, BAR)); H += 16; }
				// 下の帯（検出数の注記）
				if (o.card && !o.eff) { body += R(8, H + 1, w - 16, 1, 'var(--wire-frame)') + g('card', R(8, H + 6, (w - 16) * 0.4, 4, BAR)); H += 13; }
			} else {
				// 2列：左に親、右に祖1と祖2、その右に見出し
				const heads = o.eff || o.card || o.fac, width = 92;
				let y2 = 8;
				w = (heads ? 3 : 2) * (width + 6) + 10;
				const r = rows(8, 27, width, 11, false, 0);
				body += R(8, 8, width, 16, 'var(--wire-band)') + r[0];
				H = r[1];
				show.slice(1).forEach((p, i) => {
					const s = rows(8 + width + 6, y2, width, show.length > 2 ? 6 : 8, false, 2 + i * 3);
					body += s[0];
					y2 = s[1] + 4;
				});
				H = Math.max(H, y2);
				const x = 8 + 2 * (width + 6);
				if (heads) {
					let y = 6;
					show.forEach((p) => { const z = head(x, y, width, names[p]); body += z[0]; y = z[1] + 5; });
					if (o.leg) { body += legend(x, y, width); y += 14; }
					H = Math.max(H, y);
				} else if (o.leg) { body += legend(8, H + 1, w - 16); H += 15; }
			}
		}
		H += 6;
		return '<svg class="wire" data-chart viewBox="0 0 ' + w + ' ' + H + '" style="aspect-ratio:' + w + '/' + H + ';--r:' + (w / H).toFixed(3) + '" role="img" aria-label="今の設定での仕上がりの形">'
			+ '<rect x=".5" y=".5" width="' + (w - 1) + '" height="' + (H - 1) + '" fill="#fff" stroke="var(--wire-frame)"/>' + body + '</svg>';
	};

	imp.wireHot = function (root, key) {
		root.querySelectorAll('.wire [data-p]').forEach((e) => e.classList.toggle('hot', !!key && e.dataset.p === key));
		root.querySelectorAll('.wire').forEach((e) => e.classList.toggle('hot', key === 'cols'));
	};
})();
