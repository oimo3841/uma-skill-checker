// 育成ウマ娘の絵（core の umaIconSvg）。耳飾りの側・色・枠の太さと、表に無いキャラの既定の絵
export default ({ check, read, loadCore }) => {
	const svg = loadCore().core.umaIconSvg;
	const uma = JSON.parse(read('data/training-umamusume.json')).entries;
	const names = [...new Set(uma.map((e) => e.charaName))], NONE = svg('', 20);
	const good = (s) => /^<svg class="uma-ico[^>]*>.*<\/svg>$/.test(s) && !/undefined|NaN/.test(s);
	check(names.every((n) => [16, 20, 24, 28, 32, 38].every((z) => good(svg(n, z)))), '育成ウマ娘の絵: 全員・全部の大きさで絵ができる');
	// 耳の輪: 右耳＝手前の耳、左耳＝奥の耳、両耳＝両方。向きは全員右（反転しない）
	const rings = (n, z) => (svg(n, z).match(/class="ico-gap" transform="([^"]+)"/g) || []).map((m) => /translate\(57 /.test(m) ? '奥' : '手前').join('');
	check(names.every((n) => !/scaleX/.test(svg(n, 38))), '育成ウマ娘の絵: 全員右向き');
	check([20, 38].every((z) => rings('モーリス', z) === '手前' && rings('ウオッカ', z) === '奥' && ['ファインモーション', 'マチカネフクキタル', 'ネオユニヴァース', 'トーセンジョーダン'].every((n) => rings(n, z) === '奥手前')), '育成ウマ娘の絵: 輪は、右耳は手前・左耳は奥・両耳の4人は両方');
	check(good(NONE) && /--ico-light:#6b6459;--ico-dark:#b8b0a2"/.test(NONE) && svg('まだ無いキャラ', 20) === NONE, '育成ウマ娘の絵: 選ぶ前と、色の登録が無いキャラは、右向きの灰色');
	check(/<rect class="ico-bg"[^>]* stroke-width="2\.526"/.test(svg('モーリス', 38)) && /<rect class="ico-bg"[^>]* stroke-width="3\.2"/.test(NONE), '育成ウマ娘の絵: 枠は28px以上で1.5px、小さい絵で1px', [svg('モーリス', 38).slice(0, 300), NONE.slice(0, 300)]);
	check(svg('モーリス', 28) === svg('モーリス', 28) && svg('モーリス', 28) !== svg('ウオッカ', 28), '育成ウマ娘の絵: 同じ絵は同じ中身を返す');
	const none = names.filter((n) => svg(n, 28) === svg('', 28));
	if (none.length) console.log('（お知らせ）絵の色が未登録の育成ウマ娘: ' + none.join('・') + '。右向きの灰色で出る');
};
