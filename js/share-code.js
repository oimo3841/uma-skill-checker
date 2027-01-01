/* js/share-code.js — 結合画像の画面の［共有コード］と、画像の下の帯。special.html・exam.html が読む（share-config → share-core → share-mark のあと）。
 *
 * - ボタンは保存のボタンの並び。押したときだけコードを出し、画像の下に帯（「共有コード：XXXXXXXX」と白黒の印）を足す。保存する画像にも入る。
 * - 付けられるのは、親と祖2人の3人が入った結合画像で、その画像と同じ3人の画像を読み取ってあるとき。
 * - 帯の知らせの「QRコード」にチェックすると、帯の右に QRコード（js/share-qr.js）も入る。最初はオフで、選び方はこの端末に覚える。
 * - 出したコードはページを開いている間、セット（親A・親B）ごとに中身と一緒に覚える。画像を作り直しても中身が同じなら同じ帯が入り、
 *   中身が変われば帯は入らない（古いコードを残さない）。
 * - 場所（js/share-config.js）が空なら、何も作らない。
 */
(function () {
	'use strict';
	const SHARE_CODE_JS_VERSION = '2027-01-02d';
	const S = window.UmaShare;
	if (!S || !S.enabled) return;

	const TEXT = {
		button: '共有コード',
		remove: 'コードを削除',
		removed: 'コードを削除しました',
		undo: '元に戻す',
		done: (c) => '✓ 共有コード ' + c + ' を画像に入れました',
		band: (c) => '共有コード：' + c,
		needThree: '親と祖2人を読み取ると付けられます。',
		fail: 'コードを付けられませんでした。もう一度押してください。',
		daily: '今日は新しいコードを出せません。午前9時を過ぎてから付けてください。',
		removeFail: 'コードを削除できませんでした',
		full: 'いまは新しいコードを出せません。',
		qr: 'QRコード',
	};
	const QR_STORE = 'umaShare:qr';
	const readQr = () => { try { return localStorage.getItem(QR_STORE) === '1'; } catch (e) { return false; } };
	let qrOn = readQr(); // 保存できない端末でも、ページを開いている間は効く
	const CSS = `
.stitch-set-head > .share-code-btn { flex: none; }
.share-code-btn[hidden] { display: none; }
/* 狭い幅では4つのボタンでセット名の場所が無くなる（UmaExam）。誰のセットかは画像の見出しが言うので、UmaStar と同じく出さない */
@media (max-width: 429px) {
	.stitch-set-head:has(> .share-code-btn:not([hidden])) > p { display: none; }
	.stitch-set-head:has(> .share-code-btn:not([hidden])) { justify-content: flex-end; }
}
.share-code-btn[aria-disabled="true"] { background: transparent; border-color: var(--uma-control-border); color: var(--uma-text-muted, #94a3b8); }
.share-code-note { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; margin: 0 0 10px; padding: 8px 10px; border: 1px solid var(--color-green-200, #b9f8cf); border-radius: var(--uma-r-lg); background: var(--uma-success-bg); color: var(--uma-success-text); font-size: 12px; font-weight: 700; }
.share-code-note[hidden] { display: none; }
.share-code-note label { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; color: var(--uma-text); cursor: pointer; }
.share-code-note label input { width: 18px; height: 18px; margin: 0; }
.share-code-note button { min-height: 32px; padding: 0 12px; border: 1px solid var(--uma-control-border); border-radius: var(--uma-r-md); background: var(--uma-surface); color: var(--uma-text); font-size: 12px; font-weight: 700; cursor: pointer; }
`;

	let cfg = null; // { toast(text, kind), data(setIdx) → 送る JSON, matches(files, i) → その画像を読み取ってあるか, pngReady(canvas) }
	const active = new Map(); // setIdx → { sig, code }
	const blocks = new Set(); // { link, note, btn }

	/** 画像（控え recipe 付きの canvas）に付けられるか。{ ok, reason, sig, setIdx } */
	function check(canvas) {
		const r = canvas && canvas._recipe;
		if (!r) return { ok: false, reason: TEXT.needThree };
		const base = r.setIdx * 3, idx = [base, base + 1, base + 2];
		if (r.parts.persons !== 3 || idx.some((i) => !r.images.files[i] || !r.images.files[i].length)) return { ok: false, reason: TEXT.needThree, setIdx: r.setIdx };
		if (idx.some((i) => !cfg.matches(r.images.files[i], i))) return { ok: false, reason: TEXT.needThree, setIdx: r.setIdx };
		const j = cfg.data(r.setIdx);
		if (j.persons.length !== 3) return { ok: false, reason: TEXT.needThree, setIdx: r.setIdx };
		return { ok: true, setIdx: r.setIdx, json: j, sig: JSON.stringify(j.persons.map((p) => [p.green, p.blue, p.red, p.skills, p.genes])) };
	}

/** QRコードの中身。このサイトの /C/<コード>（大文字だけ＝英数字モードに入る） */
	const qrText = (code) => (location.origin + '/C/' + code).toUpperCase();

	/** 画像の下に帯を足した canvas（元の canvas は変えない）。qr なら帯の右に QRコードを置き、文と印は残りの幅の中央 */
	function banded(base, code, qr) {
		/* 帯の字は、英数字の高さが画像の幅の約1.9%（幅903で約17px）になる大きさ。どの結合画像でも同じ割合 */
		const W = base.width, font = Math.round(W * 0.0256), markH = Math.max(8, Math.round(W * 0.016)), pad = Math.round(font * 0.7), gap = Math.round(font * 0.5);
		/* QRコードの一辺は画像の幅の約1割（1マス3px以上）。小さいと、X などで縮んだ画をカメラで読めない */
		const Q = window.UmaShareQr, url = qrText(code);
		let cellQ = 0;
		if (qr && Q) { try { Q.make(url); cellQ = Math.max(3, Math.round(W * 0.1 / Q.SIDE)); } catch (e) { console.warn('QRコードを作れません', e); } }
		const side = cellQ ? Q.SIDE * cellQ : 0, areaW = W - side;
		const cell = Math.max(2, Math.floor(areaW * 0.92 / window.UmaShareMark.CELLS));
		const markW = cell * window.UmaShareMark.CELLS;
		const c = document.createElement('canvas');
		c.width = W;
		const bandH = Math.max(side, pad + font + gap + markH + pad);
		c.height = base.height + bandH;
		const ctx = c.getContext('2d');
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, c.width, c.height);
		ctx.drawImage(base, 0, 0);
		const top = base.height + Math.round((bandH - (font + gap + markH)) / 2);
		ctx.fillStyle = '#1a1a1a';
		ctx.font = 'bold ' + font + 'px sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'top';
		ctx.fillText(TEXT.band(code), areaW / 2, top);
		window.UmaShareMark.draw(ctx, code, Math.round((areaW - markW) / 2), top + font + gap, markW, markH);
		if (side) Q.draw(ctx, url, W - side, base.height + Math.round((bandH - side) / 2), cellQ);
		ctx.fillStyle = '#cbd5e1'; // 元の画像との境の線
		ctx.fillRect(0, base.height, areaW, Math.max(1, Math.round(W / 900)));
		c._shareCode = code;
		return c;
	}

	/** ブロックに出している画像を、code のある・なしに合わせて差し替える。code は null で帯なし */
	async function show(block, code) {
		const link = block.link, base = link._canvas;
		const img = link.closest('[data-stitch-block]');
		if (!base || !img) return;
		const shown = link._shareShown || null;
		const qr = !!code && qrOn;
		if (shown && shown.base === base && shown.code === code && shown.qr === qr) return;
		if (!code && !shown) return;
		const canvas = code ? banded(base, code, qr) : base;
		const png = await cfg.pngReady(canvas);
		if (link._canvas !== base || (code && qr !== qrOn)) return; // 待つあいだに差し替わった（色を付けた・QRコードを切り替えた）
		const url = png ? png.url : canvas.toDataURL('image/png');
		img.querySelector('img').src = url;
		link.href = url;
		link._png = png;
		link._shareShown = code ? { base: base, code: code, qr: qr } : null;
	}

	function paint(block) {
		const info = check(block.link._canvas);
		const cur = info.ok ? active.get(info.setIdx) : null;
		const code = cur && cur.sig === info.sig ? cur.code : null;
		const seq = block.seq = (block.seq || 0) + 1;
		/* 出した直後の文は、画像に帯が付いてから出す（先に文が出ると、帯の無い画像を保存できてしまう） */
		const waiting = !!code && !block.link._shareShown;
		const label = () => {
			block.btn.hidden = !!code;
			if (block.removed) return;
			block.note.hidden = !code;
			block.note.textContent = '';
			if (code) {
				const span = document.createElement('span');
				span.textContent = TEXT.done(code);
				block.note.append(span, qrCheck(), button(TEXT.remove, () => remove(block, info.setIdx)));
			}
		};
		block.btn.setAttribute('aria-disabled', String(!info.ok || !!block.busy || waiting));
		if (!waiting) label();
		return show(block, code).catch((e) => { console.error(e); cfg.toast(TEXT.fail, 'warn'); }).then(() => {
			// 差し替えられなかったときも文は出す（保存できるのは、今までと同じ帯なしの画像）
			if (waiting && block.seq === seq) { block.btn.setAttribute('aria-disabled', String(!!block.busy)); label(); }
		});
	}
	function qrCheck() {
		const label = document.createElement('label');
		const input = document.createElement('input');
		input.type = 'checkbox';
		input.checked = qrOn;
		input.addEventListener('change', () => {
			qrOn = input.checked;
			try { localStorage.setItem(QR_STORE, qrOn ? '1' : '0'); } catch (e) { /* 覚えられないだけ */ }
			update();
		});
		label.append(input, TEXT.qr);
		return label;
	}
	function button(text, fn) {
		const b = document.createElement('button');
		b.type = 'button';
		b.textContent = text;
		b.addEventListener('click', fn);
		return b;
	}
	/** 画面にあるブロックを全部そろえる（読み取りのやり直し・色を付けたあと・画像を作り直したあと） */
	function update() {
		if (!cfg) return;
		blocks.forEach((b) => { if (b.link.isConnected) paint(b); else if (b.attached) blocks.delete(b); });
	}

	async function add(block) {
		if (block.busy) return;
		const info = check(block.link._canvas);
		if (!info.ok) { cfg.toast(info.reason); return; }
		block.busy = true;
		block.removed = false;
		block.btn.setAttribute('aria-disabled', 'true');
		let r = { error: 'unavailable' };
		try {
			await window.UmaDeckSendUI.load(); // 固有の名前から衣装を決めるために、Deck の部品を使う
			const uniq = window.DeckAlpha.UNIQ;
			const ps = info.json.persons.map((o) => S.person(o, uniq));
			r = await S.publish({ p: ps[0], gp: ps.slice(1) });
		} catch (e) { console.warn('共有コードを出せません', e); }
		block.busy = false;
		if (r.code) active.set(info.setIdx, { sig: info.sig, code: r.code });
		else cfg.toast(r.error === 'daily' ? TEXT.daily : r.error === 'full' ? TEXT.full : TEXT.fail, 'warn');
		update();
	}

	/** 確認は挟まず消して、「元に戻す」を出す。サーバーへ送るのは、そのあと */
	function remove(block, setIdx) {
		const cur = active.get(setIdx);
		if (!cur) return;
		active.delete(setIdx);
		block.removed = true;
		block.note.hidden = false;
		block.note.textContent = '';
		const span = document.createElement('span');
		span.textContent = TEXT.removed;
		block.note.append(span, button(TEXT.undo, () => {
			if (!S.cancelRemove(cur.code)) return;
			active.set(setIdx, cur);
			block.removed = false;
			update();
		}));
		S.removeLater(cur.code, (ok) => {
			block.removed = false;
			if (!ok) { active.set(setIdx, cur); cfg.toast(TEXT.removeFail, 'warn'); }
			update();
		});
		update();
	}

	/** 結合画像のブロックを作るときに呼ぶ。header の保存のリンクの前にボタンを置く */
	function attach(block, header, link, canvas) {
		if (cfg && canvas && !link._canvas) link._canvas = canvas;
		if (!cfg || !link._canvas || !link._canvas._recipe) return;
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'uma-btn uma-btn--secondary share-code-btn';
		btn.textContent = TEXT.button;
		const note = document.createElement('div');
		note.className = 'share-code-note';
		note.setAttribute('role', 'status');
		note.hidden = true;
		header.insertBefore(btn, link);
		header.after(note);
		const b = { link: link, note: note, btn: btn, attached: false };
		btn.addEventListener('click', () => add(b));
		blocks.add(b);
		// ブロックが画面に置かれてから描く
		queueMicrotask(() => { b.attached = true; paint(b); });
	}

	function init(c) {
		cfg = c;
		const style = document.createElement('style');
		style.textContent = CSS;
		document.head.appendChild(style);
	}

	window.UmaShareCode = Object.freeze({ version: SHARE_CODE_JS_VERSION, TEXT: TEXT, init: init, attach: attach, update: update, check: check, banded: banded });
})();
