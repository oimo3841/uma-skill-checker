
// 緑因子の読み取りの境（白い文字を拾う明るさ・濃淡のまま読むときの文字の高さ）
const GREEN_TEXT_LEVELS = [215, 180];
const GREEN_GRAY_HEIGHTS = [96, 128];
// 登録の JSON の青・赤因子の鍵
const DECK_ALPHA_BLUE_KEY = { 'スピード': 'speed', 'スタミナ': 'stamina', 'パワー': 'power', '根性': 'guts', '賢さ': 'wit' };
const DECK_ALPHA_RED_KEY = { '芝': 'turf', 'ダート': 'dirt', '短距離': 'short', 'マイル': 'mile', '中距離': 'medium', '長距離': 'long', '逃げ': 'nige', '先行': 'senko', '差し': 'sashi', '追込': 'oikomi' };

/* 押すと確認の画面を開かずに、この画面の中で登録する（帯と取り消しは js/deck-alpha-send-ui.js）。
   部品を読み込めないときは、umaDeck:send に書いて登録の画面を開く */
function sendSetViaRegisterPage(json) {
	try { localStorage.setItem(UmaPageKeys.DECK_SEND, JSON.stringify(json)); }
	catch (e) { showToast('送れませんでした', 'warn'); return; }
	openDeckAlphaPage(DECK_ALPHA_REGISTER_URL);
}

function sendSetToDeckAlpha(setIdx) {
	if (window.UmaDeckSendUI) UmaDeckSendUI.register(buildDeckAlphaSend(setIdx));
	else sendSetViaRegisterPage(buildDeckAlphaSend(setIdx));
}

/** まだ登録していないセットの番号 */
function deckAlphaUnsentSets() {
	return deckAlphaSendableSets().filter(i => !(window.UmaDeckSendUI && UmaDeckSendUI.isDone(buildDeckAlphaSend(i))));
}
/**
 * ocr-page-shared.js
 * UmaStar OCR（special.html）と UmaExam OCR（exam.html）で中身の同じ処理。直すときはここだけを直す。
 *
 * - 両ページの <head> で、ほかの共有ファイルのあとに読む。名前はどれもページの全体から見える（同じ名前をページに書くと、そちらが勝つ）。
 * - ページの側にある次の変数を、呼ばれたときに読み書きする。どれも両ページにあり、最初の値は同じ（let・const・var の別は違うものがある）:
 *   画面 … PERSON_SETS・persons・personResults・previewCanvases・skillResultTab・activePersonSet・uploadMode・busyBtnId・fabUnseen・fabOpen・openDrawerKey・drawerBackdropTimer・uiNoticeOpen・uiNoticeReturnFocus・uiNoticeKind
 *   動画・取り込み … videoBusy・videoPending・videoPartial・factorListSetBDot・videoShown・videoRestitch・videoRefreshBusy・videoSmallWindow・lastCaptureArea・factorListDiagCtrl・devGeometry
 *   画像 … personThumbs・personThumbQueue・landscapeBusy・landscapePending・stitchPngUrls・stitchInProgress・stitchRefreshBusy・stitchPersonsSel
 * - ページの側にある次の値は、両ページで中身が違う。値はページに置き、ここでは名前で読む:
 *   UPLOAD_MODE_STORAGE_KEY・STITCH_SAVE_NAME_STORAGE_KEY・UI_NOTICE_STORAGE_KEY・EDITION_NOTICE_STORAGE_KEY・SCENARIO_NOTICE_STORAGE_KEY（保存の鍵）・UI_NOTICE_ID・NOTICE_KINDS・PERSON_LABELS・TOAST_LIFT_ONLY_WHEN_HIT
 *   DRAWERS（引き出しの表）・PAGE_KEY（お知らせの表の鍵）・PAGE_NAME（コンソールの警告の頭）・UPLOAD_ADD_HOVER・UPLOAD_ICON_HOVER（「追加」に触れたときの色）・VIDEO_NOTICE_STORAGE_KEY・EXPECTED_COMMON_CSS_VERSION
 *   （DECK_ALPHA_URL・DECK_ALPHA_REGISTER_URL・COMMON_CSS_FILES・PERSON_COLORS・VIDEO_SVG・VIDEO_SVG_WINDOW・STITCH_REFRESH_LABEL・STITCH_REFRESH_BUSY_LABEL は両ページで同じ。これもページに置いてある）
 * - ページの側にある次の関数は、両ページで中身が違う。ここでは名前で呼ぶ:
 *   画面 … ocrBusy（OCR の最中か）・updateProcessBtn・selectStepTab・uploadSetPanelTag・renderPersonSetTabs・updateResultTabs・fabSyncSetItems（UmaStar だけ）・showUiNoticeKind
 *   動画・取り込み … onVideoChosenEnd・videoRefreshState・autoStitchVideoSet
 *   画像結合 … syncStitchShowUi（設定の全部のパネルへ状態を映す）・stitchRefreshState・stitchSetBtnShown・drawerStitchSettingsOpen・closeStitchSettings
 *   ほか … greenUniqueNames・buildDeckAlphaSend・pushPageUndo（左下の「元に戻す」に積む）・ocrSkillsKey（今の対象のスキル）・resultStaleSkillText・lastResultData・heldSkillList（UmaStar だけ）
 * - 読み込みの時点では、ページの名前を読まない（ページの <script> はこのあとに動く）。
 * - OCR の画の処理は js/common.js、結合の部品は js/stitch.js（どちらも凍結）。ここはそれを使う側の処理。
 */
const OCR_PAGE_SHARED_JS_VERSION = '2027-01-03c';

/* ============================================================
 * 画面の土台
 * ============================================================ */

// 読み込まれている共通 CSS の版（:root の変数）。EXPECTED_COMMON_CSS_VERSION との比べは verifyCommonCssVersion
function loadedCssVersion(prop) {
	const raw = getComputedStyle(document.documentElement).getPropertyValue(prop);
	return (raw || '').trim().replace(/^["']|["']$/g, '');
}

// Tailwind v4 は :root に --spacing などを定義するので、その有無で読めたかを見る。読めないときの扱いは各ページの verifyTailwindLoaded
function isTailwindLoaded() {
	return getComputedStyle(document.documentElement).getPropertyValue('--spacing').trim() !== '';
}

// 共通 CSS の版が、このページの待つ版と同じか。違えば知らせを出す
function verifyCommonCssVersion() {
	const bad = COMMON_CSS_FILES
		.map(([file, prop]) => [file, loadedCssVersion(prop)])
		.filter(([, v]) => v !== EXPECTED_COMMON_CSS_VERSION);
	if (bad.length === 0) return true;
	const msg = bad.map(([file, v]) => v
		? file + ' が古い版です（読込:' + v + ' / 期待:' + EXPECTED_COMMON_CSS_VERSION + '）'
		: file + ' を読み込めていません').join('。')
		+ '。キャッシュを消して再読み込みしてください。';
	console.warn('[' + PAGE_NAME + '] ' + msg);
	showToast(msg, 'warn');
	return false;
}

// Tailwind を読めたか。生成は非同期なので、少し待って remainingTries 回まで試す。読めなければ案内を出す
function verifyTailwindLoaded(remainingTries) {
	if (isTailwindLoaded()) {
		// css/common.css に置いた保険（Tailwindが無いときだけ効く .hidden）を無効化する。
		// これを付けないと、hidden と sm:inline を併記した要素まで隠れてしまう。
		document.documentElement.classList.add('uma-tw-ready');
		return;
	}
	if (remainingTries > 0) {
		setTimeout(function () { verifyTailwindLoaded(remainingTries - 1); }, 800);
		return;
	}
	const msg = '表示に必要なファイルを読み込めませんでした。ページを再読み込みしてください。';
	console.warn('[' + PAGE_NAME + '] ' + msg);
	showToast(msg, 'warn');
}

// OCR の部品（third_party/）の読み先。Tesseract.createWorker には必ずこれを渡す（渡さないと配布元を読みに行き、ページの守りの設定で止まる）。
// blob: の Worker の中から読むので、絶対の URL にする。corePath を渡すと部品の中の SIMD の見分けが働かないので、同じ見分けをここで行う
function ocrEngineOptions() {
	const at = (p) => new URL('third_party/' + p, location.href).href;
	const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
	return {
		workerPath: at('tesseract.js/4.0.2/worker.min.js'),
		corePath: at('tesseract.js-core/4.0.2/' + (simd ? 'tesseract-core-simd.wasm.js' : 'tesseract-core.wasm.js')),
		langPath: at('tessdata/4.0.0')
	};
}

function toggleToolDropdown() {
	const menu = document.getElementById('tool-dropdown-menu');
	menu.classList.toggle('hidden');
}

/** 開いているツール切り替えのメニューを閉じる（Esc）。閉じたら true */
function closeToolDropdown() {
	const menu = document.getElementById('tool-dropdown-menu');
	if (!menu || menu.classList.contains('hidden')) return false;
	const inside = menu.contains(document.activeElement);
	menu.classList.add('hidden');
	if (inside) document.getElementById('tool-dropdown-btn').focus();
	return true;
}

/** 照合結果の絞り込みで比べる形。丸の字（○・〇・◯）は同じ字として扱う */
function skillFilterKey(text) {
	return String(text).toLowerCase().replace(/[〇◯]/g, '○').trim();
}

/* 画面の色の切り替えボタン。1つのボタンを押すたびに 自動 → ライト → ダーク → 自動。
   仕組みは js/theme.js（UmaTheme・保存の鍵・OS の設定への追従）。いまの状態はアイコン（data-theme-state）と、
   読み上げの名前（aria-label）に出す。他のタブ・引き出しで選び直したときは storage イベントで追従する。 */
const THEME_CYCLE_ORDER = ['auto', 'light', 'dark'];
const THEME_CYCLE_LABEL = { auto: '自動', light: 'ライト', dark: 'ダーク' };

function syncThemeCycleBtn() {
	const btn = document.getElementById('theme-cycle-btn');
	if (!btn || !window.UmaTheme) return;
	const cur = UmaTheme.get();
	btn.setAttribute('data-theme-state', cur);
	const name = '画面の色：' + THEME_CYCLE_LABEL[cur];
	btn.setAttribute('aria-label', name);
	btn.title = name;
}

function cycleTheme() {
	if (!window.UmaTheme) return;
	const cur = UmaTheme.get();
	UmaTheme.set(THEME_CYCLE_ORDER[(THEME_CYCLE_ORDER.indexOf(cur) + 1) % THEME_CYCLE_ORDER.length]);
	syncThemeCycleBtn();
}

// いちばん下の「!」（高度な解析オプション）を押すと、すぐ下に2つのチェックを開く／閉じる
function toggleAdvancedOptions() {
	const panel = document.getElementById('adv-opts-panel');
	panel.hidden = !panel.hidden;
	document.getElementById('adv-opts-btn').setAttribute('aria-expanded', String(!panel.hidden));
}

// 保存できない・読めない環境（プライベートブラウズなど）では、無いものとして動く
function readStored(key) {
	try { return localStorage.getItem(key); } catch (e) { return null; }
}

function writeStored(key, value) {
	try { localStorage.setItem(key, value); } catch (e) {}
}

// kind … 'warn' で注意のアイコン。それ以外は完了のアイコン
let toastTimer = 0;
function showToast(msg, kind) {
	const toast = document.getElementById('toast');
	document.getElementById('toast-message').textContent = msg;
	toast.hidden = false;   // 1つめの知らせまでは出さない（Tailwind を読めないと、隠すクラスが効かないため）
	toast.querySelectorAll('[data-toast-icon]').forEach(el => { el.classList.toggle('hidden', el.getAttribute('data-toast-icon') !== (kind === 'warn' ? 'warn' : 'ok')); });
	updateToastLift();
	void toast.offsetWidth;   // hidden を外した直後でも、下から出る動きが付くように
	toast.classList.remove('translate-y-16', 'opacity-0', 'pointer-events-none');
	clearTimeout(toastTimer);   // 前の知らせを消すタイマーで、この知らせが早く消えないように
	toastTimer = setTimeout(() => {
		toast.classList.add('translate-y-16', 'opacity-0', 'pointer-events-none');
	}, 2500);
}

/* 「結合画像の設定」のパネルが開いている間、トーストをパネルの上辺より上へ逃がす。
 * 引き出しの中のパネルは右下に浮いていて、「画像を更新」を押した直後のトーストが
 * その下端に重なるため。
 * 逃がす量は実測で決める（PC は浮かせたパネル、640px 以下は下からのシートで
 * 高さが変わるため、固定値では足りたり空きすぎたりする）。
 * ・パネルが閉じているときは 0（変数ごと外す）。
 * ・UmaStar は、いつもの位置で小窓に重ならなければ動かさない（PC の幅では小窓が上のほうに出て、上へ逃がすと引き出しの見出しの下のボタンに重なるため）。
 *   UmaExam は、小窓が開いていればいつも上辺より上へ出す（TOAST_LIFT_ONLY_WHEN_HIT）。
 * ・トーストは隠れている間も translate で下にずれているだけなので、位置の計算には
 *   getComputedStyle の bottom（= CSS の calc の結果）を使う。 */
function updateToastLift() {
	const toast = document.getElementById('toast');
	if (!toast) return;
	// いま入っている逃がし量を差し引いて、本来の「画面下からの距離」を出す。
	// **変数を消してから getComputedStyle を読み直してはいけない**: 同じ turn の中では
	// 計算値が消す前の値のまま返り、基準が逃がした後の位置になって差が 0 になる
	// （一度も上がらない）。差し引きなら1回の読みで足りる。
	const lifted = parseFloat(toast.style.getPropertyValue('--uma-toast-lift')) || 0;
	const base = (parseFloat(getComputedStyle(toast).bottom) || 0) - lifted;
	// 画面に出ているほうの小窓（引き出しの中・右下のボタン群から）。閉じた引き出しの中に残っているものは数えない
	const pop = ['stitch-drawer-pop', 'stitch-settings-pop'].map(id => document.getElementById(id)).find(el => el && el.getClientRects().length > 0);
	if (!pop) { toast.style.removeProperty('--uma-toast-lift'); return; }
	// パネルの上辺より上に出すのに要る「画面下からの距離」
	const box = pop.getBoundingClientRect();
	const need = (window.innerHeight - box.top) + 12;
	const clear = TOAST_LIFT_ONLY_WHEN_HIT && window.innerHeight - base - toast.offsetHeight >= box.bottom;
	if (need > base && !clear) toast.style.setProperty('--uma-toast-lift', Math.round(need - base) + 'px');
	else toast.style.removeProperty('--uma-toast-lift');
}

function fabReduceMotion() {
	return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* 新しい結果が出たら、その行き先の赤い点（とメインボタンの点）を
 * もう一度5回光らせる。点が出たままで脈動を終えていても最初から光り直す。
 * 隠れている点はアニメーションを持たない（出たときに CSS が最初から光らせる）。 */
function replayFabPulse(key) {
	document.querySelectorAll('.uma-fab-dot').forEach((dot) => {
		if (dot.hidden) return;
		const id = dot.id;
		if (id !== 'fab-unseen-dot' && !id.endsWith('-' + key + '-dot') && !id.endsWith('-dot-' + key)) return;
		// 5回を終えた CSS アニメーションは getAnimations() に残らないので、巻き戻しでなく
		// animation を一度外し（スタイルを確定させて）戻す＝最初から始め直す
		dot.style.animation = 'none';
		void getComputedStyle(dot).animationName;
		dot.style.animation = '';
	});
}

/** Deck (αテスト) のページを新しいタブで開く（開けなければこのタブで） */
function openDeckAlphaPage(url) {
	const w = window.open(url, '_blank');
	if (w) { try { w.opener = null; } catch (e) { /* 開いたタブとつながっていなくてよい */ } }
	else location.href = url;
}

/* 画面の下に固定した処理のボタンの欄。HTML では③（UmaExam は②。下も同じ）のボタンの場所に書いてあるが、開くときに body の直下へ移す
   （.glass-card は backdrop-filter を持つので、その子孫だと position: fixed の基準が画面ではなくカードになる）。
   欄は③のパネルが見えている間だけ出す。出ている間は、中身の左右を③のパネルにそろえ、欄の高さを --upload-bar-h に入れて body に has-upload-bar を付ける
   （CSS が右下のナビなどを欄の高さだけ上げ、ページの下に同じだけ余白を足す）。欄の大きさ・③の大きさが変わるたびに呼ぶ */
function syncUploadBar() {
	const bar = document.getElementById('upload-bar');
	const panel = document.getElementById('step-panel-2');
	if (!bar || !panel) return;
	// 本育成結果・因子選択のタブを見ている間は欄を出さない（OCR・親A／親B の結合のボタンだけなので）
	const shown = panel.getClientRects().length > 0 && !(typeof skillResultTab !== 'undefined' && skillResultTab) && !factorSelectOn();
	if (bar.hidden !== !shown) bar.hidden = !shown;
	if (shown) {
		const pr = panel.getBoundingClientRect();
		bar.firstElementChild.style.marginLeft = Math.round(pr.left) + 'px';
		bar.firstElementChild.style.width = Math.round(pr.width) + 'px';
	}
	document.documentElement.style.setProperty('--upload-bar-h', (shown ? Math.round(bar.getBoundingClientRect().height) : 0) + 'px');
	document.body.classList.toggle('has-upload-bar', shown);
}

/** 因子選択のタブを見ているか */
function factorSelectOn() { return typeof factorSelectTab !== 'undefined' && factorSelectTab; }

/** 因子選択のタブの、選択肢ごとの文字を読む（親A・親B の OCR と同じ読み取り）。loadData … 照合に使うデータの読み込み。戻り値 [{ lines, rows: 灰色の札の並び（行の鍵） }] */
async function readFactorSelectLines(options, signal, loadData) {
	const stop = () => { if (signal && signal.aborted) throw new DOMException('取り消し', 'AbortError'); };
	const pool = window.UmaOcrPool ? await UmaOcrPool.open() : null;
	if (!pool) throw new Error('OCR のエンジンを用意できない');
	try {
		const out = [];
		for (const op of options) {
			stop();
			const res = await processPersonImages(pool.worker(() => {}), op.files, op.label, true, true, false, null);
			const rows = [];
			res.geometry.forEach((g, i) => ((g && g.rows) || []).forEach((_, j) => rows.push(i + ':' + j)));
			out.push({ lines: res.lines, rows: rows });
		}
		stop();
		await loadData();
		return out;
	} finally { pool.close(); }
}

function applySkillResultTab() {
	const wrap = document.getElementById('skillres-wrap');
	if (wrap) wrap.hidden = !skillResultTab;
	const fsel = factorSelectOn(), fselWrap = document.getElementById('fsel-wrap');
	if (fselWrap) fselWrap.hidden = !fsel;
	document.body.classList.toggle('skillres-on', skillResultTab || fsel);
	if (document.body.classList.contains('fsel-on') !== fsel) {
		document.body.classList.toggle('fsel-on', fsel);
		if (fsel) UmaFactorSelectPanel.show();
	}
	if (typeof syncUploadBar === 'function') syncUploadBar();
}

const PROCESS_BTN_LABEL = { shot: 'OCR処理＋画像結合を開始する', video: 'OCR処理を開始する' };

function syncUploadModeDisabled() {
	document.querySelectorAll('[data-upload-mode-btn]').forEach(b => { b.disabled = !!videoBusy || !!busyBtnId; });
}

function applyUploadMode() {
	document.body.setAttribute('data-upload-mode', uploadMode);
	document.querySelectorAll('[data-upload-mode-btn]').forEach(b => { b.setAttribute('aria-pressed', String(b.getAttribute('data-upload-mode-btn') === uploadMode)); });
	syncUploadModeDisabled();
	syncProcessBtnLabel();
	// 引き出しの「画像を更新」の案内の文の「」の中も、下のボタンの名前に合わせる
	const note = document.getElementById('stitch-refresh-note');
	if (note) note.textContent = stitchRefreshNoteText();
	if (typeof syncUploadBar === 'function') syncUploadBar();
}

// 一体のボタンの名前
function syncProcessBtnLabel() {
	const label = document.querySelector('#process-stitch-btn span');
	if (label) label.textContent = PROCESS_BTN_LABEL[uploadMode];
}

function stitchRefreshNoteText() {
	return '画像や集計の設定が変わったため、「' + PROCESS_BTN_LABEL[uploadMode] + '」からやり直してください。';
}

// 結果が新しく出たときに呼ぶ。結果を作り直した場合も「新着」に戻す。
function markFabUnseen(key) {
	fabUnseen[key] = true;
	updateFabBadges();
	replayFabPulse(key);
}

function initVideoEntry() {
	uploadMode = readStored(UPLOAD_MODE_STORAGE_KEY) === 'video' ? 'video' : 'shot';
	const shotBtn = document.querySelector('[data-upload-mode-btn="shot"]');
	const videoBtn = document.querySelector('[data-upload-mode-btn="video"]');
	if (shotBtn) shotBtn.textContent = videoText('video.entry.shot');
	if (videoBtn) videoBtn.textContent = videoText('video.entry.video');
	applyUploadMode();
}

/** 読み取りの順番待ちがある画面（UmaExam の PC版。js/pc/exam/queue.js）は、読み取り中も次の取り込みを始められる */
function importWhileReading() { return !!(window.UmaReadQueue && UmaReadQueue.allowsImport()); }

function setUploadMode(mode) {
	if (videoBusy || (busyBtnId && !importWhileReading()) || mode === uploadMode) return;
	uploadMode = mode === 'video' ? 'video' : 'shot';
	writeStored(UPLOAD_MODE_STORAGE_KEY, uploadMode);
	PERSON_SETS.forEach((set, i) => clearCaptureStage(i));
	applyUploadMode();
	updateVideoRefreshUi();
}

function toggleFab(e) {
	// 直後の document クリック（外側タップ判定）で開いた瞬間に閉じないようにする
	if (e) e.stopPropagation();
	setFabOpen(!fabOpen);
}

// 右下のボタン群を開く・畳む
function setFabOpen(open) {
	if (open && typeof fabSyncSetItems === 'function') fabSyncSetItems();   // 「セット」「レース」の項目は UmaStar だけ
	fabOpen = open;
	document.getElementById('fab-nav').classList.toggle('open', open);
	document.getElementById('fab-toggle').setAttribute('aria-expanded', String(open));
	// 開いている間は、メインボタンの赤丸を隠す（行き先ごとの丸が見えるため）
	updateFabUnseenDot();
}

/* 畳んでいるときの未読の印。メインボタンの右上に赤い丸を1つだけ出す（未読の行き先がいくつあっても1つ）。開いている間は出さない。
 * 出ていない行き先の未読はこの丸にも数えない。 */
function updateFabUnseenDot() {
	const dot = document.getElementById('fab-unseen-dot');
	if (!dot) return;
	const shown = (key) => {
		const item = document.getElementById('fab-item-' + key);
		return !item || !item.hidden;
	};
	const any = ['result', 'stitch'].some((k) => fabUnseen[k] && shown(k));
	dot.hidden = fabOpen || !any;
}

function updateFabBadges() {
	document.getElementById('fab-dot-stitch').hidden = !fabUnseen.stitch;
	document.getElementById('fab-dot-result').hidden = !fabUnseen.result;
	updateFabUnseenDot();
	// 引き出しの中のタブにも同じ未読を映す
	updateResultTabs();
}

// 引き出し（各ページの DRAWERS）を1枚たたむ。閉じるアニメーションが終わってから hidden にする
// （transitionend が来ないことがあるので、保険のタイマーも置く）
function collapseDrawer(key) {
	const def = DRAWERS[key];
	const el = document.getElementById(def.el);
	el.classList.remove('open');
	def.triggers.forEach(id => document.getElementById(id).setAttribute('aria-expanded', 'false'));
	const finish = () => { if (openDrawerKey !== key) el.hidden = true; };
	el.addEventListener('transitionend', finish, { once: true });
	setTimeout(finish, 400);
	if (def.onClose) def.onClose();
}

// 開いている引き出しを閉じる
function closeDrawer() {
	if (!openDrawerKey) return;
	const key = openDrawerKey;
	openDrawerKey = null;
	collapseDrawer(key);

	const backdrop = document.getElementById('drawer-backdrop');
	backdrop.classList.add('closing');
	document.body.style.overflow = '';
	document.getElementById('fab-nav').hidden = false;
	document.getElementById('deck-undo-btn').hidden = false;   // 固定の「元に戻す」
	clearTimeout(drawerBackdropTimer);
	drawerBackdropTimer = setTimeout(() => { if (!openDrawerKey) backdrop.hidden = true; }, 400);

	// 戻り先のフォーカスは、閉じている間も押せるメインFABに返す。
	// サブボタンは畳まれると pointer-events:none になるため戻り先にできない。
	document.getElementById('fab-toggle').focus();
}

/* ------------------------------------------------------------
 * スマホの「戻る」
 *
 * 引き出し・小窓・色を付ける画面・右下のメニューが開いている間は、「戻る」でいちばん手前の1つだけを閉じる（画像と結果は残る）。
 * 何も開いていなければ、前のページへ戻る（ふつうの動き）。
 * - 開いている数だけ、履歴に印（state.umaLayer）を積む。URL は変えない（恒久ルール32）。
 *   ×・Esc・外側を押して閉じたときは、積んだぶんを戻す。だから開け閉めしても「戻る」を押す回数は増えない。
 * - 閉じる処理は Esc と同じ道を通す（どれから閉じるかの順を1か所にするため）。Esc で閉じない作りの小窓（スキルを選ぶ画面）は、外側を押したのと同じにする。
 * - 開け閉めは画面の変化を見て知る（開く処理のほうには何も足さない）。
 * ------------------------------------------------------------ */
const BACK_LAYER_SELECTOR = '[aria-modal="true"], .uma-popover, .usd-modal, .usd-roster-modal, #tool-dropdown-menu:not(.hidden), #fab-nav.open, #exam-highlight.hl-note-open';
let backPushed = 0;        // 履歴に積んである印の数（今の項目の state.umaLayer）
let backWaitTimer = 0;     // 自分で戻した分（history.go）の popstate を待っている間だけ立つ
let backSyncTimer = 0;
let backHoldUntil = 0;     // ページを移るリンクを押した直後は、history.go で移動を取り消さないよう待つ
let backGivenUp = null;    // 「戻る」で閉じられなかったときの層の並び。変わるまで積み直さない（「戻る」が効かないページにしないため）

/** 開いている層（手前ほど後ろ） */
function openBackLayers() {
	const els = [...document.querySelectorAll(BACK_LAYER_SELECTOR)].filter(el => !el.hidden && el.getClientRects().length > 0
		&& !(el.classList.contains('uma-drawer') && !el.classList.contains('open')));   // 閉じかけの引き出しは数えない
	return els.filter(el => { const wrap = el.parentElement && el.parentElement.closest('.usd-modal, .usd-roster-modal'); return !wrap; });   // 外枠と中の箱を二重に数えない
}

function sameLayers(a, b) { return !!a && !!b && a.length === b.length && a.every((el, i) => el === b[i]); }

function scheduleBackSync(ms) {
	clearTimeout(backSyncTimer);
	backSyncTimer = setTimeout(syncBackLayers, ms || 0);
}

function syncBackLayers() {
	backSyncTimer = 0;
	if (backWaitTimer) return;   // popstate のあとでもう一度呼ばれる
	const layers = openBackLayers(), n = layers.length;
	if (backGivenUp && !sameLayers(backGivenUp, layers)) backGivenUp = null;
	if (n > backPushed) {
		if (backGivenUp) return;
		// 戻ったときに、ブラウザが積んだ時点のスクロール位置へ動かさないようにする
		history.scrollRestoration = 'manual';
		while (backPushed < n) history.pushState({ umaLayer: ++backPushed }, '');
	} else if (n < backPushed) {
		const wait = backHoldUntil - Date.now();
		if (wait > 0) { scheduleBackSync(wait); return; }
		const extra = backPushed - n;
		backWaitTimer = setTimeout(() => { backWaitTimer = 0; backPushed = historyLayer(); scheduleBackSync(); }, 1000);   // popstate が来ないときの保険
		history.go(-extra);
	} else if (n === 0 && history.scrollRestoration !== 'auto') history.scrollRestoration = 'auto';
}

function historyLayer() { return (history.state && history.state.umaLayer) || 0; }

/** いちばん手前の層を1つ閉じる。閉じる（または中の1段を戻す）処理が動いたら true */
function closeTopBackLayer() {
	const before = openBackLayers();
	if (!before.length) return false;
	const top = before[before.length - 1], act = document.activeElement;
	const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
	const handled = !(act && top.contains(act) ? act : top).dispatchEvent(esc);
	if (handled || !sameLayers(before, openBackLayers())) return true;
	const modal = before.filter(el => el.classList.contains('usd-modal')).pop();
	if (!modal) return false;
	modal.click();
	return true;
}

window.addEventListener('popstate', () => {
	backPushed = historyLayer();
	if (backWaitTimer) { clearTimeout(backWaitTimer); backWaitTimer = 0; scheduleBackSync(30); return; }   // 自分で戻した分
	let ok = true;
	for (let i = openBackLayers().length - backPushed; i > 0 && ok; i--) ok = closeTopBackLayer();
	if (!ok) backGivenUp = openBackLayers();
	scheduleBackSync(400);   // 閉じるのを待つ画面（色を付ける画面）があるので、少し置いてからそろえる
});
window.addEventListener('pageshow', () => { backPushed = historyLayer(); scheduleBackSync(); });
document.addEventListener('click', (e) => {
	const a = e.target.closest && e.target.closest('a[href]');
	if (a && !a.hasAttribute('download') && a.target !== '_blank') backHoldUntil = Date.now() + 1500;
}, true);
document.addEventListener('DOMContentLoaded', () => {
	backPushed = historyLayer();   // 開いたまま再読み込み・別のページから戻ったとき
	new MutationObserver(() => { if (!backSyncTimer) scheduleBackSync(); })
		.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
	scheduleBackSync();
});

// 「入力画面に戻る」。引き出しを閉じて、その結果を作るためのボタンまで連れて行く。
// ボタンのあるタブの番号は両ページとも 2（画面の丸数字は UmaStar が③、UmaExam が②）
function backToInput(buttonId) {
	closeDrawer();
	selectStepTab(2);
	const el = document.getElementById(buttonId);
	el.scrollIntoView({ behavior: fabReduceMotion() ? 'auto' : 'smooth', block: 'center' });
}

/** 右下のボタン群の「Deck (αテスト)」 */
function fabOpenDeckAlpha() {
	setFabOpen(false);
	openDeckAlphaPage(DECK_ALPHA_URL);
}

/* ============================================================
 * お知らせの小窓と、既読の印
 *
 * 既読の印の鍵（*_NOTICE_STORAGE_KEY）と、お知らせの種類の表（NOTICE_KINDS）はページごとに違うので、ページに置く。
 * ============================================================ */

// 読めない／壊れているときは「未読」扱い。もう一度案内するだけで害がない。
function hasSeenUiNotice() {
	return readStored(UI_NOTICE_STORAGE_KEY) === UI_NOTICE_ID;
}

function markUiNoticeSeen() {
	if (hasSeenUiNotice()) return;
	writeStored(UI_NOTICE_STORAGE_KEY, UI_NOTICE_ID);
}

function hasSeenEditionNotice() {
	return readStored(EDITION_NOTICE_STORAGE_KEY) === UmaAnnounce.ANNOUNCE.id;
}

function markEditionNoticeSeen() {
	if (hasSeenEditionNotice()) return;
	writeStored(EDITION_NOTICE_STORAGE_KEY, UmaAnnounce.ANNOUNCE.id);
}

function hasSeenScenarioNotice() {
	return readStored(SCENARIO_NOTICE_STORAGE_KEY) === UmaAnnounce.SCENARIO_PENDING.id;
}

function markScenarioNoticeSeen() {
	if (hasSeenScenarioNotice()) return;
	writeStored(SCENARIO_NOTICE_STORAGE_KEY, UmaAnnounce.SCENARIO_PENDING.id);
}

function hasSeenVideoNotice() {
	return readStored(VIDEO_NOTICE_STORAGE_KEY) === UmaAnnounce.VIDEO[PAGE_KEY].id;
}

function markVideoNoticeSeen() {
	if (hasSeenVideoNotice()) return;
	writeStored(VIDEO_NOTICE_STORAGE_KEY, UmaAnnounce.VIDEO[PAGE_KEY].id);
}

// PC の新しい画面のお知らせ。2つのツールで同じ印を使う
const NEWUI_NOTICE_STORAGE_KEY = 'uma-newui-notice';

function hasSeenNewuiNotice() {
	return readStored(NEWUI_NOTICE_STORAGE_KEY) === UmaAnnounce.NEWUI.id;
}

function markNewuiNoticeSeen() {
	if (hasSeenNewuiNotice()) return;
	writeStored(NEWUI_NOTICE_STORAGE_KEY, UmaAnnounce.NEWUI.id);
}

// UmaSheet（β版）の公開のお知らせ。2つのツールと、旧サイトの Deck の小さい知らせで同じ印を使う
const SHEET_NOTICE_STORAGE_KEY = 'uma-sheet-launch-notice';

function hasSeenSheetNotice() {
	return readStored(SHEET_NOTICE_STORAGE_KEY) === UmaAnnounce.SHEET.id;
}

function markSheetNoticeSeen() {
	if (hasSeenSheetNotice()) return;
	writeStored(SHEET_NOTICE_STORAGE_KEY, UmaAnnounce.SHEET.id);
}

function noticeSeen(kind) { return NOTICE_KINDS[kind].seen(); }

// この回に「お知らせ」のタブを見たか（「更新履歴」だけを見て閉じたときは、既読にしない）
let uiNoticeRead = false;

// 小窓の「更新履歴」（'log'）と「お知らせ」（'notice'）のタブを切り替える
function selectNoticeTab(name) {
	const dlg = document.getElementById('ui-notice');
	UmaUpdateLog.showTab(dlg, name);
	dlg.setAttribute('aria-labelledby', name === 'log' ? 'ui-notice-tab-log' : NOTICE_KINDS[uiNoticeKind].title());
	if (name === 'notice') uiNoticeRead = true;
}

// kind … 出すお知らせ（お知らせが1件も無いときは null。「お知らせ」のタブを出さない）。tab … 先に開くタブ
function openUiNotice(kind, tab = 'notice') {
	if (uiNoticeOpen) return;
	// 引き出しが開いている上には重ねない
	if (openDrawerKey) return;
	if (kind) showUiNoticeKind(kind);
	// 読み込みの途中で自動で開くこともあるので、タブはここで用意する（2回目からは何もしない）
	UmaUpdateLog.mountTabs(document.getElementById('ui-notice'), selectNoticeTab);
	document.getElementById('ui-notice-tab-notice').hidden = !kind;
	UmaUpdateLog.fill(document.getElementById('ui-notice-log'), {
		hasNotice: k => UmaAnnounce.history(PAGE_KEY).some(h => h.kind === k),
		openNotice: k => { showUiNoticeKind(k); selectNoticeTab('notice'); document.getElementById('ui-notice-tab-notice').focus(); },
	});
	uiNoticeRead = false;
	uiNoticeOpen = true;
	uiNoticeReturnFocus = document.activeElement;
	document.getElementById('ui-notice-backdrop').hidden = false;
	document.getElementById('ui-notice').hidden = false;
	selectNoticeTab(tab);   // 見える状態にしてから選ぶ（隠れている間は、スクロールの位置を一番上へ戻せない）
	document.body.style.overflow = 'hidden';
	if (window.lucide) lucide.createIcons();
	document.getElementById('ui-notice-ok').focus();
}

// ‹（新しい側へ）・›（古い側へ）
function navUiNotice(dir) {
	if (!uiNoticeOpen) return;
	const hist = UmaAnnounce.history(PAGE_KEY);
	const i = hist.map(h => h.kind).indexOf(uiNoticeKind);
	const j = i + (dir === 'older' ? 1 : -1);
	if (i === -1 || j < 0 || j >= hist.length) return;
	showUiNoticeKind(hist[j].kind);
	if (window.lucide) lucide.createIcons();
}

// ✕・OK・背景・Esc のどれで閉じても、このツールの告知をすべて既読にする（履歴の3件と、古い告知の既読の印）。
// 「お知らせ」のタブを一度も出さずに閉じたときは、既読にしない
function closeUiNotice() {
	if (!uiNoticeOpen) return;
	uiNoticeOpen = false;
	document.getElementById('ui-notice-backdrop').hidden = true;
	document.getElementById('ui-notice').hidden = true;
	document.body.style.overflow = '';
	// ?notice=force のときは、何も書かない（既読の状態を変えない）
	// 画面の切り替えの既読の印も一緒に書く
	if (uiNoticeRead && !UmaAnnounce.isForced()) {
		UmaAnnounce.allKinds(PAGE_KEY).forEach(k => { if (NOTICE_KINDS[k]) NOTICE_KINDS[k].mark(); });
		markUiNoticeSeen();
	}
	// 読み直した場合は開いた元（メニュー）へ、初回表示なら元の位置へ返す
	if (uiNoticeReturnFocus && typeof uiNoticeReturnFocus.focus === 'function') uiNoticeReturnFocus.focus();
	uiNoticeReturnFocus = null;
}

// ツール切替のメニューの「お知らせ」: メニューを閉じて、「更新履歴」のタブで開く。隣の「お知らせ」のタブは最新の1件
function openAnnounceFromMenu() {
	const menu = document.getElementById('tool-dropdown-menu');
	if (menu) menu.classList.add('hidden');
	const hist = UmaAnnounce.history(PAGE_KEY);
	openUiNotice(hist.length ? hist[0].kind : null, 'log');
}

/* ============================================================
 * 人ごとの枠と、入れた画像（persons[].files）
 * ============================================================ */

// 人の欄は枠の無い列（.upload-col）。見出しは「親A」「祖A1」「祖A2」を文字だけで出す。画像を足すボタンの見える字は「追加」、
// 「親Aのスクショを選択」は読み上げ名と title に入れる。サムネイルは縦1列（.upload-thumbs）
function buildPersonUploadCard(idx) {
	const label = PERSON_LABELS[idx];
	return `
		<div class="upload-col" data-person="${idx}">
			<p class="text-xs font-bold text-slate-700 flex items-center gap-1.5 min-h-6">
				${label}
			</p>
			<label class="person-drop-zone upload-add group block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-white ${UPLOAD_ADD_HOVER} transition-all text-center" data-person="${idx}" aria-label="${label}のスクショを選択" title="${label}のスクショを選択">
				<input type="file" accept="image/*" multiple class="hidden person-file-input" data-person="${idx}" />
				<div class="flex flex-col items-center justify-center gap-1">
					<i data-lucide="upload-cloud" class="w-5 h-5 text-slate-500 ${UPLOAD_ICON_HOVER}"></i>
					<p class="text-[11px] font-medium text-slate-600">追加</p>
				</div>
			</label>
			<div class="person-image-list upload-thumbs" data-person="${idx}"></div>
		</div>`;
}

// 1セット分の欄（人の枠3つ・動画の入口）。外枠の開始タグ（色の付け方）は各ページの uploadSetPanelTag
function buildSetPanel(setIdx) {
	const set = PERSON_SETS[setIdx];
	const baseIdx = setIdx * 3;
	const cards = [0, 1, 2].map(r => buildPersonUploadCard(baseIdx + r)).join('');
	// 「セットをクリア」はパネルの右上に重ねる
	return `
		${uploadSetPanelTag(set)}
			<div class="upload-set-clear flex items-center justify-between mb-1">
				<button type="button" onclick="clearPersonSet(${setIdx})" class="text-[11px] text-slate-400 hover:text-red-600 underline underline-offset-2 cursor-pointer">画像をリセット</button>
				${window.UmaEffectMode ? UmaEffectMode.html(videoText('video.mode.effect'), videoText('video.mode.effectNote')) : ''}${captureOffered() ? UmaPcCapture.cursorMode.html(videoText('video.mode.cursor'), videoText('video.mode.cursorNote')) : ''}
				<button type="button" class="uma-help-btn video-howto-btn" aria-expanded="false" aria-label="${escapeHtml(videoText('video.howto.btn'))}" title="${escapeHtml(videoText('video.howto.btn'))}" onclick="toggleVideoHowto(this)">?</button>
			</div>
			${captureOffered() ? UmaPcCapture.cursorMode.noteHtml(videoText('video.mode.cursorNote')) : ''}${window.UmaEffectMode ? UmaEffectMode.noteHtml(videoText('video.mode.effectNote')) : ''}
			<div class="uma-help-box video-howto-box" hidden><strong>${escapeHtml(videoText('video.howto.title'))}</strong><br>${factorListOn() ? escapeHtml(videoText('video.howto.list')) + '<br>' : ''}${escapeHtml(videoText('video.howto.step1'))}<br>${escapeHtml(videoText('video.howto.step2'))}${captureOffered() ? '<br><br><strong>' + escapeHtml(videoText('video.howto.capTitle')) + '</strong><br>' + escapeHtml(videoText('video.howto.cap')) : ''}</div>
			<div class="video-pick-row">
				<button type="button" class="video-pick-btn upload-add-video" onclick="openVideoImport()">${VIDEO_SVG}<span>${escapeHtml(videoText('video.btn.pick'))}</span></button>
				${captureOffered() ? '<button type="button" class="video-capture-btn" onclick="startPcCapture()">' + VIDEO_SVG_WINDOW + '<span>' + escapeHtml(videoText('video.btn.capture')) + '</span></button>' : ''}
			</div>
			<div class="video-cap-stage"></div>
			<div class="upload-cols">${cards}</div>
		</div>`;
}

function renderPersonUploadGrid() {
	document.getElementById('personset-A-wrap').innerHTML = buildSetPanel(0);
	document.getElementById('personset-B-wrap').innerHTML = buildSetPanel(1);

	if (window.lucide) lucide.createIcons();

	document.querySelectorAll('.person-file-input').forEach(input => {
		input.addEventListener('change', (e) => {
			const idx = Number(e.target.dataset.person);
			addPersonFiles(idx, Array.from(e.target.files));
			e.target.value = '';
		});
	});
	document.querySelectorAll('.person-drop-zone').forEach(zone => {
		const idx = Number(zone.dataset.person);
		['dragenter', 'dragover'].forEach(ev => {
			zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('drop-active'); });
		});
		['dragleave', 'dragend'].forEach(ev => {
			zone.addEventListener(ev, () => { zone.classList.remove('drop-active'); });
		});
		zone.addEventListener('drop', (e) => {
			e.preventDefault();
			zone.classList.remove('drop-active');
			const files = Array.from(e.dataTransfer.files).filter(f => f.type.indexOf('image/') === 0);
			if (files.length) addPersonFiles(idx, files);
		});
	});

	// フルリビルド直後でも、既にアップロード済みのファイルがあればサムネイルを復元する
	persons.forEach((_, idx) => renderPersonImageList(idx));
	renderPersonSetTabs();
}

function selectPersonSet(idx) {
	skillResultTab = idx === 'skill';
	if (typeof factorSelectTab !== 'undefined') factorSelectTab = idx === 'fsel';
	const set = !skillResultTab && !factorSelectOn();
	if (set) activePersonSet = Number(idx) || 0;
	if (set && activePersonSet === 1) factorListSetBDot = false;   // 親Bセットを開いたら丸を消す
	renderPersonSetTabs();
}

// 指定セット（0=親A, 1=親B）の3枠すべてのアップロード済み画像をクリアする
// 確認は出さずにすぐ消し、左下の「元に戻す」で戻せるようにする（積む先は各ページの pushPageUndo）
function clearPersonSet(setIdx) {
	const baseIdx = setIdx * 3;
	if (videoSetFiles(setIdx).some(list => list.length > 0)) {
		const kept = keepClearedSet(setIdx);
		pushPageUndo({
			apply: () => restoreClearedSet(kept),
			// 消した画像が、いま全部入っているか
			probe: () => String(kept.files.every((list, r) => list.every(f => persons[baseIdx + r].files.includes(f)))),
			doneLabel: PERSON_SETS[setIdx].label + 'の画像をリセットしました',
			undoneLabel: '画像を戻しました'
		});
	}
	[0, 1, 2].forEach(r => { persons[baseIdx + r].files = []; videoTouched(baseIdx + r); });
	clearVideoResult(setIdx);   // 静止画から作った結合画像は videoTouched では外れない
	[0, 1, 2].forEach(r => renderPersonImageList(baseIdx + r));
	updateProcessBtn();
}

/* 「セットをクリア」で消したものの控え。画像（File の並び）と、動画から入れた印・③の中の結合画像の箱（作り直さずに同じ箱を戻す）を持つ。
   箱の中の画像は手放さずに残すので（sweepStitchPngUrls）、箱を持つのは新しいほうから CLEARED_BOX_MAX 件まで */
const CLEARED_BOX_MAX = 4;
let clearedSets = [];

function keepClearedSet(setIdx) {
	const baseIdx = setIdx * 3, panel = videoSetPanel(setIdx);
	const box = panel ? panel.querySelector('.video-result') : null;
	const kept = {
		setIdx: setIdx, files: videoSetFiles(setIdx).map(list => list.slice()), videos: [0, 1, 2].map(r => persons[baseIdx + r].video),
		partial: videoPartial[setIdx], small: videoSmallWindow[setIdx], restitch: videoRestitch[setIdx],
		box: box, colsHidden: !!box && panel.querySelector('.upload-cols').hidden
	};
	clearedSets.push(kept);
	clearedSets.slice(0, -CLEARED_BOX_MAX).forEach(k => { k.box = null; });
	clearedSets = clearedSets.slice(-CLEARED_BOX_MAX);
	return kept;
}

// クリアのあとに足した画像は消さず、戻した画像の後ろに続ける（その人の「動画から入れた」印は外す。手で足した画像が混ざるため）。
// swap … true なら足さずに入れ替える（PC の取り込みの画面のリセット。結果ごと戻すので、あとから入れた別の親の画像を混ぜない）
function restoreClearedSet(kept, swap) {
	if (videoBusy || busyBtnId || stitchInProgress) return false;   // 取り込み・処理の途中は中身を入れ替えない
	const setIdx = kept.setIdx, baseIdx = setIdx * 3;
	let added = false;
	clearVideoResult(setIdx);
	[0, 1, 2].forEach(r => {
		const p = persons[baseIdx + r];
		const extra = swap ? [] : p.files.filter(f => !kept.files[r].some(k => k === f || (k.name === f.name && k.size === f.size)));
		if (extra.length) added = true;
		p.files = kept.files[r].concat(extra);
		p.video = extra.length ? null : kept.videos[r];
	});
	videoPartial[setIdx] = added ? null : kept.partial;
	videoSmallWindow[setIdx] = kept.small;
	const panel = videoSetPanel(setIdx);
	if (kept.box && !added && panel) {
		videoShown[setIdx] = true;
		videoRestitch[setIdx] = kept.restitch;
		panel.querySelector('.video-howto-box').after(kept.box);
		panel.classList.add('video-has-result');
		panel.querySelector('.upload-cols').hidden = kept.colsHidden;
	}
	clearedSets = clearedSets.filter(k => k !== kept);
	[0, 1, 2].forEach(r => renderPersonImageList(baseIdx + r));
	updateProcessBtn();
	return true;
}

/** その組の結合画像の箱（引き出しの中。無ければ空） */
function stitchBlocksOf(setIdx) {
	return Array.from(document.querySelectorAll('#stitch-result-content > [data-stitch-block="' + PERSON_SETS[setIdx].id + '"]'));
}
/** 結合画像の箱に、材料の画像（親・祖1・祖2 の File の並び）を控える */
function noteStitchFiles(block, canvas) {
	const r = canvas._recipe;
	block._srcFiles = canvas._srcFiles || (r ? r.images.files.slice(r.setIdx * 3, r.setIdx * 3 + 3) : null);
}
/** 組 sets の、今の画像で作っていない結合画像を外す（PC の取り込みの画面で「画像結合」を外して読んだあと。前の親の画像を残さない） */
function dropOldStitches(sets) {
	let cut = false;
	sets.forEach(s => {
		const old = (b) => !!b && !!b._srcFiles && !sameFileLists(b._srcFiles, videoSetFiles(s));
		stitchBlocksOf(s).filter(old).forEach(b => { b.remove(); cut = true; });
		const panel = videoSetPanel(s);
		if (panel && old(panel.querySelector('.video-result > [data-stitch-block]'))) clearVideoResult(s);
	});
	if (!cut) return;
	const box = document.getElementById('stitch-result-content');
	if (!box.querySelector('[data-stitch-block]')) { if (typeof lastStitchShown !== 'undefined') lastStitchShown = null; else lastStitchRun = null; }
	setSectionReady('stitch', !!box.firstElementChild);
	updateStitchRefreshUi();
	sweepStitchPngUrls();
}

function addPersonFiles(personIdx, files) {
	const list = persons[personIdx].files;
	const added = [];
	files.forEach(f => {
		const dup = list.some(u => u.name === f.name && (u.size === f.size || (u._landscape && u._landscape.srcSize === f.size)));
		if (!dup) { list.push(f); added.push(f); }
	});
	videoTouched(personIdx);
	renderPersonImageList(personIdx);
	updateProcessBtn();
	cropLandscapeFiles(personIdx, added);
	// 画像を選んだときに OCR のエンジンを先に用意する（ページを開いたときには用意しない）
	if (added.length && window.UmaOcrPool) UmaOcrPool.prewarm('画像を選んだ');
}

// 横画面の画像を、パネルを切り出した画像に置き換える（決まりは各ページの landscapePending の説明）
function cropLandscapeFiles(personIdx, files) {
	if (!window.UmaLandscape || !files.length) return;
	landscapeBusy++;
	landscapePending = landscapePending.then(async () => {
		let changed = false;
		for (const f of files) {
			const g = await UmaLandscape.cropFile(f);
			if (g === f) continue;
			g._landscape.srcSize = f.size;
			const list = persons[personIdx].files, i = list.indexOf(f);
			if (i >= 0) { list[i] = g; changed = true; }
		}
		if (changed) renderPersonImageList(personIdx);
	}).catch(() => {}).finally(() => { landscapeBusy--; });
}

// 動画から入れた画像は、閉じている間は「動画の画像」の1行（videoTileHtml）にまとめ、ほかの画像だけをサムネイルで並べる
function renderPersonImageList(personIdx) {
	const container = document.querySelector('.person-image-list[data-person="' + personIdx + '"]');
	const v = persons[personIdx].video;
	const fromVideo = (v && !v.expanded) ? new Set(v.files) : null;
	const shown = persons[personIdx].files.map((file, idx) => ({ file, idx })).filter(x => !(fromVideo && fromVideo.has(x.file)));
	const thumbFiles = [];
	const tile = fromVideo ? videoTileHtml(personIdx, persons[personIdx].files.filter(f => fromVideo.has(f)), thumbFiles) : '';
	container.innerHTML = tile + shown.map(({ file, idx }) => `
		<div class="group relative rounded-lg border border-slate-200 overflow-hidden bg-white shadow-2xs">
			${personThumbImgHtml(file, thumbFiles, ' class="w-full h-14 object-cover"')}
			<button type="button" onclick="removePersonImage(${personIdx}, ${idx})" class="person-image-remove absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center hover:bg-red-600 transition-colors">
				<i data-lucide="x" class="w-3 h-3"></i>
			</button>
		</div>
	`).join('');
	fillPersonThumbs(container, thumbFiles);
	releaseUnusedThumbs();
	if (window.lucide) lucide.createIcons();
}

function removePersonImage(personIdx, fileIdx) {
	persons[personIdx].files.splice(fileIdx, 1);
	videoTouched(personIdx);
	renderPersonImageList(personIdx);
	updateProcessBtn();
}

/** 手順のタブに出す数。単位（種・枚）は、幅の狭い画面では出さない（.step-tab-unit。各ページの <style>） */
function setTabCount(badge, n, unit) {
	badge.textContent = n;
	const u = document.createElement('span');
	u.className = 'step-tab-unit';
	u.textContent = unit;
	badge.appendChild(u);
}

function updateImageCountBadge() {
	const badge = document.getElementById('image-count-badge');
	if (!badge) return;
	// 動画から取った画像はここの数に入れない（動画から取った枚数は見せない）
	const total = persons.reduce((n, p) => n + personShownCount(p), 0);
	badge.hidden = total === 0;
	setTabCount(badge, total, '枚');
	// 親A／親Bセットのタブの枚数も同じ機会に更新する
	renderPersonSetTabs();
}

// 人ごとの画像の並び（File の配列の配列）が、枚数・順番・中身まで同じか
function sameFileLists(a, b) {
	if (a.length !== b.length) return false;
	return a.every((list, i) => list.length === b[i].length && list.every((f, j) => f === b[i][j]));
}

/* ============================================================
 * 動画・PC のウィンドウの取り込みの画面
 * ============================================================ */

// その人の枠の枚数のうち、画面に数を出してよい分（動画から取った画を除く）
const personShownCount = (p) => p.video ? p.files.filter(f => !p.video.files.includes(f)).length : p.files.length;

// 画面に出す文はすべてここから使う（キーは Handoff の文面の一覧 text-list/T59-video-texts.csv の ID と同じ）。
// {人}・{N} はその時の値を差し込む（videoText）
const VIDEO_TEXTS = {
	// 入口は「静止画｜動画」の2つ並びの切り替え
	'video.entry.shot': '静止画',
	'video.entry.video': '動画',
	// 「エフェクトを消す」（βテスト。video.time は URL に ?effectmode=1 を付けたページだけの、取り込みにかかった秒数）
	'video.mode.effect': 'エフェクトを消す',
	'video.mode.effectNote': '指の光や輪を減らします。少し時間がかかります',
	'video.prog.effectStep': 'エフェクトを消しています',
	'video.time.on': '取り込みにかかった時間：{秒}秒（エフェクトを消す：あり）',
	'video.time.off': '取り込みにかかった時間：{秒}秒（エフェクトを消す：なし）',
	'video.time.skip': '取り込みにかかった時間：{秒}秒（エフェクトを消す：この動画では使いません）',
	'video.time.fail': '取り込みにかかった時間：{秒}秒（エフェクトを消す：できませんでした）',
	// 「カーソルを消す」
	'video.mode.cursor': 'カーソルを消す',
	'video.mode.cursorNote': 'マウスの矢印の消し残りを減らします。少し時間がかかります',
	'video.prog.cursor': '{人} のカーソルを消しています',
	'video.prog.cursorStep': 'カーソルを消しています',
	// 「セットをクリア」の右の「？」の中の文
	'video.howto.title': '撮り方',
	'video.howto.step1': '・親から祖2の一番下までゆっくりスクロール。',
	'video.howto.step2': '・スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにする。',
	'video.howto.btn': '撮り方を見る',
	'video.btn.pick': '動画を選ぶ',
	'video.btn.capture': 'ウィンドウから取り込む',
	'video.howto.capTitle': 'ウィンドウから取り込む',
	'video.howto.cap': 'ゲームの因子の画面を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、親から祖2 までスクロールして、止めてください。映像はこの PC の中だけで使います。',
	'video.cap.remain': '残り {t}',
	'video.cap.stop': '取り込みを止める',
	'video.cap.limit': '3分で止めました',
	'video.cap.retry': 'もう一度',
	'video.cap.fail.small': 'ウィンドウが小さく、結合できない大きさです。ウィンドウを大きくして、もう一度取り込んでください。',
	'video.cap.fail.large': 'ウィンドウが大きく、結合できない大きさです。ウィンドウを小さくして、もう一度取り込んでください。',
	'video.cap.fail.blank': '画面が真っ黒か真っ白です。ウィンドウを最小化していないか確かめてください。',
	'video.cap.fail.aspect': 'ゲームの画面を見つけられませんでした。選んだウィンドウがウマ娘か確かめてください。',
	'video.cap.fail.unstable': 'ゲームの画面の場所が定まりませんでした。ウィンドウの大きさを変えずに、もう一度取り込んでください。',
	'video.cap.fail.band': 'ゲームの因子の画面を見つけられませんでした。因子の画面を開いてから取り込んでください。',
	'video.cap.fail.toofew': '動きが読み取れませんでした。因子の画面をスクロールしてください。',
	'video.prog.read': '動画を読み込み中',
	'video.prog.person': '{人} のフレームを選んでいます',
	'video.prog.done': '完了',
	'video.prog.foot': '処理中もほかの画面は見られます',
	'video.btn.abort': '取り消す',
	'video.result.show': '親ごとの画像を見る',
	'video.result.hide': '親ごとの画像を隠す',
	'video.tile.text': '動画の画像',
	'video.tile.hint': '押すと全部を表示',
	'video.warn.person': '{人} の結合の一部がずれているかもしれません。結果の画像を見て、ずれていたら動画を撮り直すか、スクショで入れ直してください。',
	// 窓が小さいときの知らせ（文面はおいもさんの原文どおり）と、OCR のあとの知らせの動画の画の1行（{N}＝枚数）
	'video.warn.window': 'ウィンドウが小さいため文字がぼやけて読み取れないことがあります。大きくしてから撮り直してください。',
	'video.warn.blurry': '動画の画像{N}枚がぼやけていて読み取れませんでした。',
	'video.err.unreadable': '動画を読み込めませんでした。このブラウザでは再生できない形式かもしれません（例: iPhone で撮った動画を Android で開いたとき）。撮った端末で開き直すか、スクショで入れてください。',
	'video.err.noscreen': '動画の中に継承の画面（因子の一覧）が見つかりませんでした。因子の一覧を開いてから撮り直してください。',
	// 因子一覧の取り込みのスイッチ（js/factor-list.js の FACTOR_LIST_ENABLED）が true のときだけ使う文
	'video.err.noscreenList': '動画の中に因子の画面（継承・因子一覧）が見つかりませんでした。因子の画面を開いてから撮り直してください。',
	'video.howto.list': '・「因子一覧」も使えます。6人分は1人目→2人目の順にスクロール。',
	'video.list.done1': '{セット}の親を取得しました',
	// 隠しの入口だけ。6人分の取り込みのあとの、診断用の画の保存（{N}・{MB} はファイルの番号と大きさ）
	'video.list.diag.btn': '診断用の画像を保存',
	'video.list.diag.busy': '準備中… {N}%',
	'video.list.diag.file': 'ファイル{N}を保存（{MB}MB）',
	'video.list.diag.fail': '診断用の画像を作れませんでした。',
	// 6人分の知らせ。両方のタブが取れたとき・片方だけのとき
	'video.list.done6both': '{セット1}と{セット2}を取得しました',
	'video.list.done6one': '{セット}を取得しました',
	// 1〜3人を受け入れるので、この文は0人・4人以上のときだけ出る
	'video.err.split': '人ごとに分けられませんでした（見つかった人の区切りは {N}人分。取り込めるのは親から祖2 までの1〜3人分です）。',
	// 2枚以上あって途中までの人
	'video.warn.partial': '{人} は一覧の最後まで写っていないようです。結合画像は写っている所までです。',
	'video.err.fast': 'スクロールが速すぎて、画面をつなげられない所がありました。スクロールの一時停止の前後で、スキルの行が1〜2行重なるように撮り直してください。',
	'video.err.keep': '入っていた画像はそのままです。',
	'video.toast.cancel': '取り消しました。入っていた画像はそのままです'
};

function videoText(key, vars) {
	return VIDEO_TEXTS[key].replace(/\{([^}]+)\}/g, (m, k) => (vars && k in vars) ? String(vars[k]) : m);
}

const videoSvgTri = (cls) => '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="w-4 h-4 shrink-0 mt-0.5 ' + cls + '"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path></svg>';

// 「セットをクリア」の右の「？」（共通部品 .uma-help-btn ＋ .uma-help-box。押すとその下に文を出す）
function toggleVideoHowto(btn) {
	const box = btn.closest('.upload-set-panel').querySelector('.video-howto-box');
	box.hidden = !box.hidden;
	btn.setAttribute('aria-expanded', String(!box.hidden));
}

function captureOffered() { return !!(window.UmaPcCapture && UmaPcCapture.shouldOffer().offer); }
function captureStage(setIdx) { return videoSetPanel(setIdx).querySelector('.video-cap-stage'); }

function clearCaptureStage(setIdx) {
	const panel = videoSetPanel(setIdx);
	if (!panel) return;
	captureStage(setIdx).textContent = '';
	panel.classList.remove('cap-on');
}

// 映像を消して、本文を元の位置へ戻す
function removeCaptureVideo() {
	const v = document.getElementById('cap-video');
	if (v) v.remove();
	layoutCapture();
}

// 映像を右の余白に出すか、枠の中に戻すか。枠が見えていない間（別のタブ）は本文を動かさない
function layoutCapture() {
	const vid = document.getElementById('cap-video'), box = document.getElementById('cap-box');
	const root = document.documentElement, bar = document.getElementById('upload-bar');
	const L = (vid && box && box.offsetParent !== null) ? UmaPcCapture.sideLayout(root.clientWidth, window.innerHeight, bar ? bar.offsetHeight : 0) : { side: false };
	document.body.classList.toggle('cap-side', L.side);
	const replay = () => { const m = vid.querySelector('video'); if (m) m.play().catch(() => { /* 流れなくても取り込みは続く */ }); };
	if (!L.side) {
		['--cap-side-w', '--cap-side-h', '--cap-main-max', '--cap-main-shift'].forEach(k => root.style.removeProperty(k));
		if (vid && box && vid.parentElement !== box) { box.prepend(vid); replay(); }
		return;
	}
	root.style.setProperty('--cap-side-w', L.w + 'px');
	root.style.setProperty('--cap-side-h', L.h + 'px');
	root.style.setProperty('--cap-main-max', L.mainW + 'px');
	root.style.setProperty('--cap-main-shift', L.shift + 'px');
	if (vid.parentElement !== document.body) { document.body.appendChild(vid); replay(); }
}

function renderCaptureBox(setIdx, stream) {
	const stage = captureStage(setIdx);
	stage.innerHTML = '<div class="cap-box" id="cap-box"><div class="cap-video" id="cap-video"><video muted playsinline></video><div class="cap-frame" id="cap-frame" hidden></div></div><div class="cap-body">'
		+ '<p class="cap-howto">' + escapeHtml(videoText('video.howto.step1')) + '</p><p class="cap-howto">' + escapeHtml(videoText('video.howto.step2')) + '</p>'
		+ '<p class="cap-time" id="cap-time" hidden><span class="cap-dot" aria-hidden="true"></span><span></span></p>'
		+ '<div class="cap-actions"><button type="button" class="uma-btn uma-btn--primary" id="cap-stop">' + escapeHtml(videoText('video.cap.stop')) + '</button></div></div></div>';
	videoSetPanel(setIdx).classList.add('cap-on');
	const m = stage.querySelector('video');
	m.srcObject = stream;
	m.play().catch(() => { /* 流れなくても取り込みは続く */ });
	layoutCapture();
}

// タブの行のすぐ下に箱を入れる（新しいものが上）
function insertVideoBox(el) {
	const row = document.getElementById('upload-mode').parentElement;
	row.parentElement.insertBefore(el, row.nextSibling);
}

/* 動画の人の数。selectFrames が分けた人（persons）から、入れる人を決める。
 *  - 最後の人が1枚しか無ければ外す（親の一覧を最後までスクロールすると、次の人の頭が必ず写る）
 *  - 残りが1〜3人なら通す。0人・4人以上は止める（error。found は見つかった人数）
 *  - partial … 途中までの人の番号（0〜2）か -1。3人に満たず、外した人も無い（次の人の頭が写っていない）とき、最後の人は一覧の最後まで写っていない見込み。
 *    3人のときの祖2 は、一覧の終わりの先が「継承の履歴」で次の人が無いので見分けない */
function videoPersonsToKeep(list) {
	const keep = (list || []).slice();
	let dropped = false;
	if (keep.length > 1 && keep[keep.length - 1].files.length <= 1) { keep.pop(); dropped = true; }
	if (keep.length < 1 || keep.length > 3) return { error: true, found: (list || []).length };
	return { keep: keep, dropped: dropped, partial: keep.length < 3 && !dropped ? keep.length - 1 : -1 };
}

function appendPartialNote(setIdx, box, canvas) {
	const label = videoPartial[setIdx];
	if (!label || !box.firstElementChild) return;
	// 「入れる人」で外した人なら出さない
	if (canvas && canvas._personLabels && canvas._personLabels.indexOf(label) < 0) return;
	const vw = document.createElement('div');
	vw.className = 'video-partial mb-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 flex gap-2';
	vw.setAttribute('role', 'status');
	vw.innerHTML = videoSvgTri('text-amber-500') + '<div>' + escapeHtml(videoText('video.warn.partial', { 人: label })) + '</div>';
	box.firstElementChild.insertBefore(vw, box.firstElementChild.firstChild);
}

// 失敗の文（e.code ごと。人が3人でないときは code 'persons'）。長すぎる動画の失敗は出さない（上限を設けない）
function videoErrorKey(e) {
	const c = e && e.code;
	if (c === 'persons') return 'video.err.split';
	if (c === 'band' || c === 'too-few') return factorListOn() ? 'video.err.noscreenList' : 'video.err.noscreen';
	if (c === 'too-many' || c === 'track') return 'video.err.fast';
	return 'video.err.unreadable';   // decode・load-timeout（読み込みの待ちの上限 20秒）・no-video-track・no-duration・blank-grab・seek-timeout・encode ほか
}

// 因子一覧の動画の見分けと文を使うか（js/factor-list.js のスイッチ）
function factorListOn() { return !!(window.UmaFactorList && UmaFactorList.ENABLED); }

function showVideoError(e) {
	const el = document.createElement('div');
	el.id = 'video-error';
	el.className = 'mb-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex gap-2';
	el.setAttribute('role', 'alert');
	el.innerHTML = videoSvgTri('text-red-500') + '<div class="video-error-text">' + escapeHtml(videoText(videoErrorKey(e), { N: e && e.found != null ? e.found : '' }))
		+ (persons.some(p => p.files.length > 0) ? '<br>' + escapeHtml(videoText('video.err.keep')) : '') + '</div>';
	insertVideoBox(el);
}

function videoSetPanel(setIdx) {
	const w = document.getElementById('personset-' + PERSON_SETS[setIdx].id + '-wrap');
	return w ? w.querySelector('.upload-set-panel') : null;
}

/* OCR のあとの画質の知らせ。文面は common.js の buildImageQualityNotice（凍結）のまま組み、ぼやけて読めなかった動画・取り込みの画
 * （skipped の fromVideo）の「・人: 画の名前」の行だけを抜いて、video.warn.blurry の1行（「動画の画 N枚が…」）にまとめる。抜いて空になった段は段ごと外し、
 * 1行はその段の場所に置く。スクショの画・小さすぎた画は名前を並べる */
function videoQualityNotice(skipped, warned) {
	const text = buildImageQualityNotice(skipped, warned);
	const has = (s, k) => (s.kinds || []).indexOf(k) !== -1;
	const vid = (skipped || []).filter(s => s.fromVideo && has(s, 'blurry') && !has(s, 'too-small'));
	if (!text || !vid.length) return text;
	const drop = new Set(vid.map(s => '・' + s.label + ': ' + s.name));
	const out = [];
	let at = -1;
	text.split('\n\n').forEach(b => {
		const ls = b.split('\n');
		const kept = ls.filter(l => !drop.has(l));
		if (kept.length === ls.length) { out.push(b); return; }
		if (at < 0) at = out.length + (kept.length > 1 ? 1 : 0);
		if (kept.length > 1) out.push(kept.join('\n'));
	});
	out.splice(at < 0 ? 0 : at, 0, videoText('video.warn.blurry', { N: vid.length }));
	return out.join('\n\n');
}

// 結果の所（結合画像の上）に、窓が小さいときの知らせを出す
function appendSmallWindowNote(setIdx, box) {
	if (!videoSmallWindow[setIdx] || !box.firstElementChild) return;
	const vw = document.createElement('div');
	vw.className = 'video-small-window mb-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 flex gap-2';
	vw.setAttribute('role', 'status');
	vw.innerHTML = videoSvgTri('text-amber-500') + '<div>' + escapeHtml(videoText('video.warn.window')) + '</div>';
	box.firstElementChild.insertBefore(vw, box.firstElementChild.firstChild);
}

function videoSetFiles(setIdx) {
	return [0, 1, 2].map(r => persons[setIdx * 3 + r].files);
}

function videoRestitchState(setIdx, parts) {
	return { parts: parts, files: videoSetFiles(setIdx).map(list => list.slice()) };
}

// OCR の前の結合画像の「画像を更新」のボタンと案内を、今の状態に合わせる
function updateVideoRefreshUi() {
	document.querySelectorAll('[data-video-refresh]').forEach(btn => {
		const setIdx = Number(btn.getAttribute('data-video-refresh'));
		const state = videoRefreshState(setIdx);
		btn.disabled = !!videoBusy || stitchInProgress || ocrBusy() || state !== 'ready';
		btn.setAttribute('data-state', state);
		btn.querySelector('span').textContent = videoRefreshBusy === setIdx ? STITCH_REFRESH_BUSY_LABEL : STITCH_REFRESH_LABEL;
		const note = btn.closest('.video-result').querySelector('.video-refresh-note');
		note.textContent = stitchRefreshNoteText();
		note.hidden = state !== 'stale';
	});
}

// 見つかったら青い枠と残り時間を出す（探している間は出さない）
function renderCaptureTick(t) {
	const vid = document.getElementById('cap-video'), time = document.getElementById('cap-time'), frame = document.getElementById('cap-frame');
	if (!vid || !time || !frame) return;
	const found = !!(t.area && t.area.ok && t.width);
	if (found) lastCaptureArea = t.area;
	time.hidden = !found;
	frame.hidden = !found;
	layoutCapture();
	if (!found) return;
	const sec = Math.ceil(t.rest);
	time.lastChild.textContent = videoText('video.cap.remain', { t: Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') });
	// 映像は枠の中に縦横比のまま入っている（object-fit: contain）
	const bw = vid.clientWidth, bh = vid.clientHeight, q = Math.min(bw / t.width, bh / t.height);
	const ox = (bw - t.width * q) / 2, oy = (bh - t.height * q) / 2;
	frame.style.left = (ox + t.area.x * q) + 'px';
	frame.style.top = (oy + t.area.y * q) + 'px';
	frame.style.width = (t.area.w * q) + 'px';
	frame.style.height = (t.area.h * q) + 'px';
}

// 前の取り込みの箱（進捗・失敗）を消す
function clearVideoBoxes() {
	['video-progress', 'video-error'].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); });
	clearFactorListDiag();
}

function clearFactorListDiag() {
	if (factorListDiagCtrl) { factorListDiagCtrl.abort(); factorListDiagCtrl = null; }
	const el = document.getElementById('factorlist-diag');
	if (!el) return;
	el.querySelectorAll('a[href]').forEach(a => URL.revokeObjectURL(a.href));
	el.remove();
}

function showFactorListDiag(record) {
	clearFactorListDiag();
	const el = document.createElement('div');
	el.id = 'factorlist-diag';
	el.className = 'mb-3 flex flex-wrap items-center gap-2';
	const btn = document.createElement('button');
	btn.type = 'button';
	btn.className = 'uma-btn uma-btn--secondary factorlist-diag-btn';
	btn.style.minHeight = '44px';
	btn.textContent = videoText('video.list.diag.btn');
	el.appendChild(btn);
	btn.addEventListener('click', async () => {
		if (videoBusy || btn.disabled) return;
		btn.disabled = true;
		el.querySelectorAll('a[href]').forEach(a => URL.revokeObjectURL(a.href));
		el.querySelectorAll('.factorlist-diag-file, .factorlist-diag-fail').forEach(x => x.remove());
		const ctrl = factorListDiagCtrl = new AbortController();
		try {
			const zips = await UmaFactorList.diagZips(record, { signal: ctrl.signal, onProgress: (r) => { btn.textContent = videoText('video.list.diag.busy', { N: Math.round(r * 100) }); } });
			if (ctrl.signal.aborted) return;
			zips.forEach((z, i) => {
				const a = document.createElement('a');
				a.className = 'uma-btn uma-btn--primary factorlist-diag-file';
				a.style.minHeight = '44px';
				a.href = URL.createObjectURL(z.blob);
				a.download = z.name;
				a.textContent = videoText('video.list.diag.file', { N: i + 1, MB: Math.max(1, Math.round(z.blob.size / 1048576)) });
				el.appendChild(a);
			});
			devGeometry.push('[因子一覧] 診断用の画: ' + zips.map(z => z.name + ' ' + (z.blob.size / 1048576).toFixed(1) + 'MB').join('・'));
			if (zips.length === 1) el.querySelector('.factorlist-diag-file').click();
		} catch (e) {
			if (ctrl.signal.aborted) return;
			console.error(e);
			devGeometry.push('[因子一覧] 診断用の画を作れませんでした: ' + (e && e.message));
			const p = document.createElement('p');
			p.className = 'factorlist-diag-fail text-xs text-red-700';
			p.setAttribute('role', 'alert');
			p.textContent = videoText('video.list.diag.fail');
			el.appendChild(p);
		} finally {
			btn.disabled = false;
			btn.textContent = videoText('video.list.diag.btn');
		}
	});
	insertVideoBox(el);
}

// 進み具合の箱のアイコン（lucide の loader-2 を線画で直書き）
const VIDEO_SVG_SPIN ='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="w-4 h-4 animate-spin text-green-600"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>';

// 段: 0 読み込み・1〜3 人（親・祖1・祖2）・4 完了。割合は部品の onProgress の ratio（読む 0〜0.45・選ぶ 0.45〜0.75・取り直す 0.75〜1）
// count … 人の段の数（取り込みが終わって1人・2人と分かったときだけ渡す。完了の段は 1＋count。省略は3人）
function renderVideoProgress(setIdx, step, ratio, count) {
	const n = count >= 1 && count <= 3 ? count : 3;
	const names = [videoText('video.prog.read')].concat(videoSetMembers(setIdx).slice(0, n).map(p => videoText('video.prog.person', { 人: p })), [videoText('video.prog.done')]);
	const deep = !!(videoBusy && videoBusy.deep), at = deep && videoBusy.cursorAt != null ? videoBusy.cursorAt : null;
	if (deep) names.splice(names.length - 1, 0, videoText('video.prog.cursorStep'));
	if (videoBusy && videoBusy.fx) names.splice(names.length - 1, 0, videoText('video.prog.effectStep'));
	const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
	let el = document.getElementById('video-progress');
	if (!el) {
		el = document.createElement('div');
		el.id = 'video-progress';
		el.className = 'mb-3 p-4 rounded-xl bg-green-50 border border-green-200';
		el.setAttribute('role', 'status');
		el.setAttribute('aria-live', 'polite');
		el.innerHTML = '<div class="flex justify-between text-xs font-semibold text-green-900 mb-2"><span class="flex items-center gap-1.5">' + VIDEO_SVG_SPIN
			+ '<span class="video-prog-label"></span></span><span class="video-prog-pct"></span></div>'
			+ '<div class="h-2 bg-green-200/70 rounded-full overflow-hidden"><div class="video-prog-bar h-full bg-green-600 rounded-full"></div></div>'
			+ '<ol class="video-steps"></ol>'
			+ '<div class="video-prog-foot"><small>' + escapeHtml(videoText('video.prog.foot')) + '</small>'
			+ '<button type="button" class="uma-btn uma-btn--secondary" data-video-act="abort" style="min-height:44px">' + escapeHtml(videoText('video.btn.abort')) + '</button></div>';
		el.querySelector('[data-video-act="abort"]').addEventListener('click', () => { if (videoBusy) videoBusy.ctrl.abort(); });
		if (videoBusy && videoBusy.capture) captureStage(setIdx).appendChild(el);
		else insertVideoBox(el);
	}
	el.querySelector('.video-prog-label').textContent = (at != null && step === names.length - 2 ? videoText('video.prog.cursor', { 人: videoSetMembers(setIdx)[at] }) : names[step]) + (step < names.length - 1 ? '…' : '');
	el.querySelector('.video-prog-pct').textContent = pct + '%';
	el.querySelector('.video-prog-bar').style.width = pct + '%';
	el.querySelector('.video-steps').innerHTML = names.map((n, i) => {
		const st = i < step ? 'done' : (i === step ? 'now' : 'todo');
		return '<li data-st="' + st + '"><i>' + (st === 'done' ? '✓' : (st === 'now' ? '▸' : '・')) + '</i>' + escapeHtml(n) + '</li>';
	}).join('');
}

// 部品の進捗 → 段。選ぶ段の後半は選び終えた人の数（persons）が来るので、その人を今の段にする。取り直す段は最後の人のまま（段は戻さない）
function onVideoProgress(p) {
	if (!videoBusy) return;
	let step = videoBusy.step;
	if (p.phase === 'read') step = 0;
	else if (p.phase === 'select') {
		step = Math.max(step, 1 + Math.max(0, Math.min(2, (p.persons || 1) - 1)));
		if (p.persons) videoBusy.seen = Math.max(videoBusy.seen || 0, p.persons);
	}
	// 取り直す段は、選ぶ段で見つけた最後の人（1人・2人の動画で、居ない祖2 の段へ飛ばないように。人の数が来なければ祖2）
	else if (p.phase === 'grab') step = Math.max(step, 1 + Math.max(0, Math.min(2, (videoBusy.seen || 3) - 1)));
	videoBusy.step = step;
	videoBusy.ratio = p.ratio || 0;
	renderVideoProgress(videoBusy.setIdx, step, p.ratio || 0);
}

// 因子画面の判定が当てはまらないとき・成功しても3人に満たないとき・横画面の切り出しが失敗したときに呼ぶ。
// 因子一覧なら1人分 { type: 'list1', sel, range }／6人分 { type: 'list6', sets }、それ以外は null（因子画面として取り込んだ結果のまま）
async function factorListImport(src, selOpts, signal) {
	if (!factorListOn()) return null;
	return UmaFactorList.importOne(src, selOpts, { signal: signal, ratioFloor: videoBusy && videoBusy.ratio, setIdx: videoBusy ? videoBusy.setIdx : 0, log: (s) => devGeometry.push(s) });
}

// そのセットの③（UmaExam は②）に出した結合画像を外し、3列（親ごとの画像）を出す
function clearVideoResult(setIdx) {
	videoShown[setIdx] = false;
	videoRestitch[setIdx] = null;
	const panel = videoSetPanel(setIdx);
	if (!panel) return;
	const box = panel.querySelector('.video-result');
	if (box) box.remove();
	panel.classList.remove('video-has-result');
	const cols = panel.querySelector('.upload-cols');
	if (cols) cols.hidden = false;
	sweepStitchPngUrls();
}

/* 窓が小さいときの知らせ。DMM版の横画面の取り込み・録画で、パネルの切り出しの幅が LANDSCAPE_SMALL_W 未満なら、
 * 結果の所に video.warn.window を出す。目安: 録画で切り出し 468px は全部の画が読めず、608px は読めた。
 * その間の、拡大の倍率が約2倍になる 570px（1170px へ 2.05倍）を境にする。縦画面・スクショには出さない */
const LANDSCAPE_SMALL_W = 570;

// rect … 録画は wrapSource の切り出しの矩形（src.landscape.rect）、取り込みは見つけた領域（横画面のときだけ how が 'landscape'）
function noteSmallWindow(setIdx, rect) {
	const w = rect && (rect.how === undefined || rect.how === 'landscape') && rect.w > 0 ? rect.w : null;
	videoSmallWindow[setIdx] = w != null && w < LANDSCAPE_SMALL_W;
	if (w != null) devGeometry.push('[横画面] 切り出しの幅 ' + Math.round(w) + 'px（' + LANDSCAPE_SMALL_W + 'px 未満で「ウィンドウが小さい」の知らせ）' + (videoSmallWindow[setIdx] ? ' → 知らせる' : ''));
}

// thumbFiles … renderPersonImageList の縮小画像の控え（img の data-thumb がこの並びの番号）
function videoTileHtml(personIdx, files, thumbFiles) {
	if (!files.length) return '';
	return '<button type="button" class="video-tile" onclick="expandVideoTile(' + personIdx + ')">' + personThumbImgHtml(files[0], thumbFiles, ' alt=""')
		+ escapeHtml(videoText('video.tile.text')) + '<small>' + escapeHtml(videoText('video.tile.hint')) + '</small></button>';
}

// 横画面の画の切り出しが全部終わるまで待つ
async function landscapeReady() { while (landscapeBusy > 0) await landscapePending; }

// セットの3人の名前（親・祖1・祖2）
const videoSetMembers = (si) => [0, 1, 2].map(r => PERSON_LABELS[si * 3 + r]);

// 「動画を選ぶ」: すぐファイルの選択を開く。ファイルの選択は、押した操作の中で開く（iPhone の Safari は操作の外からは開かない）。
// 画像が入っているセットでは確かめずに置き換える。置き換えるのは取り込みが成功したときだけ
function openVideoImport() {
	if (videoBusy || ((stitchInProgress || ocrBusy()) && !importWhileReading()) || !window.UmaVideoFrames) return;
	videoPending = { setIdx: activePersonSet };
	const input = document.getElementById('video-file-input');
	input.value = '';
	input.click();
}

function onVideoFileInput(input) {
	const f = input.files && input.files[0];
	if (f) onVideoChosen(f);
	else { videoPending = null; input.value = ''; }   // 選ばずに戻った（0本）: 何も読まずに③のまま
}

// 取り込みのボタン（video.btn.capture）と「もう一度」（video.cap.retry）。ウィンドウの選択は押した操作の中で開く
async function startPcCapture() {
	if (videoBusy || ((stitchInProgress || ocrBusy()) && !importWhileReading()) || !window.UmaVideoFrames || !window.UmaPcCapture) return;
	const setIdx = activePersonSet;
	videoBusy = { ctrl: new AbortController(), setIdx, step: 0, capture: true };
	let session = null, stopped = false;
	try {
		const onStop = (reason) => {
			if (stopped) return;
			stopped = true;
			Promise.resolve().then(() => onCaptureStopped(setIdx, session, reason));
		};
		lastCaptureArea = null;
		session = await UmaPcCapture.begin({ onTick: renderCaptureTick, onStop });
	} catch (e) {
		videoBusy = null;
		// 選ぶのをやめた: 入口に戻す（案内は出さない）
		clearCaptureStage(setIdx);
		if (!e || e.name !== 'NotAllowedError') { console.error(e); clearVideoBoxes(); showVideoError(e); }
		return;
	}
	clearVideoBoxes();
	setVideoBusyUi(true);
	renderCaptureBox(setIdx, session.stream);
	const stopBtn = document.getElementById('cap-stop');
	stopBtn.addEventListener('click', () => session.stop('stop'));
}

function showCaptureFail(setIdx, kind) {
	const stage = captureStage(setIdx);
	videoSetPanel(setIdx).classList.add('cap-on');
	stage.innerHTML = '<div class="cap-fail" id="cap-fail" role="alert">' + videoSvgTri('text-red-500') + '<p>' + escapeHtml(videoText('video.cap.fail.' + kind)) + '</p><button type="button" class="uma-btn uma-btn--secondary" id="cap-retry" onclick="startPcCapture()">' + escapeHtml(videoText('video.cap.retry')) + '</button></div>';
}

// 直前の取り込み・動画の [時間] の行。OCR を始めると開発ログが空になるので、OCR の行の前に入れ直す
let lastVideoTimeLine = null;
// 動画（File）か、フレームの出どころ（UmaPcCapture.begin の戻り値か、UmaVideoFrames.videoSource／canvasSource の形）を受け取り、
// 選んだフレームを入れ先のセットの3人の枠へ入れる。戻り値 { ok, aborted?, error? }。取り消し・失敗のときは枠を変えない
// o.capture: input は取り込みの一回分。カーソルを消す処理を足し、失敗は枠の中の案内と「もう一度」で出す
async function onVideoChosen(input, o) {
	const capture = !!(o && o.capture);
	const pend = videoPending;
	videoPending = null;
	if (!pend || !input || videoBusy || !window.UmaVideoFrames) return { ok: false };
	const setIdx = pend.setIdx;
	clearVideoBoxes();
	const ctrl = new AbortController();
	videoBusy = { ctrl, setIdx, step: 0, capture };
	setVideoBusyUi(true);
	renderVideoProgress(setIdx, 0, 0);
	const t0 = performance.now();
	const clock = makeStageClock();
	const logFrom = devGeometry.length;
	factorListCaptureInfo = null;
	let sel = null;
	let src = null;
	let imported = [];   // 画像が入れ替わった親セット（終わりの後始末に渡す）
	// 「エフェクトを消す」: 始めた時の状態。fxState は秒数の文（?effectmode=1 のページだけ）に出す
	const fxWanted = !!(window.UmaEffectMode && UmaEffectMode.on());
	let fxState = fxWanted ? 'skip' : 'off';
	if (window.UmaEffectMode) UmaEffectMode.showTime(null);
	try {
		// 読み込み・シークの待ちが返ってこなくても「取り消す」でその場で抜ける
		// 出どころは openSource（MP4 を分解して WebCodecs で復号。使えなければ video 要素のシークに倒す）
		src = capture ? await UmaVideoFrames.untilAbort(input.open(ctrl.signal), ctrl.signal)
			: (input && typeof input.drawAt === 'function') ? input : await UmaVideoFrames.openSource(input, { signal: ctrl.signal });
		const selOpts = { labels: videoSetMembers(setIdx), signal: ctrl.signal, onProgress: onVideoProgress };
		let list = null;   // 因子一覧
		// DMM版の横画面の録画は、パネルを切り出した出どころにする（縦長の動画はそのまま。取り込みは pc-capture.js が切り出す）
		if (!capture && src !== input && window.UmaLandscape) {
			try { src = await UmaVideoFrames.untilAbort(UmaLandscape.wrapSource(src, { signal: ctrl.signal }), ctrl.signal); }
			catch (e) {
				// 横画面の6人分は右の一覧がパネルの形からはみ出して切り出せない。そのときは切り出す前の画を因子一覧として見分ける（スイッチが false の間は何もしない）
				if (UmaVideoFrames.isAbortError(e)) throw e;
				list = await factorListImport(src, selOpts, ctrl.signal);
				if (!list || list.type !== 'list6') throw e;
			}
		}
		ctrl.signal.throwIfAborted && ctrl.signal.throwIfAborted();
		clock.lap(list ? '動画を開く（因子一覧の見分けと結合を含む）' : capture ? '取り込みのあとの処理（圧縮の仕上げ・切り出し・動く帯）' : src.landscape ? '動画を開く（横画面の切り出しを含む）' : '動画を開く');
		devGeometry.push('[動画] 出どころ: ' + (src.kind || '?') + (src.fallback ? '（倒した理由 ' + src.fallback + '）' : '') + (src.codec ? '・' + src.codec : ''));
		const smallWas = videoSmallWindow.slice();
		noteSmallWindow(setIdx, capture ? lastCaptureArea : (src.landscape && src.landscape.rect));
		// タッチのエフェクトの置き換え（effectVote）は iPhone の動画のためのもの。カーソルが写った画の行を別の画へ写してしまうので、取り込みでは切る
		// DMM版の横画面の録画（wrapSource が切り出した出どころ。PC で撮ったのでカーソルが写る）も取り込みと同じに扱う
		const debug = {}, pcVideo = capture || !!src.landscape;
		if (pcVideo) { selOpts.debug = debug; selOpts.effectVote = false; }
		// 「カーソルを消す」: 取り込みを始めた時に選んでいて、PC で撮った画のときだけ、重い直しを足す
		videoBusy.deep = !!(pcVideo && window.UmaPcCapture && UmaPcCapture.cursorMode.on());
		// 「エフェクトを消す」: 自動の置き換え（effectVote）がかかる画（PC で撮った画でなく、出どころが正確）にだけ足す
		videoBusy.fx = fxWanted && !pcVideo && src.exact === true;
		// 1〜3人を受け入れる。1枚しか写っていない最後の人（次の人の頭だけ）は外す。0人・4人以上は止める
		// 因子画面の判定が当てはまらないとき（失敗・人が3人に満たない）だけ、因子一覧かを見分ける（factorListImport。スイッチが false の間は何もしない）
		let kept = null;
		if (!list) {
			try {
				sel = await UmaVideoFrames.untilAbort(UmaVideoFrames.selectFrames(src, selOpts), ctrl.signal);
				clock.lap('選ぶ', selectTimeDetail(sel, clock.sec));
				kept = videoPersonsToKeep(sel.persons);
				if (kept.error) { const e = new Error('人が1〜3人に分かれない: ' + sel.persons.length); e.code = 'persons'; e.found = kept.found; throw e; }
			} catch (e) {
				if (UmaVideoFrames.isAbortError(e)) throw e;
				list = await factorListImport(src, selOpts, ctrl.signal);
				if (!list) throw e;
			}
			if (!list && kept.keep.length < 3) list = await factorListImport(src, selOpts, ctrl.signal);
		}
		// 6人分の因子一覧は applyFactorList6 が親Aセット・親Bセットに入れて結合する。それ以外は取り込みを始めたセットに入れて結合する
		let stitched, doneText = null;
		if (list && list.type === 'list6') {
			const rect = capture ? lastCaptureArea : ((list.landscape && list.landscape.rect) || (src.landscape && src.landscape.rect));
			videoBusy.deep = false;   // 6人分は追加の直しをしない（段も出さない）
			videoBusy.fx = false;   // 6人分は自動の置き換えも通らないので、足さない
			({ stitched, doneText } = await applyFactorList6(list, rect, smallWas, clock));
		} else {
			if (list) {
				sel = list.sel;
				kept = { keep: sel.persons, dropped: false, partial: -1 };   // 因子一覧（1人分）は「一覧の最後まで写っていない」の知らせを出さない
				clock.lap('因子一覧の見分けと選び', selectTimeDetail(sel, clock.sec));
			}
			if (kept.dropped) devGeometry.push('[動画] 最後の人は1枚だけ（次の人の頭）なので外しました（' + sel.persons.length + '人 → ' + kept.keep.length + '人）');
			sel.persons = kept.keep;
			if (pcVideo && window.UmaPcCapture) { await UmaVideoFrames.untilAbort(UmaPcCapture.removePointer(src, sel, debug.track || [], ctrl.signal), ctrl.signal); clock.lap(videoText('video.mode.cursor')); }
			if (videoBusy.deep) {
				const n = sel.persons.length;
				const step = (pi, r) => { videoBusy.cursorAt = pi; renderVideoProgress(setIdx, 1 + n, (pi + r) / n, n); };
				step(0, 0);
				await UmaVideoFrames.untilAbort(UmaPcCapture.removePointerDeep(src, sel, debug.track || [], ctrl.signal, step), ctrl.signal);
				clock.lap(videoText('video.mode.cursor') + '（追加）');
			}
			if (videoBusy.fx) {
				// 元の画は変えず、直せる画素を覚えるだけ（結合画像を組み立てたあとに描く）
				const n = sel.persons.length;
				const step = (r) => { if (videoBusy) renderVideoProgress(setIdx, 1 + n, r, n); };
				step(0);
				const fx = await UmaVideoFrames.untilAbort(UmaEffectMode.remove(list ? list.source : src, sel, { signal: ctrl.signal, onProgress: step }), ctrl.signal);
				fxState = fx.ok ? 'on' : 'fail';
				clock.lap(videoText('video.mode.effect'));
			}
			// 因子一覧（1人分）は取り込みを始めたセットの親の欄に入れ、祖1・祖2 の欄は空にする（persons は1人なので下の「入らなかった枠」になる）
			[0, 1, 2].forEach(r => {
				const idx = setIdx * 3 + r;
				const p = sel.persons[r];
				// 入らなかった枠は空にする（前の画像を残さない）
				if (!p) { persons[idx].files = []; persons[idx].video = null; return; }
				const frames = p.files.slice();
				persons[idx].files = frames;
				// files は枠の並びとは別の配列にする（枠に足す・消すと、処理中の控え〔capturePersonImages〕の並びまで変わるため）
				persons[idx].video = { files: frames.slice(), shifts: p.shifts.slice(), uncertain: p.uncertain.slice(), still: (p.still || []).slice(), ages: p.ages ? p.ages.slice() : null, anchorY: p.anchorY, expanded: false };
				if (list) persons[idx].video.list = { type: 'list1', range: list.range };   // OCR の行の切り出し（processPersonImages）
			});
			videoPartial[setIdx] = !list && kept.partial >= 0 ? PERSON_LABELS[setIdx * 3 + kept.partial] : null;
			devGeometry.push('[動画] ' + PERSON_SETS[setIdx].label + (list ? ' の親（因子一覧）' : '') + ': ' + sel.persons.map(p => p.files.length).join('／') + '枚を入れました（置き換え・'
				+ Math.round(performance.now() - t0) + 'ms・確かでない継ぎ目 ' + sel.persons.map(p => p.uncertain.filter(Boolean).length).join('／') + '）'
				+ (!list && videoPartial[setIdx] ? '・' + videoPartial[setIdx] + ' は途中まで（次の人の頭が写っていない）' : ''));
			renderVideoProgress(setIdx, (videoBusy.deep || videoBusy.fx ? 2 : 1) + sel.persons.length, 1, sel.persons.length);
			clearVideoResult(setIdx);
			[0, 1, 2].forEach(r => renderPersonImageList(setIdx * 3 + r));
			// 自動の結合が終わるまで進捗の箱は「完了 100%」のまま残す。結合は取り消せないので「取り消す」は押せなくする
			const abortBtn = document.querySelector('#video-progress [data-video-act="abort"]');
			if (abortBtn) abortBtn.disabled = true;
			clock.lap('画像の一覧に入れる');
			stitched = await autoStitchVideoSet(setIdx);
			if (list && stitched) doneText = videoText('video.list.done1', { セット: PERSON_SETS[setIdx].label });
		}
		clock.lap('組み立て（結合画像）');
		lastVideoTimeLine = clock.line(capture ? '取り込み' : '動画');
		devGeometry.push(lastVideoTimeLine);
		// 隠しの入口だけ、6人分の取り込みの診断用の画の保存のボタンを出す
		if (list && list.type === 'list6' && UmaFactorList.TRIAL) showFactorListDiag(UmaFactorList.diagRecord(list, { capture, input, src, labels: PERSON_LABELS, log: devGeometry.slice(logFrom) }));
		// 動画・取り込みは組み立て（結合画像）が終わってから OCR のエンジンを先に用意する（取り込みの最中には持たない）
		if (window.UmaOcrPool) UmaOcrPool.prewarm(capture ? '取り込みの組み立てのあと' : '動画の組み立てのあと');
		document.getElementById('video-progress').remove();
		if (capture) clearCaptureStage(setIdx);
		if (doneText) showToast(doneText);
		if (window.UmaEffectMode && UmaEffectMode.trial()) UmaEffectMode.showTime(videoText('video.time.' + fxState, { 秒: ((performance.now() - t0) / 1000).toFixed(1) }));
		imported = list && list.type === 'list6' ? list.sets.map((g) => g.set) : [setIdx];
		return { ok: true, stitched };
	} catch (e) {
		clock.lap('止まった段');
		devGeometry.push(clock.line((capture ? '取り込み' : '動画') + '（止まった）'));
		const el = document.getElementById('video-progress');
		if (el) el.remove();
		if (capture) clearCaptureStage(setIdx);
		if (UmaVideoFrames.isAbortError(e)) {
			showToast(videoText('video.toast.cancel'));
			return { ok: false, aborted: true };
		}
		const capKind = capture && e && (e.capFail || { band: 'band', 'too-few': 'toofew' }[e.code]);
		if (!capKind) console.error(e);   // 取り込みの案内で知らせる失敗（窓が小さいなど）は不具合ではない
		devGeometry.push('[動画] 取り込めませんでした（code=' + (e && e.code) + '）: ' + (e && e.message));
		if (capKind) showCaptureFail(setIdx, capKind);
		else showVideoError(e);
		return { ok: false, error: capKind || (e && e.code) || 'error' };
	} finally {
		if (src && src !== input && typeof src.close === 'function') { try { src.close(); } catch (e) { /* 閉じられなくてもよい */ } }
		if (capture && window.UmaFactorList && UmaFactorList.TRIAL && input.info) factorListCaptureInfo = input.info();   // 診断の文
		if (capture) input.dispose();
		videoBusy = null;
		setVideoBusyUi(false);
		onVideoChosenEnd(imported);
	}
}

// 止まった: 処理の箱へ（上限のときは上に1行）。処理は動画と同じ onVideoChosen
function onCaptureStopped(setIdx, session, reason) {
	removeCaptureVideo();
	captureStage(setIdx).innerHTML = reason === 'limit' ? '<p class="cap-note" id="cap-note">' + escapeHtml(videoText('video.cap.limit')) + '</p>' : '';
	videoBusy = null;
	videoPending = { setIdx };
	onVideoChosen(session, { capture: true });
}

function setVideoBusyUi(on) {
	PERSON_SETS.forEach(set => { const w = document.getElementById('personset-' + set.id + '-wrap'); if (w) w.classList.toggle('video-busy', on); });
	document.querySelectorAll('[data-upload-mode-btn]').forEach(x => { x.disabled = on || !!busyBtnId || (factorSelectOn() && x.getAttribute('data-upload-mode-btn') === 'shot'); });
	document.querySelectorAll('.video-pick-btn, .video-capture-btn').forEach(x => { if (!x.closest('#fsel-wrap')) x.disabled = on; });
	document.querySelectorAll('.upload-set-clear > button:first-child').forEach(x => { x.disabled = on && !!(videoBusy && videoBusy.capture); });
	document.body.classList.toggle('cap-flow', on && !!(videoBusy && videoBusy.capture));
	updateProcessBtn();
}

/* 6人分の因子一覧の動画（部品は js/factor-list.js。スイッチ FACTOR_LIST_ENABLED が false の間は使わない）。
 * 取れたタブのセット（1人目→親Aセット・2人目→親Bセット）は3つの欄を空にしてから取れた人を入れ、
 * それぞれを結合して出す。写っていないタブのセットは変えない。知らせは結合画像ができたセットだけを言う。
 * rect … 横画面の切り出し（窓が小さいときの知らせ）。smallWas … 取り込む前の videoSmallWindow。
 * 戻り値 { stitched（結合画像が全部できたか）, doneText（知らせの文か null） }。取り込みの終わりの処理は呼び出し元の onVideoChosen */
async function applyFactorList6(list, rect, smallWas, clock) {
	smallWas.forEach((v, i) => { videoSmallWindow[i] = v; });
	list.sets.forEach(g => {
		[0, 1, 2].forEach(r => {
			const idx = g.set * 3 + r, p = g.persons[r];
			persons[idx].files = p ? p.files.slice() : [];
			persons[idx].video = p ? { files: p.files.slice(), shifts: [], uncertain: p.uncertain ? [true] : [], still: [], ages: null, anchorY: 0, expanded: false, list: { type: 'list6' } } : null;
		});
		// 一覧の最後まで写っていない人（セットごとに最後の1人まで）は、知らせ（video.warn.partial）を結合画像の上に出す
		const partial = g.persons.findIndex(p => p.partial);
		videoPartial[g.set] = partial >= 0 ? PERSON_LABELS[g.set * 3 + partial] : null;
		noteSmallWindow(g.set, rect);
		devGeometry.push('[動画] ' + PERSON_SETS[g.set].label + '（因子一覧・' + (list.people || 6) + '人分）: ' + g.persons.map(p => p.cards + '札').join('／') + 'を入れました（置き換え）' + (videoPartial[g.set] ? '・' + videoPartial[g.set] + ' は途中まで（一覧の終わりが写っていない）' : ''));
	});
	const first = list.sets[0];
	renderVideoProgress(first.set, 1 + first.persons.length, 1, first.persons.length);
	list.sets.forEach(g => {
		clearVideoResult(g.set);
		[0, 1, 2].forEach(r => renderPersonImageList(g.set * 3 + r));
	});
	const abortBtn = document.querySelector('#video-progress [data-video-act="abort"]');
	if (abortBtn) abortBtn.disabled = true;
	clock.lap('画像の一覧に入れる');
	const done = [];
	for (const g of list.sets) if (await autoStitchVideoSet(g.set)) done.push(g.set);
	let doneText = null;
	if (done.length === 2) doneText = videoText('video.list.done6both', { セット1: PERSON_SETS[done[0]].label, セット2: PERSON_SETS[done[1]].label });
	else if (done.length === 1) doneText = videoText('video.list.done6one', { セット: PERSON_SETS[done[0]].label });
	// 親Bセットに入ったら（親Bセットだけでも）、タブに未読の丸。親Bセットを見ているときは付けない
	if (list.sets.some(g => g.set === 1)) {
		factorListSetBDot = !(activePersonSet === 1 && !skillResultTab && !factorSelectOn());
		renderPersonSetTabs();
	}
	return { stitched: done.length === list.sets.length, doneText: doneText };
}

function expandVideoTile(personIdx) {
	const v = persons[personIdx].video;
	if (v) v.expanded = true;
	renderPersonImageList(personIdx);
}

// 利用者がその人の枠の画像を消す・足すをした。動画から来た印を外す（結合は stitchOnePerson に戻る）
function videoTouched(personIdx) {
	if (!persons[personIdx].video) return;
	persons[personIdx].video = null;
	// 途中までの人の知らせも、その人の枠を変えたら消す
	const si = Math.floor(personIdx / 3);
	if (videoPartial[si] === PERSON_LABELS[personIdx]) videoPartial[si] = null;
	// ③の中の結合画像も古くなるので外し、3列を出す
	clearVideoResult(Math.floor(personIdx / 3));
}

/* ============================================================
 * 段ごとの秒（開発ログの [時間] の行）
 * ============================================================ */

/* 段ごとの秒。開発ログに [時間] の行を1行出す。
 * lap(name) … 前の lap（なければ作った時）から今までを name の段として数える。name が無ければ数えずに起点だけ進める */
function makeStageClock() {
	const t0 = performance.now();
	let at = t0;
	const parts = [];
	const sec = (ms) => (ms / 1000).toFixed(1) + '秒';
	return {
		sec,
		lap(name, extra) { const now = performance.now(); if (name) parts.push(name + ' ' + sec(now - at) + (extra || '')); at = now; },
		note(text) { if (text) parts.push(text); },   // 秒を数えない段（OCR の内訳）
		line(head) { return '[時間] ' + head + ': ' + parts.concat(['合計 ' + sec(performance.now() - t0)]).join('・'); }
	};
}

/* OCR の [時間] の行の内訳。並べて読むと人ごとの時間が重なるので、エンジンの本数（先に用意していたか）・認識の回数と
 * エンジンの時間の合計・主のスレッドの整えの合計・人ごとの終わりの時刻（押してから）を出す。pool が null なら1本で順に読む */
function ocrTimeDetail(pool, prepMs, ends, sec) {
	const parts = [];
	if (pool) {
		parts.push('エンジン ' + pool.size() + '本（' + (pool.warm ? '先に用意していた' : '押してから用意') + '）');
		parts.push('認識 ' + pool.stats.recognize + '回（エンジンの時間の合計 ' + sec(pool.stats.recognizeMs) + (pool.stats.ordered ? '・うち画像全体 ' + pool.stats.ordered + '回は1本で順に' : '') + (pool.stats.failed ? '・失敗 ' + pool.stats.failed + '回' : '') + '）');
		parts.push('整える ' + sec(prepMs));
	} else {
		parts.push('エンジン 1本（今までの読み方）');
		parts.push('読み取り ' + sec(prepMs));
	}
	if (ends.length) parts.push('終わり ' + ends.join('／'));
	return parts.join('・');
}

// 選ぶ処理（selectFrames）の中の段（読む・選ぶ・取り直す。横画面では、くっきりした画を探す時間も）
function selectTimeDetail(sel, sec) {
	const tm = (sel && sel.tm) || {};
	return '（読む ' + sec(tm.sampleMs || 0) + '・選ぶ ' + sec(tm.selectMs || 0) + '・取り直す ' + sec(tm.grabMs || 0) + (tm.sharpMs ? '〔うち くっきりした画を探す ' + sec(tm.sharpMs) + '〕' : '') + '）';
}

/* ============================================================
 * 動画・取り込みの画のうち、OCR で読む所
 * ============================================================ */

/* 結合画像に1行も使わなかった動画・取り込みの画。一覧の下（継承の履歴）まで撮った画は、組み立ての末尾の切り方で
 * 結合画像に入らないのに、OCR が読むと「列 1本」になり、「列がちょうど2本でない画が1枚でもあれば、その人には印を付けない」に当たってしまう。
 * 組み立て（composePerson）の _sourcePlacements に1行も無い画を persons[].video.unusedFiles に控え、processPersonImages が OCR しない */
function videoUnusedFiles(files, canvas) {
	const used = new Set(((canvas && canvas._sourcePlacements) || []).filter(p => p.srcY1 > p.srcY0).map(p => p.fileIndex));
	return new Set(used.size ? files.filter((f, i) => !used.has(i)) : []);
}

// 結合画像のいちばん下を受け持った画と、その画で使った所の下端（元の画の y）。その下は一覧の末尾（組み立ての末尾の切り方）より下で、
// 継承の履歴などが写る（そのまま OCR すると「列 1本」になって印が付かないことがある）。無ければ null
function videoTailCut(files, canvas) {
	const pl = ((canvas && canvas._sourcePlacements) || []).filter(p => p.srcY1 > p.srcY0);
	if (!pl.length) return null;
	const last = pl.reduce((a, b) => (b.outY0 + b.srcY1 - b.srcY0 > a.outY0 + a.srcY1 - a.srcY0 ? b : a));
	// used … その画が結合画像に受け持った高さ（元の画の px。videoTailIsThin が使う）
	const used = pl.filter(p => p.fileIndex === last.fileIndex).reduce((s, p) => s + p.srcY1 - p.srcY0, 0);
	return files[last.fileIndex] ? { file: files[last.fileIndex], y: last.srcY1, used: used } : null;
}

// 結合画像のいちばん下を受け持った画が、結合画像に1行ぶんも受け持っていないか。受け持った高さが元の画の幅の 6%
// （1行の高さは幅の約 8%）未満なら、その画にしか写っていない行は無い。白で塗ったあとに行が取れないとき、画像全体を読まずに外す見分けに使う。
// 1行以上受け持った画は画像全体を読む（画像全体の読みが一覧の末尾の行を拾うことがあるため）
function videoTailIsThin(video, naturalW) {
	const tc = video && video.tailCut;
	return !!(tc && tc.used >= 0 && naturalW > 0 && tc.used < naturalW * 0.06);
}

// 結合画像のいちばん下を受け持った画で、使った所より下を白で塗る（cutNextPersonInVideoFrame と同じ塗り方）。戻り値: 塗ったか
function cutVideoTail(base, video, file, naturalH, diag) {
	const tc = video && video.tailCut;
	if (!tc || tc.file !== file || !(naturalH > 0)) return false;
	const y = Math.round(tc.y * base.height / naturalH);
	if (y >= base.height) return false;
	const ctx = base.getContext('2d');
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, y, base.width, base.height - y);
	diag.push('動画の画: 結合画像に使った所（y=' + y + '）より下を白で塗った（一覧の末尾より下）');
	return true;
}

function noteVideoUnusedFiles(v, files, canvas, label) {
	v.unusedFiles = videoUnusedFiles(files, canvas);
	v.tailCut = videoTailCut(files, canvas);
	if (v.unusedFiles.size) devGeometry.push('[動画] ' + label + ': 結合画像に1行も使わなかった画 ' + v.unusedFiles.size + '枚（' + files.filter(f => v.unusedFiles.has(f)).map(f => f.name).join('・') + '）は OCR と印の確かめから外します');
}

/* ============================================================
 * サムネイルの縮小画像
 * ============================================================ */

const PERSON_THUMB_W = 336;   // 表示（約 105px）の約3倍の画面でもぼやけない幅（168px ではぼやける）

async function makePersonThumbUrl(file) {
	const full = URL.createObjectURL(file);
	const img = new Image();
	let canvas = null;
	try {
		img.src = full;
		await img.decode();
		const w = img.naturalWidth, h = img.naturalHeight;
		if (!w || !h || w <= PERSON_THUMB_W) return full;
		canvas = document.createElement('canvas');
		canvas.width = PERSON_THUMB_W;
		canvas.height = Math.max(1, Math.round(h * PERSON_THUMB_W / w));
		const ctx = canvas.getContext('2d');
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
		if (!blob) return full;
		URL.revokeObjectURL(full);
		return URL.createObjectURL(blob);
	} catch (e) {
		return full;   // 読めない画像は元の File の URL（壊れた画像の表示になる）
	} finally {
		img.removeAttribute('src');
		if (canvas) canvas.width = canvas.height = 0;
	}
}

// どの枠（persons[].files）にも無くなった File の縮小画像の URL を手放す（消した画像・入れ替えた画像・クリアしたセット）
function releaseUnusedThumbs() {
	const live = new Set();
	persons.forEach((p) => p.files.forEach((f) => live.add(f)));
	for (const [file, t] of personThumbs) {
		if (live.has(file)) continue;
		personThumbs.delete(file);
		t.dead = true;
		if (t.url) URL.revokeObjectURL(t.url);
	}
}

function personThumb(file) {
	let t = personThumbs.get(file);
	if (!t) {
		t = { url: '', dead: false };
		t.ready = personThumbQueue = personThumbQueue.then(() => (t.dead ? '' : makePersonThumbUrl(file))).then((url) => {
			if (t.dead) { if (url) URL.revokeObjectURL(url); return ''; }   // 作っている間に枠から消えた
			t.url = url;
			return url;
		});
		personThumbs.set(file, t);
	}
	return t;
}

// 縮小画像の img の HTML。できていれば src を付け、まだなら data-thumb（thumbFiles の番号）だけ付けて後で入れる（fillPersonThumbs）
function personThumbImgHtml(file, thumbFiles, attrs) {
	const t = personThumb(file);
	if (t.url) return '<img src="' + t.url + '"' + attrs + ' />';
	thumbFiles.push(file);
	return '<img data-thumb="' + (thumbFiles.length - 1) + '"' + attrs + ' />';
}

function fillPersonThumbs(container, thumbFiles) {
	container.querySelectorAll('img[data-thumb]').forEach((img) => {
		const file = thumbFiles[Number(img.getAttribute('data-thumb'))];
		if (!file) return;
		personThumb(file).ready.then((url) => {
			if (url && img.isConnected) { img.src = url; img.removeAttribute('data-thumb'); }
		});
	});
}

/* ============================================================
 * 行を探す前の画の整えと、★の数え方
 * ============================================================ */

// 小窓（ウマ娘詳細）の外に写る左右の端の背景を白で塗る（大きさと座標は変えない。動画から取った画にも静止画にも掛ける）。
// 画面の全幅で写すと、小窓の外の背景が左右に約13pxずつ写る。背景が暗い場面（実測 灰色 約110。ホームの青空など）だと、
// detectSkillRows（common.js）の「暗い画素が横に12px以上の行＝文字帯」に一覧のどの行も当たり、行のすきまが消えて
// 数百pxの1本の帯になり、行の検出が止まる。端から続く「全体の半分以上の行で暗い」列だけを塗る
// （文字が縦に並んで半分を超える列は無い。背景が明るければ1列も当たらず、画は変わらない）。
// isVideo … 開発ログの文の頭に「動画の画:」を付けるか
function maskVideoFrameMargins(base, diag, isVideo) {
	const W = base.width, H = base.height;
	const gray = toGray(getPixels(base));
	const maxM = Math.round(W * 0.05);
	const isDark = (x) => { let n = 0; for (let y = 0; y < H; y++) if (gray[y * W + x] < DARK_LEVEL) n++; return n >= H * 0.5; };
	let left = 0, right = 0;
	while (left < maxM && isDark(left)) left++;
	while (right < maxM && isDark(W - 1 - right)) right++;
	if (!left && !right) return;
	const ctx = base.getContext('2d');
	ctx.fillStyle = '#fff';
	if (left) ctx.fillRect(0, 0, left, H);
	if (right) ctx.fillRect(W - right, 0, right, H);
	diag.push((isVideo ? '動画の画: ' : '') + '小窓の外の暗い端を白で塗った（左 ' + left + 'px・右 ' + right + 'px）');
}

// 固有スキル帯（青帯のすぐ下の、全幅でない緑帯）の範囲（青帯の上端〜緑帯の下端。上から順）。detectSkillRows（common.js）と同じ基準で探す
function uniqueSkillBandRanges(base) {
	const W = base.width, H = base.height;
	const imageData = getPixels(base);
	const green = greenMaskOf(imageData);
	const thickGreen = findRuns(rowCountsOf(green, W, H), Math.round(W * 0.12), 4, 0, H).filter(b => (b.b - b.a) >= H * 0.008);
	const blueBands = findRuns(rowCountsOf(blueMaskOf(imageData), W, H), Math.round(W * 0.08), 4, 0, H).filter(b => (b.b - b.a) >= H * 0.008);
	const gapLimit = Math.round(H * 0.02);
	const isWide = (g) => { const cc = colCountsOf(green, W, g.a, g.b); let n = 0; for (let x = 0; x < W; x++) if (cc[x] > 0) n++; return n / W > 0.7; };
	const out = [];
	blueBands.forEach(bb => { const g = thickGreen.find(x => x.a - bb.b >= 0 && x.a - bb.b <= gapLimit && !isWide(x)); if (g) out.push({ top: bb.a, mid: g.a, bottom: g.b }); });
	return out;
}

function uniqueSkillBandTops(base) { return uniqueSkillBandRanges(base).map(r => r.top); }

// 動画の画で、自分の固有スキル帯が画面の上へ流れ去ったあとに写る「次の人の固有スキル帯」から下を白で塗る。
// detectSkillRows は最初に見つけた固有スキル帯を自分のものとみなしてその下を読むので、塗らないと
// 自分の一覧の終わりの行（その画にしか写っていない行）を読まずに次の人の行を読む（または数行しかなく止まる）。
// 結合のために各人の画の最後に入れている「次の人の1枚目」も同じ形になる（塗らないと次の人のスキルが混ざる）。
// 自分の帯の位置は、1枚目（区画の頭＝自分の帯が写る画）の帯の位置から、選ぶ側のずれ（video.shifts）を引いて見込む。
// st … 人ごとの控え（1枚目の帯の位置）。戻り値: 塗ったか
function cutNextPersonInVideoFrame(base, video, k, st, diag) {
	const H = base.height;
	const tops = uniqueSkillBandTops(base);
	if (k === 0) { st.ownTop = tops.length ? tops[0] : null; return false; }
	if (st.ownTop == null || !tops.length) return false;
	const scale = base.height / st.naturalH;
	let moved = 0;
	for (let i = 0; i < k && i < video.shifts.length; i++) moved += video.shifts[i];
	const expected = st.ownTop - moved * scale;
	const tol = Math.round(H * 0.03);
	// いちばん上の帯が自分の帯の見込みの位置より下なら、それは次の人の帯（自分の帯は流れ去っている）
	if (tops[0] <= expected + tol) return false;
	const y = Math.max(0, tops[0] - Math.round(H * 0.004));
	const ctx = base.getContext('2d');
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, y, base.width, H - y);
	diag.push('動画の画: 次の人の固有スキル帯（y=' + tops[0] + '・自分の帯の見込み y=' + Math.round(expected) + '）から下を白で塗った');
	return true;
}

// 静止画でも、一覧を下まで送った画には「次の人の固有スキル帯」が写る。detectSkillRows は最初の帯を自分のものとみなしてその下を読むので、
// そのままだと自分の一覧の終わりの行を捨て、次の人の行を自分の行として読む。1枚目の帯と見比べて、違う人の帯なら、そこから下を白で塗る。
// 札の中の白い字と★の形で見比べる（札の色と並びは誰でも同じなので、画素の差では見分けられない）。青・赤の段（能力・適性の名前と★）と
// 緑の段（固有スキルの名前）を別々に比べ、低い方を取る（「スタミナ」「長距離」のように片方の段だけ同じ人は多い）
const BAND_MARK_W = 480, BAND_SAME_MIN = 0.88;
function bandMark(base, range) { return [bandPartMark(base, range.top, range.mid - 1), bandPartMark(base, range.mid, range.bottom)]; }
function bandLikeness(a, b) { return Math.min(bandPartLikeness(a[0], b[0]), bandPartLikeness(a[1], b[1])); }
function bandPartMark(base, top, bottom) {
	const h = Math.max(8, Math.round((bottom - top + 1) * BAND_MARK_W / base.width));
	const c = document.createElement('canvas');
	c.width = BAND_MARK_W; c.height = h;
	const ctx = c.getContext('2d', { willReadFrequently: true });
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(base, 0, top, base.width, bottom - top + 1, 0, 0, BAND_MARK_W, h);
	const d = ctx.getImageData(0, 0, BAND_MARK_W, h).data;
	// 札（青・赤・緑）の中の白い字だけを拾う: 近く（左右 8px）に色の濃い画素がある明るい画素
	const N = BAND_MARK_W * h, sat = new Uint8Array(N), ink = new Float32Array(N), out = new Float32Array(N);
	for (let i = 0, p = 0; i < N; i++, p += 4) if (Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2]) > 60) sat[i] = 1;
	for (let y = 0; y < h; y++) for (let x = 8; x < BAND_MARK_W - 8; x++) {
		const i = y * BAND_MARK_W + x, p = i * 4;
		if (d[p] > 200 && d[p + 1] > 130 && d[p + 2] < 110) { ink[i] = 1; continue; }   // ★の金色
		const mn = Math.min(d[p], d[p + 1], d[p + 2]);
		if (mn < 150) continue;
		let l = false, r = false;
		for (let k = 1; k <= 8; k++) { if (sat[i - k]) l = true; if (sat[i + k]) r = true; }
		if (l && r) ink[i] = Math.min(1, (mn - 150) / 80);
	}
	// 半画素のずれと圧縮の荒れで差が付かないよう、3×3 でならす
	let sum = 0;
	for (let y = 1; y < h - 1; y++) for (let x = 1; x < BAND_MARK_W - 1; x++) {
		const i = y * BAND_MARK_W + x;
		let v = 0;
		for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) v += ink[i + a * BAND_MARK_W + b] * (a ? 1 : 2) * (b ? 1 : 2);
		out[i] = v / 16; sum += out[i] * out[i];
	}
	return { ink: out, h: h, n: Math.sqrt(sum) };
}

// 0〜1。上下左右の小さなずれを許して、字の画どうしの近さ（余弦）のいちばん大きい値
function bandPartLikeness(a, b) {
	if (!a.n || !b.n) return 1;   // 字が写っていない帯は見分けられない。違う人とはみなさない
	let best = 0;
	for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
		let hit = 0;
		for (let y = Math.max(0, -dy); y < Math.min(a.h, b.h - dy); y++) {
			const p = y * BAND_MARK_W, q = (y + dy) * BAND_MARK_W + dx;
			for (let x = 3; x < BAND_MARK_W - 3; x++) hit += a.ink[p + x] * b.ink[q + x];
		}
		best = Math.max(best, hit / (a.n * b.n));
	}
	return best;
}

// st … 人ごとの控え（own＝1枚目の帯、ref＝行が取れた画の列の位置と行の高さ）。戻り値: 塗る前の下側の画（塗らなければ null）
function cutNextPersonInStill(base, k, st, diag) {
	const W = base.width, H = base.height, bands = uniqueSkillBandRanges(base);
	if (k === 0) { st.own = bands.length ? { mark: bandMark(base, bands[0]), y: bands[0].top, W: W, H: H } : null; return null; }
	if (!st.own || !bands.length) return null;
	// 自分の帯は、下へ送るほど上へ動く。1枚目より下にある帯は次の人の帯
	const lower = st.own.W === W && st.own.H === H && bands[0].top > st.own.y + H * 0.03;
	const like = bandLikeness(st.own.mark, bandMark(base, bands[0]));
	diag.push('静止画: いちばん上の固有スキル帯（y=' + bands[0].top + '）と1枚目の帯の近さ ' + like.toFixed(2) + (lower ? '（1枚目より下）' : ''));
	if (!lower && like >= BAND_SAME_MIN) return null;
	const y = Math.max(0, bands[0].top - Math.round(H * 0.004)), ctx = base.getContext('2d');
	const saved = { y: y, data: ctx.getImageData(0, y, W, H - y) };
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, y, W, H - y);
	return saved;
}

// 次の人の帯より上に自分の行が1〜2段しか残らない画（detectSkillRows は3段から）。同じ人のほかの画の列の位置・行の高さに合い、
// 下に★がある文字だけを行にする。戻り値は detectSkillRows と同じ形（無ければ null）
function detectRowsAboveCut(base, ref, cutY, diag) {
	const W = base.width, H = base.height;
	if (!ref || ref.W !== W || ref.H !== H) return null;
	const px = getPixels(base), dark = darkMaskOf(toGray(px), DARK_LEVEL), gold = goldMaskOf(px);
	// 一覧の上端（いちばん下の緑の帯＝「継承」のタブなど）
	const greens = findRuns(rowCountsOf(greenMaskOf(px), W, H), Math.round(W * 0.12), 4, 0, cutY).filter(b => (b.b - b.a) >= H * 0.008);
	const listTop = greens.length ? greens[greens.length - 1].b + Math.round(H * 0.004) : 0;
	const tol = Math.max(12, Math.round(W * 0.02)) * 1.5, gapX = Math.max(18, Math.round(W * 0.03)), pad = 4;
	const bands = findRuns(rowCountsOf(dark, W, H), Math.max(5, Math.round(W * 0.01)), Math.max(6, Math.round(H * 0.004)), listTop, cutY)
		.filter(b => { const h = b.b - b.a + 1; return h >= ref.rowH * 0.75 && h <= ref.rowH * 1.5; });
	const out = [], used = [];
	bands.forEach(b => {
		const hits = [];
		findRuns(colCountsOf(dark, W, b.a, b.b), 1, gapX, 0, W).forEach(r => {
			const col = ref.columnXs.findIndex(x => Math.abs(r.a - x) <= tol);
			if (col < 0 || r.b - r.a + 1 < Math.max(10, Math.round(W * 0.02))) return;
			const x1 = ref.columnXs[col + 1] === undefined ? W : ref.columnXs[col + 1] - Math.round(W * 0.03);
			if (!rowGoldRuns(gold, W, ref.columnXs[col], x1, b.b + 1, Math.min(cutY, b.b + ref.gap)).some(q => q.w >= W * 0.02)) return;
			const x = Math.max(0, r.a - pad), y = Math.max(0, b.a - pad);
			hits.push({ x: x, y: y, w: Math.min(W - x, r.b - r.a + 1 + pad * 2), h: Math.min(H - y, b.b - b.a + 1 + pad * 2), col: col, band: used.length });
		});
		if (hits.length) { used.push({ a: b.a, b: b.b }); out.push.apply(out, hits); }
	});
	if (!out.length) return null;
	diag.push('次の人の帯より上に残った ' + used.length + '段（' + out.length + '行）を、ほかの画の列の位置で切り出し');
	return { rows: out, columns: ref.columnXs.length, listTop: listTop, bands: used, columnXs: ref.columnXs, medGap: ref.gap };
}

// 右端のスクロールバーのつまみを白で塗る。
// つまみ（右端の幅約10px・灰色 約115 の縦の棒）の横の行はそれだけで暗い画素が約10px あり、行のすきまに
// 数画素の暗い点が重なると detectSkillRows（common.js）の「横に12px以上」に当たって2段が1本の帯につながり、
// 高さの条件で段ごと捨てられる（抜けた段の★は上の段の★に足される）。右端の帯（x≥0.9W）で、縦に 0.03H 以上
// 続く暗い画素の列だけを塗る（文字の列は縦にそれほど続かない）。戻り値: 塗る前の右端の帯（塗らなければ null）。
// 行が取れなかったときは、画全体を読む道の読みが変わらないよう、呼び出し側が restoreScrollbarThumb で戻す。
function maskScrollbarThumb(base, diag) {
	const W = base.width, H = base.height, x0 = Math.round(W * 0.9);
	if (x0 >= W) return null;
	const gray = toGray(getPixels(base));
	const minRun = Math.round(H * 0.03);
	const runs = [];
	for (let x = x0; x < W; x++) {
		let a = -1;
		for (let y = 0; y <= H; y++) {
			const dk = y < H && gray[y * W + x] < DARK_LEVEL;
			if (dk && a < 0) a = y;
			if (!dk && a >= 0) { if (y - a >= minRun) runs.push([x, a, y - a]); a = -1; }
		}
	}
	if (!runs.length) return null;
	const ctx = base.getContext('2d');
	const saved = { x: x0, data: ctx.getImageData(x0, 0, W - x0, H) };
	ctx.fillStyle = '#fff';
	const cols = new Set();
	runs.forEach(r => { ctx.fillRect(r[0], r[1], 1, r[2]); cols.add(r[0]); });
	diag.push('右端の縦に長い暗い列（スクロールバーのつまみ）を白で塗った（' + cols.size + '列）');
	return saved;
}

function restoreScrollbarThumb(base, saved, diag) {
	if (!saved) return;
	base.getContext('2d').putImageData(saved.data, saved.x, 0);
	diag.push('行が取れないので、つまみを塗る前の画に戻した');
}

// 行の★の数。computeRowStarCounts（common.js）と同じ範囲の取り方に、次の2つを足したもの。
//   - 金色の列の連なりのうち、幅 0.005W（最低 3px）未満のもの（星の縁が 2列のすきまで離れた切れ端）を★と数えない。
//     すきま 1列までを同じ★の続きとしてつなぐのは countGoldBlobs と同じ。
//   - 次の文字帯までが、すきまの中央値の 1.6 倍より遠い行（人の最後の段・段が抜けた上の段）は、★を数える範囲を
//     すきまの中央値までにする（次の人の青・赤の段や、下の段の★まで数えない）。reliable は変えない。
//   今は検査だけが呼ぶ（製品の★の数え方は下の置き場所の数え方）。
function countRowStarBlobs(mask, W, x0, x1, y0, y1) {
	x0 = Math.max(0, x0); x1 = Math.min(W, x1);
	if (x1 <= x0 || y1 <= y0) return 0;
	const colHas = new Uint8Array(x1 - x0);
	for (let y = y0; y < y1; y++) { const b = y * W; for (let x = x0; x < x1; x++) if (mask[b + x]) colHas[x - x0] = 1; }
	const minW = Math.max(3, Math.round(W * 0.005));
	const runs = [];
	for (let i = 0; i < colHas.length; i++) {
		if (!colHas[i]) continue;
		const last = runs[runs.length - 1];
		if (last && i - last[1] <= 2) last[1] = i; else runs.push([i, i]);
	}
	return Math.min(3, runs.filter(r => r[1] - r[0] + 1 >= minW).length);
}

// ★の置き場所で数える（連なりの数だけで数えると、速い動画で★の左下に写った指のエフェクト〔黄色い輪〕を3つ目の★と数える）。
//   - 画ごとに「きれいな★」（金色の列の連なりで、幅 0.022〜0.034W・縦の中心が文字帯の下端から すきまの中央値の 0.15〜0.40）
//     の位置から、★の置き場所3つ（列の左端から1つ目までの位置・間隔・★の幅）を推定する（estimateStarSlots）。
//   - 置き場所に重なる連なり（重なりが ★0.3個ぶん、または連なりの幅の6割）がある置き場所の数を★にする（countStarsInSlots）。
//     窓の下端で★の先だけ写った細い切れ端も、置き場所に重なれば数える。幅の下限（0.005W）はここでも使う。
//   - 推定できない画（きれいな★が4つ未満・間隔が取れない）は連なりの数（countRowStarBlobs と同じ）。
//   この節の終わりの computeRowStarCountsBySlots が使う。
function rowGoldRuns(mask, W, x0, x1, y0, y1) {
	x0 = Math.max(0, x0); x1 = Math.min(W, x1);
	const runs = [];
	if (x1 <= x0 || y1 <= y0) return runs;
	const top = new Int32Array(x1 - x0).fill(-1), bot = new Int32Array(x1 - x0).fill(-1);
	for (let y = y0; y < y1; y++) { const b = y * W; for (let x = x0; x < x1; x++) if (mask[b + x]) { const k = x - x0; if (top[k] < 0) top[k] = y; bot[k] = y; } }
	for (let i = 0; i < top.length; i++) {
		if (top[i] < 0) continue;
		const last = runs[runs.length - 1];
		if (last && i - last.b <= 2) { last.b = i; if (top[i] < last.yt) last.yt = top[i]; if (bot[i] > last.yb) last.yb = bot[i]; }
		else runs.push({ a: i, b: i, yt: top[i], yb: bot[i] });
	}
	return runs.map(q => ({ x0: x0 + q.a, x1: x0 + q.b, w: q.b - q.a + 1, yt: q.yt, yb: q.yb }));
}

// rows … [{ x0（列の左端）, col（列の番号）, bandB（文字帯の下端）, runs }]。推定できなければ null。s1Of は列ごとの1つ目の置き場所
// 列の左端は、画のわずかな違い（端末・圧縮）で印のある所まで広がり、★の間隔の半分ほどずれることがある。全部の列を1つの置き場所で数えると、その列の★が1つ多くなる
function estimateStarSlots(rows, W, medGap) {
	if (!(medGap > 0)) return null;
	const offs = [], ws = [], pitches = [], byCol = new Map();
	rows.forEach(r => {
		const clean = r.runs.filter(q => {
			const cy = ((q.yt + q.yb) / 2 - r.bandB) / medGap;
			return q.w >= W * 0.022 && q.w <= W * 0.034 && cy > 0.15 && cy < 0.4;
		});
		if (!byCol.has(r.col)) byCol.set(r.col, []);
		clean.forEach((q, k) => { offs.push(q.x0 - r.x0); byCol.get(r.col).push(q.x0 - r.x0); ws.push(q.w); if (k) pitches.push(q.x0 - clean[k - 1].x0); });
	});
	if (offs.length < 4 || !pitches.length) return null;
	const near = pitches.filter(p => p > W * 0.025 && p < W * 0.045);
	const pitch = near.length ? median(near) : median(pitches);
	const starW = median(ws);
	// 1つ目の置き場所: 位置を 3px ごとにまとめ、きれいな★の 15%（最低2つ）以上が集まる所のうち、いちばん左
	const firstOf = (list) => {
		const bins = new Map(), need = Math.max(2, list.length * 0.15);
		let s1 = null;
		list.forEach(o => { const k = Math.round(o / 3) * 3; bins.set(k, (bins.get(k) || 0) + 1); });
		bins.forEach((n, k) => { if (n >= need && (s1 === null || k < s1)) s1 = k; });
		return s1;
	};
	const s1 = firstOf(offs), s1Of = new Map();
	if (s1 === null) return null;
	// 1間隔ぶん違う列は、1つ目の★が読めていないだけなので、全体の置き場所のまま
	byCol.forEach((list, col) => { const own = list.length >= 4 ? firstOf(list) : null; if (own !== null && Math.abs(own - s1) < pitch * 0.75) s1Of.set(col, own); });
	return { s1: s1, s1Of: s1Of, pitch: pitch, starW: starW };
}

function countStarsInSlots(runs, x0, W, slots, col) {
	const minW = Math.max(3, Math.round(W * 0.005));
	const s1 = slots.s1Of.has(col) ? slots.s1Of.get(col) : slots.s1;
	let n = 0;
	for (let k = 0; k < 3; k++) {
		const a = x0 + s1 + k * slots.pitch - 2, b = a + slots.starW + 4;
		if (runs.some(q => q.w >= minW && Math.min(b, q.x1 + 1) - Math.max(a, q.x0) >= Math.min(slots.starW * 0.3, q.w * 0.6))) n++;
	}
	return n;
}

// 行ごとの★の数 [{ stars, reliable }]。★の置き場所で数える版（js/common.js の computeRowStarCounts に条件を2つ足した別のもの）
function computeRowStarCountsBySlots(baseCanvas, detection) {
	const W = baseCanvas.width, H = baseCanvas.height;
	const gold = goldMaskOf(getPixels(baseCanvas));
	const bands = detection.bands || [];
	const columnXs = detection.columnXs || [];
	const gaps = [];
	for (let i = 0; i + 1 < bands.length; i++) gaps.push(bands[i + 1].a - bands[i].b);
	const medGap = detection.medGap || (gaps.length ? median(gaps) : 0);
	const items = detection.rows.map(row => {
		const band = bands[row.band];
		if (!band) return null;
		const nextBand = bands[row.band + 1];
		const rowH = band.b - band.a + 1;
		const y0 = band.b + 1;
		let y1, reliable;
		if (nextBand) {
			// 次の文字帯が遠い行は、すきまの中央値まで
			y1 = (medGap > 0 && nextBand.a - band.b > medGap * 1.6) ? band.b + medGap : nextBand.a - 1;
			reliable = true;
		} else {
			y1 = band.b + (medGap > 0 ? medGap : Math.round(rowH * 2));
			reliable = false;
			if (y1 > H) y1 = H;
		}
		if (y1 <= y0) return null;
		const colX = columnXs[row.col];
		const nextColX = columnXs[row.col + 1];
		const x0 = (colX !== undefined) ? colX : row.x;
		const x1 = (nextColX !== undefined) ? (nextColX - Math.round(W * 0.03)) : W;
		return { x0: Math.max(0, x0), col: row.col, bandB: band.b, runs: rowGoldRuns(gold, W, x0, x1, y0, y1), reliable: reliable };
	});
	// 置き場所を推定できた画は置き場所で、できない画は連なりの数で
	const slots = estimateStarSlots(items.filter(it => it), W, medGap);
	const minW = Math.max(3, Math.round(W * 0.005));
	return items.map(it => {
		if (!it) return { stars: 0, reliable: false };
		const stars = slots ? countStarsInSlots(it.runs, it.x0, W, slots, it.col) : Math.min(3, it.runs.filter(q => q.w >= minW).length);
		return { stars: stars, reliable: it.reliable };
	});
}

// 一覧の一番上の段が、字の途中で一覧の端に切られているか。切られた段は、字のすぐ上で札の灰色の地も終わる（切られていない段は、札の地が字の上まで続く）
function topRowIsCut(base, rows) {
	const top = Math.min.apply(null, rows.map(r => r.y)), first = rows.filter(r => r.y < top + r.h / 2), up = Math.max(3, Math.round(base.height * 0.002));
	if (top - up < 0) return false;
	const ctx = base.getContext('2d', { willReadFrequently: true });
	const lum = (y, h, r) => {
		const d = ctx.getImageData(Math.max(0, Math.round(r.x)), y, Math.max(1, Math.round(r.w)), h).data, v = [];
		for (let i = 0; i < d.length; i += 4) v.push((d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8);
		return v.sort((a, b) => a - b);
	};
	return first.every(r => { const g = lum(Math.round(r.y), Math.max(1, Math.round(r.h)), r), above = lum(top - up, 1, r); return Math.abs(above[above.length >> 1] - g[Math.floor(g.length * 0.75)]) > 6; });
}

/* ============================================================
 * OCR の本体（1人分）
 * ============================================================ */
// 1人分の画像群を処理し、★情報つきのOCR行配列を返す
// video … 動画から取った画の控え（persons[].video）。その画だけ OCR の前に整える
async function processPersonImages(worker, files, labelPrefix, usePre, multi, wantPreview, video) {
	const videoState = {}, stillState = {};
	const lines = [];
	const skipped = [];
	// 足切りはしないが品質が推奨を下回った画像（利用者への注意表示用）
	const warned = [];
	// 結合画像に種類の枠・印を描くための行の座標（画像ごと・files と同じ並び）。
	// 行を検出できなかった画像・画質で飛ばした画像のところは null のまま残す。
	const geometry = files.map(() => null);
	const reads = [];   // 認識の頼み（画像・前処理の順）
	const glyphRows = [];   // 行を積んだ画（字の形での見比べ＝js/row-glyph.js に渡す）
	const retries = [];   // 因子一覧（6人分）の読み直しの頼み（読みの控えの配列になる Promise）
	const checkStop = () => { if (worker.stopped && worker.stopped()) throw new DOMException('読み取りをやめた', 'AbortError'); };
	for (let i = 0; i < files.length; i++) {
		if (window.UmaOcrPool && UmaOcrPool.gate) await UmaOcrPool.gate();
		checkStop();
		const file = files[i];
		const diag = [];
		let base = null, detection = null, img = null, cutNext = false, cutTail = false, cutStill = null;
		let listRange = null;   // 因子一覧（1人分）の動画の画の本文の帯（行の切り出しと★の数は js/factor-list.js）
		// 因子一覧（6人分）の分けた画は、画に付いた印（札の位置。import6）で読む。画を足し引きして video が消えても印は残る
		const six = (window.UmaFactorList && file.factorList6) || null;
		try {
			img = await loadImage(file);
			base = toBaseCanvas(img);
			diag.push('画像サイズ ' + base.width + '×' + base.height);
			// 枠・印を描くのに使う情報。行（rows）は検出できてから入れる。
			// 元画像へ戻す倍率は、行が取れなかった画像でも控えておく。
			geometry[i] = {
				rows: null, columnXs: null,
				scale: img.naturalWidth / base.width,
				naturalW: img.naturalWidth, naturalH: img.naturalHeight
			};
			// 結合画像に1行も使わなかった動画の画は OCR しない（videoUnusedFiles）。大きさだけ控え、行は無いままにする
			if (video && video.unusedFiles && video.unusedFiles.has(file)) {
				diag.push('→ 結合画像に1行も使わなかった画のため、OCR と印の確かめから外します（動画の画）');
				devGeometry.push('【' + labelPrefix + ' ' + file.name + '】\n  ' + diag.join('\n  '));
				continue;
			}

			// 画質による事前チェック（common.js参照）。SNS再共有や画像結合ツールを経由した
			// 画像は、辞書やしきい値を調整しても構造的に精度が出ないことを確認済み。
			// ただし「推奨を下回る」と「読めない」は別物なので、前者は警告にとどめて
			// OCRは実行し、後者（quality.ok===false）だけをスキップする。
			// 因子一覧（6人分）の分けた画は、ぼやけの下限だけ別の値（js/factor-list.js の quality6）
			const quality = six ? UmaFactorList.quality6(assessImageQuality(base)) : assessImageQuality(base);
			if (quality.sharpness !== null) {
				diag.push('鮮明度スコア ' + Math.round(quality.sharpness) + '（目安 ' + (six ? UmaFactorList.MIN_SHARPNESS6 : MIN_SHARPNESS_SCORE) + ' 以上）');
			}
			if (!quality.ok) {
				diag.push('→ 画質が基準未満のため対象外と判定し、OCRをスキップします');
				quality.reasons.forEach(r => diag.push('  ・' + r));
				devGeometry.push('【' + labelPrefix + ' ' + file.name + '】\n  ' + diag.join('\n  '));
				skipped.push({
					label: labelPrefix, name: file.name,
					reasons: quality.reasons, kinds: quality.rejectKinds,
					fromVideo: !!(video && video.files.indexOf(file) >= 0)   // 動画・取り込みの画（OCR のあとの知らせで名前を並べない）
				});
				continue;
			}
			if (quality.warnings.length > 0) {
				diag.push('→ 推奨品質は下回るが読み取りは可能と判断し、OCRを実行します');
				quality.warnings.forEach(r => diag.push('  ・' + r));
				warned.push({
					label: labelPrefix, name: file.name,
					reasons: quality.warnings, kinds: quality.warnKinds
				});
			}

			const vk = video ? video.files.indexOf(file) : -1;
			// 小窓の外の暗い端は静止画にも塗る（ホームの青空の上で撮った静止画でも、行の検出が止まる）。
			// 行が取れなかったときも塗る前に戻さない（塗るのは小窓の外の文字の無い列だけで、画像全体の読みにも要らない）
			maskVideoFrameMargins(base, diag, vk >= 0);
			if (vk >= 0) {
				videoState.naturalH = img.naturalHeight;
				cutTail = cutVideoTail(base, video, file, img.naturalHeight, diag);
				if (video.list && video.list.type === 'list1') {
					const bottom = cutTail ? Math.min(video.list.range.bottom, video.tailCut.y / img.naturalHeight) : video.list.range.bottom;
					listRange = { top: video.list.range.top, bottom: bottom };
				} else if (!video.list) cutNext = cutNextPersonInVideoFrame(base, video, vk, videoState, diag);
			} else if (!six && !video) cutStill = cutNextPersonInStill(base, i, stillState, diag);
			if (six) detection = UmaFactorList.detectRows6(base, file, img.naturalHeight, diag);
			else if (listRange) detection = UmaFactorList.detectRows(base, diag, listRange);
			else {
				let thumbSaved = maskScrollbarThumb(base, diag);
				detection = detectSkillRows(base, diag);
				// 帯より上に残った行が少ないと、列（3つ以上並ぶ所）が足りずに行を落とす。ほかの画の列の位置で切り出し直す
				if (cutStill && (!detection || (stillState.ref && detection.columnXs.length < stillState.ref.columnXs.length))) {
					detection = detectRowsAboveCut(base, stillState.ref, cutStill.y, diag) || detection;
					if (!detection) {
						// 帯より上に自分の行が無い画（次の人の一覧だけの画）は、塗らないで読む
						restoreScrollbarThumb(base, thumbSaved, diag);
						base.getContext('2d').putImageData(cutStill.data, 0, cutStill.y);
						cutStill = null;
						thumbSaved = maskScrollbarThumb(base, diag);
						detection = detectSkillRows(base, diag);
					}
				}
				if (cutStill) diag.push('静止画: 次の人の固有スキル帯から下（y=' + cutStill.y + '〜）は読まない');
				if (!detection) restoreScrollbarThumb(base, thumbSaved, diag);
				else if (!video && !detection.medGap) {
					const b = detection.bands, gaps = b.slice(1).map((x, n) => x.a - b[n].b);
					stillState.ref = { W: base.width, H: base.height, columnXs: detection.columnXs, rowH: median(b.map(x => x.b - x.a + 1)), gap: median(gaps) };
				}
			}
		} catch (err) {
			console.error(err);
			diag.push('画像の読み込みに失敗: ' + err);
			devGeometry.push('【' + labelPrefix + ' ' + file.name + '】\n  ' + diag.join('\n  '));
			continue;
		}

		let target, placements = [], rowStars = [];
		if (detection) {
			// rows / columnXs は toBaseCanvas() 後の座標。元画像へ戻す倍率は上で控えてある
			if (geometry[i]) {
				geometry[i].rows = detection.rows;
				geometry[i].columnXs = detection.columnXs;
				if (detection.list6) geometry[i].list6 = true;   // 札が1列（枠・印の置き場所が変わる）
			}
			if (detection.list6) rowStars = UmaFactorList.rowStars6(base, detection);   // 因子一覧（6人分）の画
			else if (listRange) rowStars = UmaFactorList.rowStars(base, detection, listRange);   // 因子一覧（1人分）の動画の画
			else rowStars = computeRowStarCountsBySlots(base, detection);
			const stacked = stackRowsWithMeta(base, detection.rows);
			target = stacked.canvas;
			placements = stacked.placements;
			glyphRows.push({ key: i, canvas: target, placements: placements, rows: detection.rows, rowStars: rowStars, name: file.name, topCut: topRowIsCut(base, detection.rows) });
			diag.push('→ ' + detection.rows.length + '行を切り出し、★を判定してOCRへ');
		} else if (six) {
			// 灰色の札の無い6人分の画（青・赤・固有の緑だけ）。画像全体を読むと固有スキルの名前などが混ざるので読まない
			diag.push('→ 灰色の札が無いため、この画は OCR しない（因子一覧）');
			devGeometry.push('【' + labelPrefix + ' ' + file.name + '】\n  ' + diag.join('\n  '));
			continue;
		} else if (cutNext) {
			// 次の人の帯から上に自分の行がほとんど無い画（次の人の1枚目など）。画像全体を読むと次の人のスキルが混ざるので読まない
			diag.push('→ 次の人の帯から上で行が取れないため、この画は OCR しない（動画の画）');
			devGeometry.push('【' + labelPrefix + ' ' + file.name + '】\n  ' + diag.join('\n  '));
			continue;
		} else if (cutTail && videoTailIsThin(video, img.naturalWidth)) {
			// 結合画像に使った所より下を白で塗ったあと（cutVideoTail）に行が取れず、結合画像にも1行ぶん受け持っていない画は、画像全体を読まない。
			// 読む行がほぼ残っていない画で、読むと能力の表などの無駄な文字が混ざり時間がのびる。行は無いままにする（印の確かめに当たらない）
			diag.push('→ 白で塗ったあとに行が取れず、結合画像に受け持った所も1行に満たない（' + video.tailCut.used + 'px）画のため、OCR と印の確かめから外します（動画の画）');
			devGeometry.push('【' + labelPrefix + ' ' + file.name + '】\n  ' + diag.join('\n  '));
			continue;
		} else {
			target = scaleCanvas(base, 1800);
			diag.push('→ 行検出に失敗。画像全体をOCRへ（この画像の★は判定できません）');
		}
		if (wantPreview) previewCanvases.push({ name: labelPrefix + ': ' + file.name, canvas: target });
		devGeometry.push('【' + labelPrefix + ' ' + file.name + '】\n  ' + diag.join('\n  '));

		// preprocessVariants（common.js）は multi のとき [二値化, 二値化の反転, 元の画像] を返す。
		// 反転は認識にかけない（14ケース＋劣化させた28ケースで、反転だけが当てた行・★は0。認識が約3分の1減る）。
		// common.js は変えずに、ここで2番目を落とす。スキルセット画面・めろっぷのいちばん上の段は3つのまま。
		const pre = usePre ? preprocessVariants(target, multi) : [target];
		const variants = pre.length === 3 ? [pre[0], pre[2]] : pre;
		// 池（js/ocr-pool.js）の worker なら、読みを列に積んで次の画像を整えに進む（列が 2×本数 に達したら空くまで待つ）。
		// 照合に渡す行の順が変わらないよう、行は下で「画像・前処理」の順に並べ直す。ふつうの worker（池を作れなかったとき・検査）は1回ずつ待つ
		for (let v = 0; v < variants.length; v++) {
			if (worker.room) await worker.room();
			// 画像全体の読み（行の検出に失敗した画）は、同じエンジンで前に読んだ画像全体に結果が左右されるので、池の「順に読む列」（1本が積んだ順に読む）へ
			const job = Promise.resolve().then(() => (!detection && worker.recognizeInOrder) ? worker.recognizeInOrder(variants[v]) : worker.recognize(variants[v])).then(res => ({ res: res }), err => ({ err: err }));
			// 画像全体（幅 1800 の大きな画）は読み終わりを待ってから次へ（大きな画を1枚ずつ持つ。スマホのメモリのため）
			if (!worker.prepared || !detection) await job;
			reads.push({ job: job, file: file, i: i, detection: detection, placements: placements, rowStars: rowStars });
		}
		// 因子一覧（6人分）の画は、1回目の読みで名前が決まらなかった灰色の札だけを大きくして読み直す（js/factor-list.js の retry6）
		if (detection && detection.list6) {
			const retry = UmaFactorList.retry6({
				first: reads.slice(reads.length - variants.length), base: base, detection: detection, rowStars: rowStars, file: file, imageKey: i, worker: worker,
				known: factorListKnownName()
			}).then((got) => { if (got.rows.length) devGeometry.push('【' + labelPrefix + ' ' + file.name + '】読み直した灰色の札 ' + got.rows.length + '／' + detection.rows.length + '枚（因子一覧）'); return got.reads; },
				(err) => { console.error('OCR retry failed: ' + file.name, err); return []; });
			if (!worker.prepared) await retry;
			retries.push(retry);
		}
	}
	if (worker.prepared) worker.prepared();   // この人の整えが終わった（呼び出し元は次の人の整えに進む）
	if (window.UmaRowGlyph && glyphRows.length) UmaRowGlyph.prepare();   // 読み終わりを待つ間に済ませる（待たない）
	for (const p of retries) reads.push.apply(reads, await p);
	for (const r of reads) {
		const got = await r.job;
		checkStop();
		try {
			if (got.err) throw got.err;
			const res = got.res;
			if (r.detection) {
				const rawLines = extractLinesWithBBox(res.data);
				// 第2引数以降で「どの画像のどの行から来たOCR行か」を持たせる。
				// 同じ画像を前処理違いで読み直した結果は同じ rowKey になり、
				// 判定側が「同じ項目の読み直し」と「別の項目」を区別できる。
				const withStars = attachStarsToLines(rawLines, r.placements, r.rowStars, r.i);
				lines.push.apply(lines, withStars);
			} else {
				const rawLines = extractLines(res.data).map(l => Object.assign({}, l, { stars: null, starsReliable: false, rowKey: null }));
				lines.push.apply(lines, rawLines);
			}
		} catch (err) {
			console.error('OCR failed: ' + r.file.name, err);
		}
	}
	// どの読みも名前そのものに当たらなかった行を、字の形で決める
	let settled = lines;
	if (window.UmaRowGlyph && glyphRows.length) {
		try {
			const got = await UmaRowGlyph.settle(lines, glyphRows);
			settled = got.lines;
			if (got.checked) devGeometry.push('【' + labelPrefix + ' 字の形】見比べた行 ' + got.checked + '・決まった行 ' + got.picked.length + '（' + Math.round(got.ms) + 'ms）' +
				got.picked.map(p => '\n  ' + p.rowKey + ' ' + p.name + '（' + p.m.toFixed(2) + '） ← ' + (p.was.join('／') || '読みなし')).join(''));
		} catch (err) { console.error('row glyph failed', err); }
	}
	return { lines: settled, skipped: skipped, warned: warned, geometry: geometry };
}

/* ============================================================
 * 処理中のボタン
 *
 * OCR・結合の進み具合（文・％・帯）は、押したボタンの中に出す。文は setProgress・setStitchProgress に渡したもの。
 * 押したボタンは disabled にしない（共通の .uma-btn:disabled で灰に変わるため）。aria-disabled で押せないことを示し、多重の実行は
 * busyBtnId と各ページの処理中の印（stitchInProgress など）が防ぐ。下の欄のほかのボタンは disabled にする。
 * ボタンの元の中身（アイコンと文の span）は消さずに隠し、後ろに足す（applyUploadMode が '#process-stitch-btn span' の文を書き換えるため）
 * ============================================================ */

const BUSY_SPIN_SVG = '<svg class="ocr-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>';

function lockBusyButtons() {
	if (!busyBtnId) return;
	document.querySelectorAll('#upload-bar .upload-bar-in > .uma-btn').forEach(b => { b.disabled = b.id !== busyBtnId; });
}

/** id のボタンを処理中の表示に切り替える。ほかのボタンがもう処理中なら何もしない（false） */
function startBtnBusy(id) {
	const btn = document.getElementById(id);
	if (!btn || busyBtnId) return false;
	busyBtnId = id;
	const h = Math.round(btn.getBoundingClientRect().height);
	btn.dataset.idleClass = btn.className;
	btn.className = 'uma-btn uma-btn--primary uma-btn--lg ocr-busy' + (btn.classList.contains('w-full') ? ' w-full' : '');
	if (h > 0) btn.style.height = h + 'px';   // 高さは切り替える前のまま（固定の欄の高さを変えない）
	const box = document.createElement('span');
	box.className = 'ocr-busy-in';
	box.innerHTML = '<span class="ocr-busy-row"><span class="ocr-busy-label">' + BUSY_SPIN_SVG + '<span class="ocr-busy-text" data-busy-text></span></span><span class="ocr-busy-pct" data-busy-pct>0%</span></span>'
		+ '<span class="ocr-busy-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-busy-track><span class="ocr-busy-fill" data-busy-fill style="width:0%"></span></span>';
	btn.appendChild(box);
	btn.disabled = false;
	btn.setAttribute('aria-disabled', 'true');
	btn.setAttribute('aria-busy', 'true');
	lockBusyButtons();
	syncUploadModeDisabled();
	return true;
}

function setBusyProgress(ratio, label) {
	const btn = busyBtnId ? document.getElementById(busyBtnId) : null;
	const box = btn ? btn.querySelector('.ocr-busy-in') : null;
	if (!box) return;
	const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
	box.querySelector('[data-busy-text]').textContent = label;
	box.querySelector('[data-busy-pct]').textContent = pct + '%';
	box.querySelector('[data-busy-fill]').style.width = pct + '%';
	box.querySelector('[data-busy-track]').setAttribute('aria-valuenow', String(pct));
}

/** 処理中の表示を元のボタンに戻す（disabled は呼び出し元が updateProcessBtn で決める） */
function endBtnBusy() {
	const btn = busyBtnId ? document.getElementById(busyBtnId) : null;
	busyBtnId = null;
	syncUploadModeDisabled();
	if (!btn) return;
	const box = btn.querySelector('.ocr-busy-in');
	if (box) box.remove();
	// 戻すときも色をすぐ切り替える（共通の .uma-btn の色の移り変わりの間、白い字が淡い地に乗らないように）
	btn.style.transition = 'none';
	if (btn.dataset.idleClass) btn.className = btn.dataset.idleClass;
	delete btn.dataset.idleClass;
	btn.style.height = '';
	void btn.offsetWidth;
	btn.style.transition = '';
	btn.removeAttribute('aria-disabled');
	btn.removeAttribute('aria-busy');
}

// OCR の進み具合。押したボタンの中に出す
function setProgress(ratio, label) { setBusyProgress(ratio, label); }

// 結合の進み具合。押したボタンの中に出す（「画像を更新」〔引き出しの中〕のときは出す先のボタンが無いので出さない）
function setStitchProgress(ratio, label) { setBusyProgress(ratio, label); }

/* ============================================================
 * スキルの照合の結果
 * ============================================================ */

/* 照合結果のいちばん上の1行。OCR のあとに対象のスキルか画像を変えると出し、OCR をやり直すか、変えたものを元に戻すと消える。
   ページの側にある値を読む: ocrSkillsKey()（今の対象のスキル）・resultStaleSkillText()（スキルを変えたときの文。知らせることが無ければ空） */
let ocrBasis = null;   // 今出ている照合結果を読んだときの { files: 人ごとの画像の並び, skills: 対象のスキル }

function setOcrBasis(files, skills) {
	ocrBasis = { files: files, skills: skills };
	syncResultStaleNote();
}

function syncResultStaleNote() {
	const el = document.getElementById('result-stale-note');
	if (!el) return;
	const text = !ocrBasis ? '' : ((ocrSkillsKey() !== ocrBasis.skills && resultStaleSkillText())
		|| (sameFileLists(persons.map(p => p.files), ocrBasis.files) ? '' : '画像を変えました。もう一度OCRをすると反映されます。'));
	if (el.textContent !== text) el.textContent = text;
	el.hidden = !text;
}

/* ------------------------------------------------------------
 * 最後の照合結果の控え
 *   iPhone の Safari は、ほかのアプリから戻ったときにページを読み直すことがある。照合が終わるたびに結果を IndexedDB に控え、開いたときに表を戻す。
 *   - 控えは PAGE_KEY ごとに1つ。画像・結合画像は入れない。形が変わったら LAST_RESULT_VER を上げる（違う版の控えは使わない）。
 *   - 控えられない・読めないとき（プライベートモードなど）は、何もしない。
 *   - 中身はページの側が決める: lastResultData()（控えるもの。無ければ null）・restoreLastResult()（戻す）
 * ------------------------------------------------------------ */
const LAST_RESULT_DB = 'uma-last-result';
const LAST_RESULT_VER = 1;
function lastResultTx(mode, fn) {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open(LAST_RESULT_DB, 1);
		open.onupgradeneeded = () => { open.result.createObjectStore('results'); };
		open.onerror = () => reject(open.error);
		open.onsuccess = () => {
			const db = open.result;
			let req = null;
			try {
				const tx = db.transaction('results', mode);
				req = fn(tx.objectStore('results'));
				tx.oncomplete = () => { db.close(); resolve(req.result); };
				tx.onabort = tx.onerror = () => { db.close(); reject(tx.error); };
			} catch (e) { db.close(); reject(e); }
		};
	});
}
async function saveLastResult() {
	try {
		const data = lastResultData();
		if (data) await lastResultTx('readwrite', s => s.put(Object.assign({ v: LAST_RESULT_VER }, data), PAGE_KEY));
	} catch (e) { console.warn('[' + PAGE_NAME + '] 照合結果を控えられませんでした', e); }
}
/** 控え。無い・版が違う・読めないときは null */
async function loadLastResult() {
	try {
		const d = await lastResultTx('readonly', s => s.get(PAGE_KEY));
		return d && d.v === LAST_RESULT_VER ? d : null;
	} catch (e) { return null; }
}

/** 結合の結末を1つの文にする（トースト用） */
function stitchOutcomeText(anySuccess, anyFailure) {
	if (!anySuccess) return '画像を結合できませんでした';
	return anyFailure ? '一部のセットは結合できませんでした' : '画像を結合しました';
}

/** 「保存するときの名前」の欄は、結合画像が1枚でもあるときだけ出す（エラーの帯だけのときは出さない） */
function syncStitchNameWrap() {
	const wrap = document.getElementById('stitch-name-wrap');
	if (wrap) wrap.hidden = !document.querySelector('#stitch-result-content img');
}

// 照合の結果を、画の行（rowKey）→ その行で決まったスキル名の Set の形にする
function skillsByRowKey(res, lines) {
	const at = new Map();
	Object.keys(res.skillSources || {}).forEach(name => {
		(res.skillSources[name] || []).forEach(i => {
			const k = lines[i] && lines[i].rowKey;
			if (!k) return;
			if (!at.has(k)) at.set(k, new Set());
			at.get(k).add(name);
		});
	});
	return at;
}

/* ------------------------------------------------------------
 * 3文字の名前の行の後処理（照合に渡す写しと、照合のあとの拾い直し）
 *   3文字の名前は1字違いまでしか許さず（common.js の allowedDistance）、1字違いでも信頼度が低い読み（CONF_THRESHOLD 未満）は捨てる。
 *   画数の多い字が続く名前は、2字の読み違いか信頼度のどちらかで、写っている行が抜ける。
 * ------------------------------------------------------------ */
// 「匹」「狼」の読み違いの字。左の字は、収録しているどの名前にも使われていない字だけにする（使われている字を足すと、その名前が読めなくなる）
const SHORT_NAME_CHAR_FIXES = [[/[医匿囚區]/g, '匹'], [/[鍋鵜獄狸鵠]/g, '狼']];
/** 照合に渡す行の写し。直す字が無ければ、渡された行をそのまま返す（読んだ行は書き換えない） */
function fixShortNameChars(line) {
	const before = String(line.text == null ? '' : line.text);
	const text = SHORT_NAME_CHAR_FIXES.reduce((t, f) => t.replace(f[0], f[1]), before);
	return text === before ? line : Object.assign({}, line, { text: text });
}

/**
 * どの名前にも当たらなかった行を、3文字の名前から拾い直す。採る行の配列 [{ name, indexes, rowKey, how }] を返す（res には足さない）。
 *   候補 … (あ) どれかの読みと1字違いまでの名前
 *          (い) 2つ以上ある読みのどれから見ても、2字違いまででいちばん近い、ただ1つの名前
 *          （2字違いというだけの名前は候補にしない。「小回り○」の行の崩れた読みに、別の3文字の名前が当たる）
 *   (1) 同じ画のすぐ上・すぐ下の行が決まっていれば、ゲーム内の並びの間に入る候補が1つだけのときに採る。
 *   (2) 上下のどちらかが分からない行は、(あ) と (い) の両方に当たる名前だけを採る。分かっている側の並びと食い違う名前は採らない。
 *   信頼度は見ない（低い信頼度で捨てられた行を拾うため）。
 * index … 照合の辞書 [{ raw, norm }]。matchedAt … 照合で決まった行（skillsByRowKey）。taken … もう拾い直した行の rowKey の Set。
 * compareOrder(a, b) … ゲーム内の並びで a が先なら負。どちらかの並びが分からなければ null
 */
function pickThreeCharRows(res, lines, index, matchedAt, taken, compareOrder) {
	const names = index.filter(s => s.norm && (s.norm.length === 2 || s.norm.length === 3));   // 2文字の名前は、競り合う候補として数えるだけ（採らない）
	const assigned = skillsByRowKey(res, lines);
	const rows = new Map();
	lines.forEach((l, i) => {
		if (!l || !l.rowKey || assigned.has(l.rowKey) || taken.has(l.rowKey)) return;
		const norm = normalizeText(l.text);
		if (norm.length < 2 || norm.length > 5) return;
		if (!rows.has(l.rowKey)) rows.set(l.rowKey, []);
		rows.get(l.rowKey).push({ index: i, norm: norm });
	});
	const nameAt = (img, row) => {
		const set = matchedAt.get(img + ':' + row);
		return set && set.size === 1 ? set.values().next().value : null;
	};
	const nearest = (norm) => {
		let min = 3, hits = [];
		index.forEach(s => {
			const d = s.norm ? levenshtein(norm, s.norm) : 3;
			if (d < min) { min = d; hits = [s]; } else if (d === min && d < 3) hits.push(s);
		});
		return hits.length === 1 ? hits[0] : null;
	};
	const picks = [];
	rows.forEach((reads, key) => {
		const m = /^(\d+):(\d+)$/.exec(String(key));
		if (!m) return;
		const first = reads.length >= 2 ? nearest(reads[0].norm) : null;
		const agreed = first && first.norm.length === 3 && reads.every(r => nearest(r.norm) === first) ? first : null;
		const near = (s) => reads.some(r => levenshtein(r.norm, s.norm) <= 1);
		const cands = names.filter(s => s === agreed || near(s));
		if (!cands.length) return;
		const up = nameAt(m[1], Number(m[2]) - 1), down = nameAt(m[1], Number(m[2]) + 1);
		const placed = cands.map(s => ({ s: s, a: up === null ? null : compareOrder(up, s.raw), b: down === null ? null : compareOrder(s.raw, down) }))
			.filter(p => !(p.a !== null && p.a >= 0) && !(p.b !== null && p.b >= 0));
		const between = placed.filter(p => p.a !== null && p.b !== null);
		let got = null, how = '';
		if (between.length) {
			if (between.length === 1 && between[0].s.norm.length === 3) { got = between[0].s; how = '3文字の名前→並び'; }
		} else if (agreed && near(agreed) && placed.some(p => p.s === agreed)) {
			got = agreed;
			how = '3文字の名前→読みの一致';
		}
		if (!got) return;
		picks.push({ name: got.raw, indexes: reads.filter(r => levenshtein(r.norm, got.norm) <= 2).map(r => r.index), rowKey: key, how: how });
	});
	return picks;
}

/* ============================================================
 * 結果の表・開発ログ・コピー
 * ============================================================ */

// 結果のある人の番号
function activePersonIndexes() {
	return PERSON_LABELS.map((_, i) => i).filter(i => personResults[i]);
}

// 結果を読んだときの対象のスキル。あとから足したスキルは読んでいないので、表とコピーに出さない（null＝絞らない）
let resultSkillSet = null;
function resultSkillList() {
	const held = typeof heldSkillList === 'function' ? heldSkillList() : null;   // UmaStar で②が空のとき
	if (held) return held;
	return resultSkillSet ? skillList.filter(s => resultSkillSet.has(s)) : skillList;
}

// 表示中の列（used 内の各 personIdx）について、色相と「セットの境目に区切り線を入れるか」を計算する。見出しと本体の両方で同じ決まりを使い、
// 親Aセット＝青系統／親Bセット＝赤系統の帯として見分けられるようにする。色相を色に直すのは各ページ（HUE_CLASS／HUE_HEX）
function buildColumnMeta(used) {
	let prevSetIdx = null;
	return used.map(i => {
		const hue = PERSON_COLORS[i];
		const setIdx = Math.floor(i / 3);
		const boundary = prevSetIdx !== null && setIdx !== prevSetIdx;
		prevSetIdx = setIdx;
		return { idx: i, hue: hue, boundary: boundary };
	});
}

// 2人分以上の結果が並ぶ場合にのみ「★合計」列を出す（1人だけならその人の★数と同じになり冗長なため）。
// ヘッダー・本体テーブル・「該当なし」時のcolspan計算で共通して使う。
function shouldShowTotalColumn(used) {
	return used.length >= 2;
}

function updateFilterLabels(used) {
	const foundBtn = document.getElementById('filter-found');
	const notFoundBtn = document.getElementById('filter-not-found');
	if (used.length <= 1) {
		foundBtn.textContent = '検出のみ';
		notFoundBtn.textContent = '未検出のみ';
	} else {
		foundBtn.textContent = '検出あり';
		notFoundBtn.textContent = '全員未検出';
	}
}

// 人のマスのスマホの塗り。未検出と★0は塗りなし・★不明は斜線・★1〜3は3段（色は各ページの CSS。UmaStar は緑・UmaExam は青）
function heatClass(stars) {
	if (stars === null) return 'hmu';
	return stars ? 'hm' + stars : 'hm0';
}

function heatNumber(stars) {
	if (stars === null) return '?';
	return stars ? String(stars) : '';
}

function starBadge(stars) {
	if (stars === undefined) {
		return '<span class="text-slate-300 text-xs">−</span>';
	}
	if (stars === null) {
		// スキルは見つかったが★の数を確定できなかった（要手入力）
		return '<span class="text-amber-600 text-xs font-bold" title="スキルは検出できましたが★の数を確定できませんでした">?</span>';
	}
	return '<span class="star-cell text-amber-500">' + '★'.repeat(stars) + '</span>' +
		'<span class="star-cell text-slate-300">' + '★'.repeat(3 - stars) + '</span>';
}

function formatEntry(u) {
	const confStr = (u.conf !== null && u.conf !== undefined) ? ' conf=' + Math.round(u.conf) : '';
	const bestStr = u.best ? '  → 候補: ' + u.best + '（距離' + u.dist + ' / ' + u.reason + '）' : '  → ' + u.reason;
	return '    "' + u.text + '"' + confStr + '\n      正規化: ' + u.norm + '\n     ' + bestStr;
}

// resolveTiedCandidates() が記録した診断情報（common.js参照）を人間が読める形に整形する。
// 「曖昧タイがなぜ解決した/しなかったか」を、rowKeyの有無まで含めて確認できるようにする。
function formatAmbiguousEntry(u) {
	const rowKeyStr = u.rowKey ? ('rowKey=' + u.rowKey) : 'rowKey=なし（bbox取得失敗の可能性）';
	const lines = ['    "' + u.text + '"' + (u.norm ? ' / 正規化: ' + u.norm : '') + ' / ' + rowKeyStr];
	lines.push('      タイ候補: ' + u.tied.join(' / '));
	if (u.source === 'キャッシュ再利用') {
		lines.push('      判定: 同じ誤読文字列の絞り込み結果を再利用 → ' + (u.resolved || '(解決できず)'));
	} else {
		(u.candidates || []).forEach(c => {
			if (!c.alreadyDetected) {
				lines.push('      候補「' + c.raw + '」: 未検出のため生存');
				return;
			}
			const checkStr = (c.checks || []).map(ck =>
				'this=' + (ck.thisRowKey || 'null') + ' / other=' + (ck.otherRowKey || 'null') + ' → ' + (ck.result ? '別行と断定' : '断定できず')
			).join(' , ');
			lines.push('      候補「' + c.raw + '」: 検出済み（' + (c.provablyOther ? '別行と断定→除外' : '別行と断定できず→残存') + '） [' + checkStr + ']');
		});
		lines.push('      生存候補: ' + (u.survivors && u.survivors.length ? u.survivors.join(' / ') : 'なし'));
		lines.push('      結果: ' + (u.resolved ? '「' + u.resolved + '」に確定' : '解決できず（曖昧のまま）'));
	}
	// 同じ行の別の読みで決まっていて、並び・字の形を見なかった行（pickTiedRowsByGameOrder）
	if (u.bySameRow) lines.push('      同じ行の別の読みで決まっている（' + u.bySameRow.join(' / ') + '）');
	// 照合のあとの並びでの拾い直し（pickTiedRowsByGameOrder）
	if (u.byOrder) {
		lines.push('      並び: 上 ' + (u.byOrder.up || 'なし') + ' / 下 ' + (u.byOrder.down || 'なし') + (u.byOrder.adjacent ? '' : '（となりの行でない）') + ' / 間の候補 ' + (u.byOrder.inRange.length ? u.byOrder.inRange.join(' / ') : 'なし')
			+ ' → ' + (u.byOrder.picked ? '「' + u.byOrder.picked + '」に確定' : '決まらない'));
	}
	// 並びで決まらないときの字の形（pickTiedByLastCharShape）
	if (u.byShape) {
		lines.push('      字の形: 最後の字 ' + (u.byShape.last || 'なし') + ' → 候補 ' + (u.byShape.matched.length ? u.byShape.matched.join(' / ') : 'なし')
			+ '（' + (u.byShape.candidates.length ? u.byShape.candidates.join(' / ') : 'なし') + ' の中）'
			+ ' → ' + (u.byShape.picked ? '「' + u.byShape.picked + '」に確定' : '決まらない'));
	}
	return lines.join('\n');
}

// 戻り値: コピーできたか
function legacyCopy(el) {
	try { el.select(); return document.execCommand('copy'); } catch (e) { return false; }
}

function showCopyFailed() { showToast('コピーできませんでした', 'warn'); }

// 戻り値: 数値=★の数 / null=検出できたが★を計測できなかった / undefined=未検出
function starsFor(personIdx, skill) {
	const res = personResults[personIdx];
	if (!res) return undefined;
	// UmaStar は、読めたスキルを全部持っている（personAll）ので、読んだあとに②を変えても数えられる
	const all = typeof personAll !== 'undefined' ? personAll[personIdx] : null;
	if (all) return Object.prototype.hasOwnProperty.call(all.names, skill) ? all.names[skill] : undefined;
	if (!res.detectedSkills.has(skill)) return undefined;
	const s = res.skillStars[skill];
	return (s === null || s === undefined) ? null : s;
}

function renderPreview() {
	const wrap = document.getElementById('preview-wrap');
	const box = document.getElementById('debug-preview');
	box.innerHTML = '';
	if (!previewCanvases.length) { wrap.classList.add('hidden'); return; }
	previewCanvases.forEach(p => {
		const label = document.createElement('p');
		label.className = 'text-xs text-slate-500 font-mono';
		label.textContent = p.name;
		box.appendChild(label);
		box.appendChild(p.canvas);
	});
	wrap.classList.remove('hidden');
}

function updateCopyLabels(used) {
	const btnLabel = document.getElementById('copy-btn-label');
	const title = document.getElementById('copy-title');
	const hint = document.getElementById('copy-hint');
	// ボタンのラベルは、何がコピーされるかを言い切る（コピーする中身は画面に出さないので、
	// ボタンの文字だけで分かる必要がある）。
	btnLabel.textContent = used.length <= 1 ? '★の数をコピー' : '★の数をコピー（' + used.length + '列）';
	if (title) title.textContent = used.length <= 1
		? 'スプレッドシート貼り付け用データ'
		: 'スプレッドシート貼り付け用データ（' + used.length + '列）';
	const names = used.map(i => PERSON_LABELS[i]).join('・');
	hint.textContent = used.length <= 1
		? '※' + names + 'の★の数です。スキル名は含みません'
		: '※' + names + 'の★の数（タブ区切り）。スキル名は含みません';
	// コピーする中身の欄は画面に出さないので、この説明の行き場がボタンの title しかない
	const copyBtn = document.getElementById('result-copy-btn');
	if (copyBtn) copyBtn.title = hint.textContent.replace(/^※/, '');
}

/* ★の数（タブ区切り）をコピーする。値は #copy-data が持つ（新UIでは画面に出さない）。
   execCommand は画面に出ている要素にしか効かないため、値を直接クリップボードへ渡す。
   古いブラウザ・保護されていない文脈（file:// など）のときだけ execCommand へ落ちる。 */
function copyToClipboard() {
	const copyData = document.getElementById('copy-data');
	const done = () => showToast('★データをクリップボードにコピーしました');
	const legacy = () => { if (legacyCopy(copyData)) done(); else showCopyFailed(); };
	if (navigator.clipboard && navigator.clipboard.writeText) {
		navigator.clipboard.writeText(copyData.value).then(done, legacy);
		return;
	}
	legacy();
}

function copyDevLog() {
	const text = document.getElementById('dev-log').textContent;
	if (navigator.clipboard && navigator.clipboard.writeText) {
		navigator.clipboard.writeText(text).then(() => showToast('開発用ログをコピーしました'));
	}
}

/* ============================================================
 * 画像結合
 * ============================================================ */

/** 人ごとの画の並び（files の並び）に、因子一覧の6人分の人が1人でもいるか（いれば2列を選んでいても3列で組む） */
function stitchHasList6(filesList) {
	return !!window.UmaFactorList && filesList.some(files => files && files.length && UmaFactorList.isList6(files));
}

// 角丸の四角の経路（fill / stroke は呼び出し側）
function stitchRoundRectPath(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
}

const STITCH_MODAL_GREEN_MIN = 0.7;   // 小窓の上端の緑の帯（「ウマ娘詳細」）とみなす横幅の割合

/** 画の上半分で、横幅の 70% 超が緑の最初の行（小窓の上端の帯）と、その帯の左右の端（小窓の左右の端）。無ければ null */
function stitchModalBand(canvas) {
	const W = canvas.width, H = Math.floor(canvas.height * 0.5);
	if (W < 10 || H < 2) return null;
	const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
	const green = (i) => d[i + 1] > 150 && d[i + 1] > d[i] + 30 && d[i + 1] > d[i + 2] + 60;
	for (let y = 0; y < H; y++) {
		let n = 0;
		for (let x = 0; x < W; x += 2) if (green((y * W + x) * 4)) n++;
		if (n * 2 <= W * STITCH_MODAL_GREEN_MIN) continue;
		const my = Math.min(H - 1, y + Math.round(W * 0.03));
		let lx = W, rx = -1;
		for (let x = 0; x < W; x++) if (green((my * W + x) * 4)) { if (x < lx) lx = x; rx = x; }
		if (rx < 0 || rx + 1 - lx < W * 0.6) return null;
		return { top: y, L: lx, R: rx + 1 };
	}
	return null;
}

async function stitchFileCanvas(f) {
	const img = await loadImage(f);
	const c = document.createElement('canvas');
	c.width = img.naturalWidth || img.width;
	c.height = img.naturalHeight || img.height;
	c.getContext('2d').drawImage(img, 0, 0);
	return c;
}

/**
 * 2列の結合画像に置く1人分（枠・印を描いた後、両側を削る前の結合画像から）。左右は小窓の端で切る。withTop なら親の1枚目の上の欄
 * （小窓の上端の帯〜結合画像の描き始めの行）を先頭に足す。小窓の帯が見つからなければ、切らず・足さない。
 * 静止画（stitchOnePerson）も動画（UmaVideoFrames.composePerson）も _sourcePlacements の1つ目（どの画の何行目から描き始めたか）で読む。
 * 返す Canvas に _twoCol（{ band, topH, srcW }）を添える
 */
async function stitchTwoColPerson(canvas, files, withTop) {
	const pl = (canvas._sourcePlacements || [])[0];
	let band = null, src = null;
	if (pl && files && files[pl.fileIndex]) {
		try { src = await stitchFileCanvas(files[pl.fileIndex]); band = stitchModalBand(src); } catch (e) { band = null; }
	}
	if (band && src.width !== canvas.width) band = null;
	const topH = (band && withTop && pl.srcY0 > band.top) ? pl.srcY0 - band.top : 0;
	const L0 = band ? band.L : 0, R0 = band ? band.R : canvas.width;
	const out = document.createElement('canvas');
	out.width = R0 - L0;
	out.height = topH + canvas.height;
	const ctx = out.getContext('2d');
	if (topH) ctx.drawImage(src, L0, band.top, out.width, topH, 0, 0, out.width, topH);
	ctx.drawImage(canvas, L0, 0, out.width, canvas.height, 0, topH, out.width, canvas.height);
	out._twoCol = { band: band, topH: topH, srcW: canvas.width };
	return out;
}

function appendStitchErrorBlock(container, set, message) {
	const div = document.createElement('div');
	div.className = 'stitch-err rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 flex';
	div.innerHTML = videoSvgTri('text-red-500') + '<div class="stitch-err-text"></div>';   // 左に注意のアイコン（ほかの失敗の箱と同じ三角）
	// 読めない画像では js/common.js（凍結）の loadImage がイベントのまま失敗し、message が無い
	div.lastChild.textContent = message ? set.label + 'の画像結合に失敗しました: ' + message : set.label + 'の画像結合に失敗しました。画像を読み込めませんでした。';
	container.appendChild(div);
}

function stitchPngReady(canvas) {
	if (!canvas._stitchPng) {
		canvas._stitchPng = new Promise((resolve) => {
			try { canvas.toBlob(resolve, 'image/png'); } catch (e) { resolve(null); }
		}).then((blob) => {
			if (!blob) return null;   // 作れなければ appendStitchResultBlock が data URL を使う
			const url = URL.createObjectURL(blob);
			stitchPngUrls.add(url);
			canvas._stitchPngNow = { blob, url };
			return canvas._stitchPngNow;
		});
	}
	return canvas._stitchPng;
}

/** 前に作った PNG の URL を手放していたら作り直して、stitchPngReady と同じものを返す（共有コードの帯を外して元の画像に戻すとき） */
function stitchPngAgain(canvas) {
	if (canvas._stitchPngNow && !stitchPngUrls.has(canvas._stitchPngNow.url)) { canvas._stitchPng = null; canvas._stitchPngNow = null; }
	return stitchPngReady(canvas);
}

function stitchPersonsMax(filesList) {
	const lists = filesList || persons.map(p => p.files);
	let m = 0;
	PERSON_SETS.forEach((set, si) => { [0, 1, 2].forEach(r => { if (lists[si * 3 + r].length) m = Math.max(m, r + 1); }); });
	return m;
}

// 入れる人（3人｜親と祖1｜親だけ）を選ぶ。決まりは各ページの stitchPersonsSel の説明
function setStitchPersons(n) {
	const v = Number(n);
	if (!(v >= 1 && v <= 3)) return;
	stitchPersonsSel = v;
	syncStitchShowUi();
}

// 「入れる人」のボタンに、いまの値と押せる組を映す
function syncStitchPersonsUi() {
	const eff = stitchPersonsEffective(), m = stitchPersonsMax();
	document.querySelectorAll('[data-stitch-persons]').forEach(b => {
		const n = Number(b.getAttribute('data-stitch-persons'));
		b.setAttribute('aria-pressed', String(n === eff));
		b.disabled = m > 0 && n > m;
	});
}

// チェックに触れている間（hover / focus）、模式図の対応する部分を強調する
function bindStitchShowHighlight(panel) {
	if (!panel) return;
	const keyOf = (e) => {
		const t = (e.target && e.target.closest) ? e.target.closest('[data-stitch-hot]') : null;
		return t ? t.getAttribute('data-stitch-hot') : null;
	};
	const setHot = (key, on) => {
		if (!key) return;
		// 分類マーカー（UmaStar だけ）は枠の見かたの行と3人の列（枠の色）を強調する
		const parts = key === 'marker' ? ['marker', 'people'] : [key];
		parts.forEach(p => panel.querySelectorAll('[data-stitch-part="' + p + '"]').forEach(el => el.classList.toggle('is-hot', on)));
	};
	panel.addEventListener('mouseover', e => setHot(keyOf(e), true));
	panel.addEventListener('mouseout', e => setHot(keyOf(e), false));
	panel.addEventListener('focusin', e => setHot(keyOf(e), true));
	panel.addEventListener('focusout', e => setHot(keyOf(e), false));
}

// 「画像を更新」のボタンと案内を今の状態に合わせる（ボタンが無い場面では何もしない）
function updateStitchRefreshUi() {
	updateVideoRefreshUi();   // OCR の前の「画像を更新」
	updateStitchRefreshCopies();   // OCR の後の結合画像の横と、右下から開く設定の「画像を更新」
	const btn = document.getElementById('stitch-refresh-btn');
	if (!btn) return;
	const state = stitchRefreshState();
	btn.disabled = stitchInProgress || ocrBusy() || state !== 'ready';
	btn.setAttribute('data-state', state);
	const label = document.getElementById('stitch-refresh-label');
	if (label) label.textContent = stitchRefreshBusy ? STITCH_REFRESH_BUSY_LABEL : STITCH_REFRESH_LABEL;
	const note = document.getElementById('stitch-refresh-note');
	if (note) note.hidden = state !== 'stale';
}

/* 引き出しの外の「画像を更新」（働きは引き出しの refreshStitchedImages と同じ。OCR は回し直さない）。
 *  data-stitch-refresh="result" … OCR の後の結合画像の横。状態も引き出しと同じ
 *  data-stitch-refresh="panel"  … 右下から開く「結合画像の設定」。結合画像があるときだけ出す。OCR の前の画像だけのときはそれを作り直す */
function appendStitchRefreshButton(head, before) {
	const b = document.createElement('button');
	b.type = 'button';
	b.className = 'uma-btn uma-btn--secondary';   // 結合画像の横は補助（線）。OCR の前の「画像を更新」と同じ
	b.setAttribute('data-stitch-refresh', 'result');
	b.innerHTML = '<i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i><span></span>';
	b.addEventListener('click', () => refreshStitchFrom(b));
	head.insertBefore(b, before);
	const note = document.createElement('p');
	note.className = 'stitch-refresh-note';
	note.setAttribute('data-stitch-refresh-note', '');
	note.hidden = true;
	head.after(note);
}
function stitchPanelRefreshState() {
	const states = [stitchRefreshState(), videoRefreshState(0), videoRefreshState(1)];
	return ['ready', 'stale', 'same'].find(s => states.includes(s)) || 'none';
}
async function refreshStitchFrom(btn) {
	// 作り直す間に画像の高さが一度なくなっても、見ている位置を保つ
	const y = window.scrollY;
	if (stitchRefreshState() === 'ready') await refreshStitchedImages();
	else if (btn.getAttribute('data-stitch-refresh') === 'panel') {
		for (const setIdx of [0, 1]) if (videoRefreshState(setIdx) === 'ready') await refreshVideoResult(setIdx);
	}
	await Promise.all(Array.from(document.querySelectorAll('.video-result img'), img => img.decode().catch(() => {})));
	if (window.scrollY !== y) window.scrollTo(0, y);
	updateStitchRefreshUi();
}
function updateStitchRefreshCopies() {
	document.querySelectorAll('[data-stitch-refresh]').forEach(btn => {
		const panel = btn.getAttribute('data-stitch-refresh') === 'panel';
		const state = panel ? stitchPanelRefreshState() : stitchRefreshState();
		const busy = stitchRefreshBusy || (panel && videoRefreshBusy >= 0);
		btn.disabled = stitchInProgress || ocrBusy() || (panel && !!videoBusy) || state !== 'ready';
		btn.setAttribute('data-state', state);
		btn.querySelector('span').textContent = busy ? STITCH_REFRESH_BUSY_LABEL : STITCH_REFRESH_LABEL;
		const box = btn.closest(panel ? '.stitch-refresh' : '.video-result');
		if (panel) box.hidden = state === 'none';
		const note = box.querySelector('[data-stitch-refresh-note]');
		note.textContent = stitchRefreshNoteText();
		note.hidden = state !== 'stale';
	});
}

// 「結合画像の設定」のボタン（.stitch-set-btn）は、出せるとき（stitchSetBtnShown）だけ出す。出せない状態になったら、開いていたパネルも一緒に閉じる
function updateDrawerStitchFab() {
	const show = stitchSetBtnShown();
	document.querySelectorAll('.stitch-set-btn').forEach(b => { b.hidden = !show; });
	if (!show && drawerStitchSettingsOpen()) closeStitchSettings({ keepFocus: true });
}

/* できる画の列の数: 2列を選んでいても、因子一覧の6人分の人が入る組は3列で組むので、そういう組があれば3。
 * 設定の欄の模式図と、UmaExam の「集計条件」のチェックもこの数に合わせる（ボタンは2列のまま） */
function stitchShapeCols(cols, filesList, upTo) {
	if (cols !== 2) return 3;
	return PERSON_SETS.some((set, si) => stitchHasList6([0, 1, 2].filter(r => r < upTo).map(r => filesList[si * 3 + r]))) ? 3 : 2;
}

// どの img も使わなくなった結合画像の PNG の URL を手放す（決まりは各ページの stitchPngUrls の説明）
function sweepStitchPngUrls() {
	if (stitchInProgress) return;
	const used = new Set(Array.from(document.querySelectorAll('img'), (img) => img.getAttribute('src')));
	clearedSets.forEach((k) => { if (k.block) k.block.querySelectorAll('img').forEach((img) => used.add(img.getAttribute('src'))); });   // 「元に戻す」で戻せる結合画像
	clearedSets.forEach((k) => { if (k.box) k.box.querySelectorAll('img').forEach((img) => used.add(img.getAttribute('src'))); });   // 「元に戻す」で戻せる箱
	for (const url of stitchPngUrls) {
		if (!used.has(url)) { URL.revokeObjectURL(url); stitchPngUrls.delete(url); }
	}
}

// 入れる人の、実際に使う値。選んだ値と、画像のある人の数の小さいほう。filesList … 人ごとの画像の並び（省略なら今の画面の画像）
function stitchPersonsEffective(filesList) {
	const m = stitchPersonsMax(filesList);
	return m ? Math.min(stitchPersonsSel, m) : stitchPersonsSel;
}

// 結合するセットと、進み具合の分母にする人数。画像のあるセットはすべて結合する（タブでどちらを見ているかは関係ない）。
// 人数は「入れる人」（upTo … 1＝親だけ・2＝親と祖1・3＝3人。ほかの値は3人）の中の、画像のある人だけを数える
function stitchTargetSets(filesList, upTo) {
	const n = upTo >= 1 && upTo <= 3 ? upTo : 3;
	const has = (setIdx, r) => filesList[setIdx * 3 + r].length > 0;
	return PERSON_SETS.map((set, setIdx) => ({ setIdx: setIdx, count: [0, 1, 2].filter(r => r < n && has(setIdx, r)).length }))
		.filter(t => [0, 1, 2].some(r => has(t.setIdx, r)));
}

/** いま入力されている指定名称。入力欄がまだ無い場面でも落ちないようにする。 */
function currentStitchSaveName() {
	const el = document.getElementById('stitch-save-name');
	return el ? el.value : '';
}

// 入力のたびに、使えない文字を全角へ直してから覚える。
function onStitchSaveNameInput() {
	const el = document.getElementById('stitch-save-name');
	if (!el) return;
	const fixed = stitchSanitizeSaveNameInput(el.value);
	const changed = fixed !== el.value;
	if (changed) {
		// カーソルの位置は保つ（置き換えは1文字→1文字なので長さは変わらない）
		const pos = el.selectionStart;
		el.value = fixed;
		try { el.setSelectionRange(pos, pos); } catch (e) {}
	}
	document.getElementById('stitch-save-name-note').hidden = !changed;
	writeStored(STITCH_SAVE_NAME_STORAGE_KEY, fixed);
	updateStitchSaveNameUi();
}

// 見本の表示と、並んでいる保存リンクの名前を今の状態に合わせる。
function updateStitchSaveNameUi() {
	const preview = document.getElementById('stitch-save-name-preview');
	if (preview) {
		preview.textContent = stitchFormatSaveName(
			stitchTodayStamp(), stitchPeekSaveSeq(), currentStitchSaveName());
	}
	stitchRefreshSaveNames(document.getElementById('stitch-result-content'));
}

// 前回入力した名前を戻す。読めなければ空欄のまま（害がない）。
function initStitchSaveName() {
	const el = document.getElementById('stitch-save-name');
	if (!el) return;
	el.value = stitchSanitizeSaveNameInput(readStored(STITCH_SAVE_NAME_STORAGE_KEY) || '');
	updateStitchSaveNameUi();
}

/* ============================================================
 * 緑因子（継承固有）の読み取り。読み方の説明は special.html の「緑因子（継承固有）の読み取り」
 * ============================================================ */

function findGreenFactorLayout(base) {
	const W = base.width, H = base.height;
	const imageData = getPixels(base);
	const green = greenMaskOf(imageData);
	const gRows = rowCountsOf(green, W, H);
	const thickGreen = findRuns(gRows, Math.round(W * 0.12), 4, 0, H).filter(b => (b.b - b.a) >= H * 0.008);
	const blue = blueMaskOf(imageData);
	const bRows = rowCountsOf(blue, W, H);
	const blueBands = findRuns(bRows, Math.round(W * 0.08), 4, 0, H).filter(b => (b.b - b.a) >= H * 0.008);
	const gapLimit = Math.round(H * 0.02);
	function isWide(g) {
		const c = colCountsOf(green, W, g.a, g.b);
		let covered = 0;
		for (let x = 0; x < W; x++) if (c[x] > 0) covered++;
		return covered / W > 0.7;
	}
	function widestRun(mask, y0, y1) {
		const runs = findRuns(colCountsOf(mask, W, y0, y1), Math.max(1, Math.round((y1 - y0 + 1) * 0.5)), 3, 0, W);
		let best = null;
		runs.forEach(r => { if (!best || (r.b - r.a) > (best.b - best.a)) best = r; });
		return best;
	}
	for (const bb of blueBands) {
		const g = thickGreen.find(t => t.a - bb.b >= 0 && t.a - bb.b <= gapLimit && !isWide(t));
		if (!g) continue;
		const blueRun = widestRun(blue, bb.a, bb.b);
		if (!blueRun) continue;
		// 緑因子は青因子と同じ左の列・1段下（帯の高さ h が単位）
		return { imageData: imageData, W: W, H: H, h: bb.b - bb.a + 1, top: g.a, x0: blueRun.a, x1: blueRun.b };
	}
	return null;
}

function greenFactorStars(L) {
	const d = L.imageData.data, n = L.W * L.H;
	const mask = new Uint8Array(n);
	for (let i = 0, p = 0; i < n; i++, p += 4) {
		if (d[p] > 200 && d[p + 1] > 140 && (d[p] - d[p + 2]) > 60 && d[p + 2] < 140) mask[i] = 1;
	}
	return countGoldBlobs(mask, L.W, Math.round(L.x0 + L.h * 1.0), L.x1 + 1,
		Math.round(L.top + L.h * 0.7), Math.min(L.H, Math.round(L.top + L.h * 1.3)));
}

/** チップの白抜きの文字だけを黒に、それ以外を白にした切り出し（丸いアイコンの右から、チップの右端の少し手前まで） */
function greenFactorTextCanvas(base, L, level) {
	const h = L.h;
	const cx0 = Math.round(L.x0 + h * 0.76);
	const cx1 = Math.max(cx0 + 1, Math.round(L.x1 - h * 0.15));
	const cy0 = Math.round(L.top + h * 0.08);
	const cy1 = Math.round(L.top + h * 0.76);
	const w = cx1 - cx0 + 1, hh = cy1 - cy0 + 1;
	const scale = Math.max(1, Math.min(4, 64 / hh));
	const pad = 24;
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(w * scale) + pad * 2;
	canvas.height = Math.round(hh * scale) + pad * 2;
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = '#FFFFFF';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(base, cx0, cy0, w, hh, pad, pad, Math.round(w * scale), Math.round(hh * scale));
	const img = ctx.getImageData(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2);
	const px = img.data;
	for (let p = 0; p < px.length; p += 4) {
		const v = Math.min(px[p], px[p + 1], px[p + 2]) > level ? 0 : 255;
		px[p] = px[p + 1] = px[p + 2] = v;
	}
	ctx.putImageData(img, pad, pad);
	return canvas;
}

/** チップの文字を緑の値の濃淡のまま、地を白・文字を黒に伸ばした切り出し。切り出す範囲は greenFactorTextCanvas と同じ */
function greenFactorGrayCanvas(base, L, targetH) {
	const h = L.h;
	const cx0 = Math.round(L.x0 + h * 0.76);
	const cx1 = Math.max(cx0 + 1, Math.round(L.x1 - h * 0.15));
	const cy0 = Math.round(L.top + h * 0.08);
	const cy1 = Math.round(L.top + h * 0.76);
	const w = cx1 - cx0 + 1, hh = cy1 - cy0 + 1;
	const scale = Math.max(1, Math.min(8, targetH / hh));
	const pad = 24;
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(w * scale) + pad * 2;
	canvas.height = Math.round(hh * scale) + pad * 2;
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = '#FFFFFF';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(base, cx0, cy0, w, hh, pad, pad, Math.round(w * scale), Math.round(hh * scale));
	const img = ctx.getImageData(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2);
	const px = img.data;
	const sorted = [];
	for (let p = 1; p < px.length; p += 4) sorted.push(px[p]);
	sorted.sort((a, b) => a - b);
	const lo = sorted[Math.floor(sorted.length * 0.5)];
	const hi = sorted[Math.floor(sorted.length * 0.995)];
	for (let p = 0; p < px.length; p += 4) {
		const t = Math.max(0, Math.min(1, (px[p + 1] - lo) / Math.max(1, hi - lo)));
		px[p] = px[p + 1] = px[p + 2] = Math.round(255 * (1 - t));
	}
	ctx.putImageData(img, pad, pad);
	return canvas;
}

/** OCR の文字列を固有スキルの名前に決める。{ name, cands }（決まらなければ name は null） */
function pickGreenFactorName(text, names) {
	const norm = normalizeText(text);
	if (norm.length < 2 || names.length === 0) return { name: null, cands: null };
	const scored = names.map(n => {
		const nn = normalizeText(n);
		return { n: n, d: levenshtein(norm, nn), len: Math.max(nn.length, norm.length) };
	}).sort((a, b) => a.d - b.d);
	const best = scored[0], second = scored[1];
	if (best.d / best.len <= 1 / 3 && (!second || second.d - best.d >= 2)) return { name: best.n, cands: null };
	const close = scored.filter(s => s.d / s.len <= 1 / 3 && s.d - best.d <= 1).slice(0, 5).map(s => s.n);
	return { name: null, cands: close.length >= 2 ? close : null };
}

/** 1人分の画像から緑因子を読む。いちばん上の段が見つからなければ null */
async function readGreenFactor(worker, files) {
	const names = greenUniqueNames();
	for (let i = 0; i < files.length; i++) {
		let base, img;
		try { img = await loadImage(files[i]); base = toBaseCanvas(img); } catch (e) { continue; }
		if (!((window.UmaFactorList && files[i].factorList6) ? UmaFactorList.quality6(assessImageQuality(base)) : assessImageQuality(base)).ok) continue;   // 6人分の画は別の下限
		// 因子一覧（6人分）の画は、固有の緑の札を印の位置から読む（緑の札の無い画は次の画へ）
		const six = (window.UmaFactorList && files[i].factorList6) ? UmaFactorList.topCards6(base, files[i], img.naturalHeight) : undefined;
		const L = six !== undefined ? (six && six.green ? six.green.layout : null) : findGreenFactorLayout(base);
		if (!L) continue;
		const out = { name: null, stars: six ? six.green.stars : greenFactorStars(L), cands: null, texts: [] };
		// 境の2段 → 緑の値の濃淡の順に試し、名前が決まった段で止まる
		const tries = GREEN_TEXT_LEVELS.map(level => () => greenFactorTextCanvas(base, L, level))
			.concat(GREEN_GRAY_HEIGHTS.map(height => () => greenFactorGrayCanvas(base, L, height)));
		for (const makeCanvas of tries) {
			const res = await worker.recognize(makeCanvas());
			const text = ((res.data && res.data.text) || '').replace(/\s+/g, '');
			out.texts.push(text);
			const pick = pickGreenFactorName(text, names);
			if (pick.name) { out.name = pick.name; out.cands = null; break; }
			if (pick.cands && !out.cands) out.cands = pick.cands;
		}
		return out;
	}
	return null;
}

/* ============================================================
 * いちばん上の段（青因子・赤因子・固有・固有の右隣）の読み取り
 *
 * detectSkillRows()（common.js）と同じ手がかり ――「青い帯のすぐ下に、全幅でない緑の帯」――
 * で1段目（青・赤）と2段目（固有・右隣）の位置を決める。common.js は変えない。
 * 位置は帯の高さ（h）を単位にして決める（機種で幅が違っても、チップの高さに対する配置は同じ）。
 *   文字 … チップの左端から 0.76h（丸いアイコンの右）から、上端から 0.08h〜0.76h（★の上）
 *   ★   … チップの左端から 1.0h（固有の金色のアイコンを避ける）より右、上端から 0.7h〜1.3h
 * 青・赤の文字は白抜きなので、白い画素だけを黒にして読む。名前は青5語・赤10語から選ぶ。
 * ★は、赤のチップの淡いピンクを金色と取り違えないよう、青みの少ない金色だけを数える。
 * UmaExam は4つとも読み、UmaStar は青・赤だけを読む（Deck α へ送るぶん）。
 * ============================================================ */

function melopPinkMaskOf(imageData) {
	const d = imageData.data;
	const n = imageData.width * imageData.height;
	const mask = new Uint8Array(n);
	for (let i = 0, p = 0; i < n; i++, p += 4) {
		const r = d[p], g = d[p + 1], b = d[p + 2];
		const max = Math.max(r, g, b), min = Math.min(r, g, b);
		const delta = max - min;
		if (delta === 0 || max < 90) continue;
		if (delta / max < 0.35) continue;
		if (max !== r) continue;
		let h = 60 * (((g - b) / delta) % 6);
		if (h < 0) h += 360;
		if (h >= 300 && h <= 355) mask[i] = 1;
	}
	return mask;
}

function melopStarMaskOf(imageData) {
	const d = imageData.data;
	const n = imageData.width * imageData.height;
	const mask = new Uint8Array(n);
	for (let i = 0, p = 0; i < n; i++, p += 4) {
		const r = d[p], g = d[p + 1], b = d[p + 2];
		if (r > 200 && g > 140 && (r - b) > 60 && b < 140) mask[i] = 1;
	}
	return mask;
}

function melopWidestRun(mask, W, y0, y1, minFrac) {
	const cols = colCountsOf(mask, W, y0, y1);
	const need = Math.max(1, Math.round((y1 - y0 + 1) * minFrac));
	const runs = findRuns(cols, need, 3, 0, W);
	let best = null;
	runs.forEach(r => { if (!best || (r.b - r.a) > (best.b - best.a)) best = r; });
	return best;
}

function findMelopTopLayout(base) {
	const W = base.width, H = base.height;
	const imageData = getPixels(base);
	const green = greenMaskOf(imageData);
	const gRows = rowCountsOf(green, W, H);
	const thickGreen = findRuns(gRows, Math.round(W * 0.12), 4, 0, H).filter(b => (b.b - b.a) >= H * 0.008);
	const blue = blueMaskOf(imageData);
	const bRows = rowCountsOf(blue, W, H);
	const blueBands = findRuns(bRows, Math.round(W * 0.08), 4, 0, H).filter(b => (b.b - b.a) >= H * 0.008);
	const gapLimit = Math.round(H * 0.02);
	function isWide(g) {
		const c = colCountsOf(green, W, g.a, g.b);
		let covered = 0;
		for (let x = 0; x < W; x++) if (c[x] > 0) covered++;
		return covered / W > 0.7;
	}
	for (const bb of blueBands) {
		const g = thickGreen.find(t => t.a - bb.b >= 0 && t.a - bb.b <= gapLimit && !isWide(t));
		if (!g) continue;
		const blueRun = melopWidestRun(blue, W, bb.a, bb.b, 0.5);
		if (!blueRun) continue;
		const pinkRun = melopWidestRun(melopPinkMaskOf(imageData), W, bb.a, bb.b, 0.5);
		const chipW = blueRun.b - blueRun.a;
		return {
			imageData: imageData, W: W, H: H,
			h: bb.b - bb.a + 1,
			row1: bb.a, row2: g.a,
			// 左の列（青・固有）は青いチップの幅。右の列（赤・右隣）はピンクの右端から同じ幅
			// （ピンクの左端はグラデーションで欠けることがあるため）。
			left: { x0: blueRun.a, x1: blueRun.b },
			right: pinkRun ? { x0: Math.max(blueRun.b + 1, pinkRun.b - chipW), x1: pinkRun.b } : null
		};
	}
	return null;
}

function melopChipStars(L, mask, col, top) {
	return countGoldBlobs(mask, L.W, Math.round(col.x0 + L.h * 1.0), col.x1 + 1,
		Math.round(top + L.h * 0.7), Math.min(L.H, Math.round(top + L.h * 1.3)));
}

function melopTextCanvas(base, L, col, top, whiteText) {
	const h = L.h;
	const cx0 = Math.round(col.x0 + h * 0.76);
	const cx1 = Math.min(col.x1, Math.round(cx0 + h * 4.2));
	const cy0 = Math.round(top + h * 0.08);
	const cy1 = Math.round(top + h * 0.76);
	const w = cx1 - cx0 + 1, hh = cy1 - cy0 + 1;
	const scale = Math.max(1, Math.min(4, 64 / hh));
	const pad = 24;
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(w * scale) + pad * 2;
	canvas.height = Math.round(hh * scale) + pad * 2;
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = '#FFFFFF';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(base, cx0, cy0, w, hh, pad, pad, Math.round(w * scale), Math.round(hh * scale));
	if (!whiteText) return canvas;
	// 白抜きの文字だけを黒に、それ以外（チップの色・余白）を白にする
	const img = ctx.getImageData(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2);
	const d = img.data;
	for (let p = 0; p < d.length; p += 4) {
		const v = Math.min(d[p], d[p + 1], d[p + 2]) > 215 ? 0 : 255;
		d[p] = d[p + 1] = d[p + 2] = v;
	}
	ctx.putImageData(img, pad, pad);
	return canvas;
}

// OCR の文字列を候補の名前（青5語・赤10語）のどれかに決める。決められなければ null。
function melopPickName(text, candidates) {
	const norm = normalizeText(text);
	if (!norm) return null;
	const cands = candidates.map(c => ({ raw: c, norm: normalizeText(c) }));
	const contained = cands.filter(c => norm.indexOf(c.norm) !== -1)
		.sort((a, b) => b.norm.length - a.norm.length);
	if (contained.length === 1 || (contained.length > 1 && contained[0].norm.length > contained[1].norm.length)) {
		return contained[0].raw;
	}
	let best = null, bestD = Infinity, tie = 0;
	cands.forEach(c => {
		const d = levenshtein(norm, c.norm);
		if (d < bestD) { bestD = d; best = c; tie = 1; }
		else if (d === bestD) tie++;
	});
	if (!best || tie > 1 || bestD >= best.norm.length) return null;
	return best.raw;
}

async function melopRecognizeName(worker, canvas, candidates) {
	const res = await worker.recognize(canvas);
	const text = ((res.data && res.data.text) || '').replace(/\s+/g, '');
	return { text: text, name: melopPickName(text, candidates) };
}

/* 固有の右隣（白いチップ・濃い文字）の文字の切り出し。いつもの読み取り（detectSkillRows → stackRowsWithMeta）と
   同じく、暗い画素の塊をぴったり囲んで（上下左右に4px）、行の高さを揃えて積む形にする
   （決まった大きさの枠で切ると、チップの斜めの光沢を文字として読んでしまう）。 */
function melopDarkTextCanvas(base, L, col, top) {
	const W = L.W, h = L.h;
	const gray = toGray(L.imageData);
	const dark = darkMaskOf(gray, DARK_LEVEL);
	const x0 = Math.round(col.x0 + h * 0.6), x1 = col.x1;
	const y0 = Math.round(top + h * 0.05), y1 = Math.min(L.H - 1, Math.round(top + h * 0.76));
	// 行: 暗い画素のある行の範囲
	let ya = -1, yb = -1;
	for (let y = y0; y <= y1; y++) {
		let c = 0;
		for (let x = x0; x <= x1; x++) c += dark[y * W + x];
		if (c >= 2) { if (ya < 0) ya = y; yb = y; }
	}
	if (ya < 0) return melopTextCanvas(base, L, col, top, false);
	// 列: 暗い画素のある列の塊（いつもの読み取りと同じ隙間の許し方）のうち、最初のもの
	const counts = new Int32Array(W);
	for (let y = ya; y <= yb; y++) for (let x = x0; x <= x1; x++) counts[x] += dark[y * W + x];
	const runs = findRuns(counts, 1, Math.max(18, Math.round(W * 0.03)), x0, x1 + 1)
		.filter(r => r.b - r.a + 1 >= Math.max(10, Math.round(W * 0.02)));
	if (!runs.length) return melopTextCanvas(base, L, col, top, false);
	const pad = 4;
	const rx = Math.max(0, runs[0].a - pad), ry = Math.max(0, ya - pad);
	const rect = { x: rx, y: ry, w: Math.min(W - rx, runs[0].b - runs[0].a + 1 + pad * 2), h: Math.min(L.H - ry, yb - ya + 1 + pad * 2) };
	return stackRowsWithMeta(base, [rect]).canvas;
}

/** 固有の右隣の1枠の OCR 行（stars・rowKey 付き）。stars … melopStarMaskOf の結果、i … 画像の番号 */
async function readMelopRightRow(worker, base, L, stars, i) {
	const out = [];
	const rightStars = melopChipStars(L, stars, L.right, L.row2);
	const variants = preprocessVariants(melopDarkTextCanvas(base, L, L.right, L.row2), true);
	for (let v = 0; v < variants.length; v++) {
		const res = await worker.recognize(variants[v]);
		extractLines(res.data).forEach(l => out.push({
			text: l.text, conf: l.conf, stars: rightStars, starsReliable: true, rowKey: 'melop-top:' + i
		}));
	}
	return out;
}

/* ============================================================
 * 登録する親に残す因子
 * ============================================================ */

/* 照合（results）がどれも使わなかった行を、names だけで照合する（レース因子など、照合の辞書に入れない名前）。
   名前が短く、残った行には切れた行や白スキルの読み違いも混ざるので、次のどちらかだけを採る:
   - 読みが名前と同じ
   - 3文字以上の名前と1字違いで、照合に使った全部の名前（index）を合わせても、それがいちばん近いただ1つの名前（信頼度の低い読みは使わない）
     2文字の名前は1字違いを採らない（「健闘」と「奮闘」のように、1字違いの白スキルがある）。 */
// 左の字は、収録しているどの名前にも使われていない字だけにする
const RACE_REST_CHAR_FIXES = [[/閤/g, '闘'], [/浄/g, '流']];
function matchRestFactors(lines, results, index, names, fixLine) {
	const taken = new Set();
	results.forEach(res => { if (res) skillsByRowKey(res, lines).forEach((set, key) => taken.add(key)); });
	const rest = names.map(n => ({ raw: n, norm: normalizeText(n) }));
	const rows = new Map();
	lines.forEach((l, i) => {
		if (!l || !l.rowKey || taken.has(l.rowKey)) return;
		const norm = normalizeText(RACE_REST_CHAR_FIXES.reduce((t, f) => t.replace(f[0], f[1]), fixLine(l).text));
		if (!norm) return;
		if (!rows.has(l.rowKey)) rows.set(l.rowKey, []);
		rows.get(l.rowKey).push({ index: i, norm: norm, low: l.conf !== null && l.conf !== undefined && l.conf < CONF_THRESHOLD });
	});
	const found = new Map();
	rows.forEach(reads => {
		const hits = new Map();
		reads.forEach(r => {
			let got = rest.find(s => s.norm === r.norm);
			if (!got && !r.low) {
				const near = rest.filter(s => s.norm.length >= 3 && levenshtein(r.norm, s.norm) === 1);
				if (near.length === 1 && !index.some(s => s.norm && levenshtein(r.norm, s.norm) <= 1)) got = near[0];
			}
			if (got) hits.set(got.raw, (hits.get(got.raw) || []).concat(r.index));
		});
		if (hits.size !== 1) return;   // 2つの読みが別の名前を指す行は採らない
		const [name, indexes] = hits.entries().next().value;
		found.set(name, (found.get(name) || []).concat(indexes));
	});
	return Array.from(found, ([name, indexes]) => ({ name: name, indexes: indexes, stars: pickStarsFromSources(indexes, lines) }));
}

/** 照合の辞書に入っていたスキル・因子の id を、短い文字列にする（'1-445 ex-0531 ex-0533-0540 ap-turf'）。
 *  親の read.ids に入れる形。読む側は js/deck-alpha-core.js の wasRead */
function packReadIds(ids) {
	const groups = new Map(), words = [];
	Array.from(new Set(ids)).forEach(id => {
		const m = /^(\D*)(\d+)$/.exec(id);
		if (!m) { words.push(id); return; }
		const key = m[1] + '|' + (m[2][0] === '0' || m[1] ? m[2].length : 0);
		if (!groups.has(key)) groups.set(key, { prefix: m[1], nums: [] });
		groups.get(key).nums.push(m[2]);
	});
	const out = [];
	groups.forEach(g => {
		const nums = g.nums.sort((a, b) => Number(a) - Number(b));
		for (let i = 0; i < nums.length; i++) {
			let j = i;
			while (j + 1 < nums.length && Number(nums[j + 1]) === Number(nums[j]) + 1) j++;
			out.push(g.prefix + nums[i] + (j > i ? '-' + nums[j] : ''));
			i = j;
		}
	});
	return out.concat(words.sort()).join(' ');
}

/* ============================================================
 * Deck α へ送る親セット
 * ============================================================ */

/** 親セット（0＝親A・1＝親B）の送る人の番号。親が読めていなければ空 */
function deckAlphaSendIndexes(setIdx) {
	const p = setIdx * 3;
	if (!personResults[p]) return [];
	return personResults[p + 1] && personResults[p + 2] ? [p, p + 1, p + 2] : [p];
}

/** 送れる親セットの番号の一覧 */
function deckAlphaSendableSets() {
	return PERSON_SETS.map((s, i) => i).filter(i => deckAlphaSendIndexes(i).length > 0);
}

// 戻した照合結果では、引き出しを開くまで Deck の部品を読まない（開いただけで重いデータを読ませない）
let deckSendWaits = false;
function wakeDeckSend() {
	if (!deckSendWaits) return;
	deckSendWaits = false;
	updateDeckAlphaSendButton();
}
// 「登録」の欄を、送れるセットがあるときだけ出す
function updateDeckAlphaSendButton() {
	const note = document.getElementById('deck-alpha-send-note');
	const on = deckAlphaSendableSets().length > 0;
	if (note) note.classList.toggle('hidden', !on);
	if (window.UmaDeckSendUI && !deckSendWaits) UmaDeckSendUI.sync(on ? deckAlphaSendableSets().map(i => ({ i: i, json: buildDeckAlphaSend(i) })) : []);
	if (window.UmaShareCode) UmaShareCode.update();
}

/* ============================================================
 * 結合画像の上のパネルの箱（UmaStar の枠と、両ページの「対象外を薄くする」で使う）
 * ============================================================ */
// 上端はこれより大きくしない（0.373 にすると、実画像のパネルの上端より 0.05〜0.10 step 上になり、枠の上の辺がパネルの上の隙間に乗る）
const FACTOR_FRAME_TOP_OVER_STEP = 0.295;
const FACTOR_FRAME_BOTTOM_OVER_STEP = 0.42;
const FACTOR_FRAME_LEFT_OVER_STEP = 0.67;
const FACTOR_FRAME_GAP_OVER_STEP = 0.10;
const FACTOR_FRAME_LINE_OVER_STEP = 0.05;
const FACTOR_FRAME_STAR_FROM_OVER_PITCH = 0.20;
const FACTOR_FRAME_STAR_TO_OVER_PITCH = 0.50;
// 因子一覧（6人分。1列の札）の枠の太さは札の高さに対する比（札の間隔は札の高さの約1.25倍なので、2列の「行の間隔の 0.05」と同じ太さ）
const FACTOR_FRAME_LINE_OVER_CARD = 0.0625;

/**
 * 1枚の画像の行の間隔（step。結合後の Canvas の座標）。測れなければ null。
 * 同じ列で検出された行の中心 y の差のうち、いちばん小さい差の 1.5 倍以内のものの中央値
 * （行が抜けたところは差が2倍になるので外す）。行の高さより小さい差は数えない。
 */
function factorFrameStepOf(g) {
	if (!g || !g.rows || !(g.scale > 0)) return null;
	const hs = g.rows.map(r => r.h * g.scale).sort((a, b) => a - b);
	const minDiff = hs.length ? hs[hs.length >> 1] : 0;
	const diffs = [];
	[0, 1].forEach(col => {
		const ys = g.rows.filter(r => r.col === col).map(r => (r.y + r.h / 2) * g.scale).sort((a, b) => a - b);
		for (let i = 1; i < ys.length; i++) {
			const d = ys[i] - ys[i - 1];
			if (d > minDiff) diffs.push(d);
		}
	});
	if (diffs.length === 0) return null;
	const min = Math.min(...diffs);
	const near = diffs.filter(d => d <= min * 1.5).sort((a, b) => a - b);
	const mid = near.length >> 1;
	return near.length % 2 ? near[mid] : (near[mid - 1] + near[mid]) / 2;
}

// 1つのパネルの縁（結合後の Canvas の座標）。colX＝名前の列の左端・pitch＝列の間隔・cy＝行の中心
function factorFramePanelBox(colX, pitch, cy, step) {
	return {
		left: colX - FACTOR_FRAME_LEFT_OVER_STEP * step,
		right: colX + pitch - (FACTOR_FRAME_LEFT_OVER_STEP + FACTOR_FRAME_GAP_OVER_STEP) * step,
		top: cy - FACTOR_FRAME_TOP_OVER_STEP * step,
		bottom: cy + FACTOR_FRAME_BOTTOM_OVER_STEP * step,
		starFrom: colX + FACTOR_FRAME_STAR_FROM_OVER_PITCH * pitch,
		starTo: colX + FACTOR_FRAME_STAR_TO_OVER_PITCH * pitch,
		line: Math.max(2, Math.round(step * FACTOR_FRAME_LINE_OVER_STEP))
	};
}

/* 因子一覧（6人分）の札の枠: 札の矩形そのものを囲む。★は札の中（右）にあるので、下の辺は切らない。
 * card … detectRows6 の行の card（読み取りの画の px）。toX・toY … 読み取りの画の座標を結合の canvas の座標へ写す。k … 縦の倍率 */
function factorFrameCardBox(card, toX, toY, k) {
	const left = toX(card.x0), right = toX(card.x1), top = toY(card.a), bottom = toY(card.a + card.h);
	return { left: left, right: right, top: top, bottom: bottom, starFrom: right, starTo: right,
		line: Math.max(2, Math.round((bottom - top) * FACTOR_FRAME_LINE_OVER_CARD)), colX: left, cy: (top + bottom) / 2 };
}

/* ------------------------------------------------------------
 * 対象外を薄くする: 読み取れたが対象に入っていないパネルに、白を重ねる。
 * 覆うのは、名前が1つに決まった行だけ。読み取れなかった行・同点の行は覆わない。読みが対象の名前と1文字違いの行も覆わない
 * （対象の読み違いを「対象外」と言わないため）。ただし、読みが決まった名前そのものの行は覆う（「右回り」と「左回り」のように1文字違いの名前は多い）。
 * 結合の後の画にだけ描く（前に描くと継ぎ目の判定が狂う）。
 * ------------------------------------------------------------ */
const STITCH_DIM_FILL = 'rgba(255, 255, 255, 0.45)';
// 青・赤・緑のパネル（地に色がある）は覆わない。パネルの内側の画素の彩度の中央値がこれを超えたら色の地
const STITCH_DIM_MAX_SAT = 60;
function stitchDimColored(ctx, x, y, w, h) {
	const d = ctx.getImageData(x, y, w, h).data, sats = [];
	for (let i = 0; i < d.length; i += 4 * 7) sats.push(Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]));
	sats.sort((a, b) => a - b);
	return sats[sats.length >> 1] > STITCH_DIM_MAX_SAT;
}
/**
 * 覆うパネルの箱（canvas の座標）と名前。[{ box, name }]
 * d … { geometry, lines, sources: { 名前: [行の番号] } }（全部の名前での照合の結果）
 * targets … 対象の名前。blocked … 覆わない行の rowKey の Set（判定で対象として使った行・除外の印の行）
 * skip … 手で色を付けたパネル（{ box, c }）
 */
function stitchDimBoxes(canvas, d, targets, blocked, skip) {
	const geo = d && d.geometry, lines = d && d.lines;
	if (!geo || !lines || !d.sources) return [];
	if (geo.some(g => g && g.rows && !g.list6 && !(g.columnXs && g.columnXs.length === 2 && g.columnXs[1] > g.columnXs[0]))) return [];
	const want = Array.from(new Set((targets || []).map(n => normalizeText(n)).filter(Boolean)));
	const wantSet = new Set(want);
	const namesAt = {}, block = new Set(blocked || []);
	Object.keys(d.sources).forEach(name => {
		const n = normalizeText(name);
		(d.sources[name] || []).forEach(i => {
			const key = lines[i] && lines[i].rowKey;
			if (!key) return;
			if (!namesAt[key]) namesAt[key] = new Map();
			namesAt[key].set(n, name);
		});
	});
	// 読みが対象の名前と同じか1文字違いの行は覆わない（読みが、その行の決まった名前そのもので対象でないときは除く）
	lines.forEach(l => {
		if (!l || !l.rowKey || block.has(l.rowKey)) return;
		const n = normalizeText(l.text);
		if (!n || (namesAt[l.rowKey] && namesAt[l.rowKey].has(n) && !wantSet.has(n))) return;
		if (want.some(t => Math.abs(t.length - n.length) <= 1 && levenshtein(n, t) <= 1)) block.add(l.rowKey);
	});
	const steps = geo.map(g => (g && g.list6) ? null : factorFrameStepOf(g));
	const known = steps.filter(s => s > 0).sort((a, b) => a - b);
	const fallbackStep = known.length ? known[known.length >> 1] : 0;
	const placements = (canvas._factorList6 && canvas._factorList6.places) ? canvas._factorList6.places
		: (canvas._sourcePlacements && canvas._sourcePlacements.length) ? canvas._sourcePlacements
			: [{ fileIndex: 0, srcY0: 0, srcY1: canvas.height, outY0: 0 }];
	// 同じパネルが2枚の画に写ると rowKey が2つになるので、置き場所ごとにまとめて決める（枠を置くときと同じ重なりの見方）
	const spots = [];
	[true, false].forEach(inRangeOnly => {
		placements.forEach(p => {
			const g = geo[p.fileIndex];
			if (!g || !g.rows || !g.columnXs) return;
			const step = steps[p.fileIndex] || fallbackStep;
			if (!g.list6 && !step) return;
			const pitch = g.list6 ? 0 : (g.columnXs[1] - g.columnXs[0]) * g.scale;
			g.rows.forEach((row, rowIndex) => {
				const cySrc = (row.y + row.h / 2) * g.scale;
				if ((cySrc >= p.srcY0 && cySrc < p.srcY1) !== inRangeOnly) return;
				let box, near;
				if (g.list6) {
					const k = p.k || 1;
					box = factorFrameCardBox(row.card, x => x * g.scale * k, y => p.outY0 + (y * g.scale - p.srcY0) * k, k);
					near = (box.bottom - box.top) / 2;
				} else {
					const colX = g.columnXs[row.col] * g.scale, cy = p.outY0 + (cySrc - p.srcY0);
					box = Object.assign(factorFramePanelBox(colX, pitch, cy, step), { colX: colX, cy: cy });
					near = step / 2;
				}
				if (box.cy < 0 || box.cy >= canvas.height) return;
				let spot = spots.find(q => Math.abs(q.box.colX - box.colX) < near && Math.abs(q.box.cy - box.cy) < near);
				if (!spot) { spot = { box: box, names: new Map(), block: false }; spots.push(spot); }
				const key = p.fileIndex + ':' + rowIndex;
				if (block.has(key)) spot.block = true;
				if (namesAt[key]) namesAt[key].forEach((name, n) => { spot.names.set(n, name); if (wantSet.has(n)) spot.block = true; });
			});
		});
	});
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	return spots.filter(q => {
		if (q.block || q.names.size !== 1) return false;
		if (skip && skip.some(m => UmaManualColor.sameBox(q.box, m.box))) return false;
		const h = q.box.line / 2;
		const x0 = Math.max(0, Math.round(q.box.left + h)), y0 = Math.max(0, Math.round(q.box.top + h));
		const x1 = Math.min(canvas.width, Math.round(q.box.right - h)), y1 = Math.min(canvas.height, Math.round(q.box.bottom - h));
		if (x1 <= x0 || y1 <= y0 || stitchDimColored(ctx, x0, y0, x1 - x0, y1 - y0)) return false;
		q.rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
		return true;
	}).map(q => ({ box: q.box, rect: q.rect, name: Array.from(q.names.values())[0] }));
}
// 覆いを描いた写し（元の canvas は変えない。Deck へ渡す画などは元のまま使う）。dx … 左を削った画に描くときの削った幅
function stitchDimCopy(canvas, spots, dx) {
	const c = document.createElement('canvas');
	c.width = canvas.width;
	c.height = canvas.height;
	const ctx = c.getContext('2d', { willReadFrequently: true });
	ctx.drawImage(canvas, 0, 0);
	Object.assign(c, canvas);
	ctx.fillStyle = STITCH_DIM_FILL;
	(spots || []).forEach(q => ctx.fillRect(q.rect.x - (dx || 0), q.rect.y, q.rect.w, q.rect.h));
	c._dimSpots = spots || [];
	return c;
}
