/* js/pc/deck/support.js — オススメサポ（技能試験の表だけ）。因子周回の画面の中身は window.DeckAlphaFarm。上の切り替えで本育成の6枚と因子周回の6枚。
 * 計算は window.DeckAlphaSupport、条件の持ち方（設定の supMode・supMin・supEx・supBy・supKinds・supMins・supFr・supFix・supPin・supOff・sup）は今の画面と同じ。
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
		const F = () => window.DeckAlphaFarm, fv = window.DeckAlphaFarm.make();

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
		const byNow = () => F().byOf(T.c.settings.supBy);
		const effSum = (ids) => ids.reduce((n, id) => n + C().effOf(T.c, id), 0).toFixed(1);
		const sorted = (ids) => C().byEff(T.c, ids.map(T.K.skill));

		const img = (kind, k, alt) => '<img src="img/osusume-' + kind + '-' + k + '-2026-10-21.png" alt="' + esc(alt) + '">';
		const icon = (c) => '<span class="d-supi">' + img('type', ICON[c.typeOrder], c.type) + img('rarity', c.rarity.toLowerCase(), c.rarity) + '</span>';
		const cardName = (c) => '［' + c.title + '］' + c.chara;
		const skb = (id) => '<button type="button" class="d-supk' + (list('supPin').includes(id) ? ' pin' : '') + (list('supOff').includes(id) ? ' off' : '') + '" data-s="sk" data-v="' + esc(id) + '" data-sk="' + esc(id) + '">' + esc(T.K.skill(id).name) + '</button>';
		const sks = (ids) => sorted(ids).map((s) => skb(s.id)).join('、');

		const rankSide = (first) => ({ ranks: first ? [first] : [], sel: 0, done: !first || !first.cards.length, busy: false });
		async function solve() {
			await api().load();
			const c = T.c;
			const { req, unread } = api().request({ K: T.K, M: c.M, settings: c.settings, parents: C().selected(c), table: new Set(Object.keys(C().curSet(c).skills)), own: C().ownX(c) });
			if (SHOW_RANK) req.rankEff = T.K.EFF;
			const kind = await api().solve(req);
			const eff = await api().solve(Object.assign({}, req, { eff: T.K.EFF }));
			const mine = run;
			const p = kind || eff ? await F().pool(req, T.K, { kind, eff }, () => mine !== run) : null;
			Object.assign(fv, F().reset(fv));
			return { miss: req.miss, all: req.all, unread, req, pool: p && p.sets.length ? p : null, kind: rankSide(kind), eff: rankSide(eff) };
		}
		/** 条件が変わったかを見る鍵（対象から外すは含めない） */
		function keyNow() {
			const c = T.c, x = C().ownX(c);
			return JSON.stringify([api().floorKey(c.settings.supMin), x && [...x], Object.keys(C().curSet(c).skills),
				C().selected(c).map((p) => p.id), c.M.gpOn, count(), list('supEx'), types(), raw('supFriendFree'), raw('supFacStyle'), list('supFix'), list('supPin'), list('supOff')]);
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

		const raw = (k) => T.c.settings[key_(k)];
		const F_ = () => F();
		function html() {
			const c = T.c, by = byNow(), now = data.pool ? F().current(data.pool, by, fv) : null, on = C().supOn(c);
			return '<div class="d-sup own">' + F().html({ phone: false, busy, data, by, view: fv, get: raw, saved: on ? on.cards : [], esc, card: api().card, skill: (id) => T.K.skill(id),
				byEff: (ids) => sorted(ids).map((x) => x.id) }) + '</div>';
		}
		let busy = false; // 因子周回を計算し直している間
		/** 種類の絵を押した・「何種類以上」を選んだ。数はすぐ描き直し、計算は続けて押し終わってから（350ms）1回だけ */
		let tyTimer = 0;
		function typed() { run++; busy = true; paint(); clearTimeout(tyTimer); tyTimer = setTimeout(() => { if (box && T.view === 'sup' && mode() === 'fac') { fv.keep = false; compute(false); } }, 350); }
		function paint() {
			if (!box || T.view !== 'sup') return;
			if (mode() === 'own') { paintOwn(); return; }
			if (!data) return;
			const top = box.scrollTop;
			const f = box.contains(document.activeElement) ? document.activeElement.dataset : null;
			const again = f && f.fc ? '[data-fc="' + f.fc + '"][data-v="' + f.v + '"]' : f && (f.s === 'min' || f.s === 'by' || f.s === 'kinds') ? 'select[data-s="' + f.s + '"]' : '';
			box.innerHTML = html(); F().fit(box); box.scrollTop = top;
			const el = again && box.querySelector(again); if (el) el.focus({ preventScroll: true });
		}
		/* ---------- 本育成（中身は js/deck-alpha-train.js） ---------- */
		const seg = () => '<div class="u-seg s" role="group" aria-label="育成の種類">' + [['own', '本育成'], ['fac', '因子周回']].map(([v, t]) => '<button type="button" data-s="mode" data-v="' + v + '" aria-pressed="' + (mode() === v) + '">' + t + '</button>').join('') + '</div>';
		const head = () => { const h = box.previousSibling, to = h.contains(T.shell.root.activeElement) ? T.shell.root.activeElement.dataset.v : null; h.innerHTML = '<h2>オススメサポ</h2>' + seg() + '<button type="button" class="x" data-s="close" aria-label="閉じる">' + UmaPc.icon('close') + '</button>'; if (to) h.querySelector('[data-v="' + to + '"]').focus({ preventScroll: true }); };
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
			const again = f && f.r3 ? '[data-r3="' + f.r3 + '"][data-v="' + f.v + '"]' : f && (f.s === 'min' || f.s === 'kinds') ? '[data-s="' + f.s + '"]' : '';
			box.innerHTML = '<div class="d-sup own">' + trainView().html() + '</div>'; trainView().fit(box); box.scrollTop = top;
			const el = again && box.querySelector(again); if (el) el.focus({ preventScroll: true });
		}
		/** 本育成の6枚は、手で入れた編成を置き換えるので、知らせから戻せるようにする */
		function applyOwn(ids, msg) { T.view = 'table'; T.withUndo(msg, () => T.buildsHost().setExam(B().withCards(exam(), ids))); }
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
			if (!force && data && k === key) { busy = false; paint(); return; }
			const mine = ++run;
			if (data && !busy) { busy = true; paint(); }
			if (!data) box.innerHTML = '<div class="u-empty">読み込み中…</div>';
			let d;
			try { d = await solve(); } catch (e) { if (mine === run) { T.toast('データを読み込めませんでした', 'warn'); box.innerHTML = ''; } return; }
			if (mine !== run) return;
			if (newPin) {
				const pin = newPin; newPin = null;
				if (!d.pool && list('supPin').includes(pin)) { toggle('supPin', pin); T.toast('条件を満たすサポカの組がありません'); compute(true); return; }
			}
			busy = false; data = d; key = keyNow(); paint();
		}

		/* ---------- 小窓 ---------- */
		const sub = (title, htmlFn, bind, at) => T.Win.open({ title: title, html: htmlFn, bind: bind, at: at });
		/** 押したボタンのそばに出す指定（js/pc/README.md） */
		const near = (b) => ({ anchor: b, width: 360 });
		function help() {
			const text = mode() === 'own' ? trainView().helpText() : '親が持っていないスキルを多く得られるサポカの組です。スキル名を押すと、ピン止め（必ず入れる）か、対象から外すかを選べます。順位は、スキルの数が多い組と効率の合計が大きい組を最大15組ずつ集めた中のものです。表の効率は、1種あたりの平均です。種類の数は友人を含めて数えます。友人は、初めは最新シナリオの友人です。';
			sub('オススメサポ', () => '<p>' + text + '</p>');
		}
		function exList(from) {
			sub('除外中', () => {
				const cards = list('supEx').map(api().card).filter(Boolean), offs = list('supOff');
				return cards.map((c) => '<div class="row" data-cardtip="' + esc(c.id) + '">' + icon(c) + '<span>' + esc(cardName(c)) + '</span><span class="sp"></span><button type="button" class="u-btn s" data-r="' + esc(c.id) + '">戻す</button></div>').join('') +
					offs.map((id) => '<div class="row"><span data-sk="' + esc(id) + '">' + esc(T.K.skill(id).name) + '</span><span class="sp"></span><button type="button" class="u-btn s" data-rs="' + esc(id) + '">戻す</button></div>').join('') +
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
				b.querySelector('[data-w2="skoff"]').onclick = () => { if (!off && pinned) toggle('supPin', id); toggle('supOff', id); T.Win.close(); fv.keep = true; compute(false); };
			}, near(from));
		}
		/** 順位表のサポカの中身。数える行は、その組でこのカードが埋める分（組の内訳と同じ）。ほかは理由ごと */
		/* 順位の表の見出し（押すと下の cardWin）と、選ぶ・戻すの行のサポカに当てたときの小窓 */
		function cardTip(el) {
			const id = el.dataset.cardtip || el.dataset.v, c = api().list().find((x) => x.id === id), pool = mode() !== 'own' && data && data.pool, now = cur();
			if (!c) return null;
			const front = pool ? F().shown(pool, byNow(), fv) : [], set = [front[fv.sel]].concat(front).find((s) => s && s.ids.includes(id));
			const mine = !el.dataset.cardtip && set && set.r.fixed.concat(set.r.cards).find((x) => x.id === id);
			const all = new Set(c.hint.concat(c.events.flatMap((e) => e.alts.flat())));
			return window.UmaDeckBuilds.cardTip(c, mine ? mine.add : ((now && now.miss) || []).filter((x) => all.has(x)), mine ? '＋' : '');
		}
		window.UmaHoverTip.card('.d-rank th.card button,[data-cardtip]', cardTip);
		function cardWin(cid) {
			const c = api().list().find((x) => x.id === cid), pool = data && data.pool;
			const front = pool ? F().shown(pool, byNow(), fv) : [], set = [front[fv.sel]].concat(front).find((s) => s && s.ids.includes(cid));
			const mine = set && set.r.fixed.concat(set.r.cards).find((x) => x.id === cid);
			if (!c || !mine) return;
			const add = new Set(mine.add), want = new Set(data.all), miss = new Set(data.miss), have = new Set(C().covered(T.c, C().covRows(T.c)).map((s) => s.id));
			const other = (id) => { const o = set.r.fixed.concat(set.r.cards).find((x) => x.id !== cid && x.add.includes(id)); return o ? o.chara + 'と重なる' : '対象外'; };
			const off = new Set(list('supOff')), fits = api().facFits(T.K, T.c.settings);
			const why = (id) => (!want.has(id) || off.has(id) ? '対象外' : have.has(id) ? '親が持つ' : !fits(id) ? '条件に合わない' : !miss.has(id) ? '本育成で取る' : other(id));
			const row = (s) => ({ name: s.name, v: C().effOf(T.c, s.id), why: why(s.id) });
			const all = [...new Set(c.hint.concat(c.events.flatMap((e) => e.alts.flat())))];
			const html = B().detailHtml(sorted(mine.add).map(row), sorted(all.filter((id) => !add.has(id))).map(row), '＋');
			sub(cardName(c), () => '<div class="d-detail">' + html + '</div>');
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
				(q) => targets.filter((s) => s.name.includes(q)).map((s) => '<div class="row"><span data-sk="' + esc(s.id) + '">' + esc(s.name) + '</span><span class="sp"></span><button type="button" class="u-btn s" data-p="' + esc(s.id) + '" aria-pressed="' + list('supPin').includes(s.id) + '" aria-label="' + esc(s.name) + 'をピン止め">' + UmaPc.icon('pin') + '</button></div>').join(''),
				(out) => out.querySelectorAll('[data-p]').forEach((x) => { x.onclick = () => { const id = x.dataset.p, on = list('supPin').includes(id); toggle('supPin', id); if (!on) newPin = id; T.Win.close(); compute(false); }; }));
		}
		function pick() {
			const held = (mode() === 'own' ? list('supFix') : api().heldOf(T.c.settings)).map(api().card).filter(Boolean).filter((c) => c.typeOrder !== 6), used = new Set(held.map((c) => c.chara)), now = cur(), miss = new Set(now ? now.miss : []);
			if (mode() === 'own' && now && now.chara) used.add(now.chara);
			const all = api().list().filter((c) => !used.has(c.chara)).map((c) => ({ c, n: new Set(c.hint.concat(c.events.flatMap((e) => e.alts.flat())).filter((id) => miss.has(id))).size })).sort((a, b) => b.n - a.n || (a.c.id < b.c.id ? -1 : 1));
			search('サポカを選ぶ', 'ウマ娘・二つ名',
				(q) => window.UmaDeckBuilds.pickOrdered(all, (x) => x.c.at).filter((x) => (x.c.chara + ' ' + x.c.title).includes(q)).slice(0, 40).map((x) => '<div class="row" data-cardtip="' + esc(x.c.id) + '">' + icon(x.c) + '<span>' + esc(cardName(x.c)) + '</span><span class="sp"></span><b>' + x.n + '種</b><button type="button" class="u-btn s" data-f="' + esc(x.c.id) + '">選ぶ</button></div>').join(''),
				(out) => out.querySelectorAll('[data-f]').forEach((x) => { x.onclick = () => { if (mode() === 'own') trainView().pinCard(x.dataset.f); else F().fix(raw, set, x.dataset.f); T.Win.close(); compute(false); }; }), true);
		}

		/* ---------- 押したとき ---------- */
		function onClick(e) {
			const fc = e.target.closest('[data-fc]');
			if (fc) {
				e.stopPropagation();
				if (fc.disabled) return;
				const a = fc.dataset.fc, id = fc.dataset.v, again = () => { fv.keep = true; compute(false); };
				const now = () => F().current(data.pool, byNow(), fv);
				if (data.pool && F().act(data.pool, fv, a, id)) paint();
				else if (a === 'remove') { F().exclude(raw, set, id); again(); }
				else if (a === 'fix') { (api().heldOf(T.c.settings).includes(id) ? F().unfix : F().fix)(raw, set, id); again(); }
				else if (a === 'unfix') { F().unfix(raw, set, id); again(); }
				else if (a === 'unex') { toggle('supEx', id); again(); }
				else if (a === 'unpin') { toggle('supPin', id); again(); }
				else if (a === 'unoff') { toggle('supOff', id); again(); }
				else if (a === 'style') { set('supFacStyle', api().toggleStyle(raw('supFacStyle'), id)); compute(false); }
				else if (a === 'ty') { F().cycle(raw, set, +id); typed(); }
				else if (a === 'pick') pick();
				else if (a === 'find') find();
				else if (a === 'exlist') exList(fc);
				else if (a === 'help') help();
				else if (a === 'sk') skill(id, fc);
				else if (a === 'detail') cardWin(id);
				else if (a === 'use') { const x = now(); T.view = 'table'; T.withUndo('因子周回の編成を入れ替えました', () => { set('sup', nowSet(x.r)); T.render(); }); }
				else if (a === 'clear') { set('sup', null); T.view = 'table'; T.render(); }
				return;
			}
			const own = e.target.closest('[data-r3]');
			if (own) { e.stopPropagation(); if (!own.disabled) trainView().act(own.dataset.r3, own.dataset.v); return; }
			const b = e.target.closest('[data-s]');
			if (!b || b.disabled || b.tagName === 'SELECT' || b.tagName === 'DIV') return;
			e.stopPropagation();
			const v = b.dataset.v, s = b.dataset.s, side = data && data[byEff() ? 'eff' : 'kind'];
			const apply = (x) => { set('sup', x); T.view = 'table'; T.render(); };
			if (s === 'by') { set('supBy', v); Object.assign(fv, { page: 0, sel: 0, menu: null }); paint(); }
			else if (s === 'close') { T.view = 'table'; T.render(); }
			else if (s === 'mode') { if (mode() !== v) { T.c.settings.supMode = v; T.saveSettings(); data = null; box.innerHTML = ''; head(); compute(false); } }
			else if (s === 'ty') { const next = types(); next[v] = (next[v] || 0) + Number(b.dataset.d); if (next[v] <= 0) delete next[v]; set('supTy', next); compute(false); }
			else if (s === 'ex') { toggle('supEx', v); compute(false); }
			else if (s === 'unfix') { toggle('supFix', v); compute(false); }
			else if (s === 'unpin') { toggle('supPin', v); compute(false); }
			else if (s === 'rank') { side.sel = Number(v); paint(); }
			else if (s === 'recalc') compute(true);
			else if (s === 'apply') apply(nowSet(F().current(data.pool, byNow(), fv).r));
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
			else if (e.target.dataset.s === 'kinds') { if (mode() === 'own') trainView().setKinds(+e.target.value); else { set('supKinds', +e.target.value); typed(); } }
			else if (e.target.dataset.s === 'min') { T.c.settings.supMin = e.target.value; T.saveSettings(); compute(false); }
			else if (e.target.dataset.s === 'by') { set('supBy', e.target.value); Object.assign(fv, { page: 0, sel: 0, menu: null }); paint(); }
		}

		return {
			/** 因子周回の段の「オススメサポ」から開いたときは、因子周回を出す */
			open(m) { if (T.c.settings.supMode !== m) { T.c.settings.supMode = m; data = null; T.saveSettings(); } },
			draw(at) {
				if (!at.firstChild) at.innerHTML = '<div class="d-rech"></div><div class="d-recb"></div>';
				box = at.lastChild; box.onscroll = null; at.onclick = onClick; at.onchange = onChange;
				head();
				compute(false);
			}
		};
	};
})();
