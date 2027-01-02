/* js/pc/deck/table.js — 親の表（縮小・拡大は見える行だけ描く。全体は1枚の図）。数と並びは calc.js。 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const D = UmaPc.deck = UmaPc.deck || {};

	D.makeTable = function (T) {
		const C = () => T.C, esc = (s) => T.K.esc(s);
		let V = null;

		const ownHtml = (v) => (v ? '<i class="own">' + (v < 0 ? '?' : v) + '</i>' : '');
		/** [塗りの段, ★不明の印, 拡大の中身, 縮小の中身, 全体に描く数] */
		const R = () => window.UmaDeckRaceRank;
		const unreadCol = (c, col) => (col.kind === 'p' ? R().unread(c.M, col.p) : R().unreadMember(c.M, col.p, col.k));
		function cellInfo(c, col, sid) {
			if (col.kind === 'm') { const v = col.m.skills[sid] || 0, n = C().starOf(c, v); const t = n ? n + (v < 0 ? '?' : '') : (v < 0 ? '?' : ''); return [C().lv5(n), v < 0, t, t, t]; }
			const r = C().famSum(c, col.p, sid);
			return [C().lv5(r.n), r.unk, (c.M.gpOn ? ownHtml(r.own) : '') + (r.n ? r.n + (r.unk && c.M.th === 1 ? '?' : '') : ''), ownHtml(r.own), r.own ? (r.own < 0 ? '?' : String(r.own)) : ''];
		}
		const geneAt = (c, col, g) => (col.kind === 'p' ? c.M.geneFam(col.p, g) : c.M.geneStar(col.m, g));

		/* ---------- 空のとき ---------- */
		function emptyText(c, ps) {
			const K = T.K, P = c.doc.parents, s = C().curSet(c), ex = c.mode === 'exam';
			const act = (a, label) => ' <button type="button" class="u-btn" data-a="' + a + '">' + label + '</button>';
			if (ex && !P.some((p) => K.inExamTable(c.doc, p))) return '技能試験の親はまだいません。UmaExam の照合結果から登録できます。';
			if (P.length && !ex && !s && !P.some(K.inNoneList)) return 'UmaStar の親はまだいません。UmaStar の照合結果から登録できます。';
			if (!P.length) return 'まだ親がいません。UmaStar・UmaExam の照合結果から登録できます。' + act('data', 'バックアップ');
			if (s && !window.UmaDeckRaceRank.untouched(c.doc, s) && !P.some((p) => (p.sets || []).includes(s.id))) return 'このセットにはまだ親がいません。' + act('none', 'デフォルトで見る');
			return null;
		}

		function draw(box) {
			const c = T.c;
			V = null; box.onscroll = null;
			const ps = C().visParents(c), rows = C().visRows(c, ps), cols = C().columns(c, ps);
			let msg = emptyText(c, ps);
			if (msg === null && (!cols.length || !rows.length)) msg = '条件に合う親かスキルがありません。 <button type="button" class="u-btn" data-a="reset">絞り込みをリセット</button>';
			if (msg !== null) { box.innerHTML = '<div class="u-empty">' + msg + '</div>'; return; }
			const two = T.top.querySelector('[data-a="nb"][data-v="2"]');
			if (two) two.removeAttribute('title');
			if (T.lv === 0) overview(box, c, ps, rows, cols); else tables(box, c, ps, rows, cols);
		}

		/* ---------- 縮小・拡大 ---------- */
		function tables(box, c, ps, rows, cols) {
			const K = T.K, S = c.S, ex = c.mode === 'exam', big = T.lv === 2, M = c.M;
			const six = S.six && S.A && S.B, G = c.settings.geneRows ? C().grows(c) : [], s0 = C().listSet(c);
			const su = C().supOn(c) ? C().supIds(c) : null;
			const marks = su ? C().supMarks(c) : null;
			const showM = !ex || c.settings.colMax, showE = ex && c.settings.colEff;
			const par = six ? C().selected(c) : ps;
			const pick = six ? [] : [['A', S.A], ['B', S.B]].filter(([, id]) => id && M.byId.get(id)).map(([k, id]) => ({ k, col: { kind: 'p', p: M.byId.get(id) } }));
			const extra = (showM ? 28 : 0) + (showE ? 40 : 0) + (su ? 24 : 0);
			const gap = 8;
			let nw = 112;
			const maxNb = six ? 2 : T.nb;
			let nb = Math.max(1, Math.min(maxNb, rows.length));
			const n = cols.length + pick.length;
			const fitAt = (k) => Math.floor(((box.clientWidth - 10 - gap * (k - 1)) / k - nw - extra - 4) / Math.max(1, n));
			// 2列で枠に入らないときは1列で出す（右の表が画面の外へ出ると、後ろのスキルに気づけない）。選んだ列数は覚えたままにする
			if (!six && nb === 2 && fitAt(2) < (big ? 24 : 12)) {
				nb = 1;
				const two = T.top.querySelector('[data-a="nb"][data-v="2"]');
				if (two) two.title = 'この幅では1列で出しています';
			}
			const fit = fitAt(nb);
			/* 「縮小」は、12px あれば枠に収まるときは列を 12px にする（親A・Bの列が足されたときなど）。それより狭いと読めないので 13px のままにして横に送る。行の高さは列が 12px でも変えない */
			const cw = six ? (big ? 56 : 40) : big ? Math.max(24, Math.min(26, fit)) : fit === 12 ? 12 : Math.max(13, Math.min(18, fit));
			const rh = six ? (big ? 30 : 20) : Math.max(13, cw) + 1;
			// 右が空いているときは、長いスキル名が切れないだけ名前の列を広げる
			const spare = Math.floor((box.clientWidth - 10 - gap * (nb - 1)) / nb - nw - extra - 4 - n * cw);
			if (spare > 0) {
				const g = document.createElement('canvas').getContext('2d');
				g.font = '700 11.5px ' + getComputedStyle(box).fontFamily;
				const need = Math.ceil(rows.reduce((m, s) => (s.head ? m : Math.max(m, g.measureText(s.name).width)), 0)) + 8;
				nw = Math.max(nw, Math.min(need, nw + spare));
			}
			const per = Math.ceil(rows.length / nb);
			const counted = rows.filter((s) => !s.head && !C().isOwn(c, s.id));
			const colN = cols.map((col) => counted.reduce((t, s) => t + ((col.kind === 'p' ? M.famHas(col.p, s.id) : M.ok(col.m.skills[s.id])) ? 1 : 0), 0));
			const width = nw + extra + n * cw;
			const colgroup = '<colgroup><col data-w="' + nw + '">' + pick.map(() => '<col data-w="' + cw + '">').join('') + (showM ? '<col data-w="28">' : '') + (showE ? '<col data-w="40">' : '') + (su ? '<col data-w="24">' : '') + cols.map(() => '<col data-w="' + cw + '">').join('') + '</colgroup>';
			/* 見出しの class に「pc」は使わない（画面の枠の .pc の位置指定が当たり、右へ送ると見出しだけがずれる） */
			/* 縦書きの名前は、長いと字を小さくして、見出しの高さを変えない（css/pc/deck.css の .l6〜.l8） */
			const lenCls = (s) => { const n = Array.from(s).length; return n > 4 ? ' class="l' + Math.min(n, 8) + '"' : ''; };
			const colHead = (col, x) => {
				const uma = col.kind === 'p' ? col.p.uma : col.m.uma;
				const fr = (col.kind === 'p' ? col.p.owner : col.m.owner) === 'friend';
				const id = col.p.id, sel = col.kind === 'p' && (id === S.A || id === S.B);
				const pm = col.kind === 'p' ? c.pm.get(id) : 0;
				const pre = (pm === 1 ? '◎' : pm === 2 ? '○' : '') + (col.kind === 'm' ? col.role + ' ' : '');
				const ck = col.kind === 'p' && K.checkReasons(col.p).length ? '<em class="ck" title="読み取り要確認">！</em>' : '';
				return '<th class="who' + (fr ? ' fr' : '') + (six ? ' six' : '') + (sel ? ' on' : '') + '" title="' + esc(K.fullName(uma)) + (col.kind === 'p' ? ' ' + col.p.date : '') + '"><button type="button" data-col="' + x + '">' + (fr ? T.own({ owner: 'friend' }) : '') + ck + '<span' + lenCls(pre + T.shortName(uma)) + '>' + esc(pre + T.shortName(uma)) + '</span><em>' + colN[x] + (unreadCol(c, col) ? '<sup>＊</sup>' : '') + '</em></button></th>';
			};
			const head = (first) => '<thead><tr><th class="n">' + (first ? counted.length + '種・' + (six ? '6人' : ps.length + '人') : 'スキル') + '</th>' +
				pick.map((x) => '<th class="ab ' + x.k + '"><button type="button" data-ab="' + x.k + '" title="' + esc(K.fullName(x.col.p.uma)) + '">' + x.k + '</button></th>').join('') +
				(showM ? '<th class="sm"><button type="button" data-sort="max" title="先代を含む★の合計のうち最大。押すと大きい順" aria-pressed="' + (S.rs === 'max') + '">最大</button></th>' : '') +
				(showE ? '<th class="sm"><button type="button" data-sort="eff" title="技能試験の効率。押すと大きい順" aria-pressed="' + (S.rs === 'eff') + '">効率</button></th>' : '') +
				(su ? '<th class="sm"><button type="button" data-sort="sup" title="因子周回のサポカで得られるスキル。数字は編成の左からの番号。押すと番号順" aria-pressed="' + (S.rs === 'sup') + '">サポ</button></th>' : '') + cols.map(colHead).join('') + '</tr></thead>';
			const tint = (s, m) => (C().isOwn(c, s.id) ? ' own' : su && su.has(s.id) ? ' zs' : m ? '' : ' z0');
			const td = (col, sid, x, extraCls) => { const [lv, unk, big_, small] = cellInfo(c, col, sid); const un = !lv && !unk && R().unreadCell(K, M, col, sid); return '<td class="c' + lv + (unk ? ' unk' : '') + (un ? ' un' : '') + extraCls + '" data-x="' + x + '">' + (big ? big_ : small) + '</td>'; };
			/* 番号は UmaStar の一覧と同じ形（種類の色の数字。選び方しだいは点線の枠）。列の幅は 24px のまま: 3枚までは全部、4枚からは2枚と「＋」。全部は乗せると出る */
			const supTd = (list) => {
				if (!list) return '<td class="sm"></td>';
				const show = list.length > 3 ? list.slice(0, 2) : list;
				return '<td class="sm sup" title="' + esc(list.map((m) => m.n + '：［' + m.card.title + '］' + m.card.chara + (m.may ? '（イベントの選び方しだい）' : '')).join('\n')) + '"><span class="d-nos">' +
					show.map((m) => '<i class="d-no t' + m.type + (m.may ? ' may' : '') + '">' + m.n + '</i>').join('') + (list.length > 3 ? '<i class="d-no more">+</i>' : '') + '</span></td>';
			};
			const skillRow = (i) => {
				const s = rows[i];
				if (s.head) return '<tr class="own-head"><th class="n" colspan="' + spans + '">' + esc(s.name) + '</th></tr>';
				const mx = C().rowMaxOf(c, par, s.id), z = tint(s, mx);
				return '<tr data-r="' + i + '"' + (z === ' z0' ? ' class="z0"' : '') + '><th class="n' + z + (K.oldOnly(s0, s.id) ? ' old' : '') + (S.rs === 'cat' ? ' cb-' + s.cat : '') + '" title="' + esc(s.name) + '"><button type="button" data-ri="' + i + '" data-sk="' + esc(s.id) + '">' + esc(s.name) + '</button></th>' +
					pick.map((p) => td(p.col, s.id, -1 - (p.k === 'B'), ' ab')).join('') +
					(showM ? '<td class="sm">' + mx + '</td>' : '') + (showE ? '<td class="sm eff">' + (K.EFF[s.id] == null ? '—' : K.EFF[s.id].toFixed(big ? 3 : 2)) + '</td>' : '') +
					(su ? supTd(C().isOwn(c, s.id) ? null : marks.get(s.id)) : '') + cols.map((col, x) => td(col, s.id, x, z)).join('') + '</tr>';
			};
			const geneRow = (g, gi) => {
				const cell = (col, x, extraCls) => {
					if (g.off) return '<td class="c0 off' + extraCls + '"></td>';
					const v = geneAt(c, col, g);
					let inner = '';
					if (col.kind !== 'p') inner = v ? String(v) : '';
					else inner = (big && M.gpOn ? ownHtml(M.geneStar(M.fam(col.p)[0], g)) : '') + (v || '');
					return '<td class="c' + C().lv5(v) + extraCls + '" data-g="' + gi + '" data-x="' + x + '">' + inner + '</td>';
				};
				const mx = g.off ? '' : cols.reduce((m, col) => Math.max(m, geneAt(c, col, g)), 0);
				return '<tr class="gene"><th class="n' + (g.off ? ' off' : '') + '" title="' + esc(g.label) + 'の遺伝子の★の数"><button type="button" data-gene="' + gi + '">' + esc('遺伝子：' + g.label) + '</button></th>' +
					pick.map((p) => cell(p.col, -1 - (p.k === 'B'), ' ab')).join('') + (showM ? '<td class="sm">' + mx + '</td>' : '') + (showE ? '<td class="sm"></td>' : '') + (su ? '<td class="sm"></td>' : '') + cols.map((col, x) => cell(col, x, '')).join('') + '</tr>';
			};
			const tbl = (b) => '<table class="d-t' + (big ? ' big' : '') + ' h' + rh + '" data-w="' + width + '" data-b="' + b + '">' + colgroup + head(b === 0) + '<tbody class="genes">' + (b === 0 ? G.map(geneRow).join('') : '') + '</tbody><tbody class="rows"></tbody></table>';
			box.innerHTML = Array.from({ length: nb }, (_, b) => tbl(b)).join('');
			const size = (el) => { el.querySelectorAll('col[data-w]').forEach((x) => { x.style.width = x.dataset.w + 'px'; }); el.style.width = el.dataset.w + 'px'; };
			box.querySelectorAll('table').forEach(size);
			const bodies = [...box.querySelectorAll('tbody.rows')], spans = n + 1 + (showM ? 1 : 0) + (showE ? 1 : 0) + (su ? 1 : 0);
			const space = (h) => (h ? '<tr class="sp" data-h="' + h + '"><td colspan="' + spans + '"></td></tr>' : '');
			V = { r0: -1, r1: -1 };
			const geneH = G.length * rh;
			function update() {
				if (!V) return;
				const top = Math.max(0, box.scrollTop - geneH), h = box.clientHeight || 600;
				const r0 = Math.max(0, Math.floor(top / rh) - 10), r1 = Math.min(per, Math.ceil((top + h) / rh) + 10);
				if (r0 >= V.r0 && r1 <= V.r1) return;
				V.r0 = r0; V.r1 = r1;
				bodies.forEach((tb, b) => {
					const from = b * per, len = Math.max(0, Math.min(per, rows.length - from));
					const a = Math.min(r0, len), z = Math.min(r1, len);
					let html = space(a * rh);
					for (let i = a; i < z; i++) html += skillRow(from + i);
					tb.innerHTML = html + space((len - z) * rh);
					tb.querySelectorAll('tr.sp').forEach((tr) => { tr.style.height = tr.dataset.h + 'px'; });
				});
			}
			update();
			let raf = 0;
			box.onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
			box.onclick = (e) => {
				const t = e.target;
				const col = t.closest('[data-col]');
				if (col) { const x = cols[+col.dataset.col]; if (x.kind === 'm' && x.k) T.Win.member(x.p, x.k); else T.Win.parent(x.p); return; }
				const a = t.closest('[data-ab]'); if (a) { const id = S[a.dataset.ab]; if (id) T.Win.parent(M.byId.get(id)); return; }
				const so = t.closest('[data-sort]'); if (so) { S.rs = S.rs === so.dataset.sort ? 'def' : so.dataset.sort; T.render(); return; }
				const sk = t.closest('[data-ri]'); if (sk) { T.Win.skill(rows[+sk.dataset.ri], sk); return; }
				const gn = t.closest('[data-gene]');
				if (gn) { const g = G[+gn.dataset.gene]; if (!g.off) T.toast(g.label + 'の遺伝子の★の数' + (six ? '（1人ずつ）' : M.gpOn ? '（親＋祖2人）' : '（親だけ）')); return; }
				const cell = t.closest('td[data-x]');
				if (!cell) return;
				const x = +cell.dataset.x, column = x < 0 ? pick.find((p) => (p.k === 'B' ? -2 : -1) === x).col : cols[x];
				const tr = cell.closest('tr');
				if (cell.dataset.g != null) {
					const g = G[+cell.dataset.g];
					if (column.kind === 'm') { T.toast(column.pos + ' ' + K.charaName(column.m.uma) + '：' + g.label + 'の遺伝子 ★' + M.geneStar(column.m, g)); return; }
					const f = M.fam(column.p);
					T.toast(K.charaName(column.p.uma) + '：' + g.label + 'の遺伝子 ★' + geneAt(c, column, g) + '（親 ★' + M.geneStar(f[0], g) + (M.gpOn ? '・祖1 ★' + M.geneStar(f[1], g) + '・祖2 ★' + M.geneStar(f[2], g) : '') + '）'); return;
				}
				if (!tr.dataset.r) return;
				const s = rows[+tr.dataset.r], st = (v) => (v > 0 ? '★' + v : v < 0 ? '★不明' : 'なし');
				if (column.kind === 'm') { T.toast(column.pos + ' ' + K.charaName(column.m.uma) + '／' + s.name + '：' + st(column.m.skills[s.id])); return; }
				const r = C().famSum(c, column.p, s.id);
				T.toast(K.charaName(column.p.uma) + '／' + s.name + '：' + (M.gpOn ? '合計 ' + r.n + '（親 ' + st(r.parts[0]) + '・祖1 ' + st(r.parts[1]) + '・祖2 ' + st(r.parts[2]) + '）' : st(r.parts[0])));
			};
		}

		/* 全体の画にも、表と同じ握手の絵を描く（色は tokens.css の --friend-*） */
		let shakePaths = null;
		function shake(g, css, cx, size) {
			const v = (s, k) => (new RegExp(k + ':var\\((--[\\w-]+)\\)').exec(s) || [])[1];
			if (!shakePaths) shakePaths = [...UmaPc.icon('shake').matchAll(/<path ([^>]*)\/>/g)].map((m) => ({ fill: v(m[1], 'fill'), line: v(m[1], 'stroke'), w: +/stroke-width="([\d.]+)"/.exec(m[1])[1], d: new Path2D(/ d="([^"]+)"/.exec(m[1])[1]) }));
			g.save(); g.translate(cx - size / 2, -1); g.scale(size / 24, size / 24); g.lineJoin = 'round'; g.lineCap = 'round';
			shakePaths.forEach((p) => { if (p.fill) { g.fillStyle = css(p.fill); g.fill(p.d); } g.strokeStyle = css(p.line); g.lineWidth = p.w; g.stroke(p.d); });
			g.restore();
		}

		/* ---------- 全体 ---------- */
		function overview(box, c, ps, rows, cols) {
			const M = c.M, S = c.S;
			box.classList.add('over');
			box.onclick = null;
			box.innerHTML = '<canvas data-chart="deck-overview" role="img"></canvas><div class="d-tip" hidden></div>';
			const cv = box.querySelector('canvas'), tip = box.querySelector('.d-tip'), dpr = window.devicePixelRatio || 1;
			const W = box.clientWidth - 8, H = box.clientHeight - 6, headH = 78, nameW = 112;
			const ch = (H - headH - 8) / rows.length, cw = Math.min(60, (W - nameW - 30) / cols.length);
			cv.setAttribute('aria-label', '全体（スキル' + rows.length + '行×' + cols.length + '列）。押した所を縮小で開く');
			cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
			const g = cv.getContext('2d'); g.scale(dpr, dpr);
			const css = (n) => getComputedStyle(box).getPropertyValue(n).trim();
			const ink = css('--color-ink'), heat = [css('--color-surface'), css('--heat-lv1'), css('--heat-lv2'), css('--heat-lv3'), css('--heat-lv4'), css('--heat-lv5'), css('--heat-lv6')];
			const family = getComputedStyle(box).fontFamily;
			const su = C().supOn(c) ? C().supIds(c) : new Set();
			const par = S.six && S.A && S.B ? C().selected(c) : ps;
			const fs = Math.min(11, Math.max(7, ch * 1.6)), step = Math.max(1, Math.ceil((fs + 1) / ch));
			g.textBaseline = 'middle'; g.font = 'bold ' + fs + 'px ' + family;
			rows.forEach((s, r) => { if (s.head) { g.fillStyle = ink; g.fillRect(0, headH + r * ch, nameW + cw * cols.length, 1); g.fillText(s.name, 2, headH + r * ch + Math.max(ch, fs) / 2 + 1, nameW - 6); return; } if (C().isOwn(c, s.id)) { g.fillStyle = css('--color-subink'); if (r % step === 0) g.fillText(s.name, 2, headH + r * ch + Math.max(ch, fs) / 2, nameW - 6); return; } if (!su.has(s.id) && !C().rowMaxOf(c, par, s.id)) { g.globalAlpha = .18; g.fillStyle = css('--color-short'); g.fillRect(0, headH + r * ch, nameW + cw * cols.length, ch); g.globalAlpha = 1; } g.fillStyle = ink; if (r % step === 0) g.fillText(s.name, 2, headH + r * ch + Math.max(ch, fs) / 2, nameW - 6); if (su.has(s.id)) { g.fillStyle = css('--color-accent'); g.fillRect(nameW, headH + r * ch, cw * cols.length, Math.max(1, ch - .6)); } });
			cols.forEach((col, x) => {
				const X = nameW + x * cw, uma = col.kind === 'p' ? col.p.uma : col.m.uma, fr = (col.kind === 'p' ? col.p.owner : col.m.owner) === 'friend';
				g.save(); g.translate(X + cw / 2, headH - 4); g.rotate(-Math.PI / 2); g.textBaseline = 'middle'; g.fillStyle = ink; g.font = 'bold ' + Math.min(11, Math.max(5, cw - 2)) + 'px ' + family; g.fillText(T.shortName(uma) + (unreadCol(c, col) ? '＊' : ''), 0, 0, headH - (fr ? 20 : 6)); g.restore();
				if (fr) shake(g, css, X + cw / 2, Math.min(18, cw));
				rows.forEach((s, r) => {
					if (s.head) return;
					const [lv, unk, , , num] = cellInfo(c, col, s.id);
					const y = headH + r * ch;
					if (lv) { g.fillStyle = heat[lv]; g.fillRect(X + .5, y, Math.max(1, cw - 1), Math.max(1, ch - .6)); }
					if (!lv && !unk && ch >= 4 && R().unreadCell(T.K, c.M, col, s.id)) { if (ch >= 9 && cw >= 9) { g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = css('--color-subink'); g.font = Math.min(9, ch) + 'px ' + family; g.fillText('未', X + cw / 2, y + ch / 2); g.restore(); } }
					if (unk) { g.fillStyle = css('--color-subink'); g.fillRect(X + cw / 4, y + ch / 4, cw / 2, ch / 2); }
					// マスが小さすぎて読めないときは、色だけにする
					if (num && ch >= 9 && cw >= 9) { g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = lv ? css('--heat-lv' + lv + '-ink') : ink; g.font = 'bold ' + Math.min(10, ch) + 'px ' + family; g.fillText(num, X + cw / 2, y + ch / 2); g.restore(); }
				});
				if (col.kind === 'p' && (col.p.id === S.A || col.p.id === S.B)) { g.strokeStyle = ink; g.lineWidth = 2; g.strokeRect(X, 1, cw, H - 2); g.fillStyle = ink; g.font = 'bold 11px ' + family; g.fillText(col.p.id === S.A ? 'A' : 'B', X + 2, 8); }
			});
			g.fillStyle = heat[4];
			rows.forEach((s, r) => { if (s.head) return; const n = C().rowMaxOf(c, par, s.id); g.fillRect(nameW + cw * cols.length + 3, headH + r * ch, 26 * n / 9, Math.max(1, ch - .6)); });
			const at = (e) => { const b = UmaPc.rect(cv), x = UmaPc.px(e.clientX) - b.left, y = UmaPc.px(e.clientY) - b.top; return { c: Math.floor((x - nameW) / cw), r: Math.floor((y - headH) / ch), x, y }; };
			cv.onmousemove = (e) => {
				const a = at(e), s = rows[a.r], col = cols[a.c];
				if (!s || s.head || (!col && a.x > nameW)) { tip.hidden = true; return; }
				let t = s.name;
				if (col) { const uma = col.kind === 'p' ? col.p.uma : col.m.uma; const n = col.kind === 'p' ? C().famSum(c, col.p, s.id).n : C().starOf(c, col.m.skills[s.id]); t += '／' + T.K.charaName(uma) + '：' + (n ? '★' + n : 'なし'); }
				tip.hidden = false; tip.textContent = t;
				tip.style.left = Math.max(0, Math.min(a.x + 12, W - 260)) + 'px'; tip.style.top = Math.min(a.y + 12, H - 30) + 'px';
			};
			cv.onmouseleave = () => { tip.hidden = true; };
			cv.onclick = (e) => {
				const a = at(e); if (!rows[a.r]) return;
				T.autoLv = null; T.lv = 1; UmaPc.prefs.set('deck.lv', 1); T.render();
				const per = Math.ceil(rows.length / Math.max(1, Math.min(T.nb, rows.length)));
				box.classList.remove('over');
				box.scrollTop = Math.max(0, (a.r % per) * 20 - box.clientHeight / 2);
			};
		}
		return { draw: draw };
	};
})();
