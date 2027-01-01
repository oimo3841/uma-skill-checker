/* js/pc/exam/solo.js — UmaExam の「本育成結果」「因子選択」。
 * 画像と結合画像は今の部品（js/skill-result.js・js/factor-select-panel.js）が持つ。この画面は、その欄のボタンを押し、
 * 進み具合・取り込みの映像・失敗・できた結合画像は欄を借りて見せる（文も動きも今のまま）。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const exam = UmaPc.exam = UmaPc.exam || {};

	const KINDS = {
		result: { wrap: 'skillres-wrap', p: 'sr', api: () => window.UmaSkillResult },
		select: { wrap: 'fsel-wrap', p: 'fs', api: () => window.UmaFactorSelectPanel }
	};

	/** parts = { slots, frame, out, side, foot }（置き場の要素）。update(what, video) を返す。what が 'list' のときは全部しまう */
	exam.solo = function (parts, imp, shell) {
		const kit = UmaPc.imp.view, h = kit.h;
		const lender = kit.lender(shell);
		let what = 'result', video = false, pickCols = false;
		const wrap = () => document.getElementById(KINDS[what].wrap);
		const q = (sel) => wrap().querySelector(sel);
		const qa = (sel) => Array.from(wrap().querySelectorAll(sel));
		const click = (sel) => { const el = q(sel); if (el) el.click(); setTimeout(imp.changed, 0); };
		const busy = () => { const a = KINDS[what].api(); return !!(a && a.busy()); };
		const act = (name) => '[data-' + KINDS[what].p + '-act="' + name + '"]';

		const slotBox = h('div', { class: 'solos' });
		const screen = h('div', { class: 'vframe' }), box = h('div', { class: 'screen' }), opts = h('div', { class: 'r' }), schematic = h('div', { class: 'out2' }), lent = h('div', { class: 'lent panel' });
		const run = h('div', { class: 'run' }), conf = h('section', {});
		parts.slots.append(slotBox);
		screen.append(box, opts);
		parts.frame.append(screen);
		const toggles = kit.videoToggles(opts, imp);
		parts.out.append(schematic, lent);
		parts.side.append(conf);
		(parts.foot || parts.side).append(run);

		/* 枠に画像を落とす・押して選ぶ */
		const pick = () => { const input = q(what === 'result' ? '[data-sr-input]' : '[data-fs-images]'); if (input && !busy()) input.click(); };
		const drop = (e) => {
			e.preventDefault(); e.stopPropagation();
			const list = Array.from(e.dataTransfer.files).filter((f) => /^image\//.test(f.type));
			const a = KINDS[what].api();
			if (a && list.length && !busy()) { a.addFiles ? a.addFiles(list) : a.addImages(list); imp.changed(); }
		};
		slotBox.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
		slotBox.addEventListener('drop', drop);

		function slots() {
			const imgs = qa('.sr-thumbs img').map((i) => i.getAttribute('src') || '');
			const tile = !!q('.sr-thumbs .video-tile'), off = busy();
			kit.keyed(slotBox, JSON.stringify([what, video, imgs, tile, off]), () => {
				if (video && !imgs.length) { slotBox.append(h('span', { class: 'sub' }, '動画1本から、1枚にまとめます。')); return; }
				const n = tile ? 1 : Math.max(6, imgs.length + 1);
				for (let i = 0; i < n; i++) {
					const has = i < imgs.length;
					slotBox.append(h('div', { class: 'slot' + (has ? ' has' : '') + (!has && i === imgs.length ? ' next' : ''), 'data-solo': i, onclick: (e) => {
						if (e.target.closest('.x2')) return;
						if (tile) click('.video-tile'); else pick();
					} },
					h('div', { class: 'sh' }, h('b', {}, tile ? '動画の画像' : (i + 1) + '枚目'),
						has && !tile ? kit.button('×', 'x2', (e) => { e.stopPropagation(); click('[data-' + KINDS[what].p + '-remove="' + i + '"]'); }, { 'aria-label': (i + 1) + '枚目を外す', disabled: off }) : null),
					has ? h('div', { class: 'thumbs' }, imgs[i] ? h('img', { src: imgs[i], alt: '' }) : null)
						: i === imgs.length ? kit.button('＋ 画像を選ぶ', 'add', null, { disabled: off }) : null));
				}
			});
		}

		function videoScreen(live) {
			const off = busy(), can = imp.canCapture();
			screen.hidden = !video || live;
			kit.keyed(box, JSON.stringify([what, off, can]), () => box.append(
				h('b', {}, 'ウィンドウの映像がここに映ります'),
				h('div', { class: 'r' }, kit.button('動画を選ぶ', 'u-btn', () => click(act('video')), { disabled: off, 'data-solo-video': true }),
					can ? kit.button('ウィンドウから取り込む', 'u-btn', () => click(act('capture')), { disabled: off, 'data-solo-capture': true }) : null)));
			/* 今の画面でこの2つがあるのは本育成結果だけ */
			opts.hidden = what !== 'result';
			if (what === 'result') toggles();
		}

		/* 出来上がる形の図（結合画像ができるまで） */
		function shape() {
			const bars = (n, on) => h('p', { class: 'obars' + (on ? ' on' : '') }, Array.from({ length: n }, () => h('i', {})));
			const has = qa('.sr-thumbs img').length > 0;
			const two = !!q('[data-sr-cols="2"][aria-pressed="true"]');
			const count = !!(q('[data-sr-opt="count"]') || {}).checked, marker = !!(q('[data-fs-marker]') || {}).checked;
			kit.keyed(schematic, JSON.stringify([what, has, two, count, marker]), () => {
				schematic.append(h('b', {}, '結合画像はここに出ます'), h('div', { class: 'oimgs' }, what === 'result'
					? h('div', { class: 'oimg' }, count ? h('s', {}, 'スキルの数') : null, h('div', { class: 'ocols' }, (two ? [0, 1] : [0]).map(() => h('div', {}, h('div', { class: 'oone' }, bars(16, has))))))
					: h('div', { class: 'oimg wide' }, h('div', { class: 'ocols' }, [1, 2, 3].map((i) => h('div', {}, h('b', {}, '選択肢' + i), marker ? h('u', {}, '分類マーカー') : null, h('div', { class: 'oone' }, bars(14, has))))))));
			});
		}

		/* 結合画像の設定。値は今の欄のものを読み、押すと今の欄の同じ物を押す */
		function settings() {
			const off = busy();
			if (what === 'result') {
				const two = !!q('[data-sr-cols="2"][aria-pressed="true"]'), count = q('[data-sr-opt="count"]');
				kit.keyed(conf, JSON.stringify([what, two, count && count.checked, !!count, off]), () => conf.append(h('h3', {}, '結合画像の設定'), h('div', { class: 'opts2' },
					h('div', { class: 'lr' }, h('span', {}, '形'), kit.seg([[1, '1列'], [2, '2列']], two ? 2 : 1, (n) => click('[data-sr-cols="' + n + '"]'), 'wide')),
					kit.check(h('span', {}, 'スキルの数 ', h('small', {}, '色で数えた目安です')), count && count.checked, () => click('[data-sr-opt="count"]'), { disabled: !count || count.disabled || off }))));
				return;
			}
			const cols = qa('[data-fs-col]').map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed') === 'true']);
			const marker = q('[data-fs-marker]');
			if (cols.some((c) => !c[1])) pickCols = true;
			kit.keyed(conf, JSON.stringify([what, cols, pickCols, marker && marker.checked, !!marker, off]), () => conf.append(h('h3', {}, '結合画像の設定'), h('div', { class: 'opts2' },
				h('div', { class: 'lr' }, h('span', {}, '並べる列'), kit.seg([[false, 'すべて'], [true, '選ぶ']], pickCols, (v) => {
					pickCols = v;
					if (!v) cols.forEach((c, i) => { if (!c[1]) click('[data-fs-col="' + i + '"]'); });
					imp.changed();
				}, 'wide')),
				pickCols && cols.length > 1 ? h('div', { class: 'fcols' }, cols.map((c, i) => kit.button(c[0], 'u-btn s', () => click('[data-fs-col="' + i + '"]'), { 'aria-pressed': String(c[1]), disabled: off }))) : null,
				marker ? kit.check('分類マーカー', marker.checked, () => click('[data-fs-marker]'), { disabled: off }) : null)));
		}

		function actions() {
			const build = what === 'result' ? q(act('build')) : null;
			const clear = qa('.sr-thumbs img').length || q('.sr-result img, .sr-result canvas') ? q(act('clear')) : null;
			run.hidden = !build && !clear;
			kit.keyed(run, JSON.stringify([what, build && [build.textContent, build.disabled], clear && [clear.textContent, clear.disabled]]), () => {
				if (build) run.append(kit.button(build.textContent === 'まとめる' || !build.textContent ? '1枚にまとめる' : build.textContent, 'go' + (build.disabled ? '' : ' on'), () => click(act('build')), { disabled: build.disabled, 'data-run': 'solo' }));
				if (clear) run.append(kit.button(clear.textContent, 'u-btn', () => click(act('clear')), { disabled: clear.disabled, 'data-solo-clear': true }));
			});
		}

		return function update(nextWhat, nextVideo) {
			const on = nextWhat !== 'list';
			slotBox.hidden = conf.hidden = !on;
			if (!on) { lender.sync([]); screen.hidden = schematic.hidden = lent.hidden = run.hidden = true; return; }
			if (what !== nextWhat) pickCols = false;
			what = nextWhat; video = nextVideo;
			const api = KINDS[what].api(), el = wrap();
			if (!api || !el) return;
			// 今の画面の同じタブを開いた状態にすると、欄が中身を作って見えるようになる
			if (el.hidden) imp.openTab(what);
			imp.keepCaptureInBox();
			slots();
			const stage = el.querySelector('.sr-video-stage'), working = !!(stage && stage.childElementCount);
			const made = !!el.querySelector('.sr-result img, .sr-result canvas, .sr-fail');
			videoScreen(working);
			lent.hidden = false;
			lender.sync([{ el: el, place: lent, kind: 'panel' }]);
			schematic.hidden = made || working;
			if (!schematic.hidden) shape();
			settings();
			actions();
		};
	};
})();
