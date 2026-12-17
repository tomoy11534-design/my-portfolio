# 危ないコマンド（ファイルの一括削除など）を、AIが実行する前に止める
# 文章のルールではなく、プログラムで止めるので「守られない」が起きない
import json
import re
import sys

data = json.load(sys.stdin)
command = data.get("tool_input", {}).get("command", "")

# 止めたいコマンドの一覧（会社に合わせて足す）
patterns = [r"\brm\s+-rf\b", r"\bdel\s+/s\b", r"git\s+push\s+--force"]

for p in patterns:
    if re.search(p, command):
        # 終了コード2で止めると、理由がAIに伝わる
        print(f"このコマンドは人の確認が必要です: {command}", file=sys.stderr)
        sys.exit(2)

sys.exit(0)
