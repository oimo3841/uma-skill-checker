// 比べる2つの側（commit か作業ツリー）から、製品のファイルを読む（T281）。
// 作業ツリーの側は、commit したときに入る中身に直してから比べる（core.autocrlf で CRLF になっているだけのファイルは LF に戻す。
// exam.html・index.html は中身そのものが CRLF なので、そのまま比べる＝行の終わりを変えてしまうと「違う」と出る）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isProduct } from './same.mjs';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export function git(args, opts = {}) {
	const r = spawnSync('git', args, { cwd: REPO, maxBuffer: 1 << 30, ...opts });
	if (r.status !== 0) throw new Error('git ' + args.join(' ') + ' が失敗しました: ' + String(r.stderr));
	return r.stdout;
}

/** 製品のファイルを Map（パス → Buffer）で返す。ref が null なら作業ツリー。want は、読むファイルをさらに絞るとき */
export function readProducts(ref, dir = REPO, want = () => true) {
	const out = new Map();
	if (ref === null) {
		const autocrlf = spawnSync('git', ['config', 'core.autocrlf'], { cwd: dir, encoding: 'utf8' }).stdout.trim();
		// 1行は「i/<index の形> w/<作業ツリーの形> attr/… <タブ><パス>」
		for (const l of String(git(['ls-files', '-z', '--eol', '--cached', '--others', '--exclude-standard'], { cwd: dir })).split('\0')) {
			const p = l.slice(l.indexOf('\t') + 1), f = path.join(dir, p);
			if (!l || !isProduct(p) || !want(p) || !fs.existsSync(f)) continue;
			const buf = fs.readFileSync(f);
			const toLf = (autocrlf === 'true' || autocrlf === 'input') && /^i\/(?:lf|none)?\s/.test(l) && /w\/(?:crlf|mixed)/.test(l);
			out.set(p, toLf ? Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : buf);
		}
		return out;
	}
	const sha = String(git(['rev-parse', '--verify', ref + '^{commit}'])).trim();
	const names = String(git(['ls-tree', '-r', '-z', '--name-only', sha])).split('\0').filter((p) => isProduct(p) && want(p));
	// 1回の git でまとめて読む（1つずつ起動すると Windows では20秒近くかかる）。出力は「<sha> <種類> <バイト数>\n<中身>\n」の繰り返し
	const buf = git(['cat-file', '--batch'], { input: names.map((p) => sha + ':' + p + '\n').join('') });
	let i = 0;
	for (const p of names) {
		const e = buf.indexOf(10, i), m = /^[0-9a-f]+ blob (\d+)$/.exec(buf.toString('latin1', i, e));
		if (!m) throw new Error(ref + ' の ' + p + ' を読めません: ' + buf.toString('utf8', i, e));
		out.set(p, buf.subarray(e + 1, e + 1 + Number(m[1])));
		i = e + 1 + Number(m[1]) + 1;
	}
	return out;
}
