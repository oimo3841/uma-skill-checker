/* js/pc/bridge-exam.js — UmaExam（exam.html）とのつなぎ。
 * 対象スキル・効率・数え方の設定は、今のページの関数が保存まで行う。新しい画面はその関数を呼び、localStorage を直接書かない。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	UmaPc.definePage('exam', {
		NOTICE_KINDS: function () { return NOTICE_KINDS; },
		noticeSeen: function () { return noticeSeen; },
		showUiNoticeKind: function () { return showUiNoticeKind; },
		markUiNoticeSeen: function () { return markUiNoticeSeen; },
		closeUiNotice: function () { return closeUiNotice; },
		skillList: function () { return skillList; },
		targetScopeMode: function () { return targetScopeMode; },
		setTargetScopeMode: function () { return setTargetScopeMode; },
		countMode: function () { return countMode; },
		setCountMode: function () { return setCountMode; },
		setScenarioFactorsAll: function () { return setScenarioFactorsAll; },
		setAptitudeGenesAll: function () { return setAptitudeGenesAll; },
		raceFactorsOn: function () { return raceFactorsOn; },
		setRaceFactorsOn: function () { return setRaceFactorsOn; },
		setOtherFactorsOn: function () { return setOtherFactorsOn; },
		effTiers: function () { return effTiers; },
		effBounds: function () { return effBounds; },
		toggleEffTier: function () { return toggleEffTier; },
		setEffBoundStep: function () { return setEffBoundStep; },
		resetEffSettings: function () { return resetEffSettings; },
		wakeDeckSend: function () { return wakeDeckSend; },
		canRejudge: function () { return canRejudge; },
		targetChanged: function () { return targetChanged; },
		rejudgeResults: function () { return rejudgeResults; },
		restitchResults: function () { return restitchResults; },
		resetPersonSet: function () { return resetPersonSet; },
		personLines: function () { return personLines; }
	});
	let loaded = document.readyState === 'complete';
	window.addEventListener('load', function () { loaded = true; });
	UmaPc.makeBridge({
		until: function () { return loaded && skillList.length > 0; }
	});
})();
