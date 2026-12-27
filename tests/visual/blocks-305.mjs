// T305（2026-12-23）の検査。UmaStar OCR と UmaExam OCR の片方だけが直っていなかった動きをそろえた（条件と証拠は T304 の報告。番号も同じ）。
//  (1)  UmaExam: 青・赤の因子の段が写っていない人は null（写っていない）で Deck へ送る。名前が決まらないとき・読み取りが止まったときの形は変えない（止まったときは blocks-115）
//  (2)  処理中に画像を足す・消すと、枚数がすぐ変わる（両方のページ）
//  (3)  開発ログのあいまいな行に、並びで決まった結果を出す（両方のページ）
//  (4)  開発ログの先頭に、読み込んだ共通 CSS の版を出す（両方のページ）
//  (8)  画面の下の知らせが「結合画像の設定」の小窓に重ならない・閉じると元の位置へ戻る（UmaStar。UmaExam は run-smoke.mjs の「トーストと「結合画像の設定」のパネルの重なり」）
//  (10) UmaExam: 判定のあとに遺伝子の選択を変えると、やり直しの案内が出る
//  (11) 結合の％は「入れる人」の中だけで数える（両方のページ）
// run-smoke.mjs の末尾から register305() で呼ばれる（`npm run test:visual -- --only=T305`）。
import { COMMON_CSS_VERSION } from './lib/fixtures.mjs';

const PAGES = ['special.html', 'exam.html'];
const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };

export async function register305({ block, assert, browser, base, openPage }) {
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));
	const open = async (file, w = 1280, h = 900) => {
		const o = await openPage(browser, base, file, { width: w, height: h }, EMPTY);
		for (let i = 0; i < 3; i++) if (await o.page.isVisible('#ui-notice').catch(() => false)) await o.page.click('#ui-notice-ok, [data-act="notice-ok"]').catch(() => {});
		return o;
	};
	const J = JSON.stringify;

	await block('T305(1) UmaExam: 青・赤の因子の段が写っていない人は null で Deck へ送る（要確認の理由に「読めなかった」が付かない）・名前が決まらない人は [null, ★]・読めた人は今までどおり', async () => {
		const { ctx, page, errors } = await open('exam.html');
		const judge = (tops) => page.evaluate(async (tops) => {
			processPersonImages = async () => ({ lines: EXAM_SKILL_NAMES.slice(0, 3).map((n, i) => ({ text: n, stars: 1, starsReliable: true, rowKey: '0:' + i })), skipped: [], warned: [], geometry: [null] });
			readGreenFactor = async () => null;
			readMelopTopRow = async (worker, files) => Object.assign({ found: false, file: null, blue: null, red: null, uniqueStars: null, extraLines: [] }, tops[files[0].name]);
			window.UmaOcrPool = null;
			window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {} }) };
			persons.forEach((p, i) => { p.files = tops['p' + i] ? [new File(['x'], 'p' + i, { type: 'image/png' })] : []; });
			const ok = await processImages({ keepClosed: true });
			return { ok, read: personMelop.map((m) => !!m), pairs: buildDeckAlphaSend(0).persons.map((p) => [p.blue, p.red]), setB: deckAlphaSendableSets().includes(1) ? buildDeckAlphaSend(1).persons.map((p) => [p.blue, p.red]) : null };
		}, tops);
		const hit = (name, stars) => ({ name, text: name || '###', stars });
		const r = await judge({
			p0: { found: true, blue: hit('スピード', 3), red: hit('追込', 2) },
			p1: { found: true, blue: hit('賢さ', 0), red: hit(null, 1) },
			p2: { found: true, blue: hit(null, 0), red: null },
			p3: { found: false },
		});
		assert(r.ok && r.read.slice(0, 4).every(Boolean), 'T305(1) 前提: 4人とも読み取りは終わっている', r);
		assert(J(r.pairs[0]) === '[["speed",3],["oikomi",2]]', 'T305(1) 読めた人は今までどおり', r.pairs[0]);
		assert(J(r.pairs[1]) === '[["wit",-1],[null,1]]', 'T305(1) ★が読めなければ -1・名前が決まらなければ [null, ★]（今までどおり）', r.pairs[1]);
		assert(J(r.pairs[2]) === '[[null,-1],null]', 'T305(1) 段はあるが赤のチップが無い人の赤は null', r.pairs[2]);
		assert(r.setB && J(r.setB[0]) === '[null,null]', 'T305(1) 段が写っていない人は青・赤とも null', r.setB);
		// 段が写っていない親1人を、ボタンを押して登録する
		await judge({ p0: { found: false } });
		await page.evaluate(() => { openDrawer('result'); selectResultTab('result'); });
		await page.waitForTimeout(400);
		await page.click('#deck-alpha-send-btn');
		await page.waitForSelector('.dads-band', { timeout: 15000 });
		const why = await page.evaluate(async () => { const l = (await DeckAlpha.store.load()).parents; return { n: l.length, why: DeckAlpha.checkReasons(l[0]), dressed: DeckAlpha.checkReasons(Object.assign({}, l[0], { uma: 'uma-0001' })) }; });
		assert(why.n === 1 && why.why.length > 0 && !why.why.some((t) => /青|赤/.test(J(t))), 'T305(1) 登録した親の要確認の理由に、青・赤が付かない', why);
		assert(why.dressed.length === 0, 'T305(1) 衣装を直すと要確認が消える', why);
		assert(jsErrors(errors).length === 0, 'T305(1) エラー0', jsErrors(errors));
		await ctx.close();
	});

	for (const file of PAGES) {
		await block('T305(2) ' + file + ': 処理中に画像を足す・消すと、枚数がすぐ変わる（ボタンは処理中のまま）', async () => {
			const { ctx, page, errors } = await open(file);
			const r = await page.evaluate(async () => {
				selectStepTab(2);
				window.UmaOcrPool = null;
				const cv = document.createElement('canvas'); cv.width = 90; cv.height = 160;
				const blob = await new Promise((q) => cv.toBlob(q, 'image/png'));
				const f = (n) => new File([blob], n, { type: 'image/png' });
				const look = () => { const b = document.getElementById('process-stitch-btn'); return { badge: document.getElementById('image-count-badge').textContent, tabs: document.getElementById('image-count-badge').hidden, busy: b.classList.contains('ocr-busy'), dis: b.disabled, set: [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.replace(/\s+/g, '')).filter((t) => /^親[AB]/.test(t)).join('|') }; };
				addPersonFiles(0, [f('a.png')]);
				const out = { before: look() };
				startBtnBusy('process-stitch-btn');
				addPersonFiles(0, [f('b.png')]); addPersonFiles(3, [f('c.png')]);
				out.added = look();
				removePersonImage(0, 1);
				out.removed = look();
				endBtnBusy(); updateProcessBtn();
				out.after = look();
				return out;
			});
			assert(r.before.badge === '1枚' && !r.before.busy, 'T305(2) ' + file + ' 前提: 1枚', r.before);
			assert(r.added.badge === '3枚' && r.added.set === r.before.set, 'T305(2) ' + file + ' 処理中に2枚足すと 3枚になる（親A・親Bのタブの名前は変わらない。T359）', r);
			assert(r.removed.badge === '2枚', 'T305(2) ' + file + ' 処理中に1枚消すと 2枚になる', r.removed);
			assert([r.added, r.removed].every((s) => s.busy && !s.dis), 'T305(2) ' + file + ' ボタンは処理中の表示のまま', r);
			assert(r.after.badge === '2枚' && !r.after.busy, 'T305(2) ' + file + ' 終わったあとも同じ枚数', r.after);
			assert(jsErrors(errors).length === 0, 'T305(2) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T305(3)(4) ' + file + ': 開発ログに、並びで決まったあいまいな行の結果と、共通 CSS の版が出る', async () => {
			const { ctx, page, errors } = await open(file);
			const r = await page.evaluate(async (star) => {
				const mk = (rows) => rows.map(([text, rowKey, stars]) => ({ text, conf: 85, stars, starsReliable: true, rowKey }));
				const names = ['速', '体', '力'].map((c) => 'レースの真髄・' + c);
				const all = ['速', '力', '体', '技', '根', '心'].map((c) => 'レースの真髄・' + c);   // 3つだけにすると、並びを見る前に消去で決まる
				const judge = async (lines, scope) => {
					if (star) {
						await UmaSkillDeckCore.loadSkillEvolutions(false).catch(() => {});
						skillList = scope.slice(); skillIndex = skillList.map((raw) => ({ raw, norm: normalizeText(raw) }));
						allSkillNamesDict = null;
						return matchWithAllSkillNames(lines);
					}
					const sheet = await loadMelopSheet(); await loadSkillDisplayOrder();
					const run = captureRun();
					run.skillList = scope.slice(); run.skillIndex = scope.map((raw) => ({ raw, norm: normalizeText(raw) }));
					const res = matchAllSkillsWithStars(lines, run.skillList, run.skillIndex, {});
					addOrderPicksInScope(res, lines, sheet, run);
					return res;
				};
				document.getElementById('opt-devlog').checked = true;
				const log = (res) => { personResults = PERSON_LABELS.map((l, i) => i === 0 ? res : null); renderDevLog(); return document.getElementById('dev-log').textContent; };
				const good = await judge(mk([['レースの真髄・速', '2:0', 2], ['レースの真髄・冂', '2:1', 3], ['レースの真髄・力', '2:2', 2]]), all);
				const out = { names, detected: [...good.detectedSkills], log: log(good) };
				// 上下の行が無ければ決まらない
				const alone = await judge(mk([['レースの真髄・冂', '2:1', 3]]), all);
				out.alone = [...alone.detectedSkills]; out.aloneLog = log(alone);
				return out;
			}, file === 'special.html');
			assert(r.names.every((n) => r.detected.includes(n)), 'T305(3) ' + file + ' 前提: 読みがあいまいな行は、並びで「レースの真髄・体」に決まる', r.detected);
			assert(/並び: 上 レースの真髄・速 \/ 下 レースの真髄・力 \/ 間の候補 [^\n]*レースの真髄・体[^\n]* → 「レースの真髄・体」に確定/.test(r.log), 'T305(3) ' + file + ' 開発ログに、並びで決まった結果の行が出る', r.log);
			assert(r.alone.length === 0 && !/に確定/.test(r.aloneLog) && /解決できず/.test(r.aloneLog), 'T305(3) ' + file + ' 並びでも決まらない行は「確定」と出さない', r.aloneLog);
			assert(r.log.split('\n').slice(0, 4).some((l) => l === '  common.css 版: ' + COMMON_CSS_VERSION), 'T305(4) ' + file + ' 開発ログの先頭に common.css の版が出る', r.log.split('\n').slice(0, 5));
			assert(jsErrors(errors).length === 0, 'T305(3)(4) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});

		await block('T305(11) ' + file + ': 結合の％は「入れる人」の中だけで数える（3人 0→33→67→100・親と祖1 0→50→100・親だけ 0→100・親Aと親Bの両方）', async () => {
			const { ctx, page, errors } = await open(file);
			const r = await page.evaluate(async (star) => {
				stitchOnePerson = async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; c._stitchWarnings = []; c._sourcePlacements = []; return c; };
				const own = setBusyProgress;
				let log = [];
				setBusyProgress = (x, l) => { own(x, l); log.push([Math.round(x * 100), l]); };
				const go = async (n, slots) => {
					persons.forEach((p, i) => { p.files = slots.includes(i) ? [{ name: 'p' + i + '.png' }] : []; });
					updateProcessBtn();
					setStitchPersons(n);
					log = [];
					if (star) await runImageStitching({ keepClosed: true, quiet: true }); else await runImageStitching(captureRun());
					return { pct: log.map((x) => x[0]).join(), last: log.length ? log[log.length - 1][1] : '', imgs: document.querySelectorAll('#stitch-result-content img').length };
				};
				return { a3: await go(3, [0, 1, 2]), a2: await go(2, [0, 1, 2]), a1: await go(1, [0, 1, 2]), ab2: await go(2, [0, 1, 2, 3]), ab1: await go(1, [0, 1, 2, 4]), gap: await go(2, [0, 2]) };
			}, file === 'special.html');
			const want = { a3: ['0,0,33,67,100', 1], a2: ['0,0,50,100', 1], a1: ['0,0,100', 1], ab2: ['0,0,33,67,100', 2], ab1: ['0,0,100', 1], gap: ['0,0,100', 1] };
			for (const k of Object.keys(want)) assert(r[k].pct === want[k][0] && r[k].last === '完了' && r[k].imgs === want[k][1], 'T305(11) ' + file + ' ' + k + ': ％の流れ ' + want[k][0] + '・結合画像 ' + want[k][1] + '枚', r[k]);
			assert(jsErrors(errors).length === 0, 'T305(11) ' + file + ' エラー0', jsErrors(errors));
			await ctx.close();
		});
	}

	await block('T305(8) UmaStar: 画面の下の知らせが「結合画像の設定」の小窓に重ならない・閉じると元の位置へ戻る（引き出しの中・右下のボタン群から／1280・390・360px）', async () => {
		for (const w of [1280, 390, 360]) {
			const tag = 'T305(8) ' + w + 'px: ';
			const { ctx, page, errors } = await open('special.html', w, w > 600 ? 900 : 844);
			const at = () => page.evaluate(() => {
				const t = document.getElementById('toast'), r = t.getBoundingClientRect();
				const hit = ['stitch-drawer-pop', 'stitch-settings-pop'].some((id) => { const p = document.getElementById(id); if (!p.getClientRects().length) return false; const q = p.getBoundingClientRect(); return !(r.bottom <= q.top || r.top >= q.bottom || r.right <= q.left || r.left >= q.right); });
				return { shown: !t.classList.contains('opacity-0'), top: Math.round(r.top), bottom: Math.round(r.bottom), inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, hit, over: document.documentElement.scrollWidth > innerWidth };
			});
			const toast = async () => { await page.evaluate(() => showToast('結合画像を更新しました')); await page.waitForTimeout(600); return at(); };
			const base0 = await toast();
			await page.waitForTimeout(2700);
			// 引き出しの中の小窓
			await page.evaluate(() => { document.getElementById('stitch-result-content').innerHTML = '<p>結合画像</p>'; setSectionReady('stitch', true); openDrawer('stitch'); });
			await page.waitForTimeout(500);
			await page.evaluate(() => openStitchSettings(null));
			await page.waitForTimeout(300);
			const drawer = await toast();
			assert(drawer.shown && drawer.inView && !drawer.hit && !drawer.over, tag + '引き出しの中の小窓が開いている間、知らせは小窓に重ならず画面の中に出る', drawer);
			assert(w > 600 ? drawer.bottom === base0.bottom : drawer.bottom < base0.bottom, tag + (w > 600 ? '小窓が上にあって重ならない幅では、知らせはいつもの位置のまま' : '小窓の上へ逃げている'), { base0, drawer });
			await page.evaluate(() => closeStitchSettings());
			await page.waitForTimeout(500);
			const back = await at();
			assert(back.shown && back.bottom === base0.bottom, tag + '小窓を閉じると、出ている知らせが元の位置へ戻る', { base0, back });
			await page.waitForTimeout(2700);
			// 知らせが出ている間に小窓を開く
			await page.evaluate(() => { showToast('結合画像を更新しました'); openStitchSettings(null); });
			await page.waitForTimeout(600);
			const late = await at();
			assert(late.shown && late.inView && !late.hit, tag + '知らせが出ている間に小窓を開いても重ならない', late);
			// 小窓を開いたまま引き出しを閉じたあと
			await page.waitForTimeout(2700);
			await page.evaluate(() => closeDrawer());
			await page.waitForTimeout(600);
			const closed = await toast();
			assert(closed.shown && closed.bottom === base0.bottom, tag + '引き出しを閉じたあとの知らせは元の位置', { base0, closed });
			// 右下のボタン群から開く小窓
			await page.waitForTimeout(2700);
			await page.evaluate(() => openFabStitchSettings());
			await page.waitForTimeout(300);
			const fab = await toast();
			assert(fab.shown && fab.inView && !fab.hit && !fab.over, tag + '右下のボタン群から開いた小窓にも重ならない', fab);
			await page.evaluate(() => closeFabStitchSettings());
			await page.waitForTimeout(500);
			const back2 = await at();
			assert(back2.shown && back2.bottom === base0.bottom, tag + '右下の小窓を閉じても元の位置へ戻る', { base0, back2 });
			assert(jsErrors(errors).length === 0, tag + 'エラー0', jsErrors(errors));
			await ctx.close();
		}
	});

	await block('T305(10) UmaExam: 判定のあとに遺伝子の選択を変えると、「画像を更新」が止まり、やり直しの案内が出る・戻すと消える（シナリオ因子の有無によらない）', async () => {
		const { ctx, page, errors } = await open('exam.html');
		const r = await page.evaluate(async () => {
			stitchOnePerson = async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; c._stitchWarnings = []; c._sourcePlacements = []; return c; };
			const look = () => ({ state: stitchRefreshState(), note: !document.getElementById('stitch-refresh-note').hidden, dis: document.getElementById('stitch-refresh-btn').disabled });
			const out = {};
			for (const factors of [false, true]) {
				setTargetScopeMode('default'); setScenarioFactorsAll(factors); setAptitudeGenesAll(false);
				persons[0].files = [{ name: 'a.png' }]; updateProcessBtn();
				lastOcrRun = captureRun();
				await runImageStitching(lastOcrRun);
				const o = out[factors ? 'with' : 'none'] = { start: look() };
				setAptitudeGenesAll(true); o.on = look();
				setAptitudeGenesAll(false); o.off = look();
			}
			return out;
		});
		for (const k of ['none', 'with']) {
			const t = 'T305(10) シナリオ因子' + (k === 'with' ? 'あり' : 'なし') + ': ';
			assert(r[k].start.state === 'same' && !r[k].start.note, t + '前提: 判定した直後は「変わっていない」', r[k]);
			assert(r[k].on.state === 'stale' && r[k].on.note && r[k].on.dis, t + '遺伝子を選ぶと、案内が出てボタンが押せない', r[k].on);
			assert(r[k].off.state === 'same' && !r[k].off.note, t + '元に戻すと案内が消える', r[k].off);
		}
		assert(jsErrors(errors).length === 0, 'T305(10) エラー0', jsErrors(errors));
		await ctx.close();
	});
}
