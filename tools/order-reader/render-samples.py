# 「注文書AI読み取り」の見本用に、架空の加工依頼書を3枚作る（会社名・人名・数字はすべて架空）
# A：表がきれいな依頼書（PDF・PNG）※1行だけ「数量×単価」と金額が合わない
# B：FAX風で項目の並びがちがう依頼書（PDF・PNG）
# C：手書きの依頼書をスマホで撮った写真（JPG）※1か所だけ読みにくい数字
import os, subprocess
from PIL import Image, ImageFilter, ImageEnhance

T = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work')  # 作業用（git に入れない）
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'samples')
os.makedirs(T, exist_ok=True)
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

BASE_CSS = '''
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 794px; min-height: 1123px; background: #fff; color: #222; padding: 56px 60px;
       font-family: "Yu Mincho", "YuMincho", "MS Mincho", serif; font-size: 14px; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #333; padding: 7px 8px; }
th { background: #f1f1f1; font-weight: 600; }
.r { text-align: right; }
'''

A = f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>{BASE_CSS}
h1 {{ text-align: center; font-size: 26px; letter-spacing: .4em; margin-bottom: 24px; }}
.head {{ display: flex; justify-content: space-between; margin-bottom: 18px; line-height: 1.8; }}
.to {{ font-size: 17px; border-bottom: 1px solid #333; padding-bottom: 2px; }}
.note {{ margin-top: 18px; border: 1px solid #333; padding: 10px 12px; min-height: 80px; line-height: 1.8; }}
.stamp {{ display: inline-block; width: 58px; height: 58px; border: 2px solid #c33; border-radius: 50%; color: #c33;
          text-align: center; line-height: 54px; font-size: 13px; margin-left: 8px; vertical-align: middle; }}
</style></head><body>
<h1>加工依頼書</h1>
<div class="head">
  <div><div class="to">有限会社 ひかり鉄工所　御中</div><div style="margin-top:10px">下記の通り加工をお願いいたします。</div></div>
  <div style="text-align:right">依頼番号：MN-2612-0418<br>依頼日：2026年12月2日<br>株式会社みなと造船 配管課<br>担当：山本 健一<span class="stamp">山本</span></div>
</div>
<table>
  <tr><th>No.</th><th>品名・加工内容</th><th>呼び径</th><th>材質</th><th>長さ(mm)</th><th>数量</th><th>単価(円)</th><th>金額(円)</th></tr>
  <tr><td>1</td><td>配管 90°曲げ加工</td><td>50A</td><td>SGP</td><td class="r">1,200</td><td class="r">12</td><td class="r">3,800</td><td class="r">45,600</td></tr>
  <tr><td>2</td><td>配管 45°曲げ加工</td><td>65A</td><td>STPG</td><td class="r">850</td><td class="r">8</td><td class="r">4,500</td><td class="r">36,000</td></tr>
  <tr><td>3</td><td>フランジ溶接</td><td>100A</td><td>SUS304</td><td class="r">600</td><td class="r">4</td><td class="r">9,200</td><td class="r">38,800</td></tr>
  <tr><td>4</td><td>枝管 取り付け</td><td>25A</td><td>SGP</td><td class="r">300</td><td class="r">20</td><td class="r">1,600</td><td class="r">32,000</td></tr>
  <tr><td colspan="7" class="r">合計（税抜）</td><td class="r">152,400</td></tr>
</table>
<div style="margin-top:14px">希望納期：<b>2026年12月18日</b>　　納品場所：みなと造船 第2工場</div>
<div class="note">備考：No.3 は耐圧試験の成績書を添付してください。<br>図面番号 P-5521（別紙）</div>
</body></html>'''

B = f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>{BASE_CSS}
body {{ font-family: "MS Gothic", "Yu Gothic", monospace; }}
.fax {{ border: 2px solid #222; padding: 10px 14px; margin-bottom: 18px; display: flex; justify-content: space-between; }}
h1 {{ font-size: 22px; margin: 10px 0 14px; }}
.kv td {{ border: none; padding: 3px 0; }}
.big td {{ height: 34px; }}
</style></head><body>
<div class="fax"><div>FAX送信票　1/1</div><div>送信日時 2026/12/03 08:42</div></div>
<div>宛先：ひかり鉄工所 様（FAX 0823-00-0000）</div>
<div>発信：有限会社さくら設備工業　工務部　田村</div>
<h1>■ 配管部品 製作のお願い</h1>
<table class="kv">
  <tr><td style="width:120px">お客様注番</td><td>SK-0912</td></tr>
  <tr><td>現場名</td><td>西浜ポンプ場 更新工事</td></tr>
  <tr><td>納期</td><td>12/22（月）午前着</td></tr>
</table>
<table class="big" style="margin-top:14px">
  <tr><th>数量</th><th>サイズ</th><th>内容</th><th>材料</th><th>寸法</th><th>備考</th></tr>
  <tr><td class="r">6本</td><td>80A</td><td>曲げ 90° 両端開先</td><td>SGP-白</td><td>L=1,500</td><td></td></tr>
  <tr><td class="r">2本</td><td>150A</td><td>エルボ溶接 フランジ付</td><td>STPG370</td><td>L=2,000</td><td>JIS10K</td></tr>
  <tr><td class="r">10個</td><td>40A</td><td>ソケット溶接</td><td>SUS304</td><td>—</td><td>至急</td></tr>
</table>
<div style="margin-top:16px;line-height:1.9">※単価は前回と同じでお願いします。<br>※図面は別途メールにて送付済み。不明点は田村まで。</div>
</body></html>'''

C = f'''<!doctype html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Yomogi&display=swap" rel="stylesheet">
<style>{BASE_CSS}
body {{ font-family: "Yomogi", cursive; font-size: 20px; color: #1d2a4a;
        background: repeating-linear-gradient(#fff 0 39px, #c9d6ea 39px 40px); padding-top: 70px; }}
h1 {{ font-size: 30px; margin-bottom: 18px; }}
.line {{ line-height: 40px; }}
.smudge {{ filter: blur(1.4px); opacity: .75; }}
</style></head><body>
<h1>ひかり鉄工所さん 追加のお願い</h1>
<div class="line">12/4　港南マリン　小川</div>
<div class="line">① 50A SGP　90°曲げ　L=900　<span class="smudge">15</span>本</div>
<div class="line">② 32A SGP　まっすぐ切断のみ　L=2000　30本</div>
<div class="line">③ 65A STPG　45°曲げ　L=700　6本</div>
<div class="line">納期 12/20 までに</div>
<div class="line">※③は前回と同じ角度でOK</div>
<div class="line">よろしくお願いします！</div>
</body></html>'''

for name, html in [('sample-a', A), ('sample-b', B), ('sample-c', C)]:
    hp = os.path.join(T, name + '.html')
    open(hp, 'w', encoding='utf-8').write(html)
    url = 'file:///' + hp.replace('\\', '/')
    png = os.path.join(T, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=5000',
                    '--force-device-scale-factor=2', '--window-size=794,1123', f'--screenshot={png}', url],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    if name != 'sample-c':
        pdf = os.path.join(T, name + '.pdf')
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--virtual-time-budget=5000', '--no-pdf-header-footer',
                        f'--print-to-pdf={pdf}', url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)

# C は「スマホで撮った写真」っぽくする：少し傾け、机の色の背景に置き、明るさにむらをつける
im = Image.open(os.path.join(T, 'sample-c.png')).convert('RGB').resize((794, 1123))
im = im.rotate(-3.5, expand=True, fillcolor=(120, 95, 70))
bg = Image.new('RGB', (im.width + 120, im.height + 140), (120, 95, 70))
bg.paste(im, (60, 70))
bg = ImageEnhance.Brightness(bg).enhance(0.94).filter(ImageFilter.GaussianBlur(0.6))
# 右下を少し暗くして、影がかかったように見せる
shade = Image.linear_gradient('L').transpose(Image.Transpose.ROTATE_90).resize(bg.size)
dark = ImageEnhance.Brightness(bg).enhance(0.78)
bg = Image.composite(bg, dark, shade)
bg.save(os.path.join(OUT, 'sample-c-photo.jpg'), quality=82)
import shutil
for f in ['sample-a.pdf', 'sample-b.pdf']:
    shutil.copy(os.path.join(T, f), os.path.join(OUT, f))
for f in ['sample-a.pdf', 'sample-b.pdf', 'sample-c-photo.jpg']:
    p = os.path.join(OUT, f)
    print(f, os.path.getsize(p) if os.path.exists(p) else 'MISSING')
