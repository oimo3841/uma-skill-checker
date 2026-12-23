// test:verify の見張り2つ（§12・§13）の入口（T313）。test:verify が始めに別の処理で起動し、最後に結果を受け取る。
//   node tests/refactor/watch-cli.mjs    … 結果を JSON で出す（{ same, marks } か { sameError }・{ marksError }）
import { spawnSync } from 'node:child_process';
import { ensureInternals } from './lib/code.mjs';
import { readProducts, REPO } from './lib/source.mjs';
import { isWatched, newMarks, sameFunctions } from './lib/watch.mjs';

ensureInternals();
const out = {};
const now = readProducts(null, REPO, isWatched);
try { out.same = sameFunctions(now); } catch (e) { out.sameError = e.message; }
try {
	// 比べる相手は、origin/main から分かれた所。origin/main のほうが先に進んでいても、ほかの作業で減った分を「増えた」と数えない
	const base = spawnSync('git', ['merge-base', 'origin/main', 'HEAD'], { cwd: REPO, encoding: 'utf8' });
	if (base.status !== 0) throw new Error('origin/main が見つからない（git fetch origin main で直る）');
	out.marks = newMarks(readProducts(base.stdout.trim(), REPO, isWatched), now);
} catch (e) { out.marksError = e.message; }
process.stdout.write(JSON.stringify(out));
