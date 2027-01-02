// テスト用の代表データ。
//
// UmaSkill Deck は保存データが無いと画面がほぼ空になり、比較シートやテンプレート編集を
// 確認できない。実際のマスタースキルから先頭12件を借りて、テンプレート2件・比較シート1件・
// 候補3人（うち1人は無効）・★入力済みという「一通り埋まった状態」を作る。
//
// UmaStar OCR 側は、OCRを通さずに結果表だけを描画したいので、
// 合成した「OCRの行」を matchAllSkillsWithStars() に渡して結果オブジェクトを作る。
// 照合ロジック自体は本物を通るため、表示だけを作った張りぼてにはならない。
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './serve.mjs';
import { installReadyProbe, waitPageReady } from './page-ready.mjs';

const master = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'uma-skill-deck-skills.json'), 'utf8'));

/** 代表スキル12件（テンプレート・比較シート・OCR照合リストで共通に使う） */
export const PICK = master.skills.slice(0, 12).map((s) => ({ id: s.id, name: s.name }));

export const TEMPLATE_ID = 'tpl_demo01';
export const RECORD_ID = 'rec_demo01';

/** 共通CSSが名乗っている版数（tokens.css / common.css / shell.css で1つ。テスト側に版数を直書きしないため） */
export const COMMON_CSS_VERSION =
	/--common-css-version:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(REPO_ROOT, 'css/tokens.css'), 'utf8'))[1];

function buildCells() {
	const cells = {};
	PICK.forEach((s, i) => {
		cells[s.id] = {};
		if (i % 3 !== 2) cells[s.id].c_a = (i % 3) + 1;
		if (i % 2 === 0) cells[s.id].c_b = 1;
	});
	return cells;
}

/**
 * OCRが書いた原本値。現在値（cells）とのズレが「手動修正済み」の判定になる。
 *
 * 候補 c_a だけをOCRに通した想定にする。applyStarAssignments は列の全スキルへ
 * 書き込むので、0も含めて全行に原本値が入る。そのうえで2行だけ食い違わせる:
 *   - PICK[1]: 原本1 → 現在2（手で上げた）
 *   - PICK[2]: 原本2 → 現在0（手で0に落とした。値が0でも枠は付く）
 * c_b / c_c は原本値を持たない＝OCR未実施の列で、枠は1つも付かない。
 */
function buildOcrCells() {
	const ocr = {};
	PICK.forEach((s, i) => {
		ocr[s.id] = { c_a: (i % 3 !== 2) ? (i % 3) + 1 : 0 };
	});
	ocr[PICK[1].id].c_a = 1;
	ocr[PICK[2].id].c_a = 2;
	return ocr;
}

/** 上の仕込みで枠が付くはずのセル（テスト側から参照する） */
export const EDITED_CELLS = [
	{ skillId: PICK[1].id, candidateId: 'c_a' },
	{ skillId: PICK[2].id, candidateId: 'c_a' },
];

/** localStorage の umaSkillDeck:userData に入れる中身 */
export const USER_DATA = {
	schemaVersion: 2,
	templates: [
		{ templateId: TEMPLATE_ID, name: '中距離・差し 想定', skillIds: PICK.map((s) => s.id), createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-08T00:00:00.000Z' },
		{ templateId: 'tpl_demo02', name: 'ダート短距離 想定', skillIds: PICK.slice(0, 5).map((s) => s.id), createdAt: '2026-09-02T00:00:00.000Z', updatedAt: '2026-09-05T00:00:00.000Z' },
	],
	records: [
		{
			recordId: RECORD_ID, name: '中距離・差し 想定 候補比較', sourceTemplateId: TEMPLATE_ID,
			skillIds: PICK.map((s) => s.id),
			candidates: [
				{ candidateId: 'c_a', label: '親A', enabled: true },
				{ candidateId: 'c_b', label: '親B', enabled: true },
				{ candidateId: 'c_c', label: '祖A1', enabled: false },
			],
			cells: buildCells(),
			ocrCells: buildOcrCells(),
			createdAt: '2026-09-08T00:00:00.000Z', updatedAt: '2026-09-09T00:00:00.000Z',
		},
	],
	customSkills: [],
};

/* お知らせの履歴（2026-10-25）: 新シナリオの知らせ（SCENARIO_PENDING.on）が履歴の先頭にある間は、起動すると新シナリオの知らせが最初に出る。
 * 「新シナリオの知らせが外れた（on が false の）あとの状態」で古いお知らせの検査を保つため、openPage に announce.js の on を false に差し替える口を持たせた。
 * setScenarioPendingOff(true) の間に開くページだけが対象（塊の前後で true／false に戻す）。 */
let scenarioPendingOff = false;
export function setScenarioPendingOff(v) { scenarioPendingOff = !!v; }
/** page か context に、announce.js の SCENARIO_PENDING.on を false にして返す route を足す（読み込みの前に呼ぶ） */
export async function routeScenarioPendingOff(target) {
	const strip = videoNoticeOff;
	await target.route('**/js/announce.js*', async (route) => {
		const res = await route.fetch();
		const body = announceBody((await res.text()).replace('on: true,', 'on: false,'), strip);
		await route.fulfill({ response: res, body });
	});
}
/* T182（2026-11-12）: 動画で取り込みのお知らせ（NOTICE_LIST の先頭の video の行・両ツール）を足した。お知らせの仕組みを見る塊（日付を固定する
 * withNoticeClock の間）は、それより前に書かれていて、履歴の件数・並び・最新の1件を直書きしている。そこで、日付を固定している間は、
 * announce.js から video の行だけを外した「足す前」の状態で開く（仕組み・ほかのお知らせはそのまま）。video そのものは blocks-176 が、
 * withNoticeClock(t, fn, { video: true }) で実データのまま見る。T359: あとから足した fsel の行も同じに外す（{ fsel: true } なら実データのまま。見るのは blocks-359）。外すかどうかは route を足すときの値で決める（あとで値が戻っても、その page／context は外したまま）。 */
let videoNoticeOff = '';   // 外す種類（'fsel|video'・'fsel'）。空なら外さない
/** いま video・fsel のお知らせを外して開くか */
export function currentVideoNoticeOff() { return !!videoNoticeOff; }
/** announce.js の本文から、NOTICE_LIST の kinds の行（1種類1行）を外す */
export function stripVideoNotice(body, kinds = 'sheet|newui|fsel|video') { return body.replace(new RegExp("^[ \\t]*\\{ kind: '(?:" + kinds + ")',[^\\n]*\\n", 'gm'), ''); }
function announceBody(body, strip) { return strip ? stripVideoNotice(body, strip) : body; }
/** page か context に、announce.js から video のお知らせの行を外して返す route を足す（読み込みの前に呼ぶ） */
export async function routeVideoNoticeOff(target) {
	const strip = videoNoticeOff || 'sheet|newui|fsel|video';
	await target.route('**/js/announce.js*', async (route) => {
		const res = await route.fetch();
		await route.fulfill({ response: res, body: stripVideoNotice(await res.text(), strip) });
	});
}
/* 2026-10-26（新シナリオの仕上げ）: 実データの on を false にした（知らせを外した）。知らせの仕組みそのもの（文面・履歴・開き方・見た目）を見る
 * 塊（blocks-51「履歴」）は、逆向きに on を true にした合成の状態で見る。setScenarioPendingOn(true) の間に開くページだけが対象。 */
let scenarioPendingOn = false;
export function setScenarioPendingOn(v) { scenarioPendingOn = !!v; }
/* 2026-10-31（C-260 の (a)）: お知らせは「お知らせの日から30日目まで」だけ自動で開く。お知らせの塊は、日付を固定して開く
 * （Playwright の clock.setFixedTime。Date だけを固定し、タイマーは普通に進む）。固定するのはお知らせの塊だけ（ほかの塊は今日の日付のまま）。
 * NOTICE_FIXED_TIME は、今のお知らせ（NOTICE_LIST の 2026/10/11〜2026/11/01）がどれも自動で出る範囲に入る日。日付の規則そのものは blocks-51 の 履歴(9)〜(11) と blocks-85 が見る。
 * 2026-11-01（T55・C-260 の (b)(c)）: 古いお知らせ（09/11〜09/27）を外し、(c)（2026/11/01・special だけ）を足したので、2026-10-11 から 2026-11-01 に選び直した
 * （(c) が0日目・新シナリオ 10/24 が8日目・2nd Edition 10/11 が21日目。どれも過去の日付で、30日以内）。 */
export const NOTICE_FIXED_TIME = '2026-11-01T12:00:00+09:00';
let noticeClock = null;
/** 以後 openPage で開くページの日付を固定する（null で戻す） */
export function setNoticeClock(t) { noticeClock = t || null; }
/** いま固定している日付（無ければ null） */
export function currentNoticeClock() { return noticeClock; }
/** 日付を固定して fn を回す（終われば戻す）。T182: その間は video のお知らせを外して開く（o.video が true なら外さない＝実データ） */
export async function withNoticeClock(t, fn, o = {}) {
	const prev = noticeClock, prevVideo = videoNoticeOff;
	setNoticeClock(t);
	videoNoticeOff = o.fsel ? 'sheet|newui' : o.video ? 'sheet|newui|fsel' : 'sheet|newui|fsel|video';
	try { return await fn(); } finally { setNoticeClock(prev); videoNoticeOff = prevVideo; }
}
/** page か context に、announce.js の SCENARIO_PENDING.on を true にして返す route を足す（読み込みの前に呼ぶ） */
export async function routeScenarioPendingOn(target) {
	const strip = videoNoticeOff;
	await target.route('**/js/announce.js*', async (route) => {
		const res = await route.fetch();
		const body = announceBody((await res.text()).replace('on: false,', 'on: true,'), strip);
		await route.fulfill({ response: res, body });
	});
}

/** 保存データを仕込んだページを開く。userData を渡すと USER_DATA の代わりにそれを仕込む（2026-09-27・C-100）。 */
export async function openPage(browser, base, file, viewport = { width: 1280, height: 900 }, userData = USER_DATA) {
	const ctx = await browser.newContext({ viewport });
	if (noticeClock) await ctx.clock.setFixedTime(new Date(noticeClock));
	const page = await ctx.newPage();
	// **Playwright の既定は30秒。** 在るはずの要素は5秒あれば必ず揃うので、そこまで待つ意味は無い。
	// 一方、壊して「在るはずのものが無い」状態を作ったときは、30秒待たれると破壊確認が進まない
	// （実際に「入口を既定で閉じる」に壊したとき、1番目の塊で30秒待って例外になった）。
	page.setDefaultTimeout(5000);
	// ページの読み込みだけは別枠にする（実測で 0.7〜1.3秒だが、ここは待ちを縮める話ではない）。
	page.setDefaultNavigationTimeout(30000);
	const errors = [];
	page.on('pageerror', (e) => errors.push(String(e)));
	page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
	await page.addInitScript((d) => localStorage.setItem('umaSkillDeck:userData', JSON.stringify(d)), userData);
	// 前回開いていたタブ（段7d の ③）。special は保存値が無いと①「本育成編成」を開くようになったが、段7c より前の検査は
	// 「開いたら②（因子周回）が見えている」ことを前提に書かれている。このタブ（sessionStorage の印で最初の1回だけ）に限り、保存値を②にしておく。
	// 再読み込みでは仕込み直さない（段7d の検査は、この保存値を消して・書き換えて、再読み込みの動きを見る）
	await page.addInitScript(() => {
		try {
			if (!sessionStorage.getItem('__fxStepTab')) {
				sessionStorage.setItem('__fxStepTab', '1');
				if (localStorage.getItem('umaSkillDeck:stepTab') === null) localStorage.setItem('umaSkillDeck:stepTab', '1');
			}
		} catch (e) {}
	});
	// シナリオの固定イベント（段7c の N）の実データは、編成の表に7列目と確定のスキルを足す。段7c より前の検査は
	// 「カード6枚＋育成ウマ娘」の表を前提にしているので、既定では中身が空のファイルを返す（＝列が出ない）。
	// 段7c の検査は、自分で page.route を足して実データ（またはテスト用の中身）に差し替える（後から足した route が先に効く）。
	await page.route('**/data/scenario-event-skills.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8',
		body: JSON.stringify({ dataVersion: '2026-10-03a', category: 'scenarioEventSkills', note: 'テスト用の空のファイル', entries: [] }) }));
	if (scenarioPendingOff) await routeScenarioPendingOff(page);
	if (scenarioPendingOn) await routeScenarioPendingOn(page);
	// T182: 日付を固定している間は video のお知らせを外す（上の2つの route も外すので、どちらも無いときだけ足す）
	if (videoNoticeOff && !scenarioPendingOff && !scenarioPendingOn) await routeVideoNoticeOff(page);
	await installReadyProbe(page);
	/* **時間ではなく「整ったこと」で待つ。**（73セッション目。2026-10-30 に networkidle をやめた）
	 *
	 * ここは長く 1.5秒の固定待ちだった。51回開くので**それだけで76.5秒**、スモーク全体の14%。
	 * 何を待っているのかを実測したところ、**networkidle の時点ですでに整っていた** ――
	 * `.uma-tw-ready` は 0ms で付いており（Tailwind の生成は読み込みの中で終わっている）、
	 * **networkidle のあと3秒間、DOM の変化は0回**（4ページ×3回とも）。
	 * そこで、待つ理由を条件として書き、落ち着くぶんだけを短く取る形にした。
	 *
	 * 2026-10-30（検査の速度 ②a・②b）: networkidle（通信が 500ms 途切れるまで）は load のあと 0.4〜0.7秒の尾を持つので、
	 * load で進み、lib/page-ready.mjs の waitPageReady（fetch／XHR が0・画像・Tailwind の印・ページごとの条件・お知らせ）で待つ。
	 * 最後の固定の 200ms は無くした。
	 *
	 * lucide は合図に使えない（生成した <svg> にも data-lucide が残るので、
	 * 「data-lucide が消える」では永久に待つことになる）。 */
	await page.goto(base + '/' + file, { waitUntil: 'load', timeout: 60000 });
	// お知らせは非同期の初期化の最後に出る。負荷が高いと読み込みの1秒前後あとになり、
	// 検査の「いま見えていれば閉じる」を素通りして、あとで次のクリックを遮る（C-179）。出るはずなら出るまで待つ（waitPageReady の中）
	await waitPageReady(page);
	return { ctx, page, errors };
}

/**
 * UmaStar OCR に「OCRが終わった状態」を作る。
 * 対象スキルを PICK の12種にしてから（遺伝子は足さない・②の選択は変えない）、
 * 合成した行を本物の照合関数に通して結果表を描く。
 */
export async function seedSpecialResults(page) {
	await page.evaluate((names) => {
		const dict = buildScopeSkillDictionary(names);
		skillList = dict.list; skillIndex = dict.index;
		skillOnlyList = skillList.slice(); factorOnlyList = []; factorNormSet = new Set(); factorMarkByNorm = new Map();
	}, PICK.map((s) => s.name));
	await page.waitForTimeout(300);
	await page.evaluate((picked) => {
		const mk = (offset, missing) => {
			const lines = [];
			picked.forEach((s, i) => {
				if (missing.includes(i)) return;
				// i===4 だけ「★の計測が不確か」にして、?表示の経路も通す
				lines.push({ text: s.name, stars: ((i + offset) % 3) + 1, starsReliable: !(i === 4), rowKey: 'r' + i });
			});
			return matchAllSkillsWithStars(lines, skillList, skillIndex, {});
		};
		personResults[0] = mk(0, [7]);
		personResults[1] = mk(1, [2, 9]);
		personResults[2] = mk(2, [1, 5, 10]);
		renderResults();
	}, PICK);
	await page.waitForTimeout(600);
}

/**
 * special の②から1件を外す（C-132）。タイルの ✕ は無くなったので、パレットの「削除」を選んでタイルを押し、「削除」を戻す。
 * root はパネルの外枠のセレクタ（既定は special の②）。page.evaluate の中で使う同じ処理は SET_REMOVE_IN_PAGE。
 */
export const SET_REMOVE_IN_PAGE = `(function (id, root) {
	root = root || '#deck-template-panel';
	const del = () => document.querySelector(root + ' [data-usd-el="palette-delete"]');
	if (del().getAttribute('aria-pressed') !== 'true') del().click();
	document.querySelector(root + ' .usd-panel[data-skill-id="' + id + '"] .usd-panel-namebtn').click();
	if (del().getAttribute('aria-pressed') === 'true') del().click();
})`;
export async function removeFromSet(page, id, root) {
	await page.evaluate(({ src, id, root }) => (0, eval)(src)(id, root), { src: SET_REMOVE_IN_PAGE, id, root: root || null });
}
