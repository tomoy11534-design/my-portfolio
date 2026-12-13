# 工務店のお客様対応事務の見本（架空データ）を Excel で作る
# 問い合わせ・見学会予約・見積/請求・工事日程を1冊で管理する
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
head_fill = PatternFill("solid", fgColor="E3EEDF")
warn_fill = PatternFill("solid", fgColor="FFE08A")
red_fill = PatternFill("solid", fgColor="F9DADA")
NOTE = "※見本です。お客様の名前・金額・日程はすべて架空のデータです。"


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


def pick(ws, formula, rng):
    """選んで入れる入力規則をつける"""
    dv = DataValidation(type="list", formula1=formula, allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(rng)


wb = Workbook()

# 1. 問い合わせ
ws = wb.active
ws.title = "1_問い合わせ"
table(ws, "問い合わせの記録（見本）", NOTE + "　一次返信がまだのもの・24時間をこえたものに色がつきます。",
      ["No.", "受付日時", "経路", "お客様", "種類", "内容（要約）", "一次返信", "返信日時", "担当", "次にやること"],
      [[1, "2026/12/10 20:15", "LINE", "山田 様（架空）", "リフォーム", "キッチンの入れ替え、だいたいの費用を知りたい", "済", "2026/12/11 07:30", "佐藤", "現地調査の日程を3つ提案"],
       [2, "2026/12/11 09:40", "フォーム", "鈴木 様（架空）", "新築", "土地探しから相談できるか", "済", "2026/12/11 12:10", "田中", "見学会のご案内を送る"],
       [3, "2026/12/12 18:05", "メール", "高橋 様（架空）", "見学会", "12/20の見学会に家族4人で参加したい", "済", "2026/12/12 19:00", "佐藤", "予約表に入れて確認メール"],
       [4, "2026/12/13 08:20", "LINE", "伊藤 様（架空）", "アフター", "お風呂の換気扇から音がする", "未", "", "", "担当を決めて今日中に返信"]],
      [5, 16, 8, 15, 11, 34, 8, 16, 8, 26])
pick(ws, '"LINE,メール,フォーム,電話"', "C5:C300")
pick(ws, '"リフォーム,新築,見学会,アフター,その他"', "E5:E300")
pick(ws, '"未,済"', "G5:G300")
ws.conditional_formatting.add("A5:J300", FormulaRule(formula=['AND($A5<>"",$G5="未")'], fill=cf(red_fill)))

# 2. 見学会・相談会の予約
ws = wb.create_sheet("2_見学会の予約")
table(ws, "見学会・相談会の予約（見本）", NOTE + "　会ごとの人数を自動で数え、定員をこえると色がつきます。",
      ["予約No.", "会の名前", "日時", "お客様", "人数", "確認メール", "前日のご案内", "メモ"],
      [["R-01", "12/20 完成見学会", "2026/12/20 10:00", "高橋 様（架空）", 4, "済", "未", "小さいお子さん2人"],
       ["R-02", "12/20 完成見学会", "2026/12/20 13:00", "中村 様（架空）", 2, "済", "未", ""],
       ["R-03", "12/27 資金計画の相談会", "2026/12/27 14:00", "鈴木 様（架空）", 2, "未", "未", "土地探しから"]],
      [9, 22, 17, 16, 7, 11, 12, 22])
pick(ws, '"未,済"', "F5:G300")
ws.conditional_formatting.add("A5:H300", FormulaRule(formula=['AND($A5<>"",$F5="未")'], fill=cf(warn_fill)))
ws["J4"], ws["K4"], ws["L4"] = "会の名前", "予約人数", "定員"
for c in "JKL":
    ws[f"{c}4"].font = Font(bold=True)
    ws[f"{c}4"].fill = head_fill
for i, (name, cap) in enumerate([("12/20 完成見学会", 10), ("12/27 資金計画の相談会", 6)], 5):
    ws[f"J{i}"] = name
    ws[f"K{i}"] = f'=SUMIF(B5:B300,J{i},E5:E300)'
    ws[f"L{i}"] = cap
ws.conditional_formatting.add("J5:L20", FormulaRule(formula=['AND($J5<>"",$K5>$L5)'], fill=cf(red_fill)))
ws.column_dimensions["J"].width = 22

# 3. 見積・請求の発行状況
ws = wb.create_sheet("3_見積と請求")
table(ws, "見積書・請求書の発行状況（見本）", NOTE + "　入金予定日をすぎて未入金のものに色がつきます。",
      ["No.", "お客様", "工事", "見積書", "見積金額(税込)", "請求書", "請求金額(税込)", "入金予定日", "入金", "メモ"],
      [[1, "山田 様（架空）", "キッチン入れ替え", "発行済", 1_320_000, "未発行", None, None, "未", "現地調査のあと正式見積"],
       [2, "小林 様（架空）", "外壁塗装", "発行済", 1_650_000, "発行済", 1_650_000, "2026/12/10", "未", "入金の確認が必要"],
       [3, "加藤 様（架空）", "トイレ交換", "発行済", 286_000, "発行済", 286_000, "2026/12/25", "済", ""]],
      [5, 16, 16, 9, 14, 9, 14, 12, 7, 24])
for col in "EG":
    for r in range(5, 301):
        ws[f"{col}{r}"].number_format = "#,##0"
pick(ws, '"未作成,発行済"', "D5:D300")
pick(ws, '"未発行,発行済"', "F5:F300")
pick(ws, '"未,済"', "I5:I300")
ws.conditional_formatting.add("A5:J300", FormulaRule(
    formula=['AND($H5<>"",$I5="未",DATEVALUE($H5)<TODAY())'], fill=cf(red_fill)))

# 4. 工事スケジュールとお客様へのご案内
ws = wb.create_sheet("4_工事の日程")
table(ws, "工事スケジュールとお客様へのご案内（見本）", NOTE + "　ご案内の予定日になっても未送信のものに色がつきます。",
      ["No.", "お客様", "工事", "着工日", "完了予定日", "ご案内の内容", "ご案内の予定日", "送信"],
      [[1, "小林 様（架空）", "外壁塗装", "2026/12/14", "2026/12/24", "足場を組む日と、洗濯物のお願い", "2026/12/11", "済"],
       [2, "加藤 様（架空）", "トイレ交換", "2026/12/18", "2026/12/18", "当日の流れと、使えない時間", "2026/12/15", "未"],
       [3, "山田 様（架空）", "キッチン入れ替え", "2027/01/12", "2027/01/16", "工事中の台所の使い方", "2027/01/08", "未"]],
      [5, 16, 16, 12, 12, 32, 14, 7])
pick(ws, '"未,済"', "H5:H300")
ws.conditional_formatting.add("A5:H300", FormulaRule(
    formula=['AND($G5<>"",$H5="未",DATEVALUE($G5)<=TODAY())'], fill=cf(warn_fill)))

# 5. 返信のひな形
ws = wb.create_sheet("5_返信のひな形")
table(ws, "よく使う返信のひな形（見本）", "※見本です。実際はお店の言葉づかいとルールに合わせます。",
      ["場面", "ひな形"],
      [["問い合わせへの一次返信", "お問い合わせありがとうございます。○○工務店の△△です。\nいただいた内容を担当に共有し、○日までにあらためてご連絡いたします。"],
       ["見学会の予約確認", "見学会のご予約ありがとうございます。\n日時：○月○日（○）○時〜／場所：○○\n当日はお気をつけてお越しください。"],
       ["工事前のご案内", "○月○日から工事を始めます。\n○日は足場を組むため、朝8時ごろから音が出ます。洗濯物は室内干しをお願いいたします。"]],
      [22, 80])
for r in range(5, 8):
    ws.row_dimensions[r].height = 48

wb.save(out)
print("ok")
