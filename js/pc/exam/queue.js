/* js/pc/exam/queue.js — 読み取りの順番待ち（UmaExam の PC版と、UmaStar の PC の取り込みの画面）。画面に触らない処理。
 * 親セットの単位で読む。読んでいる間も、次の親セットの取り込みを始められる。撮っている間・取り込みの組み立ての間は一時停止する。
 * 読んだ人の結果は、画像と対象スキルが変わらない限り残し、足した親だけを読む（照合は今のページの processImages）。
 * 「OCR処理」を外すと画像の結合だけ。「画像結合」を外すと OCR だけ。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const exam = UmaPc.exam = UmaPc.exam || {};

	/** prefs … 「OCR処理」「画像結合」の覚え書きの名前の頭 */
	exam.createQueue = function (bridge, prefs) {
		const g = (n) => bridge.get(n);
		const listeners = [];
		const emit = () => listeners.forEach((fn) => fn());
		const pending = new Set();   // 読む順番を待っている親セット（0・1）
		let cur = null;              // 読んでいる回 { sets, ctrl, files（始めたときの画像の並び） }
		let waitTimer = 0, done = null, asked = false;   // asked … 「開始する」を押した回（終わったら結合画像を大きく開く）

		const opt = (name) => UmaPc.prefs.get(prefs + '.' + name, true) !== false;
		const persons = () => g('persons');
		const setFiles = (s) => [0, 1, 2].map((r) => persons()[s * 3 + r].files.slice());
		const sameList = (a, b) => a.length === b.length && a.every((f, i) => f === b[i]);
		const hasImages = (s) => setFiles(s).some((list) => list.length > 0);

		/* ウィンドウで撮っている間（映像が届いている間）。どの取り込みも UmaPcCapture.begin を通る */
		const streams = [];
		if (window.UmaPcCapture) {
			const begin = window.UmaPcCapture.begin;
			window.UmaPcCapture.begin = async function (hooks) {
				const session = await begin.call(this, hooks);
				streams.push(session.stream);
				return session;
			};
		}
		const recording = () => {
			for (let i = streams.length - 1; i >= 0; i--) {
				if (!streams[i].getVideoTracks().some((t) => t.readyState === 'live')) streams.splice(i, 1);
			}
			return streams.length > 0;
		};
		/** 読み取りを止めておく間：撮っている間と、取り込んだ画を組み立てている間 */
		const held = () => !!g('videoBusy') || recording();

		/* 結合の順番。取り込みの自動の結合と、読み取りの結合を重ねない */
		let stitchTail = Promise.resolve();
		function lockStitch() {
			let release;
			const prev = stitchTail;
			stitchTail = new Promise((r) => { release = r; });
			return prev.then(() => release);
		}
		/** 読み取りの回の結合の順番。撮っている間は待つ */
		async function lockAfterCapture(signal) {
			for (;;) {
				while (held() && !signal.aborted) await new Promise((r) => setTimeout(r, 100));
				const release = await lockStitch();
				if (!held() || signal.aborted) return release;
				release();
			}
		}

		/* 読んだときと同じ設定かを見る印 */
		const basis = (run) => (run.basis !== undefined ? run.basis : JSON.stringify([run.scope, [...run.factors].sort(), [...run.genes].sort(), run.races, run.others, [...run.skillList].sort(), run.melop, run.eff]));
		/** その人の結果が、今の画像と対象スキルで読んだものか */
		function fresh(p, run) {
			const last = g('lastOcrRun');
			return !!(last && g('personResults')[p] && last.files[p] && sameList(last.files[p], persons()[p].files) && basis(last) === basis(run));
		}
		const wasRead = (p) => { const last = g('lastOcrRun'); return !!(last && g('personResults')[p] && last.files[p] && last.files[p].length); };
		/** 画像があって、まだ読んでいない（画像や対象スキルを変えた）親セット */
		function unread() {
			const run = g('captureRun')();
			return [0, 1].filter((s) => [0, 1, 2].some((r) => persons()[s * 3 + r].files.length && !fresh(s * 3 + r, run)));
		}

		const holds = (s) => pending.has(s) || !!(cur && cur.sets.has(s));

		function enqueue(sets) {
			sets.forEach((s) => { if (hasImages(s)) pending.add(s); });
			pump();
		}

		function wait() {
			clearTimeout(waitTimer);
			waitTimer = setTimeout(pump, 200);
		}

		async function pump() {
			if (cur) return;
			if (!pending.size) return;
			if (held() || g('busyBtnId') || g('stitchInProgress')) { wait(); emit(); return; }
			const sets = [...pending].filter(hasImages);
			pending.clear();
			if (!sets.length) { emit(); return; }
			const job = cur = { sets: new Set(sets.sort()), ctrl: new AbortController(), files: new Map() };
			/* 撮っている間は一時停止。読んでいる親の画像が差し替わったら打ち切る（差し替わった親は取り込みの終わりに並び直す） */
			const tick = setInterval(() => {
				if (window.UmaOcrPool) window.UmaOcrPool.setPaused(!job.ctrl.signal.aborted && held());
				if (job.ctrl.signal.aborted) return;
				const changed = [...job.sets].filter((s) => job.files.has(s) && !setFiles(s).every((list, r) => sameList(list, job.files.get(s)[r])));
				if (changed.length) {
					job.sets.forEach((s) => { if (!changed.includes(s)) pending.add(s); });
					abort(job);
				}
				emit();
			}, 100);
			emit();
			let failed = false;
			try {
				await read(job);
			} catch (e) {
				failed = true;
				console.error(e);
			} finally {
				clearInterval(tick);
				if (window.UmaOcrPool) window.UmaOcrPool.setPaused(false);
				cur = null;
				emit();
			}
			if (pending.size) { pump(); return; }
			if (!failed && !job.ctrl.signal.aborted && done) done(asked);
			asked = false;
		}

		async function read(job) {
			const ocr = opt('ocr'), stitch = opt('stitch');
			if (!ocr) {
				if (!stitch) return;
				job.sets.forEach((s) => job.files.set(s, setFiles(s)));
				// 取り込んだ直後の画像がある親セットは、作り直さない
				const sets = [...job.sets].filter((s) => !(g('uploadMode') === 'video' && g('videoShown')[s]));
				if (sets.length) await g('stitchImagesOnly')(sets);
				g('dropOldStitches')([...job.sets]);   // 取り込んだ直後の画像を使った組に、前の親の結合画像を残さない
				return;
			}
			await g('landscapeReady')();   // 横画面の画像の切り出しを待つ
			const run = g('captureRun')();
			const only = new Set();
			job.sets.forEach((s) => { job.files.set(s, setFiles(s)); [0, 1, 2].forEach((r) => only.add(s * 3 + r)); });
			// ほかの人：読んだときのままなら結果を残す。画像や対象スキルが変わった人は読み直す。読んでいない人は入れない
			persons().forEach((p, i) => {
				if (only.has(i)) return;
				if (p.files.length && wasRead(i)) { if (!fresh(i, run)) only.add(i); }
				else run.files[i] = [];
			});
			const opts = { run: run, only: only, signal: job.ctrl.signal };
			if (stitch) {
				opts.beforeStitch = () => lockAfterCapture(job.ctrl.signal);
				await g('processImagesAndStitch')(opts);
			} else {
				opts.keepClosed = true;
				if (await g('processImages')(opts)) g('dropOldStitches')([0, 1].filter((s) => [0, 1, 2].some((r) => only.has(s * 3 + r))));
			}
		}

		function abort(job) {
			job.ctrl.abort();   // 読みの頼みを先に捨ててから、一時停止を解く
			if (window.UmaOcrPool) window.UmaOcrPool.setPaused(false);
		}

		const api = window.UmaReadQueue = {
			onChange: (fn) => listeners.push(fn),
			/** 読み終わって、順番待ちが無くなったとき。fn(「開始する」を押した回か) */
			onDone: (fn) => { done = fn; },
			/** 読み取り中も取り込みを始められるのは、PC版が出ているときだけ */
			allowsImport: () => UmaPc.form() === 'pc',
			lockStitch: lockStitch,
			/** 取り込みが終わった（sets は画像が入った親セット。失敗・取り消しは空）。PC版が出ていれば、自動で始める */
			imported: function (sets) {
				if (UmaPc.form() === 'pc' && sets.length && (opt('ocr') || opt('stitch'))) enqueue(sets);
				else pump();
			},
			ocr: () => opt('ocr'),
			stitch: () => opt('stitch'),
			setOption: (name, on) => { UmaPc.prefs.set(prefs + '.' + name, !!on); emit(); },
			running: () => !!cur,
			waiting: () => pending.size > 0,
			paused: () => (!!cur || pending.size > 0) && held(),
			holds: holds,
			/** 画像があって、まだ読んでいない（画像や対象スキルを変えた）親セット */
			unread: () => unread().filter((s) => !holds(s)),
			/** 「開始する」で読む親セット。まだ読んでいないものが先。順番待ちが無ければ、画像のある全部（読み直し） */
			startable: function () {
				if ((!opt('ocr') && !opt('stitch')) || g('videoBusy')) return [];
				const idle = !cur && !pending.size;
				if (!idle) return opt('ocr') ? unread().filter((s) => !holds(s)) : [0, 1].filter((s) => hasImages(s) && !holds(s));
				if (g('busyBtnId') || g('stitchInProgress')) return [];
				return [0, 1].filter(hasImages);
			},
			start: function () {
				const sets = api.startable();
				if (!sets.length) return;
				asked = true;
				enqueue(sets);
			},
			/** 順番待ちを全部やめる。読み終わっている結果は残す */
			stop: function () {
				pending.clear();
				clearTimeout(waitTimer);
				if (cur) abort(cur);
				asked = false;
				emit();
			}
		};
		return api;
	};
})();
