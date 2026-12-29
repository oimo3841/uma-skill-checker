// サーバーのある場所に置くファイルを share-server/dist に作り、受け取ってよい番号の一覧（share/ids.json）も作る。
// 製品のファイルはそのまま写し、js/share-config.js だけを「この場所にサーバーがある」に書き換える。
//   node share-server/build-site.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');
const dist = path.join(here, 'dist');
const DIRS = ['css', 'js', 'data', 'img', 'third_party'];
const FILES = ['index.html', 'special.html', 'exam.html', 'deck-alpha.html', 'deck-alpha-register.html', 'uma-skill-deck.html', 'uma-skill-deck-skills.json'];

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
for (const d of DIRS) if (fs.existsSync(path.join(repo, d))) fs.cpSync(path.join(repo, d), path.join(dist, d), { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(repo, f), path.join(dist, f));
fs.copyFileSync(path.join(here, 'site/robots.txt'), path.join(dist, 'robots.txt'));

const cfg = path.join(dist, 'js/share-config.js');
const src = fs.readFileSync(cfg, 'utf8');
const on = src.replace("window.UMA_SHARE_API = '';", "window.UMA_SHARE_API = 'api/p';");
if (on === src) throw new Error('js/share-config.js の形が変わっている');
fs.writeFileSync(cfg, on);

const rd = (p) => JSON.parse(fs.readFileSync(path.join(repo, p), 'utf8'));
const ext = rd('data/extended-skills.json');
fs.writeFileSync(path.join(here, 'share/ids.json'), JSON.stringify({
	uma: rd('data/training-umamusume.json').entries.map((e) => e.id),
	skills: [...rd('uma-skill-deck-skills.json').skills, ...(ext.entries || ext.skills), ...rd('data/scenario-inheritance-factors.json').entries].map((e) => String(e.id)),
	genes: rd('data/aptitude-genes.json').entries.map((e) => e.id),
}) + '\n');
console.log('dist と share/ids.json を作った');
