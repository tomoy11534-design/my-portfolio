# 「領収書AI読み取り」の見本用に、架空の領収書・請求書を3枚作る（お店・会社・人の名前、番号、金額はすべて架空）
# A：お店のレシートをスマホで撮った写真（JPG）※正しく書かれている
# B：請求書（PDF・PNG）※消費税が10%になっていない、登録番号が12けた
# C：手書きの領収書をスマホで撮った写真（JPG）※登録番号がない
import os, subprocess
from PIL import Image, ImageFilter, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'samples')
WORK = os.path.join(HERE, 'work')
os.makedirs(OUT, exist_ok=True)
os.makedirs(WORK, exist_ok=True)
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

A = '''<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 320px; background: #fff; color: #222; padding: 24px 22px 30px; font-family: "MS Gothic", monospace; font-size: 14px; line-height: 1.55; }
.c { text-align: center; } .r { display: flex; justify-content: space-between; } .b { font-size: 18px; font-weight: bold; }
hr { border: none; border-top: 1px dashed #555; margin: 8px 0; }
</style></head><body>
<div class="c b">ひまわりストア</div>
<div class="c">港町店</div>
<div class="c">TEL 000-000-0000</div>
<div class="c">登録番号 T1234567890123</div>
<hr>
<div>2026年12月 2日(水) 18:42</div>
<div class="c b" style="margin:6px 0">領 収 書</div>
<div class="r"><span>ボールペン 黒 3本</span><span>¥330</span></div>
<div class="r"><span>コピー用紙 A4</span><span>¥550</span></div>
<div class="r"><span>* 緑茶 2本</span><span>¥280</span></div>
<hr>
<div class="r b"><span>合計</span><span>¥1,160</span></div>
<div class="r"><span>(10%対象</span><span>¥880)</span></div>
<div class="r"><span>(内消費税等</span><span>¥80)</span></div>
<div class="r"><span>(8%対象</span><span>¥280)</span></div>
<div class="r"><span>(内消費税等</span><span>¥20)</span></div>
<div class="r" style="margin-top:6px"><span>お預り 現金</span><span>¥2,000</span></div>
<div class="r"><span>お釣り</span><span>¥840</span></div>
<hr>
<div>* は軽減税率対象商品です</div>
</body></html>'''

B = '''<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 794px; min-height: 1123px; background: #fff; color: #222; padding: 60px 64px; font-family: "Yu Gothic", "Meiryo", sans-serif; font-size: 14px; }
h1 { text-align: center; font-size: 28px; letter-spacing: .5em; margin-bottom: 28px; }
.head { display: flex; justify-content: space-between; line-height: 1.8; margin-bottom: 22px; }
.to { font-size: 18px; border-bottom: 1px solid #333; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #555; padding: 8px 10px; } th { background: #eef1f5; }
.r { text-align: right; } .sum td { border: none; padding: 4px 10px; }
.big { font-size: 22px; font-weight: bold; border: 2px solid #333; padding: 10px 16px; display: inline-block; margin: 6px 0 18px; }
</style></head><body>
<h1>請求書</h1>
<div class="head">
  <div><div class="to">みなと工房　御中</div><div style="margin-top:10px">下記のとおりご請求申し上げます。</div>
  <div class="big">ご請求金額　¥33,300-</div></div>
  <div style="text-align:right">請求日：2026年11月30日<br>請求番号：AO-2611-087<br>株式会社あおば印刷<br>登録番号：T987654321098<br>担当：森下</div>
</div>
<table>
  <tr><th>品目</th><th>数量</th><th>単価</th><th>金額</th></tr>
  <tr><td>チラシ印刷 A4 両面カラー</td><td class="r">1,000部</td><td class="r">18</td><td class="r">18,000</td></tr>
  <tr><td>デザイン料（チラシ1種）</td><td class="r">1式</td><td class="r">12,000</td><td class="r">12,000</td></tr>
</table>
<table class="sum" style="width:320px;margin-left:auto;margin-top:10px">
  <tr><td>小計（10%対象・税抜）</td><td class="r">30,000</td></tr>
  <tr><td>消費税（10%）</td><td class="r">3,300</td></tr>
  <tr><td><b>合計</b></td><td class="r"><b>33,300</b></td></tr>
</table>
<div style="margin-top:28px;line-height:1.9">お振込先：港町信用金庫 本店 普通 0000000 カ）アオバインサツ<br>お支払期限：2026年12月25日</div>
</body></html>'''

C = '''<!doctype html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Yomogi&display=swap" rel="stylesheet">
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 720px; height: 380px; background: #fffdf6; color: #2a2a2a; padding: 26px 34px; font-family: "Yu Mincho", serif; border: 10px solid #fffdf6; outline: 2px solid #b33; outline-offset: -18px; }
h1 { text-align: center; font-size: 30px; letter-spacing: .6em; color: #b33; margin-bottom: 14px; }
.hand { font-family: "Yomogi", cursive; color: #1d2a4a; }
.line { border-bottom: 1px solid #b33; padding: 4px 6px; margin: 10px 0; display: flex; justify-content: space-between; align-items: baseline; }
.amount { font-size: 34px; }
.stamp { width: 70px; height: 70px; border: 2px solid #c33; border-radius: 50%; color: #c33; display: inline-flex; align-items: center; justify-content: center; font-size: 15px; transform: rotate(-8deg); }
small { color: #b33; font-size: 13px; }
</style></head><body>
<h1>領収書</h1>
<div class="line"><span class="hand" style="font-size:24px">みなと工房 様</span><small>No. 0412</small></div>
<div class="line"><small>金額</small><span class="hand amount">¥5,500-</span><span></span></div>
<div class="line"><small>但し</small><span class="hand" style="font-size:22px">お茶代として</span><small>上記正に領収いたしました</small></div>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px">
  <span class="hand" style="font-size:22px">2026年 12月 3日</span>
  <span><span style="font-size:16px">喫茶 こもれび</span> <span class="stamp">こもれび</span></span>
</div>
</body></html>'''

def shot(name, html, w, h, pdf=False):
    hp = os.path.join(WORK, name + '.html')
    open(hp, 'w', encoding='utf-8').write(html)
    url = 'file:///' + hp.replace('\\', '/')
    png = os.path.join(WORK, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=5000',
                    '--force-device-scale-factor=2', f'--window-size={w},{h}', f'--screenshot={png}', url],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    if pdf:
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--virtual-time-budget=5000', '--no-pdf-header-footer',
                        f'--print-to-pdf={os.path.join(OUT, name + ".pdf")}', url],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    return png

def photo(png, out, angle, desk=(120, 95, 70), pad=(80, 90)):
    # スマホで撮った写真っぽくする：少し傾け、机の色の背景に置き、片側を少し暗くする
    im = Image.open(png).convert('RGB')
    im = im.resize((im.width // 2, im.height // 2))
    im = im.rotate(angle, expand=True, fillcolor=desk)
    bg = Image.new('RGB', (im.width + pad[0] * 2, im.height + pad[1] * 2), desk)
    bg.paste(im, pad)
    bg = ImageEnhance.Brightness(bg).enhance(0.95).filter(ImageFilter.GaussianBlur(0.6))
    shade = Image.linear_gradient('L').transpose(Image.Transpose.ROTATE_90).resize(bg.size)
    bg = Image.composite(bg, ImageEnhance.Brightness(bg).enhance(0.8), shade)
    bg.save(os.path.join(OUT, out), quality=84)

photo(shot('sample-a', A, 320, 560), 'sample-a-receipt.jpg', 2.5)
b_png = shot('sample-b-invoice', B, 794, 1123, pdf=True)
Image.open(b_png).convert('RGB').save(os.path.join(OUT, 'sample-b-invoice.png'))
photo(shot('sample-c', C, 720, 380), 'sample-c-handwritten.jpg', -3, desk=(96, 110, 120))
for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(os.path.join(OUT, f)))
