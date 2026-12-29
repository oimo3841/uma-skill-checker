// T426 の検査。因子の一覧の行が落ちる2つの原因（末尾の画に次の人の頭が写る・形の似た漢字に読み違える）の対策（UmaStar・UmaExam）。
//  (1) 字の形での見比べ（js/row-glyph.js）: 読み違えた行・読みの無い行が名前に決まる。似た名前と入れ替わらない。一覧に無い名前・上下が切れた行・もう決まっている行は触らない
//  (2) 静止画の次の人の頭（js/ocr-page-shared.js の cutNextPersonInStill・detectRowsAboveCut）: 自分の終わりの行を読み、次の人の行を混ぜない
// 画は作り物（Canvas に端末の字で描き、縮小してぼかす）。OCR は作り物の worker（何も読めない）なので、残る行は字の形で決まったものだけ。
// 壊して NG になることの確かめ: 環境変数 T426_BREAK=glyph|cut|columns|sibling を付けて回すと、その所を外した写しを配る（検査の道具だけ）
// run-smoke.mjs の末尾から register426() で呼ばれる（`npm run test:visual -- --only=T426`）。

const BREAKS = {
	glyph: ['js/ocr-page-shared.js', 'if (window.UmaRowGlyph && glyphRows.length) {', 'if (false) {'],
	cut: ['js/ocr-page-shared.js', 'cutStill = cutNextPersonInStill(base, i, stillState, diag);', 'cutStill = null;'],
	columns: ['js/ocr-page-shared.js', '(!detection || (stillState.ref && detection.columnXs.length < stillState.ref.columnXs.length))', '!detection'],
	sibling: ['js/row-glyph.js', 'if (n && (d / n < MIN_LEAD_AT / Math.sqrt(n) || (n <= a.length / 2 && own / n < MIN_AT_DIFF))) return null;', '']
};
const EMPTY = { schemaVersion: 7, records: [], customSkills: [], templates: [], rosters: [] };

// 読み違えの例（実物の画で出た読み）
const READS = [
	['春の目覚め', '唇の目覚め'], ['秋の目覚め', '釈の目貴め'], ['左回りの目覚め', 'を回りの日真め'], ['右回りの目覚め', null], ['ふり絞り', '志り絞り'], ['無二', '痴一'], ['一匹狼', 'ー匹狩'],
	['戦略家', '職略家'], ['策略家', '第略家'], ['東の雄', '棟の雄'], ['西の雄', '酉の碓'], ['福島レース場〇', '箭山レース場〇'], ['レースの真髄・賢', 'レースの真髄・質、'], ['函館レース場〇', '田館レース壊'], ['盛岡レース場〇', '蟻岡レース場〇'], ['天皇賞（春）', '天皐資（香）'], ['天皇賞（秋）', '天皐資（釈）'],
	['春ウマ娘〇', '唇ウマ姜〇'], ['夏ウマ娘〇', '夐ウマ姜〇'], ['秋ウマ娘〇', '釈ウマ姜〇'], ['冬ウマ娘〇', 'キウマ姜〇'], ['追込けん制', '遡込けん制'], ['快速', '惧連']
];

export async function register426({ block, assert, browser, base, fs, path, REPO_ROOT }) {
	const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replace(/\r\n/g, '\n');
	const open = async (file) => {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
		const page = await ctx.newPage();
		page.setDefaultTimeout(60000);
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		await page.addInitScript((d) => localStorage.setItem('umaSkillDeck:userData', JSON.stringify(d)), EMPTY);
		const br = BREAKS[process.env.T426_BREAK];
		if (br) await page.route('**/' + br[0] + '*', (route) => {
			const body = read(br[0]);
			if (!body.includes(br[1])) throw new Error('壊す所が無い: ' + br[1]);
			return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: body.replace(br[1], () => br[2]) });
		});
		await page.goto(base + '/' + file, { waitUntil: 'load', timeout: 60000 });
		await page.waitForFunction(() => typeof processPersonImages === 'function' && !!window.UmaRowGlyph);
		await page.evaluate(() => {
			const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
			window.__t426 = {
				/** 名前の行を積んだ画（行の高さ 40）。list … [名前, { cut（上から切る割合） }]。小さく描いてから広げ、ぼけた画にする */
				sheet(list) {
					const small = make(400, list.length * 24), s = small.getContext('2d');
					s.fillStyle = 'rgb(226,224,222)'; s.fillRect(0, 0, small.width, small.height);
					const out = make(30 + 667, list.length * 50), o = out.getContext('2d'), placements = [], rows = [];
					o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
					list.forEach(([name, cut], i) => {
						s.save(); s.beginPath(); s.rect(0, i * 24, 400, 24); s.clip();
						s.fillStyle = 'rgb(110,64,30)'; s.font = '700 18px sans-serif'; s.textBaseline = 'alphabetic';
						s.fillText(name, 4, i * 24 + 19);
						if (cut) { s.fillStyle = 'rgb(226,224,222)'; s.fillRect(0, i * 24, 400, Math.round(24 * cut)); }
						const w = Math.ceil(s.measureText(name).width) + 8;
						s.restore();
						o.imageSmoothingQuality = 'high';
						o.drawImage(small, 0, i * 24, w, 24, 30, i * 50, w * 40 / 24, 40);
						placements.push({ rowIndex: i, y0: i * 50, y1: i * 50 + 40 });
						rows.push({ x: 0, y: i * 24, w, h: 24 });
					});
					return { key: 0, canvas: out, placements, rows, rowStars: rows.map((_, i) => ({ stars: (i % 3) + 1, reliable: true })) };
				},
				/** 一覧の画（W 1180 × H 2554）。bands … [{ y, blue, red, unique }]、lists … [{ y, names（左・右の順） }] */
				frame({ bands = [], lists = [] }) {
					const W = 1180, H = 2554, c = make(W, H), g = c.getContext('2d');
					g.fillStyle = 'rgb(242,242,242)'; g.fillRect(0, 0, W, H);
					g.textBaseline = 'alphabetic'; g.font = '700 34px sans-serif';
					const stars = (x, y, n) => { for (let i = 0; i < 3; i++) { g.fillStyle = i < n ? 'rgb(255,200,50)' : 'rgb(200,200,200)'; g.font = '34px sans-serif'; g.fillText('★', x + 110 + i * 38, y); } g.font = '700 34px sans-serif'; };
					// 「継承」のタブ（一覧の上端の緑の帯）
					g.fillStyle = 'rgb(110,200,60)'; g.fillRect(400, 1080, 380, 60);
					bands.forEach((b) => {
						g.fillStyle = 'rgb(60,140,230)'; g.fillRect(240, b.y, 420, 62);
						g.fillStyle = 'rgb(255,110,170)'; g.fillRect(680, b.y, 420, 62);
						g.fillStyle = 'rgb(110,200,60)'; g.fillRect(240, b.y + 84, 420, 62);
						g.fillStyle = '#fff'; g.fillText(b.blue, 300, b.y + 42); g.fillText(b.red, 740, b.y + 42); g.fillText(b.unique, 300, b.y + 126);
					});
					lists.forEach((l) => l.names.forEach((name, i) => {
						const x = i % 2 ? 740 : 300, y = l.y + Math.floor(i / 2) * 92;
						g.fillStyle = 'rgb(110,64,30)'; g.fillText(name, x, y + 32); stars(x, y + 72, (i % 3) + 1);
					}));
					return c;
				},
				async file(c, name) { return new File([await new Promise((r) => c.toBlob(r, 'image/png'))], name, { type: 'image/png' }); },
				async read(frames) {
					window.assessImageQuality = () => ({ ok: true, sharpness: null, warnings: [], reasons: [], rejectKinds: [], warnKinds: [] });
					devGeometry = [];
					const files = await Promise.all(frames.map((f, i) => this.file(this.frame(f), i + '.png')));
					const r = await processPersonImages({ recognize: async () => ({ data: { text: '', lines: [] } }) }, files, '親A', true, true, false, null);
					return { names: files.map((_, i) => r.lines.filter((l) => l.rowKey && l.rowKey.startsWith(i + ':')).map((l) => l.text)), stars: r.lines.map((l) => l.stars), cut: devGeometry.filter((l) => /静止画: 次の人の固有スキル帯から下/.test(l)).length };
				}
			};
		});
		return { ctx, page, errors };
	};
	const N = (a) => a.map((s) => s.normalize('NFKC').replace(/[〇◯]/g, '○'));

	for (const [file, who] of [['special.html', 'UmaStar'], ['exam.html', 'UmaExam']]) {
		await block('T426(1) ' + who + ' 字の形での見比べ: 読み違えた行が名前に決まり、似た名前と入れ替わらない', async () => {
			const { ctx, page, errors } = await open(file);
			const r = await page.evaluate(async (READS) => {
				const T = window.__t426, im = T.sheet(READS.map(([n]) => [n]));
				const lines = READS.flatMap(([, t], i) => (t === null ? [] : [{ text: t, conf: 90, rowKey: '0:' + i, stars: (i % 3) + 1, starsReliable: true }, { text: t + 'ノ', conf: 60, rowKey: '0:' + i, stars: (i % 3) + 1, starsReliable: true }]));
				const keep = JSON.stringify(lines), a = await UmaRowGlyph.settle(lines, [im]);
				const at = (ls, i) => ls.filter((l) => l.rowKey === '0:' + i);
				// 触らない行: もう名前に決まっている行・一覧に無い名前の行・上が切れた行 / 1つにする行: 読みが2つの名前に割れた行
				const others = [['秋の目覚め'], ['夜の目覚め'], ['朝ウマ娘〇'], ['春の目覚め', 0.45], ['非根幹距離〇']];
				const text = [['秋の目覚め', '秋の目寛め'], ['夜の目覚め', '夜の日覚め'], ['朝ウマ娘〇', '朝ウマ姜〇'], ['呑の目覚め', '日覚め'], ['非根幹距離〇', '華根幹距離〇']];
				const b = await UmaRowGlyph.settle(text.flatMap((ts, i) => ts.map((t) => ({ text: t, conf: 90, rowKey: '0:' + i, stars: 2, starsReliable: true }))), [T.sheet(others)]);
				// 1行目は読みだけで名前と★2（信用できない印つき）が取れている。2行目は同じ名前の崩れた画で、★が3と出ている
				const c = await UmaRowGlyph.settle([{ text: 'ふり絞り', conf: 90, rowKey: '0:0', stars: 2, starsReliable: false }, { text: '志り紋丁', conf: 60, rowKey: '0:1', stars: 3, starsReliable: true }], [T.sheet([['ふり絞り'], ['ふり絞り']])]);
				return { c: { texts: c.lines.map((l) => l.text), stars: pickStarsFromSources([0, 1], c.lines) }, a: READS.map((_, i) => at(a.lines, i).map((l) => [l.text, l.stars])), kept: JSON.stringify(lines) === keep, b: text.map((_, i) => at(b.lines, i).map((l) => l.text)), text };
			}, READS);
			const wrong = READS.map(([n], i) => ({ n, got: r.a[i], ok: r.a[i].length > 0 && r.a[i].every(([t, s]) => N([t])[0] === N([n])[0] && s === (i % 3) + 1) })).filter((x) => !x.ok);
			assert(wrong.length === 0, `T426 ${who}: 読み違えた${READS.length}行（読みの無い行も）が、名前と★のとおりに1つに決まる`, wrong);
			assert(r.c.texts.join() === 'ふり絞り,ふり絞り' && r.c.stars === 2, `T426 ${who}: 読みだけで★が取れている名前の★を、あとから決めた行の★で変えない`, r.c);
			assert(r.kept, `T426 ${who}: 渡した読みは書き換えない`, r.kept);
			assert(r.b[0].join() === r.text[0].join(), `T426 ${who}: 読みの1つが名前そのものの行は触らない`, r.b[0]);
			assert(r.b[1].join() === r.text[1].join() && r.b[2].join() === r.text[2].join(), `T426 ${who}: 一覧に無い名前の行を、1字違いの名前に寄せない`, [r.b[1], r.b[2]]);
			assert(r.b[3].join() === r.text[3].join(), `T426 ${who}: 上が切れた行は決めない`, r.b[3]);
			assert(r.b[4].length > 0 && N(r.b[4]).every((t) => t === '非根幹距離○'), `T426 ${who}: 片方の読みが別の名前（根幹距離○）にも当たる行は、画に合う名前1つにする`, r.b[4]);
			assert(errors.length === 0, `T426 ${who}: エラー0`, errors);
			await ctx.close();
		});

		await block('T426(2) ' + who + ' 静止画の次の人の頭: 自分の終わりの行を読み、次の人の行を混ぜない', async () => {
			const { ctx, page, errors } = await open(file);
			const r = await page.evaluate(async () => {
				const T = window.__t426;
				const own = { blue: 'スタミナ', red: '長距離', unique: '勝利の鼓動' }, next = { blue: '賢さ', red: 'ダート', unique: '貴顕の使命を果たすべく' };
				const head = ['シンパシー', 'ホークアイ', '逃げのコツ〇', '先行のコツ〇', '泥遊び〇', '尻尾上がり', '別腹タンク', '一番乗り'];
				const tail = ['右回りの目覚め', '左回りの目覚め', '春の目覚め', '秋の目覚め', 'ふり絞り', '無二'];
				const theirs = ['安田記念', '宝塚記念', 'エリザベス女王杯', 'ジャパンC', '大阪杯', '有馬記念', '帝王賞', '菊花賞'];
				const first = { bands: [{ y: 1200, ...own }], lists: [{ y: 1400, names: head }] };
				const last = (n) => ({ bands: [{ y: 1300 + Math.ceil(n / 2) * 92, ...next }], lists: [{ y: 1200, names: tail.slice(0, n) }, { y: 1500 + Math.ceil(n / 2) * 92, names: theirs }] });
				return {
					head, tail,
					two: await T.read([first, last(2)]), four: await T.read([first, last(4)]), five: await T.read([first, last(5)]), six: await T.read([first, last(6)]),
					// 自分の帯が上へ動いただけの画・次の人の一覧だけの画
					same: await T.read([first, { bands: [{ y: 1170, ...own }], lists: [{ y: 1370, names: head.slice(0, 6) }] }]),
					alone: await T.read([first, { bands: [{ y: 1170, ...next }], lists: [{ y: 1370, names: theirs }] }])
				};
			});
			for (const [k, n] of [['two', 2], ['four', 4], ['five', 5], ['six', 6]]) {
				assert(r[k].cut === 1 && N(r[k].names[1]).sort().join() === N(r.tail.slice(0, n)).sort().join(), `T426 ${who}: 次の人の頭の上に ${n}つ残った画で、その ${n}つだけを読む`, r[k]);
				assert(N(r[k].names[0]).sort().join() === N(r.head).sort().join(), `T426 ${who}: 1枚目はそのまま（${n}つの場合）`, r[k].names[0]);
			}
			assert(r.six.stars.join() === '1,2,3,1,2,3,1,2,1,2,3,1,2,3', `T426 ${who}: 切り出した行の★の数`, r.six.stars);
			assert(r.four.stars.slice(8).join() === '1,2,3,1' && r.two.stars.slice(8).join() === '1,2', `T426 ${who}: 1〜2段だけ残った画の★の数`, [r.four.stars, r.two.stars]);
			assert(r.same.cut === 0 && r.same.names[1].length === 6, `T426 ${who}: 自分の帯が上へ動いただけの画は塗らない`, r.same);
			assert(r.alone.cut === 0, `T426 ${who}: 自分の行が無い画は、これまでどおりに読む`, r.alone);
			assert(errors.length === 0, `T426 ${who}: エラー0`, errors);
			await ctx.close();
		});
	}
}
