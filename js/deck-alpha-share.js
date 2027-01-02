/* js/deck-alpha-share.js — Deck の「親を追加」（親(列)の引き出し・表の左上の角・親が0人のとき）と、この端末が出したコードの一覧。
 * QRコードを読んで開いたとき（share-server/site/c.js が sessionStorage の umaShare:open にコードを置く）は、その中身を開く。
 * data-next で js/deck-alpha.js のあと、share-config → share-core → share-mark → deck-alpha-send → これ、の順に読む。
 * 追加は「Deck に登録する」と同じ処理（js/deck-alpha-send.js の apply）。持ち主は「フレンド」で、セットの一覧は変えない。
 * 共有コードのサーバーの場所が無ければ、何も足さない。
 */
(function () {
	'use strict';
	const DECK_SHARE_JS_VERSION = '2027-01-02j';
	const S = window.UmaShare, K = window.DeckAlpha;
	if (!S || !S.enabled || !K) return;

	const TEXT = {
		add: '親を追加',
		plus: '＋親',
		star: 'UmaStar で登録',
		exam: 'UmaExam で登録',
		input: 'コードを入力',
		open: '開く',
		image: '結合画像を選ぶ',
		close: '閉じる',
		back: '戻る',
		put: 'Deck に追加',
		mine: '出したコード',
		remove: '削除',
		reading: '読み取り中…',
		noMark: '画像からコードを読めませんでした。コードを入力してください。',
		notFound: 'このコードは開けません。',
		failOpen: '開けませんでした。もう一度押してください。',
		added: '追加しました',
		same: 'この親は登録済みです。',
		quota: '今日はこのコードを開けません。午前9時を過ぎてから開いてください。',
		undo: '元に戻す',
		undone: '取り消しました',
		undoFail: '取り消せませんでした',
		addFail: '追加できませんでした。もう一度押してください。',
		removed: 'コードを削除しました',
		removeFail: 'コードを削除できませんでした',
	};
	const CSS = `
/* 「＋親」は人数のすぐ右。右に寄せると、斜めに左上へ伸びる列の名前が乗る */
.vp.vc .cnt.share-cnt { display: flex; align-items: center; justify-content: flex-start; gap: 6px; }
.vp.vc .cnt button.share-add { flex: none; width: auto; height: auto; min-height: 28px; padding: 0 5px; border: 1.5px solid var(--gp-ink); border-radius: 4px; background: var(--gp-paper); color: var(--gp-ink); font-size: 11px; font-weight: 700; text-align: center; }
.share-go .btn { flex: 1; }
.share-in { text-transform: uppercase; letter-spacing: .12em; font-family: var(--dk-mono); }
.share-err { margin: 0; font-weight: 700; font-size: 13px; }
.share-err:empty { display: none; }
.share-mine h3 { margin: 6px 0 0; font-size: 12px; color: var(--gp-sub); }
.share-mine .list .btn { flex: none; }
.share-code { font-family: var(--dk-mono); font-weight: 700; letter-spacing: .08em; }
.share-person { border-bottom: 1px solid var(--gp-line); padding-bottom: 8px; font-size: 13px; }
.share-person b { font-size: 14px; }
.share-person p { margin: 3px 0 0; }
.share-person .muted { font-size: 12px; }
`;
	const style = document.createElement('style');
	style.textContent = CSS;
	document.head.appendChild(style);

	// 新しい PC版（js/pc/deck/share.js）は、小窓・知らせ・読み直しを差し替える。今の画面に戻っているあいだは今の画面のもの
	let host = null;
	const onPc = () => document.documentElement.getAttribute('data-ui') === 'pc';
	const ui = () => (host && onPc() ? host : window.__deckAlphaUI);
	const $ = (s) => (host && onPc() ? host.find('#sheetIn ' + s) : document.querySelector('#sheetIn ' + s));
	const all = (s) => (host && onPc() ? host.findAll('#sheetIn ' + s) : Array.from(document.querySelectorAll('#sheetIn ' + s)));
	const esc = K.esc;
	const file = document.createElement('input');
	file.type = 'file';
	file.accept = 'image/*';
	file.hidden = true;
	file.id = 'shareFile';
	document.body.appendChild(file);

	/* ---------- 入口の小窓 ---------- */
	function mineHtml() {
		const items = S.list();
		if (!items.length) return '';
		return '<div class="share-mine"><h3>' + TEXT.mine + '</h3><div class="list">' + items.map((x) => {
			const d = new Date(x.at || 0);
			return '<div data-mine="' + esc(x.code) + '"><span><span class="share-code">' + esc(x.code) + '</span> ' + esc(x.uma ? K.charaName(x.uma) : '') + ' <span class="muted small">' + (d.getMonth() + 1) + '/' + d.getDate() + '</span></span><button class="btn" type="button" data-remove="' + esc(x.code) + '">' + TEXT.remove + '</button></div>';
		}).join('') + '</div></div>';
	}
	function openAdd(message) {
		const u = ui();
		u.openSheet('<h2 id="sheetTitle">' + TEXT.add + '</h2><div class="acts share-go"><button class="btn" type="button" data-go="special.html">' + TEXT.star + '</button><button class="btn" type="button" data-go="exam.html">' + TEXT.exam + '</button></div><input class="txt share-in" id="shareCode" type="text" maxlength="12" placeholder="' + TEXT.input + '" aria-label="' + TEXT.input + '" autocomplete="off" autocapitalize="characters" spellcheck="false" />' +
			'<p class="share-err" id="shareErr" role="alert">' + esc(message || '') + '</p>' + mineHtml() +
			'<div class="acts"><button class="btn pri" type="button" data-open-code>' + TEXT.open + '</button><button class="btn" type="button" data-image>' + TEXT.image + '</button><button class="btn" type="button" data-close>' + TEXT.close + '</button></div>', '[data-close]');
		const input = $('#shareCode');
		$('[data-open-code]').onclick = () => show(input.value);
		input.onkeydown = (e) => { if (e.key === 'Enter') show(input.value); };
		$('[data-image]').onclick = () => { file.value = ''; file.click(); };
		all('[data-go]').forEach((b) => { b.onclick = () => { location.href = b.dataset.go; }; });
		all('[data-remove]').forEach((b) => { b.onclick = () => removeCode(b.dataset.remove); });
		bindClose();
	}
	function bindClose() { all('[data-close]').forEach((b) => { b.onclick = () => ui().closeSheet(); }); }
	const setError = (t) => { const e = $('#shareErr'); if (e) e.textContent = t; };

	file.addEventListener('change', async () => {
		const f = file.files && file.files[0];
		if (!f) return;
		setError(TEXT.reading);
		const code = await window.UmaShareMark.readFile(f);
		if (!$('#shareCode')) return; // 読んでいるあいだに閉じた
		if (!code) { setError(TEXT.noMark); return; }
		$('#shareCode').value = code;
		show(code);
	});

	/* ---------- 中身を見る ---------- */
	let opening = false;
	async function show(value) {
		if (opening) return;
		const code = S.normalize(value);
		if (!code) { setError(TEXT.notFound); return; }
		opening = true;
		setError('');
		const r = await S.open(code);
		opening = false;
		if (!$('#shareCode')) return;
		if (!valid(r.d)) { setError(r.error === 'notfound' ? TEXT.notFound : r.error === 'daily' ? TEXT.quota : TEXT.failOpen); return; }
		preview(code, r.d);
	}
	/* 受け取った中身は、知っている番号と★の数だけを通す（サーバーの検査が外れても、画面に部品を差し込ませない） */
	const STARS = [-1, 1, 2, 3];
	const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
	const stars = (o, known) => isObj(o) && Object.keys(o).every((id) => known.has(id) && STARS.includes(o[id]));
	const factor = (f, kinds) => f === null || (Array.isArray(f) && f.length === 2 && Object.prototype.hasOwnProperty.call(kinds, f[0]) && STARS.includes(f[1]));
	const person = (o) => isObj(o) && (o.uma === null || !!K.costume(o.uma)) && factor(o.blue, K.BLUE) && factor(o.red, K.RED) && (o.green === null || STARS.includes(o.green)) && stars(o.skills, K.SK) && stars(o.genes, K.GENES);
	const valid = (d) => isObj(d) && person(d.p) && Array.isArray(d.gp) && d.gp.length === 2 && d.gp.every(person);
	const star = (v) => K.starText(v);
	function personHtml(label, o) {
		const skills = Object.keys(o.skills || {});
		const names = skills.map((id) => esc(K.skill(id).name) + '<span class="st">' + star(o.skills[id]) + '</span>').join('、');
		const genes = Object.keys(o.genes || {}).map((id) => esc((K.GENES.get(id) || { name: id }).name) + '<span class="st">' + star(o.genes[id]) + '</span>').join('、');
		const factor = [o.blue ? K.blueText(o.blue) : '', o.red ? K.redText(o.red) : '', o.green != null ? '固有' + star(o.green) : ''].filter(Boolean).join('・');
		return '<div class="share-person"><b>' + label + '：' + esc(K.fullName(o.uma)) + '</b>' + (factor ? '<p>' + esc(factor) + '</p>' : '') +
			(genes ? '<p class="muted">' + genes + '</p>' : '') + '<p class="muted">スキル' + skills.length + '種' + (skills.length ? '：' + names : '') + '</p></div>';
	}
	function preview(code, d) {
		const u = ui();
		u.openSheet('<h2 id="sheetTitle">' + TEXT.add + '<span class="sub share-code">' + esc(code) + '</span></h2>' +
			personHtml('親', d.p) + d.gp.map((g, i) => personHtml('祖' + (i + 1), g)).join('') +
			'<div class="acts"><button class="btn" type="button" data-again>' + TEXT.back + '</button><button class="btn pri" type="button" data-put>' + TEXT.put + '</button><button class="btn" type="button" data-close>' + TEXT.close + '</button></div>', '[data-put]');
		$('[data-again]').onclick = () => openAdd();
		$('[data-put]').onclick = async (e) => { e.currentTarget.disabled = true; await put(d); };
		bindClose();
	}

	/* ---------- 追加する ---------- */
	const toSend = (o) => ({ uma: o.uma && K.costume(o.uma) ? o.uma : null, green: o.green != null ? [null, o.green] : null, greenCands: null, blue: o.blue || null, red: o.red || null, skills: Object.assign({}, o.skills), genes: Object.assign({}, o.genes), sheet: {}, img: null });
	async function put(d) {
		const u = ui(), send = window.UmaDeckSend, mode = u.state.mode;
		let r;
		try {
			const { doc, settings } = await send.loadDoc();
			const before = Object.assign({}, settings);
			const ocr = { from: 'star', send: [], persons: [d.p].concat(d.gp).map(toSend) };
			const persons = ocr.persons.map((o, i) => send.prepPerson(doc, o, i));
			// コードの親は、自分の登録済みの親に重ねない。全部同じ親がもういるときは何も書かない（祖が違うコードで、自分の親の祖が書き換わらないように）
			const main = persons[0];
			if ((main.uma || Object.keys(main.skills).length) && main.cands.some((c) => c.exact)) { u.closeSheet(); u.toast(TEXT.same); return; }
			main.link = null; main.linkMode = 'none';
			r = await send.apply({ doc: doc, settings: settings, ocr: ocr, scope: persons.length > 1 ? 'fam' : 'one', setKey: 'none', styles: [], owner: 'friend', persons: persons, check: false });
			// 今の表を切り替えない。UmaExam 用の表を見ているときは、そこにも出す
			await K.store.putMeta('settings', before);
			if (mode === 'exam' && doc.exam && !(r.parent.sets || []).includes('exam')) { r.parent.sets = (r.parent.sets || []).concat('exam'); await K.store.putParents([r.parent]); }
		} catch (e) {
			console.warn('コードの親を追加できません', e);
			u.toast(TEXT.addFail);
			const b = $('[data-put]'); if (b) b.disabled = false;
			return;
		}
		K.bumpRev();
		await u.reload();
		// 技能試験の一覧がまだ無いと、UmaExam 用の表には出ない。親が入った UmaStar 用の表へ切り替える
		if (mode === 'exam' && !u.state.doc.exam) window.__deckAlpha.switchMode('star');
		u.toast(TEXT.added, {
			label: TEXT.undo,
			run: async () => {
				let ok = false;
				try { ok = await K.undoLast(r.undoId); } catch (e) { /* 下の知らせ */ }
				await u.reload();
				u.toast(ok ? TEXT.undone : TEXT.undoFail);
			},
		});
	}

	/* ---------- 出したコードを消す（即実行＋元に戻す） ---------- */
	function removeCode(code) {
		const u = ui();
		S.removeLater(code, (ok) => {
			if (!ok) u.toast(TEXT.removeFail);
			if ($('#shareCode')) openAdd();
		});
		const row = () => $('[data-mine="' + code + '"]');
		if (row()) row().hidden = true;
		u.toast(TEXT.removed, { label: TEXT.undo, run: () => { if (S.cancelRemove(code) && row()) row().hidden = false; } });
	}

	/* ---------- 親(列)の引き出しの入口 ---------- */
	const pane = document.querySelector('.pane[data-pane="parent"]');
	const line = document.createElement('div');
	line.className = 'it';
	line.innerHTML = '<span class="opts"><button class="btn" type="button" id="shareAddBtn">' + TEXT.add + '</button></span>';
	pane.appendChild(line);
	line.querySelector('button').onclick = () => openAdd();

	/* ---------- 表の左上の角（人数の右）と、親が0人のときの画面 ---------- */
	function addButton(cls, text) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = cls;
		b.textContent = text;
		b.addEventListener('click', () => openAdd());
		return b;
	}
	function corner(vc) {
		const cnt = vc && vc.querySelector('.cnt');
		if (!cnt || cnt.querySelector('.share-add')) return;
		const n = document.createElement('span');
		n.append(...cnt.childNodes);
		cnt.classList.add('share-cnt');
		cnt.append(n, addButton('share-add', TEXT.plus));
	}
	function empty(box) {
		if (box && !box.querySelector('.share-add-empty')) box.insertBefore(addButton('btn pri share-add-empty', TEXT.add), box.querySelector('button'));
	}

	window.UmaDeckShare = Object.freeze({ version: DECK_SHARE_JS_VERSION, TEXT: TEXT, open: openAdd, corner: corner, empty: empty, use: (h) => { host = h; } });

	/* この部品は表を描いたあとに読むこともあるので、読み込めたら描き直す。QRコードから来たときは、続けて中身を開く */
	let pendingCode = null;
	try { pendingCode = sessionStorage.getItem('umaShare:open'); sessionStorage.removeItem('umaShare:open'); } catch (e) { /* 保存が使えない端末 */ }
	(function ready() {
		if (onPc() ? !host : !window.__deckAlpha || !ui() || !ui().state.doc) { setTimeout(ready, 50); return; }
		if (!onPc()) window.__deckAlpha.renderAll();
		if (!pendingCode || !S.normalize(pendingCode)) return;
		openAdd();
		$('#shareCode').value = pendingCode;
		show(pendingCode);
	})();
})();
