# ココナラ出品用の画像（1220×1240）を作る。出力先は 自己紹介/添付用/（Git対象外）
# 先に render-shots.py を動かして、work/ に画面の写真を作っておく
import os, subprocess
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
OUT = os.path.join(ROOT, '自己紹介', '添付用')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

HEAD = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@500;800&display=swap" rel="stylesheet">
<style>
  html, body { margin:0; width:1220px; height:1240px; overflow:hidden; }
  body { background:#eef5fa; font-family:'M PLUS Rounded 1c',sans-serif; color:#1f2a33; box-sizing:border-box; padding:80px; position:relative; }
  .pill { display:inline-block; background:#2f6fa3; color:#fff; font-size:40px; font-weight:800; padding:14px 36px; border-radius:60px; }
  h1 { font-size:88px; line-height:1.28; margin:36px 0 0; font-weight:800; letter-spacing:.02em; }
  .mark { background:linear-gradient(transparent 62%, #ffd84d 62%); }
  .lead { font-size:40px; font-weight:800; margin:36px 0 30px; line-height:1.5; }
  .note { font-size:28px; color:#55626b; }
  .box { margin-top:40px; background:#fff; border:4px solid #d3e0ea; border-radius:30px; padding:20px 34px; }
  .dept { display:flex; justify-content:space-between; align-items:center; padding:18px 0; font-size:48px; font-weight:800; }
  .dept + .dept { border-top:3px solid #e3ebf1; }
  .badge { color:#fff; font-size:42px; padding:12px 40px; border-radius:60px; min-width:300px; text-align:center; }
  .konzatsu { background:#c8412f; } .yaya { background:#d99a00; } .aki { background:#2e8b57; }
  .foot { position:absolute; left:80px; right:80px; bottom:70px; display:flex; justify-content:space-between; align-items:flex-end; }
  .checks { font-size:42px; font-weight:800; line-height:1.75; }
  .checks span { color:#2f6fa3; margin-right:14px; font-weight:500; }
  .price { font-size:132px; font-weight:800; color:#245a86; line-height:1; }
  .price small { font-size:50px; }
</style></head><body>'''


def shot(name, page):
    hp = os.path.join(WORK, name + '.html')
    open(hp, 'w', encoding='utf-8').write(page)
    png = os.path.join(WORK, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=6000',
                    '--allow-file-access-from-files', '--window-size=1220,1240', f'--screenshot={png}',
                    'file:///' + hp.replace('\\', '/')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    return png


# 1枚目：サムネイル
THUMB = HEAD + '''
<div class="pill">病院・お店の混雑状況</div>
<h1>いまの<span class="mark">混み具合</span>を<br>スマホで見られる<br>仕組みを作ります</h1>
<div class="box">
  <div class="dept"><span>内科</span><span class="badge konzatsu">混雑しています</span></div>
  <div class="dept"><span>小児科</span><span class="badge yaya">やや混雑</span></div>
</div>
<div class="foot">
  <div class="checks"><div><span>✓</span>受付はボタンを押すだけ</div><div><span>✓</span>月々の費用0円</div></div>
  <div class="price">5,000<small>円〜</small></div>
</div>
</body></html>'''
Image.open(shot('coconala-thumb-clinic', THUMB)).convert('RGB').save(os.path.join(OUT, 'coconala-thumb-clinic.png'))

# 2枚目：患者さんが見る画面（受付中・昼休み・休診日）
phones = ''.join(
    f'<figure><img src="{n}-cut.png"><figcaption>{c}</figcaption></figure>'
    for n, c in [('p-busy', '受付中'), ('p-lunch', '昼休み'), ('p-sunday', '休診日')])
PAGE2 = HEAD + '''<style>.row{display:flex;gap:24px;margin-top:10px}
figure{margin:0;flex:1;text-align:center}figure img{width:100%;height:auto;border:6px solid #1f2a33;border-radius:26px;display:block;background:#fff}
figcaption{font-size:36px;font-weight:800;margin-top:14px}</style>
<div class="pill">患者さんが見る画面（見本）</div>
<p class="lead">受付時間外や休診日は、押し忘れても<br><span class="mark">自動で「受付終了」</span>になります。</p>
<div class="row">''' + phones + '''</div>
<p class="note" style="margin-top:24px">※ クリニックは架空です。科の数・言葉・色は変えられます</p></body></html>'''
Image.open(shot('coconala-clinic-2', PAGE2)).convert('RGB').save(os.path.join(OUT, 'coconala-clinic-2-patient.png'))

# 3枚目：受付用の画面
PAGE3 = HEAD + '''<style>.staff{width:100%;border:4px solid #d3e0ea;border-radius:24px;display:block;margin-top:10px}
ul{font-size:36px;font-weight:800;line-height:1.8;margin:34px 0 0;padding-left:0;list-style:none}ul span{color:#2f6fa3;margin-right:12px}</style>
<div class="pill">受付の画面（見本）</div>
<p class="lead">タブレットやスマホで、<br><span class="mark">ボタンを1つ押すだけ</span>。すぐ切りかわります。</p>
<img class="staff" src="s-press.png">
<ul><li><span>✓</span>押し間違えても10秒間「元に戻す」</li><li><span>✓</span>午後は「空いています」から自動で始まる</li></ul>
</body></html>'''
Image.open(shot('coconala-clinic-3', PAGE3)).convert('RGB').save(os.path.join(OUT, 'coconala-clinic-3-staff.png'))
print('ok')
