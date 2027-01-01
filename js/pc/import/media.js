/* js/pc/import/media.js — 動画・PC の画面の取り込みの、画面の部品。UmaExam の画面が使う。
 * 進み具合・取り込みの映像・失敗・結合画像は、今の画面の部品を借りて見せる（文も動きも今のまま）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const imp = UmaPc.imp = UmaPc.imp || {};
	const view = imp.view;
	const h = view.h;
	// 全画面の拡大（js/stitch-fit.js）は body の直下に出るので、枠の上に見せる
	UmaPc.pageLayer('.stitch-zoom');

	/* 借りた部品は、囲いの外のページの CSS が効いたまま。ここでは、新しい画面が自分で出す所を隠すだけ */
	const LENT_CSS = [
		'html[data-ui="pc"]{scrollbar-gutter:auto!important}',   // 今の画面の結合画像の部品が付ける送りの棒の場所取りで、右端に帯が出る
		'[data-pc-lent][slot]{display:block!important;margin:0!important;min-width:0}',
		'[data-pc-lent][slot][hidden]{display:none!important}',
		'#stitch-name-wrap[data-pc-lent][slot]{padding:0!important;margin:8px 0!important}',
		// 番号の説明は、UmaExam の新しい画面では「?」の小窓に入れる
		'[data-pc-lent][slot].pc-noexp p>span+span{display:none!important}',
		'#new-devlog-slot[data-pc-lent][slot] .max-h-80{max-height:40vh}',
		'[data-pc-lent="set"][slot] .upload-set-panel{background:none!important;border:0!important;padding:0!important;margin:0!important;box-shadow:none!important}',
		'[data-pc-lent="set"][slot] .upload-set-panel>:not(.video-cap-stage):not(.video-result){display:none!important}',
		'[data-pc-lent="set"][slot] .video-result{margin:0 0 8px}',
		// 操作を右の欄に出しているときは、借りた部品の中の同じ操作を隠す（知らせの文は残す）
		'[data-pc-lent="set"][slot].pc-acts-out :is(.video-result-head,[data-stitch-block]>.flex.flex-wrap,.video-showcols){display:none!important}',
		'[data-pc-lent="set"][slot] [data-stitch-block]{background:none!important;border-color:transparent!important}',
		'[data-pc-lent="set"][slot] .video-result img,[data-pc-lent="panel"][slot] .sr-result img{width:auto!important;max-width:100%;max-height:52vh;margin:0 auto}',
		'[data-pc-lent="panel"][slot] .sr-panel{background:none!important;border:0!important;padding:0!important;box-shadow:none!important}',
		// 新しい UmaExam の画面：色を変える・ダウンロードは左の列に出し、結合画像は右の画面の高さに合わせる
		'[data-pc-lent="panel"][slot].pc-acts-out .sr-result-head{display:none!important}',
		'[data-pc-lent="panel"][slot].pc-acts-out .sr-result img{max-height:var(--pc-pic-h,52vh)!important}',
		'[data-pc-lent="panel"][slot].pc-no-pic .fs-box{display:none!important}',
		'[data-pc-lent="panel"][slot] :is(.sr-head,.sr-video-row,.sr-pick-row,.sr-thumbs,.sr-show,.sr-lead,.sr-build,.video-howto-box,.shot-guide){display:none!important}'
	].join('\n');
	function addLentCss() {
		if (document.getElementById('pc-lent-style')) return;
		const s = document.createElement('style');
		s.id = 'pc-lent-style';
		s.textContent = LENT_CSS;
		document.head.appendChild(s);
	}

	/** 今の画面の部品の貸し借り。sync に「今見せたい部品」を毎回まとめて渡す。渡さなかった物と、今の部品が作り直した物は返す */
	view.lender = function (shell, onBack) {
		const loans = new Map();   // 要素 → { place, back }
		function release(el, loan) {
			const gone = !el.isConnected;
			loan.back();
			if (gone) el.remove();   // 今の部品が消した物は、もとの場所へ戻さない
			else { el.removeAttribute('data-pc-lent'); if (onBack) onBack(el); }
			loans.delete(el);
		}
		return {
			/** list: [{ el, place, kind }]。kind は 'set'（セットの欄）・'panel'（本育成結果・因子選択の欄）・'box' */
			sync: function (list) {
				addLentCss();
				const want = new Map(list.filter((x) => x.el).map((x) => [x.el, x]));
				loans.forEach((loan, el) => {
					const x = want.get(el);
					const moved = !el.isConnected || (el.parentNode !== shell.root.host && el.parentNode && UmaPc.form() === 'pc');
					if (!x || x.place !== loan.place || moved) release(el, loan);
				});
				want.forEach((x, el) => {
					if (!loans.has(el)) {
						el.setAttribute('data-pc-lent', x.kind || 'box');
						loans.set(el, { place: x.place, back: shell.borrow(el, x.place) });
					}
				});
			}
		};
	};

	/** 今の画面の欄を1つ借りて置く。node を好きな所に入れて sync(true)、返すときは sync(false) */
	view.lentBox = function (shell, id) {
		const node = h('div', { class: 'lent-' + id });
		const lender = view.lender(shell);
		return { node: node, sync: (on) => lender.sync(on === false ? [] : [{ el: document.getElementById(id), place: node }]) };
	};
	/** 保存するときの名前（欄の文も覚え方も今の画面のまま） */
	view.saveName = (shell) => view.lentBox(shell, 'stitch-name-wrap');
	/** 開発用ログ・切り出し画像のプレビュー・「ログをコピー」。「高度な解析オプション」の中に置く */
	view.devOutput = (shell) => view.lentBox(shell, 'new-devlog-slot');

	/** 「エフェクトを消す」「カーソルを消す」を root に出す。返り値は描き直す関数。今の画面のボタンを押すので、片方を選ぶともう片方が外れる動きも同じ */
	view.videoToggles = function (root, model) {
		return function () {
			const list = [['エフェクトを消す', window.UmaEffectMode && window.UmaEffectMode.offered() ? window.UmaEffectMode.on() : null, '.effect-mode-btn'],
				['カーソルを消す', model.canCapture() && window.UmaPcCapture ? window.UmaPcCapture.cursorMode.on() : null, '.cursor-mode-btn']].filter((x) => x[1] !== null);
			const busy = model.busy().busy;
			view.keyed(root, JSON.stringify([list.map((x) => x[1]), busy]), () => {
				list.forEach((x) => root.append(view.check(x[0], x[1], () => { const b = document.querySelector(x[2]); if (b) b.click(); setTimeout(model.changed, 0); }, { disabled: busy })));
			});
		};
	};

	/** 因子一覧の動画の枠。押す前は映像が映る場所の説明、取り込みが始まると今の画面の進み具合・映像・結合画像を出す */
	view.listVideo = function (root, model, shell, o) {
		const lender = view.lender(shell, (el) => {
			// 返した欄は、今の画面で選んでいるセットだけを見せる状態に戻す
			if (el.id.indexOf('personset-') === 0) model.openTab('list');
		});
		const idle = h('div', { class: 'screen' }, h('b', {}, 'ウィンドウの映像がここに映ります'));
		const boxes = h('div', { class: 'lent' });
		const sets = [0, 1].map(() => h('div', { class: 'lent' }));
		const opts = h('div', { class: 'r' });
		const frame = h('div', { class: 'vframe' }, idle, boxes, sets[0], sets[1], opts);
		root.append(frame);

		/* o.actions … できた画像への操作を別の欄に出す画面（UmaExam）。借りた部品の中の同じ操作は隠し、「エフェクトを消す」などもそちらへ置く */
		const out = !!(o && o.actions);
		const toggles = view.videoToggles(out ? o.toggles : opts, model);

		let unhid = false;   // 今の画面で隠しているセットの欄を、見えるようにしたか
		/** 出している物があるか（あれば、見本の「ここに出ます」の図を引っ込める） */
		return function update(on) {
			if (UmaPc.form() !== shell.form) {
				model.releaseCapture();
				if (unhid) { unhid = false; model.openTab('list'); }   // 今の画面へ戻ったら、選んでいるセットだけを見せる
				return { live: false, result: false };
			}
			frame.hidden = !on;
			if (!on) { lender.sync([]); return { live: false, result: false }; }
			model.keepCaptureInBox();
			const list = model.videoBoxes().map((el) => ({ el: el, place: boxes }));
			let result = false;
			[0, 1].forEach((s) => {
				if (!model.setHasVideoParts(s)) return;
				const w = model.setWrap(s);
				if (w.hidden) { w.hidden = false; w.classList.remove('hidden'); unhid = true; }
				if (w.querySelector('.video-result')) result = true;
				w.classList.toggle('pc-acts-out', out);
				list.push({ el: w, place: sets[s], kind: 'set' });
			});
			lender.sync(list);
			const live = list.length > 0;
			idle.hidden = live;
			frame.classList.toggle('wide', live);
			toggles();
			return { live: live, result: result };
		};
	};
})();
