/**
 * 在庫のお知らせ（物販の見本をGoogleスプレッドシートに入れた場合）
 * 毎朝「4_在庫」のシートを見て、要発注・在庫切れの商品があればメールで知らせる
 *
 * 使い方
 * 1. スプレッドシートの「拡張機能 → Apps Script」に、このコードを貼る
 * 2. setupTrigger を1回だけ実行する（毎朝7時に checkStock が動くようになる）
 * 3. すぐ試したいときは checkStock を実行する
 */

// 設定（シート名・見出しの行・メールの宛先）
const STOCK_SHEET = '4_在庫';
const HEADER_ROW = 4;
const MAIL_TO = ''; // 空のときは、スクリプトを動かした人のアドレスに送る

/** 在庫のシートを読み、知らせる必要があればメールを送る */
function checkStock() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(STOCK_SHEET);
  if (!sheet) throw new Error('シート「' + STOCK_SHEET + '」が見つかりません');
  const values = sheet.getDataRange().getDisplayValues();
  const message = buildStockMessage(values.slice(HEADER_ROW - 1));
  if (!message) return; // 知らせることがない日は送らない
  const to = MAIL_TO || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, message.subject, message.body);
}

/**
 * 見出しの行と商品の行から、メールの件名と本文を作る（なければ null）
 * 見出しの名前で列を探すので、列の順番が変わっても動く
 */
function buildStockMessage(rows) {
  const header = rows[0];
  const col = (name) => header.indexOf(name);
  const need = ['商品コード', '商品名', '在庫数', '発注点', '状態'];
  need.forEach((name) => {
    if (col(name) < 0) throw new Error('見出し「' + name + '」が見つかりません');
  });

  const targets = rows.slice(1)
    .filter((r) => r[col('商品コード')] !== '')
    .filter((r) => r[col('状態')] === '要発注' || r[col('状態')] === '在庫切れ');
  if (targets.length === 0) return null;

  // 在庫切れを先に並べる
  targets.sort((a, b) => (a[col('状態')] === '在庫切れ' ? 0 : 1) - (b[col('状態')] === '在庫切れ' ? 0 : 1));
  const out = targets.filter((r) => r[col('状態')] === '在庫切れ').length;

  const lines = targets.map((r) =>
    '・【' + r[col('状態')] + '】' + r[col('商品コード')] + ' ' + r[col('商品名')] +
    '（在庫 ' + r[col('在庫数')] + ' ／ 発注点 ' + r[col('発注点')] + '）');
  return {
    subject: '【在庫のお知らせ】要発注 ' + (targets.length - out) + '件・在庫切れ ' + out + '件',
    body: '在庫が少なくなっている商品があります。\n\n' + lines.join('\n') +
      '\n\n※このメールは、在庫のシートから自動で送っています。',
  };
}

/** 毎朝7時に checkStock を動かす（1回だけ実行する。2回目からは古い設定を消して作り直す） */
function setupTrigger() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'checkStock')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('checkStock').timeBased().everyDays(1).atHour(7).create();
}

// テスト用（Node.jsで読みこむときだけ使う）
if (typeof module !== 'undefined') module.exports = { buildStockMessage };
