/**
 * uma-skill-deck-styles.js
 * js/uma-skill-deck-core.js が作る部品の見た目の指定（CSS の文字列）だけを持つ。動く処理は置かない。
 *
 * - core より前に読む（読み忘れると core が止まってエラーを出す。読むページの一覧は run-verify.mjs の PAGE_SHARED）。
 * - 画面へ入れるのは core の injectStyles()。部品を初めて作るときに、head の最後へ1回だけ入れる。
 *   .css にして先に読むと、同じ強さの指定の勝ち負け（共通の css・Tailwind・ページの <style> との順）が変わる。
 * - アイコンとマーカーの色の指定は、絵と同じ色の表から作るので core にある（iconStyleLines・factorMarkerStyleLines）。
 */
(function (global) {
	'use strict';

	// このファイルの版。読むページの ?v= と必ず一緒に上げる（test:verify §1 が一致を見る）
	const UMA_SKILL_DECK_STYLES_JS_VERSION = '2027-01-01x';

	// このモジュールが生成するマークアップ専用のクラス。既存ページのクラス名
	// （.list-card / .chip 等）と衝突させないため usd- を接頭辞にする。
	const LINES = [
		// 見た目の値は css/common.css のトークンから取る。ここに色や寸法を直書きすると、
		// Tailwind v4 のパレット（oklch）と微妙にズレた色が並ぶことになる。
		// ボタン・入力欄そのものの形は共通部品（.uma-btn / .uma-icon-btn / .uma-input）に
		// 任せ、ここにはこのモジュールが生成する要素固有の配置だけを残す。
		// 一覧の行（.usd-list-card）とパネルの下地（.usd-panel）の見た目は
		// css/common.css の .uma-list-row / .glass-card が持つ（ここに同じ定義を書かない）。
		// 札・候補・件数の印・選ぶ札・絞り込み中の札は、ページのアクセント（UmaStar では緑）でなく、
		// 操作色の系統（淡い地 --uma-control-soft・線 --uma-control-border・濃い地 --uma-control）にする。緑は「パッシブ」と「用意ができている」だけ
		'.usd-chip { display: inline-flex; align-items: center; gap: var(--uma-sp-1); padding: var(--uma-sp-1) var(--uma-sp-2-5);',
		'  background: var(--uma-control-soft); color: var(--uma-text-heading); border-radius: var(--uma-r-tool);',
		'  font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600; }',
		'.usd-pill { display: inline-flex; align-items: center; gap: var(--uma-sp-1); padding: var(--uma-sp-1) var(--uma-sp-2-5);',
		'  border: 1px solid var(--uma-border); border-radius: var(--uma-r-tool); font-size: var(--uma-fs-xs);',
		'  line-height: var(--uma-lh-xs); cursor: pointer; background: var(--uma-surface); color: var(--uma-text-muted); }',
		'.usd-pill:hover { border-color: var(--uma-border-strong); background: var(--uma-surface-sunken); }',
		'.usd-row { display: flex; align-items: center; gap: var(--uma-sp-2); padding: var(--uma-sp-1-5) var(--uma-sp-3);',
		'  font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); border-bottom: 1px solid var(--uma-surface-muted); cursor: pointer; }',
		'.usd-row:hover { background: var(--uma-surface-sunken); }',
		// 除外中の行。**色で表す**（opacity は使わない）。理由は読めるよう、名前より濃い補助色にする。
		// 狭い幅では理由が名前の下へ折り返す（はみ出さない）。
		'.usd-row--excluded { flex-wrap: wrap; color: var(--uma-text-faint); cursor: default; }',
		'.usd-row--excluded:hover { background: transparent; }',
		'.usd-row--excluded input { cursor: default; }',
		'.usd-row-reason { margin-left: auto; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		// 「緑スキルを追加」の一覧（.usd-passive-list）。チェックボックスはほかの小窓と同じベースカラー。
		// 選べない行は名前に取り消し線（説明の小窓を開く下線は残す）＋行を薄く（地を沈め、文字を面の色へ寄せる・チェックボックスは 45%）。
		// オススメサポ・脚質オススメの一覧には当てない。
		// 「条件で検索」の一覧（.usd-filter-list）も同じ表し方（チェックボックスの色は小窓の指定 [data-usd-mode="filter"] が持つ）
		'.usd-passive-list input[type="checkbox"] { accent-color: var(--uma-control-mark); }',
		'.usd-passive-list .usd-row { padding-top: var(--uma-sp-1); padding-bottom: 3px; }',   // 行の高さは 24px
		'.usd-passive-list .usd-row--excluded, .usd-passive-list .usd-row--excluded:hover, .usd-filter-list .usd-row--excluded, .usd-filter-list .usd-row--excluded:hover { color: color-mix(in srgb, var(--uma-text-faint) 55%, var(--uma-surface)); background: var(--uma-surface-sunken); }',
		'.usd-passive-list .usd-row--excluded .usd-out-namebtn, .usd-filter-list .usd-row--excluded .usd-out-namebtn { text-decoration-line: underline line-through; text-decoration-thickness: 1px; }',
		'.usd-passive-list .usd-row--excluded .usd-row-reason, .usd-filter-list .usd-row--excluded .usd-row-reason { color: color-mix(in srgb, var(--uma-text-subtle) 65%, var(--uma-surface)); }',
		'.usd-passive-list .usd-row--excluded input, .usd-filter-list .usd-row--excluded input { opacity: .45; }',
		// 「条件で検索」・オススメサポの題名の右の、①の絞り込みの値（表示だけ。押せない）
		'.usd-head-filter { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600; color: var(--uma-text-subtle); }',
		'.usd-head-filter[hidden] { display: none; }',
		'.usd-picker-headfilter { margin-left: var(--uma-sp-2); margin-right: auto; }',
		'.usd-truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		// ②への追加の知らせ。自動では消えない。×を押す／次に別の操作（知らせ以外を押す・キー入力）で消える。置き場所はページの知らせ（#toast）の上
		'.usd-addnotice { position: fixed; z-index: 130; display: flex; align-items: center; gap: var(--uma-sp-1); max-width: min(32rem, calc(100vw - 2rem)); box-sizing: border-box; padding: 0 var(--uma-sp-1) 0 var(--uma-sp-4);',
		'  bottom: calc(var(--usd-toast-bottom, calc(var(--uma-fab-edge, 16px) + var(--uma-fab-size, 48px) + var(--uma-sp-4) + env(safe-area-inset-bottom, 0px))) + 4.5rem); right: max(1.25rem, calc(50% - 512px));',
		'  border: 1px solid var(--uma-toast-border); border-radius: var(--uma-r-tool); /* T212-E2（違いの一覧 11）: 知らせは角 3px */ background: var(--uma-toast-bg); color: #ffffff; box-shadow: var(--uma-shadow-2); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 500; }',
		'.usd-addnotice[hidden] { display: none; }',
		'.usd-addnotice-text { min-width: 0; padding: var(--uma-sp-2) 0; overflow-wrap: anywhere; }',
		'.usd-addnotice-x { flex: none; width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: var(--uma-r-tool); background: transparent; color: inherit; cursor: pointer; }',
		'.usd-addnotice-x:hover { background: rgba(255, 255, 255, .14); }',
		'.usd-addnotice-x:focus-visible { outline: 2px solid #ffffff; outline-offset: -2px; }',
		// モーダルの下地
		'.usd-modal { position: fixed; inset: 0; background: rgba(15,23,42,.4); z-index: 80; display: flex; align-items: flex-end; justify-content: center; }',
		'.usd-modal[hidden] { display: none !important; }',
		/* 幅は **42rem（672px）**。PC で絞り込みの軸のタブ（data-usd-rows="1" の「フォルダの見出し風」）を1行に収めるため。
		 * 収めるのに要る幅は 544px で、36rem だと余りが 0。42rem なら**タブ1枚ぶん（74〜77px）より広い余裕**があり、
		 * ラベルが多少伸びても静かに格子へ落ちない。軸を増やすときは測り直す。
		 * 1行に収まっているかは run-smoke が**実際のレイアウトから**見張っている。 */
		'.usd-modal-panel { background: var(--uma-glass-bg); backdrop-filter: var(--uma-glass-blur); width: 100%; max-width: 42rem;',
		'  border-radius: var(--uma-r-xl) var(--uma-r-xl) 0 0; max-height: 85vh; max-height: min(85dvh, calc(100dvh - env(safe-area-inset-top, 0px) - 12px)); display: flex; flex-direction: column; overflow: hidden; }',
		'@media (min-width: 768px) { .usd-modal-panel { border-radius: var(--uma-r-xl); margin-bottom: var(--uma-sp-6); } }',
		// 小窓は角なし・上に 3px の線（操作色）。線は ::before で上に重ねて描き、
		// 箱の大きさ・場所と中身の位置は変えない（箱は backdrop-filter を持つので、もともと中の部品の位置の基準。relative を足しても配置は同じ）
		'.usd-modal-panel { position: relative; border-radius: 0; }',
		'.usd-modal-panel::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; z-index: 6; pointer-events: none; background: var(--uma-control-mark); }',
		'@media (min-width: 768px) { .usd-modal-panel { border-radius: 0; } }',
		// モーダル下部に固定するフッター（追加ボタンと選択数）。パネルの3段目なので
		// スクロール領域と重ならず、一覧の最後の行を隠すこともない。
		// 地は不透明で塗る（opacity は使わない。B節ルール9・F-7）。狭い画面ではパネルの下端が
		// 画面の下端に接するので、iOS のホームバーぶんの余白を env() で足す。
		'.usd-modal-foot { flex-shrink: 0; display: flex; align-items: center; gap: var(--uma-sp-3);',
		'  padding: var(--uma-sp-3) var(--uma-sp-4);',
		'  padding-bottom: max(var(--uma-sp-3), env(safe-area-inset-bottom));',
		'  background: var(--uma-surface); border-top: 1px solid var(--uma-border); }',
		'.usd-modal-foot[hidden] { display: none !important; }',
		'.usd-foot-count { flex-shrink: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs);',
		'  font-weight: 600; color: var(--uma-text-subtle); white-space: nowrap; }',
		'.usd-foot-commit { flex: 1 1 auto; justify-content: center; text-align: center; }',
		'.usd-foot-added { white-space: nowrap; font-weight: 400; }',
		// オススメサポの小窓。スキル選択の小窓の枠（.usd-modal / .usd-modal-panel / .usd-modal-foot / .usd-results / .usd-row）を使い回す。色は既存の変数だけ
		'.usd-out-head { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: var(--uma-sp-2); padding: var(--uma-sp-3) var(--uma-sp-4); border-bottom: 1px solid var(--uma-border); }',
		// オススメサポの見出し: 題名の右に「本育成編成が完了していません」の注記。狭い幅は題名の下に出す
		'.usd-out-headl { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; flex-wrap: wrap; column-gap: var(--uma-sp-3); row-gap: 2px; }',
		'.usd-out-incomplete { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600; color: var(--uma-warn-text); }',
		'.usd-out-incomplete[hidden] { display: none; }',
		'@media (max-width: 480px) { .usd-out-incomplete { flex-basis: 100%; } }',
		// 除外中の見出しの「？」と、このセットのみの札
		'.usd-out-exleft { display: inline-flex; align-items: center; gap: var(--uma-sp-1); min-width: 0; }',
		'.usd-out-exscope { flex: none; font-size: 11px; line-height: 1.2; color: var(--uma-text-subtle); white-space: nowrap; }',
		// 脚質オススメで除外中の行: 名前の右に「除外中」。押せる見た目のまま
		'.usd-sty-row .usd-sty-tag { font-weight: 600; color: var(--uma-text-faint); }',
		// 説明の小窓の「（区分）のオススメから外す／に戻す」
		'.usd-out-title { display: flex; align-items: center; gap: var(--uma-sp-2); margin: 0; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 600; color: var(--uma-text-heading); }',
		'.usd-out-body { overflow: auto; min-height: 0; padding: var(--uma-sp-3) var(--uma-sp-4); }',
		'.usd-out-cardsbar { display: flex; align-items: center; justify-content: space-between; gap: var(--uma-sp-2); margin-bottom: var(--uma-sp-2); }',
		'.usd-out-cardsbar-title { font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-out-seg { display: inline-flex; gap: var(--uma-sp-1); }',
		'.usd-out-segbtn { font: inherit; font-size: 11px; line-height: 1.2; font-weight: 600; height: 28px; padding: 0 var(--uma-sp-3); border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool);',
		'  background: var(--uma-surface); color: var(--uma-text); cursor: pointer; white-space: nowrap; }',
		'.usd-out-segbtn[aria-pressed="true"] { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		// 見出し行の3つのボタンと、選択欄の中のチップの並び。押せないチップは色だけで示す
		'.usd-out-optbtn { display: inline-flex; align-items: center; gap: 2px; padding: 0 var(--uma-sp-2-5); flex: none; }',
		// 「除外：デバフ・持久力回復 ▾」は、入りきらない分を「…」で切る（見出し行は 320px でも1行）。ほかの2つのボタンは縮めない
		'.usd-out-cardsbar-title { flex: none; }',
		'.usd-out-seg { min-width: 0; }',
		'.usd-out-optbtn.usd-out-exbtn2 { flex: 0 1 auto; min-width: 0; }',
		'.usd-out-optlabel { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-out-optcaret { flex: none; }',
		'.usd-out-optcaret { font-size: 9px; }',
		'.usd-out-segbtn:disabled { cursor: not-allowed; color: var(--uma-off); background: var(--uma-off-bg); border-color: var(--uma-off); }',
		'.usd-out-chiprow { display: flex; flex-wrap: wrap; gap: var(--uma-sp-1-5); }',
		// 逃げで5つになるときは、360px でも1行に収まるよう間と余白を詰める
		'.usd-out-chiprow--five { gap: var(--uma-sp-1); }',
		'.usd-out-chiprow--five .usd-out-segbtn { padding: 0 var(--uma-sp-2-5); }',
		// 「種類 ▾」の選択欄: 6行（種類名・−・数・＋）と、右下の「指定 N／5枚」
		'.usd-out-types { display: flex; flex-direction: column; gap: var(--uma-sp-1); }',
		'.usd-out-typerow { display: flex; align-items: center; gap: var(--uma-sp-2); min-height: 36px; }',
		'.usd-out-typename { flex: 1 1 auto; min-width: 0; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 600; color: var(--uma-text-heading); }',
		'.usd-out-stepbtn { flex: none; width: 32px; height: 32px; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-heading);',
		'  font: inherit; font-size: 16px; line-height: 1; font-weight: 700; cursor: pointer; }',
		'.usd-out-stepbtn:hover:not(:disabled) { background: var(--uma-surface-muted); }',
		'.usd-out-stepbtn:disabled { cursor: not-allowed; color: var(--uma-off); background: var(--uma-off-bg); border-color: var(--uma-off); }',
		'.usd-out-typenum { flex: none; min-width: 2em; text-align: center; font-size: var(--uma-fs-sm); font-weight: 700; font-variant-numeric: tabular-nums; color: var(--uma-text-heading); }',
		'.usd-out-typesum { margin: var(--uma-sp-2) 0 0; text-align: right; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-out-infeasible span { display: block; }',
		// 「絞り込み ▾」の選択欄: 上に「？」と「すべて解除」、軸ごとに1行（軸名＋チップ）。中だけスクロール（共有の小窓の本文）
		'.usd-out-cards { display: grid; grid-template-columns: 1fr 1fr; gap: var(--uma-sp-1-5); align-content: start; min-height: 120px; margin-bottom: var(--uma-sp-1-5); }',
		'.usd-out-cards--excl { min-height: 0; margin: 0 0 var(--uma-sp-1-5); }',
		// 結果のカードが無いとき: カードの欄とチェックリストの高さを取らない（空白を出さない）
		'.usd-out-cards--bare { min-height: 0; }',
		'.usd-out-cards--bare:empty { display: none; }',
		'.usd-results.usd-out-list.usd-out-list--bare { height: auto; justify-content: flex-start; }',
		// カードのタイル。面は無彩色（画面のほかの部分と同じ）・外枠は細い線1本。色が出るのは、左の種別アイコン（20px）と右のレアリティバッジ（24px）だけ。
		// 編成に入れ済みのカード（番号の札つき）は、外枠を少し太い無彩色の線にして、オススメの候補（細い線）と区別する。×は見た目を小さく、押せる範囲は44px
		'.usd-card-ico { display: block; flex: none; object-fit: contain; pointer-events: none; -webkit-user-drag: none; user-select: none; }',
		'.usd-card-ico--type { width: 20px; height: 20px; }',
		'.usd-card-ico--rarity { width: 24px; height: 24px; }',
		'.usd-out-card .usd-card-ico--rarity { width: 22px; height: 22px; }',
		'.usd-card-ico--pill { width: 16px; height: 16px; }',
		// 種別アイコンの箱（①のタイルと①の表の列見出しで共通）
		'.usd-card-icobox { position: relative; display: block; flex: none; width: 20px; height: 20px; line-height: 0; }',
		'.usd-card-icobox--head { width: 24px; height: 24px; }',
		'.usd-card-ico--type.usd-card-ico--head { width: 24px; height: 24px; }',
		// ①の6枚のカード: ②のオススメサポのタイルと同じ部品（.usd-out-card。編成のカードは2px の縁）。空きの枠は破線の「サポカを選ぶ」
		'.usd-out-card.usd-roster-tile--empty { border: 1px dashed var(--uma-border-strong); padding: 3px 6px; color: var(--uma-text-muted); }',
		'.usd-out-card.usd-roster-tile--empty .usd-out-card-name { font-weight: 500; color: var(--uma-text-subtle); }',
		'.usd-roster-tile .usd-out-card-main { min-height: 36px; }',
		// 2列表示（390px 以下）の①のタイルは低くする: 名前 11px・二つ名 9px・上下の余白 1px・左右 5px・行間 3px・縁（2px）と種別アイコン（20px）はそのまま。
		// ×は見た目の幅を 14px 分にして、押せる範囲は 44px のまま（タイルの高さの中央に重ねる）
		'@media (max-width: 639px) {',
		'  .usd-roster-sub .usd-roster-slots { row-gap: 3px; }',
		'  .usd-out-card.usd-roster-tile { min-height: 30px; padding: 1px 5px; }',
		'  .usd-out-card.usd-roster-tile.usd-roster-tile--empty { padding: 1px 5px; }',
		'  .usd-roster-tile .usd-out-card-main { min-height: 0; }',
		'  .usd-roster-tile .usd-out-card-name { font-size: 11px; }',
		'  .usd-roster-tile .usd-out-card-nick { font-size: 9px; }',
		'  .usd-roster-tile .usd-out-card-sub--x { padding-right: 14px; }',
		'  .usd-roster-tile .usd-out-card-x { top: 50%; bottom: auto; transform: translateY(-50%); align-items: center; padding: 0 5px 0 0; }',
		'}',
		'.usd-out-card { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-items: center; column-gap: var(--uma-sp-1-5); min-width: 0; min-height: 44px; box-sizing: border-box;',
		'  padding: 3px 6px; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-out-card--pinned { border-width: 2px; border-color: var(--uma-text-heading); padding: 2px 5px; }',
		'.usd-out-card-lead { display: flex; align-items: center; justify-content: center; width: 20px; }',
		'.usd-out-card-names { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }',
		'.usd-out-card-side { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; }',
		'.usd-out-card-sub { display: flex; align-items: center; gap: 2px; }',
		'.usd-out-card-sub--x { padding-right: 15px; }',
		'.usd-out-card-sub--t { padding-right: 28px; }',
		'.usd-out-card-x { position: absolute; right: 0; bottom: 0; width: 44px; height: 44px; padding: 0 5px 5px 0; display: flex; align-items: flex-end; justify-content: flex-end; min-height: 44px; text-decoration: none; }',
		'.usd-out-card-xg { font-size: 15px; line-height: 1; color: var(--uma-text-subtle); }',
		'.usd-out-card-xt { font-size: 11px; line-height: 1; color: var(--uma-text-subtle); text-decoration: underline; }',
		'.usd-out-card-x:hover .usd-out-card-xg, .usd-out-card-x:hover .usd-out-card-xt { color: var(--uma-text-heading); }',
		// オススメのカードと残りの枠に指定したカードのタイル。SSR の札を左の種別アイコンの下へ（16px）・右の上の段に「＋X種」（右上の × の左）・
		// 下の段に小さい字の「対象Y種」。× は右上（押せる範囲 44 × 44 のまま）。右の列が低くなるぶん、タイルの高さはほかのタイルと同じ 44.2px にそろえる（名前の押せる部分を低くしない）
		'.usd-out-card--t2 { min-height: 44.2px; }',
		'.usd-out-card--t2 .usd-out-card-lead { flex-direction: column; justify-content: center; gap: 0; align-self: stretch; }',
		'.usd-out-card--t2 .usd-out-card-lead > .usd-card-ico--rarity { width: 16px; height: 16px; }',
		'.usd-out-card--t2 .usd-out-card-x { top: 0; bottom: auto; align-items: flex-start; padding: 5px 5px 0 0; }',
		'.usd-out-card--t2 .usd-out-card-sub--x { padding-right: 17px; }',
		'.usd-out-card-target { font-size: 9px; line-height: 1.2; color: var(--uma-text-subtle); white-space: nowrap; }',
		// 残りの枠: 「N サポカを選ぶ」は①の空きのカード枠と同じ見た目（破線・薄い文字・番号の札）。指定したカードは番号の札を先頭に付ける
		'.usd-out-slot { display: flex; align-items: center; gap: var(--uma-sp-1-5); min-width: 0; min-height: 44px; box-sizing: border-box; padding: 0 var(--uma-sp-1-5);',
		'  border: 1px dashed var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-muted); font: inherit; font-size: var(--uma-fs-sm); line-height: 1.2; font-weight: 600; text-align: left; cursor: pointer; }',
		'.usd-out-slot:hover { background: var(--uma-surface-muted); color: var(--uma-text-heading); }',
		'.usd-out-slot:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-out-slot .usd-roster-legend-no, .usd-out-card-slot { font-size: var(--uma-fs-xs); line-height: 18px; background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-out-slot-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-out-card-slot { align-self: center; margin-right: 2px; }',
		// 入口のボタン「オススメサポ」「脚質オススメ」: ①の表の固有スキルの行（.usd-roster-grow--unique）と同じ淡いグラデーション・同じ縁の色に、黒い文字。
		// この見た目は変更禁止の基準。2つのボタンの違いはアイコンと文字だけ。変数（--usd-skill-unique-*）は①の行と同じもの（:root に置いた）。
		// 黒は --usd-rarity-ssr-text（淡い3色の上で 4.5 以上。ダークでは同じ名前を差し替える）
		'.uma-btn.usd-outside-entry { border-radius: var(--uma-r-tool); background: linear-gradient(90deg, var(--usd-skill-unique-from), var(--usd-skill-unique-mid), var(--usd-skill-unique-to)); color: var(--usd-rarity-ssr-text); border-color: var(--usd-skill-unique-edge); box-shadow: var(--uma-shadow-1); }',
		'.uma-btn.usd-outside-entry:hover:not(:disabled) { filter: brightness(0.97); }',
		// 脚質オススメの小窓。器はオススメサポと同じ（.usd-modal / .usd-modal-panel / .usd-out-head / .usd-out-body / .usd-modal-foot）。上に固定＝.usd-sty-top、リストだけ縦に送る、下に固定＝.usd-modal-foot
		'.usd-sty-top { flex-shrink: 0; display: flex; flex-direction: column; gap: var(--uma-sp-1-5); padding: var(--uma-sp-2) var(--uma-sp-4); border-bottom: 1px solid var(--uma-border); }',
		'.usd-sty-pick { display: flex; align-items: center; flex-wrap: wrap; gap: var(--uma-sp-2); min-width: 0; }',
		'.usd-sty-racebtn { flex: 1 1 150px; min-width: 0; max-width: 280px; height: 32px; justify-content: space-between; }',
		'.usd-sty-styles { flex: none; }',
		'.usd-sty-stylebtn { height: 32px; padding: 0 var(--uma-sp-2-5); }',
		'.usd-sty-sync { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-sty-body { flex: 1 1 auto; padding-top: var(--uma-sp-2); }',
		'.usd-sty-sec + .usd-sty-sec { margin-top: var(--uma-sp-3); }',
		'.usd-sty-sech { margin: 0 0 var(--uma-sp-1); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-sty-secnote { margin: 0; padding: var(--uma-sp-1) 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		// 390px 以上は2列（長い名前は折り返す）、360px 以下は1列
		'.usd-sty-grid { display: grid; grid-template-columns: minmax(0, 1fr); column-gap: var(--uma-sp-3); }',
		'@media (min-width: 390px) { .usd-sty-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }',
		'.usd-sty-row { display: flex; align-items: center; gap: var(--uma-sp-1); min-width: 0; min-height: 44px; border-bottom: 1px solid var(--uma-surface-muted); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); }',
		'.usd-sty-check { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-left: calc(var(--uma-sp-3) * -1); cursor: pointer; }',
		'.usd-sty-check input { width: 18px; height: 18px; margin: 0; }',
		'.usd-sty-row .usd-sty-name { flex: 1 1 auto; min-width: 0; text-align: left; overflow-wrap: anywhere; font-weight: 400; font-size: inherit; line-height: inherit; }',
		'.usd-sty-pt { flex: none; margin-left: auto; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-variant-numeric: tabular-nums; color: var(--uma-text-subtle); white-space: nowrap; }',
		'.usd-sty-row--gray .usd-sty-name, .usd-sty-row--gray .usd-sty-pt { color: var(--uma-text-faint); }',
		':root { --usd-rarity-ssr-text: #000000; --usd-rarity-ssr-1: #e5384f; --usd-rarity-ssr-2: #f08a1c; --usd-rarity-ssr-3: #7cb518; --usd-rarity-ssr-4: #1d8fe0; --usd-rarity-ssr-5: #8b5cf6; --usd-rarity-sr-1: #e3b23c; --usd-rarity-sr-2: #b8860b;',
		// 固有スキルの行の色。①の表と、入口の「オススメサポ」のボタンが同じ変数を読むので :root に置く
		'  --usd-skill-unique-from: #e3f6e6; --usd-skill-unique-mid: #dff1fb; --usd-skill-unique-to: #fbe3f1; --usd-skill-unique-edge: #f0a8d0; }',
		// 「既定と違う選択」の点の色。列見出しのバッジの角と小窓の行で共通。ライト・ダークとも同じ値（どの地でも同じに見せる）。
		// 塗り＝琥珀、縁＝ほぼ黒。地に対し、塗りか縁のどちらかが 3:1 以上（地は暗い育成ウマ娘の列・淡いカードの列・濃いダークの列・「！」の赤など。検査が実測する）。赤系は「！」と混ざるので使わない
		':root { --usd-dot-fill: #fbbf24; --usd-dot-ring: #14110d; }',
		':root[data-theme="dark"] { --usd-dot-fill: #fbbf24; --usd-dot-ring: #14110d; }',
		// 進化スキルの色（ゲームの進化先の画面の色が基）。①の表の進化した行・進化の選択画面・リセットの赤いボタンが使う
		'  :root { --evo-from: #fff0f5; --evo-mid: #ffd3e9; --evo-to: #ffb8e0; --evo-edge-on: #e8509c; --evo-edge: #f06aae; --evo-text: #4a1d0c; --evo-btn-bg: #fff0f5;',
		'  --evo-base-from: #fffbe0; --evo-base-mid: #ffe58f; --evo-base-to: #ffd04d; --evo-base-edge: #c99a1c; --evo-base-text: #4a2a12;',
		'  --evo-none-bg: #ffffff; --evo-none-edge: #cfcfcf; --evo-none-text: #4a2a12; --evo-arrow: #5f9a10; --evo-warn: #b3261e;',
		'  --evo-sheet-bg: #ffffff; --evo-sheet-text: #2a2a2a; --evo-sheet-edge: #cfcfcf; --evo-group-bg: #f6f6f4;',
		'  --evo-off-bg: #ececea; --evo-off-bar: #8a8a88; --evo-off-text: #2a2a2a;',
		'  --evo-danger-edge: #b3261e; --evo-danger-bg: #fff3f1; --evo-danger-text: #7a1812; }',
		':root[data-theme="dark"] { --evo-from: #3d1830; --evo-mid: #5a2145; --evo-to: #7a2b5e; --evo-edge-on: #ff8ac6; --evo-edge: #b8618f; --evo-text: #ffe9f2; --evo-btn-bg: #4a1f3a;',
		'  --evo-base-from: #3a3212; --evo-base-mid: #554716; --evo-base-to: #6e5a14; --evo-base-edge: #ffd35b; --evo-base-text: #f3e8d0;',
		'  --evo-none-bg: #2f2e34; --evo-none-edge: #4a4950; --evo-none-text: #e8e0d6; --evo-arrow: #a2df32; --evo-warn: #ff9a8f;',
		'  --evo-sheet-bg: #26252a; --evo-sheet-text: #f0eae0; --evo-sheet-edge: #4a4950; --evo-group-bg: #1b1a1f;',
		'  --evo-off-bg: #34333a; --evo-off-bar: #8d8c94; --evo-off-text: #f0eae0;',
		'  --evo-danger-edge: #ff9a8f; --evo-danger-bg: #4a2220; --evo-danger-text: #ffd9d4; }',
		// ダーク: 固有スキルの行とオススメサポのボタンの地は、同じ3色の色相のまま暗い面へ。上に載る文字は明るく
		':root[data-theme="dark"] { --usd-rarity-ssr-text: #f1f5f9; --usd-skill-unique-from: #163423; --usd-skill-unique-mid: #142f45; --usd-skill-unique-to: #3a1a32; --usd-skill-unique-edge: #a8457a; }',
		// 名前の部分（押すとカードの情報）。二つ名は 11px で先に省略し、次に名前（14px）を省略する
		'.usd-out-card-main { min-width: 0; display: flex; align-items: center; gap: 3px; height: 100%; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }',
		'.usd-out-card-main:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-out-card-nick { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; line-height: 1.2; font-weight: 400; color: var(--uma-text-subtle); }',
		'.usd-out-card-name { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 1.25; font-weight: 600; }',
		'.usd-out-card-gain { flex: none; white-space: nowrap; font-size: 11px; line-height: 1.2; font-variant-numeric: tabular-nums; color: var(--uma-text-subtle); }',
		'.usd-out-card-btn { flex: none; font: inherit; font-size: var(--uma-fs-xs); line-height: 1; min-height: 28px; padding: 0 var(--uma-sp-1); border: 0; background: transparent; color: inherit; text-decoration: underline; cursor: pointer; white-space: nowrap; }',
		'.usd-out-card-btn:hover { filter: brightness(.8); }',
		// 除外したスキルの行は 24px。行の中の「戻す」は高さ 23px にし、押せる範囲は見えない広がりで上下 2px ずつ残す
		'.usd-out-exskill > .usd-out-card-btn { position: relative; min-height: 23px; }',
		'.usd-out-exskill > .usd-out-card-btn::after { content: ""; position: absolute; inset: -2px -2px; }',
		'.usd-out-exhead { display: flex; align-items: center; justify-content: space-between; gap: var(--uma-sp-2); }',
		'.usd-out-restore-all { color: var(--uma-text-subtle); }',
		'.usd-out-exlist { max-height: 132px; overflow-y: auto; margin-top: var(--uma-sp-1-5); }',
		'.usd-out-exskill { display: flex; align-items: center; gap: var(--uma-sp-2); min-height: 24px; padding: 0 var(--uma-sp-1) 0 var(--uma-sp-2); border-bottom: 1px solid var(--uma-surface-muted); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); }',
		'.usd-out-exskill-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		// 名前のボタン（説明の小窓）。長い名前は「…」で切る
		'.usd-out-exskill-namebtn { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-out-exskill-namebtn::after { inset: -4px -3px; }',
		'.usd-out-recalc { flex: none; padding: var(--uma-sp-1-5) var(--uma-sp-2-5); gap: var(--uma-sp-1); font-size: var(--uma-fs-xs); }',
		'.usd-out-excl { margin-bottom: var(--uma-sp-2); }',
		// 「除外中」の左の、ピン止めするスキルを探すアイコン（虫眼鏡＋ピン）。行のピンのボタン（.usd-out-pin）と同じ部品・押せる範囲 44 × 44。
		// アイコンを丸い枠で囲む（枠は「種類 ▾」などのピルと同じ線と地のトークン・大きさはピルの高さと同じ 28px・中の絵は 20px）。
		// 除外が1件も無いときは、同じ位置にアイコンだけの行（高さは除外中の行と同じ 28px）
		'.usd-out-pin.usd-out-pinsearch { width: 28px; height: 28px; flex: none; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); }',
		'.usd-out-pinsearch-ico { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }',
		'.usd-out-excl--none .usd-out-exhead { min-height: 28px; }',
		// 見出しの？の小窓の2つの項目（[オススメロジック]・[除外中]）の入れ物。中の p を小窓の本文の flex の子にして、項目の間の余白を本文の gap に任せる
		'.usd-out-help { display: contents; }',
		'.usd-out-note { margin: 0; padding: var(--uma-sp-3); font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-results.usd-out-list { height: 244px; }',
		'.usd-out-row { min-width: 0; }',
		'.usd-out-name { flex: 1 1 auto; min-width: 0; }',
		// スキル名（押すとスキルの詳細。①の表のスキル名と同じ下線）。行の高さは変えない
		'.usd-out-row .usd-out-namebtn { min-height: 0; text-align: left; font-weight: 400; font-size: inherit; line-height: inherit; }',
		'.usd-row--excluded .usd-out-namebtn { color: inherit; cursor: pointer; }',
		// 「条件で検索」の行のスキル名。オススメサポの行の名前と同じ（行の高さは変えない）
		'.usd-pick-row .usd-out-namebtn { min-height: 0; text-align: left; font-weight: 400; font-size: inherit; line-height: inherit; }',
		'.usd-out-pt { flex: none; margin-left: auto; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-variant-numeric: tabular-nums; color: var(--uma-text-subtle); white-space: nowrap; }',
		// ピン止めのボタン（チェックボックスの右）。見た目は 20×16px（行の中身の高さ）・押せる範囲は 44px（::before。行の高さは変えない）。色は無彩色（ベースの文字色と選択の印の色だけ）。
		// 未＝細い線のピンを斜め45度／済＝塗りのピンをまっすぐ。追加済みの行は同じ幅の空き（usd-out-pin-sp）。済の行は名前を太字（行の地の色は付けない）
		'.usd-out-pin, .usd-out-pin-sp { flex: none; width: 20px; height: 16px; }',
		'.usd-out-pin { position: relative; display: inline-flex; align-items: center; justify-content: center; padding: 0; margin: 0; border: 0; border-radius: var(--uma-r-tool); background: transparent; color: var(--uma-text-subtle); cursor: pointer; }',
		'.usd-out-pin::before { content: ""; position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; transform: translate(-50%, -50%); }',
		'.usd-out-pin:hover { color: var(--uma-text-heading); }',
		'.usd-out-pin-ico { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; transform: rotate(45deg); }',
		'.usd-out-pin[aria-pressed="true"] { color: var(--uma-control-mark); }',
		'.usd-out-pin[aria-pressed="true"] .usd-out-pin-ico { fill: currentColor; transform: none; }',
		'.usd-out-row--pinned .usd-out-namebtn { font-weight: 700; }',
		'.usd-out-row[data-usd-pin-reason] { cursor: default; }',
		'.usd-out-row[data-usd-pin-reason] input { cursor: default; }',
		'.usd-out-foot { flex-direction: column; align-items: stretch; gap: var(--uma-sp-1); }',
		'.usd-out-foot[data-state="busy"] { visibility: hidden; }',
		'.usd-out-partial, .usd-out-total { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); }',
		'.usd-out-partial { color: var(--uma-warn-text); font-weight: 600; }',
		'.usd-out-total { font-weight: 700; color: var(--uma-text-heading); }',
		// 1行目は種数（左）と Pt（右）。折り返さない（狭い幅では種数の側を「…」で切る）
		'.usd-out-total { display: flex; align-items: baseline; gap: var(--uma-sp-2); white-space: nowrap; font-variant-numeric: tabular-nums; }',
		'.usd-out-total-kinds { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }',
		'.usd-out-total-pt { flex: none; margin-left: auto; }',
		'.usd-out-selrow { display: flex; align-items: center; justify-content: flex-end; gap: var(--uma-sp-3); }',
		'.usd-out-add { flex: none; min-width: 88px; }',
		// 一括貼り付けの照合結果
		'.usd-paste-summary { display: flex; flex-wrap: wrap; gap: var(--uma-sp-2); align-items: center; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); margin-bottom: var(--uma-sp-1-5); }',
		'.usd-paste-ok { color: var(--uma-success); font-weight: 600; }',
		'.usd-paste-muted { color: var(--uma-text-faint); }',
		'.usd-paste-warn { color: var(--uma-warn-text); font-weight: 600; }',
		'.usd-paste-err { color: var(--uma-danger-text); font-weight: 600; }',
		'.usd-paste-label { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); margin: var(--uma-sp-2) 0 var(--uma-sp-1); }',
		'.usd-paste-row { border: 1px solid var(--uma-border); border-radius: var(--uma-r-tool); background: var(--uma-surface);',
		'  padding: var(--uma-sp-1-5) var(--uma-sp-2); margin-bottom: var(--uma-sp-1); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); }',
		'.usd-paste-approx { border-color: var(--uma-warn-border); background: var(--uma-warn-bg); }',
		'.usd-paste-error { border-color: var(--uma-danger-border); background: var(--uma-danger-bg); }',
		'.usd-paste-raw { font-family: var(--uma-font-mono); color: var(--uma-text-heading); word-break: break-all; }',
		'.usd-paste-arrow { color: var(--uma-text-faint); margin: 0 var(--uma-sp-1-5); }',
		'.usd-paste-picked { font: inherit; font-weight: 600; color: var(--uma-text-heading); background: transparent; border: 0; padding: 0; cursor: pointer; text-align: left;',
		'  text-decoration: underline; text-decoration-color: var(--uma-border-strong); text-underline-offset: 2px; }',
		'.usd-paste-head { display: flex; align-items: center; justify-content: space-between; gap: var(--uma-sp-2); }',
		'.usd-paste-cands { display: flex; flex-wrap: wrap; gap: var(--uma-sp-1); align-items: center; margin-top: var(--uma-sp-1); }',
		'.usd-paste-hint { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-faint); }',
		// 画像から読み取る（ocr モード）の要約。文が複数行になるので改行をそのまま出す
		'.usd-ocr-summary { font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); color: var(--uma-text-subtle); white-space: pre-line; }',
		/* 報告の中のボタンは**意味ごとに見た目を分ける**。混ぜると、取り返しの付きやすさが違うものを同じ形で並べることになる。
		.usd-paste-cand  … **押すとその場で確定する**。アクセント色・**角丸いっぱいの丸い形**
		.usd-paste-panel … **押すと何かが開く**（入力欄・画像）。無彩色・**四角い形**
		.usd-paste-skip  … **押すとその行を畳む／控えめな導線**。下線付きの淡い文字
		.uma-btn--secondary … **押すと戻る**。共通部品の二次ボタン（枠と影のある普通のボタン）
		新しいボタンを足すときは、この4つのどれかに必ず当てはめる。
		「戻る」を .usd-paste-skip で出すと**押せる要素に見えない**ので、別枠として扱う。 */
		'.usd-paste-cand { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); padding: var(--uma-sp-0-5) var(--uma-sp-2);',
		'  border-radius: var(--uma-r-tool); border: 1px solid var(--uma-control-border); background: var(--uma-control-soft);',
		'  color: var(--uma-text-heading); cursor: pointer; }',
		'.usd-paste-cand:hover { background: var(--uma-control-border); }',
		'.usd-paste-skip { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-faint);',
		'  text-decoration: underline; cursor: pointer; background: none; border: none; padding: 0; }',
		'.usd-paste-skip:hover { color: var(--uma-text-subtle); }',
		// 行の右肩のボタンの並び（「画像を見る」＋「取り消す」／「無視する」）
		'.usd-paste-acts { display: flex; align-items: center; gap: var(--uma-sp-2); flex-shrink: 0; }',
		// 「押すと開く」側は**四角い形**にして、丸い候補チップと一目で分かるようにする
		'.usd-paste-panel { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); padding: var(--uma-sp-0-5) var(--uma-sp-2);',
		'  border-radius: var(--uma-r-tool); border: 1px solid var(--uma-border); background: var(--uma-surface);',
		'  color: var(--uma-text-subtle); cursor: pointer; white-space: nowrap; }',
		'.usd-paste-panel:hover { color: var(--uma-text-heading); border-color: var(--uma-text-faint); }',
		'.usd-paste-scroll { max-height: 240px; overflow: auto; }',

		/* 「名前を入れて探す」のサブ画面。報告と入れ替えで出す。
		   候補一覧だけが伸び縮みするので、スマホでキーボードが出ても入力欄が押し出されない。 */
		'.usd-name-head { margin-bottom: var(--uma-sp-3); }',
		// スマホで押しやすい大きさを確保する（共通部品の padding だけだと指には小さい）
		'.usd-name-back { min-height: 40px; padding-left: var(--uma-sp-3); padding-right: var(--uma-sp-4); }',
		'.usd-name-read { margin-bottom: var(--uma-sp-2); font-family: var(--uma-font-mono); word-break: break-all; }',
		// 画像は高さを抑える。抑えないと、縦に長い切り出しが来たときスマホで入力欄が画面の外へ押し出される
		'.usd-name-img { display: block; width: 100%; height: auto; max-height: 22vh; max-height: 22dvh; object-fit: contain;',
		'  margin-bottom: var(--uma-sp-3);',
		'  border: 1px solid var(--uma-border); border-radius: var(--uma-r-tool); background: var(--uma-surface); }',
		'.usd-name-img[data-usd-act] { cursor: zoom-in; }',
		'.usd-name-label { display: block; margin-bottom: var(--uma-sp-1-5);',
		'  font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-name-results { margin-top: var(--uma-sp-3); }',
		// 候補一覧も画面の高さに合わせる。キーボードが出て縦が狭いときに、一覧だけが伸びて
		// 入力欄を押し出さないようにする（入力欄の下に必ず数件は見えている状態を保つ）
		'.usd-name-list { display: flex; flex-direction: column; gap: var(--uma-sp-1);',
		'  max-height: min(240px, 40vh); max-height: min(240px, 40dvh); overflow: auto; }',
		// 候補は「押すと確定する」もの。行の候補チップ（.usd-paste-cand）と同じアクセント色の系統にそろえる
		'.usd-name-hit { display: flex; align-items: center; justify-content: space-between; gap: var(--uma-sp-2);',
		'  text-align: left; padding: var(--uma-sp-2) var(--uma-sp-3); border-radius: var(--uma-r-tool);',
		'  border: 1px solid var(--uma-control-border); background: var(--uma-control-soft);',
		'  color: var(--uma-text-heading); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); cursor: pointer; }',
		'.usd-name-hit:hover { background: var(--uma-control-border); }',
		// サポートカードの候補（無彩色の面）。左に種別アイコン・右にレアリティバッジ（色が出るのはこの2つだけ）
		'.usd-name-hit--card { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-items: center; column-gap: var(--uma-sp-2); border-color: var(--uma-border-strong); background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-name-hit--card:hover { background: var(--uma-surface-muted); }',
		'.usd-name-hit-lead { display: flex; align-items: center; justify-content: center; width: 20px; }',
		'.usd-name-hit--card > .usd-name-hit-label:first-child { grid-column: 2; }',
		'.usd-name-hit-label, .usd-name-hit-main { min-width: 0; overflow-wrap: anywhere; }',
		'.usd-name-hit-main { display: flex; flex-direction: column; gap: 1px; }',
		// 実装前の印（「12/28〜」）。名前の横に置き、行の高さを変えない
		'.usd-name-hit-label--soon { display: flex; align-items: center; gap: var(--uma-sp-1-5); }',
		'.usd-name-hit-name { min-width: 0; white-space: nowrap; }',
		'.usd-name-hit-name--wrap { white-space: normal; overflow-wrap: anywhere; }',
		'.usd-name-soon { flex: none; white-space: nowrap; box-sizing: border-box; height: 16px; padding: 0 5px; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-full);',
		'  font-size: 10px; line-height: 14px; font-weight: 700; color: var(--uma-text-heading); }',
		// 育成ウマ娘の候補。種類が無いので色では分けられない。★取り表の列と
		// 同じ薄い灰（--uma-table-col-alt）と白を交互にして、行の切れ目だけが分かるようにする。
		'.usd-name-hit--plain { border-color: var(--uma-border); background: var(--uma-surface); color: var(--uma-text); }',
		'.usd-name-hit--plain.usd-name-hit--row-alt { background: var(--uma-table-col-alt); }',
		'.usd-name-hit--plain:hover { background: var(--uma-surface-muted); }',
		// 追加済みは一覧から消さずに出して、選べない見た目にする
		'.usd-name-hit--added { border-color: var(--uma-border); background: var(--uma-surface-sunken);',
		'  color: var(--uma-text-faint); cursor: default; }',
		'.usd-name-hit--added:hover { background: var(--uma-surface-sunken); }',
		'.usd-name-added { flex-shrink: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); }',
		// 名前を入れて探すの候補（スキル）は、1件ずつの箱にせず、テキストで検索と同じ線で区切った 24px の行にする。
		// カードを選ぶ小窓の候補（--card・--plain）には当てない
		'.usd-name-list:has(> .usd-name-hit:not(.usd-name-hit--card):not(.usd-name-hit--plain)) { gap: 0; border: 1px solid var(--uma-border-strong); background: var(--uma-surface); }',
		'.usd-name-list > .usd-name-hit:not(.usd-name-hit--card):not(.usd-name-hit--plain) { min-height: 24px; padding: 3px var(--uma-sp-3) 4px; border: 0; border-bottom: 1px solid var(--uma-surface-muted); border-radius: 0; background: transparent; color: var(--uma-text); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); }',
		'.usd-name-list > .usd-name-hit:not(.usd-name-hit--card):not(.usd-name-hit--plain):last-child { border-bottom: 0; }',
		'.usd-name-list > .usd-name-hit:not(.usd-name-hit--card):not(.usd-name-hit--plain):hover { background: var(--uma-control-soft); }',
		'.usd-name-list > .usd-name-hit:not(.usd-name-hit--card):not(.usd-name-hit--plain).usd-name-hit--added, .usd-name-list > .usd-name-hit:not(.usd-name-hit--card):not(.usd-name-hit--plain).usd-name-hit--added:hover { background: transparent; color: var(--uma-text-faint); }',
		// ①の小窓の数字（上＝合計、下＝差分か理由）。右端は数字でそろえ、閉じかっこだけを外の 1em の列に出す
		'.usd-pick-bar { display: flex; justify-content: flex-end; margin: 0 0 var(--uma-sp-1); }',
		'.usd-pick-sort { display: inline-flex; align-items: center; gap: var(--uma-sp-1); padding: 3px var(--uma-sp-2); border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-heading); font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 700; cursor: pointer; white-space: nowrap; }',
		'.usd-pick-sort[aria-pressed="true"] { padding: 2px calc(var(--uma-sp-2) - 1px); border: 2px solid var(--uma-text-heading); }',
		'.usd-name-list--num > .usd-name-hit { padding-top: 3px; padding-bottom: 3px; min-height: 38px; }',
		'.usd-name-list--num > .usd-name-hit--plain { justify-content: space-between; }',
		'.usd-name-list--num .usd-name-hit-label { display: flex; flex-direction: column; flex: 1; text-align: left; line-height: 1.3; }',
		'.usd-name-list--num .usd-name-hit-label--soon { flex-direction: row; align-items: center; }',
		'.usd-name-list--num .usd-name-hit-label--soon > .usd-name-hit-name { display: flex; flex-direction: column; white-space: normal; }',
		'.usd-pick-title { font-size: 11px; font-weight: 500; color: var(--uma-text-muted); }',
		'.usd-pick-num { display: grid; grid-template-columns: max-content 1em; justify-items: end; flex: none; line-height: 1.3; font-variant-numeric: tabular-nums; white-space: nowrap; }',
		'.usd-pick-num > b { grid-column: 1; font-weight: 700; }',
		'.usd-pick-num > small { grid-column: 1; font-size: 11px; color: var(--uma-text-muted); }',
		'.usd-pick-num > i { grid-column: 2; justify-self: start; align-self: end; font-style: normal; font-size: 11px; color: var(--uma-text-muted); }',
		'.usd-name-none { margin-bottom: var(--uma-sp-2); }',

		/* ------------------------------------------------------------
		 * 8軸フィルターのタブ（見出しタブ＋共通パネル1枚）
		 *
		 * 軸をいくつ増やしても縦の高さが変わらないよう、縦に並べずタブにしている。
		 *
		 * 幅に応じて見た目を2通りに切り替える（どちらの幅でも8軸すべてが見えていて、
		 * 端へスクロールする操作は要らない、という状態を保つため）。
		 *   data-usd-rows="1"     … 1行に収まるとき。フォルダの見出し風（選択中がパネルと地続き）
		 *   data-usd-rows="multi" … 収まらないとき。角丸ボタンの格子（4列×2段など）へ切り替える
		 * 段が増えるとフォルダの切り欠きは上段で意味をなさないので、見た目ごと替えている。
		 * どちらにするかはCSSのブレークポイントではなくJSの実測で決める（F-28）。
		 * ------------------------------------------------------------ */
		'.usd-axis-tabs { --usd-tab-lift: 5px; --usd-opt-row: 32px; margin-bottom: var(--uma-sp-3); }',
		'.usd-tablist { display: flex; min-width: 0; }',
		// タブ本体。共通の見た目だけをここに置き、形は段数ごとの指定で上書きする
		'.usd-tab { display: flex; flex-direction: column; align-items: center; justify-content: center;',
		'  position: relative; padding: var(--uma-sp-1-5) var(--uma-sp-3); font: inherit;',
		'  font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); white-space: nowrap;',
		'  color: var(--uma-text-subtle); background: var(--uma-surface-muted);',
		'  border: 1px solid var(--uma-border); cursor: pointer;',
		'  transition: background-color var(--uma-transition), color var(--uma-transition); }',
		'.usd-tab:hover { background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-tab:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -3px; }',
		'.usd-tab-main { font-weight: 600; }',
		'.usd-tab[aria-selected="true"] { color: var(--uma-text); background: var(--uma-surface); }',
		'.usd-tab[aria-selected="true"] .usd-tab-main { font-weight: 700; color: var(--uma-control-mark); }',

		/* --- 1行に収まるとき：フォルダの見出し風 --- */
		// パネル上端の線はタブバー全体で引く。選択中タブがこの線を塗り潰して「つながって」見える
		'.usd-tabbar[data-usd-rows="1"] { display: flex; align-items: flex-end;',
		'  background: var(--uma-surface-sunken); border-radius: var(--uma-r-tool) var(--uma-r-tool) 0 0;',
		'  box-shadow: inset 0 -1px 0 var(--uma-border); }',
		// flex: 1 1 auto が無いと、タブの列がタブバーの幅いっぱいに伸びず右側が空く
		'[data-usd-rows="1"] .usd-tablist { flex: 1 1 auto; align-items: flex-end; gap: var(--uma-sp-1); padding: 0 var(--uma-sp-1-5); }',
		// flex: 1 0 0 で8枚を同じ幅に伸ばす。min-width で文字幅より縮まないようにし、
		// 縮めきれない＝1行に入らないことをJS側が scrollWidth で検出できるようにしてある
		'[data-usd-rows="1"] .usd-tab { flex: 1 0 0; min-width: max-content; min-height: 3.1rem;',
		'  margin-top: var(--usd-tab-lift); border-radius: var(--uma-r-tool) var(--uma-r-tool) 0 0; }',
		// 選択中：一段持ち上がり、上端に黒い帯（操作の色）、下の線を消してパネルと地続きにする
		'[data-usd-rows="1"] .usd-tab[aria-selected="true"] { margin-top: 0;',
		'  min-height: calc(3.1rem + var(--usd-tab-lift)); border-bottom-color: var(--uma-surface);',
		'  box-shadow: inset 0 3px 0 var(--uma-control-mark); z-index: 1; }',
		'[data-usd-rows="1"] .usd-tabpanels { border-top: 0; border-radius: 0 0 var(--uma-r-tool) var(--uma-r-tool); }',

		/* --- 収まらないとき：角丸ボタンの格子（狭い画面。4列×2段など） --- */
		'.usd-tabbar[data-usd-rows="multi"] { background: var(--uma-surface-sunken);',
		'  border: 1px solid var(--uma-border); border-bottom: 0;',
		'  border-radius: var(--uma-r-tool) var(--uma-r-tool) 0 0; padding: var(--uma-sp-1-5); }',
		// auto-fit なので、幅に入るだけの列数へ自動で割れる（375pxなら4列×2段）
		'[data-usd-rows="multi"] .usd-tablist { display: grid; gap: var(--uma-sp-1-5);',
		'  grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); }',
		'[data-usd-rows="multi"] .usd-tab { min-height: 2.6rem; padding: var(--uma-sp-1) var(--uma-sp-2);',
		'  border-radius: var(--uma-r-tool); }',
		'[data-usd-rows="multi"] .usd-tab[aria-selected="true"] { background: var(--uma-control-soft);',
		'  border-color: var(--uma-control-mark); box-shadow: inset 0 2px 0 var(--uma-control-mark); }',
		'[data-usd-rows="multi"] .usd-tabpanels { border-radius: 0 0 var(--uma-r-tool) var(--uma-r-tool); }',

		/* 件数バッジ。条件が入っている軸のタブの角に出して、
		   他のタブに隠れた条件を見落とさないようにするためのもの。
		見た目の定義は、入口のボタンの中（`.usd-entry-count`）のものと**1か所にまとめてある** ―― 「タブと同じバッジ」を意図しているので、
		片方だけ色や大きさが変わると意図が崩れる。違うのは置き方（角に浮かせるか、文字の後ろに並べるか）だけ。 */
		'.usd-tab-count, .usd-entry-count { min-width: 17px; height: 17px;',
		'  padding: 0 5px; border-radius: var(--uma-r-full); font-size: var(--uma-fs-2xs); font-weight: 700;',
		'  line-height: 17px; text-align: center; color: var(--uma-control-text); background: var(--uma-control); }',
		'.usd-tab-count { position: absolute; top: 3px; right: var(--uma-sp-1); border-radius: var(--uma-r-count, 2px); }',   // 条件で検索のタブの数の印は角 2px（「元に戻す」の数の印と同じ）。入口の .usd-entry-count は丸のまま
		'.usd-entry-count { display: inline-block; margin-left: var(--uma-sp-1-5); vertical-align: 1px; }',
		'[data-usd-rows="1"] .usd-tab[aria-selected="true"] .usd-tab-count { top: 7px; }',
		'.usd-tab-count[hidden], .usd-entry-count[hidden] { display: none; }',
		// 「緑スキル」の入口の草の芽。**色で名乗るのはこのアイコンだけ**。
		// lucide は <i> のクラスを <svg> へ引き継ぐので、stroke="currentColor" がこの色を拾う。
		'.usd-green-icon { color: var(--uma-green-skill); }',

		// 共通パネル。全軸を同じグリッドのマスに重ねる
		'.usd-tabpanels { display: grid; background: var(--uma-surface); border: 1px solid var(--uma-border);',
		'  padding: var(--uma-sp-3) var(--uma-sp-4) var(--uma-sp-3-5); }',
		'.usd-tabpanel { grid-area: 1 / 1; min-width: 0; }',
		// Tailwind の hidden クラスは使わない（F-13）。選んでいない軸は、どの幅でも場所を取らない
		'.usd-tabpanel:not(.is-active) { display: none; }',
		'.usd-tabpanel:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 4px; border-radius: var(--uma-r-tool); }', // 輪の角 3px
		'.usd-axis-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--uma-sp-1) var(--uma-sp-3);',
		'  margin-bottom: var(--uma-sp-2); }',
		'.usd-axis-hint { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-link-btn { margin-left: auto; font: inherit; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs);',
		'  padding: var(--uma-sp-0-5) var(--uma-sp-1-5); border-radius: var(--uma-r-tool); color: var(--uma-text-heading);',
		'  background: none; border: 0; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }',
		'.usd-link-btn:disabled { color: var(--uma-border-strong); text-decoration: none; cursor: default; }',

		/* 選択肢の置き場。**3段ちょうどで頭打ち**にして、続きはこの中だけを縦スクロールさせる。
		 * 選択肢が多い軸に高さを合わせると、それだけでモーダルが埋まるため。
		 *
		 * 半端な高さにして次の行を覗かせると、利用者はその行を「選択肢」として読もうとするので、
		 * 切れる行が出ない高さ（`* 3 + 隙間 * 2`）にする。
		 * 続きがある合図は**箱の外に出す**（`.usd-opts-more`）。箱に重ねると、いちばん下の行がかすむ。
		 *
		 * 高さは px で書かず、**チップの実測値**（--usd-opt-row。updatePickerFilterLayout が入れる）
		 * と隙間のトークンから出す。チップの余白を触った瞬間に半端な高さへずれるのを避けるため。 */
		// 目標のレースの距離。選択肢の下・合図の行の下に置く。エラーの文は1行まるごと（flex-basis:100%）
		'.usd-target-distance { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-1) var(--uma-sp-2);',
		'  margin-top: var(--uma-sp-1); font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-target-distance-label { font-weight: 600; color: var(--uma-text-heading); }',
		'.usd-target-distance-field { display: inline-flex; align-items: center; gap: var(--uma-sp-1); }',
		'.usd-target-distance-input { width: 6.5em; padding: var(--uma-sp-0-5) var(--uma-sp-1-5); font-size: var(--uma-fs-sm); }',
		'.usd-target-distance-input[aria-invalid="true"] { border-color: var(--uma-danger-text); }',
		// エラーの文は**出たときだけ場所を取る**（出た瞬間に下の一覧が 16px 下がる。おいもさんの決定）
		'.usd-target-distance-error { flex-basis: 100%; margin: 0; color: var(--uma-danger-text); font-weight: 600; }',
		'.usd-target-distance-error:not([data-shown="true"]) { display: none; }',
		'.usd-opts-wrap { position: relative; }',
		'.usd-opts { display: flex; flex-wrap: wrap; gap: var(--uma-sp-2);',
		'  max-height: calc(var(--usd-opt-row) * 3 + var(--uma-sp-2) * 2);',
		'  overflow-y: auto; overscroll-behavior-y: contain; scrollbar-width: none; }',
		'.usd-opts::-webkit-scrollbar { display: none; }',

		/* 続きがあることの合図。**箱の外**（下）に1行ぶんの場所を常に取る。
		 * **`hidden` で消さず `visibility` で消す** ―― 消すと、スクロールして続きが無くなった
		 * 瞬間にこの行のぶんだけ下のスキル一覧が跳ねる。場所は取ったまま中身だけ消す。
		 * 押すと1段ぶんスクロールする（段の高さは実測から出す。JS側を読むこと）。 */
		// **高さは文字の有無に関わらず一定**にする。中のボタンは見えないとき文字が空になるので、
		// min-height を置かないと 4px まで縮んで、合図が出た軸と出ない軸でパネルの高さが変わる
		// （＝下のスキル一覧が跳ねる）。値は書かず、中のボタンと同じ組み方（行の高さ＋上下の余白）で出す。
		'.usd-opts-more { display: flex; align-items: center; justify-content: flex-end;',
		'  margin-top: var(--uma-sp-1-5); min-height: calc(var(--uma-lh-xs) + var(--uma-sp-0-5) * 2); }',
		'.usd-opts-more-btn { font: inherit; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs);',
		'  display: inline-flex; align-items: center; gap: var(--uma-sp-1);',
		'  padding: var(--uma-sp-0-5) var(--uma-sp-2); border: 0; border-radius: var(--uma-r-tool);',
		'  background: var(--uma-surface-muted); color: var(--uma-text-muted); cursor: pointer; }',
		'.usd-opts-more-btn:hover { background: var(--uma-border); color: var(--uma-text-heading); }',
		'.usd-opts-more[data-more="none"] { visibility: hidden; }',

		/* 選択肢パネルを畳んだ状態。
		 * 選択中のタブをもう一度押すと閉じ、下のスキル一覧の場所がそのぶん広がる。
		 * **「絞り込み中」の行は畳まない** ―― 閉じている間も、どの軸に何が入っているかが読めるように。
		 * 畳んだときは**選択中のタブの下辺の色を戻して、タブ帯の下の線をつなげる**
		 * （開いているときは下辺を面の色で塗ってパネルと地続きに見せているので、
		 *   そのままだと「開いているのに中身が無い」ように見える）。 */
		'[data-usd-open="false"] .usd-tabpanels { display: none; }',
		'[data-usd-open="false"] [data-usd-rows="1"] .usd-tab[aria-selected="true"] {',
		'  margin-top: var(--usd-tab-lift); min-height: 3.1rem;',
		'  border-bottom-color: var(--uma-border); box-shadow: inset 0 3px 0 var(--uma-control-mark); }',

		/* 絞り込み結果の一覧。**選択肢パネルを畳んで空いたぶんをここが受け取る。**
		 *
		 * モーダルは下ぞろえ（`.usd-modal` の align-items: flex-end）で高さが中身で決まるので、
		 * 何もしないと、畳んだぶんモーダルが縮むだけで、一度に見える行数が増えない。
		 * そこで、**消えた選択肢パネルの高さ（--usd-results-extra）を一覧の高さに足す**。
		 * 足し引きが同じ量なので、**モーダルの高さも上端も動かない。**
		 * 値は JS が実測して入れる（setPickerAxisPanelOpen）。開いているときは 0。
		 *
		 * **`max-height` でなく `height` にする。** `max-height` だと、絞り込んだ件数が変わるたびに
		 * モーダルの上端がせり上がったり下りたりして読みにくい。
		 * 0件・1件のときは空白の箱になるが、「結果が少ない」ことは件数の表示（絞り込み結果 N件）が
		 * 言っているので、高さでそれを表す必要は無い。 */
		'.usd-results { border: 1px solid var(--uma-border); border-radius: var(--uma-r-tool);',
		'  height: calc(280px + var(--usd-results-extra, 0px)); overflow: auto; }',
		/* 1件も当たらなかったとき。高さが固定なので、**文を箱の中央に置いて**「空の箱」として読めるようにする。
		 * 見分けは中身の形で付ける ―― 当たったときは `<label class="usd-row">` が並び、
		 * 0件のときだけ `<p>` が1つ（renderPickerResults）。 */
		'.usd-results:has(> p) { display: flex; align-items: center; justify-content: center; }',
		/* 「緑スキルを追加」の一覧。このモードには上に選択肢パネルが無く、280px のままだと
		 * モーダルが半分ほどの高さになるので、**高さだけを上書きする**（罫線も 0件の中央ぞろえも .usd-results のもの）。
		 * **固定値なのは「条件で検索」と同じ理由**で、件数でモーダルの高さを動かさないため。
		 * `min()` の上限（560px）は、`.usd-modal-panel` の max-height: 85vh に余裕を持って収まる値。 */
		'.usd-results--tall { height: min(60vh, 560px); height: min(60dvh, 560px); }',
		/* 「条件で検索」の小窓。軸の選択肢を開くと、低い画面では一覧が1行も見えなくなるので、このモードだけ:
		 *   - 小窓の高さを固定する（件数で動かない）。スマホは画面の上 12px まで、PC は画面の上下 24px を残す（上限 900px）
		 *   - 本文を縦の flex にし、**一覧の箱が残りを全部受け取る**（最低3行ぶん）。畳んだときは、選択肢のパネルのぶんがそのまま一覧へ回る
		 *     （--usd-results-extra の足し算は、この小窓では使わない。どの幅でも height: auto）
		 *   - 選んでいない軸のパネルは場所を取らない（display: none）。選択肢の少ない軸で空きが残らない
		 *   - それでも入らない高さでは、選択肢のパネルの中だけがスクロールする（一覧の3行を先に取る）
		 * 押せる大きさは 24px 以上・文字は最小 11px を保つ。 */
		'.usd-picker-panel[data-usd-mode="filter"] { height: calc(100vh - 12px); max-height: none;',
		'  height: calc(100dvh - env(safe-area-inset-top, 0px) - 12px); }',
		'@media (min-width: 641px) { .usd-picker-panel[data-usd-mode="filter"] { height: min(calc(100vh - 48px), 900px); height: min(calc(100dvh - 48px), 900px); } }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-picker-head { padding: var(--uma-sp-1-5) var(--uma-sp-2) var(--uma-sp-1-5) var(--uma-sp-3); }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-picker-body { flex: 1 1 auto; display: flex; flex-direction: column; padding: var(--uma-sp-1-5) var(--uma-sp-3); }',
		'.usd-picker-panel[data-usd-mode="filter"] [data-usd-el="mode-filter"] { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }',
		'.usd-picker-panel[data-usd-mode="filter"] [data-usd-el="filter-axes"] { flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column; }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-axis-tabs { flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column; margin-bottom: 0; }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-tabbar { flex: none; }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-tabpanels { flex: 0 1 auto; min-height: 0; overflow-y: auto; padding: var(--uma-sp-1-5) var(--uma-sp-2-5); }',
		// 選択肢が箱に収まる軸では「▼ ほか N件」の行の場所も取らない（スクロールし切って消えるときは、跳ねないよう場所を取る）
		'.usd-picker-panel[data-usd-mode="filter"] .usd-opts-more[data-fits="true"] { display: none; }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-active-summary { flex: none; margin-top: var(--uma-sp-1); min-height: 24px; gap: var(--uma-sp-1) var(--uma-sp-1-5); }',
		// 「表示中を全て選択」の行（Tailwind の mb-1 の箱）
		'.usd-picker-panel[data-usd-mode="filter"] [data-usd-el="mode-filter"] > .flex { margin-top: var(--uma-sp-0-5); margin-bottom: var(--uma-sp-1); }',
		'.usd-picker-panel[data-usd-mode="filter"] [data-usd-el="results"] { flex: 1 1 0; height: auto;',
		'  min-height: calc((var(--uma-lh-sm) + var(--uma-sp-1) * 2 + 1px) * 3 + 2px); }',
		'.usd-picker-panel[data-usd-mode="filter"] [data-usd-el="results"] .usd-row { padding-top: var(--uma-sp-1); padding-bottom: var(--uma-sp-1); }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-modal-foot { padding: var(--uma-sp-1-5) var(--uma-sp-3);',
		'  padding-bottom: max(var(--uma-sp-1-5), env(safe-area-inset-bottom)); }',
		'.usd-picker-panel[data-usd-mode="filter"] .usd-foot-commit { min-height: 32px; padding-top: var(--uma-sp-1); padding-bottom: var(--uma-sp-1); }',
		'.usd-picker-panel[data-usd-mode="filter"] input[type="checkbox"] { accent-color: var(--uma-control-mark); }',
		/* 「テキストで検索」。
		 * 小窓は「条件で検索」と同じく高さを固定し、本文を縦の flex にして候補の一覧が残りを受け取る（最低3行）。PC は画面の上下 24px を残す（上限 720px）。
		 * 色はベースカラー／モノトーンだけ（--usd-ui-* の無い Deck は既定の値）。選べない行の指定は .usd-tsearch の中だけに効く */
		'.usd-picker-panel[data-usd-mode="search"] { height: calc(100vh - 12px); max-height: none;',
		'  height: calc(100dvh - env(safe-area-inset-top, 0px) - 12px); }',
		'@media (min-width: 641px) { .usd-picker-panel[data-usd-mode="search"] { height: min(calc(100vh - 48px), 720px); height: min(calc(100dvh - 48px), 720px); } }',
		'.usd-picker-panel[data-usd-mode="search"] .usd-picker-head { padding: var(--uma-sp-1-5) var(--uma-sp-2) var(--uma-sp-1-5) var(--uma-sp-3); }',
		'.usd-picker-panel[data-usd-mode="search"] .usd-picker-body { flex: 1 1 auto; display: flex; flex-direction: column; padding: var(--uma-sp-2) var(--uma-sp-3) var(--uma-sp-1-5); }',
		'.usd-picker-panel[data-usd-mode="search"] .usd-modal-foot { padding: var(--uma-sp-1-5) var(--uma-sp-3);',
		'  padding-bottom: max(var(--uma-sp-1-5), env(safe-area-inset-bottom)); }',
		'.usd-picker-panel[data-usd-mode="search"] .usd-foot-commit { min-height: 36px; padding-top: var(--uma-sp-1); padding-bottom: var(--uma-sp-1); }',
		'.usd-tsearch:not([hidden]) { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: var(--uma-sp-1); }',
		'.usd-tsearch-field { position: relative; flex: none; }',
		// 文字 16px（iPhone で入力欄に触れたときに画面が拡大されない大きさ）。右は「×」のぶん空ける
		'.usd-tsearch-input { width: 100%; min-height: 36px; padding: 6px 40px 6px 10px; font-size: 16px; line-height: 22px; }',
		'.usd-tsearch-clear { position: absolute; top: 50%; right: 4px; transform: translateY(-50%); width: 32px; height: 32px; display: grid; place-content: center;',
		'  border: 0; border-radius: var(--uma-r-tool); background: transparent; color: var(--uma-text-subtle); font-size: 18px; line-height: 1; cursor: pointer; }',
		'.usd-tsearch-clear:hover { background: var(--uma-control-soft); color: var(--uma-text-heading); }',
		'.usd-tsearch-clear[hidden] { display: none; }',
		'.usd-tsearch-count { flex: none; margin: 0; min-height: 16px; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-tsearch-list { flex: 1 1 0; height: auto; min-height: calc((var(--uma-lh-sm) + var(--uma-sp-1) * 2 + 1px) * 3 + 2px); overscroll-behavior: contain; }',
		'.usd-tsearch-list[hidden] { display: none; }',
		'.usd-tsearch-none { margin: 0; padding: var(--uma-sp-1-5) var(--uma-sp-2); font-size: var(--uma-fs-sm); color: var(--uma-text-subtle); }',
		'.usd-tsearch-row { padding-top: var(--uma-sp-1); padding-bottom: var(--uma-sp-1); gap: var(--uma-sp-1-5); user-select: none; -webkit-user-select: none; }',
		'.usd-tsearch-row--pick { cursor: pointer; }',
		'.usd-tsearch-row--pick:hover { background: var(--uma-control-soft); }',
		'.usd-tsearch-mark { flex: none; width: 16px; height: 16px; border-radius: var(--uma-r-full); display: grid; place-content: center; font-size: 11px; line-height: 1; font-weight: 800; }',
		'.usd-tsearch-name { flex: 1 1 auto; min-width: 0; color: var(--uma-text); }',
		'.usd-tsearch-name b { font-weight: 800; color: var(--uma-text-heading); }',
		'.usd-tsearch-side { flex: none; margin-left: auto; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		// 押せる行: 細い線の輪に「＋」／追加候補に入れた行: 地の色・✓の塗り・名前を太字・右に「追加候補」
		'.usd-tsearch-row--pick .usd-tsearch-mark { border: 1.5px solid var(--usd-ui-line, var(--uma-border-strong)); color: var(--uma-text-subtle); }',
		'.usd-tsearch .usd-tsearch-row--queued { background: var(--usd-ui-set, var(--uma-control-soft)); }',
		'.usd-tsearch-row--queued .usd-tsearch-mark { border: 0; background: var(--uma-control); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-tsearch-row--queued .usd-tsearch-name { color: var(--uma-text-heading); font-weight: 700; }',
		'.usd-tsearch-row--queued .usd-tsearch-side { color: var(--uma-text-heading); }',
		// 追加済み: 薄く（取り消し線なし）・押せない
		'.usd-tsearch .usd-tsearch-row--added { cursor: default; color: var(--uma-text-faint); }',
		'.usd-tsearch-row--added .usd-tsearch-name, .usd-tsearch-row--added .usd-tsearch-name b { color: var(--uma-text-faint); }',
		// 選べない: 名前に取り消し線＋行を薄く（緑スキルを追加・条件で検索と同じ値）・押せない
		'.usd-tsearch .usd-tsearch-row--excluded { cursor: default; color: color-mix(in srgb, var(--uma-text-faint) 55%, var(--uma-surface)); background: var(--uma-surface-sunken); }',
		'.usd-tsearch-row--excluded .usd-tsearch-name, .usd-tsearch-row--excluded .usd-tsearch-name b { color: inherit; text-decoration-line: line-through; text-decoration-thickness: 1px; }',
		'.usd-tsearch-row--excluded .usd-tsearch-side { color: color-mix(in srgb, var(--uma-text-subtle) 65%, var(--uma-surface)); }',
		// ↑↓で移った行: 内側に 2px の枠（追加候補の地と重なっても見分けられるよう、地ではなく枠）
		'.usd-tsearch .usd-tsearch-row--active { box-shadow: inset 0 0 0 2px var(--usd-ui-sel, var(--uma-control-mark)); }',
		// 追加候補の欄（下の帯のすぐ上）。札を2段まで見せ、3段目を上半分（14px）だけ覗かせ、それ以上は欄の中をスクロール
		'.usd-tsearch-tray { flex: none; margin-top: 2px; border: 1px solid var(--usd-ui-line, var(--uma-border)); border-radius: var(--uma-r-tool); background: var(--uma-surface-sunken); }',
		// ピン止めするスキルを探す小窓は、追加候補の欄を出さない（狭い幅の display: flex より強く）。オススメサポの小窓（.usd-modal・80）の上に重ねる
		'.usd-tsearch-tray[hidden] { display: none; }',
		'.usd-modal[data-usd-picker-over] { z-index: 95; }',
		'.usd-tsearch-tray-in { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 4px; max-height: calc(28px * 2 + 4px * 2 + 4px + 14px); overflow-y: auto; overscroll-behavior: contain; }',
		/* スマホ幅（640px 以下）の寸法。PC 幅は上のまま（一覧が残りを受け取る・上限 720px）。
		 *   - 小窓の高さは中身に合わせる（上限は画面の上 12px まで。見える高さに合わせているとき〔data-usd-fit・fitSearchPicker〕は器の高さ − 6px まで）
		 *   - 候補の一覧は 10.5行（375×812 で 265px。半分の行で続きを見せる）。狭いときは 3行まで縮む（flex-shrink 3 で欄より先に縮む）
		 *   - 入力が空で一覧を出していないときも、一覧の場所を取っておく（打ち始めた瞬間に小窓の高さが変わらない）
		 *   - 追加候補の欄は札4段＋5段目の上半分（中 150px・枠こみ 152px）まで。それ以上は欄の中をスクロール。狭いときは札1段＋半分まで縮む */
		'@media (max-width: 640px) {',
		'  .usd-picker-panel[data-usd-mode="search"] { height: auto; max-height: calc(100vh - 12px); max-height: calc(100dvh - env(safe-area-inset-top, 0px) - 12px); }',
		'  .usd-modal[data-usd-fit] .usd-picker-panel[data-usd-mode="search"] { max-height: calc(100% - 6px); }',
		'  .usd-picker-panel[data-usd-mode="search"] .usd-picker-body { min-height: 0; }',
		'  .usd-tsearch-list { flex: 0 3 calc((var(--uma-lh-sm) + var(--uma-sp-1) * 2 + 1px) * 10.5 + 2px); }',
		// 一覧の箱そのものは Tailwind の基本の指定（@layer base の [hidden] { display: none !important }。層の中の !important は層の外から上書きできない）で消えるので、
		// 同じ寸法の見えない箱（::after）を一覧の場所（追加候補の欄の前。order で並べ替える）に置く
		'  .usd-tsearch:has(> .usd-tsearch-list[hidden])::after { content: ""; order: 0; flex: 0 3 calc((var(--uma-lh-sm) + var(--uma-sp-1) * 2 + 1px) * 10.5 + 2px);',
		'    min-height: calc((var(--uma-lh-sm) + var(--uma-sp-1) * 2 + 1px) * 3 + 2px); }',
		'  .usd-tsearch:has(> .usd-tsearch-list[hidden]) > .usd-tsearch-tray { order: 1; }',
		'  .usd-tsearch-tray { flex: 0 1 auto; min-height: calc(28px + 4px * 2 + 4px + 14px + 2px); display: flex; flex-direction: column; }',
		'  .usd-tsearch-tray-in { flex: 1 1 auto; min-height: 0; max-height: calc(28px * 4 + 4px * 4 + 4px * 2 + 14px); }',
		'}',
		'.usd-tsearch-tray-label { flex: none; padding: 0 4px; font-size: var(--uma-fs-xs); line-height: 28px; font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-tsearch-tray-empty { font-size: var(--uma-fs-xs); line-height: 28px; color: var(--uma-text-subtle); }',
		'.usd-tsearch-chip { display: inline-flex; align-items: center; max-width: 100%; height: 28px; padding-left: 10px; border: 1px solid var(--usd-ui-sel, var(--uma-control-mark)); border-radius: var(--uma-r-tool);',
		'  background: var(--uma-surface); color: var(--uma-text-heading); font-size: var(--uma-fs-sm); line-height: 18px; font-weight: 700; }',
		'.usd-tsearch-chip-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		// 外す「×」の押せる範囲 28×26px（基準は 24px 以上）
		'.usd-tsearch-chip-x { flex: none; width: 28px; height: 26px; display: grid; place-content: center; border: 0; border-radius: var(--uma-r-tool); background: transparent;',
		'  color: var(--uma-text-subtle); font-size: 15px; line-height: 1; cursor: pointer; }',
		'.usd-tsearch-chip-x:hover { background: var(--uma-control-soft); color: var(--uma-text-heading); }',
		// もう一度押したとき（二重には入れない）の合図: 札を一瞬光らせる
		'.usd-tsearch-chip--flash { animation: usd-tsearch-flash .6s ease-out; }',
		'@keyframes usd-tsearch-flash { 0% { box-shadow: 0 0 0 3px var(--usd-ui-sel, var(--uma-control-mark)); } 100% { box-shadow: 0 0 0 0 transparent; } }',

		// 選択肢チップ。中身は本物の checkbox のままなので、既存のJSとテストがそのまま掴める
		// （.usd-chip はテンプレートのスキル名チップで使用済みのため .usd-opt にしてある）
		'.usd-selrow { display: flex; flex-wrap: wrap; align-items: center; column-gap: var(--uma-sp-2); }',
		'.usd-lowtoggle { display: inline-flex; align-items: center; gap: var(--uma-sp-1-5); min-height: 44px; cursor: pointer; }',
		'.usd-lowtoggle[hidden] { display: none; }',
		'.usd-opt { display: inline-flex; align-items: center; gap: var(--uma-sp-1-5);',
		'  padding: var(--uma-sp-1-5) var(--uma-sp-3) var(--uma-sp-1-5) var(--uma-sp-2);',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool);',
		'  background: var(--uma-surface); color: var(--uma-text-heading); font-size: var(--uma-fs-sm);',
		'  line-height: var(--uma-lh-sm); cursor: pointer; user-select: none;',
		'  transition: background-color var(--uma-transition), border-color var(--uma-transition); }',
		'.usd-opt:hover { border-color: var(--uma-control-border); background: var(--uma-surface-sunken); }',
		'.usd-opt input { appearance: none; -webkit-appearance: none; flex: none; margin: 0; width: 18px; height: 18px;',
		'  border: 1.5px solid var(--uma-border-strong); border-radius: 50%; background: var(--uma-surface);',
		'  display: grid; place-content: center; cursor: pointer; }',
		'.usd-opt input::after { content: ""; width: 8px; height: 4.5px; border: 2px solid var(--uma-control-text);',
		'  border-top: 0; border-right: 0; transform: translateY(-1px) rotate(-45deg); visibility: hidden; }',
		'.usd-opt input:checked { background: var(--uma-control); border-color: var(--uma-control); }',
		// **visible ではなく inherit**。親（パネル）を visibility: hidden で隠したとき、visible を書くと子が親の hidden を破り、
		// 選んだ印がほかの軸のパネルに透けて出る
		'.usd-opt input:checked::after { visibility: inherit; }',
		'.usd-opt:has(input:checked) { background: var(--uma-control-soft); border-color: var(--uma-control-border);',
		'  color: var(--uma-text-heading); font-weight: 600; }',
		'.usd-opt:has(input:focus-visible) { outline: 2px solid var(--uma-focus-ring); outline-offset: 2px; }',

		// 絞り込み中の条件。どのタブに何が入っているかを一望し、押すとそのタブへ飛ぶ
		'.usd-active-summary { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-1-5) var(--uma-sp-2);',
		'  margin-top: var(--uma-sp-2-5); min-height: 30px; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-summary-label { font-weight: 600; color: var(--uma-text-heading); }',
		'.usd-summary-item { font: inherit; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs);',
		'  padding: var(--uma-sp-0-5) var(--uma-sp-2-5); border-radius: var(--uma-r-tool); cursor: pointer;',
		'  color: var(--uma-text-heading); background: var(--uma-control-soft); border: 1px solid var(--uma-control-border); }',
		'.usd-summary-item:hover { border-color: var(--uma-control); }',
		'.usd-summary-item b { font-weight: 700; margin-right: var(--uma-sp-1); }',

		/* 「条件で検索」の大きさと色。選択の表現はベースカラー（恒久ルール30。緑は使わない）。
		 * --usd-ui-* は special だけが持つので、Deck では後ろの既定の値で出る */
		'.usd-axis-head { margin-bottom: var(--uma-sp-1); }',
		// 選択肢: 高さ 26px・間 6px。選び方は地の色が変わる（○は出さない。枠 2px・太字）。
		// 中の checkbox は見えないだけで本物のまま（選択肢の全面に重ねる。既存の JS・検査がそのまま掴める）
		'.usd-opts { gap: var(--uma-sp-1-5); max-height: calc(var(--usd-opt-row) * 3 + var(--uma-sp-1-5) * 2); }',
		'.usd-opt { position: relative; padding: var(--uma-sp-1) var(--uma-sp-3); }',
		'.usd-opt:hover { border-color: var(--usd-ui-sel, var(--uma-control-mark)); }',
		'.usd-opt input { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; opacity: 0; }',
		'.usd-opt input:checked { background: var(--uma-control); border-color: var(--uma-control); }',
		'.usd-opt:has(input:checked) { background: var(--usd-ui-set, var(--uma-control-soft)); border-color: var(--usd-ui-sel, var(--uma-control-mark));',
		'  box-shadow: inset 0 0 0 1px var(--usd-ui-sel, var(--uma-control-mark)); color: var(--uma-text-heading); font-weight: 700; }',
		'.usd-opt:has(input:focus-visible) { outline: 2px solid var(--uma-focus-ring); outline-offset: 2px; }',
		// 「絞り込み中」の札・「この軸を解除」「すべて解除」: 24px（基準は 24px 以上）
		'.usd-summary-item { min-height: 24px; padding: 3px var(--uma-sp-2); color: var(--uma-text-heading);',
		'  background: var(--usd-ui-set, var(--uma-control-soft)); border-color: var(--usd-ui-line, var(--uma-border-strong)); }',
		'.usd-summary-item:hover { border-color: var(--usd-ui-sel, var(--uma-control-mark)); }',
		'.usd-link-btn { min-height: 24px; padding: var(--uma-sp-1) var(--uma-sp-1-5); color: var(--uma-text-muted); }',
		// 目標のレースの距離: 上 6px・入力欄 24px
		'.usd-target-distance { margin-top: var(--uma-sp-1-5); gap: var(--uma-sp-0-5) var(--uma-sp-2); }',
		'.usd-target-distance-input { min-height: 24px; padding-top: 1px; padding-bottom: 1px; }',
		// 「表示中を全て選択」「効果『ちょっと』以下を除外」: 押せる範囲 28px
		'.usd-lowtoggle { min-height: 28px; }',
		'.usd-selrow > label:first-child { min-height: 28px; }',
		// 軸のタブ: 2段（スマホ）は 30px・件数の印はタブの右上の角に重ねる。
		// 1行（PC）は 32px＋持ち上げ 3px・件数の印は文字の右に並べる
		'.usd-axis-tabs { --usd-tab-lift: 3px; }',
		'.usd-tabbar[data-usd-rows="multi"] { padding: var(--uma-sp-1); }',
		'[data-usd-rows="multi"] .usd-tablist { gap: var(--uma-sp-1); }',
		'[data-usd-rows="multi"] .usd-tab { min-height: 30px; padding: 2px var(--uma-sp-1); }',
		'[data-usd-rows="multi"] .usd-tab-count { top: -5px; right: -3px; }',
		'[data-usd-rows="1"] .usd-tab { flex-direction: row; gap: var(--uma-sp-1); min-height: 32px; padding: var(--uma-sp-1) var(--uma-sp-3); }',
		'[data-usd-rows="1"] .usd-tab[aria-selected="true"] { min-height: calc(32px + var(--usd-tab-lift)); }',
		'[data-usd-open="false"] [data-usd-rows="1"] .usd-tab[aria-selected="true"] { min-height: 32px; }',
		'[data-usd-rows="1"] .usd-tab-count { position: static; }',
		// 件数の印（タブと入口のボタンで共通の見た目）: 操作の色
		'.usd-tab-count, .usd-entry-count { background: var(--uma-control); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',

		// スキルを足す入口。モーダルは選ばれた1つぶんだけを出す
		'.usd-mode[hidden] { display: none; }',
		/* 呼び出し元の画面に並べる入口ボタン。
		**折り返さず、横に送る**。収まるときは普通の1行のままで、**収まらないときだけ横スクロールになる** ――
		絞り込みタブ（css/shell.css の `.uma-subtabs`）と同じ考え方で、**幅の px は決め打ちしない**。
		**端でボタンが切れて見えること自体が「続きがある」合図**なので、
		**矢印・「端へ移動」・スクロールバーは付けない。**
		並び順は使用頻度の高い順なので、画面の外へ出るのは使用頻度の低いほうになる。 */
		'.usd-entry-row { display: flex; flex-wrap: nowrap; gap: var(--uma-sp-2); margin-bottom: var(--uma-sp-3);',
		'  min-width: 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: none;',
		/* スマホで横に振り切ったときにブラウザの「戻る」が出ないようにする */
		'  overscroll-behavior-x: contain; -webkit-overflow-scrolling: touch; }',
		'.usd-entry-row::-webkit-scrollbar { display: none; }',
		// 縮まない・文字も折らない（縮むと文字が潰れる）
		'.usd-entry-row > * { flex: none; white-space: nowrap; }',
		/* **入口のボタンだけ小さくする**。
		   上下・左右の余白と文字を一段落とす。**どの幅でも同じ大きさ**にする ――
		   狭いときだけ切り替えると、境目の幅でボタンの大きさが変わって揺れるため。
		   `.uma-btn` そのものは触らない（他の画面のボタンに波及させない）。 */
		'.usd-entry-row > .uma-btn { padding: var(--uma-sp-1-5) var(--uma-sp-2-5); gap: var(--uma-sp-1);',
		'  font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); }',
		/* **次の入口を必ず覗かせるための切り詰め**。
		**ボタンの境目が表示範囲の右端とぴったり一致する幅が、境目の数だけ現れ**、続きがあると分からなくなる。
		ボタンの大きさでは解決しないので、その幅のときだけ**表示範囲の右端をわずかに内側へ寄せて**、
		直前のボタンが必ず切れて見えるようにする。値は JS が実測して入れる（F-28 と同じ考え方）。
		   **横に送りきったときは影響しない**（表示範囲が狭くなるぶん送れる量も増えるので、
		   最後の入口は丸ごと見える）。 */
		'.usd-entry-row { margin-inline-end: var(--usd-entry-trim, 0px); }',
		/* **隠れている側にだけ、わずかなフェード**。
		端で切れているだけでは、切れ目の位置が幅で動くので気づけない幅がある。
		**文字が読めなくなるほど濃くしない**（端で 0.3 まで。完全には消さない）。 */
		'.usd-entry-row[data-usd-fade="right"], .usd-entry-row[data-usd-fade="both"] {',
		'  --usd-fade-r: rgba(0,0,0,.3) 100%; }',
		'.usd-entry-row[data-usd-fade="left"], .usd-entry-row[data-usd-fade="both"] {',
		'  --usd-fade-l: rgba(0,0,0,.3) 0; }',
		'.usd-entry-row[data-usd-fade] {',
		'  -webkit-mask-image: linear-gradient(to right, var(--usd-fade-l, #000 0), #000 var(--usd-entry-fade-w),',
		'    #000 calc(100% - var(--usd-entry-fade-w)), var(--usd-fade-r, #000 100%));',
		'  mask-image: linear-gradient(to right, var(--usd-fade-l, #000 0), #000 var(--usd-entry-fade-w),',
		'    #000 calc(100% - var(--usd-entry-fade-w)), var(--usd-fade-r, #000 100%)); }',
		'.usd-entry-row { --usd-entry-fade-w: 26px; }',
		/* フォーカスの枠は**内側に**描く。overflow-y: hidden なので、既定の outline-offset: 2px の
		   ままだと上下がこの行に切られて見えなくなる（`.uma-subtab` が同じ理由で内側にしている）。 */
		'.usd-entry-row > *:focus-visible { outline-offset: -2px; }',
		/* Deck の比較シート編集の入口は uma-skill-deck.html が自前で持っていて core の描画を通らない。
		   同じ振る舞いにするため同じクラスを当てるが、**下の余白だけそちらの元の値（8px）に合わせる**。 */
		'.usd-entry-row--inline { margin-bottom: var(--uma-sp-2); }',
		'@media (prefers-reduced-motion: reduce) { .usd-tab, .usd-opt { transition: none; } }',

		// 編成パネル
		'.usd-roster { display: flex; flex-direction: column; gap: var(--uma-sp-3); }',
		'.usd-roster-sec { display: flex; flex-direction: column; gap: var(--uma-sp-2); }',
		'.usd-roster-h { font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 700; margin: 0; }',
		'.usd-roster-row { display: flex; flex-wrap: wrap; gap: var(--uma-sp-2); align-items: center; }',
		'.usd-roster-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--uma-sp-2); }',
		'@media (min-width: 640px) { .usd-roster-slots { grid-template-columns: repeat(3, minmax(0, 1fr)); } }',
		'.usd-roster-slot { display: flex; align-items: center; gap: var(--uma-sp-1); min-width: 0; }',
		// 枠いっぱいに広げたボタンのラベルは左ぞろえ（.uma-btn は中央ぞろえなので上書きする）
		'.usd-roster-slot > button:first-child { flex: 1 1 auto; min-width: 0; text-align: left; justify-content: flex-start;',
		'  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		// 選択済みのカードの欄は、種類の順番（typeOrder）の色で塗る。色は tokens.css の
		// --uma-card-type-<番号>-* を番号で引く。番号の色が定義されていなければ fallback（既定の面）に落ちる。
		// 値は render() が inline の変数（--usd-card-bg 等）に入れるので、ここは番号を知らない。
		'.usd-roster-slot > button.usd-roster-card--typed { background: var(--usd-card-bg); color: var(--usd-card-text);',
		'  border-color: var(--usd-card-border); border-left-width: 4px; }',
		'.usd-roster-slot > button.usd-roster-card--typed:hover:not(:disabled) { background: var(--usd-card-bg); border-color: var(--usd-card-border); filter: brightness(.97); }',
		// 保存済みの編成を選ぶタブの帯は共有部品（css/shell.css の .uma-subtabs・tabStripHtml()）。スキルセットと親A／親Bセットも同じ部品
		// スキルセット（テンプレート管理）の1画面の骨格
		'.usd-tm { display: flex; flex-direction: column; gap: var(--uma-sp-3); }',
		'.usd-tm > .uma-subtabs-row[hidden] { display: none; }',
		// 節（A／B／C）の骨格は css/common.css の .uma-section、並びの行（.uma-section-row）と出っ張りの見た目も css/common.css が持つ。
		// ここにあるのは「B・C を入れる器の並べ方」だけ。1つも無ければ入れ物ごと高さを持たない
		'.usd-tm-scopes:empty { display: none; }',
		// 入りきらないぶんは**この器の中だけ**で折り返す（並びの行を折り返すと、出っ張りが枠から離れる）
		'.usd-tm-scopes { display: flex; flex: 1 1 auto; min-width: 0;',
		'  flex-direction: row; flex-wrap: wrap; align-items: center;',
		'  column-gap: var(--uma-section-row-gap); row-gap: 0; }',
		// 名前欄（①の編成名・②のスキルセット名）。欄は行いっぱい（.uma-input の width: 100%）で、
		// 保存／複製／削除はその下の行に折り返す。文字は本文より一段大きく太くして、いま開いているセットの名前として読める大きさにする。
		'.usd-name-input { font-size: var(--uma-fs-md); line-height: var(--uma-lh-md); font-weight: 600; }',
		'.usd-name-input::placeholder { font-weight: 400; }',
		// スキルセットの分類（超優先／優先／通常）の切り替え。帯のタブ（.uma-subtabs＝どのセットか）と
		// 混ぜないよう、見た目の違う切り替えピル（.uma-pill）を3つ並べる。選択中は操作の黒（ゲームの緑は使わない）。
		// 件数はピルの中の小さなバッジ
		'.usd-tier-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-2); }',
		'.usd-tier-tabs { display: inline-flex; gap: var(--uma-sp-1); }',
		'.usd-tier-tab .usd-tier-count { font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); font-weight: 700;',
		'  padding: 0 var(--uma-sp-1-5); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-subtle); }',
		'.usd-tier-tab.active .usd-tier-count { background: rgba(255, 255, 255, .2); color: var(--uma-control-text); }',
		'.usd-tier-total { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); margin-left: auto; }',
		// 「再分類」「削除」のモード。押した状態を持つボタン。同時には ON にならない。既定は両方 OFF
		'.usd-mode-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-2); }',
		'.usd-mode-btn { font: inherit; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600;',
		'  padding: var(--uma-sp-0-5) var(--uma-sp-2-5); border-radius: var(--uma-r-tool); cursor: pointer;',
		'  border: 1px solid var(--uma-control-border); background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-mode-btn:hover { border-color: var(--uma-control-border-strong); background: var(--uma-control-soft); }',
		'.usd-mode-btn[aria-pressed="true"] { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-mode-btn:disabled { color: var(--uma-control-disabled); background: var(--uma-control-disabled-bg); border-color: var(--uma-control-disabled-bg); cursor: default; }',
		// スキルパネル。ゲームの「スキルセット詳細」のパネルに寄せた箱（色は tokens.css の --uma-skillpanel-*）。
		// 並びは CSS Grid: PC は画面幅に合わせて可変（auto-fill）、640px 以下は 2 列固定（ゲームと同じ）。
		// 長い名前は 2 行まで折り返し、超えるぶんは「…」（ゲームは1行で切るが、こちらは名前で照合するので読めるほうを優先）
		'.usd-panels { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--uma-sp-2); }',
		'@media (max-width: 640px) { .usd-panels { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
		// 地・枠・影は css/tokens.css の --uma-skillpanel-*。ここには値を書かない
		'.usd-panel { display: flex; align-items: center; gap: var(--uma-sp-1-5); min-width: 0; min-height: 36px;',
		'  padding: var(--uma-sp-1-5) var(--uma-sp-2); border-radius: var(--uma-r-tool);',
		'  background: var(--uma-skillpanel-bg); border: 1px solid var(--uma-skillpanel-border);',
		'  box-shadow: var(--uma-skillpanel-shadow); color: var(--uma-text); }',
		'.usd-panel-name { flex: 1 1 auto; min-width: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600;',
		'  overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }',
		// 各パネルの操作（モードが ON のときだけ出る）: 削除モードは ×、再分類モードは移動先の分類名の小ボタン
		// ②因子周回の行: 名前（button）と Pt を1行に。長いときは横に送る（続きがある側に薄いフェード）。パネルの高さは変えない
		'.usd-panel-name--scroll { display: flex; align-items: center; gap: var(--uma-sp-1-5); white-space: nowrap; overflow-wrap: normal;',
		'  overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain; align-self: stretch; margin-block: -6px; padding-block: 6px; }',
		'.usd-panel-name--scroll::-webkit-scrollbar { display: none; }',
		'.usd-panel-name--scroll > * { flex: none; }',
		'.usd-panel-namebtn { position: relative; font: inherit; color: inherit; background: transparent; border: 0; padding: 0; cursor: pointer; text-align: left;',
		'  text-decoration: underline; text-decoration-color: var(--uma-border-strong); text-underline-offset: 2px; }',
		'.usd-panel-namebtn:hover { text-decoration-color: currentColor; }',
		// タップの領域は、見た目の大きさを変えずに広げる（パネルの高さの中に収まる）
		'.usd-panel-namebtn::after { content: ""; position: absolute; inset: -8px -3px; }',
		'.usd-panel-pt { font-weight: 400; color: var(--uma-text-subtle); }',
		'.usd-panel-pt:empty { display: none; }',
		'.usd-panel-ops { display: inline-flex; flex: none; gap: var(--uma-sp-1); align-items: center; }',
		// 再分類モードの移動先ボタン2つは、2列固定の狭い画面では名前と同じ行に入らない（名前が2文字＋「…」になる）ので、
		// 名前の下の行へ折り返す
		'@media (max-width: 640px) {',
		'  .usd-panel--reclass { flex-wrap: wrap; }',
		'  .usd-panel--reclass .usd-panel-ops { flex-basis: 100%; justify-content: flex-end; }',
		'}',
		'.usd-panel-move { font: inherit; font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); font-weight: 700;',
		'  padding: 0 var(--uma-sp-1-5); border-radius: var(--uma-r-tool); cursor: pointer;',
		'  border: 1px solid var(--uma-control-border); background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-panel-move:hover { background: var(--uma-control-soft); border-color: var(--uma-control-border-strong); }',
		'.usd-panel-del { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: var(--uma-r-tool);',
		'  border: 0; background: var(--uma-surface); color: var(--uma-text-muted); cursor: pointer; padding: 0; }',
		'.usd-panel-del:hover { background: var(--uma-danger-bg); color: var(--uma-danger-text); }',
		'.usd-tm .usd-entry-row { margin-bottom: 0; }',
		'.usd-roster-pills { display: flex; flex-wrap: wrap; gap: var(--uma-sp-1); }',
		'.usd-roster-pill { font: inherit; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs);',
		'  padding: var(--uma-sp-0-5) var(--uma-sp-2-5); border-radius: var(--uma-r-tool); cursor: pointer;',
		'  border: 1px solid var(--uma-border); background: var(--uma-surface); }',
		// 番号を持たない種類（色が引けない）だけ、選んでいることを枠の濃さで示す
		'.usd-roster-pill[aria-pressed="true"] { border-color: var(--uma-text-heading); font-weight: 700; }',
		// 種類のピル（無彩色）。左に小さな種別アイコン。選んでいることは枠の濃さと太字で示す
		'.usd-roster-pill--typed { display: inline-flex; align-items: center; gap: var(--uma-sp-1); }',
		// 「すべて」は種類ではないので黒と白（選択中＝黒地に白）
		'.usd-roster-pill--all[aria-pressed="true"] { background: var(--uma-control); border-color: var(--uma-control-edge); box-shadow: var(--uma-control-rim);',
		'  color: var(--uma-control-text); font-weight: 700; }',
		// ★取り表。<table> ではなく div ＋ CSS Grid（比較シートと同じ流儀）。
		// **縦スクロールだけ**にする（overflow-x: hidden）。横スクロールを作らないので、
		// スマホで縦横が同時に動く「斜めスクロール」は構造的に起きない。幅が足りないぶんは
		// スキル名の列（minmax(0, 260px)）が縮んで折り返しで吸収する。番号の列は 26px 固定で、
		// 列の数（1＋カードの枠数）は JS が --usd-roster-cols に入れる。右端の余り列は
		// 行の地色を右端まで届かせるためのもの（JS が空セルを1つ出す）。
		'.usd-roster-grid-wrap { max-height: 320px; overflow-y: auto; overflow-x: hidden;',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); }',
		// 列の幅は画面幅で自動で切り替える（利用者が選ぶ切り替えにはしない）:
		//   狭い画面（既定）… スキル名の列は表の幅の約 1/3（固定）、メンバーの列の全体が約 2/3（各列は等分）。見出しは印だけ。
		//   768px 以上      … メンバーの列を広げて見出しにウマ娘名（短い名前）も出す。スキル名の列は 140〜260px。
		'.usd-roster-grid { display: grid; width: 100%;',
		'  grid-template-columns: 33.333% repeat(var(--usd-roster-cols, 7), minmax(0, 1fr)); }',
		'.usd-roster-gh-name { display: none; }',
		'@media (min-width: 768px) {',
		'  .usd-roster-grid { grid-template-columns: minmax(140px, 260px) repeat(var(--usd-roster-cols, 7), minmax(64px, 1fr)); }',
		// 見出しの行の高さは 73px を保つ（指定しないと 69px に縮む）
		'  .usd-roster-gh { flex-direction: column; gap: 2px; padding: var(--uma-sp-1); min-height: 73px; }',
		'  .usd-roster-gh.usd-roster-gc--name { flex-direction: row; }',
		'  .usd-roster-gh-name { display: block; font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); font-weight: 600;',
		'    text-align: center; white-space: normal; overflow-wrap: anywhere; max-width: 100%; }',
		'}',
		'.usd-roster-grow { display: contents; }',
		// 列の見分け: 列の区別は**罫線**（すべての列の間に縦の細い線、行の間は横のヘアライン）と、サポートカードの列だけの1列おきの薄い灰で付ける。
		// **行の地色は交互にしない**（行と列の両方を交互にすると市松になる）。
		// 罫線と見出しの色は css/tokens.css の --uma-table-* で1か所で持つ
		'.usd-roster-gc { min-width: 0; display: flex; align-items: center; justify-content: center;',
		'  padding: var(--uma-sp-1) var(--uma-sp-0-5); font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs);',
		'  background: var(--uma-table-cell-bg, var(--uma-surface)); border-bottom: 1px solid var(--uma-table-rule); }',
		// 列の間の縦線（先頭のスキル名の列には引かない＝列と列の「間」だけ）
		'.usd-roster-gc:not(.usd-roster-gc--name) { border-left: 1px solid var(--uma-table-rule); }',
		// 1列おきの薄い灰。**サポートカードの列だけ**（罫線だけでは列を目で追えない）。育成ウマ娘の列の本体のセルは白
		'.usd-roster-gc--alt { background: var(--uma-table-col-alt); }',
		// 育成ウマ娘の列は、見出し・セルとも、ほかの列と同じ色（見出しは .usd-roster-gh の面・セルは白）。列は印（キャラアイコン）で見分ける
		// 余り列のセルは余白を持たない（0px の列に余白ぶんだけはみ出して横スクロールの種になるため）
		'.usd-roster-gc--fill { padding: 0; }',
		'.usd-roster-gc--name { justify-content: flex-start; text-align: left; padding-left: var(--uma-sp-2);',
		'  font-weight: 700; overflow: hidden; }',
		// 見出し行（番号）は縦スクロール中も上に固定する。見出しのセルだけ地を塗る
		'.usd-roster-gh { position: sticky; top: 0; z-index: 1; background: var(--uma-table-head-bg);',
		'  font-weight: 700; color: var(--uma-text-heading); border-bottom: 1px solid var(--uma-table-rule-strong); }',
		'.usd-roster-gh--empty { color: var(--uma-text-faint); font-weight: 400; }',
		// 表の中の「得られる」印は**黒い輪郭の丸（塗りつぶしなし）**。
		// 文字ではなく CSS で描く（フォントで太さや大きさが変わらないように）
		'.usd-roster-got { display: inline-block; width: 11px; height: 11px; border-radius: var(--uma-r-full);',
		'  border: 1.5px solid var(--uma-text-heading); box-sizing: border-box; }',
		// イベントの選択肢しだいで得られるものは**輪郭の△**。●（輪郭の丸）と同じ色・同じ線の太さ・
		// ほぼ同じ大きさにして、形だけで見分ける。△の線は SVG をマスクにして CSS の色で塗る
		// （文字の「△」はフォントで大きさと太さが変わるので使わない。●と同じ考え方）
		'.usd-roster-maybe { display: inline-block; width: 13px; height: 12px; background: var(--uma-text-heading); vertical-align: middle;',
		'  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 13 12%27%3E%3Cpath d=%27M6.5 1.2 12 10.9H1z%27 fill=%27none%27 stroke=%27%23000%27 stroke-width=%271.5%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E") center / contain no-repeat;',
		'  mask: url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 13 12%27%3E%3Cpath d=%27M6.5 1.2 12 10.9H1z%27 fill=%27none%27 stroke=%27%23000%27 stroke-width=%271.5%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E") center / contain no-repeat; }',
		// 育成ウマ娘とシナリオの印（rosterIconHtml。育成ウマ娘は SVG、シナリオは画像）。
		// 大きさ: タイル・小窓の見出しはサポカの種別アイコンと同じ 20px。表の列見出しは、サポカの列見出しと同じボタン（.usd-gh-menu）の中の 24px。
		// 画像に自前の地と角の丸みがあるので、チップの地は付けない
		'.usd-roster-ico { display: block; flex: none; width: 20px; height: 20px; object-fit: contain; pointer-events: none; -webkit-user-drag: none; user-select: none; }',
		'.usd-card-icobox--head .usd-roster-ico { width: 24px; height: 24px; }',
		// 育成ウマ娘の絵の色（core の umaIconSvg）。.ico-bg＝地と枠、.ico-gap＝輪のまわりのすき間（地の色）
		'.uma-ico { --ico-paper: #fbf9f1; --ico-line: #8c8474; fill: var(--ico-light); }',
		':root[data-theme="dark"] .uma-ico { --ico-paper: #211f1c; --ico-line: #6d675c; fill: var(--ico-dark); }',
		'.uma-ico .ico-bg { fill: var(--ico-paper); stroke: var(--ico-line); } .uma-ico .ico-gap { stroke: var(--ico-paper); }',
		'.usd-ev-title-ico { display: inline-block; vertical-align: middle; }',
		// 番号のバッジ（表の列見出し・カードの選択欄・イベントの小窓の見出しが使う部品）
		'.usd-roster-legend-no { flex: none; min-width: 20px; text-align: center; font-weight: 700;',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); }',
		// 番号は表の見出しと同じ色にする（番号の見た目が表と食い違うと対応を追えない）
		'.usd-roster-legend-no.usd-roster-typed { background: var(--usd-card-bg); border-color: var(--usd-card-border);',
		'  color: var(--usd-card-text); }',
		'.usd-roster-note { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); margin: 0; }',
		'.usd-roster-warn { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); margin: 0; }',
		// スキルPt。育成の設定の箱・合計の行・名前セルの2行目
		'.usd-roster-settings { display: flex; flex-direction: column; gap: var(--uma-sp-1-5); padding: var(--uma-sp-2) var(--uma-sp-3);',
		'  background: var(--uma-surface-sunken); border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); }',
		'.usd-roster-setrow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-1) var(--uma-sp-3); }',
		'.usd-roster-setlabel { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-roster-radio--disabled, .usd-roster-radio--disabled > input { cursor: not-allowed; }',
		'.usd-roster-radio--disabled { color: var(--uma-text-faint); }',
		'.usd-roster-ptsum { display: flex; flex-direction: column; gap: var(--uma-sp-1); }',
		'.usd-roster-ptsum-main { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-2); }',
		'.usd-roster-ptsum-total { font-size: var(--uma-fs-md); line-height: var(--uma-lh-md); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-roster-skillcell { display: flex; flex-direction: column; gap: 1px; min-width: 0; }',
		'.usd-roster-pt { font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); font-weight: 400; color: var(--uma-text-subtle); }',
		// 有効にする。△の行の2行目の参考値は薄い色、3行目のボタンは既存の .uma-btn の大きさのまま。
		// 「有効」の添え物は△の下に小さく（△は●と同じ色のまま）
		'.usd-roster-prev { margin: 0; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); color: var(--uma-text); overflow-wrap: anywhere; }',
		'.usd-roster-prev strong { color: var(--uma-text-heading); }',
		// 前段の1行: 折り返さず、長いときだけ横に送る（スクロールバーは出さない。続きがある側に薄いフェード）
		'.usd-roster-prevline { white-space: nowrap; overflow-x: auto; overflow-y: hidden; overflow-wrap: normal; scrollbar-width: none; overscroll-behavior-x: contain; }',
		'.usd-roster-prevline::-webkit-scrollbar { display: none; }',
		'.usd-roster-pt--ref { color: var(--uma-text-faint); }',
		// 周回因子セットの必要スキルPt（special の②）。箱・見出しの行・3つの合計のチップ・親由来のレベルのセレクト
		'.usd-ptneed { display: flex; flex-direction: column; gap: var(--uma-sp-1); padding: var(--uma-sp-2) var(--uma-sp-3);',
		'  background: var(--uma-surface-sunken); border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); }',
		'.usd-ptneed[hidden] { display: none; }',
		'.usd-ptneed-main { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-1-5) var(--uma-sp-2); }',
		'.usd-ptneed-title { font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-ptneed-chips { display: flex; flex-wrap: nowrap; gap: var(--uma-sp-1-5); min-width: 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain; }',
		'.usd-ptneed-chips::-webkit-scrollbar { display: none; }',
		'.usd-ptneed-chip { flex: none; white-space: nowrap; }',
		'.usd-ptneed-chip { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); padding: var(--uma-sp-0-5) var(--uma-sp-2-5);',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text); white-space: nowrap; }',
		'.usd-ptneed-chip strong { color: var(--uma-text-heading); }',
		// 必要スキルPt の合計「合計：N Pt ?」。広い幅は「スキルセット　□シナリオ因子 ?　□遺伝子 ?」の行の右（.usd-ptsum-slot）、
		// 520px 以下は見出しの行の右端（.usd-ptsum--head）。どちらも中身は同じで、CSS が片方だけ見せる（行は増やさない）
		'.usd-ptsum-slot { flex: none; align-self: flex-end; display: flex; align-items: center; min-height: var(--uma-section-tab-h); }',
		'.usd-ptsum-slot:empty { display: none; }',
		'.usd-ptsum { display: inline-flex; align-items: center; gap: var(--uma-sp-1); white-space: nowrap; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text); }',
		'.usd-ptsum strong { color: var(--uma-text-heading); font-size: var(--uma-fs-sm); }',
		'.usd-ptsum--head { display: none; margin-left: auto; }',
		'@media (max-width: 520px) { .usd-ptsum-slot { display: none; } .usd-ptsum--head { display: inline-flex; } }',
		'.usd-ptneed-f { display: inline-flex; align-items: center; gap: var(--uma-sp-2); align-self: flex-start; }',
		'.usd-ptneed-select { width: auto; min-width: 64px; padding: var(--uma-sp-1) var(--uma-sp-2); font-size: var(--uma-fs-sm); }',
		'.usd-roster-enable { align-self: flex-start; margin-top: var(--uma-sp-1); font-weight: 600; }',
		'.usd-roster-onwrap { display: inline-flex; flex-direction: column; align-items: center; gap: 1px; }',
		'.usd-roster-on { font-size: var(--uma-fs-2xs); line-height: 1; font-weight: 700; color: var(--uma-text-heading); white-space: nowrap; }',
		'.usd-roster-unconf { display: flex; flex-wrap: wrap; gap: var(--uma-sp-1); margin: var(--uma-sp-1) 0 0; padding: 0; list-style: none; }',
		'.usd-roster-unconf li { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs);',
		'  border: 1px dashed var(--uma-border); border-radius: var(--uma-r-tool); padding: 0 var(--uma-sp-2); }',
		// 2層: 上位層＝編成と除外、下位層＝育成ウマ娘・サポートカード。
		// 上位層は見出しを一段強くし、下位層は囲みの地色を沈めて内側に寄せる。
		'.usd-roster-top { display: flex; flex-direction: column; gap: var(--uma-sp-2);',
		'  padding-bottom: var(--uma-sp-3); border-bottom: 2px solid var(--uma-border-strong, var(--uma-border)); }',
		// special（セット単位）では編成のタブが帯にあるので、上位層が空になることが多い。
		// 空のまま下線だけ残すと、ステップのタブの区切り線のすぐ下にもう1本の線が並んで二重に見えるので、中身が無いときは出さない
		'.usd-roster-top:empty { display: none; }',
		'.usd-roster-h--top { font-size: var(--uma-fs-md); line-height: var(--uma-lh-md); }',
		// 下位層は内側へ寄せない（左端を上位層と揃える）。層の見分けは
		// 上位層の下線と、下位層の沈んだ地色の囲みで付ける。
		'.usd-roster-lower { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--uma-sp-3); }',
		'@media (min-width: 720px) { .usd-roster-lower { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); } }',
		'.usd-roster-sub { display: flex; flex-direction: column; gap: var(--uma-sp-2);',
		// 面。枠は太さ 1px を残して透明に・角丸なし（大きさ・場所は変えない）
		'  background: var(--uma-surface-sunken); border: 1px solid transparent; border-radius: 0;',
		'  padding: var(--uma-sp-2-5) var(--uma-sp-3); }',
		'.usd-roster-h--sub { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle);',
		'  font-weight: 600; letter-spacing: .02em; }',
		'.usd-roster-alert { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-danger-text); }',
		'.usd-roster-unconf--alert li { border-color: var(--uma-danger-text); color: var(--uma-danger-text); }',
		// カード・育成ウマ娘を選ぶミニウィンドウ
		'.usd-roster-modal[hidden] { display: none; }',
		// オススメサポの小窓（.usd-modal・80）の上に出すとき。小さな説明の小窓（110）よりは下
		'.usd-roster-modal[data-usd-over="1"] { z-index: 95; }',
		'.usd-roster-modal { position: fixed; inset: 0; z-index: 60; display: flex;',
		'  align-items: center; justify-content: center; padding: var(--uma-sp-3); }',
		'.usd-roster-modal-back { position: absolute; inset: 0; background: rgba(15, 23, 43, 0.4); }',
		'.usd-roster-modal-box { position: relative; z-index: 1; width: min(520px, 100%);',
		'  max-height: min(70vh, 560px); max-height: min(70dvh, 560px); overflow: hidden; display: flex; flex-direction: column; gap: var(--uma-sp-2);',
		'  background: var(--uma-surface); border: 1px solid var(--uma-border);',
		'  border-radius: var(--uma-r-md); padding: var(--uma-card-pad); box-shadow: var(--uma-shadow-lg, 0 10px 30px rgba(0,0,0,.2)); }',
		// 小窓は角なし・暗転の上なので大きな影なし・上に 3px の線（::before で重ねる。大きさ・場所は変えない）
		'.usd-roster-modal-box { border-radius: 0; box-shadow: none; }',
		'.usd-roster-modal-box::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; z-index: 6; pointer-events: none; background: var(--uma-control-mark); }',
		'.usd-roster-modal-head { display: flex; align-items: center; justify-content: space-between; gap: var(--uma-sp-2); }',
		'.usd-roster-hits { overflow-y: auto; }',
		// スキルの説明（ⓘ・長押し）。器は共有の .uma-overlay .uma-popover（css/shell.css）。ここは中身と ⓘ だけ。
		'.usd-info-line { display: flex; align-items: center; gap: var(--uma-sp-1-5); min-width: 0; }',
		'.usd-info-target { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }',
		'.usd-info-btn { flex: none; }',
		'.usd-info-btn::before { content: "i"; font-style: italic; font-family: Georgia, "Times New Roman", serif; }',
		'.usd-info-back { position: fixed; inset: 0; z-index: 110; background: rgba(15, 23, 43, 0.25); }',
		// ダーク: 半透明の黒白のうち、暗い面の上で効かなくなるもの（暗転・hover・反転した面の上の白）
		':root[data-theme="dark"] :is(.usd-modal, .usd-roster-modal-back) { background: var(--uma-scrim); }',
		':root[data-theme="dark"] .usd-info-back { background: rgba(0, 0, 0, .35); }',
		':root[data-theme="dark"] .usd-roster-ghbtn:hover { background: rgba(255, 255, 255, .08); }',
		':root[data-theme="dark"] .usd-tier-tab.active .usd-tier-count { background: rgba(15, 19, 24, .15); }',
		':root[data-theme="dark"] .usd-roster-umabox.usd-roster-pickbox--filled .usd-roster-clearbtn { border-left-color: rgba(15, 19, 24, .28); }',
		':root[data-theme="dark"] .usd-roster-umabox.usd-roster-pickbox--filled .usd-roster-clearbtn:hover { background: rgba(15, 19, 24, .12); }',
		'.usd-info-back[hidden] { display: none; }',
		'.usd-info-body { display: flex; flex-direction: column; gap: var(--uma-sp-2); font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); color: var(--uma-text); overflow-wrap: anywhere; }',
		'.usd-info-body p { margin: 0; }',
		'.usd-info-rarity { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 700; color: var(--uma-text-subtle); }',
		'.usd-info-desc { white-space: pre-line; }',
		'.usd-info-desc--pending { color: var(--uma-text-subtle); }',
		// 小回り・直線コースの対象レース場。補足なので一段小さく、コントラスト比 4.5 以上の色（--uma-text-subtle）
		'.usd-info-course { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		'.usd-info-self { color: var(--uma-text-heading); }',
		// 進化スキルの小窓の関係。進化スキル → └ 金スキル → └ 白スキル。「└」は①の表の前段の白と同じ形。
		// 小さい文字なので、線（└）も文字もコントラスト比 4.5 以上の色（--uma-text-subtle）にする（①の表の薄い色 --uma-text-faint は使わない）
		'.usd-info-evorel { display: flex; flex-direction: column; gap: 2px; }',
		'.usd-info-evorel-row { display: flex; align-items: baseline; gap: 2px; min-width: 0; }',
		'.usd-info-evorel-mark { flex: none; color: var(--uma-text-subtle); font-size: var(--uma-fs-xs); line-height: 1; }',
		'.usd-info-evorel-name { min-width: 0; color: var(--uma-text); }',
		'.usd-roster-line2 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--uma-sp-2); }',
		'.usd-roster-share { font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); color: var(--uma-text-subtle); }',
		'@media (max-width: 600px) { .usd-roster-share { display: none; } }',
		// ───── 本育成パネル ─────
		// 編成のタブ: 1行の横スクロールのチップ。共有 CSS（shell.css の .uma-subtabs）は触らず、このパネルの中だけ上書きする
		'.usd-roster-tabs { display: flex; min-width: 0; }',
		// 名前つきのタブ（①本育成編成と②因子周回で共有の namedTabsHtml）。選んだタブは暗い丸の中に 名前・✎・×、編集中は 入力欄・✓・↩。ボタンは 32px 以上
		'.usd-ntabs { border-bottom: 0; gap: var(--uma-sp-1-5); padding-bottom: 2px; flex-basis: auto; align-items: center; min-width: 0; }',
		'.usd-ntabs .uma-subtab { max-width: 160px; min-width: 0; width: auto; padding: var(--uma-sp-1) var(--uma-sp-2-5); margin-bottom: 0;',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text);',
		'  font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); min-height: 32px; }',
		'.usd-ntabs .uma-subtab:focus-visible { border-radius: var(--uma-r-tool); }',
		'.usd-ntab { flex: none; display: inline-flex; align-items: center; min-height: 32px; border-radius: var(--uma-r-tool); scroll-snap-align: start; }',
		'.usd-ntab--sel { background: var(--uma-control); color: var(--uma-control-text); box-shadow: inset 0 0 0 1px var(--uma-control-edge), var(--uma-control-rim); }',
		'.usd-ntabs .usd-ntab--sel .uma-subtab { background: transparent; border-color: transparent; color: inherit; max-width: 180px; padding-inline-end: var(--uma-sp-1); }',
		'.usd-ntab--edit { background: var(--uma-surface); border: 1px solid var(--uma-control-mark); padding-inline-start: var(--uma-sp-2); }',
		'.usd-ntab-input { width: 150px; max-width: 46vw; min-width: 0; height: 28px; padding: 0 var(--uma-sp-1-5); border: 0; outline: 0; background: transparent;',
		'  color: var(--uma-text-heading); font: inherit; font-size: var(--uma-fs-sm); }',
		'.usd-ntab-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0;',
		'  border-radius: var(--uma-r-tool); background: transparent; color: inherit; font: inherit; font-size: var(--uma-fs-md); line-height: 1; cursor: pointer; }',
		'.usd-ntab-btn:hover:not(:disabled) { background: rgba(127,127,127,.22); }',
		'.usd-ntab-btn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; }',
		'.usd-ntab-btn:disabled { opacity: 1; color: var(--uma-off); cursor: not-allowed; }',
		'.usd-ntab-btn svg { width: 16px; height: 16px; }',
		'.usd-roster-tab--full { opacity: 1; color: var(--uma-text-faint); border-style: dashed; cursor: not-allowed; }',
		'.usd-tm-name-row[hidden] { display: none; }',
		// 育成ウマ娘の欄・サポートカードの欄: 選択欄の中の右端に ×
		'.usd-roster-h--withinfo { display: flex; align-items: center; gap: var(--uma-sp-1-5); }',
		'.usd-roster-pickbox { display: flex; align-items: stretch; min-width: 0; min-height: 36px;',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); overflow: hidden; }',
		'.usd-roster-pickbox.usd-roster-card--typed { background: var(--usd-card-bg); border-color: var(--usd-card-border); }',
		'.usd-roster-pickbtn { flex: 1 1 auto; min-width: 0; padding: var(--uma-sp-1-5) var(--uma-sp-2); border: 0; background: transparent; color: inherit;',
		'  font: inherit; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600; text-align: left; cursor: pointer;',
		'  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		// 名前の前のバッジ: 名前は省略記号で切る。バッジは表の列見出しと同じ部品（.usd-roster-legend-no / .usd-roster-umamark）
		'.usd-roster-pickbtn { display: flex; align-items: center; gap: var(--uma-sp-1); }',
		'.usd-roster-pickname { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-roster-pickbtn .usd-roster-legend-no, .usd-roster-pickbtn .usd-roster-umamark { flex: none; }',
		'.usd-roster-slot .usd-roster-legend-no { min-width: 16px; font-size: var(--uma-fs-2xs); line-height: 1.3; }',
		// 375px の3列では名前に残る幅が小さいので、カードの欄だけ余白と × の幅を詰める（名前の全文は title と aria-label）
		'.usd-roster-slot .usd-roster-pickbtn { padding-inline: var(--uma-sp-1-5) var(--uma-sp-0-5); gap: 3px; }',
		'.usd-roster-slot .usd-roster-clearbtn { width: 28px; }',
		// 育成ウマ娘の欄: 欄の右隣に（i）。選んだ状態は白文字・黒背景（選んでいるタブと同じ暗い色のトークン）。× は欄の中の右端のまま
		'.usd-roster-umarow { display: flex; align-items: center; gap: var(--uma-sp-1-5); min-width: 0; }',
		'.uma-btn.usd-roster-recommend { flex: none; white-space: nowrap; font-size: 12px; font-weight: 700; padding: 0 8px; min-height: 0; align-self: stretch; border-radius: var(--uma-r-tool); }',
		'.usd-roster-umabox { flex: 1 1 auto; }',
		// 育成ウマ娘のタイル（◇・名前・i・×）は、角丸だけ①のカードのタイル（.usd-out-card）に合わせる
		'.usd-roster-pickbox.usd-roster-umabox { border-radius: var(--uma-r-tool); }',
		'.usd-roster-umainfo { flex: none; width: 28px; height: 28px; }',
		'.usd-roster-umabox.usd-roster-pickbox--filled { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-roster-umabox.usd-roster-pickbox--filled .usd-roster-pickbtn { color: var(--uma-control-text); }',
		'.usd-roster-umabox.usd-roster-pickbox--filled .usd-roster-clearbtn { color: var(--uma-control-text); border-left-color: rgba(255,255,255,.28); }',
		'.usd-roster-umabox.usd-roster-pickbox--filled .usd-roster-clearbtn:hover { background: rgba(255,255,255,.16); color: var(--uma-control-text); }',
		'.usd-roster-pickbox.usd-roster-card--typed .usd-roster-pickbtn { color: var(--usd-card-text); }',
		'.usd-roster-pickbox:not(.usd-roster-pickbox--filled) .usd-roster-pickbtn { color: var(--uma-text-subtle); font-weight: 500; }',
		'.usd-roster-clearbtn { flex: none; width: 32px; min-height: 32px; padding: 0; border: 0; border-left: 1px solid var(--uma-border);',
		'  background: transparent; color: var(--uma-text-subtle); font: inherit; font-size: var(--uma-fs-md); line-height: 1; cursor: pointer; }',
		'.usd-roster-clearbtn:hover { background: var(--uma-surface-muted); color: var(--uma-text-heading); }',
		'.usd-roster-slots { gap: var(--uma-sp-1-5); }',
		// ①の帯。1行に収まる幅では1行（左から 合計・進化・勉強家 切れ者 覚醒Lv5・↺）。収まらない幅だけ fitBand が --two を付け、
		// 1行目＝合計・勉強家 切れ者 覚醒Lv5・↺、2行目＝進化（左）にする。横スクロール・フェードは使わない（ボタンが切れない）
		'.usd-roster-sumrow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-1) var(--uma-sp-2); min-width: 0; }',
		'.usd-roster-sumtext { flex: none; display: inline-flex; align-items: center; min-height: 28px; padding: 0 2px; border: 0; border-radius: var(--uma-r-tool); background: transparent; color: inherit; font: inherit; cursor: pointer; }',
		'.usd-roster-sumtext:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-evo-wrap { flex: none; display: inline-flex; align-items: center; gap: var(--uma-sp-1); }',
		// 見た目の高さは帯のほかのボタン（合計の文字・勉強家など・育成ウマ娘の選択欄）と同じ 28px。
		// 押せる範囲は透明な ::before で上下に 8px ずつ広げて 44px を保つ（帯の行の高さは増やさない）
		'.usd-evo-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 4px; box-sizing: border-box; height: 28px; padding: 0 var(--uma-sp-3); border: 2px solid var(--evo-edge-on); border-radius: var(--uma-r-tool);',
		'  background: var(--evo-btn-bg); color: var(--evo-text); font: inherit; line-height: 1; white-space: nowrap; cursor: pointer; }',
		'.usd-evo-btn::before { content: ""; position: absolute; left: -2px; right: -2px; top: -10px; bottom: -10px; }',
		'.usd-evo-btn b { font-size: 14px; font-weight: 700; }',
		'.usd-unsel-btn { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 28px; padding: 0; border: 0; background: none; cursor: pointer; }',
		'.usd-unsel-btn i { box-sizing: border-box; min-width: 16px; height: 16px; padding: 0 3px; border-radius: 8px; background: #c62828; color: #fff; font: 900 11px/16px sans-serif; }',
		'.usd-unsel-btn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-unsel-btn::before { content: ""; position: absolute; inset: -8px -4px; }',
		// 赤い丸がある間だけ左右の余白を詰めて、合計の段を1行に保つ
		'@media (max-width: 720px) { .usd-roster-sumrow:has(.usd-unsel-btn) .usd-evo-wrap { gap: 2px; } .usd-roster-sumrow:has(.usd-unsel-btn) .usd-evo-btn { padding: 0 3px; } .usd-roster-sumrow:has(.usd-unsel-btn) .usd-roster-sumbtns { gap: 1px; } .usd-roster-sumrow:has(.usd-unsel-btn) .usd-roster-togglebtn { padding-inline: 1px; } }',
		'.usd-unsel-who { display: flex; align-items: center; gap: 6px; margin: 14px 0 6px; font-weight: 700; font-size: 14px; color: var(--uma-text-heading); }',
		'.usd-ev-panes.usd-unsel-list { display: block; }',
		'.usd-use { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; margin: 12px 0 0; }',
		'.usd-use label { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; }',
		'.usd-use-in { width: 104px; height: 40px; padding: 0 8px; border: 1px solid var(--uma-text-heading); background: var(--uma-surface, transparent); color: inherit; font-size: 16px; }',
		'.usd-use-out { font-weight: 700; font-size: 15px; }',
		'.usd-use-out--lack, .usd-setbar-lack { color: var(--usd-skill-debuff-text, #b3261e); }',
		'.usd-setbar-lack { font-size: 11px; }',
		// 新しい画面（data-ui）には出さない。元の画面に戻したら、そのまま見える
		'html[data-ui] .usd-unsel-btn, html[data-ui] .usd-setbar-lack, html[data-ui] .usd-use { display: none; }',
		'.usd-evo-btn span { font-size: 12px; font-weight: 400; }',
		'.usd-evo-btn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 2px; }',
		'.usd-evo-bang { flex: none; width: 22px; height: 22px; min-width: 22px; padding: 0; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; line-height: 1; }',
		'.usd-roster-sumbtns { flex: 0 1 auto; min-width: 0; margin-left: auto; display: flex; flex-wrap: wrap; gap: var(--uma-sp-1); }',
		'.usd-roster-sumbtns > * { flex: none; white-space: nowrap; }',
		'.usd-roster-sumbreak { display: none; }',
		'.usd-roster-sumrow--two .usd-roster-sumtext { order: 1; }',
		'.usd-roster-sumrow--two .usd-roster-sumbtns { order: 2; }',
		'.usd-roster-sumrow--two .usd-reset-btn { order: 3; }',
		'.usd-roster-sumrow--two .usd-roster-sumbreak { display: block; order: 4; flex: 0 0 100%; height: 0; }',
		'.usd-roster-sumrow--two .usd-evo-wrap { order: 5; }',
		// 進化の選択画面。色は --evo- の変数。スマホは下から出るシート（共有の .uma-popover の作り。高さは dvh）
		// ①の表の側の作りに合わせる。細い枠・14px の見出し・11.5px の操作部品・金スキルと進化の行は表の行と同じ作り（地＋左 4px の縦バー）。
		// 閉じるは本文の下に貼り付く（.usd-evo-footer）。選べない進化先の行は無効（.usd-evo-target--off。中立のグレー）
		'.usd-evo-pop { background: var(--evo-sheet-bg); color: var(--evo-sheet-text); border: 1px solid var(--usd-ui-line, var(--evo-sheet-edge)); max-height: 88vh; max-height: min(88dvh, 760px); }',
		'@media (min-width: 641px) { .usd-evo-pop { width: min(92vw, 560px); } }',
		'.usd-evo-pop .uma-popover-head { border-bottom-color: var(--evo-sheet-edge); padding-top: 7px; padding-bottom: 7px; }',
		'.usd-evo-pop .uma-popover-title { color: var(--evo-sheet-text); font-size: 14px; line-height: 20px; font-weight: 500; }',
		// ×は見た目を小さく（18px の字）、押せる範囲は 44px のまま（上下は見出しの外へはみ出させ、見出しの高さを増やさない）
		'.usd-evo-pop .uma-popover-close { width: 44px; height: 44px; margin: -12px -4px -12px 0; font-size: 18px; line-height: 1; color: var(--evo-sheet-text); }',
		'.usd-evo-pop .uma-popover-body { padding: var(--uma-sp-2) var(--uma-sp-2) 0; }',
		'.usd-evo { display: flex; flex-direction: column; gap: var(--uma-sp-1-5); color: var(--evo-sheet-text); }',
		'.usd-evo-tabs { display: flex; gap: var(--uma-sp-1-5); }',
		'.usd-evo-tab { min-height: 28px; padding: 0 var(--uma-sp-3); font-size: 11.5px; }',
		'.usd-evo-cond { margin: 0; font-size: 11.5px; line-height: 1.4; color: var(--evo-sheet-text); }',
		'.usd-evo-subhead { margin: var(--uma-sp-1) 0 0; font-size: 12px; line-height: 1.3; font-weight: 500; }',
		'.usd-evo-group { display: flex; flex-direction: column; gap: 0; padding: 0; border: 1px solid var(--evo-sheet-edge); border-radius: var(--uma-r-tool); overflow: hidden; background: var(--evo-group-bg); }',
		// 元の金スキルの行は押せないので 44px にしない。
		// 押せる行（進化先・進化しない）は 44px 以上のまま（ラジオ・チェックは行の左で縦の中央）
		// 金スキルの見出し: ①の表の金スキルの行と同じ作り（地＝--uma-gold-row-bg〔無ければ --uma-stitch-soft〕・左 4px の縦バー＝--uma-gold-row-bar〔ページが持つときだけ〕）
		'.usd-evo-base { display: flex; align-items: center; box-sizing: border-box; min-height: 28px; padding: 5px var(--uma-sp-2); border-left: 4px solid var(--uma-gold-row-bar, transparent);',
		'  background: var(--uma-gold-row-bg, var(--uma-stitch-soft)); color: var(--uma-gold-row-text, inherit); }',
		// 進化先の行: ①の表の進化の行と同じ作り（進化色のグラデーション・左 4px の縦バー＝--evo-edge-on）。選んでいる行は内側 2px の枠（ほかの操作部品の「選択中」と同じ）
		'.usd-evo-target, .usd-evo-none { display: flex; align-items: flex-start; gap: var(--uma-sp-2); box-sizing: border-box; padding: 6px var(--uma-sp-2); border-top: 1px solid var(--evo-sheet-edge); cursor: pointer; }',
		'.usd-evo-target { border-left: 4px solid var(--evo-edge-on); background: linear-gradient(90deg, var(--evo-from), var(--evo-mid), var(--evo-to)); color: var(--evo-text); }',
		'.usd-evo-target--on, .usd-evo-none--on { box-shadow: inset 0 0 0 2px var(--usd-ui-sel, var(--evo-edge-on)); }',
		// 選べない進化先: 中立のグレーの地・グレーの左バー。ラジオは無効で、行全体を押せない
		'.usd-evo-target--off { border-left-color: var(--evo-off-bar); background: var(--evo-off-bg); color: var(--evo-off-text); cursor: default; pointer-events: none; }',
		// 「進化しない」: 1行の細い行・中立の地。いつでも選べる
		'.usd-evo-none { align-items: center; min-height: 30px; padding-top: 4px; padding-bottom: 4px; border-left: 4px solid var(--evo-none-edge); background: var(--evo-none-bg); color: var(--evo-none-text); }',
		'.usd-evo-target input, .usd-evo-none input { flex: none; width: 16px; height: 16px; margin: 1px 0 0; accent-color: var(--evo-edge-on); }',
		'.usd-evo-none input { margin-top: 0; }',
		'.usd-evo-text { display: flex; flex-direction: column; min-width: 0; gap: 2px; }',
		'.usd-evo-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--uma-sp-1-5); min-width: 0; }',
		'.usd-evo-name { font-size: 13px; line-height: 1.3; font-weight: 500; overflow-wrap: anywhere; }',
		'.usd-evo-sub { font-size: 11px; line-height: 1.3; overflow-wrap: anywhere; }',
		'.usd-evo-desc { font-size: 11.5px; line-height: 1.45; white-space: normal; overflow-wrap: anywhere; }',
		// 選べなくしている条件の語の強調: 赤字＋点線の下線（色だけに頼らない）。直後に画面に出さない文字（.usd-evo-sr）
		'.usd-evo-ng { color: var(--uma-danger-text); font-weight: 500; text-decoration: underline dotted; text-decoration-thickness: 1.5px; text-underline-offset: 3px; }',
		'.usd-evo-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }',
		'.usd-evo-warn { margin: 0; font-size: 12px; line-height: 1.4; font-weight: 500; color: var(--evo-warn); }',
		// 閉じる: 見た目は高さ 32px。押せる範囲は 44px（上下に 6px ずつ広げる）。本文だけがスクロールし、閉じるは下に貼り付く
		'.usd-evo-footer { position: sticky; bottom: 0; z-index: 1; margin: 0 calc(-1 * var(--uma-sp-2)); padding: var(--uma-sp-1-5) var(--uma-sp-2); background: var(--evo-sheet-bg); border-top: 1px solid var(--evo-sheet-edge); }',
		'.usd-evo-close { position: relative; width: 100%; min-height: 32px; height: 32px; padding: 0; font-size: 12px; justify-content: center; }',
		'.usd-evo-close::after { content: ""; position: absolute; left: 0; right: 0; top: calc(-1 * var(--uma-sp-1-5)); bottom: calc(-1 * var(--uma-sp-1-5)); }',
		'.usd-roster-togglebtn { font: inherit; font-size: 11px; line-height: 1.2; font-weight: 600; padding: var(--uma-sp-1) var(--uma-sp-1-5); min-height: 28px;',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text); cursor: pointer; white-space: nowrap; }',
		'.usd-roster-togglebtn[aria-pressed="true"] { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-roster-togglebtn:disabled { color: var(--uma-text-faint); border-style: dashed; cursor: not-allowed; }',
		// 絞り込みの行: 距離・脚質・バ場の3つのセレクトを1行に
		'.usd-roster-filterrow { display: flex; flex-wrap: nowrap; gap: var(--uma-sp-1-5); min-width: 0; }',
		'.usd-roster-filter { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 0; }',
		'.usd-roster-filterlabel { font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); color: var(--uma-text-subtle); font-weight: 600; }',
		'.usd-roster-filtersel.usd-roster-filtersel--on { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-roster-filtersel option { background: var(--uma-surface); color: var(--uma-text); }',
		'.usd-roster-filtersel { width: 100%; min-width: 0; padding: var(--uma-sp-1) var(--uma-sp-1-5); font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); }',
		// レースで固定している軸: 選んだ形の濃色のまま押せない（色だけで示す。opacity は使わない）＋左に小さな錠の印
		'.usd-roster-filter--locked { position: relative; }',
		'.usd-roster-filter--locked .usd-roster-filtersel { padding-left: 17px; cursor: default; }',
		'.usd-roster-filter--locked .usd-roster-filtersel:disabled { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); opacity: 1; }',
		'.usd-roster-filterlock { position: absolute; left: 5px; top: 50%; transform: translateY(-50%); pointer-events: none; fill: var(--uma-control-text); color: var(--uma-control-text); }',
		// 表: 名前と Pt は1行（nowrap）で、セルの中だけ横に送る
		'.usd-roster-namescroll { display: flex; align-items: center; gap: var(--uma-sp-1-5); min-width: 0; width: 100%; white-space: nowrap;',
		'  overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain; }',
		'.usd-roster-namescroll::-webkit-scrollbar { display: none; }',
		'.usd-roster-namescroll > * { flex: none; }',
		'.usd-roster-skillname--btn { font: inherit; font-weight: 700; color: var(--uma-text-heading); background: transparent; border: 0; padding: 0; cursor: pointer;',
		'  text-decoration: underline; text-decoration-color: var(--uma-border-strong); text-underline-offset: 2px; min-height: 28px; }',
		'.usd-roster-skillname--btn:hover { text-decoration-color: currentColor; }',
		'.usd-roster-gc--none { color: var(--uma-text-subtle); font-weight: 400; }',
		// 列見出し: 2行。上＝バッジ／！（選ぶ必要のあるイベントがあるカードは押せるボタン）、下＝漏斗（並べ替え。28px 以上）
		'.usd-roster-ghbtns { display: flex; flex-direction: column; align-items: center; gap: 2px; }',
		'.usd-roster-ghbtn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0;',
		'  border: 0; border-radius: var(--uma-r-tool); background: transparent; color: inherit; font: inherit; font-size: var(--uma-fs-xs); line-height: 1; cursor: pointer; }',
		'.usd-roster-ghbtn:hover { background: rgba(0,0,0,.08); }',
		'.usd-roster-ghbtn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; }',
		'.usd-roster-funnel { display: block; width: 16px; height: 16px; }',
		'.usd-roster-funnel path { fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linejoin: round; }',
		'.usd-roster-ghbtn[aria-pressed="true"] .usd-roster-funnel path { fill: currentColor; }',
		// 押せるバッジ（イベントを選ぶ）。ボタンだとひと目で分かる見た目：枠と軽い影・押したときの沈み・フォーカスの輪。押せる範囲は見た目より広く取る
		'.usd-roster-evbtn { position: relative; padding: 0; background: var(--uma-surface); color: var(--uma-text-heading); font: inherit; line-height: inherit; font-weight: 700; cursor: pointer; box-shadow: 0 1px 2px rgba(15, 23, 42, .4); }',
		'.usd-roster-evbtn::after { content: ""; position: absolute; inset: -6px -4px; }',
		// サポカの6列の見出し: 種別アイコンだけ。押せる範囲は高さ44px×列の幅（細い無彩色の輪）。押すとメニュー（イベントを選ぶ・並べ替え）
		'.usd-gh-menu { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; max-width: 56px; min-width: 0; height: 44px; min-height: 44px; margin: 0 auto; padding: 0;',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: transparent; color: inherit; font: inherit; cursor: pointer; }',
		'.usd-gh-menu:hover { background: rgba(0,0,0,.06); }',
		':root[data-theme="dark"] .usd-gh-menu:hover { background: rgba(255, 255, 255, .08); }',
		'.usd-gh-menu:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; }',
		'.usd-gh-menu[data-sorted="1"] { background: var(--uma-surface-muted); box-shadow: inset 0 -3px 0 var(--uma-text-heading); }',
		'.usd-gh-bang { position: absolute; left: -4px; top: -5px; box-sizing: border-box; min-width: 13px; height: 13px; border-radius: var(--uma-r-full); background: var(--uma-danger-text); color: var(--uma-text-inverse); font-size: 10px; line-height: 13px; font-weight: 700; text-align: center; pointer-events: none; }',
		'.usd-card-icobox--head .usd-roster-resdot { top: -4px; right: -3px; }',
		'.usd-gh-empty { display: block; width: 24px; height: 24px; box-sizing: border-box; border: 1px dashed var(--uma-border-strong); border-radius: var(--uma-r-tool); opacity: .6; }',
		// 種別が決まらないカードの見出し（正常なデータでは出ない）: 無彩色のボタンにカード名の先頭1文字だけ（新しい絵柄・番号の丸は作らない）
		'.usd-gh-fallback { display: block; width: 24px; height: 24px; color: var(--uma-text-heading); font-size: var(--uma-fs-sm); line-height: 24px; font-weight: 700; text-align: center; }',
		'.usd-colmenu-item[aria-pressed="true"] { background: var(--uma-surface-muted); border-color: var(--uma-text-heading); }',
		'.usd-roster-resdot { position: absolute; top: -4px; right: -4px; width: 8px; height: 8px; box-sizing: border-box; border-radius: var(--uma-r-full);',
		'  background: var(--usd-dot-fill); border: 1.5px solid var(--usd-dot-ring); pointer-events: none; }',
		'.usd-roster-evbtn:active { transform: translateY(1px); box-shadow: none; }',
		'.usd-roster-evbtn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 2px; }',
		// 育成ウマ娘のイベントのボタン（この規則を使う部品は今は無い。列見出しはサポカと同じ .usd-gh-menu）
		'.usd-roster-evbtn--uma { display: inline-flex; align-items: center; justify-content: center; }',
		'.usd-roster-evbtn--alert { background: var(--uma-danger-text); border-color: var(--uma-danger-text); color: var(--uma-text-inverse); }',
		// 進化のボタンの隣の「！」（確認が必要）は橙（列見出しの「！」は赤のまま）
		'.usd-evo-bang.usd-roster-evbtn--alert { background: #d97706; border-color: #d97706; color: #fff; }',
		// 金スキルの行: 淡い金の地（結合画像の琥珀と同じトークン）。名前は読める濃さのまま
		// 行の色分け。色は core の中のこの変数にまとめる（共有の tokens／common／shell は触らない）。
		// 地の優先は 固有 > 金 > 回復（CSS の並び順で決める＝回復 → 金 → 固有）、文字の優先は 回復 > デバフ > パッシブ（JS が1つだけクラスを付ける）。
		// 文字と地の組み合わせは、すべてコントラスト比 4.5 以上（検査が実際の色で見る）
		// 固有スキルの行の色（--usd-skill-unique-*）は、入口の「オススメサポ」のボタンも読むので :root に置いてある
		// イベントの小窓の一覧（.usd-ev-panes）も同じ変数で、回復・デバフ・緑の文字の色を①と同じにする
		// スキル名の共通様式（回復・デバフ・パッシブの文字の色を②のパネル・オススメサポ・緑スキル・③の表などにも付ける）ため、文字の色の変数は :root に置く
		':root { --usd-skill-heal-bg: #e6f3fd; --usd-skill-heal-text: #0b5fa5; --usd-skill-passive-text: #1b7a3a; --usd-skill-debuff-text: #b3261e; --usd-skill-pt-text: #546580; }',
		// スキル名の列見出しの種類のアイコンと漏斗。アイコンの色は変数（ダークモードで差し替える）
		'.usd-roster-grid { --usd-tone-icon-heal: #2a7fd4; --usd-tone-icon-debuff: #d4363f; --usd-tone-icon-fg: #ffffff; --usd-tone-icon-passive: var(--uma-green-skill); --usd-tone-icon-circle: var(--uma-text-heading); }',
		// ダーク: 種類の色は色相を保って明るい側へ（回復＝青・パッシブ＝緑・デバフ＝赤。Pt は淡い灰）。アイコンの地は中間の濃さで、記号は暗い色
		':root[data-theme="dark"] { --usd-skill-heal-bg: #172a40; --usd-skill-heal-text: #7cbcff; --usd-skill-passive-text: #6fdc95; --usd-skill-debuff-text: #ff8f87; --usd-skill-pt-text: #b6c2d4; }',
		// ②のパネルの地（右端 #dcdeee のグラデーション）の上では、緑（パッシブ）だけ 4.5 に届かない（4.04）ので、同じ色相で少し濃くする（4.67）。ダークはそのまま（4.5 以上）
		'.usd-panel { --usd-skill-passive-text: #196f35; }',
		':root[data-theme="dark"] .usd-panel { --usd-skill-passive-text: #6fdc95; }',
		':root[data-theme="dark"] .usd-roster-grid { --usd-tone-icon-heal: #4a9ef5; --usd-tone-icon-debuff: #f0605f; --usd-tone-icon-fg: #0f1318; }',
		'.usd-roster-gh.usd-roster-gh--skill { gap: 2px; padding-right: 3px; }',   // 右の余白 3px（枠の塊が列の右の線に付かないように）
		'.usd-roster-ghtitle { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		// 漏斗の押せる範囲はメンバーの列と同じ 24px 以上。3つを名前の右に収めるため、隣どうしを少し重ねて並べる（間隔 22px。320px は 18px）
		'.usd-roster-tones { flex: none; display: flex; align-items: flex-end; margin-left: auto; }',
		// アイコンと漏斗の塊（.usd-roster-tonebox）の範囲全体が並べ替えの入口。入口は塊の左端（静的な位置）から、
		// アイコンの範囲の幅（--usd-tones-w。漏斗の場所4つ分: 375px 24×4−7×3＝75・641px 以上 28×4＝112・374px 以下 24×4−8×3＝72）× 列見出しのセル（sticky＝入口の基準）の上下いっぱい
		'.usd-roster-tonebox { flex: none; display: flex; margin-left: auto; --usd-tones-w: 75px; }',
		// アイコンと漏斗の塊（＝並べ替えの入口）を細い枠と地で囲み、押せる範囲が1つだと分かるようにする。
		// 枠は入口のボタンの内側の影（大きさ・場所は変えない。上下は 2px ずつ内側＝高さ 44px）。地の上にアイコンを重ねるため、アイコンの段を前に出し、押すのは入口が受ける
		'.usd-roster-tonebox > .usd-roster-tones { margin-left: 0; position: relative; z-index: 2; pointer-events: none; }',
		'.usd-roster-toneentry { position: absolute; top: 2px; bottom: 2px; z-index: 1; width: var(--usd-tones-w); margin: 0; padding: 0; border: 0; background: var(--uma-surface); box-shadow: inset 0 0 0 1px var(--uma-rule-strong); cursor: pointer; border-radius: var(--uma-r-tool); }',
		'.usd-roster-toneentry:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; }',
		// アイコンごとの漏斗の場所は見えない形で残す（アイコンの位置を保つ）。見える漏斗は1つだけ、4つのアイコンの幅の真ん中の下の段
		'.usd-roster-tonegap { visibility: hidden; }',
		'.usd-roster-tonefunnel { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); pointer-events: none; }',
		'.usd-roster-tonefunnel[data-on="1"] .usd-roster-funnel path { fill: currentColor; }',
		// 並べている種類のアイコンの印（ベースカラーの枠）
		'.usd-roster-toneicon.usd-roster-toneicon--on { outline: 2px solid var(--uma-control-mark); outline-offset: 1px; border-radius: var(--uma-r-tool); }',
		// 並べ替えの小窓。選択肢は高さ 44px。アイコンの色は列見出しと同じ変数
		'.usd-sort-list { display: flex; flex-direction: column; gap: 6px;',
		'  --usd-tone-icon-heal: #2a7fd4; --usd-tone-icon-debuff: #d4363f; --usd-tone-icon-fg: #ffffff; --usd-tone-icon-passive: var(--uma-green-skill); --usd-tone-icon-circle: var(--uma-text-heading); }',
		':root[data-theme="dark"] .usd-sort-list { --usd-tone-icon-heal: #4a9ef5; --usd-tone-icon-debuff: #f0605f; --usd-tone-icon-fg: #0f1318; }',
		'.usd-sort-opt { display: flex; align-items: center; gap: 8px; min-height: 44px; box-sizing: border-box; padding: 6px 12px; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool);',
		'  background: var(--uma-surface); cursor: pointer; color: var(--uma-text-heading); font-weight: 600; }',
		'.usd-sort-opt input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--uma-control); }',
		'.usd-sort-opt[data-on="1"] { border-color: var(--uma-control-mark); box-shadow: inset 0 0 0 1px var(--uma-control-mark); background: var(--uma-control-soft); }',
		'.usd-sort-opt[data-disabled="1"] { color: var(--uma-text-faint); cursor: not-allowed; }',
		'.usd-sort-opt .usd-roster-toneicon { flex: none; }',
		'.usd-roster-tone { display: flex; flex-direction: column; align-items: center; gap: 2px; }',
		'.usd-roster-tone + .usd-roster-tone { margin-left: -7px; }',
		'.usd-roster-toneicon { display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 14px; border-radius: var(--uma-r-tool); }',
		'.usd-roster-toneicon--heal { background: var(--usd-tone-icon-heal); color: var(--usd-tone-icon-fg); }',
		'.usd-roster-toneicon--debuff { background: var(--usd-tone-icon-debuff); color: var(--usd-tone-icon-fg); }',
		'.usd-roster-toneicon--passive { color: var(--usd-tone-icon-passive); }',
		'.usd-roster-toneicon--circle { color: var(--usd-tone-icon-circle); }',
		'.usd-roster-toneicon .usd-roster-tonesvg { display: block; width: 10px; height: 10px; stroke-width: 2.4; }',
		'.usd-roster-toneicon--passive .usd-roster-tonesvg { width: 14px; height: 14px; stroke-width: 2.2; }',
		'.usd-roster-toneicon--circle .usd-roster-tonesvg { width: 14px; height: 14px; stroke-width: 2.2; }',
		'.usd-roster-ghbtn.usd-roster-tonebtn { width: 24px; }',
		// スマホより広い幅（641px 以上）は、メンバーの列の漏斗と同じ 28px（重ねない）
		'@media (min-width: 641px) { .usd-roster-ghbtn.usd-roster-tonebtn { width: 28px; } .usd-roster-tone + .usd-roster-tone { margin-left: 0; } .usd-roster-tonebox { --usd-tones-w: 112px; } }',
		// 320px（360px 未満）: 「スキル名」が切れないように、漏斗どうしの重なり・左右の余白・文字を少し詰める
		// ◎を含めて4つ並べるので、重なりを -7px にし、360px 台は余白と文字を詰める
		'@media (max-width: 374px) { .usd-roster-gh.usd-roster-gh--skill { padding-left: 2px; padding-right: 0; gap: 1px; } .usd-roster-tone + .usd-roster-tone { margin-left: -8px; } .usd-roster-tonebox { --usd-tones-w: 72px; } .usd-roster-ghtitle { font-size: 10px; } }',
		// 「レース指定なし／本育成編成なし」の②の星取表は◎を出さないので、入口の範囲をアイコン3つ分にする
		'.usd-roster-tonebox.usd-roster-tonebox--nocircle { --usd-tones-w: 58px; }',
		'@media (min-width: 641px) { .usd-roster-tonebox.usd-roster-tonebox--nocircle { --usd-tones-w: 84px; } }',
		'@media (max-width: 374px) { .usd-roster-tonebox.usd-roster-tonebox--nocircle { --usd-tones-w: 56px; } }',
		// 640px 以下（このツールで小窓を下から出す境目）は「スキル名」を出さず、枠の塊を列の中央に置く。
		// 列の見出しの aria-label は「スキル名」のまま
		'@media (max-width: 640px) { .usd-roster-ghtitle { display: none; } .usd-roster-gh.usd-roster-gh--skill { justify-content: center; padding: 0 2px; } .usd-roster-gh--skill > .usd-roster-tonebox { margin-left: auto; margin-right: auto; } }',
		// 回復の行の地は白のまま（名前の青だけで示す＝緑・デバフと同じ扱い）。--usd-skill-heal-bg は使っていない
		'.usd-roster-grow--gold > .usd-roster-gc { background: var(--uma-gold-row-bg, var(--uma-stitch-soft)); color: var(--uma-gold-row-text, inherit); }',
		// 金スキルの行の左端の帯（ページが --uma-gold-row-bar を持つときだけ。既定は無し）
		'.usd-roster-grow--gold > .usd-roster-gc--name { box-shadow: inset 4px 0 0 var(--uma-gold-row-bar, transparent); }',
		'.usd-roster-grow--gold > .usd-roster-gc--uma { background: var(--uma-gold-row-bg, var(--uma-stitch-soft)); }',
		// 固有スキル: 行全体を左から右へ 淡い緑 → 空色 → 淡いピンク のグラデーション（ゲームの固有スキルの虹色の枠の印象）。
		// 行は display: contents なので、この行だけ箱にして列を引き継ぐ（subgrid）
		'.usd-roster-grow--unique { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid;',
		'  background: linear-gradient(90deg, var(--usd-skill-unique-from), var(--usd-skill-unique-mid), var(--usd-skill-unique-to));',
		'  }',
		'.usd-roster-grow--unique > .usd-roster-gc, .usd-roster-grow--unique > .usd-roster-gc--uma { background: transparent; }',
		// 左の縦バー（名前のセルの左端 4px）は金スキルの行と同じ作り。ライトは --usd-skill-unique-edge、ダークはページが --usd-unique-row-bar で渡す
		'.usd-roster-grow--unique > .usd-roster-gc--name { box-shadow: inset 4px 0 0 var(--usd-unique-row-bar, var(--usd-skill-unique-edge)); }',
		// 進化させた金スキルの行: 固有スキルの行と同じ作り（行を箱にして列を引き継ぐ）で、進化先の面（左→右のグラデーション）。名前の文字は進化先の文字色
		'.usd-roster-grow--evo { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid;',
		'  background: linear-gradient(90deg, var(--evo-from), var(--evo-mid), var(--evo-to));',
		'  color: var(--evo-text); }',
		'.usd-roster-grow--evo > .usd-roster-gc--name { box-shadow: inset 4px 0 0 var(--evo-edge-on); }',
		'.usd-roster-grow--evo > .usd-roster-gc, .usd-roster-grow--evo > .usd-roster-gc--uma { background: transparent; color: var(--evo-text); }',
		'.usd-roster-grow--evo .usd-roster-skillname, .usd-roster-grow--evo .usd-roster-pt:not(.usd-roster-pt--ref) { color: var(--evo-text); }',
		'.usd-roster-grow--evo .usd-roster-got { border-color: var(--evo-text); }',
		// 得られる●の行の Pt の文字は、金・回復・固有の地の上で 4.5 以上になる少し濃い色にする（薄い△の参考値はそのまま）
		'.usd-roster-grow--gold:not(.usd-roster-grow--off) .usd-roster-pt:not(.usd-roster-pt--ref),',
		'  .usd-roster-grow--unique:not(.usd-roster-grow--off) .usd-roster-pt:not(.usd-roster-pt--ref) { color: var(--usd-skill-pt-text); }',
		'.usd-roster-skillname--heal { color: var(--usd-skill-heal-text); }',
		'.usd-roster-skillname--debuff { color: var(--usd-skill-debuff-text); }',
		'.usd-roster-skillname--passive { color: var(--usd-skill-passive-text); }',
		// 前段の白スキルの行（金スキルの直下に動かしたもの）: 字下げせず、名前の先頭に薄い色の「└」を付ける（行頭は揃える）
		'.usd-roster-prevmark { flex: none; color: var(--uma-text-faint); font-size: var(--uma-fs-xs); line-height: 1; margin-right: 1px; }',
		// × の確認の小窓
		'.usd-roster-modal-box--confirm { width: min(360px, 100%); }',
		'.usd-roster-confirm-text { margin: 0; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-md); color: var(--uma-text-heading); }',
		'.usd-roster-confirm-btns { justify-content: flex-end; }',
		// イベントを選ぶ小窓
		'.usd-roster-event { display: flex; flex-direction: column; gap: var(--uma-sp-1); padding: var(--uma-sp-2) 0; border-top: 1px solid var(--uma-border); }',
		// 小窓の行の点。列見出しの点と同じ大きさ・同じ色。見出しの右に置くが、幅は取らない（左の余白 4px を右の負の余白で打ち消す）ので、折り返しも行の高さも変わらない
		'.usd-roster-rowdot { display: inline-block; width: 8px; height: 8px; box-sizing: border-box; margin: 0 -12px 0 4px; vertical-align: middle; border-radius: var(--uma-r-full);',
		'  background: var(--usd-dot-fill); border: 1.5px solid var(--usd-dot-ring); pointer-events: none; }',
		'.usd-roster-srnote { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }',
		'.usd-roster-eventtitle { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 700; color: var(--uma-text-heading); }',
		// 条件文（育成ウマ娘のイベント）。小さな灰色で折り返して全文。色はトークンで参照する（値は書かない）
		'.usd-roster-eventcond, .usd-roster-acquirenote { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); white-space: normal; overflow-wrap: anywhere; }',
		// 読み取り専用のイベントの得るスキル。選択肢の枠を付けない地の文
		'.usd-roster-infoskills { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text); overflow-wrap: anywhere; }',
		'.usd-roster-autotag { display: inline-block; font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); font-weight: 600; padding: 0 var(--uma-sp-1-5);',
		'  border-radius: var(--uma-r-tool); background: var(--uma-surface-muted); color: var(--uma-text-subtle); vertical-align: middle; }',
		// 「自動」の札だけ: 薄い黄の塗り・茶の文字・黄の枠・小さな角。「確定」は上のまま。大きさは同じ（枠は内側の影）
		'.usd-roster-autotag--auto { background: var(--uma-warn-bg); color: var(--uma-warn-text); box-shadow: inset 0 0 0 1px var(--uma-warn-border); border-radius: var(--uma-r-tool); }',
		// 取得できるスキルの一覧の名前に付ける「自動」の札の間隔
		'.usd-ev-skill-name .usd-roster-autotag { margin-inline-start: var(--uma-sp-1-5); }',
		'.usd-roster-choices { display: flex; flex-direction: column; gap: var(--uma-sp-1); }',
		'.usd-roster-choice { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--uma-sp-1) var(--uma-sp-2); width: 100%; text-align: left;',
		'  padding: var(--uma-sp-1-5) var(--uma-sp-2); border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface);',
		'  color: var(--uma-text); font: inherit; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); cursor: pointer; }',
		'.usd-roster-choice--on { border-color: var(--uma-control-mark); box-shadow: inset 0 0 0 1px var(--uma-control-mark); background: var(--uma-control-soft); }',
		// 結果のボタンの組（選択肢のボタンの下。点線で区切る）。選択肢のボタンと同じ見た目・同じ選び方
		'.usd-roster-results { margin-top: var(--uma-sp-1-5); padding-top: var(--uma-sp-1-5); border-top: 1px dashed var(--uma-border-strong); }',
		'.usd-roster-event[data-usd-el="event-result"] .usd-roster-results { margin-top: 0; padding-top: 0; border-top: 0; }',
		// 取得の切り替え（段階／条件）のボタンの行。見た目は選択肢のボタンと同じ（縦に並べる）
		'.usd-roster-choicelabel, .usd-roster-acquirelabel { flex: none; font-weight: 700; color: var(--uma-text-heading); }',
		// 取得のボタンの見出しは条件文（長いことがある）なので、ボタンの幅を超えるときは折り返す
		'.usd-roster-acquirelabel { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; }',
		'.usd-roster-choiceskills { display: inline-flex; flex-wrap: wrap; gap: var(--uma-sp-1) var(--uma-sp-2); min-width: 0; }',
		'.usd-roster-choiceskill--dim, .usd-roster-choiceskill--none { color: var(--uma-text-faint); }',
		// イベントの選択の小窓の2カラム。共有の .uma-popover は触らず、修飾クラス（広い幅だけ幅を広げる）と中身のスタイルだけ。
		// 広い幅＝左にイベントの一覧・右に「取得できるスキル」。狭い幅（ボトムシート）＝2つのペインを横に並べ、scroll-snap でスワイプ
		'@media (min-width: 641px) { .usd-info-pop--wide { width: min(92vw, 860px); max-height: min(82vh, 680px); max-height: min(82dvh, 680px); } }',
		'.usd-ev-title-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-info-pop--wide .uma-popover-title { min-width: 0; flex: 1 1 auto; }',
		// 狭い幅のタブ（「イベント」「スキル」）。見た目は共有の .step-tabs／.step-tab（css/shell.css）のまま。広い幅では出さない。下の余白だけ詰める
		'.usd-ev-tabs { display: none; margin-bottom: var(--uma-sp-2); }',
		'.usd-ev-panes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--uma-sp-4); min-width: 0; }',
		'.usd-ev-pane { min-width: 0; max-height: min(62vh, 520px); max-height: min(62dvh, 520px); overflow-y: auto; overscroll-behavior: contain; }',
		'.usd-ev-pane--skills { border-inline-start: 1px solid var(--uma-border); padding-inline-start: var(--uma-sp-4); }',
		'@media (max-width: 640px) {',
		'  .usd-ev-tabs { display: flex; }',
		'  .usd-ev-panes { display: block; }',
		'  .usd-ev-panes[data-active-pane="0"] .usd-ev-pane--skills, .usd-ev-panes[data-active-pane="1"] .usd-ev-pane--events { display: none; }',
		'  .usd-ev-pane { max-height: 52vh; max-height: 52dvh; }',
		'  .usd-ev-pane--skills { border-inline-start: 0; padding-inline-start: 0; }',
		'}',
		'.usd-ev-skills-title { margin: 0 0 var(--uma-sp-1); font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-ev-skilllist { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; }',
		'.usd-ev-skill { display: flex; flex-direction: column; gap: 1px; min-width: 0; padding: var(--uma-sp-1-5) 0; border-top: 1px solid var(--uma-border); }',
		'.usd-ev-skill:first-child { border-top: 0; }',
		// 金スキルの行の金色の帯: ①の表の金の行と同じ地（--uma-gold-row-bg。無ければ --uma-stitch-soft）＋左の縦バー 4px（--uma-gold-row-bar）。
		// 名前の文字色は変えない。条件を満たしていない金スキル（--dim）には付けない（JS がクラスを付けない）
		'.usd-ev-skill--gold { background: var(--uma-gold-row-bg, var(--uma-stitch-soft)); box-shadow: inset 4px 0 0 var(--uma-gold-row-bar, transparent);',
		'  padding-inline: calc(var(--uma-sp-1-5) + 4px) var(--uma-sp-1-5); border-radius: var(--uma-r-tool); }',
		// 金の直下に並べた下位の白（「└」。字下げなし）は、金の行とひと続きに見せるため上の区切り線を引かない
		'.usd-ev-skill--gold + .usd-ev-skill--goldwhite, .usd-ev-skill--goldwhite + .usd-ev-skill--goldwhite { border-top: 0; }',
		// 回復（青）・デバフ（赤）・緑の文字の色を①と同じに（右の一覧と左の選択肢のスキル名。色だけで、太さは変えない）
		'.usd-ev-panes .usd-ev-tone--heal { color: var(--usd-skill-heal-text); }',
		'.usd-ev-panes .usd-ev-tone--debuff { color: var(--usd-skill-debuff-text); }',
		'.usd-ev-panes .usd-ev-tone--passive { color: var(--usd-skill-passive-text); }',
		// 条件を満たしていないスキルは、灰色の文字（faint）＋スキル名に灰色の取り消し線（地の色と縦バーは付けない）
		'.usd-ev-skill--dim .usd-ev-skill-name, .usd-roster-choiceskill--dim { text-decoration: line-through; text-decoration-color: var(--uma-text-faint); }',
		// 衣装の小窓の進化。進化先の行は進化の選択画面の進化先と同じ色（--evo- の変数）。金の行・白の行の名前の先頭に「└」（進化スキルの説明の小窓と同じ部品）、白は1段下げる
		'.usd-ev-skill--evo { box-sizing: border-box; padding: calc(var(--uma-sp-1-5) + 2px) calc(var(--uma-sp-1-5) + 2px); border: 0; box-shadow: inset 4px 0 0 var(--evo-edge); border-radius: var(--uma-r-sm); background: linear-gradient(90deg, var(--evo-from), var(--evo-mid), var(--evo-to)); }',
		'.usd-ev-skill--evo + .usd-ev-skill { border-top: 0; }',
		'.usd-ev-skill--evo .usd-ev-skill-name, .usd-ev-skill--evo .usd-ev-skill-pt, .usd-ev-skill--evo .usd-ev-skill-desc { color: var(--evo-text); }',
		'.usd-ev-evomark { margin-right: 2px; font-weight: 400; }',
		'.usd-ev-skill--evochild { padding-left: 1em; }',
		'.usd-ev-skill-name { margin: 0; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-ev-skill-pt { margin: 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); }',
		// 説明文は小窓の幅で折り返して全文を出す
		'.usd-ev-skill-desc { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text); white-space: normal; overflow-wrap: anywhere; min-width: 0; }',
		'.usd-ev-tag { display: inline-block; margin-inline-start: var(--uma-sp-1-5); padding: 0 var(--uma-sp-1-5); border: 1px dashed var(--uma-border-strong); border-radius: var(--uma-r-tool);',
		'  font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); font-weight: 600; color: var(--uma-text-subtle); vertical-align: middle; }',
		'.usd-ev-tag--target { border-style: solid; border-color: var(--uma-success); background: var(--uma-success-bg); color: var(--uma-success-text); }',
		'.usd-roster-choice--static { cursor: default; pointer-events: none; }',
		'.usd-ev-skill--maybe .usd-ev-skill-name, .usd-ev-skill--maybe .usd-ev-skill-pt, .usd-ev-skill--maybe .usd-ev-skill-desc { color: var(--uma-text-faint); font-weight: 400; }',
		'.usd-ev-skill--dim .usd-ev-skill-name, .usd-ev-skill--dim .usd-ev-skill-pt, .usd-ev-skill--dim .usd-ev-skill-desc { color: var(--uma-text-faint); }',
		// ②の「本育成編成」
		'.usd-roster-link { display: flex; flex-wrap: wrap; align-items: center; gap: var(--uma-sp-1-5) var(--uma-sp-2); }',
		'.usd-roster-link[hidden] { display: none; }',
		'.usd-roster-link .usd-roster-note { flex: 1 1 100%; }',
		// 「本育成編成」のボタンと「継承固有」を同じ1行に。収まらない幅では、この行だけ横に送る（縦には増やさない）
		'.usd-roster-linkrow { display: flex; flex-wrap: nowrap; align-items: center; gap: var(--uma-sp-1-5); flex: 1 1 100%; min-width: 0; white-space: nowrap;',
		'  overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain; }',
		'.usd-roster-linkrow::-webkit-scrollbar { display: none; }',
		'.usd-roster-linkrow > * { flex: none; }',
		'.usd-roster-linkrow > .usd-roster-linkbtn { flex: 0 1 auto; min-width: 0; }',
		// 継承固有の部品: 「本育成編成」のボタンと同じ高さ・枠・角丸・文字。ラベル＋2つのセレクト（種類・ヒントLv）で1つの部品
		'.usd-uniq { display: inline-flex; align-items: center; min-height: 32px; padding-inline: var(--uma-sp-3) var(--uma-sp-1);',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-heading);',
		'  font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 600; }',
		'.usd-uniq-label { white-space: nowrap; padding-right: var(--uma-sp-1); }',
		'.usd-uniq-sel { font: inherit; color: inherit; background: transparent; border: 0; border-left: 1px solid var(--uma-border); border-radius: 0; margin: 0;',
		'  padding: 0 var(--uma-sp-0-5) 0 var(--uma-sp-1); min-height: 28px; cursor: pointer; }',
		'.usd-uniq-sel:last-child { border-radius: 0 var(--uma-r-tool) var(--uma-r-tool) 0; }',
		'.usd-uniq-sel:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-uniq-sel option { background: var(--uma-surface); color: var(--uma-text); }',
		// 「本育成編成」のボタン。共有の .uma-btn--secondary は使わない（その :hover:not(:disabled) は特異度が (0,3,0) で、
		// 押している状態の暗い地を白に近い地へ上書きし、白い文字が白地に消える）。どの状態でも、文字と地のコントラストを保つ
		'.usd-roster-linkbtn { display: inline-flex; align-items: center; max-width: 100%; min-height: 32px; padding: var(--uma-sp-1) var(--uma-sp-3);',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-heading);',
		'  font: inherit; font-size: var(--uma-fs-sm); line-height: var(--uma-lh-sm); font-weight: 600; cursor: pointer; }',
		'.usd-roster-linkname { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-roster-linkbtn:hover { background: var(--uma-surface-muted); border-color: var(--uma-text-subtle); color: var(--uma-text-heading); }',
		'.usd-roster-linkbtn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 2px; }',
		'.usd-roster-linkbtn[aria-pressed="true"] { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-roster-linkbtn[aria-pressed="true"]:hover { background: var(--uma-control-hover); border-color: var(--uma-control-edge); color: var(--uma-control-text); }',
		'.usd-link-list { display: flex; flex-direction: column; gap: var(--uma-sp-1-5); }',
		'.usd-link-opt { display: flex; align-items: center; gap: var(--uma-sp-2); min-height: 40px; padding: var(--uma-sp-1-5) var(--uma-sp-3);',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface); cursor: pointer; }',
		'.usd-link-opt--on { border-color: var(--uma-control-mark); box-shadow: inset 0 0 0 1px var(--uma-control-mark); background: var(--uma-control-soft); }',
		'.usd-link-opt input { flex: none; width: 18px; height: 18px; margin: 0; }',
		'.usd-link-name { min-width: 0; overflow-wrap: anywhere; font-weight: 600; color: var(--uma-text-heading); }',
		// ②因子周回（special だけ＝.usd-setbody）: 上から 帯（薄い地）→ 設定の枠（破線）→ スキルのまとまり（白い枠）。
		// 帯・設定の枠・まとまりの色は css/tokens.css の変数（--uma-band・--uma-dash・--uma-group-bg・--uma-group-line・--uma-config-bg。
		// ライトもダークもあちらが持つ）
		'.usd-setbody > .uma-section-body { gap: var(--uma-sp-2); }',
		'.usd-setbody .usd-ptneed { padding: 0; background: transparent; border: 0; border-radius: 0; }',
		// 合計の行と入口の行の間の絞り込みの選択欄（中身は①の .usd-roster-filterrow と同じ部品・同じ見た目）
		'.usd-factor-filter { min-width: 0; }',
		// ②のカードのパネル（①の .usd-roster-lower／.usd-roster-sub／.usd-roster-slots と同じ部品）。
		// 育成ウマ娘の枠は無い。①が2段組みになる 720px 以上だけ、①の育成ウマ娘の枠と同じ位置・大きさの空白の領域（何も描かない）。719px 以下は置かない
		'.usd-factor-cards { min-width: 0; }',
		'.usd-factor-cards[hidden] { display: none; }',
		'.usd-factor-cards .usd-roster-lower { padding: 0; }',
		'.usd-factor-cards .usd-factor-cards-blank { display: none; }',
		'@media (min-width: 720px) { .usd-factor-cards .usd-factor-cards-blank { display: flex; visibility: hidden; } }',
		// 719px 以下は空白の領域を出さないので、隣の枠の上の余白（≤640px の .usd-roster-lower .usd-roster-sub + .usd-roster-sub）も当てない（後ろの規則より強い形にする）
		'@media (max-width: 719px) { .usd-factor-cards .usd-roster-lower .usd-factor-cards-blank + .usd-roster-sub { margin-top: 0; } }',
		// 入れ物は角丸を持たない面
		'.usd-bandbox { background: var(--uma-band); border-radius: 0; padding: 8px 10px; }',
		'.usd-band-sum { display: inline-flex; align-items: baseline; white-space: nowrap; color: var(--uma-text-heading); }',
		'.usd-band-pt { font-size: 22px; line-height: 1.1; font-weight: 800; font-variant-numeric: tabular-nums; }',
		'.usd-band-unit { margin-left: 1px; font-size: 12px; font-weight: 700; }',
		'.usd-band-slash, .usd-band-kinds { font-size: 14px; font-weight: 800; }',
		'.usd-band-kunit { margin-left: 1px; font-size: 11px; font-weight: 400; color: var(--uma-text-muted); }',
		'.usd-band-main { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }',
		'.usd-band-main .uma-help-btn { flex: none; }',
		// 合計の行は1行。部品は 28px（中のセレクト 26px）で帯の高さを保つ。
		// 入らない幅は文字を段階的に小さくし（data-usd-fit 1〜3）、それでも入らない幅だけ部品2つを2行目へ（data-usd-wrap。文字は元の大きさ）
		'.usd-setband .usd-band-main { flex-wrap: nowrap; }',
		'.usd-band-cfg { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; flex: none; }',
		'.usd-band-cfg .usd-uniq { min-height: 28px; }',
		'.usd-band-cfg .usd-uniq-sel { min-height: 26px; }',
		// 合計の行は［N Pt／N種（押すと「②の Pt」の小窓）］［継承固有｜X種｜LvX］［共通スキル｜LvX］［↺］の1行。
		// 合計の数字を押す形は①の合計と同じ（点線の下線）。X種・LvX は押すたびに1つ増える部品。
		// 字は 11px・合計の Pt は 20px・間隔 3px（375px でちょうど1行に収まる値）。押せる範囲は ::before で上下に 9px ずつ広げて 44px
		'.usd-setband .usd-band-main, .usd-setband .usd-band-cfg { gap: 3px; }',
		'.usd-setband .usd-band-pt { font-size: 20px; }',
		'.usd-setband .usd-band-cfg .usd-uniq { font-size: 11px; padding-inline: 7px 1px; }',
		'.usd-band-sumbtn { position: relative; flex: none; display: inline-flex; align-items: baseline; padding: 0; border: 0; background: transparent; font: inherit; color: inherit; cursor: pointer;',
		'  text-decoration: underline dotted var(--uma-text-subtle); text-underline-offset: 3px; }',
		'.usd-band-sumbtn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 2px; }',
		'.usd-uniq-step { position: relative; font: inherit; color: inherit; background: transparent; border: 0; border-left: 1px solid var(--uma-border); border-radius: 0; margin: 0;',
		'  padding: 0 4px; min-height: 26px; cursor: pointer; font-variant-numeric: tabular-nums; white-space: nowrap; }',
		'.usd-uniq-step:last-child { border-radius: 0 var(--uma-r-tool) var(--uma-r-tool) 0; padding-right: 6px; }',
		'.usd-uniq-step:hover { background: var(--uma-surface-muted); }',
		// 「レース指定なし／本育成編成なし」の「継承固有」「共通スキル」（押せない）
		'.usd-uniq--off, .usd-uniq--off .usd-uniq-step, .usd-uniq--off .usd-uniq-sel { opacity: 1; color: var(--uma-off); }',
		'.usd-uniq--off .usd-uniq-step { cursor: not-allowed; }',
		'.usd-uniq--off .usd-uniq-step:hover { background: transparent; }',
		'.usd-uniq-step:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-uniq-step::before, .usd-band-sumbtn::before, .usd-band-cfg .usd-reset-btn::before { content: ""; position: absolute; left: 0; right: 0; top: -9px; bottom: -9px; }',
		'.usd-band-cfg .usd-reset-btn { position: relative; }',
		// 1行の既定が 11px（上）なので、375px 未満で入らないときの段は、そこからさらに詰める
		'.usd-setband[data-usd-fit="1"] .usd-band-cfg .usd-uniq { font-size: 10px; padding-inline: 6px 1px; }',
		'.usd-setband[data-usd-fit="2"] .usd-band-cfg .usd-uniq { font-size: 10px; padding-inline: 5px 0; }',
		'.usd-setband[data-usd-fit="2"] .usd-uniq-step { padding: 0 3px; }',
		'.usd-setband[data-usd-fit="2"]:not([data-usd-wrap]) .usd-band-pt { font-size: 18px; }',
		'.usd-setband[data-usd-fit="3"] .usd-band-cfg .usd-uniq { font-size: 9px; padding-inline: 4px 0; }',
		'.usd-setband[data-usd-fit="3"] .usd-uniq-step { padding: 0 2px; }',
		'.usd-setband[data-usd-fit="3"] .usd-band-cfg { gap: 2px; }',
		'.usd-setband[data-usd-fit="3"] .usd-band-main { gap: 2px; }',
		'.usd-setband[data-usd-fit="3"]:not([data-usd-wrap]) .usd-band-pt { font-size: 18px; }',
		'.usd-setband[data-usd-fit="3"]:not([data-usd-wrap]) :is(.usd-band-slash, .usd-band-kinds) { font-size: 13px; }',
		'.usd-setband[data-usd-wrap] .usd-band-main { flex-wrap: wrap; row-gap: 4px; }',
		'.usd-setband[data-usd-wrap] .usd-band-cfg { margin-left: 0; flex-basis: 100%; }',
		// ? の小窓の2行（継承固有・共通スキルの「Pt／種」）
		'.usd-band-stat { white-space: nowrap; }',
		'.usd-band-stat strong { color: var(--uma-text-heading); font-weight: 700; font-variant-numeric: tabular-nums; }',
		'.usd-band-statname { color: var(--uma-text-muted); }',
		// ①の帯（.usd-roster-ptsum.usd-bandbox）と同じく、640px 以下は padding 4px（行の高さ 28＋4×2＝36px）
		'@media (max-width: 640px) { .usd-setband.usd-bandbox { padding: 4px; } }',
		'.usd-help-dot { position: relative; }',
		'.usd-help-dot::after { content: ""; position: absolute; top: -2px; right: -2px; width: 8px; height: 8px; border-radius: 50%; background: var(--uma-danger-text); border: 1px solid var(--uma-surface); }',
		// リセットの「↺」（①②の帯の右端。28px の丸）。消すものが無いときは薄くして押せない
		'.usd-reset-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 1px solid var(--uma-border-strong);',
		'  border-radius: var(--uma-r-tool); background: var(--uma-surface); color: var(--uma-text-heading); font: inherit; font-size: 17px; line-height: 1; cursor: pointer; }',
		'.usd-reset-btn:hover:not(:disabled) { background: var(--uma-surface-muted); }',
		'.usd-reset-btn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-reset-btn:disabled { color: var(--uma-text-faint); background: transparent; border-style: dashed; cursor: not-allowed; }',
		// 設定の枠（破線・薄い地・角丸10px）
		'.usd-setbody .usd-roster-link { padding: 6px 8px; border: 1px dashed var(--uma-dash); border-radius: var(--uma-r-tool); background: var(--uma-config-bg); min-width: 0; }',
		'.usd-setcfg { flex: 1 1 100%; }',
		// スキルのまとまり（白い枠・線あり・角丸10px・横8px）: 入口 → パレット → 一覧
		// 枠は太さ 1px を残して透明に・角丸なし（大きさ・場所は変えない。面の段で区切る）
		'.usd-skillgroup { display: flex; flex-direction: column; gap: 8px; padding: 8px; border: 1px solid transparent; border-radius: 0;',
		'  background: var(--uma-group-bg); min-width: 0; }',
		// 入口の行は、どの幅でも1行「横に送る入口のボタン｜右端の固定の塊（◎・表の切り替え・削除）」。
		// 入口のボタンの側だけが縮んで横に送られ（覗かせの切り詰め --usd-entry-trim は右の余白で効く）、塊は縮まず右端に寄る（削除が一番右・◎が消えても削除は動かない）
		'.usd-skillgroup-head { display: flex; flex-direction: row; align-items: center; gap: 8px; min-width: 0; }',
		'.usd-skillgroup-head .usd-entry-row { margin-bottom: 0; flex: 0 1 auto; min-width: 0; }',
		'.usd-factor-tools { flex: none; margin-left: auto; display: flex; align-items: center; gap: 6px; padding: 4px 0; }',
		// パレット「◎ ○ △ ◇ ★ ✕ │ 解除」: 24px の丸を1行（足りなければ横スクロール）。選択中は外側に 2px の輪
		'.usd-palette { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 5px 6px; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain; }',
		'.usd-palette::-webkit-scrollbar { display: none; }',
		'.usd-palette > * { flex: none; }',
		'.usd-palette-btn { display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 50%; background: transparent; cursor: pointer; }',
		'.usd-palette-btn .usd-icon { width: 24px; height: 24px; font-size: 14px; }',
		'.usd-palette-btn[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--uma-group-bg), 0 0 0 4px var(--usd-ui-sel, var(--uma-text-heading)); }',
		'.usd-palette-btn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 3px; }',
		'.usd-palette-sep { width: 1px; height: 18px; background: var(--uma-border-strong); }',
		'.usd-palette-clear { font: inherit; font-size: 12px; line-height: 1.4; font-weight: 600; padding: 2px 10px; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool);',
		'  background: var(--uma-surface); color: var(--uma-text-heading); cursor: pointer; white-space: nowrap; }',
		// 選択中（削除を含む）は 2px の枠（1px の枠＋内側の 1px の輪。ボタンの大きさは変わらない）
		'.usd-palette-clear[aria-pressed="true"] { border-color: var(--usd-ui-sel, var(--uma-control-mark)); box-shadow: inset 0 0 0 1px var(--usd-ui-sel, var(--uma-control-mark)); }',
		'.usd-palette-clear:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 3px; }',
		// 押せないときは灰（共有の無効の色）
		'.usd-palette-clear:disabled { color: var(--uma-control-disabled); background: var(--uma-control-disabled-bg); border-color: var(--uma-border); cursor: default; }',
		// アイコン（18px の丸。丸い塗りに記号。無いときは破線の丸）。色は --usd-icon-<id>（表は core の SKILL_ICONS）
		'.usd-icon { flex: none; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 18px; height: 18px; border-radius: 50%;',
		'  font-size: 11px; line-height: 1; font-weight: 700; color: var(--usd-icon-fg, #fff); background: var(--uma-text-faint); }',
		'.usd-icon--none { background: transparent; border: 1.5px dashed var(--uma-dash); }',
		'.usd-skillgroup .usd-panels { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 6px; }',
		// 375px も2列。360px 未満（320px）は名前が2〜3文字しか入らないので1列
		'@media (max-width: 520px) { .usd-skillgroup .usd-panels { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
		'@media (max-width: 359px) { .usd-skillgroup .usd-panels { grid-template-columns: minmax(0, 1fr); } }',
		'@media (min-width: 521px) and (max-width: 900px) { .usd-skillgroup .usd-panels { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
		'.usd-skillgroup .usd-panel { gap: 3px; padding: 0 6px 0 0; min-height: 36px; }',
		// 行の左端の自動のマーカー（20px の画像。押せない）。幅 26px の箱に入れて、名前の位置をそろえる
		'.usd-panel-marker { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 32px; padding-left: 2px; }',
		// 名前は「…」で切らず、名前の部分だけ横に送る（続きがある側に薄いフェード＝.usd-hscroll）。縦の高さはタイルのまま
		'.usd-panel-namescroll { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; align-self: stretch; overflow-x: auto; overflow-y: hidden;',
		'  scrollbar-width: none; overscroll-behavior-x: contain; white-space: nowrap; }',
		'.usd-panel-namescroll::-webkit-scrollbar { display: none; }',
		'.usd-skillgroup .usd-panel-namebtn { flex: none; white-space: nowrap; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600; }',
		// 名前のボタンの押す範囲を上下に広げる（::after）と、送る箱の中では縦にはみ出してスクロールの種になるので、ここでは横だけ
		'.usd-skillgroup .usd-panel-namebtn::after { inset: 0 -3px; }',
		'.usd-skillgroup .usd-panel-pt { flex: none; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); white-space: nowrap; }',
		// ①と重なる行は、マイナスの Pt を押せる（点線の下線・太さ 1.5px・文字の色。幅は増やさない）。
		// 押せる範囲は ::after で縦 44px・横は最低 44px（見た目と行の高さは変えない）
		'.usd-panel-ptbtn { position: relative; font: inherit; color: inherit; background: transparent; border: 0; padding: 0; margin: 0; cursor: pointer; white-space: nowrap;',
		'  text-decoration: underline dotted currentColor; text-decoration-thickness: 1.5px; text-underline-offset: 2px; }',
		'.usd-panel-ptbtn::after { content: ""; position: absolute; left: 50%; top: 50%; width: max(calc(100% + 8px), 44px); height: 44px; transform: translate(-50%, -50%); }',
		// マイナスの行の小窓の中身。カード名と見出しは同じ強調（13px・太字・見出しの色）。2つ目以降のカード名と本文は「①」の幅だけ下げる
		'.usd-ovp { display: flex; flex-direction: column; gap: 2px; font-size: 13px; line-height: 20px; color: var(--uma-text); }',
		'.usd-ovp-card, .usd-ovp-head { font-weight: 700; color: var(--uma-text-heading); }',
		// 段落の余白は共有の .usd-info-body p（margin: 0）が消すので、行ごとの余白は .usd-ovp の下で書く（詳細度を合わせる）
		'.usd-ovp .usd-ovp-card--next { margin-top: 4px; padding-left: 1em; }',
		'.usd-ovp .usd-ovp-head { margin-top: 8px; }',
		'.usd-ovp-line { padding-left: 1em; }',
		'.usd-ovp .usd-ovp-sum { margin-left: 1em; padding-top: 2px; border-top: 1px dashed var(--uma-border-strong); font-weight: 700; }',
		'.usd-ovp-calc { font-variant-numeric: tabular-nums; }',
		'.usd-ovp-nowrap { white-space: nowrap; }',
		'.usd-ovp-diff { font-weight: 700; color: var(--uma-text-heading); }',
		// オススメサポの小窓の中のスキル名の小窓の下部「このスキルが得られるサポートカード」。開閉の行は高さ 44px・行全体が押せる。
		// 長い一覧も上限なし: 小窓の本文（.uma-popover-body・上の余白 --uma-sp-3）がスクロールし、開閉の行は本文の上端に残る
		'.usd-sc { margin-top: 10px; border-top: 1px solid var(--uma-border); }',
		'.usd-sc-toggle { position: sticky; top: calc(-1 * var(--uma-sp-3)); z-index: 1; display: flex; align-items: center; gap: 6px; width: 100%; min-height: 44px; padding: 0 2px; border: 0;',
		'  background: var(--uma-surface); color: var(--uma-text-heading); font: inherit; font-size: 13px; font-weight: 700; text-align: left; cursor: pointer; }',
		'.usd-sc-label { flex: 1 1 auto; min-width: 0; }',
		'.usd-sc-n { flex: none; font-weight: 400; font-size: 12px; color: var(--uma-text-subtle); font-variant-numeric: tabular-nums; }',
		'.usd-sc-chev { flex: none; width: 16px; height: 16px; color: var(--uma-text-subtle); transition: transform calc(.15s * var(--uma-motion)); }',
		'.usd-sc-toggle[aria-expanded="true"] .usd-sc-chev { transform: rotate(180deg); }',
		'.usd-sc-list { display: flex; flex-direction: column; border-top: 1px solid var(--uma-surface-muted); }',
		'.usd-sc-list[hidden] { display: none; }',
		'.usd-sc-row { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 2px; border-bottom: 1px solid var(--uma-surface-muted); }',
		'.usd-sc-rar { flex: none; width: 26px; height: 20px; object-fit: contain; }',
		'.usd-sc-type { flex: none; width: 20px; height: 20px; }',
		'.usd-sc-name { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }',
		'.usd-sc-title { font-size: 10px; line-height: 13px; color: var(--uma-text-subtle); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }',
		'.usd-sc-chara { font-size: 13px; line-height: 14px; color: var(--uma-text); font-weight: 700; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }',
		'.usd-sc-how { flex: none; padding: 0 6px; border: 1px solid var(--uma-border); border-radius: var(--uma-r-tool); font-size: 11px; line-height: 18px; color: var(--uma-text-subtle); white-space: nowrap; }',
		// 削除の状態では、パネルの右に×印を出す（押せる範囲 44px。パネルを押しても削除できる）。パネルの見た目は変えない。
		// ×は常に作ってあり、削除の状態（.usd-skillgroup--delete）のときだけ見える
		'.usd-skillgroup--delete .usd-panel { cursor: pointer; }',
		'.usd-panel-xbtn { display: none; flex: none; align-items: center; justify-content: center; width: 44px; height: 44px; margin: -4px -6px -4px 0; padding: 0; border: 0; border-radius: var(--uma-r-tool); background: transparent; color: var(--uma-text-muted); cursor: pointer; }',
		'.usd-skillgroup--delete .usd-panel-xbtn { display: inline-flex; }',
		'.usd-panel-xbtn svg { width: 16px; height: 16px; }',
		'.usd-panel-xbtn:hover { color: var(--uma-danger-text); }',
		'.usd-panel-xbtn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; }',
		// 削除はゴミ箱のアイコンだけの 28px の丸い枠（↺ と同じ大きさ）
		'.usd-palette-del { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border-radius: var(--uma-r-tool); }',
		'.usd-palette-del svg { width: 15px; height: 15px; }',
		// 虫眼鏡（↺ と同じ 28px の丸い枠）と、その小窓（4つの入口を縦に。幅いっぱい・左寄せ）
		'.usd-search-btn svg { display: block; width: 16px; height: 16px; }',
		'.usd-entry-search { display: flex; flex-direction: column; gap: 8px; }',
		'.usd-entry-search > .uma-btn { width: 100%; justify-content: flex-start; white-space: nowrap; }',
		// 入口の行が入らない幅は、オススメサポ・脚質オススメの文字を段階的に小さくする（data-usd-fit 1〜3。320px などそれでも入らない幅は横送り）
		'.usd-skillgroup-head[data-usd-fit="1"] .usd-outside-entry { font-size: 10px; padding-inline: 8px; }',
		'.usd-skillgroup-head[data-usd-fit="2"] .usd-outside-entry { font-size: 10px; padding-inline: 6px; gap: 2px; }',
		'.usd-skillgroup-head[data-usd-fit="2"], .usd-skillgroup-head[data-usd-fit="2"] .usd-entry-row { gap: 4px; }',
		'.usd-skillgroup-head[data-usd-fit="3"] .usd-outside-entry { font-size: 9px; padding-inline: 5px; gap: 2px; }',
		'.usd-skillgroup-head[data-usd-fit="3"] .usd-outside-entry svg { width: 12px; height: 12px; }',
		'.usd-skillgroup-head[data-usd-fit="3"], .usd-skillgroup-head[data-usd-fit="3"] .usd-entry-row { gap: 4px; }',
		// 「レース指定なし／本育成編成なし」の3つのボタンのための段（4〜6。ほかのモードでは使わない）。字の幅は端末の字体で違う（かなが字の幅いっぱいの字体だと 8px で 18字＝144px）。6 はその字体で 360px に収まる値（実測）
		'.usd-skillgroup-head[data-usd-fit="4"] .usd-outside-entry { font-size: 9px; padding-inline: 3px; gap: 2px; }',
		'.usd-skillgroup-head[data-usd-fit="4"] .usd-outside-entry svg { width: 11px; height: 11px; }',
		'.usd-skillgroup-head[data-usd-fit="4"], .usd-skillgroup-head[data-usd-fit="4"] .usd-entry-row { gap: 4px; }',
		'.usd-skillgroup-head[data-usd-fit="5"] .usd-outside-entry { font-size: 8px; padding-inline: 3px; gap: 1px; }',
		'.usd-skillgroup-head[data-usd-fit="5"] .usd-outside-entry svg { width: 10px; height: 10px; }',
		'.usd-skillgroup-head[data-usd-fit="5"], .usd-skillgroup-head[data-usd-fit="5"] .usd-entry-row { gap: 2px; }',
		'.usd-skillgroup-head[data-usd-fit="6"] .usd-outside-entry { font-size: 8px; padding-inline: 1.5px; gap: 0; }',
		'.usd-skillgroup-head[data-usd-fit="6"] .usd-outside-entry svg { width: 8px; height: 8px; }',
		'.usd-skillgroup-head[data-usd-fit="6"], .usd-skillgroup-head[data-usd-fit="6"] .usd-entry-row { gap: 2px; }',
		// 「削除」の右の◎のボタン（①の◎の漏斗のボタンの◎の絵だけを押せるようにした形。押せる範囲 28px＝①の列見出しのボタンと同じ）。
		// 入っているときは「削除」を選んでいるときと同じ選択の印（2px の枠）
		'.usd-factor-circlebtn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--uma-r-tool);',
		'  background: transparent; color: var(--uma-text-heading); cursor: pointer; }',
		'.usd-factor-circlebtn:hover { background: rgba(0,0,0,.08); }',
		'.usd-factor-circlebtn[aria-pressed="true"],',
		// 表示の切り替えは aria-pressed を持たないので、カード一覧以外（表・分類）のときに data-usd-view で同じ枠
		'.usd-factor-viewbtn[data-usd-view="table"], .usd-factor-viewbtn[data-usd-view="group"] { box-shadow: inset 0 0 0 2px var(--usd-ui-sel, var(--uma-control-mark)); }',
		'.usd-factor-circlebtn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 2px; }',
		'.usd-factor-circlebtn .usd-roster-toneicon--circle { color: inherit; }',
		// カード一覧と星取表の切り替え（◎のボタンと同じ 28px の押せる範囲・同じ選択の枠）と、星取表。
		// 表は①の表の部品（.usd-roster-grid 系）。名前セルの中身はカード一覧と同じパネルの部品で、タイルの枠・地・影だけ外す。
		// 列は6つ（①のサポカ）なので、狭い幅では名前の列を①（1/3）より広い 42% にする（各列は約 36px〔375px〕・約 30px〔320px〕で、24px のアイコンと漏斗が入る）
		'.usd-factor-viewsvg { display: block; width: 18px; height: 18px; }',
		'.usd-skillgroup .usd-panels.usd-panels--table { display: block; }',
		'.usd-fstar .usd-roster-grid { grid-template-columns: 42% repeat(var(--usd-roster-cols, 6), minmax(0, 1fr)); }',
		'@media (min-width: 768px) { .usd-fstar .usd-roster-grid { grid-template-columns: minmax(180px, 320px) repeat(var(--usd-roster-cols, 6), minmax(56px, 1fr)); } }',
		'.usd-fstar .usd-roster-gc--name { padding-block: 0; padding-left: var(--uma-sp-1); font-weight: 400; }',
		'.usd-fstar .usd-roster-gh.usd-roster-gc--name { padding-left: var(--uma-sp-2); font-weight: 700; }',
		'.usd-fstar-gh:not(.usd-roster-gc--name) { flex-direction: column; gap: 2px; }',
		'.usd-fstar-ghicon { display: inline-flex; }',
		'.usd-fstar .usd-panel { flex: 1 1 auto; min-height: 36px; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }',
		'.usd-fstar .usd-panel-xbtn { margin: -4px 0; }',
		'.usd-fstar-goldname { min-height: 36px; padding-left: 26px; }',
		'.usd-fstar-goldname .usd-panel-namebtn { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 600; white-space: nowrap; }',
		// ◎を○に変えるモード: すべての行の Pt を隠す（切り替えは◎の候補の行だけ、Pt の位置に出る）
		'.usd-skillgroup--circle .usd-panel-pt { display: none; }',
		'.usd-reset-ops { display: flex; flex-direction: column; gap: 8px; }',
		'.usd-reset-ops .uma-btn { width: 100%; justify-content: center; }',
		// リセットのシートのボタン。「取得しないスキルを戻す」は薄いピンク、「中身をすべて消す」は赤い枠・赤みの面
		'.usd-reset-desc { margin: 0 0 var(--uma-sp-2); }',
		'.usd-reset-ops .usd-reset-soft { background: var(--evo-btn-bg); color: var(--evo-text); border: 2px solid var(--evo-edge); min-height: 44px; }',
		'.usd-reset-ops .usd-reset-danger { background: var(--evo-danger-bg); color: var(--evo-danger-text); border: 2px solid var(--evo-danger-edge); min-height: 44px; }',
		'.usd-reset-ops .uma-btn--ghost { min-height: 44px; background: transparent; border: 2px solid var(--uma-border-strong); color: var(--uma-text-heading); }',
		'.usd-panel--taken .usd-panel-namebtn, .usd-panel--taken .usd-panel-pt { color: var(--uma-text-faint); }',
		'.usd-panel--taken { background: var(--uma-surface-sunken); }',
		'.usd-panel--taken .usd-icon { opacity: .4; }',
		// 無効の段（オススメサポのカードで得られるのに②に無いスキル）。見出しは一覧の幅いっぱい。行は①の表の「取得しない」の行と同じ見た目（薄い地・薄い文字・取り消しの線）で、押すと②に足す
		'.usd-factor-offhead { grid-column: 1 / -1; margin: var(--uma-sp-2) 0 0; font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 700; color: var(--uma-text-muted); }',
		// 分類の表示の1行の見出し（グリッドの1行を使う。除外の段の見出しと同じ作り）。色は文字の色と線だけ・パッシブの見出しだけ緑の文字
		'.usd-factor-grouphead { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 6px; min-width: 0; margin: var(--uma-sp-3) 0 0; padding-bottom: 2px; border-bottom: 1px solid var(--uma-border);',
		'  font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-factor-grouphead--first { margin-top: 0; }',
		'.usd-factor-grouphead-name { min-width: 0; overflow-wrap: anywhere; }',
		'.usd-factor-grouphead--passive .usd-factor-grouphead-name { color: var(--usd-skill-passive-text); }',
		'.usd-factor-groupsep { padding: 0 1px; font-weight: 400; color: var(--uma-text-muted); }',
		'.usd-factor-grouphead-n { flex: none; font-weight: 400; color: var(--uma-text-muted); }',
		// 追加できるのは左の＋のボタンだけ（パネルのほかの部分を押しても追加しない）。＋の押せる範囲は ×・◎ と同じ 44px（見た目は 22px の丸）。
		// 名前は説明の小窓のボタン（下線・取り消し線なし）。文字の色は薄い色（分類の色は付けない）
		'.usd-panel--off { background: var(--uma-surface-sunken); }',
		'.usd-panel-offadd { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin: -4px 0; padding: 0; border: 0; border-radius: var(--uma-r-tool); background: transparent; color: var(--uma-text-muted); cursor: pointer; }',
		'.usd-panel-offadd-mark { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 11px; box-sizing: border-box; border: 1px solid var(--uma-border-strong); background: var(--uma-surface); }',
		'.usd-panel-offadd svg { width: 14px; height: 14px; }',
		'.usd-panel-offadd:hover .usd-panel-offadd-mark { border-color: currentColor; color: var(--uma-text-heading); }',
		'.usd-panel-offadd:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; }',
		'.usd-panel-namebtn.usd-panel-namebtn--off { color: var(--uma-text-faint); }',
		'.usd-fstar-offhead { justify-content: flex-start; text-align: left; padding-left: var(--uma-sp-2); font-weight: 700; color: var(--uma-text-muted); background: var(--uma-surface-muted); }',
		'.usd-link-opt--off { cursor: not-allowed; color: var(--uma-text-faint); background: var(--uma-surface-sunken); }',
		'.usd-link-opt--off .usd-link-name { color: var(--uma-text-faint); }',
		'.usd-setlist-ops { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: var(--uma-sp-3); }',
		// 編成セットの小窓。見出しの数「3/10」・小さい「空にする」・名前の入力の囲み（入力欄・一言・キャンセル・保存）
		'.usd-setlist-count { margin-left: 8px; font-size: 12px; font-weight: 700; color: var(--uma-text-muted); font-variant-numeric: tabular-nums; }',
		'.usd-setlist-clear { font: inherit; font-size: 12px; line-height: 1.4; font-weight: 600; padding: 4px 8px; border: 0; border-radius: var(--uma-r-tool); background: transparent;',
		'  color: var(--uma-text-muted); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }',
		'.usd-setlist-clear:hover { color: var(--uma-text-heading); background: var(--uma-surface-muted); }',
		'.usd-setlist-clear:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-setname-box { margin-top: var(--uma-sp-3); padding: var(--uma-sp-2-5); border: 1px solid var(--uma-border); border-radius: var(--uma-r-tool); background: var(--uma-surface-muted); }',
		'.usd-setname-label { display: block; font-size: 12px; font-weight: 700; color: var(--uma-text-heading); margin-bottom: 6px; }',
		'.usd-setname-input { display: block; width: 100%; box-sizing: border-box; height: 36px; padding: 0 10px; border: 1px solid var(--uma-control-mark); border-radius: var(--uma-r-tool);',
		'  font: inherit; font-size: 14px; background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-setname-msg { margin: 6px 0 0; font-size: 12px; line-height: 1.4; font-weight: 600; color: var(--uma-danger-text); }',
		'.usd-setname-msg[hidden] { display: none; }',
		'.usd-setname-btns { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }',
		// 共通の見出しの帯。左＝セット名（16px・太字）と「✎ 3／10 ▾」の丸い札（11px・線・薄い地）、
		// 右＝2行（1行目「16,230 Pt／169種」＝18px・太字＋12px、2行目「切れ者・①＋②」10.5px の薄い字＋ ?）。375px で高さ 40px 以下
		'.usd-setbar { display: flex; align-items: center; justify-content: space-between; gap: var(--uma-sp-2); min-height: 36px; }',
		'.usd-setbar-l { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1 1 auto; }',
		'.usd-setbar-r { display: flex; align-items: center; gap: var(--uma-sp-1); flex: none; }',
		'.usd-setbar-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; line-height: 1.25; font-weight: 800; color: var(--uma-text-heading); }',
		'.usd-setbar-name--new { color: var(--uma-text-muted); }',
		// セット名そのものが一覧の小窓のボタン。下線なし・名前の右に丸 28px の中の鉛筆 16px・N/10 は 12px の薄い字。
		// 見た目の高さは 28px、上下の負の余白で押せる高さを 44px にする（帯の高さは変えない）
		'button.usd-setbar-name { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-width: 0; min-height: 44px; margin: -8px 0; padding: 0 4px 0 0;',
		'  border: 0; background: transparent; font-family: inherit; text-align: left; cursor: pointer; overflow: visible; align-self: center; }',
		'.usd-setbar-name-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-setbar-name-pen { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 28px; height: 28px; box-sizing: border-box;',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface-muted); color: var(--uma-text-heading); }',
		'.usd-setbar-name-pen svg { display: block; width: 16px; height: 16px; flex: none; }',
		'button.usd-setbar-name:hover .usd-setbar-name-pen { background: var(--uma-surface); }',
		'.usd-setbar-name-meta { flex: none; font-size: 12px; line-height: 1; font-weight: 600; color: var(--uma-text-subtle); white-space: nowrap; letter-spacing: .02em; }',
		'button.usd-setbar-name:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; border-radius: var(--uma-r-tool); }', // 輪の角 3px
		'.usd-setbar-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: 0; border-radius: var(--uma-r-tool); background: transparent; color: var(--uma-text-muted); cursor: pointer; }',
		'.usd-setbar-btn:hover { background: var(--uma-surface-muted); color: var(--uma-text-heading); }',
		'.usd-setbar-btn:disabled { cursor: not-allowed; color: var(--uma-text-faint); background: transparent; }',
		'.usd-setbar-btn:focus-visible, .usd-setbar-list:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-setbar-pill { flex: none; display: inline-flex; align-items: center; height: 24px; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); background: var(--uma-surface-muted); }',
		'.usd-setbar-pill .usd-setbar-btn { width: 24px; height: 22px; }',
		'.usd-setbar-list { flex: none; display: inline-flex; align-items: center; gap: 2px; height: 22px; padding: 0 8px 0 2px; border: 0; border-radius: var(--uma-r-tool);',
		'  background: transparent; color: var(--uma-text); font: inherit; font-size: 11px; line-height: 1; font-weight: 600; cursor: pointer; white-space: nowrap; }',
		'.usd-setbar-list:hover { background: var(--uma-surface); }',
		'.usd-setbar-caret { font-size: 9px; color: var(--uma-text-muted); }',
		// レース条件のボタン。高さ28px・札と同じ線と地。選んでいるときは濃色（色だけで示す）。幅が狭いときは「▾」を省いて「レース」だけ
		// 条件の短い形（「京都 芝2200m」）が入るので、幅が足りなければ文字を「…」で切る（帯は1行のまま）。
		// セット名より先にこのボタンが縮む（縮む比を大きくして、セット名はほぼ縮まない＝「＋新規」が切れない）
		'.usd-setbar-race { flex: 0 1000 auto; min-width: 0; display: inline-flex; align-items: center; gap: 2px; height: 28px; padding: 0 8px; border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool);',
		'  background: var(--uma-surface-muted); color: var(--uma-text-heading); font: inherit; font-size: 11px; line-height: 1; font-weight: 600; white-space: nowrap; cursor: pointer; }',
		'.usd-setbar-race-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
		'.usd-setbar-race-caret { flex: none; }',
		'.usd-setbar-race:hover { background: var(--uma-surface); }',
		'.usd-setbar-race:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: 1px; }',
		'.usd-setbar-race--on { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-setbar-race--on:hover { background: var(--uma-control); }',
		'.usd-setbar-race--on .usd-setbar-caret { color: var(--uma-control-text); }',
		'@media (max-width: 359px) { .usd-setbar-race-caret { display: none; } .usd-setbar-race { padding: 0 7px; } .usd-setbar-race--on { padding: 0 5px; } .usd-setbar-race--on .usd-setbar-race-text { font-size: 10px; } }',
		// ページのタイトルの行に置いたとき（opts.raceSlot）。入りきらなければ 11→10px（fitRaceSlot）、それでも入らなければ「…」
		'.usd-setbar-race { max-width: 100%; }',
		'.usd-setbar-race[data-usd-tight] { font-size: 10px; padding: 0 6px; }',
		'.usd-setbar-race[data-usd-tight="2"], .usd-setbar-race[data-usd-tight="2"] .usd-setbar-race-text { font-size: 9px; } .usd-setbar-race[data-usd-tight="2"] { padding: 0 3px; }',
		// レースの選択欄の行（1行目＝日付＋名前、2行目＝公開された条件）
		'.usd-race-txt { display: flex; flex-direction: column; gap: 1px; min-width: 0; }',
		'.usd-race-cond { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); color: var(--uma-text-subtle); overflow-wrap: anywhere; }',
		'.usd-setbar-input { min-width: 0; flex: 1 1 auto; height: 28px; padding: 0 var(--uma-sp-2); border: 1px solid var(--uma-control-mark); border-radius: var(--uma-r-tool); font: inherit; font-size: var(--uma-fs-sm); background: var(--uma-surface); color: var(--uma-text-heading); }',
		'.usd-setbar-sum { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 0; white-space: nowrap; color: var(--uma-text); }',
		'.usd-setbar-sumline { display: inline-flex; align-items: baseline; gap: 2px; }',
		'.usd-setbar-k { font-size: 12px; line-height: 1; font-weight: 700; color: var(--uma-text-heading); }',
		'.usd-setbar-num { font-size: 18px; line-height: 1.05; font-weight: 800; color: var(--uma-text-heading); font-variant-numeric: tabular-nums; }',
		'.usd-setbar-subline { display: inline-flex; align-items: center; gap: 4px; }',
		'.usd-setbar-sub { font-size: 10.5px; line-height: 1.1; color: var(--uma-text-subtle); }',
		'.usd-setbar-subline .uma-help-btn { width: 16px; height: 16px; font-size: 10px; }',
		// セルの中の横スクロール（名前と Pt）の「続きがある側のフェード」。入口の並びと同じ仕組み（data-usd-fade）
		'.usd-hscroll { margin-inline-end: var(--usd-entry-trim, 0px); }',
		'.usd-hscroll[data-usd-fade="right"], .usd-hscroll[data-usd-fade="both"] { --usd-fade-r: rgba(0,0,0,.3) 100%; }',
		'.usd-hscroll[data-usd-fade="left"], .usd-hscroll[data-usd-fade="both"] { --usd-fade-l: rgba(0,0,0,.3) 0; }',
		'.usd-hscroll[data-usd-fade] { --usd-entry-fade-w: 14px;',
		'  -webkit-mask-image: linear-gradient(to right, var(--usd-fade-l, #000 0), #000 var(--usd-entry-fade-w), #000 calc(100% - var(--usd-entry-fade-w)), var(--usd-fade-r, #000 100%));',
		'  mask-image: linear-gradient(to right, var(--usd-fade-l, #000 0), #000 var(--usd-entry-fade-w), #000 calc(100% - var(--usd-entry-fade-w)), var(--usd-fade-r, #000 100%)); }',
		// ───── スキルごとのオン/オフ ─────
		// ●の行の名前セルの左の小さなチェック（24px 以上のタップ領域）。オフの行は、名前に取り消し線・全体を薄く（色だけで表す。opacity は使わない＝
		// position:sticky の表で重なり順が壊れるため。F-7）・Pt は「—」・○は薄く残す
		'.usd-roster-takespace { flex: none; display: inline-block; width: 24px; min-height: 28px; margin-inline-start: -2px; }',
		'.usd-roster-take { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; min-height: 28px; margin-inline-start: -2px; cursor: pointer; }',
		'.usd-roster-take input { width: 16px; height: 16px; margin: 0; cursor: pointer; accent-color: var(--uma-control-mark); }',
		// ◎／○の切り替え。名前のセルの右端。押せる範囲は幅44px・セルの高さいっぱい（上下の余白ぶんまで広げ、行の高さは増やさない）。見た目の丸い印は小さい
		'.usd-circle-btn { flex: none; align-self: stretch; display: inline-flex; align-items: center; justify-content: center; min-width: 44px; margin: calc(-1 * var(--uma-sp-1)) calc(-1 * var(--uma-sp-0-5)) calc(-1 * var(--uma-sp-1)) 0;',
		'  padding: 0; background: transparent; border: 0; color: inherit; cursor: pointer; }',
		'.usd-circle-mark { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 22px; padding: 0 5px; border-radius: 11px; box-sizing: border-box;',
		'  border: 1px solid var(--uma-border-strong); background: var(--uma-surface); color: var(--uma-text-heading); font-size: 13px; line-height: 1; font-weight: 700; }',
		'.usd-circle-btn[aria-pressed="true"] .usd-circle-mark { background: var(--uma-control); border-color: var(--uma-control-edge); color: var(--uma-control-text); box-shadow: var(--uma-control-rim); }',
		'.usd-circle-btn:focus-visible { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; border-radius: var(--uma-r-tool); }', // 輪の角 3px
		'.usd-roster-take:has(input:focus-visible) { outline: 2px solid var(--uma-focus-ring); outline-offset: -2px; border-radius: var(--uma-r-tool); }', // 輪の角 3px
		'.usd-roster-skillname--off { text-decoration: line-through; color: var(--uma-text-faint); text-decoration-color: var(--uma-text-faint); }',
		'.usd-roster-grow--off > .usd-roster-gc { background: var(--uma-surface-sunken); color: var(--uma-text-faint); }',
		'.usd-roster-grow--off .usd-roster-pt { color: var(--uma-text-faint); }',
		'.usd-roster-grow--off .usd-roster-got, .usd-roster-grow--off .usd-roster-maybe { border-color: var(--uma-text-faint); }',
		'.usd-roster-grow--off .usd-roster-maybe { background: var(--uma-text-faint); }',
		'.usd-info-offrow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--uma-sp-2); }',
		'.usd-ptneed-boxline { display: block; margin-top: var(--uma-sp-1); }',
		// ───── シナリオの固定イベントの列 ─────
		// 列見出しの印は画像（.usd-roster-ico）
		'.usd-roster-evbtn--scen { display: inline-flex; align-items: center; justify-content: center; }',
		'.usd-roster-choicestate { flex: none; font-size: var(--uma-fs-2xs); line-height: var(--uma-lh-2xs); font-weight: 600; padding: 0 var(--uma-sp-1-5);',
		'  border: 1px solid var(--uma-border-strong); border-radius: var(--uma-r-tool); color: var(--uma-text-subtle); }',
		// ───── 画面の高さに合わせる ─────
		// デスクトップ（641px 以上）: 表の高さを、画面の高さから FAB の置き場（ページが --usd-fab-dock に入れる）とわずかな余白を引いた値にする。
		// ①のタブは本文の最後が表なので、ページを下端までスクロールすると表が画面いっぱいに見える（最小 360px）
		// special はタイトルの行と帯が上に残るので、その高さ（--usd-sticky-top。無いページは 0）も引く（下端までスクロールしたとき表の上が隠れない）
		'@media (min-width: 641px) { .usd-roster-grid-wrap { max-height: max(360px, calc(100dvh - var(--usd-fab-dock, 96px) - var(--uma-sp-6) - var(--usd-sticky-top, 0px))); } }',
		// スマホ（640px 以下）: 余白を詰め、育成ウマ娘とサポートカードを1つの帯にまとめる
		'@media (max-width: 640px) {',
		'  .usd-roster { gap: var(--uma-sp-1); }',
		'  .usd-roster-sec { gap: var(--uma-sp-1); }',
		'  .usd-roster-top { gap: var(--uma-sp-1); padding-bottom: var(--uma-sp-1); border-bottom-width: 1px; }',
		'  .usd-ntabs { padding-bottom: 0; }',
		'  .usd-roster-lower { gap: 0; padding: var(--uma-sp-1) var(--uma-sp-1-5); background: var(--uma-surface-sunken);',
		'    border: 1px solid transparent; border-radius: 0; }', // 面。枠は太さを残して透明に
		'  .usd-roster-lower .usd-roster-sub { background: transparent; border: 0; border-radius: 0; padding: 0; gap: var(--uma-sp-1); }',
		'  .usd-roster-lower .usd-roster-sub + .usd-roster-sub { margin-top: var(--uma-sp-1); }',
		'  .usd-roster-pickbox, .usd-roster-slot { min-height: 30px; }',
		'  .usd-roster-pickbtn { padding-block: var(--uma-sp-1); }',
		'  .usd-roster-clearbtn { min-height: 28px; }',
		'  .usd-roster-ptsum.usd-bandbox { padding: 4px; }',
		'  .usd-roster-sumrow { gap: 2px 2px; }',
		'  .usd-roster-sumrow .usd-roster-sumbtns { gap: 2px; }',
		'  .usd-roster-sumrow .usd-roster-togglebtn { padding-inline: 3px; }',
		'  .usd-roster-sumtext { padding: 0; }',
		'  .usd-evo-btn { padding: 0 6px; gap: 3px; }',
		'  .usd-roster-ptsum { gap: 0; }',
		'  .usd-roster-prev { font-size: var(--uma-fs-xs); line-height: var(--uma-lh-xs); }',
		'  .usd-roster-filtersel { padding-block: var(--uma-sp-0-5); min-height: 28px; }',
		'  .usd-roster-pt { font-size: 11px; line-height: 1.2; }',
		// 2文字の名前（22px）は min-width:28px だと中央寄せで左右に 3px ずつ空き、半角スペースが入ったように見える。
		// タップの領域は同じ 28px のまま、余白を負のマージンで外へ出して文字の位置を動かさない
		'  .usd-roster-skillname--btn { padding-inline: 3px; margin-inline: -3px; }',
		'  .usd-roster-filterrow { gap: var(--uma-sp-1); }',
		// ②: 本育成編成のボタンと継承固有を375px で1行に。収まらない幅ではこの行だけ横に送る（ボタンの文字は切らない）
		'  .usd-roster-linkrow { gap: var(--uma-sp-1); }',
		'  .usd-roster-linkrow > .usd-roster-linkbtn { flex: none; padding-inline: var(--uma-sp-2); }',
		'  .usd-uniq { padding-inline: var(--uma-sp-2) var(--uma-sp-0-5); }',
		'  .usd-uniq-label { padding-right: var(--uma-sp-0-5); }',
		// 必要スキルPt の3つのチップ（「＋超優先：X,XXX Pt」…）を1行に。収まらない幅では横に送る
		'  .usd-ptneed { padding-inline: var(--uma-sp-2); }',
		'  .usd-ptneed-chips { flex: 1 1 100%; flex-wrap: nowrap; gap: var(--uma-sp-1); overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain; }',
		'  .usd-ptneed-chips::-webkit-scrollbar { display: none; }',
		'  .usd-ptneed-chip { flex: none; padding-inline: var(--uma-sp-1-5); }',
		// 表: 行を詰める（チェック・名前・Pt が1行に収まる範囲。文字は 11px 以上・タップの領域は 28px 以上。漏斗は 24px 以上）
		'  .usd-roster-gc { padding-block: 1px; }',
		'  .usd-roster-gh { padding: var(--uma-sp-0-5); }',
		'  .usd-roster-ghbtn { height: 24px; }',
		// スマホでは表の中だけをスクロールする作りにせず、ページ全体をスクロールする（C-132）。
		// 表は高さの上限なし。縦にはスクロールしない箱にする（overflow-x: clip は箱をスクロールの器にしないので、列見出しの sticky がページに対して効く）。
		// 列見出しは、ページが固定する帯の直下（--usd-sticky-top。帯の高さはページが入れる。無ければ 0）に残す。最後の行が「＋」に隠れないことは、ページの下の余白で保つ
		'  .usd-roster-grid-wrap { max-height: none; overflow: visible; overflow-x: clip; }',
		'  .usd-roster-gh { top: var(--usd-sticky-top, 0px); z-index: 2; }',
		'}'
	];

	global.UmaSkillDeckStyles = { version: UMA_SKILL_DECK_STYLES_JS_VERSION, lines: LINES };
})(window);
