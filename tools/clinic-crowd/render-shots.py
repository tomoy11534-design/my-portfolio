# 作品ページの画像を作る：demos/clinic-crowd の見本を、場面ごとに時刻と状態を決めて撮影する
# （患者さん用の画面3つ・受付用の画面・トップのカード用）
import os, subprocess
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
DEMO = os.path.join(ROOT, 'demos', 'clinic-crowd')
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)

TAG = '<script src="app.js?v=20261215a"></script>'
# 写真では「見本の案内」と「時刻を変えて試す」は出さない
HIDE = '<style>.demo-note,.trial{display:none!important}</style>'


def preset(time, recs, extra=''):
    """見本の時刻と、受付の人が押した状態をあらかじめ入れておく"""
    js = f"localStorage.clear();localStorage.setItem(TIME_KEY,'{time}');const _d=now();const _r={{}};"
    for dept, st, hm, slot in recs:
        js += f"_r['{dept}']={{status:'{st}',at:_d.getTime()-60000,hm:'{hm}',slot:'{slot}'}};"
    return TAG + '\n<script>' + js + 'save(_r);</script>'


def make_page(name, page, time, recs, after=''):
    src = open(os.path.join(DEMO, page), encoding='utf-8').read()
    src = src.replace(TAG, preset(time, recs)).replace('</head>', HIDE + '</head>')
    src = src.replace('src="app.js', 'src="../../../demos/clinic-crowd/app.js').replace('href="style.css', 'href="../../../demos/clinic-crowd/style.css')
    if after:
        src = src.replace('</body>', '<script>' + after + '</script></body>')
    open(os.path.join(WORK, name + '.html'), 'w', encoding='utf-8').write(src)


def shoot(name, w, h):
    p = os.path.join(WORK, name + '.html')
    out = os.path.join(WORK, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
                    f'--window-size={w},{h}', '--virtual-time-budget=3000', '--screenshot=' + out,
                    'file:///' + p.replace('\\', '/')], capture_output=True, timeout=60)
    return Image.open(out).convert('RGB')


BUSY = [('naika', 'konzatsu', '10:12', '09:00'), ('shonika', 'yaya', '10:05', '09:00')]
make_page('p-busy', 'index.html', '1,10:15', BUSY)
make_page('p-lunch', 'index.html', '1,12:30', BUSY)
make_page('p-sunday', 'index.html', '0,10:00', [])
# 受付用：内科を「混雑」にした直後（「元に戻す」が出ている）
make_page('s-press', 'staff.html', '1,10:15', [('naika', 'yaya', '10:05', '09:00'), ('shonika', 'yaya', '10:05', '09:00')],
          "press(CLINIC.depts[0], STATUS[2], 'yaya');")

# 患者さん用の3つの場面を、1つずつ撮ってから横に並べる
# （iframe で並べると同じ保存場所を使うため、最後の場面に揃ってしまう）
for n in ['p-busy', 'p-lunch', 'p-sunday']:
    shoot(n, 500, 900).crop((10, 0, 490, 690)).save(os.path.join(WORK, n + '-cut.png'))

FRAME = '''<!doctype html><html><head><meta charset="utf-8">
<style>
body{margin:0;padding:34px 40px;background:#eef3f0;font-family:'Yu Gothic UI','Meiryo',sans-serif;color:#23302a}
h1{margin:0 0 6px;font-size:28px;color:#2b6f52}
.sub{margin:0 0 22px;font-size:16px;color:#5d6b64}
.row{display:flex;gap:34px;justify-content:center}
figure{margin:0;text-align:center}
.phone{width:400px;height:560px;border-radius:26px;overflow:hidden;border:8px solid #23302a;background:#fff;box-shadow:0 12px 26px rgba(0,0,0,.18)}
img{width:400px;display:block}
figcaption{margin-top:12px;font-size:18px;font-weight:bold}
figcaption span{display:block;font-size:14px;font-weight:normal;color:#5d6b64}
</style></head><body>
<h1>患者さんがスマホで見る画面</h1>
<p class="sub">受付の人がボタンを押すと切りかわり、受付時間外は押し忘れても自動で「受付終了」になります（クリニックは架空です）</p>
<div class="row">
<figure><div class="phone"><img src="p-busy-cut.png"></div><figcaption>月曜 10:15<span>受付で「混雑」「やや混雑」を押したあと</span></figcaption></figure>
<figure><div class="phone"><img src="p-lunch-cut.png"></div><figcaption>月曜 12:30（昼休み）<span>自動で「受付終了」、午後の開始時刻を案内</span></figcaption></figure>
<figure><div class="phone"><img src="p-sunday-cut.png"></div><figcaption>日曜<span>休診日は自動で「受付終了」</span></figcaption></figure>
</div></body></html>'''
open(os.path.join(WORK, 'patient3.html'), 'w', encoding='utf-8').write(FRAME)

img1 = shoot('patient3', 1600, 790)
img2 = shoot('s-press', 1000, 600)

out_dir = os.path.join(ROOT, 'images', 'works')
img1.save(os.path.join(out_dir, 'clinic-crowd-1.webp'), quality=88)
img2.save(os.path.join(out_dir, 'clinic-crowd-2.webp'), quality=88)

# トップのカード用：患者さん用の画面（混雑中）を切り出す
p = Image.open(os.path.join(WORK, 'p-busy-cut.png')).crop((0, 0, 480, 520))
cover = Image.new('RGB', (1200, 624), '#eef3f0')
cover.paste(p.resize((528, 572)), (336, 52))
cover.save(os.path.join(ROOT, 'images', 'covers', 'clinic-crowd.webp'), quality=88)
print('ok', img1.size, img2.size, cover.size)
