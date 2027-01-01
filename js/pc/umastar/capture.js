/* js/pc/umastar/capture.js — 取り込みの枠（因子周回の側）。画像の枠・読み取り・結合画像・動画は js/pc/import/ の部品、
 * 本育成結果と因子選択は UmaExam と同じ js/pc/exam/solo.js を置き、照合結果と登録だけをここで描く。
 * 枠は親の行の上に重なる。閉じても画像と結果は残る（持っているのは今のページ）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, REV = 'umaDeck:rev';
	/* 取り込むもの（値は model.openTab と solo に渡すもの）・入れ方 */
	const KINDS = [['list', '因子一覧'], ['result', '本育成結果'], ['select', '因子選択']];
	const MODES = [['shot', '静止画'], ['video', '動画']];
	/* 名前の左の印。今の画面と同じ種類（②の由来の3種と因子の2種）で、形はここだけで差し替える（viewBox は 20×20） */
	const MARKS = {
		card: ['周回サポカスキル'],
		star: ['サポカ外スキル'],
		other: ['その他（親から継承）'],
		factor: ['スキルではないもの（シナリオ因子）'],
		gene: ['スキルではないもの（遺伝子）']
	};

	V.makeCapture = function (T, shell) {
		const g = (n) => T.bridge.get(n), kit = UmaPc.imp.view, h = kit.h, model = UmaPc.imp.createModel(T.bridge);
		const host = T.$('#us-imp'), st = { open: false, kind: 'list', page: 'res', tab: 'person', set: 0, filter: 'found', adv: false };
		let back = null, rev = '';
		const isVideo = () => model.mode() === 'video';
		const soloBusy = () => [window.UmaSkillResult, window.UmaFactorSelectPanel].some((a) => !!a && a.busy());
		const readRev = () => { try { return localStorage.getItem(REV) || ''; } catch (e) { return ''; } };
		const text = (id) => { const e = document.getElementById(id); return e && !e.hidden ? V.words(e.textContent.trim()) : ''; };

		/* ---- 置き場 ---- */
		const head = h('div', { class: 'imp-h' }), slotHost = h('div', { class: 'imp-slots' }), warn = h('div', { class: 'imp-msg', role: 'status' });
		const res = h('section', { class: 'imp-res', 'aria-label': '照合結果' }), resBar = h('div', { class: 'imp-bar' }), resBody = h('div', { class: 'imp-rows' });
		const stitchHost = h('section', { class: 'imp-st', 'aria-label': '結合画像' }), deck = h('div', { class: 'imp-deck' }), sent = h('div', { class: 'imp-sent' });
		const video = h('div', { class: 'imp-v' }), solo = h('div', { class: 'imp-solo' }), soloSlots = h('div', { class: 'so-s' }), soloFrame = h('div', { class: 'so-v' }), soloOut = h('div', { class: 'so-o' }), soloSide = h('div', { class: 'so-f' });
		const side = h('div', { class: 'imp-side' }), how = h('section', { class: 'imp-how', 'aria-label': '撮り方' }), fsNote = h('p', { class: 'imp-fsn', role: 'status' });
		const foot = h('div', { class: 'imp-f' }), conf = h('section', { class: 'imp-conf' }), advBox = h('div', { class: 'imp-adv' }), only = h('span', {});
		const panel = h('section', { class: 'imp z-f', role: 'dialog', 'aria-label': '取り込み', tabindex: '-1' }, head, h('div', { class: 'imp-w' }, h('div', { class: 'imp-l' }, slotHost, warn, video, solo), side), h('div', { class: 'imp-b' }, res, stitchHost), foot);
		solo.append(soloSlots, soloFrame, fsNote, soloOut);
		const dim = h('div', { class: 'imp-dim', onclick: close });
		host.append(dim, panel);
		host.hidden = true;
		res.append(resBar, resBody, sent);
		side.append(how, conf);
		foot.append(advBox, h('span', { class: 'sp' }), only, soloSide);
		/* 動画を選ぶ・取り込むボタンは、親セットの見出しに置く */
		const start = (fn, s) => { st.page = 'in'; fn(s); update(); };
		const slots = kit.slots(slotHost, model, shell, {
			noNext: isVideo,
			empty: () => (isVideo() ? '動画の画像が入ります' : ''),
			headKey: () => isVideo() + '' + model.canCapture(),
			head: (s, busy) => (isVideo() ? h('span', { class: 'vb2' },
				kit.button('動画を選ぶ', 'u-btn s' + (model.hasImages(s * 3) ? '' : ' p'), () => start(model.pickVideo, s), { disabled: busy, 'data-video': s }),
				model.canCapture() ? kit.button('ウィンドウから取り込む', 'u-btn s' + (model.hasImages(s * 3) ? '' : ' p'), () => start(model.capture, s), { disabled: busy, 'data-capture': s }) : null) : null)
		});
		const listVideo = kit.listVideo(video, model, shell);
		const drawSolo = UmaPc.exam.solo({ slots: soloSlots, frame: soloFrame, out: soloOut, side: soloSide }, model, shell);
		/* 本育成結果・因子選択の設定も右の欄へ。始めるボタンは枠の下に残す */
		side.append(soloSide.querySelector('section'));
		const run = model.run;
		model.run = async function (withStitch) {
			st.adv = false;   // 開いたままだと、出てきた結果の上に重なる
			await run(withStitch);
			if (model.hasResult() && !model.errorText()) st.page = 'res';
			update();
		};
		/* 開発用ログ・切り出し画像のプレビュー。今の画面の2つの欄を、中身があるときだけ借りる（UmaExam と違い、2つをまとめる囲いが無い） */
		const dev = ['dev-wrap', 'preview-wrap'].map((id) => ({ el: document.getElementById(id), box: kit.lentBox(shell, id) }));
		const showDev = (on) => dev.forEach((d) => d.box.sync(on && !!d.el && !d.el.classList.contains('hidden')));
		const runBox = kit.runBox(foot, model);
		/* 静止画の結合画像にも「色を付ける」を出す。開いて閉じるのは今のページの画面 */
		const stitches = model.stitches;
		model.stitches = () => stitches().map((x) => {
			const b = x.id ? document.querySelector(`#stitch-result-content > [data-stitch-block="${x.id}"] .stitch-color-btn`) : null;
			return b ? Object.assign(x, { comments: [{ label: b.textContent, click: async () => { await T.bridge.openStitchColor('AB'.indexOf(x.id)); model.changed(); } }].concat(x.comments) }) : x;
		});
		const stitch = kit.stitch(stitchHost, model, shell, { key: settingsKey, settings: () => settings(pop), extra: (large) => (large ? deckButtons() : null) });
		stitchHost.append(deck);
		/* 保存する名前の欄は今のページの CSS で出る。低い画面では、設定まで1画面に収まるように詰める */
		document.head.append(h('style', { id: 'us-name-style' }, '#fsel-wrap[data-us-note][data-pc-lent][slot] [data-fs-note]{display:none!important}@media (max-height:860px){#stitch-name-wrap[data-pc-lent="box"][slot]{margin:0!important}#stitch-name-wrap[data-pc-lent][slot] label{margin-bottom:2px}#stitch-name-wrap[data-pc-lent][slot] input{height:30px;min-height:0;padding-block:2px}#stitch-name-wrap[data-pc-lent][slot] p{margin-top:2px;line-height:1.35}}'));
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

		/* 仕上がりの形の図は、今の画面の図をそのまま借りる（設定を変えると今の画面の仕組みで形が変わる） */
		const wireHost = document.getElementById('us-stitch-wire') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'us-stitch-wire' }));
		document.head.append(h('style', { id: 'us-wire-style' }, '#us-stitch-wire:not([slot]),#us-stitch-wire .stitch-show-body{display:none}#us-stitch-wire .stitch-show{display:block;border:0;padding:0;background:none}#us-stitch-wire .stitch-wire{--u:2px;margin:0 auto}'));
		g('renderStitchPartsPanel')(wireHost, { idPrefix: 'us-' });
		const wire = kit.lentBox(shell, 'us-stitch-wire');
		wire.node.style.gridColumn = '1 / -1';
		/* 読み取ったあとは図を欄に置くと下のボタンが押し出されるので、設定の横に重ねて出す（UmaExam と同じ出し方） */
		const pop = h('div', { class: 'us-wf', hidden: true }), popNote = h('span', {}, '「画像を更新」でこの形に');
		pop.append(h('b', {}, '仕上がりの形'), wire.node, popNote);
		let popOver = false, popKeys = false;
		function drawPop() {
			const dirty = !pop.closest('.imp-conf') && model.stitches().some((x) => x.src) && model.stitchState() === 'ready';
			popNote.hidden = !dirty;
			pop.hidden = wire.node.parentNode !== pop || !(popOver || popKeys || dirty);
		}
		/** 図の置き場所。図は1つを使い回す。読み取る前は欄に置き、欄に収まらないときだけ重ねて出す方へ移す */
		function placeWire(out) {
			if (out) {
				const home = stitchHost.querySelector('.opts2');
				if (home && pop.parentNode !== home && !pop.closest('.view')) home.append(pop);
				if (wire.node.parentNode !== pop) pop.insertBefore(wire.node, popNote);
				return;
			}
			const home = conf.querySelector('.opts2');
			if (!home) return;
			home.append(wire.node, pop);
			if (side.scrollHeight > side.clientHeight) pop.insertBefore(wire.node, popNote);
		}
		const inSettings = (e) => !!(e.target && e.target.closest && e.target.closest('.imp-st .inl, .view .vs .opts2, .imp-conf .opts2'));
		shell.root.addEventListener('mouseover', (e) => { popOver = inSettings(e); drawPop(); });
		shell.root.addEventListener('focusin', (e) => { popKeys = inSettings(e) && e.target.matches(':focus-visible'); drawPop(); });
		shell.root.addEventListener('focusout', () => { popKeys = false; drawPop(); });
		window.addEventListener('resize', () => { if (!host.hidden && !panel.classList.contains('out')) { placeWire(false); drawPop(); } });
		/** 設定の部品に触れている間、図の当たる所を光らせる */
		const hot = (el, key) => {
			const set = (on) => wireHost.querySelectorAll('[data-stitch-part="' + key + '"]').forEach((x) => x.classList.toggle('is-hot', on));
			['mouseenter', 'focusin'].forEach((n) => el.addEventListener(n, () => set(true)));
			['mouseleave', 'focusout'].forEach((n) => el.addEventListener(n, () => set(false)));
			return el;
		};

		/* ---- 結合画像の設定（右の欄・結合画像の横・大きく開いた画で同じ物） ---- */
		function settingsKey() { return JSON.stringify([g('stitchPartsShown')(), model.cols(), model.personsEffective(), model.personsItems(), g('noPlanMode'), g('deckAlphaUnsentSets')()]); }
		function settings(figure) {
			const on = g('stitchPartsShown')(), names = g('STITCH_PART_LABELS');
			return [
				kit.seg([[3, '3列'], [2, '2列']], model.cols(), (n) => model.setCols(n), 'wide'),
				h('div', { class: 'imp-who' }, h('span', {}, '入れる人'), kit.seg(model.personsItems(), model.personsEffective(), (n) => model.setPersons(n), 'wide'))
			].concat(g('STITCH_CHECK_KEYS').map((k) => hot(kit.check(names[k], on[k], (v) => { g('setStitchPart')(k, v); model.changed(); }, { disabled: g('noPlanMode') && (k === 'roster' || k === 'sp') }), k)), [figure]);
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
			const ids = skillIds(), who = model.readIndexes(), kindOf = markKinds();
			return g('resultSkillList')().map((name) => ({ name: name, id: ids[name] || null, kind: kindOf(name), vals: who.map((k) => g('starsFor')(k, name)) }));
		}
		/** 名前 → 印の種類。因子は節の印、②のスキルは由来（②を選んでいないときは付けない。今の画面と同じ） */
		function markKinds() {
			const own = g('deckSkillIdByName')(), from = (T.bridge.sets && T.bridge.sets.getMarkerKinds()) || {}, fac = g('factorMarkByNorm'), norm = g('normalizeText');
			return (name) => fac.get(norm(name)) || from[own[name]] || null;
		}
		function markEl(kind) {
			const m = MARKS[kind];
			if (!m) return null;
			const e = h('span', { class: 'fm ' + kind, role: 'img', 'aria-label': m[0], title: m[0] });
			e.innerHTML = UmaPc.markIcon(kind);
			return e;
		}
		/** 名前の字の色（回復・デバフ・パッシブ）。判定は今の画面と同じ部品 */
		const toneOf = (id) => ['heal', 'debuff', 'passive'].find((t) => T.core.skillNameToneClass(id).includes(t)) || '';
		/* 対象スキル数と1人ずつの検出数は、今の画面の上の欄の値。因子はスキルの数に混ぜず、後ろに分けて書く */
		const shownText = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e.textContent.trim() : ''; };
		const totalText = () => { const n = shownText('stat-total'), f = shownText('stat-total-factor'); return n ? n + '種' + f : ''; };
		const foundText = (k) => ({ n: shownText('stat-found-' + (k + 1)), f: shownText('stat-found-factor-' + (k + 1)) });
		const copyText = () => { const e = document.getElementById('copy-btn-label'); return (e && e.textContent.trim()) || '★の数をコピー'; };
		/** 表の絞り込みの呼び名（1人だけ読んだときは変わる）。今の画面のボタンの字 */
		const filterText = () => [['all', 'すべて'], ['found', shownText('filter-found') || '検出あり'], ['none', shownText('filter-not-found') || '全員未検出']];
		function nameEl(r) {
			const tone = r.id ? toneOf(r.id) : '';
			const name = r.id ? kit.button(r.name, 'nm', null, { 'data-a': 'sk', 'data-v': r.id, 'data-sk': r.id, 'data-src': 'f' }) : h('span', { class: 'nm', title: r.name }, r.name);
			return h('span', { class: 'sn' + (tone ? ' t-' + tone : '') }, markEl(r.kind), name);
		}
		const find = h('input', { class: 'u-input s', type: 'search', 'aria-label': 'スキル名で絞り込む', placeholder: 'スキル名で絞り込む…', oninput: (e) => { st.q = find.value; if (!e.isComposing) drawRows(); } });
		find.addEventListener('compositionend', () => { st.q = find.value; drawRows(); });
		function drawRows() {
			const who = model.readIndexes(), labels = model.labels(), key = g('skillFilterKey'), word = key(st.q || ''), L = rows().filter((r) => !word || key(r.name).includes(word)), sets = [0, 1].filter((s) => who.some((k) => Math.floor(k / 3) === s));
			if (!sets.includes(st.set)) st.set = sets[0] || 0;
			const pick = (key, v) => { st[key] = v; drawRows(); };
			const typing = shell.root.activeElement === find;
			const total = totalText();
			resBar.replaceChildren(...[h('h3', {}, '照合結果'),
				total && st.tab === 'person' ? h('small', { class: 'imp-n', title: '対象スキル数' }, '対象 ' + total) : null,   // 表では、ボタンが多いので表の見出しに出す
				kit.seg([['person', '人ごと'], ['table', '表']], st.tab, (v) => pick('tab', v)),
				st.tab === 'person' && sets.length > 1 ? kit.seg(sets.map((s) => [s, model.setLabel(s)]), st.set, (v) => pick('set', v)) : null,
				st.tab === 'table' ? kit.seg(filterText(), st.filter, (v) => pick('filter', v)) : null,
				h('span', { class: 'sp' }), find, kit.button(copyText(), 'u-btn s', () => g('copyToClipboard')())].filter(Boolean));
			if (typing) find.focus({ preventScroll: true });
			resBody.className = 'imp-rows ' + st.tab;
			if (st.tab === 'person') {
				resBody.replaceChildren(...who.filter((k) => Math.floor(k / 3) === st.set).map((k) => {
					const i = who.indexOf(k), hit = L.filter((r) => r.vals[i] !== undefined), c = foundText(k);
					return h('div', { class: 'imp-col', 'data-person': k }, h('h4', {}, labels[k], h('small', {}, c.n + '種' + c.f)), h('ul', {}, hit.map((r) => h('li', {}, nameEl(r), starEl(r.vals[i], 'sv')))));
				}));
				return;
			}
			const show = L.filter((r) => { const any = r.vals.some((v) => v !== undefined); return st.filter === 'all' || (st.filter === 'found') === any; });
			// 1画面に収まるように、行を2つに分けて横に並べる
			const half = Math.ceil(show.length / 2), sum = who.length > 1;
			const th = (k) => { const c = foundText(k); return h('th', { class: 'p' + 'AB'[Math.floor(k / 3)], title: labels[k] + ' 検出 ' + c.n + '種' + c.f }, labels[k], h('small', {}, c.n)); };
			const table = (part, first) => h('table', { class: 'imp-t' }, h('thead', {}, h('tr', {}, h('th', {}, 'スキル', first && total ? h('small', { class: 'imp-n' }, '対象 ' + total) : null), who.map(th), sum ? h('th', {}, '計') : null)),
				h('tbody', {}, part.map((r) => h('tr', {}, h('td', {}, nameEl(r)), r.vals.map((v) => h('td', { class: v === null ? 'q' : 's' + (v || 0) }, v === null ? '?' : v ? String(v) : '')), sum ? h('td', { class: 'sum' }, String(r.vals.reduce((a, v) => a + (v === null ? 1 : v || 0), 0))) : null))));
			resBody.replaceChildren(...(show.length ? [table(show.slice(0, half), true), show.length > 1 ? table(show.slice(half)) : null].filter(Boolean) : [h('p', { class: 'lab' }, '該当するスキルが見つかりません')]));
		}

		/* ---- 撮り方 ---- */
		/** 右の欄に撮り方。撮る画面の絵は、静止画では空の枠の中（inSlot のとき）、動画では撮り方の下に出す */
		function drawHow(inSlot, v) {
			const H = UmaPc.imp.howto, cap = v && model.canCapture();
			kit.keyed(how, JSON.stringify([st.kind, v, cap]), () => how.append(...[h('h3', {}, '撮り方')].concat(H.lines(st.kind, v).map((t) => h('p', {}, t)),
				cap ? [h('p', { class: 'capline' }, h('b', {}, 'ウィンドウから取り込む'), '　' + H.capture(st.kind))] : [], v ? [H.pic(st.kind)].filter(Boolean) : [])));
			// 枠は描き直されるので、絵が無くなっていたら入れ直す
			const slot = inSlot && !v ? (st.kind === 'list' ? slotHost : soloSlots).querySelector('.slot.next:not(.has)') : null;
			if (!slot || slot.querySelector('.hp') || (st.kind !== 'list' && soloSlots.querySelector('.slot.has'))) return;
			const pic = H.pic(st.kind);
			if (pic) slot.insertBefore(pic, slot.querySelector('.add'));
		}
		/** 因子選択の知らせが段の番号を言うときは、借りた欄の文を隠し、名前にした文を出す（今のページの文は変えない） */
		function drawFsNote(on) {
			const wrap = document.getElementById('fsel-wrap'), e = wrap && wrap.querySelector('[data-fs-note]'), t = on && e && !e.hidden && /[①②③]/.test(e.textContent) ? V.words(e.textContent.trim()) : '';
			if (wrap) wrap.toggleAttribute('data-us-note', !!t);
			if (fsNote.textContent !== t) fsNote.textContent = t;
			fsNote.hidden = !t;
		}

		/* ---- 描く ---- */
		/* 本育成結果だけが、本育成の領域 */
		const zone = () => (st.kind === 'result' ? 'r' : 'f');
		function drawHead(busy) {
			const v = isVideo(), solos = soloBusy(), lock = busy.busy || solos, steps = st.kind === 'list' && v && model.hasResult();
			kit.keyed(head, JSON.stringify([st.kind, v, lock, busy.video || solos, steps && st.page]), () => {
				const seg = (items, cur, name, off, pick) => h('span', { class: 'u-seg', role: 'group', 'aria-label': name }, items.map((x) => kit.button(x[1], '', () => pick(x[0]), { 'aria-pressed': String(x[0] === cur), disabled: off && x[0] !== cur, 'data-imp': x[0] })));
				const chip = h('span', {});
				chip.innerHTML = V.zoneChip(zone());
				const x = kit.button('', 'imp-x', close, { 'aria-label': '閉じる' });
				x.innerHTML = UmaPc.icon('close');
				head.append(...[chip.firstChild, h('h2', {}, '取り込み'),
					// 取り込みの途中は、取り込むものを変えられない（今の画面と同じ）
					seg(KINDS, st.kind, '取り込むもの', busy.video || solos, (k) => { st.kind = k; model.openTab(k); update(); }),
					seg(MODES, v ? 'video' : 'shot', '入れ方', lock, (m) => setMode(m)),
					steps ? seg([['in', '読み取る'], ['res', '結果']], st.page, '動画と結果', false, (p) => { st.page = p; update(); }) : null,
					h('span', { class: 'sp' }), x].filter(Boolean));
			});
		}
		function setMode(m) {
			if (m === model.mode() || model.busy().busy || soloBusy()) return;
			model.setMode(m);
			st.page = 'in';
			update();
		}
		/* 左の列の入口。読み取り中は、枠を閉じていても進み具合が分かるようにする */
		let railKey = '';
		function drawRail(busy) {
			const v = isVideo(), state = busy.busy && !busy.video ? busy.pct + '%' : busy.busy || soloBusy() ? '処理中' : '';
			const key = [v, state, st.open].join('|');
			if (key === railKey) return;
			railKey = key;
			shell.captureRail(async (id) => { await shell.go('umastar'); if (st.open && isVideo() === (id === 'video')) close(); else open(id === 'video' ? 'video' : 'shot'); }, (id) => {
				const mine = v === (id === 'video');
				return Object.assign({ on: st.open && mine }, mine && state ? { label: state, mark: '', title: state === '処理中' ? '処理中' : '読み取り中 ' + state } : null);
			});
		}
		function advanced() {
			const box = (id, label) => { const e = document.getElementById(id); return e ? kit.check(label, e.checked, (v) => { e.checked = v; e.dispatchEvent(new Event('change', { bubbles: true })); }) : null; };
			return [box('opt-devlog', '開発用ログ出力'), box('opt-preview', '切り出し画像のプレビュー'), dict()].filter(Boolean);
		}
		/** 誤認識の読み替え辞書。欄の中身は今のページの欄と同じもの（保存も今のページがする） */
		function dict() {
			const D = T.bridge.dictionary, src = document.getElementById('ocr-dict');
			if (!src) return null;
			const note = h('span', { class: 'lab', role: 'status' }), show = () => { note.textContent = D.status; note.classList.toggle('bad', D.warn); };
			const area = h('textarea', { class: 'u-input', 'aria-label': '誤認識の読み替え辞書', placeholder: src.placeholder, oninput: () => { D.set(area.value); show(); } });
			area.value = D.text;
			show();
			return h('div', { class: 'imp-dict' }, h('b', {}, '誤認識の読み替え辞書（任意）'), h('span', { class: 'lab' }, '1行に1組ずつ「誤った文字列 = 正しいスキル名」'), area,
				h('div', {}, note, kit.button('辞書を削除', 'imp-link', () => { D.set(''); area.value = ''; show(); })));
		}
		function update() {
			// 登録・取り消しで Deck の中身が変わったら、親の行を読み直す
			const now = readRev();
			if (now !== rev) { rev = now; T.fresh = new Set(T.P.map((p) => p.id)); if (T.reloadParents) T.reloadParents(); }
			const busy = model.busy(), v = isVideo(), list = st.kind === 'list';
			drawRail(busy);
			const has = model.hasResult(), out = list && (has || model.stitches().length > 0) && (!v || st.page === 'res');
			// 借りた部品（取り込みの映像・進み具合）は、枠を閉じても、終わるまで返さない
			const hold = st.open || busy.video || soloBusy();
			const parts = listVideo(hold && list && v && !out);
			if (UmaPc.form() !== shell.form) return;
			drawSolo(hold && !list ? st.kind : 'list', v);
			if (!st.open) { showDev(false); return; }
			drawHead(busy);
			panel.classList.toggle('z-r', zone() === 'r');
			panel.classList.toggle('z-f', zone() === 'f');
			panel.classList.toggle('out', out);
			panel.classList.toggle('mini', out || v);
			panel.classList.toggle('busy', busy.busy);
			slotHost.hidden = !list;
			video.hidden = !list || !v || out;
			video.classList.toggle('live', parts.live);
			solo.hidden = soloSide.hidden = list;
			solo.classList.toggle('made', !!document.querySelector(st.kind === 'result' ? '#skillres-wrap :is(.sr-result img,.sr-result canvas,.sr-fail,.sr-video-stage>*)' : '#fsel-wrap :is(.sr-result img,.sr-result canvas,.sr-fail,.sr-video-stage>*)'));
			solo.classList.toggle('v', v);
			slots.update();
			drawHow(!out && !parts.live && !solo.matches('.made:not([hidden])'), v);
			drawFsNote(st.kind === 'select');
			runBox();
			foot.querySelector('.run:not(.so-f .run)').hidden = !list;
			const msg = [model.errorText(), model.qualityText(), has ? text('result-stale-note') : ''].filter(Boolean).join('　');
			if (warn.textContent !== msg) warn.textContent = msg;
			warn.hidden = !msg || !list;
			only.hidden = !list || v;   // 動画のときは、今の画面にも無い
			kit.keyed(only, JSON.stringify([model.anyImages(), busy.busy]), () => only.append(kit.button('画像を結合する（OCRしない）', 'u-btn lg', () => { g('runImageStitching')(); model.changed(); }, { disabled: !model.anyImages() || busy.busy, 'data-run': 'only' })));
			side.hidden = out;
			conf.hidden = !list;
			advBox.hidden = !list;
			// 高度な解析オプションは、読み取る前は右の欄の終わり、結果の画面では枠の下
			if (out ? advBox.parentNode !== foot : advBox.parentNode !== side) (out ? foot.prepend(advBox) : side.append(advBox));
			if (!out) kit.keyed(conf, settingsKey(), () => conf.append(h('h3', {}, '結合画像の設定'), h('div', { class: 'opts2' }, settings(wire.node))));
			wire.sync(true);   // 図の置き場所（設定の欄）が描けてから借りる
			if (!out) { placeWire(false); drawPop(); }
			kit.keyed(advBox, String(st.adv), () => advBox.append(...[kit.button('高度な解析オプション ' + (st.adv ? '▴' : '▾'), 'imp-link', () => { st.adv = !st.adv; update(); if (st.adv) advBox.scrollIntoView({ block: 'nearest' }); }, { 'aria-expanded': String(st.adv) }), st.adv ? h('div', { class: 'imp-pop' }, advanced(), dev.map((d) => d.box.node)) : null].filter(Boolean)));
			showDev(list && st.adv);
			if (!out) return;
			res.hidden = !has;
			if (has) g('wakeDeckSend')();   // 開き直して戻った結果は、これを呼ばないと登録したあとの帯が出ない（2回目からは何もしない）
			if (has) kit.keyed(resBody, JSON.stringify(rows().map((r) => [r.name, r.kind, r.vals.map((v) => (v === undefined ? '-' : v))]).concat([model.readIndexes(), totalText(), model.readIndexes().map(foundText), copyText(), filterText()])), drawRows);
			kit.keyed(deck, JSON.stringify(g('deckAlphaUnsentSets')()), () => deck.append(...deckButtons()));
			sent.hidden = !document.querySelector('#deck-alpha-send-note .dads-band, #deck-alpha-send-note .dads-fail');
			stitch.update();
			placeWire(true);
			drawPop();
		}
		function open(mode) {
			if (mode) setMode(mode);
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
		rev = readRev();
		drawRail(model.busy());
		model.onChange(update);
		return { open: open, close: close, isOpen: () => st.open, update: update, model: model };
	};
})();
