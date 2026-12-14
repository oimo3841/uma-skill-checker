# 外観まわりの確認ハーネス

見た目を触ったときに「操作を壊していないか」「納品物として整合しているか」を、
目視ではなく機械で確認するための一式。Playwright で実際にページを描画して調べる。

## 使い方

```
npm run test:visual          # 機能スモークテスト（項目数は実行時に表示。special・deck・exam・その他）
npm run test:visual:parallel # 同じ全塊を --shard=k/3 の3本に分けて同時に回し、結果を1本にまとめる（全体の検査はこれ。--shards=4 で本数を変える）
#   ・同時に走らせてよい test:visual は1本だけ。os.tmpdir() の uma-test-visual.lock が二重起動を拒む（lib/lock.mjs。自己検査: node tests/visual/lock-selftest.mjs）
#   ・塊ごとの時間は output/scratch/block-times-<日時>[-sKofN].jsonl に残り、終了時に上位20と占有率を出す（lib/block-times.mjs）
npm run test:select          # 変更（origin/main との差）から回す塊を選び、--only=番号の並び・理由・時間の見込みを出す（scripts/select-blocks.mjs。恒久ルール22）
#   ・「核」と「データに敏感な塊」の一覧は block-sets.json（見出しの先頭で書く。--check-sets で1塊ずつ当たるか見る）
#   ・--base=A --head=B で commit の範囲から・--budget=10 で見込みを10分に収める（当たりの弱い塊から外す）・--list で静的に数えた塊の一覧
#   ・--only は数字だけなら番号にだけ当たる（見出しの部分一致には使わない）
npm run test:verify          # 納品前チェック（版数・セレクタ資産・構文）
npm run test:master          # マスターデータ・8軸タグの検証（件数・フィルター・タグのコピー）
npm run test:visual:capture -- before            # 変更前のスクリーンショット
npm run test:visual:capture -- after --compare   # 変更後＋前後比較画像
```

スクリーンショットの出力先は `output/visual/` で、`.gitignore` 済み。

`test:master` は `uma-skill-deck-skills.json` そのものと、それを読み込んだ画面の両方を見る。
**必ずHTTP経由で開く**こと（`startServer` が面倒を見る）。`file://` では fetch が禁止されていて
マスターデータの取得に黙って失敗し、組み込みサンプル3件へフォールバックする（F-16）。

## なぜ必要か

- **UmaSkill Deck は保存データが無いと画面がほぼ空**になる。空の画面を見ても、
  比較シートやテンプレート編集が壊れていないかは分からない。
  `lib/fixtures.mjs` が代表データ（テンプレート2件・比較シート1件・候補3人・★入力済み）を仕込む。
- **UmaStar OCR は画像を通さないと結果表が出ない。** OCRを回さずに済むよう、
  合成した「OCRの行」を**本物の照合関数**に通して結果を作る。表示だけの張りぼてにはしない。
- **比較シートの値タイルは「見た目そのものが操作」**なので、色と★の個数を機械で見張っている。
  ★の色は `css/common.css` の `--uma-star` / `--uma-star-empty` を参照していることまで確認する。
  生のhexを書き足すと値がズレても目視では気付けないため（F-19）。
  `opacity` が 1 のままであることも併せて見る（`position: sticky` を使うグリッド内で
  `opacity<1` を使うと重なり順が壊れるため）。
  なおタイルは `background-color` に transition を掛けている。値を変えた直後に
  `getComputedStyle` すると遷移前の色が返るので、**設定と読み取りは分けて待つこと。**
  同じ理由で、`page.click` の直後はカーソルが残るため hover 色を測ってしまう。
  平常時の色を測る前に `page.mouse.move(0, 0)` でカーソルを外す。

- **スキル名のフェードは文字数で決めていない**（フォントで実幅が変わるため）。
  `scrollWidth > clientWidth` の実測で `.is-truncated` を付けている。
  テストは「はみ出す名前だけに付いていること」を全行について突き合わせる。
  実測なので、フォントや `max-width` を変えると自動的に結果が変わる。

- **★の増減は Undo スタックに積んでいない**（仕様。`js/uma-skill-deck.js` の `setStar` のコメント参照）。
  スモークテストは「列削除→Undoで戻る」ことと「★のタップでは `undoCount()` が増えない」ことの
  両方を見ている。後者は、うっかり `pushUndo` を足すと削除のUndoが押し出される事故を防ぐため。

- **「手動修正済み」の赤枠は、原本値（`ocrCells`）と現在値（`cells`）のズレだけで決まる。**
  `lib/fixtures.mjs` は「候補 c_a だけをOCRに通し、うち2セルを食い違わせた」状態を仕込んでいる
  （`EDITED_CELLS` がその2セル）。テストは次を見ている:
  枠が付くのがその2セルだけであること、OCR未実施の列（c_b / c_c）には1つも付かないこと、
  値0でも原本値と違えば付くこと、元のOCR値に戻すと消えること、
  `ocrCells` を持たない古いデータでも付かず落ちないこと、列削除→Undoで原本値も一緒に戻ること。
  枠は `border` ではなく inset の `box-shadow` で描く（borderだとタイルの内寸が変わり★の位置がずれる）。
  **`applyStarAssignments` は既存の値を上書きするとき確認ダイアログを出す。**
  Playwright は既定でダイアログを打ち消すので、テストから呼ぶときは `window.confirm` を一時的に差し替える。

- **CSS Grid では「列の数」と「1行あたりに出すセルの数」が必ず一致していること。**
  食い違うとセルが1つずつ隣の列へ流れ込み、行が重なって見える。
  比較シートは候補0人のときだけ列構成が変わる（`repeat()` は0を受け付けないため
  `.deck-grid--no-cand` で列定義ごと差し替えている）。この分岐を踏む
  「候補を全員削除→0人」「そこから追加し直す」の2経路をテストで通している。
  目視では気付きにくく、実際に候補1人→0人で崩れた実績がある。

- **外観の変更で壊れるのは、たいてい JS がクラスを付け外ししている箇所**。
  絞り込みボタン・タブ・無効列・hidden の付け外しを重点的に通している。

## 各スクリプト

| ファイル | 役割 |
|---|---|
| `lib/serve.mjs` | テスト用の静的サーバ。`file://` だと JSON の fetch が CORS で落ちるため |
| `lib/fixtures.mjs` | 代表データと、ページを開く／結果表を作るヘルパー |
| `run-smoke.mjs` | 機能スモークテスト。版ずれ警告とCDN遮断時の案内が出ることも確認する |
| `run-verify.mjs` | 納品前チェック。**リポジトリ実ファイルだけ**を見る |
| `run-capture.mjs` | スクリーンショットと前後比較画像 |

## 検査の回し方の決まり（恒久ルール22 の道具の部分）

何を回すか・全体をいつ回すか・時間の目標は恒久ルール22 にある。ここはロック・電源・空の判定・道具の使い方。

- **部分実行**: `npm run test:visual -- --only=<番号か見出しの一部>`（カンマ区切りで複数可。**数字だけの指定は番号にだけ当たる**。`--list` で一覧）。並列で回すなら `npm run test:visual:parallel -- --only=…`。出力は「N塊中M塊のみ」と名乗るので、「全項目OK」だけを見て全部通ったと誤解しない。`--only` に当たる塊が0個のときは NG で止まる。**破壊確認では、その壊し方で落ちるはずの塊だけを回す。**
- **全体の `test:visual` は、並列の1回分（`npm run test:visual:parallel`。既定 N=3・`--shards=N`）だけを回す。同時に走らせてよい `test:visual` は1本だけ。**「全体」と名乗れるのは、全シャードが完走し、回した塊の合計が総数に等しいときだけ。`--shard` 単独の実行は「N塊中M塊のみ・シャードk/N」と名乗る。
- **二重起動は排他ロックが拒む**（`os.tmpdir()` の `uma-test-visual.lock`。PID が生きていれば後から起動したほうは「別の検査が実行中」で非ゼロ終了。死んでいれば引き継ぐ。`--list` は取らない）。**実行中はほかの重い作業（ほかの検査・ブラウザ・ビルド）をしない**（負荷で検査が揺れる）。別のセッションが走らせていることはロックでは分からないので、起動前に `node`／`chrome` の検査が動いていないか見る。
- **無人で長い検査の電源**: 無人で長い検査（`test:select` の並列・`test:video-local`・全体の検査）を回す前に、電源につながっているか（AcOnline。PowerShell の `[System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus` が `Online`）を確かめて、報告に書く。回している間だけ、PC が眠らないよう頼む（Code のアプリの「眠らないよう頼む」〔request_keep_awake〕。アプリの外で回すときは、その間だけ `SetThreadExecutionState` で頼む）。終わったら解除する。**PC の電源の設定そのもの（powercfg など）は変えない。** 電池で動いている間に出た NG は、電源につないだ状態でその塊を単独で回し直して、揺れか本物かを見分ける。
- **空の判定**: 全体の実行（`--only` の無い並列の全体）の最後に「=== 空の判定（3/3シャード）: 許す一覧の外 Nか所 ===」が出る。NG にはならないが、**許す一覧の外が1か所以上なら**、その確かめが空の集まりで素通りしていないかを読み、素通りなら検査を直す（件数の確かめを足す・中身のある場面を選ぶ・作り物のデータで確かめる）。空でよい理由があるときだけ `tests/visual/lib/empty-allow.mjs` の `EMPTY_ALLOW` に理由を添えて足す（行番号ではなく、塊の見出しと行の中身で書く）。「=== [注意] の行 ===」（OK の詳細に Infinity・NaN。部分実行でも出る）も、1件以上なら読む。製品が意図して返す値なら同じファイルの `NOTICE_ALLOW` に理由を添えて足す（確かめの見出しとキーの名前で書く）。
- **`test:select` の印で絞る表示**: `npm run test:select -- --purpose=見た目|文章|保存|計算|動き|処理`（カンマで複数可）は、選び方の出力の下に「印で絞った場合」の塊と見込みの時間を並べて出す。宣言は Code が変更の目的で決め、道具は差の種類と突き合わせて、宣言の外の種類（特に処理）があれば宣言を広げて理由（ファイル:行）を出す。回す印は 見た目 → V・文章 → T＋V（変えた文の出るページを開かない見た目の塊は外す）・保存 → S＋A・計算 → C・動き → A・処理 → 全部。push の前に回すのは恒久ルール22 の選び方のまま（印で絞るかは数日使ってから決める）。印の一覧は `tests/visual/block-marks.json`（`node scripts/mark-blocks.mjs` で作り直す・人の手直しは overrides に書く・`--check` で全塊が一覧に当たるか・`--review` で人の目が要る塊。一覧に無い塊はすべてに当たる扱い）。
- `check:privacy` / `check:rules` / `check:catalog` は `test:verify` が中で呼ぶ。
- 時間の実測（2026-10-25・438塊）: 全体の直列 126分40秒／並列 N=3 は 45〜48分（2026-10-29・511塊で 47〜56分）。`test:ocr` 51秒／`test:master` 23秒／`test:verify` 11秒／`check:catalog` 2.1秒（2026-09-23）。塊ごとの時間は `output/scratch/block-times-*.jsonl` に残る（`test:select` の時間の見込みは、各ワークツリーのいちばん新しい全体の記録から）。

## run-verify.mjs が見ているもの

1. 版数の一致。共通CSSは `css/tokens.css`（変数）／`css/common.css`（部品）／`css/shell.css`（骨格）の
   3ファイルで**版は1つ**。それぞれの `:root` の印（`--common-css-version` / `--uma-components-css-version` /
   `--uma-shell-css-version`）が同じ文字列で、各HTMLが読む分の `?v=` と `EXPECTED_COMMON_CSS_VERSION` も揃っているか。
   どのページがどのファイルを読むかは `CSS_LINKS` に書いてある（読まないはずのファイルを読んでいないかも見る）。
   special.html と exam.html の**引き出しパネルの iframe `uma-skill-deck.html?v=`** も含む
   （deck.js の版に合わせる決まりだが、<script src> と違って目に付きにくく、実際に取り残されたことがある）。
   **`js/stitch.js` も21セッション目から対象**（`STITCH_JS_VERSION` と special・exam の `?v=` の3点）
2. 変更してはいけないファイル（`index.html` / `js/common.js`）が未変更か
   （`exam.html` は第2段階の着手で対象から外し、3〜5 の検査対象へ移した。
   `js/stitch.js` は21セッション目に凍結を解き、代わりに 1 の3点一致へ載せた）
3. `id` と `data-*` が1つも失われていないか（HEAD と比較。`special.html` / `exam.html` / `uma-skill-deck.html` / 共有JS 2本）
4. 消した class を JS が名前で掴んでいないか
   - `classList` / `className=` … そのページの JS でのみ危険
   - `querySelector` 系 … 文書全体を探すのでファイル横断で危険
5. JS の構文（HTML埋め込みの `<script>` も抽出して確認）
6. `common.css` に `!important` が増えていないか（詳細度で解決する方針のため）。`tokens.css` は0件、
   `shell.css` は `[hidden]` の規則と `prefers-reduced-motion` の中だけに限る（F-13）

4 で名前が挙がったものは、**必ず実物を見て判断すること**。
JS が自分で作った要素に同じクラスを付けているだけ、という誤検知もある。

## 注意

- `run-verify.mjs` は `git show HEAD:` で変更前と比較する。**コミット後に走らせても意味がない**（差分が消える）。
- Playwright のブラウザが未取得なら `npx playwright install chromium` が必要。
