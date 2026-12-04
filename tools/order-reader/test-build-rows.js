// buildRows（AIの答えをシートの行と「要確認」に変える部分）のテスト
// 見本の注文書A・B・Cを、AIが正しく読めたと仮定した答えで試す
const assert = require('assert');
const fs = require('fs');
const path = require('path').join(__dirname, 'code.gs');
const m = { exports: {} };
new Function('module', fs.readFileSync(path, 'utf8'))(m);
const { buildRows, COLUMNS } = m.exports;
const col = (row, name) => row.values[COLUMNS.indexOf(name)];
const now = new Date('2026-12-04T19:00:00');

// A：No.3 の金額が「4×9,200=36,800」ではなく 38,800 と書かれている
const a = buildRows({
  customer: '株式会社みなと造船 配管課', order_no: 'MN-2612-0418', order_date: '2026-12-02', due_date: '2026-12-18',
  notes: 'No.3 は耐圧試験の成績書を添付', total_amount: 152400,
  items: [
    { no: 1, description: '配管 90°曲げ加工', size: '50A', material: 'SGP', length_mm: 1200, quantity: 12, unit_price: 3800, amount: 45600, unclear_fields: [] },
    { no: 2, description: '配管 45°曲げ加工', size: '65A', material: 'STPG', length_mm: 850, quantity: 8, unit_price: 4500, amount: 36000, unclear_fields: [] },
    { no: 3, description: 'フランジ溶接', size: '100A', material: 'SUS304', length_mm: 600, quantity: 4, unit_price: 9200, amount: 38800, unclear_fields: [] },
    { no: 4, description: '枝管 取り付け', size: '25A', material: 'SGP', length_mm: 300, quantity: 20, unit_price: 1600, amount: 32000, unclear_fields: [] }
  ]
}, 'sample-a.pdf', now);
assert.strictEqual(a.length, 4);
assert.strictEqual(col(a[0], '要確認の理由'), '', '1行目は問題なし');
assert.ok(col(a[2], '要確認の理由').includes('36800') && a[2].flagCols.includes('金額(円)'), '3行目は金額のずれを指摘');
assert.strictEqual(a[1].flagCols.length, 0);
assert.strictEqual(col(a[0], '備考'), 'No.3 は耐圧試験の成績書を添付', '備考は1行目にだけ入れる');

// B：単価が「前回と同じ」で書かれていない
const b = buildRows({
  customer: '有限会社さくら設備工業 工務部', order_no: 'SK-0912', order_date: '2026-12-03', due_date: '2026-12-22',
  notes: '単価は前回と同じ', total_amount: null,
  items: [
    { description: '曲げ 90° 両端開先', size: '80A', material: 'SGP-白', length_mm: 1500, quantity: 6, unit: '本', unit_price: null, amount: null, unclear_fields: [] },
    { description: 'ソケット溶接', size: '40A', material: 'SUS304', length_mm: null, quantity: 10, unit: '個', unit_price: null, amount: null, remarks: '至急', unclear_fields: [] }
  ]
}, 'sample-b.pdf', now);
assert.ok(b.every(r => r.reasons.includes('単価が書かれていない')));
assert.strictEqual(col(b[0], 'No'), 1, 'No がないときは上から番号を振る');
assert.strictEqual(col(b[1], '長さ(mm)'), '', '寸法なしは空欄');

// C：手書き。①の数量がかすれている。納期の年がない
const c = buildRows({
  customer: '港南マリン 小川', order_no: null, order_date: '2026-12-04', due_date: '2026-12-20', notes: '③は前回と同じ角度でOK',
  items: [
    { no: 1, description: '90°曲げ', size: '50A', material: 'SGP', length_mm: 900, quantity: 15, unit: '本', unit_price: null, amount: null, unclear_fields: ['quantity'] },
    { no: 2, description: 'まっすぐ切断のみ', size: '32A', material: 'SGP', length_mm: 2000, quantity: 30, unit: '本', unit_price: null, amount: null, unclear_fields: [] }
  ]
}, 'sample-c-photo.jpg', now);
assert.ok(col(c[0], '要確認の理由').includes('数量が読みにくい') && c[0].flagCols.includes('数量'));
assert.ok(!c[1].flagCols.includes('数量'));

// 納期も依頼元も読めない書類
const d = buildRows({ customer: null, due_date: null, items: [{ description: '切断', quantity: null, unit_price: 100, amount: 100 }] }, 'x.png', now);
assert.ok(d[0].reasons.includes('納期が読み取れない') && d[0].reasons.includes('数量がない'));
assert.ok(d[0].flagCols.includes('納期') && d[0].flagCols.includes('依頼元'));

// 合計金額が明細と合わない書類
const e = buildRows({ customer: 'X', due_date: '2026-12-01', total_amount: 999, items: [{ description: 'a', quantity: 1, unit_price: 100, amount: 100 }] }, 'y.pdf', now);
assert.ok(e[0].reasons.some(r => r.startsWith('合計金額')));

// 明細が0件なら行は作らない
assert.strictEqual(buildRows({ items: [] }, 'z.pdf', now).length, 0);

console.log('OK: すべてのテストに通りました');
for (const r of [...a, ...b, ...c]) console.log(col(r, 'ファイル名'), col(r, 'No'), '|', col(r, '要確認の理由') || '（問題なし）');
