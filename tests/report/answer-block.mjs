// 報告の HTML の「決めてもらうこと」の欄（答えをコピーする欄）を作る共通の部品（T271）。
// 報告ごとにコピーの script を書かない。必ずこれを使い、出す前に check-report.mjs を通す。
//
// 使い方（どの言語の道具からでも）:
//   node tests/report/answer-block.mjs questions.json > block.html
// questions.json:
//   { "task": "T271", "questions": [ { "q": "問いの文（対象を名指しする）",
//       "note": "推奨の理由など（省略可・HTML 可）",
//       "options": ["推奨の答え", "別の答え"] } ] }
// options の先頭が推奨（最初から選んだ状態）。「説明が足りない」「その他」は自動で足す。
//
// 開き方によっては script が動かない・クリップボードが使えないため、
//   - 貼る文は、いつも画面に出ている（script なしでも、選んだ答えに CSS で切り替わる）
//   - 枠を1回押すと全部選ばれる（user-select: all）
//   - コピーのボタンは script が動くときだけ現れる
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function answerBlock({ task, questions }) {
  if (!task || !Array.isArray(questions) || !questions.length) throw new Error('task と questions が要る');
  const css = [];
  const fields = [];
  const lines = [];
  questions.forEach(({ q, note, options }, i) => {
    if (!q || !Array.isArray(options) || !options.length) throw new Error(`問${i + 1}: q と options が要る`);
    const all = [...options, '説明が足りない', 'その他'];
    const radios = all.map((o, j) => {
      const id = `ab-${i}-${j}`;
      css.push(`#ab:has(#${id}:checked) .${id}{display:inline}`);
      const label = j === 0 ? `${o}（推奨）` : o === 'その他' ? 'その他（下に書く）' : o;
      return `<label><input type="radio" name="ab-${i}" id="${id}" value="${esc(o)}"${j === 0 ? ' checked' : ''}> ${esc(label)}</label>`;
    }).join('');
    fields.push(`<fieldset><legend>問${i + 1}　${esc(q)}</legend>${note ? `<div class="ab-note">${note}</div>` : ''}${radios}`
      + `<input type="text" class="ab-free" data-q="${i}" placeholder="自由に書く欄" aria-label="問${i + 1} の自由に書く欄"></fieldset>`);
    const answers = all.map((o, j) => `<span class="ab-a ab-${i}-${j}">${esc(o)}</span>`).join('');
    lines.push(`<div>問い：${esc(q)}</div><div>答え：${answers}<span class="ab-memo" data-q="${i}"></span></div>`);
  });
  return `<section id="ab" data-answer-block="1">
<style>
#ab fieldset{margin:0 0 12px;border:1px solid #8886;border-radius:6px}
#ab label{display:block;padding:3px 0}
#ab .ab-free{box-sizing:border-box;width:100%;margin-top:4px;font:inherit;padding:4px}
#ab #ab-out{user-select:all;-webkit-user-select:all;border:2px dashed #888;border-radius:6px;padding:8px 10px;white-space:pre-wrap;cursor:pointer}
#ab .ab-a{display:none}
#ab button{font:inherit;font-weight:bold;padding:10px 18px;margin:0 8px 8px 0;cursor:pointer}
${css.join('\n')}
</style>
${fields.join('\n')}
<p id="ab-bar">下の枠を押すと全部選ばれます。コピーして、会話に貼ってください。</p>
<div id="ab-out" tabindex="0"><div>${esc(task)}の答え</div>${lines.join('')}</div>
<script>
(function () {
  var root = document.getElementById('ab'), out = document.getElementById('ab-out'), bar = document.getElementById('ab-bar');
  function sync() {
    root.querySelectorAll('.ab-memo').forEach(function (s) {
      var v = root.querySelector('.ab-free[data-q="' + s.dataset.q + '"]').value.trim();
      s.textContent = v ? '（' + v + '）' : '';
    });
  }
  root.addEventListener('input', sync);
  root.addEventListener('change', sync);
  sync();
  var btn = document.createElement('button'), msg = document.createElement('span');
  btn.type = 'button'; btn.id = 'ab-copy'; btn.textContent = 'この答えをコピー';
  msg.id = 'ab-msg'; msg.setAttribute('role', 'status');
  bar.textContent = ''; bar.append(btn, msg);
  btn.addEventListener('click', function () {
    sync();
    var text = out.innerText.replace(/\\n{2,}/g, '\\n').trim();
    var sel = window.getSelection(), range = document.createRange();
    range.selectNodeContents(out); sel.removeAllRanges(); sel.addRange(range);
    function done(ok) {
      msg.textContent = ok ? 'コピーしました。会話に貼ってください。（貼れないときは、下の枠を押して Ctrl+C）'
        : '自動でコピーできません。下の文を選んであります。Ctrl+C（スマホは長押し→コピー）で写してください。';
    }
    var ok = false;
    function fill(e) { e.clipboardData.setData('text/plain', text); e.preventDefault(); }
    document.addEventListener('copy', fill);
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.removeEventListener('copy', fill);
    if (ok) { done(true); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    } else done(false);
  });
})();
</script>
</section>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(answerBlock(JSON.parse(readFileSync(process.argv[2], 'utf8'))) + '\n');
}
