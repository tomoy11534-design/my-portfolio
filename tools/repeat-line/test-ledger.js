// 顧客台帳・声かけの判定・下書きのチェック・LINEのWebhookの読み取り（AIを使わない部分）のテスト
// 動かし方：node tools/repeat-line/test-ledger.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const m = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'code.gs'), 'utf8'))(m);
const { findElapsed, parseLineEvents, daysBetween, addDays, buildLedger, buildPrompt, checkDraft, cannotSend, makeSampleData, SAMPLE_SHOP, RULES } = m.exports;

const shop = SAMPLE_SHOP.map(r => ({ item: r[0], text: r[1] }));

// 日付の計算（年・月またぎ）
assert.strictEqual(daysBetween('2026-11-30', '2026-12-09'), 9);
assert.strictEqual(daysBetween('2025-12-31', '2026-01-01'), 1);
assert.strictEqual(addDays('2026-12-09', -10), '2026-11-29');
assert.strictEqual(addDays('2026-02-28', 1), '2026-03-01');

// 見本の12人：どの日に動かしても、同じ人が同じ状態になる
for (const today of ['2026-12-09', '2027-03-01', '2026-07-15']) {
  const d = makeSampleData(today);
  const L = buildLedger(d.visits, d.messages, d.contacts, today, RULES);
  const by = name => L.find(c => c.name === name);
  assert.strictEqual(L.length, 12, today);

  // 声をかけるのは4人。間があいている人から並ぶ
  assert.deepStrictEqual(L.filter(c => c.contact).map(c => c.name), ['山本 りな', '高橋 なお', '田中 あや', '伊藤 さき'], today);

  assert.strictEqual(by('伊藤 さき').state, '2回目のお声がけ');           // 1回だけ・27日
  assert.strictEqual(by('田中 あや').state, 'そろそろ時期');              // ふだん29日おき・38日
  assert.strictEqual(by('高橋 なお').state, '離れかけ');                  // ふだん30日おき・61日
  assert.strictEqual(by('高橋 なお').interval, 30);
  assert.strictEqual(by('山本 りな').state, '離れかけ');
  assert.strictEqual(by('山本 りな').stage, '常連');
  assert.strictEqual(by('佐藤 みき').state, '順調');
  assert.strictEqual(by('渡辺 ゆい').state, '様子見（はじめて来たばかり）');
  assert.strictEqual(by('加藤 ひろみ').state, '休眠');                    // 210日：声をかけない
  assert.ok(!by('加藤 ひろみ').contact);

  // 声をかけない理由
  assert.ok(by('中村 えみ').reason.includes('2日前にLINEでやりとり'), '2回目待ちでも、やりとり中なら人が返事をする');
  assert.ok(!by('中村 えみ').contact);
  assert.ok(by('吉田 かな').reason.includes('15日前に声をかけた'));
  assert.ok(by('小林 まい').reason.includes('次の予約がある'));
  assert.strictEqual(by('小林 まい').visits, 2, '先の予約は来店回数に入れない');
  assert.ok(by('松本 ゆか').reason.includes('LINEの友だちではない'));
  assert.strictEqual(by('松本 ゆか').state, 'そろそろ時期');

  assert.strictEqual(by('佐藤 みき').total, 6600 * 4);
  assert.strictEqual(by('佐藤 みき').usual, 'まつげパーマ');
}

// 同じ人が別のメニューも受けたとき：いちばん多いメニューが「いつもの」
{
  const v = [
    { date: '2026-10-01', name: 'A', userId: 'U1', menu: 'ジェルネイル', amount: 5500 },
    { date: '2026-10-29', name: 'A', userId: 'U1', menu: 'まつげパーマ', amount: 6600 },
    { date: '2026-11-26', name: 'A', userId: 'U1', menu: 'ジェルネイル', amount: 5500 }
  ];
  const c = buildLedger(v, [], [], '2026-12-09', RULES)[0];
  assert.strictEqual(c.usual, 'ジェルネイル');
  assert.strictEqual(c.interval, 28);
  assert.strictEqual(c.state, '順調');
  // 予約だけで、まだ一度も来ていない人は台帳に入れない
  assert.strictEqual(buildLedger([{ date: '2026-12-20', name: 'B', userId: 'U2', menu: 'x', amount: 0 }], [], [], '2026-12-09', RULES).length, 0);
}

// 下書きのチェック
{
  const today = '2026-12-09';
  const d = makeSampleData(today);
  const L = buildLedger(d.visits, d.messages, d.contacts, today, RULES);
  const ito = L.find(c => c.name === '伊藤 さき');   // 1回だけ来た人（2回目の特典の対象）
  const tanaka = L.find(c => c.name === '田中 あや'); // 常連に近い人（特典の対象ではない）

  const good = '田中様\nいつもありがとうございます。前回のジェルネイルから少したちましたが、いかがでしょうか。ご希望の日時をLINEで送っていただければ、空きを確かめてご連絡します。\nサロン ひなた';
  assert.deepStrictEqual(checkDraft(good, tanaka, shop), []);

  // 2回目の人に、お店の決まりどおりの500円引き → OK
  assert.deepStrictEqual(checkDraft('伊藤様\n先日はありがとうございました。2回目のご来店は500円引きです。ご希望の日時を送っていただければ、空きを確かめてご連絡します。', ito, shop), []);
  // 2回目でない人に割引 → 黄色
  assert.ok(checkDraft('田中様\n今なら500円引きでご案内できます。', tanaka, shop).some(r => r.includes('2回目のお客様だけ')));
  // お店の情報にない金額・特典
  assert.ok(checkDraft('伊藤様\n2回目は1,000円引きです。', ito, shop).some(r => r.includes('1,000円') && r.includes('作り話')));
  assert.ok(checkDraft('伊藤様\n2回目は10%オフです。', ito, shop).some(r => r.includes('お店の情報にない特典')));
  // 予約を決めてしまう
  assert.ok(checkDraft('田中様\n土曜の14時でお取りしております。', tanaka, shop).some(r => r.includes('予約を決めてしまう')));
  // 間があいたことを責めるように読める
  assert.ok(checkDraft('田中様\n38日もご来店がありませんが、いかがですか。', tanaka, shop).some(r => r.includes('間があいた')));
  assert.ok(checkDraft('田中様\nしばらくお見えになっていませんね。', tanaka, shop).some(r => r.includes('間があいた')));
  // 経った日数の数えまちがい（1回目に動かしたとき、AIが38日を「約1週間ほど経ちました」と書いた）
  assert.deepStrictEqual(findElapsed('前回のジェルネイルから約1週間ほど経ちましたが'), [7]);
  assert.deepStrictEqual(findElapsed('つけてから27日が経ちましたね'), [27]);
  assert.deepStrictEqual(findElapsed('二か月ぶりですね'), [60]);
  assert.deepStrictEqual(findElapsed('3〜4週間くらいがおすすめの間隔です'), [], 'おすすめの間隔は、経った日数ではない');
  assert.ok(checkDraft('田中様\n前回のジェルネイルから約1週間ほど経ちましたが、いかがでしょうか。', tanaka, shop).some(r => r.includes('実際は前回から38日')));
  assert.ok(!checkDraft('伊藤様\nつけてから27日が経ちましたね。', ito, shop).some(r => r.includes('数えまちがい')), '正しい日数なら知らせない');
  assert.ok(checkDraft('田中様\n1か月ほど経ちましたが', tanaka, shop).every(r => !r.includes('数えまちがい')), '38日を「1か月ほど」は許す');

  // 指示の言葉・名前・長さ・空
  assert.ok(checkDraft('田中様\n【お店の情報】によると…', tanaka, shop).some(r => r.includes('指示の言葉')));
  assert.ok(checkDraft('こんにちは。また来てね。', tanaka, shop).some(r => r.includes('お名前')));
  assert.ok(checkDraft('田中様\n' + 'あ'.repeat(260), tanaka, shop).some(r => r.includes('長い')));
  assert.deepStrictEqual(checkDraft('  ', tanaka, shop), ['下書きがない']);

  // AIへの指示に、お客様の来店の様子とお店の情報が入っている
  const p = buildPrompt(tanaka, shop, 'サロン ひなた', 'サロン ひなた');
  assert.ok(p.includes('田中様') && p.includes('ジェルネイル') && p.includes('500円引き') && p.includes('予約は決めない'));
}

// 送ってよいか
assert.ok(cannotSend('U-sample-01', 'こんにちは', true).includes('見本のID'));
assert.ok(cannotSend('U' + 'a'.repeat(32), 'こんにちは', false).includes('トークン'));
assert.strictEqual(cannotSend('U' + '0123456789abcdef'.repeat(2), 'こんにちは', true), '');
assert.strictEqual(cannotSend('U' + 'a'.repeat(32), '', true), '下書きが空');

// LINEのWebhook（LINEの説明書にある形）から、メッセージ・友だち追加を取り出す
{
  const body = JSON.stringify({
    destination: 'Uxxxxxxxx',
    events: [
      { type: 'message', timestamp: 1796779291000, source: { type: 'user', userId: 'U' + 'a'.repeat(32) }, replyToken: 'r1',
        message: { id: '1', type: 'text', text: '土曜の午後は空いていますか？' } },
      { type: 'message', timestamp: 1796779292000, source: { type: 'user', userId: 'U' + 'b'.repeat(32) }, message: { id: '2', type: 'image' } },
      { type: 'follow', timestamp: 1796779293000, source: { type: 'user', userId: 'U' + 'c'.repeat(32) } },
      { type: 'message', timestamp: 1796779294000, source: { type: 'group', groupId: 'C1' }, message: { type: 'text', text: 'グループ' } },
      { type: 'read', timestamp: 1796779295000, source: { type: 'user', userId: 'U' + 'd'.repeat(32) } }
    ]
  });
  const rows = parseLineEvents(body);
  assert.deepStrictEqual(rows.map(r => [r.type, r.text]), [['メッセージ', '土曜の午後は空いていますか？'], ['メッセージ', '（image）'], ['友だち追加', '']]);
  assert.strictEqual(rows[0].at.getTime(), 1796779291000);
  assert.deepStrictEqual(parseLineEvents('こわれたJSON'), []);
  assert.deepStrictEqual(parseLineEvents(JSON.stringify({ events: [] })), [], 'LINEの「接続確認」は中身が空');
}

console.log('すべて合格');
