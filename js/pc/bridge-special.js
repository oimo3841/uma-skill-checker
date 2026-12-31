/* js/pc/bridge-special.js — UmaStar（special.html）とのつなぎ。
 * 保存データを書くのは js/uma-skill-deck-core.js の部品だけ。新しい画面は、部品の ops か UmaSkillDeckCore の関数を呼ぶ。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	UmaPc.definePage('special', {
		NOTICE_KINDS: function () { return NOTICE_KINDS; },
		noticeSeen: function () { return noticeSeen; },
		showUiNoticeKind: function () { return showUiNoticeKind; },
		markUiNoticeSeen: function () { return markUiNoticeSeen; },
		closeUiNotice: function () { return closeUiNotice; },
		deckTemplateManager: function () { return deckTemplateManager; },
		deckRosterPanel: function () { return deckRosterPanel; },
		personAll: function () { return personAll; },
		wakeDeckSend: function () { return wakeDeckSend; },
		readSkillsetScreenshots: function () { return readSkillsetScreenshots; },
		skillsetScreenshotNotes: function () { return skillsetScreenshotNotes; },
		skillsetOcrBusy: function () { return skillsetOcrBusy; },
		SKILLSET_GUIDE_IMAGE: function () { return SKILLSET_GUIDE_IMAGE; },
		parseOcrDictionary: function () { return parseOcrDictionary; },
		ocrErrorDictionary: function () { return ocrErrorDictionary; },
		openStitchColor: function () { return openStitchColor; }
	});
	UmaPc.makeBridge({
		until: function () { return !!deckRosterPanel && document.getElementById('deck-loading-note').classList.contains('hidden'); },
		init: function () {
			const core = window.UmaSkillDeckCore;
			// 部品はページの showToast を設定で受け取っているので、包んだほうを渡し直す
			core.configure({
				toast: window.showToast,
				notice: function (text) { if (!UmaPc.isActive()) return false; UmaPc.shell.toast(text); return true; }
			});
			core.onChanged(function () { UmaPc.shell.refreshAll('changed'); });
			UmaPc.pageLayer('.mc');   // 結合画像に色を付ける画面（js/manual-color.js）
		}
	}, {
		get core() { return window.UmaSkillDeckCore; },
		/** セットと②（因子周回）の部品。操作は sets.ops */
		get sets() { return deckTemplateManager; },
		/** ①（本育成編成）の部品。操作は roster.ops */
		get roster() { return deckRosterPanel; },

		/** スクショで追加。見本の画像と、読み取り */
		screenshots: {
			get guideImage() { return SKILLSET_GUIDE_IMAGE; },
			get busy() { return skillsetOcrBusy; },
			/**
			 * onText … 進み具合の文が変わるたびに呼ぶ。返り値（読んでいる途中・画像が無いときは null）:
			 * { error: 失敗の文（無ければ ''）, rows: core.matchPastedSkillText の rows と同じ形（panelImage＝その行の切り出し・autoAccepted＝はじめから選んでおく行、が付く）,
			 *   white, gold: 読んだ種類の数, summary: 要約の文, notes: [読めなかった画像の知らせ], unreadable: [{ panelImage }] 字を読めなかったスキルパネル }
			 */
			read: async function (files, onText) {
				const got = await readSkillsetScreenshots(files, onText || function () {});
				if (!got) return null;
				const m = got.merged || {}, white = (m.white && m.white.accepted) || 0, gold = (m.gold && m.gold.kinds) || 0;
				return {
					error: got.error || '', rows: m.rows || [], white: white, gold: gold, summary: got.merged ? window.UmaSkillDeckCore.formatRowsSummary({ white: white, gold: gold }) : '',
					notes: got.merged ? skillsetScreenshotNotes(m) : [], unreadable: m.unreadableRows || []
				};
			}
		},

		/** OCR の読み替え辞書（1行に「読み間違い = 正しい名前」）。今の画面の欄に入れて、同じ処理で保存する */
		dictionary: {
			get text() { return document.getElementById('ocr-dict').value; },
			/** 効いている数と、今の画面と同じ知らせの文（warn は、直した方がよい行があるか） */
			get count() { return Object.keys(ocrErrorDictionary).length; },
			get status() { return document.getElementById('dict-status').textContent; },
			get warn() { return document.getElementById('dict-status').classList.contains('text-red-600'); },
			set: function (text) { document.getElementById('ocr-dict').value = text; parseOcrDictionary(); }
		},

		/**
		 * 結合画像に色を付ける画面を、枠の上に開く。setIdx は結合画像のセットの番号（0・1）。開いたら true（準備に数秒かかることがある）。
		 * 色を付けた画像への差し替えは、閉じたときに今の画面の結合画像に対して行われる（画像の要素の src が変わる）
		 */
		openStitchColor: async function (setIdx) {
			const MC = window.UmaManualColor, link = document.querySelector('#stitch-result-content a[data-stitch-dl="' + setIdx + '"]') || document.querySelector('a[data-stitch-dl="' + setIdx + '"]');
			if (!link || MC.isOpen()) return false;
			const root = UmaPc.shell.root, back = root && root.activeElement;
			await openStitchColor(link, document.createElement('button'));
			if (!MC.isOpen()) return false;
			const ob = new MutationObserver(function () {
				if (MC.isOpen()) return;
				ob.disconnect();
				if (back && back.isConnected) back.focus();
			});
			ob.observe(document.body, { childList: true });
			return true;
		}
	});
})();
