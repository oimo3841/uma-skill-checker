# 共有コードのサーバー

結合画像の共有コード（UmaStar・UmaExam で出し、Deck で取り込む）の置き場。Cloudflare の Worker と D1 で動く。GitHub Pages には置き場が無いので、今の公開版ではボタンも入口も出ない（`js/share-config.js` が空のため）。

## 中身

| ファイル | 役目 |
|---|---|
| `worker.js`・`share/share.js`・`share/validate.js` | 合言葉の番人、`/api/p`（出す・開く・消す）、データの検査、期限切れの掃除 |
| `wrangler.jsonc` | 設定。`MODE` が `trial` のあいだは合言葉（`PASS_HASH`）が無いと誰も開けない。`PASS_HASH` は合言葉の SHA-256 で、Worker の秘密の値として入れる（リポジトリに書かない） |
| `build-site.mjs` | 配るファイルを `dist/` に集め、`js/share-config.js` の場所を `api/p` に書き換える（`dist/`・`share/ids.json` は Git に入れない） |
| `test.mjs` | 手元での検査 |

## 手元の検査（ログインも公開もしない）

```
WRANGLER=<wrangler の bin/wrangler.js> node share-server/test.mjs
```

画面の側の検査は `tests/visual/blocks-397.mjs`（`--only=T397`。サーバーと読み取りは作り物）。

## 公開するときに変える所

- `wrangler.jsonc` の `run_worker_first` を `["/", "/api/*", "/usage"]` に変え、`MODE` を `public` にする（`/` を外せないのは、`worker.js` が入口の画面を返しているため）。
