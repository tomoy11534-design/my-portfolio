// buildDigest・formatMessage（日報のまとめを作る部分）のテスト
const assert = require('assert');
const fs = require('fs');
const m = { exports: {} };
new Function('module', fs.readFileSync(require('path').join(__dirname, 'code.gs'), 'utf8'))(m);
const { buildDigest, formatMessage, makeSampleRows, addDays, SAMPLE_STORES, FORM_COLUMNS } = m.exports;

// 見本データ（前日＝2026-12-04）を、シートから読んだのと同じ形にする
const toObj = r => Object.fromEntries(FORM_COLUMNS.map((h, i) => [h, r[i]]));
const rows = makeSampleRows('2026-12-04').map(toObj);
const d = buildDigest(rows, SAMPLE_STORES, { date: '2026-12-04', dropPct: 20 });

assert.strictEqual(addDays('2026-12-04', -7), '2026-11-27');
assert.strictEqual(d.weekday, '金', '2026-12-04 は金曜日');
assert.strictEqual(d.storeCount, 12);
assert.strictEqual(d.reportedCount, 11, '港町店の日報がない');
assert.deepStrictEqual(d.missing, ['港町店']);
assert.deepStrictEqual(d.drops.map(x => x.store), ['駅前店'], '下がったのは駅前店だけ');
assert.ok(d.drops[0].change <= -30);
assert.deepStrictEqual(d.dups, [{ store: '本町店', count: 2 }], '本町店の二重送信');
// 二重送信は「あとの回答」で集計する
const honmachi = d.byStore.find(x => x.store === '本町店');
const later = rows.filter(r => r['店舗名'] === '本町店' && r['日付'] === '2026-12-04').sort((a, b) => a['タイムスタンプ'] < b['タイムスタンプ'] ? 1 : -1)[0];
assert.strictEqual(honmachi.sales, later['売上(円)']);
assert.strictEqual(d.comments.length, 3, '現場の声は3店舗');
// 合計は日報が来た11店舗の合計
assert.strictEqual(d.total, d.byStore.filter(x => x.sales != null).reduce((a, x) => a + x.sales, 0));

// 先週との合計の比べは、両方の日に日報がある店舗だけで行う（港町店は前日に日報がないので、先週の分も入れない）
const both = d.byStore.filter(x => x.sales != null && x.prevSales != null);
assert.strictEqual(both.length, 11, '両方の日に日報があるのは11店舗');
assert.ok(!both.some(x => x.store === '港町店'), '港町店は比べに入れない');
const bothNow = both.reduce((a, x) => a + x.sales, 0), bothPrev = both.reduce((a, x) => a + x.prevSales, 0);
assert.strictEqual(d.totalChange, Math.round((bothNow - bothPrev) / bothPrev * 100));
// 来ていない店舗の分まで先週の合計に入れると、合計が大きく下がったように見えてしまう（その形になっていないことを確かめる）
const allPrev = d.byStore.filter(x => x.prevSales != null).reduce((a, x) => a + x.prevSales, 0);
assert.notStrictEqual(d.totalChange, Math.round((d.total - allPrev) / allPrev * 100));

const text = formatMessage(d, null);
assert.ok(text.includes('*【日報まとめ】12/4（金）*'));
assert.ok(text.includes('日報 11／12店舗'));
assert.ok(text.includes('・日報が来ていない：港町店'));
assert.ok(text.includes('同じ日の日報が2回：本町店'));
assert.ok(text.includes('・港町店：日報なし'));

// AIの要約があればそれを使う
assert.ok(formatMessage(d, '・桜台店：レシート用紙の補充').includes('（AIで要約）'));

// 店舗一覧にない名前・何も問題がない日
const e = buildDigest([
  { 'タイムスタンプ': '2026-12-04 21:00:00', '店舗名': 'A店', '日付': '2026-12-04', '売上(円)': 1000, '客数': 1 },
  { 'タイムスタンプ': '2026-12-04 21:00:00', '店舗名': 'Z店', '日付': '2026-12-04', '売上(円)': 500, '客数': 1 }
], ['A店'], { date: '2026-12-04' });
assert.deepStrictEqual(e.unknownStores, ['Z店']);
assert.strictEqual(e.total, 1000, '一覧にない店舗は合計に入れない');
assert.ok(formatMessage(buildDigest([{ 'タイムスタンプ': 'x', '店舗名': 'A店', '日付': '2026-12-04', '売上(円)': 1000, '客数': 1 }], ['A店'], { date: '2026-12-04' }), null).includes('・なし'));

console.log('OK: すべてのテストに通りました\n');
console.log(text);
