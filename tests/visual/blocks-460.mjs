// T460（2026-12-30）の検査。端末をまたいで同じ親と分かる印（mark）・直した日時・消した親の記録（gone）。
//  (1) 登録・直す・取り消す・消す・控えのファイル（Deck の中核）
//  (2) Deck の画面: 持ち主を直す・親を消す・バックアップを足す／置き換える
// run-smoke.mjs の末尾から register460() で呼ばれる（`npm run test:visual -- --only=T460`）。
export async function register460({ block, assert, browser, base }) {
	const open = async () => {
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
		const page = await ctx.newPage();
		const errs = [];
		page.on('pageerror', (e) => errs.push(String(e)));
		await page.goto(base + '/deck-alpha-register.html');
		await page.waitForFunction(() => window.DeckAlpha && window.UmaDeckSend, null, { timeout: 15000 });
		return { ctx, page, errs };
	};
	const ID = /^[0-9a-f]{24}$/;

	await block('T460(1) 印: 登録で付く・直すと日時が進む・前からいる親は直すまで変わらない・取り消し・消した記録・控え', async () => {
		const { ctx, page, errs } = await open();
		const r = await page.evaluate(async () => {
			const K = window.DeckAlpha, U = window.UmaDeckSend, clone = (x) => JSON.parse(JSON.stringify(x)), out = {};
			const cs = K.D.costumes.filter((c) => (c.uniq || []).length === 1);
			const mk = (id, uma, skills, more) => Object.assign({ id, date: '2026-12-01', no: 1, owner: 'self', sets: [], tags: { style: [] }, gp: [], uma, blue: ['speed', 3], red: ['turf', 2], green: 2, skills, genes: {} }, more);
			// p1・p2 … 前からいる親（印なし）。p2 の祖1は p1
			const p1 = mk('p1', cs[0].id, { 1: 2, 2: 1, 3: 3 }), p2 = mk('p2', cs[1].id, { 4: 1 }, { gp: [{ link: 'p1' }, { uma: cs[2].id, blue: null, red: null, green: null, skills: { 5: 1 }, genes: {} }] });
			await K.store.replaceAll(Object.assign(K.emptyDoc(), { next: 3, parents: [p1, p2] }));
			const load = async () => (await U.loadDoc()).doc, key = (d, id) => K.contentKey(d, d.parents.find((x) => x.id === id));
			const other = clone(await load());   // もう片方の端末（まだ何も直していない）
			const k1 = key(other, 'p1'), k2 = key(other, 'p2');
			// 別の端末では id もスキルの並びも違う
			const re = clone(other); re.parents[0].id = 'p9'; re.parents[0].skills = { 3: 3, 2: 1, 1: 2 }; re.parents[0].owner = 'friend'; re.parents[1].gp[0].link = 'p9';
			out.sameKey = [key(re, 'p9') === k1, key(re, 'p2') === k2, k1 !== k2]; out.keyLen = k1.length;
			// 新しく登録する
			const person = (c, skills) => ({ uma: c.id, green: [c.uniq[0], 2], greenCands: null, blue: ['speed', 3], red: ['turf', 2], skills, genes: {}, sheet: {}, read: { v: 1, ids: '1-30' }, img: null });
			const json = { format: 'uma-deck-send', v: 1, sentAt: new Date().toISOString(), from: 'star', race: null, style: null, owner: 'self', send: ['1'], persons: [person(cs[5], { 7: 1, 8: 2 }), person(cs[6], { 9: 1 }), person(cs[7], { 10: 2 })] };
			const reg = await U.register(json);
			let d = await load(), n = d.parents.find((x) => x.id === reg.parentId);
			out.fresh = clone(n.mark); out.gpMark = n.gp.some((g) => g.mark); out.oldSame = JSON.stringify(d.parents.slice(0, 2)) === JSON.stringify([p1, p2]);
			// 直す
			await U.setOwner(reg.parentId, 'friend'); await U.setOwner('p1', 'friend');
			d = await load(); out.edited = clone(d.parents.find((x) => x.id === reg.parentId).mark); out.edited1 = clone(d.parents[0].mark); out.k1 = k1;
			// 前からいる親を直しても、直していない端末の同じ親と比べられる（紐づけた祖を直しても同じ）
			d.parents[0].skills[1] = 3; await K.store.putParents([d.parents[0]]); d = await load();
			out.keyKept = [key(d, 'p1') === k1, key(d, 'p2') === k2, !d.parents[1].mark];
			// 控えのファイル: 印は入り、消した記録は入らない
			d.gone = [{ key: 'x', at: 'y' }]; const back = K.parseImport(JSON.stringify(K.buildExport(d)));
			out.file = [JSON.stringify(back.doc.parents) === JSON.stringify(d.parents), !('gone' in K.buildExport(d)), !('gone' in back.doc)]; delete d.gone;
			// p1 を消す: p2 の祖に写しても、比べる中身は前のまま。消した記録が残る
			const gone = K.bury(d, d.parents[0]), del = K.removeParent(d, 'p1');
			await K.store.commit({ del: ['p1'], put: del.changed, gone });
			d = await load(); out.keyAfterDel = key(d, 'p2') === k2; out.gone = clone(d.gone); out.gone1 = out.edited1.id;
			await K.store.putHead(d); d = await load(); out.goneKept = d.gone.length;
			// 登録の取り消し: 足した親の記録が残る
			await K.undoLast(reg.undoId); d = await load(); out.undo = [d.parents.map((x) => x.id), d.gone.length, d.gone[1] && d.gone[1].id === out.fresh.id];
			// 時計が戻っていても、直した日時は前より後
			const f = mk('p8', cs[0].id, {}, { mark: { id: 'a', at: '2099-01-01T00:00:00.000Z' } }); K.touch(d, f); out.clock = f.mark.at > '2099-01-01T00:00:00.000Z';
			const ids = new Set(); for (let i = 0; i < 500; i++) ids.add(K.newMark().id); out.uniq = ids.size;
			return out;
		});
		assert(ID.test(r.fresh.id) && Object.keys(r.fresh).join() === 'id,at' && !isNaN(Date.parse(r.fresh.at)) && !r.gpMark && r.uniq === 500, 'T460(1) 新しく登録した親に、乱数の印と日時だけが付く（祖には付けない）', r.fresh);
		assert(r.oldSame, 'T460(1) 登録しても、前からいる親は1字も変わらない', null);
		assert(r.edited.id === r.fresh.id && r.edited.at > r.fresh.at && !r.edited.was, 'T460(1) 直すと日時だけが進み、印は同じ', r.edited);
		assert(ID.test(r.edited1.id) && r.edited1.was === r.k1, 'T460(1) 前からいる親は、直したときに印が付き、直す前の中身を控える', r.edited1);
		assert(r.sameKey.every(Boolean) && r.keyLen < 40, 'T460(1) 番号・並び・持ち主が違っても、中身が同じなら同じ親と分かる', r.sameKey);
		assert(r.keyKept.every(Boolean), 'T460(1) 片方の端末だけで直した親も、直していない端末の親と同じと分かる', r.keyKept);
		assert(r.file.every(Boolean), 'T460(1) 控えのファイルに印は入り、消した記録は入らない', r.file);
		assert(r.keyAfterDel, 'T460(1) 祖に紐づけた親を消しても、残った親の比べ方は変わらない', null);
		assert(r.gone.length === 1 && r.gone[0].id === r.gone1 && r.gone[0].key === r.k1 && r.goneKept === 1, 'T460(1) 消した親の記録が残り、ほかの保存でも消えない', r.gone);
		assert(r.undo[0].join() === 'p2' && r.undo[1] === 2 && r.undo[2], 'T460(1) 登録を取り消した親も、消した記録に入る', r.undo);
		assert(r.clock, 'T460(1) 端末の時計が戻っていても、直した日時は前より後になる', null);
		assert(errs.length === 0, 'T460(1) エラー0', errs);
		await ctx.close();
	});

	await block('T460(2) Deck の画面: 持ち主を直す・親を消す・バックアップを足す／置き換える', async () => {
		const { ctx, page, errs } = await open();
		await page.evaluate(async () => {
			const K = window.DeckAlpha, cs = K.D.costumes;
			const mk = (n) => ({ id: 'p' + n, date: '2026-12-01', no: n, owner: 'self', sets: [], tags: { style: [] }, gp: [], uma: cs[n].id, blue: ['speed', 3], red: ['turf', 2], green: 2, skills: { [n]: 1 }, genes: {} });
			await K.store.replaceAll(Object.assign(K.emptyDoc(), { next: 4, parents: [mk(1), mk(2), Object.assign(mk(3), { mark: K.newMark() })] }));
		});
		await page.goto(base + '/deck-alpha.html');
		await page.waitForFunction(() => window.__deckAlpha && window.__deckAlpha.S.doc && window.__deckAlpha.S.doc.parents.length === 3);
		const saved = () => page.evaluate(async () => { const l = await window.DeckAlpha.store.load(); return { parents: l.parents, gone: (l.meta.doc || {}).gone || [] }; });
		const file = async (json, act) => {
			await page.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(json) });
			await page.waitForSelector('#sheetIn [' + act + ']'); await page.click('#sheetIn [' + act + ']');
			await page.waitForFunction(() => /足しました|置き換えました/.test(document.getElementById('toast').textContent)); await page.waitForTimeout(200);
			await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
		};
		const s0 = await saved();
		assert(s0.parents.filter((p) => p.mark).length === 1 && !s0.gone.length, 'T460(2) 開いただけでは、前からいる親に印を付けない', s0.parents.map((p) => p.mark));
		const json = await page.evaluate(() => JSON.stringify(window.DeckAlpha.buildExport(window.__deckAlpha.S.doc)));
		// 1人を直し、1人を消す（画面の部品と同じ手順）
		await page.click('th[data-c] >> nth=0'); await page.click('#sheetIn [data-owner="friend"]'); await page.waitForTimeout(200);
		const s1 = await saved(), hit = s1.parents.filter((p) => p.owner === 'friend');
		assert(hit.length === 1 && hit[0].mark && ID.test(hit[0].mark.id), 'T460(2) 持ち主を直した親に印が付く', hit.map((p) => p.mark));
		assert(s1.parents.filter((p) => p.id !== hit[0].id).every((p) => JSON.stringify(p) === JSON.stringify(s0.parents.find((q) => q.id === p.id))), 'T460(2) ほかの親は1字も変わらない', null);
		await page.click('#sheetIn [data-del]'); await page.click('#sheetIn [data-go]'); await page.waitForTimeout(300);
		const s2 = await saved();
		assert(s2.parents.length === 2 && s2.gone.length === 1 && s2.gone[0].id === hit[0].mark.id && s2.gone[0].key, 'T460(2) 消した親の記録が1つ残る', s2.gone);
		// 足す: いない1人だけが戻り、記録は残る（戻った親は、消した記録と中身が同じ）
		await file(json, 'data-add');
		const s3 = await saved(), back = s3.parents.find((p) => !s2.parents.some((q) => q.id === p.id));
		assert(s3.parents.length === 3 && s3.gone.length === 1 && await page.evaluate((p) => window.DeckAlpha.contentKey(window.__deckAlpha.S.doc, p), back) === s2.gone[0].key, 'T460(2) バックアップを足すと、いない親だけが戻る', { n: s3.parents.length, gone: s3.gone });
		// 印の付いたバックアップを、印の無い同じ親に足すと、同じ印になる
		const marked = await page.evaluate(() => { const d = JSON.parse(JSON.stringify(window.__deckAlpha.S.doc)); d.parents.forEach((p) => { if (!p.mark) p.mark = window.DeckAlpha.newMark(); }); return JSON.stringify(window.DeckAlpha.buildExport(d)); });
		await file(marked, 'data-add');
		const s4 = await saved(), want = JSON.parse(marked).parents;
		assert(s4.parents.length === 3 && s4.parents.every((p) => p.mark && want.some((q) => q.id === p.id && q.mark.id === p.mark.id)), 'T460(2) 同じ親には、バックアップの印がそのまま付く', s4.parents.map((p) => p.mark));
		// 置き換える: 親はバックアップのとおり。消した記録は残る
		await file(json, 'data-rep');
		const s5 = await saved();
		assert(JSON.stringify(s5.parents) === JSON.stringify(JSON.parse(json).parents) && s5.gone.length === 1, 'T460(2) 置き換えると、親はバックアップのとおりで、消した記録は残る', { n: s5.parents.length, gone: s5.gone.length });
		assert(errs.length === 0, 'T460(2) エラー0', errs);
		await ctx.close();
	});
}
