// T277（2026-12-22）の検査: Deck (αテスト) の保存済みのレースのセットに、レースの一覧（data/upcoming-races.json）の日付を出す。
// run-smoke.mjs の末尾から register277() で呼ばれる（塊の見出しは「T277」で始まる）。
//
// セットは登録した時のレースの写し（日付を含む）を持つ。一覧の側で日付が変わったとき（延期など）、id が一覧にあれば一覧の日付を出す。
// 守る線: 保存してある写しは書き換えない・id が一覧に無いセットは写しの日付のまま。
// レースの名前と日付は書かず、データから引く（データの更新で期待値を直さなくてよいように）。古い日付は作り物。
import fs from 'node:fs';
import path from 'node:path';

export async function register277(env) {
	const { block, assert, browser, base, REPO_ROOT } = env;
	const RACES = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/upcoming-races.json'), 'utf8')).races;
	const dateOf = (r) => (r.date ? Number(r.date.slice(5, 7)) + '/' + Number(r.date.slice(8, 10)) : r.dateLabel);

	for (const w of [375, 1280]) {
		await block('T277 Deck α: 保存済みのレースのセットに一覧の日付が出る・保存データの写しは書き換わらない（' + w + 'px）', async () => {
			const tag = 'T277 ' + w + 'px ';
			const ctx = await browser.newContext({ viewport: { width: w, height: w === 375 ? 812 : 800 }, isMobile: w === 375, hasTouch: w === 375 });
			const page = await ctx.newPage(); page.setDefaultTimeout(8000);
			const errs = [];
			page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
			page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
			const ev = (fn, arg) => page.evaluate(fn, arg);
			const ready = () => page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc && document.querySelector('.vh, canvas.ov, .stage .empty'), null, { timeout: 15000 });
			const addMock = () => page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
			// 保存されている写し（IndexedDB から読み直す）
			const saved = () => ev(async () => { const l = await window.DeckAlpha.store.load(); return l.meta.doc.sets.filter((s) => s.kind === 'race').map((s) => [s.raceId, JSON.stringify(s.race)]); });

			await page.goto(base + '/deck-alpha.html'); await ready(); await addMock();
			// 直す前の日付で保存した形を作る: 日付のある写しと、「N月下旬」の写しを交互に
			const old = await ev(async () => {
				const doc = window.__deckAlphaMock.makeMock(20, 11);
				doc.sets.filter((s) => s.kind === 'race').forEach((s, i) => { if (i % 2) { s.race.date = null; s.race.dateLabel = '13月下旬'; } else { s.race.date = '2020-02-03'; s.race.dateLabel = null; } });
				await window.DeckAlpha.store.replaceAll(doc);
				return doc.sets.filter((s) => s.kind === 'race').map((s) => [s.raceId, JSON.stringify(s.race)]);
			});
			const live = old.filter(([id]) => RACES.some((r) => r.id === id && r.selectable !== false));
			assert(live.length >= 3, tag + '前提: 一覧の選べるレースのセットが3つ以上ある', live.map((x) => x[0]));
			await page.reload(); await ready(); await page.waitForTimeout(2400);

			for (const [id] of live) {
				const race = RACES.find((r) => r.id === id); const want = dateOf(race) + ' ' + race.name;
				await page.click('#setBtn'); await page.check('input[value="r:' + id + '"]'); await page.waitForTimeout(150);
				const h = await ev(() => ({ title: document.getElementById('setBtn').title, aria: document.getElementById('setBtn').getAttribute('aria-label') }));
				assert(h.title === want && h.aria === 'レース/周回セット：' + want, tag + '見出しのボタンの名前が一覧の日付（' + id + '）', { h, want });
			}
			const names = await ev(() => { const S = window.__deckAlpha.S, K = window.DeckAlpha; return S.doc.sets.map((s) => K.setName(s)); });
			assert(!names.some((n) => /2\/3 |13月/.test(n)), tag + 'どのセットの名前にも古い日付が残らない', names);
			const after = await saved();
			assert(live.every(([id, j]) => after.some(([a, b]) => a === id && b === j)), tag + '開いてセットを選んでも、保存してあるレースの写しは1文字も変わらない', { before: live, after });
			// 一覧に無い id のセットは写しの日付のまま（付け替えの知らせの文に出る）
			const gone = await ev(() => { const K = window.DeckAlpha; const s = K.newRaceSet({ id: 'race-9999', name: 'X', date: '2020-02-03', dateLabel: null, venue: null, surface: 'turf', distance: null, distanceCategory: 'mile' }); return K.setName(s); });
			assert(gone === '2/3 X', tag + 'id が一覧に無いセットは写しの日付のまま', gone);

			// 登録の画面の送り先も同じ日付
			await addMock();
			const rid = await ev(() => { const j = window.__deckAlphaMock.makeSend('d', window.__deckAlpha.S.doc); localStorage.setItem('umaDeck:send', JSON.stringify(j)); return j.race; });
			await page.goto(base + '/deck-alpha-register.html'); await page.waitForFunction(() => window.__deckAlphaRegister, null, { timeout: 15000 }); await page.waitForTimeout(200);
			const pick = await ev(() => document.getElementById('setPick').getAttribute('aria-label'));
			const r0 = RACES.find((r) => r.id === rid);
			assert(pick === 'レース/周回セット：' + dateOf(r0) + ' ' + r0.name, tag + '登録の画面の送り先も一覧の日付', { pick, rid });
			const wide = await ev(() => document.documentElement.scrollWidth > window.innerWidth);
			assert(!wide, tag + 'ページの横スクロールなし', wide);
			assert(errs.length === 0, tag + 'コンソールのエラー 0', errs);
			await ctx.close();
		});
	}
}
