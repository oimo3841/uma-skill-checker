// 報告を出す前の自己検査（T271）。答えの欄が、どの開き方でも写せることを実際に開いて確かめる。
//   node tests/report/check-report.mjs <報告.html>
// 開き方は3つ: (A) 別ページの中の枠（sandbox・クリップボードの許可なし） (B) 同じ枠でコピーが全部失敗する
// (C) script が動かない。最後の行が「総合: OK」でなければ、報告を出さない。
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const file = process.argv[2];
if (!file) { console.error('使い方: node tests/report/check-report.mjs <報告.html>'); process.exit(2); }
const html = readFileSync(file, 'utf8');
let ng = 0;
const check = (ok, name, detail = '') => { if (!ok) ng++; console.log(`[${ok ? 'OK' : 'NG'}] ${name}${detail ? '  ' + detail : ''}`); };

const blocks = (html.match(/data-answer-block=/g) || []).length;
if (!blocks) {
  check(!/type=["']?radio|答えをコピー|clipboard|execCommand/.test(html), '問いの欄が無い、または共通の部品（answer-block.mjs）を使っている');
  console.log(ng ? '総合: NG' : '総合: OK（問いの欄なし）');
  process.exit(ng ? 1 : 0);
}
check(blocks === 1, '答えの欄は1か所だけ', `${blocks}か所`);
check(!/<(script|link|img|iframe)[^>]+(src|href)=["']https?:/i.test(html), '外部の読み込みがない');

const server = createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(req.url === '/report' ? html : '<!doctype html><textarea id="p"></textarea><iframe id="f" sandbox="allow-scripts" src="/report" style="width:900px;height:600px"></iframe>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const SENTINEL = 'まだ何も写していない';

async function framed(breakCopy) {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  if (breakCopy) await ctx.addInitScript(() => {
    if (window === window.top) return; // 壊すのは枠の中の報告だけ
    document.execCommand = () => false;
    if (navigator.clipboard) navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/');
  await page.evaluate((s) => navigator.clipboard.writeText(s), SENTINEL);
  const frame = page.frameLocator('#f');
  const radios = frame.locator('#ab fieldset').first().locator('input[type=radio]');
  await radios.nth((await radios.count()) - 1).check();
  await frame.locator('#ab .ab-free').first().fill('確かめの文');
  const shown = (await frame.locator('#ab-out').innerText()).replace(/\n{2,}/g, '\n').trim();
  await frame.locator('#ab-copy').click();
  const msg = frame.locator('#ab-msg');
  await msg.filter({ hasText: /コピー/ }).waitFor();
  const message = await msg.innerText();
  const selected = await frame.locator('body').evaluate(() => String(getSelection()).replace(/\n{2,}/g, '\n').trim());
  const clip = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '');
  await ctx.close();
  return { shown, message, selected, clip, errors };
}

try {
  const a = await framed(false);
  check(a.shown.includes('答え：その他（確かめの文）'), '(A) 画面の文が、選んだ答えと書いた文に変わる');
  check(a.clip === a.shown, '(A) ボタン1回で、画面の文と同じものがクリップボードに入る', JSON.stringify(a.clip.slice(0, 40)));
  check(a.message.startsWith('コピーしました'), '(A) 「コピーしました」と出る');
  check(!a.errors.length, '(A) エラーなし', a.errors.join(' / '));

  const b = await framed(true);
  check(b.clip === SENTINEL && b.message.startsWith('自動でコピーできません'), '(B) 写せないときに「コピーしました」と出さない', b.message.slice(0, 20));
  check(b.selected === b.shown, '(B) 貼る文が選ばれた状態になる');

  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(base + '/report');
  const n = await page.locator('#ab fieldset').count();
  const first = await page.locator('#ab-out').innerText();
  check((first.match(/問い：/g) || []).length === n && (first.match(/答え：/g) || []).length === n && !first.includes('説明が足りない'),
    '(C) script なしでも、推奨の答えの文が見えている');
  await page.locator('#ab fieldset').first().locator('input[type=radio]').nth(1).check();
  const value = await page.locator('#ab fieldset').first().locator('input[type=radio]').nth(1).getAttribute('value');
  check((await page.locator('#ab-out').innerText()).includes(value), '(C) script なしでも、選び直すと文が変わる');
  check(await page.locator('#ab button').count() === 0, '(C) 押しても動かないボタンが出ない');
  await page.locator('#ab-out').click();
  const all = await page.evaluate(() => String(getSelection()).replace(/\n{2,}/g, '\n').trim());
  check(all.startsWith(first.split('\n')[0]) && all.includes(value), '(C) 枠を1回押すと全部選ばれる');
  await ctx.close();
} catch (e) {
  check(false, '検査が最後まで動く', e.message.split('\n')[0]);
}
await browser.close();
server.close();
console.log(ng ? `総合: NG（${ng}件）` : '総合: OK');
process.exit(ng ? 1 : 0);
