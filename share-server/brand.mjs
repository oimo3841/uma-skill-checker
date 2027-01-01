// 新しいサイトの名前（UmaSheet）・アイコン・紹介カードを、dist の写しに当てる。build-site.mjs が呼ぶ。
// 製品の HTML は変えない（今のサイトの見え方を変えないため）。前の紹介カードとアイコンの画像は dist/img に残る。
// 画像の中身を変えるときは、日付を新しくした名前で置く（貼られた紹介カードとブラウザが、同じ住所の古い画を持ち続けるため）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = 'UmaSheet';
const STAMP = '2027-01-01';
const CARD = 'card-umasheet-' + STAMP + '.png';
const CARD_ALT = 'UmaSheet 因子の画像を、見せられる1枚に';
const TOP_TITLE = 'UmaSheet｜ウマ娘 非公式ツール';
const TOP_TEXT = 'ウマ娘の因子の画像を読み取り、スキルと★の数を1枚の画像にまとめて見せられます。非公式ツールです。';
// ページ → [アイコンの名前, ホーム画面に足したときの名前]
const PAGES = { 'index.html': ['umasheet', NAME], 'special.html': ['umastar'], 'exam.html': ['umaexam'], 'deck-alpha.html': ['deck'] };

const here = path.dirname(fileURLToPath(import.meta.url));

export function applyBrand(dist, siteUrl) {
	fs.cpSync(path.join(here, 'brand'), path.join(dist, 'img'), { recursive: true });
	for (const [file, [icon, app]] of Object.entries(PAGES)) {
		const p = path.join(dist, file);
		let html = fs.readFileSync(p, 'utf8');
		// 形が変わって当たらなくなったら、組み立てを止める（前の名前のまま公開しないため）
		const set = (re, to) => {
			if (!re.test(html)) throw new Error(file + ' の形が変わっている（' + re.source + '）');
			html = html.replace(re, (m, head, tail) => head + to + tail);
		};
		const meta = (attr, key, to) => set(new RegExp('(<meta ' + attr + '="' + key + '" content=")[^"]*(")'), to);
		meta('property', 'og:site_name', NAME);
		meta('property', 'og:image', siteUrl + 'img/' + CARD);
		meta('property', 'og:image:alt', CARD_ALT);
		for (const size of [16, 32, 192, 180]) set(new RegExp('(sizes="' + size + 'x' + size + '" href=")img/icon-[a-z]+-' + size + '-[0-9a-z-]+\\.png(")'), 'img/icon-' + icon + '-' + size + '-' + STAMP + '.png');
		if (app) meta('name', 'apple-mobile-web-app-title', app);
		if (file === 'index.html') {
			set(/(<title>)[^<]*(<\/title>)/, TOP_TITLE);
			meta('name', 'description', TOP_TEXT);
			meta('property', 'og:title', TOP_TITLE);
			meta('property', 'og:description', TOP_TEXT);
			// special.html のままだと、紹介カードを読む側が UmaStar の題名と説明を取りに行く
			meta('property', 'og:url', siteUrl);
		}
		fs.writeFileSync(p, html);
	}
}
