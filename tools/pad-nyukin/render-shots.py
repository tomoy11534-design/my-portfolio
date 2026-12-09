# 作品ページの画像を作る
# 1. 実際に動かした Power Automate の画面（work/pad-run.png）から、フローと完了メッセージの部分を切り出す
# 2. 動かしたあとの Excel（sample/invoices-result.xlsx）と入金明細を、表の形にして撮影する
import csv, os, subprocess, html
from openpyxl import load_workbook
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)

def e(s):
    return html.escape('' if s is None else str(s))

def day(v):
    # Excelの日付は datetime、文字で書いたものは文字のまま
    return v.strftime('%Y/%m/%d') if hasattr(v, 'strftime') else ('' if v is None else str(v))

def yen(v):
    return f'{int(v):,}'

wb = load_workbook(os.path.join(HERE, 'sample', 'invoices-result.xlsx'))
inv = list(wb['請求一覧'].iter_rows(min_row=2, values_only=True))
chk = list(wb['要確認'].iter_rows(min_row=2, values_only=True))
with open(os.path.join(HERE, 'sample', 'bank-payments.csv'), encoding='utf-8-sig') as f:
    pays = list(csv.DictReader(f))

CSS = '''
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:36px 40px; background:#f3f6fb; font-family:'Noto Sans JP','Yu Gothic UI',sans-serif; color:#1d2633; }
  h1 { font-size:28px; margin:0 0 4px; color:#0b4fb3; }
  .sub { font-size:16px; color:#556070; margin:0 0 18px; }
  .cols { display:grid; grid-template-columns:0.82fr 1.5fr; gap:22px; align-items:start; }
  .box { background:#fff; border-radius:12px; padding:14px 16px; box-shadow:0 3px 12px rgba(20,40,80,.08); }
  .box h2 { font-size:18px; margin:0 0 8px; }
  .arrow { font-size:15px; color:#0b4fb3; font-weight:700; margin:0 0 8px; }
  table { border-collapse:collapse; width:100%; font-size:15px; }
  th { background:#e4ecf9; text-align:left; padding:7px 9px; border-bottom:2px solid #c8d6ee; white-space:nowrap; }
  td { padding:7px 9px; border-bottom:1px solid #e6ebf2; white-space:nowrap; }
  td.num { text-align:right; }
  tr.done td { background:#e6f4ea; }
  tr.done td.st { color:#137333; font-weight:700; }
  tr.fee td.st { color:#137333; font-weight:700; }
  tr.fee td { background:#fff6d6; }
  tr.old td { color:#8a94a3; }
  .chk th { background:#fde3d6; border-bottom-color:#f3c3ab; }
  .chk td.why { color:#a33a12; font-weight:700; white-space:normal; }
  .note { font-size:13px; color:#556070; margin-top:8px; }
</style>'''

pay_rows = ''.join(f'<tr><td>{e(p["日付"])}</td><td>{e(p["振込名義"])}</td><td class="num">{yen(p["金額"])}</td></tr>' for p in pays)
inv_rows = ''
for r in inv:
    no, name, kana, amt, due, paid, st, memo = r
    cls = ''
    if st and '手数料' in str(st):
        cls = 'fee'
    elif st == '入金済み' and no != 'INV-1207':
        cls = 'done'
    elif no == 'INV-1207':
        cls = 'old'
    inv_rows += (f'<tr class="{cls}"><td>{e(no)}</td><td>{e(name)}</td><td class="num">{yen(amt)}</td>'
                 f'<td>{e(day(paid))}</td><td class="st">{e(st)}</td></tr>')
chk_rows = ''.join(f'<tr><td>{e(day(a))}</td><td>{e(b)}</td><td class="num">{yen(c)}</td><td class="why">{e(d)}</td></tr>' for a, b, c, d in chk)

table_html = f'''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{CSS}</head><body>
<h1>入金の消し込み：動かす前と後</h1>
<p class="sub">架空の会社「ひかり設備サービス」。銀行の入金明細7件を、請求一覧8件と照らし合わせた結果（Power Automate for desktop で実行）</p>
<div class="cols">
  <div class="box"><h2>銀行の入金明細（CSV）</h2>
    <table><tr><th>日付</th><th>振込名義</th><th>金額</th></tr>{pay_rows}</table>
    <p class="note">振込名義（銀行に出る名前）と金額で、請求とつき合わせる</p>
  </div>
  <div>
    <div class="box"><h2>請求一覧（Excel）── 動かしたあと</h2>
      <p class="arrow">入金日と状態をフローが書きこんだ（緑＝ぴったり、黄＝振込手数料を引かれた入金）</p>
      <table><tr><th>請求番号</th><th>取引先</th><th>請求額</th><th>入金日</th><th>状態</th></tr>{inv_rows}</table>
      <p class="note">灰色の INV-1207 は、動かす前から入金済み。何も書いていない3件は、まだ入金がない請求</p>
    </div>
    <div class="box chk" style="margin-top:16px"><h2>「要確認」シート ── 合わなかった入金</h2>
      <table><tr><th>入金日</th><th>振込名義</th><th>金額</th><th>理由</th></tr>{chk_rows}</table>
      <p class="note">個人名での振り込み・金額が足りない入金・入金済みの請求への二重払いは、自動で消し込まずに人が確かめる</p>
    </div>
  </div>
</div></body></html>'''

def shot(name, page, w, h):
    hp = os.path.join(WORK, name + '.html')
    open(hp, 'w', encoding='utf-8').write(page)
    png = os.path.join(WORK, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=6000',
                    '--force-device-scale-factor=2', f'--window-size={w},{h}', f'--screenshot={png}',
                    'file:///' + hp.replace('\\', '/')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    return png

def to_webp(im, out, width):
    im = im.convert('RGB')
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(out, 'WEBP', quality=86)
    return im.size

# 1. 実際の画面：フローの後半と、完了メッセージ（左右のパネルや個人のフォルダ名が出る変数欄は入れない）
run = Image.open(os.path.join(WORK, 'pad-run.png')).crop((180, 125, 1480, 985))
print(1, to_webp(run, os.path.join(ROOT, 'images', 'works', 'pad-nyukin-1.webp'), 1600))
# 2. 動かす前と後の表
p2 = shot('pad-table', table_html, 1500, 860)
im2 = Image.open(p2)
print(2, to_webp(im2, os.path.join(ROOT, 'images', 'works', 'pad-nyukin-2.webp'), 1600))
# 作品一覧のカード用：表の上の部分
cov = im2.convert('RGB').crop((0, 0, im2.width, round(im2.width * 0.52)))
print('cover', to_webp(cov, os.path.join(ROOT, 'images', 'covers', 'pad-nyukin.webp'), 1200))
