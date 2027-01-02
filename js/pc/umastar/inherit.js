/* js/pc/umastar/inherit.js — 「継承固有」の小窓の6人。Deck の「本育成設計」と同じ保存（window.DeckAlpha）を読み書きする。
 * 書くのは Deck の部品だけ。書く直前に保存を読み直して、変えた枠だけを重ねる（Deck で変えた分を古い写しで消さないため）
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc, V = UmaPc.umastar, esc = V.esc, I = (n) => UmaPc.icon(n), REV = 'umaDeck:rev';

	V.makeInherit = function (T, sh, done) {
		const H = {};
		let doc = null, q = Promise.resolve(), box = null, pick = null;
		const D = () => window.DeckAlpha;

		/** Deck で同じ6人を持つ場所の名前。終わったレースは、Deck が付け替えた先（距離・ダートごと）を使う */
		function keyOf(S) {
			if (S.noPlan) return 'norace';
			const r = S.race;
			if (!r) return 'none';
			return D().activeRaces().some((x) => x.id === r.id) ? 'r:' + r.id : 'arc:' + (r.surface === 'dirt' ? 'dirt' : r.distanceCategory);
		}
		const slots = (S) => { const p = doc && doc.plans[keyOf(S)]; return [0, 1, 2, 3, 4, 5].map((i) => (p && p.slots[i]) || null); };
		const uniqOf = (uma) => (uma ? D().uniqName(uma) : '');
		/** 指定した固有の名前（同じ固有は1つ） */
		H.names = (S) => (doc ? [...new Set(slots(S).map(uniqOf).filter(Boolean))] : []);

		H.load = async function () {
			if (!D()) { if (!window.UmaDeckSendUI) return; await window.UmaDeckSendUI.load(); }
			if (!D()) return;
			await q;
			doc = D().assemble(await D().store.load());
			done();
		};

		/** レースのセットは、人を入れたときに初めて作る（見ただけでは何も書かない） */
		function apply(d, key, i, uma) {
			if (!d.plans[key] && !uma) return false;
			if (key.startsWith('r:') && !d.sets.some((s) => s.id === key)) d.sets.push(D().newRaceSet(D().RACES.get(key.slice(2))));
			if (key.startsWith('arc:') && !d.sets.some((s) => s.id === key)) d.sets.push(D().newArcSet(key.slice(4)));
			const pl = d.plans[key] || (d.plans[key] = D().emptyPlan());
			pl.slots[i] = uma;
			if (!D().planFull(pl)) pl.applied = false;
			return true;
		}
		function set(i, uma) {
			const key = keyOf(T.S);
			if (!apply(doc, key, i, uma)) return;
			done();
			q = q.then(async () => {
				const fresh = D().assemble(await D().store.load());
				if (apply(fresh, key, i, uma)) { await D().store.putHead(fresh); D().bumpRev(); }
				doc = fresh;
			}).catch((e) => { console.warn('[UmaPc] 本育成設計の保存', e); T.toast('保存できませんでした', 'warn'); }).then(done);
		}

		/* ---- 小窓 ---- */
		/* 探す欄の外を押したら閉じる（枠を押したときは、その枠の click が開き直す） */
		const outside = (e) => { if (pick && !e.composedPath().includes(pick)) closePick(); };
		const closePick = () => { if (pick) { sh.root.removeEventListener('pointerdown', outside, true); pick.remove(); pick = null; } };
		const kata = (t) => t.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

		function openPick(i, at) {
			closePick();
			const K = D(), cur = slots(T.S)[i], all = K.D.costumes.slice().sort((a, b) => (a.chara + a.title).localeCompare(b.chara + b.title, 'ja'));
			const el = pick = document.createElement('div');
			el.className = 'us uq-pick';
			el.setAttribute('role', 'dialog');
			el.setAttribute('aria-label', K.POS[i] + 'の衣装');
			el.innerHTML = '<input class="u-input" type="search" placeholder="二つ名かキャラ名で探す" aria-label="二つ名かキャラ名で探す" autocomplete="off"><div class="uq-hits"></div>';
			const input = el.querySelector('input'), hits = el.querySelector('.uq-hits');
			const draw = () => {
				const t = kata(input.value.trim());
				hits.innerHTML = all.filter((c) => !t || kata('［' + c.title + '］' + c.chara).includes(t)).map((c) => `<button type="button" class="u-listitem${c.id === cur ? ' cur' : ''}" data-cos="${esc(c.id)}"><span class="tx"><b>${esc(c.chara)}</b><small${V.skMark(uniqOf(c.id))}>［${esc(c.title)}］／${esc(uniqOf(c.id))}</small></span></button>`).join('') || '<p class="lab">見つかりません</p>';
			};
			input.addEventListener('input', draw);
			hits.addEventListener('click', (e) => { const b = e.target.closest('[data-cos]'); if (!b) return; closePick(); set(i, b.dataset.cos); focusSlot(i); });
			input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const b = hits.querySelector('[data-cos]'); if (b && input.value.trim()) b.click(); } });
			el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePick(); focusSlot(i); } });
			draw();
			sh.root.querySelector('.pc').appendChild(el);
			sh.root.addEventListener('pointerdown', outside, true);
			// 枠のすぐ下。下が狭く、上のほうが広いときは上
			const r = UmaPc.rect(at), w = 330, below = UmaPc.vh() - r.bottom - 10, above = r.top - 10, left = Math.round(Math.max(8, Math.min(r.left, UmaPc.vw() - w - 8)));
			el.style.cssText = 'left:' + left + 'px;width:' + w + 'px;' + (below >= 240 || below >= above
				? 'top:' + Math.round(r.bottom + 2) + 'px;max-height:' + Math.round(Math.min(below, 320)) + 'px'
				: 'bottom:' + Math.round(UmaPc.vh() - r.top + 2) + 'px;max-height:' + Math.round(Math.min(above, 320)) + 'px');
			input.focus();
		}
		const focusSlot = (i) => { const b = box && box.querySelector('[data-slot="' + i + '"]'); if (b) b.focus(); };

		/** 小窓が開いていれば、6人と、種類の数の押せる・押せないを描き直す */
		H.draw = function () {
			if (!box || !box.isConnected || !T.S) return;
			const S = T.S, n = H.names(S).length;
			box.querySelectorAll('[data-a="uqn"]').forEach((b) => { b.disabled = +b.dataset.v < n; b.setAttribute('aria-pressed', String(+b.dataset.v === S.uqN)); });
			const six = box.querySelector('.uq-six');
			if (!doc) return;
			const s = slots(S), focused = sh.root.activeElement, fi = focused && six.contains(focused) ? focused.dataset.slot || focused.dataset.x : null;
			const html = s.map((uma, i) => {
				const K = D(), c = uma && K.costume(uma), dup = c && s.findIndex((x) => uniqOf(x) === uniqOf(uma)) !== i;
				return `<div class="uq-slot${i > 2 ? ' b' : ''}${c ? '' : ' empty'}"><button type="button" class="uq-who" data-slot="${i}" title="${c ? esc(K.fullName(uma) + '／' + uniqOf(uma) + (dup ? '（同じ固有。1つに数える）' : '')) : ''}"><i>${K.POS[i]}</i><span><b>${c ? esc(c.chara) : '衣装を選ぶ'}</b>${c ? `<small${V.skMark(uniqOf(uma))}>${dup ? '＝ 重なり' : esc(uniqOf(uma))}</small>` : ''}</span></button>${c ? `<button type="button" class="uq-x" data-x="${i}" aria-label="${K.POS[i]}を外す">${I('close')}</button>` : ''}</div>`;
			}).join('');
			if (six.innerHTML === html) return;
			six.innerHTML = html;
			if (fi !== null) focusSlot(fi);
		};

		/** 小窓の中身を作ったあとに1回呼ぶ */
		H.wire = function (el) {
			box = el;
			el.addEventListener('click', (e) => {
				const x = e.target.closest('[data-x]'), b = e.target.closest('[data-slot]');
				if (x) { set(+x.dataset.x, null); focusSlot(x.dataset.x); } else if (b) openPick(+b.dataset.slot, b);
			});
			H.draw();
			H.load();
		};
		H.closed = function () { closePick(); box = null; };

		window.addEventListener('storage', (e) => { if (e.key === REV && doc) H.load(); });
		window.addEventListener('pageshow', (e) => { if (e.persisted && doc) H.load(); });
		return H;
	};
})();
