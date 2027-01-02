/* js/deck-alpha-register.js — Deck (αテスト) の登録の画面（UmaStar・UmaExam から送られた親を確かめて登録する）。
 * ふだんは UmaStar・UmaExam の「Deck (αテスト)に登録する」が、この画面を開かずに結果の画面で登録する（js/deck-alpha-send-ui.js）。
 * この画面は、そこで部品を読み込めなかったときの切り替え先。登録の処理は js/deck-alpha-send.js（両方が使う）。
 *
 * ■ 受け取りの口（special.html・exam.html の buildDeckAlphaSend が書く。結果の画面での登録も同じ形を使う）
 *   送る側は localStorage の 'umaDeck:send' に下の JSON を書いてから、このページ（deck-alpha-register.html）を開く。
 *   このページは開いたときに読み、登録できたら消す（登録せずに閉じたら残るので、開き直すと同じ内容で出る。次に送ると上書き）。
 *   { format: 'uma-deck-send', v: 1, sentAt: ISO の日時, from: 'star'|'exam',
 *     race: UmaStar で今選んでいるレースの id（data/upcoming-races.json の id。無ければ null）,
 *     noPlan: true（UmaStar が「レース指定なし／本育成編成なし」のときだけ付く）,
 *     style: ①の脚質（nige|senko|sashi|oikomi か null。親の脚質の札の初期値）,
 *     send: スキルの一覧（スキルの id の配列。UmaStar は②の一覧・UmaExam は技能試験の一覧の全部）,
 *     owner: 'self'|'friend'（省略は 'self'。持ち主はこの画面で選ぶ）,
 *     persons: [ 親A, 祖A1, 祖A2 ]（1人か3人。3人なら「親Aセット」を選べる）
 *       各人 = { uma: 衣装の id か null, green: [固有スキル名か null, ★] か null, greenCands: [固有スキル名…] か null（衣装を決められないときの候補）,
 *               blue: [speed|stamina|power|guts|wit か null, ★] か null, red: [芝・距離・脚質の鍵か null, ★] か null, skills: { スキルの id: ★ }, genes: { 'ap-…': ★ },
 *               sheet: { id の無い因子の名前（レース因子など）: ★ }, read: { v: 1, ids: 読んだ範囲, sheet?: true } か無し（js/deck-alpha-core.js の read と同じ形）, img: { slot, token } か null（結合画像の印） } }
 *   ★不明は -1。uma が無くても green の固有スキル名から衣装を引く。
 *   null は「読んでいない・写っていない」（閉じた状態で「—」を出し、「要確認」に入れない）、[null, ★] は「読もうとして決まらなかった」（開いて「読めなかった」を出す）。
 *   img は js/deck-alpha-images.js の別の IndexedDB を引く印。slot で読み、書いてある token が印と同じときだけ出す。無ければ「結合画像はありません」。
 *
 * ■ 画面の決まり
 *   確かめる所を最小にする。青・赤・緑の因子は1行の3つのボタンにたたみ、押すと直す形に入る。
 *   決められなかった所（衣装の候補・★不明・読めなかった因子・登録済みの親と同一か）だけを開いて「要確認」の数を上に出す。
 *   ★不明のまま登録してもよい（Deck では「?」）。親Aだけは、衣装を決めるか登録済みの親と「同一」を選ばないと登録できない。
 *   セットの初期値は、UmaStar で今選んでいるレース（一覧に無ければ「デフォルト」）。noPlan なら「レース指定なし／本育成編成なし」。UmaExam からは「技能試験」で固定。
 *   送り先のセットには、送られたスキルの一覧も足す（前の一覧と OR）。①の脚質はセットに記録しない。「脚質」の欄は、その親を何の脚質で育てたかの札。
 *   「同一」: 同じ衣装の登録済みの親を候補にし、候補ごとに「登録済みの〇〇と同一」の行を出す。全部同じ親がいれば、先頭（いちばん新しく登録した親）を選んだ状態で出す。
 *     親Aを「同一」にすると新しい親を作らず、読み取りの値をその親に足し、送り先のセットに入れる。祖を「同一」にすると読み取りの値は保存しないので、見るだけにする。
 */
(function () {
	'use strict';
	const DECK_ALPHA_REGISTER_JS_VERSION = '2027-01-03a';
	const K = window.DeckAlpha;
	const U = window.UmaDeckSend; // 登録の処理（js/deck-alpha-send.js）
	const IMG = window.UmaDeckImages || null; // 人ごとの結合画像（js/deck-alpha-images.js。読めなくても画像が出ないだけ）
	const $ = (s) => document.querySelector(s);
	const Q = new URLSearchParams(location.search);
	const INBOX = window.UmaPageKeys.DECK_SEND;
	const TEXT = { read: '読み取り結果', image: '結合画像', noImage: '結合画像はありません', zoom: '結合画像を大きく見る' };
	// tab: 開いているタブ（0＝親A）。pane: スマホの「読み取り結果｜結合画像」。images[i]: undefined＝読み込み中・null＝無い・文字列＝object URL
	const S = { doc: null, settings: null, ocr: null, scope: 'one', setKey: 'none', styles: [], owner: 'self', persons: [], done: null, tab: 0, pane: 'read', images: [] };
	const phoneMq = matchMedia('(max-width: 899px)');
	const isPhone = () => phoneMq.matches;

	async function init() {
		const th = Q.get('theme');
		let loaded;
		try { loaded = await K.store.load(); } catch (e) { $('#body').innerHTML = '<div class="empty"><span>この端末では保存が使えません（' + K.esc(e.message) + '）</span></div>'; return; }
		S.settings = Object.assign({}, K.DEFAULT_SETTINGS, loaded.meta.settings || {});
		// 色は js/theme.js（ほかのツールと同じ設定）が <head> で付けてある。?theme= のときだけ上書きする（撮影用）
		if (th === 'light' || th === 'dark') K.applyTheme(th);
		S.doc = K.assemble(loaded);
		const ar = K.archiveEnded(S.doc);
		if (ar.moved.length) await K.store.commit({ put: ar.changed, meta: Object.assign({ doc: K.docHead(S.doc) }, ar.builds ? { builds: S.doc.builds } : {}) });
		S.ocr = readInbox(); S.exam = !!S.ocr && S.ocr.from === 'exam';
		$('#fromLabel').textContent = !S.ocr ? '' : S.exam ? 'UmaExam から' : 'UmaStar から';
		window.__deckAlphaRegister = { version: DECK_ALPHA_REGISTER_JS_VERSION, S, K, INBOX };
		if (!S.ocr) { renderNone(); return; }
		// 送る範囲・持ち主・セット（UmaStar で今選んでいるレース）・親の脚質の札の初期値（①の脚質）
		Object.assign(S, U.defaults(S.ocr));
		S.persons = S.ocr.persons.map((o, i) => U.prepPerson(S.doc, o, i));
		S.images = S.persons.map(() => undefined);
		render();
		phoneMq.addEventListener('change', render);
		loadImages();
	}

	/* ---------- 人ごとの結合画像。印（img）と同じ token の記録だけ出す ---------- */
	async function loadImages() {
		if (IMG) IMG.sweep();
		// 結合した直後に送ると、書き終わる前に開くことがあるので、少し待って読み直す（合わせて約3秒）
		for (let tries = 0; tries < 6; tries++) {
			let waiting = false;
			for (let i = 0; i < S.persons.length; i++) {
				if (S.images[i] !== undefined) continue;
				const mark = S.ocr.persons[i].img;
				if (!IMG || !mark) { S.images[i] = null; continue; }
				const rec = await IMG.load(mark.slot);
				if (rec && rec.token === mark.token && rec.blob) S.images[i] = URL.createObjectURL(rec.blob);
				else if (tries === 5) S.images[i] = null;
				else waiting = true;
			}
			if (!S.done) render();
			if (!waiting) return;
			await new Promise((r) => setTimeout(r, 500));
		}
	}

	/* ---------- 受け取りの口（上の説明の形）。形が崩れていれば null（「送られた親がありません」を出す） ---------- */
	function readInbox() {
		try { return U.parse(JSON.parse(localStorage.getItem(INBOX) || 'null')); } catch (e) { return null; }
	}
	function renderNone() {
		$('#body').innerHTML = '<section class="card"><p class="small muted">送られた親がありません。UmaStar か UmaExam の照合結果から送ってください。</p><div class="row"><a class="btn pri" href="deck-alpha.html" style="flex:1">Deck を開く</a></div></section>';
		$('#needTop').hidden = true;
	}
	const refreshCands = (p) => U.refreshCands(S.doc, p);

	/* ---------- 要確認の数 ---------- */
	function issues(p) {
		const a = [];
		if (p.link) return a; // 登録済みの親と同一にしたときは確かめる所が無い（祖は読み取りの値を保存しない。親Aは読み取りの値を足す）
		if (!p.uma) a.push('衣装');
		// 読んでいない青赤（null）は数えない
		if (p.blue && !p.blue[0]) a.push('青'); else if (p.blue && p.blue[1] < 0) a.push('青の★');
		if (p.red && !p.red[0]) a.push('赤'); else if (p.red && p.red[1] < 0) a.push('赤の★');
		if (p.greenStar != null && p.greenStar < 0) a.push('緑の★');
		const unk = Object.values(p.skills).filter((v) => v < 0).length; if (unk) a.push('★不明' + unk);
		if (p.cands.length && !p.link && p.linkMode !== 'none') a.push('紐づけ');
		return a;
	}
	function activePersons() { return S.scope === 'fam' ? S.persons : S.persons.slice(0, 1); }

	/* ---------- 描画（①の欄＋②のタブ） ---------- */
	const isOn = (i) => S.scope === 'fam' || i === 0;
	/** ★の帯。ro は押せない（「同一」を選んだ祖は見るだけ） */
	function starSeg(cur, allowUnknown, ro) {
		const opts = [[1, '★1'], [2, '★2'], [3, '★3']].concat(allowUnknown ? [[-1, '?']] : []);
		return '<span class="stars" role="group">' + opts.map(([v, t]) => '<button type="button" data-star="' + v + '" aria-pressed="' + (cur === v) + '"' + (ro ? ' disabled' : '') + '>' + t + '</button>').join('') + '</span>';
	}
	/** 因子の種類（1つだけ選ぶ）は1本につながった帯、脚質（複数選べる）は角の四角い札 */
	function kindChips(map, cur, attr) {
		const ent = Object.entries(map);
		if (attr === 'data-style') return '<span class="tags">' + ent.map(([v, t]) => '<button class="tag" type="button" ' + attr + '="' + v + '" aria-pressed="false">' + t + '</button>').join('') + '</span>';
		return '<span class="seg sm' + (ent.length > 5 ? ' wrap' : '') + '" role="group">' + ent.map(([v, t]) => '<button type="button" ' + attr + '="' + v + '" aria-pressed="' + (cur === v) + '">' + t + '</button>').join('') + '</span>';
	}
	/** 衣装の表記（二つ名を小さめに、キャラ名と改行。UmaStar の①と似た配置） */
	function cosHtml(uma) { const c = uma && K.costume(uma); return '<span class="cos">' + (c ? '<span class="ttl">［' + K.esc(c.title) + '］</span><span class="chara">' + K.esc(c.chara) + '</span>' : '<span class="chara">？</span>') + '</span>'; }
	function smallBtn(act, i, text) { return '<button class="btn" type="button" data-act="' + act + '" data-i="' + i + '" style="min-height:32px;padding:0 8px;font-size:12px">' + text + '</button>'; }
	function codeOf(p) { const dup = S.doc.parents.filter((x) => x.date === p.date).length; return p.date.slice(5).replace('-', '/') + (dup > 1 ? '-' + p.no : ''); }
	function costumeOptions(sel) { const list = K.D.costumes.slice().sort((a, b) => (a.chara + a.title).localeCompare(b.chara + b.title, 'ja')); return '<option value="">（選ぶ）</option>' + list.map((c) => '<option value="' + K.esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + K.esc(c.chara + '［' + c.title + '］') + '</option>').join(''); }
	function curSet() { return S.exam ? K.findSet(S.doc, 'exam') : S.setKey === 'none' ? null : S.setKey === 'norace' ? K.findSet(S.doc, 'norace') : (S.doc.sets.find((x) => x.id === S.setKey) || K.newRaceSet(K.RACES.get(S.setKey.slice(2)))); }

	/* ---------- ① の欄（「登録する」はほかのボタンより大きく、①の中に置く） ---------- */
	function topCard() {
		const setNow = curSet();
		// 「デフォルト」へ送るときも②の一覧を「デフォルト」の一覧に足す。前の一覧の数は「デフォルト」の一覧から
		const into = setNow || S.doc.none || null;
		const sendN = S.ocr.send.length, had = into && into.sends ? Object.keys(into.skills).length : 0;
		const noFam = S.ocr.persons.length < 3;
		const scopeLine = '<div class="line"><span class="k">送る</span><span class="seg" role="group" id="scopeSeg"><button type="button" data-scope="one" aria-pressed="' + (S.scope === 'one') + '">親Aだけ</button><button type="button" data-scope="fam" aria-pressed="' + (S.scope === 'fam') + '"' + (noFam ? ' disabled class="strike"' : '') + '>親Aセット</button></span></div>';
		const ownerLine = '<div class="line"><span class="k">持ち主</span><span class="seg" role="group"><button type="button" data-owner="self" aria-pressed="' + (S.owner === 'self') + '">自分</button><button type="button" data-owner="friend" aria-pressed="' + (S.owner === 'friend') + '">フレンド</button></span></div>';
		// UmaExam から: セットは「技能試験」だけ。スキルの一覧は決まっているので行を出さず、脚質の札も出さない
		const lines = '<div class="linepair">' + scopeLine + ownerLine + '</div>' + (S.exam
			? '<div class="line"><span class="k">セット</span><span>技能試験<span class="muted small">（137種）</span></span></div>'
			: '<div class="line"><span class="k">セット</span><button class="rsel" type="button" id="setPick" aria-haspopup="dialog" aria-label="レース/周回セット：' + K.esc(K.setName(setNow)) + '" style="flex:1;justify-content:space-between;margin-left:0"><span class="t">' + K.esc(K.setName(setNow)) + '</span><span class="car" aria-hidden="true">▾</span></button></div>' +
				'<div class="line"><span class="k">脚質</span>' + kindChips(K.STYLE, null, 'data-style') + '</div>' +
				(sendN ? '<div class="line"><span class="k">スキル</span><span>②の' + sendN + '種' + (had ? '<span class="muted small">（前の一覧 ' + had + '種に足す）</span>' : '') + '</span></div>' : ''));
		const all = activePersons().flatMap(issues);
		// 親Aの衣装が決まっていなくても、登録済みの親と「同一」を選べば登録できる（新しい親を作らない）
		const can = !!(S.persons[0].uma || S.persons[0].link);
		// 「?」のまま残るものがあるときだけ後ろの文を付ける（紐づけの選び残しは「?」にならない）。狭い画面では「・★不明…」の前で折り返す
		const unknown = all.some((t) => t !== '紐づけ');
		const sum = can ? '<span>' + (S.scope === 'fam' ? '親Aセット（3人）を登録' : '親Aだけ（1人）を登録') + '</span>' + (unknown ? '<span>・★不明などは「?」のまま</span>' : '') : '親Aの衣装を決めると登録できます';
		const act = '<div class="regact"><button class="btn pri regbig" type="button" id="regBtn"' + (can ? '' : ' disabled') + '>登録する</button><span class="sum" id="regSum">' + sum + '</span></div>';
		return '<section class="card regtop"><div class="regtop-grid"><div class="reglines">' + lines + '</div>' + act + '</div></section>';
	}

	/* ---------- ② の欄：親A／祖A1／祖A2 のタブ。3人とも描き、開いていないタブは隠す（画像は開いているタブの人だけ） ---------- */
	function tabButtons() {
		return S.persons.map((p, i) => {
			const iss = isOn(i) ? issues(p) : [];
			const mark = !isOn(i) ? '<span class="ts">送らない</span>' : iss.length ? '<span class="tn" title="要確認 ' + K.esc(iss.join('・')) + '">要確認 ' + iss.length + '</span>' : '';
			return '<button type="button" role="tab" id="ptab' + i + '" aria-controls="ppanel' + i + '" data-tab="' + i + '" aria-selected="' + (S.tab === i) + '" aria-pressed="' + (S.tab === i) + '">' + p.role + mark + '</button>';
		}).join('');
	}
	function tabsCard() {
		// スマホ: タブの下に「読み取り結果｜結合画像」。タブの帯と一緒に上に止める。送らない人のタブでは出さない
		const sub = isPhone() && isOn(S.tab)
			? '<span class="seg subrow" role="group"><button type="button" data-pane="read" aria-pressed="' + (S.pane === 'read') + '">' + TEXT.read + '</button><button type="button" data-pane="image" aria-pressed="' + (S.pane === 'image') + '">' + TEXT.image + '</button></span>' : '';
		return '<section class="card ptabcard"><div class="ptabs"><span class="seg ptabrow" role="tablist">' + tabButtons() + '</span>' + sub + '</div>' +
			S.persons.map((p, i) => '<div class="ppanel" role="tabpanel" id="ppanel' + i + '" aria-labelledby="ptab' + i + '" data-p="' + i + '"' + (S.tab === i ? '' : ' hidden') + '>' + panel(p, i) + '</div>').join('') + '</section>';
	}
	function imageBox(i) {
		const src = S.images[i];
		if (src === undefined) return '<div class="pimg wait"></div>'; // 読み込み中（文は出さない）
		if (!src) return '<div class="pimg none small muted">' + TEXT.noImage + '</div>';
		return '<div class="pimg"><button class="pimgbtn" type="button" data-zoom="' + i + '" aria-label="' + TEXT.zoom + '"><img src="' + src + '" alt="" /></button></div>';
	}
	function panel(p, i) {
		const on = isOn(i);
		const iss = on ? issues(p) : [];
		const head = '<div class="phead"><h2>' + cosHtml(p.uma) + (iss.length ? '<span class="need">要確認 ' + iss.join('・') + '</span>' : (on ? '' : '<span class="muted small">送らない</span>')) + '</h2></div>';
		if (!on) return head;
		const active = S.tab === i;
		if (isPhone() && active && S.pane === 'image') return head + imageBox(i);
		const left = '<div class="pleft">' + head + linkRows(p, i) + factorPart(p, i) + listPart(p, i) + '</div>';
		if (isPhone()) return '<div class="pgrid">' + left + '</div>';
		return '<div class="pgrid">' + left + '<div class="pimgwrap">' + (active ? imageBox(i) : '') + '</div></div>';
	}
	/** 登録済みの親との紐づけ（候補ごとに「登録済みの〇〇と同一」の行。「同一」か「新規登録」） */
	function linkRows(p, i) {
		if (!p.cands.length) return '';
		return '<div class="links">' + p.cands.map((c) => '<div class="lrow"><span class="lt">登録済みの <button class="namebtn" type="button" data-view="' + K.esc(c.p.id) + '" aria-label="登録済みの ' + K.esc(K.fullName(c.p.uma)) + ' のデータを見る">' + K.esc(K.fullName(c.p.uma)) + '</button> <span class="muted small mono">' + K.esc(codeOf(c.p)) + '</span>' + (c.p.owner === 'friend' ? '<span class="muted small">・フレンド</span>' : '') + ' と同一</span><button class="btn" type="button" data-link="' + K.esc(c.p.id) + '" data-i="' + i + '" aria-pressed="' + (p.link === c.p.id) + '">同一</button></div>').join('') +
			'<div class="lrow"><span class="lt"></span><button class="btn" type="button" data-nolink="' + i + '" aria-pressed="' + (p.linkMode === 'none') + '">新規登録</button></div></div>';
	}
	/** 祖を「同一」にしたときは読み取りの値を保存しないので、見るだけ（押せない）にする。親Aは足すので押せる */
	const readOnly = (p, i) => !!p.link && i > 0;
	function factorPart(p, i) {
		const ro = readOnly(p, i);
		// 因子の行（青・赤・緑の順で1行。押すと直す形に入る）
		const fzBtn = (kind, cls, text, need, title) => '<button class="fz ' + cls + (need ? ' need' : '') + '" type="button" data-act="toggle-' + kind + '" data-i="' + i + '" aria-pressed="' + !!p.open[kind] + '"' + (ro ? ' disabled' : '') + ' title="' + title + '" aria-label="' + title + '：' + K.esc(text) + '">' + K.esc(text) + '</button>';
		const blueT = p.blue && p.blue[0] ? K.BLUE[p.blue[0]] + ' ' + K.starText(p.blue[1]) : p.blue ? '読めなかった' : K.blueText(null);
		const redT = p.red && p.red[0] ? K.RED[p.red[0]] + ' ' + K.starText(p.red[1]) : p.red ? '読めなかった' : K.redText(null);
		const greenT = (p.uma ? K.uniqName(p.uma) : '？') + ' ' + K.starText(p.greenStar);
		const line = '<div class="line fzline"><span class="fzrow" role="group" aria-label="因子">' +
			fzBtn('blue', 'b', blueT, !!p.blue && (!p.blue[0] || p.blue[1] < 0), '青因子') + fzBtn('red', 'r', redT, !!p.red && (!p.red[0] || p.red[1] < 0), '赤因子') +
			fzBtn('green', 'g', greenT, !p.uma || (p.greenStar != null && p.greenStar < 0), '緑因子') + '</span></div>';
		if (ro) return line;
		// 直す形（青・赤: 種類と★。緑: 衣装と★）
		const kindForm = (kind, map) => { const val = p[kind]; if (!p.open[kind]) return '';
			return '<div class="line edit"><span class="k"></span>' + (val && val[0] ? '' : '<span class="need">読めなかった</span>') + kindChips(map, val ? val[0] : null, 'data-' + kind) + '</div>' +
				'<div class="line edit"><span class="k"></span>' + starSeg(val ? val[1] : null, true).replace('role="group"', 'role="group" data-' + kind + 'star="' + i + '"') + (val && val[1] < 0 ? '<span class="need">★不明</span>' : '') + smallBtn('close-' + kind, i, '閉じる') + '</div>'; };
		const greenForm = p.open.green ? '<div class="line edit"><span class="k"></span><select class="sel" data-umasel="' + i + '" aria-label="衣装" style="flex:1;min-width:0">' + costumeOptions(p.uma) + '</select></div>' +
			'<div class="line edit"><span class="k"></span>' + starSeg(p.greenStar, true).replace('role="group"', 'role="group" data-gstar="' + i + '"') + (p.greenStar != null && p.greenStar < 0 ? '<span class="need">★不明</span>' : '') + smallBtn('close-green', i, '閉じる') + '</div>' : '';
		const cands = !p.uma && p.greenCands ? '<div class="line"><span class="k"></span><span class="need">緑因子が決められない</span></div><div class="cands">' + p.greenCands.map((n) => '<button class="cand" type="button" data-cand="' + K.esc(n) + '" data-i="' + i + '">' + cosHtml(K.UNIQ.get(n)) + '<span class="sc">' + K.esc(n) + '</span></button>').join('') + '</div>' : '';
		return line + kindForm('blue', K.BLUE) + kindForm('red', K.RED) + greenForm + cands;
	}
	/** 白スキルと遺伝子を同じ形の行にする（並びは白のあとに遺伝子。遺伝子の名前はデータのまま「〜の遺伝子」） */
	function rowsOf(p) {
		const white = Object.keys(p.skills).sort((a, b) => K.skill(a).order - K.skill(b).order).map((id) => ({ id, kind: 'skills', name: K.skill(id).name, star: p.skills[id] }));
		const genes = Object.keys(p.genes).map((id) => ({ id, kind: 'genes', name: (K.GENES.get(id) || { name: id }).name, star: p.genes[id] }));
		return white.concat(genes);
	}
	/** 一覧（既定で開く。★不明の行はいつも先頭に出す）。★の帯はいちばん長い名前のすぐ右にそろえる */
	function listPart(p, i) {
		const ro = readOnly(p, i);
		const rows = rowsOf(p);
		const nWhite = rows.filter((r) => r.kind === 'skills').length, nGene = rows.length - nWhite;
		const unk = rows.filter((r) => r.star < 0), ok = rows.filter((r) => !(r.star < 0));
		const unkWhite = unk.filter((r) => r.kind === 'skills').length;
		const row = (r) => '<div class="sk' + (r.star < 0 ? ' unk' : '') + '"><span class="nm"' + (r.kind === 'skills' ? ' data-sk="' + K.esc(r.id) + '"' : '') + '>' + K.esc(r.name) + '</span>' + starSeg(r.star, true, ro).replace('role="group"', 'role="group" data-row="' + i + '" data-kind="' + r.kind + '" data-id="' + K.esc(r.id) + '"') + '</div>';
		const head = '<div class="line"><span class="k">白</span><button class="linkbtn" type="button" data-act="toggle-sk" data-i="' + i + '" aria-expanded="' + !!p.open.sk + '">' + nWhite + '種' + (unkWhite ? '（★不明 ' + unkWhite + '）' : '') + '<span class="car" aria-hidden="true">' + (p.open.sk ? '▾' : '▸') + '</span></button><span class="k gk">遺伝子</span><span>' + nGene + '種</span></div>';
		return head + '<div class="skt">' + unk.map(row).join('') + (p.open.sk ? ok.map(row).join('') : '') + '</div>';
	}

	function render() {
		if (S.done) { renderDone(); return; }
		const y = window.scrollY; // タブや★を押しても位置が飛ばないように
		$('#body').innerHTML = topCard() + tabsCard();
		$('#body').querySelectorAll('[data-style]').forEach((b) => b.setAttribute('aria-pressed', S.styles.includes(b.dataset.style)));
		const n = activePersons().flatMap(issues).length;
		$('#needTop').hidden = !n; $('#needTop').textContent = '要確認 ' + n;
		bind();
		fitImages();
		window.scrollTo(0, y);
	}
	/** 結合画像を画面の高さに収める（js/stitch-fit.js）。PC は右の欄（上端が画面の上から 52px・高さ 100dvh−60px）に、スマホは「結合画像」の面に収める */
	function fitImages() {
		if (!window.UmaStitchFit) return;
		$('#body').querySelectorAll('.pimg img').forEach((img) => UmaStitchFit.attach(img, { avail: () => Math.max(0, window.innerHeight - (isPhone() ? 190 : 76)) }));
	}
	function bind() {
		const body = $('#body');
		const on = (sel, fn) => body.querySelectorAll(sel).forEach((b) => { b.onclick = () => { fn(b); render(); }; });
		on('[data-scope]', (b) => { S.scope = b.dataset.scope; });
		on('[data-owner]', (b) => { S.owner = b.dataset.owner; });
		on('[data-style]', (b) => { const v = b.dataset.style, k = S.styles.indexOf(v); if (k >= 0) S.styles.splice(k, 1); else S.styles.push(v); });
		on('[data-tab]', (b) => { S.tab = +b.dataset.tab; });
		on('[data-pane]', (b) => { S.pane = b.dataset.pane; });
		if ($('#setPick')) $('#setPick').onclick = openSetPicker;
		$('#regBtn').onclick = register;
		body.querySelectorAll('[data-zoom]').forEach((b) => { b.onclick = () => openImage(+b.dataset.zoom); });
		body.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => viewParent(b.dataset.view); });
		on('[data-cand]', (b) => { const p = S.persons[+b.dataset.i]; p.uma = K.UNIQ.get(b.dataset.cand) || null; refreshCands(p); });
		body.querySelectorAll('[data-umasel]').forEach((el) => { el.onchange = () => { const p = S.persons[+el.dataset.umasel]; p.uma = el.value || null; refreshCands(p); render(); }; });
		on('[data-act]', (b) => { const p = S.persons[+b.dataset.i], a = b.dataset.act;
			const openK = (k) => { p.open[k] = true; if (k !== 'green' && !p[k]) p[k] = [null, -1]; };
			const closeK = (k) => { p.open[k] = false; if (k !== 'green' && p[k] && !p[k][0]) p[k] = null; };
			if (a === 'toggle-sk') p.open.sk = !p.open.sk;
			else if (a.startsWith('toggle-')) { const k = a.slice(7); if (p.open[k]) closeK(k); else openK(k); }
			else if (a.startsWith('close-')) closeK(a.slice(6)); });
		const who = (el) => S.persons[+el.closest('[data-p]').dataset.p];
		on('[data-blue]', (b) => { const p = who(b); p.blue = [b.dataset.blue, p.blue ? p.blue[1] : -1]; });
		on('[data-red]', (b) => { const p = who(b); p.red = [b.dataset.red, p.red ? p.red[1] : -1]; });
		on('[data-bluestar] [data-star]', (b) => { const p = S.persons[+b.closest('[data-bluestar]').dataset.bluestar]; p.blue = [p.blue ? p.blue[0] : null, +b.dataset.star]; });
		on('[data-redstar] [data-star]', (b) => { const p = S.persons[+b.closest('[data-redstar]').dataset.redstar]; p.red = [p.red ? p.red[0] : null, +b.dataset.star]; });
		on('[data-gstar] [data-star]', (b) => { S.persons[+b.closest('[data-gstar]').dataset.gstar].greenStar = +b.dataset.star; });
		on('[data-row] [data-star]', (b) => { const g = b.closest('[data-row]'); S.persons[+g.dataset.row][g.dataset.kind][g.dataset.id] = +b.dataset.star; });
		on('[data-link]', (b) => { const p = S.persons[+b.dataset.i]; if (p.link === b.dataset.link) { p.link = null; p.linkMode = 'pick'; } else { p.link = b.dataset.link; p.linkMode = 'pick'; } });
		on('[data-nolink]', (b) => { const p = S.persons[+b.dataset.nolink]; p.link = null; p.linkMode = p.linkMode === 'none' ? 'pick' : 'none'; });
	}
	/* 結合画像を大きく見る（小窓） */
	function openImage(i) {
		const src = S.images[i]; if (!src) return;
		$('#sheetIn').innerHTML = '<h2 id="sheetTitle">' + K.esc(S.persons[i].role) + '<span class="sub">' + K.esc(K.fullName(S.persons[i].uma) || '') + '</span></h2><img class="bigimg" src="' + src + '" alt="" />' +
			'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>';
		$('#sheet').hidden = false; $('#scrim').hidden = false; $('#sheet').scrollTop = 0; $('#sheet').classList.add('imgsheet');
		$('#sheetIn [data-close]').onclick = closeSheet; $('#sheetIn [data-close]').focus({ preventScroll: true });
		if (window.UmaStitchFit) UmaStitchFit.attach($('#sheetIn .bigimg'), { avail: () => Math.max(0, window.innerHeight - 170) });
	}
	/* 登録済みの親のデータ（紐づけの候補の名前を押したとき） */
	function fzChips(q) {
		return '<span class="fz b' + (q.blue ? '' : ' none') + '" title="青因子">' + K.esc(K.blueText(q.blue)) + '</span><span class="fz r' + (q.red ? '' : ' none') + '" title="赤因子">' + K.esc(K.redText(q.red)) + '</span><span class="fz g' + (q.green == null ? ' none' : '') + '" title="緑因子">' + K.esc(K.uniqName(q.uma) || '固有') + ' ' + K.starText(q.green) + '</span>';
	}
	function viewParent(id) {
		const q = S.doc.parents.find((x) => x.id === id); if (!q) return;
		const ids = Object.keys(q.skills).sort((a, b) => K.skill(a).order - K.skill(b).order);
		const genes = Object.keys(q.genes || {}).map((g) => K.esc((K.GENES.get(g) || { name: g }).name.replace('の遺伝子', '')) + '★' + q.genes[g]).join('　') || 'なし';
		const sets = (q.sets || []).map((sid) => K.setName(K.findSet(S.doc, sid))).join('、') || 'なし';
		$('#sheetIn').innerHTML = '<h2 id="sheetTitle">' + K.esc(K.fullName(q.uma)) + '<span class="sub mono">' + K.esc(q.date + (S.doc.parents.filter((x) => x.date === q.date).length > 1 ? '-' + q.no : '')) + '</span>' + (q.owner === 'friend' ? '<span class="sub">フレンド</span>' : '') + '</h2>' +
			'<div class="row">' + fzChips(q) + '</div>' +
			'<dl class="kv"><dt>セット</dt><dd>' + K.esc(sets) + '</dd><dt>脚質</dt><dd>' + K.esc(((q.tags && q.tags.style) || []).map((s) => K.STYLE[s]).join('・') || 'なし') + '</dd><dt>遺伝子</dt><dd>' + genes + '</dd><dt>白</dt><dd>' + ids.length + '種</dd></dl>' +
			'<div class="sklist">' + ids.map((sid) => '<div class="sk"><span class="nm" data-sk="' + K.esc(sid) + '">' + K.esc(K.skill(sid).name) + '</span><span class="sc mono">' + K.starText(q.skills[sid]) + '</span></div>').join('') + '</div>' +
			'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>';
		$('#sheet').hidden = false; $('#scrim').hidden = false; $('#sheet').scrollTop = 0;
		$('#sheetIn [data-close]').onclick = closeSheet; $('#sheetIn [data-close]').focus({ preventScroll: true });
	}
	/* 送り先のレース/周回セット（UmaStar の「レース」の欄と同じ形の一覧。終了レースのカテゴリへは登録の画面から送らない） */
	function openSetPicker() {
		$('#sheetIn').innerHTML = '<h2 id="sheetTitle">レース/周回セット</h2>' + K.setListHtml(S.doc, S.setKey, { noArc: true }) + '<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>';
		$('#sheet').hidden = false; $('#scrim').hidden = false;
		const c = $('#sheetIn .rlist input:checked'); if (c) c.focus({ preventScroll: true });
		$('#sheetIn').querySelectorAll('input[name="setpick"]').forEach((el) => { el.onchange = () => { S.setKey = el.value; closeSheet(); render(); }; });
		$('#sheetIn [data-close]').onclick = closeSheet;
	}
	function closeSheet() { $('#sheet').hidden = true; $('#scrim').hidden = true; $('#sheet').classList.remove('imgsheet'); }
	$('#scrim').onclick = closeSheet; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

	/* ---------- 右上のツール切り替えとライト／ダーク（Deck の本体と同じ形。この画面は Deck の本体ではないので「Deck (αテスト)」も押して移れる行にする） ---------- */
	$('#toolBtn').onclick = () => {
		$('#sheetIn').innerHTML = '<h2 id="sheetTitle">ツール切り替え</h2><div class="list"><a href="special.html" data-tool><span>UmaStar OCR</span></a><a href="exam.html" data-tool><span>UmaExam</span></a><a href="deck-alpha.html" data-tool><span>Deck</span></a></div>' +
			'<div class="acts"><button class="btn" type="button" data-close>閉じる</button></div>';
		$('#sheet').hidden = false; $('#scrim').hidden = false; $('#sheet').scrollTop = 0;
		$('#sheetIn [data-close]').onclick = closeSheet; $('#sheetIn [data-close]').focus({ preventScroll: true });
	};
	// ライト／ダークは、ほかのツールと同じ設定（js/theme.js）。アイコンは利用者の選択（自動／ライト／ダーク）を示す
	function syncThemeBtn() {
		const st = window.UmaTheme && window.UmaTheme.get ? window.UmaTheme.get() : document.documentElement.getAttribute('data-theme');
		$('#themeBtn').setAttribute('data-theme-state', st === 'light' || st === 'dark' ? st : 'auto');
	}
	$('#themeBtn').onclick = () => { window.UmaTheme.set(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); syncThemeBtn(); };
	new MutationObserver(syncThemeBtn).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); // ほかのタブでの切り替え・OS の設定の変化
	syncThemeBtn();

	/* ---------- 登録 ---------- */
	let busy = false;
	async function register() {
		const main = S.persons[0];
		if (busy || (!main.uma && !main.link)) return;
		busy = true;
		try {
			// 書く直前に保存の最新を読み直す（この画面を開いたあとに、ほかのタブで変えた分を消さない）
			const fresh = await U.loadDoc();
			S.doc = fresh.doc; S.settings = fresh.settings;
			S.persons.forEach((p) => { if (p.link && !S.doc.parents.some((x) => x.id === p.link)) { p.link = null; p.linkMode = null; refreshCands(p); } });
			const d = await U.apply({ doc: S.doc, settings: S.settings, ocr: S.ocr, scope: S.scope, setKey: S.setKey, styles: S.styles, owner: S.owner, persons: S.persons });
			try { localStorage.removeItem(INBOX); } catch (e) { /* 消せなくても登録は済んでいる */ }
			dropImages();
			S.done = d;
			render();
		} catch (e) { toast('保存できませんでした'); }
		finally { busy = false; }
	}
	/** 登録できたら、この送りの結合画像を消す（別の IndexedDB の記録と、この画面の object URL） */
	function dropImages() {
		if (IMG) IMG.remove(S.ocr.persons.map((o) => o.img && o.img.slot));
		S.images.forEach((u) => { if (u) URL.revokeObjectURL(u); });
		S.images = S.persons.map(() => null);
	}
	function renderDone() {
		const d = S.done; const dup = S.doc.parents.filter((x) => x.date === d.date).length;
		$('#body').innerHTML = '<section class="card"><div class="okbox">登録しました：<b>' + K.esc(K.fullName(d.parent.uma)) + '</b>　' + d.date + (dup > 1 ? '-' + d.no : '') + (d.gp ? '　祖' + d.gp + '人' : '') + '<br>' + K.esc(K.setName(d.set)) + '</div>' +
			'<div class="row"><a class="btn pri" href="deck-alpha.html" style="flex:1">Deck を開く</a></div></section>';
		$('#needTop').hidden = true;
	}
	let toastT; function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2200); }

	init();
})();
