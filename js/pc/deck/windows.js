/* js/pc/deck/windows.js — 小窓（親・祖・スキル・衣装・セット・本育成の枠・数え方・2人の詳細）。中身は今の画面と同じ。
 * 小窓は積み重なり、「戻る」で前の小窓へ戻る。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const D = UmaPc.deck = UmaPc.deck || {};

	D.makeWindows = function (T) {
		const C = () => T.C, esc = (s) => T.K.esc(s);
		let stack = [], cur = null, switching = false;

		/** 画面から開いた窓は、押したボタンのそば（view.at か、上の帯の view.under）。積んだ窓は画面の真ん中 */
		function placeOf(view) {
			if (stack.length) return view.near || null;
			return view.at || (view.under ? { anchor: T.top.querySelector('[data-a="' + view.under + '"]'), width: view.width } : null);
		}
		/** view は { title, html(), bind(box) }。同じ窓の描き直しは show(view) */
		function show(view) {
			const sc = cur === view ? (T.shell.root.querySelector('#pop .pc-pop-body') || {}).scrollTop : 0;
			cur = view;
			switching = true;
			T.shell.openPop(view.title, (box) => {
				box.classList.add('d');
				const acts = (stack.length ? '<button type="button" class="u-btn" data-w="back">戻る</button>' : '') + (view.acts || '');
				box.innerHTML = view.html() + (acts ? '<div class="d-acts2">' + acts + '</div>' : '');
				box.querySelectorAll('[data-w="back"]').forEach((b) => { b.onclick = back; });
				if (view.bind) view.bind(box);
				box.scrollTop = sc || 0;
				// いま選んでいる物が見える位置まで送る
				const on = !sc && view.shown && box.querySelector(view.shown);
				if (on) box.scrollTop = Math.max(0, UmaPc.rect(on).bottom - UmaPc.rect(box).bottom + 8);
			}, () => { if (!switching) { stack = []; cur = null; } }, placeOf(view));
			switching = false;
		}
		/** 新しい窓。今の窓があれば積む */
		function nav(view) { if (cur) stack.push(cur); show(view); }
		function open(view) { stack = []; cur = null; show(view); }
		function back() { const v = stack.pop(); if (v) show(v); else T.shell.closePop(); }
		const redraw = () => { if (cur) show(cur); };
		/** 別の窓から呼ぶときは積み、画面から呼ぶときは新しく開く */
		const go = (view) => (cur && !T.shell.root.querySelector('#pop').hidden ? nav : open)(view);
		const close = () => T.shell.closePop();

		const star = (v) => T.K.starText(v);
		const fzHtml = (p) => '<div class="d-fz"><span class="b" title="青因子">' + esc(T.K.blueText(p.blue)) + '</span><span class="r" title="赤因子">' + esc(T.K.redText(p.red)) + '</span><span class="g" title="緑因子">' + esc(T.K.uniqName(p.uma) || '固有') + ' ' + (p.green == null ? '—' : star(p.green)) + '</span></div>';

		/* 対象スキル（表示中のスキルのうち、基準を満たして持つもの） */
		function targetHtml(m, rows) {
			const K = T.K, c = T.c, hit = rows.filter((s) => c.M.ok(m.skills[s.id]));
			if (!hit.length) return '<span class="sub">なし</span>';
			const names = (a) => a.map((s) => '<span data-sk="' + esc(s.id) + '">' + esc(s.name) + '</span><small>' + star(m.skills[s.id]) + '</small>').join('、') || '<span class="sub">なし</span>';
			const row = (label, list, note, ph) => '<div class="d-tg"><b' + (ph == null ? '' : ' class="ph ph' + ph + '"') + '>' + label + (note ? '<small>' + note + '</small>' : '') + '</b><span>' + list + '</span></div>';
			if (c.mode === 'exam') {
				const TIER = [7, 5.6], tier = (s) => (C().effOf(c, s.id) >= TIER[0] ? 0 : C().effOf(c, s.id) >= TIER[1] ? 1 : 2);
				return [0, 1, 2].map((k) => {
					const all = rows.filter((s) => tier(s) === k); if (!all.length) return '';
					const h = C().byEff(c, all.filter((s) => c.M.ok(m.skills[s.id]))), v = all.map((s) => C().effOf(c, s.id)), hi = Math.max(...v).toFixed(2), lo = Math.min(...v).toFixed(2);
					return row('Tier ' + (k + 1), names(h), (k ? '効率' : 'sp70緑 ') + (hi === lo ? hi : hi + '〜' + lo) + '　' + h.length + '/' + all.length + '種');
				}).join('');
			}
			return K.PHASE.map((ph, k) => { const a = hit.filter((s) => s.phase === k); return a.length ? row(ph, names(a), '', k) : ''; }).join('');
		}
		const geneFor = () => (T.c.mode === 'exam' ? null : C().grows(T.c));
		/** 親（k＝0）か祖（k＝1・2）に、読めた因子を全部残した印が無いときの赤い小さい字 */
		const unreadTag = (M, p, k) => (window.UmaDeckRaceRank.unreadMember(M, p, k) ? '<span class="d-unread" data-tip="' + window.UmaDeckRaceRank.OLD_NOTE + '">' + window.UmaDeckRaceRank.OLD + '</span>' : '');

		/* ---------- 親 ---------- */
		function parentView(id) {
			return {
				get title() { const p = T.c.M.byId.get(id); return p ? T.K.fullName(p.uma) : '親'; },
				html() {
					const c = T.c, K = T.K, p = c.M.byId.get(id);
					if (!p) return '<p>この親はいません。</p>';
					const M = c.M, rows = C().targetRows(c), n = rows.filter((s) => M.ok(p.skills[s.id])).length, fam = M.fam(p), ex = c.mode === 'exam';
					const gpHtml = fam.slice(1).map((m, i) => {
						const k = i + 1, gpp = M.gpParents(m), mm = rows.filter((s) => M.ok(m.skills[s.id])).length;
						const who = m.missing ? '（消えた親）' : K.fullName(m.uma);
						const gg = gpp ? '祖' + k + 'の親：' + gpp.map((y) => esc(K.fullName(y.uma)) + ' ' + esc(K.redText(y.red))).join('／') : '祖' + k + 'の親：分からない（紐づけなし）';
						return '<div class="d-gp"><div class="row"><span><b>祖' + k + '：' + esc(who) + '</b>' + unreadTag(M, p, k) + '<br><small class="sub">' + (m.linked ? (m.missing ? '紐づけ先なし' : '登録済み ' + M.code(M.byId.get(m.id))) : 'この親と一緒に登録') + '・対象スキル' + mm + '種</small></span><span class="sp"></span>' + (m.missing ? '' : '<button type="button" class="u-btn s" data-w="det" data-v="' + k + '">詳細</button>') + '</div>' + fzHtml(m) + '<div class="sub">遺伝子 ' + esc(M.geneText(m, geneFor())) + '　' + gg + '</div></div>';
					}).join('');
					const tag = (attr, v, label, on) => '<button type="button" class="d-chip" data-w="' + attr + '" data-v="' + esc(v) + '" aria-pressed="' + on + '">' + esc(label) + '</button>';
					const sets = K.orderedSets(c.doc);
					const why = p.check ? K.checkReasons(p) : null;
					return '<div class="sub">' + M.codeFull(p) + T.own(p) + unreadTag(M, p, 0) + '</div>' + fzHtml(p) +
						(why ? '<div class="d-ck">' + (why.length ? '<b>読み取り要確認</b>　' + esc(why.join('・')) + '　' : '') + '<button type="button" class="u-btn s" data-w="fix">衣装を修正</button></div>' : '') +
						'<dl><dt>セット</dt><dd>' + (sets.map((s) => tag('set', s.id, K.setName(s), (p.sets || []).includes(s.id))).join('') || '<span class="sub">なし</span>') + '</dd>' +
						(ex ? '' : '<dt>脚質</dt><dd>' + Object.entries(K.STYLE).map(([v, t]) => tag('style', v, t, ((p.tags && p.tags.style) || []).includes(v))).join('') + '</dd>') +
						'<dt>持ち主</dt><dd>' + tag('owner', 'self', '自分', p.owner === 'self') + tag('owner', 'friend', 'フレンド', p.owner === 'friend') + '</dd>' +
						'<dt>遺伝子</dt><dd>' + esc(M.geneText(p, geneFor())) + '</dd>' +
						'<dt>対象スキル</dt><dd>表示中の' + rows.length + '種のうち' + n + '種（本人・★' + M.th + '以上）' + targetHtml(p, rows) + '</dd></dl>' +
						(window.UmaDeckRaceRank.unread(M, p) ? '<p class="sub d-oldnote">' + window.UmaDeckRaceRank.OLD_NOTE + '</p>' : '') + gpHtml;
				},
				get acts() {
					const u = T.undoRec, last = !!u && (u.added.includes(id) || u.before.some((p) => p.id === id));
					return (last ? '<button type="button" class="u-btn" data-w="undo">直前の登録を取り消す</button>' : '') + '<button type="button" class="u-btn p" data-w="pickA">親Aにする</button><button type="button" class="u-btn p" data-w="pickB">親Bにする</button><button type="button" class="u-btn" data-w="del">削除</button>';
				},
				bind(box) {
					const c = T.c, p = c.M.byId.get(id); if (!p) return;
					const on = (sel, fn) => box.querySelectorAll('[data-w="' + sel + '"]').forEach((b) => { b.onclick = () => fn(b); });
					const changed = (fn) => { T.editParent(id, fn); T.rebuild(); T.render(); redraw(); };
					// 押した結果（付ける・外す）を決めてから、保存の側にも同じ結果をかける
					const put = (a, v, on) => { const i = a.indexOf(v); if (on && i < 0) a.push(v); else if (!on && i >= 0) a.splice(i, 1); };
					on('set', (b) => { const v = b.dataset.v, has = !(p.sets || []).includes(v); changed((q) => put(q.sets || (q.sets = []), v, has)); });
					on('style', (b) => { const v = b.dataset.v, has = !((p.tags && p.tags.style) || []).includes(v); changed((q) => { q.tags = q.tags || {}; put(q.tags.style || (q.tags.style = []), v, has); }); });
					on('owner', (b) => { const v = b.dataset.v; changed((q) => { q.owner = v; }); });
					on('det', (b) => member(p, +b.dataset.v));
					on('pickA', () => { close(); T.pick('A', id); }); on('pickB', () => { close(); T.pick('B', id); });
					on('fix', () => { const k = p.uma ? (p.gp || []).findIndex((g) => g.link == null && !g.uma) : -1; nav(costumeView(p.id, k)); });
					on('del', (b) => nav(Object.assign(deleteView(id), { near: { anchor: b, width: 360 } })));
					on('undo', async () => {
						let ok = false;
						try { ok = await T.K.undoLast(T.undoRec && T.undoRec.id); } catch (e) { /* 下の知らせ */ }
						close(); await T.reload(); T.toast(ok ? '取り消しました' : '取り消せませんでした');
					});
				}
			};
		}
		function parent(p) { if (p) go(parentView(p.id)); }

		/* ---------- 祖 ---------- */
		function member(p, k) {
			const m = T.c.M.fam(p)[k];
			if (m && m.linked && !m.missing) { parent(T.c.M.byId.get(m.id)); return; }
			if (!m) { T.toast('祖がいません'); return; }
			const id = p.id;
			go({
				get title() { const q = T.c.M.byId.get(id), x = q && T.c.M.fam(q)[k]; return '祖' + k + '：' + (x ? (x.missing ? '（消えた親）' : T.K.fullName(x.uma)) : ''); },
				html() {
					const c = T.c, q = c.M.byId.get(id), x = c.M.fam(q)[k], rows = C().targetRows(c);
					return '<div class="sub">' + esc(T.K.charaName(q.uma)) + ' の祖</div>' + fzHtml(x) + (q.check && !x.linked ? '<button type="button" class="u-btn s" data-w="fix">衣装を修正</button>' : '') +
						'<dl><dt>遺伝子</dt><dd>' + esc(c.M.geneText(x, geneFor())) + '</dd><dt>スキル</dt><dd>' + Object.keys(x.skills).length + '種</dd><dt>対象スキル</dt><dd>表示中の' + rows.length + '種のうち' + rows.filter((s) => c.M.ok(x.skills[s.id])).length + '種（★' + c.M.th + '以上）' + targetHtml(x, rows) + '</dd></dl>';
				},
				get acts() { return stack.length ? '' : '<button type="button" class="u-btn p" data-w="open">親の詳細</button>'; },
				bind(box) {
					const o = box.querySelector('[data-w="open"]'); if (o) o.onclick = () => parent(T.c.M.byId.get(id));
					const f = box.querySelector('[data-w="fix"]'); if (f) f.onclick = () => nav(costumeView(id, k - 1));
				}
			});
		}

		/* ---------- 衣装を探す ---------- */
		const kata = (t) => t.replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));
		const searchHtml = '<input class="u-input" data-w="q" type="search" placeholder="二つ名かキャラ名で探す" aria-label="二つ名かキャラ名で探す" autocomplete="off"><div class="d-cos"></div>';
		function bindSearch(box, curId, pick) {
			const all = T.K.D.costumes.slice().sort((a, b) => (a.chara + a.title).localeCompare(b.chara + b.title, 'ja'));
			const q = box.querySelector('[data-w="q"]'), list = box.querySelector('.d-cos');
			const draw = () => {
				const v = kata(q.value.trim()), hit = v ? all.filter((x) => kata('［' + x.title + '］' + x.chara).includes(v)) : [];
				list.innerHTML = v ? (hit.slice(0, 40).map((x) => '<button type="button" data-cos="' + esc(x.id) + '" aria-pressed="' + (x.id === curId) + '">［' + esc(x.title) + '］' + esc(x.chara) + '</button>').join('') + (hit.length > 40 ? '<span class="sub">ほか' + (hit.length - 40) + '件</span>' : '') || '<span class="sub">見つかりません</span>') : '';
				list.querySelectorAll('[data-cos]').forEach((b) => { b.onclick = () => pick(b.dataset.cos); });
			};
			q.oninput = draw; draw();
			setTimeout(() => q.focus(), 0);
		}
		/** 衣装を修正。k < 0 は親本人、ほかは祖の番号（gp の添字） */
		function costumeView(id, k) {
			const target = () => { const p = T.c.M.byId.get(id); return { p, t: k < 0 ? p : p.gp[k] }; };
			return {
				title: (k < 0 ? '' : '祖' + (k + 1) + 'の') + '衣装を修正',
				html() { return '<div class="sub">' + esc(T.K.fullName(target().t.uma)) + '</div>' + searchHtml; },
				bind(box) { bindSearch(box, target().t.uma, (uma) => { T.editParent(id, (q) => { (k < 0 ? q : q.gp[k]).uma = uma; }); T.rebuild(); T.render(); back(); }); }
			};
		}

		/* ---------- 消す ---------- */
		function deleteView(id) {
			return {
				title: '削除',
				acts: '<button type="button" class="u-btn p" data-w="go">削除</button>',
				html() {
					const c = T.c, p = c.M.byId.get(id), deps = T.K.dependents(c.doc, id);
					return '<p><b>' + esc(T.K.fullName(p.uma)) + '</b> ' + c.M.codeFull(p) + '</p>' + (deps.length ? '<p>' + deps.length + '人の祖になっています。消しても祖の中身は残りますが、祖の親の赤因子は分からなくなります。</p><ul>' + deps.map((q) => '<li>' + esc(T.K.fullName(q.uma)) + ' ' + c.M.code(q) + '</li>').join('') + '</ul>' : '<p>この親を消します。元に戻せません。</p>');
				},
				bind(box) {
					box.querySelector('[data-w="go"]').onclick = async () => {
						const c = T.c; let r = null, gone = null;
						const ok = await T.run(async () => { r = await window.UmaPc.deck.io.removeStored(T.K, id); gone = r.gone; }, '削除できませんでした');
						if (!ok) return;
						T.K.removeParent(c.doc, id);
						if (gone) c.doc.gone = (c.doc.gone || []).concat(gone);
						if (c.S.A === id) c.S.A = null; if (c.S.B === id) c.S.B = null;
						close(); T.rebuild(); T.render();
						T.toast('削除しました' + (r.changed.length ? '（' + r.changed.length + '人の祖に写しました）' : ''));
					};
				}
			};
		}

		/* ---------- スキル ---------- */
		function skill(s, b) {
			go({
				title: s.name, at: b ? { anchor: b, width: 360 } : null,
				html() {
					const c = T.c, K = T.K, M = c.M, ex = c.mode === 'exam', ps = C().visParents(c), rows = C().targetRows(c);
					const list = ps.map((p) => { const v = M.fam(p)[0].skills[s.id]; return { p, v: v == null ? 0 : v, go: M.gpOnly(p, s.id), t: rows.filter((x) => M.ok(p.skills[x.id])).length }; }).filter((x) => x.v !== 0 || x.go)
						.sort((a, b) => b.t - a.t || b.p.date.localeCompare(a.p.date) || b.p.no - a.p.no);
					const tags = ex ? (K.EFF[s.id] == null ? [] : ['効率 ' + K.EFF[s.id].toFixed(3)]) : [K.CAT[s.cat]].concat(s.dist.map((d) => K.DIST[d]), s.style.map((d) => K.STYLE[d]), s.surface.map((d) => K.SURF[d]));
					return '<div class="sub">' + esc(tags.join('・')) + (K.oldOnly(C().listSet(c), s.id) ? '・前回までの一覧にだけある' : '') + '／表示中の親' + ps.length + '人のうち' + list.length + '人</div><div class="d-pick">' +
						(list.map((x) => '<button type="button" data-p="' + esc(x.p.id) + '"><span>' + esc(K.charaName(x.p.uma)) + T.own(x.p) + ' <small>' + M.code(x.p) + '</small></span><span class="sub">対象スキル' + x.t + '種・' + (x.v > 0 ? '★' + x.v : x.v < 0 ? '★不明' : '祖が持つ') + '</span></button>').join('') || '<span class="sub">持っている親はいません</span>') + '</div>';
				},
				bind(box) { box.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => parent(T.c.M.byId.get(b.dataset.p)); }); }
			});
		}

		/* ---------- 本育成の6枠 ---------- */
		function slot(i) {
			const set = (uma) => { T.editPlan((pl) => { pl.slots[i] = uma; if (!T.K.planFull(pl)) pl.applied = false; }); T.render(); };
			const curUma = () => C().plan(T.c).slots[i];
			go({
				title: T.K.POS[i] + 'の衣装',
				html() { return '<div class="sub">' + esc(curUma() ? T.K.fullName(curUma()) : '未指定') + '</div>' + searchHtml; },
				get acts() { return curUma() ? '<button type="button" class="u-btn" data-w="unset">指定を外す</button>' : ''; },
				bind(box) {
					bindSearch(box, curUma(), (uma) => { set(uma); close(); });
					const u = box.querySelector('[data-w="unset"]'); if (u) u.onclick = () => { set(null); close(); };
				}
			});
		}

		/* ---------- セット ---------- */
		function sets() {
			open({
				under: 'sets', width: 560, shown: '.ropt.on',
				get title() { return T.c.mode === 'exam' ? 'セット' : 'レース/周回セット'; },
				html() {
					const c = T.c, K = T.K;
					const seg = '<span class="u-seg" role="group" aria-label="表"><button type="button" data-w="mode" data-v="star" aria-pressed="' + (c.mode !== 'exam') + '">UmaStar</button><button type="button" data-w="mode" data-v="exam" aria-pressed="' + (c.mode === 'exam') + '">UmaExam</button></span>';
					const n = c.doc.parents.filter((p) => T.K.inExamTable(c.doc, p)).length;
					const list = c.mode === 'exam' ? '<div class="rlist"><label class="ropt on"><input type="radio" name="setpick" value="exam" checked><span class="rtx"><span class="l1">技能試験</span></span><span class="rn">親' + n + '人</span></label></div>' : K.setListHtml(c.doc, C().curKey(c), { counts: true });
					return seg + list;
				},
				bind(box) {
					box.querySelectorAll('[data-w="mode"]').forEach((b) => { b.onclick = () => { T.switchMode(b.dataset.v); redraw(); }; });
					box.querySelectorAll('input[name="setpick"]').forEach((el) => { el.onchange = () => {
						const key = el.value; close();
						if (key === 'exam') return;
						if (key.startsWith('r:')) T.addRaceSet(key.slice(2));
						T.pickSet(key);
					}; });
				}
			});
		}

		/* ---------- 数え方・親を登録 ---------- */
		function count() {
			open({
				under: 'count', width: 240,
				title: '数え方',
				html() {
					const s = T.c.settings, ex = T.c.mode === 'exam';
					const chk = (k, label) => '<button type="button" class="u-check" role="checkbox" data-w="set" data-v="' + k + '" aria-checked="' + !!s[k] + '"><i>' + UmaPc.icon('check') + '</i>' + label + '</button>';
					return '<div class="d-col">' + chk('gp', '祖2人も数える') + (ex ? chk('colMax', '「最大」の列') + chk('colEff', '「効率」の列') : chk('geneRows', '遺伝子の行')) + '</div>';
				},
				bind(box) {
					box.querySelectorAll('[data-w="set"]').forEach((b) => { b.onclick = () => {
						const s = T.c.settings, k = b.dataset.v; s[k] = !s[k];
						if (k === 'colMax' && !s.colMax && T.c.S.rs === 'max') T.c.S.rs = 'def';
						if (k === 'colEff' && !s.colEff && T.c.S.rs === 'eff') T.c.S.rs = 'def';
						T.saveSettings(); T.rebuild(); T.render(); redraw();
					}; });
				}
			});
		}
		function register() {
			if (window.UmaDeckShare) return window.UmaDeckShare.open();
			open({ title: '親を登録', under: 'reg', width: 320, html: () => '<p>UmaStar・UmaExam の照合結果から登録できます。</p><p><a class="u-btn" href="special.html">UmaStar</a> <a class="u-btn" href="exam.html">UmaExam</a></p>' });
		}

		/* ---------- 2人の詳細 ---------- */
		function pair() {
			open({
				get title() { const S = T.c.S; return S.A && S.B ? '親A＋親B' : S.B ? '親B' : '親A'; },
				html() {
					const c = T.c, K = T.K, M = c.M, S = c.S, sel = C().selected(c), rows = C().covRows(c), cov = C().covered(c, rows), add = C().supAdd(c, rows), miss = C().missing(c), G = C().grows(c);
					const parts = []; [S.A, S.B].forEach((id, si) => { const p = id && M.byId.get(id); if (!p) return; M.fam(p).forEach((m, k) => parts.push('<div class="row"><span>' + K.POS[si * 3 + k] + '　' + esc(K.charaName(m.uma)) + ' <small class="sub">' + esc(K.uniqName(m.uma)) + '</small>' + unreadTag(c.M, p, k) + '</span><span class="sp"></span>' + star(m.green) + '</div>')); });
					const gsum = G.filter((g) => !g.off).map((g) => g.label + ' ★' + sel.reduce((a, p) => a + M.fam(p).reduce((b, m) => b + M.geneStar(m, g), 0), 0)).join('・') || '条件の指定なし';
					const reds = (list) => { const m = {}; list.forEach((r) => { if (!r) return; const k = K.RED[r[0]]; m[k] = (m[k] || 0) + Math.max(0, r[1]); }); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '★' + v).join('・') || 'なし'; };
					const lv1 = [], lv2 = []; let unknown = 0;
					sel.forEach((p) => M.fam(p).forEach((m, k) => { lv1.push(m.red); if (k) { const gp = M.gpParents(m); if (gp) gp.forEach((y) => lv2.push(y.red)); else unknown += 2; } }));
					return '<div class="sub">' + (C().supOn(c) ? '親' + cov.length + '＋サポカ' + add.length + '＝' : '') + (cov.length + add.length) + '/' + rows.length + '（' + (c.settings.gp ? '親＋祖' : '親だけ') + '・★' + M.th + '以上）</div>' + parts.join('') +
						'<dl>' + (c.mode === 'exam' ? '' : '<dt>遺伝子</dt><dd>' + esc(gsum) + '（6人の合計）</dd>') + '<dt>赤因子</dt><dd>親と祖：' + esc(reds(lv1)) + '<br>祖の親：' + esc(reds(lv2)) + (unknown ? '（' + unknown + '人は分からない）' : '') + '</dd><dt>未所持スキル</dt><dd>' + miss.length + '種：' + esc(miss.map((s) => s.name).join('、') || 'なし') + '</dd></dl>';
				}
			});
		}

		return { open, nav, go, back, close, redraw, show, parent, member, skill, slot, sets, count, register, pair };
	};
})();
