/**
 * 問い合わせの返事忘れ防止（見本）
 * Googleフォームに届いた問い合わせを「問い合わせ一覧」シートに1行ずつためて、
 * 種類ごとに担当者を自動で決め、担当者にメールで知らせる。
 * 毎朝、返事が止まっている（未対応・対応中のまま24時間以上）問い合わせを担当者ごとにまとめて知らせる。
 *
 * 使い方
 * 1. スプレッドシートの 拡張機能 → Apps Script にこのコードを貼る
 * 2. メニュー「問い合わせ管理」→「最初の準備」でシートとフォームを作る
 * 3. 「担当」シートに、種類ごとの担当者とメールアドレスを書く
 * 4. 「最初の準備」のあと「自動で動かす設定」を1回押す（フォーム送信時と毎朝の通知が動く）
 * ※ 「設定」シートの「メールを送る」を「いいえ」にしている間は、メールは送らず「通知の記録」シートに残すだけ
 */

// ===== 設定 =====
const SHEET_LIST = '問い合わせ一覧';
const SHEET_STAFF = '担当';
const SHEET_SETTING = '設定';
const SHEET_LOG = '通知の記録';

const COLUMNS = ['受付番号', '受信日時', 'お名前', 'メール', '種類', '内容', '担当', '状態', '最終更新', '経過（時間）', 'メモ'];
const STATES = ['未対応', '対応中', '返信済み', '完了'];
const OPEN_STATES = ['未対応', '対応中'];          // 返事が必要な状態
const KINDS = ['体験・入会', '料金', '振替・お休み', 'その他'];
const LOG_COLUMNS = ['日時', '通知', '宛先', '件名', '本文', '送信'];

// ===== ここから下は、シートを使わない計算（Nodeでテストできる部分） =====

// 受付番号：Q-20261215-003 のように、日付と、その日の何件目か
function makeId(date, countToday) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return 'Q-' + y + m + d + '-' + String(countToday + 1).padStart(3, '0');
}

// 種類から担当者を決める。表にない種類は「その他」の担当、それもなければ空
function assign(kind, staffRows) {
  const hit = staffRows.find(r => r.kind === kind) || staffRows.find(r => r.kind === 'その他');
  return hit ? hit.name : '';
}

// 担当者名からメールアドレスを引く（同じ人が複数の種類を持っていてもよい）
function mailOf(name, staffRows) {
  const hit = staffRows.find(r => r.name === name && r.mail);
  return hit ? hit.mail : '';
}

// 返事が止まっている問い合わせを探す
// rows: {id, receivedAt, name, kind, body, staff, state, updatedAt}
function findStale(rows, now, hours) {
  return rows
    .filter(r => OPEN_STATES.includes(r.state) && r.updatedAt instanceof Date)
    .map(r => Object.assign({}, r, { hours: Math.floor((now - r.updatedAt) / 3600000) }))
    .filter(r => r.hours >= hours)
    .sort((a, b) => b.hours - a.hours);
}

// 担当者ごとにまとめる（担当が空のものは「担当なし」にして管理者へ）
function groupByStaff(stale) {
  const out = {};
  stale.forEach(r => {
    const key = r.staff || '担当なし';
    (out[key] = out[key] || []).push(r);
  });
  return out;
}

// 本文が長いときは先頭だけにする
function shorten(text, n) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
}

// 新しい問い合わせが届いたときのメール
function buildNewMail(row, shopName) {
  return {
    subject: '【' + shopName + '】新しい問い合わせ ' + row.id + '（' + row.kind + '）',
    body: [
      row.staff + ' さん',
      '',
      '新しい問い合わせが届きました。担当は ' + row.staff + ' さんです。',
      '',
      '受付番号：' + row.id,
      'お名前：' + row.name + ' 様',
      '種類：' + row.kind,
      '内容：' + shorten(row.body, 200),
      '',
      '返事をしたら「問い合わせ一覧」の状態を「返信済み」に変えてください。'
    ].join('\n')
  };
}

// 毎朝のまとめメール（1人分）
function buildDigest(staff, list, hours, shopName) {
  const lines = list.map(r =>
    '・' + r.id + '　' + r.name + ' 様（' + r.kind + '）　' + r.state + 'のまま ' + r.hours + '時間\n　' + shorten(r.body, 60)
  );
  return {
    subject: '【' + shopName + '】返事が止まっている問い合わせ ' + list.length + '件',
    body: [
      staff + ' さん',
      '',
      '未対応・対応中のまま ' + hours + '時間以上たっている問い合わせが ' + list.length + '件あります。',
      '',
      lines.join('\n'),
      '',
      '返事をしたら、状態を「返信済み」に変えてください。'
    ].join('\n')
  };
}

// 見本用の架空の問い合わせ（基準の日時から何時間前に届いたか、で作る）
// [何時間前に届いたか, お名前, メール, 種類, 内容, 状態, 何時間前に最終更新か]
const SAMPLE_ROWS = [
  [75, '山田 花子', 'hanako@example.com', '体験・入会', '小学3年の娘の体験レッスンを受けたいです。土曜の午前は空いていますか？', '返信済み', 70],
  [52, '佐々木 健', 'ken@example.com', '料金', '兄弟で通う場合の割引はありますか？', '対応中', 50],
  [49, '高橋 美咲', 'misaki@example.com', '振替・お休み', '来週の水曜を休みます。振替は金曜にできますか？', '未対応', 49],
  [30, '伊藤 大輔', 'daisuke@example.com', 'その他', '教室の近くに駐車場はありますか？', '未対応', 30],
  [26, '中村 さくら', 'sakura@example.com', '体験・入会', '大人のクラスもありますか？仕事帰りの19時以降を希望です。', '対応中', 25],
  [20, '小林 翔', 'sho@example.com', '料金', '教材費は入会金に含まれていますか？', '完了', 3],
  [5, '加藤 由美', 'yumi@example.com', '振替・お休み', '明日、子どもが熱のため休みます。', '未対応', 5],
  [1, '吉田 陽菜', 'hina@example.com', '体験・入会', 'オンラインの体験はできますか？', '未対応', 1]
];

// 見本用の担当表
const SAMPLE_STAFF = [
  ['体験・入会', '森', 'mori@example.com'],
  ['料金', '森', 'mori@example.com'],
  ['振替・お休み', '川口', 'kawaguchi@example.com'],
  ['その他', '川口', 'kawaguchi@example.com']
];

// 見本の行を作る（受付番号は日ごとの連番）
function makeSampleRows(base, staffRows) {
  const count = {};
  return SAMPLE_ROWS.map(([ago, name, mail, kind, body, state, upd]) => {
    const at = new Date(base.getTime() - ago * 3600000);
    const day = at.toDateString();
    const id = makeId(at, count[day] || 0);
    count[day] = (count[day] || 0) + 1;
    return {
      id: id, receivedAt: at, name: name, mail: mail, kind: kind, body: body,
      staff: assign(kind, staffRows), state: state,
      updatedAt: new Date(base.getTime() - upd * 3600000)
    };
  });
}

// ===== ここから下は、スプレッドシートを使う部分 =====

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('問い合わせ管理')
    .addItem('いま止まっているものを知らせる', 'dailyReminder')
    .addSeparator()
    .addItem('最初の準備（シートとフォームを作る）', 'setupAll')
    .addItem('見本データを入れる（架空の教室）', 'loadSampleData')
    .addItem('自動で動かす設定', 'installTriggers')
    .addToUi();
}

function setting_(name, fallback) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING);
  if (!sh) return fallback;
  const hit = sh.getDataRange().getValues().find(r => r[0] === name);
  return hit && hit[1] !== '' ? hit[1] : fallback;
}

function staffRows_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_STAFF);
  return sh.getDataRange().getValues().slice(1)
    .filter(r => r[0])
    .map(r => ({ kind: r[0], name: r[1], mail: r[2] }));
}

// シート・入力規則・色分け・フォームをまとめて作る
function setupAll() {
  const ss = SpreadsheetApp.getActive();

  const list = ss.getSheetByName(SHEET_LIST) || ss.insertSheet(SHEET_LIST, 0);
  list.getRange(1, 1, 1, COLUMNS.length).setValues([COLUMNS]).setFontWeight('bold').setBackground('#dcefe4');
  list.setFrozenRows(1);
  [110, 130, 100, 170, 100, 360, 70, 80, 130, 90, 180].forEach((w, i) => list.setColumnWidth(i + 1, w));
  list.getRange('F:F').setWrap(true);
  list.getRange('B:B').setNumberFormat('m/d H:mm');
  list.getRange('I:I').setNumberFormat('m/d H:mm');
  // 状態はプルダウン
  list.getRange('H2:H1000').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATES, true).build());
  // 経過時間の式は、行を足すときに1行ずつ入れる（先に1000行入れると、最後の行の判定がずれるため）
  // 色分け：止まっている時間で赤・黄、終わったものは灰色の文字
  const hours = Number(setting_('止まっているとみなす時間', 24));
  const all = list.getRange('A2:K1000');
  list.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($J2<>"",$J2>=' + hours + ')')
      .setBackground('#f8cbad').setRanges([all]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($J2<>"",$J2>=' + Math.floor(hours / 2) + ')')
      .setBackground('#ffe08a').setRanges([all]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=OR($H2="返信済み",$H2="完了")')
      .setFontColor('#9aa39f').setRanges([all]).build()
  ]);

  const staff = ss.getSheetByName(SHEET_STAFF) || ss.insertSheet(SHEET_STAFF);
  if (!staff.getRange('A1').getValue()) {
    staff.getRange(1, 1, 1, 3).setValues([['種類', '担当', 'メール']]).setFontWeight('bold').setBackground('#dcefe4');
    staff.getRange(2, 1, SAMPLE_STAFF.length, 3).setValues(SAMPLE_STAFF);
  }

  const set = ss.getSheetByName(SHEET_SETTING) || ss.insertSheet(SHEET_SETTING);
  if (!set.getRange('A1').getValue()) {
    set.getRange(1, 1, 6, 3).setValues([
      ['項目', '値', '説明'],
      ['お店・会社の名前', 'こもれび英会話教室', 'メールの件名に入る'],
      ['止まっているとみなす時間', 24, '未対応・対応中のままこの時間がたつと赤くなり、毎朝の通知に入る'],
      ['毎朝の通知の時刻', 8, '0〜23の数字。「自動で動かす設定」をやり直すと変わる'],
      ['管理者のメール', '', '担当が決まらない問い合わせの知らせ先'],
      ['メールを送る', 'いいえ', '「はい」にするまでは送らずに「通知の記録」に残すだけ']
    ]);
    set.getRange('A1:C1').setFontWeight('bold').setBackground('#dcefe4');
    set.getRange('B6').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['はい', 'いいえ'], true).build());
    set.setColumnWidth(1, 200); set.setColumnWidth(2, 200); set.setColumnWidth(3, 420);
  }

  const log = ss.getSheetByName(SHEET_LOG) || ss.insertSheet(SHEET_LOG);
  if (!log.getRange('A1').getValue()) {
    log.getRange(1, 1, 1, LOG_COLUMNS.length).setValues([LOG_COLUMNS]).setFontWeight('bold').setBackground('#dcefe4');
    log.setFrozenRows(1);
    log.setColumnWidth(5, 420);
    log.getRange('E:E').setWrap(true);
  }

  // フォームがまだなければ作って、このスプレッドシートにつなぐ
  if (!ss.getFormUrl()) {
    const form = FormApp.create(setting_('お店・会社の名前', 'お問い合わせ') + ' お問い合わせ');
    form.addTextItem().setTitle('お名前').setRequired(true);
    form.addTextItem().setTitle('メールアドレス').setRequired(true)
      .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
    form.addListItem().setTitle('お問い合わせの種類').setChoiceValues(KINDS).setRequired(true);
    form.addParagraphTextItem().setTitle('お問い合わせ内容').setRequired(true);
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  }

  // 最初からある空の「シート1」は使わないので消す
  const blank = ss.getSheetByName('シート1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
}

// フォームが送信されたとき（トリガーから呼ばれる）
function onFormSubmit(e) {
  const v = e.namedValues;
  const pick = name => (v[name] && v[name][0]) || '';
  addInquiry_({
    name: pick('お名前'),
    mail: pick('メールアドレス'),
    kind: pick('お問い合わせの種類') || 'その他',
    body: pick('お問い合わせ内容')
  }, new Date());
}

// 一覧に1行足して、担当者に知らせる
function addInquiry_(input, now) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LIST);
    const staff = staffRows_();
    const today = now.toDateString();
    const last = lastDataRow_(sh);
    const dates = last > 1 ? sh.getRange(2, 2, last - 1, 1).getValues() : [];
    const countToday = dates.filter(r => r[0] instanceof Date && r[0].toDateString() === today).length;
    const row = {
      id: makeId(now, countToday), receivedAt: now, name: input.name, mail: input.mail,
      kind: input.kind, body: input.body, staff: assign(input.kind, staff), state: '未対応', updatedAt: now
    };
    writeRow_(sh, last + 1, row);
    const mail = buildNewMail(row, setting_('お店・会社の名前', ''));
    notify_('新着', mailOf(row.staff, staff) || setting_('管理者のメール', ''), mail);
  } finally {
    lock.releaseLock();
  }
}

// 受付番号（A列）が入っている最後の行（式だけの行は数えない）
function lastDataRow_(sh) {
  const max = sh.getLastRow();
  if (max < 2) return 1;
  const ids = sh.getRange(2, 1, max - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (ids[i][0] !== '') return i + 2;
  }
  return 1;
}

function writeRow_(sh, r, row) {
  sh.getRange(r, 1, 1, 9).setValues([[row.id, row.receivedAt, row.name, row.mail, row.kind, row.body, row.staff, row.state, row.updatedAt]]);
  sh.getRange(r, 10).setFormula('=IF(OR(H' + r + '="",H' + r + '="返信済み",H' + r + '="完了"),"",INT((NOW()-I' + r + ')*24))');
}

// 状態や担当を手で変えたら、最終更新の時刻を入れ直す（シンプルトリガー）
function onEdit(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== SHEET_LIST || e.range.getRow() < 2) return;
  const c = e.range.getColumn();
  if (c === 7 || c === 8) sh.getRange(e.range.getRow(), 9).setValue(new Date());
}

// 毎朝：止まっている問い合わせを担当者ごとに知らせる
function dailyReminder() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LIST);
  const last = lastDataRow_(sh);
  if (last < 2) return;
  const rows = sh.getRange(2, 1, last - 1, 9).getValues().map(r => ({
    id: r[0], receivedAt: r[1], name: r[2], mail: r[3], kind: r[4], body: r[5], staff: r[6], state: r[7], updatedAt: r[8]
  }));
  const hours = Number(setting_('止まっているとみなす時間', 24));
  const shop = setting_('お店・会社の名前', '');
  const staff = staffRows_();
  const groups = groupByStaff(findStale(rows, new Date(), hours));
  Object.keys(groups).forEach(name => {
    const to = name === '担当なし' ? setting_('管理者のメール', '') : (mailOf(name, staff) || setting_('管理者のメール', ''));
    notify_('毎朝のまとめ', to, buildDigest(name, groups[name], hours, shop));
  });
  if (!Object.keys(groups).length) notify_('毎朝のまとめ', '', { subject: '止まっている問い合わせはありません', body: '' });
}

// メールを送る（設定が「はい」のときだけ）。送っても送らなくても「通知の記録」に残す
function notify_(type, to, mail) {
  const send = setting_('メールを送る', 'いいえ') === 'はい' && to;
  if (send) MailApp.sendEmail(to, mail.subject, mail.body);
  SpreadsheetApp.getActive().getSheetByName(SHEET_LOG)
    .appendRow([new Date(), type, to, mail.subject, mail.body, send ? '送った' : '送っていない（記録のみ）']);
}

// フォーム送信時と毎朝のトリガーを作る（作り直しても重ならない）
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['onFormSubmit', 'dailyReminder'].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  });
  const ss = SpreadsheetApp.getActive();
  ScriptApp.newTrigger('onFormSubmit').forSpreadsheet(ss).onFormSubmit().create();
  ScriptApp.newTrigger('dailyReminder').timeBased().everyDays(1).atHour(Number(setting_('毎朝の通知の時刻', 8))).create();
  // エディタから実行したときは画面に出せないので、ログに残す
  try {
    SpreadsheetApp.getUi().alert('フォーム送信時と、毎朝の通知を設定しました。');
  } catch (err) {
    Logger.log('フォーム送信時と、毎朝の通知を設定しました。');
  }
}

// 見本の問い合わせを入れる
function loadSampleData() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LIST);
  const last = Math.max(lastDataRow_(sh), sh.getLastRow());
  if (last > 1) sh.getRange(2, 1, last - 1, COLUMNS.length).clearContent();
  makeSampleRows(new Date(), staffRows_()).forEach((row, i) => writeRow_(sh, i + 2, row));
}

// Nodeのテスト用（GASでは module がないので何もしない）
if (typeof module !== 'undefined') {
  module.exports = { makeId, assign, mailOf, findStale, groupByStaff, shorten, buildNewMail, buildDigest, makeSampleRows, SAMPLE_STAFF, COLUMNS };
}
