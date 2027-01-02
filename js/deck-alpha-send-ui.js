/* js/deck-alpha-send-ui.js — 結果の画面の「Deck (αテスト)に登録する」と、登録した内容の帯。UmaStar（special.html）と UmaExam（exam.html）が読む。
 *
 * - 押すと、確認の画面も別タブも開かずに、この画面の中で Deck へ登録する（登録の処理は js/deck-alpha-send.js）。
 * - Deck の部品（js/deck-alpha-data.js → core → send と公開データ）は、ボタンを出したときに裏で読み始める。
 *   読み込めなかったあとにもう一度押すと、登録の画面（deck-alpha-register.html）に切り替える。
 * - 同じ読み取り結果は2回登録しない（帯が出ている間は、そのセットのボタンを出さない）。取り消せるのは、いちばん新しい登録だけ。
 */
(function () {
	'use strict';
	const DECK_ALPHA_SEND_UI_JS_VERSION = '2027-01-03a';
	const DATA_SRC = 'js/deck-alpha-data.js?v=2026-12-31a';
	const NEXT_SRC = 'js/deck-alpha-core.js?v=2027-01-03a js/deck-alpha-send.js?v=2027-01-03a';
	const LABEL = 'Deck に登録する';

	const CSS = `
#result-drawer #deck-alpha-send-note.dads-col:not(.hidden), #deck-alpha-send-note.dads-col:not(.hidden) { display: block; }
#deck-alpha-send-btn[hidden] { display: none !important; }
.dads-band { box-sizing: border-box; max-width: 420px; border: 1px solid var(--color-green-200, #b9f8cf); border-radius: var(--uma-r-lg); background: var(--uma-success-bg); color: var(--uma-success-text); padding: 9px 10px 10px; margin-top: 8px; text-align: left; }
.dads-band:first-of-type { margin-top: 0; }
#deck-alpha-send-btn:not([hidden]) + .dads-band { margin-top: 8px; }
.dads-band.warn { border-color: var(--uma-warn-border); background: var(--uma-warn-bg); color: var(--uma-warn-text); }
.dads-band p { margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dads-band .dads-main { font-size: min(12.5px, 3.2vw); font-weight: 700; line-height: 18px; }
.dads-band .dads-gp { font-size: min(11.5px, 2.95vw); line-height: 16px; margin-top: 6px; }
.dads-band .dads-note { font-size: min(11.5px, 2.95vw); line-height: 16px; margin-top: 6px; }
.dads-band .dads-fix { font-size: min(12.5px, 3.2vw); font-weight: 700; line-height: 18px; margin-top: 6px; }
.dads-own { display: flex; align-items: center; gap: 8px; margin-top: 7px; font-size: 12px; font-weight: 700; }
.dads-seg { display: inline-flex; border: 1px solid var(--uma-control-border); border-radius: var(--uma-r-md); overflow: hidden; background: var(--uma-surface); }
.dads-seg button { border: 0; background: transparent; color: var(--uma-text); min-height: 30px; padding: 0 10px; font-size: 12px; font-weight: 700; cursor: pointer; }
.dads-seg button[aria-pressed="true"] { background: var(--uma-control); color: var(--uma-control-text, #fff); }
.dads-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 7px; }
.dads-acts button { border: 1px solid var(--uma-control-border); border-radius: var(--uma-r-md); background: var(--uma-surface); color: var(--uma-text); min-height: 32px; padding: 0 12px; font-size: 12px; font-weight: 700; cursor: pointer; }
.dads-fail { margin: 6px 0 0; font-size: 11px; line-height: 14px; color: var(--uma-warn-text); }
`;

	let cfg = null;          // { toast, openDeck, viaPage(json), refresh() }
	let loading = null, loadFailed = false, busy = false, failed = false;
	let latest = null;       // いちばん新しい登録の控えの id（このページで分かっている分）
	let current = [];        // [{ i, json }] 今の結果で登録できるセット
	const done = new Map();  // 読み取り結果の印 → { parentId, mark, undoId, merged, owner, persons, noUndo }

	const sig = (j) => JSON.stringify([j.from, j.race, !!j.noPlan, (j.send || []).slice().sort(), j.persons.map((p) => [p.uma, p.green, p.greenCands, p.blue, p.red, p.skills, p.genes, p.sheet, p.read && p.read.ids])]);
	const isDone = (json) => done.has(sig(json));

	function load() {
		if (window.UmaDeckSend) return Promise.resolve();
		if (loading) return loading;
		loading = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = DATA_SRC;
			s.dataset.quiet = '';
			s.dataset.next = NEXT_SRC;
			const ng = () => { s.remove(); reject(new Error('Deck の部品を読み込めません')); };
			s.addEventListener('deck-data-ready', () => (window.UmaDeckSend ? resolve() : ng()));
			s.addEventListener('deck-data-failed', ng);
			s.onerror = ng;
			document.body.appendChild(s);
		}).then(() => { loadFailed = false; }, (e) => { loading = null; loadFailed = true; throw e; });
		return loading;
	}

	function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
	function nameText(uma) { const c = uma && window.DeckAlpha.costume(uma); return c ? '［' + c.title + '］' + c.chara : '［衣装未定］'; }
	function btn(text, onClick) { const b = el('button', '', text); b.type = 'button'; b.addEventListener('click', onClick); return b; }

	function band(d, key) {
		const warn = d.persons.some((u) => !u);
		const box = el('div', 'dads-band' + (warn ? ' warn' : ''));
		box.appendChild(el('p', 'dads-main', '✓ ' + nameText(d.persons[0])));
		d.persons.slice(1).forEach((u, k) => box.appendChild(el('p', 'dads-gp', '祖' + (k + 1) + ' ' + nameText(u))));
		if (d.merged) { const c = d.persons[0] && window.DeckAlpha.costume(d.persons[0]); box.appendChild(el('p', 'dads-note', '登録済みの' + (c ? c.chara : '親') + 'を更新しました')); }
		if (warn) box.appendChild(el('p', 'dads-fix', 'Deckで衣装を修正'));
		const own = el('div', 'dads-own'); own.appendChild(el('span', '', '持ち主'));
		const seg = el('span', 'dads-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '持ち主');
		[['self', '自分'], ['friend', 'フレンド']].forEach(([v, t]) => {
			const b = btn(t, () => setOwner(d, v)); b.dataset.owner = v; b.setAttribute('aria-pressed', String(d.owner === v)); seg.appendChild(b);
		});
		own.appendChild(seg); box.appendChild(own);
		const acts = el('div', 'dads-acts');
		if (d.undoId === latest && !d.noUndo) { const u = btn('取り消す', () => undo(key)); u.dataset.undo = ''; acts.appendChild(u); }
		const o = btn('Deck を開く', () => cfg.openDeck()); o.dataset.open = ''; acts.appendChild(o);
		box.appendChild(acts);
		return box;
	}

	function paint() {
		const note = document.getElementById('deck-alpha-send-note');
		const button = document.getElementById('deck-alpha-send-btn');
		if (!note || !button) return;
		note.querySelectorAll('.dads-band, .dads-fail').forEach((x) => x.remove());
		const shown = current.filter((s) => isDone(s.json));
		note.classList.toggle('dads-col', shown.length > 0 || failed);
		button.hidden = current.length > 0 && shown.length === current.length;
		button.disabled = busy;
		const label = button.querySelector('span');
		if (label) label.textContent = busy ? '登録中…' : LABEL;
		shown.forEach((s) => note.appendChild(band(done.get(sig(s.json)), sig(s.json))));
		if (failed) note.appendChild(el('p', 'dads-fail', '登録できませんでした。もう一度押してください。'));
	}

	/** 結果の画面を描き直すとき（送れるセットが変わったとき）に呼ぶ。sets = [{ i, json }] */
	function sync(sets) {
		current = sets;
		failed = false;
		if (sets.length) load().catch(() => { /* 押したときに扱う */ });
		paint();
	}

	/** 押したとき */
	async function register(json) {
		if (busy || isDone(json)) return;
		// 部品を読み込めなかったあとは、登録の画面へ（押した直後なので、新しいタブを開ける）
		if (loadFailed && !window.UmaDeckSend) { load().catch(() => {}); cfg.viaPage(json); return; }
		busy = true; failed = false; paint();
		try {
			await load();
			const r = await window.UmaDeckSend.register(json);
			latest = r.undoId;
			done.set(sig(json), r);
		} catch (e) {
			console.warn('Deck に登録できません', e);
			failed = true;
		}
		busy = false;
		const ng = failed;
		cfg.refresh();   // 中で呼ぶ sync() が failed を消すので、失敗の知らせはそのあとに出し直す
		if (!ng) return;
		failed = true;
		paint();
	}

	async function setOwner(d, owner) {
		if (d.owner === owner) return;
		let ok = false;
		try { ok = await window.UmaDeckSend.setOwner(d.parentId, owner, d.mark); } catch (e) { /* 下の知らせ */ }
		if (ok) { d.owner = owner; paint(); } else cfg.toast('保存できませんでした', 'warn');
	}
	async function undo(key) {
		const d = done.get(key); if (!d || busy) return;
		busy = true;
		let ok = false;
		try { ok = await window.DeckAlpha.undoLast(d.undoId); } catch (e) { /* 下の知らせ */ }
		busy = false;
		if (ok) { done.delete(key); latest = null; } else d.noUndo = true;
		paint();
		cfg.toast(ok ? '取り消しました' : '取り消せませんでした', ok ? undefined : 'warn');
	}

	/** ほかのタブ（Deck）で消した・取り消した親の帯は外す */
	window.addEventListener('storage', async (e) => {
		if (!window.DeckAlpha || e.key !== window.DeckAlpha.REV_KEY || !done.size) return;
		try {
			const [loaded, u] = await Promise.all([window.DeckAlpha.store.load(), window.DeckAlpha.lastUndo()]);
			latest = u ? u.id : null;
			done.forEach((d, key) => { if (!loaded.parents.some((p) => p.id === d.parentId && (!d.mark || (p.mark && p.mark.id === d.mark)))) done.delete(key); });
		} catch (err) { return; }
		paint();
	});

	function init(c) {
		cfg = c;
		const style = document.createElement('style');
		style.textContent = CSS;
		document.head.appendChild(style);
	}

	window.UmaDeckSendUI = { VERSION: DECK_ALPHA_SEND_UI_JS_VERSION, init, sync, register, isDone, load };
})();
