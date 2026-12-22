// 説明文（コメント）を除いた写しを作る小さな入口（T281）。test:verify から子プロセスで呼ぶ
// （構文を読む部品を使うには Node を --expose-internals 付きで起動する要があり、test:verify はそのまま起動されるため）。
// 標準入力: { "<名前>": "<中身>" } の JSON ／ 標準出力: 同じ形の JSON（コメントは空白に。行の数は変えない）。
import fs from 'node:fs';
import { stripComments } from './lib/code.mjs';

const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const out = {};
// 名前は「HEAD:special.html」のように前置きを付けてよい（種類は末尾の拡張子で決める）
for (const [name, src] of Object.entries(input)) out[name] = stripComments(name, src);
fs.writeFileSync(1, JSON.stringify(out));
