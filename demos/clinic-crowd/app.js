// クリニックの混雑表示（見本）
// 見本では、状態をこの端末のブラウザ（localStorage）に保存し、
// 別のタブで開いた「患者さん用」と「受付用」を同時に切りかえる。
// 本番では、同じ動きを Google スプレッドシート＋GAS で行う（gas/ フォルダ）。

// ===== 架空のクリニックの設定 =====
const CLINIC = {
  name: 'みどりの森クリニック',
  tel: '000-0000-0000',
  instagram: 'https://www.instagram.com/',
  reserve: '#',
  depts: [
    { id: 'naika', label: '内科' },
    { id: 'shonika', label: '小児科' }
  ],
  // 受付時間（0=日 … 6=土）。日曜・祝日は休み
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
  ]
};

// 表示する4つの状態（順番どおりにボタンを並べる）
const STATUS = [
  { id: 'aki', label: '空いています', short: '空き', cls: 's-aki' },
  { id: 'yaya', label: 'やや混雑', short: 'やや混雑', cls: 's-yaya' },
  { id: 'konzatsu', label: '混雑しています', short: '混雑', cls: 's-konzatsu' },
  { id: 'shuryo', label: '受付終了', short: '受付終了', cls: 's-shuryo' }
];

const KEY = 'clinic-crowd-demo';
const TIME_KEY = 'clinic-crowd-demo-time';

// ===== 時刻（見本では「時刻を変えて試す」で動かせる） =====
function now() {
  const t = localStorage.getItem(TIME_KEY);
  if (!t) return new Date();
  // 'w,HH:MM' の形で保存（w は曜日）
  const [w, hm] = t.split(',');
  const d = new Date();
  d.setDate(d.getDate() + (Number(w) - d.getDay()));
  const [h, m] = hm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

function toMin(hm) {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

function hhmm(d) {
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

// 今が受付時間内か。時間外なら、次に受付が始まる時刻の案内も返す
function openInfo(d) {
  const list = CLINIC.hours[d.getDay()] || [];
  const m = d.getHours() * 60 + d.getMinutes();
  for (const [s, e] of list) {
    if (m >= toMin(s) && m < toMin(e)) return { open: true, start: s, end: e };
  }
  const next = list.find(([s]) => toMin(s) > m);
  // dayOff：その日は受付がない（休診日）
  return { open: false, next: next ? next[0] : null, dayOff: list.length === 0 };
}

// ===== 保存と読み出し =====
function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch (e) {
    return {};
  }
}

function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

// 押されたボタンを記録する（押した時刻と、受付時間のどの枠かも残す）
function setStatus(deptId, statusId) {
  const data = load();
  const d = now();
  data[deptId] = { status: statusId, at: d.getTime(), hm: hhmm(d), slot: openInfo(d).start || '' };
  save(data);
}

// 表示する状態を決める
// ・受付時間外 → 押し忘れても自動で「受付終了」
// ・受付時間内でも、前の枠（午前など）に押したままの状態は使わず「空いています」から始める
function current(deptId) {
  const d = now();
  const info = openInfo(d);
  const rec = load()[deptId];
  if (!info.open) {
    return { status: 'shuryo', auto: true, hm: null, next: info.next };
  }
  const sameDay = rec && new Date(rec.at).toDateString() === d.toDateString();
  if (rec && sameDay && rec.slot === info.start) {
    return { status: rec.status, auto: false, hm: rec.hm };
  }
  return { status: 'aki', auto: true, hm: info.start };
}

function statusOf(id) {
  return STATUS.find(s => s.id === id);
}

// 別のタブで状態が変わったら描き直す（本番では一定時間ごとに読み直す）
function watch(render) {
  window.addEventListener('storage', render);
  setInterval(render, 30000);
}
