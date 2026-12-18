#!/usr/bin/env bash
# 发布：构建、跑完整测试，全部通过才提交并推送。用法：tools/release.sh "提交说明"
set -euo pipefail
cd "$(dirname "$0")/.."
python3 tools/build.py
node --test tests/domain.js tests/regression.js
out=$(cd tests && node test.js) || { echo "$out" | grep -E '✗|Error' ; echo "测试没有通过，已停止发布"; exit 1; }
echo "$out" | tail -1
v=$(cat VERSION)
git add -A
git commit -qm "v$v：$1"
git -c push.negotiate=true push -q origin main
git log --oneline | head -1
