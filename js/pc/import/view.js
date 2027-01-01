/* js/pc/import/view.js — 画像を選ぶ・読み取る・結合画像の、画面の部品。UmaExam の画面と UmaStar の③が使う。
 * どの部品も「置き場の要素を渡すと中身を作り、描き直す関数を返す」形。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const imp = UmaPc.imp = UmaPc.imp || {};
	const view = imp.view = {};

	/** タグ名・属性・中身（文字列か要素）から要素を作る */
	const h = view.h = function (tag, attrs) {
		const el = document.createElement(tag);
		Object.keys(attrs || {}).forEach((k) => {
			const v = attrs[k];
			if (v === null || v === undefined || v === false) return;
			if (k === 'class') el.className = v;
			else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
			else el.setAttribute(k, v === true ? '' : v);
		});
		for (let i = 2; i < arguments.length; i++) {
			[].concat(arguments[i]).forEach((c) => { if (c !== null && c !== undefined && c !== false) el.append(c); });
		}
		return el;
	};

	view.button = function (text, cls, onClick, attrs) {
		return h('button', Object.assign({ type: 'button', class: cls, onclick: onClick }, attrs || {}), text);
	};

	/** 切り替えのボタンの並び。items は [値, 字] */
	view.seg = function (items, current, onPick, cls) {
		return h('span', { class: 'u-seg' + (cls ? ' ' + cls : '') }, items.map((it) =>
			view.button(it[1], '', () => onPick(it[0]), { 'aria-pressed': String(current === it[0]), disabled: !!it[2] })));
	};

	view.check = function (label, checked, onChange, opts) {
		const o = opts || {};
		const input = h('input', { type: 'checkbox', disabled: o.disabled, onchange: (e) => onChange(e.target.checked) });
		input.checked = !!checked;
		return h('label', { class: 'ck' + (o.disabled ? ' dis' : '') }, input,
			h('span', {}, label, o.note ? h('small', {}, '（' + o.note + '）') : null));
	};

	/* 中身が変わったときだけ作り直す（押している途中のボタンや、開いている要素を失わないように） */
	view.keyed = function (el, key, build) {
		if (el.umaKey === key) return false;
		el.umaKey = key;
		el.textContent = '';
		build();
		return true;
	};

	/** 1人分の画像を見る小窓。1枚ずつ外せる。urlOf(file) は小さい画の URL、add() は「＋ 追加」 */
	view.imagesPop = function (model, shell, k, from, urlOf, add) {
		shell.openPop(model.labels()[k] + 'の画像', (body) => {
			const list = h('div', { class: 'imgl' });
			const draw = () => {
				list.textContent = '';
				model.loose(k).forEach((x, i) => list.append(h('figure', {}, h('img', { src: urlOf(x.file), alt: (i + 1) + '枚目' }),
					view.button('×', 'u-btn s', () => {
						model.removeImage(k, x.idx);
						if (model.loose(k).length) draw(); else shell.closePop();
					}, { 'aria-label': (i + 1) + '枚目を外す' }))));
			};
			body.append(h('style', {}, '.imgl{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}'
				+ '.imgl figure{position:relative;margin:0;min-width:0}.imgl img{display:block;width:100%;height:200px;object-fit:contain;border:1px solid var(--color-line)}'
				+ '.imgl .u-btn{position:absolute;top:2px;right:2px;min-width:34px;height:34px;justify-content:center;background:var(--color-surface)}'
				// ボタンのそばに出すとき（PC版）は、画を小さくして「＋ 追加」まで一度に見せる
				+ '.pc>#pop.drop .imgl{grid-template-columns:repeat(4,1fr)}.pc>#pop.drop .imgl img{height:130px}'),
			list, view.button('＋ 追加', 'u-btn lg', () => { shell.closePop(); add(); }));
			draw();
		}, undefined, { anchor: from, width: 420 });
	};

	/* ---- 画像の枠（親Aセット・親Bセットの3人ずつ） ---- */
	view.slots = function (root, model, shell, hooks) {
		const urls = new Map();   // File → 小さい画の URL
		const thumb = (f) => {
			if (!urls.has(f)) urls.set(f, URL.createObjectURL(f));
			return urls.get(f);
		};
		const box = h('div', { class: 'sets' });
		root.append(box);
		let undoLast = null;

		function offerUndo(text, undo) {
			if (!undo) return;
			undoLast = () => { undoLast = null; undo(); if (hooks && hooks.onUndo) hooks.onUndo(); };
			shell.toast(text, { action: '元に戻す', onAction: () => { if (undoLast) undoLast(); } });
			if (hooks && hooks.onUndo) hooks.onUndo();
		}

		function pick(k) {
			const input = h('input', { type: 'file', accept: 'image/*', multiple: true });
			input.onchange = () => { model.add(k, input.files); };
			input.click();
		}

		/** 小さい画を押したときの小窓。1枚ずつ外す */
		const openImages = (k, from) => view.imagesPop(model, shell, k, from, thumb, () => pick(k));

		function slot(k, next, busy) {
			const files = model.files(k), label = model.labels()[k];
			const has = files.length > 0;
			const empty = !has && hooks && hooks.empty ? hooks.empty() : '';   // 空の枠に出す字（あれば、押しても画像を選ばない）
			const el = h('div', {
				class: 'slot' + (has ? ' has' : '') + (next ? ' next' : ''), 'data-slot': k,
				onclick: (e) => {
					if (busy || empty || e.target.closest('.x2')) return;
					const t = e.target.closest('.thumbs'); if (t && model.loose(k).length) openImages(k, e.target.closest('img') || t); else pick(k);
				},
				ondragover: (e) => { if (busy) return; e.preventDefault(); e.stopPropagation(); el.classList.add('over'); },
				ondragleave: () => el.classList.remove('over'),
				ondrop: (e) => {
					e.preventDefault(); e.stopPropagation(); el.classList.remove('over');
					model.add(k, Array.from(e.dataTransfer.files).filter((f) => /^image\//.test(f.type)));
				}
			},
			h('div', { class: 'sh' }, h('b', {}, label),
				has ? view.button('×', 'x2', (e) => { e.stopPropagation(); offerUndo(label + 'の画像を外しました', model.removePerson(k)); },
					{ 'aria-label': label + 'を外す', disabled: busy }) : null));
			if (has) {
				const shown = model.shownCount(k);
				el.append(h('div', { class: 'thumbs' }, files.slice(0, 8).map((f) => h('img', { src: thumb(f), alt: '' }))),
					view.button(shown ? shown + '枚　＋ 追加' : '動画の画像　＋ 追加', 'sub', null, { disabled: busy }));
			} else el.append(empty ? h('span', { class: 'sub' }, empty) : view.button('＋ 画像を選ぶ', 'add', null, { disabled: busy }));
			return el;
		}

		function update() {
			const locked = [model.locked(0), model.locked(3)], importing = model.importLocked();
			const all = [0, 1, 2, 3, 4, 5].map((k) => model.files(k));
			const next = model.anyImages() || (hooks && hooks.noNext && hooks.noNext()) ? -1 : 0;
			const key = JSON.stringify([locked, importing, hooks && hooks.headKey ? hooks.headKey() : '', all.map((list) => list.map((f) => f.name + f.size))]);
			view.keyed(box, key, () => {
				[0, 1].forEach((s) => {
					const any = [0, 1, 2].some((r) => model.hasImages(s * 3 + r));
					const busy = locked[s];
					box.append(h('div', { class: 'set s' + 'AB'[s] },
						h('div', { class: 'gh' }, h('b', {}, model.setLabel(s)),
							hooks && hooks.head ? hooks.head(s, importing) : null,
							view.button('画像をリセット', 'u-btn s q', () => offerUndo(model.setLabel(s) + 'の画像をリセットしました', model.clearSet(s)), { disabled: busy || !any })),
						h('div', { class: 'slots' }, [0, 1, 2].map((r) => slot(s * 3 + r, s * 3 + r === next, busy)))));
				});
				// もう使わない小さい画は手放す
				const live = new Set([].concat.apply([], all));
				urls.forEach((u, f) => { if (!live.has(f)) { URL.revokeObjectURL(u); urls.delete(f); } });
			});
		}
		return { update: update, hasUndo: () => !!undoLast, undo: () => { if (undoLast) undoLast(); } };
	};

	/* ---- 読み取るボタンと進み具合 ---- */
	view.runBox = function (root, model, note, queue) {
		const box = h('div', { class: 'run' });
		root.append(box);
		/* queue（読み取りの順番待ち。UmaExam の PC版だけ）があるときは、する処理のチェックと「開始する」。読み取り中も次の分を並べられる */
		function queued() {
			const b = model.busy(), on = queue.running() || queue.waiting(), paused = queue.paused(), startable = queue.startable().length > 0;
			const prog = paused || (b.busy && !b.video);
			const text = note ? note() : '';
			view.keyed(box, JSON.stringify([on, paused, prog, startable, queue.ocr(), queue.stitch(), text]), () => {
				if (prog) box.append(h('div', { class: 'prog', role: 'status' }, h('b', {}), h('i', {}, h('u', {}))));
				if (text && !on) box.append(h('span', { class: 'stale' }, text));
				box.append(h('div', { class: 'row what' },
					view.check('OCR処理', queue.ocr(), (v) => queue.setOption('ocr', v)),
					view.check('画像結合', queue.stitch(), (v) => queue.setOption('stitch', v)),
					h('span', { class: 'sp' }),
					on ? view.button('やめる', 'u-btn s', () => queue.stop(), { 'data-run': 'stop' }) : null),
					view.button('開始する', 'go' + (startable ? ' on' : ''), () => queue.start(), { disabled: !startable, 'data-run': 'start' }));
			});
			if (prog) {
				const pct = b.video ? 0 : b.pct;
				box.querySelector('.prog b').textContent = paused ? '取り込みが終わるまで一時停止中' : (b.text || '読み取り中…') + '　' + pct + '%';
				box.querySelector('.prog i').hidden = paused;
				box.querySelector('.prog u').style.width = pct + '%';
			}
		}
		if (queue) return queued;
		return function () {
			const b = model.busy(), any = model.anyImages();
			const text = note ? note() : '';
			const key = JSON.stringify([b.busy, b.video, any, text]);
			view.keyed(box, key, () => {
				if (b.busy && !b.video) {
					box.append(h('div', { class: 'prog', role: 'status' }, h('b', {}), h('i', {}, h('u', {}))));
					return;
				}
				if (text) box.append(h('span', { class: 'stale' }, text));
				box.append(view.button('OCR処理＋画像結合を開始する', 'go' + (any ? ' on' : ''), () => model.run(true), { disabled: !any || b.busy, 'data-run': 'stitch' }),
					view.button('OCR処理を開始する', 'u-btn lg', () => model.run(false), { disabled: !any || b.busy, 'data-run': 'ocr' }));
			});
			if (b.busy && !b.video) {
				box.querySelector('.prog b').textContent = (b.text || '読み取り中…') + '　' + b.pct + '%';
				box.querySelector('.prog u').style.width = b.pct + '%';
			}
		};
	};

	/* ---- 結合画像 ---- */
	/** セットの切り替え・大きい画・保存・コメントのコピー。opts.extra(box) で足す部品、opts.settings(box) で設定の中身 */
	view.stitch = function (root, model, shell, opts) {
		const o = opts || {};
		const box = h('div', { class: 'stitch-in' });
		root.append(box);
		let set = '', open = false;
		// 共有コードは今の画面の部品があとから出すので、変わったら描き直す（js/pc/import/share.js）
		if (UmaPc.imp.watchShare) UmaPc.imp.watchShare(() => update());
		// 保存するときの名前は今の画面の欄を借りる（大きく開いているときは、そちらへ移す）
		const name = view.saveName ? view.saveName(shell) : null;
		const nameAt = h('div', {}), nameLarge = h('div', {});
		// 片方のセットだけ失敗したときは、できた方の画を出し、失敗の文は下に添える
		const current = (list) => list.find((x) => x.id && x.id === set) || list.find((x) => x.src) || list[0];

		function body(list, cur, large) {
			const head = h('div', { class: 'ah' }, h('h3', {}, '結合画像'),
				list.length > 1 ? view.seg(list.filter((x) => x.id).map((x) => [x.id, model.setLabelById(x.id)]), cur.id, (id) => { set = id; update(true); }) : null,
				h('span', { class: 'sp' }),
				large ? view.button('閉じて★の表を見る', 'u-btn lg', close) : null);
			const picture = cur.src
				? h(large ? 'div' : 'button', { class: large ? 'vimg' : 'pic', type: large ? null : 'button', 'aria-label': large ? null : '結合画像を大きく開く', onclick: large ? null : openView },
					h('img', { alt: '結合画像', src: cur.src }), large ? null : h('span', {}, '大きく開く ⤢'))
				: null;
			// 結合できなかったセットの文は、どの画を出していても、画と同じ欄に全部出す
			const fails = list.filter((x) => x.error).map((x) => h('div', { class: 'imp-warn fail' }, x.error));
			const share = UmaPc.imp.shareParts ? UmaPc.imp.shareParts(cur.id, view) : {};
			const acts = h('div', { class: 'acts' },
				o.extra ? o.extra(large) : null,
				share.button,
				cur.download ? view.button('PNGをダウンロード', 'u-btn lg' + (large ? ' p' : ''), cur.download) : null,
				cur.zoom ? view.button('拡大', 'u-btn lg', cur.zoom) : null);
			const state = model.stitchState();
			const settings = h('div', { class: 'opts2' }, o.settings ? o.settings() : null);
			// 読み取り直しが要るときは、押せない見た目のまま、押すかカーソルを当てると理由を出す
			const why = state === 'stale' ? model.staleReason() : '';
			const refresh = view.button('画像を更新', 'u-btn', () => (why ? shell.toast(why) : model.refreshStitch()), why ? { 'aria-disabled': 'true', title: why } : { disabled: state !== 'ready' });
			const warns = cur.warnings.map((w) => h('div', { class: 'imp-warn' }, w));
			const comments = h('div', { class: 'cmts' }, cur.comments.map((c) => view.button(c.label, 'u-btn s', c.click)));
			if (large) return [head, h('div', { class: 'vb' }, picture, h('div', { class: 'vs' }, fails, acts, share.note, nameLarge, settings, refresh, warns, comments))];
			return [head, picture].concat(fails, acts, share.note, nameAt, h('details', { class: 'inl', open: true }, h('summary', {}, '結合画像の設定'), settings, refresh), warns, comments).filter(Boolean);
		}

		let overlay = null, offKey = null;
		function openView() { open = true; update(true); }
		function close() {
			open = false;
			if (overlay) { overlay.remove(); overlay = null; }
			if (name) nameAt.append(name.node);
			if (offKey) { offKey(); offKey = null; }
		}

		function update(force) {
			const list = model.stitches();
			const state = list.length ? model.stitchState() : 'none';
			if (name) { if (!name.node.parentNode) nameAt.append(name.node); name.sync(list.length > 0); }
			const key = JSON.stringify([list.map((x) => [x.id, x.src, x.error, x.warnings, x.comments.map((c) => c.label)]), state, set, o.key ? o.key() : '', model.hasResult(), model.busy().busy, open, UmaPc.imp.shareState ? list.map((x) => UmaPc.imp.shareState(x.id)) : 0]);
			if (!force && box.umaKey === key) return;
			box.umaKey = null;
			view.keyed(box, key, () => {
				if (!list.length) {
					box.append(h('div', { class: 'ah' }, h('h3', {}, '結合画像')),
						h('div', { class: 'pic none' }, view.button('結合画像を作る', 'u-btn p lg', () => model.run(true), { disabled: !model.anyImages() || model.busy().busy })));
					return;
				}
				box.append.apply(box, [].concat.apply([], body(list, current(list), false)));
			});
			if (!open || !list.length) { if (overlay) close(); return; }
			if (!overlay) {
				overlay = h('div', { class: 'view', onclick: (e) => { if (e.target === overlay) close(); } });
				root.getRootNode().querySelector('.pc').append(overlay);
				offKey = shell.onKey((e) => { if (e.key !== 'Escape') return false; close(); return true; });
			}
			overlay.textContent = '';
			overlay.append(h('div', { class: 'vw', role: 'dialog', 'aria-label': '結合画像' }, [].concat.apply([], body(list, current(list), true))));
			if (name) nameLarge.append(name.node);
		}
		return { update: update, open: openView, close: close };
	};
})();
