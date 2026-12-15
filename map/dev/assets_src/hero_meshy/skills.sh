#!/bin/bash
# 在儲存庫根目錄執行。暫存目錄裝校正成本、候選與驗收結果，不覆蓋正式片段。
set -euo pipefail
W=${1:?請指定暫存目錄}
H=map/dev/assets_src/hero_meshy
Q=map/dev/test/hero
mkdir -p "$W"
W=$(cd "$W" && pwd)
git show 177d51d:map/c/hero_meshy.json > "$W/legacy.json"
python3 "$H/seg.py" "$W/legacy.json" "$W/seg.json" --skills --archive
node "$H/skill_pose.mjs" "$W/seg.json" "$W/body.json"

# 攝影棚需要原本的待機與比較片段。qa_fix 只處理新兩招。
measure_skills() {
  node -e 'const fs=require("fs"),c=require("./map/c/hero_meshy.json")
    Object.assign(c,JSON.parse(fs.readFileSync(process.argv[1])))
    fs.writeFileSync(process.argv[2],JSON.stringify(c))' "$W/$1.json" "$W/preview.json"
  python3 -B "$Q/qa.py" "$W/cost" --skills --source "$W/preview.json" "$2"
}
fix_skills() {
  node "$H/qa_fix.mjs" "$1" "$W/$2.json" "$W/cost" "$W/$1.json"
}
measure_skills body --fit
fix_skills arms body
measure_skills arms --wrist
fix_skills wrist arms
measure_skills wrist --raw
fix_skills grip wrist
measure_skills grip --extra
fix_skills extra grip
fix_skills floor extra
node "$H/qa_residual.mjs" "$W/floor.json" "$W/final.json" --skills
node "$H/check.mjs" "$W/final.json"
python3 -B "$Q/qa.py" "$W" --skills --source "$W/final.json"
python3 "$Q/skills.py" "$W"
