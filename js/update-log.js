/* ============================================================
 * 更新履歴（UmaStar OCR・UmaExam OCR・Deck (αテスト) で同じ一覧）
 * ------------------------------------------------------------
 * 文は、すべて下の LOG に書く（新しい順）。製品を変えたら、同じ push で1行足す。書き忘れは npm run test:verify が止める。
 *   date   … 公開した日（日本時間）
 *   tools  … UmaStar・UmaExam・Deck・全ツール・UmaSimple。2つなら「・」でつなぐ
 *   text   … 利用者の言葉で「〜しました。」。65字まで
 *   task   … 作業の番号（画面には出さない。検査が commit と突き合わせる）。2つなら空白でつなぐ
 *   notice … くわしい説明がお知らせ（js/announce.js の NOTICE_LIST の kind）にある行だけ
 *
 * 出す場所:
 *   ・special.html・exam.html … お知らせの小窓（#ui-notice）の「更新履歴」のタブ。開閉と既読は js/ocr-page-shared.js が持つ
 *   ・Deck (αテスト) … 「ツール切り替え」の「更新履歴」（openLog）
 * 公開するグローバルは UmaUpdateLog の1つだけ。
 * ============================================================ */
const UPDATE_LOG_JS_VERSION = '2027-01-03c';

(function () {
	'use strict';

	const LOG = [
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam", "text": "PC の新しい画面のダークモードで、選んでいるボタンと親の見出しの文字を見やすくしました。", "task": "T681"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam", "text": "UmaStar・UmaExam・Deck の間を移ってから戻っても、結合画像が残るようにしました。", "task": "T680"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam", "text": "PC の新しい画面で、別の親を読み込んだあとに前の親の結合画像が残る不具合を直しました。", "task": "T682"},
		{"date": "2027/01/03", "tools": "Deck", "text": "Deck の「未読」の印を「旧データ」に変えて意味の説明を付けました。", "task": "T677"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "UmaStar の新しい画面で、分類マーカーには対象スキルが必要なことを表示するようにしました。", "task": "T678"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "UmaStar の PC の新しい画面で、ダートのレースを選んだときの上の帯も縦じまにしました。", "task": "T676"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam・Deck", "text": "UmaSheet の PC は、はじめから新しい画面が開くようにしました。右上の「旧画面」で戻せます。", "task": "T674"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam", "text": "結合画像の横と右下の「結合画像の設定」からも、画像を更新できるようにしました。", "task": "T672"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "Deck でデータを置き換えても、UmaStar で選んだ親が別の親に変わらないようにしました。", "task": "T670"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "開いていないセットの因子周回や、別の編成で決めた枚数が影響する不具合を直しました。", "task": "T670"},
		{"date": "2027/01/03", "tools": "Deck", "text": "登録の取り消しやレースの終了後に、スキルの一覧やサポカの編成が見られなくなる不具合を直しました。", "task": "T670"},
		{"date": "2027/01/03", "tools": "Deck", "text": "スマホのオススメサポで、サポカが入っている間はいつでも「リセット」を押せるようにしました。", "task": "T670"},
		{"date": "2027/01/03", "tools": "UmaExam", "text": "PC の新しい画面で、読み取り中の表示を出し、★の数とコピーのボタンを見つけやすくしました。", "task": "T665"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "PC の新しい画面で、画像と動画の取り込みを UmaExam と同じ配置にし、読み取り中も次の親を取り込めるようにしました。", "task": "T668"},
		{"date": "2027/01/03", "tools": "Deck", "text": "「未選択」のイベントの一覧を、サポカと白スキルの効率がわかる UmaStar と同じ形にしました。", "task": "T666"},
		{"date": "2027/01/03", "tools": "Deck", "text": "スマホの「オススメサポ」は、本育成が6枚そろうまで本育成から開くようにしました。", "task": "T664"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "オススメサポの順位を直接選べるようにし、Deck の脚質は複数選べるようにしました。", "task": "T664"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam", "text": "PC の新しい画面で、選んだ所の下線などの黄色を減らしました。", "task": "T656"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "本育成のオススメサポから、選んだ脚質などに合わないサポカを外し、指定した枚数を覚えるようにしました。", "task": "T641"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "サポカの中身を「数える」「数えない」に分け、Deck の因子周回にも脚質ボタンを付けました。", "task": "T641"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "脚質を変えたあとも「脚質オススメ」の欄が前のままになる不具合を直しました。", "task": "T641"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam・Deck", "text": "PC でスキル名やサポカにカーソルを合わせると、内容が出るようにしました。", "task": "T652"},
		{"date": "2027/01/03", "tools": "UmaExam", "text": "PC の新しい画面で、取り込んだ後も対象スキルを選び直せて、画像と結果をリセットできるようにしました。", "task": "T640"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam", "text": "★の数のコピーと貼り付けデータから、シナリオ因子と遺伝子の行を外しました。", "task": "T640"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam", "text": "結合画像を見やすく組み直し、因子一覧は1人のスキルを2列で並べた横長の画像にしました。", "task": "T593"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "本育成のオススメサポを練習性能の上位15組にして、比べたい数でソートできるようにしました。", "task": "T632"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "オススメサポの友人に、最新シナリオの友人サポカが入るようにしました。", "task": "T629"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "PC の新しい画面で、オススメサポを開いたまま本育成を変えたら結果も計算し直すようにしました。", "task": "T630"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam・Deck", "text": "Deck の名前から「（αテスト）」を外しました。", "task": "T631"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "PC の新しい画面で、親のスキルの行の「＋」ボタンをなくしました。", "task": "T638"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "PC の新しい画面で、使えるPt の目安を看板の絵にし、区間の色を濃くして、「不足」と効果の下の棒を消しました。", "task": "T628"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam・Deck", "text": "PC の新しい画面で、小窓を押した所のすぐ近くに出すようにしました。", "task": "T635"},
		{"date": "2027/01/03", "tools": "Deck", "text": "Deck の新しい画面が表示されないことがある不具合を直しました。", "task": "T643"},
		{"date": "2027/01/03", "tools": "UmaStar・Deck", "text": "［Radiant Hero］モーリスの育成イベントを追加しました。", "task": "T622"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "選んでいる札と一覧の行が、明るい画面でも暗い画面でもひと目で分かるようにしました。", "task": "T602"},
		{"date": "2027/01/03", "tools": "UmaStar", "text": "PC の新しい画面のコース図を淡い色にして、不足の赤い斜線と列の縦線をなくしました。", "task": "T619"},
		{"date": "2027/01/03", "tools": "Deck", "text": "Deck のオススメサポを、本育成も因子周回も上位の組を3組ずつ比べる形にしました。", "task": "T613"},
		{"date": "2027/01/03", "tools": "UmaStar・UmaExam・Deck", "text": "スキルの絞り込みの言葉と PC の新しい画面の表を見やすく直し、スマホの結合画像の注記をなくしました。", "task": "T620"},
		{"date": "2027/01/02", "tools": "UmaExam", "text": "★の数とスキル名のコピーなどで、「閃脚気鋭・序」を「芝コーナー〇」の後ろの正しい並びに直しました。", "task": "T647"},
		{"date": "2027/01/01", "tools": "Deck", "text": "技能試験の本育成・因子周回から「UmaStar から写す」をなくしました。", "task": "T581"},
		{"date": "2027/01/01", "tools": "UmaStar・UmaExam", "text": "動画の取り込みから「β」の表示を外しました。", "task": "T588"},
		{"date": "2027/01/01", "tools": "UmaStar・UmaExam・Deck", "text": "UmaStar のカードに「×」を付けてリセットのボタンを大きくし、消す操作の言葉を「リセット」にそろえました。", "task": "T588"},
		{"date": "2027/01/01", "tools": "Deck", "text": "Deck のオススメサポで、本育成の6枚を3組ずつ比べて選べるようにしました。", "task": "T591"},
		{"date": "2027/01/01", "tools": "UmaExam", "text": "対象スキルの一覧で、新しく足したスキルに「NEW」の印が付くようにしました。", "task": "T583"},
		{"date": "2027/01/01", "tools": "UmaStar・Deck", "text": "サポカ・ウマ娘を選ぶ一覧を数の多い順に並べられるようにし、UmaStar には有効スキルのPt合計と差分を出しました。", "task": "T579"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "PC の新しい画面の「継承固有」で、継ぐ固有の6人を指定できるようにしました。", "task": "T587"},
		{"date": "2027/01/01", "tools": "UmaStar・UmaExam・Deck", "text": "PC の新しい画面で、選ぶだけの小窓を、押したボタンのすぐ近くに出すようにしました。", "task": "T584"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "育成ウマ娘のアイコンを、右向きにそろえました。", "task": "T596"},
		{"date": "2027/01/01", "tools": "UmaExam", "text": "PC の新しい画面で、「効率を指定」を選んでも高さが変わらないようにしました。", "task": "T580"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "PC の新しい画面で、因子周回のサポカの列を本育成とそろえ、追加の3つのボタンを左にまとめました。", "task": "T586"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "PC の新しい画面で、コース図にカーソルを乗せると、区切りの距離が出るようにしました。", "task": "T590"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "結合画像の顔のアイコンで、耳の先やランクの札が欠けることがあったのを直しました。", "task": "T504"},
		{"date": "2027/01/01", "tools": "Deck", "text": "オススメサポで、数えるスキルの効率の基準を選べるようにしました。", "task": "T570"},
		{"date": "2027/01/01", "tools": "UmaExam", "text": "効率の指定と★のコピーに、白スキル「着実な一歩」「研鑽の果て」「超集中」を足しました。", "task": "T569"},
		{"date": "2027/01/01", "tools": "Deck", "text": "本育成と因子周回のサポカ編成を並べて見られて、本育成で取るスキルを因子の対象から外せるようにしました。", "task": "T564"},
		{"date": "2027/01/01", "tools": "UmaStar・Deck", "text": "スマホに、未選択イベントの一覧、使えるPt、未所持のコピー、斜めの見出しなどを足しました。", "task": "T558"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "PC の新しい画面の「段階」の並べ方で、同じコースが2回出ないようにしました。", "task": "T567"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "育成ウマ娘のアイコンを、キャラごとの色の絵に替えました。", "task": "T559"},
		{"date": "2027/01/01", "tools": "UmaStar・Deck", "text": "1/1実装の［Radiant Hero］モーリスと、そのスキルを追加しました。", "task": "T561"},
		{"date": "2027/01/01", "tools": "UmaStar・UmaExam・Deck", "text": "ブラウザで拡大している PC でも、「新しい画面 β」のボタンが出て、新しい画面を使えるようにしました。", "task": "T562"},
		{"date": "2027/01/01", "tools": "UmaStar・UmaExam・Deck", "text": "新しい画面の、切り替えの動きとフレンドの親のアイコンを見やすくし、UmaStar が出るまでの待ちを短くしました。", "task": "T557 T552 T556"},
		{"date": "2027/01/01", "tools": "全ツール", "text": "PC に「新しい画面 β」を足しました。右上の切り替えで、元の画面といつでも行き来できます。", "task": "T444", "notice": "newui"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "「条件で検索」の効果タイプ「伸び」に、「星の煌き」が出るようにしました。", "task": "T541"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "結合画像に、取りたいスキルのうち何種類取れたかを、人ごとと合計で出すようにしました。", "task": "T496"},
		{"date": "2027/01/01", "tools": "UmaStar・UmaExam", "text": "ページが読み直されても、最後の照合結果の表が残るようにしました。", "task": "T449"},
		{"date": "2027/01/01", "tools": "UmaStar", "text": "②でスキルを選んでいなくても、画像を読み取れるようにしました。", "task": "T449"},
		{"date": "2027/01/01", "tools": "全ツール", "text": "読めた因子を全部 Deck の親に残し、スキルを変えても読み直さずに使えるようにしました。", "task": "T449"},
		{"date": "2026/12/31", "tools": "UmaStar・UmaExam", "text": "結合画像の設定に、読み取れた対象外の行を白く薄くする「対象外を薄くする」を足しました。", "task": "T489"},
		{"date": "2026/12/31", "tools": "UmaStar・UmaExam", "text": "結合画像が、画面の大きさによって揺れ続けることがある不具合を直しました。", "task": "T484"},
		{"date": "2026/12/30", "tools": "UmaStar・UmaExam", "text": "因子選択の画像を「クリア」したあと、「元に戻す」で戻せない不具合を直しました。", "task": "T472"},
		{"date": "2026/12/30", "tools": "UmaStar・Deck", "text": "「オススメサポ」の順位表と「オススメの組」を取りやめ、前の形に戻しました。", "task": "T487"},
		{"date": "2026/12/30", "tools": "UmaStar", "text": "オススメのサポカを順位表で比べられるようにし、本育成編成にイベントの選択肢まで入る「オススメの組」を足しました。", "task": "T438 T466"},
		{"date": "2026/12/30", "tools": "Deck", "text": "「オススメサポ」で、上位5組を順位表で見比べて選べるようにしました。", "task": "T438"},
		{"date": "2026/12/30", "tools": "UmaStar・UmaExam", "text": "因子の一覧・コピーの並びを、ゲームの因子画面の順にそろえました。", "task": "T434"},
		{"date": "2026/12/30", "tools": "Deck", "text": "並び替えに「スキルセット順」を足し、既定の並びをゲーム内の順に直しました。", "task": "T434"},
		{"date": "2026/12/30", "tools": "UmaStar・UmaExam", "text": "因子の名前が似た別の名前になったり、★が1つ多く数えられたりすることがある不具合を直しました。", "task": "T426"},
		{"date": "2026/12/30", "tools": "UmaExam", "text": "「因子スコア計算機用にコピー」を、読み取った人の分の列だけにしました。", "task": "T434"},
		{"date": "2026/12/30", "tools": "UmaStar", "text": "「デバフなし」のレースで外すスキルを、公式のお知らせの対象に合わせました。", "task": "T433"},
		{"date": "2026/12/30", "tools": "Deck", "text": "「オススメサポ」で、種類の指定やピン止めなど、UmaStar と同じ条件を選べるようにしました。", "task": "T430"},
		{"date": "2026/12/30", "tools": "UmaStar・UmaExam", "text": "「左回りの目覚め」「ふり絞り」など、写っている因子が検出されないことがある不具合を減らしました。", "task": "T426"},
		{"date": "2026/12/30", "tools": "UmaStar・UmaExam", "text": "結合画像を「拡大」で全画面にして、拡大・縮小できるようにしました。", "task": "T428"},
		{"date": "2026/12/30", "tools": "UmaStar", "text": "レースを選ぶと、季節・天気などが合わないスキルも本育成編成で数えないようにしました。", "task": "T427"},
		{"date": "2026/12/29", "tools": "UmaStar・UmaExam", "text": "スマホで結果を開いているときに、下に引いてもページが読み直されないようにしました。", "task": "T428"},
		{"date": "2026/12/29", "tools": "UmaStar", "text": "レースを選ぶと、回りが合わないスキル（右回り○など）を本育成編成で数えないようにしました。", "task": "T427"},
		{"date": "2026/12/29", "tools": "UmaExam", "text": "「因子スコア計算機用にコピー」に継承固有を入れないようにし、「その他因子」をゲーム内の順にしました。", "task": "T425"},
		{"date": "2026/12/29", "tools": "全ツール", "text": "画面の言葉の誤字や呼び名のばらつきを直し、分かりにくい文を分かりやすくしました。", "task": "T423"},
		{"date": "2026/12/29", "tools": "UmaStar", "text": "「色を付ける」で同じスキルにまとめて色が付き、②を選ばなくても色を保存できるようにしました。", "task": "T424"},
		{"date": "2026/12/29", "tools": "UmaStar", "text": "スマホの低い画面で、「結合画像の設定」のいちばん下の行が下のボタンに隠れないようにしました。", "task": "T419"},
		{"date": "2026/12/29", "tools": "UmaStar", "text": "因子の「策略家」を、スキルの「戦略家」として数えないようにしました。", "task": "T419"},
		{"date": "2026/12/29", "tools": "UmaExam", "text": "因子スコア計算機へ貼れる形のコピーを足し、レース因子と「その他因子」を分けました。", "task": "T411"},
		{"date": "2026/12/29", "tools": "UmaExam", "text": "「対象スキル」で「レース因子」を選ぶと、その★も照合結果の表に出せるようにしました。", "task": "T407"},
		{"date": "2026/12/29", "tools": "UmaExam", "text": "「めろっぷ用に★をコピー」で、★が読めなかった所の件数を出すようにしました。", "task": "T407"},
		{"date": "2026/12/29", "tools": "UmaExam", "text": "レース因子の「策略家」を、スキルの「戦略家」として数えないようにしました。", "task": "T407"},
		{"date": "2026/12/29", "tools": "UmaStar・UmaExam", "text": "読み取りに失敗したとき、失敗を知らせ、前の読み取りの数が結合画像に混ざらないようにしました。", "task": "T394"},
		{"date": "2026/12/29", "tools": "UmaStar・UmaExam", "text": "「セットをクリア」や「色を付ける」など、画面の操作で起きる不具合を直しました。", "task": "T385"},
		{"date": "2026/12/29", "tools": "UmaStar・UmaExam", "text": "「一匹狼」など3文字の名前のスキルが、写っているのに検出されないことがある不具合を直しました。", "task": "T379"},
		{"date": "2026/12/29", "tools": "UmaStar・UmaExam", "text": "「因子選択」の画像で、選択肢ごとのスキルの数を列の名前の下に出し、UmaExam の印の位置のずれも直しました。", "task": "T376"},
		{"date": "2026/12/28", "tools": "UmaStar・Deck", "text": "12/28に追加した衣装とサポートカードに、足りなかったイベントとヒントLvを入れました。", "task": "T375"},
		{"date": "2026/12/28", "tools": "UmaExam", "text": "「めろっぷ用に★をコピー」で、一部のスキルの★が違う行に入る不具合を直しました。", "task": "T372"},
		{"date": "2026/12/28", "tools": "全ツール", "text": "コピーや保存に失敗したときに失敗と分かるようにするなど、表示の不具合を直しました。", "task": "T371"},
		{"date": "2026/12/28", "tools": "全ツール", "text": "進化スキル「我が神話に陶酔せよ」を追加し、UmaExam の既定に芝直線○・芝コーナー○を足して137種にしました。", "task": "T370"},
		{"date": "2026/12/27", "tools": "UmaExam", "text": "②に「因子選択」のタブを追加し、育成完了後の選択肢を1枚の画像で見比べられるようにしました。", "task": "T363"},
		{"date": "2026/12/27", "tools": "UmaStar", "text": "「因子選択」を、画像からも取り込めるようにしました。", "task": "T363"},
		{"date": "2026/12/27", "tools": "全ツール", "text": "タブやホーム画面に出るアイコンと、リンクを貼ったときの紹介カードを付けました。", "task": "T365"},
		{"date": "2026/12/27", "tools": "UmaStar・UmaExam", "text": "画面の見た目を、直角の枠と太い線、方眼の地にそろえました。UmaStar の色も白に近い灰にしました。", "task": "T362"},
		{"date": "2026/12/27", "tools": "UmaStar", "text": "「因子選択」の画像で、最大7つの選択肢を並べられるようにしました。", "task": "T363"},
		{"date": "2026/12/27", "tools": "UmaStar", "text": "③に「因子選択」のタブを追加し、育成完了後の選択肢を1枚の画像で見比べられるようにしました。", "task": "T359"},
		{"date": "2026/12/27", "tools": "UmaStar・UmaExam", "text": "「本育成」の動画や画像を選ぶ所に、撮る画面の絵を出しました。スマホのタブも小さくしました。", "task": "T359"},
		{"date": "2026/12/27", "tools": "UmaStar・UmaExam・Deck", "text": "いくつかの案内の文を、分かりやすくしました。", "task": "T361"},
		{"date": "2026/12/27", "tools": "Deck", "text": "★の条件を両方OFFにできるようにするなど、表とオススメサポを使いやすくしました。", "task": "T357"},
		{"date": "2026/12/27", "tools": "UmaStar・UmaExam", "text": "育成完了後の「因子一覧」（親・祖1・祖2の3人分）の動画を、取り込めるようにしました。", "task": "T355"},
		{"date": "2026/12/27", "tools": "UmaStar・Deck", "text": "12/28実装の衣装2人・サポカ3枚・新スキルと、対戦レース2件を先に追加しました。", "task": "T353"},
		{"date": "2026/12/26", "tools": "UmaStar・UmaExam", "text": "動画の結合画像で、別の行の名前が入るおそれと、本育成結果のスキルの数が少なく出る不具合を直しました。", "task": "T348"},
		{"date": "2026/12/26", "tools": "全ツール", "text": "画面の名前や案内の文を、短く分かりやすくしました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaStar・UmaExam", "text": "スマホの「戻る」で、開いている小窓だけを閉じるようにしました。画像と結果は消えません。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaStar・UmaExam", "text": "「セットをクリア」で消した画像を、「元に戻す」で戻せるようにしました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaStar・UmaExam", "text": "OCRのあとにスキルや画像を変えると、照合結果の上に知らせが出るようにしました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaStar・UmaExam", "text": "スマホの狭い画面と横向きで、文字やボタンが重なる不具合を直しました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaStar", "text": "2つのタブで同時に開いたとき、片方の変更が消える不具合を直しました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaStar", "text": "②のスキルが空のとき、③のボタンから②へ移れるようにしました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaStar", "text": "「誤認識の読み替え辞書」を、③の「!」の中へ移しました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "UmaExam", "text": "失敗や注意の知らせに、完了の印が付く不具合を直しました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "Deck", "text": "バックアップの置き換えを元に戻せるようにし、足すときに同じ親が重ならないようにしました。", "task": "T339"},
		{"date": "2026/12/26", "tools": "Deck", "text": "技能試験の表に、未所持スキルを補うサポカを探す「オススメサポ」を追加しました。", "task": "T341"},
		{"date": "2026/12/26", "tools": "UmaExam", "text": "PC で結合画像が表示されない不具合と、結合に失敗しても知らせが出ない不具合を直しました。", "task": "T331"},
		{"date": "2026/12/26", "tools": "UmaStar・UmaExam", "text": "知らせがすぐ消えることがある不具合と、Esc で閉じない小窓があった不具合を直しました。", "task": "T331"},
		{"date": "2026/12/26", "tools": "UmaStar", "text": "PC で結合画像の横の文字が欠ける不具合と、失敗の知らせに ✓ が付く不具合を直しました。", "task": "T331"},
		{"date": "2026/12/24", "tools": "Deck", "text": "表をすばやく払ったとき、途中で止まることがある不具合を直しました。", "task": "T315"},
		{"date": "2026/12/23", "tools": "UmaStar", "text": "「入力画面に戻る」を押しても、ほかのタブのままになる不具合を直しました。", "task": "T309"},
		{"date": "2026/12/23", "tools": "UmaStar・UmaExam", "text": "処理中に画像を足したり消したりすると、結合画像の中身がずれることがある不具合を直しました。", "task": "T306 T307"},
		{"date": "2026/12/23", "tools": "UmaStar・UmaExam", "text": "画像の枚数や進み具合の％が正しく出ないことがある不具合を直しました。", "task": "T305"},
		{"date": "2026/12/23", "tools": "UmaSimple", "text": "UmaSimple OCR を終了しました。これまでのページを開くと UmaStar OCR に移ります。", "task": "T282"},
		{"date": "2026/12/22", "tools": "UmaStar・Deck", "text": "チャンピオンズミーティングとリーグ オブ ヒーローズの日程を更新しました。", "task": "T277"},
		{"date": "2026/12/22", "tools": "UmaStar", "text": "「色を付ける」に「色を保存」を追加しました。次の結合画像でも同じ色を使えます。", "task": "T273"},
		{"date": "2026/12/21", "tools": "全ツール", "text": "結合画像の全体が画面に収まるようにしました。UmaStar と UmaExam では、照合結果より先に結合画像が開きます。", "task": "T272"},
		{"date": "2026/12/21", "tools": "全ツール", "text": "UmaStar と UmaExam の結果の画面から、ボタン1回で Deck に登録できるようにしました。", "task": "T268"},
		{"date": "2026/12/20", "tools": "Deck", "text": "「データ出力」を追加しました。登録内容を表（CSV）やテキストで出せます。", "task": "T269"},
		{"date": "2026/12/20", "tools": "UmaStar", "text": "脚質が逃げのとき、中団・後方が条件のスキルを、検索とオススメに出さないようにしました。", "task": "T270"},
		{"date": "2026/12/19", "tools": "UmaExam", "text": "因子一覧の結合画像で、検出数・因子・遺伝子の文字を大きくしました。", "task": "T265"},
		{"date": "2026/12/17", "tools": "UmaStar・UmaExam", "text": "結合画像の見出しと数字を大きくしました。", "task": "T265"},
		{"date": "2026/12/14", "tools": "UmaStar", "text": "結合画像に「色を付ける」を追加しました。スキルのパネルに8色で印を付けられます。", "task": "T260"},
		{"date": "2026/12/14", "tools": "UmaStar・UmaExam", "text": "動画から作る結合画像の継ぎ目に、白い横線が入る不具合を直しました。", "task": "T259"},
		{"date": "2026/12/12", "tools": "UmaStar・UmaExam", "text": "動画の取り込みに「エフェクトを消す」を追加しました。指の光や輪を減らします。", "task": "T251"},
		{"date": "2026/12/09", "tools": "UmaStar・UmaExam", "text": "PC の動画の取り込みに「カーソルを消す」を追加しました。マウスの矢印の消し残りを減らします。", "task": "T247"},
		{"date": "2026/12/09", "tools": "UmaStar・UmaExam", "text": "「本育成結果」の画像を入れる画面を、親A・親B と同じ形にそろえました。", "task": "T247"},
		{"date": "2026/12/09", "tools": "UmaStar・UmaExam", "text": "因子一覧（6人分）の結合画像の、文字と見出しの大きさを直しました。", "task": "T250 T253"},
		{"date": "2026/12/08", "tools": "UmaExam", "text": "「交流重賞○」「閃脚気鋭・序」を読み落とすことがある不具合を直しました。", "task": "T245"},
		{"date": "2026/12/08", "tools": "UmaStar・UmaExam", "text": "「春ウマ娘○」など四季のスキルを読み間違えることがある不具合を直しました。", "task": "T242"},
		{"date": "2026/12/08", "tools": "UmaStar・UmaExam", "text": "因子一覧（6人分）の結合画像で、2列を選ぶと祖が小さくなる不具合を直しました。", "task": "T240"},
		{"date": "2026/12/07", "tools": "UmaStar・UmaExam", "text": "因子一覧の結合画像で、見出しの顔と文字の大きさを直し、左端に線が入る不具合を直しました。", "task": "T230 T236"},
		{"date": "2026/12/06", "tools": "UmaStar・UmaExam", "text": "PC の「ウィンドウから取り込む」の処理を速くしました。", "task": "T230"},
		{"date": "2026/12/06", "tools": "UmaStar・UmaExam", "text": "動画から作る結合画像で、継ぎ目がずれることがある不具合と、ずれていないのに注意が出る不具合を直しました。", "task": "T228 T229"},
		{"date": "2026/12/06", "tools": "UmaStar・UmaExam", "text": "「本育成結果」を PC で取り込んだとき、上の欄の並びが崩れることがある不具合を直しました。", "task": "T229"},
		{"date": "2026/12/06", "tools": "UmaStar", "text": "小さいスマホで、③のチェックの欄が下のボタンに重なる不具合を直しました。", "task": "T234"},
		{"date": "2026/12/06", "tools": "UmaStar", "text": "選んだレースのレース場では使えないスキルを、取得に数えないようにしました。", "task": "T231"},
		{"date": "2026/12/02", "tools": "UmaStar", "text": "ビリーヴとデュランダルのイベントで得られるスキルを直しました。", "task": "DA09"},
		{"date": "2026/12/01", "tools": "UmaExam", "text": "既定の対象スキルに「閃脚気鋭・序」を追加し、135種にしました。", "task": "DA05 DA06 DA08"},
		{"date": "2026/12/01", "tools": "全ツール", "text": "11/30 のゲーム更新の育成ウマ娘2人・サポートカード3枚・新しいスキルと、レースの日程を追加しました。", "task": "DA05 DA06 DA07"},
		{"date": "2026/11/30", "tools": "UmaStar・UmaExam", "text": "動画の取り込みで「因子一覧」を使えるようにしました。6人分をまとめて取り込めます。", "task": "T225"},
		{"date": "2026/11/27", "tools": "UmaStar・UmaExam", "text": "画像を読み込めずに結合できなかったとき、理由が出るようにしました。", "task": "T220"},
		{"date": "2026/11/23", "tools": "UmaStar・UmaExam", "text": "全体のデザインを見直しました。「結合画像の設定」は、結果の画面の「PNGをダウンロード」の左に移りました。", "task": "T212"},
		{"date": "2026/11/23", "tools": "UmaStar・UmaExam", "text": "左右に暗い背景が写ったスクショで、スキルを読み取れないことがある不具合を直しました。", "task": "T213"},
		{"date": "2026/11/21", "tools": "UmaStar", "text": "スマホの「結合画像の設定」で、ボタンの文字が縦に割れる不具合を直しました。", "task": "T205"},
		{"date": "2026/11/19", "tools": "UmaStar・UmaExam", "text": "動画の取り込みを速くしました。", "task": "T195 T196"},
		{"date": "2026/11/18", "tools": "UmaStar・UmaExam", "text": "「本育成結果」でも動画から取り込めるようにしました。", "task": "T193"},
		{"date": "2026/11/17", "tools": "UmaStar・UmaExam", "text": "「本育成結果」を追加しました。スキル画面のスクショを1枚の画像にまとめられます。", "task": "T188 T189 T191 T192"},
		{"date": "2026/11/17", "tools": "UmaStar・UmaExam", "text": "結合画像に入れる人を「3人｜親と祖1｜親だけ」から選べるようにしました。", "task": "T188"},
		{"date": "2026/11/17", "tools": "全ツール", "text": "育成ウマ娘 デアリングタクトと新しいスキルを追加しました。", "task": "DA03 DA04"},
		{"date": "2026/11/16", "tools": "UmaExam", "text": "画像を表示するときに使うメモリを減らしました。", "task": "T186"},
		{"date": "2026/11/15", "tools": "UmaStar・UmaExam", "text": "OCR の処理を速くしました。", "task": "T185"},
		{"date": "2026/11/12", "tools": "UmaStar・UmaExam", "text": "動画から画像の結合と OCR ができるようになりました（βテスト）。", "task": "T182", "notice": "video"},
		{"date": "2026/11/01", "tools": "UmaStar", "text": "結合画像をリニューアルし、1枚で編成と因子をまとめて見られるようにしました。", "task": "T55", "notice": "stitch"},
		{"date": "2026/10/11", "tools": "UmaExam", "text": "「効率を指定」モードを追加し、全体の文面も見直しました。", "task": "T0", "notice": "edition"},
	];

	// はじめに出す件数と、「前の更新を見る」で増える件数の目安（同じ日付の途中では切らない）
	const STEP = 10;

	function el(tag, cls, text) {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text !== undefined) e.textContent = text;
		return e;
	}

	/** n 件目までを出すとき、同じ日付の行を分けないための終わりの位置 */
	function cut(n) {
		let i = Math.min(n, LOG.length);
		while (i < LOG.length && LOG[i].date === LOG[i - 1].date) i++;
		return i;
	}

	/** root の中に一覧を作る（呼ぶたびに、はじめの件数から作り直す）。
	 *  opts.hasNotice(kind)・opts.openNotice(kind) を渡すと、お知らせのある行に「くわしく」を出す */
	function fill(root, opts) {
		ensureStyle();
		root.textContent = '';
		root.classList.add('ulog');
		let shown = 0;
		const more = el('button', 'ulog-more', '前の更新を見る');
		more.type = 'button';
		function add() {
			const to = cut(shown + STEP);
			let list = null, date = '', first = null;
			for (; shown < to; shown++) {
				const r = LOG[shown];
				if (r.date !== date) {
					date = r.date;
					const day = el('section', 'ulog-day');
					day.appendChild(el('h3', 'ulog-date', date));
					list = day.appendChild(el('ul', 'ulog-list'));
					root.insertBefore(day, more);
				}
				const li = list.appendChild(el('li', 'ulog-row'));
				li.appendChild(el('b', 'ulog-tool', r.tools + '：'));
				li.appendChild(document.createTextNode(r.text));
				if (r.notice && opts && opts.hasNotice(r.notice)) {
					const b = li.appendChild(el('button', 'ulog-link', 'くわしく'));
					b.type = 'button';
					b.onclick = function () { opts.openNotice(r.notice); };
				}
				if (!first) first = li;
			}
			more.hidden = shown >= LOG.length;
			return first;
		}
		root.appendChild(more);
		add();
		// 足した最初の行へフォーカスを移す（最後まで出すとボタンが消えるので、置き去りにしない）
		more.onclick = function () {
			const first = add();
			first.tabIndex = -1;
			first.focus({ preventScroll: true });
		};
	}

	/** お知らせの小窓に「更新履歴」「お知らせ」のタブと、一覧の入れ物を足す（1回だけ）。タブを選ぶと onSelect(name) を呼ぶ */
	function mountTabs(dialog, onSelect) {
		if (dialog.querySelector('.notice-tabs')) return;
		ensureStyle();
		const body = dialog.querySelector('.notice-body');
		const bar = el('div', 'drawer-tabs notice-tabs');
		bar.setAttribute('role', 'tablist');
		bar.setAttribute('aria-label', '更新履歴とお知らせ');
		[['log', '更新履歴'], ['notice', 'お知らせ']].forEach(function (d) {
			const b = bar.appendChild(el('button', 'drawer-tab', d[1]));
			b.type = 'button';
			b.id = 'ui-notice-tab-' + d[0];
			b.dataset.tab = d[0];
			b.setAttribute('role', 'tab');
			b.setAttribute('aria-controls', 'ui-notice-panel');
			b.onclick = function () { onSelect(d[0]); };
		});
		bar.addEventListener('keydown', function (e) {
			const tabs = Array.from(bar.children).filter(function (b) { return !b.hidden; });
			const i = tabs.indexOf(document.activeElement);
			const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
			if (i === -1 || next === undefined) return;
			e.preventDefault();
			tabs[next].focus();
			onSelect(tabs[next].dataset.tab);
		});
		body.id = 'ui-notice-panel';
		body.setAttribute('role', 'tabpanel');
		dialog.insertBefore(bar, body);
		const box = body.appendChild(el('div'));
		box.id = 'ui-notice-log';
	}

	/** 小窓に出すタブを切り替える（name は 'log' か 'notice'） */
	function showTab(dialog, name) {
		dialog.dataset.show = name;
		dialog.querySelectorAll('.notice-tabs [role="tab"]').forEach(function (b) {
			const on = b.dataset.tab === name;
			b.setAttribute('aria-selected', String(on));
			b.tabIndex = on ? 0 : -1;
			if (on) dialog.querySelector('.notice-body').setAttribute('aria-labelledby', b.id);
		});
		dialog.querySelector('.notice-body').scrollTop = 0;
	}

	let styled = false;
	function ensureStyle() {
		if (styled) return;
		styled = true;
		const css = [
			'.ulog { text-align: left; }',
			'.ulog-day { padding: 0 0 10px; }',
			'.ulog-day + .ulog-day { border-top: 1px solid var(--ulog-line); padding-top: 10px; }',
			'.ulog-date { margin: 0 0 4px; font-size: 12px; line-height: 1.4; font-weight: 400; color: var(--ulog-sub); font-variant-numeric: tabular-nums; }',
			'.ulog-list { margin: 0; padding: 0; list-style: none; }',
			'.ulog-row { margin: 0; font-size: 14px; line-height: 1.55; color: var(--ulog-ink); outline: none; }',
			'.ulog-row + .ulog-row { margin-top: 8px; }',
			'.ulog-tool { font-weight: 700; }',
			'.ulog-link { margin: 0 0 0 4px; padding: 4px; border: 0; background: none; font: inherit; color: var(--ulog-link); text-decoration: underline; cursor: pointer; }',
			'.ulog-more { display: block; width: 100%; min-height: 44px; margin: 2px 0 0; border: 1px solid var(--ulog-line); border-radius: var(--uma-r-tool); background: transparent; color: var(--ulog-ink); font: inherit; font-size: 14px; cursor: pointer; }',
			'.ulog-more[hidden] { display: none; }',
			// 色は、出す場所（お知らせの小窓・Deck の小窓）の色に合わせる
			'.notice-dialog { --ulog-line: var(--uma-border); --ulog-sub: var(--uma-text-muted); --ulog-ink: var(--uma-text-heading); --ulog-link: var(--uma-control); }',
			'.sheet { --ulog-line: var(--gp-line); --ulog-sub: var(--gp-sub); --ulog-ink: var(--gp-ink); --ulog-link: var(--gp-ink); }',
			// 小窓の上の2つのタブ（引き出しのタブと同じ部品）。右上の ✕ の場所を空ける
			'.notice-tabs { padding-right: 3rem; padding-top: 4px; }',
			'.notice-tabs .drawer-tab[hidden] { display: none; }',
			'.notice-dialog[data-show="log"] .notice-pager, .notice-dialog[data-show="log"] .notice-body > :not(#ui-notice-log) { display: none; }',
			'.notice-dialog[data-show="notice"] #ui-notice-log { display: none; }',
			'.notice-dialog[data-show] .notice-body { padding-top: var(--uma-sp-4); }',
			'.notice-dialog[data-show="log"] .notice-foot { padding-top: var(--uma-sp-3); }',
		].join('\n');
		const s = el('style');
		s.id = 'update-log-style';
		s.textContent = css;
		document.head.appendChild(s);
	}

	window.UmaUpdateLog = { LOG: LOG, STEP: STEP, fill: fill, mountTabs: mountTabs, showTab: showTab, version: UPDATE_LOG_JS_VERSION };
})();
