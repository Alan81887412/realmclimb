#!/bin/bash
# 用法：mk3.sh 名稱 來源glb 近面數 中面數 遠面數 近貼圖  → realmclimb/map/m/<名稱>{n,,f}.json＋.bin＋.jpg
set -e
cd /home/claude; N=$1; S=$2; O=/home/claude/work/gh/tmp_$N; T=tools; mkdir -p $O; TX=${6:-2048}
run(){ nice -n 10 python3 -I $T/web_model.py "$@" 2>&1 | grep -v "^decimate\|^faces" | tail -1; }
run "$S" $O ${N}n --tex $TX --ntex $((TX/2)) --target $3
run "$S" $O ${N} --tex $((TX/2)) --ntex $((TX/4)) --target $4 --resmooth 40
run "$S" $O ${N}f --tex $((TX/4)) --target $5 --nonrm --resmooth 40
for f in ${N}n ${N} ${N}f; do node work/slim/pack.mjs $O/$f.json $O/${f}p.json >/dev/null; done
python3 -I work/gh/unembed.py $O realmclimb/map/m ${N}n ${N} ${N}f >/dev/null
rm -rf "${O:?}"; echo "done $N"
