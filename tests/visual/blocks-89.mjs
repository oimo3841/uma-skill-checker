// 動画V1-2（T59・2026-11-01。おいもさんの決定 C-258 の (3)・C-259 の V1-2 の回答）: UmaStar（special.html）の「画像をアップロード」の画面の、動画から取り込む入口と流れの検査。
// run-smoke.mjs の末尾から register89() で呼ばれる（塊の見出しはすべて「T59動画」で始まる。`npm run test:visual -- --only=T59動画` で回せる）。
//
// 形はモック lab/upload-mock.html（T43）の動画の場面: 入口＝?scene=new・押した直後＝vopen の v=1（g=2）・すでに画像がある＝vexist の v=1・
// 進捗＝vprog の v=1・終わった後＝vdone の v=2・人の単位の警告＝vwarn・失敗＝verr・取り消した後＝vcancel。寸法はモックを同じ測り方で測った値。
// 動画の代わりに、blocks-80（T42）の作り物の画のフレームの列（UmaVideoFrames.canvasSource）を、③の流れ（onVideoChosen）に渡す。
// 本物の動画2本は手元だけ（npm run test:video-local -- --special）。
//
// T106: 入口は「静止画｜動画」、小窓と読み取り後の知らせは無くした（モックの文は残った文だけ見る）。
// 見ること: 入口の位置（375・1280px）・「動画を選ぶ」ですぐファイルの選択・進捗と取り消し（枠は元のまま）・終わった後の「動画の画像」と枠の中身・
// 失敗の文の出し分け（e.code ごと・人が3人でない）・結合で動画から来た人は composePerson、枠を触った人は stitchOnePerson に戻る・人の単位の警告・
// UmaExam に入口が無い・文面の表（VIDEO_TEXTS）とモックの文・CSV の行が一致する。
import { reloadReady } from './lib/page-ready.mjs';
import { SYNTH } from './blocks-80.mjs';
import { pickVideo } from './lib/video-entry.mjs';
import vm from 'node:vm';

// モックの文（T43。lab/upload-mock.html の (3) 動画の場面から写した。製品の文面の表がこの文と同じであることを見る）
const MOCK = {
	steps: ['動画を読み込み中', '親A のフレームを選んでいます', '祖A1 のフレームを選んでいます', '祖A2 のフレームを選んでいます', '完了'],
	foot: '処理中もほかの画面は見られます',
	cancel: '取り消しました。入っていた画像はそのままです',
	keep: '入っていた画像はそのままです。',
	err: {
		unreadable: '動画を読み込めませんでした。このブラウザでは再生できない形式かもしれません（例: iPhone で撮った動画を Android で開いたとき）。撮った端末で開き直すか、スクショで入れてください。',
		noscreen: '動画の中に継承の画面（因子の一覧）が見つかりませんでした。因子の一覧を開いてから撮り直してください。',
		// T225（因子一覧の公開。決定 929・963）: 因子一覧が働くあいだ、今の判定の失敗（band・too-few）はこの文になる（noscreen はスイッチ false の形で blocks-189 の T220(2) が見る）
		noscreenList: '動画の中に因子の画面（継承・因子一覧）が見つかりませんでした。因子の画面を開いてから撮り直してください。',
		// T188（決定 772）: 1〜3人を受け入れるので、0人・4人以上のときの文に直した（文は案）。前は「親・祖1・祖2 の区切りが見つからず、人ごとに分けられませんでした（見つかったのは N人）。」
		split: (n) => '人ごとに分けられませんでした（見つかった人の区切りは ' + n + '人分。取り込めるのは親から祖2 までの1〜3人分です）。',
		fast: 'スクロールが速すぎて、画面をつなげられない所がありました。スクロールの一時停止の前後で、スキルの行が1〜2行重なるように撮り直してください。'
	},
	warn: (who) => who + ' の結合の一部がずれているかもしれません。結果の画像を見て、ずれていたら動画を撮り直すか、スクショで入れ直してください。'
};
/* T214（T212-check-2 の 4. の T59(10)・901 により Chat が決めた (b)）: HTML から画面に出ないコメントだけを除く。
 * HTML の <!-- … -->（<script>・<style> の外）・<style> の中の CSS の / * … * /・<script> の中の JS の / * … * / と // を除く。
 * 文字列（' " `・テンプレートの ${…} の中）と正規表現の字（例: accept="image/*" や /https?:\/\// のような字）はコメントと見ない。
 * 除いた JS が構文として読めること（vm.Script でコンパイルだけ）を返し、検査がそれを確かめる（除き方の誤りで本文を消していないか）。 */
const JS_REGEX_BEFORE = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);
const JS_REGEX_WORDS = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);
function stripJsComments(s) {
	let out = '', i = 0, last = '';
	const n = s.length, tpl = [];   // tpl: テンプレートの ${ の中の { の深さ
	const isId = (c) => /[A-Za-z0-9_$\u0080-￿]/.test(c);
	const readTemplate = () => {   // ` の直後から。終わりの ` か ${ まで写す
		while (i < n) {
			const c = s[i];
			if (c === '\\') { out += s.slice(i, i + 2); i += 2; continue; }
			if (c === '`') { out += c; i++; last = 'a'; return; }
			if (c === '$' && s[i + 1] === '{') { out += '${'; i += 2; tpl.push(0); last = '{'; return; }
			out += c; i++;
		}
	};
	while (i < n) {
		const c = s[i];
		if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; out += /\n/.test(s.slice(i, end)) ? '\n' : ' '; i = end; continue; }
		if (c === '/' && s[i + 1] === '/') { while (i < n && s[i] !== '\n') i++; continue; }
		if (c === '"' || c === "'") {
			let j = i + 1;
			while (j < n && s[j] !== c && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1;
			out += s.slice(i, j + 1); i = j + 1; last = 'a'; continue;
		}
		if (c === '`') { out += c; i++; readTemplate(); continue; }
		if (c === '/') {
			if (JS_REGEX_BEFORE.has(last) || JS_REGEX_WORDS.has(last)) {   // 正規表現の字
				let j = i + 1, cls = false;
				while (j < n && s[j] !== '\n') {
					if (s[j] === '\\') { j += 2; continue; }
					if (s[j] === '[') cls = true; else if (s[j] === ']') cls = false; else if (s[j] === '/' && !cls) break;
					j++;
				}
				j++;
				while (j < n && /[a-z]/i.test(s[j])) j++;
				out += s.slice(i, j); i = j; last = 'a'; continue;
			}
			out += c; i++; last = '/'; continue;
		}
		if (tpl.length && c === '{') { tpl[tpl.length - 1]++; out += c; i++; last = '{'; continue; }
		if (tpl.length && c === '}') {
			if (tpl[tpl.length - 1] === 0) { tpl.pop(); out += c; i++; readTemplate(); continue; }
			tpl[tpl.length - 1]--; out += c; i++; last = '}'; continue;
		}
		if (isId(c)) { let j = i; while (j < n && isId(s[j])) j++; last = s.slice(i, j); out += last; i = j; continue; }
		if (!/\s/.test(c)) last = c;
		out += c; i++;
	}
	return out;
}
function stripCssComments(s) {
	let out = '', i = 0;
	while (i < s.length) {
		const c = s[i];
		if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; out += ' '; continue; }
		if (c === '"' || c === "'") { let j = i + 1; while (j < s.length && s[j] !== c && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1; out += s.slice(i, j + 1); i = j + 1; continue; }
		out += c; i++;
	}
	return out;
}
export function stripHtmlComments(html) {
	const parts = [], scripts = [];
	const re = /(<script\b([^>]*)>)([\s\S]*?)(<\/script>)|(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi;
	let at = 0, m;
	while ((m = re.exec(html))) {
		parts.push(html.slice(at, m.index).replace(/<!--[\s\S]*?-->/g, ' '));
		if (m[1]) {
			const js = stripJsComments(m[3]);
			if (m[3].trim() && !/\btype\s*=\s*["']?(module|text\/tailwindcss)/i.test(m[2])) {
				let ok = true, origOk = true;
				try { new vm.Script(m[3]); } catch { origOk = false; }
				try { new vm.Script(js); } catch { ok = false; }
				scripts.push({ at: html.slice(0, m.index).split('\n').length, origOk, ok, removed: m[3].length - js.length });
			}
			parts.push(m[1] + js + m[4]);
		} else parts.push(m[5] + stripCssComments(m[6]) + m[7]);
		at = re.lastIndex;
	}
	parts.push(html.slice(at).replace(/<!--[\s\S]*?-->/g, ' '));
	return { text: parts.join(''), scripts };
}
/** T59(10) の「表の文を表の外に直書きしていない」の判定（T214 で関数に。A3 の確かめが同じ判定を写しに当てる）。
 *  src: special.html か js/ocr-page-shared.js の中身・T: 文面の表（VIDEO_TEXTS。js/ocr-page-shared.js にある）。表があれば除き、コメントを除いてから、表の文（6字以上・{…} を含まない）を探す。 */
export function findOutsideDup(src, T) {
	const tbl = /const VIDEO_TEXTS = \{([\s\S]*?)\r?\n\};/.exec(src);
	const stripped = stripHtmlComments(tbl ? src.replace(tbl[0], '') : src);
	const outside = stripped.text;
	const dup = Object.entries(T).filter(([, v]) => v.length >= 6 && !/\{/.test(v) && outside.includes(v) && !/^(OCR処理|画像を結合)/.test(v));
	const scriptsOk = stripped.scripts.length > 0 && stripped.scripts.every((x) => x.ok || !x.origOk);
	return { tbl: !!tbl, dup, scriptsOk, scripts: stripped.scripts };
}
export async function register89(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const closeNotices = async (page) => {
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
	};
	/** special を③で開き、作り物の画（__synth）を読み込んでおく */
	const openSp = async (w = 375, theme) => {
		const sp = await openPage(browser, base, 'special.html', { width: w, height: w < 641 ? 812 : 800 }, EMPTY);
		await sp.page.evaluate((t) => { localStorage.setItem('umaSkillDeck:stepTab', '2'); if (t) localStorage.setItem('uma-tools-theme', t); }, theme || null);
		await reloadReady(sp.page);
		await closeNotices(sp.page);
		await sp.page.waitForTimeout(300);
		await sp.page.evaluate(() => selectStepTab(2));
		await sp.page.addScriptTag({ content: SYNTH });
		await sp.page.waitForTimeout(150);
		return sp;
	};
	// 枠に作り物のスクショを入れる（人ごとの枚数）。File は 4バイトの PNG の頭（サムネイルは壊れて見えるが、数と同一性だけを見る）
	const seed = (page, counts, si = 0) => page.evaluate(({ counts, si }) => {
		counts.forEach((n, r) => { for (let k = 0; k < n; k++) addPersonFiles(si * 3 + r, [new File([new Uint8Array([137, 80, 78, 71, r, k])], 'shot-' + r + '-' + k + '.png', { type: 'image/png' })]); });
	}, { counts, si });
	const snapshotFiles = (page) => page.evaluate(() => { window.__before = persons.map((p) => p.files.slice()); return persons.map((p) => p.files.map((f) => f.name)); });
	const sameAsBefore = (page) => page.evaluate(() => persons.every((p, i) => p.files.length === window.__before[i].length && p.files.every((f, k) => f === window.__before[i][k])));
	// 「動画を選ぶ」を押して（ファイルの選択の窓は開かせて閉じる）→ 作り物の画を渡す。o.slow … フレームを描く前の待ち ms（進捗・取り消しを見るため）
	const runSynth = async (page, o = {}) => {
		const chooser = await pickVideo(page);
		const accept = chooser ? await chooser.element().getAttribute('accept') : null;
		await page.evaluate(({ path, slow }) => {
			const s = __synth.make(path ? { path } : {});
			const src = slow ? Object.assign({}, s.source, { drawAt: async (...a) => { await new Promise((r) => setTimeout(r, slow)); return s.source.drawAt(...a); } }) : s.source;
			window.__videoRun = onVideoChosen(src);
		}, { path: o.path || null, slow: o.slow || 0 });
		return { chooser: !!chooser, accept };
	};
	const waitRun = (page) => page.evaluate(() => window.__videoRun);

	/* ── (1) 入口（T106: 「静止画｜動画」の2つ並び） ─── */
	for (const w of [375, 1280]) {
		await block(`T59動画(1) ${w}px 入口: タブの行の右端に「静止画｜動画α」（片方だけ ON・「3列｜2列」と同じ塗り）・行は折り返さない`, async () => {
			const sp = await openSp(w);
			const read = () => sp.page.evaluate(() => {
				const rr = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) }; };
				const seg = document.getElementById('upload-mode'), row = seg.parentElement, btns = [...seg.querySelectorAll('button')];
				const on = (b) => { const c = getComputedStyle(b); return c.backgroundColor + '/' + c.color; };
				const c3 = document.querySelector('#stitch-parts-panel .stitch-cols-btn[aria-pressed="true"]'), c2 = document.querySelector('#stitch-parts-panel .stitch-cols-btn[aria-pressed="false"]');
				const hit = (b) => { const r = b.getBoundingClientRect(); return [[r.x + r.width / 2, r.y + r.height / 2], [r.x + r.width / 2, r.y - 5], [r.x + r.width / 2, r.bottom + 5]].every(([x, y]) => document.elementFromPoint(x, y) === b); };
				return { role: seg.getAttribute('role'), inRow: !!row.querySelector('#personset-tabs'), last: row.lastElementChild === seg, row: rr(row), tabs: rr(document.getElementById('personset-tabs')), seg: rr(seg),
					texts: btns.map((b) => b.textContent), pressed: btns.map((b) => b.getAttribute('aria-pressed')), fills: btns.map(on), colsOn: on(c3), colsOff: on(c2), hit: btns.map(hit),
					mode: document.body.getAttribute('data-upload-mode'), sw: document.documentElement.scrollWidth, iw: window.innerWidth,
					script: [...document.scripts].map((s) => s.getAttribute('src') || '').filter((s) => /js\/(common|stitch|video-frames)\.js/.test(s)).map((s) => s.replace(/\?.*/, '')) };
			});
			const m = await read();
			assert(m.role === 'group' && m.inRow && m.last && m.seg.right <= m.row.right, `T59(1) ${w}px 切り替えはタブの行の右端`, m);
			assert(m.texts.join() === '静止画,動画', `T59(1) ${w}px 左が「静止画」・右が「動画」（T359 で β を外した）`, m.texts);
			assert(m.pressed.join() === 'true,false' && m.mode === 'shot' && m.fills[0] === m.colsOn && m.fills[1] === m.colsOff, `T59(1) ${w}px 初期は静止画が ON。塗りは「3列｜2列」と同じ`, m);
			assert(m.row.h === (w < 641 ? 30 : 32) && m.seg.y >= m.row.y - 2 && m.seg.h === (w < 641 ? 28 : 32), `T59(1) ${w}px タブの行の高さは 32px（スマホは 30px・切り替えは 28px。T359）`, { row: m.row, seg: m.seg });
			assert(m.hit.every(Boolean), `T59(1) ${w}px 押せる高さは枠の上下にも広がる（44px）`, m.hit);
			await sp.page.click('[data-upload-mode-btn="video"]');
			const v = await read();
			assert(v.pressed.join() === 'false,true' && v.mode === 'video' && v.fills[1] === v.colsOn && v.fills[0] === v.colsOff, `T59(1) ${w}px 動画を押すと動画だけが ON`, v);
			await sp.page.click('[data-upload-mode-btn="video"]');
			assert((await read()).mode === 'video', `T59(1) ${w}px ON の側をもう一度押しても切り替わらない`, null);
			assert(JSON.stringify(m.script) === JSON.stringify(['js/common.js', 'js/stitch.js', 'js/video-frames.js']), `T59(1) ${w}px js/video-frames.js を common.js・stitch.js の後に読む`, m.script);
			assert(m.sw <= m.iw, `T59(1) ${w}px 横スクロールなし`, m);
			assert(jsErrors(sp.errors).length === 0, `T59(1) ${w}px コンソールのエラー0`, sp.errors);
			await sp.ctx.close();
		});
	}

	// T139（決定 519〜522）: UmaExam にも動画の入口を置いた。前の期待値は「UmaExam には動画の入口が無く、video-frames.js も読まない」。
	// 今は「入口があり、video-frames.js・pc-capture.js を読み、画面の文の表（VIDEO_TEXTS）は UmaStar と同じ」を見る
	await block('T59動画(1b) UmaExam にも動画の入口がある（js/video-frames.js・js/pc-capture.js を読む・文の表は UmaStar と同じ。T139）', async () => {
		const ex = await openPage(browser, base, 'exam.html', { width: 375, height: 812 });
		await closeNotices(ex.page);
		await ex.page.evaluate(() => selectStepTab(2));
		await ex.page.waitForTimeout(200);
		const r = await ex.page.evaluate(() => ({ btn: !!document.querySelector('#upload-mode') && !!document.querySelector('.video-pick-btn'), lib: typeof window.UmaVideoFrames, cap: typeof window.UmaPcCapture,
			script: [...document.scripts].filter((s) => /video-frames|pc-capture/.test(s.src)).length, tabs: !!document.getElementById('personset-tabs'), texts: JSON.stringify(VIDEO_TEXTS) }));
		assert(r.tabs && r.btn && r.lib === 'object' && r.cap === 'object' && r.script === 2, 'T59(1b) UmaExam にはタブの行と動画の入口があり、video-frames.js・pc-capture.js を読む', Object.assign({}, r, { texts: undefined }));
		const sp = await openPage(browser, base, 'special.html', { width: 375, height: 812 });
		const st = await sp.page.evaluate(() => JSON.stringify(VIDEO_TEXTS));
		assert(r.texts === st, 'T59(1b) UmaExam の画面の文の表（VIDEO_TEXTS）は UmaStar と同じ（キーと文）', r.texts === st ? null : { exam: r.texts.length, star: st.length });
		await sp.ctx.close();
		await ex.ctx.close();
	});

	/* ── (2) 「動画を選ぶ」: 小窓を出さずにファイルの選択（T106 の (3)・決定 271・272） ─── */
	for (const w of [375, 1280]) {
		await block(`T59動画(2) ${w}px 「動画を選ぶ」ですぐファイルの選択（accept="video/*"）・小窓は無い・親Bセットのタブなら親Bセットへ`, async () => {
			const sp = await openSp(w);
			const chooser = await pickVideo(sp.page);
			const acc = chooser ? await chooser.element().getAttribute('accept') : null;
			const a = await sp.page.evaluate(() => ({ sheet: !!document.querySelector('#video-sheet, .video-sheet, [role="dialog"]:not([hidden]) .video-howto'), pend: videoPending && videoPending.setIdx }));
			assert(chooser && acc === 'video/*' && !a.sheet && a.pend === 0, `T59(2) ${w}px 押すとすぐファイルの選択が開き、小窓は出ない`, { chooser: !!chooser, acc, a });
			await sp.page.evaluate(() => selectPersonSet(1));
			await pickVideo(sp.page);
			assert(await sp.page.evaluate(() => videoPending && videoPending.setIdx) === 1, `T59(2) ${w}px 親Bセットのタブでは入れる先が親Bセット`, null);
			assert(jsErrors(sp.errors).length === 0, `T59(2) ${w}px コンソールのエラー0`, sp.errors);
			await sp.ctx.close();
		});
	}

	/* ── (3) すでに画像があるとき: 確かめずに置き換える（決定 272） ─── */
	await block('T59動画(3) すでに画像があるセットでも確かめない: 押すとすぐファイルの選択。選ばずに戻れば枠はそのまま', async () => {
		const sp = await openSp(375);
		await seed(sp.page, [2, 2, 1]);
		await snapshotFiles(sp.page);
		const chooser = await pickVideo(sp.page);
		assert(!!chooser && !(await sp.page.evaluate(() => !!document.querySelector('#video-sheet, .video-exist'))), 'T59(3) 確かめの小窓は出ず、ファイルの選択が開く', null);
		await chooser.setFiles([]);
		await sp.page.waitForTimeout(100);
		assert(await sameAsBefore(sp.page), 'T59(3) 選ばずに戻れば枠の画像はそのまま', null);
		assert(jsErrors(sp.errors).length === 0, 'T59(3) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});

	/* ── (4) 置き換え・終わった後 ──────────────────── */
	for (const w of [375, 1280]) {
		await block(`T59動画(4) ${w}px 置き換えて取り込む: 枠の中身は動画のフレームだけ・何枚取ったかは画面に出さない（T106 の (8)）・人ごとの「動画の画像」の1行`, async () => {
			const sp = await openSp(w);
			await seed(sp.page, [2, 2, 1]);
			const pick = await runSynth(sp.page);
			const res = await waitRun(sp.page);
			const m = await sp.page.evaluate(() => {
				const tiles = [0, 1, 2].map((i) => { const t = document.querySelector('.person-image-list[data-person="' + i + '"] .video-tile'); return t ? { text: [...t.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(), hint: (t.querySelector('small') || {}).textContent, img: !!t.querySelector('img'), tag: t.tagName } : null; });
				const thumbs = [0, 1, 2].map((i) => document.querySelectorAll('.person-image-list[data-person="' + i + '"] > div.group').length);
				return {
					n: persons.slice(0, 3).map((p) => p.files.length), names: persons.slice(0, 3).map((p) => p.files.every((f) => /^frame-\d{6}\.jpg$/.test(f.name))),
					video: persons.slice(0, 3).map((p) => !!(p.video && p.video.files.length === p.files.length && p.video.shifts.length === p.files.length - 1 && p.video.uncertain.length === p.files.length - 1)),
					tiles, thumbs, sum: !!document.getElementById('video-summary'), text: document.getElementById('personset-A-wrap').parentElement.innerText,
					badge: document.getElementById('image-count-badge').hidden,
					tab: (document.querySelector('#personset-tabs [data-tab-id="0"] .uma-subtab-count') || {}).textContent,
					prog: !!document.getElementById('video-progress'), err: !!document.getElementById('video-error'),
					busy: !!document.querySelector('.video-busy'), btnDis: document.querySelector('[data-upload-mode-btn="video"]').disabled,
					tileH: (() => { const t = document.querySelector('.video-tile'); return t ? Math.round(t.getBoundingClientRect().height) : null; })()
				};
			});
			assert(pick.chooser && pick.accept === 'video/*', `T59(4) ${w}px 「動画を選ぶ」でファイルの選択が開く`, pick);
			assert(res && res.ok === true && m.n.every((x) => x >= 2) && m.names.every(Boolean) && m.video.every(Boolean), `T59(4) ${w}px 3人の枠が動画のフレーム（frame-NNNNNN.jpg）だけに置き換わり、人ごとのずれ・確かでない継ぎ目を持つ`, { res, m });
			assert(m.tiles.every((t, i) => t && t.tag === 'BUTTON' && t.text === '動画の画像' && t.hint === '押すと全部を表示' && t.img) && m.thumbs.every((x) => x === 0),
				`T59(4) ${w}px 人ごとに「動画の画像」の1行（押すと全部を表示。枚数は出さない）だけで、サムネイルは並べない`, m.tiles);
			assert(!m.sum && !/\d+枚/.test(m.text.replace('それぞれで1枚にまとめて', '')) &&!/動画から/.test(m.text), `T59(4) ${w}px 何枚取ったかの文は無い`, m.text);
			assert(!m.tab && m.badge, `T59(4) ${w}px タブとステップの枚数にも動画の枚数は出ない`, { tab: m.tab, badge: m.badge });
			assert(!m.prog && !m.err && !m.busy && !m.btnDis, `T59(4) ${w}px 終わると進捗の箱が消え、枠は元の濃さ・入口はまた押せる`, m);
			// 「動画の画像」を押すと全部のサムネイルが出る（T82: 3列は結合画像の下の「親ごとの画像を見る」で出してから）
			await sp.page.click('#personset-A-wrap .video-showcols');
			await sp.page.click('.person-image-list[data-person="1"] .video-tile');
			const ex = await sp.page.evaluate(() => ({ tile: !!document.querySelector('.person-image-list[data-person="1"] .video-tile'), thumbs: document.querySelectorAll('.person-image-list[data-person="1"] > div.group').length, still: !!persons[1].video }));
			assert(!ex.tile && ex.thumbs === m.n[1] && ex.still, `T59(4) ${w}px 「動画の画像」を押すと、その人のサムネイル ${m.n[1]}枚が並ぶ（動画から来たことは変わらない）`, ex);
			assert(jsErrors(sp.errors).length === 0, `T59(4) ${w}px コンソールのエラー0`, sp.errors);
			await sp.ctx.close();
		});
	}

	await block('T59動画(5) 親Bセットのタブなら親Bへ入る（親Aセットの画像はそのまま）', async () => {
		const sp = await openSp(375);
		await seed(sp.page, [2, 2, 1]);
		await snapshotFiles(sp.page);
		await sp.page.evaluate(() => selectPersonSet(1));
		await runSynth(sp.page);
		await waitRun(sp.page);
		const b = await sp.page.evaluate(() => ({ keep: persons.slice(0, 3).every((p, i) => p.files.every((f, k) => f === window.__before[i][k])), b: persons.slice(3).map((p) => p.files.length) }));
		assert(b.keep && b.b.every((x) => x >= 2), 'T59(5) 親B・祖B1・祖B2 に入り、親Aセットはそのまま', b);
		assert(jsErrors(sp.errors).length === 0, 'T59(5) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});

	/* ── (6) 進捗と取り消し ─────────────────────── */
	for (const w of [375, 1280]) {
		await block(`T59動画(6) ${w}px 進捗（割合のバー・段の一覧・取り消す。目安の時間なし）・処理中は枠を薄くして触れない・取り消すと枠は元のまま＋トースト`, async () => {
			const sp = await openSp(w);
			await seed(sp.page, [2, 2, 1]);
			await snapshotFiles(sp.page);
			await runSynth(sp.page, { slow: 30 });
			await sp.page.waitForSelector('#video-progress');
			await sp.page.waitForFunction(() => { const p = document.getElementById('video-progress'); return p && parseInt(p.querySelector('.video-prog-pct').textContent, 10) >= 5; }, null, { timeout: 20000 });
			const m = await sp.page.evaluate(() => {
				const p = document.getElementById('video-progress');
				const r = p.getBoundingClientRect();
				const ab = p.querySelector('[data-video-act="abort"]');
				const ar = ab.getBoundingClientRect();
				const wa = document.getElementById('personset-A-wrap');
				const bar = p.querySelector('.video-prog-bar');
				return {
					role: p.getAttribute('role'), live: p.getAttribute('aria-live'), afterRow: p.previousElementSibling && p.previousElementSibling.classList.contains('uma-subtabs-row'),
					label: p.querySelector('.video-prog-label').textContent, pct: p.querySelector('.video-prog-pct').textContent, barW: bar.style.width,
					steps: [...p.querySelectorAll('.video-steps li')].map((li) => ({ t: li.textContent.replace(/^[✓▸・]/, ''), st: li.getAttribute('data-st') })),
					foot: p.querySelector('.video-prog-foot small').textContent, abort: ab.textContent.trim(), abortH: Math.round(ar.height),
					w: Math.round(r.width), x: Math.round(r.x),
					op: getComputedStyle(wa).opacity, pe: getComputedStyle(wa).pointerEvents, btnDis: document.querySelector('[data-upload-mode-btn="video"]').disabled,
					combo: document.getElementById('process-stitch-btn').disabled, stitch: document.getElementById('stitch-btn').disabled,
					eta: /目安/.test(p.textContent)
				};
			});
			assert(m.role === 'status' && m.live === 'polite' && m.afterRow, `T59(6) ${w}px 進捗の箱はタブのすぐ下（role=status・aria-live=polite）`, m);
			assert(JSON.stringify(m.steps.map((s) => s.t)) === JSON.stringify(MOCK.steps) && m.steps.filter((s) => s.st === 'now').length === 1, `T59(6) ${w}px 段の一覧は「${MOCK.steps.join('→')}」で、今の段が1つ`, m.steps);
			const now = m.steps.find((s) => s.st === 'now');
			assert(m.label === now.t + '…' && /^\d+%$/.test(m.pct) && m.barW === m.pct, `T59(6) ${w}px 見出しは今の段＋「…」、割合（%）とバーの幅が同じ`, m);
			assert(m.foot === MOCK.foot && !m.eta && m.abort === '取り消す' && m.abortH === 44, `T59(6) ${w}px 下の行は「${MOCK.foot}」（目安の時間は出さない）と「取り消す」（高さ 44）`, m);
			assert(m.x === { 375: 11, 1280: 177 }[w] && m.w === { 375: 353, 1280: 926 }[w], `T59(6) ${w}px 進捗の箱の幅はタブの行と同じ（モックと同じ）`, m);
			assert(m.op === '0.55' && m.pe === 'none' && m.btnDis && m.combo && m.stitch, `T59(6) ${w}px 処理中は枠を薄く（0.55）して触れない・入口と処理のボタンは押せない`, m);
			await sp.page.click('#video-progress [data-video-act="abort"]');
			await waitRun(sp.page);
			const c = await sp.page.evaluate(() => {
				const t = document.getElementById('toast');
				return { prog: !!document.getElementById('video-progress'), toast: document.getElementById('toast-message').textContent, shown: !t.classList.contains('opacity-0'),
					op: getComputedStyle(document.getElementById('personset-A-wrap')).opacity, btnDis: document.querySelector('[data-upload-mode-btn="video"]').disabled, err: !!document.getElementById('video-error'), sum: !!document.getElementById('video-summary'),
					video: persons.some((p) => p.video) };
			});
			assert(await sameAsBefore(sp.page), `T59(6) ${w}px 取り消すと枠の画像は元のまま`, null);
			assert(!c.prog && c.toast === MOCK.cancel && c.shown && c.op === '1' && !c.btnDis && !c.err && !c.sum && !c.video, `T59(6) ${w}px 取り消した後: トースト「${MOCK.cancel}」・進捗の箱は消え、失敗・知らせの箱は出ない`, c);
			assert(jsErrors(sp.errors).length === 0, `T59(6) ${w}px コンソールのエラー0`, sp.errors);
			await sp.ctx.close();
		});
	}

	/* ── (7) 失敗の出し分け ─────────────────────── */
	await block('T59動画(7) 失敗の文の出し分け（e.code ごと・人が3人でない）: タブのすぐ下の赤の箱・枠は元のまま', async () => {
		const sp = await openSp(375);
		await seed(sp.page, [2, 2, 1]);
		await snapshotFiles(sp.page);
		const CASES = [['decode', 'unreadable'], ['no-video-track', 'unreadable'], ['no-duration', 'unreadable'], ['blank-grab', 'unreadable'], ['band', 'noscreenList'], ['too-few', 'noscreenList'], ['too-many', 'fast']];
		const got = [];
		for (const [code] of CASES) {
			await pickVideo(sp.page);
			await sp.page.evaluate((code) => {
				const src = { kind: 'canvas', width: 720, height: 1560, duration: 4, drawAt: async () => { const e = new Error('作り物の失敗'); e.code = code; throw e; }, close() {} };
				return onVideoChosen(src);
			}, code);
			got.push(await sp.page.evaluate(() => { const e = document.getElementById('video-error'); return e ? { t: e.querySelector('.video-error-text').textContent, role: e.getAttribute('role'), afterRow: e.previousElementSibling && e.previousElementSibling.classList.contains('uma-subtabs-row'), n: document.querySelectorAll('#video-error').length } : null; }));
		}
		CASES.forEach(([code, key], i) => {
			assert(got[i] && got[i].t === MOCK.err[key] + MOCK.keep && got[i].role === 'alert' && got[i].afterRow && got[i].n === 1, `T59(7) e.code=${code} → 「${MOCK.err[key].slice(0, 16)}…」＋「${MOCK.keep}」（タブのすぐ下・role=alert・1つだけ）`, got[i]);
		});
		// 本物の失敗: 動画でないファイル（videoSource が decode）・人が1人（親の途中で終わる作り物の画。T85 で速く通り過ぎた頭も見つけるようになったので jump から替えた）
		await pickVideo(sp.page);
		await sp.page.evaluate(() => onVideoChosen(new File([new Uint8Array(64)], 'broken.mp4', { type: 'video/mp4' })));
		const dec = await sp.page.evaluate(() => (document.querySelector('#video-error .video-error-text') || {}).textContent);
		assert(dec === MOCK.err.unreadable + MOCK.keep, 'T59(7) 本物の読めないファイル → 読めない動画の文', dec);
		// T188（決定 772）: 1〜3人は受け入れるので、止まるのは0人・4人以上。作り物の動画の部品の選ぶ処理を差し替え、4人に分かれたことにする
		await pickVideo(sp.page);
		await sp.page.evaluate(async () => {
			const real = window.UmaVideoFrames;
			const two = () => ({ files: [new File([new Uint8Array(8)], 'a.png'), new File([new Uint8Array(8)], 'b.png')], shifts: [0], uncertain: [false], still: [], anchorY: 0 });
			window.UmaVideoFrames = Object.assign({}, real, { selectFrames: async () => ({ persons: [two(), two(), two(), two()], tm: {} }) });
			try { await onVideoChosen(__synth.make({}).source); } finally { window.UmaVideoFrames = real; }
		});
		const sp1 = await sp.page.evaluate(() => (document.querySelector('#video-error .video-error-text') || {}).textContent);
		assert(sp1 === MOCK.err.split(4) + MOCK.keep, 'T59(7) 人が4人以上（見つかったのは 4人）→ 人が分けられない文（数はその時の値）', sp1);
		assert(await sameAsBefore(sp.page), 'T59(7) どの失敗でも枠の画像は元のまま', null);
		const other = await sp.page.evaluate(() => ({ prog: !!document.getElementById('video-progress'), sum: !!document.getElementById('video-summary'), video: persons.some((p) => p.video), op: getComputedStyle(document.getElementById('personset-A-wrap')).opacity }));
		assert(!other.prog && !other.sum && !other.video && other.op === '1', 'T59(7) 失敗の後は進捗の箱が消え、知らせは出ず、枠は元の濃さ', other);
		const long = await sp.page.evaluate(() => Object.values(VIDEO_TEXTS).some((t) => /長すぎ/.test(t)));
		assert(!long, 'T59(7) 「長すぎます」の失敗は無い（V1-2 では長さの上限を設けない）', null);
		// 次に動画を選ぶと失敗の箱は消える
		await runSynth(sp.page);
		await waitRun(sp.page);
		const cleared = await sp.page.evaluate(() => ({ err: !!document.getElementById('video-error'), sum: !!document.getElementById('video-summary') }));
		assert(!cleared.err && !cleared.sum, 'T59(7) 次に取り込むと失敗の箱は消える', cleared);
		assert(jsErrors(sp.errors).filter((e) => !/作り物の失敗|動画を読めない|人が3人に分かれない|人が1〜3人に分かれない/.test(e)).length === 0, 'T59(7) コンソールのエラー0（失敗の記録を除く）', sp.errors);
		await sp.ctx.close();
	});

	/* ── (8) 結合: composePerson と stitchOnePerson ─────── */
	await block('T59動画(8) 結合: 動画から来た人は composePerson（ずれで組み立て）・枠の画像を消す／足すをした人は stitchOnePerson に戻る・高さは stitchOnePerson と同じ', async () => {
		const sp = await openSp(1280);
		await runSynth(sp.page);
		await waitRun(sp.page);
		const run = () => sp.page.evaluate(async () => {
			const calls = [];
			const orig = window.stitchOnePerson;
			window.stitchOnePerson = async (files, label) => { calls.push(label); return orig(files, label); };
			devGeometry = [];
			try { await runImageStitching({ keepClosed: true, quiet: true }); } finally { window.stitchOnePerson = orig; }
			const img = document.querySelector('#stitch-result-content img');
			return { stitch: calls, video: devGeometry.filter((l) => /^\[動画\] .+: 動画のずれで組み立て/.test(l)).map((l) => /^\[動画\] (\S+):/.exec(l)[1]), img: !!img,
				err: (document.querySelector('#stitch-result-content .border-red-200') || {}).textContent || null };
		});
		const r1 = await run();
		assert(r1.img && !r1.err && r1.stitch.length === 0 && JSON.stringify(r1.video) === JSON.stringify(['親A', '祖A1', '祖A2']), 'T59(8) 取り込んだ直後: 3人とも composePerson（stitchOnePerson は呼ばない）で結合画像ができる', r1);
		// 高さの比べ: 同じ files で stitchOnePerson と composePerson
		const hh = await sp.page.evaluate(async () => {
			const out = [];
			for (let i = 0; i < 3; i++) {
				const p = persons[i];
				const a = await UmaVideoFrames.composePerson(p.files, p.video.shifts, p.video.uncertain, PERSON_LABELS[i]);
				const b = await stitchOnePerson(p.files, PERSON_LABELS[i]);
				out.push([a.height, b.height]);
			}
			return out;
		});
		assert(hh.every(([a, b]) => a === b && a > 1000), 'T59(8) 3人の composePerson の高さが、同じ画像の stitchOnePerson と同じ', hh);
		// 祖A1 の画像を1枚消す・祖A2 に1枚足す → その2人は stitchOnePerson に戻る
		await sp.page.evaluate(() => {
			removePersonImage(1, persons[1].files.length - 1);
			const f = persons[0].files[0];
			addPersonFiles(2, [new File([f], 'extra.jpg', { type: 'image/jpeg' })]);
		});
		const st = await sp.page.evaluate(() => ({ v: persons.slice(0, 3).map((p) => !!p.video), tile: [0, 1, 2].map((i) => !!document.querySelector('.person-image-list[data-person="' + i + '"] .video-tile')),
			thumbs: [1, 2].map((i) => document.querySelectorAll('.person-image-list[data-person="' + i + '"] > div.group').length), n: [1, 2].map((i) => persons[i].files.length) }));
		assert(JSON.stringify(st.v) === '[true,false,false]' && JSON.stringify(st.tile) === '[true,false,false]' && st.thumbs[0] === st.n[0] && st.thumbs[1] === st.n[1],
			'T59(8) 枠を触った人（祖A1 消す・祖A2 足す）は動画の印が外れ、サムネイルが全部並ぶ', st);
		const r2 = await run();
		assert(JSON.stringify(r2.video) === '["親A"]' && JSON.stringify(r2.stitch) === '["祖A1","祖A2"]', 'T59(8) 次の結合: 親A は composePerson、祖A1・祖A2 は stitchOnePerson', r2);
		// 「セットをクリア」で動画の印も消える
		await sp.page.evaluate(() => clearPersonSet(0));
		const cl = await sp.page.evaluate(() => persons.slice(0, 3).map((p) => p.video || null));
		assert(cl.every((v) => v === null), 'T59(8) 「セットをクリア」で動画の印も消える', cl);
		assert(jsErrors(sp.errors).length === 0, 'T59(8) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});

	/* ── (9) 人の単位の警告 ─────────────────────── */
	await block('T59動画(9) 人の単位の警告（モックの vwarn）: 確かでない継ぎ目のある人を結合の結果の上の黄色の箱で知らせる（0人は出さない・1人・3人）', async () => {
		const sp = await openSp(375);
		await runSynth(sp.page);
		await waitRun(sp.page);
		const run = (flags) => sp.page.evaluate(async (flags) => {
			persons.slice(0, 3).forEach((p, i) => { p.video.uncertain = p.video.uncertain.map((_, k) => flags[i] && k === 0); });
			await runImageStitching({ keepClosed: true, quiet: true });
			const blk = document.querySelector('#stitch-result-content > div');
			const w = blk && blk.querySelector('.video-warn');
			const img = blk && blk.querySelector('img');
			return { warn: w ? w.textContent.trim() : null, role: w && w.getAttribute('role'), amber: w ? w.classList.contains('border-amber-200') && w.classList.contains('bg-amber-50') : null,
				aboveImg: !!(w && img && (w.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING)), icon: !!(w && w.querySelector('svg')),
				seamBox: !!(blk && [...blk.querySelectorAll('p')].some((p) => /一部の継ぎ目の一致度が低いため/.test(p.textContent))) };
		}, flags);
		const r0 = await run([false, false, false]);
		assert(r0.warn === null && !r0.seamBox, 'T59(9) 0人: 黄色の箱は出ない', r0);
		const r1 = await run([false, true, false]);
		assert(r1.warn === MOCK.warn('祖A1') && r1.role === 'status' && r1.amber && r1.aboveImg && r1.icon, 'T59(9) 1人: 「祖A1 の結合の一部が…」（黄色の箱・三角のアイコン・結果の画像の上）', r1);
		assert(!r1.seamBox, 'T59(9) 動画から来た人の継ぎ目は、画像の番号の継ぎ目の警告（一部の継ぎ目の一致度が低いため…）には出さない', r1);
		const r3 = await run([true, true, true]);
		assert(r3.warn === MOCK.warn('親A・祖A1・祖A2'), 'T59(9) 3人: 「親A・祖A1・祖A2 の結合の一部が…」', r3);
		assert(jsErrors(sp.errors).length === 0, 'T59(9) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});

	/* ── (10) 文面の表と CSV ─────────────────────── */
	await block('T59動画(10) 文面の表（VIDEO_TEXTS）: モックの文と同じ・「含め」を使わない・Handoff の CSV（text-list）の行と一致', async () => {
		const sp = await openSp(375);
		const T = await sp.page.evaluate(() => Object.assign({}, VIDEO_TEXTS));
		const pairs = [['video.entry.shot', '静止画'], ['video.entry.video', '動画'], ['video.howto.title', '撮り方'], ['video.howto.step1', '・親から祖2の一番下までゆっくりスクロール。'], ['video.howto.step2', '・スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにする。'],
			['video.prog.read', MOCK.steps[0]], ['video.prog.done', MOCK.steps[4]], ['video.prog.foot', MOCK.foot], ['video.toast.cancel', MOCK.cancel], ['video.err.keep', MOCK.keep],
			['video.err.unreadable', MOCK.err.unreadable], ['video.err.noscreen', MOCK.err.noscreen], ['video.err.noscreenList', MOCK.err.noscreenList], ['video.err.fast', MOCK.err.fast],
			['video.howto.list', '・「因子一覧」も使えます。6人分は1人目→2人目の順にスクロール。']];
		const bad = pairs.filter(([k, v]) => T[k] !== v);
		assert(bad.length === 0, 'T59(10) 文面の表の文がモックの文と同じ（' + pairs.length + '件）', bad.map(([k, v]) => ({ k, table: T[k], mock: v })));
		assert(T['video.prog.person'] === '{人} のフレームを選んでいます' && T['video.err.split'] === MOCK.err.split('{N}') && T['video.warn.person'] === MOCK.warn('{人}'),
			'T59(10) 数や名前が入る文は {人}・{N} で書く', T);
		assert(!Object.values(T).some((t) => /含め/.test(t)), 'T59(10) 文面に「含め…」「含められません」を使わない', null);
		// 画面の文がすべて表から来ている（コードの中に同じ文を直書きしていない）: special.html と js/ocr-page-shared.js の中で、表の値が表の外に出てこない
		// T214: 画面に出ないコメント（HTML・CSS・JS）の中の字は数えない（stripHtmlComments・findOutsideDup。T212-H3 の CSS のコメントの「ウィンドウから取り込む」で NG になっていた）
		const od = findOutsideDup(fs.readFileSync(path.join(REPO_ROOT, 'special.html'), 'utf8'), T);
		assert(!od.tbl && od.scriptsOk && od.dup.length === 0, 'T59(10) 表の文を表の外に直書きしていない（special.html。コメントの中は数えない・コメントを除いたあとの JS が構文として読める）', { dup: od.dup, scripts: od.scripts });
		// 共通ファイルは JS だけなので、表を除いた残りを <script> に包んで同じ判定に当てる
		const shared = fs.readFileSync(path.join(REPO_ROOT, 'js/ocr-page-shared.js'), 'utf8').replace(/\r\n/g, '\n');
		const tbl = /const VIDEO_TEXTS = \{[\s\S]*?\n\};/.exec(shared);
		const os = findOutsideDup('<script>' + (tbl ? shared.replace(tbl[0], '') : shared) + '</script>', T);
		assert(!!tbl && os.scriptsOk && os.dup.length === 0, 'T59(10) 表の文を表の外に直書きしていない（js/ocr-page-shared.js）', { dup: os.dup });
		// CSV（Handoff の text-list。置き場は .skillset-assets.json の "textList"。無い環境では飛ばす）
		let csvPath = null;
		try { const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, '.skillset-assets.json'), 'utf8')); if (cfg.textList) csvPath = path.join(cfg.textList, 'T59-video-texts.csv'); } catch { /* 無い */ }
		if (!csvPath || !fs.existsSync(csvPath)) { console.log('     [飛ばした] T59(10) CSV の置き場が設定されていない（.skillset-assets.json の "textList"）'); }
		else {
			const raw = fs.readFileSync(csvPath, 'utf8');
			const bom = raw.charCodeAt(0) === 0xFEFF;
			const rows = parseCsv(raw.replace(/^﻿/, ''));
			const head = rows.shift();
			const byId = new Map(rows.map((r) => [r[0], r]));
			const miss = Object.keys(T).filter((k) => !byId.has(k) || byId.get(k)[4] !== T[k]);
			const extra = rows.filter((r) => !(r[0] in T)).map((r) => r[0]);
			assert(bom && JSON.stringify(head) === JSON.stringify(['ID', 'ツール', '場所', '種類', '今の文', '修正案', 'メモ', '状態']), 'T59(10) CSV は UTF-8（BOM 付き）・列は ID・ツール・場所・種類・今の文・修正案・メモ・状態', head);
			assert(miss.length === 0 && extra.length === 0 && rows.length === Object.keys(T).length, 'T59(10) CSV の行（' + rows.length + '）と文面の表（' + Object.keys(T).length + '）の ID と今の文が一致', { miss, extra });
			assert(rows.every((r) => r[1] === 'UmaStar' && r[5] === '' && r[7] === '未確認'), 'T59(10) CSV のツールは UmaStar・修正案は空・状態は「未確認」', rows.filter((r) => !(r[1] === 'UmaStar' && r[5] === '' && r[7] === '未確認')).map((r) => r[0]));
		}
		await sp.ctx.close();
	});

	/* ── (11) ダーク ──────────────────────────── */
	await block('T59動画(11) 375px ダーク: 切り替えと「？」の文が今の色のトークンで描かれる（字が読める）', async () => {
		const sp = await openSp(375, 'dark');
		const theme = await sp.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
		await sp.page.click('[data-upload-mode-btn="video"]');
		await sp.page.click('#personset-A-wrap .video-howto-btn');
		const b = await sp.page.evaluate(() => { const s = document.querySelector('#personset-A-wrap .video-howto-box'); const cs = getComputedStyle(s); const on = getComputedStyle(document.querySelector('[data-upload-mode-btn="video"]')); return { bg: cs.backgroundColor, color: cs.color, onBg: on.backgroundColor, onColor: on.color }; });
		assert(theme === 'dark' && b.bg !== 'rgb(255, 255, 255)' && b.bg !== b.color && b.onBg !== b.onColor, 'T59(11) ダークでも地と字が分かれる', { theme, b });
		assert(jsErrors(sp.errors).length === 0, 'T59(11) コンソールのエラー0', sp.errors);
		await sp.ctx.close();
	});
}

function parseCsv(s) {
	const rows = []; let row = [], cur = '', q = false;
	for (let i = 0; i < s.length; i++) {
		const c = s[i];
		if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
		if (c === '"') q = true;
		else if (c === ',') { row.push(cur); cur = ''; }
		else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
		else cur += c;
	}
	if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
	return rows;
}
