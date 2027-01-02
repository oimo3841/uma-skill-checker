/* js/sp/import/main.js — スマホ版の画面：画像を選ぶ所から結果まで（S2。UmaStar と UmaExam で共通）。登録の形は js/pc/README.md。
 * 読み取り・結合・登録は今のページの部品を呼ぶ（js/pc/import/model.js）。画像の枠は js/pc/import/view.js、因子一覧の動画は media.js、本育成結果と因子選択は js/pc/exam/solo.js。
 * 置き場を渡して中に作る：UmaPc.spImport.create(place, { bridge, shell, onChange })。UmaStar は③の中に置き、'sp-import' の画面も同じものを出す。
 * 照合結果の表と Deck への登録は UmaStar の名前の表を使う。UmaExam の結果の欄は、UmaExam の画面が持つ。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const HOW = ['スキルの行が1〜2行重なるように、上から下まで撮ります。', '親・祖1・祖2 の順に選びます。'];
	const HOW_VIDEO = ['親から祖2の一番下までゆっくりスクロールします。', 'スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにします。', '速すぎると、つなげられない所が出ます。取り込みは3分で止まります。'];
	/* 本育成結果・因子選択。画像と結合画像は今のページの欄が持つ */
	const SOLO = [['result', '本育成結果', 'skillres-wrap', () => window.UmaSkillResult], ['select', '因子選択', 'fsel-wrap', () => window.UmaFactorSelectPanel]];
	/* 今のページの文は、段を①②③の番号で呼ぶ。名前にして出す（UmaStar だけ。今のページの文は変えない） */
	const words = (t) => (UmaPc.umastar && UmaPc.umastar.words ? UmaPc.umastar.words(t) : t);
	const soloBusy = () => SOLO.some((x) => { const a = x[3](); return !!(a && a.busy()); });
	function soloState(x) {
		const wrap = document.getElementById(x[2]), api = x[3]();
		if (!wrap) return '';
		if (api && api.busy()) return '作成中';
		if (wrap.querySelector('.sr-result img, .sr-result canvas')) return '作成済み';
		const n = wrap.querySelectorAll('.sr-thumbs img').length;
		return n ? n + '枚' : '';
	}
	const lendCss = () => {
		if (document.getElementById('spi-lent-style')) return;
		// 借りた部品の主なボタン（保存など）は、この画面の色に合わせる（今の画面に戻すと効かない）
		const own = '#sp-root > [data-pc-lent]{--uma-control:var(--color-selected);--uma-control-hover:var(--color-selected);--uma-control-text:var(--color-selected-ink);--uma-control-edge:var(--color-selected);--uma-control-rim:0 0 0 0 transparent}';
		// 借りた帯は今のページの CSS で出る。登録のボタンは小窓の側にあるので隠し、色と形はこの画面に合わせる（今の画面に戻すと効かない）
		const css = document.createElement('style');
		css.id = 'spi-lent-style';
		css.textContent = own + '#fsel-wrap[data-us-note][data-pc-lent][slot] [data-fs-note]{display:none!important}' + '#sp-root > #deck-alpha-send-note{margin:0;min-width:0;--uma-control:var(--color-selected);--uma-control-text:var(--color-selected-ink);--uma-control-border:var(--color-line);--uma-surface:var(--color-surface);--uma-text:var(--color-ink);' +
			'--uma-success-bg:var(--color-surface);--uma-success-text:var(--color-ink);--color-green-200:var(--zone-factor-line);--uma-warn-bg:var(--color-surface);--uma-warn-text:var(--color-short);--uma-warn-border:var(--color-short);--uma-r-lg:0;--uma-r-md:0}' +
			'#sp-root > #deck-alpha-send-note > #deck-alpha-send-btn{display:none!important}#sp-root > #deck-alpha-send-note .dads-band{margin:0;padding:6px 8px}#sp-root > #deck-alpha-send-note .dads-band p{white-space:normal}#sp-root > #deck-alpha-send-note .dads-acts button{min-height:44px}';
		document.head.append(css);
	};

	async function create(place, o) {
		const special = UmaPc.page === 'special';
		await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js', 'js/pc/import/media.js', 'js/pc/exam/solo.js'].concat(special ? ['js/pc/umastar/view.js', 'js/pc/umastar/model.js', 'js/pc/umastar/names.js'] : []));
		const shell = o.shell, g = (n) => o.bridge.get(n), kit = UmaPc.imp.view, h = kit.h, model = UmaPc.imp.createModel(o.bridge), I = (n) => UmaPc.icon(n);
		const icon = (el, name) => { el.insertAdjacentHTML('afterbegin', I(name)); return el; };
		const st = { set: 0, tab: 'img', filter: 'all', q: '', desc: '', adv: false, running: false, solo: '', woke: false, seen: new Set() };
		const isVideo = () => model.mode() === 'video';

		const head = h('div', { class: 'spi-h' }), slotHost = h('div', { class: 'spi-slots' }), extra = h('div', { class: 'spi-more' }), msg = h('div', { class: 'spi-msg', role: 'status' });
		const conf = h('section', { class: 'spi-conf' }), advBox = h('section', { class: 'spi-adv' });
		const vids = h('div', { class: 'spi-vids' }), videoBox = h('div', { class: 'spi-video lent' }), videoOpts = h('div', { class: 'spi-vopts' }), modeSeg = h('span', {});
		const videoFrame = h('div', {}, videoBox, videoOpts);
		const scroll = h('div', { class: 'spi-scroll' }, head, vids, slotHost, videoFrame, extra, msg, conf, advBox);
		const bar = h('div', { class: 'spi-bar' });
		const root = h('div', { class: 'spi z-f' }, scroll, bar);
		place.append(root);
		// 動画のときは、枠から画像は選ばない（動画から取った画像が入る）
		const slots = kit.slots(slotHost, model, shell, { noNext: isVideo, empty: () => (isVideo() ? '—' : ''), headKey: () => model.mode() });
		/* 因子一覧の動画。進み具合と失敗は③に、できた結合画像は結果の小窓に、今の画面の欄を借りて出す */
		const toggles = kit.videoToggles(videoOpts, model);
		const vlender = kit.lender(shell, () => model.openTab('list'));
		const videoImg = (s) => document.querySelector('#personset-' + g('PERSON_SETS')[s].id + '-wrap .video-result img');
		function videoSync() {
			const sp = UmaPc.form() === 'sp';
			const list = sp && isVideo() && root.isConnected ? model.videoBoxes().map((el) => ({ el: el, place: videoBox })) : [];
			const w = sp && res && res.video && res.video.isConnected && videoImg(st.set) ? model.setWrap(st.set) : null;
			if (w) {
				if (w.hidden) { w.hidden = false; w.classList.remove('hidden'); }
				list.push({ el: w, place: res.video, kind: 'set' });
			}
			vlender.sync(list);
		}
		/** 動画の取り込みが終わったら、中を確かめられるように結果の小窓を開く */
		function videoArrived(work) {
			if (work) return;
			const s = [0, 1].find((i) => { const img = videoImg(i); return img && !st.seen.has(img.src); });
			[0, 1].forEach((i) => { const img = videoImg(i); if (img) st.seen.add(img.src); });
			if (s === undefined || res || st.solo || !root.clientWidth) return;
			st.set = s;
			st.tab = 'img';
			openResult();
		}
		/* 本育成結果・因子選択は、下から出る小窓の中。部品は1つを使い回す */
		const soloPart = () => h('div', {});
		const sp = { slots: soloPart(), frame: soloPart(), out: soloPart(), side: soloPart() };
		const soloBox = h('div', { class: 'spi spi-solo z-f' }, sp.frame, sp.slots, sp.side, sp.out);
		const solo = UmaPc.exam.solo(sp, model, shell);

		/* ---- 画像を選ぶ ---- */
		function drawHead() {
			if (special) head.insertAdjacentHTML('beforeend', UmaPc.umastar.zoneChip('f'));
			const how = kit.button('?', 'spi-how', () => shell.openPop('撮り方', (box) => { box.append(h('ol', { class: 'spi-howl' }, (isVideo() ? HOW_VIDEO : HOW).map((s) => h('li', {}, s)))); }), { 'aria-label': '撮り方' });
			head.append(h('h2', {}, '画像を選ぶ'), how, modeSeg);
		}
		/* 静止画｜動画・動画を選ぶ・本育成結果と因子選択の入口 */
		function drawInputs(work) {
			const video = isVideo(), states = SOLO.map(soloState);
			kit.keyed(modeSeg, JSON.stringify([video, work]), () => modeSeg.append(h('span', { class: 'u-seg', role: 'group', 'aria-label': '入れ方' },
				[[false, '静止画'], [true, '動画']].map(([v, n]) => kit.button(n, '', () => { model.setMode(v ? 'video' : 'shot'); update(); }, { 'aria-pressed': String(v === video), disabled: work && v !== video })))));
			const has = [0, 1].map((s) => [0, 1, 2].some((r) => model.hasImages(s * 3 + r)));
			vids.hidden = !video;
			if (video) kit.keyed(vids, JSON.stringify([has, work]), () => vids.append(...[0, 1].map((s) => kit.button(model.setLabel(s) + '　動画を選ぶ', 'u-btn' + (has[s] ? '' : ' p'), () => model.pickVideo(s), { disabled: work, 'data-video': s }))));
			slotHost.hidden = video && !model.anyImages();
			kit.keyed(extra, JSON.stringify([states, work]), () => extra.append(...SOLO.map((x, i) => {
				const b = kit.button(x[1], 'u-btn' + (states[i] ? ' on' : ''), () => openSolo(x), { disabled: work && !states[i], 'data-solo-open': x[0] });
				if (states[i]) b.append(h('small', {}, states[i]));
				return b;
			})));
		}
		/** 因子選択の知らせが段の番号を言うときは、借りた欄の文を隠し、名前にした文を出す */
		const fsNote = h('p', { class: 'spi-warn', role: 'status' });
		function drawFsNote() {
			const wrap = document.getElementById('fsel-wrap'), e = wrap && wrap.querySelector('[data-fs-note]');
			const t = st.solo === 'select' && e && !e.hidden && /[①②③]/.test(e.textContent) ? words(e.textContent.trim()) : '';
			if (wrap) wrap.toggleAttribute('data-us-note', !!t);
			if (fsNote.textContent !== t) fsNote.textContent = t;
			fsNote.hidden = !t;
		}
		function openSolo(x) {
			const empty = !soloState(x);
			shell.openPop(x[1], (box) => {
				lendCss();
				box.append(soloBox, fsNote);
				box.parentNode.classList.add('spi-full');
				st.solo = x[0];
			}, () => {
				const pop = soloBox.closest('#pop');
				if (pop) pop.classList.remove('spi-full');
				st.solo = '';
				solo('list', isVideo());
				soloBox.remove();
				model.openTab('list');
				update();
			});
			solo(x[0], isVideo());
			// 何も入っていなければ、押した操作のまま画像（動画）を選ぶ
			if (empty) { const b = soloBox.querySelector(isVideo() ? '[data-solo-video]' : '[data-solo="0"]'); if (b) b.click(); }
		}
		const noTierTargets = () => Object.keys(g('deckTierByName')).length === 0;
		function settings() {
			const on = g('stitchPartsShown')(), names = g('STITCH_PART_LABELS');
			return [
				kit.seg([[3, '3列'], [2, '2列']], model.cols(), (n) => { model.setCols(n); update(); }, 'wide'),
				kit.seg([[3, '3人'], [2, '親と祖1'], [1, '親だけ']], model.personsEffective(), (n) => { model.setPersons(n); update(); }, 'wide'),
				h('div', { class: 'spi-cks' }, g('STITCH_CHECK_KEYS').map((k) => kit.check(names[k], on[k], (v) => { g('setStitchPart')(k, v); model.changed(); }, { disabled: g('noPlanMode') && (k === 'roster' || k === 'sp') })))
			].concat(special && on.marker && noTierTargets() ? [h('p', { class: 'xnote' }, '対象スキルを選ぶと結合画像に分類マーカーが付きます。')] : []);
		}
		const settingsKey = () => (special ? JSON.stringify([g('stitchPartsShown')(), model.cols(), model.personsEffective(), g('noPlanMode'), special && noTierTargets()]) : '');
		function advanced() {
			const box = (id, label) => { const e = document.getElementById(id); return e ? kit.check(label, e.checked, (v) => { e.checked = v; e.dispatchEvent(new Event('change', { bubbles: true })); }) : null; };
			return [box('opt-devlog', '開発用ログ出力'), box('opt-preview', '切り出し画像のプレビュー'), special ? kit.button('誤認識の読み替え辞書', 'u-btn', dictionary) : null].filter(Boolean);
		}
		/** 読み替え辞書（中身と保存は今の画面と同じ） */
		function dictionary() {
			const d = o.bridge.dictionary;
			shell.openPop('誤認識の読み替え辞書', (box) => {
				const note = h('p', { class: 'spi-none', role: 'status' });
				const show = () => { note.textContent = d.status || ''; note.classList.toggle('spi-warn', !!d.warn); };
				const area = h('textarea', { class: 'u-input spi-dict', 'aria-label': '誤認識の読み替え辞書', placeholder: '読み間違い = 正しい名前', oninput: () => { d.set(area.value); show(); } });
				area.value = d.text;
				box.append(area, note, kit.button('辞書を削除', 'u-btn', () => { d.set(''); area.value = ''; show(); }));
				show();
			});
		}

		async function run(only) {
			if (model.busy().busy || !model.anyImages()) return;
			st.running = true;
			try {
				if (only) { await g('runImageStitching')(); model.changed(); }
				else await model.run(true);
			} finally { st.running = false; update(); }
			if (root.clientWidth && !model.errorText() && (model.hasResult() || model.stitches().length)) {
				// 片方だけ失敗したときは、できた画像のセットを先に出す
				const made = [0, 1].find((i) => (stitchOf(i) || {}).src);
				if (made !== undefined && !(stitchOf(st.set) || {}).src) st.set = made;
				st.tab = 'img';
				openResult();
			}
		}
		function drawBar(busy, work) {
			const any = model.anyImages(), done = special && (model.hasResult() || model.stitches().length > 0 || !!videoImg(0) || !!videoImg(1));
			// 動画の取り込みの進み具合は、借りている今の画面の欄が出す
			const reading = (busy.busy && !busy.video) || st.running;
			kit.keyed(bar, JSON.stringify([reading, any, done, work]), () => {
				if (reading) { bar.append(h('div', { class: 'spi-prog', role: 'status' }, h('b', {}), h('i', {}, h('u', {})))); return; }
				bar.append(h('div', { class: 'spi-acts' + (done ? ' three' : '') }, done ? kit.button('結果を見る', 'u-btn spi-see', openResult) : null,
					kit.button('結合だけ', 'u-btn', () => run(true), { disabled: !any || work, 'data-run': 'only' }), kit.button('OCR処理＋画像結合', 'u-btn p', () => run(false), { disabled: !any || work, 'data-run': 'stitch' })));
			});
			if (reading) {
				bar.querySelector('.spi-prog b').textContent = (busy.text || '読み取り中…') + (busy.busy ? '　' + busy.pct + '%' : '');
				bar.querySelector('.spi-prog u').style.width = busy.pct + '%';
			}
		}

		/* ---- 結果の小窓 ---- */
		let res = null;   // 開いている小窓の置き場
		const stale = () => { const e = document.getElementById('result-stale-note'); return model.hasResult() && e && !e.hidden ? words(e.textContent.trim()) : ''; };
		const rows = () => g('resultSkillList')().map((name) => ({ name: name, vals: model.readIndexes().map((k) => g('starsFor')(k, name)) }));
		const hit = (v) => v !== undefined;
		/** ②が空なら、行は読めたもの全部。そのときの名前と id は、各人の読み取りから引く */
		const noPlan = () => !Object.keys(g('deckSkillIdByName')()).length;
		let tags = null;
		function effectIcons() {
			const ids = Object.assign({}, ...(g('personAll') || []).filter(Boolean).map((a) => a.ids), g('deckSkillIdByName')());
			if (!tags) tags = UmaPc.umastar.makeModel(window.UmaSkillDeckCore);
			return (name) => {
				const span = h('span', { class: 'spi-ic' });
				if (ids[name] && !/^(ap|sf)-/.test(ids[name])) span.innerHTML = I('ef-' + tags.tagOf(ids[name]).ef[0]);
				return span;
			};
		}
		function setsNow() {
			const who = model.readIndexes(), stitched = model.stitches().map((x) => x.id);
			return [0, 1].filter((s) => who.some((k) => Math.floor(k / 3) === s) || stitched.includes(g('PERSON_SETS')[s].id) || videoImg(s));
		}
		const stitchOf = (s) => model.stitches().find((x) => x.id === g('PERSON_SETS')[s].id) || model.stitches().find((x) => !x.id);

		function zoom(src) {
			shell.openPop('結合画像', (box) => { box.append(h('div', { class: 'spi-zoom' }, h('img', { alt: '結合画像', src: src }))); box.parentNode.classList.add('spi-full'); }, () => { closing(); setTimeout(openResult, 0); }, { center: true });
		}
		/** 結合に失敗したセットの文（今のページは、失敗したセットの箱を全部並べる） */
		const stitchErrors = () => model.stitches().filter((x) => x.error).map((x) => x.error);
		const errorLines = () => stitchErrors().map((t) => h('p', { class: 'spi-warn' }, t));
		function imageTab(body) {
			const cur = stitchOf(st.set), note = stale();
			if (note) body.append(h('div', { class: 'spi-warn' }, note));
			// 動画から作った結合画像（今の画面の欄を、そのまま置く。「画像を更新」「色を付ける」・保存もその欄のもの）
			if (videoImg(st.set)) body.append(res.video = h('div', { class: 'spi-vres' }));
			if (!cur || !cur.src) {
				if (res.video) return;
				body.append(h('div', { class: 'spi-none' }, cur && cur.error ? h('div', {}, errorLines()) : kit.button('結合画像を作る', 'u-btn p', () => { run(true); }, { disabled: !model.anyImages() })));
				return;
			}
			const top = h('div', { class: 'spi-two spi-top three' }, kit.button('結合画像の設定', 'u-btn', () => body.querySelector('.spi-conf').scrollIntoView({ block: 'start', behavior: 'smooth' })), null);
			const paint0 = document.querySelector('[data-stitch-block="' + cur.id + '"] .stitch-color-btn');
			if (paint0) top.append(kit.button('色を付ける', 'u-btn', () => o.bridge.openStitchColor(st.set)));
			if (cur.download) top.append(kit.button('PNGをダウンロード', 'u-btn p', cur.download));
			if (!paint0) top.classList.remove('three');
			body.append(top);
			body.append(h('button', { type: 'button', class: 'spi-pic', 'aria-label': '結合画像を拡大する', onclick: () => zoom(cur.src) }, h('img', { alt: '結合画像', src: cur.src })));
			cur.warnings.forEach((w) => body.append(h('div', { class: 'spi-warn' }, w)));
			body.append(...errorLines());   // もう片方のセットの失敗の文も残す
			// 手で色を付ける（色を保存・前回の色も、今の画面の色を付ける画面の中にある）
			const acts = h('div', { class: 'spi-two' }, kit.button('拡大する', 'u-btn', () => zoom(cur.src)), cur.comments.map((c) => kit.button(c.label, 'u-btn', c.click)));
			body.append(acts, saveName.node, h('div', { class: 'spi-conf' }, h('b', {}, '結合画像の設定'), settings(), kit.button('画像を更新', 'u-btn', () => model.refreshStitch(), { disabled: model.stitchState() !== 'ready' })));
		}
		function descOf(name) {
			const d = window.UmaSkillDeckCore.screen.desc, id = g('deckSkillIdByName')()[name];
			return (d && id && d.get(id)) || '説明がありません';
		}
		/** 人ごとの数。今のページの集計の欄をそのまま出す（スキル。因子も対象なら「+数」を足す） */
		function foundCount(k) {
			const n = document.getElementById('stat-found-' + (k + 1)), f = document.getElementById('stat-found-factor-' + (k + 1));
			const plus = f && !f.hidden ? (f.textContent.match(/\d+/g) || []).reduce((a, v) => a + Number(v), 0) : 0;
			return (n ? n.textContent.trim() : '') + (plus ? '+' + plus : '');
		}
		function tableTab(body) {
			// 読んだ人は、両方のセットとも1つの表に出す。合計は2人以上のとき（今のページと同じ）
			const who = model.readIndexes(), labels = model.labels(), total = who.length >= 2, dense = who.length + (total ? 1 : 0) >= 5;
			const edge = (i) => (i > 0 && Math.floor(who[i] / 3) !== Math.floor(who[i - 1] / 3) ? ' bd' : '');
			const out = h('div', {});
			const draw = () => {
				const L = rows().map((r) => ({ name: r.name, any: r.vals.some(hit), v: r.vals }));
				const icon = effectIcons();
				const show = L.filter((r) => (st.filter === 'all' || (st.filter === 'miss' ? !r.any : r.v.some(hit) === (st.filter === 'found'))) && (!st.q || r.name.includes(st.q)));
				out.replaceChildren(h('table', { class: 'spi-t' + (dense ? ' dense' : '') }, h('thead', {}, h('tr', {}, h('th', {}, 'スキル'), who.map((k, i) => h('th', { class: edge(i).trim() }, labels[k], h('small', {}, foundCount(k)))), total ? h('th', { class: 'sum' }, '計') : null)),
					h('tbody', {}, show.map((r) => [h('tr', {}, h('td', {}, h('button', { type: 'button', class: 'spi-nm', title: r.name, 'aria-expanded': String(st.desc === r.name), onclick: () => { st.desc = st.desc === r.name ? '' : r.name; draw(); } }, icon(r.name), h('span', {}, r.name))), r.v.map((v, i) => h('td', { class: (v === null ? 'q' : 's' + (v || 0)) + edge(i) }, v === null ? '?' : v ? String(v) : '')), total ? h('td', { class: 'sum' }, String(r.v.reduce((a, v) => a + (v || 0), 0))) : null),
						st.desc === r.name ? h('tr', { class: 'spi-desc' }, h('td', { colspan: String(who.length + (total ? 2 : 1)) }, descOf(r.name))) : null]).flat().filter(Boolean))));
				if (!show.length) out.append(h('p', { class: 'spi-none' }, '該当するスキルが見つかりません'));
			};
			const note = stale();
			const search = h('input', { class: 'u-input', type: 'search', placeholder: 'スキル名で検索', 'aria-label': 'スキル名で検索', value: st.q, oninput: (e) => { st.q = e.target.value; draw(); } });
			body.append(...[note ? h('div', { class: 'spi-warn' }, note) : null, search,
				kit.seg([['all', 'すべて'], ['found', '検出あり'], ['none', '全員未検出']], st.filter === 'miss' ? 'none' : st.filter, (v) => { st.filter = v; update(); }, 'wide'),
				h('div', { class: 'spi-two' }, kit.button('★の数をコピー', 'u-btn', () => g('copyToClipboard')())), out].filter(Boolean));
			draw();
		}
		function drawResult() {
			if (!res) return;
			const sets = setsNow(), has = model.hasResult(), video = !!videoImg(0) || !!videoImg(1);
			if (!sets.includes(st.set)) st.set = sets[0] || 0;
			// 開き直して戻った結果は、表だけ（画像も結合画像も無い）
			const pic = model.anyImages() || model.stitches().length > 0 || video;
			if (!has) st.tab = 'img';
			else if (!pic) st.tab = 'tbl';
			const unsent = g('deckAlphaUnsentSets')(), cur = stitchOf(st.set);
			const L = has ? rows() : [];
			const key = JSON.stringify([sets, st.set, st.tab, st.filter, unsent, stale(), cur ? [cur.src, cur.error, cur.warnings, cur.comments.map((c) => c.label)] : null, stitchErrors(), model.stitchState(), pic, !!videoImg(st.set), settingsKey(), L.map((r) => r.vals.map((v) => (hit(v) ? v : '-'))), L.length]);
			kit.keyed(res.main, key, () => {
				const got = L.filter((r) => r.vals.some(hit)).length;
				if (has) res.main.append(kit.button('', 'spi-sum', () => { st.tab = 'tbl'; st.filter = noPlan() ? 'all' : 'miss'; update(); }));
				if (has) {
					const who = sets.map((s) => model.setLabel(s)).join('＋') + ' ';
					res.main.lastChild.append(...(noPlan() ? [h('span', {}, who + '読み取った ', h('b', {}, String(got)), '種'), h('span', {}, '一覧を見る ›')]
						: [h('span', {}, who, h('b', {}, String(got)), '/' + L.length + '種'), h('span', {}, '未所持 ', h('b', {}, String(L.length - got)), '種を見る ›')]));
				}
				res.main.append(h('div', { class: 'spi-tabs' }, [['img', '結合画像'], ['tbl', '照合結果']].map(([v, n]) => kit.button(n, '', () => { st.tab = v; st.filter = 'all'; update(); }, { 'aria-pressed': String(st.tab === v), disabled: v === 'tbl' ? !has : has && !pic }))));
				if (sets.length > 1) res.main.append(kit.seg(sets.map((s) => [s, model.setLabel(s)]), st.set, (s) => { st.set = s; update(); }, 'wide'));
				res.video = null;
				const body = h('div', { class: 'spi-body ' + st.tab });
				res.main.append(body);
				(st.tab === 'img' ? imageTab : tableTab)(body);
			});
			kit.keyed(res.act, JSON.stringify([st.set, unsent, has]), () => {
				if (!has) res.act.append(kit.button('OCR をすると Deck に登録できます', 'u-btn', null, { disabled: true }));
				else if (unsent.includes(st.set)) res.act.append(kit.button('Deck に登録する' + (setsNow().length > 1 ? '（' + model.setLabel(st.set) + '）' : ''), 'u-btn p', () => {
					// 開き直して戻った結果は、Deck の部品を起こしてから登録する（起こさないと、登録したあとの表示が変わらない）
					if (!st.woke) { st.woke = true; o.bridge.call('wakeDeckSend'); }
					g('sendSetToDeckAlpha')(st.set);
				}, { 'data-deck': st.set }));
			});
			saveName.sync(res.main.contains(saveName.node));
			res.sent.hidden = !document.querySelector('#deck-alpha-send-note .dads-band, #deck-alpha-send-note .dads-fail');
		}
		function closing() {
			if (!res) return;
			const r = res;
			res = null;
			saveName.sync(false);
			videoSync();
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
				res = { main: main, sent: sent, act: act, pop: pop, video: null, back: note ? shell.borrow(note, sent) : null };
			}, closing, { center: true });
			drawResult();
			videoSync();
		}

		function update() {
			const busy = model.busy(), work = busy.busy || st.running || soloBusy();
			UmaPc.lockSwitch(work);
			if (o.onChange) o.onChange({ any: model.anyImages(), busy: work });
			if (res && !res.main.isConnected) closing();
			drawResult();
			videoSync();
			if (st.solo) solo(st.solo, isVideo());
			drawFsNote();
			if (!root.isConnected) return;
			dev.sync(true);
			videoArrived(work);
			drawInputs(work);
			slots.update();
			videoOpts.hidden = !isVideo();
			if (isVideo()) toggles();
			root.classList.toggle('busy', work);
			const text = words([model.errorText(), model.qualityText()].filter(Boolean).join('　'));
			if (msg.textContent !== text) msg.textContent = text;
			msg.hidden = !text;
			if (special) kit.keyed(conf, settingsKey(), () => conf.append(h('b', {}, '結合画像の設定'), ...settings()));
			kit.keyed(advBox, String(st.adv), () => {
				advBox.append(kit.button('高度な解析オプション ' + (st.adv ? '▴' : '▾'), 'spi-link', () => { st.adv = !st.adv; update(); }, { 'aria-expanded': String(st.adv) }));
				if (st.adv) advBox.append(...advanced());
			});
			drawBar(busy, work);
		}
		// 保存するときの名前と開発用ログは、今の画面の欄を借りる
		/** UmaExam は開発用ログと切り出し画像の欄が1つの囲いにある。UmaStar は2つに分かれているので、中身があるほうだけを借りる */
		function devPanel() {
			if (!special) return kit.devOutput(shell);
			const L = ['dev-wrap', 'preview-wrap'].map((id) => ({ el: document.getElementById(id), box: kit.lentBox(shell, id) }));
			return { node: h('div', {}, L.map((d) => d.box.node)), sync: (on) => L.forEach((d) => d.box.sync(on && !!d.el && !d.el.classList.contains('hidden'))) };
		}
		const saveName = kit.saveName(shell), dev = devPanel();
		scroll.append(dev.node);
		drawHead();
		model.onChange(update);
		// 色を付けたあとは、今の画面の結合画像が差し替わるので描き直す
		const stitched = document.getElementById('stitch-result-content');
		if (stitched) new MutationObserver(() => update()).observe(stitched, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
		update();
		if (special) window.UmaSkillDeckCore.screen.loadSkillDescriptions().catch(() => {});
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
