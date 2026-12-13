# 12/13 応募用の見本2つ（架空データ）を Excel で作る
# ① 紙アンケートの入力見本  ② 問い合わせ整理・対応記録の見本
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

out_dir = sys.argv[1]
thin = Side(style="thin", color="BBBBBB")
border = Border(left=thin, right=thin, top=thin, bottom=thin)
head_fill = PatternFill("solid", fgColor="DDE7F0")
warn_fill = PatternFill("solid", fgColor="FFE08A")
NOTE = "※見本です。回答者・内容はすべて架空のデータです。"


def table(ws, title, note, header, rows, widths, start=4):
    """見出し・注意書き・表を書く"""
    ws["A1"] = title
    ws["A1"].font = Font(bold=True, size=13)
    ws["A2"] = note
    ws["A2"].font = Font(color="666666", size=9)
    for c, h in enumerate(header, 1):
        cell = ws.cell(row=start, column=c, value=h)
        cell.font = Font(bold=True)
        cell.fill = head_fill
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for r, row in enumerate(rows, start + 1):
        for c, v in enumerate(row, 1):
            cell = ws.cell(row=r, column=c, value=v)
            cell.border = border
            cell.alignment = Alignment(vertical="top", wrap_text=True)
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = ws.cell(row=start + 1, column=1)


# ---------------- ① 紙アンケートの入力見本 ----------------
wb = Workbook()
ws = wb.active
ws.title = "入力シート"
header = ["No.", "PDFのページ", "年代", "性別", "Q1 満足度(1-5)", "Q2 利用回数", "Q3 知ったきっかけ",
          "Q4 自由記述", "要確認", "確認してほしいこと"]
rows = [
    [1, 1, "40代", "女性", 5, "2回目以上", "チラシ", "スタッフの方が親切でした。", "", ""],
    [2, 2, "30代", "男性", 4, "初めて", "Web検索", "駐車場がもう少し広いと助かります。", "", ""],
    [3, 3, "60代", "女性", 3, "2回目以上", "知人の紹介", "待ち時間が長かった。", "", ""],
    [4, 4, "50代", "無回答", 5, "初めて", "チラシ", "（判読できない文字）がよかったです。", "●", "Q4の2文字目が読めません。原本の写真をご確認ください"],
    [5, 5, "20代", "女性", "", "初めて", "SNS", "", "●", "Q1が空欄（未記入）。空欄のままでよいかご確認ください"],
    [6, 6, "30代", "女性", 4, "2回目以上", "Web検索", "子ども連れでも利用しやすかったです。", "", ""],
    [7, 7, "40代", "男性", "4と5の両方に丸", "初めて", "その他", "", "●", "Q1に丸が2つ。どちらで入力するかご指示ください"],
]
table(ws, "紙アンケートの入力シート（見本）", NOTE + "　選択式は入力規則で決まった値だけ入るようにしています。",
      header, rows, [6, 10, 8, 8, 12, 12, 14, 38, 8, 44])

# 入力規則（選べる値を決めて、入力ミスを防ぐ）
last = 4 + 200
rules = [
    ('"10代,20代,30代,40代,50代,60代,70代以上,無回答"', "C"),
    ('"男性,女性,その他,無回答"', "D"),
    ('"初めて,2回目以上,無回答"', "F"),
    ('"チラシ,Web検索,SNS,知人の紹介,その他,無回答"', "G"),
]
for formula, col in rules:
    dv = DataValidation(type="list", formula1=formula, allow_blank=True)
    dv.error = "決められた選択肢から選んでください"
    ws.add_data_validation(dv)
    dv.add(f"{col}5:{col}{last}")
dv = DataValidation(type="whole", operator="between", formula1="1", formula2="5", allow_blank=True)
dv.error = "1〜5の数字を入れてください（判断できないときは空欄にして要確認に●）"
ws.add_data_validation(dv)
dv.add(f"E5:E{last}")
# 要確認の行に色をつける
ws.conditional_formatting.add(f"A5:J{last}", FormulaRule(formula=['$I5="●"'], fill=cf(warn_fill)))

# 件数チェック
ck = wb.create_sheet("件数チェック")
ck["A1"] = "件数チェック（お渡しの前に確かめる）"
ck["A1"].font = Font(bold=True, size=13)
items = [
    ("PDFの枚数（手で数えた数）", 7),
    ("入力した件数", "=COUNTA(入力シート!A5:A204)"),
    ("ページ番号の重複", "=SUMPRODUCT((COUNTIF(入力シート!B5:B204,入力シート!B5:B204)>1)*(入力シート!B5:B204<>\"\"))"),
    ("要確認の件数", "=COUNTIF(入力シート!I5:I204,\"●\")"),
    ("判定", "=IF(AND(B4=B3,B5=0),\"OK：枚数と件数が合っています\",\"NG：見直しが必要です\")"),
]
for i, (k, v) in enumerate(items, 3):
    ck.cell(row=i, column=1, value=k).border = border
    ck.cell(row=i, column=2, value=v).border = border
ck.column_dimensions["A"].width = 30
ck.column_dimensions["B"].width = 36

rule = wb.create_sheet("入力のきまり")
rule["A1"] = "入力のきまり（見本）"
rule["A1"].font = Font(bold=True, size=13)
lines = [
    "・数字は半角で入れる",
    "・空欄の回答は空欄のまま（推測で埋めない）。必要なら要確認に●",
    "・読めない文字は（判読できない文字）と書き、要確認に●と内容を書く",
    "・丸が2つなど、どちらとも取れる回答は空欄にして要確認に●",
    "・50件ごとに件数チェックを見て、途中のファイルをお送りする",
    "・最後に件数チェックが「OK」になってからお渡しする",
    "",
    "※実際の作業では、いただくフォーマットと指示を優先します。",
]
for i, s in enumerate(lines, 3):
    rule.cell(row=i, column=1, value=s)
rule.column_dimensions["A"].width = 80
wb.save(f"{out_dir}/survey-input-sample.xlsx")

# ---------------- ② 問い合わせ整理・対応記録の見本 ----------------
wb = Workbook()
ws = wb.active
ws.title = "対応記録"
header = ["No.", "受付日", "経路", "分類", "お問い合わせの内容（要約）", "対応した内容", "状態", "次にやること", "期限", "FAQ番号"]
rows = [
    [1, "2026/12/01", "メール", "予約・日程", "12/10の予約を12/12に変えたい", "12/12 14時の空きを案内し、変更済み", "完了", "", "", "F-01"],
    [2, "2026/12/02", "フォーム", "料金・支払い", "請求書の宛名を会社名にしてほしい", "担当に確認中と返信", "対応中", "宛名を直した請求書を送る", "2026/12/04", "F-03"],
    [3, "2026/12/02", "電話", "商品・サービス", "初めてでも使えるか知りたい", "使い方の資料を送付", "完了", "", "", "F-02"],
    [4, "2026/12/03", "メール", "予約・日程", "キャンセルの締め切りはいつか", "前日18時までと案内", "完了", "", "", "F-04"],
    [5, "2026/12/04", "フォーム", "その他", "取材をお願いしたい", "担当者に引き継ぎ", "引き継ぎ", "担当者から返事が来たか確認", "2026/12/08", ""],
]
table(ws, "問い合わせの対応記録（見本）", NOTE + "　だれが見ても「いつ・何の・どう対応したか・次にやること」が分かる形にしています。",
      header, rows, [5, 11, 8, 13, 34, 30, 9, 26, 11, 8])
last = 4 + 300
for formula, col in [('"メール,フォーム,電話,チャット"', "C"),
                     ('"予約・日程,料金・支払い,商品・サービス,不具合・苦情,その他"', "D"),
                     ('"未対応,対応中,引き継ぎ,完了"', "G")]:
    dv = DataValidation(type="list", formula1=formula, allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"{col}5:{col}{last}")
# 完了していないものに色をつける
ws.conditional_formatting.add(f"A5:J{last}", FormulaRule(formula=['AND($A5<>"",$G5<>"完了")'], fill=cf(warn_fill)))

sm = wb.create_sheet("集計")
sm["A1"] = "分類ごとの件数（対応記録から自動で数える）"
sm["A1"].font = Font(bold=True, size=13)
sm["A3"], sm["B3"], sm["C3"] = "分類", "件数", "うち未完了"
for c in "ABC":
    sm[f"{c}3"].font = Font(bold=True)
    sm[f"{c}3"].fill = head_fill
for i, k in enumerate(["予約・日程", "料金・支払い", "商品・サービス", "不具合・苦情", "その他"], 4):
    sm.cell(row=i, column=1, value=k)
    sm.cell(row=i, column=2, value=f'=COUNTIF(対応記録!D5:D{last},A{i})')
    sm.cell(row=i, column=3, value=f'=COUNTIFS(対応記録!D5:D{last},A{i},対応記録!G5:G{last},"<>完了")')
sm.column_dimensions["A"].width = 18

faq = wb.create_sheet("よくある質問")
table(faq, "よくある質問と回答例（見本）", NOTE + "　同じ質問が来たら、ここの回答例を使って早く返せるようにします。",
      ["FAQ番号", "分類", "よくある質問", "回答例"],
      [["F-01", "予約・日程", "予約の日にちを変えたい", "ご希望の日時をお知らせください。空きを確認してご案内します。"],
       ["F-02", "商品・サービス", "初めてでも使えるか", "はじめての方向けの資料をお送りします。分からないところはお気軽にご質問ください。"],
       ["F-03", "料金・支払い", "請求書の宛名を変えたい", "宛名をお知らせいただければ、直した請求書をお送りします。"],
       ["F-04", "予約・日程", "キャンセルの締め切り", "前日の18時までにご連絡ください。"]],
      [9, 14, 28, 60])
wb.save(f"{out_dir}/inquiry-log-sample.xlsx")
print("ok")
