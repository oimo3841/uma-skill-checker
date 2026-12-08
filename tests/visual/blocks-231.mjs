// T231（2026-12-06）の検査。UmaStar ①（本育成編成）でレースを選んだとき、そのレースのレース場で使えないレース場のスキルが「取得」に数えられていた直し
// （原文：12月の有馬記念条件を選んでも、中山レース場だけでなく京都レース場も有効になる。C-418）。
// ①の表は、距離・脚質・バ場の絞り込み（filterPredicateOf）に合わないスキルを出さない。そこへ「レースのレース場で発動しえないスキル」を足した。
// 判定は raceRejectsSkill のレース場の部分（raceVenueRejectsSkill）と同じ。レース場が決まっていないレースでは外さない。
// スキル名・レース名は検査の側に書かない（恒久ルール1。データのタグ・一覧の項目から引く）。
//  (1) raceVenueRejectsSkill: レース場のタグを持つスキルは、そのレース場でだけ false・別のレース場で true。タグの無いスキル・レース場が決まっていないレース・レースなしは false。
//      交流重賞の限定（getSkillVenueLimits）も同じ。raceRejectsSkill は、これが true なら必ず true
//  (2) ①の表（special.html の本育成編成）: レース場の決まったレースを選ぶと、レース場のタグを持つ行はそのレース場のものだけが残る。
//      同じレースのレース場だけ外した形（venue: null）との差は、外れたレース場の行だけ。レース場の無いレースでは全部残る・レースなしに戻すと元どおり
// 壊して NG になることの確かめ: 環境変数 T231_BREAK=pred を付けて回すと、①の判定からレース場を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register231() で呼ばれる（塊の見出しはすべて「T231」で始まる。`npm run test:visual -- --only=T231`）。
import { reloadReady } from './lib/page-ready.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const ROSTER = { umaId: 'uma-0001', cardIds: ['card-0248', 'card-0249', 'card-0250', 'card-0251', 'card-0252', 'card-0253'], skillFilter: { distance: 'medium', style: 'senko', surface: 'turf' } };
// 壊した写し（T231_BREAK）: [ファイル, 直す前, 直した後]
const BREAKS = {
	pred: ['js/uma-skill-deck-core.js', 'if (venueOn && raceVenueRejectsSkill(s, race)) return false;', '']
};

export async function register231(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;
	const unexpected = (errors) => errors.filter((m) => !/Failed to load resource|status of 404|status of 500/.test(m));

	async function open() {
		const sp = await openPage(browser, base, 'special.html', { width: 375, height: 812 }, EMPTY);
		const page = sp.page;
		const br = BREAKS[process.env.T231_BREAK];
		if (br) await page.route('**/' + br[0] + '*', (route) => {
			const body = fs.readFileSync(path.join(REPO_ROOT, br[0]), 'utf8').replace(/\r\n/g, '\n');
			if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
			return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: body.replace(br[1], br[2]) });
		});
		await page.evaluate((roster) => {
			localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify(roster));
			localStorage.removeItem('umaSkillDeck:draftScope:special');
			localStorage.setItem('umaSkillDeck:stepTab', '0');
		}, ROSTER);
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('[data-act="notice-ok"]');
		await page.waitForSelector('#deck-roster-panel .usd-roster-grow[data-skill-id]', { timeout: 15000 });
		return sp;
	}
	/** レースを選ぶ（null で指定なし）→ ①の表に出ている行の id の並び */
	const rowsWith = async (page, race) => {
		await page.evaluate((r) => UmaSkillDeckCore.outside.setRace(r), race);
		await page.waitForTimeout(700);
		return page.evaluate(() => Array.from(document.querySelectorAll('#deck-roster-panel .usd-roster-grow[data-skill-id]')).map((e) => e.getAttribute('data-skill-id')));
	};

	await block('T231(1) raceVenueRejectsSkill: レース場のタグを持つスキルは、そのレース場でだけ使える（別のレース場では外す）。タグの無いスキル・レース場が決まっていないレース・レースなしでは外さない。交流重賞の限定も同じ', async () => {
		const sp = await open();
		const got = await sp.page.evaluate(() => {
			const C = UmaSkillDeckCore;
			const pool = C.taggedSkillPool();
			const venued = pool.filter((s) => (s.tags.trackVenue || []).length > 0);
			const plain = pool.filter((s) => (s.tags.trackVenue || []).length === 0 && !C.getSkillVenueLimits()[s.id]);
			const allVenues = Array.from(new Set(venued.flatMap((s) => s.tags.trackVenue)));
			let wrongIn = 0, wrongOut = 0, notImplied = 0;
			venued.forEach((s) => {
				const mine = s.tags.trackVenue;
				mine.forEach((v) => { if (C.raceVenueRejectsSkill(C.findSkill(s.id), { venue: v })) wrongIn++; });
				allVenues.filter((v) => mine.indexOf(v) === -1).forEach((v) => {
					const race = { venue: v };
					if (!C.raceVenueRejectsSkill(C.findSkill(s.id), race)) wrongOut++;
					if (!C.raceRejectsSkill(C.findSkill(s.id), race)) notImplied++;
				});
			});
			let plainRejected = 0;
			plain.forEach((s) => { allVenues.forEach((v) => { if (C.raceVenueRejectsSkill(C.findSkill(s.id), { venue: v })) plainRejected++; }); });
			const noVenue = venued.filter((s) => C.raceVenueRejectsSkill(C.findSkill(s.id), { venue: null }) || C.raceVenueRejectsSkill(C.findSkill(s.id), {}) || C.raceVenueRejectsSkill(C.findSkill(s.id), null)).length;
			const lim = C.getSkillVenueLimits();
			let limBad = 0, limCount = 0;
			Object.keys(lim).forEach((id) => {
				const sk = C.findSkill(id);
				if (!sk) return;
				limCount++;
				lim[id].forEach((v) => { if (C.raceVenueRejectsSkill(sk, { venue: v })) limBad++; });
				allVenues.filter((v) => lim[id].indexOf(v) === -1).forEach((v) => { if (!C.raceVenueRejectsSkill(sk, { venue: v })) limBad++; });
			});
			return { venued: venued.length, venues: allVenues.length, plain: plain.length, wrongIn, wrongOut, notImplied, plainRejected, noVenue, limCount, limBad };
		});
		assert(got.venued >= 10 && got.venues >= 3 && got.plain >= 100 && got.limCount >= 1
			&& got.wrongIn === 0 && got.wrongOut === 0 && got.notImplied === 0 && got.plainRejected === 0 && got.noVenue === 0 && got.limBad === 0,
			'T231 レース場の判定: 自分のレース場では外さない・ほかのレース場では外す・タグの無いスキルと「レース場なし」のレースでは外さない', got);
		await sp.ctx.close();
	});

	await block('T231(2) ①の表: レース場の決まったレースを選ぶと、そのレース場で使えないレース場のスキルの行は出ない（使えるものと、レース場のタグの無い行は残る）。レース場の無いレースでは全部残る・指定なしに戻すと元どおり', async () => {
		const sp = await open();
		const page = sp.page;
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e.message)));
		const base0 = await rowsWith(page, null);
		// 行の id → { v: レース場のタグ, lim: 交流重賞の限定 }（レースによって出る行が変わるので、出てきた行ごとに引く）
		const tagCache = {};
		const learn = async (ids) => {
			const need = ids.filter((id) => !tagCache[id]);
			if (need.length === 0) return;
			const got = await page.evaluate((list) => { const C = UmaSkillDeckCore; const lim = C.getSkillVenueLimits(); return Object.fromEntries(list.map((id) => [id, { v: ((C.getSkillTags(id) || {}).trackVenue || []), lim: lim[id] || null }])); }, need);
			Object.assign(tagCache, got);
		};
		await learn(base0);
		const info = { tags: tagCache, races: await page.evaluate(() => (UmaSkillDeckCore.getUpcomingRaces() || []).filter((r) => r.selectable !== false)) };
		const venueRows = base0.filter((id) => info.tags[id].v.length > 0);
		const venueSet = new Set(info.races.filter((r) => r.venue).map((r) => r.venue));
		assert(venueRows.length >= 2 && info.races.some((r) => r.venue) && info.races.some((r) => !r.venue),
			'T231 前提: ①の表にレース場のスキルの行が2つ以上ある・レース場の決まったレースと決まっていないレースが一覧にある', { base: base0.length, venueRows, venues: Array.from(venueSet) });
		// 期待: 行の id の並び（レース場だけを外した形に対して、外れるものだけを引く）
		const rejects = (id, venue) => (info.tags[id].v.length > 0 && info.tags[id].v.indexOf(venue) === -1) || (info.tags[id].lim && info.tags[id].lim.indexOf(venue) === -1);
		let keptVenueRows = 0;   // T246: レースを選んでも残るレース場の行の数（全レースの合計）。レースによっては0件が正しいので、合計で前提を見る
		for (const r of info.races.filter((x) => x.venue)) {
			const without = await rowsWith(page, Object.assign({}, r, { venue: null }));
			const withV = await rowsWith(page, r);
			await learn(without.concat(withV));
			const expected = without.filter((id) => !rejects(id, r.venue));
			const dropped = without.filter((id) => !withV.includes(id));
			const mine = withV.filter((id) => info.tags[id] && info.tags[id].v.length > 0);
			const wrong = mine.filter((id) => info.tags[id].v.indexOf(r.venue) === -1);
			keptVenueRows += mine.length - wrong.length;
			assert(JSON.stringify(withV) === JSON.stringify(expected) && wrong.length === 0,
				'T231 ①の表（レース場: ' + r.venue + '）: レース場のタグを持つ行はこのレース場のものだけ・外れるのはほかのレース場の行だけ', { race: r.id, droppedCount: dropped.length, dropped: dropped.filter((id) => !rejects(id, r.venue)), mine, expectedCount: expected.length, gotCount: withV.length });
		}
		assert(keptVenueRows > 0, 'T231 前提: レース場の決まったレースのどれかで、そのレース場の行が残る（「残る行はこのレース場のものだけ」が空振りしていない）', { kept: keptVenueRows, venues: Array.from(venueSet) });
		// この表にレース場の行が実際に外れるレースが少なくとも1つあること（検査が素通りしない）
		let anyDrop = false;
		for (const r of info.races.filter((x) => x.venue)) {
			const withV = await rowsWith(page, r);
			await learn(withV);
			if (venueRows.some((id) => !withV.includes(id))) anyDrop = true;
		}
		assert(anyDrop, 'T231 ①の表: レース場の決まったレースを選ぶと、レース場の行が実際に減るレースがある（検査が素通りしていない）', { venueRows });
		for (const r of info.races.filter((x) => !x.venue)) {
			const rows = await rowsWith(page, r);
			const rowsNoRace = await rowsWith(page, null);
			assert(venueRows.every((id) => rows.includes(id)) && rowsNoRace.length === base0.length,
				'T231 ①の表（レース場の無いレース ' + r.id + '）: レース場の行は全部残る。指定なしに戻すと元どおり', { got: rows.length, back: rowsNoRace.length, base: base0.length });
		}
		assert(unexpected(errors).length === 0, 'T231 ①の表: 描き直しで例外が出ない', unexpected(errors));
		await sp.ctx.close();
	});
}
