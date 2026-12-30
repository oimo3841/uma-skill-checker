/* js/pc/exam/main.js — UmaExam の画面（W3）
 * 登録の形は js/pc/README.md。画像の枠・読み取り・結合画像・動画は js/pc/import/ の部品、本育成結果と因子選択は js/pc/exam/solo.js。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	let render = null;

	UmaPc.screen('exam', {
		async mount(ctx) {
			await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js', 'js/pc/import/media.js', 'js/pc/exam/names.js', 'js/pc/exam/model.js', 'js/pc/exam/view.js', 'js/pc/exam/solo.js']);
			const kit = UmaPc.imp.view, h = kit.h, shell = ctx.shell;
			const imp = UmaPc.imp.createModel(ctx.bridge);
			const model = UmaPc.exam.createModel(ctx.bridge);
			let page = 'in', what = 'list', video = imp.mode() === 'video';
			model.loadCounts();
			let readKey = '';

			/* ---- 上の帯 ---- */
			const steps = h('nav', { class: 'steps' });
			const undoBtn = kit.button('元に戻す', 'u-btn', () => {
				if (slots.hasUndo()) slots.undo(); else model.undo();
				shell.toast('元に戻しました');
				render();
			});
			ctx.top.append(h('b', { class: 'title' }, 'UmaExam'), steps, h('span', { class: 'sp' }), undoBtn);

			/* ---- 読み取る画面 ---- */
			const main = h('div', { class: 'main2' }), side = h('aside', { class: 'side' });
			const input = h('div', { class: 'flow' }, main, side);
			const res = h('div', { class: 'res-page' });
			ctx.body.append(input, res);

			const targetWrap = h('div', {});
			main.append(targetWrap);
			const target = UmaPc.exam.view.target(targetWrap, model, shell);

			const pickHead = h('h2', {}), pick = h('div', { class: 'pick' }), frames = h('div', { class: 'frames' }), below = h('div', { class: 'below' });
			const slotHost = h('div', {}), soloSlots = h('div', {}), soloFrame = h('div', { class: 'left' }), schema = h('div', { class: 'right' }), soloOut = h('div', { class: 'right' }), listFrame = h('div', { class: 'left' });
			main.append(h('div', { class: 'step grow' }, pickHead, h('div', { class: 'sbody' }, pick, slotHost, soloSlots, frames, below)));
			below.append(listFrame, soloFrame, schema, soloOut);
			/* 動画を選ぶ・取り込むボタンは、親セットの見出しに置く */
			const slots = kit.slots(slotHost, imp, shell, {
				onUndo: () => render(),
				noNext: () => video,
				empty: () => (video ? '動画の画像が入ります' : ''),
				headKey: () => video + '' + imp.canCapture(),
				head: (s, busy) => (video ? h('span', { class: 'vb2' },
					kit.button('動画を選ぶ', 'u-btn' + (imp.hasImages(s * 3) ? '' : ' p'), () => imp.pickVideo(s), { disabled: busy, 'data-video': s }),
					imp.canCapture() ? kit.button('ウィンドウから取り込む', 'u-btn' + (imp.hasImages(s * 3) ? '' : ' p'), () => imp.capture(s), { disabled: busy, 'data-capture': s }) : null) : null)
			});
			const listVideo = kit.listVideo(listFrame, imp, shell);

			const dev = kit.devOutput(shell);
			const howto = h('section', { class: 'howto' }), conf = h('section', {}), modes = h('section', {}), adv = h('section', {});
			side.append(howto, conf, modes, adv);
			const runBox = kit.runBox(side, imp, () => [imp.errorText(), imp.qualityText(), imp.hasResult() ? model.staleNote() : ''].filter(Boolean).join('　'));

			const solo = UmaPc.exam.solo({ slots: soloSlots, frame: soloFrame, out: soloOut, side: side }, imp, shell);

			/* ---- 結合画像の設定（読み取る画面・結果の画面・大きく開いた画の3か所で同じ物） ---- */
			function stitchSettings() {
				const show = model.stitchShow(), marks = model.marks(), factors = model.factors();
				const any = factors.some((f) => (f.key === 'scenario' || f.key === 'gene') && f.on);
				const eff = model.scope() === 'efficiency';
				const cols = imp.cols();
				return [
					kit.seg([[3, '3列'], [2, '2列']], cols, (n) => { imp.setCols(n); render(); }, 'wide'),
					h('div', { class: 'lr' }, h('span', {}, '入れる人'), kit.seg([[3, '3人'], [2, '親と祖1'], [1, '親だけ']], imp.personsEffective(), (n) => { imp.setPersons(n); render(); }, 'wide')),
					kit.check('検出数カード', show.banner, (v) => model.setStitchShow('banner', v), { note: '検出数・sp70緑' }),
					kit.check('シナリオ因子・遺伝子', show.scenario, (v) => model.setStitchShow('scenario', v), { note: '各列の該当状況', disabled: !any }),
					kit.check(eff ? '蹄鉄（効率の区間）' : '印', marks, (v) => model.setMarks(v), { note: eff ? '' : '★●◆◇✕' }),
					eff ? null : kit.check('└ 凡例', show.legend, (v) => model.setStitchShow('legend', v), { note: '印の見かた', disabled: !marks }),
					cols === 2 || eff ? null : kit.check('集計条件', show.conditions, (v) => model.setStitchShow('conditions', v), { note: '追加／除外スキル・シナリオ因子・遺伝子一覧' })
				];
			}
			const settingsKey = () => JSON.stringify([model.stitchShow(), model.marks(), model.scope(), imp.cols(), imp.personsEffective(), model.factors().map((f) => f.on)]);

			/* ---- 結果の画面 ---- */
			const stale = h('div', { class: 'stalebar' });
			const stitchHost = h('aside', { class: 'stitch' }), tbl = h('div', { class: 'tbl' });
			res.append(stale, h('div', { class: 'res' }, stitchHost, tbl));
			const stitch = kit.stitch(stitchHost, imp, shell, {
				key: () => settingsKey() + JSON.stringify(model.deckSets()),
				settings: stitchSettings,
				// 大きく開いた画にも登録のボタンを置く。親セットが2つあれば、セットの名前を添えて2つ
				extra: (large) => (large ? model.deckSets().map((s, i, all) => kit.button('Deck (αテスト)に登録する' + (all.length > 1 ? '（' + imp.setLabel(s.set) + '）' : ''), 'u-btn p lg', () => model.deckSend(s.set))) : null)
			});
			const table = UmaPc.exam.view.table(tbl, model, imp, shell);

			/* 読み取りが終わったら結果の画面へ。画像結合までしたときは、結合画像を大きく開く */
			const run = imp.run;
			imp.run = async function (withStitch) {
				await run(withStitch);
				readKey = model.targetKey();
				if (imp.hasResult() && !imp.errorText()) {
					page = 'res';
					render();
					if (withStitch && imp.stitches().some((s) => s.src)) stitch.open();
				} else render();
			};

			/* 撮る画面の絵（見本の因子一覧の絵）。色は exam.css。中身は決まった文字だけ */
			function listPic() {
				const rect = (cls, x, y, w, h2, rx) => '<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h2 + '" rx="' + rx + '"/>';
				const dot = (cls, cx, cy, r) => '<circle class="' + cls + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>';
				let body = rect('bg', 0, 0, 860, 890, 26) + '<path class="bar" d="M0 78V26Q0 0 26 0H834Q860 0 860 26V78Z"/>' + dot('face', 110, 170, 64) + rect('ln', 200, 140, 420, 34, 8) + rect('ln', 200, 190, 260, 30, 8);
				for (let i = 0; i < 12; i++) {
					const x = i % 2 ? 436 : 26, y = 270 + (i >> 1) * 100;
					body += rect(['blue', 'pink', 'bar'][i] || 'gray', x, y, 394, 72, 12);
					for (let n = 0; n < 3; n++) body += dot(n <= i % 3 ? 'star' : 'empty', x + 250 + n * 30, y + 36, 11);
				}
				const box = h('div', {});
				box.innerHTML = '<svg class="shot" data-chart viewBox="0 0 860 890" role="img" aria-label="撮る画面：因子一覧">' + body + '</svg>';
				return box;
			}

			function howtoLines() {
				if (video) return what === 'list'
					? ['・親から祖2の一番下までゆっくりスクロール。', '・スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにする。', '・「因子一覧」も使えます。6人分は1人目→2人目の順にスクロール。', '・速すぎると、つなげられない所が出ます。', '・取り込みは3分で止まります。']
					: (what === 'result' ? ['・スキルの一覧の一番下までゆっくりスクロール。', '・スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにする。'] : ['「因子選択」の動画から、選択肢を横に並べた1枚の画像を作ります。']).concat('・速すぎると、つなげられない所が出ます。', '・取り込みは3分で止まります。');
				if (what === 'list') return ['・スキルの行が1〜2行重なるように、上から下まで撮る。', '・画像は枠へドラッグしても入ります。', '・重なりが無いと、継ぎ目がずれることがあります。', '・親Aセット・親Bセットそれぞれで1枚にまとまります。'];
				const first = what === 'result' ? '本育成のスキル画面のスクショを、上から順に選んでください。1枚の画像にまとめます（OCR はしません）。' : '「因子選択」の画像から、選択肢ごとに1列にまとめた1枚の画像を作ります。選択肢が1つだけでも作れます。';
				return [first, '・重なりが無いと、継ぎ目がずれることがあります。'];
			}
			const CAPTURE_TEXT = {
				list: 'ゲームの因子の画面を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、親から祖2 までスクロールして、止めてください。映像はこの PC の中だけで使います。',
				result: 'ゲームのスキル画面を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、一番下までスクロールして、止めてください。',
				select: 'ゲームの「因子選択」を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、選択肢ごとに一番下までスクロールして、止めてください。'
			};
			/* 撮る画面の絵。本育成結果・因子選択は、今の画面と同じ絵の部品 */
			function howtoPic() {
				if (what === 'list') return listPic();
				if (!window.UmaShotGuide) return null;
				const box = h('div', {});
				box.innerHTML = window.UmaShotGuide.svg(what === 'result' ? 'uma' : 'factor', 300, 312);
				return box;
			}

			/* 出来上がりがどこに、どんな形で出るか。右の設定に合わせて変わる */
			function schematic() {
				const persons = imp.personsEffective(), cols = imp.cols(), show = model.stitchShow();
				const factors = model.factors().some((f) => (f.key === 'scenario' || f.key === 'gene') && f.on);
				const labels = imp.labels();
				return h('div', { class: 'out2' }, h('b', {}, '結合画像はここに出ます'), h('div', { class: 'oimgs' }, [0, 1].map((s) =>
					h('div', { class: 'oimg s' + 'AB'[s] }, h('em', {}, imp.setLabel(s) + ([0, 1, 2].some((r) => imp.hasImages(s * 3 + r)) ? '' : '（画像なし）')),
						h('div', { class: 'ocols' }, Array.from({ length: persons }, (_, i) => h('div', {}, h('b', {}, labels[s * 3 + i]),
							show.banner ? h('u', {}, '検出数') : null, show.scenario && factors ? h('u', {}, '因子') : null,
							h('div', { class: cols === 3 ? 'otwo' : 'oone' }, h('p', { class: 'obars' + (imp.hasImages(s * 3 + i) ? ' on' : '') }, Array.from({ length: cols === 3 ? 24 : 14 }, () => h('i', {}))))))),
						show.conditions && cols === 3 && model.scope() !== 'efficiency' ? h('s', {}, '集計条件') : null))));
			}

			render = function () {
				const has = imp.hasResult();
				if (!has) { page = 'in'; stitch.close(); }
				kit.keyed(steps, page + has, () => steps.append(
					kit.button('読み取る', 'st' + (page === 'in' ? ' on' : ''), () => { page = 'in'; stitch.close(); render(); }),
					kit.button('結果', 'st' + (page === 'res' ? ' on' : ''), () => { page = 'res'; render(); }, { disabled: !has })));
				undoBtn.disabled = !(slots.hasUndo() || model.canUndo()) || imp.busy().busy;
				input.hidden = page !== 'in';
				res.hidden = page !== 'res';

				const b = imp.busy();
				input.classList.toggle('busy', b.busy && !b.video);
				target();
				targetWrap.hidden = what !== 'list';
				kit.keyed(pickHead, what + video, () => pickHead.append(h('i', {}, what === 'list' ? '2' : '1'), (video ? '動画' : '画像') + 'を選ぶ'));
				/* 取り込みの途中は、何を読むかと静止画・動画を変えられない（今の画面と同じ） */
				const soloBusy = [window.UmaSkillResult, window.UmaFactorSelectPanel].some((a) => a && a.busy());
				kit.keyed(pick, JSON.stringify([what, video, b.busy, soloBusy]), () => pick.append(
					h('div', { class: 'whats' }, [['list', '因子一覧', 'big'], ['result', '本育成結果', 'small'], ['select', '因子選択', 'small']].map((w) =>
						kit.button(w[1], w[2] + (what === w[0] ? ' on' : ''), () => { what = w[0]; imp.openTab(what); render(); }, { 'aria-pressed': String(what === w[0]), disabled: (b.video || soloBusy) && what !== w[0] }))),
					h('span', { class: 'vr' }),
					kit.seg([[false, '静止画'], [true, '動画']], video, (v) => { if (imp.busy().busy) return; video = v; imp.setMode(v ? 'video' : 'shot'); render(); })));

				slotHost.hidden = what !== 'list';
				slots.update();
				const parts = listVideo(what === 'list' && video && page === 'in');
				solo(page === 'in' ? what : 'list', video);
				frames.hidden = true;
				schema.hidden = what !== 'list' || parts.result;
				soloOut.hidden = what === 'list';
				soloFrame.hidden = what === 'list' || !video;
				listFrame.hidden = what !== 'list' || !video;
				below.classList.toggle('full', parts.result);
				kit.keyed(schema, JSON.stringify([what, video, settingsKey(), [0, 1, 2, 3, 4, 5].map((k) => imp.hasImages(k))]), () => { if (what === 'list') schema.append(schematic()); });
				kit.keyed(howto, what + video + imp.canCapture(), () => howto.append.apply(howto, [h('h3', {}, '撮り方')].concat(howtoLines().map((t) => h('p', {}, t)),
					video && imp.canCapture() ? [h('p', { class: 'capline' }, h('b', {}, 'ウィンドウから取り込む'), '　' + CAPTURE_TEXT[what])] : [], [howtoPic()].filter(Boolean).map((pic) => h('div', { class: 'hp' }, pic)))));
				conf.hidden = modes.hidden = adv.hidden = what !== 'list';
				kit.keyed(conf, settingsKey(), () => conf.append(h('h3', {}, '結合画像の設定'), h('div', { class: 'opts2' }, stitchSettings())));
				kit.keyed(modes, JSON.stringify([model.melop(), model.score()]), () => modes.append(h('h3', {}, '拡張モード'),
					kit.check('めろっぷ！【LTC】専用拡張モード', model.melop(), (v) => model.setMelop(v)), h('p', { class: 'sub' }, '因子管理シートへ★数を貼り付けるボタンが出ます。'),
					kit.check('因子スコア計算機用拡張モード', model.score(), (v) => model.setScore(v)), h('p', { class: 'sub' }, '因子スコア計算機へ因子と★数を貼り付けるボタンが出ます。')));
				kit.keyed(adv, JSON.stringify([model.option('opt-devlog'), model.option('opt-preview')]), () => adv.append(h('h3', {}, '高度な解析オプション'),
					kit.check('開発用ログ出力', model.option('opt-devlog'), (v) => model.setOption('opt-devlog', v)),
					kit.check('切り出し画像のプレビュー', model.option('opt-preview'), (v) => model.setOption('opt-preview', v))));
				if (!adv.contains(dev.node)) adv.append(dev.node);
				dev.sync(what === 'list');
				runBox();
				side.querySelector('.run').hidden = what !== 'list';

				if (has) {
					const why = model.staleNote() || (readKey && readKey !== model.targetKey() ? '対象スキルを変えました。もう一度OCRをすると反映されます。' : '');
					kit.keyed(stale, why, () => { if (why) stale.append(h('span', {}, why), kit.button('読み取る画面へ', 'u-btn p', () => { page = 'in'; stitch.close(); render(); })); });
					stale.hidden = !why;
				}
				if (page === 'res') { stitch.update(); table(); }
			};

			imp.onChange(render);
			let resizeTimer = 0;
			window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 150); });
			render();
		},
		refresh() { if (render) render(); }
	});
})();
