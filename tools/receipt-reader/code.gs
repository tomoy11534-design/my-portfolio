/**
 * 領収書AI読み取り（見本）
 * Googleドライブのフォルダに入れた領収書・レシート・請求書（PDF・写真）を、
 * GoogleのAI（Gemini）で読み取って、スプレッドシートに1枚1行で書き出す。
 * 消費税の計算が合わない・登録番号（インボイス）の形がちがう・同じ領収書を二度読んだ、などは黄色にして理由を書く。
 *
 * 使い方
 * 1. メニュー「領収書AI」→「最初の準備」で、シートと2つのフォルダ（受付・読み取り済み）を作る
 * 2. メニュー「領収書AI」→「APIキーを設定する」でキーを入れる（キーはこのスクリプトの中だけに保存される）
 * 3. 「領収書AI_受付」フォルダに領収書を入れて、メニュー「領収書AI」→「フォルダの領収書を読み取る」
 */

// ===== 設定 =====
const SHEET_RESULT = '読み取り結果';
const SHEET_SETTING = '設定';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite'; // 動かないときは「設定」シートで新しいモデル名に変える（エラー文に新しい名前が出る）
const MAX_FILES_PER_RUN = 10;                  // 1回で読み取るファイルの数（GASの実行時間の上限対策）
const FOLDER_INBOX = '領収書AI_受付';
const FOLDER_DONE = '領収書AI_読み取り済み';

// 結果シートの列（この順番で書き出す）
const COLUMNS = [
  '読み取り日時', 'ファイル名', '種類', '日付', '支払先', '登録番号', '内容', '支払方法',
  '合計(円)', '10%対象(円)', '消費税10%(円)', '8%対象(円)', '消費税8%(円)', '勘定科目(候補)',
  '要確認の理由', '確認済み'
];

// AIに選んでもらう勘定科目（あくまで候補。最後は人が決める）
const ACCOUNTS = ['消耗品費', '旅費交通費', '会議費', '接待交際費', '通信費', '新聞図書費', '広告宣伝費',
  '外注費', '支払手数料', '水道光熱費', '地代家賃', '雑費'];

// ===== メニュー =====
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('領収書AI')
    .addItem('フォルダの領収書を読み取る', 'readReceipts')
    .addSeparator()
    .addItem('APIキーを設定する', 'setApiKey')
    .addItem('最初の準備（シートを作る）', 'setupSheets')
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

// 結果シートと設定シート、2つのフォルダを用意する
function setupSheets() {
  const ss = SpreadsheetApp.getActive();
  const result = ss.getSheetByName(SHEET_RESULT) || ss.insertSheet(SHEET_RESULT);
  result.getRange(1, 1, 1, COLUMNS.length).setValues([COLUMNS]).setFontWeight('bold').setBackground('#e8eef7');
  result.setFrozenRows(1);
  const setting = ss.getSheetByName(SHEET_SETTING) || ss.insertSheet(SHEET_SETTING);
  if (!setting.getRange('A1').getValue()) {
    setting.getRange('A1:B4').setValues([
      ['項目', '値'],
      ['領収書を入れるフォルダのID', ''],
      ['読み取り後に移すフォルダのID', ''],
      ['AIのモデル名', DEFAULT_MODEL]
    ]);
    setting.getRange('A1:B1').setFontWeight('bold');
    setting.setColumnWidth(1, 240).setColumnWidth(2, 380);
  }
  // フォルダが未設定なら、このスプレッドシートと同じ場所に作ってIDを書きこむ（設定は一度に読み、まとめて書く）
  const parents = DriveApp.getFileById(ss.getId()).getParents();
  const parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  const values = setting.getRange(1, 1, setting.getLastRow(), 2).getValues();
  [['領収書を入れるフォルダのID', FOLDER_INBOX], ['読み取り後に移すフォルダのID', FOLDER_DONE]].forEach(([label, name]) => {
    const r = values.findIndex(v => v[0] === label);
    if (r >= 0 && !String(values[r][1]).trim()) values[r][1] = parent.createFolder(name).getId();
  });
  setting.getRange(1, 1, values.length, 2).setValues(values);
  SpreadsheetApp.flush();
  SpreadsheetApp.getUi().alert('準備ができました。「' + FOLDER_INBOX + '」フォルダに領収書（PDF・写真）を入れて、「フォルダの領収書を読み取る」を押してください。');
}

function getSetting_(label) {
  const values = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING).getDataRange().getValues();
  const row = values.find(r => r[0] === label);
  return row ? String(row[1]).trim() : '';
}

// ===== 読み取り本体 =====
function readReceipts() {
  const ui = SpreadsheetApp.getUi();
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) return ui.alert('先に「APIキーを設定する」でキーを入れてください。');
  const inbox = DriveApp.getFolderById(getSetting_('領収書を入れるフォルダのID'));
  const done = DriveApp.getFolderById(getSetting_('読み取り後に移すフォルダのID'));
  const model = getSetting_('AIのモデル名') || DEFAULT_MODEL;
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULT);

  const files = [];
  const it = inbox.getFiles();
  while (it.hasNext() && files.length < MAX_FILES_PER_RUN) {
    const f = it.next();
    if (/^(application\/pdf|image\/(jpeg|png|webp))$/.test(f.getMimeType())) files.push(f);
  }
  if (!files.length) return ui.alert('フォルダに読み取る領収書がありません（PDF・JPG・PNG）。');

  // 二重登録を見つけるため、すでにシートにある「日付・支払先・合計」を集めておく
  const seen = existingKeys_(sheet);
  let okCount = 0;
  const errors = [];
  for (const file of files) {
    try {
      const data = callGemini_(file.getBlob(), model, key);
      const row = buildRow(data, file.getName(), new Date(), seen);
      writeRow_(sheet, row);
      seen.add(row.key);
      file.moveTo(done); // 読み取れたものだけ移す（失敗したものは残して、あとでやり直せるようにする）
      okCount++;
    } catch (e) {
      errors.push(file.getName() + '：' + e.message);
    }
  }
  ui.alert(okCount + '件 読み取りました。' + (errors.length ? '\n\n読み取れなかったもの：\n' + errors.join('\n') : '') +
    '\n\n黄色のセルは、人の目で確かめてから「確認済み」にチェックしてください。');
}

function existingKeys_(sheet) {
  const keys = new Set();
  const last = sheet.getLastRow();
  if (last < 2) return keys;
  const v = sheet.getRange(2, 1, last - 1, COLUMNS.length).getValues();
  const iDate = COLUMNS.indexOf('日付'), iPayee = COLUMNS.indexOf('支払先'), iTotal = COLUMNS.indexOf('合計(円)');
  v.forEach(r => keys.add(makeKey(r[iDate], r[iPayee], r[iTotal])));
  return keys;
}

// Gemini に領収書を渡し、決まった形（JSON）で返してもらう
function callGemini_(blob, model, key) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const body = {
    contents: [{ parts: [
      { inline_data: { mime_type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) } },
      { text: buildPrompt(new Date()) }
    ] }],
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
  throw new Error('AIが混み合っていて読み取れませんでした。時間をおいてやり直してください。');
}

function writeRow_(sheet, row) {
  const r = sheet.getLastRow() + 1;
  sheet.getRange(r, 1, 1, COLUMNS.length).setValues([row.values]);
  sheet.getRange(r, COLUMNS.indexOf('確認済み') + 1).insertCheckboxes();
  // 要確認のセルを黄色にする
  row.flagCols.forEach(name => sheet.getRange(r, COLUMNS.indexOf(name) + 1).setBackground('#fff2a8'));
}

// ===== AIへの指示と、返してほしい形 =====
// 年が書かれていない日付を補えるよう、今日の日付も一緒に伝える
function buildPrompt(today) {
  const y = today.getFullYear(), m = ('0' + (today.getMonth() + 1)).slice(-2), d = ('0' + today.getDate()).slice(-2);
  return [
    'あなたは経理の担当です。添付の領収書・レシート・請求書（PDF・写真・手書きのこともある）から、内容を正確に読み取ってください。',
    '今日は ' + y + '-' + m + '-' + d + ' です。',
    '・書かれていないことは推測で埋めず、null にしてください。計算して埋めることもしないでください。',
    '・金額はカンマや「¥」「-」を外した数値にしてください。',
    '・日付は YYYY-MM-DD にしてください。年が書かれていない日付は、今日にいちばん近い年で補ってください。',
    '・登録番号（「T」で始まるインボイスの番号）は、書かれているとおりに書き写してください。',
    '・10%対象・8%対象・消費税は、書類に書かれている金額だけを入れてください（税抜でも税込でも、書かれている数字のまま）。',
    '・内容は、品名や「但し書き」を短くまとめてください。',
    '・勘定科目は、次の中からいちばん近いものを1つ選んでください：' + ACCOUNTS.join('、'),
    '・読みにくい・かすれている・どちらとも読める項目は、その項目名を unclear_fields に入れてください。'
  ].join('\n');
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    doc_type: { type: 'STRING', nullable: true, enum: ['レシート', '領収書', '請求書', 'その他'] },
    date: { type: 'STRING', nullable: true, description: '発行日・利用日（YYYY-MM-DD）' },
    payee: { type: 'STRING', nullable: true, description: '支払先（お店・会社の名前）' },
    registration_no: { type: 'STRING', nullable: true, description: '登録番号（T＋13けた）' },
    summary: { type: 'STRING', nullable: true, description: '品名・但し書きの短いまとめ' },
    payment_method: { type: 'STRING', nullable: true, description: '現金・クレジット・振込など' },
    total: { type: 'NUMBER', nullable: true, description: '支払う合計金額（税込）' },
    target10: { type: 'NUMBER', nullable: true, description: '10%対象の金額（書かれているとおり）' },
    tax10: { type: 'NUMBER', nullable: true, description: '10%の消費税額' },
    target8: { type: 'NUMBER', nullable: true, description: '8%（軽減税率）対象の金額（書かれているとおり）' },
    tax8: { type: 'NUMBER', nullable: true, description: '8%の消費税額' },
    account: { type: 'STRING', nullable: true, enum: ACCOUNTS },
    unclear_fields: { type: 'ARRAY', items: { type: 'STRING' }, description: '読みにくかった項目名（total など）' }
  },
  required: ['total']
};

// ===== 読み取り結果を、シートの行と「要確認」に変える（AIを使わない部分。テストできるように分けてある） =====
const FIELD_TO_COL = {
  date: '日付', payee: '支払先', registration_no: '登録番号', summary: '内容', payment_method: '支払方法',
  total: '合計(円)', target10: '10%対象(円)', tax10: '消費税10%(円)', target8: '8%対象(円)', tax8: '消費税8%(円)'
};

function makeKey(date, payee, total) {
  const d = date instanceof Date ? Utilities.formatDate(date, 'Asia/Tokyo', 'yyyy-MM-dd') : String(date || '');
  return [d, String(payee || '').replace(/\s/g, ''), Number(total) || 0].join('|');
}

// 消費税が、対象の金額と合っているか（対象が税抜でも税込でも、1円未満のずれなら合っているとみなす）
function taxMatches(target, tax, rate) {
  const fromExcl = target * rate / 100;          // 対象が税抜のとき
  const fromIncl = target * rate / (100 + rate); // 対象が税込のとき
  return Math.abs(fromExcl - tax) < 1 || Math.abs(fromIncl - tax) < 1;
}

function buildRow(data, fileName, now, seenKeys) {
  const d = data || {};
  const reasons = [];
  const flag = new Set();
  const add = (reason, col) => { reasons.push(reason); if (col) flag.add(col); };

  // 必ずほしい項目
  if (!d.date) add('日付が読み取れない', '日付');
  if (!d.payee) add('支払先が読み取れない', '支払先');
  if (d.total == null) add('合計金額が読み取れない', '合計(円)');

  // 未来の日付（読み間違いのことが多い）
  if (d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) {
    const today = Utilities_formatDate_(now);
    if (d.date > today) add('日付が今日より先になっている', '日付');
  }

  // 登録番号（インボイス）：T＋13けた
  if (d.registration_no) {
    const no = String(d.registration_no).replace(/[\s-]/g, '').toUpperCase();
    if (!/^T\d{13}$/.test(no)) add('登録番号の形がちがう（Tと13けたの数字）', '登録番号');
  } else {
    add('登録番号がない（仕入税額控除に注意）', '登録番号');
  }

  // 消費税の計算
  if (d.target10 != null && d.tax10 != null && !taxMatches(d.target10, d.tax10, 10)) {
    add('10%の消費税（' + d.tax10 + '）が対象の金額（' + d.target10 + '）と合わない', '消費税10%(円)');
  }
  if (d.target8 != null && d.tax8 != null && !taxMatches(d.target8, d.tax8, 8)) {
    add('8%の消費税（' + d.tax8 + '）が対象の金額（' + d.target8 + '）と合わない', '消費税8%(円)');
  }

  // 対象の金額と合計：税込で書かれていれば「対象の合計＝合計」、税抜なら「対象＋税＝合計」になるはず
  if (d.total != null && (d.target10 != null || d.target8 != null)) {
    const t = (Number(d.target10) || 0) + (Number(d.target8) || 0);
    const tx = (Number(d.tax10) || 0) + (Number(d.tax8) || 0);
    if (Math.abs(t - d.total) >= 1 && Math.abs(t + tx - d.total) >= 1) {
      add('税率ごとの金額を足しても合計（' + d.total + '）にならない', '合計(円)');
    }
  }

  // AIが「読みにくい」と言った項目
  (d.unclear_fields || []).forEach(f => {
    const col = FIELD_TO_COL[f] || f;
    add(col.replace(/\(円\)$/, '') + 'が読みにくい', COLUMNS.indexOf(col) >= 0 ? col : null);
  });

  // 同じ領収書を二度読んでいないか
  const key = makeKey(d.date, d.payee, d.total);
  if (seenKeys && d.date && d.total != null && seenKeys.has(key)) {
    add('同じ日付・支払先・金額の行がすでにある（二重登録？）', 'ファイル名');
  }

  const uniq = [...new Set(reasons)];
  if (uniq.length) flag.add('要確認の理由');
  const values = [
    now, fileName, d.doc_type || '', d.date || '', d.payee || '', d.registration_no || '', d.summary || '', d.payment_method || '',
    numOrBlank_(d.total), numOrBlank_(d.target10), numOrBlank_(d.tax10), numOrBlank_(d.target8), numOrBlank_(d.tax8),
    d.account || '', uniq.join('、'), false
  ];
  return { values: values, flagCols: [...flag], reasons: uniq, key: key };
}

// GAS と Node の両方で動く「YYYY-MM-DD」（日本時間）
function Utilities_formatDate_(date) {
  const j = new Date(date.getTime() + 9 * 3600 * 1000);
  return j.toISOString().slice(0, 10);
}

function numOrBlank_(v) { return v == null || v === '' ? '' : Number(v); }

// Node.js でのテスト用（GASでは使われない）
if (typeof module !== 'undefined') module.exports = { buildRow, makeKey, taxMatches, COLUMNS };
