// 鍵・パスワードの代わりになる文字列の形。check-privacy.mjs が使う。
//
// ■ 入れてよいのは、発行元か規格が公開している「その鍵でしか現れない形」だけ。
//   「長い英数字」や password= のような緩い形は入れない（当たりすぎると誰も見なくなる）。
// ■ 見つけた値は、どこにも出力しない（画面・ログに残るとそこから漏れる）。maskKeys を通してから出す。
// ■ allowlist.json では免除できない（免除の登録に鍵そのものを書くことになる）。
//   間違って当たったときは、ここの形を狭める。
// ■ このファイルと検査の中に、当たる文字列をそのまま書かない（組み立てて作る）。

// 直前が英数字などのときは別の文字列の途中なので見ない（画像などを文字にしたデータの中で偶然当たるのを防ぐ）
const HEAD = '(?<![A-Za-z0-9_-])';
const rule = (id, label, source, body) => ({ id, label, source, re: new RegExp(HEAD + body, 'g') });

export const KEY_RULES = [
	rule('key-github', 'GitHub の鍵', 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/about-authentication-to-github',
		'(?:gh[pousr]_[A-Za-z0-9_]{36,}|github_pat_[A-Za-z0-9_]{40,})'),
	rule('key-cloudflare', 'Cloudflare の鍵', 'https://developers.cloudflare.com/fundamentals/api/get-started/token-formats/',
		'(?:cf(?:k|ut|at)_[A-Za-z0-9]{40,}|cfoat_[A-Za-z0-9._-]{20,})'),
	// 2026年より前の形は、ただの英数字で見分けられない。公式の環境変数の名前に値が付いているときだけ見る
	rule('key-cloudflare-env', 'Cloudflare の鍵（名前＝値の形）', 'https://developers.cloudflare.com/workers/wrangler/system-environment-variables/',
		'(?:CLOUDFLARE|CF)_API_(?:TOKEN|KEY)["\']?\\s*[=:]\\s*["\']?[A-Za-z0-9_-]{37,}'),
	rule('key-google', 'Google の API キー', 'https://docs.cloud.google.com/docs/authentication/api-keys',
		'AIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])'),
	rule('key-anthropic', 'Anthropic（Claude）の鍵', 'https://platform.claude.com/docs/en/manage-claude/admin-api',
		'sk-ant-[a-z0-9]+-[A-Za-z0-9_-]{20,}'),
	rule('key-aws', 'AWS の鍵', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_identifiers.html',
		'(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9_-])'),
	rule('key-slack', 'Slack の鍵', 'https://docs.slack.dev/authentication/tokens/',
		'(?:xox[bpe]|xapp)-[A-Za-z0-9-]{20,}'),
	rule('key-npm', 'npm の鍵', 'https://github.blog/changelog/2021-09-23-npm-has-a-new-access-token-format/',
		'npm_[A-Za-z0-9]{36,}'),
	{
		id: 'key-private', label: '秘密鍵のファイルの中身', source: 'https://www.rfc-editor.org/rfc/rfc7468',
		re: new RegExp('-----BEGIN (?:[A-Z0-9]+ )*' + 'PRIVATE KEY(?: BLOCK)?-----', 'g'),
	},
];

/** 1行の中の鍵。[{ id, label }]（値は返さない）。 */
export function findKeys(line) {
	const out = [];
	for (const r of KEY_RULES) for (const _ of line.matchAll(r.re)) out.push({ id: r.id, label: r.label });
	return out;
}

/** 鍵の部分を伏せた文字列。行の中身を出力するときは必ず通す。 */
export function maskKeys(text) {
	return KEY_RULES.reduce((s, r) => s.replace(r.re, '（鍵の疑い・値は出力しない）'), text);
}
