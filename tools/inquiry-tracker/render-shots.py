# 作品ページの画像を作る：本物のGoogleで動かした結果（2026-12-15 7:07 の「問い合わせ一覧」と「通知の記録」）を、
# そのまま表とメールの形にして撮影する（アカウントのアイコンなどが写らないようにするため）
import os, subprocess, html
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)

# 実際のシートの値（松本さんの内容にあった「動作確認用」の注記だけ省いた）（受付番号, 受信日時, お名前, 種類, 内容, 担当, 状態, 最終更新, 経過）
ROWS = [
    ('Q-20261212-001', '12/12 4:06', '山田 花子', '体験・入会', '小学3年の娘の体験レッスンを受けたいです。土曜の午前は空いていますか？', '森', '返信済み', '12/12 9:06', ''),
    ('Q-20261213-001', '12/13 3:06', '佐々木 健', '料金', '兄弟で通う場合の割引はありますか？', '森', '対応中', '12/13 5:06', '50'),
    ('Q-20261213-002', '12/13 6:06', '高橋 美咲', '振替・お休み', '来週の水曜を休みます。振替は金曜にできますか？', '川口', '未対応', '12/13 6:06', '49'),
    ('Q-20261214-001', '12/14 1:06', '伊藤 大輔', 'その他', '教室の近くに駐車場はありますか？', '川口', '未対応', '12/14 1:06', '30'),
    ('Q-20261214-002', '12/14 5:06', '中村 さくら', '体験・入会', '大人のクラスもありますか？仕事帰りの19時以降を希望です。', '森', '対応中', '12/14 6:06', '25'),
    ('Q-20261214-003', '12/14 11:06', '小林 翔', '料金', '教材費は入会金に含まれていますか？', '森', '完了', '12/15 4:06', ''),
    ('Q-20261215-001', '12/15 2:06', '加藤 由美', '振替・お休み', '明日、子どもが熱のため休みます。', '川口', '未対応', '12/15 2:06', '5'),
    ('Q-20261215-002', '12/15 6:06', '吉田 陽菜', '体験・入会', 'オンラインの体験はできますか？', '森', '未対応', '12/15 6:06', '1'),
    ('Q-20261215-003', '12/15 7:07', '松本 葵', '料金', '月謝は口座振替でも支払えますか？', '森', '未対応', '12/15 7:07', '0'),
]

# 実際に「通知の記録」に残った本文
DIGEST_MORI = '''森 さん

未対応・対応中のまま 24時間以上たっている問い合わせが 2件あります。

・Q-20261213-001　佐々木 健 様（料金）　対応中のまま 50時間
　兄弟で通う場合の割引はありますか？
・Q-20261214-002　中村 さくら 様（体験・入会）　対応中のまま 25時間
　大人のクラスもありますか？仕事帰りの19時以降を希望です。

返事をしたら、状態を「返信済み」に変えてください。'''

NEW_MORI = '''森 さん

新しい問い合わせが届きました。担当は 森 さんです。

受付番号：Q-20261215-003
お名前：松本 葵 様
種類：料金
内容：月謝は口座振替でも支払えますか？

返事をしたら「問い合わせ一覧」の状態を「返信済み」に変えてください。'''

CSS = '''
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:40px 44px; background:#f4f7f6; font-family:'Noto Sans JP','Yu Gothic UI',sans-serif; color:#1f2a26; }
  h1 { font-size:30px; margin:0 0 6px; color:#0b6e4f; }
  .sub { font-size:17px; color:#55645d; margin:0 0 22px; }
  table { border-collapse:collapse; width:100%; background:#fff; font-size:16px; }
  th { background:#dcefe4; text-align:left; padding:10px 10px; font-weight:700; border-bottom:2px solid #c9ddd1; white-space:nowrap; }
  td { padding:9px 10px; border-bottom:1px solid #e4ebe7; vertical-align:top; line-height:1.5; }
  tr.red td { background:#f8cbad; }
  tr.done td { color:#9aa39f; }
  td.num { text-align:right; font-weight:700; }
  .state { display:inline-block; padding:1px 10px; border-radius:99px; background:#eef3f0; font-size:14px; white-space:nowrap; }
  .legend { display:flex; gap:18px; font-size:15px; margin:14px 0 0; color:#55645d; }
  .legend span::before { content:""; display:inline-block; width:14px; height:14px; border-radius:3px; margin-right:6px; vertical-align:-2px; background:var(--c); border:1px solid #d5ddd8; }
  .mails { display:grid; grid-template-columns:1fr 1fr; gap:26px; }
  .mail { background:#fff; border-radius:12px; box-shadow:0 4px 14px rgba(20,60,40,.08); overflow:hidden; }
  .mail-head { padding:14px 20px; border-bottom:1px solid #e4ebe7; background:#fbfdfc; }
  .mail-kind { font-size:13px; font-weight:700; letter-spacing:.06em; color:#0b6e4f; }
  .mail-subject { font-size:18px; font-weight:700; margin-top:4px; }
  .mail-to { font-size:14px; color:#6b7a73; margin-top:2px; }
  .mail-body { padding:16px 20px 20px; font-size:16px; line-height:1.75; white-space:pre-wrap; }
  .note { margin-top:18px; font-size:15px; color:#55645d; }
</style>'''

def e(s):
    return html.escape(s)

def row_html(r):
    cls = 'red' if r[8] and int(r[8]) >= 24 else ('done' if r[6] in ('返信済み', '完了') else '')
    cells = [e(r[0]), e(r[1]), e(r[2]), e(r[3]), e(r[4]), e(r[5]), '<span class="state">' + e(r[6]) + '</span>', e(r[7])]
    return '<tr class="{}">{}<td class="num">{}</td></tr>'.format(cls, ''.join('<td>' + c + '</td>' for c in cells), e(r[8]))

table_html = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>問い合わせ一覧（こもれび英会話教室・架空）</h1>
<p class="sub">フォームに届くと1行ふえて、種類で担当が決まる。返事が24時間以上止まっている行は赤くなる</p>
<table><tr><th>受付番号</th><th>受信日時</th><th>お名前</th><th>種類</th><th>内容</th><th>担当</th><th>状態</th><th>最終更新</th><th>経過（時間）</th></tr>
{rows}</table>
<div class="legend"><span style="--c:#f8cbad">24時間以上止まっている</span><span style="--c:#fff">対応が必要</span><span style="--c:#eef1ef">返信済み・完了（灰色の文字）</span></div>
</body></html>'''.format(css=CSS, rows=''.join(row_html(r) for r in ROWS))

def mail(kind, subject, to, body):
    return ('<div class="mail"><div class="mail-head"><div class="mail-kind">{}</div><div class="mail-subject">{}</div>'
            '<div class="mail-to">宛先：{}</div></div><div class="mail-body">{}</div></div>').format(e(kind), e(subject), e(to), e(body))

mails_html = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>担当者に届く知らせ</h1>
<p class="sub">届いたときにすぐ1通、毎朝8時に「止まっているもの」を担当者ごとにまとめて1通</p>
<div class="mails">{m1}{m2}</div>
<p class="note">※ 見本では「設定」シートの「メールを送る」を「いいえ」にしているので、実際には送らず「通知の記録」シートに残した内容です。</p>
</body></html>'''.format(css=CSS,
    m1=mail('届いたとき', '【こもれび英会話教室】新しい問い合わせ Q-20261215-003（料金）', 'mori@example.com', NEW_MORI),
    m2=mail('毎朝8時', '【こもれび英会話教室】返事が止まっている問い合わせ 2件', 'mori@example.com', DIGEST_MORI))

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

p1 = shot('tracker-table', table_html, 1500, 690)
p2 = shot('tracker-mails', mails_html, 1500, 670)
print('1', to_webp(p1, os.path.join(ROOT, 'images', 'works', 'inquiry-tracker-1.webp'), 1600))
print('2', to_webp(p2, os.path.join(ROOT, 'images', 'works', 'inquiry-tracker-2.webp'), 1600))
# 作品一覧のカード用：一覧の上の部分を切り出す
im = Image.open(p1).convert('RGB')
cov = im.crop((0, 0, im.width, round(im.width * 0.52)))
cov = cov.resize((1200, round(cov.height * 1200 / cov.width)), Image.LANCZOS)
cov.save(os.path.join(ROOT, 'images', 'covers', 'inquiry-tracker.webp'), 'WEBP', quality=86)
print('cover', cov.size)
