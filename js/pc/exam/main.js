/* js/pc/exam/main.js — UmaExam の画面（W3）
 * 登録の形は js/pc/README.md。画像の枠・読み取り・結合画像・動画は js/pc/import/ の部品、本育成結果と因子選択は js/pc/exam/solo.js。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	let render = null;

	UmaPc.screen('exam', {
		async mount(ctx) {
			await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js', 'js/pc/import/howto.js', 'js/pc/import/media.js', 'js/pc/exam/names.js', 'js/pc/exam/eff.js', 'js/pc/exam/model.js', 'js/pc/exam/view.js', 'js/pc/exam/solo.js', 'js/pc/exam/queue.js']);
			const kit = UmaPc.imp.view, h = kit.h, shell = ctx.shell, howto_ = UmaPc.imp.howto;
			const imp = UmaPc.imp.createModel(ctx.bridge);
			const model = UmaPc.exam.createModel(ctx.bridge);
			/* 読み取りの順番待ち。読んでいる親セットの枠は変えられないが、次の親の取り込みは始められる */
			const queue = UmaPc.exam.createQueue(ctx.bridge);
			imp.importLocked = () => { const b = imp.busy(); return b.video || (b.busy && !queue.running()); };
			imp.locked = (k) => imp.importLocked() || queue.holds(Math.floor(k / 3));
			let page = 'in', what = 'list', video = imp.mode() === 'video';
			model.loadCounts();
			let readKey = '';
			/* 左の列の「静止画」「動画」で開く取り込みの専用の画面（'shot'・'video'。null は「読み取る」）。対象スキルの欄を出さず、画を大きく見せる */
			let cam = null;

			function setVideo(v) {
				if (imp.importLocked()) return;
				video = v;
				imp.setMode(v ? 'video' : 'shot');
				render();
			}
			/* ---- 上の帯 ---- */
			const steps = h('nav', { class: 'steps' });
			const undoBtn = kit.button('', 'u-btn s', () => {
				if (slots.hasUndo()) slots.undo(); else model.undo();
				shell.toast('元に戻しました');
				render();
			});
			undoBtn.innerHTML = UmaPc.icon('undo') + '元に戻す';
			ctx.top.append(h('b', { class: 'title' }, 'UmaExam'), steps, h('span', { class: 'sp' }), undoBtn);

			/* ---- 読み取る画面 ---- */
			const main = h('div', { class: 'main2' }), side = h('aside', { class: 'side' }), sideIn = h('div', { class: 'side-in' });
			side.append(sideIn);
			const input = h('div', { class: 'flow' }, main, side);
			const res = h('div', { class: 'res-page' });
			ctx.body.append(input, res);

			const targetWrap = h('div', {});
			main.append(targetWrap);
			const target = UmaPc.exam.view.target(targetWrap, model, shell);
			/* 高さが足りない画面で結果の画があるときだけ、対象スキルを1行に畳む（押すと開く） */
			let targetOpen = false;
			const miniText = h('span', {}), miniBtn = kit.button('対象スキルを変える', 'u-btn s', () => { targetOpen = !targetOpen; render(); });
			const mini = h('div', { class: 'tmini' }, h('b', {}, '対象スキル'), miniText, h('span', { class: 'sp' }), miniBtn);
			main.insertBefore(mini, targetWrap);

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
			const outs = h('section', { class: 'outs' }), outList = h('div', {}), outToggles = h('div', { class: 'fx' });
			outs.append(outList, outToggles);
			const listVideo = kit.listVideo(listFrame, imp, shell, { actions: true, toggles: outToggles });

			const dev = kit.devOutput(shell);
			const howto = h('section', { class: 'howto' }), conf = h('section', {}), modes = h('section', {}), adv = h('section', { class: 'adv' });
			/* 高さが足りないときは、撮り方は小窓に、高度な解析オプションは畳んで出す（fit が付ける class で切り替える） */
			const howtoBtn = kit.button('撮り方 ?', 'u-btn s howto-btn', () => shell.openPop('撮り方', (box) => {
				const copy = howto.cloneNode(true);
				copy.classList.add('howto-pop');
				copy.querySelector('h3').remove();
				box.append(copy);
			}));
			const advBtn = kit.button('高度な解析オプション', 'u-btn adv-btn', () => { side.classList.toggle('adv-open'); render(); });
			sideIn.append(outs, howtoBtn, howto, conf, modes, advBtn, adv);
			const runBox = kit.runBox(side, imp, () => [imp.errorText(), imp.qualityText(), imp.hasResult() ? model.staleNote() : ''].filter(Boolean).join('　'), queue);

			const solo = UmaPc.exam.solo({ slots: soloSlots, frame: soloFrame, out: soloOut, side: sideIn, foot: side }, imp, shell);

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
					cols === 2 || eff ? null : kit.check('集計条件', show.conditions, (v) => model.setStitchShow('conditions', v), { note: '追加／除外スキル・シナリオ因子・遺伝子一覧' }),
					kit.check('対象外を薄くする', show.dim, (v) => model.setStitchShow('dim', v))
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

			/* 順番待ちを読み終わったら結果の画面へ。「開始する」を押した回は、結合画像を大きく開く（自動で始めた回は開かない） */
			queue.onDone((asked) => {
				readKey = model.targetKey();
				const made = imp.stitches().some((s) => s.src);
				if (!imp.busy().video && !imp.errorText() && (imp.hasResult() || (made && !queue.ocr()))) {
					page = 'res';
					cam = null;
					render();
					if (asked && made) stitch.open();
				} else render();
			});
			queue.onChange(() => render());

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

			/* 右の欄の「できた画像」。動画・取り込みでできた親セットの結合画像への操作を、ここに集める */
			function outputs() {
				const list = what === 'list' && video ? imp.videoOutputs() : [];
				const key = JSON.stringify(list.map((x) => [x.set, x.src, x.comments.map((c) => c.label), x.refresh && [x.refresh.label, x.refresh.disabled], x.persons && x.persons.label]));
				const again = (fn) => () => { fn(); setTimeout(render, 0); };
				kit.keyed(outList, key, () => {
					if (!list.length) return;
					outList.append(h('h3', {}, 'できた画像'));
					list.forEach((x) => outList.append(
						h('div', { class: 'act' }, h('b', { title: imp.setLabel(x.set) }, imp.labels()[x.set * 3]),
							x.download ? kit.button('PNGをダウンロード', 'u-btn p', x.download) : null,
							x.zoom ? kit.button('拡大', 'u-btn', x.zoom) : null)));
					const cm = [].concat.apply([], list.map((x) => x.comments));
					if (cm.length) outList.append(h('p', { class: 'sub' }, 'コメントをコピー'),
						h('div', { class: 'cm' }, cm.map((c) => kit.button(c.label.replace('のコメントをコピー', ''), 'u-btn s', c.click, { title: c.label }))));
					list.forEach((x) => {
						const set = list.length > 1 ? imp.setLabel(x.set) + '：' : '';
						const row = [x.refresh ? kit.button(set + (x.refresh.label || '画像を更新'), 'u-btn s', again(x.refresh.click), { disabled: x.refresh.disabled }) : null,
							x.persons ? kit.button(set + x.persons.label, 'u-btn s', again(x.persons.click)) : null].filter(Boolean);
						if (row.length) outList.append(h('div', { class: 'more' }, row));
					});
				});
				outs.hidden = what !== 'list' || !video;
				return list.length > 0;
			}

			/* 右の欄と画を、送らずに見える高さに収める */
			function fit(hasOut) {
				const fits = () => sideIn.scrollHeight <= sideIn.clientHeight + 1;
				const low = !cam && hasOut && UmaPc.vh() < 700;
				mini.hidden = !low;
				if (low) {
					const sum = model.summary();
					miniText.textContent = '対象 ' + sum.skills + '種' + sum.extra;
					miniBtn.textContent = targetOpen ? '対象スキルを閉じる' : '対象スキルを変える';
				}
				targetWrap.classList.toggle('folded', low && !targetOpen);
				side.classList.remove('c1', 'c2', 'c3');
				if (hasOut) side.classList.add('c1');
				for (const c of ['c1', 'c2', 'c3']) { if (fits()) break; side.classList.add(c); }
				listFrame.querySelectorAll('slot').forEach((sl) => sl.assignedElements().forEach((el) => el.querySelectorAll('.video-result img').forEach((img) => {
					const top = UmaPc.rect(img).top;
					img.style.maxHeight = hasOut && top > 0 ? Math.max(180, UmaPc.vh() - top - 48) + 'px' : '';   // 48 は画の下の余白の合計。小さくすると画面が下へはみ出す
				})));
			}

			render = function () {
				const has = imp.hasResult() || imp.stitches().some((s) => s.src);   // 画像結合だけのときは、結果は無くても画がある
				if (!has) { page = 'in'; stitch.close(); }
				kit.keyed(steps, page + has, () => steps.append(
					kit.button('読み取る', 'st' + (page === 'in' ? ' on' : ''), () => { page = 'in'; cam = null; stitch.close(); render(); }),
					kit.button('結果', 'st' + (page === 'res' ? ' on' : ''), () => { page = 'res'; cam = null; render(); }, { disabled: !has })));
				undoBtn.disabled = !(slots.hasUndo() || model.canUndo()) || imp.busy().busy;
				input.hidden = page !== 'in';
				res.hidden = page !== 'res';

				const b = imp.busy();
				input.classList.toggle('busy', b.busy && !b.video);
				target();
				targetWrap.hidden = what !== 'list' || !!cam;
				drawRail();
				kit.keyed(pickHead, what + video + !!cam, () => pickHead.append(...[cam ? null : h('i', {}, what === 'list' ? '2' : '1'), (video ? '動画' : '画像') + 'を選ぶ'].filter(Boolean)));   // 専用の画面には①が無いので、丸数字を付けない
				/* 取り込みの途中は、何を読むかと静止画・動画を変えられない（今の画面と同じ） */
				const soloBusy = [window.UmaSkillResult, window.UmaFactorSelectPanel].some((a) => a && a.busy());
				kit.keyed(pick, JSON.stringify([what, video, b.busy, soloBusy]), () => pick.append(
					h('div', { class: 'whats' }, [['list', '因子一覧', 'big'], ['result', '本育成結果', 'small'], ['select', '因子選択', 'small']].map((w) =>
						kit.button(w[1], w[2] + (what === w[0] ? ' on' : ''), () => { what = w[0]; imp.openTab(what); render(); }, { 'aria-pressed': String(what === w[0]), disabled: (b.video || soloBusy) && what !== w[0] }))),
					h('span', { class: 'vr' }),
					kit.seg([[false, '静止画'], [true, '動画']], video, setVideo)));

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
				kit.keyed(howto, what + video + imp.canCapture(), () => howto.append.apply(howto, [h('h3', {}, '撮り方')].concat(howto_.lines(what, video).map((t) => h('p', {}, t)),
					video && imp.canCapture() ? [h('p', { class: 'capline' }, h('b', {}, 'ウィンドウから取り込む'), '　' + howto_.capture(what))] : [], [howto_.pic(what)].filter(Boolean))));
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
				const hasOut = outputs();
				if (page === 'res') { stitch.update(); table(); }
				else {
					main.classList.toggle('has-out', hasOut);
					fit(hasOut);
				}
			};

			/* 枠の左の列の「静止画」「動画」が呼ぶ。同じボタンをもう一度押すと「読み取る」に戻る */
			UmaPc.captureOpen = (mode) => {
				const v = mode === 'video';
				if (cam && video === v && page === 'in') { cam = null; render(); return true; }
				if (v !== video && imp.importLocked()) return false;
				cam = mode;
				page = 'in';
				stitch.close();
				if (v !== video) { video = v; imp.setMode(v ? 'video' : 'shot'); }
				render();
				return true;
			};
			/* 左の列の「静止画」「動画」は枠が持つ（captureRail。無い枠では何もしない）。専用の画面が出ている間だけ点ける（結果の画面では消す） */
			let railKey = null;
			function drawRail() {
				const key = cam && page === 'in' ? (video ? 'video' : 'still') : '';
				if (!shell.captureRail || key === railKey) return;
				railKey = key;
				shell.captureRail(async (id) => { await shell.go('exam'); UmaPc.captureOpen(id === 'video' ? 'video' : 'shot'); }, (id) => ({ on: key === id }));
			}
			imp.onChange(render);
			shell.root.addEventListener('click', (e) => { if (cam && e.target.closest('a[aria-current]')) { cam = null; render(); } });
			let resizeTimer = 0;
			window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 150); });
			render();
		},
		refresh() { if (render) render(); }
	});
})();
