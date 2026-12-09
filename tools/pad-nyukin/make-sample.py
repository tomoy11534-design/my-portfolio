# 入金の消し込み（Power Automate for desktop）の見本データを作る
# 架空の会社「ひかり設備サービス」の請求一覧（Excel）と、銀行の入金明細（CSV・UTF-8）
# あわせて、消し込みの決まりを Python でも書いて、期待される結果を expected.txt に出す（フローの答え合わせ用）
import csv, os
from datetime import date
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'sample')
os.makedirs(OUT, exist_ok=True)

FEE_MAX = 880  # 振込手数料を差し引かれたとみなす差額の上限（円）

# 請求一覧：請求番号, 取引先, 振込名義（銀行に出る名前）, 請求額, 期日, 入金日, 状態, メモ
INVOICES = [
    ['INV-1201', '山本建設株式会社', 'ｶ)ﾔﾏﾓﾄｹﾝｾﾂ', 165000, date(2026, 12, 10), None, None, None],
    ['INV-1202', 'たかはし商店', 'ﾀｶﾊｼｼﾖｳﾃﾝ', 33000, date(2026, 12, 10), None, None, None],
    ['INV-1203', '有限会社すずき工業', 'ﾕ)ｽｽﾞｷｺｳｷﾞﾖｳ', 88000, date(2026, 12, 15), None, None, None],
    ['INV-1204', 'なかむら歯科', 'ﾅｶﾑﾗｼｶ', 52800, date(2026, 12, 15), None, None, None],
    ['INV-1205', 'いとう不動産', 'ｲﾄｳﾌﾄﾞｳｻﾝ', 110000, date(2026, 12, 20), None, None, None],
    ['INV-1206', '山本建設株式会社', 'ｶ)ﾔﾏﾓﾄｹﾝｾﾂ', 44000, date(2026, 12, 20), None, None, None],
    ['INV-1207', 'こばやし食品', 'ｺﾊﾞﾔｼｼﾖｸﾋﾝ', 27500, date(2026, 11, 30), '2026/12/01', '入金済み', None],
    ['INV-1208', 'わたなべ医院', 'ﾜﾀﾅﾍﾞｲｲﾝ', 66000, date(2026, 12, 25), None, None, None],
]

# 入金明細：日付, 振込名義, 金額（銀行のCSVは文字だけなので金額も文字）
PAYMENTS = [
    ['2026/12/05', 'ｶ)ﾔﾏﾓﾄｹﾝｾﾂ', '165000'],    # ぴったり → INV-1201
    ['2026/12/05', 'ﾀｶﾊｼｼﾖｳﾃﾝ', '32560'],      # 440円少ない → 手数料を引かれた → INV-1202
    ['2026/12/08', 'ﾕ)ｽｽﾞｷｺｳｷﾞﾖｳ', '88000'],   # ぴったり → INV-1203
    ['2026/12/08', 'ﾅｶﾑﾗ ﾀﾛｳ', '52800'],       # 個人名で振り込み → 登録のない名義 → 要確認
    ['2026/12/09', 'ｲﾄｳﾌﾄﾞｳｻﾝ', '100000'],     # 1万円足りない → 要確認
    ['2026/12/09', 'ｶ)ﾔﾏﾓﾄｹﾝｾﾂ', '44000'],     # 同じ取引先の2件目 → INV-1206
    ['2026/12/09', 'ｺﾊﾞﾔｼｼﾖｸﾋﾝ', '27500'],     # もう入金済みの請求にまた入金（二重払い） → 要確認
]

HEAD = ['請求番号', '取引先', '振込名義', '請求額', '期日', '入金日', '状態', 'メモ']

wb = Workbook()
ws = wb.active
ws.title = '請求一覧'
ws.append(HEAD)
for r in INVOICES:
    ws.append(r)
for c in ws[1]:
    c.font = Font(bold=True)
    c.fill = PatternFill('solid', fgColor='DDEBF7')
for row in ws.iter_rows(min_row=2, min_col=4, max_col=4):
    row[0].number_format = '#,##0'
for row in ws.iter_rows(min_row=2, min_col=5, max_col=5):
    row[0].number_format = 'yyyy/mm/dd'
for col, w in zip('ABCDEFGH', [11, 20, 16, 10, 12, 12, 18, 20]):
    ws.column_dimensions[col].width = w
chk = wb.create_sheet('要確認')
chk.append(['入金日', '振込名義', '金額', '理由'])
for c in chk[1]:
    c.font = Font(bold=True)
    c.fill = PatternFill('solid', fgColor='FCE4D6')
for col, w in zip('ABCD', [12, 16, 10, 40]):
    chk.column_dimensions[col].width = w
wb.save(os.path.join(OUT, 'invoices.xlsx'))

with open(os.path.join(OUT, 'bank-payments.csv'), 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f)
    w.writerow(['日付', '振込名義', '金額'])
    w.writerows(PAYMENTS)

# フローと同じ決まりで、期待される結果を出す
used = set()
lines = []
state = {r[0]: r[6] for r in INVOICES}
for day, name, amount in PAYMENTS:
    amount = int(amount)
    matched, name_found = None, False
    for i, inv in enumerate(INVOICES):
        if inv[2] != name:
            continue
        name_found = True
        if state[inv[0]] == '入金済み' or i in used:
            continue
        diff = inv[3] - amount
        if diff == 0:
            matched = (inv[0], '入金済み')
        elif 0 < diff <= FEE_MAX:
            matched = (inv[0], f'入金済み（手数料差引 {diff}円）')
        if matched:
            used.add(i)
            state[inv[0]] = matched[1]
            break
    if matched:
        lines.append(f'{day} {name} {amount:,}円 → {matched[0]} {matched[1]}')
    else:
        reason = '名義は登録あり・金額か請求が合わない' if name_found else '登録のない振込名義'
        lines.append(f'{day} {name} {amount:,}円 → 要確認（{reason}）')
left = [k for k, v in state.items() if not v]
lines.append('未入金のまま：' + '、'.join(left))
open(os.path.join(OUT, 'expected.txt'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print('\n'.join(lines))
