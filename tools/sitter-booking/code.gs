// シッターの予約受付と日報（見本・架空の「ぽかぽかシッター」）
// Googleカレンダー・Googleフォーム・スプレッドシートを GAS でつなぐ。
//
// 【流れ】
// 1. シッターは「受付可カレンダー」に「受付可 佐藤」のような予定を入れておく
// 2. 空き状況ページ（ウェブアプリ）に、予約の入っていない時間だけを出す
// 3. 空きを選ぶと、日付・時間・シッターが入った状態の予約フォームが開く
// 4. 送信されると、予約台帳カレンダーに【仮】の予定を作り、運営とシッターに知らせる
//    （重なっている・空きが確かめられないときは、予定の名前でわかるようにする）
// 5. 予定の説明に日報フォームのリンクを入れておく
// 6. 日報が届くと「日報」シートに1行ふえ、運営に知らせる
// 7. 運営が「承認」を選ぶと保護者へ日報をメール、「差し戻し」を選ぶとシッターへ理由をメール
//
// メールは「設定」シートの「メールを送る」を「はい」にするまで送らず、記録だけ残す。

const SHEET_SETTING = '設定';
const SHEET_BOOK = '予約一覧';
const SHEET_REPORT = '日報';
const SHEET_LOG = '送信の記録';
const CAL_AVAIL = '【見本】ぽかぽかシッター 受付可';
const CAL_LEDGER = '【見本】ぽかぽかシッター 予約台帳';
const DAYS_AHEAD = 14;     // 空き状況ページに出す日数
const MIN_BLOCK = 60;      // これより短い空きは出さない（分）
const STEP = 15;           // 時間は15分刻みで選ぶ

const BOOK_COLUMNS = ['予約番号', '受付日時', '判定', '日付', '開始', '終了', 'シッター', '保護者', 'メール', 'お子さま', '住所・メモ', '予定ID'];
const REPORT_COLUMNS = ['受付日時', '予約番号', 'シッター', 'お子さまの様子', '写真のURL', '判断', '差し戻しの理由', '処理', '保護者のメール'];

// 判定ごとの予定の名前の頭
const MARK = { ok: '【仮】', dup: '【仮・重複】', unconfirmed: '【仮・空き未確認】' };
const JUDGE_TEXT = { ok: '空きあり', dup: 'ほかの予約と重複', unconfirmed: '受付可の時間外' };

// ===== 時間の計算（Node でテストする部分） =====

function toMin(s) {
  const m = String(s).match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

function fmt(min) {
  return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
}

// 「受付可 佐藤」→ 佐藤
function parseAvailTitle(title) {
  const m = String(title).trim().match(/^受付可[\s　]+(.+)$/);
  return m ? m[1].trim() : null;
}

// 台帳の予定の名前からシッターを読む（「【仮】山田様 10:00-13:00 佐藤」の最後の語）
function sitterFromLedgerTitle(title) {
  const m = String(title).trim().match(/\d{2}:\d{2}-\d{2}:\d{2}[\s　]+(\S+)$/);
  return m ? m[1] : null;
}

// 時間の帯（[開始, 終了] 分）から、予約の入っている時間を引く
function subtract(blocks, busy) {
  let out = blocks.map(b => [b[0], b[1]]);
  busy.forEach(([s, e]) => {
    const next = [];
    out.forEach(([a, b]) => {
      if (e <= a || s >= b) { next.push([a, b]); return; }
      if (s > a) next.push([a, s]);
      if (e < b) next.push([e, b]);
    });
    out = next;
  });
  return out;
}

// あるシッター・ある日の空き（短すぎるものは出さない）
function freeBlocks(avail, bookings, date, sitter, minLen) {
  const mine = avail.filter(a => a.date === date && a.sitter === sitter).map(a => [a.start, a.end]);
  const busy = bookings.filter(b => b.date === date && b.sitter === sitter).map(b => [b.start, b.end]);
  return subtract(mine, busy).filter(([a, b]) => b - a >= (minLen || 0));
}

// 届いた予約が入れられるかを判定する
//  ok：受付可の時間内で、ほかの予約と重ならない
//  dup：同じシッターのほかの予約と重なる
//  unconfirmed：受付可の時間からはみ出している（または受付可がない）
function judge(req, avail, bookings) {
  const clash = bookings.some(b => b.date === req.date && b.sitter === req.sitter && req.start < b.end && b.start < req.end);
  if (clash) return 'dup';
  const inside = avail.some(a => a.date === req.date && a.sitter === req.sitter && a.start <= req.start && req.end <= a.end);
  return inside ? 'ok' : 'unconfirmed';
}

// 15分刻みに切り上げ・切り捨て
function roundUp(min, step) { return Math.ceil(min / step) * step; }
function roundDown(min, step) { return Math.floor(min / step) * step; }

// 空きの帯 [a, b] の中で選べる開始時刻（最短 minLen 分は確保できるもの）
function startOptions(block, step, minLen) {
  const out = [];
  for (let m = roundUp(block[0], step); m + minLen <= block[1]; m += step) out.push(m);
  return out;
}

// 開始時刻 start に対して選べる終了時刻
function endOptions(block, start, step, minLen) {
  const out = [];
  for (let m = start + minLen; m <= roundDown(block[1], step); m += step) out.push(m);
  return out;
}

function ledgerTitle(kind, parent, start, end, sitter) {
  return MARK[kind] + parent + '様 ' + fmt(start) + '-' + fmt(end) + ' ' + sitter;
}

// 予約番号：B-20261215-003 のように、日ごとに通し番号
function bookingId(ymd, existingIds) {
  const head = 'B-' + ymd.replace(/-/g, '') + '-';
  const n = existingIds.filter(id => String(id).indexOf(head) === 0).length + 1;
  return head + String(n).padStart(3, '0');
}

// 事前入力つきフォームのURL（entry.xxxx=値）
function prefillUrl(base, entryIds, values) {
  const q = Object.keys(values).filter(k => entryIds[k]).map(k => 'entry.' + entryIds[k] + '=' + encodeURIComponent(values[k]));
  return base + (base.indexOf('?') < 0 ? '?' : '&') + 'usp=pp_url&' + q.join('&');
}

// ===== ここから下は Google の中で動く部分 =====

function onOpen() {
  SpreadsheetApp.getUi().createMenu('シッター予約（見本）')
    .addItem('1. 見本をつくる（カレンダー・フォーム・シート）', 'setupSample')
    .addItem('2. 空き状況ページのURLを表示', 'showUrls')
    .addSeparator()
    .addItem('見本のカレンダーとフォームを消す', 'deleteSample')
    .addToUi();
}

function settings_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING);
  const s = {};
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => { s[r[0]] = r[1]; });
  return s;
}

function setSetting_(key, value) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING);
  const keys = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => r[0]);
  const i = keys.indexOf(key);
  if (i >= 0) sh.getRange(i + 2, 2).setValue(value);
  else sh.appendRow([key, value]);
}

function calByName_(name) {
  const list = CalendarApp.getCalendarsByName(name);
  return list.length ? list[0] : null;
}

function ymd_(d) {
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

// 受付日時などは、スプレッドシートのタイムゾーンで文字にして書く
// （フォームのトリガーから日付をそのまま書くと、時刻がずれることがあったため）
function now_() {
  return Utilities.formatDate(new Date(), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy/MM/dd HH:mm:ss');
}

function minOf_(d) {
  return d.getHours() * 60 + d.getMinutes();
}

// カレンダーから「受付可」と「予約」を読む
function readCalendars_(from, to) {
  const avail = [];
  const bookings = [];
  const ca = calByName_(CAL_AVAIL);
  const cl = calByName_(CAL_LEDGER);
  if (ca) ca.getEvents(from, to).forEach(ev => {
    const sitter = parseAvailTitle(ev.getTitle());
    if (sitter) avail.push({ date: ymd_(ev.getStartTime()), start: minOf_(ev.getStartTime()), end: minOf_(ev.getEndTime()), sitter: sitter });
  });
  if (cl) cl.getEvents(from, to).forEach(ev => {
    const t = ev.getTitle();
    if (/キャンセル/.test(t)) return;
    const sitter = sitterFromLedgerTitle(t);
    if (sitter) bookings.push({ date: ymd_(ev.getStartTime()), start: minOf_(ev.getStartTime()), end: minOf_(ev.getEndTime()), sitter: sitter, id: ev.getId() });
  });
  return { avail, bookings };
}

// ----- 空き状況ページ -----

function doGet() {
  const t = HtmlService.createTemplateFromFile('page');
  t.data = JSON.stringify(slotView_());
  // 時間の計算と事前入力URLは、ページ側でも同じ関数を使う
  t.helpers = [toMin, fmt, roundUp, roundDown, startOptions, endOptions, prefillUrl].map(f => f.toString()).join('\n');
  return t.evaluate().setTitle('ぽかぽかシッター 空き状況（見本）')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function slotView_() {
  const s = settings_();
  const ids = JSON.parse(s['予約フォームの項目ID'] || '{}');
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + DAYS_AHEAD * 86400000);
  const { avail, bookings } = readCalendars_(from, to);
  const sitters = [...new Set(avail.map(a => a.sitter))];
  const days = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const d = new Date(from.getTime() + i * 86400000);
    const date = ymd_(d);
    const slots = [];
    sitters.forEach(sitter => {
      freeBlocks(avail, bookings, date, sitter, MIN_BLOCK).forEach(([a, b]) => {
        if (startOptions([a, b], STEP, MIN_BLOCK).length) slots.push({ sitter, a, b, start: fmt(a), end: fmt(b) });
      });
    });
    if (slots.length) days.push({ date, label: Utilities.formatDate(d, Session.getScriptTimeZone(), 'M月d日') + '（' + '日月火水木金土'[d.getDay()] + '）', slots });
  }
  return { days, formUrl: s['予約フォームURL'], ids, step: STEP, minLen: MIN_BLOCK };
}

// ----- 予約フォームが送信されたとき -----

function onBookingSubmit(e) {
  const a = answers_(e);
  const req = { date: a['ご希望の日'], start: toMin(a['開始時刻']), end: toMin(a['終了時刻']), sitter: a['ご指名のシッター'] };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const day = new Date(req.date + 'T00:00:00');
    const { avail, bookings } = readCalendars_(day, new Date(day.getTime() + 86400000));
    const kind = !(req.end > req.start) ? 'unconfirmed' : judge(req, avail, bookings);
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_BOOK);
    const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
    const id = bookingId(ymd_(new Date()), ids);
    const s = settings_();
    const reportUrl = prefillUrl(s['日報フォームURL'], JSON.parse(s['日報フォームの項目ID'] || '{}'), { id: id, sitter: req.sitter });

    const start = new Date(day.getTime() + req.start * 60000);
    const end = new Date(day.getTime() + Math.max(req.end, req.start + 30) * 60000);
    const desc = ['予約番号：' + id, '判定：' + JUDGE_TEXT[kind], '保護者：' + a['保護者のお名前'] + '（' + a['メールアドレス'] + '）',
      'お子さま：' + a['お子さまのお名前・年齢'], '住所・メモ：' + (a['住所・ご要望'] || ''), '', '▼ 日報はこちら（シッター用）', reportUrl].join('\n');
    const ev = calByName_(CAL_LEDGER).createEvent(ledgerTitle(kind, a['保護者のお名前'], req.start, req.end, req.sitter), start, end, { description: desc });

    // 指名シッターを予定に招待する（メールを送る設定のときだけ。招待もメールが届くため）
    const sitterMail = sitterMail_(req.sitter);
    if (sendOn_() && sitterMail) ev.addGuest(sitterMail);

    sh.appendRow([id, now_(), JUDGE_TEXT[kind], req.date, a['開始時刻'], a['終了時刻'], req.sitter, a['保護者のお名前'], a['メールアドレス'], a['お子さまのお名前・年齢'], a['住所・ご要望'] || '', ev.getId()]);
    if (kind !== 'ok') sh.getRange(sh.getLastRow(), 1, 1, BOOK_COLUMNS.length).setBackground('#fde2e2');

    const body = [ledgerTitle(kind, a['保護者のお名前'], req.start, req.end, req.sitter), '', desc].join('\n');
    mail_(s['運営のメール'], '【予約依頼】' + id + ' ' + JUDGE_TEXT[kind], body);
    if (sitterMail) mail_(sitterMail, '【予約依頼】' + req.date + ' ' + a['開始時刻'] + '〜 ご指名です', body);
  } finally {
    lock.releaseLock();
  }
}

// ----- 日報フォームが送信されたとき -----

function onReportSubmit(e) {
  const a = answers_(e);
  const book = findBooking_(a['予約番号']);
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_REPORT);
  sh.appendRow([now_(), a['予約番号'], a['シッター'], a['お子さまの様子'], a['写真のURL'] || '', '', '', '確認待ち', book ? book.mail : '']);
  const row = sh.getLastRow();
  sh.getRange(row, 6).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['承認', '差し戻し'], true).build());
  if (!book) sh.getRange(row, 8).setValue('確認待ち（予約番号が見つかりません）');
  mail_(settings_()['運営のメール'], '【日報】' + a['予約番号'] + ' ' + a['シッター'], '日報が届きました。「日報」シートで承認または差し戻しを選んでください。\n\n' + a['お子さまの様子']);
}

// 「日報」シートで判断が選ばれたとき（インストール型のトリガー）
function onReportEdit(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== SHEET_REPORT || e.range.getColumn() !== 6 || e.range.getRow() < 2) return;
  const row = e.range.getRow();
  const r = sh.getRange(row, 1, 1, REPORT_COLUMNS.length).getValues()[0];
  const choice = r[5];
  if (String(r[7]).indexOf('送信済み') >= 0) return;   // 2回送らない
  if (choice === '承認') {
    if (!r[8]) { sh.getRange(row, 8).setValue('保護者のメールがわからないため止めました'); return; }
    const body = ['本日はご利用ありがとうございました。', '担当：' + r[2], '', r[3], r[4] ? '\n写真：' + r[4] : '', '', 'ぽかぽかシッター（架空）'].join('\n');
    mail_(r[8], '【本日の様子】' + r[1], body);
    sh.getRange(row, 8).setValue('保護者へ送信済み ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'M/d HH:mm'));
  } else if (choice === '差し戻し') {
    if (!r[6]) { sh.getRange(row, 8).setValue('差し戻しの理由を書いてから、もう一度選んでください'); sh.getRange(row, 6).clearContent(); return; }
    const to = sitterMail_(r[2]);
    mail_(to, '【日報の修正のお願い】' + r[1], '日報の修正をお願いします。\n\n理由：' + r[6] + '\n\n同じ日報フォームから送り直してください。');
    sh.getRange(row, 8).setValue('シッターへ差し戻し送信済み ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'M/d HH:mm'));
  }
}

function answers_(e) {
  const a = {};
  e.response.getItemResponses().forEach(r => { a[r.getItem().getTitle()] = String(r.getResponse()); });
  return a;
}

function findBooking_(id) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_BOOK);
  if (sh.getLastRow() < 2) return null;
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, BOOK_COLUMNS.length).getValues();
  const r = rows.find(x => x[0] === id);
  return r ? { mail: r[8], parent: r[7] } : null;
}

function sitterMail_(name) {
  const s = settings_();
  return s['シッターのメール：' + name] || '';
}

function sendOn_() {
  return settings_()['メールを送る'] === 'はい';
}

// メールは設定が「はい」のときだけ送る。どちらでも記録は残す
function mail_(to, subject, body) {
  const on = sendOn_() && to;
  if (on) MailApp.sendEmail(to, subject, body);
  SpreadsheetApp.getActive().getSheetByName(SHEET_LOG).appendRow([now_(), on ? '送信' : '送っていない（試し）', to || '（宛先なし）', subject, body.slice(0, 300)]);
}

// ===== 見本をつくる・消す =====

const SAMPLE_SITTERS = ['佐藤', '田中'];

function setupSample() {
  const ss = SpreadsheetApp.getActive();
  const me = Session.getActiveUser().getEmail();

  // シート
  const mk = (name, cols) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clear();
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e8f0e8');
    sh.setFrozenRows(1);
    return sh;
  };
  const st = mk(SHEET_SETTING, ['項目', '値']);
  st.getRange(2, 1, 5, 2).setValues([
    ['メールを送る', 'いいえ'],
    ['運営のメール', me],
    ['シッターのメール：佐藤', me],
    ['シッターのメール：田中', me],
    ['メモ', '見本では、運営もシッターも保護者も自分のアドレスにしています。']
  ]);
  st.setColumnWidth(1, 220).setColumnWidth(2, 420);
  mk(SHEET_BOOK, BOOK_COLUMNS);
  mk(SHEET_REPORT, REPORT_COLUMNS);
  mk(SHEET_LOG, ['日時', '送ったか', '宛先', '件名', '本文（はじめの300字）']);
  const blank = ss.getSheetByName('シート1');
  if (blank && blank.getLastRow() === 0) ss.deleteSheet(blank);

  // カレンダー（なければ作る）と、来週ぶんの「受付可」
  const ca = calByName_(CAL_AVAIL) || CalendarApp.createCalendar(CAL_AVAIL, { color: CalendarApp.Color.GREEN });
  calByName_(CAL_LEDGER) || CalendarApp.createCalendar(CAL_LEDGER, { color: CalendarApp.Color.ORANGE });
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  // やり直したときに二重にならないよう、先の「受付可」をいったん消す
  ca.getEvents(base, new Date(base.getTime() + 9 * 86400000)).forEach(ev => ev.deleteEvent());
  for (let i = 1; i <= 7; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    const w = d.getDay();
    if (w === 0) continue;
    const add = (who, a, b) => ca.createEvent('受付可 ' + who, new Date(d.getTime() + toMin(a) * 60000), new Date(d.getTime() + toMin(b) * 60000));
    add('佐藤', '09:00', w === 6 ? '13:00' : '17:00');
    if (w !== 3) add('田中', '13:00', '20:00');
  }

  // 前に作った見本のフォームがあればごみ箱へ（やり直したとき用）
  ['【見本】ぽかぽかシッター 予約依頼フォーム', '【見本】ぽかぽかシッター 日報フォーム'].forEach(n => {
    const it = DriveApp.getFilesByName(n);
    while (it.hasNext()) it.next().setTrashed(true);
  });

  // 予約フォーム
  const bf = FormApp.create('【見本】ぽかぽかシッター 予約依頼フォーム');
  bf.setDescription('架空のシッター会社の見本です。空き状況ページから開くと、日付・時間・シッターが入った状態になります。').setCollectEmail(false);
  const bItems = {
    parent: bf.addTextItem().setTitle('保護者のお名前').setRequired(true),
    mail: bf.addTextItem().setTitle('メールアドレス').setRequired(true),
    child: bf.addTextItem().setTitle('お子さまのお名前・年齢').setRequired(true),
    date: bf.addDateItem().setTitle('ご希望の日').setRequired(true),
    start: bf.addTextItem().setTitle('開始時刻').setHelpText('例）10:00').setRequired(true),
    end: bf.addTextItem().setTitle('終了時刻').setHelpText('例）13:00').setRequired(true),
    sitter: bf.addListItem().setTitle('ご指名のシッター').setChoiceValues(SAMPLE_SITTERS).setRequired(true),
    memo: bf.addParagraphTextItem().setTitle('住所・ご要望')
  };
  // 事前入力のための entry 番号
  // 保護者の情報も事前入力できるようにする（スマホに保存した情報を次回から自動で入れるため）
  const bIdsEntry = entryIds_(bf, bItems, ['date', 'start', 'end', 'sitter', 'parent', 'mail', 'child', 'memo']);

  // 日報フォーム
  const rf = FormApp.create('【見本】ぽかぽかシッター 日報フォーム');
  rf.setDescription('シッター用の日報です（架空の見本）。予定の説明にあるリンクから開くと、予約番号とシッターが入った状態になります。');
  const rItems = {
    id: rf.addTextItem().setTitle('予約番号').setRequired(true),
    sitter: rf.addListItem().setTitle('シッター').setChoiceValues(SAMPLE_SITTERS).setRequired(true),
    note: rf.addParagraphTextItem().setTitle('お子さまの様子').setRequired(true),
    photo: rf.addTextItem().setTitle('写真のURL').setHelpText('Googleドライブに置いた写真の共有リンク（任意）')
  };
  const rIdsEntry = entryIds_(rf, rItems, ['id', 'sitter']);

  setSetting_('予約フォームURL', bf.getPublishedUrl());
  setSetting_('予約フォームの項目ID', JSON.stringify(bIdsEntry));
  setSetting_('日報フォームURL', rf.getPublishedUrl());
  setSetting_('日報フォームの項目ID', JSON.stringify(rIdsEntry));
  setSetting_('予約フォームの編集URL', bf.getEditUrl());
  setSetting_('日報フォームの編集URL', rf.getEditUrl());

  // トリガー（同じものを二重に作らない）
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['onBookingSubmit', 'onReportSubmit', 'onReportEdit'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onBookingSubmit').forForm(bf).onFormSubmit().create();
  ScriptApp.newTrigger('onReportSubmit').forForm(rf).onFormSubmit().create();
  ScriptApp.newTrigger('onReportEdit').forSpreadsheet(ss).onEdit().create();
  Logger.log('見本をつくりました。予約フォーム：' + bf.getPublishedUrl());
}

// 事前入力URLから entry 番号を取り出す（項目IDと entry 番号はちがうことがあるため）
function entryIds_(form, items, keys) {
  const resp = form.createResponse();
  const sample = { date: new Date(2030, 0, 2), start: '10:00', end: '13:00', sitter: SAMPLE_SITTERS[0], id: 'X', note: 'X',
    parent: 'P_TEST', mail: 'M_TEST', child: 'C_TEST', memo: 'MEMO_TEST' };
  keys.forEach(k => {
    // addDateItem などで作った項目は、もう型つきなのでそのまま回答を作れる
    resp.withItemResponse(items[k].createResponse(sample[k]));
  });
  const url = resp.toPrefilledUrl();
  // entry.N=値 を1つずつ読み、入れた値と照らし合わせる
  const want = { date: '2030-01-02', start: '10:00', end: '13:00', sitter: SAMPLE_SITTERS[0], id: 'X',
    parent: 'P_TEST', mail: 'M_TEST', child: 'C_TEST', memo: 'MEMO_TEST' };
  const out = {};
  url.split('?')[1].split('&').forEach(pair => {
    const m = pair.match(/^entry\.(\d+)=(.*)$/);
    if (!m) return;
    const v = decodeURIComponent(m[2].replace(/\+/g, ' '));
    // 日付は時差で1日ずれて入ることがあるので、yyyy-mm-dd の形なら日付とみなす
    keys.forEach(k => { if (!out[k] && (v === want[k] || (k === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)))) out[k] = m[1]; });
  });
  return out;
}

function showUrls() {
  const url = ScriptApp.getService().getUrl();
  const s = settings_();
  SpreadsheetApp.getUi().alert('空き状況ページ：' + (url || '（先にデプロイしてください）') + '\n\n予約フォーム：' + s['予約フォームURL'] + '\n日報フォーム：' + s['日報フォームURL']);
}

function deleteSample() {
  [CAL_AVAIL, CAL_LEDGER].forEach(n => CalendarApp.getCalendarsByName(n).forEach(c => c.deleteCalendar()));
  const s = settings_();
  ['予約フォームの編集URL', '日報フォームの編集URL'].forEach(k => {
    if (s[k]) { try { DriveApp.getFileById(FormApp.openByUrl(s[k]).getId()).setTrashed(true); } catch (err) { Logger.log(err); } }
  });
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
}

if (typeof module !== 'undefined') module.exports = { toMin, fmt, parseAvailTitle, sitterFromLedgerTitle, subtract, freeBlocks, judge, ledgerTitle, bookingId, prefillUrl, roundUp, roundDown, startOptions, endOptions };
