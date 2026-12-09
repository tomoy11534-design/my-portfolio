// 撮影スタジオの空き確認（見本・架空の「ひかりフォトスタジオ」）
// Googleカレンダー（本体の予定と、外注スタッフの入れる日）を読み取り、
// プランに必要なスタッフ・支度部屋・スタジオがすべてそろう開始時刻の候補を出す。
// カレンダーは読むだけで、書きかえない（見本の予定を作る・消す関数だけは別）。
// 候補を出すまでがこの仕組みの役目で、決めて登録するのは人。

const SHEET_SEARCH = '空き確認';
const SHEET_PLANS = 'プラン表';
const SHEET_SETTING = '設定';
const SHEET_LOG = '検索の記録';
const SAMPLE_MAIN = '【見本】ひかりスタジオ 本体';
const SAMPLE_STAFF = '【見本】ひかりスタジオ 外注スタッフ';
const HOLIDAY_CAL = 'ja.japanese#holiday@group.v.calendar.google.com';
const ROLES = ['カメラ', 'ヘアメイク', '着付け'];

const DEFAULT_SETTINGS = {
  rooms: 4,          // 支度部屋の数
  roomGap: 30,       // 支度部屋を使い終わってから、次に使うまでに空ける時間（分）
  open: '10:00',     // 受付の開始（支度の開始はこれより前にしない）
  close: '21:00',    // 受付の終わり（帰宅はこれより後にしない）
  step: 30,          // 候補の間隔（分）
  mainCal: SAMPLE_MAIN,
  staffCal: SAMPLE_STAFF,
};

// プラン表の列。所要は「支度の開始から帰宅まで」。スタジオ開始は「支度の開始から何分後か」
const PLAN_COLUMNS = ['プラン名', '所要(分)', 'スタジオ', 'スタジオ開始(分後)', 'スタジオ時間(分)', 'カメラ', 'ヘアメイク', '着付け', '支度部屋', '土日祝', '開始の早い時刻', '開始の遅い時刻', 'メモ'];
const SAMPLE_PLANS = [
  ['スタジオ撮影（洋装）', 180, 'どちらか', 90, 60, 1, 1, 0, '要', '可', '10:00', '18:00', ''],
  ['スタジオ撮影（和装）', 210, 'どちらか', 120, 60, 1, 1, 1, '要', '可', '10:00', '17:30', ''],
  ['東京駅スタジオ付きロケ（昼・洋装）', 300, 'どちらか', 120, 60, 1, 1, 0, '要', '可', '10:00', '11:00', '例：11:00〜16:00'],
  ['東京駅ロケ（夜・洋装）', 330, 'なし', 0, 0, 1, 1, 0, '要', '可', '15:30', '15:30', '例：15:30〜21:00'],
  ['横浜スタジオ付きロケ（昼・和装）', 555, 'どちらか', 150, 60, 1, 1, 1, '要', '可', '10:00', '10:00', '例：10:00〜19:15'],
  ['セルフフォト（洋装）', 90, 'モダン', 0, 90, 0, 0, 0, '不要', '可', '10:00', '19:30', '洋装のセルフはモダンだけ'],
  ['セルフフォト（和装・着付けあり）', 150, '両方', 60, 90, 0, 0, 1, '要', '可', '10:00', '18:30', '和装のセルフは両方のスタジオを使う'],
  ['平日限定 スタジオ撮影（洋装）', 180, 'どちらか', 90, 60, 1, 1, 0, '要', '不可', '10:00', '18:00', '土日祝は受けない'],
];

// ===== 時刻の計算（分で扱う） =====
function toMin(s) {
  const m = String(s).trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function fmt(min) {
  return Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0');
}
function overlaps(a1, a2, b1, b2) {
  return a1 < b2 && b1 < a2;
}

// ===== カレンダーの予定の読み取り（決まった書き方） =====
// 本体の撮影の予定：タイトルは「(スタ付洋装ロケーション30)山田」のように（ で始まる
// 備考に「支度部屋：1」「スタジオ：モダン 13:00-14:00」「担当：カメラ 田中、ヘアメイク 鈴木」と書く
function parseBooking(title, start, end, desc) {
  const b = { title: title, start: start, end: end, room: null, studio: null, staff: [] };
  String(desc || '').split(/\r?\n/).forEach(function (line) {
    let m = line.match(/支度部屋\s*[：:]\s*(\d+)/);
    if (m) b.room = Number(m[1]);
    m = line.match(/スタジオ\s*[：:]\s*(モダン|クラシック|両方)\s*(\d{1,2}:\d{2})\s*[-〜~]\s*(\d{1,2}:\d{2})/);
    if (m) b.studio = { kind: m[1], from: toMin(m[2]), to: toMin(m[3]) };
    m = line.match(/担当\s*[：:]\s*(.+)/);
    if (m) {
      m[1].split(/[、,，]/).forEach(function (p) {
        const r = p.trim().match(/^(カメラ|ヘアメイク|着付け)\s*(\S+)$/);
        if (r) b.staff.push({ role: r[1], name: r[2] });
      });
    }
  });
  return b;
}

// 外注スタッフの入れる日（終日の予定）：「カメラ 田中」「●カメラ 山口」「ヘアメイク 渡辺 済」「カメラ 小林 〜15:00」
// 注記がなければ終日入れる。●・〇は「まだ割り当てていない」なので入れる。「済」は割り当て済み
function parseStaffEntry(title) {
  const m = String(title).trim().match(/^([●〇○])?\s*(カメラ|ヘアメイク|着付け)\s+(\S+)\s*(.*)$/);
  if (!m) return { ok: false, raw: title };
  const e = { ok: true, role: m[2], name: m[3], from: 0, to: 24 * 60, done: false, raw: title };
  const rest = m[4].trim();
  if (rest === '') return e;
  let r;
  if ((r = rest.match(/^[〜~](\d{1,2}:\d{2})$/))) { e.to = toMin(r[1]); return e; }
  if ((r = rest.match(/^(\d{1,2}:\d{2})[〜~]$/))) { e.from = toMin(r[1]); return e; }
  if (rest === '済') { e.done = true; return e; }
  return { ok: false, raw: title };
}

// 本体の終日の予定：「吉田休み」「田中早出」
function parseMainAllDay(title) {
  const m = String(title).trim().match(/^(.+?)\s*(休み|早出)$/);
  return m ? { type: m[2], name: m[1] } : null;
}

// ===== 候補を探す（ここはカレンダーを使わないので、テストできる） =====
// day = { weekendOrHoliday, bookings, studioBlocks:[{from,to}], off:[名前], staff:[parseStaffEntry], warnings:[] }
function findSlots(plan, day, settings) {
  const s = Object.assign({}, DEFAULT_SETTINGS, settings || {});
  const out = { slots: [], warnings: (day.warnings || []).slice(), reasons: {} };
  const why = function (k) { out.reasons[k] = (out.reasons[k] || 0) + 1; };

  if (!plan.weekendOk && day.weekendOrHoliday) {
    out.reasons['土日祝は受けないプラン'] = 1;
    return out;
  }

  // 「済」なのに、その日の本体の予定に名前がない人は、いつ入っているかわからないので外す
  const assigned = {};
  day.bookings.forEach(function (b) { b.staff.forEach(function (p) { assigned[p.name] = true; }); });
  day.staff.forEach(function (e) {
    if (e.ok && e.done && !assigned[e.name]) out.warnings.push(e.role + ' ' + e.name + '：「済」だが本体の予定に担当がない（要確認・候補から外した）');
  });

  const open = toMin(s.open), close = toMin(s.close);
  const first = Math.max(open, toMin(plan.earliest));
  const last = Math.min(toMin(plan.latest), close - plan.duration);

  for (let t = first; t <= last; t += s.step) {
    const end = t + plan.duration;

    // 支度部屋：同じ部屋を使う予定と、空ける時間を含めて重ならないこと
    let room = null;
    if (plan.needRoom) {
      const using = day.bookings.filter(function (b) { return overlaps(t, end + s.roomGap, b.start, b.end + s.roomGap); });
      const unknown = using.filter(function (b) { return !b.room; }).length;
      const free = [];
      for (let r = 1; r <= s.rooms; r++) if (!using.some(function (b) { return b.room === r; })) free.push(r);
      if (free.length <= unknown) { why('支度部屋が空いていない'); continue; }
      room = free[0];
    }

    // スタジオ：撮影の予定のスタジオと「スタジオ両方使」の予定を見る
    let studio = null;
    if (plan.studio !== 'なし') {
      const a = t + plan.studioAt, z = a + plan.studioLen;
      const busy = function (kind) {
        if (day.studioBlocks.some(function (x) { return overlaps(a, z, x.from, x.to); })) return true;
        return day.bookings.some(function (b) {
          return b.studio && (b.studio.kind === kind || b.studio.kind === '両方') && overlaps(a, z, b.studio.from, b.studio.to);
        });
      };
      const m = !busy('モダン'), c = !busy('クラシック');
      if (plan.studio === 'モダン' && m) studio = 'モダン';
      else if (plan.studio === 'クラシック' && c) studio = 'クラシック';
      else if (plan.studio === '両方' && m && c) studio = '両方';
      else if (plan.studio === 'どちらか') studio = m ? 'モダン' : (c ? 'クラシック' : null);
      if (!studio) { why('スタジオが空いていない'); continue; }
      studio = studio + ' ' + fmt(a) + '-' + fmt(z);
    }

    // スタッフ：入れる日・時間の中で、ほかの撮影の担当と重ならない人
    const team = {};
    let short = null;
    ROLES.forEach(function (role) {
      const need = plan.need[role] || 0;
      if (!need || short) return;
      const ok = day.staff.filter(function (e) {
        if (!e.ok || e.role !== role) return false;
        if (day.off.indexOf(e.name) >= 0) return false;
        if (e.done && !assigned[e.name]) return false;
        if (t < e.from || end > e.to) return false;
        return !day.bookings.some(function (b) {
          return overlaps(t, end, b.start, b.end) && b.staff.some(function (p) { return p.name === e.name; });
        });
      }).map(function (e) { return e.name; });
      // その日にまだ担当がない人を先に出す（カレンダーの並び順に左右されないように・仕事をかたよらせないように）
      ok.sort(function (x, y) { return (assigned[x] ? 1 : 0) - (assigned[y] ? 1 : 0); });
      if (ok.length < need) short = role;
      else team[role] = ok.slice(0, need);
    });
    if (short) { why(short + 'が足りない'); continue; }

    out.slots.push({ start: t, end: end, room: room, studio: studio, team: team });
  }
  return out;
}

// プラン表の1行を、findSlots で使う形にする
function planFromRow(r) {
  return {
    name: String(r[0]), duration: Number(r[1]), studio: String(r[2] || 'なし'),
    studioAt: Number(r[3]) || 0, studioLen: Number(r[4]) || 0,
    need: { 'カメラ': Number(r[5]) || 0, 'ヘアメイク': Number(r[6]) || 0, '着付け': Number(r[7]) || 0 },
    needRoom: String(r[8]) !== '不要', weekendOk: String(r[9]) !== '不可',
    earliest: String(r[10] || '10:00'), latest: String(r[11] || '21:00'),
  };
}

// 候補を、シートに出す行の形にする
function slotRow(dateLabel, x) {
  return [dateLabel, fmt(x.start) + '〜' + fmt(x.end), x.room ? '支度部屋' + x.room : '-', x.studio || '-',
    (x.team['カメラ'] || []).join('、') || '-', (x.team['ヘアメイク'] || []).join('、') || '-', (x.team['着付け'] || []).join('、') || '-'];
}

// ===== ここから下は Google Apps Script の部分 =====
function onOpen() {
  SpreadsheetApp.getUi().createMenu('空き確認')
    .addItem('候補を出す', 'runSearch')
    .addSeparator()
    .addItem('見本のカレンダーと予定を作る', 'setupSample')
    .addItem('見本のカレンダーを消す', 'deleteSample')
    .addToUi();
}

function readSettings_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_SETTING);
  const s = Object.assign({}, DEFAULT_SETTINGS);
  if (!sh) return s;
  const map = { '支度部屋の数': 'rooms', '支度部屋を空ける時間(分)': 'roomGap', '受付の開始': 'open', '受付の終わり': 'close', '候補の間隔(分)': 'step', '本体のカレンダー名': 'mainCal', '外注スタッフのカレンダー名': 'staffCal' };
  sh.getDataRange().getDisplayValues().forEach(function (r) {
    const k = map[String(r[0]).trim()];
    if (k && String(r[1]).trim() !== '') s[k] = ['rooms', 'roomGap', 'step'].indexOf(k) >= 0 ? Number(r[1]) : String(r[1]).trim();
  });
  return s;
}

function calByName_(name) {
  const c = CalendarApp.getCalendarsByName(name);
  if (!c.length) throw new Error('カレンダー「' + name + '」が見つかりません。設定シートの名前を確かめてください。');
  return c[0];
}

// 1日分のカレンダーを読み取って、findSlots に渡す形にする
function readDay_(date, s) {
  const day = { weekendOrHoliday: false, bookings: [], studioBlocks: [], off: [], staff: [], warnings: [] };
  const mins = function (d) { return d.getHours() * 60 + d.getMinutes(); };
  const dow = date.getDay();
  day.weekendOrHoliday = dow === 0 || dow === 6;
  try {
    const h = CalendarApp.getCalendarById(HOLIDAY_CAL);
    if (h && h.getEventsForDay(date).length) day.weekendOrHoliday = true;
  } catch (e) { /* 祝日のカレンダーが読めないときは、土日だけで判断する */ }

  calByName_(s.mainCal).getEventsForDay(date).forEach(function (ev) {
    const title = ev.getTitle();
    if (ev.isAllDayEvent()) {
      const a = parseMainAllDay(title);
      if (a && a.type === '休み') day.off.push(a.name);
      return;
    }
    if (/^スタジオ両方使/.test(title)) { day.studioBlocks.push({ from: mins(ev.getStartTime()), to: mins(ev.getEndTime()) }); return; }
    if (/^[（(]/.test(title)) {
      const b = parseBooking(title, mins(ev.getStartTime()), mins(ev.getEndTime()), ev.getDescription());
      if (!b.room) day.warnings.push(title + '：支度部屋の番号が書かれていない（1部屋使うものとして数えた）');
      day.bookings.push(b);
    }
  });
  calByName_(s.staffCal).getEventsForDay(date).forEach(function (ev) {
    if (!ev.isAllDayEvent()) return;
    const e = parseStaffEntry(ev.getTitle());
    if (!e.ok) day.warnings.push('外注スタッフ「' + ev.getTitle() + '」：書き方が読めない（候補から外した）');
    day.staff.push(e);
  });
  return day;
}

function runSearch() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEET_SEARCH);
  const planName = String(sh.getRange('B1').getDisplayValue()).trim();
  const startDate = sh.getRange('B2').getValue();
  const days = Math.max(1, Math.min(14, Number(sh.getRange('B3').getValue()) || 1));
  const rows = ss.getSheetByName(SHEET_PLANS).getDataRange().getDisplayValues().slice(1);
  const row = rows.find(function (r) { return String(r[0]).trim() === planName; });
  if (!row) { SpreadsheetApp.getUi().alert('プラン表に「' + planName + '」がありません。'); return; }
  if (!(startDate instanceof Date)) { SpreadsheetApp.getUi().alert('B2 に日付を入れてください。'); return; }
  const plan = planFromRow(row);
  const s = readSettings_();

  const result = [], notes = [], summary = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const label = Utilities.formatDate(d, Session.getScriptTimeZone(), 'M/d(E)');
    const r = findSlots(plan, readDay_(d, s), s);
    r.slots.forEach(function (x) { result.push(slotRow(label, x)); });
    const top = Object.keys(r.reasons).sort(function (a, b) { return r.reasons[b] - r.reasons[a]; })[0];
    summary.push([label, r.slots.length ? r.slots.length + '件' : 'なし', r.slots.length ? fmt(r.slots[0].start) + '〜' : (top || '')]);
    r.warnings.forEach(function (w) { if (notes.indexOf(label + ' ' + w) < 0) notes.push(label + ' ' + w); });
  }

  // 結果を書く（5行目から）
  sh.getRange(5, 1, Math.max(sh.getLastRow() - 4, 1), 7).clearContent().setBackground(null);
  let y = 5;
  sh.getRange(y, 1, 1, 3).setValues([['日付', '候補', '最初の候補／ない理由']]).setFontWeight('bold').setBackground('#e4ecf9');
  sh.getRange(y + 1, 1, summary.length, 3).setValues(summary);
  y += summary.length + 2;
  sh.getRange(y, 1, 1, 7).setValues([['日付', '時間（支度〜帰宅）', '支度部屋', 'スタジオ', 'カメラ', 'ヘアメイク', '着付け']]).setFontWeight('bold').setBackground('#e4ecf9');
  if (result.length) sh.getRange(y + 1, 1, result.length, 7).setValues(result);
  y += result.length + 2;
  sh.getRange(y, 1).setValue('読み取りの注意（人が確かめてください）').setFontWeight('bold').setBackground('#fde3d6');
  if (notes.length) sh.getRange(y + 1, 1, notes.length, 1).setValues(notes.map(function (n) { return [n]; }));
  else sh.getRange(y + 1, 1).setValue('なし');

  sh.setColumnWidth(4, 170);

  // あとで集計に使えるよう、検索の記録をためる
  ss.getSheetByName(SHEET_LOG).appendRow([new Date(), planName, startDate, days, result.length]);
}

// ===== 見本のカレンダーと予定（架空のスタジオ・架空の人） =====
const SAMPLE_DAYS = [
  // 12/19（土）：ふつうの1日。スタジオの重なり・担当の重なり・休み・読めない書き方・「済」の例
  { date: [2026, 11, 19],
    main: [
      ['(スタ付洋装ロケーション30)山田', '11:00', '16:00', '支度部屋：1\nスタジオ：モダン 13:00-14:00\n担当：カメラ 田中、ヘアメイク 鈴木'],
      ['(ロケーション夜30)佐々木', '15:30', '21:00', '支度部屋：2\n担当：カメラ 伊藤、ヘアメイク 渡辺'],
      ['(スタ和装)中島', '10:00', '13:30', '支度部屋：3\nスタジオ：クラシック 12:00-13:00\n担当：カメラ 小林、ヘアメイク 加藤、着付け 高橋'],
      ['スタジオ両方使', '14:00', '15:00', ''],
    ],
    allDay: ['吉田休み'],
    staff: ['カメラ 田中', 'カメラ 伊藤', 'カメラ 小林 〜15:00', '●カメラ 山口', 'ヘアメイク 鈴木', 'ヘアメイク 渡辺 済', 'ヘアメイク 加藤', '〇ヘアメイク 吉田', 'ヘアメイク 森 夕方から', '着付け 高橋', '着付け 松井 済'] },
  // 12/21（月）：支度部屋が4つとも昼に埋まっている日
  { date: [2026, 11, 21],
    main: [
      ['(スタ付洋装ロケーション30)石井', '10:00', '15:00', '支度部屋：1\nスタジオ：モダン 12:00-13:00\n担当：カメラ 田中、ヘアメイク 鈴木'],
      ['(スタ付洋装ロケーション30)上田', '10:30', '15:30', '支度部屋：2\nスタジオ：クラシック 12:30-13:30\n担当：カメラ 伊藤、ヘアメイク 渡辺'],
      ['(スタ和装)岡田', '11:00', '14:30', '支度部屋：3\nスタジオ：モダン 13:00-14:00\n担当：カメラ 小林、ヘアメイク 加藤、着付け 高橋'],
      ['(ロケーション昼30)前田', '11:00', '16:00', '支度部屋：4\n担当：カメラ 山口、ヘアメイク 吉田'],
    ],
    allDay: [],
    staff: ['カメラ 田中', 'カメラ 伊藤', 'カメラ 小林', 'カメラ 山口', '●カメラ 清水', 'ヘアメイク 鈴木', 'ヘアメイク 渡辺', 'ヘアメイク 加藤', 'ヘアメイク 吉田', '〇ヘアメイク 森', '着付け 高橋', '着付け 松井'] },
  // 12/22（火）：予定が少ない平日
  { date: [2026, 11, 22],
    main: [
      ['(スタ洋装)村上', '13:00', '16:00', '支度部屋：1\nスタジオ：モダン 14:30-15:30\n担当：カメラ 田中、ヘアメイク 鈴木'],
    ],
    allDay: ['伊藤早出'],
    staff: ['カメラ 田中', 'カメラ 伊藤', 'ヘアメイク 鈴木', 'ヘアメイク 渡辺 15:00〜', '着付け 高橋'] },
];

function setupSample() {
  const ss = SpreadsheetApp.getActive();
  const get = function (name) { return CalendarApp.getCalendarsByName(name)[0] || CalendarApp.createCalendar(name); };
  const main = get(SAMPLE_MAIN), staff = get(SAMPLE_STAFF);
  // 見本の日の予定を作り直す（見本のカレンダーの中だけ）
  SAMPLE_DAYS.forEach(function (d) {
    const day = new Date(d.date[0], d.date[1], d.date[2]);
    main.getEventsForDay(day).forEach(function (e) { e.deleteEvent(); });
    staff.getEventsForDay(day).forEach(function (e) { e.deleteEvent(); });
    const at = function (hm) { const m = toMin(hm); return new Date(d.date[0], d.date[1], d.date[2], Math.floor(m / 60), m % 60); };
    d.main.forEach(function (e) { main.createEvent(e[0], at(e[1]), at(e[2]), { description: e[3] }); });
    d.allDay.forEach(function (t) { main.createAllDayEvent(t, day); });
    d.staff.forEach(function (t) { staff.createAllDayEvent(t, day); });
  });

  const sheet = function (name) { return ss.getSheetByName(name) || ss.insertSheet(name); };
  const p = sheet(SHEET_PLANS);
  p.clear();
  p.getRange(1, 1, 1, PLAN_COLUMNS.length).setValues([PLAN_COLUMNS]).setFontWeight('bold').setBackground('#e4ecf9');
  p.getRange(2, 1, SAMPLE_PLANS.length, PLAN_COLUMNS.length).setNumberFormat('@').setValues(SAMPLE_PLANS.map(function (r) { return r.map(String); }));
  p.setFrozenRows(1);

  const st = sheet(SHEET_SETTING);
  st.clear();
  st.getRange(1, 1, 8, 2).setNumberFormat('@').setValues([
    ['項目', '値'], ['支度部屋の数', '4'], ['支度部屋を空ける時間(分)', '30'], ['受付の開始', '10:00'], ['受付の終わり', '21:00'],
    ['候補の間隔(分)', '30'], ['本体のカレンダー名', SAMPLE_MAIN], ['外注スタッフのカレンダー名', SAMPLE_STAFF]]);
  st.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#e4ecf9');

  const lg = sheet(SHEET_LOG);
  if (lg.getLastRow() === 0) lg.appendRow(['検索した日時', 'プラン', '日付', '日数', '候補の数']);

  const sh = sheet(SHEET_SEARCH);
  sh.clear();
  sh.getRange('A1:A3').setValues([['プラン'], ['日付'], ['日数']]).setFontWeight('bold');
  sh.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(p.getRange(2, 1, SAMPLE_PLANS.length, 1)).build()).setValue(SAMPLE_PLANS[0][0]);
  sh.getRange('B2').setValue(new Date(2026, 11, 19)).setNumberFormat('yyyy/mm/dd');
  sh.getRange('B3').setValue(1);
  sh.getRange('C1').setValue('← プランと日付を選んで、メニューの「空き確認」→「候補を出す」');
  sh.setColumnWidth(1, 110); sh.setColumnWidth(2, 260); sh.setColumnWidths(3, 5, 130); sh.setColumnWidth(4, 170);
  ss.setActiveSheet(sh);
  SpreadsheetApp.getUi().alert('見本のカレンダー2つ（' + SAMPLE_MAIN + '／' + SAMPLE_STAFF + '）に、12/19・12/21・12/22 の架空の予定を入れました。');
}

function deleteSample() {
  [SAMPLE_MAIN, SAMPLE_STAFF].forEach(function (name) {
    CalendarApp.getCalendarsByName(name).forEach(function (c) {
      if (c.getName().indexOf('【見本】') === 0) c.deleteCalendar();
    });
  });
  SpreadsheetApp.getUi().alert('見本のカレンダーを消しました。');
}

// Node.js でのテスト用（GASでは使われない）
if (typeof module !== 'undefined') module.exports = { toMin, fmt, parseBooking, parseStaffEntry, parseMainAllDay, findSlots, planFromRow, slotRow, SAMPLE_PLANS, SAMPLE_DAYS, DEFAULT_SETTINGS };
