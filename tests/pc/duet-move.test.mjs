// 保存データの引き継ぎ（share-server/site/move-core.js）の検査。ブラウザの保存は、メモリの上の作り物で置き換える。
import vm from 'node:vm';

const clone = (x) => (x === undefined ? undefined : structuredClone(x));

/** 1台の端末の保存。dead にすると、以後の書き込みは全部失敗する（ページが途中で閉じられたのと同じ残り方） */
function device() {
	return { local: new Map(), dbs: new Map(), dead: false, dieOnLocal: false };
}

function open(dev) {
	const later = (f) => queueMicrotask(f);
	const storage = {
		get length() { return dev.local.size; },
		key: (i) => [...dev.local.keys()][i] ?? null,
		getItem: (k) => (dev.local.has(k) ? dev.local.get(k) : null),
		setItem(k, v) { this.guard(); dev.local.set(k, String(v)); },
		removeItem(k) { this.guard(); dev.local.delete(k); },
		guard() { if (dev.dieOnLocal) dev.dead = true; if (dev.dead) throw new Error('dead'); },
	};
	const indexedDB = {
		open(name) {
			const q = {};
			later(() => {
				const made = !dev.dbs.has(name), stores = dev.dbs.get(name) || new Map();
				let aborted = false;
				const db = {
					objectStoreNames: { contains: (n) => stores.has(n) },
					createObjectStore: (n, o) => { stores.set(n, { keyPath: o && o.keyPath, rows: new Map() }); },
					close() {},
					transaction(names, mode) {
						const t = { objectStore: (n) => {
							const s = stores.get(n);
							const write = (f) => { if (dev.dead) throw new Error('dead'); f(); return {}; };
							return {
								put: (v, k) => write(() => s.rows.set(s.keyPath ? v[s.keyPath] : k, clone(v))),
								delete: (k) => write(() => s.rows.delete(k)),
								clear: () => write(() => s.rows.clear()),
								get: (k) => ({ result: clone(s.rows.get(k)) }),
								getAll: () => ({ result: [...s.rows.values()].map(clone) }),
							};
						} };
						later(() => later(() => t.oncomplete && t.oncomplete()));
						return t;
					},
				};
				q.result = db;
				if (made && q.onupgradeneeded) {
					q.transaction = { abort: () => { aborted = true; } };
					q.onupgradeneeded();
				}
				if (aborted) { q.onerror({ preventDefault() {} }); return; }
				dev.dbs.set(name, stores);
				q.onsuccess();
			});
			return q;
		},
	};
	const window = {};
	const ctx = { window, indexedDB, localStorage: storage, navigator: {}, Date, JSON, Object, Array, Promise, Error, parseInt, Math };
	return { ctx, window };
}

export default async ({ check, read, exists }) => {
	const FILE = 'share-server/site/move-core.js';
	let src;
	try { src = read(FILE); } catch (e) { return; } // 引き継ぎが無い版では何も見ない
	const load = (dev) => { const { ctx, window } = open(dev); vm.runInNewContext(src, ctx); return window.UmaMove; };

	const USER = 'umaSkillDeck:userData';
	const data = (names) => ({ format: 'uma-move', v: 1, savedAt: null, rev: null, local: { [USER]: JSON.stringify({ templates: names.map((n) => ({ name: n, skillIds: [] })) }) }, deck: { parents: [], meta: [] } });
	const names = (dev) => { const u = JSON.parse(dev.local.get(USER) || '{}'); return (u.templates || []).map((t) => t.name).join(','); };
	const backupNames = async (M) => { const b = await M.backup(); return b ? JSON.parse(b.local[USER]).templates.map((t) => t.name).join(',') : null; };
	const parent = (id) => ({ id, date: '2026-12-20', skills: {}, genes: {} });

	/* 読み替えの辞書だけを作った人（T670 の番号5） */
	{
		const DICT = 'uma-special-ocr-dict', dev = device(), M = load(dev);
		const own = (v) => M.summary({ local: { [DICT]: v }, deck: { parents: [], meta: [] } }).own;
		check(own('直線→直腺'), '読み替えの辞書だけでも、作ったデータがある');
		check(!own('') && !own(' \n'), '空の辞書は、作ったデータに数えない');
		dev.local.set(DICT, 'A→B');
		await M.apply(data(['旧']));
		const b = await M.backup();
		check(!!b && b.local[DICT] === 'A→B', '辞書だけの端末で引き継いでも、控えが残る');
		await M.undo();
		check(dev.local.get(DICT) === 'A→B', '「元に戻す」で辞書が戻る');
		/* 引き継いだあとに辞書を書き足してからもう一度引き継ぐと、書き足した分が控えに入る */
		await M.apply(data(['旧'])); dev.local.set(DICT, 'C→D'); await M.apply(data(['旧']));
		check(((await M.backup()) || { local: {} }).local[DICT] === 'C→D', '引き継いだあとに書いた辞書も、次の引き継ぎの控えに入る');
	}

	/* 下書きだけの人も「作ったデータがある」 */
	{
		const M = load(device());
		const own = (local) => M.summary({ local, deck: { parents: [], meta: [] } }).own;
		check(own({ 'umaSkillDeck:draftScope:special': JSON.stringify({ skillIds: ['a'], name: '' }) }), '②の下書きだけでも、作ったデータがある');
		check(own({ 'umaSkillDeck:draftRoster:special': JSON.stringify({ umaId: 'u1', cardIds: [] }) }), '①の下書きだけでも、作ったデータがある');
		check(!own({ 'umaSkillDeck:draftScope:special': JSON.stringify({ skillIds: [], name: '' }), 'umaSkillDeck:draftRoster:special': JSON.stringify({ umaId: '', cardIds: [null] }) }), '空の下書きは数えない');
	}

	/* 2回引き継いでも、最初の控えが残る（間に何も作っていないとき） */
	{
		const dev = device(), M = load(dev);
		dev.local.set(USER, data(['mine']).local[USER]);
		await M.apply(data(['old1']));
		await M.apply(data(['old2']));
		check(await backupNames(M) === 'mine', '2回目の引き継ぎで、最初の控えを上書きしない', await backupNames(M));
		await M.undo();
		check(names(dev) === 'mine', '控えに戻る', names(dev));
		check(await backupNames(M) === 'old2', 'もう一度戻すと行き来できる', await backupNames(M));
		await M.undo();
		check(names(dev) === 'old2', '行き来して引き継いだ分に戻る', names(dev));
	}

	/* 引き継いだあとに自分で足していたら、次の引き継ぎの控えは今の中身 */
	{
		const dev = device(), M = load(dev);
		dev.local.set(USER, data(['mine']).local[USER]);
		await M.apply(data(['old1']));
		dev.local.set(USER, data(['old1', 'new']).local[USER]);
		await M.apply(data(['old2']));
		check(await backupNames(M) === 'old1,new', '足した分がある中身は控えになる', await backupNames(M));
	}

	/* 書いている途中で閉じられたとき、混ざった中身を控えにしない */
	{
		const dev = device(), M = load(dev);
		dev.local.set(USER, data(['mine']).local[USER]);
		const next = data(['old1']); next.deck.parents = [parent('p1')];
		dev.dieOnLocal = true; // 親を書いたあと、localStorage を書く前に閉じる
		await M.apply(next).catch(() => {});
		dev.dead = false; dev.dieOnLocal = false;
		const M2 = load(dev);
		await M2.apply(next);
		check(await backupNames(M2) === 'mine', '途中で閉じられたあとにやり直しても、控えは元の中身', await backupNames(M2));
		await M2.undo();
		check(names(dev) === 'mine' && (await M2.collect()).deck.parents.length === 0, '元の中身に戻る', names(dev));
	}

	/* 「元に戻す」の途中で閉じられても、控えは失われない */
	{
		const dev = device(), M = load(dev);
		dev.local.set(USER, data(['mine']).local[USER]);
		const next = data(['old1']); next.deck.parents = [parent('p1')];
		await M.apply(next);
		dev.dieOnLocal = true;
		await M.undo().catch(() => {});
		dev.dead = false; dev.dieOnLocal = false;
		const M2 = load(dev);
		check(await backupNames(M2) === 'mine', '戻している途中で閉じられても、控えは元の中身', await backupNames(M2));
		await M2.undo();
		check(names(dev) === 'mine', 'やり直すと元に戻る', names(dev));
	}

	/* 「使い方の記録を送らない」は、引き継ぎ先の選びを残す */
	{
		const dev = device(), M = load(dev);
		dev.local.set('uma-usage-off', '1');
		await M.apply(data(['old1']));
		check(dev.local.get('uma-usage-off') === '1', '引き継いでも「送らない」のまま');
		await M.undo();
		check(dev.local.get('uma-usage-off') === '1', '元に戻しても「送らない」のまま');

		dev.local.set('uma-tools-ui', 'old');
		const moved = data(['old2']); moved.local['uma-tools-ui'] = 'new';
		await M.apply(moved);
		check(dev.local.get('uma-tools-ui') === 'old', '引き継いでも、画面の新旧の選びはこのまま');
	}
};
