/* js/hover-tip.js — スキルの内容の小窓（3ツール共通・新しい画面と前の画面）。名前（data-sk="スキルの id"）にカーソルを当てるか、
 * キーボードで選ぶと、1つだけ出す。カーソルの無い機器では、名前の長押しで同じ小窓を出す（押すと選ぶ行でも、選ばずに読める）。
 * 名前の中の押せる所は、data-say="文" を付けると、内容の下に1行足して出る。
 * ボタンなどの説明は、data-tip="文" を付けると同じ小窓に出る。
 * 名前を出す所は data-sk を付けるだけでよい。見た目は css/hover-tip.css だけで決まる。
 * 前から id を持っている押せる名前（MORE の形）は、カーソルとキーボードでは印を足さなくても出る（長押しは data-sk と data-tip だけ）。
 * 前の画面には、マウスで使う PC のときだけ、読み込んだだけで付く。
 *
 * UmaHoverTip.make(root, hooks) … root は小窓も含めて全部が入っている要素。同じ root で2回呼ぶと、小窓は増やさず hooks を足す。
 * hooks（どれも省いてよい）：text(id)・name(id)・pt(id)（{ pt }）・band(名前の要素｜null)・sideTop()（横に置くときの上の限り）
 * 省いた text・pt は、はじめて当てたときに data/ から読む。
 *
 * UmaHoverTip.card(selector, fn) … サポカの絵・名前・枠に当てたときの小窓を足す。fn(その要素) は、当てたときに中身を作る（行ごとの準備はしない）。
 * 返すのは { title, html } か null（Promise でもよい）。html は、押して開く中身と同じ部品の「数える N種」（.sd-n）と行（.sd-l）。多いときは先の ROWS 行だけ出す（全部は押して開く所で見る）。
 */
(function () {
	'use strict';
	if (window.UmaHoverTip) return;
	const WAIT = 120, HOLD = 450, BOX = '#pop,.u-panel,[role=dialog]';
	const ROW = '.u-row,tr,li,.row,.registry-row,.usd-panel';
	const MARK = '[data-sk],[data-tip]';
	const MORE = ',[data-usd-info],[data-result-skill-id],[data-r3="sk"],[data-fc="sk"],[data-mr="skill"],.usd-name-hit[data-skill-id],.usd-paste-cand[data-skill-id]';
	const idOf = (e) => e.dataset.sk || e.dataset.usdInfo || e.dataset.resultSkillId || e.dataset.skillId || e.dataset.v;
	const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
	/* 新しい画面は拡大の分を直した値で測る（js/pc/boot.js） */
	const rect = (el) => (window.UmaPc && el.getRootNode() !== document ? window.UmaPc.rect(el) : el.getBoundingClientRect());
	const zoomed = (el) => (window.UmaPc && el.getRootNode() !== document ? window.UmaPc.z : 1);

	/* 説明文と Pt。共有部品（uma-skill-deck-core.js）があるページでは、その読み込みを使い回す（同じファイルを2回読まない） */
	let data = null, loading = null;
	const json = (f) => fetch(f, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
	const byId = (d, val) => new Map(d.entries.map((e) => [e.skillId, val(e)]));
	function descs() {
		const core = window.UmaSkillDeckCore;
		if (!core) return json('data/skill-descriptions.json').then((d) => byId(d, (e) => e.text));
		return core.loadSkillDescriptions().then((st) => { if (st !== 'ok') throw new Error('desc'); return core.screen.desc; });
	}
	function pts() {
		const core = window.UmaSkillDeckCore, have = core && core.screen.skillPtData;
		return have && have.meta.skillPt === 'ok' ? Promise.resolve(have.skillPt) : json('data/skill-pt.json').then((d) => byId(d, (e) => e));
	}
	const load = () => loading || (loading = Promise.all([descs(), pts()]).then(([desc, pt]) => { data = { desc: desc, pt: pt }; }).catch(() => { loading = null; }));

	const made = new WeakMap();
	const CARDS = [], ROWS = 8;
	const cardOf = (e) => CARDS.find((c) => e.matches(c.sel));
	const targets = () => [MARK + MORE].concat(CARDS.map((c) => c.sel)).join(',');

	function make(root, hooks) {
		if (made.has(root)) { Object.assign(made.get(root).hooks, hooks); return made.get(root).api; }
		const H = Object.assign({}, hooks);
		const el = document.createElement('div');
		el.className = 'us u-tip'; el.id = 'us-tip'; el.setAttribute('role', 'tooltip'); el.hidden = true;
		root.appendChild(el);
		let timer = 0, on = null, still = '', last = '', held = false, titled = [];
		const text = (id) => (H.text ? H.text(id) : data && data.desc.get(id)) || '';
		const pt = (id) => (H.pt ? H.pt(id) : data && data.pt.get(id));
		/* ブラウザの吹き出し（title）が重ならないように、出している間だけ外す */
		function untitle(from) {
			const said = [];
			for (let e = from; e && e !== root; e = e.parentElement) {
				const t = e.getAttribute('title');
				if (!t) continue;
				titled.push([e, t]); e.removeAttribute('title');
				if (t !== from.textContent && !said.length) said.push(t);
			}
			return said[0] || '';
		}
		function retitle() { titled.forEach(([e, t]) => { if (!e.hasAttribute('title')) e.setAttribute('title', t); }); titled = []; }
		function hide() { clearTimeout(timer); timer = 0; on = null; retitle(); if (!el.hidden && H.band) H.band(null); el.hidden = true; }
		function showCard(from, c) {
			Promise.resolve(c.fn(from)).then((r) => {
				if (!r || on !== from || !from.isConnected) return;
				retitle(); untitle(from);
				const box = document.createElement('template');
				box.innerHTML = r.html;
				const head = box.content.querySelector('.sd-n'), rows = [...box.content.querySelectorAll('.sd-l > *')], rest = rows.length - ROWS;
				el.innerHTML = `<b class="ct">${esc(r.title)}</b>${head ? head.outerHTML : ''}${rows.slice(0, ROWS).map((x) => x.outerHTML).join('')}${rest > 0 ? `<small>ほか${rest}種</small>` : ''}`;
				el.hidden = false;
				place(from, true);
			}).catch(() => { /* 読めないときは出さない */ });
		}
		function show(from, ids) {
			const card = cardOf(from);
			if (card) { showCard(from, card); return; }
			if (from.dataset.tip) {
				if (!from.isConnected) return;
				el.innerHTML = `<p>${esc(from.dataset.tip)}</p>`;
				el.hidden = false;
				place(from);
				return;
			}
			if (!data && !(H.text && H.pt)) { load().then(() => { if (data && on === from) show(from, ids); }); return; }
			const pk = from.closest('.pk'), say = pk && pk.querySelector('.pk-d');
			if (say && ids.length === 1 && say.textContent.trim() === text(ids[0]).trim()) return;   // 同じ文がもう横に出ている
			const L = ids.filter(text);
			if (!L.length || !from.isConnected) return;
			retitle();
			const title = untitle(from), name = (id) => (H.name ? H.name(id) : ([...from.querySelectorAll(MARK + MORE)].find((x) => idOf(x) === id) || from).textContent);
			el.innerHTML = L.map((id) => { const p = pt(id); return (L.length > 1 ? `<b>${esc(name(id))}</b>` : '') + `<p>${esc(text(id).replace(/\n/g, '')).replace(/＜[^＞]*＞/g, '<span>$&</span>')}</p>${p && p.pt ? `<small>基礎 ${p.pt} Pt</small>` : ''}`; }).join('')
				+ (from.dataset.say ? `<small class="say">${esc(from.dataset.say)}</small>` : title ? `<small class="say">${esc(title)}</small>` : '');
			el.hidden = false;
			place(from);
			if (H.band && !from.closest(BOX)) H.band(from);
		}
		/** 行や欄の横（読んでいる一覧を隠さない所）に置く。横に空きが無ければ、名前の下か上 */
		function place(from, own) {
			const z = zoomed(from), vw = document.documentElement.clientWidth / z, vh = window.innerHeight / z;
			const n = rect(from), w = el.offsetWidth, h = el.offsetHeight, pan = from.closest(BOX), row = rect((!own && from.closest(ROW)) || from);
			const side = pan ? rect(pan) : row, lf = side.left - w - 6, rt = side.right + 6, okL = lf >= 60, okR = rt + w <= vw - 8;
			if ((okL || okR) && !from.dataset.tip) {
				const top = pan ? 8 : Math.max(8, H.sideTop ? H.sideTop() : 8);
				el.style.left = (okL && (pan || !okR || row.left > vw / 2) ? lf : rt) + 'px';
				el.style.top = Math.max(top, Math.min(vh - h - 8, n.top + n.height / 2 - h / 2)) + 'px';
				return;
			}
			el.style.left = Math.max(8, Math.min(n.left, vw - w - 8)) + 'px';
			el.style.top = Math.max(8, n.bottom + 6 + h <= vh - 8 ? n.bottom + 6 : n.top - 6 - h) + 'px';
		}
		const at = (e) => e.clientX + ',' + e.clientY;
		root.addEventListener('pointerover', (e) => {
			if (e.pointerType === 'touch') return;
			const m = e.target.closest(targets());
			// 描き直しやスクロールで、動かしていないカーソルの下に来た名前では出さない（出たり消えたりさせない）
			if (m === on || (m && at(e) === still)) return;
			hide();
			if (m) { on = m; timer = setTimeout(show, WAIT, m, [idOf(m)]); }
		});
		root.addEventListener('pointermove', (e) => { last = at(e); }, { passive: true, capture: true });
		const stay = () => { still = last; hide(); };
		root.addEventListener('pointerleave', hide);
		root.addEventListener('focusin', (e) => {
			hide();
			if (!e.target.matches(':focus-visible') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
			if (e.target.dataset.tip) { on = e.target; show(on, []); return; }
			if (cardOf(e.target)) { on = e.target; show(on, []); return; }
			const L = e.target.matches(MARK + MORE) ? [e.target] : [...e.target.querySelectorAll(MARK + MORE)];
			if (e.target.matches('button') && L.length) { on = e.target; show(e.target, [...new Set(L.map(idOf))]); }
		});
		root.addEventListener('focusout', hide);
		root.addEventListener('pointerdown', (e) => {
			hide();
			still = at(e); held = false;
			const m = e.pointerType === 'touch' && e.target.closest(MARK);
			if (m) { on = m; timer = setTimeout(() => { held = true; show(m, [m.dataset.sk]); }, HOLD); }
		}, true);
		['pointerup', 'pointercancel'].forEach((k) => root.addEventListener(k, (e) => { if (e.pointerType === 'touch' && !held) hide(); }, true));
		// 長押しのあとの「押した」と、機器のメニューは止める
		root.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);
		root.addEventListener('contextmenu', (e) => { if (held || (on && timer && e.pointerType === 'touch')) e.preventDefault(); });
		['scroll', 'keydown'].forEach((k) => root.addEventListener(k, stay, true));
		new MutationObserver(() => { if (on && !on.isConnected) stay(); }).observe(root, { childList: true, subtree: true });
		const api = { hide: hide };
		made.set(root, { hooks: H, api: api });
		return api;
	}
	window.UmaHoverTip = { make: make, sel: targets, card: (sel, fn) => { const had = CARDS.find((c) => c.sel === sel); if (had) had.fn = fn; else CARDS.push({ sel: sel, fn: fn }); } };
	const old = () => { if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) make(document.body); };
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', old); else old();
})();
