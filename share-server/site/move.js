/* move.html の動き。受け取って書くのは move-core.js。前のサイトの住所は move-config.js（組み立てのときに作る） */
(function () {
	'use strict';
	const OLD_ORIGIN = window.UMA_OLD.origin, OLD_URL = window.UMA_OLD.url;
	// 引き継がない人の行き先は旧サイトの UmaStar（url は引き継ぎの案内のページなので、同じ置き場の special.html）
	const OLD_TOOL = OLD_URL.replace(/[^/]*$/, '') + 'special.html';
	const M = window.UmaMove, v = document.getElementById('v'), f = document.getElementById('f');
	const PAGES = { 'special.html': 'UmaStar', 'exam.html': 'UmaExam', 'deck-alpha.html': 'Deck' };
	let page = 'special.html', opener_ = window.opener, got = false;
	const ERR = { format: '引き継ぎ用のファイルではないようです。', version: '新しい形のファイルです。ページを開き直してください。', broken: 'ファイルがこわれているようです。', size: 'ファイルが大きすぎます。' };
	const day = (t) => { if (!t) return '—'; const d = new Date(t); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
	const rows = (s) => '<dl><dt>Deck の親</dt><dd>' + s.parents + '人</dd><dt>UmaStar のセット</dt><dd>' + s.sets + '件</dd></dl>';
	const btn = (id, t, pri) => '<button type="button" class="b' + (pri ? ' pri' : '') + '" id="' + id + '">' + t + '</button>';
	const openBtn = () => '<a class="b pri" href="' + page + '">新サイトの ' + PAGES[page] + ' を開く</a>';
	const on = (id, fn) => { document.getElementById(id).onclick = fn; };
	const tell = (state) => { if (window.UmaUse) { if (state === 'done') UmaUse.hit('move_done'); if (state === 'failed') UmaUse.hit('move_fail'); } try { if (opener_) opener_.postMessage({ uma: 'move', state }, OLD_ORIGIN); } catch (e) { /* 前のサイトの窓が閉じられていても、こちらは済んでいる */ } };

	function start(msg) {
		v.innerHTML = '<h1>旧サイトから引き継ぐ</h1><p>旧サイト（oimo3841.github.io）で登録した親・セット・設定を、新サイト（UmaSheet）に移します。</p>' + (msg ? '<p class="er">' + msg + '</p>' : '') + (window.UMA_OLD.guide ? '<a class="b pri" href="' + OLD_URL + '">旧サイトを開いて引き継ぐ</a>' : '') + btn('pick', 'ファイルを選んで引き継ぐ', !window.UMA_OLD.guide) + '<a class="b" href="' + OLD_TOOL + '">引き続き旧サイトを使う</a>';
		on('pick', () => f.click());
		// 前に入れ替えたときの控えがある間は、ここからも戻せる
		M.backup().then((b) => {
			if (!b || !document.getElementById('pick')) return;
			const s = M.summary(b);
			document.getElementById('pick').insertAdjacentHTML('afterend', btn('back', (b.moved ? '引き継いだ分' : '引き継ぐ前の状態') + 'に戻す（親' + s.parents + '人・セット' + s.sets + '件）'));
			on('back', async () => { try { await M.undo(); done(M.summary(await M.collect()), '元に戻しました', true); } catch (e) { fail(); } });
		}).catch(() => { /* 控えが読めない端末では出さない */ });
	}
	function done(s, title, undo) {
		v.innerHTML = '<h1>' + title + '</h1>' + rows(s) + openBtn() + (undo ? btn('undo', '元に戻す') : '');
		if (undo) on('undo', async () => { try { await M.undo(); done(M.summary(await M.collect()), '元に戻しました', false); } catch (e) { fail(); } });
	}
	function fail() { tell('failed'); start('引き継げませんでした。旧サイトの分はそのままです。'); }
	async function write(d, undo) { try { await M.apply(d); done(M.summary(d), '引き継げました', undo); tell('done'); } catch (e) { fail(); } }
	async function receive(raw) {
		const r = M.check(raw); if (r.error) { tell('failed'); start(ERR[r.error]); return; }
		let cur; try { cur = await M.collect(); } catch (e) { fail(); return; }
		const a = M.summary(r.data), b = M.summary(cur);
		if (M.same(cur, M.keepShare(r.data, cur))) { done(a, '引き継ぎ済みです', false); tell('done'); return; }
		if (!b.own) { write(r.data, false); return; }
		v.innerHTML = '<h1>どちらを使いますか？</h1><p>選んだ方だけが残ります。合わせることはできません。</p><dl class="two"><dt></dt><dd class="h">旧サイトの分</dd><dd class="h">新サイトの分</dd><dt>Deck の親</dt><dd>' + a.parents + '人</dd><dd>' + b.parents + '人</dd><dt>UmaStar のセット</dt><dd>' + a.sets + '件</dd><dd>' + b.sets + '件</dd><dt>最後に保存した日</dt><dd>' + day(a.saved) + '</dd><dd>' + day(b.saved) + '</dd></dl>' + btn('rep', '旧サイトの分に入れ替える') + btn('keep', '新サイトの分のまま使う');
		on('rep', () => write(r.data, true)); on('keep', () => { done(b, '新サイトの分をそのまま使います', false); tell('kept'); });
	}
	f.onchange = async () => { const x = f.files[0]; f.value = ''; if (!x) return; let j = null; try { if (x.size < 40000000) j = JSON.parse(await x.text()); } catch (e) { j = null; } receive(j); };
	/* 受け取るのは、このページを開いた前のサイトの窓からの1回だけ */
	window.addEventListener('message', (e) => {
		if (e.origin !== OLD_ORIGIN || e.source !== opener_ || !e.data || e.data.uma !== 'move' || got) return;
		got = true; if (Object.prototype.hasOwnProperty.call(PAGES, e.data.page)) page = e.data.page; receive(e.data.data);
	});
	if (opener_) {
		v.innerHTML = '<h1>引き継いでいます…</h1>'; tell('ready');
		setTimeout(() => { if (!got) start('旧サイトから届きませんでした。もう一度お試しください。'); }, 10000);
	} else start('');
})();
