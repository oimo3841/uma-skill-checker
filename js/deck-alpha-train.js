/* js/deck-alpha-train.js — Deck (αテスト) の「オススメサポ」の本育成の画面。スマホ版（js/deck-alpha.js）と PC版（js/pc/deck/support.js）で同じ中身を使う。
 * 計算は window.DeckAlphaSupport.front（練習性能がいちばん上の段の組の中で、スキルの数と平均効率で勝ち残る組）。ここは3組ずつ並べて比べる形だけ。
 * 条件は設定の supMin・supOwnTy・supStyle・supOwnFix・supOwnPin・supEx・supOff（除外と対象外は因子周回と共通）。見ている組・ページは保存しない。
 */
(function () {
	'use strict';
	const DECK_ALPHA_TRAIN_JS_VERSION = '2027-01-01q';
	/* 画面に出す文。差し替えはここだけ */
	const TEXT = {
		lead: '練習性能が上位の組', // 表の上の短い文
		leadLow: '条件内で練習性能が高い組', // いちばん上の段に、条件を満たす組が無いとき
		help: '練習性能が最上位の組だけを、スキルの数が多い順に並べています。数とスキル効率の両方で他の組に負ける組と、数がいちばん多い組の半分に届かない組は除きます。スキル効率は、取れるスキルの「評価点÷消費スキルPt」の平均です。',
		helpLow: 'この条件で練習性能がいちばん高い組を、スキルの数が多い順に並べています。数とスキル効率の両方で他の組に負ける組と、数がいちばん多い組の半分に届かない組は除きます。スキル効率は、取れるスキルの「評価点÷消費スキルPt」の平均です。',
	};
	const TYPE_ICON = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	const TYPE_NAME = ['', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
	const STYLES = [['nige', '逃げ'], ['senko', '先行'], ['sashi', '差し'], ['oikomi', '追込']];
	const PER_PAGE = 3;
	const api = () => window.DeckAlphaSupport;

	/**
	 * host: K()（DeckAlpha）・settings()・save()・phone・
	 *   inputs() → { M, parents, table, own（育成ウマ娘だけで得るスキル）, chara }（読み込みを含むので Promise でもよい）・
	 *   saved() → 今の本育成の6枚・paint()（描き直し。呼ばれる前に画面が閉じていたら何もしない）・alive() → この画面が出ているか・
	 *   help()・pick()・skill(id)・use(ids)・clear()・toast(文)
	 */
	function create(host) {
		let data = null, key = '', run = 0, busy = false, newPin = null;
		let sel = 0, page = 0, menu = null, open = false;
		const esc = (s) => host.K().esc(s);
		const settings = () => host.settings();
		const list = (k) => { const v = settings()[k]; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };
		const set = (k, v) => { settings()[k] = v; host.save(); };
		const toggle = (k, id) => set(k, list(k).includes(id) ? list(k).filter((x) => x !== id) : list(k).concat(id));
		const types = () => api().typesOf(settings());
		const card = (id) => api().card(id);
		const toFront = () => { sel = 0; page = 0; menu = null; };

		/** 条件が変わっていれば計算し直して描く */
		async function compute() {
			const mine = ++run;
			let req, unread;
			try {
				await api().load();
				const K = host.K(), i = await host.inputs();
				({ req, unread } = api().trainRequest({ K, M: i.M, settings: settings(), parents: i.parents, table: i.table, own: i.own, chara: i.chara }));
			} catch (e) { if (mine === run) fail(); return; }
			if (mine !== run || !host.alive()) return;
			const next = JSON.stringify([req.miss, req.excluded, req.typeMin, req.fixed, req.pins, req.chara, unread]);
			if (data && next === key) { busy = false; host.paint(); return; }
			busy = true; host.paint();
			let r;
			try { r = await api().front(req, () => mine !== run || !host.alive()); } catch (e) { if (mine === run) fail(); return; }
			if (!r || mine !== run) return;
			busy = false;
			if (newPin) {
				const pin = newPin; newPin = null;
				if (!r.sets.length && list('supOwnPin').includes(pin)) { toggle('supOwnPin', pin); host.toast('条件を満たすサポカの組がありません'); compute(); return; }
			}
			data = { sets: r.sets, low: r.low, miss: req.miss, all: req.all, unread, chara: req.chara }; key = next;
			toFront(); host.paint();
		}
		function fail() { busy = false; data = null; key = ''; host.toast('データを読み込めませんでした'); host.paint(); }

		const last = () => Math.max(0, Math.ceil((data ? data.sets.length : 0) / PER_PAGE) - 1);
		const shown = () => (data ? data.sets.slice(page * PER_PAGE, (page + 1) * PER_PAGE) : []);
		const current = () => shown()[sel] || shown()[0] || null;

		const img = (kind, k, alt) => '<img src="img/osusume-' + kind + '-' + k + '-2026-10-21.png" alt="' + esc(alt) + '">';
		const btn = (a, v, cls, extra, body) => '<button type="button" class="' + cls + '" data-r3="' + a + '" data-v="' + esc(v) + '"' + (extra || '') + '>' + body + '</button>';
		// ボタンと選択欄の見た目は、それぞれの画面の部品を使う
		const plain = (host.phone ? 'btn' : 'u-btn s') + ' r3-b', main = (host.phone ? 'btn pri' : 'u-btn p') + ' r3-b';

		function controls() {
			const ty = types(), style = api().styleOf(settings());
			// 持っていないカードが多いと表が下へ追い出されるので、4枚からは1つにまとめて一覧を開く
			const gone = list('supEx').filter(card);
			const chips = (gone.length > 3 ? [['持っていない', gone.length + '枚', 'exlist', '', '']] : gone.map((id) => ['持っていない', card(id).chara, 'unex', id]))
				.concat(list('supOwnFix').filter(card).map((id) => ['必ず入れる', card(id).chara, 'unfix', id]),
					list('supOwnPin').map((id) => ['ピン止め', host.K().skill(id).name, 'unpin', id]),
					list('supOff').map((id) => ['対象外', host.K().skill(id).name, 'unoff', id]));
			return '<div class="r3-ctl"><div class="r3-g"><span class="r3-lb">種類</span>' +
				[1, 2, 3, 4, 5, 6].map((t) => btn('type', t, 'r3-ty', ' aria-pressed="' + !!ty[t] + '" aria-label="' + TYPE_NAME[t] + ' ' + (ty[t] || 0) + '枚以上"', img('type', TYPE_ICON[t], TYPE_NAME[t]) + (ty[t] ? '<b>' + ty[t] + '</b>' : ''))).join('') + '</div>' +
				'<div class="r3-g">' + STYLES.map(([k, n]) => btn('style', k, 'r3-st', ' aria-pressed="' + (style === k) + '"', n)).join('') + '</div>' +
				'<div class="r3-g">' + btn('pick', '', plain, '', 'サポカを選ぶ') + btn('help', '', plain + ' r3-q', ' aria-label="説明"', '?') + '</div></div>' +
				(chips.length ? '<div class="r3-chips">' + chips.map(([t, name, a, id]) => btn(a, id, plain, '', esc(t + '：' + name) + (a === 'exlist' ? ' ▸' : ' ✕'))).join('') + '</div>' : '');
		}
		/** 表の上の段: 効率の基準・短い文・次の3組 */
		function top() {
			const all = data ? data.sets.length : 0, n = shown().length, start = page * PER_PAGE;
			const floor = api().floorKey(settings().supMin);
			const opts = [['5.6', '効率5.6以上'], ['5.0', '効率5.0以上'], ['4.4', '効率4.4以上'], ['4.0', '効率4.0以上'], ['3.5', '効率3.5以上'], ['all', '効率：すべて']];
			const lead = busy ? '計算中…' : data && !data.sets.length ? '' : data && data.low ? TEXT.leadLow : TEXT.lead;
			return '<div class="r3-top"><select class="' + (host.phone ? 'sel' : 'u-input') + '" data-s="min" aria-label="数えるスキル">' + opts.map(([v, t]) => '<option value="' + v + '"' + (v === floor ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
				'<span class="r3-lead">' + lead + '</span>' +
				(all > PER_PAGE ? '<span class="r3-pg">' + btn('page', -1, plain, (start ? '' : ' disabled') + ' aria-label="前の3組"', '‹') + '<span>' + (start + 1) + '–' + (start + n) + '/' + all + '</span>' + btn('page', 1, plain, (start + PER_PAGE < all ? '' : ' disabled') + ' aria-label="次の3組"', '›') + '</span>' : '') + '</div>';
		}
		function table() {
			const front = shown(), n = front.length;
			if (sel >= n) sel = 0;
			const byType = (a, b) => card(a).typeOrder - card(b).typeOrder || (a < b ? -1 : 1);
			const common = front[0].ids.filter((id) => front.every((s) => s.ids.includes(id))).sort(byType);
			const maxN = Math.max(...front.map((s) => s.n)), maxAvg = Math.max(...front.map((s) => +s.avg.toFixed(2)));
			const tile = (id) => { const c = card(id); return btn('card', id, 'r3-c', ' aria-expanded="' + (menu === id) + '" title="' + esc('［' + c.title + '］' + c.chara) + '"', img('type', TYPE_ICON[c.typeOrder], c.type) + '<span><b>' + esc(c.chara) + '</b></span>'); };
			const cell = (body, i, cls) => '<td class="' + (cls || '') + (i === sel ? ' on' : '') + '">' + body + '</td>';
			const row = (label, f, cls) => '<tr class="' + (cls || '') + '"><th scope="row">' + label + '</th>' + front.map(f).join('') + '</tr>';
			const head = (i, body) => btn('sel', i, 'r3-col', ' aria-pressed="' + (i === sel) + '"', body);
			const best = (on) => (n > 1 && on ? ' class="best"' : '');
			return '<table class="r3-t"><colgroup><col class="r3-l">' + '<col>'.repeat(n) + '</colgroup><tbody>' +
				row('スキル<small>/' + data.miss.length + '種</small>', (s, i) => cell(head(i, '<b' + best(s.n === maxN) + '>' + s.n + '</b>'), i), 'top') +
				row('スキル<wbr>効率', (s, i) => cell(head(i, '<b' + best(+s.avg.toFixed(2) === maxAvg) + '>' + (s.n ? s.avg.toFixed(2) : '—') + '</b>'), i), n > 1 && front.some((s) => s.ids.length > common.length) ? '' : 'end') +
				(n > 1 ? row('', (s, i) => cell(s.ids.filter((id) => !common.includes(id)).sort(byType).map(tile).join(''), i), 'diff') : '') +
				(common.length ? '<tr class="common"><th scope="row">' + (n > 1 ? '共通' : '') + '</th><td colspan="' + n + '"><div>' + common.map(tile).join('') + '</div></td></tr>' : '') + '</tbody></table>';
		}
		function cardMenu() {
			const c = menu && card(menu);
			if (!c) return '';
			const fixed = list('supOwnFix').includes(c.id);
			return '<div class="r3-menu">' + img('rarity', c.rarity.toLowerCase(), c.rarity) + '<span><small>［' + esc(c.title) + '］</small>' + esc(c.chara) + '</span>' + btn('ex', c.id, plain, '', '持っていない') + btn('fix', c.id, plain, '', fixed ? '指定を外す' : '必ず入れる') + '</div>';
		}
		function skills(s) {
			const K = host.K(), pins = list('supOwnPin'), offs = list('supOff');
			const names = (ids) => ids.slice().sort((a, b) => (K.EFF[b] || 0) - (K.EFF[a] || 0)).map((id) => btn('sk', id, 'supk' + (pins.includes(id) ? ' pin' : '') + (offs.includes(id) ? ' off' : ''), '', esc(K.skill(id).name))).join('、');
			return '<div class="r3-sks">' + s.parts.map((p) => { const c = card(p.id); return '<div>' + img('type', TYPE_ICON[c.typeOrder], c.type) + '<b>' + esc(c.chara) + '</b> ' + p.add.length + '種<p>' + names(p.add) + '</p></div>'; }).join('') + '</div>';
		}
		function body() {
			if (!data) return busy ? '<p class="r3-none">計算中…</p>' : '';
			const s = current();
			if (!s) return '<p class="r3-none">条件を満たすサポカの組がありません</p>';
			const saved = (host.saved() || []).filter(Boolean);
			const same = saved.slice().sort().join() === s.ids.slice().sort().join();
			return (data.unread ? '<p class="r3-note">未読の' + data.unread + '種は数えません</p>' : '') + table() + cardMenu() +
				'<div class="r3-acts">' + (same ? btn('clear', '', plain, '', 'リセット') : btn('use', '', main, '', 'この編成にする')) +
				btn('open', '', plain, ' aria-expanded="' + open + '"', 'スキル ' + (open ? '▴' : '▾')) + '</div>' + (open ? skills(s) : '');
		}
		function html() { return '<div class="r3' + (host.phone ? ' sp' : '') + (busy ? ' busy' : '') + '">' + controls() + top() + body() + '</div>'; }

		/** data-r3 を持つ部品が押されたとき */
		function act(a, v) {
			if (a === 'sel') { sel = +v; menu = null; }
			else if (a === 'page') { page = Math.max(0, Math.min(last(), page + +v)); sel = 0; menu = null; }
			else if (a === 'card') menu = menu === v ? null : v;
			else if (a === 'open') open = !open;
			else if (a === 'help') { host.help(); return; }
			else if (a === 'pick') { host.pick(); return; }
			else if (a === 'exlist') { host.excluded(); return; }
			else if (a === 'sk') { host.skill(v); return; }
			else if (a === 'use') { const s = current(); if (s) host.use(s.ids.slice()); return; }
			else if (a === 'clear') { host.clear(); return; }
			else {
				if (a === 'type') {
					const next = types(), t = +v, total = Object.values(next).reduce((n, x) => n + x, 0);
					const up = (next[t] || 0) + 1;
					if (up > (t === 6 ? 1 : 3) || total >= 6) delete next[t]; else next[t] = up;
					set('supOwnTy', next);
				} else if (a === 'style') set('supStyle', api().styleOf(settings()) === v ? '' : v);
				else if (a === 'ex') { if (!list('supEx').includes(v)) toggle('supEx', v); set('supOwnFix', list('supOwnFix').filter((x) => x !== v)); }
				else if (a === 'fix') toggle('supOwnFix', v);
				else if (a === 'unex') toggle('supEx', v);
				else if (a === 'unfix') toggle('supOwnFix', v);
				else if (a === 'unpin') toggle('supOwnPin', v);
				else if (a === 'unoff') toggle('supOff', v);
				else return;
				menu = null; compute(); return;
			}
			host.paint();
		}
		/** 描いたあと: 名前は1行。入りきらないときは横だけ詰める。表を横に送っても次の3組・前の3組へ */
		function fit(root) {
			root.querySelectorAll('.r3-c span').forEach((x) => { const b = x.firstChild; b.style.transform = ''; const w = x.clientWidth, need = b.offsetWidth; if (w && need > w) b.style.transform = 'scaleX(' + (w / need) + ')'; });
			const t = root.querySelector('.r3-t');
			if (!t) return;
			let x0 = null, y0 = 0;
			t.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
			t.addEventListener('touchend', (e) => {
				if (x0 === null) return;
				const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
				if (Math.abs(dx) >= 50 && Math.abs(dx) >= Math.abs(dy) * 1.5) act('page', dx < 0 ? 1 : -1);
			}, { passive: true });
		}

		return { html, act, fit, compute,
			/** 小窓が使う、いま出している計算の対象（id）。出していなければ null */
			view: () => (data ? { miss: data.miss, all: data.all, chara: data.chara } : null),
			/** 「?」の文。いちばん上の段に条件を満たす組が無いときは、書き出しを替える */
			helpText: () => (data && data.low ? TEXT.helpLow : TEXT.help),
			pinned(id) { newPin = id; } };
	}

	window.DeckAlphaTrain = { version: DECK_ALPHA_TRAIN_JS_VERSION, create, TEXT };
})();
