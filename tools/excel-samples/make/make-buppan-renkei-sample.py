# 物販の「仕入れ・販売・在庫・月別の集計」をつないだ見本（架空データ）を Excel で作る
# 入力するのは仕入れと販売の2つのシートだけ。在庫と月別の集計は関数で自動で出る
# 使い方：python make-buppan-renkei-sample.py 保存先.xlsx
import sys
from datetime import date
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule


# 条件付き書式の塗りは、開始色と終了色の両方を入れないとExcelで色がつかない
def cf(fill):
    c = fill.fgColor.rgb
    return PatternFill(fill_type="solid", start_color=c, end_color=c)


out = sys.argv[1]
thin = Side(style="thin", color="BBBBBB")
border = Border(left=thin, right=thin, top=thin, bottom=thin)
in_fill = PatternFill("solid", fgColor="DDE7F0")    # 入力する列の見出し（青）
auto_fill = PatternFill("solid", fgColor="E3EEDF")  # 自動で出る列の見出し（緑）
warn_fill = PatternFill("solid", fgColor="FFE08A")
red_fill = PatternFill("solid", fgColor="F9DADA")
NOTE = "※見本です。仕入れ先・商品・金額はすべて架空のデータです。"
YEN = '#,##0'
LAST = 300  # 入力できる行の最後


def sheet(ws, title, note, header, auto_cols, widths):
    """見出し・注意書き・表の見出しを書く（auto_cols は自動で出る列の番号）"""
    ws["A1"] = title
    ws["A1"].font = Font(bold=True, size=13)
    ws["A2"] = note
    ws["A2"].font = Font(color="666666", size=9)
    for c, h in enumerate(header, 1):
        cell = ws.cell(row=4, column=c, value=h)
        cell.font = Font(bold=True)
        cell.fill = auto_fill if c in auto_cols else in_fill
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for c, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.row_dimensions[4].height = 32
    ws.freeze_panes = "A5"


def put(ws, r, c, v, fmt=None):
    """1マス書いて枠をつける"""
    cell = ws.cell(row=r, column=c, value=v)
    cell.border = border
    if fmt:
        cell.number_format = fmt
    return cell


wb = Workbook()

# 1. 商品マスタ
ws = wb.active
ws.title = "1_商品マスタ"
sheet(ws, "商品マスタ（見本）", NOTE + "　商品をふやすときは、ここに1行足すだけです。",
      ["商品コード", "商品名", "仕入れ先", "販売価格（円）", "発注点", "販売手数料率"], [], [11, 32, 15, 12, 9, 12])
items = [
    ["P001", "ステンレス保温ボトル 500ml", "A商店（架空）", 2480, 5, 0.10],
    ["P002", "木製カッティングボード 中", "A商店（架空）", 1580, 3, 0.10],
    ["P003", "シリコン製 鍋つかみ 2個セット", "Cマート（架空）", 980, 5, 0.10],
    ["P004", "折りたたみランドリーバスケット", "Bストア（架空）", 1980, 3, 0.10],
    ["P005", "珪藻土バスマット", "Bストア（架空）", 2280, 4, 0.10],
    ["P006", "LEDデスクライト（USB）", "Cマート（架空）", 2980, 3, 0.10],
]
for r, row in enumerate(items, 5):
    for c, v in enumerate(row, 1):
        put(ws, r, c, v, YEN if c == 4 else ('0%' if c == 6 else None))
ws["H4"] = "発注点：在庫がこの数以下になったら「要発注」にします。"
ws["H4"].font = Font(color="666666", size=9)
MASTER = "'1_商品マスタ'!$A$5:$F$100"

# 2. 仕入れ（入力するシート）
ws = wb.create_sheet("2_仕入れ")
sheet(ws, "仕入れの記録（見本）", NOTE + "　青い見出しの列だけ入力します。商品名と金額は自動で出ます。",
      ["日付", "商品コード", "商品名", "数量", "仕入れ単価（円）", "仕入れ金額（円）", "メモ"], [3, 6], [12, 11, 30, 8, 13, 13, 26])
buys = [
    (date(2026, 11, 5), "P001", 10, 1200, ""), (date(2026, 11, 5), "P002", 6, 980, ""),
    (date(2026, 11, 12), "P003", 10, 700, ""), (date(2026, 11, 20), "P004", 5, 1100, ""),
    (date(2026, 11, 20), "P005", 6, 1300, ""), (date(2026, 11, 28), "P006", 4, 1700, ""),
    (date(2026, 12, 3), "P001", 6, 1250, "仕入れ値が50円上がった"), (date(2026, 12, 8), "P003", 5, 700, ""),
]
for r in range(5, LAST + 1):
    i = r - 5
    if i < len(buys):
        d, code, qty, price, memo = buys[i]
        put(ws, r, 1, d, "yyyy/mm/dd"); put(ws, r, 2, code); put(ws, r, 4, qty); put(ws, r, 5, price, YEN); put(ws, r, 7, memo)
    else:
        for c in (1, 2, 4, 5, 7):
            put(ws, r, c, None, "yyyy/mm/dd" if c == 1 else (YEN if c == 5 else None))
    put(ws, r, 3, f'=IF(B{r}="","",IFERROR(VLOOKUP(B{r},{MASTER},2,FALSE),"コードがありません"))')
    put(ws, r, 6, f'=IF(OR(D{r}="",E{r}=""),"",D{r}*E{r})', YEN)
BUY_ROWS = f"$5:${LAST}"

# 3. 販売（入力するシート）
ws = wb.create_sheet("3_販売")
sheet(ws, "販売の記録（見本）", NOTE + "　青い見出しの列だけ入力します。売上・手数料・原価・利益は自動で計算し、赤字の行は赤くなります。",
      ["日付", "注文番号", "商品コード", "商品名", "数量", "販売単価（円）", "売上（円）", "手数料（円）", "送料（円）", "仕入れ原価（円）", "利益（円）"],
      [4, 6, 7, 8, 10, 11], [12, 10, 11, 30, 7, 12, 11, 11, 10, 13, 11])
sales = [
    (date(2026, 11, 8), "A-1001", "P001", 2, 520), (date(2026, 11, 10), "A-1002", "P002", 1, 520),
    (date(2026, 11, 14), "A-1003", "P003", 2, 210), (date(2026, 11, 18), "A-1004", "P001", 3, 520),
    (date(2026, 11, 22), "A-1005", "P005", 2, 750), (date(2026, 11, 25), "A-1006", "P004", 1, 750),
    (date(2026, 11, 29), "A-1007", "P001", 2, 520), (date(2026, 12, 1), "A-1008", "P005", 3, 750),
    (date(2026, 12, 2), "A-1009", "P002", 2, 520), (date(2026, 12, 4), "A-1010", "P006", 2, 750),
    (date(2026, 12, 6), "A-1011", "P003", 5, 210), (date(2026, 12, 9), "A-1012", "P001", 4, 520),
    (date(2026, 12, 10), "A-1013", "P005", 1, 750), (date(2026, 12, 11), "A-1014", "P002", 1, 520),
    (date(2026, 12, 12), "A-1015", "P001", 2, 520),
]
for r in range(5, LAST + 1):
    i = r - 5
    if i < len(sales):
        d, no, code, qty, ship = sales[i]
        put(ws, r, 1, d, "yyyy/mm/dd"); put(ws, r, 2, no); put(ws, r, 3, code); put(ws, r, 5, qty); put(ws, r, 9, ship, YEN)
    else:
        for c in (1, 2, 3, 5, 9):
            put(ws, r, c, None, "yyyy/mm/dd" if c == 1 else (YEN if c == 9 else None))
    put(ws, r, 4, f'=IF(C{r}="","",IFERROR(VLOOKUP(C{r},{MASTER},2,FALSE),"コードがありません"))')
    put(ws, r, 6, f'=IF(C{r}="","",IFERROR(VLOOKUP(C{r},{MASTER},4,FALSE),""))', YEN)
    put(ws, r, 7, f'=IF(OR(E{r}="",F{r}=""),"",E{r}*F{r})', YEN)
    put(ws, r, 8, f'=IF(G{r}="","",ROUND(G{r}*IFERROR(VLOOKUP(C{r},{MASTER},6,FALSE),0),0))', YEN)
    # 原価は「これまでの仕入れの平均単価 × 数量」（在庫シートの平均単価を使う）
    put(ws, r, 10, f"=IF(G{r}=\"\",\"\",E{r}*IFERROR(VLOOKUP(C{r},'4_在庫'!$A$5:$G$100,7,FALSE),0))", YEN)
    put(ws, r, 11, f'=IF(G{r}="","",G{r}-H{r}-N(I{r})-J{r})', YEN)
# 赤字（利益がマイナス）の行に色をつける
ws.conditional_formatting.add(f"A5:K{LAST}", FormulaRule(formula=['AND($K5<>"",$K5<0)'], fill=cf(red_fill)))

# 4. 在庫（すべて自動）
ws = wb.create_sheet("4_在庫")
sheet(ws, "在庫の一覧（見本・すべて自動）", NOTE + "　仕入れと販売のシートから数えます。発注点以下は黄色、在庫切れは赤になります。",
      ["商品コード", "商品名", "仕入れ数", "販売数", "在庫数", "発注点", "平均仕入れ単価（円）", "在庫金額（円）", "状態"],
      range(1, 10), [11, 30, 9, 9, 9, 9, 13, 13, 10])
B, S = "'2_仕入れ'", "'3_販売'"
for r in range(5, 5 + len(items)):
    m = r  # 商品マスタの同じ行
    put(ws, r, 1, f"='1_商品マスタ'!A{m}")
    put(ws, r, 2, f"='1_商品マスタ'!B{m}")
    put(ws, r, 3, f"=SUMIF({B}!$B$5:$B${LAST},A{r},{B}!$D$5:$D${LAST})")
    put(ws, r, 4, f"=SUMIF({S}!$C$5:$C${LAST},A{r},{S}!$E$5:$E${LAST})")
    put(ws, r, 5, f"=C{r}-D{r}")
    put(ws, r, 6, f"='1_商品マスタ'!E{m}")
    put(ws, r, 7, f"=IF(C{r}=0,\"\",ROUND(SUMIF({B}!$B$5:$B${LAST},A{r},{B}!$F$5:$F${LAST})/C{r},0))", YEN)
    put(ws, r, 8, f'=IF(G{r}="","",E{r}*G{r})', YEN)
    put(ws, r, 9, f'=IF(E{r}<=0,"在庫切れ",IF(E{r}<=F{r},"要発注","OK"))')
end = 4 + len(items)
ws.conditional_formatting.add(f"A5:I{end}", FormulaRule(formula=['$I5="在庫切れ"'], fill=cf(red_fill)))
ws.conditional_formatting.add(f"A5:I{end}", FormulaRule(formula=['$I5="要発注"'], fill=cf(warn_fill)))
r = end + 2
ws.cell(row=r, column=1, value="在庫金額の合計").font = Font(bold=True)
put(ws, r, 8, f"=SUM(H5:H{end})", YEN).font = Font(bold=True)
ws.cell(row=r + 1, column=1, value="要発注・在庫切れの数").font = Font(bold=True)
put(ws, r + 1, 9, f'=COUNTIF(I5:I{end},"要発注")+COUNTIF(I5:I{end},"在庫切れ")').font = Font(bold=True)

# 5. 月別の集計（すべて自動）
ws = wb.create_sheet("5_月別の集計")
sheet(ws, "月別の売上と利益（見本・すべて自動）", NOTE + "　月の欄（その月の1日）を足すと、その月の集計が出ます。",
      ["月", "注文数", "売上（円）", "手数料（円）", "送料（円）", "仕入れ原価（円）", "利益（円）", "利益率"],
      range(2, 9), [11, 9, 12, 12, 11, 13, 12, 9])
for r, m in enumerate([date(2026, 11, 1), date(2026, 12, 1)], 5):
    put(ws, r, 1, m, "yyyy/mm")
    rng = f'{S}!$A$5:$A${LAST},">="&A{r},{S}!$A$5:$A${LAST},"<"&EDATE(A{r},1)'
    put(ws, r, 2, f'=COUNTIFS({rng})')
    for c, col in zip(range(3, 8), "GHIJK"):
        put(ws, r, c, f"=SUMIFS({S}!${col}$5:${col}${LAST},{rng})", YEN)
    put(ws, r, 8, f'=IF(C{r}=0,"",G{r}/C{r})', "0.0%")
put(ws, 7, 1, "合計").font = Font(bold=True)
for c in range(2, 8):
    put(ws, 7, c, f"=SUM({get_column_letter(c)}5:{get_column_letter(c)}6)", YEN if c > 2 else None).font = Font(bold=True)
put(ws, 7, 8, '=IF(C7=0,"",G7/C7)', "0.0%").font = Font(bold=True)

# 入力規則：商品コードは商品マスタから選ぶ・数量は1以上の整数
for name, col in (("2_仕入れ", "B"), ("3_販売", "C")):
    s = wb[name]
    dv = DataValidation(type="list", formula1="='1_商品マスタ'!$A$5:$A$100", allow_blank=True,
                        error="商品マスタにあるコードを選んでください。", showErrorMessage=True)
    s.add_data_validation(dv); dv.add(f"{col}5:{col}{LAST}")
    qcol = "D" if name == "2_仕入れ" else "E"
    dq = DataValidation(type="whole", operator="greaterThanOrEqual", formula1="1", allow_blank=True,
                        error="数量は1以上の整数で入れてください。", showErrorMessage=True)
    s.add_data_validation(dq); dq.add(f"{qcol}5:{qcol}{LAST}")

# 6. しくみと使い方
ws = wb.create_sheet("6_しくみと使い方")
lines = [
    "しくみと使い方（見本）",
    "",
    "■ 入力するのは2つのシートだけです",
    "・仕入れたら「2_仕入れ」に1行、売れたら「3_販売」に1行足します（青い見出しの列だけ）。",
    "・商品コードはプルダウンで選びます。商品名・販売単価・手数料は商品マスタから自動で入ります。",
    "",
    "■ 自動で出るもの",
    "・「4_在庫」：商品ごとの仕入れ数・販売数・在庫数・平均仕入れ単価。発注点以下は黄色、在庫切れは赤。",
    "・「5_月別の集計」：月ごとの注文数・売上・手数料・送料・原価・利益・利益率。",
    "・販売の利益は「売上 − 手数料 − 送料 − 仕入れ原価（平均仕入れ単価×数量）」で計算します。",
    "・送料がかかって赤字になった注文は赤くなるので、送料の見直しが必要な商品がわかります。",
    "",
    "■ 気をつけていること",
    "・計算式の入った列（緑の見出し）は触らずに使えるようにしています。",
    "・商品マスタにないコードを入れると「コードがありません」と出て、入れまちがいに気づけます。",
    "・関数は VLOOKUP・SUMIF・SUMIFS・COUNTIFS・EDATE など、Googleスプレッドシートにもあるものだけです。",
    "",
    "■ Googleスプレッドシートに入れた場合（GAS）",
    "・毎朝、「4_在庫」を見て、要発注と在庫切れの商品をメールで知らせるしくみを足せます。",
    "・コードは見本と一緒にお渡しします（ポートフォリオの tools/excel-samples/gas/stock-alert.gs）。",
]
for i, t in enumerate(lines, 1):
    ws.cell(row=i, column=1, value=t)
ws["A1"].font = Font(bold=True, size=13)
ws.column_dimensions["A"].width = 100

wb.active = 3  # 開いたときは在庫のシート
wb.save(out)
print("ok")
