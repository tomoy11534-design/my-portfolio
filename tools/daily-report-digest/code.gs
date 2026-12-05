/**
 * 日報まとめ（見本）
 * 各店舗がGoogleフォームで送る日報（回答はスプレッドシートにたまる）を、毎朝まとめて本部のチャットに送る。
 * ・売上の合計と、先週の同じ曜日との比べ
 * ・気になる点（日報が来ていない店舗、売上が大きく下がった店舗、同じ日の二重送信）
 * ・現場の声（自由記入欄）。APIキーがあればAI（Gemini）で短くまとめ、なければそのまま並べる
 * 計算とチェックはプログラムで行い、AIは文章のまとめだけに使う（AIが失敗しても数字の報告は必ず送る）。
 *
 * 使い方
 * 1. メニュー「日報まとめ」→「最初の準備」でシートを作る（見本を試すときは「見本データを入れる」）
 * 2. 「設定」シートに、送り先のチャットのWebhook URL と、気にする基準を入れる（コードは触らなくてよい）
 * 3. 「今すぐまとめる」で前日分を送る。「毎朝7時に自動で動かす」で毎日自動になる
 */

// ===== 設定 =====
const SHEET_FORM = 'フォームの回答 1';
const SHEET_STORES = '店舗一覧';
const SHEET_SETTING = '設定';
const SHEET_LOG = '送信履歴';
const FORM_COLUMNS = ['タイムスタンプ', '店舗名', '日付', '売上(円)', '客数', '気になること・困りごと', '記入者'];
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

// ===== メニュー =====
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('日報まとめ')
    .addItem('今すぐまとめる（前日分）', 'runDigest')
    .addItem('毎朝7時に自動で動かす', 'installTrigger')
    .addSeparator()
    .addItem('最初の準備（シートを作る）', 'setupSheets')
    .addItem('見本データを入れる（架空の12店舗）', 'loadSampleData')
    .addItem('APIキーを設定する（AIの要約を使うとき）', 'setApiKey')
    .addToUi();
}

// APIキーを画面から入力してもらい、スクリプトのプロパティに保存する（シートやコードには書かない）
function setApiKey() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('APIキーの設定', 'Google AI Studio で作ったAPIキーを貼りつけてください。入れない場合、現場の声はそのまま並べます。', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const key = res.getResponseText().trim();
  if (!key) return ui.alert('キーが空です。');
  PropertiesService.getScriptProperties().setProperty('GEMINI_API_KEY', key);
  ui.alert('保存しました。');
}

function setupSheets() {
  const ss = SpreadsheetApp.getActive();
  const form = ss.getSheetByName(SHEET_FORM) || ss.insertSheet(SHEET_FORM);
  if (!form.getRange('A1').getValue()) form.getRange(1, 1, 1, FORM_COLUMNS.length).setValues([FORM_COLUMNS]).setFontWeight('bold');
  const stores = ss.getSheetByName(SHEET_STORES) || ss.insertSheet(SHEET_STORES);
  if (!stores.getRange('A1').getValue()) stores.getRange('A1').setValue('店舗名').setFontWeight('bold');
  const setting = ss.getSheetByName(SHEET_SETTING) || ss.insertSheet(SHEET_SETTING);
  if (!setting.getRange('A1').getValue()) {
    setting.getRange('A1:C5').setValues([
      ['項目', '値', '説明'],
      ['送り先チャットのWebhook URL', '', 'Googleチャットのスペースで作ったWebhookのURL。空なら「送信履歴」に残すだけ'],
      ['売上が下がったと見る割合(%)', 20, '先週の同じ曜日よりこの割合以上下がった店舗を「気になる点」に出す'],
      ['AIのモデル名', DEFAULT_MODEL, '現場の声をまとめるAI。APIキーがなければ使わない'],
      ['自動で動かす時刻（時）', 7, '「毎朝7時に自動で動かす」で使う時刻']
    ]);
    setting.getRange('A1:C1').setFontWeight('bold');
    setting.setColumnWidth(1, 230).setColumnWidth(2, 300).setColumnWidth(3, 480);
  }
  const log = ss.getSheetByName(SHEET_LOG) || ss.insertSheet(SHEET_LOG);
  if (!log.getRange('A1').getValue()) {
    log.getRange('A1:D1').setValues([['送った日時', '対象の日', '送った文面', '送り先']]).setFontWeight('bold');
    log.setColumnWidth(3, 620);
  }
  SpreadsheetApp.getUi().alert('準備ができました。「店舗一覧」に店舗名を入れ、フォームの回答先をこのスプレッドシートにしてください。');
}

function getSetting_(label) {
  const values = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING).getDataRange().getValues();
  const row = values.find(r => r[0] === label);
  return row ? row[1] : '';
}

// ===== まとめて送る =====
function runDigest() {
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const target = new Date(Date.now() - 24 * 3600 * 1000);
  const ymd = Utilities.formatDate(target, tz, 'yyyy-MM-dd');

  const rows = readSheet_(ss.getSheetByName(SHEET_FORM), tz);
  const stores = ss.getSheetByName(SHEET_STORES).getDataRange().getValues().slice(1).map(r => String(r[0]).trim()).filter(Boolean);
  const dropPct = Number(getSetting_('売上が下がったと見る割合(%)')) || 20;
  const digest = buildDigest(rows, stores, { date: ymd, dropPct: dropPct });

  // 現場の声：キーがあればAIで短くまとめる。失敗しても止めない
  let voice = null;
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (key && digest.comments.length) {
    try { voice = summarizeComments_(digest.comments, String(getSetting_('AIのモデル名') || DEFAULT_MODEL), key); } catch (e) { voice = null; }
  }
  const text = formatMessage(digest, voice);

  const url = String(getSetting_('送り先チャットのWebhook URL') || '').trim();
  let sentTo = '（送り先なし：ここに残しただけ）';
  if (url) {
    const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json; charset=UTF-8',
      payload: JSON.stringify({ text: text }), muteHttpExceptions: true });
    sentTo = res.getResponseCode() === 200 ? 'Googleチャット' : '送信エラー（' + res.getResponseCode() + '）';
  }
  ss.getSheetByName(SHEET_LOG).appendRow([new Date(), ymd, text, sentTo]);

  // 手で押したときだけ画面に出す（自動実行のときはUIがない）
  try { SpreadsheetApp.getUi().alert('送った文面', text, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) {}
}

function installTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'runDigest').forEach(t => ScriptApp.deleteTrigger(t));
  const hour = Number(getSetting_('自動で動かす時刻（時）')) || 7;
  ScriptApp.newTrigger('runDigest').timeBased().everyDays(1).atHour(hour).create();
  SpreadsheetApp.getUi().alert('毎朝' + hour + '時ごろに自動で動くようにしました。');
}

// フォームの回答シートを、列の名前で読める形にする
function readSheet_(sheet, tz) {
  const v = sheet.getDataRange().getValues();
  const head = v[0];
  return v.slice(1).filter(r => r.join('') !== '').map(r => {
    const o = {};
    head.forEach((h, i) => { o[h] = r[i] instanceof Date ? Utilities.formatDate(r[i], tz, h === 'タイムスタンプ' ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd') : r[i]; });
    return o;
  });
}

// 自由記入欄をAIで短くまとめる（数字はAIに任せない）
function summarizeComments_(comments, model, key) {
  const prompt = '次は店舗からの日報の「気になること・困りごと」です。本部の人が30秒で読めるよう、店舗名をつけて1件1行・40字以内でまとめてください。書かれていないことは足さないでください。\n' +
    comments.map(c => c.store + '：' + c.text).join('\n');
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true,
    payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0 } })
  });
  if (res.getResponseCode() !== 200) throw new Error('AI ' + res.getResponseCode());
  const json = JSON.parse(res.getContentText());
  return json.candidates[0].content.parts.map(p => p.text || '').join('').trim();
}

// ===== まとめの中身を作る（AIもGoogleのサービスも使わない部分。テストできるように分けてある） =====
function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function buildDigest(rows, stores, opts) {
  const date = opts.date, lastWeek = addDays(date, -7), dropPct = opts.dropPct || 20;
  const pick = (day) => {
    // 同じ店舗・同じ日の回答が複数あれば、いちばんあとの回答を使い、二重送信として数える
    const by = {}, dupCount = {};
    rows.filter(r => String(r['日付']) === day).forEach(r => {
      const s = String(r['店舗名']).trim();
      if (by[s]) {
        dupCount[s] = (dupCount[s] || 1) + 1;
        if (String(r['タイムスタンプ']) < String(by[s]['タイムスタンプ'])) return;
      }
      by[s] = r;
    });
    return { by: by, dupCount: dupCount };
  };
  const today = pick(date), prev = pick(lastWeek);

  const byStore = stores.map(s => {
    const r = today.by[s], p = prev.by[s];
    const sales = r ? Number(r['売上(円)']) || 0 : null;
    const prevSales = p ? Number(p['売上(円)']) || 0 : null;
    const change = sales != null && prevSales ? Math.round((sales - prevSales) / prevSales * 100) : null;
    return { store: s, sales: sales, customers: r ? Number(r['客数']) || 0 : null, prevSales: prevSales, change: change };
  });
  const reported = byStore.filter(x => x.sales != null);
  const total = reported.reduce((a, x) => a + x.sales, 0);
  // 先週との合計の比べは、両方の日に日報がある店舗だけで行う（来ていない店舗で合計が下がって見えないように）
  const both = byStore.filter(x => x.sales != null && x.prevSales != null);
  const bothNow = both.reduce((a, x) => a + x.sales, 0), bothPrev = both.reduce((a, x) => a + x.prevSales, 0);

  return {
    date: date,
    weekday: WEEK[new Date(date + 'T00:00:00Z').getUTCDay()],
    storeCount: stores.length,
    reportedCount: reported.length,
    total: total,
    totalChange: bothPrev ? Math.round((bothNow - bothPrev) / bothPrev * 100) : null,
    missing: byStore.filter(x => x.sales == null).map(x => x.store),
    drops: byStore.filter(x => x.change != null && x.change <= -dropPct),
    dups: Object.keys(today.dupCount).map(s => ({ store: s, count: today.dupCount[s] })),
    unknownStores: Object.keys(today.by).filter(s => stores.indexOf(s) < 0),
    comments: stores.filter(s => today.by[s] && String(today.by[s]['気になること・困りごと'] || '').trim())
      .map(s => ({ store: s, text: String(today.by[s]['気になること・困りごと']).trim() })),
    byStore: byStore
  };
}

function yen(n) { return Number(n).toLocaleString('ja-JP') + '円'; }
function sign(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n) + '%'; }

function formatMessage(d, aiVoice) {
  const md = d.date.slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/');
  const lines = [];
  lines.push('*【日報まとめ】' + md + '（' + d.weekday + '）*');
  lines.push('売上合計 ' + yen(d.total) + (d.totalChange != null ? '（先週の' + d.weekday + '曜より ' + sign(d.totalChange) + '）' : ''));
  lines.push('日報 ' + d.reportedCount + '／' + d.storeCount + '店舗');
  const warn = [];
  if (d.missing.length) warn.push('・日報が来ていない：' + d.missing.join('、'));
  d.drops.forEach(x => warn.push('・売上が先週の同じ曜日より下がった：' + x.store + ' ' + sign(x.change) + '（' + yen(x.prevSales) + ' → ' + yen(x.sales) + '）'));
  d.dups.forEach(x => warn.push('・同じ日の日報が' + x.count + '回：' + x.store + '（あとの回答で集計）'));
  if (d.unknownStores.length) warn.push('・店舗一覧にない店舗名：' + d.unknownStores.join('、') + '（集計に入れていない）');
  lines.push('');
  lines.push('*■ 気になる点*');
  lines.push(warn.length ? warn.join('\n') : '・なし');
  if (d.comments.length) {
    lines.push('');
    lines.push('*■ 現場の声*' + (aiVoice ? '（AIで要約）' : ''));
    lines.push(aiVoice || d.comments.map(c => '・' + c.store + '：' + c.text).join('\n'));
  }
  lines.push('');
  lines.push('*■ 店舗別*');
  d.byStore.forEach(x => lines.push(x.sales == null ? '・' + x.store + '：日報なし'
    : '・' + x.store + '：' + yen(x.sales) + '（客数 ' + x.customers + '）' + (x.change != null ? ' ' + sign(x.change) : '')));
  return lines.join('\n');
}

// ===== 見本データ（架空の12店舗・2週間分） =====
const SAMPLE_STORES = ['駅前店', '本町店', '港町店', '中央店', '西口店', '東町店', '桜台店', '緑ヶ丘店', '若葉店', '南町店', '北口店', '山手店'];

function makeSampleRows(yesterday) {
  const rows = [];
  // 決まった数で並べる（毎回同じ見本になるよう、乱数は使わない）
  const base = [86000, 72000, 64000, 91000, 58000, 69000, 77000, 52000, 61000, 83000, 66000, 74000];
  for (let back = 13; back >= 0; back--) {
    const day = addDays(yesterday, -back);
    SAMPLE_STORES.forEach((s, i) => {
      if (back === 0 && s === '港町店') return; // 前日：港町店は日報なし
      let sales = base[i] + ((back * 7 + i * 13) % 9) * 1000;
      if (back === 0 && s === '駅前店') sales = Math.round(sales * 0.62); // 前日：駅前店は大きく下がった
      const comment = back === 0 && s === '桜台店' ? 'レジのレシート用紙が残り2箱。明日までに補充をお願いします'
        : back === 0 && s === '西口店' ? '夕方から雨でお客様が少なめ。アルバイト1名が急に休み'
        : back === 0 && s === '本町店' ? '新メニューの問い合わせが3件ありました' : '';
      rows.push([day + ' 21:' + String(10 + i).padStart(2, '0') + ':00', s, day, sales, Math.round(sales / 2100), comment, s.replace('店', '') + 'スタッフ']);
      if (back === 0 && s === '本町店') {
        // 前日：本町店は売上を直して2回送った
        rows.push([day + ' 22:05:00', s, day, sales + 3000, Math.round((sales + 3000) / 2100), comment + '（売上を直して再送）', '本町スタッフ']);
      }
    });
  }
  return rows;
}

function loadSampleData() {
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const yesterday = Utilities.formatDate(new Date(Date.now() - 24 * 3600 * 1000), tz, 'yyyy-MM-dd');
  const form = ss.getSheetByName(SHEET_FORM);
  form.getRange(2, 1, Math.max(form.getMaxRows() - 1, 1), FORM_COLUMNS.length).clearContent();
  const rows = makeSampleRows(yesterday);
  form.getRange(2, 1, rows.length, FORM_COLUMNS.length).setValues(rows);
  form.getRange(2, 3, rows.length, 1).setNumberFormat('@'); // 日付は文字のまま（読み取りで形がずれないように）
  const st = ss.getSheetByName(SHEET_STORES);
  st.getRange(2, 1, Math.max(st.getMaxRows() - 1, 1), 1).clearContent();
  st.getRange(2, 1, SAMPLE_STORES.length, 1).setValues(SAMPLE_STORES.map(s => [s]));
  SpreadsheetApp.getUi().alert('架空の12店舗・2週間分の日報を入れました。「今すぐまとめる」を押してください。');
}

// Node.js でのテスト用（GASでは使われない）
if (typeof module !== 'undefined') module.exports = { buildDigest, formatMessage, makeSampleRows, addDays, SAMPLE_STORES, FORM_COLUMNS };
