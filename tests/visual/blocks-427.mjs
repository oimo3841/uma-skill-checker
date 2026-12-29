// T427（2026-12-29）の検査。UmaStar ①（本育成編成）でレースを選んだとき、そのレースで発動しえないスキル（左回りのレースの右回り○など）が「取得」に数えられていた直し。
// ①の絞り込み（filterPredicateOf）は、②の追加・オススメサポと同じ raceRejectsSkill を使う（回り・季節・天気・バ場状態・時間帯・コースの形・特殊ルール・レース場）。
// スキル名・レース名は検査の側に書かない（恒久ルール1。データのタグ・一覧の項目から引く）。
// 壊して NG になることの確かめ: 環境変数 T427_BREAK=pred を付けて回すと、①の判定から回りを外した写しを配る。
// run-smoke.mjs の末尾から register427() で呼ばれる。
import { reloadReady } from './lib/page-ready.mjs';

const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const DIRECTIONS = ['right_turn', 'left_turn'];
const BREAKS = {
	pred: ['js/uma-skill-deck-core.js', 'if (raceOn && raceRejectsSkill(s, race)) return false;', '']
};

export async function register427(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;

	// 回りのタグを持つスキルを、練習のヒントに持つカードを集めた編成（左右の両方が入るように選ぶ）
	function rosterWithBothDirections() {
		const cards = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/support-cards.json'), 'utf8')).entries;
		const master = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'uma-skill-deck-skills.json'), 'utf8'));
		const list = master.skills || master.entries || master;
		const tagged = (v) => new Set(list.filter((s) => ((s.tags && s.tags.environment) || []).indexOf(v) !== -1).map((s) => String(s.id)));
		const picked = [];
		DIRECTIONS.forEach((v) => {
			const ids = tagged(v);
			const c = cards.find((x) => picked.every((p) => p.charaName !== x.charaName) && (x.hintSkills || []).some((h) => ids.has(h.skillId)));
			if (c) picked.push(c);
		});
		return { umaId: 'uma-0001', cardIds: picked.map((c) => c.id), skillFilter: {} };
	}

	await block('T427(1) ①の表: 回りの決まったレースを選ぶと、反対の回りのスキルは取得の行に出ない（同じ回り・回りのタグの無い行は残る）。回りの無いレースと指定なしでは全部残る', async () => {
		const sp = await openPage(browser, base, 'special.html', { width: 375, height: 812 }, EMPTY);
		const page = sp.page;
		const br = BREAKS[process.env.T427_BREAK];
		if (br) await page.route('**/' + br[0] + '*', (route) => {
			const body = fs.readFileSync(path.join(REPO_ROOT, br[0]), 'utf8').replace(/\r\n/g, '\n');
			if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
			return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: body.replace(br[1], br[2]) });
		});
		await page.evaluate((roster) => {
			localStorage.setItem('umaSkillDeck:draftRoster:special', JSON.stringify(roster));
			localStorage.removeItem('umaSkillDeck:draftScope:special');
			localStorage.setItem('umaSkillDeck:stepTab', '0');
		}, rosterWithBothDirections());
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('[data-act="notice-ok"]');
		await page.waitForSelector('#deck-roster-panel .usd-roster-grow[data-skill-id]', { timeout: 15000 });

		const rowsWith = async (race) => {
			await page.evaluate((r) => UmaSkillDeckCore.outside.setRace(r), race);
			await page.waitForTimeout(700);
			return page.evaluate((dirs) => Array.from(document.querySelectorAll('#deck-roster-panel .usd-roster-grow[data-skill-id]')).map((e) => {
				const id = e.getAttribute('data-skill-id');
				const sk = UmaSkillDeckCore.findSkill(id);
				const v = ((sk && sk.tags && sk.tags.environment) || []).filter((x) => dirs.indexOf(x) !== -1);
				return { id: id, dir: v.length === 1 ? v[0] : null };
			}), DIRECTIONS);
		};
		const all = await rowsWith(null);
		const count = (rows, d) => rows.filter((r) => r.dir === d).length;
		assert(DIRECTIONS.every((d) => count(all, d) > 0), 'T427 前提: 指定なしの①の表に、右回りと左回りのスキルの行がある', all.filter((r) => r.dir));
		// レース場などほかの条件が混ざらないように、回りだけを持つ作りの行で比べる
		for (const d of DIRECTIONS) {
			const got = await rowsWith({ id: 't427-' + d, name: 't427', direction: d });
			const want = all.filter((r) => r.dir === null || r.dir === d).map((r) => r.id).join(',');
			assert(got.map((r) => r.id).join(',') === want, 'T427 ①の表: ' + d + ' のレースでは、反対の回りの行だけが外れる', { got: got.filter((r) => r.dir), all: all.filter((r) => r.dir) });
		}
		const straight = await rowsWith({ id: 't427-none', name: 't427', surface: 'turf' });
		assert(count(straight, 'right_turn') > 0 && count(straight, 'left_turn') > 0, 'T427 ①の表: 回りの無いレースでは、回りのスキルは外れない', straight.filter((r) => r.dir));
		const back = await rowsWith(null);
		assert(back.map((r) => r.id).join(',') === all.map((r) => r.id).join(','), 'T427 ①の表: 指定なしに戻すと元どおり', { before: all.length, after: back.length });
		// 一覧の実データのレース: ①の行は、指定なしの行のうち②の判定（raceBlocksSkill）に当たらないものだけ（前段として残る白は数えない）
		const races = await page.evaluate(async () => { await UmaSkillDeckCore.loadUpcomingRaces(); return UmaSkillDeckCore.getUpcomingRaces().filter((r) => r.selectable !== false); });
		let dropped = 0;
		const kinds = new Set();
		for (const race of races) {
			const got = (await rowsWith(race)).map((r) => r.id);
			const bad = await page.evaluate(({ got, all, race }) => {
				const C = UmaSkillDeckCore;
				const out = all.filter((id) => got.indexOf(id) === -1);
				return { left: got.filter((id) => C.raceBlocksSkill(C.findSkill(id), race)), wrong: out.filter((id) => !C.raceBlocksSkill(C.findSkill(id), race)),
					envs: out.flatMap((id) => (C.findSkill(id).tags.environment || [])) };
			}, { got, all: all.map((r) => r.id), race });
			dropped += all.length - got.length;
			bad.envs.forEach((e) => kinds.add(e.split('_')[0]));
			assert(bad.left.length === 0 && bad.wrong.length === 0, 'T427 ①の表: 実データのレース ' + race.id + ' では、②で選べないスキルの行だけが外れる', bad);
		}
		assert(races.length >= 3 && dropped > 0 && kinds.has('season'), 'T427 前提: 実データのレースで行が外れ、季節の条件も含まれる', { races: races.length, dropped, kinds: Array.from(kinds) });
		// 保存したレースのまま開き直しても同じ
		const race = races.find((r) => r.venue);
		const beforeReload = (await rowsWith(race)).map((r) => r.id).join(',');
		await reloadReady(page);
		for (let i = 0; i < 3; i++) if (await page.isVisible('#ui-notice').catch(() => false)) await page.click('[data-act="notice-ok"]');
		await page.waitForSelector('#deck-roster-panel .usd-roster-grow[data-skill-id]', { timeout: 15000 });
		await page.waitForTimeout(1000);
		const afterReload = await page.evaluate(() => Array.from(document.querySelectorAll('#deck-roster-panel .usd-roster-grow[data-skill-id]')).map((e) => e.getAttribute('data-skill-id')).join(','));
		assert(afterReload === beforeReload, 'T427 ①の表: 開き直しても同じ行', { beforeReload, afterReload });
		await sp.ctx.close();
	});
}
