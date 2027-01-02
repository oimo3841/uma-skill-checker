/* js/pc/import/names.js — 画像の取り込みから結果までで使う、今のページの名前の表。
 * UmaStar（special.html）と UmaExam（exam.html）の両方にある名前は 'both' の表に、片方にしか無いが取り込みで要る名前は、その下の表に書く。
 */
(function () {
	'use strict';
	window.UmaPc.definePage('both', {
		persons: function () { return persons; },
		PERSON_LABELS: function () { return PERSON_LABELS; },
		PERSON_SETS: function () { return PERSON_SETS; },
		addPersonFiles: function () { return addPersonFiles; },
		removePersonImage: function () { return removePersonImage; },
		runImageStitching: function () { return runImageStitching; },
		clearPersonSet: function () { return clearPersonSet; },
		dropOldStitches: function () { return dropOldStitches; },
		personShownCount: function () { return personShownCount; },
		personResults: function () { return personResults; },
		activePersonIndexes: function () { return activePersonIndexes; },
		landscapeReady: function () { return landscapeReady; },
		processImagesAndStitch: function () { return processImagesAndStitch; },
		processImages: function () { return processImages; },
		busyBtnId: function () { return busyBtnId; },
		stitchInProgress: function () { return stitchInProgress; },
		videoBusy: function () { return videoBusy; },
		uploadMode: function () { return uploadMode; },
		refreshStitchedImages: function () { return refreshStitchedImages; },
		stitchRefreshState: function () { return stitchRefreshState; },
		setStitchCols: function () { return setStitchCols; },
		setStitchPersons: function () { return setStitchPersons; },
		stitchPersonsEffective: function () { return stitchPersonsEffective; },
		stitchPersonsMax: function () { return stitchPersonsMax; },
		setUploadMode: function () { return setUploadMode; },
		selectPersonSet: function () { return selectPersonSet; },
		activePersonSet: function () { return activePersonSet; },
		captureOffered: function () { return captureOffered; },
		openVideoImport: function () { return openVideoImport; },
		startPcCapture: function () { return startPcCapture; }
	});
	// 結合画像の列の数は、ツールで持ち方が違う
	window.UmaPc.definePage('exam', {
		stitchCols: function () { return stitchCols; }
	});
	window.UmaPc.definePage('special', {
		renderStitchPartsPanel: function () { return renderStitchPartsPanel; },
		stitchParts: function () { return stitchParts; }
	});
})();
