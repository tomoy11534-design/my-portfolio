/**
 * 注文書AI読み取り（見本）
 * Googleドライブのフォルダに入れた注文書・依頼書（PDF・写真）を、
 * GoogleのAI（Gemini）で読み取って、スプレッドシートに1行ずつ書き出す。
 * 読み取りに自信がない項目や、計算が合わない行は黄色にして「要確認」に理由を書く。
 *
 * 使い方
 * 1. メニュー「注文書AI」→「最初の準備」で、シートと2つのフォルダ（受付・読み取り済み）を作る
 * 2. メニュー「注文書AI」→「APIキーを設定する」でキーを入れる（キーはこのスクリプトの中だけに保存される）
 * 3. 「注文書AI_受付」フォルダに注文書を入れて、メニュー「注文書AI」→「フォルダの注文書を読み取る」
 */

// ===== 設定 =====
const SHEET_RESULT = '読み取り結果';
const SHEET_SETTING = '設定';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite'; // 動かないときは「設定」シートで新しいモデル名に変える（エラー文に新しい名前が出る）
const MAX_FILES_PER_RUN = 10;             // 1回で読み取るファイルの数（GASの実行時間の上限対策）

// 結果シートの列（この順番で書き出す）
const COLUMNS = [
  '読み取り日時', 'ファイル名', '依頼元', '依頼番号', '依頼日', '納期',
  'No', '品名・加工内容', '呼び径', '材質', '長さ(mm)', '数量', '単位', '単価(円)', '金額(円)', '備考',
  '要確認の理由', '確認済み'
];

// ===== メニュー =====
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('注文書AI')
    .addItem('フォルダの注文書を読み取る', 'readOrders')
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

// 結果シートと設定シートを用意する
function setupSheets() {
  const ss = SpreadsheetApp.getActive();
  let result = ss.getSheetByName(SHEET_RESULT) || ss.insertSheet(SHEET_RESULT);
  result.getRange(1, 1, 1, COLUMNS.length).setValues([COLUMNS]).setFontWeight('bold').setBackground('#e6f2ea');
  result.setFrozenRows(1);
  let setting = ss.getSheetByName(SHEET_SETTING) || ss.insertSheet(SHEET_SETTING);
  if (!setting.getRange('A1').getValue()) {
    setting.getRange('A1:B4').setValues([
      ['項目', '値'],
      ['注文書を入れるフォルダのID', ''],
      ['読み取り後に移すフォルダのID', ''],
      ['AIのモデル名', DEFAULT_MODEL]
    ]);
    setting.getRange('A1:B1').setFontWeight('bold');
    setting.setColumnWidth(1, 240).setColumnWidth(2, 380);
  }
  // フォルダが未設定なら、このスプレッドシートと同じ場所に2つ作って、IDを書きこむ
  const parent = DriveApp.getFileById(ss.getId()).getParents().hasNext()
    ? DriveApp.getFileById(ss.getId()).getParents().next() : DriveApp.getRootFolder();
  // 設定を一度だけ読み、空いている所にだけフォルダを作る（書きこみは最後にまとめて行う）
  const values = setting.getRange(1, 1, setting.getLastRow(), 2).getValues();
  [['注文書を入れるフォルダのID', '注文書AI_受付'], ['読み取り後に移すフォルダのID', '注文書AI_読み取り済み']].forEach(([label, name]) => {
    const r = values.findIndex(v => v[0] === label);
    if (r >= 0 && !String(values[r][1]).trim()) values[r][1] = parent.createFolder(name).getId();
  });
  setting.getRange(1, 1, values.length, 2).setValues(values);
  SpreadsheetApp.flush();
  SpreadsheetApp.getUi().alert('準備ができました。「注文書AI_受付」フォルダに注文書（PDF・写真）を入れて、「フォルダの注文書を読み取る」を押してください。');
}

function getSetting_(label) {
  const values = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING).getDataRange().getValues();
  const row = values.find(r => r[0] === label);
  return row ? String(row[1]).trim() : '';
}

// ===== 読み取り本体 =====
function readOrders() {
  const ui = SpreadsheetApp.getUi();
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) return ui.alert('先に「APIキーを設定する」でキーを入れてください。');
  const inbox = DriveApp.getFolderById(getSetting_('注文書を入れるフォルダのID'));
  const done = DriveApp.getFolderById(getSetting_('読み取り後に移すフォルダのID'));
  const model = getSetting_('AIのモデル名') || DEFAULT_MODEL;
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULT);

  const files = [];
  const it = inbox.getFiles();
  while (it.hasNext() && files.length < MAX_FILES_PER_RUN) {
    const f = it.next();
    if (/^(application\/pdf|image\/(jpeg|png|webp))$/.test(f.getMimeType())) files.push(f);
  }
  if (!files.length) return ui.alert('フォルダに読み取る注文書がありません（PDF・JPG・PNG）。');

  let okCount = 0;
  const errors = [];
  for (const file of files) {
    try {
      const data = callGemini_(file.getBlob(), model, key);
      const rows = buildRows(data, file.getName(), new Date());
      writeRows_(sheet, rows);
      file.moveTo(done); // 読み取れたものだけ移す（失敗したものは残して、あとでやり直せるようにする）
      okCount++;
    } catch (e) {
      errors.push(file.getName() + '：' + e.message);
    }
  }
  ui.alert(okCount + '件 読み取りました。' + (errors.length ? '\n\n読み取れなかったもの：\n' + errors.join('\n') : '') +
    '\n\n黄色のセルは、人の目で確かめてから「確認済み」にチェックしてください。');
}

// Gemini に注文書を渡し、決まった形（JSON）で返してもらう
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

function writeRows_(sheet, rows) {
  if (!rows.length) return;
  const start = sheet.getLastRow() + 1;
  sheet.getRange(start, 1, rows.length, COLUMNS.length).setValues(rows.map(r => r.values));
  sheet.getRange(start, COLUMNS.indexOf('確認済み') + 1, rows.length, 1).insertCheckboxes();
  // 要確認のセルを黄色にする
  rows.forEach((r, i) => r.flagCols.forEach(name => {
    sheet.getRange(start + i, COLUMNS.indexOf(name) + 1).setBackground('#fff2a8');
  }));
}

// ===== AIへの指示と、返してほしい形 =====
// 手書きの「12/20」のように年がない日付を補えるよう、今日の日付も一緒に伝える
function buildPrompt(today) {
  const y = today.getFullYear(), m = ('0' + (today.getMonth() + 1)).slice(-2), d = ('0' + today.getDate()).slice(-2);
  return [
    'あなたは製造業の事務担当です。添付の注文書・加工依頼書（PDF・FAX・手書きの写真のこともある）から、内容を正確に読み取ってください。',
    '今日は ' + y + '-' + m + '-' + d + ' です。',
    '・書かれていないことは推測で埋めず、null にしてください。',
    '・数字はカンマを外した数値にしてください。',
    '・日付は YYYY-MM-DD にしてください。「12/20」のように年が書かれていない日付は、今日にいちばん近い年で補ってください（日付そのものが書かれていないときだけ null）。',
    '・読みにくい・かすれている・どちらとも読める項目は、その項目名を unclear_fields に入れてください。',
    '・「前回と同じ」など、書類の外を見ないと分からない項目は、notes にそのまま書き写してください。'
  ].join('\n');
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    customer: { type: 'STRING', nullable: true, description: '依頼元の会社名・部署' },
    order_no: { type: 'STRING', nullable: true, description: '依頼番号・注番' },
    order_date: { type: 'STRING', nullable: true },
    due_date: { type: 'STRING', nullable: true, description: '希望納期' },
    notes: { type: 'STRING', nullable: true, description: '備考・注意書き' },
    total_amount: { type: 'NUMBER', nullable: true, description: '書類に書かれている合計金額' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          no: { type: 'INTEGER', nullable: true },
          description: { type: 'STRING', nullable: true, description: '品名・加工内容' },
          size: { type: 'STRING', nullable: true, description: '呼び径（例 50A）' },
          material: { type: 'STRING', nullable: true },
          length_mm: { type: 'NUMBER', nullable: true },
          quantity: { type: 'NUMBER', nullable: true },
          unit: { type: 'STRING', nullable: true, description: '本・個など' },
          unit_price: { type: 'NUMBER', nullable: true },
          amount: { type: 'NUMBER', nullable: true },
          remarks: { type: 'STRING', nullable: true },
          unclear_fields: { type: 'ARRAY', items: { type: 'STRING' }, description: '読みにくかった項目名（quantity など）' }
        }
      }
    }
  },
  required: ['items']
};

// ===== 読み取り結果を、シートの行と「要確認」に変える（AIを使わない部分。テストできるように分けてある） =====
const FIELD_TO_COL = {
  description: '品名・加工内容', size: '呼び径', material: '材質', length_mm: '長さ(mm)',
  quantity: '数量', unit: '単位', unit_price: '単価(円)', amount: '金額(円)'
};

function buildRows(data, fileName, now) {
  const items = (data && data.items) || [];
  const head = {
    customer: data.customer || '', order_no: data.order_no || '',
    order_date: data.order_date || '', due_date: data.due_date || '', notes: data.notes || ''
  };
  const docReasons = [];
  if (!head.due_date) docReasons.push('納期が読み取れない');
  if (!head.customer) docReasons.push('依頼元が読み取れない');
  // 書類の合計と、明細の金額の合計がちがうとき
  const sum = items.reduce((s, it) => s + (Number(it.amount) || 0), 0);
  if (data.total_amount != null && sum && Math.abs(sum - data.total_amount) > 0.5) {
    docReasons.push('合計金額が明細の合計と合わない（書類 ' + data.total_amount + ' ／ 明細 ' + sum + '）');
  }

  return items.map((it, idx) => {
    const reasons = docReasons.slice();
    const flagCols = new Set();
    if (!head.due_date) flagCols.add('納期');
    if (!head.customer) flagCols.add('依頼元');
    // 必ずほしい項目
    ['description', 'quantity'].forEach(f => {
      if (it[f] == null || it[f] === '') { reasons.push(FIELD_TO_COL[f] + 'がない'); flagCols.add(FIELD_TO_COL[f]); }
    });
    // 単価がない（「前回と同じ」など）
    if (it.unit_price == null) { reasons.push('単価が書かれていない'); flagCols.add('単価(円)'); }
    // 数量×単価と金額が合わない
    if (it.quantity != null && it.unit_price != null && it.amount != null &&
        Math.abs(it.quantity * it.unit_price - it.amount) > 0.5) {
      reasons.push('数量×単価（' + (it.quantity * it.unit_price) + '）と金額（' + it.amount + '）が合わない');
      flagCols.add('金額(円)');
    }
    // AIが「読みにくい」と言った項目
    (it.unclear_fields || []).forEach(f => {
      const col = FIELD_TO_COL[f] || f;
      reasons.push(col + 'が読みにくい');
      if (COLUMNS.indexOf(col) >= 0) flagCols.add(col);
    });
    if (reasons.length) flagCols.add('要確認の理由');

    const values = [
      now, fileName, head.customer, head.order_no, head.order_date, head.due_date,
      it.no != null ? it.no : idx + 1, it.description || '', it.size || '', it.material || '',
      numOrBlank_(it.length_mm), numOrBlank_(it.quantity), it.unit || '', numOrBlank_(it.unit_price), numOrBlank_(it.amount),
      [it.remarks, idx === 0 ? head.notes : ''].filter(Boolean).join(' ／ '),
      [...new Set(reasons)].join('、'), false
    ];
    return { values: values, flagCols: [...flagCols], reasons: [...new Set(reasons)] };
  });
}

function numOrBlank_(v) { return v == null || v === '' ? '' : Number(v); }

// Node.js でのテスト用（GASでは使われない）
if (typeof module !== 'undefined') module.exports = { buildRows, COLUMNS };
