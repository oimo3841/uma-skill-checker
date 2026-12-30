# 共有コードのサーバー

結合画像の共有コード（UmaStar・UmaExam で出し、Deck で取り込む）の置き場。Cloudflare の Worker と D1 で動く。GitHub Pages には置き場が無いので、今の公開版ではボタンも入口も出ない（`js/share-config.js` が空のため）。

## 中身

| ファイル | 役目 |
|---|---|
| `worker.js`・`share/share.js`・`share/validate.js` | 合言葉の番人、`/api/p`（出す・開く・消す）、データの検査、期限切れの掃除 |
| `wrangler.jsonc` | 設定。`MODE` が `trial` のあいだは合言葉（`PASS_HASH`）が無いと誰も開けない。`PASS_HASH` は合言葉の SHA-256 で、Worker の秘密の値として入れる（リポジトリに書かない） |
| `site/c.html`・`site/c.js` | 結合画像の QRコードの住所 `/C/<コード>`。コードを控えて Deck へ移り、Deck がその中身を開く |
| `build-site.mjs` | 配るファイルを `dist/` に集め、`js/share-config.js` の場所を `api/p` に書き換える（`dist/`・`share/ids.json` は Git に入れない） |
| `test.mjs` | 手元での検査 |

## 手元の検査（ログインも公開もしない）

```
WRANGLER=<wrangler の bin/wrangler.js> node share-server/test.mjs
```

画面の側の検査は `tests/visual/blocks-397.mjs`（`--only=T397`。サーバーと読み取りは作り物）。

## 公開するときに変える所

- 設定のファイルは書き換えない。公開の形は `wrangler.public.jsonc` にあるので、`wrangler deploy -c wrangler.public.jsonc` で置く。組み立ての命令が `check-config.mjs` を呼び、`MODE` と `run_worker_first` の組が崩れていたら置く前に止まる。入口（`/`）は `dist/_redirects`（`build-site.mjs` が作る）で、Worker を通さずに返る。
- 置いた直後に、合言葉なしで入口・UmaStar・Deck が開くことと、`/usage` が合言葉を聞くことを見る。
- 今の公開版に引き継ぎの案内のページ（`build-old.mjs`）を置く日は、環境変数 `GUIDE=1` を付けて組み立てる（`wrangler.jsonc` の `build.command` を `node build-site.mjs` のまま、`GUIDE=1 wrangler deploy` のように渡す）。付けないあいだ、引き継ぎの画面に「前のサイトを開いて引き継ぐ」は出ない。

## 使われ方の記録の守り

- 接続元ごとに1分60回（`USAGE_LIMIT`）、全員で1日2万回（`USAGE_DAILY`）まで。超えた分は書かない。D1 の1日の書き込みの枠を、共有コードと取り合わないための上限。
- 記録だけを止めるときは、`USAGE_RECORD` を `off` にして置き直す。
- Worker の記録（Workers Logs）は、アクセスごとの記録を切り、エラーの知らせだけを残す。
