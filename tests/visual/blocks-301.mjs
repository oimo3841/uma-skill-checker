// T301（2026-12-23）の検査。UmaStar OCR と UmaExam OCR の両方が使う関数を js/ocr-page-shared.js へ移した。
//  (1) 定義は共通ファイルに1つだけ・どちらのページにも残っていない（片方のページに書き戻すと、あとから読まれるそちらが勝ち、直しが片方に効かなくなる）
//  (2) 移す前にどの検査も動かしていなかった関数の動き: 開発ログの1行（formatEntry）・コピーの古い方法（legacyCopy）
//  (3) UmaExam の側で動かしていなかった関数の動き: 取り込み中の枠（renderCaptureBox）・映像の片付け（removeCaptureVideo）。両方のページで見る
//  (4) T302 で移した32個のうち、UmaExam の側で動かしていなかった関数の動き: 取り込み中の青い枠と残り時間（renderCaptureTick）。両方のページで見る
//  (5) T303 で移した38個のうち、どちらかのページで動かしていなかった関数の動き: 動画のファイルの選択（onVideoFileInput）・取り込みの失敗（showCaptureFail）と終わり（onCaptureStopped）・動画のタイル（expandVideoTile）・開発ログのコピー（copyDevLog）
//  (6) 保存済みの値（入れ方の選択・保存の名前・お知らせの既読）を、ページごとの鍵で読み書きする。鍵の字はここに直に書く（製品の定数を読まない）
// run-smoke.mjs の末尾から register301() で呼ばれる（`npm run test:visual -- --only=T301`）。

const PAGES = ['special.html', 'exam.html'];
const SHARED = 'js/ocr-page-shared.js';

export async function register301({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

	await block('T301(1) 両ページで共有する関数の定義は js/ocr-page-shared.js に1つだけ（どちらのページにも同じ名前の定義が無い・両ページが読む）', async () => {
		const namesOf = (src, indent) => [...src.matchAll(new RegExp('^' + indent + '(?:async )?(?:function|const|let|var) +([A-Za-z_$][\\w$]*)', 'gm'))].map((m) => m[1]);
		const names = namesOf(read(SHARED), '').filter((n) => n !== 'OCR_PAGE_SHARED_JS_VERSION');
		assert(names.length >= 190 && new Set(names).size === names.length, 'T301(1) 共通ファイルの名前は190個以上・重なり無し', names.length);
		for (const f of PAGES) {
			const src = read(f), own = new Set(namesOf(src, '\\t\\t'));
			assert(own.size > 200, 'T301(1) ' + f + ' の名前を数えられている', own.size);
			assert(names.every((n) => !own.has(n)), 'T301(1) ' + f + ' に同じ名前の定義が無い', names.filter((n) => own.has(n)));
			assert((src.match(/<script src="js\/ocr-page-shared\.js\?v=/g) || []).length === 1, 'T301(1) ' + f + ' が共通ファイルを1回読む');
		}
	});

	for (const file of PAGES) {
		await block('T301(2) ' + file + ': 開発ログの1行の形・コピーの古い方法（新しい方法が無いブラウザ）', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file);
			const r = await page.evaluate(() => {
				const lines = [
					formatEntry({ text: 'コーナー巧者O', conf: 71.6, norm: 'コナ巧者○', best: 'コーナー巧者○', dist: 1, reason: '惜しい' }),
					formatEntry({ text: 'あいう', conf: null, norm: 'あいう', best: null, reason: '候補から遠すぎる' }),
					formatEntry({ text: 'あいう', norm: 'あいう', best: '', reason: '候補なし' }),
					formatEntry({ text: 'あ', conf: 0, norm: 'あ', best: null, reason: 'r' })
				];
				// コピー: execCommand を控えに替えて、選ばれている文字を見る
				const own = document.execCommand, clip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
				const calls = [];
				const ta = document.createElement('textarea');
				ta.value = 'テスト\t3';
				document.body.appendChild(ta);
				document.execCommand = (c) => { const el = document.activeElement; calls.push([c, el === ta ? el.value.slice(el.selectionStart, el.selectionEnd) : null]); return true; };
				legacyCopy(ta);
				let threw = null;
				document.execCommand = () => { throw new Error('使えない'); };
				try { legacyCopy(ta); legacyCopy(null); } catch (e) { threw = String(e); }
				// 結果の「コピー」: 新しい方法が無いときは #copy-data を選んで古い方法でコピーする
				const box = document.getElementById('copy-data'), sel = box.select, picked = [];
				box.select = function () { picked.push(this.id); };
				document.execCommand = (c) => { calls.push([c, 'copy-data']); return true; };
				Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
				copyToClipboard();
				if (clip) Object.defineProperty(navigator, 'clipboard', clip); else delete navigator.clipboard;
				box.select = sel; document.execCommand = own; ta.remove();
				return { lines, calls, threw, picked, toast: document.getElementById('toast-message').textContent };
			});
			assert(r.lines[0] === '    "コーナー巧者O" conf=72\n      正規化: コナ巧者○\n       → 候補: コーナー巧者○（距離1 / 惜しい）', 'T301(2) ' + file + ' 候補があるときの1行（conf は四捨五入）', r.lines[0]);
			assert(r.lines[1] === '    "あいう"\n      正規化: あいう\n       → 候補から遠すぎる' && r.lines[2] === '    "あいう"\n      正規化: あいう\n       → 候補なし', 'T301(2) ' + file + ' 候補も conf も無いときの1行', r.lines.slice(1, 3));
			assert(r.lines[3].startsWith('    "あ" conf=0\n'), 'T301(2) ' + file + ' conf が 0 でも出す', r.lines[3]);
			assert(JSON.stringify(r.calls) === JSON.stringify([['copy', 'テスト\t3'], ['copy', 'copy-data']]), 'T301(2) ' + file + ' 欄の文字を全部選んでからコピーする', r.calls);
			assert(r.threw === null, 'T301(2) ' + file + ' コピーできないブラウザでも止まらない', r.threw);
			assert(r.picked.join() === 'copy-data' && /コピーしました/.test(r.toast), 'T301(2) ' + file + ' 結果の「コピー」は、新しい方法が無ければ古い方法で #copy-data をコピーする', { picked: r.picked, toast: r.toast });
			assert(jsErrors(errors).length === 0, 'T301(2) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T301(3) ' + file + ': 取り込み中の枠を出す・映像を片付けると本文の位置が戻る', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file, { width: 1600, height: 900 });
			const r = await page.evaluate(() => {
				const root = document.documentElement, props = ['--cap-side-w', '--cap-side-h', '--cap-main-max', '--cap-main-shift'];
				const stream = new MediaStream();
				renderCaptureBox(0, stream);
				const stage = videoSetPanel(0).querySelector('.video-cap-stage'), vid = document.getElementById('cap-video');
				const out = {
					on: videoSetPanel(0).classList.contains('cap-on'), box: !!stage.querySelector('#cap-box'), sameStream: vid.querySelector('video').srcObject === stream,
					howto: [...stage.querySelectorAll('.cap-howto')].map((p) => p.textContent), wantHowto: [videoText('video.howto.step1'), videoText('video.howto.step2')],
					stop: document.getElementById('cap-stop').textContent, wantStop: videoText('video.cap.stop'), timeHidden: document.getElementById('cap-time').hidden, frameHidden: document.getElementById('cap-frame').hidden
				};
				// 右の余白に出ている形にしてから片付ける
				document.body.appendChild(vid); document.body.classList.add('cap-side'); props.forEach((k) => root.style.setProperty(k, '1px'));
				removeCaptureVideo();
				out.gone = !document.getElementById('cap-video'); out.side = document.body.classList.contains('cap-side'); out.props = props.map((k) => root.style.getPropertyValue(k)).join('');
				out.boxStays = !!document.getElementById('cap-box');
				removeCaptureVideo();   // 映像が無くても止まらない
				clearCaptureStage(0);
				out.cleared = stage.childNodes.length === 0 && !videoSetPanel(0).classList.contains('cap-on');
				return out;
			});
			assert(r.on && r.box && r.sameStream && r.timeHidden && r.frameHidden, 'T301(3) ' + file + ' 枠が出て、映像に取り込みの流れが入る（残り時間と青い枠はまだ出ない）', r);
			assert(r.howto.length === 2 && r.howto.join('|') === r.wantHowto.join('|') && r.stop === r.wantStop && r.stop.length > 0, 'T301(3) ' + file + ' 撮り方の2行と止めるボタンの文は文面の表のとおり', r);
			assert(r.gone && !r.side && r.props === '' && r.boxStays, 'T301(3) ' + file + ' 映像だけが消え、本文の位置の指定が残らない', r);
			assert(r.cleared, 'T301(3) ' + file + ' 枠を片付けると空に戻る', r.cleared);
			assert(jsErrors(errors).length === 0, 'T301(3) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T301(4) ' + file + ': 取り込み中の青い枠と残り時間（見つかる前は出ない・見つかった領域に重なる・見失うと消える）', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file, { width: 1280, height: 900 });
			const r = await page.evaluate(() => {
				selectStepTab(2);
				renderCaptureTick({ rest: 10 });   // 枠が無くても止まらない
				renderCaptureBox(0, new MediaStream());
				const vid = document.getElementById('cap-video'), time = document.getElementById('cap-time'), frame = document.getElementById('cap-frame');
				const look = () => ({ time: time.hidden ? null : time.lastChild.textContent, frame: frame.hidden ? null : ['left', 'top', 'width', 'height'].map((k) => parseFloat(frame.style[k])), area: lastCaptureArea });
				const out = { before: null, tests: [] };
				renderCaptureTick({ rest: 180, width: 1920, height: 1080, area: { ok: false } });
				out.before = look();
				const area = { ok: true, x: 480, y: 270, w: 960, h: 540 };
				for (const [width, height, rest] of [[1920, 1080, 180], [1920, 1080, 59.2], [1920, 4320, 0.1]]) {
					renderCaptureTick({ rest, width, height, area });
					out.tests.push({ ...look(), box: [vid.clientWidth, vid.clientHeight], size: [width, height] });
				}
				renderCaptureTick({ rest: 5, width: 1920, height: 1080, area: null });
				out.lost = look();
				clearCaptureStage(0); removeCaptureVideo();
				return out;
			});
			assert(r.before.time === null && r.before.frame === null && r.before.area === null, 'T301(4) ' + file + ' 見つかる前は、枠も残り時間も出ない', r.before);
			assert(r.tests.map((t) => t.time).join('|') === '残り 3:00|残り 1:00|残り 0:01', 'T301(4) ' + file + ' 残り時間は、秒を切り上げて 分:秒 で出る', r.tests.map((t) => t.time));
			for (const t of r.tests) {
				// 映像は縦横比のまま真ん中に入る。領域 (480, 270)〜(1440, 810) の画面の上の位置
				const [bw, bh] = t.box, q = Math.min(bw / t.size[0], bh / t.size[1]), ox = (bw - t.size[0] * q) / 2, oy = (bh - t.size[1] * q) / 2;
				const want = [ox + 480 * q, oy + 270 * q, 960 * q, 540 * q];
				assert(bw > 100 && bh > 50 && t.frame && want.every((v, i) => Math.abs(v - t.frame[i]) < 0.1), 'T301(4) ' + file + ' 青い枠が、映像の中の見つかった領域に重なる（映像 ' + t.size.join('×') + '）', { got: t.frame, want, box: t.box });
			}
			assert(r.lost.time === null && r.lost.frame === null && r.lost.area && r.lost.area.w === 960, 'T301(4) ' + file + ' 見失うと枠も残り時間も消え、最後に見つけた領域は覚えている', r.lost);
			assert(jsErrors(errors).length === 0, 'T301(4) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T301(5) ' + file + ': 動画のファイルの選択・取り込みの失敗と終わり・動画のタイルを開く・開発ログのコピー', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file);
			const r = await page.evaluate(async () => {
				const out = {}, got = [];
				selectStepTab(2);
				const ownChosen = window.onVideoChosen, ownStart = window.startPcCapture;
				window.onVideoChosen = (input, o) => { got.push({ input, o, pend: videoPending && { ...videoPending }, busy: videoBusy }); };
				window.startPcCapture = () => { got.push('start'); };
				// ファイルの選択: 選んだら1本目を渡す・選ばずに戻ったら待ちを解く
				const f1 = new File(['a'], 'a.mp4'), f2 = new File(['b'], 'b.mp4');
				videoPending = { setIdx: 1 };
				onVideoFileInput({ files: [f1, f2], value: 'x' });
				out.first = got.length === 1 && got[0].input === f1 && got[0].o === undefined && got[0].pend.setIdx === 1;
				const none = { files: [], value: 'x' };
				onVideoFileInput(none);
				out.none = got.length === 1 && videoPending === null && none.value === '';
				// 取り込みの失敗: 文と「もう一度」
				got.length = 0;
				out.fails = Object.keys(VIDEO_TEXTS).filter((k) => k.startsWith('video.cap.fail.')).map((k) => {
					clearCaptureStage(1);
					showCaptureFail(1, k.slice('video.cap.fail.'.length));
					const box = videoSetPanel(1).querySelector('.video-cap-stage #cap-fail');
					return { on: videoSetPanel(1).classList.contains('cap-on'), role: box.getAttribute('role'), icon: !!box.querySelector('svg'), text: box.querySelector('p').textContent, want: videoText(k), retry: box.querySelector('#cap-retry').textContent, wantRetry: videoText('video.cap.retry') };
				});
				document.getElementById('cap-retry').click();
				out.retry = got.join();
				// 取り込みの終わり: 映像を片付け、処理中の印を外してから、取り込んだものを動画と同じ処理へ渡す
				got.length = 0; out.stops = [];
				for (const reason of ['stop', 'limit']) {
					renderCaptureBox(0, new MediaStream());
					videoBusy = { setIdx: 0, capture: true };
					const session = { id: reason };
					onCaptureStopped(0, session, reason);
					const g = got.pop(), note = document.getElementById('cap-note');
					out.stops.push({ pass: g.input === session && g.o.capture === true && g.pend.setIdx === 0 && g.busy === null, video: !!document.getElementById('cap-video'), box: !!document.getElementById('cap-box'), note: note && note.textContent });
				}
				out.limit = videoText('video.cap.limit');
				clearCaptureStage(0); videoPending = null;
				window.onVideoChosen = ownChosen; window.startPcCapture = ownStart;
				// 動画のタイル: 押すと、その人の画像が1枚ずつ並ぶ（ほかの人は変わらない）
				const png = (n) => new Promise((q) => { const c = document.createElement('canvas'); c.width = c.height = 8; c.toBlob((b) => q(new File([b], n + '.png', { type: 'image/png' }))); });
				for (const i of [0, 1]) { const fs = [await png(i + 'a'), await png(i + 'b')]; persons[i].files = fs.slice(); persons[i].video = { files: fs.slice(), shifts: [], uncertain: [], still: [], ages: null, anchorY: 0, expanded: false }; renderPersonImageList(i); }
				const look = (i) => { const b = document.querySelector('.person-image-list[data-person="' + i + '"]'); return b.querySelectorAll('.video-tile').length + '/' + b.querySelectorAll('.person-image-remove').length; };
				out.tileBefore = [look(0), look(1)];
				document.querySelector('.person-image-list[data-person="0"] .video-tile').click();
				out.tileAfter = [look(0), look(1)]; out.expanded = [persons[0].video.expanded, persons[1].video.expanded];
				persons[2].video = null; expandVideoTile(2);   // 動画でない人でも止まらない
				out.other = persons[2].video === null && look(2) === '0/0';
				// 開発ログのコピー
				const clip = Object.getOwnPropertyDescriptor(navigator, 'clipboard'), log = document.getElementById('dev-log'), was = log.textContent, wrote = [];
				log.textContent = 'ログ\n2行目';
				Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { wrote.push(t); return Promise.resolve(); } }, configurable: true });
				document.querySelector('button[onclick="copyDevLog()"]').click();
				await new Promise((q) => setTimeout(q, 0));
				out.log = wrote; out.toast = document.getElementById('toast-message').textContent;
				document.getElementById('toast-message').textContent = '';
				Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
				copyDevLog();
				out.noClip = document.getElementById('toast-message').textContent;
				if (clip) Object.defineProperty(navigator, 'clipboard', clip); else delete navigator.clipboard;
				log.textContent = was;
				return out;
			});
			assert(r.first && r.none, 'T301(5) ' + file + ' 動画を選ぶと1本目を渡す・選ばずに戻ると待ちを解いて欄を空にする', { first: r.first, none: r.none });
			assert(r.fails.length > 0 && r.fails.every((f) => f.on && f.role === 'alert' && f.icon && f.text === f.want && f.want && f.retry === f.wantRetry && f.wantRetry), 'T301(5) ' + file + ' 取り込みの失敗の文と「もう一度」は文面の表のとおり', r.fails);
			assert(r.retry === 'start', 'T301(5) ' + file + ' 「もう一度」でウィンドウの取り込みを始める', r.retry);
			assert(r.stops.every((s) => s.pass && !s.video && !s.box) && r.stops[0].note === null && r.stops[1].note === r.limit && r.limit.length > 0, 'T301(5) ' + file + ' 取り込みが終わると映像を片付けて動画と同じ処理へ渡す（上限のときだけ1行出す）', r.stops);
			assert(r.tileBefore.join() === '1/0,1/0' && r.tileAfter.join() === '0/2,1/0' && r.expanded[0] === true && r.expanded[1] === false && r.other, 'T301(5) ' + file + ' 動画のタイルを押した人だけ、画像が1枚ずつ並ぶ', { before: r.tileBefore, after: r.tileAfter, expanded: r.expanded, other: r.other });
			assert(r.log.join() === 'ログ\n2行目' && r.toast === '開発用ログをコピーしました' && r.noClip === '', 'T301(5) ' + file + ' 開発ログをそのままコピーして知らせる（コピーできないブラウザでは知らせない）', { log: r.log, toast: r.toast, noClip: r.noClip });
			assert(jsErrors(errors).length === 0, 'T301(5) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T301(6) ' + file + ': 保存済みの値（入れ方の選択・保存の名前・お知らせの既読）を、そのページの鍵で読み書きする', async () => {
			const { ctx, page, errors } = await openPage(browser, base, file);
			const pre = file === 'special.html' ? 'uma-special-' : 'uma-exam-', other = file === 'special.html' ? 'uma-exam-' : 'uma-special-';
			const uiId = file === 'special.html' ? '2026-09-new-ui-default' : '2026-09-exam-drawer-layout';
			const seen = () => page.evaluate(() => ({ mode: uploadMode, body: document.body.getAttribute('data-upload-mode'), name: document.getElementById('stitch-save-name').value, preview: document.getElementById('stitch-save-name-preview').textContent,
				ui: hasSeenUiNotice(), edition: hasSeenEditionNotice(), scenario: hasSeenScenarioNotice(), kinds: [noticeSeen('edition'), noticeSeen('scenario')] }));
			const reload = async () => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.body.hasAttribute('data-upload-mode') && document.getElementById('stitch-save-name-preview').textContent !== ''); };
			const put = (p, id) => page.evaluate(({ p, id }) => {
				Object.keys(localStorage).filter((k) => /^uma-(special|exam)-/.test(k)).forEach((k) => localStorage.removeItem(k));
				const v = { 'upload-mode': 'video', 'save-name': '9月因子/A', 'ui-notice': id, 'edition-notice': UmaAnnounce.ANNOUNCE.id, 'scenario-notice': UmaAnnounce.SCENARIO_PENDING.id };
				Object.keys(v).forEach((k) => localStorage.setItem(p + k, v[k]));
			}, { p, id });
			await put(pre, uiId); await reload();
			const mine = await seen();
			assert(mine.mode === 'video' && mine.body === 'video', 'T301(6) ' + file + ' 保存した入れ方（動画）で開く', mine);
			assert(mine.name === '9月因子／A' && mine.preview.includes('9月因子／A'), 'T301(6) ' + file + ' 保存した名前が欄と見本に戻る（使えない字は全角）', mine);
			assert(mine.ui && mine.edition && mine.scenario && mine.kinds.every(Boolean), 'T301(6) ' + file + ' 読んだお知らせは既読のまま', mine);
			await put(other, uiId); await reload();
			const theirs = await seen();
			assert(theirs.mode === 'shot' && theirs.name === '' && !theirs.ui && !theirs.edition && !theirs.scenario && !theirs.kinds.some(Boolean), 'T301(6) ' + file + ' もう片方のツールの保存値は読まない', theirs);
			const wrote = await page.evaluate((p) => {
				const at = (k) => localStorage.getItem(p + k), out = {};
				setUploadMode('video'); out.mode = at('upload-mode'); setUploadMode('shot'); out.back = at('upload-mode');
				const el = document.getElementById('stitch-save-name'); el.value = 'a:b'; onStitchSaveNameInput(); out.name = [el.value, at('save-name'), document.getElementById('stitch-save-name-note').hidden];
				markUiNoticeSeen(); markEditionNoticeSeen(); markScenarioNoticeSeen();
				out.notices = [at('ui-notice'), at('edition-notice') === UmaAnnounce.ANNOUNCE.id, at('scenario-notice') === UmaAnnounce.SCENARIO_PENDING.id];
				// 既読なら書き直さない
				const set = Storage.prototype.setItem; let n = 0; Storage.prototype.setItem = function () { n++; return set.apply(this, arguments); };
				markUiNoticeSeen(); markEditionNoticeSeen(); markScenarioNoticeSeen();
				Storage.prototype.setItem = set; out.again = n;
				return out;
			}, pre);
			assert(wrote.mode === 'video' && wrote.back === 'shot' && wrote.name.join() === 'a：b,a：b,false', 'T301(6) ' + file + ' 入れ方と名前を、そのページの鍵に書く', wrote);
			assert(wrote.notices.join() === uiId + ',true,true' && wrote.again === 0, 'T301(6) ' + file + ' 既読の印を、そのページの鍵に1回だけ書く', wrote);
			assert(jsErrors(errors).length === 0, 'T301(6) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});
	}
}
