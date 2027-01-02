/* js/pc/umastar/names.js — 照合結果・結合画像の設定・Deck への登録で使う、今のページの名前の表（形は js/pc/README.md の 7） */
(function () {
	'use strict';
	window.UmaPc.definePage('special', {
		starsFor: function () { return starsFor; },
		resultSkillList: function () { return resultSkillList; },
		deckSkillIdByName: function () { return deckSkillIdByName; },
		skillFilterKey: function () { return skillFilterKey; },
		factorMarkByNorm: function () { return factorMarkByNorm; },
		normalizeText: function () { return normalizeText; },
		pickSkillsetScreenshots: function () { return pickSkillsetScreenshots; },
		copyToClipboard: function () { return copyToClipboard; },
		runImageStitching: function () { return runImageStitching; },
		captureRun: function () { return captureRun; },
		lastOcrRun: function () { return lastOcrRun; },
		videoShown: function () { return videoShown; },
		stitchImagesOnly: function () { return stitchImagesOnly; },
		resetPersonSet: function () { return resetPersonSet; },
		personLines: function () { return personLines; },
		ocrSkillsKey: function () { return ocrSkillsKey; },
		captureStitchSnapshot: function () { return captureStitchSnapshot; },
		STITCH_CHECK_KEYS: function () { return STITCH_CHECK_KEYS; },
		STITCH_PART_LABELS: function () { return STITCH_PART_LABELS; },
		stitchPartsShown: function () { return stitchPartsShown; },
		setStitchPart: function () { return setStitchPart; },
		noPlanMode: function () { return noPlanMode; },
		noTierTargets: function () { return Object.keys(deckTierByName).length === 0; },
		deckAlphaUnsentSets: function () { return deckAlphaUnsentSets; },
		sendSetToDeckAlpha: function () { return sendSetToDeckAlpha; }
	});
})();
