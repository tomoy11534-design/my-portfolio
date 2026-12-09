# 作品ページの画像を作る：12/9 にシートで動かした結果（samples/run-2026-12-09.json）を、表と見本の形にして撮影する
import json, os, subprocess, html
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)

data = json.load(open(os.path.join(HERE, 'samples', 'run-2026-12-09.json'), encoding='utf-8'))
ledger = data['ledger']

def e(s):
    return html.escape(str(s))

CSS = '''
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:40px 44px; background:#f4f7f6; font-family:'Noto Sans JP','Yu Gothic UI',sans-serif; color:#1f2a26; }
  h1 { font-size:30px; margin:0 0 6px; color:#0b6e4f; }
  .sub { font-size:17px; color:#55645d; margin:0 0 22px; }
  table { border-collapse:collapse; width:100%; background:#fff; font-size:16px; }
  th { background:#e3f1e8; text-align:left; padding:9px 11px; font-weight:700; border-bottom:2px solid #c9ddd1; }
  td { padding:9px 11px; border-bottom:1px solid #e4ebe7; vertical-align:top; line-height:1.45; }
  td.num { text-align:right; }
  tr.go td { background:#e3f4e6; }
  tr.go td.state { font-weight:700; color:#0b6e4f; }
  tr.rest td { color:#7c8a83; }
  .tag { display:inline-block; font-size:13px; font-weight:700; padding:2px 10px; border-radius:99px; background:#06c755; color:#fff; }
  .cards { display:grid; grid-template-columns:repeat(2,1fr); gap:22px; }
  .card { background:#fff; border-radius:12px; padding:18px 22px; box-shadow:0 4px 14px rgba(20,60,40,.08); font-size:15px; line-height:1.6; }
  .who { font-weight:700; font-size:17px; }
  .why { color:#55645d; font-size:14px; margin:2px 0 10px; }
  .chat { background:#8cabd9; border-radius:10px; padding:14px; }
  .bubble { background:#fff; border-radius:14px; padding:10px 14px; white-space:pre-wrap; font-size:15px; line-height:1.6; }
  .ok { margin-top:10px; font-size:14px; color:#0b6e4f; font-weight:700; }
  .hl { background:#fff2a8; }
  .cols { display:grid; grid-template-columns:1fr 1fr; gap:24px; }
  .box { background:#fff; border-radius:12px; padding:18px 22px; box-shadow:0 4px 14px rgba(20,60,40,.08); font-size:16px; line-height:1.7; }
  .box h2 { font-size:19px; margin:0 0 10px; }
  .warn { background:#fff2a8; border-radius:8px; padding:8px 12px; font-size:15px; margin-top:10px; }
</style>'''

# 1. 顧客台帳（12人）
trs = []
for c in ledger:
    cls = 'go' if c['contact'] else ('rest' if c['state'] in ('休眠',) else '')
    trs.append('<tr class="{}"><td>{}</td><td class="num">{}回</td><td class="num">{}日</td><td class="num">{}</td><td class="state">{}</td><td>{}</td><td>{}</td></tr>'.format(
        cls, e(c['name']), c['visits'], c['since'], (str(c['interval']) + '日') if c['interval'] is not None else '－',
        e(c['state']), '<span class="tag">声をかける</span>' if c['contact'] else '', e(c['reason'])))
table_html = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>顧客台帳：だれに声をかけるか（実際に動かした結果）</h1>
<p class="sub">架空のサロンのお客様12人。来店記録とLINEのやりとりから、プログラムが決める（AIは使わない）。緑の4人にだけ、AIが下書きを作る</p>
<table><tr><th style="width:11%">お名前</th><th style="width:7%">来店</th><th style="width:8%">前回から</th><th style="width:9%">ふだんの間隔</th><th style="width:15%">状態</th><th style="width:10%"></th><th>理由</th></tr>
{rows}</table></body></html>'''.format(css=CSS, rows='\n'.join(trs))

# 2. 声かけの下書き（4人）
def card(d):
    c = next(x for x in ledger if x['name'] == d['name'])
    return '''<div class="card"><div class="who">{n}<span style="font-weight:400;color:#55645d;font-size:14px">（{s}）</span></div>
<div class="why">{w}</div><div class="chat"><div class="bubble">{m}</div></div>
<div class="ok">チェック：気になるところなし</div></div>'''.format(n=e(d['name']), s=e(c['state']), w=e(c['reason']), m=e(d['message'].strip()))
cards_html = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>AIが書いたLINEの下書き（送る前に人が確かめる）</h1>
<p class="sub">割引は、お店の決まりどおり「2回目」の伊藤様だけ。予約は決めずに「空きを確かめてご連絡します」</p>
<div class="cards">{c}</div></body></html>'''.format(css=CSS, c=''.join(card(d) for d in data['drafts']))

# 3. 1回目に見つかったAIのくせと、直したあと
r1 = data['run1'][0]
after = next(d for d in data['drafts'] if d['name'] == '田中 あや')['message']
before_html = e(r1[1]).replace('約1週間ほど経ちました', '<span class="hl">約1週間ほど経ちました</span>')
fix_html = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>1回目に動かして見つけた、AIのまちがい</h1>
<p class="sub">田中様は前回から38日。AIは「約1週間」と書いた → チェックを足し、日数は数字で書かないよう指示を直した</p>
<div class="cols">
<div class="box"><h2>1回目（直す前）</h2><div class="bubble" style="border:1px solid #ddd">田中様<br>いつもサロン ひなたをご利用いただきありがとうございます。<br>{b}</div>
<div class="warn">「7日ほど」と読める書き方があるが、実際は前回から38日（AIの数えまちがい）<br><span style="font-size:13px">← 今のチェックなら、こう黄色で知らせる</span></div></div>
<div class="box"><h2>2回目（直したあと）</h2><div class="bubble" style="border:1px solid #ddd">{a}</div>
<div class="ok" style="margin-top:12px">日数を書かず「少し間があきましたが」に。チェックも問題なし</div></div>
</div></body></html>'''.format(css=CSS, b=before_html, a=e(after))

def shot(name, page, w, h):
    hp = os.path.join(WORK, name + '.html')
    open(hp, 'w', encoding='utf-8').write(page)
    png = os.path.join(WORK, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=6000',
                    '--force-device-scale-factor=2', f'--window-size={w},{h}', f'--screenshot={png}', 'file:///' + hp.replace('\\', '/')],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    return png

def to_webp(png, out, width):
    im = Image.open(png).convert('RGB')
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(out, 'WEBP', quality=86)
    return im.size

p1 = shot('repeat-ledger', table_html, 1500, 750)
p2 = shot('repeat-drafts', cards_html, 1500, 900)
p3 = shot('repeat-fix', fix_html, 1500, 420)
for i, p in enumerate([p1, p2, p3], 1):
    print(i, to_webp(p, os.path.join(ROOT, 'images', 'works', 'repeat-line-%d.webp' % i), 1600))
# 作品一覧のカード用：台帳の上の部分を切り出す
im = Image.open(p1).convert('RGB')
cov = im.crop((0, 0, im.width, round(im.width * 0.52)))
cov = cov.resize((1200, round(cov.height * 1200 / cov.width)), Image.LANCZOS)
cov.save(os.path.join(ROOT, 'images', 'covers', 'repeat-line.webp'), 'WEBP', quality=86)
print('cover', cov.size)
