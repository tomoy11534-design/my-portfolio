# AIが「終わりました」と止まる前に、shared/tasks.md の今日のタスクが全部 [x] か確かめる
# 終わっていないタスクがあれば止まらせず、続きをやってもらう（抜け漏れ防止）
import json
import sys
from pathlib import Path

data = json.load(sys.stdin)

# すでに1回止めている場合は、無限に続かないようにそのまま終わらせる
if data.get("stop_hook_active"):
    sys.exit(0)

tasks = Path("shared/tasks.md")
if not tasks.exists():
    sys.exit(0)

# 「- [ ]」のまま残っている行を数える
left = [line for line in tasks.read_text(encoding="utf-8").splitlines() if line.strip().startswith("- [ ]")]

if left:
    print("まだ終わっていないタスクがあります:\n" + "\n".join(left), file=sys.stderr)
    sys.exit(2)

sys.exit(0)
