/* js/pc/exam/main.js — UmaExam の画面。UmaStar の取り込みの画面も、同じこの画面を使う（js/pc/umastar/capture.js が define を呼ぶ）。
 * 2つの画面の配置・操作の順・名前・見た目がずれないよう、画面の形はここだけで決める。ツールで違う中身（対象スキル・結合画像の設定の項目・
 * ★の表の数え方など）だけを tool で受け取る。UmaExam は tool が空。
 * tool … need 先に読む物・ctx(ctx) 今のページとのつなぎの差し替え・imp(imp) 取り込みの処理への足し・model(bridge, imp) js/pc/exam/model.js と同じ形の物・prefs 設定の置き場の名前
 *        title() 上の帯の左端・target(root, model, shell) 対象スキルの欄・now() 上の帯の対象の字・checks(ck) 設定のチェック・key() それが変わったかの印
 *        wirePlace(root)・wireHot(key) 仕上がりの形の図の置き直しと光らせ方・adv() 高度な解析に足す物・dev(kit, shell) 開発用の出力
 *        noExt 「拡張」の欄を出さない・noRejudge 対象を変えたときの照合し直しをここでしない・kept ページを開き直しても結果が残る（画像が無くても親セットの札を出す）
 *        draw(state) 描いた後（画面を離れたら null）
 * 左の1列に操作と結合画像の設定、右は「対象スキル」「結合画像」「★の数」。結合画像と★の表は1つの送る領域に縦に並べる。
 * 画像の取り込み・読み取り・結合画像は js/pc/import/、読み取りの順番待ちは queue.js、本育成結果と因子選択は side.js。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const exam = UmaPc.exam = UmaPc.exam || {};
	let render = null, show_ = null;

	exam.define = (screen, tool) => UmaPc.screen(screen, {
		async mount(ctx) {
			await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js', 'js/pc/import/howto.js', 'js/pc/import/media.js', 'js/pc/import/wire.js', 'js/pc/exam/view.js', 'js/pc/exam/side.js', 'js/pc/exam/queue.js'].concat(tool.need));
			if (tool.ctx) ctx = tool.ctx(ctx);
			const kit = UmaPc.imp.view, h = kit.h, shell = ctx.shell, howto_ = UmaPc.imp.howto;
			const imp = UmaPc.imp.createModel(ctx.bridge);
			if (tool.imp) tool.imp(imp);
			const model = tool.model ? tool.model(ctx.bridge, imp) : UmaPc.exam.createModel(ctx.bridge);
			/* 読み取りの順番待ち。読んでいる親セットの枠は変えられないが、次の親の取り込みは始められる */
			const queue = UmaPc.exam.createQueue(ctx.bridge, tool.prefs || 'exam');
			imp.importLocked = () => { const b = imp.busy(); return b.video || (b.busy && !queue.running()); };
			imp.locked = (k) => imp.importLocked() || queue.holds(Math.floor(k / 3));

			/* what … 種類。tab … 上の見出し（'skill' 対象スキル・'pic' 結合画像・'star' ★の数）。target … 入れる先の親セット。view … 右で見ている親セット */
			let what = 'list', tab = 'pic', openSel = null, target = 0, view = 0, stillOpen = false, advOpen = false, jump = '', hot = '', overConf = false;
			let readKey = '';
			model.loadCounts();

			const personSets = () => ctx.bridge.get('PERSON_SETS');
			const setHasImages = (s) => [0, 1, 2].some((r) => imp.hasImages(s * 3 + r));
			/* 対象スキルの欄。取り込みが始まるまでは開いていて、始まると上の帯の「対象スキル」に畳む。押すと同じ場所に同じ欄が開く */
			const begunAt = (s) => queue.holds(s) || setRead(s) || !!picOf(s) || (lastCapture.set === s && (capturing() || imp.busy().video));
			const begun = () => (what === 'list' ? [0, 1].some(begunAt) : solo.made(what) || solo.busy() || solo.capturing());
			/** 見ている親を読んでいて、結合画像がまだ出ていない（OCR だけ先に終わった間も、進み具合のまま） */
			const reading = () => queue.holds(view) && !picOf(view) && (!setRead(view) || (queue.stitch() && queue.running()));
			const isOpen = () => what !== 'result' && (openSel === null ? !begun() : openSel);
			const setRead = (s) => imp.readIndexes().some((k) => Math.floor(k / 3) === s);
			let rejudging = false, held = [];   // held … 結合画像を作り直している間、出したままにする前の画像
			const stitchOf = (s) => imp.stitches().find((x) => x.id === personSets()[s].id && x.src) || held[s] || null;
			const videoOf = (s) => imp.videoOutputs().find((x) => x.set === s && x.src) || null;
			/** そのセットの結合画像。読み取りの結合があればそれ、無ければ取り込みの結合 */
			const picOf = (s) => stitchOf(s) || videoOf(s);
			const registered = (s) => setRead(s) && !model.deckSets().some((x) => x.set === s);
			const capturing = () => !!document.getElementById('cap-stop') || solo.capturing();
			const lastCapture = { set: 0 };

			/* ---- 上の帯 ---- */
			const tabs = h('nav', { class: 'xtabs' });
			const solo = UmaPc.exam.side(imp, model, shell, () => render());
			const slotsUndo = [];   // リセットの「元に戻す」{ run, name, what, live … まだ戻せるか }（新しいものが後ろ）
			/* 「元に戻す」と「リセット」は、上の帯に1つずつ。どの種類でも同じ場所 */
			const undoBtn = kit.button('', 'u-btn s', () => {
				const u = slotsUndo.pop();
				if (u) { if (what !== u.what) { what = u.what; imp.openTab(what); } u.run(); } else model.undo();
				openSel = null;
				render();
			}, { 'data-undo': true });
			const undoText = h('span', {});
			undoBtn.innerHTML = UmaPc.icon('undo');
			undoBtn.append(undoText);
			const resetBtn = kit.button('', 'u-btn s xreset', () => resetNow(), { 'data-reset': true });
			const aim = (on) => root_.classList.toggle('xaim', on);
			resetBtn.addEventListener('mouseenter', () => aim(true));
			resetBtn.addEventListener('mouseleave', () => aim(false));
			resetBtn.addEventListener('focus', () => aim(resetBtn.matches(':focus-visible')));
			resetBtn.addEventListener('blur', () => aim(false));
			ctx.top.append(tool.title ? tool.title() : h('b', { class: 'title' }, 'UmaExam'), tabs, h('span', { class: 'sp' }), resetBtn, undoBtn);
			if (shell.rail && !tool.title) shell.rail([]);

			/* ---- 枠組み：左の列と右の画面 ---- */
			const ops = h('div', { class: 'xops' });
			const drop = h('div', { class: 'xdrop' });
			const strip = h('div', { class: 'xstrip' }), warn = h('div', { class: 'xwarn' }), stage = h('div', { class: 'xstage' }), wfPop = h('div', { class: 'xwf', hidden: true });
			const main = h('div', { class: 'xmain' }, drop, strip, warn, stage, wfPop);
			const root_ = h('div', { class: 'xw' }, ops, main);
			ctx.body.append(root_);

			/* 左の列の部品 */
			const oKind = h('div', {}), oBig = h('div', { class: 'xbig' }), oStill = h('div', {}), oRun = h('div', {}), oToggles = h('div', { class: 'xcks' });
			const secIn = h('div', { class: 'xsec' }, oKind, oBig, oStill, oRun, oToggles);
			const oDeck = h('div', {}), oFile = h('div', {}), nameHost = h('div', { class: 'xname' }), shareNote = h('div', {}), oCopy = h('div', {});
			const secOut = h('div', { class: 'xsec' }, oDeck, oFile, nameHost, shareNote, oCopy);
			const oConfHead = h('div', {}), oConf = h('div', {}), oExt = h('div', {}), advBody = h('div', {}), oFoot = h('div', {});
			const adv = h('details', { class: 'xadv', ontoggle: () => { advOpen = adv.open; } }, h('summary', {}, '高度な解析オプション'), advBody);
			const conf = h('div', { class: 'xsec xconf' }, oConfHead, oConf, oExt, h('div', { class: 'xft' }, adv, oFoot));
			ops.append(secIn, secOut, conf);
			const name = kit.saveName(shell);
			const noExplain = () => { const el = document.getElementById('stitch-name-wrap'); if (el) el.classList.add('pc-noexp'); };
			noExplain();
			const nameQ = kit.button('?', 'u-btn s xnameq', () => shell.openPop('保存するときの名前', (box) => box.append(h('p', {}, '番号は保存するたびに増え、日付が変わると001に戻ります。')), undefined, { width: 300 }), { 'aria-label': '保存するときの名前の説明' });
			/* 欄が出ていないときは「？」も隠す（残すと、下のボタンに重なる） */
			const syncName = (on) => { name.sync(on); const el = document.getElementById('stitch-name-wrap'); nameQ.hidden = !on || !el || el.hidden; };
			nameQ.hidden = true;
			nameHost.append(name.node, nameQ);
			const advChecks = h('div', {}), dev = tool.dev ? tool.dev(kit, shell) : kit.devOutput(shell);
			advBody.append(...[advChecks, tool.adv ? tool.adv() : null, dev.node].filter(Boolean));
			const toggles = kit.videoToggles(oToggles, imp);

			/* 右の画面の部品（作り直さずに出し入れする） */
			const targetView = (tool.target || UmaPc.exam.view.target)(drop, model, shell);
			const pLive = h('div', { class: 'xlive' }), liveHost = h('div', { class: 'xscr' }), liveText = h('div', { class: 'xtext' });
			pLive.append(liveHost, liveText);
			const listVideo = kit.listVideo(liveHost, imp, shell, { actions: true, toggles: h('div', {}) });
			const pCenter = h('div', { class: 'xcenter' });
			const pDone = h('div', { class: 'xdone' }), pPic = h('div', { class: 'xpic' }), pStars = h('div', { class: 'xstars' });
			/* 画像が先にできて、読み取りがまだ続いている間は、★の数の場所に進み具合を出す */
			const pProg = h('div', { class: 'xprog', role: 'status', hidden: true },
				h('div', { class: 'view-bar' }, h('b', { class: 'view-h' }, '★の数'), h('b', { class: 'what' }), h('span', { class: 'pct' })),
				h('div', { class: 'm', role: 'progressbar' }, h('u', {})));
			pDone.append(pPic, pProg, pStars);
			const table = UmaPc.exam.view.table(pStars, model, imp, shell, () => view, undefined,
				() => [h('span', { class: 'xcopys' }, kit.button('★の数をコピー', 'u-btn s xcopy', () => model.copyStars(), { 'data-copy-stars': true }),
					kit.button('▾', 'u-btn s xcopy more', (e) => moreCopy(e.currentTarget), { 'aria-label': 'ほかのコピー', 'data-copy-more': true }))]);
			/* ほかのコピーは、▾ の一覧に入れる（並びが増えても、見出しの行の幅は変わらない） */
			function moreCopy(from) {
				shell.openPop('ほかのコピー', (box) => box.append(h('div', { class: 'xmore' }, kit.button('貼り付けデータ', 'u-btn', paste))), undefined, { anchor: from, width: 260 });
			}
			const pIdle = h('div', { class: 'xpg' });
			stage.append(pLive, pCenter, pDone, pIdle, solo.panel);
			/* 登録の結果（持ち主の切り替え・取り消し・失敗の知らせ）は今の画面の部品を借りる */
			const sent = h('div', { class: 'xsent' }), warnList = h('div', { class: 'xwarnl' });
			warn.append(warnList, sent);
			const oldSent = document.getElementById('deck-alpha-send-note');
			if (oldSent) shell.borrow(oldSent, sent);

			const urls = new Map();   // File → 小さい画の URL
			const thumb = (f) => { if (!urls.has(f)) urls.set(f, URL.createObjectURL(f)); return urls.get(f); };
			const again = () => setTimeout(render, 0);

			/* ---- リセット：画像・結合画像・★の数を、取り込む前に戻す ---- */
			const resetSet = () => (present(view) || setRead(view) ? view : present(target) ? target : present(1 - view) || setRead(1 - view) ? 1 - view : -1);
			const resetName = () => (what === 'list' ? (resetSet() < 0 ? '' : imp.setLabel(resetSet())) : solo.hasInput(what) ? { select: '因子選択', result: '本育成結果' }[what] : '');
			const resetLocked = () => (what === 'list' ? imp.busy().busy || capturing() || queue.holds(resetSet()) : solo.busy());
			function resetNow() {
				const name = resetName();
				aim(false);
				if (!name || resetLocked()) return;
				if (what === 'list') {
					const s = resetSet(), was = target, undo = ctx.bridge.get('resetPersonSet')(s);
					if (!undo) return;
					target = s;
					slotsUndo.push({ name: name, what: what, run: () => { const r = undo(); if (r) { view = s; target = was; } tab = 'pic'; } });
					if (!present(s) && (present(1 - s) || setRead(1 - s))) view = 1 - s;
				} else {
					const before = model.undoMark();
					solo.clear();
					const mark = model.undoMark();
					if (mark && mark !== before) slotsUndo.push({ name: name, what: what, live: () => model.hasUndo(mark), run: () => model.undoOf(mark) });
				}
				openSel = null;
				tab = 'pic';
				stillOpen = false;
				render();
			}
			function drawTopButtons() {
				for (let i = slotsUndo.length - 1; i >= 0; i--) if (slotsUndo[i].live && !slotsUndo[i].live()) slotsUndo.splice(i, 1);   // 別の画面の「元に戻す」で、もう戻した物
				const name = resetName(), last = slotsUndo[slotsUndo.length - 1];
				resetBtn.hidden = !name;
				resetBtn.textContent = name + 'をリセット';
				resetBtn.disabled = !!name && resetLocked();
				resetBtn.title = '画像・結合画像' + (what === 'result' ? '' : '・★の数') + 'を消します';
				undoText.textContent = last ? last.name + 'を元に戻す' : '元に戻す';
				undoBtn.disabled = !(last || model.canUndo()) || imp.busy().busy;
			}

			/* ---- 対象スキルを変えたとき：読み直さずに、★の数と結合画像を今の対象にそろえる ---- */
			let rejudgeTimer = 0;
			function syncTarget() {
				if (what !== 'list' || rejudging || !imp.hasResult() || !ctx.bridge.get('targetChanged')() || !ctx.bridge.get('canRejudge')()) return;
				clearTimeout(rejudgeTimer);
				rejudgeTimer = setTimeout(async () => {
					if (rejudging || !ctx.bridge.get('canRejudge')()) return;
					rejudging = true;
					held = [0, 1].map(stitchOf);
					const key = model.targetKey();
					pDone.classList.add('xwait');
					try {
						if (await ctx.bridge.get('rejudgeResults')()) { readKey = key; render(); await ctx.bridge.get('restitchResults')(); }
					} catch (e) { console.error(e); } finally { rejudging = false; held = []; pDone.classList.remove('xwait'); render(); }
				}, model.scope() === 'efficiency' ? 500 : 60);
			}
			/** 次の取り込みの入れる先は、空いているセット。どちらも空いていなければ親A */
			function nextTarget() { target = !setHasImages(0) ? 0 : !setHasImages(1) ? 1 : 0; }
			function startImport(kind) {
				openSel = null;
				if (what !== 'list') { solo.start(kind); again(); return; }
				view = lastCapture.set = target;
				tab = 'pic';
				if (kind === 'capture') imp.capture(target); else imp.pickVideo(target);
				again();
			}
			function pickImages(k) {
				const input = h('input', { type: 'file', accept: 'image/*', multiple: true });
				input.onchange = () => { if (imp.add(k, input.files)) render(); };
				input.click();
			}
			const dropOn = (el, k) => {
				el.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
				el.addEventListener('drop', (e) => {
					e.preventDefault(); e.stopPropagation();
					const list = Array.from(e.dataTransfer.files).filter((f) => /^image\//.test(f.type));
					if (what !== 'list') solo.drop(list); else if (imp.add(k, list)) render();
				});
				return el;
			};

			/* ---- 左の列の上：種類・入れる先・取り込み・静止画・開始 ---- */
			function drawInputs() {
				const b = imp.busy(), live = capturing(), soloBusy = solo.busy();
				const importOff = (what === 'list' ? imp.importLocked() : soloBusy) || (what !== 'result' && !(what === 'select' && model.plainSelect) && !queue.ocr() && !queue.stitch());
				const can = imp.canCapture();
				const filled = what === 'list' ? setHasImages(target) : solo.hasInput(what);
				/* 取り込みの2つを塗るのは「入れる先が空で、静止画を開いておらず、未登録の結果を見ていない」ときだけ */
				const fill = !filled && !stillOpen && !live && !(what === 'list' && setRead(view) && !registered(view));
				kit.keyed(oKind, JSON.stringify([what, target, live, b.video, soloBusy, queue.holds(0), queue.holds(1)]), () => {
					oKind.append(kit.seg([['list', '因子一覧'], ['select', '因子選択'], ['result', '本育成結果']], what, (v) => openWhat(v), 'xkind'));
					oKind.querySelectorAll('button').forEach((x) => { x.disabled = (live || b.video || soloBusy) && x.getAttribute('aria-pressed') !== 'true'; });
					if (what === 'list') {
						const seg = kit.seg([[0, imp.setLabel(0)], [1, imp.setLabel(1)]], live ? lastCapture.set : target, (v) => { target = v; render(); }, 'wide');
						if (live || b.video) seg.querySelectorAll('button').forEach((x) => { x.disabled = true; });
						oKind.append(h('div', { class: 'xlr' }, h('span', {}, '入れる先'), seg));
					}
				});
				kit.keyed(oBig, JSON.stringify([what, live, importOff, can, fill]), () => {
					const cls = 'xhuge' + (fill ? ' p' : '');
					const winBtn = live ? kit.button('取り込みを止める', 'xhuge stop', () => { const s = document.getElementById('cap-stop'); if (s) s.click(); else solo.stopCapture(); again(); })
						: can ? kit.button('', cls, () => startImport('capture'), { disabled: importOff, 'data-capture': what === 'list' ? 'list' : null, 'data-solo-capture': what === 'list' ? null : true }) : null;
					if (winBtn && !live) { winBtn.innerHTML = UmaPc.icon('camera'); winBtn.append(h('span', {}, 'ウィンドウから', h('br'), '取り込む')); }
					const movie = kit.button('', cls, () => startImport('video'), { disabled: importOff || live, 'data-video': what === 'list' ? 'list' : null, 'data-solo-video': what === 'list' ? null : true });
					movie.innerHTML = UmaPc.icon('movie');
					movie.append(h('span', {}, '動画を選ぶ'));
					oBig.append.apply(oBig, [winBtn, movie].filter(Boolean));
				});
				drawStill(live);
				drawRun(live);
				/* 因子選択の取り込みは、エフェクトとカーソルを消す処理を通らないので出さない */
				oToggles.hidden = stillOpen || what === 'select';
				if (!oToggles.hidden) toggles();
			}

			function drawStill(live) {
				const names = what === 'list' ? [0, 1, 2].map((r) => imp.labels()[target * 3 + r]) : ['画像'];
				const counts = what === 'list' ? [0, 1, 2].map((r) => imp.shownCount(target * 3 + r)) : [solo.count(what)];
				const locked = what === 'list' ? imp.locked(target * 3) : solo.busy();
				kit.keyed(oStill, JSON.stringify([what, target, stillOpen, live, counts, locked]), () => {
					const head = kit.button('', 'xquiet', () => { stillOpen = !stillOpen; render(); }, { 'aria-expanded': String(stillOpen), disabled: live, 'data-still': true });
					head.append(h('span', {}, '静止画を選ぶ'), h('span', {}, stillOpen ? '▴' : '▾'));
					oStill.append(head);
					if (!stillOpen || live) return;
					oStill.append(h('div', { class: 'xrows' + (names.length === 1 ? ' one' : '') }, names.map((n, i) => {
						const k = what === 'list' ? target * 3 + i : 0, cnt = counts[i];
						const add = kit.button('', 'xa', () => (what === 'list' ? pickImages(k) : solo.pick()), { disabled: locked, 'aria-label': n + 'の画像を' + (cnt ? '追加' : '選ぶ'), 'data-slot': i });
						add.append(h('b', {}, n), h('i', {}, cnt ? '＋追加' : '＋ 選ぶ'));
						const cell = h('div', { class: 'xcell' + (cnt ? ' has' : '') }, add, cnt ? kit.button(cnt + '枚', 'xk', (e) => (what === 'list' ? kit.imagesPop(imp, shell, k, e.currentTarget, thumb, () => pickImages(k)) : solo.imagesPop(e.currentTarget)), { disabled: locked, 'aria-label': n + 'の画像を見る・1枚ずつ外す' }) : null);
						return dropOn(cell, k);
					})));
				});
			}

			function drawRun(live) {
				/* 「OCR処理」「画像結合」が効かない因子選択（UmaStar）では、取り込むとそのまま始まる */
				if (what === 'select' && model.plainSelect) { kit.keyed(oRun, 'select', () => {}); return; }
				if (what === 'result') {
					const a = solo.buildState();
					kit.keyed(oRun, JSON.stringify(['result', a]), () => { if (a) oRun.append(kit.button(a.text, 'go' + (a.off ? '' : ' on'), () => { solo.build(); tab = 'pic'; again(); }, { disabled: a.off, 'data-run': 'solo' })); });
					return;
				}
				const on = queue.running() || queue.waiting(), startable = what === 'list' && queue.startable().length > 0;
				/* 開始のボタンは、読んでいない画像・対象スキルの変更・途中でやめた物があるときと、静止画を開いているときだけ */
				const stale = what === 'list' && !!(model.staleNote() || (readKey && readKey !== model.targetKey()));
				const unreadSet = what === 'list' && (queue.ocr() ? queue.unread().length > 0 : [0, 1].some((s) => setHasImages(s) && !queue.holds(s) && !picOf(s)));
				/* 読んでいる間は、順番待ちに足せる物があるときだけ */
				const go = what === 'list' && !live && (on ? startable : stillOpen || stale || unreadSet);
				/* 読み取り中の画面の真ん中に「やめる」が出ている間は、左には出さない */
				const centered = what === 'list' && !live && reading();
				const stop = on && !centered;
				kit.keyed(oRun, JSON.stringify([what, queue.ocr(), queue.stitch(), stop, go, startable]), () => {
					const set = (k, v) => { queue.setOption(k, v); if (what === 'select' && window.UmaFactorSelectPanel) window.UmaFactorSelectPanel.sync(); render(); };
					const cks = h('span', { class: 'xtwo' }, kit.check('OCR処理', queue.ocr(), (v) => set('ocr', v)), kit.check('画像結合', queue.stitch(), (v) => set('stitch', v)));
					oRun.append(h('div', { class: 'xgo' }, cks,
						stop ? kit.button('やめる', 'u-btn s', () => queue.stop(), { 'data-run': 'stop' }) : null,
						go ? kit.button('開始する', 'go' + (startable ? ' on' : ''), () => { tab = 'pic'; openSel = null; queue.start(); }, { disabled: !startable, 'data-run': 'start' }) : null));
				});
			}

			function openWhat(v) {
				what = v;
				imp.openTab(what);
				tab = 'pic';
				openSel = null;
				render();
			}

			/* ---- 左の列の中：できた物への操作 ---- */
			function paste() {
				shell.openPop('スプレッドシート貼り付け用データ', (box) => {
					const ta = h('textarea', { class: 'u-input ta', readonly: true });
					ta.value = model.pasteData();
					box.append(ta, h('div', { class: 'r' }, kit.button('コピー', 'u-btn p', () => model.copyStars())));
				});
			}
			function deckSend(s) {
				model.deckSend(s);
				const other = 1 - s;
				if (setRead(other) && !registered(other)) { view = other; jump = 'pic'; }
				again();
			}
			function drawOutputs() {
				const so = what === 'list' ? null : solo.outputs();
				if (so) {
					secOut.hidden = !so.png && !so.color;
					syncName(!!so.png);
					oDeck.textContent = ''; oDeck.umaKey = null;
					shareNote.textContent = ''; shareNote.umaKey = null;
					oCopy.textContent = ''; oCopy.umaKey = null;
					kit.keyed(oFile, JSON.stringify(['solo', what, so.png && so.png.off, so.color && [so.color.text, so.color.off]]), () => {
						if (so.png || so.color) oFile.append(h('div', { class: 'xpair' }, so.png ? kit.button('PNGをダウンロード', 'u-btn', () => solo.outputs().png.click(), { disabled: so.png.off, 'data-png': true }) : null,
							so.color ? kit.button(so.color.text, 'u-btn', () => solo.outputs().color.click(), { disabled: so.color.off }) : null));
					});
					return;
				}
				const done = what === 'list' && !capturing() && (setRead(view) || !!picOf(view));
				secOut.hidden = !done;
				if (!done) { syncName(false); shareNote.textContent = ''; shareNote.umaKey = null; return; }
				const pic = picOf(view), read = setRead(view), reg = registered(view), outs = model.outputs(), six = [0, 1].every(setRead);
				const share = pic && UmaPc.imp.shareParts && pic.id ? UmaPc.imp.shareParts(pic.id, kit) : {};
				const shareKey = pic && UmaPc.imp.shareState && pic.id ? UmaPc.imp.shareState(pic.id) : null;
				kit.keyed(oDeck, JSON.stringify([view, read, reg]), () => {
					if (read) oDeck.append(kit.button(reg ? '✓ Deck に登録しました' : 'Deck に登録する', 'xdeck' + (reg ? '' : ' p'), () => deckSend(view), { disabled: reg, 'data-deck': view }));
				});
				kit.keyed(oFile, JSON.stringify([view, !!pic, pic && !!pic.download, pic && !!pic.zoom, pic && pic.color && pic.color.label, shareKey]), () => {
					if (!pic) return;
					oFile.append(h('div', { class: 'xpair' }, pic.download ? kit.button('PNGをダウンロード', 'u-btn', () => { const p = picOf(view); if (p && p.download) p.download(); }, { 'data-png': true }) : null,
						pic.zoom ? kit.button('拡大', 'u-btn', () => { const p = picOf(view); if (p && p.zoom) p.zoom(); }) : null));
					if (pic.color) oFile.append(kit.button(pic.color.label, 'u-btn xwide', () => { const p = picOf(view); if (p && p.color) p.color.click(); }, { 'data-color': true }));
					if (share.button) oFile.append(share.button);
				});
				syncName(!!pic);
				kit.keyed(shareNote, JSON.stringify(shareKey && shareKey.note), () => { if (share.note) shareNote.append(share.note); });
				kit.keyed(oCopy, JSON.stringify([view, read, outs, six, pic && pic.comments.map((c) => c.label), imp.videoOutputs().length]), () => {
					if (read) {
						if (model.melop() || model.score()) {
							oCopy.append(h('div', { class: 'xex' },
								model.melop() ? [0, 1].map((s) => kit.button('めろっぷ ' + imp.labels()[s * 3], 'u-btn ' + (s ? 'mB' : 'mA'), () => model.copyMelop(s), { disabled: !(s ? outs.melopB : outs.melopA), title: 'めろっぷ！のシートに貼る' + imp.setLabel(s) + 'のデータをコピー' })) : null,
								model.score() ? kit.button('スコア計算機', 'u-btn', () => model.copyScore(), { disabled: !outs.score, title: 'スコア計算機に貼るデータをコピー' }) : null));
							const msg = [outs.melopNote, outs.scoreNote].filter(Boolean).join('　');
							if (msg) oCopy.append(h('p', { class: 'xnote' }, msg));
						}
					}
					const comments = pic ? pic.comments : [];
					if (comments.length) oCopy.append(h('div', { class: 'xcm' }, h('span', {}, 'コメントをコピー'),
						comments.map((c, i) => kit.button(c.label.replace('のコメントをコピー', ''), 'u-btn s', () => { const p = picOf(view); if (p && p.comments[i]) p.comments[i].click(); }, { title: c.label }))));
				});
			}

			/* ---- 左の列の下：いつも出す設定 ---- */
			const eff = () => model.scope() === 'efficiency';
			function listSettings() {
				const show = model.stitchShow(), marks = model.marks(), cols = imp.cols();
				const any = model.factors().some((f) => (f.key === 'scenario' || f.key === 'gene') && f.on);
				const people = [0, 1, 2].filter((r) => imp.hasImages(view * 3 + r));
				const can = (n) => !people.length || people.length >= n;
				const persons = imp.personsEffective();
				const ck = (label, on, set, key, title, dis) => { const el = kit.check(label, on, set, { disabled: dis }); el.dataset.k = key; if (title) el.title = title; return el; };
				const colSeg = kit.seg([[3, '3列'], [2, '2列']], cols, (n) => { imp.setCols(n); render(); }, 'wide');
				colSeg.dataset.k = 'cols';
				const who = kit.seg([[3, '3人'], [2, '親と祖1'], [1, '親だけ']], persons, (n) => { imp.setPersons(n); render(); }, 'wide');
				who.dataset.k = 'who';
				who.querySelectorAll('button').forEach((x, i) => { x.disabled = !can([3, 2, 1][i]); });
				return [colSeg, h('div', { class: 'xlr' }, h('span', {}, '入れる人'), who),
					tool.checks ? h('div', { class: 'xg2' }, tool.checks(ck)) : h('div', { class: 'xg2' },
						ck('検出数カード', show.banner, (v) => model.setStitchShow('banner', v), 'card', '検出数・sp70緑'),
						eff() ? null : ck('集計条件', show.conditions, (v) => model.setStitchShow('conditions', v), 'cond', '追加／除外スキル・シナリオ因子・遺伝子一覧', cols === 2),
						ck(eff() ? h('span', {}, '蹄鉄（効率の区間）', [0, 1, 2, 3].map((t) => h('img', { class: 'xshoe', alt: '', src: model.tierIcon(t) }))) : '印', marks, (v) => model.setMarks(v), 'mark', eff() ? '効率の区間' : '★●◆◇✕'),
						eff() ? null : ck('凡例', show.legend, (v) => model.setStitchShow('legend', v), 'leg', '印の見かた', !marks),
						ck('対象外を薄くする', show.dim, (v) => model.setStitchShow('dim', v), 'dim'),
						ck('シナリオ因子・遺伝子', show.scenario, (v) => model.setStitchShow('scenario', v), 'fac', '各列の該当状況', !any))];
			}
			const settingsKey = () => JSON.stringify([tool.key ? tool.key() : 0, model.stitchShow(), model.marks(), model.scope(), imp.cols(), imp.personsEffective(), model.factors().map((f) => f.on), [0, 1, 2].map((r) => imp.hasImages(view * 3 + r))]);

			function drawConf() {
				const state = what === 'list' && (stitchOf(0) || stitchOf(1)) ? imp.stitchState() : 'none';
				const why = state === 'stale' ? imp.staleReason() : '';
				const vo = what === 'list' && state === 'none' ? videoOf(view) : null;
				const refresh = vo && vo.refresh ? vo.refresh : null;
				kit.keyed(oConfHead, JSON.stringify([what, state, why, refresh && [refresh.label, refresh.disabled], capturing()]), () => {
					oConfHead.append(h('div', { class: 'xhd' }, h('b', {}, '結合画像の設定'),
						state !== 'none' ? kit.button('画像を更新', 'u-btn s' + (state === 'ready' ? ' p' : ''), () => (why ? shell.toast(why) : imp.refreshStitch()), why ? { 'aria-disabled': 'true', title: why, 'data-refresh': true } : { disabled: state !== 'ready' || capturing(), 'data-refresh': true }) : null,
						refresh ? kit.button(refresh.label || '画像を更新', 'u-btn s', () => { refresh.click(); again(); }, { disabled: refresh.disabled, 'data-refresh': true }) : null));
				});
				if (what === 'list') kit.keyed(oConf, what + settingsKey(), () => oConf.append.apply(oConf, listSettings().filter(Boolean)));
				else solo.settings(oConf, what);
				kit.keyed(oExt, JSON.stringify([what, model.melop(), model.score()]), () => {
					if (what === 'list' && !tool.noExt) oExt.append(h('div', { class: 'xlr xext', title: '★の数を貼り付けるボタンが出ます' }, h('span', {}, '拡張'),
						kit.check('めろっぷ！', model.melop(), (v) => model.setMelop(v)), kit.check('スコア計算機', model.score(), (v) => model.setScore(v))));
				});
				adv.open = advOpen;
				kit.keyed(advChecks, JSON.stringify([what, model.option('opt-devlog'), model.option('opt-preview')]), () => advChecks.append.apply(advChecks, [
					kit.check('開発用ログ出力', model.option('opt-devlog'), (v) => model.setOption('opt-devlog', v)),
					what === 'list' ? kit.check('切り出し画像のプレビュー', model.option('opt-preview'), (v) => model.setOption('opt-preview', v)) : null].filter(Boolean)));
				dev.sync(true);
				const showHow = begun();
				kit.keyed(oFoot, String(showHow), () => {
					if (showHow) oFoot.append(kit.button('撮り方 ?', 'u-btn s', () => shell.openPop('撮り方', (box) => box.append(howtoBody()))));
				});
			}

			/* ---- 撮り方と仕上がりの形 ---- */
			function howtoBody() {
				const video = !stillOpen, body = h('div', { class: 'xhow' });
				body.append.apply(body, howto_.lines(what, video).map((t) => h('p', {}, t)));
				if (video && imp.canCapture()) body.append(h('p', {}, howto_.capture(what)));
				const pic = howto_.pic(what);
				if (pic) body.append(pic);
				return body;
			}
			function wireOptions() {
				if (what !== 'list') return solo.wireOptions(what);
				const show = model.stitchShow(), persons = imp.personsEffective(), labels = imp.labels();
				const s = begun() ? view : target;
				const people = [0, 1, 2].filter((r) => imp.hasImages(s * 3 + r));
				const list = [0, 1, 2].slice(0, persons).filter((r) => !people.length || imp.hasImages(s * 3 + r));
				return {
					what: 'list', names: [0, 1, 2].map((r) => labels[s * 3 + r]), show: list.length ? list : [0],
					cols2: imp.cols() === 2, card: show.banner, cond: show.conditions && imp.cols() === 3 && !eff(), mark: model.marks(), eff: eff(),
					leg: show.legend && model.marks() && !eff(), dim: show.dim,
					fac: show.scenario && model.factors().some((f) => (f.key === 'scenario' || f.key === 'gene') && f.on)
				};
			}
			const wireNode = () => { const box = h('div', { class: 'xwire' }); if (what === 'list' && tool.wirePlace) box.dataset.place = ''; else box.innerHTML = UmaPc.imp.wire(wireOptions()); return box; };
			function lowSection() {
				return [h('div', {}, h('h2', {}, '仕上がりの形'), wireNode()), h('div', {}, h('h2', {}, '撮り方'), howtoBody())];
			}

			/* ---- 右の画面 ---- */
			const statusOf = (s) => {
				if (capturing() && lastCapture.set === s) return '撮影中';
				if (queue.holds(s)) {
					if (queue.paused()) return '一時停止';
					const b = imp.busy();
					return queue.running() && !queue.waiting() ? '読み取り中 ' + b.pct + '%' : '読み取り中';
				}
				if (registered(s)) return '✓ 登録済み';
				if (setRead(s) || picOf(s)) return s === view ? '' : 'できました';
				return 'まだ読んでいません';
			};
			const present = (s) => setHasImages(s) || queue.holds(s) || (capturing() && lastCapture.set === s) || !!picOf(s) || (!!tool.kept && setRead(s));
			/* 動画から取った、1人ずつの画像。今の画面の欄はここに出せないので、小窓に並べる */
			function showPersons(s) {
				shell.openPop('親ごとの画像', (box) => {
					[0, 1, 2].forEach((r) => {
						const k = s * 3 + r, label = imp.labels()[k], files = ctx.bridge.get('persons')[k].files;
						if (!files.length) return;
						box.append(h('h3', {}, label), h('div', { class: 'xper' }, files.map((f, i) => h('img', { src: thumb(f), alt: label + ' ' + (i + 1) + '枚目' }))));
					});
				}, undefined, { width: 420 });
			}
			function drawStrip() {
				const sets = what === 'list' && begun() ? [0, 1].filter(present) : [];
				const vo = what === 'list' ? videoOf(view) : null;
				const more = vo && vo.persons ? vo.persons : null;
				const states = sets.map(statusOf);
				kit.keyed(strip, JSON.stringify([what, tab, view, sets, states, more && more.label]), () => {
					sets.forEach((s, i) => strip.append(h('div', { class: 'xset s' + 'AB'[s] + (s === view ? ' on' : '') },
						kit.button('', 'v', () => { view = s; render(); }, { 'data-view': s, 'aria-pressed': String(s === view) }))));
					Array.from(strip.querySelectorAll('.v')).forEach((b, i) => b.append(h('span', {}, imp.setLabel(sets[i])), h('em', { class: states[i] === 'できました' ? 'new' : '' }, states[i])));
					if (more) strip.append(h('span', { class: 'sp' }), kit.button('親ごとの画像を見る', 'u-btn s', () => showPersons(view)));
				});
				strip.hidden = !sets.length;
			}

			/* 今の画面の知らせは全員分の画像を比べるので、もう片方の親に足しただけでも出る */
			function staleHere() {
				const text = model.staleNote();
				if (!text.startsWith('画像を変えました') && tool.noRejudge) return text;
				if (!text.startsWith('画像を変えました')) return imp.readIndexes().every((k) => ctx.bridge.get('personLines')[k]) ? '' : text;
				if (!setHasImages(view)) return '';   // 画像が1枚も無いときは、読み直しを案内しない
				const read = ctx.bridge.get('lastOcrRun'), persons = ctx.bridge.get('persons');
				const changed = setRead(view) && [0, 1, 2].some((r) => {
					const now = persons[view * 3 + r].files, was = (read && read.files[view * 3 + r]) || [];
					return now.length !== was.length || now.some((f, i) => f !== was[i]);
				});
				return changed ? text : '';
			}

			function drawWarn() {
				const list = [];
				if (what === 'list') {
					const err = imp.errorText(), quality = imp.qualityText();
					if (err) list.push(err);
					if (quality) list.push(quality);
					imp.stitches().filter((x) => x.error).forEach((x) => list.push(x.error));
					const s = staleHere() || (!tool.noRejudge && readKey && readKey !== model.targetKey() && imp.hasResult() && !imp.readIndexes().every((k) => ctx.bridge.get('personLines')[k]) ? '対象スキルを変えました。もう一度OCRをすると反映されます。' : '');
					if (s) list.push(s);
					const p = stitchOf(view);
					if (p) p.warnings.forEach((w) => list.push(w));
				}
				kit.keyed(warnList, JSON.stringify(list), () => list.forEach((t) => warnList.append(h('div', { class: 'wn', role: 'alert' }, t))));
				sent.hidden = what !== 'list' || !(oldSent && oldSent.querySelector('.dads-band, .dads-fail'));
				warn.hidden = !list.length && sent.hidden;
			}

			function show(el) {
				[pLive, pCenter, pDone, pIdle, solo.panel].forEach((x) => { x.hidden = x !== el; });
			}
			function drawStage() {
				const b = imp.busy();
				/* 取り込みの映像と進み具合は、今の画面の部品を借りる（出し入れは今の画面がする） */
				const inVideo = what === 'list' && (b.video || capturing() || !!document.querySelector('#video-error:not(.hidden)'));
				listVideo(inVideo);
				drop.hidden = !isOpen();
				if (!drop.hidden) targetView();
				if (what !== 'list') {
					show(solo.panel);
					solo.sync(what, lowSection);
					const pic = wrapPic();
					if (pic) pic.style.setProperty('--pc-pic-h', Math.max(220, roomH() - 16 - (solo.stars.hidden ? 0 : starsPeek(solo.stars))) + 'px');
					solo.stars.style.minHeight = solo.stars.hidden ? '' : roomH() + 'px';
					return;
				}
				solo.sync('list');
				if (inVideo) {
					show(pLive);
					/* 取り直しで捨てられる古い結合画像は、ここで外す（後で読みに行くとエラーになる） */
					pPic.textContent = '';
					pPic.umaKey = null;
					kit.keyed(liveText, JSON.stringify([lastCapture.set, capturing(), wireOptions()]), () => liveText.append(
						h('b', {}, imp.setLabel(lastCapture.set) + (capturing() ? 'を撮影中' : 'を取り込み中')),
						h('ul', {}, howto_.lines('list', true).map((t) => h('li', {}, t))), wireNode()));
					return;
				}
				const done = setRead(view) || !!picOf(view);
				if (reading()) {
					show(pCenter);
					const pct = queue.running() && !b.video ? b.pct : 0;
					kit.keyed(pCenter, JSON.stringify([view, queue.running(), queue.paused(), wireOptions()]), () => pCenter.append(
						h('b', {}, imp.setLabel(view) + (queue.paused() ? 'の読み取りは一時停止中' : queue.running() ? 'を読み取り中' : 'は順番待ち')),
						h('span', { class: 'pct' }), h('div', { class: 'm', role: 'progressbar' }, h('u', {})),
						kit.button('やめる', 'u-btn', () => queue.stop(), { 'data-run': 'stop' }), wireNode()));
					pCenter.querySelector('.pct').textContent = pct + '%';
					pCenter.querySelector('u').style.width = pct + '%';
					return;
				}
				if (!done) {
					if (setHasImages(view) && begun()) {
						show(pCenter);
						kit.keyed(pCenter, JSON.stringify(['ready', view, wireOptions()]), () => pCenter.append(h('b', {}, imp.setLabel(view) + '：まだ読んでいません'), wireNode()));
						return;
					}
					show(pIdle);
					kit.keyed(pIdle, JSON.stringify([stillOpen, wireOptions(), imp.canCapture()]), () => pIdle.append(h('div', { class: 'xlow' }, lowSection())));
					return;
				}
				show(pDone);
				const pic = picOf(view), zero = setRead(view);
				/* OCR だけで読んだセットは、ここから結合画像を作れる */
				const canMake = !pic && zero && setHasImages(view) && !queue.holds(view);
				kit.keyed(pPic, JSON.stringify([view, pic && pic.src, canMake, b.busy]), () => {
					if (canMake) pPic.append(kit.button('結合画像を作る', 'u-btn p lg xmake', () => { imp.run(true); }, { disabled: b.busy }));
					if (!pic) return;
					const img = h('img', { alt: '結合画像（' + imp.setLabel(view) + '）', src: pic.src, onload: fitPic });
					pPic.append(img);
				});
				pPic.hidden = !pic && !canMake;
				const more = queue.ocr() && queue.holds(view);
				pProg.hidden = !more;
				if (more) {
					const pct = queue.running() && !queue.waiting() && !b.video ? b.pct : 0;
					pProg.querySelector('.what').textContent = queue.paused() ? '読み取りは一時停止中' : queue.running() ? imp.setLabel(view) + 'を読み取り中' : imp.setLabel(view) + 'は順番待ち';
					pProg.querySelector('.pct').textContent = pct + '%';
					pProg.querySelector('u').style.width = pct + '%';
				}
				pStars.hidden = !zero || more;
				if (zero && !more) table();
				fitPic();
			}
			/** 欄を閉じているときの高さ。対象スキルの欄を開いても、画像の大きさは変えない */
			const roomH = () => stage.clientHeight + drop.offsetHeight;
			const wrapPic = () => document.getElementById(what === 'result' ? 'skillres-wrap' : 'fsel-wrap');
			/** 下の★の表を、見出しから何行目まで見せるか（px）。行が少なければある所まで */
			const PEEK_ROWS = 5;
			function starsPeek(at) {
				const rows = at.querySelectorAll('.board .col:first-child .row');
				const el = rows[Math.min(PEEK_ROWS, rows.length) - 1] || at.querySelector('.view-bar');
				if (!el || !at.offsetHeight) return 36;
				const box = at.getBoundingClientRect();
				return Math.ceil((el.getBoundingClientRect().bottom - box.top) * at.offsetHeight / box.height);
			}
			/** 結合画像は、幅いっぱいと、下の★の表が見える高さの小さい方 */
			function fitPic() {
				const img = pPic.querySelector('img');
				if (!img || !img.naturalWidth || pDone.hidden) return;
				const peek = !pProg.hidden ? pProg.offsetHeight + 10 : pStars.hidden ? 0 : starsPeek(pStars);
				const w = Math.min(stage.clientWidth - 28, Math.max(220, roomH() - 16 - peek) * img.naturalWidth / img.naturalHeight);
				img.style.width = Math.max(120, Math.floor(w)) + 'px';
				pStars.style.minHeight = pStars.hidden ? '' : roomH() + 'px';
			}

			/* ---- 上の見出し ---- */
			function drawTabs() {
				const done = what === 'list' ? setRead(view) || !!picOf(view) : solo.made(what);
				const stars = what === 'list' ? setRead(view) : what === 'select' && solo.hasStars();
				const items = [], open = isOpen();
				items.push(['pic', '結合画像', !done && !begun()]);
				if (what !== 'result' && !(what === 'select' && model.plainSelect)) items.push(['star', '★の数', !stars]);
				const now = tool.now ? tool.now() : { default: '既定', expanded: '広げる', curated: '絞る', efficiency: '効率' }[model.scope()] + ' ' + model.summary().skills + '種' + (model.factors().some((f) => f.on) ? '＋因子' : '');
				kit.keyed(tabs, JSON.stringify([what, tab, done, stars, open, now, begun()]), () => {
					if (what !== 'result') {
						const b = kit.button('', 'xtab xsel' + (open ? ' on' : ''), () => { openSel = !isOpen(); render(); }, { 'data-tab': 'skill', 'aria-expanded': String(open) });
						b.append(h('span', {}, '対象スキル'), h('b', {}, now), h('i', { 'aria-hidden': 'true' }, open ? '▴' : '▾'));
						tabs.append(b);
					}
					items.forEach((t) => tabs.append(kit.button(t[1], 'xtab' + (tab === t[0] && !open && !t[2] ? ' on' : ''), () => {
						tab = t[0];
						jump = t[0];
						openSel = null;
						render();
					}, { disabled: t[2], 'data-tab': t[0], 'aria-pressed': String(tab === t[0] && !open) })));
				});
			}
			/* 送った位置に合わせて、上の見出しを点ける */
			let into = 0;   // ★の数の表の上の端から、何px送った所を見ているか
			const starsNow = () => {
				if (what === 'list' ? pStars.hidden || pPic.hidden || pDone.hidden : solo.panel.hidden) return null;
				const at = what === 'list' ? pStars : solo.stars;
				return at.hidden ? null : at;
			};
			/* 窓の大きさが変わると画の高さが変わり、同じ送りの量では表が上の帯の下に隠れる。
			 * 大きさが変わる途中の送りは、見る所として控えない */
			const shape = (at) => [stage.clientWidth, stage.clientHeight, at.offsetTop].join();
			let seen = '';
			function keepStars() {
				const at = tab === 'star' ? starsNow() : null;
				if (!at || !at.offsetTop) return;
				seen = shape(at);
				stage.scrollTop = at.offsetTop + Math.max(0, into);
			}
			stage.addEventListener('scroll', () => {
				const at = starsNow();
				if (!at) return;
				if (shape(at) !== seen) { seen = shape(at); return; }
				into = stage.scrollTop - at.offsetTop;
				const next = at.offsetTop && stage.scrollTop > at.offsetTop - stage.clientHeight * 0.45 ? 'star' : 'pic';
				if (next !== tab) { tab = next; drawTabs(); }
			});

			/* ---- 仕上がりの形の小さな図（できた後は、設定に触れている間と「画像を更新」を押すまで） ---- */
			function drawWf() {
				const dirty = what === 'list' && !rejudging && imp.stitches().some((x) => x.src) && imp.stitchState() === 'ready';
				const showIt = what === 'list' && setRead(view) && !capturing() && (overConf || dirty);
				wfPop.hidden = !showIt;
				if (showIt) {
					kit.keyed(wfPop, JSON.stringify([wireOptions(), dirty]), () => wfPop.append.apply(wfPop, [h('b', {}, '仕上がりの形'), wireNode(), dirty ? h('span', {}, '「画像を更新」でこの形に') : null].filter(Boolean)));
				}
				if (tool.wirePlace && what === 'list') { tool.wirePlace(main); tool.wireHot(hot); } else UmaPc.imp.wireHot(main, hot);
			}
			['mouseover', 'focusin'].forEach((n) => conf.addEventListener(n, (e) => {
				const el = e.target.closest('[data-k]');
				overConf = true;
				hot = el ? el.dataset.k : '';
				drawWf();
			}));
			conf.addEventListener('mouseleave', () => { overConf = false; hot = ''; drawWf(); });
			conf.addEventListener('focusout', (e) => { if (!conf.contains(e.relatedTarget)) { overConf = false; hot = ''; drawWf(); } });

			render = function () {
				if (UmaPc.form() !== shell.form) { if (tool.draw) tool.draw(null); return; }
				if (what === 'result' && tab !== 'pic') tab = 'pic';
				drawTabs();
				drawTopButtons();
				drawInputs();
				drawStrip();
				drawWarn();
				drawStage();
				drawOutputs();
				drawConf();
				drawWf();
				syncTarget();
				ops.classList.remove('tight');
				if (ops.scrollHeight > ops.clientHeight + 1) ops.classList.add('tight');
				if (jump) {
					into = 0;
					const el = jump === 'star' ? (what === 'list' ? pStars : solo.stars) : null;
					stage.scrollTo({ top: el && el.offsetTop ? el.offsetTop : 0 });
					if (el) seen = shape(el);
					jump = '';
				}
				if (tool.draw) tool.draw({ still: stillOpen });
			};
			/* 左の縦の列の「静止画」「動画」から開いたとき */
			show_ = (id) => { if (!capturing() && !imp.busy().video) { stillOpen = id === 'still'; render(); } };
			if (ctx.arg) stillOpen = ctx.arg === 'still';

			/* 順番待ちを読み終わったら結果の画面へ。大きく開く小窓は出さず、画面の中に結合画像を出す */
			queue.onDone(() => {
				readKey = model.targetKey();
				stillOpen = false;   // 読み終わったら、静止画の枠は畳んで結果の操作を見せる
				if (what === 'list' && !imp.busy().video && (imp.hasResult() || imp.stitches().some((x) => x.src))) {
					if (!(setRead(view) && !registered(view))) view = setRead(view) ? 1 - view : view;
					if (!setRead(view) && !picOf(view)) view = 1 - view;
					tab = 'pic';
					jump = 'pic';
					openSel = null;
					nextTarget();
				}
				render();
			});
			queue.onChange(() => render());
			imp.onChange(render);
			if (UmaPc.imp.watchShare) UmaPc.imp.watchShare(() => render());
			let resizeTimer = 0;
			/* 窓の大きさが変わった同じ描画の回に、画像を合わせ直す（後の描き直しを待つと、1回ずれて見える） */
			new ResizeObserver(() => { fitPic(); keepStars(); }).observe(stage);
			window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { render(); keepStars(); }, 150); });
			/* 開き直したとき、結果が残っていれば結果の画面から */
			if (imp.hasResult() || imp.stitches().some((x) => x.src)) { view = setRead(0) || picOf(0) ? 0 : 1; tab = 'pic'; readKey = model.targetKey(); }
			nextTarget();
			render();
		},
		refresh(reason, arg) { if (reason === 'show' && arg && show_) show_(arg); else if (render) render(); }
	});
	if (UmaPc.page === 'exam') exam.define('exam', { need: ['js/pc/exam/names.js', 'js/pc/exam/eff.js', 'js/pc/exam/model.js'] });
})();
