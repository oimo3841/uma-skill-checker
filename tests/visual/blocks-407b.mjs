// T407: UmaExam の「めろっぷ用に★をコピー」で、★が読めず「?」が入る所の件数を、ボタンの下の知らせの欄に出す。
import { waitNoticeSettled } from './lib/notice.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };

export async function register407b({ block, assert, browser, base, openPage }) {
	for (const width of [360, 390, 1280]) {
		await block('T407(4) UmaExam ' + width + 'px: めろっぷ用のコピーで★が読めなかった所の件数を、ボタンの下に知らせる', async () => {
			const id = 'T407(4) ' + width + 'px';
			const sp = await openPage(browser, base, 'exam.html', { width, height: width < 600 ? 844 : 900 }, EMPTY);
			const { page } = sp;
			await page.waitForFunction(() => typeof processImages === 'function' && skillList.length > 0);
			await waitNoticeSettled(page);
			if (await page.evaluate(() => uiNoticeOpen)) await page.keyboard.press('Escape');
			// unread: 人ごとの「★が読めなかったスキルの数」（null はその人の画像なし）。red0: 赤因子の★が読めない人。lost: 青因子の名前が読めない人
			const run = (unread, { red0 = -1, lost = -1 } = {}) => page.evaluate(async ({ unread, red0, lost }) => {
				await loadMelopSheet();
				const names = melopSheet.rows.filter((r) => r.id && skillList.includes(r.name)).slice(0, 8).map((r) => r.name);
				window.Tesseract = { createWorker: async () => ({ loadLanguage: async () => {}, initialize: async () => {}, setParameters: async () => {}, terminate: async () => {}, recognize: async () => ({ data: { text: '', lines: [] } }) }) };
				window.UmaOcrPool = null;
				readGreenFactor = async () => null;
				let turn = 0;
				const order = unread.map((n, i) => (n === null ? -1 : i)).filter((i) => i >= 0);
				readMelopTopRow = async () => { const i = order[turn++]; return { found: true, file: '1.png', uniqueStars: 2, extraLines: [], blue: { name: i === lost ? null : melopSheet.blueRows[0].name, text: '', stars: 2 }, red: { name: melopSheet.redRows[0].name, text: '', stars: i === red0 ? 0 : 1 } }; };
				processPersonImages = async (w, files, label) => ({ lines: names.map((text, k) => ({ text, conf: 95, rowKey: '0:' + k, stars: k < unread[PERSON_LABELS.indexOf(label)] ? null : 2, starsReliable: true })), skipped: [], warned: [], geometry: [null] });
				setMelopMode(true);
				const file = new File(['x'], '1.png', { type: 'image/png' });
				const r = captureRun();
				r.files = r.files.map((_, i) => (unread[i] === null ? [] : [file]));
				const ok = await processImages({ run: r });
				selectResultTab('result');
				openDrawer('result');
				const marks = [0, 1].map((k) => buildMelopCopyText(k, melopSheet).split('\n').map((l) => l.split('\t'))).flatMap((rows) => [0, 1, 2].map((c) => rows.filter((x) => x[c] === '?').length));
				const n = document.getElementById('melop-copy-note'), b = n.getBoundingClientRect();
				const a = document.getElementById('melop-copy-btn-A').getBoundingClientRect();
				return { ok, text: n.hidden ? null : n.textContent.replace(/\u00a0/g, ' ').replace(/\u2060/g, ''), split: n.hidden ? 0 : (() => { const c = n.firstChild; const top = (i) => { const g = document.createRange(); g.setStart(c, i); g.setEnd(c, i + 1); return Math.round(g.getBoundingClientRect().top); }; return [...c.data.matchAll(/祖\u2060?[AB][12]\u00a0\d+/g)].filter((m) => top(m.index) !== top(m.index + m[0].length - 1)).length; })(), marks, in: n.hidden || (b.left >= 0 && b.right <= innerWidth && n.scrollWidth <= n.clientWidth + 1), below: n.hidden || b.top >= a.bottom - 1, side: document.documentElement.scrollWidth > document.documentElement.clientWidth };
			}, { unread, red0, lost });
			const see = (name, r, text, marks) => assert(r.ok && r.text === text && r.marks.join() === marks && r.split === 0 && r.in && r.below && !r.side, id + ' ' + name, r);
			const O = null;
			see('「?」が無ければ、知らせを出さない', await run([0, 0, 0, O, O, O]), null, '0,0,0,0,0,0');
			see('1人だけ: その人の件数', await run([3, 0, 0, O, O, O]), '親A：★が読めなかった所が3件あります（表の「?」）', '3,0,0,0,0,0');
			see('赤因子の★の「?」も数える', await run([1, 0, 0, O, O, O], { red0: 0 }), '親A：★が読めなかった所が2件あります（表の「?」）', '2,0,0,0,0,0');
			see('2人: 無い人は出さない', await run([3, 0, 1, O, O, O]), '★が読めなかった所があります（表の「?」）：親A 3件・祖A2 1件', '3,0,1,0,0,0');
			see('6人', await run([3, 2, 1, 4, 5, 6]), '★が読めなかった所があります（表の「?」）：親A 3件・祖A1 2件・祖A2 1件・親B 4件・祖B1 5件・祖B2 6件', '3,2,1,4,5,6');
			see('今までの知らせはそのまま残り、その下に足す', await run([0, 1, 0, O, O, O], { lost: 0 }), '親A：青因子の名前が読めなかったため、めろっぷ用ではその行が空欄です\n祖A1：★が読めなかった所が1件あります（表の「?」）', '0,1,0,0,0,0');
			assert(sp.errors.filter((m) => !/Failed to load resource|net::/.test(m)).length === 0, id + ' エラー0', sp.errors);
			await sp.ctx.close();
		});
	}
}
