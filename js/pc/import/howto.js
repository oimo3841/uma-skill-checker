/* js/pc/import/howto.js — 取り込みの「撮り方」の文と、撮る画面の絵。UmaStar と UmaExam の画面が使う。
 * 文は今の画面の「撮り方」と同じ言い方（js/factor-select-panel.js・js/skill-result.js・js/ocr-page-shared.js）。
 */
(function () {
	'use strict';
	const imp = window.UmaPc.imp = window.UmaPc.imp || {};

	const CAPTURE_TEXT = {
		list: 'ゲームの因子の画面を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、親から祖2 までスクロールして、止めてください。映像はこの PC の中だけで使います。',
		result: 'ゲームのスキル画面を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、一番下までスクロールして、止めてください。映像はこの PC の中だけで使います。',
		select: 'ゲームの「因子選択」を開いてから押します。ウィンドウの一覧でウマ娘の画面を選び、選択肢ごとに一番下までスクロールして、止めてください。映像はこの PC の中だけで使います。'
	};
	function lines(what, video) {
		if (video) return what === 'list'
			? ['・親から祖2の一番下までゆっくりスクロール。', '・スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにする。', '・「因子一覧」も使えます。6人分は1人目→2人目の順にスクロール。', '・速すぎると、つなげられない所が出ます。', '・取り込みは3分で止まります。']
			: (what === 'result' ? ['・スキルの一覧の一番下までゆっくりスクロール。', '・スクロールの一時停止の前後で、スキルの行が1〜2行重なるようにする。'] : ['「因子選択」の動画から、選択肢を横に並べた1枚の画像を作ります。', '・選択肢ごとに、一番下までゆっくりスクロール。', '・左右の矢印で、すべての選択肢を映す。']).concat('・速すぎると、つなげられない所が出ます。', '・取り込みは3分で止まります。');
		if (what === 'list') return ['・スキルの行が1〜2行重なるように、上から下まで撮る。', '・画像は枠へドラッグしても入ります。', '・重なりが無いと、継ぎ目がずれることがあります。', '・親Aセット・親Bセットそれぞれで1枚にまとまります。'];
		const first = what === 'result' ? '本育成のスキル画面のスクショを、上から順に選んでください。1枚の画像にまとめます（OCR はしません）。' : '「因子選択」の画像から、選択肢ごとに1列にまとめた1枚の画像を作ります。選択肢が1つだけでも作れます。';
		const shoot = what === 'select' ? ['・上下の因子が少し重なるように、一番下まで分けて撮る。', '・画面の全体を撮る（「因子選択」の下の点と、右のスクロールバーを切らない）。'] : [];
		return [first].concat(shoot, '・重なりが無いと、継ぎ目がずれることがあります。');
	}
	/* 因子一覧の絵。色は画面の CSS が付ける。中身は決まった文字だけ */
	function listPic() {
		const rect = (cls, x, y, w, h2, rx) => '<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h2 + '" rx="' + rx + '"/>';
		const dot = (cls, cx, cy, r) => '<circle class="' + cls + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>';
		let body = rect('bg', 0, 0, 860, 890, 26) + '<path class="bar" d="M0 78V26Q0 0 26 0H834Q860 0 860 26V78Z"/>' + dot('face', 110, 170, 64) + rect('ln', 200, 140, 420, 34, 8) + rect('ln', 200, 190, 260, 30, 8);
		for (let i = 0; i < 12; i++) {
			const x = i % 2 ? 436 : 26, y = 270 + (i >> 1) * 100;
			body += rect(['blue', 'pink', 'bar'][i] || 'gray', x, y, 394, 72, 12);
			for (let n = 0; n < 3; n++) body += dot(n <= i % 3 ? 'star' : 'empty', x + 250 + n * 30, y + 36, 11);
		}
		return '<svg class="shot" data-chart viewBox="0 0 860 890" role="img" aria-label="撮る画面：因子一覧">' + body + '</svg>';
	}

	/** what は 'list'・'result'・'select'。lines … 文の並び、capture … 「ウィンドウから取り込む」の文、pic … 絵の要素（部品が無いときは null） */
	imp.howto = {
		lines: lines,
		capture: function (what) { return CAPTURE_TEXT[what]; },
		pic: function (what) {
			if (what !== 'list' && !window.UmaShotGuide) return null;
			const box = document.createElement('div');
			box.className = 'hp';
			// 本育成結果・因子選択は、今の画面と同じ絵の部品
			box.innerHTML = what === 'list' ? listPic() : window.UmaShotGuide.svg(what === 'result' ? 'uma' : 'factor', 300, 312);
			return box;
		}
	};
})();
