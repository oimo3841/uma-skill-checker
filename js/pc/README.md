# PC の新しい画面（js/pc/・css/pc/）の手引き

幅 1200px 以上のときだけ出る、もう1つの画面。今の画面（special.html・exam.html・deck-alpha.html の中身）は隠れたまま動いていて、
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

## 2. 試し方

切り替えは3つの HTML の `<meta name="uma-pc-ui" content="off">`（off＝全員が今の画面／opt-in＝押した人だけ新しい画面／on＝はじめから新しい画面）。
off のままでも、自分のブラウザだけ入にできる。コンソールで次を打って開き直す（やめるときは removeItem）。

```js
localStorage.setItem('uma-pc:trial', 'on')
```

新旧の切り替えは、画面の右上の端に1つだけある（土台が置く。新旧で同じ場所）。上の行の右の端はその分を空けてあるので、`ctx.top` の中だけを使う。
選んだ画面は `uma-tools-ui`（`new`・`old`）にこの端末で覚える。幅によらない共通の鍵なので、スマホの新しい画面もこれを使う。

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
- 共通の部品は `css/pc/parts.css`：`.u-btn`（`.p` 主・`.s` 小・`.q` 地なし）`.u-seg` `.u-input` `.u-check` `.u-pop` `.x` `.u-empty` `.lab` `.sp` `.row`。
- アイコンは `UmaPc.icon('名前')`（SVG の文字列）。形は `js/pc/icons.js` の表だけ。画面のコードに `<svg>` を書かない。グラフなどの図は `<svg data-chart …>` とする。
- 図の色を JS で使うときは、`getComputedStyle(ctx.body).getPropertyValue('--color-ink')` で取る。
- 効果の絵は `UmaPc.icon('ef-speed')` など（speed front accel nobi heal passive debuff course vision start other uniq）。24px 以上で使うときは `'ef-speed-l'`。地と縁も絵に入っているので、色の四角を後ろに敷かない。
- 色はツールごとに `tokens.css` の `.pc[data-tool="special"|"exam"|"deck"]` に入っている（UmaStar＝芝、UmaExam＝空、Deck＝土）。上の段は `.u-topbar`（UmaStar は `.u-ptbar` も）を付けるだけで、そのツールの色になる。中の部品はいつもの変数のままでよい。
- **Deck の土の色は仮で、茶色でない色に替わることもある。** Deck の画面の色は全部 `tokens.css` の変数から取り、`deck.css` にも JS にも色を直に書かない（検査が止める）。茶色だと決めつけた名前やコメントも付けない。足りない役の色は、`tokens.css` の `.pc[data-tool="deck"]` に役の名前で足す。表の濃淡は `--heat-lv1`〜`--heat-lv5` と `--heat-lv1-ink`〜、見出しのフレンドの名前は `--heat-head-friend`・`--heat-head-friend-mark`。
- 結合画像（canvas）はページ側の関数が描くので、ここの色とは関係ない。
- CSP のため、`style` 属性と `<style>` は使えるが、`onclick="…"` と `eval` は使わない（Deck では動かない）。

## 5. 枠（UmaPc.shell）

| 名前 | 中身 |
|---|---|
| `go(name, arg)`・`current()` | 画面を移る・いまの画面の名前 |
| `toast(文, { kind:'warn', action:'元に戻す', onAction, ms })` | 知らせ |
| `openPop(題, fill(box), onClose)`・`closePop()` | 小窓（1つだけ。Esc・幕・✕ で閉じる） |
| `onKey(fn)` | キーを受ける。使ったら true を返す。返り値は外す関数。`document` に keydown を付けない |
| `borrow(el, place)` | 今の画面の要素を、ページの CSS のまま囲いの中に見せる。返り値は返す関数。今の画面へ切り替わると自動で戻る |
| `refreshAll(reason)` | 作ってある画面の全部へ refresh |

この端末だけの表示の好みは `UmaPc.prefs.get(名前, 既定)`・`set(名前, 値)`（鍵は `uma-pc:名前`。名前は `umastar.xxx` のように画面の名前で始める）。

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
| `commitNameEdit(name)` | 名前を付ける。「＋新規」では、その名前で保存して開く（空は false） |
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

**bridge.core.screen**（計算とデータ。見本の `_x` と同じ名前）：
`cardsWithSkill` `rosterPtInputsOf` `skillPtData` `desc` `computeRosterPt` `computeFactorSetPt` `findUma` `findCard` `findSkill` `raceBlocksSkill` `rosterSkillResultOf` `visiblePartOf` `cardTypeOf` `isLowEffectSkill` `rosterFixedSureIdsOf` `raceShortText` `raceCondText` `raceDateText` `loadSkillPtData` `loadSkillDescriptions` `loadSkillEvolutions` `loadRecommendedSkills` `loadNonSupportSkills` `loadExtraCatalog` `rec()` `non()` `evolutionPlanOfRoster` `raceConditionSkillIds` `resolve(roster)`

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
`node tests/pc/run-pc-exits.mjs` は UmaStar の部品の出口（`sets.ops` など）の検査。同じロックを取る。

## 9. 落とし穴

- 今の画面は隠れている（`display:none`）ので、その要素の幅・高さは 0。大きさを測る処理を呼ばない。
- 今の画面のお知らせの小窓は、隠れたまま開いていることがある。既読にしないために、キーは枠が止めている。
- Deck の保存：親と `meta.settings` は、知らない項目も残して書き戻す（読んだものに `Object.assign` で重ねる）。文書の頭（`docHead`）は、今の部品が決まった項目だけを書くので、新しい項目を足しても残らない。
- 2つのタブ：UmaStar は変わった所を合わせる。Deck は `bridge.saved()` の知らせで読み直す。UmaExam の設定は、あとから変えたほうが残る（今と同じ）。
- `?v=`（版）は3つの HTML の入口の `boot.js?v=` の1か所だけ。画面のスレッドは上げない。公開の前に、まとめる段で1回上げる。
- 入口の文（`<script id="uma-pc-entry">`）を変えたら、Deck の CSP の `sha256-…` も直す（検査が正しい値と比べる）。
