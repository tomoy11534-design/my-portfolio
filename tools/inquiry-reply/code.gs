/**
 * 問い合わせの仕分けと返事の下書き（見本）
 * お店に届いた問い合わせ（メールやフォームの文）を、GoogleのAI（Gemini）が読んで、
 * 種類（予約・料金・クレームなど）と急ぎ度をつけ、返事の下書きを作る。
 * 返事に書いてよいのは「お店の情報」シートに書いてあることだけ。
 * 書いていない金額・時間が下書きに入っていたら、AIの作り話かもしれないので黄色にして知らせる。
 * 返事を送るのは人。AIは下書きまで。
 *
 * 使い方
 * 1. メニュー「問い合わせAI」→「最初の準備」でシートを作る（見本を試すときは「見本データを入れる」）
 * 2. 「お店の情報」シートに、営業時間・料金・キャンセルの決まりなどを書く
 * 3. メニュー「問い合わせAI」→「APIキーを設定する」でキーを入れる（キーはこのスクリプトの中だけに保存される）
 * 4. 「問い合わせ」シートに問い合わせを入れて、「AIで仕分けて下書きを作る」
 */

// ===== 設定 =====
const SHEET_INBOX = '問い合わせ';
const SHEET_SHOP = 'お店の情報';
const SHEET_RESULT = '仕分けと下書き';
const SHEET_SETTING = '設定';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite'; // 動かないときは「設定」シートで新しいモデル名に変える（エラー文に新しい名前が出る）
const MAX_PER_RUN = 20;                        // 1回で読む問い合わせの数（GASの実行時間の上限対策）

const INBOX_COLUMNS = ['受信日時', '差出人', '件名', '本文', '処理済み'];
const COLUMNS = ['処理日時', '受信日時', '差出人', '件名', '種類', '急ぎ', '要約', '返事の下書き', '使ったお店の情報', '要確認の理由', '確認済み'];
const CATEGORIES = ['予約・変更', 'キャンセル', '料金・メニュー', 'クレーム・トラブル', 'お店について', '営業・宣伝', 'その他'];
const URGENCY = ['高', '中', '低'];
// 本文にこの言葉があれば、急ぎの可能性が高い
const URGENT_WORDS = ['本日', '今日', '当日', '至急', '急ぎ', 'すぐに', '取れ', '痛', '腫れ', 'かゆ', '熱'];

// ===== メニュー =====
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('問い合わせAI')
    .addItem('AIで仕分けて下書きを作る', 'sortInquiries')
    .addSeparator()
    .addItem('最初の準備（シートを作る）', 'setupSheets')
    .addItem('見本データを入れる（架空のサロン）', 'loadSampleData')
    .addItem('APIキーを設定する', 'setApiKey')
    .addToUi();
}

// APIキーを画面から入力してもらい、スクリプトのプロパティに保存する（シートやコードには書かない）
function setApiKey() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('APIキーの設定', 'Google AI Studio で作ったAPIキーを貼りつけてください。', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const key = res.getResponseText().trim();
  if (!key) return ui.alert('キーが空です。');
  PropertiesService.getScriptProperties().setProperty('GEMINI_API_KEY', key);
  ui.alert('保存しました。');
}

function setupSheets() {
  const ss = SpreadsheetApp.getActive();
  const head = (name, cols, color) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (!sh.getRange('A1').getValue()) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground(color);
      sh.setFrozenRows(1);
    }
    return sh;
  };
  head(SHEET_INBOX, INBOX_COLUMNS, '#eef3fb').setColumnWidth(4, 420);
  head(SHEET_SHOP, ['項目', '内容'], '#fbefe9').setColumnWidth(1, 180).setColumnWidth(2, 520);
  const result = head(SHEET_RESULT, COLUMNS, '#eef6ee');
  result.setColumnWidth(7, 220).setColumnWidth(8, 420).setColumnWidth(10, 300);
  const setting = ss.getSheetByName(SHEET_SETTING) || ss.insertSheet(SHEET_SETTING);
  if (!setting.getRange('A1').getValue()) {
    setting.getRange('A1:C4').setValues([
      ['項目', '値', '説明'],
      ['お店の名前', '', '返事の下書きの名乗りに使う'],
      ['返事の最後に入れる署名', '', '例：サロン名・担当者名'],
      ['AIのモデル名', DEFAULT_MODEL, '動かないときは、エラーの文に出る新しい名前に変える']
    ]);
    setting.getRange('A1:C1').setFontWeight('bold');
    setting.setColumnWidth(1, 200).setColumnWidth(2, 300).setColumnWidth(3, 420);
  }
  SpreadsheetApp.getUi().alert('準備ができました。「お店の情報」にお店のことを書き、「問い合わせ」に問い合わせを入れてください。');
}

function getSetting_(label) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING);
  const row = sh.getDataRange().getValues().find(r => r[0] === label);
  return row ? String(row[1]).trim() : '';
}

function readShopInfo_() {
  const v = SpreadsheetApp.getActive().getSheetByName(SHEET_SHOP).getDataRange().getValues().slice(1);
  return v.filter(r => String(r[0]).trim() && String(r[1]).trim()).map(r => ({ item: String(r[0]).trim(), text: String(r[1]).trim() }));
}

// ===== 仕分け本体 =====
function sortInquiries() {
  const ui = SpreadsheetApp.getUi();
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) return ui.alert('先に「APIキーを設定する」でキーを入れてください。');
  const ss = SpreadsheetApp.getActive();
  const inbox = ss.getSheetByName(SHEET_INBOX);
  const result = ss.getSheetByName(SHEET_RESULT);
  const shop = readShopInfo_();
  if (!shop.length) return ui.alert('「お店の情報」シートが空です。返事の下書きのもとになるので、先に書いてください。');
  const model = getSetting_('AIのモデル名') || DEFAULT_MODEL;
  const shopName = getSetting_('お店の名前');
  const signature = getSetting_('返事の最後に入れる署名');

  const last = inbox.getLastRow();
  if (last < 2) return ui.alert('「問い合わせ」シートに問い合わせがありません。');
  const rows = inbox.getRange(2, 1, last - 1, INBOX_COLUMNS.length).getValues();
  const iDone = INBOX_COLUMNS.indexOf('処理済み');
  let count = 0;
  const errors = [];
  for (let i = 0; i < rows.length && count < MAX_PER_RUN; i++) {
    const r = rows[i];
    if (r[iDone] === true || !String(r[3]).trim()) continue;
    const inquiry = { receivedAt: r[0], from: String(r[1]), subject: String(r[2]), body: String(r[3]) };
    try {
      const data = callGemini_(buildPrompt(inquiry, shop, shopName, signature), model, key);
      const row = buildRow(data, inquiry, shop, new Date());
      writeRow_(result, row);
      inbox.getRange(i + 2, iDone + 1).setValue(true); // うまくいったものだけ「処理済み」にする
      count++;
    } catch (e) {
      errors.push((inquiry.subject || '（件名なし）') + '：' + e.message);
    }
  }
  ui.alert(count + '件 仕分けました。' + (errors.length ? '\n\nできなかったもの：\n' + errors.join('\n') : '') +
    '\n\n黄色のセルは、人の目で確かめてから返事をしてください。送ったら「確認済み」にチェックします。');
}

// Gemini に文を渡し、決まった形（JSON）で返してもらう
function callGemini_(prompt, model, key) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: SCHEMA }
  };
  const opts = { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key },
                 payload: JSON.stringify(body), muteHttpExceptions: true };
  // 混み合っているとき（429・5xx）は、少し待って2回までやり直す
  for (let i = 0; i < 3; i++) {
    const res = UrlFetchApp.fetch(url, opts);
    const code = res.getResponseCode();
    if (code === 200) {
      const json = JSON.parse(res.getContentText());
      const text = json.candidates && json.candidates[0].content.parts.map(p => p.text || '').join('');
      return JSON.parse(text);
    }
    if (code !== 429 && code < 500) throw new Error('AIの呼び出しに失敗（' + code + '）' + res.getContentText().slice(0, 200));
    Utilities.sleep(2000 * (i + 1));
  }
  throw new Error('AIが混み合っていて読めませんでした。時間をおいてやり直してください。');
}

function writeRow_(sheet, row) {
  const r = sheet.getLastRow() + 1;
  sheet.getRange(r, 1, 1, COLUMNS.length).setValues([row.values]).setVerticalAlignment('top').setWrap(true);
  sheet.getRange(r, COLUMNS.indexOf('確認済み') + 1).insertCheckboxes();
  row.flagCols.forEach(name => sheet.getRange(r, COLUMNS.indexOf(name) + 1).setBackground('#fff2a8'));
  if (row.urgent) sheet.getRange(r, COLUMNS.indexOf('急ぎ') + 1).setBackground('#f8c9c4').setFontWeight('bold');
}

// ===== AIへの指示と、返してほしい形 =====
function buildPrompt(inquiry, shop, shopName, signature) {
  return [
    'あなたは' + (shopName || 'お店') + 'の受付の担当です。お客様からの問い合わせを読んで、仕分けと返事の下書きをしてください。',
    '',
    '【お店の情報】（返事に書いてよいのは、ここに書いてあることだけ）',
    shop.map(s => '・' + s.item + '：' + s.text).join('\n'),
    '',
    '【問い合わせ】',
    '差出人：' + inquiry.from,
    '件名：' + inquiry.subject,
    '本文：',
    inquiry.body,
    '',
    '【決まり】',
    '・種類は次から1つ：' + CATEGORIES.join('、'),
    '・急ぎ度は「高」「中」「低」。今日・明日の予約に関わること、クレーム、体の不調は「高」。',
    '・要約は、何を聞かれているかを40字以内で。',
    '・返事の下書きは、ていねいな言葉で、お客様の名前（わかれば）から始める。' + (signature ? '最後に「' + signature + '」と入れる。' : ''),
    '・金額・時間・日数・決まりは、【お店の情報】に書いてあるとおりに書く。書いていないことは、決して自分で考えて書かない。',
    '・【お店の情報】にないことを聞かれたら、返事には「確認してあらためてご連絡します」と書き、その内容を unknown_points に入れる。',
    '・予約の変更や新しい予約は、空きがわからないので決めてしまわない。「空きを確認して、あらためてご連絡します」と書く。',
    '・返事の中に「お店の情報」「【】」など、この指示の言葉を書かない。',
    '・営業や宣伝のメールには、返事を書かない（reply_draft は null）。',
    '・返事に使ったお店の情報の「項目」の名前を used_items に入れる。',
    '・クレーム・体の不調・返金の話など、人が必ず読むべきときは needs_human を true にする。'
  ].join('\n');
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    category: { type: 'STRING', enum: CATEGORIES },
    urgency: { type: 'STRING', enum: URGENCY },
    summary: { type: 'STRING' },
    reply_draft: { type: 'STRING', nullable: true },
    used_items: { type: 'ARRAY', items: { type: 'STRING' } },
    unknown_points: { type: 'ARRAY', items: { type: 'STRING' } },
    needs_human: { type: 'BOOLEAN' }
  },
  required: ['category', 'urgency', 'summary', 'needs_human']
};

// ===== AIの答えを、シートの行と「要確認」に変える（AIを使わない部分。テストできるように分けてある） =====

// 下書きに出てくる金額（円）と時刻を取り出す
function findAmounts(text) {
  return (String(text || '').match(/[\d,０-９，]+\s*円/g) || []).map(s => toNum_(s));
}
function findTimes(text) {
  const t = String(text || '');
  const hm = (t.match(/\d{1,2}[:：]\d{2}/g) || []).map(s => s.replace('：', ':').replace(/^0/, ''));
  const h = (t.match(/\d{1,2}\s*時(?!間)/g) || []).map(s => parseInt(s, 10) + ':00');
  return hm.concat(h);
}
function toNum_(s) {
  return Number(String(s).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[^\d]/g, ''));
}

function buildRow(data, inquiry, shop, now) {
  const d = data || {};
  const reasons = [];
  const flag = new Set();
  const add = (reason, col) => { reasons.push(reason); if (col) flag.add(col); };
  const shopText = shop.map(s => s.item + ' ' + s.text).join('\n');
  const base = findAmounts(shopText);
  // お店の料金そのものと、2つを足した金額（「パーマ＋ネイルで合計〇円」など）は書いてよい
  const shopAmounts = new Set(base);
  base.forEach((a, i) => base.slice(i + 1).forEach(b => shopAmounts.add(a + b)));
  const shopTimes = new Set(findTimes(shopText));
  const reply = d.reply_draft == null ? '' : String(d.reply_draft).trim();
  const body = String(inquiry.body || '') + ' ' + String(inquiry.subject || '');

  // 急ぎ：本文に急ぎの言葉があるのに、AIが「高」にしていない
  const hits = URGENT_WORDS.filter(w => body.indexOf(w) >= 0);
  let urgency = d.urgency || '';
  if (hits.length && urgency !== '高') {
    add('本文に急ぎの言葉（' + hits.join('・') + '）があるのに、急ぎ度が「' + (urgency || 'なし') + '」', '急ぎ');
  }
  if (d.category === 'クレーム・トラブル' && urgency !== '高') add('クレームなのに急ぎ度が「高」でない', '急ぎ');

  // 人が必ず読むもの
  if (d.category === 'クレーム・トラブル' || d.needs_human) add('人が必ず読んで返事をする（クレーム・体のこと・返金など）', '返事の下書き');

  // 返事の下書き
  if (d.category === '営業・宣伝') {
    if (reply) add('営業・宣伝なのに返事の下書きがある（返事はいらない候補）', '返事の下書き');
  } else if (!reply) {
    add('返事の下書きがない', '返事の下書き');
  }

  // 作り話のチェック：下書きの金額・時刻が「お店の情報」にあるか
  const badAmounts = findAmounts(reply).filter(n => !shopAmounts.has(n));
  if (badAmounts.length) add('下書きの金額（' + badAmounts.map(n => n.toLocaleString('ja-JP') + '円').join('・') + '）が「お店の情報」にない（AIの作り話かも）', '返事の下書き');
  const badTimes = findTimes(reply).filter(t => !shopTimes.has(t) && body.indexOf(t.replace(':00', '時')) < 0 && body.indexOf(t) < 0);
  if (badTimes.length) add('下書きの時刻（' + badTimes.join('・') + '）が「お店の情報」にも問い合わせにもない', '返事の下書き');

  // 空きを確かめずに、予約を決めてしまう言い方（実際に動かしたとき、AIが「変更いたしました」と書いた）
  const fixed = (reply.match(/(変更|予約|お取り|ご用意|確定)(いたし|し)ました|お取りしております|確定です/g) || []);
  if (fixed.length) add('予約を決めてしまう言い方（' + [...new Set(fixed)].join('・') + '）がある。空きを確かめてから返事をする', '返事の下書き');

  // AIへの指示の言葉が、お客様への返事に出ている（実際に「【お店の情報】に記載がないため」と書いた）
  if (/お店の情報|【|】|unknown_points|used_items/.test(reply)) add('AIへの指示の言葉（「お店の情報」など）が返事に入っている', '返事の下書き');

  // 使ったお店の情報が、本当にシートにある項目か
  const items = shop.map(s => s.item);
  // AIが「まつげパーマ：6,600円…」のように中身ごと返すことがあるので、「：」の前の項目名だけを見る
  const used = [...new Set((d.used_items || []).map(u => String(u).split(/[：:]/)[0].trim()).filter(Boolean))];
  const unknownItems = used.filter(u => items.indexOf(u) < 0);
  if (unknownItems.length) add('「お店の情報」にない項目を使った（' + unknownItems.join('・') + '）', '使ったお店の情報');

  // お店の情報にないことを聞かれている
  (d.unknown_points || []).filter(Boolean).forEach(p => add('お店の情報にないことを聞かれている：' + p + '（確かめてから返事）', '要約'));

  const uniq = [...new Set(reasons)];
  if (uniq.length) flag.add('要確認の理由');
  const values = [
    now, inquiry.receivedAt || '', inquiry.from || '', inquiry.subject || '',
    d.category || '', urgency, d.summary || '', reply, used.join('、'), uniq.join('\n'), false
  ];
  return { values: values, flagCols: [...flag], reasons: uniq, urgent: urgency === '高' };
}

// ===== 見本データ（架空のサロン） =====
const SAMPLE_SHOP = [
  ['お店', 'まつげとネイルのサロン「ひなた」（架空のお店）。スタッフ2名'],
  ['営業時間', '10:00〜19:00（最終受付は18:00）'],
  ['定休日', '毎週火曜日'],
  ['まつげパーマ', '6,600円（約60分）'],
  ['まつげエクステ', '120本 7,700円（約75分）'],
  ['ジェルネイル', 'ワンカラー 5,500円（約60分）'],
  ['同時の施術', 'まつげとネイルの同時施術は、スタッフ2名がそろう土日のみ。予約のときに相談'],
  ['予約の変更', 'LINEかメールで、前日の18:00まで。それ以降は電話で'],
  ['キャンセル', '前日までは無料。当日のキャンセルは施術料金の50%'],
  ['ネイルのお直し', '施術から7日以内に取れた場合は、無料でお直し'],
  ['駐車場', 'お店の前に2台'],
  ['支払い方法', '現金・クレジットカード・PayPay']
];

function makeSampleInquiries(today) {
  const at = (h, m) => today + ' ' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  return [
    [at(8, 12), '佐藤 みき <miki.sato@example.com>', '予約の変更をお願いします',
      'いつもお世話になっております。明日14時にまつげパーマで予約している佐藤です。仕事の都合で、今週の土曜日の同じ時間に変更できますか？'],
    [at(8, 40), '田中 あや <aya.t@example.com>', 'まつげとネイルを一緒に',
      'はじめて伺いたいです。まつげパーマとジェルネイルを同じ日にお願いしたいのですが、料金とかかる時間を教えてください。'],
    [at(9, 5), '高橋 なお <nao.takahashi@example.com>', 'ネイルがもう取れました',
      '3日前にジェルネイルをしてもらったのですが、もう2本取れてしまいました。ちょっと残念です。どうしたらいいですか？'],
    [at(9, 30), '伊藤 さき <saki.ito@example.com>', '本日の予約について',
      '本日16時に予約している伊藤です。朝から熱が出てしまい、伺えそうにありません。申し訳ありません。キャンセルはどうなりますか？'],
    [at(10, 2), '渡辺 ゆい <yui.w@example.com>', '車で行きたいです', '駐車場はありますか？支払いはカードでもできますか？'],
    [at(10, 15), 'Web集客サポート <info@example.net>', '【ご案内】検索で上位に表示させる対策のご提案',
      '突然のご連絡失礼いたします。御サロンのホームページを、検索の1ページ目に表示させるサービスのご案内です。月額たった9,800円で…'],
    [at(11, 20), '山本 りな <rina.yamamoto@example.com>', '妊娠中の施術について',
      '現在、妊娠5か月です。まつげパーマは受けても大丈夫でしょうか？'],
    [at(12, 3), '中村 えみ <emi.n@example.com>', 'プレゼントにしたい', '友だちの誕生日に、ギフト券のようなものはありますか？']
  ];
}

function loadSampleData() {
  const ss = SpreadsheetApp.getActive();
  const today = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  const inbox = ss.getSheetByName(SHEET_INBOX);
  inbox.getRange(2, 1, Math.max(inbox.getMaxRows() - 1, 1), INBOX_COLUMNS.length).clearContent().removeCheckboxes();
  const rows = makeSampleInquiries(today).map(r => r.concat([false]));
  inbox.getRange(2, 1, rows.length, INBOX_COLUMNS.length).setValues(rows).setVerticalAlignment('top').setWrap(true);
  inbox.getRange(2, INBOX_COLUMNS.indexOf('処理済み') + 1, rows.length, 1).insertCheckboxes();
  // 前に仕分けた結果も消して、まっさらな状態から試せるようにする
  const result = ss.getSheetByName(SHEET_RESULT);
  if (result.getLastRow() > 1) result.getRange(2, 1, result.getLastRow() - 1, COLUMNS.length).clear();
  const shop = ss.getSheetByName(SHEET_SHOP);
  shop.getRange(2, 1, Math.max(shop.getMaxRows() - 1, 1), 2).clearContent();
  shop.getRange(2, 1, SAMPLE_SHOP.length, 2).setValues(SAMPLE_SHOP);
  const setting = ss.getSheetByName(SHEET_SETTING);
  const v = setting.getDataRange().getValues();
  v.forEach((r, i) => {
    if (r[0] === 'お店の名前' && !String(r[1]).trim()) v[i][1] = 'サロン ひなた';
    if (r[0] === '返事の最後に入れる署名' && !String(r[1]).trim()) v[i][1] = 'サロン ひなた　受付';
  });
  setting.getRange(1, 1, v.length, v[0].length).setValues(v);
  SpreadsheetApp.getUi().alert('架空のサロンの問い合わせ8件と、お店の情報を入れました。「AIで仕分けて下書きを作る」を押してください。');
}

// Node.js でのテスト用（GASでは使われない）
if (typeof module !== 'undefined') module.exports = { buildRow, buildPrompt, findAmounts, findTimes, makeSampleInquiries, SAMPLE_SHOP, COLUMNS, CATEGORIES };
