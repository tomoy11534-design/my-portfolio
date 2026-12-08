# 作品ページの画像を作る：実際にシートで動かした結果（samples/run-2026-12-08.json）を、そのまま表と見本の形にして撮影する
import json, os, subprocess, html
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)

data = json.load(open(os.path.join(HERE, 'samples', 'run-2026-12-08.json'), encoding='utf-8'))
head, rows = data['result'][0], data['result'][1:]
col = {name: i for i, name in enumerate(head)}

# 問い合わせの本文（件名で引けるようにする）
inbox = {}
for line in data['inbox'].strip().split('\n')[1:]:
    cells = json.loads('[' + line + ']')
    inbox[cells[2]] = cells

def e(s):
    return html.escape(s)

CSS = '''
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:40px 44px; background:#f4f7f6; font-family:'Noto Sans JP','Yu Gothic UI',sans-serif; color:#1f2a26; }
  h1 { font-size:30px; margin:0 0 6px; color:#0b6e4f; }
  .sub { font-size:17px; color:#55645d; margin:0 0 22px; }
  table { border-collapse:collapse; width:100%; background:#fff; font-size:17px; }
  th { background:#e3f1e8; text-align:left; padding:10px 12px; font-weight:700; border-bottom:2px solid #c9ddd1; }
  td { padding:10px 12px; border-bottom:1px solid #e4ebe7; vertical-align:top; line-height:1.5; }
  .high { background:#f8c9c4; font-weight:700; text-align:center; }
  .mid, .low { text-align:center; }
  .flag { background:#fff2a8; }
  .none { color:#8a9a92; }
  .cards { display:grid; grid-template-columns:repeat(3,1fr); gap:22px; }
  .card { background:#fff; border-radius:12px; padding:20px 22px; box-shadow:0 4px 14px rgba(20,60,40,.08); font-size:16px; line-height:1.65; }
  .label { font-size:13px; font-weight:700; letter-spacing:.06em; color:#0b6e4f; margin:14px 0 4px; }
  .label:first-child { margin-top:0; }
  .q { background:#f2f5f4; border-radius:8px; padding:10px 12px; }
  .a { background:#fbfdfb; border:1px solid #d7e6dc; border-radius:8px; padding:10px 12px; white-space:pre-wrap; }
  .pill { display:inline-block; font-size:13px; font-weight:700; padding:2px 10px; border-radius:99px; background:#e3f1e8; color:#0b6e4f; margin-right:6px; }
  .pill.high { background:#f8c9c4; color:#8c1f14; }
  .warn { background:#fff2a8; border-radius:8px; padding:8px 12px; font-size:15px; }
</style>'''

def urg_class(u):
    return {'高': 'high', '中': 'mid', '低': 'low'}.get(u, '')

# 1. 仕分けの一覧（8件）
trs = []
for r in rows:
    reason = r[col['要確認の理由']].strip()
    reason_html = '<br>'.join(e(x) for x in reason.split('\n')) if reason else '<span class="none">なし</span>'
    trs.append('<tr><td>{}</td><td>{}</td><td class="{}">{}</td><td>{}</td><td class="{}">{}</td></tr>'.format(
        e(r[col['件名']]), e(r[col['種類']]), urg_class(r[col['急ぎ']]), e(r[col['急ぎ']]),
        e(r[col['要約']]), 'flag' if reason else '', reason_html))
table_html = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>AIが仕分けた結果（実際に動かした8件）</h1>
<p class="sub">架空のサロンに届いた問い合わせ。種類・急ぎ度・要約はAI（Gemini）、黄色の「要確認の理由」はプログラムのチェック</p>
<table><tr><th style="width:21%">件名</th><th style="width:12%">種類</th><th style="width:5%">急ぎ</th><th style="width:27%">要約</th><th>要確認の理由</th></tr>
{rows}</table></body></html>'''.format(css=CSS, rows='\n'.join(trs))

# 2. 問い合わせ → 返事の下書き（3件）
def card(subject):
    r = next(x for x in rows if x[col['件名']] == subject)
    q = inbox[subject][3]
    reason = r[col['要確認の理由']].strip()
    u = r[col['急ぎ']]
    warn = ''.join('<div class="warn">{}</div>'.format(e(x)) for x in reason.split('\n')) if reason else '<div class="none">なし</div>'
    return '''<div class="card">
<div class="label">問い合わせ</div><div class="q"><b>{subj}</b><br>{q}</div>
<div class="label">AIの仕分け</div><div><span class="pill">{cat}</span><span class="pill {uc}">急ぎ {u}</span></div>
<div class="label">返事の下書き</div><div class="a">{a}</div>
<div class="label">人が確かめること</div>{warn}
</div>'''.format(subj=e(subject), q=e(q), cat=e(r[col['種類']]), uc=urg_class(u), u=e(u), a=e(r[col['返事の下書き']].strip()), warn=warn)

cards_html = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>問い合わせ → 返事の下書き</h1>
<p class="sub">返事に書くのは「お店の情報」シートにあることだけ。予約は決めずに「空きを確認してご連絡します」と書く</p>
<div class="cards">{c1}{c2}{c3}</div></body></html>'''.format(css=CSS, c1=card('予約の変更をお願いします'), c2=card('ネイルがもう取れました'), c3=card('妊娠中の施術について'))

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

p1 = shot('inquiry-table', table_html, 1500, 980)
p2 = shot('inquiry-cards', cards_html, 1500, 930)
print('1', to_webp(p1, os.path.join(ROOT, 'images', 'works', 'inquiry-reply-1.webp'), 1600))
print('2', to_webp(p2, os.path.join(ROOT, 'images', 'works', 'inquiry-reply-2.webp'), 1600))
# 作品一覧のカード用：一覧の上の部分を切り出す
im = Image.open(p1).convert('RGB')
cov = im.crop((0, 0, im.width, round(im.width * 0.52)))
cov = cov.resize((1200, round(cov.height * 1200 / cov.width)), Image.LANCZOS)
cov.save(os.path.join(ROOT, 'images', 'covers', 'inquiry-reply.webp'), 'WEBP', quality=86)
print('cover', cov.size)
