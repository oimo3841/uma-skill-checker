// 新しい画面は、読んでいない新しいお知らせがあれば、はじめの画面ができたあとに自動で開く。ほかの検査は、開き終わるのを待って閉じてから始める。
// 2回目からの読み込みは、既読が保存されているので開かない（呼んでも害は無い）。UmaStar・UmaExam だけ（Deck にはお知らせが無いので、すぐ終わる）。
export async function closeNews(page) {
	await page.waitForFunction(() => window.UmaPc && UmaPc.bridge && (UmaPc.newsShown || !UmaPc.bridge.has('NOTICE_KINDS')), null, { timeout: 60000 });
	await page.evaluate(() => { if (UmaPc.shell && UmaPc.shell.root && UmaPc.shell.root.querySelector('.notice-tabs')) UmaPc.shell.closePop(); });
}
