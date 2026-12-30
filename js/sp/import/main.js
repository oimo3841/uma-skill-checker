/* js/sp/import/main.js — スマホ版の画面：画像を選ぶ所から結果まで（S2。UmaStar と UmaExam で共通）。登録の形は js/pc/README.md。
 * 読み取り・結合・登録は今のページの部品を呼ぶ（js/pc/import/model.js）。画像の枠は js/pc/import/view.js。
 * 置き場を渡して中に作る：UmaPc.spImport.create(place, { bridge, shell, onChange })。UmaStar は③の中に置き、'sp-import' の画面も同じものを出す。
 * 照合結果の表と Deck への登録は UmaStar の名前の表を使う。UmaExam の結果の欄は、UmaExam の画面が持つ。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const HOW = ['スキルの行が1〜2行重なるように、上から下まで撮ります。', '親・祖1・祖2 の順に選びます。'];
	const lendCss = () => {
		if (document.getElementById('spi-lent-style')) return;
		// 借りた帯は今のページの CSS で出る。登録のボタンは小窓の側にあるので隠し、色と形はこの画面に合わせる（今の画面に戻すと効かない）
		const css = document.createElement('style');
		css.id = 'spi-lent-style';
		css.textContent = '#sp-root > #deck-alpha-send-note{margin:0;min-width:0;--uma-control:var(--color-selected);--uma-control-text:var(--color-selected-ink);--uma-control-border:var(--color-line);--uma-surface:var(--color-surface);--uma-text:var(--color-ink);' +
			'--uma-success-bg:var(--color-surface);--uma-success-text:var(--color-ink);--color-green-200:var(--zone-factor-line);--uma-warn-bg:var(--color-surface);--uma-warn-text:var(--color-short);--uma-warn-border:var(--color-short);--uma-r-lg:0;--uma-r-md:0}' +
			'#sp-root > #deck-alpha-send-note > #deck-alpha-send-btn{display:none!important}#sp-root > #deck-alpha-send-note .dads-band{margin:0;padding:6px 8px}#sp-root > #deck-alpha-send-note .dads-band p{white-space:normal}#sp-root > #deck-alpha-send-note .dads-acts button{min-height:44px}';
		document.head.append(css);
	};

	async function create(place, o) {
		const special = UmaPc.page === 'special';
		await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js'].concat(special ? ['js/pc/umastar/view.js', 'js/pc/umastar/names.js'] : []));
		const shell = o.shell, g = (n) => o.bridge.get(n), kit = UmaPc.imp.view, h = kit.h, model = UmaPc.imp.createModel(o.bridge), I = (n) => UmaPc.icon(n);
		const icon = (el, name) => { el.insertAdjacentHTML('afterbegin', I(name)); return el; };
		const st = { open: false, set: 0, tab: 'img', filter: 'all', q: '', adv: false, set2: false, running: false };

		const head = h('div', { class: 'spi-h' }), slotHost = h('div', { class: 'spi-slots' }), extra = h('div', { class: 'spi-more' }), msg = h('div', { class: 'spi-msg', role: 'status' });
		const conf = h('section', { class: 'spi-conf' }), advBox = h('section', { class: 'spi-adv' });
		const scroll = h('div', { class: 'spi-scroll' }, head, slotHost, extra, msg, conf, advBox);
		const bar = h('div', { class: 'spi-bar' });
		const root = h('div', { class: 'spi z-f' }, scroll, bar);
		place.append(root);
		const slots = kit.slots(slotHost, model, shell, {});

		/* ---- 画像を選ぶ ---- */
		function drawHead() {
			if (special) head.insertAdjacentHTML('beforeend', UmaPc.umastar.zoneChip('f'));
			const how = kit.button('?', 'spi-how', () => shell.openPop('撮り方', (box) => { box.append(h('ol', { class: 'spi-howl' }, HOW.map((s) => h('li', {}, s)))); }), { 'aria-label': '撮り方' });
			head.append(h('h2', {}, '画像を選ぶ'), how, h('span', { class: 'u-seg', role: 'group', 'aria-label': '入れ方' },
				kit.button('静止画', '', null, { 'aria-pressed': 'true' }), kit.button('動画', '', null, { 'aria-pressed': 'false', disabled: true, title: '準備中' })));
			extra.append(kit.button('本育成結果', 'u-btn', null, { disabled: true, title: '準備中' }), kit.button('因子選択', 'u-btn', null, { disabled: true, title: '準備中' }));
		}
		function settings() {
			const on = g('stitchPartsShown')(), names = g('STITCH_PART_LABELS');
			return [
				kit.seg([[3, '3列'], [2, '2列']], model.cols(), (n) => { model.setCols(n); update(); }, 'wide'),
				kit.seg([[3, '3人'], [2, '親と祖1'], [1, '親だけ']], model.personsEffective(), (n) => { model.setPersons(n); update(); }, 'wide'),
				h('div', { class: 'spi-cks' }, g('STITCH_CHECK_KEYS').map((k) => kit.check(names[k], on[k], (v) => { g('setStitchPart')(k, v); model.changed(); }, { disabled: g('noPlanMode') && (k === 'roster' || k === 'sp') })))
			];
		}
		const settingsKey = () => (special ? JSON.stringify([g('stitchPartsShown')(), model.cols(), model.personsEffective(), g('noPlanMode')]) : '');
		function advanced() {
			const box = (id, label) => { const e = document.getElementById(id); return e ? kit.check(label, e.checked, (v) => { e.checked = v; e.dispatchEvent(new Event('change', { bubbles: true })); }) : null; };
			return [box('opt-devlog', '開発用ログ出力'), box('opt-preview', '切り出し画像のプレビュー')].filter(Boolean);
		}

		async function run(only) {
			if (model.busy().busy || !model.anyImages()) return;
			st.running = true;
			try {
				if (only) { await g('runImageStitching')(); model.changed(); }
				else await model.run(true);
			} finally { st.running = false; update(); }
			if (root.clientWidth && !model.errorText() && (model.hasResult() || model.stitches().length)) { st.tab = 'img'; openResult(); }
		}
		function drawBar(busy) {
			const any = model.anyImages(), done = special && (model.hasResult() || model.stitches().length > 0);
			const work = busy.busy || st.running;
			kit.keyed(bar, JSON.stringify([work, any, done]), () => {
				if (work) { bar.append(h('div', { class: 'spi-prog', role: 'status' }, h('b', {}), h('i', {}, h('u', {})))); return; }
				if (done) bar.append(kit.button('結果を見る', 'u-btn spi-see', openResult));
				bar.append(h('div', { class: 'spi-acts' }, kit.button('結合だけ', 'u-btn', () => run(true), { disabled: !any, 'data-run': 'only' }), kit.button('OCR処理＋画像結合', 'u-btn p', () => run(false), { disabled: !any, 'data-run': 'stitch' })));
			});
			if (work) {
				bar.querySelector('.spi-prog b').textContent = (busy.text || '読み取り中…') + (busy.busy ? '　' + busy.pct + '%' : '');
				bar.querySelector('.spi-prog u').style.width = busy.pct + '%';
			}
		}

		/* ---- 結果の小窓 ---- */
		let res = null;   // 開いている小窓の置き場
		const stale = () => { const e = document.getElementById('result-stale-note'); return model.hasResult() && e && !e.hidden ? e.textContent.trim() : ''; };
		const rows = () => g('resultSkillList')().map((name) => ({ name: name, vals: model.readIndexes().map((k) => g('starsFor')(k, name)) }));
		const hit = (v) => v !== undefined;
		function setsNow() {
			const who = model.readIndexes(), stitched = model.stitches().map((x) => x.id);
			return [0, 1].filter((s) => who.some((k) => Math.floor(k / 3) === s) || stitched.includes(g('PERSON_SETS')[s].id));
		}
		const stitchOf = (s) => model.stitches().find((x) => x.id === g('PERSON_SETS')[s].id) || model.stitches().find((x) => !x.id);

		function zoom(src) {
			shell.openPop('結合画像', (box) => { box.append(h('div', { class: 'spi-zoom' }, h('img', { alt: '結合画像', src: src }))); box.parentNode.classList.add('spi-full'); }, () => { closing(); setTimeout(openResult, 0); });
		}
		function imageTab(body) {
			const cur = stitchOf(st.set), note = stale();
			if (note) body.append(h('div', { class: 'spi-warn' }, note));
			if (!cur || !cur.src) {
				body.append(h('div', { class: 'spi-none' }, cur && cur.error ? h('span', { class: 'spi-warn' }, cur.error) : kit.button('結合画像を作る', 'u-btn p', () => { run(true); }, { disabled: !model.anyImages() })));
				return;
			}
			body.append(h('button', { type: 'button', class: 'spi-pic', 'aria-label': '結合画像を拡大する', onclick: () => zoom(cur.src) }, h('img', { alt: '結合画像', src: cur.src })));
			cur.warnings.forEach((w) => body.append(h('div', { class: 'spi-warn' }, w)));
			const acts = h('div', { class: 'spi-two' }, cur.download ? kit.button('PNGをダウンロード', 'u-btn p', cur.download) : null, kit.button('拡大する', 'u-btn', () => zoom(cur.src)), cur.comments.map((c) => kit.button(c.label, 'u-btn', c.click)));
			body.append(acts, h('div', { class: 'spi-conf' }, h('b', {}, '結合画像の設定'), settings(), kit.button('画像を更新', 'u-btn', () => model.refreshStitch(), { disabled: model.stitchState() !== 'ready' })));
		}
		function tableTab(body) {
			const who = model.readIndexes().filter((k) => Math.floor(k / 3) === st.set), labels = model.labels(), all = model.readIndexes();
			const out = h('div', {});
			const draw = () => {
				const L = rows().map((r) => ({ name: r.name, any: r.vals.some(hit), v: who.map((k) => r.vals[all.indexOf(k)]) }));
				const show = L.filter((r) => (st.filter === 'all' || (st.filter === 'miss' ? !r.any : r.v.some(hit) === (st.filter === 'found'))) && (!st.q || r.name.includes(st.q)));
				out.replaceChildren(h('table', { class: 'spi-t' }, h('thead', {}, h('tr', {}, h('th', {}, 'スキル'), who.map((k, i) => h('th', {}, labels[k], h('small', {}, String(L.filter((r) => hit(r.v[i])).length)))), h('th', {}, '計'))),
					h('tbody', {}, show.map((r) => h('tr', {}, h('td', {}, r.name), r.v.map((v) => h('td', { class: v === null ? 'q' : 's' + (v || 0) }, v === null ? '?' : v ? String(v) : '')), h('td', { class: 'sum' }, r.v.some(hit) ? String(r.v.reduce((a, v) => a + (v || 0), 0)) : ''))))));
				if (!show.length) out.append(h('p', { class: 'spi-none' }, '該当するスキルが見つかりません'));
			};
			const note = stale();
			const search = h('input', { class: 'u-input', type: 'search', placeholder: 'スキル名で検索', 'aria-label': 'スキル名で検索', value: st.q, oninput: (e) => { st.q = e.target.value; draw(); } });
			body.append(...[note ? h('div', { class: 'spi-warn' }, note) : null, search,
				kit.seg([['all', 'すべて'], ['found', '検出あり'], ['none', '全員未検出']], st.filter === 'miss' ? 'none' : st.filter, (v) => { st.filter = v; update(); }, 'wide'),
				out, h('div', { class: 'spi-two' }, kit.button('★の数をコピー', 'u-btn', () => g('copyToClipboard')()))].filter(Boolean));
			draw();
		}
		function drawResult() {
			if (!res) return;
			const sets = setsNow(), has = model.hasResult();
			if (!sets.includes(st.set)) st.set = sets[0] || 0;
			if (!has) st.tab = 'img';
			const unsent = g('deckAlphaUnsentSets')(), cur = stitchOf(st.set);
			const L = has ? rows() : [];
			const key = JSON.stringify([sets, st.set, st.tab, st.filter, unsent, stale(), cur ? [cur.src, cur.error, cur.warnings, cur.comments.map((c) => c.label)] : null, model.stitchState(), settingsKey(), L.map((r) => r.vals.map((v) => (hit(v) ? v : '-'))), L.length]);
			kit.keyed(res.main, key, () => {
				const got = L.filter((r) => r.vals.some(hit)).length;
				if (has) res.main.append(kit.button('', 'spi-sum', () => { st.tab = 'tbl'; st.filter = 'miss'; update(); }));
				if (has) res.main.lastChild.append(h('span', {}, sets.map((s) => model.setLabel(s)).join('＋') + ' ', h('b', {}, String(got)), '/' + L.length + '種'), h('span', {}, '未所持 ', h('b', {}, String(L.length - got)), '種を見る ›'));
				if (sets.length > 1) res.main.append(kit.seg(sets.map((s) => [s, model.setLabel(s)]), st.set, (s) => { st.set = s; update(); }, 'wide'));
				res.main.append(h('div', { class: 'spi-tabs' }, [['img', '結合画像'], ['tbl', '照合結果']].map(([v, n]) => kit.button(n, '', () => { st.tab = v; st.filter = 'all'; update(); }, { 'aria-pressed': String(st.tab === v), disabled: v === 'tbl' && !has }))));
				const body = h('div', { class: 'spi-body' });
				res.main.append(body);
				(st.tab === 'img' ? imageTab : tableTab)(body);
			});
			kit.keyed(res.act, JSON.stringify([st.set, unsent, has]), () => {
				if (!has) res.act.append(kit.button('OCR をすると Deck に登録できます', 'u-btn', null, { disabled: true }));
				else if (unsent.includes(st.set)) res.act.append(kit.button('Deck (αテスト)に登録する' + (setsNow().length > 1 ? '（' + model.setLabel(st.set) + '）' : ''), 'u-btn p', () => g('sendSetToDeckAlpha')(st.set), { 'data-deck': st.set }));
			});
			res.sent.hidden = !document.querySelector('#deck-alpha-send-note .dads-band, #deck-alpha-send-note .dads-fail');
		}
		function closing() {
			if (!res) return;
			const r = res;
			res = null;
			if (r.back) r.back();
			r.pop.classList.remove('spi-full');
		}
		function openResult() {
			if (res || !special) return;
			shell.openPop('UmaStar の結果', (box) => {
				lendCss();
				const main = h('div', { class: 'spi-main' }), sent = h('div', { class: 'spi-sent' }), act = h('div', { class: 'spi-act' });
				box.append(h('div', { class: 'spi spi-res z-f' }, main, h('div', { class: 'spi-foot' }, sent, act)));
				const pop = box.parentNode;
				pop.classList.add('spi-full');
				const note = document.getElementById('deck-alpha-send-note');
				res = { main: main, sent: sent, act: act, pop: pop, back: note ? shell.borrow(note, sent) : null };
			}, closing);
			drawResult();
		}

		function update() {
			const busy = model.busy(), work = busy.busy || st.running;
			UmaPc.lockSwitch(work);
			if (o.onChange) o.onChange({ any: model.anyImages(), busy: work });
			if (res && !res.main.isConnected) closing();
			drawResult();
			if (!root.isConnected) return;
			slots.update();
			root.classList.toggle('busy', work);
			const text = [model.errorText(), model.qualityText()].filter(Boolean).join('　');
			if (msg.textContent !== text) msg.textContent = text;
			msg.hidden = !text;
			if (special) kit.keyed(conf, settingsKey(), () => conf.append(h('b', {}, '結合画像の設定'), ...settings()));
			kit.keyed(advBox, String(st.adv), () => {
				advBox.append(kit.button('高度な解析オプション ' + (st.adv ? '▴' : '▾'), 'spi-link', () => { st.adv = !st.adv; update(); }, { 'aria-expanded': String(st.adv) }));
				if (st.adv) advBox.append(...advanced());
			});
			drawBar(busy);
		}
		drawHead();
		model.onChange(update);
		update();
		return { update: update, openResult: openResult, any: () => model.anyImages(), el: root, icon: icon };
	}

	UmaPc.spImport = { create: create };
	let screen = null;
	UmaPc.screen('sp-import', {
		async mount(ctx) {
			ctx.body.classList.add('us');
			screen = await create(ctx.body, { bridge: ctx.bridge, shell: ctx.shell });
		},
		refresh() { if (screen) screen.update(); }
	});
})();
