/* js/pc/umastar/capture.js — 取り込みの枠（因子周回の側）。画像の枠・読み取り・結合画像は js/pc/import/ の部品を置き、照合結果と登録だけをここで描く。
 * 枠は親の行の上に重なる。閉じても画像と結果は残る（持っているのは今のページ）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, REV = 'umaDeck:rev';
	/* 取り込むもの・入れ方。on: false は、まだつないでいない入口 */
	const KINDS = [['list', '因子一覧', true], ['fin', '本育成結果', false], ['fsel', '因子選択', false]];
	const MODES = [['shot', '静止画', true], ['video', '動画 β', false]];

	V.makeCapture = function (T, shell) {
		const g = (n) => T.bridge.get(n), kit = UmaPc.imp.view, h = kit.h, model = UmaPc.imp.createModel(T.bridge);
		const host = T.$('#us-imp'), st = { open: false, tab: 'person', set: 0, filter: 'found', adv: false };
		let back = null, rev = '';
		const readRev = () => { try { return localStorage.getItem(REV) || ''; } catch (e) { return ''; } };
		const text = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e.textContent.trim() : ''; };

		/* ---- 置き場 ---- */
		const head = h('div', { class: 'imp-h' }), slotHost = h('div', { class: 'imp-slots' }), warn = h('div', { class: 'imp-msg', role: 'status' });
		const res = h('section', { class: 'imp-res', 'aria-label': '照合結果' }), resBar = h('div', { class: 'imp-bar' }), resBody = h('div', { class: 'imp-rows' });
		const stitchHost = h('section', { class: 'imp-st', 'aria-label': '結合画像' }), deck = h('div', { class: 'imp-deck' }), sent = h('div', { class: 'imp-sent' });
		const foot = h('div', { class: 'imp-f' }), conf = h('div', { class: 'imp-conf' }), advBox = h('div', { class: 'imp-adv' }), only = h('span', {});
		const panel = h('section', { class: 'imp z-f', role: 'dialog', 'aria-label': '取り込み', tabindex: '-1' }, head, slotHost, warn, h('div', { class: 'imp-b' }, res, stitchHost), foot);
		const dim = h('div', { class: 'imp-dim', onclick: close });
		host.append(dim, panel);
		host.hidden = true;
		res.append(resBar, resBody, sent);
		foot.append(conf, advBox, h('span', { class: 'sp' }), only);
		const slots = kit.slots(slotHost, model, shell, {});
		const runBox = kit.runBox(foot, model);
		const stitch = kit.stitch(stitchHost, model, shell, { key: settingsKey, settings: settings, extra: (large) => (large ? deckButtons() : null) });
		stitchHost.append(deck);
		const oldSent = document.getElementById('deck-alpha-send-note');
		if (oldSent) {
			// 借りた帯は今のページの CSS で出る。登録のボタンは枠の側にあるので隠し、色と形はこの画面に合わせる（今の画面に戻すと効かない）
			const css = document.createElement('style');
			css.textContent = '#pc-root > #deck-alpha-send-note{margin:0;--uma-control:var(--color-selected);--uma-control-text:var(--color-selected-ink);--uma-control-border:var(--color-line);--uma-surface:var(--color-surface);--uma-text:var(--color-ink);' +
				'--uma-success-bg:var(--color-surface);--uma-success-text:var(--color-ink);--color-green-200:var(--zone-factor-line);--uma-warn-bg:var(--color-surface);--uma-warn-text:var(--color-short);--uma-warn-border:var(--color-short);--uma-r-lg:0;--uma-r-md:0}' +
				'#pc-root > #deck-alpha-send-note:not(.hidden){display:flex;gap:8px;align-items:stretch}#pc-root > #deck-alpha-send-note > #deck-alpha-send-btn{display:none!important}#pc-root > #deck-alpha-send-note .dads-band p{white-space:normal}#pc-root > #deck-alpha-send-note .dads-band{flex:1 1 0;min-width:0;padding:6px 8px;margin:0}' +
				'#pc-root > #deck-alpha-send-note .dads-acts button{min-height:28px;padding:0 6px;font-size:11px}#pc-root > #deck-alpha-send-note .dads-acts{gap:6px}';
			document.head.append(css);
			shell.borrow(oldSent, sent);
		}

		/* ---- 結合画像の設定（枠の下・結合画像の横・大きく開いた画で同じ物） ---- */
		function settingsKey() { return JSON.stringify([g('stitchPartsShown')(), model.cols(), model.personsEffective(), g('noPlanMode'), g('deckAlphaUnsentSets')()]); }
		function settings() {
			const on = g('stitchPartsShown')(), names = g('STITCH_PART_LABELS');
			return [
				kit.seg([[3, '3列'], [2, '2列']], model.cols(), (n) => model.setCols(n), 'wide'),
				h('div', { class: 'imp-who' }, h('span', {}, '入れる人'), kit.seg([[3, '3人'], [2, '親と祖1'], [1, '親だけ']], model.personsEffective(), (n) => model.setPersons(n), 'wide'))
			].concat(g('STITCH_CHECK_KEYS').map((k) => kit.check(names[k], on[k], (v) => { g('setStitchPart')(k, v); model.changed(); }, { disabled: g('noPlanMode') && (k === 'roster' || k === 'sp') })));
		}

		/* ---- Deck への登録 ---- */
		function deckButtons() {
			const L = g('deckAlphaUnsentSets')();
			return L.map((s) => kit.button('Deck (αテスト)に登録する' + (L.length > 1 ? '（' + model.setLabel(s) + '）' : ''), 'u-btn p lg', () => g('sendSetToDeckAlpha')(s), { 'data-deck': s }));
		}

		/* ---- 照合結果 ---- */
		const starText = (v) => (v === undefined ? '' : v === null ? '★?' : v ? '★'.repeat(v) : '★0');
		const starEl = (v, cls) => h('b', { class: cls + (v === null ? ' ask' : ''), title: v === null ? '★の数を読み取れませんでした' : null }, starText(v));
		/** 名前 → スキルの id。②が空のときは②から引けないので、読めた因子の控えで引く。因子（遺伝子・シナリオ因子）は説明が無いので外す */
		function skillIds() {
			const own = g('deckSkillIdByName')(), out = {};
			if (Object.keys(own).length) return own;
			g('personAll').forEach((all) => Object.entries(all ? all.ids : {}).forEach(([name, id]) => { if (!/^(ap|sf)-/.test(id)) out[name] = id; }));
			return out;
		}
		function rows() {
			const ids = skillIds(), who = model.readIndexes();
			return g('resultSkillList')().map((name) => ({ name: name, id: ids[name] || null, vals: who.map((k) => g('starsFor')(k, name)) }));
		}
		const nameEl = (r) => (r.id ? kit.button(r.name, 'nm', null, { 'data-a': 'sk', 'data-v': r.id, 'data-src': 'f', title: r.name }) : h('span', { class: 'nm', title: r.name }, r.name));
		function drawRows() {
			const who = model.readIndexes(), labels = model.labels(), L = rows(), sets = [0, 1].filter((s) => who.some((k) => Math.floor(k / 3) === s));
			if (!sets.includes(st.set)) st.set = sets[0] || 0;
			const pick = (key, v) => { st[key] = v; drawRows(); };
			resBar.replaceChildren(...[h('h3', {}, '照合結果'),
				kit.seg([['person', '人ごと'], ['table', '表']], st.tab, (v) => pick('tab', v)),
				st.tab === 'person' && sets.length > 1 ? kit.seg(sets.map((s) => [s, model.setLabel(s)]), st.set, (v) => pick('set', v)) : null,
				st.tab === 'table' ? kit.seg([['all', 'すべて'], ['found', '検出あり'], ['none', '全員未検出']], st.filter, (v) => pick('filter', v)) : null,
				h('span', { class: 'sp' }), kit.button('★の数をコピー', 'u-btn s', () => g('copyToClipboard')())].filter(Boolean));
			resBody.className = 'imp-rows ' + st.tab;
			if (st.tab === 'person') {
				resBody.replaceChildren(...who.filter((k) => Math.floor(k / 3) === st.set).map((k) => {
					const i = who.indexOf(k), hit = L.filter((r) => r.vals[i] !== undefined);
					return h('div', { class: 'imp-col', 'data-person': k }, h('h4', {}, labels[k], h('small', {}, hit.length + '種')), h('ul', {}, hit.map((r) => h('li', {}, nameEl(r), starEl(r.vals[i], 'sv')))));
				}));
				return;
			}
			const show = L.filter((r) => { const any = r.vals.some((v) => v !== undefined); return st.filter === 'all' || (st.filter === 'found') === any; });
			// 1画面に収まるように、行を2つに分けて横に並べる
			const half = Math.ceil(show.length / 2), sum = who.length > 1;
			const table = (part) => h('table', { class: 'imp-t' }, h('thead', {}, h('tr', {}, h('th', {}, 'スキル'), who.map((k) => h('th', { class: 'p' + 'AB'[Math.floor(k / 3)] }, labels[k])), sum ? h('th', {}, '計') : null)),
				h('tbody', {}, part.map((r) => h('tr', {}, h('td', {}, nameEl(r)), r.vals.map((v) => h('td', { class: v === null ? 'q' : 's' + (v || 0) }, v === null ? '?' : v ? String(v) : '')), sum ? h('td', { class: 'sum' }, String(r.vals.reduce((a, v) => a + (v || 0), 0))) : null))));
			resBody.replaceChildren(...(show.length ? [table(show.slice(0, half)), show.length > 1 ? table(show.slice(half)) : null].filter(Boolean) : [h('p', { class: 'lab' }, '該当するスキルが見つかりません')]));
		}

		/* ---- 描く ---- */
		function drawHead() {
			const seg = (items, cur, name) => h('span', { class: 'u-seg', role: 'group', 'aria-label': name }, items.map((x) => kit.button(x[1], '', null, { 'aria-pressed': String(x[0] === cur), disabled: !x[2], title: x[2] ? null : '準備中', 'data-imp': x[0] })));
			const chip = h('span', {});
			chip.innerHTML = V.zoneChip('f');
			const x = kit.button('', 'imp-x', close, { 'aria-label': '閉じる' });
			x.innerHTML = UmaPc.icon('close');
			head.replaceChildren(chip.firstChild, h('h2', {}, '取り込み'), seg(KINDS, 'list', '取り込むもの'), seg(MODES, 'shot', '入れ方'),
				kit.button('ウィンドウから取り込む', 'u-btn', null, { disabled: true, title: '準備中' }), h('span', { class: 'sp' }), x);
		}
		/* 左の列の入口。読み取り中は、枠を閉じていても進み具合が分かるようにする */
		let railKey = '';
		function drawRail(busy) {
			const key = busy.busy + '|' + busy.pct + '|' + st.open;
			if (key === railKey) return;
			railKey = key;
			shell.rail([
				{ id: 'still', icon: 'camera', label: busy.busy ? busy.pct + '%' : '静止画', title: busy.busy ? '読み取り中 ' + busy.pct + '%' : '静止画を取り込む', on: st.open, onClick: async () => { await shell.go('umastar'); if (st.open) close(); else open(); } },
				{ id: 'video', icon: 'movie', label: '動画', mark: 'β', title: '動画を取り込む（βテスト・準備中）', disabled: true }
			]);
		}
		function advanced() {
			const box = (id, label) => { const e = document.getElementById(id); return e ? kit.check(label, e.checked, (v) => { e.checked = v; e.dispatchEvent(new Event('change', { bubbles: true })); }) : null; };
			return [box('opt-devlog', '開発用ログ出力'), box('opt-preview', '切り出し画像のプレビュー')];
		}
		function update() {
			// 登録・取り消しで Deck の中身が変わったら、親の行を読み直す
			const now = readRev();
			if (now !== rev) { rev = now; T.fresh = new Set(T.P.map((p) => p.id)); if (T.reloadParents) T.reloadParents(); }
			const busy = model.busy();
			drawRail(busy);
			if (!st.open) return;
			const has = model.hasResult(), out = has || model.stitches().length > 0;
			panel.classList.toggle('out', out);
			panel.classList.toggle('busy', busy.busy);
			slots.update();
			runBox();
			const msg = [model.errorText(), model.qualityText(), has ? text('result-stale-note') : ''].filter(Boolean).join('　');
			if (warn.textContent !== msg) warn.textContent = msg;
			warn.hidden = !msg;
			kit.keyed(only, JSON.stringify([model.anyImages(), busy.busy]), () => only.append(kit.button('画像を結合する（OCRしない）', 'u-btn lg', () => { g('runImageStitching')(); model.changed(); }, { disabled: !model.anyImages() || busy.busy, 'data-run': 'only' })));
			conf.hidden = out;
			if (!out) kit.keyed(conf, settingsKey(), () => conf.append(h('b', {}, '結合画像の設定'), h('div', { class: 'opts2' }, settings())));
			kit.keyed(advBox, String(st.adv), () => advBox.append(...[kit.button('高度な解析オプション ' + (st.adv ? '▴' : '▾'), 'imp-link', () => { st.adv = !st.adv; update(); }, { 'aria-expanded': String(st.adv) }), st.adv ? h('div', { class: 'imp-pop' }, advanced()) : null].filter(Boolean)));
			if (!out) return;
			res.hidden = !has;
			if (has) g('wakeDeckSend')();   // 開き直して戻った結果は、これを呼ばないと登録したあとの帯が出ない（2回目からは何もしない）
			if (has) kit.keyed(resBody, JSON.stringify(rows().map((r) => [r.name, r.vals.map((v) => (v === undefined ? '-' : v))]).concat([model.readIndexes()])), drawRows);
			kit.keyed(deck, JSON.stringify(g('deckAlphaUnsentSets')()), () => deck.append(...deckButtons()));
			sent.hidden = !document.querySelector('#deck-alpha-send-note .dads-band, #deck-alpha-send-note .dads-fail');
			stitch.update();
		}
		function open() {
			if (st.open) return;
			st.open = true;
			back = shell.root.activeElement;
			T.fresh = null;
			host.hidden = false;
			update();
			panel.focus({ preventScroll: true });
		}
		function close() {
			if (!st.open) return;
			st.open = false;
			stitch.close();
			host.hidden = true;
			drawRail(model.busy());
			(back && back.isConnected ? back : shell.root.querySelector('#rail [data-id="still"]')).focus();
		}
		drawHead();
		rev = readRev();
		drawRail(model.busy());
		model.onChange(update);
		return { open: open, close: close, isOpen: () => st.open, update: update, model: model };
	};
})();
