/* js/pc/exam/main.js — UmaExam の画面（W3）
 * 登録の形は js/pc/README.md。画像の枠・読み取り・結合画像は js/pc/import/ の部品を使う。
 * 「本育成結果」「因子選択」「動画」は、まだ今の部品につないでいない（枠だけ）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	let render = null;

	UmaPc.screen('exam', {
		async mount(ctx) {
			await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js', 'js/pc/exam/names.js', 'js/pc/exam/model.js', 'js/pc/exam/view.js']);
			const kit = UmaPc.imp.view, h = kit.h, shell = ctx.shell;
			const imp = UmaPc.imp.createModel(ctx.bridge);
			const model = UmaPc.exam.createModel(ctx.bridge);
			let page = 'in', what = 'list', video = false;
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
			const slotHost = h('div', {});
			main.append(h('div', { class: 'step grow' }, pickHead, h('div', { class: 'sbody' }, pick, slotHost, frames, below)));
			const slots = kit.slots(slotHost, imp, shell, { onUndo: () => render() });

			const howto = h('section', { class: 'howto' }), conf = h('section', {}), modes = h('section', {}), adv = h('section', {});
			side.append(howto, conf, modes, adv);
			const runBox = kit.runBox(side, imp, () => [imp.errorText(), imp.qualityText(), imp.hasResult() ? model.staleNote() : ''].filter(Boolean).join('　'));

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
				if (what === 'list') return video
					? ['・親から祖2の一番下までゆっくりスクロール。', '・スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにする。', '・速すぎると、つなげられない所が出ます。']
					: ['・スキルの行が1〜2行重なるように、上から下まで撮る。', '・画像は枠へドラッグしても入ります。', '・重なりが無いと、継ぎ目がずれることがあります。', '・親Aセット・親Bセットそれぞれで1枚にまとまります。'];
				if (what === 'result') return ['本育成のスキル画面のスクショを、上から順に選んでください。'];
				return ['「因子選択」の画像から、選択肢ごとに1列にまとめた1枚の画像を作ります。'];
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
				input.classList.toggle('busy', imp.busy().busy);

				target();
				targetWrap.hidden = what !== 'list';
				kit.keyed(pickHead, what + video, () => pickHead.append(h('i', {}, what === 'list' ? '2' : '1'), (video ? '動画' : '画像') + 'を選ぶ'));
				kit.keyed(pick, what + video, () => pick.append(
					h('div', { class: 'whats' }, [['list', '因子一覧', 'big'], ['result', '本育成結果', 'small'], ['select', '因子選択', 'small']].map((w) =>
						kit.button(w[1], w[2] + (what === w[0] ? ' on' : ''), () => { what = w[0]; render(); }, { 'aria-pressed': String(what === w[0]) }))),
					h('span', { class: 'vr' }),
					kit.seg([[false, '静止画'], [true, '動画']], video, (v) => { video = v; render(); })));

				const live = what === 'list' && !video;
				slotHost.hidden = !live;
				slots.update();
				kit.keyed(frames, what + video, () => {
					if (live) return;
					frames.append(h('div', { class: 'vframe' }, h('div', { class: 'screen' },
						h('b', {}, video ? 'ウィンドウの映像がここに映ります' : '画像を選ぶ'),
						h('div', { class: 'r' }, video ? [kit.button('動画を選ぶ', 'u-btn', null, { disabled: true }), kit.button('ウィンドウから取り込む', 'u-btn', null, { disabled: true })]
							: kit.button('画像を選ぶ', 'u-btn', null, { disabled: true })))));
				});

				kit.keyed(below, JSON.stringify([what, video, settingsKey(), [0, 1, 2, 3, 4, 5].map((k) => imp.hasImages(k))]), () => { if (live) below.append(schematic()); });
				kit.keyed(howto, what + video, () => howto.append.apply(howto, [h('h3', {}, '撮り方')].concat(howtoLines().map((t) => h('p', {}, t)), what === 'list' && !video ? [listPic()] : [])));
				conf.hidden = modes.hidden = adv.hidden = what !== 'list';
				kit.keyed(conf, settingsKey(), () => conf.append(h('h3', {}, '結合画像の設定'), h('div', { class: 'opts2' }, stitchSettings())));
				kit.keyed(modes, JSON.stringify([model.melop(), model.score()]), () => modes.append(h('h3', {}, '拡張モード'),
					kit.check('めろっぷ！【LTC】専用拡張モード', model.melop(), (v) => model.setMelop(v)), h('p', { class: 'sub' }, '因子管理シートへ★数を貼り付けるボタンが出ます。'),
					kit.check('因子スコア計算機用拡張モード', model.score(), (v) => model.setScore(v)), h('p', { class: 'sub' }, '因子スコア計算機へ因子と★数を貼り付けるボタンが出ます。')));
				kit.keyed(adv, JSON.stringify([model.option('opt-devlog'), model.option('opt-preview')]), () => adv.append(h('h3', {}, '高度な解析オプション'),
					kit.check('開発用ログ出力', model.option('opt-devlog'), (v) => model.setOption('opt-devlog', v)),
					kit.check('切り出し画像のプレビュー', model.option('opt-preview'), (v) => model.setOption('opt-preview', v))));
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
