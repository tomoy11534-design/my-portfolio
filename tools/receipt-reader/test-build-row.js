// buildRow（AIの答えをシートの1行と「要確認」に変える部分）のテスト
// 見本のA・B・Cを、AIが正しく読めたと仮定した答えで試す
const assert = require('assert');
const fs = require('fs');
const m = { exports: {} };
new Function('module', fs.readFileSync(require('path').join(__dirname, 'code.gs'), 'utf8'))(m);
const { buildRow, taxMatches, COLUMNS } = m.exports;
const col = (row, name) => row.values[COLUMNS.indexOf(name)];
const now = new Date('2026-12-05T10:00:00+09:00');

// 消費税の計算（税抜・税込のどちらで書かれていても合っていれば通す）
assert.ok(taxMatches(880, 80, 10), '税込880円の内消費税80円');
assert.ok(taxMatches(30000, 3000, 10), '税抜30,000円の消費税3,000円');
assert.ok(taxMatches(280, 20, 8), '税込280円（軽減税率）の内消費税20円');
assert.ok(!taxMatches(30000, 3300, 10), '3,300円はまちがい');

// A：コンビニのレシート。正しく書かれていて、問題なし
const a = buildRow({
  doc_type: 'レシート', date: '2026-12-02', payee: 'ひまわりストア 港町店', registration_no: 'T1234567890123',
  summary: 'ボールペン・コピー用紙・お茶', payment_method: '現金', total: 1160,
  target10: 880, tax10: 80, target8: 280, tax8: 20, account: '消耗品費', unclear_fields: []
}, 'sample-a-receipt.jpg', now, new Set());
assert.deepStrictEqual(a.reasons, [], 'Aは問題なし');
assert.strictEqual(col(a, '要確認の理由'), '');

// B：請求書。消費税が10%になっていない（30,000円に3,300円）、登録番号が12けた
const b = buildRow({
  doc_type: '請求書', date: '2026-11-30', payee: '株式会社あおば印刷', registration_no: 'T987654321098',
  summary: 'チラシ印刷・デザイン料', payment_method: '振込', total: 33300,
  target10: 30000, tax10: 3300, target8: null, tax8: null, account: '広告宣伝費', unclear_fields: []
}, 'sample-b-invoice.pdf', now, new Set());
assert.ok(b.reasons.some(r => r.startsWith('10%の消費税')) && b.flagCols.includes('消費税10%(円)'), 'Bは消費税のずれ');
assert.ok(b.reasons.includes('登録番号の形がちがう（Tと13けたの数字）') && b.flagCols.includes('登録番号'), 'Bは登録番号の形');
assert.ok(!b.reasons.some(r => r.startsWith('税率ごと')), '対象＋税＝合計なので、合計のずれは出さない');

// C：手書きの領収書。登録番号がない、税の内訳もない
const c = buildRow({
  doc_type: '領収書', date: '2026-12-03', payee: '喫茶 こもれび', registration_no: null,
  summary: 'お茶代として', payment_method: '現金', total: 5500,
  target10: null, tax10: null, target8: null, tax8: null, account: '会議費', unclear_fields: []
}, 'sample-c-handwritten.jpg', now, new Set());
assert.deepStrictEqual(c.reasons, ['登録番号がない（仕入税額控除に注意）']);
assert.strictEqual(col(c, '8%対象(円)'), '', '書かれていない金額は空欄');

// 同じ領収書をもう一度読んだとき（日付・支払先・合計が同じ）
const again = buildRow({ date: '2026-12-02', payee: 'ひまわりストア　港町店', registration_no: 'T1234567890123', total: 1160 },
  'sample-a-receipt (1).jpg', now, new Set([a.key]));
assert.ok(again.reasons.some(r => r.startsWith('同じ日付')), '二重登録を見つける（空白のちがいは無視）');

// 日付が未来・合計がない・読みにくい項目
const d = buildRow({ date: '2027-01-15', payee: 'X', registration_no: 'T1234567890123', total: null, unclear_fields: ['payee'] },
  'x.png', now, new Set());
assert.ok(d.reasons.includes('日付が今日より先になっている'));
assert.ok(d.reasons.includes('合計金額が読み取れない'));
assert.ok(d.reasons.includes('支払先が読みにくい') && d.flagCols.includes('支払先'));

// 税込の対象を足しても、税抜＋税を足しても合計にならない
const e = buildRow({ date: '2026-12-01', payee: 'Y', registration_no: 'T1234567890123', total: 2000, target10: 1100, tax10: 100 },
  'y.pdf', now, new Set());
assert.ok(e.reasons.some(r => r.startsWith('税率ごと')) && e.flagCols.includes('合計(円)'));

console.log('OK: すべてのテストに通りました');
for (const r of [a, b, c]) console.log(col(r, 'ファイル名'), '|', col(r, '要確認の理由') || '（問題なし）');
