# 物販サイトの出品データ入力の見本（架空データ）を Excel で作る
# 仕入れ先の商品情報の転記・在庫と価格の確認・出品してよいかの確認と報告
import sys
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
head_fill = PatternFill("solid", fgColor="DDE7F0")
warn_fill = PatternFill("solid", fgColor="FFE08A")
red_fill = PatternFill("solid", fgColor="F9DADA")
NOTE = "※見本です。仕入れ先・商品・価格はすべて架空のデータです。"


def table(ws, title, note, header, rows, widths):
    """見出し・注意書き・表を書く"""
    ws["A1"] = title
    ws["A1"].font = Font(bold=True, size=13)
    ws["A2"] = note
    ws["A2"].font = Font(color="666666", size=9)
    for c, h in enumerate(header, 1):
        cell = ws.cell(row=4, column=c, value=h)
        cell.font = Font(bold=True)
        cell.fill = head_fill
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for r, row in enumerate(rows, 5):
        for c, v in enumerate(row, 1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = border
            cell.alignment = Alignment(vertical="top", wrap_text=True)
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A5"


wb = Workbook()
ws = wb.active
ws.title = "出品データ"
header = ["No.", "仕入れ先", "商品名（転記）", "JAN／型番", "仕入れ値(円)", "販売価格(円)", "利益(円)",
          "在庫", "確認日", "出品してよいか", "判断の理由・気になること"]
rows = [
    [1, "A商店（架空）", "ステンレス保温ボトル 500ml ホワイト", "4900000000017", 1200, 2480, None, "あり", "2026/12/13", "OK", ""],
    [2, "A商店（架空）", "木製カッティングボード 中", "4900000000024", 980, 1580, None, "残りわずか", "2026/12/13", "OK", "在庫が3つ。次回の確認で売り切れていないか見る"],
    [3, "Bストア（架空）", "ブランド風 腕時計（ノーブランド）", "なし", 1500, 4980, None, "あり", "2026/12/13", "要相談",
     "商品名に有名ブランドに似た言葉がある。偽物と思われるおそれがあるので、出品前にご判断ください"],
    [4, "Bストア（架空）", "モバイルバッテリー 10000mAh", "4900000000031", 2100, 2980, None, "あり", "2026/12/13", "要相談",
     "PSEマークの表示が商品ページで確認できない。表示の有無をご確認ください"],
    [5, "Cマート（架空）", "シリコン製 鍋つかみ 2個セット", "4900000000048", 700, 980, None, "なし", "2026/12/13", "NG",
     "仕入れ先で在庫切れ。入荷したら再確認"],
]
table(ws, "出品データ（見本）", NOTE + "　利益は自動計算。利益が少ないもの・要相談・NGに色がつきます。",
      header, rows, [5, 14, 30, 15, 11, 11, 10, 11, 12, 12, 44])
last = 4 + 300
for r in range(5, last + 1):
    ws[f"G{r}"] = f'=IF(OR(E{r}="",F{r}=""),"",F{r}-E{r})'
    for col in "EFG":
        ws[f"{col}{r}"].number_format = "#,##0"
for formula, rng in [('"あり,残りわずか,なし"', f"H5:H{last}"), ('"OK,要相談,NG"', f"J5:J{last}")]:
    dv = DataValidation(type="list", formula1=formula, allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(rng)
ws.conditional_formatting.add(f"A5:K{last}", FormulaRule(formula=['$J5="NG"'], fill=cf(red_fill)))
ws.conditional_formatting.add(f"A5:K{last}", FormulaRule(formula=['$J5="要相談"'], fill=cf(warn_fill)))
ws.conditional_formatting.add(f"G5:G{last}", FormulaRule(formula=['AND($G5<>"",$G5<300)'], fill=cf(warn_fill)))

# 確認の手順
ck = wb.create_sheet("確認の手順")
ck["A1"] = "1件ごとの確認の手順（見本）"
ck["A1"].font = Font(bold=True, size=13)
steps = [
    "1. 仕入れ先のページを開き、商品名・型番・価格を指示書の形式で転記する",
    "2. 転記した値を、元のページともう一度見くらべる（数字は1けたずつ）",
    "3. 在庫を「あり／残りわずか／なし」で記録し、確認日を入れる",
    "4. 出品してよいかを確認する",
    "   ・ブランド名やキャラクター名に似た言葉がないか（偽物と思われないか）",
    "   ・電気製品は PSE マークなど、必要な表示があるか",
    "   ・出品が禁止・制限されている品目でないか",
    "5. 迷ったものは自分で「要相談」と判断し、理由を書いて残す（推測で OK にしない）",
    "6. 1日の終わりに、件数と「要相談・NG」の数をまとめてご報告する",
    "",
    "※実際の作業では、いただく指示書のルールを優先します。",
]
for i, s in enumerate(steps, 3):
    ck.cell(row=i, column=1, value=s)
ck.column_dimensions["A"].width = 90

wb.save(out)
print("ok")
