// 文字正規化（js/common.js の CHAR_CONFUSION_MAP / HOMOGLYPH_MAP）の安全確認と、
// exam.html の組み込み135種（ID と名前の組）がマスターと食い違っていないかの見張り。
//
// 1. 正規化の安全確認
//   これらのマップは normalizeText() を通じて「OCRの読み取り結果」だけでなく
//   「スキル名そのもの」にも適用される。そのため、誤読対策のつもりで足した1文字が
//   別々のスキル名を同じ文字列に潰してしまうと、恒久的な誤検出になる。
//   CHAR_CONFUSION_MAP に追記したとき、およびスキルマスタ(uma-skill-deck-skills.json)を
//   更新したときは必ずこれを走らせること。common.js の各エントリのコメントにある
//   「マスタ更新時に再確認すること」を自動化したもの。
//
// 2. exam.html の組み込み135種の整合（2026-09-11・第2段階 手順1で追加）
//   exam.html は各スキルを { id: マスターID, name: exam の表示名 } で持つ。名前を
//   マスターから引かずに exam 内へ残しているため（表記を変えないため・単体で動くため）、
//   「exam の名前」と「マスターの名前」の二重持ちになる。ここでは
//     - 135件すべての id がマスターに存在し、normalizeText(exam の名前) === normalizeText(マスターの名前)
//       （2026-11-10・DA01: 既定を「効率 4.40 以上」の134種にして、マスターに無い拡張スキル〔ex- の id〕が入った。
//        ex- の id は data/extended-skills.json にあり、名前が一致することを見る）
//     - sp70緑 17・緑59 59・実質53 の件数、sp70緑 ⊂ 緑59 ⊂ 135
//     - 目覚めペア6組の ID がマスター 440〜445 と対応元（1, 2, 17〜20）に一致
//   を見る。exam の名前とマスターが食い違ったら落ちる。
//
// 3. 対象スキルの範囲（軸1）・シナリオ因子（軸2）・遺伝子（軸3）の整合
//   exam.html は 135種の足し引き（対象拡張の5種 EXPANDED_EXTRA_SKILL_LIST ／
//   絞り込みで外す12種 CURATED_EXCLUDED_IDS）と、シナリオ因子24種
//   （SCENARIO_INHERITANCE_FACTORS）・遺伝子10種（APTITUDE_GENES）を持つ。ここでは
//     - 足す5種の id がマスターにあり、normalizeText 後の名前が一致し、135種と重ならない
//     - 外す12種の id がすべて135種にあり、重複が無い
//     - シナリオ因子の写しが正本（data/scenario-inheritance-factors.json）と
//       1文字も違わない（並び・件数も同じ）
//     - 遺伝子の写しが正本（data/aptitude-genes.json）と 1文字も違わない（同上。段F）
//
// 4. 追加カタログ（data/）と uma-skill-deck-core.js の整合
//   正本の写しは exam.html（名前だけ）と core.js（id＋名前）の2か所にある。
//   3者がズレると、Deck 側で名前を解決できなくなったり、保存済みの比較シートが
//   行を見失ったりする。ここでは
//     - core の組み込みの写しが正本と 1文字も違わない（id・名前・並び・件数）
//     - id が一意で、マスターのID（1〜445）と衝突しない
//     - Deck 側で全件が findSkill() で引け、名前から同じ id へ解決する
//     - 「条件でスキルを検索」の母集団に入るのは、追加カタログのうちタグが付いたものだけ
//       （段1b で変わった。それまでは追加カタログを1件も入れていなかった）
//   を見る。Deck のページは http で開く（file:// だと JSON のフェッチが CORS で
//   落ちて組み込みの写しに落ち、正本との突き合わせにならないため）。
//     - シナリオ因子どうし・シナリオ因子とスキル名が、normalizeText 後に衝突しない
//     - 3つのモードの種数（135 / 140 / 123。2026-11-30 までは 134 / 139 / 122・2026-11-10 までは 133 / 138 / 121。2026-11-30〔DA06〕の 136 / 141 / 124 は、2026-12-01〔DA08・C-433〕に 閃脚気鋭・破 を既定から外して戻った）
//   を見る。
//
// 使い方:
//   npm run test:norm
//
// 衝突・食い違いが1件でもあれば exit 1。

import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startServer } from '../visual/lib/serve.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const master = JSON.parse(await fs.readFile(path.join(ROOT, 'uma-skill-deck-skills.json'), 'utf-8'));
const deckSkills = (master.skills || master).map((s) => ({ id: String(s.id), name: s.name }));
const deckNames = deckSkills.map((s) => s.name);
/** 拡張スキル（ex- の id）。exam の既定にマスターに無いスキルが入ったので、その名前の照合に使う（2026-11-10・DA01） */
const extendedSkills = (JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'extended-skills.json'), 'utf-8')).entries || []).map((e) => ({ id: String(e.id), name: e.name }));

/** シナリオ因子の正本。exam.html が持つのはこの写し（file:// でも動かすため） */
const scenarioFile = path.join(ROOT, 'data', 'scenario-inheritance-factors.json');
const scenarioMaster = JSON.parse(await fs.readFile(scenarioFile, 'utf-8'));
const raceMasterEntries = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'race-factors.json'), 'utf-8')).entries || [];
// L'Arc の個別の因子（data/race-factors.json の kind: 'scenario'）は、after の因子のすぐ後ろに並ぶ
const scenarioMasterEntries = (scenarioMaster.entries || []).flatMap((e) => [e].concat(raceMasterEntries.filter((r) => r.kind === 'scenario' && r.after === e.id)));
const scenarioMasterNames = scenarioMasterEntries.map((f) => f.name);
const scenarioMasterIds = (scenarioMaster.entries || []).map((f) => f.id);

/** 遺伝子の正本。exam.html が持つのはこの写し（シナリオ因子とまったく同じ扱い。段F） */
const geneFile = path.join(ROOT, 'data', 'aptitude-genes.json');
const geneMaster = JSON.parse(await fs.readFile(geneFile, 'utf-8'));
const geneMasterNames = (geneMaster.entries || []).map((g) => g.name);
// レース因子（T407）。exam.html の RACE_FACTORS が写しを持つ
// kind: 'other' は「その他因子」。exam.html は2つの並び（RACE_FACTORS・OTHER_FACTORS）を持つ
const raceMasterNames = raceMasterEntries.filter((r) => !r.kind).concat(raceMasterEntries.filter((r) => r.kind === 'other')).map((r) => r.name);

/** 目覚めペアの期待値（マスターID）。目覚め → 対応元 */
const EXPECTED_AWAKENING_PAIRS = {
	'441': '1',  // 右回りの目覚め → 右回り○
	'440': '2',  // 左回りの目覚め → 左回り○
	'442': '17', // 春の目覚め → 春ウマ娘○
	'443': '18', // 夏の目覚め → 夏ウマ娘○
	'444': '19', // 秋の目覚め → 秋ウマ娘○
	'445': '20', // 冬の目覚め → 冬ウマ娘○
};

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(pathToFileURL(path.join(ROOT, 'exam.html')).href, { waitUntil: 'load' });

const report = await page.evaluate(({ deckSkills, deckNames, scenarioMasterNames, geneMasterNames, raceMasterNames, extendedSkills }) => {
	function collisionsIn(names) {
		const byNorm = {};
		names.forEach((n) => {
			const k = normalizeText(n);
			(byNorm[k] = byNorm[k] || []).push(n);
		});
		return Object.keys(byNorm)
			.filter((k) => new Set(byNorm[k]).size > 1)
			.map((k) => ({ norm: k, names: Array.from(new Set(byNorm[k])) }));
	}

	// スキル名の中に実際に現れるマップのキー = 「スキル名側も書き換わる」危険なエントリ。
	function riskyKeys(names) {
		const joined = names.join('');
		const hits = [];
		[['CHAR_CONFUSION_MAP', CHAR_CONFUSION_MAP], ['HOMOGLYPH_MAP', HOMOGLYPH_MAP]].forEach(([label, map]) => {
			Object.keys(map).forEach((k) => {
				if (joined.indexOf(k) !== -1) hits.push({ map: label, from: k, to: map[k] });
			});
		});
		return hits;
	}

	const examNames = EXAM_SKILL_LIST.map((s) => s.name);
	const masterById = {};
	deckSkills.forEach((s) => { masterById[s.id] = s.name; });
	// 既定の対象の名前の引き先: マスターの id はマスター、ex- の id は拡張スキル（2026-11-10・DA01）
	const extById = {};
	extendedSkills.forEach((s) => { extById[s.id] = s.name; });
	const refName = (id) => (/^ex-/.test(id) ? extById[id] : masterById[id]);

	// ID と名前の組がマスター（ex- は拡張スキル）と合っているか
	const idProblems = [];
	EXAM_SKILL_LIST.forEach((s, i) => {
		const m = refName(s.id);
		if (m === undefined) idProblems.push({ index: i + 1, id: s.id, name: s.name, problem: 'マスター（ex- は拡張スキル）に無いID' });
		else if (normalizeText(m) !== normalizeText(s.name)) idProblems.push({ index: i + 1, id: s.id, name: s.name, master: m, problem: '正規化後の名前が不一致' });
	});
	const examIds = EXAM_SKILL_LIST.map((s) => s.id);
	const examIdSet = new Set(examIds);
	const green = new Set(GREEN_59_IDS);
	const equivalence = new Set(GREEN_59_IDS.map((id) => AWAKENING_PAIR_MAP[id] || id));

	return {
		version: COMMON_JS_VERSION,
		deck: { size: deckNames.length, collisions: collisionsIn(deckNames), risky: riskyKeys(deckNames) },
		exam: { size: examNames.length, collisions: collisionsIn(examNames), risky: riskyKeys(examNames) },
		ids: {
			size: EXAM_SKILL_LIST.length,
			uniqueIds: new Set(examIds).size,
			uniqueNames: new Set(examNames).size,
			problems: idProblems,
			// examSkillId() は normalizeText 後で引くので、マスター表記からも同じIDに着くこと
			lookupViaMasterName: EXAM_SKILL_LIST.filter((s) => examSkillId(refName(s.id) || '') !== s.id).map((s) => s.id),
			// マスターに無い id（拡張スキル）の数。いまは 狼煙を上げて（ex-1700）と 閃脚気鋭・序（ex-1714。2026-11-30）の2件。閃脚気鋭・破（ex-1731）は 2026-11-30〔DA06〕に入り、2026-12-01〔DA08・C-433〕に外した
			extIds: EXAM_SKILL_LIST.filter((s) => /^ex-/.test(s.id)).map((s) => s.id),
			sp70: SP70_GREEN_17_IDS.length,
			green59: GREEN_59_IDS.length,
			green59Unique: green.size,
			equivalenceMax: GREEN_59_EQUIVALENCE_MAX,
			equivalenceMaxRecomputed: equivalence.size,
			sp70NotInGreen: SP70_GREEN_17_IDS.filter((id) => !green.has(id)),
			greenNotInExam: GREEN_59_IDS.filter((id) => !examIdSet.has(id)),
			pairs: Object.assign({}, AWAKENING_PAIR_MAP),
		},
		scope: {
			// 対象拡張で足す5種
			extras: EXPANDED_EXTRA_SKILL_LIST.map((s) => ({ id: s.id, name: s.name })),
			extraProblems: EXPANDED_EXTRA_SKILL_LIST.map((s) => {
				const m = masterById[s.id];
				if (m === undefined) return { id: s.id, name: s.name, problem: 'マスターに無いID' };
				if (normalizeText(m) !== normalizeText(s.name)) return { id: s.id, name: s.name, master: m, problem: '正規化後の名前が不一致' };
				if (examIdSet.has(s.id)) return { id: s.id, name: s.name, problem: '既に135種にある' };
				return null;
			}).filter(Boolean),
			// 絞り込みで外す12種
			curatedSize: CURATED_EXCLUDED_IDS.length,
			curatedUnique: new Set(CURATED_EXCLUDED_IDS).size,
			curatedNotInExam: CURATED_EXCLUDED_IDS.filter((id) => !examIdSet.has(id)),
			curatedNames: CURATED_EXCLUDED_IDS.map((id) => EXAM_NAME_BY_ID[id] || null),
			// 3つのモードの種数（軸2 OFF の状態）
			counts: {
				default: scopeBaseNames('default').length,
				expanded: scopeBaseNames('expanded').length,
				curated: scopeBaseNames('curated').length,
			},
			// シナリオ因子（写し vs 正本）
			factorSize: SCENARIO_INHERITANCE_FACTORS.length,
			factorMismatch: (function () {
				const a = SCENARIO_INHERITANCE_FACTORS, b = scenarioMasterNames;
				if (a.length !== b.length) return [{ problem: '件数が違う', 写し: a.length, 正本: b.length }];
				return a.map((n, i) => (n === b[i] ? null : { index: i, 写し: n, 正本: b[i] })).filter(Boolean);
			})(),
			factorCollisions: collisionsIn(SCENARIO_INHERITANCE_FACTORS),
			// シナリオ因子とスキル名（135＋5）が正規化後にぶつかると、
			// どちらか一方が常にもう一方として検出されることになる
			factorVsSkill: (function () {
				const skillNorms = {};
				EXAM_SKILL_LIST.concat(EXPANDED_EXTRA_SKILL_LIST).forEach((s) => { skillNorms[normalizeText(s.name)] = s.name; });
				return SCENARIO_INHERITANCE_FACTORS
					.filter((n) => skillNorms[normalizeText(n)])
					.map((n) => ({ factor: n, skill: skillNorms[normalizeText(n)] }));
			})(),
			// シナリオ因子は白スキルのIDを持たない（sp70緑・緑59種の集計に混ざらない）
			factorWithSkillId: SCENARIO_INHERITANCE_FACTORS.filter((n) => examSkillId(n) !== null),

			// 遺伝子（軸3・段F）。シナリオ因子とまったく同じ4本を見る。
			geneSize: APTITUDE_GENES.length,
			geneMismatch: (function () {
				const a = APTITUDE_GENES, b = geneMasterNames;
				if (a.length !== b.length) return [{ problem: '件数が違う', 写し: a.length, 正本: b.length }];
				return a.map((n, i) => (n === b[i] ? null : { index: i, 写し: n, 正本: b[i] })).filter(Boolean);
			})(),
			geneCollisions: collisionsIn(APTITUDE_GENES),
			// 遺伝子とスキル名（135＋5）が正規化後にぶつかると、
			// どちらか一方が常にもう一方として検出されることになる
			geneVsSkill: (function () {
				const skillNorms = {};
				EXAM_SKILL_LIST.concat(EXPANDED_EXTRA_SKILL_LIST).forEach((s) => { skillNorms[normalizeText(s.name)] = s.name; });
				return APTITUDE_GENES
					.filter((n) => skillNorms[normalizeText(n)])
					.map((n) => ({ gene: n, skill: skillNorms[normalizeText(n)] }));
			})(),
			// 遺伝子は白スキルのIDを持たない（sp70緑・緑59種の集計に混ざらない）
			geneWithSkillId: APTITUDE_GENES.filter((n) => examSkillId(n) !== null),
			// 遺伝子とシナリオ因子が正規化後にぶつからないこと（別カテゴリなので混ざってはいけない）
			geneVsFactor: APTITUDE_GENES.filter((n) => SCENARIO_FACTOR_NORM_SET.has(normalizeText(n))),

			// レース因子（T407）: 写しの一致・互いの衝突・マスターとほかの因子との衝突
			raceSize: RACE_AND_OTHER_FACTORS.length,
			raceMismatch: JSON.stringify(RACE_AND_OTHER_FACTORS) === JSON.stringify(raceMasterNames) ? [] : RACE_AND_OTHER_FACTORS.filter((n, i) => n !== raceMasterNames[i]).concat([RACE_AND_OTHER_FACTORS.length, raceMasterNames.length]),
			raceCollisions: collisionsIn(RACE_AND_OTHER_FACTORS),
			raceVsOther: (function () {
				const other = new Set(deckNames.concat(extendedSkills.map((s) => s.name || s), SCENARIO_INHERITANCE_FACTORS, APTITUDE_GENES).map((n) => normalizeText(n)));
				return RACE_AND_OTHER_FACTORS.filter((n) => other.has(normalizeText(n)));
			})(),
		},
	};
}, { deckSkills, deckNames, scenarioMasterNames, geneMasterNames, raceMasterNames, extendedSkills });

/* --- 追加カタログ（Deck 側）。core.js を読むページを http で開いて見る --- */
const server = await startServer(0);
const deckPage = await browser.newPage();
deckPage.on('pageerror', (e) => console.error('[pageerror:deck]', e.message));
await deckPage.goto(server.base + '/uma-skill-deck.html', { waitUntil: 'load' });
await deckPage.waitForFunction(() => window.UmaSkillDeckCore
	&& UmaSkillDeckCore.getMasterSkills().length > 0
	&& UmaSkillDeckCore.getExtraCatalog().length > 0, null, { timeout: 15000 });

/* 追加カタログは1カテゴリとは限らないので、**カテゴリの顔ぶれは core から受け取り**、
   正本はそれぞれのファイルから読む（カテゴリ名もファイル名もここには書かない）。 */
const catalogSources = await deckPage.evaluate(() => window.UmaSkillDeckCore.getExtraCatalogSources());
const catalogWant = {};
for (const src of catalogSources) {
	const json = JSON.parse(await fs.readFile(path.join(ROOT, src.path), 'utf-8'));
	catalogWant[src.category] = json.entries || [];
}

/* T143（決定 560）: 検索に出さないスキル（T130・決定 497。継承できない）の id。検索の母集団の期待から外す。
   製品の一覧からではなく、データのファイルから読む（製品の読み込みを壊したときに期待も一緒に動かないように。test:master と同じ）。
   id は書き写さない（一覧が増えても期待が追いつく）。母集団・緑スキルの一覧の検査だけに使い、カタログの中身・名前の解決の検査には使わない。 */
const searchExcludedIds = (JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'search-excluded-skills.json'), 'utf-8')).entries || []).map((e) => String(e.skillId));

const catalogReport = await deckPage.evaluate(({ masterIds, wantByCategory, searchExcludedIds }) => {
	const C = window.UmaSkillDeckCore;
	const cat = C.getExtraCatalog();
	const masterIdSet = new Set(masterIds);
	const wantTotal = Object.keys(wantByCategory).reduce((n, k) => n + wantByCategory[k].length, 0);
	return {
		meta: C.getExtraCatalogMeta(),
		sources: C.getExtraCatalogSources(),
		size: cat.length,
		wantTotal: wantTotal,
		uniqueIds: new Set(cat.map((e) => e.id)).size,
		categories: Array.from(new Set(cat.map((e) => e.category))),
		// 読み込んだ中身が正本と一致するか（id・名前・並び）。カテゴリごとに突き合わせる。
		mismatch: (function () {
			const out = [];
			Object.keys(wantByCategory).forEach((category) => {
				const want = wantByCategory[category];
				const got = cat.filter((e) => e.category === category);
				if (got.length !== want.length) {
					out.push({ category: category, problem: '件数が違う', core: got.length, 正本: want.length });
					return;
				}
				got.forEach((e, i) => {
					if (e.id !== want[i].id || e.name !== want[i].name) {
						out.push({ category: category, index: i, core: e.id + '/' + e.name, 正本: want[i].id + '/' + want[i].name });
					}
				});
			});
			return out;
		})(),
		collidesWithMaster: cat.filter((e) => masterIdSet.has(e.id)).map((e) => e.id),
		// 全件が findSkill() で引け、kind にカテゴリが付く
		findProblems: cat.filter((e) => {
			const sk = C.findSkill(e.id);
			return !sk || sk.name !== e.name || sk.kind !== e.category;
		}).map((e) => e.id),
		// 名前 → 同じ id へ解決する（OCRツールから渡ってきた名前が当たるか）
		resolveProblems: cat.filter((e) => {
			const row = C.matchPastedSkillText(e.name).rows[0];
			return !row || row.kind !== 'exact' || row.matchedId !== e.id;
		}).map((e) => e.name),
		// 「条件でスキルを検索」の母集団に入るのは**タグが付いたものだけ**（段1b）。
		// タグを持たないものを入れると、matchesFilters() で空配列を「万能」と読む軸
		// （70セッション目・段5 のあとは 距離・脚質・効果タイプ の3軸）では
		// どの条件にも当たる扱いになり、その3軸で絞るかぎり一覧に居座る。
		// 対象は「タグ未設定の拡張スキル（tagsPending）」と「そもそもタグを持たない
		// カテゴリ（シナリオ因子）」の2種類だが、どちらも tags の有無だけで判定できるので、
		// **このテストにもカテゴリ名を書かない**（恒久ルール1）。
		// 両方向を見る ―― タグ付きが入っていない場合も、タグ無しが入っている場合も落とす。
		//
		// **【74セッション目・第2回の段1】`poolExcluded` を考慮するようにした。**
		// それまでは「タグを持つ ⇔ 母集団に居る」だけを見ていたので、**パッシブ（緑スキル）の
		// タグが付いた拡張スキルが来ると、仕様どおりに母集団から外れているのに落ちた**
		// （第2回では ◎スキルなどに `passive` が付く）。正しい期待は
		// **「タグを持ち、かつ `poolExcluded` の軸に値を持たないものが母集団に居る」**。
		// **軸のキーはここに書かない** ―― 製品の `isPoolExcluded()` と同じく `TAG_AXES` の
		// `poolExcluded` の印から判定する（恒久ルール1）。
		//
		// **【2026-09-25・C-91】検索に出してよい拡張スキルは、製品の一覧にあるものだけ。**
		// 一覧にない拡張スキルは、タグが付いていても母集団にも緑スキルの一覧にも出ない（期待どおり）。
		// 拡張スキルかどうかは `isReferableSkillId()`（収録データが参照してよい id＝マスターか拡張スキル）で見る
		// ―― カテゴリ名をここに書かないため。一覧そのものの突き合わせは `test:master` が自分の名簿で行う。
		pickerPoolProblems: (function () {
			C.openSkillPicker([], () => {});
			const ids = new Set(Array.from(document.querySelectorAll('[data-usd-el="skill-check"]')).map((el) => el.value));
			C.closeSkillPicker();
			const poolExcludedAxes = C.TAG_AXES.filter((a) => a.poolExcluded).map((a) => a.key);
			const excluded = (e) => poolExcludedAxes.some((k) => ((e.tags && e.tags[k]) || []).length > 0);
			const searchableIds = new Set(C.getSearchableExtendedSkillIds());
			// T143: 検索に出さないスキルの一覧（data/search-excluded-skills.json）にあるものも、検索に出さない
			const searchExcluded = new Set(searchExcludedIds);
			const searchable = (e) => (!C.isReferableSkillId(e.id) || searchableIds.has(e.id)) && !searchExcluded.has(e.id);
			return cat.filter((e) => {
				const want = !!e.tags && !excluded(e) && searchable(e);
				return want !== ids.has(e.id);
			}).map((e) => e.id + (e.tags
				? (!searchable(e) ? '（検索に出さないはずなのに居る）' : excluded(e) ? '（母集団から外れるはずなのに居る）' : '（タグ付きなのに母集団に無い）')
				: '（タグが無いのに母集団に居る）'));
		})(),
		/* **外れたぶんが「緑スキルを追加」の側に出ているか**（74セッション目・第2回の段1）。
		   母集団と緑スキルの一覧は表と裏で、**片方から外したものはもう片方に出る**が成り立たないと
		   「どこからも選べないスキル」が生まれる。上の検査だけだと「外れていること」しか見ないので、
		   **受け皿の側（画面に実際に並ぶ行）**をここで見る。 */
		passiveListProblems: (function () {
			const poolExcludedAxes = C.TAG_AXES.filter((a) => a.poolExcluded).map((a) => a.key);
			const excluded = (e) => poolExcludedAxes.some((k) => ((e.tags && e.tags[k]) || []).length > 0);
			const searchableIds = new Set(C.getSearchableExtendedSkillIds());
			const searchExcluded = new Set(searchExcludedIds);   // T143
			const searchable = (e) => (!C.isReferableSkillId(e.id) || searchableIds.has(e.id)) && !searchExcluded.has(e.id);   // C-91
			const want = cat.filter((e) => !!e.tags && excluded(e) && searchable(e)).map((e) => e.id);
			const notWanted = cat.filter((e) => !!e.tags && excluded(e) && !searchable(e)).map((e) => e.id);
			C.openPassiveSkillPicker([], () => {});
			const listed = new Set(Array.from(document.querySelectorAll('[data-usd-el="passive-check"]')).map((el) => el.value));
			C.closeSkillPicker();
			return { want: want.length, missing: want.filter((id) => !listed.has(id)), leaked: notWanted.filter((id) => listed.has(id)), listed: listed.size };
		})(),
		// 内訳（情報。検査には使わない）。タグ付けの進み具合がここに出る。
		pickerPoolCounts: (function () {
			const tagged = cat.filter((e) => !!e.tags).length;
			return { カタログ: cat.length, タグ付き: tagged, タグ無し: cat.length - tagged };
		})(),
	};
}, { masterIds: deckSkills.map((s) => s.id), wantByCategory: catalogWant, searchExcludedIds });

/* core の組み込みの写し（フェッチできない環境で使う最後の砦）も、正本と突き合わせる。
   上の検査は http で読めた中身を見るので、写しがズレていても気づけない。 */
const coreSrc = await fs.readFile(path.join(ROOT, 'js/uma-skill-deck-core.js'), 'utf-8');
const embeddedBlock = /const EMBEDDED_EXTRA_CATALOG = \{([\s\S]*?)\n\t\};/.exec(coreSrc);
/** カテゴリごとの組み込みの写し。写しを持たないカテゴリはキーごと現れない。 */
const embeddedByCategory = {};
if (embeddedBlock) {
	for (const m of embeddedBlock[1].matchAll(/(\w+)\s*:\s*\[([\s\S]*?)\n\t\t\]/g)) {
		embeddedByCategory[m[1]] = [...m[2].matchAll(/\{\s*id:\s*'([^']+)',\s*name:\s*(?:'([^']*)'|"([^"]*)")\s*\}/g)]
			.map((x) => ({ id: x[1], name: x[2] !== undefined ? x[2] : x[3] }));
	}
}
/**
 * 組み込みの写しを**あえて持たない**カテゴリ。
 * 拡張スキルは件数が多く、写しを core.js に入れるとファイルが大きく膨らむので持たない（C-48 の7節）。
 * 代わりに、1件も読めなかったときは黙って進まずに知らせる（C-49）。
 * ここに無いカテゴリで写しが欠けていれば落とす ―― 新しいカテゴリを足した人に
 * 「写しを持たせるかどうか」を必ず1度考えさせるため。
 */
const CATEGORIES_WITHOUT_EMBEDDED_COPY = ['extendedSkill'];

// exam の①の一覧の表示の並び（2026-10-27）。exam は core を読まないので、並びを EXAM_REGISTRY_DISPLAY_ORDER に埋め込んでいる。
// 顔ぶれ（135種・広げる5種・シナリオ因子・遺伝子）と、data/skill-display-order.json の順と食い違わないことを見る
const displayOrderExam = await page.evaluate(() => ({
	order: typeof EXAM_REGISTRY_DISPLAY_ORDER === 'undefined' ? null : EXAM_REGISTRY_DISPLAY_ORDER.slice(),
	skills: EXAM_SKILL_LIST.concat(EXPANDED_EXTRA_SKILL_LIST).map((s) => ({ id: s.id, name: s.name })),
	listNames: EXAM_SKILL_LIST.map((s) => s.name),
	factors: SCENARIO_INHERITANCE_FACTORS.slice(), genes: APTITUDE_GENES.slice(),
}));
// 「L'Arc・精神力」の行をスキル「精神力」に数えない（js/ocr-page-shared.js の splitLongerFactorRows）。「精神力」だけの行は数える
const longerRows = await page.evaluate(() => {
	const line = (text, n) => ({ text: text, conf: 95, stars: n, rowKey: '0:' + n });
	const index = [{ raw: '精神力', norm: normalizeText('精神力') }];
	const split = (list) => splitLongerFactorRows(list, index, LARC_ITEM_FACTORS).map((l) => l.text);
	return { factor: split([line("L'Arc・精神力", 1)]), skill: split([line('精神力', 2)]), both: split([line("L'Arc・精神力", 1), line('精神力', 2)]), size: LARC_ITEM_FACTORS.length };
});

await browser.close();
await server.close();

console.log(`common.js 版: ${report.version}\n`);

let failed = 0;
for (const [label, r] of [
	['uma-skill-deck-skills.json', report.deck],
	['exam.html EXAM_SKILL_LIST', report.exam],
]) {
	console.log(`■ ${label} (${r.size}件)`);
	if (r.collisions.length === 0) {
		console.log('  ✓ 正規化後の衝突なし');
	} else {
		failed += r.collisions.length;
		console.log(`  ✗ 正規化後に同一文字列になるスキルが ${r.collisions.length} 組あります:`);
		for (const c of r.collisions) console.log(`    "${c.norm}" ← ${c.names.join(' / ')}`);
	}
	console.log(`  スキル名側も書き換わるマップのキー: ${r.risky.length}件`);
	for (const k of r.risky) console.log(`    ${k.map}: ${k.from} → ${k.to}`);
	console.log('');
}

function check(cond, label, detail) {
	if (!cond) failed++;
	console.log('  ' + (cond ? '✓ ' : '✗ ') + label + (detail !== undefined ? '  ' + JSON.stringify(detail) : ''));
}
const ids = report.ids;
console.log('■ exam.html の組み込み135種（ID と名前の組）とマスター（ex- は拡張スキル）の整合');
check(ids.size === 137 && ids.uniqueIds === 137 && ids.uniqueNames === 137,
	'137件・ID と名前に重複なし', { size: ids.size, uniqueIds: ids.uniqueIds, uniqueNames: ids.uniqueNames });
check(ids.problems.length === 0, '135件すべての id がマスター（ex- は拡張スキル）にあり、normalizeText 後の名前が一致', ids.problems);
check(ids.extIds.join() === 'ex-1700,ex-1735,ex-1736,ex-1714', 'マスターに無い id（拡張スキル）は ex-1700・ex-1735・ex-1736・ex-1714 の4件', ids.extIds);
check(ids.lookupViaMasterName.length === 0, 'マスター表記の名前からも examSkillId() で同じ id に着く', ids.lookupViaMasterName);
check(ids.sp70 === 17, 'sp70緑は17件', ids.sp70);
check(ids.green59 === 59 && ids.green59Unique === 59, '緑59種は59件（重複なし）', { green59: ids.green59, unique: ids.green59Unique });
check(ids.equivalenceMax === 53 && ids.equivalenceMaxRecomputed === 53, '緑59種の実質は53種', { page: ids.equivalenceMax, recomputed: ids.equivalenceMaxRecomputed });
check(ids.sp70NotInGreen.length === 0, 'sp70緑 ⊂ 緑59種', ids.sp70NotInGreen);
check(ids.greenNotInExam.length === 0, '緑59種 ⊂ 135種', ids.greenNotInExam);
const pairKeys = Object.keys(ids.pairs).sort();
const pairOk = pairKeys.length === 6 && pairKeys.every((k) => ids.pairs[k] === EXPECTED_AWAKENING_PAIRS[k]);
check(pairOk, '目覚めペア6組の ID がマスター 440〜445 と対応元（1, 2, 17〜20）に一致', ids.pairs);
const pairNames = {};
for (const [a, b] of Object.entries(ids.pairs)) pairNames[deckSkills.find((s) => s.id === a)?.name] = deckSkills.find((s) => s.id === b)?.name;
console.log('    ' + Object.entries(pairNames).map(([a, b]) => `${a} → ${b}`).join(' / '));
console.log('');

const scope = report.scope;
console.log('■ 対象スキルの範囲（軸1）と シナリオ因子（軸2）と 遺伝子（軸3）');
check(scope.extras.length === 5 && scope.extraProblems.length === 0,
	'対象拡張で足す5種が、マスターにあり・名前が一致し・135種と重ならない', scope.extraProblems);
console.log('    足す5種: ' + scope.extras.map((s) => `${s.name}(${s.id})`).join(' / '));
check(scope.curatedSize === 12 && scope.curatedUnique === 12,
	'絞り込みで外すのは12種（重複なし）', { size: scope.curatedSize, unique: scope.curatedUnique });
check(scope.curatedNotInExam.length === 0, '外す12種がすべて135種にある', scope.curatedNotInExam);
console.log('    外す12種: ' + scope.curatedNames.join(' / '));
check(scope.counts.default === 137 && scope.counts.expanded === 142 && scope.counts.curated === 125,
	'3つのモードの種数が 137 / 142 / 125', scope.counts);
check(scope.factorMismatch.length === 0,
	'exam.html のシナリオ因子が正本（data/scenario-inheritance-factors.json）と一致', scope.factorMismatch);
console.log(`    シナリオ因子: ${scope.factorSize}種`);
check(scope.factorCollisions.length === 0, 'シナリオ因子どうしが正規化後に衝突しない', scope.factorCollisions);
check(scope.factorVsSkill.length === 0, 'シナリオ因子とスキル名（135＋5）が正規化後に衝突しない', scope.factorVsSkill);
check(scope.factorWithSkillId.length === 0, 'シナリオ因子は白スキルのIDを持たない', scope.factorWithSkillId);
// 遺伝子（軸3・段F）。exam.html は core を読まないので写しを持つ ―― 正本とのズレはここで捕まえる。
check(scope.geneMismatch.length === 0,
	'exam.html の遺伝子が正本（data/aptitude-genes.json）と一致', scope.geneMismatch);
console.log(`    遺伝子: ${scope.geneSize}種`);
check(scope.geneCollisions.length === 0, '遺伝子どうしが正規化後に衝突しない', scope.geneCollisions);
check(scope.geneVsSkill.length === 0, '遺伝子とスキル名（135＋5）が正規化後に衝突しない', scope.geneVsSkill);
check(scope.geneWithSkillId.length === 0, '遺伝子は白スキルのIDを持たない', scope.geneWithSkillId);
check(scope.geneVsFactor.length === 0, '遺伝子とシナリオ因子が正規化後に衝突しない', scope.geneVsFactor);
check(scope.raceSize > 0 && scope.raceMismatch.length === 0, 'exam.html のレース因子が正本（data/race-factors.json）と一致', scope.raceMismatch);
console.log(`    レース因子・その他因子: ${scope.raceSize}種`);
check(scope.raceCollisions.length === 0, 'レース因子どうしが正規化後に衝突しない', scope.raceCollisions);
check(scope.raceVsOther.length === 0, 'レース因子が、白スキル・拡張スキル・シナリオ因子・遺伝子と正規化後に衝突しない', scope.raceVsOther);
console.log('');

console.log('■ 追加カタログ（data/）と uma-skill-deck-core.js の整合');
console.log('    取得元: ' + catalogReport.sources.map((x) => `${x.category} ← ${x.path}`).join(' / '));
console.log('    読み込み: ' + catalogReport.meta.sources
	.map((x) => `${x.category} ${x.count}件（${x.from}${x.version ? '・' + x.version : ''}）`).join(' / '));
check(catalogReport.meta.sources.every((x) => x.from === '取得'),
	'正本のJSONを取得できている（キャッシュ・組み込みへ落ちていない）', catalogReport.meta.sources.map((x) => x.from));
check(catalogReport.size === catalogReport.wantTotal && catalogReport.uniqueIds === catalogReport.size,
	`Deck が読み込んだカタログは${catalogReport.wantTotal}件・id に重複なし`,
	{ size: catalogReport.size, uniqueIds: catalogReport.uniqueIds });
check(catalogReport.mismatch.length === 0, 'Deck が読み込んだ中身が正本と一致（id・名前・並び）', catalogReport.mismatch);
check(catalogReport.collidesWithMaster.length === 0,
	'カタログの id がマスターのID（1〜445）と衝突しない', catalogReport.collidesWithMaster);
// カテゴリ名は決め打ちしない。core が並べたぶんが全部読めていることだけを見る。
check(catalogReport.categories.slice().sort().join(',') === catalogSources.map((s) => s.category).sort().join(','),
	'読み込めたカテゴリが EXTRA_CATALOG_SOURCES と同じ顔ぶれ',
	{ 読み込めた: catalogReport.categories, 並べてある: catalogSources.map((s) => s.category) });
check(catalogReport.findProblems.length === 0,
	'全件が findSkill() で引け、kind にカテゴリが付く', catalogReport.findProblems);
check(catalogReport.resolveProblems.length === 0,
	'名前から同じ id へ解決する（OCRツールから渡った名前が当たる）', catalogReport.resolveProblems);
check(catalogReport.pickerPoolProblems.length === 0,
	'「条件でスキルを検索」の母集団に入るのは、タグ付きでパッシブでないものだけ', catalogReport.pickerPoolProblems);
/* パッシブ付きのカタログのスキルは「緑スキルを追加」の側に居る（74セッション目）。
   **いまは0件**（拡張スキルのタグ付けは第2回の段3）なので、**0件であることをそう名乗る** ――
   通ったことに意味がある検査と、見るものが無い検査を同じ [OK] で混ぜない（F-56）。 */
{
	const p = catalogReport.passiveListProblems;
	if (p.want === 0) {
		console.log('  ―― パッシブのタグが付いたカタログのスキルはまだ0件（緑スキルの一覧の検査は、いまは見るものが無い）'
			+ '／一覧に並んでいるのは ' + p.listed + '件（マスター由来）');
	} else {
		check(p.missing.length === 0,
			'パッシブが付いたカタログのスキル' + p.want + '件が「緑スキルを追加」の一覧に出る', p.missing);
	}
	// C-91: 検索に出さない拡張スキルは、パッシブが付いていても「緑スキルを追加」の一覧に出ない
	check(p.leaked.length === 0, '検索に出さない拡張スキルは「緑スキルを追加」の一覧に出ない（C-91）', p.leaked.slice(0, 5));
}
console.log('    母集団の内訳:', JSON.stringify(catalogReport.pickerPoolCounts));
// core の組み込みの写し（フェッチもキャッシュも駄目なときの最後の砦）。カテゴリごとに見る。
const embeddedDiff = [];
for (const src of catalogSources) {
	const want = catalogWant[src.category] || [];
	const copy = embeddedByCategory[src.category];
	if (copy === undefined) {
		if (CATEGORIES_WITHOUT_EMBEDDED_COPY.includes(src.category)) {
			console.log(`    ${src.category}: 組み込みの写しは持たない（意図どおり。読めなければ知らせる）`);
		} else {
			embeddedDiff.push({ category: src.category, problem: '写しが無い（持たせるか、意図して持たないなら CATEGORIES_WITHOUT_EMBEDDED_COPY に足す）' });
		}
		continue;
	}
	if (copy.length !== want.length) {
		embeddedDiff.push({ category: src.category, problem: '件数が違う', 写し: copy.length, 正本: want.length });
		continue;
	}
	copy.forEach((e, i) => {
		if (e.id !== want[i].id || e.name !== want[i].name) {
			embeddedDiff.push({ category: src.category, index: i, 写し: e.id + '/' + e.name, 正本: want[i].id + '/' + want[i].name });
		}
	});
}
check(embeddedDiff.length === 0,
	'core.js の組み込みの写し（EMBEDDED_EXTRA_CATALOG）が正本と一致', embeddedDiff);
console.log('');

console.log('■ exam の①の一覧の表示の並び（EXAM_REGISTRY_DISPLAY_ORDER）と data/skill-display-order.json');
{
	const orderDoc = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'skill-display-order.json'), 'utf-8'));
	const pos = new Map((orderDoc.entries || []).map((e, i) => [String(e.id), i]));
	raceMasterEntries.filter((r) => r.kind === 'scenario').forEach((r, i) => pos.set(r.id, pos.get(r.after) + (i + 1) / 100));
	const idByName = new Map();
	displayOrderExam.skills.forEach((s) => idByName.set(s.name, String(s.id)));
	scenarioMasterEntries.forEach((f) => { if (displayOrderExam.factors.includes(f.name)) idByName.set(f.name, String(f.id)); });
	(geneMaster.entries || []).forEach((g) => { if (displayOrderExam.genes.includes(g.name)) idByName.set(g.name, String(g.id)); });
	const want = displayOrderExam.skills.map((s) => s.name).concat(displayOrderExam.factors, displayOrderExam.genes);
	const got = displayOrderExam.order || [];
	const noId = want.filter((n) => !idByName.has(n) || !pos.has(idByName.get(n)));
	check(displayOrderExam.order !== null, 'exam.html に EXAM_REGISTRY_DISPLAY_ORDER がある');
	check(noId.length === 0, '一覧に出る名前がすべて独自ID を持ち、並びのファイルにある', noId);
	const expected = want.slice().sort((a, b) => pos.get(idByName.get(a)) - pos.get(idByName.get(b)));
	const diff = [];
	for (let i = 0; i < Math.max(expected.length, got.length); i++) if (expected[i] !== got[i]) diff.push({ index: i, 埋め込み: got[i], 並びのファイル: expected[i] });
	check(diff.length === 0, `EXAM_REGISTRY_DISPLAY_ORDER（${got.length}件）が、一覧に出る名前（${want.length}件）を並びのファイルの順に並べたものと一致`, diff.slice(0, 10));
	// EXAM_SKILL_LIST（★の数のコピー・判定結果の表・スキル名のコピーの並び）も、一覧の表示と同じ順。★の数のコピーは名前を持たず位置で読まれる
	const embedded = new Set(displayOrderExam.listNames);
	const shownNames = got.filter((n) => embedded.has(n));
	const listDiff = [];
	for (let i = 0; i < Math.max(shownNames.length, displayOrderExam.listNames.length); i++) if (shownNames[i] !== displayOrderExam.listNames[i]) listDiff.push({ index: i, EXAM_SKILL_LIST: displayOrderExam.listNames[i], 一覧: shownNames[i] });
	check(listDiff.length === 0, `EXAM_SKILL_LIST（${displayOrderExam.listNames.length}件）の並びが、一覧の表示の並びと一致`, listDiff.slice(0, 10));
	console.log('    並びのファイル: ' + orderDoc.dataVersion);
}
console.log('');

/* UmaExam の「コピーする並び」（js/pc/exam/orders.js の buildOrders）。行の数・先頭と末尾・ID */
console.log('■ UmaExam のコピーする並びと、L\'Arc の個別の因子');
{
	const read = async (f) => JSON.parse(await fs.readFile(path.join(ROOT, 'data', f), 'utf-8'));
	const shared = await fs.readFile(path.join(ROOT, 'js/ocr-page-shared.js'), 'utf-8');
	const keys = (n) => vm.runInNewContext('(' + new RegExp('const ' + n + ' = (\\{[^}]+\\})').exec(shared)[1] + ')');
	const win = { UmaPc: {} };
	vm.runInNewContext(await fs.readFile(path.join(ROOT, 'js/pc/exam/orders.js'), 'utf-8'), { window: win });
	const o = win.UmaPc.exam.buildOrders({ sheet: await read('melop-sheet-rows.json'), order: await read('skill-display-order.json'), skillset: await read('deck-alpha/skillset-order.json'),
		race: await read('race-factors.json'), excluded: await read('search-excluded-skills.json'), blue: keys('DECK_ALPHA_BLUE_KEY'), red: keys('DECK_ALPHA_RED_KEY') });
	const flat = (secs) => secs.flatMap((s) => s.rows), names = (k) => flat(o[k]).map((r) => r.name), skills = o.groups['スキル'].length;
	const other = (k) => o[k].filter((s) => s.title !== 'スキル').map((s) => s.title + s.rows.length).join('・');
	check(other('select') === '遺伝子10・シナリオ因子35・レース因子37・目覚め11', '因子選択の画面の順の区分と数', other('select'));
	check(other('detail') === '青因子5・赤因子10・緑因子1・レース因子37・シナリオ因子35・遺伝子10・目覚め11・その他因子40', 'ウマ娘詳細の画面の順の区分と数', other('detail'));
	check(names('select')[0] === '芝の遺伝子' && names('select').at(-1) === '冬の目覚め' && names('detail')[0] === 'スピード' && names('detail').at(-1) === 'ジャックポット' && names('set')[0] === '右回り〇',
		'並びの先頭と末尾', ['select', 'detail', 'set'].map((k) => [names(k)[0], names(k).at(-1)]));
	const all = flat(Object.entries(o.groups).map(([title, rows]) => ({ title, rows }))), sorted = (l) => l.slice().sort().join();
	check(sorted(all.map((r) => r.name)) === sorted(names('detail')), 'カスタム順のグループを全部足すと、ウマ娘詳細の因子と同じ顔ぶれ（' + all.length + '行・うちスキル ' + skills + '）');
	const dup = (l) => l.filter((x, i) => l.indexOf(x) !== i);
	check(['select', 'detail', 'set'].every((k) => !dup(names(k)).length) && !dup(all.map((r) => r.id).filter(Boolean)).length, '同じ並びの中に、同じ名前も同じ ID も2つ無い', dup(all.map((r) => r.id).filter(Boolean)));
	// ツールの外へ出す ID。受け取る側が ID で因子を探すので、一度出した組は変えない・消えた因子の ID も使い回さない（factor-ids.json は足すだけ）
	const sent = new Map(flat(o.detail).map((r) => [win.UmaPc.exam.publicId(r.id), r.name])), given = JSON.parse(await fs.readFile(path.join(ROOT, 'tests/ocr/factor-ids.json'), 'utf-8')), same = (n) => n.normalize('NFKC').replace(/[○◯〇]/g, '〇');
	check(sent.size === flat(o.detail).length && [...sent.keys()].every((id) => /^[a-z]+-[a-z0-9-]+$/.test(id)), '外へ出す ID が、全部の因子（' + sent.size + '種）にあり、重ならない');
	check(Object.entries(given).every(([id, n]) => !sent.has(id) || same(sent.get(id)) === same(n)), '前に出した ID と因子の組が変わっていない', Object.entries(given).filter(([id, n]) => sent.has(id) && same(sent.get(id)) !== same(n)).slice(0, 5));
	check([...sent].every(([id]) => id in given), '増えた因子の ID が tests/ocr/factor-ids.json に足してある', [...sent].filter(([id]) => !(id in given)).slice(0, 10));
	check(names('set').every((n) => !/[+＋]$/.test(n) && !/の目覚め$/.test(n)), 'スキルセットの画面の順に、＋の付くスキルと目覚めが無い');
	check(longerRows.size === 8 && longerRows.factor[0] !== '精神力' && longerRows.skill[0] === '精神力' && longerRows.both[0] !== '精神力' && longerRows.both[1] === '精神力', '「L\'Arc・精神力」の行をスキル「精神力」に数えない', longerRows);
}
console.log('');

if (failed > 0) {
	console.log('CHAR_CONFUSION_MAP の追記、スキルマスタの更新、または exam.html の組み込み135種で食い違いが発生しています。');
	process.exitCode = 1;
}
