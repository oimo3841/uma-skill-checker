/* js/pc/deck/support.js — オススメサポ（技能試験の表だけ）。左の欄が条件、右が順位表とサポカ。上の切り替えで本育成の6枚と因子周回の6枚。
 * 計算は window.DeckAlphaSupport、条件の持ち方（設定の supMode・supMin・supEx・supN・supBy・supTy・supFix・supPin・supOff・sup）は今の画面と同じ。
 * 「対象から外す」は、「再計算」を押すまで組に反映しない（今の画面と同じ）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const D = UmaPc.deck = UmaPc.deck || {};
	const ICON = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	const TYPES = ['', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
	const RANKS = 5;
	/* 順位表は出さない（おいもさんの決定）。計算と表の部品は残す。出すときはここを true にする */
	const SHOW_RANK = false;

	D.makeSupport = function (T) {
		const C = () => T.C, esc = (s) => T.K.esc(s), api = () => T.bridge.support;
		let data = null, key = '', run = 0, newPin = null, box = null;

		const mode = () => api().modeOf(T.c.settings);
		const key_ = (k) => api().keyOf(mode(), k);
		const list = (k) => (Array.isArray(T.c.settings[key_(k)]) ? T.c.settings[key_(k)].filter((v) => typeof v === 'string') : []);
		const count = () => api().countOf(T.c.settings);
		const types = () => api().typesOf(T.c.settings);
		const set = (k, v) => { T.c.settings[key_(k)] = v; T.saveSettings(); };
		const B = () => window.UmaDeckBuilds;
		const exam = () => T.c.doc.builds.exam;
		const toggle = (k, id) => set(k, list(k).includes(id) ? list(k).filter((x) => x !== id) : list(k).concat(id));
		const byEff = () => T.c.settings.supBy === 'eff';
		const effSum = (ids) => ids.reduce((n, id) => n + C().effOf(T.c, id), 0).toFixed(1);
		const sorted = (ids) => C().byEff(T.c, ids.map(T.K.skill));

		const img = (kind, k, alt) => '<img src="img/osusume-' + kind + '-' + k + '-2026-10-21.png" alt="' + esc(alt) + '">';
		const icon = (c) => '<span class="d-supi">' + img('type', ICON[c.typeOrder], c.type) + img('rarity', c.rarity.toLowerCase(), c.rarity) + '</span>';
		const cardName = (c) => '［' + c.title + '］' + c.chara;
		const skb = (id) => '<button type="button" class="d-supk' + (list('supPin').includes(id) ? ' pin' : '') + (list('supOff').includes(id) ? ' off' : '') + '" data-s="sk" data-v="' + esc(id) + '">' + esc(T.K.skill(id).name) + '</button>';
		const sks = (ids) => sorted(ids).map((s) => skb(s.id)).join('、');

		const rankSide = (first) => ({ ranks: first ? [first] : [], sel: 0, done: !first || !first.cards.length, busy: false });
		async function solve() {
			await api().load();
			const c = T.c;
			const { req, unread } = api().request({ K: T.K, M: c.M, settings: c.settings, parents: C().selected(c), table: new Set(Object.keys(C().curSet(c).skills)), own: C().ownX(c) });
			if (SHOW_RANK) req.rankEff = T.K.EFF;
			const kind = await api().solve(req);
			const eff = await api().solve(Object.assign({}, req, { eff: T.K.EFF }));
			return { miss: req.miss, all: req.all, unread, req, kind: rankSide(kind), eff: rankSide(eff) };
		}
		/** 条件が変わったかを見る鍵（対象から外すは含めない） */
		function keyNow() {
			const c = T.c, x = C().ownX(c);
			return JSON.stringify([api().floorKey(c.settings.supMin), x && [...x], Object.keys(C().curSet(c).skills),
				C().selected(c).map((p) => p.id), c.M.gpOn, count(), list('supEx'), types(), list('supFix'), list('supPin')]);
		}
		const sameAs = (on, now) => !!on && on.cards.slice().sort().join() + '/' + on.skills.slice().sort().join() === now.cards.slice().sort().join() + '/' + now.skills.slice().sort().join();
		const picked = (r) => (r ? r.fixed.concat(r.cards) : []);
		const nowSet = (r) => ({ cards: picked(r).map((c) => c.id), skills: [...new Set(picked(r).flatMap((c) => c.skills))] });

		/* ---------- 順位表 ---------- */
		/* サポカを列、順位を行にする。どの組にも入るサポカは左に寄せて白抜きのマス、区切りの線の右が組ごとに違うサポカ */
		function table(side, missN) {
			if (!side.ranks.length) return '<p>条件を満たすサポカの組がありません</p>';
			const sets = side.ranks.map((x) => x.fixed.concat(x.cards)), byId = new Map(), num = new Map();
			sets.forEach((s) => s.forEach((c) => { byId.set(c.id, c); num.set(c.id, (num.get(c.id) || 0) + 1); }));
			const common = [...num.keys()].filter((id) => sets.length > 1 && num.get(id) === sets.length), others = [...num.keys()].filter((id) => !common.includes(id));
			const cols = common.concat(others), edge = (i) => (common.length && i === common.length ? ' edge' : '');
			const head = (id, i) => { const c = byId.get(id); return '<th class="card' + edge(i) + '"><button type="button" data-s="card" data-v="' + esc(c.id) + '" aria-label="' + esc(cardName(c)) + '"><span class="d-supi">' + img('type', ICON[c.typeOrder], c.type) + (c.rarity === 'SR' ? img('rarity', 'sr', 'SR') : '') + '</span><span class="v"><b>' + esc(c.chara) + '</b><small>' + esc(c.title) + '</small></span></button></th>'; };
			const cell = (set, id, i) => '<td class="c' + edge(i) + '">' + (set.some((c) => c.id === id) ? '<i class="t' + byId.get(id).typeOrder + (common.includes(id) ? ' com' : '') + '" role="img" aria-label="入る"></i>' : '') + '</td>';
			const rows = sets.map((set, i) => '<tr' + (i === side.sel ? ' class="on"' : '') + '><th><button type="button" data-s="rank" data-v="' + i + '" aria-pressed="' + (i === side.sel) + '">' + (i + 1) + '位</button></th><td>' + side.ranks[i].got + '</td><td>' + effSum(set.flatMap((c) => c.add)) + '</td><td class="soon">Coming Soon</td>' + cols.map((id, k) => cell(set, id, k)).join('') + '</tr>').join('');
			return '<div class="d-rankbox"><table class="d-rank u-paper"><thead><tr><th>順位</th><th>種類<small>／' + missN + '</small></th><th>効率</th><th>トレーニング<br>性能</th>' + cols.map(head).join('') + '</tr></thead><tbody>' + rows +
				(side.done ? '' : '<tr><td colspan="' + (4 + cols.length) + '">計算中…</td></tr>') + '</tbody></table></div>';
		}

		function html() {
			const c = T.c, n = count(), by = byEff() ? 'eff' : 'kind', side = data[by], r = side.ranks[side.sel] || null;
			const exCards = list('supEx').filter(api().card), offs = list('supOff'), ty = types(), total = Object.values(ty).reduce((a, b) => a + b, 0);
			const on = C().supOn(c), same = sameAs(on, nowSet(r));
			const floor = api().floorKey(c.settings.supMin);
			const step = (t) => '<div class="row"><span>' + TYPES[t] + '</span><span class="sp"></span><button type="button" class="u-btn s" data-s="ty" data-v="' + t + '" data-d="-1" aria-label="' + TYPES[t] + 'を減らす"' + (ty[t] ? '' : ' disabled') + '>−</button><b>' + (ty[t] || 0) + '</b><button type="button" class="u-btn s" data-s="ty" data-v="' + t + '" data-d="1" aria-label="' + TYPES[t] + 'を増やす"' + (total >= n || (t === 6 && ty[t]) ? ' disabled' : '') + '>＋</button></div>';
			const row = (card, held) => '<div class="d-supc">' + icon(card) + '<button type="button" class="d-supn" data-s="card" data-v="' + esc(card.id) + '"><small>［' + esc(card.title) + '］</small><b>' + esc(card.chara) + '</b></button><b class="d-supg">' + (byEff() ? '＋' + effSum(card.add) + ' <small>' + card.add.length + '種</small>' : '＋' + card.add.length + '種 <small>' + effSum(card.add) + '</small>') + '</b><button type="button" class="u-btn s" data-s="' + (held ? 'unfix' : 'ex') + '" data-v="' + esc(card.id) + '">' + (held ? '指定を外す' : '除外') + '</button><div class="d-sups">' + sks(card.add) + '</div></div>';
			let slots = '';
			for (let i = (r ? r.fixed.length : 0) + n; i < 6; i++) slots += '<button type="button" class="u-btn" data-s="pick">サポカを選ぶ</button>';
			// 順位表を出さないときは、今の画面と同じ2つの札（種類数で選んだ組・効率で選んだ組）で選び方を切り替える
			const got = (x) => (x ? x.got + '/' + data.miss.length + '種' : '—'), sum = (x) => (x ? '効率' + effSum(picked(x).flatMap((k) => k.add)) : '');
			const tile = (v, label) => { const x = data[v].ranks[0] || null; return '<button type="button" class="d-tile" data-s="by" data-v="' + v + '" aria-pressed="' + (by === v) + '"><span>' + label + '</span><b>' + (v === 'eff' ? sum(x) || '—' : got(x)) + '</b><small>' + (v === 'eff' ? got(x) : sum(x)) + '</small></button>'; };
			const sortBtns = SHOW_RANK ? '<div class="u-seg s" role="group" aria-label="並び順"><button type="button" data-s="by" data-v="kind" aria-pressed="' + (by === 'kind') + '">種類数順</button><button type="button" data-s="by" data-v="eff" aria-pressed="' + (by === 'eff') + '">効率順</button></div>'
				: '<div class="d-tiles" role="group" aria-label="選び方">' + tile('kind', '種類数で選んだ組') + tile('eff', '効率で選んだ組') + '</div>';
			const left = '<div class="d-supset u-paper">' + seg() + sortBtns +
				'<label class="row"><b>枚数</b><select class="u-input" data-s="n">' + [1, 2, 3, 4, 5, 6].map((v) => '<option value="' + v + '"' + (v === n ? ' selected' : '') + '>' + v + '枚</option>').join('') + '</select></label>' +
				'<label class="row"><b>効率</b><select class="u-input d-min" data-s="min">' + api().floorOptions(T.K).map((o) => '<option value="' + o.v + '"' + (o.v === floor ? ' selected' : '') + '>' + o.label + '</option>').join('') + '</select></label>' +
				(data.unread ? '<div class="sub">未読の' + data.unread + '種は数えません</div>' : '') +
				'<div><b>種類</b> <small class="sub">最低の枚数</small>' + [1, 2, 3, 4, 5, 6].map(step).join('') + '</div>' +
				'<div class="row">' + (n < 6 ? '<button type="button" class="u-btn s" data-s="pick">サポカを選ぶ</button>' : '') + '<button type="button" class="u-btn s" data-s="find">スキルを探してピン止め</button></div>' +
				(list('supPin').length ? '<div>' + list('supPin').map((id) => '<button type="button" class="u-btn s" data-s="unpin" data-v="' + esc(id) + '" aria-label="' + esc(T.K.skill(id).name) + 'のピン止めを外す">' + UmaPc.icon('pin') + esc(T.K.skill(id).name) + ' ×</button>').join('') + '</div>' : '') +
				(exCards.length + offs.length ? '<button type="button" class="u-btn s" data-s="exlist">除外中 ' + (exCards.length + offs.length) + '</button>' : '') +
				'<div class="row">' + (picked(r).length && !same ? '<button type="button" class="u-btn p" data-s="apply">この編成にする</button>' : '') + (on ? '<button type="button" class="u-btn" data-s="unapply">編成をリセット</button>' : '') + '<button type="button" class="u-btn" data-s="recalc">再計算</button></div>' +
				'<button type="button" class="u-btn s q" data-s="help">説明</button></div>';
			const right = '<div class="d-supr">' + (SHOW_RANK ? '<div data-s="table">' + table(side, data.miss.length) + '</div>' : r ? '' : '<p>条件を満たすサポカの組がありません</p>') + (r ? '<div class="d-supl">' + r.fixed.map((x) => row(x, true)).join('') + r.cards.map((x) => row(x, false)).join('') + slots + '</div>' : '') +
				(r && (r.rest.length || r.never.length || offs.length) ? '<div class="d-suprest">' + (r.rest.length ? '<div><b>残り' + r.rest.length + '種</b>' + sks(r.rest) + '</div>' : '') + (r.never.length ? '<div><b>サポカ外' + r.never.length + '種</b>' + sorted(r.never).map((s) => esc(s.name)).join('、') + '</div>' : '') + (offs.length ? '<div><b>外した' + offs.length + '種</b>' + sks(offs) + '</div>' : '') + '</div>' : '') + '</div>';
			return '<div class="d-sup">' + left + right + '</div>';
		}
		function paint() {
			if (!box || T.view !== 'sup') return;
			if (mode() === 'own') { paintOwn(); return; }
			if (!data) return;
			const top = box.scrollTop;
			box.innerHTML = html(); box.scrollTop = top;
			fill(data[byEff() ? 'eff' : 'kind']);
		}
		/* ---------- 本育成（中身は js/deck-alpha-train.js） ---------- */
		const seg = () => '<div class="u-seg s" role="group" aria-label="育成の種類">' + [['own', '本育成'], ['fac', '因子周回']].map(([v, t]) => '<button type="button" data-s="mode" data-v="' + v + '" aria-pressed="' + (mode() === v) + '">' + t + '</button>').join('') + '</div>';
		let train = null;
		const trainView = () => train || (train = window.DeckAlphaTrain.create({
			phone: false, K: () => T.K, settings: () => T.c.settings, save: () => T.saveSettings(),
			async inputs() {
				const c = T.c, build = exam(), uma = build && build.uma ? T.K.costume(build.uma) : null;
				return { M: c.M, parents: C().selected(c), table: new Set(Object.keys(C().curSet(c).skills)), own: await B().umaOwn(build), chara: uma ? uma.chara : '' };
			},
			saved: () => (exam() && exam().cards) || [],
			alive: () => !!box && T.view === 'sup' && mode() === 'own',
			paint: paintOwn, toast: (s) => T.toast(s),
			help: () => help(), pick: () => pick(), skill: (id) => skill(id), excluded: () => exList(),
			use: (ids) => applyOwn(ids, '本育成の編成を入れ替えました'), clear: () => applyOwn([], '本育成のサポカを空にしました'),
		}));
		/** 小窓が使う、いま出している計算の対象 */
		const cur = () => (mode() === 'own' ? trainView().view() : data);
		function paintOwn() {
			if (!box || T.view !== 'sup' || mode() !== 'own') return;
			const top = box.scrollTop, f = box.contains(document.activeElement) ? document.activeElement.dataset : null;
			const again = f && f.r3 ? '[data-r3="' + f.r3 + '"][data-v="' + f.v + '"]' : f && f.s === 'min' ? '[data-s="min"]' : '';
			box.innerHTML = '<div class="d-sup own">' + seg() + trainView().html() + '</div>'; trainView().fit(box); box.scrollTop = top;
			const el = again && box.querySelector(again); if (el) el.focus({ preventScroll: true });
		}
		/** 本育成の6枚は、手で入れた編成を置き換えるので、知らせから戻せるようにする */
		function applyOwn(ids, msg) {
			const prev = exam(), host = T.buildsHost();
			host.setExam(B().withCards(prev, ids)); T.view = 'table'; T.render();
			if (prev && prev.cards.some(Boolean)) T.toast(msg, null, { action: '元に戻す', onAction: () => T.buildsHost().setExam(prev) });
		}
		/** 2位以下を1つずつ出す。条件や選び方が変わったら止める */
		async function fill(side) {
			const mine = run, by = byEff() ? 'eff' : 'kind';
			if (!SHOW_RANK || side.done || side.busy) return;
			side.busy = true;
			while (!side.done && mine === run && T.view === 'sup' && (byEff() ? 'eff' : 'kind') === by) {
				await new Promise((ok) => setTimeout(ok, 0));
				const held = (r) => new Set(r.fixed.map((c) => c.id));
				let next = null;
				try { next = await api().solve(Object.assign({}, data.req, { eff: by === 'eff' ? T.K.EFF : undefined, avoid: side.ranks.map((r) => r.cards.map((c) => c.id).filter((id) => !held(r).has(id))) })); } catch (e) { side.done = true; }
				if (mine !== run) break;
				if (next && next.cards.length) side.ranks.push(next); else side.done = true;
				if (side.ranks.length >= RANKS) side.done = true;
				const at = box.querySelector('[data-s="table"]');
				if (at && T.view === 'sup') at.innerHTML = table(side, data.miss.length);
			}
			side.busy = false;
		}

		async function compute(force) {
			if (mode() === 'own') {
				run++;
				const mine = run;
				if (!box.querySelector('.d-sup.own')) box.innerHTML = '<div class="u-empty">読み込み中…</div>';
				try { await api().load(); } catch (e) { if (mine === run) { T.toast('データを読み込めませんでした', 'warn'); box.innerHTML = ''; } return; }
				if (mine !== run || mode() !== 'own' || T.view !== 'sup') return;
				paintOwn(); trainView().compute();
				return;
			}
			await api().load();
			const k = keyNow();
			if (!force && data && k === key) { paint(); return; }
			const mine = ++run;
			if (!data) box.innerHTML = '<div class="u-empty">読み込み中…</div>';
			let d;
			try { d = await solve(); } catch (e) { if (mine === run) { T.toast('データを読み込めませんでした', 'warn'); box.innerHTML = ''; } return; }
			if (mine !== run) return;
			if (newPin) {
				const pin = newPin; newPin = null;
				if (!d.kind.ranks.length && list('supPin').includes(pin)) { toggle('supPin', pin); T.toast('条件を満たすサポカの組がありません'); compute(true); return; }
			}
			data = d; key = keyNow(); paint();
		}

		/* ---------- 小窓 ---------- */
		const sub = (title, htmlFn, bind, at) => T.Win.open({ title: title, html: htmlFn, bind: bind, at: at });
		/** 押したボタンのそばに出す指定（js/pc/README.md） */
		const near = (b) => ({ anchor: b, width: 360 });
		function help() {
			const text = mode() === 'own' ? trainView().helpText() : '親が持っていないスキルを多く得られるサポカの組です。スキル名を押すと、ピン止め（必ず入れる）か、対象から外すかを選べます。';
			sub('オススメサポ', () => '<p>' + text + '</p>');
		}
		function exList(from) {
			sub('除外中', () => {
				const cards = list('supEx').map(api().card).filter(Boolean), offs = list('supOff');
				return cards.map((c) => '<div class="row">' + icon(c) + '<span>' + esc(cardName(c)) + '</span><span class="sp"></span><button type="button" class="u-btn s" data-r="' + esc(c.id) + '">戻す</button></div>').join('') +
					offs.map((id) => '<div class="row"><span>' + esc(T.K.skill(id).name) + '</span><span class="sp"></span><button type="button" class="u-btn s" data-rs="' + esc(id) + '">戻す</button></div>').join('') +
					(cards.length + offs.length ? '<button type="button" class="u-btn" data-all>すべて戻す</button>' : '');
			}, (b) => {
				const again = () => { T.Win.redraw(); compute(false); };
				b.querySelectorAll('[data-r]').forEach((x) => { x.onclick = () => { toggle('supEx', x.dataset.r); again(); }; });
				b.querySelectorAll('[data-rs]').forEach((x) => { x.onclick = () => { toggle('supOff', x.dataset.rs); again(); }; });
				const all = b.querySelector('[data-all]'); if (all) all.onclick = () => { set('supEx', []); set('supOff', []); T.Win.close(); compute(true); };
			}, near(from));
		}
		function skill(id, from) {
			const pinned = list('supPin').includes(id), off = list('supOff').includes(id), desc = api().desc(id);
			sub(T.K.skill(id).name, () => '<div class="sub">効率' + C().effOf(T.c, id) + '</div>' + (desc ? '<p>' + esc(desc) + '</p>' : '') +
				(off ? '<button type="button" class="u-btn" data-w2="skoff">対象に戻す</button>' : '<button type="button" class="u-btn" data-w2="pin">' + (pinned ? 'ピン止めを外す' : 'ピン止め（必ず入れる）') + '</button> <button type="button" class="u-btn" data-w2="skoff">対象から外す</button>'), (b) => {
				const p = b.querySelector('[data-w2="pin"]');
				if (p) p.onclick = () => { toggle('supPin', id); if (!pinned) { if (mode() === 'own') trainView().pinned(id); else newPin = id; } T.Win.close(); compute(false); };
				b.querySelector('[data-w2="skoff"]').onclick = () => { if (!off && pinned) toggle('supPin', id); toggle('supOff', id); T.Win.close(); if (mode() === 'own') compute(false); else paint(); };
			}, near(from));
		}
		function cardWin(cid) {
			const c = api().list().find((x) => x.id === cid);
			const want = new Set(data ? data.all : []), miss = new Set(data ? data.miss : []);
			const names = (ids) => sorted(ids).map((s) => (miss.has(s.id) ? '<b>' + esc(s.name) + '</b>' : '<span class="' + (want.has(s.id) ? '' : 'sub') + '">' + esc(s.name) + '</span>')).join('、') || 'なし';
			const ev = [...new Set(c.events.flatMap((e) => e.alts.flat()))];
			sub(cardName(c), () => '<dl><dt>練習のヒント</dt><dd>' + names(c.hint) + '</dd><dt>イベント</dt><dd>' + names(ev) + '</dd></dl><p class="sub">太字は未所持スキル。イベントは、選択肢で変わるものも全部出しています。</p>');
		}
		/** 打つたびに一覧だけを描き直す小窓 */
		function search(title, label, rows, bind, sortable) {
			sub(title, () => '<input class="u-input" type="search" aria-label="' + label + '" placeholder="' + label + '"><div class="d-found"></div>', (b) => {
				const q = b.querySelector('input'), out = b.querySelector('.d-found');
				const draw = () => { out.innerHTML = rows(q.value.trim()); bind(out); };
				q.oninput = draw; draw(); setTimeout(() => q.focus(), 0);
				if (sortable) window.UmaDeckBuilds.pickSortBar(out, draw);
			});
		}
		function find() {
			const targets = sorted(data ? data.miss : []);
			search('スキルを探してピン止め', 'スキル名',
				(q) => targets.filter((s) => s.name.includes(q)).map((s) => '<div class="row"><span>' + esc(s.name) + '</span><span class="sp"></span><button type="button" class="u-btn s" data-p="' + esc(s.id) + '" aria-pressed="' + list('supPin').includes(s.id) + '" aria-label="' + esc(s.name) + 'をピン止め">' + UmaPc.icon('pin') + '</button></div>').join(''),
				(out) => out.querySelectorAll('[data-p]').forEach((x) => { x.onclick = () => { const id = x.dataset.p, on = list('supPin').includes(id); toggle('supPin', id); if (!on) newPin = id; T.Win.close(); compute(false); }; }));
		}
		function pick() {
			const held = list('supFix').map(api().card).filter(Boolean), used = new Set(held.map((c) => c.chara)), now = cur(), miss = new Set(now ? now.miss : []);
			if (mode() === 'own' && now && now.chara) used.add(now.chara);
			const all = api().list().filter((c) => !used.has(c.chara)).map((c) => ({ c, n: new Set(c.hint.concat(c.events.flatMap((e) => e.alts.flat())).filter((id) => miss.has(id))).size })).sort((a, b) => b.n - a.n || (a.c.id < b.c.id ? -1 : 1));
			search('サポカを選ぶ', 'ウマ娘・二つ名',
				(q) => window.UmaDeckBuilds.pickOrdered(all, (x) => x.c.at).filter((x) => (x.c.chara + ' ' + x.c.title).includes(q)).slice(0, 40).map((x) => '<div class="row">' + icon(x.c) + '<span>' + esc(cardName(x.c)) + '</span><span class="sp"></span><b>' + x.n + '種</b><button type="button" class="u-btn s" data-f="' + esc(x.c.id) + '">選ぶ</button></div>').join(''),
				(out) => out.querySelectorAll('[data-f]').forEach((x) => { x.onclick = () => { set('supFix', list('supFix').slice(0, mode() === 'own' ? 5 : Math.max(0, 6 - count() - 1)).concat(x.dataset.f)); T.Win.close(); compute(false); }; }), true);
		}

		/* ---------- 押したとき ---------- */
		function onClick(e) {
			const own = e.target.closest('[data-r3]');
			if (own) { e.stopPropagation(); if (!own.disabled) trainView().act(own.dataset.r3, own.dataset.v); return; }
			const b = e.target.closest('[data-s]');
			if (!b || b.disabled || b.tagName === 'SELECT' || b.tagName === 'DIV') return;
			e.stopPropagation();
			const v = b.dataset.v, s = b.dataset.s, side = data && data[byEff() ? 'eff' : 'kind'];
			const apply = (x) => { set('sup', x); T.view = 'table'; T.render(); };
			if (s === 'by') { set('supBy', v); paint(); }
			else if (s === 'mode') { T.c.settings.supMode = v; T.saveSettings(); data = null; compute(false); }
			else if (s === 'ty') { const next = types(); next[v] = (next[v] || 0) + Number(b.dataset.d); if (next[v] <= 0) delete next[v]; set('supTy', next); compute(false); }
			else if (s === 'ex') { toggle('supEx', v); compute(false); }
			else if (s === 'unfix') { toggle('supFix', v); compute(false); }
			else if (s === 'unpin') { toggle('supPin', v); compute(false); }
			else if (s === 'rank') { side.sel = Number(v); paint(); }
			else if (s === 'recalc') compute(true);
			else if (s === 'apply') apply(nowSet(side.ranks[side.sel]));
			else if (s === 'unapply') apply(null);
			else if (s === 'card') cardWin(v);
			else if (s === 'sk') skill(v, b);
			else if (s === 'pick') pick();
			else if (s === 'find') find();
			else if (s === 'exlist') exList(b);
			else if (s === 'help') help();
		}
		function onChange(e) {
			if (e.target.dataset.s === 'n') { set('supN', Number(e.target.value)); compute(false); }
			else if (e.target.dataset.s === 'min') { T.c.settings.supMin = e.target.value; T.saveSettings(); compute(false); }
		}

		return {
			/** 因子周回の段の「オススメサポ」から開いたときは、因子周回を出す */
			open(m) { if (T.c.settings.supMode !== m) { T.c.settings.supMode = m; data = null; T.saveSettings(); } },
			draw(at) {
				box = at; box.onscroll = null; box.onclick = onClick; box.onchange = onChange;
				compute(false);
			}
		};
	};
})();
