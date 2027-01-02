/* js/pc/deck/io.js — データ出力（バックアップ・表データ・テキストデータ）・読み込み・未所持スキルのコピー。
 * 中身は今の画面（js/deck-alpha.js）と同じ形。
 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const D = UmaPc.deck = UmaPc.deck || {};
	const ROLE = ['親', '祖1', '祖2'];
	const today = (sep) => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(sep || ''); };
	const starCell = (v) => (v == null ? '' : v < 0 ? '?' : v);
	/** 表計算ソフトが式と読まないように、= + - @ で始まる文字には ' を付ける */
	const cellText = (v) => { const t = String(v).replace(/[\t\r\n]+/g, ' '); return typeof v === 'string' && /^[=+\-@]/.test(t) ? "'" + t : t; };
	const toTsv = (rows) => rows.map((r) => r.map(cellText).join('\t')).join('\n');
	const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map((v) => { const t = cellText(v); return /[",]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(',')).join('\r\n') + '\r\n';

	/* ---------- 書き出す中身（画面に触らない。tests/pc/deck.test.mjs が確かめる） ---------- */
	function exportData(C, c, range) {
		const M = c.M, K = c.K, all = range === 'all';
		const parents = all ? c.doc.parents.slice().sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no) : C.visParents(c);
		const gp = all || c.settings.gp;
		const sheetOf = (p, k) => { if (!k) return p.sheet; const g = (p.gp || [])[k - 1]; if (!g) return null; const q = g.link != null ? M.byId.get(g.link) : g; return q && q.sheet; };
		const members = (p) => M.fam(p).slice(0, gp ? 3 : 1).map((m, k) => ({ m, k, sheet: sheetOf(p, k) || {} }));
		let cols = [], extra = [];
		if (all) {
			const ids = new Set(), names = new Set();
			c.doc.parents.forEach((p) => members(p).forEach((x) => { Object.keys(x.m.skills || {}).forEach((id) => ids.add(id)); Object.keys(x.sheet).forEach((n) => names.add(n)); }));
			[K.defaultList(c.doc), c.doc.exam].forEach((l) => { if (l) Object.keys(l.skills).forEach((id) => ids.add(id)); });
			cols = [...ids].map(K.skill).sort((a, b) => a.order - b.order); extra = [...names];
		} else cols = C.visRows(c, parents).filter((s) => !s.head);
		return { all, parents, gp, members, cols, extra };
	}
	const styleNames = (K, p) => ((p.tags && p.tags.style) || []).map((v) => K.STYLE[v]).filter(Boolean);
	const setNames = (c, p) => (p.sets || []).map((id) => c.K.findSet(c.doc, id)).filter(Boolean).map(c.K.setName);
	const uniqOf = (K, m) => (m.uma && K.uniqName(m.uma)) || '';
	function exportTable(C, c, d) {
		const K = c.K, gene = !C.isExam(c);
		const head = ['親No', '役', '持ち主', '登録日', 'ウマ娘', '衣装', '脚質', 'レース/周回セット', '青因子', '青★', '赤因子', '赤★', '固有スキル', '緑★'].concat(gene ? ['遺伝子'] : [], d.cols.map((s) => s.name), d.extra);
		const rows = [head];
		d.parents.forEach((p) => d.members(p).forEach(({ m, k, sheet }) => {
			const cs = m.uma && K.costume(m.uma), u = cs ? [cs.chara, cs.title] : ['', ''], b = m.blue, r = m.red;
			const row = [+String(p.id).replace(/^p/, ''), ROLE[k], p.owner === 'friend' ? 'フレンド' : '自分', p.date, u[0], u[1], k ? '' : styleNames(K, p).join('・'), k ? '' : setNames(c, p).join('／'),
				b ? K.BLUE[b[0]] || '' : '', b ? starCell(b[1]) : '', r ? K.RED[r[0]] || '' : '', r ? starCell(r[1]) : '', uniqOf(K, m), starCell(m.green)];
			if (gene) { const t = c.M.geneText(m, null); row.push(t === 'なし' ? '' : t); }
			d.cols.forEach((s) => row.push(starCell((m.skills || {})[s.id])));
			d.extra.forEach((n) => row.push(starCell(sheet[n])));
			rows.push(row);
		}));
		return rows;
	}
	function exportText(C, c, d) {
		const K = c.K, ex = C.isExam(c);
		const star = (v) => (v == null ? '' : '★' + (v < 0 ? '?' : v));
		const factor = (names, f) => (f ? (names[f[0]] || '不明') + star(f[1]) : '不明');
		const set = d.all ? null : C.curSet(c);
		const L = ['# ウマ娘の因子の登録データ（Deck から書き出し）', '', '- 書き出した日: ' + today('-'), '- 親: ' + d.parents.length + '人'];
		if (!d.all) {
			L.push('- 表: ' + (ex ? 'UmaExam（技能試験）' : 'UmaStar') + (ex ? '' : '／レース・周回セット: ' + K.setName(set) + (set && set.kind === 'race' && K.raceShortText(set.race) ? '（' + K.raceShortText(set.race) + '）' : '')));
			if (d.parents.length < c.doc.parents.length) L.push('- 画面の絞り込みで、保存している' + c.doc.parents.length + '人のうち' + d.parents.length + '人を出しています');
		}
		L.push('', '## 読み方', '- ★は因子の星の数。★? は星の数が読めなかったもの。', '- 青因子＝能力、赤因子＝適性、緑因子＝固有スキル、白因子＝スキル。', '- 「白:」の行などで並ぶ名前は ／ で区切っている（名前の中の「、」は区切りではない）。');
		if (d.gp) L.push('- 祖1・祖2 は、その親を育てたときに継承元にした2人。');
		if (!d.all && d.cols.length) L.push('- 親と祖の「白:」は、下の対象のスキルだけを書いている。');
		const fams = d.parents.map((p) => d.members(p));
		if (d.cols.length) {
			L.push('', '## 対象のスキル（' + d.cols.length + '種）', '（）内は、そのスキルの因子を持つ親の人数' + (d.gp ? '（祖が持つ場合を含む）' : '') + '。');
			const held = [], none = [];
			d.cols.forEach((s) => { const n = fams.filter((f) => f.some((x) => x.m.skills && s.id in x.m.skills)).length; const eff = !d.all && ex && K.EFF[s.id] != null ? '・効率' + K.EFF[s.id] : ''; if (n) held.push('- ' + s.name + '（' + n + '人' + eff + '）'); else none.push(s.name + (eff ? '（' + eff.slice(1) + '）' : '')); });
			L.push(...held);
			if (none.length) L.push('', '### 持っている親がいないスキル（' + none.length + '種）', none.join('／'));
		}
		L.push('', '## 親の一覧');
		const shown = new Set(d.cols.map((s) => s.id));
		d.parents.forEach((p, i) => {
			L.push('', '### 親No.' + String(p.id).replace(/^p/, '') + ' ' + (p.owner === 'friend' ? '（フレンド）' : '（自分）') + ' ' + K.fullName(p.uma) + ' ' + p.date + '登録');
			if (styleNames(K, p).length) L.push('- 脚質: ' + styleNames(K, p).join('・'));
			if (setNames(c, p).length) L.push('- レース/周回セット: ' + setNames(c, p).join('／'));
			fams[i].forEach(({ m, k, sheet }) => {
				L.push('- ' + ROLE[k] + (k ? ' ' + (m.missing ? '（消えた親）' : K.fullName(m.uma)) : '') + ': 青 ' + factor(K.BLUE, m.blue) + '／赤 ' + factor(K.RED, m.red) + '／緑 ' + (m.green == null ? '不明' : (uniqOf(K, m) || '固有') + star(m.green)));
				const white = Object.keys(m.skills || {}).filter((id) => shown.has(id)).map(K.skill).sort((a, b) => a.order - b.order).map((s) => s.name + star(m.skills[s.id]));
				d.extra.forEach((n) => { if (n in sheet) white.push(n + star(sheet[n])); });
				L.push('  - 白: ' + (white.join('／') || 'なし'));
				if (!ex) { const t = c.M.geneText(m, null); if (t !== 'なし') L.push('  - 遺伝子: ' + t); }
			});
		});
		return L.join('\n') + '\n';
	}
	/** 同じ親かを見る中身: 本人と祖の衣装・因子。id・登録日・持ち主・送り先のセットは見ない */
	function parentBody(p, list) {
		const sorted = (o) => Object.keys(o || {}).sort().map((k) => [k, o[k]]);
		const one = (g) => { const q = g.link ? list.find((x) => x.id === g.link) || {} : g; return [q.uma || null, q.blue || null, q.red || null, q.green == null ? null : q.green, sorted(q.skills), sorted(q.genes)]; };
		return JSON.stringify([one(p)].concat((p.gp || []).map(one)));
	}
	/** 「今のデータに足す」。target を書き換え、書き込む親を返す */
	function mergeInto(target, doc, K) {
		const have = new Set(target.parents.map((p) => p.id)), marks = new Set(target.parents.filter((p) => p.mark).map((p) => p.mark.id)), mine = new Map(target.parents.map((p) => [parentBody(p, target.parents), p])), joined = new Set();
		let next = Math.max(target.next, doc.next, ...target.parents.concat(doc.parents).map((p) => (+String(p.id).replace(/^p/, '') || 0) + 1));
		const map = {}, add = [];
		doc.parents.forEach((p) => {
			const same = mine.get(parentBody(p, doc.parents));
			if (same) { map[p.id] = same.id; if (!same.mark && p.mark && !marks.has(p.mark.id)) { same.mark = p.mark; marks.add(p.mark.id); joined.add(same); } const more = (p.sets || []).filter((id) => !(same.sets || []).includes(id)); if (more.length) { K.touch(target, same); same.sets = (same.sets || []).concat(more); joined.add(same); } return; }
			const q = JSON.parse(JSON.stringify(p)); if (have.has(q.id)) { map[p.id] = 'p' + next; q.id = 'p' + next; next++; }
			if (q.mark && marks.has(q.mark.id)) q.mark = Object.assign(K.newMark(), { at: q.mark.at }); // 同じ親を直す前の控え。1つの端末に同じ印の親を2人作らない
			add.push(q);
		});
		add.forEach((q) => { (q.gp || []).forEach((g) => { if (g.link && map[g.link]) g.link = map[g.link]; }); });
		doc.sets.forEach((s) => { const t = target.sets.find((x) => x.id === s.id); if (!t) target.sets.push(s); else Object.keys(s.skills).forEach((id) => { if (!(id in t.skills)) t.skills[id] = Math.max(1, t.sends - 1); }); });
		['none', 'norace'].forEach((k) => { if (!doc[k]) return; if (!target[k]) target[k] = doc[k]; else Object.keys(doc[k].skills).forEach((id) => { if (!(id in target[k].skills)) target[k].skills[id] = Math.max(1, target[k].sends - 1); }); });
		if (doc.exam) { if (!target.exam) target.exam = doc.exam; else Object.keys(doc.exam.skills).forEach((id) => { if (!(id in target.exam.skills)) target.exam.skills[id] = target.exam.sends; }); }
		target.next = Math.max(next, target.next); target.parents = target.parents.concat(add);
		// サポカの編成は、今の端末に無いものだけを足す
		if (!target.builds) target.builds = K.cleanBuilds();
		const builds = K.mergeBuilds(target.builds, doc.builds);
		return { add, put: add.concat([...joined]), builds };
	}
	/** 読み直した保存 doc の親1人を変えて書く。touch は中身を変える前に呼ぶ（端末をまたいで同じ親と分かる印に、直す前の中身を控える） */
	async function editStored(K, doc, id, fn) {
		const p = doc.parents.find((x) => x.id === id); if (!p) throw new Error('親がいない');
		K.touch(doc, p); fn(p); await K.store.putParents([p]);
		return p;
	}
	/** 親を消す。直前に読み直した内容から、消した記録と祖への写しを作る（記録は removeParent より先に作る） */
	async function removeStored(K, id) {
		const doc = K.assemble(await K.store.load()), p = doc.parents.find((x) => x.id === id);
		const gone = p ? K.bury(doc, p) : null, r = K.removeParent(doc, id);
		await K.store.commit({ del: [id], put: r.changed, gone });
		return { changed: r.changed, gone };
	}
	D.io = { editStored, removeStored, exportData, exportTable, exportText, toTsv, toCsv, mergeInto, parentBody };

	D.makeIO = function (T) {
		const C = () => T.C, esc = (s) => T.K.esc(s);
		const X = { table: 'view', text: 'view' };
		const OUT = { backup: 'バックアップ', table: '表データ', text: 'テキストデータ' };
		const lastDay = () => { const t = new Date(T.c.settings.lastExport || NaN); return isNaN(t) ? '-/-/-' : t.getFullYear() + '/' + (t.getMonth() + 1) + '/' + t.getDate(); };
		const b = (attr, label, pri) => '<button type="button" class="u-btn' + (pri ? ' p' : '') + '" ' + attr + '>' + label + '</button>';

		/** ダウンロード（PC の画面なので共有の小窓は使わない） */
		function saveFile(name, text, type) {
			const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
			document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
		}
		function manual(text) {
			T.Win.nav({ title: 'コピーできませんでした', html: () => '<p>下の文を全部選んでコピーしてください。</p><textarea class="u-input d-ta" readonly rows="10"></textarea>', bind: (box) => { const t = box.querySelector('textarea'); t.value = text; setTimeout(() => { t.focus(); t.select(); }, 0); } });
		}
		/** コピー。成功したら true */
		async function copy(text) {
			let ok = false;
			const onCopy = (e) => { e.clipboardData.setData('text/plain', text); e.preventDefault(); ok = true; };
			document.addEventListener('copy', onCopy, true);
			try { document.execCommand('copy'); } catch (e) { /* 次の方法へ */ }
			document.removeEventListener('copy', onCopy, true);
			if (ok) return true;
			try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
		}
		/** 「未所持スキル」の「コピー」: 名前を「、」で並べただけの文 */
		async function copyMissing() {
			const list = C().missing(T.c);
			if (!list.length) return;
			const text = list.map((s) => s.name).join('、');
			if (await copy(text)) T.toast(list.length + '種（' + Array.from(text).length + '字）をコピーしました');
			else manual(text);
		}

		async function run(kind) {
			const c = T.c, table = kind === 'tsv' || kind === 'csv', d = exportData(C(), c, X[table ? 'table' : 'text']);
			if (!d.parents.length) { T.toast('出せる親がいません'); return; }
			if (kind === 'tsv' || kind === 'text') {
				const text = kind === 'tsv' ? toTsv(exportTable(C(), c, d)) : exportText(C(), c, d);
				if (await copy(text)) T.toast((kind === 'tsv' ? '表' : 'テキスト') + 'をコピーしました'); else manual(text);
				return;
			}
			const csv = kind === 'csv', name = 'uma-deck-list-' + today() + (csv ? '.csv' : '.txt');
			saveFile(name, csv ? toCsv(exportTable(C(), c, d)) : exportText(C(), c, d), csv ? 'text/csv' : 'text/plain');
			T.toast('書き出しました（' + name + '）');
		}
		function doExport() {
			const text = JSON.stringify(T.K.buildExport(T.c.doc, T.c.settings)), name = T.K.exportFileName();
			saveFile(name, text, 'application/json');
			T.c.settings.lastExport = new Date().toISOString(); T.saveSettings(); T.render(); T.Win.redraw();
			T.toast('書き出しました（' + name + '・' + Math.round(text.length / 1024) + 'KB）');
		}

		const dataView = {
			title: 'データ出力',
			html() {
				const off = T.c.doc.parents.length ? '' : ' disabled';
				const sec = (kind) => {
					let body;
					if (kind === 'backup') body = '<div class="row">' + b('data-w="import"', '読み込む') + b('data-w="export"', '書き出す (JSON)', true) + '</div><p class="sub">データの形が変わることがあります。ときどき書き出して保存してください。</p>';
					else {
						const opt = (v, label) => { const d = exportData(C(), T.c, v); return '<button type="button" class="d-range" role="radio" data-range="' + v + '" data-kind="' + kind + '" aria-checked="' + (X[kind] === v) + '"' + off + '><b>' + label + '</b><small>親' + d.parents.length + '人・スキル' + (d.cols.length + d.extra.length) + '種</small></button>'; };
						const [cp, file, ext] = kind === 'table' ? ['tsv', 'csv', 'CSV'] : ['text', 'txt', 'TXT'];
						body = '<div class="row" role="radiogroup" aria-label="' + OUT[kind] + 'に出力する内容">' + opt('view', '画面の表示どおり') + opt('all', 'すべて') + '</div><div class="row">' + b('data-xp="' + cp + '"' + off, 'コピー') + b('data-xp="' + file + '"' + off, '書き出す (' + ext + ')', true) + '</div>';
					}
					return '<section class="d-sec"><h3>' + OUT[kind] + (kind === 'backup' ? ' <small class="sub">最後の書き出し：' + lastDay() + '</small>' : '') + '</h3>' + body + '</section>';
				};
				return ['backup', 'table', 'text'].map(sec).join('') + '<input type="file" data-w="file" accept=".json,application/json" hidden>';
			},
			bind(box) {
				box.querySelectorAll('[data-xp]').forEach((x) => { x.onclick = () => run(x.dataset.xp); });
				box.querySelectorAll('[data-range]').forEach((x) => { x.onclick = () => { X[x.dataset.kind] = x.dataset.range; T.Win.redraw(); }; });
				box.querySelector('[data-w="export"]').onclick = doExport;
				const file = box.querySelector('[data-w="file"]');
				box.querySelector('[data-w="import"]').onclick = () => { file.value = ''; file.click(); };
				file.onchange = async () => { const f = file.files[0]; if (f) importText(await f.text(), f.name); };
			}
		};

		const savedNow = async () => T.K.assemble(await T.K.store.load());
		const savedAtText = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s || ''); return m ? m[1] + '/' + m[2] + '/' + m[3] + ' ' + m[4] + ':' + m[5] : String(s || '不明'); };

		/** バックアップで置き換える。知らせの「元に戻す」で、置き換える前のデータと選択に戻せる */
		async function replaceWith(doc, sup) {
			await T.q;
			const c = T.c, S = c.S;
			const before = { doc: await savedNow(), A: S.A, B: S.B, cur: c.settings.cur, view: c.settings.view, sup: c.settings.sup };
			// 消した親の記録は端末のもので、バックアップには入っていないので引き継ぐ
			if (before.doc.gone) doc.gone = before.doc.gone;
			try { await T.K.store.replaceAll(doc); } catch (e) { T.toast('保存できませんでした', 'warn'); return; }
			before.picks = T.K.followPicks(before.doc, doc);
			// 置き換えたデータでは同じ番号が別の親になるので、覚えていた選択は捨てる
			S.A = S.B = null; S.onlyMiss = false; S.six = false; delete c.settings.view;
			if (sup) c.settings.sup = sup;
			await T.saveSettings(); T.bridge.saved(); T.Win.close(); await T.reload(true);
			const after = JSON.stringify(await savedNow());
			T.toast('置き換えました（親' + doc.parents.length + '人）', null, { action: '元に戻す', onAction: () => undoReplace(before, after), ms: 8000 });
		}
		async function undoReplace(before, after) {
			try {
				const now = await savedNow();
				if (JSON.stringify(now) !== after) { T.toast('元に戻せませんでした'); return; }
				await T.K.store.replaceAll(before.doc); T.K.followPicks(now, before.doc, before.picks);
			} catch (e) { T.toast('元に戻せませんでした'); return; }
			const c = T.c; c.settings.cur = before.cur; c.settings.view = before.view; c.settings.sup = before.sup; c.S.A = before.A; c.S.B = before.B;
			await T.saveSettings(); T.bridge.saved(); await T.reload(); T.toast('元に戻しました');
		}
		async function addToCurrent(doc, sup) {
			await T.q;
			let r = null;
			// 足す直前に読み直した内容に足す。直前の登録の控えは消す（一覧を登録の前に丸ごと戻すので、足した分が消える）
			const ok = await T.run(async () => { const now = await savedNow(); r = mergeInto(now, doc, T.K); await T.K.store.commit({ put: r.put, meta: Object.assign({ doc: T.K.docHead(now), [T.K.UNDO_KEY]: null }, r.builds ? { builds: now.builds } : {}) }); });
			if (ok && sup && !T.c.settings.sup) { T.c.settings.sup = sup; await T.saveSettings(); }
			T.Win.close(); await T.reload(true);
			if (ok) T.toast('足しました（親' + r.add.length + '人）');
		}
		function importText(text, name) {
			const r = T.K.parseImport(text);
			if (r.error) { T.Win.nav({ title: '読み込めません', html: () => '<p>' + esc(r.error) + '</p><p class="sub">' + esc(name) + '</p>' }); return; }
			const doc = r.doc;
			T.Win.nav({
				title: '読み込む',
				acts: '<button type="button" class="u-btn p" data-w="rep">置き換える</button><button type="button" class="u-btn" data-w="add">今のデータに足す</button>',
				html: () => '<p class="sub">' + esc(name) + '</p><dl><dt>親</dt><dd>' + doc.parents.length + '人（今は' + T.c.doc.parents.length + '人）</dd><dt>保存日時</dt><dd>' + esc(savedAtText(doc.savedAt)) + '</dd><dt>版</dt><dd>' + r.fromSchema + (r.migrated ? '（今の形に直して読みます）' : '') + '</dd></dl>',
				bind: (box) => {
					box.querySelector('[data-w="rep"]').onclick = () => replaceWith(doc, r.sup);
					box.querySelector('[data-w="add"]').onclick = () => addToCurrent(doc, r.sup);
				}
			});
		}
		return { open: () => T.Win.open(dataView), copyMissing: copyMissing };
	};
})();
