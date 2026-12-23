// ページ・共通ファイルの、いちばん外側の関数を取り出す（fn-list.mjs と watch.mjs が使う）。
import { functionBody, functionNode, htmlTokens, jsStatements, pageScripts } from './code.mjs';

/**
 * @param {string} file パス（.html なら、中の <script> を全部読む） @param {string} src 中身
 * @returns {{ name, key（名前を含む中身の鍵）, bodyKey（名前を除いた鍵）, size（中身の字句の数）, sizes（動いた関数の記録に出る字数）, line, lines }[]}
 */
export function functionsOf(file, src) {
	const out = [];
	const scripts = file.endsWith('.html') ? pageScripts(htmlTokens(src)).filter((s) => !s.src) : [{ code: src, line: 1 }];
	for (const s of scripts) {
		for (const st of jsStatements(s.code, file)) {
			const fn = functionNode(st);
			if (!fn) continue;
			const n = fn.end - fn.start;
			// async の関数は、記録の始まりが async の語の前か後かが形で違うので、両方を当てる
			out.push({ name: st.names[0], key: st.key, ...functionBody(st, fn), sizes: fn.async ? [n, n - 'async '.length] : [n], line: s.line + st.line - 1, lines: st.endLine - st.line + 1 });
		}
	}
	return out;
}
