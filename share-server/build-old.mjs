// 切り替えの日に今のサイトへ置く案内のページ（old/guide.html）を作る。今は手元の検査だけで使い、どこにも置かない。
//   OUT=<出し先> NEW_URL=<新しいサイト> node share-server/build-old.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT, NEW_URL = process.env.NEW_URL;
if (!OUT || !NEW_URL) throw new Error('OUT と NEW_URL を指定する');
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const tpl = read('old/guide.html'), css = read('site/move.css'), core = read('site/move-core.js');
fs.mkdirSync(OUT, { recursive: true });
// 前のサイトのページは全部、案内にする（残すと、ブックマークから使い続けた分が前のサイトに分かれる）
for (const [file, page, canon] of [['special.html', 'special.html', 'special.html'], ['exam.html', 'exam.html', 'exam.html'], ['deck-alpha.html', 'deck-alpha.html', 'deck-alpha.html'],
	['index.html', 'special.html', 'special.html'], ['deck-alpha-register.html', 'deck-alpha.html', 'deck-alpha.html'], ['uma-skill-deck.html', 'special.html', 'uma-skill-deck.html'], ['card-event-input.html', 'special.html', 'card-event-input.html']]) {
	const html = tpl.replaceAll('__NEW_URL__', NEW_URL).replaceAll('__PAGE__', page).replaceAll('__CANON__', canon)
		.replace('__CSS__', () => css).replace('__CORE__', () => core);
	fs.writeFileSync(path.join(OUT, file), html);
}
console.log('案内のページを作った: ' + OUT);
