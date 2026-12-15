// code.gs の計算部分（空き・判定・予約番号・事前入力URL）を Node で確かめる
// 使い方：node test-logic.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const m = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'code.gs'), 'utf8'))(m);
const { toMin, fmt, parseAvailTitle, sitterFromLedgerTitle, subtract, freeBlocks, judge, ledgerTitle, bookingId, prefillUrl } = m.exports;

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('OK  ' + name); };

ok('時刻の変換', () => {
  assert.strictEqual(toMin('09:30'), 570);
  assert.strictEqual(fmt(570), '09:30');
  assert.ok(Number.isNaN(toMin('あさ')));
});

ok('受付可の予定名からシッターを読む', () => {
  assert.strictEqual(parseAvailTitle('受付可 佐藤'), '佐藤');
  assert.strictEqual(parseAvailTitle('受付可　田中'), '田中');   // 全角スペース
  assert.strictEqual(parseAvailTitle('打ち合わせ'), null);
});

ok('台帳の予定名からシッターを読む', () => {
  assert.strictEqual(sitterFromLedgerTitle('【仮】山田様 10:00-13:00 佐藤'), '佐藤');
  assert.strictEqual(sitterFromLedgerTitle('【仮・重複】山田様 10:00-13:00 田中'), '田中');
  assert.strictEqual(sitterFromLedgerTitle('【確定】山田様 10:00-13:00 佐藤'), '佐藤');
  assert.strictEqual(sitterFromLedgerTitle('メモ'), null);
});

ok('空きから予約を引く', () => {
  assert.deepStrictEqual(subtract([[540, 1020]], [[600, 780]]), [[540, 600], [780, 1020]]);
  assert.deepStrictEqual(subtract([[540, 1020]], [[500, 600]]), [[600, 1020]]);    // 前にはみ出す
  assert.deepStrictEqual(subtract([[540, 1020]], [[540, 1020]]), []);             // ぴったり埋まる
  assert.deepStrictEqual(subtract([[540, 600], [780, 900]], [[1000, 1100]]), [[540, 600], [780, 900]]);
});

const avail = [
  { date: '2026-12-16', start: 540, end: 1020, sitter: '佐藤' },   // 9:00-17:00
  { date: '2026-12-16', start: 780, end: 1200, sitter: '田中' },   // 13:00-20:00
];
const bookings = [
  { date: '2026-12-16', start: 600, end: 780, sitter: '佐藤' },    // 10:00-13:00
  { date: '2026-12-16', start: 960, end: 1000, sitter: '佐藤' },   // 16:00-16:40
];

ok('シッターごとの空き（60分未満は出さない）', () => {
  // 佐藤：9-10, 13-16, 16:40-17:00（20分なので出さない）
  assert.deepStrictEqual(freeBlocks(avail, bookings, '2026-12-16', '佐藤', 60), [[540, 600], [780, 960]]);
  assert.deepStrictEqual(freeBlocks(avail, bookings, '2026-12-16', '田中', 60), [[780, 1200]]);
  assert.deepStrictEqual(freeBlocks(avail, bookings, '2026-12-17', '佐藤', 60), []);
});

ok('届いた予約の判定', () => {
  const req = (s, e, who) => ({ date: '2026-12-16', start: toMin(s), end: toMin(e), sitter: who });
  assert.strictEqual(judge(req('13:00', '15:00', '佐藤'), avail, bookings), 'ok');
  assert.strictEqual(judge(req('12:00', '14:00', '佐藤'), avail, bookings), 'dup');          // 10-13 と重なる
  assert.strictEqual(judge(req('13:00', '16:00', '佐藤'), avail, bookings), 'ok');           // 16:00 ちょうどは重ならない
  assert.strictEqual(judge(req('16:30', '18:00', '佐藤'), avail, bookings), 'dup');
  assert.strictEqual(judge(req('18:00', '21:00', '田中'), avail, bookings), 'unconfirmed');  // 20時以降は受付可の外
  assert.strictEqual(judge(req('10:00', '12:00', '田中'), avail, bookings), 'unconfirmed');  // 田中さんは午後だけ
  assert.strictEqual(judge({ ...req('10:00', '12:00', '佐藤'), date: '2026-12-17' }, avail, bookings), 'unconfirmed');
});

ok('台帳の予定の名前', () => {
  assert.strictEqual(ledgerTitle('ok', '山田', 780, 900, '佐藤'), '【仮】山田様 13:00-15:00 佐藤');
  assert.strictEqual(ledgerTitle('dup', '山田', 720, 840, '佐藤'), '【仮・重複】山田様 12:00-14:00 佐藤');
  assert.strictEqual(ledgerTitle('unconfirmed', '鈴木', 1080, 1260, '田中'), '【仮・空き未確認】鈴木様 18:00-21:00 田中');
  // 作った名前から、またシッターが読めること（次の空き計算で使うため）
  assert.strictEqual(sitterFromLedgerTitle(ledgerTitle('dup', '山田', 720, 840, '佐藤')), '佐藤');
});

ok('予約番号は日ごとの通し番号', () => {
  assert.strictEqual(bookingId('2026-12-15', []), 'B-20261215-001');
  assert.strictEqual(bookingId('2026-12-15', ['B-20261215-001', 'B-20261215-002', 'B-20261214-001']), 'B-20261215-003');
  assert.strictEqual(bookingId('2026-12-16', ['B-20261215-001']), 'B-20261216-001');
});

ok('事前入力つきフォームのURL', () => {
  const url = prefillUrl('https://docs.google.com/forms/d/e/XXX/viewform', { date: '11', start: '22', sitter: '33' },
    { date: '2026-12-16', start: '13:00', sitter: '佐藤', memo: '使わない' });
  assert.strictEqual(url, 'https://docs.google.com/forms/d/e/XXX/viewform?usp=pp_url&entry.11=2026-12-16&entry.22=13%3A00&entry.33=%E4%BD%90%E8%97%A4');
});

console.log('\n' + n + ' 件すべて OK');
