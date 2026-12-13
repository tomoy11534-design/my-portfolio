# 6項目の照合チェック表（見本・架空データ）を作る
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.formatting.rule import FormulaRule

# 条件付き書式の塗りは、開始色と終了色の両方を入れないとExcelで色がつかない
def cf(fill):
    c = fill.fgColor.rgb
    return PatternFill(fill_type="solid", start_color=c, end_color=c)

wb = Workbook()
ws = wb.active
ws.title = "照合"
thin = Side(style="thin", color="999999")
box = Border(left=thin, right=thin, top=thin, bottom=thin)
head = PatternFill("solid", fgColor="DDEBF7")

ws["A1"] = "照合チェック表（見本・架空のデータです）"
ws["A1"].font = Font(bold=True, size=13)
ws["A2"] = "資料の値と入力済みの値を並べると、食い違いに自動で色がつきます（空白・全角半角のちがいも拾います）"

hdr = ["項目", "資料の記載（正しい）", "入力済みデータ", "判定"]
for c, h in enumerate(hdr, 1):
    x = ws.cell(row=4, column=c, value=h)
    x.font = Font(bold=True); x.fill = head; x.border = box

rows = [
    ("名称", "木製ブックスタンド", "木製ブックスタンド"),
    ("分野", "インテリア雑貨", "インテリア小物"),
    ("容量サイズ", "W30×D15×H20cm", "W30×D15×H20cm"),
    ("素材仕様", "天然木（パイン）", "天然木（パイン）"),
    ("カラー", "ナチュラル", "ブラウン"),
    ("特徴", "折りたたみ可・工具不要", "折りたたみ可・工具必要"),
]
for i, (k, a, b) in enumerate(rows, 5):
    ws.cell(row=i, column=1, value=k)
    ws.cell(row=i, column=2, value=a)
    ws.cell(row=i, column=3, value=b)
    # 全角半角・前後の空白をそろえてから比べる
    ws.cell(row=i, column=4, value=f'=IF(ASC(TRIM(B{i}))=ASC(TRIM(C{i})),"一致","食い違い")')
    for c in range(1, 5):
        ws.cell(row=i, column=c).border = box

red = PatternFill("solid", fgColor="FCE4D6")
ws.conditional_formatting.add("A5:D10", FormulaRule(formula=['$D5="食い違い"'], fill=cf(red)))
ws["A12"] = "食い違いの数"
ws["B12"] = '=COUNTIF(D5:D10,"食い違い")'
ws["A12"].font = Font(bold=True)

# 返信用の形（項目／入力済み／正しい記載）
ws["A14"] = "返信用の一覧（食い違いだけ）"
ws["A14"].font = Font(bold=True)
for c, h in enumerate(["項目", "入力済みデータの記載", "正しい記載"], 1):
    x = ws.cell(row=15, column=c, value=h); x.font = Font(bold=True); x.fill = head; x.border = box
diffs = [(k, b, a) for k, a, b in rows if a != b]
for i, (k, b, a) in enumerate(diffs, 16):
    for c, v in enumerate((k, b, a), 1):
        ws.cell(row=i, column=c, value=v).border = box

for col, w in zip("ABCD", (14, 28, 28, 12)):
    ws.column_dimensions[col].width = w

ws2 = wb.create_sheet("作業の手順")
steps = [
    "作業の手順（1件 約8分の想定）",
    "1. 資料の6項目を「資料の記載」列に写す（コピー貼り付け）",
    "2. 入力済みデータを「入力済みデータ」列に貼る",
    "3. 判定が「食い違い」の行を目で見て、本当にちがうか確かめる",
    "4. 食い違いを「項目／入力済み／正しい記載」の3点で返信する",
    "5. 数字・単位（cm・mm）、全角半角、送りがなは特に注意して見る",
]
for i, s in enumerate(steps, 1):
    ws2.cell(row=i, column=1, value=s)
ws2["A1"].font = Font(bold=True)
ws2.column_dimensions["A"].width = 70

import sys
# 保存先は引数で渡す（例：python make-shogo6-sample.py works/files/shogo-6items-sample.xlsx）
wb.save(sys.argv[1])
print("ok", len(diffs))
