# 画面の部分（Streamlit）
import streamlit as st
import calc

st.set_page_config(page_title="職業くらべ（見本）", page_icon="📊", layout="centered")

st.title("職業くらべ")
st.caption("2つの職業を選ぶと、年収・求人倍率・求められる力を並べて比べます。※見本のため数値は架空のサンプルです")

df = calc.load_data("data/jobs.csv")
jobs = df["職業"].tolist()

# プルダウンで2つ選ぶ（スマホでは縦に並ぶ）
col1, col2 = st.columns(2)
job_a = col1.selectbox("1つ目の職業", jobs, index=jobs.index("一般事務"))
job_b = col2.selectbox("2つ目の職業", jobs, index=jobs.index("プログラマー"))

if job_a == job_b:
    st.info("ちがう職業を2つ選んでください。")
    st.stop()

a = df[df["職業"] == job_a].iloc[0]
b = df[df["職業"] == job_b].iloc[0]

# 大きな数字で年収と求人倍率
m1, m2 = st.columns(2)
m1.metric(f"{job_a}の平均年収", f"{a['平均年収_万円']:g}万円",
          f"{a['平均年収_万円'] - b['平均年収_万円']:+g}万円（{job_b}と比べて）")
m2.metric(f"{job_b}の平均年収", f"{b['平均年収_万円']:g}万円",
          f"{b['平均年収_万円'] - a['平均年収_万円']:+g}万円（{job_a}と比べて）")

st.subheader("数値と順位")
st.caption(f"順位は全{len(df)}職業の中での位置です（年収・求人倍率は高いほど、労働時間は短いほど上位）")
st.dataframe(calc.compare(df, job_a, job_b), hide_index=True, use_container_width=True)

st.subheader("求められる力（5点満点）")
st.bar_chart(calc.skills(df, job_a, job_b), horizontal=True, stack=False)

common = calc.common_strengths(df, job_a, job_b)
if common:
    st.success("どちらでも求められる力：" + "、".join(common))
else:
    st.warning("どちらも4点以上の力はありません。求められる力がちがう職業です。")

st.subheader("全職業のランキング")
labels = {label: (col, larger) for col, label, unit, larger in calc.NUMBER_COLUMNS if larger is not None}
choice = st.selectbox("並べる項目", list(labels))
col, larger = labels[choice]
st.dataframe(calc.ranking(df, col, larger, [job_a, job_b]), hide_index=True, use_container_width=True, height=320)

with st.expander("データの差し替え方"):
    st.markdown(
        "- `data/jobs.csv` を同じ列名のCSVに入れかえると、そのまま表示が変わります\n"
        "- 計算のしかたは `calc.py` にまとめてあるので、お手元のPythonコードに差し替えられます"
    )
