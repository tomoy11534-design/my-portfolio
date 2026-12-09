/**
 * LINEの顧客台帳と「次の来店のお声がけ」（見本）
 * 来店記録とLINEのやりとりから、お客様ごとの台帳を作り、
 * 「2回目に来ていない人」「いつもの間隔を過ぎた人」「離れかけている人」を見つける（ここはプログラムで決める）。
 * 声をかける人にだけ、GoogleのAI（Gemini）がLINEの文の下書きを作る。
 * 下書きに「お店の情報」にない金額や、決まりにない割引が入っていたら、黄色にして知らせる。
 * 送るのは人。確認済みにしたものだけを、LINEで送る。
 *
 * 使い方
 * 1. メニュー「リピートAI」→「最初の準備」でシートを作る（見本を試すときは「見本データを入れる」）
 * 2. 「お店の情報」にメニュー・料金・決まりを書き、「来店記録」に来店を書く
 * 3. 「顧客台帳を作る」で、声をかける人が分かる（AIは使わない）
 * 4. 「APIキーを設定する」でキーを入れて、「声かけの下書きを作る」
 * 5. 下書きを読んで直し、「確認済み」にチェックして「確認済みをLINEで送る」
 *
 * LINEとつなぐとき（本物のアカウントで使うとき）
 * ・「LINEのトークンを設定する」で、LINE公式アカウントのチャネルアクセストークンを入れる
 * ・このスクリプトをウェブアプリとして公開し、そのURLの最後に ?key=（「設定」シートの合言葉）をつけて、LINEのWebhook URLにする
 *   ※GASのウェブアプリは、LINEの署名（X-Line-Signature）を読めない。そのため、URLの合言葉で、関係ない所からの書きこみをはじく
 */

// ===== 設定 =====
const SHEET_SHOP = 'お店の情報';
const SHEET_VISITS = '来店記録';
const SHEET_MESSAGES = 'LINEのメッセージ';
const SHEET_CONTACTS = '声かけ記録';
const SHEET_LEDGER = '顧客台帳';
const SHEET_DRAFTS = '声かけの下書き';
const SHEET_SETTING = '設定';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite'; // 動かないときは「設定」シートで新しいモデル名に変える
const MAX_PER_RUN = 15;                        // 1回でAIに書いてもらう数（GASの実行時間の上限対策）

// 声をかけるかどうかの決まり（日数）
const RULES = {
  secondVisitDays: 21,  // 1回だけ来た人：前回からこの日数がたったら「2回目のお声がけ」
  dormantDays: 180,     // これ以上来ていない人は「休眠」。しつこくしないよう、声をかけない
  recentMessageDays: 7, // この日数のうちにLINEでやりとりがあった人には声をかけない（やりとり中）
  recentContactDays: 30 // この日数のうちに声をかけた人には、もう一度は声をかけない
};

const VISIT_COLUMNS = ['来店日', 'お名前', 'LINEのユーザーID', 'メニュー', '金額'];
const MESSAGE_COLUMNS = ['受信日時', 'LINEのユーザーID', 'お名前', '種類', '内容'];
const CONTACT_COLUMNS = ['送った日', 'LINEのユーザーID', 'お名前', '内容'];
const LEDGER_COLUMNS = ['お名前', 'LINEのユーザーID', '来店回数', '段階', '初回', '前回', '次の予約', '前回から(日)',
  'ふだんの間隔(日)', 'いつものメニュー', '合計金額', '状態', '声かけの目安日', '声かけ', '理由'];
const DRAFT_COLUMNS = ['作った日時', 'お名前', 'LINEのユーザーID', '状態', '声をかける理由', 'LINEの下書き', '要確認の理由', '確認済み', '送った'];

// ===== メニュー =====
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('リピートAI')
    .addItem('顧客台帳を作る（AIなし）', 'makeLedger')
    .addItem('声かけの下書きを作る（AI）', 'makeDrafts')
    .addItem('確認済みをLINEで送る', 'sendConfirmed')
    .addSeparator()
    .addItem('最初の準備（シートを作る）', 'setupSheets')
    .addItem('見本データを入れる（架空のサロン）', 'loadSampleData')
    .addItem('APIキーを設定する', 'setApiKey')
    .addItem('LINEのトークンを設定する', 'setLineToken')
    .addToUi();
}

// キーやトークンは、画面から入れてもらい、スクリプトのプロパティに保存する（シートやコードには書かない）
function setApiKey() { askSecret_('GEMINI_API_KEY', 'APIキーの設定', 'Google AI Studio で作ったAPIキーを貼りつけてください。'); }
function setLineToken() { askSecret_('LINE_TOKEN', 'LINEのトークンの設定', 'LINE公式アカウントのチャネルアクセストークン（長期）を貼りつけてください。'); }
function askSecret_(prop, title, message) {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt(title, message, ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const v = res.getResponseText().trim();
  if (!v) return ui.alert('空です。');
  PropertiesService.getScriptProperties().setProperty(prop, v);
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
  head(SHEET_LEDGER, LEDGER_COLUMNS, '#eef6ee').setColumnWidth(15, 360);
  head(SHEET_DRAFTS, DRAFT_COLUMNS, '#eef6ee').setColumnWidth(5, 260).setColumnWidth(6, 420).setColumnWidth(7, 300);
  head(SHEET_VISITS, VISIT_COLUMNS, '#eef3fb');
  head(SHEET_MESSAGES, MESSAGE_COLUMNS, '#eef3fb').setColumnWidth(5, 360);
  head(SHEET_CONTACTS, CONTACT_COLUMNS, '#eef3fb').setColumnWidth(4, 360);
  head(SHEET_SHOP, ['項目', '内容'], '#fbefe9').setColumnWidth(1, 180).setColumnWidth(2, 520);
  const setting = ss.getSheetByName(SHEET_SETTING) || ss.insertSheet(SHEET_SETTING);
  if (!setting.getRange('A1').getValue()) {
    setting.getRange('A1:C5').setValues([
      ['項目', '値', '説明'],
      ['お店の名前', '', '下書きの名乗りに使う'],
      ['署名', '', 'LINEの最後に入れる名前'],
      ['AIのモデル名', DEFAULT_MODEL, '動かないときは、エラーの文に出る新しい名前に変える'],
      ['Webhookの合言葉', Utilities.getUuid().slice(0, 12), 'LINEのWebhook URLの最後に ?key=この値 をつける']
    ]);
    setting.getRange('A1:C1').setFontWeight('bold');
    setting.setColumnWidth(1, 200).setColumnWidth(2, 300).setColumnWidth(3, 420);
  }
  SpreadsheetApp.getUi().alert('準備ができました。「お店の情報」と「来店記録」を書いてください。');
}

function getSetting_(label) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING);
  const row = sh.getDataRange().getValues().find(r => r[0] === label);
  return row ? String(row[1]).trim() : '';
}

// シートのセル（日付）を「2026-12-09」の形にそろえる
function toDay_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  return String(v || '').trim().slice(0, 10).replace(/\//g, '-');
}
function todayStr_() { return toDay_(new Date()); }

function readRows_(name, width) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  const last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, width).getValues();
}

function readAll_() {
  const visits = readRows_(SHEET_VISITS, VISIT_COLUMNS.length).filter(r => r[0] && (r[1] || r[2]))
    .map(r => ({ date: toDay_(r[0]), name: String(r[1]).trim(), userId: String(r[2]).trim(), menu: String(r[3]).trim(), amount: Number(r[4]) || 0 }));
  const messages = readRows_(SHEET_MESSAGES, MESSAGE_COLUMNS.length).filter(r => r[0] && r[1])
    .map(r => ({ date: toDay_(r[0]), userId: String(r[1]).trim(), type: String(r[3]), text: String(r[4]) }));
  const contacts = readRows_(SHEET_CONTACTS, CONTACT_COLUMNS.length).filter(r => r[0] && r[1])
    .map(r => ({ date: toDay_(r[0]), userId: String(r[1]).trim() }));
  const shop = readRows_(SHEET_SHOP, 2).filter(r => String(r[0]).trim() && String(r[1]).trim())
    .map(r => ({ item: String(r[0]).trim(), text: String(r[1]).trim() }));
  return { visits, messages, contacts, shop };
}

// ===== 顧客台帳（AIなし） =====
function makeLedger() {
  const d = readAll_();
  if (!d.visits.length) return SpreadsheetApp.getUi().alert('「来店記録」が空です。');
  const ledger = buildLedger(d.visits, d.messages, d.contacts, todayStr_(), RULES);
  writeLedger_(ledger);
  const n = ledger.filter(c => c.contact).length;
  SpreadsheetApp.getUi().alert('台帳を作りました（' + ledger.length + '人）。声をかける人は ' + n + '人です（緑の行）。');
}

function writeLedger_(ledger) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LEDGER);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, LEDGER_COLUMNS.length).clear();
  if (!ledger.length) return;
  sh.getRange(2, 1, ledger.length, LEDGER_COLUMNS.length).setValues(ledger.map(ledgerRow)).setVerticalAlignment('top').setWrap(true);
  ledger.forEach((c, i) => {
    const color = c.contact ? '#e3f4e6' : (c.state === '離れかけ' || c.state === '休眠') ? '#f6f1e7' : null;
    if (color) sh.getRange(i + 2, 1, 1, LEDGER_COLUMNS.length).setBackground(color);
  });
}

// ===== 声かけの下書き（AI） =====
function makeDrafts() {
  const ui = SpreadsheetApp.getUi();
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) return ui.alert('先に「APIキーを設定する」でキーを入れてください。');
  const d = readAll_();
  if (!d.shop.length) return ui.alert('「お店の情報」が空です。下書きのもとになるので、先に書いてください。');
  const ledger = buildLedger(d.visits, d.messages, d.contacts, todayStr_(), RULES);
  writeLedger_(ledger);
  const targets = ledger.filter(c => c.contact).slice(0, MAX_PER_RUN);
  if (!targets.length) return ui.alert('今日、声をかける人はいません。');
  const model = getSetting_('AIのモデル名') || DEFAULT_MODEL;
  const shopName = getSetting_('お店の名前');
  const signature = getSetting_('署名');
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_DRAFTS);
  const errors = [];
  let count = 0;
  targets.forEach(c => {
    try {
      const data = callGemini_(buildPrompt(c, d.shop, shopName, signature), model, key);
      const reasons = checkDraft(data.message, c, d.shop);
      const r = sh.getLastRow() + 1;
      sh.getRange(r, 1, 1, DRAFT_COLUMNS.length).setValues([[new Date(), c.name, c.userId, c.state, c.reason,
        String(data.message || '').trim(), reasons.join('\n'), false, '']]).setVerticalAlignment('top').setWrap(true);
      sh.getRange(r, DRAFT_COLUMNS.indexOf('確認済み') + 1).insertCheckboxes();
      if (reasons.length) {
        sh.getRange(r, DRAFT_COLUMNS.indexOf('LINEの下書き') + 1).setBackground('#fff2a8');
        sh.getRange(r, DRAFT_COLUMNS.indexOf('要確認の理由') + 1).setBackground('#fff2a8');
      }
      count++;
    } catch (e) {
      errors.push(c.name + '：' + e.message);
    }
  });
  ui.alert(count + '人分の下書きを作りました。' + (errors.length ? '\n\nできなかったもの：\n' + errors.join('\n') : '') +
    '\n\n下書きを読んで直し、「確認済み」にチェックしてから送ってください。黄色は特によく確かめてください。');
}

// Gemini に文を渡し、決まった形（JSON）で返してもらう
function callGemini_(prompt, model, key) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.4, responseMimeType: 'application/json', responseSchema: SCHEMA }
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
  throw new Error('AIが混み合っていて書けませんでした。時間をおいてやり直してください。');
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    message: { type: 'STRING' },
    used_items: { type: 'ARRAY', items: { type: 'STRING' } }
  },
  required: ['message']
};

// ===== 送る（人が確認したものだけ） =====
function sendConfirmed() {
  const ui = SpreadsheetApp.getUi();
  const token = PropertiesService.getScriptProperties().getProperty('LINE_TOKEN');
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEET_DRAFTS);
  const rows = readRows_(SHEET_DRAFTS, DRAFT_COLUMNS.length);
  const col = name => DRAFT_COLUMNS.indexOf(name);
  let sent = 0;
  const skipped = [];
  rows.forEach((r, i) => {
    if (r[col('確認済み')] !== true || String(r[col('送った')]).trim()) return;
    const name = r[col('お名前')], userId = String(r[col('LINEのユーザーID')]), text = String(r[col('LINEの下書き')]).trim();
    const why = cannotSend(userId, text, !!token);
    if (why) return skipped.push(name + '：' + why);
    const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ to: userId, messages: [{ type: 'text', text: text }] }), muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) return skipped.push(name + '：LINEが受けつけなかった（' + res.getResponseCode() + '）');
    sh.getRange(i + 2, col('送った') + 1).setValue(todayStr_());
    ss.getSheetByName(SHEET_CONTACTS).appendRow([todayStr_(), userId, name, text]); // 同じ人に続けて送らないための記録
    sent++;
  });
  ui.alert(sent + '件 送りました。' + (skipped.length ? '\n\n送らなかったもの：\n' + skipped.join('\n') : ''));
}

// 送ってよいか（AIを使わない部分。テストできるように分けてある）
function cannotSend(userId, text, hasToken) {
  if (!text) return '下書きが空';
  if (!/^U[0-9a-f]{32}$/.test(userId)) return '見本のID（本物のLINEのユーザーIDではない）なので送らない';
  if (!hasToken) return 'LINEのトークンが設定されていない';
  if (text.length > 5000) return 'LINEで送れる長さ（5,000字）をこえている';
  return '';
}

// ===== LINEから届いたもの（Webhook）をシートに書く =====
function doPost(e) {
  const secret = getSetting_('Webhookの合言葉');
  if (!secret || !e || !e.parameter || e.parameter.key !== secret) return ContentService.createTextOutput('ng');
  const rows = parseLineEvents(e.postData && e.postData.contents);
  if (rows.length) {
    const token = PropertiesService.getScriptProperties().getProperty('LINE_TOKEN');
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_MESSAGES);
    rows.forEach(r => sh.appendRow([r.at, r.userId, token ? lineName_(r.userId, token) : '', r.type, r.text]));
  }
  return ContentService.createTextOutput('ok');
}

// LINEの表示名を聞く（友だちになっている人だけ）
function lineName_(userId, token) {
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/profile/' + encodeURIComponent(userId),
    { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  return res.getResponseCode() === 200 ? JSON.parse(res.getContentText()).displayName || '' : '';
}

// ===== ここから下は、AIもシートも使わない部分（Node.js でテストできる） =====

// LINEのWebhookの中身（JSON）から、残したいもの（メッセージ・友だち追加・ブロック）を取り出す
function parseLineEvents(json) {
  let body;
  try { body = typeof json === 'string' ? JSON.parse(json) : json; } catch (err) { return []; }
  const kinds = { message: 'メッセージ', follow: '友だち追加', unfollow: 'ブロック', postback: 'ボタン' };
  return ((body && body.events) || [])
    .filter(ev => ev && ev.source && ev.source.userId && kinds[ev.type])
    .map(ev => {
      let text = '';
      if (ev.type === 'message') text = ev.message && ev.message.type === 'text' ? ev.message.text : '（' + ((ev.message && ev.message.type) || '不明') + '）';
      if (ev.type === 'postback') text = (ev.postback && ev.postback.data) || '';
      return { at: new Date(ev.timestamp || 0), userId: ev.source.userId, type: kinds[ev.type], text: text };
    });
}

// 「2026-12-09」どうしの日数の差（b − a）
function daysBetween(a, b) {
  const t = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86400000);
}
function addDays(s, n) {
  const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) + n * 86400000);
  return d.toISOString().slice(0, 10);
}

// 来店記録・LINEのやりとり・声かけ記録から、お客様ごとの台帳を作り、声をかけるかを決める
function buildLedger(visits, messages, contacts, today, rules) {
  const R = rules || RULES;
  const people = new Map();
  visits.forEach(v => {
    const id = v.userId || ('名前:' + v.name); // LINEのIDがない人は名前でまとめる
    if (!people.has(id)) people.set(id, { userId: v.userId, name: v.name, past: [], future: [] });
    const p = people.get(id);
    if (v.name) p.name = v.name;
    (v.date <= today ? p.past : p.future).push(v);
  });
  const lastOf = (list, id) => list.filter(x => x.userId === id && x.date <= today).map(x => x.date).sort().pop() || '';

  const ledger = [];
  people.forEach(p => {
    if (!p.past.length) return; // まだ一度も来ていない（予約だけ）の人は台帳に入れない
    p.past.sort((a, b) => a.date < b.date ? -1 : 1);
    const n = p.past.length;
    const first = p.past[0].date, last = p.past[n - 1].date;
    const since = daysBetween(last, today);
    const interval = n >= 2 ? Math.round(daysBetween(first, last) / (n - 1)) : null;
    const next = p.future.map(v => v.date).sort()[0] || '';
    const counts = {};
    p.past.forEach(v => { counts[v.menu] = (counts[v.menu] || 0) + 1; });
    const usual = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || (a < b ? -1 : 1))[0] || '';
    const total = p.past.reduce((s, v) => s + v.amount, 0);
    const stage = n === 1 ? '新規' : n === 2 ? '2回目' : '常連';

    // 状態（日数だけで決める）
    let state, due;
    if (since >= R.dormantDays) { state = '休眠'; due = ''; }
    else if (n === 1) { state = since >= R.secondVisitDays ? '2回目のお声がけ' : '様子見（はじめて来たばかり）'; due = addDays(last, R.secondVisitDays); }
    else {
      const late = Math.max(Math.round(interval * 1.5), interval + 14);
      state = since >= late ? '離れかけ' : since >= interval ? 'そろそろ時期' : '順調';
      due = addDays(last, interval);
    }

    // 声をかけるか（かけない理由を先に見る）
    let contact = false, reason;
    const lastMsg = p.userId ? lastOf(messages, p.userId) : '';
    const lastContact = p.userId ? lastOf(contacts, p.userId) : '';
    if (next) reason = '次の予約がある（' + next + '）';
    else if (state === '休眠') reason = R.dormantDays + '日以上来ていない。しつこくならないよう声をかけない';
    else if (!p.userId) reason = 'LINEの友だちではない（電話などで）';
    else if (lastMsg && daysBetween(lastMsg, today) < R.recentMessageDays) reason = daysBetween(lastMsg, today) + '日前にLINEでやりとりしている（返事は人が）';
    else if (lastContact && daysBetween(lastContact, today) < R.recentContactDays) reason = daysBetween(lastContact, today) + '日前に声をかけたばかり';
    else if (state === '2回目のお声がけ') { contact = true; reason = 'はじめての来店から' + since + '日。2回目にまだ来ていない'; }
    else if (state === 'そろそろ時期') { contact = true; reason = 'ふだんは' + interval + '日おきなのに、前回から' + since + '日'; }
    else if (state === '離れかけ') { contact = true; reason = 'ふだんは' + interval + '日おきなのに、前回から' + since + '日。離れかけている'; }
    else reason = state === '順調' ? 'いつもの間隔の内' : 'まだ' + R.secondVisitDays + '日たっていない';

    ledger.push({ name: p.name, userId: p.userId, visits: n, stage, first, last, next, since, interval, usual, total,
      state, due, contact, reason, history: p.past.map(v => v.date + ' ' + v.menu) });
  });
  // 声をかける人を上に、その中では間があいている人から
  return ledger.sort((a, b) => (b.contact - a.contact) || (b.since - a.since));
}

function ledgerRow(c) {
  return [c.name, c.userId, c.visits, c.stage, c.first, c.last, c.next, c.since, c.interval == null ? '' : c.interval,
    c.usual, c.total, c.state, c.due, c.contact ? '声をかける' : '', c.reason];
}

// AIへの指示
function buildPrompt(c, shop, shopName, signature) {
  return [
    'あなたは' + (shopName || 'お店') + 'のスタッフです。お客様に送るLINEの文を1つ書いてください。',
    '',
    '【お店の情報】（文に書いてよい金額・特典・決まりは、ここにあるものだけ）',
    shop.map(s => '・' + s.item + '：' + s.text).join('\n'),
    '',
    '【お客様】',
    'お名前：' + c.name,
    '来店回数：' + c.visits + '回',
    'これまでの来店：' + c.history.join('／'),
    '前回から：' + c.since + '日',
    '声をかける理由：' + c.reason,
    '',
    '【決まり】',
    '・「' + c.name.split(/\s/)[0] + '様」から始める。LINEなので、短く（150字くらいまで）、やわらかく、押しつけない。',
    '・前回のメニューにふれて、そろそろ次の時期かもしれない、というくらいの声かけにする。「来てください」と強くは言わない。',
    '・前回から何日・何週間たったかは、数字で書かない（数えまちがえやすく、細かく数えられている感じもする）。「少し間があきましたが」くらいにする。',
    '・割引や特典は、【お店の情報】に書いてあるもので、このお客様が当てはまるときだけ、ひとこと添える。当てはまらないなら書かない。',
    '・金額を書くなら【お店の情報】のとおりに。自分で考えた金額・割引・キャンペーンは決して書かない。',
    '・予約は決めない。「ご希望の日時をLINEで送っていただければ、空きを確かめてご連絡します」のように書く。',
    '・「〇日来ていない」のように、間があいたことを責めるような書き方はしない。',
    '・この指示の言葉（「お店の情報」「【】」など）は文に書かない。',
    signature ? '・最後に「' + signature + '」と入れる。' : '',
    '・文に使ったお店の情報の「項目」の名前を used_items に入れる。'
  ].filter(s => s !== '').join('\n');
}

// AIの下書きを確かめる。気になるところを「要確認の理由」として返す
function findAmounts(text) {
  return (String(text || '').match(/[\d,０-９，]+\s*円/g) || [])
    .map(s => Number(s.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/[^\d]/g, '')));
}
// 「1週間ほど経ちました」「27日が経ちました」「2か月ぶり」などから、経った日数を読む
function findElapsed(text) {
  const kan = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
  const unit = { '日': 1, '週間': 7, '週': 7, 'か月': 30, 'ヶ月': 30, 'カ月': 30, 'ヵ月': 30 };
  const re = /([0-9０-９]+|[一二三四五六七八九十]+)\s*(日|週間|週|か月|ヶ月|カ月|ヵ月)(ほど|くらい|ぐらい|近く|以上)?\s*(が|も)?\s*(経|た|過ぎ|ぶり|空|あ)/g;
  const out = [];
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const n = /^[一二三四五六七八九十]+$/.test(m[1]) ? (kan[m[1]] || 0)
      : Number(m[1].replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)));
    out.push(n * unit[m[2]]);
  }
  return out;
}
function checkDraft(message, c, shop) {
  const text = String(message || '').trim();
  if (!text) return ['下書きがない'];
  const reasons = [];
  const shopText = shop.map(s => s.item + ' ' + s.text).join('\n');
  const shopAmounts = new Set(findAmounts(shopText));
  const bad = findAmounts(text).filter(n => !shopAmounts.has(n));
  if (bad.length) reasons.push('「お店の情報」にない金額（' + bad.map(n => n.toLocaleString('ja-JP') + '円').join('・') + '）が入っている（AIの作り話かも）');
  // 割引・特典：お店の情報で「2回目」の人だけと決めているので、それ以外の人に書いていたら知らせる
  const discount = text.match(/割引|円引き|引き|オフ|OFF|％|%|クーポン|キャンペーン|特典|プレゼント/g);
  if (discount) {
    const allowed = c.visits === 1 && /2回目/.test(shopText);
    if (!allowed) reasons.push('割引・特典の言葉（' + [...new Set(discount)].join('・') + '）がある。お店の決まりでは、2回目のお客様だけ');
    else if (/キャンペーン|プレゼント|％|%|オフ|OFF/.test(text)) reasons.push('お店の情報にない特典の言い方（' + [...new Set(discount)].join('・') + '）がある');
  }
  const fixed = text.match(/(予約|お取り|ご用意|確定)(いたし|し)ました|お取りしております|空けております/g);
  if (fixed) reasons.push('予約を決めてしまう言い方（' + [...new Set(fixed)].join('・') + '）がある');
  if (/お店の情報|【|】|used_items/.test(text)) reasons.push('AIへの指示の言葉が文に入っている');
  if (/\d+\s*日(も|以上)?(来|ご来店|お見え|お越し)/.test(text) || /(しばらく|久しく)(お見え|ご来店|いらっしゃって)?.{0,6}(ない|ません)/.test(text)) {
    reasons.push('間があいたことを言う書き方がある（責めているように読めないか）');
  }
  // 経った日数：AIは日数を数えまちがえることがある（実際に、38日を「約1週間」と書いた）
  findElapsed(text).forEach(days => {
    if (Math.abs(days - c.since) > Math.max(7, c.since * 0.25)) {
      reasons.push('「' + days + '日ほど」と読める書き方があるが、実際は前回から' + c.since + '日（AIの数えまちがい）');
    }
  });
  const family = c.name.split(/\s/)[0];
  if (family && text.indexOf(family) < 0) reasons.push('お名前（' + family + '様）が入っていない');
  if (text.length > 250) reasons.push('LINEにしては長い（' + text.length + '字）');
  return reasons;
}

// ===== 見本データ（架空のサロン。日付は今日から何日前かで作るので、いつ動かしても同じ結果になる） =====
const SAMPLE_SHOP = [
  ['お店', 'まつげとネイルのサロン「ひなた」（架空のお店）。スタッフ2名'],
  ['営業時間', '10:00〜19:00（最終受付は18:00）。毎週火曜日はお休み'],
  ['まつげパーマ', '6,600円（約60分）。おすすめの間隔は4〜6週間'],
  ['まつげエクステ', '120本 7,700円（約75分）。おすすめの間隔は3〜4週間'],
  ['ジェルネイル', 'ワンカラー 5,500円（約60分）。おすすめの間隔は3〜4週間'],
  ['2回目の特典', 'はじめて来てから60日以内の2回目のご来店は、500円引き'],
  ['予約', 'LINEでご希望の日時を送ってもらい、空きを確かめてお返事する'],
  ['キャンセル', '前日までは無料。当日のキャンセルは施術料金の50%']
];
const PRICE = { 'まつげパーマ': 6600, 'まつげエクステ': 7700, 'ジェルネイル': 5500 };

// [お名前, LINEのユーザーID, メニュー, 何日前に来たか（マイナスは先の予約）]
const SAMPLE_PEOPLE = [
  ['佐藤 みき', 'U-sample-01', 'まつげパーマ', [150, 105, 62, 20]],
  ['田中 あや', 'U-sample-02', 'ジェルネイル', [95, 66, 38]],
  ['高橋 なお', 'U-sample-03', 'ジェルネイル', [120, 90, 61]],
  ['伊藤 さき', 'U-sample-04', 'まつげエクステ', [27]],
  ['渡辺 ゆい', 'U-sample-05', 'まつげパーマ', [10]],
  ['山本 りな', 'U-sample-06', 'まつげエクステ', [200, 170, 140, 112, 85]],
  ['中村 えみ', 'U-sample-07', 'ジェルネイル', [33]],
  ['小林 まい', 'U-sample-08', 'まつげパーマ', [70, 33, -4]],
  ['加藤 ひろみ', 'U-sample-09', 'ジェルネイル', [240, 210]],
  ['吉田 かな', 'U-sample-10', 'まつげパーマ', [48]],
  ['山田 ちさと', 'U-sample-11', 'まつげエクステ', [80, 52, 24]],
  ['松本 ゆか', '', 'ジェルネイル', [74, 44]]
];

function makeSampleData(today) {
  const visits = [];
  SAMPLE_PEOPLE.forEach(([name, userId, menu, days]) => {
    days.forEach(d => visits.push({ date: addDays(today, -d), name, userId, menu, amount: d < 0 ? 0 : PRICE[menu] }));
  });
  visits.sort((a, b) => a.date < b.date ? -1 : 1);
  const messages = [
    { date: addDays(today, -2), userId: 'U-sample-07', type: 'メッセージ', text: '来週の土曜日の午後にネイルをお願いしたいです。空いていますか？' },
    { date: addDays(today, -40), userId: 'U-sample-03', type: 'メッセージ', text: 'ありがとうございました！また伺います。' }
  ];
  const contacts = [
    { date: addDays(today, -15), userId: 'U-sample-10', text: '（前に送った声かけ）' }
  ];
  return { visits, messages, contacts };
}

function loadSampleData() {
  const ss = SpreadsheetApp.getActive();
  const today = todayStr_();
  const data = makeSampleData(today);
  const put = (name, width, rows) => {
    const sh = ss.getSheetByName(name);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, width).clear();
    if (rows.length) sh.getRange(2, 1, rows.length, width).setValues(rows);
  };
  put(SHEET_VISITS, VISIT_COLUMNS.length, data.visits.map(v => [v.date, v.name, v.userId, v.menu + (v.amount ? '' : '（予約）'), v.amount || '']));
  put(SHEET_MESSAGES, MESSAGE_COLUMNS.length, data.messages.map(m => {
    const p = SAMPLE_PEOPLE.find(x => x[1] === m.userId);
    return [m.date, m.userId, p ? p[0] : '', m.type, m.text];
  }));
  put(SHEET_CONTACTS, CONTACT_COLUMNS.length, data.contacts.map(c => {
    const p = SAMPLE_PEOPLE.find(x => x[1] === c.userId);
    return [c.date, c.userId, p ? p[0] : '', c.text];
  }));
  put(SHEET_SHOP, 2, SAMPLE_SHOP);
  put(SHEET_LEDGER, LEDGER_COLUMNS.length, []);
  put(SHEET_DRAFTS, DRAFT_COLUMNS.length, []);
  const setting = ss.getSheetByName(SHEET_SETTING);
  const v = setting.getDataRange().getValues();
  v.forEach((r, i) => {
    if (r[0] === 'お店の名前' && !String(r[1]).trim()) v[i][1] = 'サロン ひなた';
    if (r[0] === '署名' && !String(r[1]).trim()) v[i][1] = 'サロン ひなた';
  });
  setting.getRange(1, 1, v.length, v[0].length).setValues(v);
  SpreadsheetApp.getUi().alert('架空のサロンのお客様12人の来店記録と、LINEのやりとりを入れました。「顧客台帳を作る」を押してください。');
}

// Node.js でのテスト用（GASでは使われない）
if (typeof module !== 'undefined') module.exports = { findElapsed, parseLineEvents, daysBetween, addDays, buildLedger, ledgerRow, buildPrompt, checkDraft, cannotSend, makeSampleData, SAMPLE_SHOP, RULES, LEDGER_COLUMNS };
