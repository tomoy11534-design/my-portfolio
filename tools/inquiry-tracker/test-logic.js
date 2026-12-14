// 返事忘れ防止の計算部分のテスト（node test-logic.js）
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const m = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'code.gs'), 'utf8'))(m);
const { makeId, assign, mailOf, findStale, groupByStaff, shorten, buildNewMail, buildDigest, makeSampleRows, SAMPLE_STAFF } = m.exports;

const staff = SAMPLE_STAFF.map(r => ({ kind: r[0], name: r[1], mail: r[2] }));

// 受付番号
assert.strictEqual(makeId(new Date(2026, 11, 15, 9, 0), 0), 'Q-20261215-001');
assert.strictEqual(makeId(new Date(2026, 0, 5, 9, 0), 11), 'Q-20260105-012');

// 担当の決め方：表にない種類は「その他」の担当へ
assert.strictEqual(assign('料金', staff), '森');
assert.strictEqual(assign('振替・お休み', staff), '川口');
assert.strictEqual(assign('知らない種類', staff), '川口');
assert.strictEqual(assign('料金', []), '', '担当表が空なら担当なし');
assert.strictEqual(mailOf('森', staff), 'mori@example.com');
assert.strictEqual(mailOf('いない人', staff), '');

// 見本データ：基準を 12/15 8:00 にする
const base = new Date(2026, 11, 15, 8, 0);
const rows = makeSampleRows(base, staff);
assert.strictEqual(rows.length, 8);
assert.ok(rows.every(r => r.staff), '全員に担当がつく');
// 受付番号は日ごとの連番になる
const ids = rows.map(r => r.id);
assert.strictEqual(new Set(ids).size, ids.length, '受付番号が重ならない');
console.log(ids.join(' '));

// 止まっているもの：未対応・対応中で24時間以上
const stale = findStale(rows, base, 24);
assert.deepStrictEqual(stale.map(r => r.name), ['佐々木 健', '高橋 美咲', '伊藤 大輔', '中村 さくら'],
  '長く止まっている順。返信済み・完了・24時間未満は入らない');
assert.deepStrictEqual(stale.map(r => r.hours), [50, 49, 30, 25]);
// ちょうど24時間は入る、23時間は入らない
const edge = [
  { id: 'a', state: '未対応', updatedAt: new Date(base - 24 * 3600000) },
  { id: 'b', state: '未対応', updatedAt: new Date(base - 23.9 * 3600000) },
  { id: 'c', state: '対応中', updatedAt: '' }
];
assert.deepStrictEqual(findStale(edge, base, 24).map(r => r.id), ['a']);

// 担当者ごとにまとめる
const g = groupByStaff(stale);
assert.deepStrictEqual(Object.keys(g).sort(), ['川口', '森']);
assert.strictEqual(g['森'].length, 2);
assert.strictEqual(g['川口'].length, 2);
assert.deepStrictEqual(Object.keys(groupByStaff([{ staff: '' }])), ['担当なし']);

// メールの中身
const mail = buildDigest('森', g['森'], 24, 'こもれび英会話教室');
assert.strictEqual(mail.subject, '【こもれび英会話教室】返事が止まっている問い合わせ 2件');
assert.ok(mail.body.includes('佐々木 健 様（料金）　対応中のまま 50時間'));
const nm = buildNewMail(rows[7], 'こもれび英会話教室');
assert.ok(nm.subject.includes(rows[7].id) && nm.subject.includes('体験・入会'));
assert.strictEqual(shorten('あ'.repeat(70), 60).length, 61);

console.log('--- 森さんへの毎朝のまとめ ---\n' + mail.subject + '\n' + mail.body);
console.log('すべてのテストに通りました');
