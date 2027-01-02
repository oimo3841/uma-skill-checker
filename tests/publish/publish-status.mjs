// 公開の状況と、自分の公開ページ・試しの場所を「読むだけ」の固定の道具（T648。2027-01-02 おいもさんの答え「道具を作って、確認を無くす」）。
// 読み先は下の4つに固定。GET だけ。鍵を使わない。取った中身は保存も実行もしない。読み先を足すときは、おいもさんに聞く。
//   node publish-status.mjs runs [件数] [--wait=版か題の一部]   公開の実行の状況
//   node publish-status.mjs page <old|new|trial> <パス> [探す字…]  公開中のファイルの ?v= と、探す字がある行
const SITES = {
  old: 'https://oimo3841.github.io/uma-skill-checker/',
  new: 'https://umasheet.oimo3841.workers.dev/',
  trial: 'https://uma-tools.oimo3841.workers.dev/',
};
const RUNS = 'https://api.github.com/repos/oimo3841/uma-skill-checker/actions/workflows/publish.yml/runs';
const die = (m) => { console.error(m); process.exit(1); };
const USAGE = '使い方: runs [件数] [--wait=字] ／ page <old|new|trial> <パス> [探す字…]';

async function get(url) { // 別の行き先への転送は追わない
  const origin = new URL(url).origin;
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'publish-status', 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
    const to = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!to) return r;
    url = new URL(to, url).href;
    if (new URL(url).origin !== origin) die('別の行き先への転送なので読みません');
  }
  die('転送が多すぎます');
}
// 端末の操作の字を落としてから表示する（読んだ中身はデータとして扱う）
const clean = (s, n = 160) => String(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, n);

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'runs') {
  const wait = (rest.find((x) => x.startsWith('--wait=')) || '').slice(7);
  const n = Math.min(Math.max(Number(rest.find((x) => /^\d+$/.test(x))) || 5, 1), 30);
  for (let i = 0; ; i++) {
    const r = await get(`${RUNS}?per_page=${n}`);
    if (!r.ok) die(`読めませんでした: HTTP ${r.status}（403 は回数の上限のことがあります）`);
    const runs = (await r.json()).workflow_runs;
    const hit = wait && runs.find((x) => x.display_title.includes(wait));
    const settled = !wait || (hit && (hit.status === 'completed' || hit.status === 'waiting'));
    if (settled || i >= 23) {
      for (const x of runs) console.log(x.id, x.created_at, x.status, x.conclusion ?? '-', clean(x.display_title));
      if (!settled) console.log('待ち時間の上限（約8分）です');
      break;
    }
    await new Promise((s) => setTimeout(s, 20000));
  }
} else if (cmd === 'page') {
  const [site, path = '', ...find] = rest;
  if (!Object.hasOwn(SITES, site) || !/^[\w.-]+(\/[\w.-]+)*$/.test(path) || path.split('/').includes('..')) die(USAGE);
  const r = await get(SITES[site] + path + '?nocache=' + Date.now());
  console.log(`${site} ${path}: HTTP ${r.status}`);
  if (!r.ok) process.exit(site === 'trial' && r.status === 401 ? 0 : 1); // 試しの場所は合言葉が要る
  const lines = (await r.text()).split('\n');
  console.log(`${lines.length} 行`);
  const refs = [...new Set(lines.join('\n').match(/[\w./-]+\.(?:js|css|json)\?v=[\w-]+/g) || [])];
  if (refs.length) console.log('版: ' + refs.join(' '));
  for (const w of find) {
    const hits = lines.flatMap((l, i) => (l.includes(w) ? [`  ${i + 1}: ${clean(l)}`] : []));
    console.log(`「${w}」: ${hits.length} 行`);
    for (const h of hits.slice(0, 10)) console.log(h);
  }
} else die(USAGE);
