/**
 * uma-skill-deck-core.js
 * UmaSkill Deck のデータ層・テンプレート管理UI・レコード書き込みロジックの共有モジュール。
 *
 * 設計方針:
 * - uma-skill-deck.html（UmaSkill Deck本体）と special.html（UmaStar OCRのDeck連携モード）の
 *   両方から読み込まれる。どちらの画面からテンプレートを編集しても同じ localStorage を見るため、
 *   変更は常に双方へ反映される。
 * - **ツール非依存**: このモジュールはOCRのことも「親A/祖A1」といった家系の概念も知らない。
 *   呼び出し元からは「候補ラベル」と「スキルID→★」の対応だけを受け取る。
 *   将来 exam.html から使う場合も、このAPIをそのまま再利用できるようにするための制約。
 * - 見た目の指定（CSS の文字列）は js/uma-skill-deck-styles.js に、オススメサポの探索の部品は js/support-engine.js にある。各ページは、このファイルより前にそれらを読む。
 * - グローバルを1つ（UmaSkillDeckCore）だけ公開する。special.html / common.js には
 *   escapeHtml・showToast など同名の関数が既にあるため、名前の衝突を避ける必要がある。
 * - このモジュールが生成するHTMLにはインラインの onclick を書かない
 *   （呼び出し元ページのグローバル関数に依存しないようにするため）。
 *   代わりに data-usd-act 属性 + イベント委譲で処理する。
 */
(function (global) {
	'use strict';

	// このファイルの版。読むページの ?v= と必ず一緒に上げる（test:verify §1 が一致を見る）
	const UMA_SKILL_DECK_CORE_JS_VERSION = '2027-01-03c';

	// オススメサポの探索の部品は js/support-engine.js（このファイルより前に読む）。読み忘れたときは、ここで止める
	if (!global.UmaSupportEngine) throw new Error('js/support-engine.js が読み込まれていません（js/uma-skill-deck-core.js より前に読む）');
	const { OUTSIDE_FRIEND_TYPE, OUTSIDE_FRIEND_MAX, OUTSIDE_DEADLINE_MS, OUTSIDE_SLICE_MS, eventChoiceSkillsAt, eventChoiceSuccessSkills, outsideEventsOf, outsideAncestorsOf,
		outsideNow, outsidePopcount32, outsideMaskOf, outsideMaskPop, outsideMaskOr, outsidePareto, outsideFoldEvents, outsideEngine, outsideRunSync, outsideRunAsync } = global.UmaSupportEngine;

	/* ============================================================
	 * 定数
	 * ============================================================ */
	const STORAGE_KEY_USER = 'umaSkillDeck:userData';
	const STORAGE_KEY_MASTER = 'umaSkillDeck:masterCache';
	const MASTER_JSON_PATH = 'uma-skill-deck-skills.json';
	/** シナリオの進化スキル（パターンB）で選べる数の上限 */
	const EVO_B_LIMIT = 2;

	/**
	 * マスターの版。`uma-skill-deck-skills.json` の `masterVersion` と必ず同じ値にする
	 * （ズレていたら `npm run test:verify` の §1 が落とす）。取得する URL に `?v=` として付ける。
	 *
	 * 公開先（GitHub Pages）は `Cache-Control: max-age=600` で返すので、版を付けないと、
	 * 更新してから10分間、ブラウザが再検証なしで古い本文を返す（足したタグで絞ると0件になる、など）。
	 */
	const MASTER_JSON_VERSION = '2026-12-31a';

	/**
	 * `data/` の JSON の版。理由はマスターの版と同じ。
	 * 正本は各 JSON の `dataVersion` で、ここはその写し。`dataVersion` を上げたら必ずここも上げる
	 * （ズレと足し忘れは `npm run test:verify` の §1 が落とす）。
	 *
	 * 取得の入口は複数ある（`EXTRA_CATALOG_SOURCES`・`TRAINING_SOURCES`・個別の load 関数）が、版は入口ごとに持たせず
	 * この1つの表にまとめる。分けると、片方だけ足し忘れても気づけない。
	 */
	const DATA_JSON_VERSIONS = {
		'data/scenario-inheritance-factors.json': '2026-10-26b',
		'data/aptitude-genes.json': '2026-12-30a',
		'data/extended-skills.json': '2027-01-01d',
		// 「条件で検索」の母集団に入れる拡張スキルの id の一覧。拡張スキルと同じ経路（loadExtraCatalog）で読む
		'data/searchable-extended-ids.json': '2027-01-01d',
		// 検索に出さないスキル（継承できないもの）の id の一覧。同じ経路で読む
		'data/search-excluded-skills.json': '2026-11-08a',
		// 脚質が逃げのときに外すスキル（中団・後方が条件）。同じ経路で読む
		'data/position-condition-skills.json': '2026-12-26a',
		// サポカで得られないスキル（独自カテゴリ3だけ）。②の「サポカ外」ボタンの候補。loadNonSupportSkills() が読む
		'data/non-support-skills.json': '2027-01-01d',
		'data/training-umamusume.json': '2027-01-01d',
		'data/support-cards.json': '2027-01-01a',
		'data/support-card-event-skills.json': '2026-12-28d',
		// キャラクター共通のイベント
		'data/character-event-skills.json': '2026-12-01a',
		// レースの距離の一覧。スキルではないので EXTRA_CATALOG_SOURCES にも TRAINING_SOURCES にも入れず、loadRaceDistances() が読む
		'data/race-distances.json': '2026-09-26a',
		// スキルPt の割引率の表。ゲームの公知の値で、スキル名を含まない
		'data/skill-pt-rules.json': '2026-09-30a',
		// スキルの基礎Pt とレアリティ。loadSkillPtData が読む
		'data/skill-pt.json': '2027-01-01d',
		// スキルのステップアップの前段。loadSkillPtData が skill-pt.json と一緒に読む
		'data/skill-step-up.json': '2027-01-01d',
		// スキルの公式の説明文。ページの読み込みでは取りに行かない（ⓘ・長押しを最初に開いたときだけ）
		'data/skill-descriptions.json': '2027-01-01d',
		// シナリオの固定イベントで得られるスキルとヒントレベル。編成パネルを作るときにだけ読む
		'data/scenario-event-skills.json': '2026-10-27a',
		// これから開催されるレースの一覧（公式のお知らせの公開情報）。loadUpcomingRaces() が読む。
		// exam は読まないので EXAM_DATA_JSON_VERSIONS には載せない（同じファイルを両方の表に載せると test:verify §1 が落とす）
		'data/upcoming-races.json': '2026-12-26a',
		// スキルの効果量の段階（説明文の、効果の大きさを表す語から決めた段階）。「低効果を除外」とオススメサポの「低効果」が使う。
		// ページの読み込みでは取りに行かない（最初に必要になったときに1回だけ。loadSkillEffectLevels）
		'data/skill-effect-levels.json': '2027-01-01d',
		// 脚質オススメの小窓が使うスキル（項目＋脚質の形）と、同じものとして扱うスキルの組（equivalentPairs）。
		// ページの読み込みでは取りに行かない（最初に必要になったときに1回だけ。loadRecommendedSkills）
		'data/recommended-skills.json': '2026-10-21a',
		// 育成ウマ娘のイベントで得られるスキル
		'data/training-event-skills.json': '2027-01-01e',
		// スキルの進化の対応。ページの読み込みでは取りに行かない（loadSkillEvolutions）
		'data/skill-evolutions.json': '2027-01-01d',
		// 「このスキルは、これらのスキルを取得しているときだけ有効」の対応（大逃げの要るスキル）。skill-evolutions.json と一緒に読む
		'data/skill-requires.json': '2026-10-17a',
		// コースの形の条件（小回り・直線コース）に当たるレース場・バ場・距離。loadUpcomingRaces() がレースの一覧と一緒に読む。exam は読まない
		'data/course-conditions.json': '2026-10-14a',
		// レースの特殊ルールで発動しないスキル。loadUpcomingRaces() がレースの一覧と一緒に読む。exam は読まない
		'data/race-rule-skills.json': '2026-12-30a',
		// スキルの既定の並び（ゲーム内の並び）。entries の順がそのまま既定の並び。
		// loadMasterSkills が収録スキルデータと一緒に読み、compareGameOrder が使う。exam は読まない（埋め込みの順で持つ）
		'data/skill-display-order.json': '2027-01-01d'
	};

	/** URL にクエリを1つ足す（既にクエリが付いていれば `&` でつなぐ）。 */
	function withQuery(url, key, value) {
		return url + (url.indexOf('?') === -1 ? '?' : '&') + key + '=' + encodeURIComponent(value);
	}

	/**
	 * `data/` のパスに版（`?v=`）を付ける。表に無いパスはそのまま返す
	 * （足し忘れをここで握りつぶさないよう、**検査のほうで落とす**）。
	 */
	function withDataVersion(path) {
		const v = DATA_JSON_VERSIONS[path];
		return v ? withQuery(path, 'v', v) : path;
	}

	/**
	 * マスターを取りに行けなかったときの知らせ。黙って古い写しへ落ちない。
	 * 利用者向けの語は「収録スキルデータ」（データ管理タブの見出しと同じ）。
	 */
	const MASTER_FALLBACK_NOTICE = {
		cache: '収録スキルデータを取得できなかったので、前に読み込んだものを使っています。'
			+ '通信できる状態で開き直すと直ることがあります。',
		sample: '収録スキルデータを読み込めませんでした。ごく一部のスキルしか出ません。'
			+ '通信できる状態でページを開き直してください。'
	};

	/* ------------------------------------------------------------
	 * 追加カタログ（マスター445種の外にある、比較の対象にできるもの）
	 *
	 * マスターは「白スキル445種」だけを載せる決まりなので、そこに無いもの
	 * （シナリオ因子など）はマスターには足せない。かといって利用者の
	 * カスタムスキルにすると、利用者の枠を食い・消せてしまい・書き出しにも混ざる。
	 * そこで「配布物として用意する、マスターとは別のカタログ」をここに持つ。
	 *
	 * **特定のカテゴリ専用の仕組みにしないこと。** 1ファイル＝1カテゴリで、
	 * カテゴリを増やすときは同じ形のJSONをもう1つ作ってこの配列に並べるだけにする
	 * （読み込み・キャッシュ・組み込みの写しは、どのカテゴリでも同じ経路を通る）。
	 *
	 * ファイルの形（data/*.json）:
	 *   { dataVersion, category, entries: [{ id, name }] }
	 * category はファイル単位。読み込んだ各エントリに category を押して、
	 * findSkill() が返すオブジェクトの kind になる。
	 *
	 * id はマスターの id（1〜445 の数字）と衝突しない接頭辞を付けること
	 * （保存済みの比較シートは id で行を指すため、衝突すると別物にすり替わる）。
	 * ------------------------------------------------------------ */
	const STORAGE_KEY_EXTRA_CATALOG = 'umaSkillDeck:extraCatalogCache';
	/* 検索に出してよい拡張スキルの id の一覧。**スキルの行ではない**（id と名前の控えだけ）ので EXTRA_CATALOG_SOURCES には並べず、
	   読み込みだけ同じ経路（loadExtraCatalog の fetchCatalogDoc・同じキャッシュ）に載せる。写しは持たない。 */
	const SEARCHABLE_EXTENDED_IDS_SOURCE = { category: 'searchableExtendedId', path: 'data/searchable-extended-ids.json' };
	/* 検索に出さないスキルの id の一覧。継承できないスキル（「＋」の進化スキルと同じ扱い）。マスターのスキルも含みうる。
	   読み込みは SEARCHABLE_EXTENDED_IDS_SOURCE と同じ経路。読めなければ空（＝何も外さない） */
	const SEARCH_EXCLUDED_SOURCE = { category: 'searchExcludedSkill', path: 'data/search-excluded-skills.json' };
	/* 脚質が逃げのときに外すスキルの id の一覧。中団・後方の位置が発動の条件のもの。「条件で検索」「オススメサポ」「脚質オススメ」が使う。読めなければ空（＝何も外さない） */
	const POSITION_CONDITION_SOURCE = { category: 'positionCondition', path: 'data/position-condition-skills.json' };
	const EXTRA_CATALOG_SOURCES = [
		{ category: 'scenarioFactor', path: 'data/scenario-inheritance-factors.json' },
		// 遺伝子。tags を持たないので「条件でスキルを検索」の母集団には入らない（母集団に入るかどうかは tags の有無で決まる）。
		// ここに並べるのは findSkill() で名前を引けるようにするため。入れないと、保存済みの比較シートの
		// 遺伝子の行が「（不明なスキル：…）」に化ける。シナリオ因子も同じ扱い
		{ category: 'geneFactor', path: 'data/aptitude-genes.json' },
		// マスター445種の外にあるスキル。件数が多いので EMBEDDED_EXTRA_CATALOG に
		// 写しは持たない（取得もキャッシュも駄目だったときは、黙って劣化させず知らせる）
		{ category: 'extendedSkill', path: 'data/extended-skills.json' }
		// 育成ウマ娘・サポートカードはここに入れない。スキルではないので、入れると
		// findSkill() と名前の索引にカード名・ウマ娘名が混ざる
	];
	const TEMPLATE_LIMIT = 10;
	// スキルセットの分類。ゲームの「スキルセット詳細」の3分類と同じ語。値は保存データ（tiers）にそのまま入る
	const TIERS = [{ id: 1, label: '超優先' }, { id: 2, label: '優先' }, { id: 3, label: '通常' }];
	const TIER_DEFAULT = 2;   // tiers に無い id はこの分類
	function tierOf(tiers, skillId) {
		const v = tiers && typeof tiers === 'object' ? tiers[skillId] : undefined;
		return TIERS.some(t => t.id === v) ? v : TIER_DEFAULT;
	}
	function tierLabel(tier) {
		const t = TIERS.find(x => x.id === tier);
		return t ? t.label : TIERS.find(x => x.id === TIER_DEFAULT).label;
	}
	/**
	 * 分類の印（競馬の印）。超優先＝◎（本命）／優先＝○（対抗）／通常＝▲（単穴）を
	 * 線で描き、塗りつぶさない。形だけで順位が読めるので、色は補助でしかない。
	 *
	 * 結合画像（special.html の Canvas）も同じ印を描くので、比率（半径・内側の輪・三角形）を変えるときは両方をそろえる。
	 */
	function tierMarkHtml(tier) {
		const t = TIERS.some(x => x.id === tier) ? tier : TIER_DEFAULT;
		const shape = t === 1
			? '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.8"/>'   // ◎ 内側は外側の 0.42
			: t === 2
				? '<circle cx="12" cy="12" r="9"/>'                                  // ○
				: '<path d="M12 2.9 21.1 18.7 2.9 18.7Z"/>';                         // ▲（外接円は ○ の 1.12 倍）
		return '<span class="uma-tier-mark" data-tier="' + t + '" role="img" aria-label="' + esc(tierLabel(t)) + '">'
			+ '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true">'
			+ shape + '</svg></span>';
	}
	/**
	 * スキルに付けるアイコン。special の②だけ。Pt・種・合計には一切影響しない（メモ用）。
	 * 表はここ1か所。ゲームの画像に差し替えるときは、この表だけを直す。
	 * 保存は template.skillIcons（{ スキルID: アイコンID }。下書きは同じ名前の項目）。
	 * 色（ライト／ダーク）は CSS の変数（--usd-icon-<id>）になる。記号の色は --usd-icon-fg。
	 */
	const SKILL_ICONS = [
		{ id: 'a', mark: '◎', light: '#d7263d', dark: '#ff6b7f' },
		{ id: 'b', mark: '○', light: '#d97f01', dark: '#ffb04d' },   // 白い記号と 3:1 を保つ
		{ id: 'c', mark: '△', light: '#1f6fd1', dark: '#6aa8ff' },
		{ id: 'd', mark: '◇', light: '#1f9d55', dark: '#5fd28f' },
		{ id: 'e', mark: '★', light: '#8a4fd1', dark: '#d38cff' },
		{ id: 'f', mark: '✕', light: '#5b6575', dark: '#9aa4b3' }
	];
	const SKILL_ICON_FG = { light: '#ffffff', dark: '#10151c' };
	function isSkillIconId(v) { return typeof v === 'string' && SKILL_ICONS.some(i => i.id === v); }
	/** 保存してある skillIcons から、知らないアイコン・文字でない値を除く（ids を渡したときは、その中のスキルだけ残す） */
	function cleanSkillIcons(icons, ids) {
		const out = {};
		if (!icons || typeof icons !== 'object') return out;
		const keep = Array.isArray(ids) ? new Set(ids) : null;
		Object.keys(icons).forEach(id => { if (isSkillIconId(icons[id]) && (!keep || keep.has(id))) out[id] = icons[id]; });
		return out;
	}
	/** アイコン → 分類（tiers）（Deck・結合画像の印との互換）。◎＝超優先（1）、○＝優先（2）、それ以外とアイコン無し＝通常（3） */
	function iconTier(iconId) { return iconId === 'a' ? 1 : iconId === 'b' ? 2 : 3; }
	const ICON_FOR_TIER = { 1: 'a', 2: 'b', 3: 'c' };
	/** tiers から skillIcons を作る（超優先→◎、優先〔無い id も〕→○、通常→△）。移行と、skillIcons を持たないセットの読み取りに使う */
	function iconsFromTiers(ids, tiers) {
		const out = {};
		(ids || []).forEach(id => { out[id] = ICON_FOR_TIER[tierOf(tiers, id)]; });
		return out;
	}
	/**
	 * ②のスキルの自動のマーカー。②のスキルすべてに1つ、「周回サポカ → サポカ外 → その他」の順に1つだけ決まる（判定は factorMarkerKindsOf）。
	 * 形はゲーム内のアイコンに合わせる: 細い濃い四角の外枠（edge）・外枠より薄い内側（fill）・白抜きの記号（symbol）。
	 * 形（SVG のパス）はここ1か所。画面の SVG（factorMarkerHtml）と、結合画像の凡例（Canvas の Path2D）が同じパスを使う。座標は 20×20 の箱。
	 * 記号は mode が 'fill'（塗る）か 'stroke'（線。width は線の太さ）。色はトークン（--usd-mk-<id>-edge／-fill。ライト・ダーク。記号は --usd-mk-symbol）。
	 * 結合画像では、スキルパネルの外側を囲む枠の色は light.fill、パネルの内側の白・灰色の地に掛け合わせる（乗算）塗りは imageTint。画面がダークでもライトの値で描く。
	 * 「その他（親から継承）」の記号の絵は遺伝子（二重らせん）だが、呼び名・凡例・読み上げに「遺伝子」の語は使わない（②の「遺伝子」のチェックと紛れるため）。
	 */
	const FACTOR_MARKER_FRAME = {
		edge: 'M3 0.5h14a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1-2.5 2.5H3A2.5 2.5 0 0 1 0.5 17V3A2.5 2.5 0 0 1 3 0.5Z',
		fill: 'M3.4 1.9h13.2a1.5 1.5 0 0 1 1.5 1.5v13.2a1.5 1.5 0 0 1-1.5 1.5H3.4a1.5 1.5 0 0 1-1.5-1.5V3.4a1.5 1.5 0 0 1 1.5-1.5Z'
	};
	const FACTOR_MARKERS = [
		{ id: 'card', label: '周回サポカスキル',
			light: { edge: '#00473E', fill: '#008070' }, dark: { edge: '#00352E', fill: '#16A08D' }, imageTint: '#E2F6F0',
			// サポートカード（後ろのカードの縁と、前のカード）
			symbol: { mode: 'fill', d: 'M5.2 13.6V5a1.1 1.1 0 0 1 1.1-1.1h6.3v1.4H6.6v8.3ZM8.6 6.5h5.3a1.1 1.1 0 0 1 1.1 1.1v7.4a1.1 1.1 0 0 1-1.1 1.1H8.6a1.1 1.1 0 0 1-1.1-1.1V7.6a1.1 1.1 0 0 1 1.1-1.1Z' } },
		{ id: 'star', label: 'サポカ外スキル',
			light: { edge: '#5E4000', fill: '#9C6A00' }, dark: { edge: '#4A3200', fill: '#B88412' }, imageTint: '#FFF6CD',
			// ★（五芒星）
			symbol: { mode: 'fill', d: 'M10 4.2L11.53 8.5L16.09 8.62L12.47 11.4L13.76 15.78L10 13.2L6.24 15.78L7.53 11.4L3.91 8.62L8.47 8.5Z' } },
		{ id: 'other', label: 'その他（親から継承）',
			light: { edge: '#4A2370', fill: '#7A3FB0' }, dark: { edge: '#3A1B58', fill: '#9C6AD2' }, imageTint: '#F0E6FA',
			// 二重らせん（2本の線と横の段）
			symbol: { mode: 'stroke', width: 1.6, d: 'M6.6 3.6C6.6 7.2 13.4 6.6 13.4 10S6.6 12.8 6.6 16.4M13.4 3.6C13.4 7.2 6.6 6.6 6.6 10S13.4 12.8 13.4 16.4M7.9 5.7h4.2M7.9 14.3h4.2' } }
	];
	const FACTOR_MARKER_SYMBOL = { light: '#ffffff', dark: '#ffffff' };
	function factorMarkerOf(kind) { return FACTOR_MARKERS.find(m => m.id === kind) || null; }
	/**
	 * マーカーの画像（ボタンではない。role="img"・読み上げは種類の名前）。size は px（画面のパネルは 20、③の結果の表は 16）。知らない種類は空
	 */
	function factorMarkerHtml(kind, size) {
		const m = factorMarkerOf(kind);
		if (!m) return '';
		const px = typeof size === 'number' && size > 0 ? size : 20;
		const sym = m.symbol.mode === 'stroke'
			? '<path class="usd-mk-symbol" d="' + m.symbol.d + '" fill="none" stroke-width="' + m.symbol.width + '" stroke-linecap="round" stroke-linejoin="round"/>'
			: '<path class="usd-mk-symbol" d="' + m.symbol.d + '"/>';
		return '<span class="usd-mk" data-usd-el="factor-marker" data-marker="' + m.id + '" role="img" aria-label="' + esc(m.label) + '" title="' + esc(m.label) + '" style="width:' + px + 'px;height:' + px + 'px">'
			+ '<svg viewBox="0 0 20 20" width="' + px + '" height="' + px + '" aria-hidden="true" focusable="false">'
			+ '<path class="usd-mk-edge" d="' + FACTOR_MARKER_FRAME.edge + '"/><path class="usd-mk-fill" d="' + FACTOR_MARKER_FRAME.fill + '"/>' + sym + '</svg></span>';
	}
	function factorMarkerStyleLines() {
		const vars = (k) => FACTOR_MARKERS.map(m => '--usd-mk-' + m.id + '-edge: ' + m[k].edge + '; --usd-mk-' + m.id + '-fill: ' + m[k].fill + ';').join(' ') + ' --usd-mk-symbol: ' + FACTOR_MARKER_SYMBOL[k] + ';';
		return [
			':root { ' + vars('light') + ' }',
			':root[data-theme="dark"] { ' + vars('dark') + ' }',
			'.usd-mk { flex: none; display: inline-flex; vertical-align: middle; line-height: 0; }',
			'.usd-mk svg { display: block; }',
			'.usd-mk .usd-mk-symbol { fill: var(--usd-mk-symbol); }',
			'.usd-mk .usd-mk-symbol[fill="none"] { fill: none; stroke: var(--usd-mk-symbol); }'
		].concat(FACTOR_MARKERS.map(m => '.usd-mk[data-marker="' + m.id + '"] .usd-mk-edge { fill: var(--usd-mk-' + m.id + '-edge); } .usd-mk[data-marker="' + m.id + '"] .usd-mk-fill { fill: var(--usd-mk-' + m.id + '-fill); }'));
	}
	function iconStyleLines() {
		const light = SKILL_ICONS.map(i => '--usd-icon-' + i.id + ': ' + i.light + ';').join(' ');
		const dark = SKILL_ICONS.map(i => '--usd-icon-' + i.id + ': ' + i.dark + ';').join(' ');
		return [
			// ダークは html[data-theme="dark"] で差し替わる
			':root { ' + light + ' --usd-icon-fg: ' + SKILL_ICON_FG.light + '; }',
			':root[data-theme="dark"] { ' + dark + ' --usd-icon-fg: ' + SKILL_ICON_FG.dark + '; }'
		].concat(SKILL_ICONS.map(i => '.usd-icon[data-icon="' + i.id + '"] { background: var(--usd-icon-' + i.id + '); }'));
	}
	// 編成（育成ウマ娘1人＋サポートカード6枚）。テンプレート・比較シートと同じく
	// 「利用者が作ったもの」なので userData に置き、書き出し／取り込みの対象にする
	const ROSTER_LIMIT = 10;
	// 本育成パネルの絞り込みで使う軸のキー。選択肢は TAG_AXES から読む（値はここに書かない）
	const ROSTER_FILTER_AXIS_KEYS = ['distance', 'style', 'surface'];
	const ROSTER_CARD_SLOTS = 6;
	const RECORD_LIMIT = 10;
	const STAR_MIN = 0;
	const STAR_MAX = 3;
	const MAX_ENABLED_CANDIDATES = 6;
	const UNDO_STACK_LIMIT = 20;

	// 一度にこの数以上のスキルを足したときだけ「元に戻す」に積む。
	// 1種だけの追加はチップの×で消せるのでUndoの出番が薄く、スタックを埋める害のほうが大きい。
	const UNDO_MIN_BULK_ADD = 2;

	// 一括貼り付けでスキル名を照合するときのしきい値。
	//
	// MIN_LENGTH_FOR_FUZZY を設けている理由: 短いスキル名ほど1文字違いの
	// 破壊力が大きく、まったく別のスキルに化けやすい。実データ（439件）でも
	// 3文字以下どうしで距離1のペアが複数存在するため、短い名前は完全一致のみ許す。
	const DECK_TEXT_MATCH_MAX_DISTANCE = 1;
	const DECK_TEXT_MATCH_MIN_LENGTH_FOR_FUZZY = 4;

	// 要確認の行から開く「名前を入れて探す」の一覧に出す上限。
	// 20 なら狭い画面でも数回のスクロールで見渡せ、2文字入れればほとんど下回るので、
	// 上限に当たること自体が「もう少し入力してください」の合図になる。超えたぶんは件数だけ知らせる。
	const NAME_FIND_LIMIT = 20;
	// 絞り込みを走らせるまでの待ち（ms）。1文字ごとに 445 件を走査して描き直すのを避ける。
	const NAME_FIND_DEBOUNCE_MS = 120;
	// 編成のミニウィンドウに一度に出す候補の上限。
	// 全部（500枚以上）を一度に描くと重く、目でも追えないので切る。絞り込めば必ず届く。
	const PICK_LIST_LIMIT = 60;
	// ①の「サポートカードを選ぶ」の小窓に出すカードのレアリティ（support-cards.json の rarity の値）。
	const ROSTER_PICK_CARD_RARITY = 'SSR';
	// ②（オススメサポの残りの枠・②のパネルの枠）から開く「サポートカードを選ぶ」の小窓に出すレアリティ。オススメの計算の候補（outsideCandidatesOf）とそろえる
	const OUTSIDE_PICK_CARD_RARITIES = ['SSR', 'SR'];

	// ドラフト（保存しない一時的な対象スキルセット）の保存先の接頭辞。
	// scope名を後ろに付けるので、将来 exam 側が合流しても衝突しない。
	const STORAGE_KEY_DRAFT_PREFIX = 'umaSkillDeck:draftScope:';
	// 直前まで開いていたセットのID（special の②だけ。scope名を後ろに付ける）。書き出しの対象外
	const STORAGE_KEY_LAST_SET_PREFIX = 'umaSkillDeck:lastSet:';

	// テンプレート一覧の中でドラフトを指すための番号（テンプレートIDと衝突しない形）。
	const DRAFT_SELECTION_ID = '__draft__';

	/**
	 * 未保存のスキルセットの呼び名。利用者に見える文字列はここ1か所だけにし、②のタブも①の
	 * 「除外するスキルセットを選ぶ」もここから引く（呼び名が2つあると、別のものだと思われる）。
	 *
	 * 利用者が自分で付けた名前（draftScope.name）には使わない。これは名前が無いときの呼び名。
	 */
	const DRAFT_LABEL = '新規（ドラフト）';

	/**
	 * セットの呼び名の既定（`createTemplateManager` の `opts.setLabel` で差し替えられる）。
	 *
	 * この共有モジュールが描く画面は2か所から使われ、**同じ部品を違う呼び名で出す**。
	 *   - `uma-skill-deck.html`（Deck 単体ページ）… 「スキルセット」
	 *   - `special.html` の②           … 「因子セット」（スキルセット・シナリオ因子・遺伝子を束ねた入れ物）
	 * だからここの文字列を一律に置換してはいけない。呼び名を出すところは必ず `setLabel` を通す。
	 *
	 * 通さないもの: 分類のタブの `aria-label`（「スキルセットの分類」）。これは入れ物ではなく
	 * スキルセットの中の分類（超優先／優先／通常）を指していて、special でも呼び名は変わらない。
	 */
	const DEFAULT_SET_LABEL = 'スキルセット';

	/* タグ辞書。フィルターパネル・タグ表示・タグ付け画面で共有する。
	 *
	 * 軸に付く印は4つ:
	 *   `emptyMeansNone` … 空配列を「万能」ではなく「該当しない」と読む（印の無い距離・脚質だけが空を「万能」と読む）
	 *   `exclusive`      … 軸内が OR ではなく**許可リスト**。持っている値が選んだ値に全部収まるものだけ通す
	 *   `hiddenAxis`     … 利用者の絞り込みには出さない（タブに出さない）。
	 *                       データとしては残り、`card-event-input.html` のタグ付け画面には出る
	 *   `poolExcluded`   … この軸に値を持つスキルを「条件で検索」の母集団に入れない
	 *
	 * **`hiddenAxis` と `poolExcluded` は別物。まとめてはいけない。**
	 * レース環境・レース場は「隠すが母集団には居る」、パッシブは「隠すうえに母集団から外す」。
	 * 1つの印にすると、`environment` にタグを持つスキル（パッシブでない拡張スキルにもある）まで母集団から消える。
	 */
	const TAG_AXES = [
		/* `targetDistance`（目標のレースの距離）: この軸のパネルにだけ
		 * 「目標のレースの距離」の入力欄が付き、`matchesFilters()` はこの軸だけ、区分のタグに加えて
		 * スキルの `raceDistance`（レースの距離の限定）とレースの一覧（`data/race-distances.json`）で判定する。
		 * 選択肢の値（short …）は、レースの一覧の `distanceCategories[].key` と同じ語（`check:catalog` が突き合わせる）。 */
		{ key: 'distance', label: '距離', targetDistance: true, options: [
			{ v: 'short', t: '短距離' }, { v: 'mile', t: 'マイル' }, { v: 'medium', t: '中距離' }, { v: 'long', t: '長距離' }
		]},
		{ key: 'style', label: '脚質', options: [
			{ v: 'nige', t: '逃げ' }, { v: 'senko', t: '先行' }, { v: 'sashi', t: '差し' }, { v: 'oikomi', t: '追込' }
		]},
		/* この軸だけ軸内が OR ではない（`exclusive`）。
		 * 「芝」を選んだらダートのタグを持つスキルを落とし、「ダート」を選んだら芝のタグを持つものを落とす。
		 * バ場を持たないスキル（＝どちらでも走れるもの）は、どちらを選んでも通る。
		 * **「芝を選ぶと芝のスキルだけが出る」ではない** ―― それは `emptyMeansNone` の読み方で、
		 * この軸ではバ場の指定が無い大多数のスキルが消えてしまう。
		 */
		{ key: 'surface', label: 'バ場', exclusive: true, options: [
			{ v: 'turf', t: '芝' }, { v: 'dirt', t: 'ダート' }
		]},
		// `stat_up`（能力上昇）は `hiddenOption` で、絞り込みの選択肢から外してある。持つスキルのほとんどがパッシブで、
		// 母集団に居ないため（母集団に居る少数の拡張スキルは、ほかの効果タイプも持つので、そちらで絞れば見つかる。
		// `test:master` がデータから数えて見ている）。
		// 値そのものはデータにも選択肢の並びにも残す（消さない）:
		//   (1) 消すとパッシブの多くで `effect` が空になる。`effect` は `emptyMeansNone` なので「該当なし」になる
		//   (2) `check:catalog` の「マスターの値が選択肢に実在する」が効き続ける
		//   (3) `tagLabel()` が「能力上昇」を返せる（生の値 `stat_up` が画面に出ない）
		// `internalOnly` にしない: `internalOnly` は「スキルではないものの値」で、`card-event-input.html` では
		// 「ふつうのスキルには付けません」と注記される。`stat_up` はパッシブに付ける値なので、他の値と並べて出す。
		//
		// 空配列は「該当なし」と読む（フェーズ・コース位置と同じ）。「万能」と読むと、効果タイプが空のスキルが
		// どの効果タイプで絞っても出てしまい、絞った意味が無くなる。
		//
		// 「掛かり時間」は「デバフ」に、「レーン移動」は「コース取り」にまとめて見せる（下位の概念・線引きが難しいため）。
		// データの値（`temptation_time` / `lane_change`）は変えない。値は有効なまま残し（`check:catalog` §4-3 のため）、
		// `mergedInto` を付けて選択肢には出さず（`pickableOptions()`）、まとめ先を選んだときに一緒に当たるようにする
		// （`expandMergedValues()`）。表示名も `tagLabel()` がまとめ先の名前を返す。
		{ key: 'effect', label: '効果タイプ', emptyMeansNone: true, options: [
			{ v: 'target_speed_up', t: '速度上昇' }, { v: 'accel_up', t: '加速度上昇' }, { v: 'move_forward', t: '前に出る' }, { v: 'extend', t: '伸び' },
			{ v: 'stamina', t: '持久力回復' }, { v: 'debuff', t: 'デバフ' }, { v: 'start_good', t: 'スタート得意' }, { v: 'course_sense', t: 'コース取り' },
			{ v: 'lane_change', t: 'レーン移動', mergedInto: 'course_sense' }, { v: 'temptation_time', t: '掛かり時間', mergedInto: 'debuff' }, { v: 'vision', t: '視野' },
			{ v: 'stat_up', t: '能力上昇', hiddenOption: true }
		]},
		// 空配列を「万能」ではなく「該当なし」と読む。「中盤」を選ぶのは「中盤に限定して発動するもの」を探すときなので、
		// どこでも発動しうるスキル（phase が空）が混ざると、絞り込んだ意味が無くなる。
		//
		// 「前半」「中間」「後半」「最終盤」「スタート時」は**序盤・中盤・終盤・ラストスパートとは別の概念**で、
		// 互いに読み替えない（親のタグは一緒に付けない）。並びは時間の順。
		// 軸内は OR なので、「終盤」だけを選ぶと「後半」「最終盤」のタグだけを持つスキルは出ない（両方を持つものは出る）。
		{ key: 'phase', label: '区間', emptyMeansNone: true, options: [
			{ v: 'start', t: 'スタート時' }, { v: 'early', t: '序盤' }, { v: 'first_half', t: '前半' },
			{ v: 'mid', t: '中盤' }, { v: 'midpoint', t: '中間' }, { v: 'second_half', t: '後半' },
			{ v: 'late', t: '終盤' }, { v: 'final_stage', t: '最終盤' }, { v: 'lastspurt', t: 'ラストスパート' }
		]},
		// 「最終コーナー」「第3コーナー」「最終直線」「向正面」も**コーナー・直線とは別の概念**で、互いに読み替えない。
		// 「コーナー」だけを選ぶと、「最終コーナー」「第3コーナー」のタグだけを持つスキルは出ない（「直線」と「最終直線」「向正面」も同じ）。
		{ key: 'coursePos', label: 'コース位置', emptyMeansNone: true, options: [
			{ v: 'corner', t: 'コーナー' }, { v: 'third_corner', t: '第3コーナー' }, { v: 'final_corner', t: '最終コーナー' },
			{ v: 'straight', t: '直線' }, { v: 'backstretch', t: '向正面' }, { v: 'final_straight', t: '最終直線' },
			{ v: 'uphill', t: '上り坂' }, { v: 'downhill', t: '下り坂' }
		]},
		/* 距離の目安。説明文の「残り200m」「2ハロン目」のような、レースの中の**地点**の条件。
		 * フェーズ・コース位置とは別の概念で、互いに読み替えない。
		 * 並びは、残りの距離の小さい順 → ゴールまで遠い → ハロン目。
		 * 「ゴールまで遠い」には「ゴールまですごく遠い」も含む（別の値にしない）。
		 *
		 * 空は「該当なし」と読む。「残りXXXm」を選ぶ人は、その地点で発動するスキルだけを
		 * 調べたいので、それより前に発動する可能性のある万能のスキルは除外する。 */
		{ key: 'distanceMark', label: '距離の目安', emptyMeansNone: true, options: [
			{ v: 'remain_150', t: '残り150m' }, { v: 'remain_200', t: '残り200m' }, { v: 'remain_300', t: '残り300m' },
			{ v: 'remain_350', t: '残り350m' }, { v: 'remain_400', t: '残り400m' }, { v: 'remain_600', t: '残り600m' },
			{ v: 'remain_650', t: '残り650m' }, { v: 'remain_777', t: '残り777m' }, { v: 'remain_800', t: '残り800m' },
			{ v: 'remain_1000', t: '残り1000m' }, { v: 'goal_far', t: 'ゴールまで遠い' },
			{ v: 'furlong_2', t: '2ハロン目' }, { v: 'furlong_3', t: '3ハロン目' }, { v: 'furlong_4', t: '4ハロン目' }
		]},
		/* **`rarity`（レアリティ）と `inherited`（共通/継承）はここに入れない。** 絞り込みの軸としては出さず、
		 * データのキーだけを残してある（値は空）。
		 *
		 * だから `TAG_AXES` とマスターの `tags` の軸は**顔ぶれが一致しない**。
		 * それを前提にしている場所が2つあるので、片方だけ直さないこと:
		 *   - `check:catalog` の §4-3 … 「TAG_AXES に無い軸には値が入っていないこと」を見る
		 *   - `test:master` … マスター側のキーの有無と、値が空であることを見る
		 *
		 * `hiddenAxis`（レース環境・レース場・パッシブ）とは別物。あちらは `TAG_AXES` に在ってタブに出さないだけなので、
		 * 値の検査が効き続ける。この2軸にタグを付け始めたら、`TAG_AXES` へ出すか、`hiddenAxis` として入れるかを決める。
		 */
		/* 下の2軸（レース環境・レース場）は `hiddenAxis`（絞り込みのタブに出さない）。
		 * 絞り込みの軸は「アクティブスキルの発動条件」を表すものに限る方針で、この2軸の値は
		 * 「東京レース場○」のようなパッシブ（緑スキル）の条件が大半のため。
		 *
		 * 軸ごと消さずに「隠す」。消すと `check:catalog` の2つの検査
		 * （§4-2 レース場の値の実在／§4-3 全軸の値が選択肢に実在）が読むものを失う。
		 * `card-event-input.html` のタグ付け画面には引き続き出る（おいもさんが付ける値なので）。
		 *
		 * `poolExcluded` は付けない。この2軸にタグを持つ**アクティブ**スキル（拡張スキルにある）が、検索から黙って消えてしまう。
		 */
		{ key: 'environment', label: 'レース環境', hiddenAxis: true, options: [
			{ v: 'ground_good', t: '良バ場' }, { v: 'ground_bad', t: '道悪' },
			{ v: 'right_turn', t: '右回り' }, { v: 'left_turn', t: '左回り' }, { v: 'small_track', t: '小回り' }, { v: 'straight_course', t: '直線コース' },
			{ v: 'weather_sunny', t: '晴れ' }, { v: 'weather_cloudy', t: '曇り' }, { v: 'weather_rain', t: '雨' }, { v: 'weather_snow', t: '雪' },
			{ v: 'season_spring', t: '春' }, { v: 'season_summer', t: '夏' }, { v: 'season_autumn', t: '秋' }, { v: 'season_winter', t: '冬' },
			{ v: 'time_day', t: '昼' }, { v: 'time_evening', t: '夕方' }, { v: 'time_night', t: 'ナイター' }
			// 根幹距離・非根幹距離はこの軸に入れない。レースの距離の限定は、スキルの
			// `raceDistance`（`standardDistance: true/false`）に一本化してある（データに残っていれば `check:catalog` §4-3 が落とす）
		]},
		{ key: 'trackVenue', label: 'レース場', hiddenAxis: true, options: [
			{ v: 'track_sapporo', t: '札幌' }, { v: 'track_hakodate', t: '函館' }, { v: 'track_fukushima', t: '福島' }, { v: 'track_niigata', t: '新潟' },
			{ v: 'track_nakayama', t: '中山' }, { v: 'track_tokyo', t: '東京' }, { v: 'track_chukyo', t: '中京' }, { v: 'track_kyoto', t: '京都' },
			{ v: 'track_hanshin', t: '阪神' }, { v: 'track_kokura', t: '小倉' },
			{ v: 'track_oi', t: '大井' }, { v: 'track_kawasaki', t: '川崎' }, { v: 'track_funabashi', t: '船橋' }, { v: 'track_morioka', t: '盛岡' },
			{ v: 'track_longchamp', t: 'ロンシャン' }, { v: 'track_santaanita', t: 'サンタアニタパーク' }, { v: 'track_delmar', t: 'デルマー' }
		]},
		// 空配列を「該当なし」と読む。この軸は**入手経路の区分**（キャラやサポートカードからは得られないもの）なので、
		// 「空＝どれにも当たらない（ふつうのスキル）」。空が普通の状態。
		// internalOnly の2つは**利用者が選ぶ値ではなく、データの側だけが持つ**値。
		// シナリオ因子・遺伝子はスキルではなく、条件検索の母集団にも入らないので、選択肢に出しても1件も当たらない。
		// 値そのものは消さずに残す（データが持っており、tagLabel() が表示名に直すのに要る）。
		{ key: 'scenario', label: 'その他', emptyMeansNone: true, options: [
			// showsPoolExcluded: この値を選んだときは、この値を持つパッシブ（緑スキル）も「条件で検索」に出す。「＋」の進化スキルは継承できないので出さない
			{ v: 'scenario', t: 'シナリオスキル', showsPoolExcluded: true },
			{ v: 'scenario_factor', t: 'シナリオ因子', internalOnly: true },
			{ v: 'gene', t: '遺伝子', internalOnly: true },
			// 「サポカ外」。**データのタグには無い値**で、ツールが付ける（toolTag。中身は toolTagIdsOf）。
			// non-support-skills.json（脚質オススメの「サポカ外」と同じ一覧）から、excludeValues の値（シナリオスキル）を持つものと、
			// excludeAxes の軸に値を持つもの（レース場の印）を除いたもの。②の自動のマーカーはここを読まない。
			// 選ぶと、パッシブ（緑スキル）でもこの一覧にあれば「条件で検索」に出す（pickerPoolOf）。軸内は他の値と OR
			{ v: 'non_support', t: 'サポカ外（レース場を除く）', toolTag: 'nonSupport', excludeValues: ['scenario'], excludeAxes: ['trackVenue'] }
		]},
		/* パッシブ（ゲーム内の緑スキル）。レースの前から効いていて、
		 * 距離・脚質・フェーズ・コース位置のような「いつ出るか」を持たないので、発動条件では絞らない。
		 * 「条件でスキルを検索」の母集団から外し（`poolExcluded`）、名前で直接選ぶ専用の入口「緑スキルを追加」から足す。
		 *
		 * 軸として持つ理由（`tags` の外や別のキーにしない）:
		 *   - `check:catalog` の「マスターの値が選択肢に実在する」「全件が同じ軸を持つ」がそのまま効く
		 *   - `card-event-input.html` のタグ付け画面に自動で出る
		 *   - 緑スキルの一覧も `poolExcluded` の印から作れるので、**軸のキーをコードに書かずに済む**
		 */
		{ key: 'passive', label: 'パッシブ', hiddenAxis: true, poolExcluded: true, options: [
			{ v: 'passive', t: 'パッシブ' }
		]}
	];

	/**
	 * 利用者に選ばせる選択肢だけを返す（`internalOnly` などの値を落とす）。
	 *
	 * `internalOnly` は「絞り込みに出さない」という用途ではなく、
	 * 「利用者が選ぶ値ではなく、データの側だけが持つ」という**性質**の印。
	 * だから、利用者に値を選ばせる画面はどれもこれを通す。
	 *
	 * **通してはいけないもの**:
	 *   - `tagLabel()` … 値 → 表示名の変換。通すと画面に生の値（`scenario_factor`）が出る
	 *   - `matchesFilters()` … そもそも options を見ない（マッチングには影響しない）
	 *   - `card-event-input.html` のタグ付け … おいもさんが**付ける**値なので全部出す
	 */
	function pickableOptions(axis) {
		// `mergedInto`は、まとめ先の選択肢に含めて選ぶので、単独では出さない
		return axis.options.filter(o => !o.internalOnly && !o.hiddenOption && !o.mergedInto);
	}

	/**
	 * 選んだ値に、そこへまとめた値（`mergedInto` がその値を指すもの）を足して返す。
	 * 「デバフ」を選べば掛かり時間のタグのスキルも、「コース取り」を選べばレーン移動のタグのスキルも当たる。
	 * 軸の名前も値もここに書かない（印を読むだけ）。
	 */
	function expandMergedValues(axis, selected) {
		const extra = axis.options.filter(o => o.mergedInto && selected.includes(o.mergedInto)).map(o => o.v);
		return extra.length ? selected.concat(extra) : selected;
	}

	/**
	 * 利用者の絞り込みに出す軸だけを返す（`hiddenAxis` の軸を落とす。`pickableOptions()` の軸版）。
	 *
	 * **通してはいけないもの**:
	 *   - `matchesFilters()` … 隠した軸の `filters` は常に空なので通す必要が無く、
	 *     通すとむしろ「隠した軸のタグは無視する」という別の意味になってしまう
	 *   - `emptyTagSet()` … **全軸のキーを揃える**のが仕事なので、
	 *     隠した軸のキーも空配列で持たせる（マスターと顔ぶれを合わせるため）
	 *   - `card-event-input.html` のタグ付け … おいもさんが**付ける**値なので全軸を出す
	 */
	function pickableAxes() {
		return TAG_AXES.filter(a => !a.hiddenAxis);
	}

	/**
	 * その軸の中の読み方を1文で言ったもの。
	 *
	 * 軸内の読み方は**軸に付いた印だけ**で決まる（`exclusive` ／ `emptyMeansNone` ／ どちらも無い）。
	 * 軸のキーは書かないので、印が同じ軸が増えても直さずに済む。
	 *
	 * 2か所が同じ文を使う:
	 *   - 「条件で検索」のモーダルの、軸のパネルの注記（`renderPickerFilterAxes`）
	 *   - `card-event-input.html` のタグ付け画面の、軸ごとの注記
	 */
	function axisRuleHint(axis) {
		return axis.exclusive
			// 動き（制限のタグが無いスキルの扱い）を変えるときは文面も直す
			? '選んだ制限を持つスキル、または制限なし'
			: '選んだもののどれかに一致';
	}

	/**
	 * その軸がふつうの読み方（軸内OR・タグが無ければどの条件でも出る）と違うか。
	 * 画面の文に「1つの軸だけ」のように本数を書かない（印の付く軸が増えると嘘になる）。
	 */
	function axisHasSpecialRule(axis) {
		return !!(axis.exclusive || axis.emptyMeansNone);
	}

	/* フェッチもキャッシュも駄目だったときに使う、追加カタログの組み込みの写し。
	   カタログが1件も無いと、保存済みの比較シートの行が「（不明なスキル：…）」に化けるので、
	   マスターのサンプルと違ってこちらは**全件**を持つ。
	   正本は data/ の各JSON。写しとの食い違いは npm run test:norm が見張る。 */
	const EMBEDDED_EXTRA_CATALOG = {
		scenarioFactor: [
			{ id: 'sf-ura', name: 'URAシナリオ' },
			{ id: 'sf-aoharu', name: 'アオハル杯シナリオ' },
			{ id: 'sf-climax', name: 'クライマックスシナリオ' },
			{ id: 'sf-grandlive', name: 'グランドライブシナリオ' },
			{ id: 'sf-grandmasters', name: 'グランドマスターズシナリオ' },
			{ id: 'sf-larc', name: "L'Arcシナリオ" },
			{ id: 'sf-uaf-sphere', name: 'U.A.F.シナリオ・スフィア' },
			{ id: 'sf-uaf-fight', name: 'U.A.F.シナリオ・ファイト' },
			{ id: 'sf-uaf-free', name: 'U.A.F.シナリオ・フリー' },
			{ id: 'sf-housyoku-carrot', name: '豊食祭シナリオ・にんじん' },
			{ id: 'sf-housyoku-garlic', name: '豊食祭シナリオ・にんにく' },
			{ id: 'sf-housyoku-potato', name: '豊食祭シナリオ・じゃがいも' },
			{ id: 'sf-housyoku-chili', name: '豊食祭シナリオ・唐辛子' },
			{ id: 'sf-housyoku-strawberry', name: '豊食祭シナリオ・いちご' },
			{ id: 'sf-mecha-spd', name: 'メカウマ娘シナリオ・SPD' },
			{ id: 'sf-mecha-stm', name: 'メカウマ娘シナリオ・STM' },
			{ id: 'sf-mecha-pow', name: 'メカウマ娘シナリオ・POW' },
			{ id: 'sf-mecha-guts', name: 'メカウマ娘シナリオ・GUTS' },
			{ id: 'sf-mecha-wit', name: 'メカウマ娘シナリオ・WIT' },
			{ id: 'sf-legends', name: 'Legendsシナリオ' },
			{ id: 'sf-island', name: '無人島シナリオ' },
			{ id: 'sf-onsen', name: '温泉郷シナリオ' },
			{ id: 'sf-dreams', name: 'Dreamsシナリオ' },
			{ id: 'sf-tresen', name: 'トレセン軒シナリオ' },
			{ id: 'sf-shuntaisai', name: '駿大祭シナリオ' }
		],
		geneFactor: [
			{ id: 'ap-turf', name: '芝の遺伝子' },
			{ id: 'ap-dirt', name: 'ダートの遺伝子' },
			{ id: 'ap-short', name: '短距離の遺伝子' },
			{ id: 'ap-mile', name: 'マイルの遺伝子' },
			{ id: 'ap-medium', name: '中距離の遺伝子' },
			{ id: 'ap-long', name: '長距離の遺伝子' },
			{ id: 'ap-nige', name: '逃げの遺伝子' },
			{ id: 'ap-senko', name: '先行の遺伝子' },
			{ id: 'ap-sashi', name: '差しの遺伝子' },
			{ id: 'ap-oikomi', name: '追込の遺伝子' }
		]
	};

	// フェッチに失敗した場合のみ使うサンプルデータ（uma-skill-deck-skills.json が
	// まだ未公開/未配置の環境でも動作確認できるようにするための最終フォールバック）。
	// 軸の顔ぶれは正本（uma-skill-deck-skills.json）と揃えること。
	// 正本を取れなかったときにしか使われないので検査が当たりにくく、
	// 揃っていないと、その状況でだけ絞り込みの結果が変わる。
	const SAMPLE_MASTER_SKILLS = { masterVersion: 'embedded-sample', skills: [
		{ id: '1', name: '右回り○', tags: { distance: [], style: [], surface: [], phase: [], coursePos: [], distanceMark: [], rarity: [], inherited: [], environment: ['right_turn'], trackVenue: [], effect: ['stat_up'], scenario: [], passive: ['passive'] } },
		{ id: '21', name: '積極策', tags: { distance: ['mile'], style: [], surface: [], phase: ['mid'], coursePos: [], distanceMark: [], rarity: [], inherited: [], environment: [], trackVenue: [], effect: ['target_speed_up'], scenario: [], passive: [] } },
		{ id: '26', name: '集中力', tags: { distance: [], style: [], surface: [], phase: [], coursePos: [], distanceMark: [], rarity: [], inherited: [], environment: [], trackVenue: [], effect: ['start_good'], scenario: [], passive: [] } }
	]};

	/* ============================================================
	 * 状態
	 * ============================================================ */
	let userData = null;
	let masterSkills = [];
	// source … 'network'（取れた）／'cache'（localStorage の写し）／'sample'（組み込みサンプル）。
	// 呼び出し側が「新しいものを見ているのか」を判定するために要る。
	let masterMeta = { version: '', fetchedAt: '', source: '' };
	// 追加カタログ（全カテゴリを1本の配列にまとめたもの）。各要素は正本の1件＋ category。
	let extraCatalog = [];
	let extraCatalogMeta = { entryCount: 0, sources: [] };
	// カテゴリ → 取得した**生の doc**（正本のファイルそのまま。上の extraCatalog は
	// entries を平らにしたもので、ファイル階層のキー（dataVersion / nextSerial / note …）を
	// 持たない）。貼り付け用のテキストを組み立てる側が要るので、読んだものを残しておく。
	let extraCatalogDocs = {};
	// 検索に出してよい拡張スキルの id（SEARCHABLE_EXTENDED_IDS_SOURCE から。読めなければ空＝拡張スキルは検索に出ない）
	let searchableExtendedIds = new Set();
	// 検索に出さないスキルの id（SEARCH_EXCLUDED_SOURCE から）。読めなければ空＝何も外さない
	let searchExcludedIds = new Set();
	// 脚質が逃げのときに外すスキルの id（POSITION_CONDITION_SOURCE から）
	let positionSkillIds = new Set();
	/** 中団・後方の除外が効く脚質（逃げだけ）か */
	const isFrontRunnerStyle = (style) => style === 'nige';
	const POSITION_EXCLUDE_LABEL = '中団・後方';
	const OUTSIDE_POSITION_CHIP = 'position';
	let trainingSources = { };
	let trainingMeta = { loaded: false, sources: [] };
	/**
	 * レースの距離の一覧（`data/race-distances.json`）。
	 * `{ distanceCategories: [{ key, name, minDistance?, maxDistance? }], distances: [{ distance, category, surfaces }] }`。
	 * **区分の境目も、実在する距離も、コードに数字で書かない** ―― 目標のレースの距離から区分を決めるのも、
	 * その距離のレースがあるかを見るのも、ここから読む。写しは持たない（読めなければ入力欄を無効にして知らせる）。
	 */
	let raceDistances = null;
	let raceDistancesMeta = { loaded: false, ok: false, version: '' };
	/**
	 * これから開催されるレースの一覧（`data/upcoming-races.json`）。行の配列（並びはファイルのまま）。
	 * 写しは持たない（読めなければ null のまま＝「レース条件なし」で動く。セットが持っているレース条件は、保存した条件そのものなので影響しない）。
	 */
	let upcomingRaces = null;

	// 呼び出し元ページから差し込む入出力（トースト・確認ダイアログ）。
	// 既定値を持たせておくことで、設定し忘れても動作は壊れない。
	let config = {
		toast: function () { /* 呼び出し元が configure() で差し込む */ },
		confirm: function (msg) { return global.confirm(msg); },
		notice: null,   // ②への追加の知らせを別の画面（js/pc/）が受け取る関数。真を返したら、ここの知らせは出さない
		syncTabs: false   // 真なら、同じ画面を開いた別のタブの変更を取り込み、保存のときに合わせる（special.html だけ）
	};

	/* ============================================================
	 * ユーティリティ
	 * ============================================================ */
	function uid(prefix) {
		return prefix + '_' + Math.random().toString(36).slice(2, 8);
	}

	function esc(s) {
		return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	}

	function nowIso() {
		return new Date().toISOString();
	}

	function refreshIcons() {
		if (global.lucide) global.lucide.createIcons();
	}

	/**
	 * 知らせを出す直前に呼ぶもの。オススメサポの小窓が開いている間だけ入る（知らせを小窓のフッターの上に出すための
	 * 高さ --usd-toast-bottom を測り直す）。閉じているときは null（知らせの位置は呼び出し元のページの既定のまま）。
	 */
	let toastLiftFn = null;
	// kind … 'warn' で注意の見た目（受け取らないページではふつうの見た目）
	function toast(msg, kind) {
		if (toastLiftFn) { try { toastLiftFn(); } catch (e) { /* 位置の測り直しの失敗で知らせを止めない */ } }
		config.toast(msg, kind);
	}

	/**
	 * ②への追加の知らせ。「<追加元の名前> N種を追加しました」の1行だけ。ページの知らせ（toast）と違い、自動では消さない。
	 * 消えるのは、×を押したとき・次に利用者が別の操作（知らせ以外を押す・キー入力）をしたとき・新しい知らせが出て置き換わったとき。
	 * 対象は ②へ足す「追加しました」系だけ（エラー・警告・そのほかの知らせは toast）。pushUndo の entry.notice で出す。
	 */
	const addNotice = { el: null, textEl: null };
	function hideAddNotice() { if (addNotice.el) addNotice.el.hidden = true; }
	function ensureAddNotice() {
		if (addNotice.el) return addNotice.el;
		injectStyles();
		const el = global.document.createElement('div');
		el.className = 'usd-addnotice';
		el.hidden = true;
		el.setAttribute('role', 'status');
		el.setAttribute('data-usd-el', 'add-notice');
		el.innerHTML = '<span class="usd-addnotice-text" data-usd-el="add-notice-text"></span>'
			+ '<button type="button" class="usd-addnotice-x" data-usd-el="add-notice-close" aria-label="閉じる"><span aria-hidden="true">×</span></button>';
		global.document.body.appendChild(el);
		addNotice.el = el;
		addNotice.textEl = el.querySelector('[data-usd-el="add-notice-text"]');
		el.querySelector('[data-usd-el="add-notice-close"]').addEventListener('click', () => { hideAddNotice(); });
		// 次の操作で消す。捕捉の段階で見るので、追加を起こした操作そのもの（その時点ではまだ出ていない）では消えない。知らせの中の操作は対象外
		const off = (e) => { if (!el.hidden && !(e.target && el.contains(e.target))) hideAddNotice(); };
		global.document.addEventListener('pointerdown', off, true);
		global.document.addEventListener('keydown', off, true);
		return el;
	}
	function showAddNotice(text) {
		if (typeof config.notice === 'function' && config.notice(text) === true) return;
		const el = ensureAddNotice();
		if (toastLiftFn) { try { toastLiftFn(); } catch (e) { /* 位置の測り直しの失敗で知らせを止めない */ } }
		addNotice.textEl.textContent = text;
		el.hidden = false;
	}

	function confirmDialog(msg) {
		return config.confirm(msg);
	}

	/* ============================================================
	 * userData（保存データ）の読み書き
	 * ============================================================ */
	function createEmptyUserData() {
		// 版ごとに加わったもの:
		//   2 … record.ocrCells（OCRが書いた原本値）
		//   3 … rosters（編成）
		//   4 … template.tiers（スキルセットの分類。{ skillId: 1|2|3 }）
		//   5 … template.scopes（節の ON/OFF。{ scenarioFactors: true, genes: true }）
		//   6 … 「セット」＝ template ＋ その baseRosterId が指す roster 1件（移行は migrateUserDataToSets()）
		//   7 … template.skillIcons（移行は migrateUserDataToIcons()。tiers は Deck・結合画像の印のために残る）
		// 2〜5 の項目は、読み込み側で分岐せず、**後から補わない**。無いデータは「記録されていない」「編成が1件も無い」
		// 「優先（2）」「どの節も OFF」と読めば正しく動く。補うと、開いただけで保存データの姿が変わってしまう。
		return { schemaVersion: 7, templates: [], records: [], customSkills: [], rosters: [] };
	}

	/**
	 * schemaVersion 6 以前 → 7 の移行。tiers（超優先→◎、優先〔無い id も〕→○、通常→△）を skillIcons に写し、ptRanks は捨てる。
	 * **読み込み時も取り込み時も同じ**: tiers か ptRanks を持つセットだけを写す（持たないセットは触らない＝開いただけ・取り込んだだけで姿を変えない。
	 * skillIcons を持たないセットは、使うところで tiers から導いて読むので、見え方は同じ）。Deck の「インポートを元に戻す」が、取り込み前の
	 * データを同じ関数で戻しても、中身が変わらないためにもこうしてある。写したものがあれば schemaVersion を 7 にする（読み込み時は保存し直す）。
	 * tiers は消さない（Deck・結合画像の印が読む）。返り値: { changed }。data をその場で書き換える。
	 */
	function migrateUserDataToIcons(data) {
		const out = { changed: false };
		if (!data || typeof data !== 'object' || data.schemaVersion >= 7) return out;
		const templates = Array.isArray(data.templates) ? data.templates : [];
		templates.forEach(t => {
			if (!t || typeof t !== 'object') return;
			const hasTiers = !!(t.tiers && typeof t.tiers === 'object' && Object.keys(t.tiers).length > 0);
			if ('ptRanks' in t) { delete t.ptRanks; out.changed = true; }
			if (t.skillIcons && typeof t.skillIcons === 'object') return;
			const ids = Array.isArray(t.skillIds) ? t.skillIds : [];
			if (ids.length === 0 || !hasTiers) return;
			t.skillIcons = iconsFromTiers(ids, t.tiers);
			out.changed = true;
		});
		if (out.changed) data.schemaVersion = 7;
		return out;
	}

	/**
	 * schemaVersion 5 → 6 の移行。「セット」＝ template（因子周回）＋ その baseRosterId が指す roster（本育成編成）。
	 *   (a) 指す roster がある template はそのまま1セット（roster の name を template.name に揃える）
	 *   (a') 2つ以上の template が同じ roster を指すときは、先に並ぶ template が元を持ち、後の template には写し（新しい rosterId）を付ける
	 *   (a'') 指す先が無い baseRosterId は消す（①が空のセット）
	 *   (b) どの template からも指されていない roster は、同じ名前の新しい template（スキル0件）を作って付ける
	 *   (c) roster の無い template は①が空のセット（何も足さない）
	 *   (d) 合わせて TEMPLATE_LIMIT を超えたぶんは (b) を作らない（roster は rosters に残る＝書き出しに含まれる・消さない）
	 * 移すものが1つも無いデータ（rosters も baseRosterId も無い）は**触らない**（schemaVersion も上げない。開いただけで姿を変えない流儀）。
	 * 返り値: { changed, skipped（(d) で読み込まなかった件数） }。data をその場で書き換える。
	 */
	function migrateUserDataToSets(data) {
		const out = { changed: false, skipped: 0 };
		if (!data || typeof data !== 'object' || data.schemaVersion >= 6) return out;
		const templates = Array.isArray(data.templates) ? data.templates : [];
		const rosters = Array.isArray(data.rosters) ? data.rosters : [];
		const anyLink = templates.some(t => t && typeof t.baseRosterId === 'string');
		if (rosters.length === 0 && !anyLink) return out;
		const byId = new Map(rosters.map(r => [r && r.rosterId, r]));
		const owned = new Set();
		templates.forEach(t => {
			if (!t || typeof t.baseRosterId !== 'string') return;
			const r = byId.get(t.baseRosterId);
			if (!r) { delete t.baseRosterId; return; }
			if (!owned.has(r.rosterId)) {
				owned.add(r.rosterId);
				r.name = String(t.name || '');
				return;
			}
			// (a') 同じ roster を指す2件目以降は写しを付ける（①の中身を共有させない）
			const copy = JSON.parse(JSON.stringify(r));
			copy.rosterId = uid('roster');
			copy.name = String(t.name || '');
			copy.createdAt = copy.updatedAt = nowIso();
			rosters.push(copy);
			owned.add(copy.rosterId);
			t.baseRosterId = copy.rosterId;
		});
		rosters.slice().forEach(r => {
			if (!r || owned.has(r.rosterId)) return;
			if (templates.length >= TEMPLATE_LIMIT) { out.skipped++; return; }
			const now = nowIso();
			templates.push({ templateId: uid('tpl'), name: String(r.name || ''), skillIds: [], baseRosterId: r.rosterId, createdAt: now, updatedAt: now });
			owned.add(r.rosterId);
		});
		data.templates = templates;
		data.rosters = rosters;
		data.schemaVersion = 6;
		out.changed = true;
		return out;
	}
	/** 編成の写し（新しい rosterId）を rosters に足して返す。名前はセット名 */
	function addRosterCopy(data, roster, name) {
		const copy = JSON.parse(JSON.stringify(roster));
		copy.rosterId = uid('roster');
		copy.name = String(name || '');
		copy.createdAt = copy.updatedAt = nowIso();
		data.rosters.push(copy);
		return copy;
	}
	/** 2つ以上のセットが同じ編成を指していると、片方を直す・消すともう片方も変わる。2つ目からは写しを付ける。直したら true */
	function detachSharedRosters(data) {
		if (!Array.isArray(data.templates) || !Array.isArray(data.rosters)) return false;
		const owned = new Set();
		let changed = false;
		data.templates.forEach(t => {
			const id = t && t.baseRosterId;
			if (typeof id !== 'string' || !id) return;
			if (!owned.has(id)) { owned.add(id); return; }
			const r = data.rosters.find(x => x && x.rosterId === id);
			if (!r) return;
			t.baseRosterId = addRosterCopy(data, r, t.name).rosterId;
			changed = true;
		});
		return changed;
	}
	/** 移行で読み込まなかった件数の知らせ。ページが configure() でトーストを差し込んだときに1回だけ出す */
	let pendingMigrationNotice = '';
	function noteMigration(res) {
		if (res && res.skipped > 0) pendingMigrationNotice = 'セットが' + TEMPLATE_LIMIT + '件を超えたため、' + res.skipped + '件は読み込んでいません';
	}
	function flushMigrationNotice() {
		if (!pendingMigrationNotice) return;
		const msg = pendingMigrationNotice;
		pendingMigrationNotice = '';
		toast(msg);
	}

	/* ============================================================
	 * 2つのタブで同時に開いたとき（config.syncTabs。special.html だけ）
	 *
	 * 保存は1つの鍵に丸ごと書くので、そのまま書くと、別のタブがあとから足したものを消す。そこで
	 *   ・書く直前（mergeBeforeWrite）… 保存の中身が、このタブが最後に読んだ・書いたものと違えば、両方の変更を合わせて書く
	 *   ・見えている間・戻ってきたとき（pullSaved）… 別のタブの変更を読み、画面を描き直す
	 * 合わせ方は「最後に見た中身」を元にした3つの比べ。片方だけが変えた所はその値、両方が変えた所は足したものを両方残し、
	 * 1つしか入らない値はこのタブの値にする。片方が消し、もう片方が直したものは残す。保存データの形は変えない。
	 * ============================================================ */
	const savedSeen = {};   // 鍵 → このタブが最後に読んだ・書いた文字列
	const savedListeners = [];   // pullSaved で取り込んだあとに呼ぶもの（fn(userDataChanged)）
	const MERGE_ID_KEYS = ['templateId', 'rosterId', 'recordId', 'customId'];
	const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
	const sameValue = (a, b) => (a === undefined) === (b === undefined) && stableStringify(a) === stableStringify(b);
	const isBlank = (v) => v === undefined || v === null || v === '' || (typeof v === 'object' && Object.keys(v).length === 0);
	const mergeIdKeyOf = (list) => MERGE_ID_KEYS.find(k => list.length > 0 && list.every(x => isPlain(x) && typeof x[k] === 'string'));

	// base … 最後に見た中身／mine … このタブ／theirs … 保存されているもの（別のタブ）
	function mergeSaved(base, mine, theirs, key) {
		if (sameValue(mine, theirs) || sameValue(base, theirs)) return mine;
		if (sameValue(base, mine)) return theirs;
		if (isPlain(mine) && isPlain(theirs)) {
			const out = {}, b = isPlain(base) ? base : {};
			Object.keys(mine).concat(Object.keys(theirs).filter(k => !(k in mine))).forEach(k => {
				const v = mergeSaved(b[k], mine[k], theirs[k], k);
				if (v !== undefined) out[k] = v;
			});
			return out;
		}
		if (Array.isArray(mine) && Array.isArray(theirs)) return mergeSavedList(Array.isArray(base) ? base : [], mine, theirs, key);
		if (key === 'updatedAt' || key === 'schemaVersion') return mine > theirs ? mine : theirs;
		return isBlank(mine) ? theirs : mine;
	}
	function mergeSavedList(base, mine, theirs, key) {
		const idKey = mergeIdKeyOf(mine.concat(theirs));
		if (idKey) {
			const by = (list) => new Map(list.map(x => [x[idKey], x])), b = by(base), t = by(theirs), m = by(mine);
			const merged = mine.filter(x => t.has(x[idKey]) || !sameValue(b.get(x[idKey]), x))   // 別のタブが消し、こちらは変えていないものだけ外す
				.map(x => t.has(x[idKey]) ? mergeSaved(b.get(x[idKey]), x, t.get(x[idKey])) : x);
			return merged.concat(theirs.filter(x => !m.has(x[idKey]) && !sameValue(b.get(x[idKey]), x)));
		}
		if (!mine.concat(theirs).every(x => x === null || typeof x !== 'object')) return mine;
		const kept = mine.map(x => (x !== null && base.includes(x) && !theirs.includes(x) ? null : x));
		const added = theirs.filter(x => x !== null && !base.includes(x) && !mine.includes(x));
		if (key !== 'cardIds') return kept.filter(x => x !== null).concat(added);
		// サポカの枠は数が決まっている。空いている枠にだけ入れる
		return kept.map(x => (x === null && added.length ? added.shift() : x));
	}
	// セット（template ＋ roster）として食い違わないように整える
	function mergeUserData(base, mine, theirs) {
		const out = Object.assign({}, mergeSaved(base, mine, theirs));
		const sides = [mine, theirs], rostersOf = (d) => (d && d.rosters) || [], find = (list, k, id) => list.find(x => x[k] === id);
		out.templates = (out.templates || []).slice(); out.rosters = rostersOf(out).slice();
		sides.forEach(d => (d.templates || []).forEach(t => {
			const rid = t.baseRosterId, cur = find(out.templates, 'templateId', t.templateId), r = rid && find(rostersOf(d), 'rosterId', rid);
			if (!r) return;
			// 片方でセットを消し、もう片方でそのセットの①を直していた: セットごと残す
			if (!cur) { if (!sameValue(find(rostersOf(base), 'rosterId', rid), r)) { out.templates.push(t); if (!find(out.rosters, 'rosterId', rid)) out.rosters.push(r); } return; }
			if (cur.baseRosterId === rid) { if (!find(out.rosters, 'rosterId', rid)) out.rosters.push(r); return; }
			// 両方のタブで、空だった①に初めて入れた: 1つの編成に合わせる
			const at = out.rosters.findIndex(x => x.rosterId === cur.baseRosterId), other = find(out.rosters, 'rosterId', rid);
			if (at < 0 || !other || find(rostersOf(base), 'rosterId', rid)) return;
			out.rosters[at] = Object.assign(mergeSaved(undefined, out.rosters[at], other), { rosterId: cur.baseRosterId });
			out.rosters = out.rosters.filter(x => x !== other);
		}));
		if (out.rosters.length === 0 && !sides.some(d => d.rosters)) delete out.rosters;   // 無いものは補わない（loadUserData と同じ理由）
		return out;
	}
	// 中身を入れ替える。画面が掴んでいるオブジェクトが古くならないよう、同じものは入れ物を残して書き換える
	function adoptInto(target, next) {
		Object.keys(target).forEach(k => { if (!(k in next)) delete target[k]; });
		Object.keys(next).forEach(k => {
			const a = target[k], b = next[k];
			if (a === b) return;
			const idKey = Array.isArray(a) && Array.isArray(b) ? mergeIdKeyOf(a.concat(b)) : null;
			if (!idKey) { target[k] = b; return; }
			const old = new Map(a.map(x => [x[idKey], x]));
			const list = b.map(x => { const o = old.get(x[idKey]); if (!o || o === x) return x; adoptInto(o, x); return o; });
			a.splice.apply(a, [0, a.length].concat(list));
		});
	}
	function parseSaved(raw) {
		try { const v = raw ? JSON.parse(raw) : null; return isPlain(v) ? v : null; } catch (e) { return null; }
	}
	function readSaved(key) {
		const raw = global.localStorage.getItem(key);
		savedSeen[key] = raw;
		return raw;
	}
	function writeSaved(key, value) {
		const raw = JSON.stringify(value);
		global.localStorage.setItem(key, raw);
		savedSeen[key] = raw;
		noteChange();
	}
	/* 別の画面（js/pc/）へ「中身が変わったかもしれない」を知らせる登録口。登録が無いあいだは何もしない。
	   1回の操作で何度も保存・描き直しがあるので、いまの処理が終わってから1回にまとめて知らせる */
	const changeListeners = [];
	let changeTimer = 0;
	function noteChange() {
		if (changeListeners.length === 0 || changeTimer) return;
		changeTimer = global.setTimeout(function () {
			changeTimer = 0;
			changeListeners.slice().forEach(fn => { try { fn(); } catch (e) { if (global.console) global.console.error('[UmaSkillDeckCore] 変更の知らせで例外', e); } });
		}, 0);
	}
	/** 返り値は登録を外す関数 */
	function onChanged(fn) {
		if (typeof fn !== 'function') return function () {};
		changeListeners.push(fn);
		return function () { const i = changeListeners.indexOf(fn); if (i !== -1) changeListeners.splice(i, 1); };
	}
	/**
	 * 部品の外から保存データを書いたあとに呼ぶ。①②の部品が持っている古い写しを、保存した中身に合わせる
	 * （呼ばないと、部品の次の操作が古い写しを書き、外からの変更が消える）
	 */
	function refreshFromSaved() {
		pullSaved();
		emitSavedChanged(true);
	}
	// 別のタブが書いていれば合わせたものを、そうでなければ mine をそのまま返す
	function mergeBeforeWrite(key, mine, merge) {
		if (!config.syncTabs) return mine;
		const raw = global.localStorage.getItem(key);
		const theirs = raw === savedSeen[key] ? null : parseSaved(raw);
		if (!theirs) return mine;
		scheduleSavedChanged();
		return (merge || mergeSaved)(parseSaved(savedSeen[key]) || undefined, mine, theirs);
	}
	// 書くときに合わせた: いまの処理が終わったら、ほかの部品も描き直す
	let savedChangedTimer = 0;
	function scheduleSavedChanged() {
		if (!savedChangedTimer) savedChangedTimer = global.setTimeout(function () { savedChangedTimer = 0; emitSavedChanged(true); }, 0);
	}
	function emitSavedChanged(userChanged) {
		savedListeners.forEach(fn => { try { fn(userChanged); } catch (e) { if (global.console) global.console.error('[UmaSkillDeckCore] 別のタブの変更の取り込みで例外', e); } });
		noteChange();
	}
	function pullSaved() {
		if (!config.syncTabs || !userData || (global.document && global.document.hidden)) return;
		let changed = false, drafts = false;
		try {
			drafts = Object.keys(savedSeen).some(k => k !== STORAGE_KEY_USER && global.localStorage.getItem(k) !== savedSeen[k]);
			const raw = global.localStorage.getItem(STORAGE_KEY_USER);
			if (raw !== savedSeen[STORAGE_KEY_USER] && parseSaved(raw)) {
				const base = parseSaved(savedSeen[STORAGE_KEY_USER]) || undefined;
				const next = mergeUserData(base, userData, loadUserData());
				changed = !sameValue(next, userData);
				if (changed) { adoptInto(userData, next); dropStaleUndo(); }
			}
		} catch (e) { return; }
		if (changed || drafts) emitSavedChanged(changed);
	}
	if (global.addEventListener) {
		global.addEventListener('storage', (e) => { if (e.key === null || String(e.key).indexOf('umaSkillDeck:') === 0) pullSaved(); });
		global.addEventListener('pageshow', pullSaved);
		global.addEventListener('focus', pullSaved);
		if (global.document) global.document.addEventListener('visibilitychange', pullSaved);
	}

	function loadUserData() {
		try {
			const raw = readSaved(STORAGE_KEY_USER);
			if (!raw) return createEmptyUserData();
			const parsed = JSON.parse(raw);
			if (!parsed || typeof parsed !== 'object') return createEmptyUserData();
			parsed.templates = parsed.templates || [];
			parsed.records = parsed.records || [];
			// customSkills は、作る手段がもう無い。保存済みのものは消さず・書き換えず、
			// 入っているスキルセット・比較シートで名前を引くためにだけ読む（`findSkill()`）。
			parsed.customSkills = parsed.customSkills || [];
			// **rosters はここで補わない。** 補うと、編成を1件も作っていない人でも
			// ページを開いただけで保存データの姿が変わってしまう。読む側が毎回 `|| []` で受ける。
			// 移行は、移したときだけ保存し直す
			const mig = migrateUserDataToSets(parsed);
			const migI = migrateUserDataToIcons(parsed);
			const detached = detachSharedRosters(parsed);
			// noSave: 保存データを読むだけの画面（Deck）。移行した形は書き戻さない
			if ((mig.changed || migI.changed || detached) && !config.noSave) {
				if (mig.changed) noteMigration(mig);
				try { writeSaved(STORAGE_KEY_USER, parsed); } catch (e) { /* 保存は次の書き込みで */ }
			}
			return parsed;
		} catch (e) {
			return createEmptyUserData();
		}
	}

	function saveUserData() {
		try {
			const next = mergeBeforeWrite(STORAGE_KEY_USER, userData, mergeUserData);
			if (next !== userData) { adoptInto(userData, next); dropStaleUndo(); }
			writeSaved(STORAGE_KEY_USER, userData);
		} catch (e) {
			toast('保存に失敗しました（ブラウザのストレージ容量を確認してください）', 'warn');
		}
	}

	function ensureUserData() {
		if (!userData) userData = loadUserData();
		return userData;
	}

	function replaceUserData(next) {
		userData = next || createEmptyUserData();
		userData.templates = userData.templates || [];
		userData.records = userData.records || [];
		userData.customSkills = userData.customSkills || [];
		// rosters は loadUserData() と同じ理由で補わない。
		// 取り込んだデータが古い版なら、読み込みと同じ移行を通す（新しい版のデータは何も変わらない）
		const mig = migrateUserDataToSets(userData);
		if (mig.changed) { noteMigration(mig); flushMigrationNotice(); }
		migrateUserDataToIcons(userData);
		detachSharedRosters(userData);
		saveUserData();
	}

	/* ============================================================
	 * ドラフト（保存しない一時的な対象スキルセット）
	 *
	 * userData とは別の名前空間に置く。理由:
	 * - userData は「利用者が明示的に保存した資産」（テンプレート・比較シート）で、
	 *   エクスポート／インポートの対象。ドラフトは「今この画面で作業中の一時状態」であり、
	 *   別の端末へ持って行きたいものではない（masterCache と同じ扱い）。
	 * - 混ぜてしまうと、エクスポートしたJSONに作業中のゴミが混じる／
	 *   インポートで他人の作業中状態を上書きする、といった筋の悪いことが起きる。
	 * - キーに scope 名を含めるので、将来 exam 側が合流しても
	 *   umaSkillDeck:draftScope:exam のように衝突せず増やせる。
	 * ============================================================ */
	function draftStorageKey(scopeKey) {
		return STORAGE_KEY_DRAFT_PREFIX + String(scopeKey || 'default');
	}

	function loadDraftScope(scopeKey) {
		try {
			const raw = readSaved(draftStorageKey(scopeKey));
			if (!raw) return { skillIds: [], name: '', updatedAt: '' };
			const parsed = JSON.parse(raw);
			if (!parsed || !Array.isArray(parsed.skillIds)) return { skillIds: [], name: '', updatedAt: '' };
			// name は「＋ 新規」のタブで入力した名前。無い古い形は空文字。
			// 下の項目（tiers・scopes・親由来のレベル…）は、持っているときだけ写す（無い古い形に補わない）
			const out = { skillIds: parsed.skillIds.slice(), name: typeof parsed.name === 'string' ? parsed.name : '', updatedAt: parsed.updatedAt || '' };
			if (parsed.tiers && typeof parsed.tiers === 'object') out.tiers = Object.assign({}, parsed.tiers);
			if (parsed.scopes && typeof parsed.scopes === 'object') out.scopes = Object.assign({}, parsed.scopes);
			// 親由来のレベル F。知らない値もそのまま写し、使うときに既定へ解く
			if (typeof parsed.parentHintLevel === 'number') out.parentHintLevel = parsed.parentHintLevel;
			// 「本育成編成」の対象＝保存した編成の rosterId。指す編成が無くなっていても、ここでは確かめない（使うときに無効として扱う）
			if (typeof parsed.baseRosterId === 'string' && parsed.baseRosterId) out.baseRosterId = parsed.baseRosterId;
			// 継承固有。知らない値は使うときに既定へ解く
			if (parsed.inheritedUnique && typeof parsed.inheritedUnique === 'object') out.inheritedUnique = Object.assign({}, parsed.inheritedUnique);
			// アイコン。中身が空でも「持っている」＝利用者がすべて外した姿。持たないものは使うところで tiers から導く
			if (parsed.skillIcons && typeof parsed.skillIcons === 'object') out.skillIcons = cleanSkillIcons(parsed.skillIcons);
			// ②の「○のまま数える」○の id。知らない id は使うところで無視する
			if (Array.isArray(parsed.keepCircleIds)) out.keepCircleIds = parsed.keepCircleIds.slice();
			// 使えるPt（PC の新しい画面で入れる）
			if (typeof parsed.usablePt === 'number') out.usablePt = parsed.usablePt;
			return out;
		} catch (e) {
			return { skillIds: [], name: '', updatedAt: '' };
		}
	}

	// label … 失敗を知らせるときの呼び名（呼び出し元の setLabel）。渡さなければ既定の呼び名
	function saveDraftScope(scopeKey, skillIds, name, tiers, label, scopes, parentHintLevel, baseRosterId, inheritedUnique, skillIcons, keepCircleIds, usablePt) {
		let payload = { skillIds: (skillIds || []).slice(), name: typeof name === 'string' ? name : '', updatedAt: nowIso() };
		// 触っていない項目は書かない（ドラフトの姿を変えない）
		if (tiers && typeof tiers === 'object' && Object.keys(tiers).length > 0) payload.tiers = Object.assign({}, tiers);
		if (scopes && typeof scopes === 'object' && Object.keys(scopes).length > 0) payload.scopes = Object.assign({}, scopes);
		if (typeof parentHintLevel === 'number') payload.parentHintLevel = parentHintLevel;
		if (typeof baseRosterId === 'string' && baseRosterId) payload.baseRosterId = baseRosterId;
		if (inheritedUnique && typeof inheritedUnique === 'object' && Object.keys(inheritedUnique).length > 0) payload.inheritedUnique = Object.assign({}, inheritedUnique);
		// アイコンだけは、中身が空でも書く（「すべて外した」と「まだ触っていない」を分けるため）
		if (skillIcons && typeof skillIcons === 'object') payload.skillIcons = Object.assign({}, skillIcons);
		if (Array.isArray(keepCircleIds) && keepCircleIds.length > 0) payload.keepCircleIds = keepCircleIds.slice();
		if (typeof usablePt === 'number') payload.usablePt = usablePt;
		try {
			// 別のタブで空にした下書きに、こちらで足していたときは、こちらの中身を残す
			payload = mergeBeforeWrite(draftStorageKey(scopeKey), payload, (b, m, t) => ((t.skillIds || []).length === 0 && m.skillIds.length > 0 ? m : mergeSaved(b, m, t)));
			writeSaved(draftStorageKey(scopeKey), payload);
		} catch (e) {
			toast('一時的な' + (label || DEFAULT_SET_LABEL) + 'の保存に失敗しました（ブラウザのストレージ容量を確認してください）', 'warn');
		}
		return payload;
	}

	/* ---- 編成のドラフト（「＋ 新規」の中身＝未保存の編成） ----
	   スキルセットのドラフト（上）と同じ考え方で userData の外に置く（書き出し・取り込みの対象外）。
	   タブを切り替えてもページを閉じても、保存していない編成を失わないためのもの。 */
	const STORAGE_KEY_DRAFT_ROSTER_PREFIX = 'umaSkillDeck:draftRoster:';
	// own … 読んだ中身をこのタブの編成にする①のパネルだけ真。ほかの読み手（②）が「最後に見た中身」を進めると、
	// ①が次に書くとき、別のタブの変更を自分の変更と取り違えて消す
	function loadDraftRoster(key, own) {
		try {
			const at = STORAGE_KEY_DRAFT_ROSTER_PREFIX + String(key);
			const raw = own ? readSaved(at) : global.localStorage.getItem(at);
			if (!raw) return null;
			const parsed = JSON.parse(raw);
			return (parsed && typeof parsed === 'object') ? parsed : null;
		} catch (e) { return null; }
	}
	// 返すのは、書いた中身（別のタブの変更と合わせたときは roster と別のもの）
	function saveDraftRoster(key, roster) {
		const at = STORAGE_KEY_DRAFT_ROSTER_PREFIX + String(key);
		try { roster = mergeBeforeWrite(at, roster); writeSaved(at, roster); }
		catch (e) { toast('編成の一時保存に失敗しました（ブラウザのストレージ容量を確認してください）', 'warn'); }
		return roster;
	}
	function clearDraftRoster(key) {
		const at = STORAGE_KEY_DRAFT_ROSTER_PREFIX + String(key);
		try { global.localStorage.removeItem(at); savedSeen[at] = null; } catch (e) {}
	}

	/* ============================================================
	 * 帯のタブ（共有部品）
	 *
	 * 「＋ 新規／保存したもの…」のように、タブの中で扱うものを選ぶ2段目のタブ。
	 * 見た目は css/shell.css の .uma-subtabs（ステップのタブと同じ規則）。
	 * 編成パネル・スキルセット（テンプレート管理）・special の親A／親Bセットが同じものを使う。
	 *
	 * items: [{ id, label, count?, selected?, isNew?, title?, className? }]
	 * opts : { act（押したときの data-usd-act）, ariaLabel, el（data-usd-el） }
	 * 押した先の処理は呼び出し元が data-usd-act と data-tab-id で受ける（部品はイベントを持たない）。
	 * ============================================================ */
	function tabStripHtml(items, opts) {
		const o = opts || {};
		const act = o.act || 'tab';
		return '<div class="uma-subtabs" role="tablist"' + (o.ariaLabel ? ' aria-label="' + esc(o.ariaLabel) + '"' : '')
			+ (o.el ? ' data-usd-el="' + esc(o.el) + '"' : '') + '>'
			+ (items || []).map(it => '<button type="button" role="tab" class="uma-subtab' + (it.isNew ? ' uma-subtab--new' : '')
				+ (it.className ? ' ' + esc(it.className) : '') + '"'
				+ ' data-usd-act="' + esc(act) + '" data-tab-id="' + esc(String(it.id)) + '"'
				+ ' aria-selected="' + (it.selected ? 'true' : 'false') + '" tabindex="' + (it.selected ? '0' : '-1') + '"'
				+ (it.title ? ' title="' + esc(it.title) + '"' : '') + '>'
				+ '<span class="uma-subtab-label">' + esc(it.label) + '</span>'
				+ (it.count !== undefined && it.count !== null && it.count !== '' ? '<span class="uma-subtab-count">' + esc(String(it.count)) + '</span>' : '')
				+ '</button>').join('')
			+ '</div>';
	}
	/** 選んでいるタブが帯の外（スワイプの先）にあっても見える位置へ寄せる。 */
	function revealSelectedTab(root, horizontalOnly) {
		// 名前を編集中のタブは、選んでいるタブの代わりに 入力欄・✓・↩ の丸になっている（.usd-ntab--edit）ので、そちらを見える位置へ寄せる
		const editing = root && root.querySelector && root.querySelector('.usd-ntab--edit');
		const cur = editing || (root && root.querySelector && root.querySelector('.uma-subtab[aria-selected="true"]'));
		if (!horizontalOnly) {
			// Deck 単体ページのスキルセット。横は「選んだタブを帯の左端に寄せる」（inline: 'start'）
			if (cur && typeof cur.scrollIntoView === 'function') {
				try { cur.scrollIntoView({ block: 'nearest', inline: 'start' }); } catch (e) { /* 古いブラウザ */ }
			}
			return;
		}
		const strip = cur && cur.closest ? cur.closest('.uma-subtabs') : null;
		if (!strip) return;
		// 横は「選んだタブを帯の左端に寄せる」。'nearest' だと、帯の scroll-snap（タブの先頭に吸着）が、
		// 右端を見せる位置から手前のタブの先頭へ引き戻し、幅を広げた選択中のタブの後半と件数が切れて見える。
		// **scrollIntoView は使わない**。帯を含む祖先すべてをスクロールするので、表まで下がっているときに、
		// 描き直すたびにページごと帯の位置まで戻ってしまう。動かすのは帯の scrollLeft だけ。
		const item = cur.closest('.usd-ntab') || cur;
		const delta = item.getBoundingClientRect().left - strip.getBoundingClientRect().left;
		if (Math.abs(delta) > 1) strip.scrollLeft += delta;
	}
	/** フォーカスを移す。**ページは動かさない**（focus() の既定は、要素を画面に入れるためにスクロールする）。 */
	function focusNoScroll(el) {
		if (!el || typeof el.focus !== 'function') return;
		try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
	}
	/**
	 * 直前に押した操作がマウスか。小窓・貼り付け欄を開いたときに、入力欄へ focus を当てるかを決める
	 * （タッチ・ペンで当てると、入力欄に触れていないのにスマホのキーボードが出る）。押した操作の pointerType を見て、
	 * 取れないとき（キーボードで押した・記録が古い）は matchMedia('(pointer: fine)') で決める。
	 */
	const lastPointer = { type: '', at: 0 };
	const POINTER_MEMORY_MS = 3000;
	if (global.document && typeof global.document.addEventListener === 'function') {
		global.document.addEventListener('pointerdown', (e) => { lastPointer.type = e.pointerType || ''; lastPointer.at = Date.now(); }, true);
		global.document.addEventListener('keydown', () => { lastPointer.type = ''; }, true);
	}
	function openedByMouse() {
		if (lastPointer.type && Date.now() - lastPointer.at < POINTER_MEMORY_MS) return lastPointer.type === 'mouse';
		try { return !!(global.matchMedia && global.matchMedia('(pointer: fine)').matches); } catch (e) { return true; }
	}
	/** 描き直しの前に、root の中の data-usd-el="el" の入力欄に focus があったか（あったときだけ描き直しのあとに当て直す） */
	function inputFocusedIn(root, el) {
		const a = global.document.activeElement;
		return !!(root && a && root.contains(a) && a.getAttribute && a.getAttribute('data-usd-el') === el);
	}
	/**
	 * 描き直しで押したボタンが画面の中で動かないようにする。
	 * 押す前に、ボタンを探し直す手がかり（data- 属性）と画面上の位置を覚えておき、描き直したあとに同じボタンを探して、
	 * 位置のずれのぶんだけページをスクロールして打ち消す。ボタンが無くなっていたら何もしない。
	 */
	const ANCHOR_ATTRS = ['data-usd-act', 'data-member-key', 'data-tab-id', 'data-index', 'data-axis', 'data-value', 'data-skill-id', 'data-usd-info', 'data-event-key', 'data-choice', 'data-tier', 'data-usd-el'];
	function captureAnchor(el) {
		if (!el || !el.getAttribute || !el.isConnected) return null;
		// 小窓（画面に固定）の中のボタンは、ページの位置とは関係が無いので対象にしない
		if (el.closest && el.closest('.uma-overlay, .usd-roster-modal')) return null;
		let sel = el.tagName.toLowerCase();
		ANCHOR_ATTRS.forEach(a => { const v = el.getAttribute(a); if (v !== null) sel += '[' + a + '="' + String(v).replace(/"/g, '\\"') + '"]'; });
		return { sel: sel, top: el.getBoundingClientRect().top };
	}
	function restoreAnchor(anchor, roots) {
		if (!anchor || !global.document) return;
		let el = null;
		for (let i = 0; i < roots.length && !el; i++) { if (roots[i]) el = roots[i].querySelector(anchor.sel); }
		if (!el) return;
		const d = el.getBoundingClientRect().top - anchor.top;
		if (Math.abs(d) > 0.5 && typeof global.scrollBy === 'function') global.scrollBy(0, d);
	}
	/** WAI-ARIA のタブの作法（←→で隣へ、Home/End で端へ）。onSelect(id) を呼んだあと、選んだタブへフォーカスを戻す。 */
	function tabStripKeydown(ev, onSelect) {
		const strip = ev.target && ev.target.closest ? ev.target.closest('.uma-subtabs') : null;
		if (!strip) return;
		const tabs = Array.from(strip.querySelectorAll('.uma-subtab'));
		const i = tabs.indexOf(ev.target.closest('.uma-subtab'));
		if (i < 0 || tabs.length === 0) return;
		const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[ev.key];
		if (next === undefined) return;
		ev.preventDefault();
		const id = tabs[next].getAttribute('data-tab-id');
		const root = strip.parentElement;
		onSelect(id);
		const again = root && root.querySelector ? root.querySelector('.uma-subtab[data-tab-id="' + id.replace(/"/g, '\\"') + '"]') : null;
		if (again) focusNoScroll(again);
	}

	/**
	 * 名前つきのタブの帯（①本育成編成と②因子周回で同じ部品を使う）。描くのは帯だけで、
	 * 押したときの処理は呼び出し元が data-usd-act で受ける（部品はイベントを持たない）。
	 *   選んでいるタブ … 名前の右に ✎（data-usd-act="name-edit"）と ×（"name-reset"）。選んでいないタブは名前だけ。
	 *   編集中 … そのタブが 入力欄（data-usd-el="name"）・✓（"name-commit"）・↩（"name-cancel"）に変わる。
	 * items: [{ id, label, count?, selected?, isNew?, title?, className? }]
	 * o: { act, ariaLabel, el, noun（「編成」「因子周回」）, edit（編集中なら { value }）, placeholder }
	 * ✓ は「＋新規」では名前が空のあいだ押せない。ボタンは 32px 以上。
	 */
	function namedTabsHtml(items, o) {
		const opt = o || {};
		const act = opt.act || 'tab';
		const noun = opt.noun || '';
		const icon = (name) => '<i data-lucide="' + name + '" class="w-4 h-4" aria-hidden="true"></i>';
		const tab = (it) => '<button type="button" role="tab" class="uma-subtab' + (it.isNew ? ' uma-subtab--new' : '')
			+ (it.className ? ' ' + esc(it.className) : '') + '"'
			+ ' data-usd-act="' + esc(act) + '" data-tab-id="' + esc(String(it.id)) + '"'
			+ ' aria-selected="' + (it.selected ? 'true' : 'false') + '" tabindex="' + (it.selected ? '0' : '-1') + '"'
			+ (it.title ? ' title="' + esc(it.title) + '"' : '') + '>'
			+ '<span class="uma-subtab-label">' + esc(it.label) + '</span>'
			+ (it.count !== undefined && it.count !== null && it.count !== '' ? '<span class="uma-subtab-count">' + esc(String(it.count)) + '</span>' : '')
			+ '</button>';
		const iconBtn = (actName, el, label, inner, disabled) => '<button type="button" class="usd-ntab-btn" data-usd-act="' + actName + '" data-usd-el="' + el + '"'
			+ ' aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (disabled ? ' disabled' : '') + '>' + inner + '</button>';
		let h = '<div class="uma-subtabs usd-ntabs" role="tablist"' + (opt.ariaLabel ? ' aria-label="' + esc(opt.ariaLabel) + '"' : '')
			+ (opt.el ? ' data-usd-el="' + esc(opt.el) + '"' : '') + '>';
		(items || []).forEach(it => {
			if (!it.selected) { h += tab(it); return; }
			if (opt.edit) {
				const value = String(opt.edit.value === undefined || opt.edit.value === null ? '' : opt.edit.value);
				const commitLabel = it.isNew ? noun + 'を保存' : '名前を確定';
				h += '<span class="usd-ntab usd-ntab--edit" data-usd-el="tab-edit">'
					+ '<input class="usd-ntab-input" type="text" data-usd-el="name" data-usd-act="name" value="' + esc(value) + '"'
					+ ' placeholder="' + esc(opt.placeholder || '') + '" aria-label="' + esc(opt.placeholder || noun + 'の名前') + '" />'
					+ iconBtn('name-commit', 'name-commit', commitLabel, icon('check'), it.isNew && !value.trim())
					+ iconBtn('name-cancel', 'name-cancel', '編集を取り消す', icon('undo-2'))
					+ '</span>';
				return;
			}
			h += '<span class="usd-ntab usd-ntab--sel">' + tab(it)
				+ iconBtn('name-edit', 'name-edit', '名前を編集', icon('pencil'))
				+ iconBtn('name-reset', 'name-reset', noun + (it.isNew ? 'をリセット' : 'を削除'), '×')
				+ '</span>';
		});
		return h + '</div>';
	}

	/**
	 * 確認の小窓（①の × と②の × で共有）。
	 * ページに1つだけ。背景・キャンセル・Esc で閉じ、OK で o.onOk を呼ぶ。置き場所は document.body の直下
	 * （.glass-card の backdrop-filter が position: fixed の基準を変えてしまうため）。
	 *   o: { text, ariaLabel, onOk, onCancel }
	 */
	let confirmModalEl = null;
	let confirmModalKey = null;
	function closeConfirmModal() {
		if (confirmModalKey) { global.document.removeEventListener('keydown', confirmModalKey, true); confirmModalKey = null; }
		if (confirmModalEl && confirmModalEl.parentNode) confirmModalEl.parentNode.removeChild(confirmModalEl);
		confirmModalEl = null;
	}
	function openConfirmModal(o) {
		injectStyles();
		closeConfirmModal();
		const doc = global.document;
		const opener = doc.activeElement;
		const el = doc.createElement('div');
		el.className = 'usd-roster-modal';
		el.setAttribute('data-usd-el', 'confirm-modal');
		el.innerHTML = '<div class="usd-roster-modal-back" data-usd-act="confirm-cancel"></div>'
			+ '<div class="usd-roster-modal-box usd-roster-modal-box--confirm" role="alertdialog" aria-modal="true" aria-label="' + esc(o.ariaLabel || '確認') + '">'
			+ '<p class="usd-roster-confirm-text" data-usd-el="confirm-text">' + esc(o.text) + '</p>'
			+ '<div class="usd-roster-row usd-roster-confirm-btns">'
			+ '<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="confirm-cancel">やめる</button>'
			+ '<button type="button" class="uma-btn uma-btn--danger" data-usd-act="confirm-ok" data-usd-el="confirm-ok">OK</button>'
			+ '</div></div>';
		doc.body.appendChild(el);
		confirmModalEl = el;
		const finish = (ok) => {
			closeConfirmModal();
			if (ok) { if (typeof o.onOk === 'function') o.onOk(); } else if (typeof o.onCancel === 'function') o.onCancel();
			if (opener && opener.isConnected) focusNoScroll(opener);
		};
		el.addEventListener('click', (e) => {
			const b = e.target.closest ? e.target.closest('[data-usd-act]') : null;
			if (!b) return;
			const a = b.getAttribute('data-usd-act');
			if (a === 'confirm-cancel') finish(false); else if (a === 'confirm-ok') finish(true);
		});
		confirmModalKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } };
		doc.addEventListener('keydown', confirmModalKey, true);
		focusNoScroll(el.querySelector('[data-usd-el="confirm-ok"]'));
	}

	/* ============================================================
	 * マスターデータの取得・キャッシュ
	 * ============================================================ */
	// 実体は common.js の汎用フェッチ関数（fetchSkillMasterJson）に委譲する。
	// uma-skill-deck.html は common.js（OCR用の重いファイル）を読み込まないため、
	// 未ロードのときだけ同等の最小実装にフォールバックする。
	async function fetchMasterJson(url, cacheBust) {
		if (typeof global.fetchSkillMasterJson === 'function') {
			return await global.fetchSkillMasterJson(url, { cacheBust: cacheBust });
		}
		// `?` で繋ぎ足さない ―― マスターの URL には `?v=` が付いているので、`url + '?t='` だと `?v=…?t=…` になって壊れる。
		const res = await global.fetch(cacheBust ? withQuery(url, 't', Date.now()) : url);
		if (!res.ok) throw new Error('HTTP ' + res.status);
		return await res.json();
	}

	/* ------------------------------------------------------------
	 * 追加カタログの読み込み（fetch → キャッシュ → 組み込みの写し）
	 *
	 * マスターと同じ3段のフォールバック。カテゴリ名で分岐しない
	 * （EXTRA_CATALOG_SOURCES に並べたぶんだけ同じ処理を回す）。
	 * 1カテゴリが落ちても他のカテゴリは読めたぶんだけ使う。
	 * ------------------------------------------------------------ */
	/**
	 * 追加カタログの1件を、内部で持つ形に整える（`{ …正本のキー全部, id, name, category }`）。
	 *
	 * **浅いコピー。知らないキーも落とさず素通しする。** 写すキーをここに並べると、正本に項目が増えるたびに
	 * core を直すことになり、直し忘れたときに黙って落ちる。正本の入口は `npm run check:catalog` が
	 * 許可リスト方式で固めているので、想定外のキーがファイルから紛れ込むことはない。
	 *
	 * **無いものを既定値で作らない。** シナリオ因子は `tags` も `tagsPending` も持たない。
	 * 「全軸が空のタグ」は**タグを付けた結果そうなった**という別の意味を持つため
	 * （距離・脚質では「万能」、ほかの軸では「該当なし」）、
	 * タグ未設定の代わりに空のタグを作ってはいけない。
	 *
	 * `id` / `name` / `category` だけは上書きする（前2つは型をそろえるため、
	 * `category` は正本ではなく `EXTRA_CATALOG_SOURCES` の並びが正のため）。
	 */
	function toCatalogEntry(e, category) {
		return Object.assign({}, e, { id: String(e.id), name: String(e.name), category: category });
	}

	function normalizeCatalogEntries(data, category) {
		const list = (data && Array.isArray(data.entries)) ? data.entries : [];
		return list
			.filter(e => e && e.id && e.name)
			.map(e => toCatalogEntry(e, category));
	}

	/** 追加カタログ系のファイルを1つ取る（取得 → キャッシュ）。取れなければ data は null。 */
	async function fetchCatalogDoc(src, cached, forceRefresh) {
		try {
			return { data: await fetchMasterJson(withDataVersion(src.path), !!forceRefresh), from: '取得' };
		} catch (e) {
			if (cached && cached.data && cached.data[src.category]) return { data: cached.data[src.category], from: 'キャッシュ' };
		}
		return { data: null, from: '' };
	}

	/* ------------------------------------------------------------
	 * 収録データの写し（masterCache・extraCatalogCache）は、**中身が変わったときだけ書く**
	 * （2つ合わせて約48万字あり、開くたびに書き直すと重い）。
	 *
	 *   - 大きな値の形は `{"data":…,"fetchedAt":…}`（JSON.stringify と同じ字面）。
	 *   - 比べ方: 今ある値の字面が `{"data":<新しい中身>,"fetchedAt":` で始まれば、中身は同じ → 大きな値は書かない
	 *     （大きな値の fetchedAt は「その中身を書いた時刻」のまま残る）。
	 *   - 取れた時刻は `<キー>:fetchedAt` の小さな値として毎回書く（「最後に取れた時刻」）。
	 *     大きな値の書き込みに失敗したとき（容量など）は握りつぶし、小さな値も書かない
	 *     （残っている古い中身に、新しい時刻を付けないため）。
	 * ------------------------------------------------------------ */
	const CACHE_FETCHED_AT_SUFFIX = ':fetchedAt';

	function writeCacheIfChanged(key, oldRaw, data, fetchedAt) {
		try {
			const head = '{"data":' + JSON.stringify(data) + ',"fetchedAt":';
			if (typeof oldRaw !== 'string' || oldRaw.lastIndexOf(head, 0) !== 0) {
				global.localStorage.setItem(key, head + JSON.stringify(fetchedAt) + '}');
			}
			global.localStorage.setItem(key + CACHE_FETCHED_AT_SUFFIX, fetchedAt);
		} catch (e) {}
	}

	/** 写しの「最後に取れた時刻」。小さな値と大きな値の fetchedAt の新しいほう（どちらも toISOString の字面なので字の順で比べられる）。
	 *  小さな値が無ければ（前の版の写し）大きな値の fetchedAt。前の版のページが大きな値だけを書き直したときも新しいほうを出す。 */
	function cacheFetchedAt(key, cached) {
		let t = (cached && typeof cached.fetchedAt === 'string') ? cached.fetchedAt : '';
		try {
			const s = global.localStorage.getItem(key + CACHE_FETCHED_AT_SUFFIX);
			if (typeof s === 'string' && s > t) t = s;
		} catch (e) {}
		return t;
	}

	async function loadExtraCatalog(forceRefresh) {
		let cached = null, cachedRaw = null;
		try { cachedRaw = global.localStorage.getItem(STORAGE_KEY_EXTRA_CATALOG); cached = JSON.parse(cachedRaw || 'null'); } catch (e) {}
		const nextCache = {};
		const nextDocs = {};
		const entries = [];
		const sources = [];

		for (let i = 0; i < EXTRA_CATALOG_SOURCES.length; i++) {
			const src = EXTRA_CATALOG_SOURCES[i];
			const got = await fetchCatalogDoc(src, cached, forceRefresh);
			let data = got.data, from = got.from;
			let list = normalizeCatalogEntries(data, src.category);
			if (list.length === 0) {
				// 組み込みの写し。ここまで来ても空なら、そのカテゴリは今回は無いものとして進む。
				// 正本と同じ toCatalogEntry() を通す（写しにタグを持たせたときに、
				// ここだけ落ちるということが起きないように）。
				list = (EMBEDDED_EXTRA_CATALOG[src.category] || [])
					.map(e => toCatalogEntry(e, src.category));
				data = null;
				from = '組み込み';
			}
			// nextCache は localStorage へ書き戻すぶん、nextDocs は画面へ渡すぶん。
			// 組み込みの写しに落ちたときは data が null なので、生の doc は残らない
			// （呼び出し側は「読めていない」と判断できる）。
			if (data) { nextCache[src.category] = data; nextDocs[src.category] = data; }
			list.forEach(e => entries.push(e));
			sources.push({ category: src.category, count: list.length, from: from, version: (data && data.dataVersion) || '' });
		}

		extraCatalog = entries;
		extraCatalogDocs = nextDocs;
		extraCatalogMeta = { entryCount: entries.length, sources: sources };

		// 検索に出してよい拡張スキルの id。キャッシュは拡張スキルと同じ箱に入れる。読めなければ空のまま進む
		// （拡張スキルが検索に出なくなるだけ。下の emptyCategories と stale の知らせの対象に含める）
		const idsGot = await fetchCatalogDoc(SEARCHABLE_EXTENDED_IDS_SOURCE, cached, forceRefresh);
		searchableExtendedIds = new Set(((idsGot.data && idsGot.data.entries) || []).filter(e => e && e.skillId).map(e => String(e.skillId)));
		if (idsGot.data) nextCache[SEARCHABLE_EXTENDED_IDS_SOURCE.category] = idsGot.data;
		const idsSource = { category: SEARCHABLE_EXTENDED_IDS_SOURCE.category, count: searchableExtendedIds.size, from: idsGot.from, version: (idsGot.data && idsGot.data.dataVersion) || '' };
		// 検索に出さないスキル。同じキャッシュの箱。読めなければ空のまま（外さないだけなので知らせない）
		const exGot = await fetchCatalogDoc(SEARCH_EXCLUDED_SOURCE, cached, forceRefresh);
		searchExcludedIds = new Set(((exGot.data && exGot.data.entries) || []).filter(e => e && e.skillId).map(e => String(e.skillId)));
		if (exGot.data) nextCache[SEARCH_EXCLUDED_SOURCE.category] = exGot.data;
		// 逃げのときに外すスキル。同じキャッシュの箱
		const posGot = await fetchCatalogDoc(POSITION_CONDITION_SOURCE, cached, forceRefresh);
		positionSkillIds = new Set(((posGot.data && posGot.data.entries) || []).filter(e => e && e.skillId).map(e => String(e.skillId)));
		if (posGot.data) nextCache[POSITION_CONDITION_SOURCE.category] = posGot.data;

		// 1件も読めなかったカテゴリは**黙って進めない**。
		// 組み込みの写しを持たないカテゴリ（拡張スキル）では、取得にもキャッシュにも
		// 失敗すると中身が丸ごと空になる。そのまま進むと、保存済みの比較シートの行が
		// 「（不明なスキル：…）」に化けた理由が利用者にも開発者にも分からなくなる。
		const emptyCategories = sources.concat([idsSource]).filter(s => s.count === 0).map(s => s.category);
		if (emptyCategories.length > 0) {
			const msg = '収録データを読み込めませんでした（' + emptyCategories.join('・') + '）。'
				+ '通信できる状態で開き直すと直ることがあります。';
			try { global.console.warn('[UmaSkillDeck] ' + msg); } catch (e) {}
			toast(msg, 'warn');
		} else {
			/* 取れなかったが、写しがあったので中身は埋まった場合も知らせる（上の検査は「1件も読めなかったカテゴリ」しか見ない）。
			 * シナリオ因子・遺伝子は組み込みの写しで、拡張スキルは `localStorage` の写しで件数が埋まる。
			 *
			 * カテゴリ名（`scenarioFactor` など）は開発側の語なので、利用者向けの文面には出さず
			 * 開発ログにだけ出す。文面はマスターのものと揃える。 */
			const stale = sources.concat([idsSource]).filter(s => s.from !== '取得');
			if (stale.length > 0) {
				try {
					global.console.warn('[UmaSkillDeck] 収録データを取得できなかった: '
						+ stale.map(s => s.category + '←' + s.from).join(' / '));
				} catch (e) {}
				toast('収録データを取得できなかったので、前に読み込んだものを使っています。'
					+ '通信できる状態で開き直すと直ることがあります。', 'warn');
			}
		}
		writeCacheIfChanged(STORAGE_KEY_EXTRA_CATALOG, cachedRaw, nextCache, nowIso());
		return extraCatalogMeta;
	}

	/**
	 * 収録スキルデータの読み込み。
	 * 追加カタログ（EXTRA_CATALOG_SOURCES）もここで一緒に読む。呼び出し側が
	 * 別々に呼ぶ形にすると、片方を呼び忘れたページだけ保存済みシートの行が
	 * 「（不明なスキル：…）」に化けるため、入口を1つに寄せてある。
	 */
	async function loadMasterSkills(forceRefresh, masterJsonPath) {
		// 既定の並び（skill-display-order.json）は、ほかの収録データと並行して取りに行き、この関数を抜ける前に待つ（描き直しを増やさない）
		const orderLoaded = loadSkillDisplayOrder(forceRefresh);
		try { return await loadMasterSkillsBody(forceRefresh, masterJsonPath); } finally { await orderLoaded; }
	}

	/* ============================================================
	 * スキルの既定の並び（`data/skill-display-order.json`）
	 *
	 * 利用者が並べ替えを選ぶ前の並びを、ゲーム内の並びにそろえる。**各画面は compareGameOrder だけを呼ぶ**
	 * （名前の順・ID の順・データの順を画面ごとに持たない）。一覧に無いもの（受け入れ前の新スキル・カスタムスキル）は
	 * 末尾にまとめ、その中はツールの ID の順（compareSkillIds）。読めなかったときは全部が「一覧に無い」扱い（ID の順）。
	 * ============================================================ */
	const SKILL_DISPLAY_ORDER_PATH = 'data/skill-display-order.json';
	let skillDisplayPos = null;   // Map(独自ID → 位置)。読めていない間は null
	let skillDisplayOrderMeta = { loaded: false, ok: false, version: '', count: 0 };

	async function loadSkillDisplayOrder(forceRefresh) {
		try {
			const data = await fetchMasterJson(withDataVersion(SKILL_DISPLAY_ORDER_PATH), !!forceRefresh);
			const pos = new Map();
			((data && data.entries) || []).forEach(e => { if (e && typeof e.id === 'string' && !pos.has(e.id)) pos.set(e.id, pos.size); });
			if (pos.size === 0) throw new Error('empty');
			skillDisplayPos = pos;
			skillDisplayOrderMeta = { loaded: true, ok: true, version: data.dataVersion || '', count: pos.size };
		} catch (e) {
			skillDisplayPos = null;
			skillDisplayOrderMeta = { loaded: true, ok: false, version: '', count: 0 };
			try { global.console.warn('[UmaSkillDeck] スキルの既定の並びを読み込めませんでした（ツールの ID の順で並べます）。'); } catch (e2) {}
		}
		return skillDisplayOrderMeta;
	}

	/** 既定の並びの比べ方（Array.prototype.sort に渡す）。a・b は独自ID。一覧に無いものは後ろ・その中は ID の順 */
	function compareGameOrder(a, b) {
		const pa = skillDisplayPos ? skillDisplayPos.get(String(a)) : undefined;
		const pb = skillDisplayPos ? skillDisplayPos.get(String(b)) : undefined;
		if (pa !== undefined && pb !== undefined) return pa - pb;
		if (pa !== undefined) return -1;
		if (pb !== undefined) return 1;
		return compareSkillIds(String(a), String(b));
	}

	async function loadMasterSkillsBody(forceRefresh, masterJsonPath) {
		await loadExtraCatalog(forceRefresh);
		await loadRaceDistances(forceRefresh);
		await loadUpcomingRaces(forceRefresh);
		// `?v=` を付ける理由は MASTER_JSON_VERSION の説明。
		// forceRefresh のときは fetchMasterJson がさらに `&t=` を足してキャッシュを完全に避ける。
		const url = withQuery(masterJsonPath || MASTER_JSON_PATH, 'v', MASTER_JSON_VERSION);
		try {
			const data = await fetchMasterJson(url, !!forceRefresh);
			masterSkills = data.skills || [];
			masterMeta = { version: data.masterVersion || '', fetchedAt: nowIso(), source: 'network' };
			let oldRaw = null;
			try { oldRaw = global.localStorage.getItem(STORAGE_KEY_MASTER); } catch (e) {}
			writeCacheIfChanged(STORAGE_KEY_MASTER, oldRaw, data, masterMeta.fetchedAt);
			return { ok: true, source: 'network', version: masterMeta.version, count: masterSkills.length };
		} catch (e) {
			// フェッチ失敗時はキャッシュ→組み込みサンプルの順でフォールバックする。
			// **どちらに落ちたかを必ず知らせる**。黙って古い写しで動くと、「実装が間違っている」のか
			// 「古いものを見ている」のかを利用者も開発者も切り分けられない。
			try {
				const cached = JSON.parse(global.localStorage.getItem(STORAGE_KEY_MASTER) || 'null');
				if (cached && cached.data) {
					masterSkills = cached.data.skills || [];
					masterMeta = { version: (cached.data.masterVersion || '') + '（キャッシュ）', fetchedAt: cacheFetchedAt(STORAGE_KEY_MASTER, cached), source: 'cache' };
					noticeMasterFallback('cache');
					return { ok: false, source: 'cache', version: masterMeta.version, count: masterSkills.length };
				}
			} catch (e2) {}
			masterSkills = SAMPLE_MASTER_SKILLS.skills;
			masterMeta = { version: SAMPLE_MASTER_SKILLS.masterVersion + '（組み込みサンプル）', fetchedAt: nowIso(), source: 'sample' };
			noticeMasterFallback('sample');
			return { ok: false, source: 'sample', version: masterMeta.version, count: masterSkills.length };
		}
	}

	/* ============================================================
	 * レースの距離の一覧（`data/race-distances.json`）
	 *
	 * 「目標のレースの距離」の判定に使う。スキルではないので EXTRA_CATALOG_SOURCES にも
	 * TRAINING_SOURCES にも入れない（findSkill() と名前の索引に混ぜないため）。
	 * 写しもキャッシュも持たない ―― 読めなかったときは `raceDistances` を null のままにし、
	 * 入力欄を無効にして知らせる（黙って古いものや決め打ちの数字で動かない）。
	 * ============================================================ */
	const RACE_DISTANCES_PATH = 'data/race-distances.json';
	/** 根幹距離の定義（400m の倍数）。競馬の一般用語で、ゲームのスキル説明文にも明示がある。 */
	const STANDARD_DISTANCE_UNIT = 400;

	async function loadRaceDistances(forceRefresh) {
		try {
			const data = await fetchMasterJson(withDataVersion(RACE_DISTANCES_PATH), !!forceRefresh);
			const cats = (data && Array.isArray(data.distanceCategories)) ? data.distanceCategories : [];
			const dists = (data && Array.isArray(data.distances)) ? data.distances : [];
			if (cats.length === 0 || dists.length === 0) throw new Error('empty');
			raceDistances = { distanceCategories: cats, distances: dists };
			raceDistancesMeta = { loaded: true, ok: true, version: data.dataVersion || '' };
		} catch (e) {
			raceDistances = null;
			raceDistancesMeta = { loaded: true, ok: false, version: '' };
			try { global.console.warn('[UmaSkillDeck] レースの距離の一覧を読み込めなかった（目標のレースの距離は使えない）'); } catch (e2) {}
		}
		return raceDistancesMeta;
	}

	/* ============================================================
	 * これから開催されるレースの一覧（`data/upcoming-races.json`）
	 *
	 * 公式のお知らせで公開された条件だけを持つ（公開されていない項目は null）。値の語はスキルのタグと同じ
	 * （venue＝trackVenue、direction・season・weather・ground・time＝environment、surface＝バ場、distanceCategory＝距離）。
	 * course（内／外）は表示だけに使う（その条件のスキルはゲームに無い）。time は、昼のレースでナイターのスキルを外すときだけ使う。rule は特殊ルール（no_debuff）。
	 * セットに保存するのは、この行の写し（RACE_SNAPSHOT_KEYS）と元の id。一覧から消えても、セットは同じ条件で動き続ける。
	 * ============================================================ */
	const UPCOMING_RACES_PATH = 'data/upcoming-races.json';
	const RACE_SNAPSHOT_KEYS = ['name', 'date', 'dateLabel', 'venue', 'surface', 'distance', 'distanceCategory', 'direction', 'course', 'season', 'weather', 'ground', 'time', 'rule'];
	/**
	 * レースの項目と、スキルの「レース環境」（environment）のタグの値の対応。値の語はタグと同じ（check:catalog が、値がタグの選択肢に実在し、
	 * 項目に合った値であることを、この表を読んで見る）。**スキル名は書かない**（ここにあるのはタグの語だけ）。
	 */
	const RACE_ENV_FIELDS = {
		direction: ['right_turn', 'left_turn'],
		season: ['season_spring', 'season_summer', 'season_autumn', 'season_winter'],
		weather: ['weather_sunny', 'weather_cloudy', 'weather_rain', 'weather_snow'],
		ground: ['ground_good', 'ground_bad'],
		time: ['time_day', 'time_evening', 'time_night']
	};
	/**
	 * オススメサポの母集団に効かせる項目。**course（内／外）は表示だけ**（内回り・外回りを条件にするスキルはゲームに無い）。
	 * 小回り・直線コースはレースの一覧に持たせず、`data/course-conditions.json` の表で
	 * レース場・バ場・距離から決める（raceCourseMatches）。
	 * time は RACE_TIME_REJECTS の分だけ効かせる。
	 */
	const RACE_EFFECTIVE_ENV_FIELDS = ['direction', 'season', 'weather', 'ground'];
	/**
	 * 時間帯（time）で外すタグ。**昼のレースでは、ナイターのタグを持つスキルを外す**。
	 * 昼を条件にするスキルはゲームに無いので、ほかの項目のように「レースの値を含まなければ外す」とはしない（夕方・夜のレースでは外さない）。
	 */
	const RACE_TIME_REJECTS = { time_day: ['time_night'] };
	const RACE_COURSE_VALUES = ['inner', 'outer'];
	/**
	 * 特殊ルール。外すスキルは data/race-rule-skills.json の対象の一覧だけで決める。
	 * 効果タイプ（デバフ）のタグでは決めない（対象でないデバフの進化スキルは発動し、デバフのタグの無い対象もある）。
	 */
	const RACE_RULES = {
		no_debuff: { label: 'デバフなし' }
	};
	const RACE_RULE_SKILLS_PATH = 'data/race-rule-skills.json';
	/** Map: 特殊ルール → 発動しないスキルの id の Set。読めなければ null（＝特殊ルールでは外さない） */
	let raceRuleSkills = null;
	async function loadRaceRuleSkills(forceRefresh) {
		try {
			const doc = await fetchMasterJson(withDataVersion(RACE_RULE_SKILLS_PATH), !!forceRefresh);
			const out = new Map(Object.keys(doc.rules).map(k => [k, new Set(doc.rules[k].skills.map(s => String(s.skillId)))]));
			if (out.size === 0) throw new Error('empty');
			raceRuleSkills = out;
		} catch (e) {
			raceRuleSkills = null;
			try { global.console.warn('[UmaSkillDeck] 特殊ルールの対象を読み込めなかった（特殊ルールではスキルを外さない）'); } catch (e2) {}
		}
	}
	/** レースの行（またはセットに保存した写し）を、決めた形に読む。id と name が無ければ null。知らない型の項目は「公開されていない」（null）と読む（保存値は書き換えない） */
	function normalizeRaceRow(row) {
		if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id || typeof row.name !== 'string' || !row.name) return null;
		const out = { id: row.id };
		RACE_SNAPSHOT_KEYS.forEach(k => {
			const v = row[k];
			if (k === 'distance') out[k] = (typeof v === 'number' && Number.isInteger(v) && v > 0) ? v : null;
			else out[k] = (typeof v === 'string' && v) ? v : null;
		});
		return out;
	}
	/** レースの条件の短い表示（選択欄の2行目）。値の語はタグの語。スキル名ではない */
	const RACE_SHORT_LABELS = {
		right_turn: '右', left_turn: '左', inner: '内', outer: '外',
		season_spring: '春', season_summer: '夏', season_autumn: '秋', season_winter: '冬',
		weather_sunny: '晴', weather_cloudy: '曇', weather_rain: '雨', weather_snow: '雪',
		ground_good: '良', ground_bad: '道悪', time_day: '昼', time_evening: '夕方', time_night: 'ナイター'
	};
	/** タグの値の表示名（TAG_AXES の選択肢から。無ければ空） */
	function tagOptionLabel(axisKey, v) {
		const axis = TAG_AXES.find(a => a.key === axisKey);
		const o = axis && v ? axis.options.find(x => x.v === v) : null;
		return o ? o.t : '';
	}
	/** 選択欄の1行目の日付（「10/20」か、日付が決まっていなければ dateLabel） */
	function raceDateText(race) {
		const m = race && race.date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(race.date) : null;
		if (m) return Number(m[2]) + '/' + Number(m[3]);
		return (race && race.dateLabel) || '';
	}
	/**
	 * 条件の短い形（会場＋バ場＋距離。例「京都 芝2200m」、一部しか公開されていなければ「芝 中距離」）。公開されない項目は出さない。
	 * セットの帯の「レース」のボタンと、選択欄の2行目の先頭が使う
	 */
	function raceShortText(race) {
		if (!race) return '';
		const parts = [];
		const venue = tagOptionLabel('trackVenue', race.venue);
		if (venue) parts.push(venue);
		const surf = tagOptionLabel('surface', race.surface);
		if (race.distance) parts.push(surf + race.distance + 'm');
		else {
			if (surf) parts.push(surf);
			const cat = tagOptionLabel('distance', race.distanceCategory);
			if (cat) parts.push(cat);
		}
		return parts.join(' ');
	}
	/** 選択欄の2行目（公開された条件だけ。例「京都 芝2200m 右・外・秋・曇・良・昼」「芝 マイル デバフなし」）。公開されない項目は出さない */
	function raceCondText(race) {
		if (!race) return '';
		const parts = [];
		const short = raceShortText(race);
		if (short) parts.push(short);
		const env = ['direction', 'course', 'season', 'weather', 'ground', 'time'].map(k => RACE_SHORT_LABELS[race[k]] || '').filter(Boolean);
		if (env.length > 0) parts.push(env.join('・'));
		if (race.rule && RACE_RULES[race.rule]) parts.push(RACE_RULES[race.rule].label);
		return parts.join(' ');
	}
	/**
	 * データのタグ（trackVenue）には無いが、決まったレース場でだけ有効なスキル。スキルの id → 有効なレース場の値。
	 * 交流重賞○（186）・交流重賞◎（ex-0607）・交流重賞の鬼（ex-0445）は、大井・川崎・船橋・盛岡のレースでだけ有効。データ側のファイルは変えない。
	 * **raceRejectsSkill だけが読む**（レース場の決まったレースで、そのどれでもなければ外す。レース場が決まっていなければ外さない）。
	 * 緑スキル（レース条件）の候補（raceConditionSkillIds・isRaceConditionSkill）・サポカ外の項目の除外・説明の小窓・絞り込みのタグには使わない（決定 571）。
	 * 進化先（交流重賞の鬼の進化先）には広げない（決定 568）。
	 */
	const SKILL_VENUE_LIMITS = (function () {
		const kouryu = ['track_oi', 'track_kawasaki', 'track_funabashi', 'track_morioka'];
		return new Map([['186', kouryu], ['ex-0607', kouryu], ['ex-0445', kouryu]]);
	})();
	/**
	 * スキルが、そのレースのレース場で発動しえないか。**レース場が決まっていないレースでは外さない**。
	 * レース場のタグ（trackVenue）を持つスキルは、その中にレースのレース場が無ければ外す。タグに無い限定（SKILL_VENUE_LIMITS）も同じ。
	 * raceRejectsSkill を経て、オススメサポの母集団・②の追加の経路・①の表の取得の判定（filterPredicateOf）が同じこの判定を通る。
	 */
	function raceVenueRejectsSkill(skill, race) {
		if (!race || !skill || !race.venue) return false;
		const v = (skill.tags && skill.tags.trackVenue) || [];
		if (v.length > 0 && v.indexOf(race.venue) === -1) return true;
		const lim = SKILL_VENUE_LIMITS.get(skill.id);
		return !!(lim && lim.indexOf(race.venue) === -1);
	}
	/** スキルのレース環境のタグのうち、項目 f（RACE_ENV_FIELDS の名前）がレースの値と食い違うか。レースに値が無い・タグが無いときは false */
	function raceEnvRejectsSkill(skill, race, f) {
		const rv = race && race[f];
		if (!skill || !rv) return false;
		const sv = ((skill.tags && skill.tags.environment) || []).filter(x => RACE_ENV_FIELDS[f].indexOf(x) !== -1);
		return sv.length > 0 && sv.indexOf(rv) === -1;
	}
	/**
	 * スキルがそのレースで発動しえないか（オススメサポの母集団から外す規則）。**公開されていない項目では外さない**。
	 * スキルがその項目のタグを持たなければ外さない（どのレースでも）。1つでも食い違えば外す。距離・バ場は①の固定（resolvedFilterOf）で効くのでここでは見ない。
	 * 特殊ルール（no_debuff）は、対象の一覧（raceRuleSkills）にあるスキルを外す。course（内／外）は見ない（RACE_EFFECTIVE_ENV_FIELDS）。
	 * time は、昼のレースでナイターのタグを持つスキルを外す（RACE_TIME_REJECTS）。
	 */
	function raceRejectsSkill(skill, race) {
		if (!race || !skill) return false;
		const tags = skill.tags || {};
		if (raceVenueRejectsSkill(skill, race)) return true;
		const env = tags.environment || [];
		if (RACE_EFFECTIVE_ENV_FIELDS.some(f => raceEnvRejectsSkill(skill, race, f))) return true;
		// コースの形（小回り・直線コース）: そのタグを持つスキルは、表に当たらないレースで外す。
		// レース場・バ場・距離のどれかが決まっていないレースでは判定しない（null＝外さない）
		const shapes = env.filter(x => courseConditions && courseConditions.has(x));
		if (shapes.length > 0 && shapes.every(k => raceCourseMatches(k, race) === false)) return true;
		const timeOut = race.time ? (RACE_TIME_REJECTS[race.time] || []) : [];
		if (timeOut.length > 0) {
			const sv = env.filter(x => RACE_ENV_FIELDS.time.indexOf(x) !== -1);
			if (sv.indexOf(race.time) === -1 && sv.some(x => timeOut.indexOf(x) !== -1)) return true;
		}
		const banned = race.rule && raceRuleSkills ? raceRuleSkills.get(race.rule) : null;
		return !!(banned && banned.has(skill.id));
	}
	/**
	 * ②の追加の経路（条件で検索・緑スキル・テキストで検索・スクショで追加）で、スキルがセットのレース条件に合わないか。
	 * **オススメサポの母集団と同じ判定**: raceRejectsSkill（レース場・環境・時間帯・特殊ルール）に、レースで固定する距離・バ場
	 * （raceLockedFilterOf。オススメサポでは①の固定〔resolvedFilterOf〕を通して効く）を足したもの。公開されていない項目では外さない。
	 */
	function raceBlocksSkill(skill, race) {
		if (!race || !skill) return false;
		if (raceRejectsSkill(skill, race)) return true;
		const lock = raceLockedFilterOf(race);
		const keys = Object.keys(lock);
		if (keys.length === 0) return false;
		const filters = {};
		keys.forEach(k => { filters[k] = [lock[k]]; });
		return !matchesFilters(skill, filters, raceLockedTargetOf(race));
	}
	async function loadUpcomingRaces(forceRefresh) {
		try {
			const data = await fetchMasterJson(withDataVersion(UPCOMING_RACES_PATH), !!forceRefresh);
			// selectable: false の行（終わったレース）は、行は残す（保存済みのセットのレース ID が引けなくならないように）。選択欄の fillRaceList が出さないだけ。
			// セットに保存するレースの写し（RACE_SNAPSHOT_KEYS）には入れない
			const rows = (data && Array.isArray(data.races)) ? data.races.map(r => { const n = normalizeRaceRow(r); if (n && r.selectable === false) n.selectable = false; return n; }).filter(Boolean) : null;
			if (!rows) throw new Error('empty');
			upcomingRaces = rows;
		} catch (e) {
			upcomingRaces = null;
			try { global.console.warn('[UmaSkillDeck] レースの一覧を読み込めなかった（レース条件なしで動く）'); } catch (e2) {}
		}
		await Promise.all([loadCourseConditions(forceRefresh), loadRaceRuleSkills(forceRefresh)]);
		return upcomingRaces;
	}

	/* ============================================================
	 * コースの形の条件（小回り・直線コース。`data/course-conditions.json`）
	 *
	 * key はスキルのレース環境（environment）のタグの値。そのタグを持つスキルは、表に当たるレースだけで有効になる。
	 * courses の無いレース場は、すべての距離・バ場が当たる。courses のあるレース場（新潟・中山）は、バ場と距離の組み合わせが一致したときだけ当たる。
	 * **スキル名は持たない**（どのスキルが対象かはタグで決まる。◎ も同じタグを持つので同じ条件になる）。
	 * 読めなければ null（＝この条件では外さない）。
	 * ============================================================ */
	const COURSE_CONDITIONS_PATH = 'data/course-conditions.json';
	/** Map: タグの値 → [{ venue, courses: null | [{ surface, distances: number[] }] }]（データの並びのまま） */
	let courseConditions = null;
	function normalizeCourseConditions(doc) {
		const list = (doc && Array.isArray(doc.conditions)) ? doc.conditions : null;
		if (!list) return null;
		const out = new Map();
		list.forEach(c => {
			if (!c || typeof c.key !== 'string' || !c.key || !Array.isArray(c.tracks)) return;
			const tracks = c.tracks.filter(t => t && typeof t.venue === 'string' && t.venue).map(t => ({
				venue: t.venue,
				courses: Array.isArray(t.courses) ? t.courses.filter(x => x && typeof x.surface === 'string' && Array.isArray(x.distances))
					.map(x => ({ surface: x.surface, distances: x.distances.filter(d => typeof d === 'number') })) : null
			}));
			out.set(c.key, tracks);
		});
		return out.size > 0 ? out : null;
	}
	async function loadCourseConditions(forceRefresh) {
		try {
			courseConditions = normalizeCourseConditions(await fetchMasterJson(withDataVersion(COURSE_CONDITIONS_PATH), !!forceRefresh));
			if (!courseConditions) throw new Error('empty');
		} catch (e) {
			courseConditions = null;
			try { global.console.warn('[UmaSkillDeck] コースの形の条件を読み込めなかった（小回り・直線コースはレースで外さない）'); } catch (e2) {}
		}
		return courseConditions;
	}
	/**
	 * レースが、コースの形の条件 key に当たるか。true（当たる）／false（当たらない）／null（判定しない）。
	 * **レース場・バ場・距離の3つがそろったときだけ判定する**（どれかが決まっていなければ null＝新しく外さない）。
	 */
	function raceCourseMatches(key, race) {
		const tracks = courseConditions ? courseConditions.get(key) : null;
		if (!tracks || !race || !race.venue || !race.surface || !race.distance) return null;
		const t = tracks.find(x => x.venue === race.venue);
		if (!t) return false;
		if (!t.courses) return true;
		return t.courses.some(x => x.surface === race.surface && x.distances.indexOf(race.distance) !== -1);
	}
	/**
	 * スキルの説明の小窓に出す「対象レース場: …」の1行。そのスキルがコースの形のタグを持たなければ空。
	 * 例「対象レース場: 札幌・…・新潟・中山（新潟は芝1200m・…、ダート1200m・1800m／中山は…）」。レース場が1つなら「新潟（芝1000m）」
	 */
	function courseConditionText(skill) {
		const env = (skill && skill.tags && skill.tags.environment) || [];
		const key = courseConditions ? env.find(x => courseConditions.has(x)) : null;
		if (!key) return '';
		const tracks = courseConditions.get(key);
		const courseText = (t) => t.courses.map(x => tagOptionLabel('surface', x.surface) + x.distances.map(d => d + 'm').join('・')).join('、');
		const names = tracks.map(t => tagOptionLabel('trackVenue', t.venue) || t.venue);
		const limited = tracks.filter(t => t.courses);
		if (tracks.length === 1 && limited.length === 1) return '対象レース場: ' + names[0] + '（' + courseText(limited[0]) + '）';
		const notes = limited.map(t => (tagOptionLabel('trackVenue', t.venue) || t.venue) + 'は' + courseText(t));
		return '対象レース場: ' + names.join('・') + (notes.length > 0 ? '（' + notes.join('／') + '）' : '');
	}

	/** 距離 d の区分（`distanceCategories` の境目から決める）。無ければ null。 */
	function categoryOfDistance(d) {
		if (!raceDistances) return null;
		return raceDistances.distanceCategories.find(c =>
			(c.minDistance == null || d >= c.minDistance) && (c.maxDistance == null || d <= c.maxDistance)) || null;
	}

	/** 選んだ区分に実在する距離の一覧（区分だけを選んだときに、全体にかかる限定と突き合わせる相手）。 */
	function distancesInCategories(categoryKeys) {
		if (!raceDistances) return [];
		return raceDistances.distances.filter(x => categoryKeys.includes(x.category)).map(x => x.distance);
	}

	/**
	 * スキルの `raceDistance`（レースの距離の限定）に、距離 d が当たるか。min・max は両端を含む。
	 *
	 * 範囲（min・max）と根幹距離（standardDistance）の両方を持つ行は、`standardDistanceScope` が "part" のとき、
	 * **範囲に当たれば合う**。根幹距離は追加の効果にだけかかる条件なので、合う・合わないの判定には使わない。
	 * "all" を持つ行はまだ無く、決まりも無い（受け入れるときに決める）。
	 */
	function raceDistanceMatches(rd, d) {
		if (!rd) return false;
		const inRange = (rd.min == null || d >= rd.min) && (rd.max == null || d <= rd.max);
		if (typeof rd.standardDistance === 'boolean') {
			if ((rd.min != null || rd.max != null) && rd.standardDistanceScope === 'part') return inRange;
			return (d % STANDARD_DISTANCE_UNIT === 0) === rd.standardDistance;
		}
		return inRange;
	}

	/**
	 * 「目標のレースの距離」の入力を評価する。
	 * 返すのは `{ state, distance, category, message }`。state は
	 *   'empty'       … 何も入っていない（条件なし）
	 *   'unavailable' … レースの一覧を読めていない（入力欄は無効）
	 *   'invalid'     … 数字でない
	 *   'noRace'      … その距離のレースが無い
	 *   'mismatch'    … 選んだ区分と合わない（マイル＋2400 など）
	 *   'ok'          … 使える（distance・category が入る）
	 * **エラーのときは d を使わずに絞る**（呼び出し側は state が 'ok' のときだけ d を渡す）。
	 * 正規化: 全角の数字・「m」・カンマ・空白を落とす。数字を自由に入れる形で、ゲームの距離の範囲では弾かない
	 * （実在するかはレースの一覧で見る）。
	 */
	function evaluateTargetDistance(text, selectedCategoryKeys) {
		const raw = String(text == null ? '' : text);
		if (raw.trim() === '') return { state: 'empty', distance: null, category: null, message: '' };
		if (!raceDistances) return { state: 'unavailable', distance: null, category: null, message: 'レースの一覧を読み込めなかったので、目標の距離は使えません' };
		const digits = raw.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFF10 + 0x30))
			.replace(/[mMｍＭ,，、\s]/g, '');
		if (!/^\d+$/.test(digits)) return { state: 'invalid', distance: null, category: null, message: '距離は数字で入れてください' };
		const d = Number(digits);
		if (!raceDistances.distances.some(x => x.distance === d)) return { state: 'noRace', distance: d, category: null, message: 'この距離のレースはありません' };
		const category = categoryOfDistance(d);
		if (!category) return { state: 'noRace', distance: d, category: null, message: 'この距離のレースはありません' };
		const selected = selectedCategoryKeys || [];
		const others = selected.filter(k => k !== category.key);
		if (others.length > 0) {
			const axis = TAG_AXES.find(a => a.targetDistance);
			const names = others.map(k => (axis ? tagLabel(axis.key, k) : k)).join('・');
			return { state: 'mismatch', distance: d, category: category,
				message: d + 'm は' + category.name + 'のレースです。選んだ区分（' + names + '）と合いません' };
		}
		return { state: 'ok', distance: d, category: category, message: '' };
	}

	/** 古い写し・組み込みサンプルに落ちたことを、開発ログと利用者の両方へ出す。 */
	function noticeMasterFallback(source) {
		const msg = MASTER_FALLBACK_NOTICE[source];
		if (!msg) return;
		try { global.console.warn('[UmaSkillDeck] ' + msg + '（source=' + source + '）'); } catch (e) {}
		toast(msg, 'warn');
	}

	/* ============================================================
	 * 収録データ（育成ウマ娘・サポートカード・イベントスキル）
	 *
	 * 追加カタログ（EXTRA_CATALOG_SOURCES）とは別に扱う。あちらは
	 * 「比較シートの行になりうるもの＝スキル」で、こちらは「スキルを供給する側」。
	 * 一緒にすると findSkill() と名前の索引にカード名・ウマ娘名が混ざる。
	 *
	 * **起動時には読まない。** これを必要とする画面が loadTrainingSources() を
	 * 呼んだときだけ読む（比較シートの行にはならないので、読み忘れても
	 * 保存済みのデータが化けることはない）。
	 * ============================================================ */
	const TRAINING_SOURCES = [
		{ key: 'trainingUmamusume', path: 'data/training-umamusume.json' },
		{ key: 'supportCard', path: 'data/support-cards.json' },
		{ key: 'supportCardEventSkill', path: 'data/support-card-event-skills.json' },
		// キャラクター共通のイベント。キャラクター名（charaName）を鍵に、1人に1回だけ書く
		{ key: 'characterEventSkill', path: 'data/character-event-skills.json' },
		{ key: 'trainingEventSkill', path: 'data/training-event-skills.json' }
	];

	/**
	 * 収録データを読む。キャッシュも組み込みの写しも持たない（件数が多く、
	 * 保存済みのデータが化ける類のものでもないため）。読めなければそのキーは空のまま返し、
	 * 呼び出し側が「読み込めませんでした」と出せるように meta に残す。
	 */
	async function loadTrainingSources(forceRefresh) {
		const next = {};
		const sources = [];
		for (let i = 0; i < TRAINING_SOURCES.length; i++) {
			const src = TRAINING_SOURCES[i];
			try {
				const data = await fetchMasterJson(withDataVersion(src.path), !!forceRefresh);
				next[src.key] = data;
				sources.push({ key: src.key, count: (data && data.entries ? data.entries.length : 0), version: (data && data.dataVersion) || '', ok: true });
			} catch (e) {
				next[src.key] = null;
				sources.push({ key: src.key, count: 0, version: '', ok: false });
			}
		}
		trainingSources = next;
		trainingMeta = { loaded: true, sources: sources };
		const failed = sources.filter(s => !s.ok).map(s => s.key);
		if (failed.length > 0) {
			const msg = '収録データを読み込めませんでした（' + failed.join('・') + '）。';
			try { global.console.warn('[UmaSkillDeck] ' + msg); } catch (e) {}
			toast(msg, 'warn');
		}
		return trainingMeta;
	}

	/**
	 * 画面に出す名前。二つ名には重複があるので（同じ二つ名の別のウマ娘がいる）、
	 * **必ず二つ名とウマ娘名の両方**を出す。育成ウマ娘・サポートカードで共通。
	 */
	function formatEntryLabel(entry) {
		if (!entry) return '';
		const title = entry.title ? '[' + entry.title + ']' : '';
		return title + (groupNameOf(entry) || entry.charaName || '');
	}
	/**
	 * 選択済みの欄に出す短い名前＝**二つ名を落としてウマ娘名だけ**。
	 * 選ぶミニウィンドウと凡例は正式名称（上）のまま。同じウマ娘の別のカードを同時に選ぶと区別がつかなくなるが、
	 * 編成の文脈で把握できるという割り切りで、特別な処理は入れない。ウマ娘名が無い行は正式名称に落とす。
	 */
	function formatEntryShortLabel(entry) {
		if (!entry) return '';
		return groupNameOf(entry) || entry.charaName || formatEntryLabel(entry);
	}
	/**
	 * グループのサポートカードの正式な名称。**グループのカードの名前はキャラクター名ではなく
	 * グループのサポートカード名**なので、画面にはこれを出す（上の2つは「ウマ娘名」の代わりにこれを使う）。
	 * `charaName`（代表者）は共通イベントとの紐づけにだけ使う。
	 * グループでないカード・名称の入っていないグループのカードは空文字（＝charaName を出す）。
	 */
	function groupNameOf(entry) {
		if (!entry || entry.isGroup !== true || typeof entry.groupName !== 'string') return '';
		return entry.groupName.trim();
	}

	/** 育成ウマ娘のイベントの行。鍵は umaId。entries に無い衣装（新しい衣装）は null＝イベント無しとして動く。名前だけ分かっているスキルは unplaced（サポートカードと同じく△） */
	function findUmaEventRow(umaId) {
		const doc = trainingSources.trainingEventSkill;
		const rows = (doc && doc.entries) || [];
		return rows.find(r => r && r.umaId === umaId) || null;
	}

	function findEventRow(cardId) {
		const doc = trainingSources.supportCardEventSkill;
		const rows = (doc && doc.entries) || [];
		return rows.find(r => r && r.cardId === cardId) || null;
	}

	/**
	 * イベントスキルの状態。'done'（確かめた）/ 'none'（無いと確かめた）/
	 * 'seeded'（シートから取り込んだまま。スキルは分かっているが、何回目か・選択肢・レベルは未確認）/
	 * 'pending'（未確認＝行が無い）。
	 * 'done' の行は、名前だけ分かっているスキル（unplaced）を chain と一緒に持ってよい（その分は △）
	 */
	function eventStatusOf(cardId) {
		const row = findEventRow(cardId);
		return row ? row.status : 'pending';
	}

	/** イベントの選択肢の結果の数の最大（結果を持たない選択肢は 0） */
	function eventMaxResults(ev) {
		return ((ev && ev.choices) || []).reduce((m, c) => Math.max(m, (c && Array.isArray(c.results)) ? c.results.length : 0), 0);
	}
	/**
	 * そのイベントで使う結果の位置（0始まり。roster.resultPicks の値）。**条件文のあるイベント（着順系）は常に 0**（結果1）。ただし結果が確率で決まる目印（randomResult: true）のあるイベントは、条件文があっても切り替える。
	 * 知らない鍵・整数でない・負・0・イベントのどの選択肢の結果数も超える値は無効＝0（保存値は書き換えない）。
	 */
	function resultPosOf(ev, eventKey, evOpts) {
		const picks = evOpts && evOpts.resultPicks;
		if (!picks || typeof picks !== 'object' || !ev) return 0;
		if (typeof ev.condition === 'string' && ev.condition !== '' && ev.randomResult !== true) return 0;
		if (!Object.prototype.hasOwnProperty.call(picks, eventKey)) return 0;
		const v = picks[eventKey];
		if (!Number.isInteger(v) || v < 1) return 0;
		return v < eventMaxResults(ev) ? v : 0;
	}
	/**
	 * 結果の切り替えを持つイベントか: 条件文が無く（結果が確率で決まる目印 randomResult: true のあるイベントは、条件文があってもよい）、結果が2つ以上ある選択肢があり、そのどれかで結果によって中身（スキル id か Lv）が違う。
	 * 中身がどの結果でも同じなら false（切り替えを出さない）。
	 */
	function eventHasResultSwitch(ev) {
		if (!ev || (typeof ev.condition === 'string' && ev.condition !== '' && ev.randomResult !== true)) return false;
		const keyOf = (list) => (list || []).filter(r => r && r.skillId).map(r => r.skillId + ':' + (Number.isInteger(r.hintLevel) ? r.hintLevel : '')).sort().join(',');
		return (ev.choices || []).some(c => Array.isArray(c && c.results) && c.results.length >= 2 && c.results.some(r => keyOf(r) !== keyOf(c.results[0])));
	}

	/**
	 * 取得の切り替えで選んだ段階の番号（0始まり。roster.acquirePicks = { イベントの鍵: 段階の番号 }）。
	 * データの acquireMode が "user"（ユーザー選択次第）のイベントだけが持つ。選んでいない（または保存値が無効）なら null。
	 * 段階は acquireOptions の要素の番号。acquireOptions が無い（段階なしの）イベントは番号 0 だけが有効。
	 * 範囲外・小数・負・文字列・配列・知らない鍵は無効（＝未選択。保存値は書き換えない）。**true は番号 0 として読む**（古い保存値との互換）。
	 */
	function acquireStageOf(ev, eventKey, evOpts) {
		if (!ev || ev.acquireMode !== 'user') return null;
		const picks = evOpts && evOpts.acquirePicks;
		if (!picks || typeof picks !== 'object' || Array.isArray(picks)) return null;
		if (!Object.prototype.hasOwnProperty.call(picks, eventKey)) return null;
		const v = picks[eventKey];
		const count = Array.isArray(ev.acquireOptions) ? ev.acquireOptions.length : 1;
		if (v === true) return 0;
		return (Number.isInteger(v) && v >= 0 && v < count) ? v : null;
	}
	/**
	 * そのイベントを「起きたもの」として数えるか。acquireMode が "user" のイベントは、有効な段階の番号が入っているときだけ数える（既定は未選択＝数えない）。
	 * acquireMode が "fixed" のイベントと、acquireMode の無いイベントは常に数える。
	 */
	function acquiredOf(ev, eventKey, evOpts) {
		if (!ev || ev.acquireMode !== 'user') return true;
		return acquireStageOf(ev, eventKey, evOpts) !== null;
	}

	/**
	 * そのカードのイベントで得られるスキルを、編成の見方で返す。
	 * 返り値は [{ skillId, name, sure }]。sure が true なら●（得られる。「本育成スキルを除外する」で外す）、
	 * false なら△（出すが外さない）。未確認・無しなら空配列。
	 *   - 選択肢が1つのイベント … 成功側が●
	 *   - 選択肢が2つ以上のイベント … evOpts で選んだ（または自動・既定で選ばれた）選択肢があれば、その成功側だけが●。無ければ
	 *     各選択肢の成功側が△で、**すべての選択肢の成功側に入っているもの**だけ●（どれを選んでも得られる）
	 *   - 'seeded'（取り込んだまま） … 全部△。'done' の行の unplaced（名前だけ分かっているスキル）も△
	 *   - 失敗側にだけあるスキルは出さない
	 * 同じスキルが複数のイベントから来たら、どこか1つでも●なら●。
	 */
	function getEventSkillsOf(cardId, evOpts) {
		return eventRowSkills(findEventRow(cardId), 'chain', evOpts);
	}

	/** そのカードのイベントの、イベントごとの出現（スキルPt の由来。eventRowOccurrences を参照）。 */
	function getEventOccurrencesOf(cardId, evOpts) {
		return eventRowOccurrences(findEventRow(cardId), 'chain', 'card:' + cardId, evOpts);
	}

	/**
	 * イベントの行（カードの連続イベントの行・キャラクター共通のイベントの行）から、編成の見方でスキルを引く。
	 * eventsKey は回の並びを持つキー（カードは 'chain'、キャラクターは 'events'）。回の中身の形と●・△の決まりは同じ。
	 *
	 * 返り値は skillId が鍵の1行（sure は「どこか1か所でも●なら●」）。
	 * 元になる「イベントごとの出現」は eventRowOccurrences() が持つ。
	 */
	function eventRowSkills(row, eventsKey, evOpts) {
		const out = new Map();
		// 選択を効かせるときは、出現の eventKey が保存の鍵と同じになるよう keyBase を渡す
		eventRowOccurrences(row, eventsKey, evOpts && evOpts.keyBase ? evOpts.keyBase : '', evOpts).forEach(o => {
			const cur = out.get(o.skillId);
			if (cur) { if (o.sure) cur.sure = true; return; }
			out.set(o.skillId, { skillId: o.skillId, name: o.name, sure: !!o.sure });
		});
		return Array.from(out.values());
	}

	/**
	 * イベントの行から、**イベントごとの出現**を引く（スキルPt の計算が由来として使う）。
	 * 返り値は [{ skillId, name, sure, hintLevel, eventKey }]。
	 *   - eventKey … どのイベントか（`keyBase + '#' + 回の並びの位置`。unplaced は `keyBase + '#seeded'`）。
	 *     **同じイベントの中の複数の選択肢に同じスキルがあっても、1行にまとめる**（hintLevel はその中の最大、sure は「どれかで●なら●」）。
	 *     別のイベントに同じスキルがあれば、別の行（スキルPt では加算する）。
	 *   - hintLevel … 数（0以上の整数）。取り込んだまま（seeded）など、レベルを持たないものは null。
	 * ●・△の決まりは eventRowSkills と同じ（選択肢が1つなら成功側が●／2つ以上なら、すべての選択肢の成功側に入るものだけ●・ほかは△／
	 * seeded と、done の行の unplaced は全部△）。
	 */
	function eventRowOccurrences(row, eventsKey, keyBase, evOpts) {
		if (!row) return [];
		const out = [];
		const levelOf = (ref) => (Number.isInteger(ref && ref.hintLevel) && ref.hintLevel >= 0 ? ref.hintLevel : null);
		// 1つのイベントの中で、スキルごとに1行へまとめる
		const pushEvent = (eventKey, refs) => {
			const byId = new Map();
			refs.forEach(({ ref, sure }) => {
				if (!ref || !ref.skillId) return;
				const cur = byId.get(ref.skillId);
				const lv = levelOf(ref);
				if (cur) {
					if (sure) cur.sure = true;
					if (lv !== null && (cur.hintLevel === null || lv > cur.hintLevel)) cur.hintLevel = lv;
					return;
				}
				byId.set(ref.skillId, { skillId: ref.skillId, name: ref.name, sure: !!sure, hintLevel: lv, eventKey: eventKey });
			});
			byId.forEach(v => out.push(v));
		};
		if (row.status === 'done') {
			(row[eventsKey] || []).forEach((ev, idx) => {
				// 取得の切り替え（roster.acquirePicks）: acquireMode が "user" のイベントは、有効な段階を選んでいなければ起きなかったものとして何も数えない
				if (!acquiredOf(ev, keyBase + '#' + idx, evOpts)) return;
				// 段階（acquireOptions）を持つイベントは、選んだ段階のスキルだけを数える（成功側と同じく●）。段階が無ければ choices・結果で数える
				const stage = acquireStageOf(ev, keyBase + '#' + idx, evOpts);
				if (stage !== null && Array.isArray(ev.acquireOptions)) {
					pushEvent(keyBase + '#' + idx, ((ev.acquireOptions[stage] && ev.acquireOptions[stage].skills) || []).map(ref => ({ ref: ref, sure: true })));
					return;
				}
				// 結果の切り替え（roster.resultPicks）: そのイベントの結果の位置を全選択肢に当てる（既定は 0＝結果1）
				const rpos = resultPosOf(ev, keyBase + '#' + idx, evOpts);
				const sides = ((ev && ev.choices) || []).map(c => eventChoiceSkillsAt(c, rpos));
				const refs = [];
				// 選んだ（または既定で選ばれた）選択肢があるイベント:その成功側だけが●。ほかの選択肢だけのスキルは出ない
				const pick = resolveEventChoice(sides, keyBase + '#' + idx, evOpts, ev);
				if (pick) { sides[pick.index].forEach(ref => refs.push({ ref: ref, sure: true })); }
				else if (sides.length === 1) { sides[0].forEach(ref => refs.push({ ref: ref, sure: true })); }
				else {
					const inEvery = id => sides.every(side => side.some(ref => ref && ref.skillId === id));
					sides.forEach(side => side.forEach(ref => refs.push({ ref: ref, sure: !!(ref && inEvery(ref.skillId)) })));
				}
				pushEvent(keyBase + '#' + idx, refs);
			});
		}
		// 名前だけ分かっているスキル。確かめた回（chain）と同じ行にあってもよい
		if (row.status === 'seeded' || row.status === 'done') pushEvent(keyBase + '#seeded', (row.unplaced || []).map(ref => ({ ref: ref, sure: false })));
		return out;
	}

	/**
	 * 選択肢が2つ以上あるイベントの、選ぶべき選択肢を決める。
	 *   evOpts.choices … 利用者が選んだもの { eventKey: 選択肢の位置 }（編成の eventChoices）。指す先が無い値は無効
	 *   evOpts.autoChoose … 既定を決めるか。**残るスキル（evOpts.isWanted を通るもの）を成功側に持つ選択肢が1つだけ**のとき、それを選んだものとして扱う
	 *   evOpts.isWanted … 絞り込みの述語（無ければ全部残る）
	 *   ev … イベントの行。任意項目 defaultChoice（選択肢の番号・1始まり）があれば、利用者が選ぶ前から、その選択肢を選んだものとして扱う
	 *        （「！」も未選択にも数えない）。利用者が外したときは EVENT_CHOICE_NONE を保存して、既定に戻さない。
	 * 返り値は { index, auto, byDefault } か null（未選択）。
	 */
	const EVENT_CHOICE_NONE = -1;
	const warnedDefaultChoice = new Set();
	/**
	 * イベントの既定の選択肢（defaultChoice。1始まり）を 0始まりの位置にして返す。無い・範囲外・整数でないときは -1（範囲外などは警告を1回だけ出す）。
	 * 選択肢が1つ以下のイベントでは意味が無いので、-1。
	 */
	function eventDefaultIndex(ev, count) {
		if (!ev || ev.defaultChoice === undefined || ev.defaultChoice === null) return -1;
		const d = ev.defaultChoice;
		if (!Number.isInteger(d) || d < 1 || d > count) {
			const key = String(ev.eventName || ev.name || '') + '|' + String(d) + '|' + count;
			if (!warnedDefaultChoice.has(key)) {
				warnedDefaultChoice.add(key);
				try { global.console.warn('[UmaSkillDeck] defaultChoice が選択肢の範囲外のため無視した（' + String(d) + '／選択肢' + count + '）'); } catch (e) {}
			}
			return -1;
		}
		return count >= 2 ? d - 1 : -1;
	}
	/** イベントの行に、自動で選ばない印（任意項目 manualChoice が true）があるか。データ（support-card-event-skills の chain の step）で決める */
	function isManualChoiceEvent(ev) { return !!(ev && ev.manualChoice === true); }
	function resolveEventChoice(sides, eventKey, evOpts, ev) {
		if (!evOpts || sides.length < 2) return null;
		const chosen = evOpts.choices && evOpts.choices[eventKey];
		const def = eventDefaultIndex(ev, sides.length);
		if (Number.isInteger(chosen) && chosen >= 0 && chosen < sides.length) return { index: chosen, auto: false };
		if (def >= 0) return chosen === EVENT_CHOICE_NONE ? null : { index: def, auto: false, byDefault: true };
		// 自動で選ばない印（manualChoice）のあるイベントは、残るスキルを持つ選択肢が1つでも自動にしない
		if (evOpts.autoChoose && !isManualChoiceEvent(ev)) {
			const has = (side) => side.some(ref => ref && ref.skillId && findSkill(ref.skillId) && (!evOpts.isWanted || evOpts.isWanted(ref.skillId)));
			const cands = [];
			sides.forEach((side, i) => { if (has(side)) cands.push(i); });
			if (cands.length === 1) return { index: cands[0], auto: true };
		}
		return null;
	}

	/**
	 * イベントの行から、**選べるイベント**（選択肢が2つ以上あり、どれかの成功側にスキルがあるもの）を並べる。
	 * 返り値は [{ eventKey, index, step, choices: [{ index, skills: [{ skillId, name, hintLevel }] }], chosen, auto }]。
	 * 回の名前・順序・選択肢の持ち方はデータに合わせる（名前を決め打ちしない）。seeded・none・pending は空。
	 */
	function eventRowChoiceEvents(row, eventsKey, keyBase, evOpts) {
		if (!row || row.status !== 'done') return [];
		const out = [];
		(row[eventsKey] || []).forEach((ev, idx) => {
			// 結果の切り替え: 小窓に出すかどうかは結果1で決め（切り替えで消えて戻せなくならないように）、中身は選んだ結果の位置のもの
			// 段階（acquireOptions）を持つイベントは、acquireOptions だけを選択のボタンにする。choices は出さず、「選択肢の未選択」にも数えない
			if (ev && Array.isArray(ev.acquireOptions)) return;
			const rpos = resultPosOf(ev, keyBase + '#' + idx, evOpts);
			const sides = ((ev && ev.choices) || []).map(c => eventChoiceSkillsAt(c, rpos));
			if (sides.length < 2) return;
			const listSides = rpos === 0 ? sides : ((ev && ev.choices) || []).map(c => eventChoiceSkillsAt(c, 0));
			const choices = sides.map((side, i) => {
				const raw = (ev.choices || [])[i] || {};
				const c = { index: i, skills: side.filter(ref => ref && ref.skillId && findSkill(ref.skillId))
					.map(ref => ({ skillId: ref.skillId, name: ref.name, hintLevel: (Number.isInteger(ref.hintLevel) && ref.hintLevel >= 0) ? ref.hintLevel : null })) };
				// シナリオのイベントの選択肢は、名前（キャラクター）と、編成にいるかどうか（linked／unlinked）を持つ
				if (typeof raw.label === 'string' && raw.label) c.label = raw.label;
				if (raw.state === 'linked' || raw.state === 'unlinked') c.state = raw.state;
				return c;
			});
			if (!listSides.some(side => side.some(ref => ref && ref.skillId && findSkill(ref.skillId)))) return;
			const eventKey = keyBase + '#' + idx;
			const pick = resolveEventChoice(sides, eventKey, evOpts, ev);
			// 選ぶ必要があるか。絞り込み後に残るスキルを成功側に持つ選択肢が2つ以上あるイベントだけ「選ぶ必要あり」。
			// 1つなら自動（resolveEventChoice）、0なら不要。pending は「選ぶ必要があるのに、まだ選んでいない」（「!」と「未選択N件」に数える）
			const isWanted = evOpts && typeof evOpts.isWanted === 'function' ? evOpts.isWanted : null;
			const wantedChoices = choices.filter(c => c.skills.some(s => !isWanted || isWanted(s.skillId))).length;
			out.push({ eventKey: eventKey, index: idx, step: (ev && Number.isInteger(ev.step)) ? ev.step : null, choices: choices,
				// 何も選んでいない（起きないものとして数えない）取得の切り替えのイベントは、選ぶ必要が無いので pending にしない（未確認の数は acquireEvents 側が持つ）
				// 自動で選ばない印（manualChoice）のあるイベントは、残るスキルを持つ選択肢が1つ以上なら「選ぶ必要あり」（0なら不要のまま）
				wantedChoices: wantedChoices, pending: !pick && wantedChoices >= (isManualChoiceEvent(ev) ? 1 : 2) && acquiredOf(ev, eventKey, evOpts),
				name: (ev && typeof ev.name === 'string') ? ev.name : null, when: (ev && typeof ev.when === 'string') ? ev.when : null,
				// キャラクター共通のイベントの固定の印（見出しを「固定イベント（when）」にする）
				fixed: !!(ev && ev.fixed === true),
				eventName: (ev && typeof ev.eventName === 'string') ? ev.eventName : null, condition: (ev && typeof ev.condition === 'string') ? ev.condition : '',
				chosen: pick ? pick.index : null, auto: !!(pick && pick.auto), byDefault: !!(pick && pick.byDefault), defaultIndex: eventDefaultIndex(ev, sides.length) });
		});
		return out;
	}

	/**
	 * イベントの行から、**読み取り専用で見せるイベント**（選択肢が1つで、条件文が空でないもの）を並べる。
	 * 選ぶものではないので、選択の鍵・pending・未選択の数には関わらない（res.events には入れない）。
	 * 返り値は [{ eventKey, index, eventName, condition, skills: [{ skillId, name, hintLevel }] }]。結果が分かれるものは先頭の結果だけ。
	 */
	function eventRowInfoEvents(row, eventsKey, keyBase, evOpts) {
		if (!row || row.status !== 'done') return [];
		const out = [];
		(row[eventsKey] || []).forEach((ev, idx) => {
			const choices = (ev && ev.choices) || [];
			if (choices.length !== 1 || typeof ev.condition !== 'string' || ev.condition === '') return;
			// 取得の切り替え（acquireMode が "user"）のイベントは、読み取り専用にせず acquireEvents の箱で出す
			if (ev.acquireMode === 'user') return;
			// 結果が確率で決まる目印（randomResult）のあるイベントは、結果の切り替えの箱（条件文つき）で出す
			if (eventHasResultSwitch(ev)) return;
			// 条件文のあるイベントは resultPosOf が常に 0（結果1）を返す（目印のあるものを除く）
			const skills = eventChoiceSkillsAt(choices[0], resultPosOf(ev, keyBase + '#' + idx, evOpts)).filter(ref => ref && ref.skillId && findSkill(ref.skillId))
				.map(ref => ({ skillId: ref.skillId, name: ref.name, hintLevel: (Number.isInteger(ref.hintLevel) && ref.hintLevel >= 0) ? ref.hintLevel : null }));
			out.push({ eventKey: keyBase + '#' + idx, index: idx, eventName: typeof ev.eventName === 'string' ? ev.eventName : null, condition: ev.condition, skills: skills });
		});
		return out;
	}
	/**
	 * イベントの行から、**結果の切り替えを持つイベント**を並べる。小窓が結果ボタンの箱を出すのに使う。
	 * 条件文があるイベント（着順系）・結果が1つだけのイベント・どの結果でも中身が同じイベントは含めない（eventHasResultSwitch）。
	 * 選択肢が1つのイベントも、2つ以上のイベントも含める（後者は「選べるイベント」の箱の中にも結果ボタンを出すため）。
	 * 返り値は [{ eventKey, index, step, name, when, eventName, count, pos, multi, byChoice: [ null | [ [{ skillId, name, hintLevel }, …] × 結果の数 ] ] }]。
	 * pos は選んでいる結果の位置（無効な保存値は 0）。byChoice は選択肢ごとの、結果ごとのスキル（スキルを引けないものは除く）。
	 * **選ぶ必要・未選択の数には関わらない**（既定は結果1で、未選択が無い）。
	 */
	function eventRowResultEvents(row, eventsKey, keyBase, evOpts) {
		if (!row || row.status !== 'done') return [];
		const out = [];
		(row[eventsKey] || []).forEach((ev, idx) => {
			if (!eventHasResultSwitch(ev)) return;
			const eventKey = keyBase + '#' + idx;
			const refOf = (ref) => ({ skillId: ref.skillId, name: ref.name, hintLevel: (Number.isInteger(ref.hintLevel) && ref.hintLevel >= 0) ? ref.hintLevel : null });
			const byChoice = (ev.choices || []).map(c => (c && Array.isArray(c.results))
				? c.results.map(r => (r || []).filter(ref => ref && ref.skillId && findSkill(ref.skillId)).map(refOf)) : null);
			out.push({ eventKey: eventKey, index: idx, step: Number.isInteger(ev.step) ? ev.step : null,
				name: typeof ev.name === 'string' ? ev.name : null, when: typeof ev.when === 'string' ? ev.when : null, fixed: ev.fixed === true,
				eventName: typeof ev.eventName === 'string' ? ev.eventName : null, condition: typeof ev.condition === 'string' ? ev.condition : '', count: eventMaxResults(ev),
				pos: resultPosOf(ev, eventKey, evOpts), multi: (ev.choices || []).length >= 2, byChoice: byChoice });
		});
		return out;
	}
	/**
	 * イベントの行から、**取得の切り替えを持つイベント**（acquireMode が "user"。ユーザー選択次第）を並べる。小窓が段階（または条件）のボタンを出すのに使う。
	 * 選択肢が1つのイベントも、2つ以上のイベントも含める。返り値は
	 * [{ eventKey, index, step, eventName, condition, note, staged, options, stage, acquired, unseen, multi, skills }]。
	 *   staged … acquireOptions（段階）を持つか／options … ボタンにする段階 [{ label, skills: [{ skillId, name, hintLevel }] }]。
	 *     段階を持つイベントは acquireOptions の要素の並び（条件のゆるい順）。持たないイベントは、条件文をラベルにした1つ（スキルは choices・結果で数えているもの）
	 *   stage … 選んでいる段階の番号（0始まり）か null（未選択）／acquired … stage が null でないか（acquireStageOf）／unseen … 未選択で、キャラクターの小窓をまだ開いていない（evOpts.acquireSeen が false のとき）
	 *   multi … ゲーム内の選択肢が2つ以上で、段階を持たないか（選択肢のボタンを別に出す）／skills … 段階を持たないイベントの、数えているスキル（choices が複数なら全選択肢の分を、スキルごとに最大の Lv でまとめる）
	 * **数え方には関わらない**（数えるかどうかは acquiredOf・acquireStageOf が eventRowOccurrences で決める）。
	 */
	function eventRowAcquireEvents(row, eventsKey, keyBase, evOpts) {
		if (!row || row.status !== 'done') return [];
		const out = [];
		const refOf = (ref) => ({ skillId: ref.skillId, name: ref.name, hintLevel: (Number.isInteger(ref.hintLevel) && ref.hintLevel >= 0) ? ref.hintLevel : null });
		(row[eventsKey] || []).forEach((ev, idx) => {
			if (!ev || ev.acquireMode !== 'user') return;
			const eventKey = keyBase + '#' + idx;
			const choices = ev.choices || [];
			const staged = Array.isArray(ev.acquireOptions);
			const condition = typeof ev.condition === 'string' ? ev.condition : '';
			const merged = new Map();
			let options;
			if (staged) {
				options = ev.acquireOptions.map(o => ({ label: (o && typeof o.label === 'string') ? o.label : '', skills: ((o && o.skills) || []).filter(ref => ref && ref.skillId && findSkill(ref.skillId)).map(refOf) }));
			} else {
				const pos = resultPosOf(ev, eventKey, evOpts);
				choices.forEach(c => eventChoiceSkillsAt(c, pos).forEach(ref => {
					if (!ref || !ref.skillId || !findSkill(ref.skillId)) return;
					const lv = (Number.isInteger(ref.hintLevel) && ref.hintLevel >= 0) ? ref.hintLevel : null;
					const cur = merged.get(ref.skillId);
					if (!cur) merged.set(ref.skillId, { skillId: ref.skillId, name: ref.name, hintLevel: lv });
					else if (lv !== null && (cur.hintLevel === null || lv > cur.hintLevel)) cur.hintLevel = lv;
				}));
				options = [{ label: condition, skills: Array.from(merged.values()) }];
			}
			const stage = acquireStageOf(ev, eventKey, evOpts);
			out.push({ eventKey: eventKey, index: idx, step: Number.isInteger(ev.step) ? ev.step : null,
				eventName: typeof ev.eventName === 'string' ? ev.eventName : null, condition: condition,
				note: typeof ev.acquireNote === 'string' ? ev.acquireNote : '', staged: staged, options: options, stage: stage, acquired: stage !== null,
				unseen: stage === null && !(evOpts && evOpts.acquireSeen), multi: !staged && choices.length >= 2, skills: Array.from(merged.values()) });
		});
		return out;
	}
	/* ---- キャラクター共通のイベント ----
	   同じキャラクターのサポートカードに共通するイベント。キャラクター名を鍵に1人に1回だけ書き、
	   そのキャラクターのカード全部（R・SR・SSR）に当てはめる。**グループのカードはメンバー全員ぶん**。 */
	function findCharacterEventRow(charaName) {
		const doc = trainingSources.characterEventSkill;
		const rows = (doc && doc.entries) || [];
		return rows.find(r => r && r.charaName === charaName) || null;
	}
	/** 'done' / 'none' / 'seeded' / 'pending'（行が無い＝未確認） */
	function characterEventStatusOf(charaName) {
		const row = findCharacterEventRow(charaName);
		return row ? row.status : 'pending';
	}
	/** そのキャラクターの共通イベントで得られるスキル（[{ skillId, name, sure }]。決まりは連続イベントと同じ） */
	function getCharacterEventSkillsOf(charaName, evOpts) {
		return eventRowSkills(findCharacterEventRow(charaName), 'events', evOpts ? Object.assign({}, evOpts, { keyBase: 'chara:' + charaName }) : undefined);
	}
	/** そのキャラクターの共通イベントの、イベントごとの出現（スキルPt の由来）。同じキャラクターは何枚のカードから当たっても同じ eventKey。 */
	function getCharacterEventOccurrencesOf(charaName, evOpts) {
		return eventRowOccurrences(findCharacterEventRow(charaName), 'events', 'chara:' + charaName, evOpts);
	}
	/**
	 * そのカードに共通イベントが当てはまるキャラクター。グループでないカードはその charaName の1人、
	 * グループのカードは groupMembers の全員（charaName は代表者1人なので使わない）。
	 * **グループかどうかの印（isGroup）が無いカードには当てはめない**
	 * （印が無いまま charaName で引くと、グループのカードに代表者1人ぶんだけが当たってしまう）。
	 */
	function charactersOfCard(card) {
		if (!card || typeof card.isGroup !== 'boolean') return [];
		if (card.isGroup) return Array.isArray(card.groupMembers) ? card.groupMembers.slice() : [];
		return card.charaName ? [card.charaName] : [];
	}
	/**
	 * 育成ウマ娘（umaId の衣装）と同じキャラクターが、そのカードにいるか。ゲームでは、育成ウマ娘と同じキャラクターのサポートカードは
	 * 編成に入れられない。**この規則はここ1か所に持つ**（①のカード選択の窓・オススメサポの候補・オススメサポの残りの枠の選択が使う）。
	 * 比べ方は同じカードどうしの規則（sameCharaNoticeOf）と同じ: キャラクター名の一致（charactersOfCard。グループのカードはメンバー全員）。
	 * 返り値は重なるキャラクター名の配列。育成ウマ娘が未選択・引けない・キャラクター名が無いときは []。
	 */
	function umaSharedCharasOf(umaId, card) {
		const uma = umaId ? findUma(umaId) : null;
		if (!uma || !uma.charaName) return [];
		return charactersOfCard(card).filter(n => n === uma.charaName);
	}

	/**
	 * 収録データ（育成ウマ娘・サポートカード）から参照してよいスキルか。
	 * 参照先はマスターのスキルと拡張スキルだけで、シナリオ因子や
	 * 利用者のカスタムスキルは対象外（check:catalog の判定と同じ範囲）。
	 * カテゴリ名を呼び出し側に書かせないよう、判定はここに置く。
	 */
	const REFERABLE_CATALOG_CATEGORY = 'extendedSkill';
	function isReferableSkillId(skillId) {
		if (masterSkills.some(s => s.id === skillId)) return true;
		return skillCatalogKind(skillId) === REFERABLE_CATALOG_CATEGORY;
	}

	/**
	 * 拡張スキルのうち、検索（条件で検索・緑スキルを追加・テキストで検索・名前を入れて探す）に出すのは、
	 * マスター445件と同じ独自カテゴリに当たるものだけ。その id の一覧は、データ側が規則で作った
	 * `data/searchable-extended-ids.json` を読む（手書きの固定リストにすると、更新漏れで新しい拡張スキルが検索に出ない）。
	 * **カテゴリの判断はここでしない**（id を持つだけ）。
	 *
	 * **外すのは検索だけ。** 次の経路はこの一覧を見ない（全件のまま）:
	 *   - `findSkill()`（保存済みのセット・テンプレートの id の解決）
	 *   - 編成の「この編成で得られるスキル」（`computeRosterSkills()`）
	 *   - `isReferableSkillId()`（収録データの入力ページでの選択）
	 *   - `findSkillsByNameFragment()` / `matchPastedSkillText()` の既定の呼び方
	 *     （収録データの入力ページと、Deck の OCR の受け取り口が使う。検索のモーダルだけが `searchableOnly` を渡す）
	 */

	/** 追加カタログの行を、検索（条件で検索・緑スキル・テキストで検索・名前を入れて探す）に出してよいか。 */
	function isSearchableCatalogEntry(x) {
		return x.category !== REFERABLE_CATALOG_CATEGORY || searchableExtendedIds.has(x.id);
	}

	/* ============================================================
	 * シナリオの固定イベント
	 *
	 * ゲーム内で確認できるシナリオの固定イベントで得られるスキルとヒントレベル（data/scenario-event-skills.json）。
	 * **編成パネルを作るときにだけ読む**（ほかのページの読み込みでは取りに行かない）。各イベントを、カードのイベントと同じ
	 * 「回 → 選択肢 → 成功側」の形（chain）に直して、既存の計算（eventRowOccurrences など）に載せる。
	 * 選択肢の成功側は編成を見て決める（charaNames を持つ選択肢は、そのキャラクターが編成にいれば linked、いなければ unlinked）。
	 * メンバーのキーは 'scenario'（表の7列目）。シナリオ名・スキル名・キャラクター名はコードに書かない（データから読む）。
	 * ============================================================ */
	const SCENARIO_EVENT_PATH = 'data/scenario-event-skills.json';
	const SCENARIO_KEY = 'scenario';
	let scenarioEventState = { status: 'idle', doc: null, promise: null };   // idle／loading／ok／failed／absent

	/** 読み込める形か（最小限。細かい形は check:catalog が固める）。使うシナリオは先頭の1件。 */
	function scenarioEntryOf(doc) {
		const e = doc && Array.isArray(doc.entries) ? doc.entries[0] : null;
		return (e && typeof e.scenario === 'string' && e.scenario && Array.isArray(e.events)) ? e : null;
	}
	function loadScenarioEvents(forceRefresh) {
		if (!DATA_JSON_VERSIONS[SCENARIO_EVENT_PATH]) { scenarioEventState = { status: 'absent', doc: null, promise: null }; return Promise.resolve('absent'); }
		if (scenarioEventState.status === 'ok' || scenarioEventState.status === 'loading') return scenarioEventState.promise;
		const st = { status: 'loading', doc: null, promise: null };
		scenarioEventState = st;
		st.promise = (async () => {
			try {
				const doc = await fetchMasterJson(withDataVersion(SCENARIO_EVENT_PATH), !!forceRefresh);
				st.doc = scenarioEntryOf(doc) ? doc : null;
				st.status = st.doc ? 'ok' : 'failed';
			} catch (e) { st.status = 'failed'; }
			return st.status;
		})();
		return st.promise;
	}
	/** 編成にいるキャラクターの名前（育成ウマ娘の charaName と、サポートカードのキャラクター。グループのカードはメンバー全員） */
	function rosterCharaNames(r) {
		const names = new Set();
		const uma = r && r.umaId ? findUma(r.umaId) : null;
		if (uma && uma.charaName) names.add(uma.charaName);
		((r && r.cardIds) || []).forEach(id => { if (id) charactersOfCard(findCard(id)).forEach(n => names.add(n)); });
		return names;
	}
	/**
	 * シナリオのイベントを、カードのイベントの行と同じ形（{ status:'done', chain:[…] }）に直す。編成にいるキャラクターの名前（Set）を見て、
	 * charaNames を持つ選択肢の成功側を linked／unlinked から決める。返り値は { name, row, events }（events は画面用の並び）。データが無ければ null。
	 */
	function scenarioRowFor(charaNames) {
		const entry = scenarioEventState.status === 'ok' ? scenarioEntryOf(scenarioEventState.doc) : null;
		if (!entry) return null;
		const refOf = (x) => ({ skillId: x.skillId, name: (findSkill(x.skillId) || {}).name || '', hintLevel: x.hintLevel });
		const events = [];
		const chain = entry.events.map((ev, idx) => {
			if (ev.type === 'fixed') {
				const skills = (ev.skills || []).map(refOf);
				events.push({ index: idx, type: 'fixed', name: ev.name || '', when: ev.when || null, eventKey: 'scenario:' + entry.scenario + '#' + idx, skills: skills });
				return { name: ev.name, when: ev.when, choices: [{ skills: skills }] };
			}
			events.push({ index: idx, type: 'choice', name: ev.name || '', when: ev.when || null, eventKey: 'scenario:' + entry.scenario + '#' + idx });
			return { name: ev.name, when: ev.when, choices: (ev.choices || []).map(c => {
				if (Array.isArray(c.charaNames)) {
					const linked = c.charaNames.some(n => charaNames.has(n));
					return { label: c.label, state: linked ? 'linked' : 'unlinked', skills: ((linked ? c.linked : c.unlinked) || []).map(refOf) };
				}
				return { label: c.label, skills: (c.skills || []).map(refOf) };
			}) };
		});
		return { name: entry.scenario, row: { status: 'done', chain: chain }, events: events };
	}

	/* ============================================================
	 * 編成（育成ウマ娘1人＋サポートカード6枚）
	 *
	 * 「この編成のカードと覚醒で得られるスキル」を割り出すためのデータ層。
	 * 画面は createRosterPanel()（呼び出し元に依存しないパネル）。
	 *
	 * **保存するのは id だけ**（名前もスキルも持たない）。収録データの更新に
	 * 自動で追随させるため。id が引けなくなった行は、消さずに「読み込めません」と出す。
	 * ============================================================ */
	function findUma(umaId) {
		const src = trainingSources.trainingUmamusume;
		const list = (src && src.entries) || [];
		return list.find(e => e && e.id === umaId) || null;
	}
	function findCard(cardId) {
		const src = trainingSources.supportCard;
		const list = (src && src.entries) || [];
		return list.find(e => e && e.id === cardId) || null;
	}
	function listUmas() {
		const src = trainingSources.trainingUmamusume;
		return ((src && src.entries) || []).slice();
	}
	/**
	 * 育成ウマ娘を実装の新しい順に。
	 * releaseOrder（データ側の実装の順の番号。1 が最古・新しいほど大きい）の降順。
	 * 番号の無い行（正の整数でないもの）は最後に置き、その中はデータの順の逆。
	 * 使うのは①の「育成ウマ娘を選ぶ」の小窓だけ。
	 */
	function listUmasNewestFirst() {
		const rev = listUmas().reverse();
		const hasOrder = (e) => !!e && Number.isInteger(e.releaseOrder) && e.releaseOrder > 0;
		const ranked = rev.filter(hasOrder).sort((a, b) => b.releaseOrder - a.releaseOrder);
		return ranked.concat(rev.filter(e => !hasOrder(e)));
	}
	function listCards() {
		const src = trainingSources.supportCard;
		return ((src && src.entries) || []).slice();
	}

	/**
	 * 実装前の印の文（「12/28〜」）。行の releaseAt（実装の日時。日本時間の ISO 8601）が今より先のときだけ返し、それ以外は ''。
	 * 月日は文字列から読む（端末の時間帯で日付がずれないように）。
	 */
	function releaseSoonLabelOf(entry) {
		const s = entry && entry.releaseAt;
		const m = typeof s === 'string' && /^\d{4}-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2})?\+09:00$/.exec(s);
		return m && Date.now() < Date.parse(s) ? Number(m[1]) + '/' + Number(m[2]) + '〜' : '';
	}

	/**
	 * サポートカードの種類。**値も並び順もデータに従う**（種類の名前も番号もこのファイルに書かない）。
	 *
	 * **並びは `typeOrder`（ゲーム内で扱われる順番）の昇順。** データの行の並びは
	 * ゲーム内の順番と一致していないので、出てきた順に並べると画面の並びが入れ替わる。
	 *
	 * `typeOrder` を持たない行は**いちばん後ろ**に回し、その中ではデータに出てきた順を保つ
	 * （番号が無いだけで種類はあるので、落とさずに選べるようにしておく）。
	 * データに `type` が無ければ空配列を返し、呼び出し側は絞り込みを出さない。
	 */
	function listCardTypes() {
		const seen = new Map();   // type → { order, seq }
		listCards().forEach((c, i) => {
			const t = c && c.type;
			if (!t || seen.has(t)) return;
			const n = c.typeOrder;
			seen.set(t, { order: (typeof n === 'number' && isFinite(n)) ? n : Infinity, seq: i });
		});
		return Array.from(seen.keys())
			.sort((a, b) => (seen.get(a).order - seen.get(b).order) || (seen.get(a).seq - seen.get(b).seq));
	}
	function cardTypeOf(card) { return (card && card.type) || ''; }
	/** 種類の順番の番号（1〜）。無ければ null。色はこの番号で `--uma-card-type-<番号>-*` から引く。 */
	function cardTypeOrderOf(card) {
		const n = card && card.typeOrder;
		return (typeof n === 'number' && isFinite(n) && n >= 1) ? n : null;
	}
	/**
	 * サポートカードの並び:種別の順（typeOrder の小さい順。友人とグループは同じ番号。番号の無いカード・引けない ID は後ろ）→ 同じ種別の中は ID の降順。
	 * 結合画像の上段（special の stitchSortCards）・①本育成編成の6枚・②因子周回のカード（outsideOptions.cards）が、みなここを通る。
	 */
	function compareCardIdsByType(a, b) {
		const oa = cardTypeOrderOf(findCard(a)) || 99, ob = cardTypeOrderOf(findCard(b)) || 99;
		return (oa - ob) || (a < b ? 1 : a > b ? -1 : 0);
	}
	function sortCardIdsByType(ids) {
		return (Array.isArray(ids) ? ids : []).filter(id => typeof id === 'string' && id).sort(compareCardIdsByType);
	}
	/**
	 * ①の6枠:先頭の6枠のカードを compareCardIdsByType の順に並べ、空いている枠は後ろ。枠の番号（1〜6）はこの並びの順。
	 * 保存値は書き換えない（読んだ写しを並べるだけ。並んだ順が保存されるのは、利用者が編成を変えたとき）
	 */
	function rosterCardSlotsOf(ids) {
		const out = sortCardIdsByType((Array.isArray(ids) ? ids : []).slice(0, ROSTER_CARD_SLOTS));
		while (out.length < ROSTER_CARD_SLOTS) out.push(null);
		return out;
	}
	/**
	 * 種類の名前 → 種類の順番の番号。**種類の名前はここにも書かない** ――
	 * データにある名前をそのままキーにして、色は番号で引く。番号を持たない種類は入れない
	 * （呼び出し側は「色が無い」として既定の面に落とす）。
	 */
	function cardTypeOrderByName() {
		const m = new Map();
		listCards().forEach((c) => {
			const t = c && c.type;
			if (!t || m.has(t)) return;
			const n = cardTypeOrderOf(c);
			if (n !== null) m.set(t, n);
		});
		return m;
	}
	/**
	 * 種類の色を、番号で CSS 変数へ流し込む宣言。
	 * 定義の無い番号は fallback（既定の面）に落ちる。使う側は `--usd-card-*` を読む。
	 */
	function cardTypeColorVars(n) {
		return '--usd-card-bg: var(--uma-card-type-' + n + '-bg, var(--uma-surface));'
			+ '--usd-card-border: var(--uma-card-type-' + n + '-border, var(--uma-border));'
			+ '--usd-card-text: var(--uma-card-type-' + n + '-text, var(--uma-text-heading));';
	}

	/**
	 * 初期スキルとして使う行。**★は3で固定**し、
	 * `minStar` が 3 以下の行のうち最大のものを採る。3以下の行が1つも無ければ、
	 * そのウマ娘の `minStar` の最大の行（＝いちばん上の★の行）を採る。
	 * 各行はその★での「全部」であって差分ではない。
	 */
	const ROSTER_FIXED_STAR = 3;
	function initialRowOf(uma) {
		const rows = ((uma && uma.initialSkills) || []).filter(x => typeof x.minStar === 'number');
		if (rows.length === 0) return null;
		const within = rows.filter(x => x.minStar <= ROSTER_FIXED_STAR);
		const pool = within.length > 0 ? within : rows;
		return pool.reduce((best, x) => (best === null || x.minStar > best.minStar ? x : best), null);
	}
	/**
	 * そのウマ娘の覚醒レベルの上限。**コードに数を書かない** ―― データにある
	 * level の最大値から決める（ゲーム側で上限が変わっても直さずに済む）。
	 * level 0 は「覚醒のレベルに紐づかない枠」なので上限には数えない。
	 */
	function maxAwakeningLevelOf(uma) {
		const rows = (uma && uma.awakeningSkills) || [];
		return rows.reduce((max, r) => (typeof r.level === 'number' && r.level > max ? r.level : max), 0);
	}

	/**
	 * 編成で得られるスキルを割り出す。
	 *
	 * 返り値:
	 *   skillIds        … 得られると分かっているスキルのID（重複なし）。**●のものだけ**
	 *   items           … [{ skillId, name, origins: [由来の文言], members: [key], sureMembers: [key], sure }]（表示用）。
	 *                     △（イベントの選択肢しだいのもの）も含む。sure は●か（どこか1つでも●なら●）、
	 *                     sureMembers は●で得られるメンバー（members のうち sureMembers に無いものは△）
	 *   members         … [{ key, kind, no, label, typeOrder }] 編成の並び順（凡例・★取り表の列）。
	 *                     key は並びの位置（0＝育成ウマ娘、1〜＝カードの枠）。kind は 'uma' | 'card'。
	 *                     no は画面に出す番号で、育成ウマ娘は null（★で示す）、カードは枠の順に 1〜。
	 *                     空いている枠は label が null。typeOrder はカードの種類の順番（無ければ null）
	 *   unconfirmed     … [{ cardId, label, what }] まだ調べていないもの
	 *   missing         … [{ kind, id }] id を引けなかったもの（行は消さずに知らせる）
 *   sources         … 由来を**機械が読める形**で並べたもの（スキルPt の計算が使う。items の origins は表示用の文字列）。
 *                     [{ skillId, kind, sure, memberKey, hintLevel, eventKey, part }]
 *                     kind は 'hint'（練習のヒント）| 'event'（カードの連続イベント）| 'scenarioEvent'（シナリオの固定イベント）| 'commonEvent'（キャラクター共通のイベント）| 'uma'（育成ウマ娘の初期・覚醒）| 'umaEvent'（育成ウマ娘のイベント）。
 *                     hintLevel はイベントだけが持つ（そのイベントごとの数。持たないものは null）。
 *                     eventKey はイベントの識別（同じイベントの中の複数の選択肢は、出現1つにまとめてある）。ほかの kind は null。
 *                     part は 'uma' のときだけ 'initial' | 'awakening'。引けなかったスキルは載せない（missing に出る）
	 *
	 * **番号は編成の並び順で機械的に振る**（育成ウマ娘は★、サポートカードが枠の順に 1〜6）。
	 *
	 * **未確認のものは得られる側に入れない。** 除外しすぎて対象スキルセットから
	 * 必要なスキルが落ちるほうが痛いので、「得られると分かっているもの」だけを返す。
	 * イベントの選択肢しだいのもの（△）は items に入れて表に出すが、skillIds には入れない。
	 */
	function computeRosterSkills(roster, opts) {
		const o = opts || {};
		// eventChoices は編成に保存した { eventKey: 選択肢の位置 }、autoChoose は既定を決めるか、
		// isWanted は絞り込みの述語（既定の判断にだけ使う。行の絞り込みは呼び出し側）。渡さなければ選択なし
		const evOpts = { choices: (o.eventChoices && typeof o.eventChoices === 'object') ? o.eventChoices : {}, autoChoose: !!o.autoChoose,
			isWanted: typeof o.isWanted === 'function' ? o.isWanted : null,
			// 結果の切り替え（roster.resultPicks。{ eventKey: 結果の位置 }）。渡さなければ全イベントが結果1
			resultPicks: (o.resultPicks && typeof o.resultPicks === 'object') ? o.resultPicks : {},
			// 取得の切り替え（roster.acquirePicks。{ eventKey: 段階の番号（0始まり） }。true は番号0）。渡さなければ acquireMode が "user" のイベントはすべて未選択（数えない）。
			// acquireSeen は「キャラクターの小窓を開いて確認済みか」（roster.acquireSeen が今の umaId と同じとき真）。「！」と「未選択N件」の数にだけ使う
			acquirePicks: (o.acquirePicks && typeof o.acquirePicks === 'object' && !Array.isArray(o.acquirePicks)) ? o.acquirePicks : {},
			acquireSeen: !!o.acquireSeen };
		const events = [];           // 選べるイベント（列見出しの▼から開く小窓が使う）
		const infoEvents = [];       // 小窓に読み取り専用で出すだけのイベント（選択肢が1つで条件のある育成ウマ娘のイベント）
		const resultEvents = [];     // 結果の切り替えを持つイベント（選択肢が1つのものも含む。条件のあるイベントは含まない）
		const acquireEvents = [];    // 取得の切り替えを持つイベント（acquireMode が "user"。育成ウマ娘のイベントだけ。選択肢が1つのものも含む）
		const fixedEvents = [];      // キャラクター共通の固定のイベント（fixed・選択肢が1つ・条件文なし）。小窓に「確定」の箱で出すだけ
		const items = new Map();   // skillId → { skillId, name, origins: [], members: [], sureMembers: [], sure }
		const sources = [];        // 由来を機械が読める形で
		const unconfirmed = [];
		const missing = [];
		const members = [];
		// sure は省略すると●（ヒント・初期・覚醒は必ず得られる）。△はイベントの選択肢しだいのものだけ
		const add = (ref, origin, memberKey, sure, src) => {
			if (!ref || !ref.skillId) return;
			const sk = findSkill(ref.skillId);
			if (!sk) { missing.push({ kind: 'skill', id: ref.skillId }); return; }
			const isSure = sure !== false;
			// src を渡された呼び出し（練習のヒント・育成ウマ娘）だけ、由来を1件足す（イベントは下の pushOccurrences）
			if (src) sources.push(Object.assign({ skillId: ref.skillId, sure: isSure, memberKey: memberKey, hintLevel: null, eventKey: null, part: null }, src));
			const cur = items.get(ref.skillId) || { skillId: ref.skillId, name: sk.name, origins: [], members: [], sureMembers: [], sure: false };
			if (cur.origins.indexOf(origin) === -1) cur.origins.push(origin);
			if (cur.members.indexOf(memberKey) === -1) cur.members.push(memberKey);
			if (isSure && cur.sureMembers.indexOf(memberKey) === -1) cur.sureMembers.push(memberKey);
			if (isSure) cur.sure = true;
			items.set(ref.skillId, cur);
		};

		// イベントの出現（イベントごと）を由来へ足す。引けないスキルは載せない（items 側の add が missing に出す）
		const pushOccurrences = (list, kind, memberKey) => list.forEach(o => {
			if (!findSkill(o.skillId)) return;
			sources.push({ skillId: o.skillId, kind: kind, sure: !!o.sure, memberKey: memberKey, hintLevel: o.hintLevel, eventKey: o.eventKey, part: null });
		});

		const r = roster || {};
		// ── 育成ウマ娘（並びの先頭。番号ではなく★で示す） ──
		const UMA_KEY = 0;
		let umaLabel = null;
		let umaShort = null;
		if (r.umaId) {
			const uma = findUma(r.umaId);
			if (!uma) { missing.push({ kind: 'uma', id: r.umaId }); umaLabel = umaShort = '（読み込めません：' + r.umaId + '）'; }
			else {
				umaLabel = formatEntryLabel(uma);
				umaShort = formatEntryShortLabel(uma);
				// ★と覚醒レベルは**固定**（実用上は★3以上・覚醒最大で使うので、選ばせない）。
				// 保存済みの roster.star / awakeningLevel は**読まない**（画面から変えられないものを判定に混ぜない）。
				const use = initialRowOf(uma);
				if (use) (use.skills || []).forEach(s => add(s, '初期（★' + use.minStar + '）', UMA_KEY, undefined, { kind: 'uma', part: 'initial' }));
				// 覚醒スキル: level 0 は「覚醒のレベルに紐づかない枠」なので**常に含める**
				// （画面では「最初から」と出す）。それ以外は、そのウマ娘の最大レベルまで全部。
				const maxLv = maxAwakeningLevelOf(uma);
				(uma.awakeningSkills || []).forEach(row => {
					if (row.level === 0) (row.skills || []).forEach(s => add(s, '最初から', UMA_KEY, undefined, { kind: 'uma', part: 'awakening' }));
					else if (typeof row.level === 'number' && row.level <= maxLv) {
						(row.skills || []).forEach(s => add(s, '覚醒 Lv' + row.level, UMA_KEY, undefined, { kind: 'uma', part: 'awakening' }));
					}
				});
				// 育成ウマ娘のイベント。選択の鍵は uma:<umaId>#N（N は events の並びの位置）。
				// 出どころの種類は 'umaEvent'（computeRosterPt は 'hint' と 'uma' 以外をイベントの経路に流すので、そのまま Lv に足される）。
				// 行が無い衣装・読み込めていないときは何も足さない。赤字（unconfirmed）には数えない
				const umaEvRow = findUmaEventRow(r.umaId);
				if (umaEvRow) {
					const base = 'uma:' + r.umaId;
					eventRowSkills(umaEvRow, 'events', Object.assign({}, evOpts, { keyBase: base })).forEach(s =>
						add(s, umaLabel + ' のイベント' + (s.sure ? '' : '（確定でない）'), UMA_KEY, s.sure));
					pushOccurrences(eventRowOccurrences(umaEvRow, 'events', base, evOpts), 'umaEvent', UMA_KEY);
					eventRowChoiceEvents(umaEvRow, 'events', base, evOpts).forEach(e =>
						events.push(Object.assign({ memberKey: UMA_KEY, kind: 'umaEvent', cardId: null, charaName: null }, e)));
					// 選択肢が1つで条件のあるイベントは、小窓に読み取り専用の行として出すだけ。計算は上の出現がすでに持っている
					eventRowInfoEvents(umaEvRow, 'events', base, evOpts).forEach(e =>
						infoEvents.push(Object.assign({ memberKey: UMA_KEY, kind: 'umaEvent' }, e)));
					eventRowResultEvents(umaEvRow, 'events', base, evOpts).forEach(e =>
						resultEvents.push(Object.assign({ memberKey: UMA_KEY, kind: 'umaEvent', cardId: null, charaName: null }, e)));
					// 取得の切り替え（acquireMode が "user"）のイベント。小窓が段階（または条件）のボタンの行を出すのに使う
					eventRowAcquireEvents(umaEvRow, 'events', base, evOpts).forEach(e =>
						acquireEvents.push(Object.assign({ memberKey: UMA_KEY, kind: 'umaEvent', cardId: null, charaName: null }, e)));
				}
			}
		}
		members.push({ key: UMA_KEY, kind: 'uma', no: null, label: umaLabel, shortLabel: umaShort, typeOrder: null });
		// ── サポートカード（番号 1〜。種別の順→ID の降順に並べた枠の順） ──
		const cardIds = rosterCardSlotsOf(r.cardIds);
		cardIds.forEach((cardId, i) => {
			const key = UMA_KEY + 1 + i;
			const no = i + 1;
			if (!cardId) { members.push({ key: key, kind: 'card', no: no, label: null, shortLabel: null, typeOrder: null }); return; }
			const card = findCard(cardId);
			if (!card) {
				missing.push({ kind: 'card', id: cardId });
				members.push({ key: key, kind: 'card', no: no, label: '（読み込めません：' + cardId + '）', shortLabel: '（読み込めません）', typeOrder: null });
				return;
			}
			const label = formatEntryLabel(card);
			members.push({ key: key, kind: 'card', no: no, label: label, shortLabel: formatEntryShortLabel(card), typeOrder: cardTypeOrderOf(card) });
			const hintStatus = (card.dataStatus && card.dataStatus.hint) || 'pending';
			if (hintStatus === 'done') (card.hintSkills || []).forEach(s => add(s, label + ' のヒント', key, undefined, { kind: 'hint' }));
			else if (hintStatus === 'pending') unconfirmed.push({ cardId: cardId, label: label, what: 'ヒント' });

			const evStatus = eventStatusOf(cardId);
			if (evStatus === 'pending') unconfirmed.push({ cardId: cardId, label: label, what: 'イベント' });
			else {
				const cardEv = Object.assign({}, evOpts, { keyBase: 'card:' + cardId });
				getEventSkillsOf(cardId, cardEv).forEach(s => add(s, label + ' のイベント' + (s.sure ? '' : '（確定でない）'), key, s.sure));
				pushOccurrences(getEventOccurrencesOf(cardId, evOpts), 'event', key);
				eventRowChoiceEvents(findEventRow(cardId), 'chain', 'card:' + cardId, evOpts).forEach(e => events.push(Object.assign({ memberKey: key, kind: 'event', cardId: cardId, charaName: null }, e)));
				eventRowResultEvents(findEventRow(cardId), 'chain', 'card:' + cardId, evOpts).forEach(e => resultEvents.push(Object.assign({ memberKey: key, kind: 'event', cardId: cardId, charaName: null }, e)));
			}

			// キャラクター共通のイベント。そのカードの列に出す。同じキャラクターが
			// 2枚のカードから当たっても、スキルは items の1行（skillId が鍵）で、印が両方の列に付く。
			charactersOfCard(card).forEach(name => {
				if (characterEventStatusOf(name) === 'pending') {
					unconfirmed.push({ cardId: cardId, label: label, what: '共通イベント（' + name + '）' });
					return;
				}
				getCharacterEventSkillsOf(name, evOpts).forEach(s =>
					add(s, label + ' の共通イベント（' + name + '）' + (s.sure ? '' : '（確定でない）'), key, s.sure));
				pushOccurrences(getCharacterEventOccurrencesOf(name, evOpts), 'commonEvent', key);
				eventRowChoiceEvents(findCharacterEventRow(name), 'events', 'chara:' + name, evOpts).forEach(e => events.push(Object.assign({ memberKey: key, kind: 'commonEvent', cardId: cardId, charaName: name }, e)));
				eventRowResultEvents(findCharacterEventRow(name), 'events', 'chara:' + name, evOpts).forEach(e => resultEvents.push(Object.assign({ memberKey: key, kind: 'commonEvent', cardId: cardId, charaName: name }, e)));
				// 固定のイベント（fixed が true・選択肢が1つ・条件文なし）。小窓の左の欄に、シナリオの固定のイベントと同じ箱で出す（表示だけ。数え方は上のまま）
				const crow = findCharacterEventRow(name);
				if (crow && crow.status === 'done') (crow.events || []).forEach((ev, idx) => {
					if (!ev || ev.fixed !== true || !Array.isArray(ev.choices) || ev.choices.length !== 1) return;
					if ((typeof ev.condition === 'string' && ev.condition !== '') || Array.isArray(ev.acquireOptions) || eventHasResultSwitch(ev)) return;
					const skills = eventChoiceSkillsAt(ev.choices[0], 0).filter(ref => ref && ref.skillId && findSkill(ref.skillId))
						.map(ref => ({ skillId: ref.skillId, name: ref.name, hintLevel: (Number.isInteger(ref.hintLevel) && ref.hintLevel >= 0) ? ref.hintLevel : null }));
					fixedEvents.push({ memberKey: key, kind: 'commonEvent', cardId: cardId, charaName: name, index: idx, eventKey: 'chara:' + name + '#' + idx,
						name: '固定イベント', when: typeof ev.when === 'string' && ev.when ? ev.when : null, skills: skills });
				});
			});
		});

		// ── シナリオの固定イベント（表の7列目 'scenario'）。編成が空でないときだけ。データが読めていなければ列ごと出さない ──
		let scenario = null;
		if (r.umaId || cardIds.some(Boolean)) {
			const scen = scenarioRowFor(rosterCharaNames(r));
			if (scen) {
				const base = 'scenario:' + scen.name;
				const label = 'シナリオ『' + scen.name + '』';
				members.push({ key: SCENARIO_KEY, kind: 'scenario', no: null, label: label, shortLabel: scen.name, typeOrder: null, scenarioName: scen.name });
				const scenOpts = Object.assign({}, evOpts, { keyBase: base });
				eventRowSkills(scen.row, 'chain', scenOpts).forEach(sk => add(sk, label + ' のイベント' + (sk.sure ? '' : '（確定でない）'), SCENARIO_KEY, sk.sure));
				pushOccurrences(eventRowOccurrences(scen.row, 'chain', base, evOpts), 'scenarioEvent', SCENARIO_KEY);
				eventRowChoiceEvents(scen.row, 'chain', base, evOpts).forEach(e => events.push(Object.assign({ memberKey: SCENARIO_KEY, kind: 'scenarioEvent', cardId: null, charaName: null }, e)));
				scenario = { key: SCENARIO_KEY, name: scen.name, label: label, events: scen.events };
			}
		}

		// 並びは既定の並び（ゲーム内の並び）。①の表・①の小窓・オススメサポのカード名の小窓がこの順を使う
		const list = Array.from(items.values()).sort((a, b) => compareGameOrder(a.skillId, b.skillId));
		return { skillIds: list.filter(x => x.sure).map(x => x.skillId), items: list, members: members, unconfirmed: unconfirmed, missing: missing, sources: sources, events: events, infoEvents: infoEvents, resultEvents: resultEvents, acquireEvents: acquireEvents, fixedEvents: fixedEvents, scenario: scenario };
	}

	/* ============================================================
	 * 本育成サポカ外スキル（オススメサポの計算）
	 *
	 * ①（本育成編成）で得られない、②に追加できる白スキルのうち、①の絞り込み（距離・脚質・バ場）に合うものを、
	 * 最も多く得られるサポートカードの組み合わせ（5枚か6枚。同じキャラクターは同時に入れられない）を探す。
	 * ここは画面を持たない。母集団・候補・探索・結果の組み立て・Pt の純粋関数と、探索の部品だけ。
	 * ①②の計算には何も書き込まない（読むだけ）。
	 *
	 * 評価値（点数）: 選んだカードで得られるスキルIDの集合を作る。**金スキルを得たら、その前段の鎖（直前から根まで）の白を全部足す。**
	 * 点数 ＝ 集合のうち母集団の白の数 ＋ 母集団の白を前段の鎖のどこかに持つ金スキルの数（金は前段の白とは別に1点）。
	 * ヒントで出るスキル・イベントで出るスキル・キャラクター共通のイベントで出るスキルは等価に数える（出るかどうかだけ。レベルは使わない）。
	 * △（選択肢が2つ以上あるイベント）は選択肢ごとの最良の選び方で数える。
	 *
	 * 同点のときの選び方（毎回同じになる）: (1) 増分が正のカードの枚数が少ない → (2) SSR が多い → (3) カード番号を昇順に並べた並びが辞書順で小さい。
	 * 候補が足りて、増分が正のカードが K 枚に満たないときは、残りを SSR → カード番号の昇順で（同じキャラクターを避けて）埋める。埋めたカードの増分は 0。
	 * ============================================================ */
	const OUTSIDE_COUNT_CHOICES = [1, 2, 3, 4, 5, 6];
	let outsidePanelOps = null;   // ①の画面の中の操作（新しい画面からも呼ぶ。画面ができるまで null）
	const OUTSIDE_COUNT_DEFAULT = 5;        // 指定（roster.outsideOptions.count）が無いセットは5枚
	/** カードの種類の番号（typeOrder。1 スピード〜5 賢さ・6 友人）。「種類」の指定で使う。6（友人）はオススメで選ぶのが最大1枚 */
	const OUTSIDE_TYPE_ORDERS = [1, 2, 3, 4, 5, 6];
	/** 「絞り込み」に出す軸: 条件で検索と同じ軸（pickableAxes）から、①で決まる距離・脚質・バ場を除いたもの */
	function outsideFilterAxes() {
		return pickableAxes().filter(a => ROSTER_FILTER_AXIS_KEYS.indexOf(a.key) === -1);
	}
	/*
	 * 新しいモード（roster.noPlan === true）のときの②のカード。
	 * 別に持つのは roster.noPlanFactor の、②のカードと一緒に動く3つ（cards・pinned・count。形は outsideOptions の同じ項目のまま。パネルで選ぶ・外すと3つが一緒に書かれる）。
	 * typeMin・exclude・skillPins はオススメサポの小窓の設定で、新しいモードでは開けないので outsideOptions のまま（共通）。②のスキルも共通。
	 * 書くのは、初めて新しいモードにしたとき（そのときの②のカードの写し。空でも {} を書く）と、新しいモードで②のカードに触ったときだけ。戻っても消さない。
	 * 写しを持たずに新しいモードのままの古いセットは、写しが無い間は今の outsideOptions を読む（読み込み時に補わない）。
	 */
	const NO_PLAN_FACTOR_KEYS = ['cards', 'pinned', 'count'];
	function noPlanFactorPick(o) {
		const out = {};
		NO_PLAN_FACTOR_KEYS.forEach(k => { if (o && o[k] !== undefined) out[k] = o[k]; });
		return out;
	}
	function noPlanFactorStoreOf(roster) {
		const s = roster && roster.noPlanFactor;
		return (s && typeof s === 'object' && !Array.isArray(s)) ? s : null;
	}
	/** いまのモードで読む outsideOptions（保存のままの形）。新しいモードで写しがあれば、3つの項目だけ写しのものにする。それ以外は roster.outsideOptions そのもの */
	/* 因子周回の種類ごとの枚数と友人は、利用者が変えたらこの端末に残し、どのレース・編成でも使う（無い・壊れているときはセットの値） */
	const OUTSIDE_TYPES_KEY = 'uma-star-factor-types';
	function outsideKeptTypes() {
		try {
			const d = JSON.parse(localStorage.getItem(OUTSIDE_TYPES_KEY));
			return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
		} catch (e) { return {}; }
	}
	function outsideKeepTypes(patch) {
		const d = outsideKeptTypes();
		if ('typeMin' in patch) d.typeMin = patch.typeMin || {};
		if ('friend' in patch) d.friend = patch.friend === 0 ? 0 : 1;
		try { localStorage.setItem(OUTSIDE_TYPES_KEY, JSON.stringify(d)); } catch (e) { /* 残せなくても使える */ }
	}
	/** その編成に保存してあるまま（端末に残した枚数を重ねない）。いつも新しい写し */
	function outsideStoredOptionsOf(roster) {
		const o = Object.assign({}, (roster && roster.outsideOptions && typeof roster.outsideOptions === 'object') ? roster.outsideOptions : {});
		const store = isNoPlanRoster(roster) ? noPlanFactorStoreOf(roster) : null;
		if (!store) return o;
		NO_PLAN_FACTOR_KEYS.forEach(k => { delete o[k]; });
		return Object.assign(o, noPlanFactorPick(store));
	}
	function outsideOptionsRawOf(roster) {
		const own = outsideStoredOptionsOf(roster), kept = outsideKeptTypes();
		const types = !!kept.typeMin && typeof kept.typeMin === 'object', friend = kept.friend === 0 || kept.friend === 1;
		const withKept = (t, f) => {
			const o = Object.assign({}, own);
			if (t) { if (Object.keys(kept.typeMin).length) o.typeMin = kept.typeMin; else delete o.typeMin; }
			if (f) { if (kept.friend === 0) o.friend = 0; else delete o.friend; }
			return o;
		};
		// 残した枚数と、この編成で選んであるサポカを足して6枚を超えるときは、残した枚数を使わない（組が1つも出なくなるため）
		const fits = (o) => {
			const mins = {};
			[1, 2, 3, 4, 5].forEach(t => { const n = (o.typeMin && typeof o.typeMin === 'object') ? o.typeMin[t] : 0; if (Number.isInteger(n) && n > 0) mins[t] = Math.min(6, n); });
			return outsideSlotsOf(outsideHeldBy(o, roster), mins, o.friend === 0 ? 0 : 1).rest >= 0;
		};
		return [withKept(types, friend), withKept(false, friend), own].find(fits) || withKept(false, friend);   // どれも超えるのは、この編成で自分で決めた枚数（知らせが出る）
	}
	/**
	 * セットの「種類」「除外」「枚数」と残りの枠の指定（roster.outsideOptions）を、決めた形に読む（保存値は書き換えない・読み込み時に補わない）。
	 *   count … 1〜6（無い・知らない値は5）
	 *   typeMin … { 種類の番号: 最低の枚数 }（1以上の整数だけ。友人は最大1。合計が枚数を超えていてもそのまま＝計算で満たせないと出る）
	 *   exclude … { 軸: [値…] }（「除外」に出す軸の、選べる値だけ。保存値が無ければ初期値 OUTSIDE_EXCLUDE_DEFAULT）
	 *   pinned … [カードID…]（残りの枠に指定したカード。outsidePinnedOf）
	 */
	/** 初めから入る友人（最新シナリオの友人カード）。どのカードかはサポートカードのデータが持つ */
	function outsideLatestFriendId() { const src = trainingSources.supportCard; return (src && src.latestScenarioFriend) || null; }
	function outsideIsFriendId(id) { const c = findCard(id); return !!c && cardTypeOrderOf(c) === OUTSIDE_FRIEND_TYPE; }
	/** 自分で入れたカード（保存のまま。友人 0 のときは友人を除く・外したカードを除く・5枚まで） */
	function outsideOwnPinnedOf(roster) { return outsideOwnPinnedBy(outsideOptionsRawOf(roster), roster); }
	function outsideOwnPinnedBy(o, roster) {
		const ex = outsideExcludedIdsOf(roster);
		return outsidePinnedOf(o.pinned, 1).filter(id => ex.indexOf(id) === -1 && (o.friend !== 0 || !outsideIsFriendId(id)));
	}
	/** 入っているカード（自分で入れたカードと、初めから入る友人）。o は読んだ outsideOptions */
	function outsideHeldBy(o, roster) {
		const held = outsideOwnPinnedBy(o, roster), latest = outsideLatestFriendId();
		if (o.friend !== 0 && !o.friendFree && held.length < 6 && !held.some(outsideIsFriendId) && outsideExcludedIdsOf(roster).indexOf(latest) === -1 && findCard(latest)) held.push(latest);
		return held;
	}
	const OUTSIDE_TYPE_NAMES_JA = { 1: 'スピード', 2: 'スタミナ', 3: 'パワー', 4: '根性', 5: '賢さ', 6: '友人' };
	const OUTSIDE_TYPE_SHORT_JA = { 1: 'スピ', 2: 'スタ', 3: 'パワ', 4: '根', 5: '賢' };
	/** 指定の枚数の勘定。held＝入っているカードの id、mins＝種類ごとの「以上」、friend＝0/1 */
	function outsideSlotsOf(held, mins, friend) {
		const heldType = {};
		held.forEach(id => { const c = findCard(id); const t = c ? cardTypeOrderOf(c) : null; if (t !== null) heldType[t] = (heldType[t] || 0) + 1; });
		const need = {}; let sum = 0;
		[1, 2, 3, 4, 5].forEach(t => { const n = Math.max(0, (mins[t] || 0) - (heldType[t] || 0)); if (n > 0) { need[t] = n; sum += n; } });
		const friendNeed = friend && !heldType[OUTSIDE_FRIEND_TYPE] ? 1 : 0;
		const rest = 6 - held.length - sum - friendNeed;
		const have = new Set(Object.keys(heldType).map(Number));
		[1, 2, 3, 4, 5].forEach(t => { if (mins[t] > 0) have.add(t); });
		if (friend) have.add(OUTSIDE_FRIEND_TYPE);
		const others = [1, 2, 3, 4, 5].filter(t => !have.has(t)).length;
		return { heldType: heldType, need: need, used: held.length + sum + friendNeed, rest: rest, maxKinds: Math.max(1, Math.min(5 + friend, have.size + Math.min(Math.max(0, rest), others))) };
	}
	function outsideOptionsOf(roster) {
		const o = outsideOptionsRawOf(roster);
		const friend = o.friend === 0 ? 0 : 1;
		const held = outsideHeldBy(o, roster);
		const count = 6 - held.length;
		const typeMin = {};
		if (o.typeMin && typeof o.typeMin === 'object') [1, 2, 3, 4, 5].forEach(t => { const n = o.typeMin[t]; if (Number.isInteger(n) && n > 0) typeMin[t] = Math.min(6, n); });
		const kindsWanted = Math.max(1, Math.min(6, Number.isInteger(o.kinds) ? o.kinds : 5));
		const kinds = Math.min(kindsWanted, outsideSlotsOf(held, typeMin, friend).maxKinds);
		// 「除外」（exclude）。保存値が無いセットは初期値で読む。保存値が {} なら「何も除外しない」。除外の欄に無い保存値は読まない（消さない）。
		// 古い項目 filter も読まない（消しもしない）
		const exclude = outsideExcludeOf(o.exclude && typeof o.exclude === 'object' && !Array.isArray(o.exclude) ? o.exclude : OUTSIDE_EXCLUDE_DEFAULT);
		// 中団・後方は、逃げのとき既定で除外。利用者が「除外」のボタンを戻したことだけを保存する（positionIncluded）
		const positionIncluded = o.positionIncluded === true;
		return { count: count, typeMin: typeMin, kinds: kinds, kindsWanted: kindsWanted, friend: friend, exclude: exclude, positionIncluded: positionIncluded, pinned: held, cards: outsideSavedCardsOf(o.cards), skillPins: outsideSkillPinsOf(o.skillPins) };
	}
	/**
	 * ピン止めしたスキル（roster.outsideOptions.skillPins。スキルID の配列・押した順）を、決めた形に読む。
	 * 文字列・収録データで引ける・重複なしだけを使う（保存値は書き換えない・読み込み時に補わない）。outsideOptions.pinned（残りの枠のカード）とは別のもの
	 */
	function outsideSkillPinsOf(stored) {
		const out = [];
		(Array.isArray(stored) ? stored : []).forEach(id => { if (typeof id === 'string' && id && findSkill(id) && out.indexOf(id) === -1) out.push(id); });
		return out;
	}
	/**
	 * オススメサポで「追加」を押したときの提案のカード（roster.outsideOptions.cards）を、決めた形に読む（保存値は書き換えない・読み込み時に補わない）。
	 * 収録データで引けるもの・重複なし・最大6枚（どの6枚かは保存の順で決める）。並びは compareCardIdsByType。
	 * 無ければ空（②の星取表の列と無効の段は空）。保存の順（小窓のカードの並び＝増分の順、そのあとに残りの枠の指定）は書き換えない
	 */
	function outsideSavedCardsOf(stored) {
		return sortCardIdsByType(outsideCardIdsOf(stored));
	}
	/** outsideSavedCardsOf の並べる前（保存の順のまま）。書くとき（setOptions）と「元に戻す」で戻す値に使う */
	function outsideCardIdsOf(stored) {
		const out = [];
		(Array.isArray(stored) ? stored : []).forEach(id => { if (typeof id === 'string' && id && findCard(id) && out.indexOf(id) === -1) out.push(id); });
		return out.slice(0, ROSTER_CARD_SLOTS);
	}
	/**
	 * 「除外」の初期値（低効果・デバフ・視野・持久力回復の4つ）。保存値が無いセットはこの値で読む（保存は触ったときだけ）。
	 * 値はタグの語（効果タイプの debuff〔まとめた掛かり時間を含む〕・vision・stamina〔持久力回復〕）と、軸ではない除外の lowEffect。スキル名は書かない。
	 * すでに除外を触って保存してあるセットは保存値のまま読むが、**4つ以外**（緑スキル〔passive〕・フェーズなど、以前の画面で選べたもの）は読まない。
	 * **読まないだけで、書き換えも消しもしない**（setOptions が、4つの値だけを差し替えて、残りはそのまま持つ）
	 */
	const OUTSIDE_EXCLUDE_DEFAULT = { effect: ['debuff', 'stamina', 'vision'], extra: ['lowEffect'] };
	/**
	 * 除外の欄の押しボタン（並びは 低効果・デバフ・視野・持久力回復）。key は保存の項目（exclude.effect＝効果タイプの値／exclude.extra＝軸ではない除外）。
	 *   lowEffect … 低効果（isLowEffectSkill。効果の段階のデータが読めていなければ何も外さない）
	 */
	const OUTSIDE_EXCLUDE_EXTRA_KEY = 'extra';
	const OUTSIDE_EXCLUDE_EXTRAS = [{ v: 'lowEffect', t: '低効果' }];
	const OUTSIDE_EXCLUDE_CHIPS = [{ key: 'extra', v: 'lowEffect' }, { key: 'effect', v: 'debuff' }, { key: 'effect', v: 'vision' }, { key: 'effect', v: 'stamina' }];
	const OUTSIDE_EXCLUDE_EFFECTS = OUTSIDE_EXCLUDE_DEFAULT.effect;
	function outsideExcludeChips() {
		return OUTSIDE_EXCLUDE_CHIPS.map(c => ({ key: c.key, v: c.v, t: c.key === OUTSIDE_EXCLUDE_EXTRA_KEY ? OUTSIDE_EXCLUDE_EXTRAS.find(x => x.v === c.v).t : (tagOptionLabel('effect', c.v) || c.v) }));
	}
	/** { effect: [値…], extra: [値…] } を、除外の欄の4つの値だけ・決めた並びに揃えた形にする（空の項目は持たない。ほかの軸・知らない値は読まない） */
	function outsideExcludeOf(src) {
		const out = {};
		const ev = Array.isArray(src.effect) ? src.effect : [];
		const eff = OUTSIDE_EXCLUDE_EFFECTS.filter(v => ev.indexOf(v) !== -1);
		if (eff.length > 0) out.effect = eff;
		const xv = Array.isArray(src[OUTSIDE_EXCLUDE_EXTRA_KEY]) ? src[OUTSIDE_EXCLUDE_EXTRA_KEY] : [];
		const extra = OUTSIDE_EXCLUDE_EXTRAS.map(x => x.v).filter(v => xv.indexOf(v) !== -1);
		if (extra.length > 0) out[OUTSIDE_EXCLUDE_EXTRA_KEY] = extra;
		return out;
	}
	/**
	 * 「除外」でそのスキルを外すか。**ある軸で、スキルが持つ値がすべて除外されているときだけ外す**
	 * （例：効果タイプが「速度上昇」と「持久力回復」のスキルは、持久力回復を除外しても外さない）。その軸に値を持たないスキルは外さない。
	 * まとめた値（掛かり時間→デバフ）は、まとめ先を除外すれば一緒に外れる（expandMergedValues）。低効果（lowEffect）は低効果のスキルを外す
	 */
	function outsideExcludesSkill(skill, exclude) {
		const tags = (skill && skill.tags) || {};
		const extra = (exclude && Array.isArray(exclude[OUTSIDE_EXCLUDE_EXTRA_KEY])) ? exclude[OUTSIDE_EXCLUDE_EXTRA_KEY] : [];
		if (skill && extra.indexOf('lowEffect') !== -1 && isLowEffectSkill(skill.id)) return true;
		return Object.keys(exclude || {}).some(k => {
			const vals = exclude[k];
			if (!Array.isArray(vals) || vals.length === 0) return false;
			const axis = TAG_AXES.find(a => a.key === k);
			if (!axis) return false;
			const have = Array.isArray(tags[k]) ? tags[k] : [];
			if (have.length === 0) return false;
			const ex = expandMergedValues(axis, vals);
			return have.every(v => ex.indexOf(v) !== -1);
		});
	}
	/**
	 * 残りの枠（6 − 枚数）に利用者が指定したカード（roster.outsideOptions.pinned）を、決めた形に読む（保存値は書き換えない）。
	 * 収録データで引けるもの・重複なし・同じキャラクターは先のものだけ。枠を超える分は読まない（並びは枠の順）。
	 */
	function outsidePinnedOf(stored, count) {
		const out = [];
		const charas = new Set();
		(Array.isArray(stored) ? stored : []).forEach(id => {
			const c = typeof id === 'string' && id ? findCard(id) : null;
			// グループのカードはメンバー全員で重なりを見る（outsideCharasOfCard）
			const names = outsideCharasOfCard(c);
			if (!c || out.indexOf(id) !== -1 || names.some(n => charas.has(n))) return;
			names.forEach(n => charas.add(n));
			out.push(id);
		});
		return out.slice(0, Math.max(0, ROSTER_CARD_SLOTS - (typeof count === 'number' ? count : OUTSIDE_COUNT_DEFAULT)));
	}
	function outsideTypeMinSum(typeMin) { return Object.keys(typeMin || {}).reduce((s, k) => s + (typeMin[k] || 0), 0); }
	/**
	 * 種類の番号 → 表示名。名前はカードのデータの種類名（typeOrder ごとに最初に出てきたもの）。
	 * 友人（6）は「友人」と出す（データの種類名は「友人・その他」だが、グループのカード〔その他〕はオススメの候補に入らないため）。
	 */
	const OUTSIDE_FRIEND_LABEL = '友人';
	function outsideTypeNames() {
		const out = new Map();
		listCards().forEach(c => { const t = cardTypeOrderOf(c); if (t !== null && !out.has(t) && c.type) out.set(t, c.type); });
		out.set(OUTSIDE_FRIEND_TYPE, OUTSIDE_FRIEND_LABEL);
		return out;
	}
	/* ------------------------------------------------------------
	 * カードの種別・レアリティの小さなアイコン（オススメサポの小窓のカードと、①のカード選択の窓で共通）
	 * カードの面は無彩色・外枠は細い線1本で、色が出るのは、左の種別アイコン（約20px）と右のレアリティバッジ（SSR・SR。約24px）だけ。
	 * R は候補に入らないので印を作らない（SSR・SR 以外はバッジを出さない）。種別が決まらないカードはアイコンを出さない。
	 * グループのカードは元のカードの種別（typeOrder）に従う。画像は独自に生成したもの（ゲームの公式の画像ではない）で、透明背景・縮小済み（img/osusume-*）。
	 * ライト・ダークで同じ画像を使う。読み上げ用に alt（種別・レアリティ）を付ける
	 * ------------------------------------------------------------ */
	const CARD_ICON_VERSION = '2026-10-21';
	const CARD_TYPE_ICON_KEYS = { 1: 'speed', 2: 'stamina', 3: 'power', 4: 'guts', 5: 'wisdom', 6: 'friend' };
	const CARD_RARITY_ICON_KEYS = { SSR: 'ssr', SR: 'sr' };
	function cardIconUrl(kind, key) { return 'img/osusume-' + kind + '-' + key + '-' + CARD_ICON_VERSION + '.png'; }
	/**
	 * ①の育成ウマ娘とシナリオの印。シナリオの印は、サポカの種別アイコンと同じく、独自に作った画像
	 * （ゲームの公式の画像ではない）で、透明背景・縮小済み（img/icon-*）。シナリオの印は、ツールが使うシナリオ（最新のもの）の印で、シナリオが変わったら画像を差し替える。
	 * 育成ウマ娘の印は、選んだキャラの絵（umaIconSvg）。umaName に charaName、size に表示の px を渡す。
	 * ライト・ダークで同じ画像を使う。alt を渡さないときは飾り（aria-hidden）。名前は、ボタンや見出しの側が持つ
	 */
	const ROSTER_ICON_SRC = { scenario: 'img/icon-scenario-2026-10-26.png' };
	function rosterIconHtml(kind, alt, cls, umaName, size) {
		if (kind === 'uma') return umaIconSvg(umaName || '', size || 20, 'usd-roster-ico' + (cls ? ' ' + cls : ''), 'data-usd-el="uma-icon" ' + (alt ? 'role="img" aria-label="' + esc(alt) + '"' : 'aria-hidden="true"'));
		return '<img class="usd-roster-ico' + (cls ? ' ' + cls : '') + '" data-usd-el="' + kind + '-icon" src="' + ROSTER_ICON_SRC[kind] + '" alt="' + esc(alt || '') + '"'
			+ (alt ? '' : ' aria-hidden="true"') + ' width="20" height="20" decoding="async" draggable="false" />';
	}
	/**
	 * 育成ウマ娘の絵（生成りの白の地＋枠＋横顔の影絵）。独自に描いた形で、公式の画像ではない。全員右向きで、輪は耳飾りのある側の耳に付ける（右耳＝手前の耳・左耳＝奥の耳）。
	 * 影絵の色はキャラごと。1行は「名前,耳飾りの側（right・left・both）,明るい画面の色,暗い画面の色」。表に無いキャラと、選ぶ前は、右耳の灰色になる。
	 * 明るい・暗いの色は両方とも SVG に持たせ、どちらを使うかは CSS が決める（今の画面は js/uma-skill-deck-styles.js、新しい画面は css/pc/parts.css の .uma-ico）。
	 * 切り替えても描き直さなくてよく、同じ絵は1回だけ組み立てて使い回せる
	 */
	const UMA_ICON_SHAPES = {
		large: { gap: 2.4, fit: 'translate(2 3.200) translate(32 32) scale(.84) translate(-32 -32)', ringAt: 'translate(42.7 5.5) rotate(20)',
			ring: 'M-7.1 -2.3Q0 0.9 7.1 -2.3L7.1 2.3Q0 5.5 -7.1 2.3Z',
			farRingAt: 'translate(57 14.500) rotate(44)', farGap: 2,
			farRing: 'M-5.6 -1.7Q0 -0.1 5.6 -1.7L5.6 1.7Q0 3.3 -5.6 1.7Z',
			near: 'M31 13.500L31.500 13.500C36 9 40.500 2 43-6.500C48.500 1 50 11 46 18.200',
			rest: 'C51 16.500 56.800 12.800 61.500 7.500C62.300 14.500 59.500 20.500 54 24.500L56.200 34.400Q56.600 36.200 56.300 37.800C55.700 41 54.800 43.900 53.200 46.200L52.900 40.200C51.800 42 50.200 43.300 48.200 44.100L50.400 48L42.800 58L33.600 53.700C31.900 52 30.800 50 30 47C28 53 24 59 16 63.500C17.500 59.500 17.500 56.500 16.500 53.500C12 59 5 62-3 62C4 57 7.500 51 9 44C5 44-1 40.500-4 33.500C1 35.500 6 34.500 9.500 30.500C12.500 19 20.500 13 31 13.500Z' },
		small: { gap: 5.4, fit: 'translate(2 3.800) translate(32 32) scale(.8) translate(-32 -32)', ringAt: 'translate(42 3.5) rotate(16)',
			ring: 'M-8 -2.5Q0 -0.5 8 -2.5L8 2.5Q0 4.5 -8 2.5Z',
			farRingAt: 'translate(57 14.300) rotate(44)', farGap: 4,
			farRing: 'M-6 -2Q0 -1 6 -2L6 2Q0 3 -6 2Z',
			near: 'M31 13.500L30 13.700C34.500 8 38-1 41-10.500C48.500-2 51 9 46.200 18.500',
			rest: 'C51 17 57 13 61.500 7C62.500 14.500 59.500 20.500 54 24.500L56.200 34.400Q56.600 36.200 56.300 37.800C55.700 41 54.800 43.900 53.200 46.200L52.900 40.200C51.800 42 50.200 43.300 48.200 44.100L50.400 48L42.800 58L33.600 53.700C31.900 52 30.800 50 30 47C28 53 24 59 16 63.500C17.500 59.500 17.500 56.500 16.500 53.500C12 59 5 62-3 62C4 57 7.500 51 9 44C5 44-1 40.500-4 33.500C1 35.500 6 34.500 9.500 30.500C12.500 19 20.500 13 31 13.500Z' }
	};
	const UMA_ICON_CHARS = new Map(`
スペシャルウィーク,right,d160b3,ee6dcb
サイレンススズカ,right,229f5e,29bd70
トウカイテイオー,right,3376d2,3376d2
マルゼンスキー,right,ea504a,ea504a
フジキセキ,right,444745,6e6e6e
オグリキャップ,right,3a7ad2,3a7ad2
ゴールドシップ,right,da3c57,da3c57
ウオッカ,left,998c00,d4c200
ダイワスカーレット,left,4f64d8,4f64d8
タイキシャトル,right,5c9a28,73c032
グラスワンダー,right,3a34ac,6a65cb
ヒシアマゾン,left,2185d0,2185d0
メジロマックイーン,right,0098a0,00b5be
エルコンドルパサー,right,dd4e31,dd4e31
テイエムオペラオー,right,d563ac,f271c4
ナリタブライアン,right,75358c,9c4fb8
シンボリルドルフ,right,1c7763,1e7d68
エアグルーヴ,left,0092cb,0092cb
アグネスデジタル,right,d16d81,f37f96
セイウンスカイ,right,4b9b61,65d283
タマモクロス,right,3290d6,3290d6
ファインモーション,both,1e9f56,20a95c
ビワハヤヒデ,right,b03d81,b84087
マヤノトップガン,right,d86e31,f57d38
マンハッタンカフェ,right,494541,746e68
ミホノブルボン,right,e05a97,ee60a1
メジロライアン,right,119c92,14baae
ヒシアケボノ,right,208bcd,208bcd
ユキノビジン,left,af7e51,af7e51
ライスシャワー,right,384a86,566cb4
アイネスフウジン,right,ce67a9,f078c5
アグネスタキオン,right,2e999d,35b2b6
アドマイヤベガ,right,3865a1,3f70b1
イナリワン,right,ae419e,b243a1
ウイニングチケット,right,dd3d5b,dd3d5b
エアシャカール,right,2459b4,2f6bd2
エイシンフラッシュ,right,3d3b3a,6e6e6e
カレンチャン,left,e45e61,f86669
カワカミプリンセス,left,e146a7,e146a7
ゴールドシチー,right,245099,346cc9
サクラバクシンオー,right,d6649a,ee6fab
シーキングザパール,left,b02d40,c9374c
シンコウウインディ,right,63666a,707070
スイープトウショウ,left,926dda,926dda
スーパークリーク,right,538dd1,5693da
スマートファルコン,right,ee5476,f8587b
ゼンノロブロイ,right,5f9b26,5f9b26
トーセンジョーダン,both,1f9b92,25b8ae
ナカヤマフェスタ,right,c0453f,c0453f
ナリタタイシン,right,ca67b5,e575ce
ニシノフラワー,left,cb63b7,e26ecb
ハルウララ,left,d76380,fa7395
バンブーメモリー,right,366965,407b76
ビコーペガサス,right,e7396f,e7396f
マーベラスサンデー,right,ca46b0,ca46b0
マチカネフクキタル,both,3d89e9,3d89e9
ミスターシービー,right,579837,6fc346
メイショウドトウ,right,46449b,6866b8
メジロドーベル,left,169b88,19b49e
ナイスネイチャ,right,269f54,28a959
キングヘイロー,right,0e9451,0e9451
マチカネタンホイザ,right,0f8dce,0f8dce
イクノディクタス,left,3f9d36,49b73f
メジロパーマー,right,1e9b7a,27c79c
ダイタクヘリオス,right,5b64d5,5b64d5
ツインターボ,right,1985d2,1985d2
サトノダイヤモンド,right,739501,94bf01
キタサンブラック,right,5a6065,697076
サクラチヨノオー,right,cc6f81,f9879d
シリウスシンボリ,right,248379,248379
メジロアルダン,right,229c8b,28baa5
ヤエノムテキ,right,da483a,da483a
ツルマルツヨシ,right,8f4dac,9452b1
メジロブライト,right,349693,45c5c1
サクラローレル,right,e25d82,f0638a
ナリタトップロード,right,dc56b4,ea5bc0
ヤマニンゼファー,right,4f8fbd,5192c1
フリオーソ,right,3f54bf,5769c5
トランセンド,right,11989e,13a9b0
エスポワールシチー,right,d93842,d93842
ノースフライト,left,ca3b61,ca3b61
シンボリクリスエス,right,12762f,158234
タニノギムレット,right,a1870c,dab610
ダイイチルビー,left,d2445d,d2445d
メジロラモーヌ,left,3f9993,4bb6af
アストンマーチャン,left,cf4436,cf4436
サトノクラウン,right,21713a,278143
シュヴァルグラン,right,4c9493,64c3c1
ヴィルシーナ,left,4747cc,6363d1
ヴィブロス,left,404fb1,5b69c1
ダンツフレーム,right,cd6e85,e97d97
ケイエスミラクル,right,6d8bb9,85aae1
ジャングルポケット,right,53992f,6ac43c
ビリーヴ,left,4196b1,4baece
ノーリーズン,right,cb243e,d32741
スティルインラブ,left,d83a43,d83a43
コパノリッキー,right,b0851f,eeb42a
ホッコータルマエ,right,d94149,d94149
ワンダーアキュート,right,d85081,d85081
サウンズオブアース,right,ca4640,ca4640
ロイスアンドロイス,right,bd7e1c,e69a22
カツラギエース,right,648db3,7db0e0
ネオユニヴァース,both,4691b3,5abae6
ヒシミラクル,right,4a71b2,4a71b2
タップダンスシチー,right,d44853,d44853
ドゥラメンテ,right,bf3344,c9394b
ラインクラフト,left,e75770,f15b75
シーザリオ,left,8e88a4,948eab
エアメサイア,left,2c2f9d,6062cc
デアリングハート,left,9a8a00,d0ba00
フサイチパンドラ,left,e95b75,fd637f
ブエナビスタ,left,9a8c2f,c0af3b
オルフェーヴル,right,be4134,c24336
ジェンティルドンナ,left,cf2f2b,cf2f2b
ウインバリアシオン,right,c1213c,d32643
アドマイヤグルーヴ,left,344d99,516cbf
ドリームジャーニー,right,332d1f,7c6e4e
カルストンライトオ,right,131b4c,5a6acc
デュランダル,right,b67e04,efa605
バブルガムフェロー,right,a58800,e5bd00
フェノーメノ,right,574a74,78689c
アーモンドアイ,left,588ec4,69a9e9
ラッキーライラック,left,454152,726c86
グランアレグリア,left,53565a,6e6e6e
ラヴズオンリーユー,left,424840,6a7367
クロノジェネシス,left,464647,6f6f6f
カレンブーケドール,left,8e8180,8e8180
ステイゴールド,right,958c30,bfb33e
レッドディザイア,left,cb3a43,cb3a43
キセキ,right,2c9c46,2c9c46
エピファネイア,right,159e7a,17af87
ヴィクトワールピサ,right,4146b8,6367c5
ルーラーシップ,right,9c8c07,beab08
ファレノプシス,left,5090bf,5ba4d9
ローズキングダム,right,cb363d,cb363d
デアリングタクト,left,5a93a2,79c6db
モーリス,right,b0495a,b54e5f
`.trim().split(/\r?\n/).map((l) => { const a = l.split(','); return [a[0], a.slice(1)]; }));
	const UMA_ICON_NONE = ['right', '6b6459', 'b8b0a2'];
	const umaIconMemo = new Map();
	/** name＝charaName（選ぶ前は ''）、size＝表示の px、cls＝足すクラス、attrs＝svg に足す属性（読み上げなど）。返すのは SVG の文字列 */
	function umaIconSvg(name, size, cls, attrs) {
		const key = [name, size, cls, attrs].join('|');
		if (umaIconMemo.has(key)) return umaIconMemo.get(key);
		const c = UMA_ICON_CHARS.get(name) || UMA_ICON_NONE, S = size <= 28 ? UMA_ICON_SHAPES.small : UMA_ICON_SHAPES.large;
		const w = size >= 28 ? 1.5 : 1, u = 64 / size, n = (v) => +v.toFixed(3), r = size * 0.08 + (w - 1) * 0.75, k = (size - 2 * w) / (size - 2);
		const ring = (at, d, gap) => '<path class="ico-gap" transform="' + at + '" d="' + d + '" stroke-width="' + gap + '" stroke-linejoin="round" paint-order="stroke"/>';
		const svg = '<svg class="uma-ico' + (cls ? ' ' + cls : '') + '" width="' + size + '" height="' + size + '" viewBox="0 0 64 64" ' + (attrs || 'aria-hidden="true"')
			+ ' style="--ico-light:#' + c[1] + ';--ico-dark:#' + c[2] + '">'
			+ '<rect class="ico-bg" x="' + n(w * u / 2) + '" y="' + n(w * u / 2) + '" width="' + n(64 - w * u) + '" height="' + n(64 - w * u) + '" rx="' + n((r - w / 2) * u) + '" stroke-width="' + n(w * u) + '"/>'
			+ '<g transform="translate(32 32) scale(' + n(k) + ') translate(-32 -32)"><g transform="' + S.fit + '"><path d="' + S.near + S.rest + '"/>'
			+ (c[0] === 'right' ? '' : ring(S.farRingAt, S.farRing, S.farGap) + '<path d="' + S.near + 'Z"/>')
			+ (c[0] === 'left' ? '' : ring(S.ringAt, S.ring, S.gap)) + '</g></g></svg>';
		umaIconMemo.set(key, svg);
		return svg;
	}
	let cardTypeLabelMemo = { n: -1, map: null };
	/** 種別の番号（typeOrder）→ 表示名（データの種類名。友人は「友人」）。カードの一覧が変わらない限り使い回す */
	function cardTypeLabelOf(typeOrder) {
		const n = listCards().length;
		if (!cardTypeLabelMemo.map || cardTypeLabelMemo.n !== n) cardTypeLabelMemo = { n: n, map: outsideTypeNames() };
		return cardTypeLabelMemo.map.get(typeOrder) || '';
	}
	/** 種別のアイコン（種別が決まらなければ ''）。cls は用途ごとの追加のクラス */
	function cardTypeIconHtml(typeOrder, cls) {
		const key = CARD_TYPE_ICON_KEYS[typeOrder];
		if (!key) return '';
		return '<img class="usd-card-ico usd-card-ico--type' + (cls ? ' ' + cls : '') + '" data-usd-el="card-type-icon" src="' + cardIconUrl('type', key) + '" alt="' + esc(cardTypeLabelOf(typeOrder)) + '" width="20" height="20" decoding="async" draggable="false" />';
	}
	/**
	 * 結合画像の上段とタイトルが使う、育成ウマ娘・サポートカード1件の表示の材料。
	 * id は育成ウマ娘（uma-…）・サポートカード（card-…）のどちらでもよい。引けなければ null。
	 * name は formatEntryShortLabel と同じ規則（グループのカードはグループ名）。title は二つ名（無ければ ''。括弧は付けない）。
	 * typeIconUrl は種別のアイコンの画像（カードで種別が決まるときだけ。育成ウマ娘・種別の無いカードは null）。
	 * 画像の版（CARD_ICON_VERSION）とグループ名の規則を special で二重に持たないための口
	 */
	function stitchEntryOf(id) {
		if (typeof id !== 'string' || !id) return null;
		const uma = findUma(id);
		const entry = uma || findCard(id);
		if (!entry) return null;
		const typeOrder = uma ? null : cardTypeOrderOf(entry);
		return {
			kind: uma ? 'uma' : 'card',
			id: id,
			title: entry.title || '',
			name: formatEntryShortLabel(entry),
			typeOrder: typeOrder,
			typeIconUrl: (typeOrder !== null && cardTypeKnown(typeOrder)) ? cardIconUrl('type', CARD_TYPE_ICON_KEYS[typeOrder]) : null
		};
	}
	/**
	 * レアリティの印を出すか。①の画面と、①のカード選択の窓（where === CARD_PLACE_ROSTER）は SSR の印を出さない（本育成は SSR が前提で、
	 * SR のカードを置いたときだけ SR の印を出して気づかせる）。②のオススメサポ・脚質オススメの小窓は where を渡さない＝SSR・SR の両方を出す
	 */
	const CARD_PLACE_ROSTER = 'roster';
	/** ②因子周回のカードの枠: SSR・SR ともレアリティの印を出さない（SR だけ印が出ると不自然で、×が見えにくくなるため） */
	const CARD_PLACE_FACTOR = 'factor';
	/** 種別アイコンが作れる種別か（番号が 1〜6 の外・決まらないものは false） */
	function cardTypeKnown(typeOrder) { return !!CARD_TYPE_ICON_KEYS[typeOrder]; }
	/**
	 * 種別アイコンの箱（①のタイルと①の表の列見出しで共通）。同じ種別が2枚以上でも番号の印は付けない
	 * （配置で見分ける。並びの番号は読み上げ〔aria-label の「N枚目」〕だけに残す）
	 */
	function cardIconBoxHtml(typeOrder, size) {
		return '<span class="usd-card-icobox' + (size === 'head' ? ' usd-card-icobox--head' : '') + '">' + cardTypeIconHtml(typeOrder, size === 'head' ? 'usd-card-ico--head' : '') + '</span>';
	}
	function cardRarityShown(rarity, where) {
		if (!CARD_RARITY_ICON_KEYS[rarity]) return false;
		if (where === CARD_PLACE_FACTOR) return false;
		return !(where === CARD_PLACE_ROSTER && rarity === 'SSR');
	}
	/** レアリティのバッジ（SSR・SR だけ。それ以外は ''。場所は cardRarityShown） */
	function cardRarityIconHtml(rarity, where) {
		const key = CARD_RARITY_ICON_KEYS[rarity];
		if (!key || !cardRarityShown(rarity, where)) return '';
		return '<img class="usd-card-ico usd-card-ico--rarity" data-usd-el="card-rarity-icon" src="' + cardIconUrl('rarity', key) + '" alt="' + esc(rarity) + '" width="24" height="24" decoding="async" draggable="false" />';
	}
	/** 読み上げ用の「スピード・SSR」（種別が決まらなければ種別を、SSR・SR でなければレアリティを出さない） */
	function cardKindText(typeOrder, rarity, where) {
		return [CARD_TYPE_ICON_KEYS[typeOrder] ? cardTypeLabelOf(typeOrder) : '', cardRarityShown(rarity, where) ? rarity : ''].filter(Boolean).join('・');
	}
	/**
	 * ①の6枚のカードのタイル1枚（①の編成と、②因子周回のカードのパネルで共通）。
	 * i … 枠の番号（0 始まり）／cardId … カードID（空きは ''・null）。
	 * o: { pickAct, pickEl, clearAct, clearEl, tileEl, nameEl, nickEl …（data-usd-act／data-usd-el の値）, emptyName（空きの名前）, emptyAria（空きの読み上げ）, selected（太い枠）,
	 *      place（レアリティの印の場所。省略は CARD_PLACE_ROSTER＝①。②のパネルは CARD_PLACE_FACTOR＝印を出さない） }
	 */
	function rosterCardTileHtml(i, cardId, o) {
		const place = o.place || CARD_PLACE_ROSTER;
		const slotCard = cardId ? findCard(cardId) : null;
		const slotOrder = slotCard ? cardTypeOrderOf(slotCard) : null;
		const shortLabel = !cardId ? o.emptyName : slotCard ? formatEntryShortLabel(slotCard) : '（読み込めません：' + cardId + '）';
		const fullLabel = slotCard ? formatEntryLabel(slotCard) : shortLabel;
		const slotKnown = cardTypeKnown(slotOrder);
		let kind = slotCard ? cardKindText(slotOrder, slotCard.rarity, place) : '';
		if (cardId && !slotKnown) kind = ['種別不明'].concat(kind ? [kind] : []).join('・');   // 正常なデータでは出ない（読み込めないカード・種別が 1〜6 の外）
		const aria = !cardId && o.emptyAria ? o.emptyAria : (i + 1) + '枚目：' + fullLabel + (kind ? '（' + kind + '）' : '');
		const nick = slotCard && slotCard.title ? '[' + slotCard.title + ']' : '';
		const main = (inner) => '<button type="button" class="usd-out-card-main" data-usd-act="' + o.pickAct + '" data-usd-el="' + o.pickEl + '" data-index="' + i + '" title="' + esc(fullLabel) + '" aria-label="' + esc(aria) + '">' + inner + '</button>';
		if (!cardId) {
			return '<div class="usd-out-card usd-roster-tile usd-roster-tile--empty" data-usd-el="' + o.tileEl + '" data-index="' + i + '" data-no="' + (i + 1) + '">'
				+ '<span class="usd-out-card-lead"></span>'
				+ main('<span class="usd-out-card-names"><span class="usd-out-card-name" data-usd-el="' + o.nameEl + '">' + esc(shortLabel) + '</span></span>')
				+ '<span class="usd-out-card-side"></span></div>';
		}
		return '<div class="usd-out-card usd-roster-tile' + (o.selected ? ' usd-out-card--pinned' : '') + '" data-usd-el="' + o.tileEl + '" data-index="' + i + '" data-no="' + (i + 1) + '"'
			+ (o.cardIdAttr ? ' data-card-id="' + esc(cardId) + '"' : '') + ' data-usd-cardtip="' + esc(cardId) + '"'
			+ (slotOrder !== null && slotOrder !== undefined ? ' data-type-order="' + slotOrder + '"' : '') + (slotCard && slotCard.rarity ? ' data-rarity="' + esc(slotCard.rarity) + '"' : '') + '>'
			+ '<span class="usd-out-card-lead">' + (slotKnown ? cardIconBoxHtml(slotOrder) : '') + '</span>'
			+ main('<span class="usd-out-card-names">' + (nick ? '<span class="usd-out-card-nick" data-usd-el="' + o.nickEl + '">' + esc(nick) + '</span>' : '') + '<span class="usd-out-card-name" data-usd-el="' + o.nameEl + '">' + esc(shortLabel) + '</span></span>')
			+ '<span class="usd-out-card-side">' + (slotCard ? cardRarityIconHtml(slotCard.rarity, place) : '')
			+ '<span class="usd-out-card-sub usd-out-card-sub--x"><button type="button" class="usd-out-card-btn usd-out-card-x" data-usd-act="' + o.clearAct + '" data-index="' + i + '" data-usd-el="' + o.clearEl + '" aria-label="' + esc((i + 1) + '枚目を外す') + '" title="外す"><span class="usd-out-card-xg" aria-hidden="true">×</span></button></span></span></div>';
	}
	/* ------------------------------------------------------------
	 * スキル → そのスキルが得られるサポートカードの逆引き（オススメサポの小窓の中のスキル名の小窓の「このスキルが得られるサポートカード」）
	 * データ（support-cards の hintSkills・support-card-event-skills・character-event-skills）から1回だけ作って持つ。
	 *   - カードは SSR・SR だけ（R は載せない）。グループのカードも含む（共通イベントは groupMembers の全員ぶん。charactersOfCard と同じ決まり）。
	 *   - ヒント: dataStatus.hint が done のときの hintSkills（①・オススメサポの点数と同じ）。
	 *   - イベント: 行が done ならすべてのイベントのすべての選択肢（段階も全部。編成の選択には左右されない）。結果が分かれる選択肢は成功側（先頭の結果）だけ
	 *     （点数の計算と同じ。因子周回で編成するカードは大成功を前提に採用を決めるので、失敗側でしか得られないカードは出さない）。seeded と done の unplaced（名前だけ分かっているスキル）も載せる。
	 * 返り値は [{ card, hint, event }]。並びは SSR → SR、種別の順（typeOrder。無いものは後ろ）、カードの題の順（日本語の順）、id。
	 * 読み込んだデータの入れ物が変わったら作り直す（検査でデータを差し替えたとき）。
	 * ------------------------------------------------------------ */
	let skillCardIndexMemo = { key: null, map: null };
	function eventRowAllSkillIds(row, eventsKey, add) {
		if (!row) return;
		const put = (ref) => { if (ref && typeof ref.skillId === 'string' && ref.skillId) add(ref.skillId); };
		if (row.status !== 'seeded' && row.status !== 'done') return;
		(row.unplaced || []).forEach(put);
		if (row.status !== 'done') return;
		(row[eventsKey] || []).forEach(ev => {
			if (!ev) return;
			(ev.choices || []).forEach(ch => {
				if (!ch) return;
				if (Array.isArray(ch.skills)) ch.skills.forEach(put);
				// 結果が分かれる選択肢は成功側（先頭の結果）だけ。点数の計算（eventChoiceSuccessSkills）と同じ
				if (Array.isArray(ch.results)) eventChoiceSuccessSkills(ch).forEach(put);
			});
			if (Array.isArray(ev.acquireOptions)) ev.acquireOptions.forEach(o => ((o && o.skills) || []).forEach(put));
		});
	}
	function skillCardIndex() {
		const key = [trainingSources.supportCard, trainingSources.supportCardEventSkill, trainingSources.characterEventSkill];
		const memo = skillCardIndexMemo;
		if (memo.map && memo.key && memo.key.every((x, i) => x === key[i])) return memo.map;
		const map = new Map();   // skillId → Map(cardId → { card, hint, event })
		const mark = (skillId, card, kind) => {
			let byCard = map.get(skillId);
			if (!byCard) { byCard = new Map(); map.set(skillId, byCard); }
			let cur = byCard.get(card.id);
			if (!cur) { cur = { card: card, hint: false, event: false }; byCard.set(card.id, cur); }
			cur[kind] = true;
		};
		listCards().forEach(card => {
			if (!card || !card.id || (card.rarity !== 'SSR' && card.rarity !== 'SR')) return;
			if (card.dataStatus && card.dataStatus.hint === 'done') (card.hintSkills || []).forEach(s => { if (s && s.skillId) mark(s.skillId, card, 'hint'); });
			eventRowAllSkillIds(findEventRow(card.id), 'chain', id => mark(id, card, 'event'));
			charactersOfCard(card).forEach(name => eventRowAllSkillIds(findCharacterEventRow(name), 'events', id => mark(id, card, 'event')));
		});
		const rarityRank = (c) => (c.rarity === 'SSR' ? 0 : 1);
		const typeRank = (c) => { const t = cardTypeOrderOf(c); return t === null ? Infinity : t; };
		const out = new Map();
		map.forEach((byCard, skillId) => {
			out.set(skillId, Array.from(byCard.values()).sort((a, b) => (rarityRank(a.card) - rarityRank(b.card))
				|| (typeRank(a.card) === typeRank(b.card) ? 0 : (typeRank(a.card) < typeRank(b.card) ? -1 : 1))
				|| String(a.card.title || '').localeCompare(String(b.card.title || ''), 'ja')
				|| (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : 0)));
		});
		skillCardIndexMemo = { key: key, map: out };
		return out;
	}
	/** そのスキルが得られるサポートカード（SSR・SR）。[{ card, hint, event }]（並びは skillCardIndex）。データが読めていなければ [] */
	function cardsWithSkill(skillId) {
		if (!trainingSources.supportCard) return [];
		return (skillCardIndex().get(String(skillId)) || []).slice();
	}
	// 検査用: 締め切りの既定を差し替える（null で元に戻す）。画面の探索が途中の結果になる場合を作るためだけに使う
	let outsideDeadlineOverride = null;
	function outsideDeadlineMs() { return outsideDeadlineOverride !== null ? outsideDeadlineOverride : OUTSIDE_DEADLINE_MS; }
	const OUTSIDE_PT_STATUS = 'kire';       // Pt は切れ者・ヒントLv5 で取得する前提で数える
	const OUTSIDE_PT_HINT_LEVEL = 5;
	const OUTSIDE_TIE_UNIT = 1000000;       // ①の「オススメの組」の重みの桁（Pt の合計より大きい値）

	/* ---- 母集団・候補（データを読む）---- */
	/** 前段の鎖（直前から根まで）。前段データが無ければ空。pairedWhiteIds・computeRosterPt の前段と同じ歩き方 */
	function outsideAncestorsFn() {
		const su = skillPtData.stepUp;
		return outsideAncestorsOf(su && typeof su.prevOf === 'function' ? su.prevOf : null);
	}
	function outsideIsGold(id) {
		const pt = skillPtData.skillPt;
		const row = pt instanceof Map ? pt.get(id) : null;
		return !!row && row.rarity === 'gold';
	}
	/**
	 * 母集団（②に追加できる白スキル）。条件で検索の母集団と緑スキルの合計（taggedSkillPool）のうち、区分が白（Pt 未収録で区分が不明なものも残す）で、
	 * ①の絞り込みに合い、①の●（OFFでないもの）と、①でOFFにしたスキルを除いたもの。**すでに②にあるスキルは入れたまま。金スキルは入れない。**
	 * 小窓の「除外」は、②で追加済みのスキル（popOpts.addedSkillIds）には効かせない（追加済みのスキルも数える）。
	 * roster は①の編成（無ければ {}＝絞り込みなし・●なし）。元データ（スキルPt）が読めていなければ { ok:false }。
	 */
	function outsidePopulationOf(roster, popOpts) {
		if (skillPtDataStatus() !== 'ok' || !(skillPtData.skillPt instanceof Map)) return { ok: false, reason: 'skillPt' };
		const pool = taggedSkillPool();
		if (pool.length === 0) return { ok: false, reason: 'master' };
		const r = (roster && typeof roster === 'object') ? roster : {};
		const wanted = filterPredicateOf(r, { noRace: true });   // レースの判定は下の raceRejectsSkill が母集団の中で見る（除外の内訳 raceExcludedIds に数えるため、ここでは足さない）
		// 小窓の「除外」（この母集団にだけ効かせる）。引数 popOpts.exclude が優先、無ければセットの指定（無ければ初期値）
		const po = popOpts || {};
		const oex = (po.exclude && typeof po.exclude === 'object') ? outsideExcludeOf(po.exclude) : outsideOptionsOf(r).exclude;
		const excluding = Object.keys(oex).length > 0;
		// 脚質が逃げのときは、中団・後方が条件のスキルを外す（小窓の「除外」で戻せる）
		const posOut = isFrontRunnerStyle(resolvedFilterOf(r).style) && !outsideOptionsOf(r).positionIncluded;
		// ②で追加済みのスキル（po.addedSkillIds）は、除外の設定に関わらず数える（除外が効くのは、オススメで選ぶカードの母集団の、追加済みでないスキルだけ）。
		// 組のどちらかが②にあれば、もう一方も追加済みとして数える
		const added = new Set(withEquivalents((Array.isArray(po.addedSkillIds) ? po.addedSkillIds : []).filter(id => typeof id === 'string')));
		const vp = visiblePartOf(r, rosterSkillResultOf(r));
		// ①で得るスキルの組の相手（目覚めと対応するスキル）も、①で得るものとして母集団から外す
		// ①での合計のヒントLv が低い白（rosterLowHintWhiteIdsOf）は、まだ取る価値がある（親から得ると安くなる）ので母集団に残す。組の相手も同じ扱い
		const lowHint = po.noLowHint ? new Set() : rosterLowHintWhiteIdsOf(r, vp);
		const taken = new Set(withEquivalents(vp.takenIds.filter(id => !lowHint.has(id)))), off = new Set(vp.offList);
		const skipped = new Set(outsideSkillExcludedIdsOf(r));   // 小窓で除外したスキル（このパネルの計算だけ）
		// 距離ごとの個別除外（userData の recommendExcluded。区分は①の距離〔レースで固定した距離を含む〕）
		const distKey = recommendDistKeyOf(r);
		const userEx = new Set(recommendExcludedIdsOf(distKey));
		// レース条件に合わないスキルも外す（チェックリストにも「除外中」にも出さない。距離・バ場は wanted＝①の固定で効く）
		const race = raceOfRoster(r);
		const raceOut = [], excludeOut = [], noRaceOut = [], userOut = [];
		const ids = [];
		const seen = new Set();
		// ピン止めしたスキル（po.pins）。除外（小窓の「除外」・このセットだけの個別除外・距離の区分ごとの個別除外・レースを選んでいないときのレース条件のスキル）に
		// 当たっていても母集団に残す（除外の設定は変えない。この計算の中だけ）。①の条件・レース・②で追加済みなどに当たるピンは残さず、理由を返す（outsidePinReasonOf）
		const pins = outsidePinIdsOf(po.pins);
		const pinSet = new Set(pins);
		const pinRestored = new Set(), pinRejected = new Map();
		pool.forEach(s => {
			if (seen.has(s.id)) return;
			seen.add(s.id);
			const pinned = pinSet.has(s.id);
			const row = skillPtData.skillPt.get(s.id);
			if (row && row.rarity !== 'white') { if (pinned) pinRejected.set(s.id, OUTSIDE_PIN_REASON.gold); return; }
			if (wanted && !wanted(s.id)) { if (pinned) pinRejected.set(s.id, outsidePinFilterReasonOf(r, s.id)); return; }
			if (taken.has(s.id)) { if (pinned) pinRejected.set(s.id, OUTSIDE_PIN_REASON.taken); return; }
			if (off.has(s.id)) { if (pinned) pinRejected.set(s.id, OUTSIDE_PIN_REASON.off); return; }
			// ②で追加済みのピンは効かせない（残るなら追加済みとして数える）
			const keep = pinned && !added.has(s.id);
			if (skipped.has(s.id) && !keep) { if (pinned) pinRejected.set(s.id, OUTSIDE_PIN_REASON.added); return; }
			if (race && raceRejectsSkill(findSkill(s.id), race)) { raceOut.push(s.id); if (pinned) pinRejected.set(s.id, OUTSIDE_PIN_REASON.race); return; }
			if (pinned && !keep) pinRejected.set(s.id, OUTSIDE_PIN_REASON.added);
			if (keep && skipped.has(s.id)) pinRestored.add(s.id);
			// レースを選んでいないときだけ、レース条件（レース場・季節・回り・小回り／直線コース）で決まる緑スキルを外す（②で追加済みは数える）
			if (!race && !added.has(s.id) && isRaceConditionSkill(s)) { if (keep) pinRestored.add(s.id); else { noRaceOut.push(s.id); return; } }
			// 距離ごとの個別除外（②で追加済みは、除外の設定と同じく数える）
			if (!added.has(s.id) && userEx.has(s.id)) { if (keep) pinRestored.add(s.id); else { userOut.push(s.id); return; } }
			if (!added.has(s.id) && ((posOut && positionSkillIds.has(s.id)) || (excluding && outsideExcludesSkill(findSkill(s.id), oex)))) { if (keep) pinRestored.add(s.id); else { excludeOut.push(s.id); return; } }
			ids.push(s.id);
		});
		const out = { ok: true, ids: ids, set: new Set(ids), takenIds: Array.from(taken), offIds: Array.from(off), skillExcludedIds: Array.from(skipped), raceExcludedIds: raceOut, race: race,
			optionExcludedIds: excludeOut, outsideExclude: oex, filtered: !!wanted,
			noRaceExcludedIds: noRaceOut, recommendExcludedIds: userOut, distKey: distKey };
		// ピンを渡したときだけ足す。pinIds＝必ず含めるピン（押した順）・pinRestoredIds＝除外から戻したピン・pinRejected＝戻せなかったピンと理由
		if (pins.length > 0) {
			// 母集団の元（taggedSkillPool）に無いピン: 金・①で取得・①でOFF なら、その理由。どれでもなければ unknown
			pins.forEach(id => {
				if (seen.has(id) || pinRejected.has(id)) return;
				const row = skillPtData.skillPt.get(id);
				pinRejected.set(id, row && row.rarity === 'gold' ? OUTSIDE_PIN_REASON.gold : taken.has(id) ? OUTSIDE_PIN_REASON.taken : off.has(id) ? OUTSIDE_PIN_REASON.off : OUTSIDE_PIN_REASON.unknown);
			});
			out.pinIds = pins.filter(id => !pinRejected.has(id));
			out.pinRestoredIds = pins.filter(id => pinRestored.has(id));
			out.pinRejected = pins.filter(id => pinRejected.has(id)).map(id => ({ skillId: id, reason: pinRejected.get(id) }));
		}
		return out;
	}
	/* ---- ピン止め ----
	   ピン止めしたスキルは、必ず取得候補に含めて計算する（含められるカードの組み合わせだけを探す）。
	   入れ直せなかったピンの理由（内部の値）:
	     taken …①で取得／distance・style・surface …①の絞り込み（距離・脚質・バ場）に合わない／off …①でOFF／race …選択中のレースの条件に合わない／
	     added …②で追加済み（ピンを効かせない）／none …含められるカードの組み合わせがない／gold …金スキル（ピンは白にだけ付く）／unknown …母集団の元（taggedSkillPool）に無い */
	const OUTSIDE_PIN_REASON = { taken: 'taken', distance: 'distance', style: 'style', surface: 'surface', off: 'off', race: 'race', added: 'added', none: 'none', gold: 'gold', unknown: 'unknown' };
	/** ピンの判定の打ち切り（ms。メインスレッドで回すので短くする） */
	const OUTSIDE_PIN_JUDGE_MS = 100;
	/** ピンのスキルID の並び（文字列・重複なし・押した順）。引けるかどうかは母集団の側で見る（引けないものは unknown） */
	function outsidePinIdsOf(stored) {
		const out = [];
		(Array.isArray(stored) ? stored : []).forEach(id => { if (typeof id === 'string' && id && out.indexOf(id) === -1) out.push(id); });
		return out;
	}
	/** ①の絞り込みに合わないピンの理由（軸ごとに見て、最初に合わない軸。どの軸だけでも合うなら距離） */
	function outsidePinFilterReasonOf(r, skillId) {
		const sel = resolvedFilterOf(r);
		const target = raceLockedTargetOf(raceOfRoster(r));
		const s = findSkill(skillId);
		const k = ROSTER_FILTER_AXIS_KEYS.find(key => sel[key] !== undefined && s && !matchesFilters(s, { [key]: [sel[key]] }, target));
		if (!k && s && raceVenueRejectsSkill(s, raceOfRoster(r))) return OUTSIDE_PIN_REASON.race;   // レース場で外れたもの
		return OUTSIDE_PIN_REASON[k || 'distance'];
	}
	/** 提案から除外したスキルID（roster.outsideSkillExcluded。小窓のチェックを外したスキル）のうち、収録データで引けるものだけ。保存値は書き換えない。この計算（母集団）にだけ効かせる */
	function outsideSkillExcludedIdsOf(roster) {
		const stored = (roster && Array.isArray(roster.outsideSkillExcluded)) ? roster.outsideSkillExcluded : [];
		const out = [];
		stored.forEach(id => { if (typeof id === 'string' && id && out.indexOf(id) === -1 && findSkill(id)) out.push(id); });
		return out;
	}
	/** 提案から外したカードID（roster.outsideCardExcluded）のうち、収録データで引けるものだけ。保存値は書き換えない */
	function outsideExcludedIdsOf(roster) {
		const stored = (roster && Array.isArray(roster.outsideCardExcluded)) ? roster.outsideCardExcluded : [];
		const out = [];
		stored.forEach(id => { if (typeof id === 'string' && id && out.indexOf(id) === -1 && findCard(id)) out.push(id); });
		return out;
	}
	/* ------------------------------------------------------------
	 * 距離ごとの個別除外
	 * 保存は umaSkillDeck:userData の最上位の1項目 recommendExcluded（例：{ "long": [スキルid, …], "none": [スキルid] }）。
	 * 触ったときだけ書く・空の区分は消す・全部空なら項目ごと消す・schemaVersion は上げない。
	 * 書き出し・取り込み（replaceUserData）・取り込みの「元に戻す」は userData を丸ごと扱うので、何もしなくても乗る。
	 * 知らない区分のキー・引けない id・重複は、読まない（使わない）が書き換えない（消すのは、利用者がその id を「戻す」したときだけ）。
	 * 区分は距離の軸の値（short・mile・medium・long）と「距離指定なし」（none）。決め方は resolvedFilterOf(roster).distance（レースで固定した距離を含む）。
	 * オススメサポの母集団から出さない（カードの点数にも入れない。②で追加済みのものは、除外の設定と同じく数える）。脚質オススメでは「除外中」で出す。
	 * ------------------------------------------------------------ */
	const RECOMMEND_EXCLUDED_KEY = 'recommendExcluded';
	const RECOMMEND_NONE_KEY = 'none';
	const recommendExcludedListeners = [];
	function recommendDistKeys() {
		const axis = TAG_AXES.find(a => a.key === 'distance');
		return (axis ? pickableOptions(axis).map(o => o.v) : []).concat([RECOMMEND_NONE_KEY]);
	}
	/** 編成の距離の区分（レースで固定した距離を含む）。決まっていなければ none */
	function recommendDistKeyOf(roster) {
		const d = resolvedFilterOf(roster).distance;
		return d && recommendDistKeys().indexOf(d) !== -1 ? d : RECOMMEND_NONE_KEY;
	}
	function recommendDistLabel(key) {
		return key === RECOMMEND_NONE_KEY ? '距離指定なし' : (tagOptionLabel('distance', key) || key);
	}
	function recommendExcludedRaw() {
		const raw = ensureUserData()[RECOMMEND_EXCLUDED_KEY];
		return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : null;
	}
	/** 区分で除外しているスキルの id（保存値のうち、知らない区分でなく・引けて・重複しないもの。並びは外した順） */
	function recommendExcludedIdsOf(key) {
		const raw = recommendExcludedRaw();
		if (!raw || recommendDistKeys().indexOf(key) === -1) return [];
		const out = [];
		(Array.isArray(raw[key]) ? raw[key] : []).forEach(id => { if (typeof id === 'string' && id && out.indexOf(id) === -1 && findSkill(id)) out.push(id); });
		return out;
	}
	function recommendExcludedSnapshot() {
		const raw = ensureUserData()[RECOMMEND_EXCLUDED_KEY];
		return raw === undefined ? undefined : JSON.parse(JSON.stringify(raw));
	}
	function writeRecommendExcluded(next) {
		const d = ensureUserData();
		if (next === undefined || (next && typeof next === 'object' && !Array.isArray(next) && Object.keys(next).length === 0)) delete d[RECOMMEND_EXCLUDED_KEY];
		else d[RECOMMEND_EXCLUDED_KEY] = next;
		saveUserData();
	}
	function notifyRecommendExcluded() {
		recommendExcludedListeners.forEach(fn => { try { fn(); } catch (e) { /* 1つの画面の不具合でほかを止めない */ } });
	}
	/**
	 * 区分 key のオススメから、スキル id を外す（excluded=true）／戻す（false）。変えたら true。外す・戻すは「元に戻す」に1回ずつ積む。
	 * 元に戻す: 変える前の recommendExcluded（userData の項目）を丸ごと書き戻す（項目が無かったなら項目ごと消す）。
	 * opts.quiet … 元に戻すには積むが、トーストは出さない（オススメサポの一覧のチェックの付け外し）
	 * opts.silent … 開いている小窓の計算し直しを起こさない（オススメサポの一覧のチェックの付け外し。「再計算」を押すまで反映しない）。元に戻す・戻すは反映する
	 * 触るのはその id だけ（知らない区分・引けない id は残す。戻すときは、その区分の同じ id をすべて消す）
	 */
	function setRecommendExcluded(key, id, excluded, opts) {
		if (recommendDistKeys().indexOf(key) === -1 || typeof id !== 'string' || !id || !findSkill(id)) return false;
		const rawAll = recommendExcludedRaw() || {};
		const cur = Array.isArray(rawAll[key]) ? rawAll[key].slice() : [];
		const has = cur.indexOf(id) !== -1;
		if (!!excluded === has) return false;
		const prev = recommendExcludedSnapshot();
		const next = Object.assign({}, rawAll);
		const arr = excluded ? cur.concat([id]) : cur.filter(x => x !== id);
		if (arr.length === 0) delete next[key]; else next[key] = arr;
		const label = recommendDistLabel(key);
		const name = getSkillName(id);
		pushUndo({
			scope: 'list',
			doneLabel: excluded ? name + 'を' + label + 'のオススメから外しました' : name + 'を' + label + 'のオススメに戻しました',
			undoneLabel: excluded ? name + 'を' + label + 'のオススメに戻しました' : name + 'を' + label + 'のオススメから外しました',
			quiet: !!(opts && opts.quiet),
			probe: () => String(probeOf(recommendExcludedSnapshot())),
			apply: () => { writeRecommendExcluded(prev === undefined ? undefined : JSON.parse(JSON.stringify(prev))); notifyRecommendExcluded(); return true; }
		});
		writeRecommendExcluded(next);
		if (!(opts && opts.silent)) notifyRecommendExcluded();
		return true;
	}
	/** 区分 key で外している（読める）スキルをすべて戻す。「元に戻す」に1回だけ積む。変えたら true。知らない id は残す */
	function clearRecommendExcluded(key) {
		const ids = recommendExcludedIdsOf(key);
		if (ids.length === 0) return false;
		const rawAll = recommendExcludedRaw() || {};
		const prev = recommendExcludedSnapshot();
		const next = Object.assign({}, rawAll);
		const keep = (Array.isArray(rawAll[key]) ? rawAll[key] : []).filter(x => ids.indexOf(x) === -1);
		if (keep.length === 0) delete next[key]; else next[key] = keep;
		const label = recommendDistLabel(key);
		pushUndo({
			scope: 'list',
			doneLabel: label + 'のオススメから外した' + ids.length + '種を戻しました',
			undoneLabel: label + 'のオススメから' + ids.length + '種を外しました',
			probe: () => String(probeOf(recommendExcludedSnapshot())),
			apply: () => { writeRecommendExcluded(prev === undefined ? undefined : JSON.parse(JSON.stringify(prev))); notifyRecommendExcluded(); return true; }
		});
		writeRecommendExcluded(next);
		notifyRecommendExcluded();
		return true;
	}
	/**
	 * 候補のカード: SSR・SR、グループでない、イベント行が done か none（none は連続イベントのスキルが0件で、ヒントと共通イベントだけを数える。
	 * seeded と行なし〔pending〕は外す）。①の6枚（cardIds のカードだけ）と、提案から外したカードは除く
	 */
	function outsideCandidatesOf(roster, extraExcludedIds) {
		const inRoster = new Set(((roster && roster.cardIds) || []).filter(Boolean));
		const ex = new Set(outsideExcludedIdsOf(roster).concat((extraExcludedIds || []).filter(id => typeof id === 'string')));
		const evOk = (id) => { const s = eventStatusOf(id); return s === 'done' || s === 'none'; };
		// 育成ウマ娘と同じキャラクターのカードは候補（探索の母集団）に入れない
		return listCards().filter(c => c && (c.rarity === 'SSR' || c.rarity === 'SR') && c.isGroup === false
			&& evOk(c.id) && !inRoster.has(c.id) && !ex.has(c.id) && umaSharedCharasOf(roster && roster.umaId, c).length === 0)
			.sort((a, b) => ((b.rarity === 'SSR' ? 1 : 0) - (a.rarity === 'SSR' ? 1 : 0)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	}
	/** 1枚のカードが持つもの: ヒント（dataStatus.hint が done のときだけ）・連続イベント・（キャラクターごとに）共通イベント */
	function outsideCardSourceOf(card) {
		const hs = card.dataStatus && card.dataStatus.hint;
		return { hint: hs === 'done' ? (card.hintSkills || []).map(s => s && s.skillId).filter(Boolean) : [], events: outsideEventsOf(findEventRow(card.id), 'chain') };
	}
	function outsideCommonSourceOf(charaName) {
		return characterEventStatusOf(charaName) === 'done' ? outsideEventsOf(findCharacterEventRow(charaName), 'events') : [];
	}
	/** 指定のカードのキャラクター。グループのカードはメンバー全員（charactersOfCard）、それ以外は charaName の1人（グループの印が無いカードも charaName） */
	function outsideCharasOfCard(card) {
		if (!card) return [];
		if (card.isGroup === true) return charactersOfCard(card);
		return card.charaName ? [card.charaName] : [];
	}

	/**
	 * 問題を組み立てる（母集団・候補・評価の土台・グループ）。
	 *   args: { roster, addedSkillIds（②にあるスキル）, excludedCardIds（追加で外すカード）}
	 */
	function outsideBuild(args) {
		const a = args || {};
		const roster = (a.roster && typeof a.roster === 'object') ? a.roster : (rosterOutsideSink ? rosterOutsideSink.getRoster() : {});
		// ピン（pinSkillIds）は、渡したときだけ母集団に渡す
		const pinIn = outsidePinIdsOf(a.pinSkillIds);
		const pop = outsidePopulationOf(roster, Object.assign({ exclude: (a.exclude && typeof a.exclude === 'object') ? a.exclude : null, addedSkillIds: a.addedSkillIds, noLowHint: a.noLowHint }, pinIn.length > 0 ? { pins: pinIn } : {}));
		if (!pop.ok) return { ok: false, reason: pop.reason };
		if (!trainingMeta.loaded || !trainingSources.supportCard) return { ok: false, reason: 'cards' };
		// 残りの枠に指定したカード（pinnedCardIds）。そのカードで得られるスキルは「得られる」として扱い（探索の出発点の被覆）、
		// 同じキャラクターのカードはオススメの候補から外す。種類の指定・友人の上限は、オススメで選ぶカードにだけ効く（指定したカードは数えない）。
		// グループのカードも指定できる。キャラクターの重なりと共通イベントは、①と同じくメンバー全員（outsideCharasOfCard）で見る
		const pinnedCards = [];
		(Array.isArray(a.pinnedCardIds) ? a.pinnedCardIds : []).forEach(id => {
			const c = typeof id === 'string' ? findCard(id) : null;
			if (c && !pinnedCards.some(x => x.id === c.id || outsideCharasOfCard(x).some(n => outsideCharasOfCard(c).indexOf(n) !== -1))) pinnedCards.push(c);
		});
		const pinnedCharas = new Set();
		pinnedCards.forEach(c => outsideCharasOfCard(c).forEach(n => pinnedCharas.add(n)));
		const cands = outsideCandidatesOf(roster, a.excludedCardIds).filter(c => !pinnedCharas.has(c.charaName));
		const ancestors = outsideAncestorsFn();
		const cardSrc = new Map(cands.concat(pinnedCards).map(c => [c.id, outsideCardSourceOf(c)]));
		const charaOf = (c) => c.charaName;
		const commonSrc = new Map();
		cands.forEach(c => { if (!commonSrc.has(charaOf(c))) commonSrc.set(charaOf(c), outsideCommonSourceOf(charaOf(c))); });
		pinnedCards.forEach(c => outsideCharasOfCard(c).forEach(n => { if (!commonSrc.has(n)) commonSrc.set(n, outsideCommonSourceOf(n)); }));
		// 得られうるスキルの全体から、評価に数える金スキル（前段の鎖のどこかに母集団の白を持つもの）を集める
		const obtainable = new Set();
		const eachId = (events, fn) => events.forEach(ev => ev.alts.forEach(al => al.forEach(fn)));
		cardSrc.forEach(s => { s.hint.forEach(id => obtainable.add(id)); eachId(s.events, id => obtainable.add(id)); });
		commonSrc.forEach(evs => eachId(evs, id => obtainable.add(id)));
		const countableGolds = [];
		// 金スキル自身の条件タグがレースと食い違うときは、その金を点数に数えない（前段の白は白として数える＝expandIds はそのまま）
		obtainable.forEach(id => { if (outsideIsGold(id) && ancestors(id).some(p => pop.set.has(p)) && !(pop.race && raceRejectsSkill(findSkill(id), pop.race))) countableGolds.push(id); });
		countableGolds.sort(compareGameOrder);
		const universe = pop.ids.concat(countableGolds);
		const idx = new Map(universe.map((id, i) => [id, i]));
		const W = Math.max(1, Math.ceil(universe.length / 32));
		// 金スキルを得たら前段の鎖の白も足してから、母集団の中のものだけをビットにする
		const expandIds = (ids) => {
			const out = new Set();
			ids.forEach(id => { out.add(id); if (outsideIsGold(id)) ancestors(id).forEach(p => out.add(p)); });
			return out;
		};
		const mk = (ids) => { const bits = []; expandIds(ids).forEach(id => { const i = idx.get(id); if (i !== undefined) bits.push(i); }); return outsideMaskOf(bits, W); };
		// 種類の指定（typeMin）と友人の上限。選択肢に種類を持たせ、部分集合で落とすのは「落としても種類の指定・友人の上限で困らない」ときだけ
		const friendOpt = outsideOptionsOf(roster).friend;
		const pinnedFriends = pinnedCards.filter(c => cardTypeOrderOf(c) === OUTSIDE_FRIEND_TYPE).length;
		const friendMax = Math.max(0, friendOpt - pinnedFriends);
		const typeMin = Object.assign({}, (a.typeMin && typeof a.typeMin === 'object') ? a.typeMin : {});
		if (friendMax > 0) typeMin[OUTSIDE_FRIEND_TYPE] = 1; else delete typeMin[OUTSIDE_FRIEND_TYPE];
		const hasTypeMin = Object.keys(typeMin).some(k => typeMin[k] > 0);
		const canDom = hasTypeMin ? (x, o) => x.type === o.type : (x, o) => !(x.type === OUTSIDE_FRIEND_TYPE && o.type !== OUTSIDE_FRIEND_TYPE);
		const foldEvents = (opts, events, scope, chara) => outsideFoldEvents(opts, events, mk, canDom, scope, chara);
		const byChara = new Map();
		cands.forEach(c => {
			const src = cardSrc.get(c.id);
			const opts = foldEvents([{ m: mk(src.hint), card: c.id, ssr: c.rarity === 'SSR' ? 1 : 0, picks: [], type: cardTypeOrderOf(c) }], src.events, 'card');
			const k = charaOf(c);
			if (!byChara.has(k)) byChara.set(k, []);
			byChara.get(k).push.apply(byChara.get(k), opts);
		});
		const groups = [];
		Array.from(byChara.keys()).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)).forEach(name => {
			// 2位以下（a.ranked）は、同じキャラクターの別のカードどうしで落とさない（上の順位で使ったカードの代わりになるものが消えるため）
			const raw = byChara.get(name);
			let opts = a.ranked
				? [].concat.apply([], Array.from(new Set(raw.map(o => o.card))).map(id => foldEvents(raw.filter(o => o.card === id), commonSrc.get(name) || [], 'chara')))
				: foldEvents(outsidePareto(raw, canDom), commonSrc.get(name) || [], 'chara');
			opts = opts.filter(o => outsideMaskPop(o.m) > 0);
			if (opts.length > 0) groups.push({ key: name, options: opts });
		});
		// 種類の不足を埋められるキャラクター（候補のカード全部。増分の無いキャラクターも含む）と、その種類
		const fillTypes = new Map();
		cands.forEach(c => { const t = cardTypeOrderOf(c); if (!fillTypes.has(charaOf(c))) fillTypes.set(charaOf(c), []); if (t !== null && fillTypes.get(charaOf(c)).indexOf(t) === -1) fillTypes.get(charaOf(c)).push(t); });
		const typeMinOk = {};
		Object.keys(typeMin).forEach(k => { const n = typeMin[k]; if (typeof n === 'number' && n > 0) typeMinOk[k] = n; });
		// 指定したカードの被覆（探索の出発点）。カードごとの選択肢（イベントの選び方）の直積を取り、部分集合になるものは落とす。
		// picks は { card, scope, eventIndex, choiceIndex }（選択肢が2つ以上あるイベントだけ）
		let bases = [{ m: outsideMaskOf([], W), picks: [] }];
		pinnedCards.forEach(c => {
			const src = cardSrc.get(c.id);
			let opts = foldEvents([{ m: mk(src.hint), card: c.id, ssr: 0, picks: [], type: null }], src.events, 'card');
			// グループのカードは、メンバーごとの共通イベント（選んだ選択肢にはキャラクター名 chara を付ける）
			if (c.isGroup === true) outsideCharasOfCard(c).forEach(n => { opts = foldEvents(opts, commonSrc.get(n) || [], 'chara', n); });
			else opts = foldEvents(opts, commonSrc.get(c.charaName) || [], 'chara');
			const next = [];
			bases.forEach(b => opts.forEach(o => next.push({ m: outsideMaskOr(b.m, o.m), picks: b.picks.concat(o.picks.map(p => Object.assign({ card: c.id }, p))) })));
			bases = outsidePareto(next);
		});
		const prob = { ok: true, roster: roster, pop: pop, cands: cands, cardSrc: cardSrc, commonSrc: commonSrc, universe: universe, idx: idx, W: W,
			countableGolds: new Set(countableGolds), groups: groups, expandIds: expandIds, ancestors: ancestors,
			// 組のどちらかが②にあれば、もう一方も「追加済み」（一覧で選べない・追加しない・下段の追加済みに数える）
			added: new Set(withEquivalents((a.addedSkillIds || []).filter(id => typeof id === 'string'))),
			typeMin: typeMinOk, pinned: pinnedCards, bases: bases,
			cons: { typeMin: typeMinOk, friendType: OUTSIDE_FRIEND_TYPE, friendMax: friendMax, fill: Array.from(fillTypes.keys()).sort().map(k => ({ key: k, types: fillTypes.get(k) })),
				bases: bases.map(b => b.m) } };
		// ピンを渡したときだけ。pins＝{ ids（必ず含めるピン）, restored, rejected }・reqBits＝ピンの universe の番号（ids の順）。探索には cons.req（ビット列）で渡す
		if (pop.pinIds) {
			prob.pins = { ids: pop.pinIds.slice(), restored: pop.pinRestoredIds.slice(), rejected: pop.pinRejected.map(x => Object.assign({}, x)) };
			prob.reqBits = pop.pinIds.map(id => idx.get(id));
			if (prob.reqBits.length > 0) prob.cons.req = outsideMaskOf(prob.reqBits, W);
		}
		// Pt の順: 白スキルの Pt の合計が大きい組を探す（金スキルは 0。合計の欄の Pt と同じ数え方）
		/* 組の順。重みは「1つ目の値×桁＋2つ目の値」で、同じ値の組は2つ目の値の大きい順になる。
		   ①の「オススメの組」: 種類の順（金スキルは前段の白と合わせて1種なので、金の重みは Pt だけ）→ Pt ／ Pt の順 → 種類。
		   因子周回: Pt の順 → 点数（Pt は合計の欄と同じ白スキルの分）。点数の順は重みを付けない（金スキルと前段の白で2点。小窓の「？」の説明のとおり） */
		{
			const price = (id) => rosterPickPrice(id, a.pricePercent || 0);
			const kind = (id) => (pop.set.has(id) ? 1 : 0);
			const own = (id) => { if (!pop.set.has(id)) return 0; const p = outsidePtOf([id]); return p.ok ? p.own : 0; };
			if (a.sortBy === 'rosterKinds') prob.cons.weights = universe.map(id => kind(id) * OUTSIDE_TIE_UNIT + price(id));
			if (a.sortBy === 'rosterPt') prob.cons.weights = universe.map(id => price(id) * 1000 + kind(id));
			if (a.sortBy === 'pt') prob.cons.weights = universe.map(id => own(id) * 1000 + 1);
		}
		return prob;
	}

	// 検査用: ピンの判定を差し替える（null で元に戻す）。fn(prob, K, pinIds) が { result: 'ok'|'ng'|'timeout', witness? } を返す。「含められない」状態を作るためだけに使う
	let outsidePinJudgeOverride = null;
	/**
	 * ピンを「すべて含められるか」の判定（探索とは別。ピンを押した瞬間に使う）。問題（outsideBuild の結果）の groups・universe だけを見る。
	 *   opts.pins … 判定するピンのスキルID（無ければ prob.pins.ids）／opts.deadlineMs … 打ち切り（既定 100ms）
	 * ピンだけに射影した選択肢で、まだ含めていないピンのうち「含められるグループが最も少ないもの」から分ける深さ優先。
	 * 守るもの: 選ぶのは K 枚まで・同じキャラクター（グループ）は1枚・友人は friendMax 枚まで・種類の指定（残りの枚数で使っていないキャラクターから埋められる。探索の feasible と同じ照合）・
	 * 残りの枠のカードの被覆（bases。どれか1つから始める）。射影が同じグループ（種類・埋められる種類も同じ）は代表の1つだけ試す。
	 * 返り値: { result: 'ok'（含められる）|'ng'（含められない）|'timeout'（打ち切り）|'unknown'（ピンが universe に無い＝この問題では判定できない）,
	 *   witness: { base, picks: [{ g（groups の番号）, oi（options の番号）}] }（ok のとき）, missing: [universe に無いピン], nodes, ms }
	 */
	function outsidePinFeasible(prob, K, opts) {
		const o = opts || {};
		const t0 = outsideNow();
		const pins = outsidePinIdsOf(Array.isArray(o.pins) ? o.pins : (prob && prob.pins ? prob.pins.ids : []));
		const done = (r) => Object.assign({ witness: null, missing: [], nodes: 0 }, r, { ms: outsideNow() - t0 });
		if (!prob || !prob.ok) return done({ result: 'unknown' });
		const missing = pins.filter(id => !prob.idx.has(id));
		if (missing.length > 0) return done({ result: 'unknown', missing: missing });
		if (typeof outsidePinJudgeOverride === 'function' && pins.length > 0) {
			const r = outsidePinJudgeOverride(prob, K, pins.slice()) || {};
			return done({ result: r.result === 'ok' || r.result === 'timeout' ? r.result : 'ng', witness: r.result === 'ok' && r.witness ? r.witness : null });
		}
		const deadlineAt = t0 + (typeof o.deadlineMs === 'number' && o.deadlineMs >= 0 ? o.deadlineMs : OUTSIDE_PIN_JUDGE_MS);
		const bits = pins.map(id => prob.idx.get(id));
		const P = bits.length;
		const hasBit = (m, b) => (m[b >> 5] & (1 << (b & 31))) !== 0;
		const projOf = (m) => { let pr = 0; for (let j = 0; j < P; j++) if (hasBit(m, bits[j])) pr |= (1 << j); return pr; };
		if (P > 30) return done({ result: 'timeout' });   // ピンを 31 個以上は扱わない（ビットの幅）。画面は押した数だけなので起きない想定
		const FULL = (1 << P) - 1;
		const cons = prob.cons || {};
		const friendType = typeof cons.friendType === 'number' ? cons.friendType : null;
		const friendMax = typeof cons.friendMax === 'number' ? cons.friendMax : Infinity;
		const typeMin = new Map();
		Object.keys(cons.typeMin || {}).forEach(k => { const n = cons.typeMin[k]; if (typeof n === 'number' && n > 0) typeMin.set(Number(k), n); });
		const minTypes = Array.from(typeMin.keys()).sort((a, b) => a - b);
		const fill = (Array.isArray(cons.fill) ? cons.fill : []).map(e => ({ key: e.key, types: new Set((e.types || []).filter(t => typeof t === 'number')) }));
		const fillIdx = new Map(fill.map((e, i) => [e.key, i]));
		// 種類の指定: picks（選んだもの）に、残り left 枚で使っていないキャラクターを足して満たせるか（outsideEngine の feasible と同じ照合）
		const typeOk = (picks, left) => {
			if (minTypes.length === 0) return true;
			const need = [];
			for (const t of minTypes) {
				const want = typeMin.get(t);
				if (t === friendType && want > friendMax) return false;
				let have = 0; picks.forEach(p => { if (p.type === t) have++; });
				for (let i = have; i < want; i++) need.push(t);
			}
			if (need.length === 0) return true;
			if (need.length > left) return false;
			const used = new Set(picks.map(p => fillIdx.get(p.key)).filter(i => i !== undefined));
			const owner = new Map();
			const aug = (ni, seen) => {
				for (let fi = 0; fi < fill.length; fi++) {
					if (!fill[fi].types.has(need[ni]) || used.has(fi) || seen.has(fi)) continue;
					seen.add(fi);
					const cur = owner.get(fi);
					if (cur === undefined || aug(cur, seen)) { owner.set(fi, ni); return true; }
				}
				return false;
			};
			for (let ni = 0; ni < need.length; ni++) if (!aug(ni, new Set())) return false;
			return true;
		};
		// ピンだけに射影した選択肢（グループごと。同じ射影・同じ種類はビットの多いものを代表に・同じ種類の中で部分集合になる射影は落とす）
		const groups = [];
		(prob.groups || []).forEach((g, gi) => {
			const seen = new Map();
			g.options.forEach((op, oi) => {
				const pr = projOf(op.m);
				if (pr === 0) return;
				const t = typeof op.type === 'number' ? op.type : null;
				const k = pr + ':' + t;
				const pc = outsideMaskPop(op.m);
				if (!seen.has(k) || seen.get(k).pc < pc) seen.set(k, { pr: pr, type: t, oi: oi, pc: pc });
			});
			const opts2 = Array.from(seen.values()).filter((x, _, arr) => !arr.some(y => y !== x && y.type === x.type && y.pr !== x.pr && (x.pr & ~y.pr) === 0));
			if (opts2.length === 0) return;
			const fe = fillIdx.has(g.key) ? Array.from(fill[fillIdx.get(g.key)].types).sort().join('.') : '';
			groups.push({ gi: gi, key: g.key, opts: opts2, sig: opts2.map(x => x.pr + ':' + x.type).sort().join(',') + '|' + fe });
		});
		const byBit = Array.from({ length: P }, () => []);
		groups.forEach((g, i) => g.opts.forEach((x, k) => { for (let j = 0; j < P; j++) if (x.pr & (1 << j)) byBit[j].push([i, k]); }));
		let maxPr = 0;
		groups.forEach(g => g.opts.forEach(x => { const n = outsidePopcount32(x.pr); if (n > maxPr) maxPr = n; }));
		let nodes = 0, timedOut = false, witness = null;
		const used = new Uint8Array(groups.length);
		const picks = [];
		const dfs = (cov, depth, base) => {
			if ((++nodes & 255) === 0 && outsideNow() >= deadlineAt) timedOut = true;
			if (timedOut) return false;
			if (cov === FULL) {
				if (!typeOk(picks, K - depth)) return false;
				witness = { base: base, picks: picks.map(p => ({ g: p.gi, oi: p.oi })) };
				return true;
			}
			const left = K - depth;
			if (left <= 0 || outsidePopcount32(FULL & ~cov) > left * maxPr) return false;
			let bj = -1, bn = Infinity;
			for (let j = 0; j < P; j++) {
				if (cov & (1 << j)) continue;
				let n = 0; for (const [i] of byBit[j]) if (!used[i]) n++;
				if (n === 0) return false;
				if (n < bn) { bn = n; bj = j; }
			}
			let friends = 0; picks.forEach(p => { if (friendType !== null && p.type === friendType) friends++; });
			const tried = new Set();
			for (const [i, k] of byBit[bj]) {
				if (used[i]) continue;
				const g = groups[i], x = g.opts[k];
				if (friendType !== null && x.type === friendType && friends >= friendMax) continue;
				const sk = g.sig + '#' + k;
				if (tried.has(sk)) continue;
				tried.add(sk);
				used[i] = 1; picks.push({ key: g.key, type: x.type, gi: g.gi, oi: x.oi });
				const ok = dfs(cov | x.pr, depth + 1, base);
				picks.pop(); used[i] = 0;
				if (ok) return true;
				if (timedOut) return false;
			}
			return false;
		};
		const bases = Array.isArray(cons.bases) && cons.bases.length > 0 ? cons.bases : [null];
		let ok = false;
		for (let bi = 0; bi < bases.length && !ok && !timedOut; bi++) ok = dfs(bases[bi] ? projOf(bases[bi]) : 0, 0, bi);
		return done({ result: ok ? 'ok' : (timedOut ? 'timeout' : 'ng'), witness: ok ? witness : null, nodes: nodes });
	}
	/** ピンのうち、1つだけでも含められないもの（判定が ng のとき、どのピンが原因かを返すため）。1つずつでは全部含められるなら、全部を返す（組み合わせとして含められない） */
	function outsidePinCulprits(prob, K, pins, deadlineMs) {
		const alone = pins.filter(id => outsidePinFeasible(prob, K, { pins: [id], deadlineMs: deadlineMs }).result === 'ng');
		return alone.length > 0 ? alone : pins.slice();
	}

	/**
	 * 選んだ組み合わせ（options の配列）の結果を組み立てる。
	 * 種類の指定があれば、まず不足する種類を、使っていないキャラクターのカードで埋める（照合。キャラクターは、その種類のカードの SSR → カード番号の順に試す）。
	 * 足りない枚数は SSR → カード番号の昇順で（同じキャラクターを避けて）埋める。友人のカードは、全部で最大1枚（種類の指定に関係なく）。
	 */
	function outsideAssemble(prob, chosen, K, search) {
		// 指定したカード（prob.pinned）も結果に入れる（並び・増分は指定したカードを先に数える。pinned の印）。選んだ出発点（search.base）の選び方を使う
		const pinned = prob.pinned || [];
		const pinnedIds = pinned.map(c => c.id);
		const cardBy = new Map(prob.cands.concat(pinned).map(c => [c.id, c]));
		const used = new Set(chosen.map(o => cardBy.get(o.card).charaName));
		pinned.forEach(c => outsideCharasOfCard(c).forEach(n => used.add(n)));   // グループのカードはメンバー全員
		const picksOf = new Map(chosen.map(o => [o.card, o.picks || []]));
		const base = (prob.bases && prob.bases[search && search.base ? search.base : 0]) || { picks: [] };
		pinnedIds.forEach(id => picksOf.set(id, base.picks.filter(p => p.card === id).map(p => Object.assign({ scope: p.scope, eventIndex: p.eventIndex, choiceIndex: p.choiceIndex }, p.chara ? { chara: p.chara } : {}))));
		const order = chosen.map(o => o.card);
		const typeOfCard = (id) => cardTypeOrderOf(cardBy.get(id));
		const need = [];
		Object.keys(prob.typeMin || {}).map(Number).sort((x, y) => x - y).forEach(t => {
			const have = order.filter(id => typeOfCard(id) === t).length;
			for (let i = have; i < prob.typeMin[t]; i++) need.push(t);
		});
		if (need.length > 0 && order.length + need.length <= K) {
			const firstCardOf = new Map();   // 「キャラクター|種類」→ その種類の最初のカード（SSR → 番号の順）
			const charasByType = new Map();
			prob.cands.forEach(c => {
				if (used.has(c.charaName)) return;
				const t = cardTypeOrderOf(c), key = c.charaName + '|' + t;
				if (firstCardOf.has(key)) return;
				firstCardOf.set(key, c.id);
				if (!charasByType.has(t)) charasByType.set(t, []);
				charasByType.get(t).push(c.charaName);
			});
			const owner = new Map();
			const aug = (ni, seen) => {
				for (const ch of (charasByType.get(need[ni]) || [])) {
					if (seen.has(ch)) continue;
					seen.add(ch);
					const cur = owner.get(ch);
					if (cur === undefined || aug(cur, seen)) { owner.set(ch, ni); return true; }
				}
				return false;
			};
			let ok = true;
			for (let ni = 0; ni < need.length; ni++) if (!aug(ni, new Set())) { ok = false; break; }
			if (ok) {
				const byNeed = [];
				owner.forEach((ni, ch) => { byNeed[ni] = firstCardOf.get(ch + '|' + need[ni]); });
				byNeed.forEach(id => { used.add(cardBy.get(id).charaName); order.push(id); picksOf.set(id, []); });
			}
		}
		for (const c of prob.cands) {
			if (order.length >= K) break;
			if (used.has(c.charaName)) continue;
			if (cardTypeOrderOf(c) === OUTSIDE_FRIEND_TYPE && order.filter(id => typeOfCard(id) === OUTSIDE_FRIEND_TYPE).length >= prob.cons.friendMax) continue;
			used.add(c.charaName); order.push(c.id); picksOf.set(c.id, []);
		}
		// 指定したカードを先に、続けてオススメで選んだカード
		const all = pinnedIds.concat(order);
		// 由来（ヒント／イベント／確定か）。金スキルを得たら前段の鎖の白も同じ由来で足す
		const flagsByCard = new Map();
		all.forEach(cardId => {
			const card = cardBy.get(cardId);
			const flags = new Map();
			const put = (id, kind, sure) => {
				const cur = flags.get(id) || { hint: false, event: false, sure: false, viaGold: false };
				if (kind === 'hint') cur.hint = true; else cur.event = true;
				if (sure) cur.sure = true;
				flags.set(id, cur);
			};
			const src = prob.cardSrc.get(cardId);
			src.hint.forEach(id => put(id, 'hint', true));
			const picks = picksOf.get(cardId) || [];
			// chara … 共通イベントのキャラクター（グループのカードはメンバーごとに選択肢が別なので、picks の chara で照らす）
			const eventsOut = (events, scope, chara) => events.forEach(ev => {
				if (ev.alts.length === 1) { ev.alts[0].forEach(id => put(id, 'event', true)); return; }
				const p = picks.find(x => x.scope === scope && x.eventIndex === ev.idx && (chara === undefined || x.chara === chara));
				if (!p) return;
				ev.alts[p.choiceIndex].forEach(id => put(id, 'event', ev.alts.every(al => al.indexOf(id) !== -1)));
			});
			eventsOut(src.events, 'card');
			// グループのカード（残りの枠に指定したもの）は、探索の出発点（outsideBuild の bases）と同じく、メンバー全員の共通イベントを数える
			if (card.isGroup === true) outsideCharasOfCard(card).forEach(n => eventsOut(prob.commonSrc.get(n) || [], 'chara', n));
			else eventsOut(prob.commonSrc.get(card.charaName) || [], 'chara');
			Array.from(flags.keys()).forEach(id => {
				if (!outsideIsGold(id)) return;
				const g = flags.get(id);
				prob.ancestors(id).forEach(p => {
					const cur = flags.get(p) || { hint: false, event: false, sure: false, viaGold: true };
					cur.hint = cur.hint || g.hint; cur.event = cur.event || g.event; cur.sure = cur.sure || g.sure;
					flags.set(p, cur);
				});
			});
			flagsByCard.set(cardId, flags);
		});
		const scoredOf = (flags) => Array.from(flags.keys()).filter(id => prob.idx.has(id));
		// 増分（カードを増分の大きい順に並べたときの、点数の増え方）。同じなら SSR → カード番号
		const sets = new Map(all.map(id => [id, new Set(scoredOf(flagsByCard.get(id)))]));
		const covered = new Set();
		const left = order.slice();
		const ranked = [];
		// 指定したカードは枠の順に先に数える
		pinnedIds.forEach(id => { let gn = 0; sets.get(id).forEach(x => { if (!covered.has(x)) gn++; }); sets.get(id).forEach(x => covered.add(x)); ranked.push({ id: id, gain: gn }); });
		while (left.length > 0) {
			let bi = 0, bg = -1;
			left.forEach((id, i) => {
				let gn = 0; sets.get(id).forEach(x => { if (!covered.has(x)) gn++; });
				const better = gn > bg || (gn === bg && ((cardBy.get(id).rarity === 'SSR') > (cardBy.get(left[bi]).rarity === 'SSR')
					|| (cardBy.get(id).rarity === cardBy.get(left[bi]).rarity && id < left[bi])));
				if (better) { bi = i; bg = gn; }
			});
			const id = left.splice(bi, 1)[0];
			sets.get(id).forEach(x => covered.add(x));
			ranked.push({ id: id, gain: bg });
		}
		// スキルごとの由来
		const skillFlags = new Map();
		all.forEach(cardId => {
			flagsByCard.get(cardId).forEach((f, id) => {
				if (!prob.idx.has(id)) return;
				const cur = skillFlags.get(id) || { hint: false, event: false, sure: false, direct: false, cardIds: [] };
				cur.hint = cur.hint || f.hint; cur.event = cur.event || f.event; cur.sure = cur.sure || f.sure; cur.direct = cur.direct || !f.viaGold;
				if (cur.cardIds.indexOf(cardId) === -1) cur.cardIds.push(cardId);
				skillFlags.set(id, cur);
			});
		});
		const entryOf = (id) => {
			const f = skillFlags.get(id);
			return { skillId: id, name: getSkillName(id), hint: f.hint, event: f.event, unsure: !f.sure, viaGold: !f.direct, added: prob.added.has(id), cardIds: f.cardIds.slice() };
		};
		const whiteIds = Array.from(skillFlags.keys()).filter(id => prob.pop.set.has(id));
		const goldIds = Array.from(skillFlags.keys()).filter(id => prob.countableGolds.has(id));
		const idxOrder = (a, b) => prob.idx.get(a) - prob.idx.get(b);
		whiteIds.sort(idxOrder); goldIds.sort(idxOrder);
		const skills = whiteIds.map(entryOf), golds = goldIds.map(entryOf);
		// 画面の「＋N種」: 種数（countSkillKinds）で数えた増分。カードを種数の増分の大きい順（同じなら SSR → カード番号）に足したとき、
		// 新しく増える種数。合計は counts.kinds と一致する（点数の増分 gain は、金スキルと前段の白を別々に数えるので合計が一致しない）
		const kindCover = new Map(all.map(id => [id, whiteIds.filter(x => sets.get(id).has(x)).concat(goldIds.filter(x => sets.get(id).has(x)))]));
		const kindOrder = [];
		const kindGainOf = new Map();
		{
			let cum = new Set(), curKinds = 0;
			// 指定したカードは枠の順に先に数える
			pinnedIds.forEach(id => { kindCover.get(id).forEach(x => cum.add(x)); const k = countSkillKinds(Array.from(cum)); kindOrder.push(id); kindGainOf.set(id, k - curKinds); curKinds = k; });
			const leftK = order.slice();
			while (leftK.length > 0) {
				let bi = 0, bg = -1, bk = 0;
				leftK.forEach((id, i) => {
					const next = new Set(cum); kindCover.get(id).forEach(x => next.add(x));
					const k = countSkillKinds(Array.from(next));
					const gn = k - curKinds;
					const better = gn > bg || (gn === bg && ((cardBy.get(id).rarity === 'SSR') > (cardBy.get(leftK[bi]).rarity === 'SSR')
						|| (cardBy.get(id).rarity === cardBy.get(leftK[bi]).rarity && id < leftK[bi])));
					if (better) { bi = i; bg = gn; bk = k; }
				});
				const id = leftK.splice(bi, 1)[0];
				kindCover.get(id).forEach(x => cum.add(x));
				curKinds = bk;
				kindOrder.push(id);
				kindGainOf.set(id, bg);
			}
		}
		const cards = ranked.map(r => {
			const c = cardBy.get(r.id), set = sets.get(r.id);
			return { cardId: r.id, charaName: c.charaName, label: formatEntryLabel(c), rarity: c.rarity, gain: r.gain, kindGain: kindGainOf.get(r.id), pinned: pinnedIds.indexOf(r.id) !== -1,
				skillIds: whiteIds.filter(id => set.has(id)), goldIds: goldIds.filter(id => set.has(id)), picks: (picksOf.get(r.id) || []).map(p => Object.assign({}, p)) };
		});
		return { ok: true, partial: !!search.partial, count: K,
			score: whiteIds.length + goldIds.length,
			cards: cards, kindOrder: kindOrder, skills: skills, golds: golds,
			// 種数は countSkillKinds（金スキルと前段の白で1種）、金スキルの数は併記。hintWhiteCount はヒントで得られる白の数（イベントでも得られるものを含む）
			counts: { kinds: countSkillKinds(whiteIds.concat(goldIds)), gold: goldIds.length, white: whiteIds.length,
				hintWhiteCount: skills.filter(x => x.hint).length, added: skills.filter(x => x.added).length },
			stats: { engineScore: search.best ? search.best.score : 0, nodes: search.nodes, ms: search.ms, groups: search.groups, candidates: prob.cands.length, population: prob.pop.ids.length, goldCountable: prob.countableGolds.size } };
	}

	/**
	 * 組み合わせを探す。args: { roster, addedSkillIds, count（1〜6）, typeMin（{ 種類: 枚数 }）, exclude（{ 軸: [値…] }）, excludedCardIds, deadlineMs（既定1500）, sliceMs（既定8）}
	 * count・typeMin・exclude は、無ければセットの指定（roster.outsideOptions。それも無ければ5枚・種類の指定なし・除外は初期値）。
	 * 非同期版 outsideSolve は区切りごとに画面へ譲り、締め切りに達したら、そのときの最良に partial:true を付けて返す。
	 * 結果の形は outsideAssemble を参照。元データが読めていないときは { ok:false, reason }。
	 */
	/** 「何種類以上」を満たす種類の指定を決めて、問題に入れる（足りない種類の選び方を1つずつ試し、いちばん良いもの） */
	/* 試す探索を1つずつ yield で渡し、結果を受け取る。回し方（まとめて・区切って譲る）は呼び出し側が決める */
	function* outsideKindsSteps(prob, K, kinds, need) {
		const typeOf = new Map(prob.cands.concat(prob.pinned).map(c => [c.id, cardTypeOrderOf(c)]));
		const held = new Set(prob.pinned.map(c => typeOf.get(c.id)));
		const base = Object.assign({}, need, prob.cons.friendMax > 0 ? { [OUTSIDE_FRIEND_TYPE]: 1 } : {});
		const use = (tm) => { prob.typeMin = tm; prob.cons.typeMin = tm; };
		const engine = () => outsideEngine(prob.groups, prob.W, K, prob.cons);
		use(base);
		const first = yield engine();
		if (first.infeasible) return;
		if (first.best && new Set([...held, ...first.best.picks.map(o => typeOf.get(o.card))]).size >= kinds) return;
		const have = new Set([...held, ...Object.keys(base).map(Number)]), rest = [1, 2, 3, 4, 5].filter(t => !have.has(t)), m = kinds - have.size;
		if (m <= 0) { use(base); return; }
		const combos = [], pick = (from, acc) => { if (acc.length === m) { combos.push(acc); return; } for (let i = from; i < rest.length; i++) pick(i + 1, acc.concat(rest[i])); };
		pick(0, []);
		let best = null, score = -1;
		for (const c of combos) {
			const tm = Object.assign({}, base); c.forEach(t => { tm[t] = 1; });
			use(tm);
			const r = yield engine();
			if (!r.infeasible && (r.best ? r.best.score : 0) > score) { score = r.best ? r.best.score : 0; best = tm; }
		}
		// どれも満たせないときは、足りない種類を全部求めて「指定を満たせません」を出す
		if (!best) { best = Object.assign({}, base); rest.forEach(t => { best[t] = 1; }); }
		use(best);
	}
	const OUTSIDE_KINDS_DEADLINE_MS = 1000;
	function outsidePrepare(args) {
		const steps = outsidePrepareSteps(args);
		let s = steps.next();
		while (!s.done) s = steps.next(outsideRunSync(s.value, OUTSIDE_KINDS_DEADLINE_MS));
		return s.value;
	}
	/** outsidePrepare と同じ。種類の数を満たす試しの間で画面へ譲る（遅い端末で画面が固まらないように） */
	async function outsidePrepareAsync(args) {
		const steps = outsidePrepareSteps(args);
		let s = steps.next();
		while (!s.done) {
			await new Promise((resolve) => global.setTimeout(resolve, 0));
			s = steps.next(outsideRunSync(s.value, OUTSIDE_KINDS_DEADLINE_MS));
		}
		return s.value;
	}
	function* outsidePrepareSteps(args) {
		const a = args || {};
		const roster = (a.roster && typeof a.roster === 'object') ? a.roster : (rosterOutsideSink ? rosterOutsideSink.getRoster() : {});
		const opt = outsideOptionsOf(roster);
		const K = OUTSIDE_COUNT_CHOICES.indexOf(a.count) !== -1 ? a.count : opt.count;
		const mins = (a.typeMin && typeof a.typeMin === 'object') ? a.typeMin : opt.typeMin;
		// 指定したカード（引数 pinnedCardIds が優先。無ければセットの指定）。枠（6 − 枚数）を超える分は使わない
		const pinned = outsidePinnedOf(Array.isArray(a.pinnedCardIds) ? a.pinnedCardIds : opt.pinned, K);
		// 種類ごとの枚数は組全体の指定。入っているカードの分を引いた残りを求める
		const slots = outsideSlotsOf(pinned, mins, opt.friend), typeMin = slots.need, over = slots.rest < 0;
		// 種類の数の指定があるときは、種類を落とさない形で組み立ててから、足りない種類の選び方を試す
		const every = {}; [1, 2, 3, 4, 5].forEach(t => { every[t] = typeMin[t] || 1; });
		const prob = outsideBuild(Object.assign({}, a, { roster: roster, typeMin: opt.kinds > 1 ? every : typeMin, pinnedCardIds: pinned }));
		if (!prob.ok) return { over: over, prob: prob, K: K };
		if (opt.kinds > 1) yield* outsideKindsSteps(prob, K, opt.kinds, typeMin);
		// ピン（args.pinSkillIds）があれば、探索の前に判定する。含められなければ探索しない（pinNone）。含められれば、判定の組を探索の出発点にする
		if (prob.reqBits && prob.reqBits.length > 0) {
			// 種類の指定そのものが満たせないときは、ピンのせいにしない（探索が「指定を満たす組み合わせがありません」を出す）
			if (outsidePinFeasible(prob, K, { pins: [], deadlineMs: OUTSIDE_PIN_JUDGE_MS }).result === 'ok') {
				const j = outsidePinFeasible(prob, K, { deadlineMs: typeof a.pinJudgeMs === 'number' ? a.pinJudgeMs : OUTSIDE_PIN_JUDGE_MS });
				if (j.result === 'ng') return { over: over, prob: prob, K: K, pinNone: outsidePinCulprits(prob, K, prob.pins.ids, OUTSIDE_PIN_JUDGE_MS), judge: j };
				if (j.result === 'ok') return { over: over, prob: prob, K: K, judge: j, engine: outsideEngine(prob.groups, prob.W, K, Object.assign({}, prob.cons, { seed: j.witness })) };
			}
		}
		return { over: over, prob: prob, K: K, engine: outsideEngine(prob.groups, prob.W, K, prob.cons) };
	}
	/** 結果にピンの情報を足す（ピンを渡したときだけ）。none＝含められなかったピン（理由 none を rejected の後ろに足す） */
	function outsideWithPins(r, prob, none) {
		if (!prob.pins || !r || !r.ok) return r;
		const noneSet = new Set(none || []);
		const ids = prob.pins.ids.filter(id => !noneSet.has(id));
		r.pins = { ids: ids, restored: prob.pins.restored.filter(id => !noneSet.has(id)),
			rejected: prob.pins.rejected.map(x => Object.assign({}, x)).concat(prob.pins.ids.filter(id => noneSet.has(id)).map(id => ({ skillId: id, reason: OUTSIDE_PIN_REASON.none }))) };
		if (noneSet.size > 0) r.pinInfeasible = true;
		const idSet = new Set(ids);
		(r.skills || []).forEach(s => { if (idSet.has(s.skillId)) s.pinned = true; });
		return r;
	}
	/** ピンを含む組み合わせが無いとき（探索しない）。カード・スキルは空。pinInfeasible: true と、含められないピン（pins.rejected の reason none）を返す */
	function outsidePinNoneResult(p) {
		const prob = p.prob;
		return outsideWithPins({ ok: true, pinInfeasible: true, partial: false, count: p.K, score: 0, cards: [], kindOrder: [], skills: [], golds: [],
			counts: { kinds: 0, gold: 0, white: 0, hintWhiteCount: 0, added: 0 },
			stats: { engineScore: 0, nodes: p.judge ? p.judge.nodes : 0, ms: p.judge ? p.judge.ms : 0, groups: prob.groups.length, candidates: prob.cands.length, population: prob.pop.ids.length, goldCountable: prob.countableGolds.size } },
		prob, p.pinNone);
	}
	/**
	 * 種類の指定を満たす組み合わせが無いときの結果。カード・スキルは空で、足りない種類（shortTypes）を添える。
	 * 足りない種類 ＝ 指定の枚数より、候補にいるその種類のキャラクター（友人は最大1）が少ない種類。
	 * それが無い（種類ごとには足りているのに、組み合わせとして満たせない）ときは空（画面は種類を並べず1行だけ）。
	 */
	function outsideInfeasible(p, search) {
		const prob = p.prob, tm = prob.typeMin || {};
		const charas = new Map();
		prob.cands.forEach(c => { const t = cardTypeOrderOf(c); if (t === null) return; if (!charas.has(t)) charas.set(t, new Set()); charas.get(t).add(c.charaName); });
		const types = Object.keys(tm).map(Number).sort((x, y) => x - y);
		const shortTypes = types.filter(t => tm[t] > Math.min(charas.has(t) ? charas.get(t).size : 0, t === OUTSIDE_FRIEND_TYPE ? OUTSIDE_FRIEND_MAX : Infinity));
		return { ok: true, infeasible: true, shortTypes: shortTypes, partial: false, count: p.K, score: 0, cards: [], kindOrder: [], skills: [], golds: [],
			counts: { kinds: 0, gold: 0, white: 0, hintWhiteCount: 0, added: 0 },
			stats: { engineScore: 0, nodes: search.nodes, ms: search.ms, groups: search.groups, candidates: prob.cands.length, population: prob.pop.ids.length, goldCountable: prob.countableGolds.size } };
	}
	function outsideFinish(p, search) {
		if (search.infeasible || p.over) return outsideWithPins(Object.assign(outsideInfeasible(p, search), p.over ? { over: true, shortTypes: [] } : {}), p.prob);
		const req = !!(p.prob.reqBits && p.prob.reqBits.length > 0);
		// ピンがあって、ピンを含む組が1つも見つからなかった（判定が打ち切りで、探索も見つけられなかった）ときは、含められないとして返す
		if (!search.best && req) return outsidePinNoneResult(Object.assign({}, p, { pinNone: outsidePinCulprits(p.prob, p.K, p.prob.pins.ids, OUTSIDE_PIN_JUDGE_MS) }));
		if (!search.best) return outsideAssemble(p.prob, [], p.K, { partial: search.partial, nodes: search.nodes, ms: search.ms, groups: search.groups, base: 0 });
		const r = outsideWithPins(outsideAssemble(p.prob, search.best.picks.map(o => o.ref), p.K, Object.assign({}, search, { base: search.best.base || 0 })), p.prob);
		r.picked = search.best.picks.map(o => o.card);   // 探索が選んだカード（枠を埋めるために足したものは入らない）。次の順位を探すときに使う
		return r;
	}
	/**
	 * 次の順位の組を探す。args は outsideSolve と同じで、prep は前の順位で使った組み立て（null なら組み立てる）。above は上の順位の picked の配列。
	 * どの上の順位とも、選ぶカードが2枚以上違う組だけを探す。無ければ result は null
	 */
	const OUTSIDE_RANK_SLICE_MS = 30;   // 区切りを長くすると、譲る回数が減って遅い端末で早く終わる（1位の組は画面に出ている）
	const OUTSIDE_RANK_DEADLINE_MS = 5000;   // 条件が厳しく、遅い端末では 1.5 秒で終わらないことがある
	async function outsideSolveNext(args, above, prep) {
		const p = prep || await outsidePrepareAsync(Object.assign({}, args, { ranked: true }));
		if (!p.prob.ok || p.pinNone) return { result: null, prep: p };
		const cons = Object.assign({}, p.prob.cons, { avoid: above.map(ids => new Set(ids)), maxShare: Math.max(0, p.K - 2) });
		const search = await outsideRunAsync(outsideEngine(p.prob.groups, p.prob.W, p.K, cons), typeof args.deadlineMs === 'number' ? args.deadlineMs : OUTSIDE_RANK_DEADLINE_MS, OUTSIDE_RANK_SLICE_MS);
		const ok = search.best && search.best.picks.length > 0 && !search.infeasible;
		return { result: ok ? outsideFinish(p, search) : null, prep: p };
	}
	/**
	 * args.pinSkillIds … ピン（スキルID の配列・押した順）。あれば結果に pins（{ ids, restored, rejected: [{ skillId, reason }] }）・
	 * skills のピンの行に pinned: true・含められないときは pinInfeasible: true（探索しない。カードとスキルは空）。args.onPrepared(p) … 組み立てた問題（{ prob, K }）を受け取る（画面が判定に使う）
	 */
	async function outsideSolve(args) {
		const a = args || {};
		const p = await outsidePrepareAsync(a);
		if (!p.prob.ok) return { ok: false, reason: p.prob.reason };
		if (typeof a.onPrepared === 'function') a.onPrepared({ prob: p.prob, K: p.K });
		if (p.pinNone) return outsidePinNoneResult(p);
		const search = await outsideRunAsync(p.engine, typeof a.deadlineMs === 'number' ? a.deadlineMs : outsideDeadlineMs(), typeof a.sliceMs === 'number' ? a.sliceMs : OUTSIDE_SLICE_MS);
		return outsideFinish(p, search);
	}
	function outsideSolveSync(args) {
		const a = args || {};
		const p = outsidePrepare(a);
		if (!p.prob.ok) return { ok: false, reason: p.prob.reason };
		if (typeof a.onPrepared === 'function') a.onPrepared({ prob: p.prob, K: p.K });
		if (p.pinNone) return outsidePinNoneResult(p);
		return outsideFinish(p, outsideRunSync(p.engine, typeof a.deadlineMs === 'number' ? a.deadlineMs : outsideDeadlineMs()));
	}
	/* ---- 表示中の結果の問題を持っておく口（画面のピンのボタンが使う）----
	   オススメサポの小窓の再計算（outsideRun）が、計算に使った問題と結果をここに置く。計算を始めたら空にする（計算中はピンを押せない想定）。 */
	let outsideHeld = null;   // { prob, K, result }
	function outsideSetHeld(h) { outsideHeld = h && h.prob ? { prob: h.prob, K: h.K, result: h.result || null } : null; }
	/**
	 * ピンを押した瞬間の判定。pinIds … 押したあとのピン全部（スキルID）。held … 無ければ持っている問題（outsideHeld）。
	 *   (1) 表示中の結果のスキル（追加済みでない行）にピンがすべてあれば、探索せず ok（via: 'result'・0ms）
	 *   (2) そうでなければ、持っている問題で判定だけを回す（via: 'judge'・打ち切り opts.deadlineMs、既定 100ms）
	 *   (3) 問題が無い・ピンが問題の universe に無い（除外から戻すピンなど）ときは unknown（画面は、ピンを付けて再計算に任せる）
	 * 返り値: { result: 'ok'|'ng'|'timeout'|'unknown', via: 'result'|'judge'|null, missing: [ids], ms }
	 */
	function outsidePinCheck(pinIds, held, opts) {
		const t0 = outsideNow();
		const h = held || outsideHeld;
		const pins = outsidePinIdsOf(pinIds);
		const r = h && h.result && h.result.ok && Array.isArray(h.result.skills) ? h.result : null;
		if (r && !r.pinInfeasible) {
			const have = new Set(r.skills.filter(s => !s.added).map(s => s.skillId));
			if (pins.every(id => have.has(id))) return { result: 'ok', via: 'result', missing: [], ms: outsideNow() - t0 };
		}
		if (!h || !h.prob) return { result: 'unknown', via: null, missing: pins.slice(), ms: outsideNow() - t0 };
		const j = outsidePinFeasible(h.prob, h.K, { pins: pins, deadlineMs: opts && typeof opts.deadlineMs === 'number' ? opts.deadlineMs : OUTSIDE_PIN_JUDGE_MS });
		return { result: j.result, via: j.result === 'unknown' ? null : 'judge', missing: j.missing, ms: outsideNow() - t0 };
	}
	/** 探索の部品だけを単独で回す（検査用）。groups の形は outsideEngine を参照。 */
	function outsideSolveGroups(groups, universeSize, K, opts) {
		const o = opts || {};
		const W = Math.max(1, Math.ceil((universeSize || 0) / 32));
		// o.typeMin・o.friendType・o.friendMax・o.fill を渡すと、種類の指定と友人の上限つきで探す（outsideEngine の cons）
		const cons = (o.typeMin || o.friendType !== undefined || o.fill) ? { typeMin: o.typeMin || {}, friendType: o.friendType, friendMax: o.friendMax, fill: o.fill } : null;
		const r = outsideRunSync(outsideEngine(groups, W, K, cons), typeof o.deadlineMs === 'number' ? o.deadlineMs : OUTSIDE_DEADLINE_MS);
		return { score: r.best ? r.best.score : 0, cards: r.best ? r.best.ids.slice() : [], size: r.best ? r.best.size : 0, ssr: r.best ? r.best.ssr : 0, partial: r.partial, infeasible: r.infeasible, nodes: r.nodes, ms: r.ms };
	}

	/**
	 * チェックされた白スキルの、本育成で必要な Pt（切れ者・ヒントLv5 で取得する前提）。computeRosterPt を呼ぶだけ（前段を含む）。
	 * 追加済みのスキルは呼び出し側が渡さない（チェックされないため）。Pt 未収録のスキルは合計に入れず unpriced に返す。
	 */
	function outsidePtOf(skillIds) {
		if (skillPtDataStatus() !== 'ok' || !skillPtData.rules) return { ok: false, reason: 'skillPt' };
		const rules = skillPtData.rules;
		if (!rules.statuses.some(s => s.id === OUTSIDE_PT_STATUS)) return { ok: false, reason: 'status' };
		const ids = Array.from(new Set((skillIds || []).filter(id => typeof id === 'string' && id)));
		const level = Math.min(OUTSIDE_PT_HINT_LEVEL, rules.hintLevelMax);
		const parents = {};
		ids.forEach(id => { parents[id] = level; });
		const r = computeRosterPt({ sources: [], rules: rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
			statusId: OUTSIDE_PT_STATUS, umaHintLevel: rules.umaHintLevelDefault, parentHintLevels: parents });
		if (!r.ok) return { ok: false, reason: 'rules' };
		return { ok: true, total: r.totalWithPrev, own: r.total, prevTotal: r.prevTotal, unpriced: r.unpriced.concat(r.prevUnpriced), statusId: OUTSIDE_PT_STATUS, hintLevel: level };
	}

	/* ============================================================
	 * スキルPt の計算
	 *
	 * 純粋関数と、データの受け取り口だけ。DOM・保存・special を知らないので、
	 * 単体で検査できる（tests/visual/run-smoke.mjs の塊が関数を直に呼ぶ）。
	 * **スキル名も記号（○・◎）の規則も書かない**。系列は前段データ（skill-step-up.json）の
	 * `hintRootSkillId` で持ち、Pt が0の固有スキルは skill-pt.json の `pt: 0` で表す。
	 *
	 * 決まり:
	 *   - 支払うPt = floor( 基礎値 × (100 − 割引率) ÷ 100 )。**割引率は整数の百分率**で持ち、**整数だけで計算する**
	 *     （浮動小数点で `基礎値 * (1 - 0.3)` と書くと、基礎90・Lv3 が 62 になる。正しくは 63）。
	 *     **1件ごとに丸めてから足す**。丸めの向きは data/skill-pt-rules.json の `rounding` の1か所。
	 *   - 割引率 = ヒントの割引率[L] ＋ 状態の割引率（なし0／勉強家4／切れ者10。**排他**）
	 *   - L = min(上限5, P + E + T + U + F)。**L の持ち主は系列の根だけ**（◎は根の○の L を援用する。金は自分が根）
	 *       P 練習のヒント … 5 ／ E イベント … ●で出るイベントごとの hintLevel の合計（同じイベントの中の重なりは最大の1つ）
	 *       T 有効にした△ … 出てくるイベントのうち最大のレベルを1回ぶん
	 *       U 育成ウマ娘 … 既定3（覚醒 Lv7 のウマ娘で Lv5 を選んだら5）／ F 親（因子）由来 … 既定5
	 * ============================================================ */
	const SKILL_PT_RULES_PATH = 'data/skill-pt-rules.json';
	// DATA_JSON_VERSIONS に載っているものだけ取りに行く（下の loadSkillPtData）
	const SKILL_PT_OPTIONAL_SOURCES = [
		{ key: 'skillPt', path: 'data/skill-pt.json' },
		{ key: 'skillStepUp', path: 'data/skill-step-up.json' }
	];
	const SKILL_PT_ROUNDING_MODES = ['floor', 'round', 'ceil'];

	function isNonNegInt(n) { return typeof n === 'number' && Number.isInteger(n) && n >= 0; }

	function emptySkillPtData() {
		return {
			rules: null,        // data/skill-pt-rules.json（読めなければ null）
			skillPt: null,      // Map(skillId → { pt, rarity })。ファイルが無い間は null（＝全部「Pt 未収録」）
			stepUp: null,       // 前段データの索引（buildStepUpIndex）。ファイルが無い間は null（＝各スキルが自分自身を根とする）
			meta: { loaded: false, rules: 'absent', skillPt: 'absent', stepUp: 'absent' }
		};
	}
	let skillPtData = emptySkillPtData();

	/** 割引率の表（skill-pt-rules.json）として使える形か。使えなければ計算しない（既定値で黙って続けない）。 */
	function isValidSkillPtRules(r) {
		if (!r || typeof r !== 'object') return false;
		if (!isNonNegInt(r.hintLevelMax) || r.hintLevelMax < 1) return false;
		if (!Array.isArray(r.hintDiscountPercent) || r.hintDiscountPercent.length !== r.hintLevelMax) return false;
		if (!r.hintDiscountPercent.every(p => isNonNegInt(p) && p <= 100)) return false;
		if (!Array.isArray(r.statuses) || r.statuses.length === 0) return false;
		if (!r.statuses.every(s => s && typeof s.id === 'string' && isNonNegInt(s.percent) && s.percent <= 100)) return false;
		if (SKILL_PT_ROUNDING_MODES.indexOf(r.rounding) === -1) return false;
		return isNonNegInt(r.practiceHintLevel) && isNonNegInt(r.umaHintLevelDefault) && isNonNegInt(r.parentHintLevelDefault);
	}

	/** ヒントレベル L の割引率（％）。L が0以下なら0、上限を超えたら上限。 */
	function hintDiscountPercentOf(level, rules) {
		const L = Math.min(Math.max(Math.trunc(Number(level) || 0), 0), rules.hintLevelMax);
		return L <= 0 ? 0 : rules.hintDiscountPercent[L - 1];
	}

	/** 状態の割引率（％）。「なし」・未指定は0。**知らない状態は null**（呼び出し側が気づけるように。黙って0にしない）。 */
	function statusPercentOf(statusId, rules) {
		if (statusId === undefined || statusId === null || statusId === '') return 0;
		const s = rules.statuses.find(x => x.id === statusId);
		return s ? s.percent : null;
	}

	/** n（0以上の整数）÷100 を、rounding の向きで整数にする。**整数だけで計算する**（浮動小数点の誤差を持ち込まない）。 */
	function divideBy100(n, rounding) {
		const rest = n % 100;
		const q = (n - rest) / 100;
		if (rounding === 'ceil') return rest > 0 ? q + 1 : q;
		if (rounding === 'round') return rest >= 50 ? q + 1 : q;
		return q;   // floor
	}

	/**
	 * 1件のスキルの、支払うPt。**基礎値は0以上の整数**（そうでなければ例外。黙って丸めない）。
	 * 割引率が100％を超えるときは100％で止める。状態が知らない値のときは「なし」として計算する
	 * （知らない状態かどうかは statusPercentOf が null で教える）。
	 */
	function computeSkillPt(base, hintLevel, statusId, rules) {
		if (!isNonNegInt(base)) throw new TypeError('基礎値は0以上の整数');
		const percent = Math.min(100, hintDiscountPercentOf(hintLevel, rules) + (statusPercentOf(statusId, rules) || 0));
		return divideBy100(base * (100 - percent), rules.rounding);
	}

	/**
	 * ヒントレベル L（上限つき）。parts は { practice: 真偽, eventLevels: [数…], enabledLevel: 数, umaLevel: 数, parentLevel: 数 }。
	 * 数でないもの・負の数は0として足す。
	 */
	function sumHintLevel(parts, rules) {
		const p = parts || {};
		const n = (v) => (isNonNegInt(v) ? v : 0);
		let sum = p.practice ? rules.practiceHintLevel : 0;
		(p.eventLevels || []).forEach(v => { sum += n(v); });
		sum += n(p.enabledLevel) + n(p.umaLevel) + n(p.parentLevel);
		return Math.min(rules.hintLevelMax, sum);
	}

	/** 育成ウマ娘の初期・覚醒スキルに当てるレベルの選択肢。覚醒 Lv の最大が閾値以上のウマ娘だけ、上のレベルも選べる。 */
	function umaHintLevelChoices(maxAwakeningLevel, rules) {
		const out = [rules.umaHintLevelDefault];
		if (isNonNegInt(rules.umaHintLevelChoice) && isNonNegInt(rules.umaHintLevelChoiceMinAwakening)
			&& maxAwakeningLevel >= rules.umaHintLevelChoiceMinAwakening && out.indexOf(rules.umaHintLevelChoice) === -1) {
			out.push(rules.umaHintLevelChoice);
		}
		return out;
	}

	/** skill-pt.json → Map(skillId → { pt, rarity })。形の悪い行は飛ばす（検査は check:catalog が持つ）。 */
	function buildSkillPtIndex(doc) {
		const map = new Map();
		((doc && doc.entries) || []).forEach(e => {
			if (e && typeof e.skillId === 'string' && isNonNegInt(e.pt)) map.set(e.skillId, { pt: e.pt, rarity: e.rarity });
		});
		return map;
	}

	/**
	 * skill-step-up.json → 索引。`rootOf(skillId)` はヒントレベルの持ち主（最下位の○）の id で、
	 * 行が無い・`hintRootSkillId` が無いスキルは**自分自身**。`prevOf(skillId)` は直前のスキルの配列。
	 */
	function buildStepUpIndex(doc) {
		const roots = new Map();
		const prevs = new Map();
		const nexts = new Map();   // 直前のスキル → それを前段に持つスキル（「系列」の表示が使う）
		((doc && doc.entries) || []).forEach(e => {
			if (!e || typeof e.skillId !== 'string') return;
			if (typeof e.hintRootSkillId === 'string' && e.hintRootSkillId) roots.set(e.skillId, e.hintRootSkillId);
			if (Array.isArray(e.prevSkillIds)) {
				const list = e.prevSkillIds.filter(x => typeof x === 'string');
				prevs.set(e.skillId, list);
				list.forEach(p => { if (!nexts.has(p)) nexts.set(p, []); if (nexts.get(p).indexOf(e.skillId) === -1) nexts.get(p).push(e.skillId); });
			}
		});
		return {
			rootOf: (skillId) => roots.get(skillId) || skillId,
			prevOf: (skillId) => (prevs.get(skillId) || []).slice(),
			nextOf: (skillId) => (nexts.get(skillId) || []).slice()
		};
	}

	/**
	 * スキルPt の元データを読む（起動時には読まない。必要な画面が呼ぶ）。
	 * 割引率の表は必ず取りに行く。**skill-pt.json・skill-step-up.json は DATA_JSON_VERSIONS に載っているときだけ**取りに行き、
	 * 載っていなければ「未収録」として扱う（無くても動く）。読めなかったものは meta に残し、そのキーは空のまま返す。
	 */
	async function loadSkillPtData(forceRefresh) {
		const next = emptySkillPtData();
		try {
			const doc = await fetchMasterJson(withDataVersion(SKILL_PT_RULES_PATH), !!forceRefresh);
			if (isValidSkillPtRules(doc)) { next.rules = doc; next.meta.rules = 'ok'; }
			else next.meta.rules = 'invalid';
		} catch (e) { next.meta.rules = 'failed'; }
		for (let i = 0; i < SKILL_PT_OPTIONAL_SOURCES.length; i++) {
			const src = SKILL_PT_OPTIONAL_SOURCES[i];
			if (!DATA_JSON_VERSIONS[src.path]) continue;
			try {
				const doc = await fetchMasterJson(withDataVersion(src.path), !!forceRefresh);
				if (src.key === 'skillPt') next.skillPt = buildSkillPtIndex(doc);
				else next.stepUp = buildStepUpIndex(doc);
				next.meta[src.key === 'skillPt' ? 'skillPt' : 'stepUp'] = 'ok';   // meta のキーは emptySkillPtData() の rules・skillPt・stepUp
			} catch (e) { next.meta[src.key === 'skillPt' ? 'skillPt' : 'stepUp'] = 'failed'; }
		}
		next.meta.loaded = true;
		skillPtData = next;
		skillPtLoadListeners.forEach(fn => { try { fn(); } catch (e) { if (global.console) global.console.error('[UmaSkillDeckCore] スキルPt の読み込み後の更新で例外', e); } });
		if (next.meta.rules !== 'ok') {
			try { global.console.warn('[UmaSkillDeck] スキルPt の割引率の表を読み込めませんでした（' + next.meta.rules + '）。'); } catch (e) {}
		}
		return next.meta;
	}

	/**
	 * 本育成のスキルごとのPt・由来別の小計・合計。**total・items に前段は含めない**（前段は prevItems・prevTotal に分けて返す）。
	 *
	 * args:
	 *   sources          … computeRosterSkills(roster).sources
	 *   rules            … skill-pt-rules.json（isValidSkillPtRules を通るもの。通らなければ { ok:false }）
	 *   skillPt          … Map(skillId → { pt, rarity })。無ければ null（＝全部「Pt 未収録」）
	 *   stepUp           … buildStepUpIndex の結果。無ければ null（＝各スキルが自分自身を根とする）
	 *   statusId         … 'none'|'benkyo'|'kire'（rules.statuses の id）。既定は「なし」
	 *   umaHintLevel     … 育成ウマ娘の初期・覚醒スキルのレベル。既定は rules.umaHintLevelDefault
	 *   enabledSkillIds  … 有効にした△のスキルid（既定は空）
	 *   parentHintLevels … { skillId: 親（因子）由来のレベル }（既定は空）
	 *   offSkillIds      … 本育成で「取得しない」にしたスキルの id（既定は空）。**そのスキルは数えない**
	 *                      （items・合計・小計・未収録の件数に入らず、そのスキルを取るための前段も数えない）。
	 *                      **イベントのヒントレベルへの寄与（E・T）は変えない**（イベントは起きるので、系列の根の L は変わらない）。
	 *                      ほかのスキルのための前段としては数える。因子セットにあるスキルなら、親から得るので数える（L は親由来 F ＋ 本育成の由来）
	 *
	 * 「本育成のスキル」＝●（sure）のスキル ＋ 有効にした△。**Pt が未収録（skillPt に行が無い）のスキルは合計に入れず、
	 * unpriced に出す**（0として足さない）。固有スキルなどのPt不要は、データの `pt: 0` で表す（合計には0が足される）。
	 * 返り値の items は最初に出てきた順。subtotals は、スキルごとの「主な由来」（練習のヒント＞イベント＞育成ウマ娘＞親）で分けた小計。
	 */
	function computeRosterPt(args) {
		const a = args || {};
		const rules = a.rules;
		if (!isValidSkillPtRules(rules)) return { ok: false, reason: 'rules' };
		const rootOf = (a.stepUp && typeof a.stepUp.rootOf === 'function') ? a.stepUp.rootOf : (id => id);
		const ptIndex = a.skillPt instanceof Map ? a.skillPt : null;
		const enabled = new Set(a.enabledSkillIds || []);
		const parentLevels = a.parentHintLevels || {};
		const off = new Set(a.offSkillIds || []);
		const umaLevel = a.umaHintLevel !== undefined && a.umaHintLevel !== null ? a.umaHintLevel : rules.umaHintLevelDefault;
		const statusId = a.statusId;

		// 1. スキルごとに由来をまとめる（出てきた順）
		const bySkill = new Map();
		(a.sources || []).forEach(src => {
			if (!src || !src.skillId) return;
			const e = bySkill.get(src.skillId) || { skillId: src.skillId, sure: false, list: [] };
			e.list.push(src);
			if (src.sure) e.sure = true;
			bySkill.set(src.skillId, e);
		});
		// 親（因子）だけにあるスキル（周回因子セットのスキルのうち、本育成には無いもの）。由来は親だけ＝L は F
		// 本育成の△にだけ出てくる（有効にしていない）スキルが因子セットにあるときも、親から得るので数える（その△の出現は L に効かない）
		Object.keys(parentLevels).forEach(id => {
			if (!(isNonNegInt(parentLevels[id]) && parentLevels[id] > 0)) return;
			const cur = bySkill.get(id);
			if (!cur) bySkill.set(id, { skillId: id, sure: false, parentOnly: true, list: [] });
			else if (!cur.sure || off.has(id)) cur.parentOnly = true;   // 取得しないにした●も、因子セットにあれば親から得る
		});
		// contributors … 系列の根の L に寄与するスキル（取得しないにしたスキルも含む。イベントは起きるので E・T は変えない）。
		// included … 実際に数えるスキル（取得しないにしたスキルを除く。因子セットにあって親から得るものは数える）
		const contributors = Array.from(bySkill.values()).filter(e => e.sure || e.parentOnly || enabled.has(e.skillId));
		const included = contributors.filter(e => !off.has(e.skillId) || e.parentOnly);

		// 2. 系列の根ごとに、P・E・T・U・F を集める（根に集約する）
		const roots = new Map();
		const rootEntry = (rootId) => {
			if (!roots.has(rootId)) roots.set(rootId, { practice: false, uma: false, events: new Map(), enabledLevel: 0, parentLevel: 0 });
			return roots.get(rootId);
		};
		let unknownLevelCount = 0;
		const unknownSkillIds = new Set();   // ヒントレベルが不明（hintLevel が無い）出現を数えに入れたスキル（画面が「Lv0 として計算」と知らせる）
		contributors.forEach(e => {
			const r = rootEntry(rootOf(e.skillId));
			let tMax = -1;
			e.list.forEach(src => {
				if (src.kind === 'hint') { if (src.sure) r.practice = true; return; }
				if (src.kind === 'uma') { if (src.sure) r.uma = true; return; }
				// イベント（連続イベント・共通イベント）
				const lv = isNonNegInt(src.hintLevel) ? src.hintLevel : null;
				if (src.sure) {
					// E: 同じイベントの中の重なりは、最大の1つにまとめる（イベントの識別 eventKey ごと）
					const k = String(src.eventKey);
					if (lv === null && !off.has(e.skillId)) { unknownLevelCount++; unknownSkillIds.add(e.skillId); }
					const cur = r.events.get(k);
					r.events.set(k, Math.max(cur === undefined ? 0 : cur, lv === null ? 0 : lv));
				} else if (enabled.has(e.skillId)) {
					// T: 有効にした△は、出てくるイベントのうち最大のレベルを1回ぶん（レベルが無い△は Lv0 として足す）
					if (lv === null) { unknownLevelCount++; unknownSkillIds.add(e.skillId); }
					tMax = Math.max(tMax, lv === null ? 0 : lv);
				}
			});
			if (tMax > 0) r.enabledLevel += tMax;
			const f = parentLevels[e.skillId];
			if (isNonNegInt(f)) r.parentLevel = Math.max(r.parentLevel, f);
		});

		// 3. スキルごとのPt
		const items = [];
		const subtotals = { hint: 0, event: 0, uma: 0, parent: 0, none: 0 };
		const unpriced = [];
		let total = 0;
		included.forEach(e => {
			const rootId = rootOf(e.skillId);
			const r = roots.get(rootId);
			const eventSum = Array.from(r.events.values()).reduce((s, v) => s + v, 0);
			const level = sumHintLevel({ practice: r.practice, eventLevels: Array.from(r.events.values()), enabledLevel: r.enabledLevel,
				umaLevel: r.uma ? umaLevel : 0, parentLevel: r.parentLevel }, rules);
			const primary = r.practice ? 'hint' : (eventSum > 0 || r.enabledLevel > 0) ? 'event' : r.uma ? 'uma' : r.parentLevel > 0 ? 'parent' : 'none';
			const row = ptIndex ? ptIndex.get(e.skillId) : undefined;
			const item = {
				skillId: e.skillId, rootSkillId: rootId, hintLevel: level,
				parts: { P: r.practice ? rules.practiceHintLevel : 0, E: eventSum, T: r.enabledLevel, U: r.uma ? umaLevel : 0, F: r.parentLevel },
				primaryKind: primary, sure: e.sure,
				// 有効にした△。**●のイベントにもあるスキル（●の行）でも、△の出現があれば有効にできる**（T は E とは別に足す）
				enabled: enabled.has(e.skillId) && e.list.some(s => !s.sure),
				base: row ? row.pt : null, rarity: row ? row.rarity : null, pt: null
			};
			if (row) {
				item.pt = computeSkillPt(row.pt, level, statusId, rules);
				total += item.pt;
				subtotals[primary] += item.pt;
			} else {
				unpriced.push(e.skillId);
			}
			items.push(item);
		});

		// 4. 前段。本育成のスキル（●＋有効な△）と因子セットのスキル（included）それぞれの前段を、前段データ（stepUp.prevOf）で
		//    さかのぼって全部たどり、included に無いものを「前段として必要」として1回だけ数える。**total は前段を含めない**。
		//    前段データが無い（stepUp が null）ときは何もしない。
		//    前段の Pt は各段で独立に計算する: L は系列の根（rootOf）の L を使い（◎は○の L を援用・金は金自身の L）、
		//    根に由来が無ければ L=0。すでに included にあるもの（ほかの由来・因子セット）は前段として数えず（二重にしない）、chains に印だけ残す。
		const prevOf = (a.stepUp && typeof a.stepUp.prevOf === 'function') ? a.stepUp.prevOf : null;
		const prevItems = [];
		const prevUnpriced = [];
		const chains = [];
		let prevTotal = 0;
		if (prevOf) {
			const inIncluded = new Set(included.map(e => e.skillId));
			const counted = new Map();
			// さかのぼった前段を、古い順（根に近いほうが先）に並べる。循環があっても止まる
			const ancestorsOf = (id) => {
				const out = [];
				const seen = new Set([id]);
				const walk = (x) => { prevOf(x).forEach(p => { if (seen.has(p)) return; seen.add(p); walk(p); out.push(p); }); };
				walk(id);
				return out;
			};
			included.forEach(e => {
				const anc = ancestorsOf(e.skillId);
				if (anc.length === 0) return;
				chains.push({ skillId: e.skillId, ancestors: anc.map(id => ({ skillId: id, inTable: inIncluded.has(id) })) });
				anc.forEach(id => {
					if (inIncluded.has(id)) return;
					if (counted.has(id)) { counted.get(id).neededFor.push(e.skillId); return; }
					const rootId = rootOf(id);
					const r = roots.get(rootId);
					const level = r ? sumHintLevel({ practice: r.practice, eventLevels: Array.from(r.events.values()), enabledLevel: r.enabledLevel,
						umaLevel: r.uma ? umaLevel : 0, parentLevel: r.parentLevel }, rules) : 0;
					const row = ptIndex ? ptIndex.get(id) : undefined;
					const item = { skillId: id, rootSkillId: rootId, hintLevel: level, base: row ? row.pt : null, rarity: row ? row.rarity : null, pt: null, neededFor: [e.skillId] };
					if (row) { item.pt = computeSkillPt(row.pt, level, statusId, rules); prevTotal += item.pt; }
					else prevUnpriced.push(id);
					counted.set(id, item);
					prevItems.push(item);
				});
			});
		}
		return { ok: true, items: items, total: total, subtotals: subtotals, unpriced: unpriced, unpricedCount: unpriced.length,
			prevItems: prevItems, prevTotal: prevTotal, prevUnpriced: prevUnpriced, chains: chains,
			totalWithPrev: total + prevTotal, allUnpricedCount: unpriced.length + prevUnpriced.length,
			unknownLevelCount: unknownLevelCount, unknownLevelSkillIds: Array.from(unknownSkillIds), statusId: statusId || 'none', umaHintLevel: umaLevel };
	}

	/**
	 * 編成の Pt の設定（roster.pt）を、**計算に使う値**へ解く。**保存データは書き換えない**。
	 *   - 状態: 保存した値が割引率の表（rules.statuses）に無ければ「なし」（取り込んだ知らない値も「なし」として計算する）
	 *   - 育成ウマ娘のヒントLv: 選べる値（umaHintLevelChoices）に入っていなければ既定。
	 *     保存した 5 が残っていても、選べない育成ウマ娘（覚醒 Lv が足りない）では既定で計算する
	 * roster.pt は無いのが普通（読み込み時に補わない。使うところで既定として扱う）。
	 * 返り値の umaChoices は、そのウマ娘で選べる値（画面が「5」を有効にするかの判定にも使う）。
	 */
	const PT_STATUS_DEFAULT = 'none';
	function resolveRosterPtSettings(roster, rules) {
		const r = roster || {};
		const p = (r.pt && typeof r.pt === 'object') ? r.pt : {};
		const uma = r.umaId ? findUma(r.umaId) : null;
		const umaChoices = umaHintLevelChoices(uma ? maxAwakeningLevelOf(uma) : 0, rules);
		return {
			status: rules.statuses.some(s => s.id === p.status) ? p.status : PT_STATUS_DEFAULT,
			umaHintLevel: umaChoices.indexOf(p.umaHintLevel) !== -1 ? p.umaHintLevel : rules.umaHintLevelDefault,
			umaChoices: umaChoices
		};
	}

	/** 3桁ごとの区切りを入れる（表示用。ロケールに依存させない）。 */
	function formatPtNumber(n) {
		return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	}
	/**
	 * 帯の「X Pt／N種」（①の帯と②の帯で同じ形。大きさ・色は CSS が決める）。
	 * ptEl・kindsEl は数字の要素の data-usd-el。
	 */
	function bandSumHtml(pt, kinds, ptEl, kindsEl) {
		return '<strong class="usd-band-pt" data-usd-el="' + ptEl + '">' + formatPtNumber(pt) + '</strong><span class="usd-band-unit">Pt</span>'
			+ '<span class="usd-band-slash">／</span><strong class="usd-band-kinds" data-usd-el="' + kindsEl + '">' + kinds + '</strong><span class="usd-band-kunit">種</span>';
	}
	/** 帯の右端の丸い「↺」（リセット。①②で同じ形・28px）。消すものが無いときは disabled（薄くして押せない） */
	function resetBtnHtml(act, el, label, disabled) {
		return '<button type="button" class="usd-reset-btn" data-usd-act="' + act + '" data-usd-el="' + el + '" aria-haspopup="dialog" aria-expanded="false"'
			+ ' aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (disabled ? ' disabled' : '') + '>↺</button>';
	}

	/**
	 * 継承固有。親から継承する固有スキルの Pt。1つの基礎Pt は 200（ゲームの仕様）。
	 * 種類（2〜6。既定 6）とヒントLv（1〜上限。既定 3）を周回因子セットごとに選び、種類の数だけ computeSkillPt（本育成編成の割引つき）で数えて、
	 * ②の必要スキルPt（超優先・優先・通常のすべて）に足す。「種」には数えない。
	 * 保存はセットごと（template／ドラフトの inheritedUnique。触ったときだけ書く＝既定値と同じキーは書かない。schemaVersion は上げない）。
	 */
	const INHERITED_UNIQUE_BASE_PT = 200;
	const INHERITED_UNIQUE_COUNT_MIN = 2, INHERITED_UNIQUE_COUNT_MAX = 6, INHERITED_UNIQUE_COUNT_DEFAULT = 6;
	const INHERITED_UNIQUE_LEVEL_MIN = 1, INHERITED_UNIQUE_LEVEL_DEFAULT = 3;
	function inheritedUniqueLevelMax(rules) { return rules && isNonNegInt(rules.hintLevelMax) ? rules.hintLevelMax : 5; }
	/** 押すたびに1つ増える部品の次の値。list は小さい順。最大の次は最小に戻る。list に無い値は最小 */
	function cycleNext(list, cur) {
		const i = list.indexOf(cur);
		return list[(i + 1) % list.length];
	}
	function inheritedUniqueCountChoices() {
		const out = [];
		for (let n = INHERITED_UNIQUE_COUNT_MIN; n <= INHERITED_UNIQUE_COUNT_MAX; n++) out.push(n);
		return out;
	}
	function inheritedUniqueLevelChoices(rules) {
		const out = [];
		for (let lv = INHERITED_UNIQUE_LEVEL_MIN; lv <= inheritedUniqueLevelMax(rules); lv++) out.push(lv);
		return out;
	}
	/** 保存した値（無いのが普通）を、計算に使う { count, hintLevel } に解く。範囲外・数でない値は既定として扱う（保存値は書き換えない） */
	function resolveInheritedUnique(raw, rules) {
		const r = (raw && typeof raw === 'object') ? raw : {};
		const okCount = isNonNegInt(r.count) && r.count >= INHERITED_UNIQUE_COUNT_MIN && r.count <= INHERITED_UNIQUE_COUNT_MAX;
		const okLevel = isNonNegInt(r.hintLevel) && r.hintLevel >= INHERITED_UNIQUE_LEVEL_MIN && r.hintLevel <= inheritedUniqueLevelMax(rules);
		return { count: okCount ? r.count : INHERITED_UNIQUE_COUNT_DEFAULT, hintLevel: okLevel ? r.hintLevel : INHERITED_UNIQUE_LEVEL_DEFAULT };
	}
	/** 解いた値から、保存する形を作る（既定と同じキーは書かない。両方既定なら null＝項目ごと消す） */
	function storableInheritedUnique(v) {
		const out = {};
		if (v.count !== INHERITED_UNIQUE_COUNT_DEFAULT) out.count = v.count;
		if (v.hintLevel !== INHERITED_UNIQUE_LEVEL_DEFAULT) out.hintLevel = v.hintLevel;
		return Object.keys(out).length > 0 ? out : null;
	}

	/**
	 * 親由来のレベル F の、選べる値と、計算に使う値。選べるのは hintLevelMax〜1（0 は無い。既定は rules.parentHintLevelDefault）。
	 * 保存してある値が範囲の外・数でないときは既定として計算する（**保存データは書き換えない**）。
	 */
	function parentHintLevelChoices(rules) {
		const out = [];
		for (let lv = rules.hintLevelMax; lv >= 1; lv--) out.push(lv);
		return out;
	}
	function resolveParentHintLevel(raw, rules) {
		return (isNonNegInt(raw) && raw >= 1 && raw <= rules.hintLevelMax) ? raw : rules.parentHintLevelDefault;
	}

	/**
	 * 周回因子セットの必要スキルPt。**画面・保存・special を知らない純粋関数。**
	 * 本育成のスキル（●＋有効な△）は3つのどれにも常に含み、因子セットのスキルを分類（tierOf。設定していないものは優先）の
	 * 「その分類まで」で足す（超優先だけ／優先まで／通常まで＝累積）。**同じスキルは1回だけ数え**、そのスキルの L は
	 * 本育成の由来（P・E・T・U）に、その分類まで含まれる因子セットのスキルなら親由来 F を足して上限5（computeRosterPt の規則そのまま）。
	 * 因子セットだけにあるスキルは L = F。Pt が未収録のスキルは合計に入れず、widest（通常まで）で数えた件数を unpricedCount に出す。
	 *
	 * args は computeRosterPt の args（sources・rules・skillPt・stepUp・statusId・umaHintLevel・enabledSkillIds）に、
	 *   factorSkillIds … 因子セットのスキルid（シナリオ因子・遺伝子は skillIds に入らないので含まれない）
	 *   offSkillIds    … 本育成で「取得しない」にしたスキル（computeRosterPt を参照）
	 *   tiers          … 因子セットの分類 { skillId: 1|2|3 }（無い id は優先）
	 *   parentHintLevel… F（保存してある値。resolveParentHintLevel で解く）
	 * 返り値: { ok, parentHintLevel, roster: { total, count, unpricedCount }, cuts: [{ tier, label, total, count, unpricedCount }…], unpricedCount, overlapRaisable }
	 *   overlapRaisable … 本育成と因子セットの両方にあるスキルのうち、本育成の由来だけの L が上限未満のものの数（親から得ると安くなる）
	 *   roster … 因子セットを足さない、本育成だけの計算（「うち本育成」。本育成パネルの合計と同じ値）
	 */
	function computeFactorSetPt(args) {
		const a = args || {};
		const rules = a.rules;
		if (!isValidSkillPtRules(rules)) return { ok: false, reason: 'rules' };
		const F = resolveParentHintLevel(a.parentHintLevel, rules);
		const seen = new Set();
		const factorIds = [];
		(a.factorSkillIds || []).forEach(id => { if (typeof id === 'string' && id && !seen.has(id)) { seen.add(id); factorIds.push(id); } });
		const run = (parents) => computeRosterPt({
			sources: a.sources, rules: rules, skillPt: a.skillPt, stepUp: a.stepUp, statusId: a.statusId,
			umaHintLevel: a.umaHintLevel, enabledSkillIds: a.enabledSkillIds, offSkillIds: a.offSkillIds, parentHintLevels: parents
		});
		const base = run({});
		let lastItems = [];
		// 継承固有。種類の数だけ、選んだヒントLv と本育成編成の割引（状態）で数えて、3つの合計のすべてに足す。「種」には数えない
		const uniq = a.inheritedUnique ? resolveInheritedUnique(a.inheritedUnique, rules) : null;
		const uniqPt = uniq ? uniq.count * computeSkillPt(INHERITED_UNIQUE_BASE_PT, uniq.hintLevel, a.statusId, rules) : 0;
		// 本育成と因子セットの両方にあるスキルのうち、本育成の由来だけの L（F を足す前。P・E・T・U の合計・上限5）が上限未満のもの。
		// 親から得ると L が上がって安くなるので、画面が補足文を出すかの判定に使う（合計の値は変えない）
		const inFactor = new Set(factorIds);
		const overlapRaisable = base.items.filter(it => inFactor.has(it.skillId) && it.hintLevel < rules.hintLevelMax).length;
		let lastPrev = [];
		const cuts = TIERS.map((t, i) => {
			const parents = {};
			factorIds.forEach(id => { if (tierOf(a.tiers, id) <= t.id) parents[id] = F; });
			const r = run(parents);
			lastPrev = r.prevItems;
			lastItems = r.items;
			return { tier: t.id, label: t.label + (i === 0 ? 'だけ' : 'まで'), total: r.totalWithPrev + uniqPt, count: r.items.length, unpricedCount: r.allUnpricedCount, prevCount: r.prevItems.length, prevTotal: r.prevTotal, items: r.items };
		});
		// ランクごとの Pt。そのランクを足したことで増える分（前段を含む）。「通常まで」の合計 ＝ 本育成編成 ＋ 継承固有 ＋ 超優先 ＋ 優先 ＋ 通常
		// になるよう、累計の差で出す。本育成と因子セットの両方にあるスキルは、親由来のレベルで安くなるぶん、そのランクの値が小さく（まれに負に）なる
		cuts.forEach((c, i) => { c.own = c.total - (i === 0 ? base.totalWithPrev + uniqPt : cuts[i - 1].total); });
		// 行の Pt。②に追加したスキルの Pt は、必要スキルPt に数えている値＝いちばん広い（通常まで）の計算の値
		// （親由来のレベルと本育成編成の割引を反映。因子セットのスキルはすべて親由来 F を足す）
		const skillPts = new Map();
		cuts[cuts.length - 1].items.forEach(it => { skillPts.set(it.skillId, { pt: it.pt, base: it.base, hintLevel: it.hintLevel }); });
		// 前段の項目。いちばん広い計算の prevItems。②の◎として数える行の Pt（◎＋前段の○）を組み立てるのに使う
		const prevPts = new Map();
		lastPrev.forEach(it => { prevPts.set(it.skillId, { pt: it.pt, base: it.base, hintLevel: it.hintLevel }); });
		// 系列の根ごとの項目。①と②の両方にあるスキルの行の差（②の額 − ①の額）を、
		// 系列の根でまとめて出すのに使う（①の◎に上げた行・前段の○は根が同じなので、親で安くなるぶんをまとめて引ける）。
		// hintLevel と、前段の項目の印（prev・neededFor＝どのスキルのための前段か）は、マイナスの行の小窓が使う
		const rootRows = (items, prev) => items.map(it => ({ skillId: it.skillId, rootSkillId: it.rootSkillId, pt: it.pt, hintLevel: it.hintLevel, prev: false }))
			.concat(prev.map(it => ({ skillId: it.skillId, rootSkillId: it.rootSkillId, pt: it.pt, hintLevel: it.hintLevel, prev: true, neededFor: (it.neededFor || []).slice() })));
		return { ok: true, parentHintLevel: F, inheritedUniquePt: uniqPt, skillPts: skillPts, prevPts: prevPts,
			rosterRootRows: rootRows(base.items, base.prevItems), widestRootRows: rootRows(lastItems, lastPrev),
			rosterPrevIds: base.prevItems.map(it => it.skillId),
			// total は前段を含む値（本育成パネルの「前段を含む合計」と同じ）。本育成のスキルだけの値は own
			roster: { total: base.totalWithPrev, own: base.total, count: base.items.length, unpricedCount: base.allUnpricedCount, prevCount: base.prevItems.length, prevTotal: base.prevTotal },
			cuts: cuts, unpricedCount: cuts[cuts.length - 1].unpricedCount, overlapRaisable: overlapRaisable };
	}

	/**
	 * 表の並び。**金スキルの直下に、その前段の白スキルを置く。** 前段は前段データ（skill-step-up.json の「金 → 直前のスキル」）を
	 * いちばん下までさかのぼる（①の小窓と同じさかのぼり方）（金かどうかは skill-pt.json の rarity）。前段の白が同じ表に出ているときだけ動かし、出ていなければ何もしない。
	 * 1つの白スキルが複数の金スキルの前段になっているときは、先に出る金スキルの直下に置く。
	 * 返り値は「単位」の配列。単位は [先頭の行, ...その直下に置く前段の白の行]。順序は元の並び（金スキルの位置）のまま。
	 * データが読めていない画面（Deck 単体ページなど）では、1行ずつの単位（並びは変わらない）。
	 */
	function arrangeStepUnits(items, derivedByGold) {
		const list = Array.isArray(items) ? items : [];
		const su = skillPtData.stepUp, pt = skillPtData.skillPt;
		if (!su || typeof su.prevOf !== 'function' || !(pt instanceof Map)) return list.map(it => [it]);
		const isGold = (id) => { const row = pt.get(id); return !!row && row.rarity === 'gold'; };
		const byId = new Map(list.map(it => [it.skillId, it]));
		const moved = new Set();
		const under = new Map();
		// 前段をいちばん下までさかのぼる。並びはさかのぼった順（金 → ◎ → ○）
		const chainOf = (g) => {
			const out = [], seen = new Set();
			const walk = (id) => su.prevOf(id).forEach(p => { if (seen.has(p)) return; seen.add(p); out.push(p); walk(p); });
			walk(g);
			return out;
		};
		list.forEach(it => {
			if (!isGold(it.skillId)) return;
			const chain = chainOf(it.skillId);
			const derived = (derivedByGold && derivedByGold.get(it.skillId)) || [];
			const ws = [];
			chain.forEach(p => {
				const w = byId.get(p);
				if (w && !isGold(p) && !moved.has(p)) { moved.add(p); ws.push(w); return; }
				// derivedByGold … 表に行が無い下位の白（derivedPrevRowsOf の合成の行）。さかのぼった順の位置に置く
				const d = derived.find(x => x.skillId === p);
				if (d && ws.indexOf(d) === -1) ws.push(d);
			});
			derived.forEach(d => { if (ws.indexOf(d) === -1) ws.push(d); });
			if (ws.length > 0) under.set(it.skillId, ws);
		});
		return list.filter(it => !moved.has(it.skillId)).map(it => [it].concat(under.get(it.skillId) || []));
	}
	/**
	 * 表の行の色分け。判定はマスターの tags だけ（スキル名は決め打ちしない）。
	 *   heal    … 効果タイプが回復（持久力回復）／ debuff … 効果タイプがデバフ（掛かり時間を含む）／ passive … パッシブのタグがある
	 * 重なったときの優先は呼び出し側で決める（地は 固有 > 金 > 回復。文字は 回復 > デバフ > パッシブ）。
	 */
	const ROW_HEAL_EFFECTS = ['stamina'];
	const ROW_DEBUFF_EFFECTS = ['debuff'];
	/**
	 * ①の列見出しの種類の漏斗。並びは回復・緑（パッシブ）・デバフ。key は rowToneOf の返す印。
	 * アイコンは飾り（押せない）: 回復とデバフはオススメサポのボタンと同じ光の形（sparkles）を角丸の四角に白で、緑は「緑スキル」の入口と同じ葉（sprout）
	 */
	const ROW_TONE_SORTS = [
		{ key: 'heal', label: '回復スキル', icon: 'sparkles' },
		// ◎のボタン（回復の隣）。対象は rowToneOf ではなく、◎／○の2つの状態を持つ行（visiblePartOf の circleCandidates）。アイコンはモノトーン（icon なし＝インラインの二重丸）
		{ key: 'circle', label: '◎と○を切り替えられるスキル', icon: null },
		{ key: 'passive', label: '緑スキル', icon: 'sprout' },
		{ key: 'debuff', label: 'デバフスキル', icon: 'sparkles' }
	];
	/**
	 * スキル名の列見出しの「4つのアイコン（回復・◎・緑・デバフ）と漏斗1つ」と、その範囲全体の並べ替えの入口（①の表・②の星取表で同じ形）。
	 * アイコンごとの漏斗の場所は、見えない形で残す（アイコンの位置を保つため）。見える漏斗は1つだけ、4つのアイコンの幅の真ん中の下の段に置く。
	 * 入口（.usd-roster-toneentry）はアイコンの範囲の幅 × 列見出しのセルの高さいっぱい。どこを押しても同じ並べ替えの小窓（openToneSortPopover）。
	 * active＝並べている種類の key（無ければ null）。並べているときは漏斗を塗りつぶし、その種類のアイコンにベースカラーの枠。where は 'roster'（①）か 'factor'（②）
	 */
	const TONE_FUNNEL_SVG = '<svg class="usd-roster-funnel" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M2 2.5h12L9.8 8v4.7L6.2 14.5V8z"/></svg>';
	const TONE_CIRCLE_SVG = '<svg class="usd-roster-tonesvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.8"/></svg>';
	function toneIconHtml(t, on) {
		return '<span class="usd-roster-toneicon usd-roster-toneicon--' + t.key + (on ? ' usd-roster-toneicon--on' : '') + '" role="img" aria-label="' + esc(t.label) + '">'
			+ (t.icon ? '<i data-lucide="' + t.icon + '" class="usd-roster-tonesvg"></i>' : TONE_CIRCLE_SVG) + '</span>';
	}
	function toneSortLabelOf(key) {
		const t = ROW_TONE_SORTS.find(x => x.key === key);
		return t ? t.label + 'でソート' : 'ソートしない';
	}
	/** noCircle: ◎を出さない（「レース指定なし／本育成編成なし」の②の星取表）。アイコンの範囲は3つ分に詰める */
	function toneSortHeadHtml(active, where, noCircle) {
		const label = 'ソート（今: ' + toneSortLabelOf(active) + '）';
		return '<span class="usd-roster-tonebox' + (noCircle ? ' usd-roster-tonebox--nocircle' : '') + '">'
			+ '<button type="button" class="usd-roster-toneentry" data-usd-act="tone-sort-open" data-usd-el="tone-sort-entry" data-usd-where="' + where + '"'
			+ (active ? ' data-sorted="1"' : '') + ' aria-haspopup="dialog" aria-expanded="false" aria-label="' + esc(label) + '" title="ソート"></button>'
			+ '<span class="usd-roster-tones" data-usd-el="tone-sorts">'
			+ ROW_TONE_SORTS.filter(t => !(noCircle && t.key === 'circle')).map(t => '<span class="usd-roster-tone" data-tone="' + t.key + '">' + toneIconHtml(t, active === t.key)
				+ '<span class="usd-roster-ghbtn usd-roster-tonebtn usd-roster-tonegap" aria-hidden="true"></span></span>').join('')
			+ '<span class="usd-roster-ghbtn usd-roster-tonebtn usd-roster-tonefunnel" data-usd-el="tone-sort-funnel" data-on="' + (active ? '1' : '0') + '" aria-hidden="true">' + TONE_FUNNEL_SVG + '</span>'
			+ '</span></span>';
	}
	/**
	 * 並べ替えの小窓。「回復／◎／緑／デバフを上に寄せる」「並べ替えない」から1つ。active＝今の種類（null＝並べ替えない。
	 * noneChecked＝false なら「並べ替えない」にも印を付けない〔ほかの並べ替え（メンバーの列など）が有効なとき〕）。disabled＝選べない種類の key の集合。onPick(key|null)。omit＝出さない種類の key
	 */
	function openToneSortPopover(btn, key, active, noneChecked, disabled, onPick, omit) {
		openPopover({
			key: key, title: 'ソート', btn: btn, opener: btn, refocus: '[data-usd-el="tone-sort-entry"][data-usd-where="' + btn.getAttribute('data-usd-where') + '"]',
			build: (body) => {
				const list = infoEl('div', 'usd-sort-list');
				list.setAttribute('role', 'radiogroup');
				list.setAttribute('aria-label', 'ソート');
				list.setAttribute('data-usd-el', 'tone-sort-list');
				const name = uid('usdsort');
				ROW_TONE_SORTS.filter(t => t.key !== omit).map(t => ({ key: t.key, t: t })).concat([{ key: null, t: null }]).forEach(o => {
					const on = o.key === null ? (active === null && noneChecked !== false) : active === o.key;
					const dis = o.key !== null && !!disabled && disabled.has(o.key);
					const lab = infoEl('label', 'usd-sort-opt');
					lab.setAttribute('data-on', on ? '1' : '0');
					if (dis) lab.setAttribute('data-disabled', '1');
					lab.innerHTML = '<input type="radio" name="' + name + '" value="' + (o.key || '') + '" data-usd-el="tone-sort-pick" data-tone="' + (o.key || '') + '"' + (on ? ' checked' : '') + (dis ? ' disabled' : '') + '>'
						+ (o.t ? toneIconHtml(o.t, false) : '<span class="usd-roster-toneicon" aria-hidden="true"></span>')
						+ '<span class="usd-sort-optlabel">' + esc(toneSortLabelOf(o.key)) + '</span>';
					lab.querySelector('input').addEventListener('change', () => { closeSkillInfo(); onPick(o.key); });
					list.appendChild(lab);
				});
				body.appendChild(list);
				refreshIcons();
			}
		});
	}
	function rowToneOf(skillId) {
		const tags = getSkillTags(skillId) || {};
		const eff = Array.isArray(tags.effect) ? tags.effect : [];
		const effectAxis = TAG_AXES.find(a => a.key === 'effect');
		const debuffValues = expandMergedValues(effectAxis, ROW_DEBUFF_EFFECTS);
		return {
			heal: eff.some(v => ROW_HEAL_EFFECTS.indexOf(v) !== -1),
			debuff: eff.some(v => debuffValues.indexOf(v) !== -1),
			passive: Array.isArray(tags.passive) && tags.passive.length > 0
		};
	}

	/**
	 * 種数の数え方。**金スキルと、その前段の白スキルの両方を取る（ids に両方ある）ときは、合わせて1種**に数える
	 * （ゲームでは金を取ると下位は表示されなくなるため）。返り値は「金と組になって数えない白スキルの id」の Set。
	 * 前段は前段データ（skill-step-up.json）を最下位までさかのぼる。レアリティは skill-pt.json の rarity。
	 * データが読めていない（Deck 単体ページなど）・金スキルが無いときは空。
	 */
	function pairedWhiteIds(ids) {
		const out = new Set();
		const su = skillPtData.stepUp, pt = skillPtData.skillPt;
		const list = Array.from(new Set(ids || []));
		if (!su || typeof su.prevOf !== 'function' || !(pt instanceof Map) || list.length < 2) return out;
		const inList = new Set(list);
		const isGold = (id) => { const row = pt.get(id); return !!row && row.rarity === 'gold'; };
		list.forEach(id => {
			if (!isGold(id)) return;
			const seen = new Set([id]);
			const walk = (x) => su.prevOf(x).forEach(prev => {
				if (seen.has(prev)) return;
				seen.add(prev);
				if (inList.has(prev) && !isGold(prev)) out.add(prev);
				walk(prev);
			});
			walk(id);
		});
		return out;
	}
	/** 種数（ids の重なりは1つに数える）。金スキルと前段の白スキルの組は1種（pairedWhiteIds）。 */
	function countSkillKinds(ids) {
		const list = Array.from(new Set(ids || []));
		return list.length - pairedWhiteIds(list).size;
	}
	/**
	 * 見出しの合計の種数だけで使う。①で取る金スキル（goldSideIds）と、②の因子セットにある、その金の前段の白（whiteSideIds）は、
	 * 両方を取るとき1種に数える（pairedWhiteIds の決まりを、①と②をまたぐ場合に広げたもの。金と前段の白の定義は pairedWhiteIds と同じ）。
	 * 返り値は「引く数」。1つの金につき1種まで。②の中で金と組になっている白（pairedWhiteIds(whiteSideIds)）は②の種数からすでに除かれているので、引かない。
	 * ①の帯・②の帯の種数は変えない（それぞれ countSkillKinds のまま）。データが読めていない・金が無いときは 0。
	 */
	function countCrossPairedKinds(goldSideIds, whiteSideIds) {
		const su = skillPtData.stepUp, pt = skillPtData.skillPt;
		const golds = Array.from(new Set(goldSideIds || [])), whites = Array.from(new Set(whiteSideIds || []));
		if (!su || typeof su.prevOf !== 'function' || !(pt instanceof Map) || golds.length === 0 || whites.length === 0) return 0;
		const isGold = (id) => { const row = pt.get(id); return !!row && row.rarity === 'gold'; };
		const already = pairedWhiteIds(whites);
		const pool = new Set(whites.filter(id => !isGold(id) && !already.has(id)));
		const used = new Set();
		let n = 0;
		golds.forEach(g => {
			if (!isGold(g)) return;
			const seen = new Set([g]);
			let hit = null;
			const walk = (x) => su.prevOf(x).forEach(prev => {
				if (seen.has(prev)) return;
				seen.add(prev);
				if (!hit && pool.has(prev) && !used.has(prev)) hit = prev;
				walk(prev);
			});
			walk(g);
			if (hit) { used.add(hit); n++; }
		});
		return n;
	}
	/** スキルPt の元データを読み終えたときに知らせる（種数の数え方が変わるため、画面が数え直す）。 */
	const skillPtLoadListeners = [];
	function onSkillPtLoaded(fn) { if (typeof fn === 'function') skillPtLoadListeners.push(fn); }

	/** 'loading'（まだ）／'ok'／'failed'（割引率の表か skill-pt.json を読めなかった）。編成パネル（①）と周回因子セット（②）で共有。 */
	function skillPtDataStatus() {
		const m = skillPtData.meta;
		if (!m.loaded) return 'loading';
		return (m.rules === 'ok' && m.skillPt !== 'failed') ? 'ok' : 'failed';
	}
	/**
	 * **保存した編成**の、スキルPt の計算に渡す材料。②の「本育成編成」に選んだ編成の Pt を、
	 * ①でその編成を開いていなくても数えられるようにする。決まりは①のパネルと同じ（イベントの選択・絞り込みから決まる既定の選択・
	 * 取得しないにしたスキル・状態の設定）。返り値は rosterPtSource.getInputs() と同じ形に offIds を加えたもの。
	 */
	function rosterPtInputsOf(r) {
		const copy = snapshot(r);
		copy.cardIds = rosterCardSlotsOf(copy.cardIds);
		const res = rosterSkillResultOf(copy);
		// ①のパネルと同じ「表に出す部分」（絞り込みに当たる行の由来・取得しないスキルを除いた●）を渡す
		const vp = visiblePartOf(copy, res);
		const status = skillPtDataStatus();
		return { status: status, sources: vp.visibleSources, enabledIds: [], sureIds: vp.takenIds, offIds: vp.offList,
			// ①の取得のうち、②でも選べる白（①での合計のヒントLv が低いもの）
			lowHintIds: Array.from(rosterLowHintWhiteIdsOf(copy, vp)),
			// 由来（sources の memberKey）の名前を引くため（②のマイナスの行の小窓）
			members: res.members,
			// ①の◎の候補（○ → ◎）と◎で数える行（○ → ◎）。②の行のうち①に関わる○は、名前・◎／○の切り替えを①の状態で出す
			circleCandidates: vp.circleCandidates, circleOf: vp.circleOf,
			settings: status === 'ok' ? resolveRosterPtSettings(copy, skillPtData.rules) : null };
	}
	/** 本育成編成が「なし」のときの材料。編成の Pt は 0 として数える。①で選択中の編成には戻らない */
	function emptyRosterPtInputs() {
		const status = skillPtDataStatus();
		return { status: status, sources: [], enabledIds: [], sureIds: [], offIds: [], lowHintIds: [], circleCandidates: new Map(), circleOf: new Map(),
			settings: status === 'ok' ? resolveRosterPtSettings({}, skillPtData.rules) : null };
	}
	/**
	 * ①での合計のヒントLv がこの値以下の白スキルは、①で取得していても②（因子周回）で選べる
	 * （親から得ると Lv が上がって安くなるため）。金スキルは対象外（②の親から得られるのは白だけ）。練習のヒント（Lv5）・初期／覚醒（Lv3）は、この値を超えるので自然に外れる。
	 */
	const ROSTER_LOW_HINT_LEVEL_MAX = 2;
	/**
	 * ①の取得（vp.takenIds）のうち、①での合計のヒントLv（computeRosterPt の items の hintLevel。①の帯と同じ計算・親なし）が
	 * ROSTER_LOW_HINT_LEVEL_MAX 以下の白スキルの id の Set。◎に上げた行は○の id で、L は◎の項目（根の○の L）を使う。
	 * 元データが使えないときは空（①の取得はすべて②で選べない）。
	 */
	function rosterLowHintWhiteIdsOf(r, vp) {
		const out = new Set();
		if (skillPtDataStatus() !== 'ok' || !(skillPtData.skillPt instanceof Map) || !vp || !Array.isArray(vp.takenIds) || vp.takenIds.length === 0) return out;
		const rules = skillPtData.rules;
		const settings = resolveRosterPtSettings(r, rules);
		const pt = computeRosterPt({ sources: vp.visibleSources, rules: rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
			statusId: settings.status, umaHintLevel: settings.umaHintLevel, offSkillIds: vp.offList });
		if (!pt.ok) return out;
		const levelOf = new Map(pt.items.map(it => [it.skillId, it.hintLevel]));
		vp.takenIds.forEach(id => {
			const row = skillPtData.skillPt.get(id);
			if (!row || row.rarity !== 'white') return;
			const lv = levelOf.get((vp.circleOf && vp.circleOf.get(id)) || id);
			if (isNonNegInt(lv) && lv <= ROSTER_LOW_HINT_LEVEL_MAX) out.add(id);
		});
		return out;
	}
	/** ①の取得のうち、②で選べないもの（ヒントLv が低い白を除いた残り）。inp は rosterPtInputsOf の返り値 */
	function rosterFixedSureIdsOf(inp) {
		const low = new Set((inp && inp.lowHintIds) || []);
		return ((inp && inp.sureIds) || []).filter(id => !low.has(id));
	}
	/**
	 * 保存した編成の本育成の Pt の合計（前段を含む・絞り込みなし・取得しないにしたスキルを除く。「本育成編成」のボタンに出す値）。
	 * 元データが使えないときは null。{ total, statusId, statusLabel }。statusLabel は「なし」のとき ''。
	 */
	function rosterPtSummaryOf(r) {
		const inp = rosterPtInputsOf(r);
		if (inp.status !== 'ok') return null;
		const rules = skillPtData.rules;
		const pt = computeRosterPt({ sources: inp.sources, rules: rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
			statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, offSkillIds: inp.offIds });
		if (!pt.ok) return null;
		const st = rules.statuses.find(x => x.id === inp.settings.status);
		return { total: pt.totalWithPrev, statusId: inp.settings.status, statusLabel: (st && inp.settings.status !== PT_STATUS_DEFAULT) ? String(st.label || '') : '' };
	}

	/**
	 * 選ぶ一覧の「有効スキルのPt合計」。候補だけを持つ編成の①の合計（今のレース・脚質と「取得しない」で数える。まだ選んでいないイベントの選択肢は数えない）。
	 * 元データが読めていなければ null
	 */
	function candidatePtOf(r, isUma, id) {
		const one = snapshot(r);
		one.umaId = isUma ? id : '';
		one.cardIds = isUma ? [] : [id];
		const s = rosterPtSummaryOf(one);
		return s ? s.total : null;
	}
	/** 選ぶ一覧の並べ替え（この端末で覚える）。key は 'pt'（有効スキルのPt合計）か 'plan'（因子周回のスキルの数） */
	const PICK_SORT_KEY = 'uma-pick-sort:';
	const pickSortMemo = {};
	function pickSortOf(key) {
		if (pickSortMemo[key] === undefined) {
			try { pickSortMemo[key] = global.localStorage.getItem(PICK_SORT_KEY + key) === '1'; } catch (e) { pickSortMemo[key] = false; }
		}
		return pickSortMemo[key];
	}
	function setPickSort(key, on) {
		pickSortMemo[key] = !!on;
		try { global.localStorage.setItem(PICK_SORT_KEY + key, on ? '1' : '0'); } catch (e) { /* 覚えられないときは、開いている間だけ */ }
	}
	/** ②の部品が登録する、「この本育成編成なら合計はいくつか」の受け口（special だけ。①の選ぶ一覧の差分に使う） */
	let setTotalSource = null;

	/**
	 * 編成パネル（①）が計算した「本育成のぶん」を、スキルセットのパネル（②。special だけ）へ渡す内部の受け渡し。
	 * 編成パネルは作るときに自分を登録し（rosterPtSource.getInputs() は呼ぶたびに現在の値を返す）、描き直すたびに
	 * emitRosterPtChange() で知らせる。スキルセットのパネルはそれを受けて必要Ptを描き直す。
	 * 編成パネルが無い画面（Deck 単体ページ）では rosterPtSource が null のままなので、必要Ptは出ない。
	 */
	let rosterPtSource = null;
	/**
	 * 本育成サポカ外スキルの除外カード（roster.outsideCardExcluded）を書く受け口。①のパネルが作るときに自分を登録する。
	 * 書き込みは必ず①のメモリ上の roster 経由（②が保存データへ直接書くと、①の次の書き込みが古い roster で上書きして消すため）。
	 * ①が無い画面（Deck 単体ページ）では null のまま＝何もしない。
	 */
	/* ---- 上位の組（因子周回のオススメサポと、①の「オススメの組」。今の画面には出さず、js/pc/・js/sp/ の出口 rankSets・rankOutside だけが使う）---- */
	const OUTSIDE_RANKS = 5;
	/** 因子周回の順位の Pt（下の合計の欄と同じ数え方。追加済みは含めない）。Pt のデータが読めていなければ null */
	function outsidePlainPtNumber(r) {
		const p = outsidePtOf(r.skills.filter(s => !s.added).map(s => s.skillId));
		return p.ok ? p.total : null;
	}
	/**
	 * 上位の組を順に探す（5位まで）。args は outsideSolve と同じ。first は計算済みの1位（無ければ1位から探す）。
	 * live() が偽になったら、何も知らせずに止める。1組終わるたびに onRank(ranks, done) を呼ぶ
	 */
	async function outsideRankRun(args, first, live, onRank) {
		const ranks = first ? [first] : [];
		let prep = null, done = false;
		while (!done) {
			await new Promise(resolve => global.setTimeout(resolve, 0));
			if (!live()) return;
			let next = null;
			try {
				if (ranks.length === 0) { const r = await outsideSolve(args); next = r && r.ok && r.picked && r.picked.length > 0 && !r.infeasible ? r : null; }
				else { const x = await outsideSolveNext(args, ranks.map(y => y.picked), prep); prep = x.prep; next = x.result; }
			} catch (e) { if (global.console) global.console.error('[UmaSkillDeckCore] 順位の計算で例外', e); }
			if (!live()) return;
			if (next) ranks.push(next);
			done = !next || ranks.length >= OUTSIDE_RANKS;
			onRank(ranks, done);
		}
	}
	/** 別の画面（js/pc/・js/sp/）に渡す1組。result は計算の結果そのもの。値を足すときは values に1つ足す（training は準備中なので null） */
	function outsideRankEntry(r, i, pt) {
		return { rank: i + 1, cardIds: (r.kindOrder || r.cards.map(c => c.cardId)).slice(), values: { kinds: r.counts.kinds, gold: r.counts.gold, pt: pt, training: null }, result: r };
	}
	/**
	 * カード名を押したときの小窓。①のカード枠（番号付き）を押すと出る「イベント」と「取得できるスキル」の小窓と同じ部品（buildEventsInfo）を、小窓の上に重ねて出す。
	 * 番号の札は付けない（①の編成の列ではないので）。選択肢は表示だけ（その計算で選んだ前提の側を選んだ状態。保存しない）。
	 * 取得できるスキルのうち、その計算で数えたもの（そのカードで得られ、母集団に入っているもの）の行に札「対象」。並び順は①の小窓と同じ。
	 * そのカード1枚だけの編成として computeRosterSkills を呼ぶ（①と同じ計算）。閉じると、オススメサポの小窓に戻る。
	 */
	function openOutsideCardInfo(btn, cid, result) {
		const cardId = cid;
		const card = findCard(cardId);
		const r = result;
		const c = r && r.ok ? r.cards.find(x => x.cardId === cardId) : null;
		const label = card ? formatEntryLabel(card) : cardId;
		const eventChoices = {};
		if (c && card) c.picks.forEach(pk => { eventChoices[outsidePickKey(card, pk)] = pk.choiceIndex; });
		const wanted = filterPredicateOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : {});
		const res = computeRosterSkills({ cardIds: [cardId] }, { eventChoices: eventChoices, autoChoose: true, isWanted: wanted });
		const m = res.members.find(x => x.kind === 'card' && x.label);
		const targets = new Set(c ? c.skillIds.concat(c.goldIds) : []);
		// 最初に見せるのは「取得できるスキル」（狭い幅のタブ。広い幅は2つとも見えている）
		let pane = 1;
		openPopover({ key: 'outside-card:' + cardId, title: label, wide: true,
			build: (body) => { if (!m) { body.appendChild(infoEl('p', 'usd-info-desc--pending', 'カードの情報を読み込めませんでした')); return; }
				buildEventsInfo(body, res, m.key, { wanted: wanted, interactive: false, showUnselected: false, getPane: () => pane, setPane: (n) => { pane = n; }, tagOf: (id) => targets.has(id) ? '対象' : null }); },
			btn: btn, opener: btn, refocus: '[data-usd-el="outside-card-main"][data-card-id="' + cid + '"]' });
		// 狭い幅（2つのペインを横に並べてスワイプ）では、2つ目のペインへ送っておく
		const panes = skillInfoUi && skillInfoUi.body ? skillInfoUi.body.querySelector('[data-usd-el="events-panes"]') : null;
		// 幅に端数があると clientWidth（整数）ぶん送っても1つ目のペインの端が細く残るので、いちばん右まで送る
		if (panes && panes.scrollWidth > panes.clientWidth + 1) { panes.scrollLeft = panes.scrollWidth; scanEntryRows(); }
	}

	/** オススメの計算が選んだ選択肢（picks の1件）の、①の eventChoices の鍵 */
	function outsidePickKey(card, pk) {
		return (pk.scope === 'chara' ? 'chara:' + (pk.chara || card.charaName) : 'card:' + card.id) + '#' + pk.eventIndex;
	}
	/**
	 * 「この組を入れる」で①に保存する選択肢。順位表が数えた選択肢のうち、①がそのままでは同じものを選ばないものだけを返す
	 * （自動で決まるものは保存しない）。roster は入れる前の①。前から入っているカード（キャラクター）で利用者が選んだものは変えない。
	 * 返り値は { eventKey: 選択肢の位置 }
	 */
	function rosterPickChoicesOf(roster, result) {
		const saved = (roster.eventChoices && typeof roster.eventChoices === 'object') ? roster.eventChoices : {};
		const kept = new Set();
		(roster.cardIds || []).forEach(id => {
			const card = id ? findCard(id) : null;
			if (!card) return;
			kept.add('card:' + card.id);
			charactersOfCard(card).forEach(n => kept.add('chara:' + n));
		});
		const next = Object.assign({}, roster, { cardIds: result.cards.map(c => c.cardId) });
		const evOpts = { choices: saved, autoChoose: true, isWanted: filterPredicateOf(next), resultPicks: roster.resultPicks || {} };
		const out = {};
		result.cards.forEach(c => {
			const card = findCard(c.cardId);
			if (!card) return;
			c.picks.forEach(pk => {
				const key = outsidePickKey(card, pk);
				if (Object.prototype.hasOwnProperty.call(saved, key) && kept.has(key.slice(0, key.lastIndexOf('#')))) return;
				const row = pk.scope === 'chara' ? findCharacterEventRow(pk.chara || card.charaName) : findEventRow(card.id);
				const ev = row && (row[pk.scope === 'chara' ? 'events' : 'chain'] || [])[pk.eventIndex];
				if (!ev) return;
				const rpos = resultPosOf(ev, key, evOpts);
				const now = resolveEventChoice((ev.choices || []).map(ch => eventChoiceSkillsAt(ch, rpos)), key, evOpts, ev);
				// 前に外したカードの保存が残っていて順位表と違うときも、順位表の選択肢にする
				if (!now || now.index !== pk.choiceIndex) out[key] = pk.choiceIndex;
			});
		});
		return out;
	}
	/** ①の「オススメの組」の Pt: 得られるスキル（白と金）の定価の合計に、①で選んでいる切れ者・勉強家の割引を1件ごとに掛ける */
	function rosterPickPrice(skillId, percent) {
		const row = skillPtData.skillPt instanceof Map ? skillPtData.skillPt.get(skillId) : null;
		return row && row.pt > 0 ? Math.floor(row.pt * (100 - percent) / 100) : 0;
	}
	function rosterPickPercent(roster) {
		const rules = skillPtData.rules;
		return rules ? (statusPercentOf(resolveRosterPtSettings(roster, rules).status, rules) || 0) : 0;
	}

	function rosterPickPtNumber(r, roster) {
		const percent = rosterPickPercent(roster);
		return r.skills.concat(r.golds).reduce((n, s) => n + rosterPickPrice(s.skillId, percent), 0);
	}
	/** 「オススメの組」の計算の引数。sort は 'kinds'（種類数順）か 'pt'（Pt順） */
	function rosterPickArgs(roster, sort) {
		const virtual = Object.assign({}, roster, { cardIds: new Array(ROSTER_CARD_SLOTS).fill(null),
			outsideOptions: { count: ROSTER_CARD_SLOTS, exclude: {}, positionIncluded: outsideOptionsOf(roster).positionIncluded } });
		delete virtual.outsideSkillExcluded;
		return { roster: virtual, addedSkillIds: [], pinSkillIds: [], noLowHint: true, sortBy: sort === 'pt' ? 'rosterPt' : 'rosterKinds', pricePercent: rosterPickPercent(roster) };
	}
	let rosterOutsideSink = null;
	const rosterPtListeners = [];
	function emitRosterPtChange() {
		rosterPtListeners.forEach(fn => { try { fn(); } catch (e) { if (global.console) global.console.error('[UmaSkillDeckCore] 必要Ptの更新で例外', e); } });
		noteChange();
	}

	/* ---- 保存（userData.rosters） ---- */
	function listRosters() { return (ensureUserData().rosters || []).slice(); }
	function findRoster(rosterId) { return (ensureUserData().rosters || []).find(x => x.rosterId === rosterId) || null; }
	function emptyRoster() {
		return {
			rosterId: uid('roster'), name: '', umaId: '', star: 0, awakeningLevel: 0,
			cardIds: new Array(ROSTER_CARD_SLOTS).fill(null),
			createdAt: nowIso(), updatedAt: nowIso()
		};
	}
	function saveRoster(roster) {
		const data = ensureUserData();
		data.rosters = data.rosters || [];
		const i = data.rosters.findIndex(x => x.rosterId === roster.rosterId);
		if (i >= 0) {
			roster.updatedAt = nowIso();
			data.rosters[i] = roster;
		} else {
			if (data.rosters.length >= ROSTER_LIMIT) { toast('編成は' + ROSTER_LIMIT + '件までです'); return false; }
			data.rosters.push(roster);
		}
		saveUserData();
		return true;
	}
	function deleteRoster(rosterId) {
		const data = ensureUserData();
		data.rosters = (data.rosters || []).filter(x => x.rosterId !== rosterId);
		saveUserData();
	}

	/* ---- セット（special だけ）----
	   セット＝ template（因子周回）＋ その baseRosterId が指す roster（本育成編成）。選んでいるセットは②（createTemplateManager）が持ち、
	   描き直すたびに setHubPublish() で知らせる。①（createRosterPanel）はそれを受けて、そのセットの編成を開く。
	   templateId は保存済みのセットの id、'' は「＋新規」（下書き。template と roster の下書きが対）。 */
	const setHub = { inited: false, templateId: '', listeners: [] };
	function setHubPublish(templateId, force) {
		const id = templateId || '';
		if (setHub.inited && setHub.templateId === id && !force) return;
		setHub.inited = true;
		setHub.templateId = id;
		setHub.listeners.forEach(fn => { try { fn(id); } catch (e) { if (global.console) global.console.error('[UmaSkillDeckCore] セットの切り替えで例外', e); } });
		notifyUndoChanged();   // 使える項目の数は、開いている①で変わる
		noteChange();
	}
	/** 保存済みのセットの編成（無ければ null）。下書きのセットは呼び出し元が下書きの編成を読む */
	function setRosterOfTemplate(t) {
		return t && typeof t.baseRosterId === 'string' && t.baseRosterId ? findRoster(t.baseRosterId) : null;
	}
	/**
	 * ①が空だったセットに、初めて編成を付ける（①に何かを入れたとき）。名前はセット名。上限（ROSTER_LIMIT）では止めない
	 * （編成はセットに付くだけなので、セットの数＝TEMPLATE_LIMIT を超えない）。付けたら schemaVersion を 6 にする。
	 */
	function attachRosterToTemplate(templateId, roster) {
		const data = ensureUserData();
		const t = (data.templates || []).find(x => x.templateId === templateId);
		if (!t || !roster) return false;
		roster.name = String(t.name || '');
		roster.updatedAt = nowIso();
		data.rosters = data.rosters || [];
		data.rosters.push(roster);
		t.baseRosterId = roster.rosterId;
		t.updatedAt = nowIso();
		if (!(data.schemaVersion >= 6)) data.schemaVersion = 6;
		saveUserData();
		return true;
	}
	/**
	 * ①のリセットで消すもの。育成ウマ娘・サポートカード・イベントの選択・スキルのオン/オフ。
	 * **絞り込み（距離・脚質・バ場）・勉強家／切れ者／覚醒Lv の押しボタン（roster.pt）・名前は触らない。**
	 */
	const ROSTER_RESET_KEYS = ['umaId', 'cardIds', 'eventChoices', 'offSkillIds', 'evolutionChoices', 'evolutionBSeen', 'keepCircleIds', 'resultPicks', 'acquirePicks', 'acquireSeen'];
	function rosterResettable(r) {
		if (!r || typeof r !== 'object') return false;
		if (r.umaId) return true;
		if ((r.cardIds || []).some(Boolean)) return true;
		return ['eventChoices', 'offSkillIds', 'evolutionChoices', 'keepCircleIds', 'resultPicks', 'acquirePicks'].some(k => r[k] !== undefined && r[k] !== null && (typeof r[k] !== 'object' || Object.keys(r[k]).length > 0));
	}
	/** 編成に中身があるか（育成ウマ娘・カード・設定のどれかを触っているか）。下書きの①を保存するときに、写しを作るかの判定に使う */
	function rosterHasContent(r) {
		if (!r || typeof r !== 'object') return false;
		if (r.umaId) return true;
		if ((r.cardIds || []).some(Boolean)) return true;
		return ['pt', 'eventChoices', 'skillFilter', 'offSkillIds', 'evolutionChoices', 'keepCircleIds', 'resultPicks', 'acquirePicks', 'outsideCardExcluded', 'outsideSkillExcluded', 'race', 'noPlan', 'outsideOptions', 'noPlanFactor'].some(k => r[k] !== undefined && r[k] !== null);
	}

	/**
	 * セットのレース条件（roster.race）。保存してあるのは、選んだときのレースの行の写し（条件そのもの）と元の id。
	 * 触ったときだけ書く・「指定なし」で項目ごと消す・schemaVersion は上げない・読み込み時に補わない（ルール28）。
	 * **一覧から消えたレースも、保存値を書き換えずに同じ条件で読む**。形が崩れていれば「レース条件なし」（null）と読む。
	 */
	function raceOfRoster(r) {
		return normalizeRaceRow(r && r.race);
	}
	/*
	 * レース欄のモード「レース指定なし／本育成編成なし」。roster.noPlan === true。
	 * 本育成編成を前提としない使い方（特定のレースを意識せず、汎用的な因子のために周回する）のためのもの。
	 * 触ったときだけ書く・ほかの選択（デフォルト・レース）に戻すと項目ごと消す・schemaVersion は変えない・読み込み時に補わない（ルール28）。
	 * ①の中身（育成ウマ娘・カード・設定）は消さず、計算と表示で使わないだけ。元の値はデフォルトやレースに戻せばそのまま効く。race とは同時に持たない。
	 * 「デフォルト」は roster.race も noPlan も無い形。
	 */
	const RACE_DEFAULT_LABEL = 'デフォルト';
	const RACE_NO_PLAN_LABEL = 'レース指定なし／本育成編成なし';
	const RACE_NO_PLAN_SHORT = 'レース／本育成編成なし';
	function isNoPlanRoster(r) {
		return !!r && r.noPlan === true;
	}

	/**
	 * 「レース条件で決まる緑スキル」か（脚質オススメの「緑スキル（レース条件）」と、レースを選んでいないときのオススメサポの母集団で共通）。
	 * 白スキル（Pt 未収録で区分が不明なものも含む。金スキルは入れない）のうち、レース場のタグを持つか、レース環境のタグが回り・季節か、小回り／直線コースのタグを持つもの
	 * （**良バ場・天気・枠・非根幹距離などは入れない**）。**スキル名は見ない**（タグだけで決める）。
	 */
	function isRaceConditionSkill(skill) {
		if (!skill) return false;
		const pt = skillPtData.skillPt instanceof Map ? skillPtData.skillPt : null;
		const row = pt ? pt.get(skill.id) : null;
		if (row && row.rarity !== 'white') return false;
		const tags = skill.tags || {};
		if ((tags.trackVenue || []).length > 0) return true;
		return (tags.environment || []).some(x => RACE_ENV_FIELDS.direction.indexOf(x) !== -1 || RACE_ENV_FIELDS.season.indexOf(x) !== -1 || (courseConditions && courseConditions.has(x)));
	}
	/**
	 * 脚質オススメの「緑スキル（レース条件）」の候補（追加できるかどうか〔②にある・本育成で得る・レース条件に合わない〕は呼び出し側で見る）。
	 *   (1) 回り … レースの回り（direction）の値を、レース環境のタグに持つスキル
	 *   (2) 季節 … レースの季節（season）の値を、レース環境のタグに持つスキル（季節の値が無いレースでは入れない）
	 *   (2b) コースの形 … 小回り・直線コース（data/course-conditions.json）のタグを持つスキルのうち、レースのレース場・バ場・距離が表に当たるもの
	 *        （3つそろっていないレースでは入れない）
	 *   (4) レース場 … レースのレース場の値を、レース場のタグ（trackVenue）に持つスキル
	 * 追加の一覧と同じ顔ぶれ（taggedSkillPool）の白スキルから、タグで選ぶ（**スキル名は見ない**）。並びは顔ぶれの順。
	 */
	function raceConditionSkillIds(race) {
		const out = [];
		if (!race) return out;
		const pt = skillPtData.skillPt instanceof Map ? skillPtData.skillPt : null;
		const isWhite = (id) => { const row = pt ? pt.get(id) : null; return !row || row.rarity === 'white'; };
		const want = new Set();
		['direction', 'season'].forEach(f => { if (race[f]) want.add(race[f]); });
		if (courseConditions) courseConditions.forEach((tracks, key) => { if (raceCourseMatches(key, race) === true) want.add(key); });
		taggedSkillPool().forEach(s => {
			if (!isWhite(s.id) || out.indexOf(s.id) !== -1) return;
			const tags = s.tags || {};
			if ((tags.environment || []).some(x => want.has(x)) || (race.venue && (tags.trackVenue || []).indexOf(race.venue) !== -1)) out.push(s.id);
		});
		return out;
	}
	/**
	 * レースで固定する①の絞り込み。**公開されている項目だけ**: 距離（区分）・バ場。脚質は常に利用者の選択。
	 * 値が選択肢に無ければ固定しない（知らない値は「公開されていない」と同じ扱い）。{ 軸のキー: 値 }。
	 */
	function raceLockedFilterOf(race) {
		const out = {};
		if (!race) return out;
		const put = (key, v) => { const axis = TAG_AXES.find(a => a.key === key); if (axis && typeof v === 'string' && pickableOptions(axis).some(o => o.v === v)) out[key] = v; };
		put('distance', race.distanceCategory);
		put('surface', race.surface);
		return out;
	}

	/**
	 * レースで固定する距離の「目標」（matchesFilters の target）。レースの距離（m）が決まっているときだけ、
	 * その距離を渡して、距離の数値の限定（根幹距離・2400m だけ、など）を実際の距離で判定する。
	 * 決まっていないとき（区分だけ公開のレース・レース未指定・距離の区分が固定されていない・距離の一覧を読めていない）は null＝区分で判定する。
	 * **「レースで固定した距離」で判定する経路は、すべてここを通す**（①の述語 filterPredicateOf・②の追加の経路 raceBlocksSkill・サポカ外 outsideSkillPlanOf）。
	 */
	function raceLockedTargetOf(race) {
		if (!race || typeof race.distance !== 'number') return null;
		const c = categoryOfDistance(race.distance);
		if (!c || raceLockedFilterOf(race).distance !== c.key) return null;
		return { state: 'ok', distance: race.distance, category: c };
	}

	/**
	 * 編成の絞り込み（距離・脚質・バ場）。設定は編成の skillFilter に保存してある
	 * （触らなければ足さない・読み込み時に補わない・知らない値は「指定なし」として扱う）。
	 * ①のパネルと、②の「本育成編成」（選んだ編成の●を数える）が同じ決まりで使うので、編成を引数に取る形でここに置く。
	 * **レース条件（roster.race）があれば、公開されている距離・バ場をここで上書きする**（skillFilter の保存値は書き換えない。
	 * レースを「指定なし」に戻すと、保存してある選択がそのまま戻る）。
	 */
	function resolvedFilterOf(r) {
		const f = (r && r.skillFilter && typeof r.skillFilter === 'object') ? r.skillFilter : {};
		const out = {};
		ROSTER_FILTER_AXIS_KEYS.map(k => TAG_AXES.find(a => a.key === k)).filter(Boolean).forEach(axis => {
			const v = f[axis.key];
			if (typeof v === 'string' && v && pickableOptions(axis).some(o => o.v === v)) out[axis.key] = v;
		});
		return Object.assign(out, raceLockedFilterOf(raceOfRoster(r)));
	}
	/** 絞り込みの述語（matchesFilters。タグを持たないスキルは残る）。絞り込んでいなければ null。opt.noRace … レースの判定（raceRejectsSkill）を足さない（オススメサポの母集団は自分で見る） */
	function filterPredicateOf(r, opt) {
		const sel = resolvedFilterOf(r);
		const keys = Object.keys(sel);
		const race = raceOfRoster(r);
		// レースで発動しえないスキル（raceRejectsSkill。②の追加・オススメサポと同じ判定）は、距離・脚質・バ場と同じく取得に数えない。
		// レースで公開されていない項目では外さない
		const raceOn = !!race && !(opt && opt.noRace);
		if (keys.length === 0 && !raceOn) return null;
		const filters = {};
		keys.forEach(k => { filters[k] = [sel[k]]; });
		const target = raceLockedTargetOf(race);
		return (skillId) => {
			const s = findSkill(skillId);
			if (!s) return true;
			if (raceOn && raceRejectsSkill(s, race)) return false;
			return keys.length === 0 || matchesFilters(s, filters, target);
		};
	}
	/**
	 * 絞り込みの選択欄の行（距離・脚質・バ場の3つのセレクト）。①のパネルと、②因子周回の選択欄が同じものを描く。
	 * 値は resolvedFilterOf（レースで固定した軸は選べない状態にして、レースの値を選んだ形で出す。小さな錠の印）。
	 * o.el … 行の data-usd-el（既定 'filter-row'）／o.act … セレクトの data-usd-act（既定 'filter'）。②は①と別の印で描く（①の検査が文書全体から①の行を探すため）
	 */
	function rosterFilterRowHtml(r, o) {
		const x = o || {};
		const sel = resolvedFilterOf(r);
		const locked = raceLockedFilterOf(raceOfRoster(r));
		let h = '<div class="usd-roster-filterrow" data-usd-el="' + esc(x.el || 'filter-row') + '">';
		ROSTER_FILTER_AXIS_KEYS.map(k => TAG_AXES.find(a => a.key === k)).filter(Boolean).forEach(axis => {
			const lk = locked[axis.key] !== undefined;
			// ラベルの行は無いので、「指定なし」は「距離指定なし」のように軸の名前を含める
			h += '<label class="usd-roster-filter' + (lk ? ' usd-roster-filter--locked' : '') + '"' + (lk ? ' data-usd-locked="1"' : '') + '>'
				+ (lk ? '<svg class="usd-roster-filterlock" data-usd-el="filter-lock" viewBox="0 0 16 16" width="10" height="10" aria-hidden="true" focusable="false"><rect x="3" y="7" width="10" height="7.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>' : '')
				+ '<select class="uma-input usd-roster-filtersel' + (sel[axis.key] ? ' usd-roster-filtersel--on' : '') + '" data-usd-act="' + esc(x.act || 'filter') + '" data-axis="' + esc(axis.key) + '"' + (lk ? ' disabled' : '') + ' aria-label="' + esc(axis.label + 'で絞り込む' + (lk ? '（レースで固定）' : '')) + '">'
				+ '<option value=""' + (sel[axis.key] ? '' : ' selected') + '>' + esc(axis.label + '指定なし') + '</option>'
				+ pickableOptions(axis).map(o => '<option value="' + esc(o.v) + '"' + (sel[axis.key] === o.v ? ' selected' : '') + '>' + esc(o.t) + '</option>').join('')
				+ '</select></label>';
		});
		return h + '</div>';
	}
	/** いまの絞り込みの値の並び（例「中距離・先行・芝」）。軸の順は距離 → 脚質 → バ場。指定の無い軸は出さない（すべて未指定なら ''） */
	function rosterFilterSummaryOf(sel) {
		const s = sel || {};
		return ROSTER_FILTER_AXIS_KEYS.map(k => {
			const axis = TAG_AXES.find(a => a.key === k);
			const o = axis && s[k] ? pickableOptions(axis).find(x => x.v === s[k]) : null;
			return o ? o.t : '';
		}).filter(Boolean).join('・');
	}
	/** 編成で得られるスキル（イベントの選択と、絞り込みから決まる既定の選択を効かせる。①のパネルの computed() の元） */
	function rosterSkillResultOf(r) {
		return computeRosterSkills(r, { eventChoices: r.eventChoices, resultPicks: r.resultPicks, acquirePicks: r.acquirePicks, acquireSeen: acquireSeenOf(r), autoChoose: true, isWanted: filterPredicateOf(r) });
	}
	/**
	 * 取得の切り替えの「確認済み」（roster.acquireSeen = 確認した時点の umaId）。**今の umaId と同じときだけ**確認済み（育成ウマ娘を別のキャラクターに変えたら未確認に戻る。保存値は書き換えない）。
	 * 確認済みでない間は、何も選んでいない取得の切り替えのイベントを「！」と「未選択N件」に数える（eventRowAcquireEvents の unseen）。
	 */
	function acquireSeenOf(r) {
		return !!r && typeof r.acquireSeen === 'string' && r.acquireSeen !== '' && r.acquireSeen === r.umaId;
	}
	/**
	 * 本育成で「取得しない」にしたスキル（編成の offSkillIds）。**いま●のスキルに当たるものだけ**が有効
	 * （指す先が無い id〔イベントの選択が変わって●でなくなった・収録データが変わった〕は無視する。**保存値は書き換えない**）。
	 * 触らなければ offSkillIds は無い（読み込み時に補わない）。skillIds は rosterSkillResultOf(r).skillIds（絞り込みなしの●）。
	 */
	function validOffIdsOf(r, skillIds) {
		const stored = (r && Array.isArray(r.offSkillIds)) ? r.offSkillIds : [];
		if (stored.length === 0) return [];
		const sure = new Set(skillIds || []);
		const out = [];
		stored.forEach(id => { if (typeof id === 'string' && sure.has(id) && out.indexOf(id) === -1) out.push(id); });
		return out;
	}

	/**
	 * 金スキルの前段で、編成の●の行にあるもの（visiblePartOf の絞り込みの例外）。takenGoldIds のうち skill-pt.json の rarity が金のものの前段を、
	 * 前段データ（stepUp.prevOf）で根までさかのぼり、sureIds にあるものを集める（間の段が●でなくても、その先はたどる）。前段データが無ければ空
	 */
	function goldPrereqIdsOf(takenGoldIds, sureIds) {
		const out = new Set();
		const su = skillPtData.stepUp, pt = skillPtData.skillPt;
		if (!su || typeof su.prevOf !== 'function' || !(pt instanceof Map)) return out;
		const seen = new Set();
		const walk = (id) => su.prevOf(id).forEach(p => { if (seen.has(p)) return; seen.add(p); if (sureIds.has(p)) out.add(p); walk(p); });
		(takenGoldIds || []).forEach(id => { const row = pt.get(id); if (row && row.rarity === 'gold') walk(id); });
		return out;
	}
	/**
	 * 編成の「表に出す部分」。絞り込みに当たる行とその由来・取得しないスキル・実際に取る●。
	 * **①のパネルの computed() と、②の「本育成編成」（rosterPtInputsOf）が同じ関数を通る**ので、
	 * ①の「X Pt/N種」と②が本育成編成として数える Pt は、絞り込み・取得しないスキル・イベントの選択・状態・ヒントLv・前段の扱いまで同じになる。
	 * res は rosterSkillResultOf(r) の結果。
	 */
	function visiblePartOf(r, res) {
		const wanted = filterPredicateOf(r);
		const offList = validOffIdsOf(r, res.skillIds);
		const off = new Set(offList);
		// 進化の決定。**絞り込みに関係なく**、取得する（●で、取得しないにしていない）スキル全部から求める（元の金スキルの条件は見ない）。
		// 進化させる金スキルは、絞り込みに当たらなくても表に出す（行は進化先の名前で、Pt は元の金スキルのまま数える）。
		// 進化のデータ（skill-evolutions.json と説明文）を読めていなければ null（進化の行が無いのと同じ）
		// 要るスキル（大逃げ）を取得しているかは、①の取得の集合（●で、取得しないでなく、絞り込みに合うもの）で見る。先に絞り込みに合うかを決めてから集合に入るかを見る
		const evoPlan = evolutionPlanOfRoster(r, res.items.filter(it => it.sure && !off.has(it.skillId)).map(it => it.skillId),
			res.items.filter(it => it.sure && !off.has(it.skillId) && (!wanted || wanted(it.skillId))).map(it => it.skillId));
		const evolving = new Set();
		if (evoPlan) Object.keys(evoPlan.choices).forEach(k => { if (evoPlan.choices[k] !== 'none') evolving.add(k); });
		const shownBase = wanted ? (id) => wanted(id) || evolving.has(id) : null;
		// 取得する金スキルの前段の白。①で取得する金スキル（●で、取得しないでなく、表に出るもの。進化させる金を含む）の前段を
		// 前段データでさかのぼり、編成の●の行にあるもの（由来を問わない）は、絞り込みに合わなくても本物の行として表・取得・計算に残す。
		// 由来も全部残るので、ヒントLvは今の決まり（由来ごとの加算・上限）のまま数える。取得しないにした金の前段は残さない
		const prereq = shownBase ? goldPrereqIdsOf(res.items.filter(it => it.sure && !off.has(it.skillId) && shownBase(it.skillId)).map(it => it.skillId),
			new Set(res.items.filter(it => it.sure).map(it => it.skillId))) : null;
		const shown = shownBase ? (id) => shownBase(id) || prereq.has(id) : null;
		const visibleItems = shown ? res.items.filter(it => shown(it.skillId)) : res.items.slice();
		const vis = new Set(visibleItems.map(it => it.skillId));
		const visibleSources = shown ? res.sources.filter(s => vis.has(s.skillId)) : res.sources;
		const takenIds = visibleItems.filter(it => it.sure && !off.has(it.skillId)).map(it => it.skillId);
		// ◎に上げる。取得する○のうち、上の段の◎があるものは、既定で◎として数える（利用者が○に戻したもの〔roster.keepCircleIds〕を除く）。
		// Pt の計算に渡す由来だけ○→◎に差し替える（○の行・種数・取得しないの判定・絞り込み・②へ渡す takenIds は○のまま）。
		// ◎は○を取ったうえで買うので、○は computeRosterPt が「前段として必要」に数え、ヒントLvは根の○のものを援用する（どちらも既存の数え方）
		const keep = new Set(keepCircleIdsOf(r));
		const circleCandidates = new Map();   // ○ → ◎（切り替えを出す行。取得する○のうち、◎があるもの）
		const circleOf = new Map();           // ○ → ◎（◎として数える行。candidates から○に戻したものを除いたもの）
		takenIds.forEach(id => {
			const up = circleUpOf(id);
			if (!up || vis.has(up)) return;   // 上の段がすでに出どころにある行は、二重に数えないよう切り替えの対象にしない
			circleCandidates.set(id, up);
			if (!keep.has(id)) circleOf.set(id, up);
		});
		const pricedSources = circleOf.size === 0 ? visibleSources : visibleSources.map(s => circleOf.has(s.skillId) ? Object.assign({}, s, { skillId: circleOf.get(s.skillId) }) : s);
		return { wanted: wanted, visibleItems: visibleItems, visibleSources: pricedSources, offList: offList, takenIds: takenIds, evoPlan: evoPlan,
			circleCandidates: circleCandidates, circleOf: circleOf };
	}
	/**
	 * ◎として数えている行の Pt。**リストの Pt は「○の分と◎の分の合算」**。計算の結果（computeRosterPt）から、◎の id の項目（items）と
	 * ○の id の前段の項目（prevItems）を引いて足す。割引の考え方は計算のまま（それぞれを独立に割り引いた Pt を足す）なので、行の Pt を全部足すと合計に一致する。
	 * 返り値は { pt, base, hintLevel }。どちらかが Pt 未収録（base が null）・見つからないときは null（その行は◎だけの表示）。
	 * 計算の層（computeRosterPt・computeRosterSkills）は変えない。表示用の値をここで組み立てるだけ。
	 */
	function circleComboOf(pt, baseId, upId) {
		if (!pt || !Array.isArray(pt.items) || !Array.isArray(pt.prevItems)) return null;
		const up = pt.items.find(x => x.skillId === upId);
		const prev = pt.prevItems.find(x => x.skillId === baseId);
		if (!up || !prev || up.pt === null || prev.pt === null) return null;
		return { pt: up.pt + prev.pt, base: up.base + prev.base, hintLevel: up.hintLevel };
	}
	/**
	 * 金スキルの下位の白で、①の表に行が無いもの。**表示用**で、takenIds・合計・種数・②には関わらない。
	 * 取得する（●で取得しないでない）金スキルの、直前の白（前段データの直前だけ）が、表に出ていなくて、計算の「前段として必要」（prevItems）にあるとき、
	 * 金スキルの直下に「└」の行として出す。Pt は prevItems の値そのもの（ヒントLv0・切れ者・勉強家の割引つき。合計にすでに入っている）。
	 * 金の直前が◎で、その下の○も表に無いとき（金←◎←○）は、◎の行1つにして、Pt は◎＋○の合算（circleComboOf と同じ。○は別の行にしない）。
	 * 1つの白が複数の金スキルの直前なら、先に出る金スキルの直下に1回だけ。返り値は Map(金の id → [{ skillId, pt, base, hintLevel, chain }])。
	 * 前段データ・Pt・計算の結果が無ければ空。items は表の行（visibleItems）、offIds は取得しないスキルの id の集合。
	 */
	function derivedPrevRowsOf(items, offIds, ptResult) {
		const out = new Map();
		const su = skillPtData.stepUp, ptIdx = skillPtData.skillPt;
		if (!su || typeof su.prevOf !== 'function' || !(ptIdx instanceof Map) || !ptResult || !Array.isArray(ptResult.prevItems)) return out;
		const tableIds = new Set((items || []).map(it => it.skillId));
		const prevBy = new Map(ptResult.prevItems.map(x => [x.skillId, x]));
		const claimed = new Set();
		(items || []).forEach(it => {
			const row = ptIdx.get(it.skillId);
			if (!it.sure || !row || row.rarity !== 'gold' || (offIds && offIds.has(it.skillId))) return;
			su.prevOf(it.skillId).forEach(p => {
				if (tableIds.has(p) || claimed.has(p) || !prevBy.has(p)) return;
				// 直前の白とその下（表に無く、前段として数えているもの）を、古い順にさかのぼって合算する
				const chain = [], seen = new Set();
				const walk = (id) => { if (seen.has(id)) return; seen.add(id); if (tableIds.has(id) || !prevBy.has(id)) return; chain.push(id); su.prevOf(id).forEach(walk); };
				walk(p);
				const xs = chain.map(id => prevBy.get(id));
				const unpriced = xs.some(x => x.pt === null || x.base === null);
				claimed.add(p);
				if (!out.has(it.skillId)) out.set(it.skillId, []);
				out.get(it.skillId).push({ skillId: p, pt: unpriced ? null : xs.reduce((s, x) => s + x.pt, 0), base: unpriced ? null : xs.reduce((s, x) => s + x.base, 0), hintLevel: prevBy.get(p).hintLevel, chain: chain });
			});
		});
		return out;
	}
	/**
	 * ○の上の段の◎。前段データ（skill-step-up.json）で「白のスキルを前段に持つ白のスキル」を、ちょうど1つ持つ白のスキルの、その上の段。
	 * 区分は skill-pt.json の rarity（スキル名の記号〔○・◎〕では判断しない。ルール1）。無ければ（データ未読込・金スキルの前段など）null
	 */
	function circleUpOf(skillId) {
		const su = skillPtData.stepUp, pt = skillPtData.skillPt;
		if (!su || typeof su.nextOf !== 'function' || !(pt instanceof Map)) return null;
		const isWhite = (id) => { const row = pt.get(id); return !!row && row.rarity === 'white'; };
		if (!isWhite(skillId)) return null;
		const ups = su.nextOf(skillId).filter(isWhite);
		return ups.length === 1 ? ups[0] : null;
	}
	/** ○のまま残す（◎に上げない）スキルの○の id（roster.keepCircleIds）。形が崩れた値・知らない id は読まない（使うところで候補に当てるだけ）。保存値は書き換えない */
	function keepCircleIdsOf(r) {
		const v = (r && Array.isArray(r.keepCircleIds)) ? r.keepCircleIds : [];
		return v.filter((id, i) => typeof id === 'string' && id && v.indexOf(id) === i);
	}
	/** 進化の対応と説明文の両方を読めているか（進化の決定に要る） */
	function evolutionReady() {
		return evolutionState.status === 'ok' && skillDescState.status === 'ok';
	}
	/** 編成の進化の決定（computeEvolutionPlan に編成の保存値を渡す）。進化のデータを読めていなければ null */
	function evolutionPlanOfRoster(r, takenIds, requireTakenIds) {
		if (!evolutionReady()) return null;
		return computeEvolutionPlan({
			umaId: r.umaId, takenIds: takenIds, requireTakenIds: requireTakenIds, filter: resolvedFilterOf(r), race: raceOfRoster(r),
			choices: r.evolutionChoices, bSeen: r.evolutionBSeen
		});
	}

	/* ============================================================
	 * スキル参照ヘルパー（マスター／カスタムを横断）
	 * ============================================================ */
	function findSkill(skillId) {
		const m = masterSkills.find(s => s.id === skillId);
		if (m) return m;
		// 保存済みのカスタムスキル（作る手段は廃止した。C-100）。入っているセット・比較シート・special の照合では
		// 元の名前で出すため、ここでは引き続き引く。検索の一覧には出さない
		// （`taggedSkillPool()` には入れず、`buildSkillTextIndex()` は searchableOnly のときに外す）。
		const c = (ensureUserData().customSkills || []).find(s => s.customId === skillId);
		if (c) return { id: c.customId, name: c.name, tags: c.tags };
		// 追加カタログ（シナリオ因子・拡張スキルなど）。**こちらも浅いコピーで返す**。
		// 項目を手で並べたオブジェクトを組むと、カタログの項目が増えたときにここで落ちる。
		// **空のタグ集合は「万能スキル」の意味になる**ので、未設定と見分けたい呼び出し側は
		// tagsPending を見る（この2つを取り違えないよう、両方を返す）。
		// kind にカテゴリが入るので、呼び出し側は「カタログ由来か」を見分けられる。
		const x = extraCatalog.find(s => s.id === skillId);
		if (x) return Object.assign({}, x, { tags: x.tags || emptyTagSet(), tagsPending: !!x.tagsPending, kind: x.category });
		return null;
	}

	// そのスキルIDが追加カタログのものなら、そのカテゴリ名を返す（違えば空文字）。
	// 行の印など「カタログ由来かどうか」で見せ方を変えたいときに使う。
	function skillCatalogKind(skillId) {
		const x = extraCatalog.find(s => s.id === skillId);
		return x ? x.category : '';
	}

	function getSkillName(skillId) {
		const s = findSkill(skillId);
		return s ? s.name : '（不明なスキル：' + skillId + '）';
	}

	function getSkillTags(skillId) {
		const s = findSkill(skillId);
		return s ? s.tags : emptyTagSet();
	}

	// スキルID配列 → [{ id, name }]（順序はID配列のまま）。
	// 呼び出し元（OCRツール）に「照合対象のスキル名」を渡し、結果をIDへ戻すために使う。
	// このモジュールがOCRの都合を知らずに済むよう、名前とIDの対応だけを返す。
	function getSkillEntries(skillIds) {
		return (skillIds || []).map(id => ({ id: id, name: getSkillName(id) }));
	}

	/* フィルター一致判定。軸間はAND、軸内はOR。
	 *
	 * スキルがその軸に条件を持たない（空配列）場合は、その軸のどの選択肢にも一致する扱い（万能スキル）。
	 * ただし `emptyMeansNone` の軸は、空配列が「該当なし」であって「万能」ではない。
	 *
	 * **`exclusive` の軸（バ場）だけ、軸内が OR ではない。**
	 * 「持っている値が、選んだ値に全部収まっているものだけ通す」＝**許可リスト**。
	 * 芝を選べばダートのタグを持つスキルが落ち、ダートを選べば芝のタグを持つスキルが落ちる。
	 * **その軸のタグを持たないスキルは通る**（どちらでも走れるので、排除する理由が無い）。
	 * `emptyMeansNone` とは別の規則なので、空の扱いを先に済ませてから分岐する。
	 *
	 * **軸のキーをここに書かない。** 性質は `TAG_AXES` の印（`emptyMeansNone` / `exclusive`）が持ち、
	 * この関数は印を読むだけ。軸が増減しても追従する（恒久ルール1の精神）。
	 */
	function matchesFilters(skill, filters, target) {
		return TAG_AXES.every(axis => {
			const selected = filters[axis.key] || [];
			// 目標のレースの距離が付く軸（距離）だけ、判定を分ける
			if (axis.targetDistance) return matchesDistanceAxis(skill, selected, axis, target);
			if (selected.length === 0) return true; // その軸で絞り込みしていない
			const skillValues = (skill.tags && skill.tags[axis.key]) || [];
			if (skillValues.length === 0) return !axis.emptyMeansNone; // 万能スキル（emptyMeansNone の軸では該当なし）
			const wanted = expandMergedValues(axis, selected);   // まとめた値も一緒に当てる
			return axis.exclusive
				? skillValues.every(v => wanted.includes(v))   // 許可リスト（選んでいない値を持つものは落とす）
				: skillValues.some(v => wanted.includes(v));   // 軸内 OR
		});
	}

	/**
	 * 距離の軸の判定。区分のタグに加えて、スキルの `raceDistance`（レースの距離の限定）を見る。
	 *
	 * `target` は `evaluateTargetDistance()` の結果で **state が 'ok' のときだけ渡される**（d が有効なとき）。
	 * エラーのときは呼び出し側が null を渡すので、ここでは「区分だけ」の判定になる（＝ d を使わずに絞る）。
	 *
	 * **d が有効なとき**（区分は d の区分として判定する。区分を選んでいれば d の区分と一致していることは呼び出し側が確かめ済み）:
	 *   1. `scope` が "all"（限定がスキル全体にかかる）… d が限定に当たるときだけ出す
	 *   2. それ以外（限定が無い、または "part"）…
	 *      a. 距離のタグが無い → 出す（万能）
	 *      b. タグに d の区分がある → 出す
	 *      c. 限定が d に当たり、`distanceTagScope` が "part"（タグは追加の効果だけにかかる）→ 出す
	 *      d. どれでもない → 出さない
	 * **d が無く区分だけ選んでいるとき**:
	 *   "all" のスキルは、選んだ区分に実在する距離のどれかが限定に当たれば出す。
	 *   それ以外は、タグが空なら出す／タグに選んだ区分があれば出す。
	 * **どちらも無い** … 絞らない。
	 *
	 * レースの一覧を読めていないときは d が有効になることが無い（'unavailable'）。区分だけのときの "all" は、
	 * 実在する距離が分からないので**タグだけで判定する**（＝タグが無ければ出す）。
	 */
	function matchesDistanceAxis(skill, selected, axis, target) {
		const rd = skill.raceDistance || null;
		const tagValues = (skill.tags && skill.tags[axis.key]) || [];
		if (target && target.state === 'ok') {
			const d = target.distance;
			if (rd && rd.scope === 'all') return raceDistanceMatches(rd, d);
			if (tagValues.length === 0) return true;
			if (tagValues.includes(target.category.key)) return true;
			return !!(rd && rd.distanceTagScope === 'part' && raceDistanceMatches(rd, d));
		}
		if (selected.length === 0) return true;
		if (rd && rd.scope === 'all' && raceDistances) {
			return distancesInCategories(selected).some(d => raceDistanceMatches(rd, d));
		}
		if (tagValues.length === 0) return true;
		return tagValues.some(v => selected.includes(v));
	}

	function tagLabel(axisKey, value) {
		const axis = TAG_AXES.find(a => a.key === axisKey);
		if (!axis) return value;
		const opt = axis.options.find(o => o.v === value);
		if (opt && opt.mergedInto) return tagLabel(axisKey, opt.mergedInto);   // まとめた値はまとめ先の名前で出す
		return opt ? opt.t : value;
	}

	/**
	 * スキルが持つ値を、画面に出す名前の並びにする。まとめた値はまとめ先の名前になり、
	 * **同じ名前は1つだけ**（デバフと掛かり時間を両方持つスキルでも「デバフ」は1回）。
	 * いまこれを使う画面は無い（スキルの行にタグを出す場所が無い）が、出すときはこれを通すこと。
	 */
	function tagLabels(axisKey, values) {
		return [...new Set((values || []).map(v => tagLabel(axisKey, v)))];
	}

	/**
	 * ②因子周回の「分類」の表示の分類。
	 * タグの値をまとめず・読み替えずに置く（まとめた値〔mergedInto〕だけは tagLabel と同じくまとめ先として読む＝掛かり時間はデバフ）:
	 *   パッシブ（1つの分類）→ デバフ（効果タイプにデバフ。1つの分類）→ フェーズ（コース位置も持てば中分類）→ フェーズの無いものはコース位置
	 *   → どちらも無いものは「フェーズ・コース位置の指定なし」→ タグを持たないもの（母集団の外の id）は「その他」。
	 *   フェーズ・コース位置・指定なしの分類は、最後を効果タイプで細分類する。
	 * 複数の値は、選択肢（TAG_AXES）の順に「＋」でつないだ1つの値。並びは組の最初の値の直後（鍵を選択肢の添字の列にし、区切りを「.」、段の区切りを空白にして文字列で比べる）。
	 * 同じフェーズの中は、コース位置の無い細分類（'0'）が先、コース位置の中分類（'1…'）が後。
	 * 返り値: { key（並べる鍵。文字列の大小で並べる）, levels（1行の見出しの各段の名前）, passive }
	 */
	const FACTOR_GROUP_JOIN = '＋';
	function factorGroupOf(tags) {
		if (!tags) return { key: 'Z', levels: ['その他'], passive: false };
		const valsOf = (axisKey) => {
			const axis = TAG_AXES.find(a => a.key === axisKey);
			const opts = axis ? axis.options : [];
			const out = [];
			(Array.isArray(tags[axisKey]) ? tags[axisKey] : []).forEach(v => {
				const o = opts.find(x => x.v === v);
				const w = o && o.mergedInto ? o.mergedInto : v;
				if (out.indexOf(w) === -1) out.push(w);
			});
			const pos = (v) => { const i = opts.findIndex(x => x.v === v); return i === -1 ? 99 : i; };
			return out.map(v => ({ v: v, i: pos(v) })).sort((a, b) => a.i - b.i || (a.v < b.v ? -1 : a.v > b.v ? 1 : 0));
		};
		const labelOf = (axisKey, list) => list.map(x => tagLabel(axisKey, x.v)).join(FACTOR_GROUP_JOIN);
		const orderOf = (list) => list.map(x => String(x.i).padStart(2, '0')).join('.');
		if (Array.isArray(tags.passive) && tags.passive.length > 0) return { key: 'A', levels: ['パッシブ（緑スキル）'], passive: true };
		const e = valsOf('effect');
		if (e.some(x => x.v === 'debuff')) return { key: 'B', levels: ['デバフ'], passive: false };
		const p = valsOf('phase'), c = valsOf('coursePos');
		const eLabel = e.length > 0 ? labelOf('effect', e) : '効果タイプの指定なし';
		const eOrder = e.length > 0 ? orderOf(e) : '99';
		if (p.length > 0) {
			return c.length > 0
				? { key: 'C' + orderOf(p) + ' 1' + orderOf(c) + ' ' + eOrder, levels: [labelOf('phase', p), labelOf('coursePos', c), eLabel], passive: false }
				: { key: 'C' + orderOf(p) + ' 0 ' + eOrder, levels: [labelOf('phase', p), eLabel], passive: false };
		}
		if (c.length > 0) return { key: 'D' + orderOf(c) + ' 0 ' + eOrder, levels: [labelOf('coursePos', c), eLabel], passive: false };
		return { key: 'E 0 ' + eOrder, levels: ['区間・コース位置の指定なし', eLabel], passive: false };
	}

	/**
	 * ②の表示の切り替えのボタン。押すたびに カード一覧 → 表 → 分類 → カード一覧。aria-pressed は使わず、
	 * aria-label と title で今の表示と押したあとの表示を言う。絵は今の表示（タイル／表の線画／見出しつきのリスト）。
	 * カード一覧以外のときの 2px の枠は data-usd-view の値で付ける（CSS）
	 */
	const FACTOR_VIEWS = ['cards', 'table', 'group'];
	const FACTOR_VIEW_NAMES = { cards: 'カード一覧', table: '表', group: '分類' };
	function nextFactorView(v) { const i = FACTOR_VIEWS.indexOf(v); return FACTOR_VIEWS[(i === -1 ? 0 : i + 1) % FACTOR_VIEWS.length]; }
	function factorViewLabel(v) { return '表示：' + FACTOR_VIEW_NAMES[v] + '（押すと ' + FACTOR_VIEW_NAMES[nextFactorView(v)] + '）'; }
	const FACTOR_VIEW_SVG_HEAD = '<svg class="usd-factor-viewsvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false">';
	const FACTOR_VIEW_SVGS = {
		// カード一覧: タイル（2×2 の角丸の四角）
		cards: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
		// 表: 表の線画
		table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 14.75h18M9 4v16"/>',
		// 分類: 見出しつきのリスト（太い短い線＝見出し・細い線＝行。2段）
		group: '<path d="M3 5h8" stroke-width="3" stroke-linecap="round"/><path d="M7 9h14M7 12.5h14" stroke-width="1.6" stroke-linecap="round"/><path d="M3 17h8" stroke-width="3" stroke-linecap="round"/><path d="M7 21h14" stroke-width="1.6" stroke-linecap="round"/>'
	};
	function factorViewBtnHtml(v) {
		const label = factorViewLabel(v);
		return '<button type="button" class="usd-factor-circlebtn usd-factor-viewbtn" data-usd-act="factor-view" data-usd-el="factor-view" data-usd-view="' + v + '"'
			+ ' aria-label="' + label + '" title="' + label + '">' + FACTOR_VIEW_SVG_HEAD + FACTOR_VIEW_SVGS[v] + '</svg></button>';
	}

	/* ============================================================
	 * 一括貼り付けテキストのスキル名マッチング
	 *
	 * スプレッドシートの1列をそのまま貼り付けて、対象スキルセットを
	 * 一気に組み立てるための照合ロジック。
	 *
	 * common.js（OCR側）ではなくこちらに置いている。理由:
	 * - uma-skill-deck.html 単体でもこの機能を使うが、common.js は OCR用の重い
	 *   ファイルで、Deck単体ページには読み込まないという一方向依存を保ちたいため。
	 * - 貼り付けテキストの表記ゆれ（全角/半角、〇と○、末尾の★や数字）は、
	 *   OCR特有の視覚的な誤読（common.js の CHAR_CONFUSION_MAP が扱うもの）とは
	 *   別のドメイン。同じ場所に混ぜると、どちらの調整も相手側への影響を
	 *   気にしながら行うことになる（B節ルール3のレイヤー分離）。
	 * ============================================================ */

	// 表記ゆれの吸収。スキル名そのものは書かない（B節ルール1）。
	// NFKC では統一されない「見た目が同じ記号」だけを対象にする。
	const TEXT_CHAR_VARIANTS = {
		'〇': '○',   // U+3007 漢数字ゼロ。IMEで「まる」と打つとこちらが出やすい
		'◯': '○',   // U+25EF 大きな丸
		'·': '・',   // U+00B7
		'•': '・'    // U+2022
	};

	function normalizeSkillText(input) {
		const src = String(input == null ? '' : input).normalize('NFKC');
		let out = '';
		for (let i = 0; i < src.length; i++) {
			const ch = src[i];
			out += (TEXT_CHAR_VARIANTS[ch] !== undefined) ? TEXT_CHAR_VARIANTS[ch] : ch;
		}
		return out.replace(/[\s\u3000]+/g, ' ').trim();
	}

	// 「◯◯★3」「◯◯(3)」のように、スキル名の後ろに付いた評価表記を落とす。
	// ただしマスターには括弧付きの名前も存在するため、この結果は
	// 「元の表記の代わり」ではなく「もう1つの候補形」として扱うこと。
	function stripSkillTextRank(text) {
		let t = text;
		let prev = null;
		while (prev !== t) {
			prev = t;
			t = t.replace(/\s*[（(\[【][^）)\]】]*[）)\]】]\s*$/, '');
			t = t.replace(/\s*[★☆*＊]+\s*\d*\s*$/, '');
			t = t.replace(/\s*\d+\s*$/, '');
			t = t.trim();
		}
		return t;
	}

	// 1行から照合に使う候補形を作る。先頭が「そのままの表記」。
	function skillTextVariants(rawLine) {
		const base = normalizeSkillText(rawLine);
		const stripped = stripSkillTextRank(base);
		return (stripped && stripped !== base) ? [base, stripped] : [base];
	}

	// 貼り付けテキスト用のレーベンシュタイン距離。
	// common.js にも相当する実装があるが、あちらはOCR照合レイヤーのもの。
	// このモジュールが common.js に依存しないよう、意図的に持ち直している。
	// limit を超えることが確定した時点で打ち切る（439件×行数ぶん回るため）。
	function skillTextDistance(a, b, limit) {
		if (a === b) return 0;
		const la = a.length, lb = b.length;
		if (Math.abs(la - lb) > limit) return limit + 1;
		if (la === 0) return lb;
		if (lb === 0) return la;
		let prev = new Array(lb + 1), cur = new Array(lb + 1);
		for (let j = 0; j <= lb; j++) prev[j] = j;
		for (let i = 1; i <= la; i++) {
			cur[0] = i;
			let rowMin = cur[0];
			const ca = a[i - 1];
			for (let j = 1; j <= lb; j++) {
				const cost = ca === b[j - 1] ? 0 : 1;
				cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
				if (cur[j] < rowMin) rowMin = cur[j];
			}
			if (rowMin > limit) return limit + 1;
			const tmp = prev; prev = cur; cur = tmp;
		}
		return prev[lb];
	}

	// 照合対象のプール（名前で引くための索引）。母集団は「マスター＋保存済みのカスタムスキル＋追加カタログ」。
	// カタログを入れているのは、OCRツールから渡ってきた名前（シナリオ因子など）を解決できるようにするため。
	// 「条件でスキルを検索」の母集団（getFilteredPickerPool）には入れない — カタログのエントリはタグを持たず、
	// 条件検索では「万能スキル」としてどの条件にも当たってしまうため。
	//
	// **`opts.searchableOnly` を渡すと、拡張スキルは検索に出してよいもの（`searchableExtendedIds`）だけになり、
	// カスタムスキルは入らない。** 渡すのは「条件で検索」のモーダルの中のテキストで検索と名前を入れて探すだけ。
	// 「一覧には出ているのに貼り付けでは当たらない」というズレを避けるため、検索の一覧と同じ母集団にする。
	//
	// **既定の呼び方（全件）からはカスタムスキルを外さない** ―― Deck の OCR の受け取り口（`resolveHandoffSkills`）は
	// special が読み取った**名前**を id へ戻すので、外すと、カスタムスキルが入ったセットで読み取った結果を
	// Deck へ渡したときにその行だけ落ちる（C-100）。
	// 収録データの入力ページは `isReferableSkillId()` で外しているので、残しても影響は無い。
	function buildSkillTextIndex(opts) {
		const searchableOnly = !!(opts && opts.searchableOnly);
		// opts.withGold … searchableOnly でも、拡張スキルの金スキル（スキルPt の区分が金）を入れる（ピン止めの検索だけ。選べない行として出す）
		const withGold = !!(opts && opts.withGold);
		// 進化スキルは照合の辞書に入れない（OCR・貼り付けの照合が重くなるため）。findSkill では引ける。
		// 進化スキルの一覧は loadSkillEvolutions が読んだあとに分かる（読めていなければ外せないので、辞書を使う入口は先に待つこと）
		const pool = masterSkills.map(sk => ({ id: sk.id, name: sk.name }))
			.concat(searchableOnly ? [] : (ensureUserData().customSkills || []).map(c => ({ id: c.customId, name: c.name })))
			.concat(extraCatalog.filter(x => (!searchableOnly || isSearchableCatalogEntry(x) || (withGold && outsideIsGold(x.id))) && !isEvolvedSkillId(x.id)).map(x => ({ id: x.id, name: x.name })))
			// 検索（searchableOnly）では、検索に出さないスキルの一覧のものを外す。既定の呼び方（取り込みの照合）では外さない
			.filter(p => !searchableOnly || !searchExcludedIds.has(p.id));
		return pool.map(p => ({ id: p.id, name: p.name, norm: normalizeSkillText(p.name) }));
	}

	/**
	 * 「名前を入れて探す」の絞り込み。
	 *
	 * **`matchPastedSkillText()` とは別の仕組み。流用しない。** あちらは「貼り付けた行を一括で照合する」もので、
	 * 完全一致＋距離1のあいまい照合が入っている。こちらは**人が1文字ずつ打ちながら探す**ための絞り込みで、
	 * 規則が違う:
	 *
	 * - **部分一致だけ。あいまい照合（距離1）は入れない。** 打ち間違えても候補が出てしまうと、
	 *   利用者が**自分の入力ミスに気づく機会を失う**。「打ち間違えたら候補が出ない」ことがこの方式の狙いの一部。
	 * - 照合は**正規化後の文字列どうし**（入力側も `normalizeSkillText` を通す）。
	 * - **`CHAR_CONFUSION_MAP` は通さない**。人が打った文字に誤読の補正を当てると、意図しない変換が起きる
	 *   （`normalizeSkillText` はもともと common.js の読み替えを持っていないので、そのまま使えばよい）。
	 * - 並びは**前方一致を先に、それ以外の部分一致を後に**。同じ組の中では短い名前を先に（入力に近い順）。
	 * - 入力が空なら何も返さない。
	 *
	 * 母集団は `buildSkillTextIndex()`。検索のモーダルからは `searchableOnly` で呼ぶので、「条件でスキルを検索」の一覧と同じ
	 * 顔ぶれになる。
	 * **ただし「条件で検索」と違い、追加済みのものも落とさずに返す**（呼び出し側で「追加済み」と示して選べなくする。
	 * 一覧から消すと利用者が「打ち間違えたのか」と迷うため）。
	 *
	 * 引数（「テキストで検索」の入口だけが渡す。既定の呼び方の結果は変えない）:
	 *   - `opts.limit` … 件数の上限（既定は NAME_FIND_LIMIT。Infinity で全部返す）
	 *   - `opts.foldKana` … 入力と名前の両方で、カタカナをひらがなにそろえてから照合する（foldSkillKana）。
	 *     `normalizeSkillText` 自体には足さない（「リストを貼り付けて追加」の完全一致の照合の結果を変えないため）
	 * hits の各行の `at` は、照合に使った文字列（foldKana のときはそろえたあと）の中で一致した位置。
	 *
	 * @returns {{ query:string, hits:Array<{id,name,norm,at}>, total:number, more:number }}
	 */
	function findSkillsByNameFragment(text, opts) {
		const fold = !!(opts && opts.foldKana);
		const limit = (opts && opts.limit != null) ? opts.limit : NAME_FIND_LIMIT;
		const query = fold ? foldSkillKana(normalizeSkillText(text)) : normalizeSkillText(text);
		if (!query) return { query: '', hits: [], total: 0, more: 0 };
		const starts = [], contains = [];
		buildSkillTextIndex(opts).forEach(p => {
			if (!p.norm) return;
			const at = (fold ? foldSkillKana(p.norm) : p.norm).indexOf(query);
			if (at === 0) starts.push({ id: p.id, name: p.name, norm: p.norm, at: at });
			else if (at > 0) contains.push({ id: p.id, name: p.name, norm: p.norm, at: at });
		});
		// 入力に近い順（前方一致 → 部分一致、短い名前が先）。同じ近さの中は既定の並び
		const byCloseness = (a, b) => (a.norm.length - b.norm.length) || compareGameOrder(a.id, b.id);
		starts.sort(byCloseness);
		contains.sort(byCloseness);
		const all = starts.concat(contains);
		return { query: query, hits: all.slice(0, limit), total: all.length, more: Math.max(0, all.length - limit) };
	}

	/**
	 * カタカナをひらがなにそろえる（「テキストで検索」の照合だけが使う一段。normalizeSkillText のあとに通す）。
	 * 対象はひらがなに対になる字（ァ〜ヶ・ヽヾ）だけ。長音「ー」とヷ〜ヺはそのまま。文字の数は変わらない（一致の位置をそのまま使える）。
	 */
	function foldSkillKana(s) {
		let out = '';
		for (let i = 0; i < s.length; i++) {
			const c = s.charCodeAt(i);
			out += ((c >= 0x30A1 && c <= 0x30F6) || c === 0x30FD || c === 0x30FE) ? String.fromCharCode(c - 0x60) : s[i];
		}
		return out;
	}

	/**
	 * 名前の中で、照合に使った文字列（normalizeSkillText → foldSkillKana）の [at, at+len) に当たる元の文字の範囲を太字にした HTML。
	 * 1文字ずつ正規化して元の位置との対応を持つ（NFKC で文字の数が変わる字があるため）。対応が取れないときは太字なしで名前だけ返す。
	 */
	function boldSkillNameMatch(name, at, len) {
		const chars = Array.from(String(name || ''));
		let norm = '';
		const map = [];
		chars.forEach((ch, idx) => {
			const n = foldSkillKana(Array.from(ch.normalize('NFKC')).map(c => (TEXT_CHAR_VARIANTS[c] !== undefined ? TEXT_CHAR_VARIANTS[c] : c)).join(''));
			for (let k = 0; k < n.length; k++) { norm += n[k]; map.push(idx); }
		});
		const full = foldSkillKana(normalizeSkillText(name));
		if (norm !== full || at < 0 || len <= 0 || at + len > map.length) return esc(name);
		const from = map[at], to = map[at + len - 1];
		return chars.map((c, i) => (i === from ? '<b>' : '') + esc(c) + (i === to ? '</b>' : '')).join('');
	}

	/**
	 * 改行区切りのテキストをスキルIDへ照合する（ツール非依存）。
	 *
	 * 戻り値: { rows, counts }
	 *   rows[i] = {
	 *     raw,                       … 元の行
	 *     norm,                      … 正規化後（そのままの表記）
	 *     kind: 'exact'              … 完全一致。確認不要でそのまま採用してよい
	 *         | 'review'             … 距離1の候補あり。必ず利用者に選ばせる
	 *         | 'none'               … 候補なし
	 *         | 'error',             … 入力として不正（タブを含む等）
	 *     reason,                    … error のときの理由
	 *     matchedId, matchedName,    … exact のとき
	 *     candidates: [{ id, name, distance }]  … review のとき
	 *   }
	 *
	 * 距離1のものを自動採用しないのは、実データに
	 * 「1文字だけ違う別スキル」の組が多数あるため（左右の回り、季節、系統違い等）。
	 */
	function matchPastedSkillText(text, opts) {
		const index = buildSkillTextIndex(opts);
		const rows = [];
		const seenBase = new Set();
		const seenId = new Set();

		String(text == null ? '' : text).split(/\r\n|\r|\n/).forEach(line => {
			if (!line.trim()) return;                                   // 空行はスキップ
			if (line.indexOf('\t') !== -1) {
				rows.push({
					raw: line, norm: '', kind: 'error', candidates: [],
					reason: '複数列が含まれているようです（タブ区切り）。スプレッドシートの1列だけをコピーしてください'
				});
				return;
			}
			const variants = skillTextVariants(line);
			const base = variants[0];
			if (!base) return;                                          // 正規化の結果、空になった行はスキップ
			if (seenBase.has(base)) return;                             // 同じ行の重複は1件にまとめる
			seenBase.add(base);

			// 1) 完全一致（正規化後）。候補提示は不要。
			let exact = null;
			for (let v = 0; v < variants.length && !exact; v++) {
				const want = variants[v];
				exact = index.find(p => p.norm === want) || null;
			}
			if (exact) {
				if (seenId.has(exact.id)) return;                       // 表記違いで同じスキルに当たった行
				seenId.add(exact.id);
				rows.push({ raw: line, norm: base, kind: 'exact', matchedId: exact.id, matchedName: exact.name, candidates: [] });
				return;
			}

			// 2) 距離1の候補。短い名前は完全一致のみ許すのでここでは見ない。
			const hits = {};
			index.forEach(p => {
				if (p.norm.length < DECK_TEXT_MATCH_MIN_LENGTH_FOR_FUZZY) return;
				let best = DECK_TEXT_MATCH_MAX_DISTANCE + 1;
				variants.forEach(v => {
					const d = skillTextDistance(v, p.norm, DECK_TEXT_MATCH_MAX_DISTANCE);
					if (d < best) best = d;
				});
				if (best > 0 && best <= DECK_TEXT_MATCH_MAX_DISTANCE) {
					if (!hits[p.id] || hits[p.id].distance > best) hits[p.id] = { id: p.id, name: p.name, distance: best };
				}
			});
			const candidates = Object.keys(hits).map(k => hits[k])
				.sort((x, y) => (x.distance - y.distance) || x.name.localeCompare(y.name, 'ja'));

			rows.push({ raw: line, norm: base, kind: candidates.length > 0 ? 'review' : 'none', candidates: candidates });
		});

		const counts = { total: rows.length, exact: 0, review: 0, none: 0, error: 0 };
		rows.forEach(r => { counts[r.kind]++; });
		return { rows: rows, counts: counts };
	}

	/* ============================================================
	 * Undo
	 * ============================================================ */
	// 破壊的な操作（削除・全消し・上書き）は確認ダイアログではなく「即実行＋元に戻す」で統一する。
	// 複数回さかのぼれるよう、スタック形式で保持する。
	//
	// ■ エントリの契約（pushUndo に渡すもの。欠けていれば例外にし、黙って積ませない）
	//   apply()     … 復元処理。保存先への書き込みと再描画まで済ませ、復元できたら true を返す。
	//                 復元先は呼び出し時に探し直す。捕まえておいた参照は、保存のたびに
	//                 差し替わるもの（ドラフトの skillIds など）だと保存先に届かない。
	//   probe()     … 復元対象の状態を表す比較可能な文字列。成否の検証に使う。
	//                 復元で変わるものだけを表す（他の操作で変わり得るものを混ぜると、
	//                 正しく戻せても「戻っていない」と判定してしまう）。
	//   doneLabel   … 操作を実行した直後に出すトースト文。
	//   undoneLabel … 元に戻せたときに出すトースト文。
	//   scope       … このエントリが属する画面（'list' / 'editor' / 'sheet'）。
	//   baseline    … 省略可。操作の前に取っておいた probe() の値。操作が途中で中止され得る
	//                 （確認ダイアログを挟む等）ために push を操作の後へ回す場合だけ渡す。
	//   outside     … 省略可。true ＝ 保存データ（userData・下書き）に触らない操作（ページの画像など）。
	//                 別のタブの変更を取り込んでも捨てない（dropStaleUndo）。
	//
	// ■ 守ること
	//   - pushUndo は状態を変更する前に呼ぶ（baseline を渡す場合を除く）。
	//   - スナップショットは snapshot() で独立したコピーにする。元の配列・オブジェクトへの
	//     参照を抱えると、直後のクリア処理（length=0 や splice）でスタックの中身も一緒に消える。
	//   - 対で扱う状態（cells と ocrCells 等）はまとめて1つのエントリに含める。
	//
	// ■ 成功の検証
	//   元に戻すときは probe() を apply() の前後で取り、apply() が true を返し、値が変化し、
	//   かつ積んだ時点の値（baseline）に戻ったときだけ成功とする。それ以外は undoneLabel を
	//   出さず、スタックも消費しない。「何もしていないのに成功したと言う」ことを構造的に起こさないため。
	//
	// ■ 寿命
	//   スタックは scope ごとに持つ。ボタンに出す数は「いまの scope」（setUndoScope で
	//   呼び出し元ページが決める）のエントリ数。画面を閉じた／編集対象を切り替えたときは
	//   dropUndoScope(scope) で捨てる。ページ内メモリのみに保持し localStorage には保存しない
	//   （リロードすれば消える、セッション限定の安全網という位置づけ）。上限は scope ごとに20件。
	let undoStacks = {};
	let undoScope = 'list';
	const undoListeners = [];

	function undoStackFor(scope) {
		if (!undoStacks[scope]) undoStacks[scope] = [];
		return undoStacks[scope];
	}

	// available … 省略可。false のあいだは数えず、戻さない（別のセットの①を直した項目。そのセットを開くと戻せる）
	const undoAvailable = (e) => !e.available || e.available();
	function undoCount() {
		return undoStackFor(undoScope).filter(undoAvailable).length;
	}

	function notifyUndoChanged() {
		const n = undoCount();
		undoListeners.forEach(fn => { try { fn(n); } catch (e) {} });
	}

	// スナップショット用。元のデータへの参照を一切持たない独立したコピーを返す。
	function snapshot(value) {
		if (value === undefined) return undefined;
		if (typeof global.structuredClone === 'function') return global.structuredClone(value);
		return JSON.parse(JSON.stringify(value));
	}

	// probe() 用。オブジェクトのキー順に依存しない文字列にする
	// （復元は「消して足し直す」ことがあり、キーの順序が元と変わり得るため）。
	function stableStringify(v) {
		if (v === undefined) return 'null';
		if (v === null || typeof v !== 'object') return JSON.stringify(v);
		if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
		return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
	}
	function probeOf(value) {
		return stableStringify(value);
	}

	function pushUndo(entry) {
		if (!entry || typeof entry !== 'object') throw new TypeError('pushUndo: エントリはオブジェクトで渡してください');
		const missing = [];
		if (typeof entry.apply !== 'function') missing.push('apply');
		if (typeof entry.probe !== 'function') missing.push('probe');
		if (typeof entry.doneLabel !== 'string' || !entry.doneLabel) missing.push('doneLabel');
		if (typeof entry.undoneLabel !== 'string' || !entry.undoneLabel) missing.push('undoneLabel');
		if (typeof entry.scope !== 'string' || !entry.scope) missing.push('scope');
		if (missing.length > 0) throw new TypeError('pushUndo: エントリに ' + missing.join(' / ') + ' がありません');
		const baseline = typeof entry.baseline === 'string' ? entry.baseline : entry.probe();
		// groupUndo の中で積むものは、1件にまとめるので、ここでは積まず知らせも出さない
		if (undoGroup) { undoGroup.push({ apply: entry.apply, probe: entry.probe, baseline: baseline, scope: entry.scope, available: entry.available }); return; }
		const stack = undoStackFor(entry.scope);
		stack.push({
			apply: entry.apply, probe: entry.probe, baseline: baseline,
			doneLabel: entry.doneLabel, undoneLabel: entry.undoneLabel, scope: entry.scope, outside: entry.outside === true,
			available: entry.available, notice: entry.notice, seq: ++undoSeq
		});
		if (stack.length > UNDO_STACK_LIMIT) stack.shift();
		// entry.quiet … true ならトーストを出さない（元に戻すには積む）
		// entry.notice … ②への追加の知らせ（消えない・×つき）で出す文。無ければ doneLabel をトーストで出す
		if (typeof entry.notice === 'string' && entry.notice) showAddNotice(entry.notice); else if (!entry.quiet) toast(entry.doneLabel);
		notifyUndoChanged();
	}

	let undoSeq = 0;
	/** 次の「元に戻す」で戻る項目の { seq: 積んだ順の番号, text: 知らせの文 }。無ければ null */
	function undoTop() {
		const e = undoStackFor(undoScope).filter(undoAvailable).pop();
		return e ? { seq: e.seq, text: e.notice || e.doneLabel } : null;
	}

	let undoGroup = null;
	/**
	 * run() の中で積むいくつもの操作を、「元に戻す」1回で戻る1件にする。戻すのは積んだ順の逆。
	 * 前提: 各操作の probe は、ほかの操作が書き換える項目を見ない（混ぜると、戻せても「戻っていない」になる）。
	 */
	function groupUndo(doneLabel, undoneLabel, run) {
		const list = [];
		undoGroup = list;
		try { run(); } finally { undoGroup = null; }
		if (!list.length) return false;
		pushUndo({
			scope: list[0].scope, doneLabel: doneLabel, undoneLabel: undoneLabel,
			baseline: list.map(e => e.baseline).join('\n'),
			probe: () => list.map(e => e.probe()).join('\n'),
			apply: () => list.slice().reverse().every(e => e.apply() === true),
			available: () => list.every(undoAvailable)
		});
		return true;
	}

	function performUndo() {
		return undoEntry(undoStackFor(undoScope).filter(undoAvailable).pop());
	}
	const undoBySeq = (seq) => undoStackFor(undoScope).filter(undoAvailable).find(e => e.seq === seq);
	/** 積んだ順の番号（undoTop の seq）の項目だけを戻す。あとに積まれた別の操作には触らない。もう無ければ何もしない */
	function performUndoOf(seq) { return undoEntry(undoBySeq(seq)); }
	/** その番号の項目がまだ積まれているか */
	function hasUndo(seq) { return !!undoBySeq(seq); }

	function undoEntry(entry) {
		if (!entry) return false;
		const stack = undoStackFor(entry.scope);
		let ok = false, before = '', after = '';
		try {
			before = entry.probe();
			ok = entry.apply() === true;
			after = entry.probe();
		} catch (e) {
			ok = false;
			if (global.console) global.console.error('[UmaSkillDeckCore] 元に戻す処理で例外', e);
		}
		if (!ok || after === before || after !== entry.baseline) {
			// 成功を名乗らない。エントリも残す（消費すると「戻したつもり」だけが残る）。
			if (global.console) global.console.warn('[UmaSkillDeckCore] 元に戻せませんでした', {
				scope: entry.scope, applied: ok, changed: after !== before, reachedBaseline: after === entry.baseline
			});
			toast('元に戻せませんでした', 'warn');
			return false;
		}
		stack.splice(stack.indexOf(entry), 1);
		toast(entry.undoneLabel);
		notifyUndoChanged();
		return true;
	}

	// 呼び出し元ページが「いまどの画面か」を告げる。ボタンの数はこの scope のぶんだけ出す。
	function setUndoScope(scope) {
		undoScope = scope || 'list';
		notifyUndoChanged();
	}

	// その画面を閉じた／編集対象を切り替えたときに、その画面のエントリを捨てる。
	function dropUndoScope(scope) {
		undoStacks[scope] = [];
		notifyUndoChanged();
	}

	function clearUndo() {
		undoStacks = {};
		notifyUndoChanged();
	}

	// 保存データが外から変わった: 積んである復元は古い中身を書き戻すので捨てる（別のタブの変更を消さないため）
	function dropStaleUndo() {
		Object.keys(undoStacks).forEach(k => { undoStacks[k] = undoStacks[k].filter(x => x.outside); });
		notifyUndoChanged();
	}

	function onUndoChanged(fn) {
		undoListeners.push(fn);
		fn(undoCount());
	}

	// ページを離れたら捨てる（bfcache から戻ってきても、古い状態を指すものは出さない）。
	if (global.addEventListener) global.addEventListener('pagehide', clearUndo);

	/* ============================================================
	 * スタイル（1回だけ<head>へ注入する）
	 * ============================================================ */
	// 指定の本体は js/uma-skill-deck-styles.js（このファイルより前に読む）。読み忘れたときは、崩れた見た目のまま動かさず、ここで止める
	if (!global.UmaSkillDeckStyles) throw new Error('js/uma-skill-deck-styles.js が読み込まれていません（js/uma-skill-deck-core.js より前に読む）');
	const CORE_STYLES = [].concat(iconStyleLines(), factorMarkerStyleLines(), global.UmaSkillDeckStyles.lines).join('\n');

	let stylesInjected = false;
	function injectStyles() {
		if (stylesInjected) return;
		stylesInjected = true;
		const style = document.createElement('style');
		style.setAttribute('data-usd-styles', '');
		style.textContent = CORE_STYLES;
		document.head.appendChild(style);
	}

	/* ============================================================
	 * スキル選択パネル（モーダル。テンプレート編集・比較シートへのスキル追加で共有）
	 * ============================================================ */
	// モーダルはページに1つだけ生成し、開くたびに状態を作り直す。
	let pickerEl = null;
	// activeAxis は「モーダルを開いている間だけ」覚える。openSkillPicker() で毎回
	// 先頭の軸に戻すので、localStorage には保存しない。
	let picker = { mode: 'filter', checked: new Set(), onAdd: null, excludeIds: [], activeAxis: pickableAxes()[0].key };
	/**
	 * 「条件で検索」で入れたチェック（軸ごとに選んだ値の配列）。
	 *
	 * **`picker` の中ではなく外に持つ**（`pickerHiddenIds` / `pickerAxisPanelOpen` と同じ理由）。
	 * `openPicker()` は `picker` の中身を作り直すので、中に置くと**開き直すたびに白紙へ戻る。**
	 *
	 * **寿命はそのページを開いている間**（`localStorage` には保存しない）。
	 * **どのセットを編集していても同じ条件が残る** ―― 条件は「どんなスキルを探しているか」であって
	 * セットの持ち物ではないので、セットを移っても引き継ぐほうが手数が減る。
	 * 意図して消したいときは「すべて解除」（`filter-clear-all`）。
	 */
	let pickerFilters = {};
	// 「条件で検索」の小窓の「効果「…」以下を除外」。小窓の中だけの状態（保存しない。開き直すと既定のOFF＝全部見える）
	let pickerLowOff = false;
	// 「条件で検索」の「中団・後方」の除外。脚質が逃げのときだけ出る。既定は除外。保存しない（開き直すと除外に戻る）
	let pickerPosOff = true;
	TAG_AXES.forEach(a => { pickerFilters[a.key] = []; });
	/**
	 * 「目標のレースの距離」の入力欄の文字。**寿命は `pickerFilters` と同じ**
	 * （ページを開いている間だけ。スキルセットには保存しない）。評価は `evaluateTargetDistance()` が
	 * そのつど行う（数字でない・レースが無い・区分と合わない、はここには持たない）。
	 */
	let pickerTargetDistanceText = '';
	/**
	 * 一覧から隠すスキル（編成で得られるもの）。
	 *
	 * **`picker.excludeIds` を流用しないこと。** あちらは「一覧から隠す」と
	 * **「XXX種追加済み」の件数**（`updatePickerCommitState()` が `length` をそのまま出す）を
	 * 兼ねているので、編成由来のIDを混ぜると件数が壊れる。こちらは表示にだけ効かせ、
	 * 件数には一切使わない。モーダルを開き直しても残るよう、picker とは別に持つ。
	 */
	let pickerHiddenIds = [];
	/**
	 * `pickerHiddenIds` のうち、**本育成編成で「取得しない」にしているスキル**（理由の文言が違う）。
	 * `pickerHiddenIds`（選べなくする全部＝本育成で得るもの＋不要にしているもの）の部分集合で、行ごとの理由の出し分けと、
	 * 「本育成編成のため選べない M件」の内訳にだけ使う。
	 */
	let pickerOffIds = [];
	/**
	 * いま編集しているセットのレース条件（special の②だけ。無ければ null）。追加の一覧では、レース条件に合わないスキルを
	 * 本育成の除外と同じ作り（グレーアウト・チェック不可・理由つき）で残し、貼り付け・画像の取り込みでは追加しない。
	 * `pickerHiddenIds` と同じく `applyRosterHidden()` が入れる。
	 */
	let pickerRace = null;
	/**
	 * いま編集しているセットの①の絞り込み（距離・脚質・バ場。special の②だけ。無ければ null）。
	 * { sel: resolvedFilterOf(編成), target: raceLockedTargetOf(レース) } ＝ ①の述語 filterPredicateOf と同じ材料。
	 * **「条件で検索」の一覧だけ**で、合わないスキルをグレーアウト・チェック不可・理由つきで残す（テキストで検索・スクショで追加・緑スキルには効かせない）。
	 * `pickerRace` と同じく `applyRosterHidden()` が入れる。
	 */
	let pickerRosterFilter = null;
	/**
	 * 選択肢パネルを開いているか。**選択中のタブをもう一度押すと閉じる。**
	 * **閉じるのは表示だけ** ―― `pickerFilters` には触らないので、絞り込みの結果は変わらない。
	 *
	 * **`picker` の中ではなく外に持つ**（`pickerHiddenIds` と同じ理由）。`openPicker()` は
	 * `picker` の中身を作り直すので、中に置くと開き直すたびに開いた状態へ戻ってしまう。
	 * 寿命は**そのページを開いている間**（`localStorage` には保存しない）。
	 */
	let pickerAxisPanelOpen = true;
	// 一括貼り付けの照合結果。各行に chosenId（採用したスキルID）を後から書き込む。
	let pasteRows = [];
	// 貼り付け／画像から読み取る の報告に対する呼び出し元からの口。いまは onShowPanel(row) だけ
	// ＝**サブ画面の中の画像を押したときに原寸で見せる**ための任意の口
	// （渡さなければ画像は押せないだけで、表示そのものは core が行う）。
	let pasteOptions = {};
	// 「名前を入れて探す」のサブ画面の状態。
	//   row    … 開いている行の pasteRows の添字。-1 は閉じている
	//   scroll … 開く直前の報告のスクロール位置（戻ったときに同じ場所へ返すため。display:none で失われる）
	//   composing / timer … 日本語入力の変換中かどうかと、絞り込みの遅延
	let pasteName = { row: -1, scroll: 0, composing: false, timer: null };

	// スキルを足す入口（PICKER_MODES）は、どれも同じモーダルの中身を差し替えて出す。
	// 「今どれをやるか」は最初に決まっているので、入口を呼び出し元の画面へ出し、モーダルは選ばれた1つだけを出す。
	// フッターの確定ボタンの見出し。押した実績があるときは
	// 「（XXX種追加済み）」を後ろに足すので、文字列はここ1か所に置く。
	const PICKER_COMMIT_LABEL = 'チェックしたスキルを追加';
	// 「本育成スキルを除外する」を押している間、編成で得られる●のスキルを追加の一覧で選べなくするときの理由の文言。
	// **一覧から消さず、出したうえで選べなくして、理由を添える**。
	// 「条件で検索」「緑スキルを追加」「名前を入れて探す」の3か所が同じ文言を使うので、ここ1か所に置く。
	const PICKER_EXCLUDED_REASON = '本育成で得るため選べません';   // 「除外」の語を使わない
	// 本育成編成で「取得しない」にしているスキル（利用者が明示的に不要と判断したスキルを、因子周回で再び選べるのは不自然なため）
	const PICKER_OFF_REASON = '本育成編成で不要にしているため選べません';
	// セットのレース条件に合わないスキル
	const PICKER_RACE_REASON = 'レース条件に合わないため選べない';
	// 選べない行の短い表記（「緑スキルを追加」「条件で検索」「テキストで検索」の一覧）。不要にしているもの（PICKER_OFF_REASON）は「本育成で不要」（ピン止めの表記と同じ）。
	// 「名前を入れて探す」は上の文言のまま
	const PICKER_PASSIVE_SHORT_REASONS = {};
	PICKER_PASSIVE_SHORT_REASONS[PICKER_EXCLUDED_REASON] = '本育成で取得';
	PICKER_PASSIVE_SHORT_REASONS[PICKER_RACE_REASON] = 'レース条件不一致';
	PICKER_PASSIVE_SHORT_REASONS[PICKER_OFF_REASON] = '本育成で不要';
	/** 選べない行の右に出す短い表記（「緑スキルを追加」「条件で検索」「テキストで検索」の一覧） */
	function pickerShortReasonOf(skillId) {
		const r = pickerBlockReasonOf(skillId) || PICKER_EXCLUDED_REASON;
		return PICKER_PASSIVE_SHORT_REASONS[r] || r;
	}
	/** そのスキルを選べなくしている理由（選べるなら空）。不要にしているものは、本育成で得るものとは別の理由。理由が重なるときは本育成の理由を先に出す */
	function pickerBlockReasonOf(skillId) {
		if (pickerHiddenIds.indexOf(skillId) === -1) return isPickerRaceBlocked(skillId) ? PICKER_RACE_REASON : '';
		return pickerOffIds.indexOf(skillId) !== -1 ? PICKER_OFF_REASON : PICKER_EXCLUDED_REASON;
	}
	/** セットのレース条件に合わないか（レースが「指定なし」なら常に false） */
	function isPickerRaceBlocked(skillId) {
		if (!pickerRace) return false;
		const s = findSkill(skillId);
		return !!s && raceBlocksSkill(s, pickerRace);
	}
	/**
	 * ①の絞り込みに合わないとき、合わない軸（理由に名前を出す軸）。合う・絞り込んでいない・スキルが無いときは null。
	 * 合うかどうかは①の述語（filterPredicateOf）と同じ matchesFilters に同じ材料を渡して決める。理由の軸は、①の軸の並び（距離 → 脚質 → バ場）で最初に合わないもの。
	 * レースで距離が決まっている（target がある）ときは、距離の軸がどの軸の判定にも効くので、先に距離だけで見る。
	 */
	function pickerFilterBlockAxisOf(skillId) {
		const f = pickerRosterFilter;
		if (!f) return null;
		const s = findSkill(skillId);
		const keys = ROSTER_FILTER_AXIS_KEYS.filter(k => f.sel[k]);
		if (!s || keys.length === 0) return null;
		const one = (k) => { const o = {}; o[k] = [f.sel[k]]; return o; };
		const all = {};
		keys.forEach(k => { all[k] = [f.sel[k]]; });
		if (matchesFilters(s, all, f.target)) return null;
		if (f.target && !matchesFilters(s, {}, f.target)) return TAG_AXES.find(a => a.targetDistance) || null;
		const k = keys.find(x => !matchesFilters(s, one(x), f.target)) || keys[0];
		return TAG_AXES.find(a => a.key === k) || null;
	}
	/** 追加の一覧で選べないか（本育成編成のため・レース条件に合わないため） */
	function isPickerBlocked(skillId) {
		return isPickerExcluded(skillId) || isPickerRaceBlocked(skillId);
	}
	/** チェックを入れられないか。isPickerBlocked に、「条件で検索」だけ①の絞り込みに合わないものを足す（テキストで検索・スクショで追加には足さない） */
	function isPickerCheckBlocked(skillId) {
		return isPickerBlocked(skillId) || (picker.mode === 'filter' && !!pickerFilterBlockAxisOf(skillId));
	}

	// ②への追加の知らせに出す、追加元の名前。入口のボタンの文字と同じ（緑スキルは1件ずつ足して知らせを出さないので無い）。
	// 貼り付けの照合の識別子は paste、「テキストで検索」の識別子は search
	const PICKER_NOTICE_LABELS = { filter: '条件で検索', search: 'テキストで検索', paste: 'リストを貼り付けて追加', ocr: 'スクショで追加' };
	// オススメサポの「除外中」の行の左のアイコンの読み上げ名・title と、そこから開く小窓の題
	const PIN_SEARCH_LABEL = 'ピン止めするスキルを探す';
	const PICKER_MODES = {
		// 軸ごとの読み方は、**その軸のパネルの注記**が言う（renderPickerFilterAxes の hint）。
		filter: { title: '条件で検索', commit: true },
		paste: { title: 'リストを貼り付けて追加', commit: true },
		/* **スキル名の一部を打って探す「テキストで検索」。**
		 * 候補を押すと小窓の中の「追加候補」の欄に並び（まだ②には入らない）、下の帯の「追加（N種）」でまとめて足す＝ commit: true。
		 * 欄の中身は picker.checked（Set は入れた順を保つ）をそのまま使うので、まとめて足す処理・Undo の積み方・追加の知らせは
		 * 「条件で検索」の「チェックしたスキルを追加」と同じ addCheckedSkills を通る。押したら小窓を閉じる。
		 * 閉じると欄は捨てる（openPicker が picker.checked を空に戻す）。中身は renderSearchResults／renderSearchTray */
		search: { title: 'テキストで検索', commit: true },
		/* **オススメサポの「除外中」の行の左のアイコンから開く、ピン止めするスキルを探す小窓。**
		 * 「テキストで検索」の部品（入力欄・件数・候補の一覧）をそのまま使い、追加候補の欄と「追加（N種）」は出さない＝ commit: false。
		 * 候補は白スキルと金スキル（findSkillsByNameFragment の withGold）。選べる行を押すとすぐピン止めして閉じる（1つずつ）。
		 * 選べるかと理由は呼び出し側（picker.onAdd.reasonOf）が決める。押したときの処理は picker.onAdd.pin。オススメサポの小窓の上に重ねる */
		pin: { title: PIN_SEARCH_LABEL, commit: false },
		// スキルセットOCR。外で照合を済ませた行（ID付きの候補一覧）を受け取って、
		// 「リストを貼り付けて追加」と同じ報告（候補チップ・取り消し・確定）を出す。貼り付け欄と照合ボタンは出さない。
		// 照合は common.js 側（CHAR_CONFUSION_MAP が効く経路）で行い、ここは見せるだけ。
		ocr: { title: '画像から読み取る', commit: true },
		/* **パッシブ（ゲーム内の緑スキル）を名前で選ぶ入口。**
		 * `poolExcluded` の軸に値を持つものは「条件で検索」の母集団から外れているので、ここがその受け皿。
		 *
		 * **`commit: false`＝フッターの確定ボタンを出さない。** チェックした瞬間にセットへ入り、
		 * 外した瞬間に抜ける。理由は2つ ――
		 *   (1) 一覧が「いま入っているか」をそのまま映すので、確定という段が入ると
		 *       「チェックは付いているがまだ入っていない」状態が生まれて読めなくなる。
		 *   (2) 外す操作は確定ボタンでは表せない（あちらは足すことしかできない）。
		 * **Undo には積まない**（1件ずつの操作で、押し直せば戻るため）。 */
		passive: { title: '緑スキルを追加', commit: false }
	};

	function pickerMarkup() {
		return '' +
			// usd-picker-panel / -head / -body と data-usd-mode（openPicker が入れる）は、「条件で検索」「テキストで検索」の組み方の目印
			'<div class="usd-modal-panel usd-picker-panel" data-usd-el="picker-panel">' +
				'<div class="usd-picker-head flex items-center justify-between p-4 border-b border-slate-200" style="flex-shrink:0;">' +
					'<p class="text-sm font-semibold text-slate-700" data-usd-el="picker-title">条件で検索</p>' +
					// 題名の右に①の絞り込みの値（例「中距離・先行・芝」。表示だけ。「条件で検索」で①の絞り込みがあるときだけ。syncPickerRosterSel）
					'<span class="usd-head-filter usd-picker-headfilter" data-usd-el="picker-roster-filter" hidden></span>' +
					'<button type="button" class="usd-icon-btn uma-icon-btn" data-usd-act="picker-close" aria-label="閉じる"><i data-lucide="x" class="w-4 h-4"></i></button>' +
				'</div>' +
				// ヘッダー／スクロール領域／フッターの3段。真ん中だけが伸び縮みするので、
				// 一覧をいくら下までスクロールしても追加ボタンが視界から消えない。
				// min-height:0 が無いと、flex の子は中身の高さより小さくなれず溢れる。
				'<div class="usd-picker-body p-4" data-usd-el="picker-body" style="overflow:auto;min-height:0;">' +
					// ---- 条件でスキルを検索 ----
					'<div class="usd-mode" data-usd-el="mode-filter">' +
						// 8軸フィルター。中身（タブ＋共通パネル）は renderPickerFilterAxes() が
						// ensurePicker() のときに1回だけ組み立てる。
						'<div data-usd-el="filter-axes"></div>' +
						'<div class="flex items-center justify-between flex-wrap gap-x-2 mb-1">' +
							'<div class="usd-selrow">' +
							'<label class="flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap">' +
								'<input type="checkbox" data-usd-act="picker-select-all"/> 全て選択' +
							'</label>' +
							// 低効果の除外（既定OFF）。段階の名前は renderPickerExcludes が入れる。押す場所は 28px（基準は 24 以上）
							'<label class="usd-lowtoggle text-xs text-slate-600" data-usd-el="low-toggle" hidden>' +
								'<input type="checkbox" data-usd-act="picker-low-effect"/>' +
								'<span><span data-usd-el="low-name"></span>以下除外</span>' +
							'</label>' +
							// 脚質が逃げのときだけ出る。既定は除外（チェックあり）
							'<label class="usd-lowtoggle text-xs text-slate-600" data-usd-el="pos-toggle" hidden>' +
								'<input type="checkbox" data-usd-act="picker-position"/>' +
								'<span>' + POSITION_EXCLUDE_LABEL + '除外</span>' +
							'</label>' +
							'</div>' +
							// N は追加できるスキルの数
							'<p class="text-xs text-slate-500 whitespace-nowrap"><span data-usd-el="result-count">0種</span></p>' +
						'</div>' +
						// 高さは .usd-results（CORE_STYLES）。**インラインの style で書かない** ――
						// 選択肢パネルを畳んだぶんをここへ足すのに、CSS 変数で足し算する必要があるため。
						// .usd-filter-list は、選べない行の取り消し線と薄さ（緑スキルの一覧と同じ表し方）の目印
						'<div class="usd-results usd-filter-list" data-usd-el="results"></div>' +
					'</div>' +
					// ---- リストを貼り付けて追加 ----
					// 枠も見出しも説明文も持たせない。何を貼ればよいかはプレースホルダー1行で足りる
					// （表記ゆれの読み替えやタブ入りの行のエラーは、照合したあとに結果として出る）。
					// 「画像から読み取る」（ocr モード）も同じ枠を使う。貼り付け欄と照合ボタン（paste-input-wrap）を隠し、
					// 代わりに読み取りの要約（paste-summary）を先頭に1行出す。報告（paste-report）の作りは共通。
					'<div class="usd-mode" data-usd-el="mode-paste" hidden>' +
						// 要約（文面は formatRowsSummary。複数行）
						'<p class="usd-ocr-summary mb-2" data-usd-el="paste-summary" hidden></p>' +
						'<div data-usd-el="paste-input-wrap">' +
						'<textarea class="usd-input uma-input" rows="5" style="font-family:var(--uma-font-mono);resize:vertical;" data-usd-el="paste-input" placeholder="1行に1つずつスキル名を貼り付けるか、スプレッドシートの1列をそのまま貼り付け"></textarea>' +
						'<div class="flex flex-wrap gap-2 mt-2">' +
							'<button type="button" class="uma-btn uma-btn--primary" data-usd-act="paste-run">貼り付けたテキストを照合</button>' +
							'<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="paste-clear">リセット</button>' +
						'</div>' +
						'</div>' +
						'<div data-usd-el="paste-report" class="mt-3"></div>' +
						// 「名前を入れて探す」のサブ画面。要確認の行から開く。
						// 報告と入れ替えで出すので、狭い画面でもキーボードの上に入力欄と候補一覧が収まる。
						// 中身は renderPasteNamePanel() が組み立てる。画像は row.panelImage があるときだけ。
						'<div data-usd-el="paste-name" hidden></div>' +
					'</div>' +
					// ---- テキストで検索 ----
					// 上から 入力欄（右に入力を消す「×」）→ 件数「候補（N件）」→ 候補の一覧（中だけスクロール）→ 追加候補の欄（下の帯のすぐ上）。
					// 読み上げ（入力欄が combobox・一覧が listbox・↑↓で移った行は aria-activedescendant）
					'<div class="usd-mode usd-tsearch" data-usd-el="mode-search" hidden>' +
						'<div class="usd-tsearch-field">' +
							'<input type="text" class="uma-input usd-tsearch-input" data-usd-el="search-input" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="usd-tsearch-list" autocomplete="off" enterkeyhint="search" placeholder="スキル名の一部（例: 真髄）" aria-label="スキル名で検索">' +
							'<button type="button" class="usd-tsearch-clear" data-usd-el="search-clear" data-usd-act="search-clear" aria-label="入力を消す" hidden>×</button>' +
						'</div>' +
						'<p class="usd-tsearch-count" data-usd-el="search-count" aria-live="polite"></p>' +
						'<div class="usd-results usd-tsearch-list" id="usd-tsearch-list" data-usd-el="search-results" role="listbox" aria-label="候補" hidden></div>' +
						'<div class="usd-tsearch-tray" data-usd-el="search-tray"><div class="usd-tsearch-tray-in" data-usd-el="search-tray-in" role="list" aria-label="追加候補"></div></div>' +
					'</div>' +
					// ---- 緑スキルを追加 ----
					// 絞り込みの軸は持たない。**パッシブは「発動条件」を持たないスキル**なので、
					// 軸で絞る意味が無く、名前で探すしかない（だから母集団からも外してある）。
					// 一覧の箱は「条件で検索」と同じ .usd-results（件数で高さが動かない・0件は中央）。
					// 高さだけ .usd-results--tall で上書きする（上に選択肢パネルが無いぶん広く取れる）。
					'<div class="usd-mode" data-usd-el="mode-passive" hidden>' +
						// .usd-passive-list は、この一覧だけに効かせる見た目（チェックボックスの色・選べない行の取り消し線と薄さ）の目印
						'<div class="usd-results usd-results--tall usd-passive-list" data-usd-el="passive-results"></div>' +
					'</div>' +
				'</div>' +
				// 追加ボタンはスクロール領域の外（フッター）に置く（一覧の下に流すと、下まで見にいったときに画面外へ出る）。
				// 「いま何種足すのか」をボタンの脇に出し、0種のときは押しても何も起きないので止める。
				'<div class="usd-modal-foot" data-usd-el="picker-footer">' +
					'<p class="usd-foot-count" data-usd-el="picker-checked-count">0種選択</p>' +
					'<button type="button" class="uma-btn uma-btn--primary usd-foot-commit" data-usd-el="picker-commit" data-usd-act="picker-add" disabled>' + PICKER_COMMIT_LABEL + '</button>' +
				'</div>' +
			'</div>';
	}

	function ensurePicker() {
		if (pickerEl) return pickerEl;
		injectStyles();
		pickerEl = document.createElement('div');
		pickerEl.className = 'usd-modal';
		pickerEl.hidden = true;
		pickerEl.innerHTML = pickerMarkup();
		document.body.appendChild(pickerEl);

		// Esc。**「名前を入れて探す」を開いている間だけ**受け、サブ画面を閉じて一覧へ戻す
		// （モーダル全体は閉じない＝読み取った結果を消さない）。
		// 一覧の状態では何もしない（ピッカーはもともと Esc で閉じない作りで、そこは変えない）。
		// 手前に別の層（撮影ガイド・画像の拡大など）が開いているときは、そちらが先に処理して
		// preventDefault() を立てるので譲る。こちらも処理したら立てる（二重に閉じないため）。
		document.addEventListener('keydown', (e) => {
			if (e.key !== 'Escape' || e.defaultPrevented) return;
			// ピン止めするスキルを探す小窓（オススメサポの上に重ねる）は Esc で閉じる（下のオススメサポは閉じない。オススメサポの側も、この小窓が開いている間は譲る）
			if (pickerEl && !pickerEl.hidden && picker.mode === 'pin') { closePicker(); e.preventDefault(); return; }
			if (!pickerEl || pickerEl.hidden || pasteName.row < 0) return;
			closePasteNameFinder();
			e.preventDefault();
		});

		pickerEl.addEventListener('click', (e) => {
			// 背景（パネル外）のクリック。**「名前を入れて探す」を開いている間は一覧へ戻るだけ**にする
			// （ここでモーダルごと閉じると読み取った結果が全部消える）。
			if (e.target === pickerEl) {
				if (pasteName.row >= 0) closePasteNameFinder(); else closePicker();
				return;
			}
			const btn = e.target.closest('[data-usd-act]');
			if (!btn || !pickerEl.contains(btn)) return;
			const act = btn.dataset.usdAct;
			if (act === 'picker-close') closePicker();
			else if (act === 'filter-tab') onPickerAxisTabClick(btn.dataset.usdAxis);
			// 「絞り込み中」から飛ぶときは、どのタブへ移ったかが分かるようフォーカスも移す。
			// **閉じていたら開く** ―― 見にいくために押しているので、閉じたままでは用を成さない。
			else if (act === 'filter-jump') { selectPickerAxisTab(btn.dataset.usdAxis, true); setPickerAxisPanelOpen(true); }
			else if (act === 'filter-clear-axis') clearPickerAxisFilter(btn.dataset.usdAxis);
			else if (act === 'filter-clear-all') clearAllPickerFilters();
			// 「▼ ほか N件」。1段ぶん下へ送る
			else if (act === 'opts-more') scrollOptionsByRow(btn.dataset.usdAxis);
			// テキストで検索は、まとめて足したら小窓を閉じる（足す処理・Undo・知らせは「条件で検索」と同じ）
			else if (act === 'picker-add') { const closeAfter = picker.mode === 'search' && picker.checked.size > 0; addCheckedSkills(); if (closeAfter) closePicker(); }
			else if (act === 'search-pick') { if (picker.mode === 'pin') pinSearchSkill(btn.dataset.skillId); else enqueueSearchSkill(btn.dataset.skillId); }
			else if (act === 'search-remove') dequeueSearchSkill(btn.dataset.skillId, btn);
			else if (act === 'search-clear') { const inp = q(pickerEl, 'search-input'); inp.value = ''; searchUi.active = -1; renderSearchResults(); focusNoScroll(inp); }
			else if (act === 'paste-run') runPasteMatch();
			else if (act === 'paste-clear') clearPaste();
			else if (act === 'paste-pick') choosePasteCandidate(Number(btn.dataset.row), btn.dataset.skillId);
			else if (act === 'paste-find') openPasteNameFinder(Number(btn.dataset.row));
			else if (act === 'name-back') closePasteNameFinder();
			else if (act === 'name-pick') pickPasteNameResult(btn.dataset.skillId);
			else if (act === 'name-zoom') zoomPasteNameImage();
			else if (act === 'paste-skip') skipPasteRow(Number(btn.dataset.row));
		});
		pickerEl.addEventListener('change', (e) => {
			const el = e.target;
			if (el.dataset.usdAct === 'picker-select-all') { togglePickerSelectAll(el.checked); return; }
			if (el.dataset.usdAct === 'picker-low-effect') { togglePickerLowEffect(el.checked); return; }
			if (el.dataset.usdAct === 'picker-position') { togglePickerPosition(el.checked); return; }
			if (el.dataset.usdEl === 'filter-check') { onPickerFilterChange(el); return; }
			if (el.dataset.usdEl === 'skill-check') { onPickerCheck(el.value, el.checked); return; }
			// 緑スキルは確定ボタンを通さず、押したその場で受け皿へ流す
			if (el.dataset.usdEl === 'passive-check') { onPassiveCheck(el.value, el.checked); return; }
		});
		// 目標のレースの距離。1文字ごとに評価して絞り直す（確定の操作は無い）
		pickerEl.addEventListener('input', (e) => {
			const el = e.target;
			if (el && el.dataset && el.dataset.usdEl === 'target-distance') onTargetDistanceInput(el);
			// テキストで検索: 文字を入れるたびに候補を出す。日本語の変換中も変換前の文字で出す（isComposing でも止めない）
			if (el && el.dataset && el.dataset.usdEl === 'search-input') { searchUi.active = -1; renderSearchResults(); }
		});
		// テキストで検索: ↑↓は押せる行だけを移り（端で反対側へ回る）、Enter で追加候補の欄に入れる。変換中の Enter（isComposing・keyCode 229）では入れない
		q(pickerEl, 'search-input').addEventListener('keydown', onSearchKeydown);
		// 候補を押しても入力欄のフォーカスを外さない（続けて打つ・↑↓を使える。スマホはキーボードが閉じない）
		q(pickerEl, 'search-results').addEventListener('mousedown', (e) => {
			if (global.document.activeElement === q(pickerEl, 'search-input')) e.preventDefault();
		});
		// 軸は実行中に増減しないので、タブとパネルは1回だけ組み立てて使い回す。
		// 開き直すたびの初期化は resetPickerFilterUi() が担う。
		renderPickerFilterAxes();
		return pickerEl;
	}

	function q(root, name) {
		return root.querySelector('[data-usd-el="' + name + '"]');
	}
	/* ------------------------------------------------------------
	 * 8軸フィルター（タブ切り替え）
	 *
	 * 組み立ては ensurePicker() で1回だけ行い、以降は属性とクラスの付け外しで
	 * 更新する。checkbox を触るたび innerHTML を作り直すと、タブのフォーカスが毎回吹き飛ぶため。
	 * ------------------------------------------------------------ */

	// 軸名は TAG_AXES の label をそのまま出す

	function renderPickerFilterAxes() {
		const el = q(pickerEl, 'filter-axes');

		// **隠す軸（hiddenAxis）はタブにもパネルにも出さない**。
		const tabs = pickableAxes().map(axis => {
			const isActive = axis.key === picker.activeAxis;
			return '' +
			// aria-expanded は「このタブのパネルが出ているか」（role="tab" が取れる状態）。
			// 選択中のタブをもう一度押すと畳めるので、選ばれているかどうかとは別に要る。
			'<button type="button" role="tab" class="usd-tab" id="usd-tab-' + axis.key + '"' +
				' aria-controls="usd-panel-' + axis.key + '" aria-selected="' + isActive + '"' +
				' aria-expanded="' + (isActive && pickerAxisPanelOpen) + '"' +
				' tabindex="' + (isActive ? 0 : -1) + '" data-usd-act="filter-tab" data-usd-axis="' + axis.key + '">' +
				'<span class="usd-tab-main">' + esc(axis.label) + '</span>' +
				'<span class="usd-tab-count" data-usd-el="axis-count" data-usd-axis="' + axis.key + '" hidden></span>' +
			'</button>';
		}).join('');

		const panels = pickableAxes().map(axis => {
			const isActive = axis.key === picker.activeAxis;
			// 見た目だけチップにする。中身は本物の checkbox。
			// 出すのは利用者が選ぶ値だけ（pickableOptions）。
			const opts = pickableOptions(axis).map(o =>
				'<label class="usd-opt">' +
					'<input type="checkbox" data-usd-el="filter-check" data-axis="' + axis.key + '" data-value="' + esc(o.v) + '"/>' +
					'<span>' + esc(o.t) + '</span>' +
				'</label>'
			).join('');
			/* 軸の注記。**軸内の読み方が軸ごとに違う**ので、その軸の規則をその場で言う。
			 * モーダルの見出しは軸間だけ、軸内の話はここ。 */
			// **軸の名前をここに書かない**（恒久ルール1）。印だけを見て文を選ぶので、
			// 同じ印の軸が増えても、この関数は書き換えずに済む。
			const hint = axisRuleHint(axis);
			return '' +
			'<section role="tabpanel" class="usd-tabpanel' + (isActive ? ' is-active' : '') + '"' +
				' id="usd-panel-' + axis.key + '" aria-labelledby="usd-tab-' + axis.key + '"' +
				' data-usd-axis="' + axis.key + '" tabindex="0">' +
				// 軸名はパネルの中に出さない。**タブで選んだ軸が開いている**ので、そこで名乗る必要がない。
				// 「どれかに一致」の説明は残す ―― こちらは軸名ではなく**選択肢の読み方**で、初見では分からない。
				'<div class="usd-axis-head">' +
					'<p class="usd-axis-hint">' + hint + '</p>' +
					'<button type="button" class="usd-link-btn" data-usd-act="filter-clear-axis" data-usd-axis="' + axis.key + '">解除</button>' +
				'</div>' +
				'<div class="usd-opts-wrap">' +
					'<div class="usd-opts" data-usd-el="axis-options">' + opts + '</div>' +
				'</div>' +
				// 続きがあることの合図。**箱の外**に置くので、選択肢に重ならない。
				// 中身（件数）は updateOptionsMore() が入れる。3段に収まる軸では
				// data-more="none" が付いて見えなくなる。
				'<div class="usd-opts-more" data-usd-el="opts-more" data-usd-axis="' + axis.key + '" data-more="none">' +
					'<button type="button" class="usd-opts-more-btn" data-usd-act="opts-more" data-usd-axis="' + axis.key + '"></button>' +
				'</div>' +
				/* 目標のレースの距離。**この印が付く軸（距離）のパネルにだけ**入力欄を出す。
				 * 数字を自由に入れる形（`type="text"` ＋ `inputmode="numeric"`。`number` はホイールで値が動き「e」も通るので使わない）。
				 * エラーの文は入力欄の下（`role="alert"`）。使えないとき（レースの一覧を読めていない）は無効にして同じ場所で知らせる。
				 * 有効・無効とエラーの文は `refreshPickerFilterUi()` が入れる（開き直すたびに揃える）。 */
				(axis.targetDistance ? '' +
				'<div class="usd-target-distance" data-usd-el="target-distance-box" data-usd-axis="' + axis.key + '">' +
					'<label class="usd-target-distance-label" for="usd-target-distance-input">目標のレースの距離</label>' +
					'<span class="usd-target-distance-field">' +
						'<input class="uma-input usd-target-distance-input" type="text" inputmode="numeric" autocomplete="off"' +
							' id="usd-target-distance-input" data-usd-el="target-distance" data-usd-axis="' + axis.key + '" placeholder="例: 2400"/>' +
						'<span>m</span>' +
					'</span>' +
					'<p class="usd-target-distance-error" data-usd-el="target-distance-error" role="alert" data-shown="false"></p>' +
				'</div>' : '') +
			'</section>';
		}).join('');

		// data-usd-open は選択肢パネルの開閉。**「絞り込み中」の行（filter-summary）は
		// 畳まない** ―― 閉じている間も「どの軸に何が入っているか」が読めるようにするため
		// （タブの件数バッジと、この行の2つで補う）。
		el.innerHTML = '' +
			'<div class="usd-axis-tabs" data-usd-el="axis-tabs" data-usd-open="' + pickerAxisPanelOpen + '">' +
				'<div class="usd-tabbar" data-usd-el="tabbar" data-usd-rows="1">' +
					'<div class="usd-tablist" role="tablist" aria-label="絞り込みの軸">' + tabs + '</div>' +
				'</div>' +
				'<div class="usd-tabpanels" data-usd-el="tabpanels">' + panels + '</div>' +
				'<div class="usd-active-summary" data-usd-el="filter-summary" aria-live="polite"></div>' +
			'</div>';

		const tablist = el.querySelector('.usd-tablist');
		// WAI-ARIA のタブの作法：←→で隣へ、Home/Endで端へ（移動と同時に切り替える）。
		tablist.addEventListener('keydown', (e) => {
			const keys = pickableAxes().map(a => a.key);
			const i = keys.indexOf(picker.activeAxis);
			const next = {
				ArrowRight: (i + 1) % keys.length,
				ArrowLeft: (i - 1 + keys.length) % keys.length,
				Home: 0,
				End: keys.length - 1
			}[e.key];
			if (next === undefined) return;
			e.preventDefault();
			selectPickerAxisTab(keys[next], true);
		});
		// scroll はバブリングしないので、選択肢の縦スクロールは捕捉フェーズで1本だけ張る
		// （軸ごとに張らずに済む）。
		q(pickerEl, 'tabpanels').addEventListener('scroll', (e) => {
			if (e.target.classList && e.target.classList.contains('usd-opts')) updateOptionsMore(e.target);
		}, true);
		if (global.ResizeObserver) new global.ResizeObserver(updatePickerFilterLayout).observe(tablist);
	}

	/* タブの切り替えは aria-selected・aria-expanded・tabindex・is-active を揃えて付け替えるだけ。 */
	function selectPickerAxisTab(axisKey, focus) {
		picker.activeAxis = axisKey;
		pickerEl.querySelectorAll('.usd-tab').forEach(tab => {
			const on = tab.dataset.usdAxis === axisKey;
			tab.setAttribute('aria-selected', String(on));
			tab.setAttribute('aria-expanded', String(on && pickerAxisPanelOpen));
			tab.tabIndex = on ? 0 : -1;
			if (on && focus) tab.focus({ preventScroll: true });
		});
		pickerEl.querySelectorAll('.usd-tabpanel').forEach(panel => {
			panel.classList.toggle('is-active', panel.dataset.usdAxis === axisKey);
		});
		// 選んでいない軸のパネルは場所を取らない（display: none）ので、出た軸の「▼ ほか N件」をここで測り直す
		const opts = pickerEl.querySelector('.usd-tabpanel.is-active .usd-opts');
		if (opts) updateOptionsMore(opts);
	}

	/**
	 * 選択肢パネルを開く／閉じる。
	 *
	 * **閉じるのは表示だけ。** `pickerFilters` には触らないので、絞り込みの結果は変わらない
	 * （チェックの状態も残ったままで、開き直すとそのまま見える）。
	 * 開いたときは `updatePickerFilterLayout()` を通す ―― 閉じている間はパネルが
	 * `display: none` で、チップの高さも箱の高さも 0 として読めるため、
	 * 開いた直後に測り直さないと「▼ ほか N件」が出鱈目な数のまま残る。
	 */
	function setPickerAxisPanelOpen(open) {
		pickerAxisPanelOpen = !!open;
		const box = q(pickerEl, 'axis-tabs');
		if (box) box.setAttribute('data-usd-open', String(pickerAxisPanelOpen));
		const tab = pickerEl.querySelector('.usd-tab[aria-selected="true"]');
		if (tab) tab.setAttribute('aria-expanded', String(pickerAxisPanelOpen));
		syncResultsExtra();
		if (pickerAxisPanelOpen) updatePickerFilterLayout();
	}

	/**
	 * 選択肢パネルの高さを測る。**畳んでいるときは一瞬だけ開いた指定を当てて読む。**
	 *
	 * 畳んだ状態でモーダルを開き直したときにも「いくら空いたか」が要るので、
	 * 開いているときの値を覚えておくのではなく、要るたびに測り直す
	 * （幅が変わればタブの段数も選択肢の段数も変わるため、覚えた値はすぐ古くなる）。
	 * 属性を戻すまでの間に描画は挟まらないので、画面はちらつかない。
	 */
	function measureTabPanelsHeight() {
		const box = q(pickerEl, 'axis-tabs');
		const panels = q(pickerEl, 'tabpanels');
		if (!box || !panels) return 0;
		const was = box.getAttribute('data-usd-open');
		if (was !== 'true') box.setAttribute('data-usd-open', 'true');
		const h = panels.offsetHeight;
		if (was !== 'true') box.setAttribute('data-usd-open', was);
		return h;
	}

	/**
	 * 畳んで空いたぶんを、絞り込み結果の一覧の高さへ足す（`--usd-results-extra`）。
	 * 足し引きが同じ量になるので、**モーダルの高さも上端も動かないまま、一覧だけが広がる。**
	 * 開いているときは 0 に戻す。**値が変わるときだけ書く**（ResizeObserver から
	 * 何度も呼ばれるので、毎回書くと測り直しが連鎖する）。
	 */
	function syncResultsExtra() {
		const results = q(pickerEl, 'results');
		if (!results) return;
		const next = pickerAxisPanelOpen ? '' : measureTabPanelsHeight() + 'px';
		const now = results.style.getPropertyValue('--usd-results-extra');
		if (now === next) return;
		if (next) results.style.setProperty('--usd-results-extra', next);
		else results.style.removeProperty('--usd-results-extra');
	}

	/**
	 * タブを押したとき。**いま開いている軸のタブをもう一度押すと閉じる**（それ以外は選んで開く）。
	 * キーボードの ←→・Home・End は必ず別の軸へ移るので、あちらは selectPickerAxisTab のまま
	 * （移動と同時に開く。閉じているときに矢印で移ったら開くのが自然）。
	 */
	function onPickerAxisTabClick(axisKey) {
		if (axisKey === picker.activeAxis && pickerAxisPanelOpen) { setPickerAxisPanelOpen(false); return; }
		selectPickerAxisTab(axisKey, false);
		setPickerAxisPanelOpen(true);
	}

	/* ------------------------------------------------------------
	 * 入口の並び（.usd-entry-row）の「続きがある」の見せ方
	 *
	 * ボタンの境目と表示範囲の右端が**ぴったり一致する幅**では、次の入口があることに気づけない。
	 * そこで2つ重ねる。
	 *   (1) **覗かせ** ―― その幅のときだけ表示範囲の右端をわずかに内側へ寄せ（--usd-entry-trim）、
	 *       直前のボタンが必ず切れて見えるようにする。
	 *   (2) **フェード** ―― 隠れている側にだけ薄くかける（data-usd-fade）。
	 *
	 * **どちらも px を決め打ちしない。** 実際の座標から決める（F-28 と同じ考え方）。
	 * ------------------------------------------------------------ */
	// 右端で切れているボタンは、これだけ見えていて、
	const ENTRY_MIN_PEEK = 12;
	// これだけ隠れていること（数pxしか隠れていないと、切れていることに気づけない）
	const ENTRY_MIN_CUT = 8;
	// 探す幅の上限。だめな帯は「隠れ＋ボタンのすきま＋見え」ぶんしか無いので、これで足りる
	const ENTRY_MAX_TRIM = 40;

	/**
	 * 切り詰めを測って当てる。**幅が変わったときだけ**呼ぶ。
	 *
	 * **送っている最中に測り直してはいけない。** 切り詰めを変えると表示範囲の幅が変わり、
	 * 送りきったかどうかの判定（scrollLeft と scrollWidth の関係）がその場でずれる。
	 * すると、フェードが末尾で「左だけ」にならず「両側」のまま残る。
	 */
	function measureEntryRowTrim(row) {
		if (!row || !row.isConnected || !row.offsetParent) return;
		if (row.dataset.usdNoTrim) return;   // 覗かせの切り詰めが要らない（ボタンの並びでない）もの。フェードだけ使う
		const btns = [...row.children].filter((c) => c.tagName === 'BUTTON');
		if (btns.length === 0) return;

		/* (1) 覗かせ ―― いったん切り詰めを外して素の座標で測る。
		   **欲しいのは「右端をまたいでいるボタンが1つあって、見えている幅も隠れている幅も
		   それぞれ十分にある」状態。** 片方だけでは足りない ――
		隠れているのが数pxだと、ボタンが切れていることに気づけない。
		   表示範囲の右端は**内側へしか動かせない**ので、条件を満たす切り詰めを 1px ずつ探す。
		   ボタンの境目の前後の「だめな帯」は 隠れ+すきま+見え ぶんしか無いので、必ず見つかる。 */
		row.style.setProperty('--usd-entry-trim', '0px');
		let trim = 0;
		if (row.scrollWidth > row.clientWidth + 1) {
			const base = row.getBoundingClientRect().left - row.scrollLeft;
			const 端 = btns.map((b) => {
				const r = b.getBoundingClientRect();
				return { 左: r.left - base, 右: r.right - base };
			});
			const よい = (right) => 端.some((e) => e.左 <= right - ENTRY_MIN_PEEK && e.右 >= right + ENTRY_MIN_CUT);
			const right0 = row.clientWidth;
			for (let t = 0; t <= ENTRY_MAX_TRIM; t++) {
				if (よい(right0 - t)) { trim = t; break; }
			}
			row.style.setProperty('--usd-entry-trim', trim + 'px');
		}
	}

	/** (2) フェード ―― 隠れている側にだけ。収まっているときはどちらにも付けない。送るたびに呼ぶ。 */
	function updateEntryRowFade(row) {
		if (!row || !row.isConnected || !row.offsetParent) return;
		const max = row.scrollWidth - row.clientWidth;
		if (max <= 1) row.removeAttribute('data-usd-fade');
		else {
			const 左に隠れている = row.scrollLeft > 1;
			const 右に隠れている = row.scrollLeft < max - 1;
			row.setAttribute('data-usd-fade',
				左に隠れている && 右に隠れている ? 'both' : 左に隠れている ? 'left' : 右に隠れている ? 'right' : 'none');
			if (!左に隠れている && !右に隠れている) row.removeAttribute('data-usd-fade');
		}
	}

	/** 画面にある入口の並びを全部見る。見張りは1度だけ付ける。 */
	function scanEntryRows() {
		document.querySelectorAll('.usd-entry-row, .usd-hscroll').forEach((row) => {
			if (!row.dataset.usdEntryWatched) {
				row.dataset.usdEntryWatched = '1';
				// 送るたびに変わるのは**フェードだけ**（切り詰めは測り直さない。上の注意）
				row.addEventListener('scroll', () => updateEntryRowFade(row), { passive: true });
				// 幅が変わったとき・隠れていたものが出てきたとき（Deck の比較シート編集）
				if (typeof ResizeObserver === 'function') new ResizeObserver(() => {
					measureEntryRowTrim(row);
					updateEntryRowFade(row);
				}).observe(row);
			}
			measureEntryRowTrim(row);
			updateEntryRowFade(row);
		});
	}

	if (typeof window !== 'undefined') {
		window.addEventListener('resize', scanEntryRows);
		if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scanEntryRows);
		else scanEntryRows();
	}

	/**
	 * タブバーを1行で出すか、角丸ボタンの格子（多段）で出すかを決める。
	 *
	 * CSSのブレークポイントではなく実測で決めている。軸の数もラベルの長さも
	 * TAG_AXES 次第で変わるので、「何pxから2段」を決め打ちすると、軸を1本足した
	 * だけで静かに破綻するため。1行の指定を当てた状態で横にあふれるかどうかを見る。
	 */
	function updatePickerFilterLayout() {
		if (!pickerEl || pickerEl.hidden) return;
		const bar = q(pickerEl, 'tabbar');
		const tablist = bar && bar.querySelector('.usd-tablist');
		if (!tablist) return;
		bar.setAttribute('data-usd-rows', '1');
		const overflows = tablist.scrollWidth > tablist.clientWidth + 1;
		bar.setAttribute('data-usd-rows', overflows ? 'multi' : '1');

		// 選択肢を「3段ぶん」で頭打ちにする高さは、チップの実測値から決める。
		// px を決め打ちすると、チップの余白や中の checkbox の寸法を触った瞬間に
		// 3段目が半分だけ見える状態へ静かにずれる。
		// 出ている軸のチップから測る（選んでいない軸のパネルは display: none で、高さが 0 になる）
		const chip = pickerEl.querySelector('.usd-tabpanel.is-active .usd-opt') || pickerEl.querySelector('.usd-opt');
		const tabs = pickerEl.querySelector('.usd-axis-tabs');
		if (chip && chip.offsetHeight && tabs) tabs.style.setProperty('--usd-opt-row', chip.offsetHeight + 'px');

		pickerEl.querySelectorAll('.usd-opts').forEach(updateOptionsMore);
		// 幅が変われば選択肢の段数も変わる＝畳んで空く量も変わるので、測り直す（畳んでいるときだけ動く）
		syncResultsExtra();
	}

	/**
	 * 選択肢が3段に収まりきらないとき、**箱の外**に「▼ ほか N件」を出す。
	 *
	 * **N は「いま下に隠れている選択肢の数」**（段の数ではなく件数）。スクロールするたびに減る。
	 * 数え方は「その選択肢の下端が、見えている範囲の下端より下にあるか」だけ。
	 * 上へスクロールして隠れたぶんは数えない ―― 合図が指しているのは**下の続き**なので。
	 *
	 * **場所は常に取ったまま、見えなくするだけ**（`data-more="none"` ＋ CSS の visibility）。
	 * `hidden` で消すと、スクロールし切った瞬間にこの行のぶんだけ下のスキル一覧が跳ねる。
	 */
	function updateOptionsMore(opts) {
		const wrap = opts.parentElement;
		const panel = wrap && wrap.parentElement;
		const box = panel && panel.querySelector('[data-usd-el="opts-more"]');
		if (!box) return;
		// パネルを畳んでいる間は測れない（display:none で高さが 0 になり、全部が「隠れている」
		// と数えられてしまう）。開いたときに測り直すので、ここでは何もしない。
		if (opts.clientHeight === 0) return;
		const bottom = opts.scrollTop + opts.clientHeight;
		const hidden = [...opts.children].filter(c => c.offsetTop + c.offsetHeight > bottom + 1).length;
		box.setAttribute('data-more', hidden > 0 ? 'below' : 'none');
		// 選択肢がそもそも箱に収まっている（スクロールしても続きが出ない）か。「条件で検索」ではこのときだけ行の場所も取らない
		box.setAttribute('data-fits', String(opts.scrollHeight <= opts.clientHeight + 1));
		const btn = box.querySelector('.usd-opts-more-btn');
		if (!btn) return;
		btn.textContent = hidden > 0 ? '▼ ほか ' + hidden + '件' : '';
		// 見えていないときはタブ移動でも拾わせない（場所は取ったままなので tabindex で外す）
		btn.tabIndex = hidden > 0 ? 0 : -1;
		btn.setAttribute('aria-hidden', hidden > 0 ? 'false' : 'true');
	}

	/**
	 * 「▼ ほか N件」を押したときに1段ぶんスクロールする。
	 * **段の高さは実測から出す**（チップの高さも隙間もトークン次第で変わるため）。
	 * 段が1つしか無いときはここへ来ない（そのときは合図が出ていない）。
	 */
	function scrollOptionsByRow(axisKey) {
		const opts = pickerEl.querySelector('.usd-tabpanel[data-usd-axis="' + axisKey + '"] .usd-opts');
		if (!opts) return;
		const tops = [...new Set([...opts.children].map(c => c.offsetTop))].sort((a, b) => a - b);
		const pitch = tops.length > 1 ? tops[1] - tops[0] : opts.clientHeight;
		opts.scrollTop = opts.scrollTop + pitch;
		updateOptionsMore(opts);
	}

	/**
	 * 件数バッジ・軸ごとの「解除」の活性・「絞り込み中」の一覧をまとめて更新する。
	 * タブ化すると他の軸に入れた条件が視界から消えるので、この3つで補っている。
	 */
	function refreshPickerFilterUi() {
		if (!pickerEl) return;
		// 目標のレースの距離。件数バッジ・軸ごとの「解除」・「絞り込み中」に d を含める。
		// 評価は1回だけ行い、下の3か所で使い回す。
		const target = currentTargetDistance();
		const targetOk = target.state === 'ok';
		{
			const input = q(pickerEl, 'target-distance');
			const err = q(pickerEl, 'target-distance-error');
			if (input) {
				input.disabled = !raceDistances;
				input.setAttribute('aria-invalid', String(['invalid', 'noRace', 'mismatch'].includes(target.state)));
			}
			if (err) {
				// 使えないとき（読めていない）は、入力が空でも知らせる
				const msg = !raceDistances ? evaluateTargetDistance('0', []).message : (targetOk || target.state === 'empty' ? '' : target.message);
				err.textContent = msg;
				err.setAttribute('data-shown', String(msg !== ''));
			}
		}
		pickableAxes().forEach(axis => {
			const n = pickerFilters[axis.key].length + (axis.targetDistance && targetOk ? 1 : 0);
			const badge = pickerEl.querySelector('[data-usd-el="axis-count"][data-usd-axis="' + axis.key + '"]');
			if (badge) { badge.hidden = n === 0; badge.textContent = n; }
			const tab = pickerEl.querySelector('.usd-tab[data-usd-axis="' + axis.key + '"]');
			if (tab) tab.setAttribute('aria-label', axis.label + (n ? '（' + n + '件選択中）' : ''));
			const clearBtn = pickerEl.querySelector('[data-usd-act="filter-clear-axis"][data-usd-axis="' + axis.key + '"]');
			// 入力欄にエラーの文字が残っているときも軸ごとの「解除」で消せるようにする
			if (clearBtn) clearBtn.disabled = n === 0 && !(axis.targetDistance && pickerTargetDistanceText !== '');
		});

		const summary = q(pickerEl, 'filter-summary');
		if (!summary) return;
		const active = pickableAxes().filter(a => pickerFilters[a.key].length > 0 || (a.targetDistance && targetOk));
		if (active.length === 0) {
			summary.innerHTML = '<span>条件なし</span>';
			return;
		}
		summary.innerHTML = '<span class="usd-summary-label">絞り込み中</span>' +
			active.map(a =>
				'<button type="button" class="usd-summary-item" data-usd-act="filter-jump" data-usd-axis="' + a.key + '" title="このタブを開く">' +
					'<b>' + esc(a.label) + '</b>' +
					esc(pickerFilters[a.key].map(v => tagLabel(a.key, v))
						.concat(a.targetDistance && targetOk ? [target.distance + 'm'] : []).join('・')) +
				'</button>'
			).join('') +
			'<button type="button" class="usd-link-btn" data-usd-act="filter-clear-all">条件をリセット</button>';
	}

	/* モーダルを開き直したときに、選択肢パネルの見た目を `pickerFilters` と揃え直す。
	 *
	 * 条件は白紙に戻さず、`pickerFilters`（ページを開いている間だけ残る）を DOM へ写す。
	 * **DOM ではなく `pickerFilters` が正**（チェックの有無はモーダルが閉じている間も変数だけが持つ）。 */
	function resetPickerFilterUi() {
		pickerEl.querySelectorAll('[data-usd-el="filter-check"]').forEach(el => {
			el.checked = (pickerFilters[el.dataset.axis] || []).indexOf(el.dataset.value) !== -1;
		});
		pickerEl.querySelectorAll('.usd-opts').forEach(el => { el.scrollTop = 0; });
		// 目標のレースの距離も `pickerTargetDistanceText` が正（DOM へ写す）
		const targetInput = q(pickerEl, 'target-distance');
		if (targetInput) targetInput.value = pickerTargetDistanceText;
		selectPickerAxisTab(pickableAxes()[0].key, false);
		// **開閉だけは初期化しない**（閉じていたら閉じたまま開き直す）。
		// ここで属性を入れ直すのは、モーダルを開くたびに DOM と変数を揃えるため。
		setPickerAxisPanelOpen(pickerAxisPanelOpen);
		refreshPickerFilterUi();
		updatePickerFilterLayout();
	}

	function onPickerFilterChange(input) {
		const axis = input.dataset.axis, value = input.dataset.value;
		const arr = pickerFilters[axis];
		const idx = arr.indexOf(value);
		if (input.checked && idx === -1) arr.push(value);
		if (!input.checked && idx !== -1) arr.splice(idx, 1);
		refreshPickerFilterUi();
		renderPickerResults();
	}

	function onTargetDistanceInput(input) {
		pickerTargetDistanceText = input.value;
		refreshPickerFilterUi();
		renderPickerResults();
	}

	/** 目標のレースの距離を空にする（変数と入力欄の両方）。軸ごとの「解除」「すべて解除」から。 */
	function clearTargetDistance() {
		pickerTargetDistanceText = '';
		const input = q(pickerEl, 'target-distance');
		if (input) input.value = '';
	}

	function clearPickerAxisFilter(axisKey) {
		pickerFilters[axisKey].length = 0;
		pickerEl.querySelectorAll('[data-usd-el="filter-check"][data-axis="' + axisKey + '"]').forEach(el => { el.checked = false; });
		const axis = TAG_AXES.find(a => a.key === axisKey);
		if (axis && axis.targetDistance) clearTargetDistance();
		refreshPickerFilterUi();
		renderPickerResults();
	}

	function clearAllPickerFilters() {
		TAG_AXES.forEach(a => { pickerFilters[a.key].length = 0; });
		pickerEl.querySelectorAll('[data-usd-el="filter-check"]').forEach(el => { el.checked = false; });
		clearTargetDistance();
		refreshPickerFilterUi();
		renderPickerResults();
		const tab = pickerEl.querySelector('.usd-tab[data-usd-axis="' + picker.activeAxis + '"]');
		if (tab) focusNoScroll(tab);
	}

	// 「条件でスキルを検索」の母集団。マスター＋**タグが付いた追加カタログのもの**。
	// **利用者のカスタムスキルは入れない**（保存済みのものは、入っているセット・比較シートで `findSkill()` から名前を引くだけ。C-100）。
	//
	// **タグを持たないものは入れない。** matchesFilters() では、空配列を「万能（どの条件にも当たる）」と
	// 読む軸（距離・脚質）があるので、タグ未設定のものを入れると、
	// その2軸だけで絞ったときに一覧の先頭から最後まで居座ることになる。対象は2種類ある:
	// - タグ未設定の拡張スキル（`tagsPending`。付け終わったものから自動でここへ入る）
	// - そもそもタグを持たないカテゴリ（シナリオ因子。`tags` も `tagsPending` も持たない）
	// どちらも「`tags` を持っているか」の1つの判定で外れるので、カテゴリ名では分岐しない。
	//
	// 名前で探す側（findSkillsByNameFragment → buildSkillTextIndex）には、タグの有無に関係なく
	// 全件が入っている（名前で引くだけなら万能スキル扱いの問題が起きないため）。
	//
	// 顔ぶれはここ1か所で組み立てる。母集団と「緑スキルを追加」の一覧（`getPoolExcludedSkills`）は**表と裏**で、
	// 片方から外したものはもう片方に出る、が成り立っていないと**どこからも選べないスキル**が生まれる。
	// **`raceDistance`（レースの距離の限定）も一緒に通す** ―― ここで `{id, name, tags}` に削ると、
	// 距離の軸の判定に限定が届かない。
	function taggedSkillPool() {
		return masterSkills
			// 拡張スキルは検索に出してよいもの（`searchableExtendedIds`）だけ。
			// 母集団と「緑スキルを追加」の一覧の両方がここから作られるので、ここで外せば両方から外れる。
			.concat(extraCatalog.filter(x => x.tags && isSearchableCatalogEntry(x)).map(x => ({ id: x.id, name: x.name, tags: x.tags, raceDistance: x.raceDistance })))
			// 検索に出さないスキル（継承できない。data/search-excluded-skills.json。決定 497）を外す。マスターのスキルも外す。
			// ここで外すと、条件で検索・緑スキルを追加・オススメサポの母集団・②の「無効のスキル」の判定からそろって外れる（「＋」の進化スキルと同じ）
			.filter(s => !searchExcludedIds.has(s.id))
			// 並びは既定の並び。条件で検索・緑スキルを追加・オススメサポの白がこの順
			.sort((a, b) => compareGameOrder(a.id, b.id));
	}

	/** いまの「目標のレースの距離」の評価（入力の文字と、距離の軸で選んでいる区分から）。 */
	function currentTargetDistance() {
		const axis = TAG_AXES.find(a => a.targetDistance);
		return evaluateTargetDistance(pickerTargetDistanceText, axis ? (pickerFilters[axis.key] || []) : []);
	}

	/**
	 * 「条件で検索」の一覧の行（絞り込みに当たったもの全部）。**除外中のものも消さずに返し、`excluded` の印を付ける**
	 * 除外中＝「本育成スキルを除外する」を押している間の、編成で得られる●のスキル
	 * （`pickerHiddenIds`）。一覧では**グレーアウトで残し、チェックできず、理由を添える**。並びは元のまま。
	 * 追加済み（`picker.excludeIds`）と、パッシブ（緑スキルの一覧のほうへ行く）は一覧に出さない。
	 * 返す `skill` は母集団の実体そのもの（印は行の側に付け、スキルの側は書き換えない）。
	 */
	function getPickerPoolRows() {
		const hidden = new Set(pickerHiddenIds);
		const target = currentTargetDistance();
		// エラー（数字でない・レースが無い・区分と合わない）のときは d を使わずに絞る
		const usable = target.state === 'ok' ? target : null;
		// レース条件に合わないものも、本育成の除外と同じくグレーアウトで残す。race は「レース条件だけで」選べない行の印（件数の内訳に使う）
		// ①の絞り込みに合わないものも同じ。filterAxis は「①の絞り込みだけで」選べない行の、合わない軸（理由の文と件数の内訳に使う）。
		// 理由が重なるときは1つだけ: 本育成編成 → レース条件 → ①の絞り込み の順
		const tools = toolTagSelections(pickerFilters);
		return taggedSkillPool().filter(s => !picker.excludeIds.includes(s.id)
			&& (!isPoolExcluded(s) || tools.some(t => t.ids.has(s.id)) || isPoolOptedIn(s, pickerFilters))
			&& matchesPickerFilters(s, pickerFilters, usable, tools)
			// 低効果の除外（ONのとき）。効果量が分からないスキル（isLowEffectSkill が false）は外さない側
			&& (!pickerLowOff || !isLowEffectSkill(s.id))
			// 脚質が逃げのときは、中団・後方が条件のスキルを外す（チェックを外すと出る）
			&& !(pickerPosOff && pickerPosApplies() && positionSkillIds.has(s.id)))
			.map(s => {
				const h = hidden.has(s.id);
				const race = !h && isPickerRaceBlocked(s.id);
				const filterAxis = (h || race) ? null : pickerFilterBlockAxisOf(s.id);
				return { skill: s, excluded: h || race || !!filterAxis, race: race, filterAxis: filterAxis };
			});
	}

	/**
	 * 絞り込みで選んでいる、ツールが付けるタグの値（toolTag。「サポカ外」）を軸ごとにまとめたもの。
	 * [{ axis, ids: その値に当たるスキルの id の Set（同じ軸で2つ以上選べば合わせたもの）, others: 同じ軸で選んでいるふつうの値 }]
	 */
	function toolTagSelections(filters) {
		const out = [];
		TAG_AXES.forEach(axis => {
			const sel = (filters && filters[axis.key]) || [];
			const tools = axis.options.filter(o => o.toolTag && sel.includes(o.v));
			if (tools.length === 0) return;
			const ids = new Set();
			tools.forEach(o => toolTagIdsOf(axis, o).forEach(id => ids.add(id)));
			out.push({ axis: axis, ids: ids, others: sel.filter(v => !tools.some(o => o.v === v)) });
		});
		return out;
	}
	/**
	 * ツールが付けるタグの値に当たるスキルの id。いまは「サポカ外」だけ:
	 * non-support-skills.json の全件から、その軸で excludeValues の値（シナリオスキル）を持つものを除いたもの。
	 * 一覧を読めていない（読み込み中・失敗）ときは空（0件。読めたら描き直す＝openPicker）。
	 */
	function toolTagIdsOf(axis, opt) {
		if (opt.toolTag !== 'nonSupport' || nonSupportState.status !== 'ok') return [];
		const ex = opt.excludeValues || [];
		return nonSupportState.ids.filter(id => {
			const tags = getSkillTags(id) || {};
			return !((tags[axis.key] || []).some(v => ex.includes(v))) && !(opt.excludeAxes || []).some(k => (tags[k] || []).length > 0);
		});
	}
	/**
	 * 「条件で検索」の絞り込みの判定。ツールが付けるタグの値を選んでいなければ matchesFilters そのもの。
	 * 選んでいれば、その軸だけ「その値に当たる、または同じ軸のふつうの値に当たる」（軸内 OR）にして、ほかの軸は matchesFilters で見る（軸間 AND）。
	 */
	function matchesPickerFilters(s, filters, target, tools) {
		const tt = tools || toolTagSelections(filters);
		if (tt.length === 0) return matchesFilters(s, filters, target);
		const rest = Object.assign({}, filters);
		tt.forEach(t => { rest[t.axis.key] = []; });
		if (!matchesFilters(s, rest, target)) return false;
		return tt.every(t => {
			if (t.ids.has(s.id)) return true;
			if (t.others.length === 0) return false;
			const o = {};
			o[t.axis.key] = t.others;
			return matchesFilters(s, o, null);
		});
	}

	/**
	 * 「条件で検索」で**追加できるスキル**（除外中を含まない）。「N件」・「表示中を全て選択」の対象はこれ。
	 * 除外中の行の数は `getPickerPoolRows()` から数える（「除外中 M件」）。
	 */
	function getFilteredPickerPool() {
		return getPickerPoolRows().filter(r => !r.excluded).map(r => r.skill);
	}

	/** いま除外中（「本育成スキルを除外する」で一覧から選べなくしている）か。 */
	function isPickerExcluded(skillId) {
		return pickerHiddenIds.indexOf(skillId) !== -1;
	}

	/**
	 * 除外中の行（グレーアウト・チェックできない・理由つき）。条件で検索と緑スキルの一覧で共通。
	 * opts（省略可）: { reason: 理由の文（省略時は pickerBlockReasonOf）, nameBtn: スキル名を説明の小窓のボタンにする }
	 */
	function excludedRowHtml(skill, checkEl, opts) {
		const o = opts || {};
		// 名前のボタンを置く行は、ラベルに aria-disabled を付けない（中のボタンまで押せない扱いになるため。チェックボックスは disabled。オススメサポの追加済みの行と同じ）
		return '<label class="usd-row usd-row--excluded' + (o.nameBtn ? ' usd-pick-row' : '') + '" data-usd-excluded="1"' + (o.nameBtn ? '' : ' aria-disabled="true"') + '>' +
			'<input type="checkbox" data-usd-el="' + checkEl + '" value="' + esc(skill.id) + '" disabled/>' +
			(o.nameBtn ? pickerNameBtnHtml(skill, '') : '<span>' + esc(skill.name) + '</span>') +
			'<span class="usd-row-reason" data-usd-el="excluded-reason">' + esc(o.reason || pickerBlockReasonOf(skill.id) || PICKER_EXCLUDED_REASON) + '</span>' +
		'</label>';
	}
	/**
	 * 「条件で検索」の行のスキル名。押すと説明の小窓（①の表・オススメサポと同じ部品。renderPickerResults が attachSkillInfoIn で付ける）。
	 * ボタンはラベルの切り替えの対象外なので、名前を押してもチェックは変わらない。tone は①の表と同じ色分けのクラス（rowToneOf）
	 */
	function pickerNameBtnHtml(skill, tone) {
		return '<button type="button" class="usd-out-name usd-roster-skillname--btn usd-out-namebtn' + tone + '" data-usd-info="' + esc(skill.id) + '">' + esc(skill.name) + '</button>';
	}
	/** ①の表のスキル名と同じ色分け（回復・デバフ・パッシブ。判定は rowToneOf）のクラス */
	function pickerNameToneClass(skillId) {
		const tone = rowToneOf(skillId);
		return tone.heal ? ' usd-roster-skillname--heal' : tone.debuff ? ' usd-roster-skillname--debuff' : tone.passive ? ' usd-roster-skillname--passive' : '';
	}

	/**
	 * **「条件で検索」の母集団から外すもの**。
	 * いまはパッシブ（緑スキル）だけ。**軸のキーは書かない** ―― `TAG_AXES` の
	 * `poolExcluded` の印が付いた軸に値を持つかどうかだけを見る（恒久ルール1）。
	 * 外したものは、「緑スキルを追加」で名前から直接選ぶ。
	 */
	function isPoolExcluded(skill) {
		return TAG_AXES.some(a => a.poolExcluded && (((skill.tags && skill.tags[a.key]) || []).length > 0));
	}

	/**
	 * 母集団から外したもの（パッシブ）を、絞り込みの選択で「条件で検索」に出すか。showsPoolExcluded の印が付いた値を選んでいて、スキルがその値を持つとき。
	 * 名前は書かない（恒久ルール1）。進化スキル（「＋」）は継承できないので出さない。
	 */
	function isPoolOptedIn(skill, filters) {
		if (isEvolvedSkillId(skill.id)) return false;
		return TAG_AXES.some(a => a.options.some(o => o.showsPoolExcluded && ((filters && filters[a.key]) || []).includes(o.v) && ((skill.tags && skill.tags[a.key]) || []).includes(o.v)));
	}

	/**
	 * 逆向き：`poolExcluded` の軸に値を持つものだけを返す（「緑スキルを追加」の一覧の母集団）。
	 * **`getFilteredPickerPool()` と同じ顔ぶれ（`taggedSkillPool`）から取る。**
	 * 絞り込みが外したものは必ずここに出る ―― どちらからも漏れるスキルを作らないため。
	 */
	function getPoolExcludedSkills() {
		return taggedSkillPool().filter(isPoolExcluded);
	}

	/**
	 * 渡したIDのうち、**パッシブ（＝緑スキルの一覧に並ぶもの）が何種あるか**。
	 * 入口のボタンの「（N種追加済み）」（special の②と Deck 単体ページ）が
	 * **必ず同じ数**になるよう、数え方をここ1か所に置く。**軸のキーは書かない**（恒久ルール1）。
	 */
	function countPassiveSkills(ids) {
		const set = new Set(getPoolExcludedSkills().map(s => s.id));
		return (ids || []).filter(id => set.has(id)).length;
	}

	/** いまの脚質が逃げだけか。①の絞り込みの脚質があればそれ、無ければ小窓の「脚質」で選んでいる値 */
	function pickerPosApplies() {
		const own = pickerRosterFilter && pickerRosterFilter.sel && pickerRosterFilter.sel.style;
		const styles = own ? [own] : (pickerFilters.style || []);
		return styles.length === 1 && isFrontRunnerStyle(styles[0]);
	}

	/**
	 * 一覧の上の「〜除外」の2つ。低効果の段階の名前は skill-effect-levels.json の lowEffectMax から読む（コードに書かない）。
	 * 効果量のデータを読めていないとき（読み込み中・失敗）は、低効果のチェックを出さない。中団・後方は脚質が逃げのときだけ出す。
	 */
	function renderPickerExcludes() {
		if (!pickerEl) return;
		const label = q(pickerEl, 'low-toggle');
		if (!label) return;
		const low = skillEffectState.status === 'ok';
		const pos = pickerPosApplies() && positionSkillIds.size > 0;
		label.hidden = !low;
		q(pickerEl, 'pos-toggle').hidden = !pos;
		const box = pickerEl.querySelector('[data-usd-act="picker-low-effect"]');
		if (box) box.checked = pickerLowOff;
		const posBox = pickerEl.querySelector('[data-usd-act="picker-position"]');
		if (posBox) posBox.checked = pickerPosOff;
		if (low) q(pickerEl, 'low-name').textContent = skillEffectState.lowMaxKey;
	}

	/** 「条件で検索」の題名の右の①の絞り込みの値（表示だけ）。「条件で検索」で①の絞り込みがあるときだけ（special の②。すべて未指定なら出さない） */
	function syncPickerRosterSel() {
		const el = pickerEl ? q(pickerEl, 'picker-roster-filter') : null;
		if (!el) return;
		const text = picker && picker.mode === 'filter' && pickerRosterFilter ? rosterFilterSummaryOf(pickerRosterFilter.sel) : '';
		el.textContent = text;
		el.hidden = !text;
	}

	function renderPickerResults() {
		if (!pickerEl) return;
		// 緑スキルの一覧も同じ合図で作り直す。
		// **再描画の入口を増やさない**のが狙い ―― `pickerSinkFor().remove()` のように
		// 「背後のセットが変わったら一覧を作り直す」経路が既にいくつかあり、
		// そちらに緑スキル用の呼び出しを足して回ると、足し忘れた経路でチェックがズレる。
		renderPassiveList();
		renderSearchResults();   // テキストで検索も同じ合図で作り直す
		const el = q(pickerEl, 'results');
		if (!el) return;
		// 本育成編成・レース条件で選べない行は消さずに残す。「N件」と「表示中を全て選択」は追加できる行だけを数える。
		// ①の絞り込みに合わない行（filterAxis）は一覧に出さない。選べない件数・除かれた件数の文も出さない（おいもさんの決定）
		const rows = getPickerPoolRows().filter(r => !r.filterAxis);
		const filtered = rows.filter(r => !r.excluded).map(r => r.skill);
		q(pickerEl, 'result-count').textContent = filtered.length + '種';
		renderPickerExcludes();
		syncPickerRosterSel();
		const selectAllBox = pickerEl.querySelector('[data-usd-act="picker-select-all"]');
		if (selectAllBox) selectAllBox.checked = filtered.length > 0 && filtered.every(s => picker.checked.has(s.id));
		updatePickerCommitState();
		if (rows.length === 0) {
			el.innerHTML = '<p class="text-xs text-slate-400 p-3">条件に一致するスキルがありません。</p>';
			return;
		}
		// 追加できる行が0件で、除外中の行だけが残るときは、そのことを1行で言ってから除外中の行を並べる。
		// **p にしない** ―― `.usd-results:has(> p)` は「0件の文を箱の中央に置く」ための規則で、
		// 直下に p があると行の並びまで中央寄せになってしまう。
		const lead = filtered.length === 0
			? '<div class="text-xs text-slate-400 p-3" data-usd-el="results-none-addable">追加できるスキルがありません。</div>' : '';
		// スキル名は説明の小窓を開くボタン（灰色の行も開く）・名前の文字は①の表と同じ色分け（灰色の行は灰色のまま）
		// 選べない行の右は緑スキルの一覧と同じ短い表記（「本育成で取得」「レース条件不一致」など）
		el.innerHTML = lead + rows.map(r => r.excluded
			? excludedRowHtml(r.skill, 'skill-check-excluded', { nameBtn: true, reason: pickerShortReasonOf(r.skill.id) })
			: '<label class="usd-row usd-pick-row">' +
				'<input type="checkbox" data-usd-el="skill-check" value="' + esc(r.skill.id) + '"' + (picker.checked.has(r.skill.id) ? ' checked' : '') + '/>' +
				pickerNameBtnHtml(r.skill, pickerNameToneClass(r.skill.id)) +
			'</label>'
		).join('');
		attachSkillInfoIn(el, (id) => ({ skillId: id, trigger: 'self' }));
	}

	/* ------------------------------------------------------------
	 * 緑スキルを追加
	 *
	 * **独立した選択の状態を持たない。** チェックが入っているかどうかは、そのつど
	 * `picker.excludeIds`（＝いま編集しているセットの中身）から作る。
	 * 覚えている状態が無いので、「追加済みスキルから消したのに、開き直すとチェックが残っている」が起こらない。
	 *
	 * 並び順は `getPoolExcludedSkills()` が返す順（「条件で検索」の一覧と同じ既定の並び）。
	 * ------------------------------------------------------------ */

	function renderPassiveList() {
		if (!pickerEl || picker.mode !== 'passive') return;
		const el = q(pickerEl, 'passive-results');
		if (!el) return;
		const list = getPoolExcludedSkills();
		const chosen = new Set(picker.excludeIds);
		if (list.length === 0) {
			// 実データでは起きないが、収録データを読めなかったときに
			// 空の箱だけが出るのは何が起きたのか分からないので、文を1つ置く。
			el.innerHTML = '<p class="text-xs text-slate-400 p-3">追加できる緑スキルがありません。</p>';
			return;
		}
		/* スクロールの位置を持ち越す。1件チェックするたびに一覧ごと作り直すため。
		 * Chrome は「同じ高さの中身で innerHTML を入れ替えただけ」なら scrollTop を動かさないので、いまは無くても位置は保たれる。
		 * 一覧の行数が変わる作りにした瞬間（絞り込みを足す、追加済みを隠す、など）に、下のほうを押すたび先頭へ飛ぶので残してある。
		 * **この2行には効いていることを示す検査が無い**（行数が変わらない以上、壊しても落ちない）。 */
		const keep = el.scrollTop;
		/* 「本育成スキルを除外する」を押している間、編成で得られる●のスキルは**消さずにグレーアウト**して
		 * 残し、チェックできず、理由を添える（「条件で検索」の一覧と同じ扱い）。
		 * **すでに追加済み（チェックが入っている）ものは普通の行のまま** ―― 無効にすると、外す操作までできなくなる。
		 * 実データでも編成の●に緑スキルは入る（練習のヒント・育成ウマ娘の覚醒・イベントのいずれにも）ので、この一覧でも効かせる。 */
		// レース条件に合わないものも同じ作りで残す。行の右の理由は短い表記（PICKER_PASSIVE_SHORT_REASONS）
		const isExcludedRow = (s) => !chosen.has(s.id) && isPickerBlocked(s.id);
		// スキル名は説明の小窓を開くボタン（「条件で検索」の行と同じ部品・灰色の行も開く）・名前の文字は①の表と同じ色分け（灰色の行は灰色のまま）
		el.innerHTML = list.map(s => isExcludedRow(s)
			? excludedRowHtml(s, 'passive-check-excluded', { nameBtn: true, reason: pickerShortReasonOf(s.id) })
			: '<label class="usd-row usd-pick-row">' +
				'<input type="checkbox" data-usd-el="passive-check" value="' + esc(s.id) + '"' + (chosen.has(s.id) ? ' checked' : '') + '/>' +
				pickerNameBtnHtml(s, pickerNameToneClass(s.id)) +
			'</label>'
		).join('');
		attachSkillInfoIn(el, (id) => ({ skillId: id, trigger: 'self' }));
		el.scrollTop = keep;
	}

	/**
	 * 緑スキルのチェックを押したとき。**その場で受け皿へ流す**（確定ボタンを経由しない）。
	 * 受け皿は他の入口とまったく同じもの（`pickerSinkFor` / deck 側の `recordSkillSink`）なので、
	 * `saveUserData()` と背後の再描画まで既に通っている経路に乗る。
	 * **Undo には積まない** ―― 1件ずつの操作で、押し直せば戻るため。
	 */
	function onPassiveCheck(skillId, checked) {
		const sink = picker.onAdd;
		if (!sink) return;
		// 除外中（追加済みでないもの）は足さない（除外中の行のチェックは無効にしてあるので、保険）
		if (checked && isPickerBlocked(skillId) && picker.excludeIds.indexOf(skillId) === -1) { renderPassiveList(); return; }
		if (checked) {
			if (typeof sink === 'object' && typeof sink.add === 'function') sink.add([skillId]);
			else if (typeof sink === 'function') sink([skillId]);
			if (picker.excludeIds.indexOf(skillId) === -1) picker.excludeIds.push(skillId);
		} else {
			// 関数を渡す旧い形の受け皿は「足す」しかできないので、外す操作は受けられない。
			// 黙って何も起きないと壊れて見えるので、チェックを戻して知らせる。
			if (!(typeof sink === 'object' && typeof sink.remove === 'function')) {
				toast('この画面では緑スキルを外せません');
				renderPassiveList();
				return;
			}
			sink.remove([skillId]);
			// `pickerSinkFor().remove()` は自分でも掃除するが、Deck の比較シート側の受け皿は
			// 掃除しない。**どちらから来ても合うように、ここでも落とす**（二重に落としても害は無い）。
			picker.excludeIds = picker.excludeIds.filter(id => id !== skillId);
		}
		renderPassiveList();
	}

	/* ------------------------------------------------------------
	 * テキストで検索
	 *
	 * - 候補: 入力の文字が名前のどこかに当たるスキルを全部（findSkillsByNameFragment の上限を外す。前方一致が先・短い名前が先）。
	 *   照合はかなをそろえる（foldSkillKana）。範囲は「名前を入れて探す」と同じ buildSkillTextIndex({ searchableOnly: true })。
	 * - 行の状態: 押せる（＋の輪）／追加候補に入れた（✓の塗り・地の色・右に「追加候補」）／追加済み（薄く・右に「追加済み」・取り消し線なし）／
	 *   選べない（名前に取り消し線＋行を薄く・右に短い表記「レース条件不一致」「本育成で取得」）。追加済みと選べない行は押せない。
	 *   選べない理由は本育成編成とレース条件だけ（isPickerBlocked）。①の絞り込みは理由にしない（「条件で検索」だけのもの）。
	 * - 追加候補の欄の中身は picker.checked（入れた順）。もう一度押しても二重に入れず、欄の中のその札を光らせて見える位置へ送る。
	 * ------------------------------------------------------------ */
	// ↑↓で移った行（search-results の中の押せる行の添字ではなく、出している行の添字。-1 は無し）と、いま出している行の id
	let searchUi = { active: -1, ids: [] };

	function renderSearchResults() {
		if (!pickerEl || !isSearchPickerMode()) return;
		const input = q(pickerEl, 'search-input');
		const out = q(pickerEl, 'search-results');
		const count = q(pickerEl, 'search-count');
		if (!input || !out) return;
		const added = new Set(picker.excludeIds);
		const pin = picker.mode === 'pin';
		// 開いている間に①が変わって選べなくなった（または追加済みになった）ものは、欄から落とす
		if (!pin) { Array.from(picker.checked).forEach(id => { if (added.has(id) || isPickerBlocked(id)) picker.checked.delete(id); }); renderSearchTray(); }
		q(pickerEl, 'search-clear').hidden = !input.value;
		// ピン止めの検索は金スキルも候補に出す（選べない行）。理由の文が無い（null）ものは出さない（母集団の元に無い白など）
		const found = findSkillsByNameFragment(input.value, { searchableOnly: true, limit: Infinity, foldKana: true, withGold: pin });
		const pinWhy = new Map();
		if (pin && found.query) {
			found.hits = found.hits.filter(h => { const w = added.has(h.id) ? '追加済み' : pickerPinReasonOf(h.id); if (w === null) return false; pinWhy.set(h.id, w); return true; });
			found.total = found.hits.length;
		}
		if (!found.query) {
			out.hidden = true; out.innerHTML = ''; count.textContent = '';
			input.setAttribute('aria-expanded', 'false');
			searchUi = { active: -1, ids: [] };
			paintSearchActive();
			return;
		}
		out.hidden = false;
		input.setAttribute('aria-expanded', 'true');
		count.textContent = '候補（' + found.total + '件）';
		if (found.total === 0) {
			out.innerHTML = '<p class="usd-tsearch-none">一致するスキルはありません</p>';
			searchUi = { active: -1, ids: [] };
			paintSearchActive();
			return;
		}
		const keep = out.scrollTop;
		out.innerHTML = found.hits.map((h, i) => {
			// ピン止めの検索: 追加済みも、ほかの選べない行と同じ形（灰色・取り消し線・右に理由）。押せる行は＋の輪だけ（追加候補の状態は無い）
			if (pin) {
				const why = pinWhy.get(h.id) || '';
				return '<div class="usd-row usd-tsearch-row' + (why ? ' usd-tsearch-row--excluded' : ' usd-tsearch-row--pick') + '" role="option" id="usd-tsearch-opt-' + i + '" data-skill-id="' + esc(h.id) + '"' +
					(why ? ' aria-disabled="true"' : ' data-usd-act="search-pick" aria-selected="false"') + '>' +
					'<span class="usd-tsearch-mark" aria-hidden="true">' + (why ? '' : '+') + '</span>' +
					'<span class="usd-tsearch-name">' + boldSkillNameMatch(h.name, h.at, found.query.length) + '</span>' +
					(why ? '<span class="usd-tsearch-side">' + esc(why) + '</span>' : '') +
				'</div>';
			}
			const isAdded = added.has(h.id);
			const blocked = !isAdded && isPickerBlocked(h.id);
			const queued = !isAdded && !blocked && picker.checked.has(h.id);
			const cls = isAdded ? ' usd-tsearch-row--added' : blocked ? ' usd-tsearch-row--excluded' : ' usd-tsearch-row--pick' + (queued ? ' usd-tsearch-row--queued' : '');
			const mark = (isAdded || blocked) ? '' : (queued ? '✓' : '+');
			const side = isAdded ? '追加済み' : blocked ? pickerShortReasonOf(h.id) : (queued ? '追加候補' : '');
			return '<div class="usd-row usd-tsearch-row' + cls + '" role="option" id="usd-tsearch-opt-' + i + '" data-skill-id="' + esc(h.id) + '"' +
				((isAdded || blocked) ? ' aria-disabled="true"' : ' data-usd-act="search-pick" aria-selected="' + queued + '"') + '>' +
				'<span class="usd-tsearch-mark" aria-hidden="true">' + mark + '</span>' +
				'<span class="usd-tsearch-name">' + boldSkillNameMatch(h.name, h.at, found.query.length) + '</span>' +
				(side ? '<span class="usd-tsearch-side">' + esc(side) + '</span>' : '') +
			'</div>';
		}).join('');
		out.scrollTop = keep;
		searchUi.ids = found.hits.map(h => h.id);
		if (searchUi.active >= searchUi.ids.length) searchUi.active = -1;
		paintSearchActive();
	}

	/** 追加候補の欄（札＝名前の右に外す「×」）と、下の帯の「追加（N種）」 */
	function renderSearchTray() {
		const tray = q(pickerEl, 'search-tray-in');
		if (!tray) return;
		const ids = Array.from(picker.checked);
		tray.innerHTML = '<span class="usd-tsearch-tray-label" aria-hidden="true">追加候補</span>' + (ids.length
			? ids.map(id => {
				const s = findSkill(id);
				const name = s ? s.name : id;
				return '<span class="usd-tsearch-chip" role="listitem" data-skill-id="' + esc(id) + '">' +
					'<span class="usd-tsearch-chip-name">' + esc(name) + '</span>' +
					'<button type="button" class="usd-tsearch-chip-x" data-usd-act="search-remove" data-skill-id="' + esc(id) + '" aria-label="' + esc(name) + 'を追加候補から外す">×</button>' +
				'</span>';
			}).join('')
			: '<span class="usd-tsearch-tray-empty">候補を押すと、ここに並びます</span>');
		updatePickerCommitState();
	}

	/** ↑↓で移った行の印（内側の枠）と aria-activedescendant */
	function paintSearchActive() {
		const input = q(pickerEl, 'search-input');
		const out = q(pickerEl, 'search-results');
		if (!input || !out) return;
		const rows = out.querySelectorAll('.usd-tsearch-row');
		rows.forEach((r, i) => r.classList.toggle('usd-tsearch-row--active', i === searchUi.active));
		const cur = searchUi.active >= 0 ? rows[searchUi.active] : null;
		if (cur) {
			input.setAttribute('aria-activedescendant', cur.id);
			// 一覧の中だけを送る（scrollIntoView は小窓の外の画面まで動かすことがあるので使わない）
			const top = cur.offsetTop - out.clientTop, bottom = top + cur.offsetHeight;
			if (top < out.scrollTop) out.scrollTop = top;
			else if (bottom > out.scrollTop + out.clientHeight) out.scrollTop = bottom - out.clientHeight;
		} else input.removeAttribute('aria-activedescendant');
	}

	function onSearchKeydown(e) {
		const out = q(pickerEl, 'search-results');
		if (!out) return;
		const rows = Array.from(out.querySelectorAll('.usd-tsearch-row'));
		if (rows.length === 0) return;
		const step = (d) => {
			let i = searchUi.active;
			for (let k = 0; k < rows.length; k++) {
				i = (i + d + rows.length) % rows.length;
				if (rows[i].classList.contains('usd-tsearch-row--pick')) { searchUi.active = i; break; }
			}
			paintSearchActive();
		};
		if (e.key === 'ArrowDown') { e.preventDefault(); step(1); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
		else if (e.key === 'Enter') {
			// 日本語の変換を確定する Enter では入れない
			if (e.isComposing || e.keyCode === 229) return;
			const cur = searchUi.active >= 0 ? rows[searchUi.active] : null;
			if (!cur || !cur.classList.contains('usd-tsearch-row--pick')) return;
			e.preventDefault();
			if (picker.mode === 'pin') pinSearchSkill(cur.getAttribute('data-skill-id'));
			else enqueueSearchSkill(cur.getAttribute('data-skill-id'));
		}
	}

	/* ---- ピン止めするスキルを探す（「テキストで検索」の部品を使う picker.mode === 'pin'） ---- */
	/** 「テキストで検索」の部品を使うモードか（テキストで検索・ピン止めの検索） */
	function isSearchPickerMode() { return picker.mode === 'search' || picker.mode === 'pin'; }
	/** ピン止めの検索の行の理由（'' … 選べる／文字 … 選べない理由／null … 候補に出さない）。決めるのは呼び出し側（picker.onAdd.reasonOf） */
	function pickerPinReasonOf(skillId) {
		const o = picker.onAdd;
		if (!o || typeof o.reasonOf !== 'function') return '';
		const w = o.reasonOf(skillId);
		return w === null || w === undefined ? null : String(w);
	}
	/** 選べる行を押した（Enter も）。小窓を閉じてから、呼び出し側のピン止め（picker.onAdd.pin）を呼ぶ */
	function pinSearchSkill(skillId) {
		if (!skillId || picker.excludeIds.indexOf(skillId) !== -1 || pickerPinReasonOf(skillId) !== '') return;
		const o = picker.onAdd;
		picker.onAdd = null;
		closePicker({ picked: true });
		if (o && typeof o.pin === 'function') o.pin(skillId);
	}
	/**
	 * ピン止めするスキルを探す小窓を開く。opts … { addedIds: ②に追加済みのスキル（「追加済み」の行）, reasonOf(id) → ''｜理由の文｜null, pin(id), onClose() … 選ばずに閉じたとき }。
	 * 小窓はオススメサポの小窓の上に重ねる（data-usd-picker-over）
	 */
	function openPinSearchPicker(opts) {
		const o = opts || {};
		openPicker('pin', o.addedIds || [], { reasonOf: o.reasonOf, pin: o.pin, onClose: o.onClose });
	}
	/** ピン止めするスキルを探す小窓が開いているか（オススメサポの Esc がこの小窓に譲るため） */
	function isPinSearchPickerOpen() { return !!pickerEl && !pickerEl.hidden && picker.mode === 'pin'; }

	/** 候補を押したとき（Enter も）。追加候補の欄に入れる。もう入っていれば、欄の札を光らせて見える位置へ送るだけ */
	function enqueueSearchSkill(skillId) {
		if (!skillId || picker.excludeIds.indexOf(skillId) !== -1 || isPickerBlocked(skillId)) return;
		const idx = searchUi.ids.indexOf(skillId);
		if (idx >= 0) searchUi.active = idx;
		if (!picker.checked.has(skillId)) {
			picker.checked.add(skillId);
			renderSearchResults();
		} else paintSearchActive();
		const tray = q(pickerEl, 'search-tray-in');
		const chip = tray ? Array.from(tray.querySelectorAll('.usd-tsearch-chip')).find(c => c.getAttribute('data-skill-id') === skillId) : null;
		if (!chip) return;
		chip.classList.remove('usd-tsearch-chip--flash');
		void chip.offsetWidth;   // アニメーションを最初からかけ直す
		chip.classList.add('usd-tsearch-chip--flash');
		const top = chip.offsetTop - tray.offsetTop, bottom = top + chip.offsetHeight;
		if (top < tray.scrollTop) tray.scrollTop = top;
		else if (bottom > tray.scrollTop + tray.clientHeight) tray.scrollTop = bottom - tray.clientHeight;
	}

	/** 札の「×」。欄から外す。押した「×」が消えるので、フォーカスは隣の札の「×」へ（無ければ入力欄） */
	function dequeueSearchSkill(skillId, btn) {
		if (!picker.checked.has(skillId)) return;
		const ids = Array.from(picker.checked);
		const at = ids.indexOf(skillId);
		const hadFocus = !!btn && global.document.activeElement === btn;
		picker.checked.delete(skillId);
		renderSearchResults();
		if (!hadFocus) return;
		const rest = Array.from(q(pickerEl, 'search-tray-in').querySelectorAll('.usd-tsearch-chip-x'));
		focusNoScroll(rest[Math.min(at, rest.length - 1)] || q(pickerEl, 'search-input'));
	}

	/** 低効果の除外のON／OFF。ONにしたとき、一覧から外れたスキルのチェックは外す（見えないチェックを足してしまわないため） */
	function togglePickerLowEffect(on) {
		pickerLowOff = !!on;
		if (pickerLowOff) Array.from(picker.checked).forEach(id => { if (isLowEffectSkill(id)) picker.checked.delete(id); });
		renderPickerResults();
	}

	/** 中団・後方の除外のON／OFF。ONにしたとき、一覧から外れたスキルのチェックは外す */
	function togglePickerPosition(on) {
		pickerPosOff = !!on;
		if (pickerPosOff) Array.from(picker.checked).forEach(id => { if (positionSkillIds.has(id)) picker.checked.delete(id); });
		renderPickerResults();
	}

	function togglePickerSelectAll(checked) {
		const filtered = getFilteredPickerPool();
		filtered.forEach(s => { if (checked) picker.checked.add(s.id); else picker.checked.delete(s.id); });
		renderPickerResults();
	}

	function onPickerCheck(skillId, checked) {
		// 除外中の行にはチェックを入れさせない。除外中の行のチェックは無効にしてあるので、
		// ここへは通常は来ない。**押せてしまう経路があっても足さない**ための保険。
		if (checked && isPickerCheckBlocked(skillId)) { renderPickerResults(); return; }
		if (checked) picker.checked.add(skillId); else picker.checked.delete(skillId);
		// 一覧は作り直さない（チェックだけの操作でフォーカスを飛ばさない）ので、
		// フッターの数だけをここで更新する。
		updatePickerCommitState();
	}

	/**
	 * フッターの表示を、いまのチェック状態と「追加済みの総数」に合わせる。
	 *
	 * 2つの数は意味が違うので、出す場所も分けてある。
	 *   脇の「XXX種選択」   … picker.checked ＝ これから足すぶん（まだ足していない）
	 *   ボタンの「XXX種追加済み」… picker.excludeIds ＝ 編集中のセットに入っている総数。
	 *                              背後の「追加済みスキル（XXX種）」と必ず同じ数になる
	 * excludeIds は開くときに編集中のセットの中身をそのまま受け取り、足すたびに伸びるので、
	 * その長さが「いま何種入っているか」になる（一覧には出さないIDでもあるので二重に数えない）。
	 * 背後の見出しと数が重複して見えるが、**スマホでは背後が隠れて片方しか見えない**ため、
	 * ボタン側にも総数を出す意味がある。
	 * どちらも「表示中を全て選択」の隣の件数（絞り込み結果の総数）とは別のもの。
	 *
	 * 確定ボタンを持つモードはどれも同じ集合を使うので、モードでは分けない。
	 * 0種のときは押しても何も足されなかったので、ボタンごと止めて理由を数で示す。
	 */
	function updatePickerCommitState() {
		if (!pickerEl) return;
		const n = picker.checked.size;
		const label = q(pickerEl, 'picker-checked-count');
		// テキストで検索は、数をボタンの中に「追加（N種）」で出す（0種でも数を出す・押せない）。左の「N種選択」は出さない
		const isSearch = picker.mode === 'search';
		if (label) { label.textContent = n + '種選択'; label.hidden = isSearch; }
		const btn = q(pickerEl, 'picker-commit');
		if (!btn) return;
		btn.disabled = (n === 0);
		if (isSearch) { btn.textContent = '追加（' + n + '種）'; return; }
		// まだ1種も入っていないうちは「（0種追加済み）」を出さない（数える意味がない）。
		// 375px では1行に収まらないので、折り返しは「追加済み」の括弧の中では起こさず、
		// 見出しとの境目で起こす（span 側を nowrap にしてある）。
		const added = picker.excludeIds.length;
		btn.innerHTML = PICKER_COMMIT_LABEL + (added > 0
			? '<span class="usd-foot-added">（' + added + '種追加済み）</span>' : '');
	}

	/**
	 * チェックしたスキルを、開いた側の受け皿へ足す。
	 * 確定ボタンを持つモード（PICKER_MODES の commit: true）はどれもここへ合流するので、
	 * 「一度に2種以上足したらUndoに積む」の判定もここ1か所で済む。
	 *
	 * 受け皿（openPicker の第3引数）は次の形のオブジェクトで渡す:
	 *   { scope, add(ids)->実際に足したIDの配列, remove(ids)->真偽, probe()->文字列 }
	 * 関数をそのまま渡す旧い形も受け付けるが、その場合はUndoに積まない（戻し方が分からないため）。
	 */
	function addCheckedSkills() {
		if (picker.checked.size === 0) { toast('スキルにチェックを入れてください'); return; }
		// 本育成で得るスキル（「本育成編成」が ON のセット）とレース条件に合わないスキルは、どの経路からも足さない（保険）
		const ids = Array.from(picker.checked).filter(id => !isPickerCheckBlocked(id));
		if (ids.length === 0) { picker.checked.clear(); renderPickerResults(); renderPasteReport(); return; }
		const sink = picker.onAdd;
		const undoable = sink && typeof sink === 'object' && typeof sink.add === 'function';
		// 足す前の姿を控えておく。実際に何種足りたかは足してみないと分からないので、
		// pushUndo は足したあとに回し、戻るべき姿は baseline として渡す（契約どおり）。
		const baseline = undoable ? sink.probe() : null;
		const added = undoable
			? (sink.add(ids) || [])
			: (typeof sink === 'function' ? (sink(ids), []) : []);
		picker.excludeIds = picker.excludeIds.concat(ids);
		picker.checked.clear();
		renderPickerResults();
		// 貼り付けの照合結果は消さずに残し、「追加済み」として見えるようにする
		// （まだ処理していない要確認の行が消えてしまわないように）。
		renderPasteReport();
		if (undoable && added.length >= UNDO_MIN_BULK_ADD) {
			// 取り消し側は「戻しました」の型を使わない。追加のUndoは結果として消えるので、
			// 「戻しました」だと逆の意味に読めるため（削除系とは別の言い回しにする）。
			pushUndo({
				scope: sink.scope,
				baseline: baseline,
				doneLabel: added.length + '種を追加しました',
				notice: (sink.addNotice && PICKER_NOTICE_LABELS[picker.mode]) ? PICKER_NOTICE_LABELS[picker.mode] + ' ' + added.length + '種を追加しました' : undefined,
				undoneLabel: '追加した' + added.length + '種を取り消しました',
				available: sink.available,
				probe: () => sink.probe(),
				apply: () => sink.remove(added.slice())
			});
		}
	}

	function emptyTagSet() {
		const tags = {};
		TAG_AXES.forEach(axis => { tags[axis.key] = []; });
		return tags;
	}

	/* ------------------------------------------------------------
	 * 一括貼り付けのUI
	 * ------------------------------------------------------------ */
	/**
	 * 照合済みの行を報告に載せ、確定してよい行をその場で選択状態に入れる。
	 * 「リストを貼り付けて追加」（runPasteMatch）と「画像から読み取る」（openSkillRowsPicker）の共通の後処理。
	 *
	 * - kind === 'exact' の行は選択に入れる。
	 * - 貼り付けでは距離1の候補は必ず利用者に選ばせる（自動採用しない）。
	 * - 画像の読み取りでは、外の照合が `autoAccepted: true` を付けた行（許容距離内で一意に当たった行）も
	 *   選択に入れる（製品の bestCandidate() と同じ規則）。
	 *   その行は kind が 'review' のままなので、報告では「完全一致ではない行（内容をご確認ください）」として
	 *   上部に並び、チェックが入った状態で出る＝既存の usd-paste-approx の見せ方をそのまま使う。
	 *   貼り付けの行には autoAccepted が無いので、貼り付けの挙動は変わらない。
	 */
	function applyPasteRows(rows) {
		pasteRows = rows || [];
		pasteRows.forEach(r => {
			const accept = r.kind === 'exact' || (r.autoAccepted === true && r.matchedId);
			if (!accept) return;
			r.chosenId = r.matchedId;
			// 本育成で得るスキル（「本育成編成」が ON のセット）とレース条件に合わないスキルは選択に入れない（報告に「追加しなかったもの」として数える）
			if (picker.excludeIds.indexOf(r.matchedId) === -1 && !isPickerBlocked(r.matchedId)) picker.checked.add(r.matchedId);
		});
		renderPasteReport();
		renderPickerResults();
	}

	function runPasteMatch() {
		const input = q(pickerEl, 'paste-input');
		const text = input ? input.value : '';
		if (!text.trim()) { toast('貼り付けたテキストがありません'); return; }
		const result = matchPastedSkillText(text, { searchableOnly: true });
		applyPasteRows(result.rows);
		const c = result.counts;
		toast(c.exact + '件が一致しました' + ((c.review + c.none) > 0 ? '／要確認 ' + (c.review + c.none) + '件' : '') + (c.error > 0 ? '／エラー ' + c.error + '件' : ''));
	}

	function clearPaste() {
		const input = q(pickerEl, 'paste-input');
		if (input) input.value = '';
		pasteRows = [];
		renderPasteReport();
	}

	function choosePasteCandidate(rowIndex, skillId) {
		const row = pasteRows[rowIndex];
		if (!row || !skillId) return;
		const prev = row.chosenId;
		row.chosenId = skillId;
		// 選び直した場合、前に選んでいたスキルを他の行も使っていなければ選択から外す
		if (prev && prev !== skillId) releaseIfUnused(prev);
		if (picker.excludeIds.indexOf(skillId) === -1 && !isPickerBlocked(skillId)) picker.checked.add(skillId);   // 本育成で得るもの・レース条件に合わないものは足さない
		renderPasteReport();
		renderPickerResults();
	}

	/* ============================================================
	 * 「名前を入れて探す」のサブ画面
	 *
	 * 要確認の行から開く。**スキルセットOCR（ocr モード）と「リストを貼り付けて追加」（paste モード）で同じ仕組み**を使い、
	 * 切り出し画像の有無だけを出し分ける。Deck 単体ページに OCR は無いが「リストを貼り付けて追加」はあるので、
	 * ここが core にある必要がある（special.html 側に置くと Deck 単体ページで使えない）。
	 *
	 * 報告（paste-report）と**入れ替え**で出す。行の中に埋め込むと、報告のスクロール領域（240px）の中に
	 * 入力欄と候補一覧が入ってしまい、スマホでキーボードが出たときに何も見えなくなる。
	 * ============================================================ */

	/** サブ画面と報告の表示を入れ替える。 */
	function togglePasteNameView(on) {
		if (!pickerEl) return;
		// モーダル右上の×は**サブ画面を開いている間だけ隠す**。
		// 開いている間、利用者には「いま操作しているこの行をやめる」ボタンに見えるが、実際には
		// モーダルごと閉じて読み取った結果が全部消える（読み取り直しは画像の選択からやり直し）。
		// ×そのものは無くさない。一覧の状態では閉じる手段として要る。
		// `.uma-icon-btn[hidden]` が css/common.css で display:none になるので hidden 属性で消える。
		const closeBtn = pickerEl.querySelector('[data-usd-act="picker-close"]');
		if (closeBtn) closeBtn.hidden = !!on;
		q(pickerEl, 'paste-name').hidden = !on;
		q(pickerEl, 'paste-report').hidden = !!on;
		const summary = q(pickerEl, 'paste-summary');
		// 要約は「何種読み取れたか」の話なので、名前を入れている間は引っ込める（縦の余地をあける）
		if (summary && summary.textContent) summary.hidden = !!on;
		// 貼り付け欄は paste モードのときだけ出ているので、開いている間は隠す
		const wrap = q(pickerEl, 'paste-input-wrap');
		if (wrap) wrap.hidden = on ? true : (picker.mode === 'ocr');
		// 確定のフッターは押し間違いのもとになるので、開いている間は畳む
		const spec = PICKER_MODES[picker.mode];
		q(pickerEl, 'picker-footer').hidden = on ? true : !(spec && spec.commit);
	}

	function openPasteNameFinder(rowIndex) {
		const row = pasteRows[rowIndex];
		if (!row) return;
		const area = pickerEl ? q(pickerEl, 'paste-report').querySelector('.usd-paste-scroll') : null;
		pasteName.row = rowIndex;
		pasteName.scroll = area ? area.scrollTop : 0;
		pasteName.composing = false;
		renderPasteNamePanel();
		togglePasteNameView(true);
		const input = q(pickerEl, 'find-input');
		if (input) focusNoScroll(input);
	}

	function closePasteNameFinder() {
		if (pasteName.timer) { clearTimeout(pasteName.timer); pasteName.timer = null; }
		const scroll = pasteName.scroll;
		pasteName = { row: -1, scroll: 0, composing: false, timer: null };
		if (!pickerEl) return;
		togglePasteNameView(false);
		q(pickerEl, 'paste-name').textContent = '';
		const area = q(pickerEl, 'paste-report').querySelector('.usd-paste-scroll');
		if (area && scroll) area.scrollTop = scroll;
	}

	/** サブ画面の枠を組み立てる（1回だけ）。候補の中身は renderPasteNameResults() が入れ替える。 */
	function renderPasteNamePanel() {
		const row = pasteRows[pasteName.row];
		if (!row || !pickerEl) return;
		const el = q(pickerEl, 'paste-name');
		const img = row.panelImage
			? '<img class="usd-name-img" data-usd-el="find-img" src="' + esc(row.panelImage) + '" alt="読み取り元のスキルパネル"' +
				(typeof pasteOptions.onShowPanel === 'function' ? ' data-usd-act="name-zoom"' : '') + '>'
			: '';
		el.innerHTML = '' +
			// 戻るは**サブ画面で唯一の目に見える戻り手段**なので、押せることが一目で分かる大きさにする
			// （下線付きの淡い小さな文字だと、押せる要素に見えない）。
			// 候補チップ（押すと確定）とも「開く」ボタンとも違う3つ目の形＝共通部品の二次ボタンを使う。
			'<div class="usd-name-head">' +
				'<button type="button" class="uma-btn uma-btn--secondary usd-name-back" data-usd-act="name-back">' +
					'<i data-lucide="arrow-left" class="w-4 h-4"></i><span>一覧へ戻る</span>' +
				'</button>' +
			'</div>' +
			(row.raw ? '<p class="usd-paste-hint usd-name-read">読み取った文字：「' + esc(row.raw) + '」</p>' : '') +
			img +
			'<label class="usd-name-label" for="usd-find-input">スキル名を入力すると候補が出ます</label>' +
			'<input type="text" id="usd-find-input" class="usd-input uma-input" data-usd-el="find-input" autocomplete="off" placeholder="名前の一部を入力（例：下り）">' +
			'<div class="usd-name-results" data-usd-el="find-results"></div>';
		refreshIcons(); // 戻るボタンの矢印（lucide）を実体化する
		const input = q(pickerEl, 'find-input');
		// 日本語入力の変換中は絞り込まない（未確定の文字で絞ると候補が目まぐるしく入れ替わる）。
		// compositionend のあとに input が来ない環境があるので、compositionend でも走らせる。
		input.addEventListener('compositionstart', () => { pasteName.composing = true; });
		input.addEventListener('compositionend', () => { pasteName.composing = false; schedulePasteNameSearch(); });
		input.addEventListener('input', (e) => {
			if (pasteName.composing || (e && e.isComposing)) return;
			schedulePasteNameSearch();
		});
		renderPasteNameResults();
	}

	function schedulePasteNameSearch() {
		if (pasteName.timer) clearTimeout(pasteName.timer);
		pasteName.timer = setTimeout(() => { pasteName.timer = null; renderPasteNameResults(); }, NAME_FIND_DEBOUNCE_MS);
	}

	/** 入力に応じた候補一覧。入力が空なら何も出さない。 */
	function renderPasteNameResults() {
		if (!pickerEl || pasteName.row < 0) return;
		const input = q(pickerEl, 'find-input');
		const out = q(pickerEl, 'find-results');
		if (!input || !out) return;
		const found = findSkillsByNameFragment(input.value, { searchableOnly: true });
		if (!found.query) { out.innerHTML = ''; return; }
		if (found.total === 0) {
			// その行を足さないときは、報告の「無視」で飛ばせる。
			out.innerHTML = '<p class="usd-paste-hint usd-name-none">一致するスキルがありません。入力に誤りがないかご確認ください。新しく追加されたスキルなど、このツールに収録されていないスキルの可能性もあります。</p>';
			return;
		}
		const excluded = new Set(picker.excludeIds);
		// 編成で得られるものも、条件での検索と違って**一覧からは消さない**。
		// 名前を打った本人には「その名前で合っていた」ことが分かるほうがよいので、
		// 追加済みと同じく、出したうえで選べなくする。
		const hidden = new Set(pickerHiddenIds);
		out.innerHTML = '<div class="usd-name-list">' +
			found.hits.map(h => excluded.has(h.id)
				// 追加済みのものも**一覧から消さない**（消すと「打ち間違えたのか」と迷うため）。
				// 出したうえで選べなくする＝自分の入力が正しかったことは確認できる。
				? '<span class="usd-name-hit usd-name-hit--added">' + esc(h.name) + '<span class="usd-name-added">追加済み</span></span>'
				: ((hidden.has(h.id) || isPickerRaceBlocked(h.id))   // レース条件に合わないものも同じく選べなくする
					? '<span class="usd-name-hit usd-name-hit--added">' + esc(h.name) + '<span class="usd-name-added">' + esc(pickerBlockReasonOf(h.id) || PICKER_EXCLUDED_REASON) + '</span></span>'
					: '<button type="button" class="usd-name-hit" data-usd-act="name-pick" data-skill-id="' + esc(h.id) + '">' + esc(h.name) + '</button>')
			).join('') + '</div>' +
			(found.more > 0 ? '<p class="usd-paste-hint">ほかにも候補があります（全' + found.total + '件）。もう少し入力すると絞り込めます。</p>' : '');
	}

	/** 候補を選んで確定する。格上げは候補チップと同じ既存の処理を使う。 */
	function pickPasteNameResult(skillId) {
		const rowIndex = pasteName.row;
		if (rowIndex < 0 || !skillId) return;
		closePasteNameFinder();
		choosePasteCandidate(rowIndex, skillId);
	}

	/** サブ画面の中の画像を押したとき。原寸で見せる作りは呼び出し元が持つ（special.html の .uma-overlay）。 */
	function zoomPasteNameImage() {
		const row = pasteRows[pasteName.row];
		if (!row || !row.panelImage) return;
		if (typeof pasteOptions.onShowPanel === 'function') pasteOptions.onShowPanel(row);
	}

	// そのスキルを参照している貼り付け行がもう無く、まだ追加もされていなければ選択を外す
	function releaseIfUnused(skillId) {
		if (!skillId) return;
		if (pasteRows.some(o => o.chosenId === skillId)) return;
		if (picker.excludeIds.indexOf(skillId) !== -1) return;
		picker.checked.delete(skillId);
	}

	function skipPasteRow(rowIndex) {
		if (rowIndex < 0 || rowIndex >= pasteRows.length) return;
		// 添字がずれるので、サブ画面が開いたままなら閉じる（通常は報告が隠れていて押せない）
		if (pasteName.row >= 0) closePasteNameFinder();
		const removed = pasteRows.splice(rowIndex, 1)[0];
		releaseIfUnused(removed.chosenId);
		renderPasteReport();
		renderPickerResults();
	}

	function renderPasteReport() {
		if (!pickerEl) return;
		const el = q(pickerEl, 'paste-report');
		if (!el) return;
		// 照合・候補の選び直し・行のスキップはどれも picker.checked を動かすので、
		// 貼り付けモードでもフッターの数を同じ関数で追従させる。
		updatePickerCommitState();
		if (pasteRows.length === 0) { el.innerHTML = ''; return; }

		/* この関数は報告を innerHTML で総入れ替えする。中にあるスクロール領域（.usd-paste-scroll）も
		作り直されるので、**何もしないと scrollTop が 0 に戻り**、要確認を上から順に選んでいけなくなる。
		   総入れ替えをやめて「変わった行だけ差し替える」形にはしない。候補を選んだ行は要確認から
		   「完全一致ではない行」へ**区画をまたいで移動する**うえ、行のボタンが持つ番号は
		   pasteRows の添字で、「無視する」が splice するたびに後ろが全部ずれるので、
		   結局どの道すべての行を描き直すことになる。
		   ここでは前後のスクロール位置を持ち越すだけにする。 */
		const bodyEl = q(pickerEl, 'picker-body');
		const keep = {
			inner: (el.querySelector('.usd-paste-scroll') || {}).scrollTop || 0,
			body: bodyEl ? bodyEl.scrollTop : 0
		};
		const restoreScroll = () => {
			const next = el.querySelector('.usd-paste-scroll');
			if (next && keep.inner) next.scrollTop = keep.inner;
			if (bodyEl && keep.body) bodyEl.scrollTop = keep.body;
		};

		// 「名前を入れて探す」を開くボタン。**すべての要確認・解決済みの行に出す。**
		// 画像を持つ行（スキルセットOCR）は画像も一緒に出すので、そのことが分かる名前にする。
		// 「押すと確定する」候補チップ（.usd-paste-cand）とは別のクラス（.usd-paste-panel＝押すと何かが開く）。
		const findBtn = (r, i) => '<button type="button" class="usd-paste-panel" data-usd-act="paste-find" data-row="' + i + '">' +
			(r.panelImage ? '画像を見て入力' : '入力して探す') + '</button>';

		const excluded = new Set(picker.excludeIds);
		const resolved = pasteRows.filter(r => r.chosenId);
		const pending = pasteRows.filter(r => (r.kind === 'review' || r.kind === 'none') && !r.chosenId);
		const errors = pasteRows.filter(r => r.kind === 'error');
		// 完全一致以外を採用した行は、元のテキストと違うことが分かるよう強調する。
		const approx = resolved.filter(r => r.kind !== 'exact');

		// 件数は「行数」ではなく「実際に選ばれたスキルの数」で数える。
		// 別々の行が同じスキルに行き着くことがあるため（候補選択で、既に
		// 完全一致していたスキルを選んだ場合など）、行数で出すと実際より多く見える。
		const resolvedIds = new Set(resolved.map(r => r.chosenId));
		const alreadyIds = new Set(resolved.filter(r => excluded.has(r.chosenId)).map(r => r.chosenId));
		// 本育成で得るため追加しなかったもの（「本育成編成」が ON のセットで、一致した行）。0種のときは出さない
		const blockedIds = new Set(resolved.filter(r => !excluded.has(r.chosenId) && isPickerExcluded(r.chosenId)).map(r => r.chosenId));
		// レース条件に合わないため追加しなかったもの（本育成の理由に当たるものは上で数えるので除く）。0種のときは出さない
		const raceBlockedIds = new Set(resolved.filter(r => !excluded.has(r.chosenId) && !isPickerExcluded(r.chosenId) && isPickerRaceBlocked(r.chosenId)).map(r => r.chosenId));
		const notAdded = blockedIds.size + raceBlockedIds.size;

		let html = '<div class="usd-paste-summary">' +
			'<span class="usd-paste-ok">選択 ' + (resolvedIds.size - notAdded) + '種</span>' +
			(alreadyIds.size > 0 ? '<span class="usd-paste-muted">（うち追加済み ' + alreadyIds.size + '種）</span>' : '') +
			(blockedIds.size > 0 ? '<span class="usd-paste-muted" data-usd-el="paste-blocked">本育成編成のため追加しなかったもの ' + blockedIds.size + '種</span>' : '') +
			(raceBlockedIds.size > 0 ? '<span class="usd-paste-muted" data-usd-el="paste-race-blocked">レース条件に合わないため追加しなかったもの ' + raceBlockedIds.size + '種</span>' : '') +
			(pending.length > 0 ? '<span class="usd-paste-warn">要確認 ' + pending.length + '件</span>' : '') +
			(errors.length > 0 ? '<span class="usd-paste-err">エラー ' + errors.length + '件</span>' : '') +
		'</div>';
		if (resolvedIds.size - notAdded > alreadyIds.size) {
			html += '<p class="usd-paste-hint">下の「チェックしたスキルを追加」を押すと確定します。</p>';
		}

		html += '<div class="usd-paste-scroll">';

		if (approx.length > 0) {
			html += '<p class="usd-paste-label">完全一致ではない行（内容をご確認ください）</p>';
			approx.forEach(r => {
				const i = pasteRows.indexOf(r);
				// 他の行と同じスキルに行き着いた場合は、選び間違いに気づけるよう知らせる
				const sameRow = resolved.find(o => o !== r && o.chosenId === r.chosenId);
				const others = r.candidates.filter(c => c.id !== r.chosenId);
				html += '<div class="usd-paste-row usd-paste-approx">' +
					'<div class="usd-paste-head">' +
						'<span><span class="usd-paste-raw">' + esc(r.raw) + '</span>' +
						'<span class="usd-paste-arrow">→</span>' +
						// 選んだスキルの名前は説明の小窓のボタン（下線）。文字は「選んだもの」の色のまま（分類の色は付けない。要確認の黄色の地の上に載るため）
						'<button type="button" class="usd-paste-picked" data-usd-info="' + esc(r.chosenId) + '">' + esc(getSkillName(r.chosenId)) + '</button></span>' +
						'<span class="usd-paste-acts">' + findBtn(r, i) +
							'<button type="button" class="usd-paste-skip" data-usd-act="paste-skip" data-row="' + i + '">取り消す</button>' +
						'</span>' +
					'</div>' +
					(sameRow ? '<div class="usd-paste-hint">「' + esc(sameRow.raw) + '」と同じスキルです</div>' : '') +
					(others.length > 0
						? '<div class="usd-paste-cands"><span class="usd-paste-hint">選び直す：</span>' +
							others.map(c => '<button type="button" class="usd-paste-cand" data-usd-act="paste-pick" data-row="' + i + '" data-skill-id="' + esc(c.id) + '">' + esc(c.name) + '</button>').join('') +
						'</div>'
						: '') +
				'</div>';
			});
		}

		if (pending.length > 0) {
			html += '<p class="usd-paste-label">要確認（' + pending.length + '件）</p>';
			pending.forEach(r => {
				const i = pasteRows.indexOf(r);
				html += '<div class="usd-paste-row">' +
					'<div class="usd-paste-head">' +
						'<span class="usd-paste-raw">' + esc(r.raw) + '</span>' +
						'<span class="usd-paste-acts">' + findBtn(r, i) +
							'<button type="button" class="usd-paste-skip" data-usd-act="paste-skip" data-row="' + i + '">無視する</button>' +
						'</span>' +
					'</div>';
				// 候補がある行はチップを並べる。候補が無い行には**何も置かない**（「入力して探す」だけ。
				// 読み違いをそのまま登録させる近道を作らないため）。
				if (r.candidates.length > 0) {
					html += '<div class="usd-paste-cands"><span class="usd-paste-hint">近いスキル：</span>' +
						r.candidates.map(c =>
							'<button type="button" class="usd-paste-cand" data-usd-act="paste-pick" data-row="' + i + '" data-skill-id="' + esc(c.id) + '">' + esc(c.name) + '</button>'
						).join('') + '</div>';
				}
				html += '</div>';
			});
		}

		if (errors.length > 0) {
			html += '<p class="usd-paste-label">エラー（' + errors.length + '件）</p>';
			errors.forEach(r => {
				html += '<div class="usd-paste-row usd-paste-error">' +
					'<div class="usd-paste-raw">' + esc(r.raw) + '</div>' +
					'<div class="usd-paste-hint">' + esc(r.reason) + '</div>' +
				'</div>';
			});
		}

		html += '</div>';
		el.innerHTML = html;
		attachSkillInfoIn(el, (id) => ({ skillId: id, trigger: 'self' }));
		restoreScroll();
	}

	/**
	 * スキル選択モーダルを開く（ツール非依存）。
	 * existingSkillIds: 既に選択済みで一覧から除外したいID
	 * onAdd: 追加が押されたときに呼ばれる。引数は追加されたIDの配列。
	 */
	function openPicker(mode, existingSkillIds, onAdd) {
		ensurePicker();
		picker.mode = PICKER_MODES[mode] ? mode : 'filter';
		// **絞り込みのチェック（pickerFilters）はここで消さない**。
		// 開き直したときも前に入れた条件のまま出す。**選択肢パネルの開閉と同じ寿命**
		// （どちらもモジュールの変数＝ページを開いている間だけ）。
		// **チェックしたスキル（picker.checked）は別**で、こちらは毎回空に戻す ――
		// 追加は閉じる前に確定しているので、持ち越すと「もう入っているものにチェックが付いたまま」になる。
		picker.checked = new Set();
		picker.excludeIds = (existingSkillIds || []).slice();
		picker.onAdd = onAdd;
		pickerLowOff = false;   // 低効果の除外は小窓を閉じたら既定のOFFに戻る（保存しない）
		pickerPosOff = true;    // 中団・後方の除外は既定のONに戻る（保存しない）
		if (skillEffectState.status !== 'ok') { const lp = loadSkillEffectLevels(); if (lp) lp.then(() => { if (pickerEl && !pickerEl.hidden) renderPickerResults(); }); }
		// 「サポカ外」の一覧。条件で検索を開いたときに1回だけ読む（失敗したら次に開いたときにもう一度）。読めたら描き直す
		if (picker.mode === 'filter' && nonSupportState.status !== 'ok') { const np = loadNonSupportSkills(); if (np) np.then(() => { if (pickerEl && !pickerEl.hidden) renderPickerResults(); }); }
		pasteRows = [];
		// 呼び出し元の口はモードをまたいで残さない。openSkillRowsPicker がこの後で入れ直す
		pasteOptions = {};
		// 「名前を入れて探す」も開いたままにしない（モードを変えたら報告ごと作り直すため）
		if (pasteName.timer) clearTimeout(pasteName.timer);
		pasteName = { row: -1, scroll: 0, composing: false, timer: null };
		const nameEl = q(pickerEl, 'paste-name');
		if (nameEl) { nameEl.hidden = true; nameEl.textContent = ''; }
		q(pickerEl, 'paste-report').hidden = false;
		// サブ画面を開いたまま閉じられていた場合に備えて、×を出し直す
		const closeBtnReset = pickerEl.querySelector('[data-usd-act="picker-close"]');
		if (closeBtnReset) closeBtnReset.hidden = false;
		const pasteInput = q(pickerEl, 'paste-input');
		if (pasteInput) pasteInput.value = '';

		const spec = PICKER_MODES[picker.mode];
		q(pickerEl, 'picker-title').textContent = spec.title;
		syncPickerRosterSel();
		// ocr モードは paste の枠を借りる（貼り付け欄だけ隠す）。要約は openSkillRowsPicker が入れる
		const isOcr = picker.mode === 'ocr';
		// ピン止めの検索は「テキストで検索」と同じ組み方（data-usd-mode="search" の寸法）で、追加候補の欄だけ出さない。オススメサポの小窓の上に重ねる
		const isPin = picker.mode === 'pin';
		q(pickerEl, 'picker-panel').setAttribute('data-usd-mode', isPin ? 'search' : picker.mode);
		if (isPin) pickerEl.setAttribute('data-usd-picker-over', '1'); else pickerEl.removeAttribute('data-usd-picker-over');
		q(pickerEl, 'mode-filter').hidden = picker.mode !== 'filter';
		q(pickerEl, 'mode-paste').hidden = !(picker.mode === 'paste' || isOcr);
		q(pickerEl, 'mode-passive').hidden = picker.mode !== 'passive';
		// テキストで検索: 開くたびに入力も欄も空から（欄＝picker.checked は上で空にしている）
		q(pickerEl, 'mode-search').hidden = !isSearchPickerMode();
		q(pickerEl, 'search-tray').hidden = isPin;
		const searchInput = q(pickerEl, 'search-input');
		searchInput.value = '';
		searchUi = { active: -1, ids: [] };
		q(pickerEl, 'search-results').scrollTop = 0;
		q(pickerEl, 'paste-input-wrap').hidden = isOcr;
		const summaryEl = q(pickerEl, 'paste-summary');
		summaryEl.hidden = true;
		summaryEl.textContent = '';
		// 確定ボタンを使わないモード（緑スキル・ピン止めの検索）は、フッターごと畳む。
		q(pickerEl, 'picker-commit').hidden = !spec.commit;
		q(pickerEl, 'picker-footer').hidden = !spec.commit;

		pickerEl.hidden = false;
		syncModalScrollLock();
		bindSearchFit();
		fitSearchPicker();
		// 幅が確定するのは hidden を外したあとなので、タブの段数の判定もここで行う。
		resetPickerFilterUi();
		renderPickerResults();
		renderPasteReport();
		refreshIcons();
		// 貼り付け欄へ focus を当てるのは、マウスで開いたときだけ（タッチ・ペンではキーボードが出てしまう）
		const focusTarget = picker.mode === 'paste' ? pasteInput : isSearchPickerMode() ? searchInput : null;
		if (focusTarget && openedByMouse()) focusNoScroll(focusTarget);
	}

	// 条件でスキルを検索（8軸フィルター）。
	function openSkillPicker(existingSkillIds, onAdd) { openPicker('filter', existingSkillIds, onAdd); }
	// リストを貼り付けて追加（貼り付けたテキストとマスターの照合）。
	function openTextSkillPicker(existingSkillIds, onAdd) { openPicker('paste', existingSkillIds, onAdd); }
	// 緑スキルを追加（パッシブを名前で選ぶ）。
	function openPassiveSkillPicker(existingSkillIds, onAdd) { openPicker('passive', existingSkillIds, onAdd); }
	// テキストで検索（スキル名の一部を打って探し、追加候補の欄に並べてまとめて足す）。
	function openTextSearchPicker(existingSkillIds, onAdd) { openPicker('search', existingSkillIds, onAdd); }

	/**
	 * 外で照合を済ませた行を受け取って、候補の選択と確定だけをするモーダルを開く（スキルセットOCR）。
	 *
	 * @param existingSkillIds 既に入っているID（一覧から除外）
	 * @param onAdd            openPicker と同じ受け皿（{scope, add, remove, probe} か fn(ids)）
	 * @param rows             matchPastedSkillText() の rows と同じ形:
	 *                         { raw, norm, kind:'exact'|'review'|'none'|'error', matchedId, matchedName,
	 *                           candidates:[{id,name,distance}], reason?, autoAccepted? }
	 *                         autoAccepted:true の 'review' 行は選択に入った状態で出る（applyPasteRows）。
	 * @param options          省略可。`{ onShowPanel(row) }` を渡すと、**`row.panelImage` を持つ行にだけ**
	 *                         「画像を見る」ボタンを出し、押されたらその行を渡して呼ぶ。
	 *                         **core 自身は画像を描かない。** 表示は呼び出し元（special.html が既存の
	 *                         `.uma-overlay` で出す。z-index 111 ＞ このモーダルの 80）。
	 * @param summary          { white, gold } 省略可。white＝確認なしで採用した白の種数（直下の「選択 N件」と
	 *                         一致する）、gold＝金の種数（読みの揺れで1〜2多く出るので「約」を付けて出す）。
	 *                         文面は formatRowsSummary。読み取れなかったパネルの数はここでは扱わない（区画ごと special.html が持つ）。
	 *                         タブごとの内訳や設定数は利用者向けには出さない（開発ログだけ）。
	 *
	 * 照合そのものはここで行わない。この関数は Deck 側の照合（normalizeSkillText。混同マップ無し）を通さないので、
	 * common.js 側で CHAR_CONFUSION_MAP を効かせた結果をそのまま見せられる。
	 */
	function openSkillRowsPicker(existingSkillIds, onAdd, rows, summary, options) {
		openPicker('ocr', existingSkillIds, onAdd);
		pasteOptions = options || {};
		const text = formatRowsSummary(summary);
		const summaryEl = q(pickerEl, 'paste-summary');
		summaryEl.textContent = text;
		summaryEl.hidden = !text;
		applyPasteRows(Array.isArray(rows) ? rows.slice() : []);
	}

	/**
	 * 読み取りの要約の文面（確定した文面。**ここで勝手に変えない**。C-24）。
	 *   1. 通常時（白N・金M）: 「白スキル N種を読み取りました。金スキル（約M種）は対象外です。」
	 *   2. 金0件:             「白スキル N種を読み取りました。」
	 *   3. 白0件＋金N件:      3行
	 * 「白スキル」はゲーム内の色の呼び名。「取り込む」は Deck への受け渡しの意味に固定されているので使わない
	 * （ピッカーの動詞は「追加」）。「対象外」は Deck の取り込み結果で既にスキルに対して使われている語。
	 *
	 * 利用者向けの文言では、この画面の1つ1つのスキルの表示を**スキルパネル**と呼ぶ（「カード」「枚」は使わない）。
	 * **読み取れなかったパネルの数は出さない**（「N個足りない」と読まれ続けるため）。読み取れなかったパネルは
	 * **画像を並べて見せる**。区画と文面は special.html（`#deck-ocr-panels`）が持つ。
	 * @returns {string} 要約の文面（複数行）。要約が無いときは空文字
	 */
	function formatRowsSummary(s) {
		if (!s) return '';
		const n = typeof s.white === 'number' ? s.white : 0;
		const m = typeof s.gold === 'number' ? s.gold : 0;
		const lines = [];
		if (n === 0 && m > 0) {
			lines.push('金スキル（約' + m + '種）が見つかりましたが、白スキルはありませんでした。');
			lines.push('金スキルは対象外です。金スキルに対応する白スキルを探す機能は、まだありません。');
			lines.push('白スキルは「テキストで検索」または「条件で検索」から追加してください。');
		} else {
			lines.push('白スキル ' + n + '種を読み取りました。' + (m > 0 ? '金スキル（約' + m + '種）は対象外です。' : ''));
		}
		return lines.join('\n');
	}

	function closePicker(how) {
		// ピン止めの検索を選ばずに閉じたときは、呼び出し側へ知らせる（開いたアイコンへフォーカスを戻す）
		const wasOpen = !!pickerEl && !pickerEl.hidden;
		const pinClose = wasOpen && picker.mode === 'pin' && !(how && how.picked) && picker.onAdd && typeof picker.onAdd.onClose === 'function' ? picker.onAdd.onClose : null;
		if (pickerEl) pickerEl.hidden = true;
		if (pinClose) pinClose();
		syncModalScrollLock();
		fitSearchPicker();
	}

	/* ---- 「テキストで検索」の小窓を見える高さに合わせる ----
	 * iPhone の Safari はキーボードが出てもレイアウトの高さ（100dvh）を変えず、見える範囲（visualViewport の height・offsetTop）だけが縮む。
	 * そのままでは小窓の下（追加候補の欄・追加のボタン）がキーボードの裏に入るので、スマホ幅（640px 以下）のこのモードだけ、
	 * 小窓の器（.usd-modal）を見える範囲に合わせる（上端＝offsetTop・高さ＝height）。中の寸法は CSS（一覧が先に 3行まで縮み、欄は 1段＋半分まで）。
	 * Deck の引き出し（special の中の iframe）の中では、iframe の中の visualViewport はキーボードで縮まないことがあるので、
	 * 親のページの visualViewport と iframe の重なりを iframe の中の座標で使う。親が読めないときは合わせない。PC 幅は合わせない */
	const SEARCH_FIT_MQ = '(max-width: 640px)';
	let searchFitBound = false;
	function searchViewportBox() {
		const w = global;
		let inFrame = false;
		try { inFrame = w.parent && w.parent !== w; } catch (e) { inFrame = true; }
		if (inFrame) {
			let fe = null, pvv = null, rect = null;
			try { fe = w.frameElement; pvv = fe ? w.parent.visualViewport : null; rect = fe ? fe.getBoundingClientRect() : null; } catch (e) { return null; }
			if (!fe || !pvv || !rect) return null;
			const top0 = rect.top + (fe.clientTop || 0);
			const top = Math.max(0, pvv.offsetTop - top0);
			const bottom = Math.min(w.innerHeight, pvv.offsetTop + pvv.height - top0);
			return bottom - top > 0 ? { top: top, h: bottom - top } : null;
		}
		const vv = w.visualViewport;
		return vv ? { top: vv.offsetTop, h: vv.height } : { top: 0, h: w.innerHeight };
	}
	function fitSearchPicker() {
		if (!pickerEl) return;
		const on = !pickerEl.hidden && isSearchPickerMode() && typeof global.matchMedia === 'function' && global.matchMedia(SEARCH_FIT_MQ).matches;
		const box = on ? searchViewportBox() : null;
		const s = pickerEl.style;
		if (!box) {
			if (pickerEl.hasAttribute('data-usd-fit')) { pickerEl.removeAttribute('data-usd-fit'); s.top = ''; s.height = ''; s.bottom = ''; }
			return;
		}
		pickerEl.setAttribute('data-usd-fit', 'vv');
		s.top = box.top + 'px';
		s.height = box.h + 'px';
		s.bottom = 'auto';
	}
	function bindSearchFit() {
		if (searchFitBound) return;
		searchFitBound = true;
		const w = global;
		const on = (t) => { if (t && typeof t.addEventListener === 'function') { t.addEventListener('resize', fitSearchPicker); t.addEventListener('scroll', fitSearchPicker); } };
		w.addEventListener('resize', fitSearchPicker);
		on(w.visualViewport);
		let pvv = null;
		try { if (w.parent && w.parent !== w && w.frameElement) pvv = w.parent.visualViewport; } catch (e) { pvv = null; }
		if (pvv) on(pvv);
	}

	/* ---- .usd-modal を開いている間、後ろのページのスクロールを止める ----
	 * core の .usd-modal を使う小窓すべて（スキルを選ぶ小窓の各モード・オススメサポ・脚質オススメ・Deck の自前の読み取り結果の小窓）にかかる。
	 *   - 開いている間 html・body に overflow: hidden・overscroll-behavior: none（.usd-modal-open）。小窓の器・本文には overscroll-behavior
	 *   - body を今の位置で固定する（position: fixed; top: -スクロール量）。閉じたら戻し、ページの位置も開く前に戻す
	 *     （iPhone の Safari では body の overflow: hidden がすり抜けることがあるため）
	 *   - 小窓の中の touchmove を passive: false で見張り、送れる箱の中でまだその向きに送れるときだけ通す。それ以外は preventDefault
	 * 開いている数は、つながっていて hidden でない .usd-modal を数え直して決める（重ねて開いても、全部閉じるまで固定が続く）。
	 * core が開け閉めする所では syncModalScrollLock() をその場で呼ぶ（閉じた直後のスクロールが固定のまま走らないように）。
	 * それ以外（Deck の自前の小窓など）は MutationObserver が拾う。special.html の自前の4つの小窓（告知・案内・パネル画像・引き出し）は対象外 */
	const modalLock = { installed: false, locked: false, open: 0, x: 0, y: 0, padPrev: null, watched: null, mo: null };
	const MODAL_LOCK_CSS = [
		'html.usd-modal-open, html.usd-modal-open body { overflow: hidden; overscroll-behavior: none; }',
		'html.usd-modal-open body { position: fixed; left: 0; right: 0; }',
		'.usd-modal { overscroll-behavior: none; }',
		'.usd-modal .usd-picker-body, .usd-modal .usd-results, .usd-modal .usd-tsearch-tray-in { overscroll-behavior: contain; }'
	].join('\n');
	function modalScrollerOf(el, stop, horiz) {
		for (let n = el; n && n !== stop && n.nodeType === 1; n = n.parentElement) {
			const cs = global.getComputedStyle(n);
			const o = horiz ? cs.overflowX : cs.overflowY;
			if ((o === 'auto' || o === 'scroll') && (horiz ? n.scrollWidth > n.clientWidth + 1 : n.scrollHeight > n.clientHeight + 1)) return n;
		}
		return null;
	}
	function watchModalForLock(el) {
		if (!el || modalLock.watched.has(el)) return;
		modalLock.watched.add(el);
		modalLock.mo.observe(el, { attributes: true, attributeFilter: ['hidden'] });
		let lx = 0, ly = 0;
		el.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { lx = e.touches[0].clientX; ly = e.touches[0].clientY; } }, { passive: true });
		el.addEventListener('touchmove', (e) => {
			if (e.touches.length !== 1) return;
			const t = e.touches[0];
			const dx = t.clientX - lx, dy = t.clientY - ly;
			lx = t.clientX; ly = t.clientY;
			// 入力欄の中の指の動き（カーソルの移動・範囲の選択）は止めない
			if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
			const horiz = Math.abs(dx) > Math.abs(dy);
			const d = horiz ? dx : dy;
			if (d === 0) return;
			const sc = modalScrollerOf(e.target, el, horiz);
			if (!sc) { if (e.cancelable) e.preventDefault(); return; }
			const pos = horiz ? sc.scrollLeft : sc.scrollTop;
			const max = horiz ? sc.scrollWidth - sc.clientWidth : sc.scrollHeight - sc.clientHeight;
			if ((d > 0 && pos <= 0) || (d < 0 && pos >= max - 1)) { if (e.cancelable) e.preventDefault(); }
		}, { passive: false });
	}
	function installModalScrollLock() {
		const doc = global.document;
		if (modalLock.installed || !doc || !doc.body || typeof global.MutationObserver !== 'function') return;
		modalLock.installed = true;
		modalLock.watched = new WeakSet();
		const st = doc.createElement('style');
		st.setAttribute('data-usd-style', 'modal-lock');
		st.textContent = MODAL_LOCK_CSS;
		doc.head.appendChild(st);
		modalLock.mo = new global.MutationObserver((list) => {
			for (let i = 0; i < list.length; i++) {
				const m = list[i];
				if (m.type === 'childList') m.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.classList.contains('usd-modal')) watchModalForLock(n); });
			}
			syncModalScrollLock();
		});
		modalLock.mo.observe(doc.body, { childList: true });
		doc.querySelectorAll('body > .usd-modal').forEach(watchModalForLock);
		syncModalScrollLock();
	}
	function syncModalScrollLock() {
		installModalScrollLock();
		const doc = global.document;
		if (!modalLock.installed) return;
		doc.querySelectorAll('body > .usd-modal').forEach(watchModalForLock);
		let n = 0;
		doc.querySelectorAll('body > .usd-modal').forEach((el) => { if (!el.hidden) n++; });
		modalLock.open = n;
		const html = doc.documentElement, body = doc.body;
		if (n > 0 && !modalLock.locked) {
			modalLock.locked = true;
			modalLock.x = global.scrollX || global.pageXOffset || 0;
			modalLock.y = global.scrollY || global.pageYOffset || 0;
			// PC の縦のスクロールバーが消えるぶん、右に余白を足して後ろの画面が横にずれないようにする
			const gap = global.innerWidth - html.clientWidth;
			modalLock.padPrev = null;
			if (gap > 0) {
				modalLock.padPrev = body.style.paddingRight;
				body.style.paddingRight = (parseFloat(global.getComputedStyle(body).paddingRight) || 0) + gap + 'px';
			}
			body.style.top = (-modalLock.y) + 'px';
			html.classList.add('usd-modal-open');
		} else if (n === 0 && modalLock.locked) {
			modalLock.locked = false;
			html.classList.remove('usd-modal-open');
			body.style.top = '';
			if (modalLock.padPrev !== null) { body.style.paddingRight = modalLock.padPrev; modalLock.padPrev = null; }
			global.scrollTo(modalLock.x, modalLock.y);
		}
	}
	if (global.document) {
		if (global.document.body) installModalScrollLock();
		else global.document.addEventListener('DOMContentLoaded', installModalScrollLock);
	}

	/* ============================================================
	 * スキルの説明（ⓘ と名前の長押し）
	 *
	 * **要素に付ける部品**（`attachSkillInfo(el, { skillId, getLine })`）。編成パネル・周回因子セットの描画コードには
	 * 埋め込まず、描いたあとに「名前の要素」へ付ける。
	 *   ・ⓘ ボタン（名前のそば）と名前の長押し（約0.5秒）は、どちらも同じ説明を開く。
	 *   ・説明の器は共有の `.uma-overlay .uma-popover`（css/shell.css。640px 以下は下端固定のボトムシート）。
	 *   ・中身：名前／レアリティ（skill-pt.json）／公式の説明文（skill-descriptions.json）／基礎Pt／系列（skill-step-up.json）。
	 *   ・説明文は**開いたときに1回だけ**読む（ページの読み込みでは取りに行かない）。読めなくても開いて、基礎Pt などは出す。
	 *   ・説明文・名前は textContent で入れる（HTML として解釈しない）。
	 * 基礎Pt・レアリティ・前段は、loadSkillPtData が読んだものを共有する（二重に取りに行かない）。
	 * ============================================================ */
	const SKILL_RARITY_LABELS = { white: '白スキル', gold: '金スキル', unique: '固有スキル', evolved: '進化スキル' };
	const SKILL_DESCRIPTIONS_PATH = 'data/skill-descriptions.json';
	const SKILL_INFO_LONG_PRESS_MS = 500;
	const SKILL_INFO_CANCEL_MOVE_PX = 10;
	let skillDescState = { status: 'idle', map: null, promise: null };   // idle／loading／ok／failed
	let skillInfoUi = null;        // { back, pop, title, body, closeBtn }（最初に開いたときに作る共有の器）
	let skillInfoCur = null;       // 開いているもの { key, skillId, btn, opener, token, refocus, onClose }（openPopover の汎用の小窓にも使う）
	let skillInfoToken = 0;
	let skillInfoKeyBound = false;

	/** 説明文を読む。**1回だけ**（成功したら読み直さない。読み込み中は同じ約束を返す）。失敗したら次に開いたときにもう一度試す。 */
	function loadSkillDescriptions() {
		if (skillDescState.status === 'ok' || skillDescState.status === 'loading') return skillDescState.promise;
		const st = { status: 'loading', map: null, promise: null };
		skillDescState = st;
		st.promise = (async () => {
			try {
				const doc = await fetchMasterJson(withDataVersion(SKILL_DESCRIPTIONS_PATH), false);
				const map = new Map();
				((doc && doc.entries) || []).forEach(e => {
					if (e && typeof e.skillId === 'string' && typeof e.text === 'string' && e.text) map.set(e.skillId, e.text);
				});
				st.map = map;
				st.status = 'ok';
			} catch (e) { st.status = 'failed'; }
			return st.status;
		})();
		return st.promise;
	}

	/* ------------------------------------------------------------
	 * 効果量の段階（data/skill-effect-levels.json）
	 * 説明文の効果の大きさを表す語から決めた、そのスキルに含まれる最も大きい効果の段階（maxStage）。
	 * **低効果** ＝ maxStage の rank が lowEffectMax.rank 以下（null は含めない・行が無いスキルも含めない）。
	 * 段階の名前（「ちょっと」など）はコードに書かず、データから読む。ページの読み込みでは取りに行かず、
	 * 最初に必要になったときに1回だけ読む（失敗したら次に必要になったときにもう一度試す）。
	 * ------------------------------------------------------------ */
	const SKILL_EFFECT_LEVELS_PATH = 'data/skill-effect-levels.json';
	let skillEffectState = { status: 'idle', rankOfSkill: null, lowMaxRank: 0, lowMaxKey: '', promise: null };   // idle／loading／ok／failed
	function loadSkillEffectLevels() {
		if (skillEffectState.status === 'ok' || skillEffectState.status === 'loading') return skillEffectState.promise;
		const st = { status: 'loading', rankOfSkill: null, lowMaxRank: 0, lowMaxKey: '', promise: null };
		skillEffectState = st;
		st.promise = (async () => {
			try {
				const doc = await fetchMasterJson(withDataVersion(SKILL_EFFECT_LEVELS_PATH), false);
				const rankOf = new Map();
				((doc && doc.stages) || []).forEach(s => { if (s && typeof s.key === 'string' && typeof s.rank === 'number') rankOf.set(s.key, s.rank); });
				const lm = doc && doc.lowEffectMax;
				if (!lm || typeof lm.key !== 'string' || rankOf.get(lm.key) !== lm.rank) throw new Error('lowEffectMax');
				const map = new Map();
				((doc && doc.entries) || []).forEach(e => {
					if (!e || typeof e.skillId !== 'string') return;
					map.set(e.skillId, e.maxStage === null || !rankOf.has(e.maxStage) ? null : rankOf.get(e.maxStage));
				});
				st.rankOfSkill = map;
				st.lowMaxRank = lm.rank;
				st.lowMaxKey = lm.key;
				st.status = 'ok';
			} catch (e) { st.status = 'failed'; }
			return st.status;
		})();
		return st.promise;
	}
	/** 低効果か（読めていなければ false＝何も外さない） */
	function isLowEffectSkill(skillId) {
		const st = skillEffectState;
		if (st.status !== 'ok') return false;
		const r = st.rankOfSkill.get(skillId);
		return typeof r === 'number' && r <= st.lowMaxRank;
	}

	/* ------------------------------------------------------------
	 * スキルの進化（data/skill-evolutions.json）
	 *
	 * パターンA（kind "uma"）＝衣装（umaId）自身の金スキル（baseSkillId）→ 進化先（evolvedSkillIds。1つ以上）。
	 * パターンB（kind "scenario"）＝シナリオ（scenarioId）に設定された進化。**鍵は scenarioId × baseSkillId**（進化先はシナリオごとに別の id）。
	 * ツールが使うシナリオは、scenario-event-skills.json の entries[0].scenario の名前ひとつだけ。ほかのシナリオの行は読んで持つが、使わない。
	 * **ページの読み込みでは取りに行かない。** 進化を使う画面か、進化スキルを辞書から外す必要のある入口（Deck の取り込み）が
	 * 呼んだときに1回だけ読む（失敗したら次に必要になったときにもう一度試す）。
	 *
	 * 進化スキルは拡張スキル（findSkill で引ける）だが、**検索の範囲に出さず（searchable-extended-ids.json に入れない）、
	 * OCR・貼り付けの照合の辞書にも入れない**（C-147。buildSkillTextIndex が外す）。
	 * ------------------------------------------------------------ */
	const SKILL_EVOLUTIONS_PATH = 'data/skill-evolutions.json';
	const SKILL_REQUIRES_PATH = 'data/skill-requires.json';
	// 要るスキル（skill-requires.json）。skillId → [要るスキルの id…]。読めなかった・載っていないときは空（＝何も要らない）
	let skillRequiresMap = new Map();
	function buildRequiresIndex(doc) {
		const map = new Map();
		((doc && Array.isArray(doc.entries)) ? doc.entries : []).forEach(e => {
			if (!e || typeof e.skillId !== 'string' || !e.skillId || !Array.isArray(e.requiresSkillIds)) return;
			const ids = e.requiresSkillIds.filter(x => typeof x === 'string' && x && x !== e.skillId);
			if (ids.length > 0) map.set(e.skillId, ids);
		});
		return map;
	}
	let evolutionState = { status: 'idle', doc: null, byUma: null, byScenario: null, evolvedIds: null, condOf: null, promise: null };   // idle／loading／ok／failed
	function buildEvolutionIndex(doc) {
		const byUma = new Map();         // umaId → [{ baseSkillId, evolvedSkillIds }]（データの並び）
		const byScenario = new Map();    // scenarioId → [{ baseSkillId, evolvedSkillIds }]
		const evolved = new Set();
		const condOf = new Map();        // 進化先の id → { trackVenue: [...], environment: [...], distance: [...] }（conditions の all。空でないものだけ。データの任意項目）
		((doc && Array.isArray(doc.entries)) ? doc.entries : []).forEach(e => {
			if (!e || typeof e.baseSkillId !== 'string' || !e.baseSkillId || !Array.isArray(e.evolvedSkillIds)) return;
			const ids = e.evolvedSkillIds.filter(x => typeof x === 'string' && x);
			if (ids.length === 0) return;
			const row = { baseSkillId: e.baseSkillId, evolvedSkillIds: ids };
			if (e.kind === 'uma' && typeof e.umaId === 'string' && e.umaId) {
				if (!byUma.has(e.umaId)) byUma.set(e.umaId, []);
				byUma.get(e.umaId).push(row);
			} else if (e.kind === 'scenario' && typeof e.scenarioId === 'string' && e.scenarioId) {
				if (!byScenario.has(e.scenarioId)) byScenario.set(e.scenarioId, []);
				byScenario.get(e.scenarioId).push(row);
			} else return;
			ids.forEach(id => evolved.add(id));
			// 進化先ごとの「使える条件」。all が無い・空の進化先は条件なし（追加の効果の条件のみ）。行の進化先に無い id は読まない
			if (e.conditions && typeof e.conditions === 'object') {
				ids.forEach(id => {
					const all = e.conditions[id] && e.conditions[id].all;
					if (!all || typeof all !== 'object' || condOf.has(id)) return;
					const pick = (k) => (Array.isArray(all[k]) ? all[k].filter(x => typeof x === 'string' && x) : []);
					const cond = { trackVenue: pick('trackVenue'), environment: pick('environment'), distance: pick('distance') };
					if (cond.trackVenue.length > 0 || cond.environment.length > 0 || cond.distance.length > 0) condOf.set(id, cond);
				});
			}
		});
		return { byUma: byUma, byScenario: byScenario, evolvedIds: evolved, condOf: condOf };
	}
	function loadSkillEvolutions(forceRefresh) {
		if (evolutionState.status === 'ok' || evolutionState.status === 'loading') return evolutionState.promise;
		if (!DATA_JSON_VERSIONS[SKILL_EVOLUTIONS_PATH]) { evolutionState = { status: 'absent', doc: null, byUma: null, byScenario: null, evolvedIds: null, promise: Promise.resolve('absent') }; return evolutionState.promise; }
		const st = { status: 'loading', doc: null, byUma: null, byScenario: null, evolvedIds: null, promise: null };
		evolutionState = st;
		st.promise = (async () => {
			try {
				const doc = await fetchMasterJson(withDataVersion(SKILL_EVOLUTIONS_PATH), !!forceRefresh);
				if (!doc || !Array.isArray(doc.entries)) throw new Error('entries');
				const idx = buildEvolutionIndex(doc);
				st.doc = doc; st.byUma = idx.byUma; st.byScenario = idx.byScenario; st.evolvedIds = idx.evolvedIds; st.condOf = idx.condOf;
				st.status = 'ok';
			} catch (e) { st.status = 'failed'; }
			// 現在のシナリオの鍵（scenario-event-skills.json）も一緒に用意する（無くても進化の読み込みは成功にする）
			try { await loadScenarioEvents(false); } catch (e2) { /* シナリオが読めなければパターンBを使わないだけ */ }
			// 要るスキル（無くても進化の読み込みは成功にする。読めなければ何も要らないものとして扱う）
			if (DATA_JSON_VERSIONS[SKILL_REQUIRES_PATH]) {
				try { skillRequiresMap = buildRequiresIndex(await fetchMasterJson(withDataVersion(SKILL_REQUIRES_PATH), !!forceRefresh)); } catch (e3) { skillRequiresMap = new Map(); }
			}
			// シナリオのイベント・要るスキルまで読み終えた印（status の 'ok' はその前に付くので、編成パネルが「もう描き直さなくてよいか」はこちらで見る）
			st.settled = true;
			return st.status;
		})();
		return st.promise;
	}
	/** 進化スキル（どこかの行の進化先）の id か。読めていなければ false（＝何も外さない）。辞書を作る入口は、先に loadSkillEvolutions を待つこと */
	function isEvolvedSkillId(id) {
		return evolutionState.status === 'ok' && evolutionState.evolvedIds.has(id);
	}
	/** 衣装のパターンAの行（データの並び）。読めていなければ空 */
	function evolutionRowsOfUma(umaId) {
		return evolutionState.status === 'ok' ? (evolutionState.byUma.get(umaId) || []).map(r => ({ baseSkillId: r.baseSkillId, evolvedSkillIds: r.evolvedSkillIds.slice() })) : [];
	}
	/** ツールが使うシナリオの鍵（scenario-event-skills.json の entries[0].scenario の名前）。読めていなければ null */
	function evolutionScenarioKey() {
		const entry = scenarioEventState.status === 'ok' ? scenarioEntryOf(scenarioEventState.doc) : null;
		return entry ? entry.scenario : null;
	}
	/** パターンBの行（データの並び）。key を渡さなければ、ツールが使うシナリオのぶんだけ。ほかのシナリオの行は返さない（key を明示したときだけ） */
	function evolutionRowsOfScenario(key) {
		const k = key === undefined ? evolutionScenarioKey() : key;
		if (evolutionState.status !== 'ok' || !k) return [];
		return (evolutionState.byScenario.get(k) || []).map(r => ({ baseSkillId: r.baseSkillId, evolvedSkillIds: r.evolvedSkillIds.slice() }));
	}

	/**
	 * スキルの id の昇順。数字の id（マスター）を先に・数として、次に `ex-` の id を番号の整数として、その他は最後に文字列順。
	 * 桁数が増えても崩れない（`ex-0985` の次は `ex-1000`）。
	 */
	function compareSkillIds(a, b) {
		const rank = (id) => /^\d+$/.test(id) ? 0 : /^ex-\d+$/.test(id) ? 1 : 2;
		const ra = rank(a), rb = rank(b);
		if (ra !== rb) return ra - rb;
		if (ra === 0) return Number(a) - Number(b);
		if (ra === 1) return Number(a.slice(3)) - Number(b.slice(3));
		return a < b ? -1 : a > b ? 1 : 0;
	}

	/**
	 * evolutionFitOf の判定：進化先（または進化元）が、いまの指定に「必ず合う／合うことがある／合わない」のどれか。
	 * 指定＝距離（区分）・脚質・バ場（resolvedFilterOf の形 { distance, style, surface }）と、レース（任意）。
	 * 判定は既存の matchesFilters を使い、距離だけ「区分の中の全部の距離で当たるか」を見る（レースで距離が決まっていればその距離）。
	 *   'must' … 指定した軸すべてで例外なく合う   'may' … 距離の区分の一部の距離でしか合わない   'no' … 合わない
	 * 指定した軸が無ければ、その軸は見ない。レースを選んでいれば、レース場・環境・時間帯・特殊ルール（raceRejectsSkill）も見る。
	 */
	/**
	 * 進化先が「使える」条件（C-152）。**進化先自身が使えるレースなら選べる**。元の金スキルの条件と、追加の効果の条件は見ない。
	 * 使える条件は、公式の説明文の＜…＞（＜中距離/長距離＞・＜作戦・先行＞・＜先行・ダート＞ など）から読む。軸の中は「/」、軸の間は「・」。
	 * 語は TAG_AXES の距離・脚質・バ場の選択肢の名前と照らす（「作戦」は脚質の前置きの語として読み飛ばす）。知らない語がある軸は、限定なしとして扱う
	 * （「いつでも選べる」側。ignored に記録する）。＜…＞が無い進化先は、距離・脚質・バ場の限定なし。
	 * ほかに、距離の限定のうちデータが「スキル全体にかかる」（raceDistance.scope が "all"）と示すものだけを使う。
	 * レース場・コースの環境・時間帯・"all" でない距離の限定・＜…＞に無い距離/脚質/バ場のタグは、追加の効果の条件か全体の条件かを
	 * いまのデータでは分けられないので、使わない（「いつでも選べる」側に倒す。ignored に記録する）。レースの特殊ルール（デバフなし など）は見る。
	 * 説明文を読めていなければ null（呼び出し側は、進化を読み込み中として扱う）。
	 * 返り値: { tags（距離・脚質・バ場は＜…＞から。そのほかの軸は元のまま。レース場・環境は空）, raceDistance（"all" のときだけ）, bracket（＜…＞の文。無ければ ''）, ignored: [理由の語…] }
	 */
	const EVOLUTION_BRACKET_PREFIX_WORDS = ['作戦'];
	/**
	 * 説明文の＜…＞の中身（括弧は含まない）を読む。evolutionUsageOf と、選べない理由の語を探す evolutionNgDetailOf が同じ読み方をするための部品。
	 * 「・」で区切った1つの中に知らない語があれば、その区切りは丸ごと読まない（限定なし＝「いつでも選べる」側）。
	 * 例: ＜大逃げ・長距離＞ は距離（長距離）だけを読み、脚質の限定は付けない。
	 * 返り値: { got: { distance, style, surface: [タグの値…] }, words: { distance, style, surface: [＜…＞にある語…] }（読んだ区切りの語だけ）, unknown: [読めなかった語…] }
	 */
	function parseEvolutionBracket(inner) {
		const usageAxes = ['distance', 'style', 'surface'];
		const got = { distance: [], style: [], surface: [] };
		const wordsOf = { distance: [], style: [], surface: [] };
		const unknown = [];
		String(inner).split('・').forEach(part => {
			const words = part.split('/').map(w => w.trim()).filter(w => w && EVOLUTION_BRACKET_PREFIX_WORDS.indexOf(w) === -1);
			const hits = words.map(w => {
				for (const k of usageAxes) {
					const opt = (TAG_AXES.find(a => a.key === k) || { options: [] }).options.find(o => o.t === w);
					if (opt) return { axis: k, v: opt.v, w: w };
				}
				return null;
			});
			if (hits.some(h => !h)) { words.forEach((w, i) => { if (!hits[i]) unknown.push(w); }); return; }
			hits.forEach(h => {
				if (got[h.axis].indexOf(h.v) === -1) got[h.axis].push(h.v);
				if (wordsOf[h.axis].indexOf(h.w) === -1) wordsOf[h.axis].push(h.w);
			});
		});
		return { got: got, words: wordsOf, unknown: unknown };
	}
	const evolutionUsageCache = new Map();
	function evolutionUsageOf(skill, descOf, condOf) {
		if (!skill) return null;
		// 進化先の conditions。渡されなければ、読み込み済みの進化の対応のもの。空でない条件を持つ進化先は、レース場・環境を ignored に入れない
		const cond = condOf ? condOf.get(skill.id) : (evolutionState.status === 'ok' && evolutionState.condOf ? evolutionState.condOf.get(skill.id) : undefined);
		const text = descOf ? descOf(skill.id) : (skillDescState.status === 'ok' ? (skillDescState.map.get(skill.id) || '') : null);
		if (text === null || text === undefined) return null;
		const cacheKey = skill.id + '\u0000' + text + '\u0000' + (cond ? 'c' : '');
		if (!descOf && evolutionUsageCache.has(cacheKey)) return evolutionUsageCache.get(cacheKey);
		const tags = skill.tags || {};
		const m = String(text).match(/＜([^＞]*)＞/);
		const bracket = m ? m[0] : '';
		const usageAxes = ['distance', 'style', 'surface'];
		const parsed = m ? parseEvolutionBracket(m[1]) : null;
		const got = parsed ? parsed.got : { distance: [], style: [], surface: [] };
		const ignored = [];
		if (parsed && parsed.unknown.length > 0) ignored.push('bracket:' + parsed.unknown.join('/'));
		// ＜…＞と違う距離・脚質・バ場のタグは使わない（追加の効果の条件の可能性がある）
		usageAxes.forEach(k => {
			const tv = Array.isArray(tags[k]) ? tags[k] : [];
			if (tv.length > 0 && JSON.stringify(tv.slice().sort()) !== JSON.stringify(got[k].slice().sort())) ignored.push(k);
		});
		const rd = skill.raceDistance && typeof skill.raceDistance === 'object' ? skill.raceDistance : null;
		const rdAll = rd && rd.scope === 'all' ? rd : null;
		if (rd && !rdAll && rd.scope !== 'part') ignored.push('raceDistance');
		// データが「距離のタグは追加の効果だけにかかる」（distanceTagScope が "part"）と示しているものは、分けられているので記録しない
		if (rd && rd.distanceTagScope === 'part') { const i = ignored.indexOf('distance'); if (i !== -1) ignored.splice(i, 1); }
		// conditions を持つ進化先は、レース場・環境・距離を evolutionConditionVerdictOf が読む（all が空の進化先では、追加の効果の条件かもしれないので使わない）
		if (!cond) ['trackVenue', 'environment'].forEach(k => { if (Array.isArray(tags[k]) && tags[k].length > 0) ignored.push(k); });
		const out = {
			id: skill.id,
			tags: Object.assign({}, tags, { distance: got.distance, style: got.style, surface: got.surface, trackVenue: [], environment: [] }),
			raceDistance: rdAll || undefined,
			bracket: bracket,
			ignored: ignored
		};
		if (!descOf) evolutionUsageCache.set(cacheKey, out);
		return out;
	}
	/**
	 * 進化先の conditions（all の trackVenue・environment・distance）がレースに合うか。'ok'（合う）／'ng'（合わない）／'unknown'（判定できない）。
	 * trackVenue は「いずれか」。environment は項目（回り・季節・天気・バ場状態・時間帯。RACE_ENV_FIELDS）ごとに「いずれか」、項目どうしは「かつ」。
	 * レースの該当項目が公開されていない（null）・レースを選んでいないときは、その項目は unknown。ng が1つでもあれば ng（unknown と混ざるときは ng を優先する）。
	 * 条件を持たない進化先（cond が無い）は常に 'ok'。
	 */
	function evolutionConditionVerdictOf(cond, race) { return evolutionConditionDetailOf(cond, race).verdict; }
	/**
	 * evolutionConditionVerdictOf の中身。{ verdict: 'ok'|'ng'|'unknown', ng: [{ axis: 'trackVenue'|'distance'|RACE_ENV_FIELDS の項目名, values: [その軸の conditions の値…] }] }。
	 * ng は合わない軸すべて（verdict が 'ng' の理由。画面が、合わない条件の語だけを強調するために使う）。判定そのものは verdict と同じ
	 */
	function evolutionConditionDetailOf(cond, race) {
		if (!cond) return { verdict: 'ok', ng: [] };
		let unknown = false;
		const ngAxes = [];
		const venues = Array.isArray(cond.trackVenue) ? cond.trackVenue : [];
		if (venues.length > 0) {
			if (!race || !race.venue) unknown = true;
			else if (venues.indexOf(race.venue) === -1) ngAxes.push({ axis: 'trackVenue', values: venues.slice() });
		}
		// distance は距離の区分（short・mile・medium・long）の「いずれか」。レースの区分は raceDistanceClassOf（距離から既存の区分の関数で決める）
		const dists = Array.isArray(cond.distance) ? cond.distance : [];
		if (dists.length > 0) {
			const cls = raceDistanceClassOf(race);
			if (!cls) unknown = true;
			else if (dists.indexOf(cls) === -1) ngAxes.push({ axis: 'distance', values: dists.slice() });
		}
		const env = Array.isArray(cond.environment) ? cond.environment : [];
		for (const f of Object.keys(RACE_ENV_FIELDS)) {
			const sv = env.filter(x => RACE_ENV_FIELDS[f].indexOf(x) !== -1);
			if (sv.length === 0) continue;
			if (!race || !race[f]) unknown = true;
			else if (sv.indexOf(race[f]) === -1) ngAxes.push({ axis: f, values: sv });
		}
		return { verdict: ngAxes.length > 0 ? 'ng' : (unknown ? 'unknown' : 'ok'), ng: ngAxes };
	}
	function evolutionFitOf(skill, filter, race) {
		if (!skill) return 'no';
		if (race && raceRejectsSkill(skill, race)) return 'no';
		const rest = {};
		['style', 'surface'].forEach(k => { if (typeof filter[k] === 'string' && filter[k]) rest[k] = [filter[k]]; });
		if (Object.keys(rest).length > 0 && !matchesFilters(skill, rest, null)) return 'no';
		const cat = typeof filter.distance === 'string' && filter.distance ? filter.distance : null;
		if (!cat) return 'must';
		const withD = (d) => {
			const c = categoryOfDistance(d);
			return matchesFilters(skill, { distance: [cat] }, { state: 'ok', distance: d, category: c || { key: cat } });
		};
		if (race && typeof race.distance === 'number' && raceDistances) return withD(race.distance) ? 'must' : 'no';
		if (!raceDistances) {
			// レースの一覧が無いと区分の中の距離が分からない。タグだけで判定し、距離の数値の限定を持つものは「合うことがある」
			if (!matchesFilters(skill, { distance: [cat] }, null)) return 'no';
			return skill.raceDistance ? 'may' : 'must';
		}
		const ds = distancesInCategories([cat]);
		if (ds.length === 0) return matchesFilters(skill, { distance: [cat] }, null) ? 'must' : 'no';
		const hits = ds.filter(withD).length;
		return hits === ds.length ? 'must' : hits > 0 ? 'may' : 'no';
	}

	/** 進化先のスキル全体にかかる距離の限定（raceDistance）の表記。無ければ空（例: 2200m・2000m以上・1600〜2000m・根幹距離） */
	function evolutionRdTextOf(rd) {
		if (!rd || typeof rd !== 'object') return '';
		const hasMin = typeof rd.min === 'number', hasMax = typeof rd.max === 'number';
		if (hasMin && hasMax) return rd.min === rd.max ? rd.min + 'm' : rd.min + '〜' + rd.max + 'm';
		if (hasMin) return rd.min + 'm以上';
		if (hasMax) return rd.max + 'm以下';
		if (rd.standardDistance === true) return '根幹距離';
		return '';
	}
	/**
	 * 進化先の条件の表記。**スキルの説明文にある＜…＞の文をそのまま**出す（＜中距離/長距離＞・＜作戦・先行＞ など）。
	 * 追加の効果の条件（「中距離なら効果が上がる」など）は出さない。距離の限定がスキル全体にかかる（scope "all"）ものだけ、
	 * その距離を後ろに足す（例 ＜作戦・逃げ＞ 2200m）。条件が無ければ空
	 */
	function evolutionConditionTextOf(skillId) {
		const u = evolutionUsageOf(findSkill(skillId));
		if (!u) return '';
		const parts = [];
		if (u.bracket) parts.push(u.bracket);
		const rdText = evolutionRdTextOf(u.raceDistance);
		if (rdText) parts.push(rdText);
		return parts.join(' ');
	}
	/** conditions の値（軸と値）に対応する、説明文の中で探す語。quoted は「…」に囲まれた語だけを探す（「重」のような短い語が別の語に当たらないように）。label は説明文に見つからないとき末尾に足す語 */
	function evolutionConditionWordsOf(axis, v) {
		const lab = (ax, x) => tagOptionLabel(ax, x);
		if (axis === 'trackVenue') { const l = lab('trackVenue', v); return l ? { words: [l + 'レース場', l], quoted: false, label: l + 'レース場' } : null; }
		if (axis === 'distance') { const l = lab('distance', v); return l ? { words: [l], quoted: false, label: l } : null; }
		if (v === 'right_turn') return { words: ['右回り'], quoted: false, label: '右回り' };
		if (v === 'left_turn') return { words: ['左回り'], quoted: false, label: '左回り' };
		if (v === 'ground_good') return { words: ['良'], quoted: true, label: '良' };
		if (v === 'ground_bad') return { words: ['稍重', '重', '不良'], quoted: true, label: '道悪' };
		const l = lab('environment', v);
		return l ? { words: [l], quoted: false, label: l } : null;
	}
	/**
	 * 選べない進化先（fit が 'no'）の、選べなくしている条件の語の位置（画面が強調する。判定は変えない・読むだけ）。画面が出す2つの文字列について返す:
	 *   line … 条件の表記（evolutionConditionTextOf）／desc … 説明文の全文。lineRanges・descRanges は強調する [開始, 終了) の組（開始の昇順・重ならない）。
	 *   appended … 説明文に見つからなかった条件の語（画面は説明文の末尾に、その語だけを同じ強調で足す）
	 * 強調する語: ＜…＞の語のうち、いまの脚質・バ場・距離の区分に合わない軸の語すべて（「・」でつながる別の軸は、合わない軸の語だけ。同じ軸の「/」は、その軸が合わないときだけすべて）／
	 * スキル全体の距離の限定（raceDistance）が合わないとき、その表記／conditions（レース場・回り・季節・バ場状態・距離）が合わないとき、説明文の中の該当する語（合わない軸の値すべて）。
	 * レースが未選択・項目が未公開（判定できない）ものは強調しない。filter・race は computeEvolutionPlan に渡したものと同じ
	 */
	function evolutionNgMarksOf(skillId, filter, race) {
		const out = { line: evolutionConditionTextOf(skillId), lineRanges: [], desc: '', descRanges: [], appended: [] };
		const skill = findSkill(skillId);
		out.desc = skillDescState.status === 'ok' ? (skillDescState.map.get(skillId) || '') : '';
		if (!skill) return out;
		const f = (filter && typeof filter === 'object') ? filter : {};
		const text = out.desc;
		const findAll = (hay, word, from, to) => {
			const r = [];
			let i = hay.indexOf(word, from);
			while (i !== -1 && i + word.length <= to) { r.push([i, i + word.length]); i = hay.indexOf(word, i + word.length); }
			return r;
		};
		const bm = text.match(/＜([^＞]*)＞/);
		const bStart = bm ? bm.index : -1, bEnd = bm ? bm.index + bm[0].length : -1;
		const outside = bm ? bStart : text.length;   // 条件の語は、末尾の＜…＞の外で探す
		// ＜…＞の語
		const ngWords = [];
		if (bm) {
			const pb = parseEvolutionBracket(bm[1]);
			['style', 'surface', 'distance'].forEach(k => {
				const want = typeof f[k] === 'string' && f[k] ? f[k] : null;
				if (want && pb.got[k].length > 0 && pb.got[k].indexOf(want) === -1) pb.words[k].forEach(w => { if (ngWords.indexOf(w) === -1) ngWords.push(w); });
			});
		}
		if (ngWords.length > 0) {
			const lm = out.line.match(/＜([^＞]*)＞/);
			ngWords.forEach(w => {
				if (lm) findAll(out.line, w, lm.index, lm.index + lm[0].length).forEach(r => out.lineRanges.push(r));
				if (bm) findAll(text, w, bStart, bEnd).forEach(r => out.descRanges.push(r));
			});
		}
		// スキル全体の距離の限定
		const u = evolutionUsageOf(skill);
		const rd = u && u.raceDistance && typeof u.raceDistance === 'object' ? u.raceDistance : null;
		if (rd) {
			let rdNg = false;
			if (race && typeof race.distance === 'number') rdNg = !raceDistanceMatches(rd, race.distance);
			else if (typeof f.distance === 'string' && f.distance && raceDistances) { const ds = distancesInCategories([f.distance]); rdNg = ds.length > 0 && ds.every(d => !raceDistanceMatches(rd, d)); }
			const rdText = evolutionRdTextOf(rd);
			if (rdNg && rdText) {
				const li = out.line.lastIndexOf(rdText);
				if (li !== -1) out.lineRanges.push([li, li + rdText.length]);
				const cands = [rdText];
				if (typeof rd.min === 'number') cands.push(rd.min + 'm以上');
				if (typeof rd.max === 'number') cands.push(rd.max + 'm以下');
				for (const w of cands) { const hits = findAll(text, w, 0, outside); if (hits.length > 0) { hits.forEach(r => out.descRanges.push(r)); break; } }
			}
		}
		// conditions（レース場・回り・季節・バ場状態・距離）
		const cond = evolutionState.status === 'ok' && evolutionState.condOf ? evolutionState.condOf.get(skillId) : null;
		evolutionConditionDetailOf(cond, race || null).ng.forEach(ng => ng.values.forEach(v => {
			const c = evolutionConditionWordsOf(ng.axis, v);
			if (!c) return;
			const hits = [];
			c.words.forEach(w => {
				if (c.quoted) findAll(text, '「' + w + '」', 0, outside).forEach(r => hits.push([r[0] + 1, r[1] - 1]));
				else findAll(text, w, 0, outside).forEach(r => hits.push(r));
			});
			if (hits.length > 0) hits.forEach(r => out.descRanges.push(r));
			else if (out.appended.indexOf(c.label) === -1) out.appended.push(c.label);
		}));
		// 重なる・隣り合う範囲をまとめる（「稍重」と「重」など）
		const merge = (rs) => { const a = rs.slice().sort((x, y) => x[0] - y[0] || x[1] - y[1]); const m = []; a.forEach(r => { const l = m[m.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else m.push([r[0], r[1]]); }); return m; };
		out.lineRanges = merge(out.lineRanges);
		out.descRanges = merge(out.descRanges);
		return out;
	}

	/** 進化先を選ぶ順の鍵（小さいほど先）。[指定していない軸の限定あり(0/1), -指定した軸の限定の数, 許す値の数の合計, -効果の段階, データの並び] */
	function evolutionOrderKey(skill, filter, effectRank, index) {
		const tags = (skill && skill.tags) || {};
		const axes = ['distance', 'style', 'surface'];
		let unspecifiedLimit = 0, specifiedLimited = 0, allow = 0;
		axes.forEach(k => {
			const vals = Array.isArray(tags[k]) ? tags[k] : [];
			const hasRd = k === 'distance' && !!skill.raceDistance;
			const limited = vals.length > 0 || hasRd;
			const specified = typeof filter[k] === 'string' && filter[k];
			if (!limited) return;
			if (!specified) { unspecifiedLimit = 1; return; }
			specifiedLimited++;
			// 距離の数値の限定だけを持つ行は、許す値の数を区分の数（TAG_AXES の選択肢）にする
			allow += vals.length > 0 ? vals.length : ((TAG_AXES.find(a => a.key === 'distance') || { options: [] }).options.length);
		});
		const er = typeof effectRank === 'number' ? effectRank : -1;
		return [unspecifiedLimit, -specifiedLimited, allow, -er, index];
	}
	function compareOrderKeys(a, b) {
		for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
		return 0;
	}

	/**
	 * 進化の既定と、いまの選択を決める（画面にも保存にも触らない純粋な関数）。
	 *
	 * **既定を自動で選ぶのは、レースを選んでいるときだけ**（C-149）。レース未選択のときは、距離・脚質・バ場を手で指定していても、
	 * すべて 'none'（進化しない）で、パターンBの候補・「！」も出さない（利用者が自分で選ぶ）。
	 * レースを選んだときは、距離・バ場はレースで決まり、脚質は利用者の指定。**脚質が未指定のとき、脚質の限定がある進化先は自動では選ばない**（選び直しでは選べる）。
	 *
	 * args:
	 *   umaId     … 育成ウマ娘（衣装）の id。無ければパターンAの行は無い
	 *   takenIds  … ①に●で入っている（取得する）スキルの id（経路を問わない。サポートカードのヒントやシナリオ由来も含む）
	 *   filter    … { distance?, style?, surface? }（resolvedFilterOf の結果。レース条件が公開する距離の区分・バ場の上書きを含む）
	 *   race      … 選んでいるレース（normalizeRaceRow の形）か null。レース場・環境・時間帯・特殊ルールと、レースの距離を使う
	 *   scenarioKey … パターンBに使うシナリオの鍵（省略時は evolutionScenarioKey()）
	 *   evolutions  … 進化の対応の doc（省略時は読み込み済みのもの）。{ entries: [...] }
	 *   effectRank  … skillId → 効果の段階の数値（大きいほど大きい）か null の関数（省略時は読み込み済みの skill-effect-levels）
	 *   choices   … 手で変えた選択（roster.evolutionChoices。{ baseId: 進化先の id | 'none' }）。省略すると既定だけ。
	 *               有効＝'none'、または進化先がその行にあり、いまの条件で「合わない」でないもの。**無効な保存値は消さず、既定で表示する**
	 *               （保存値は書き換えない）。パターンBは、有効な選択と既定を合わせて2つを超えたら、id の大きいほうから（既定で決まったものを先に）「進化しない」へ戻す
	 *   bSeen     … 確認済みのパターンBの候補の組（roster.evolutionBSeen。id の配列）。候補の組がこれと同じなら「！」を出さない（b.alert）
	 *   descOf    … skillId → 公式の説明文（省略時は読み込み済みの skill-descriptions）。進化先が使える条件（＜…＞）を読む（evolutionUsageOf）
	 *
	 * **選べるかは、進化先自身がそのレース（と指定した脚質）で使えるかだけで決める**（C-152）。元の金スキルの条件と、
	 * 「中距離なら効果が上がる」のような追加の効果の条件は見ない。takenIds は絞り込みに関係なく取得するもの全部を渡す（visiblePartOf）。
	 *
	 * 返り値:
	 *   specified … レースを選んでいる（false なら全部「進化しない」で、「！」も出さない）。raceSelected も同じ値
	 *   slots     … { a: パターンAの進化元の数（衣装自身の金スキルの数）, b: 2, max: a + 2 }
	 *   a         … [{ baseId, baseFit, targets: [{ id, fit }], default: 進化先の id | 'none' | 'invalid', visible }]
	 *   b         … { scenario, candidates: [baseId…（既定の並び）], entries: [同上＋ candidate], defaults: [baseId…（id の小さい2つ）], bang }
	 *   defaultChoices … { baseId: 進化先の id | 'none' }（無効のものは含めない）。A と B をまとめたもの
	 *   count     … { a, b, max }（いま進化する数。choices が無ければ既定の数）
	 *   choices   … { baseId: 進化先の id | 'none' }（いまの選択＝有効な保存値か既定。無効のものは含めない）。各行（a・b.entries）には choice（同じ値か 'invalid'）と stored（有効な保存値か null）も付く
	 *   b.alert   … 「！」を出すか（bang で、候補の組が bSeen と違うとき）
	 * fit は内部の分類（'must'＝指定に例外なく合う／'may'＝距離の区分の一部でしか合わない／'no'＝合わない）。画面には出さない（条件だけを出す）。
	 * 'invalid'（無効）＝どの進化先も、このレースでは使えない（元の金スキルの条件は見ない）。進化先が選べるのに既定にならないだけのとき、default は 'none'（行は出す）。
	 */
	function computeEvolutionPlan(args) {
		const a = args || {};
		const filter = (a.filter && typeof a.filter === 'object') ? a.filter : {};
		const race = a.race || null;
		const taken = new Set(Array.isArray(a.takenIds) ? a.takenIds : []);
		// 要るスキル（skill-requires.json）を取得しているか。takenIds とは別に、絞り込みに合うものだけで判定できる（requireTakenIds。省略時は takenIds）
		const reqTaken = Array.isArray(a.requireTakenIds) ? new Set(a.requireTakenIds) : taken;
		const requiresMap = a.requires instanceof Map ? a.requires : skillRequiresMap;
		const missingOf = (id) => (requiresMap.get(id) || []).filter(r => !reqTaken.has(r));
		const idx = a.evolutions ? buildEvolutionIndex(a.evolutions) : (evolutionState.status === 'ok' ? evolutionState : { byUma: new Map(), byScenario: new Map() });
		const effectRank = typeof a.effectRank === 'function' ? a.effectRank
			: (id) => { const st = skillEffectState; const r = st.status === 'ok' ? st.rankOfSkill.get(id) : null; return typeof r === 'number' ? r : null; };
		const raceSelected = !!race;
		const specified = raceSelected;   // 既定を自動で選ぶのは、レースを選んでいるときだけ
		const hasFilter = ['distance', 'style', 'surface'].some(k => typeof filter[k] === 'string' && filter[k]) || raceSelected;
		const scenarioKey = a.scenarioKey !== undefined ? a.scenarioKey : (a.evolutions ? null : evolutionScenarioKey());
		// 進化先が使える条件（説明文の＜…＞と、スキル全体にかかる距離の限定）。説明文を読めていなければ元のスキルのまま（呼び出し側は読み込み中として扱う）
		const descOf = typeof a.descOf === 'function' ? a.descOf : null;
		const condOf = idx.condOf instanceof Map ? idx.condOf : new Map();   // 進化先の conditions。無い・空の進化先は条件なし
		const usageOf = (sk) => (sk && evolutionUsageOf(sk, descOf, condOf)) || sk;
		// conditions を足した fit: ng → 'no'、unknown → 'may' 以下（選べるが既定にならない）、ok → そのまま
		const withCondFit = (fit, id) => {
			const v = evolutionConditionVerdictOf(condOf.get(id), race);
			return v === 'ng' ? 'no' : (v === 'unknown' && fit === 'must') ? 'may' : fit;
		};
		// 脚質が未指定のとき、脚質の限定がある（使える脚質が決まっている）進化先は自動では選ばない
		const styleOk = (usage) => !!filter.style || !(((usage && usage.tags && usage.tags.style) || []).length);

		// 進化元ごとの判定。fit は条件があるときだけ見る（条件が何も無ければ全部「合う」）。既定は specified のときだけ決める。
		// **元の金スキルの条件は、選べるか・既定・無効の判定に使わない**（baseFit は参考として返すだけ）
		const judge = (row) => {
			const base = findSkill(row.baseSkillId);
			const baseFit = !hasFilter ? 'must' : (base && matchesFilters(base, resolvedFilterArgs(filter), null) ? 'must' : 'no');
			const targets = row.evolvedSkillIds.map((id, i) => {
				const u = usageOf(findSkill(id));
				const missing = missingOf(id);
				return { id: id, fit: withCondFit(hasFilter ? evolutionFitOf(u, filter, race) : 'must', id), _ok: styleOk(u), _key: u ? evolutionOrderKey(u, filter, effectRank(id), i) : [1, 0, 0, 0, i], missing: missing };
			});
			// 要るスキルを取得していない進化先は選べない（fit は条件の判定のまま。行は出す）
			const cands = targets.filter(t => t.fit === 'must' && t._ok && t.missing.length === 0).sort((x, y) => compareOrderKeys(x._key, y._key));
			let def;
			if (!specified) def = 'none';
			else if (cands.length > 0) def = cands[0].id;
			else if (targets.some(t => t.fit !== 'no')) def = 'none';   // 進化先が選べる（合うことがある・脚質が未指定）ので、行は出す
			else def = 'invalid';   // どの進化先も、このレースでは使えない
			return { baseId: row.baseSkillId, baseFit: baseFit, targets: targets.map(t => (t.missing.length > 0 ? { id: t.id, fit: t.fit, missing: t.missing.slice() } : { id: t.id, fit: t.fit })), default: def, visible: def !== 'invalid', _best: cands.length > 0 ? cands[0].id : null };
		};

		// パターンA
		const rowsA = a.umaId ? (idx.byUma.get(a.umaId) || []) : [];
		const stored = (a.choices && typeof a.choices === 'object') ? a.choices : {};
		const storedChoiceOf = (e) => {
			if (!Object.prototype.hasOwnProperty.call(stored, e.baseId)) return null;
			const v = stored[e.baseId];
			if (v === 'none') return 'none';
			return (typeof v === 'string' && e.targets.some(t => t.id === v && t.fit !== 'no' && !t.missing)) ? v : null;
		};
		const evolves = (c) => c !== 'none' && c !== 'invalid';
		const aOut = rowsA.filter(r => taken.has(r.baseSkillId)).map(judge);
		aOut.forEach(e => { e.stored = storedChoiceOf(e); e.choice = e.default === 'invalid' ? 'invalid' : (e.stored !== null ? e.stored : e.default); });
		const aEvolved = new Set(aOut.filter(e => evolves(e.choice)).map(e => e.baseId));

		// パターンB（ツールが使うシナリオの行だけ。パターンAで進化させた金スキルは対象外）
		const rowsB = scenarioKey ? (idx.byScenario.get(scenarioKey) || []) : [];
		const bAll = rowsB.filter(r => taken.has(r.baseSkillId) && !aEvolved.has(r.baseSkillId)).map(judge);
		const bPool = bAll.map(e => Object.assign({}, e, { candidate: specified && e._best !== null }));
		// 候補の並びは既定の並び。既定で選ぶ2つは、並びの上からでなく ID の小さいほうから
		const candidates = bPool.filter(e => e.candidate).map(e => e.baseId).sort(compareGameOrder);
		const bDefaults = candidates.slice().sort(compareSkillIds).slice(0, EVO_B_LIMIT);
		bPool.forEach(e => { e.default = !specified ? 'none' : (bDefaults.indexOf(e.baseId) !== -1 ? e._best : (e.default === 'invalid' ? 'invalid' : 'none')); e.visible = e.default !== 'invalid'; });

		// 保存された選択（B）。有効な保存値は既定より優先し、合わせて2つを超えたら id の大きいほうから戻す（既定で決まったものを先に）
		bPool.forEach(e => { e.stored = storedChoiceOf(e); e.choice = e.default === 'invalid' ? 'invalid' : (e.stored !== null ? e.stored : e.default); });
		const bOrdered = bPool.slice().sort((x, y) => compareSkillIds(x.baseId, y.baseId));
		const trim = (pickStored) => {
			for (;;) {
				const live = bOrdered.filter(e => evolves(e.choice));
				if (live.length <= EVO_B_LIMIT) return;
				const victims = live.filter(e => (e.stored !== null) === pickStored);
				if (victims.length === 0) return;
				victims[victims.length - 1].choice = 'none';
			}
		};
		trim(false);
		trim(true);
		const defaultChoices = {};
		aOut.concat(bPool).forEach(e => { if (e.default !== 'invalid') defaultChoices[e.baseId] = e.default; });
		const choices = {};
		aOut.concat(bPool).forEach(e => { if (e.choice !== 'invalid') choices[e.baseId] = e.choice; });
		const strip = (e) => { const o = Object.assign({}, e); delete o._best; return o; };
		const countA = aOut.filter(e => evolves(e.choice)).length;
		const countB = bPool.filter(e => evolves(e.choice)).length;
		const bSeen = Array.isArray(a.bSeen) ? a.bSeen.filter(x => typeof x === 'string') : null;
		const sameSet = (x, y) => !!y && x.length === y.length && x.every(id => y.indexOf(id) !== -1);
		const bang = specified && candidates.length >= 3;
		return {
			specified: specified,
			raceSelected: raceSelected,
			slots: { a: rowsA.length, b: 2, max: rowsA.length + 2 },
			a: aOut.map(strip),
			b: { scenario: scenarioKey || null, candidates: candidates, entries: bPool.map(strip), defaults: bDefaults, bang: bang, alert: bang && !sameSet(candidates, bSeen) },
			defaultChoices: defaultChoices,
			choices: choices,
			count: { a: countA, b: countB, max: rowsA.length + 2 }
		};
	}
	/** filter（{ distance: 'medium', … }）を matchesFilters の形（{ distance: ['medium'], … }）にする */
	function resolvedFilterArgs(filter) {
		const out = {};
		['distance', 'style', 'surface'].forEach(k => { if (typeof filter[k] === 'string' && filter[k]) out[k] = [filter[k]]; });
		return out;
	}

	/* ------------------------------------------------------------
	 * 脚質オススメが使うスキル（data/recommended-skills.json）
	 * sections: [{ key, label, source? }]（小窓の項目の並び。source を持つ項目は小窓がそのとき計算して出す）
	 * skills: [{ skillId, section, styles?, onlyWhenRaceDistanceClass? }]。**スキル名・項目名・脚質ごとの対応はコードに書かない**（データから読む）。
	 *   styles … ON にする脚質（タグの脚質の値）。無ければ脚質に関わらず ON
	 *   RECOMMENDED_SOURCE_RACE … 選んだレースの条件で決まる緑スキル（raceConditionSkillIds）／ RECOMMENDED_SOURCE_NONSUPPORT … サポカ外（non-support-skills.json）
	 * onlyWhenRaceDistanceClass を持つスキルは、そのレース（レースが無ければ①の距離）の距離の区分（race-distances.json の区分のキー）が一覧に含まれるときだけ ON。
	 * ページの読み込みでは取りに行かず、最初に必要になったとき（脚質オススメ・追加の一覧・オススメサポを開いたとき）に1回だけ読む
	 * （失敗したら次に必要になったときにもう一度試す）。
	 * ------------------------------------------------------------ */
	const RECOMMENDED_SKILLS_PATH = 'data/recommended-skills.json';
	const RECOMMENDED_SOURCE_RACE = 'raceCondition';
	const RECOMMENDED_SOURCE_NONSUPPORT = 'nonSupport';
	const RECOMMENDED_FAILED_MSG = 'オススメのスキルのデータを読み込めませんでした';
	let recommendedState = { status: 'idle', sections: null, skills: null, pairs: null, promise: null };   // idle／loading／ok／failed
	const recommendedListeners = [];
	function loadRecommendedSkills() {
		if (recommendedState.status === 'ok' || recommendedState.status === 'loading') return recommendedState.promise;
		const st = { status: 'loading', sections: null, skills: null, pairs: null, promise: null };
		recommendedState = st;
		st.promise = (async () => {
			try {
				const doc = await fetchMasterJson(withDataVersion(RECOMMENDED_SKILLS_PATH), false);
				const sections = [];
				((doc && doc.sections) || []).forEach(s => {
					if (!s || typeof s.key !== 'string' || !s.key || typeof s.label !== 'string' || !s.label || sections.some(x => x.key === s.key)) return;
					const source = s.source === RECOMMENDED_SOURCE_RACE || s.source === RECOMMENDED_SOURCE_NONSUPPORT ? s.source : null;
					sections.push({ key: s.key, label: s.label, source: source });
				});
				if (sections.length === 0) throw new Error('empty');
				const skills = [];
				((doc && doc.skills) || []).forEach(s => {
					if (!s || typeof s.skillId !== 'string' || !s.skillId || skills.some(x => x.skillId === s.skillId)) return;
					if (typeof s.section !== 'string' || !sections.some(x => x.key === s.section && !x.source)) return;
					const only = Array.isArray(s.onlyWhenRaceDistanceClass) ? s.onlyWhenRaceDistanceClass.filter(v => typeof v === 'string' && v) : null;
					const styles = Array.isArray(s.styles) ? s.styles.filter(v => typeof v === 'string' && v) : null;
					skills.push({ skillId: s.skillId, section: s.section, styles: styles && styles.length > 0 ? styles : null, onlyWhenRaceDistanceClass: only && only.length > 0 ? only : null });
				});
				if (skills.length === 0) throw new Error('empty');
				// 同じものとして扱うスキルの組（equivalentPairs）。id → 組の相手の id の一覧。形が崩れた組は読まない
				const pairs = new Map();
				((doc && Array.isArray(doc.equivalentPairs)) ? doc.equivalentPairs : []).forEach(p => {
					const ids = p && Array.isArray(p.skillIds) ? p.skillIds : null;
					if (!ids || ids.length !== 2 || ids.some(id => typeof id !== 'string' || !id) || ids[0] === ids[1]) return;
					ids.forEach((id, i) => { const other = ids[1 - i]; if (!pairs.has(id)) pairs.set(id, []); if (pairs.get(id).indexOf(other) === -1) pairs.get(id).push(other); });
				});
				st.pairs = pairs;
				st.sections = sections;
				st.skills = skills;
				st.status = 'ok';
			} catch (e) { st.status = 'failed'; }
			recommendedListeners.forEach(fn => { try { fn(st.status); } catch (e2) { /* 1つの画面の不具合でほかを止めない */ } });
			return st.status;
		})();
		return st.promise;
	}
	/**
	 * 同じものとして扱うスキルの組の相手（目覚めと、対応するスキル）。データが読めていなければ空（組を使わない）。
	 * 使うところ: ①の本育成で得るスキル（②の追加の一覧・脚質オススメ・オススメサポの母集団）と、オススメサポの追加済みの数え方
	 */
	function equivalentPartnersOf(id) {
		const st = recommendedState;
		return (st.status === 'ok' && st.pairs && st.pairs.get(id)) || [];
	}
	/** id の一覧に、組の相手を足したもの（並びは元の順・相手はその直後。重なりは除く） */
	function withEquivalents(ids) {
		const out = [];
		(ids || []).forEach(id => {
			if (out.indexOf(id) === -1) out.push(id);
			equivalentPartnersOf(id).forEach(p => { if (out.indexOf(p) === -1) out.push(p); });
		});
		return out;
	}
	/** ①の脚質の選択肢（タグの脚質の値と表示名。並びはタグの選択肢の並び） */
	function styleAxisOptions() {
		const axis = TAG_AXES.find(a => a.key === 'style');
		return axis ? pickableOptions(axis) : [];
	}
	/** レースの距離の区分のキー（distanceCategory。無ければ距離から決める。どちらも無ければ null） */
	function raceDistanceClassOf(race) {
		if (!race) return null;
		if (race.distanceCategory) return race.distanceCategory;
		const c = race.distance ? categoryOfDistance(race.distance) : null;
		return c ? c.key : null;
	}

	/* ------------------------------------------------------------
	 * サポカで得られないスキル（data/non-support-skills.json）
	 * スキルを選ぶ小窓・脚質オススメの「サポカ外」の候補。データ側が規則で作る公開用の一覧（独自カテゴリ3のみ。パッシブ〔緑スキル〕も含む）。
	 * { dataVersion, category, entries: [{ skillId, name }] }。**スキル名・件数はコードに書かない**（データから読む）。
	 * ページの読み込みでは取りに行かず、最初に必要になったときに1回だけ読む（失敗したら次に必要になったときにもう一度試す）。
	 * ------------------------------------------------------------ */
	const NON_SUPPORT_SKILLS_PATH = 'data/non-support-skills.json';
	const NON_SUPPORT_FAILED_MSG = 'サポカ外のスキルのデータを読み込めませんでした';
	let nonSupportState = { status: 'idle', ids: null, promise: null };   // idle／loading／ok／failed
	function loadNonSupportSkills() {
		if (nonSupportState.status === 'ok' || nonSupportState.status === 'loading') return nonSupportState.promise;
		const st = { status: 'loading', ids: null, promise: null };
		nonSupportState = st;
		st.promise = (async () => {
			try {
				const doc = await fetchMasterJson(withDataVersion(NON_SUPPORT_SKILLS_PATH), false);
				const ids = [];
				((doc && Array.isArray(doc.entries)) ? doc.entries : []).forEach(e => {
					const id = e && typeof e.skillId === 'string' ? e.skillId : '';
					if (id && ids.indexOf(id) === -1) ids.push(id);
				});
				if (ids.length === 0) throw new Error('empty');
				st.ids = ids;
				st.status = 'ok';
			} catch (e) { st.status = 'failed'; }
			return st.status;
		})();
		return st.promise;
	}

	/**
	 * 系列（前段データから）。前へはたどれる限り（前段が複数のときは先頭）、後ろへは次のスキルが1つのあいだたどる
	 * （次が複数なら、そこで束ねて止める）。関係が無ければ null。**名前や記号は見ない**（id の関係だけ）。
	 */
	function skillSeriesOf(skillId, stepUp) {
		if (!stepUp || typeof stepUp.prevOf !== 'function' || typeof stepUp.nextOf !== 'function') return null;
		const seen = new Set([skillId]);
		const back = [];
		for (let cur = skillId; ;) {
			const p = stepUp.prevOf(cur).filter(x => !seen.has(x))[0];
			if (!p) break;
			seen.add(p); back.unshift(p); cur = p;
		}
		const fwd = [];
		for (let cur = skillId; ;) {
			const n = stepUp.nextOf(cur).filter(x => !seen.has(x));
			if (n.length === 0) break;
			fwd.push(n);
			if (n.length > 1) break;
			seen.add(n[0]); cur = n[0];
		}
		if (back.length === 0 && fwd.length === 0) return null;
		return { back: back, fwd: fwd, rootId: stepUp.rootOf(skillId) };
	}

	function infoEl(tag, cls, text) {
		const e = global.document.createElement(tag);
		if (cls) e.className = cls;
		if (text !== undefined && text !== null) e.textContent = text;
		return e;
	}

	/** 説明文の欄を、いまの読み込みの状態に合わせて整える。行が無いスキルは欄ごと外す。 */
	function settleSkillInfoDesc(skillId, el) {
		const st = skillDescState.status;
		if (st === 'ok') {
			const t = skillDescState.map.get(skillId);
			if (t) { el.textContent = t; el.classList.remove('usd-info-desc--pending'); } else if (el.parentNode) el.parentNode.removeChild(el);
		} else if (st === 'failed') {
			el.textContent = '説明文は準備中です';
			el.classList.add('usd-info-desc--pending');
		} else {
			el.textContent = '読み込み中…';
			el.classList.add('usd-info-desc--pending');
		}
	}

	/** 基礎スキルPt の1行（説明の小窓とイベントの小窓の「取得できるスキル」で共通。Pt 不要・Pt 未収録はこの表記）。データを読み込み中なら null */
	function basePtText(skillId) {
		const pd = skillPtData;
		if (!pd.meta.loaded) return null;
		const row = pd.skillPt instanceof Map ? pd.skillPt.get(skillId) : null;
		if (!(pd.skillPt instanceof Map)) return pd.meta.skillPt === 'failed' ? 'Pt のデータを読み込めませんでした' : 'Pt 未収録';
		if (!row) return 'Pt 未収録';
		if (row.pt === 0) return 'Pt 不要';
		return '基礎 ' + row.pt + ' Pt';
	}

	/**
	 * 進化スキルの小窓の関係。上から 進化スキル（このスキル・太字）→ └ 元の金スキル → └ その前段の白スキル。
	 * つなぎは①の表の金スキルと白スキルの関係と同じ「└」（白は金より1段下げる）。元の金スキルは、進化の対応のうちこのスキルを進化先に持つ行から
	 * （衣装の進化・シナリオの進化のどちらでも。複数あれば id の昇順にすべて）。白スキルは前段データの「金 → 直前のスキル」のうち白のもの
	 * （①の表と同じく直前だけを見る）。白が無ければ金までを出す。進化の対応を読めていなければ読んでから作る。読めなければ欄ごと外す。
	 */
	function settleEvoRelation(skillId, el) {
		const fill = () => {
			el.textContent = '';
			const bases = [];
			if (evolutionState.status === 'ok') {
				[evolutionState.byUma, evolutionState.byScenario].forEach(m => m.forEach(rows => rows.forEach(r => {
					if (r.evolvedSkillIds.indexOf(skillId) !== -1 && bases.indexOf(r.baseSkillId) === -1) bases.push(r.baseSkillId);
				})));
			}
			bases.sort(compareGameOrder);   // 既定の並び
			const row = (cls, depth, text, strong) => {
				const p = infoEl('p', 'usd-info-evorel-row ' + cls);
				p.style.paddingLeft = depth ? (depth - 1) + 'em' : '';
				if (depth) { const m = infoEl('span', 'usd-info-evorel-mark', '└'); m.setAttribute('aria-hidden', 'true'); p.appendChild(m); }
				p.appendChild(strong ? infoEl('strong', 'usd-info-self', text) : infoEl('span', 'usd-info-evorel-name', text));
				return p;
			};
			el.appendChild(row('usd-info-evorel-row--evo', 0, getSkillName(skillId), true)).setAttribute('data-usd-el', 'info-evo-rel-evo');
			const pd = skillPtData;
			bases.forEach(g => {
				el.appendChild(row('usd-info-evorel-row--gold', 1, getSkillName(g))).setAttribute('data-usd-el', 'info-evo-rel-gold');
				const whites = (pd.stepUp && typeof pd.stepUp.prevOf === 'function' ? pd.stepUp.prevOf(g) : []).filter(id => {
					const r = pd.skillPt instanceof Map ? pd.skillPt.get(id) : null;
					return !!r && r.rarity === 'white';
				});
				whites.forEach(w => el.appendChild(row('usd-info-evorel-row--white', 2, getSkillName(w))).setAttribute('data-usd-el', 'info-evo-rel-white'));
			});
			if (bases.length === 0 && el.parentNode) el.parentNode.removeChild(el);
		};
		if (evolutionState.status === 'ok') { fill(); return; }
		const token = skillInfoToken;
		loadSkillEvolutions(false).then(() => {
			if (!el.isConnected || skillInfoToken !== token) return;
			if (evolutionState.status === 'ok') fill(); else if (el.parentNode) el.parentNode.removeChild(el);
		});
	}

	/**
	 * 説明の本文を作る。line は呼び出し元が渡す「いまの設定」の1行（無ければ null）。note は系列の注記（「◎と共有」など。無ければ null）。
	 * combo は◎として数えている行（①の表）だけが渡す { baseText: '基礎 ○ Pt', text: 'リストのPtは○と◎の合算です' }。無ければ null
	 */
	function fillSkillInfo(skillId, line, note, combo) {
		const ui = skillInfoUi;
		ui.title.textContent = getSkillName(skillId);
		const body = ui.body;
		body.textContent = '';
		const pd = skillPtData;
		const row = pd.skillPt instanceof Map ? pd.skillPt.get(skillId) : null;
		if (row && SKILL_RARITY_LABELS[row.rarity]) {
			const r = infoEl('p', 'usd-info-rarity', SKILL_RARITY_LABELS[row.rarity]);
			r.setAttribute('data-usd-el', 'info-rarity');
			body.appendChild(r);
		}
		const desc = infoEl('p', 'usd-info-desc', '');
		desc.setAttribute('data-usd-el', 'info-desc');
		body.appendChild(desc);
		settleSkillInfoDesc(skillId, desc);
		// 小回り・直線コースのスキルだけ: 対象のレース場（表はデータから読む）
		const course = courseConditionText(findSkill(skillId));
		if (course) {
			const c = infoEl('p', 'usd-info-course', course);
			c.setAttribute('data-usd-el', 'info-course');
			body.appendChild(c);
		}
		if (pd.meta.loaded) {
			const t = combo && combo.baseText ? combo.baseText : basePtText(skillId);
			const p = infoEl('p', 'usd-info-pt', t);
			p.setAttribute('data-usd-el', 'info-pt');
			body.appendChild(p);
			if (line) {
				const n = infoEl('p', 'usd-info-pt usd-info-pt--now', line);
				n.setAttribute('data-usd-el', 'info-pt-now');
				body.appendChild(n);
			}
			if (combo && combo.text) {
				const c = infoEl('p', 'usd-info-pt', combo.text);
				c.setAttribute('data-usd-el', 'info-pt-combined');
				body.appendChild(c);
			}
		}
		// 進化スキルだけ: 進化スキル → 元の金スキル → その前段の白スキル の関係。金スキルの小窓には出さない
		if (row && row.rarity === 'evolved') {
			const rel = infoEl('div', 'usd-info-evorel');
			rel.setAttribute('data-usd-el', 'info-evo-rel');
			body.appendChild(rel);
			settleEvoRelation(skillId, rel);
		}
		const ser = skillSeriesOf(skillId, pd.stepUp);
		if (ser) {
			const p = infoEl('p', 'usd-info-series', '系列：');
			p.setAttribute('data-usd-el', 'info-series');
			const parts = [];
			ser.back.forEach(id => parts.push({ text: getSkillName(id) }));
			parts.push({ text: getSkillName(skillId), self: true });
			ser.fwd.forEach(group => parts.push({ text: group.map(getSkillName).join('／') }));
			parts.forEach((x, i) => {
				if (i > 0) p.appendChild(global.document.createTextNode(' → '));
				p.appendChild(x.self ? infoEl('strong', 'usd-info-self', x.text) : global.document.createTextNode(x.text));
			});
			body.appendChild(p);
			// 系列の共有の注記は、行には出さず、ここ（系列の欄）にだけ出す
			if (note) {
				const nt = infoEl('p', 'usd-info-root', note);
				nt.setAttribute('data-usd-el', 'info-share');
				body.appendChild(nt);
			}
		}
	}

	function ensureSkillInfoUi() {
		if (skillInfoUi) return skillInfoUi;
		const doc = global.document;
		const back = infoEl('div', 'usd-info-back');
		back.setAttribute('data-usd-el', 'info-back');
		back.hidden = true;
		const pop = infoEl('div', 'uma-overlay uma-popover usd-info-pop');
		pop.setAttribute('data-usd-el', 'info-pop');
		pop.setAttribute('role', 'dialog');
		pop.hidden = true;
		const titleId = uid('usdinfotitle');
		pop.setAttribute('aria-labelledby', titleId);
		const head = infoEl('div', 'uma-popover-head');
		const title = infoEl('h2', 'uma-popover-title');
		title.id = titleId;
		const closeBtn = infoEl('button', 'uma-popover-close', '×');
		closeBtn.type = 'button';
		closeBtn.setAttribute('aria-label', '閉じる');
		closeBtn.setAttribute('data-usd-el', 'info-close');
		head.appendChild(title);
		head.appendChild(closeBtn);
		const bodyWrap = infoEl('div', 'uma-popover-body');
		const body = infoEl('div', 'usd-info-body');
		body.setAttribute('data-usd-el', 'info-body');
		bodyWrap.appendChild(body);
		pop.appendChild(head);
		pop.appendChild(bodyWrap);
		doc.body.appendChild(back);
		doc.body.appendChild(pop);
		back.addEventListener('click', () => closeSkillInfo());
		closeBtn.addEventListener('click', () => closeSkillInfo());
		if (!skillInfoKeyBound) {
			skillInfoKeyBound = true;
			// Escape で閉じる。開いているときだけ効き、ほかの Escape の処理（ミニウィンドウなど）へは回さない
			doc.addEventListener('keydown', (e) => {
				if (e.key !== 'Escape' || !skillInfoCur) return;
				e.preventDefault();
				e.stopPropagation();
				// 小窓の中に、Esc で先に閉じる部分（入力の囲みなど）があれば、そちらだけを閉じる（onEscape が true を返したとき）
				if (typeof skillInfoCur.onEscape === 'function') {
					let used = false;
					try { used = skillInfoCur.onEscape() === true; } catch (err) { used = false; }
					if (used) return;
				}
				closeSkillInfo();
			}, true);
		}
		skillInfoUi = { back: back, pop: pop, head: head, title: title, body: body, closeBtn: closeBtn };
		return skillInfoUi;
	}

	function closeSkillInfo() {
		const cur = skillInfoCur;
		if (!cur || !skillInfoUi) return;
		skillInfoCur = null;
		skillInfoToken++;
		skillInfoUi.pop.hidden = true;
		skillInfoUi.back.hidden = true;
		if (cur.btn) cur.btn.setAttribute('aria-expanded', 'false');
		if (typeof cur.onClose === 'function') { try { cur.onClose(); } catch (e) { /* 呼び出し元の後始末の失敗で閉じる処理を止めない */ } }
		// 開いたきっかけの要素へフォーカスを戻す（画面が描き直されて無くなっていたら、同じものを探す）
		let target = cur.opener && cur.opener.isConnected ? cur.opener : (cur.btn && cur.btn.isConnected ? cur.btn : null);
		if (!target && cur.refocus) target = global.document.querySelector(cur.refocus);
		if (!target && cur.skillId) {
			const all = global.document.querySelectorAll('[data-usd-el="skill-info-btn"], [data-usd-info]');
			for (let i = 0; i < all.length; i++) {
				if ((all[i].getAttribute('data-skill-id') || all[i].getAttribute('data-usd-info')) === cur.skillId) { target = all[i]; break; }
			}
		}
		if (target && typeof target.focus === 'function') focusNoScroll(target);
	}

	/**
	 * 共有の小窓を開く（スキルの説明と同じ器・同じ閉じ方）。
	 *   o.key    … 何を開いているかの印（同じ key で開き直すと中身だけ作り直す）
	 *   o.title  … 見出し／ o.build(body) … 本文を DOM で作る／ o.btn … aria-expanded を付け外しするボタン
	 *   o.opener … 閉じたときにフォーカスを戻す要素／ o.refocus … それが無くなっていたときに探すセレクタ／ o.onClose … 閉じたときの後始末
	 *   o.titleHtml … 見出しを HTML で渡す（呼び出し元が esc 済みのもの。番号のバッジを付けるとき）。無ければ o.title
	 *   o.popClass … この小窓だけに付ける追加のクラス（次に別の小窓を開くと外れる。進化の画面の色・高さ・× の大きさ）
	 *   o.wide … 広い幅で小窓の幅を広げる（イベントの選択の2カラム。共有の CSS には触らず、core のスタイルの修飾クラスで広げる）
	 *   o.onEscape … Esc を押したときに先に呼ぶ。true を返すと小窓は閉じない（小窓の中の入力の囲みだけを閉じるとき）
	 */
	function openPopover(o) {
		const ui = ensureSkillInfoUi();
		if (skillInfoCur && skillInfoCur.btn) skillInfoCur.btn.setAttribute('aria-expanded', 'false');
		if (skillInfoCur && typeof skillInfoCur.onClose === 'function' && skillInfoCur.key !== o.key) { try { skillInfoCur.onClose(); } catch (e) {} }
		const token = ++skillInfoToken;
		skillInfoCur = { key: o.key || '', skillId: o.skillId || null, btn: o.btn || null, opener: o.opener || o.btn || null, token: token, refocus: o.refocus || null, onClose: o.onClose || null, onEscape: o.onEscape || null };
		ui.pop.classList.toggle('usd-info-pop--wide', !!o.wide);
		if (ui.popClass) ui.pop.classList.remove(ui.popClass);
		ui.popClass = o.popClass || '';
		if (ui.popClass) ui.pop.classList.add(ui.popClass);
		if (o.titleHtml) ui.title.innerHTML = o.titleHtml; else ui.title.textContent = o.title || '';
		ui.body.textContent = '';
		o.build(ui.body, token);
		ui.back.hidden = false;
		ui.pop.hidden = false;
		if (o.btn) o.btn.setAttribute('aria-expanded', 'true');
		focusNoScroll(ui.closeBtn);
		return token;
	}

	/**
	 * foot … 説明の本文の下部に足すもの。foot(body) が body の末尾に要素を足す。渡したところ（オススメサポの小窓の中のスキル名）だけに出る
	 */
	function openSkillInfo(skillId, line, btn, opener, note, combo, foot) {
		const ui = ensureSkillInfoUi();
		const token = openPopover({ key: 'skill:' + skillId, skillId: skillId, btn: btn, opener: opener || btn,
			build: (body) => { fillSkillInfo(skillId, line, note, combo); if (typeof foot === 'function') foot(body); } });
		// 説明文は、最初に開いたときに1回だけ読む。読み終わったとき、まだ同じ説明が開いていれば欄を整える
		if (skillDescState.status !== 'ok') {
			loadSkillDescriptions().then(() => {
				if (!skillInfoCur || skillInfoCur.token !== token) return;
				const el = ui.body.querySelector('[data-usd-el="info-desc"]');
				if (el) settleSkillInfoDesc(skillId, el);
			});
		}
	}

	/**
	 * 「このスキルが得られるサポートカード」の開閉パネル。オススメサポの小窓の中のスキル名の小窓の下部だけに足す（openSkillInfo の foot）。
	 * 閉じた行（高さ 44px・行全体がボタン）「このスキルが得られるサポートカード　N枚 ▾」。初期は閉じる。開くと一覧（▴）。
	 * 一覧の行: レアリティのアイコン・種別アイコン（①・オススメサポのカードと同じ画像）・上に小さくカードの題・下に太字でキャラクター名（グループのカードはグループ名）・
	 * 右端に「ヒント」「イベント」「ヒント・イベント」の札。並び・範囲は cardsWithSkill。長い一覧も上限なし: 小窓の本文がスクロールし、開閉の行は小窓の上に残る。
	 * 得られるカードが1枚も無いスキルには出さない
	 */
	const SKILL_CARDS_CHEVRON = '<svg class="usd-sc-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
	function skillCardsRowHtml(r) {
		const c = r.card;
		const t = cardTypeOrderOf(c);
		const rar = CARD_RARITY_ICON_KEYS[c.rarity];
		const how = r.hint && r.event ? 'ヒント・イベント' : (r.hint ? 'ヒント' : 'イベント');
		return '<div class="usd-sc-row" data-usd-el="skill-cards-row" data-card-id="' + esc(c.id) + '" data-rarity="' + esc(c.rarity) + '"' + (t !== null ? ' data-type-order="' + t + '"' : '') + '>'
			+ (rar ? '<img class="usd-sc-rar" src="' + cardIconUrl('rarity', rar) + '" alt="' + esc(c.rarity) + '" width="26" height="20" decoding="async" draggable="false" />' : '<span class="usd-sc-rar" aria-hidden="true"></span>')
			+ (cardTypeKnown(t) ? '<img class="usd-sc-type" src="' + cardIconUrl('type', CARD_TYPE_ICON_KEYS[t]) + '" alt="' + esc(cardTypeLabelOf(t)) + '" width="20" height="20" decoding="async" draggable="false" />' : '<span class="usd-sc-type" aria-hidden="true"></span>')
			+ '<span class="usd-sc-name"><span class="usd-sc-title" data-usd-el="skill-cards-title">' + (c.title ? esc('[' + c.title + ']') : '') + '</span>'
			+ '<span class="usd-sc-chara" data-usd-el="skill-cards-chara">' + esc(formatEntryShortLabel(c)) + '</span></span>'
			+ '<span class="usd-sc-how" data-usd-el="skill-cards-how">' + how + '</span></div>';
	}
	function appendSkillCardsPanel(body, skillId) {
		const rows = cardsWithSkill(skillId);
		if (rows.length === 0) return;
		const wrap = infoEl('div', 'usd-sc');
		wrap.setAttribute('data-usd-el', 'skill-cards');
		const listId = uid('usdsc');
		const btn = infoEl('button', 'usd-sc-toggle');
		btn.type = 'button';
		btn.setAttribute('data-usd-el', 'skill-cards-toggle');
		btn.setAttribute('aria-expanded', 'false');
		btn.setAttribute('aria-controls', listId);
		btn.innerHTML = '<span class="usd-sc-label">このスキルが得られるサポカ</span><span class="usd-sc-n" data-usd-el="skill-cards-count">' + rows.length + '枚</span>' + SKILL_CARDS_CHEVRON;
		const list = infoEl('div', 'usd-sc-list');
		list.id = listId;
		list.hidden = true;
		list.setAttribute('data-usd-el', 'skill-cards-list');
		btn.addEventListener('click', () => {
			const open = list.hidden;
			if (open && !list.firstChild) list.innerHTML = rows.map(skillCardsRowHtml).join('');
			list.hidden = !open;
			btn.setAttribute('aria-expanded', open ? 'true' : 'false');
		});
		wrap.appendChild(btn);
		wrap.appendChild(list);
		body.appendChild(wrap);
	}

	/**
	 * 名前の要素 el に、ⓘ ボタン（el の直後）と長押しを付ける。戻り値は { button, detach }。
	 *   opts.skillId … 必須。
	 *   opts.getLine … 開く直前に呼ぶ。「いまの設定」の1行（例：「いまの設定：108 Pt（Lv5）」）か null。
	 *   opts.getNote … 開く直前に呼ぶ。系列の注記（「◎と共有」「○のレベル」）か null。
	 *   opts.getCombo … 開く直前に呼ぶ。◎として数えている行だけ { baseText, text }（基礎Ptを○と◎の合算にし、合算の1行を足す）か null。
	 *   opts.trigger … 'info'（既定。ⓘ と長押し）か 'self'（el 自身（button）を押すと開く。ⓘ も長押しも付けない）
	 *   opts.foot … 説明の本文の下部に足すもの（foot(body)。オススメサポの小窓の中のスキル名だけ。無ければ足さない）
	 * 長押し：約0.5秒押し続けると開く。10px 以上動いたら・スクロールが始まったら取り消す。端末標準の長押し
	 * （文字の選択・コンテキストメニュー・iOS の呼び出し）は、-webkit-touch-callout／user-select と contextmenu の抑止で避ける。
	 */
	function attachSkillInfo(el, opts) {
		const o = opts || {};
		if (!el || !el.parentNode || o.skillId === undefined || o.skillId === null || o.skillId === '') return null;
		injectStyles();
		const skillId = String(o.skillId);
		const doc = global.document;
		const lineOf = () => { try { return typeof o.getLine === 'function' ? (o.getLine() || null) : null; } catch (e) { return null; } };
		const noteOf = () => { try { return typeof o.getNote === 'function' ? (o.getNote() || null) : null; } catch (e) { return null; } };
		const comboOf = () => { try { return typeof o.getCombo === 'function' ? (o.getCombo() || null) : null; } catch (e) { return null; } };
		// 下部に足すもの（opts.foot。オススメサポの小窓の中のスキル名だけが渡す）
		const footOf = () => (typeof o.foot === 'function' ? o.foot : null);
		if (o.trigger === 'self') {
			// 名前そのものがボタン。Enter／Space は button の既定の click で届く
			el.setAttribute('data-usd-el', 'skill-info-btn');
			el.setAttribute('data-skill-id', skillId);
			el.setAttribute('aria-label', getSkillName(skillId) + 'の説明を開く');
			el.setAttribute('aria-expanded', 'false');
			const onClick = () => { if (skillInfoCur && skillInfoCur.btn === el) closeSkillInfo(); else openSkillInfo(skillId, lineOf(), el, el, noteOf(), comboOf(), footOf()); };
			el.addEventListener('click', onClick);
			return { button: el, detach: function () { el.removeEventListener('click', onClick); } };
		}
		const btn = infoEl('button', 'uma-help-btn usd-info-btn');
		btn.type = 'button';
		btn.setAttribute('data-usd-el', 'skill-info-btn');
		btn.setAttribute('data-skill-id', skillId);
		btn.setAttribute('aria-label', getSkillName(skillId) + 'の説明を開く');
		btn.setAttribute('aria-expanded', 'false');
		btn.title = '説明を開く';
		el.parentNode.insertBefore(btn, el.nextSibling);
		el.classList.add('usd-info-target');
		btn.addEventListener('click', () => {
			if (skillInfoCur && skillInfoCur.btn === btn) closeSkillInfo(); else openSkillInfo(skillId, lineOf(), btn, btn, noteOf(), comboOf(), footOf());
		});

		let timer = 0, sx = 0, sy = 0, active = false;
		const onScroll = () => cancel();
		function cancel() {
			if (timer) { global.clearTimeout(timer); timer = 0; }
			active = false;
			doc.removeEventListener('scroll', onScroll, true);
		}
		const onDown = (e) => {
			if (e.pointerType === 'mouse' && e.button !== 0) return;
			cancel();
			sx = e.clientX; sy = e.clientY; active = true;
			doc.addEventListener('scroll', onScroll, true);
			timer = global.setTimeout(() => {
				timer = 0;
				if (!active) return;
				cancel();
				openSkillInfo(skillId, lineOf(), btn, el, noteOf(), comboOf(), footOf());
			}, SKILL_INFO_LONG_PRESS_MS);
		};
		const onMove = (e) => {
			if (!active) return;
			if (Math.hypot(e.clientX - sx, e.clientY - sy) >= SKILL_INFO_CANCEL_MOVE_PX) cancel();
		};
		const onCtx = (e) => e.preventDefault();
		el.addEventListener('pointerdown', onDown);
		el.addEventListener('pointermove', onMove);
		el.addEventListener('pointerup', cancel);
		el.addEventListener('pointercancel', cancel);
		el.addEventListener('pointerleave', cancel);
		el.addEventListener('contextmenu', onCtx);
		return {
			button: btn,
			detach: function () {
				cancel();
				el.removeEventListener('pointerdown', onDown);
				el.removeEventListener('pointermove', onMove);
				el.removeEventListener('pointerup', cancel);
				el.removeEventListener('pointercancel', cancel);
				el.removeEventListener('pointerleave', cancel);
				el.removeEventListener('contextmenu', onCtx);
				if (btn.parentNode) btn.parentNode.removeChild(btn);
				el.classList.remove('usd-info-target');
			}
		};
	}

	/** root の中の [data-usd-info="<skillId>"] すべてに attachSkillInfo を付ける（描き直すたびに呼ぶ。古い要素は捨てられる）。 */
	function attachSkillInfoIn(root, makeOpts) {
		if (!root) return;
		const els = root.querySelectorAll('[data-usd-info]');
		for (let i = 0; i < els.length; i++) {
			const id = els[i].getAttribute('data-usd-info');
			attachSkillInfo(els[i], makeOpts(id));
		}
	}

	/**
	 * 左右のスワイプでタブを切り替えるかの判定（special.html の①②③のタブと共有）。横の動きが SWIPE_MIN_PX 以上で、縦の動きの SWIPE_RATIO 倍（水平から約34度）より大きいときだけスワイプ。
	 * 返り値は 1（左へ払った＝次のタブ）・-1（右へ払った＝前のタブ）・0（スワイプではない）。
	 */
	const SWIPE_MIN_PX = 50;
	const SWIPE_RATIO = 1.5;
	function swipeDirectionOf(dx, dy) {
		if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= SWIPE_RATIO * Math.abs(dy)) return 0;
		return dx < 0 ? 1 : -1;
	}
	/**
	 * 指を置いた所から stop の手前までの、横に送れる部品（名前で決まる部品と overflow-x が auto／scroll の箱）のうち、
	 * 送れる中身があるもの（scrollWidth > clientWidth + 1）と、いまの scrollLeft の一覧。送れる中身が無い部品は無いものとして扱う。
	 * 動きの終わりに swipeScrollerMoved で、どれかが送られていたら切り替えにしない（送り切っていて送れなかったときは切り替える）。
	 */
	const SWIPE_SCROLLER_SELECTOR = '.usd-hscroll, .usd-entry-row, .usd-panel-namescroll, .uma-subtabs';
	function swipeScrollersAt(el, stop) {
		const out = [];
		for (let n = el; n && n !== stop && n.nodeType === 1; n = n.parentElement) {
			let can = n.matches(SWIPE_SCROLLER_SELECTOR);
			if (!can) { const ox = getComputedStyle(n).overflowX; can = ox === 'auto' || ox === 'scroll'; }
			if (can && n.scrollWidth > n.clientWidth + 1) out.push({ el: n, left: n.scrollLeft });
		}
		return out;
	}
	function swipeScrollerMoved(list) {
		return !!list && list.some((s) => s.el.scrollLeft !== s.left);
	}

	/* ---- 「イベント」と「取得できるスキル」の小窓の部品（①とオススメサポで共有） ---- */
	function eventTitle(e) {
		if (e.kind === 'umaEvent') return e.eventName || ((e.index + 1) + 'つ目');
		if (e.kind === 'scenarioEvent') return (e.name || '') + (e.when ? '（' + e.when + '）' : '');
		// グループのカードだけ言い方を変える: 連続イベントは「N番目」（step はおでかけの通し番号）、共通イベントは「共通イベント N（キャラクター名）」
		// （メンバーごとに同じ見出しが並ぶため名前を添える。N はそのキャラクターの共通イベントの中での通し番号＝index+1。キャラクターが変わると1から）
		const inGroup = !!(e.cardId && (findCard(e.cardId) || {}).isGroup === true);
		if (e.kind === 'commonEvent') {
			// 固定のイベント（データの fixed が true）は「固定イベント（時期）」。時期（when）が無ければ「固定イベント」
			if (e.fixed) return '固定イベント' + (typeof e.when === 'string' && e.when ? '（' + e.when + '）' : '');
			if (inGroup && e.charaName) return '共通イベント ' + (e.index + 1) + '（' + e.charaName + '）';
			return '共通イベント' + (isNonNegInt(e.step) ? ' ' + e.step + '回目' : ' ' + (e.index + 1));
		}
		if (inGroup && isNonNegInt(e.step)) return e.step + '番目';
		return isNonNegInt(e.step) ? e.step + '回目' : (e.index + 1) + 'つ目';
	}
	/**
	 * スキル名の文字の色のクラス。①の表と同じ見分け（rowToneOf）で、回復・デバフ・緑。どれでもなければ空。
	 * 小窓の右の一覧と左の選択肢のスキル名に付ける（条件を満たしていない・未選択のものには付けない＝灰色のまま）
	 */
	function evToneClassOf(skillId) {
		const t = rowToneOf(skillId);
		return t.heal ? ' usd-ev-tone--heal' : t.debuff ? ' usd-ev-tone--debuff' : t.passive ? ' usd-ev-tone--passive' : '';
	}
	/** 取得できるスキルの1件（3行：スキル名／基礎Pt／公式の説明文）。絞り込みで外れるものは灰色、未選択のイベントしだいのものは薄く「未選択」の印 */
	function eventSkillRowEl(it, maybe, dim, tag) {
		// 金スキルの行は金色の帯（①の表の金の行と同じ地）。条件を満たしていない金スキルには地と縦バーを付けない
		const ptRow = skillPtData.skillPt instanceof Map ? skillPtData.skillPt.get(it.skillId) : null;
		const gold = !!ptRow && ptRow.rarity === 'gold' && !dim;
		const li = infoEl('li', 'usd-ev-skill' + (maybe ? ' usd-ev-skill--maybe' : '') + (dim ? ' usd-ev-skill--dim' : '') + (gold ? ' usd-ev-skill--gold' : ''));
		li.setAttribute('data-usd-el', 'ev-skill');
		if (gold) li.setAttribute('data-usd-gold', '1');
		li.setAttribute('data-skill-id', it.skillId);
		if (maybe) li.setAttribute('data-usd-maybe', '1');
		if (dim) li.setAttribute('data-usd-dim', '1');
		const name = infoEl('p', 'usd-ev-skill-name' + (maybe || dim ? '' : evToneClassOf(it.skillId)), getSkillName(it.skillId));
		if (maybe) {
			const tag = infoEl('span', 'usd-ev-tag', '未選択');
			tag.setAttribute('data-usd-el', 'ev-skill-tag');
			name.appendChild(tag);
		}
		// 小さな札（オススメサポの小窓から開いたとき、その計算で数えたスキルに「対象」。①の小窓では出さない）
		if (tag) {
			const t = infoEl('span', 'usd-ev-tag usd-ev-tag--target', tag);
			t.setAttribute('data-usd-el', 'ev-skill-target');
			name.appendChild(t);
		}
		li.appendChild(name);
		const ptText = basePtText(it.skillId);
		if (ptText) {
			const pt = infoEl('p', 'usd-ev-skill-pt', ptText);
			pt.setAttribute('data-usd-el', 'ev-skill-pt');
			li.appendChild(pt);
		}
		// 公式の説明文（小窓の幅で折り返して全文）
		const desc = infoEl('div', 'usd-ev-skill-desc', '');
		desc.setAttribute('data-usd-el', 'ev-skill-desc');
		desc.setAttribute('data-skill-id', it.skillId);
		li.appendChild(desc);
		settleSkillInfoDesc(it.skillId, desc);
		return li;
	}
	/**
	 * 衣装の小窓の進化先の行。ほかの行と同じ3行（名前／基礎Pt〔0 なので「Pt 不要」。進化スキルの説明の小窓と同じ〕／公式の説明文）で、
	 * 進化先の色（--evo- の変数）の面と枠。「進」の印は付けない。絞り込みでは灰色にしない（レースの条件では絞らない）
	 */
	function evolvedSkillRowEl(skillId) {
		const li = infoEl('li', 'usd-ev-skill usd-ev-skill--evo');
		li.setAttribute('data-usd-el', 'ev-skill-evo');
		li.setAttribute('data-skill-id', skillId);
		li.appendChild(infoEl('p', 'usd-ev-skill-name', getSkillName(skillId)));
		const ptText = basePtText(skillId);
		if (ptText) {
			const pt = infoEl('p', 'usd-ev-skill-pt', ptText);
			pt.setAttribute('data-usd-el', 'ev-skill-pt');
			li.appendChild(pt);
		}
		const desc = infoEl('div', 'usd-ev-skill-desc', '');
		desc.setAttribute('data-usd-el', 'ev-skill-desc');
		desc.setAttribute('data-skill-id', skillId);
		li.appendChild(desc);
		settleSkillInfoDesc(skillId, desc);
		return li;
	}
	/** 行の名前の先頭に「└」を付ける（depth 1＝金スキル、2＝その下の白スキル〔1段下げる〕）。進化スキルの説明の小窓と同じ部品 */
	function markEvoRow(li, depth) {
		const name = li.querySelector('.usd-ev-skill-name');
		const m = infoEl('span', 'usd-info-evorel-mark usd-ev-evomark', '└');
		m.setAttribute('aria-hidden', 'true');
		m.setAttribute('data-usd-el', 'ev-evo-mark');
		if (name) name.insertBefore(m, name.firstChild);
		li.setAttribute('data-usd-evo-depth', String(depth));
		if (depth >= 2) li.classList.add('usd-ev-skill--evochild');
		return li;
	}
	/** 金スキルの直下に並べる下位の白の行。名前の先頭に「└」（markEvoRow と同じ部品）。字下げはしない */
	function markGoldWhiteRow(li, goldId) {
		const name = li.querySelector('.usd-ev-skill-name');
		const m = infoEl('span', 'usd-info-evorel-mark usd-ev-evomark', '└');
		m.setAttribute('aria-hidden', 'true');
		m.setAttribute('data-usd-el', 'ev-gold-white-mark');
		if (name) name.insertBefore(m, name.firstChild);
		li.classList.add('usd-ev-skill--goldwhite');
		li.setAttribute('data-usd-gold-white-of', goldId);
		return li;
	}
	/**
	 * 「イベント」と「取得できるスキル」の小窓の中身。①の列見出しのバッジと、オススメサポのカード名で共有。
	 *   o.wanted … 絞り込みの述語（外れるスキルを灰色に。無ければ null）／o.interactive … 選択肢を押して選べるか（①＝true、オススメサポ＝false の表示だけ）
	 *   o.onChoose(e, c) … 選択肢を押したとき（interactive のとき）／o.showUnselected … 「未選択N件」の行を出すか
	 *   o.getPane() / o.setPane(n) … 狭い幅で見せているペイン（0＝イベント、1＝取得できるスキル）の持ち主／o.tagOf(skillId) … 取得できるスキルの行に付ける札（無ければ null）
	 */
	function buildEventsInfo(body, res, memberKey, o) {
		const wanted = o.wanted || null;
		const list = res.events.filter(e => e.memberKey === memberKey);
		// 取得の切り替えの未確認（キャラクターの小窓をまだ開いていない user のイベント）も「未選択」の数に入れる
		const unsel = list.filter(e => e.pending).length + (res.acquireEvents || []).filter(e => e.memberKey === memberKey && e.unseen).length;
		// 読み取り専用の行。未選択の数には入れない
		const info = (res.infoEvents || []).filter(e => e.memberKey === memberKey);
		// 結果の切り替えを持つイベント。操作できる小窓（①）だけに出す。「選べるイベント」にあるものは、その箱の中に結果ボタンを足し、
		// ないもの（選択肢が1つで結果が分かれるイベントなど）は結果ボタンだけの箱で出す。未選択の数には数えない
		const resultsAll = o.interactive && typeof o.onPickResult === 'function' ? (res.resultEvents || []).filter(e => e.memberKey === memberKey) : [];
		const resultByKey = new Map(resultsAll.map(e => [e.eventKey, e]));
		const resultOnly = resultsAll.filter(re => !list.some(e => e.eventKey === re.eventKey));
		// 取得の切り替え（acquireMode が "user"）。操作できる小窓（①）だけに出す。ゲーム内の選択肢が複数で段階の無いイベントは、選択肢の箱の下に条件のボタンを足し、
		// ほか（段階ありのイベント・選択肢が1つのイベント）は、イベント名・補足文・ボタンの行だけの箱で出す
		const acquireAll = o.interactive && typeof o.onAcquire === 'function' ? (res.acquireEvents || []).filter(e => e.memberKey === memberKey) : [];
		const acquireByKey = new Map(acquireAll.map(e => [e.eventKey, e]));
		const acquireOnly = acquireAll.filter(ae => !list.some(e => e.eventKey === ae.eventKey));
		const panes = infoEl('div', 'usd-ev-panes');
		panes.setAttribute('data-usd-el', 'events-panes');
		const left = infoEl('section', 'usd-ev-pane usd-ev-pane--events');
		left.setAttribute('data-usd-el', 'events-pane-events');
		const right = infoEl('section', 'usd-ev-pane usd-ev-pane--skills');
		right.setAttribute('data-usd-el', 'events-pane-skills');
		panes.appendChild(left);
		panes.appendChild(right);
		body.appendChild(panes);
		// ── 左：今のイベントの一覧（回の見出し・選択肢のボタン・自動の印） ──
		if (o.showUnselected) {
			const head = infoEl('p', 'usd-roster-note', '未選択' + unsel + '件');
			head.setAttribute('data-usd-el', 'events-unselected');
			left.appendChild(head);
		}
		// キャラクター共通の固定のイベント。シナリオの固定のイベントと同じ箱（addFixedEvent）で、ほかのイベントの後ろに出す
		const fixedList = memberKey === SCENARIO_KEY ? [] : (res.fixedEvents || []).filter(e => e.memberKey === memberKey);
		if (list.length === 0 && info.length === 0 && resultOnly.length === 0 && acquireOnly.length === 0 && fixedList.length === 0) {
			const p = infoEl('p', 'usd-info-desc--pending', '選ぶイベントはありません');
			p.setAttribute('data-usd-el', 'events-none');
			left.appendChild(p);
		}
		// 結果のボタン（結果の数だけ。選んだものは --on。名前（大成功・成功・失敗）は出さず、中身〔スキル名 Lv／スキルなし〕で出す）。
		// 選択肢が複数あるイベントで、選んでいる選択肢が結果を持つときはその選択肢の中身、そうでなければ結果を持つ選択肢の中身をまとめて出す
		const resultGroupEl = (re, e) => {
			const group = infoEl('div', 'usd-roster-choices usd-roster-results');
			group.setAttribute('role', 'radiogroup');
			group.setAttribute('data-usd-el', 'result-group');
			group.setAttribute('aria-label', eventTitle(re) + 'の結果');
			const chosen = e && e.chosen !== null && e.chosen !== undefined && re.byChoice[e.chosen] ? e.chosen : null;
			for (let p = 0; p < re.count; p++) {
				const merged = new Map();
				re.byChoice.forEach((rs, ci) => {
					if (!rs || (chosen !== null && ci !== chosen)) return;
					(rs[Math.min(p, rs.length - 1)] || []).forEach(ref => {
						const cur = merged.get(ref.skillId);
						if (!cur || (isNonNegInt(ref.hintLevel) && (!isNonNegInt(cur.hintLevel) || ref.hintLevel > cur.hintLevel))) merged.set(ref.skillId, ref);
					});
				});
				const on = re.pos === p;
				const btn = infoEl('button', 'usd-roster-choice usd-roster-result' + (on ? ' usd-roster-choice--on' : ''));
				btn.type = 'button';
				btn.setAttribute('role', 'radio');
				btn.setAttribute('aria-checked', on ? 'true' : 'false');
				btn.setAttribute('data-usd-el', 'result-choice');
				btn.setAttribute('data-event-key', re.eventKey);
				btn.setAttribute('data-result', String(p));
				const ul = infoEl('span', 'usd-roster-choiceskills');
				if (merged.size === 0) ul.appendChild(infoEl('span', 'usd-roster-choiceskill usd-roster-choiceskill--none', 'スキルなし'));
				merged.forEach(ref => {
					const dim = wanted && !wanted(ref.skillId);
					const sp = infoEl('span', 'usd-roster-choiceskill' + (dim ? ' usd-roster-choiceskill--dim' : evToneClassOf(ref.skillId)), getSkillName(ref.skillId) + (isNonNegInt(ref.hintLevel) ? ' Lv' + ref.hintLevel : ''));
					if (dim) sp.setAttribute('data-usd-dim', '1');
					ul.appendChild(sp);
				});
				btn.appendChild(ul);
				btn.addEventListener('click', () => o.onPickResult(re, p));
				group.appendChild(btn);
			}
			return group;
		};
		// 取得の切り替えの補足文（小さな灰色の1行。折り返してよい）と、段階（または条件）のボタンの行。ボタンは「ラベル スキル名 Lv」（選択肢のボタンと同じ作り）。
		// 選べるのは1つ（排他）。選んでいるボタンをもう一度押すと解除。常に押せる（無効にしない）。選んだものは --on
		const acquireParts = (box, ae) => {
			if (ae.note) {
				const note = infoEl('p', 'usd-roster-acquirenote', ae.note);
				note.setAttribute('data-usd-el', 'acquire-note');
				box.appendChild(note);
			}
			const group = infoEl('div', 'usd-roster-choices usd-roster-acquire');
			group.setAttribute('role', 'group');
			group.setAttribute('data-usd-el', 'acquire-group');
			group.setAttribute('aria-label', eventTitle(ae) + 'の取得');
			ae.options.forEach((opt, i) => {
				const on = ae.stage === i;
				const btn = infoEl('button', 'usd-roster-choice usd-roster-acquire-btn' + (on ? ' usd-roster-choice--on' : ''));
				btn.type = 'button';
				btn.setAttribute('aria-pressed', on ? 'true' : 'false');
				btn.setAttribute('data-usd-el', 'acquire-choice');
				btn.setAttribute('data-event-key', ae.eventKey);
				btn.setAttribute('data-acquire', String(i));
				if (opt.label !== '') btn.appendChild(infoEl('span', 'usd-roster-acquirelabel', opt.label));
				const ul = infoEl('span', 'usd-roster-choiceskills');
				if (opt.skills.length === 0) ul.appendChild(infoEl('span', 'usd-roster-choiceskill usd-roster-choiceskill--none', 'スキルなし'));
				opt.skills.forEach(sk => {
					const dim = wanted && !wanted(sk.skillId);
					const sp = infoEl('span', 'usd-roster-choiceskill' + (dim ? ' usd-roster-choiceskill--dim' : evToneClassOf(sk.skillId)), getSkillName(sk.skillId) + (isNonNegInt(sk.hintLevel) ? ' Lv' + sk.hintLevel : ''));
					if (dim) sp.setAttribute('data-usd-dim', '1');
					ul.appendChild(sp);
				});
				btn.appendChild(ul);
				btn.addEventListener('click', () => o.onAcquire(ae, i));
				group.appendChild(btn);
			});
			box.appendChild(group);
		};
		// 「既定と違う選択」の印。列見出しの点と同じ条件を、イベント1件について見る
		// （結果の切り替えが結果1以外、または取得の段階が有効）。見出しの右に付ける。点は飾り（aria-hidden）、読み上げは視覚的に隠した文。
		// 選択肢が複数あるイベントも、点はイベントに1つ
		const markNonDefault = (t, on) => {
			if (!on) return;
			const dot = infoEl('span', 'usd-roster-rowdot');
			dot.setAttribute('data-usd-el', 'event-nondefault-dot');
			dot.setAttribute('aria-hidden', 'true');
			t.appendChild(dot);
			t.appendChild(infoEl('span', 'usd-roster-srnote', '（既定と違う選択）'));
		};
		const addChoiceEvent = (e) => {
			const box = infoEl('div', 'usd-roster-event');
			box.setAttribute('data-usd-el', 'event');
			box.setAttribute('data-event-key', e.eventKey);
			const t = infoEl('p', 'usd-roster-eventtitle', eventTitle(e));
			if (e.chosen !== null && e.auto) {
				const tag = infoEl('span', 'usd-roster-autotag usd-roster-autotag--auto', '自動');
				tag.setAttribute('data-usd-el', 'event-auto');
				t.appendChild(global.document.createTextNode(' '));
				t.appendChild(tag);
			}
			box.appendChild(t);
			// 育成ウマ娘のイベントの条件文。データの condition をそのまま。空なら要素そのものを作らない。
			// 取得の切り替えのあるイベントは、条件文を下の条件のボタンの文にするので、灰色の行は出さない
			const acq = acquireByKey.get(e.eventKey);
			if (!acq && typeof e.condition === 'string' && e.condition !== '') {
				const cond = infoEl('p', 'usd-roster-eventcond', e.condition);
				cond.setAttribute('data-usd-el', 'event-cond');
				box.appendChild(cond);
			}
			const group = infoEl('div', 'usd-roster-choices');
			group.setAttribute('role', 'radiogroup');
			group.setAttribute('aria-label', eventTitle(e) + 'の選択肢');
			e.choices.forEach(c => {
				const on = e.chosen === c.index;
				const btn = infoEl('button', 'usd-roster-choice' + (on ? ' usd-roster-choice--on' : ''));
				btn.type = 'button';
				btn.setAttribute('role', 'radio');
				btn.setAttribute('aria-checked', on ? 'true' : 'false');
				btn.setAttribute('data-usd-el', 'event-choice');
				btn.setAttribute('data-event-key', e.eventKey);
				btn.setAttribute('data-choice', String(c.index));
				const lab = infoEl('span', 'usd-roster-choicelabel', c.label || ('選択肢' + (c.index + 1)));
				btn.appendChild(lab);
				// シナリオのイベント: 編成にいるキャラクターのときの選択肢か、いないときのものかを添える
				if (c.state) {
					const st = infoEl('span', 'usd-roster-choicestate', c.state === 'linked' ? '編成時' : '非編成時');
					st.setAttribute('data-usd-el', 'event-choice-state');
					btn.appendChild(st);
				}
				const ul = infoEl('span', 'usd-roster-choiceskills');
				if (c.skills.length === 0) ul.appendChild(infoEl('span', 'usd-roster-choiceskill usd-roster-choiceskill--none', 'スキルなし'));
				c.skills.forEach(s => {
					const dim = wanted && !wanted(s.skillId);
					const sp = infoEl('span', 'usd-roster-choiceskill' + (dim ? ' usd-roster-choiceskill--dim' : evToneClassOf(s.skillId)),
						getSkillName(s.skillId) + (isNonNegInt(s.hintLevel) ? ' Lv' + s.hintLevel : ''));
					if (dim) sp.setAttribute('data-usd-dim', '1');
					ul.appendChild(sp);
				});
				btn.appendChild(ul);
				if (o.interactive) btn.addEventListener('click', () => o.onChoose(e, c));
				else { btn.classList.add('usd-roster-choice--static'); btn.tabIndex = -1; btn.setAttribute('data-usd-static', '1'); }
				group.appendChild(btn);
			});
			box.appendChild(group);
			const re = resultByKey.get(e.eventKey);
			// 選んでいる選択肢が結果を持たなくても出す（結果を切り替えると、自動で選ばれる選択肢が変わることがあり、出なくなると戻せなくなるため）
			if (re) box.appendChild(resultGroupEl(re, e));
			// 取得の切り替え（段階の無い user のイベント）: 選択肢のボタンの下に、補足文と条件のボタンを別の段として出す
			if (acq) acquireParts(box, acq);
			markNonDefault(t, !!((re && re.pos > 0) || (acq && acq.acquired)));
			left.appendChild(box);
		};
		// 結果ボタンだけの箱（選択肢が1つで、結果が分かれるイベント）
		const addResultEvent = (re) => {
			const box = infoEl('div', 'usd-roster-event');
			box.setAttribute('data-usd-el', 'event-result');
			box.setAttribute('data-event-key', re.eventKey);
			const rt = infoEl('p', 'usd-roster-eventtitle', eventTitle(re));
			markNonDefault(rt, re.pos > 0);
			box.appendChild(rt);
			// 結果が確率で決まる目印（randomResult）のあるイベントは条件文を持つ。灰色の行で添える
			if (re.condition) {
				const cond = infoEl('p', 'usd-roster-eventcond', re.condition);
				cond.setAttribute('data-usd-el', 'event-cond');
				box.appendChild(cond);
			}
			box.appendChild(resultGroupEl(re, null));
			left.appendChild(box);
		};
		// 取得の切り替えだけの箱（段階ありのイベント・選択肢が1つの user のイベント）: イベント名・（段階ありのときだけ）条件文の灰色の行・補足文・ボタンの行。
		// 段階の無いイベントは、条件文をボタンの文に含めるので、灰色の行は出さない
		const addAcquireEvent = (ae) => {
			const box = infoEl('div', 'usd-roster-event');
			box.setAttribute('data-usd-el', 'event-acquire');
			box.setAttribute('data-event-key', ae.eventKey);
			const at = infoEl('p', 'usd-roster-eventtitle', eventTitle(ae));
			markNonDefault(at, !!ae.acquired);
			box.appendChild(at);
			if (ae.staged && ae.condition !== '') {
				const cond = infoEl('p', 'usd-roster-eventcond', ae.condition);
				cond.setAttribute('data-usd-el', 'event-cond');
				box.appendChild(cond);
			}
			acquireParts(box, ae);
			left.appendChild(box);
		};
		// 確定のイベント（選択肢なし。シナリオの固定イベント）: 得るスキルとヒントレベルを並べるだけ
		const addFixedEvent = (fe) => {
			const box = infoEl('div', 'usd-roster-event');
			box.setAttribute('data-usd-el', 'event-fixed');
			const t = infoEl('p', 'usd-roster-eventtitle', fe.name + (fe.when ? '（' + fe.when + '）' : ''));
			const tag = infoEl('span', 'usd-roster-autotag', '確定');
			tag.setAttribute('data-usd-el', 'event-fixed-tag');
			t.appendChild(global.document.createTextNode(' '));
			t.appendChild(tag);
			box.appendChild(t);
			const ul = infoEl('div', 'usd-roster-choiceskills');
			fe.skills.filter(x => findSkill(x.skillId)).forEach(x => {
				const sp = infoEl('span', 'usd-roster-choiceskill' + evToneClassOf(x.skillId), getSkillName(x.skillId) + (isNonNegInt(x.hintLevel) ? ' Lv' + x.hintLevel : ''));
				sp.setAttribute('data-usd-el', 'event-fixed-skill');
				ul.appendChild(sp);
			});
			box.appendChild(ul);
			left.appendChild(box);
		};
		// 読み取り専用の行: イベント名・条件文・得るスキル（「スキル名 LvN」を「、」区切り）。ボタンにせず、選択肢の枠も付けない
		const addInfoEvent = (e) => {
			const box = infoEl('div', 'usd-roster-event');
			box.setAttribute('data-usd-el', 'event-info');
			box.setAttribute('data-event-key', e.eventKey);
			box.appendChild(infoEl('p', 'usd-roster-eventtitle', eventTitle(e)));
			const cond = infoEl('p', 'usd-roster-eventcond', e.condition);
			cond.setAttribute('data-usd-el', 'event-cond');
			box.appendChild(cond);
			const sk = infoEl('p', 'usd-roster-infoskills', e.skills.length === 0 ? 'スキルなし'
				: e.skills.map(s => getSkillName(s.skillId) + (isNonNegInt(s.hintLevel) ? ' Lv' + s.hintLevel : '')).join('、'));
			sk.setAttribute('data-usd-el', 'event-info-skills');
			box.appendChild(sk);
			left.appendChild(box);
		};
		if (memberKey === SCENARIO_KEY && res.scenario) {
			// シナリオは、データの並び（イベント1・2・3…）のまま。選択式は選択肢のボタン、確定は一覧
			res.scenario.events.forEach(se => {
				if (se.type === 'fixed') { addFixedEvent(se); return; }
				const ce = list.find(x => x.eventKey === se.eventKey);
				if (ce) addChoiceEvent(ce);
			});
		} else if (info.length > 0 || resultOnly.length > 0 || acquireOnly.length > 0) {
			// 選べる行・読み取り専用の行・結果ボタンだけの箱・取得の切り替えの箱を、イベントの並び（位置 N）のまま混ぜる
			list.map(e => ({ i: e.index, f: () => addChoiceEvent(e) })).concat(info.map(e => ({ i: e.index, f: () => addInfoEvent(e) })))
				.concat(resultOnly.map(e => ({ i: e.index, f: () => addResultEvent(e) })))
				.concat(acquireOnly.map(e => ({ i: e.index, f: () => addAcquireEvent(e) })))
				.sort((a, b) => a.i - b.i).forEach(x => x.f());
		} else {
			list.forEach(addChoiceEvent);
		}
		fixedList.forEach(addFixedEvent);
		// ── 右：取得できるスキル。いまの選択（自動を含む）で得るもの（●）を先に、未選択のイベントしだいのもの（△）を薄く「未選択」の印つきで後ろに。
		//    絞り込みで外れるスキルは灰色で残す。選択を変えるたびに描き直す ──
		const h3 = infoEl('p', 'usd-ev-skills-title', '取得できるスキル');
		h3.setAttribute('data-usd-el', 'ev-skills-title');
		right.appendChild(h3);
		const mine = res.items.filter(it => it.members.indexOf(memberKey) !== -1);
		const sure = mine.filter(it => it.sureMembers.indexOf(memberKey) !== -1);
		const maybe = mine.filter(it => it.sureMembers.indexOf(memberKey) === -1);
		if (mine.length === 0) {
			right.appendChild(infoEl('p', 'usd-info-desc--pending', '取得できるスキルはありません'));
		} else {
			const ul = infoEl('ul', 'usd-ev-skilllist');
			ul.setAttribute('data-usd-el', 'ev-skills');
			// 自動で選んだ選択肢のスキル。●の行に、左のイベントと同じ「自動」の札を名前の後ろに付ける
			// （同じスキルをほかの由来でも得るときも、●の行なら付ける。△の行には付けない）
			const autoIds = new Set();
			list.forEach(e => { if (e.auto && e.chosen !== null) ((e.choices[e.chosen] || {}).skills || []).forEach(sk => autoIds.add(sk.skillId)); });
			const rowOf = (x) => {
				const li = eventSkillRowEl(x.it, x.maybe, !!wanted && !wanted(x.it.skillId), o.tagOf ? o.tagOf(x.it.skillId) : null);
				if (!x.maybe && autoIds.has(x.it.skillId)) {
					const nm = li.querySelector('.usd-ev-skill-name');
					const tg = infoEl('span', 'usd-roster-autotag usd-roster-autotag--auto', '自動');
					tg.setAttribute('data-usd-el', 'ev-skill-auto');
					if (nm) nm.appendChild(tg);
				}
				return li;
			};
			const ordered = sure.map(it => ({ it: it, maybe: false })).concat(maybe.map(it => ({ it: it, maybe: true })));
			// 衣装の小窓（育成ウマ娘）だけ: 進化先がある金スキルは、上に進化先（その衣装の候補すべて。レースの条件では絞らない）、
			// 下にその前段の白スキル（同じ一覧にあるもの）を置き、進化 → └ 金 → └ 白 でつなぐ（進化スキルの説明の小窓と同じ「└」）。
			// 進化先が無い金スキルとほかの行には、この組み方をしない。シナリオの進化（パターンB）は出さない
			const evoOf = new Map((o.evoUmaId ? evolutionRowsOfUma(o.evoUmaId) : []).map(r => [r.baseSkillId, r.evolvedSkillIds]));
			const whitesOf = (g) => {
				const su = skillPtData.stepUp, pt = skillPtData.skillPt;
				return (su && typeof su.prevOf === 'function' ? su.prevOf(g) : []).filter(id => { const r = pt instanceof Map ? pt.get(id) : null; return !!r && r.rarity === 'white'; });
			};
			const moved = new Set();
			ordered.forEach(x => { if (evoOf.has(x.it.skillId)) whitesOf(x.it.skillId).forEach(w => { if (!moved.has(w) && ordered.some(y => y.it.skillId === w)) moved.add(w); }); });
			// ほかの金スキル（上の進化の並びに入らないもの）は、一覧にある下位の白だけを、金の直下に「└」で並べる（字下げなし。
			// 一覧に無い白は足さない）。下位の白は前段データ（skill-step-up.json）を根までさかのぼる。組にするのは「確定」どうし・「未選択」どうしだけ
			const rarityOf = (id) => { const r = skillPtData.skillPt instanceof Map ? skillPtData.skillPt.get(id) : null; return r ? r.rarity : null; };
			const chainWhitesOf = (g) => {
				const su = skillPtData.stepUp, out = [], seen = new Set();
				if (!su || typeof su.prevOf !== 'function') return out;
				const walk = (id) => su.prevOf(id).forEach(p => { if (seen.has(p)) return; seen.add(p); if (rarityOf(p) === 'white') out.push(p); walk(p); });
				walk(g);
				return out;
			};
			const goldWhites = new Map();
			ordered.forEach(x => {
				if (evoOf.has(x.it.skillId) || rarityOf(x.it.skillId) !== 'gold') return;
				const ws = chainWhitesOf(x.it.skillId).map(w => ordered.find(y => y.it.skillId === w && y.maybe === x.maybe)).filter(y => y && !moved.has(y.it.skillId));
				if (ws.length === 0) return;
				ws.forEach(y => moved.add(y.it.skillId));
				goldWhites.set(x.it.skillId, ws);
			});
			// 行のまとまり（進化の組・金と下位の白の組・1行）。head は区分と並びを決める行（進化の組は金、金の組は金）
			const placed = new Set();
			const units = [];
			ordered.forEach(x => {
				if (moved.has(x.it.skillId) || placed.has(x.it.skillId)) return;
				const targets = evoOf.get(x.it.skillId);
				if (!targets) {
					const rows = [{ x: x, make: () => rowOf(x) }];
					(goldWhites.get(x.it.skillId) || []).forEach(y => { placed.add(y.it.skillId); rows.push({ x: y, make: () => markGoldWhiteRow(rowOf(y), x.it.skillId) }); });
					units.push({ head: x, evo: false, rows: rows });
					return;
				}
				const rows = targets.map(t => ({ x: null, make: () => evolvedSkillRowEl(t) }));
				rows.push({ x: x, make: () => markEvoRow(rowOf(x), 1) });
				whitesOf(x.it.skillId).forEach(w => {
					const y = ordered.find(z => z.it.skillId === w);
					if (y && !placed.has(w)) { placed.add(w); rows.push({ x: y, make: () => markEvoRow(rowOf(y), 2) }); }
				});
				units.push({ head: x, evo: true, rows: rows });
			});
			// 区分の順。キャラ＝固有 → 進化 → 進化先の無い金（└白）→ その他の白 → イベントで得るスキル（札「イベントスキル」）、
			// サポカ＝金（└白）→ その他の白 → 共通イベントで得るスキル（連続イベントで得る行は金・白に混ぜて札「連続イベントX回目」）。
			// 区分は head の由来（computeRosterSkills の sources）で決める。ヒント（キャラは初期・覚醒）でも得るものはそちらの区分。下位の白は金と一緒に動く。
			// 区分ごとに 確定 → 未選択、その中は既定の並び（ゲーム内の並び）の逆。既定の並びに無いものは、その区分の最後に元の並びのまま。シナリオの小窓は並べ替えない
			const mem = res.members.find(m => m.key === memberKey);
			const memKind = mem ? mem.kind : null;
			const kindsOf = new Map();
			const stepsOf = new Map();
			(res.sources || []).forEach(s => {
				if (s.memberKey !== memberKey) return;
				if (!kindsOf.has(s.skillId)) kindsOf.set(s.skillId, new Set());
				kindsOf.get(s.skillId).add(s.kind);
				// 連続イベントの回（データの step）。鍵は card:<ID>#<回の並びの位置>
				const mm = s.kind === 'event' && typeof s.eventKey === 'string' ? /^card:(.+)#(\d+)$/.exec(s.eventKey) : null;
				const ev = mm ? ((findEventRow(mm[1]) || {}).chain || [])[Number(mm[2])] : null;
				if (ev && isNonNegInt(ev.step)) {
					if (!stepsOf.has(s.skillId)) stepsOf.set(s.skillId, []);
					if (stepsOf.get(s.skillId).indexOf(ev.step) === -1) stepsOf.get(s.skillId).push(ev.step);
				}
			});
			const hasKind = (id, k) => !!kindsOf.get(id) && kindsOf.get(id).has(k);
			const catOf = (u) => {
				const id = u.head.it.skillId;
				const r = rarityOf(id);
				if (memKind === 'uma') {
					if (r === 'unique') return 'unique';
					if (u.evo) return 'evo';
					if (!hasKind(id, 'uma') && hasKind(id, 'umaEvent')) return 'event';
					return r === 'gold' ? 'gold' : 'white';
				}
				if (hasKind(id, 'hint') || hasKind(id, 'event')) return r === 'gold' ? 'gold' : 'white';
				return 'common';
			};
			const CAT_ORDER = { uma: ['unique', 'evo', 'gold', 'white', 'event'], card: ['gold', 'white', 'common'] }[memKind];
			let sorted = units;
			if (CAT_ORDER) {
				units.forEach((u, n) => { u.cat = catOf(u); u.n = n; u.pos = skillDisplayPos ? skillDisplayPos.get(String(u.head.it.skillId)) : undefined; });
				const byNewer = (a, b) => (a.pos === undefined) - (b.pos === undefined) || (a.pos !== undefined && b.pos !== undefined ? b.pos - a.pos : 0) || a.n - b.n;
				sorted = [];
				CAT_ORDER.forEach(c => [false, true].forEach(mb => units.filter(u => u.cat === c && u.head.maybe === mb).sort(byNewer).forEach(u => sorted.push(u))));
			}
			const addSrcTag = (li, text, el) => {
				const nm = li.querySelector('.usd-ev-skill-name');
				if (!nm) return;
				const tg = infoEl('span', 'usd-roster-autotag', text);
				tg.setAttribute('data-usd-el', el);
				nm.appendChild(tg);
			};
			sorted.forEach(u => u.rows.forEach(row => {
				const li = row.make();
				const id = row.x ? row.x.it.skillId : null;
				if (id !== null && memKind === 'card' && stepsOf.has(id)) addSrcTag(li, '連続イベント' + stepsOf.get(id).sort((a, b) => a - b).join('・') + '回目', 'ev-skill-chain');
				if (id !== null && memKind === 'uma' && u.cat === 'event') addSrcTag(li, 'イベントスキル', 'ev-skill-event');
				ul.appendChild(li);
			}));
			right.appendChild(ul);
		}
		// ── 狭い幅（1列）では「イベント」「スキル」の2つのタブで切り替える。タブの見た目・押し方（クリック・←→・Home/End）・左右スワイプは、
		//    ①②③のタブと同じ部品（css/shell.css の .step-tabs／.step-tab。WAI-ARIA の tablist）と、同じスワイプの決まり（swipeDirectionOf）。
		//    広い幅（2列）ではタブを出さず、2つのペインを並べたまま ──
		const tabs = infoEl('div', 'step-tabs usd-ev-tabs');
		tabs.setAttribute('role', 'tablist');
		tabs.setAttribute('aria-label', '小窓の表示');
		tabs.setAttribute('data-usd-el', 'events-tabs');
		const tabEls = [['イベント', 'events'], ['スキル', 'skills']].map(([label, key], n) => {
			const b = infoEl('button', 'step-tab');
			b.type = 'button';
			b.setAttribute('role', 'tab');
			b.setAttribute('data-usd-el', 'events-tab');
			b.setAttribute('data-pane', String(n));
			b.setAttribute('data-pane-key', key);
			b.appendChild(infoEl('span', 'step-tab-label', label));
			b.addEventListener('click', () => setPane(n));
			tabs.appendChild(b);
			return b;
		});
		const setPane = (n) => {
			o.setPane(n);
			panes.setAttribute('data-active-pane', String(n));
			tabEls.forEach((b, i) => { b.setAttribute('aria-selected', i === n ? 'true' : 'false'); b.tabIndex = i === n ? 0 : -1; });
		};
		tabs.addEventListener('keydown', (e) => {
			const cur = o.getPane() === 1 ? 1 : 0;
			const next = { ArrowRight: (cur + 1) % 2, ArrowLeft: (cur + 1) % 2, Home: 0, End: 1 }[e.key];
			if (next === undefined) return;
			e.preventDefault();
			setPane(next);
			tabEls[next].focus();
		});
		// 左右スワイプ（タッチのときだけ。タブが見えている＝1列のときだけ）。入力欄から始まった動きは切り替えにしない。
		// 横に送れる部品の上では、その動きで部品が送られたときだけ切り替えない（swipeScrollersAt）
		let swipeStart = null;
		const swipeBlocked = (el) => { for (let n = el; n && n !== panes && n.nodeType === 1; n = n.parentElement) { if (n.matches('input, textarea, select, [contenteditable]')) return true; } return false; };
		panes.addEventListener('touchstart', (e) => {
			swipeStart = null;
			if (e.touches.length !== 1 || tabs.getClientRects().length === 0 || swipeBlocked(e.target)) return;
			swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, scrollers: swipeScrollersAt(e.target, panes) };
		}, { passive: true });
		panes.addEventListener('touchcancel', () => { swipeStart = null; }, { passive: true });
		panes.addEventListener('touchend', (e) => {
			const st = swipeStart;
			swipeStart = null;
			if (!st || e.changedTouches.length !== 1) return;
			const t = e.changedTouches[0];
			const dir = swipeDirectionOf(t.clientX - st.x, t.clientY - st.y);
			const next = (o.getPane() === 1 ? 1 : 0) + dir;
			if (dir === 0 || next < 0 || next > 1 || swipeScrollerMoved(st.scrollers)) return;
			setPane(next);
		}, { passive: true });
		body.insertBefore(tabs, panes);
		setPane(o.getPane() === 1 ? 1 : 0);
		// 公式の説明文は、小窓を開いたときに1回だけ読む（読めなければ「説明文は準備中です」）。読み終えたら、まだ同じ小窓なら各行を整える
		const token = skillInfoToken;
		if (skillDescState.status !== 'ok') {
			loadSkillDescriptions().then(() => {
				if (!skillInfoCur || skillInfoCur.token !== token) return;
				right.querySelectorAll('[data-usd-el="ev-skill-desc"]').forEach(d => settleSkillInfoDesc(d.getAttribute('data-skill-id'), d));
				scanEntryRows();
			});
		}
		return panes;
	}

	/**
	 * 編成パネル（C-51）。**呼び出し元に依存しない**形にしてある（今の置き場所は special.html の Deck の引き出しだけ）。
	 *
	 * options:
	 *   draftKey … 「＋新規」の中身を残す localStorage のキー
	 *   setMode  … 真なら、編成のタブを出さず、②で選んでいるセットの編成を開く
	 *   onSureCountChange(kindCount) … 取得する種数が変わったとき（①のタブの脇の数）
	 */
	/** 未選択のイベントの一覧と「使えるPt」は、スマホの幅だけに足す */
	const isPhoneWidth = () => !!(global.matchMedia && global.matchMedia('(max-width: 720px)').matches);
	function createRosterPanel(container, options) {
		if (!container) return null;
		injectStyles();
		const opts = options || {};
		// 「＋新規」の中身（未保存の編成）を残す localStorage のキー。渡さなければメモリだけ
		const draftKey = opts.draftKey || null;
		// セット（special だけ）。真のときは、編成のタブを出さず、②で選んでいるセットの編成を開く（setHub）
		const setBased = !!opts.setMode;
		let setTplId = '';            // setBased: 開いているセットの templateId（'' は「＋新規」＝下書き）
		let roster = restoreDraftRoster();
		let selectedId = '';          // 保存済みを選んでいればその rosterId
		let picking = null;           // { kind: 'uma' } / { kind: 'card', index } / null
		let pickQuery = '';           // ミニウィンドウの検索語
		let pickType = '';            // ミニウィンドウの種類の絞り込み（'' はすべて）
		let pickNotice = '';          // 選択の窓の上に出す1行の知らせ（同じキャラクターのカードを入れようとしたとき。次の操作で消える）
		let pickFocusOnce = false;    // 次の描き直しで検索欄へ focus を当てるか（ミニウィンドウをマウスで開いたときだけ true）
		let showUnconf = false;       // イベントスキル未収録のカード名の一覧を開いているか（既定は閉じる）
		let findTimer = 0;
		let nameEdit = null;          // 選んでいるタブの名前を編集中なら { value }（確定するまで保存しない）
		let limitNotice = false;      // 「編成は10件までです…」を出しているか（次の操作で消える）
		let sortKey = null;           // 並べ替えている列のメンバー（保存しない）
		let eventsFor = null;         // イベントを選ぶ小窓を開いている列のメンバー（保存しない）
		let gridScrollReset = false;  // 次の描き直しで、表の中のスクロールを先頭へ戻すか（並べ替え・絞り込みのとき）
		let evoPlan = null;           // いまの描き直しの進化の決定（render の先頭で求める。computeEvolutionPlan の結果。保存しない）
		let evoSheet = null;          // 進化の選択画面を開いていれば { tab: 'a' | 'b' }（保存しない）
		const uidBase = uid('roster');

		/**
		 * run() で変わった①の項目を全部、1回の「元に戻す」にまとめて積む（opts.undo が真のときだけ）。
		 * 戻すのは変わった項目だけ（あとから別の項目を変えていても、そちらは残る）。何も変わらなければ積まない
		 */
		function withRosterUndoAll(opts, label, run, after) {
			if (!opts || !opts.undo) return run();
			const SKIP = ['rosterId', 'name', 'createdAt', 'updatedAt'];
			const prev = snapshot(roster);
			const done = run();
			const now = snapshot(roster);
			const keys = Object.keys(Object.assign({}, prev, now)).filter(k => SKIP.indexOf(k) === -1 && probeOf(prev[k]) !== probeOf(now[k]));
			if (keys.length === 0) return done;
			const pick = (r) => probeOf(keys.map(k => (r[k] === undefined ? [] : [r[k]])));
			const rid = roster.rosterId;
			pushUndo({
				scope: 'list', baseline: pick(prev), quiet: true,
				doneLabel: label + 'を変えました', undoneLabel: label + 'を戻しました',
				available: () => roster.rosterId === rid,
				probe: () => roster.rosterId === rid ? pick(roster) : '',
				apply: () => {
					if (roster.rosterId !== rid) return false;
					const write = () => keys.forEach(k => { if (prev[k] === undefined) delete roster[k]; else roster[k] = snapshot(prev[k]); });
					if (keys.indexOf('cardIds') !== -1) changeCards(write); else write();
					persistNow();
					render();
					if (after) after();
					return true;
				}
			});
			return done;
		}

		/* ------------------------------------------------------------
		 * 絞り込み。距離・脚質・バ場の3つのセレクト。**判定は「条件で検索」と同じ matchesFilters**
		 * （空を万能と読むのは距離・脚質、バ場は排他）。タグを持たないスキルは絞り込み中も残る（黙って落とさない）。
		 * 設定は編成の skillFilter に保存する（触らなければ足さない・読み込み時に補わない・知らない値は「指定なし」として扱う）。
		 * ------------------------------------------------------------ */
		function filterAxes() {
			return ROSTER_FILTER_AXIS_KEYS.map(k => TAG_AXES.find(a => a.key === k)).filter(Boolean);
		}
		/** いまの絞り込み（解いたあとの値）。{ 軸のキー: 値 }。選んでいない・知らない値は入らない */
		function resolvedFilter() { return resolvedFilterOf(roster); }
		/** 絞り込みの述語。絞り込んでいなければ null。 */
		function filterPredicate() { return filterPredicateOf(roster); }
		/**
		 * ①の1つの項目を変える run() を、「元に戻す」に1回積む（別の画面 js/pc/ から undo を頼まれたときだけ）。read／write はその項目の値（無ければ undefined）。
		 * 空のセットでは run() の中で編成が作られて rosterId が変わるので、照らす rosterId は変えたあとのもの
		 */
		function withRosterUndo(label, read, write, run) {
			const val = () => { const v = read(); return v === undefined ? undefined : snapshot(v); };
			const prev = val();
			const done = run();
			if (done === false || probeOf(val()) === probeOf(prev)) return done;
			const rid = roster.rosterId;
			pushUndo({
				scope: 'list', baseline: probeOf(prev), quiet: true,
				doneLabel: label + 'を変えました', undoneLabel: label + 'を戻しました',
				available: () => roster.rosterId === rid,
				probe: () => roster.rosterId === rid ? probeOf(val()) : '',
				apply: () => {
					if (roster.rosterId !== rid) return false;
					write(prev === undefined ? undefined : snapshot(prev));
					persistNow();
					render();
					return true;
				}
			});
			return done;
		}
		function setFilter(axisKey, value) {
			if (!filterAxes().some(a => a.key === axisKey)) return;
			// レースで固定している軸は書かない（選択欄も押せないが、念のため）
			if (raceLockedFilterOf(raceOfRoster(roster))[axisKey] !== undefined) return;
			const cur = (roster.skillFilter && typeof roster.skillFilter === 'object') ? Object.assign({}, roster.skillFilter) : {};
			if (value) cur[axisKey] = value; else delete cur[axisKey];
			if (Object.keys(cur).length === 0) delete roster.skillFilter; else roster.skillFilter = cur;
			persistNow();
		}

		/**
		 * スキルごとのオン/オフ。オフにしたスキルは「取得しない」として扱う。保存は編成の offSkillIds（skillId の配列）。
		 * 触らなければ足さない・読み込み時に補わない。**切り替えるのはその 1 つの id だけ**で、指す先が無くなった古い id は書き換えない。
		 */
		function setSkillTaken(skillId, taken) {
			const cur = Array.isArray(roster.offSkillIds) ? roster.offSkillIds.slice() : [];
			const i = cur.indexOf(skillId);
			if (taken && i !== -1) cur.splice(i, 1);
			else if (!taken && i === -1) cur.push(skillId);
			if (cur.length === 0) delete roster.offSkillIds; else roster.offSkillIds = cur;
			persistNow();
		}
		/** 「すべて取得に戻す」。いま有効な（●の）オフだけを外し、指す先が無い古い id は残す */
		function clearOffSkills() {
			const res = computed();
			const cur = (Array.isArray(roster.offSkillIds) ? roster.offSkillIds : []).filter(id => !res.offIds.has(id));
			if (cur.length === 0) delete roster.offSkillIds; else roster.offSkillIds = cur;
			persistNow();
			render();
		}

		/**
		 * 進化の決定。①の表・帯・選択画面が同じものを見る。手で変えた選択（roster.evolutionChoices）と
		 * 確認済みの候補（roster.evolutionBSeen）を決定関数に渡す。**進化は表示だけ**で、②・オススメサポ・Pt の合計には影響しない
		 * （合計には元の金スキルの Pt を数える。takenIds も進化元のまま）。進化のデータを読めていないときは、進化の行が無いのと同じ。
		 */
		function evoPlanOf(res) {
			// 効果の段階（skill-effect-levels.json）は、進化先が2つ以上ある行があり、レースを選んでいるときの「同点のときの並び」にだけ使う。
			// そのときだけ読む（ページの読み込みでは取りに行かない）。読み終わったら描き直す
			if (skillEffectState.status === 'idle' && raceOfRoster(roster)
				&& evolutionRowsOfUma(roster.umaId).concat(evolutionRowsOfScenario()).some(r => r.evolvedSkillIds.length > 1)) {
				loadSkillEffectLevels().then(function () { render(); });
			}
			// 決定は visiblePartOf が求めたもの（絞り込みに関係なく取得するもの全部から）。進化のデータが揃うまでは、進化の行が無いのと同じ
			return res.evoPlan || computeEvolutionPlan({ umaId: '', takenIds: [], filter: {}, race: null, evolutions: { entries: [] } });
		}
		/** 元の金スキルを、いま進化させているときの進化先の id（進化させていなければ null） */
		function evolvedIdOf(baseId) {
			const c = evoPlan && evoPlan.choices ? evoPlan.choices[baseId] : null;
			return (typeof c === 'string' && c !== 'none') ? c : null;
		}

		/* ------------------------------------------------------------
		 * 進化の選択画面。帯の「進化」ボタンで開く。パターンA（衣装の進化スキル）と、パターンB（シナリオの進化スキル）は
		 * 上の切り替えで行き来する（行き先が1つだけのときは切り替えを出さない）。選んだものはその場で保存する（roster.evolutionChoices）。
		 * **パターンBの画面を開いたら、確認したものとして候補の組を roster.evolutionBSeen に書く**（帯の「！」が消える）。
		 * 選べない進化先は、ラジオを無効にして押せなくする。理由の文・トーストは出さず、説明文と＜…＞の全文のうち、合わない条件の語だけを強調する。
		 * ------------------------------------------------------------ */
		const EVO_NG_SR = '（現在の条件に合いません）';
		/** 進化の最大数（衣装の金スキルの数 ＋ そのシナリオに進化のデータがあるときだけ 2） */
		function evoMaxCount() {
			// 説明文の読み込み中・失敗中（進化の決定がまだ無い）も、衣装の金スキルの数は進化の対応から数える（「0／2」のように小さく見せない）
			const a = evolutionReady() ? evoPlan.slots.a : evolutionRowsOfUma(roster.umaId).length;
			return a + (evolutionRowsOfScenario().length > 0 ? EVO_B_LIMIT : 0);
		}
		/** パターンAの行（その衣装の金スキルのうち、いま取っていて、進化先がいまの条件でありうるもの。データの並び） */
		function evoAEntries() {
			return evoPlan.a.filter(e => e.choice !== 'invalid');
		}
		/** パターンBの候補の行（元スキルの既定の並び。いまの条件で選べる進化先を持つもの） */
		function evoBEntries() {
			return evoPlan.b.entries.filter(e => e.choice !== 'invalid' && e.targets.some(t => t.fit !== 'no')).slice().sort((x, y) => compareGameOrder(x.baseId, y.baseId));
		}
		/** 進化先の条件の表記（evolutionConditionTextOf のとおり） */
		function evoConditionText(skillId) { return evolutionConditionTextOf(skillId); }
		/** 公式の説明文の全文（読めていなければ空） */
		function evoDescText(skillId) { return skillDescState.status === 'ok' ? (skillDescState.map.get(skillId) || '') : ''; }
		/**
		 * el に text を入れる。ranges（[開始, 終了) の組）は、選べなくしている条件の語の強調（赤字＋点線の下線。色だけに頼らない）にし、直後に画面に出さない文字を足す。
		 * appended は、説明文に見つからなかった条件の語を、末尾に同じ強調で足す
		 */
		function evoFillMarked(el, text, ranges, appended) {
			const doc = global.document;
			const addMark = (word) => {
				const m = infoEl('span', 'usd-evo-ng', word);
				m.setAttribute('data-usd-el', 'evo-ng');
				el.appendChild(m);
				el.appendChild(infoEl('span', 'usd-evo-sr', EVO_NG_SR));
			};
			let pos = 0;
			(ranges || []).forEach(r => {
				if (r[0] > pos) el.appendChild(doc.createTextNode(text.slice(pos, r[0])));
				addMark(text.slice(r[0], r[1]));
				pos = r[1];
			});
			if (pos < text.length) el.appendChild(doc.createTextNode(text.slice(pos)));
			(appended || []).forEach(w => { el.appendChild(doc.createTextNode(' ')); addMark(w); });
		}
		/**
		 * 進化先の行の文字の部分（名前＋＜…＞の1行、その下に説明文の全文）。marks は選べない進化先のときだけ（evolutionNgMarksOf の結果。強調する語）。
		 * subText を渡すと、＜…＞の代わりにその文字（パターンBの「元: …」）を出す
		 */
		function evoRowTextEl(skillId, marks, subText) {
			const txt = infoEl('span', 'usd-evo-text');
			const head = infoEl('span', 'usd-evo-head');
			head.appendChild(infoEl('span', 'usd-evo-name', getSkillName(skillId)));
			const c = marks ? marks.line : evoConditionText(skillId);
			const subStr = subText !== undefined ? subText : c;
			if (subStr) {
				const sub = infoEl('span', 'usd-evo-sub');
				sub.setAttribute('data-usd-el', 'evo-sub');
				if (marks && subText === undefined) evoFillMarked(sub, subStr, marks.lineRanges, null); else sub.textContent = subStr;
				head.appendChild(sub);
			}
			txt.appendChild(head);
			const d = marks ? marks.desc : evoDescText(skillId);
			if (d) {
				const desc = infoEl('span', 'usd-evo-desc');
				desc.setAttribute('data-usd-el', 'evo-desc');
				if (marks) evoFillMarked(desc, d, marks.descRanges, marks.appended); else desc.textContent = d;
				txt.appendChild(desc);
			}
			return txt;
		}
		/** 見出しの下の「レース: 2000m 芝 / 脚質: 追込」 */
		function evoConditionLine() {
			const race = raceOfRoster(roster);
			const f = resolvedFilter();
			const raceText = race ? [race.distance ? race.distance + 'm' : '', race.surface ? tagLabel('surface', race.surface) : ''].filter(Boolean).join(' ') || race.name : '未選択';
			const styleText = f.style ? tagLabel('style', f.style) : '指定なし';
			return 'レース: ' + raceText + ' / 脚質: ' + styleText;
		}
		/**
		 * map（進化元の id → 進化先の id か 'none'）を、保存する形にする。選べない進化先・シナリオの進化の上限を超えるものは null（画面の無効と同じ決まり）。
		 * シナリオの進化の候補を含むときは、候補すべてのキーを書く（選んでいないものは 'none'）。候補の組が変わったとき、利用者の選択と既定を区別できる
		 */
		function evoWritable(map) {
			const has = (id) => Object.prototype.hasOwnProperty.call(map, id);
			const list = evoBEntries();
			const off = (e) => has(e.baseId) && e.targets.some(t => t.id === map[e.baseId] && evoTargetOff(t));
			if (evoAEntries().some(off) || list.some(off)) return null;
			if (!list.some(e => has(e.baseId))) return map;
			const out = {};
			Object.keys(map).forEach(k => { if (!list.some(e => e.baseId === k)) out[k] = map[k]; });
			list.forEach(e => { out[e.baseId] = has(e.baseId) ? map[e.baseId] : e.choice; });
			return list.filter(e => out[e.baseId] !== 'none').length > EVO_B_LIMIT ? null : out;
		}
		/** 選べない進化先か（条件が合わない・要るスキルを取っていない） */
		function evoTargetOff(t) { return t.fit === 'no' || !!(t.missing && t.missing.length > 0); }
		function evoBTargetOf(e) { return e.targets.find(x => x.fit !== 'no') || e.targets[0]; }
		const EVO_B_FULL_REASON = EVO_B_LIMIT + 'つ選択済みのため選べません';
		function evoSetChoices(map) {
			const cur = (roster.evolutionChoices && typeof roster.evolutionChoices === 'object') ? Object.assign({}, roster.evolutionChoices) : {};
			Object.assign(cur, map);
			roster.evolutionChoices = cur;
			persistNow();
			render();
		}
		/** パターンBの画面を開いたとき、いまの候補の組を確認済みにする。書き換えたら true */
		function evoMarkBSeen() {
			const set = evoPlan.b.candidates.slice();
			const cur = Array.isArray(roster.evolutionBSeen) ? roster.evolutionBSeen : null;
			if (cur && cur.length === set.length && set.every(id => cur.indexOf(id) !== -1)) return false;
			roster.evolutionBSeen = set;
			persistNow();
			return true;
		}
		function evoSheetTitle() { return evoSheet && evoSheet.tab === 'b' ? 'シナリオの進化スキル' : '進化スキル(衣装)'; }
		/** 帯の「進化」ボタン（と、確認が必要なときの「！」）を押したとき。wantTab は 'a'／'b'（「！」は 'b'）。開けないときは理由を知らせる */
		function openEvoSheet(btn, wantTab) {
			// 進化の決定には、進化の対応と説明文（使える条件の＜…＞）の両方が要る
			const st = evolutionState.status, sd = skillDescState.status;
			if (st === 'failed' || st === 'absent' || sd === 'failed') {
				toast('進化のデータを読み込めませんでした', 'warn');
				if (sd === 'failed') loadSkillDescriptions().then(function () { render(); });   // 次に押したときに使えるよう、もう一度読む
				return;
			}
			if (!evolutionReady()) { toast('進化のデータを読み込んでいます'); return; }
			const hasA = evoAEntries().length > 0, hasB = evoBEntries().length > 0;
			if (!hasA && !hasB) { toast(!roster.umaId ? '衣装が未選択です' : '進化できるスキルがありません'); return; }
			let tab = hasA ? 'a' : 'b';
			if (hasB && (wantTab === 'b' || (!wantTab && evoPlan.b.alert) || !hasA)) tab = 'b';
			evoSheet = { tab: tab };
			openPopover({
				key: 'evo:' + uidBase, title: evoSheetTitle(), popClass: 'usd-evo-pop', btn: btn, opener: btn, refocus: '[data-usd-act="evo-open"]',
				build: (body) => fillEvoSheet(body),
				onClose: () => { evoSheet = null; const b = container.querySelector('[data-usd-act="evo-open"]'); if (b) b.setAttribute('aria-expanded', 'false'); }
			});
			// パターンBの画面を開いた時点で確認したものとして扱う（帯の「！」を消すために描き直す。描き直しが画面の中身も整える）
			if (tab === 'b' && evoMarkBSeen()) render();
		}
		/** 開いている間に描き直されたとき、画面の中身を作り直す。スクロール位置とフォーカスは保つ。開けなくなっていたら閉じる */
		function refreshEvoSheet() {
			if (!evoSheet) return;
			if (!skillInfoCur || skillInfoCur.key !== 'evo:' + uidBase) { evoSheet = null; return; }
			const hasA = evoAEntries().length > 0, hasB = evoBEntries().length > 0;
			if (!hasA && !hasB) { closeSkillInfo(); return; }
			if (evoSheet.tab === 'a' && !hasA) evoSheet.tab = 'b';
			if (evoSheet.tab === 'b' && !hasB) evoSheet.tab = 'a';
			if (evoSheet.tab === 'b' && evoMarkBSeen()) { render(); return; }
			const btn = container.querySelector('[data-usd-act="evo-open"]');
			if (btn) { btn.setAttribute('aria-expanded', 'true'); skillInfoCur.btn = btn; skillInfoCur.opener = btn; }
			const body = skillInfoUi.body;
			const wrap = body.parentElement;
			const keep = wrap ? wrap.scrollTop : 0;
			const focusKey = global.document.activeElement && body.contains(global.document.activeElement) ? global.document.activeElement.getAttribute('data-evo-key') : null;
			skillInfoUi.title.textContent = evoSheetTitle();
			body.textContent = '';
			fillEvoSheet(body);
			if (wrap) wrap.scrollTop = keep;
			if (focusKey) { const again = Array.from(body.querySelectorAll('[data-evo-key]')).find(el => el.getAttribute('data-evo-key') === focusKey); if (again) focusNoScroll(again); }
		}
		function fillEvoSheet(body) {
			const hasA = evoAEntries().length > 0, hasB = evoBEntries().length > 0;
			const root = infoEl('div', 'usd-evo');
			root.setAttribute('data-usd-el', 'evo-sheet');
			root.setAttribute('data-evo-tab', evoSheet.tab);
			if (hasA && hasB) {
				const tabs = infoEl('div', 'usd-evo-tabs');
				tabs.setAttribute('data-usd-el', 'evo-tabs');
				[['a', '衣装'], ['b', 'シナリオ']].forEach(([k, label]) => {
					const b = infoEl('button', 'usd-roster-togglebtn usd-evo-tab', label);
					b.type = 'button';
					b.setAttribute('aria-pressed', evoSheet.tab === k ? 'true' : 'false');
					b.setAttribute('data-usd-el', 'evo-tab-' + k);
					b.setAttribute('data-evo-key', 'tab-' + k);
					b.addEventListener('click', () => {
						if (evoSheet.tab === k) return;
						evoSheet.tab = k;
						if (k === 'b' && evoMarkBSeen()) { render(); return; }
						refreshEvoSheet();
					});
					tabs.appendChild(b);
				});
				root.appendChild(tabs);
			}
			if (evoSheet.tab === 'b') fillEvoPatternB(root); else fillEvoPatternA(root);
			// 閉じるは、本文がスクロールしても常に見える（下に貼り付く）
			const foot = infoEl('div', 'usd-evo-footer');
			foot.setAttribute('data-usd-el', 'evo-footer');
			const close = infoEl('button', 'uma-btn uma-btn--secondary usd-evo-close', '閉じる');
			close.type = 'button';
			close.setAttribute('data-usd-el', 'evo-close');
			close.addEventListener('click', () => closeSkillInfo());
			foot.appendChild(close);
			root.appendChild(foot);
			body.appendChild(root);
		}
		function fillEvoPatternA(root) {
			const cond = infoEl('p', 'usd-evo-cond', evoConditionLine());
			cond.setAttribute('data-usd-el', 'evo-cond');
			root.appendChild(cond);
			evoAEntries().forEach(e => {
				const g = infoEl('section', 'usd-evo-group');
				g.setAttribute('data-usd-el', 'evo-group');
				g.setAttribute('data-base-id', e.baseId);
				const base = infoEl('div', 'usd-evo-base');
				base.setAttribute('data-usd-el', 'evo-base');
				base.appendChild(infoEl('span', 'usd-evo-name', getSkillName(e.baseId)));
				g.appendChild(base);
				const radioName = 'evo-' + uidBase + '-' + e.baseId;
				const addRadio = (value, labelEl, on, fit, missing) => {
					labelEl.setAttribute('data-usd-el', value === 'none' ? 'evo-none' : 'evo-target');
					labelEl.setAttribute('data-evo-value', value);
					const inp = infoEl('input');
					inp.type = 'radio';
					inp.name = radioName;
					inp.value = value;
					inp.checked = on;
					inp.setAttribute('data-evo-key', e.baseId + ':' + value);
					// 選べない進化先は押せない（理由の文は出さない）。条件が合わない（fit が no）ものに加えて、要るスキル（skill-requires）を取っていないものも同じ
					if (fit === 'no' || (missing && missing.length > 0)) inp.disabled = true;
					inp.addEventListener('click', (ev) => {
						if (on) return;
						evoSetChoices({ [e.baseId]: value });
					});
					labelEl.insertBefore(inp, labelEl.firstChild);
				};
				e.targets.forEach(t => {
					const on = e.choice === t.id;
					const ng = t.fit === 'no';                                  // 条件が合わない（赤字の語の強調はこのときだけ）
					const off = evoTargetOff(t);      // 選べない（要るスキルを取っていないものも含む。見た目・aria-disabled・ラジオの無効は同じ）
					const lab = infoEl('label', 'usd-evo-target' + (on ? ' usd-evo-target--on' : '') + (off ? ' usd-evo-target--off' : ''));
					if (ng) lab.setAttribute('data-evo-ng', '1');
					if (off) lab.setAttribute('aria-disabled', 'true');
					lab.appendChild(evoRowTextEl(t.id, ng ? evolutionNgMarksOf(t.id, resolvedFilter(), raceOfRoster(roster)) : null));
					addRadio(t.id, lab, on, t.fit, t.missing);
					g.appendChild(lab);
				});
				const noneOn = e.choice === 'none';
				const none = infoEl('label', 'usd-evo-none' + (noneOn ? ' usd-evo-none--on' : ''));
				none.appendChild(infoEl('span', 'usd-evo-name', '進化しない'));
				addRadio('none', none, noneOn, null);
				g.appendChild(none);
				root.appendChild(g);
			});
		}
		function fillEvoPatternB(root) {
			const list = evoBEntries();
			const picked = list.filter(e => e.choice !== 'none').length;
			const full = picked >= EVO_B_LIMIT;
			const h = infoEl('h3', 'usd-evo-subhead', '候補（選択 ' + picked + '／' + EVO_B_LIMIT + '）');
			h.setAttribute('data-usd-el', 'evo-subhead');
			root.appendChild(h);
			const box = infoEl('div', 'usd-evo-group');
			box.setAttribute('data-usd-el', 'evo-blist');
			list.forEach(e => {
				const on = e.choice !== 'none';
				const t = evoBTargetOf(e);
				const blocked = !on && full;   // 上限まで選んでいる間、選んでいない候補は選べない（無効。選択を外すと戻る）
				const lab = infoEl('label', 'usd-evo-brow usd-evo-target' + (on ? ' usd-evo-target--on' : '') + (blocked ? ' usd-evo-target--off' : ''));
				lab.setAttribute('data-usd-el', 'evo-brow');
				lab.setAttribute('data-base-id', e.baseId);
				if (blocked) lab.setAttribute('aria-disabled', 'true');
				const inp = infoEl('input');
				inp.type = 'checkbox';
				inp.checked = on;
				inp.disabled = blocked;
				inp.setAttribute('data-evo-key', 'b:' + e.baseId);
				inp.addEventListener('click', (ev) => {
					if (blocked) { ev.preventDefault(); return; }
					const tgt = evoWritable({ [e.baseId]: on ? 'none' : t.id });
					if (tgt) evoSetChoices(tgt);
				});
				lab.appendChild(inp);
				const c = evoConditionText(t.id);
				const txt = evoRowTextEl(t.id, null, '元: ' + getSkillName(e.baseId) + (c ? ' / ' + c : ''));
				if (blocked) txt.appendChild(infoEl('span', 'usd-evo-sr', EVO_B_FULL_REASON));   // 支援技術用（画面には出さない）
				lab.appendChild(txt);
				box.appendChild(lab);
			});
			root.appendChild(box);
		}

		/** 帯の「進化 N／最大」ボタンと、確認が必要なときの「！」（押すと進化の画面。「！」はパターンBから開く） */
		let unselKeys = null;   // 未選択の一覧を開いているときの顔ぶれ。選んだ後も消さない（下の行が指の下へ動くため）
		const unselOf = (r) => (r.events || []).filter(e => e.pending).concat((r.acquireEvents || []).filter(e => e.unseen));
		function evoBandHtml() {
			const n = evoPlan.count.a + evoPlan.count.b, max = evoMaxCount();
			let s = '<span class="usd-evo-wrap" data-band="1" data-usd-el="evo-wrap">'
				+ '<button type="button" class="usd-evo-btn" data-usd-act="evo-open" data-usd-el="evo-btn" aria-haspopup="dialog" aria-expanded="' + (evoSheet ? 'true' : 'false') + '"'
				+ ' aria-label="進化スキルを選ぶ（' + n + '／' + max + '）" title="進化スキルを選ぶ"><b>進化</b><span>' + n + '／' + max + '</span></button>';
			if (evoPlan.b.alert) {
				s += '<button type="button" class="usd-roster-legend-no usd-roster-evbtn usd-roster-evbtn--alert usd-evo-bang" data-usd-act="evo-open" data-evo-tab="b" data-usd-el="evo-bang"'
					+ ' aria-label="確認が必要な進化があります" title="確認が必要な進化があります">!</button>';
			}
			const un = isPhoneWidth() ? unselOf(computed()).length : 0;
			if (un > 0) s += '<button type="button" class="usd-unsel-btn" data-usd-act="unsel-open" data-usd-el="unsel-btn" aria-haspopup="dialog" aria-label="未選択のイベントを選ぶ（' + un + '件）"><i>' + un + '</i></button>';
			return s + '</span>';
		}
		/**
		 * 帯が1行に収まらない幅のときだけ、2行にする（進化ボタンを2行目の左へ）。1行目の項目の縦の中心が揃っているかで見る。
		 * 描き直しのたびと、幅が変わったときに測る（ボタンは切れず・薄くならず・フェードしない）
		 */
		function fitBand() {
			const row = container.querySelector('[data-usd-el="pt-sumrow"]');
			if (!row) return;
			row.classList.remove('usd-roster-sumrow--two');
			const kids = Array.prototype.slice.call(row.querySelectorAll(':scope > [data-band]'));
			if (kids.length === 0) return;
			const center = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
			const c0 = center(kids[0]);
			if (kids.some(k => Math.abs(center(k) - c0) > 6)) row.classList.add('usd-roster-sumrow--two');
		}

		/**
		 * 編成で得られるスキル。**skillIds は●だけ**（保存済みの enabledSkillIds は、もう読まない）。
		 * イベントの選択（roster.eventChoices）と、絞り込みから決まる既定の選択（autoChoose）を効かせる。
		 *   visibleItems … 表に出す行（絞り込み中はそれに当たるもの。並べ替えはここでは行わない）
		 *   visibleSources … 表に出す行ぶんの由来（Pt の合計・小計・前段はこちらで計算する）
		 *   skillIds・sources … 絞り込みなしの全件（②へ渡すのはこちら）
		 */
		function computed() {
			const wanted = filterPredicate();
			const r = rosterSkillResultOf(roster);
			const unsure = new Set();
			r.sources.forEach(src => { if (!src.sure) unsure.add(src.skillId); });
			r.unsureIds = unsure;
			r.enabledIds = [];
			r.filtered = !!wanted;
			// 表に出す部分は、②の「本育成編成」と同じ関数で求める。取得しないにしたスキルは、
			// 合計・種数・小計・前段・②へ渡す値から外す。絞り込みで隠れていても「取得しない」のまま
			const vp = visiblePartOf(roster, r);
			r.visibleItems = vp.visibleItems;
			r.visibleSources = vp.visibleSources;
			r.offList = vp.offList;
			r.offIds = new Set(r.offList);
			r.takenIds = vp.takenIds;
			r.evoPlan = vp.evoPlan;
			r.circleCandidates = vp.circleCandidates;   // ○ → ◎（切り替えを出す行）
			r.circleOf = vp.circleOf;                   // ○ → ◎（◎として数える行）
			r.visibleSureCount = vp.takenIds.length;
			// 種数。金スキルと、その前段の白スキルを両方取るときは合わせて1種
			r.kindCount = countSkillKinds(vp.takenIds);
			return r;
		}

		/* ------------------------------------------------------------
		 * スキルPt。元データ（割引率の表と skill-pt.json）は、この編成パネルを作ったときに読む
		 * （special の①タブだけ）。計算は computeRosterPt に任せ、ここは設定を渡して結果を並べるだけ。
		 * ------------------------------------------------------------ */
		/** 'loading'（まだ）／'ok'／'failed'（割引率の表か skill-pt.json を読めなかった）。 */
		function ptDataStatus() { return skillPtDataStatus(); }

		/** いまの設定（解いたあとの値）。データが使えないときは null。 */
		function ptView0() {
			return ptDataStatus() === 'ok' ? resolveRosterPtSettings(roster, skillPtData.rules) : null;
		}

		/** Pt の結果（表に出す行ぶん）。データが使えないとき（読み込み中・失敗）は null。 */
		function computePtView(res) {
			if (ptDataStatus() !== 'ok') return null;
			const rules = skillPtData.rules;
			const settings = resolveRosterPtSettings(roster, rules);
			const pt = computeRosterPt({
				sources: res.visibleSources, rules: rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
				statusId: settings.status, umaHintLevel: settings.umaHintLevel, offSkillIds: res.offList
			});
			if (!pt.ok) return null;
			const byId = new Map();
			pt.items.forEach(x => byId.set(x.skillId, x));
			return { rules: rules, settings: settings, pt: pt, byId: byId, res: res };
		}

		/** △の行の参考値（そのイベントで選んだとしたときの Pt）。 */
		function ptReferenceOf(view, skillId) {
			const res = view.res;
			const pt = computeRosterPt({
				sources: res.visibleSources, rules: view.rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
				statusId: view.settings.status, umaHintLevel: view.settings.umaHintLevel, enabledSkillIds: [skillId]
			});
			return pt.ok ? (pt.items.find(x => x.skillId === skillId) || null) : null;
		}

		/** 設定を1つ替えて保存する。保存するのは roster.pt（無いものは既定で補う。ほかのキーの保存値は書き換えない）。 */
		function setPtSetting(key, value) {
			const rules = skillPtData.rules;
			if (!rules) return;
			const cur = (roster.pt && typeof roster.pt === 'object') ? roster.pt : {};
			roster.pt = {
				umaHintLevel: cur.umaHintLevel !== undefined ? cur.umaHintLevel : rules.umaHintLevelDefault,
				status: cur.status !== undefined ? cur.status : PT_STATUS_DEFAULT
			};
			roster.pt[key] = value;
			persistNow();
		}

		/** ヒントLv5 を選べない理由（選べるときは ''）。文言は割引率の表の値から作る。 */
		function umaLevelBlockedReason(view) {
			const rules = view.rules;
			if (!isNonNegInt(rules.umaHintLevelChoice) || !roster.umaId) return '';
			if (view.settings.umaChoices.indexOf(rules.umaHintLevelChoice) !== -1) return '';
			return '覚醒ヒントLv' + rules.umaHintLevelChoice + 'は覚醒Lv' + rules.umaHintLevelChoiceMinAwakening + 'のウマ娘のみ選べます';
		}

		/**
		 * 前段として必要なスキルと Pt の1行（長いときはこの行だけ横に送る。縦には増やさない）。合計の「X Pt／N種」は前段の Pt を含む。
		 * 形は「ヒントLv0：折れない心 162・曙光 170」。前段が無いときは何も出さない。
		 */
		function prevHtml(view) {
			const pt = view.pt;
			if (!pt.prevItems || pt.prevItems.length === 0) return '';
			// 「ヒントLv0」のグループだけを出す。Lv の値で絞るのではなく、先に「◎に上げた○」（view.res.circleOf のキー）を外す
			// （ヒントレベルが不明な○は Lv0 に入るため）。「取得しない」にした金の下位の白で Lv が 1 以上になるものも、この行には出さない
			const circleKeys = new Set(view.res && view.res.circleOf ? Array.from(view.res.circleOf.keys()) : []);
			const items0 = pt.prevItems.filter(x => !circleKeys.has(x.skillId) && (x.hintLevel || 0) === 0);
			if (items0.length === 0) return '';
			const groups = new Map();
			items0.forEach(x => { const lv = x.hintLevel || 0; if (!groups.has(lv)) groups.set(lv, []); groups.get(lv).push(x); });
			const text = (x) => getSkillName(x.skillId) + ' ' + (x.base === null ? 'Pt未収録' : x.pt);
			const line = Array.from(groups.keys()).sort((p, q2) => p - q2).map(lv => 'ヒントLv' + lv + '：' + groups.get(lv).map(text).join('・')).join('／');
			return '<p class="usd-roster-prev usd-roster-prevline usd-hscroll" data-usd-el="pt-prev" data-usd-no-trim="1">' + esc(line) + '</p>';
		}

		/** ①の合計の帯。勉強家・切れ者は排他の切り替え（もう一度押すと「なし」）。ラベルと値は割引率の表から作る。説明は合計を押して開く小窓（fillSummaryInfo） */
		function ptSummaryHtml(view, res) {
			const rules = view.rules;
			const s = view.settings;
			const pt = view.pt;
			// 左「X Pt／N種」（押すと内訳の小窓）と「進化 N／最大」（＋確認が必要なときの「！」）、
			// 中「勉強家 切れ者 覚醒Lv5」、右端に「↺」（リセット）。1行に収まらない幅だけ2行（進化は2行目の左。fitBand）。ボタンは切れず・薄くならない
			let h = '<div class="usd-roster-ptsum usd-bandbox" data-usd-el="pt-sum">';
			h += '<div class="usd-roster-sumrow" data-usd-el="pt-sumrow">';
			h += '<button type="button" class="usd-roster-sumtext" data-band="1" data-usd-act="pt-help" data-usd-el="pt-help-btn" aria-expanded="false" aria-haspopup="dialog" aria-label="本育成のスキルPtの説明を開く" title="本育成のスキルPtの説明を開く">'
				+ '<span class="usd-band-sum" data-usd-el="roster-sum">' + bandSumHtml(pt.totalWithPrev, res.kindCount, 'pt-total', 'pt-count') + '</span></button>';
			h += evoBandHtml();
			h += '<span class="usd-roster-sumbtns" data-band="1" data-usd-el="pt-sumbtns">';
			rules.statuses.filter(st => st.id !== PT_STATUS_DEFAULT).forEach(st => {
				h += '<button type="button" class="usd-roster-togglebtn" data-usd-act="pt-status" data-value="' + esc(st.id) + '"'
					+ ' aria-pressed="' + (st.id === s.status ? 'true' : 'false') + '" title="' + esc(st.label + (st.percent > 0 ? ' −' + st.percent + '%' : '')) + '">' + esc(st.label) + '</button>';
			});
			// 「覚醒Lv5」だけを出す（押している＝Lv5、押していない＝Lv3＝既定）。覚醒レベルが足りないウマ娘のときは押せない（理由は title）。Lv の数字は割引率の表から
			const choice = rules.umaHintLevelChoice;
			if (isNonNegInt(choice) && choice !== rules.umaHintLevelDefault) {
				const blocked = s.umaChoices.indexOf(choice) === -1;
				h += '<button type="button" class="usd-roster-togglebtn" data-usd-act="pt-uma" data-value="' + choice + '"'
					+ ' aria-pressed="' + (s.umaHintLevel === choice ? 'true' : 'false') + '"' + (blocked ? ' disabled' : '')
					+ ' title="' + esc(blocked ? umaLevelBlockedReason(view) : '育成ウマ娘の覚醒ヒントLv' + choice) + '">覚醒Lv' + choice + '</button>';
			}
			h += '</span>';
			h += '<span class="usd-roster-sumbreak" aria-hidden="true"></span>';
			h += resetBtnHtml('roster-reset', 'roster-reset', '①本育成編成をリセット', !rosterResettable(roster)).replace('class="usd-reset-btn"', 'class="usd-reset-btn" data-band="1"');
			h += '</div>';
			h += '</div>';
			return h;
		}
		/**
		 * 「ヒントLv0：…」の前段の行と、前段・ヒントレベルの知らせ。①の並びは
		 * 「X Pt／N種」の行（ptSummaryHtml）→ 育成ウマ娘とカードのパネル → この行 → 絞り込み → 表。
		 */
		function ptSubHtml(view) {
			const pt = view.pt;
			let h = prevHtml(view);
			if (skillPtData.meta.stepUp === 'failed') h += '<p class="usd-roster-note" data-usd-el="pt-prev-error">下位のデータを読み込めませんでした</p>';
			if (pt.unknownLevelSkillIds.length > 0) {
				h += '<p class="usd-roster-note" data-usd-el="pt-unknown">ヒントLvが不明なスキル' + pt.unknownLevelSkillIds.length + '種は Lv0 として計算しています</p>';
			}
			return h ? '<div class="usd-roster-ptsub" data-usd-el="pt-sub">' + h + '</div>' : '';
		}

		/** 合計を押して開く小窓の中身。出る条件があるものだけ、上から順に。 */
		function fillSummaryInfo(body) {
			const list = summaryInfoLines();
			if (!list) { body.appendChild(infoEl('p', 'usd-info-desc--pending', 'Pt のデータを読み込めませんでした')); return; }
			list.forEach(x => { const p = infoEl('p', '', x.text); p.setAttribute('data-usd-el', x.el); body.appendChild(p); });
		}
		/** その文。[{ text, el: 行の名前 }]。Pt のデータを読めていなければ null */
		function summaryInfoLines() {
			const res = computed();
			const view = computePtView(res);
			if (!view) return null;
			const pt = view.pt, out = [];
			const line = (text, el) => { out.push({ text: text, el: el }); };
			line('理論値（各スキルを最大のヒントLvで得た場合のスキルPt）', 'info-theory');
			line('ヒント ' + formatPtNumber(pt.subtotals.hint) + ' Pt／イベント ' + formatPtNumber(pt.subtotals.event) + ' Pt／育成ウマ娘 ' + formatPtNumber(pt.subtotals.uma) + ' Pt'
				+ (pt.prevTotal > 0 ? '／下位 ' + formatPtNumber(pt.prevTotal) + ' Pt' : ''), 'info-subtotals');
			const sel = resolvedFilter();
			const keys = Object.keys(sel);
			if (keys.length > 0) {
				line('絞り込み中：' + keys.map(k => { const axis = TAG_AXES.find(a => a.key === k); return axis.label + ' ' + tagLabel(k, sel[k]); }).join('／'), 'info-filter');
			}
			if (pt.allUnpricedCount > 0) line('（Pt未収録' + pt.allUnpricedCount + '種を除く）', 'info-unpriced');
			if (res.circleCandidates && res.circleCandidates.size > 0) line('◎に上げると、○を取得したうえで◎を買う前提でPtを数えます', 'info-circle');
			return out;
		}

		/** 育成ウマ娘の（i）の小窓の中身。 */
		function fillUmaInfo(body) {
			const p = infoEl('p', '', '★3・覚醒レベル最大として扱います。');
			p.setAttribute('data-usd-el', 'info-uma-note');
			body.appendChild(p);
		}

		/**
		 * ◎／○の切り替え。押すと、その行を◎に上げて数える／○のまま数えるを入れ替える。見た目は丸い印（◎＝塗り、○＝輪郭）で、
		 * 押せる範囲は幅44px・行の高さいっぱい（行の高さは増やさない）。押せない見た目にはしない。
		 */
		function circleToggleHtml(it, upId, on) {
			const name = getSkillName(on ? upId : it.skillId);
			const label = on ? name + '：◎で数えています。○に戻す' : name + '：○で数えています。◎に上げる';
			return '<button type="button" class="usd-circle-btn" data-usd-act="circle-toggle" data-usd-el="circle-toggle" data-skill-id="' + esc(it.skillId) + '"'
				+ ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '" title="' + esc(label) + '"><span class="usd-circle-mark" aria-hidden="true">' + (on ? '◎' : '○') + '</span></button>';
		}
		/**
		 * 切り替えを保存する（roster.keepCircleIds＝○のまま数える○の id の配列）。触ったときだけ書く・空なら項目ごと消す・読み込み時に補わない。
		 * **切り替えるのはその 1 つの id だけ**で、知らない id は書き換えない。1回の操作で1回、元に戻す（Undo）に積む。
		 */
		function setCircleKept(skillId, keep) {
			const had = Array.isArray(roster.keepCircleIds) ? roster.keepCircleIds : null;
			const prev = had ? snapshot(had) : undefined;
			const isKept = !!had && had.indexOf(skillId) !== -1;
			if (isKept === keep) return false;
			const rid = roster.rosterId;
			const apply = (value) => {
				if (value === undefined) delete roster.keepCircleIds; else roster.keepCircleIds = snapshot(value);
				persistNow();
			};
			pushUndo({
				scope: 'list',
				doneLabel: keep ? '○のまま数えます：' + getSkillName(skillId) : '◎に上げて数えます：' + getSkillName(skillId),
				undoneLabel: '◎／○の切り替えを戻しました',
				quiet: true,   // 切り替えのトーストは出さない（元に戻したときのトーストは残す）
				available: () => roster.rosterId === rid,
				probe: () => roster.rosterId === rid ? probeOf(roster.keepCircleIds === undefined ? null : roster.keepCircleIds) : '',
				apply: () => {
					if (roster.rosterId !== rid) return false;
					apply(prev);
					render();
					return true;
				}
			});
			const next = (had || []).filter(id => id !== skillId);
			if (keep) next.push(skillId);
			apply(next.length === 0 ? undefined : next);
			return true;
		}
		/**
		 * イベントの結果の切り替えを保存する（roster.resultPicks＝{ イベントの鍵: 結果の位置（0始まり） }）。触ったときだけ書く・結果1（0）に戻したらその鍵を消す・
		 * 空なら項目ごと消す・読み込み時に補わない。**切り替えるのはその1つの鍵だけ**で、ほかの鍵（知らないものも）は書き換えない。
		 * 1回の操作で1回、元に戻す（Undo）に積む（setCircleKept と同じ）。変わらなければ false（何も積まない）。
		 */
		function setResultPick(eventKey, pos) {
			const stored = (roster.resultPicks && typeof roster.resultPicks === 'object' && !Array.isArray(roster.resultPicks)) ? roster.resultPicks : null;
			const prev = roster.resultPicks === undefined ? undefined : snapshot(roster.resultPicks);
			const next = stored ? Object.assign({}, stored) : {};
			if (pos > 0) next[eventKey] = pos; else delete next[eventKey];
			const nextValue = Object.keys(next).length === 0 ? undefined : next;
			if (JSON.stringify(nextValue === undefined ? null : nextValue) === JSON.stringify(roster.resultPicks === undefined ? null : roster.resultPicks)) return false;
			const rid = roster.rosterId;
			const apply = (value) => {
				if (value === undefined) delete roster.resultPicks; else roster.resultPicks = snapshot(value);
				persistNow();
			};
			pushUndo({
				scope: 'list',
				doneLabel: pos > 0 ? 'イベントの結果を切り替えました' : 'イベントの結果を最初に戻しました',
				undoneLabel: 'イベントの結果の切り替えを戻しました',
				available: () => roster.rosterId === rid,
				probe: () => roster.rosterId === rid ? probeOf(roster.resultPicks === undefined ? null : roster.resultPicks) : '',
				apply: () => {
					if (roster.rosterId !== rid) return false;
					apply(prev);
					render();
					return true;
				}
			});
			apply(nextValue);
			return true;
		}
		/**
		 * 取得の切り替えを保存する（roster.acquirePicks＝{ イベントの鍵: 段階の番号（0始まりの整数） }。選んだものだけ。段階なしのイベントは番号0）。触ったときだけ書く・解除したらその鍵を消す・空なら項目ごと消す・
		 * 読み込み時に補わない。**切り替えるのはその1つの鍵だけ**で、ほかの鍵（知らないものも）は書き換えない。1回の操作で1回、元に戻す（Undo）に積む（setResultPick と同じ）。
		 * stage が null なら解除。切り替えたときは、確認済み（acquireSeen）にもする（こちらは元に戻すに積まない）。変わらなければ false（何も積まない）。
		 */
		function setAcquirePick(eventKey, stage) {
			markAcquireSeen();
			const stored = (roster.acquirePicks && typeof roster.acquirePicks === 'object' && !Array.isArray(roster.acquirePicks)) ? roster.acquirePicks : null;
			const prev = roster.acquirePicks === undefined ? undefined : snapshot(roster.acquirePicks);
			const next = stored ? Object.assign({}, stored) : {};
			if (stage !== null) next[eventKey] = stage; else delete next[eventKey];
			const nextValue = Object.keys(next).length === 0 ? undefined : next;
			if (JSON.stringify(nextValue === undefined ? null : nextValue) === JSON.stringify(roster.acquirePicks === undefined ? null : roster.acquirePicks)) return false;
			const rid = roster.rosterId;
			const apply = (value) => {
				if (value === undefined) delete roster.acquirePicks; else roster.acquirePicks = snapshot(value);
				persistNow();
			};
			pushUndo({
				scope: 'list',
				doneLabel: stage !== null ? 'イベントの取得を選びました' : 'イベントの取得の選択を外しました',
				undoneLabel: 'イベントの取得の切り替えを戻しました',
				available: () => roster.rosterId === rid,
				probe: () => roster.rosterId === rid ? probeOf(roster.acquirePicks === undefined ? null : roster.acquirePicks) : '',
				apply: () => {
					if (roster.rosterId !== rid) return false;
					apply(prev);
					render();
					return true;
				}
			});
			apply(nextValue);
			return true;
		}
		/**
		 * 取得の切り替えの確認済み（roster.acquireSeen＝確認した時点の umaId）を書く。育成ウマ娘のイベントの小窓を開いたとき・切り替えたときに呼ぶ。
		 * **元に戻すには積まない**。すでに今の umaId なら何もしない（書き換えたら true）。
		 */
		function markAcquireSeen() {
			if (!roster.umaId || roster.acquireSeen === roster.umaId) return false;
			roster.acquireSeen = roster.umaId;
			persistNow();
			return true;
		}
		/** ◎に上げた行の◎の id から、行の○の id を引く。◎に上げた行でなければそのまま */
		function circleBaseOf(res, id) {
			let base = id;
			if (res.circleOf) res.circleOf.forEach((up, o) => { if (up === id) base = o; });
			return base;
		}
		/** 系列の共有の注記（小窓の系列の欄だけに出す）。同じ表に相手が居るときだけ。 */
		function shareNoteOf(skillId, res) {
			const su = skillPtData.stepUp;
			if (!su || typeof su.rootOf !== 'function') return '';
			const ids = res.visibleItems.map(x => x.skillId);
			const root = su.rootOf(skillId);
			if (root !== skillId) return ids.indexOf(root) !== -1 ? '○のレベル' : '';
			return ids.some(id => id !== skillId && su.rootOf(id) === skillId) ? '◎と共有' : '';
		}

		/** 名前を押したときの小窓に添える「いまの設定」の1行。●＝「いまの設定：P Pt（LvL）」、△＝「このイベントで選ぶと：P Pt（LvL）」。 */
		function infoLineFor(skillId) {
			const res = computed();
			const view = computePtView(res);
			if (!view) return null;
			// 金スキルの下位の白の「└」の行: 表の行ではない前段なので、前段として数えている Pt を出す
			const dv = derivedRowById.get(skillId);
			if (dv && !res.items.some(x => x.skillId === skillId)) return dv.base !== null && dv.base !== 0 ? 'いまの設定：' + dv.pt + ' Pt（Lv' + dv.hintLevel + '）' : null;
			const it = res.items.find(x => x.skillId === circleBaseOf(res, skillId));   // ◎に上げた行は、◎の id で来る。行は○のまま
			if (!it) return null;
			if (it.sure && res.offIds.has(it.skillId)) return '取得しない設定です';
			if (it.sure) {
				// ◎として数えている行は、○の分と◎の分の合算
				const cb = it.skillId !== skillId ? circleComboOf(view.pt, it.skillId, skillId) : null;
				if (cb) return cb.base !== 0 ? 'いまの設定：' + cb.pt + ' Pt（Lv' + cb.hintLevel + '）' : null;
				const x = view.byId.get(skillId);
				return x && x.base !== null && x.base !== 0 ? 'いまの設定：' + x.pt + ' Pt（Lv' + x.hintLevel + '）' : null;
			}
			const x = ptReferenceOf(view, skillId);
			return x && x.base !== null && x.base !== 0 ? 'このイベントで選ぶと：' + x.pt + ' Pt（Lv' + x.hintLevel + '）' : null;
		}

		/**
		 * ◎として数えている行の説明の小窓。基礎Ptを○と◎の合算にし、合算の1行を足す。◎として数えている行でなければ null。
		 * 記号の字形は画面のスキル名と同じ（○＝U+25CB・◎＝U+25CE）。
		 */
		function comboInfoFor(skillId) {
			const res = computed();
			const baseId = circleBaseOf(res, skillId);
			if (baseId === skillId) return null;
			const view = computePtView(res);
			const it = view ? res.items.find(x => x.skillId === baseId) : null;
			if (!it || !it.sure || res.offIds.has(baseId)) return null;
			const cb = circleComboOf(view.pt, baseId, skillId);
			if (!cb) return null;
			return { baseText: cb.base === 0 ? 'Pt 不要' : '基礎 ' + cb.base + ' Pt', text: 'リストのPtは○と◎の合算です' };
		}

		// 金スキルの下位の白の「└」の行（白の id → derivedPrevRowsOf の値）。描き直しのたびに作り直す（説明の小窓の「いまの設定」が引く）
		let derivedRowById = new Map();
		function ptCellHtml(view, it, off, ptId) {
			if (!view) return '';
			// 金スキルの下位の白の合成の行。Pt は「前段として必要」の値（合計に入っている額）
			if (it.derived) {
				const d = it.derived;
				const dtext = d.base === null ? 'Pt 未収録' : d.base === 0 ? 'Pt 不要' : d.pt + ' Pt';
				return '<span class="usd-roster-pt" data-usd-el="pt-line">' + esc(dtext) + '</span>';
			}
			// 取得しないにした行は Pt を「—」にする
			if (off) return '<span class="usd-roster-pt" data-usd-el="pt-line">—</span>';
			// ptId … ◎に上げた行の、◎の id（Pt の計算には◎として渡している）。その行は○の分と◎の分の合算を出し、合算できないときは◎だけ。△の行は薄い色の参考値
			const x0 = it.sure ? view.byId.get(ptId || it.skillId) : ptReferenceOf(view, it.skillId);
			if (!x0) return '';
			const x = (it.sure && ptId && circleComboOf(view.pt, it.skillId, ptId)) || x0;
			const text = x.base === null ? 'Pt 未収録' : x.base === 0 ? 'Pt 不要' : x.pt + ' Pt';
			return '<span class="usd-roster-pt' + (it.sure ? '' : ' usd-roster-pt--ref') + '" data-usd-el="' + (it.sure ? 'pt-line' : 'pt-ref') + '">' + esc(text) + '</span>';
		}

		/* ------------------------------------------------------------
		 * ミニウィンドウの置き場所（F-61）
		 *
		 * **全画面に重ねるものは document.body の直下に置く。** パネルの中に置くと、
		 * special の②を包む `.glass-card` が `backdrop-filter` を持っているために
		 * **子孫の `position: fixed` が「画面」ではなく「そのカード」を基準にする**。
		 * 中身（`searchHtml()` / `confirmHtml()`）は render() が作り直す。
		 * 置き場所が container の外になるので、**同じ click / input のハンドラをこちらにも付ける**。
		 * ------------------------------------------------------------ */
		let modalHost = null;
		function ensureModalHost() {
			if (!modalHost) {
				modalHost = global.document.createElement('div');
				modalHost.setAttribute('data-usd-el', 'roster-modal-host');
				global.document.body.appendChild(modalHost);
				modalHost.addEventListener('click', onPanelClick);
				modalHost.addEventListener('input', onPanelInput);
			}
			return modalHost;
		}
		// 育成ウマ娘・サポカを選ぶ小窓は Escape で閉じる。オススメサポの小窓の上で選んでいるときは、選ぶ小窓だけを閉じる（オススメサポの小窓は閉じない）
		global.document.addEventListener('keydown', function (e) {
			if (e.key !== 'Escape' || e.defaultPrevented || !picking || skillInfoCur) return;   // skillInfoCur … 手前に別の小窓があれば、そちらを先に閉じる
			e.preventDefault();
			e.stopPropagation();
			picking = null;
			render();
		}, true);

		/** ドラフト（未保存の編成）を保存先から戻す。無ければ空の編成。 */
		function restoreDraftRoster() {
			const d = draftKey ? loadDraftRoster(draftKey, true) : null;
			const base = emptyRoster();
			if (!d) return base;
			const r = Object.assign(base, snapshot(d));
			r.cardIds = rosterCardSlotsOf(r.cardIds);
			return r;
		}

		/**
		 * 変更をその場で保存する。保存済みの編成ならそのまま保存し、「＋新規」ならドラフトとして残す。
		 * カード・育成ウマ娘・設定・イベントの選択・絞り込みは、変えたそのときにここで保存する（「保存」ボタンは無い）。名前だけは ✓ で確定する。
		 */
		function persistNow() {
			syncFixedFields();
			if (setBased && setTplId) {
				// セットの名前と揃える（名前は帯の ✎ で template と roster の両方を書き換える。ここで古い名前を書き戻さない）
				const t = ensureUserData().templates.find(x => x.templateId === setTplId);
				if (t) roster.name = String(t.name || '');
				// ①が空だったセットに初めて入れたとき：編成を作ってセットに付ける
				if (!selectedId) { if (attachRosterToTemplate(setTplId, snapshot(roster))) { selectedId = roster.rosterId; takeStoredRoster(); } return; }
			}
			if (selectedId) { saveRoster(snapshot(roster)); takeStoredRoster(); }
			else if (draftKey) takeStoredRoster(saveDraftRoster(draftKey, snapshot(roster)));
		}
		// 開いている編成と、保存されている編成の違い（id と更新の時刻は見ない）
		const rosterBody = (r) => stableStringify(Object.assign({}, r, { rosterId: '', updatedAt: '', createdAt: '', cardIds: rosterCardSlotsOf(r.cardIds) }));
		/** 保存のときに別のタブの変更と合わさっていたら、開いている編成もその中身にする（古いまま次に書くと、相手の変更を消すため） */
		function takeStoredRoster(stored) {
			if (!config.syncTabs) return;
			const r = stored || findRoster(selectedId);
			if (!r || rosterBody(r) === rosterBody(roster)) return;
			roster = snapshot(r);
			roster.cardIds = rosterCardSlotsOf(roster.cardIds);
		}
		// 別のタブの変更を取り込んだとき: 開いている編成が変わっていれば開き直す
		savedListeners.push(function () {
			if (!container.isConnected) return;
			const t = setTplId ? ensureUserData().templates.find(x => x.templateId === setTplId) : null;
			const id = setBased ? (t ? String(t.baseRosterId || '') : '') : selectedId;
			const stored = (id && findRoster(id)) || (t ? Object.assign(emptyRoster(), { name: String(t.name || '') }) : restoreDraftRoster());
			if (id === selectedId && rosterBody(stored) === rosterBody(roster)) return;
			if (setBased) loadForSet(t ? setTplId : ''); else loadSelected(id);
		});
		/** setBased: セットを開く。下書きは下書きの編成、保存済みは付いている編成。付いていなければ空の編成（触ったときに作る） */
		function loadForSet(templateId) {
			setTplId = templateId || '';
			const t = setTplId ? ensureUserData().templates.find(x => x.templateId === setTplId) : null;
			if (!t) { setTplId = ''; loadSelected(''); return; }
			const r = setRosterOfTemplate(t);
			if (r) { loadSelected(r.rosterId); return; }
			selectedId = '';
			roster = emptyRoster();
			roster.name = String(t.name || '');
			picking = null;
			nameEdit = null;
			sortKey = null;
			render();
		}

		function syncFixedFields() {
			const uma = roster.umaId ? findUma(roster.umaId) : null;
			const row = uma ? initialRowOf(uma) : null;
			roster.star = row ? row.minStar : 0;
			roster.awakeningLevel = uma ? maxAwakeningLevelOf(uma) : 0;
		}

		/** ①のタブの脇に出す数（表に出ている●の数）を呼び出し元へ知らせる。 */
		function notifySureCount(res) {
			if (typeof opts.onSureCountChange === 'function') opts.onSureCountChange(res.kindCount);
		}

		function labelOfUma() {
			if (!roster.umaId) return '育成ウマ娘を選ぶ';
			const uma = findUma(roster.umaId);
			return uma ? formatEntryLabel(uma) : '（読み込めません：' + roster.umaId + '）';
		}
		function labelOfCard(i) {
			const id = roster.cardIds[i];
			if (!id) return 'サポカを選ぶ';
			const card = findCard(id);
			return card ? formatEntryShortLabel(card) : '（読み込めません：' + id + '）';
		}

		function searchEntries(kind, text, type) {
			const query = normalizeSkillText(text || '');
			// 育成ウマ娘は実装の新しい順（listUmasNewestFirst）。サポートカードはデータの順の逆
			const pool = kind === 'uma' ? listUmasNewestFirst() : listCards().reverse();
			// オススメサポの残りの枠から開いたときは、①の編成ではなく、指定済みのカードと同じキャラクターを選べないものにする
			const ext = picking && picking.external ? picking.external : null;
			const used = kind === 'card' ? (ext ? ext.used : roster.cardIds.filter(Boolean)) : [];
			// 選べる候補: ①の小窓は SSR だけ。②から開いたとき（ext＝オススメサポの残りの枠・②のパネルの枠）は SSR と SR だけ（C-270。オススメの計算の候補と同じ）。
			// 保存済みの編成・セットに入っている R・SR はそのまま残す（ここは選ぶ候補だけ。開いただけでは書き換えない）
			return pool
				.filter(e => kind !== 'card' || (ext ? OUTSIDE_PICK_CARD_RARITIES.indexOf(e.rarity) !== -1 : e.rarity === ROSTER_PICK_CARD_RARITY))
				.filter(e => !type || cardTypeOf(e) === type)
				.filter(e => !query || normalizeSkillText(formatEntryLabel(e)).indexOf(query) !== -1)
				.map(e => ({ id: e.id, label: formatEntryLabel(e), title: e.title || '', used: used.indexOf(e.id) !== -1,
					// ②のカードのパネルから開いたとき（ext.members）は、グループのカードのメンバー全員で重なりを見る（①と同じ）
					sameChara: !!ext && used.indexOf(e.id) === -1 && (ext.members ? outsideCharasOfCard(e).some(n => ext.charas.indexOf(n) !== -1) : ext.charas.indexOf(e.charaName) !== -1),
					typeOrder: kind === 'card' ? cardTypeOrderOf(e) : null, rarity: kind === 'card' ? e.rarity : '',
					soon: ext ? '' : releaseSoonLabelOf(e) }));
		}

		/** 育成ウマ娘と同じキャラクターのカードを入れようとしたときの知らせ。重ならなければ ''。判定は umaSharedCharasOf */
		function umaCharaNoticeOf(newId) {
			const withUma = umaSharedCharasOf(roster.umaId, findCard(newId));
			return withUma.length > 0 ? withUma.join('・') + 'が、育成ウマ娘にいるため、入れられません' : '';
		}
		/**
		 * ①に新しく入れるカード（newId）が、すでに入っているカード（slotIndex の枠を除く）とキャラクターが重なるときの知らせ。重ならなければ ''。
		 * 判定はキャラクター名の重なり（charactersOfCard。通常のカードは charaName、グループのカードはメンバー全員）。
		 * 育成ウマ娘との重なりも同じ知らせ（1行）にする。育成ウマ娘との重なりを先に知らせる。
		 */
		function sameCharaNoticeOf(newId, slotIndex) {
			const mine = charactersOfCard(findCard(newId));
			if (mine.length === 0) return '';
			const umaWhy = umaCharaNoticeOf(newId);
			if (umaWhy) return umaWhy;
			const charas = [];
			const cards = [];
			roster.cardIds.forEach((id, i) => {
				if (!id || i === slotIndex || id === newId) return;
				const card = findCard(id);
				const both = charactersOfCard(card).filter(n => mine.indexOf(n) !== -1);
				if (both.length === 0) return;
				both.forEach(n => { if (charas.indexOf(n) === -1) charas.push(n); });
				cards.push(formatEntryShortLabel(card));
			});
			if (charas.length === 0) return '';
			return charas.join('・') + 'が、すでに入っているカード（' + cards.join('・') + '）にいるため、入れられません';
		}

		function searchHtml() {
			if (!picking) return '';
			const isCard = picking.kind === 'card';
			const what = isCard ? 'サポカ' : '育成ウマ娘';
			const types = isCard ? listCardTypes() : [];
			// オススメサポの小窓の上に出すときは、重なりの順を上げる
			let h = '<div class="usd-roster-modal" data-usd-el="modal"' + (picking.external ? ' data-usd-over="1"' : '') + '>';
			h += '<div class="usd-roster-modal-back" data-usd-act="cancel-pick"></div>';
			h += '<div class="usd-roster-modal-box" role="dialog" aria-modal="true" aria-label="' + what + 'を選ぶ">';
			h += '<div class="usd-roster-modal-head"><span class="usd-roster-h">' + what + 'を選ぶ</span>'
				+ '<button type="button" class="uma-icon-btn" data-usd-act="cancel-pick" aria-label="閉じる">×</button></div>';
			h += '<input class="uma-input" type="search" data-usd-el="find" data-usd-act="find" value="' + esc(pickQuery) + '"'
				+ ' placeholder="' + (isCard ? 'サポカ名で検索' : '育成ウマ娘名で検索') + '" />';
			if (isCard) {
				if (types.length > 0) {
					const orderByName = cardTypeOrderByName();
					h += '<div class="usd-roster-pills" data-usd-el="types">'
						+ '<button type="button" class="usd-roster-pill usd-roster-pill--all" data-usd-act="type" data-value=""'
						+ ' aria-pressed="' + (pickType === '' ? 'true' : 'false') + '">すべて</button>'
						+ types.map(t => {
							const n = orderByName.has(t) ? orderByName.get(t) : null;
							return '<button type="button" class="usd-roster-pill' + (n === null ? '' : ' usd-roster-pill--typed') + '"'
								+ ' data-usd-act="type" data-value="' + esc(t) + '"'
								+ (n === null ? '' : ' data-type-order="' + n + '"')
								+ ' aria-pressed="' + (pickType === t ? 'true' : 'false') + '">' + (n === null ? '' : cardTypeIconHtml(n, 'usd-card-ico--pill')) + esc(t) + '</button>';
						}).join('')
						+ '</div>';
				} else {
					h += '<p class="usd-roster-note">種類のデータがまだありません。</p>';
				}
			}
			if (pickNotice) h += '<p class="usd-roster-warn" role="status" data-usd-el="pick-notice">' + esc(pickNotice) + '</p>';
			h += '<div class="usd-roster-hits" data-usd-el="hits"></div>';
			h += '</div></div>';
			return h;
		}

		function renderHits() {
			const box = modalHost ? q(modalHost, 'hits') : null;
			if (!box || !picking) return;
			let hits = searchEntries(picking.kind, pickQuery, picking.kind === 'card' ? pickType : '');
			pickDiffJob++;
			if (hits.length === 0) { box.innerHTML = '<p class="usd-roster-note">見つかりません。</p>'; return; }
			// UmaStar の①の小窓だけ、候補ごとの数字（上＝その候補の合計、下＝入れ替えたときの差分か理由）と並べ替えを出す
			const numbered = setBased && !picking.external && !!setTotalSource;
			const sorted = numbered && pickSortOf('pt');
			if (sorted) {
				const of = new Map(hits.map(h => [h.id, pickSumOf(h.id)]));
				hits = hits.slice().sort((a, b) => (of.get(b.id) === null ? -1 : of.get(b.id)) - (of.get(a.id) === null ? -1 : of.get(a.id)));
			}
			const shown = hits.slice(0, PICK_LIST_LIMIT);
			const plain = picking.kind !== 'card';
			// カードの候補は、面を無彩色にして、左に種別アイコン・右にレアリティバッジ（色が出るのはこの2つだけ）
			const lead = (h) => h.typeOrder === null || h.typeOrder === undefined ? '' : '<span class="usd-name-hit-lead">' + cardTypeIconHtml(h.typeOrder) + '</span>';
			const rarityPlace = picking && picking.external ? '' : CARD_PLACE_ROSTER;   // ②のオススメサポの残りの枠から開いたときは SSR・SR の両方
			const tail = (h) => cardRarityIconHtml(h.rarity, rarityPlace);
			const typeAttr = (h) => (h.typeOrder === null || h.typeOrder === undefined) ? '' : ' data-type-order="' + h.typeOrder + '"';
			const nameText = (h) => numbered && h.title
				? '<small class="usd-pick-title">[' + esc(h.title) + ']</small><span class="usd-pick-name">' + esc(h.label.replace('[' + h.title + ']', '')) + '</span>'
				: esc(h.label);
			const label = (h) => h.soon
				? '<span class="usd-name-hit-label usd-name-hit-label--soon"><span class="usd-name-hit-name">' + nameText(h) + '</span><span class="usd-name-soon">' + esc(h.soon) + '</span></span>'
				: '<span class="usd-name-hit-label">' + nameText(h) + '</span>';
			const inRoster = (h) => picking.kind === 'uma' ? roster.umaId === h.id : roster.cardIds.indexOf(h.id) !== -1;
			const nums = (h) => {
				const sum = pickSumOf(h.id);
				const why = inRoster(h) ? '編成中' : pickWhyOf(h.id);
				return '<span class="usd-pick-num" data-pick-id="' + esc(h.id) + '"><b>' + (sum === null ? '' : formatPtNumber(sum)) + '</b>'
					+ (why ? '<small>' + why + '</small>' : '<small data-pick-diff></small><i aria-hidden="true"></i>') + '</span>';
			};
			const sortBar = numbered ? '<div class="usd-pick-bar"><button type="button" class="usd-pick-sort" data-usd-act="pick-sort" aria-pressed="' + (sorted ? 'true' : 'false') + '">有効スキルのPt合計<span aria-hidden="true">' + (sorted ? '▼' : '⇅') + '</span></button></div>' : '';
			box.innerHTML = sortBar + '<div class="usd-name-list' + (numbered ? ' usd-name-list--num' : '') + '">' + shown.map((h, i) => (numbered && h.used)
				? '<span class="usd-name-hit usd-name-hit--added' + (plain ? '' : ' usd-name-hit--card') + '"' + (plain ? '' : typeAttr(h)) + '>' + (plain ? '' : lead(h))
					+ label(h) + nums(h) + '</span>'
				: (h.used || h.sameChara)
				? '<span class="usd-name-hit usd-name-hit--added' + (plain ? '' : ' usd-name-hit--card') + '"' + (plain ? '' : typeAttr(h)) + '>' + (plain ? '' : lead(h))
					+ '<span class="usd-name-hit-main">' + label(h) + '<span class="usd-name-added">' + (h.used ? 'この編成に入っています' : '同じキャラクターが入っています') + '</span></span>' + (plain ? '' : tail(h)) + '</span>'
				: '<button type="button" class="usd-name-hit'
					+ (plain ? ' usd-name-hit--plain' + (i % 2 === 1 ? ' usd-name-hit--row-alt' : '') : ' usd-name-hit--card') + '"'
					+ ' data-usd-act="take" data-entry-id="' + esc(h.id) + '"' + (plain ? '' : typeAttr(h)) + '>' + (plain ? '' : lead(h))
					+ label(h) + (numbered ? nums(h) : (plain ? '' : tail(h))) + '</button>'
			).join('') + '</div>'
				+ (hits.length > shown.length
					? '<p class="usd-roster-note">全' + hits.length + '件のうち ' + shown.length + '件を出しています。名前を入れると絞り込めます。</p>'
					: '<p class="usd-roster-note">' + hits.length + '件</p>');
			fitSoonNames(box);
			if (numbered) fillPickDiffs(box);
		}

		let pickSums = { key: '', map: new Map() };
		function pickSumOf(id) {
			const key = JSON.stringify(roster) + skillPtDataStatus();
			if (pickSums.key !== key) pickSums = { key: key, map: new Map() };
			if (!pickSums.map.has(id)) pickSums.map.set(id, candidatePtOf(roster, picking.kind === 'uma', id));
			return pickSums.map.get(id);
		}
		/** 入れられない理由（短い文）。入れられるなら '' */
		function pickWhyOf(id) {
			if (picking.kind === 'uma') return roster.cardIds.some(c => c && umaSharedCharasOf(id, findCard(c)).length) ? '同じキャラ' : '';
			const mine = charactersOfCard(findCard(id));
			if (roster.cardIds.some((c, i) => i !== picking.index && c && charactersOfCard(findCard(c)).some(n => mine.indexOf(n) !== -1))) return '同じキャラ';
			return roster.umaId && umaSharedCharasOf(roster.umaId, findCard(id)).length ? '育成ウマ娘と同じ' : '';
		}
		let pickDiffJob = 0;
		/** 下の段の差分は、少しずつ計算して入れる（打つたびに描き直すので、途中のものは捨てる） */
		function fillPickDiffs(box) {
			const job = pickDiffJob, now = setTotalSource(snapshot(roster));
			const todo = Array.from(box.querySelectorAll('[data-pick-diff]'));
			const step = () => {
				if (job !== pickDiffJob || !picking) return;
				const t0 = performance.now();
				while (todo.length && performance.now() - t0 < 24) {
					const el = todo.shift(), id = el.parentElement.getAttribute('data-pick-id'), one = snapshot(roster);
					if (picking.kind === 'uma') one.umaId = id;
					else one.cardIds[picking.index] = id;
					const total = now === null ? null : setTotalSource(one);
					if (total === null) continue;
					const d = total - now;
					el.textContent = '（' + (d > 0 ? '＋' + formatPtNumber(d) : d < 0 ? '−' + formatPtNumber(-d) : '±0');
					el.nextElementSibling.textContent = '）';
				}
				if (todo.length) setTimeout(step, 0);
			};
			setTimeout(step, 0);
		}

		// 印のある行は、名前と印を1行に収める（名前の字を 10px まで小さくする。それでも入らない幅では折り返して、名前は欠かさない）
		function fitSoonNames(box) {
			box.querySelectorAll('.usd-name-hit-label--soon > .usd-name-hit-name').forEach(el => {
				let size = parseFloat(getComputedStyle(el).fontSize);
				while (el.scrollWidth > el.clientWidth && size > 10) { size = Math.max(10, size - 0.5); el.style.fontSize = size + 'px'; }
				if (el.scrollWidth > el.clientWidth) el.classList.add('usd-name-hit-name--wrap');
			});
		}

		function render() {
			const res = computed();
			const saved = listRosters();
			const ptView = computePtView(res);
			evoPlan = evoPlanOf(res);

			let h = '<div class="usd-roster">';

			/* ── 上位層: 編成のタブと名前 ── */
			h += '<div class="usd-roster-top">';
			const full = saved.length >= ROSTER_LIMIT;
			// 編成のタブ。1行の横スクロール。選んだタブは見える位置まで送る（revealSelectedTab）。上限に達したら「＋新規」は押すと知らせを出す。
			// 選んでいるタブの名前の右に ✎ と ×、編集中はそのタブが 入力欄・✓・↩ に変わる（共有の部品 namedTabsHtml）
			if (!setBased) {   // セットの名前・切り替えは共通の見出しの帯（special）。編成のタブは出さない
			h += '<div class="usd-roster-tabs" data-usd-el="roster-tabs-wrap">';
			h += namedTabsHtml(
				[{ id: '', label: '＋新規', isNew: true, selected: !selectedId, title: full ? '編成は' + ROSTER_LIMIT + '件までです' : '新しい編成（未保存）',
					className: 'usd-roster-tab' + (full && selectedId ? ' usd-roster-tab--full' : '') }].concat(
					saved.map(r => ({ id: r.rosterId, label: r.name || '（名称未設定）', title: r.name || '（名称未設定）', selected: r.rosterId === selectedId, className: 'usd-roster-tab' }))),
				{ act: 'select-roster', ariaLabel: '保存した編成', el: 'roster-tabs', noun: '編成', edit: nameEdit, placeholder: '編成の名前' });
			h += '</div>';
			if (limitNotice) {
				h += '<p class="usd-roster-warn" data-usd-el="limit-notice">編成は' + ROSTER_LIMIT + '件までです。新しい編成を作るには、いまの編成を削除してください（名前の横の×）。</p>';
			}
			}   // !setBased
			// イベントスキルの未確認は、αテスト中の明示として編成の層に赤字で**1行だけ**出す
			if (res.unconfirmed.length > 0) {
				const cardCount = new Set(res.unconfirmed.map(u => u.cardId)).size;
				h += '<div class="usd-roster-row">';
				h += '<p class="usd-roster-alert">αテスト中：イベントスキル未収録（' + cardCount + '種）</p>';
				h += '<button type="button" class="uma-disclose" data-usd-act="toggle-unconf" aria-expanded="'
					+ (showUnconf ? 'true' : 'false') + '">' + (showUnconf ? '対象のカードを閉じる' : '対象のカードを見る') + '</button>';
				h += '</div>';
				if (showUnconf) {
					h += '<ul class="usd-roster-unconf usd-roster-unconf--alert">' + res.unconfirmed.map(u =>
						'<li>' + esc(u.label) + ' の' + esc(u.what) + '</li>').join('') + '</ul>';
				}
			}
			if (res.missing.length > 0) {
				h += '<p class="usd-roster-alert">読み込めないものがあります（収録データが変わった可能性があります）: '
					+ esc(res.missing.map(m => m.id).join(' / ')) + '</p>';
			}
			h += '</div>';

			/* ── 合計の1行。読み込み中は何も出さず、読めなかったときだけ知らせる ── */
			// 帯には「↺」（リセット）があるので、編成が空でも出す（押せないだけ）
			if (res.items.length > 0 || ptView) {
				if (ptView) h += ptSummaryHtml(ptView, res);
				else if (ptDataStatus() === 'failed') h += '<p class="usd-roster-alert" data-usd-el="pt-error">Pt のデータを読み込めませんでした</p>';
			}

			/* ── 下位層: 育成ウマ娘 と サポートカード ── */
			h += '<div class="usd-roster-lower">';
			// 育成ウマ娘: （i）は選択欄の右隣。名前の前に育成ウマ娘の印（表の列見出しと同じ部品）。名前は省略記号で切り、全文は title と aria-label
			const umaChip = rosterIconHtml('uma', '育成ウマ娘', 'usd-roster-umamark', umaCharaName());
			h += '<div class="usd-roster-sub"><div class="usd-roster-umarow">';
			// 通常は細い枠。太い枠は、育成ウマ娘の選択の窓を開いているときだけ（--sel）
			h += '<div class="usd-roster-pickbox usd-roster-umabox' + (roster.umaId ? ' usd-roster-pickbox--filled' : '') + (picking && picking.kind === 'uma' ? ' usd-roster-pickbox--sel' : '') + '">';
			h += '<button type="button" class="usd-roster-pickbtn" data-usd-act="pick-uma" data-usd-el="pick-uma" title="' + esc(labelOfUma()) + '" aria-label="' + esc('育成ウマ娘：' + labelOfUma()) + '">'
				+ umaChip + '<span class="usd-roster-pickname">' + esc(labelOfUma()) + '</span></button>';
			if (roster.umaId) h += '<button type="button" class="usd-roster-clearbtn" data-usd-act="clear-uma" aria-label="育成ウマ娘を外す" title="外す">×</button>';
			h += '</div>';
			if (typeof opts.onRecommend === 'function') h += '<button type="button" class="uma-btn uma-btn--secondary usd-roster-recommend" data-usd-act="recommend" data-usd-el="recommend">オススメサポ</button>';
			h += '<button type="button" class="uma-help-btn usd-info-btn usd-roster-umainfo" data-usd-act="uma-info" data-usd-el="uma-info-btn" aria-expanded="false" aria-label="育成ウマ娘の扱いの説明を開く" title="育成ウマ娘の扱いの説明を開く"></button>';
			h += '</div>';
			h += '</div>';

			h += '<div class="usd-roster-sub"><div class="usd-roster-slots" data-usd-el="card-slots">';
			// ①の6枚は、②因子周回のカードのパネルと共通の部品（rosterCardTileHtml）で、見た目は②のオススメサポの小窓のカードと同じタイル。
			// レアリティの印は SR だけ（SSR の印は出さない）。空きの枠は破線の「サポカを選ぶ」
			for (let i = 0; i < ROSTER_CARD_SLOTS; i++) {
				// ①のタイルは通常は細い枠。太い枠（--pinned）は、いま選んでいる（カードの選択の窓を開いている）タイルだけ
				h += rosterCardTileHtml(i, roster.cardIds[i], { pickAct: 'pick-card', pickEl: 'pick-card', clearAct: 'clear-card', clearEl: 'clear-card', tileEl: 'roster-tile',
					nameEl: 'roster-tile-name', nickEl: 'roster-tile-nick', emptyName: labelOfCard(i), selected: !!(picking && picking.kind === 'card' && picking.index === i) });
			}
			h += '</div></div>';
			h += '</div>';

			/* ── 得られるスキルの表 ── */
			const colClass = (m) => m.kind === 'uma' ? ' usd-roster-gc--uma' : m.kind === 'scenario' ? '' : (m.no % 2 === 0 ? ' usd-roster-gc--alt' : '');
			const colName = (m) => m.kind === 'scenario' ? esc(m.label) : (m.kind === 'uma' ? '育成ウマ娘' : String(m.no)) + (m.label ? '：' + esc(m.label) : '（空き）');
			// 列見出し（3種の列で共通）: 印のアイコン（24px）だけのボタン。押すとメニュー（イベント/スキル・ソート）。
			// サポカは種別アイコン、育成ウマ娘はキャラアイコン、シナリオはシナリオアイコン。未選択のイベントがあるあいだは左上に「!」、
			// 結果・取得の段階を切り替えているイベントがあるときは右上に小さな点。サポカの空きの枠は押せない（破線の枠だけ）。種別が決まらないカードは名前の先頭1文字
			const colHead = (m) => {
				const cap = m.shortLabel ? '<span class="usd-roster-gh-name">' + esc(m.shortLabel) + '</span>' : '';
				if (m.kind === 'card' && !m.label) return '<span class="usd-gh-empty" data-usd-el="gh-empty" aria-hidden="true"></span>' + cap;
				const info = memberColInfoOf(res, m);
				const n = m.typeOrder;
				const typed = m.kind === 'card' && cardTypeKnown(n);
				const sorted = sortKey === m.key;
				// 読み上げ: サポカは「N枚目：<名前>（<種別>）のメニュー」（枠の順番が出るのは読み上げだけ）。育成ウマ娘は「育成ウマ娘：<名前>のメニュー」、シナリオは「シナリオ『…』のメニュー」
				const head = m.kind === 'card' ? m.no + '枚目：' + (m.shortLabel || m.label) + '（' + (typed ? cardTypeLabelOf(n) : '種別不明') + '）'
					: m.kind === 'uma' ? '育成ウマ娘' + (m.label ? '：' + (m.shortLabel || m.label) : '') : (m.label || '');
				const label = head + 'のメニュー' + (info.unsel > 0 ? '（未選択' + info.unsel + '件）' : '') + (info.picked > 0 ? '（結果を切り替え中' + info.picked + '件）' : '')
					+ (info.acquired > 0 ? '（取得を選択中' + info.acquired + '件）' : '') + (sorted ? '（ソート中）' : '');
				const icon = m.kind === 'card'
					? (typed ? cardIconBoxHtml(n, 'head') : '<span class="usd-gh-fallback" data-usd-el="gh-fallback" aria-hidden="true">' + esc(Array.from(String(m.shortLabel || m.label).replace(/^[（(\[［「]+/, ''))[0] || '') + '</span>')
					: '<span class="usd-card-icobox usd-card-icobox--head">' + rosterIconHtml(m.kind, '', '', umaCharaName(), 24) + '</span>';
				return '<button type="button" class="usd-gh-menu" data-usd-act="col-menu" data-usd-el="col-menu-btn" data-member-key="' + m.key + '"' + (m.kind === 'card' ? ' data-no="' + m.no + '"' : ' data-member-kind="' + m.kind + '"')
					+ (typed ? ' data-type-order="' + n + '"' : '') + (info.hasEvents ? ' data-has-events="1"' : '') + ' data-unselected="' + info.unsel + '"' + (info.picked > 0 ? ' data-result-picked="' + info.picked + '"' : '')
					+ (info.acquired > 0 ? ' data-acquire-picked="' + info.acquired + '"' : '') + (sorted ? ' data-sorted="1"' : '')
					+ ' aria-haspopup="dialog" aria-expanded="' + (skillInfoCur && skillInfoCur.btn && skillInfoCur.btn.getAttribute('data-member-key') === String(m.key) ? 'true' : 'false') + '"'
					+ ' aria-label="' + esc(label) + '" title="' + esc(label) + '">'
					+ icon
					+ (info.unsel > 0 ? '<span class="usd-gh-bang" data-usd-el="gh-bang" aria-hidden="true">!</span>' : '')
					+ (info.picked > 0 || info.acquired > 0 ? '<span class="usd-roster-resdot usd-gh-resdot" data-usd-el="result-dot" aria-hidden="true"></span>' : '')
					+ '</button>' + cap;
			};
			h += '<div class="usd-roster-sec">';
			if (res.items.length === 0) {
				h += '<p class="usd-roster-note">育成ウマ娘とサポカを選ぶと、スキルが出ます。</p>';
			} else {
				const members = res.members;
				// 前段の1行（「ヒントLv0：…」）
				if (ptView) h += ptSubHtml(ptView);
				// 絞り込み: 距離・脚質・バ場。選択肢は TAG_AXES から。レースで固定している軸は選べない状態で、レースの値を選んだ形（小さな錠の印）。
				// 行は②因子周回の選択欄と同じ部品（rosterFilterRowHtml）
				h += rosterFilterRowHtml(roster);
				// 並び: 金スキルと、その直前の白スキルが同じ表にあるときは、金スキルの直下に前段の白を置く（単位として動かす）。
				// 並べ替え（押した列のメンバーが得るスキルを上へ）も単位ごと: 組のどちらかにその列の○があれば組ごと上へ寄せる（安定ソート）
				// 金スキルの下位の白（表に行が無いもの）を「└」の行にする。表示用の合成の行（it.derived）。取得の集合・合計・種数・②は変わらない
				const derivedMap = ptView ? derivedPrevRowsOf(res.visibleItems, res.offIds, ptView.pt) : new Map();
				const derivedByGold = new Map();
				derivedRowById = new Map();
				derivedMap.forEach((list, goldId) => {
					derivedByGold.set(goldId, list.map(d => {
						derivedRowById.set(d.skillId, d);
						return { skillId: d.skillId, name: getSkillName(d.skillId), sure: false, derived: d, members: [], sureMembers: [] };
					}));
				});
				let units = arrangeStepUnits(res.visibleItems, derivedByGold);
				const toneSort = typeof sortKey === 'string' && sortKey.indexOf('tone:') === 0 ? sortKey.slice(5) : null;
				if (toneSort !== null) {
					// 種類の漏斗: 行の色分け（rowToneOf）と同じ基準で、その種類を持つまとまりを上へ（安定ソート。金と直下の前段の白は崩さない）
					// ◎は、◎／○の2つの状態を持つ行（circleCandidates）を上へ
					const hit = toneSort === 'circle' ? (u) => u.some(it => res.circleCandidates.has(it.skillId)) : (u) => u.some(it => !!rowToneOf(it.skillId)[toneSort]);
					units = units.filter(hit).concat(units.filter(u => !hit(u)));
				} else if (sortKey !== null && members.some(m => m.key === sortKey)) {
					const hit = (u) => u.some(it => it.members.indexOf(sortKey) !== -1);
					units = units.filter(hit).concat(units.filter(u => !hit(u)));
				}
				// 行の◎／○の切り替えボタンは、見出しの漏斗で◎を選んでいるときだけ出す
				const circleMode = sortKey === 'tone:circle';
				const prevRowIds = new Set();
				units.forEach(u => u.slice(1).forEach(it => prevRowIds.add(it.skillId)));
				const rows = [].concat.apply([], units);
				h += '<div class="usd-roster-grid-wrap"><div class="usd-roster-grid" role="table" aria-label="本育成で得られるスキル"'
					+ ' style="--usd-roster-cols:' + members.length + '">';
				// スキル名の列見出し: 名前の右に4つのアイコン（回復・◎・緑〔パッシブ〕・デバフ）と漏斗1つ。範囲全体が並べ替えの入口（toneSortHeadHtml）。
				// 小窓で選んだ種類のスキルを上へ寄せる（行は減らさない）。メンバーの列の漏斗と同じ sortKey を使うので、有効なのは全部で1つだけ
				h += '<div class="usd-roster-grow" role="row">'
					+ '<div class="usd-roster-gc usd-roster-gc--name usd-roster-gh usd-roster-gh--skill" role="columnheader" aria-label="スキル名"><span class="usd-roster-ghtitle" aria-hidden="true">スキル名</span>'
					+ toneSortHeadHtml(toneSort, 'roster') + '</div>'
					+ members.map(m => '<div class="usd-roster-gc usd-roster-gh' + colClass(m)
						+ (m.label ? '' : ' usd-roster-gh--empty') + '"'
						+ ' role="columnheader" aria-label="' + colName(m) + '"' + (m.kind === 'card' && m.typeOrder !== null && m.typeOrder !== undefined ? ' data-type-order="' + m.typeOrder + '"' : '') + '>' + colHead(m) + '</div>').join('')
					+ '</div>';
				if (rows.length === 0) {
					h += '<div class="usd-roster-grow" role="row"><div class="usd-roster-gc usd-roster-gc--name usd-roster-gc--none" role="cell" data-usd-el="rows-none">絞り込みに当たるスキルがありません</div>'
						+ members.map(m => '<div class="usd-roster-gc' + colClass(m) + '" role="cell"></div>').join('') + '</div>';
				}
				rows.forEach((it) => {
					const isOff = it.sure && res.offIds.has(it.skillId);
					// ◎に上げた行: 名前と Pt を◎のものにする（進化の行と同じ作り）。行の識別（data-skill-id）・種数・絞り込みは○のまま
					const circleId = isOff ? null : (res.circleOf.get(it.skillId) || null);
					const x = ptView ? ptView.byId.get(circleId || it.skillId) : null;
					const rarity = x ? x.rarity : (skillPtData.skillPt instanceof Map && skillPtData.skillPt.get(it.skillId) ? skillPtData.skillPt.get(it.skillId).rarity : null);
					// ●の行の名前セルの左に、取得するかどうかの小さなチェック（既定はオン。△の行には付けない）
					// 金スキルの下位の白の合成の行は取得のチェックを付けず、チェックの幅だけ空ける（「└」を●の「└」の行と揃える）
					const takeBox = it.derived ? '<span class="usd-roster-takespace" aria-hidden="true"></span>' : it.sure
						? '<label class="usd-roster-take"><input type="checkbox" data-usd-act="take-skill" data-skill-id="' + esc(it.skillId) + '"'
							+ (isOff ? '' : ' checked') + ' aria-label="' + esc(it.name + 'を取得する') + '" /></label>'
						: '';
					// 色分け。取得しない（オフ）の行には付けない（地も文字も薄い色）
					const tone = rowToneOf(it.skillId);
					const evoId = isOff ? null : evolvedIdOf(it.skillId);   // 進化させている金スキルは、名前を進化先にして進化先の色で出す（Pt は元のまま）
					const shownId = circleId || it.skillId;
					const circleUp = isOff ? null : (res.circleCandidates.get(it.skillId) || null);   // ◎があって切り替えを出す行（取得する○）
					const shownName = evoId ? getSkillName(evoId) : circleId ? getSkillName(circleId) : it.name;
					const nameTone = (isOff || evoId) ? '' : tone.heal ? ' usd-roster-skillname--heal' : tone.debuff ? ' usd-roster-skillname--debuff' : tone.passive ? ' usd-roster-skillname--passive' : '';
					h += '<div class="usd-roster-grow' + (rarity === 'gold' && !evoId ? ' usd-roster-grow--gold' : '') + (evoId ? ' usd-roster-grow--evo' : '') + (rarity === 'unique' ? ' usd-roster-grow--unique' : '') + (tone.heal && !evoId ? ' usd-roster-grow--heal' : '')
						+ (prevRowIds.has(it.skillId) ? ' usd-roster-grow--prev' : '') + (isOff ? ' usd-roster-grow--off' : '') + '" role="row" data-skill-id="' + esc(it.skillId) + '"' + (evoId ? ' data-usd-evo="' + esc(evoId) + '"' : '') + (it.derived ? ' data-usd-derived="1"' : '') + (circleId ? ' data-usd-circle="' + esc(circleId) + '"' : '') + (isOff ? ' data-usd-off="1"' : '') + '>'
						+ '<div class="usd-roster-gc usd-roster-gc--name" role="rowheader">' + takeBox + '<div class="usd-roster-namescroll usd-hscroll" data-usd-no-trim="1">'
							+ (prevRowIds.has(it.skillId) ? '<span class="usd-roster-prevmark" aria-hidden="true" data-usd-el="prev-mark">└</span>' : '')
							+ '<button type="button" class="usd-roster-skillname usd-roster-skillname--btn' + (isOff ? ' usd-roster-skillname--off' : '') + nameTone + '" data-usd-info="' + esc(evoId || shownId) + '">' + esc(shownName) + '</button>'
							+ ptCellHtml(ptView, it, isOff, circleId) + '</div>' + (circleUp && circleMode ? circleToggleHtml(it, circleUp, !!circleId) : '') + '</div>'
						+ members.map(m => '<div class="usd-roster-gc' + colClass(m) + '" role="cell">'
							+ (it.sureMembers.indexOf(m.key) !== -1 ? '<span class="usd-roster-got" role="img" aria-label="得られる"></span>'
								: it.members.indexOf(m.key) !== -1
									? '<span class="usd-roster-maybe" role="img" aria-label="選択肢しだいで得られる"></span>'
									: '')
							+ '</div>').join('')
						+ '</div>';
				});
				h += '</div></div>';
			}
			h += '</div>';
			h += '</div>';

			// 表の中のスクロール位置を描き直しても保つ（チェックを押したとき、表の途中の行が先頭へ戻って見えなくなるため）。
			// 並べ替え・絞り込みのときだけ先頭へ戻す（行の顔ぶれ・並びが変わるので、先頭から見せる）
			const oldWrap = container.querySelector('.usd-roster-grid-wrap');
			const keepGrid = oldWrap && !gridScrollReset ? { top: oldWrap.scrollTop, left: oldWrap.scrollLeft } : null;
			gridScrollReset = false;
			// 描き直しの前に、検索欄・名前の欄に focus があったか（あったときだけ、描き直しのあとに当て直す）
			const findHadFocus = inputFocusedIn(modalHost, 'find');
			const nameHadFocus = inputFocusedIn(container, 'name');
			container.innerHTML = h;
			fitBand();
			if (keepGrid) {
				const nw = container.querySelector('.usd-roster-grid-wrap');
				if (nw) { nw.scrollTop = keepGrid.top; nw.scrollLeft = keepGrid.left; }
			}
			// 名前を押すと説明の小窓。「いまの設定」の1行と系列の注記は開く直前に求める
			attachSkillInfoIn(container, (id) => ({ skillId: id, trigger: 'self', getLine: () => infoLineFor(id), getNote: () => { const r = computed(); return shareNoteOf(circleBaseOf(r, id), r); }, getCombo: () => comboInfoFor(id) }));
			const host = ensureModalHost();
			host.innerHTML = searchHtml();
			refreshIcons();
			// 編成のタブ: 入口の並びと同じ仕組み（幅を実測して切り詰め・続きがある側に薄いフェード）を、帯のタブに当てる
			const strip = q(container, 'roster-tabs');
			if (strip) strip.classList.add('usd-hscroll');
			revealSelectedTab(container, true);
			scanEntryRows();
			// 検索欄へ focus を当てるのは、マウスで開いた直後か、描き直しの前に focus があったときだけ。
			// タッチで開いたとき・種類を押したときに当てると、入力欄に触れていないのにスマホのキーボードが出る
			if (picking && (pickFocusOnce || findHadFocus)) {
				const input = q(host, 'find');
				if (input) { focusNoScroll(input); input.setSelectionRange(input.value.length, input.value.length); }
			}
			pickFocusOnce = false;
			// 名前の欄は、✎で開いた直後か、描き直しの前に focus があったときだけ
			if (nameEdit && (nameEdit.focusOnce || nameHadFocus)) {
				const input = q(container, 'name');
				if (input && global.document.activeElement !== input) { focusNoScroll(input); input.setSelectionRange(input.value.length, input.value.length); }
			}
			if (nameEdit) nameEdit.focusOnce = false;
			// イベントを選ぶ小窓が開いていれば、中身を作り直す（選んだ結果をその場で映す）
			if (eventsFor !== null) refreshEventsPopover(res);
			refreshUnselPopover(res);
			// 進化の画面が開いていれば、中身を作り直す（選んだ結果をその場で映す）
			if (evoSheet) refreshEvoSheet();
			notifySureCount(res);
			// 本育成のぶんが変わったことを、②へ知らせる
			emitRosterPtChange();
		}

		/* ------------------------------------------------------------
		 * イベントを選ぶ小窓。列見出しのメニューの「イベント/スキル」で開く。そのカードの、選択肢が2つ以上あるイベントと、
		 * 同じキャラクターの共通イベントを並べ、選択肢を1つ選べる（もう一度押すと未選択）。既定（絞り込み後に
		 * 残るスキルを成功側に持つ選択肢が1つだけ）は「自動」と添える。保存するのは利用者が選んだものだけ（roster.eventChoices）。
		 * ------------------------------------------------------------ */
		/** 列見出しの data-member-key の値をメンバーのキーに戻す（育成ウマ娘・カードは数、シナリオは 'scenario'）。 */
		function memberKeyOf(attr) { return attr === SCENARIO_KEY ? SCENARIO_KEY : Number(attr); }
		let eventsPane = 0;          // 狭い幅の小窓で見せているペイン（0＝イベント、1＝取得できるスキル。保存しない）
		/** ①の小窓の中身。作りは共有の buildEventsInfo（オススメサポのカード名の小窓と同じ）。選択肢を押すと①の編成に保存する */
		function fillEventsInfo(body, res, memberKey) {
			// 衣装の小窓（育成ウマ娘）だけ、その衣装の進化（パターンA）を出す
			const mem = res.members.find(x => x.key === memberKey);
			return buildEventsInfo(body, res, memberKey, { wanted: filterPredicate(), interactive: true, showUnselected: true,
				evoUmaId: mem && mem.kind === 'uma' ? roster.umaId : null,
				getPane: () => eventsPane, setPane: (n) => { eventsPane = n; },
				onChoose: (e, c) => toggleEventChoice(e.eventKey, c.index, e.chosen === c.index && !e.auto ? null : c.index, e),
				onPickResult: (re, pos) => pickResult(re.eventKey, pos),
				onAcquire: (ae, i) => pickAcquire(ae.eventKey, ae.stage === i ? null : i, i) });
		}
		/** 取得の切り替えのボタンを押したとき（段階 which）。選んでいたものをもう一度押すと解除（stage が null）。切り替えて描き直し、押したボタンに focus を戻す（小窓の中身が作り直されるため） */
		function pickAcquire(eventKey, stage, which) {
			setAcquirePick(eventKey, stage);
			render();
			const again = skillInfoUi && skillInfoUi.body && skillInfoUi.body.querySelector('[data-usd-el="acquire-choice"][data-event-key="' + eventKey + '"][data-acquire="' + which + '"]');
			if (again) focusNoScroll(again);
		}
		/** 結果のボタンを押したとき。切り替えて描き直し、押したボタンに focus を戻す（小窓の中身が作り直されるため） */
		function pickResult(eventKey, pos) {
			setResultPick(eventKey, pos);
			render();
			const again = skillInfoUi && skillInfoUi.body && skillInfoUi.body.querySelector('[data-usd-el="result-choice"][data-event-key="' + eventKey + '"][data-result="' + pos + '"]');
			if (again) focusNoScroll(again);
		}
		/** 選択肢を押したとき。選んでいたものをもう一度押すと未選択。自動で選ばれていたものを押すと、その選択を保存する */
		function toggleEventChoice(eventKey, index, next, e) {
			const cur = (roster.eventChoices && typeof roster.eventChoices === 'object') ? Object.assign({}, roster.eventChoices) : {};
			// 既定の選択肢があるイベントは、外した状態を保つ（削除すると既定に戻ってしまう）
			if (next === null) { if (e && e.defaultIndex >= 0) cur[eventKey] = EVENT_CHOICE_NONE; else delete cur[eventKey]; } else cur[eventKey] = next;
			if (Object.keys(cur).length === 0) delete roster.eventChoices; else roster.eventChoices = cur;
			persistNow();
			render();
		}
		/** 選んでいる育成ウマ娘のキャラの名前（選ぶ前は ''） */
		function umaCharaName() { const u = roster.umaId ? findUma(roster.umaId) : null; return u ? u.charaName : ''; }
		function eventsTitleHtml(m) {
			if (m.kind === 'scenario' || m.kind === 'uma') return rosterIconHtml(m.kind, '', 'usd-ev-title-ico', umaCharaName()) + ' <span class="usd-ev-title-text">' + esc(m.label || '') + '</span>';
			const typed = m.typeOrder !== null && m.typeOrder !== undefined;
			return '<span class="usd-roster-legend-no' + (typed ? ' usd-roster-typed' : '') + '"' + (typed ? ' data-type-order="' + m.typeOrder + '" style="' + cardTypeColorVars(m.typeOrder) + '"' : '') + '>' + m.no + '</span>'
				+ ' <span class="usd-ev-title-text">' + esc(m.label || '') + '</span>';
		}
		/**
		 * 列（サポカ・育成ウマ娘・シナリオ）の、イベントの選択に関わるものの数（見出しの「！」・点・メニューの文言に使う）。
		 * hasEvents＝メニューに「イベント/スキル」を出すか。サポカは選ぶイベントか結果の切り替えか固定のイベントがあるとき。育成ウマ娘はそれに加えて読み取り専用の行・取得の切り替えがあるとき。
		 * シナリオは常に出す（イベントのスキルが無い間は、小窓の空の表示「選ぶイベントはありません」）。
		 * unsel は未選択（育成ウマ娘は取得の切り替えの未確認も数える）、picked は結果を切り替えた数、acquired は取得の段階を選んだ数（育成ウマ娘だけ）
		 */
		function memberColInfoOf(r, m) {
			const evs = ((m.kind === 'card' || m.kind === 'uma') && !m.label) ? [] : r.events.filter(e => e.memberKey === m.key);
			const picked = (r.resultEvents || []).filter(e => e.memberKey === m.key && e.pos > 0).length;
			if (m.kind === 'scenario') return { hasEvents: true, unsel: evs.filter(e => e.pending).length, picked: picked, acquired: 0 };
			const hasResult = !!m.label && (r.resultEvents || []).some(e => e.memberKey === m.key);
			// 固定の共通イベントの箱だけを持つカード（例：［巫女］吾妻）にも「イベント/スキル」を出す
			const hasFixed = !!m.label && (r.fixedEvents || []).some(e => e.memberKey === m.key);
			if (m.kind === 'card') return { hasEvents: evs.length > 0 || hasResult || hasFixed, unsel: evs.filter(e => e.pending).length, picked: picked, acquired: 0 };
			const hasInfo = !!m.label && (r.infoEvents || []).some(e => e.memberKey === m.key);
			const acqs = m.label ? (r.acquireEvents || []).filter(e => e.memberKey === m.key) : [];
			return {
				hasEvents: evs.length > 0 || hasInfo || hasResult || acqs.length > 0,
				unsel: evs.filter(e => e.pending).length + acqs.filter(e => e.unseen).length,
				picked: picked,
				acquired: acqs.filter(e => e.acquired).length
			};
		}
		/**
		 * 列の見出しのアイコンを押したメニュー（3種の列で共通）:
		 *   ・イベント/スキル（hasEvents の列だけ。未選択の件数・結果を切り替え中の件数などを添える）
		 *   ・ソート（この列が得るスキルを上に寄せる。もう一度で元の並び。押している状態は aria-pressed）
		 */
		function openColMenu(btn, key) {
			const r = computed();
			const m = r.members.find(x => x.key === key);
			if (!m) return;
			openPopover({
				key: 'col-menu:' + uidBase + ':' + key, title: m.label || '', btn: btn, opener: btn, refocus: '[data-usd-act="col-menu"][data-member-key="' + key + '"]',
				build: (body) => {
					const info = memberColInfoOf(r, m);
					const col = infoEl('div', 'usd-reset-ops usd-colmenu-ops');
					col.setAttribute('data-usd-el', 'colmenu-ops');
					const add = (el, text, fn, pressed) => {
						const b = infoEl('button', 'uma-btn uma-btn--ghost usd-colmenu-item', text);
						b.type = 'button';
						b.setAttribute('data-usd-el', el);
						if (pressed !== undefined) b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
						b.addEventListener('click', fn);
						col.appendChild(b);
					};
					if (info.hasEvents) add('colmenu-events', 'イベント/スキル' + (info.unsel > 0 ? '（未選択' + info.unsel + '件）' : '') + (info.picked > 0 ? '（結果を切り替え中' + info.picked + '件）' : '') + (info.acquired > 0 ? '（取得を選択中' + info.acquired + '件）' : ''), () => { openEventsPopover(key); });
					add('colmenu-sort', 'ソート', () => {
						closeSkillInfo();
						sortKey = sortKey === key ? null : key;
						gridScrollReset = true;
						render();
						const again = container.querySelector('[data-usd-act="col-menu"][data-member-key="' + key + '"]');
						if (again) focusNoScroll(again);
					}, sortKey === key);
					body.appendChild(col);
				}
			});
		}
		const eventsOpenerSel = (key) => '[data-usd-act="events"][data-member-key="' + key + '"], [data-usd-act="col-menu"][data-member-key="' + key + '"]';
		function openEventsPopover(memberKey) {
			let res = computed();
			const m = res.members.find(x => x.key === memberKey);
			if (!m) return;
			// 育成ウマ娘の小窓を開いたら、取得の切り替えを確認したものとして数えるのをやめる（「！」・「未選択N件」。元に戻すには積まない）
			const seenNow = m.kind === 'uma' && (res.acquireEvents || []).some(e => e.memberKey === memberKey) && markAcquireSeen();
			if (seenNow) res = computed();
			eventsFor = memberKey;
			eventsPane = 0;
			const btn = container.querySelector(eventsOpenerSel(memberKey));
			openPopover({
				key: 'events:' + uidBase + ':' + memberKey, title: (m.label || ''), titleHtml: eventsTitleHtml(m), wide: true,
				build: (body) => { fillEventsInfo(body, res, memberKey); },
				btn: btn, opener: btn, refocus: eventsOpenerSel(memberKey),
				onClose: () => { eventsFor = null; const b = container.querySelector(eventsOpenerSel(memberKey)); if (b) b.setAttribute('aria-expanded', 'false'); }
			});
			// 確認済みにしたら、列見出しの「！」を消すために描き直す（開いた小窓の中身も作り直される）
			if (seenNow) render();
			scanEntryRows();
		}
		/** 選択を変えたとき、開いたままの小窓の中身を描き直す。小窓の中のスクロール位置（縦・横）は変えない */
		function fillUnsel(body, res) {
			res.members.forEach(m => {
				const tmp = infoEl('div');
				fillEventsInfo(tmp, res, m.key);
				const boxes = Array.from(tmp.querySelectorAll('.usd-roster-event[data-event-key]')).filter(b => unselKeys.has(b.getAttribute('data-event-key')));
				if (boxes.length === 0) return;
				const h = infoEl('p', 'usd-unsel-who');
				h.innerHTML = eventsTitleHtml(m);
				body.appendChild(h);
				const w = infoEl('div', 'usd-ev-panes usd-unsel-list');
				boxes.forEach(b => w.appendChild(b));
				body.appendChild(w);
			});
		}
		function openUnselPopover(btn) {
			const res = computed();
			unselKeys = new Set(unselOf(res).map(e => e.eventKey));
			const seen = markAcquireSeen();
			openPopover({ key: 'unsel:' + uidBase, title: '未選択のイベント', wide: true, popClass: 'usd-unsel-pop', build: (body) => { fillUnsel(body, computed()); }, btn: btn, opener: btn, refocus: '[data-usd-act="unsel-open"]', onClose: () => { unselKeys = null; } });
			if (seen) render();
		}
		function refreshUnselPopover(res) {
			if (unselKeys === null || !skillInfoCur || skillInfoCur.key !== 'unsel:' + uidBase) return;
			const body = skillInfoUi.body, wrap = body.parentElement, a = wrap.scrollTop, b = body.scrollTop;
			body.textContent = '';
			fillUnsel(body, res);
			wrap.scrollTop = a; body.scrollTop = b;
		}
		function refreshEventsPopover(res) {
			if (eventsFor === null || !skillInfoCur || skillInfoCur.key !== 'events:' + uidBase + ':' + eventsFor) { eventsFor = null; return; }
			const btn = container.querySelector(eventsOpenerSel(eventsFor));
			if (btn) btn.setAttribute('aria-expanded', 'true');
			skillInfoCur.btn = btn;
			skillInfoCur.opener = btn;
			const body = skillInfoUi.body;
			const wrap = body.parentElement;
			const keep = {
				wrap: wrap ? wrap.scrollTop : 0,
				left: (body.querySelector('[data-usd-el="events-pane-events"]') || {}).scrollTop || 0,
				right: (body.querySelector('[data-usd-el="events-pane-skills"]') || {}).scrollTop || 0
			};
			body.textContent = '';
			fillEventsInfo(body, res, eventsFor);
			scanEntryRows();
			if (wrap) wrap.scrollTop = keep.wrap;
			const l = body.querySelector('[data-usd-el="events-pane-events"]');
			const r = body.querySelector('[data-usd-el="events-pane-skills"]');
			if (l) l.scrollTop = keep.left;
			if (r) r.scrollTop = keep.right;
		}

		/**
		 * ①のカードを入れる・外す。変えたあと種別の順→ID の降順に並べ直し、枠の番号を振り直す。
		 * 列のソート（sortKey＝枠の番号）は、並べ替えていたカードの新しい枠に付け替える（そのカードが無くなったら解除）。
		 * イベントの選択などはカードの ID（card:<id>）で持っているので、そのまま付いて動く
		 */
		function changeCards(mutate) {
			const idx = (typeof sortKey === 'number' && sortKey >= 1 && sortKey <= ROSTER_CARD_SLOTS) ? sortKey - 1 : -1;
			const sortedId = idx >= 0 ? roster.cardIds[idx] : null;
			mutate();
			roster.cardIds = rosterCardSlotsOf(roster.cardIds);
			if (idx >= 0) { const at = sortedId ? roster.cardIds.indexOf(sortedId) : -1; sortKey = at >= 0 ? at + 1 : null; }
		}

		/** ①の6枠を「オススメの組」で選んだ組に置き換え、順位表が数えた選択肢も入れる。右下の「元に戻す」1回で、どちらも前に戻る */
		function applyRosterPick(result) {
			const rid = roster.rosterId;
			const prev = roster.cardIds.slice();
			const written = rosterPickChoicesOf(roster, result), keys = Object.keys(written);
			const before = Object.assign({}, roster.eventChoices);
			const put = (cards, choices) => {
				changeCards(() => { roster.cardIds = cards.slice(); });
				if (Object.keys(choices).length === 0) delete roster.eventChoices; else roster.eventChoices = choices;
				persistNow(); render();
			};
			const probe = () => roster.rosterId === rid ? probeOf({ cardIds: roster.cardIds }) : '';
			const baseline = probe();   // 入れる前の状態。無いと、戻せたのに「元に戻せませんでした」になる
			put(result.cards.map(c => c.cardId), Object.assign({}, before, written));
			pushUndo({
				scope: 'list',
				baseline: baseline,
				doneLabel: 'サポカの組を入れました',
				undoneLabel: 'サポカを前の組に戻しました',
				available: () => roster.rosterId === rid,
				probe: probe,
				apply: () => {
					if (roster.rosterId !== rid) return false;
					// 入れたあとに利用者が選び直した選択肢は、そのままにする
					const cur = Object.assign({}, roster.eventChoices);
					keys.forEach(k => {
						if (cur[k] !== written[k]) return;
						if (Object.prototype.hasOwnProperty.call(before, k)) cur[k] = before[k]; else delete cur[k];
					});
					put(prev, cur);
					return true;
				}
			});
		}

		function loadSelected(id) {
			selectedId = id || '';
			const found = id ? findRoster(id) : null;
			roster = found ? snapshot(found) : restoreDraftRoster();
			// 開いたときに種別の順に並べて見せる（写しを並べるだけ。保存は利用者が変えたとき）
			roster.cardIds = rosterCardSlotsOf(roster.cardIds);
			picking = null;
			nameEdit = null;
			sortKey = null;
			render();
		}

		/**
		 * × を押したとき（確認の小窓は共有の openConfirmModal）。
		 * 「＋新規」の × は、育成ウマ娘・カード・設定・絞り込み・イベントの選択を空に戻す。保存済みの編成の × は、その編成を削除する。
		 */
		function askReset() {
			const isDelete = !!selectedId;
			openConfirmModal({
				ariaLabel: isDelete ? '編成の削除' : '編成のリセット',
				text: isDelete ? '編成を削除しますか？' : '編成をリセットしますか？',
				onOk: () => runReset(isDelete)
			});
		}
		function runReset(isDelete) {
			nameEdit = null;
			if (isDelete) {
				if (!selectedId) { render(); return; }
				deleteRoster(selectedId);
				toast('編成を削除しました');
				selectedId = '';
				loadSelected('');
				return;
			}
			roster = emptyRoster();
			persistNow();
			toast('編成をリセットしました');
			render();
		}

		function onPanelClick(ev) {
			const btn = ev.target.closest('[data-usd-act]');
			if (!btn || !(container.contains(btn) || (modalHost && modalHost.contains(btn)))) return;
			const act = btn.getAttribute('data-usd-act');
			if (act === 'name') return;   // 入力欄そのもの（input で受ける）
			// 描き直しで押したボタンが画面の中で動かないようにする
			const anchor = captureAnchor(btn);
			try { dispatchAct(btn, act); } finally { restoreAnchor(anchor, [container, modalHost]); }
		}

		function dispatchAct(btn, act) {
			// 「編成は10件までです」の知らせは、次の操作で消す
			if (limitNotice && act !== 'select-roster') limitNotice = false;
			if (act !== 'take') pickNotice = '';
			if (act === 'pick-uma') { picking = { kind: 'uma' }; pickQuery = ''; pickType = ''; pickFocusOnce = openedByMouse(); render(); renderHits(); }
			else if (act === 'pick-card') {
				picking = { kind: 'card', index: Number(btn.getAttribute('data-index')) };
				pickQuery = ''; pickType = '';
				pickFocusOnce = openedByMouse();
				render(); renderHits();
			}
			else if (act === 'cancel-pick') { picking = null; render(); }
			else if (act === 'toggle-unconf') { showUnconf = !showUnconf; render(); }
			else if (act === 'recommend') { if (typeof opts.onRecommend === 'function') opts.onRecommend(); }
			else if (act === 'uma-info') {
				openPopover({ key: 'uma-info:' + uidBase, title: '育成ウマ娘', build: fillUmaInfo, btn: btn, opener: btn, refocus: '[data-usd-act="uma-info"]' });
			}
			else if (act === 'unsel-open') openUnselPopover(btn);
			else if (act === 'evo-open') {
				// 進化の画面。開いているときにもう一度押すと閉じる（「！」は、パターンBの画面へ切り替える）
				const isBang = btn.hasAttribute('data-evo-tab');
				if (skillInfoCur && skillInfoCur.key === 'evo:' + uidBase && !isBang) { closeSkillInfo(); return; }
				openEvoSheet(container.querySelector('[data-usd-el="evo-btn"]') || btn, btn.getAttribute('data-evo-tab') || '');
			}
			else if (act === 'pt-help') {
				openPopover({ key: 'pt-help:' + uidBase, title: '本育成のスキルPt', build: fillSummaryInfo, btn: btn, opener: btn, refocus: '[data-usd-act="pt-help"]' });
			}
			else if (act === 'pt-status') {
				// 排他の切り替え。押したものが今の値なら「なし」へ戻す
				if (btn.disabled) return;
				const value = btn.getAttribute('data-value');
				const cur = ptView0();
				setPtSetting('status', cur && cur.status === value ? PT_STATUS_DEFAULT : value);
				render();
			}
			else if (act === 'pt-uma') {
				if (btn.disabled) return;
				// 「覚醒Lv5」の入れ替え（押している＝そのレベル、押していない＝既定のレベル）
				const value = Number(btn.getAttribute('data-value'));
				const cur = ptView0();
				if (!cur) return;
				setPtSetting('umaHintLevel', cur.umaHintLevel === value ? skillPtData.rules.umaHintLevelDefault : value);
				render();
			}
			else if (act === 'circle-toggle') {
				// ◎／○の切り替え。押したボタンが画面の中で動かないようにする（take-skill と同じ決まり）
				const id = btn.getAttribute('data-skill-id');
				const anchor = captureAnchor(btn);
				setCircleKept(id, btn.getAttribute('aria-pressed') === 'true');
				render();
				restoreAnchor(anchor, [container, modalHost]);
				focusNoScroll(container.querySelector('button[data-usd-act="circle-toggle"][data-skill-id="' + id + '"]'));
			}
			else if (act === 'sort') {
				const key = memberKeyOf(btn.getAttribute('data-member-key'));
				sortKey = sortKey === key ? null : key;
				gridScrollReset = true;
				render();
			}
			else if (act === 'tone-sort-open') {
				// 列見出しの入口。小窓で種類を1つ選ぶ（メンバーの列の漏斗と同じ sortKey。有効なのは全部で1つだけ・保存しない）
				const cur = typeof sortKey === 'string' && sortKey.indexOf('tone:') === 0 ? sortKey.slice(5) : null;
				openToneSortPopover(btn, 'tone-sort:' + uidBase, cur, sortKey === null, null, (k) => {
					sortKey = k === null ? null : 'tone:' + k;
					gridScrollReset = true;
					render();
					focusNoScroll(container.querySelector('[data-usd-el="tone-sort-entry"]'));
				});
			}
			else if (act === 'col-menu') {
				const key = memberKeyOf(btn.getAttribute('data-member-key'));
				if (skillInfoCur && skillInfoCur.key === 'col-menu:' + uidBase + ':' + key) { closeSkillInfo(); return; }
				openColMenu(btn, key);
			}
			else if (act === 'events') {
				const key = memberKeyOf(btn.getAttribute('data-member-key'));
				if (eventsFor === key) { closeSkillInfo(); return; }
				openEventsPopover(key);
			}
			else if (act === 'select-roster') {
				const id = btn.getAttribute('data-tab-id') || '';
				if (!id && !selectedId) return;
				if (!id && listRosters().length >= ROSTER_LIMIT) { limitNotice = true; render(); return; }
				loadSelected(id);
			}
			else if (act === 'type') { pickType = btn.getAttribute('data-value') || ''; render(); renderHits(); }
			else if (act === 'pick-sort') { setPickSort('pt', !pickSortOf('pt')); renderHits(); const again = modalHost ? modalHost.querySelector('[data-usd-act="pick-sort"]') : null; if (again) again.focus({ preventScroll: true }); }
			else if (act === 'clear-uma') { roster.umaId = ''; persistNow(); render(); }
			else if (act === 'clear-card') { changeCards(() => { roster.cardIds[Number(btn.getAttribute('data-index'))] = null; }); persistNow(); render(); }
			else if (act === 'take') {
				const id = btn.getAttribute('data-entry-id');
				// オススメサポの残りの枠: ①の編成には書かず、選んだIDを返すだけ
				if (picking && picking.external) {
					// 育成ウマ娘と同じキャラクターのカードは、残りの枠にも指定できない（追加せず、窓を開いたまま理由を知らせる）
					// 「本育成編成なし」のモード（roster.noPlan）では①（育成ウマ娘を含む）を使わないので、この制限を外す
					const umaWhy = isNoPlanRoster(roster) ? '' : umaCharaNoticeOf(id);
					if (umaWhy) { pickNotice = umaWhy; render(); renderHits(); return; }
					const cb = picking.external.onPick;
					picking = null;
					render();
					if (cb) cb(id);
					return;
				}
				if (picking && picking.kind === 'uma') {
					roster.umaId = id;
					syncFixedFields();
				} else if (picking && picking.kind === 'card') {
					// 同じキャラクターのカードは同時に入れられない（ゲームの規則）。追加せず、窓を開いたまま理由を知らせる
					const why = sameCharaNoticeOf(id, picking.index);
					if (why) { pickNotice = why; render(); renderHits(); return; }
					const at = picking.index;
					changeCards(() => { roster.cardIds[at] = id; });
				}
				picking = null;
				persistNow();
				render();
			}
			else if (act === 'name-edit') {
				// 保存済みの編成は今の名前から、「＋新規」は空から
				nameEdit = { value: selectedId ? (roster.name || '') : '', focusOnce: true };
				render();
			}
			else if (act === 'name-cancel') { nameEdit = null; render(); }
			else if (act === 'name-commit') { commitName(); }
			else if (act === 'name-reset') { askReset(); }
			else if (act === 'roster-reset') openRosterResetPopover(btn);
		}

		/**
		 * ①のリセット。帯の右端の「↺」で小窓を開く。「中身をすべて消す」が
		 * 消すのは、育成ウマ娘・サポートカード・イベントの選択・スキルのオン/オフ（ROSTER_RESET_KEYS）。**絞り込み（距離・脚質・バ場）・
		 * 勉強家／切れ者／覚醒Lv の押しボタン・セット名・②は触らない。** 実行したら右下の「元に戻す」で戻せる。
		 */
		function openRosterResetPopover(btn) {
			if (btn && btn.disabled) return;
			openPopover({ key: 'roster-reset:' + uidBase, title: '① 本育成編成をリセット', build: fillRosterReset, btn: btn, opener: btn, refocus: '[data-usd-act="roster-reset"]' });
		}
		function fillRosterReset(body) {
			// 戻す範囲を選ぶ。上から「取得しないスキルを戻す（X種）」（薄いピンク。押したらすぐ実行して閉じる）・
			// 「中身をすべて消す」（赤）・「やめる」。X が0のときも「取得しないスキルを戻す」は押せる見た目のまま、押すと理由を知らせる
			const x = computed().offList.length;
			const desc = infoEl('p', 'usd-info-desc usd-reset-desc', x > 0 ? '戻す範囲を選んでください。' : '取得しないスキルはありません。');
			desc.setAttribute('data-usd-el', 'roster-reset-desc');
			body.appendChild(desc);
			const col = infoEl('div', 'usd-reset-ops');
			col.setAttribute('data-usd-el', 'roster-reset-ops');
			const add = (cls, el, text, fn, keepOpen) => {
				const b = infoEl('button', 'uma-btn ' + cls, text);
				b.type = 'button';
				b.setAttribute('data-usd-el', el);
				b.addEventListener('click', () => { if (!keepOpen) closeSkillInfo(); fn(); });
				col.appendChild(b);
			};
			add('usd-reset-soft', 'roster-reset-off', '取得しないスキルを戻す（' + x + '種）', () => {
				if (x === 0) { toast('戻すスキルはありません'); return; }
				clearOffSkills();
			}, x === 0);
			add('usd-reset-danger', 'roster-reset-all', '本育成をリセット', runRosterResetContent);
			add('uma-btn--ghost', 'roster-reset-cancel', 'やめる', () => {});
			body.appendChild(col);
		}
		function runRosterResetContent() {
			if (!rosterResettable(roster)) return;
			const rid = roster.rosterId;
			const pickKeys = (r) => { const o = {}; ROSTER_RESET_KEYS.forEach(k => { if (r[k] !== undefined) o[k] = snapshot(r[k]); }); return o; };
			const prev = pickKeys(roster);
			pushUndo({
				scope: 'list',
				doneLabel: '本育成をリセットしました',
				undoneLabel: '本育成のリセットを取り消しました',
				// 見るのは「消す対象の項目」だけ（別の編成を開いているときは空＝戻せない扱い）
				available: () => roster.rosterId === rid,
				probe: () => roster.rosterId === rid ? probeOf(pickKeys(roster)) : '',
				apply: () => {
					if (roster.rosterId !== rid) return false;
					ROSTER_RESET_KEYS.forEach(k => { delete roster[k]; });
					Object.assign(roster, snapshot(prev));
					persistNow();
					render();
					return true;
				}
			});
			ROSTER_RESET_KEYS.forEach(k => { delete roster[k]; });
			roster.umaId = '';
			roster.cardIds = new Array(ROSTER_CARD_SLOTS).fill(null);
			persistNow();
			render();
		}

		/**
		 * 名前の ✓。保存済みなら名前を確定するだけ。
		 * 「＋新規」なら、いまの中身を新しい編成として保存し、そのタブを選ぶ。**「＋新規」の中身は空に戻さない**
		 * （空になるのは入力した名前だけ。中身を空にするかどうかは、利用者が「＋新規」の × で決める）。保存した編成は別の rosterId を持つ別物。
		 */
		function commitName() {
			const nameEl = q(container, 'name');
			const value = nameEl ? nameEl.value : (nameEdit ? nameEdit.value : '');
			if (selectedId) {
				roster.name = value;
				nameEdit = null;
				syncFixedFields();
				saveRoster(snapshot(roster));
				render();
				return;
			}
			if (!String(value || '').trim()) return;
			syncFixedFields();
			if (draftKey) { roster.name = ''; saveDraftRoster(draftKey, snapshot(roster)); }
			const saved = snapshot(roster);
			saved.rosterId = uid('roster');
			saved.name = value;
			if (saveRoster(saved)) {
				toast('編成を保存しました');
				loadSelected(saved.rosterId);
			}
		}
		container.addEventListener('click', onPanelClick);
		container.addEventListener('keydown', function (ev) {
			const el = ev.target;
			if (el && el.getAttribute && el.getAttribute('data-usd-act') === 'name') {
				// Enter＝確定、Esc＝取り消し（編集中の「＋新規」も同じ）
				if (ev.key === 'Enter') { ev.preventDefault(); commitName(); }
				else if (ev.key === 'Escape' && nameEdit) { ev.preventDefault(); ev.stopPropagation(); nameEdit = null; render(); }
				return;
			}
			if (ev.target && ev.target.closest && ev.target.closest('.uma-subtabs')) { tabStripKeydown(ev, (id) => { if (id || selectedId) loadSelected(id || ''); }); return; }
		});
		container.addEventListener('change', function (ev) {
			const el = ev.target;
			if (el && el.getAttribute && el.getAttribute('data-usd-act') === 'take-skill') {
				// 取得するかどうかの切り替え。押したチェックが画面の中で動かないようにする
				const anchor = captureAnchor(el);
				const id = el.getAttribute('data-skill-id');
				setSkillTaken(id, el.checked);
				render();
				restoreAnchor(anchor, [container, modalHost]);
				focusNoScroll(container.querySelector('input[data-usd-act="take-skill"][data-skill-id="' + id + '"]'));
				return;
			}
			if (el && el.getAttribute && el.getAttribute('data-usd-act') === 'filter') {
				// 絞り込み中の印などで上の行の高さが変わっても、押したセレクトが画面の中で動かないようにする
				const anchor = captureAnchor(el);
				gridScrollReset = true;
				setFilter(el.getAttribute('data-axis'), el.value || '');
				render();
				restoreAnchor(anchor, [container, modalHost]);
				focusNoScroll(container.querySelector('select[data-usd-act="filter"][data-axis="' + el.getAttribute('data-axis') + '"]'));
			}
		});

		function onPanelInput(ev) {
			const el = ev.target;
			const act = el.getAttribute && el.getAttribute('data-usd-act');
			if (act === 'find') {
				pickQuery = el.value;
				if (pickNotice) { pickNotice = ''; const nt = modalHost ? q(modalHost, 'pick-notice') : null; if (nt && nt.parentNode) nt.parentNode.removeChild(nt); }
				clearTimeout(findTimer);
				findTimer = setTimeout(function () { renderHits(); }, NAME_FIND_DEBOUNCE_MS);
			} else if (act === 'name') {
				// 確定するまで保存しない（✓ で反映、↩ で取り消し）。再描画せずに覚えるだけ（入力中に描き直すと文字が飛ぶ）
				if (nameEdit) nameEdit.value = el.value;
				// ✓ の押せる／押せない（「＋新規」は空のあいだ押せない）
				const commit = q(container, 'name-commit');
				if (commit) commit.disabled = !selectedId && !el.value.trim();
			}
		}
		container.addEventListener('input', onPanelInput);

		// 周回因子セット（②）へ、本育成のぶんを渡す（core の中で受け渡す）。
		// sureIds は絞り込みなしの●（②の「本育成編成」と必要Ptが使う）
		// 本育成サポカ外スキルの除外カードの受け口。付け外しはそのIDだけを触る。空になったら項目ごと消す（rosterHasContent は項目があれば中身ありと読む）。
		// 書き込みは persistNow（保存済み＝saveRoster／下書き＝saveDraftRoster／①が空のセット＝attachRosterToTemplate）に乗せる
		rosterOutsideSink = {
			getRoster: function () { return snapshot(roster); },
			setExcluded: function (cardId, excluded) {
				if (typeof cardId !== 'string' || !cardId) return false;
				const cur = Array.isArray(roster.outsideCardExcluded) ? roster.outsideCardExcluded.slice() : [];
				const i = cur.indexOf(cardId);
				if (excluded) {
					if (!findCard(cardId)) return false;
					if (i !== -1) return true;
					cur.push(cardId);
				} else {
					if (i === -1) return true;
					cur.splice(i, 1);
				}
				if (cur.length === 0) delete roster.outsideCardExcluded; else roster.outsideCardExcluded = cur;
				persistNow();
				return true;
			}
		};
		// スキルの除外。カードと同じ規則: 触ったときだけ書く・空になったら項目ごと消す・付け外しはそのIDだけ（古いIDは触らない）。書き込みは persistNow に乗せる
		rosterOutsideSink.setSkillExcluded = function (skillId, excluded) {
			if (typeof skillId !== 'string' || !skillId) return false;
			const cur = Array.isArray(roster.outsideSkillExcluded) ? roster.outsideSkillExcluded.slice() : [];
			const i = cur.indexOf(skillId);
			if (excluded) {
				if (!findSkill(skillId)) return false;
				if (i !== -1) return true;
				cur.push(skillId);
			} else {
				if (i === -1) return true;
				cur.splice(i, 1);
			}
			if (cur.length === 0) delete roster.outsideSkillExcluded; else roster.outsideSkillExcluded = cur;
			persistNow();
			return true;
		};
		/**
		 * レース条件。row はレースの一覧の行（その写し＝条件そのもの＋元の id を保存する）か null（「指定なし」＝項目ごと消す）。
		 * 同じ条件をもう一度選んだときは書かない。書いたら①を描き直す（距離・バ場の固定が変わるため。②の帯は①の描き直しの知らせで描き直る）。
		 */
		rosterOutsideSink.withUndo = withRosterUndoAll;
		/** setRace を「元に戻す」に積む形で行う。レースを選ぶと消える「本育成編成なし」も一緒に戻す */
		rosterOutsideSink.setRaceUndoable = function (row) {
			return withRosterUndo('レース', () => (roster.race === undefined && roster.noPlan === undefined ? undefined : { race: roster.race, noPlan: roster.noPlan }), (v) => {
				['race', 'noPlan'].forEach(k => { if (v && v[k] !== undefined) roster[k] = v[k]; else delete roster[k]; });
			}, () => rosterOutsideSink.setRace(row));
		};
		rosterOutsideSink.setRace = function (row) {
			if (row === null || row === undefined) {
				if (roster.race === undefined && roster.noPlan === undefined) return true;
				delete roster.race;
				delete roster.noPlan;
			} else {
				const n = normalizeRaceRow(row);
				if (!n) return false;
				if (roster.race !== undefined && JSON.stringify(roster.race) === JSON.stringify(n)) return true;
				roster.race = n;
				delete roster.noPlan;
			}
			persistNow();
			render();
			return true;
		};
		/** setNoPlan を「元に戻す」に積む形で行う（setRaceUndoable と同じ項目を戻す） */
		rosterOutsideSink.setNoPlanUndoable = function () {
			const K = ['race', 'noPlan', 'noPlanFactor'];   // noPlanFactor は、初めてこのモードにしたときに書き足す
			return withRosterUndo('レース', () => (K.every(k => roster[k] === undefined) ? undefined : { race: roster.race, noPlan: roster.noPlan, noPlanFactor: roster.noPlanFactor }), (v) => {
				K.forEach(k => { if (v && v[k] !== undefined) roster[k] = v[k]; else delete roster[k]; });
			}, () => rosterOutsideSink.setNoPlan());
		};
		/** 「レース指定なし／本育成編成なし」にする。①の中身は消さない。レースだけ外す（固定した距離・バ場を残さないため） */
		rosterOutsideSink.setNoPlan = function () {
			if (roster.noPlan === true && roster.race === undefined) return true;
			delete roster.race;
			// 初めてこのモードにしたとき、そのときの②のカードを写して始める
			if (!noPlanFactorStoreOf(roster)) roster.noPlanFactor = snapshot(noPlanFactorPick(roster.outsideOptions));
			roster.noPlan = true;
			persistNow();
			render();
			return true;
		};
		/**
		 * 脚質（①の絞り込みの脚質。脚質オススメの小窓から書く）。value は脚質のタグの値か ''（指定なし＝項目を消す）。①の「脚質」のセレクトを変えたときと同じ保存・描き直し
		 * （setFilter → render）。元に戻すには積まない（①の絞り込みと同じ）。知らない値は書かない・変わらない値は何もしない
		 */
		rosterOutsideSink.setStyle = function (value) {
			const v = typeof value === 'string' ? value : '';
			if (v && !styleAxisOptions().some(o => o.v === v)) return false;
			const now = roster.skillFilter && typeof roster.skillFilter === 'object' && typeof roster.skillFilter.style === 'string' ? roster.skillFilter.style : '';
			if (now === v) return true;
			setFilter('style', v);
			render();
			return true;
		};
		/**
		 * 絞り込み（距離・脚質・バ場）の1軸（②因子周回の選択欄から書く）。①のセレクトを変えたときと同じ保存・描き直し（setFilter → render）。
		 * 知らない軸・知らない値・レースで固定している軸は書かない（false）。変わらない値は何もしない
		 */
		rosterOutsideSink.setFilter = function (axisKey, value) {
			const axis = filterAxes().find(a => a.key === axisKey);
			const v = typeof value === 'string' ? value : '';
			if (!axis || (v && !pickableOptions(axis).some(o => o.v === v))) return false;
			if (raceLockedFilterOf(raceOfRoster(roster))[axisKey] !== undefined) return false;
			const now = roster.skillFilter && typeof roster.skillFilter === 'object' && typeof roster.skillFilter[axisKey] === 'string' ? roster.skillFilter[axisKey] : '';
			if (now === v) return true;
			gridScrollReset = true;
			setFilter(axisKey, v);
			render();
			return true;
		};
		/**
		 * ◎／○の切り替え（②因子周回の「◎を○に変えるモード」で、①に関わる○の行を押したとき）。①の circle-toggle と同じ保存・元に戻す・描き直し
		 * （setCircleKept → render。①の render が②へ知らせるので、②の名前・Pt も描き直る）。keep＝true で○のまま数える。
		 * ①の◎の候補（①の表で◎／○の切り替えが出る行）でない id は書かない（false）。変わらない値は何もしない（false）
		 */
		rosterOutsideSink.setCircleKept = function (skillId, keep) {
			if (typeof skillId !== 'string' || !skillId || !computed().circleCandidates.has(skillId)) return false;
			if (!setCircleKept(skillId, !!keep)) return false;
			render();
			return true;
		};
		/**
		 * 「種類」「除外」「枚数」と残りの枠の指定（roster.outsideOptions）。patch に入れた項目だけを置き換える
		 * （count: 1〜6／typeMin: { 種類の番号: 枚数 }／exclude: { 軸: [値…] }／pinned: [カードID…]）。既定と同じ（5枚・空・除外は初期値）なら、その項目を消し、全部消えたら項目ごと消す。
		 * 中身が変わらなければ書かない。①の表には効かないので、①は描き直さない。
		 */
		rosterOutsideSink.setOptions = function (patch) {
			if (!patch || typeof patch !== 'object') return false;
			const next = outsideStoredOptionsOf(roster);   // 端末に残した枚数は写さない。「本育成編成なし」のモードでは、②のカードの3項目は写しのものから始める
			if ('count' in patch) {
				if (OUTSIDE_COUNT_CHOICES.indexOf(patch.count) === -1) return false;
				if (patch.count === OUTSIDE_COUNT_DEFAULT) delete next.count; else next.count = patch.count;
			}
			if ('kinds' in patch) { if (patch.kinds === 5) delete next.kinds; else next.kinds = patch.kinds; }
			if ('friend' in patch) { if (patch.friend === 0) next.friend = 0; else delete next.friend; }
			if ('friendFree' in patch) { if (patch.friendFree) next.friendFree = true; else delete next.friendFree; }
			if ('friend' in patch || 'typeMin' in patch) outsideKeepTypes(patch);
			if ('typeMin' in patch) {
				const t = {};
				Object.keys(patch.typeMin || {}).forEach(k => { const n = patch.typeMin[k]; if (OUTSIDE_TYPE_ORDERS.indexOf(Number(k)) !== -1 && Number.isInteger(n) && n >= 1) t[String(Number(k))] = n; });
				if (Object.keys(t).length === 0) delete next.typeMin; else next.typeMin = t;
			}
			// 中団・後方を戻したか。既定（除外）なら項目を消す
			if ('positionIncluded' in patch) { if (patch.positionIncluded) next.positionIncluded = true; else delete next.positionIncluded; }
			// 「除外」。保存するのは低効果・デバフ・視野・持久力回復の4つだけ。**4つ以外の保存値（緑スキル・フェーズなど、以前の画面で選べたもの）は読まないが、書き換えも消しもしない**
			// （4つの値だけを差し替えて、残りはそのまま持つ）。4つが初期値と同じで、ほかに持つ値も無いなら項目を消す（保存値が無い＝初期値）。何も除外しないときは {} を書く（初期値と区別する）
			if ('exclude' in patch) {
				const ex = outsideExcludeOf(patch.exclude && typeof patch.exclude === 'object' ? patch.exclude : {});
				const stored = (next.exclude && typeof next.exclude === 'object' && !Array.isArray(next.exclude)) ? next.exclude : {};
				const merged = {};
				Object.keys(stored).forEach(k => { merged[k] = stored[k]; });
				const keepEff = Array.isArray(stored.effect) ? stored.effect.filter(v => OUTSIDE_EXCLUDE_EFFECTS.indexOf(v) === -1) : [];
				const eff = keepEff.concat(ex.effect || []);
				if (eff.length > 0) merged.effect = eff; else delete merged.effect;
				const keepX = Array.isArray(stored[OUTSIDE_EXCLUDE_EXTRA_KEY]) ? stored[OUTSIDE_EXCLUDE_EXTRA_KEY].filter(v => !OUTSIDE_EXCLUDE_EXTRAS.some(x => x.v === v)) : [];
				const xs = keepX.concat(ex[OUTSIDE_EXCLUDE_EXTRA_KEY] || []);
				if (xs.length > 0) merged[OUTSIDE_EXCLUDE_EXTRA_KEY] = xs; else delete merged[OUTSIDE_EXCLUDE_EXTRA_KEY];
				const onlyKnown = Object.keys(merged).every(k => (k === 'effect' && merged.effect.every(v => OUTSIDE_EXCLUDE_EFFECTS.indexOf(v) !== -1)) || (k === OUTSIDE_EXCLUDE_EXTRA_KEY && merged[k].every(v => OUTSIDE_EXCLUDE_EXTRAS.some(x => x.v === v))));
				if (onlyKnown && JSON.stringify(outsideExcludeOf(merged)) === JSON.stringify(outsideExcludeOf(OUTSIDE_EXCLUDE_DEFAULT))) delete next.exclude; else next.exclude = merged;
			}
			// 残りの枠に指定したカード（枠の順）。引けないID・重複は入れない。空なら項目を消す
			if ('pinned' in patch) {
				const p = [];
				(Array.isArray(patch.pinned) ? patch.pinned : []).forEach(id => { if (typeof id === 'string' && id && findCard(id) && p.indexOf(id) === -1) p.push(id); });
				if (p.length === 0) delete next.pinned; else next.pinned = p;
			}
			// オススメサポで「追加」を押したときの提案のカード（並びのまま。引けないID・重複は入れない）。空なら項目を消す。書くのは outsideAdd だけ
			if ('cards' in patch) {
				const c = outsideCardIdsOf(patch.cards);
				if (c.length === 0) delete next.cards; else next.cards = c;
			}
			// ピン止めしたスキル（押した順）。引けないID・重複は入れない。空なら項目を消す。書くのはピンのボタンだけ（押した時点）
			if ('skillPins' in patch) {
				const s = outsideSkillPinsOf(patch.skillPins);
				if (s.length === 0) delete next.skillPins; else next.skillPins = s;
			}
			// 「本育成編成なし」のモードでは、②のカードの3項目は写し（roster.noPlanFactor）へ、それ以外は outsideOptions へ。元の②のカードには触らない
			if (isNoPlanRoster(roster)) {
				const omit = (src) => { const x = Object.assign({}, src); NO_PLAN_FACTOR_KEYS.forEach(k => { delete x[k]; }); return x; };
				const cur = (roster.outsideOptions && typeof roster.outsideOptions === 'object') ? roster.outsideOptions : {};
				const nextFactor = noPlanFactorPick(next);
				const factorChanged = JSON.stringify(nextFactor) !== JSON.stringify(noPlanFactorPick(outsideOptionsRawOf(roster)));
				const restChanged = JSON.stringify(omit(next)) !== JSON.stringify(omit(cur));
				if (!factorChanged && !restChanged) return true;
				if (factorChanged) roster.noPlanFactor = nextFactor;
				if (restChanged) {
					const rest = Object.assign(noPlanFactorPick(cur), omit(next));
					if (Object.keys(rest).length === 0) delete roster.outsideOptions; else roster.outsideOptions = rest;
				}
				persistNow();
				return true;
			}
			const before = roster.outsideOptions === undefined ? undefined : JSON.stringify(roster.outsideOptions);
			const empty = Object.keys(next).length === 0;
			if (empty ? before === undefined : before === JSON.stringify(next)) return true;
			if (empty) delete roster.outsideOptions; else roster.outsideOptions = next;
			persistNow();
			return true;
		};
		/**
		 * オススメサポの残りの枠のカードを選ぶ。①のカード選択の小窓と同じ部品を、オススメサポの小窓の上に出す。
		 * o.used … 指定済みのカードID（「この編成に入っています」）／o.charas … 同じキャラクターを選べないキャラクター名／o.onPick(cardId) … 選んだとき。
		 * ①の編成には書かない（選んだIDを返すだけ）。
		 * ②のカードのパネルから: o.members … true なら同じキャラクターの判定をグループのメンバー全員で見る（①の判定と同じ）。
		 */
		rosterOutsideSink.pickCard = function (o) {
			const x = o || {};
			picking = { kind: 'card', index: -1, external: { used: (x.used || []).slice(), charas: (x.charas || []).slice(), onPick: typeof x.onPick === 'function' ? x.onPick : null,
				members: !!x.members } };
			pickQuery = ''; pickType = '';
			pickFocusOnce = openedByMouse();
			render(); renderHits();
			return true;
		};
		// 「すべて戻す」: いま引ける（有効な）カードとスキルの除外だけを外す。引けない古いIDは書き換えない（残す）
		rosterOutsideSink.clearExcluded = function () {
			let changed = false;
			if (Array.isArray(roster.outsideCardExcluded)) {
				const keep = roster.outsideCardExcluded.filter(id => !(typeof id === 'string' && id && findCard(id)));
				if (keep.length !== roster.outsideCardExcluded.length) { changed = true; if (keep.length === 0) delete roster.outsideCardExcluded; else roster.outsideCardExcluded = keep; }
			}
			if (Array.isArray(roster.outsideSkillExcluded)) {
				const keep = roster.outsideSkillExcluded.filter(id => !(typeof id === 'string' && id && findSkill(id)));
				if (keep.length !== roster.outsideSkillExcluded.length) { changed = true; if (keep.length === 0) delete roster.outsideSkillExcluded; else roster.outsideSkillExcluded = keep; }
			}
			if (changed) persistNow();
			return true;
		};
		rosterPtSource = {
			getInputs: function () {
				const res = computed();
				const status = ptDataStatus();
				return { status: status, sources: res.visibleSources, enabledIds: [], sureIds: res.takenIds.slice(), offIds: res.offList.slice(),
					settings: status === 'ok' ? resolveRosterPtSettings(roster, skillPtData.rules) : null };
			}
		};
		if (setBased) {
			// ②で選んでいるセットに合わせる。②が先に作られていれば、いま選んでいるセットを開く
			setHub.listeners.push(function (tid) { if (!container.isConnected) return; loadForSet(tid); });
			if (setHub.inited && setHub.templateId) loadForSet(setHub.templateId); else render();
		} else render();
		// スキルPt の元データがまだ読まれていなければ、読み終わったあとで描き直す（読めなくても描き直す＝知らせを出す）
		if (!skillPtData.meta.loaded) loadSkillPtData(false).then(function () { render(); });
		// 進化の対応（skill-evolutions.json）。編成パネルを作るときにだけ読み、読み終わったら描き直す（読めなければ進化の行が無いのと同じ）。効果の段階は必要になったときだけ（evoPlanOf）
		// 呼ぶ側が先に読み終えていれば（special の起動）、描き直さない（いまの render がもう読んだ結果で描いている）
		if (!(evolutionState.status === 'ok' && evolutionState.settled)) loadSkillEvolutions(false).then(function () { render(); });
		// 進化先が使える条件は説明文の＜…＞から読むので、説明文も一緒に読む（進化の決定は両方が揃ってから。失敗したら次に開いたときにもう一度試す）
		if (skillDescState.status !== 'ok') loadSkillDescriptions().then(function () { render(); });
		// シナリオの固定イベント。編成パネルを作るときにだけ読む。読み終わったら描き直す（読めなければ列を出さない）
		if (scenarioEventState.status === 'idle' || scenarioEventState.status === 'failed') loadScenarioEvents(false).then(function () { render(); });
		return {
			render: render,
			getRoster: function () { return snapshot(roster); },
			getSkillIds: function () { return computed().skillIds.slice(); },
			// 別の画面（js/pc/）から呼ぶ操作。①の画面で押したときと同じ保存・元に戻す・描き直しを通る（保存データの書き手をこの部品だけにするため）
			ops: {
				// opts.undo が真なら「元に戻す」に積む（今の画面は積まない）。結果・入手の段階・◎は、今の画面と同じくいつも積む
				setFilter: function (axisKey, value, opts) {
					const run = () => { gridScrollReset = true; setFilter(axisKey, value || ''); render(); };
					if (!opts || !opts.undo) { run(); return; }
					withRosterUndo('絞り込み', () => (roster.skillFilter || {})[axisKey] || undefined, (v) => {
						const cur = Object.assign({}, roster.skillFilter);
						if (v) cur[axisKey] = v; else delete cur[axisKey];
						if (Object.keys(cur).length === 0) delete roster.skillFilter; else roster.skillFilter = cur;
						gridScrollReset = true;
					}, run);
				},
				setSkillTaken: function (skillId, taken, opts) { withRosterUndoAll(opts, 'スキルの選択', () => { setSkillTaken(skillId, !!taken); render(); }); },
				clearOffSkills: function (opts) { withRosterUndoAll(opts, 'スキルの選択', clearOffSkills); },
				/** map は { 進化元の id: 進化先の id か 'none' }（変えるものだけ）。選べない進化先・シナリオの進化の3つ目は書かない（false） */
				evoSetChoices: function (map, opts) {
					const next = evoWritable(map);
					if (!next) return false;
					withRosterUndoAll(opts, '進化', () => evoSetChoices(next));
					return true;
				},
				/**
				 * 進化の画面に出す中身。データがまだ無ければ null。
				 * { picked, max, alert: 確認が必要か, condition: 「レース: …」の文,
				 *   a: [{ baseId, choice, targets: [{ id, on, off, line, desc, marks, missing }] }],
				 *   b: { picked, limit, entries: [{ baseId, id: 進化先, on, off, reason: 選べない理由の文, line, desc }] } }
				 * off は選べない。marks は、条件が合わないときだけ、合わない語の位置（{ lineRanges, descRanges, appended }）。missing は、要るのに取っていないスキルの id
				 */
				evoView: function () {
					if (!evolutionReady() || !evoPlan) return null;
					const list = evoBEntries(), full = list.filter(e => e.choice !== 'none').length;
					return {
						picked: evoPlan.count.a + evoPlan.count.b, max: evoMaxCount(), alert: !!evoPlan.b.alert, condition: evoConditionLine(),
						a: evoAEntries().map(e => ({ baseId: e.baseId, choice: e.choice, targets: e.targets.map(t => {
							const m = t.fit === 'no' ? evolutionNgMarksOf(t.id, resolvedFilter(), raceOfRoster(roster)) : null;
							return { id: t.id, on: e.choice === t.id, off: evoTargetOff(t), line: m ? m.line : evoConditionText(t.id), desc: m ? m.desc : evoDescText(t.id),
								marks: m ? { lineRanges: m.lineRanges, descRanges: m.descRanges, appended: m.appended } : null, missing: (t.missing || []).slice() };
						}) })),
						b: { picked: full, limit: EVO_B_LIMIT, entries: list.map(e => {
							const on = e.choice !== 'none', id = on ? e.choice : evoBTargetOf(e).id, off = !on && full >= EVO_B_LIMIT;
							return { baseId: e.baseId, id: id, on: on, off: off, reason: off ? EVO_B_FULL_REASON : '', line: evoConditionText(id), desc: evoDescText(id) };
						}) }
					};
				},
				/** シナリオの進化の候補を見せたときに呼ぶ（evoView の alert が消える）。書いたら true。「元に戻す」には積まない */
				markEvoSeen: function () { const done = !!evoPlan && evoMarkBSeen(); if (done) render(); return done; },
				/** 育成ウマ娘のイベントを見せたときに呼ぶ（条件つきのイベントの「未確認」が消える）。書いたら true。「元に戻す」には積まない */
				markAcquireSeen: function () { const done = markAcquireSeen(); if (done) render(); return done; },
				/** その列（育成ウマ娘・サポカ・シナリオ）のイベントの数。{ hasEvents, unsel: 未選択と未確認, picked: 結果を替えた数, acquired: 入手の段階を選んだ数 }。無い列は null */
				memberInfo: function (memberKey) { const r = computed(), m = r.members.find(x => x.key === memberKey); return m ? memberColInfoOf(r, m) : null; },
				/**
				 * 選択肢しだいで得られるスキル（まだ得ていないもの）。[{ skillId, pt, base, hintLevel, from: [{ memberKey, eventKey, title: イベントの見出し, labels: [選択肢] }] }]
				 * pt は、そのイベントで選んだとしたときの参考値（未収録・Pt のデータが無いときは null。base が 0 なら Pt 不要）
				 */
				unsureSkills: function () {
					const res = computed(), view = computePtView(res);
					const all = (res.events || []).concat(res.resultEvents || [], res.acquireEvents || []);
					return res.visibleItems.filter(x => !x.sure).map(it => {
						const x = view ? ptReferenceOf(view, it.skillId) : null, from = [];
						res.sources.forEach(s => {
							if (s.skillId !== it.skillId || from.some(f => f.memberKey === s.memberKey && f.eventKey === s.eventKey)) return;
							const e = all.find(v => v.eventKey === s.eventKey && v.memberKey === s.memberKey) || all.find(v => v.eventKey === s.eventKey);
							const gives = (e && e.choices || []).filter(c => (c.skills || []).some(k => k.skillId === it.skillId));
							from.push({ memberKey: s.memberKey, eventKey: s.eventKey, title: e ? eventTitle(e) : '', labels: gives.map(c => c.label || '選択肢' + (c.index + 1)) });
						});
						return { skillId: it.skillId, pt: x && x.base !== null ? x.pt : null, base: x ? x.base : null, hintLevel: x ? x.hintLevel : null, from: from };
					});
				},
				/** ①の合計の内訳（今の画面の合計を押した小窓と同じ文）。{ lines: [文], unknownLevelSkillIds: ヒントLvが不明で Lv0 として数えたもの }。Pt のデータが無ければ null */
				ptBreakdown: function () {
					const list = summaryInfoLines(), view = list && computePtView(computed());
					return view ? { lines: list.map(x => x.text), unknownLevelSkillIds: view.pt.unknownLevelSkillIds.slice() } : null;
				},
				setPtSetting: function (key, value, opts) { withRosterUndoAll(opts, 'Ptの設定', () => { setPtSetting(key, value); render(); }); },
				/** ◎の候補でない id・変わらない値は書かない（false） */
				setCircleKept: function (skillId, keep) { return rosterOutsideSink.setCircleKept(skillId, keep); },
				setResultPick: function (eventKey, pos) { const done = setResultPick(eventKey, pos); render(); return done; },
				/** stage は段階の番号。null で解除 */
				setAcquirePick: function (eventKey, stage) { const done = setAcquirePick(eventKey, stage); render(); return done; },
				/** index は選択肢の番号。null で未選択に戻す */
				setEventChoice: function (eventKey, index, opts) {
					withRosterUndoAll(opts, 'イベントの選択', () => toggleEventChoice(eventKey, index, index, (computed().events || []).find(e => e.eventKey === eventKey)));
				},
				/** umaId は ''（外す）も可。引けない id は書かない（false） */
				setUma: function (umaId, opts) {
					if (umaId && !findUma(umaId)) return false;
					withRosterUndoAll(opts, '育成ウマ娘', () => { roster.umaId = umaId || ''; persistNow(); render(); });
					return true;
				},
				/**
				 * ①の「オススメの組」の順位表。1位から順に計算し、1組終わるたびに onUpdate({ ranks, done }) を呼ぶ（計算は今の小窓と同じ関数）。
				 * sort は 'kinds'（種類数順）か 'pt'（Pt順）。返り値は { cancel(), finished }。cancel() のあとは onUpdate を呼ばない
				 */
				rankSets: function (o) {
					const a = o || {};
					let on = true;
					const now = snapshot(roster);
					const finished = (skillPtDataStatus() === 'ok' ? Promise.resolve() : loadSkillPtData()).then(() => outsideRankRun(rosterPickArgs(now, a.sort), null, () => on, (ranks, done) => {
						if (typeof a.onUpdate === 'function') a.onUpdate({ ranks: ranks.map((r, i) => outsideRankEntry(r, i, rosterPickPtNumber(r, now))), done: done });
					}));
					return { cancel: function () { on = false; }, finished: finished };
				},
				/** 選んだ順位の組を、イベントの選択肢ごと①に入れる。entry は rankSets の ranks の1つ。いつも「元に戻す」に1回で積む。入れられなければ false */
				applySet: function (entry) {
					const r = entry && entry.result;
					if (!r || !r.ok || !Array.isArray(r.cards) || r.cards.length === 0) return false;
					applyRosterPick(r);
					return true;
				},
				/**
				 * オススメサポ（本育成。js/main-recommend.js）の「この組を入れる」。plan は { cardIds, eventChoices, offSkillIds }（どれも入れたあとの中身の全部）。
				 * 「元に戻す」1回で3つとも前に戻る。返り値は ''（入れた）か、入れられない理由の文
				 */
				applyMainSet: function (plan) {
					const ids = plan && Array.isArray(plan.cardIds) ? plan.cardIds.slice(0, ROSTER_CARD_SLOTS) : [];
					if (ids.length === 0 || ids.some(id => !findCard(id))) return 'カードを読み込めません';
					const KEYS = ['cardIds', 'eventChoices', 'offSkillIds'];
					const rid = roster.rosterId;
					const take = () => KEYS.map(k => (roster[k] === undefined ? undefined : snapshot(roster[k])));
					const put = (values) => {
						const write = (k, v) => { if (v === undefined || (k !== 'cardIds' && Object.keys(v).length === 0)) delete roster[k]; else roster[k] = snapshot(v); };
						changeCards(() => write('cardIds', values[0]));
						write('eventChoices', values[1]);
						write('offSkillIds', values[2]);
						persistNow(); render();
					};
					const probe = () => roster.rosterId === rid ? probeOf(take().map(v => (v === undefined ? [] : [v]))) : '';
					const prev = take(), baseline = probe();
					while (ids.length < ROSTER_CARD_SLOTS) ids.push(null);
					put([ids, plan.eventChoices || {}, plan.offSkillIds || []]);
					pushUndo({
						scope: 'list',
						baseline: baseline,
						doneLabel: 'サポカの組を入れました',
						undoneLabel: 'サポカを前の組に戻しました',
						available: () => roster.rosterId === rid,
						probe: probe,
						apply: () => {
							if (roster.rosterId !== rid) return false;
							put(prev);
							return true;
						}
					});
					return '';
				},
				/**
				 * サポカ6枚を cardIds（null は空き）に入れ替える。返り値は ''（入れた）か、入れられない理由の文。
				 * 理由があるときは何も書かない（同じキャラクターは同時に入れられない。①の小窓と同じ決まり）
				 */
				changeCards: function (cardIds, opts) {
					const next = (Array.isArray(cardIds) ? cardIds : []).slice(0, ROSTER_CARD_SLOTS).map(id => id || null);
					while (next.length < ROSTER_CARD_SLOTS) next.push(null);
					const had = roster.cardIds;
					// もとから入っているカードどうしは調べ直さない（引けなくなった古い id も、そのまま残せるように）
					const added = next.filter(id => id && had.indexOf(id) === -1);
					if (added.some(id => !findCard(id))) return 'カードを読み込めません';
					if (next.some((id, i) => id && next.indexOf(id) !== i)) return 'すでに入っています';
					let why = '';
					roster.cardIds = next;
					try { added.some(id => { why = sameCharaNoticeOf(id, next.indexOf(id)); return !!why; }); } finally { roster.cardIds = had; }
					if (why) return why;
					withRosterUndoAll(opts, 'サポカ', () => { changeCards(() => { roster.cardIds = next; }); persistNow(); render(); });
					return '';
				},
				/** ①の中身（育成ウマ娘・サポカ・イベントの選択・スキルのオン/オフ）を空にする。絞り込みとセット名は残る。「元に戻す」に積む */
				resetContent: runRosterResetContent
			}
		};
	}

	/* ============================================================
	 * テンプレート管理UI（一覧・作成・編集・削除）
	 *
	 * 呼び出し元は「空のコンテナ要素」を1つ渡すだけでよい。中身の描画・
	 * イベント処理はすべてこのモジュールが持つため、uma-skill-deck.html と
	 * special.html で同じ挙動・同じ見た目になる。
	 * ============================================================ */

	/**
	 * options（主なもの。ここに無いものは、関数の先頭で読む所に説明がある）:
	 *   draftScopeKey     … 文字列を渡すと「ドラフト」（保存しない一時的な対象スキルセット）を
	 *                       一覧の先頭に出し、その内容を localStorage に永続化する。
	 *                       省略するとテンプレートだけを扱う（uma-skill-deck.html はこちら）。
	 *   onSelectionChange … 選択が変わったとき fn(selection|null)。selection は getSelection() と同じ形。
	 *   onChange          … テンプレート/ドラフトが変化したとき fn()
	 *   onViewChange      … 描画のたびに fn('list')（一覧と編集は1画面なので、いつも 'list'）
	 *   screenshotEntry   … { label, onClick } を渡すと、編集画面の入口の並び（「テキストで検索」と
	 *                       「リストを貼り付けて追加」の間）に「スクショで追加」を出す。
	 *                       押したときの処理は呼び出し元（special.html。撮影ガイドを開く）が持つ。
	 *                       省略すると出ない（uma-skill-deck.html はこちら）。
	 *
	 * 呼び出し元がテンプレートIDやドラフトの区別を意識しなくて済むよう、
	 * 選択結果は getSelection() が返す { kind, id, name, skillIds } に統一している。
	 */
	function createTemplateManager(container, options) {
		injectStyles();
		const opts = options || {};
		const draftScopeKey = opts.draftScopeKey || null;
		// このセットの呼び名（DEFAULT_SET_LABEL の説明を読むこと）。Deck 単体ページは既定の
		// 「スキルセット」、special の②は「因子セット」。**呼び名を出すところは必ずこれを通す。**
		const setLabel = opts.setLabel || DEFAULT_SET_LABEL;
		// A（スキルセット）を「同じ層に並ぶ選択肢の1つ」として見せるか。**B・C が並ぶ画面（special の②）だけ真。**
		// 真のときは (1) A に見出し「スキルセット」を出し (2) それを枠の左上に接する出っ張りにして
		// (3) A の中身を枠で囲う。Deck 単体ページは A しか無く、入れ物も「スキルセット」なので、
		// 出すと「スキルセット（0／10件）」の下にもう一度「スキルセット」が出て二重に見える。
		const sectionGrouping = !!opts.sectionGrouping;
		/**
		 * **A（スキルセット）と並べる、ON/OFF だけの節**。中身は呼び出し元が渡す（`opts.screenshotEntry` と同じ手口）。
		 * **core は「何を ON にしているのか」を知らない。**
		 *
		 *   { key, label, names }
		 *     key   … 保存データの鍵。**保存済みのセットが指し続けるので後から変えない。**
		 *     label … 節の呼び名（例「シナリオ因子」）
		 *     names … 「?」で開く一覧に並べる名前の配列。配列か、開くたびに呼ぶ関数。
		 *             **画面にもここにも名前を書かない**ので、呼び出し元がデータから作って渡す
		 *
		 * 渡さなければ節は1つも出ない（Deck 単体ページ・card-event-input.html）。
		 */
		const extraScopes = (Array.isArray(opts.extraScopes) ? opts.extraScopes : []).filter(s => s && s.key);
		// 並びの行（A の見出し＋ B・C）を出すか。**どちらか一方でもあれば出す** ――
		// extraScopes だけ渡して sectionGrouping を渡さなかったときに、節が黙って消えないようにする。
		const grouped = sectionGrouping || extraScopes.length > 0;
		// special だけ真。真のときは、選んでいる因子周回とその本育成編成（①）を1つの「セット」として扱う
		// （①は setHub で選択に従う。②に「本育成編成」の小窓は無く、相手は常に同じセットの①）。Deck 単体ページは渡さない
		const setBased = grouped && !!opts.setMode;
		// 共通の見出しの帯の置き場（中身は renderSetBar()）
		const setBarEl = setBased && opts.setBar && opts.setBar.nodeType === 1 ? opts.setBar : null;
		// レース条件のボタンを帯の外（ページのタイトルの行）に描くときの置き場。無ければ帯の中
		const raceSlotEl = setBarEl && opts.raceSlot && opts.raceSlot.nodeType === 1 ? opts.raceSlot : null;
		// 編成セットの小窓の入力の囲み（{ mode: 'save'|'rename', value }。開いていなければ null。保存しない）
		let setListEdit = null;
		// シナリオ因子／遺伝子のチェックの置き場（③の先頭の1行）
		const scopesBarEl = setBased && opts.scopesBar && opts.scopesBar.nodeType === 1 ? opts.scopesBar : null;
		const scopesHostEl = () => q(container, 'extra-scopes') || (scopesBarEl ? q(scopesBarEl, 'extra-scopes') : null);
		// 「?」で一覧を開いている節。保存しない（開き直すと閉じている）
		let scopeHelpKey = null;

		// 選択中のID。null／DRAFT_SELECTION_ID＝「＋ 新規」（ドラフト＝未保存）、それ以外はテンプレートID。
		// **編集対象＝タブで選んでいるもの**。選んだものをその場で編集する。
		let selectedId = null;
		// ドラフト（「＋ 新規」の中身）。draftScopeKey があれば localStorage に残す（userData の外）。
		// 無ければメモリだけで持つ（ページを離れると消える）。
		let draftScope = draftScopeKey ? loadDraftScope(draftScopeKey) : { skillIds: [], name: '', updatedAt: '' };
		// 前回の続きがある場合は、そのまま使えるよう最初から選択しておく。
		if (draftScope.skillIds.length > 0) selectedId = DRAFT_SELECTION_ID;
		// 直前まで開いていたセット（special の②だけ）。F5 などで読み込み直したときに、そのセットを開く。
		// 書き出しの対象外（umaSkillDeck:userData の外。「前回のタブ」と同じ扱い）。削除された・見つからないときは「＋新規」
		const lastSetKey = setBased && draftScopeKey ? STORAGE_KEY_LAST_SET_PREFIX + draftScopeKey : null;
		if (lastSetKey) {
			let saved = null;
			try { saved = global.localStorage.getItem(lastSetKey); } catch (e) { saved = null; }
			if (saved && ensureUserData().templates.some(t => t.templateId === saved)) selectedId = saved;
		}
		/** いま開いているセットを覚える（変わったときだけ書く。「＋新規」のときは消す） */
		function rememberLastSet() {
			if (!lastSetKey) return;
			const id = currentTemplateId() || '';
			try {
				const cur = global.localStorage.getItem(lastSetKey) || '';
				if (cur === id) return;
				if (id) global.localStorage.setItem(lastSetKey, id); else global.localStorage.removeItem(lastSetKey);
			} catch (e) { /* 覚えられなくても動きは変えない */ }
		}
		// 別のタブの変更を取り込んだとき: 下書きも読み直し、変わっていれば描き直す（開いているセットはタブごとのまま）
		savedListeners.push(function (userChanged) {
			if (!container.isConnected) return;
			const next = draftScopeKey ? loadDraftScope(draftScopeKey) : draftScope;
			if (!userChanged && sameValue(next, draftScope)) return;
			draftScope = next;
			if (!selectedId && draftScope.skillIds.length > 0) selectedId = DRAFT_SELECTION_ID;
			render();
			fireSelection();
		});
		// いま開いている分類のタブ。既定は「優先」（tiers に無い id が入る分類）
		let currentTier = TIER_DEFAULT;
		// モード: null（両方 OFF）／'reclass'（再分類）／'delete'（削除）。保存しない（開き直すと OFF）
		let mode = null;
		// 「理論値」の「?」の説明を開いているか（保存しない）
		let ptNeedHelpOpen = false;
		// ②の「削除」の状態（PALETTE_DELETE＝削除／null＝何も選んでいない）。保存しない。
		const PALETTE_DELETE = 'delete';
		let paletteSel = null;
		// 「◎を○に変えるモード」（入口の◎のボタン）。画面の中だけの状態で保存しない（①の並べ替えと同じ）
		let factorCircleMode = false;
		// ②の表示（'cards'＝カード一覧／'table'＝星取表／'group'＝分類）と、星取表の列の漏斗（①の列のキー。null＝並べ替えなし）。
		// 画面の中だけの状態で保存しない（リロードでカード一覧に戻る）。切り替えのボタンを押すたびに FACTOR_VIEWS の順に回る
		let factorView = 'cards';
		let factorTableSort = null;
		// 列のソートをしているカードの ID（カードを変えて列の並びが変わっても、同じカードの列に付け替える。描いたときに覚える）
		let factorTableSortCardId = null;
		// 星取表の種類の並べ替え（'heal'・'passive'・'debuff'。null＝なし。保存しない）。◎は factorCircleMode と同じ状態（◎を選ぶ＝モードの入り）。
		// 星取表の列見出しのメニューの並べ替え（factorTableSort）・種類の並べ替え・◎は、有効なのは全部で1つだけ（setFactorSort で切り替える）
		let factorToneSort = null;
		function factorToneActive() { return factorCircleMode ? 'circle' : factorToneSort; }
		/** 並べ替えを1つに切り替える。kind＝'tone'（key＝種類。'circle' は◎のモード）／'col'（key＝列）／null（並べ替えない） */
		function setFactorSort(kind, key) {
			factorTableSort = kind === 'col' ? key : null;
			factorTableSortCardId = null;
			factorCircleMode = kind === 'tone' && key === 'circle';
			factorToneSort = kind === 'tone' && key !== 'circle' ? key : null;
		}
		// tabNoun は、名前つきのタブ（special の②だけ）の確認・ボタンの呼び名（special は「因子周回」。無ければ setLabel）
		const tabNoun = opts.tabNoun || setLabel;
		let nameEdit = null;       // 選んでいるタブの名前を編集中なら { value }（確定するまで保存しない）
		let limitNotice = false;   // 「…は10件までです」の知らせを出しているか（次の操作で消える）

		container.innerHTML = '' +
			'<div class="usd-tm">' +
				// 見出しと帯のタブ（保存したスキルセットを選ぶ。先頭は「＋ 新規」＝ドラフト）
				'<div class="uma-subtabs-row" data-usd-el="head"></div>' +
				// 名前と 保存・リセット・複製・セットを削除（編成パネルと同じ並び）。リセットは「足す入口」の並びでなく、セットそのものを扱うここに置く。
				// 「セットを削除」は、下段の「削除」（追加済みスキルを消すモード）と読み分けられるように呼び分けている。
				// special の②（grouped）では、名前・保存・リセット・削除はタブの ✎ ✓ ↩ × が持ち（①本育成編成と同じ部品）、
				// ここには「複製」だけを出す（保存済みの因子周回を選んだときだけ）。
				(grouped ? '' :
				'<div class="usd-roster-row usd-tm-name-row">' +
					'<input type="text" class="usd-input uma-input usd-name-input" data-usd-el="name-input" placeholder="' + esc('新しい' + setLabel + 'の名前') + '"/>' +
					'<button type="button" class="uma-btn uma-btn--primary" data-usd-act="template-save">保存</button>' +
					// **押せるときだけ赤く名乗る**。取り消しの効く操作だが、保存の隣に居るので、他と同じ見た目だと押し間違える。
					// 消すものが1つも無いときは disabled で薄くなる（renderResetBtn）。
					'<button type="button" class="uma-btn uma-btn--danger" data-usd-act="editor-clear-skills" data-usd-el="clear-skills">' +
						'<i data-lucide="minus" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> リセット' +
					'</button>' +
					'<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="template-duplicate" data-usd-el="dup-btn">複製</button>' +
					'<button type="button" class="uma-btn uma-btn--ghost" data-usd-act="template-delete" data-usd-el="del-btn">セットを削除</button>' +
				'</div>') +
				// ここから下が **A（スキルセット）** のひとまとまり。B（シナリオ因子）・C（遺伝子）は A と同じ行に並べる
				// （スキルの一覧の下に置くと、セットを切り替えたときにチェックの変化が見えない）。
				// 見出しの呼び名は setLabel を通さない ―― A は special でも「スキルセット」のままで、
				// 入れ物（因子セット）の呼び名とは別（DEFAULT_SET_LABEL の説明を読むこと）。
				// 枠と出っ張りの見た目は css/common.css の .uma-section--framed / .uma-section-row。
				'<div data-usd-el="section-a" class="uma-section' + (grouped ? ' uma-section--framed' : '') + '">' +
					// 並びの行（A の見出し＋ B・C）。**3つとも無い画面では行ごと出さない**
					// ―― 出すと .uma-section の gap のぶんだけ Deck 単体ページの見た目が動く。
					(grouped ?
						'<div class="uma-section-row">' +
							(sectionGrouping ? '<p class="uma-section-head">スキルセット</p>' : '') +
							// B・C …（opts.extraScopes。無ければ空のまま）。中身は renderExtraScopes() が描く
							'<div data-usd-el="extra-scopes" class="usd-tm-scopes"></div>' +
							// 必要スキルPt の合計（special の②だけ。中身は renderPtNeed()）。広い幅だけここに出す（狭い幅は見出しの行の右端）
							'<div class="usd-ptsum-slot" data-usd-el="pt-total-row"></div>' +
						'</div>'
					: '') +
					'<div class="uma-section-body">' +
					// 入口の並び。**常に見えている。** 開閉できるようにしない（初めて開いた人に「足す手段が見えない画面」を作り得る）。
					'<div class="usd-entry-row">' +
						// 「オススメサポ」（本育成サポカ外スキル。special の②だけ）。入口列の先頭
						(setBased ? '<button type="button" class="uma-btn usd-outside-entry" data-usd-act="outside-open" data-usd-el="outside-open" aria-haspopup="dialog">' +
							'<i data-lucide="sparkles" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> オススメサポ</button>' : '') +
							// 「脚質オススメ」（special の②だけ）。オススメサポと同じクラス（usd-outside-entry）で同じ見た目
							(setBased ? '<button type="button" class="uma-btn usd-outside-entry" data-usd-act="style-open" data-usd-el="style-open" aria-haspopup="dialog">' +
								'<i data-lucide="flag" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> 脚質オススメ</button>' : '') +
						// 4つの入口（条件で検索・緑スキル・テキストで検索・スクショで追加）。special の②（setBased）では行に置かず、虫眼鏡の小窓に並べる
						(setBased ? '' : entryPickHtml()) +
					'</div>' +       // .usd-entry-row
					// 「本育成編成」（special の②だけ。中身は renderRosterLink()）
					'<div class="usd-roster-link" data-usd-el="roster-link" hidden></div>' +
					'<div class="usd-tier-row" data-usd-el="tier-row"></div>' +
					// 周回因子セットの必要スキルPt（special の②だけ。中身は renderPtNeed()）
					'<div class="usd-ptneed" data-usd-el="pt-need" hidden></div>' +
					'<div class="usd-mode-row">' +
						'<p class="text-xs text-slate-500">追加済みスキル（<span data-usd-el="selected-count">0</span>種）</p>' +
						// 「再分類」「削除」のモード。既定は両方 OFF＝パネルに操作が出ない（ゲームと同じ見え方）
						'<button type="button" class="usd-mode-btn" data-usd-act="mode-reclass" data-usd-el="mode-reclass" aria-pressed="false">再分類</button>' +
						'<button type="button" class="usd-mode-btn" data-usd-act="mode-delete" data-usd-el="mode-delete" aria-pressed="false">削除</button>' +
					'</div>' +
					'<div data-usd-el="selected-list" class="usd-panels"></div>' +
					'</div>' +
				'</div>' +
			'</div>';

		/** 入口のボタン（Deck 単体ページは入口の行に、special の②は虫眼鏡の小窓に出す）。緑スキルの件数のバッジは描いたあとに入れる。
		 *  並び: 条件で検索 → 緑スキル → テキストで検索 → スクショで追加（special だけ） → リストを貼り付けて追加 */
		function entryPickHtml() {
			return '' +
				'<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="editor-pick">' +
					'<i data-lucide="filter" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> 条件で検索' +
				'</button>' +
				// パッシブは「条件で検索」の母集団に入らないので、条件の隣に「緑スキル」の入口を置く。
				// **色で名乗るのは草の芽のアイコン1つだけ。** 面・枠・文字まで緑で塗ると、膨張色で他のボタンより大きく見える。
				// 件数は**タブと同じ数字バッジ**（`.usd-entry-count`）にする（文字で書くとボタンが横に広がり、入口が1段に収まらない）。
				// **0種のときは出さない**（数える意味が無い）。
				'<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="editor-pick-passive">' +
					'<i data-lucide="sprout" class="w-3.5 h-3.5 usd-green-icon" style="display:inline;vertical-align:-2px;"></i> 緑スキル' +
					'<span class="usd-entry-count" data-usd-el="passive-added" hidden></span>' +
				'</button>' +
				// テキストで検索（スキル名の一部を打って探す）
				'<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="editor-pick-search">' +
					'<i data-lucide="search" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> テキストで検索' +
				'</button>' +
				// スクショから読み取る入口は、呼び出し元が opts.screenshotEntry を渡したときだけ出す（special.html だけ）。
				// 隣に「?」（撮影ガイド）は置かない: 入口を押せば必ずガイドが出る。
				(opts.screenshotEntry ?
					'<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="editor-pick-screenshot">' +
						'<i data-lucide="upload-cloud" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> ' + esc(opts.screenshotEntry.label || 'スクショで追加') +
					'</button>'
				: '') +
				// リストを貼り付けて追加
				'<button type="button" class="uma-btn uma-btn--secondary" data-usd-act="editor-pick-text">' +
					'<i data-lucide="file-text" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> リストを貼り付けて追加' +
				'</button>' +
				'';
		}
		// setBased: ①と同じ白いパネルにし、並びを組み替える（合計の行 → カードのパネル → 絞り込み → 入口の行 → 一覧）。
		// 見出し「スキルセット」・合計のスロット・「追加済みスキル（N種）」の行は無い。
		if (setBased) {
			const sec = q(container, 'section-a');
			const body = sec.querySelector('.uma-section-body');
			sec.classList.remove('uma-section--framed');
			sec.classList.add('usd-setbody');
			const row = sec.querySelector('.uma-section-row');
			const scopesEl = q(container, 'extra-scopes');
			if (scopesEl && scopesBarEl) {
				// シナリオ因子／遺伝子のチェックと「?」は③のパネルの先頭の1行（opts.scopesBar）へ移す
				scopesBarEl.appendChild(scopesEl);
				scopesBarEl.addEventListener('change', (e) => {
					const box = e.target;
					if (box && box.getAttribute && box.getAttribute('data-usd-act') === 'scope-check') setScope(box.dataset.scope, box.checked);
				});
				scopesBarEl.addEventListener('click', (e) => {
					const b = e.target.closest ? e.target.closest('[data-usd-act="scope-help"]') : null;
					if (b && scopesBarEl.contains(b)) openScopeList(b.dataset.scope);
				});
			}
			if (row) row.parentNode.removeChild(row);
			const modeRow = body.querySelector('.usd-mode-row');
			if (modeRow) modeRow.parentNode.removeChild(modeRow);
			['pt-need', 'roster-link'].forEach(k => { const el = q(container, k); body.insertBefore(el, body.firstChild ? body.querySelector('.usd-entry-row') : null); });
			// スキルのまとまり（白い枠）＝ 入口の行 → 選んだスキルの一覧。
			// 入口の行は「横に送る入口のボタン｜右端の固定の塊（◎・表の切り替え・削除）」。どの幅でも1行
			const group = global.document.createElement('div');
			group.className = 'usd-skillgroup';
			group.setAttribute('data-usd-el', 'skill-group');
			const head = global.document.createElement('div');
			head.className = 'usd-skillgroup-head';
			const palEl = q(container, 'tier-row');
			palEl.className = 'usd-factor-tools';
			palEl.setAttribute('role', 'group');
			palEl.setAttribute('aria-label', '②の操作');
			head.appendChild(body.querySelector('.usd-entry-row'));
			head.appendChild(palEl);
			group.appendChild(head);
			group.appendChild(q(container, 'selected-list'));
			body.appendChild(group);
			// 合計の行と入口の行の間に、①と同じ絞り込みの選択欄（距離・脚質・バ場）。中身は renderFactorFilter()
			const filterEl = global.document.createElement('div');
			filterEl.className = 'usd-factor-filter';
			filterEl.setAttribute('data-usd-el', 'factor-filter');
			filterEl.hidden = true;
			body.insertBefore(filterEl, group);
			// 合計の行と距離／脚質／バ場の行の間に、①と同じ様式のサポートカード6枚のパネル（育成ウマ娘の枠は無い）。中身は renderFactorCards()
			const cardsEl = global.document.createElement('div');
			cardsEl.className = 'usd-roster usd-factor-cards';
			cardsEl.setAttribute('data-usd-el', 'factor-cards');
			cardsEl.hidden = true;
			body.insertBefore(cardsEl, filterEl);
			// 合計の行と入口の行の文字の段（入らない幅だけ小さくする）。描き直しと幅の変化（タブを開いて見えたときを含む）で測り直す
			if (typeof ResizeObserver === 'function') {
				new ResizeObserver(() => fitSetHead()).observe(q(container, 'pt-need'));
				new ResizeObserver(() => fitEntryHead()).observe(head);
			}
		}
		// grouped（special の②）には名前の入力欄が無い（名前はタブの中で編集する）
		const nameInput = grouped ? null : q(container, 'name-input');
		// 編成（①）が変わったら、必要Pt・「本育成編成」の重なり・追加の一覧のグレーアウトも描き直す（モーダルが開いたままでも映す）
		rosterPtListeners.push(function () { if (!container.isConnected) return; renderPtNeed(); renderRosterLink(); applyRosterHidden(); if (setBased) { renderSetBar(); renderSelectedList(); } });
		// 同じものとして扱うスキルの組も読めたので、選べなくするスキルを組み直す（開いている一覧はここで描き直る）
		recommendedListeners.push(function (st) { if (st !== 'ok' || !container.isConnected || !setBased) return; applyRosterHidden(); });
		onSkillPtLoaded(function () { if (!container.isConnected || !grouped) return; renderTabs(); renderSelectedList(); if (setBased) applyRosterHidden(); });   // ①のヒントLv で選べる白が決まるため

		// 削除の状態では、タイルのどこを押しても（名前を含む）そのスキルを②から外す（「元に戻す」に積む）。
		// 名前の説明より先に受けるので、捕捉の段で受けて止める
		if (setBased) {
			q(container, 'selected-list').addEventListener('click', (e) => {
				if (paletteSel !== PALETTE_DELETE) return;
				const panel = e.target.closest ? e.target.closest('.usd-panel[data-skill-id]') : null;
				if (!panel) return;
				e.stopPropagation();
				e.preventDefault();
				removeSkillFromEditing(panel.getAttribute('data-skill-id'));
			}, true);
		}
		container.addEventListener('click', (e) => {
			const btn = e.target.closest('[data-usd-act]');
			if (!btn || !container.contains(btn)) return;
			const act = btn.dataset.usdAct;
			if (act === 'name') return;   // 入力欄そのもの（input で受ける）
			// 「…は10件までです」の知らせは、次の操作で消す
			if (limitNotice && act !== 'template-tab') limitNotice = false;
			// 描き直しで押したボタンが画面の中で動かないようにする（special の②だけ）
			// 除外の段の＋は押したボタンが描き直しで消える（同じ手がかりの別の＋を探して位置を戻してしまう）ので、onTmAct の中で「次の＋」を基準に戻す
			const anchor = grouped && act !== 'factor-enable' ? captureAnchor(btn) : null;
			try { onTmAct(btn, act); } finally { if (anchor) restoreAnchor(anchor, [container]); }
		});
		function onTmAct(btn, act) {
			if (act === 'template-tab') {
				const id = btn.dataset.tabId;
				// 上限に達しているとき、選んでいない「＋新規」は押せない（帯の下に知らせを出す）
				if (grouped && (id === DRAFT_SELECTION_ID || !id) && currentTemplateId() && ensureUserData().templates.length >= TEMPLATE_LIMIT) { limitNotice = true; nameEdit = null; render(); }
				else selectTab(id);
			}
			else if (act === 'name-edit') startNameEdit();
			else if (act === 'name-cancel') { nameEdit = null; render(); }
			else if (act === 'name-commit') commitNameEdit();
			else if (act === 'name-reset') askResetTab();
			else if (act === 'template-save') saveCurrent();
			else if (act === 'template-duplicate') duplicateTemplate(currentTemplateId());
			else if (act === 'template-delete') deleteTemplate(currentTemplateId());
			else if (act === 'editor-pick') openEditorPicker('filter');
			else if (act === 'editor-pick-passive') openEditorPicker('passive');
			else if (act === 'editor-pick-search') openEditorPicker('search');
			else if (act === 'editor-pick-text') openEditorPicker('paste');
			else if (act === 'editor-pick-screenshot') { ensureEquivalentsLoaded(); if (opts.screenshotEntry && typeof opts.screenshotEntry.onClick === 'function') opts.screenshotEntry.onClick(); }
			else if (act === 'template-skill-remove') removeSkillFromEditing(btn.dataset.skillId);
			else if (act === 'editor-clear-skills') clearEditingSkills();
			// 分類のタブ・再分類／削除のモード・1件の移動
			else if (act === 'tier-tab') selectTier(Number(btn.dataset.tier));
			else if (act === 'mode-reclass') setMode('reclass');
			else if (act === 'mode-delete') setMode('delete');
			else if (act === 'tier-move') moveSkillTier(btn.dataset.skillId, Number(btn.dataset.tier));
			// B・C …: 「?」で見るだけの一覧を開く。チェックそのものは change で受ける
			// （label の中なので click は2回来る）
			else if (act === 'scope-help') openScopeList(btn.dataset.scope);
			else if (act === 'scope-help-close') closeScopeList();
			else if (act === 'pt-need-help' && setBased) openPopover({ key: 'factor-help:' + draftScopeKey, title: '②の Pt', build: fillFactorHelp, btn: btn, opener: btn, refocus: '[data-usd-act="pt-need-help"]' });
			else if (act === 'pt-need-help') { ptNeedHelpOpen = !ptNeedHelpOpen; renderPtNeed(); }
			else if (act === 'pt-total-help') openPtTotalPopover(btn);
			else if (act === 'factor-overlap-info') openFactorOverlapPopover(btn);   // ②のマイナスの Pt
			// 入口の行の右端の「削除」
			else if (act === 'palette-pick') pickPalette(btn.dataset.icon);
			else if (act === 'factor-reset') openFactorResetPopover(btn);
			// ②のカードのパネル。名前・空きの枠で①と同じカード選択の小窓、× で外す
			else if (act === 'factor-card-pick' && setBased) pickFactorCard(Number(btn.getAttribute('data-index')));
			else if (act === 'factor-card-clear' && setBased) clearFactorCard(Number(btn.getAttribute('data-index')));
			// 合計の行の「X種」「LvX」。押すたびに1つ増える（最大の次は最小）。描き直したあとも同じ部品にフォーカスを戻す
			else if (act === 'uniq-count-next' || act === 'uniq-level-next' || act === 'pt-parent-level-next') {
				const v = Number(btn.getAttribute('data-next'));
				const el = btn.getAttribute('data-usd-el');
				if (act === 'uniq-count-next') setInheritedUnique('count', v);
				else if (act === 'uniq-level-next') setInheritedUnique('hintLevel', v);
				else setParentHintLevel(v);
				focusNoScroll(container.querySelector('button[data-usd-el="' + el + '"]'));
			}
			else if (act === 'factor-circle-mode') {
				// 「◎を○に変えるモード」の入り・切り（保存しない）。並べ替えの小窓の◎と同じ状態（入れると、ほかの並べ替えは切れる）
				if (factorCircleMode) setFactorSort(null); else setFactorSort('tone', 'circle');
				render();
				focusNoScroll(container.querySelector('button[data-usd-act="factor-circle-mode"]'));
			}
			else if (act === 'tone-sort-open') {
				// 星取表の列見出しの並べ替えの入口。◎の候補が無いときは◎を選べない（操作の行の◎のボタンも出ていない）
				const cst = factorPtState(currentTarget());
				const hasCircle = !!(cst && ((cst.circleCandidates && cst.circleCandidates.size > 0) || (cst.rosterCircle && cst.rosterCircle.candidates.size > 0)));
				openToneSortPopover(btn, 'tone-sort:' + draftScopeKey, factorTableSort === null ? factorToneActive() : null, factorTableSort === null, hasCircle ? null : new Set(['circle']), (k) => {
					setFactorSort(k === null ? null : 'tone', k);
					render();
					focusNoScroll(container.querySelector('[data-usd-el="tone-sort-entry"][data-usd-where="factor"]'));
				}, cst && cst.noPlan ? 'circle' : null);
			}
			else if (act === 'factor-view') {
				// 表示の切り替え（保存しない）。カード一覧 → 表 → 分類 → カード一覧 と回る。押したボタンにフォーカスを戻す
				factorView = nextFactorView(factorView);
				render();
				focusNoScroll(container.querySelector('button[data-usd-act="factor-view"]'));
			}
			else if (act === 'factor-col-menu') {
				// 星取表の列見出し（①と同じメニュー）。開いているときにもう一度押すと閉じる
				const key = Number(btn.getAttribute('data-member-key'));
				if (skillInfoCur && skillInfoCur.key === 'factor-col-menu:' + draftScopeKey + ':' + key) { closeSkillInfo(); return; }
				openFactorColMenu(btn, key);
			}
			else if (act === 'factor-enable') {
				// 無効の行: 左の＋のボタンを押すと②に足して有効にする（名前は説明の小窓）。
				// 押したボタンは描き直しで消えるので、「次の除外の行の＋」（無ければ除外の段の見出し）の画面上の位置を覚え、
				// 描き直した後に同じ位置へ戻す。フォーカスはその＋へ（無ければ1つ前の＋）。タイルの表示・星取表の表示で同じ
				const offBtns = Array.from(container.querySelectorAll('button[data-usd-act="factor-enable"]'));
				const at = offBtns.indexOf(btn);
				const nextBtn = at >= 0 ? offBtns[at + 1] || null : null;
				const prevId = at > 0 ? offBtns[at - 1].getAttribute('data-off-skill-id') : null;
				const head = container.querySelector('[data-usd-el="factor-off-head"]');
				const anchor = nextBtn ? captureAnchor(nextBtn) : (head ? { sel: '[data-usd-el="factor-off-head"]', top: head.getBoundingClientRect().top } : null);
				const nextId = nextBtn ? nextBtn.getAttribute('data-off-skill-id') : null;
				if (anchor && nextId) anchor.sel = 'button[data-usd-act="factor-enable"][data-off-skill-id="' + String(nextId).replace(/"/g, '\\"') + '"]';
				enableFactorOffSkill(btn.getAttribute('data-off-skill-id'));
				// 広い幅の星取表は表の箱（.usd-roster-grid-wrap）の中でもスクロールし、描き直すと箱のスクロールが先頭に戻る。ずれは箱の中 → ページの順に打ち消す
				const moved = anchor ? container.querySelector(anchor.sel) : null;
				if (moved) {
					let d = moved.getBoundingClientRect().top - anchor.top;
					for (let n = moved.parentElement; n && n !== container && Math.abs(d) > 0.5; n = n.parentElement) {
						if (!/(auto|scroll)/.test(global.getComputedStyle(n).overflowY) || n.scrollHeight <= n.clientHeight) continue;
						const was = n.scrollTop;
						n.scrollTop = was + d;
						d -= n.scrollTop - was;
					}
					if (Math.abs(d) > 0.5 && typeof global.scrollBy === 'function') global.scrollBy(0, d);
				}
				const focusId = nextId || prevId;
				if (focusId) focusNoScroll(container.querySelector('button[data-usd-act="factor-enable"][data-off-skill-id="' + String(focusId).replace(/"/g, '\\"') + '"]'));
			}
			else if (act === 'factor-circle-toggle') {
				// ②の◎／○の切り替え。押したボタンにフォーカスを戻す（位置は上の captureAnchor で保つ）
				const id = btn.getAttribute('data-skill-id');
				const keep = btn.getAttribute('aria-pressed') === 'true';
				// ①に関わる○の行は①の roster.keepCircleIds を書く（①の切り替えと同じ処理。①が描き直り、②へ知らせる）。②の keepCircleIds は書かない
				if (btn.getAttribute('data-usd-scope') === 'roster') { if (rosterOutsideSink && typeof rosterOutsideSink.setCircleKept === 'function' && rosterOutsideSink.setCircleKept(id, keep)) render(); }
				else if (setFactorCircleKept(id, keep)) render();
				focusNoScroll(container.querySelector('button[data-usd-act="factor-circle-toggle"][data-skill-id="' + id + '"]'));
			}
			else if (act === 'outside-open') openOutsideAdvisor(btn);
			else if (act === 'style-open') openStyleAdvisor(btn);
			else if (act === 'roster-link') openRosterLinkPopover(btn);
			// 共通の見出しの帯。入力の囲みは Esc・キャンセルでその部分だけ閉じる
			else if (act === 'set-list') {
				setListEdit = null;
				openPopover({ key: 'set-list:' + draftScopeKey, titleHtml: setListTitleHtml(), build: fillSetList, btn: btn, opener: btn, refocus: '[data-usd-act="set-list"]',
					onClose: () => { setListEdit = null; }, onEscape: closeSetListEdit });
			}
			// 虫眼鏡。4つの入口を縦に並べた小窓（1つを押すと小窓を閉じて、それぞれの画面へ）
			else if (act === 'entry-search') openPopover({ key: 'entry-search:' + draftScopeKey, title: 'スキルを探して追加', build: fillEntrySearch, btn: btn, opener: btn, refocus: '[data-usd-act="entry-search"]' });
			else if (act === 'set-total-help') openPopover({ key: 'set-total:' + draftScopeKey, title: '合計', build: fillSetTotalInfo, btn: btn, opener: btn, refocus: '[data-usd-act="set-total-help"]', onClose: () => { const commit = usablePtCommit; usablePtCommit = null; if (commit) commit(); } });
			else if (act === 'set-race') openPopover({ key: 'set-race:' + draftScopeKey, title: 'レース', build: fillRaceList, btn: btn, opener: btn, refocus: '[data-usd-act="set-race"]' });
		}
		// 帯（setBarEl）の操作も同じ処理へ渡す（名前の入力・確定・取り消し・一覧・合計の?）
		if (setBarEl) {
			setBarEl.addEventListener('click', (e) => {
				const b = e.target.closest('[data-usd-act]');
				if (!b || !setBarEl.contains(b)) return;
				const act = b.dataset.usdAct;
				if (act === 'name') return;
				onTmAct(b, act);
			});
			setBarEl.addEventListener('input', (e) => {
				if (!e.target || e.target.getAttribute('data-usd-act') !== 'name') return;
				if (nameEdit) nameEdit.value = e.target.value;
				const commit = q(setBarEl, 'name-commit');
				if (commit) commit.disabled = !currentTemplateId() && !e.target.value.trim();
			});
			setBarEl.addEventListener('keydown', (e) => {
				if (!e.target || e.target.getAttribute('data-usd-act') !== 'name') return;
				if (e.key === 'Enter') { e.preventDefault(); commitNameEdit(); }
				else if (e.key === 'Escape' && nameEdit) { e.preventDefault(); e.stopPropagation(); nameEdit = null; render(); }
			});
		}
		// レース条件のボタンの置き場（ページのタイトルの行。opts.raceSlot）。押したときの処理は帯と同じ
		if (raceSlotEl) {
			raceSlotEl.addEventListener('click', (e) => {
				const b = e.target.closest('[data-usd-act]');
				if (!b || !raceSlotEl.contains(b)) return;
				onTmAct(b, b.dataset.usdAct);
			});
			if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitRaceSlot()).observe(raceSlotEl);
		}
		container.addEventListener('change', (e) => {
			const box = e.target;
			if (!box || !box.getAttribute) return;
			const act = box.getAttribute('data-usd-act');
			if (act === 'pt-parent-level') { setParentHintLevel(Number(box.value)); return; }
			if (act === 'uniq-count') { setInheritedUnique('count', Number(box.value)); return; }
			if (act === 'uniq-level') { setInheritedUnique('hintLevel', Number(box.value)); return; }
			// ②の絞り込みの選択欄。同じセットの①の skillFilter に書く（①のパネルの受け口。脚質オススメの脚質と同じ作り）
			if (act === 'factor-filter') {
				if (rosterOutsideSink && typeof rosterOutsideSink.setFilter === 'function') rosterOutsideSink.setFilter(box.getAttribute('data-axis'), box.value || '');
				// 書かなかったとき（レースで固定した軸など）も、選択欄を保存値の形に描き直す（①の選択欄と同じ）
				factorFilterHtml = '';
				renderFactorFilter();
				return;
			}
			if (act !== 'scope-check') return;
			setScope(box.dataset.scope, box.checked);
		});
		container.addEventListener('input', (e) => {
			if (nameInput && e.target === nameInput) onNameInput();
			// 名前つきのタブの入力欄。確定するまで保存しない。✓ は「＋新規」が空のあいだ押せない
			if (grouped && e.target && e.target.getAttribute && e.target.getAttribute('data-usd-act') === 'name') {
				if (nameEdit) nameEdit.value = e.target.value;
				const commit = q(container, 'name-commit');
				if (commit) commit.disabled = !currentTemplateId() && !e.target.value.trim();
			}
		});
		container.addEventListener('keydown', (e) => {
			const el = e.target;
			if (grouped && el && el.getAttribute && el.getAttribute('data-usd-act') === 'name') {
				// Enter＝確定、Esc＝取り消し
				if (e.key === 'Enter') { e.preventDefault(); commitNameEdit(); }
				else if (e.key === 'Escape' && nameEdit) { e.preventDefault(); e.stopPropagation(); nameEdit = null; render(); }
				return;
			}
			if (e.target && e.target.closest && e.target.closest('.uma-subtabs')) tabStripKeydown(e, (id) => selectTab(id));
		});
		// 「?」の一覧は Esc でも閉じる（ミニウィンドウの作法。手前に別の層があればそちらが先に処理する）
		document.addEventListener('keydown', (e) => {
			if (e.key !== 'Escape' || e.defaultPrevented || !scopeHelpKey) return;
			closeScopeList();
			e.preventDefault();
		});

		function fireChange() {
			if (opts.onChange) opts.onChange();
		}

		// 一覧と編集は1画面なので、描画のたびに 'list' を知らせる（「元に戻す」の scope は常に list）。
		function fireViewChange(view) {
			if (opts.onViewChange) opts.onViewChange(view);
		}

		function fireSelection() {
			if (opts.onSelectionChange) opts.onSelectionChange(getSelection());
		}

		/* ---------- 編集対象の抽象化（テンプレート／ドラフトを同じUIで扱う） ---------- */
		function currentTemplateId() {
			return (selectedId && selectedId !== DRAFT_SELECTION_ID) ? selectedId : null;
		}
		function currentTarget() {
			const id = currentTemplateId();
			if (!id) return { kind: 'draft' };
			const t = ensureUserData().templates.find(x => x.templateId === id);
			return t ? { kind: 'template', obj: t } : { kind: 'draft' };
		}
		let draftTurn = 0;   // 「＋新規」を空にした回数。空にする前の操作は「元に戻す」で戻さない
		/** 「元に戻す」の available。special では、積んだときのセット（target）を開いているあいだだけ真（Deck 単体ページは、どのセットを開いていても戻せる） */
		function whileOpen(target) {
			if (!setBased) return () => true;
			const id = target.kind === 'template' ? target.obj.templateId : null, turn = draftTurn;
			return () => currentTemplateId() === id && (id !== null || turn === draftTurn);
		}
		function editingSkillIds() {
			const target = currentTarget();
			return target.kind === 'draft' ? draftScope.skillIds : target.obj.skillIds;
		}

		/* ---------- 描画（1画面。タブ・名前の行・入口・追加済みスキル・注記） ---------- */
		function render() {
			const data = ensureUserData();
			// 消えたテンプレートを選んだままにしない
			if (currentTemplateId() && !data.templates.some(t => t.templateId === selectedId)) {
				selectedId = null;
				fireSelection();
			}
			// ドラフトが空になったら選択も外す（「＋ 新規」のタブは選ばれたまま＝中身が空）
			if (selectedId === DRAFT_SELECTION_ID && draftScope.skillIds.length === 0) {
				selectedId = null;
				fireSelection();
			}
			renderTabs();
			renderNameRow();
			renderSelectedList();
			renderExtraScopes();
			renderRosterLink();
			applyRosterHidden();
			/* 入口の並びの「続きがある」の見せ方を測り直す。
			   **ここで呼ばないと、読み込んだ幅のままでは一度も測られない**（ほかは window の resize でしか走らない）。 */
			scanEntryRows();
			// ①に、選んでいるセットを知らせる（変わったときだけ①が開き直す）
			if (setBased) setHubPublish(currentTemplateId() || '');
			rememberLastSet();
			fireViewChange('list');
		}

		/* ---------- B・C …（opts.extraScopes） ---------- */

		/**
		 * 節（B・C …）を描く。**1行（チェック・呼び名・「?」）だけ。**
		 * **ON かどうかはチェックの四角そのもの**で読む。種数は「?」の一覧の見出し（「シナリオ因子（24種）」）が出す
		 * （ここに件数のバッジを足すと、375px で3つの節が1行に収まらない）。
		 */
		function renderExtraScopes() {
			const el = scopesHostEl();
			if (!el) return;
			if (extraScopes.length === 0) { el.innerHTML = ''; return; }
			const cur = scopesOf(currentTarget());
			el.innerHTML = extraScopes.map(s => {
				const on = cur[s.key] === true;
				return '<div class="uma-checkrow" data-usd-scope-section="' + esc(s.key) + '">' +
					'<label class="uma-checkrow-label">' +
						'<input type="checkbox" data-usd-act="scope-check" data-scope="' + esc(s.key) + '"' + (on ? ' checked' : '') + '>' +
						'<span>' + esc(s.label) + '</span>' +
					'</label>' +
					// 「?」は見るだけの一覧を開く（チェックは付かない）。説明を隠す「?」と同じ部品
					'<button type="button" class="uma-help-btn" data-usd-act="scope-help" data-scope="' + esc(s.key) + '"' +
						' aria-expanded="' + (scopeHelpKey === s.key ? 'true' : 'false') + '"' +
						' aria-label="' + esc(s.label) + 'の一覧を見る" title="' + esc(s.label) + 'の一覧を見る">?</button>' +
				'</div>';
			}).join('');
		}

		/**
		 * 「?」で開く、**見るだけ**の一覧のミニウィンドウ。
		 * 押して選ぶものではないので、候補のボタン（.usd-name-hit）ではなく素の一覧にする。
		 * 中身（名前の配列）は呼び出し元が opts.extraScopes の names() で渡す
		 * ―― core はここに何が並ぶのかを知らない。
		 *
		 * **置き場所は document.body の直下。** パネルの中に置くと画面の外へ出てしまう ――
		 * special の②を包む `.glass-card` が `backdrop-filter` を持っていて、
		 * **子孫の `position: fixed` が「画面」ではなく「そのカード」を基準にする**。
		 */
		let scopeListEl = null;

		function openScopeList(key) {
			const s = extraScopes.find(x => x.key === key);
			if (!s) return;
			const names = (typeof s.names === 'function' ? s.names() : s.names) || [];
			if (!scopeListEl) {
				scopeListEl = global.document.createElement('div');
				scopeListEl.className = 'usd-roster-modal';
				scopeListEl.setAttribute('data-usd-el', 'scope-list-modal');
				scopeListEl.addEventListener('click', (e) => {
					// 背景（箱の外）と×のどちらでも閉じる
					if (e.target === scopeListEl || (e.target.closest && e.target.closest('[data-usd-act="scope-help-close"]'))) closeScopeList();
				});
				global.document.body.appendChild(scopeListEl);
			}
			scopeListEl.innerHTML =
				'<div class="usd-roster-modal-back" data-usd-act="scope-help-close"></div>' +
				'<div class="usd-roster-modal-box" role="dialog" aria-modal="true" aria-label="' + esc(s.label) + 'の一覧">' +
					'<div class="usd-roster-modal-head"><span class="usd-roster-h">' + esc(s.label) + '（' + names.length + '種）</span>' +
						'<button type="button" class="uma-icon-btn" data-usd-act="scope-help-close" data-usd-el="scope-list-close" aria-label="閉じる">×</button></div>' +
					'<div class="usd-roster-hits"><ul class="uma-namelist">' +
						names.map(nm => '<li>' + esc(nm) + '</li>').join('') + '</ul></div>' +
				'</div>';
			scopeListEl.hidden = false;
			scopeHelpKey = key;
			renderExtraScopes();   // 「?」の aria-expanded を true にする
			const close = scopeListEl.querySelector('[data-usd-el="scope-list-close"]');
			// **preventScroll を付ける。** 付けないと、フォーカスを移すだけで画面が動く
			if (close) { try { close.focus({ preventScroll: true }); } catch (e) { close.focus(); } }
		}

		function closeScopeList() {
			if (!scopeHelpKey) return;
			const key = scopeHelpKey;
			scopeHelpKey = null;
			if (scopeListEl) { scopeListEl.hidden = true; scopeListEl.innerHTML = ''; }
			renderExtraScopes();
			// 開く前に押したボタンへフォーカスを戻す（画面は動かさない）
			const host = scopesHostEl() || container;
			const again = host.querySelector('[data-usd-act="scope-help"][data-scope="' + key.replace(/"/g, '\\"') + '"]');
			if (again) { try { again.focus({ preventScroll: true }); } catch (e) { /* 古いブラウザ */ } }
		}

		/**
		 * 節の ON/OFF。**「元に戻す」には積まない** ―― もう一度押せば戻る操作で、
		 * いまの状態も画面に出ている。積むと、戻したいのはスキルの追加だったのに
		 * チェックが戻る、ということが起きる（まとめて消すリセットは、チェックも含めて積む）。
		 */
		function setScope(key, on) {
			if (!extraScopes.some(s => s.key === key)) return;
			const target = currentTarget();
			const next = Object.assign({}, scopesOf(target));
			if (on) next[key] = true; else delete next[key];
			if (!writeScopes(target, next)) return;
			// **renderTabs() は呼ばない。** 帯のタブが出しているのはスキルの数で、ここでは変わらない。
			renderExtraScopes();
			// チェックも「リセット」の押せる条件なので、ここでも見直す
			renderResetBtn();
			if (isSelected(target)) fireSelection();
			fireChange();
		}

		function renderTabs() {
			const list = ensureUserData().templates;
			const onDraft = !currentTemplateId();
			// setBased: ②のタブの帯は無い（セットの名前・切り替え・合計は、ステップのタブの上の共通の帯＝renderSetBar）。
			// 空の行を残すと .usd-tm の gap（12px）だけ帯が下がるので隠す
			if (setBased) { q(container, 'head').innerHTML = ''; q(container, 'head').hidden = true; renderSetBar(); return; }
			const items = [{
				id: DRAFT_SELECTION_ID, label: '＋ ' + DRAFT_LABEL, isNew: true, selected: onDraft,
				count: draftScope.skillIds.length > 0 ? countSkillKinds(draftScope.skillIds) + '種' : null,
				title: DRAFT_LABEL + '：保存していない' + setLabel
			}].concat(list.map(t => ({
				id: t.templateId, label: t.name || '（名称未設定）', title: t.name || '（名称未設定）',
				selected: t.templateId === selectedId, count: countSkillKinds(t.skillIds) + '種'
			})));
			if (grouped) {
				// ①と同じ名前つきのタブ（共有の namedTabsHtml）。
				// 上限に達したら「＋新規」は薄く押せない見た目（選んでいるときは薄くしない）。押すと帯の下に知らせを出す
				const full = list.length >= TEMPLATE_LIMIT;
				items[0].className = 'usd-roster-tab' + (full && !onDraft ? ' usd-roster-tab--full' : '');
				if (full && !onDraft) items[0].title = tabNoun + 'は' + TEMPLATE_LIMIT + '件までです';
				items.forEach(it => { if (!it.className) it.className = 'usd-roster-tab'; });
				const nameHadFocus = inputFocusedIn(q(container, 'head'), 'name');   // あったときだけ当て直す
				q(container, 'head').innerHTML =
					namedTabsHtml(items, { act: 'template-tab', ariaLabel: tabNoun, el: 'tabs', noun: tabNoun, edit: nameEdit, placeholder: tabNoun + 'の名前' }) +
					(limitNotice ? '<p class="usd-roster-warn" data-usd-el="limit-notice">' + esc(tabNoun) + 'は' + TEMPLATE_LIMIT + '件までです。新しい' + esc(tabNoun) + 'を作るには、いまの' + esc(tabNoun) + 'を削除してください（名前の横の×）。</p>' : '');
				const strip = q(container, 'tabs');
				if (strip) strip.classList.add('usd-hscroll');
				revealSelectedTab(container, true);
				refreshIcons();
				// 名前の欄は、✎で開いた直後か、描き直しの前に focus があったときだけ
				if (nameEdit && (nameEdit.focusOnce || nameHadFocus)) {
					const input = q(container, 'name');
					if (input && global.document.activeElement !== input) { focusNoScroll(input); input.setSelectionRange(input.value.length, input.value.length); }
				}
				if (nameEdit) nameEdit.focusOnce = false;
				return;
			}
			q(container, 'head').innerHTML =
				'<p class="usd-roster-h usd-roster-h--top">' + esc(setLabel) + '（<span data-usd-el="count-badge">' + list.length + '</span>／' + TEMPLATE_LIMIT + '件）</p>' +
				tabStripHtml(items, { act: 'template-tab', ariaLabel: setLabel, el: 'tabs' });
			revealSelectedTab(container);
		}

		/* ------------------------------------------------------------
		 * 共通の見出しの帯（special だけ＝setBased で opts.setBar を渡したとき）
		 *   左：セット名（押すと編成セットの小窓。名前の入力・変更は小窓の中）
		 *   右：「合計 N Pt（切れ者、①＋②）」と ?（式「合計 ＝ ① X ＋ ② Y」）
		 * レース条件のボタンは、opts.raceSlot があればそこ（ページのタイトルの行）に描く。
		 * 帯の置き場（sticky）は呼び出し元のページが決める。中身はここが描く
		 * ------------------------------------------------------------ */
		function setNameOf(target) {
			if (target.kind === 'template') return target.obj.name || '（名称未設定）';
			return '無題（新規）';
		}
		/** レース条件のボタン。①の roster が持つ（帯は①の描き直しの知らせで描き直る）。選んでいるときは濃色 */
		function setRaceBtnHtml() {
			// 選んでいるときは条件の短い形（「京都 芝2200m」「芝 中距離」）を出す。入りきらなければ 11→10px、それでも入らなければ「…」で切る。レース名の全文は選択欄の中で見る
			const race = raceOfRoster(rosterOutsideSink.getRoster());
			// レースも「本育成編成なし」も選んでいなければ「レース指定」。「レース指定なし／本育成編成なし」が入りきらなければ「レース／本育成編成なし」（fitRaceSlot）
			const noPlan = isNoPlanRoster(rosterOutsideSink.getRoster());
			const lab = race ? 'レース：' + (raceDateText(race) ? raceDateText(race) + ' ' : '') + race.name : (noPlan ? RACE_NO_PLAN_LABEL : 'レース指定');
			const text = race ? (raceShortText(race) || 'レース') : (noPlan ? RACE_NO_PLAN_LABEL : 'レース指定');
			return '<button type="button" class="usd-setbar-race' + (race || noPlan ? ' usd-setbar-race--on' : '') + '" data-usd-act="set-race" data-usd-el="set-race-btn" aria-haspopup="dialog" aria-expanded="false"' + (noPlan ? ' data-usd-long="' + esc(RACE_NO_PLAN_LABEL) + '" data-usd-short="' + esc(RACE_NO_PLAN_SHORT) + '"' : '')
				+ ' aria-pressed="' + (race || noPlan ? 'true' : 'false') + '" aria-label="' + esc(lab) + '" title="' + esc(lab) + '">'
				+ '<span class="usd-setbar-race-text" data-usd-el="set-race-text">' + esc(text) + '</span><span class="usd-setbar-caret usd-setbar-race-caret" aria-hidden="true">▾</span></button>';
		}
		/** タイトルの行のレースのボタン: 入りきらなければ文字を 11→10px（data-usd-tight）。それでも入らなければ CSS の「…」 */
		function fitRaceSlot() {
			if (!raceSlotEl) return;
			const b = raceSlotEl.querySelector('.usd-setbar-race');
			if (!b) return;
			b.removeAttribute('data-usd-tight');
			const t = b.querySelector('.usd-setbar-race-text');
			if (!t) return;
			// 本育成編成なしのときは、まず長い形で測り、入らなければ短い形（「レース／本育成編成なし」）
			if (b.hasAttribute('data-usd-short')) {
				t.textContent = b.getAttribute('data-usd-long');
				if (t.scrollWidth > t.clientWidth + 1) t.textContent = b.getAttribute('data-usd-short');
			}
			if (t.scrollWidth > t.clientWidth + 1) b.setAttribute('data-usd-tight', '');
			// 「レース／本育成編成なし」は最後まで見せる。10px でも入らなければ、もう1段小さく
			// （1px に満たない不足でも「…」になるので、丸めない幅で比べる）
			const words = document.createRange();
			words.selectNodeContents(t);
			if (b.hasAttribute('data-usd-short') && words.getBoundingClientRect().width > t.getBoundingClientRect().width + 0.01) b.setAttribute('data-usd-tight', '2');
		}
		// セット名の鉛筆（lucide の pencil・16px。字の ✎ はフォントで形と大きさが変わるので線画にする）
		const SET_NAME_PEN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
			+ '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"></path><path d="m15 5 4 4"></path></svg>';
		function renderSetBar() {
			if (!setBarEl) return;
			const target = currentTarget();
			const list = ensureUserData().templates;
			const sum = setSummaryOf(target);
			const name = setNameOf(target);
			// セット名（16px・太字）がそのまま一覧の小窓のボタン。名前 → 丸の中の鉛筆 → N/10 のどこを押しても同じ1つのボタン。
			// 読み上げの名前は「セットの一覧（3／10件）」（名前は title に）
			let left = '<button type="button" class="usd-setbar-name' + (target.kind === 'template' ? '' : ' usd-setbar-name--new') + '" data-usd-act="set-list" data-usd-el="set-name"'
				+ ' aria-haspopup="dialog" aria-expanded="false" aria-label="セットの一覧（' + list.length + '／' + TEMPLATE_LIMIT + '件）" title="' + esc(name) + '">'
				+ '<span class="usd-setbar-name-text" data-usd-el="set-name-text">' + esc(name) + '</span>'
				+ '<span class="usd-setbar-name-pen" data-usd-el="set-name-pen" aria-hidden="true">' + SET_NAME_PEN_SVG + '</span>'
				+ '<span class="usd-setbar-name-meta" data-usd-el="set-name-count" aria-hidden="true">' + list.length + '/' + TEMPLATE_LIMIT + '</span></button>';
			if (rosterOutsideSink) {
				if (raceSlotEl) raceSlotEl.innerHTML = setRaceBtnHtml();
				else left += setRaceBtnHtml();
			} else if (raceSlotEl) raceSlotEl.innerHTML = '';
			let right = '';
			// 本育成編成なしのときは右上の SP の積み上げと種類数のカウントを出さない
			const noPlanNow = isNoPlanRoster(linkedRosterOf(target));
			if (typeof opts.onNoPlanChange === 'function') { try { opts.onNoPlanChange(noPlanNow); } catch (e) { /* 呼び出し元の不具合で帯を止めない */ } }
			if (sum && !noPlanNow) {
				// 1行目「16,230 Pt／169種」、2行目「切れ者・①＋②」＋ ?（式「合計 ＝ ① X ＋ ② Y」）
				const sub = (sum.statusLabel ? sum.statusLabel + '・' : '') + '①＋②';
				const usable = isPhoneWidth() ? usablePtOf(target) : null, lack = usable === null ? 0 : sum.total - usable;
				right = '<span class="usd-setbar-sum" data-usd-el="set-total" data-total="' + sum.total + '" data-kinds="' + sum.totalKinds + '">'
					+ '<span class="usd-setbar-sumline"><strong class="usd-setbar-num" data-usd-el="set-total-num">' + formatPtNumber(sum.total) + '</strong>'
					+ '<span class="usd-setbar-k">Pt</span><span class="usd-setbar-k" data-usd-el="set-total-kinds">／' + sum.totalKinds + '種</span></span>'
					+ '<span class="usd-setbar-subline"><span class="usd-setbar-sub" data-usd-el="set-total-sub">' + (lack > 0 ? '<b class="usd-setbar-lack">不足 ' + formatPtNumber(lack) + '</b>　' : '') + esc(sub) + '</span>'
					+ '<button type="button" class="uma-help-btn" data-usd-act="set-total-help" data-usd-el="set-total-help" aria-haspopup="dialog" aria-expanded="false" aria-label="合計の式" title="合計の式">?</button></span></span>';
			}
			setBarEl.innerHTML = '<div class="usd-setbar" data-usd-el="setbar"><div class="usd-setbar-l">' + left + '</div><div class="usd-setbar-r">' + right + '</div></div>';
			fitRaceSlot();
			// ②のタブの脇の「N種」は②の先頭の N と同じ値（special が受け取って出す）
			if (typeof opts.onSetSummary === 'function') { try { opts.onSetSummary(sum); } catch (e) { /* 呼び出し元の不具合で帯を止めない */ } }
		}
		/** 合計の式の小窓（?）。「合計 ＝ ① X ＋ ② Y」 */
		const usablePtOf = (target) => {
			const v = (target.kind === 'draft' ? draftScope : target.obj).usablePt;
			return typeof v === 'number' ? v : null;
		};
		let usablePtCommit = null;   // 開いている「合計」の小窓の入力を保存する。iPhone は閉じるボタンを押しても change が出ないことがある
		/** 「合計」の小窓の「使えるPt」の欄と、余り・不足 */
		function usablePtRow(total) {
			const row = infoEl('div', 'usd-use');
			row.innerHTML = '<label>使えるPt <input type="number" inputmode="numeric" min="0" step="1" class="usd-use-in"></label><span class="usd-use-out" role="status"></span>';
			const inp = row.querySelector('input'), out = row.querySelector('.usd-use-out');
			const saved = usablePtOf(currentTarget());
			inp.value = saved === null ? '' : String(saved);
			const read = () => (inp.value === '' ? null : Math.floor(+inp.value));
			const show = () => {
				const n = read(), ok = n !== null && n >= 0, d = ok ? n - total : 0;
				out.className = 'usd-use-out' + (d < 0 ? ' usd-use-out--lack' : '');
				out.textContent = ok ? (d < 0 ? '不足 ' : '余り ') + formatPtNumber(Math.abs(d)) + ' Pt' : '';
			};
			usablePtCommit = () => { const n = read(); if ((n === null || n >= 0) && setUsablePt(n)) renderSetBar(); };
			inp.addEventListener('input', show);
			inp.addEventListener('change', () => usablePtCommit && usablePtCommit());
			inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
			show();
			return row;
		}
		function fillSetTotalInfo(body) {
			const sum = setSummaryOf(currentTarget());
			if (!sum) { body.appendChild(infoEl('p', 'usd-info-desc--pending', 'Pt のデータを読み込めませんでした')); return; }
			const p = infoEl('p', '', '合計 ＝ ① ' + formatPtNumber(sum.rosterPt) + ' ＋ ② ' + formatPtNumber(sum.factorPt));
			p.setAttribute('data-usd-el', 'set-total-formula');
			body.appendChild(p);
			const k = infoEl('p', '', '種 ＝ ① ' + sum.rosterKinds + ' ＋ ② ' + sum.factorKinds + (sum.crossPaired > 0 ? ' − ' + sum.crossPaired + '（金+白で1種）' : '')
				+ (sum.overlapKinds > 0 ? ' − ' + sum.overlapKinds + '（①と②の両方にあるスキル：' + sum.overlapKinds + '種）' : ''));
			k.setAttribute('data-usd-el', 'set-total-kinds-formula');
			body.appendChild(k);
			if (isPhoneWidth()) body.appendChild(usablePtRow(sum.total));
			// K の中身（①で取得する低い Lv の白＝重なりが 'sure'）の名前を、②の並びで読点で並べる（文字だけ・押せない）。
			// 名前は①の状態（①で◎なら◎の名前。rosterCircle）。①の前段との重なり（'prev'）は K に入らないので出さない
			if (sum.overlapKinds > 0) {
				const link = sum.st && sum.st.rosterCircle ? sum.st.rosterCircle : null;
				const names = sum.overlapSureIds.slice().sort(compareGameOrder)
					.map(id => getSkillName(link && link.circleOf.has(id) ? link.circleOf.get(id) : id));
				const p = infoEl('p', '', '①と②の両方にあるスキル：' + names.join('、'));
				p.setAttribute('data-usd-el', 'set-total-overlap-names');
				body.appendChild(p);
			}
		}
		/**
		 * レース条件の選択欄。先頭に「デフォルト」、次に「レース指定なし／本育成編成なし」、続けて一覧の行（1行目＝日付＋レース名、2行目＝公開された条件だけ）。
		 * セットが持っているレースが一覧に無い（一覧から外れた・一覧が読めない）ときは、その行を一覧の先頭に出し、「（一覧から外れました）」と添える。
		 * 選ぶと①の roster に書く（rosterOutsideSink.setRace。①が空のセットなら編成が作られる）。
		 */
		function fillRaceList(body, onPicked) {
			const cur = rosterOutsideSink ? raceOfRoster(rosterOutsideSink.getRoster()) : null;
			const curNoPlan = !!rosterOutsideSink && isNoPlanRoster(rosterOutsideSink.getRoster());
			// selectable: false の行（終わったレース）は選択肢に出さない。表示だけ隠す（upcomingRaces・getUpcomingRaces からは除かない）。
			// セットが持っているレースが選べない行のとき（保存済みの race-0001 など）は、下の「一覧に無いレース」と同じ扱い
			const list = (upcomingRaces || []).filter(x => x.selectable !== false);
			const items = [{ row: null, key: '' }, { row: null, key: 'no-plan', noPlan: true }];
			if (cur && !list.some(x => x.id === cur.id)) items.push({ row: cur, key: cur.id, gone: true });
			list.forEach(x => items.push({ row: x, key: x.id }));
			const group = infoEl('div', 'usd-link-list');
			group.setAttribute('role', 'radiogroup');
			group.setAttribute('aria-label', 'レース');
			group.setAttribute('data-usd-el', 'race-list');
			items.forEach(o => {
				const on = cur ? (o.row !== null && o.key === cur.id) : (o.row === null && !!o.noPlan === curNoPlan);
				const lab = infoEl('label', 'usd-link-opt usd-race-opt' + (on ? ' usd-link-opt--on' : ''));
				lab.setAttribute('data-usd-el', 'race-opt');
				lab.setAttribute('data-race-id', o.key);
				const input = infoEl('input');
				input.type = 'radio';
				input.name = 'usd-race-list';
				input.value = o.key;
				input.checked = on;
				input.setAttribute('data-usd-el', 'race-radio');
				input.addEventListener('change', () => {
					if (!input.checked || !rosterOutsideSink) return;
					closeSkillInfo();
					if (o.noPlan) rosterOutsideSink.setNoPlan();
					else rosterOutsideSink.setRace(o.row);   // ②へは自動で足さない（足したいときは入口の「脚質オススメ」）
					if (typeof onPicked === 'function') onPicked();
				});
				lab.appendChild(input);
				const txt = infoEl('span', 'usd-race-txt');
				if (o.row === null) txt.appendChild(infoEl('span', 'usd-link-name', o.noPlan ? RACE_NO_PLAN_LABEL : RACE_DEFAULT_LABEL));
				else {
					const l1 = infoEl('span', 'usd-link-name usd-race-name', (raceDateText(o.row) ? raceDateText(o.row) + ' ' : '') + o.row.name + (o.gone ? '（一覧から外れました）' : ''));
					l1.setAttribute('data-usd-el', 'race-line1');
					txt.appendChild(l1);
					const cond = raceCondText(o.row);
					if (cond) { const l2 = infoEl('span', 'usd-race-cond', cond); l2.setAttribute('data-usd-el', 'race-line2'); txt.appendChild(l2); }
				}
				lab.appendChild(txt);
				group.appendChild(lab);
			});
			body.appendChild(group);
		}
		function sameTarget(a, b) {
			if (!a || !b || a.kind !== b.kind) return false;
			return a.kind === 'draft' || (a.obj && b.obj && a.obj.templateId === b.obj.templateId);
		}
		/** 編成セットの小窓の見出し「編成セット 3/10」（保存済みの数／上限。無題は数えない） */
		function setListTitleHtml() {
			return '編成セット<span class="usd-setlist-count" data-usd-el="set-count">' + ensureUserData().templates.length + '/' + TEMPLATE_LIMIT + '</span>';
		}
		/**
		 * 名前の入力の止め方。block＝保存を押せない、msg＝欄の下に出す一言（無ければ ''）。
		 * 10/10（名前を付けて保存のときだけ）→ 空 → 同じ名前（名前を変えるときは、いまのセット自身は除く）の順
		 */
		function setNameProblemOf(value, mode) {
			const data = ensureUserData();
			if (mode === 'save' && data.templates.length >= TEMPLATE_LIMIT) return { block: true, msg: 'セットは' + TEMPLATE_LIMIT + '件までです。削除してから保存してください。' };
			const v = String(value || '').trim();
			if (!v) return { block: true, msg: '' };
			const curId = currentTemplateId() || '';
			if (data.templates.some(t => !(mode === 'rename' && t.templateId === curId) && String(t.name || '').trim() === v)) return { block: true, msg: '同じ名前のセットがあります。別の名前にしてください。' };
			return { block: false, msg: '' };
		}
		/** 小窓を開いたまま、中身だけ描き直す（入力の囲みの開け閉め） */
		function refillSetList(focusEl) {
			if (!skillInfoUi || !skillInfoCur || skillInfoCur.key !== 'set-list:' + draftScopeKey) return;
			skillInfoUi.body.textContent = '';
			fillSetList(skillInfoUi.body);
			const f = focusEl ? q(skillInfoUi.body, focusEl) : null;
			if (f) focusNoScroll(f);
		}
		/** 入力の囲みを開く（mode: 'save'＝名前を付けてセットを保存／'rename'＝セット名を変更。変更は今の名前から） */
		function openSetListEdit(mode) {
			const t = currentTarget();
			setListEdit = { mode: mode, value: mode === 'rename' && t.kind === 'template' ? String(t.obj.name || '') : '' };
			refillSetList('set-name-input');
			const input = skillInfoUi ? q(skillInfoUi.body, 'set-name-input') : null;
			if (input) input.setSelectionRange(input.value.length, input.value.length);
		}
		/** Esc・キャンセル: 入力の囲みだけを閉じる（小窓は開いたまま）。閉じたときは true（openPopover の onEscape） */
		function closeSetListEdit() {
			if (!setListEdit) return false;
			const mode = setListEdit.mode;
			setListEdit = null;
			refillSetList(mode === 'save' ? 'set-save-open' : 'set-rename-open');
			return true;
		}
		/** 入力の囲みの「保存」（Enter も同じ）。止める条件に当たるときは何もしない */
		function commitSetListEdit() {
			if (!setListEdit) return;
			const input = skillInfoUi ? q(skillInfoUi.body, 'set-name-input') : null;
			const value = input ? input.value : setListEdit.value;
			const mode = setListEdit.mode;
			if (setNameProblemOf(value, mode).block) return;
			const v = String(value).trim();
			setListEdit = null;
			closeSkillInfo();
			if (mode === 'save') { saveCurrent(v); return; }
			// 名前の変更: 付いている①の編成の名前も同じにする
			const target = currentTarget();
			if (target.kind !== 'template') return;
			target.obj.name = v;
			target.obj.updatedAt = nowIso();
			const r = setRosterOfTemplate(target.obj);
			if (r) { r.name = v; r.updatedAt = nowIso(); }
			saveUserData();
			nameEdit = null;
			render();
			fireSelection();
			fireChange();
		}
		/** 虫眼鏡の小窓。4つの入口を縦に並べる。1つを押すと小窓を閉じて、それぞれの画面へ */
		function fillEntrySearch(body) {
			const list = infoEl('div', 'usd-entry-search');
			list.setAttribute('data-usd-el', 'entry-search-list');
			list.innerHTML = entryPickHtml();
			const passiveAdded = q(list, 'passive-added');
			if (passiveAdded) {
				const n = countPassiveSkills(editingSkillIds());
				passiveAdded.hidden = n === 0;
				passiveAdded.textContent = String(n);
			}
			list.addEventListener('click', (e) => {
				const b = e.target.closest ? e.target.closest('[data-usd-act]') : null;
				if (!b || !list.contains(b)) return;
				closeSkillInfo();
				onTmAct(b, b.dataset.usdAct);
			});
			body.appendChild(list);
			refreshIcons();
		}
		/**
		 * 編成セットの小窓（ラジオで切り替え・無題（新規）・選んだセットの操作）:
		 *   無題を選んでいるとき …「名前を付けてセットを保存」（入力欄・キャンセル・保存の囲みを開く）と、小さく「空にする」（無題の①②の下書きを空にする）
		 *   保存済みを選んでいるとき …「セット名を変更」（同じ囲み。今の名前から）と「削除」
		 */
		function fillSetList(body) {
			const data = ensureUserData();
			const curId = currentTemplateId() || '';
			const full = data.templates.length >= TEMPLATE_LIMIT;
			const group = infoEl('div', 'usd-link-list');
			group.setAttribute('role', 'radiogroup');
			group.setAttribute('aria-label', 'セット');
			group.setAttribute('data-usd-el', 'set-list');
			const items = [{ id: '', name: '無題（新規）' }].concat(data.templates.map(t => ({ id: t.templateId, name: t.name || '（名称未設定）' })));
			items.forEach(o => {
				const on = o.id === curId;
				const blocked = !o.id && full && !on;   // 上限のときは「＋新規」へ移れない
				const lab = infoEl('label', 'usd-link-opt' + (on ? ' usd-link-opt--on' : '') + (blocked ? ' usd-link-opt--off' : ''));
				const input = infoEl('input');
				input.type = 'radio';
				input.name = 'usd-set-list';
				input.value = o.id;
				input.checked = on;
				input.disabled = blocked;
				input.setAttribute('data-usd-el', 'set-radio');
				input.addEventListener('change', () => {
					if (!input.checked) return;
					closeSkillInfo();
					selectTab(o.id || DRAFT_SELECTION_ID);
				});
				lab.appendChild(input);
				lab.appendChild(infoEl('span', 'usd-link-name', o.name));
				group.appendChild(lab);
			});
			body.appendChild(group);
			if (full) {
				const warn = infoEl('p', 'usd-roster-warn', 'セットは' + TEMPLATE_LIMIT + '件までです。新しく作るには、いまのセットを削除してください。');
				warn.setAttribute('data-usd-el', 'limit-notice');
				body.appendChild(warn);
			}
			const mk = (cls, text, el, onClick) => {
				const b = infoEl('button', cls, text);
				b.type = 'button';
				b.setAttribute('data-usd-el', el);
				b.addEventListener('click', onClick);
				return b;
			};
			const row = infoEl('div', 'usd-setlist-ops');
			const editing = setListEdit;
			// 削除（保存済み＝そのセットを①②ごと削除）と空にする（無題＝①②の下書きを空にする）は、同じ処理・同じ確認
			const askReset = () => { closeSkillInfo(); askResetTab(); };
			if (!curId) {
				if (!editing) {
					row.appendChild(mk('usd-setlist-clear', 'リセット', 'set-clear', askReset));
					row.appendChild(mk('uma-btn uma-btn--primary', '名前を付けてセットを保存', 'set-save-open', () => openSetListEdit('save')));
				}
			} else {
				if (!editing) row.appendChild(mk('uma-btn uma-btn--secondary', 'セット名を変更', 'set-rename-open', () => openSetListEdit('rename')));
				row.appendChild(mk('uma-btn uma-btn--danger', '削除', 'set-delete', askReset));
			}
			if (row.firstChild) body.appendChild(row);
			if (!editing) return;
			// 入力の囲み（入力欄・一言・キャンセル・保存）。Enter＝保存、Esc・キャンセル＝この囲みだけを閉じる
			const box = infoEl('div', 'usd-setname-box');
			box.setAttribute('data-usd-el', 'set-name-box');
			box.setAttribute('data-mode', editing.mode);
			const title = editing.mode === 'save' ? '名前を付けてセットを保存' : 'セット名を変更';
			const label = infoEl('label', 'usd-setname-label', title);
			const inputId = uid('usdsetname');
			label.setAttribute('for', inputId);
			const input = infoEl('input', 'usd-setname-input');
			input.type = 'text';
			input.id = inputId;
			input.value = editing.value;
			input.placeholder = 'セットの名前';
			input.setAttribute('data-usd-el', 'set-name-input');
			const msg = infoEl('p', 'usd-setname-msg');
			msg.setAttribute('data-usd-el', 'set-name-msg');
			msg.setAttribute('role', 'status');
			const btns = infoEl('div', 'usd-setname-btns');
			const cancel = mk('uma-btn uma-btn--secondary', 'やめる', 'set-name-cancel', () => closeSetListEdit());
			const save = mk('uma-btn uma-btn--primary', '保存', 'set-name-save', () => commitSetListEdit());
			const check = () => {
				const p = setNameProblemOf(input.value, editing.mode);
				save.disabled = p.block;
				msg.textContent = p.msg;
				msg.hidden = !p.msg;
			};
			input.addEventListener('input', () => { if (setListEdit) setListEdit.value = input.value; check(); });
			input.addEventListener('keydown', (e) => {
				if (e.key !== 'Enter' || e.isComposing) return;
				e.preventDefault();
				commitSetListEdit();
			});
			btns.appendChild(cancel);
			btns.appendChild(save);
			box.appendChild(label);
			box.appendChild(input);
			box.appendChild(msg);
			box.appendChild(btns);
			body.appendChild(box);
			check();
		}

		function renderNameRow() {
			const target = currentTarget();
			if (nameInput) nameInput.value = target.kind === 'template' ? (target.obj.name || '') : (draftScope.name || '');
			const dup = q(container, 'dup-btn');
			const del = q(container, 'del-btn');
			if (dup) dup.hidden = target.kind !== 'template';
			if (del) del.hidden = target.kind !== 'template';
			// grouped の「複製」の行（保存済みを選んでいるときだけ）
			const actions = q(container, 'tm-actions');
			if (actions) actions.hidden = target.kind !== 'template';
		}

		/* ------------------------------------------------------------
		 * 「本育成編成」。grouped で、編成パネル（①）があるときだけ使う。相手の編成の●（その編成の絞り込みの決まりで数えた、
		 * 本育成で得るスキル）は、因子セットで追加できなくする（追加の一覧でグレーアウトして残す。pickerHiddenIds）。
		 * setBased（special の②）では、相手は常に同じセットの①で、選ぶ小窓は無い。以下は setBased でないとき:
		 *   - ボタンを押すと、**保存した編成の一覧**を小窓で出す（先頭は「なし」）
		 *   - 保存はセットごと（template.baseRosterId / ドラフトの baseRosterId＝編成の rosterId。選んだときだけ書く・触らなければ足さない・
		 *     読み込み時に補わない）。指す編成が無くなっていたら対象なしとして扱い、保存値は書き換えない
		 *   - 選んだ時点で、そのセットのスキルのうち本育成で得るものを外す（通知と「元に戻す」）。「なし」で対象を解除（外したスキルは戻らない）
		 *   - 選んだ編成の中身が後から変わっても自動では外さず、重なりの数だけ更新して小さく出す
		 * ------------------------------------------------------------ */
		/** 対象（ドラフト／テンプレート）に保存してある編成の rosterId（無ければ ''。指す先が在るかは確かめない） */
		function storedBaseRosterIdOf(target) {
			if (!target) return '';
			if (target.kind === 'draft') return typeof draftScope.baseRosterId === 'string' ? draftScope.baseRosterId : '';
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			return t && typeof t.baseRosterId === 'string' ? t.baseRosterId : '';
		}
		/** 対象が使っている保存済みの編成。指す先が無ければ null（対象なしとして扱う。保存値は書き換えない） */
		function linkedRosterOf(target) {
			// setBased: 相手は常に同じセットの①。下書きのセットは下書きの編成、保存済みは付いている編成（無ければ null＝①が空）
			if (setBased) {
				if (!target || target.kind === 'draft') return draftScopeKey ? loadDraftRoster(draftScopeKey) : null;
				return setRosterOfTemplate(ensureUserData().templates.find(x => x.templateId === target.obj.templateId));
			}
			const id = storedBaseRosterIdOf(target);
			return id ? findRoster(id) : null;
		}
		function writeBaseRosterId(target, rosterId) {
			if (target.kind === 'draft') {
				draftScope = persistDraft(draftScope.skillIds, draftScope.name, draftScope.tiers, draftScope.scopes, undefined, rosterId || null);
				return true;
			}
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			if (rosterId) t.baseRosterId = rosterId; else delete t.baseRosterId;
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		/** 選んだ編成の●（その編成の絞り込みの決まりで数えたもの）。編成パネルが無い画面・指す先が無いときは空 */
		// 引数は編成そのもの（下書きの編成には保存済みの id が無いため）
		function rosterSureIdsOf(r) {
			if (!grouped || !rosterPtSource || !r) return [];
			return rosterPtInputsOf(r).sureIds;
		}
		/** 選んだ編成で「取得しない」にしたスキル（いま●のものだけ）。追加の一覧では、本育成で得るものとは別の理由で選べなくする */
		function rosterOffIdsOf(r) {
			if (!grouped || !rosterPtSource || !r) return [];
			return rosterPtInputsOf(r).offIds;
		}
		/** 追加の一覧で選べなくするスキル（対象があるセットを編集しているときだけ）。モーダルが開いていれば描き直す。 */
		function applyRosterHidden() {
			const linked = linkedRosterOf(currentTarget());
			// 同じものとして扱うスキルの組の相手も「本育成で得るスキル」にする（右回り○を①で得るなら右回りの目覚めも。逆も同じ。組のデータが読めていなければ、組は見ない）
			// setBased では、①での合計のヒントLv が低い白（rosterLowHintWhiteIdsOf）は選べる。組の相手は、選べないスキルの相手だけを足す
			// 本育成編成なしのときは、①で得るスキルを選べなくしない（①を使わない）
			const planOn = linked && !(setBased && isNoPlanRoster(linked));
			const sure = planOn ? (setBased ? withEquivalents(grouped && rosterPtSource ? rosterFixedSureIdsOf(rosterPtInputsOf(linked)) : []) : rosterSureIdsOf(linked)) : [];
			const off = planOn ? rosterOffIdsOf(linked).filter(id => sure.indexOf(id) === -1) : [];
			const next = sure.concat(off);
			// セットのレース条件（special の②＝setBased だけ。Deck 単体ページでは効かせない）
			const race = setBased && linked ? raceOfRoster(linked) : null;
			// ①の絞り込み（special の②だけ。①の述語 filterPredicateOf と同じ材料）。絞り込んでいなければ null
			const rsel = setBased && linked ? resolvedFilterOf(linked) : {};
			const rfilter = Object.keys(rsel).length > 0 ? { sel: rsel, target: raceLockedTargetOf(race) } : null;
			const changed = next.length !== pickerHiddenIds.length || next.some((id, i) => id !== pickerHiddenIds[i])
				|| off.length !== pickerOffIds.length || off.some((id, i) => id !== pickerOffIds[i])
				|| JSON.stringify(race) !== JSON.stringify(pickerRace)
				|| JSON.stringify(rfilter) !== JSON.stringify(pickerRosterFilter);
			pickerHiddenIds = next;
			pickerOffIds = off;
			pickerRace = race;
			pickerRosterFilter = rfilter;
			if (changed) { renderPickerResults(); renderPasteReport(); }
		}
		function renderRosterLink() {
			const el = q(container, 'roster-link');
			if (!el) return;
			if (!grouped || !rosterPtSource) { el.hidden = true; el.innerHTML = ''; return; }
			const target = currentTarget();
			// setBased の［継承固有｜種数｜Lv］［共通スキルのヒントLv｜Lv］は合計の行（renderSetHead）にあり、設定の枠の行は無い
			if (setBased) { el.hidden = true; el.innerHTML = ''; return; }
			const linked = linkedRosterOf(target);
			const sure = new Set(linked ? rosterSureIdsOf(linked) : []);
			const offSet = new Set(linked ? rosterOffIdsOf(linked) : []);
			const overlap = linked ? (skillIdsOf(target) || []).filter(id => sure.has(id)).length : 0;
			const offIn = linked ? (skillIdsOf(target) || []).filter(id => offSet.has(id)).length : 0;
			// 対象なし＝輪郭だけ（aria-pressed=false）。対象あり＝暗い塗り（aria-pressed=true）。
			// 共有の .uma-btn--secondary は使わない（その :hover が押している状態の暗い地を上書きして、白い文字が白地に消える）
			// 元データが使えないとき（読み込み中・失敗）と、編成を選んでいないときは「本育成編成」だけ
			const name = linked ? (linked.name || '（名称未設定）') : '';
			const sum = linked ? rosterPtSummaryOf(linked) : null;
			// 編成の名前は出さない。「本育成編成：切れ者_7,993 Pt」（状態が「なし」なら「本育成編成：7,993 Pt」）。名前は title と aria-label に入れる
			const label = linked && sum
				? '本育成編成：' + (sum.statusLabel ? sum.statusLabel + '_' : '') + formatPtNumber(sum.total) + ' Pt'
				: '本育成編成';
			const fullLabel = linked ? label + '（' + name + '）' : label;
			// 右隣に「継承固有」（種類・ヒントLv）。ボタンと同じ1行に収め、収まらない幅ではこの行だけ横に送る（縦には増やさない）
			const uq = resolveInheritedUnique(inheritedUniqueOf(target), skillPtData.rules);
			const optList = (list, cur, fmt) => list.map(v => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + fmt(v) + '</option>').join('');
			let h = '<div class="usd-roster-linkrow usd-hscroll" data-usd-no-trim="1" data-usd-el="roster-link-row">'
				// setBased: 「本育成編成」のボタンと小窓は無い（相手は常に同じセットの①）
				+ (setBased ? '' : '<button type="button" class="usd-roster-linkbtn" data-usd-act="roster-link" data-usd-el="roster-link-btn"'
				+ ' aria-pressed="' + (linked ? 'true' : 'false') + '" aria-haspopup="dialog" aria-expanded="false" title="' + esc(fullLabel) + '" aria-label="' + esc(fullLabel) + '">'
				+ '<span class="usd-roster-linkname">' + esc(label) + '</span></button>')
				+ '<span class="usd-uniq" role="group" aria-label="継承固有" data-usd-el="uniq">'
				+ '<span class="usd-uniq-label">継承固有</span>'
				+ '<select class="usd-uniq-sel" data-usd-act="uniq-count" data-usd-el="uniq-count" aria-label="継承固有の種類">' + optList(inheritedUniqueCountChoices(), uq.count, v => v + '種') + '</select>'
				+ '<select class="usd-uniq-sel" data-usd-act="uniq-level" data-usd-el="uniq-level" aria-label="継承固有のヒントLv">' + optList(inheritedUniqueLevelChoices(skillPtData.rules), uq.hintLevel, v => 'Lv' + v) + '</select>'
				+ '</span></div>';
			if (overlap > 0) h += '<span class="usd-roster-note" data-usd-el="roster-link-overlap">このセットには、本育成で得るスキルが' + overlap + '種含まれています</span>';
			// 取得しないにしたスキルがセットに入っているとき（自動では外さない）。0種なら出さない
			if (offIn > 0) h += '<span class="usd-roster-note" data-usd-el="roster-link-off">このセットには、本育成編成で不要にしたスキルが' + offIn + '種含まれています</span>';
			el.hidden = false;
			el.innerHTML = h;
			scanEntryRows();
		}
		/** 保存した編成の一覧の小窓（ラジオ。先頭は「なし」）。未保存の「＋新規」の編成は出さない */
		function fillRosterLinkList(body) {
			const cur = linkedRosterOf(currentTarget());
			const note = infoEl('p', 'usd-roster-note', '保存した編成から選べます');
			note.setAttribute('data-usd-el', 'link-note');
			body.appendChild(note);
			const group = infoEl('div', 'usd-link-list');
			group.setAttribute('role', 'radiogroup');
			group.setAttribute('aria-label', '本育成編成');
			group.setAttribute('data-usd-el', 'link-list');
			const opts = [{ id: '', name: 'なし' }].concat(listRosters().map(r => ({ id: r.rosterId, name: r.name || '（名称未設定）' })));
			opts.forEach(o => {
				const on = (cur ? cur.rosterId : '') === o.id;
				const lab = infoEl('label', 'usd-link-opt' + (on ? ' usd-link-opt--on' : ''));
				const input = infoEl('input');
				input.type = 'radio';
				input.name = 'usd-roster-link';
				input.value = o.id;
				input.checked = on;
				input.setAttribute('data-usd-el', 'link-radio');
				input.addEventListener('change', () => {
					if (!input.checked) return;
					closeSkillInfo();
					applyRosterLink(o.id);
				});
				lab.appendChild(input);
				lab.appendChild(infoEl('span', 'usd-link-name', o.name));
				group.appendChild(lab);
			});
			body.appendChild(group);
		}
		function openRosterLinkPopover(btn) {
			openPopover({ key: 'roster-link:' + draftScopeKey, title: '本育成編成', build: fillRosterLinkList, btn: btn, opener: btn, refocus: '[data-usd-act="roster-link"]' });
		}
		/** 小窓で編成（または「なし」）を選んだとき。選んだ編成の●を、そのセットから外す（いまの処理・同じ Undo・通知）。「なし」は対象を解除するだけ */
		function applyRosterLink(rosterId) {
			const target = currentTarget();
			if (!writeBaseRosterId(target, rosterId)) return;
			if (rosterId) {
				const sure = new Set(rosterSureIdsOf(findRoster(rosterId)));
				const before = skillIdsOf(target) || [];
				const drop = before.filter(id => sure.has(id));
				if (drop.length > 0) {
					const prev = snapshot(before);
					const prevTiers = snapshot(tiersOf(target));
					const text = '本育成編成で得るため、' + getSkillName(drop[0]) + (drop.length > 1 ? 'ほか' + (drop.length - 1) + '種' : '') + 'を因子周回から外しました';
					pushUndo({
						scope: 'list',
						doneLabel: text,
						undoneLabel: '外した' + drop.length + '種を因子周回に戻しました',
						available: whileOpen(target),
						probe: () => probeOf(skillIdsOf(target)),
						apply: () => {
							if (!writeSkillIds(target, snapshot(prev), snapshot(prevTiers))) return false;
							picker.excludeIds = picker.excludeIds.concat(prev.filter(id => picker.excludeIds.indexOf(id) === -1));
							afterEditingSkillsChanged(target);
							return true;
						}
					});
					if (writeSkillIds(target, before.filter(id => !sure.has(id)), tiersWithout(prevTiers, drop))) {
						picker.excludeIds = picker.excludeIds.filter(id => drop.indexOf(id) === -1);
					}
				}
			}
			afterEditingSkillsChanged(target);
		}
		/**
		 * ②の必要スキルPt の計算。必要スキルPt の表示と、②の各行の Pt が同じ結果を使う。
		 * 相手の編成があるセットは、その編成の本育成（①の「X Pt/N種」と同じ値）。無いセットは、編成の Pt を 0 として数える。
		 * 出せない画面（Deck 単体ページ・編成パネルが無い画面）は null。元データが使えないときは { inp }（r は無い）。
		 */
		function factorPtState(target, over) {
			if (!grouped || !rosterPtSource) return null;
			const linkedRoster = over || linkedRosterOf(target);
			// 本育成編成なしのときは①を計算に入れない（切れ者・勉強家の割引も、①で取得の扱いも無い）
			const noPlan = setBased && isNoPlanRoster(linkedRoster);
			const inp = linkedRoster && !noPlan ? rosterPtInputsOf(linkedRoster) : emptyRosterPtInputs();
			if (inp.status !== 'ok') return { inp: inp };
			const allIds = skillIdsOf(target) || [];
			// setBased: ①で得るスキル（①の表に出ている●でオンのもの）は②の Pt と種に数えない（因子セットから除いて計算する。自動では外さない）
			// ただし①での合計のヒントLv が低い白（inp.lowHintIds）は②でも数える（親で安くなったぶんが②の帯の差になる）
			const taken = setBased ? new Set(rosterFixedSureIdsOf(inp)) : new Set();
			const ids = allIds.filter(id => !taken.has(id));
			const rules = skillPtData.rules;
			const F = resolveParentHintLevel(parentHintLevelOf(target), rules);
			const plan = factorCirclePlan(target, inp, allIds, ids);
			const r = computeFactorSetPt({
				sources: inp.sources, rules: rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
				statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, enabledSkillIds: inp.enabledIds, offSkillIds: inp.offIds || [],
				factorSkillIds: plan.pricedIds(ids), tiers: plan.pricedTiers(tiersOf(target)), parentHintLevel: F, inheritedUnique: inheritedUniqueOf(target) || {}
			});
			const overlap = factorOverlapOf(r, inp, ids);
			return { noPlan: noPlan, inp: inp, ids: ids, takenIds: allIds.filter(id => taken.has(id)), rules: rules, F: F, r: r,
				circleCandidates: plan.candidates, circleOf: plan.circleOf, rowPts: factorRowPts(r, plan.circleOf, overlap, ids), plan: plan, overlap: overlap,
				rosterCircle: factorRosterCircleOf(inp, allIds, plan) };
		}
		/**
		 * ②の行のうち、①に関わる○。①の◎の候補（①の表で◎／○の切り替えが出る行。①で取得する○で、Lv を問わない。
		 * ②では差の行・「①で取得」の行になる）は、②の名前・説明の小窓・◎を○に変えるモードの切り替えを①の状態（roster.keepCircleIds）で出し、切り替えると①に書く。
		 * ②独自の候補（plan.candidates。②の keepCircleIds で決まる）とは決まりの上で重ならないが、重なったときは②独自の側を優先する。
		 * 計算（Pt・種数）は変えない（①の◎の状態は、もともと①の由来として②の計算に入っている）。返り値は { candidates: Map(○ → ◎), circleOf: Map(○ → ◎) }
		 */
		function factorRosterCircleOf(inp, allIds, plan) {
			const candidates = new Map(), circleOf = new Map();
			const rc = inp && inp.circleCandidates instanceof Map ? inp.circleCandidates : null;
			if (!setBased || !rc || rc.size === 0) return { candidates: candidates, circleOf: circleOf };
			const on = inp.circleOf instanceof Map ? inp.circleOf : new Map();
			allIds.forEach(id => {
				if (!rc.has(id) || (plan && plan.candidates.has(id))) return;
				candidates.set(id, rc.get(id));
				if (on.has(id)) circleOf.set(id, on.get(id));
			});
			return { candidates: candidates, circleOf: circleOf };
		}
		/**
		 * ①と②の両方にあるスキル。Map(②の id → 'sure'〔①で取得する・ヒントLv が低い白〕／'prev'〔①の前段として数えている〕)。並びは②の並び。
		 * 'sure' は見出しの種数で1種に数える（①の種にも②の種にも入っているため）。'prev' は①の種に入っていないので引かない
		 */
		function factorOverlapOf(r, inp, ids) {
			const out = new Map();
			if (!setBased || !r || !r.ok) return out;
			const low = new Set((inp && inp.lowHintIds) || []);
			const prev = new Set(r.rosterPrevIds || []);
			ids.forEach(id => { if (low.has(id)) out.set(id, 'sure'); else if (prev.has(id)) out.set(id, 'prev'); });
			return out;
		}
		/**
		 * ②の◎。②の○のうち、上の段の◎（circleUpOf）が引けるものは、Pt を数えるときだけ◎に差し替える
		 * （①と同じ数え方。○のヒントLv はそのまま＝◎の根の○に親の Lv が乗り、○は「前段として必要」に数える）。
		 * 種数・ids・takenIds・①との重なり・②の検索の範囲・③の表とコピー・Deck の記録・結合画像は○のまま（ここで差し替えるのは計算に渡す id だけ）。
		 * 候補から外すもの: 上の段の◎が (a) ②にもある／(b) ①の計算の由来にある・①で取得する／(c) ①の前段にある（①が「金←◎←○」の金を取るとき）。
		 * 2つの○が同じ◎を指すときは、先に出た○だけを候補にする（二重に差し替えない）。
		 * 利用者が○に戻したもの（セットの keepCircleIds）は◎として数えない。setBased（special の②）だけ。
		 */
		function factorCirclePlan(target, inp, allIds, ids) {
			const candidates = new Map(), circleOf = new Map();
			const out = {
				candidates: candidates, circleOf: circleOf,
				pricedIds: (list) => circleOf.size === 0 ? list : list.map(id => circleOf.get(id) || id),
				pricedTiers: (tiers) => {
					if (circleOf.size === 0) return tiers;
					const t = Object.assign({}, tiers);
					circleOf.forEach((up, o) => { t[up] = tierOf(tiers, o); });
					return t;
				}
			};
			if (!setBased || ids.length === 0) return out;
			const ups = [];
			ids.forEach(id => { const up = circleUpOf(id); if (up) ups.push([id, up]); });
			if (ups.length === 0) return out;
			const inSet = new Set(allIds);
			const rosterIds = new Set((inp.sources || []).map(s => s && s.skillId).concat(inp.sureIds || []));
			// ①の前段（①の計算の「前段として必要」）。①に中身があるときだけ数える
			let rosterPrev = null;
			const rosterPrevIds = () => {
				if (rosterPrev) return rosterPrev;
				rosterPrev = new Set();
				if ((inp.sources || []).length === 0) return rosterPrev;
				const pr = computeRosterPt({ sources: inp.sources, rules: skillPtData.rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
					statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, offSkillIds: inp.offIds || [] });
				if (pr.ok && Array.isArray(pr.prevItems)) pr.prevItems.forEach(it => rosterPrev.add(it.skillId));
				return rosterPrev;
			};
			const keep = new Set(keepCircleIdsOf({ keepCircleIds: factorKeepCircleIdsOf(target) }));
			const usedUp = new Set();
			// ①で取得する○（ヒントLv が低いので②にも入れられるもの）は◎の候補にしない（◎で数えるかは①の切り替え1か所で決める）
			const rosterSure = new Set(inp.sureIds || []);
			ups.forEach(([id, up]) => {
				if (rosterSure.has(id)) return;
				if (inSet.has(up) || rosterIds.has(up) || usedUp.has(up) || rosterPrevIds().has(up)) return;
				usedUp.add(up);
				candidates.set(id, up);
				if (!keep.has(id)) circleOf.set(id, up);
			});
			return out;
		}
		/**
		 * ②の行の Pt（○の id → { pt, base, hintLevel }）。◎として数える行は「◎の Pt ＋ 前段の○の Pt」（①の circleComboOf と同じ合算。帯の数＝行の Pt の和を保つ）。
		 * どちらかが見つからない・未収録のときは◎の値だけ。ほかの行は計算の値（skillPts）のまま
		 */
		function factorRowPts(r, circleOf, overlap, rowIds) {
			const out = new Map();
			if (!r || !r.ok) return out;
			r.skillPts.forEach((x, id) => out.set(id, x));
			circleOf.forEach((up, o) => {
				const u = r.skillPts.get(up), p = r.prevPts ? r.prevPts.get(o) : null;
				// 差し替えた◎の行は○の id で引く（◎の id を②に入れていないことは候補の決まりで保証される）
				out.delete(up);
				if (!u) return;
				if (p && u.pt !== null && p.pt !== null && u.base !== null && p.base !== null) out.set(o, { pt: u.pt + p.pt, base: u.base + p.base, hintLevel: u.hintLevel });
				else out.set(o, u);
			});
			// ①と②の両方にあるスキル（overlap）の行は、②に入れたことで変わったぶん（②の額 − ①の額）を出す（行の Pt の和＝②の帯を保つ）。
			// 額は系列の根でまとめる（①の◎に上げた行・前段の○も、根の L に親の Lv が乗って安くなるため）。②のほかの行が数えている項目はまとめに入れない。
			// 同じ根の重なりが2つ以上あるときは、先の行にまとめて出し、後の行は 0。どれかが Pt 未収録なら差を出さない（行は「Pt 未収録」）
			if (overlap && overlap.size > 0) {
				const rootOf = (skillPtData.stepUp && typeof skillPtData.stepUp.rootOf === 'function') ? skillPtData.stepUp.rootOf : (id => id);
				const other = new Set();
				(rowIds || []).forEach(id => { if (overlap.has(id)) return; other.add(id); if (circleOf.has(id)) other.add(circleOf.get(id)); });
				const sumOf = (rows, g) => {
					let s = 0, ok = true;
					rows.forEach(x => { if (x.rootSkillId !== g || other.has(x.skillId)) return; if (x.pt === null || x.pt === undefined) ok = false; else s += x.pt; });
					return ok ? s : null;
				};
				// 行の値に入れた項目（①の側・②の側）をそのまま持たせる（マイナスの行の小窓が、行と同じ項目から文面を作る）
				const partsOf = (rows, g) => rows.filter(x => x.rootSkillId === g && !other.has(x.skillId)).map(x => Object.assign({}, x));
				const usedRoot = new Set();
				overlap.forEach((kind, id) => {
					const x = out.get(id);
					const g = rootOf(id);
					const first = !usedRoot.has(g);
					usedRoot.add(g);
					const rosterPt = first ? sumOf(r.rosterRootRows || [], g) : 0, factorPt = first ? sumOf(r.widestRootRows || [], g) : 0;
					const base = x ? x.base : null;
					if (base === null || base === undefined || rosterPt === null || factorPt === null) { out.set(id, { pt: null, base: null, hintLevel: x ? x.hintLevel : null, overlap: kind }); return; }
					out.set(id, { pt: factorPt - rosterPt, base: base, hintLevel: x.hintLevel, overlap: kind, rosterPt: rosterPt, factorPt: factorPt,
						rosterParts: first ? partsOf(r.rosterRootRows || [], g) : [], factorParts: first ? partsOf(r.widestRootRows || [], g) : [] });
				});
			}
			return out;
		}
		/** ②の行・脚質オススメの行の Pt の文字。①と重なる行は差なので、負の数は「−60 Pt」 */
		function factorRowPtText(x) {
			if (!x) return '';
			if (x.base === null) return 'Pt 未収録';
			if (x.base === 0) return 'Pt 不要';
			return (x.pt < 0 ? '−' + Math.abs(x.pt) : String(x.pt)) + ' Pt';
		}
		/**
		 * ②のマイナスの行の小窓の中身。行の値に入れた項目（factorRowPts の rosterParts・factorParts）から作るので、
		 * 小窓の「= −N Pt」は行の値と同じになる。作れない行は null（押せる見た目も付けない）。
		 * 返り値: { skillId, kind: 'level'（①でそのスキルを取得）｜'prev'（①で取る上位のスキルの前段）｜'circle'（①で◎に上げた○。○と◎の合算）,
		 *   lowerId, upperId, rosterLv, factorLv, upperLv, rosterPt, factorPt, diff,
		 *   groups: [{ memberKey, label, lines: [{ lowerLv, upperLv }] }]（①の由来。メンバーごと・編成の並び）, routeCount, sumLv（由来が2つ以上のときの合計） }
		 * 作れない例: Pt がマイナスでない（同じ系列の2つ目の行は 0）・①の側と②の側で項目の顔ぶれが違う・項目の Lv が揃わない・
		 * 由来が見つからない・由来の Lv の合計が計算の Lv と合わない・上の3つの形のどれでもない
		 */
		function factorOverlapDetailOf(st, id) {
			if (!st || !st.r || !st.r.ok || !st.rowPts || !st.inp) return null;
			const x = st.rowPts.get(id);
			if (!x || !x.overlap || typeof x.pt !== 'number' || !(x.pt < 0) || typeof x.rosterPt !== 'number' || typeof x.factorPt !== 'number') return null;
			const rp = x.rosterParts || [], fp = x.factorParts || [];
			if (rp.length === 0 || fp.length !== rp.length) return null;
			const idsOf = (list) => list.map(p => p.skillId).sort().join('\n');
			if (idsOf(rp) !== idsOf(fp)) return null;
			const sameLv = (list) => list.every(p => isNonNegInt(p.hintLevel) && p.hintLevel === list[0].hintLevel) ? list[0].hintLevel : null;
			const rosterLv = sameLv(rp), factorLv = sameLv(fp);
			if (rosterLv === null || factorLv === null) return null;
			const items = rp.filter(p => !p.prev), prevs = rp.filter(p => p.prev);
			let kind, lowerId, upperId = null, routeId;
			if (rp.length === 1 && items.length === 1) { kind = 'level'; lowerId = items[0].skillId; routeId = lowerId; }
			else if (rp.length === 1 && prevs.length === 1 && (prevs[0].neededFor || []).length === 1) { kind = 'prev'; lowerId = prevs[0].skillId; upperId = prevs[0].neededFor[0]; routeId = upperId; }
			else if (rp.length === 2 && items.length === 1 && prevs.length === 1 && (prevs[0].neededFor || []).indexOf(items[0].skillId) !== -1) {
				kind = 'circle'; lowerId = prevs[0].skillId; upperId = items[0].skillId; routeId = upperId;
			} else return null;
			if (lowerId !== id) return null;
			// ①の由来（計算に渡したもの＝①の表に出ている●）。Lv は computeRosterPt と同じ数え方（練習のヒント＝practiceHintLevel・育成ウマ娘＝umaHintLevel・イベント＝そのイベントの hintLevel。同じイベントは最大の1つ）
			const rules = st.rules || skillPtData.rules;
			const umaLv = st.inp.settings ? st.inp.settings.umaHintLevel : rules.umaHintLevelDefault;
			const seen = new Map();
			(st.inp.sources || []).forEach(s => {
				if (!s || s.skillId !== routeId || !s.sure) return;
				const lv = s.kind === 'hint' ? rules.practiceHintLevel : s.kind === 'uma' ? umaLv : (isNonNegInt(s.hintLevel) ? s.hintLevel : 0);
				const k = s.kind === 'hint' || s.kind === 'uma' ? s.kind + '|' + s.memberKey : 'ev|' + String(s.eventKey);
				const cur = seen.get(k);
				if (!cur || lv > cur.lv) seen.set(k, { memberKey: s.memberKey, lv: lv });
			});
			const routes = Array.from(seen.values());
			if (routes.length === 0) return null;
			const capped = Math.min(rules.hintLevelMax, routes.reduce((s, r) => s + r.lv, 0));
			let upperLv = null;
			if (kind === 'prev') {
				const up = (st.r.rosterRootRows || []).find(p => p.skillId === upperId && !p.prev);
				if (!up || !isNonNegInt(up.hintLevel) || up.hintLevel !== capped) return null;
				upperLv = up.hintLevel;
			} else {
				if (capped !== rosterLv) return null;
				if (kind === 'circle') upperLv = rosterLv;
			}
			const members = st.inp.members || [];
			const order = (k) => { const i = members.findIndex(m => m.key === k); return i === -1 ? members.length : i; };
			const groups = [];
			routes.slice().sort((a, b) => order(a.memberKey) - order(b.memberKey)).forEach(r => {
				let g = groups.find(x => x.memberKey === r.memberKey);
				if (!g) {
					const m = members.find(mm => mm.key === r.memberKey);
					if (!m || !m.label) return;
					g = { memberKey: r.memberKey, label: m.label, lines: [] };
					groups.push(g);
				}
				g.lines.push({ lowerLv: kind === 'prev' ? rosterLv : r.lv, upperLv: kind === 'prev' || kind === 'circle' ? r.lv : null });
			});
			const routeCount = groups.reduce((s, g) => s + g.lines.length, 0);
			if (routeCount !== routes.length) return null;
			return { skillId: id, kind: kind, lowerId: lowerId, upperId: upperId, rosterLv: rosterLv, factorLv: factorLv, upperLv: upperLv,
				rosterPt: x.rosterPt, factorPt: x.factorPt, diff: x.pt, groups: groups, routeCount: routeCount, sumLv: kind === 'prev' ? rosterLv : capped };
		}
		/** ②のマイナスの行の小窓。題はスキル名。①の由来（カード名の行＋スキルの行）と、②で因子化したときの差 */
		function fillFactorOverlapInfo(body, id) {
			const d = factorOverlapDetailOf(factorPtState(currentTarget()), id);
			if (!d) { body.appendChild(infoEl('p', 'usd-info-desc--pending', 'Pt のデータを読み込めませんでした')); return; }
			const fmt = formatPtNumber;
			const box = infoEl('div', 'usd-ovp');
			box.setAttribute('data-usd-el', 'overlap-info');
			box.setAttribute('data-kind', d.kind);
			const skillLine = (lowerLv, upperLv) => getSkillName(d.lowerId) + '　ヒントLv' + lowerLv + (d.upperId ? '（' + getSkillName(d.upperId) + '　ヒントLv' + upperLv + '）' : '');
			d.groups.forEach((g, i) => {
				const h = infoEl('p', 'usd-ovp-card' + (i > 0 ? ' usd-ovp-card--next' : ''), (i === 0 ? '①' : '') + g.label);
				h.setAttribute('data-usd-el', 'overlap-card');
				box.appendChild(h);
				g.lines.forEach(l => {
					const p = infoEl('p', 'usd-ovp-line', skillLine(l.lowerLv, l.upperLv));
					p.setAttribute('data-usd-el', 'overlap-route');
					box.appendChild(p);
				});
			});
			if (d.routeCount > 1) {
				const s = infoEl('p', 'usd-ovp-sum', '合計　ヒントLv' + d.sumLv + (d.upperId ? '（' + getSkillName(d.upperId) + '　ヒントLv' + d.upperLv + '）' : ''));
				s.setAttribute('data-usd-el', 'overlap-sum');
				box.appendChild(s);
			}
			const h2 = infoEl('p', 'usd-ovp-head', '②因子周回で因子化');
			h2.setAttribute('data-usd-el', 'overlap-head2');
			box.appendChild(h2);
			// 折り返すなら矢印の前だけ（「= −N Pt」を途中で切らない）
			const calc = infoEl('p', 'usd-ovp-line usd-ovp-calc');
			calc.setAttribute('data-usd-el', 'overlap-calc');
			calc.setAttribute('data-diff', String(d.diff));
			calc.appendChild(infoEl('span', 'usd-ovp-nowrap', 'ヒントLv' + d.rosterLv + ' (' + fmt(d.rosterPt) + ' Pt)'));
			calc.appendChild(global.document.createTextNode(' '));
			const tail = infoEl('span', 'usd-ovp-nowrap', '→ ヒントLv' + d.factorLv + ' (' + fmt(d.factorPt) + ' Pt) = ');
			const diff = infoEl('strong', 'usd-ovp-diff', '−' + fmt(Math.abs(d.diff)) + ' Pt');
			diff.setAttribute('data-usd-el', 'overlap-diff');
			tail.appendChild(diff);
			calc.appendChild(tail);
			box.appendChild(calc);
			body.appendChild(box);
		}
		function openFactorOverlapPopover(btn) {
			const id = btn.getAttribute('data-skill-id');
			const key = 'factor-overlap:' + draftScopeKey + ':' + id;
			if (skillInfoCur && skillInfoCur.key === key) { closeSkillInfo(); return; }
			openPopover({ key: key, title: getSkillName(id), build: (body) => fillFactorOverlapInfo(body, id), btn: btn, opener: btn,
				refocus: '[data-usd-act="factor-overlap-info"][data-skill-id="' + id + '"]' });
		}
		/**
		 * セットの数字。**ここ1か所**で数える（①の帯・②の帯・見出しの帯・「?」がすべてこの値を読む）。
		 *   ②の Pt ＝ 継承固有 ＋ 共通スキル。
		 *   ②の種 ＝ 継承固有の種類数 ＋ 共通スキルの種（金と前段の白は1種）。**①で取得するスキルは②に数えない**（因子セットから除いて計算する。自動では外さない）。
		 *   見出しの合計 ＝ ① ＋ ②（Pt も種も。①で取得するものは②から除いてあるので、重複して数えない）。
		 * 共通スキルの Pt は、通常まで（＝すべて）を数えた累計から本育成編成と継承固有を引いた値（分類の割り振りに依らない）。
		 * 元データが使えないときは null。
		 */
		function setSummaryOf(target) {
			const st = factorPtState(target);
			if (!st || !st.r || !st.r.ok) return null;
			const r = st.r;
			const uq = resolveInheritedUnique(inheritedUniqueOf(target), st.rules);
			// 本育成編成なしのときは継承固有を数えない（「N種」は②のスキルの種だけ）
			const uniqPt = st.noPlan ? 0 : r.inheritedUniquePt, uniqKinds = st.noPlan ? 0 : uq.count;
			const commonPt = r.cuts[r.cuts.length - 1].total - r.roster.total - r.inheritedUniquePt;
			const commonKinds = countSkillKinds(st.ids);
			const linked = st.noPlan ? null : linkedRosterOf(target);
			const rs = linked ? rosterPtSummaryOf(linked) : null;
			const rosterPt = rs ? rs.total : 0;
			const rosterKinds = countSkillKinds((st.inp && st.inp.sureIds) || []);
			const factorPt = uniqPt + commonPt, factorKinds = uniqKinds + commonKinds;
			// ①で取得していて②にも入れた白（ヒントLv が低いもの）は、①の種にも②の種にも入っているので、見出しの種数で1種に数える（②の帯の種数には数える）
			const overlapSure = (st.ids || []).filter(id => st.overlap && st.overlap.get(id) === 'sure');
			const overlapKinds = overlapSure.length;
			// ①で取る金と、②にあるその前段の白は、見出しの合計の種数だけ1種に数える（①の帯・②の帯の種数は変えない。C-178）。
			// ①にもある白（overlapSure）は①の種で金と組になっている（countSkillKinds）ので、ここでは②の側から除く（二重に引かない）
			const crossPaired = countCrossPairedKinds((st.inp && st.inp.sureIds) || [], overlapKinds > 0 ? st.ids.filter(id => overlapSure.indexOf(id) === -1) : st.ids);
			return { noPlan: !!st.noPlan, rosterPt: rosterPt, rosterKinds: rosterKinds, statusLabel: rs ? rs.statusLabel : '',
				uniqPt: uniqPt, uniqKinds: uniqKinds, commonPt: commonPt, commonKinds: commonKinds,
				factorPt: factorPt, factorKinds: factorKinds, crossPaired: crossPaired, overlapKinds: overlapKinds, overlapSureIds: overlapSure,
				total: rosterPt + factorPt, totalKinds: rosterKinds + factorKinds - crossPaired - overlapKinds,
				// 継承固有のヒントLv と共通スキルのヒントLv（②の帯の選択欄と同じ解き方の値。結合画像の「理論値SP」の欄が写しに入れる）
				uniqLevel: uq.hintLevel, commonLevel: st.rules ? resolveParentHintLevel(parentHintLevelOf(target), st.rules) : null,
				takenIds: st.takenIds, unpricedCount: r.unpricedCount, st: st };
		}
		if (setBased) {
			// 本育成編成を over にしたときの合計（①＋②）。出せないときは null。保存はしない
			setTotalSource = function (over) {
				const st = factorPtState(currentTarget(), over);
				if (!st || !st.r || !st.r.ok) return null;
				const r = st.r, all = r.cuts[r.cuts.length - 1].total;
				return st.noPlan ? all - r.roster.total - r.inheritedUniquePt : all;
			};
		}
		/** ②の各行の Pt を描き直す。行の Pt は、必要スキルPt に数えている値（親由来のレベルと本育成編成の割引を反映したもの） */
		function renderPanelPts() {
			if (!grouped) return;
			const list = q(container, 'selected-list');
			const spans = list ? list.querySelectorAll('[data-usd-el="panel-pt"]') : [];
			if (spans.length === 0) return;
			const st = factorPtState(currentTarget());
			const taken = new Set(st && st.takenIds ? st.takenIds : []);
			spans.forEach(sp => {
				const id = sp.getAttribute('data-skill-id');
				// ①で得るスキル（●でオン）は②に数えない。行は薄くして、Pt の代わりに「①で取得」（自動では外さない）
				const panel = sp.closest ? sp.closest('.usd-panel') : null;
				if (panel) panel.classList.toggle('usd-panel--taken', taken.has(id));
				// ◎として数える行は◎＋前段の○の合算（rowPts）
				const x = !taken.has(id) && st && st.r && st.r.ok ? st.rowPts.get(id) : null;
				// 本育成編成なしのときは行の Pt も出さない（スキルPt の積み上げをしない）
				if (st && st.noPlan) { sp.textContent = ''; return; }
				// ①と重なる行の Pt は差。マイナスの Pt を押すと小窓（factorOverlapDetailOf が文面を作れる行だけ）
				const isOverlap = !!(x && x.overlap);
				if (panel) { if (isOverlap) panel.setAttribute('data-usd-overlap', x.overlap); else panel.removeAttribute('data-usd-overlap'); }
				if (taken.has(id)) { sp.textContent = '①で取得'; return; }
				const text = factorRowPtText(x);
				if (isOverlap && factorOverlapDetailOf(st, id)) {
					sp.textContent = '';
					const b = global.document.createElement('button');
					b.type = 'button';
					b.className = 'usd-panel-ptbtn';
					b.setAttribute('data-usd-act', 'factor-overlap-info');
					b.setAttribute('data-usd-el', 'panel-ptbtn');
					b.setAttribute('data-skill-id', id);
					b.setAttribute('aria-haspopup', 'dialog');
					b.setAttribute('aria-expanded', skillInfoCur && skillInfoCur.key === 'factor-overlap:' + draftScopeKey + ':' + id ? 'true' : 'false');
					b.setAttribute('aria-label', getSkillName(id) + ' ' + text + 'の内訳を開く');
					b.textContent = text;
					sp.appendChild(b);
				} else sp.textContent = text;
			});
			scanEntryRows();
		}
		/** 必要スキルPt の合計「合計：N Pt ?」。合計は「通常まで」の累計＝本育成編成 ＋ 継承固有 ＋ 超優先 ＋ 優先 ＋ 通常。（?）で内訳の小窓を開く */
		function ptTotalHtml(r, el) {
			const total = r.cuts[r.cuts.length - 1].total;
			return '<span class="usd-ptsum' + (el === 'pt-total-head' ? ' usd-ptsum--head' : '') + '" data-usd-el="' + el + '">合計：<strong data-usd-el="pt-total-num">' + formatPtNumber(total) + '</strong> Pt'
				+ '<button type="button" class="uma-help-btn" data-usd-act="pt-total-help" aria-haspopup="dialog" aria-expanded="false" aria-label="合計の内訳" title="合計の内訳">?</button></span>';
		}
		function fillPtTotalInfo(body) {
			const st = factorPtState(currentTarget());
			const line = (text, el) => { const p = infoEl('p', '', text); p.setAttribute('data-usd-el', el); body.appendChild(p); };
			if (!st || !st.r || !st.r.ok) { body.appendChild(infoEl('p', 'usd-info-desc--pending', 'Pt のデータを読み込めませんでした')); return; }
			const r = st.r, fmt = formatPtNumber;
			const parts = ['本育成編成 ' + fmt(r.roster.total) + (r.roster.prevTotal > 0 ? '（うち下位 ' + fmt(r.roster.prevTotal) + '）' : ''), '継承固有 ' + fmt(r.inheritedUniquePt)]
				.concat(r.cuts.map(c => tierLabel(c.tier) + ' ' + fmt(c.own)));
			line('合計 ＝ ' + parts.join(' ＋ '), 'info-total-formula');
			line(r.cuts.map(c => tierLabel(c.tier) + 'まで ' + fmt(c.total)).join('／'), 'info-total-cumulative');
		}
		/** 小窓の中身を作る関数から、段落ごとの文だけを取り出す（画面には出さない） */
		function popoverLines(fill) {
			const box = global.document.createElement('div');
			fill(box);
			return Array.from(box.querySelectorAll('p')).map(p => ({ text: p.textContent, el: p.getAttribute('data-usd-el') || '' }));
		}
		function openPtTotalPopover(btn) {
			openPopover({ key: 'pt-total:' + draftScopeKey, title: '必要スキルPtの合計', build: fillPtTotalInfo, btn: btn, opener: btn, refocus: '[data-usd-act="pt-total-help"]' });
		}
		/**
		 * ②因子周回の絞り込みの選択欄。①と同じ部品（rosterFilterRowHtml）で、値は同じセットの①（linkedRosterOf。applyRosterHidden と同じ）。
		 * ①が空のセットでも出す（選ぶと①の編成ができる）。描く中身が変わらなければ描き直さない（開いたセレクトを閉じない）。描き直したら、押していたセレクトにフォーカスを戻す
		 */
		let factorFilterHtml = '';
		function renderFactorFilter() {
			const el = q(container, 'factor-filter');
			if (!el) return;
			if (!rosterOutsideSink || typeof rosterOutsideSink.setFilter !== 'function') { el.hidden = true; el.innerHTML = ''; factorFilterHtml = ''; return; }
			const html = rosterFilterRowHtml(linkedRosterOf(currentTarget()) || {}, { el: 'factor-filter-row', act: 'factor-filter' });
			if (html === factorFilterHtml && !el.hidden) return;
			const active = global.document.activeElement;
			const axis = active && el.contains(active) ? active.getAttribute('data-axis') : null;
			factorFilterHtml = html;
			el.innerHTML = html;
			el.hidden = false;
			if (axis) focusNoScroll(el.querySelector('select[data-axis="' + axis + '"]'));
		}
		/**
		 * ②因子周回のサポートカード6枚のパネル。①のカードのタイルと同じ部品（rosterCardTileHtml）で、
		 * 中身は同じセットの①に保存してあるカード（roster.outsideOptions.cards。②の星取表の列と同じ並び。空きは後ろ）。育成ウマ娘の枠は無く、
		 * ①が2段組みになる幅（720px 以上）だけ、①の育成ウマ娘の枠と同じ位置・大きさの空白の領域を置く（何も描かない・押せない。CSS）。
		 * 描く中身が変わらなければ描き直さない
		 */
		let factorCardsHtml = '';
		function renderFactorCards() {
			const el = q(container, 'factor-cards');
			if (!el) return;
			if (!rosterOutsideSink || typeof rosterOutsideSink.pickCard !== 'function') { el.hidden = true; el.innerHTML = ''; factorCardsHtml = ''; return; }
			const cards = outsideOptionsOf(linkedRosterOf(currentTarget()) || {}).cards;
			let tiles = '';
			for (let i = 0; i < ROSTER_CARD_SLOTS; i++) {
				tiles += rosterCardTileHtml(i, cards[i] || '', { pickAct: 'factor-card-pick', pickEl: 'factor-card-pick', clearAct: 'factor-card-clear', clearEl: 'factor-card-clear', tileEl: 'factor-card-tile',
					nameEl: 'factor-card-name', nickEl: 'factor-card-nick', emptyName: 'サポカ', emptyAria: (i + 1) + '枚目：サポカを選ぶ', cardIdAttr: true, place: CARD_PLACE_FACTOR });
			}
			const html = '<div class="usd-roster-lower"><div class="usd-roster-sub usd-factor-cards-blank" data-usd-el="factor-cards-blank" aria-hidden="true"></div>'
				+ '<div class="usd-roster-sub"><div class="usd-roster-slots" data-usd-el="factor-card-slots" role="group" aria-label="②因子周回のサポカ">' + tiles + '</div></div></div>';
			if (html === factorCardsHtml && !el.hidden) return;
			factorCardsHtml = html;
			el.innerHTML = html;
			el.hidden = false;
		}
		/**
		 * ②のパネルのカードを直接選ぶ。①のカード選択の小窓（rosterOutsideSink.pickCard。オススメサポの残りの枠と同じ一覧＝SSR・SR）を開く。
		 * 選べないもの: ①と同じカード・②のほかの枠のカードと同じキャラクター（グループのカードはメンバー全員で見る）・育成ウマ娘と同じキャラクター（選ぶ小窓が知らせる）。
		 * ①と同じキャラクターの別のカードは選べる（オススメサポの候補と同じ決まり）
		 * 本育成編成なしのとき: ①のカードと育成ウマ娘は判定に使わない。②のほかの枠のカードと同じキャラクターは選べないまま
		 */
		function pickFactorCard(index) {
			if (!rosterOutsideSink || typeof rosterOutsideSink.pickCard !== 'function') return;
			const r = rosterOutsideSink.getRoster();
			const cards = outsideOptionsOf(r).cards;
			const others = cards.filter((id, k) => k !== index);
			const charas = [];
			others.forEach(id => outsideCharasOfCard(findCard(id)).forEach(n => { if (charas.indexOf(n) === -1) charas.push(n); }));
			rosterOutsideSink.pickCard({ used: (isNoPlanRoster(r) ? [] : ((r && r.cardIds) || []).filter(Boolean)).concat(others), charas: charas, members: true, onPick: (id) => setFactorCard(index, id) });
		}
		/**
		 * ②のパネルの枠 index にカード id を入れる。直接選んだカードは残りの枠の指定（outsideOptions.pinned）にまとめ、
		 * 列のカード（outsideOptions.cards）のその位置に入れる（空きなら後ろに足す）。②のスキルは変えない（星取表の列と除外の段だけが変わる）。
		 * 指定の枚数が増えて「6 − 指定の枚数」を枚数が超えるときは、枚数をそこまで下げる（枚数は 1 より下げないので、指定は5枚まで。6枚目は列のカードだけに入る）
		 */
		function setFactorCard(index, id) {
			const r = rosterOutsideSink.getRoster();
			const opt = outsideOptionsOf(r);
			// index はパネルの枠（種別の順に並べた位置）。書くのは保存の順（outsideCardIdsOf）の中の、そのカードの位置（空きなら後ろ）
			const cards = outsideCardIdsOf(outsideOptionsRawOf(r).cards);
			const old = opt.cards[index] || '';
			if (old !== id) {
				const at = old ? cards.indexOf(old) : -1;
				if (at >= 0) cards[at] = id; else cards.push(id);
				const friend = outsideIsFriendId(id);
				const pinned = outsideOwnPinnedOf(r).filter(x => x !== old && x !== id && !(friend && outsideIsFriendId(x)));
				if (pinned.length < ROSTER_CARD_SLOTS - OUTSIDE_COUNT_CHOICES[0]) pinned.push(id);
				const patch = { cards: cards, pinned: pinned };
				if (friend) { patch.friend = 1; patch.friendFree = false; }
				rosterOutsideSink.setOptions(patch);
				afterFactorCardsChange();
			}
			// 入れたカードは種別の順の位置に並ぶので、並んだあとの位置に focus を戻す
			const shown = outsideOptionsOf(rosterOutsideSink.getRoster()).cards;
			focusNoScroll(container.querySelector('[data-usd-el="factor-card-pick"][data-index="' + Math.min(Math.max(shown.indexOf(id), 0), ROSTER_CARD_SLOTS - 1) + '"]'));
		}
		/** ②のパネルの × 。そのカードを列のカードと指定から外す（後ろの枠は詰める）。枚数は変えない。②のスキルは変えない */
		function clearFactorCard(index) {
			if (!rosterOutsideSink) return;
			const r = rosterOutsideSink.getRoster();
			const opt = outsideOptionsOf(r);
			const old = opt.cards[index];
			if (!old) return;
			// 外すのは保存の順のまま（並べるのは読むとき）
			rosterOutsideSink.setOptions({ cards: outsideCardIdsOf(outsideOptionsRawOf(r).cards).filter(x => x !== old), pinned: outsideOwnPinnedOf(r).filter(x => x !== old) });
			afterFactorCardsChange();
			focusNoScroll(container.querySelector('[data-usd-el="factor-card-pick"][data-index="' + index + '"]'));
		}
		/** ②のカードを変えたあと: パネルと、カードから作るもの（星取表の列・印・除外の段・マーカー）を描き直す */
		function afterFactorCardsChange() {
			renderFactorCards();
			renderSelectedList();
		}
		/**
		 * 本育成編成なしのときの入口の行。オススメサポを出さず、脚質オススメの右に「条件で検索」「テキストで検索」を出す。
		 * 押したときの動きは虫眼鏡の小窓の中の同じボタンと同じ（同じ act ＝ openEditorPicker）。見た目は入口のボタン（usd-outside-entry）。
		 */
		function syncNoPlanEntry(noPlan) {
			const outside = q(container, 'outside-open');
			const style = q(container, 'style-open');
			if (!outside || !style) return;
			const has = !!q(container, 'noplan-filter');
			if (noPlan === has && outside.hidden === noPlan) return;
			outside.hidden = noPlan;
			if (noPlan && !has) {
				style.insertAdjacentHTML('afterend',
					'<button type="button" class="uma-btn usd-outside-entry" data-usd-act="editor-pick" data-usd-el="noplan-filter">' +
						'<i data-lucide="filter" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> 条件で検索</button>' +
					'<button type="button" class="uma-btn usd-outside-entry" data-usd-act="editor-pick-search" data-usd-el="noplan-search">' +
						'<i data-lucide="search" class="w-3.5 h-3.5" style="display:inline;vertical-align:-2px;"></i> テキストで検索</button>');
				refreshIcons();
			} else if (!noPlan && has) {
				q(container, 'noplan-filter').remove();
				q(container, 'noplan-search').remove();
			}
			style.parentNode.scrollLeft = 0;
			fitEntryHead();
		}
		function renderPtNeed() {
			// 選択欄は Pt のデータの読み込みに関係なく出す
			if (setBased) { renderFactorCards(); renderFactorFilter(); }
			if (setBased) syncNoPlanEntry(isNoPlanRoster(linkedRosterOf(currentTarget())));
			const el = q(container, 'pt-need');
			if (!el) return;
			// 帯の合計も同じ数字から出すので、ここで描き直す（継承固有・ヒントLv の変更でも追随する）
			if (setBased) renderSetBar();
			const slot = q(container, 'pt-total-row');
			const hideIt = () => { el.hidden = true; el.innerHTML = ''; if (slot) slot.innerHTML = ''; };
			const st = factorPtState(currentTarget());
			if (!st) { hideIt(); return; }
			if (st.inp.status === 'loading') { hideIt(); return; }
			if (st.inp.status === 'failed') {
				el.hidden = false;
				el.innerHTML = '<p class="usd-roster-alert" data-usd-el="pt-need-error">Pt のデータを読み込めませんでした</p>';
				if (slot) slot.innerHTML = '';
				return;
			}
			if (setBased) { renderSetHead(el, st); return; }
			const ids = st.ids, rules = st.rules, F = st.F, r = st.r;
			if (!r.ok || (ids.length === 0 && r.roster.count === 0)) { hideIt(); return; }
			let h = '<div class="usd-ptneed-main">'
				+ '<span class="usd-ptneed-title">必要スキルPt</span>'
				+ '<span class="uma-badge uma-badge--accent" data-usd-el="pt-need-theory">理論値</span>'
				+ '<button type="button" class="uma-help-btn" data-usd-act="pt-need-help" data-usd-el="pt-need-help-btn"'
				+ ' aria-expanded="' + (ptNeedHelpOpen ? 'true' : 'false') + '" aria-label="理論値とは" title="理論値とは">?</button>'
				// 合計。広い幅では「スキルセット　□シナリオ因子 ?　□遺伝子 ?」の行の右（スロット）に、狭い幅（CSS の @media）では
				// この見出しの行の右端に出す。どちらも同じ内容で、CSS が片方だけ見せる（行は増やさない）
				+ ptTotalHtml(r, 'pt-total-head')
				// チップ: 継承固有 → ＋超優先 → ＋優先 → ＋通常（それぞれそのランクのぶんだけ。本育成編成は含めない）。収まらないときはこの行だけ横に送る
				+ '<span class="usd-ptneed-chips">'
				+ '<span class="usd-ptneed-chip" data-usd-el="pt-need-uniq">継承固有：<strong>' + formatPtNumber(r.inheritedUniquePt) + '</strong> Pt</span>'
				+ r.cuts.map(c => '<span class="usd-ptneed-chip" data-usd-el="pt-need-' + c.tier + '" data-cum="' + c.total + '">＋' + esc(tierLabel(c.tier)) + '：<strong>' + formatPtNumber(c.own) + '</strong> Pt</span>').join('')
				+ '</span></div>';
			if (slot) slot.innerHTML = ptTotalHtml(r, 'pt-total-row');
			// 下の「重なるスキルは…」の文は、本育成と因子セットの両方にあるスキルが、本育成だけではヒントLv が上限未満のとき、
			// 合計が「超優先だけ」より小さくなりうることの説明
			h += '<p class="uma-help-box" data-usd-el="pt-need-help-box"' + (ptNeedHelpOpen ? '' : ' hidden') + '>理論値（各スキルを最大のヒントLvで得た場合のスキルPt）'
				+ (r.roster.count > 0 && r.overlapRaisable > 0 ? '<span class="usd-ptneed-boxline" data-usd-el="pt-need-overlap">重なるスキルは、親から得ると、ヒントLvが上がって安くなります。</span>' : '')
				+ '</p>';
			if (r.unpricedCount > 0) h += '<p class="usd-roster-note" data-usd-el="pt-need-unpriced">（Pt未収録' + r.unpricedCount + '種を除く）</p>';
			if (skillPtData.meta.stepUp === 'failed') h += '<p class="usd-roster-note" data-usd-el="pt-need-prev-error">下位のデータを読み込めませんでした</p>';
			h += '<label class="usd-ptneed-f"><span class="usd-roster-setlabel">親由来のレベル</span>'
				+ '<select class="uma-input usd-ptneed-select" data-usd-act="pt-parent-level" data-usd-el="pt-parent-level" aria-label="親由来のレベル">'
				+ parentHintLevelChoices(rules).map(lv => '<option value="' + lv + '"' + (lv === F ? ' selected' : '') + '>' + lv + '</option>').join('')
				+ '</select></label>';
			el.hidden = false;
			el.innerHTML = h;
			renderPanelPts();
		}

		/**
		 * ②の帯。薄い帯の中に「X Pt／N種」（押すと「②の Pt」の小窓）と、右寄せの部品
		 * ［継承固有｜X種｜LvX］［共通スキル｜LvX］［↺］。収まらない幅では文字を小さくし、それでも入らない幅だけ部品が2段目へ（fitSetHead）。
		 * 小窓には「継承固有 720 Pt／6種」「共通スキル 7,693 Pt／98種」の2行だけ。
		 */
		function renderSetHead(el, st) {
			const r = st.r;
			if (!r || !r.ok) { el.hidden = true; el.innerHTML = ''; return; }
			const target = currentTarget();
			const sum = setSummaryOf(target);
			if (!sum) { el.hidden = true; el.innerHTML = ''; return; }
			// data-cuts は検査用（画面には出さない）。分類（アイコンから導いた tiers）ごとの「そのランクのぶん」と「そのランクまでの累計」。
			// 計算（computeFactorSetPt）の検証に使う。合計・種の表示には使わない（共通スキルは分類に関係なく全部数える）
			const cuts = JSON.stringify(r.cuts.map(c => ({ tier: c.tier, own: c.own, total: c.total })));
			// 「X種」「LvX」は押すたびに1つ増える部品（最大の次は最小）。読み上げ名は今の値と、押すと何になるか
			const rules = skillPtData.rules;
			const uq0 = resolveInheritedUnique(inheritedUniqueOf(target), rules);
			// 本育成編成なしのときは「継承固有」「共通スキル」を押せなくして薄く出し（値は消さない）、合計は「N種」だけにする（Pt を積み上げない・小窓も無い）
			const noPlan = !!sum.noPlan;
			const step = (act, el, name, list, cur, fmt) => {
				const nx = cycleNext(list, cur);
				const label = noPlan ? name + '：' + fmt(cur) + '（' + RACE_NO_PLAN_SHORT + 'では使いません）' : name + '：' + fmt(cur) + '（押すと' + fmt(nx) + '）';
				return '<button type="button" class="usd-uniq-step" data-usd-act="' + act + '" data-usd-el="' + el + '" data-value="' + cur + '" data-next="' + nx + '"'
					+ (noPlan ? ' disabled aria-disabled="true"' : '') + ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' + fmt(cur) + '</button>';
			};
			let cfg = '<span class="usd-band-cfg" data-usd-el="band-cfg">'
				+ '<span class="usd-uniq' + (noPlan ? ' usd-uniq--off' : '') + '" role="group" aria-label="継承固有" data-usd-el="uniq">'
				+ '<span class="usd-uniq-label">継承固有</span>'
				+ step('uniq-count-next', 'uniq-count', '継承固有の種類', inheritedUniqueCountChoices(), uq0.count, v => v + '種')
				+ step('uniq-level-next', 'uniq-level', '継承固有のヒントLv', inheritedUniqueLevelChoices(rules), uq0.hintLevel, v => 'Lv' + v)
				+ '</span>';
			if (rules) {
				const F = resolveParentHintLevel(parentHintLevelOf(target), rules);
				cfg += '<span class="usd-uniq' + (noPlan ? ' usd-uniq--off' : '') + '" role="group" aria-label="共通スキル" data-usd-el="parent-level-group">'
					+ '<span class="usd-uniq-label">共通スキル</span>'
					+ step('pt-parent-level-next', 'pt-parent-level', '共通スキルのヒントLv', parentHintLevelChoices(rules).slice().sort((a, b) => a - b), F, v => 'Lv' + v)
					+ '</span>';
			}
			cfg += resetBtnHtml('factor-reset', 'factor-reset', '②因子周回をリセット', !canResetFactor(target)) + '</span>';
			el.innerHTML = '<div class="usd-setband usd-bandbox" data-usd-el="set-head" data-cuts="' + esc(cuts) + '">'
				+ '<div class="usd-band-main">'
				// 合計の数字を押すと「②の Pt」の小窓（①の合計の行と同じ形）
				+ (noPlan
					? '<span class="usd-band-sum" data-usd-el="factor-sum"><strong class="usd-band-kinds" data-usd-el="factor-count">' + sum.factorKinds + '</strong><span class="usd-band-kunit">種</span></span>'
					: '<button type="button" class="usd-band-sumbtn" data-usd-act="pt-need-help" data-usd-el="pt-need-help-btn"'
				+ ' aria-haspopup="dialog" aria-expanded="false" aria-label="②の Pt の説明を開く" title="②の Pt の説明を開く">'
				+ '<span class="usd-band-sum" data-usd-el="factor-sum">' + bandSumHtml(sum.factorPt, sum.factorKinds, 'factor-pt', 'factor-count') + '</span></button>')
				+ cfg
				+ '</div></div>';
			el.hidden = false;
			renderPanelPts();
			fitSetHead();
			scanEntryRows();
		}
		/**
		 * 合計の行が1行に入らないときは文字を段階的に小さくし（data-usd-fit 1〜3）、それでも入らない幅だけ
		 * 部品2つを2行目に折り返す（data-usd-wrap。折り返したら文字は元の大きさ）
		 */
		function fitSetHead() {
			const band = q(container, 'set-head');
			const main = band ? band.querySelector('.usd-band-main') : null;
			if (!main || !main.offsetParent) return;
			band.removeAttribute('data-usd-wrap');
			for (let lv = 0; lv <= 3; lv++) {
				if (lv) band.setAttribute('data-usd-fit', String(lv)); else band.removeAttribute('data-usd-fit');
				if (main.scrollWidth <= main.clientWidth + 0.5) return;
			}
			band.removeAttribute('data-usd-fit');
			band.setAttribute('data-usd-wrap', '');
			// 2行目でも元の大きさで入らない幅（320px など）だけ、2行目の部品の文字を同じ段で小さくする（横にはみ出さない）
			for (let lv = 1; lv <= 3 && main.scrollWidth > main.clientWidth + 0.5; lv++) band.setAttribute('data-usd-fit', String(lv));
		}
		/**
		 * 入口の行（オススメサポ・脚質オススメ｜右端の塊）が入らないときは、オススメサポ・脚質オススメの文字を段階的に小さくする（data-usd-fit 1〜3）。
		 * それでも入らない幅（320px など）だけ、横に送る形（端のフェード・切り詰め）になる
		 */
		function fitEntryHead() {
			const head = container.querySelector('.usd-skillgroup-head');
			const row = head ? head.querySelector('.usd-entry-row') : null;
			if (!row || !row.offsetParent) return;
			row.style.setProperty('--usd-entry-trim', '0px');
			// 本育成編成なしのときの3つのボタンは段6まで詰める。段6でも入らない幅は段3に戻して横に送る
			const maxLv = q(container, 'noplan-filter') ? 6 : 3;
			let fits = false;
			for (let lv = 0; lv <= maxLv && !fits; lv++) {
				if (lv) head.setAttribute('data-usd-fit', String(lv)); else head.removeAttribute('data-usd-fit');
				fits = row.scrollWidth <= row.clientWidth + 0.5;
			}
			if (!fits) head.setAttribute('data-usd-fit', '3');
			measureEntryRowTrim(row);
			updateEntryRowFade(row);
		}
		/** ②に消すものがあるか（スキルが1つでも）。↺ を押せるかの判定。セットに残る skillIcons は②では読まないので数えない */
		function canResetFactor(target) {
			return (skillIdsOf(target) || []).length > 0;
		}
		/** 「②の Pt」の小窓。中身は「継承固有 720 Pt／6種」「共通スキル 7,693 Pt／98種」の2行だけ */
		function fillFactorHelp(body) {
			const sum = setSummaryOf(currentTarget());
			if (!sum) { body.appendChild(infoEl('p', 'usd-info-desc--pending', 'Pt のデータを読み込めませんでした')); return; }
			const line = (el, name, pt, kinds) => {
				const p = infoEl('p', 'usd-band-stat');
				p.setAttribute('data-usd-el', el);
				p.setAttribute('data-pt', String(pt));
				p.setAttribute('data-kinds', String(kinds));
				p.innerHTML = '<span class="usd-band-statname">' + esc(name) + '</span> <strong>' + formatPtNumber(pt) + '</strong> Pt／' + kinds + '種';
				body.appendChild(p);
			};
			line('pt-need-uniq', '継承固有', sum.uniqPt, sum.uniqKinds);
			line('pt-need-common', '共通スキル', sum.commonPt, sum.commonKinds);
		}
		// 親由来のレベル F を替えて保存する（因子セット＝選んでいるセット側に持つ）。「元に戻す」には積まない（選び直せば戻る設定）
		function setParentHintLevel(level) {
			const rules = skillPtData.rules;
			if (!rules || !(parentHintLevelChoices(rules).indexOf(level) !== -1)) return;
			if (!writeParentHintLevel(currentTarget(), level)) return;
			renderPtNeed();
		}

		// 種数。金スキルと前段の白スキルの組は1種で、**組は金の分類の側で数える**（白スキルの分類では数えない）
		function kindCountsOf(ids, tiers) {
			const paired = pairedWhiteIds(ids);
			const byTier = {};
			TIERS.forEach(t => { byTier[t.id] = 0; });
			let total = 0;
			ids.forEach(id => { if (paired.has(id)) return; byTier[tierOf(tiers, id)]++; total++; });
			return { byTier: byTier, total: total };
		}
		function renderTierRow() {
			// setBased には分類のタブ（超優先／優先／通常）が無く、この枠には入口の行の右端の操作を描く
			if (setBased) { renderPalette(); renderPtNeed(); return; }
			const ids = editingSkillIds();
			const tiers = tiersOf(currentTarget());
			const kinds = kindCountsOf(ids, tiers);
			const counts = kinds.byTier;
			q(container, 'tier-row').innerHTML =
				'<div class="usd-tier-tabs" role="tablist" aria-label="スキルセットの分類">' +
				TIERS.map(t => '<button type="button" role="tab" class="uma-pill usd-tier-tab' + (t.id === currentTier ? ' active' : '') + '"'
					+ ' data-usd-act="tier-tab" data-tier="' + t.id + '" aria-selected="' + (t.id === currentTier ? 'true' : 'false') + '">'
					+ esc(t.label) + '<span class="usd-tier-count" data-usd-el="tier-count-' + t.id + '">' + counts[t.id] + '</span></button>').join('') +
				'</div>' +
				// setBased: 「設定数」は無く、右端に「再分類」「削除」
				(setBased
					? '<span class="usd-tier-ops">'
						+ '<button type="button" class="usd-mode-btn" data-usd-act="mode-reclass" data-usd-el="mode-reclass" aria-pressed="false">再分類</button>'
						+ '<button type="button" class="usd-mode-btn" data-usd-act="mode-delete" data-usd-el="mode-delete" aria-pressed="false">削除</button></span>'
					: '<span class="usd-tier-total">設定数 <span data-usd-el="tier-total">' + kinds.total + '</span></span>');
			renderPtNeed();
		}

		/* 「リセット」の押せる／押せない。
		 * **消すものが1つも無いときだけ押せない。** スキルが0種でも、
		 * B・C（シナリオ因子・遺伝子）のどちらかにチェックが入っていれば消すものは在る。
		 * **`renderModes()` からだけでなく `setScope()` からも呼ぶ** ――
		 * チェックの付け外しでは `renderSelectedList()` が走らないので、
		 * ここを呼ばないと「チェックを入れたのに押せないまま」になる。 */
		function renderResetBtn() {
			const clear = q(container, 'clear-skills');
			if (!clear) return;
			const n = (editingSkillIds() || []).length;
			const scopes = Object.keys(scopesOf(currentTarget())).length;
			clear.disabled = n === 0 && scopes === 0;
		}

		// モードのボタンの押した状態。「すべて外す」は削除モードのときだけ出す
		function renderModes(count) {
			if (!setBased) {   // setBased にモードのボタンは無い
				const reclass = q(container, 'mode-reclass');
				const del = q(container, 'mode-delete');
				reclass.setAttribute('aria-pressed', mode === 'reclass' ? 'true' : 'false');
				del.setAttribute('aria-pressed', mode === 'delete' ? 'true' : 'false');
				reclass.disabled = count === 0;
				del.disabled = count === 0;
			}
			renderResetBtn();
			// 「緑スキル」の入口の件数バッジ。**数えるのは追加済みスキルのうちパッシブであるもの**で、`count`（全体の種数）ではない。
			const passiveAdded = q(container, 'passive-added');
			if (passiveAdded) {
				const n = countPassiveSkills(editingSkillIds());
				passiveAdded.hidden = n === 0;
				passiveAdded.textContent = String(n);
			}
		}

		/**
		 * ②の◎／○の切り替え。「◎を○に変えるモード」のときだけ、候補の行の Pt の位置に出す。①の circle-toggle と同じ見た目（.usd-circle-btn・.usd-circle-mark）。押せる範囲は幅44px・行の高さいっぱい
		 */
		function factorCircleToggleHtml(id, upId, on, roster) {
			const label = on ? getSkillName(upId) + '：◎で数えています。○に戻す' : getSkillName(id) + '：○で数えています。◎に上げる';
			// roster＝①に関わる○の行（押すと①の roster.keepCircleIds を書く。data-usd-scope="roster"）
			return '<button type="button" class="usd-circle-btn usd-panel-circle" data-usd-act="factor-circle-toggle" data-usd-el="factor-circle-toggle" data-skill-id="' + esc(id) + '"'
				+ (roster ? ' data-usd-scope="roster"' : '')
				+ ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '" title="' + esc(label) + '"><span class="usd-circle-mark" aria-hidden="true">' + (on ? '◎' : '○') + '</span></button>';
		}
		/**
		 * ②の1行（setBased）。カード一覧のタイルと、星取表の行の名前セルが同じものを使う（名前・Pt・◎／○・マーカー・削除が同じ決まりになる）。
		 * ◎の候補の○の行は、◎として数えるときは名前（と説明の小窓）を◎にする。◎／○の切り替えは「◎を○に変えるモード」のときだけ Pt の位置に出す。
		 * 行の識別（data-skill-id）・マーカー・並び・削除は○の id のまま。Pt（①と重なる行のマイナスの Pt のボタンを含む）は renderPanelPts が入れる。
		 * 左端は自動のマーカー（kinds＝factorMarkerKindsOf。ボタンではなく画像）
		 */
		function factorPanelHtml(id, kinds, cands, circ, link) {
			const name = getSkillName(id);
			// ①に関わる○の行（link＝factorRosterCircleOf）は、名前・説明の小窓・切り替えを①の状態で出す
			const linked = !cands.has(id) && !!link && link.candidates.has(id);
			const up = linked ? link.candidates.get(id) : (cands.get(id) || null), on = linked ? link.circleOf.has(id) : circ.has(id);
			const shownId = on ? up : id, shownName = on ? getSkillName(up) : name;
			return '<div class="usd-panel" data-skill-id="' + esc(id) + '"' + (on ? ' data-usd-circle="' + esc(up) + '"' : '') + ' data-marker="' + esc(kinds.get(id) || 'other') + '">'
				+ '<span class="usd-panel-marker">' + factorMarkerHtml(kinds.get(id) || 'other', 20) + '</span>'
				+ '<span class="usd-panel-namescroll usd-hscroll" data-usd-el="panel-namescroll" data-usd-no-trim="1">'
				// 名前の文字に①の表と同じ分類の色（回復・デバフ・パッシブ。◎で数えるときは◎の id で決める）
				+ '<button type="button" class="usd-panel-namebtn' + pickerNameToneClass(shownId) + '" data-usd-info="' + esc(shownId) + '" title="' + esc(shownName) + '">' + esc(shownName) + '</button></span>'
				+ '<span class="usd-panel-pt" data-usd-el="panel-pt" data-skill-id="' + esc(id) + '"></span>'
				// ◎を○に変えるモードのときだけ、Pt の位置（Pt は CSS で隠す）に◎／○の切り替え（◎の候補の行だけ）
				+ (up && factorCircleMode ? factorCircleToggleHtml(id, up, on, linked) : '')
				// 削除の状態のときだけ見える×（押せる範囲 44px）。押すとそのスキルを②から外す（パネルを押したときと同じ処理）
				+ '<button type="button" class="usd-panel-xbtn" data-usd-act="template-skill-remove" data-usd-el="panel-x" data-skill-id="' + esc(id) + '" aria-label="' + esc(name + 'を削除') + '"><i data-lucide="x" aria-hidden="true"></i></button>'
				+ '</div>';
		}
		/**
		 * 星取表の材料。
		 * 列＝同じセットの①に保存してあるオススメサポの提案のカード（roster.outsideOptions.cards。「追加」を押したときのもの・保存のとおりの枚数）。
		 * 印は①の表と同じ関数（rosterSkillResultOf → visiblePartOf）で、①の編成のカードをそのカードに置き換えて数える（visibleItems＝①の絞り込みに合う行の sureMembers〔●〕／members〔○〕）。
		 * 保存が無い（まだ「追加」を押していない・①が「なし」）ときは、空きの6枠（印は無い）。
		 * 返り値の res・roster は、列見出しのメニュー（イベントの小窓）と無効の段（factorOffIdsOf）が使う
		 */
		function factorTableSourceOf(target) {
			const lr = linkedRosterOf(target);
			const saved = outsideOptionsOf(lr || {}).cards;
			const copy = snapshot(lr || emptyRoster());
			copy.cardIds = saved.slice(0, ROSTER_CARD_SLOTS);
			while (copy.cardIds.length < ROSTER_CARD_SLOTS) copy.cardIds.push(null);
			const res = rosterSkillResultOf(copy);
			const vp = visiblePartOf(copy, res);
			const all = res.members.filter(m => m.kind === 'card');
			const cards = saved.length > 0 ? all.filter(m => m.label) : all;
			const marks = new Map();
			vp.visibleItems.forEach(it => marks.set(it.skillId, { sure: it.sureMembers || [], maybe: it.members || [] }));
			return { cards: cards, marks: marks, res: res, roster: copy, saved: saved };
		}
		/**
		 * 列のカード（オススメサポの提案のカード）が持つ（●か○）スキルの id。**星取表の列の●／○と、マーカーの「周回サポカ」が
		 * 同じここを通る**（イベントの選択肢の扱いを1か所で決める）。印は src.marks（①の表と同じ visibleItems の sureMembers／members）
		 */
		function factorCardSkillIdsOf(src) {
			const keys = new Set(src.cards.map(m => m.key));
			const out = new Set();
			src.marks.forEach((m, id) => { if (m.sure.some(k => keys.has(k)) || m.maybe.some(k => keys.has(k))) out.add(id); });
			return out;
		}
		/**
		 * ②のスキルの自動のマーカーの種類。返り値は Map（②の id → 'card'｜'star'｜'other'）。②のスキルすべてに1つ。
		 * 判定は「周回サポカ → サポカ外 → その他」の順に1つだけ:
		 *   card ＝ 列のカードが持つ（factorCardSkillIdsOf）。カードが金を持つなら、その金の前段の白（outsideAncestorsFn）もカード（白しか持たないとき②の金はカードにしない）。
		 *          保存のカードが無いセットは0。
		 *   star ＝ data/non-support-skills.json（脚質オススメの見出し「サポカ外」と同じ一覧）にある。読めていないときは無い扱い（読み終えたら描き直す）。
		 *   other ＝ それ以外（親から継承）。
		 * ①と重なる行も同じ規則（②のスキルなので）。無効の段・星取表の表示だけの金の行は②のスキルではないので、ここに入らない。
		 * 計算・保存には関わらない（表示だけ）
		 */
		function factorMarkerKindsOf(target, src) {
			const out = new Map();
			const ids = skillIdsOf(target) || [];
			if (ids.length === 0) return out;
			const s = src || factorTableSourceOf(target);
			const card = factorCardSkillIdsOf(s);
			const pt = skillPtData.skillPt;
			const isGold = (id) => { const row = pt instanceof Map ? pt.get(id) : null; return !!row && row.rarity === 'gold'; };
			const ancestors = outsideAncestorsFn();
			Array.from(card).forEach(id => { if (isGold(id)) ancestors(id).forEach(p => card.add(p)); });
			const star = new Set(nonSupportState.status === 'ok' && nonSupportState.ids ? nonSupportState.ids : []);
			ids.forEach(id => out.set(id, card.has(id) ? 'card' : star.has(id) ? 'star' : 'other'));
			return out;
		}
		// ★の一覧（サポカ外）は②を描くときに読む（小さいファイル）。この画面からは1回だけ頼み、読み終えたら②を描き直す。
		// 読めなかったときは★の印が付かない（その他になる）だけで、自動ではもう一度取りに行かない（小窓を開くと読み直す）
		let factorStarRequested = false;
		function ensureFactorStarLoaded() {
			if (factorStarRequested || nonSupportState.status === 'ok') return;
			factorStarRequested = true;
			const p = loadNonSupportSkills();
			if (p) p.then(st => { if (st === 'ok' && container.isConnected) renderSelectedList(); });
		}
		/**
		 * 無効のスキル: オススメサポのカード（列）で得られるのに、②に入っていないスキル。保存せず、その都度割り出す。
		 * 出さないもの: ①の絞り込み（距離・脚質・バ場。①の述語 filterPredicateOf）に合わないもの／②でもともと選べないもの
		 * （②の追加の一覧と同じ判定: 検索の母集団 taggedSkillPool に無い〔金・固有・◎など〕・①で取得する〔isPickerExcluded〕・レース条件に合わない）。
		 * Pt・種数・合計・画像結合・①との重なり・◎の候補には使わない（②の id に入らない）。並びは因子画面の順
		 */
		function factorOffIdsOf(ids, src) {
			if (!setBased || src.saved.length === 0) return [];
			const keys = new Set(src.cards.map(m => m.key));
			const inSet = new Set(ids);
			const wanted = filterPredicateOf(src.roster);
			const pool = new Set(taggedSkillPool().map(s => s.id));
			const out = [];
			src.res.items.forEach(it => {
				const id = it.skillId;
				if (inSet.has(id) || out.indexOf(id) !== -1) return;
				if (!(it.members || []).concat(it.sureMembers || []).some(k => keys.has(k))) return;
				if (!pool.has(id) || (wanted && !wanted(id)) || isPickerExcluded(id) || isPickerRaceBlocked(id)) return;
				out.push(id);
			});
			return out.sort(compareGameOrder);
		}
		/**
		 * 無効の段の見出し。カード一覧と星取表で同じ文言。
		 * 本育成編成なし（roster.noPlan）のときは「編成サポカで得られるスキルのうち未追加のスキル」（中身・＋の動きは同じ）。
		 * ＋のボタンの読み上げ（factorOffTileHtml）も同じ呼び名を使う
		 */
		function factorOffKindText() {
			return isNoPlanRoster(linkedRosterOf(currentTarget())) ? '編成サポカで得られるスキルのうち未追加のスキル' : '“オススメサポ”で除外されたスキル';
		}
		function factorOffHeadText(n) { return factorOffKindText() + ' ' + n + '種'; }
		/**
		 * 無効の行。左の＋のボタン（factor-enable）を押すと②に足して有効にする（追加はこのボタンだけ。パネルのほかの部分・名前では追加しない）。
		 * 地は①の表で「取得しない」にした行と同じ薄い地・名前は薄い文字。名前は説明の小窓のボタン（下線）。
		 * 行の識別は data-off-skill-id（②の行の data-skill-id は持たない＝削除・アイコン・Pt の対象にならない）。名前は横に送る（②の行と同じ）
		 */
		function factorOffTileHtml(id) {
			const name = getSkillName(id);
			const label = name + '（' + factorOffKindText() + '）を因子周回に追加する';
			return '<div class="usd-panel usd-panel--off" data-usd-el="factor-off-row" data-off-skill-id="' + esc(id) + '">'
				+ '<button type="button" class="usd-panel-offadd" data-usd-act="factor-enable" data-usd-el="factor-enable" data-off-skill-id="' + esc(id) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">'
				+ '<span class="usd-panel-offadd-mark" aria-hidden="true"><i data-lucide="plus"></i></span></button>'
				+ '<span class="usd-panel-namescroll usd-hscroll" data-usd-no-trim="1">'
				+ '<button type="button" class="usd-panel-namebtn usd-panel-namebtn--off" data-usd-info="' + esc(id) + '" title="' + esc(name) + '">' + esc(name) + '</button></span>'
				+ '</div>';
		}
		/** 無効の行を押したとき: そのスキルを②に足す（追加の一覧で1つ足すのと同じ受け皿）。「元に戻す」に積む */
		function enableFactorOffSkill(id) {
			const target = currentTarget();
			if (!id || !findSkill(id)) return;
			const sink = pickerSinkFor(target, 'list');
			const baseline = sink.probe();
			const added = sink.add([id]) || [];
			if (added.length === 0) return;
			const name = getSkillName(id);
			pushUndo({
				scope: sink.scope,
				baseline: baseline,
				doneLabel: 'スキル「' + name + '」を因子周回に追加しました',
				undoneLabel: '追加したスキル「' + name + '」を取り消しました',
				available: sink.available,
				probe: () => sink.probe(),
				apply: () => sink.remove(added.slice())
			});
		}
		/**
		 * 星取表の行の並び。②のスキル（因子画面の順）と、表示専用の金の行。
		 * 金の行: ②の白の上の金（前段データの nextOf を金までたどる）で、②に無く、列のカード（オススメサポのカード）のどれかが持つ（●か○）もの。②の白の最初の位置の前に置く。
		 * Pt を出さず、取得の集合・合計・種数・②には関わらない（因子化率のための表示）。
		 * 並びは①の表と同じ arrangeStepUnits（金の直下に前段の白）。返り値は単位の配列（[先頭, ...直下の白]）。各行は { skillId, goldRef }
		 */
		function factorTableUnitsOf(sortedIds, src) {
			const su = skillPtData.stepUp, pt = skillPtData.skillPt;
			const inSet = new Set(sortedIds);
			const cardIds = factorCardSkillIdsOf(src);
			const isGold = (id) => { const row = pt instanceof Map ? pt.get(id) : null; return !!row && row.rarity === 'gold'; };
			const cardHas = (id) => cardIds.has(id);
			const goldsAbove = (id) => {
				const out = [];
				if (!su || typeof su.nextOf !== 'function' || isGold(id)) return out;
				const seen = new Set([id]);
				const walk = (x) => su.nextOf(x).forEach(n => { if (seen.has(n)) return; seen.add(n); if (isGold(n)) out.push(n); else walk(n); });
				walk(id);
				return out;
			};
			const list = [], placed = new Set();
			sortedIds.forEach(id => {
				goldsAbove(id).forEach(g => {
					if (inSet.has(g) || placed.has(g) || !cardHas(g)) return;
					placed.add(g);
					list.push({ skillId: g, goldRef: true });
				});
				list.push({ skillId: id, goldRef: false });
			});
			return arrangeStepUnits(list);
		}
		/**
		 * 星取表。①の表の部品（.usd-roster-grid 系・●／○の印・列見出しのメニューのボタン .usd-gh-menu）を使う。①の描画関数は使わない。
		 * 列見出しは①と同じ（カードの種別アイコン・768px 以上は短い名前・押すとメニュー「イベント/スキル」「ソート」）。イベントの小窓は見せるだけ。
		 * 行は②のスキル（有効）と表示専用の金の行、その下に無効の段（見出しと件数・無効の行）
		 */
		function factorTableHtml(sortedIds, panelOf, src, offIds) {
			const cards = src.cards;
			let units = factorTableUnitsOf(sortedIds, src);
			let offRows = offIds.slice();
			// ソート（列見出しのメニュー）: その列が持つ（●か○）スキルのまとまりを上へ（安定ソート。金と直下の前段の白は崩さない）。もう一度で元の並び。無効の段の中も同じ決まりで並べる
			// 列はカードの種別の順に並ぶので、カードを変えると列の番号が動く。ソートは覚えたカードの ID の列に付け替える（無くなったら解除）
			if (typeof factorTableSort === 'number') {
				const ids = src.roster.cardIds || [];
				if (factorTableSortCardId === null) factorTableSortCardId = ids[factorTableSort - 1] || null;
				else { const at = ids.indexOf(factorTableSortCardId); factorTableSort = at >= 0 ? at + 1 : null; }
			}
			if (factorTableSort === null) factorTableSortCardId = null;
			if (factorTableSort !== null && !cards.some(m => m.key === factorTableSort && m.label)) factorTableSort = null;
			// 種類の並べ替え（列見出しの入口の小窓）。①の表と同じ基準（rowToneOf）で、その種類を持つまとまりを上へ（安定ソート）。
			// ◎（factorCircleMode）は◎／○の2つの状態を持つ行（②の候補と、①に関わる○の行）を上へ。無効の段の中も同じ決まりで並べる
			const tone = factorToneActive();
			let hasId = null;
			if (factorTableSort !== null) hasId = (id) => { const m = src.marks.get(id); return !!m && (m.sure.indexOf(factorTableSort) !== -1 || m.maybe.indexOf(factorTableSort) !== -1); };
			else if (tone === 'circle') {
				const cst = factorPtState(currentTarget());
				const a = cst && cst.circleCandidates, b = cst && cst.rosterCircle && cst.rosterCircle.candidates;
				hasId = (id) => !!((a && a.has(id)) || (b && b.has(id)));
			} else if (tone) hasId = (id) => !!rowToneOf(id)[tone];
			if (hasId) {
				const hit = (u) => u.some(it => hasId(it.skillId));
				units = units.filter(hit).concat(units.filter(u => !hit(u)));
				offRows = offRows.filter(hasId).concat(offRows.filter(id => !hasId(id)));
			}
			const pt = skillPtData.skillPt;
			const rarityOf = (id) => { const row = pt instanceof Map ? pt.get(id) : null; return row ? row.rarity : null; };
			const colClass = (m) => m.no % 2 === 0 ? ' usd-roster-gc--alt' : '';
			// 列見出し（①の表と同じ）: 印のアイコン（24px）だけのボタン。押すとメニュー。空きの枠は押せない（破線の枠だけ）。種別が決まらないカードは名前の先頭1文字。
			// ②では選択肢を選べないので、未選択の「!」と切り替え中の点は出さない
			const colHead = (m) => {
				const cap = m.shortLabel ? '<span class="usd-roster-gh-name">' + esc(m.shortLabel) + '</span>' : '';
				if (!m.label) return '<span class="usd-gh-empty" data-usd-el="gh-empty" aria-hidden="true"></span>' + cap;
				const n = m.typeOrder;
				const typed = cardTypeKnown(n);
				const sorted = factorTableSort === m.key;
				const label = m.no + '枚目：' + (m.shortLabel || m.label) + '（' + (typed ? cardTypeLabelOf(n) : '種別不明') + '）のメニュー' + (sorted ? '（ソート中）' : '');
				const icon = typed ? cardIconBoxHtml(n, 'head')
					: '<span class="usd-gh-fallback" data-usd-el="gh-fallback" aria-hidden="true">' + esc(Array.from(String(m.shortLabel || m.label).replace(/^[（(\[［「]+/, ''))[0] || '') + '</span>';
				return '<button type="button" class="usd-gh-menu" data-usd-act="factor-col-menu" data-usd-el="factor-col-menu" data-member-key="' + m.key + '" data-no="' + m.no + '"'
					+ (typed ? ' data-type-order="' + n + '"' : '') + (sorted ? ' data-sorted="1"' : '')
					+ ' aria-haspopup="dialog" aria-expanded="false" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon + '</button>' + cap;
			};
			const markCells = (id) => {
				const m = src.marks.get(id);
				return cards.map(c => '<div class="usd-roster-gc' + colClass(c) + '" role="cell">'
					+ (m && m.sure.indexOf(c.key) !== -1 ? '<span class="usd-roster-got" role="img" aria-label="得られる"></span>'
						: m && m.maybe.indexOf(c.key) !== -1 ? '<span class="usd-roster-maybe" role="img" aria-label="選択肢しだいで得られる"></span>' : '')
					+ '</div>').join('');
			};
			let h = '<div class="usd-roster-grid-wrap usd-fstar" data-usd-el="factor-table"><div class="usd-roster-grid" role="table" aria-label="②のスキルとオススメサポのサポカ" style="--usd-roster-cols:' + cards.length + '">';
			h += '<div class="usd-roster-grow" role="row">'
				// ①の表と同じ「スキル名」＋4つのアイコンと漏斗1つ（範囲全体が並べ替えの入口。星取表の表示だけ）
				+ '<div class="usd-roster-gc usd-roster-gc--name usd-roster-gh usd-roster-gh--skill usd-fstar-gh" role="columnheader" aria-label="スキル名"><span class="usd-roster-ghtitle" aria-hidden="true">スキル名</span>'
				+ toneSortHeadHtml(factorTableSort === null ? factorToneActive() : null, 'factor', isNoPlanRoster(linkedRosterOf(currentTarget()))) + '</div>'
				+ cards.map(m => '<div class="usd-roster-gc usd-roster-gh usd-fstar-gh' + colClass(m) + (m.label ? '' : ' usd-roster-gh--empty') + '" role="columnheader"'
					+ ' aria-label="' + esc(m.no + (m.label ? '：' + m.label : '（空き）')) + '"' + (m.typeOrder !== null && m.typeOrder !== undefined ? ' data-type-order="' + m.typeOrder + '"' : '') + '>' + colHead(m) + '</div>').join('')
				+ '</div>';
			units.forEach(u => u.forEach((it, i) => {
				const id = it.skillId, prev = i > 0;
				const gold = rarityOf(id) === 'gold';
				const nameCell = it.goldRef
					// 表示専用の金の行: 名前（説明の小窓）だけ。Pt・アイコン・削除は無い
					? '<span class="usd-panel-namescroll usd-hscroll usd-fstar-goldname" data-usd-no-trim="1"><button type="button" class="usd-panel-namebtn' + pickerNameToneClass(id) + '" data-usd-info="' + esc(id) + '"'
						+ ' title="' + esc(getSkillName(id) + '（オススメサポのサポカが持つ金スキル。②の Pt と種数には数えません）') + '">' + esc(getSkillName(id)) + '</button></span>'
					: panelOf(id);
				h += '<div class="usd-roster-grow' + (gold ? ' usd-roster-grow--gold' : '') + (prev ? ' usd-roster-grow--prev' : '') + '" role="row" data-usd-el="factor-table-row" data-fstar-id="' + esc(id) + '"' + (it.goldRef ? ' data-usd-goldref="1"' : '') + '>'
					+ '<div class="usd-roster-gc usd-roster-gc--name usd-fstar-namecell" role="rowheader">'
					+ (prev ? '<span class="usd-roster-prevmark" aria-hidden="true" data-usd-el="prev-mark">└</span>' : '') + nameCell + '</div>'
					+ markCells(id)
					+ '</div>';
			}));
			// 無効の段: 見出しの行（表の幅いっぱい）と、無効の行（①の表の「取得しない」の行と同じ見た目）
			if (offRows.length > 0) {
				h += '<div class="usd-roster-grow" role="row" data-usd-el="factor-off-headrow"><div class="usd-roster-gc usd-fstar-offhead" role="cell" data-usd-el="factor-off-head" style="grid-column: 1 / -1">' + esc(factorOffHeadText(offRows.length)) + '</div></div>';
				offRows.forEach(id => {
					h += '<div class="usd-roster-grow usd-roster-grow--off" role="row" data-usd-el="factor-table-row" data-fstar-id="' + esc(id) + '" data-usd-fstar-off="1">'
						+ '<div class="usd-roster-gc usd-roster-gc--name usd-fstar-namecell" role="rowheader">' + factorOffTileHtml(id) + '</div>'
						+ markCells(id)
						+ '</div>';
				});
			}
			return h + '</div></div>';
		}
		/** 列見出しのメニュー（①の openColMenu と同じ形・文言）。「イベント/スキル」（そのカードにイベントがあるとき）と「ソート」 */
		function openFactorColMenu(btn, key) {
			const src = factorTableSourceOf(currentTarget());
			const m = src.cards.find(x => x.key === key && x.label);
			if (!m) return;
			openPopover({
				key: 'factor-col-menu:' + draftScopeKey + ':' + key, title: m.label || '', btn: btn, opener: btn, refocus: '[data-usd-act="factor-col-menu"][data-member-key="' + key + '"]',
				build: (body) => {
					const col = infoEl('div', 'usd-reset-ops usd-colmenu-ops');
					col.setAttribute('data-usd-el', 'colmenu-ops');
					const add = (el, text, fn, pressed) => {
						const b = infoEl('button', 'uma-btn uma-btn--ghost usd-colmenu-item', text);
						b.type = 'button';
						b.setAttribute('data-usd-el', el);
						if (pressed !== undefined) b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
						b.addEventListener('click', fn);
						col.appendChild(b);
					};
					// サポカの列にイベントの項目を出す条件は①と同じ（選ぶイベント・結果の切り替え・固定の共通イベントのどれかがある）
					const r = src.res;
					const hasEvents = (r.events || []).some(e => e.memberKey === key) || (r.resultEvents || []).some(e => e.memberKey === key) || (r.fixedEvents || []).some(e => e.memberKey === key);
					if (hasEvents) add('colmenu-events', 'イベント/スキル', () => { openFactorEvents(key); });
					add('colmenu-sort', 'ソート', () => {
						closeSkillInfo();
						// 種類の並べ替え・◎と合わせて、有効なのは全部で1つだけ（◎のモードも切れるので、操作の行も描き直す）
						const wasCircle = factorCircleMode;
						if (factorTableSort === key) setFactorSort(null); else setFactorSort('col', key);
						if (wasCircle !== factorCircleMode) render(); else renderSelectedList();
						const again = container.querySelector('[data-usd-act="factor-col-menu"][data-member-key="' + key + '"]');
						if (again) focusNoScroll(again);
					}, factorTableSort === key);
					body.appendChild(col);
				}
			});
		}
		/**
		 * 列のカードの「イベント」と「取得できるスキル」の小窓。①の小窓と同じ部品（buildEventsInfo）で、見せるだけ（②では選択肢を選べない・保存しない）。
		 * 中身は列の印と同じ計算（①の編成のカードをオススメサポのカードに置き換えたもの）
		 */
		function openFactorEvents(key) {
			const src = factorTableSourceOf(currentTarget());
			const m = src.res.members.find(x => x.key === key && x.kind === 'card' && x.label);
			if (!m) return;
			const sel = '[data-usd-act="factor-col-menu"][data-member-key="' + key + '"]';
			const btn = container.querySelector(sel);
			const typed = m.typeOrder !== null && m.typeOrder !== undefined;
			const titleHtml = '<span class="usd-roster-legend-no' + (typed ? ' usd-roster-typed' : '') + '"' + (typed ? ' data-type-order="' + m.typeOrder + '" style="' + cardTypeColorVars(m.typeOrder) + '"' : '') + '>' + m.no + '</span>'
				+ ' <span class="usd-ev-title-text">' + esc(m.label || '') + '</span>';
			let pane = 0;
			openPopover({
				key: 'factor-events:' + draftScopeKey + ':' + key, title: m.label || '', titleHtml: titleHtml, wide: true,
				build: (body) => { buildEventsInfo(body, src.res, key, { wanted: filterPredicateOf(src.roster), interactive: false, showUnselected: false, getPane: () => pane, setPane: (n) => { pane = n; } }); },
				btn: btn, opener: btn, refocus: sel
			});
		}
		/**
		 * 分類の表示。分類（factorGroupOf）ごとに1行の見出し「中盤／直線／持久力回復 N件」を置き、
		 * その下に②の行（カード一覧と同じ factorPanelHtml の行。並びは compareGameOrder のまま）を並べる。
		 * 「“オススメサポ”で除外されたスキル」の行は、当たる分類の最後尾（行の見た目と＋は同じ。段の見出しは出さない）。
		 * 件数は②のスキルの数（除外の行は数えない）。0件の分類は出さないが、除外の行だけが当たる分類は見出しを出して「0件」。
		 * タグを持たない id（母集団の外）は最後の「その他」。パッシブの見出しだけ緑の文字
		 */
		function factorGroupedHtml(sortedIds, panelOf, offIds) {
			const tagsById = new Map(taggedSkillPool().map(s => [s.id, s.tags]));
			const groups = new Map();
			const put = (id, off) => {
				const g = factorGroupOf(tagsById.has(id) ? tagsById.get(id) || {} : null);
				if (!groups.has(g.key)) groups.set(g.key, { g: g, on: [], off: [] });
				groups.get(g.key)[off ? 'off' : 'on'].push(id);
			};
			sortedIds.forEach(id => put(id, false));
			offIds.forEach(id => put(id, true));
			const keys = Array.from(groups.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
			const sep = '<span class="usd-factor-groupsep">／</span>';
			return keys.map((k, i) => {
				const x = groups.get(k);
				const name = x.g.levels.map(esc).join(sep);
				return '<p class="usd-factor-grouphead' + (i === 0 ? ' usd-factor-grouphead--first' : '') + (x.g.passive ? ' usd-factor-grouphead--passive' : '') + '"'
					+ ' data-usd-el="factor-group-head" data-group-key="' + esc(k) + '" data-group-count="' + x.on.length + '">'
					+ '<span class="usd-factor-grouphead-name">' + name + '</span><span class="usd-factor-grouphead-n">' + x.on.length + '件</span></p>'
					+ x.on.map(panelOf).join('') + x.off.map(factorOffTileHtml).join('');
			}).join('');
		}
		function renderSelectedList() {
			const ids = editingSkillIds();
			const target = currentTarget();
			const tiers = tiersOf(target);
			const el = q(container, 'selected-list');
			// 件数はセット全体（分類ごとの件数は分類の切り替えの側に出す）。setBasedはこの行が無い
			const selCount = q(container, 'selected-count');
			if (selCount) selCount.textContent = String(kindCountsOf(ids, tiers).total);
			if (ids.length === 0 && mode) mode = null;
			renderTierRow();
			renderModes(ids.length);
			// 無効の段（オススメサポのカードで得られるのに②に無いスキル）。②が空でも出す
			const fsrc = setBased ? factorTableSourceOf(target) : null;
			const offIds = fsrc ? factorOffIdsOf(ids, fsrc) : [];
			const emptyNote = '<p class="text-xs text-slate-400" style="grid-column: 1 / -1;">' + (setBased ? '虫めがねからスキルを追加' : 'まだスキルが選択されていません。') + '</p>';
			if (ids.length === 0 && offIds.length === 0) {
				el.classList.remove('usd-panels--table');
				el.innerHTML = emptyNote;
				return;
			}
			// setBased: 分類ごとの見出しは無く、すべて並べる。名前は「…」で切らず、名前の部分だけ横に送る（末尾で区別するスキルを見分けるため）。
			// パネルの並びは因子画面の順（compareGameOrder。一覧に無いものは末尾に ID の順）。
			// 並べ替えるのは表示だけで、保存の順（足した順）は変えない（③の表・コピー・Deck の記録・結合画像はその順のまま）
			if (setBased) {
				// 行の左端の自動のマーカー（周回サポカ／サポカ外／その他）。★の一覧（サポカ外）は読み終えたら描き直す
				const kinds = factorMarkerKindsOf(target, fsrc);
				ensureFactorStarLoaded();
				// ◎の候補の○の行（factorPanelHtml）
				const cst = factorPtState(target);
				const cands = cst && cst.circleCandidates ? cst.circleCandidates : new Map();
				const circ = cst && cst.circleOf ? cst.circleOf : new Map();
				const link = cst && cst.rosterCircle ? cst.rosterCircle : null;   // ①に関わる○の行
				const sorted = ids.slice().sort(compareGameOrder);
				const panelOf = (id) => factorPanelHtml(id, kinds, cands, circ, link);
				// 星取表の表示（factorView。保存しない）。行の名前セルはカード一覧と同じパネルの部品
				el.classList.toggle('usd-panels--table', factorView === 'table');
				// 有効（②のスキル）の下に無効の段（見出しと件数・無効の行）。カード一覧と星取表の両方
				const offHtml = offIds.length > 0
					? '<p class="usd-factor-offhead" data-usd-el="factor-off-head">' + esc(factorOffHeadText(offIds.length)) + '</p>' + offIds.map(factorOffTileHtml).join('') : '';
				el.innerHTML = factorView === 'table' ? factorTableHtml(sorted, panelOf, fsrc, offIds)
					: factorView === 'group' ? factorGroupedHtml(sorted, panelOf, offIds)
					: (ids.length === 0 ? emptyNote : sorted.map(panelOf).join('')) + offHtml;
				attachSkillInfoIn(el, (id) => ({ skillId: id, trigger: 'self' }));
				renderPanelPts();
				refreshIcons();
				return;
			}
			// いま開いている分類のぶんだけ並べる（順序はセットの中の順のまま）
			const shown = ids.filter(id => tierOf(tiers, id) === currentTier);
			if (shown.length === 0) {
				el.innerHTML = '<p class="text-xs text-slate-400" style="grid-column: 1 / -1;">「' + esc(tierLabel(currentTier)) + '」にはまだスキルがありません。</p>';
				return;
			}
			el.innerHTML = shown.map(id => {
				const tier = tierOf(tiers, id);
				let ops = '';
				if (mode === 'delete') {
					ops = '<button type="button" class="usd-panel-del" data-usd-act="template-skill-remove" data-skill-id="' + esc(id) + '" aria-label="削除"><i data-lucide="x" class="w-3 h-3"></i></button>';
				} else if (mode === 'reclass') {
					// 移動先＝いま開いている分類以外の2つ（文字は分類名）
					ops = TIERS.filter(t => t.id !== tier).map(t =>
						'<button type="button" class="usd-panel-move" data-usd-act="tier-move" data-skill-id="' + esc(id) + '" data-tier="' + t.id + '"'
						+ ' aria-label="「' + esc(getSkillName(id)) + '」を' + esc(t.label) + 'へ">' + esc(t.label) + '</button>').join('');
				}
				return '<div class="usd-panel' + (mode === 'reclass' ? ' usd-panel--reclass' : '') + '" data-skill-id="' + esc(id) + '">'
					+ tierMarkHtml(tier)
					+ (grouped
						? '<span class="usd-panel-name usd-panel-name--scroll usd-hscroll" data-usd-no-trim="1"><button type="button" class="usd-panel-namebtn" data-usd-info="' + esc(id) + '">' + esc(getSkillName(id)) + '</button>'
							+ '<span class="usd-panel-pt" data-usd-el="panel-pt" data-skill-id="' + esc(id) + '"></span></span>'
						: '<span class="usd-panel-name">' + esc(getSkillName(id)) + '</span>')
					+ (ops ? '<span class="usd-panel-ops">' + ops + '</span>' : '')
					+ '</div>';
			}).join('');
			// 周回因子セット（special の②）の行は、①と同じく名前（button）を押すと説明の小窓。基礎Pt だけ（「いまの設定」は本育成の行にだけ）
			if (grouped) { attachSkillInfoIn(el, (id) => ({ skillId: id, trigger: 'self' })); renderPanelPts(); }
			refreshIcons();
		}

		/**
		 * ②のリセット。帯の右端の「↺」で小窓を開き、縦2つのボタン「スキル○種をすべて消す」（赤）／「やめる」。
		 * **消すのは②のスキルの一覧だけ**（継承固有の設定・共通スキルのヒントLv・シナリオ因子／遺伝子のチェック・セット名・①は触らない）。
		 * ○は消える共通スキルの種（継承固有は含めない）。実行したら右下の「元に戻す」で戻せる。
		 * 保存してあるアイコン（skillIcons）は読まず・書かず・消さない
		 */
		function openFactorResetPopover(btn) {
			if (btn && btn.disabled) return;
			openPopover({ key: 'factor-reset:' + draftScopeKey, title: '② 因子周回をリセット', build: fillFactorReset, btn: btn, opener: btn, refocus: '[data-usd-act="factor-reset"]' });
		}
		function fillFactorReset(body) {
			const target = currentTarget();
			const ids = skillIdsOf(target) || [];
			const col = infoEl('div', 'usd-reset-ops');
			col.setAttribute('data-usd-el', 'factor-reset-ops');
			const add = (cls, el, text, disabled, fn) => {
				const b = infoEl('button', 'uma-btn ' + cls, text);
				b.type = 'button';
				b.setAttribute('data-usd-el', el);
				b.disabled = !!disabled;
				b.addEventListener('click', () => { closeSkillInfo(); fn(); });
				col.appendChild(b);
			};
			add('uma-btn--danger', 'factor-reset-all', 'スキルをリセット（' + countSkillKinds(ids) + '種）', ids.length === 0, () => resetFactor());
			add('uma-btn--ghost', 'factor-reset-cancel', 'やめる', false, () => {});
			body.appendChild(col);
		}
		/** ②のスキルをすべて消す。「元に戻す」に積む */
		function resetFactor() {
			const target = currentTarget();
			const prevIds = snapshot(skillIdsOf(target) || []);
			if (prevIds.length === 0) return;
			const n = countSkillKinds(prevIds);
			// 「すべて消す」は②の「○のまま数える」（keepCircleIds）も消す
			const prevKeep = snapshot(factorKeepProbeOf(target));
			pushUndo({
				scope: 'list',
				doneLabel: '因子周回のスキル' + n + '種をリセットしました',
				undoneLabel: '因子周回のスキル' + n + '種を戻しました',
				available: whileOpen(target),
				probe: () => probeOf({ ids: skillIdsOf(target) || [], keep: factorKeepProbeOf(target) }),
				apply: () => {
					if (!writeSkillState(target, snapshot(prevIds))) return false;
					if (prevKeep !== null && !writeFactorKeepCircleIds(target, snapshot(prevKeep))) return false;
					picker.excludeIds = picker.excludeIds.concat(prevIds.filter(id => picker.excludeIds.indexOf(id) === -1));
					afterEditingSkillsChanged(target);
					return true;
				}
			});
			if (!writeSkillState(target, [])) return;
			if (prevKeep !== null && !writeFactorKeepCircleIds(target, null)) return;
			picker.excludeIds = picker.excludeIds.filter(id => prevIds.indexOf(id) === -1);
			afterEditingSkillsChanged(target);
		}

		/* ============================================================
		 * オススメサポ（本育成サポカ外スキル。special の②だけ＝setBased）
		 *
		 * 入口の行のボタンから、小窓を開く。①の絞り込みに合う、②に追加できる白スキルを最も多く得られるサポートカードの組み合わせと、
		 * そのカードで得られる白スキルの一覧を出し、チェックした白スキルを②に追加する。計算（outsideSolve）は純粋関数で、
		 * ここは小窓の状態と描画だけ。**計算するのは、開いたとき・「外す」「戻す」・「再計算」・条件の切り替えのときだけ**（チェックの付け外しでは再計算せず、フッターの数字だけを更新する）。
		 * 保存するのは除外（カードは①の roster.outsideCardExcluded、スキルは距離の区分ごとの recommendExcluded）と、「種類」「除外」「枚数」・残りの枠・ピンの指定
		 * （roster.outsideOptions。変えたら自動で計算し直す）。チェックの状態は保存しない。
		 * 追加は既存の一括追加と同じ受け皿（pickerSinkFor）。
		 * ============================================================ */
		const OUTSIDE_MSG_PENDING = '①で未選択のスキル取得イベントがあります';
		// 見出しの？の小窓は2つの項目をいつも両方出す（[オススメロジック]・[除外中]）
		const OUTSIDE_HELP_ITEMS = [
			['[オススメロジック]', '条件に応じた本育成のサポカで得られないスキルを、できるだけ多く得られる組み合わせを自動計算します。ランダムイベントのスキルやリストに追加済みのスキルも数えます。金スキルは、因子化率の向上を加味して金スキル+白スキルで2個分として数えてオススメしていますが、表示上は金スキル+白スキルを1種類として数えています。'],
			['[除外中]', 'ここで除外したスキルは、距離区分（短距離/マイル/中距離/長距離/距離指定なし）ごとに保存され、レース条件が変わっても適用されます。例：京都3000mで除外したスキルは、中山2500mのオススメサポの計算においても除外される。']
		];
		// 種類の指定を満たせないとき: 種類ごとには足りているのに、組み合わせとして満たせないときの1行
		const OUTSIDE_MSG_COMBO = 'この組み合わせでは指定を満たせません';
		const OUTSIDE_MSG_OVER = '指定が6枚を超えています';
		// ピン止め。今のピンを全部入れられる組み合わせが無くなるとき（ピンを押した・小窓の中の操作）のトースト
		const OUTSIDE_MSG_PIN_NG = '条件を満たすサポカの組がありません';   // 折り返さないように「組み合わせ」でなく「組」
		// 入れ直せなかったピンの行の Pt の代わりの文字（理由ごと。added は普通の追加済みの行・gold／unknown は行を出さない）
		const OUTSIDE_PIN_REASON_TEXT = { none: '組み合わせなし', taken: '本育成で取得', off: '本育成で不要', distance: '①の絞り込み不一致', style: '①の絞り込み不一致', surface: '①の絞り込み不一致', race: 'レース条件不一致' };
		outsidePanelOps = { state: () => outsideTypeState(), cycle: (k, guard) => outsideCycle(k, guard), setKinds: (n, guard) => outsideSetKinds(n, guard), hold: (id) => outsideHoldCard(id), release: (id) => outsideReleaseCard(id) };
		const outsideUi = { el: null, open: false, count: OUTSIDE_COUNT_DEFAULT, token: 0, computing: false, result: null, checked: new Set(), excludedOpen: false, opener: null, applied: '', appliedKey: RECOMMEND_NONE_KEY, appliedDist: [], appliedLegacy: [], pinNone: [], focusPin: null };

		/** いまの除外スキル: 距離の区分（key）の除外（recommendExcluded）と、このセットだけの除外（以前の保存値 roster.outsideSkillExcluded）。引けるIDだけ */
		function outsideSkillState() {
			const roster = rosterOutsideSink ? rosterOutsideSink.getRoster() : null;
			const key = recommendDistKeyOf(roster || {});
			return { key: key, dist: recommendExcludedIdsOf(key), legacy: outsideSkillExcludedIdsOf(roster) };
		}
		/** 除外スキルの集合の印（計算に使ったときと、いまとで比べる）。区分と、引けるIDを並べて連ねたもの */
		function outsideSkillKey() { const s = outsideSkillState(); return s.key + '|' + s.dist.slice().sort().join(',') + '|' + s.legacy.slice().sort().join(','); }

		/**
		 * 本育成編成がそろっているか（満たさなくても小窓は開く。満たさないときは見出しの右に注記を出し、欠けた編成のまま計算する）。育成ウマ娘が選ばれている・サポカが6枚そろっている・距離／脚質／バ場がすべて指定されている。
		 * 「指定なし」は resolvedFilterOf(roster) にその軸のキーが無いこと（未設定・空・知らない値）。①が空のセット（roster が無い）も満たさない。
		 */
		function outsideRosterReady(roster) {
			if (!roster || !roster.umaId || !findUma(roster.umaId)) return false;
			if ((roster.cardIds || []).filter(id => id && findCard(id)).length < ROSTER_CARD_SLOTS) return false;
			const f = resolvedFilterOf(roster);
			return ROSTER_FILTER_AXIS_KEYS.every(k => f[k] !== undefined);
		}
		/** ①の表に「！」（選ぶ必要があるのにまだ選んでいないイベント）が1つでもあるか。events の pending で判定する（取得の切り替えの未確認は、オススメサポの探索を止める理由にしない） */
		function outsideHasPendingEvents(roster) {
			return rosterSkillResultOf(roster).events.some(e => e.pending);
		}

		function outsideMarkup() {
			return '<div class="usd-modal-panel usd-out-panel" role="dialog" aria-modal="true" aria-label="オススメサポ">'
				+ '<div class="usd-out-head">'
				+ '<div class="usd-out-headl"><p class="usd-out-title"><span data-usd-el="outside-title">オススメサポ</span>'
				+ '<button type="button" class="uma-help-btn" data-usd-act="outside-help" data-usd-el="outside-help" aria-haspopup="dialog" aria-expanded="false" aria-label="オススメサポの説明" title="オススメサポの説明">?</button></p>'
				// 題名の右に①の絞り込みの値（例「中距離・先行・芝」。表示だけ。すべて未指定なら出さない。syncOutsideRosterSel）
				+ '<span class="usd-head-filter" data-usd-el="outside-roster-filter" hidden></span>'
				+ '<span class="usd-out-incomplete" data-usd-el="outside-incomplete" role="status" hidden>本育成編成が完了していません</span></div>'
				+ '<button type="button" class="usd-icon-btn uma-icon-btn" data-usd-act="outside-close" data-usd-el="outside-close" aria-label="閉じる"><i data-lucide="x" class="w-4 h-4"></i></button>'
				+ '</div>'
				+ '<div class="usd-out-body" data-usd-el="outside-body"><div data-usd-el="outside-main"></div></div>'
				+ '<div class="usd-modal-foot usd-out-foot" data-usd-el="outside-foot" hidden>'
				+ '<p class="usd-out-partial" data-usd-el="outside-partial" hidden>途中の結果です（時間内に探し切れませんでした）</p>'
				// 1行目「得られるスキル XX種（追加済み YY種, 金スキル Z種）」と「N,NNN Pt」。2行目はボタンだけ
				+ '<p class="usd-out-total"><span class="usd-out-total-kinds" data-usd-el="outside-total"></span><span class="usd-out-total-pt" data-usd-el="outside-total-pt"></span></p>'
				+ '<div class="usd-out-selrow">'
				+ '<button type="button" class="uma-btn uma-btn--secondary usd-out-recalc" data-usd-act="outside-recalc" data-usd-el="outside-recalc" hidden><i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> 再計算</button>'
				+ '<button type="button" class="uma-btn uma-btn--primary usd-out-add" data-usd-act="outside-add" data-usd-el="outside-add" disabled>追加</button></div>'
				+ '</div></div>';
		}
		function ensureOutsideUi() {
			if (outsideUi.el) return outsideUi.el;
			injectStyles();
			const el = global.document.createElement('div');
			el.className = 'usd-modal';
			el.hidden = true;
			el.setAttribute('data-usd-el', 'outside-modal');
			el.innerHTML = outsideMarkup();
			global.document.body.appendChild(el);
			outsideUi.el = el;
			el.addEventListener('click', (e) => {
				if (e.target === el) { closeOutsideAdvisor(); return; }
				const b = e.target.closest('[data-usd-act]');
				if (!b || !el.contains(b)) return;
				const act = b.dataset.usdAct;
				if (act === 'outside-close') closeOutsideAdvisor();
				else if (act === 'outside-help') openPopover({ key: 'outside-help', title: 'オススメサポ', build: (body) => {
					// 項目ごとに1つの p（見出しの行＋本文）。入れ物の textContent は2項目を続けた文
					const box = infoEl('div', 'usd-out-help'); box.setAttribute('data-usd-el', 'outside-help-text');
					OUTSIDE_HELP_ITEMS.forEach(([head, text], i) => { const p = infoEl('p', ''); p.setAttribute('data-usd-el', 'outside-help-item'); const s = infoEl('strong', '', head); p.appendChild(s); p.appendChild(infoEl('br', '')); p.appendChild(document.createTextNode(text)); box.appendChild(p); });
					body.appendChild(box);
				}, btn: b, opener: b, refocus: '[data-usd-act="outside-help"]' });
				else if (act === 'outside-card-info') {
					openOutsideCardInfo(b, b.dataset.cardId, outsideUi.result);
				}
				else if (act === 'outside-count-open') openOutsideCountPopover(b);
				else if (act === 'outside-type-cycle') { if (outsideCycle(b.dataset.key, outsidePinGuard)) outsideTypeChanged('[data-usd-el="outside-type"][data-key="' + b.dataset.key + '"]'); }
				else if (act === 'outside-exclude-open') openOutsideExcludePopover(b);
				else if (act === 'outside-exclude') { if (!outsidePinsSurviveOrToast({ excludeCardId: b.dataset.cardId })) return; if (rosterOutsideSink && rosterOutsideSink.setExcluded(b.dataset.cardId, true)) outsideRun(); }
				else if (act === 'outside-skill-pin') outsideTogglePin(b.dataset.skillId);
				else if (act === 'outside-pinsearch') openOutsidePinSearch(b);
				else if (act === 'outside-restore') { if (rosterOutsideSink && rosterOutsideSink.setExcluded(b.dataset.cardId, false)) outsideRun(); }
				else if (act === 'outside-excl-toggle') { outsideUi.excludedOpen = !outsideUi.excludedOpen; renderOutside(); }
				// 区分の除外は、戻すと反映の通知（recommendExcludedListeners）で計算し直す。このセットだけの除外（以前の保存値）は保存値を消して計算し直す
				else if (act === 'outside-restore-skill') { if (b.dataset.scope === 'set') { if (rosterOutsideSink && rosterOutsideSink.setSkillExcluded(b.dataset.skillId, false)) outsideRun(); } else setRecommendExcluded(outsideUi.appliedKey, b.dataset.skillId, false); }
				else if (act === 'outside-restore-all') { if (rosterOutsideSink) rosterOutsideSink.clearExcluded(); if (!clearRecommendExcluded(outsideUi.appliedKey)) outsideRun(); }
				else if (act === 'outside-recalc') outsideRun();
				else if (act === 'outside-add') outsideAdd();
				// 残りの枠のカードを選ぶ（①のカード選択と同じ小窓）／指定を外す
				else if (act === 'outside-pin-pick') outsidePickPinned(b);
				else if (act === 'outside-unpin') { if (outsideReleaseCard(b.dataset.cardId, outsidePinGuard)) outsideRun(); }
			});
			// チェックの付け外しでは再計算しない（フッターの数字だけを更新する）
			el.addEventListener('change', (e) => {
				const box = e.target;
				if (box && box.getAttribute && box.getAttribute('data-usd-el') === 'outside-kinds') { if (outsideSetKinds(Number(box.value), outsidePinGuard)) outsideTypeChanged('[data-usd-el="outside-kinds"]'); else box.value = String(outsideTypeState().kinds); return; }
				if (!box || !box.getAttribute || box.getAttribute('data-usd-el') !== 'outside-check') return;
				if (box.checked) outsideUi.checked.add(box.value); else outsideUi.checked.delete(box.value);
				// 外した行は、いまの距離の区分の除外（userData の recommendExcluded）として保存する（付け直すと記録から消える）。元に戻すに積む。再計算はしない（「再計算」を押すまで反映しない）
				setRecommendExcluded(recommendDistKeyOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : {}), box.value, !box.checked, { silent: true, quiet: true });
				updateOutsideFoot();
			});
			global.addEventListener('resize', () => { if (outsideUi.open && !el.hidden) outsideFitNicks(el); });
			recommendExcludedListeners.push(() => { if (outsideUi.open && outsideUi.el && !outsideUi.el.hidden) outsideRun(); });
			global.document.addEventListener('keydown', (e) => {
				if (e.key !== 'Escape' || e.defaultPrevented || !outsideUi.open || outsideUi.el.hidden) return;
				// 上に重ねたピン止めの検索の小窓が開いている間は、そちらが閉じる（オススメサポは閉じない）
				if (isPinSearchPickerOpen()) return;
				closeOutsideAdvisor();
				e.preventDefault();
			});
			refreshIcons();
			return el;
		}

		/** オススメサポの題名の右の①の絞り込みの値（表示だけ。値は計算と同じ①の編成の resolvedFilterOf。すべて未指定なら出さない） */
		function syncOutsideRosterSel(roster) {
			const sel = outsideUi.el ? q(outsideUi.el, 'outside-roster-filter') : null;
			if (!sel) return;
			const text = rosterFilterSummaryOf(resolvedFilterOf(roster || {}));
			sel.textContent = text;
			sel.hidden = !text;
		}
		function openOutsideAdvisor(btn) {
			const roster = rosterOutsideSink ? rosterOutsideSink.getRoster() : null;
			const el = ensureOutsideUi();
			syncOutsideRosterSel(roster);
			outsideUi.open = true;
			outsideUi.excludedOpen = false;
			outsideUi.result = null;
			outsideUi.checked = new Set();
			outsideUi.pinNone = [];
			outsideUi.focusPin = null;
			outsideUi.opener = btn || null;
			el.hidden = false;
			syncModalScrollLock();
			toastLiftFn = outsideSyncToastLift;
			const closeBtn = q(el, 'outside-close');
			if (closeBtn) focusNoScroll(closeBtn);
			outsideRun();
			if (outsideHasPendingEvents(roster)) toast(OUTSIDE_MSG_PENDING, 'warn');
		}
		/**
		 * 小窓が開いている間の知らせの位置。フッター（「得られるスキル」の行）の上端より上に出すよう、ページの知らせが読む
		 * --usd-toast-bottom（画面の下端からの距離）を入れる。フッターが無いとき（候補なし）と、閉じたときは外す（ページの既定の位置に戻る）。
		 */
		function outsideSyncToastLift() {
			const root = global.document.documentElement;
			const el = outsideUi.el;
			const foot = el && outsideUi.open && !el.hidden ? q(el, 'outside-foot') : null;
			if (!foot) { root.style.removeProperty('--usd-toast-bottom'); return; }
			// フッターが無いとき（指定を満たせない・候補なし）は、小窓の上端より上に出す（短くなった小窓の見出しを隠さない）
			const panel = el.querySelector('.usd-out-panel');
			const top = foot.hidden ? (panel ? panel.getBoundingClientRect().top : global.innerHeight) : foot.getBoundingClientRect().top;
			root.style.setProperty('--usd-toast-bottom', Math.max(0, Math.round(global.innerHeight - top + 8)) + 'px');
		}
		function closeOutsideAdvisor() {
			if (!outsideUi.el) return;
			outsideUi.open = false;
			toastLiftFn = null;
			global.document.documentElement.style.removeProperty('--usd-toast-bottom');
			outsideUi.token++;
			closeSkillInfo();
			outsideUi.el.hidden = true;
			syncModalScrollLock();
			const o = outsideUi.opener;
			outsideUi.opener = null;
			if (o && o.isConnected && typeof o.focus === 'function') focusNoScroll(o);
			else { const again = global.document.querySelector('[data-usd-act="outside-open"]'); if (again) focusNoScroll(again); }
		}

		/** 計算して描き直す。小窓を開いたとき・「外す」「戻す」・「再計算」・枚数の切り替えのときだけ呼ぶ。結果が出るまで「計算中…」。毎回、探索を最初から全部やり直す（前の順位の次点を足すのではない）。記録されている除外カード・除外スキルを反映する */
		async function outsideRun(runOpts) {
			const ro = runOpts || {};
			const tok = ++outsideUi.token;
			// この計算に効かせる除外スキル（記録されているもの）。「除外中」の行はこれを出す（チェックを外しただけで、まだ反映していないものは、チェックリストの中の外れた行として見える）
			const applied = outsideSkillState();
			outsideUi.appliedKey = applied.key; outsideUi.appliedDist = applied.dist; outsideUi.appliedLegacy = applied.legacy;
			outsideUi.applied = outsideSkillKey();
			outsideUi.computing = true;
			outsideUi.result = null;
			// 計算に使った問題を持っておく（ピンの判定で使う）。計算中は空
			outsideSetHeld(null);
			renderOutside();
			const live = () => tok === outsideUi.token && outsideUi.open;
			await outsideRunRanked({ prevPins: ro.pressedPin ? (ro.prevPins || []) : null, live: live,
				onPinNg: () => { toast(OUTSIDE_MSG_PIN_NG, 'warn'); outsideRun(); },
				onFirst: (r, none) => {
					outsideUi.computing = false;
					outsideUi.result = r;
					outsideUi.pinNone = none;
					outsideUi.checked = new Set(outsideCheckedOf(r, none));
					renderOutside();
				}
			});
		}

		/**
		 * 因子周回の計算。1位の組を求めて onFirst(result, none, ranked) を呼び、onRank があれば2位〜5位を1つずつ onRank(ranks, done) で知らせる。live() が偽になったら止める。
		 * 保存したピン（skillPins）を渡す。組み合わせが無いピン（理由 none）は、押したばかりのピン（prevPins が配列）なら保存を戻して onPinNg()、
		 * それ以外（小窓の外の変更のあとに開いたときなど）は、そのピンを除いて計算し直し、none で知らせる（保存は残す）
		 */
		async function outsideRunRanked(o) {
			let r;
			// 「低効果」を除外しているときは、効果の段階のデータを先に読む（読めなければ低効果では何も外さず、計算は続ける）
			const exNow = outsideOptionsOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : null).exclude;
			if ((exNow[OUTSIDE_EXCLUDE_EXTRA_KEY] || []).indexOf('lowEffect') !== -1) {
				try { await loadSkillEffectLevels(); } catch (e) { /* 読めなくても計算は止めない */ }
				if (!o.live()) return;
			}
			// 同じものとして扱うスキルの組を先に読む（読めなければ組を使わずに計算する）
			try { await ensureEquivalentsLoaded(); } catch (e) { /* 読めなくても計算は止めない */ }
			if (!o.live()) return;
			// 枚数・種類・絞り込みは、セットの指定（roster.outsideOptions）を計算の側が読む
			let prepared = null;
			let pins = outsideOptionsOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : null).skillPins;
			const none = [];
			const addedNow = skillIdsOf(currentTarget()) || [], sortBy = o.sort;
			try {
				for (;;) {
					prepared = null;
					r = await outsideSolve({ addedSkillIds: addedNow, pinSkillIds: pins, sortBy: sortBy, onPrepared: (p) => { prepared = p; } });
					if (!o.live()) return;
					if (!(r && r.ok && r.pinInfeasible)) break;
					if (o.prevPins && rosterOutsideSink) {
						rosterOutsideSink.setOptions({ skillPins: o.prevPins });
						o.onPinNg();
						return;
					}
					const ng = (r.pins ? r.pins.rejected : []).filter(x => x.reason === OUTSIDE_PIN_REASON.none).map(x => x.skillId);
					const rest = pins.filter(id => ng.indexOf(id) === -1);
					ng.forEach(id => { if (none.indexOf(id) === -1) none.push(id); });
					if (ng.length === 0 || rest.length === pins.length) break;
					pins = rest;
				}
			}
			catch (e) { if (global.console) global.console.error('[UmaSkillDeckCore] オススメサポの計算で例外', e); r = { ok: false, reason: 'error' }; }
			if (!o.live()) return;
			if (prepared && r && r.ok) outsideSetHeld({ prob: prepared.prob, K: prepared.K, result: r });
			const ranked = !!(r && r.ok && r.picked && r.picked.length > 0);
			o.onFirst(r, none, ranked);
			if (ranked && o.onRank) await outsideRankRun({ addedSkillIds: addedNow, pinSkillIds: pins, sortBy: sortBy }, r, o.live, o.onRank);
		}
		/** はじめにチェックを付けるスキル。off は外してあるスキル（距離の区分の除外） */
		function outsideCheckedOf(r, none, off) {
			return r && r.ok ? r.skills.filter(s => !s.added && !(off && off.has(s.skillId)) && none.indexOf(s.skillId) === -1).map(s => s.skillId) : [];
		}
		/* ---- ピン止めの画面（保存は roster.outsideOptions.skillPins・押した時点）---- */
		/** 今効いているピン（保存したピンから、組み合わせが無いとして外して計算しているもの〔pinNone〕を除いたもの。押した順） */
		function outsideActivePins(none) {
			const saved = outsideOptionsOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : null).skillPins;
			return saved.filter(id => (none || outsideUi.pinNone).indexOf(id) === -1);
		}
		/**
		 * 小窓の中の操作（over … { count, typeMin, pinned〔残りの枠のカード〕, excludeCardId〔外すカード〕, options〔roster.outsideOptions に書く項目〕}）のあとも、今のピンを全部入れられる組み合わせが残るか。
		 * 変えたあとの条件で問題を組み立て（outsideBuild）、判定（outsidePinFeasible）だけを回す。残らない（ng）ときだけ false。
		 * 種類の指定そのものが満たせないとき・打ち切り・問題が作れないときは true（計算に任せる）
		 */
		function outsidePinsSurvive(over, none) {
			const roster = rosterOutsideSink ? rosterOutsideSink.getRoster() : null;
			const pins = outsideActivePins(none);
			if (!roster || pins.length === 0) return true;
			const o = over || {};
			// options があれば、書いたあとの編成で読み直す（指定の枚数が変わると、提案の枚数と初めの友人も変わる）
			let after = roster;
			const patch = o.options || (o.kinds !== undefined ? { kinds: o.kinds } : null);
			if (patch) {
				after = Object.assign({}, roster, { outsideOptions: Object.assign({}, outsideOptionsRawOf(roster), patch) });
				const store = isNoPlanRoster(roster) ? noPlanFactorStoreOf(roster) : null;
				if (store) after.noPlanFactor = Object.assign({}, store, patch);
			}
			const opt = outsideOptionsOf(after);
			const K = OUTSIDE_COUNT_CHOICES.indexOf(o.count) !== -1 ? o.count : opt.count;
			let prob;
			try {
				// 「何種類以上」があるときは、結果と同じ組み立て（種類の選び方を決めてから判定）で確かめる
				if (opt.kinds > 1) {
					const p = outsidePrepare({ roster: after, addedSkillIds: skillIdsOf(currentTarget()) || [], count: K, typeMin: o.typeMin || opt.typeMin,
						pinnedCardIds: outsidePinnedOf(o.pinned || opt.pinned, K), excludedCardIds: o.excludeCardId ? [o.excludeCardId] : [], pinSkillIds: pins });
					return !(p && p.pinNone);
				}
				prob = outsideBuild({ roster: after, addedSkillIds: skillIdsOf(currentTarget()) || [], typeMin: outsideSlotsOf(outsidePinnedOf(o.pinned || opt.pinned, K), o.typeMin || opt.typeMin, opt.friend).need,
					pinnedCardIds: outsidePinnedOf(o.pinned || opt.pinned, K), excludedCardIds: o.excludeCardId ? [o.excludeCardId] : [], pinSkillIds: pins });
			} catch (e) { return true; }
			if (!prob || !prob.ok || !prob.reqBits || prob.reqBits.length === 0) return true;
			if (outsidePinFeasible(prob, K, { pins: [], deadlineMs: OUTSIDE_PIN_JUDGE_MS }).result !== 'ok') return true;
			return outsidePinFeasible(prob, K, { deadlineMs: OUTSIDE_PIN_JUDGE_MS }).result !== 'ng';
		}
		/** 書く前の確かめ（outsideHoldCard などに渡す） */
		const outsidePinGuard = (patch) => outsidePinsSurviveOrToast({ options: patch });
		function outsidePinsSurviveOrToast(over) {
			if (outsidePinsSurvive(over)) return true;
			toast(OUTSIDE_MSG_PIN_NG, 'warn');
			return false;
		}
		/**
		 * ピンのボタン（行の［チェックボックス］の右）。付けるときは押したあとのピン全部（今効いているピン＋押したもの）で判定する（outsidePinCheck）。
		 *   ok … 付けて保存し、計算し直す／ng … 付けない（保存も変えない）・トースト／unknown・timeout … 付けて保存し、計算に任せる（結果が組み合わせなしなら、外して保存を戻し・トースト）
		 * 外すときは保存から消して計算し直す。どちらも「元に戻す」には積まない
		 */
		function outsideTogglePin(skillId) {
			if (!rosterOutsideSink || typeof skillId !== 'string' || !skillId || outsideUi.computing) return;
			const saved = outsideOptionsOf(rosterOutsideSink.getRoster()).skillPins;
			outsideUi.focusPin = skillId;
			if (saved.indexOf(skillId) !== -1) {
				if (rosterOutsideSink.setOptions({ skillPins: saved.filter(id => id !== skillId) })) outsideRun();
				return;
			}
			const j = outsidePinCheck(outsideActivePins().concat([skillId]));
			if (j.result === 'ng') { outsideUi.focusPin = null; toast(OUTSIDE_MSG_PIN_NG, 'warn'); return; }
			if (!rosterOutsideSink.setOptions({ skillPins: saved.concat([skillId]) })) return;
			if (j.result === 'ok') outsideRun(); else outsideRun({ pressedPin: skillId, prevPins: saved });
		}
		/**
		 * 最上段に出すピンの行（保存の順）: [{ skillId, skill: { skillId, name }, reason }]。reason … null（結果に入ったピン）／none・taken・off・distance・style・surface・race（入れ直せなかったピン）。
		 * added（②に追加済み）は普通の追加済みの行のまま（ここには出さない）。gold・unknown は画面からは起きない想定なので、行を出さない（保存は残す）
		 */
		function outsidePinRowsOf(r) {
			if (!r || !r.ok || !rosterOutsideSink) return [];
			const saved = outsideOptionsOf(rosterOutsideSink.getRoster()).skillPins;
			if (saved.length === 0) return [];
			const rej = new Map(((r.pins && r.pins.rejected) || []).map(x => [x.skillId, x.reason]));
			const out = [];
			saved.forEach(id => {
				const s = (r.skills || []).find(x => x.skillId === id);
				if (s && s.pinned && !s.added) { out.push({ skillId: id, skill: s, reason: null }); return; }
				if (s && s.added) return;
				// none のピンは、外して計算した結果にたまたま入っていても「組み合わせなし」の行にする（チェックの対象から外してある。outsideRun）
				const reason = outsideUi.pinNone.indexOf(id) !== -1 ? OUTSIDE_PIN_REASON.none : rej.get(id);
				if (reason && OUTSIDE_PIN_REASON_TEXT[reason]) out.push({ skillId: id, skill: { skillId: id, name: s ? s.name : getSkillName(id) }, reason: reason });
			});
			return out;
		}
		/** ピンのアイコン（線の形は lucide の pin）。未＝細い線・斜め45度／済＝塗り・まっすぐ（向きと塗りは CSS） */
		const OUTSIDE_PIN_SVG = '<svg class="usd-out-pin-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M12 17v5"/>'
			+ '<path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/></svg>';
		function outsidePinBtnHtml(skillId, name, on) {
			return '<button type="button" class="usd-out-pin" data-usd-act="outside-skill-pin" data-usd-el="outside-pin" data-skill-id="' + esc(skillId) + '" aria-pressed="' + (on ? 'true' : 'false') + '"'
				+ ' aria-label="' + esc(name + (on ? '：ピン止め中。押すとピン止めを外します' : '：ピン止めしていません。押すとピン止めします')) + '">' + OUTSIDE_PIN_SVG + '</button>';
		}

		/** 対象Y種: そのカードで得られるスキルのうち、今の計算の対象のもの（カード名の小窓で「対象」の札が付くスキル＝openOutsideCardInfo の targets）の種数（countSkillKinds。金と前段の白で1種） */
		function outsideTargetKindsOf(c) {
			return c ? countSkillKinds((c.skillIds || []).concat(c.goldIds || [])) : 0;
		}
		/** 虫眼鏡のレンズの中にピン（lucide の pin を縮めた形） */
		const OUTSIDE_PINSEARCH_SVG = '<svg class="usd-out-pinsearch-ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">'
			+ '<circle cx="10" cy="10" r="7"/><path d="m15.2 15.2 5.3 5.3"/>'
			+ '<path d="M10 12.6v2.4"/><path d="M7.2 12.6h5.6v-.7a.9.9 0 0 0-.5-.8l-.8-.4a.9.9 0 0 1-.5-.8V7.6h.4a.9.9 0 0 0 0-1.8H8.6a.9.9 0 0 0 0 1.8H9v2.3a.9.9 0 0 1-.5.8l-.8.4a.9.9 0 0 0-.5.8Z"/></svg>';
		function outsidePinSearchBtnHtml() {
			return '<button type="button" class="usd-out-pin usd-out-pinsearch" data-usd-act="outside-pinsearch" data-usd-el="outside-pinsearch" aria-haspopup="dialog" aria-expanded="false"'
				+ ' aria-label="' + esc(PIN_SEARCH_LABEL) + '" title="' + esc(PIN_SEARCH_LABEL) + '">' + OUTSIDE_PINSEARCH_SVG + '</button>';
		}
		/**
		 * ピン止めするスキルを探す（「除外中」の左のアイコン）。②の「テキストで検索」の部品の小窓（openPinSearchPicker）を、この小窓の上に重ねる。
		 * 候補は白スキルと金スキル。選べないもの（理由の文つき）は、母集団の計算（outsidePopulationOf）に候補をピンとして渡して、入れ直せない理由を読む（今のピンの理由の文）。
		 * 金は「金スキル」・②で追加済みは「追加済み」。母集団の元に無いもの（unknown）は候補に出さない。
		 * 選べる行を押すと、行のピンのボタンと同じ扱い（outsideTogglePin。保存・計算）でピン止めする。もうピン止めしているスキルは変えない（ピンのボタンへ戻るだけ）
		 */
		function openOutsidePinSearch(btn) {
			if (!rosterOutsideSink || outsideUi.computing) return;
			const roster = rosterOutsideSink.getRoster() || {};
			const addedIds = skillIdsOf(currentTarget()) || [];
			const reasons = new Map();
			let pop = null;
			const reasonOf = (id) => {
				if (reasons.has(id)) return reasons.get(id);
				if (!pop) {
					// 1回の計算で候補の全部の理由を読む（白の候補全部をピンとして渡す。金・母集団の元に無いものも理由が返る）
					const ids = Array.from(new Set(buildSkillTextIndex({ searchableOnly: true, withGold: true }).map(p => p.id)));
					pop = outsidePopulationOf(roster, { addedSkillIds: addedIds, pins: ids });
					const rej = new Map(((pop && pop.pinRejected) || []).map(x => [x.skillId, x.reason]));
					ids.forEach(x => {
						const why = rej.get(x);
						reasons.set(x, !why ? '' : why === OUTSIDE_PIN_REASON.gold ? '金スキル' : why === OUTSIDE_PIN_REASON.added ? '追加済み' : (OUTSIDE_PIN_REASON_TEXT[why] || null));
					});
				}
				if (!reasons.has(id)) reasons.set(id, outsideIsGold(id) ? '金スキル' : null);
				return reasons.get(id);
			};
			if (btn) btn.setAttribute('aria-expanded', 'true');
			const refocus = () => {
				const again = outsideUi.el ? outsideUi.el.querySelector('[data-usd-el="outside-pinsearch"]') : null;
				if (again) { again.setAttribute('aria-expanded', 'false'); if (outsideUi.open) focusNoScroll(again); }
			};
			openPinSearchPicker({ addedIds: addedIds, reasonOf: reasonOf, onClose: refocus,
				pin: (id) => {
					const pb = outsideUi.el ? outsideUi.el.querySelector('[data-usd-el="outside-pinsearch"]') : null;
					if (pb) pb.setAttribute('aria-expanded', 'false');
					const saved = outsideOptionsOf(rosterOutsideSink.getRoster()).skillPins;
					if (saved.indexOf(id) !== -1) {
						const row = outsideUi.el ? outsideUi.el.querySelector('[data-usd-el="outside-pin"][data-skill-id="' + id + '"]') : null;
						if (row) focusNoScroll(row); else refocus();
						return;
					}
					outsideTogglePin(id);
					// ng（トースト）で付けなかったときは、開いたアイコンへ戻す
					if (outsideOptionsOf(rosterOutsideSink.getRoster()).skillPins.indexOf(id) === -1) refocus();
				} });
		}

		/**
		 * カードのタイル（2段）。[種別アイコン]｜[二つ名（小さめ）／名前]｜[レアリティのバッジ／＋N種 ×]。名前の部分を押すとカードの情報（outside-card-info）。
		 * 面は無彩色・外枠は細い線1本（編成に入れ済みの番号つきは少し太い無彩色の線）。色が出るのは種別アイコンとレアリティバッジだけ。
		 * 「外す」「解除」は×印（見た目は小さく、押せる範囲は44px。読み上げは候補のカードは「外す」・編成のカードは「解除」）。「戻す」は文字のまま
		 */
		function outsideCardTileHtml(c, o) {
			const cardId = c.cardId;
			const card = findCard(cardId);
			const label = card ? formatEntryLabel(card) : cardId;
			const name = card ? formatEntryShortLabel(card) : cardId;
			const nick = card && card.title ? '[' + card.title + ']' : '';
			const n = cardTypeOrderOf(card);
			const kind = cardKindText(n, card && card.rarity);
			const glyph = o.btnText === '外す' || o.btnText === '解除';
			// オススメのカードと残りの枠に指定したカードは、SSR の札を種別アイコンの下へ・下の段に「対象Y種」（o.target。結果に無いカードは出さない）。除外中のカード（「戻す」）には出さない
			const t2 = o.el === 'outside-card' || o.el === 'outside-pinned';
			return '<div class="usd-out-card' + (o.slot ? ' usd-out-card--pinned' : '') + (t2 ? ' usd-out-card--t2' : '') + '" data-usd-el="' + o.el + '" data-card-id="' + esc(c.cardId) + '"' + (o.slot ? ' data-slot="' + o.slot + '"' : '')
				+ (n !== null ? ' data-type-order="' + n + '"' : '') + (card && card.rarity ? ' data-rarity="' + esc(card.rarity) + '"' : '') + '>'
				+ '<span class="usd-out-card-lead">' + cardTypeIconHtml(n) + (t2 ? cardRarityIconHtml(card && card.rarity) : '') + '</span>'
				+ '<button type="button" class="usd-out-card-main" data-usd-act="outside-card-info" data-usd-el="outside-card-main" data-card-id="' + esc(cardId) + '" aria-haspopup="dialog" aria-label="' + esc(label + (kind ? '（' + kind + '）' : '') + 'の情報') + '" title="' + esc(label) + '">'
				// 残りの枠に指定したカードは、①のカード枠と同じ番号の札を先頭に付けて、オススメで選んだカードと見分ける
				+ (o.slot ? '<span class="usd-roster-legend-no usd-out-card-slot" aria-hidden="true">' + o.slot + '</span>' : '')
				+ '<span class="usd-out-card-names">' + (nick ? '<span class="usd-out-card-nick" data-usd-el="outside-card-nick">' + esc(nick) + '</span>' : '') + '<span class="usd-out-card-name" data-usd-el="outside-card-name">' + esc(name) + '</span></span></button>'
				+ '<span class="usd-out-card-side">' + (t2 ? '' : cardRarityIconHtml(card && card.rarity))
				+ '<span class="usd-out-card-sub' + (glyph ? ' usd-out-card-sub--x' : ' usd-out-card-sub--t') + '">' + (o.gain !== undefined ? '<span class="usd-out-card-gain" data-usd-el="outside-card-gain">＋' + o.gain + '種</span>' : '')
				+ '<button type="button" class="usd-out-card-btn usd-out-card-x" data-usd-act="' + o.act + '" data-usd-el="' + o.btnEl + '" data-card-id="' + esc(cardId) + '" aria-label="' + esc(name + 'を' + o.btnText) + '">'
				+ (glyph ? '<span class="usd-out-card-xg" aria-hidden="true">×</span>' : '<span class="usd-out-card-xt">' + o.btnText + '</span>') + '</button></span>'
				+ (t2 && o.target !== undefined ? '<span class="usd-out-card-target" data-usd-el="outside-card-target">対象' + o.target + '種</span>' : '') + '</span></div>';
		}
		/** 二つ名が「[」＋3文字＋「…」も入らない幅のときは、二つ名を出さず名前だけにする（名前も入らなければ名前を省略）。描き直し・幅の変化のたびに呼ぶ */
		function outsideFitNicks(root) {
			if (!root) return;
			const nicks = Array.from(root.querySelectorAll('.usd-out-card-nick'));
			nicks.forEach(n => { n.hidden = false; });
			nicks.forEach(n => {
				if (n.scrollWidth <= n.clientWidth + 1) return;   // 全部入っている
				const probe = n.cloneNode(false);
				probe.removeAttribute('data-usd-el');
				probe.style.cssText = 'position:absolute;visibility:hidden;flex:none;max-width:none;overflow:visible;';
				probe.textContent = n.textContent.slice(0, 4) + '…';
				n.parentNode.appendChild(probe);
				const need = probe.getBoundingClientRect().width;
				n.parentNode.removeChild(probe);
				if (n.clientWidth < need - 0.5) n.hidden = true;
			});
		}


		/**
		 * 残りの枠のカードを選ぶ。①のカード選択の小窓（rosterOutsideSink.pickCard）を、この小窓の上に出す。
		 * 選んだカードは枠の順に指定へ足し（セットに保存）、計算し直す。指定済みのカードと、同じキャラクターのカードは選べない。
		 * 同じキャラクターは、グループのカードならメンバー全員で見る（②のパネルの pickFactorCard と同じ。members: true）。
		 * グループでないカードどうしは charaName の1人どうしの比べ
		 */
		function outsidePickPinned(btn) {
			if (!rosterOutsideSink || typeof rosterOutsideSink.pickCard !== 'function') return;
			const cur = outsideOptionsOf(rosterOutsideSink.getRoster()).pinned;
			const charas = [];
			cur.forEach(id => outsideCharasOfCard(findCard(id)).forEach(n => { if (charas.indexOf(n) === -1) charas.push(n); }));
			rosterOutsideSink.pickCard({ used: cur, charas: charas, members: true, onPick: (id) => {
				if (!outsideHoldCard(id, outsidePinGuard)) return;
				outsideRun();
				const again = outsideUi.el ? outsideUi.el.querySelector('[data-usd-el="outside-unpin"][data-card-id="' + id + '"]') : null;
				if (again) focusNoScroll(again); else if (btn && btn.isConnected) focusNoScroll(btn);
			} });
		}
		/** 自分で入れる。友人は1枚なので、前の友人と入れ替える */
		function outsideHoldCard(id, guard) {
			const r = rosterOutsideSink.getRoster(), friend = outsideIsFriendId(id);
			const own = outsideOwnPinnedOf(r).filter(x => x !== id && !(friend && outsideIsFriendId(x)));
			if (own.length >= 5) return false;
			const patch = { pinned: own.concat([id]) };
			if (friend) { patch.friend = 1; patch.friendFree = false; }
			if (guard && !guard(patch)) return false;
			return rosterOutsideSink.setOptions(patch);
		}
		/** 指定を外す */
		function outsideReleaseCard(id, guard) {
			const patch = { pinned: outsideOwnPinnedOf(rosterOutsideSink.getRoster()).filter(x => x !== id) };
			if (id === outsideLatestFriendId()) patch.friendFree = true;
			if (guard && !guard(patch)) return false;
			return rosterOutsideSink.setOptions(patch);
		}
		/** 小窓「種類指定」の中身（今の画面と新しい画面で共通） */
		function outsideTypeState() {
			const o = outsideOptionsOf(rosterOutsideSink.getRoster()), sl = outsideSlotsOf(o.pinned, o.typeMin, o.friend);
			const types = [1, 2, 3, 4, 5].map(t => { const v = o.typeMin[t] || 0, next = Object.assign({}, o.typeMin, { [t]: v + 1 });
				return { key: String(t), name: OUTSIDE_TYPE_NAMES_JA[t], text: v ? v + '枚以上' : 'なし', value: v, minus: v > 0, plus: v < 6 && outsideSlotsOf(o.pinned, next, o.friend).rest >= 0 }; });
			types.push({ key: 'friend', name: '友人', text: o.friend + '枚', value: o.friend, minus: o.friend === 1, plus: o.friend === 0 && outsideSlotsOf(o.pinned, o.typeMin, 1).rest >= 0 });
			return { types: types, kinds: o.kinds, maxKinds: sl.maxKinds, used: sl.used };
		}
		/** 種類の絵を押したとき: 1枚増やす。これ以上増やせない枚数の次は 0 に戻る。key は '1'〜'5' と 'friend' */
		function outsideCycle(key, guard) {
			const row = outsideTypeState().types.find(x => x.key === key);
			if (!row || !(row.plus || row.value)) return false;
			const v = row.plus ? row.value + 1 : 0, roster = rosterOutsideSink.getRoster(), o = outsideOptionsOf(roster);
			if (key === 'friend') {
				// 友人 0 は「友人を入れない」。自分で入れた友人も外す
				const patch = v ? { friend: 1, friendFree: false } : { friend: 0, pinned: outsideOwnPinnedOf(roster).filter(x => !outsideIsFriendId(x)) };
				if (guard && !guard(patch)) return false;
				return rosterOutsideSink.setOptions(patch);
			}
			const typeMin = Object.assign({}, o.typeMin);
			if (v) typeMin[key] = v; else delete typeMin[key];
			if (guard && !guard({ typeMin: typeMin })) return false;
			return rosterOutsideSink.setOptions({ typeMin: typeMin });
		}
		/** 「何種類以上」を選んだとき */
		function outsideSetKinds(n, guard) { return n >= 1 && n <= outsideTypeState().maxKinds && (!guard || guard({ kinds: n })) && rosterOutsideSink.setOptions({ kinds: n }); }
		const outsideKindText = (k) => (k <= 1 ? '種類数は自由' : k >= 6 ? '6種類' : k + '種類以上');
		/** 「何種類以上」の選択欄と、種類の絵の1行（押すたびに1枚増える）。押せない絵は点線 */
		function outsideKindSelectHtml() {
			const st = outsideTypeState();
			return '<select class="usd-out-kinds" data-usd-el="outside-kinds" aria-label="種類の数">' + [1, 2, 3, 4, 5, 6].map(k => '<option value="' + k + '"' + (k === st.kinds ? ' selected' : '') + (k > st.maxKinds ? ' disabled' : '') + '>' + outsideKindText(k) + '</option>').join('') + '</select>';
		}
		function outsideTypeRowHtml() {
			return '<div class="usd-out-tyrow" role="group" aria-label="種類ごとの枚数">' + outsideTypeState().types.map(x => {
				const off = !x.plus && !x.value;
				return '<button type="button" class="usd-out-ty' + (x.value ? ' on' : '') + '" data-usd-act="outside-type-cycle" data-usd-el="outside-type" data-key="' + x.key + '" title="' + x.name + '" aria-label="' + x.name + ' ' + x.value + '枚"' + (off ? ' disabled' : '') + '>'
					+ cardTypeIconHtml(x.key === 'friend' ? OUTSIDE_FRIEND_TYPE : Number(x.key), 'usd-out-ty-ico') + '<b>' + x.value + '</b></button>';
			}).join('') + '</div>';
		}
		/** 枚数・種類の数を変えたあと: 数はすぐ描き直し、計算は続けて押し終わってから（350ms）1回だけ */
		let outsideTypeTimer = 0;
		function outsideTypeChanged(focusSel) {
			outsideUi.token++;
			renderOutside();
			const el = outsideUi.el.querySelector(focusSel); if (el) el.focus({ preventScroll: true });
			clearTimeout(outsideTypeTimer);
			outsideTypeTimer = setTimeout(() => { if (outsideUi.open) outsideRun().then(() => { const b = outsideUi.el.querySelector(focusSel), a = global.document.activeElement; if (b && (!a || a === global.document.body)) b.focus({ preventScroll: true }); }); }, 350);
		}
		/**
		 * 「除外」の選択欄。押しボタン［低効果］［デバフ］［視野］［持久力回復］（逃げのときは［中団・後方］も）。
		 * 押すと、その値を除外する／除外をやめる。外す規則は outsideExcludesSkill（ある軸で持つ値がすべて除外されているときだけ外す）。
		 * 押すたびにセットの指定（roster.outsideOptions.exclude）に書いて、自動で計算し直す（選択欄は開いたまま）。オススメサポの母集団にだけ効く。
		 */
		function openOutsideExcludePopover(btn) {
			openPopover({ key: 'outside-exclude', title: '除外', btn: btn, opener: btn, refocus: '[data-usd-el="outside-exclude-btn"]',
				build: (body) => {
					const list = infoEl('div', 'usd-out-chiprow');
					list.setAttribute('role', 'group');
					list.setAttribute('aria-label', '除外');
					list.setAttribute('data-usd-el', 'outside-exclude-list');
					const chips = [];
					outsideExcludeChips().forEach(c => {
						const b = infoEl('button', 'usd-out-segbtn usd-out-filterchip', c.t);
						b.type = 'button';
						b.setAttribute('data-usd-el', 'outside-exclude-chip');
						b.setAttribute('data-axis', c.key);
						b.setAttribute('data-value', c.v);
						b.addEventListener('click', () => {
							if (!rosterOutsideSink) return;
							const cur = outsideOptionsOf(rosterOutsideSink.getRoster()).exclude;
							const next = {};
							Object.keys(cur).forEach(k => { next[k] = cur[k].slice(); });
							const vals = next[c.key] || [];
							const i = vals.indexOf(c.v);
							if (i === -1) vals.push(c.v); else vals.splice(i, 1);
							if (vals.length === 0) delete next[c.key]; else next[c.key] = vals;
							if (rosterOutsideSink.setOptions({ exclude: next })) { update(); outsideRun(); }
						});
						list.appendChild(b);
						chips.push(b);
					});
					// 逃げのときだけ、5つ目「中団・後方」（押してある＝除外）
					let posChip = null;
					if (rosterOutsideSink && isFrontRunnerStyle(resolvedFilterOf(rosterOutsideSink.getRoster()).style)) {
						posChip = infoEl('button', 'usd-out-segbtn usd-out-filterchip', POSITION_EXCLUDE_LABEL);
						posChip.type = 'button';
						posChip.setAttribute('data-usd-el', 'outside-exclude-chip');
						posChip.setAttribute('data-axis', OUTSIDE_EXCLUDE_EXTRA_KEY);
						posChip.setAttribute('data-value', OUTSIDE_POSITION_CHIP);
						posChip.addEventListener('click', () => {
							const included = outsideOptionsOf(rosterOutsideSink.getRoster()).positionIncluded;
							if (rosterOutsideSink.setOptions({ positionIncluded: !included })) { update(); outsideRun(); }
						});
						list.appendChild(posChip);
						list.classList.add('usd-out-chiprow--five');
					}
					body.appendChild(list);
					function update() {
						if (posChip) posChip.setAttribute('aria-pressed', outsideOptionsOf(rosterOutsideSink.getRoster()).positionIncluded ? 'false' : 'true');
						const ex = outsideOptionsOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : {}).exclude;
						chips.forEach(b => { const on = (ex[b.getAttribute('data-axis')] || []).indexOf(b.getAttribute('data-value')) !== -1; b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
					}
					update();
				} });
		}
		/** 除外している値の表示名（低効果・デバフ・視野・持久力回復の並び）。見出し行のボタンの文字に使う */
		function outsideExcludeLabels(ex) {
			return outsideExcludeChips().filter(c => (ex[c.key] || []).indexOf(c.v) !== -1).map(c => c.t);
		}
		/** オススメサポ・脚質オススメの小窓のスキル名に付ける説明の小窓の指定（名前を押すと説明が上に重なる） */
		function recommendInfoOpts(id) {
			return { skillId: id, trigger: 'self' };
		}
		/** オススメサポの小窓の中のスキル名だけ: 説明の小窓の下部に「このスキルが得られるサポートカード」。脚質オススメは recommendInfoOpts のまま */
		function outsideInfoOpts(id) {
			return { skillId: id, trigger: 'self', foot: (body) => appendSkillCardsPanel(body, id) };
		}
		/** 行の Pt の文言（そのスキルだけ。前段は含めない）。合計（フッター）は前段も含むので、前段をチェックしていないときは行の合計より大きくなる */
		function outsideRowPtText(skillId) {
			const row = skillPtData.skillPt instanceof Map ? skillPtData.skillPt.get(skillId) : null;
			if (!row) return 'Pt 未収録';
			if (row.pt === 0) return 'Pt 不要';
			const p = outsidePtOf([skillId]);
			return p.ok ? formatPtNumber(p.own) + ' Pt' : '';
		}

		function renderOutside() {
			const el = outsideUi.el;
			if (!el) return;
			const main = q(el, 'outside-main');
			const roster = rosterOutsideSink ? rosterOutsideSink.getRoster() : {};
			const excl = outsideExcludedIdsOf(roster);
			const r = outsideUi.result;
			const ok = !!(r && r.ok);
			// 見出し行: 「カード」＋「除外：…▾」「種類 ▾」「5枚 ▾」。
			// 指定があるボタンは濃色。「種類 2」＝指定の合計枚数。「除外：デバフ・持久力回復」＝除外している値（入りきらない分は「…」）
			const opt = outsideOptionsOf(roster);
			const tSum = outsideTypeMinSum(opt.typeMin);
			const exLabels = outsideExcludeLabels(opt.exclude);
			if (rosterOutsideSink && isFrontRunnerStyle(resolvedFilterOf(rosterOutsideSink.getRoster()).style) && !opt.positionIncluded) exLabels.push(POSITION_EXCLUDE_LABEL);
			const optBtn = (act, el, label, on) => '<button type="button" class="usd-out-segbtn usd-out-optbtn" data-usd-act="' + act + '" data-usd-el="' + el + '" aria-haspopup="dialog" aria-expanded="false" aria-pressed="' + (on ? 'true' : 'false') + '">'
				+ esc(label) + '<span class="usd-out-optcaret" aria-hidden="true">▾</span></button>';
			let h = '<div class="usd-out-cardsbar"><span class="usd-out-cardsbar-title">カード</span>'
				+ '<span class="usd-out-seg" role="group" aria-label="指定">'
				+ '<button type="button" class="usd-out-segbtn usd-out-optbtn usd-out-exbtn2" data-usd-act="outside-exclude-open" data-usd-el="outside-exclude-btn" aria-haspopup="dialog" aria-expanded="false" aria-pressed="' + (exLabels.length > 0 ? 'true' : 'false') + '"'
					+ ' aria-label="' + esc('除外' + (exLabels.length > 0 ? '：' + exLabels.join('・') : 'なし')) + '" title="' + esc(exLabels.length > 0 ? '除外：' + exLabels.join('・') : '除外') + '">'
					+ '<span class="usd-out-optlabel" data-usd-el="outside-exclude-label">' + esc('除外' + (exLabels.length > 0 ? '：' + exLabels.join('・') : '')) + '</span><span class="usd-out-optcaret" aria-hidden="true">▾</span></button>'
				+ outsideKindSelectHtml()
				+ '<button type="button" class="usd-out-segbtn usd-out-optbtn" data-usd-act="outside-pin-pick" data-usd-el="outside-pin-btn"' + (opt.pinned.filter(id => id !== outsideLatestFriendId()).length >= 5 ? ' disabled' : '') + '>サポカを選ぶ</button>'
				+ '</span></div>' + outsideTypeRowHtml();
			// 結果のカードが無いとき（指定を満たせない・候補が無い）は、カードの欄とチェックリストの高さを取らない（空白を出さない）
			const bare = !outsideUi.computing && !(ok && r.cards.length > 0);
			// カード（2列×3行）。種数の増分の大きい順
			h += '<div class="usd-out-cards' + (bare ? ' usd-out-cards--bare' : '') + '" data-usd-el="outside-cards">';
			const by = ok ? new Map(r.cards.map(c => [c.cardId, c])) : new Map();
			if (ok) {
				(r.kindOrder || r.cards.map(c => c.cardId)).forEach(id => {
					const c = by.get(id);
					if (!c || c.pinned) return;
					h += outsideCardTileHtml(c, { el: 'outside-card', gain: c.kindGain, target: outsideTargetKindsOf(c), act: 'outside-exclude', btnEl: 'outside-exclude', btnText: '外す' });
				});
			}
			// 残りの枠（6 − 枚数）: 指定したカード（「外す」で指定を解除）か、「N サポカを選ぶ」（①のカード枠と同じ番号の札）
			for (let s = opt.count + 1; s <= ROSTER_CARD_SLOTS; s++) {
				const pid = opt.pinned[s - opt.count - 1];
				if (pid) {
					const pc = by.get(pid);
					h += outsideCardTileHtml({ cardId: pid }, { el: 'outside-pinned', gain: pc ? pc.kindGain : undefined, target: pc ? outsideTargetKindsOf(pc) : undefined, act: 'outside-unpin', btnEl: 'outside-unpin', btnText: '解除', slot: s });   // 指定したカードは「解除」（オススメのカードの「外す」と分ける）
				} else {
					h += '<button type="button" class="usd-out-slot" data-usd-act="outside-pin-pick" data-usd-el="outside-slot" data-slot="' + s + '" aria-label="' + s + '枚目のサポカを選ぶ">'
						+ '<span class="usd-roster-legend-no" aria-hidden="true">' + s + '</span><span class="usd-out-slot-text">サポカを選ぶ</span></button>';
				}
			}
			h += '</div>';
			// 除外中（カードかスキルが1件以上あるときだけ）。「除外中：X枚・Y種（距離）▾」と、右端の「すべて戻す」（Y は距離の区分の除外と、このセットだけの除外〔以前の保存値〕の種数）
			const exDist = outsideUi.appliedDist.filter(id => !!findSkill(id));
			const exSet = outsideUi.appliedLegacy.filter(id => !!findSkill(id));
			const exSkillN = new Set(exDist.concat(exSet)).size;
			// 左端にピン止めするスキルを探すアイコン。除外が1件も無いときは、同じ位置にアイコンだけの行（除外中の文・すべて戻す は出さない）
			if (excl.length === 0 && exSkillN === 0) {
				h += '<div class="usd-out-excl usd-out-excl--none" data-usd-el="outside-pinrow"><div class="usd-out-exhead"><span class="usd-out-exleft">' + outsidePinSearchBtnHtml() + '</span></div></div>';
			}
			if (excl.length > 0 || exSkillN > 0) {
				// 表記はいつも短い形「除外中：X枚・Y種（距離）」（カードの除外が0件なら枚数を書かない・スキルの除外が0件なら種数と距離を書かない）。
				// ボタンは上の「カード」の行の「種類 5▾」と同じ部品（.usd-out-segbtn .usd-out-optbtn。長いときは「…」で切る）。
				// 読み上げ名は語を補った形（「除外中：カードX枚・スキルY種（距離）」。▾▴は入れない）
				const dist = exSkillN > 0 ? '（' + recommendDistLabel(outsideUi.appliedKey) + '）' : '';
				const parts = (excl.length > 0 ? [excl.length + '枚'] : []).concat(exSkillN > 0 ? [exSkillN + '種' + dist] : []);
				const spoken = (excl.length > 0 ? ['カード' + excl.length + '枚'] : []).concat(exSkillN > 0 ? ['スキル' + exSkillN + '種' + dist] : []);
				const arrow = outsideUi.excludedOpen ? '▴' : '▾';
				h += '<div class="usd-out-excl" data-usd-el="outside-excl"><div class="usd-out-exhead"><span class="usd-out-exleft">'
					+ outsidePinSearchBtnHtml()
					+ '<button type="button" class="usd-out-segbtn usd-out-optbtn usd-out-exbtn2" data-usd-act="outside-excl-toggle" data-usd-el="outside-excl-toggle" aria-expanded="' + (outsideUi.excludedOpen ? 'true' : 'false') + '"'
					+ ' aria-label="' + esc('除外中：' + spoken.join('・')) + '">'
					+ '<span class="usd-out-optlabel" data-usd-el="outside-excl-label">' + esc('除外中：' + parts.join('・')) + '</span><span class="usd-out-optcaret" aria-hidden="true">' + arrow + '</span></button>'
					+ '</span><button type="button" class="usd-out-card-btn usd-out-restore-all" data-usd-act="outside-restore-all" data-usd-el="outside-restore-all">すべて戻す</button></div>';
				if (outsideUi.excludedOpen) {
					h += '<div class="usd-out-exlist" data-usd-el="outside-excl-list">';
					if (excl.length > 0) {
						h += '<div class="usd-out-cards usd-out-cards--excl">';
						excl.forEach(id => { h += outsideCardTileHtml({ cardId: id }, { el: 'outside-excl-card', act: 'outside-restore', btnEl: 'outside-restore', btnText: '戻す' }); });
						h += '</div>';
					}
					// scope: dist＝距離の区分の除外（recommendExcluded）／set＝このセットだけの除外（以前の保存値 roster.outsideSkillExcluded。効かせ続け、「戻す」で外したときだけ保存値を消す）
					const exRow = (id, scope) => '<div class="usd-out-exskill" data-usd-el="outside-excl-skill" data-scope="' + scope + '" data-skill-id="' + esc(id) + '">'
						// 名前を押すと説明の小窓（下の attachSkillInfoIn。下線は②のパネルの名前と同じ）。除外中なので分類の色は付けない
						+ '<span class="usd-out-exskill-name"><button type="button" class="usd-panel-namebtn usd-out-exskill-namebtn" data-usd-info="' + esc(id) + '">' + esc(getSkillName(id)) + '</button></span>'
						+ (scope === 'set' ? '<span class="usd-out-exscope" data-usd-el="outside-excl-scope">このセットのみ</span>' : '')
						+ '<button type="button" class="usd-out-card-btn" data-usd-act="outside-restore-skill" data-usd-el="outside-restore-skill" data-scope="' + scope + '" data-skill-id="' + esc(id) + '" aria-label="' + esc(getSkillName(id) + 'を戻す') + '">戻す</button></div>';
					exDist.forEach(id => { h += exRow(id, 'dist'); });
					exSet.forEach(id => { h += exRow(id, 'set'); });
					h += '</div>';
				}
				h += '</div>';
			}
			// チェックリスト（白スキル。金スキルは出さない）
			h += '<div class="usd-results usd-out-list' + (bare ? ' usd-out-list--bare' : '') + '" data-usd-el="outside-list">';
			if (outsideUi.computing) h += '<p class="usd-out-note" data-usd-el="outside-busy">計算中…</p>';
			// 種類の指定を満たせないとき: 結果を出さず、足りない種類を添える（チェックリストとフッターの数字は出さない。自動で緩めない）。
			// 種類ごとには足りているのに組み合わせとして満たせないときは、種類を並べず1行だけ
			else if (ok && r.infeasible) {
				const names = outsideTypeNames();
				h += '<p class="usd-out-note usd-out-infeasible" data-usd-el="outside-infeasible">'
					+ (r.shortTypes.length > 0
						? '<span>指定を満たす組み合わせがありません</span><span data-usd-el="outside-short">足りない種類：' + esc(r.shortTypes.map(t => names.get(t) || String(t)).join('・')) + '</span>'
						: '<span data-usd-el="outside-combo">' + (r.over ? OUTSIDE_MSG_OVER : OUTSIDE_MSG_COMBO) + '</span>')
					+ '</p>';
			}
			else if (!ok || r.cards.length === 0) h += '<p class="usd-out-note" data-usd-el="outside-empty">提案できるサポカがありません</p>';
			else if (r.skills.length === 0 && outsidePinRowsOf(r).length === 0) h += '<p class="usd-out-note" data-usd-el="outside-none">得られるスキルがありません</p>';
			else {
				// ピンを付けた行は最上段（押した順）。入れ直せなかったピンも最上段に残し、Pt の代わりに理由・チェックは押せない
				const top = outsidePinRowsOf(r);
				const topIds = new Set(top.map(x => x.skillId));
				const row = (s, pin) => {
					if (s.added) {
						return '<label class="usd-row usd-row--excluded usd-out-row" data-usd-el="outside-row" data-usd-excluded="1" data-skill-id="' + esc(s.skillId) + '">'
							+ '<input type="checkbox" data-usd-el="outside-check-added" value="' + esc(s.skillId) + '" disabled/>'
							// 追加済みの行にはピンを置かない（同じ幅の空き）
							+ '<span class="usd-out-pin-sp" aria-hidden="true"></span>'
							+ '<button type="button" class="usd-out-name usd-roster-skillname--btn usd-out-namebtn" data-usd-info="' + esc(s.skillId) + '">' + esc(s.name) + '</button>'
							+ '<span class="usd-row-reason" data-usd-el="outside-added-mark">追加済み</span></label>';
					}
					const reason = pin && pin.reason ? OUTSIDE_PIN_REASON_TEXT[pin.reason] : '';
					return '<label class="usd-row usd-out-row' + (pin ? ' usd-out-row--pinned' : '') + '" data-usd-el="outside-row" data-skill-id="' + esc(s.skillId) + '"' + (pin ? ' data-usd-pinned="1"' : '') + (reason ? ' data-usd-pin-reason="' + esc(pin.reason) + '"' : '') + '>'
						+ (reason
							? '<input type="checkbox" data-usd-el="outside-check-pinned" value="' + esc(s.skillId) + '" disabled/>'
							: '<input type="checkbox" data-usd-el="outside-check" value="' + esc(s.skillId) + '"' + (outsideUi.checked.has(s.skillId) ? ' checked' : '') + '/>')
						+ outsidePinBtnHtml(s.skillId, s.name, !!pin)
						// 名前の文字に①の表と同じ分類の色（追加済みの灰色の行は灰色のまま）
						+ '<button type="button" class="usd-out-name usd-roster-skillname--btn usd-out-namebtn' + pickerNameToneClass(s.skillId) + '" data-usd-info="' + esc(s.skillId) + '">' + esc(s.name) + '</button>'
						+ (reason
							? '<span class="usd-out-pt usd-out-pinreason" data-usd-el="outside-pin-reason">' + esc(reason) + '</span></label>'
							: '<span class="usd-out-pt" data-usd-el="outside-row-pt">' + esc(outsideRowPtText(s.skillId)) + '</span></label>');
				};
				top.forEach(x => { h += row(x.skill, x); });
				r.skills.forEach(s => { if (!topIds.has(s.skillId)) h += row(s, null); });
			}
			h += '</div>';
			main.innerHTML = h;
			// スキル名を押すと、①の表のスキル名と同じスキルの詳細（既存の部品）。チェックは変えない（ボタンはラベルの切り替えの対象外）
			attachSkillInfoIn(main, outsideInfoOpts);
			const inc = q(el, 'outside-incomplete');
			if (inc) inc.hidden = outsideRosterReady(roster);
			syncOutsideRosterSel(roster);
			outsideFitNicks(main);
			// ピンを押したあとの描き直しでは、同じスキルのピンのボタンへ戻す（計算が終わってから）
			if (!outsideUi.computing && outsideUi.focusPin) {
				const pb = main.querySelector('[data-usd-el="outside-pin"][data-skill-id="' + outsideUi.focusPin + '"]');
				outsideUi.focusPin = null;
				if (pb) focusNoScroll(pb);
			}
			updateOutsideFoot();
			// 小窓の高さが変わったら、出ている知らせの位置も合わせる（計算のあとで小窓が短くなる場合）
			if (outsideUi.open && toastLiftFn === outsideSyncToastLift) outsideSyncToastLift();
		}

		/**
		 * フッター（2行）。1行目「得られるスキル XX種（追加済み YY種, 金スキル Z種）」と「N,NNN Pt」、2行目は［再計算］［追加］。チェックの付け外しではここだけを更新する。
		 *   XX … チェックしている白スキル＋追加済みの白スキル（YY を含む）に、その前段を持つ金スキルを足して、種数（countSkillKinds。金と前段の白で1種）で数えたもの
		 *   YY … 追加済みの白スキルの数（0 なら出さない）／Z … XX に入る金スキルの数（0 なら出さない）
		 *   Pt … チェックしている白スキルの Pt の合計（追加済みは含めない）
		 */
		function outsideFootSummary(r) {
			const checked = r.skills.filter(s => !s.added && outsideUi.checked.has(s.skillId)).map(s => s.skillId);
			const added = r.skills.filter(s => s.added).map(s => s.skillId);
			const sel = new Set(checked.concat(added));
			const anc = outsideAncestorsFn();
			const golds = r.golds.map(g => g.skillId).filter(g => anc(g).some(p => sel.has(p)));
			const parts = [];
			if (added.length > 0) parts.push('追加済み ' + added.length + '種');
			if (golds.length > 0) parts.push('金スキル ' + golds.length + '種');
			const p = outsidePtOf(checked);
			return {
				checked: checked,
				kindsText: '得られるスキル ' + countSkillKinds(Array.from(sel).concat(golds)) + '種' + (parts.length > 0 ? '（' + parts.join(', ') + '）' : ''),
				ptText: p.ok ? formatPtNumber(p.total) + ' Pt' + (p.unpriced.length > 0 ? '＋未収録 ' + p.unpriced.length + '種' : '') : ''
			};
		}
		function updateOutsideFoot() {
			const el = outsideUi.el;
			if (!el) return;
			const foot = q(el, 'outside-foot');
			const r = outsideUi.result;
			const ok = !!(r && r.ok && r.cards.length > 0);
			if (!outsideUi.computing && !ok) { foot.hidden = true; foot.removeAttribute('data-state'); return; }
			foot.hidden = false;
			if (!ok) {   // 計算中: 高さを保ったまま見えなくする（開いた直後に小窓の高さが跳ねないように）
				foot.setAttribute('data-state', 'busy');
				q(el, 'outside-partial').hidden = true;
				q(el, 'outside-total').textContent = '得られるスキル 0種';
				q(el, 'outside-total-pt').textContent = '0 Pt';
				q(el, 'outside-add').disabled = true;
				q(el, 'outside-recalc').hidden = true;
				return;
			}
			foot.removeAttribute('data-state');
			q(el, 'outside-partial').hidden = !r.partial;
			const sum = outsideFootSummary(r);
			q(el, 'outside-total').textContent = sum.kindsText;
			q(el, 'outside-total-pt').textContent = sum.ptText;
			q(el, 'outside-add').disabled = sum.checked.length === 0;
			// 計算中のほかは、状態が変わっていなくても「再計算」を出す（押したときの計算は outsideRun のまま）
			q(el, 'outside-recalc').hidden = false;
		}

		/** 追加。チェックされた白スキルを、既存の一括追加と同じ受け皿で②に足す（2種以上なら「元に戻す」付きの知らせ）。足したら小窓を閉じる */
		function outsideAdd() {
			const r = outsideUi.result;
			if (!r || !r.ok) return;
			const ids = r.skills.filter(s => !s.added && outsideUi.checked.has(s.skillId)).map(s => s.skillId);
			if (ids.length === 0) return;
			// 提案のカードを、このセットの①（roster.outsideOptions.cards）に保存する（②の星取表の列と無効の段の材料）。書くのはここ（「追加」）だけで、計算が終わるたびには書かない。
			// 並びは小窓のカードの並び（増分の順。指定したカードは除く）のあとに、残りの枠に指定したカード（枠の順）。前の保存は置き換える
			// 「元に戻す」でカードも戻すので、書く前のカードを覚えておく
			const cards = rosterOutsideSink ? outsideCardsToKeep(r) : null;
			const w = outsideWrite(ids, cards);
			closeOutsideAdvisor();
			if (w.added.length >= UNDO_MIN_BULK_ADD) outsidePushUndo(w);
		}
		function outsideCardsToKeep(r) {
			const pinnedNow = outsideOptionsOf(rosterOutsideSink.getRoster()).pinned;
			const by = new Map(r.cards.map(c => [c.cardId, c]));
			const order = (r.kindOrder || r.cards.map(c => c.cardId)).filter(id => by.has(id) && !by.get(id).pinned);
			return order.concat(pinnedNow.filter(id => by.has(id)));
		}
		/** カード（cards。null なら触らない）とスキルを書く。返り値は outsidePushUndo に渡す控え */
		function outsideWrite(ids, cards) {
			let cardsBefore = null, cardsWritten = null;
			if (rosterOutsideSink && cards) {
				// outsideOptionsOf の cards は並べたもの。戻すのは保存の順のまま
				cardsBefore = outsideCardIdsOf(outsideOptionsRawOf(rosterOutsideSink.getRoster()).cards);
				rosterOutsideSink.setOptions({ cards: cards });
				cardsWritten = outsideOptionsOf(rosterOutsideSink.getRoster()).cards;
			}
			const sink = pickerSinkFor(currentTarget(), 'list');
			const baseline = sink.probe();
			const added = sink.add(ids) || [];
			return { sink: sink, baseline: baseline, added: added, cardsBefore: cardsBefore, cardsWritten: cardsWritten };
		}
		function outsidePushUndo(w) {
			const sink = w.sink, added = w.added, cardsBefore = w.cardsBefore, cardsWritten = w.cardsWritten;
			pushUndo({
				scope: sink.scope,
				baseline: w.baseline,
				doneLabel: 'オススメサポ ' + added.length + '種を追加しました',
				notice: 'オススメサポ ' + added.length + '種を追加しました',
				undoneLabel: '追加した' + added.length + '種を取り消しました',
				available: sink.available,
				probe: () => sink.probe(),
				apply: () => {
					// カード（outsideOptions.cards）も「追加」の前に戻す。追加のあとにパネルでカードを変えていたら、カードは今のまま（スキルだけ戻す）
					if (rosterOutsideSink && cardsBefore && !isNoPlanRoster(rosterOutsideSink.getRoster()) && JSON.stringify(outsideOptionsOf(rosterOutsideSink.getRoster()).cards) === JSON.stringify(cardsWritten)) {
						rosterOutsideSink.setOptions({ cards: cardsBefore });
						renderFactorCards();
					}
					return sink.remove(added.slice());
				}
			});
		}

		/**
		 * 入口の行の右端の固定の塊。
		 * 並びは「削除・虫眼鏡（4つの入口の小窓）・◎（◎を○に変えるモード。候補が無いときは出さない）・表示の切り替え」で、**表示の切り替えが一番右**。
		 * 塊は横に送らない（入口のボタンだけが横に送られる）ので、狭い幅でも常に見える。
		 * 「削除」はブラシの扱い（押すと削除の状態。タイルを押すとそのスキルを外す）。選んでいるときは 2px の枠（aria-pressed）
		 */
		function renderPalette() {
			const el = q(container, 'tier-row');
			if (!el) return;
			const del = paletteSel === PALETTE_DELETE;
			// ◎のボタン。◎の候補が無いときは出さず、モードも切る
			const cst = factorPtState(currentTarget());
			// ②独自の候補が無くても、①に関わる○の行（①の◎の候補）があれば出す
			const hasCircle = !!(cst && ((cst.circleCandidates && cst.circleCandidates.size > 0) || (cst.rosterCircle && cst.rosterCircle.candidates.size > 0)));
			if (!hasCircle) factorCircleMode = false;
			// 本育成編成なしのときは◎のボタンを出さず、モードにも入れない。保存してある値（keepCircleIds）は消さない（戻すとまた出る）
			const circleOff = !!(cst && cst.noPlan);
			if (circleOff && factorCircleMode) { setFactorSort(null); renderSelectedList(); }
			const circleLabel = factorCircleMode ? '◎を○に変えるモードを終える' : '◎を○に変えるモード';
			el.innerHTML = '<button type="button" class="usd-palette-clear usd-palette-del" data-usd-act="palette-pick" data-usd-el="palette-delete" data-icon="' + PALETTE_DELETE + '" aria-pressed="' + (del ? 'true' : 'false') + '"'
					+ ' aria-label="削除" title="押したスキルを②から外す"><i data-lucide="trash-2" class="w-4 h-4" aria-hidden="true"></i></button>'
				+ '<button type="button" class="usd-reset-btn usd-search-btn" data-usd-act="entry-search" data-usd-el="entry-search" aria-haspopup="dialog" aria-expanded="false" aria-label="スキルを探して追加" title="スキルを探して追加">'
					+ '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></button>'
				+ (hasCircle && !circleOff ?'<button type="button" class="usd-factor-circlebtn" data-usd-act="factor-circle-mode" data-usd-el="factor-circle-mode" aria-pressed="' + (factorCircleMode ? 'true' : 'false') + '"'
					+ ' aria-label="' + circleLabel + '" title="' + circleLabel + '"><span class="usd-roster-toneicon usd-roster-toneicon--circle" aria-hidden="true">'
					+ '<svg class="usd-roster-tonesvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.8"/></svg></span></button>' : '')
				// 表示の切り替え（カード一覧以外のときは◎のボタンと同じ選択の枠）
				+ factorViewBtnHtml(factorView);
			// 削除の状態は、スキルのまとまりの印でタイルの見た目にも出す（控えめな破線の枠と、名前の取り消しの線）
			const group = q(container, 'skill-group');
			if (group) group.classList.toggle('usd-skillgroup--delete', del);
			// ◎を○に変えるモード: すべての行の Pt を隠し、◎の候補の行だけ Pt の位置に◎／○（CSS）
			if (group) group.classList.toggle('usd-skillgroup--circle', factorCircleMode);
			refreshIcons();
			scanEntryRows();
			fitEntryHead();
		}
		/** 追加しないものの内訳（「追加済み N種」「本育成編成のため N種」「レース条件に合わないため N種」。0 の理由は出さない） */
		function recommendSkipReasons(plan) {
			const why = [];
			if (plan.already.length > 0) why.push('追加済み ' + plan.already.length + '種');
			if (plan.roster.length > 0) why.push('本育成編成のため ' + plan.roster.length + '種');
			if (plan.race.length > 0) why.push('レース条件に合わないため ' + plan.race.length + '種');
			return why;
		}
		/** plan.add を②に追加する（脚質オススメ）。label は知らせと「元に戻す」の文言に使う */
		function commitAddPlan(label, plan) {
			const target = currentTarget();
			const ids = skillIdsOf(target);
			if (!ids) return;
			const why = recommendSkipReasons(plan);
			if (plan.add.length === 0) { toast('追加できるスキルはありません' + (why.length > 0 ? '（' + why.join('・') + '）' : '')); return; }
			const prev = snapshot(ids);
			const add = plan.add.slice();
			pushUndo({
				scope: 'list',
				doneLabel: label + ' ' + add.length + '種を追加しました',
				notice: label + ' ' + add.length + '種を追加しました',
				undoneLabel: label + 'で追加した' + add.length + '種を取り消しました',
				available: whileOpen(target),
				probe: () => probeOf(skillIdsOf(target)),
				apply: () => {
					if (!writeSkillIds(target, snapshot(prev))) return false;
					picker.excludeIds = picker.excludeIds.filter(id => add.indexOf(id) === -1);
					afterEditingSkillsChanged(target);
					return true;
				}
			});
			if (!writeSkillIds(target, ids.concat(add))) return;
			picker.excludeIds = picker.excludeIds.concat(add.filter(id => picker.excludeIds.indexOf(id) === -1));
			afterAutoAdd(target);
		}
		/**
		 * 「サポカ外」の項目に出すもの（add）と、出さないもの（理由ごと。追加済み → 本育成編成 → レース条件 の順に1つだけ数える）。
		 * 候補は non-support-skills.json の全件。①の距離・脚質・バ場と、目標のレース条件（距離を含む）に合うものだけを足す（matchesFilters。タグが空の距離・脚質は万能）。
		 * **パッシブ（緑スキル）も白スキルと同じに、①の距離・脚質・バ場で絞る**（タグに距離・脚質・バ場を持たないパッシブは残る。レース条件の扱いは同じ）。
		 * ①の条件に合わないものも、レース条件に合わないものと同じ「レース条件に合わないため」に数える。進化スキルは data に入っていない。
		 */
		function outsideSkillPlanOf() {
			// レース場の印（trackVenue）を持つスキルはこの項目に出さない。レースに合うものは「緑スキル（レース条件）」の項目に出る
			const ids = (nonSupportState.status === 'ok' ? nonSupportState.ids : []).filter(id => ((getSkillTags(id) || {}).trackVenue || []).length === 0);
			const target = currentTarget();
			const cur = skillIdsOf(target) || [];
			const linked = linkedRosterOf(target);
			const race = setBased && linked ? raceOfRoster(linked) : null;
			const sel = linked ? resolvedFilterOf(linked) : {};
			const filters = {};
			Object.keys(sel).forEach(k => { filters[k] = [sel[k]]; });
			const hasFilter = Object.keys(filters).length > 0;
			const dist = raceLockedTargetOf(race);   // レースの距離が決まっているときは、区分だけでなくその距離で判定する
			const plan = { add: [], already: [], roster: [], race: [] };
			ids.forEach(id => {
				const s = findSkill(id);
				if (!s) return;
				if (cur.indexOf(id) !== -1) plan.already.push(id);
				else if (isPickerExcluded(id)) plan.roster.push(id);
				else if (isPickerRaceBlocked(id) || (hasFilter && !matchesFilters(s, filters, dist))) plan.race.push(id);
				else plan.add.push(id);
			});
			return plan;
		}
		/** 自動で足したあとの描画と通知（下書きに中身ができたら選択状態にする＝ほかの追加の経路と同じ） */
		function afterAutoAdd(target) {
			afterEditorPickerAdd(target);
			renderPickerResults();
			renderPasteReport();
		}

		/* ============================================================
		 * 脚質オススメ（入口の列の「オススメサポ」の次。special の②だけ＝setBased）
		 *
		 * ①のレースと脚質に合わせて、②へまとめて足すスキルを選ぶ小窓。オススメサポと同じ usd-modal の器（openPopover は使わない。
		 * スキル名を押すと説明を上に重ねるため。説明の小窓は共有の1つなので、器が共有の小窓だと説明を開いた時点で消える）。
		 * 項目は data/recommended-skills.json の sections の並び（緑スキル〔レース条件〕・シナリオスキル・ためらい・サポカ外・斜行）。
		 * 上に固定＝レースの選択・脚質の4つ／リスト（縦に送る）／下に固定＝「追加するスキル N種（合計 … Pt）」［やめる］［追加する］。
		 * レースと脚質は①の設定と共有する（選ぶと①にも書く。元に戻すには積まない＝①の絞り込み・レースと同じ）。チェックの状態は保存しない。
		 * ============================================================ */
		const STYLE_REASONS = { already: '②に追加済みのため', roster: '①で得るため', race: 'レース条件に合わないため' };   // excluded は区分の名前を添えて styleGrayClick が作る
		const STYLE_HELP_TEXT = 'レースと脚質に合うスキルを、②へまとめて追加します。グレーの行は、押すと追加できない理由が出ます。';
		const styleUi = { el: null, open: false, opener: null, userSet: new Map(), model: null, ptRows: null };

		/**
		 * 小窓の中身を求める（いまの②・①・レース・脚質から。保存しない）。
		 *   sections … [{ key, label, note?, rows: [{ id, name, gray, reason, defaultOn, entry }] }]（データの sections の並び）
		 *   skip … グレーの行と、「サポカ外」の項目に出さなかったものの数（追加済み・本育成編成・レース条件）。追加できるものが無いときの知らせに使う
		 * 脚質は ON／OFF の既定にだけ効く（脚質を持つ行は、選んだ脚質を styles に含むものだけ ON）。ユーザーが付け外ししたものは styleUi.userSet に残り、既定に勝つ。
		 */
		function styleAdvisorModel() {
			const target = currentTarget();
			const cur = skillIdsOf(target) || [];
			const have = new Set(withEquivalents(cur));
			const roster = rosterOutsideSink ? rosterOutsideSink.getRoster() : {};
			const race = setBased ? raceOfRoster(roster) : null;
			const sel = resolvedFilterOf(roster);
			const style = sel.style || null;
			const distCls = race ? raceDistanceClassOf(race) : (sel.distance || null);
			const doc = recommendedState;
			const skip = { already: [], roster: [], race: [] };
			const used = new Set(doc.skills.map(e => e.skillId));
			const distKey = recommendDistKeyOf(roster);
			const userEx = new Set(recommendExcludedIdsOf(distKey));   // 距離ごとの個別除外（隠さず「除外中」で出す）
			const classify = (id, entry) => {
				if (have.has(id)) return 'already';
				if (isPickerExcluded(id)) return 'roster';
				if (isPickerRaceBlocked(id)) return 'race';
				if (entry && entry.onlyWhenRaceDistanceClass && distCls && entry.onlyWhenRaceDistanceClass.indexOf(distCls) === -1) return 'race';
				if (userEx.has(id)) return 'excluded';
				return null;
			};
			const defaultOn = (entry) => {
				if (entry && entry.onlyWhenRaceDistanceClass && !distCls) return false;   // レースも①の距離も無いときは OFF
				if (entry && entry.styles && style) return entry.styles.indexOf(style) !== -1;
				return true;
			};
			const rowOf = (id, entry) => {
				const reason = classify(id, entry);
				if (reason && reason !== 'excluded') skip[reason].push(id);   // 除外中は追加できないものの内訳に数えない
				return { id: id, name: getSkillName(id), gray: !!reason, reason: reason, defaultOn: reason ? false : defaultOn(entry), entry: entry || null };
			};
			const sections = doc.sections.map(sec => {
				const out = { key: sec.key, label: sec.label, rows: [] };
				if (sec.source === RECOMMENDED_SOURCE_RACE) {
					if (!race) out.note = 'レースを選ぶと出ます';
					else raceConditionSkillIds(race).forEach(id => { if (!used.has(id)) { used.add(id); out.rows.push(rowOf(id, null)); } });
				} else if (sec.source === RECOMMENDED_SOURCE_NONSUPPORT) {
					const plan = outsideSkillPlanOf();
					['already', 'roster', 'race'].forEach(k => plan[k].forEach(id => { if (!used.has(id)) skip[k].push(id); }));
					plan.add.forEach(id => {
						if (used.has(id) || isLowEffectSkill(id)) return;   // 緑スキルの項目に出したものは重ねない・低効果は出さない
						used.add(id);
						const ex = userEx.has(id);
						out.rows.push({ id: id, name: getSkillName(id), gray: ex, reason: ex ? 'excluded' : null, defaultOn: !ex, entry: null });
					});
				} else {
					doc.skills.filter(e => e.section === sec.key).forEach(e => out.rows.push(rowOf(e.skillId, e)));
				}
				// 逃げのときは、中団・後方が条件のスキルを出さない（切り替えは置かない）
				if (isFrontRunnerStyle(style)) out.rows = out.rows.filter(r => !positionSkillIds.has(r.id));
				return out;
			});
			return { target: target, race: race, style: style, distCls: distCls, distKey: distKey, distLabel: recommendDistLabel(distKey), sections: sections, skip: skip };
		}
		/**
		 * 脚質オススメの中身（別の画面 js/pc/ 用。小窓は開かない・保存しない）。データを読むので Promise。
		 * { ok: false, message }（読めない）か { ok: true, race, style, distCls, distKey, distLabel, noPlan, skip,
		 *   sections: [{ key, label, note?, rows: [{ id, name, gray, reason, reasonText, defaultOn }] }] }
		 */
		async function stylePlan() {
			if (await ensureEquivalentsLoaded() !== 'ok') return { ok: false, message: RECOMMENDED_FAILED_MSG };
			if (await loadNonSupportSkills() !== 'ok') return { ok: false, message: NON_SUPPORT_FAILED_MSG };
			try { await loadSkillEffectLevels(); } catch (e) { /* 読めなくても低効果の判定をしないだけ */ }
			applyRosterHidden();
			const m = styleAdvisorModel();
			return snapshot({ ok: true, race: m.race, style: m.style, distCls: m.distCls, distKey: m.distKey, distLabel: m.distLabel, noPlan: styleNoPlan(), skip: m.skip,
				sections: m.sections.map(sec => ({ key: sec.key, label: sec.label, note: sec.note, rows: sec.rows.map(r => ({
					id: r.id, name: r.name, gray: r.gray, reason: r.reason, defaultOn: r.defaultOn,
					reasonText: !r.reason ? '' : (r.reason === 'excluded' ? m.distLabel + 'で除外中のため選べません' : STYLE_REASONS[r.reason])
				})) })) });
		}
		function styleRowChecked(row) {
			if (row.gray) return false;
			return styleUi.userSet.has(row.id) ? styleUi.userSet.get(row.id) : row.defaultOn;
		}
		function styleChosenIds() {
			const m = styleUi.model;
			if (!m) return [];
			const out = [];
			m.sections.forEach(sec => sec.rows.forEach(r => { if (styleRowChecked(r) && out.indexOf(r.id) === -1) out.push(r.id); }));
			return out;
		}
		/** ②のタイルと同じ数え方の Pt（②の「共通スキルのヒントLv」と①の状態を使う）。ids を②に足したときの計算。出せなければ null */
		function stylePtCalc(ids) {
			const target = currentTarget();
			const st = factorPtState(target);
			if (!st || !st.r || !st.r.ok || !st.inp || !st.inp.settings) return null;
			const all = st.ids.concat(ids.filter(id => st.ids.indexOf(id) === -1));
			// ②に足したときの行と同じく、◎の候補の○は◎で数える（候補の決まりは足したあとの②で見る）
			const setIds = (skillIdsOf(target) || []).concat(ids);
			const plan = factorCirclePlan(target, st.inp, setIds, all);
			const r = computeFactorSetPt({
				sources: st.inp.sources, rules: st.rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
				statusId: st.inp.settings.status, umaHintLevel: st.inp.settings.umaHintLevel, enabledSkillIds: st.inp.enabledIds, offSkillIds: st.inp.offIds || [],
				factorSkillIds: plan.pricedIds(all), tiers: plan.pricedTiers(tiersOf(target)), parentHintLevel: st.F, inheritedUnique: inheritedUniqueOf(target) || {}
			});
			// ①と重なる行（①のヒントLv が低い白・①の前段）は、足したときの差を出す（②の行と同じ）
			return r.ok ? { r: r, base: st.r, rowPts: factorRowPts(r, plan.circleOf, factorOverlapOf(r, st.inp, all), all), circleOf: plan.circleOf } : null;
		}
		function stylePtText(x) {
			return factorRowPtText(x);   // ①と重なる行は、足したときの差（−60 Pt など）
		}
		/** 行の Pt（そのスキルを②に足したときのタイルの Pt）。モデルを作ったときに、足せる行を全部足して1回で数える */
		function styleNoPlan() { return !!rosterOutsideSink && isNoPlanRoster(rosterOutsideSink.getRoster()); }
		function styleRowPtText(row) {
			if (row.gray || !styleUi.ptRows || styleNoPlan()) return '';   // 本育成編成なしのときは Pt を出さない
			return stylePtText(styleUi.ptRows.rowPts.get(row.id));
		}
		/** 「追加するスキル N種（合計 … Pt）」。合計は、チェックしたものを②に足したときの②の Pt の増え方（前段を含む）。Pt 未収録は合計に入れず、数を添える */
		function styleHeadText(ids) {
			let s = '追加するスキル ' + ids.length + '種';
			if (styleNoPlan()) return s;   // 本育成編成なしのときは合計の Pt を出さない
			const c = ids.length > 0 ? stylePtCalc(ids) : null;
			if (ids.length > 0 && c) {
				const last = c.r.cuts.length - 1;
				const sum = c.r.cuts[last].total - c.base.cuts[last].total;
				const unpriced = ids.filter(id => { const x = c.rowPts.get(id); return x && x.base === null; }).length;
				s += '（合計 ' + formatPtNumber(sum) + ' Pt' + (unpriced > 0 ? '・Pt 未収録 ' + unpriced + '種を除く' : '') + '）';
			} else if (ids.length === 0 && stylePtCalc([])) s += '（合計 0 Pt）';
			return s;
		}

		function styleMarkup() {
			return '<div class="usd-modal-panel usd-out-panel usd-sty-panel" role="dialog" aria-modal="true" aria-label="脚質オススメ">'
				+ '<div class="usd-out-head">'
				+ '<p class="usd-out-title"><span data-usd-el="style-title">脚質オススメ</span>'
				+ '<button type="button" class="uma-help-btn" data-usd-act="style-help" data-usd-el="style-help" aria-haspopup="dialog" aria-expanded="false" aria-label="脚質オススメの説明" title="脚質オススメの説明">?</button></p>'
				+ '<button type="button" class="usd-icon-btn uma-icon-btn" data-usd-act="style-close" data-usd-el="style-close" aria-label="閉じる"><i data-lucide="x" class="w-4 h-4"></i></button>'
				+ '</div>'
				+ '<div class="usd-sty-top" data-usd-el="style-top"></div>'
				+ '<div class="usd-out-body usd-sty-body" data-usd-el="style-body"></div>'
				+ '<div class="usd-modal-foot usd-out-foot" data-usd-el="style-foot">'
				+ '<p class="usd-out-total"><span class="usd-out-total-kinds" data-usd-el="style-head"></span></p>'
				+ '<div class="usd-out-selrow">'
				+ '<button type="button" class="uma-btn uma-btn--ghost" data-usd-act="style-cancel" data-usd-el="style-cancel">やめる</button>'
				+ '<button type="button" class="uma-btn uma-btn--primary usd-out-add" data-usd-act="style-add" data-usd-el="style-add">追加する</button></div>'
				+ '</div></div>';
		}
		function ensureStyleUi() {
			if (styleUi.el) return styleUi.el;
			injectStyles();
			const el = global.document.createElement('div');
			el.className = 'usd-modal';
			el.hidden = true;
			el.setAttribute('data-usd-el', 'style-modal');
			el.innerHTML = styleMarkup();
			global.document.body.appendChild(el);
			styleUi.el = el;
			el.addEventListener('click', (e) => {
				if (e.target === el) { closeStyleAdvisor(); return; }
				const b = e.target.closest('[data-usd-act]');
				if (!b || !el.contains(b)) {
					// グレーの行のチェック: 押せる見た目のまま、押すと理由の1行を知らせる（チェックは変えない）
					const cb = e.target.closest ? e.target.closest('[data-usd-el="style-check"]') : null;
					if (cb) styleGrayClick(e, cb);
					return;
				}
				const act = b.dataset.usdAct;
				if (act === 'style-close' || act === 'style-cancel') closeStyleAdvisor();
				else if (act === 'style-help') openPopover({ key: 'style-help', title: '脚質オススメ', build: (body) => { const p = infoEl('p', '', STYLE_HELP_TEXT); p.setAttribute('data-usd-el', 'style-help-text'); body.appendChild(p); },
					btn: b, opener: b, refocus: '[data-usd-act="style-help"]' });
				else if (act === 'style-race') openPopover({ key: 'style-race', title: 'レース', btn: b, opener: b, refocus: '[data-usd-el="style-race-btn"]',
					build: (body) => fillRaceList(body, () => styleRefresh()) });
				else if (act === 'style-pick') styleSetStyle(b.dataset.style);
				else if (act === 'style-add') styleAdd();
			});
			// チェックの付け外し（グレーの行は click の側で止める）。ユーザーの選択は、レース・脚質を変えても、変えていないスキルについては保つ
			el.addEventListener('change', (e) => {
				const box = e.target;
				if (!box || !box.getAttribute || box.getAttribute('data-usd-el') !== 'style-check') return;
				styleUi.userSet.set(box.value, box.checked);
				const row = box.closest('[data-usd-el="style-row"]');
				if (row) row.setAttribute('data-checked', box.checked ? '1' : '0');
				styleUpdateFoot();
			});
			global.addEventListener('resize', () => { if (styleUi.open && !el.hidden) styleSyncToastLift(); });
			recommendExcludedListeners.push(() => { if (styleUi.open && styleUi.el && !styleUi.el.hidden) styleRefresh(); });
			global.document.addEventListener('keydown', (e) => {
				if (e.key !== 'Escape' || e.defaultPrevented || !styleUi.open || styleUi.el.hidden) return;
				closeStyleAdvisor();
				e.preventDefault();
			});
			refreshIcons();
			return el;
		}
		function styleGrayClick(e, cb) {
			const row = cb.closest('[data-usd-el="style-row"]');
			if (!row || row.getAttribute('data-state') !== 'gray') return;
			e.preventDefault();
			const why = row.getAttribute('data-reason');
			toast(why === 'excluded' ? ((styleUi.model && styleUi.model.distLabel) || '') + 'で除外中のため選べません' : (STYLE_REASONS[why] || STYLE_REASONS.race));
		}
		function styleSyncToastLift() {
			const root = global.document.documentElement;
			const el = styleUi.el;
			const foot = el && styleUi.open && !el.hidden ? q(el, 'style-foot') : null;
			if (!foot) { root.style.removeProperty('--usd-toast-bottom'); return; }
			root.style.setProperty('--usd-toast-bottom', Math.max(0, Math.round(global.innerHeight - foot.getBoundingClientRect().top + 8)) + 'px');
		}
		/** 入口を押したとき: データを読み、追加できるもの（既定で ON のもの）があれば小窓を開く。0種なら小窓は開かず、理由の内訳を知らせる（ボタンは押せる見た目のまま） */
		async function openStyleAdvisor(btn) {
			const target = currentTarget();
			const rec = await ensureEquivalentsLoaded();
			if (rec !== 'ok') { toast(RECOMMENDED_FAILED_MSG, 'warn'); return; }
			const ns = await loadNonSupportSkills();
			if (ns !== 'ok') { toast(NON_SUPPORT_FAILED_MSG, 'warn'); return; }
			// 低効果の判定のために、効果量の段階を先に読む（読めなければ、低効果は出さない判定をしない）
			try { await loadSkillEffectLevels(); } catch (e) { /* 読めなくても小窓は出す */ }
			if (!sameTarget(target, currentTarget())) return;
			applyRosterHidden();
			if (!skillIdsOf(currentTarget())) return;
			styleUi.userSet = new Map();
			const m = styleAdvisorModel();
			styleUi.model = m;
			if (!m.sections.some(sec => sec.rows.some(r => !r.gray && r.defaultOn))) {
				const why = recommendSkipReasons(m.skip);
				toast('追加できるスキルはありません' + (why.length > 0 ? '（' + why.join('・') + '）' : ''));
				return;
			}
			const el = ensureStyleUi();
			styleUi.open = true;
			styleUi.opener = btn || null;
			el.hidden = false;
			syncModalScrollLock();
			toastLiftFn = styleSyncToastLift;
			styleRender();
			const closeBtn = q(el, 'style-close');
			if (closeBtn) focusNoScroll(closeBtn);
		}
		function closeStyleAdvisor() {
			if (!styleUi.el) return;
			styleUi.open = false;
			toastLiftFn = null;
			global.document.documentElement.style.removeProperty('--usd-toast-bottom');
			closeSkillInfo();
			styleUi.el.hidden = true;
			syncModalScrollLock();
			const o = styleUi.opener;
			styleUi.opener = null;
			if (o && o.isConnected && typeof o.focus === 'function') focusNoScroll(o);
			else { const again = global.document.querySelector('[data-usd-act="style-open"]'); if (again) focusNoScroll(again); }
		}
		/** レースか脚質を変えたあと: 求め直して描き直す（ユーザーが付け外ししたチェックは保つ） */
		function styleRefresh() {
			if (!styleUi.open) return;
			applyRosterHidden();
			styleUi.model = styleAdvisorModel();
			styleRender();
		}
		/** 脚質の4つの押しボタン（排他。もう一度押すと指定なし）。①の脚質にも書く（元に戻すには積まない） */
		function styleSetStyle(v) {
			if (!rosterOutsideSink || typeof rosterOutsideSink.setStyle !== 'function') return;
			const cur = styleUi.model ? styleUi.model.style : null;
			if (rosterOutsideSink.setStyle(cur === v ? '' : v)) styleRefresh();
		}
		function styleRender() {
			const el = styleUi.el;
			const m = styleUi.model;
			if (!el || !m) return;
			const top = q(el, 'style-top');
			const noPlan = styleNoPlan();
			const raceText = m.race ? (raceShortText(m.race) || m.race.name) : RACE_DEFAULT_LABEL;
			const raceLab = m.race ? 'レース：' + (raceDateText(m.race) ? raceDateText(m.race) + ' ' : '') + m.race.name : (noPlan ? RACE_NO_PLAN_LABEL : 'レース：' + RACE_DEFAULT_LABEL);
			top.innerHTML = '<div class="usd-sty-pick">'
				+ '<button type="button" class="usd-out-segbtn usd-out-optbtn usd-sty-racebtn" data-usd-act="style-race" data-usd-el="style-race-btn" aria-haspopup="dialog" aria-expanded="false" aria-pressed="' + (m.race || noPlan ? 'true' : 'false') + '"'
				+ ' aria-label="' + esc(raceLab) + '" title="' + esc(raceLab) + '"><span class="usd-out-optlabel" data-usd-el="style-race-text">' + esc(noPlan ? RACE_NO_PLAN_SHORT : 'レース：' + raceText) + '</span><span class="usd-out-optcaret" aria-hidden="true">▾</span></button>'
				+ '<span class="usd-out-seg usd-sty-styles" role="group" aria-label="脚質">'
				+ styleAxisOptions().map(o => '<button type="button" class="usd-out-segbtn usd-sty-stylebtn" data-usd-act="style-pick" data-usd-el="style-btn" data-style="' + esc(o.v) + '" aria-pressed="' + (m.style === o.v ? 'true' : 'false') + '">' + esc(o.t) + '</button>').join('')
				+ '</span></div>'
				+ (noPlan ? '' : '<p class="usd-sty-sync" data-usd-el="style-sync">ここで選んだレース・脚質は①にも反映されます</p>');
			const body = q(el, 'style-body');
			const keep = body.scrollTop;
			styleUi.ptRows = stylePtCalc(m.sections.reduce((a, sec) => a.concat(sec.rows.filter(r => !r.gray).map(r => r.id)), []));
			let h = '';
			m.sections.forEach(sec => {
				h += '<section class="usd-sty-sec" data-usd-el="style-sec" data-section="' + esc(sec.key) + '"><h3 class="usd-sty-sech" data-usd-el="style-sec-title">' + esc(sec.label) + '</h3>';
				if (sec.note && sec.rows.length === 0) h += '<p class="usd-sty-secnote" data-usd-el="style-sec-note">' + esc(sec.note) + '</p>';
				else if (sec.rows.length === 0) h += '<p class="usd-sty-secnote" data-usd-el="style-sec-note">該当するスキルはありません</p>';
				else {
					h += '<div class="usd-sty-grid">';
					sec.rows.forEach(r => {
						const on = styleRowChecked(r);
						h += '<div class="usd-sty-row' + (r.gray ? ' usd-sty-row--gray' : '') + '" data-usd-el="style-row" data-skill-id="' + esc(r.id) + '" data-state="' + (r.gray ? 'gray' : (on ? 'on' : 'off')) + '"'
							+ (r.gray ? ' data-reason="' + r.reason + '"' : '') + ' data-checked="' + (on ? '1' : '0') + '">'
							+ '<label class="usd-sty-check"><input type="checkbox" data-usd-el="style-check" value="' + esc(r.id) + '"' + (on ? ' checked' : '') + (r.gray ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(r.name + 'を追加する') + '"/></label>'
							// 名前の文字に①の表と同じ分類の色（灰色の行は灰色のまま）
							+ '<button type="button" class="usd-sty-name usd-roster-skillname--btn usd-out-namebtn' + (r.gray ? '' : pickerNameToneClass(r.id)) + '" data-usd-info="' + esc(r.id) + '">' + esc(r.name) + '</button>'
							+ (r.reason === 'excluded' ? '<span class="usd-sty-pt usd-sty-tag" data-usd-el="style-row-pt">除外中（' + esc(m.distLabel) + '）</span>' : '<span class="usd-sty-pt" data-usd-el="style-row-pt">' + esc(styleRowPtText(r)) + '</span>') + '</div>';
					});
					h += '</div>';
				}
				h += '</section>';
			});
			body.innerHTML = h;
			body.scrollTop = keep;
			attachSkillInfoIn(body, recommendInfoOpts);
			styleUpdateFoot();
		}
		function styleUpdateFoot() {
			const el = styleUi.el;
			if (!el) return;
			const ids = styleChosenIds();
			q(el, 'style-head').textContent = styleHeadText(ids);
			if (styleUi.open) styleSyncToastLift();
		}
		/** 「追加する」: チェックしたものを②に足す（commitAddPlan。元に戻すに1回積む）。1つも無いときは押せる見た目のまま、押すと理由を1行で知らせる */
		function styleAdd() {
			const m = styleUi.model;
			if (!m) return;
			const ids = styleChosenIds();
			if (ids.length === 0) { toast('追加するスキルが選ばれていません'); return; }
			applyRosterHidden();
			const plan = { add: ids, already: m.skip.already.slice(), roster: m.skip.roster.slice(), race: m.skip.race.slice() };
			closeStyleAdvisor();
			commitAddPlan('脚質オススメ', plan);
		}
		/** 「削除」を押したとき。もう一度押すと選択が外れる */
		function pickPalette(iconId) {
			if (iconId !== PALETTE_DELETE) return;
			paletteSel = paletteSel === iconId ? null : iconId;
			renderPalette();
		}

		function selectTier(tier) {
			if (!TIERS.some(t => t.id === tier)) return;
			currentTier = tier;
			renderSelectedList();
		}

		function setMode(next) {
			// 同時には ON にならない（同じものをもう一度押すと OFF）
			mode = mode === next ? null : next;
			renderSelectedList();
		}

		/** 再分類。1件を移動先の分類へ移す。移動は「元に戻す」に積む（まとめて動かすと、戻せないと痛い）。 */
		function moveSkillTier(skillId, toTier) {
			if (!TIERS.some(t => t.id === toTier)) return;
			const target = currentTarget();
			const ids = skillIdsOf(target);
			if (!ids || ids.indexOf(skillId) === -1) return;
			const fromTier = tierOf(tiersOf(target), skillId);
			if (fromTier === toTier) return;
			const name = getSkillName(skillId);
			pushUndo({
				scope: 'list',
				doneLabel: '「' + name + '」を' + tierLabel(toTier) + 'へ移しました',
				undoneLabel: '「' + name + '」を' + tierLabel(fromTier) + 'に戻しました',
				available: whileOpen(target),
				// 見るのは「そのスキルの分類」だけ
				probe: () => String(tierOf(tiersOf(target), skillId)),
				apply: () => {
					if (!writeTier(target, skillId, fromTier)) return false;
					afterEditingSkillsChanged(target);
					return true;
				}
			});
			if (!writeTier(target, skillId, toTier)) return;
			afterEditingSkillsChanged(target);
		}

		/* ---------- タブの選択・名前・保存・複製・削除 ---------- */
		/**
		 * 名前欄に入れたまま「保存」を押していない名前を、タブを離れる前に反映する。
		 * 「タブを切り替えたら未保存の変更が捨てられる」のは望ましくない。
		 * ドラフトの名前は入力のたびにドラフトごと覚えているので、ここではテンプレートだけ。
		 */
		function flushPendingName() {
			if (!nameInput) return;   // grouped は名前の入力欄が無い（✓ で確定するまで保存しない）
			const target = currentTarget();
			if (target.kind !== 'template') return;
			const name = nameInput.value;
			if (name === (target.obj.name || '')) return;
			target.obj.name = name;
			target.obj.updatedAt = nowIso();
			saveUserData();
			fireChange();
		}

		function selectTab(id) {
			flushPendingName();
			nameEdit = null;
			limitNotice = false;
			if (id === DRAFT_SELECTION_ID || !id) {
				selectedId = draftScope.skillIds.length > 0 ? DRAFT_SELECTION_ID : null;
			} else {
				selectedId = ensureUserData().templates.some(t => t.templateId === id) ? id : null;
			}
			closePicker();
			render();
			fireSelection();
		}

		function onNameInput() {
			const target = currentTarget();
			if (target.kind === 'draft') {
				// ドラフトの名前は保存まで覚えておく（保存先はドラフトと同じ＝userData の外）
				draftScope = persistDraft(draftScope.skillIds, nameInput.value, draftScope.tiers);
			}
			// テンプレートの名前は「保存」（またはタブを離れるとき）に反映する
		}

		// tiers（分類）と scopes（節の ON/OFF）は持っているときだけ残す（空なら書かない）。
		// **渡されなければ今のものを引き継ぐ**（片方を書き換えるときにもう片方を消さないため）
		function persistDraft(skillIds, name, tiers, scopes, parentHintLevel, baseRosterId, inheritedUnique, skillIcons, keepCircleIds, usablePt) {
			const nextUsable = usablePt !== undefined ? usablePt : draftScope.usablePt;   // 使えるPt。null で消す
			const nextIcons = skillIcons !== undefined ? skillIcons : draftScope.skillIcons;   // アイコン。null で消す（持たない＝まだ触っていない）
			const nextKeep = keepCircleIds !== undefined ? keepCircleIds : draftScope.keepCircleIds;   // ②の「○のまま数える」。null で消す
			const nextTiers = tiers !== undefined ? tiers : draftScope.tiers;
			const nextScopes = scopes !== undefined ? scopes : draftScope.scopes;
			const nextParent = parentHintLevel !== undefined ? parentHintLevel : draftScope.parentHintLevel;   // null で消す
			const nextBase = baseRosterId !== undefined ? baseRosterId : draftScope.baseRosterId;   // null で消す
			const nextUniq = inheritedUnique !== undefined ? inheritedUnique : draftScope.inheritedUnique;   // null で消す
			if (draftScopeKey) return saveDraftScope(draftScopeKey, skillIds, name, nextTiers, setLabel, nextScopes, nextParent, nextBase, nextUniq, nextIcons, nextKeep, nextUsable);
			const out = { skillIds: (skillIds || []).slice(), name: typeof name === 'string' ? name : '', updatedAt: nowIso() };
			if (nextTiers && typeof nextTiers === 'object' && Object.keys(nextTiers).length > 0) out.tiers = Object.assign({}, nextTiers);
			if (nextScopes && typeof nextScopes === 'object' && Object.keys(nextScopes).length > 0) out.scopes = Object.assign({}, nextScopes);
			if (typeof nextParent === 'number') out.parentHintLevel = nextParent;
			if (typeof nextBase === 'string' && nextBase) out.baseRosterId = nextBase;
			if (nextUniq && typeof nextUniq === 'object' && Object.keys(nextUniq).length > 0) out.inheritedUnique = Object.assign({}, nextUniq);
			if (nextIcons && typeof nextIcons === 'object') out.skillIcons = Object.assign({}, nextIcons);
			if (Array.isArray(nextKeep) && nextKeep.length > 0) out.keepCircleIds = nextKeep.slice();
			if (typeof nextUsable === 'number') out.usablePt = nextUsable;
			return out;
		}

		/* ---- 名前つきのタブの操作（special の②だけ） ---- */
		function startNameEdit() {
			const target = currentTarget();
			// 保存済みは今の名前から、「＋新規」は空から
			nameEdit = { value: target.kind === 'template' ? (target.obj.name || '') : '', focusOnce: true };
			render();
		}
		/** ✓。保存済みは名前を変えるだけ。「＋新規」は保存済みの因子周回として保存し、そのタブを選ぶ（「＋新規」の中身は残す）。 */
		function commitNameEdit() {
			const input = (setBarEl && q(setBarEl, 'name')) || q(container, 'name');
			const value = input ? input.value : (nameEdit ? nameEdit.value : '');
			const target = currentTarget();
			if (target.kind === 'template') {
				target.obj.name = value;
				target.obj.updatedAt = nowIso();
				// setBased: 付いている編成の名前も同じにする
				if (setBased) { const r = setRosterOfTemplate(target.obj); if (r) { r.name = String(value || ''); r.updatedAt = nowIso(); } }
				saveUserData();
				nameEdit = null;
				render();
				fireSelection();
				fireChange();
				return;
			}
			if (!String(value || '').trim()) return;
			saveCurrent(value);
		}
		/** ×。「＋新規」は中身を空に戻し、保存済みはその因子周回を削除する。確認の小窓は共有の openConfirmModal */
		function askResetTab() {
			const isDelete = !!currentTemplateId();
			if (setBased) {
				// セットの削除は①②の両方を消す。「＋新規」は中身（①②の下書き）を空にする
				const t = currentTarget();
				openConfirmModal({
					ariaLabel: isDelete ? 'セットの削除' : '＋新規のリセット',
					text: isDelete ? 'セット「' + (t.kind === 'template' ? (t.obj.name || '（名称未設定）') : '') + '」を削除しますか？' : '「＋新規」をリセットします。元に戻せません。',
					onOk: () => { nameEdit = null; if (isDelete) deleteTemplate(currentTemplateId()); else resetDraft(); }
				});
				return;
			}
			openConfirmModal({
				ariaLabel: tabNoun + (isDelete ? 'の削除' : 'のリセット'),
				text: isDelete ? tabNoun + 'を削除しますか？' : tabNoun + 'をリセットしますか？',
				onOk: () => {
					nameEdit = null;
					if (isDelete) deleteTemplate(currentTemplateId()); else resetDraft();
				}
			});
		}
		function resetDraft() {
			const prev = draftScope.skillIds.slice();
			draftScope = persistDraft([], '', {}, {}, null, null, null, null, null, null);
			draftTurn++;
			// setBased: 「＋新規」は①の下書きと対なので、①も空に戻す（①を開き直させる）
			if (setBased && draftScopeKey) { clearDraftRoster(draftScopeKey); setHubPublish('', true); }
			picker.excludeIds = picker.excludeIds.filter(id => prev.indexOf(id) === -1);
			selectedId = null;
			render();
			renderPickerResults();
			renderPasteReport();
			fireSelection();
			fireChange();
			toast(tabNoun + 'をリセットしました');
		}

		/**
		 * 「保存」。テンプレートなら名前を反映するだけ（スキルは触った時点で保存済み）。
		 * ドラフトなら、名前を付けてテンプレートを作り、そのタブへ移る
		 * （Deck 単体ページのドラフトは空になる＝二重管理を避ける。special の「＋新規」の中身は残す）。
		 */
		function saveCurrent(nameValue) {
			const target = currentTarget();
			const data = ensureUserData();
			const nameToSave = nameValue !== undefined ? nameValue : (nameInput ? nameInput.value : '');
			if (target.kind === 'template') {
				target.obj.name = nameToSave;
				target.obj.updatedAt = nowIso();
				saveUserData();
				render();
				fireSelection();
				fireChange();
				toast(setLabel + 'を保存しました');
				return;
			}
			// setBased: ①だけのセットもあるので、②のスキルが0件でも保存できる
			if (draftScope.skillIds.length === 0 && !setBased) { toast('スキルを1種以上選んでください'); return; }
			if (data.templates.length >= TEMPLATE_LIMIT) {
				toast(setLabel + 'は最大' + TEMPLATE_LIMIT + '件までです。不要なものを削除してください');
				return;
			}
			const t = { templateId: uid('tpl'), name: nameToSave, skillIds: draftScope.skillIds.slice(), createdAt: nowIso(), updatedAt: nowIso() };
			// ドラフトの分類と節の ON/OFF もテンプレートへ写す
			// （「優先」だけなら tiers は持たない／全部 OFF なら scopes は持たない）
			setTemplateTiers(t, draftScope.tiers || {});
			setTemplateScopes(t, draftScope.scopes || {});
			if (typeof draftScope.parentHintLevel === 'number') t.parentHintLevel = draftScope.parentHintLevel;   // 親由来のレベル F
			if (draftScope.inheritedUnique && typeof draftScope.inheritedUnique === 'object') t.inheritedUnique = Object.assign({}, draftScope.inheritedUnique);   // 継承固有
			if (Array.isArray(draftScope.keepCircleIds) && draftScope.keepCircleIds.length > 0) t.keepCircleIds = draftScope.keepCircleIds.slice();   // ②の「○のまま数える」
			if (typeof draftScope.usablePt === 'number') t.usablePt = draftScope.usablePt;   // 使えるPt
			// ②ではアイコンを読まず・書かないが、下書きに保存してある値は消さずにそのまま運ぶ（持たないときは何も書かない）
			if (setBased) { if (draftScope.skillIcons && typeof draftScope.skillIcons === 'object') t.skillIcons = Object.assign({}, draftScope.skillIcons); if (!(data.schemaVersion >= 7)) data.schemaVersion = 7; }
			if (setBased) {
				// 下書きの①（編成）に中身があれば、写し（新しい rosterId・名前はセット名）を作ってこのセットに付ける。下書きの①はそのまま残す
				const dr = draftScopeKey ? loadDraftRoster(draftScopeKey) : null;
				if (rosterHasContent(dr)) {
					const r = Object.assign(emptyRoster(), snapshot(dr));
					r.rosterId = uid('roster');
					r.name = String(nameToSave || '');
					r.createdAt = r.updatedAt = nowIso();
					data.rosters = data.rosters || [];
					data.rosters.push(r);
					t.baseRosterId = r.rosterId;
					if (!(data.schemaVersion >= 6)) data.schemaVersion = 6;
				}
			} else if (typeof draftScope.baseRosterId === 'string' && draftScope.baseRosterId) t.baseRosterId = draftScope.baseRosterId;   // 「本育成編成」の対象
			data.templates.push(t);
			saveUserData();
			if (grouped) {
				// 「＋新規」の中身は空に戻さない。保存した因子周回は別のもの（写し）で、
				// 空になるのは入力した名前だけ。空にするかどうかは、利用者が「＋新規」の × で決める
				draftScope = persistDraft(draftScope.skillIds, '', draftScope.tiers);
			} else {
				// 中身はテンプレートへ移ったので、ドラフトは空にする（二重管理を避ける）。
				// **{} を渡して明示的に消す** ―― persistDraft は undefined を「今のものを引き継ぐ」と読む
				draftScope = persistDraft([], '', {}, {}, null, null, null, null, null, null);
			}
			nameEdit = null;
			selectedId = t.templateId;
			render();
			fireSelection();
			fireChange();
			toast(setLabel + 'を保存しました');
		}

		/* ---------- スキルの追加 ---------- */
		// 入口はどれも同じ「選んだIDを編集中のセットへ足す」処理へ合流する。
		function openEditorPicker(mode) {
			ensureEquivalentsLoaded();
			openPicker(mode, editingSkillIds(), pickerSinkFor(currentTarget(), 'list'));
		}
		/**
		 * 同じものとして扱うスキルの組を、②の追加の一覧・オススメサポで最初に必要になったときに読む（special の②だけ。ページの読み込みでは読まない）。
		 * 読めたら、選べなくするスキル（applyRosterHidden）を組み直す（recommendedListeners）。読めなくても知らせは出さない（組を使わないだけ）
		 */
		function ensureEquivalentsLoaded() {
			if (!setBased || !rosterPtSource) return Promise.resolve(recommendedState.status);
			if (recommendedState.status === 'ok' || recommendedState.status === 'loading') return recommendedState.promise;
			return loadRecommendedSkills();
		}

		// ピッカーの受け皿（openPicker の第3引数。{scope, probe, add, remove}）。
		// 各入口と、「スキルセット画面のスクショから読み取る」で共通。
		function pickerSinkFor(target, scope) {
			return {
				scope: scope,
				// special の②へ足すときだけ、追加の知らせ（消えない・×つき）で出す（Deck 単体ページはトースト）
				addNotice: setBased,
				get available() { return whileOpen(target); },   // 積むたびに作る（小窓を開いたまま「＋新規」を空にすることがある）
				// 見るのは対象のセットの中身だけ。復元で変わるのはここだけなので、
				// 他の状態を混ぜると正しく戻せても「戻っていない」と判定してしまう。
				probe: () => probeOf(skillIdsOf(target)),
				add: (ids) => {
					const cur = skillIdsOf(target);
					if (!cur) return [];
					// 実際に足りるのは「まだ入っていないもの」だけ。すでに入っていたものは巻き込まない。
					const fresh = ids.filter(id => cur.indexOf(id) === -1);
					if (fresh.length === 0) return [];
					// 足したものは、いま開いている分類に入れる（「優先」なら tiers には書かない＝既定）
					const nextTiers = tiersWithout(tiersOf(target), []);
					fresh.forEach(id => { if (currentTier !== TIER_DEFAULT) nextTiers[id] = currentTier; else delete nextTiers[id]; });
					if (!writeSkillIds(target, cur.concat(fresh), nextTiers)) return [];
					afterEditorPickerAdd(target);
					return fresh;
				},
				remove: (ids) => {
					const cur = skillIdsOf(target);
					if (!cur) return false;
					if (!writeSkillIds(target, cur.filter(id => ids.indexOf(id) === -1), tiersWithout(tiersOf(target), ids))) return false;
					// 一覧から消えていたぶんを戻す（モーダルが開いたままでも数が合うように）
					picker.excludeIds = picker.excludeIds.filter(id => ids.indexOf(id) === -1);
					renderPickerResults();
					renderPasteReport();
					afterEditorPickerAdd(target);
					return true;
				}
			};
		}

		/** 別の画面（js/pc/・js/sp/）からの操作のために、追加の小窓の状態だけをそろえる（小窓は開かない。次に開くときに、今の画面が作り直す） */
		function pickerForOps(mode) {
			picker.mode = PICKER_NOTICE_LABELS[mode] ? mode : 'filter';
			picker.checked = new Set();
			picker.excludeIds = editingSkillIds().slice();
			picker.onAdd = pickerSinkFor(currentTarget(), 'list');
		}
		/**
		 * 外で照合を済ませた行（スキルセットOCR）を、いま扱っている対象スキルセットへ足すモーダルを開く。
		 * 対象は選択中のもの（テンプレート／ドラフト）。足した分は Undo に積める（受け皿は入口と同じ pickerSinkFor）。
		 */
		function openSkillRowsPickerForSelection(rows, summary, options) {
			ensureEquivalentsLoaded();
			const target = currentTarget();
			openSkillRowsPicker(skillIdsOf(target) || [], pickerSinkFor(target, 'list'), rows, summary, options);
			return true;
		}

		// スキルを足した／その追加を取り消したあとの描画と通知。
		function afterEditorPickerAdd(target) {
			// ドラフトに中身ができたら、そのまま使えるよう選択状態にする
			if (target.kind === 'draft' && draftScope.skillIds.length > 0 && selectedId !== DRAFT_SELECTION_ID) {
				selectedId = DRAFT_SELECTION_ID;
				render();
				fireSelection();
			} else {
				render();
				if (isSelected(target)) fireSelection();
			}
			fireChange();
		}

		// 編集中の対象が、いま選択されているものかどうか
		function isSelected(target) {
			if (!target) return false;
			return target.kind === 'draft'
				? selectedId === DRAFT_SELECTION_ID
				: selectedId === target.obj.templateId;
		}

		/**
		 * 編集中のセットの中身をリセットする（「このタイトルのセットを作り直す」操作）。
		 *
		 * **消すのは 追加済みスキル・その分類・B と C（節の ON/OFF）。**
		 * **名前には触らない** ―― ドラフトのタブ名も、名前の入力欄の中身も、保存済みセットの名前も残す。
		 * チェックも消すのは、作り直すときにチェックだけ残ると、残したかったのか消し忘れたのかが読めないため。
		 *
		 * ドラフトでもテンプレートでも**同じ動き**（見た目が同じなので、
		 * 片方だけ出来ないと「なぜここには無いのか」を考えさせることになる）。
		 * 破壊的な操作は確認ダイアログではなく「即実行＋元に戻す」で統一する方針に従う。
		 * **probe は「消す対象」をすべて含める**（名前は含めない。変わらないものを混ぜると、
		 * 正しく戻せても「戻っていない」と判定してしまう）。
		 */
		function clearEditingSkills() {
			const target = currentTarget();
			const ids = skillIdsOf(target);
			const prevScopes = snapshot(scopesOf(target));
			// **消すものが1つも無いときだけ何もしない。** スキルが0種でも、B・C のどちらかに
			// チェックが入っていれば消すものは在る。
			if (!ids || (ids.length === 0 && Object.keys(prevScopes).length === 0)) return;
			const prev = snapshot(ids);
			const prevTiers = snapshot(tiersOf(target));   // 分類も一緒に戻す
			// 状態を変える前に積む。積んだ時点の probe() が「戻るべき姿」になる。
			pushUndo({
				scope: 'list',
				/* 文面は**何を消したかを数えずに言う** ―― 消す対象がスキル・分類・B・C と
				   複数の種類にまたがるので、「N種」だけを出すと B・C が消えたことが伝わらない。
				   **「名前はそのままです」を添える**のは、名前まで消えたと読まれないため
				   （この操作でいちばん誤解されやすいのがそこ）。 */
				doneLabel: setBased ? '因子周回のスキル' + countSkillKinds(ids) + '種をリセットしました' : '中身をリセットしました（名前はそのままです）',
				undoneLabel: 'リセットを取り消しました',
				available: whileOpen(target),
				probe: () => probeOf(skillIdsOf(target)) + '|' + JSON.stringify(scopesOf(target)),
				apply: () => {
					if (!writeSkillIds(target, snapshot(prev), snapshot(prevTiers))) return false;
					if (!writeScopes(target, snapshot(prevScopes))) return false;
					picker.excludeIds = picker.excludeIds.concat(prev.filter(id => picker.excludeIds.indexOf(id) === -1));
					afterEditingSkillsChanged(target);
					return true;
				}
			});
			if (!writeSkillIds(target, [], tiersWithout(prevTiers, prev))) return;
			writeScopes(target, {});
			picker.excludeIds = picker.excludeIds.filter(id => prev.indexOf(id) === -1);
			afterEditingSkillsChanged(target);
		}

		function removeSkillFromEditing(skillId) {
			const target = currentTarget();
			const ids = skillIdsOf(target);
			const idx = ids ? ids.indexOf(skillId) : -1;
			if (idx === -1) return;
			const name = getSkillName(skillId);
			const prevTier = tierOf(tiersOf(target), skillId);   // 分類も一緒に戻す
			pushUndo({
				scope: 'list',
				doneLabel: 'スキル「' + name + '」を外しました',
				undoneLabel: '外したスキル「' + name + '」を戻しました',
				available: whileOpen(target),
				// 見るのは「そのスキルが元の位置にあるか」だけ。あとから足したスキルは末尾に
				// 付くので、間に追加があっても正しく戻せたことを判定できる。
				probe: () => String((skillIdsOf(target) || []).indexOf(skillId)),
				apply: () => {
					const cur = skillIdsOf(target);
					if (!cur) return false;
					// 元に戻す前に同じスキルを足し直してあった場合は、重複させずに元の位置へ寄せる
					const next = cur.filter(id => id !== skillId);
					next.splice(Math.min(idx, next.length), 0, skillId);
					const nextTiers = tiersWithout(tiersOf(target), [skillId]);
					if (prevTier !== TIER_DEFAULT) nextTiers[skillId] = prevTier;
					if (!writeSkillIds(target, next, nextTiers)) return false;
					if (picker.excludeIds.indexOf(skillId) === -1) picker.excludeIds.push(skillId);
					afterEditingSkillsChanged(target);
					return true;
				}
			});
			const next = ids.slice();
			next.splice(idx, 1);
			if (!writeSkillIds(target, next, tiersWithout(tiersOf(target), [skillId]))) return;
			picker.excludeIds = picker.excludeIds.filter(id => id !== skillId);
			afterEditingSkillsChanged(target);
		}

		// 対象（ドラフト／テンプレート）の「今の」スキルID一覧。
		// ドラフトは保存のたびに draftScope ごと差し替わるので、捕まえておいた配列ではなく
		// 毎回ここで引き直す。テンプレートはIDで引き直す（読み直しで実体が替わっても届くように）。
		function skillIdsOf(target) {
			if (!target) return null;
			if (target.kind === 'draft') return draftScope.skillIds;
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			return t ? t.skillIds : null;
		}

		// 対象の「今の」分類（tiers）。持っていなければ空（＝全部「優先」）。返すのは写しではなく実体
		function tiersOf(target) {
			if (!target) return {};
			if (target.kind === 'draft') return draftScope.tiers || {};
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			return (t && t.tiers) || {};
		}
		/**
		 * 対象の「今の」節の ON/OFF（scopes）。持っていなければ空（＝全部 OFF）。
		 * **tiers とまったく同じ流儀**: 無い古いデータに補わない／既定（全部 OFF）なら項目ごと持たない。
		 */
		function scopesOf(target) {
			if (!target) return {};
			if (target.kind === 'draft') return draftScope.scopes || {};
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			return (t && t.scopes) || {};
		}
		/**
		 * 対象の「今の」親由来のレベル F（周回因子セットの必要Ptで使う）。持っていなければ undefined（＝使うところで既定として扱う）。
		 * **tiers・scopes と同じ流儀**: 無い古いデータに補わない／schemaVersion は上げない（無いのが既定の姿）。
		 */
		function parentHintLevelOf(target) {
			if (!target) return undefined;
			if (target.kind === 'draft') return draftScope.parentHintLevel;
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			return t ? t.parentHintLevel : undefined;
		}
		// 継承固有。持っていなければ undefined（＝使うところで既定として扱う）。tiers・scopes と同じ流儀
		function inheritedUniqueOf(target) {
			if (!target) return undefined;
			if (target.kind === 'draft') return draftScope.inheritedUnique;
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			return t ? t.inheritedUnique : undefined;
		}
		/**
		 * ②の「○のまま数える」○の id（セット／下書きの keepCircleIds）。持っていなければ undefined。形が崩れた値・知らない id は
		 * 使うところ（factorCirclePlan）で読まない。保存値は書き換えない。tiers・scopes と同じ流儀（無い古いデータに補わない）
		 */
		function factorKeepCircleIdsOf(target) {
			if (!target) return undefined;
			if (target.kind === 'draft') return draftScope.keepCircleIds;
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			return t ? t.keepCircleIds : undefined;
		}
		/** 「元に戻す」の比べと写し用。空・無いは null にそろえる（書き込みは空なら項目ごと消すので） */
		function factorKeepProbeOf(target) {
			const v = factorKeepCircleIdsOf(target);
			return Array.isArray(v) && v.length > 0 ? v : null;
		}
		// value は配列か null（項目ごと消す）。空の配列も項目ごと消す（ルール28）
		function writeFactorKeepCircleIds(target, value) {
			const v = Array.isArray(value) && value.length > 0 ? value.slice() : null;
			if (target.kind === 'draft') {
				draftScope = persistDraft(draftScope.skillIds, draftScope.name, draftScope.tiers, draftScope.scopes, undefined, undefined, undefined, undefined, v);
				return true;
			}
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			if (v) t.keepCircleIds = v; else delete t.keepCircleIds;
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		/**
		 * ②の◎／○の切り替え。①の setCircleKept と同じ決まり: 切り替えるのはその1つの id だけ・知らない id は書き換えない・1回の操作で1回「元に戻す」に積む
		 */
		function setFactorCircleKept(skillId, keep) {
			const target = currentTarget();
			const had = factorKeepCircleIdsOf(target);
			const cur = Array.isArray(had) ? had : null;
			const prev = cur ? snapshot(cur) : null;
			const isKept = !!cur && cur.indexOf(skillId) !== -1;
			if (isKept === keep) return false;
			pushUndo({
				scope: 'list',
				doneLabel: keep ? '○のまま数えます：' + getSkillName(skillId) : '◎に上げて数えます：' + getSkillName(skillId),
				undoneLabel: '◎／○の切り替えを戻しました',
				quiet: true,   // 切り替えのトーストは出さない（元に戻したときのトーストは出す）
				available: whileOpen(target),
				probe: () => probeOf(factorKeepProbeOf(target)),
				apply: () => {
					if (!writeFactorKeepCircleIds(target, prev)) return false;
					afterEditingSkillsChanged(target);
					return true;
				}
			});
			const next = (cur || []).filter(id => id !== skillId);
			if (keep) next.push(skillId);
			return writeFactorKeepCircleIds(target, next);
		}
		/** 使えるPt（set.usablePt）。0以上の整数か null（項目ごと消す）。変わらない値・それ以外の値は書かない（false）。1回の操作で1回「元に戻す」に積む */
		function setUsablePt(value) {
			if (value !== null && !isNonNegInt(value)) return false;
			const target = currentTarget();
			const read = () => {
				const v = (target.kind === 'draft' ? draftScope : target.obj).usablePt;
				return typeof v === 'number' ? v : null;
			};
			const write = (v) => {
				if (target.kind === 'draft') {
					draftScope = persistDraft(draftScope.skillIds, draftScope.name, draftScope.tiers, draftScope.scopes, undefined, undefined, undefined, undefined, undefined, v);
					return true;
				}
				if (ensureUserData().templates.indexOf(target.obj) === -1) return false;
				if (v === null) delete target.obj.usablePt; else target.obj.usablePt = v;
				target.obj.updatedAt = nowIso();
				saveUserData();
				return true;
			};
			const prev = read();
			if (prev === value || !write(value)) return false;
			pushUndo({
				scope: 'list', baseline: probeOf(prev), quiet: true,
				doneLabel: '使えるPtを変えました', undoneLabel: '使えるPtを戻しました',
				available: whileOpen(target),
				probe: () => probeOf(read()),
				apply: () => write(prev)
			});
			return true;
		}
		// value は保存する形（既定と同じキーを含まない）か null（項目ごと消す）
		function writeInheritedUnique(target, value) {
			if (target.kind === 'draft') {
				draftScope = persistDraft(draftScope.skillIds, draftScope.name, draftScope.tiers, draftScope.scopes, undefined, undefined, value);
				return true;
			}
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			if (value) t.inheritedUnique = value; else delete t.inheritedUnique;
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		// 種類かヒントLv を替えて保存する。「元に戻す」には積まない（選び直せば戻る設定）。選んだセレクトを作り直さない（フォーカスを保つ）ので、必要スキルPt だけ描き直す
		function setInheritedUnique(key, value) {
			const target = currentTarget();
			const cur = resolveInheritedUnique(inheritedUniqueOf(target), skillPtData.rules);
			cur[key] = value;
			if (!writeInheritedUnique(target, storableInheritedUnique(resolveInheritedUnique(cur, skillPtData.rules)))) return;
			renderPtNeed();
		}
		/** セットの1つの項目を変える run() を、「元に戻す」に積む（opts.undo が真のときだけ） */
		function withSetUndo(opts, label, readOf, writeTo, run) {
			if (!opts || !opts.undo) { run(); return; }
			const target = currentTarget();
			const val = () => { const v = readOf(target); return v === undefined || v === null ? null : snapshot(v); };
			const prev = val();
			run();
			if (probeOf(val()) === probeOf(prev)) return;
			pushUndo({
				scope: 'list', baseline: probeOf(prev), quiet: true,
				doneLabel: label + 'を変えました', undoneLabel: label + 'を戻しました',
				available: whileOpen(target),
				probe: () => probeOf(val()),
				apply: () => {
					if (!writeTo(target, prev === null ? null : snapshot(prev))) return false;
					render();
					return true;
				}
			});
		}
		function clearOrWriteParentHintLevel(target, level) {
			if (level !== null || target.kind === 'draft') return writeParentHintLevel(target, level);
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			delete t.parentHintLevel;
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		function writeParentHintLevel(target, level) {
			if (target.kind === 'draft') {
				draftScope = persistDraft(draftScope.skillIds, draftScope.name, draftScope.tiers, draftScope.scopes, level);
				return true;
			}
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			t.parentHintLevel = level;
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		// この画面が知っている節のうち、ON のものだけを残す（OFF は書かない＝全部 OFF なら項目ごと消える）
		function cleanScopes(scopes) {
			const out = {};
			extraScopes.forEach(s => { if (scopes && scopes[s.key] === true) out[s.key] = true; });
			return out;
		}
		function writeScopes(target, scopes) {
			const clean = cleanScopes(scopes);
			if (target.kind === 'draft') {
				draftScope = persistDraft(draftScope.skillIds, draftScope.name, draftScope.tiers, clean);
				return true;
			}
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			setTemplateScopes(t, clean);
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		// tiers の写しから、渡した id の項目を除いたもの（外したスキルの分類を残さない）
		function tiersWithout(tiers, ids) {
			const out = Object.assign({}, tiers || {});
			(ids || []).forEach(id => { delete out[id]; });
			return out;
		}
		// 対象のスキルID一覧を、保存先まで書き換える。**テンプレートは触った時点で保存**（元に戻せる）。
		// tiers（分類）を渡したときはそれも書く。**渡さなければ tiers には触らない**（tiers を持たないデータに
		// 空の tiers を書き足さない＝開いて触っただけでは保存データの姿が変わらない）。
		// setBased（special の②）: スキルの並びだけを書く。アイコン（skillIcons）は読まず・書かず（保存してある値は消さない）、
		// tiers にも触らない（Deck 単体ページの分類のタブが使う）。tiers の引数は読まない。
		function writeSkillIds(target, ids, tiers) {
			if (setBased) return writeSkillState(target, ids);
			if (target.kind === 'draft') {
				draftScope = persistDraft(ids, draftScope.name, tiers !== undefined ? tiers : draftScope.tiers);
				return true;
			}
			const t = ensureUserData().templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			t.skillIds = ids.slice();
			if (tiers !== undefined) setTemplateTiers(t, tiers);
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		/** setBased: スキルの並びだけを書く（下書きは下書きへ、テンプレートは保存まで）。アイコン（skillIcons）・tiers は保存してある値のまま */
		function writeSkillState(target, ids) {
			if (target.kind === 'draft') {
				draftScope = persistDraft(ids, draftScope.name, draftScope.tiers);
				return true;
			}
			const data = ensureUserData();
			const t = data.templates.find(x => x.templateId === target.obj.templateId);
			if (!t) return false;
			t.skillIds = ids.slice();
			t.updatedAt = nowIso();
			saveUserData();
			return true;
		}
		// テンプレートの tiers を書く。中身が空なら項目ごと消す（「優先」だけのセットは tiers を持たない＝旧データと同じ姿）。
		// 初めて tiers を書くとき、保存データの schemaVersion を 4 に上げる（形が増えたことの記録）
		function setTemplateTiers(t, tiers) {
			const clean = {};
			Object.keys(tiers || {}).forEach(id => { if (tiers[id] !== TIER_DEFAULT && TIERS.some(x => x.id === tiers[id])) clean[id] = tiers[id]; });
			if (Object.keys(clean).length === 0) delete t.tiers;
			else {
				t.tiers = clean;
				const data = ensureUserData();
				if (!(data.schemaVersion >= 4)) data.schemaVersion = 4;
			}
			// Deck（setBased でない画面）で分類を変えたとき、アイコンを持つセットは、分類に合うようにアイコンを寄せる
			// （保存データの中で、アイコンと分類が食い違わないようにするため）
			if (!setBased) reconcileIconsWithTiers(t);
		}
		/** アイコン（skillIcons）を持つセットだけ。分類（tiers）と食い違うスキルのアイコンを、分類の代表（超優先→◎・優先→○・通常→△）に直す。アイコン無しの通常は、そのまま */
		function reconcileIconsWithTiers(t) {
			if (!t || !t.skillIcons || typeof t.skillIcons !== 'object') return;
			const next = {};
			(Array.isArray(t.skillIds) ? t.skillIds : []).forEach(id => {
				const have = t.skillIcons[id], want = tierOf(t.tiers, id);
				if (isSkillIconId(have)) next[id] = iconTier(have) === want ? have : ICON_FOR_TIER[want];
				else if (want !== 3) next[id] = ICON_FOR_TIER[want];
			});
			t.skillIcons = next;
		}
		// テンプレートの scopes を書く。setTemplateTiers とまったく同じ形。
		// 中身が空なら項目ごと消す（全部 OFF のセットは scopes を持たない＝旧データと同じ姿）。
		// 初めて scopes を書くとき、保存データの schemaVersion を 5 に上げる（形が増えたことの記録）
		function setTemplateScopes(t, scopes) {
			const clean = cleanScopes(scopes);
			if (Object.keys(clean).length === 0) { delete t.scopes; return; }
			t.scopes = clean;
			const data = ensureUserData();
			if (!(data.schemaVersion >= 5)) data.schemaVersion = 5;
		}
		// 1件の分類を書く（再分類）
		function writeTier(target, skillId, tier) {
			const ids = skillIdsOf(target);
			if (!ids || ids.indexOf(skillId) === -1) return false;
			const next = tiersWithout(tiersOf(target), [skillId]);
			if (tier !== TIER_DEFAULT) next[skillId] = tier;
			return writeSkillIds(target, ids, next);
		}

		// 追加済みスキルが増減したあとの描画と通知（削除・全消し・元に戻す、で共通）。
		function afterEditingSkillsChanged(target) {
			// ②を空にすると「＋ 新規」の選択が外れる（render）。元に戻して中身ができたら選択に戻す（そうしないと getSelection が null のまま＝②のタブの「N種」が出ない）。
			// 別のセットのタブを開いているとき（currentTemplateId がある）は選ばない
			if (target.kind === 'draft' && draftScope.skillIds.length > 0 && selectedId !== DRAFT_SELECTION_ID && !currentTemplateId()) selectedId = DRAFT_SELECTION_ID;
			render();
			renderPickerResults();
			renderPasteReport();
			if (isSelected(target)) fireSelection();
			fireChange();
		}

		function duplicateTemplate(templateId) {
			if (!templateId) return;
			const data = ensureUserData();
			if (data.templates.length >= TEMPLATE_LIMIT) { toast(setLabel + 'は最大' + TEMPLATE_LIMIT + '件までです'); return; }
			const t = data.templates.find(x => x.templateId === templateId);
			if (!t) return;
			flushPendingName();
			const copy = { templateId: uid('tpl'), name: t.name + '（コピー）', skillIds: t.skillIds.slice(), createdAt: nowIso(), updatedAt: nowIso() };
			if (t.tiers) copy.tiers = Object.assign({}, t.tiers);   // 分類も写す
			if (t.scopes) copy.scopes = Object.assign({}, t.scopes); // 節の ON/OFF も写す
			if (t.skillIcons && typeof t.skillIcons === 'object') copy.skillIcons = Object.assign({}, t.skillIcons);   // アイコンも写す
			if (typeof t.parentHintLevel === 'number') copy.parentHintLevel = t.parentHintLevel;   // 親由来のレベル F も写す
			if (t.inheritedUnique && typeof t.inheritedUnique === 'object') copy.inheritedUnique = Object.assign({}, t.inheritedUnique);   // 継承固有も写す
			if (Array.isArray(t.keepCircleIds) && t.keepCircleIds.length > 0) copy.keepCircleIds = t.keepCircleIds.slice();   // ②の「○のまま数える」も写す
			if (typeof t.usablePt === 'number') copy.usablePt = t.usablePt;   // 使えるPt も写す
			const roster = setRosterOfTemplate(t);
			if (roster) copy.baseRosterId = addRosterCopy(data, roster, copy.name).rosterId;   // 本育成編成は写しを作る（共有しない）
			data.templates.push(copy);
			saveUserData();
			// 複製したものをそのまま選ぶ（続けて名前を直せるように）
			selectedId = copy.templateId;
			render();
			fireSelection();
			fireChange();
			toast('複製しました');
		}

		function deleteTemplate(templateId) {
			if (!templateId) return;
			const data = ensureUserData();
			const idx = data.templates.findIndex(x => x.templateId === templateId);
			if (idx === -1) return;
			const removed = snapshot(data.templates[idx]);
			const label = removed.name || '（名称未設定）';
			// setBased: セットの削除は、付いている①の編成も一緒に消す（「元に戻す」で両方戻る）
			const removedRoster = setBased ? (setRosterOfTemplate(removed) ? snapshot(setRosterOfTemplate(removed)) : null) : null;
			pushUndo({
				scope: 'list',
				doneLabel: setLabel + '「' + label + '」を削除しました',
				undoneLabel: '削除した' + setLabel + '「' + label + '」を戻しました',
				// そのテンプレートが（同じ中身で）在るかどうか。無ければ空文字。
				probe: () => {
					const cur = ensureUserData().templates.find(x => x.templateId === templateId);
					return cur ? probeOf(cur) : '';
				},
				apply: () => {
					const d = ensureUserData();
					if (d.templates.some(x => x.templateId === templateId)) return false;
					if (d.templates.length >= TEMPLATE_LIMIT) return false;
					d.templates.splice(Math.min(idx, d.templates.length), 0, snapshot(removed));
					if (removedRoster && !(d.rosters || []).some(x => x.rosterId === removedRoster.rosterId)) { d.rosters = d.rosters || []; d.rosters.push(snapshot(removedRoster)); }
					saveUserData();
					// 戻したものを選び直す
					selectedId = templateId;
					render();
					fireSelection();
					fireChange();
					return true;
				}
			});
			data.templates.splice(idx, 1);
			if (removedRoster) data.rosters = (data.rosters || []).filter(x => x.rosterId !== removedRoster.rosterId);
			saveUserData();
			// 消したあとは「＋ 新規」（ドラフト）へ
			selectedId = draftScope.skillIds.length > 0 ? DRAFT_SELECTION_ID : null;
			render();
			fireSelection();
			fireChange();
		}

		/* ---------- 選択 ---------- */
		function setSelectedId(id) {
			selectTab(id === DRAFT_SELECTION_ID ? DRAFT_SELECTION_ID : id);
		}

		function getSelection() {
			if (selectedId === DRAFT_SELECTION_ID && draftScope && draftScope.skillIds.length > 0) {
				// name は画面に出る表示名（「✓『◯◯』の○件を照合します」、OCR結果の受け渡し先の
				// 既定のシート名など）。タブと同じ呼び方にしておかないと、
				// 選んだものと表示されるものの名前が食い違って見える。
				// tiers（分類）は写しを渡す（無ければ空＝全部「優先」。呼び出し元は tierOf() で引く）
				// scopes（節の ON/OFF）も写しを渡す（呼び出し元は scopes.<key> === true で見る）
				return { kind: 'draft', id: DRAFT_SELECTION_ID, name: draftScope.name || DRAFT_LABEL, skillIds: draftScope.skillIds.slice(), tiers: Object.assign({}, draftScope.tiers || {}), scopes: Object.assign({}, draftScope.scopes || {}) };
			}
			const t = ensureUserData().templates.find(x => x.templateId === selectedId);
			if (!t) return null;
			return { kind: 'template', id: t.templateId, name: t.name || '（名称未設定）', skillIds: t.skillIds.slice(), tiers: Object.assign({}, t.tiers || {}), scopes: Object.assign({}, t.scopes || {}) };
		}

		/**
		 * いま選んでいる対象スキルセットから、渡したIDを外す（編成から使う）。
		 * 編集中かどうかに関係なく「選ばれているもの」に効かせる。返り値は外した件数。
		 */
		function removeSkillsFromSelection(ids) {
			const sel = getSelection();
			if (!sel) { toast(setLabel + 'を選んでください'); return 0; }
			const drop = new Set(ids || []);
			const target = sel.kind === 'draft'
				? { kind: 'draft' }
				: { kind: 'template', obj: { templateId: sel.id } };
			const before = skillIdsOf(target);
			if (!before) return 0;
			const after = before.filter(id => !drop.has(id));
			const n = before.length - after.length;
			if (n === 0) return 0;
			// 外すのは元に戻せない操作なので、他の破壊的な操作と同じく「即実行＋元に戻す」にする
			// （確認ダイアログは挟まない）。状態を変える前に積む。
			const prev = snapshot(before);
			const prevTiers = snapshot(tiersOf(target));   // 分類も一緒に戻す
			pushUndo({
				scope: 'list',
				doneLabel: '本育成スキル' + n + '種をスキルセットから外しました',
				undoneLabel: '外した' + n + '種をスキルセットに戻しました',
				available: whileOpen(target),
				probe: () => probeOf(skillIdsOf(target)),
				apply: () => {
					if (!writeSkillIds(target, snapshot(prev), snapshot(prevTiers))) return false;
					afterEditingSkillsChanged(target);
					return true;
				}
			});
			if (!writeSkillIds(target, after, tiersWithout(prevTiers, before.filter(id => drop.has(id))))) return 0;
			afterEditingSkillsChanged(target);
			return n;
		}

		render();

		return {
			render: render,
			removeSkillsFromSelection: removeSkillsFromSelection,
			// 後方互換: 別画面の編集ビューは無い。openEditor はそのタブを選ぶ、closeEditor は描き直すだけ
			isEditing: function () { return false; },
			openEditor: function (templateId) { selectTab(templateId || DRAFT_SELECTION_ID); },
			closeEditor: function () { flushPendingName(); render(); },
			getSelection: getSelection,
			// 選んでいるセットの数字（①・②・合計・②の N）。出せないときは null
			getSetSummary: function () { return setBased ? setSummaryOf(currentTarget()) : null; },
			// いまのセットの②のスキルの自動のマーカーの種類 { スキルID: 'card'｜'star'｜'other' }（special の③の結果の表・結合画像が使う）。setBased でないときは空
			getMarkerKinds: function () { const out = {}; if (setBased) factorMarkerKindsOf(currentTarget()).forEach((k, id) => { out[id] = k; }); return out; },
			// ②の◎の候補（○ → ◎）・◎として数えるもの・行の Pt・保存の keepCircleIds（検査のため。保存値は書き換えない）
			getFactorCircles: function () {
				const st = setBased ? factorPtState(currentTarget()) : null;
				if (!st || !st.r || !st.r.ok) return null;
				const keep = factorKeepCircleIdsOf(currentTarget());
				return { candidates: Array.from(st.circleCandidates.entries()), circleOf: Array.from(st.circleOf.entries()),
					rowPts: Array.from(st.rowPts.entries()), keepCircleIds: keep === undefined ? null : snapshot(keep) };
			},
			setSelectedId: setSelectedId,
			// スキルセットOCR: 照合済みの行を、いま扱っている対象スキルセットへ足すモーダル
			openSkillRowsPickerForSelection: openSkillRowsPickerForSelection,
			// 旧API（テンプレートIDだけを扱う）。呼び出し元の移行が済むまで残す。
			getSelectedTemplateId: function () { return selectedId; },
			/**
			 * いま開いているセット（中身が空の「＋新規」でも返す。getSelection は null になる）。写しなので書き換えても保存されない。
			 * { kind: 'draft'|'template', templateId, name, set }
			 */
			getCurrent: function () {
				const t = currentTarget();
				const src = t.kind === 'draft' ? draftScope : t.obj;
				return { kind: t.kind, templateId: t.kind === 'draft' ? '' : t.obj.templateId, name: src.name || '', set: snapshot(src) };
			},
			// 別の画面（js/pc/）から呼ぶ操作。②とセットの帯で押したときと同じ保存・元に戻す・描き直しを通る
			ops: {
				/** セットを開く。'' は「＋新規」 */
				selectSet: function (templateId) { selectTab(templateId || DRAFT_SELECTION_ID); },
				/** 名前を確定する。「＋新規」では、その名前のセットとして保存して開く（空の名前は false） */
				commitNameEdit: function (name, opts) {
					const value = String(name === undefined || name === null ? '' : name);
					if (currentTarget().kind === 'draft' && !value.trim()) return false;
					nameEdit = null;
					render();   // 開いたままの入力欄があると、その中身が優先されるため先に閉じる
					const write = (v) => { nameEdit = { value: v }; try { commitNameEdit(); } finally { nameEdit = null; } };
					// 保存済みのセットの名前だけを「元に戻す」に積む（「＋新規」はその名前で保存する操作なので積まない）
					const t = currentTarget(), tid = t.kind === 'template' ? t.obj.templateId : '';
					if (opts && opts.undo && tid) {
						const old = String(t.obj.name || ''), now = () => (currentTemplateId() === tid ? JSON.stringify(currentTarget().obj.name || '') : '');
						if (old !== value) pushUndo({ scope: 'list', quiet: true, doneLabel: 'セットの名前を変えました', undoneLabel: 'セットの名前を戻しました',
							available: () => currentTemplateId() === tid, probe: now, apply: () => { if (currentTemplateId() !== tid) return false; write(old); return true; } });
					}
					write(value);
					return true;
				},
				duplicateTemplate: function (templateId) { duplicateTemplate(templateId || currentTemplateId()); },
				deleteTemplate: function (templateId) { deleteTemplate(templateId || currentTemplateId()); },
				/** 「＋新規」の中身（①②の下書き）を空にする。元に戻せないので、押す前に確かめる */
				resetDraft: function () { nameEdit = null; resetDraft(); },
				setScope: setScope,
				/** スキルをまとめて足す。plan は { add, already, roster, race }（add 以外は足さなかった理由ごとの id。知らせの文に使う） */
				commitAddPlan: function (label, plan) {
					const p = plan || {}, cur = editingSkillIds(), list = (k) => (Array.isArray(p[k]) ? p[k].slice() : []);
					const add = list('add').filter((id, i, a) => findSkill(id) && cur.indexOf(id) === -1 && a.indexOf(id) === i);
					commitAddPlan(label, { add: add, already: list('already'), roster: list('roster'), race: list('race') });
				},
				/**
				 * オススメサポの「この編成を足す」。{ cardIds: [最大6], skillIds: […] }。スキルと因子周回のカードを、1回の「元に戻す」で入れる。
				 * もう②にあるもの（同じ扱いの組を含む）・引けない id は除く。足せるスキルが無ければ、カードも書かない。返り値は足したスキルの id
				 */
				addOutside: function (plan) {
					const p = plan || {}, have = new Set(withEquivalents(editingSkillIds()));
					const ids = (Array.isArray(p.skillIds) ? p.skillIds : []).filter((id, i, a) => findSkill(id) && !have.has(id) && a.indexOf(id) === i);
					if (ids.length === 0) return [];
					const cards = outsideCardIdsOf(p.cardIds);
					const w = outsideWrite(ids, cards.length > 0 ? cards : null);
					if (w.added.length > 0) outsidePushUndo(w);
					return w.added.slice();
				},
				/**
				 * 因子周回の順位表。1位から順に計算し、1組終わるたびに onUpdate({ ranks, done, result, none }) を呼ぶ（計算は今の小窓と同じ関数）。
				 * sort は 'kinds'（種類数順）か 'pt'（Pt順）。prevPins は、いま押したピンが入らないときに戻すピン（省けば戻さない）。戻したら onPinNg() を呼んで計算し直す。
				 * 返り値は { cancel(), finished }。cancel() のあとは onUpdate を呼ばない。finished は終わるか取りやめると解ける
				 */
				rankOutside: function (o) {
					const a = o || {};
					let on = true, first = null, none = [];
					const live = () => on;
					const tell = (ranks, done) => { if (on && typeof a.onUpdate === 'function') a.onUpdate({ ranks: ranks.map((r, i) => outsideRankEntry(r, i, outsidePlainPtNumber(r))), done: done, result: first, none: none.slice() }); };
					const run = async (prevPins) => {
						let again = false;
						outsideSetHeld(null);
						await outsideRunRanked({ sort: a.sort === 'pt' ? 'pt' : 'kinds', prevPins: prevPins, live: live, onPinNg: () => { again = true; if (typeof a.onPinNg === 'function') a.onPinNg(); },
							onFirst: (r, n, ranked) => { first = r; none = n; tell(ranked ? [r] : [], !ranked); }, onRank: tell });
						if (again && on) await run(null);
					};
					const finished = (skillPtDataStatus() === 'ok' ? Promise.resolve() : loadSkillPtData()).then(() => (on ? run(Array.isArray(a.prevPins) ? a.prevPins.slice() : null) : undefined));
					return { cancel: function () { on = false; }, finished: finished };
				},
				/** 順位を選ぶ。entry は rankOutside の ranks の1つ。ピンの判定に使う「表示中の組」も替える。返り値は、はじめにチェックを付けるスキルの id */
				selectOutsideRank: function (entry, none) {
					const r = entry && entry.result;
					if (!r || !r.ok) return [];
					if (outsideHeld) outsideHeld.result = r;
					return outsideCheckedOf(r, Array.isArray(none) ? none : [], new Set(outsideSkillState().dist));
				},
				/** 選んだ順位の組を足す（今の「追加」と同じカードの並び）。skillIds はチェックの付いたスキル。元に戻す・返り値は addOutside と同じ */
				addOutsideRank: function (entry, skillIds) {
					const r = entry && entry.result;
					if (!r || !r.ok || !rosterOutsideSink) return [];
					return this.addOutside({ cardIds: outsideCardsToKeep(r), skillIds: skillIds });
				},
				/** 枚数・種類・固定・外すのあとも、今のピンが全部入る組が残るか。over は { count, typeMin, pinned, excludeCardId }（変えるものだけ）。false なら変えずに知らせる */
				pinsSurvive: function (over, none) { return outsidePinsSurvive(over, Array.isArray(none) ? none : []); },
				/** ②の合計の内訳（今の画面の合計を押した小窓「②の Pt」と同じ文の並び）。Pt のデータが無ければ null */
				ptBreakdown: function () { return setSummaryOf(currentTarget()) ? popoverLines(fillFactorHelp).map(x => x.text) : null; },
				/** Pt がマイナスの行を押した小窓と同じ文。[{ text, el: 'overlap-card' 由来の名前|'overlap-route' その下の行|'overlap-sum' 合計|'overlap-head2' ②の見出し|'overlap-calc' 差 }]。小窓の無い行は null */
				overlapInfo: function (skillId) { return factorOverlapDetailOf(factorPtState(currentTarget()), skillId) ? popoverLines(body => fillFactorOverlapInfo(body, skillId)) : null; },
				/** 追加の一覧でスキルを選べない理由。選べるなら ''。mode は addFound と同じ */
				blockedReasonOf: function (skillId, mode) {
					if (editingSkillIds().indexOf(skillId) !== -1) return '追加済み';
					return isPickerBlocked(skillId) ? pickerShortReasonOf(skillId) : mode === 'filter' && pickerFilterBlockAxisOf(skillId) ? PICKER_PASSIVE_SHORT_REASONS[PICKER_RACE_REASON] : '';
				},
				/**
				 * 今の追加の小窓で「追加」を押したのと同じように足す。mode は 'filter' 条件で検索・'search' テキストで検索・'paste' 貼り付け・'ocr' スクショで追加（知らせの名前になる）。
				 * 選べないスキルは除く。2種以上なら知らせを出し、「元に戻す」に1回で積む。返り値は足したスキルの id
				 */
				addFound: function (mode, skillIds) {
					const before = editingSkillIds().slice(), know = (id, i, a) => findSkill(id) && before.indexOf(id) === -1 && a.indexOf(id) === i;
					pickerForOps(mode);
					picker.checked = new Set((Array.isArray(skillIds) ? skillIds : []).filter(know).filter(id => !isPickerCheckBlocked(id)));
					if (picker.checked.size === 0) return [];
					addCheckedSkills();
					return editingSkillIds().filter(id => before.indexOf(id) === -1);
				},
				/** 条件で検索。絞り込みは今の小窓と共通で、ページを開いているあいだ残る */
				search: {
					/** 使う前に1回呼ぶ。効果の段階・サポカ外の一覧を読み終わると終わる（読めなくても使える。そのぶんの切り替えが出ないだけ）。「〜除外」は既定に戻る */
					open: function () {
						pickerForOps('filter');
						pickerLowOff = false;
						pickerPosOff = true;
						return Promise.all([ensureEquivalentsLoaded(), loadSkillEffectLevels(), nonSupportState.status === 'ok' ? null : loadNonSupportSkills()].map(p => Promise.resolve(p).catch(() => {})))
							.then(() => { applyRosterHidden(); });
					},
					/**
					 * いまの絞り込みと結果。
					 * { axes: [{ key, label, hint, picked, options: [{ value, label, on }], distance: 距離の軸だけ { text, state, message } }],
					 *   roster: ①の絞り込みの文（無ければ ''）, low: { label, on } か null, position: { label, on } か null（出さないときは null）,
					 *   count: 足せる種類の数, rows: [{ id, name, blocked: 選べない理由（選べるなら ''） }] }
					 */
					view: function () {
						pickerForOps('filter');
						const rows = getPickerPoolRows().filter(r => !r.filterAxis), d = currentTargetDistance();
						return {
							axes: pickableAxes().map(a => ({
								key: a.key, label: a.label, hint: axisRuleHint(a), picked: pickerFilters[a.key].length,
								options: pickableOptions(a).map(o => ({ value: o.v, label: o.t, on: pickerFilters[a.key].indexOf(o.v) !== -1 })),
								distance: a.targetDistance ? { text: pickerTargetDistanceText, state: d.state, message: d.message } : null
							})),
							roster: pickerRosterFilter ? rosterFilterSummaryOf(pickerRosterFilter.sel) : '',
							low: skillEffectState.status === 'ok' ? { label: skillEffectState.lowMaxKey + '以下除外', on: pickerLowOff } : null,
							position: pickerPosApplies() && positionSkillIds.size > 0 ? { label: POSITION_EXCLUDE_LABEL + '除外', on: pickerPosOff } : null,
							count: rows.filter(r => !r.excluded).length,
							rows: rows.map(r => ({ id: r.skill.id, name: r.skill.name, blocked: r.excluded ? pickerShortReasonOf(r.skill.id) : '' }))
						};
					},
					/** 選択肢のオン・オフ。無い軸・選択肢は false */
					set: function (axisKey, value, on) {
						const axis = pickableAxes().find(a => a.key === axisKey);
						if (!axis || !pickableOptions(axis).some(o => o.v === value)) return false;
						const arr = pickerFilters[axisKey], i = arr.indexOf(value);
						if (on && i === -1) arr.push(value);
						if (!on && i !== -1) arr.splice(i, 1);
						return true;
					},
					/** 目標のレースの距離（入れた字のまま） */
					setDistance: function (text) { pickerTargetDistanceText = String(text === undefined || text === null ? '' : text); },
					setLow: function (on) { pickerLowOff = !!on; },
					setPosition: function (on) { pickerPosOff = !!on; },
					/** 解除。axisKey を省くと全部 */
					clear: function (axisKey) {
						TAG_AXES.filter(a => axisKey === undefined || a.key === axisKey).forEach(a => { pickerFilters[a.key].length = 0; if (a.targetDistance) pickerTargetDistanceText = ''; });
					}
				},
				getStylePlan: stylePlan,
				setUsablePt: setUsablePt,
				addSkill: enableFactorOffSkill,
				removeSkillFromEditing: removeSkillFromEditing,
				clearEditingSkills: clearEditingSkills,
				setFactorCircleKept: function (skillId, keep) { const done = setFactorCircleKept(skillId, !!keep); if (done) render(); return done; },
				// opts.undo が真なら「元に戻す」に積む（◎は、今の画面と同じくいつも積む）
				setInheritedUnique: function (key, value, opts) {
					withSetUndo(opts, '継承固有', inheritedUniqueOf, (t, v) => writeInheritedUnique(t, v || null), () => setInheritedUnique(key, value));
				},
				setParentHintLevel: function (level, opts) {
					withSetUndo(opts, '親のヒントLv', parentHintLevelOf, clearOrWriteParentHintLevel, () => setParentHintLevel(level));
				},
				selectTier: selectTier,
				/** 因子周回のサポカの枠 index に入れる。返り値は ''（入れた）か、入れられない理由の文（決まりは②の小窓と同じ） */
				setFactorCard: function (index, id, opts) {
					if (!rosterOutsideSink || !findCard(id)) return 'カードを読み込めません';
					const r = rosterOutsideSink.getRoster();
					const noPlan = isNoPlanRoster(r);
					const others = outsideOptionsOf(r).cards.filter((x, k) => k !== index);
					if (others.indexOf(id) !== -1 || (!noPlan && ((r && r.cardIds) || []).indexOf(id) !== -1)) return 'すでに入っています';
					const mine = outsideCharasOfCard(findCard(id));
					const both = mine.filter(n => others.some(x => outsideCharasOfCard(findCard(x)).indexOf(n) !== -1));
					if (both.length > 0) return both.join('・') + 'が、すでに入っているカードにいるため、入れられません';
					const withUma = noPlan ? [] : umaSharedCharasOf(r && r.umaId, findCard(id));
					if (withUma.length > 0) return withUma.join('・') + 'が、育成ウマ娘にいるため、入れられません';
					rosterOutsideSink.withUndo(opts, '因子周回のサポカ', () => setFactorCard(index, id), afterFactorCardsChange);
					return '';
				},
				clearFactorCard: function (index, opts) {
					if (rosterOutsideSink) rosterOutsideSink.withUndo(opts, '因子周回のサポカ', () => clearFactorCard(index), afterFactorCardsChange);
				},
				/** 因子周回のサポカを全部外す（「元に戻す」に1回）。返り値は外した枚数 */
				resetFactorCards: function () {
					if (!rosterOutsideSink) return 0;
					const r = rosterOutsideSink.getRoster();
					const cards = outsideCardIdsOf(outsideOptionsRawOf(r).cards);
					if (!cards.length) return 0;
					const opt = outsideOptionsOf(r);
					rosterOutsideSink.withUndo({ undo: true }, '因子周回のサポカ', () => {
						rosterOutsideSink.setOptions({ cards: [], pinned: opt.pinned.filter(x => cards.indexOf(x) === -1) });
						afterFactorCardsChange();
					}, afterFactorCardsChange);
					return cards.length;
				}
			}
		};
	}

	/* ============================================================
	 * 比較レコード（比較シート）の管理ロジック
	 *
	 * ここにはUIを持たない。呼び出し元（Deck本体／OCRツール）は
	 * 「どのレコードのどの候補へ、どのスキルIDに★いくつを書くか」だけを渡す。
	 * ============================================================ */

	// 既存データ（enabledフィールド導入前に作られた比較シート）を開いた際、
	// 7人目以降が全員「有効」扱いにならないよう、先頭から6人までを有効とみなして正規化する。
	function normalizeCandidateEnabled(record) {
		let enabledSeen = 0;
		let changed = false;
		record.candidates.forEach(c => {
			if (c.enabled === undefined) { c.enabled = true; changed = true; }
			if (c.enabled) {
				enabledSeen++;
				if (enabledSeen > MAX_ENABLED_CANDIDATES) { c.enabled = false; changed = true; }
			}
		});
		if (changed) saveUserData();
		return record;
	}

	function countEnabledCandidates(record) {
		return record.candidates.filter(c => c.enabled).length;
	}

	function findRecord(recordId) {
		return ensureUserData().records.find(r => r.recordId === recordId) || null;
	}

	function canCreateRecord() {
		return ensureUserData().records.length < RECORD_LIMIT;
	}

	/**
	 * 比較シートを1件作る（ツール非依存）。
	 *
	 * sourceTemplateId は空でもよい。保存していない一時的な対象スキルセット
	 * （ドラフト）から作った場合、紐づくテンプレートが存在しないため。
	 * その場合でも skillIds は値コピーされるので、シート単体で完結する。
	 */
	function createRecord(spec) {
		const data = ensureUserData();
		if (data.records.length >= RECORD_LIMIT) {
			toast('比較シートは最大' + RECORD_LIMIT + '件までです。不要なものを削除してください');
			return null;
		}
		const skillIds = (spec && spec.skillIds) ? spec.skillIds.slice() : [];
		if (skillIds.length === 0) { toast('対象スキルが空です'); return null; }
		const record = {
			recordId: uid('rec'),
			name: (spec.name && spec.name.trim()) ? spec.name.trim() : '候補比較',
			sourceTemplateId: spec.sourceTemplateId || '',
			skillIds: skillIds, candidates: [], cells: {}, ocrCells: {},
			createdAt: nowIso(), updatedAt: nowIso()
		};
		data.records.push(record);
		saveUserData();
		return record;
	}

	function createRecordFromTemplate(templateId, name) {
		const t = ensureUserData().templates.find(x => x.templateId === templateId);
		if (!t) { toast('テンプレートを選択してください'); return null; }
		return createRecord({
			name: (name && name.trim()) ? name : (t.name + ' 候補比較'),
			skillIds: t.skillIds,
			sourceTemplateId: t.templateId
		});
	}

	// 保存先選択UIを組み立てるための、レコード一覧の要約（ツール非依存）。
	function listRecordSummaries() {
		return ensureUserData().records.map(r => ({
			recordId: r.recordId,
			name: r.name,
			sourceTemplateId: r.sourceTemplateId,
			skillCount: r.skillIds.length,
			candidateCount: r.candidates.length,
			enabledCount: r.candidates.filter(c => c.enabled).length
		}));
	}

	// 指定レコードの候補一覧。filledCount は「★1以上が入っているセルの数」で、
	// 上書き確認ダイアログに出す「置き換えられる★の件数」に使う。
	function listCandidateSummaries(recordId) {
		const r = findRecord(recordId);
		if (!r) return [];
		return r.candidates.map(c => {
			let filled = 0;
			r.skillIds.forEach(sid => {
				const v = r.cells[sid] && r.cells[sid][c.candidateId];
				if (v) filled++;
			});
			return { candidateId: c.candidateId, label: c.label, enabled: !!c.enabled, filledCount: filled };
		});
	}

	function clampStar(v) {
		const n = Math.round(Number(v) || 0);
		return Math.max(STAR_MIN, Math.min(STAR_MAX, n));
	}

	/**
	 * 1候補ぶんの★をまとめて書き込む（ツール非依存の中心API）。
	 *
	 * recordId: 書き込み先レコード
	 * assignments: [{
	 *   candidateId: '既存候補へ書く場合のID',   // どちらか一方
	 *   newLabel:    '新規候補として追加する場合のラベル',
	 *   stars:       { skillId: 0..3, ... }      // レコードに無いスキルIDは無視される
	 * }, ...]
	 *
	 * 「1候補＝1体丸ごと」の原則に従い、対象候補の列はレコードの全スキルについて
	 * 上書きする（stars に無いスキルは0）。既存候補に★が入っている場合は
	 * 呼び出し元ではなくこのモジュールが確認ダイアログを出す。
	 *
	 * 戻り値: { ok, cancelled, written, addedLabels, overwrittenLabels, skippedSkillIds }
	 */
	function applyStarAssignments(recordId, assignments) {
		const record = findRecord(recordId);
		if (!record) return { ok: false, cancelled: false, written: 0, addedLabels: [], overwrittenLabels: [], skippedSkillIds: [] };
		const list = (assignments || []).filter(a => a && (a.candidateId || (a.newLabel && a.newLabel.trim())));
		if (list.length === 0) return { ok: false, cancelled: false, written: 0, addedLabels: [], overwrittenLabels: [], skippedSkillIds: [] };

		// 既存候補への上書きになるものを先に洗い出し、まとめて1回だけ確認する。
		const summaries = listCandidateSummaries(recordId);
		const overwriteTargets = [];
		list.forEach(a => {
			if (!a.candidateId) return;
			const s = summaries.find(x => x.candidateId === a.candidateId);
			if (s && s.filledCount > 0) overwriteTargets.push(s);
		});
		if (overwriteTargets.length > 0 && !confirmDialog(buildOverwriteMessage(overwriteTargets))) {
			return { ok: false, cancelled: true, written: 0, addedLabels: [], overwrittenLabels: [], skippedSkillIds: [] };
		}

		const skillIdSet = new Set(record.skillIds);
		const skippedSkillIds = [];
		const addedLabels = [];
		const overwrittenLabels = [];
		let written = 0;

		list.forEach(a => {
			let candidateId = a.candidateId;
			if (!candidateId) {
				const label = a.newLabel.trim();
				const enabled = countEnabledCandidates(record) < MAX_ENABLED_CANDIDATES;
				candidateId = uid('c');
				record.candidates.push({ candidateId: candidateId, label: label, enabled: enabled });
				addedLabels.push(label);
			} else {
				const c = record.candidates.find(x => x.candidateId === candidateId);
				if (!c) return;
				if (overwriteTargets.some(t => t.candidateId === candidateId)) overwrittenLabels.push(c.label);
			}
			const stars = a.stars || {};
			Object.keys(stars).forEach(sid => { if (!skillIdSet.has(sid) && skippedSkillIds.indexOf(sid) === -1) skippedSkillIds.push(sid); });
			// 候補の列をレコードの全スキルについて置き換える（部分保存はしない）。
			// 現在値と同時に「OCRが書いた原本値」も ocrCells に控える。
			// この2つのズレが「人が手で直した」の判定になる（isEditedCell 参照）。
			// ここが ocrCells に書き込む唯一の場所で、手入力側（setStar）は絶対に触らない。
			if (!record.ocrCells) record.ocrCells = {};
			record.skillIds.forEach(sid => {
				if (!record.cells[sid]) record.cells[sid] = {};
				if (!record.ocrCells[sid]) record.ocrCells[sid] = {};
				const v = clampStar(stars[sid]);
				record.cells[sid][candidateId] = v;
				record.ocrCells[sid][candidateId] = v;
			});
			written++;
		});

		record.updatedAt = nowIso();
		saveUserData();
		return { ok: true, cancelled: false, written: written, addedLabels: addedLabels, overwrittenLabels: overwrittenLabels, skippedSkillIds: skippedSkillIds };
	}

	/**
	 * そのセルが「OCRの読み取り結果から人が手で変えたもの」かどうか。
	 *
	 * 判定は「原本値（ocrCells）と現在値（cells）が食い違うか」だけ。
	 * 原本値が無いセルは false を返す。これがこの設計の要で、
	 * 次のすべてが特別扱い無しで正しく決まる:
	 *
	 * - 新規シート・手で追加した候補 … 原本値が無いので枠が付かない（真っ赤にならない）
	 * - OCRを通した列           … applyStarAssignments が列の全スキルに書くので、
	 *                              0も含めて原本値が揃う。以後のズレは全部拾える
	 * - 値を0に直した場合        … 原本値2 ≠ 現在値0 なので枠が付く
	 * - 元のOCR値に戻した場合    … 一致するので枠が消える
	 * - OCR後に足したスキル行    … そのセルだけ原本値が無いので誤検知しない
	 * - カスタムスキル           … OCRの照合辞書は対象スキルセットの名前から作られ、
	 *                              マスター由来かカスタムかを区別しない。つまり
	 *                              カスタムスキルもOCRで読まれる。特別扱いはしない
	 *                              （作る手段は無いが、保存済みのものがセットに入っていれば今も読まれる）
	 *                              （常に手動扱いにすると、OCRが正しく読めた列まで
	 *                                永久に枠が付いてノイズになる）
	 */
	function isEditedCell(record, skillId, candidateId) {
		if (!record || !record.ocrCells) return false;
		const base = record.ocrCells[skillId];
		if (!base || base[candidateId] === undefined) return false;
		const cur = (record.cells && record.cells[skillId]) ? record.cells[skillId][candidateId] : undefined;
		return base[candidateId] !== (cur === undefined ? 0 : cur);
	}

	function buildOverwriteMessage(targets) {
		if (targets.length === 1) {
			const t = targets[0];
			return '候補「' + t.label + '」の★を上書きします。\n'
				+ 'この候補に現在入っている★ ' + t.filledCount + '件は置き換えられます。\n\nよろしいですか？';
		}
		return '次の' + targets.length + '件の候補の★を上書きします。\n'
			+ '現在入っている★は置き換えられます。\n\n'
			+ targets.map(t => '・' + t.label + '（★' + t.filledCount + '件）').join('\n')
			+ '\n\nよろしいですか？';
	}

	/* サポカに当てたときの小窓（js/hover-tip.js）：カードの名前とスキル。当てたときに作る。
	 * 「数える N種」を出すのは本育成の枠だけ。新しい画面の枠の数（表の行の、その枠の列の印）と同じ数え方にする。ほかの所は数え方が違うので名前だけ */
	function cardTipSlot(i) {
		const ro = rosterOutsideSink && rosterOutsideSink.getRoster();
		if (!ro) return null;
		const res = rosterSkillResultOf(ro), vp = visiblePartOf(ro, res), off = new Set(vp.offList), base = new Map();
		const m = res.members.find(x => x.kind === 'card' && x.no === i + 1);
		if (!m) return null;
		vp.circleOf.forEach((up, o) => base.set(up, o));
		const mine = new Set(vp.visibleSources.filter(x => x.memberKey === m.key && x.sure).map(x => base.get(x.skillId) || x.skillId));
		return vp.visibleItems.filter(x => x.sure && mine.has(x.skillId) && !off.has(x.skillId)).map(x => getSkillName(vp.circleOf.get(x.skillId) || x.skillId) || x.name);
	}
	function cardTipContent(el) {
		const cardId = el.getAttribute('data-usd-cardtip') || el.getAttribute('data-card-id') || el.getAttribute('data-entry-id');
		const card = cardId && findCard(cardId);
		if (!card) return null;
		let names = el.getAttribute('data-usd-el') === 'roster-tile' ? cardTipSlot(+el.getAttribute('data-index')) : null;
		const counted = names !== null;
		if (!counted) {
			const wanted = filterPredicateOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : {});
			names = computeRosterSkills({ cardIds: [cardId] }, { autoChoose: true, isWanted: wanted || undefined }).items.filter(x => !wanted || wanted(x.skillId)).map(x => x.name);
		}
		const rows = names.map(n => '<div class="sd-r"><span class="nm">' + esc(n) + '</span></div>').join('');
		const head = counted ? '<div class="sd-n"><span>数える</span><b>' + names.length + '</b>種</div>' : '';
		return { title: formatEntryLabel(card), html: head + '<div class="sd-l">' + rows + '</div>' };
	}
	const addCardTip = () => { if (global.UmaHoverTip) global.UmaHoverTip.card('.usd-out-card[data-card-id],.usd-roster-tile[data-usd-cardtip],.usd-sc-row[data-card-id],.usd-name-hit--card[data-entry-id]', cardTipContent); };
	if (global.document && global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', addCardTip); else if (global.document) addCardTip();

	/* ============================================================
	 * 公開API
	 * ============================================================ */
	global.UmaSkillDeckCore = {
		umaIconSvg,
		VERSION: UMA_SKILL_DECK_CORE_JS_VERSION,

		// 定数
		STORAGE_KEY_USER: STORAGE_KEY_USER,
		STORAGE_KEY_MASTER: STORAGE_KEY_MASTER,
		MASTER_JSON_PATH: MASTER_JSON_PATH,
		// マスターの版（取得URLの ?v=）。検査が「JSON の masterVersion と揃っているか」を見る。
		MASTER_JSON_VERSION: MASTER_JSON_VERSION,
		// data/ のファイルの版（同上。正本は各 JSON の dataVersion）。
		DATA_JSON_VERSIONS: DATA_JSON_VERSIONS,
		TEMPLATE_LIMIT: TEMPLATE_LIMIT,
		RECORD_LIMIT: RECORD_LIMIT,
		STAR_MIN: STAR_MIN,
		STAR_MAX: STAR_MAX,
		MAX_ENABLED_CANDIDATES: MAX_ENABLED_CANDIDATES,
		TAG_AXES: TAG_AXES,
		DECK_TEXT_MATCH_MAX_DISTANCE: DECK_TEXT_MATCH_MAX_DISTANCE,
		DECK_TEXT_MATCH_MIN_LENGTH_FOR_FUZZY: DECK_TEXT_MATCH_MIN_LENGTH_FOR_FUZZY,
		DRAFT_SELECTION_ID: DRAFT_SELECTION_ID,

		// 別の画面（js/pc/）が使う計算・データの出口。名前を変えるときは js/pc/ も一緒に直す（tests/pc/ が名前を確かめる）
		screen: {
			cardsWithSkill: cardsWithSkill, rosterPtInputsOf: rosterPtInputsOf,
			candidatePtOf: candidatePtOf, pickSortOf: pickSortOf, setPickSort: setPickSort,
			get skillPtData() { return skillPtData; },
			get desc() { return skillDescState.map; },   // 説明文（id → 文）。読めていなければ null
			computeRosterPt: computeRosterPt, computeFactorSetPt: computeFactorSetPt,
			findUma: findUma, findCard: findCard, findSkill: findSkill, raceBlocksSkill: raceBlocksSkill,
			isPositionSkill: function (id) { return positionSkillIds.has(id); },   // 位置の条件（中団・後方）のスキルか
			rosterSkillResultOf: rosterSkillResultOf, visiblePartOf: visiblePartOf, cardTypeOf: cardTypeOf, isLowEffectSkill: isLowEffectSkill,
			rosterFixedSureIdsOf: rosterFixedSureIdsOf, withEquivalents: withEquivalents, eventTitle: eventTitle, raceShortText: raceShortText, raceCondText: raceCondText, raceDateText: raceDateText,
			// レースで発動しないかの判定（raceBlocksSkill）に要るデータだけを読む。返すのはレースの一覧の行（読めなければ null）。保存はしない
			loadRaceRules: function () { return Promise.all([loadRaceDistances(false), loadUpcomingRaces(false)]).then(function () { return upcomingRaces; }); },
			loadSkillPtData: loadSkillPtData, loadSkillDescriptions: loadSkillDescriptions, loadSkillEvolutions: loadSkillEvolutions,
			loadRecommendedSkills: loadRecommendedSkills, loadNonSupportSkills: loadNonSupportSkills, loadExtraCatalog: loadExtraCatalog,
			rec: function () { return recommendedState; },   // オススメのスキル { status, sections, skills, pairs }
			non: function () { return nonSupportState; },    // サポカ外のスキル { status, ids }
			evolutionPlanOfRoster: evolutionPlanOfRoster, raceConditionSkillIds: raceConditionSkillIds,
			filterPredicateOf: filterPredicateOf,
			resolve: function (r) { return resolveRosterPtSettings(r, skillPtData.rules); }
		},
		onChanged: onChanged,
		refreshFromSaved: refreshFromSaved,

		// 設定
		configure: function (next) {
			config = Object.assign({}, config, next || {});
			// セットへの移行で読み込まなかったぶんの知らせ（トーストが差し込まれてから1回だけ）
			if (next && typeof next.toast === 'function') { ensureUserData(); flushMigrationNotice(); }
		},

		// ユーティリティ（呼び出し元でも同じ実装を使いたいもの）
		uid: uid,
		escapeHtml: esc,
		nowIso: nowIso,
		refreshIcons: refreshIcons,

		// データ層
		getUserData: ensureUserData,
		// 外（引き出しの iframe など）で保存された内容を読み直す。中身が変わっていたら、
		// 積んである「元に戻す」は古い状態を指すので捨てる。変わっていなければ同じ
		// オブジェクトを使い続ける（差し替えると、掴んでいる参照が全部古くなる）。
		reloadUserData: function () {
			const next = loadUserData();
			if (stableStringify(next) !== stableStringify(userData)) {
				userData = next;
				clearUndo();
			}
			return userData;
		},
		saveUserData: saveUserData,
		replaceUserData: replaceUserData,
		createEmptyUserData: createEmptyUserData,

		// マスターデータ
		loadMasterSkills: loadMasterSkills,
		getMasterSkills: function () { return masterSkills; },
		getMasterMeta: function () { return masterMeta; },

		// 追加カタログ（マスターの外のもの。読み込みは loadMasterSkills が一緒に行う）
		loadExtraCatalog: loadExtraCatalog,
		getExtraCatalog: function () { return extraCatalog; },
		getExtraCatalogMeta: function () { return extraCatalogMeta; },
		// 追加カタログの1カテゴリの中身（{id, name} の配列）。**件数も名前もここから取る**
		// ―― 呼び出し元が「24種」「10種」のような数やスキル名を自前で持たないため（恒久ルール1）。
		getCatalogEntries: function (category) {
			return extraCatalog.filter(x => x.category === category).map(x => ({ id: x.id, name: x.name }));
		},
		getExtraCatalogSources: function () { return EXTRA_CATALOG_SOURCES.slice(); },
		/**
		 * 収録データから参照してよいスキルのカタログ（＝マスター445種の外にあるスキル）の
		 * **取得した生の doc**。読めていなければ null。
		 *
		 * **貼り付け用のテキストを組み立てる側は、必ずこちらを土台にすること。**
		 * `getExtraCatalog()` が返すのは core が正規化したあとの配列なので、それをもとに
		 * ファイルを組み立て直すと、**ファイル階層のキー（`nextSerial` / `note` など）が
		 * 丸ごと落ち、core が知らないエントリのキーも消える**。「1件足して貼ったら
		 * 既存の全件から説明文が消えていた」という類の事故になる。
		 *
		 * カテゴリ名を呼び出し側に書かせないため、`isReferableSkillId()` と同じ判断を
		 * ここに置いてある（作業用ページはカテゴリ名を知らずに済む）。
		 */
		getReferableCatalogDoc: function () { return extraCatalogDocs[REFERABLE_CATALOG_CATEGORY] || null; },
		// 収録データ（育成ウマ娘・サポートカード・イベントスキル）。呼んだ画面だけが読む。
		loadTrainingSources: loadTrainingSources,
		getTrainingSources: function () { return trainingSources; },
		getTrainingMeta: function () { return trainingMeta; },
		formatEntryLabel: formatEntryLabel,
		eventStatusOf: eventStatusOf,
		getEventSkillsOf: getEventSkillsOf,
		getEventOccurrencesOf: getEventOccurrencesOf,
		characterEventStatusOf: characterEventStatusOf,
		getCharacterEventSkillsOf: getCharacterEventSkillsOf,
		getCharacterEventOccurrencesOf: getCharacterEventOccurrencesOf,
		// スキルPt のデータと計算（画面は持たない）
		loadSkillPtData: loadSkillPtData,
		getSkillPtData: function () { return skillPtData; },
		isValidSkillPtRules: isValidSkillPtRules,
		computeSkillPt: computeSkillPt,
		sumHintLevel: sumHintLevel,
		hintDiscountPercentOf: hintDiscountPercentOf,
		statusPercentOf: statusPercentOf,
		umaHintLevelChoices: umaHintLevelChoices,
		buildSkillPtIndex: buildSkillPtIndex,
		buildStepUpIndex: buildStepUpIndex,
		// スキルの説明。名前の要素に ⓘ と長押しを付ける部品と、説明文の読み込み
		attachSkillInfo: attachSkillInfo,
		// スキル名の文字の色のクラス（①の表と同じ回復・デバフ・パッシブの見分け。どれでもなければ空文字）。special の③の表が使う
		skillNameToneClass: function (skillId) { return pickerNameToneClass(skillId).trim(); },
		// そのスキルが得られるサポートカード（SSR・SR。[{ cardId, rarity, typeOrder, title, name, how }]。並びは画面と同じ）。検査が数と並びを確かめる
		cardsWithSkill: function (skillId) {
			return cardsWithSkill(skillId).map(r => ({ cardId: r.card.id, rarity: r.card.rarity, typeOrder: cardTypeOrderOf(r.card), title: r.card.title || '', name: formatEntryShortLabel(r.card), isGroup: r.card.isGroup === true,
				how: r.hint && r.event ? 'ヒント・イベント' : (r.hint ? 'ヒント' : 'イベント') }));
		},
		closeSkillInfo: closeSkillInfo,
		openPopover: openPopover,   // 共有の小窓
		ROSTER_LIMIT: ROSTER_LIMIT,
		ROSTER_FILTER_AXIS_KEYS: ROSTER_FILTER_AXIS_KEYS.slice(),
		loadSkillDescriptions: loadSkillDescriptions,
		// 効果量の段階。低効果の判定（読めていなければ false）
		loadSkillEffectLevels: loadSkillEffectLevels,
		// スキルの進化
		loadSkillEvolutions: loadSkillEvolutions,
		isEvolvedSkillId: isEvolvedSkillId,
		getEvolutionRowsOfUma: evolutionRowsOfUma,
		getEvolutionRowsOfScenario: evolutionRowsOfScenario,
		getEvolutionScenarioKey: evolutionScenarioKey,
		computeEvolutionPlan: computeEvolutionPlan,
		// 進化先が使える条件（説明文の＜…＞と、全体にかかる距離の限定）。説明文を読めていなければ null。検査と調査のため
		getEvolutionUsage: function (skillId) { return evolutionUsageOf(findSkill(skillId)); },
		/** 選べない進化先の、選べなくしている条件の語の位置（画面が強調する。evolutionNgMarksOf） */
		getEvolutionNgMarks: function (skillId, filter, race) { return evolutionNgMarksOf(skillId, filter, race); },
		// 編成の①の表に出る部分（絞り込み・取得しない・進化させる金スキルを効かせたもの）。検査のため。編成の保存値は書き換えない
		getRosterVisiblePart: function (r) {
			const vp = visiblePartOf(r || {}, rosterSkillResultOf(r || {}));
			return { visibleIds: vp.visibleItems.map(it => it.skillId), takenIds: vp.takenIds.slice(), evoChoices: vp.evoPlan ? Object.assign({}, vp.evoPlan.choices) : null,
				circleCandidates: Array.from(vp.circleCandidates.entries()), circleOf: Array.from(vp.circleOf.entries()) };
		},
		// 編成の本育成の Pt（①の「X Pt/N種」と同じ値。◎に上げるぶんを含む）。検査のため。元データが使えないときは null
		getRosterPtDetail: function (r) {
			const copy = snapshot(r || {});
			const inp = rosterPtInputsOf(copy);
			if (inp.status !== 'ok') return null;
			const pt = computeRosterPt({ sources: inp.sources, rules: skillPtData.rules, skillPt: skillPtData.skillPt, stepUp: skillPtData.stepUp,
				statusId: inp.settings.status, umaHintLevel: inp.settings.umaHintLevel, offSkillIds: inp.offIds });
			if (!pt.ok) return null;
			return { total: pt.totalWithPrev, own: pt.total, prevTotal: pt.prevTotal, kinds: countSkillKinds(inp.sureIds),
				lowHintIds: (inp.lowHintIds || []).slice(),   // ②でも選べる①の白（①での合計のヒントLv が低いもの）
				items: pt.items.map(x => ({ skillId: x.skillId, pt: x.pt, base: x.base, hintLevel: x.hintLevel })),
				prevItems: pt.prevItems.map(x => ({ skillId: x.skillId, pt: x.pt, base: x.base, hintLevel: x.hintLevel })) };
		},
		swipeDirectionOf: swipeDirectionOf,   // 左右スワイプでタブを切り替えるかの判定（special.html の①②③のタブと小窓のタブが共有）
		swipeScrollersAt: swipeScrollersAt,   // 指を置いた所の、送れる中身がある横に送れる部品と scrollLeft の一覧
		swipeScrollerMoved: swipeScrollerMoved,   // その一覧のどれかが送られたか（送られたら切り替えにしない）
		circleComboOf: circleComboOf,   // ◎として数えている行の Pt（○の分と◎の分の合算）
		skillSeries: (id) => skillSeriesOf(id, skillPtData.stepUp),   // 前段・次のスキル（無ければ null）
		compareSkillIds: compareSkillIds,
		// スキルの既定の並び。各画面と skillset-ocr.js はこれだけを呼ぶ
		compareGameOrder: compareGameOrder,
		getSkillDisplayOrderMeta: function () { return Object.assign({}, skillDisplayOrderMeta); },
		getSkillTextIndexSize: function (opts) { return buildSkillTextIndex(opts).length; },
		isLowEffectSkill: isLowEffectSkill,
		SKILL_RARITY_LABELS: SKILL_RARITY_LABELS,
		computeRosterPt: computeRosterPt,
		resolveRosterPtSettings: resolveRosterPtSettings,
		computeFactorSetPt: computeFactorSetPt,
		countSkillKinds: countSkillKinds,
		resolveInheritedUnique: resolveInheritedUnique,
		INHERITED_UNIQUE_BASE_PT: INHERITED_UNIQUE_BASE_PT,
		onSkillPtLoaded: onSkillPtLoaded,
		resolveParentHintLevel: resolveParentHintLevel,
		parentHintLevelChoices: parentHintLevelChoices,
		charactersOfCard: charactersOfCard,
		umaSharedCharasOf: umaSharedCharasOf,   // 育成ウマ娘と同じキャラクターのカードか。検査のため
		// サポートカードの種類。データに type が無ければ空配列を返す。
		listCardTypes: listCardTypes,
		cardTypeOf: cardTypeOf,
		isReferableSkillId: isReferableSkillId,
		/** 検索に出してよい拡張スキルの id。検査が自分の名簿と突き合わせるために出す。 */
		getSearchableExtendedSkillIds: function () { return Array.from(searchableExtendedIds); },
		skillCatalogKind: skillCatalogKind,
		/**
		 * その軸で**利用者に選ばせる選択肢**（`internalOnly` を落としたもの）。
		 * 画面と同じ判断を外から借りられるようにしてある ―― `TAG_AXES` の `options` を
		 * そのまま数えると `internalOnly` のぶんだけ食い違う。**同じ規則を検査の側で書き写さない。**
		 */
		pickableOptions: pickableOptions,
		/**
		 * **利用者の絞り込みに出す軸**（`hiddenAxis` を落としたもの）。
		 * `pickableOptions` と同じ考え方で、**検査の側に「どの軸を隠すか」を書き写さずに済む**ように公開する。
		 */
		pickableAxes: pickableAxes,
		/**
		 * 軸内の読み方の1文と、「ふつうと違う軸か」。
		 * **`card-event-input.html` が同じ文を使う**ために公開する ――
		 * 2か所で違うことを言わないため、かつ軸のキーを向こうに書かせないため。
		 */
		axisRuleHint: axisRuleHint,
		axisHasSpecialRule: axisHasSpecialRule,
		/**
		 * **「条件で検索」の母集団から外すスキル**（`poolExcluded` の軸に値を持つもの＝パッシブ）。
		 * 「緑スキルを追加」の一覧がここから作られる。検査もこれを使って
		 * 「母集団に出ない」「緑スキルの一覧には出る」の両方を、軸のキーを書かずに見られる。
		 */
		getPoolExcludedSkills: getPoolExcludedSkills,
		/**
		 * 渡したIDのうちパッシブが何種あるか。入口のボタンの「（N種追加済み）」用。
		 * **Deck 単体ページの比較シート編集も自前の入口を持つ**ので、数え方を借りられるように公開する。
		 */
		countPassiveSkills: countPassiveSkills,

		// スキル参照
		findSkill: findSkill,
		getSkillName: getSkillName,
		getSkillTags: getSkillTags,
		getSkillEntries: getSkillEntries,
		matchesFilters: matchesFilters,
		// 目標のレースの距離。検査が判定の材料（レースの一覧・評価）を読むために公開する
		evaluateTargetDistance: evaluateTargetDistance,
		getRaceDistances: function () { return raceDistances; },
		// これから開催されるレースの一覧。読めていなければ null
		getUpcomingRaces: function () { return upcomingRaces ? upcomingRaces.map(r => Object.assign({}, r)) : null; },
		loadUpcomingRaces: loadUpcomingRaces,
		// コースの形の条件（小回り・直線コース）。検査が判定と表示の文を確かめるために公開する
		raceCourseMatches: raceCourseMatches,
		courseConditionText: courseConditionText,
		raceRejectsSkill: raceRejectsSkill, raceVenueRejectsSkill: raceVenueRejectsSkill,   // 検査のため
		getSkillVenueLimits: function () { const o = {}; SKILL_VENUE_LIMITS.forEach((v, k) => { o[k] = v.slice(); }); return o; },   // 検査のため
		raceBlocksSkill: raceBlocksSkill, raceLockedTargetOf: raceLockedTargetOf,   // 検査のため（レースで固定した距離の判定）
		getCourseConditionKeys: function () { return courseConditions ? Array.from(courseConditions.keys()) : null; },
		getRaceDistancesMeta: function () { return raceDistancesMeta; },
		tagLabel: tagLabel,
		tagLabels: tagLabels,
		// ②因子周回の「分類」の表示の分類。検査が母集団の分類の鍵を数えるのに使う（taggedSkillPool は読むだけ）
		factorGroupOf: factorGroupOf,
		taggedSkillPool: function () { return taggedSkillPool().map(s => ({ id: s.id, name: s.name, tags: s.tags })); },
		expandMergedValues: expandMergedValues,
		// 結合画像の上段とタイトル: 育成ウマ娘・カードの id → { kind, id, title, name, typeOrder, typeIconUrl }（引けなければ null）
		stitchEntryOf: stitchEntryOf,
		// サポカの並び（種別の順→ID の降順）。結合画像の上段・①の6枚・②のカードの共通の規則
		sortCardIdsByType: sortCardIdsByType,
		formatPtNumber: formatPtNumber,   // 3桁ごとの区切り（結合画像の想定SP が帯と同じ書き方にするため）

		// 一括貼り付けテキストのマッチング（UIを持たない純粋なロジック）
		matchPastedSkillText: matchPastedSkillText,
		formatRowsSummary: formatRowsSummary,   // スクショで追加の要約の文（{ white, gold }）
		// 「名前を入れて探す」の絞り込み。core 内のスキル選択パネルに加えて、
		// 作業用ページ（card-event-input.html）からも使う（索引を二重に持たないため）。
		findSkillsByNameFragment: findSkillsByNameFragment,
		normalizeSkillText: normalizeSkillText,
		stripSkillTextRank: stripSkillTextRank,

		// ドラフト（保存しない一時的な対象スキルセット）
		loadDraftScope: loadDraftScope,
		saveDraftScope: saveDraftScope,

		// テンプレート
		getTemplates: function () { return ensureUserData().templates; },
		findTemplate: function (templateId) { return ensureUserData().templates.find(t => t.templateId === templateId) || null; },
		createTemplateManager: createTemplateManager,
		// 編成。パネルは呼び出し元に依存しないので、どの画面にも差せる。
		createRosterPanel: createRosterPanel,
		// 帯のタブ（共有部品）。special の親A／親Bセットのタブが使う
		tabStrip: { html: tabStripHtml, reveal: revealSelectedTab, keydown: tabStripKeydown },
		// スキルセットの分類。呼び出し元（special の照合結果の表）が印を出すために使う
		tiers: { list: TIERS.map(t => ({ id: t.id, label: t.label })), defaultTier: TIER_DEFAULT, of: tierOf, label: tierLabel, markHtml: tierMarkHtml },
		// ②のスキルの自動のマーカー。形（20×20 の SVG のパス）と色はここ1か所（FACTOR_MARKERS）。画面の印（html）と、結合画像の凡例（Canvas の Path2D）が同じパスを使う。結合画像の枠は light.fill・塗りは imageTint。
		// 種類の判定は、セットの画面（createTemplateManager の getMarkerKinds）が持つ（①の保存のカード・★の一覧を読むため）
		markers: { list: FACTOR_MARKERS.map(m => ({ id: m.id, label: m.label, light: Object.assign({}, m.light), dark: Object.assign({}, m.dark), symbol: Object.assign({}, m.symbol), imageTint: m.imageTint })), frame: Object.assign({}, FACTOR_MARKER_FRAME), symbolColor: Object.assign({}, FACTOR_MARKER_SYMBOL), html: factorMarkerHtml },
		listRosters: listRosters,
		computeRosterSkills: computeRosterSkills,
		// 本育成サポカ外スキル。検査から呼ぶ。setDeadline は検査用（画面の探索の締め切りを替える。null で戻す）
		outside: {
			setDeadline: function (ms) { outsideDeadlineOverride = (typeof ms === 'number' && ms >= 0) ? ms : null; },
			hold: function (id) { return outsidePanelOps.hold(id); }, release: function (id) { return outsidePanelOps.release(id); }, cycleType: function (k, guard) { return outsidePanelOps.cycle(k, guard); }, setKinds: function (n, guard) { return outsidePanelOps.setKinds(n, guard); }, typeState: function () { return outsidePanelOps.state(); }, latestFriendId: outsideLatestFriendId,
			COUNT_CHOICES: OUTSIDE_COUNT_CHOICES.slice(), COUNT_DEFAULT: OUTSIDE_COUNT_DEFAULT, DEADLINE_MS: OUTSIDE_DEADLINE_MS,
			populationOf: outsidePopulationOf, candidatesOf: outsideCandidatesOf, build: outsideBuild,
			solve: outsideSolve, solveSync: outsideSolveSync, solveGroups: outsideSolveGroups,
			maskOf: outsideMaskOf, ptOf: outsidePtOf,
			excludedIdsOf: outsideExcludedIdsOf,
			getExcluded: function () { return outsideExcludedIdsOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : null); },
			setExcluded: function (cardId, excluded) { return rosterOutsideSink ? rosterOutsideSink.setExcluded(cardId, excluded) : false; },
			skillExcludedIdsOf: outsideSkillExcludedIdsOf,
			getSkillExcluded: function () { return outsideSkillExcludedIdsOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : null); },
			setSkillExcluded: function (skillId, excluded) { return rosterOutsideSink ? rosterOutsideSink.setSkillExcluded(skillId, excluded) : false; },
			clearExcluded: function () { return rosterOutsideSink ? rosterOutsideSink.clearExcluded() : false; },
			// レース条件。setRace はレースの一覧の行か null（デフォルト）。raceOf・lockedFilterOf・resolvedFilterOf は編成を引数に取る（読むだけ）
			getRace: function () { return raceOfRoster(rosterOutsideSink ? rosterOutsideSink.getRoster() : null); },
			// opts.undo が真なら「元に戻す」に積む（今の画面は積まない）
			setRace: function (row, opts) { return !rosterOutsideSink ? false : (opts && opts.undo ? rosterOutsideSink.setRaceUndoable(row) : rosterOutsideSink.setRace(row)); },
			// 「レース指定なし／本育成編成なし」。isNoPlan は編成を引数に取る（読むだけ）。LABELS は special が使う文言
			setNoPlan: function (opts) { return !rosterOutsideSink ? false : (opts && opts.undo ? rosterOutsideSink.setNoPlanUndoable() : rosterOutsideSink.setNoPlan()); },
			isNoPlan: isNoPlanRoster, NO_PLAN_LABEL: RACE_NO_PLAN_LABEL, NO_PLAN_SHORT: RACE_NO_PLAN_SHORT,
			raceOf: raceOfRoster, lockedFilterOf: function (r) { return raceLockedFilterOf(raceOfRoster(r)); }, resolvedFilterOf: resolvedFilterOf,
			// 「種類」「除外」「枚数」と残りの枠の指定（roster.outsideOptions）。setOptions は項目ごとの置き換え（{ count } / { typeMin } / { exclude } / { pinned }）
			optionsOf: outsideOptionsOf, rawOptionsOf: outsideOptionsRawOf,
			getOptions: function () { return outsideOptionsOf(rosterOutsideSink ? rosterOutsideSink.getRoster() : null); },
			setOptions: function (patch) { return rosterOutsideSink ? rosterOutsideSink.setOptions(patch) : false; },
			filterAxes: function () { return outsideFilterAxes().map(a => a.key); }, EXCLUDE_DEFAULT: JSON.parse(JSON.stringify(OUTSIDE_EXCLUDE_DEFAULT)), excludesSkill: outsideExcludesSkill,
			// 距離ごとの個別除外（userData の recommendExcluded）。keys は区分のキー（距離の軸の値＋none）、keyOf は編成の区分、idsOf は読める id、set は外す／戻す（元に戻すに積む）
			recommendExcluded: { keys: recommendDistKeys, keyOf: recommendDistKeyOf, label: recommendDistLabel, idsOf: recommendExcludedIdsOf, set: setRecommendExcluded, clear: clearRecommendExcluded },
			isRaceConditionSkill: isRaceConditionSkill, raceConditionSkillIds: raceConditionSkillIds,
			// 種類の番号と表示名・友人の種類の番号
			typeNames: function () { return Array.from(outsideTypeNames().entries()); }, FRIEND_TYPE: OUTSIDE_FRIEND_TYPE,
			// ピン止めの計算。solve・solveSync・build は args.pinSkillIds（populationOf は popOpts.pins）でピンを受ける。
			// pinFeasible(prob, K, { pins, deadlineMs }) … 判定だけ（探索とは別）／pinCheck(pinIds, held?, { deadlineMs }) … 押した瞬間の判定（結果のスキル → 持っている問題）／
			// heldProblem() … 表示中の結果の問題（{ prob, K, result }。無ければ null）／setHeld … 持つ問題を置く（検査用。null で空）／
			// setPinJudge(fn) … 判定を差し替える（検査用。setDeadline と同じ形。null で戻す）／PIN_REASONS … 入れ直せなかった理由の値
			pinFeasible: outsidePinFeasible, pinCheck: outsidePinCheck,
			heldProblem: function () { return outsideHeld ? { prob: outsideHeld.prob, K: outsideHeld.K, result: outsideHeld.result } : null; },
			setHeld: outsideSetHeld,
			setPinJudge: function (fn) { outsidePinJudgeOverride = typeof fn === 'function' ? fn : null; },
			PIN_JUDGE_MS: OUTSIDE_PIN_JUDGE_MS, PIN_REASONS: Object.assign({}, OUTSIDE_PIN_REASON)
		},
		loadScenarioEvents: loadScenarioEvents,
		getScenarioEventStatus: function () { return scenarioEventState.status; },
		getPickerHiddenIds: function () { return pickerHiddenIds.slice(); },
		setPickerHiddenIds: function (ids) { pickerHiddenIds = (ids || []).slice(); },
		getPickerOffIds: function () { return pickerOffIds.slice(); },
		setPickerOffIds: function (ids) { pickerOffIds = (ids || []).slice(); },

		// スキル選択モーダル
		openSkillPicker: openSkillPicker,
		openTextSkillPicker: openTextSkillPicker,
		openSkillRowsPicker: openSkillRowsPicker,
		// 緑スキルを追加。Deck 単体ページの比較シート編集が自前の並びから呼ぶ。
		openPassiveSkillPicker: openPassiveSkillPicker,
		openTextSearchPicker: openTextSearchPicker,
		closeSkillPicker: closePicker,
		renderPickerResults: renderPickerResults,

		// レコード
		getRecords: function () { return ensureUserData().records; },
		findRecord: findRecord,
		canCreateRecord: canCreateRecord,
		createRecord: createRecord,
		createRecordFromTemplate: createRecordFromTemplate,
		listRecordSummaries: listRecordSummaries,
		listCandidateSummaries: listCandidateSummaries,
		normalizeCandidateEnabled: normalizeCandidateEnabled,
		countEnabledCandidates: countEnabledCandidates,
		applyStarAssignments: applyStarAssignments,
		isEditedCell: isEditedCell,

		// Undo（契約は「Undo」の節のコメント参照）
		pushUndo: pushUndo,
		groupUndo: groupUndo,
		performUndo: performUndo,
		performUndoOf: performUndoOf,
		hasUndo: hasUndo,
		undoCount: undoCount,
		undoTop: undoTop,
		onUndoChanged: onUndoChanged,
		setUndoScope: setUndoScope,
		getUndoScope: function () { return undoScope; },
		dropUndoScope: dropUndoScope,
		clearUndo: clearUndo,
		snapshot: snapshot,
		probeOf: probeOf
	};
})(window);
