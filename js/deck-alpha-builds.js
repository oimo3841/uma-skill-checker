/* js/deck-alpha-builds.js — Deck のサポカの編成（本育成〔育成ウマ娘＋6枚〕と因子周回〔6枚〕の2段）。今の画面（js/deck-alpha.js）と新しい画面（js/pc/deck/）の両方が使う。
 * 上半分は計算（画面に触らない）、下半分は欄と小窓の中身。出す場所・小窓の作り・保存は呼ぶ側が渡す。
 * 本育成で得るスキルは UmaStar と同じ計算（js/uma-skill-deck-core.js）で出す。大きいので、本育成の編成があるか、編成を作り始めたときにだけ読む。
 * UmaStar の保存（localStorage）は読むだけで、書かない。
 */
(function () {
	'use strict';
	const DECK_ALPHA_BUILDS_JS_VERSION = '2027-01-02q';
	const K = () => window.DeckAlpha;
	const S = () => window.DeckAlphaSupport;
	const coreScripts = ((document.querySelector('script[data-core]') || { dataset: {} }).dataset.core || '').split(/\s+/).filter(Boolean);

	/* ================ 計算 ================ */
	const six = (a) => { const r = (a || []).slice(0, 6); while (r.length < 6) r.push(null); return r; };
	const emptyOwn = () => ({ uma: null, cards: six() });
	const isEmpty = (o) => !o || (!o.uma && !o.cards.some(Boolean));
	const EMPTY = { x: new Set(), uma: new Set(), each: six().map(() => new Set()), pend: 0 };

	let corePromise = null, X = null;
	const loadScript = (src) => new Promise((ok, ng) => { const e = document.createElement('script'); e.src = new URL(src, document.baseURI).href; e.onload = ok; e.onerror = () => { e.remove(); ng(new Error(src)); }; document.head.appendChild(e); });
	/** UmaStar の計算の部品とデータを読む。失敗したら、次に呼んだときに読み直す */
	function core() {
		if (!corePromise) corePromise = (async () => {
			if (!window.UmaSkillDeckCore) for (const src of coreScripts) await loadScript(src);
			const C = window.UmaSkillDeckCore;
			C.configure({ noSave: true });
			await C.loadMasterSkills();
			await C.loadTrainingSources();
			await C.screen.loadSkillPtData();
			await C.screen.loadRecommendedSkills();
			if (!C.screen.skillPtData || !C.screen.skillPtData.skillPt) { throw new Error('skill-pt'); }
			X = C.screen;
			return X;
		})().catch((e) => { corePromise = null; throw e; });
		return corePromise;
	}
	const rosterOf = (o) => {
		const r = { umaId: o.uma || null, cardIds: o.cards.filter(Boolean) };
		['eventChoices', 'resultPicks', 'acquirePicks', 'acquireSeen', 'offSkillIds'].forEach((k) => { if (o[k]) r[k] = o[k]; });
		return r;
	};
	/* 本育成で得るスキル: UmaStar で因子周回から外すものと同じ（確実に得るもの。ヒントLv の低い白は外さない。同じ扱いの上位と下位は一緒） */
	function calcOwn(o) {
		const sure = (r) => new Set(X.withEquivalents(X.rosterFixedSureIdsOf(X.rosterPtInputsOf(r))));
		const r = rosterOf(o), one = (patch) => sure(Object.assign({}, r, patch));
		return {
			x: sure(r),
			uma: o.uma ? one({ cardIds: [] }) : new Set(),
			each: o.cards.map((id) => (id ? one({ umaId: null, cardIds: [id] }) : new Set())),
			pend: (X.rosterSkillResultOf(r).events || []).filter((e) => e.pending).length,
		};
	}
	let cacheKey = null, cacheVal = null, pendingKey = null;
	/** 本育成の編成の計算。出せれば返し、まだなら null を返して、出せたら done を呼ぶ。読めなければ、何も外さない結果（failed）にする */
	function own(build, done) {
		if (isEmpty(build)) return EMPTY;
		const key = JSON.stringify(build);
		if (cacheKey === key) return cacheVal;
		if (pendingKey !== key) {
			pendingKey = key;
			core().then(() => calcOwn(build), () => Object.assign({ failed: true }, EMPTY)).then((v) => {
				if (pendingKey !== key) return;
				pendingKey = null; cacheKey = key; cacheVal = v; done(v);
			}).catch((e) => { pendingKey = null; cacheKey = key; cacheVal = Object.assign({ failed: true }, EMPTY); console.error(e); done(cacheVal); });
		}
		return null;
	}
	/** 育成ウマ娘だけで確実に得るスキル（本育成のオススメサポが数えないもの） */
	const umaOwn = (build) => (build && build.uma ? core().then(() => calcOwn({ uma: build.uma, cards: six() }).uma) : Promise.resolve(null));
	/** 本育成の6枚を入れ替えた編成。外したカードのイベントの選び方は捨てる。空なら null */
	function withCards(build, ids) {
		const o = build ? Object.assign({}, build, { cards: six(build.cards) }) : emptyOwn();
		o.cards.forEach((old) => { if (old && !ids.includes(old)) dropChoices(o, (key) => key.startsWith('card:' + old + '#')); });
		o.cards = six(ids); delete o.from;
		return isEmpty(o) ? null : o;
	}
	/** 読めなかった計算は、次に描くときに読み直す */
	function retry() { if (cacheVal && cacheVal.failed) { cacheKey = null; cacheVal = null; } }

	/** 対象の行（want）のうち、育成ウマ娘と各カードが外す数。先の枠から数える */
	function counts(res, want) {
		const left = new Set(want.filter((id) => res.x.has(id))), total = left.size;
		const take = (set) => [...set].filter((id) => left.delete(id));
		const umaIds = take(res.uma), eachIds = res.each.map(take);
		return { uma: umaIds.length, each: eachIds.map((l) => l.length), total, umaIds, eachIds };
	}
	/** カードから得るスキル（練習のヒントと、イベントは want を最も多く得る選択肢） */
	function skillsOf(card, want) {
		const out = new Set(card.hint), n = (a) => a.filter((id) => want.has(id)).length;
		card.events.forEach((ev) => ev.alts.reduce((a, b) => (n(b) > n(a) ? b : a)).forEach((id) => out.add(id)));
		return out;
	}
	/** 因子周回の6枚。rows（対象の行）のうち have（親が持つ）に無いものを、前の枠から数える */
	function factor(cards, rows, have) {
		const left = new Set(rows.filter((id) => !have.has(id))), all = new Set();
		const list = six(cards).map((id) => {
			const c = id && S().card(id);
			if (!c) return null;
			const sk = skillsOf(c, left); sk.forEach((x) => all.add(x));
			const ids = [...left].filter((x) => sk.has(x));
			ids.forEach((x) => left.delete(x));
			return { c, n: ids.length, ids, sk: [...sk] };
		});
		return { list, skills: [...all] };
	}
	/** 因子周回のカードの並びを、表に反映する形（設定の sup）にする。空なら null */
	function supOf(cards, rows, have) {
		const ids = cards.filter(Boolean);
		return ids.length ? { cards: ids, skills: factor(ids, rows, have).skills } : null;
	}

	/* ================ 欄と小窓 ================ */
	const ICON = ['', 'speed', 'stamina', 'power', 'guts', 'wisdom', 'friend'];
	const esc = (s) => K().esc(s);
	const icon = (c) => '<img src="img/osusume-type-' + ICON[c.typeOrder] + '-2026-10-21.png" alt="' + esc(c.type) + '">';
	const skillName = (id) => esc(K().skill(id).name);
	const needsData = (h) => h.view ? !!h.view.uma || h.view.own.some(Boolean) || h.view.fac.some(Boolean) : h.fac().length > 0 || !isEmpty(h.exam());
	let dataAsked = false;
	/** サポカの名前に要るデータ。読めていなければ読み始めて、false */
	function ready(h) {
		if (S().list().length) return true;
		if (!dataAsked) { dataAsked = true; S().load().then(() => h.redraw(), () => { dataAsked = false; h.toast('データを読み込めませんでした'); }); }
		return false;
	}

	// 折り返しで小書きの仮名と長音が行の頭に来ないように、前の字とつなぐ
	const nameHtml = (name) => esc(name).replace(/(?=[ァィゥェォッャュョヮー])/g, '\u2060');
	/** 1枠。z: own | fac、num: 右上の数、edit: 押して変えられる */
	function cardHtml(z, c, i, num, edit, no) {
		const at = ' data-mk="slot" data-z="' + z + '" data-i="' + i + '"';
		if (!c) return edit ? '<button type="button" class="mkc e"' + at + '>＋ サポカ</button>' : '<span class="mkc e">—</span>';
		const card = '<button type="button" class="mkc t' + c.typeOrder + '"' + at + ' title="［' + esc(c.title) + '］' + esc(c.chara) + '"><span class="l1">' + (no ? '<i class="mkno t' + c.typeOrder + '">' + (i + 1) + '</i>' : '') + icon(c) + '<small>［' + esc(c.title) + '］</small>' + (num ? '<em>' + num + '</em>' : '') + '</span><b>' + nameHtml(c.chara) + '</b></button>';
		return edit ? '<span class="mkw">' + card + xBtn(z, i, c.chara) + '</span>' : card;
	}
	/** カードを外す「×」。カードのボタンの中には置けないので、となりに重ねる（UmaStar と同じ） */
	const xBtn = (z, i, name) => '<button type="button" class="mkxb" data-mk="x" data-z="' + z + '" data-i="' + i + '" aria-label="' + esc(name) + 'を外す" title="外す">×</button>';
	function umaHtml(id, n, edit) {
		const u = id && K().costume(id);
		if (!u) return edit ? '<button type="button" class="mkc e u" data-mk="uma">＋ 育成ウマ娘</button>' : '<span class="mkc e u">—</span>';
		const card = '<button type="button" class="mkc u" data-mk="uma" title="［' + esc(u.title) + '］' + esc(u.chara) + '"><span class="l1"><small>［' + esc(u.title) + '］</small>' + (n ? '<em>' + n + '種</em>' : '') + '</span><b>' + nameHtml(u.chara) + '</b></button>';
		return edit ? '<span class="mkw u">' + card + xBtn('uma', 0, u.chara) + '</span>' : card;
	}
	const head = (z, title, sub, extra) => '<div class="mkl"><b><i class="' + z + '"></i>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + (extra || '') + '</div>';

	/** 2段の欄。h.view があれば見るだけ（UmaStar の表）。無ければ技能試験の編成（res は own() の結果。まだなら null） */
	let tipHost = null, pickHas = new Map();
	/** サポカの小窓の中身：カード c と、その画面で数えるスキル ids（効率の高い順） */
	function cardTip(c, ids, pre) {
		const rows = ids.slice().sort((a, b) => (effOf(b) || 0) - (effOf(a) || 0)).map((id) => ({ name: K().skill(id).name, v: effOf(id) }));
		return { title: '［' + c.title + '］' + c.chara, html: detailHtml(rows, [], pre) };
	}
	/* サポカの枠に当てたときの小窓（js/hover-tip.js）。中身は押して開く所と同じ部品の「数える」の分 */
	async function tipOfSlot(b) {
		const h = tipHost;
		if (!h) return null;
		await S().load();
		const z = b.dataset.z, i = +b.dataset.i;
		const id = h.view ? six(h.view[z])[i] : z === 'fac' ? six(h.fac())[i] : ownNow(h).cards[i], c = id && S().card(id);
		if (!c) return null;
		const title = '［' + c.title + '］' + c.chara;
		if (h.view) return { title: title, html: '' };
		const res = own(h.exam(), () => {});
		if (!res || res.failed || (z !== 'fac' && !X)) return { title: title, html: '' };
		return { title: title, html: z === 'fac' ? facDetail(h, i, res) : ownDetail(h, i, res) };
	}
	function html(h, res) {
		tipHost = h;
		const view = h.view, edit = !view;
		if (needsData(h) && !ready(h)) return '<div class="mk2 wait">読み込み中…</div>';
		// UmaStar の表で出すものが無いときは、枠を並べず「準備中」を1か所に出す（Deck で UmaStar の編成を選ぶ作りは、まだ無い）
		if (view && !view.uma && !view.own.some(Boolean) && !view.fac.some(Boolean)) return '<div class="mk2 view soon"><div class="mkr own">' + head('own', '本育成', '') + '</div><div class="mkr fac">' + head('fac', '因子周回', '') + '</div><p class="mksoon">Coming Soon</p></div>';
		const o = view ? { uma: view.uma, cards: six(view.own) } : h.exam() || emptyOwn();
		const list = (id) => (id ? S().card(id) : null);
		const want = edit ? h.rows() : [];
		const cnt = edit && res ? counts(res, want) : { uma: 0, each: [0, 0, 0, 0, 0, 0], total: 0 };
		const fac = view ? six(view.fac) : six(h.fac());
		const facN = edit && fac.some(Boolean) ? factor(fac, want.filter((id) => !(res && res.x.has(id))), h.have()) : null;
		const got = facN ? facN.list.reduce((n, x) => n + (x ? x.n : 0), 0) : 0;
		const sub = !edit ? '' : isEmpty(o) ? '未設定' : res ? (res.failed ? '読み込めませんでした' : cnt.total + '種を外す') : '読み込み中…';
		const tools = edit ? '<span class="mkx">' + (res && res.pend ? '<button type="button" class="mkn" data-mk="pending">未選択 ' + res.pend + '件</button>' : '') + '</span>' : '';
		/* リセットとオススメサポは、本育成と因子周回の2行を貫く1つずつのボタン（h.tools を渡した画面だけ。UmaStar の表は見るだけなので出さない） */
		const both = edit && h.tools ? h.tools() : '';
		return '<div class="mk2' + (edit ? '' : ' view') + (both ? ' both' : '') + '">' + both + '<div class="mkr own">' + head('own', '本育成', sub, tools) + umaHtml(o.uma, cnt.uma ? cnt.uma : 0, edit) +
			o.cards.map((id, i) => cardHtml('own', list(id), i, cnt.each[i] || '', edit)).join('') +
			'</div><div class="mkr fac">' + head('fac', '因子周回', got ? '＋' + got + '種' : '') + (both ? '' : edit ? '<span class="mkrec ph"></span>' : '<span class="mkrec e"></span>') +
			fac.map((id, i) => cardHtml('fac', list(id), i, facN && facN.list[i] && facN.list[i].n ? '+' + facN.list[i].n : '', edit, edit)).join('') + '</div></div>';
	}
	/** スマホの下の帯のボタンに出す、2段ぶんの色の点 */
	function dots(cards) {
		return '<span class="mkd">' + six(cards).map((id) => { const c = id && S().card(id); return c ? '<i class="t' + c.typeOrder + '"></i>' : id ? '<i></i>' : '<i class="e"></i>'; }).join('') + '</span>';
	}

	/* ---------- 小窓 ---------- */
	/* サポカを選ぶ一覧の並べ替え（この端末で覚える）。はじめは対象のスキル数の多い順。押すと新しい順に切り替わる */
	const SORT_KEY = 'uma-pick-sort:deck';
	let byNew = null;
	function newest() {
		if (byNew === null) try { byNew = localStorage.getItem(SORT_KEY) === '0'; } catch (e) { byNew = false; }
		return byNew;
	}
	/** 数の多い順に並んだ一覧を、選んだ並びにする。at(x) は実装の順（大きいほど新しい） */
	const pickOrdered = (all, at) => (newest() ? all.slice().sort((a, b) => at(b) - at(a)) : all);
	/** 一覧の上に並べ替えの見出しを付ける */
	function pickSortBar(list, redraw) {
		const bar = document.createElement('div'), btn = document.createElement('button');
		bar.className = 'mksortbar';
		btn.type = 'button';
		btn.className = 'mksort';
		const paint = () => { btn.setAttribute('aria-pressed', String(!newest())); btn.innerHTML = '対象のスキル数<span aria-hidden="true">' + (newest() ? '⇅' : '▼') + '</span>'; };
		btn.onclick = () => {
			byNew = !newest();
			try { localStorage.setItem(SORT_KEY, byNew ? '0' : '1'); } catch (e) { /* 覚えられないときは、開いている間だけ */ }
			paint(); redraw(); list.scrollTop = 0;
		};
		paint();
		bar.appendChild(btn);
		list.before(bar);
	}
	/** 名前で探す一覧。all: [{ k: 探す字, h: 中身, v: 値, at: 実装の順 }]。sortable なら並べ替えの見出しを付ける */
	function searchWin(h, title, label, all, pick, sortable, at) {
		const TYN = ['すべて', 'スピード', 'スタミナ', 'パワー', '根性', '賢さ', '友人'];
		let ty = 0;
		const types = sortable ? '<div class="mktys" role="group" aria-label="種類">' + TYN.map((n, i) => '<button type="button" data-ty="' + i + '" aria-pressed="' + !i + '" aria-label="' + n + '" title="' + n + '">' + (i ? '<img src="img/osusume-type-' + ICON[i] + '-2026-10-21.png" alt="">' : n) + '</button>').join('') + '</div>' : '';
		h.popup.open(title, () => '<div class="mkpick"><input type="search" class="mkq" aria-label="' + label + '" placeholder="' + label + '">' + types + '<div class="mkpl"></div></div>', (box) => {
			const q = box.querySelector('.mkq'), out = box.querySelector('.mkpl');
			const draw = () => {
				const t = q.value.trim();
				out.innerHTML = (sortable ? pickOrdered(all, (x) => x.at) : all).filter((x) => x.k.includes(t) && (!ty || x.t === ty)).slice(0, 40).map((x) => '<button type="button" class="mkp"' + (sortable ? ' data-cardtip="' + esc(x.v) + '"' : '') + ' data-f="' + esc(x.v) + '">' + x.h + '</button>').join('');
				out.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => pick(b.dataset.f); });
			};
			q.oninput = draw; draw();
			box.querySelectorAll('[data-ty]').forEach((b) => { b.onclick = () => { ty = +b.dataset.ty; box.querySelectorAll('[data-ty]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); out.scrollTop = 0; }; });
			if (sortable) pickSortBar(out, draw);
		}, at);
	}
	const save = (h, o) => h.setExam(isEmpty(o) ? null : o);
	const ownNow = (h) => { const o = h.exam(); return o ? Object.assign({}, o, { cards: six(o.cards) }) : emptyOwn(); };
	/** 育成ウマ娘を変えたら、前のウマ娘のイベントの選び方は捨てる */
	function setUma(h, id) {
		const o = ownNow(h);
		if (o.uma !== id) dropChoices(o, (key) => key.startsWith('uma:'));
		o.uma = id; delete o.from; save(h, o);
	}
	function setCard(h, z, i, id) {
		if (z === 'fac') { const a = six(h.fac()); a[i] = id; h.setFac(a.filter(Boolean)); return; }
		const o = ownNow(h), old = o.cards[i];
		if (old && old !== id) dropChoices(o, (key) => key.startsWith('card:' + old + '#'));
		o.cards[i] = id; delete o.from; save(h, o);
	}
	function dropChoices(o, hit) {
		['eventChoices', 'resultPicks', 'acquirePicks'].forEach((k) => {
			if (!o[k]) return;
			o[k] = Object.fromEntries(Object.entries(o[k]).filter(([key]) => !hit(key)));
		});
	}

	function pickUma(h, at) {
		const all = K().D.costumes.map((u) => ({ v: u.id, k: u.chara + ' ' + u.title, h: '<span><small>［' + esc(u.title) + '］</small><b>' + esc(u.chara) + '</b></span>' }));
		searchWin(h, '育成ウマ娘を選ぶ', 'ウマ娘・衣装名', all, (id) => { h.popup.close(); setUma(h, id); toNext(h, 'own'); }, false, at);
	}
	/** 入れたら、同じ段の次の空き枠の一覧をその枠のそばに開く（UmaStar と同じ）。空きが無ければ閉じたまま */
	function toNext(h, z) {
		if (!h.slot) return;
		const cards = z === 'fac' ? six(h.fac()) : ownNow(h).cards, i = cards.indexOf(null);
		if (i >= 0) pickCard(h, z, i, h.slot(z, i));
	}
	/** サポカを選ぶ一覧。同じ段にいるキャラクターは出さない。数は、その枠で得る対象のスキル */
	async function pickCard(h, z, i, at) {
		try { await S().load(); } catch (e) { h.toast('データを読み込めませんでした'); return; }
		const cards = z === 'fac' ? six(h.fac()) : ownNow(h).cards;
		const used = new Set(cards.map((id, k) => k !== i && id && S().card(id) && S().card(id).chara).filter(Boolean));
		let left = new Set(h.rows());
		if (z === 'fac') {
			const res = own(h.exam(), () => {}) || EMPTY;
			const rows = h.rows().filter((id) => !res.x.has(id));
			const others = new Set(factor(cards.map((id, k) => (k === i ? null : id)), rows, h.have()).skills);
			const have = h.have();
			left = new Set(rows.filter((id) => !have.has(id) && !others.has(id)));
		}
		pickHas = new Map();
		const all = S().list().filter((c) => !used.has(c.chara)).map((c) => {
			const sk = z === 'fac' ? skillsOf(c, left) : new Set(c.hint);
			const has = [...left].filter((x) => sk.has(x)), n = has.length;
			pickHas.set(c.id, { c, ids: has });
			return { c, n };
		}).sort((a, b) => b.n - a.n || (a.c.id < b.c.id ? -1 : 1)).map((x) => ({ v: x.c.id, t: x.c.typeOrder, at: x.c.at, k: x.c.chara + ' ' + x.c.title, h: icon(x.c) + '<span><small>［' + esc(x.c.title) + '］</small><b>' + esc(x.c.chara) + '</b></span><em>' + x.n + '種</em>' }));
		searchWin(h, 'サポカを選ぶ', 'ウマ娘・二つ名', all, (id) => { h.popup.close(); setCard(h, z, i, id); toNext(h, z); }, true, at);
	}

	/* ---------- イベントの選択肢の欄。形は UmaStar の PC版（js/pc/umastar/panel.js）に合わせる。
	   対象か対象外かの印と Pt は出さず、白スキルには効率の値（無いものは何も出さない）、金スキルには線 ---------- */
	const goldId = (id) => { const r = X.skillPtData.skillPt.get(id); return !!r && r.rarity === 'gold'; };
	const evName = (e) => (e.cardId && (S().card(e.cardId) || {}).isGroup ? esc(X.eventTitle(e)) : esc(e.eventName || e.name || (e.kind === 'event' ? '連続イベント ' + (e.step || '') : e.kind === 'commonEvent' ? '共通イベント' : 'イベント')) + (e.when ? '<small>（' + esc(e.when) + '）</small>' : ''));
	/** 同じ選択肢の中の金スキルの下位か（「└」を付ける） */
	const under = (id, list) => { const su = X.skillPtData.stepUp; return !!su && list.some((q) => q.skillId !== id && goldId(q.skillId) && su.prevOf(q.skillId).includes(id)); };
	function evSkill(s, list) {
		const id = s.skillId, gold = goldId(id), v = gold ? null : effOf(id);
		return '<span class="mks' + (gold ? ' gold' : '') + '">' + (under(id, list) ? '<i>└</i>' : '') + '<b>' + skillName(id) + '</b>' + (s.hintLevel != null ? '<small>Lv' + s.hintLevel + '</small>' : '') + (v == null ? '' : '<em>' + v.toFixed(2) + '</em>') + '</span>';
	}
	/** 誰のイベントか（番号・種類の絵・名前）と、左の線と見出しの地の色 */
	function evWho(e, o) {
		if (e.memberKey === 'scenario') return { at: 99, k: ' k7', html: '<span class="mkwho"><b>シナリオ</b></span>' };
		const c = e.cardId && S().card(e.cardId);
		if (!c) { const u = o.uma && K().costume(o.uma); return { at: 0, k: ' k0', html: '<span class="mkwho"><b>' + esc(u ? u.chara : '育成ウマ娘') + '</b></span>' }; }
		const i = o.cards.indexOf(c.id);
		return { at: i + 1, k: ' t' + c.typeOrder, html: '<span class="mkwho"><i class="mkno t' + c.typeOrder + '">' + (i + 1) + '</i>' + icon(c) + '<b>' + esc(c.chara) + '</b></span>' };
	}
	const bang = '<i class="mkbang" role="img" aria-label="未選択" title="未選択">!</i>';
	/** events は計算の結果の events のうち、出すもの。who を渡すと、見出しに誰のイベントかを付ける（まとめの一覧） */
	function eventsHtml(events, who) {
		return events.map((e) => {
			const w = who ? evWho(e, who) : null, c = e.cardId && S().card(e.cardId), k = w ? w.k : c ? ' t' + c.typeOrder : ' k0';
			return '<div class="mkev' + k + '" role="group"' + (e.pending ? ' data-pending' : '') + '><h4>' + (e.pending ? bang : '') + (w ? w.html : '') + '<span class="mken">' + evName(e) + '</span>' + (e.auto ? '<span class="mkauto">自動</span>' : '') + '</h4>' +
				(e.condition ? '<p class="mkcond">条件：' + esc(e.condition) + '</p>' : '') +
				e.choices.map((x) => '<button type="button" class="mkp" data-ev="' + esc(e.eventKey) + '" data-c="' + x.index + '" aria-pressed="' + (e.chosen === x.index) + '"><i class="mkradio"></i><i class="mknum">' + (x.index + 1) + '</i><span>' + (x.label ? '<small>' + esc(x.label) + '</small>' : '') + (x.skills.map((sk) => evSkill(sk, x.skills)).join('') || '<span class="mks none"><b>スキルなし</b></span>') + '</span></button>').join('') + '</div>';
		}).join('');
	}
	/** まとめの一覧で選び終わったイベント。1行にたたみ、押すと開く */
	function shutHtml(e, who) {
		const w = evWho(e, who), c = e.choices.find((x) => x.index === e.chosen);
		return '<div class="mkev shut' + w.k + '"><button type="button" data-open="' + esc(e.eventKey) + '" aria-expanded="false">' + w.html + '<span class="mkr1">✓ ' + ((c ? c.skills : []).map((s) => '<span' + (goldId(s.skillId) ? ' class="gold"' : '') + '>' + skillName(s.skillId) + '</span>').join('・') || 'スキルなし') + '</span><i class="mkchev">⌄</i></button></div>';
	}
	function bindEvents(h, box, pane) {
		box.querySelectorAll('[data-ev]').forEach((b) => { b.onclick = () => {
			const o = ownNow(h), m = Object.assign({}, o.eventChoices);
			m[b.dataset.ev] = +b.dataset.c; o.eventChoices = m; save(h, o); (pane || h.popup).redraw();
		}; });
	}
	/* ---------- サポカの中身: 枠の数に入ったスキル（数える）と、入らなかったスキル（数えない・理由ごと） ---------- */
	const coreOf = () => window.UmaSkillDeckCore;
	const skRow = (x) => '<div class="sd-r' + (x.gold ? ' gold' : '') + '"><span class="nm">' + esc(x.name) + '</span>' + (x.v == null ? '' : '<b class="v">' + x.v.toFixed(2) + '</b>') + '</div>';
	function detailHtml(cnt, un, pre) {
		const n = cnt.length, groups = new Map();
		un.forEach((x) => { if (!groups.has(x.why)) groups.set(x.why, []); groups.get(x.why).push(x); });
		return '<div class="sd-n"><span>数える</span><b>' + (n ? pre : '') + n + '</b>種<i></i><small>効率</small></div><div class="sd-l">' + cnt.map(skRow).join('') + '</div>' +
			(un.length ? '<div class="sd-n un"><span>数えない</span><b>' + un.length + '</b>種</div>' + [...groups].map(([why, list]) => '<div class="sd-u"><b>' + esc(why) + '</b><p>' + list.map((x) => '<span' + (x.gold ? ' class="gold"' : '') + '>' + esc(x.name) + '</span>').join('') + '</p></div>').join('') : '');
	}
	const effOf = (id) => (K().EFF[id] == null ? null : K().EFF[id]);
	const charaOf = (id) => (id && S().card(id) ? S().card(id).chara : '');
	/** 本育成の枠。数える行は counts() と同じ。名前は、そのカードで実際に得るもの（上位・金のことがある） */
	function ownDetail(h, i, res) {
		const o = ownNow(h), want = h.rows(), cnt = counts(res, want), ids = cnt.eachIds[i], C = coreOf();
		const got = X.rosterSkillResultOf(rosterOf({ uma: null, cards: six().map((x, k) => (k === i ? o.cards[i] : null)), eventChoices: o.eventChoices, resultPicks: o.resultPicks, acquirePicks: o.acquirePicks, offSkillIds: o.offSkillIds }));
		const mine = new Set((got.members || []).filter((m) => m.kind === 'card').map((m) => m.key));
		const skills = [...new Set(got.sources.filter((s) => mine.has(s.memberKey)).map((s) => s.skillId))];
		const name = (id) => C.getSkillName(id) || K().skill(id).name, gold = (id) => { const r = X.skillPtData.skillPt.get(id); return !!r && r.rarity === 'gold'; };
		const eq = new Map(skills.map((s) => [s, new Set(X.withEquivalents([s]))]));
		const used = new Set();
		const rows = ids.map((w) => {
			const s = skills.find((x) => x === w) || skills.find((x) => eq.get(x).has(w)) || w;
			used.add(s);
			return { name: name(s), gold: gold(s), v: effOf(w) };
		});
		const inIds = new Set(ids), wanted = new Set(want);
		const un = skills.filter((s) => !used.has(s) && !(eq.get(s) && [...eq.get(s)].some((e) => inIds.has(e)))).map((s) => {
			const w = [...eq.get(s)].find((e) => wanted.has(e));
			const before = w === undefined ? '' : res.uma.has(w) ? '育成ウマ娘' : charaOf(o.cards.find((id, k) => k < i && id && res.each[k].has(w)));
			return { name: name(s), gold: gold(s), why: w === undefined ? '対象外' : before ? before + 'と重なる' : 'Lvが低い' };
		});
		return detailHtml(rows, un, '');
	}
	/** 因子周回の枠。数える行は factor() と同じ */
	function facDetail(h, i, res) {
		const want = h.rows(), have = h.have(), left = want.filter((id) => !(res && res.x.has(id)));
		const list = factor(six(h.fac()), left, have).list, x = list[i];
		if (!x) return '';
		const wanted = new Set(want), row = (id) => ({ name: K().skill(id).name, v: effOf(id) });
		const why = (id) => {
			if (!wanted.has(id)) return '対象外';
			if (have.has(id)) return '親が持つ';
			if (res && res.x.has(id)) return '本育成で取る';
			const before = list.find((y, k) => k < i && y && y.ids.includes(id));
			return before ? before.c.chara + 'と重なる' : '対象外';
		};
		const inIds = new Set(x.ids);
		return detailHtml(x.ids.map(row), x.sk.filter((id) => !inIds.has(id)).map((id) => Object.assign(row(id), { why: why(id) })), '＋');
	}

	const skillList = (ids) => (ids.length ? '<p class="mksee">' + ids.map(skillName).join('、') + '</p>' : '<p class="mksee">なし</p>');
	const actions = () => '<div class="mkact"><button type="button" class="mkb" data-swap>入れ替える</button><button type="button" class="mkb" data-rm>外す</button></div>';
	/** 入っている枠の小窓。own は選択肢を選べる。ほかは得るスキルを見る。view（UmaStar の表）は見るだけ */
	function slotWin(h, z, i, at) {
		const edit = !h.view, pane = h.side || h.popup;
		const idNow = () => (h.view ? six(h.view[z])[i] : z === 'fac' ? six(h.fac())[i] : ownNow(h).cards[i]);
		const id = idNow(), c = S().card(id);
		if (!c) return;
		const body = () => {
			const card = S().card(idNow());
			if (!card) return '';
			if (!edit) return '<b>練習のヒント</b>' + skillList(card.hint) + '<b>イベント</b>' + skillList([...new Set(card.events.flatMap((e) => e.alts.flat()))]);
			const res = own(h.exam(), () => pane.redraw());
			const wait = '<p class="mksee">読み込み中…</p>';
			if (z === 'fac') return (res ? facDetail(h, i, res) : wait) + actions();
			if (!X || !res) return wait + actions();
			if (res.failed) return '<p class="mksee">読み込めませんでした</p>' + actions();
			const o = ownNow(h), events = (X.rosterSkillResultOf(rosterOf(o)).events || []).filter((e) => e.cardId === card.id);
			const pend = events.filter((e) => e.pending), done = events.filter((e) => !e.pending);
			return eventsHtml(pend) + ownDetail(h, i, res) + (done.length ? '<div class="sd-t">イベント</div>' + eventsHtml(done) : '') + actions();
		};
		pane.open('［' + c.title + '］' + c.chara, body, (box) => bindSlot(h, box, () => pickCard(h, z, i, at), () => drop(h, z, i)), at, z + i);
		if (edit && z === 'own' && !X) core().then(() => pane.redraw(), () => h.toast('データを読み込めませんでした'));
	}
	function bindSlot(h, box, swap, clear) {
		const pane = h.side || h.popup;
		bindEvents(h, box, pane);
		const s = box.querySelector('[data-swap]'); if (s) s.onclick = () => { pane.close(); swap(); };
		const r = box.querySelector('[data-rm]'); if (r) r.onclick = () => { pane.close(); clear(); };
	}
	/** 1つ外す（小窓の「外す」とカードの「×」）。知らせから戻せる */
	function drop(h, z, i) {
		const o = ownNow(h), name = z === 'uma' ? K().costume(o.uma).chara : S().card(z === 'fac' ? six(h.fac())[i] : o.cards[i]).chara;
		const go = () => (z === 'uma' ? setUma(h, null) : setCard(h, z, i, null));
		if (h.undoable) h.undoable(name + 'を外しました', go); else go();
	}
	function umaWin(h, at) {
		const id = h.view ? h.view.uma : ownNow(h).uma, u = id && K().costume(id);
		if (!u) { if (!h.view) pickUma(h, at); return; }
		if (h.view) return;
		const body = () => (X ? eventsHtml((X.rosterSkillResultOf(rosterOf(ownNow(h))).events || []).filter((e) => e.memberKey === 0)) : '<p class="mksee">読み込み中…</p>') + actions();
		h.popup.open('［' + u.title + '］' + u.chara, body, (box) => bindSlot(h, box, () => pickUma(h, at), () => drop(h, 'uma')), at);
		if (!X) core().then(() => h.popup.redraw(), () => h.toast('データを読み込めませんでした'));
	}
	/** 「未選択 N件」: 開いたときに選んでいないイベントをまとめて出す。選んだものは1行にたたむ（UmaStar の「未選択」の一覧と同じ） */
	function pendingWin(h, at) {
		let keys = null;
		const opened = new Set(), all = () => (X.rosterSkillResultOf(rosterOf(ownNow(h))).events || []);
		const body = () => {
			if (!X) return '<p class="mksee">読み込み中…</p>';
			const o = ownNow(h), now = all();
			if (!keys) keys = now.filter((e) => e.pending).map((e) => [e.eventKey, evWho(e, o).at]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
			const list = keys.map((k) => now.find((e) => e.eventKey === k)).filter(Boolean);
			return list.map((e) => (e.pending || opened.has(e.eventKey) ? eventsHtml([e], o) : shutHtml(e, o))).join('') || '<p class="mksee">未選択はありません</p>';
		};
		h.popup.open('未選択のイベント', body, (box) => {
			bindEvents(h, box);
			box.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => { opened.add(b.dataset.open); h.popup.redraw(); }; });
		}, at);
	}
	/** 欄の中を押したとき。b は data-mk の付いた部品 */
	async function click(h, b) {
		const what = b.dataset.mk, at = h.near ? h.near(b) : undefined;
		if (what === 'rec') { h.rec(); return; }
		if (what === 'reset') { h.reset(b); return; }
		if (what === 'pending') { pendingWin(h, at); return; }
		try { await S().load(); } catch (e) { h.toast('データを読み込めませんでした'); return; }
		if (what === 'uma') { umaWin(h, at); return; }
		const z = b.dataset.z, i = +b.dataset.i;
		if (what === 'x') { drop(h, z, i); return; }
		const id = h.view ? six(h.view[z])[i] : z === 'fac' ? six(h.fac())[i] : ownNow(h).cards[i];
		if (id) slotWin(h, z, i, at); else if (!h.view) pickCard(h, z, i, at);
	}

	if (window.UmaHoverTip) window.UmaHoverTip.card('button.mkc[data-mk]:not(.e):not(.u)', tipOfSlot);
	if (window.UmaHoverTip) window.UmaHoverTip.card('.mkpl [data-cardtip]', (el) => { const x = pickHas.get(el.dataset.cardtip); return x ? cardTip(x.c, x.ids, '') : null; });
	window.UmaDeckBuilds = { VERSION: DECK_ALPHA_BUILDS_JS_VERSION, EMPTY, six, own, umaOwn, withCards, retry, counts, factor, supOf, skillsOf, isEmpty, html, detailHtml, cardTip, dots, click, pickOrdered, pickSortBar };
})();
