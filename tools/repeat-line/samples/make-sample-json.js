// 12/9 にシートで動かした結果を、作品ページの画像のもとにする JSON にまとめる
// 台帳はシートと同じ code.gs の buildLedger で作る（シートの「顧客台帳」と1行ずつ同じことを確かめた）
// 下書きは、シートで Gemini が実際に書いた文をそのまま写した
const fs = require('fs'), path = require('path');
const m = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8'))(m);
const { buildLedger, makeSampleData, RULES } = m.exports;
const today = '2026-12-09';
const d = makeSampleData(today);
const ledger = buildLedger(d.visits, d.messages, d.contacts, today, RULES);
const run2 = [
  ['山本 りな', '山本様\n\nまつげとネイルのサロン ひなたです。\n前回から少し間があきましたが、いかがお過ごしでしょうか。\n前回のまつげエクステから、そろそろ次のメンテナンスの時期かもしれないと思いご連絡しました。\n\nご希望の日時をLINEで送っていただければ、空きを確かめてご連絡します。\n\nサロン ひなた'],
  ['高橋 なお', '高橋様 いつもサロン ひなたをご利用いただきありがとうございます。前回のジェルネイルから少し間があきましたが、いかがお過ごしでしょうか。そろそろ指先のお手入れの時期かもしれないと思い、ご連絡いたしました。ご希望の日時をLINEで送っていただければ、空きを確かめてご連絡しますね。サロン ひなた'],
  ['田中 あや', '田中様いつもありがとうございます。少し間があきましたが、前回のジェルネイルはいかがでしょうか。そろそろ次の時期かもしれないですね。ご希望の日時をLINEで送っていただければ、空きを確かめてご連絡します。サロン ひなた'],
  ['伊藤 さき', '伊藤様、こんにちは！サロン ひなたです。先日はまつげエクステをご利用いただきありがとうございました。少し間があきましたが、そろそろ次の時期かもしれないですね。はじめて来てから60日以内の2回目のご来店は500円引きとなります。ご希望の日時をLINEで送っていただければ、空きを確かめてご連絡します。サロン ひなた']
];
const run1 = [
  ['田中 あや', '前回のジェルネイルから約1週間ほど経ちましたが、指先はいかがでしょうか。', '実際は前回から38日。AIが日数を数えまちがえた'],
  ['伊藤 さき', '先月はまつげエクステをつけてから27日が経ちましたね。', '日数を細かく書いている。2回目の特典（500円引き）にもふれていない']
];
fs.writeFileSync(path.join(__dirname, 'run-2026-12-09.json'), JSON.stringify({ today, ledger, drafts: run2.map(([name, message]) => ({ name, message, reasons: [] })), run1 }, null, 2));
console.log('ok', ledger.length);
