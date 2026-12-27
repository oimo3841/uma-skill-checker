# third_party

UmaStar（`special.html`）・UmaExam（`exam.html`）・UmaSkill Deck（`uma-skill-deck.html`）が使う、よそで作られた部品。配布元のファイルを、中身を変えずに置いている。

| 部品 | 版 | 使う所 | ライセンス | 配布元 |
|---|---|---|---|---|
| Tailwind CSS（`@tailwindcss/browser`） | 4.1.11 | 画面の見た目 | MIT | https://github.com/tailwindlabs/tailwindcss |
| Lucide | 1.62.0 | アイコン | ISC（一部 MIT） | https://github.com/lucide-icons/lucide |
| Tesseract.js | 4.0.2 | OCR の入口（`tesseract.min.js`）と作業係（`worker.min.js`） | Apache-2.0 | https://github.com/naptha/tesseract.js |
| tesseract.js-core | 4.0.2 | OCR の本体。SIMD が動くブラウザは `-simd` の方だけを読む | Apache-2.0 | https://github.com/naptha/tesseract.js-core |
| 日本語の文字データ（`jpn.traineddata.gz`） | 4.0.0 | OCR の辞書 | Apache-2.0 | https://github.com/naptha/tessdata |

- ライセンスの文は、それぞれのフォルダの `LICENSE.txt`。
- 中身は変えない。`SHA256SUMS` と合うかを `npm run test:verify` の §15 が見る。
- 版を上げるときは、新しい版のフォルダを足し、読む側（3つのページと `js/ocr-page-shared.js` の `ocrEngineOptions`）と `SHA256SUMS` を直す。Tesseract.js・本体・文字データを変えると OCR の結果が変わるので、`npm run test:ocr` で比べる。
- フォルダの名前を `vendor` にしない。GitHub Pages が公開から外すことがある。
