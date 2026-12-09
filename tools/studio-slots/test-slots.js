// 撮影スタジオの空き確認：カレンダーを使わない部分（予定の読み取りと候補の探し方）のテスト
// 動かし方：node tools/studio-slots/test-slots.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const m = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'code.gs'), 'utf8'))(m);
const { toMin, fmt, parseBooking, parseStaffEntry, parseMainAllDay, findSlots, planFromRow, SAMPLE_PLANS, SAMPLE_DAYS } = m.exports;

// 見本の1日を、GASの readDay_ と同じ形にする（カレンダーの代わり）
function sampleDay(i) {
  const d = SAMPLE_DAYS[i];
  const dow = new Date(d.date[0], d.date[1], d.date[2]).getDay();
  const day = { weekendOrHoliday: dow === 0 || dow === 6, bookings: [], studioBlocks: [], off: [], staff: [], warnings: [] };
  d.main.forEach(([title, a, z, desc]) => {
    if (/^スタジオ両方使/.test(title)) day.studioBlocks.push({ from: toMin(a), to: toMin(z) });
    else day.bookings.push(parseBooking(title, toMin(a), toMin(z), desc));
  });
  d.allDay.forEach(t => { const x = parseMainAllDay(t); if (x && x.type === '休み') day.off.push(x.name); });
  d.staff.forEach(t => {
    const e = parseStaffEntry(t);
    if (!e.ok) day.warnings.push('外注スタッフ「' + t + '」：書き方が読めない（候補から外した）');
    day.staff.push(e);
  });
  return day;
}
const plan = name => planFromRow(SAMPLE_PLANS.find(r => r[0] === name).map(String));
const starts = r => r.slots.map(x => fmt(x.start));

// 時刻
assert.strictEqual(toMin('9:05'), 545);
assert.strictEqual(fmt(930), '15:30');

// 本体の予定の備考を読む
const b = parseBooking('(スタ和装)中島', 600, 810, '支度部屋：3\nスタジオ：クラシック 12:00-13:00\n担当：カメラ 小林、ヘアメイク 加藤、着付け 高橋');
assert.strictEqual(b.room, 3);
assert.deepStrictEqual(b.studio, { kind: 'クラシック', from: 720, to: 780 });
assert.deepStrictEqual(b.staff.map(p => p.role + p.name), ['カメラ小林', 'ヘアメイク加藤', '着付け高橋']);

// 外注スタッフの書き方を読む
assert.deepStrictEqual(parseStaffEntry('●カメラ 山口'), { ok: true, role: 'カメラ', name: '山口', from: 0, to: 1440, done: false, raw: '●カメラ 山口' });
assert.strictEqual(parseStaffEntry('カメラ 小林 〜15:00').to, 900);
assert.strictEqual(parseStaffEntry('ヘアメイク 渡辺 15:00〜').from, 900);
assert.strictEqual(parseStaffEntry('ヘアメイク 渡辺 済').done, true);
assert.strictEqual(parseStaffEntry('ヘアメイク 森 夕方から').ok, false);   // 読めない書き方は、勝手に空きとしない
assert.deepStrictEqual(parseMainAllDay('吉田休み'), { type: '休み', name: '吉田' });
assert.deepStrictEqual(parseMainAllDay('伊藤早出'), { type: '早出', name: '伊藤' });

// ===== 12/19（土）スタジオ撮影（洋装）：所要3時間、支度から90分後にスタジオ60分 =====
{
  const r = findSlots(plan('スタジオ撮影（洋装）'), sampleDay(0));
  // 11:00・12:00〜13:00 はスタジオがない（モダン13-14・クラシック12-13・両方14-15が埋まっている）
  assert.deepStrictEqual(starts(r), ['10:00', '10:30', '11:30', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00']);
  assert.strictEqual(r.reasons['スタジオが空いていない'], 4);
  const at = t => r.slots.find(x => fmt(x.start) === t);
  // 10:00 は支度部屋1・3が使われているので2。スタジオはモダン（クラシックは12時から埋まる）
  assert.strictEqual(at('10:00').room, 2);
  assert.strictEqual(at('10:00').studio, 'モダン 11:30-12:30');
  // 田中・鈴木は11〜16時の撮影の担当なので外れる。カメラは、その日まだ担当がない山口を先に出す
  // 渡辺は「済」だが、夜の担当（15:30〜）までなら入れる
  assert.deepStrictEqual(at('10:00').team, { 'カメラ': ['山口'], 'ヘアメイク': ['渡辺'] });
  // カレンダーの並び順が変わっても、同じ人が出る
  const shuffled = sampleDay(0); shuffled.staff.reverse();
  assert.deepStrictEqual(findSlots(plan('スタジオ撮影（洋装）'), shuffled).slots[0].team, at('10:00').team);
  // 11:30 はモダンが13時から埋まるので、空いたクラシックを使う
  assert.strictEqual(at('11:30').studio, 'クラシック 13:00-14:00');
  // 13:30〜16:30：伊藤・渡辺は夜の撮影と重なる。小林は15時までなので外れ、山口になる。部屋は1〜3が埋まり4
  assert.deepStrictEqual(at('13:30').team, { 'カメラ': ['山口'], 'ヘアメイク': ['加藤'] });
  assert.strictEqual(at('13:30').room, 4);
  // 休みの吉田、読めない書き方の森は、どの候補にも出ない
  assert.ok(r.slots.every(x => !x.team['ヘアメイク'].includes('吉田') && !x.team['ヘアメイク'].includes('森')));
  // 注意：森の書き方が読めない／松井は「済」なのに本体に担当がない
  assert.ok(r.warnings.some(w => w.includes('ヘアメイク 森 夕方から')));
  assert.ok(r.warnings.some(w => w.includes('着付け 松井') && w.includes('済')));
}

// 12/19 セルフフォト（和装）：両方のスタジオが要るので、12〜15時を避けて14:00開始から
{
  const r = findSlots(plan('セルフフォト（和装・着付けあり）'), sampleDay(0));
  assert.strictEqual(starts(r)[0], '14:00');
  assert.strictEqual(r.slots[0].studio, '両方 15:00-16:30');
  assert.strictEqual(r.slots[0].room, 3);                     // 3は13:30に空き、30分空けて14:00から使える
  assert.deepStrictEqual(r.slots[0].team, { '着付け': ['高橋'] });
}

// 12/19（土）平日限定のプランは、候補を出さない
{
  const r = findSlots(plan('平日限定 スタジオ撮影（洋装）'), sampleDay(0));
  assert.strictEqual(r.slots.length, 0);
  assert.ok(r.reasons['土日祝は受けないプラン']);
}

// ===== 12/21（月）支度部屋が4つとも昼に埋まっている =====
{
  const r = findSlots(plan('スタジオ撮影（洋装）'), sampleDay(1));
  // 部屋3が14:30に空き、30分空けて15:00から。それより前は部屋が理由で出ない
  assert.strictEqual(starts(r)[0], '15:00');
  assert.strictEqual(r.slots[0].room, 3);
  assert.ok(r.reasons['支度部屋が空いていない'] >= 10);
  // 平日なので平日限定のプランも出る
  assert.ok(findSlots(plan('平日限定 スタジオ撮影（洋装）'), sampleDay(1)).slots.length > 0);
}

// ===== 12/22（火）渡辺は15時から入れる =====
{
  const r = findSlots(plan('スタジオ撮影（洋装）'), sampleDay(2));
  const at = t => r.slots.find(x => fmt(x.start) === t);
  // 10:00〜13:00：鈴木は13時からの撮影と重なり、渡辺はまだ入れない → ヘアメイクが足りない
  assert.ok(!at('10:30'));
  assert.ok(r.reasons['ヘアメイクが足りない'] > 0);
  // 15:00〜18:00 は渡辺が入れる
  assert.deepStrictEqual(at('15:00').team['ヘアメイク'], ['渡辺']);
  // 早出は候補から外す理由にしない
  assert.ok(r.slots.some(x => x.team['カメラ'].includes('伊藤')));
}

// 夜ロケは15:30開始だけ
{
  const r = findSlots(plan('東京駅ロケ（夜・洋装）'), sampleDay(2));
  assert.deepStrictEqual(starts(r), ['15:30']);
  assert.strictEqual(r.slots[0].studio, null);
}

console.log('すべてのテストが通りました');
