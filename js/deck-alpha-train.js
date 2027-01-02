/* js/deck-alpha-train.js — Deck (αテスト) の「オススメサポ」の本育成の画面。スマホ版（js/deck-alpha.js）と PC版（js/pc/deck/support.js）で同じ中身を使う。
 * 計算は window.DeckAlphaSupport.front（練習性能が上位の15組）。ここは、スキル数・スキル効率・評価点のどれかの高い順に、3組ずつ並べて比べる。
 * 条件は設定の supMin・supOwnTy・supStyle・supOwnFix・supOwnPin・supEx・supOff（除外と対象外は因子周回と共通）。見ている組・ページ・ソートは保存しない。
 */
(function () {
	'use strict';
	const DECK_ALPHA_TRAIN_JS_VERSION = '2027-01-03b';
	/* 画面に出す文。差し替えはここだけ */
	const TEXT = {
		lead: (n) => '練習性能の上位' + n + '組', // 表の上の短い文
		help: '指定した種類と枚数で作れる中から、練習性能の上位15組を出しています。表の左の「スキル」「スキル効率」「評価点」を押すと、その高い順にソートします。スキル効率は、取れるスキルの「評価点÷消費スキルPt」の平均です。',
		soon: '育成ウマ娘の適性と進化スキルは近日公開予定',
		score: '評価点は、サポカ6枚と育成ウマ娘から得られるスキルを、どの組も同じスキルPtで取ったときの最大の目安です。ステータス・固有スキル・親の因子は含みません。脚質はいくつでも選べます。選んだ脚質を適性A、ほかの脚質を適性Dとして計算します。選ばないときは、どの脚質もAです。',
	};
	const TYPE_ICON = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	const TYPE_NAME = ['', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
	const STYLES = [['nige', '逃げ'], ['senko', '先行'], ['sashi', '差し'], ['oikomi', '追込']];
	const PER_PAGE = 3;
	const BUDGET = 9000; // 評価点を比べるための固定のスキルPt。画面には出さない
	/**
	 * 順位の組（「1–3位」「4–6位」…）を直接選ぶ並び。本育成・因子周回（js/deck-alpha-support.js）・UmaStar（js/main-recommend.js）で同じ。
	 * all 組を per 組ずつ、page が今の組の番号。btn(番号, 属性, 文) で各画面のボタンを作る。1組ぶんで足りるときは出さない。
	 */
	function ranks(all, per, page, btn) {
		if (all <= per) return '';
		let out = '';
		for (let i = 0; i * per < all; i++) {
			const s = i * per + 1, e = Math.min(all, s + per - 1);
			out += btn(i, ' aria-pressed="' + (i === page) + '"', (e > s ? s + '–' + e : e) + '位');
		}
		return '<div class="r3-ranks" role="group" aria-label="順位">' + out + '</div>';
	}
	const wait = () => new Promise((ok) => setTimeout(ok, 0));
	const api = () => window.DeckAlphaSupport;

	/**
	 * host: K()（DeckAlpha）・settings()・save()・phone・
	 *   inputs() → { M, parents, table, own（育成ウマ娘だけで得るスキル）, chara }（読み込みを含むので Promise でもよい）・
	 *   saved() → 今の本育成の6枚・paint()（描き直し。呼ばれる前に画面が閉じていたら何もしない）・alive() → この画面が出ているか・
	 *   help()・pick()・skill(id)・use(ids)・clear()・toast(文)
	 */
	function create(host) {
		let data = null, key = '', run = 0, busy = false, newPin = null, keepPage = false;
		let sel = 0, page = 0, menu = null, open = false, by = 'n'; // by: ソート（n＝スキル数／eff＝スキル効率／score＝評価点）
		let calc = null, ctx = null, scores = new Map(), filling = 0;
		const esc = (s) => host.K().esc(s);
		const settings = () => host.settings();
		const list = (k) => { const v = settings()[k]; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };
		const set = (k, v) => { settings()[k] = v; host.save(); };
		const toggle = (k, id) => set(k, list(k).includes(id) ? list(k).filter((x) => x !== id) : list(k).concat(id));
		const types = () => api().typesOf({ supMode: 'own', supOwnKinds: settings().supOwnKinds, supOwnFr: settings().supOwnFr, supOwnMins: settings().supOwnMins, supOwnFix: settings().supOwnFix, supEx: settings().supEx, supOwnFriendFree: settings().supOwnFriendFree });
		/** 必ず入れるカード（自分で指定したものと、初めから入る最新シナリオの友人） */
		const held = () => api().heldOf(Object.assign({}, settings(), { supMode: 'own' }));
		/** 種類の絵を押した・「何種類以上」を選んだ。数はすぐ描き直し、計算は続けて押し終わってから（350ms）1回だけ */
		let tyTimer = 0;
		function typeChanged() { menu = null; run++; busy = !!data; host.paint(); clearTimeout(tyTimer); tyTimer = setTimeout(() => { if (host.alive()) compute(); }, 350); }
		function cycleType(t) {
			const get = (k) => settings()[api().keyOf('own', k)], put = (k, v) => set(api().keyOf('own', k), v);
			window.DeckAlphaFarm.cycle(get, put, t, 'own'); typeChanged();
		}
		function setKinds(n) { set('supOwnKinds', n); typeChanged(); }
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
				await api().load(); Object.assign(req, types()); req.fixed = req.fixed.filter((id) => req.fr || !api().isFriend(id));
				calc = calc || await window.DeckExamScore.load();
				ctx = { own: [...(i.own || [])] };
			} catch (e) { if (mine === run) fail(); return; }
			if (mine !== run || !host.alive()) return;
			const next = JSON.stringify([req.miss, req.excluded, req.weak, req.kinds, req.fr, req.mins, req.over, req.fixed, req.pins, req.chara, unread]);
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
			data = { sets: r.sets, miss: req.miss, all: req.all, unread, chara: req.chara }; key = next;
			if (keepPage) { keepPage = false; menu = null; page = Math.min(page, last()); } else toFront(); host.paint();
		}
		function fail() { busy = false; data = null; key = ''; host.toast('データを読み込めませんでした'); host.paint(); }

		/** 評価点: 出している3組ぶん（評価点でソートするときは全部の組）を、画面を描いたあとで1組ずつ計算する。条件が同じ組は計算し直さない */
		const scoreKey = (s) => JSON.stringify([s.ids.slice().sort(), api().stylesOf(settings()), list('supOff'), ctx]);
		const scoreOf = (s) => scores.get(scoreKey(s));
		async function fill() {
			const mine = ++filling;
			for (const s of unscored()) {
				if (scoreOf(s) !== undefined) continue;
				await wait();
				if (mine !== filling || !host.alive()) return;
				const on = api().stylesOf(settings()), apt = on.length ? Object.fromEntries(STYLES.map(([k]) => [k, on.includes(k) ? 'A' : 'D'])) : null;
				const r = calc.score(s.ids, { budget: BUDGET, own: ctx.own, skip: list('supOff'), apt });
				scores.set(scoreKey(s), Math.round(r.score / 100) * 100);
				if (mine === filling && host.alive()) host.paint();
			}
		}
		const last = () => Math.max(0, Math.ceil((data ? data.sets.length : 0) / PER_PAGE) - 1);
		/** 評価点でソートするのに、まだ計算していない組がある */
		const waiting = () => by === 'score' && !!data && data.sets.some((s) => scoreOf(s) === undefined);
		/** ソートした15組。同じ値は練習性能の順。評価点は、全部そろうまで前の並び（スキル数の順）で出す */
		const ordered = () => {
			if (!data) return [];
			const key = by === 'eff' ? (s) => +s.avg.toFixed(2) : by === 'score' && !waiting() ? (s) => scoreOf(s) : (s) => s.n;
			return data.sets.map((s, i) => [s, i]).sort((a, b) => key(b[0]) - key(a[0]) || a[1] - b[1]).map((x) => x[0]);
		};
		const shown = () => ordered().slice(page * PER_PAGE, (page + 1) * PER_PAGE);
		const unscored = () => (by === 'score' && data ? data.sets : shown()).filter((s) => scoreOf(s) === undefined);
		const current = () => shown()[sel] || shown()[0] || null;

		const img = (kind, k, alt) => '<img src="img/osusume-' + kind + '-' + k + '-2026-10-21.png" alt="' + esc(alt) + '">';
		const btn = (a, v, cls, extra, body) => '<button type="button" class="' + cls + '" data-r3="' + a + '" data-v="' + esc(v) + '"' + (extra || '') + '>' + body + '</button>';
		// ボタンと選択欄の見た目は、それぞれの画面の部品を使う
		const plain = (host.phone ? 'btn' : 'u-btn s') + ' r3-b', main = (host.phone ? 'btn pri' : 'u-btn p') + ' r3-b';

		function controls() {
			const on = api().stylesOf(settings());
			// 持っていないカードが多いと表が下へ追い出されるので、4枚からは1つにまとめて一覧を開く
			const gone = list('supEx').filter(card);
			const chips = (gone.length > 3 ? [['除外', gone.length + '枚', 'exlist', '', '']] : gone.map((id) => ['除外', card(id).chara, 'unex', id]))
				.concat(list('supOwnFix').filter((id) => id !== api().latestFriend() && card(id)).map((id) => ['必ず入れる', card(id).chara, 'unfix', id]),
					list('supOwnPin').map((id) => ['ピン止め', host.K().skill(id).name, 'unpin', id]),
					list('supOff').map((id) => ['対象外', host.K().skill(id).name, 'unoff', id]));
			const ty = types(), tys = window.DeckAlphaFarm.typeRow(ty, 'data-r3'), kinds = window.DeckAlphaFarm.kindSelect(ty, host.phone ? 'sel' : 'u-input');
			const same1 = btn('pick', '', plain, '', 'サポカを選ぶ') + btn('help', '', plain + ' r3-q', ' aria-label="説明"', '?');
			return (host.phone ? tys : '') + '<div class="r3-ctl">' + (host.phone ? '' : tys) + kinds + (host.phone ? '' : same1 + '</div><div class="r3-ctl">') +
				'<div class="r3-g">' + STYLES.map(([k, n]) => btn('style', k, 'r3-st', ' aria-pressed="' + on.includes(k) + '"', n)).join('') + '</div>' + (host.phone ? '' : top()) + '</div>' + (host.phone ? top() : '') +
				(chips.length ? '<div class="r3-chips">' + chips.map(([t, name, a, id]) => btn(a, id, plain, '', esc(t + '：' + name) + (a === 'exlist' ? ' ▸' : ' ✕'))).join('') + '</div>' : '');
		}
		const lead = () => (busy || waiting() ? '計算中…' : !data || !data.sets.length ? '' : TEXT.lead(data.sets.length));
		/** 表の上の段: 効率の基準・短い文（スマホ） */
		function top() {
			const floor = api().floorKey(settings().supMin);
			const opts = [['5.6', '効率5.6以上'], ['5.0', '効率5.0以上'], ['4.4', '効率4.4以上'], ['4.0', '効率4.0以上'], ['3.5', '効率3.5以上'], ['all', '効率：すべて']];
			return '<div class="r3-top"><select class="' + (host.phone ? 'sel' : 'u-input') + '" data-s="min" aria-label="数えるスキル">' + opts.map(([v, t]) => '<option value="' + v + '"' + (v === floor ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
				(host.phone ? '<span class="r3-lead">' + lead() + '</span>' : '') +
				(host.phone ? btn('pick', '', plain, '', 'サポカを選ぶ') + btn('help', '', plain + ' r3-q', ' aria-label="説明"', '?') : '') + '</div>';
		}
		function pager() {
			const text = host.phone ? '' : '<span class="r3-lead">' + lead() + '</span>';
			const to = ranks(data ? data.sets.length : 0, PER_PAGE, page, (i, extra, t) => btn('page', i, 'r3-st r3-rg', extra, t));
			return text || to ? '<div class="fc-pg">' + text + to + '</div>' : '';
		}
		function table() {
			const front = shown(), n = front.length;
			if (sel >= n) sel = 0;
			const byType = (a, b) => card(a).typeOrder - card(b).typeOrder || (a < b ? -1 : 1);
			const common = front[0].ids.filter((id) => front.every((s) => s.ids.includes(id))).sort(byType);
			const th = (k, label) => '<th scope="row"' + (by === k ? ' aria-sort="descending"' : '') + '>' + btn('by', k, 'r3-by', ' aria-pressed="' + (by === k) + '" title="高い順にソート"', label) + '</th>';
			const maxN = Math.max(...front.map((s) => s.n)), maxAvg = Math.max(...front.map((s) => +s.avg.toFixed(2)));
			const tile = (id, icon) => { const c = card(id); return '<div class="fc-cw">' + btn('card', id, 'r3-c', ' aria-expanded="' + (menu === id) + '" title="' + esc('［' + c.title + '］' + c.chara) + '"', (icon ? img('type', TYPE_ICON[c.typeOrder], c.type) : '') + '<span><b>' + esc(c.chara) + '</b></span>') + btn('ex', id, 'fc-x', ' aria-label="' + esc(c.chara) + 'を除外" title="除外"', '×') + '</div>'; };
			const lists = front.map((s) => s.ids.filter((id) => !common.includes(id)).sort(byType)), typeOf = (id) => card(id).typeOrder;
			const head1 = (t) => '<th scope="row" class="ic">' + (t ? img('type', TYPE_ICON[t], TYPE_NAME[t]) : '') + '</th>';
			const diff = () => (lists[0] || []).map((_, k) => { const ids = lists.map((l) => l[k]), t = typeOf(ids[0]), same = ids.every((id) => typeOf(id) === t), lastRow = k === lists[0].length - 1;
				return '<tr class="c' + (lastRow ? ' diff' : '') + '">' + head1(0) + ids.map((id, i) => cell(tile(id, true), i)).join('') + '</tr>'; }).join('');
			const cell = (body, i, cls) => '<td class="' + (cls || '') + (i === sel ? ' on' : '') + '">' + body + '</td>';
			const row = (k, label, f, cls) => '<tr class="' + (cls || '') + '">' + th(k, label) + front.map(f).join('') + '</tr>';
			const head = (i, body) => btn('sel', i, 'r3-col', ' aria-pressed="' + (i === sel) + '"', body);
			const best = (on) => (n > 1 && on ? ' class="best"' : '');
			return '<table class="r3-t"><colgroup><col class="r3-l">' + '<col>'.repeat(n) + '</colgroup><tbody>' +
				row('n', 'スキル<small>/' + data.miss.length + '</small>', (s, i) => cell(head(i, '<small class="r3-rk' + (page * PER_PAGE + i > 8 ? ' w' : '') + '">' + (page * PER_PAGE + i + 1) + '位</small><b' + best(s.n === maxN) + '>' + s.n + '</b>'), i), 'top') +
				row('eff', 'スキル効率', (s, i) => cell(head(i, '<b' + best(+s.avg.toFixed(2) === maxAvg) + '>' + (s.n ? s.avg.toFixed(2) : '—') + '</b>'), i), '') +
				row('score', '評価点', (s, i) => cell(head(i, '<b' + best(front.every((x) => scoreOf(x) && (x === s || scoreOf(s) >= scoreOf(x) * 1.01))) + '>' + (scoreOf(s) ? '<small>約</small>' + scoreOf(s).toLocaleString() : '<small>計算中</small>') + '</b>'), i), (lists[0].length ? 'pt' : 'pt end')) +
				diff() + common.map((id) => '<tr class="c both">' + head1(typeOf(id)) + '<td colspan="' + n + '">' + tile(id) + '</td></tr>').join('') + '</tbody></table>';
		}
		function cardMenu() {
			const c = menu && card(menu);
			if (!c) return '';
			const fixed = held().includes(c.id);
			return '<div class="r3-menu">' + img('rarity', c.rarity.toLowerCase(), c.rarity) + '<span><small>［' + esc(c.title) + '］</small>' + esc(c.chara) + '</span>' + btn('fix', c.id, plain, '', fixed ? '指定を外す' : '必ず入れる') + '</div>';
		}
		function skills(s) {
			const K = host.K(), pins = list('supOwnPin'), offs = list('supOff');
			const names = (ids) => ids.slice().sort((a, b) => (K.EFF[b] || 0) - (K.EFF[a] || 0)).map((id) => btn('sk', id, 'supk' + (pins.includes(id) ? ' pin' : '') + (offs.includes(id) ? ' off' : ''), '', esc(K.skill(id).name))).join('、');
			return '<div class="r3-sks">' + s.parts.map((p) => { const c = card(p.id); return '<div>' + img('type', TYPE_ICON[c.typeOrder], c.type) + '<b>' + esc(c.chara) + '</b> ' + p.add.length + '種<p>' + names(p.add) + '</p></div>'; }).join('') + '</div>';
		}
		function body() {
			if (!data) return busy ? '<p class="r3-none">計算中…</p>' : '';
			const s = current();
			const saved = (host.saved() || []).filter(Boolean);
			// スマホでは、本育成のサポカが入っているあいだは、どの組を見ていても「リセット」を出す（PC には別の「リセット」がある）
			const clear = host.phone && saved.length ? btn('clear', '', plain, '', 'リセット') : '';
			if (!s) return '<p class="r3-none">' + (types().over ? '指定が6枚を超えています。' : 'この指定で作れる組がありません。') + '</p>' + (clear && '<div class="r3-acts">' + clear + '</div>');
			const same = saved.slice().sort().join() === s.ids.slice().sort().join();
			return (data.unread ? '<p class="r3-note">親が持っているか不明なスキル' + data.unread + '種は数に含めていません</p>' : '') + pager() + table() + (host.phone ? '<p class="r3-note r3-soon">' + TEXT.soon + '</p>' : '') + cardMenu() +
				'<div class="r3-acts">' + (!host.phone ? btn('use', '', main, same ? ' disabled' : '', 'この編成にする') : clear + (same ? '' : btn('use', '', main, '', 'この編成にする'))) +
				btn('open', '', plain, ' aria-expanded="' + open + '"', 'スキル ' + (open ? '▴' : '▾')) + (host.phone ? '' : '<span class="r3-note r3-soon">' + TEXT.soon + '</span>') + '</div>' + (open ? skills(s) : '');
		}
		function html() { return '<div class="r3' + (host.phone ? ' sp' : '') + (busy ? ' busy' : '') + '">' + controls() + body() + '</div>'; }

		/* 順位の表のサポカに当てたときの小窓（js/hover-tip.js） */
		if (window.UmaHoverTip) window.UmaHoverTip.card('[data-r3="card"],[data-r3="unex"],[data-r3="unfix"]', (el) => {
			const id = el.dataset.v, c = card(id);
			if (!c || !data) return null;
			const s = [current()].concat(shown()).find((x) => x && x.ids.includes(id)), part = s && s.parts.find((x) => x.id === id);
			const has = () => { const all = new Set(c.hint.concat(c.events.flatMap((e) => e.alts.flat()))); return (data.miss || []).filter((x) => all.has(x)); };
			return window.UmaDeckBuilds.cardTip(c, part ? part.add : has(), part ? '＋' : '');
		});

		/** 「必ず入れる」（表のメニューと「サポカを選ぶ」）。友人は1枚なので、指定したら入れ替えて、友人を1枚にする */
		function pinCard(id) {
			const friend = api().isFriend(id);
			set('supOwnFix', list('supOwnFix').filter((x) => x !== id && !(friend && api().isFriend(x))).slice(-5).concat(id));
			if (friend) { set('supOwnFr', 1); set('supOwnFriendFree', false); }
		}
		/** 指定を外す。最新シナリオの友人を外したら、足し直さない */
		function unpinCard(id) {
			set('supOwnFix', list('supOwnFix').filter((x) => x !== id));
			if (id === api().latestFriend()) set('supOwnFriendFree', true);
		}
		/** data-r3 を持つ部品が押されたとき */
		function act(a, v) {
			if (a === 'sel') { sel = +v; menu = null; }
			else if (a === 'page') { page = Math.max(0, Math.min(last(), +v)); sel = 0; menu = null; }
			else if (a === 'by') { if (by === v) return; by = v; toFront(); }
			else if (a === 'card') menu = menu === v ? null : v;
			else if (a === 'open') open = !open;
			else if (a === 'help') { host.help(); return; }
			else if (a === 'ty') { cycleType(+v); return; }
			else if (a === 'pick') { host.pick(); return; }
			else if (a === 'exlist') { host.excluded(); return; }
			else if (a === 'sk') { host.skill(v); return; }
			else if (a === 'use') { const s = current(); if (s) host.use(s.ids.slice()); return; }
			else if (a === 'clear') { host.clear(); return; }
			else {
				if (a === 'style') set('supStyle', api().toggleStyle(settings().supStyle, v));
				else if (a === 'ex') { if (!list('supEx').includes(v)) toggle('supEx', v); set('supOwnFix', list('supOwnFix').filter((x) => x !== v)); }
				else if (a === 'fix') { if (held().includes(v)) unpinCard(v); else pinCard(v); }
				else if (a === 'unex') toggle('supEx', v);
				else if (a === 'unfix') unpinCard(v);
				else if (a === 'unpin') toggle('supOwnPin', v);
				else if (a === 'unoff') toggle('supOff', v);
				else return;
				menu = null; keepPage = a !== 'style'; compute(); return;
			}
			host.paint();
		}
		/** 描いたあと: 名前は1行。入りきらないときは横だけ詰める。表を横に送っても次の3組・前の3組へ */
		function fit(root) {
			if (calc && ctx && data && !busy && unscored().length) fill();
			const wt = root.querySelector('.r3.sp .r3-t');
		if (wt) { const cols = [...wt.querySelectorAll('col')], on = wt.querySelector('tr.top td.on'), i = on ? on.cellIndex : 0, free = wt.clientWidth - cols[0].offsetWidth || wt.clientWidth - 56;
			if (cols.length === 4) cols.slice(1).forEach((c, k) => { c.style.width = (free * (k + 1 === i ? 0.38 : 0.31)) + 'px'; }); }
		root.querySelectorAll('.r3-c span').forEach((x) => { const b = x.firstChild; b.style.transform = ''; const w = x.clientWidth, need = b.offsetWidth; if (w && need > w) b.style.transform = 'scaleX(' + (w / need) + ')'; });
			const t = root.querySelector('.r3-t');
			if (!t) return;
			let x0 = null, y0 = 0;
			t.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
			t.addEventListener('touchend', (e) => {
				if (x0 === null) return;
				const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
				if (Math.abs(dx) >= 50 && Math.abs(dx) >= Math.abs(dy) * 1.5) act('page', page + (dx < 0 ? 1 : -1));
			}, { passive: true });
		}

		return { html, act, fit, compute, setKinds, pinCard,
			/** 小窓が使う、いま出している計算の対象（id）。出していなければ null */
			view: () => (data ? { miss: data.miss, all: data.all, chara: data.chara } : null),
			/** 「?」の文。いちばん上の段に条件を満たす組が無いときは、書き出しを替える */
			helpText: () => TEXT.help + TEXT.score,
			pinned(id) { newPin = id; } };
	}

	window.DeckAlphaTrain = { version: DECK_ALPHA_TRAIN_JS_VERSION, create, ranks, TEXT };
})();
