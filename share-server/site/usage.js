/* usage.js — どの機能が使われたかを数える部品。送るのは、下の NAMES にある名前だけ（値・文字・画像・人を見分ける番号は送れない作り）。
 * 使い方: UmaUse.hit('stitch_done')／枚数は UmaUse.bucket('imgs', 5)／秒数は UmaUse.bucket('sec', 12.3)
 * 1回ページを開いた間に同じ名前は1つと数え、画面を離れるときにまとめて1回送る。戻ってきて新しく使った分だけ、もう1回送る。 */
(function (global) {
	'use strict';
	const OFF_KEY = 'uma-usage-off';
	const NAMES = __NAMES__;
	const EDGE = { imgs: [[3, 'imgs_1_3'], [9, 'imgs_4_9'], [Infinity, 'imgs_10']], sec: [[10, 'sec_10'], [30, 'sec_30'], [60, 'sec_60'], [Infinity, 'sec_over']] };
	const url = (document.currentScript && document.currentScript.dataset.to) || '/api/u';
	const page = (document.currentScript && document.currentScript.dataset.page) || 'other';
	let fresh = new Set(), sent = new Set(), first = true;
	const off = () => { try { return localStorage.getItem(OFF_KEY) === '1'; } catch (e) { return false; } };
	function from() { try { if (!document.referrer) return 'direct'; const h = new URL(document.referrer).hostname; if (h === location.hostname) return 'inside'; if (/(^|\.)(x|twitter)\.com$|^t\.co$/.test(h)) return 'x'; if (/(^|\.)(google|bing|yahoo)\./.test(h)) return 'search'; if (h === 'oimo3841.github.io') return 'old'; return 'other'; } catch (e) { return 'other'; } }
	function hit(name) { if (NAMES.includes(name) && !sent.has(name)) fresh.add(name); }
	function bucket(kind, v) { const e = EDGE[kind] && EDGE[kind].find((x) => v <= x[0]); if (e) hit(e[1]); }
	function flush() {
		if (off() || (!first && !fresh.size)) return;
		const body = JSON.stringify({ page, dev: matchMedia('(max-width: 640px)').matches ? 'phone' : 'pc', from: from(), first, use: [...fresh] });
		let ok = false; try { ok = navigator.sendBeacon(url, body); } catch (e) { ok = false; }
		if (ok) { fresh.forEach((n) => sent.add(n)); fresh = new Set(); first = false; }
	}
	document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
	global.addEventListener('pagehide', flush);
	global.UmaUse = { hit, bucket, setOff(on) { try { if (on) localStorage.setItem(OFF_KEY, '1'); else localStorage.removeItem(OFF_KEY); } catch (e) { /* 覚えられないだけ */ } }, isOff: off };
})(window);
