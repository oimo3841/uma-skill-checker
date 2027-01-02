/* js/sp/exam/main.js — スマホ版の画面：UmaExam（S3）。登録の形は js/pc/README.md。
 * 画像の枠・読み取りの開始・進み具合は js/sp/import/ の部品（UmaPc.spImport）。ここは、その上に対象スキル、下に設定と結果の小窓を足す。
 * 数え方・照合・保存は今のページの関数が行う（js/pc/exam/model.js）。この画面から保存データを直接書かない。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const SCOPES = [['default', '既定'], ['expanded', '広げる'], ['curated', '絞る'], ['efficiency', '効率を指定']];
	const MARKS = { sp70: ['★', 'sp70緑'], green: ['●', 'その他緑'], plain: ['●', 'その他の対象スキル'], factor: ['◆', 'シナリオ因子'], gene: ['◇', '遺伝子'] };
	let screen = null;

	const lendCss = () => {
		if (document.getElementById('spx-lent-style')) return;
		// 借りた帯は今のページの CSS で出る。登録のボタンは小窓の側にあるので隠し、色と形はこの画面に合わせる（今の画面に戻すと効かない）
		const css = document.createElement('style');
		css.id = 'spx-lent-style';
		// 借りた部品の主なボタン（保存など）は、この画面の色に合わせる
		css.textContent = '#sp-root > [data-pc-lent]{--uma-control:var(--color-selected);--uma-control-hover:var(--color-selected);--uma-control-text:var(--color-selected-ink);--uma-control-edge:var(--color-selected);--uma-control-rim:0 0 0 0 transparent}' +
			'#sp-root > #deck-alpha-send-note{margin:0;min-width:0;--uma-control:var(--color-selected);--uma-control-text:var(--color-selected-ink);--uma-control-border:var(--color-line);--uma-surface:var(--color-surface);--uma-text:var(--color-ink);' +
			'--uma-success-bg:var(--color-surface);--uma-success-text:var(--color-ink);--color-green-200:var(--zone-factor-line);--uma-warn-bg:var(--color-surface);--uma-warn-text:var(--color-short);--uma-warn-border:var(--color-short);--uma-r-lg:0;--uma-r-md:0}' +
			'#sp-root > #deck-alpha-send-note > #deck-alpha-send-btn{display:none!important}#sp-root > #deck-alpha-send-note .dads-band{margin:0;padding:6px 8px}#sp-root > #deck-alpha-send-note .dads-band p{white-space:normal}#sp-root > #deck-alpha-send-note .dads-acts button{min-height:44px}';
		document.head.append(css);
	};

	/* コピー。今の画面の copySkillList() は隠れた入力欄を使うので呼べない。navigator.clipboard は断られることがあるので、
	 * だめなら execCommand、それもだめなら文を選んだ欄を出す */
	function copyText(shell, text, done) {
		const fallback = () => {
			const ta = UmaPc.imp.view.h('textarea', { class: 'u-input sx-ta', readonly: true });
			ta.value = text;
			shell.root.querySelector('.pc').append(ta);
			ta.focus();
			ta.select();
			let ok = false;
			try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
			ta.remove();
			if (ok) { shell.toast(done); return; }
			shell.openPop('選んでコピーしてください', (box) => { box.append(ta); ta.focus(); ta.select(); });
		};
		if (!navigator.clipboard || !navigator.clipboard.writeText) { fallback(); return; }
		navigator.clipboard.writeText(text).then(() => shell.toast(done), fallback);
	}

	async function mount(ctx) {
		await UmaPc.need(['js/pc/import/names.js', 'js/pc/import/model.js', 'js/pc/import/view.js', 'js/pc/import/media.js', 'js/pc/exam/names.js', 'js/pc/exam/model.js']);
		const shell = ctx.shell, bridge = ctx.bridge, g = (n) => bridge.get(n), kit = UmaPc.imp.view, h = kit.h;
		const imp = UmaPc.imp.createModel(bridge), model = UmaPc.exam.createModel(bridge);
		const st = { set: 0, tab: 'img', filter: 'all', q: '', sort: 'list', busy: false, asked: false, seen: new Set() };
		let res = null;   // 開いている結果の小窓の置き場
		model.loadCounts();
		ctx.body.classList.add('sx');

		/* ---- 対象スキル ---- */
		const target = h('section', { class: 'sx-t' }), headBox = h('div', {}), detail = h('div', { class: 'sx-detail', 'aria-live': 'polite' }), eff = h('div', { class: 'sx-eff' }), factBox = h('div', {});
		// 効率の区切りのバーは、今の画面のものをそのまま借りる（出し入れは今の画面がする）
		const oldEff = document.getElementById('eff-panel');
		if (oldEff) shell.borrow(oldEff, eff);
		target.append(headBox, detail, eff, factBox);

		const popList = (title, names) => shell.openPop(title + '（' + names.length + '種）', (box) => box.append(h('div', { class: 'sx-tags' }, names.map((n) => h('span', {}, n)))), undefined, { center: true });

		function registryBody(box) {
			const keep = box.scrollTop;
			box.textContent = '';
			const rows = model.registry(), effMode = model.scope() === 'efficiency', lines = model.summary().rows.length;
			const kinds = new Set(rows.filter((r) => r.state !== 'eff').map((r) => model.markKind(r.name)));
			const legend = h('div', { class: 'sx-legend' });
			if (!effMode) Object.keys(MARKS).filter((k) => kinds.has(k)).forEach((k) => legend.append(h('span', {}, h('i', { class: 'sx-mk k-' + k }, MARKS[k][0]), MARKS[k][1])));
			if (rows.some((r) => r.state === 'scopeAdded')) legend.append(h('span', {}, h('span', { class: 'scopeAdded' }, '下線'), ' = 「対象を広げる」で足したスキル'));
			if (rows.some((r) => r.state === 'scopeRemoved')) legend.append(h('span', {}, h('span', { class: 'scopeRemoved' }, '取り消し線'), ' = 「対象を絞る」で対象から外したスキル（判定には使いません）'));
			box.append(
				kit.seg([[false, 'いつもの順'], [true, '効率の高い順']], model.sortByEff(), () => { model.toggleSort(); registryBody(box); }, 'wide'),
				legend,
				h('div', { class: 'sx-reg' }, rows.map((r) => {
					const kind = r.state === 'eff' ? null : model.markKind(r.name);
					const mark = r.state === 'eff' ? h('img', { alt: '', src: model.tierIcon(r.tier) }) : h('i', { class: 'sx-mk k-' + (kind || '') }, kind && MARKS[kind] ? MARKS[kind][0] : '');
					const milli = r.milli === null || r.milli === undefined ? '' : model.effText(r.milli);
					return h('div', {}, mark, h('span', { class: r.state }, r.name), milli ? h('em', {}, milli) : null);
				})),
				h('div', { class: 'sx-regfoot' }, kit.button('スキル名をコピー（' + lines + '行）', 'u-btn p', () => copyText(shell, model.skillListText(), 'スキル名をコピーしました'))));
			box.scrollTop = keep;
		}
		const openRegistry = () => {
			const s = model.summary();
			shell.openPop('対象スキル' + s.skills + '種' + s.extra + 'の一覧', (box) => registryBody(box), undefined, { center: true });
		};

		function drawTarget() {
			const scope = model.scope(), chips = model.chips(), sum = model.summary(), factors = model.factors(), counts = SCOPES.map((s) => model.scopeCount(s[0]));
			kit.keyed(headBox, JSON.stringify([scope, chips, sum.skills, sum.extra, counts]), () => {
				headBox.append(
					h('div', { class: 'sx-h' }, h('h2', {}, '対象スキル ', h('b', {}, sum.skills + '種' + sum.extra)), h('span', { class: 'sx-chips' }, chips.sp70 + '・' + chips.green),
						kit.button('⋯', 'sx-more', () => shell.openMenu(), { 'aria-label': 'メニュー' })),
					h('div', { class: 'sx-opts', role: 'radiogroup', 'aria-label': '対象スキルの範囲' }, SCOPES.map((s, i) => h('div', { class: 'sx-o' },
						kit.button('', 'sx-opt', () => model.setScope(s[0]), { role: 'radio', 'aria-checked': String(scope === s[0]), 'data-scope': s[0] }),
						s[0] === 'efficiency' ? kit.button('?', 'sx-q', () => shell.openPop('効率を指定', (box) => box.append(h('p', { class: 'sx-pre' }, model.effHelp())), undefined, { center: true }), { 'aria-label': '効率を指定の説明' }) : null))));
				headBox.querySelectorAll('.sx-opt').forEach((b, i) => b.append(h('i', {}), h('span', {}, SCOPES[i][1]), h('small', {}, counts[i] + '種')));
			});
			kit.keyed(factBox, JSON.stringify([factors.map((f) => f.on), sum.skills, sum.extra]), () => {
				factBox.append(h('div', { class: 'sx-facts' }, factors.map((f) => h('span', { class: 'sx-f' },
					kit.check(f.label, f.on, (v) => model.setFactor(f.key, v)), h('i', {}, String(f.names.length)),
					kit.button('?', 'sx-q', () => popList(f.label, f.names), { 'aria-label': f.label + 'の一覧' })))),
				kit.button('対象スキルの一覧・コピー', 'u-btn sx-list', openRegistry, { 'data-open': 'reg' }));
			});
			const d = (scope === 'expanded' || scope === 'curated') ? model.scopeDetail(null) : null;
			kit.keyed(detail, JSON.stringify(d), () => {
				if (!d) return;
				if (!d.title) { detail.textContent = d.text; return; }
				detail.append(h('b', {}, d.title), '：', ...d.names.map((n, i) => [i ? '・' : '', h('span', { class: d.kind === 'added' ? 'dadd' : 'ddel' }, n)]).flat());
			});
			detail.hidden = !d;
		}

		/* ---- 結合画像の設定と出力の形（下から出る小窓） ---- */
		function stitchSettings() {
			const show = model.stitchShow(), marks = model.marks(), cols = imp.cols();
			const any = model.factors().some((f) => (f.key === 'scenario' || f.key === 'gene') && f.on);
			const effMode = model.scope() === 'efficiency';
			return [
				kit.seg([[3, '3列'], [2, '2列']], cols, (n) => { imp.setCols(n); update(); }, 'wide'),
				kit.seg([[3, '3人'], [2, '親と祖1'], [1, '親だけ']], imp.personsEffective(), (n) => { imp.setPersons(n); update(); }, 'wide'),
				h('div', { class: 'sx-cks' },
					kit.check('検出数カード', show.banner, (v) => model.setStitchShow('banner', v)),
					kit.check('シナリオ因子・遺伝子', show.scenario, (v) => model.setStitchShow('scenario', v), { disabled: !any }),
					kit.check(effMode ? '蹄鉄（効率の区間）' : '印', marks, (v) => model.setMarks(v)),
					effMode ? null : kit.check('└ 凡例', show.legend, (v) => model.setStitchShow('legend', v), { disabled: !marks }),
					cols === 2 || effMode ? null : kit.check('集計条件', show.conditions, (v) => model.setStitchShow('conditions', v)),
					kit.check('対象外を薄くする', show.dim, (v) => model.setStitchShow('dim', v)))
			];
		}
		const settingsKey = () => JSON.stringify([model.stitchShow(), model.marks(), model.scope(), imp.cols(), imp.personsEffective(), model.factors().map((f) => f.on), model.melop(), model.score()]);
		const modeChecks = () => h('div', { class: 'sx-cks' },
			kit.check('めろっぷ！拡張', model.melop(), (v) => model.setMelop(v)),
			kit.check('スコア計算機拡張', model.score(), (v) => model.setScore(v)));
		let conf = null;
		function drawConf() {
			if (!conf || !conf.isConnected) { conf = null; return; }
			kit.keyed(conf, settingsKey(), () => conf.append(...stitchSettings(), h('b', {}, '出力の形'), modeChecks()));
		}
		function openConf() {
			shell.openPop('結合画像の設定・出力の形', (box) => { conf = h('div', { class: 'spi-conf sx-conf' }); box.append(conf); drawConf(); });
		}

		/* ---- 結果の小窓 ---- */
		const staleNote = () => (imp.hasResult() ? model.staleNote() : '');
		/* 動画から作った結合画像は今の画面の欄にある。結果の小窓の中に、そのまま置く（保存・「画像を更新」もその欄のもの） */
		const videoImg = (s) => document.querySelector('#personset-' + g('PERSON_SETS')[s].id + '-wrap .video-result img');
		const hasVideo = () => !!(videoImg(0) || videoImg(1));
		const vlender = kit.lender(shell, () => imp.openTab('list'));
		function videoSync() {
			const list = [];
			if (UmaPc.form() === 'sp' && res && res.video && res.video.isConnected && videoImg(st.set)) {
				const w = imp.setWrap(st.set);
				if (w.hidden) { w.hidden = false; w.classList.remove('hidden'); }
				list.push({ el: w, place: res.video, kind: 'set' });
			}
			vlender.sync(list);
		}
		/** 動画の取り込みが終わったら、中を確かめられるように結果の小窓を開く */
		function videoArrived(busy) {
			if (busy) return;
			const s = [0, 1].find((i) => { const img = videoImg(i); return img && !st.seen.has(img.src); });
			[0, 1].forEach((i) => { const img = videoImg(i); if (img) st.seen.add(img.src); });
			if (s === undefined || res || !ctx.body.clientWidth || shell.root.querySelector('#pop:not([hidden])')) return;
			st.set = s;
			st.tab = 'img';
			openResult();
		}
		const stitchOf = (s) => imp.stitches().find((x) => x.id === g('PERSON_SETS')[s].id) || imp.stitches().find((x) => !x.id);
		function setsNow() {
			const who = imp.readIndexes(), stitched = imp.stitches().map((x) => x.id);
			return [0, 1].filter((s) => who.some((k) => Math.floor(k / 3) === s) || stitched.includes(g('PERSON_SETS')[s].id) || videoImg(s));
		}
		const hasOutput = () => imp.hasResult() || imp.stitches().length > 0 || hasVideo();

		function zoom(src) {
			shell.openPop('結合画像', (box) => { box.append(h('div', { class: 'spi-zoom' }, h('img', { alt: '結合画像', src: src }))); box.parentNode.classList.add('spi-full'); }, () => { closing(); setTimeout(openResult, 0); }, { center: true });
		}
		function popInfo() {
			shell.openPop('ハイライトの補足', (box) => box.append(h('p', {}, '※「〇〇の目覚め」系スキルは、実質53種モードでは対応する緑スキルとペアで1カウントします。')), () => { closing(); setTimeout(openResult, 0); });
		}
		function paste() {
			shell.openPop('スプレッドシート貼り付け用データ', (box) => {
				const ta = h('textarea', { class: 'u-input sx-ta', readonly: true });
				ta.value = model.pasteData();
				box.append(ta, kit.button('コピー', 'u-btn p', () => model.copyStars()));
			}, () => setTimeout(openResult, 0));
		}
		function imageTab(body) {
			const cur = stitchOf(st.set), note = staleNote(), sets = setsNow();
			if (sets.length > 1) body.append(kit.seg(sets.map((s) => [s, imp.setLabel(s)]), st.set, (s) => { st.set = s; update(); }, 'wide'));
			if (note) body.append(h('div', { class: 'spi-warn' }, note));
			if (videoImg(st.set)) body.append(res.video = h('div', { class: 'spi-vres' }));
			if (!cur || !cur.src) {
				if (res.video) return;
				body.append(h('div', { class: 'spi-none' }, cur && cur.error ? imp.stitches().filter((x) => x.error).map((x) => h('p', { class: 'spi-warn' }, x.error)) : kit.button('結合画像を作る', 'u-btn p', async () => { await g('runImageStitching')(); imp.changed(); }, { disabled: !imp.anyImages() })));
				return;
			}
			const conf = () => body.querySelector('.spi-conf').scrollIntoView({ block: 'start', behavior: 'smooth' });
			body.append(h('div', { class: 'spi-two spi-top' }, kit.button('結合画像の設定', 'u-btn', conf), cur.download ? kit.button('PNGをダウンロード', 'u-btn p', cur.download) : null));
			body.append(h('button', { type: 'button', class: 'spi-pic', 'aria-label': '結合画像を拡大する', onclick: () => zoom(cur.src) }, h('img', { alt: '結合画像', src: cur.src })));
			cur.warnings.forEach((w) => body.append(h('div', { class: 'spi-warn' }, w)));
			body.append(h('div', { class: 'spi-two' }, kit.button('拡大する', 'u-btn', () => zoom(cur.src)), cur.comments.map((c) => kit.button(c.label, 'u-btn', c.click))),
				saveName.node,
				h('div', { class: 'spi-conf sx-conf' }, h('b', {}, '結合画像の設定'), stitchSettings(), refreshButton()));
		}
		// 読み取り直しが要るときは、押せない見た目のまま、押すと理由を出す
		function refreshButton() {
			const state = imp.stitchState(), why = state === 'stale' ? imp.staleReason() : '';
			return kit.button('画像を更新', 'u-btn', () => (why ? shell.toast(why) : imp.refreshStitch()), why ? { 'aria-disabled': 'true', title: why } : { disabled: state !== 'ready' });
		}
		function tableTab(body) {
			// 表は公開版と同じく、読んだ人を全員1つに並べる（親A・親Bの切り替えでは絞らない）
			const all = imp.readIndexes(), who = g('tableVisiblePersonIndexes')(all), labels = imp.labels();
			const counts = model.counts(all), note = staleNote(), o = model.outputs();
			const hit = (v) => v !== undefined;
			const isB = (k) => k >= 3, mixed = (list) => list.some(isB) && list.some((k) => !isB(k)), total = who.length > 1;
			const side = (list, i) => (mixed(list) ? (isB(list[i]) ? ' pb' : ' pa') + (isB(list[i]) && !isB(list[i - 1]) ? ' bd' : '') : '');
			// 列を隠す切り替え（今の画面の状態をそのまま使う）
			const shownSet = (s) => who.some((k) => Math.floor(k / 3) === s);
			const setToggle = mixed(all) ? [0, 1].map((s) => kit.button((shownSet(s) ? '✓ ' : '') + imp.setLabel(s), 'sx-set ' + (s ? 'b' : 'a'), () => {
				if (shownSet(s) && !shownSet(1 - s)) { shell.toast('少なくとも一方のセットは表示してください'); return; }
				g('toggleTableSet')(s); update();
			}, { 'aria-pressed': String(shownSet(s)), 'data-set': s })) : [];
			// ハイライトは1人1行（6人でも因子の名前が読める幅を残す）
			const help = kit.button('?', 'sx-help', () => popInfo(), { 'aria-label': 'ハイライトの補足を見る' });
			const hi = h('table', { class: 'spi-t sx-hi' }, h('thead', {}, h('tr', {}, h('th', {}, 'ハイライト', help), h('th', {}, 'sp70緑'), h('th', {}, '緑'))),
				h('tbody', {}, all.map((k, i) => {
					const c = counts[i];
					const lists = c.lists.filter((x) => x[1]).map(([name, l]) => h('div', {}, name + '：', l.items.map((x) => h('i', { title: x.text }, x.text)), l.more ? h('i', {}, '他') : null));
					return [h('tr', { class: side(all, i).trim() }, h('td', {}, labels[k]), h('td', {}, c.sp70 + '/' + c.sp70Max), h('td', {}, c.green + '/' + c.greenMax)),
						lists.length ? h('tr', { class: 'fl' + side(all, i) }, h('td', { colspan: 3 }, lists)) : null];
				}).flat().filter(Boolean)));
			const out = h('div', {}), hits = h('div', { class: 'sx-hits' });
			const draw = () => {
				const rows = model.rows(who).map((r) => Object.assign(r, { total: r.vals.reduce((a, v) => a + (typeof v === 'number' ? v : 0), 0), any: r.vals.some(hit) }));
				const anyAll = new Set(model.rows(all).filter((r) => r.vals.some(hit)).map((r) => r.name));
				const key = (s) => s.normalize('NFKC').toLowerCase();
				const show = rows.filter((r) => (!st.q || key(r.name).includes(key(st.q))) && (st.filter === 'all' || (st.filter === 'found' ? r.any : st.filter === 'miss' ? !anyAll.has(r.name) : !r.any)));
				// レース因子・その他因子はスキルと分け、並べ替えても組は混ぜない
				const order = { race: 0, skill: 1, other: 2 }, span = who.length + (total ? 2 : 1);
				if (st.sort === 'total') show.sort((a, b) => order[a.group] - order[b.group] || b.total - a.total);
				model.count(hits, who, show, st);
				const dense = who.length + (total ? 1 : 0) >= 5;
				const headOf = (r) => (r.group === 'race' ? 'レース因子' : r.group === 'other' ? 'その他因子' : show.some((x) => x.group === 'race') ? 'スキル' : '');
				out.replaceChildren(h('table', { class: 'spi-t sx-rt' + (dense ? ' dense' : '') }, h('thead', {}, h('tr', {}, h('th', {}, 'スキル'), who.map((k, i) => h('th', { class: side(who, i).trim() }, labels[k], h('small', {}, String(rows.filter((r) => hit(r.vals[i])).length)))), total ? h('th', { class: 'sum' }, '★合計') : null)),
					h('tbody', {}, show.map((r, n) => [headOf(r) && (!n || show[n - 1].group !== r.group) ? h('tr', { class: 'grp' }, h('td', { colspan: span }, headOf(r))) : null, h('tr', { class: r.group === 'skill' ? '' : 'fac' }, h('td', { title: r.name }, h('i', { class: 'sx-mk k-' + (r.kind || '') }, r.kind && MARKS[r.kind] ? MARKS[r.kind][0] : ''), r.name),
						r.vals.map((v, i) => h('td', { class: (v === null ? 'q' : 's' + (v || 0)) + side(who, i) }, v === null ? '?' : v ? String(v) : '')), total ? h('td', { class: 'sum' }, String(r.total)) : null)]).flat().filter(Boolean))));
				if (!show.length) out.append(h('p', { class: 'spi-none' }, '該当するスキルが見つかりません'));
			};
			const search = h('input', { class: 'u-input', type: 'search', placeholder: 'スキル名で絞り込む…', 'aria-label': 'スキル名で絞り込む', value: st.q, oninput: (e) => { st.q = e.target.value.trim(); draw(); } });
			const found = who.length <= 1 ? ['検出のみ', '未検出のみ'] : ['検出あり', '全員未検出'];
			body.append(...[note ? h('div', { class: 'spi-warn' }, note) : null, hi,
				kit.seg([['equivalence', '実質' + model.green59Max() + '種（既定）'], ['individual', '59種個別']], model.countMode(), (v) => { model.setCountMode(v); update(); }, 'wide'),
				search,
				kit.seg([['all', 'すべて'], ['found', found[0]], ['none', found[1]]], st.filter === 'miss' ? 'none' : st.filter, (v) => { st.filter = v; update(); }, 'wide'),
				h('div', { class: 'sx-cnt' }, setToggle, hits),
				kit.seg([['list', 'リスト順'], ['total', '★の多い順']], st.sort, (v) => { st.sort = v; update(); }, 'wide'),
				h('div', { class: 'spi-two' },
					kit.button(all.length <= 1 ? '★の数をコピー' : '★の数をコピー（' + all.length + '列）', 'u-btn', () => model.copyStars()),
					o.melopA ? kit.button('めろっぷ用（' + imp.setLabel(0) + '）', 'u-btn mA', () => model.copyMelop(0)) : null,
					o.melopB ? kit.button('めろっぷ用（' + imp.setLabel(1) + '）', 'u-btn mB', () => model.copyMelop(1)) : null,
					o.score ? kit.button('スコア計算機用', 'u-btn', () => model.copyScore()) : null,
					kit.button('貼り付けデータ', 'u-btn', paste)),
				(o.melopNote || o.scoreNote) ? h('div', { class: 'spi-warn' }, [o.melopNote, o.scoreNote].filter(Boolean).join('　')) : null,
				out,
				modeChecks()].filter(Boolean));
			draw();
		}

		function drawResult() {
			if (!res) return;
			const sets = setsNow(), has = imp.hasResult();
			if (!sets.includes(st.set)) st.set = sets[0] || 0;
			if (!has) st.tab = 'img';
			const cur = stitchOf(st.set), all = imp.readIndexes(), L = has ? model.rows(all) : [];
			const unsent = model.deckSets().map((s) => s.set);
			const key = JSON.stringify([sets, st.set, st.tab, st.filter, st.sort, staleNote(), cur ? [cur.src, cur.error, cur.warnings, cur.comments.map((c) => c.label)] : null, imp.stitchState(), !!videoImg(st.set), settingsKey(), model.countMode(), model.outputs(), g('tableVisiblePersonIndexes')(all), L.map((r) => r.vals.map((v) => (v === undefined ? '-' : v))), L.length]);
			kit.keyed(res.main, key, () => {
				if (has) {
					const got = L.filter((r) => r.vals.some((v) => v !== undefined)).length;
					res.main.append(h('button', { type: 'button', class: 'spi-sum', onclick: () => { st.tab = 'tbl'; st.filter = 'miss'; update(); } },
						h('span', {}, sets.map((s) => imp.setLabel(s)).join('＋') + ' ', h('b', {}, String(got)), '/' + L.length + '種'), h('span', {}, '未所持 ', h('b', {}, String(L.length - got)), '種を見る ›')));
				}
				res.main.append(h('div', { class: 'spi-tabs' }, kit.button('結合画像', '', () => { st.tab = 'img'; update(); }, { 'aria-pressed': String(st.tab === 'img') }),
					kit.button('照合結果', '', () => { st.tab = 'tbl'; st.filter = 'all'; update(); }, { 'aria-pressed': String(st.tab === 'tbl'), disabled: !has })));
				res.video = null;
				const body = h('div', { class: 'spi-body ' + st.tab });
				res.main.append(body);
				(st.tab === 'img' ? imageTab : tableTab)(body);
			});
			// 照合結果のタブには親A・親Bの切り替えが無いので、登録していないセットのボタンを全部出す
			kit.keyed(res.act, JSON.stringify([st.set, st.tab, unsent, has]), () => {
				if (!has) { res.act.append(kit.button('OCR をすると Deck に登録できます', 'u-btn', null, { disabled: true })); return; }
				const list = unsent.filter((s) => st.tab === 'tbl' || s === st.set);
				// 2つ並ぶときは、セットの名前の前で改行する
				list.forEach((s) => res.act.append(kit.button('Deck に登録する' + (setsNow().length > 1 ? (list.length > 1 ? '\n' : '') + '（' + imp.setLabel(s) + '）' : ''), 'u-btn p', () => model.deckSend(s), { 'data-deck': s })));
			});
			saveName.sync(res.main.contains(saveName.node));
			res.sent.hidden = !document.querySelector('#deck-alpha-send-note .dads-band, #deck-alpha-send-note .dads-fail');
		}
		function closing() {
			if (!res) return;
			const r = res;
			res = null;
			saveName.sync(false);
			videoSync();
			if (r.back) r.back();
			r.pop.classList.remove('spi-full');
		}
		function openResult() {
			if (res || !hasOutput()) return;
			shell.openPop('UmaExam の結果', (box) => {
				lendCss();
				const main = h('div', { class: 'spi-main' }), sent = h('div', { class: 'spi-sent' }), act = h('div', { class: 'spi-act' });
				box.append(h('div', { class: 'spi spi-res sx-res' }, main, h('div', { class: 'spi-foot' }, sent, act)));
				const pop = box.parentNode;
				pop.classList.add('spi-full');
				const note = document.getElementById('deck-alpha-send-note');
				res = { main: main, sent: sent, act: act, pop: pop, video: null, back: note ? shell.borrow(note, sent) : null };
			}, closing, { center: true });
			drawResult();
			videoSync();
		}

		/* ---- 画像を選ぶ部品の上に対象スキル、下に設定と「結果を見る」を足す ---- */
		const saveName = kit.saveName(shell), dev = kit.devOutput(shell);   // 今の画面の欄を借りる
		const see = h('div', { class: 'sx-see' }, kit.button('結果を見る', 'u-btn', () => openResult(), { 'data-see': '1' }));
		const part = await UmaPc.spImport.create(ctx.body, { bridge: bridge, shell: shell, onChange: (s) => {
			const done = st.busy && !s.busy;
			st.busy = s.busy;
			// 下の段の読み取り・結合が終わったら結果を開く（動画の取り込みでは開かない）。部品の更新の途中なので、次の回に回す
			if (done && st.asked) setTimeout(() => {
				st.asked = false;
				if (!ctx.body.clientWidth || imp.errorText() || !hasOutput()) return;
				st.tab = 'img';
				openResult();
			}, 0);
		} });
		const root = part.el, scroll = root.querySelector('.spi-scroll');
		root.addEventListener('click', (e) => { if (e.target.closest('[data-run]')) st.asked = true; }, true);
		scroll.prepend(target);
		scroll.insertBefore(kit.button('結合画像の設定・出力の形', 'u-btn sx-confbtn', openConf), root.querySelector('.spi-adv'));
		root.insertBefore(see, root.querySelector('.spi-bar'));
		scroll.append(dev.node);   // 「高度な解析オプション」のすぐ下

		function update() {
			if (res && !res.main.isConnected) closing();
			drawResult();
			videoSync();
			drawConf();
			if (!root.isConnected) return;
			videoArrived(imp.busy().busy);
			drawTarget();
			see.hidden = !hasOutput();
			dev.sync(true);
		}
		imp.onChange(update);
		update();
		screen = { update: update, part: part };
	}

	UmaPc.screen('sp-exam', {
		mount: mount,
		refresh() { if (screen) { screen.part.update(); screen.update(); } }
	});
})();
