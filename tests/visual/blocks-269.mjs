// T269（2026-12-20）の検査。Deck α の「⋯」の「表・テキストで出す」。
//  表（コピー＝タブ区切り・CSV）: 1行に1人・列がそろう・BOM と CRLF・表計算が式と読む字で始まらない・★は保存の値のとおり。
//  範囲「今の表のとおり」はセットと絞り込みを反映し、「全部」は保存の親の全部。テキストは人ごとの因子を書く。保存データは変えない。
// run-smoke.mjs の末尾から register269() で呼ばれる（`npm run test:visual -- --only=T269`）。
import { tmpdir } from 'node:os';

export async function register269(env) {
	const { block, assert, browser, base, fs, path } = env;

	for (const [w, theme] of [[360, 'dark'], [1280, 'light']]) {
		await block('T269 Deck α ―― 表・テキストの書き出し（' + w + 'px・' + (theme === 'light' ? 'ライト' : 'ダーク') + '）', async () => {
			const pc = w > 720; const tag = w + '/' + theme;
			const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: !pc, hasTouch: !pc, colorScheme: theme, acceptDownloads: true });
			await ctx.addInitScript(() => {
				try { Object.defineProperty(navigator, 'canShare', { value: undefined }); } catch (e) { /* 無ければよい */ }
				window.__clip = null;
				try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__clip = t; return Promise.resolve(); } } }); } catch (e) { /* 無ければよい */ }
			});
			const page = await ctx.newPage();
			page.setDefaultTimeout(8000);
			const errs = [];
			page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
			page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
			const ready = () => page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc, null, { timeout: 15000 });
			const more = pc ? '#moreBtnPc' : '#moreBtn';
			const saved = () => page.evaluate(async () => { const l = await window.DeckAlpha.store.load(); return JSON.stringify([l.parents, l.meta.doc]); });
			await page.goto(base + '/deck-alpha.html'); await ready();

			await page.click(more);
			const none = await page.evaluate(() => ({ heads: document.querySelectorAll('#sheetIn h3').length, out: [...document.querySelectorAll('#sheetIn [data-xp], #sheetIn [data-range]')].map((b) => b.disabled), imp: document.getElementById('importBtn').disabled, black: [...document.querySelectorAll('#sheetIn [data-xp]')].map((b) => getComputedStyle(b).backgroundColor), opacity: [...document.querySelectorAll('#sheetIn [data-xp]')].map((b) => getComputedStyle(b).opacity) }));
			assert(none.heads === 3 && none.out.length === 8 && none.out.every(Boolean) && !none.imp && none.black.every((c) => c === 'rgba(0, 0, 0, 0)') && none.opacity.every((o) => o === '1'), tag + ' 親がいないときも3つの欄を出し、出力のボタンは灰色で押せない（読み込むは押せる）', none);

			await page.addScriptTag({ url: base + '/tests/visual/deck-alpha-mock.js' });
			await page.evaluate(async () => { const K = window.DeckAlpha; const d = window.__deckAlphaMock.makeMock(12, 7); K.archiveEnded(d); d.parents[0].skills = Object.assign({}, d.parents[0].skills); d.parents[2].owner = 'friend'; /* 乱数で決まる持ち主は、データが増えると全員「自分」になることがある */ await K.store.replaceAll(d); });
			await page.reload(); await ready();
			const before = await saved();
			await page.click(more);
			const sheet = await page.evaluate(() => { const s = document.getElementById('sheet'); return { over: s.scrollWidth - s.clientWidth, doc: document.documentElement.scrollWidth - innerWidth }; });
			assert(sheet.over <= 0 && sheet.doc <= 0, tag + ' 小窓に横スクロールが出ない', sheet);

			// 「データ出力」の下に3つの欄が同じ段で並ぶ。文言はおいもさんの指定のとおり
			const top = await page.evaluate(() => ({ title: document.getElementById('sheetTitle').textContent, heads: [...document.querySelectorAll('#sheetIn h3')].map((h) => h.textContent), btns: [...document.querySelectorAll('#sheetIn .xsec button.btn')].map((b) => b.textContent), text: document.getElementById('sheetIn').innerText, more: [...document.querySelectorAll('#moreBtn, #moreBtnPc')].map((b) => b.title) }));
			assert(top.title === 'データ出力' && top.heads.join() === 'バックアップ最後の書き出し：-/-/-,表データ,テキストデータ' && top.more.every((v) => v === 'データ出力'), tag + ' 題は「データ出力」で、3つの欄が同じ段（最後の書き出しは見出しの行）', top.heads);
			assert(top.btns.join() === '読み込む,書き出す (JSON),コピー,書き出す (CSV),コピー,書き出す (TXT)', tag + ' 形式はボタンに出る', top.btns);
			assert(!/出力する内容|1行に1人|親ごとにまとめた|読み込むと元に戻せる|まだ/.test(top.text) && top.text.includes('α版でデータの形が変わることがあります。iPhone の Safari は、しばらく開かないとデータを消すことがあります。ときどき書き出して保存してください。'), tag + ' 削った文が無く、注意書きは指定の1段落', top.text);
			if (!pc) {
				await page.setViewportSize({ width: w, height: 667 }); await page.click('#sheetIn [data-close]'); await page.click(more);
				const fit = await page.evaluate(() => { const s = document.getElementById('sheet'); return { need: s.scrollHeight, has: s.clientHeight }; });
				assert(fit.need <= fit.has, tag + ' 360×667 でテキストデータのボタンまで送らずに見える', fit);
				await page.setViewportSize({ width: w, height: 800 });
			}
			const copy = async (k) => { await page.evaluate(() => { window.__clip = null; }); await page.click('#sheetIn [data-xp="' + k + '"]'); await page.waitForFunction(() => window.__clip !== null); return page.evaluate(() => window.__clip); };
			const range = (k, v) => page.click('#sheetIn [data-sec="' + k + '"] [data-range="' + v + '"]');
			const tsv = (await copy('tsv')).split('\n').map((l) => l.split('\t'));
			const head = tsv[0];
			assert(head.slice(0, 6).join() === '親No,役,持ち主,登録日,ウマ娘,衣装' && tsv.every((r) => r.length === head.length), tag + ' 表: 見出しと列の数がそろう', { cols: head.length, bad: tsv.filter((r) => r.length !== head.length).length });
			assert(tsv.length === 1 + 12 * 3 && tsv.slice(1, 4).map((r) => r[1]).join() === '親,祖1,祖2', tag + ' 表: 1行に1人（親・祖1・祖2）', tsv.length);
			assert(!tsv.some((r) => r.some((v) => /^[=+\-@]/.test(v))), tag + ' 表: 式と読まれる字で始まるマスが無い');
			// ★は保存の値のとおり（親の行）
			const truth = await page.evaluate(() => { const S = window.__deckAlpha.S, K = window.DeckAlpha; return S.doc.parents.map((p) => ({ no: p.id.slice(1), skills: Object.fromEntries(Object.entries(p.skills).map(([id, v]) => [K.skill(id).name, v < 0 ? '?' : String(v)])) })); });
			const skillCols = head.map((h, i) => [h, i]).slice(head.indexOf('遺伝子') + 1);
			const wrong = [];
			tsv.slice(1).filter((r) => r[1] === '親').forEach((r) => { const t = truth.find((x) => x.no === r[0]); skillCols.forEach(([name, i]) => { if (r[i] !== (t.skills[name] || '')) wrong.push([r[0], name, r[i], t.skills[name]]); }); });
			assert(skillCols.length > 0 && wrong.length === 0, tag + ' 表: スキルの列の★が保存の値と同じ', wrong.slice(0, 5));

			const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sheetIn [data-xp="csv"]')]);
			const file = path.join(tmpdir(), 't269-' + w + '-' + dl.suggestedFilename());
			await dl.saveAs(file);
			const csv = fs.readFileSync(file, 'utf8'); fs.rmSync(file, { force: true });
			assert(/^uma-deck-list-\d{8}\.csv$/.test(dl.suggestedFilename()) && csv.charCodeAt(0) === 0xFEFF && csv.endsWith('\r\n') && csv.split('\r\n').length === tsv.length + 1, tag + ' CSV: ファイル名・BOM・CRLF・行の数', { name: dl.suggestedFilename(), lines: csv.split('\r\n').length });

			const text = await copy('text');
			assert((text.match(/^### 親No\./gm) || []).length === 12 && (text.match(/^- 祖1 /gm) || []).length === 12 && /## 対象のスキル（\d+種）/.test(text) && !/undefined|\[object/.test(text), tag + ' テキスト: 親12人・祖・対象のスキル', text.slice(0, 300));

			// テキストを読み戻すと、親ごと・祖ごとの白スキルと★が保存の値と一致する（区切りがスキル名の中の字とぶつからない）
			const truthText = await page.evaluate(() => { const S = window.__deckAlpha.S, K = window.DeckAlpha; return S.doc.parents.map((p) => ({ no: p.id.slice(1), who: S.M.fam(p).map((m) => Object.entries(m.skills || {}).map(([id, v]) => K.skill(id).name + '★' + (v < 0 ? '?' : v)).sort()) })); });
			await range('text', 'all');
			const full = await copy('text');
			await range('text', 'view');
			const bad = [];
			full.split(/^### 親No\./m).slice(1).forEach((b) => {
				const no = b.split(' ')[0]; const t = truthText.find((x) => x.no === no);
				const got = [...b.matchAll(/^  - 白: (.*)$/gm)].map((m) => (m[1] === 'なし' ? [] : m[1].split('／')).sort());
				if (!t || JSON.stringify(got) !== JSON.stringify(t.who)) bad.push(no);
			});
			assert(bad.length === 0 && truthText.some((t) => t.who.flat().some((n) => n.includes('、'))), tag + ' テキスト: 白スキルを読み戻すと保存の値と一致（名前に「、」を含むスキルがある）', bad);

			// 絞り込み: 持ち主＝フレンドだけ。「今の表のとおり」は減り、「全部」は12人のまま
			await page.evaluate(() => { const d = window.__deckAlpha; d.S.pf.owner.add('friend'); d.renderAll(); });
			const friends = await page.evaluate(() => window.__deckAlpha.S.doc.parents.filter((p) => p.owner === 'friend').length);
			const view = (await copy('tsv')).split('\n').filter((l) => l.split('\t')[1] === '親').length;
			await range('table', 'all');
			const counts = await page.evaluate(() => [...document.querySelectorAll('#sheetIn [data-sec="table"] [data-range] span')].map((e) => e.textContent));
			assert(counts.length === 2 && counts[1].startsWith('親12人') && counts[0].startsWith('親' + friends + '人'), tag + ' 件数は、それぞれの選択肢の中に出る', counts);
			const all = (await copy('tsv')).split('\n').filter((l) => l.split('\t')[1] === '親').length;
			assert(friends < 12 && view === friends && all === 12, tag + ' 範囲: 「今の表のとおり」は絞り込みを反映し、「全部」は全員', { friends, view, all });
			assert(await saved() === before, tag + ' 書き出しても保存データは変わらない');
			assert(errs.length === 0, tag + ' コンソールのエラーなし', errs);
			await ctx.close();
		});
	}
}
