# 職業くらべ（Streamlitの見本）

2つの職業をプルダウンで選ぶと、数値・順位・求められる力を並べて表示する見本です。数値は架空のサンプルです。

## 動かし方

- パソコンで動かす：`pip install streamlit pandas` → `streamlit run app.py`
- ブラウザだけで動かす：このフォルダをそのまま公開すると、`index.html` が stlite（エスティーライト）で動きます（サーバー代0円）
- Streamlit Community Cloud（無料）に置くこともできます

## データの差し替え

- `data/jobs.csv` を同じ列名のCSVに入れかえる
- 計算は `calc.py`、画面は `app.py` に分けてあるので、計算のコードだけ差し替えられる
