# 作品ページの画像を作る：本物のGoogleで動かした結果（2026-12-15 17:28〜17:36）を、
# そのまま画面・表・メールの形にして撮影する（アカウントのアイコンなどが写らないようにするため）
import os, subprocess, html
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)


def e(s):
    return html.escape(s)


# 1件目（12/16 佐藤 10:00〜13:00）が入ったあとの空き状況（実際のページに出たもの）
DAYS = [
    ('12月16日（水）', [('09:00', '10:00', '佐藤'), ('13:00', '17:00', '佐藤')]),
    ('12月17日（木）', [('09:00', '17:00', '佐藤'), ('13:00', '20:00', '田中')]),
    ('12月18日（金）', [('09:00', '17:00', '佐藤'), ('13:00', '20:00', '田中')]),
]

# 実際の「予約一覧」シート（判定・日付・時間・シッター・保護者・お子さま）
BOOKS = [
    ('B-20261215-001', '空きあり', '12/16', '10:00〜13:00', '佐藤', '山田 様', 'はると・3歳', '【仮】山田様 10:00-13:00 佐藤'),
    ('B-20261215-002', 'ほかの予約と重複', '12/16', '12:00〜14:00', '佐藤', '鈴木 様', 'さくら・5歳', '【仮・重複】鈴木様 12:00-14:00 佐藤'),
    ('B-20261215-003', '受付可の時間外', '12/17', '18:00〜21:00', '田中', '高橋 様', 'そうた・2歳', '【仮・空き未確認】高橋様 18:00-21:00 田中'),
]

# 実際の「日報」シート
REPORTS = [
    ('B-20261215-001', '佐藤', 'お昼ごはんを全部食べました。公園で砂遊びをして、元気に過ごしました。', '承認', '', '保護者へ送信済み 12/15 17:32'),
    ('B-20261215-002', '佐藤', '絵本を読みました。', '差し戻し', '食事の量も書いてください', 'シッターへ差し戻し送信済み 12/15 17:36'),
]

# 実際に「送信の記録」に残った本文
MAIL_PARENT = '''本日はご利用ありがとうございました。
担当：佐藤

お昼ごはんを全部食べました。公園で砂遊びをして、元気に過ごしました。

ぽかぽかシッター（架空）'''

MAIL_SITTER = '''日報の修正をお願いします。

理由：食事の量も書いてください

同じ日報フォームから送り直してください。'''

CSS = '''
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:36px 44px; background:#fbf7f1; font-family:'Noto Sans JP','Yu Gothic UI',sans-serif; color:#3a2e24; }
  h1 { font-size:28px; margin:0 0 4px; color:#b85a1e; }
  .sub { font-size:16px; color:#7a6a5c; margin:0 0 20px; }
  .grid { display:grid; grid-template-columns:430px 1fr; gap:34px; align-items:start; }
  .phone { background:#fff; border:10px solid #3a2e24; border-radius:36px; padding:18px 16px 20px; box-shadow:0 10px 26px rgba(60,40,20,.18); }
  .phone h2 { font-size:19px; text-align:center; margin:4px 0 0; }
  .phone .psub { text-align:center; color:#7a6a5c; font-size:12px; margin:0 0 4px; }
  .day { background:#fbf7f1; border:1px solid #eadfd2; border-radius:12px; padding:8px 12px; margin-top:10px; }
  .day h3 { font-size:15px; margin:0 0 2px; }
  .slot { display:flex; justify-content:space-between; align-items:center; padding:7px 0; border-top:1px solid #f1e8dd; }
  .slot:first-of-type { border-top:none; }
  .time { font-size:17px; font-weight:700; }
  .who { font-size:12px; color:#7a6a5c; }
  .go { padding:7px 12px; border-radius:9px; background:#e07b39; color:#fff; font-weight:700; font-size:14px; }
  .label { font-size:15px; font-weight:700; color:#b85a1e; margin:0 0 8px; }
  table { border-collapse:collapse; width:100%; background:#fff; font-size:15px; }
  th { background:#e8f0e8; text-align:left; padding:9px 10px; font-weight:700; border-bottom:2px solid #d3e0d3; white-space:nowrap; }
  td { padding:9px 10px; border-bottom:1px solid #eee5da; vertical-align:top; line-height:1.5; }
  tr.red td { background:#fde2e2; }
  .judge { display:inline-block; padding:1px 10px; border-radius:99px; font-size:13px; font-weight:700; white-space:nowrap; background:#e3f1e3; color:#2d6a2d; }
  tr.red .judge { background:#f6c6c6; color:#9b2c2c; }
  .events { display:grid; gap:8px; margin-top:22px; }
  .ev { background:#fff; border-left:6px solid #e07b39; border-radius:8px; padding:9px 14px; font-size:16px; box-shadow:0 2px 8px rgba(60,40,20,.07); }
  .ev small { display:block; color:#7a6a5c; font-size:13px; }
  .ev.warn { border-left-color:#c94040; }
  .mails { display:grid; grid-template-columns:1fr 1fr; gap:24px; margin-top:22px; }
  .mail { background:#fff; border-radius:12px; box-shadow:0 4px 14px rgba(60,40,20,.08); overflow:hidden; }
  .mail-head { padding:12px 18px; border-bottom:1px solid #eee5da; background:#fffdf9; }
  .mail-kind { font-size:13px; font-weight:700; letter-spacing:.06em; color:#b85a1e; }
  .mail-subject { font-size:17px; font-weight:700; margin-top:3px; }
  .mail-to { font-size:13px; color:#7a6a5c; margin-top:2px; }
  .mail-body { padding:14px 18px 18px; font-size:15px; line-height:1.75; white-space:pre-wrap; }
  .note { margin-top:16px; font-size:14px; color:#7a6a5c; }
</style>'''

phone = '<div class="phone"><h2>ぽかぽかシッター 空き状況</h2><p class="psub">空いている時間だけを出しています</p>' + ''.join(
    '<div class="day"><h3>{}</h3>{}</div>'.format(e(d), ''.join(
        '<div class="slot"><div><div class="time">{}〜{}</div><div class="who">シッター：{}</div></div><span class="go">この時間で依頼</span></div>'.format(e(a), e(b), e(w))
        for a, b, w in slots)) for d, slots in DAYS) + '</div>'

book_rows = ''.join(
    '<tr class="{}"><td>{}</td><td><span class="judge">{}</span></td><td>{}</td><td>{}</td><td>{}</td><td>{}</td></tr>'.format(
        '' if j == '空きあり' else 'red', e(i), e(j), e(d), e(t), e(s), e(p)) for i, j, d, t, s, p, c, ev in BOOKS)
events = ''.join('<div class="ev{}">{}<small>{} {}</small></div>'.format(
    '' if j == '空きあり' else ' warn', e(ev), e(d), e(t)) for i, j, d, t, s, p, c, ev in BOOKS)

page1 = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>空き状況から予約まで（ぽかぽかシッター・架空）</h1>
<p class="sub">カレンダーの「受付可」から予約の入った時間を引いて表示。フォームから届いた依頼は自動で判定して、予約台帳カレンダーに【仮】で入る</p>
<div class="grid">{phone}<div>
<p class="label">予約一覧シート（送られた3件の判定）</p>
<table><tr><th>予約番号</th><th>判定</th><th>日付</th><th>時間</th><th>シッター</th><th>保護者</th></tr>{rows}</table>
<p class="label" style="margin-top:22px">予約台帳カレンダーに入った予定</p>
<div class="events" style="margin-top:0">{events}</div>
</div></div>
</body></html>'''.format(css=CSS, phone=phone, rows=book_rows, events=events)

rep_rows = ''.join('<tr><td>{}</td><td>{}</td><td>{}</td><td><span class="judge" style="{}">{}</span></td><td>{}</td><td>{}</td></tr>'.format(
    e(i), e(s), e(t), '' if j == '承認' else 'background:#fde7cf;color:#9a4d12', e(j), e(r), e(p)) for i, s, t, j, r, p in REPORTS)


def mail(kind, subject, to, body):
    return ('<div class="mail"><div class="mail-head"><div class="mail-kind">{}</div><div class="mail-subject">{}</div>'
            '<div class="mail-to">宛先：{}</div></div><div class="mail-body">{}</div></div>').format(e(kind), e(subject), e(to), e(body))


page2 = '''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">{css}</head><body>
<h1>日報の確認（承認・差し戻し）</h1>
<p class="sub">シッターが日報フォームから送ると「日報」シートに入る。運営が「判断」で選ぶだけで、決まったメールが出る</p>
<table><tr><th>予約番号</th><th>シッター</th><th>お子さまの様子</th><th>判断</th><th>差し戻しの理由</th><th>処理</th></tr>{rows}</table>
<div class="mails">{m1}{m2}</div>
<p class="note">※ 見本では「設定」シートの「メールを送る」を「いいえ」にしているので、実際には送らず「送信の記録」シートに残した内容です。</p>
</body></html>'''.format(css=CSS, rows=rep_rows,
    m1=mail('承認したとき → 保護者へ', '【本日の様子】B-20261215-001', 'yamada@example.com', MAIL_PARENT),
    m2=mail('差し戻したとき → シッターへ', '【日報の修正のお願い】B-20261215-002', 'sato@example.com', MAIL_SITTER))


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


p1 = shot('sitter-booking', page1, 1500, 760)
p2 = shot('sitter-report', page2, 1500, 625)
print('1', to_webp(p1, os.path.join(ROOT, 'images', 'works', 'sitter-booking-1.webp'), 1600))
print('2', to_webp(p2, os.path.join(ROOT, 'images', 'works', 'sitter-booking-2.webp'), 1600))
# 作品一覧のカード用：空き状況と予約一覧の上の部分を切り出す
im = Image.open(p1).convert('RGB')
cov = im.crop((0, 0, im.width, round(im.width * 0.52)))
cov = cov.resize((1200, round(cov.height * 1200 / cov.width)), Image.LANCZOS)
cov.save(os.path.join(ROOT, 'images', 'covers', 'sitter-booking.webp'), 'WEBP', quality=86)
print('cover', cov.size)
