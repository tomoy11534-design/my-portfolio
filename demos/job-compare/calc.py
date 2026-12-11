# 計算の部分（画面とは分けておく）
# 依頼者さまのPythonコードに差し替えるときは、このファイルだけを入れかえる
import pandas as pd

# 比べる数値の列：(列名, 画面での名前, 単位, 大きいほど上位か)
NUMBER_COLUMNS = [
    ("平均年収_万円", "平均年収", "万円", True),
    ("有効求人倍率", "求人倍率", "倍", True),
    ("月の労働時間", "月の労働時間", "時間", False),
    ("平均年齢", "平均年齢", "歳", None),  # 順位をつけない
]

# 求められる力の列（1〜5の点数）
SKILL_COLUMNS = ["コミュニケーション", "IT・デジタル", "体力", "創造性", "正確さ", "リーダーシップ"]


def load_data(path):
    """CSVを読みこむ（文字コードはUTF-8）"""
    return pd.read_csv(path)


def rank_of(df, job, column, larger_is_better):
    """全職業の中で何位かを返す"""
    if larger_is_better is None:
        return None
    ranks = df[column].rank(ascending=not larger_is_better, method="min")
    return int(ranks[df["職業"] == job].iloc[0])


def fmt_rank(r):
    """順位を「3位」の形にする（順位なしは「—」）"""
    return "—" if r is None else f"{r}位"


def ranking(df, column, larger_is_better, marks):
    """全職業を指定の数値で並べた一覧（選んだ職業に印をつける）"""
    ascending = larger_is_better is False
    out = df.sort_values(column, ascending=ascending)[["職業", "分類", column]].reset_index(drop=True)
    # 同じ数値は同じ順位にする（比べる表の順位とそろえる）
    out.insert(0, "順位", out[column].rank(ascending=ascending, method="min").astype(int))
    out = out.rename(columns={column: next(f"{l}（{u}）" for c, l, u, _ in NUMBER_COLUMNS if c == column)})
    out.insert(1, "選択", out["職業"].map(lambda j: "◀" if j in marks else ""))
    return out


def compare(df, job_a, job_b):
    """2つの職業の数値・順位・差をまとめた表を返す"""
    a = df[df["職業"] == job_a].iloc[0]
    b = df[df["職業"] == job_b].iloc[0]
    rows = []
    for col, label, unit, larger in NUMBER_COLUMNS:
        rows.append({
            "項目": label,
            job_a: f"{a[col]:g}{unit}",
            job_b: f"{b[col]:g}{unit}",
            "差": f"{a[col] - b[col]:+g}{unit}",
            f"{job_a}の順位": fmt_rank(rank_of(df, job_a, col, larger)),
            f"{job_b}の順位": fmt_rank(rank_of(df, job_b, col, larger)),
        })
    return pd.DataFrame(rows)


def skills(df, job_a, job_b):
    """求められる力の点数を、グラフ用の表にして返す"""
    a = df[df["職業"] == job_a].iloc[0]
    b = df[df["職業"] == job_b].iloc[0]
    return pd.DataFrame({job_a: [a[c] for c in SKILL_COLUMNS],
                         job_b: [b[c] for c in SKILL_COLUMNS]}, index=SKILL_COLUMNS)


def common_strengths(df, job_a, job_b, threshold=4):
    """どちらも4点以上の力（共通して求められる力）の一覧"""
    s = skills(df, job_a, job_b)
    return [c for c in SKILL_COLUMNS if s.loc[c, job_a] >= threshold and s.loc[c, job_b] >= threshold]
