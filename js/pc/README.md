# 新しい画面（PC版 js/pc/・css/pc/、スマホ版 js/sp/・css/sp/）の手引き

幅 1200px 以上で出る PC版と、1199px 以下で出るスマホ版。**スマホ版の決まりは 10 にまとめてある**（1〜9 は PC版。計算・保存・つなぎ・囲いの決まりは両方に効く）。
今の画面（special.html・exam.html・deck-alpha.html の中身）は隠れたまま動いていて、
新しい画面はその部品とデータを使う。保存データの形は変えない。

## 1. 自分の画面を作るときに触る所

| 画面 | 触ってよい所 | 登録の名前 | 出るページ |
|---|---|---|---|
| UmaStar の編成 | `js/pc/umastar/`・`css/pc/umastar.css` | `umastar`（はじめに出る） | special |
| 取り込みから結果まで | `js/pc/import/`・`css/pc/import.css` | `import` | special・exam |
| UmaExam | `js/pc/exam/`・`css/pc/exam.css` | `exam`（はじめに出る） | exam |
| Deck | `js/pc/deck/`・`css/pc/deck.css` | `deck`（はじめに出る） | deck |
| サポカの順位表 | `js/pc/support-rank/`・`css/pc/support-rank.css` | `support-rank` | special・deck |

検査は `tests/pc/<画面>.test.mjs` に足す。**この表の外（`js/pc/` 直下・`tokens.css`・`parts.css`・`icons.js`・3つの HTML・今の JS）は触らない。**
足りないものがあれば、土台のスレッドへ「名前・引数・何に使うか」を書いて頼む。

### 取り込みの部品の出口

- `view.slots` の `hooks` に足せる物（無ければ今までどおり）：`head(s, busy)`（親セットの見出しに足す部品）・`empty()`（空の枠に出す字。あれば押しても選ばない）・`headKey()`（`head` を作り直すときの鍵）・`noNext()`（次に選ぶ枠を強調しない）。
- `model.busy()` の返り値に `video`（動画・取り込みの処理中）を足した。`view.runBox` は、動画の処理中は進み具合を出さず、ボタンを押せなくする。
- `model`：`mode()`・`setMode('shot'|'video')`・`canCapture()`・`pickVideo(s)`・`capture(s)`・`openTab('list'|'result'|'select')`・`setWrap(s)`・`setHasVideoParts(s)`・`videoBoxes()`・`keepCaptureInBox()`・`releaseCapture()`。`pickVideo` と `capture` は、押した操作の中で呼ぶ。
- `js/pc/import/media.js`：`view.videoToggles(root, model)`、`view.lender(shell)`（今の画面の部品の貸し借りを `sync(list)` で）と、`view.listVideo(root, model, shell)`（因子一覧の動画の枠。返り値 `update(on)` は `{ live, result }`）。
- PC版の取り込みの画面は、UmaExam も UmaStar も `js/pc/exam/main.js`・`css/pc/exam.css` の1つ。UmaStar は `js/pc/umastar/capture.js` が `UmaPc.exam.define('take', tool)` で、対象スキル・設定の項目・★の印など中身の違いだけを渡す。**配置・名前・見た目を変えるときは main.js と exam.css だけを直す**（両方に効く。位置と大きさが同じかは `tests/pc/run-pc-import.mjs --part=same` が測る）。
- 本育成結果・因子選択は、PC版が `js/pc/exam/side.js`、スマホ版が `js/pc/exam/solo.js`。

## 2. 試し方

切り替えは3つの HTML の `<meta name="uma-pc-ui" content="off">`（off＝全員が今の画面／opt-in＝押した人だけ新しい画面／on＝はじめから新しい画面）。新しいサイトは share-server/build-site.mjs が on にする。on のときは右上の切り替えの名前が「旧画面」になり、入＝前の画面（新旧の選びの持ち方は同じ）。
off のままでも、自分のブラウザだけ入にできる。コンソールで次を打って開き直す（やめるときは removeItem）。

```js
localStorage.setItem('uma-pc:trial', 'on')   // PC版
localStorage.setItem('uma-sp:trial', 'on')   // スマホ版（1199px 以下）。印は <meta name="uma-sp-ui"> で、PC版と別に入切できる
```

新旧の切り替えは、画面の右上の端に1つだけある（土台が置く。新旧で同じ場所。スクロールバーの幅もよける。`tests/pc/run-pc-switch.mjs` が全部のコマで場所を見る）。画面を替える所は `js/pc/boot.js` の `swap` の1か所で、画面全体の演出は `UmaPc.effect`（`js/pc/switch-fx.js`「帯がつながる」。つまみがすべり終わったあとに動く）。やめるときは `js/pc/boot.js` の `switch-fx.js` を読む1行を消せば、演出なしで替わる。上の行の右の端はその分を空けてあるので、`ctx.top` の中だけを使う。
選んだ画面は `uma-tools-ui`（`new`・`old`）にこの端末で覚える。幅によらない共通の鍵で、PC版で「前の画面」にした端末は、スマホ版でも前の画面になる。

## 3. 画面の登録

```js
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	UmaPc.screen('umastar', {
		// 1回だけ呼ばれる。今の画面の準備は済んでいる。Promise を返してもよい
		async mount(ctx) {
			// ctx.top  … 上の行の中（この画面の分）   ctx.body … 上の行より下の全部（この画面の分）
			// ctx.bridge … 今のページとのつなぎ        ctx.shell … 枠（知らせ・小窓など）     ctx.arg … go に渡した値
			await UmaPc.need(['js/pc/umastar/calc.js', 'js/pc/umastar/list.js']);
			ctx.top.textContent = '…';
		},
		// 描き直し。reason: 'changed' データが変わった・'resume' 今の画面から戻った・'show' ほかの画面から戻った
		refresh(reason, arg) {}
	});
})();
```

- ファイルを増やすときは `UmaPc.need([...])`（書いた順に読む。`.css` も渡せる）。`?v=` は自動で付くので書かない。
- ほかの画面へ移る：`UmaPc.shell.go('import', 値)`。
- 自分の部品だけの名前空間は `UmaPc.umastar = {…}` のように、画面の名前で1つだけ作る。

## 4. 囲いと見た目

- 新しい画面は Shadow DOM の中。ページの CSS（Tailwind・common.css）は**届かない**。`document.querySelector` では**見つからない**ので、`ctx.top`・`ctx.body` から探す。
- 色・大きさ・書体は `css/pc/tokens.css` の変数だけを使う。**色の値を `css/pc/<画面>.css` や JS に直接書かない**（検査が止める）。変数の名前は T432 の見本と同じ。
  - 見本の CSS を写すときは、`:root` → `.pc`、`html.dark` → `.pc.dark`、`html,body` の指定は消す。`.dark .xxx` はそのままでよい。
- **地は3ツールとも方眼紙**（枠が敷いている。紙と線の色は3ツール共通・10px の目）。
  - 板・段・列には地の色を付けない（透明のままにして方眼を見せる）。
  - ほかの物の上に重なって後ろを隠す板（スクロールで固定した見出し・小窓）は `.u-paper` を付ける（方眼つきの不透明な地。`.u-pop` は初めから方眼）。`transform` の付いた要素の中では目がずれる。
  - 白い地（`--color-surface`）は、表のマス・入力欄・ボタンなど、字の読みやすさに要る所だけ。
- **選ぶ欄**は、ふつうの `<select class="u-input">` を書くだけでよい。開いた一覧は、枠（`js/pc/shell.js`）が `js/pc/select.js` で道具の色の一覧に替える（値・`input`・`change`・キーボードの働きは標準と同じ）。ブラウザ標準の一覧は使わない。いくつも選ぶ欄は、この一覧と同じ見た目（`css/pc/deck.css` の `.d-dd`）にする。ボタンのそばに開く小窓は、下の「ボタンのそばの小窓」。
- 共通の部品は `css/pc/parts.css`：`.u-btn`（`.p` 主・`.s` 小・`.q` 地なし）`.u-seg` `.u-input` `.u-check` `.u-pop` `.x` `.u-empty` `.lab` `.sp` `.row`。
- アイコンは `UmaPc.icon('名前')`（SVG の文字列）。形は `js/pc/icons.js` の表だけ。画面のコードに `<svg>` を書かない。グラフなどの図は `<svg data-chart …>` とする。
- 図の色を JS で使うときは、`getComputedStyle(ctx.body).getPropertyValue('--color-ink')` で取る。
- 効果の絵は `UmaPc.icon('ef-speed')` など（speed front accel nobi heal passive debuff course vision start other uniq）。24px 以上で使うときは `'ef-speed-l'`。地と縁も絵に入っているので、色の四角を後ろに敷かない。
- 色はツールごとに `tokens.css` の `.pc[data-tool="special"|"exam"|"deck"]` に入っている（UmaStar＝芝、UmaExam＝空、Deck＝土）。上の段は `.u-topbar`（UmaStar は `.u-ptbar` も）を付けるだけで、そのツールの色になる。中の部品はいつもの変数のままでよい。
- **Deck の土の色は仮で、茶色でない色に替わることもある。** Deck の画面の色は全部 `tokens.css` の変数から取り、`deck.css` にも JS にも色を直に書かない（検査が止める）。茶色だと決めつけた名前やコメントも付けない。足りない役の色は、`tokens.css` の `.pc[data-tool="deck"]` に役の名前で足す。表の濃淡は `--heat-lv1`〜`--heat-lv6` と `--heat-lv1-ink`〜、フレンドの親は字の色でなく握手の絵（`js/pc/icons.js` の shake、色は `--friend-*`）で示す。
- **細部の色**（値は `tokens.css`。黒や赤で塗らず、道具の色はツールの色から取る）

  | 部品 | 使う変数 |
  |---|---|
  | 主なボタン・「追加」・選んだ所・チェック欄の枠と塗り | `--color-selected`・`--color-selected-ink`（`.u-btn.p`・`.u-seg`・`.u-check` は済み） |
  | 押してある絞り込みの札・「除外」の帯 | 地 `--ui-chip-bg`・字 `--ui-chip-ink`・線 `--ui-chip-line`（塗りつぶさない） |
  | 知らせ | `--ui-toast-bg`・`--ui-toast-ink`（`.u-toast` は済み） |
  | 段階の見出し（序盤0・中盤1・終盤2・最終盤3） | 地 `--phase-head-0`・字 `--phase-head-ink-0`・線 `--phase-head-line-0`。中の字と数は全部、見出しの字の色を継ぐ |
  | 「段階を問わない」の見出し | 地 `--phase-head-any`・字 `--phase-head-any-ink`・線 `--phase-head-any-line` |
  | UmaStar の PC版の、行のまとまりの見出しと縦の線 | 線 `--hl`（`umastar.css` の `.gp`）。入手元はカードの種類の色、段階は段階の色、因子周回は紫、ほかは字の色。地はどれもカードと同じ `--color-surface` で、色は縦の線だけ |
  | UmaStar の PC版のコース図 | `--course-*` を `.pc[data-tool="special"]:not(.sp)` で差し替え（スマホ版には当てない） |
  | 段階の柱・点など、鮮やかな色で示す所 | `--phase-0`〜`--phase-3` |
  | サポカの上端の線・種類の札 | 線 `--type1-line` など、札の地 `--type1-bg` など（0 継承・1〜5 種類・6 友人・7 シナリオ） |
  | 上の段の横棒の本育成 | `--tm-own`・`--tm-own-ink` |
  | 親の札の横棒の地・重なり・段階の棒 | `--bar2-bg`・`--parent-dup`・`--parent-meter-color` |
  | 入手元の印（親から継承） | `--marker-other` |
  | 「数えていないスキル」の左の線 | `--note-line`・太さ `--note-line-w`（赤は不足と注意だけ） |
  | 親の行の上の線 | `--shelf-line` |
  | UmaStar の本育成・因子周回の領域 | 線・地・見出しの地・札の字の順に `--zone-own-line`・`-bg`・`-head`・`-ink`、`--zone-factor-line`・`-bg`・`-head`・`-ink` |
- **読み取りの結果の色**（`.pc` に置いた。UmaStar の③でも使う）：`--color-parent-a`・`--color-parent-b`（親A・親B の線）、`--color-star`・`--color-star-empty`、`--color-sp70-ink`・`-bg`、`--color-green-ink`・`-bg`、`--color-mark-green`・`-plain`・`-factor`・`-gene`。`--star-1`〜`--star-4` は親の★の濃さの段で、別の役。
- 結合画像（canvas）はページ側の関数が描くので、ここの色とは関係ない。
- CSP のため、`style` 属性と `<style>` は使えるが、`onclick="…"` と `eval` は使わない（Deck では動かない）。

**金スキルと進化スキルの色**：スキルの名前が出る所では、どこでも次の2つで見分ける（暗いときの値も入っている。`.dark` の規則は書かない）。

```css
.○○.gold { background: var(--row-gold-bg); box-shadow: inset 2px 0 0 var(--row-gold-line) }
.○○.evo  { background: var(--row-evo-fill); box-shadow: inset 2px 0 0 var(--row-evo-line) }
```

## 5. 枠（UmaPc.shell）

| 名前 | 中身 |
|---|---|
| `go(name, arg)`・`current()` | 画面を移る・いまの画面の名前 |
| `toast(文, { kind:'warn', action:'元に戻す', onAction, ms })` | 知らせ |
| `openPop(題, fill(box), onClose, at)`・`closePop()` | 小窓（1つだけ。押した部品のそばに出る。Esc・外側・✕ で閉じる） |
| `onKey(fn)` | キーを受ける。使ったら true を返す。返り値は外す関数。`document` に keydown を付けない |
| `rail([{ id, icon, label, onClick, mark, title, disabled, on }])` | 左の列の、ツールの下のボタン（線で区切る）。もう一度呼ぶと全部入れ替わり、`[]` で消える。そのページのどの画面でも出たまま。`mark` は「β」などの小さい字、`title` は読み上げと説明、`on` は選んでいる印。PC版だけ。例：`rail([{ id: 'still', icon: 'camera', label: '静止画', title: '静止画を取り込む', onClick }, { id: 'video', icon: 'movie', label: '動画', mark: 'β', title: '動画を取り込む（βテスト）', onClick }])` |
| `captureRail(onClick(id), more(id))` | 左の列の「静止画」「動画」。3ツールとも枠がはじめから同じ場所に出す（Deck は「準備中」で押せない）。画面は、作るときにこれで押したときの動きを渡す（`id` は `still`・`video`。`more` で `label` などを書き換える。取り込みの画面を開いているあいだは `on: true` を返すと、ツールの印と2つ点く。色は `--rail-cam-on-*`）。画面ができる前に押されたものは、渡した時に動く |
| `borrow(el, place)` | 今の画面の要素を、ページの CSS のまま囲いの中に見せる。返り値は返す関数。今の画面へ切り替わると自動で戻る |
| `refreshAll(reason)` | 作ってある画面の全部へ refresh |

**キーボードで選んでいる所**：描き直しで消えても、枠が同じ物（無くなったときは近い物）へ戻す（`shell.js` の `keepFocus`）。見分けには `data-*`・`id`・`aria-label`・字を使う。並びの中の同じ字のボタンには、`data-*` に中身の id を付ける。画面の側で `focus()` を足さなくてよい。

**お知らせ**（UmaStar・UmaExam。PC版・スマホ版とも枠が全部受け持つ。画面の側で書くものは無い）：読んでいない新しいお知らせは、ページを開いてはじめの画面ができたあとに自動で開く。メニューの「お知らせ」は更新履歴のタブから開き、「お知らせ」のタブへ移れる。画像・文・日付・既読の記録は今の画面と同じもので、どちらで読んでも、もう一方では出ない。更新履歴だけを見て閉じたときは既読にしない。読んでいる途中で幅や新旧が替わったときは、替わった先でもう一度出す。
**画面の検査は、始める前に `closeNews(page)`（`tests/pc/lib/news.mjs`）を呼ぶ。** 呼ばないと、開いたお知らせが画面をふさぐ日がある。

この端末だけの表示の好みは `UmaPc.prefs.get(名前, 既定)`・`set(名前, 値)`（鍵は `uma-pc:名前`。名前は `umastar.xxx` のように画面の名前で始める）。

### ボタンのそばの小窓

小窓（`openPop`）は、**何も指定しなければ押した部品のすぐそばに出る**（地は暗くしない）。下か上に全部入ればそこ、入らなければ横、それも無ければ広い側で中を送る。スマホ版は、下か上に全部入るときだけそばに出し、入らないときは下から出る。
真ん中（`{ center: true }`。スマホは下から）にするのは、そばでは不都合な理由がある物だけで、理由を言えること（例：画像を大きく見る、画面いっぱいの一覧）。「前がそうだった」は理由にしない。

```js
shell.openPop(題, fill, 閉じたとき);                                  // 直前に押した部品のそば
shell.openPop(題, fill, 閉じたとき, { anchor: 部品, width: 320 });    // そばを指定。UmaStar では T.pop(題, html, 'r'|'f', { anchor, width })
```

- 「？」の説明は `width: 300` の小さい吹き出しにする。
- 同じ題の描き直しと、そばの小窓の中から開いた小窓は、前と同じ場所に出る。Esc・外側・✕ で閉じ、フォーカスは元へ戻る。
- 押していないのに開く小窓（読み取りが終わった知らせなど）は、`center: true` を付ける。
- 開いたままにする小窓は、`openPop` を呼び直さず、押した印（`aria-pressed`）だけを付け替える。

## 6. 保存（いちばん大事）

**保存データを書くのは、今の部品だけ。** 新しい画面は `localStorage`・IndexedDB を直接書かない（検査が止める）。
今の画面も同じページの中で動いていて写しを持っているので、直接書くと、その次の今の部品の保存で消える。

- UmaStar：`bridge.roster.ops.…`・`bridge.sets.ops.…`・`bridge.core.outside.…` を呼ぶ。呼ぶと今の画面と同じ「保存・元に戻す・描き直し」が走り、終わると `refresh('changed')` が1回届く。自分で描き直しを呼ばない。
- UmaExam：今のページの関数（`setTargetScopeMode` など）を `bridge.call('名前', 引数)` で呼び、`bridge.changed()` を呼ぶ。
- Deck：`bridge.core.store` で書き、**書いたあとに必ず `bridge.saved()`**（別のタブと今の画面が読み直す）。読み書きの約束は 9。

## 7. つなぎ（ctx.bridge）

共通：`ready()`・`get(名前)`・`call(名前, 引数…)`・`has(名前)`・`until(条件)`・`changed()`

今のページの変数・関数を使うときは、**先に表に書く**。表は自分のフォルダのファイルに書いてよい（`js/pc/umastar/names.js` など。main.js から need で読むか、main.js に書く）。

```js
	UmaPc.definePage('both', {
		persons: function () { return persons; },
		processImagesAndStitch: function () { return processImagesAndStitch; }
	});
```

- 1つめは `'special'`・`'exam'`・`'both'`。1行は `名前: function () { return 名前; },` の形だけ（検査がこの形で読み、名前がページにあるかを確かめる）。
- 使うのは `bridge.get('persons')`、`bridge.call('processImagesAndStitch')`。値は毎回取り直す（ページが中身を入れ替えるため）。
- 今の画面のトースト（`showToast`）は、新しい画面のあいだ自動で新しい画面に出る。

### special（UmaStar）

`bridge.core` ＝ `UmaSkillDeckCore`、`bridge.sets` ＝ セットと②の部品、`bridge.roster` ＝ ①の部品。

**bridge.sets**：`getCurrent()` → `{ kind:'draft'|'template', templateId, name, set }`（写し）・`getSelection()`

**bridge.sets.ops**

| 名前 | 中身 |
|---|---|
| `selectSet(id)` | セットを開く。`''` は「＋新規」 |
| `commitNameEdit(name, { undo:true })` | 名前を付ける。「＋新規」では、その名前で保存して開く（空は false）。`undo` を付けると、保存済みのセットの名前の変更だけを「元に戻す」に積む |
| `duplicateTemplate(id?)`・`deleteTemplate(id?)` | 複製・削除（省くといまのセット） |
| `resetDraft()` | 「＋新規」を空にする。**元に戻せないので、先に確かめる** |
| `setScope(key, on)` | シナリオ因子・遺伝子などの節の入／切 |
| `commitAddPlan(label, { add, already, roster, race })` | スキルをまとめて足す（足せない id は除く） |
| `addSkill(id)`・`removeSkillFromEditing(id)`・`clearEditingSkills()` | 1つ足す・外す・全部外す |
| `setFactorCircleKept(id, keep)` | ②の ◎ を取るか |
| `setInheritedUnique(key, value)`・`setParentHintLevel(lv)`・`selectTier(tier)` | 継承固有・親のヒントLv・優先の段 |
| `setUsablePt(value)` | 使えるPt。0以上の整数か null（消す）。読むのは `getCurrent().set.usablePt`。変えたときだけ true（元に戻せる） |
| `addOutside({ cardIds, skillIds })` | オススメサポの「この編成を足す」。カードとスキルを1回の「元に戻す」で入れる。返り値は足したスキルの id（足せるスキルが無ければ `[]` で、カードも書かない） |
| `await getStylePlan()` | 脚質オススメの中身。`{ ok:true, race, style, distLabel, noPlan, sections:[{ key, label, note, rows:[{ id, name, gray, reason, reasonText, defaultOn }] }], skip }` か `{ ok:false, message }`。足すときは `commitAddPlan('脚質オススメ', { add, …skip })` |
| `setFactorCard(index, id)`・`clearFactorCard(index)` | 因子周回のサポカ。返り値は `''` か、入れられない理由の文 |
| `addFound(mode, ids)` | 探して見つけたスキルをまとめて足す。`mode` は `'filter'`（条件で検索）・`'search'`（テキストで検索）・`'paste'`（貼り付け）・`'ocr'`（スクショ）。足せない id は除く。知らせと「元に戻す」は今の「追加」と同じものが出るので、画面で出さない。返り値は足した id |
| `blockedReasonOf(id, mode)` | 選べない理由（`'追加済み'` など。選べるなら `''`） |
| `ptBreakdown()` | ②の合計の内訳の文の配列（今の、合計を押した小窓と同じ文） |
| `overlapInfo(id)` | Pt がマイナスの行の説明。`[{ text, el }]`（今の、その Pt を押した小窓と同じ文）。null の行は押せる見た目にしない |

**「元に戻す」に積むとき**：`setInheritedUnique`・`setParentHintLevel`・`setFactorCard`・`clearFactorCard` と、下の `bridge.roster.ops` の `setUma`・`changeCards`・`setEventChoice`・`setSkillTaken`・`clearOffSkills`・`evoSetChoices`・`setPtSetting`・`setFilter` は、最後の引数に `{ undo:true }` を付ける（付けなければ積まない。返り値は同じ）。その操作で変わった項目が全部、1回で戻る。`setFactorCircleKept`・`setCircleKept`・`setResultPick`・`setAcquirePick` は、今の画面と同じで、付けなくてもいつも積む。

**bridge.roster**：`getRoster()`（写し）・`getSkillIds()`

**bridge.roster.ops**

| 名前 | 中身 |
|---|---|
| `setUma(id)` | 育成ウマ娘（`''` で外す） |
| `changeCards([6つ])` | サポカ（null は空き）。返り値は `''` か、入れられない理由の文 |
| `setEventChoice(eventKey, index)`・`setResultPick(eventKey, pos)`・`setAcquirePick(eventKey, stage)` | イベントの選択肢・結果・入手の段階（null で戻す） |
| `setSkillTaken(id, taken)`・`clearOffSkills()` | 取る／取らない |
| `setCircleKept(id, keep)`・`evoSetChoices(map)` | ◎・進化 |
| `setPtSetting(key, value)` | Pt の設定 |
| `setFilter(axis, value, { undo:true })` | 絞り込み。`undo` を付けたときだけ「元に戻す」に積む |
| `resetContent()` | ①を空にする（元に戻せる） |
| `evoView()`・`markEvoSeen()` | 進化の画面の中身・見せたことの記録（下） |
| `memberInfo(memberKey)`・`markAcquireSeen()` | その人の未選択の数など・条件つきのイベントを見せたことの記録（下） |
| `unsureSkills()` | 選択肢しだいのスキル（下） |
| `ptBreakdown()` | 合計の内訳。`{ lines: [今の「？」の小窓と同じ文], unknownLevelSkillIds: [ヒントLv が分からないスキルの id] }` |

**選択肢・進化の見せ方**

```js
const ro = bridge.roster.ops, res = bridge.core.screen.rosterSkillResultOf(bridge.roster.getRoster());

// 選択肢（出口は前からある）。e は res.events の1つ
e.auto;                                        // 自動で選ばれているか（札「自動」を出す）
c.label || '選択肢' + (c.index + 1);           // e.choices の1つの名前（番号）
ro.setEventChoice(e.eventKey, e.chosen === c.index && !e.auto ? null : c.index, { undo: true });   // もう一度押したら未選択に戻す
ro.setEventChoice(e.eventKey, null, { undo: true });                                              // 「未選択に戻す」

// 未選択・未確認の数。memberKey は res.members の key。いない人は null
ro.memberInfo(key).unsel;                      // 「!」に出す数（未選択＋見ていない条件つきのイベント）
ro.markAcquireSeen();                          // イベントの画面を開いたときに呼ぶ。条件つきの分が消える（見ていないものは res.acquireEvents の unseen）

// 選択肢しだいのスキル（表の△）
ro.unsureSkills();                             // [{ skillId, from: [{ memberKey: 持ち主, eventKey, title, labels: ['選択肢1', …] }], base, pt, hintLevel }]。pt は参考値（合計に入れない）。base が null＝Pt 未収録・0＝Pt 不要

// 進化
const v = ro.evoView();                        // { picked, max, alert, condition, a: [{ baseId, choice, targets: [{ id, line, desc, on, off, marks, missing }] }], b: { limit, picked, entries: [{ baseId, id, line, desc, on, off, reason }] } }
v.alert;                                       // 確認が必要（「！」を出す）。シナリオの進化を見せたら ro.markEvoSeen()
const done = ro.evoSetChoices({ [baseId]: id }, { undo: true });   // 選ばないは 'none'
```

- 進化の `off` は選べないもの（灰にする）。衣装の進化は、`line`（条件の文）のうち `marks.lineRanges`（[始まり, 終わり] の並び）の所が合わない語。`missing` は、要るのに取っていないスキルの id。シナリオの進化は `reason` が理由の文。
- `evoSetChoices` は、シナリオの3つ目と、選べない進化先を書かずに **false** を返す（前に選んだものが断りなく外れることは無い）。false のときは `reason` を知らせに出す。

**条件で検索**（`bridge.sets.ops.search`）

```js
const s = bridge.sets.ops.search;
await s.open();                                // 小窓を開くたびに呼ぶ（データを読み、既定の条件に戻す）
const v = s.view();                            // { axes: [{ key, label, hint, options: [{ value, label, on }], picked, distance }], roster, low: { label, on }, position: { label, on }, count, rows: [{ id, name, blocked }] }
s.set(axisKey, value, on); s.setDistance(text); s.setLow(on); s.setPosition(on); s.clear(axisKey);   // 変えたら view() を読み直す。clear() は全部
bridge.sets.ops.addFound('filter', ids);       // まとめて追加。足したあとも view() を読み直す（blocked が「追加済み」になる）
```

- `distance` は距離の軸だけにある（`{ text, state, message }`）。`message` があれば欄の下に出す。`blocked` は選べない理由（空なら選べる）。`low`・`position` が null のときは、そのボタンを出さない。`position`（「中団・後方除外」）は脚質が逃げのときだけ出て、`open()` のあとは入っている。外した中身は `rows` に反映済みなので、画面で絞らない。

**スクショで追加**（`bridge.screenshots`）

```js
const r = await bridge.screenshots.read(files, (text) => { … });   // text は進み具合の文。見本の画像は bridge.screenshots.guideImage・読んでいる途中は busy
// null＝読んでいる途中か、画像が無い。{ error, rows, white, gold, summary, notes, unreadable }
bridge.sets.ops.addFound('ocr', ids);
```

- `error` があれば知らせに出して終わる。`rows` は「貼り付けて追加」の `core.matchPastedSkillText` と同じ形なので、同じ画面で見せる。加えて `panelImage`（その行の切り出し）と `autoAccepted`（true の行だけ、はじめから選んでおく）が付く。
- `summary` は行の上に出す要約の文。`notes` は読めなかった画像の知らせ（文の配列）。`unreadable` は字を読めなかったパネル（`panelImage` を並べて見せる）。
- 時間がかかるので、読んでいるあいだは `UmaPc.lockSwitch(true)`。

**読み替え辞書**（`bridge.dictionary`）：`text`（1行に「読み間違い = 正しい名前」）・`set(text)`（入力のたびに呼ぶ。保存も今の画面と同じ）・`count`・`status`（知らせの文）・`warn`（赤で出すか）。空にするのは `set('')`。

**結合画像に色を付ける**：`await bridge.openStitchColor(setIdx)`。今の画面の「色を付ける」が、枠の上に画面いっぱいに開く（保存・色の組み合わせ・Esc も今のまま）。セットの番号は 0（親A）・1（親B）。結合画像が無いとき・作り直しが要るときは false（理由は知らせに出る）。閉じると今の画面の結合画像の `img` が差し替わるので、写しを出している画面は `src` を読み直す。

**順位表（「オススメの組」と因子周回のオススメサポ）**：計算も入れる処理も今の小窓と同じ関数を通る。画面では計算しない。

```js
let h = bridge.roster.ops.rankSets({ sort: 'kinds', onUpdate: ({ ranks, done }) => draw(ranks, done) });   // 本育成編成。sort は 'kinds'（種類数順）か 'pt'（Pt順）
h.cancel();                                   // 並びを替える・小窓を閉じる・編成が変わったときは、先に取りやめる
bridge.roster.ops.applySet(ranks[i]);          // 6枚とイベントの選択肢を入れる。「元に戻す」1回で戻る。changeCards だけで入れない（選択肢が抜けて数が合わない）

h = bridge.sets.ops.rankOutside({ sort: 'kinds', prevPins, onPinNg, onUpdate: ({ ranks, done, result, none }) => … });   // 因子周回
const ids = bridge.sets.ops.selectOutsideRank(ranks[i], none);   // 順位を選んだとき（1位を出すときも）。はじめにチェックを付けるスキルの id が返る
bridge.sets.ops.addOutsideRank(ranks[i], checkedIds);            // 今の「追加」。返り値と「元に戻す」は addOutside と同じ
```

- `onUpdate` は1位が出たら1回、そのあと1組ごとに呼ばれる（多くて5位まで）。`done` が真になったら終わり。組が無いときは `ranks` が空で `done` が真。同じ `sort` でも、押し直したら最初から計算する。
- `ranks` の1つ＝`{ rank, cardIds, values: { kinds, gold, pt, training }, result }`。`pt` は数（読めないときは null）。`training`（トレーニング性能）は準備中で、いつも null。null のあいだは Coming Soon と出す。値が増えるときは `values` に足す。`result` は `core.outside.solve` の結果と同じ形（カードごとのスキル・選択肢）。
- 因子周回の `result` は1位の計算の結果で、組が無い理由（種類の指定が満たせないなど）を見るのに使う。`none` は、入る組が無いので外して計算したピン。
- 因子周回で枚数・種類・固定・外すを変える前に `bridge.sets.ops.pinsSurvive({ count, typeMin, pinned, excludeCardId }, none)`（変えるものだけ渡す）を見る。false なら変えずに知らせる。変えるのは `core.outside.setOptions`・`setExcluded`、除外を戻すのは `clearExcluded`・`recommendExcluded.clear`。変えたら `rankOutside` を呼び直す（「再計算」も同じ）。
- ピンを押したとき：`core.outside.pinCheck(押したあとのピン)` が `ng` なら付けない。`ok` のほかは、付けてから `rankOutside({ prevPins: 押す前のピン, onPinNg })`。入らなければピンを戻し、`onPinNg()` を呼んで計算し直す。

**bridge.core.screen**（計算とデータ。見本の `_x` と同じ名前）：
`cardsWithSkill` `rosterPtInputsOf` `skillPtData` `desc` `computeRosterPt` `computeFactorSetPt` `findUma` `findCard` `findSkill` `raceBlocksSkill` `isPositionSkill`（位置の条件＝中団・後方のスキルか） `rosterSkillResultOf` `visiblePartOf` `cardTypeOf` `isLowEffectSkill` `rosterFixedSureIdsOf` `raceShortText` `raceCondText` `raceDateText` `loadSkillPtData` `loadSkillDescriptions` `loadSkillEvolutions` `loadRecommendedSkills` `loadNonSupportSkills` `loadExtraCatalog` `rec()` `non()` `evolutionPlanOfRoster` `raceConditionSkillIds` `resolve(roster)`

`core.outside.setNoPlan({ undo:true })`（本育成編成なし）は「元に戻す」に積む。`core.undoTop()` は、次に戻る1件の `{ seq, text }`（無ければ null）。まとめて変わる操作は画面の側で `T.bulk(fn)` に包むと、積んだときに「元に戻す」つきの知らせが出る（同じ所を押せば戻る操作は包まない）。

**ほか**：`core.onChanged(fn)`（つなぎが受けているので、画面はふつう使わない）・`core.refreshFromSaved()`（部品の外で保存データを書いたあとに呼ぶ）・`core.performUndo()`・`core.onUndoChanged(fn)`・`core.outside.…`（レース・本育成編成なし・サポカ外など。レースは `setRace(row, { undo:true })` で「元に戻す」に積む）

### exam（UmaExam）

先に表に入れてある名前：`skillList` `targetScopeMode` `setTargetScopeMode` `countMode` `setCountMode` `setScenarioFactorsAll` `setAptitudeGenesAll` `raceFactorsOn` `setRaceFactorsOn` `setOtherFactorsOn` `effTiers` `effBounds` `toggleEffTier` `setEffBoundStep` `resetEffSettings`

### deck（Deck）

`bridge.core` ＝ `window.DeckAlpha`（計算・`store`・`assemble` など）、`bridge.support` ＝ `window.DeckAlphaSupport`、`bridge.saved()`。
新しい画面から始めたときは今の画面の JS（`js/deck-alpha.js`）を読まない。右上の切り替えで前の画面にしたときに読む。

## 8. 検査

```
node tests/pc/run-pc-tests.mjs
```

1秒以内・何度でも・ほかのスレッドと同時でよい。文法・名前がページにあるか・保存を直接書いていないか・色とアイコンの直書き・変数の名前・保存の往復を見る。
自分の計算の検査は `tests/pc/<画面>.test.mjs` に `export default ({ check, read, loadCore, ROOT }) => { … }` の形で置くと一緒に回る（`loadCore(保存データ)` で計算の部品をブラウザなしで動かせる）。

`node tests/pc/run-pc-screen.mjs` は枠の画面の検査（3ページの入口だけ）。`test:visual` と同じロックを取るので、同時に1本だけ。
`node tests/sp/run-sp-screen.mjs` はスマホ版の枠の画面の検査（13の大きさ・「戻る」・横めくり・知らせ）。同じロックを取る。
`node tests/pc/run-pc-exits.mjs`・`run-pc-star-more.mjs` は UmaStar の部品の出口（`sets.ops` など）、`run-pc-news.mjs` はお知らせの検査。同じロックを取る。

`node tests/pc/run-pc-import.mjs` は UmaStar の取り込みの画面、`run-pc-exam-queue.mjs`（UmaStar は `--tool=star`）は読み取りの順番待ち・動画・ウィンドウの検査。同じロックを取る。

`node tests/pc/run-pc-look.mjs` は UmaStar の見せ方（行の札・Pt の列・カーソルを当てたときの帯・フレンドの ON/OFF・親が多いときの欄）の検査。同じロックを取る。

## 9. 落とし穴

- 今の画面は隠れている（`display:none`）ので、その要素の幅・高さは 0。大きさを測る処理を呼ばない。
- 今の画面のお知らせの小窓は、隠れたまま開いていることがある。既読にしないために、キーは枠が止めている。新しい画面でお知らせを読んで閉じると、隠れたほうも一緒に閉じる。
- Deck の保存：親と `meta.settings` は、知らない項目も残して書き戻す（読んだものに `Object.assign` で重ねる）。文書の頭（`docHead`）は、今の部品が決まった項目だけを書くので、新しい項目を足しても残らない。
- Deck の親を直す・消す（端末をまたいで同じ親と分かる印 `mark` と、消した記録 `gone` のため。どれも `bridge.core` の関数）：
  - 直すとき：中身を変える**前**に `touch(doc, 親)`。衣装・レースや周回のセット・脚質・持ち主のどれでも。
  - 消すとき：`const gone = bury(doc, 親)` → `removeParent(doc, id)` → `store.commit({ del, put, gone })`。
  - バックアップを読むとき：`js/deck-alpha.js` の読み込みと同じにする（同じ中身の親は印を引き継ぐ・1つの端末に同じ印を2人作らない・消した記録は今の端末のものを残す）。
- Deck の技能試験の表に出す親は `inExamTable(doc, 親)` で決める（`sets.includes('exam')` だけだと、UmaStar から登録した親が出ない）。
- Deck のセットに対象のスキルが1つも無いことがある（②が空のまま登録したとき）。そのときの行は、そのセットの親と祖が持つスキル（`js/deck-alpha.js` の `heldRows`）。
- 読んだかどうかは `wasRead(親か祖, id)`：true＝読んだ・null＝分からない（前に登録した親や、範囲の外）。「持っていない」と言えるのは true のときだけ。
- UmaStar は②が空でも読み取れる。そのときの照合結果はスキルの id を `deckSkillIdByName` で引けないので、`bridge.get('personAll')` の各人の `ids`（名前 → id）で引く。
- ページを開き直すと、最後の照合結果の表が戻る（画像・結合画像は戻らない）。「結果はあるが画像は0枚」がありうる。戻った結果を Deck に登録する前に `bridge.call('wakeDeckSend')` を1回呼ぶ（呼ばないと、登録したあとの表示が変わらない。Deck の部品を読むので、開いただけでは呼ばない）。
- 2つのタブ：UmaStar は変わった所を合わせる。Deck は `bridge.saved()` の知らせで読み直す。UmaExam の設定は、あとから変えたほうが残る（今と同じ）。
- `?v=`（版）は3つの HTML の入口の `boot.js?v=` の1か所だけ。画面のスレッドは上げない。公開の前に、まとめる段で1回上げる。
- 入口の文（`<script id="uma-pc-entry">`）を変えたら、Deck の CSP の `sha256-…` も直す（検査が正しい値と比べる）。

## 10. スマホ版（js/sp/・css/sp/）

### 触る所

| 画面 | 触ってよい所 | 登録の名前 | 出るページ |
|---|---|---|---|
| UmaStar の①②と小窓 | `js/sp/umastar/`・`css/sp/umastar.css` | `sp-umastar`（はじめに出る） | special |
| 画像を選ぶ所から結果まで | `js/sp/import/`・`css/sp/import.css` | `sp-import` | special・exam |
| UmaExam | `js/sp/exam/`・`css/sp/exam.css` | `sp-exam`（はじめに出る） | exam |
| Deck | `js/deck-alpha.js`・`css/deck-alpha.css`・`deck-alpha.html` の決まった所 | なし（枠を使わない） | deck |

`js/sp/` の直下（`shell.js`・`pager.js`）と `css/sp/base.css` は土台。直さず、足りないものを頼む。検査は `tests/sp/<画面>.test.mjs`。

- 登録・囲い・保存・つなぎ（3〜7）は PC版と同じ。`UmaPc.screen('sp-umastar', { mount(ctx), refresh(reason) })`。
- 計算と名前の表は PC版のファイルを need で読む（`UmaPc.need(['js/pc/umastar/model.js'])`）。**直さない・写さない。** PC版の画面を描くファイル（`main.js`）は読まない。
- `need` の CSS は、`css/sp/` がスマホ版、ほかは PC版の囲いに入る。
- 枠は `ctx.shell` を使う（`UmaPc.shell` は出ているほうの枠）。いまの画面は `UmaPc.form()`（`'pc'`・`'sp'`・`''`）。
- PC版とスマホ版は、幅を変えると同じページの中で入れ替わる。見ている所など画面だけの状態は、隠れているあいだも消さない。戻ると `refresh('resume')` が届く。

### 幅と高さ

- 1200px 以上と、マウスで使う PC（拡大していると 1199px 以下になる）が PC版、ほかがスマホ版。見分けるのは各ページの `uma-pc-entry` だけ。
- 1199px 以下の PC版は、幅 1200 で組んで縮めて出す（`js/pc/boot.js` の `fitZoom`）。枠の中の場所は `UmaPc.rect`・`px`・`vw`・`vh` で測り、CSS の `vh`・`vw` は `calc(… / var(--z, 1))` と書く。検査は `tests/pc/run-pc-zoom.mjs`。
- `ctx.shell.size()` → `{ w, h, low, cols }`。`cols` は幅 ÷ 180（2〜6）。`low` は高さ 480px 未満で、囲いに `.low` も付く。行の数は、画面が高さから決める。
- 大きさが変わると `refresh('resize')` が届く。**`resize` を自分で聞かない。** 字を入れているあいだ（キーボードで高さが変わる）は届かず、終わったあとに1回だけ届く。
- 低い画面では枠の上の行が消える。画面の右上に「⋯」を置き、`ctx.shell.openMenu((box) => { … })` を呼ぶ（box に、その画面の分＝セットなどを入れる。ツール・お知らせ・画面の色・新旧の切り替えは枠が足す）。
- 縦は送らない。ページ全体の横のはみ出しも出さない。押せる所は 44px を目安にする。

### 横めくり

```js
const pager = UmaPc.makePager(place, (index, count) => { … });   // place は縦に並ぶ flex の中
pager.set(['<div data-id="…">…</div>', …], 'roster');            // ページの HTML の配列と、一覧の名前
pager.step(1); pager.go(3); pager.index(); pager.count(); pager.pageOf(要素);
```

- 左右の端 20px から始まったなぞりではめくらない（iPhone の「端から戻る」に渡す）。端にあるボタンも、押すのは効く。端の処理を画面の側で書かない。
- `set` し直すと、見ていたページの先頭の `data-id` があるページに戻る（回転・絞り込みのあとも）。1つのものに `data-id` を付けておく。①と②は、一覧の名前を分ける。
- ‹ › と段階のボタンだけで、全部のページへ行けるようにする（マウスで狭い窓を使う人のため）。
- めくりは「戻る」の履歴に入れない。「動きを減らす」の設定のときは、動きなしで切り替わる。

### 小窓・「戻る」・知らせ

- 小窓は `ctx.shell.openPop`（下から出る）。「戻る」で小窓が1つ閉じる。**`history` を画面の側で触らない。**
- 小窓の中で選んでも閉じない。中身を描き直すときは、送った位置を保つ。
- 知らせは `ctx.shell.toast`。小窓が開いているあいだは、小窓の上の空いた所に出る。いちばん下の段の高さは、`--sp-foot` に入れる（はじめの値 52px。`css/sp/<画面>.css` の `.pc.sp` に書く）。
- 読み取りの途中は `UmaPc.lockSwitch(true)`、終わったら（失敗でも）`false`。そのあいだ新旧の切り替えは灰になり、押しても変わらない。PC版とスマホ版の入れ替わりは止まらない。

### Deck

- 枠は作らない。`html[data-ui="sp"]` が付くだけで、今の画面の要素がそのまま動く。JS は `document.documentElement.getAttribute('data-ui') === 'sp'` で見分け、入れ替わりは window の `uma-ui`（`detail.form`・`detail.from`）で知る。
- 新旧の切り替えは見出しに自分で置く（新旧の両方で出す）：出すのは `window.UMA_PC_ENTRY && UMA_PC_ENTRY.form() === 'sp'` のとき、押したら `UmaPc.toggle()`、入か切かは `UmaPc.switchOn()`（押した直後、画面が替わる前から変わる）。ボタンの id は `spSwitch`（つまみの動きを土台が付ける）。
