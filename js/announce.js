/* ============================================================
 * お知らせ（告知）の定義と、小窓の中身を作る部品
 * ------------------------------------------------------------
 * exam.html（UmaExam OCR）と special.html（UmaStar OCR）が読む。**文面・画像のパス・告知の番号（ID）・日付は、
 * すべてこのファイルの ANNOUNCE に書く**（後から文面を直すときは、ここだけを直す）。
 *
 * 出し方:
 *   ・各ページの #ui-notice の小窓に、中身だけ差し替えて出す（✕・OK・背景・Esc のどれで閉じても既読）
 *   ・既読の印は、ページごと・告知ごとのキー（uma-exam-edition-notice など）に「告知のID」を値として書く（ID を変えれば、もう一度出せる）
 *   ・小窓は1回の読み込みで1枚だけ。ほかの告知は、小窓の ‹ n / N › でめくる
 *   ・画像を載せられる（img/ の日付つきの名前。alt つき）
 *   ・URL に ?notice=force を付けると、既読でも出す（このときは既読を書かない。文面の確認用）
 *   ・ツール切替のメニューの「お知らせ」から、いつでも読み直せる
 *
 * このファイルは DOM を作るだけで、保存や開閉の処理は持たない（各ページの openUiNotice / closeUiNotice が持つ）。
 * 公開するグローバルは UmaAnnounce の1つだけ。
 * ============================================================ */
const ANNOUNCE_JS_VERSION = '2027-01-03c';

(function () {
	'use strict';

	/* ---------- 告知の定義（ここだけを直せば、両方のツールの文面・画像が変わる） ---------- */
	const ANNOUNCE = {
		id: '2026-10-11-exam-2nd-edition',  // 告知の番号。既読の印の値。べつの告知を出すときは変える
		date: '2026-10-11',
		label: 'お知らせ',                 // 小窓の読み上げの名前（見出しの文字は出さない）
		pages: ['exam'],                   // どのページに出すか（'exam'＝exam.html・'special'＝special.html）
		sections: [
			{
				heading: 'UmaExam OCR',
				lead: '新機能「効率を指定」モードを追加し、全体の文面も見直しました。',
				lines: [
					'評価点÷SPの「効率」で対象スキルを区別します。',
					'蹄鉄をドラッグして区間を調整、バーをタップすると区間が対象から外れます。',
					'結合画像には、検出数と、★の数に応じて補正された合計評価点が入ります。',
				],
				images: [
					{ src: 'img/announce-eff-bar-2026-10-11.png', alt: '「効率を指定」の画面の一部。バーの上の値（最小・境目・最大）と、4つの区間に分けたバー、その下に並ぶ4つの蹄鉄とリセットのボタン' },
					{ src: 'img/announce-eff-summary-2026-10-11.png', alt: '3人分の結合画像の帯の部分。人ごとの検出数、区間ごとの検出数、合計評価点/合計SPと合計評価点（★補正）' },
				],
			},
		],
	};

	/* ---------- 結合画像のリニューアルのお知らせ（UmaStar だけ） ----------
	 * 形は ANNOUNCE と同じ（中身は fill が作る）。ANNOUNCE と違い、節の見出しは隠さない（小窓の最初の行）。
	 * 画像は結合画像の全体を半分に縮めたもの。画像の代わりの説明文は付けない（alt=""）。
	 * 既読の印は special の uma-special-stitch-notice に id を書く。 */
	const STITCH = {
		id: '2026-11-01-stitch-renewal',
		date: '2026-11-01',
		label: 'お知らせ',
		pages: ['special'],
		sections: [
			{
				heading: '結合画像のリニューアル',
				lead: '1枚の結合画像で、編成と因子をまとめて見られるようになりました。',
				lines: [],
				images: [
					{ src: 'img/announce-stitch-2026-11-01.png', alt: '' },
				],
			},
		],
	};
	const STITCH_TITLE_ID = 'ui-notice-title-stitch';

	/* ---------- 動画で取り込みのお知らせ（UmaStar と UmaExam に1件ずつ） ----------
	 * 形は STITCH と同じ（中身は fill が作る。節の見出しは隠さない＝小窓の最初の行）。文面はおいもさんの原文のまま（ページごと）。
	 * 箇条（lines）の「・」は .announce-lines li::before が付ける（文字には入れない）。tail は箇条の後ろの1文（UmaStar だけ）。
	 * 画像はページごとに1枚（横 1100px）。画像の代わりの説明文は付けない（alt=""）。
	 * 既読の印は uma-special-video-notice／uma-exam-video-notice に id を書く（両ページで同じ id）。 */
	const VIDEO_ID = '2026-11-12-video-beta';
	const VIDEO_HEADING = '動画で取り込み';
	const VIDEO_LEAD = '動画から画像の結合と OCR ができるようになりました。';
	const VIDEO_LINES = [
		'録画済みの動画を選ぶと画像の結合が始まります。',
		'PC では、ゲームのウィンドウから直接取り込めます。',
		'DMM版の横画面にも対応しました。',
		'質と処理時間を改善中です。',
	];
	const VIDEO = {
		special: {
			id: VIDEO_ID,
			date: '2026-11-12',
			label: 'お知らせ',
			pages: ['special'],
			sections: [
				{
					heading: VIDEO_HEADING,
					lead: VIDEO_LEAD,
					lines: VIDEO_LINES,
					tail: 'レース欄に「レース指定なし／本育成編成なし」を追加しました。',
					images: [
						{ src: 'img/announce-video-star-2026-11-12.png', alt: '' },
					],
				},
			],
		},
		exam: {
			id: VIDEO_ID,
			date: '2026-11-12',
			label: 'お知らせ',
			pages: ['exam'],
			sections: [
				{
					heading: VIDEO_HEADING,
					lead: VIDEO_LEAD,
					lines: VIDEO_LINES,
					images: [
						{ src: 'img/announce-video-exam-2026-11-12.png', alt: '' },
					],
				},
			],
		},
	};
	const VIDEO_TITLE_ID = 'ui-notice-title-video';

	/* ---------- 「因子選択」の取り込みのお知らせ（ページごとに、タブの番号・印の文・画像が違う） ----------
	 * 形は VIDEO と同じ（中身は fill が作る）。画像は結合画像の上の部分を縮めたもの（alt=""）。
	 * 既読の印は uma-special-fsel-notice／uma-exam-fsel-notice に id を書く。 */
	const fselNotice = function (page, tab, mark, img) {
		return {
			id: '2026-12-27-factor-select', date: '2026-12-27', label: 'お知らせ', pages: [page],
			sections: [
				{
					heading: '「因子選択」の取り込み',
					lead: '育成完了後の「因子選択」の動画や画像から、選択肢を横に並べた1枚の画像を作れるようになりました。',
					lines: [
						tab + 'の「因子選択」のタブで動画か画像を選びます。PC では、ゲームのウィンドウから直接取り込めます。',
						'列の名前のボタンで、見比べる列だけを残せます。',
						mark,
					],
					images: [{ src: img, alt: '' }],
				},
			],
		};
	};
	const FSEL = {
		special: fselNotice('special', '③', '②で選んだスキルに枠が付きます。', 'img/announce-fsel-2026-12-27.png'),
		exam: fselNotice('exam', '②', '「印」を選ぶと、対象スキルに印が付きます。', 'img/announce-fsel-exam-2026-12-27.png'),
	};
	const FSEL_TITLE_ID = 'ui-notice-title-fsel';

	/* ---------- PC の新しい画面（β）のお知らせ（両ツールで同じ文・既読も共通） ----------
	 * **題・本文・ボタンの字は、ここだけを直す。** 仮の文のあいだは draft: true を足す（公開するときの検査が、残っていれば止める）。
	 * 新しい画面の入口（<meta name="uma-pc-ui">）が off のときと、on（新しいサイト。はじめから新しい画面で、切り替えの名前は「旧画面」）のときは、履歴にも自動でも出さない。
	 * 既読の印は、両ツール共通の uma-newui-notice に id を書く（片方で読めば、もう片方では出ない）。 */
	const NEWUI = {
		id: '2027-01-01-pc-new-ui',
		date: '2027-01-01',
		label: 'お知らせ',
		pages: ['exam', 'special'],
		ok: '閉じる',
		sections: [
			{
				heading: '新しい画面（β）のご案内',
				lead: 'PC向けに新しい画面のβ版を公開しました。PC右上の「新しい画面 β」で切り替えでき、データも同じです。',
				lines: [],
				tail: 'スマホ版は、今の画面の改良を進めています。',
				images: [
					{ page: 'special', src: 'img/announce-pc-ui-star-2027-01-01.png', w: 1140, h: 360, alt: 'PC版の画面の右上にある「新しい画面 β」の切り替え（PC版のみ表示）' },
					{ page: 'exam', src: 'img/announce-pc-ui-exam-2027-01-01.png', w: 1140, h: 360, alt: 'PC版の画面の右上にある「新しい画面 β」の切り替え（PC版のみ表示）' },
				],
			},
		],
	};
	const NEWUI_TITLE_ID = 'ui-notice-title-newui';
	const newuiMeta = document.querySelector('meta[name="uma-pc-ui"]');
	const NEWUI_ON = !!newuiMeta && newuiMeta.content !== 'off' && newuiMeta.content !== 'on';

	/* ---------- UmaSheet（β版）の公開のお知らせ（大きめの小窓。両ツールで同じ・既読も共通） ----------
	 * **文は SHEET.items だけを直す。** 1項目＝1件のデータ（key・heading・lead・画1枚・リンク）。並びも items の順。
	 * あとで普通の大きさに分けるときは、items の1件を NEWUI と同じ形の1件のお知らせへ移す（heading・lead・img の名前は同じ）。
	 * on … 案内を出すまで false（自動でも履歴でも出さず、既読も書かない。画も読まない）。新しいサイトは share-server/build-site.mjs が GUIDE=1 のときに true にする。
	 * old / new … 今のサイト（GitHub Pages）と新しいサイト（UmaSheet）で違う所。共有コードのサーバーの場所（UMA_SHARE_API）が入っていれば新しいサイト。
	 * 画は scripts/sheet-notice-shots.mjs が本物の画面から撮る（明るい画面と暗い画面の2枚。見ている方だけを、開いたときに読む）。
	 * 既読の印は uma-sheet-launch-notice（旧サイトの Deck の小さい知らせとも共通）。id を変えると、もう一度出る。 */
	const SHEET = {
		on: false, // SHEET_ON
		id: '2027-01-03-umasheet',
		date: '2027-01-03',
		label: 'お知らせ',
		pages: ['exam', 'special'],
		ok: '閉じる',
		items: [
			{
				key: 'launch',
				heading: '新サイト（UmaSheet）を公開しました',
				old: {
					lead: 'UmaStar・UmaExam・Deck をまとめたβ版です。旧サイト（このサイト）もそのまま使えます。',
					link: { text: '新サイトを開く', href: 'https://umasheet.oimo3841.workers.dev/', show: 'umasheet.oimo3841.workers.dev' },
				},
				new: { lead: 'UmaStar・UmaExam・Deck をまとめたβ版です。' },
			},
			{
				key: 'screen',
				heading: 'PC の新しい画面',
				old: { lead: 'コース・編成・スキルを1画面で見られます。新サイトの PC では、はじめからこの画面が開きます。' },
				new: { lead: 'コース・編成・スキルを1画面で見られます。右上の「旧画面」を押すと以前の画面に切り替わります。' },
				img: { name: 'screen', w: 780, h: 496, alt: '新しい画面の UmaStar。合計Pt、育成ウマ娘、コース図、スキルの一覧が1画面に並んでいる' },
			},
			{
				key: 'share',
				heading: '共有コード',
				old: { only: '新サイト限定' },
				lead: '親と祖2人の因子を8文字のコードで共有できます。受け取ったコードは Deck に追加できます。',
				img: { name: 'share', w: 780, h: 496, alt: 'Deck の「親を追加」。入れた8文字のコードと、その中身の親と祖の因子' },
			},
			{
				key: 'support',
				heading: 'オススメサポ',
				lead: '本育成用と因子周回用のサポカが6枚ずつ表示されます。',
				img: { name: 'support', w: 780, h: 496, alt: 'オススメサポの欄。サポカの種類ごとの枚数の指定と、選ばれたサポカの一覧' },
			},
			{
				key: 'move',
				heading: '旧サイトからの引き継ぎ',
				lead: '旧サイトの親・セット・設定を新サイトにコピーできます。同じブラウザで開いてください。画像はコピーされません。',
				img: { name: 'move', w: 780, h: 278, alt: '引き継ぎが済んだ画面。Deck の親12人と UmaStar のセット3件' },
				old: { link: { text: '引き継ぎページへ', href: 'hikitsugi.html' } },
				new: { link: { text: '引き継ぎページへ', href: 'move.html' } },
			},
		],
	};
	const SHEET_IMG = function (name, theme) { return 'img/announce-sheet-' + name + '-' + theme + '-2027-01-03.webp'; };
	const SHEET_TITLE_ID = 'ui-notice-title-sheet';
	/* 大きめの小窓の見た目。中身と一緒に置くので、今の画面でも新しい PC版（囲いの中）でも同じ形になる。色は置いた画面のもの。
	 * 幅 900px から横3列。それより狭いときは縦に1列で、画の下を切って低くする */
	const SHEET_CSS = [
		':is(#ui-notice, .pc > #pop)[data-notice="sheet"][data-show="notice"] { --sn-line: var(--color-line, var(--uma-border-strong)); --sn-ink: var(--color-ink, var(--uma-text-heading)); --sn-sub: var(--color-subink, var(--uma-text-muted)); }',
		'#ui-notice[data-notice="sheet"][data-show="notice"] { background-color: #fbf9f1; background-image: linear-gradient(rgba(70, 62, 46, .08) 1px, transparent 1px), linear-gradient(90deg, rgba(70, 62, 46, .08) 1px, transparent 1px); background-size: 10px 10px; }',
		'[data-theme="dark"] #ui-notice[data-notice="sheet"][data-show="notice"] { background-color: #171b18; background-image: linear-gradient(rgba(200, 230, 210, .07) 1px, transparent 1px), linear-gradient(90deg, rgba(200, 230, 210, .07) 1px, transparent 1px); }',
		'#ui-notice[data-notice="sheet"][data-show="notice"] .notice-tabs { background: transparent; }',
		'.sn { display: grid; gap: 18px; text-align: left; color: var(--sn-ink); }',
		'.sn-i { display: flex; flex-direction: column; gap: 6px; min-width: 0; }',
		'.sn-i h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin: 0; font-size: 15px; line-height: 1.4; font-weight: 700; color: var(--sn-ink); letter-spacing: 0; }',
		'.sn-i[data-key="launch"] h3 { font-size: 18px; }',
		'@media (max-width: 380px) { .sn-i[data-key="launch"] h3 { font-size: 16px; } }', // 幅360 で最後の1文字だけが次の行に落ちないように
		'.sn-only { padding: 0 5px; border: 1px solid currentColor; border-radius: 3px; font-size: 11px; line-height: 16px; white-space: nowrap; }',
		'.sn-i p { margin: 0; font-size: 13px; line-height: 1.6; color: var(--sn-ink); text-wrap: pretty; }',
		'.sn-i img { display: block; width: 100%; height: auto; box-sizing: border-box; border: 1px solid var(--sn-line); object-fit: cover; object-position: left top; }',
		'.sn-go { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 0 18px; border: 1px solid var(--sn-ink); color: var(--sn-ink); font-size: 14px; font-weight: 700; text-decoration: none; white-space: nowrap; }',
		'.sn-go:hover { text-decoration: underline; }',
		'.sn-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }',
		'.sn-url { font-size: 12px; color: var(--sn-sub); overflow-wrap: anywhere; }',
		'@media (max-width: 899px) { .sn-i:not([data-key="move"]) img { aspect-ratio: 2.6; } .sn-go { flex: 1 1 auto; min-height: 44px; } }',
		'@media (min-width: 900px) {',
		'	#ui-notice[data-notice="sheet"][data-show="notice"] { width: min(94vw, 980px); max-height: 94vh; }',
		'	.pc > #pop[data-notice="sheet"][data-show="notice"] { width: min(980px, calc(calc(100vw / var(--z, 1)) - 48px)); max-height: calc(calc(100vh / var(--z, 1)) - 40px); }',
		'	[data-notice="sheet"][data-show="notice"] .notice-body { padding-top: 12px; padding-bottom: 12px; }',
		'	[data-notice="sheet"][data-show="notice"] .notice-foot { display: flex; flex-direction: row; align-items: center; justify-content: flex-end; gap: 16px; }',
		'	[data-notice="sheet"][data-show="notice"] .notice-foot > button { width: auto; min-width: 180px; }',
		'	[data-notice="sheet"][data-show="notice"] .notice-pager { margin: 0; }',
		'	.sn { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 18px; }',
		'	.sn-i[data-key="launch"] { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 18px; }',
		'	.sn-i[data-key="launch"] p { grid-column: 1; }',
		'	.sn-i[data-key="launch"] .sn-row { grid-column: 2; grid-row: 1 / span 2; flex-direction: column; align-items: stretch; gap: 2px; text-align: center; }',
		'	.sn-i[data-key="move"] { grid-column: 1 / -1; display: grid; grid-template-columns: calc((100% - 36px) / 3) minmax(0, 1fr) auto; grid-template-rows: auto auto; align-content: center; gap: 2px 18px; padding-top: 14px; border-top: 1px solid var(--sn-line); }',
		'	.sn-i[data-key="move"] img { grid-row: 1 / span 2; }',
		'	.sn-i[data-key="move"] h3 { align-self: end; }',
		'	.sn-i[data-key="move"] p { grid-column: 2; }',
		'	.sn-i[data-key="move"] .sn-row { grid-column: 3; grid-row: 1 / span 2; }',
		'	.sn-i:not([data-key="move"]) img { order: -1; }',
		'	.sn-i[data-key="move"] img { order: -1; }',
		'}',
	].join('\n');

	/** 大きめのお知らせの中身を root の中に作る（何度呼んでも同じ） */
	function fillSheet(root) {
		ensureStyle();
		const side = window.UMA_SHARE_API ? 'new' : 'old', theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
		root.textContent = '';
		root.appendChild(el('style', '', SHEET_CSS));
		const h = el('h2', 'announce-sr', SHEET.label);
		h.id = SHEET_TITLE_ID;
		root.appendChild(h);
		const grid = root.appendChild(el('div', 'sn'));
		SHEET.items.forEach(function (base) {
			const it = Object.assign({}, base, base[side]);
			const s = grid.appendChild(el('section', 'sn-i'));
			s.dataset.key = it.key;
			const t = s.appendChild(el('h3', '', it.heading));
			if (it.only) t.appendChild(el('span', 'sn-only', it.only));
			s.appendChild(el('p', '', it.lead));
			if (it.img) {
				const img = document.createElement('img');
				img.width = it.img.w; img.height = it.img.h;
				img.alt = it.img.alt;
				img.decoding = 'async';
				img.src = SHEET_IMG(it.img.name, theme);
				s.appendChild(img);
			}
			if (it.link) {
				const row = s.appendChild(el('div', 'sn-row')), a = row.appendChild(el('a', 'sn-go', it.link.text));
				a.href = it.link.href;
				if (side === 'old') { a.target = '_blank'; a.rel = 'noopener'; }
				if (it.link.show) row.appendChild(el('span', 'sn-url', it.link.show));
			}
		});
	}
	/* リンクを押したら、読んだものとして小窓を閉じる（戻ってきたときに、もう一度出さない）。新しい PC版の小窓は写しなので、ページ全体で受ける */
	document.addEventListener('click', function (e) {
		if (!e.composedPath().some(function (n) { return n.classList && n.classList.contains('sn-go'); })) return;
		if (document.documentElement.getAttribute('data-ui') === 'pc' && window.UmaPc && window.UmaPc.shell) window.UmaPc.shell.closePop();
		else if (typeof closeUiNotice === 'function') closeUiNotice();
	});

	/* ---------- 新シナリオへの未対応の知らせ ----------
	 * 新シナリオを含むゲームの更新に、ツールが対応するまでの断り。いまは対応が済んでいるので on は false（出さない。履歴からも外れる）。
	 * 既読の印は edition とは別のキー（uma-exam-scenario-notice / uma-special-scenario-notice）に ID を書く（ID は文面を差し替えても変えない）。 */
	const SCENARIO_PENDING = {
		on: false,
		id: 'scenario-pending-20261024',
		pages: ['exam', 'special'],
		heading: '新シナリオへの対応',
		lines: {
			special: [
				'［いとどめでたき、まつりかな］吾妻・［Time of Departure］マヤノトップガン・［陣風の花紺青］ダイワスカーレットのイベントのスキルは、一部が未対応です。',
				'駿大祭シナリオのイベントのスキルは、未対応です。',
			],
			exam: [
				'［いとどめでたき、まつりかな］吾妻・［Time of Departure］マヤノトップガン・［陣風の花紺青］ダイワスカーレットのイベントのスキルは、一部が未対応です。',
			],
		},
	};
	const SCENARIO_TITLE_ID = 'ui-notice-title-scenario';

	/* ---------- お知らせの履歴（日付つき。各ツールで新しい3件を見られる） ----------
	 * 並びは新しい順（同じ日付は、この並び）。date は、そのお知らせを入れた commit の日付（日本時間）。
	 * pages＝どのツールに出すか。scenario は SCENARIO_PENDING.on が false なら履歴から外れる（edition は ANNOUNCE.pages に従う）。
	 * 本文は、どれもこのファイルが作る。
	 * sheet・newui・fsel・video の行は1行で書く（検査が、この行だけを外した状態を作るため）。 */
	const HISTORY_MAX = 3;
	const NOTICE_LIST = [
		{ kind: 'sheet', date: '2027/01/03', pages: ['exam', 'special'], commit: 'T669' },
		{ kind: 'newui', date: '2027/01/01', pages: ['exam', 'special'], commit: 'T444' },
		{ kind: 'fsel', date: '2026/12/27', pages: ['exam', 'special'], commit: 'T359' },
		{ kind: 'video', date: '2026/11/12', pages: ['exam', 'special'], commit: 'T182' },
		{ kind: 'stitch', date: '2026/11/01', pages: ['special'], commit: 'T55' },
		{ kind: 'scenario', date: '2026/10/24', pages: ['exam', 'special'], commit: '054dbee' },
		{ kind: 'edition', date: '2026/10/11', pages: ['exam'], commit: '05540a0' },
	];
	const TOOL_NAME = { exam: 'UmaExam OCR', special: 'UmaStar OCR' };

	/** そのツールの履歴（新しい順・最大3件）。 [{ kind, date }] */
	function history(page) {
		return NOTICE_LIST.filter(function (n) {
			if (n.pages.indexOf(page) === -1) return false;
			if (n.kind === 'sheet') return SHEET.on;
			if (n.kind === 'newui') return NEWUI_ON;
			if (n.kind === 'scenario') return !!SCENARIO_PENDING.on;
			if (n.kind === 'edition') return isFor(page);
			return true;
		}).slice(0, HISTORY_MAX).map(function (n) { return { kind: n.kind, date: n.date }; });
	}

	/* ---------- 自動で開くかどうか ----------
	 * 日付は「読み込みのときに自動で開くか」だけに使う。‹ n / N › でめくれる件数は、自動で開いたときもメニューから開いたときも同じ（history の3件）。
	 * お知らせの日（NOTICE_LIST の date・日本時間）を0日目として、AUTO_OPEN_DAYS 日目まで自動で出す。
	 * 履歴の3件のうち、その範囲の中で未読のものがあれば、最新の1件で開く（履歴は新しい順なので、最新の1件も範囲の中）。
	 * sheet と newui は2つのツールで既読が共通なので、もう片方のツールで読んであれば、無いものとして残りで決める（同じお知らせを繰り返さない）。
	 * 未読が範囲の外（古いもの）しか無ければ、自動では何も出さない（既読も書かない＝開いていないので）。
	 * ?notice=force は日付に関係なく最新の1件から開く（文面の確認用）。 */
	const AUTO_OPEN_DAYS = 30;
	const DAY_MS = 86400000;

	/** 日本時間の日付の通し番号（1970-01-01 を 0）。時刻の端数・夏時間が入らないよう、日付だけで数える */
	function jstDayNumber(ms) {
		return Math.floor((ms + 9 * 3600000) / DAY_MS);
	}

	/** お知らせの日（'YYYY/MM/DD'）から今日（日本時間）までの日数。お知らせの日が0。読めない日付は null */
	function noticeAgeDays(date, nowMs) {
		const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(String(date || ''));
		if (!m) return null;
		const day = Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
		return jstDayNumber(nowMs === undefined ? Date.now() : nowMs) - day;
	}

	/** そのお知らせが、自動で出す範囲（0日目〜AUTO_OPEN_DAYS 日目）か。未来の日付も範囲に入れる */
	function isFresh(date, nowMs) {
		const age = noticeAgeDays(date, nowMs);
		return age !== null && age <= AUTO_OPEN_DAYS;
	}

	/** 読み込みのときに自動で開くお知らせの種類（無ければ null）。seen(kind) は各ページの既読の読み方 */
	function autoOpenKind(page, seen) {
		const hist = history(page);
		if (!hist.length) return null;
		if (isForced()) return hist[0].kind;
		const now = Date.now();
		const rest = hist.filter(function (h) { return (h.kind !== 'sheet' && h.kind !== 'newui') || !seen(h.kind); });
		return rest.some(function (h) { return isFresh(h.date, now) && !seen(h.kind); }) ? rest[0].kind : null;
	}

	/** そのツールの全お知らせの種類（履歴の外のものも含む。閉じたときに既読にする範囲）。まだ出していない sheet は入れない（出す前に既読になると、出した日に開かない） */
	function allKinds(page) {
		return NOTICE_LIST.filter(function (n) { return n.pages.indexOf(page) !== -1 && (n.kind !== 'sheet' || SHEET.on); }).map(function (n) { return n.kind; });
	}

	/** 小窓の上のツール名の右の日付と、本文と OK の間の ‹ n / N › の部品。dialog の中に、1回だけ作る（作り直さない） */
	function ensureChrome(dialog) {
		ensureStyle();
		let head = dialog.querySelector('.notice-head');
		if (head) return head.parentNode;
		const body = dialog.querySelector('.notice-body');
		const foot = dialog.querySelector('.notice-foot');
		head = el('div', 'notice-head');
		head.appendChild(el('span', 'notice-head-tool'));
		head.appendChild(el('span', 'notice-head-date'));
		body.insertBefore(head, body.firstChild);
		const pager = el('div', 'notice-pager');
		pager.setAttribute('role', 'group');
		pager.setAttribute('aria-label', 'お知らせの切り替え');
		const prev = el('button', 'notice-pager-btn', '‹');
		prev.type = 'button';
		prev.setAttribute('data-notice-nav', 'newer');
		prev.setAttribute('aria-label', '新しいお知らせ');
		const count = el('span', 'notice-pager-count');
		count.setAttribute('aria-live', 'polite');
		const next = el('button', 'notice-pager-btn', '›');
		next.type = 'button';
		next.setAttribute('data-notice-nav', 'older');
		next.setAttribute('aria-label', '古いお知らせ');
		pager.appendChild(prev); pager.appendChild(count); pager.appendChild(next);
		foot.insertBefore(pager, foot.firstChild);
		return dialog;
	}

	/** ツール名・日付・ n / N ・端のボタンを、いま出している告知（hist の中の位置 index）に合わせる。hist の外の告知（index が -1）では部品を隠す */
	function decorate(dialog, page, kind, hist) {
		ensureChrome(dialog);
		const index = hist.map(function (h) { return h.kind; }).indexOf(kind);
		const entry = NOTICE_LIST.filter(function (n) { return n.kind === kind && n.pages.indexOf(page) !== -1; })[0];
		dialog.dataset.notice = kind;   // 大きめに出す種類（sheet）を CSS が見分ける
		dialog.querySelector('.notice-head-tool').textContent = TOOL_NAME[page] || '';
		dialog.querySelector('.notice-head-date').textContent = entry ? entry.date : '';
		const ok = dialog.querySelector('.notice-foot > button');
		if (ok) ok.textContent = kind === 'sheet' ? SHEET.ok : kind === 'newui' ? NEWUI.ok : 'OK';
		const pager = dialog.querySelector('.notice-pager');
		pager.hidden = index === -1 || hist.length < 2;
		dialog.querySelector('.notice-pager-count').textContent = (index + 1) + ' / ' + hist.length;
		// 端では、その向きのボタンを見えなくする（場所は残す＝並びがずれない。押せない見た目のボタンを避ける）
		dialog.querySelector('[data-notice-nav="newer"]').style.visibility = index > 0 ? 'visible' : 'hidden';
		dialog.querySelector('[data-notice-nav="older"]').style.visibility = index !== -1 && index < hist.length - 1 ? 'visible' : 'hidden';
		return index;
	}

	// 見出しの id（小窓の読み上げの名前に使う）
	const TITLE_ID = 'ui-notice-title-edition';

	let styled = false;
	function ensureStyle() {
		if (styled || typeof document === 'undefined') return;
		styled = true;
		const css = [
			'.announce-sec { margin-top: var(--uma-sp-4); text-align: left; }',
			'.announce-sec:first-of-type { margin-top: 0; }',
			// 読み上げだけの見出し（見えない）
			'.announce-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }',
			'.announce-h { margin: 0 0 var(--uma-sp-1); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 700; color: var(--uma-text-heading); }',
			'.announce-lead { margin: 0; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-md); color: var(--uma-text-heading); }',
			'.announce-lines { margin: var(--uma-sp-1-5) 0 0; padding: 0; list-style: none; }',
			'.announce-lines li { margin: 0; padding-left: 1em; text-indent: -1em; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-md); color: var(--uma-text-muted); }',
			'.announce-lines li::before { content: "・"; }',
			'.announce-tail { margin-top: var(--uma-sp-1-5); }',
			// 画像は、ライトの見た目で作ってある（ダークでも違和感なく見えるよう、暗い面の上に縁取りをつける）
			'.announce-fig { margin: var(--uma-sp-2) 0 0; }',
			// 小窓の上のツール名と日付・本文と OK の間の ‹ n / N ›
			'.notice-head { display: flex; align-items: baseline; gap: var(--uma-sp-2); margin: 0 0 var(--uma-sp-3); padding-right: 2.5rem; text-align: left; }',
			'.notice-head-tool { font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 700; color: var(--uma-text-heading); }',
			'.notice-head-date { font-size: 11px; line-height: var(--uma-lh-sm); color: var(--uma-text-muted); font-variant-numeric: tabular-nums; }',
			'.notice-pager { display: flex; align-items: center; justify-content: center; gap: var(--uma-sp-2); margin: 0 0 var(--uma-sp-2); }',
			'.notice-pager[hidden] { display: none; }',
			'.notice-pager-count { min-width: 3.5em; text-align: center; font-size: var(--uma-fs-sm); color: var(--uma-text-muted); font-variant-numeric: tabular-nums; }',
			'.notice-pager-btn { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 36px; padding: 0; border: 0; border-radius: var(--uma-r-md); background: transparent; color: var(--uma-text-heading); font-size: 22px; line-height: 1; cursor: pointer; }',
			'.notice-pager-btn:hover { background: var(--uma-border); }',
			// 2nd Edition の本文の最初の見出し（ツール名）は、小窓の上のツール名と重なるので見せない（読み上げの名前は残る）
			'#ui-notice-body-edition .announce-sec > .announce-h:first-child { display: none; }',
			'.announce-fig img { display: block; width: 100%; height: auto; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: #fff; }',
		].join('\n');
		const el = document.createElement('style');
		el.id = 'announce-style';
		el.textContent = css;
		document.head.appendChild(el);
	}

	function el(tag, cls, text) {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text !== undefined) e.textContent = text;
		return e;
	}

	/** 小窓の中身（読み上げの見出し・各節）を root の中に作る。何度呼んでも同じ（作り直す）。
	 *  def＝お知らせの定義（ANNOUNCE と同じ形。省くと ANNOUNCE）・titleId＝読み上げの見出しの id（省くと TITLE_ID）。
	 *  page＝いまのツール（page の付いた画像は、そのツールでだけ出す）。 */
	function fill(root, def, titleId, page) {
		def = def || ANNOUNCE;
		ensureStyle();
		root.textContent = '';
		// 見出しとアイコンは出さない。読み上げの名前「お知らせ」は、見えない見出しで持つ（各ページの小窓の aria-labelledby が titleId を指す）
		const h = el('h2', 'announce-sr', def.label);
		h.id = titleId || TITLE_ID;
		root.appendChild(h);
		def.sections.forEach(function (sec) {
			const s = el('section', 'announce-sec');
			s.appendChild(el('h3', 'announce-h', sec.heading));
			s.appendChild(el('p', 'announce-lead', sec.lead));
			if (sec.lines && sec.lines.length) {
				const ul = el('ul', 'announce-lines');
				sec.lines.forEach(function (t) { ul.appendChild(el('li', '', t)); });
				s.appendChild(ul);
			}
			// 箇条の後ろの1文（本文と同じ形）
			if (sec.tail) s.appendChild(el('p', 'announce-lead announce-tail', sec.tail));
			(sec.images || []).filter(function (im) { return !im.page || im.page === page; }).forEach(function (im) {
				const fig = el('figure', 'announce-fig');
				const img = document.createElement('img');
				img.src = im.src;
				img.alt = im.alt;
				if (im.w) { img.width = im.w; img.height = im.h; }   // 読み込む前から場所を取る（開いたあとに小窓の高さが動かない）
				img.decoding = 'async';
				fig.appendChild(img);
				s.appendChild(fig);
			});
			root.appendChild(s);
		});
		if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
	}

	/** 新シナリオの知らせを、そのページに出すか（on かつ pages に含まれる） */
	function isScenarioFor(page) {
		return !!SCENARIO_PENDING.on && SCENARIO_PENDING.pages.indexOf(page) !== -1;
	}

	/** 新シナリオの知らせの中身を root の中に作る（何度呼んでも同じ） */
	function fillScenario(root, page) {
		ensureStyle();
		root.textContent = '';
		const sec = el('section', 'announce-sec');
		const h = el('h2', 'announce-h', SCENARIO_PENDING.heading);
		h.id = SCENARIO_TITLE_ID;
		sec.appendChild(h);
		const ul = el('ul', 'announce-lines');
		(SCENARIO_PENDING.lines[page] || []).forEach(function (t) { ul.appendChild(el('li', '', t)); });
		sec.appendChild(ul);
		root.appendChild(sec);
	}

	/** この告知を、そのページ（'exam'／'special'）に出すか（定義の pages） */
	function isFor(page) {
		return (ANNOUNCE.pages || []).indexOf(page) !== -1;
	}

	/** URL に ?notice=force が付いているか（文面の確認用。既読でも出し、既読は書かない） */
	function isForced() {
		try { return new URLSearchParams(location.search).get('notice') === 'force'; } catch (e) { return false; }
	}

	window.UmaAnnounce = {
		ANNOUNCE: ANNOUNCE, TITLE_ID: TITLE_ID, STITCH: STITCH, STITCH_TITLE_ID: STITCH_TITLE_ID, VIDEO: VIDEO, VIDEO_TITLE_ID: VIDEO_TITLE_ID, FSEL: FSEL, FSEL_TITLE_ID: FSEL_TITLE_ID, NEWUI: NEWUI, NEWUI_TITLE_ID: NEWUI_TITLE_ID, SHEET: SHEET, SHEET_TITLE_ID: SHEET_TITLE_ID, fillSheet: fillSheet, fill: fill, isFor: isFor, isForced: isForced, version: ANNOUNCE_JS_VERSION,
		SCENARIO_PENDING: SCENARIO_PENDING, SCENARIO_TITLE_ID: SCENARIO_TITLE_ID, fillScenario: fillScenario, isScenarioFor: isScenarioFor,
		NOTICE_LIST: NOTICE_LIST, HISTORY_MAX: HISTORY_MAX, TOOL_NAME: TOOL_NAME, history: history, allKinds: allKinds, decorate: decorate, mountChrome: ensureChrome,
		AUTO_OPEN_DAYS: AUTO_OPEN_DAYS, noticeAgeDays: noticeAgeDays, isFresh: isFresh, autoOpenKind: autoOpenKind,
	};
})();
