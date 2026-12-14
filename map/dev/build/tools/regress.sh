#!/bin/bash
# 岩羊/野鹿/野牛 與改前基準逐位元比對
cd /home/claude/lab_wolf; rm -rf out/cmp; ok=0; bad=0
for m in ibex deer bison; do
  for g in walk trot gallop sprint idle; do node cap.mjs out/cmp/${m}_$g report "&g=$g&m=$m" >/dev/null 2>&1; done
  for g in walk trot gallop; do node cap.mjs out/cmp/${m}_$g bake "&g=$g&m=$m" >/dev/null 2>&1; done
  for sc in full spin; do SC=$sc NOSHOT=1 node cap.mjs out/cmp/${m}_tl_$sc tl "&m=$m" >/dev/null 2>&1; done
  DIR=1 NOSHOT=1 node cap.mjs out/cmp/${m}_death death "&m=$m" >/dev/null 2>&1
done
for f in $(cd out/base && ls */*.json); do
  if cmp -s <(sed 's/"uuid":"[^"]*"//' out/base/$f) <(sed 's/"uuid":"[^"]*"//' out/cmp/$f); then ok=$((ok+1)); else bad=$((bad+1)); echo "DIFF $f"; fi
done
echo "相同 $ok  不同 $bad（clip.json 只忽略隨機 uuid）"
