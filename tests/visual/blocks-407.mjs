// T407 の検査（UmaExam のレース因子）。画像は使わず、読めた行を作り物で渡す。
//  (1) レース因子の「策略家」と読めた行を、1字違いの白スキル「戦略家」に数えない。本物の「戦略家」の行は今までどおり読む
// 壊して NG になることの確かめ: 環境変数 T407_BREAK=drop を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register407() で呼ばれる（`npm run test:visual -- --only=T407`）。

const BREAKS = {
	drop: ['if (!raceRows.size) return lines;', 'return lines;']
};
const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const row = (k, stars, ...reads) => reads.map(([text, conf]) => ({ text, conf, rowKey: '0:' + k, stars, starsReliable: true }));

export async function register407({ block, assert, browser, base, openPage, fs, path, REPO_ROOT }) {
	const open = async (width = 1280, height = 900) => {
		const sp = await openPage(browser, base, 'exam.html', { width, height }, EMPTY);
		const br = BREAKS[process.env.T407_BREAK];
		if (br) {
			const body = fs.readFileSync(path.join(REPO_ROOT, 'exam.html'), 'utf8');
			if (!body.includes(br[0])) throw new Error('壊す所が無い: ' + br[0]);
			await sp.page.route('**/exam.html', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: body.replace(br[0], br[1]) }));
			await sp.page.goto(base + '/exam.html', { waitUntil: 'load' });
		}
		await sp.page.waitForFunction(() => typeof processImages === 'function' && skillList.length > 0);
		return sp;
	};

	await block('T407(1) UmaExam: 「策略家」と読めた行を「戦略家」に数えない・本物の「戦略家」は今までどおり読む', async () => {
		const sp = await open();
		const CASES = {
			race: row(1, 2, ['策略家', 92], ['策略家', 88]),
			raceMixed: row(1, 2, ['策略家', 92], ['第略家', 80]),
			raceLow: row(1, 2, ['策略家', 40], ['策賂家', 40]),
			skill: row(1, 3, ['戦略家', 92], ['戦略家', 90]),
			skillOff: row(1, 3, ['戦賂家', 90], ['戦略冢', 88]),
			skillWithRace: row(1, 3, ['策略家', 90], ['戦略家', 88])
		};
		const r = await sp.page.evaluate(async (cases) => {
			await loadMelopSheet(); await loadSkillDisplayOrder();
			// ゲーム内の並びで「戦略家」のすぐ上・すぐ下の行（並びでの拾い直しが「戦略家」を採れる形）を足した場合も見る
			const names = melopSheet.rows.filter((x) => x.id && skillOrderPosById.has(String(x.id))).sort((a, b) => skillOrderPosById.get(String(a.id)) - skillOrderPosById.get(String(b.id))).map((x) => x.name);
			const at = names.indexOf('戦略家');
			const side = (k, n) => [{ text: n, conf: 95, rowKey: '0:' + k, stars: 1, starsReliable: true }];
			const all = melopSheet.rows.filter((x) => !x.slot).map((x) => x.name);
			const run = Object.assign(captureRun(), { skillList: all, skillIndex: all.map((n) => ({ raw: n, norm: normalizeText(n) })) });
			const out = { at, sides: [names[at - 1], names[at + 1]] };
			for (const k of Object.keys(cases)) for (const withSides of [false, true]) {
				const lines = withSides ? [...side(0, names[at - 1]), ...cases[k], ...side(2, names[at + 1])] : cases[k];
				const before = JSON.stringify(lines);
				const full = matchMelopLines(lines, melopSheet), usual = judgeFactorLines(lines, run);
				addOrderPicksInScope(usual, lines, melopSheet, run, full);
				out[k + (withSides ? '+上下' : '')] = { usual: usual.detectedSkills.has('戦略家'), full: full.detectedSkills.has('戦略家'), stars: usual.skillStars['戦略家'], sides: withSides ? usual.detectedSkills.size : null, kept: JSON.stringify(lines) === before };
			}
			return out;
		}, CASES);
		assert(r.at > 0 && r.sides.every(Boolean), 'T407(1) 前提: 並びに「戦略家」と上下の行がある', r.sides);
		for (const s of ['', '+上下']) {
			for (const k of ['race', 'raceMixed', 'raceLow']) assert(!r[k + s].usual && !r[k + s].full, 'T407(1) ' + k + s + ' は「戦略家」に数えない', r[k + s]);
			for (const k of ['skill', 'skillOff', 'skillWithRace']) assert(r[k + s].usual && r[k + s].full && r[k + s].stars === 3, 'T407(1) ' + k + s + ' は「戦略家」★3 と読む', r[k + s]);
		}
		assert(r['race+上下'].sides === 2, 'T407(1) 上下の行の読みは変わらない', r['race+上下']);
		assert(Object.keys(r).filter((k) => r[k] && r[k].kept !== undefined).every((k) => r[k].kept), 'T407(1) 読んだ行そのものは書き換えない');
		assert(sp.errors.length === 0, 'T407(1) エラー0', sp.errors);
		await sp.ctx.close();
	});
}
