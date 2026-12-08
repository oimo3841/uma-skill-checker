/**
 * season-rows.js — 「春・夏・秋・冬ウマ娘○」の行だけの後処理（T242。T239 の案S）。
 *
 * 4つの名前は先頭の1字しか違わないので、「娘」や「○」が崩れて読まれると4つが同点になり、
 * 照合（js/common.js・凍結）はどれにも決められない。そこで、「ウマ」を含み、先頭以外が
 * 「ウマ娘○」に近い読みがある行は、先頭の字だけを同じ行の読みの多数決で決める。
 * 読みが割れた行・先頭が4字のどれでもない行は何も変えない。
 *
 * 依存: js/common.js の normalizeText / levenshtein / allowedDistance（common.js は変えない）。
 * 読む場所: exam.html（照合の前の行の書き換え）・special.html（同）・js/skillset-ocr.js（カード1枚の読み）。
 */
const SEASON_ROWS_JS_VERSION = '2026-12-08a';

(function (global) {
	'use strict';

	var HEADS = ['春', '夏', '秋', '冬'];
	var BASE = 'ウマ娘○';

	/** 読み1つが「○ウマ娘○」の形か（正規化後の文字列で見る。先頭の字は問わない）。 */
	function hasShape(norm) {
		if (norm.indexOf('ウマ') === -1 || norm.length < 4 || norm.length > 8) return false;
		return levenshtein(norm.slice(1), normalizeText(BASE)) <= 2;
	}

	/**
	 * 同じ行の読み（文字列の配列）から季節の名前を決める。
	 * @returns {string|null} '春ウマ娘○' などの名前。四季の行でない・決められないときは null
	 */
	function pickName(texts) {
		var norms = (texts || []).map(function (t) { return normalizeText(t); });
		if (!norms.some(hasShape)) return null;
		var votes = {};
		norms.forEach(function (n) {
			if (n.indexOf('ウマ') === -1) return;
			var head = n.charAt(0);
			if (HEADS.indexOf(head) !== -1) votes[head] = (votes[head] || 0) + 1;
		});
		var ranked = Object.keys(votes).sort(function (a, b) { return votes[b] - votes[a]; });
		if (!ranked.length || (ranked.length > 1 && votes[ranked[1]] === votes[ranked[0]])) return null;
		return ranked[0] + BASE;
	}

	/** この読みは四季の名前の読みか（形が合う、または4つのどれかに照合が当たる近さ）。 */
	function isSeasonRead(norm) {
		if (hasShape(norm)) return true;
		return HEADS.some(function (h) {
			var name = normalizeText(h + BASE);
			return levenshtein(norm, name) <= allowedDistance(name.length);
		});
	}

	/**
	 * 照合に渡す行の配列を作る。季節が決まった行（同じ rowKey の読みの組。rowKey の無い読みは1つで1組）の
	 * 四季の読みの文字だけを、決まった名前に書き換えた写しを返す。長さと並びは変えない（skillSources が添字で指す）。
	 * 書き換える読みが無ければ、渡された配列をそのまま返す。
	 */
	function applyToLines(lines) {
		if (!Array.isArray(lines)) return lines;
		var groups = new Map();
		lines.forEach(function (l, i) {
			if (!l) return;
			var key = l.rowKey ? 'k' + l.rowKey : 'i' + i;
			if (!groups.has(key)) groups.set(key, []);
			groups.get(key).push(i);
		});
		var out = null;
		groups.forEach(function (indexes) {
			var name = pickName(indexes.map(function (i) { return lines[i].text; }));
			if (!name) return;
			var target = normalizeText(name);
			indexes.forEach(function (i) {
				var norm = normalizeText(lines[i].text);
				if (!norm || norm === target || !isSeasonRead(norm)) return;
				if (!out) out = lines.slice();
				out[i] = Object.assign({}, lines[i], { text: name });
			});
		});
		return out || lines;
	}

	global.UmaSeasonRows = {
		VERSION: SEASON_ROWS_JS_VERSION,
		pickName: pickName,
		applyToLines: applyToLines
	};
})(typeof globalThis !== 'undefined' ? globalThis : this);
