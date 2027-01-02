// サーバーのある場所（新しいサイト）に置くファイルを share-server/dist に作り、受け取ってよい番号の一覧（share/ids.json）も作る。
// 製品のファイルは変えずに写し、新しいサイトだけのもの（site/）を足す。
//   node share-server/build-site.mjs
// 検査用に住所を変えるとき: NEW_URL・OLD_URL（どちらも終わりは /）、DIST
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { applyBrand } from './brand.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');
const dist = process.env.DIST || path.join(here, 'dist');
const NEW_URL = process.env.NEW_URL || 'https://umasheet.oimo3841.workers.dev/';
const OLD_URL = process.env.OLD_URL || 'https://oimo3841.github.io/uma-skill-checker/';
const DIRS = ['css', 'js', 'data', 'img', 'third_party'];
const FILES = ['index.html', 'special.html', 'exam.html', 'deck-alpha.html', 'deck-alpha-register.html', 'uma-skill-deck.html', 'card-event-input.html', 'uma-skill-deck-skills.json'];
// 使われ方の記録を足すページと、記録の上の名前
const PAGES = { 'special.html': 'special', 'exam.html': 'exam', 'deck-alpha.html': 'deck', 'deck-alpha-register.html': 'deck-reg', 'uma-skill-deck.html': 'other', 'card-event-input.html': 'other' };
const MENU_PAGES = ['special.html', 'exam.html', 'deck-alpha.html']; // 「ツール切り替え」に項目を足すページ
const SITE = ['404.html', 'data.html', 'data.js', 'move.html', 'move.js', 'move-core.js', 'move.css', 'robots.txt', 'c.html', 'c.js'];

const rd = (p) => JSON.parse(fs.readFileSync(path.join(repo, p), 'utf8'));
const write = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const change = (file, from, to) => {
	const src = fs.readFileSync(file, 'utf8'), out = src.replace(from, to);
	if (out === src) throw new Error(path.basename(file) + ' の形が変わっている');
	fs.writeFileSync(file, out);
};

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
for (const d of DIRS) if (fs.existsSync(path.join(repo, d))) fs.cpSync(path.join(repo, d), path.join(dist, d), { recursive: true, filter: (s) => !s.endsWith('styleguide.html') });
for (const f of FILES) fs.copyFileSync(path.join(repo, f), path.join(dist, f));
for (const f of SITE) fs.copyFileSync(path.join(here, 'site', f), path.join(dist, f));

// 新しいサイトにはサーバーがあるので、共有コードを出せるようにする
change(path.join(dist, 'js/share-config.js'), "window.UMA_SHARE_API = '';", "window.UMA_SHARE_API = 'api/p';");

// 新しいサイトの PC は、はじめから新しい画面（選んだ画面がある端末は、そのまま）。右上の切り替えは「旧画面」になる（js/pc/boot.js）
for (const f of ['special.html', 'exam.html', 'deck-alpha.html']) change(path.join(dist, f), '<meta name="uma-pc-ui" content="opt-in" />', '<meta name="uma-pc-ui" content="on" />');

// 公開のお知らせ（js/announce.js の SHEET）も、案内を出すとき（GUIDE=1）だけ出す
if (process.env.GUIDE === '1') change(path.join(dist, 'js/announce.js'), 'on: false, // SHEET_ON', 'on: true, // SHEET_ON');

// 使われ方の記録の部品。送れる名前は usage-names.json のものだけ
write(path.join(dist, 'site/usage.js'), fs.readFileSync(path.join(here, 'site/usage.js'), 'utf8').replace('__NAMES__', JSON.stringify(Object.keys(rd('share-server/site/usage-names.json')))));
for (const f of ['hooks.js', 'menu.js']) fs.copyFileSync(path.join(here, 'site', f), path.join(dist, 'site', f));
// GUIDE=1 は、今のサイトに引き継ぎのページ（hikitsugi.html。build-old.mjs の ONLY で作る）を置いたときだけ。無いあいだは「前のサイトを開いて引き継ぐ」を出さない。
// β版の間は今のサイトのツールはそのまま残すので、行き先はツールのページでなく引き継ぎのページ
write(path.join(dist, 'move-config.js'), 'window.UMA_OLD = ' + JSON.stringify({ origin: new URL(OLD_URL).origin, url: OLD_URL + 'hikitsugi.html', guide: process.env.GUIDE === '1' }) + ';\n');
// 読み取りの大きな部品（版の番号が住所に入っている）は、ブラウザに1年持たせる。同じ住所で中身が変わると古いまま残るので、
// long-cache.json の中身と違っていたら止める（中身を変えるときは、版の番号の付いた新しい場所に置き、一覧も足す）
const long = rd('share-server/long-cache.json');
const dirs = [...new Set(Object.keys(long).map((f) => path.posix.dirname(f)))];
for (const d of dirs) for (const f of fs.readdirSync(path.join(repo, d))) {
	const p = d + '/' + f;
	if (long[p] !== crypto.createHash('sha256').update(fs.readFileSync(path.join(repo, p))).digest('hex')) throw new Error(p + ' が、長く持たせる一覧（long-cache.json）と違う');
}
// 全部のファイルに、ほかのサイトの枠に入れさせない見出しと、中身の種類を推し量らせない見出しを付ける
write(path.join(dist, '_headers'), '/*\n  X-Frame-Options: SAMEORIGIN\n  X-Content-Type-Options: nosniff\n' + dirs.map((d) => '/' + d + '/*\n  Cache-Control: public, max-age=31536000, immutable\n').join(''));
// 入口（/）を、Worker を通さずに返せるようにする（公開の設定のとき。非公開の間は worker.js が返す）
write(path.join(dist, '_redirects'), '/ /index.html 200\n');

// 関連リンク。links.json には、掲載の許可をもらった方だけを書く（1人1行。書くと公開される）
const links = rd('share-server/links.json');
write(path.join(dist, 'site/links.js'), 'window.UMA_LINKS = ' + JSON.stringify(links) + ';\n');

for (const [f, page] of Object.entries(PAGES)) {
	const tags = ['<script src="site/usage.js" data-page="' + page + '"></script>'];
	if (page !== 'other') tags.push('<script src="site/hooks.js"></script>');
	if (MENU_PAGES.includes(f)) { tags.push('<script src="site/links.js"></script>'); tags.push('<script src="site/menu.js"></script>'); }
	change(path.join(dist, f), /<\/body>(?![\s\S]*<\/body>)/, () => tags.join('\n') + '\n</body>');
}
// X などの紹介カードと正規の住所は、新しいサイトを指す
for (const f of FILES.filter((x) => x.endsWith('.html'))) {
	const p = path.join(dist, f);
	fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('https://oimo3841.github.io/uma-skill-checker/', NEW_URL));
}

applyBrand(dist, NEW_URL);

const ext = rd('data/extended-skills.json');
write(path.join(here, 'share/ids.json'), JSON.stringify({
	uma: rd('data/training-umamusume.json').entries.map((e) => e.id),
	skills: [...rd('uma-skill-deck-skills.json').skills, ...(ext.entries || ext.skills), ...rd('data/scenario-inheritance-factors.json').entries].map((e) => String(e.id)),
	genes: rd('data/aptitude-genes.json').entries.map((e) => e.id),
}) + '\n');
console.log('dist と share/ids.json を作った');
