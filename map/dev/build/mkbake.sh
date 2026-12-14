#!/bin/bash
# 用法：mkbake.sh 名稱 來源glb 近面 中面 遠面 近貼圖  → 焊接減面＋重展UV＋從高模烘顏色與法線 → map/m/<名稱>{n,,f}
set -e
cd /home/claude; N=$1; S=$2; D=/home/claude/work/gh/bake_$N; T=tools; mkdir -p $D; R=${6:-1024}
lv(){ # 面數 解析度 輸出名 nonrm
 nice -n 10 python3 -I $T/weld_atlas.py "$S" $D/w$1.glb $1 | tail -1
 nice -n 10 python3 -I $T/hair_bake_hd.py "$S" $D/w$1.glb $D/b$1 $2 | tail -1
 nice -n 10 python3 -I work/s1tree/pack.py $D/w$1.glb $D/b$1 $D/$3_src.glb $4 | tail -1
 nice -n 10 python3 -I $T/web_model.py $D/$3_src.glb $D $3 --tex $2 --ntex $2 --target $1 $( [ -n "$4" ] && echo --nonrm ) 2>&1 | grep -v "^decimate\|^faces" | tail -1
 node work/slim/pack.mjs $D/$3.json $D/$3p.json >/dev/null; }
lv $3 $R ${N}n; lv $4 $((R/2)) ${N}; lv $5 $((R/4)) ${N}f nonrm
python3 -I work/gh/unembed.py $D realmclimb/map/m ${N}n ${N} ${N}f >/dev/null
rm -rf "${D:?}"; echo "done $N"
