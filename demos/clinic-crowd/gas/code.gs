// クリニックの混雑表示（本番用：Google スプレッドシート＋GAS）
// 月額0円で動かすための形。Googleアカウント1つで作れる。
//
// 【使い方】
// 1. スプレッドシートを新しく作り、拡張機能 → Apps Script を開く
// 2. このファイル（code.gs）と page.html を貼りつける
// 3. setup() を1回だけ実行する（シートと受付用の合言葉を作る）
// 4. デプロイ → 新しいデプロイ → ウェブアプリ
//    「次のユーザーとして実行：自分」「アクセスできるユーザー：全員」
// 5. 出てきたURLが患者さん用。URLの後ろに ?mode=staff&key=合言葉 をつけたものが受付用
//    （合言葉は setup() の実行ログに出る）
// ※ プロジェクトの設定で、タイムゾーンを「(GMT+09:00) 東京」にしておく

// ===== クリニックの設定 =====
const CONFIG = {
  name: 'みどりの森クリニック',
  tel: '000-0000-0000',
  instagram: 'https://www.instagram.com/',
  reserve: '',
  depts: [
    { id: 'naika', label: '内科' },
    { id: 'shonika', label: '小児科' }
  ],
  // 受付時間（0=日 … 6=土）
  hours: {
    1: [['09:00', '12:00'], ['15:00', '18:00']],
    2: [['09:00', '12:00'], ['15:00', '18:00']],
    3: [['09:00', '12:00'], ['15:00', '18:00']],
    4: [['09:00', '12:00']],
    5: [['09:00', '12:00'], ['15:00', '18:00']],
    6: [['09:00', '12:00']]
  },
  hoursText: [
    '月・火・水・金　9:00〜12:00 ／ 15:00〜18:00',
    '木・土　9:00〜12:00',
    '日曜・祝日　休診'
  ],
  // 祝日を休みにする（Googleの「日本の祝日」カレンダーを使う）
  useHoliday: true
};

const STATUS = {
  aki: '空いています',
  yaya: 'やや混雑',
  konzatsu: '混雑しています',
  shuryo: '受付終了'
};

const SHEET = '状態';

// 最初に1回だけ実行する
function setup() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
  sh.clear();
  sh.appendRow(['科', '状態', '押した時刻', '受付の枠']);
  CONFIG.depts.forEach(d => sh.appendRow([d.id, 'aki', '', '']));
  // 受付用の合言葉（ランダム）を作って保存する
  const key = Utilities.getUuid().slice(0, 8);
  PropertiesService.getScriptProperties().setProperty('STAFF_KEY', key);
  Logger.log('受付用の合言葉：' + key);
}

// 画面を返す（?mode=staff&key=… なら受付用、それ以外は患者さん用）
function doGet(e) {
  const p = (e && e.parameter) || {};
  const isStaff = p.mode === 'staff' && p.key === staffKey_();
  const t = HtmlService.createTemplateFromFile('page');
  t.mode = isStaff ? 'staff' : 'patient';
  t.key = isStaff ? p.key : '';
  return t.evaluate()
    .setTitle(CONFIG.name + (isStaff ? ' 受付用' : ' 混雑状況'))
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function staffKey_() {
  return PropertiesService.getScriptProperties().getProperty('STAFF_KEY');
}

// 画面から呼ぶ：今の表示内容をまとめて返す
function getView() {
  const d = new Date();
  const info = openInfo_(d);
  const rows = readRows_();
  const depts = CONFIG.depts.map(dept => {
    const r = rows[dept.id] || {};
    let status = 'aki';
    let hm = '';
    if (!info.open) {
      // 押し忘れても、時間外は自動で受付終了
      status = 'shuryo';
      hm = '';
    } else if (r.at && sameDay_(new Date(r.at), d) && r.slot === info.start) {
      status = r.status;
      hm = r.hm;
    }
    return { id: dept.id, label: dept.label, status: status, text: STATUS[status], hm: hm };
  });
  return {
    clinic: { name: CONFIG.name, tel: CONFIG.tel, instagram: CONFIG.instagram, reserve: CONFIG.reserve, hoursText: CONFIG.hoursText },
    open: info.open,
    next: info.next || '',
    dayOff: !!info.dayOff,
    start: info.start || '',
    now: fmt_(d),
    depts: depts
  };
}

// 画面から呼ぶ：受付のボタンが押されたとき
function setStatus(key, deptId, status) {
  if (key !== staffKey_()) throw new Error('受付用の合言葉がちがいます');
  if (!STATUS[status]) throw new Error('状態の指定がおかしいです');
  const d = new Date();
  const info = openInfo_(d);
  if (!info.open) throw new Error('受付時間外です');

  // 2人が同時に押しても書き込みがこわれないようにする
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET);
    const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => r[0]);
    const i = ids.indexOf(deptId);
    if (i < 0) throw new Error('科が見つかりません');
    // 枠の「09:00」は時刻に変換されないよう、文字として入れる
    sh.getRange(i + 2, 2, 1, 3).setValues([[status, d, "'" + info.start]]);
  } finally {
    lock.releaseLock();
  }
  return getView();
}

// シートの内容を読む
function readRows_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET);
  const values = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 4).getValues();
  const out = {};
  values.forEach(([id, status, at, slot]) => {
    if (!id) return;
    const t = at instanceof Date ? at : null;
    out[id] = { status: status, at: t ? t.getTime() : null, hm: t ? fmt_(t) : '', slot: String(slot) };
  });
  return out;
}

// 今が受付時間内か（祝日は休み）
function openInfo_(d) {
  if (CONFIG.useHoliday && isHoliday_(d)) return { open: false, next: '', dayOff: true };
  const list = CONFIG.hours[d.getDay()] || [];
  const m = d.getHours() * 60 + d.getMinutes();
  for (const [s, e] of list) {
    if (m >= toMin_(s) && m < toMin_(e)) return { open: true, start: s };
  }
  const next = list.find(([s]) => toMin_(s) > m);
  // dayOff：その日は受付がない（休診日）
  return { open: false, next: next ? next[0] : '', dayOff: list.length === 0 };
}

// 祝日かどうか（結果は6時間キャッシュして、カレンダーを何度も読まない）
function isHoliday_(d) {
  const day = Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd');
  const cache = CacheService.getScriptCache();
  const hit = cache.get('holiday-' + day);
  if (hit !== null) return hit === '1';
  const cal = CalendarApp.getCalendarById('ja.japanese#holiday@group.v.calendar.google.com');
  const yes = cal ? cal.getEventsForDay(d).length > 0 : false;
  cache.put('holiday-' + day, yes ? '1' : '0', 21600);
  return yes;
}

function toMin_(hm) {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

function sameDay_(a, b) {
  return a.toDateString() === b.toDateString();
}

function fmt_(d) {
  return Utilities.formatDate(d, 'Asia/Tokyo', 'HH:mm');
}
