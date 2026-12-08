// buildRow（AIの答えを、シートの行と「要確認」に変える部分）のテスト
const assert = require('assert');
const fs = require('fs');
const m = { exports: {} };
new Function('module', fs.readFileSync(require('path').join(__dirname, 'code.gs'), 'utf8'))(m);
const { buildRow, buildPrompt, findAmounts, findTimes, makeSampleInquiries, SAMPLE_SHOP, COLUMNS } = m.exports;

const shop = SAMPLE_SHOP.map(r => ({ item: r[0], text: r[1] }));
const now = new Date('2026-12-08T10:00:00+09:00');
const inq = makeSampleInquiries('2026-12-08').map(r => ({ receivedAt: r[0], from: r[1], subject: r[2], body: r[3] }));
const col = name => COLUMNS.indexOf(name);

// 金額・時刻の取り出し
assert.deepStrictEqual(findAmounts('6,600円と5,500円'), [6600, 5500]);
assert.deepStrictEqual(findTimes('10:00〜19:00、14時に'), ['10:00', '19:00', '14:00']);
assert.deepStrictEqual(findTimes('約60分・2時間'), [], '「2時間」は時刻ではない');

// 1. 予約の変更（明日14時 → 土曜）：お店の情報どおりの下書きなら、要確認はなし
let r = buildRow({ category: '予約・変更', urgency: '中', summary: '明日14時の予約を土曜に変えたい',
  reply_draft: '佐藤様\nご連絡ありがとうございます。土曜日の14時に変更できるか確認いたします。ご予約の変更は前日の18:00までに承っております。\nサロン ひなた　受付',
  used_items: ['予約の変更'], unknown_points: [], needs_human: false }, inq[0], shop, now);
assert.deepStrictEqual(r.reasons, [], '問題がなければ要確認なし');
assert.strictEqual(r.values[col('確認済み')], false);

// 2. 料金：お店の料金を足した合計（6,600＋5,500＝12,100円）は作り話ではない
r = buildRow({ category: '料金・メニュー', urgency: '低', summary: 'パーマとネイルの同時の料金と時間',
  reply_draft: '田中様\nまつげパーマ6,600円とジェルネイル5,500円で、合計12,100円です。同時の施術は土日のみです。',
  used_items: ['まつげパーマ', 'ジェルネイル', '同時の施術'], unknown_points: [], needs_human: false }, inq[1], shop, now);
assert.deepStrictEqual(r.reasons, []);

// 3. 作り話：お店の情報にない金額が下書きに入ったら黄色
r = buildRow({ category: '料金・メニュー', urgency: '低', summary: '料金',
  reply_draft: '田中様\nセットで10,000円になります。', used_items: ['まつげパーマ'], unknown_points: [], needs_human: false }, inq[1], shop, now);
assert.ok(r.reasons.some(x => x.includes('10,000円') && x.includes('作り話')));
assert.ok(r.flagCols.includes('返事の下書き'));

// 4. クレーム（ネイルが3日で取れた）：急ぎ度が低いと黄色、人が必ず読む
r = buildRow({ category: 'クレーム・トラブル', urgency: '中', summary: 'ネイルが3日で取れた',
  reply_draft: '高橋様\n7日以内でしたら無料でお直しいたします。', used_items: ['ネイルのお直し'], unknown_points: [], needs_human: true }, inq[2], shop, now);
assert.ok(r.reasons.some(x => x.includes('クレームなのに')));
assert.ok(r.reasons.some(x => x.includes('取れ')), '本文の「取れてしまいました」は急ぎの言葉');
assert.ok(r.reasons.some(x => x.includes('人が必ず読んで')));
assert.strictEqual(r.urgent, false);

// 5. 当日のキャンセル：急ぎ度「高」なら急ぎの指摘はなし。当日キャンセル料（50%＝3,300円）は計算した金額なので黄色
r = buildRow({ category: 'キャンセル', urgency: '高', summary: '本日16時の予約を体調不良でキャンセル',
  reply_draft: '伊藤様\nお大事になさってください。当日のキャンセルは施術料金の50%（3,300円）となります。',
  used_items: ['キャンセル'], unknown_points: [], needs_human: false }, inq[3], shop, now);
assert.ok(!r.reasons.some(x => x.includes('急ぎの言葉')));
assert.ok(r.reasons.some(x => x.includes('3,300円')), '計算した金額は人が確かめる');
assert.strictEqual(r.urgent, true);

// 6. 営業メール：返事はいらない
r = buildRow({ category: '営業・宣伝', urgency: '低', summary: '検索対策の営業', reply_draft: null,
  used_items: [], unknown_points: [], needs_human: false }, inq[5], shop, now);
assert.deepStrictEqual(r.reasons, []);
r = buildRow({ category: '営業・宣伝', urgency: '低', summary: '営業', reply_draft: 'ご案内ありがとうございます。',
  used_items: [], unknown_points: [], needs_human: false }, inq[5], shop, now);
assert.ok(r.reasons.some(x => x.includes('返事はいらない候補')));

// 7. お店の情報にないこと（妊娠中）：確かめてから返事
r = buildRow({ category: 'その他', urgency: '中', summary: '妊娠中のまつげパーマ',
  reply_draft: '山本様\n確認してあらためてご連絡します。', used_items: [], unknown_points: ['妊娠中の施術の可否'], needs_human: true }, inq[6], shop, now);
assert.ok(r.reasons.some(x => x.includes('お店の情報にないことを聞かれている：妊娠中')));
assert.ok(r.flagCols.includes('要約'));

// 8. 下書きがない・お店の情報にない項目を使った・知らない時刻
r = buildRow({ category: 'お店について', urgency: '低', summary: '駐車場', reply_draft: '',
  used_items: ['駐車場'], unknown_points: [], needs_human: false }, inq[4], shop, now);
assert.ok(r.reasons.some(x => x.includes('返事の下書きがない')));
r = buildRow({ category: 'お店について', urgency: '低', summary: '駐車場',
  reply_draft: '渡辺様\n駐車場は2台です。21:00まで開いています。', used_items: ['駐車場', '営業日'], unknown_points: [], needs_human: false }, inq[4], shop, now);
assert.ok(r.reasons.some(x => x.includes('21:00')));
assert.ok(r.reasons.some(x => x.includes('営業日')));

// 実際に動かしたときに出た2つ：予約を決めてしまう／指示の言葉が返事に出る
r = buildRow({ category: '予約・変更', urgency: '高', summary: '予約の変更',
  reply_draft: '佐藤様\n今週土曜日の14時に変更いたしましたので、ご来店をお待ちしております。',
  used_items: ['予約の変更'], unknown_points: [], needs_human: false }, inq[0], shop, now);
assert.ok(r.reasons.some(x => x.includes('予約を決めてしまう') && x.includes('変更いたしました')));
r = buildRow({ category: 'その他', urgency: '中', summary: '妊娠中',
  reply_draft: '山本様\n【お店の情報】に記載がないため、確認してあらためてご連絡いたします。',
  used_items: [], unknown_points: ['妊娠中の施術'], needs_human: true }, inq[6], shop, now);
assert.ok(r.reasons.some(x => x.includes('AIへの指示の言葉')));
r = buildRow({ category: '予約・変更', urgency: '高', summary: '予約の変更',
  reply_draft: '佐藤様\n土曜日14時の空きを確認して、あらためてご連絡いたします。',
  used_items: ['予約の変更'], unknown_points: [], needs_human: false }, inq[0], shop, now);
assert.deepStrictEqual(r.reasons, [], '「確認して連絡します」なら問題なし');

// 2回目に動かしたとき：AIが使った項目を「項目名：中身」の形で返した → 項目名だけを見る
r = buildRow({ category: '料金・メニュー', urgency: '中', summary: '料金',
  reply_draft: '田中様\nまつげパーマは6,600円です。',
  used_items: ['まつげパーマ：6,600円（約60分）', '同時の施術：まつげとネイルの同時施術は、スタッフ2名がそろう土日のみ'], unknown_points: [], needs_human: false }, inq[1], shop, now);
assert.deepStrictEqual(r.reasons, []);
assert.strictEqual(r.values[col('使ったお店の情報')], 'まつげパーマ、同時の施術');

// AIへの指示に、お店の情報と「書いていないことは書かない」が入っている
assert.ok(buildPrompt(inq[0], shop, '', '').includes('空きを確認して、あらためてご連絡します'));
const p = buildPrompt(inq[0], shop, 'サロン ひなた', 'サロン ひなた　受付');
assert.ok(p.includes('キャンセル：前日までは無料'));
assert.ok(p.includes('書いていないことは、決して自分で考えて書かない'));
assert.ok(p.includes('明日14時'));

console.log('OK: すべてのテストに通りました');
