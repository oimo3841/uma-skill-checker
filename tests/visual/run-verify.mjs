// 納品前チェック。目視ではなく機械で検証する。
//
//   npm run test:verify
//
// 検証対象は「実際に納品されるファイル」= リポジトリ実ファイル。
// 過去に、作業用のコピーを検証して古い版を納品する事故を繰り返したため、
// このスクリプトは常にリポジトリ実ファイルだけを見る。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { REPO_ROOT } from './lib/serve.mjs';
import { classes, lostSelectors } from './lib/selector-assets.mjs';

let ok = true;
const warnings = [];
function check(cond, label, detail) {
	if (!cond) ok = false;
	console.log((cond ? '[OK] ' : '[NG] ') + label + (detail !== undefined ? '  ' + JSON.stringify(detail) : ''));
}
/** 検査は失敗させないが、見逃さないよう最後にもう一度まとめて出すもの */
function warn(label, detail) {
	warnings.push(label + (detail !== undefined ? '  ' + JSON.stringify(detail) : ''));
	console.log('[警告] ' + label + (detail !== undefined ? '  ' + JSON.stringify(detail) : ''));
}
const read = (p) => fs.readFileSync(path.join(REPO_ROOT, p), 'utf8');
// §11 の確かめ。数秒かかるので、ほかの節と同時に進める
const blockNumbers = new Promise((done) => execFile(process.execPath, [path.join(REPO_ROOT, 'scripts/select-blocks.mjs'), '--check-numbers'], { cwd: REPO_ROOT, encoding: 'utf8' },
	(err, stdout, stderr) => done({ ok: !err && stdout.trim() !== '', out: (stdout + stderr).trim() })));
// §12・§13 の見張り。これも同時に進める
const watching = new Promise((done) => execFile(process.execPath, ['--expose-internals', '--no-warnings', path.join(REPO_ROOT, 'tests/refactor/watch-cli.mjs')], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 1 << 26 },
	(err, stdout, stderr) => { try { done(JSON.parse(stdout)); } catch (e) { const m = '見張りの道具が動かない: ' + (stderr || String(err)).slice(-400); done({ sameError: m, marksError: m }); } }));
// §14 の確かめ。これも同時に進める
const updateLog = new Promise((done) => execFile(process.execPath, ['--expose-internals', '--no-warnings', path.join(REPO_ROOT, 'tests/refactor/check-update-log.mjs')], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 1 << 26 },
	(err, stdout, stderr) => done({ ok: !err && stdout.includes('=== 更新履歴: OK ==='), out: (stdout + stderr).trim() })));
function head(p) {
	const r = spawnSync('git', ['show', 'HEAD:' + p], { cwd: REPO_ROOT, encoding: 'utf8' });
	return r.status === 0 ? r.stdout : '';
}

/** classList / className = で名指ししているクラス（そのページのJSでのみ危険） */
function grabLocal(sources) {
	const g = new Set();
	for (const s of sources) {
		for (const m of s.matchAll(/classList\.(?:add|remove|toggle|contains|replace)\(([^)]*)\)/g))
			for (const q of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) q[1].split(/\s+/).forEach((c) => g.add(c));
		for (const m of s.matchAll(/className\s*\+?=\s*['"`]([^'"`]*)['"`]/g))
			m[1].split(/\s+/).forEach((c) => g.add(c));
	}
	return g;
}
/** 文書全体を検索するセレクタ（ファイル横断で危険） */
function grabQuery(sources) {
	const g = new Set();
	for (const s of sources) {
		for (const m of s.matchAll(/(?:querySelector(?:All)?|matches|closest)\(\s*['"`]([^'"`]+)['"`]/g))
			for (const c of m[1].matchAll(/\.([A-Za-z_][\w-]*)/g)) g.add(c[1]);
		for (const m of s.matchAll(/getElementsByClassName\(\s*['"`]([^'"`]+)['"`]/g))
			m[1].split(/\s+/).forEach((c) => g.add(c));
	}
	return g;
}

const ALL_JS = ['special.html', 'uma-skill-deck.html', 'exam.html', 'card-event-input.html',
	'js/common.js', 'js/uma-skill-deck-core.js', 'js/uma-skill-deck.js', 'js/stitch.js', 'js/skillset-cards.js', 'js/skillset-ocr.js', 'js/theme.js', 'js/announce.js', 'js/video-frames.js', 'js/pc-capture.js', 'js/landscape-panel.js', 'js/factor-list.js', 'js/stitch-share.js', 'js/deck-alpha-images.js', 'js/deck-alpha-send-ui.js', 'js/ocr-pool.js', 'js/season-rows.js', 'js/effect-mode.js', 'js/manual-color.js', 'js/deck-alpha-send.js', 'js/deck-alpha-send-ui.js', 'js/stitch-fit.js'];
/* いくつかのページが読む共通ファイル（T281 で用意し、T301 で js/ocr-page-shared.js を作った）。
   ファイルがまだ無い間は、どのページからも読まれていないことだけを見る。できたら、版の3点一致・構文・目印・class の検査にそのまま入る。
   ページから別のファイルへ処理を移すときは、ここに1行足す。
   from は、js のファイルから分けたときの元のファイル（移った目印・class を、元のファイルから「失われた」と数えない）。 */
const PAGE_SHARED = [
	{ file: 'js/ocr-page-shared.js', version: /OCR_PAGE_SHARED_JS_VERSION = '([^']+)'/, pages: ['special.html', 'exam.html'] },
	// T310: core が作る部品の見た目の指定（CSS の文字列）を分けたもの。core より前に読む（順は §1 の最後で見る）
	{ file: 'js/uma-skill-deck-styles.js', version: /UMA_SKILL_DECK_STYLES_JS_VERSION = '([^']+)'/, pages: ['special.html', 'uma-skill-deck.html', 'card-event-input.html'], from: 'js/uma-skill-deck-core.js' },
	// T341: オススメサポの探索の部品を分けたもの。core より前に読む（Deck α は data-next で読む。版は blocks-341 が見る）
	{ file: 'js/support-engine.js', version: /SUPPORT_ENGINE_JS_VERSION = '([^']+)'/, pages: ['special.html', 'uma-skill-deck.html', 'card-event-input.html'], from: 'js/uma-skill-deck-core.js' },
	// T359・T363: 撮る画面を示す絵と、因子選択の取り込み
	// T593: 結合画像の2列の並べ直しと下の帯
	{ file: 'js/stitch-layout.js', version: /STITCH_LAYOUT_JS_VERSION = '([^']+)'/, pages: ['special.html', 'exam.html'] },
	{ file: 'js/shot-guide.js', version: /SHOT_GUIDE_JS_VERSION = '([^']+)'/, pages: ['special.html', 'exam.html'] },
	{ file: 'js/factor-select.js', version: /FACTOR_SELECT_JS_VERSION = '([^']+)'/, pages: ['special.html', 'exam.html'] },
	{ file: 'js/factor-select-panel.js', version: /FACTOR_SELECT_PANEL_JS_VERSION = '([^']+)'/, pages: ['special.html', 'exam.html'] },
	{ file: 'js/update-log.js', version: /UPDATE_LOG_JS_VERSION = '([^']+)'/, pages: ['special.html', 'exam.html', 'deck-alpha.html'] },
	{ file: 'js/row-glyph.js', version: /ROW_GLYPH_JS_VERSION = '([^']+)'/, pages: ['special.html', 'exam.html'] },
	// Deck のサポカの編成（deck-alpha.html の data-next で読む）
	{ file: 'js/deck-alpha-builds.js', version: /DECK_ALPHA_BUILDS_JS_VERSION = '([^']+)'/, pages: [] },
	// T595: UmaStar の本育成のオススメサポ（中身の形は Deck と同じ js/deck-alpha-train.js の文と css/deck-train.css を使う）
	{ file: 'js/main-recommend.js', version: /MAIN_RECOMMEND_JS_VERSION\s*=\s*'([^']+)'/, pages: ['special.html'] },
].map((x) => ({ ...x, exists: fs.existsSync(path.join(REPO_ROOT, x.file)) }));
const sharedOf = (p) => PAGE_SHARED.filter((x) => x.exists && (x.pages.includes(p) || x.from === p)).map((x) => x.file);
ALL_JS.push(...PAGE_SHARED.filter((x) => x.exists).map((x) => x.file));
// 15セッション目: exam.html を「変更してはいけないファイル」から外し、
// special.html と同じくセレクタ資産・class・構文の検査対象に移した（第2段階の着手）。
const TARGETS = ['special.html', 'exam.html', 'uma-skill-deck.html', 'js/uma-skill-deck-core.js', 'js/uma-skill-deck.js',
	...PAGE_SHARED.filter((x) => x.exists).map((x) => x.file)];

console.log('=== 1. バージョン文字列の整合 ===');
// 共通CSSは3ファイル（tokens / common / shell）で版は1つ。
// それぞれが :root に持つ印が同じ文字列であることと、各HTMLが読む分の ?v= が全部その値であることを見る。
const CSS_FILES = [
	['css/tokens.css', /--common-css-version:\s*"([^"]+)"/],
	['css/common.css', /--uma-components-css-version:\s*"([^"]+)"/],
	['css/shell.css', /--uma-shell-css-version:\s*"([^"]+)"/],
];
const css = read('css/common.css');
const cssVer = CSS_FILES[0][1].exec(read('css/tokens.css'))[1];
check(!!cssVer, 'css/tokens.css に --common-css-version がある', cssVer);
for (const [p, re] of CSS_FILES.slice(1)) {
	const m = re.exec(read(p));
	check(!!m && m[1] === cssVer, p + ' の版の印が tokens.css と一致', m && m[1]);
}

// どのページがどのファイルを読むか（レポート exam-ui-analysis.md A-5 の表）
const CSS_LINKS = {
	'special.html': ['tokens', 'common', 'shell'],
	// Deck は帯のタブ（.uma-subtabs。C-54）が shell.css にあるので、55セッション目から shell も読む
	'uma-skill-deck.html': ['tokens', 'common', 'shell'],
	'css/styleguide.html': ['tokens', 'common'],
	// 作業用ページ（C-50）。ツール本体には組み込まないが、共通CSSを読むので同じ運用に載せる。
	'card-event-input.html': ['tokens', 'common'],
	// exam.html は 59セッション目（段1）から common.css も読む。ボタンを共通部品（.uma-btn）に
	// 置き換えるため。食い違うのは .glass-card の余白（狭い画面の 4px）だけで、それは exam の
	// <style> で戻してある（exam.html の <head> のコメント参照）
	'exam.html': ['tokens', 'common', 'shell'],
};
for (const [p, files] of Object.entries(CSS_LINKS)) {
	const src = read(p);
	for (const f of ['tokens', 'common', 'shell']) {
		const q = [...src.matchAll(new RegExp(f + '\\.css\\?v=([0-9a-z-]+)', 'g'))].map((m) => m[1]);
		if (files.includes(f)) check(q.length === 1 && q[0] === cssVer, `${p} の ${f}.css の ?v= が定数と一致`, q);
		else check(q.length === 0, `${p} は ${f}.css を読まない`, q);
	}
}
for (const p of ['special.html', 'js/uma-skill-deck.js', 'exam.html']) {
	const e = [...read(p).matchAll(/EXPECTED_COMMON_CSS_VERSION\s*=\s*'([^']+)'/g)].map((m) => m[1]);
	check(e.length === 1 && e[0] === cssVer, p + ' の EXPECTED_COMMON_CSS_VERSION が定数と一致', e);
}
const coreVer = /UMA_SKILL_DECK_CORE_JS_VERSION = '([^']+)'/.exec(read('js/uma-skill-deck-core.js'))[1];
const deckVer = /UMA_SKILL_DECK_JS_VERSION = '([^']+)'/.exec(read('js/uma-skill-deck.js'))[1];
const commonVer = /COMMON_JS_VERSION = '([^']+)'/.exec(read('js/common.js'))[1];
// 21セッション目に追加。stitch.js は長らく ?v= が2か所に手書きで並ぶだけで、
// 内部の版定数も検査も無かった（ズレても誰も気づかない状態）。
// 結合画像のファイル名をこのファイルへ置いたのを機に、他と同じ運用へ載せた。
const stitchVer = /STITCH_JS_VERSION = '([^']+)'/.exec(read('js/stitch.js'))[1];
// 28セッション目（スキルセットOCR フェーズa コミット1）: tests/skillset/lib/ から js/ へ移した
// skillset-cards.js を、他の共有JSと同じ「定数と ?v= の3点一致」の運用に載せた。
// 読むのは special.html だけ（Deck 単体ページへの入口は後続フェーズ。そのとき JS の中から
// 動的に読む ?v= を走査対象に足す＝C-24 調査3）。
const skillsetVer = /SKILLSET_CARDS_JS_VERSION = '([^']+)'/.exec(read('js/skillset-cards.js'))[1];
// コミット2: 読み取りの本体 js/skillset-ocr.js も同じ運用（special.html だけが読む）。
const skillsetOcrVer = /SKILLSET_OCR_JS_VERSION = '([^']+)'/.exec(read('js/skillset-ocr.js'))[1];
// ダークモード段1（2026-10-07・C-134）: 画面の色を決める js/theme.js を新設した。special / exam / Deck の3ページが
// <head> の先頭近くで同期で読む。他の共有JSと同じ「定数と ?v= の3点一致」の運用に載せる。
const themeVer = /THEME_JS_VERSION = '([^']+)'/.exec(read('js/theme.js'))[1];
// C-140（微調整2・E）: お知らせ（告知）の文面・画像・番号を持つ js/announce.js を新設した。exam / special の2ページが読む。他の共有JSと同じ「定数と ?v= の3点一致」の運用に載せる。
const announceVer = /ANNOUNCE_JS_VERSION = '([^']+)'/.exec(read('js/announce.js'))[1];
// T59（動画V1-2・2026-11-01）: 動画から結合の素材のフレームを選ぶ部品 js/video-frames.js（T42）を special.html が読むようになった。他の共有JSと同じ「定数と ?v= の3点一致」の運用に載せる。
const videoFramesVer = /VIDEO_FRAMES_JS_VERSION = '([^']+)'/.exec(read('js/video-frames.js'))[1];
// T105: PC のウィンドウの取り込みの部品 js/pc-capture.js も同じ運用（special.html が読む）
const pcCaptureVer = /PC_CAPTURE_JS_VERSION = '([^']+)'/.exec(read('js/pc-capture.js'))[1];
// T145: DMM版の横画面の画からパネルを切り出す部品 js/landscape-panel.js も同じ運用（special.html・exam.html が読む）
const landscapeVer = /LANDSCAPE_PANEL_JS_VERSION = '([^']+)'/.exec(read('js/landscape-panel.js'))[1];
// T220: 因子一覧の動画の部品 js/factor-list.js も同じ運用（special.html・exam.html が読む）
const factorListVer = /FACTOR_LIST_JS_VERSION = '([^']+)'/.exec(read('js/factor-list.js'))[1];
// T122: 結合画像の保存をスマホでは共有のシートにする部品 js/stitch-share.js も同じ運用（special.html・exam.html が読む）
const stitchShareVer = /STITCH_SHARE_JS_VERSION = '([^']+)'/.exec(read('js/stitch-share.js'))[1];
// T126: 人ごとの結合画像を Deck α の登録の画面へ渡す部品 js/deck-alpha-images.js も同じ運用（special.html・exam.html・deck-alpha-register.html が読む）
const deckImagesVer = /DECK_ALPHA_IMAGES_JS_VERSION = '([^']+)'/.exec(read('js/deck-alpha-images.js'))[1];
// T268: Deck への登録の処理 js/deck-alpha-send.js と、結果の画面の帯 js/deck-alpha-send-ui.js（special.html・exam.html）
const deckSendVer = /DECK_ALPHA_SEND_JS_VERSION = '([^']+)'/.exec(read('js/deck-alpha-send.js'))[1];
const deckSendUiVer = /DECK_ALPHA_SEND_UI_JS_VERSION = '([^']+)'/.exec(read('js/deck-alpha-send-ui.js'))[1];
// T185: OCR のエンジンの池 js/ocr-pool.js も同じ運用（special.html・exam.html が読む）
const ocrPoolVer = /OCR_POOL_JS_VERSION = '([^']+)'/.exec(read('js/ocr-pool.js'))[1];
// T242: 四季のウマ娘○ の行の後処理 js/season-rows.js も同じ運用（special.html・exam.html が読む）
const seasonRowsVer = /SEASON_ROWS_JS_VERSION = '([^']+)'/.exec(read('js/season-rows.js'))[1];
// T251: 取り込む前の「エフェクトを消す」js/effect-mode.js も同じ運用（special.html・exam.html が読む）
const effectModeVer = /EFFECT_MODE_JS_VERSION = '([^']+)'/.exec(read('js/effect-mode.js'))[1];
// T260: 結合画像に手で色を付ける js/manual-color.js（special.html だけが読む）
const manualColorVer = /MANUAL_COLOR_JS_VERSION = '([^']+)'/.exec(read('js/manual-color.js'))[1];
// T272: 結合画像を画面の高さに収める js/stitch-fit.js（special.html・exam.html・deck-alpha-register.html が読む）
const stitchFitVer = /STITCH_FIT_JS_VERSION = '([^']+)'/.exec(read('js/stitch-fit.js'))[1];
/* 71セッション目・段7: マスター（uma-skill-deck-skills.json）の取得URLに ?v= が付いた。
   ここだけ形が違う ―― 版の正本は**JSONの中の masterVersion**（ファイル名には版が付かない）で、
   core.js の MASTER_JSON_VERSION がそれを写して ?v= に使う。**写し間違いを落とす。**
   これを付けた理由（公開先の Cache-Control: max-age=600）は core.js の定数の説明にある。 */
const masterJsonVer = /MASTER_JSON_VERSION = '([^']+)'/.exec(read('js/uma-skill-deck-core.js'))[1];
const masterVer = /"masterVersion"\s*:\s*"([^"]+)"/.exec(read('uma-skill-deck-skills.json'))[1];
/* data/ の6ファイルも同じ扱い（71セッション目・段7の続き）。
   core.js の DATA_JSON_VERSIONS（パス → 版の表）を読み、各 JSON の dataVersion と突き合わせる。
   **「表に在るものが合っているか」だけでは足りない** ―― 足し忘れたファイルは表に無いので
   素通りしてしまう。so `data/` に実在する JSON の顔ぶれとも突き合わせる。 */
const dataVerTable = Object.fromEntries(
	[...read('js/uma-skill-deck-core.js').matchAll(/'(data\/[a-z0-9-]+\.json)':\s*'([0-9a-z-]+)'/g)]
		.map((m) => [m[1], m[2]]));
/* 2026-09-27（C-101）: data/ のうち **exam.html だけが読むもの**（めろっぷ！【LTC】専用拡張モードの行の並び）は、
   exam.html の EXAM_DATA_JSON_VERSIONS が版を持つ（exam は core を読まないので、core の表には載せない）。
   顔ぶれの検査は「core の表 ＋ exam の表」を data/ の実ファイルと突き合わせる。同じファイルが両方の表に
   載っていたら落とす（版を2か所に持つと片方が古くなる）。 */
const examDataVerTable = (() => {
	const m = /const EXAM_DATA_JSON_VERSIONS = \{([\s\S]*?)\};/.exec(read('exam.html'));
	return m ? Object.fromEntries([...m[1].matchAll(/'(data\/[a-z0-9-]+\.json)':\s*'([0-9a-z-]+)'/g)].map((x) => [x[1], x[2]])) : {};
})();
const dataVerOwner = {};
for (const k of Object.keys(dataVerTable)) dataVerOwner[k] = 'core.js';
for (const k of Object.keys(examDataVerTable)) dataVerOwner[k] = 'exam.html';
// 例外（T104・2026-11-05）: 固有スキルの名前の一覧（training-umamusume.json）は、core と exam の両方が読む。exam は core を読まないので、
// exam の表にも載せる。そのかわり両方の版が JSON の dataVersion と揃っていることを下の (2) で見る（データを受け入れるときは2か所を直す）。
// T179（2026-11-12・決定 734）: ゲーム内の並び（skill-display-order.json）も同じ。exam の並びでの拾い直し（pickRowsByGameOrderExam）が読む。
// T658: 因子にならないスキル（search-excluded-skills.json）も同じ。exam の「コピーする並び」（js/pc/exam/orders.js）が読む。
const IN_BOTH_TABLES = ['data/training-umamusume.json', 'data/skill-display-order.json', 'data/search-excluded-skills.json'];
const bothTables = Object.keys(examDataVerTable).filter((k) => k in dataVerTable && !IN_BOTH_TABLES.includes(k));
const coreVerOfBoth = Object.fromEntries(IN_BOTH_TABLES.filter((k) => k in dataVerTable).map((k) => [k, dataVerTable[k]]));
Object.assign(dataVerTable, examDataVerTable);
const dataFiles = fs.readdirSync(path.join(REPO_ROOT, 'data')).filter((f) => f.endsWith('.json')).sort();
console.log('     内部定数:  common.js=%s / core=%s / deck=%s / stitch=%s / skillset-cards=%s / skillset-ocr=%s / theme=%s / announce=%s / video-frames=%s / css=%s', commonVer, coreVer, deckVer, stitchVer, skillsetVer, skillsetOcrVer, themeVer, announceVer, videoFramesVer, cssVer);
for (const [p, pat, ver, name] of [
	['special.html', /js\/uma-skill-deck-core\.js\?v=([0-9a-z-]+)/g, coreVer, 'core.js'],
	['special.html', /js\/common\.js\?v=([0-9a-z-]+)/g, commonVer, 'common.js'],
	['exam.html', /js\/common\.js\?v=([0-9a-z-]+)/g, commonVer, 'common.js'],
	['special.html', /js\/stitch\.js\?v=([0-9a-z-]+)/g, stitchVer, 'stitch.js'],
	['exam.html', /js\/stitch\.js\?v=([0-9a-z-]+)/g, stitchVer, 'stitch.js'],
	// C-140（微調整2・E）: お知らせ（告知）の定義。special / exam の2ページが1か所ずつ読む
	['special.html', /js\/announce\.js\?v=([0-9a-z-]+)/g, announceVer, 'announce.js'],
	['exam.html', /js\/announce\.js\?v=([0-9a-z-]+)/g, announceVer, 'announce.js'],
	// T59: 動画の部品は special.html が読む（T139 から exam.html も。下の2行）
	['special.html', /js\/video-frames\.js\?v=([0-9a-z-]+)/g, videoFramesVer, 'video-frames.js'],
	['special.html', /js\/pc-capture\.js\?v=([0-9a-z-]+)/g, pcCaptureVer, 'pc-capture.js'],
	// T139（決定 402・519〜522）: UmaExam にも動画の入口を置いた。exam.html も1か所ずつ読む
	['exam.html', /js\/video-frames\.js\?v=([0-9a-z-]+)/g, videoFramesVer, 'video-frames.js'],
	['exam.html', /js\/pc-capture\.js\?v=([0-9a-z-]+)/g, pcCaptureVer, 'pc-capture.js'],
	// T145: 横画面のパネルの切り出し。special / exam が1か所ずつ読む
	['special.html', /js\/landscape-panel\.js\?v=([0-9a-z-]+)/g, landscapeVer, 'landscape-panel.js'],
	['exam.html', /js\/landscape-panel\.js\?v=([0-9a-z-]+)/g, landscapeVer, 'landscape-panel.js'],
	['special.html', /js\/factor-list\.js\?v=([0-9a-z-]+)/g, factorListVer, 'factor-list.js'],
	['exam.html', /js\/factor-list\.js\?v=([0-9a-z-]+)/g, factorListVer, 'factor-list.js'],
	['special.html', /js\/stitch-share\.js\?v=([0-9a-z-]+)/g, stitchShareVer, 'stitch-share.js'],
	['exam.html', /js\/stitch-share\.js\?v=([0-9a-z-]+)/g, stitchShareVer, 'stitch-share.js'],
	['special.html', /js\/deck-alpha-images\.js\?v=([0-9a-z-]+)/g, deckImagesVer, 'deck-alpha-images.js'],
	['exam.html', /js\/deck-alpha-images\.js\?v=([0-9a-z-]+)/g, deckImagesVer, 'deck-alpha-images.js'],
	['deck-alpha-register.html', /js\/deck-alpha-images\.js\?v=([0-9a-z-]+)/g, deckImagesVer, 'deck-alpha-images.js'],
	['special.html', /js\/deck-alpha-send-ui\.js\?v=([0-9a-z-]+)/g, deckSendUiVer, 'deck-alpha-send-ui.js'],
	['exam.html', /js\/deck-alpha-send-ui\.js\?v=([0-9a-z-]+)/g, deckSendUiVer, 'deck-alpha-send-ui.js'],
	['deck-alpha-register.html', /js\/deck-alpha-send\.js\?v=([0-9a-z-]+)/g, deckSendVer, 'deck-alpha-send.js'],
	['js/deck-alpha-send-ui.js', /js\/deck-alpha-send\.js\?v=([0-9a-z-]+)/g, deckSendVer, 'deck-alpha-send.js'],
	['js/deck-alpha-send-ui.js', /js\/deck-alpha-core\.js\?v=([0-9a-z-]+)/g, /DECK_ALPHA_CORE_VERSION = '([^']+)'/.exec(read('js/deck-alpha-core.js'))[1], 'deck-alpha-core.js'],
	['js/deck-alpha-send-ui.js', /js\/deck-alpha-data\.js\?v=([0-9a-z-]+)/g, /DECK_ALPHA_DATA_VERSION = '([^']+)'/.exec(read('js/deck-alpha-data.js'))[1], 'deck-alpha-data.js'],
	['special.html', /js\/ocr-pool\.js\?v=([0-9a-z-]+)/g, ocrPoolVer, 'ocr-pool.js'],
	['exam.html', /js\/ocr-pool\.js\?v=([0-9a-z-]+)/g, ocrPoolVer, 'ocr-pool.js'],
	['special.html', /js\/season-rows\.js\?v=([0-9a-z-]+)/g, seasonRowsVer, 'season-rows.js'],
	['exam.html', /js\/season-rows\.js\?v=([0-9a-z-]+)/g, seasonRowsVer, 'season-rows.js'],
	['special.html', /js\/effect-mode\.js\?v=([0-9a-z-]+)/g, effectModeVer, 'effect-mode.js'],
	['exam.html', /js\/effect-mode\.js\?v=([0-9a-z-]+)/g, effectModeVer, 'effect-mode.js'],
	['special.html', /js\/manual-color\.js\?v=([0-9a-z-]+)/g, manualColorVer, 'manual-color.js'],
	['special.html', /js\/stitch-fit\.js\?v=([0-9a-z-]+)/g, stitchFitVer, 'stitch-fit.js'],
	['exam.html', /js\/stitch-fit\.js\?v=([0-9a-z-]+)/g, stitchFitVer, 'stitch-fit.js'],
	['deck-alpha-register.html', /js\/stitch-fit\.js\?v=([0-9a-z-]+)/g, stitchFitVer, 'stitch-fit.js'],
	['special.html', /js\/skillset-cards\.js\?v=([0-9a-z-]+)/g, skillsetVer, 'skillset-cards.js'],
	['special.html', /js\/skillset-ocr\.js\?v=([0-9a-z-]+)/g, skillsetOcrVer, 'skillset-ocr.js'],
	['uma-skill-deck.html', /js\/uma-skill-deck-core\.js\?v=([0-9a-z-]+)/g, coreVer, 'core.js'],
	['card-event-input.html', /js\/uma-skill-deck-core\.js\?v=([0-9a-z-]+)/g, coreVer, 'core.js'],
	['uma-skill-deck.html', /js\/uma-skill-deck\.js\?v=([0-9a-z-]+)/g, deckVer, 'deck.js'],
	// special.html の旧 Deck の引き出し（iframe）は T92 で外した（124）。
	// exam.html の旧 Deck の引き出し（iframe・DECK_PAGE_URL）も T104 で外した（224）。ページの中に旧 Deck の版を持たなくなったので、検査するものが無い。
	// ダークモード段1: 画面の色（js/theme.js）。3ページとも1か所ずつ
	['special.html', /js\/theme\.js\?v=([0-9a-z-]+)/g, themeVer, 'theme.js'],
	['exam.html', /js\/theme\.js\?v=([0-9a-z-]+)/g, themeVer, 'theme.js'],
	['uma-skill-deck.html', /js\/theme\.js\?v=([0-9a-z-]+)/g, themeVer, 'theme.js'],
	// 段7（C-135）: スタイルガイドも同じ切り替えの部品を使うので theme.js を読む
	['css/styleguide.html', /js\/theme\.js\?v=([0-9a-z-]+)/g, themeVer, 'theme.js'],
	// T92: Deck α（本体と登録の画面）も、ほかのツールと同じ色の設定を読む
	['deck-alpha.html', /js\/theme\.js\?v=([0-9a-z-]+)/g, themeVer, 'theme.js'],
	['deck-alpha-register.html', /js\/theme\.js\?v=([0-9a-z-]+)/g, themeVer, 'theme.js'],
]) {
	const q = [...read(p).matchAll(pat)].map((m) => m[1]);
	check(q.length === 1 && q[0] === ver, `${p} の ${name} の ?v= が ${ver}`, q);
}
for (const x of PAGE_SHARED) {
	const name = path.basename(x.file), pat = new RegExp('js/' + name.replace(/\./g, '\\.') + '(?:\\?v=([0-9a-z-]+))?', 'g');
	// 読み込みの行だけを見る（説明文の中の名前は数えない）
	const links = (p) => [...read(p).matchAll(/<script\b[^>]*\bsrc="([^"]*)"/g)].flatMap((m) => [...m[1].matchAll(pat)]).map((m) => m[1] || '(版なし)');
	if (!x.exists) {
		check(x.pages.every((p) => links(p).length === 0), x.file + ' はまだ無く、どのページも読んでいない', x.pages.map((p) => p + ': ' + links(p).length));
		continue;
	}
	x.ver = (x.version.exec(read(x.file)) || [])[1];
	check(!!x.ver, x.file + ' に版の定数（' + x.version.source.split(' ')[0] + '）がある', x.ver);
	for (const p of x.pages) { const q = links(p); check(q.length === 1 && q[0] === x.ver, `${p} の ${name} の ?v= が ${x.ver}`, q); }
}
// T310・T341: core を読むページは、どれも（lab/ のモックも）見た目の指定（js/uma-skill-deck-styles.js）と探索の部品（js/support-engine.js）を core より前に読む。
// 片方だけ読むと core が止まるが、ページを開かなくても、ここで分かるようにする
{
	const src = (p) => [...read(p).replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b[^>]*\bsrc="([^"?]*)/g)].map((m) => m[1]);
	const pages = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.html'], { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n').filter((p) => p && fs.existsSync(path.join(REPO_ROOT, p)));
	for (const [file, label] of [['js/uma-skill-deck-styles.js', '見た目の指定'], ['js/support-engine.js', '探索の部品']]) {
		const at = pages.map((p) => { const s = src(p); return { p, core: s.findIndex((x) => x.endsWith('js/uma-skill-deck-core.js')), css: s.findIndex((x) => x.endsWith(file)) }; }).filter((x) => x.core >= 0 || x.css >= 0);
		check(at.length > 0 && at.every((x) => x.css >= 0 && x.css < x.core), 'core.js を読むページは、' + label + '（' + file + '）を core.js より前に読む（' + at.map((x) => x.p).join('・') + '）', at.filter((x) => !(x.css >= 0 && x.css < x.core)));
	}
}
// Deck は core と見た目の指定を、要るときに data-core の住所から読む
{
	const list = (/data-core="([^"]+)"/.exec(read('deck-alpha.html')) || [])[1] || '';
	const want = [['js/uma-skill-deck-styles.js', /UMA_SKILL_DECK_STYLES_JS_VERSION = '([^']+)'/], ['js/uma-skill-deck-core.js', /UMA_SKILL_DECK_CORE_JS_VERSION = '([^']+)'/]].map(([f, re]) => f + '?v=' + (re.exec(read(f)) || [])[1]).join(' ');
	check(list === want, 'deck-alpha.html の data-core の版が、各ファイルの版の定数と一致', { data: list, 定数: want });
	const bv = (/DECK_ALPHA_BUILDS_JS_VERSION = '([^']+)'/.exec(read('js/deck-alpha-builds.js')) || [])[1];
	check(read('deck-alpha.html').includes('js/deck-alpha-builds.js?v=' + bv + ' '), 'deck-alpha.html の data-next の deck-alpha-builds.js の版が、版の定数と一致', bv);
}
check(masterJsonVer === masterVer,
	'js/uma-skill-deck-core.js の MASTER_JSON_VERSION がマスターの masterVersion と一致',
	{ 'core.js': masterJsonVer, 'uma-skill-deck-skills.json': masterVer });
// (1) 表の顔ぶれが data/ の実ファイルと同じ（足し忘れ・消し忘れを落とす）
check(Object.keys(examDataVerTable).length > 0, 'exam.html の EXAM_DATA_JSON_VERSIONS が読めた（' + Object.keys(examDataVerTable).join('・') + '）', examDataVerTable);
check(bothTables.length === 0, 'data/ の同じファイルが core.js と exam.html の両方の表に載っていない（例外: ' + IN_BOTH_TABLES.join('・') + '）', bothTables);
check(JSON.stringify(Object.keys(dataVerTable).sort()) === JSON.stringify(dataFiles.map((f) => 'data/' + f)),
	'core.js の DATA_JSON_VERSIONS と exam.html の EXAM_DATA_JSON_VERSIONS で data/ の JSON すべてを網羅している（' + dataFiles.length + '件）',
	{ 表: Object.keys(dataVerTable).sort(), 実ファイル: dataFiles.map((f) => 'data/' + f) });
// (2) 表の版が各 JSON の dataVersion と一致
{
	const ng = [];
	for (const p of Object.keys(dataVerTable).sort()) {
		const m = /"dataVersion"\s*:\s*"([^"]+)"/.exec(read(p));
		const actual = m ? m[1] : '(読めない)';
		if (actual !== dataVerTable[p]) ng.push(p + ': ' + dataVerOwner[p] + '=' + dataVerTable[p] + ' / JSON=' + actual);
		if (p in coreVerOfBoth && actual !== coreVerOfBoth[p]) ng.push(p + ': core.js=' + coreVerOfBoth[p] + ' / JSON=' + actual);
	}
	check(ng.length === 0, 'DATA_JSON_VERSIONS（＋exam の表）の版が data/ の各 dataVersion と一致（' + Object.keys(dataVerTable).length + '件）', ng);
}
// (3) 効率の区間の蹄鉄（C-136・2026-10-08）。画像はファイル名の日付が版（差し替えは新しい名前）。
//     exam.html が指す名前と img/ の実ファイルが1対1で、4枚そろっている。
{
	const referred = [...new Set([...read('exam.html').matchAll(/img\/(horseshoe-[a-z0-9-]+\.png)/g)].map((m) => m[1]))].sort();
	const onDisk = fs.readdirSync(path.join(REPO_ROOT, 'img')).filter((f) => /^horseshoe-.*\.png$/.test(f)).sort();
	check(referred.length === 4 && JSON.stringify(referred) === JSON.stringify(onDisk)
		&& referred.every((f) => /^horseshoe-[1-4]-[a-z]+-\d{4}-\d{2}-\d{2}\.png$/.test(f)),
		'exam.html が指す蹄鉄の画像4枚が img/ に実在し、img/ に余分な蹄鉄の画像が無い（名前は「horseshoe-番号-色-日付.png」）',
		{ exam: referred, img: onDisk });
}
// (4) 紹介カードとアイコン（T365）。head が指す画像が img/ に無いと、リンクのカードやタブの絵が黙って出なくなる。
//     カードの画像の住所は絶対指定なので、ページの住所（og:url）と頭がそろっているかも見る。
{
	const missing = [];
	const bases = new Set();
	for (const page of ['special.html', 'index.html', 'exam.html', 'deck-alpha.html']) {
		const src = read(page);
		const url = /<meta property="og:url" content="([^"]+)"/.exec(src);
		const image = /<meta property="og:image" content="([^"]+)"/.exec(src);
		const icons = [...src.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*\shref="([^"]+)"/g)].map((m) => m[1]);
		if (!url) missing.push(page + ': og:url が無い');
		else bases.add(url[1].replace(/[^/]*$/, ''));
		const files = [...icons];
		if (!image || !/\/img\/[^/]+$/.test(image[1])) missing.push(page + ': og:image が無いか img/ を指していない');
		else {
			bases.add(image[1].replace(/img\/[^/]+$/, ''));
			files.push('img/' + image[1].split('/').pop());
		}
		if (icons.length !== 4) missing.push(page + ': アイコンの行が4本でない（' + icons.length + '本）');
		for (const f of files) if (!fs.existsSync(path.join(REPO_ROOT, f))) missing.push(page + ': ' + f + ' が無い');
	}
	check(missing.length === 0, '4ページの og:image とアイコンのファイルが img/ にある', missing);
	check(bases.size === 1 && [...bases][0].startsWith('https://'),
		'4ページの og:url と og:image の住所の頭がすべて同じ', [...bases]);
}

/* --- 版の日付と逆行の検査（18セッション目に追加） ---
   3点一致は「定数と ?v= が揃っているか」しか見ないので、
   uma-skill-deck.js を前日の日付のまま `2026-09-11e` と採番する誤りが素通りした。
   (A) 変更したファイルの版の日付が当日か … 警告のみ。日付をまたぐ作業（23時台に変更して
       0時過ぎに commit）で不当に落とさないため。警告が出たら理由を報告に書く。
   (B) 版が逆行していないか … こちらは失敗させる。 */
const VERSIONED = [
	['js/common.js', commonVer, /COMMON_JS_VERSION = '([^']+)'/],
	['js/uma-skill-deck-core.js', coreVer, /UMA_SKILL_DECK_CORE_JS_VERSION = '([^']+)'/],
	['js/uma-skill-deck.js', deckVer, /UMA_SKILL_DECK_JS_VERSION = '([^']+)'/],
	['js/stitch.js', stitchVer, /STITCH_JS_VERSION = '([^']+)'/],
	['js/skillset-cards.js', skillsetVer, /SKILLSET_CARDS_JS_VERSION = '([^']+)'/],
	['js/skillset-ocr.js', skillsetOcrVer, /SKILLSET_OCR_JS_VERSION = '([^']+)'/],
	['js/theme.js', themeVer, /THEME_JS_VERSION = '([^']+)'/],
	['js/announce.js', announceVer, /ANNOUNCE_JS_VERSION = '([^']+)'/],
	['js/video-frames.js', videoFramesVer, /VIDEO_FRAMES_JS_VERSION = '([^']+)'/],
	['js/pc-capture.js', pcCaptureVer, /PC_CAPTURE_JS_VERSION = '([^']+)'/],
	['js/landscape-panel.js', landscapeVer, /LANDSCAPE_PANEL_JS_VERSION = '([^']+)'/],
	['js/factor-list.js', factorListVer, /FACTOR_LIST_JS_VERSION = '([^']+)'/],
	['js/stitch-share.js', stitchShareVer, /STITCH_SHARE_JS_VERSION = '([^']+)'/],
	['js/deck-alpha-images.js', deckImagesVer, /DECK_ALPHA_IMAGES_JS_VERSION = '([^']+)'/],
	['js/deck-alpha-send.js', deckSendVer, /DECK_ALPHA_SEND_JS_VERSION = '([^']+)'/],
	['js/deck-alpha-send-ui.js', deckSendUiVer, /DECK_ALPHA_SEND_UI_JS_VERSION = '([^']+)'/],
	['js/ocr-pool.js', ocrPoolVer, /OCR_POOL_JS_VERSION = '([^']+)'/],
	['js/season-rows.js', seasonRowsVer, /SEASON_ROWS_JS_VERSION = '([^']+)'/],
	['js/effect-mode.js', effectModeVer, /EFFECT_MODE_JS_VERSION = '([^']+)'/],
	['js/manual-color.js', manualColorVer, /MANUAL_COLOR_JS_VERSION = '([^']+)'/],
	['js/stitch-fit.js', stitchFitVer, /STITCH_FIT_JS_VERSION = '([^']+)'/],
	...PAGE_SHARED.filter((x) => x.exists && x.ver).map((x) => [x.file, x.ver, x.version]),
	['css/tokens.css', cssVer, /--common-css-version:\s*"([^"]+)"/],
	// マスターは JSON の中の masterVersion が版。**中身を変えたのに版を据え置く**と
	// ?v= も動かず、公開側の10分キャッシュに古い本文が残り続ける（71セッション目・段7）。
	['uma-skill-deck-skills.json', masterVer, /"masterVersion"\s*:\s*"([^"]+)"/],
	// data/ の6ファイルも同じ（中身を変えたのに dataVersion を据え置くと、?v= も動かず
	// 公開側の10分キャッシュに古い本文が残る）。71セッション目・段7の続き。
	...dataFiles.map((f) => ['data/' + f, dataVerTable['data/' + f], /"dataVersion"\s*:\s*"([^"]+)"/]),
];
const today = new Date().toLocaleDateString('sv-SE');  // ローカル時刻の YYYY-MM-DD
console.log('     版の日付の検査: 今日は %s', today);
for (const [p, ver, pat] of VERSIONED) {
	const changed = spawnSync('git', ['diff', '--quiet', 'HEAD', '--', p], { cwd: REPO_ROOT }).status !== 0;
	const date = /^(\d{4}-\d{2}-\d{2})/.exec(ver);
	// (A) 変更したファイルだけ、版の日付が当日かを見る
	if (changed) {
		if (date && date[1] === today) console.log(`[OK] ${p} は変更あり。版の日付が当日（${ver}）`);
		else warn(`${p} は変更あるのに版の日付が当日でない`, { 版: ver, 今日: today, 備考: '日付をまたいだ作業なら問題なし。そうでなければ版を振り直す' });
	}
	// (B) HEAD の版より下がっていないか（日付をまたいで前日の連番を進める誤りは (A) で拾う）
	const headSrc = head(p);
	const m = headSrc ? pat.exec(headSrc) : null;
	if (m) check(ver >= m[1], `${p} の版が HEAD から逆行していない`, { HEAD: m[1], 作業ツリー: ver });
}

console.log('\n=== 2. 変更してはいけないファイル ===');
// 21セッション目: js/stitch.js の凍結を解いた（結合画像のファイル名をここに置いたため）。
// 代わりに §1 の3点一致の検査対象へ入れてある。js/common.js は凍結のまま
// （OCR・照合のレイヤーで役割が違ううえ、tests/skillset/ のハーネスが Node の vm で
//  そのまま評価しているので、localStorage に触るコードを持ち込まない）。
for (const p of ['js/common.js']) {
	const r = spawnSync('git', ['diff', '--quiet', 'HEAD', '--', p], { cwd: REPO_ROOT });
	check(r.status === 0, p + ' が未変更');
}

/* 意図して消したセレクタ。ここに書いたものだけ「失われていない」検査を免除する。
   この検査は「事故で消した」を捕まえるためのものなので、意図的な削除は
   免除ではなく記録として1行ずつ残す（なぜ消えたのかを後から追えるようにする）。
   免除したものは実行のたびに [免除] として表示されるので、放置に気付ける。 */
const INTENTIONALLY_REMOVED = {
	// 2026-12-23（T307）: 両ページの旧UI（special は手入力のリスト、exam は結果を本文のカードで出す画面）を消した。
	// 切り替えのボタン・更新終了の注記・旧UIだけの入力欄（#skill-list・#opt-tier-marks）と置き場（#old-…-card／-slot）が無くなった。
	// 保存値 'old' を持つ人は新UIで開く（blocks-307 の T307(2)）。消した commit が HEAD になったので、免除は空に戻した。
	// 2026-12-26（T339）: 誤認識の読み替え辞書を「スクショで追加」の小窓から③の「!」へ移し、小窓の中の置き場 #skillset-guide-dict を消した（おいもさんの決定）
	'special.html': ['skillset-guide-dict'],
	'exam.html': [],
	// 2026-10-25（CODE-NEXT-4）: exam のめろっぷの説明の下の常時の1行（#melop-scenario-note）を外して免除していた。
	// 2026-10-26（駿大祭の受け入れ）: 同じ id で①の「新シナリオへの対応が未完了です。」の1行を出したので、免除は空に戻した。
	// 2026-10-26（公開前の追加）: めろっぷの行を新シナリオに合わせたので、①のその1行（#melop-scenario-note）を消した（依頼の指示）。
	// 消した commit（c453edf）が HEAD になったので、免除は空に戻した。
	// 2026-09-15（43セッション目）: 閉じた丸ボタンの未読を「周りに並べて1周回る丸」から
	// 「右上に赤い丸1つ」へ変えたので #fab-orbit / data-orbit を消した（代わりに #fab-unseen-dot）。
	// commit が進んだので免除は空に戻した（下の 2026-09-11 の申し送りと同じ扱い）。
	// 2026-09-15: exam のヘッダーの見出しから可変の種数 #header-skill-count を消した
	// （見出しは「技能試験で有利な登録済み対象スキル」に。範囲を選べるようになって
	// 見出しの数が利用者の選択で変わるため。いまの種数は #step1-skill-badge と
	// #registry-skill-count が出す）。`ef37313` を push したので免除は空に戻す。
	// 2026-09-15: exam の「対象スキルのカスタム設定（追加・除外）」の一式
	// （#custom-skills-badge・#custom-add-textarea・#custom-add-status・#custom-added-list・
	//   #custom-remove-textarea・#custom-remove-status・#custom-removed-list）と、
	// 説明文の可変の種数 #step1-skill-count-inline を消した。1件ずつ足す／外す仕組みは
	// 「対象スキルの範囲」（既定／広げる／絞る）とシナリオ因子の個別選択に一本化した。
	// commit が進んだので免除は空に戻す（下の 2026-09-11 の申し送りと同じ扱い）。
	// 2026-09-11: 7〜16セッション目ぶんを push したので、ここまでの免除は空に戻した。
	// この検査は git show HEAD: と作業ツリーを比べるので、commit が進めば免除は要らなくなる。
	// 残しておくと「本当の事故でその id が消えた」ときに見逃す口になる。
	// 過去に何を消したかは commit メッセージと HANDOFF に残っている。
	// 例: special の Deck保存パネル（F-27）／旧UIの告知一式（C-16）／
	//     exam の #stitch-drawer・#result-drawer-copy-slot（C-18 追加修正⑤⑦）／
	//     core.js の data-usd-edge ほか（F-28）／
	//     special の #deck-ocr-entry・#deck-ocr-btn（スキルセットOCRの入口を core の編集画面へ移した。
	//     `083ad76`・F-43。commit が進んだので 2026-09-14 のコミット5で免除を消した）。
	// 2026-09-18（54セッション目）: special の Deck連携モードで、Step 1 の <details id="deck-roster"> を
	// ①のタブ（#step-tab-0 / #step-panel-0）に組み替えたので #deck-roster を消した（C-51 の11節①）。
	// 編成パネルの置き場 #deck-roster-panel はそのまま。`f718473` に commit したので免除は空に戻した。
	// 2026-09-18（55セッション目・C-53／C-54）: 親A／親Bセットを帯のタブにしたので「＋ 親Bセットも追加する」
	// （#setb-toggle-btn / #setb-toggle-label）を消した。core.js は、テンプレート一覧のラジオ（value="' + esc(t.templateId) + '"
	// が id の検査に引っかかっていたもの）と data-template-id、編成のタブの data-roster-id が、共有部品の帯のタブ
	// （data-tab-id）に置き換わって消えた。`d3332e8` に commit したので免除は空に戻した。
	// 2026-09-18（58セッション目・C-58）: 分類の印を金銀銅の★から競馬の印（◎○▲）へ変え、形を
	// core.js の tiers.markHtml() が返す SVG 1か所で決めるようにしたので、special.html から
	// data-tier の直書き（照合結果の表で ★ を出していた span）が消えた。印そのものは
	// core.js が同じ data-tier を付けて出すので、画面から無くなったわけではない。
	// 2026-09-18（61セッション目・C-62 の (4)）: 「αテスト」の赤いラベルを押して注記を開く形をやめ、
	// 注記を常時表示に戻したので、開閉のボタン #deck-roster-alpha-btn を消した。注記そのもの
	// （#deck-roster-alpha）は残っていて、hidden を外して常時出している。
	// 2026-09-19（62セッション目・C-63 の (3)）: ①の「?」（説明）を入口ごと削除したので
	// #deck-roster-help-btn と #deck-roster-help が消えた。中身は「選ぶと…得られるスキルが
	// 分かります」という、下の表を見れば分かることの言い換えだった。使い方は「使い方ガイド」にある。
	// （#deck-roster-alpha-btn は `748aa64` に commit したので免除から外した。）
	// **上の3件（data-tier / #deck-roster-help-btn / #deck-roster-help）の免除も空に戻した**
	// （2026-09-21・68セッション目）。data-tier は `2a2cdf3`、「?」の2つは `5a97ef8` に
	// commit 済みで、**どれも HEAD 側に無い**＝この検査（git show HEAD: と作業ツリーの比較）は
	// 免除が無くても落ちない。残すと本当の事故（意図せず id が消えた）を見逃す口になる。
	// 何を消したかの記録は上のコメントと commit に残っている。
	// 2026-09-19（64セッション目・段D）: exam のシナリオ因子を24種の個別選択から
	// **総括チェック1つ**（#scenario-factors-all）へ変えたので、開閉のパネル
	// （#scenario-factors-details）・選んだ件数のバッジ（#scenario-factors-badge）・
	// 「すべて解除」（#scenario-factors-clear）・24件の入れ物（#scenario-factor-list）が消えた。
	// 種数の #scenario-factors-count は新しいチェックの中に残っている。
	// `' + id + '` は、24件を組み立てていた文字列連結（id="' + id + '"）を
	// この検査が id と読んでいたもの（core.js の value="' + esc(...) + '" と同じ引っかかり方）。
	// `64fe133` に commit したので免除は空に戻した。
	// 2026-09-20（65セッション目・C-2c）: ②の B・C を**1行に畳んだ**ので、C-2a で入れた
	// 折りたたみの節（見出しのボタン data-usd-act="scope-toggle" と、中身の入れ物の
	// id="usd-scope-body-<key>"）が消えた。`' + bodyId + '` は、その id を組み立てていた
	// 文字列連結（id="' + bodyId + '"）をこの検査が id と読んでいたもの
	// （段D の `' + id + '` と同じ引っかかり方）。
	// チェックそのもの（data-usd-act="scope-check"）と節の入れ物（data-usd-scope-section）は残っている。
	// `ed0eaf2` に commit したので免除は空に戻した（残すと本当の事故を見逃す口になる）。
	// 2026-09-20（66セッション目・段F-0）: exam の「対象スキルの範囲」の箱の最下段にあった
	// #target-scope-note（「ここで選んだ内容はこのブラウザに保存され、次回も使われます。
	// 変えたあとは、もう一度判定してください。」）を消した。**3択とシナリオ因子の両方に
	// かかる注記**だったが、後半は refreshAfterTargetChange() のトーストが
	// 「結果が出ているときだけ」というより正確な条件で言っており、前半は次に開けば分かる
	// 性質の説明で、常時1行を使う価値が薄いという判断（おいもさん）。
	// `04225b6` に commit したので免除は空に戻した（残すと本当の事故を見逃す口になる）。
	// 2026-09-20（66セッション目・段H）: exam の遺伝子の行の直下にあった αの注記
	// #genes-alpha（「遺伝子の読み取りはαテスト中です。まだ作りかけで、結合画像には
	// 反映されません。」）を消した。α という断りは**結合画像にまだ反映していない**
	// 作りかけの状態を指していたもので、段H で反映したので用が済んだ（おいもさんの決定）。
	// 精度の話は冒頭の「※ OCR・★判定の精度は完全ではありません」が受け持つ。
	// **special の #deck-roster-alpha は別の話**（データの不完全さ）なので残っている。
	// `8c2805b` に commit したので免除は空に戻した（残すと本当の事故を見逃す口になる）。
	// 2026-09-20（66セッション目・段I）: exam の一覧の凡例を**手書きの HTML から
	// renderSkillRegistryList() の組み立てへ**変えたので、遺伝子の印を入れる器だった
	// #registry-legend-gene が消えた。凡例そのものは #registry-legend（新設）に入り、
	// 中身は一覧と同じ材料（SCREEN_MARK と rows）から作られる ―― 手書きだったせいで
	// 'plain' の黒丸が凡例にも印にも無いまま残っていたのが段I で直した症状なので、
	// 「凡例と一覧が一対一」を作りとして保証する形に置き換えた。
	// `f7397af` に commit したので免除は空に戻した（残すと本当の事故を見逃す口になる）。
	// 2026-09-20（67セッション目・段K）: ②の1行から**件数のバッジを外した**ので、
	// core.js の data-usd-scope-badge が消えた。「スキルセット」「シナリオ因子」「遺伝子」を
	// 375px でも1行に並べるための判断で、バッジ2つで 101px あり、字を小さくしても収まらなかった。
	// **種数が見えること自体は失っていない** ―― 「?」の一覧の見出し（「シナリオ因子（24種）」）が
	// 引き続き出している。チェックそのもの（data-usd-act="scope-check"）と
	// 節の入れ物（data-usd-scope-section）は残っている。
	// **exam.html の同じ1行にはバッジが残っている**（#scenario-factors-badge / #genes-badge。
	// 段K では exam を触らないと決めたため）。**special の②には復活していない**
	// ―― 外したままが段K の結論で、exam に残っているのは別の id の別のバッジ。
	// `da32a71` に commit したので免除は空に戻した（残すと本当の事故を見逃す口になる）。
	// 2026-09-21（68セッション目）: ②のパネルの下にあった選択の注記 #deck-selected-note
	// （「✓「◯◯」のN種＋シナリオ因子N種＋遺伝子N種を照合します」）を**丸ごと削除した**
	// （おいもさんの決定）。**この注記に固有の情報が1つも無かった** ―― セット名は直前に
	// 自分で選んだ操作の繰り返し／因子・遺伝子の内訳は②の B・C のチェックがすでに示している／
	// 「N種」は結果の「対象スキル数」カードが出している。
	// **「因子セットを1つ選んでください」（未選択のときの文言）も一緒に消えた** ―― 未選択であることは、
	// ②のタブの件数バッジが出ないこと・OCR のボタンが押せないこと・「②で周回因子セットを選ぶと、
	// 分類の印を付けられるようになります。」（#tier-marks-status）が示す。
	// これで「注記が切り替え直後に画面外へ出る」（D節の68セッション目の項目）も一緒に消えた。
	// `c8fa2d0` に commit したので免除は空に戻した（残すと本当の事故を見逃す口になる）。
	//
	// 2026-09-21（70セッション目・段4）: 選択肢の「続きがある」の合図を、**箱の下端に重なる
	// 半透明の帯**（`data-more-below` ＋ `.usd-opts-wrap::after`）から、**箱の外に出す文字ボタン**
	// （`.usd-opts-more` / `data-usd-el="opts-more"` / `data-more`）へ替えたので `data-more-below` を消した。
	// 重ねている限り「いちばん下の行がかすんで読めない」が高さを変えても消えないため
	// （覗いていた 24px のうち 20px がその帯の下にあった）。
	// `01e9d24` まで push したので免除は空に戻した（残すと本当の事故を見逃す口になる）。
	//
	// 2026-09-23（73セッション目）: 入口の並びを**折り返さず横に送る**形にして1段（30px）に収めたので、
	// **「スキルの追加」の畳む見出し（段11 ⑩）が不要になり、見出しごと消した**
	// ―― `data-usd-act="entry-toggle"` / `data-usd-el="entry-toggle"` / `data-usd-el="entry-body"` と、
	// 入れ物の `.uma-section usd-entry-section` / `.uma-section-body`。**入口の並びは常に見えている。**
	// **免除の登録は要らなかった** ―― この検査が見ているのは **data-* の「属性の名前」**で、
	// `data-usd-el` / `data-usd-act` という名前自体は他の場所で使われ続けているため、
	// 値だけが消えても落ちない。**記録として残すためにここへ書いている。**
	//
	// 2026-09-24（74セッション目・C-77）: `card-event-input.html` から**「新しく起こす」
	// （拡張スキルを新しい独自IDで起こす経路）を丸ごと消した**。スキルの正本と独自ID
	// （`ex-NNNN`）の採番は正本の側が持つことになったので、
	// 入力ページに残すと**二重採番**になる。消したのは
	//   - 採番: `parseSerial` / `formatSerial` / `nextNewId`（`nextSerial` から接頭辞と桁数を読む）と、
	//     出力 B で `nextSerial` を進めていた1行（いまは**読み込んだ値をそのまま引き継ぐ**）
	//   - 操作: `data-act="new-skill"` /  `data-act="new-skill-remove"` の2つの枝と、
	//     `createNewSkill` / `removeNewSkill` / `findSameName`（同名・表記ゆれの確認）
	//   - 置き場: `umaCardEventInput:newSkills`（`loadNewSkills` / `saveNewSkills` /
	//     `reindexNewSkills` / `pruneNewSkills` / `isNewSkill` / `isUsableSkillId`）。
	//     **localStorage に残った控えは消さない**（貼っていない作業を黙って捨てないため）。
	//     起動時に1度だけ知らせ、それを選んでいる行は出力 A が「参照できない id」として外す。
	//   - 画面: 採番の現在地の帯（`#cei-serial` / `.cei-serial` / `.cei-warn-text` / `renderSerialBar`）、
	//     「新規」の印、「起こしたのを取り消す」、探した結果の下の「新しく起こす」ボタン。
	// **免除の登録は要らない** ―― §3 が見るのは `TARGETS`（special / exam / deck / core / deck.js）だけで、
	// `card-event-input.html` は入っていない。**記録として残すためにここへ書いている。**
	// イベントスキルの出力（登録済みスキルを選んで紐づけ、出力 A を作る）はそのまま動く。
	//
	// 2026-09-24（74セッション目・第2回の段1）: **`card-event-input.html` から「スキルのタグ付け」の
	// 画面を丸ごと撤去した**（画面が1つになった）。**タグの正本は外部データの取得・整形の専用フォルダに
	// あるマスターのブックで、説明文から規則で作ると決まっている**（C-75・C-76）ので、ツール側に手で
	// 付ける画面を残すと**正本が2つになる**。消したのは
	//   - 画面: 画面を切り替える帯（`#cei-tab-event` / `#cei-tab-tags` / `.cei-tabs` / `.cei-tab` /
	//     `data-act="tab"` / `data-pane` / `.cei-panel[hidden]`）、タグ付けの一覧（`#cei-tag-q` /
	//     `#cei-tag-only-pending` / `#cei-tag-counts` / `#cei-tag-list`）、**出力 B**（`#cei-ext-version` /
	//     `#cei-ext-copy` / `#cei-tag-clear` / `#cei-ext-info` / `#cei-ext-out` / `#cei-ext-warn`）、
	//     タグ編集欄（`data-tagbox` / `data-tagrow` / `data-tagbadge` / `data-tagsum` /
	//     `data-act="tag"` / `tag-open` / `tag-close` / `tag-universal` / `tag-reset`）
	//   - JS: `copyTags` / `isAllEmpty` / `tagStateOf` / `tagBadgeHtml` / `tagSummary` / `currentTags` /
	//     `ensureTagDraft` / `loadTagDraft` / `saveTagDraft` / `pruneTagDraft` / `tagBoxHtml` /
	//     `tagRowHtml` / `swapTagRows` / `refreshTagRows` / `toggleTagBox` / `setPane` /
	//     `visibleExtSkills` / `renderTagCounts` / `renderTagPane` / `buildExtOutput` / `renderExtOutput`
	//   - CSS: `.cei-tagbox` ほかタグ編集欄一式（ページの `<style>` にコメントで残してある）
	// **`umaCardEventInput:tagDraft` の途中経過は消さない**（`newSkills` と同じ扱い。起動時に1度知らせる）。
	// **`bc5c369` で記録した「`copyTags()` が10軸でタグを作る」申し送りは、撤去によって解消**した
	// （直す対象そのものが無くなった）。
	// **`run-smoke.mjs` の塊「73セッション目 ― card-event-input.html の軸のルールの注記」（7項目）も消した**
	// ―― 見る対象が無くなったため。理由と「失っていない検査」は、その場所にコメントで残してある。
	// **免除の登録は要らない**（§3 の `TARGETS` に入っていないページなので）。
	// 2026-09-27（C-100・カスタムスキルの廃止 commit 3）: データ管理タブの「カスタムスキル：N/50」を消したので、
	// その入れ物の id `data-custom-count` が uma-skill-deck.html と js/uma-skill-deck.js から消えた。
	// commit が進んだので免除は空に戻した（2026-09-27・C-101 のついでの片付け）。
	// 2026-10-03（段7・C-113）: ①の「本育成スキルを除外する」と除外先を選ぶミニウィンドウを廃止し、
	// ②の各セットの「本育成編成」に置き換えたので、除外先の候補が持っていた `data-choice-id`
	// （data-usd-act="exclude-into" のボタン）が core.js から消えた。同じ段で消えた値（data-usd-act の
	// exclude / exclude-into / cancel-scope / pt-enable / undo-auto / save / duplicate / delete と、
	// data-usd-el の pt-settings / pt-help-box / pt-theory / pt-enabled / pt-unknown の一部 / auto-notice /
	// scope-modal / maybe-note / share-note / on-tag）は**属性の名前ではなく値**なので、この検査には当たらない
	// （記録として残す）。commit が進んだら免除は空に戻す。
	// → 段7c の commit のときに空に戻した（HEAD 側にこの値は無い＝免除が無くても落ちない）。
	// 2026-10-03（段7c の L・C-115）: ①のタブの赤い注意書き（「αテスト中の機能です。まだ作りかけで、結果が正しくないことがあります。
	// 確かめながらお使いください。」）を、おいもさんの指示で削除した。同じ段で消えた値（core の data-usd-el の pt-filtering〔「絞り込み中」の印〕と、
	// 表の最下段の凡例 .usd-roster-legend）は、属性の名前ではなく値・class なのでこの検査には当たらない（記録として残す）。
	// commit が進んだら免除は空に戻す。
	// → 段7c の commit（db56879）で HEAD から消えたので、免除は空に戻した（残すと本当の事故を見逃す口になる）。
	// 2026-11-01（T55・C-260 の (b)）: 古いお知らせ（special の layout・alpha・catalog／exam の layout・target）を外したので、その本文と見出しの id が消えた。
	// commit が進んだら免除は空に戻す。
	// → T55 の commit（7ab2763）で HEAD から消えたので、免除は空に戻した。
	// 2026-11-01（T56・C-258 の (2)）: 画像アップロードの画面の直しで、special の「OCR処理を開始する」（#process-btn）と、
	// exam の「＋ 親Bセットも追加する」（#setb-toggle-btn / #setb-toggle-label。タブに置き換えた）を消した。commit が進んだら免除は空に戻す。
	// → T56 の commit（a355c67）で HEAD から消えたので、免除は空に戻した。
	// 2026-11-03（T92・123・124）: 旧 UmaSkill Deck を実質停止にしたので、special の③の取り込みの案内の箱（#deck-handoff-*）・
	// FAB の旧 Deck の項目とバッジ（#deck-drawer-trigger・#fab-dot-deck。項目は #fab-item-deck に替えた）・中で開く引き出し（#deck-drawer 一式）を消した。
	// commit が進んだら免除は空に戻す。
	// → T92 の commit（555d950）で HEAD から消えたので、免除は空に戻した。
	// 2026-11-05（T104・224）: exam の旧 UmaSkill Deck の案内の箱（#deck-handoff-*）・FAB の項目とバッジ（#deck-drawer-trigger・#fab-dot-deck。項目は #fab-item-deck に替えた）・
	// 中で開く引き出し（#deck-drawer 一式）を消した。commit の前の検査の間だけ免除を置き、commit で HEAD から消えたので免除は空に戻した。
	// 2026-11-05（T106）: special の入口のボタン（#video-import-btn。「静止画｜動画」の #upload-mode に替えた）・動画の小窓（#video-sheet・#video-sheet-h）・
	// 読み取り後の知らせ（#video-summary）・③の「画像を更新」（data-video-refresh）を、おいもさんの指摘 (3)(4)(8)(9) で消した。commit の前の検査の間だけ免除を置き、commit で HEAD から消えたので免除は空に戻した。
	// 2026-11-08（T123・C-324 の決定 404・407）: OCR と結合の進み具合のゲージ（special・exam の #progress-wrap・#progress-label・#progress-pct・#progress-bar と
	// #stitch-progress-wrap・#stitch-progress-label・#stitch-progress-pct・#stitch-progress-bar）を消した（進み具合は押したボタンの中に出す）。
	// commit の前の検査の間だけ免除を置き、commit で HEAD から消えたので免除は空に戻した。
	// 同じ commit の前の検査では、§4 が special の bg-green-50・border-green-200（動画の進み具合〔renderVideoProgress〕が JS で付ける）を「消した class」として挙げた。
	// 静的な印から消えただけで、Tailwind（ブラウザで生成）が見た目を作ることを確かめた（地 green-50・枠 green-200）。§2 の index.html（決定 436 の文言の直し）も commit で消える。
	// 2026-11-23（T212-H2。デザインの見直し 違いの一覧 25・デ78・デ83・デ84）: 結合画像の引き出しの右下の丸いボタン（#stitch-drawer-fab）を、
	// special・exam の両方で消した（各セットの箱の「PNGをダウンロード」の左の「結合画像の設定」〔.stitch-set-btn〕に替えた）。commit が進んだら免除は空に戻す。
	// → T212-H2 の commit（4a607f6）で HEAD から消えたので、免除は空に戻した。
	// 2026-11-08（T130）: 2列の模式図の左の上段（data-stitch-wire-top2）を消した（編成は3列目〔data-stitch-wire-col3〕へ移した）。免除は置かず、commit で HEAD から消える。
	};

/* §3・§4 は説明文（コメント）を除いた中身で数える（T281）。説明文の中にしか無い目印（例: exam.html の data-hdr-short）を数えると、
   説明文を消しただけで「失われた」になるため。除くのは tests/refactor/strip-cli.mjs（構文を読んで、文字列の中の // などは残す）。 */
const live = (() => {
	const input = {};
	for (const p of [...TARGETS, ...PAGE_SHARED.filter((x) => x.exists).map((x) => x.file)]) { input['HEAD:' + p] = head(p); input[p] = read(p); }
	const r = spawnSync(process.execPath, ['--expose-internals', '--no-warnings', path.join(REPO_ROOT, 'tests/refactor/strip-cli.mjs')],
		{ cwd: REPO_ROOT, input: JSON.stringify(input), encoding: 'utf8', maxBuffer: 1 << 28 });
	let out = null;
	try { out = r.status === 0 ? JSON.parse(r.stdout) : null; } catch (e) { out = null; }
	check(!!out, '§3・§4 のために、製品のファイルから説明文を除けた', out ? undefined : (r.stderr || '').slice(-400));
	return out || input;
})();
const liveShared = (p) => sharedOf(p).map((f) => live[f]).join('\n');

console.log('\n=== 3. セレクタ資産（id / data-*）の保全 ===');
for (const p of TARGETS) {
	const lost = lostSelectors(live['HEAD:' + p], live[p], liveShared(p));
	const allow = new Set(INTENTIONALLY_REMOVED[p] || []);
	// 免除リストは id と data-* の両方に効かせる。JSが生成するマークアップでは、
	// 部品ごと作り替えたときに id ではなく data-* が消えることのほうが多いため。
	const gone = [...lost.ids, ...lost.datas];
	if (lost.moved.length > 0) console.log('     [移動] ' + p + ' から ' + sharedOf(p).join('・') + ' へ移った目印(' + lost.moved.length + '): ' + lost.moved.join(' '));
	const excused = gone.filter((x) => allow.has(x));
	const lostId = gone.filter((x) => !allow.has(x) && !x.startsWith('data-'));
	const lostData = gone.filter((x) => !allow.has(x) && x.startsWith('data-'));
	if (excused.length > 0) console.log('     [免除] ' + p + ' の意図的に消したセレクタ(' + excused.length + '): ' + excused.join(' '));
	check(lostId.length === 0, p + ' の id が1つも失われていない', lostId);
	check(lostData.length === 0, p + ' の data-* が1つも失われていない', lostData);
}

console.log('\n=== 4. 消したclassがJSに掴まれていないか ===');
// classList/className は「JSが既に参照を持つ要素」にしか作用しないので同ページ内のみ危険。
// querySelector 系は文書全体を探すのでファイル横断で危険。
const SIBLINGS = {
	'special.html': ['special.html', 'js/common.js', 'js/uma-skill-deck-core.js', 'js/stitch.js', 'js/announce.js', 'js/video-frames.js', 'js/pc-capture.js', 'js/landscape-panel.js', 'js/factor-list.js', 'js/stitch-share.js', 'js/deck-alpha-images.js', 'js/deck-alpha-send-ui.js', 'js/ocr-pool.js', 'js/season-rows.js', 'js/effect-mode.js', 'js/manual-color.js', 'js/stitch-fit.js'],
	'exam.html': ['exam.html', 'js/common.js', 'js/stitch.js', 'js/announce.js', 'js/video-frames.js', 'js/pc-capture.js', 'js/landscape-panel.js', 'js/factor-list.js', 'js/stitch-share.js', 'js/deck-alpha-images.js', 'js/deck-alpha-send-ui.js', 'js/ocr-pool.js', 'js/season-rows.js', 'js/effect-mode.js', 'js/stitch-fit.js'],
	'uma-skill-deck.html': ['uma-skill-deck.html', 'js/uma-skill-deck.js', 'js/uma-skill-deck-core.js'],
	'js/uma-skill-deck-core.js': ['js/uma-skill-deck-core.js'],
	'js/uma-skill-deck.js': ['js/uma-skill-deck.js'],
};
const queryAll = grabQuery(ALL_JS.map(read));
for (const [p, sources] of Object.entries(SIBLINGS)) {
	// 共通ファイルへ移った class は、消えたと数えない
	const before = classes(live['HEAD:' + p]), after = new Set([...classes(live[p]), ...classes(liveShared(p))]);
	const removed = [...before].filter((c) => !after.has(c));
	const local = grabLocal([...sources, ...sharedOf(p)].map(read));
	check(removed.filter((c) => local.has(c)).length === 0,
		p + ': 消したclassを同ページのJSが付け外ししていない', removed.filter((c) => local.has(c)));
	check(removed.filter((c) => queryAll.has(c)).length === 0,
		p + ': 消したclassが文書全体検索のセレクタに使われていない', removed.filter((c) => queryAll.has(c)));
	if (removed.length) console.log('     [参考] %s で消えたclass(%d): %s', p, removed.length, removed.sort().join(' '));
}

console.log('\n=== 5. JS構文チェック ===');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'umacheck-'));
// card-event-input.html は 63セッション目（段2）に足した。作業用ページだが中身は素の JS で、
// 画面が2つになってスクリプトが伸びたので、他のページと同じく構文だけは見る
// （C-50 のときは ALL_JS には入れたが、この一覧に入れ忘れていた）。
for (const p of ['special.html', 'exam.html', 'uma-skill-deck.html', 'css/styleguide.html', 'card-event-input.html']) {
	const blocks = [...read(p).matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
	console.log('     %s: <script>ブロック %d件', p, blocks.length);
	blocks.forEach((b, i) => {
		const fn = path.join(tmp, `${p.replace(/[\/.]/g, '_')}_${i}.js`);
		fs.writeFileSync(fn, b, 'utf8');
		const r = spawnSync(process.execPath, ['--check', fn], { encoding: 'utf8' });
		check(r.status === 0, `${p} の<script>#${i} が構文エラーなし`, (r.stderr || '').slice(0, 160));
	});
}
for (const p of ['js/uma-skill-deck-core.js', 'js/uma-skill-deck.js', 'js/common.js', 'js/stitch.js', 'js/skillset-cards.js', 'js/skillset-ocr.js', 'js/theme.js', 'js/announce.js', 'js/video-frames.js', 'js/pc-capture.js', 'js/landscape-panel.js', 'js/factor-list.js', 'js/stitch-share.js', 'js/deck-alpha-images.js', 'js/deck-alpha-send-ui.js', 'js/ocr-pool.js', 'js/season-rows.js', 'js/effect-mode.js', 'js/manual-color.js', 'js/stitch-fit.js', ...PAGE_SHARED.filter((x) => x.exists).map((x) => x.file)]) {
	const r = spawnSync(process.execPath, ['--check', path.join(REPO_ROOT, p)], { encoding: 'utf8' });
	check(r.status === 0, p + ' が構文エラーなし', (r.stderr || '').slice(0, 160));
}
fs.rmSync(tmp, { recursive: true, force: true });

/* ------------------------------------------------------------
 * 5-2. special と exam で同じであるべき文言（59セッション目・段1）
 *
 * 結合の注記は、それまで special が「1人分が1枚だけならエラー」、exam が「枚数が多いほど
 * 時間がかかる」と、互いに相手の注意が抜けていた。両方に両方を書いて揃えたので、
 * **片方だけ直すと落ちる**ようにしておく（見た目の検査ではないのでここで見る）。
 * ------------------------------------------------------------ */
{
	// special の③の注記は従来の文面（両方の注意を書く）。exam の②の注記は、C-139（微調整1・C(8)）でおいもさんの指示により
	// 「※親Aセット・親Bセットそれぞれで、親・祖1・祖2を個別にまとめてSNS投稿用に出力します。」に短縮した。
	// → 以前の「special と exam で同じ文面」の検査は外し、special が従来のまま・exam が決めた文面であることを見る
	const noteOf = (p, head) => {
		// T188: 本育成結果のタブで隠すため、注記に id="stitch-set-note" を付けた（id は有っても無くてもよい）
		const m = new RegExp('<p (?:id="[^"]*" )?class="mt-1\\.5 text-\\[11px\\] text-slate-400 text-center">(' + head + '[^<]*)</p>').exec(read(p));
		return m ? m[1] : null;
	};
	// → T57（C-258 の T56 への回答 3）: special と exam を同じ短い文面にした。両方がその文面であることを見る
	const NOTE = '※親Aセット・親Bセットそれぞれで1枚にまとめて結合画像を生成します。';
	const sp = noteOf('special.html', '※親Aセット・親Bセット');
	const ex = noteOf('exam.html', '※親Aセット・親Bセット');
	check(sp === NOTE, 'special の結合の注記は、決めた短い文面（T57）', sp);
	check(ex === NOTE, 'exam の結合の注記は、決めた短い文面（T57）', ex);
}

console.log('\n=== 6. 共通CSSの !important（詳細度で解決する方針） ===');
const impLines = (src) => src.split('\n').filter((l) => /[a-z-]+\s*:[^;{}]*!important/.test(l)).map((l) => l.trim());
const imp = impLines(css);
imp.forEach((l) => console.log('       ' + l));
check(imp.length <= 1, 'common.css の !important は prefers-reduced-motion の1件のみ', imp.length);
check(impLines(read('css/tokens.css')).length === 0, 'tokens.css に !important が無い');
// shell.css は display:flex を持つ箱を hidden 属性で確実に消すための [hidden] と、
// prefers-reduced-motion の中（transition / animation / transition-delay を止める）だけに限る（F-13）。
{
	const lines = read('css/shell.css').split('\n');
	let inReduce = false, depth = 0;
	const stray = [];
	for (const raw of lines) {
		const l = raw.trim();
		if (/^@media\s*\(prefers-reduced-motion/.test(l)) { inReduce = true; depth = 0; }
		if (inReduce) { depth += (l.match(/\{/g) || []).length - (l.match(/\}/g) || []).length; }
		if (/[a-z-]+\s*:[^;{}]*!important/.test(l) && !/\[hidden\]/.test(l) && !inReduce) stray.push(l);
		if (inReduce && depth <= 0 && /\}/.test(l)) inReduce = false;
	}
	check(stray.length === 0, 'shell.css の !important は [hidden] と prefers-reduced-motion の中に限る', stray);
}

console.log('\n=== 7. 個人情報の混入（公開リポジトリ） ===');
// このリポジトリは公開で、GitHub Pages で配信している。22セッション目に全履歴を人手で監査して
// 混入0件を確認したが、人手では毎回はできないので機械化した。**ここが落ちたら push しない。**
// 実体は tests/privacy/check-privacy.mjs（npm run check:privacy で単体でも回せる）。
{
	const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'tests/privacy/check-privacy.mjs')], {
		cwd: REPO_ROOT, encoding: 'utf8',
	});
	// 走査の明細は、落ちたときだけ全部出す（通るときは要約の行だけで足りる）
	const out = (r.stdout || '').trimEnd();
	if (r.status === 0) out.split('\n').filter((l) => /^(\s{5}|\[OK\])/.test(l)).forEach((l) => console.log(l));
	else console.log(out);
	if (r.stderr) console.log(r.stderr.trimEnd());
	check(r.status === 0, '追跡中のファイルに個人情報の混入が無い');
}

console.log('\n=== 8. 恒久ルールの2か所の一致 ===');
// 恒久ルールは同じ全文が2か所にある（リポジトリ直下の CLAUDE.md と同期フォルダの CLAUDE-RULES.md）。
// 弱点は「2か所にあること」ではなく「コピーし忘れても誰も気づかないこと」なので、気づける形にした。
// 実体は tests/rules/check-rules-sync.mjs（npm run check:rules で単体でも回せる）。
// 警告どまりにするもの（改行コードだけの違い・同期フォルダが見えない・パス未設定）は
// あちら側で判断し、ここでは終了コードだけを見る。警告の行はそのまま出す。
{
	const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'tests/rules/check-rules-sync.mjs')], {
		cwd: REPO_ROOT, encoding: 'utf8',
	});
	const out = (r.stdout || '').trimEnd();
	for (const l of out.split('\n')) {
		if (/^=== /.test(l) || l === '') continue;
		if (l.startsWith('[警告] ')) warn(l.slice('[警告] '.length));
		else console.log(l);
	}
	if (r.stderr) console.log(r.stderr.trimEnd());
	// 終了コードは3値（0=一致を確認した / 1=落とす / 2=確かめられなかった）。
	// 2 のときに [OK] 一致 と出すと嘘になるので、言い方を分ける。
	if (r.status === 2) console.log('[--] 一致は確認できていない（上の警告のとおり。検査は落とさない）');
	else check(r.status === 0, 'CLAUDE.md と CLAUDE-RULES.md が同じ内容');
}

console.log('\n=== 9. push の関門が効いているか ===');
// .githooks/pre-push が push のたびにルール11の条件を確かめる。ただし core.hooksPath は
// ローカル設定なので、clone し直すと黙って外れる（＝関門が消えても誰も気づかない）。
// ここで毎回見ることで、外れていれば検査のたびに分かる。設定は npm install が行う。
{
	const r = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: REPO_ROOT, encoding: 'utf8' });
	const hooksPath = (r.stdout || '').trim();
	check(hooksPath === '.githooks',
		'core.hooksPath が .githooks を指している（外れていたら npm install で直る）',
		hooksPath || '(未設定)');
	const hook = path.join(REPO_ROOT, '.githooks', 'pre-push');
	const exists = fs.existsSync(hook);
	check(exists, '.githooks/pre-push がある');
	if (exists) {
		const src = fs.readFileSync(hook, 'utf8');
		// 中身の検査はしない（フックの書き方は変わりうる）。空でないことと、
		// 関門の本体である test:verify を呼んでいることだけ見る。
		check(src.includes('test:verify'), '.githooks/pre-push が test:verify を呼んでいる');
	}
}

console.log('\n=== 10. 収録データ（data/）の形 ===');
// data/ の7ファイル（拡張スキル・育成ウマ娘・サポートカード・イベントスキル・シナリオ因子・遺伝子・
// レースの距離の一覧＝2026-09-26・C-97 で追加）は
// おいもさんが用意し、手でも書き足す。中の id は保存済みの比較シートが指す鍵なので、
// 形の崩れがそのまま利用者のデータの崩れになる。件数が多くて目では見切れないので機械で見る。
// 実体は tests/catalog/check-catalog.mjs（npm run check:catalog で単体でも回せる）。
{
	const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'tests/catalog/check-catalog.mjs')], {
		cwd: REPO_ROOT, encoding: 'utf8',
	});
	const out = (r.stdout || '').trimEnd();
	for (const l of out.split('\n')) {
		if (/^=== /.test(l) || l === '') continue;
		if (l.startsWith('[警告] ')) warn(l.slice('[警告] '.length));
		else if (/^\[NG\]/.test(l)) console.log(l);
		else if (/^\s{5}/.test(l)) console.log(l);
	}
	if (r.stderr) console.log(r.stderr.trimEnd());
	// 件数は data/ の実ファイルから（§1 と同じ数え方。数を書き写すと、ファイルを足したときに古くなる）
	check(r.status === 0, 'data/ の' + dataFiles.length + 'ファイルが決めた形どおり');
}

console.log('\n=== 11. test:select の番号 ===');
{
	const r = await blockNumbers;
	console.log(r.out);
	check(r.ok, 'test:select が出す塊の番号が run-smoke.mjs の番号と一致する');
}

console.log('\n=== 12. 両ページの同じ関数 ===');
{
	const { same, sameError } = await watching;
	check(!!same && same.length === 0, 'special.html・exam.html・js/ocr-page-shared.js に、同じ中身の関数が2か所以上に無い', sameError || (same.length ? same.length + '組' : undefined));
	for (const g of (same || []).slice(0, 20)) {
		const at = (l) => l.map((f) => f.file + ':' + f.line + ' ' + f.name).join(' ／ ');
		const shared = g.filter((f) => f.shared), pages = g.filter((f) => !f.shared);
		console.log('     ' + at(g) + '（' + g[0].lines + '行）');
		console.log('       直し方: ' + (shared.length ? at(pages) + ' を消し、共通のファイルの ' + shared[0].name + ' を使う' : 'js/ocr-page-shared.js に1つだけ書いて両ページから消し、共通のファイルの版と ?v= を上げる'));
	}
	if (same && same.length > 20) console.log('     ほか ' + (same.length - 20) + '組');
}

console.log('\n=== 13. 説明文の中の作業の経緯 ===');
{
	const { marks, marksError } = await watching;
	if (marksError) warn('説明文の中の作業の経緯を確かめられなかった', marksError);
	else if (!marks.length) console.log('[OK] 製品のファイルの説明文に、管理番号・決定の番号・日付が増えていない');
	else {
		warn('製品のファイルの説明文に、管理番号・決定の番号・日付が増えた（' + marks.map((m) => m.mark + ' +' + m.added).join('・') + '）');
		const places = new Map(marks.flatMap((m) => m.places.map((p) => [p.file + ':' + p.line, p.text])));
		[...places].slice(0, 20).forEach(([at, text]) => console.log('     ' + at + '  ' + (text.length > 100 ? text.slice(0, 100) + '…' : text)));
		if (places.size > 20) console.log('     ほか ' + (places.size - 20) + '行');
		console.log('       直し方: いつ・どの作業で決めたかは消し（commit と記録に残る）、知らずに直すと壊れる理由だけを書く');
	}
}

console.log('\n=== 14. 更新履歴の書き忘れ ===');
{
	const r = await updateLog;
	console.log(r.out.split('\n').filter((l) => !l.startsWith('=== ')).join('\n'));
	check(r.ok, '製品を変えた作業には、更新履歴の行（js/update-log.js）か、載せない理由がある');
}

console.log('\n=== 15. 外の部品（third_party/）と、ページの守りの設定 ===');
// 部品は配布元のままの中身で持つ（1バイトでも変わると OCR の結果や見た目が変わりうる）。ページは部品を外から読まない。
{
	const DIR = 'third_party';
	const walk = (d) => fs.readdirSync(path.join(REPO_ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
	const sums = new Map(read(DIR + '/SHA256SUMS').split(/\r?\n/).filter(Boolean).map((l) => [DIR + '/' + l.slice(66), l.slice(0, 64)]));
	const parts = walk(DIR).filter((f) => !/\/(README\.md|SHA256SUMS)$|LICENSE\.txt$/.test(f));
	const bad = parts.filter((f) => sums.get(f) !== crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO_ROOT, f))).digest('hex'));
	check(parts.length > 0 && bad.length === 0 && [...sums.keys()].every((f) => parts.includes(f)), '部品 ' + parts.length + 'ファイルの中身が SHA256SUMS のとおり', bad.length ? bad : undefined);
	const eol = spawnSync('git', ['check-attr', 'text', '--', parts[0]], { cwd: REPO_ROOT, encoding: 'utf8' }).stdout || '';
	check(/: unset\s*$/.test(eol), '部品の改行を Git が変えない（.gitattributes の -text）');
	for (const p of ['special.html', 'exam.html', 'uma-skill-deck.html']) {
		const s = read(p), meta = s.search(/<meta http-equiv="Content-Security-Policy"/), first = s.search(/<(script|style|link)\b/);
		check(meta > 0 && meta < first, p + ' の守りの設定（CSP）が、最初の読み込みより前にある');
		const outside = [...s.matchAll(/<(?:script|link|img|iframe|source)\b[^>]*?\b(?:src|href)="((?:https?:)?\/\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('https://oimo3841.github.io/'));
		check(outside.length === 0, p + ' が外から部品を読まない', outside.length ? outside : undefined);
		const lost = [...s.matchAll(/\b(?:src|href)="(third_party\/[^"?]+)"/g)].map((m) => m[1]).filter((f) => !sums.has(f));
		check(lost.length === 0, p + ' が読む部品が third_party/ にある', lost.length ? lost : undefined);
	}
	const made = [...sums.keys()].length && ['workerPath', 'corePath', 'langPath'].every((k) => read('js/ocr-page-shared.js').includes(k + ':'));
	const bare = ['special.html', 'exam.html', 'js/ocr-pool.js'].filter((f) => /createWorker\(\s*\)/.test(read(f)));
	check(made && bare.length === 0, 'OCR のエンジンを作る所は、どれも自分のサイトの読み先（ocrEngineOptions）を渡す', bare.length ? bare : undefined);
}

if (warnings.length > 0) {
	console.log('\n=== 警告（検査は落とさないが、放置しないこと。' + warnings.length + '件） ===');
	warnings.forEach((w) => console.log('  ・' + w));
}
console.log('\n=== 16. 新しい PC版の衣装の略称（data/deck-alpha/uma-abbrev-pc.json） ===');
{
	const ab = JSON.parse(read('data/deck-alpha/uma-abbrev-pc.json')).entries;
	const ids = new Set(ab.map((e) => e.id));
	const lack = JSON.parse(read('data/training-umamusume.json')).entries.filter((u) => !ids.has(u.id)).map((u) => u.id);
	check(lack.length === 0, '全衣装に略称がある', lack.length ? lack : undefined);
	const long = ab.filter((e) => Array.from(e.abbr).length > 6).map((e) => e.abbr);
	check(long.length === 0, '略称は6文字以内', long.length ? long : undefined);
	const dup = ab.map((e) => e.abbr).filter((a, i, all) => all.indexOf(a) !== i);
	check(dup.length === 0, '別の衣装と同じ略称が無い', dup.length ? dup : undefined);
}

console.log('\n=== 17. CSP と入口のインラインの script の一致 ===');
{
	// 入口の script の中の ?v= を変えて sha256 を計算し直し忘れると、ブラウザがその script を止める（画面が出なくなる）。
	// ブラウザは改行を LF にそろえてから計算するので、ここでもそろえる
	const pages = spawnSync('git', ['ls-files', '*.html'], { cwd: REPO_ROOT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
	let seen = 0, scripts = 0;
	const bad = [];
	for (const p of pages) {
		const html = read(p).replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
		const meta = /<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="([^"]*)"/i.exec(html);
		if (!meta) continue;
		seen++;
		const dirs = Object.fromEntries(meta[1].split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v]));
		const src = dirs['script-src-elem'] || dirs['script-src'] || dirs['default-src'];
		if (!src) continue;
		// 'unsafe-inline' は、sha256 や nonce が1つでもあると効かない
		if (src.includes("'unsafe-inline'") && !src.some((x) => /^'(sha\d+|nonce)-/.test(x))) continue;
		for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
			if (/\ssrc\s*=/i.test(m[1])) continue;
			const type = (/\stype\s*=\s*["']?([^"'\s>]+)/i.exec(m[1]) || [])[1];
			if (type && !/^(module|(text|application)\/(java|ecma)script)$/i.test(type)) continue;
			scripts++;
			const h = "'sha256-" + crypto.createHash('sha256').update(m[2], 'utf8').digest('base64') + "'";
			if (!src.includes(h)) bad.push(p + ' ' + h);
		}
	}
	check(bad.length === 0, 'CSP のあるページの、インラインの script の sha256 が CSP の値にある（' + seen + 'ページ・' + scripts + '件）', bad.length ? bad : undefined);
}

console.log('\n' + (ok ? '=== 総合: OK ===' : '=== 総合: NG（上の[NG]を確認） ==='));
process.exit(ok ? 0 : 1);
