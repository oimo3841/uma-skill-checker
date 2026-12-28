// T387（2026-12-29）の検査。次のゲーム更新への備え。
//  (1) UmaStar ①の「サポートカードを選ぶ」「育成ウマ娘を選ぶ」の小窓（360・390・1280px × 明るい・暗い）: 行に releaseAt（実装の日時）があり今より先なら「月/日〜」の印。名前は1行のままで欠けない
//  (2) 時刻の無い行と、時刻を過ぎた行は、小窓の中身が1文字も変わらない。時刻をまたぐと印が消える。②のオススメサポの枠から開く小窓には印を付けない
//  (3) check:catalog: releaseAt の形と、共通イベントの「未確認」（status: pending）
// 日時は作り物に差し替える（data/ には書かない）。run-smoke.mjs の末尾から register387() で呼ばれる（`npm run test:visual -- --only=T387`）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { reloadReady } from './lib/page-ready.mjs';

export async function register387({ block, assert, browser, base, openPage, REPO_ROOT }) {
	const json = (p) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, p), 'utf8'));
	const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
	const DOCS = { card: 'data/support-cards.json', uma: 'data/training-umamusume.json' };
	const FUTURE = '2099-01-01T12:00:00+09:00', PAST = '2000-01-01T12:00:00+09:00';
	const P = '#deck-roster-panel ';
	const PICK = { card: P + '[data-usd-act="pick-card"][data-index="0"]', uma: P + '[data-usd-act="pick-uma"]' };
	const jsErrors = (errors) => errors.filter((m) => !/Failed to load resource|status of 404/.test(m));

	// releaseAt を at にした写しを配る（at が null ならそのまま）
	const serve = async (page, at) => {
		for (const file of Object.values(DOCS)) {
			const doc = json(file);
			if (at) doc.entries = doc.entries.map((e) => ({ ...e, releaseAt: at }));
			await page.route('**/' + file + '*', (route) => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(doc) }));
		}
	};
	const start = async (width, at, theme) => {
		const o = await openPage(browser, base, 'special.html', { width, height: 800 }, EMPTY);
		await serve(o.page, at);
		if (theme) await o.page.emulateMedia({ colorScheme: theme });
		await reloadReady(o.page);
		for (let i = 0; i < 3; i++) if (await o.page.isVisible('#ui-notice')) await o.page.click('[data-act="notice-ok"], #ui-notice-ok');
		await o.page.evaluate(() => selectStepTab(0));
		await o.page.waitForSelector(PICK.card);
		return o;
	};
	const open = async (page, kind, query) => {
		await page.click(PICK[kind]);
		await page.waitForSelector('.usd-roster-modal .usd-name-list');
		if (query) {
			await page.fill('.usd-roster-modal [data-usd-el="find"]', query);
			await page.waitForFunction((q) => { const l = document.querySelector('.usd-roster-modal .usd-name-hit-label'); return !!l && l.textContent.includes(q); }, query);
		}
	};
	const shut = (page) => page.click('.usd-roster-modal .uma-icon-btn[data-usd-act="cancel-pick"]');
	const measure = (page) => page.evaluate(() => [...document.querySelectorAll('.usd-roster-modal .usd-name-hit')].map((row) => {
		const name = row.querySelector('.usd-name-hit-name'), mark = row.querySelector('.usd-name-soon'), r = row.getBoundingClientRect();
		const m = mark && mark.getBoundingClientRect();
		return { h: Math.round(r.height), mark: mark ? mark.textContent : '', oneLine: !name || name.getBoundingClientRect().height < parseFloat(getComputedStyle(name).lineHeight) * 1.5,
			whole: !name || (name.scrollWidth <= name.clientWidth && !name.classList.contains('usd-name-hit-name--wrap')), size: name ? parseFloat(getComputedStyle(name).fontSize) : 0,
			inside: !m || (m.left >= r.left && m.right <= r.right && m.top >= r.top && m.bottom <= r.bottom) };
	}));
	// 名前の長い順（小窓の幅にいちばん入りにくいもの）
	const longest = (page, kind) => page.evaluate(async ({ file, kind }) => {
		const C = UmaSkillDeckCore, doc = await (await fetch(file)).json();
		const cv = document.createElement('canvas').getContext('2d');
		cv.font = '12px ' + getComputedStyle(document.body).fontFamily;
		return doc.entries.filter((e) => kind !== 'card' || e.rarity === 'SSR').map(C.formatEntryLabel).sort((a, b) => cv.measureText(b).width - cv.measureText(a).width).slice(0, 3);
	}, { file: DOCS[kind], kind });

	for (const width of [360, 390, 1280]) for (const theme of ['light', 'dark']) await block('T387(1) UmaStar ①の小窓（' + width + 'px・' + theme + '）: 実装前は「月/日〜」の印が付き、名前は1行のまま欠けない', async () => {
		const T = 'T387(1) ' + width + 'px ' + theme + ' ';
		const plain = await start(width, null, theme), soon = await start(width, FUTURE, theme);
		for (const kind of ['card', 'uma']) {
			for (const query of [''].concat(await longest(soon.page, kind))) {
				await open(plain.page, kind, query); await open(soon.page, kind, query);
				const a = await measure(plain.page), b = await measure(soon.page);
				assert(b.length > 0 && b.length === a.length && b.every((r) => r.mark === '1/1〜') && a.every((r) => !r.mark), T + kind + ' 時刻の先の行にだけ印が出る（' + b.length + '行）', b.filter((r) => r.mark !== '1/1〜').slice(0, 3));
				assert(b.every((r, i) => r.oneLine && r.whole && r.inside && r.h === a[i].h && r.size >= 10), T + kind + ' 名前は1行・欠けなし・印は行の中・行の高さは印が無いときと同じ', b.filter((r, i) => !(r.oneLine && r.whole && r.inside && r.h === a[i].h)).slice(0, 3));
				await shut(plain.page); await shut(soon.page);
			}
		}
		for (const o of [plain, soon]) {
			assert(jsErrors(o.errors).length === 0, T + 'コンソールのエラー0件', jsErrors(o.errors).slice(0, 3));
			assert(await o.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), T + '横スクロールなし');
			await o.ctx.close();
		}
	});

	await block('T387(2) 時刻の無い行と過ぎた行は小窓が変わらない。時刻をまたぐと印が消える', async () => {
		const html = async (at, kind) => {
			const o = await start(390, at);
			await open(o.page, kind);
			const h = await o.page.evaluate(() => document.querySelector('.usd-roster-modal [data-usd-el="hits"]').innerHTML);
			await o.ctx.close();
			return h;
		};
		for (const kind of ['card', 'uma']) {
			const [none, past, future] = [await html(null, kind), await html(PAST, kind), await html(FUTURE, kind)];
			assert(none === past && none !== future && !none.includes('usd-name-soon'), 'T387(2) ' + kind + ' 時刻の無いデータと、時刻を過ぎたデータは同じ中身', { same: none === past });
		}
		const o = await start(390, '2027-01-28T12:00:00+09:00');
		const marks = async (now) => {
			await o.page.clock.setFixedTime(new Date(now));
			await open(o.page, 'card');
			const v = await o.page.evaluate(() => [...new Set([...document.querySelectorAll('.usd-roster-modal .usd-name-soon')].map((e) => e.textContent))]);
			await shut(o.page);
			return v.join();
		};
		assert(await marks('2027-01-28T11:59:59+09:00') === '1/28〜', 'T387(2) 実装の1秒前は印がある');
		assert(await marks('2027-01-28T12:00:00+09:00') === '', 'T387(2) 実装の時刻ちょうどで印が消える');
		await o.ctx.close();
	});

	await block('T387(2) ②のカードの枠から開く小窓には、印を付けない', async () => {
		const o = await start(390, FUTURE);
		await o.page.evaluate(() => selectStepTab(1));
		await o.page.click('[aria-label="1枚目：サポートカードを選ぶ"]:visible');
		await o.page.waitForSelector('.usd-roster-modal[data-usd-over="1"] .usd-name-list');
		const v = await o.page.evaluate(() => ({ rows: document.querySelectorAll('.usd-roster-modal .usd-name-hit').length, marks: document.querySelectorAll('.usd-roster-modal .usd-name-soon').length }));
		assert(v.rows > 0 && v.marks === 0, 'T387(2) ②の小窓は印なし', v);
		assert(jsErrors(o.errors).length === 0, 'T387(2) コンソールのエラー0件', jsErrors(o.errors).slice(0, 3));
		await o.ctx.close();
	});

	await block('T387(3) check:catalog: releaseAt の形と、共通イベントの「未確認」', async () => {
		// check-catalog の --dir は、リポジトリからの相対
		fs.mkdirSync(path.join(REPO_ROOT, 'output/scratch'), { recursive: true });
		const dir = fs.mkdtempSync(path.join(REPO_ROOT, 'output/scratch/t387-catalog-')), rel = path.relative(REPO_ROOT, dir);
		try {
			fs.cpSync(path.join(REPO_ROOT, 'data'), dir, { recursive: true });
			const run = (name, edit) => {
				const file = path.join(dir, name), doc = json('data/' + name);
				edit(doc.entries);
				fs.writeFileSync(file, JSON.stringify(doc, null, '\t'));
				const r = spawnSync(process.execPath, ['tests/catalog/check-catalog.mjs', '--dir=' + rel], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
				fs.copyFileSync(path.join(REPO_ROOT, 'data', name), file);
				return { code: r.status, ng: r.stdout.split('\n').filter((l) => l.startsWith('[NG]')), out: r.stdout };
			};
			for (const name of ['support-cards.json', 'training-umamusume.json']) {
				const ok = run(name, (e) => { e[e.length - 1].releaseAt = '2027-01-28T12:00:00+09:00'; });
				assert(ok.code === 0 && ok.ng.length === 0, 'T387(3) ' + name + ': 日本時間の releaseAt は通る', ok.ng);
				for (const bad of ['2027-01-28', '2027-01-28T03:00:00Z', '2027-02-30T12:00:00+09:00', '']) {
					const r = run(name, (e) => { e[e.length - 1].releaseAt = bad; });
					assert(r.code !== 0 && r.ng.length === 1 && /releaseAt/.test(r.ng[0]), 'T387(3) ' + name + ': 止める ' + JSON.stringify(bad), r.ng.map((l) => l.slice(0, 160)));
				}
			}
			const CHARA = 'character-event-skills.json';
			const at = json('data/' + CHARA).entries.findIndex((e) => e.status === 'done');
			const good = run(CHARA, (e) => { e[at] = { charaName: e[at].charaName, status: 'pending' }; });
			assert(good.code === 0 && good.ng.length === 0 && /pending（未確認） 1/.test(good.out), 'T387(3) 共通イベントの「未確認」の行は通り、件数が出る', good.ng);
			const bad = run(CHARA, (e) => { e[at] = { ...e[at], status: 'pending' }; });
			assert(bad.code !== 0 && bad.ng.length === 1 && /pending なのに/.test(bad.ng[0]), 'T387(3) 「未確認」の行が中身を持っていたら止める', bad.ng.map((l) => l.slice(0, 160)));
		} finally { fs.rmSync(dir, { recursive: true, force: true }); }
	});
}
