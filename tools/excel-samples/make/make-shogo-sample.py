# 厚生局の公開データと既存データの照合の見本（架空データ）を Excel で作る
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

out = sys.argv[1]

# 列：医療機関コード・名称・郵便番号・住所・電話・指定年月日
cols = ["医療機関コード", "医療機関名", "郵便番号", "住所", "電話番号", "指定年月日"]

# 先月までに当社で管理しているデータ（架空）
old = [
    ["0110001", "みどり内科クリニック", "730-0001", "広島県広島市中区白島北町1-2-3", "082-000-1001", "2015-04-01"],
    ["0110002", "あおぞら整形外科", "730-0002", "広島県広島市中区白島中町4-5", "082-000-1002", "2018-10-01"],
    ["0110003", "さくら眼科", "730-0003", "広島県広島市中区白島九軒町6-7", "082-000-1003", "2012-06-01"],
    ["0110004", "ひかり歯科医院", "730-0004", "広島県広島市中区東白島町8-9", "082-000-1004", "2009-01-01"],
    ["0110005", "こもれび小児科", "730-0005", "広島県広島市中区西白島町10-11", "082-000-1005", "2020-07-01"],
    ["0110006", "やまびこ皮膚科", "730-0006", "広島県広島市中区上八丁堀12-1", "082-000-1006", "2016-03-01"],
]

# 今月、厚生局から公開されたデータ（架空）
new = [
    ["0110001", "みどり内科クリニック", "730-0001", "広島県広島市中区白島北町1-2-3", "082-000-1001", "2015-04-01"],
    ["0110002", "あおぞら整形外科", "730-0002", "広島県広島市中区白島中町4-5", "082-000-2002", "2018-10-01"],  # 電話が変わった
    ["0110003", "さくら眼科", "730-0003", "広島県広島市中区白島九軒町6-7", "082-000-1003", "2012-06-01"],
    ["0110005", "こもれび小児科・アレルギー科", "730-0005", "広島県広島市中区西白島町10-11", "082-000-1005", "2020-07-01"],  # 名称が変わった
    ["0110006", "やまびこ皮膚科", "730-0016", "広島県広島市中区幟町13-2", "082-000-1006", "2016-03-01"],  # 移転
    ["0110007", "そよかぜ内科・循環器内科", "730-0007", "広島県広島市中区八丁堀14-3", "082-000-1007", "2026-12-01"],  # 新規
]

thin = Side(style="thin", color="BBBBBB")
border = Border(left=thin, right=thin, top=thin, bottom=thin)
head_fill = PatternFill("solid", fgColor="DDE7F0")
fills = {
    "新規": PatternFill("solid", fgColor="DFF2E1"),
    "変更": PatternFill("solid", fgColor="FFF4CC"),
    "廃止?": PatternFill("solid", fgColor="F9DADA"),
}
chg_cell_fill = PatternFill("solid", fgColor="FFD966")


def write_table(ws, title, note, header, rows, widths):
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
        cell.alignment = Alignment(horizontal="center")
    for r, row in enumerate(rows, 5):
        for c, v in enumerate(row, 1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = border
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A5"


wb = Workbook()
note = "※見本です。医療機関名・住所・電話番号などはすべて架空のデータです。"
w = [14, 28, 11, 34, 15, 12]

ws1 = wb.active
ws1.title = "1_既存データ（先月）"
write_table(ws1, "既存データ（先月まで管理しているもの）", note, cols, old, w)

ws2 = wb.create_sheet("2_今月の公開データ")
write_table(ws2, "今月の公開データ（指定フォーマットに加工したもの）", note, cols, new, w)

# 照合：医療機関コードをキーにして、新規・変更・廃止を見つける
old_map = {r[0]: r for r in old}
new_map = {r[0]: r for r in new}
result = []
for code in sorted(set(old_map) | set(new_map)):
    o, n = old_map.get(code), new_map.get(code)
    if o and n:
        diffs = [cols[i] for i in range(1, len(cols)) if o[i] != n[i]]
        if not diffs:
            continue
        before = " / ".join(f"{cols[i]}：{o[i]}" for i in range(1, len(cols)) if o[i] != n[i])
        result.append(["変更", *n, "・".join(diffs), before, "公開データの値に更新"])
    elif n:
        result.append(["新規", *n, "", "", "行を追加"])
    else:
        result.append(["廃止?", *o, "", "", "今月の公開データにない。削除せず確認をお願いする"])

ws3 = wb.create_sheet("3_照合結果", 0)
header3 = ["区分", *cols, "変わった項目", "変更前の値", "対応"]
write_table(
    ws3,
    "照合結果（既存データ と 今月の公開データ のちがい）",
    note + "　医療機関コードで突き合わせ、ちがいがある行だけを出しています。",
    header3,
    result,
    [8, 14, 28, 11, 34, 15, 12, 16, 40, 34],
)
for r in range(5, 5 + len(result)):
    kind = ws3.cell(row=r, column=1).value
    for c in range(1, len(header3) + 1):
        ws3.cell(row=r, column=c).fill = fills[kind]
    # 変わった項目のセルだけ濃い色にする
    changed = (ws3.cell(row=r, column=8).value or "").split("・")
    for c, name in enumerate(cols, 2):
        if name in changed:
            ws3.cell(row=r, column=c).fill = chg_cell_fill

# 件数のまとめ
base = 6 + len(result)
ws3.cell(row=base, column=1, value="件数").font = Font(bold=True)
summary = [
    ("既存データ", len(old)),
    ("今月の公開データ", len(new)),
    ("変更なし", len(new) - sum(1 for x in result if x[0] in ("変更", "新規"))),
    ("変更", sum(1 for x in result if x[0] == "変更")),
    ("新規", sum(1 for x in result if x[0] == "新規")),
    ("廃止?（要確認）", sum(1 for x in result if x[0] == "廃止?")),
]
for i, (k, v) in enumerate(summary, 1):
    ws3.cell(row=base + i, column=2, value=k)
    ws3.cell(row=base + i, column=3, value=v)

# 作業の流れ（手順書の形）
ws4 = wb.create_sheet("4_作業の流れ")
ws4["A1"] = "作業の流れ（見本）"
ws4["A1"].font = Font(bold=True, size=13)
steps = [
    "1. 厚生局の公開ページから今月分のデータを取得し、公開日・ファイル名を記録する",
    "2. マニュアルに沿って、指定フォーマット（列の順番・表記）に加工する",
    "3. 医療機関コードをキーに、既存データと突き合わせる",
    "4. 「新規」「変更」「今月の公開データにないもの」に分けて一覧にする",
    "5. 新規・変更を既存データに反映する（今月ないものは削除せず、確認をお願いする）",
    "6. 件数が合っているか（既存＋新規−廃止＝今月）を確かめ、結果をご報告する",
    "",
    "※マニュアルの手順と違う場合は、マニュアルを優先します。",
]
for i, s in enumerate(steps, 3):
    ws4.cell(row=i, column=1, value=s)
ws4.column_dimensions["A"].width = 90

wb.save(out)
print("saved", out, "rows:", len(result))
