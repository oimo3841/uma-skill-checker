# リファクタリングの土台の道具

コメントの整理・関数の移動をしたとき、動きが変わっていないことを機械で確かめる。新しいパッケージは使わない
（JS の構文は、Node に付いている acorn を `--expose-internals` で読む。Node の版が変わって読めなくなったら、その旨を出して止まる）。

| コマンド | 役割 | 時間の目安 |
|---|---|---|
| `npm run check:same` | 直す前（origin/main）と作業ツリーを比べ、「同じ」「違う」を出す | 約5秒 |
| `npm run check:same -- --expect=comments` | コメントだけの作業のとき。関数の移動も「違う」にする | 約5秒 |
| `npm run compare:stitch` | 決まった素材で結合画像を作り、PNG が前後でバイトまで同じかを見る | 約5分 |
| `npm run list:fn` | 両ページにある同じ名前の関数のうち、検査が動かしていないものを出す | 数秒（記録は別に取る） |
| `npm run test:same` | `check:same` そのものの検査。道具を直したら回す | 約1分 |
| `npm run test:verify-self` | `test:verify` の数え方の検査。`run-verify.mjs` を直したら回す | 約2分 |
| `npm run compare:stitch -- --break` | `compare:stitch` そのものの検査（色を1だけ変えて、全場面が「違う」になるか） | 約5分 |

## `check:same` の決まり

比べるのは公開される製品のファイル（`*.html`・`css/`・`js/`・`data/`・`img/`・直下の JSON）。迷うものは「違う」に倒す。

**同じとするもの**

- JS・CSS・HTML のコメントと、意味の無い空白・改行の差
- ファイルの版（`*_JS_VERSION`・`*_CSS_VERSION`・`?v=`・CSS の版の印）。変わった版は一覧で出す
- いちばん外側の関数・値だけの定数を、ページと共通ファイルの間で移した差。次をすべて満たすときだけ
  - 移した先が、元の場所より前に、どのページでも順番どおりに読まれる
  - 中身が字句と構文の木の形まで同じ
  - `'use strict'` の有無が同じ
  - 定数は、値を作るだけの式で、読む名前が先に決まっている
  - 同じ名前が2つあるとき、勝つほうが変わらない

**違うとするもの**

- 文字列・テンプレート文字列の中の変更。**文字列の中に書かれた CSS や HTML のコメントを消しても「違う」になる**（画面に渡る中身が変わるため）
- 関数でない文の順番・`<script src>` の順番・属性や文字の変更・データの変更・データの版の変更
- 行の終わりの形（CRLF／LF）の変更。exam.html と index.html は CRLF、ほかは LF

終わりの値は、0 が「同じ」、1 が「違う」、2 が引数の誤り。

## `compare:stitch` の決まり

基準の値をファイルに持たない。同じ PC・同じブラウザで、その場で前と後を作って比べる。素材は、画面のまねの動画3種と、`test-images/` の画像4人分
（Git に入らないので、無い PC では回らない。そのときの終わりの値は 3）。OCR も本当に行い、照合結果の表の中身も比べる。
ブラウザを使うので `test:visual` と同じロックを取る。

## `list:fn` の使い方

検査を回しながら動いた関数を書き残し、足し合わせて数える。

```bash
UMA_FN_COVER=output/scratch/fn-cover node --import ./tests/refactor/lib/fn-cover.mjs tests/visual/run-smoke.mjs --only=5,16
npm run list:fn -- --blocks
```

並列で回すときは `NODE_OPTIONS=--import=file:///…/tests/refactor/lib/fn-cover.mjs` を付けて `run-parallel.mjs` を起動する。
「動いた」は1回でも呼ばれたことで、結果を確かめたことではない。「動いていない」は、回した塊の中で動かなかったこと。
関数を直したあとは、古い記録のフォルダを消してから取り直す（中身の字数で見分けるので、変わった関数の古い記録は数えない）。
