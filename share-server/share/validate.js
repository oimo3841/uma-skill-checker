// 受け取る親の中身の検査。通すのは「親と祖2人の 衣装・青赤緑の因子・白因子・遺伝子」の番号と★だけ。自由な文字は1つも通さない。
// 通ったものは、同じ中身なら必ず同じ文字列になる形（項目の順と番号の順を固定）に作り直して返す。
import IDS from './ids.json' with { type: 'json' };
const UMA = new Set(IDS.uma), SKILL = new Set(IDS.skills), GENE = new Set(IDS.genes);
const BLUE = new Set(['speed', 'stamina', 'power', 'guts', 'wit']);
const RED = new Set(['turf', 'dirt', 'nige', 'senko', 'sashi', 'oikomi', 'short', 'mile', 'medium', 'long']);
const STAR = new Set([-1, 1, 2, 3]); // -1 は「★不明」
export const MAX_SKILLS = 80; // 1人あたり。手元の画像の親は40前後
const KEYS = ['uma', 'blue', 'red', 'green', 'skills', 'genes'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const only = (o, keys) => isObj(o) && Object.keys(o).every((k) => keys.includes(k));
const BAD = Symbol('bad');
const factor = (v, kinds) => (v === null ? null : Array.isArray(v) && v.length === 2 && kinds.has(v[0]) && STAR.has(v[1]) ? [v[0], v[1]] : BAD);
function stars(o, ids, max) {
	if (!isObj(o)) return BAD;
	const k = Object.keys(o);
	if (k.length > max || !k.every((id) => ids.has(id) && STAR.has(o[id]))) return BAD;
	return Object.fromEntries(k.sort().map((id) => [id, o[id]]));
}
function person(o) {
	if (!only(o, KEYS) || !KEYS.every((k) => Object.hasOwn(o, k))) return BAD;
	const p = {
		uma: o.uma === null || UMA.has(o.uma) ? o.uma : BAD,
		blue: factor(o.blue, BLUE), red: factor(o.red, RED),
		green: o.green === null || STAR.has(o.green) ? o.green : BAD,
		skills: stars(o.skills, SKILL, MAX_SKILLS), genes: stars(o.genes, GENE, GENE.size),
	};
	return Object.values(p).includes(BAD) ? BAD : p;
}
/** 戻り値: 保存する文字列。通らなければ null */
export function canonical(d) {
	if (!only(d, ['p', 'gp']) || !Array.isArray(d.gp) || d.gp.length !== 2) return null; // 画面からは、親と祖2人の3人がそろったときだけ出せる
	const p = person(d.p), gp = d.gp.map(person);
	return p === BAD || gp.includes(BAD) ? null : JSON.stringify({ p, gp });
}
