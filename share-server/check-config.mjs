// 置く前の検査。試しの設定（wrangler.jsonc）と公開の設定（wrangler.public.jsonc）の組が崩れていたら、ここで止める（組み立ての命令が呼ぶ）。
//   node share-server/check-config.mjs <置くのに使う設定のファイル>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PUBLIC_ROUTES = ['/api/*', '/usage', '/C/*', '/c/*'];
const load = (f) => JSON.parse(fs.readFileSync(path.join(here, f), 'utf8').replace(/^\s*\/\/.*$/gm, ''));

/** 問題の文の一覧（空なら良い） */
export function problems(trial, pub) {
	const out = [];
	if (trial.vars.MODE !== 'trial' || trial.assets.run_worker_first !== true) out.push('試しの設定は MODE が "trial"、run_worker_first が true');
	if (pub.vars.MODE !== 'public') out.push('公開の設定は MODE が "public"');
	if (JSON.stringify(pub.assets.run_worker_first) !== JSON.stringify(PUBLIC_ROUTES)) out.push('公開の設定の run_worker_first は ' + JSON.stringify(PUBLIC_ROUTES) + '（true のままだと、部品1つごとに処理の枠を使う。"/" を入れると、枠を使い切った日に入口が開かない）');
	// 名前・置き場・回数の数え口は、試しと公開で必ず別（試しが本番のデータに書かない・試しの設定で公開の場所を上書きしない）
	const own = (c) => [c.name, ...c.d1_databases.flatMap((d) => [d.database_name, d.database_id]), ...c.ratelimits.map((r) => r.namespace_id)].filter(Boolean);
	if (own(trial).some((x) => own(pub).includes(x))) out.push('名前（name）・置き場（database_name）・回数の数え口（namespace_id）は、試しと公開で別にする');
	if (pub.name !== 'umasheet') out.push('公開の名前は umasheet');
	const rest = (c) => JSON.stringify({ ...c, name: null, build: null, d1_databases: c.d1_databases.map((d) => d.binding), ratelimits: c.ratelimits.map((r) => [r.name, r.simple]), vars: { ...c.vars, MODE: null }, assets: { ...c.assets, run_worker_first: null } });
	if (rest(trial) !== rest(pub)) out.push('MODE と run_worker_first のほかは、2つの設定を同じにする');
	return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const used = process.argv[2];
	if (used !== 'wrangler.jsonc' && used !== 'wrangler.public.jsonc') throw new Error('設定のファイルの名前を指定する');
	const out = problems(load('wrangler.jsonc'), load('wrangler.public.jsonc'));
	if (out.length) { console.error('置くのを止めました:\n- ' + out.join('\n- ')); process.exit(1); }
	console.log('設定の検査: OK（' + used + '）');
}
