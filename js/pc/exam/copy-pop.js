/* js/pc/exam/copy-pop.js — UmaExam の「コピーする並びを選ぶ」の小窓と、コピーのボタン。PC版とスマホ版の両方が使う（中身は orders.js、見た目は css/pc/copy-pop.css）。 */
(function () {
	'use strict';
	const UmaPc = window.UmaPc;
	const exam = UmaPc.exam = UmaPc.exam || {};

	const ABOUT = {
		tool: 'ほかのツールや、自分で作った表に読み込ませるためのコピーです。因子ごとに決まった ID を付けて、ID・因子の名前・★の数を渡します。並びが変わっても、受け取る側は ID で同じ因子を探せます。',
		guide: '何行目がどの因子かを書いたファイルです。この並びの★を読み込む道具を AI に作ってもらうときに、コピーした★と一緒に渡します。'
	};

	/** チェックした並びのコピーのボタン。描く前に orders.ready() を確かめる */
	exam.copyButtons = (orders, kit) => orders.buttons().map((b) =>
		kit.button(b.text, 'u-btn' + (b.set === null || b.text.indexOf('（') === -1 ? '' : b.set ? ' mB' : ' mA'), () => orders.copy(b.key, b.set), { 'data-copy': b.key + (b.set === null ? '' : b.set) }));

	/** ボタンの下の知らせ（無ければ null） */
	exam.copyNotes = function (orders, kit, cls) {
		const warn = orders.warnings(), left = orders.omitted();
		if (!warn.length && !left.length) return null;
		return kit.h('div', { class: cls }, warn.map((t) => kit.h('div', {}, t)), omittedBox(kit, left));
	};
	const omittedBox = (kit, list) => (list.length ? kit.h('details', { class: 'cpo-om' }, kit.h('summary', {}, '入れなかった因子：' + list.length + '件'), list.map((t) => kit.h('div', {}, t))) : null);

	/** 小窓を開く。at は shell.openPop の場所 */
	exam.openCopyPop = function (orders, kit, shell, at, onClose) {
		const h = kit.h;
		let told = '', redraw = null;   // told … 開いている「?」の説明
		const ask = (id, label) => kit.button('?', 'u-btn cpo-q', () => { told = told === id ? '' : id; redraw(true); }, { 'aria-label': label + 'の説明を見る', 'aria-expanded': String(told === id), 'data-k': '?' + id });
		const answer = (id, text) => (told === id ? h('p', { class: 'cpo-a' }, text) : null);
		const sized = (n) => (n === null ? '' : n + '行');

		function table(v) {
			if (v.people) {
				const two = v.people.slice(0, 2), more = v.people.slice(2).map((p) => p.label).join('・');
				return h('table', {}, h('thead', {}, h('tr', {}, two.map((p) => [h('th', { class: 'n' }, p.label), h('th', {}, '★')]).flat())),
					h('tbody', {}, h('tr', { class: 's' }, h('td', { colspan: two.length * 2 }, '持っている因子だけ')),
						Array.from({ length: 12 }, (_, i) => h('tr', {}, two.map((p) => [h('td', { class: 'n v' }, p.rows[i][0]), h('td', { class: 'v' }, p.rows[i][0] ? p.rows[i][1] : '')]).flat())),
						h('tr', { class: 'm' }, h('td', { colspan: two.length * 2 }, '…' + v.rows + '行まで' + (more ? '。右に' + more + 'も続く' : '')))));
			}
			const span = v.labels.length + (v.ids ? 2 : 1), many = v.sections.length === 1 ? 14 : v.sections.length < 4 ? 6 : 3;
			return h('table', {}, h('thead', {}, h('tr', {}, v.ids ? h('th', { class: 'n' }, 'ID') : null, h('th', { class: 'n' }, v.ids ? '因子' : v.named ? '因子の名前' : '（名前はコピーされない）'), v.labels.map((l) => h('th', {}, l)))),
				h('tbody', {}, v.sections.map((s) => {
					const show = s.rows.length <= many + 1 ? s.rows : s.rows.slice(0, many);
					return [h('tr', { class: 's' }, h('td', { colspan: span }, s.title, h('span', {}, s.rows.length + '行')))]
						.concat(show.map((r) => h('tr', {}, v.ids ? h('td', { class: 'n v', title: exam.publicId(r.id) }, exam.publicId(r.id)) : null, h('td', { class: 'n' + (v.named ? ' v' : ''), title: r.name }, r.name), v.labels.map((_, c) => h('td', { class: 'v' }, v.cell(r, c))))))
						.concat(s.rows.length > show.length ? [h('tr', { class: 'm' }, h('td', { colspan: span }, '…あと' + (s.rows.length - show.length) + '行'))] : []);
				}).flat()));
		}
		const column = (b) => {
			const v = orders.view(b.key, b.set);
			return h('section', { class: 'cpo-c', 'data-col': b.key, style: '--n:' + (v.people ? 3 : v.labels.length + (v.ids ? 3 : 0)) },
				h('header', {}, h('b', {}, v.title), h('i', {}, v.rows + '行 × ' + v.cols + '列')),
				h('div', { class: 'cpo-t' }, table(v), v.people ? omittedBox(kit, v.omitted) : null),
				answer('guide:' + b.key, ABOUT.guide),
				h('footer', {}, kit.button('コピー', 'u-btn p', () => orders.copy(b.key, b.set), { 'aria-label': b.text }),
					orders.described(b.key) ? [kit.button('AI用の説明を保存', 'u-btn cpo-s', () => orders.saveGuide(b.key), { 'data-guide': b.key }), ask('guide:' + b.key, 'AI用の説明を保存')] : null));
		};

		shell.openPop('コピーする並び', (box) => {
			const list = h('div', { class: 'cpo-l' }), prev = h('div', { class: 'cpo-p' });
			box.append(h('div', { class: 'cpo' }, list, prev));
			const draw = (shownKey) => {
				const top = list.scrollTop, left = prev.scrollLeft, held = shell.root.activeElement && shell.root.activeElement.getAttribute('data-k');
				const row = (o) => {
					const el = kit.check(h('span', { class: 'cpo-n' }, h('b', {}, o.label), h('i', {}, sized(o.rows))), o.on, (v) => { orders.toggle(o.key, v); draw(v ? o.key : ''); });
					el.querySelector('input').setAttribute('data-k', o.key);
					return el;
				};
				const groups = () => {
					const gs = orders.groups();
					return gs.map((x, i) => {
						const el = kit.check(h('span', { class: 'cpo-n' }, x.group, h('i', {}, sized(x.rows))), x.on, (v) => { orders.toggleGroup(i, v); draw(); });
						el.querySelector('input').setAttribute('data-k', 'g:' + x.group);
						const move = (by, text, name, off) => kit.button(text, 'cpo-mv', () => { orders.moveGroup(i, by); draw(); }, { 'aria-label': x.group + 'を' + name + 'へ', disabled: off, 'data-k': name + ':' + x.group });
						return h('div', { class: 'cpo-g' }, el, move(-1, '↑', '上', i === 0), move(1, '↓', '下', i === gs.length - 1));
					});
				};
				const items = orders.list(), custom = items.find((o) => o.key === 'custom'), tool = items.find((o) => o.key === 'tool');
				const named = kit.check('因子の名前も付ける', orders.names(), (v) => { orders.setNames(v); draw(); });
				named.querySelector('input').setAttribute('data-k', 'names');
				list.replaceChildren(...items.filter((o) => o !== custom && o !== tool).map(row), h('hr', {}), row(custom), ...(custom.on ? groups() : []), h('hr', {}), named,
					h('hr', {}), h('div', { class: 'cpo-r' }, row(tool), ask('tool', tool.label)), ...[answer('tool', ABOUT.tool)].filter(Boolean));
				const cols = orders.buttons();
				prev.replaceChildren(...(cols.length ? cols.map(column) : [h('p', {}, '並びにチェックを入れると、ここにコピーされる中身が出ます。')]));
				list.scrollTop = top;
				prev.scrollLeft = left;
				if (held) { const e = box.querySelector('[data-k="' + held + '"]'); if (e) e.focus({ preventScroll: true }); }
				if (shownKey) { const c = prev.querySelector('[data-col="' + shownKey + '"]'); if (c) prev.scrollLeft = Math.max(0, c.offsetLeft - prev.offsetLeft - 8); }
			};
			// 説明は一覧のいちばん下に出るので、見える所まで送る
			redraw = (show) => { draw(); const a = show && box.querySelector('.cpo-a'); if (a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
			draw();
		}, onClose, at);
	};
})();
