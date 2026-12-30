// T433（2026-12-30）の検査。特殊ルール「デバフなし」で外すのは data/race-rule-skills.json の対象の一覧だけ。
// 直す前は効果タイプ（デバフ・掛かり時間）のタグで外していて、対象でない進化スキルが外れ、タグの無い対象が残っていた。
// スキル名は検査の側に書かない（恒久ルール1。データの一覧・タグから引く）。
// 壊して NG になることの確かめ: 環境変数 T433_BREAK=rule を付けて回すと、タグで外す前の判定に戻した写しを配る。
// 直す前と後の一覧が要るときは T433_DUMP=<出力の JSON> を付ける。
// run-smoke.mjs の末尾から register433() で呼ばれる。
const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };
const BREAKS = {
	rule: ['js/uma-skill-deck-core.js', 'return !!(banned && banned.has(skill.id));',
		"return !!(race.rule && (tags.effect || []).some(x => x === 'debuff' || x === 'temptation_time'));"]
};

export async function register433(env) {
	const { block, assert, browser, base, openPage, fs, path, REPO_ROOT } = env;

	await block('T433 デバフなし: 対象の一覧のスキルだけが外れる（①・②の判定・オススメサポ・進化先）。対象でない進化スキルと固有スキルは残る', async () => {
		const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
		const banned = readJson('data/race-rule-skills.json').rules.no_debuff.skills;
		const master = readJson('uma-skill-deck-skills.json').skills, ext = readJson('data/extended-skills.json').entries;
		const ids = master.concat(ext).map((s) => String(s.id));
		const evolved = Array.from(new Set(readJson('data/skill-evolutions.json').entries.flatMap((e) => e.evolvedSkillIds)));
		const sp = await openPage(browser, base, 'special.html', { width: 375, height: 812 }, EMPTY);
		const page = sp.page;
		const br = BREAKS[process.env.T433_BREAK];
		if (br) {
			await page.route('**/' + br[0] + '*', (route) => {
				const body = fs.readFileSync(path.join(REPO_ROOT, br[0]), 'utf8').replace(/\r\n/g, '\n');
				if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
				return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: body.replace(br[1], br[2]) });
			});
			await page.reload();
		}
		await page.waitForFunction(() => typeof UmaSkillDeckCore !== 'undefined');
		const got = await page.evaluate(async ({ banned, ids, evolved }) => {
			const C = UmaSkillDeckCore;
			await C.loadMasterSkills(); await C.loadTrainingSources(false); await C.loadSkillEvolutions(); await C.loadUpcomingRaces(false);
			const race = C.getUpcomingRaces().find((r) => r.rule === 'no_debuff' && r.selectable !== false);
			const free = Object.assign({}, race, { rule: null });
						const tagged = (s) => ((s.tags && s.tags.effect) || []).some((v) => v === 'debuff' || v === 'temptation_time');
			const names = (list) => list.map((id) => [id, C.findSkill(id).name]);
			const by = (test) => {
				const before = [], after = [];
				ids.forEach((id) => {
					const s = C.findSkill(id);
					const other = test(s, free);
					if (other || tagged(s)) before.push(id);
					if (test(s, race)) after.push(id);
				});
				return { kept: names(before.filter((id) => after.indexOf(id) === -1)), dropped: names(after.filter((id) => before.indexOf(id) === -1)), after };
			};
			const block = by((s, r) => C.raceBlocksSkill(s, r));
			const evo = evolved.filter((id) => tagged(C.findSkill(id)));
			const pop = (r) => C.outside.populationOf({ race: r, outsideOptions: { exclude: {} } });
			const popNew = pop(race), popFree = pop(free);
			const popBefore = popFree.ids.filter((id) => !tagged(C.findSkill(id)));
			return {
				race: race.id,
				missing: banned.filter((b) => !C.findSkill(b.skillId) || C.findSkill(b.skillId).name !== b.name),
				notBlocked: banned.filter((b) => !C.raceRejectsSkill(C.findSkill(b.skillId), race)).map((b) => b.name),
				otherRule: ids.filter((id) => !banned.some((b) => b.skillId === id) && C.raceRejectsSkill(C.findSkill(id), race) && !C.raceRejectsSkill(C.findSkill(id), free)),
				withoutRule: banned.filter((b) => C.raceRejectsSkill(C.findSkill(b.skillId), free)).length,
				popBanned: popNew.ids.filter((id) => banned.some((b) => b.skillId === id)),
				keptTagged: block.kept.length,
				lists: {
					block: { kept: block.kept, dropped: block.dropped },
					evolvedKept: names(evo.filter((id) => !C.raceRejectsSkill(C.findSkill(id), race))),
					outside: { kept: names(popNew.ids.filter((id) => popBefore.indexOf(id) === -1)), dropped: names(popBefore.filter((id) => popNew.ids.indexOf(id) === -1)) }
				}
			};
		}, { banned, ids, evolved });
		if (process.env.T433_DUMP) fs.writeFileSync(process.env.T433_DUMP, JSON.stringify(got, null, 1));
		assert(banned.length === 50 && got.missing.length === 0, 'T433 対象の一覧の id と名前が収録データと合う', got.missing);
		assert(got.notBlocked.length === 0 && got.popBanned.length === 0, 'T433 対象はすべて外れ、オススメサポの母集団に入らない', { notBlocked: got.notBlocked, popBanned: got.popBanned });
		assert(got.otherRule.length === 0, 'T433 特殊ルールで外れるのは対象だけ', got.otherRule);
		assert(got.withoutRule === 0, 'T433 特殊ルールの無いレースでは、対象も外れない', got.withoutRule);
		assert(got.lists.evolvedKept.length > 0, 'T433 進化先: デバフのタグの進化スキルは、進化先の判定（raceRejectsSkill）で外れない', got.lists.evolvedKept);
		assert(got.keptTagged > 0, 'T433 前提: デバフのタグがあり対象でないスキルが残る（空振りでない）', got.keptTagged);
		await sp.ctx.close();
	});
}
