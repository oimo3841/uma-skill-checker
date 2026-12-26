// check-privacy.mjs の鍵の検査が効くかの検査。
//
//   npm run test:privacy
//
// 一時フォルダに小さなリポジトリを作り、作り物の鍵を入れて check-privacy.mjs を回す。このリポジトリは変えない。
// 作り物の鍵は、前半と後半をつなげて作る（そのまま書くと、この検査や GitHub の鍵の検知に当たる）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { KEY_RULES, findKeys } from './key-patterns.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'privacy-test-'));
let ok = 0, ng = 0;
const check = (c, label, detail) => { if (c) ok++; else ng++; console.log((c ? '[OK] ' : '[NG] ') + label + (c ? '' : '\n' + detail)); };

const git = (...a) => {
	const r = spawnSync('git', a, { cwd: DIR, encoding: 'utf8' });
	if (r.status !== 0) throw new Error('git ' + a[0] + ': ' + r.stderr);
	return r.stdout.trim();
};
const env = { ...process.env };
delete env.UMA_SKILLSET_ASSETS;
delete env.UMA_CLAUDE_RULES;
const run = () => {
	const r = spawnSync(process.execPath, ['tests/privacy/check-privacy.mjs'], { cwd: DIR, encoding: 'utf8', env });
	return { status: r.status, out: r.stdout + r.stderr };
};
const put = (body) => fs.writeFileSync(path.join(DIR, 'a.js'), body);
const commit = (msg) => { git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', msg); };

const fill = (n) => 'Zz9Example0'.repeat(20).slice(0, n);
const FAKE = [
	['key-github', 'gh' + 'p_' + fill(36)],
	['key-github', 'gh' + 's_123456_' + 'eyJ' + fill(40) + '.' + fill(40)],
	['key-github', 'github' + '_pat_' + fill(22) + '_' + fill(59)],
	['key-cloudflare', 'cf' + 'ut_' + fill(48)],
	['key-cloudflare', 'cf' + 'at_' + fill(48)],
	['key-cloudflare', 'cf' + 'k_' + fill(48)],
	['key-cloudflare', 'cf' + 'oat_' + fill(43)],
	['key-cloudflare-env', 'CLOUDFLARE_API_' + 'TOKEN="' + fill(40) + '"'],
	['key-cloudflare-env', '"CLOUDFLARE_API_' + 'KEY": "' + '0a1b2c3d4e'.repeat(4).slice(0, 37) + '"'],
	['key-google', 'AI' + 'za' + fill(35)],
	['key-anthropic', 'sk-' + 'ant-api03-' + fill(93)],
	['key-anthropic', 'sk-' + 'ant-admin01-' + fill(93)],
	['key-aws', 'AK' + 'IA' + 'EXAMPLE0EXAMPLE0'],
	['key-slack', 'xo' + 'xb-123456789012-' + fill(24)],
	['key-slack', 'xo' + 'xe.xapp-1-' + fill(40)],
	['key-npm', 'np' + 'm_' + fill(36)],
	['key-private', '-----BEGIN ' + 'PRIVATE KEY-----'],
	['key-private', '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----'],
];

try {
	fs.mkdirSync(path.join(DIR, 'tests'), { recursive: true });
	fs.cpSync(HERE, path.join(DIR, 'tests/privacy'), { recursive: true });
	fs.writeFileSync(path.join(DIR, '.gitignore'), '.skillset-assets.json\n.claude-rules.json\n');
	git('init', '-q');
	git('config', 'user.name', 'privacy-tests');
	git('config', 'user.email', 'privacy-tests');
	git('config', 'core.hooksPath', 'none');
	put('const a = 1;\n');
	commit('base');
	const base = git('rev-parse', 'HEAD');
	git('update-ref', 'refs/remotes/origin/main', base);
	const reset = () => { git('reset', '-q', '--hard', base); };

	{ const r = run(); check(r.status === 0, '鍵が無いとき → 止まらない（この検査のファイル自身も当たらない）', r.out); }

	check(KEY_RULES.every((k) => FAKE.some(([id]) => id === k.id)), '全部の形に、作り物の鍵がある', '');
	for (const [id, key] of FAKE) {
		put('const k = ' + (id === 'key-cloudflare-env' ? key : "'" + key + "'") + ';\n');
		git('add', '-A');
		const r = run();
		const shown = r.out.includes(key) || r.out.includes(key.slice(-20));
		check(r.status === 1 && r.out.includes('a.js:1  [' + id + ']') && !shown, `${id}（${key.slice(0, 6)}…）→ 止まる・値を出さない`, shown ? '値が出力に出ている' : r.out);
	}
	reset();

	const KEY = FAKE[0][1];
	{
		// 同じ行がほかの規則にも当たるとき、その行の表示から値が漏れない
		put('x' + '@' + 'example.com ' + KEY + '\n');
		git('add', '-A');
		const r = run();
		check(r.status === 1 && r.out.includes('[email]') && !r.out.includes(KEY), 'メールアドレスと同じ行 → 値を出さない', '');
		reset();
	}
	{
		commit('msg ' + KEY);
		const r = run();
		check(r.status === 1 && /のメッセージ:1 {2}\[key-github\]/.test(r.out) && !r.out.includes(KEY), 'commit の説明文 → 止まる・値を出さない', '');
		reset();
	}
	{
		put('a\n' + KEY + '\n'); commit('add');
		put('a\n'); commit('remove');
		const r = run();
		check(r.status === 1 && /commit [0-9a-f]{7} の a\.js:2 {2}\[key-github\]/.test(r.out) && !r.out.includes(KEY), '途中の commit で入れて、後の commit で消した → 止まる・値を出さない', '');
		reset();
	}
	{
		const f = path.join(DIR, 'tests/privacy/allowlist.json');
		const j = JSON.parse(fs.readFileSync(f, 'utf8'));
		const label = KEY_RULES.find((k) => k.id === 'key-github').label;
		for (const match of [KEY, label]) j.exceptions.push({ file: 'a.js', rule: 'key-github', match, reason: 'test' });
		fs.writeFileSync(f, JSON.stringify(j));
		put(KEY + '\n');
		git('add', '-A');
		const r = run();
		check(r.status === 1 && r.out.includes('a.js:1  [key-github]'), '免除に登録しても → 止まる', '');
		reset();
	}

	// 似ているが鍵ではないもの
	const NOT = ['gh' + 'p_xxxx', 'npm_' + 'config_registry_and_other_long_names_here_ok', 'process.env.CLOUDFLARE_API_' + 'TOKEN',
		'CLOUDFLARE_API_' + 'TOKEN=${{ secrets.CLOUDFLARE_API_' + 'TOKEN }}', 'sk-' + 'ant-...', 'data:image/png;base64,' + fill(9) + 'AI' + 'za' + fill(80),
		'sha512-' + fill(86) + '==', '-----BEGIN ' + 'PUBLIC KEY-----', 'AK' + 'IA_LABEL', 'cf' + 'ut_[40 characters][checksum]'];
	for (const s of NOT) check(findKeys(s).length === 0, '鍵ではない ' + JSON.stringify(s.slice(0, 34)) + ' → 当たらない', JSON.stringify(findKeys(s)));
} finally {
	fs.rmSync(DIR, { recursive: true, force: true });
}
console.log(`\n総合: ${ng ? 'NG' : 'OK'}（OK ${ok}・NG ${ng}）`);
process.exit(ng ? 1 : 0);
