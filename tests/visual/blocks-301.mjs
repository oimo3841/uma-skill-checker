// T301（2026-12-23）の検査。UmaStar OCR と UmaExam OCR の両方が使う関数を js/ocr-page-shared.js へ移した。
//  (1) 定義は共通ファイルに1つだけ・どちらのページにも残っていない（片方のページに書き戻すと、あとから読まれるそちらが勝ち、直しが片方に効かなくなる）
//  (2) 移す前にどの検査も動かしていなかった関数の動き: 開発ログの1行（formatEntry）・コピーの古い方法（legacyCopy）
//  (3) UmaExam の側で動かしていなかった関数の動き: 取り込み中の枠（renderCaptureBox）・映像の片付け（removeCaptureVideo）。両方のページで見る
//  (4) T302 で移した32個のうち、UmaExam の側で動かしていなかった関数の動き: 取り込み中の青い枠と残り時間（renderCaptureTick）。両方のページで見る
// run-smoke.mjs の末尾から register301() で呼ばれる（`npm run test:visual -- --only=T301`）。

const PAGES = ['special.html', 'exam.html'];
const SHARED = 'js/ocr-page-shared.js';

export async function register301({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

	await block('T301(1) 両ページで共有する関数の定義は js/ocr-page-shared.js に1つだけ（どちらのページにも同じ名前の定義が無い・両ページが読む）', async () => {
		const namesOf = (src, indent) => [...src.matchAll(new RegExp('^' + indent + '(?:async )?(?:function|const|let|var) +([A-Za-z_$][\\w$]*)', 'gm'))].map((m) => m[1]);
		const names = namesOf(read(SHARED), '').filter((n) => n !== 'OCR_PAGE_SHARED_JS_VERSION');
		assert(names.length >= 118 && new Set(names).size === names.length, 'T301(1) 共通ファイルの名前は118個以上・重なり無し', names.length);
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
	}
}
