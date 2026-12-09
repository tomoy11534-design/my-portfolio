# 作品ページの画像を作る
# 1. 実際に動かしたスプレッドシートの画面（work/sheet-run.jpg）から、表の部分を切り出す
# 2. 12/19 の予定を時間の帯にした図。見本の予定と候補は code.gs をそのまま動かして取り出す
import json, os, subprocess, html
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
os.makedirs(WORK, exist_ok=True)

# code.gs を Node で動かして、12/19 の予定と「スタジオ撮影（洋装）」の 13:30 の候補を取り出す
JS = r'''
const fs=require('fs'),path=require('path');const m={exports:{}};
new Function('module',fs.readFileSync(path.join(process.argv[2],'code.gs'),'utf8'))(m);
const {toMin,parseBooking,parseStaffEntry,parseMainAllDay,findSlots,planFromRow,SAMPLE_PLANS,SAMPLE_DAYS}=m.exports;
const d=SAMPLE_DAYS[0];const day={weekendOrHoliday:true,bookings:[],studioBlocks:[],off:[],staff:[],warnings:[]};
d.main.forEach(([t,a,z,desc])=>{if(/^スタジオ両方使/.test(t))day.studioBlocks.push({from:toMin(a),to:toMin(z)});else day.bookings.push(parseBooking(t,toMin(a),toMin(z),desc));});
d.allDay.forEach(t=>{const x=parseMainAllDay(t);if(x&&x.type==='休み')day.off.push(x.name);});
d.staff.forEach(t=>day.staff.push(parseStaffEntry(t)));
const plan=planFromRow(SAMPLE_PLANS[0].map(String));const r=findSlots(plan,day);
console.log(JSON.stringify({day,slot:r.slots.find(x=>x.start===810),starts:r.slots.map(x=>x.start)}));
'''
js_path = os.path.join(WORK, 'dump.js')
open(js_path, 'w', encoding='utf-8').write(JS)
data = json.loads(subprocess.run(['node', js_path, HERE], capture_output=True, text=True, encoding='utf-8', check=True).stdout)
day, slot = data['day'], data['slot']

T0, T1 = 10 * 60, 21 * 60          # 図の横軸：10:00〜21:00
W = 1080                           # 帯の幅（px）
def x(m): return round((m - T0) / (T1 - T0) * W)
def e(s): return html.escape(str(s))
def hm(m): return f'{m // 60}:{m % 60:02d}'

rows = []  # (見出し, [(from, to, 文字, 種類)])
for r in range(1, 5):
    bars = [(b['start'], b['end'], b['title'].split(')')[-1] + 'さま', 'book') for b in day['bookings'] if b['room'] == r]
    bars += [(b['end'], b['end'] + 30, '空ける', 'gap') for b in day['bookings'] if b['room'] == r]
    rows.append((f'支度部屋{r}', bars))
for kind in ['モダン', 'クラシック']:
    bars = [(b['studio']['from'], b['studio']['to'], b['title'].split(')')[-1] + 'さま', 'book') for b in day['bookings'] if b['studio'] and b['studio']['kind'] == kind]
    bars += [(s['from'], s['to'], '両方使', 'block') for s in day['studioBlocks']]
    rows.append((f'スタジオ（{kind}）', bars))
for role, names in [('カメラ', ['田中', '伊藤', '小林', '山口']), ('ヘアメイク', ['鈴木', '渡辺', '加藤', '吉田'])]:
    for n in names:
        bars = [(b['start'], b['end'], b['title'].split(')')[-1] + 'さまの担当', 'book') for b in day['bookings'] if any(p['name'] == n for p in b['staff'])]
        ent = next((s for s in day['staff'] if s.get('ok') and s['name'] == n), None)
        if n in day['off']:
            bars = [(T0, T1, '休み', 'off')]
        elif ent and ent['to'] < 24 * 60:
            bars.append((ent['to'], T1, f'{hm(ent["to"])}まで', 'off'))
        rows.append((f'{role} {n}', bars))

c0, c1 = slot['start'], slot['end']
st = slot['studio'].split(' ')
sa, sz = [int(p.split(':')[0]) * 60 + int(p.split(':')[1]) for p in st[1].split('-')]
picked = {f'支度部屋{slot["room"]}': (c0, c1), f'スタジオ（{st[0]}）': (sa, sz),
          f'カメラ {slot["team"]["カメラ"][0]}': (c0, c1), f'ヘアメイク {slot["team"]["ヘアメイク"][0]}': (c0, c1)}

grid = ''.join(f'<div class="tick" style="left:{x(h * 60)}px">{h}:00</div>' for h in range(10, 22))
body = ''
for label, bars in rows:
    cells = ''.join(f'<div class="bar {k}" style="left:{x(a)}px;width:{x(z) - x(a)}px">{e(t)}</div>' for a, z, t, k in bars)
    if label in picked:
        a, z = picked[label]
        cells += f'<div class="bar pick" style="left:{x(a)}px;width:{x(z) - x(a)}px">候補</div>'
    body += f'<div class="row"><div class="lab">{e(label)}</div><div class="lane">{cells}</div></div>'

PAGE = f'''<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<style>
 body {{ margin:0; padding:34px 40px; background:#f2f7f7; font-family:'Noto Sans JP','Yu Gothic UI',sans-serif; color:#1d2b2b; width:1360px; }}
 h1 {{ font-size:27px; margin:0 0 4px; color:#0a6e6e; }}
 .sub {{ font-size:15px; color:#566; margin:0 0 16px; }}
 .box {{ background:#fff; border-radius:12px; padding:16px 18px 10px; box-shadow:0 3px 12px rgba(10,60,60,.08); }}
 .row {{ display:flex; align-items:center; height:30px; border-bottom:1px solid #edf2f2; }}
 .lab {{ width:150px; font-size:14px; font-weight:500; flex:none; }}
 .lane {{ position:relative; width:{W}px; height:24px; }}
 .ticks {{ position:relative; width:{W}px; height:20px; margin-left:150px; }}
 .tick {{ position:absolute; font-size:12px; color:#788; transform:translateX(-50%); }}
 .bar {{ position:absolute; top:2px; height:20px; border-radius:5px; font-size:12px; line-height:20px; padding:0 6px; box-sizing:border-box; overflow:hidden; white-space:nowrap; }}
 .book {{ background:#cfd8dc; color:#37474f; }}
 .gap {{ background:repeating-linear-gradient(45deg,#e0e6e8 0 4px,#f3f5f6 4px 8px); color:#789; }}
 .block {{ background:#ffd9c7; color:#8a3b12; }}
 .off {{ background:#eceff1; color:#9aa; }}
 .pick {{ background:rgba(11,143,143,.22); border:2px solid #0b8f8f; color:#065e5e; font-weight:700; }}
 .legend {{ margin-top:12px; font-size:14px; color:#455; line-height:1.7; }}
 .legend b {{ color:#0a6e6e; }}
</style></head><body>
<h1>12/19（土）の予定と、候補が決まる理由</h1>
<p class="sub">架空の「ひかりフォトスタジオ」。プラン「スタジオ撮影（洋装）」（支度から帰宅まで3時間、支度の90分後にスタジオ60分）を探したときの、{hm(c0)}開始の候補</p>
<div class="box">
<div class="ticks">{grid}</div>
{body}
</div>
<p class="legend">緑の枠が候補：<b>支度部屋{slot["room"]}・{e(slot["studio"])}・カメラ {e(slot["team"]["カメラ"][0])}・ヘアメイク {e(slot["team"]["ヘアメイク"][0])}</b>。
支度部屋1〜3はほかのお客様（使い終わってから30分空ける）、モダンは13時台、14〜15時は「スタジオ両方使」で埋まっている。
田中・鈴木・伊藤・渡辺はほかの撮影の担当と重なり、小林は15時まで、吉田は休みなので外れる。</p>
</body></html>'''

def shot(name, page, w, h):
    hp = os.path.join(WORK, name + '.html')
    open(hp, 'w', encoding='utf-8').write(page)
    png = os.path.join(WORK, name + '.png')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=6000',
                    '--force-device-scale-factor=2', f'--window-size={w},{h}', f'--screenshot={png}',
                    'file:///' + hp.replace('\\', '/')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    return Image.open(png)

def to_webp(im, out, width):
    im = im.convert('RGB')
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(out, 'WEBP', quality=86)
    return im.size

# 1. 実際の画面：表の部分だけ（アカウントのアイコンや右のパネルは入れない）
run = Image.open(os.path.join(WORK, 'sheet-run.jpg')).crop((0, 128, 1005, 700))
print(1, to_webp(run, os.path.join(ROOT, 'images', 'works', 'studio-slots-1.webp'), 1600))
# 2. 時間の帯の図
im2 = shot('studio-timeline', PAGE, 1440, 690)
print(2, to_webp(im2, os.path.join(ROOT, 'images', 'works', 'studio-slots-2.webp'), 1600))
# 作品一覧のカード用：実際の画面の上の部分
cov = run.crop((0, 0, run.width, round(run.width * 0.52)))
print('cover', to_webp(cov, os.path.join(ROOT, 'images', 'covers', 'studio-slots.webp'), 1200))
