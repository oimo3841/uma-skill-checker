// UmaExam の PC版の新しい画面（左の1列＋右の3画面）を操作する共通の手順。R は #pc-root の中を探す関数

/** 左の列の「静止画を選ぶ」を開く */
export async function openStill(R) {
	const head = R('[data-still]').first();
	await head.waitFor({ timeout: 60000 });
	if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
}

/** 因子一覧の静止画の枠（i は persons の番号 0〜5）。入れる先を合わせ、静止画の欄を開いてから返す */
export async function slot(R, i) {
	await R('.xops button:text-is("' + (i < 3 ? '親Aセット' : '親Bセット') + '")').first().click();
	await openStill(R);
	return R('.xcell [data-slot="' + (i % 3) + '"]').first();
}
