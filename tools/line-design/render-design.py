# LINE公式アカウント（Lステップ・エルメ）のシナリオ設計図の見本を、画像にする
# 架空のヘアサロン「LILAS Hair Salon」で、友だち追加から2回目・3回目の来店までの流れを設計したもの（実際の画面ではない）
import os, subprocess
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)

PAGE = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:36px 40px; background:#f3f7f4; font-family:'Noto Sans JP','Yu Gothic UI',sans-serif; color:#1f2a26; width:1520px; }
  h1 { font-size:30px; margin:0 0 4px; color:#04803a; }
  .sub { font-size:16px; color:#55645d; margin:0 0 20px; }
  .note { display:inline-block; background:#fff2a8; border-radius:6px; padding:2px 10px; font-size:14px; margin-left:6px; }
  .start { background:#06c755; color:#fff; border-radius:12px; padding:12px 18px; font-size:17px; line-height:1.6; }
  .start b { font-size:18px; }
  .arrow { text-align:center; color:#06a84a; font-size:22px; line-height:1; margin:6px 0; }
  .lanes { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; }
  .lane { background:#fff; border-radius:12px; padding:14px 16px; box-shadow:0 3px 10px rgba(20,60,40,.08); }
  .lane h2 { font-size:18px; margin:0 0 2px; }
  .lane .tag { font-size:13px; color:#55645d; margin-bottom:10px; }
  .step { display:grid; grid-template-columns:78px 1fr; gap:8px; padding:7px 0; border-top:1px dashed #d5e2da; font-size:15px; line-height:1.5; }
  .step:first-of-type { border-top:none; }
  .day { font-weight:700; color:#04803a; }
  .stop { margin-top:8px; background:#fdecea; color:#8c1f14; border-radius:8px; padding:6px 10px; font-size:14px; }
  .grid2 { display:grid; grid-template-columns:1.15fr 1fr 1fr; gap:16px; margin-top:16px; }
  .box { background:#fff; border-radius:12px; padding:14px 16px; box-shadow:0 3px 10px rgba(20,60,40,.08); font-size:15px; line-height:1.6; }
  .box h2 { font-size:18px; margin:0 0 8px; }
  table { border-collapse:collapse; width:100%; font-size:14px; }
  td { padding:4px 6px; border-bottom:1px solid #e4ebe7; vertical-align:top; }
  td:first-child { font-weight:700; white-space:nowrap; color:#04803a; }
  .menu { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-top:4px; }
  .menu div { background:#e3f4e6; border-radius:6px; text-align:center; padding:12px 4px; font-weight:700; font-size:14px; }
  .menu div.big { background:#06c755; color:#fff; }
  ul { margin:4px 0 0; padding-left:20px; }
</style></head><body>
<h1>LINE公式アカウント シナリオ設計の見本（ヘアサロン）</h1>
<p class="sub">架空のヘアサロン「LILAS Hair Salon」。友だち追加から、初回の予約・2回目・3回目の来店までの流れを、Lステップやエルメで作る前提で設計した図<span class="note">設計図の見本（実際の配信画面ではありません）</span></p>

<div class="start"><b>友だち追加</b>（店頭のQR／Instagram／ご紹介 → 流入経路のタグ）→ あいさつ ＋ かんたんアンケート2問<br>
「サロンに来たことはありますか？（はじめて／来たことがある）」「気になるメニューは？（カット／カラー／パーマ／トリートメント）」→ 答えでタグをつけ、下の3つに分ける</div>
<div class="arrow">▼</div>

<div class="lanes">
  <div class="lane"><h2>A. まだ来ていない人</h2><div class="tag">タグ：段階＿未来店</div>
    <div class="step"><span class="day">当日</span><span>あいさつのお礼。選んだメニューの料金と所要時間を1枚で</span></div>
    <div class="step"><span class="day">1日後</span><span>よくある質問（駐車場・支払い・キッズスペースなど）</span></div>
    <div class="step"><span class="day">3日後</span><span>初回の予約案内（予約ボタンつき）</span></div>
    <div class="step"><span class="day">7日後</span><span>お客様の声と、スタイリスト紹介</span></div>
    <div class="step"><span class="day">14日後</span><span>最後のひと押し。これ以降は月1回のお知らせだけにする</span></div>
    <div class="stop">止める：予約が入ったら → B へ移す</div>
  </div>
  <div class="lane"><h2>B. 1回来た人</h2><div class="tag">タグ：段階＿1回目</div>
    <div class="step"><span class="day">来店当日</span><span>ご来店のお礼（担当スタイリストの名前入り）</span></div>
    <div class="step"><span class="day">3日後</span><span>おうちでのケアのコツ（メニュー別に出し分け）</span></div>
    <div class="step"><span class="day">21日後</span><span>2回目のご案内（2回目の特典があれば、ここで1回だけ）</span></div>
    <div class="step"><span class="day">45日後</span><span>「そろそろ」のひとこと。押しつけない文にする</span></div>
    <div class="stop">止める：次の予約が入ったら／2回目に来たら → C へ</div>
  </div>
  <div class="lane"><h2>C. 2回以上来た人</h2><div class="tag">タグ：段階＿リピーター／常連（3回以上）</div>
    <div class="step"><span class="day">来店当日</span><span>ご来店のお礼</span></div>
    <div class="step"><span class="day">いつもの間隔</span><span>その人のふだんの来店間隔がたったら「そろそろの時期」</span></div>
    <div class="step"><span class="day">間隔×1.5</span><span>少し間があいた人に、1回だけフォロー</span></div>
    <div class="step"><span class="day">誕生月</span><span>誕生月のメッセージ（アンケートで聞けた人だけ）</span></div>
    <div class="stop">止める：予約あり・LINEでやりとり中・30日以内に配信済み・180日以上来ていない（休眠）</div>
  </div>
</div>

<div class="grid2">
  <div class="box"><h2>タグの設計</h2>
    <table>
      <tr><td>流入経路</td><td>店頭QR／Instagram／ご紹介（どこから友だちが増えたかを見る）</td></tr>
      <tr><td>興味</td><td>カット／カラー／パーマ／トリートメント（配信の出し分け）</td></tr>
      <tr><td>段階</td><td>未来店 → 1回目 → リピーター → 常連 → 休眠（1つだけつく）</td></tr>
      <tr><td>行動</td><td>予約あり／特典を使った／リンクを押した（止める条件・効果測定）</td></tr>
    </table>
  </div>
  <div class="box"><h2>リッチメニュー</h2>
    <div class="menu"><div class="big">予約する</div><div>メニューと料金</div><div>スタイル写真</div><div>よくある質問</div><div>スタッフ紹介</div><div>相談する（チャット）</div></div>
    <div style="font-size:13px;color:#55645d;margin-top:6px">段階でメニューを切りかえる（未来店は「はじめての方へ」を大きく）</div>
  </div>
  <div class="box"><h2>見る数字（月1回）</h2>
    <ul>
      <li>友だち追加 → 初回予約の割合</li>
      <li>1回目 → 2回目に来た割合（いちばん大事）</li>
      <li>配信ごとのリンクを押した割合</li>
      <li>ブロックされた割合（送りすぎていないか）</li>
    </ul>
    <div style="font-size:13px;color:#55645d;margin-top:6px">数字を見て、送る日や文を1つずつ直す</div>
  </div>
</div>
</body></html>'''

hp = os.path.join(WORK, 'line-design.html')
open(hp, 'w', encoding='utf-8').write(PAGE)
png = os.path.join(WORK, 'line-design.png')
subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=6000',
                '--force-device-scale-factor=2', '--window-size=1600,850', f'--screenshot={png}', 'file:///' + hp.replace('\\', '/')],
               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
im = Image.open(png).convert('RGB')
im = im.resize((1800, round(im.height * 1800 / im.width)), Image.LANCZOS)
im.save(os.path.join(ROOT, 'images', 'works', 'line-salon-scenario.webp'), 'WEBP', quality=88)
print(im.size)
