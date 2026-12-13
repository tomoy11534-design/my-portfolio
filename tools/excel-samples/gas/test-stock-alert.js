// stock-alert.gs の buildStockMessage を、見本と同じ在庫の表で確かめる
// 使い方：node tools/excel-samples/gas/test-stock-alert.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const code = fs.readFileSync(path.join(__dirname, 'stock-alert.gs'), 'utf8');
const box = { module: { exports: {} } };
vm.runInNewContext(code, box);
const { buildStockMessage } = box.module.exports;

const header = ['商品コード', '商品名', '仕入れ数', '販売数', '在庫数', '発注点', '平均仕入れ単価（円）', '在庫金額（円）', '状態'];
const rows = [header,
  ['P001', 'ステンレス保温ボトル 500ml', '16', '13', '3', '5', '1,219', '3,657', '要発注'],
  ['P003', 'シリコン製 鍋つかみ 2個セット', '15', '7', '8', '5', '700', '5,600', 'OK'],
  ['P005', '珪藻土バスマット', '6', '6', '0', '4', '1,300', '0', '在庫切れ'],
  ['', '', '', '', '', '', '', '', ''],
];
const m = buildStockMessage(rows);
assert.strictEqual(m.subject, '【在庫のお知らせ】要発注 1件・在庫切れ 1件');
assert.ok(m.body.indexOf('【在庫切れ】P005') < m.body.indexOf('【要発注】P001'), '在庫切れが先に並ぶ');
assert.ok(!m.body.includes('P003'), 'OKの商品は入らない');

// 知らせることがないときは null
assert.strictEqual(buildStockMessage([header, rows[2]]), null);

// 列の順番が変わっても動く
const swapped = rows.map((r) => [r[8], ...r.slice(0, 8)]);
assert.strictEqual(buildStockMessage(swapped).subject, m.subject);

// 見出しがないときはエラーで知らせる
assert.throws(() => buildStockMessage([['商品名'], ['x']]), /商品コード/);

console.log('ok 4件のテストが通りました\n---\n' + m.subject + '\n' + m.body);
