#!/bin/bash
# 用法：objchk.sh <編號> <上傳hi.glb> <上傳lowpoly.glb> <距離> <目標高>
set -e
M=$1; HI=$2; LO=$3; D=${4:-7.5}; TY=${5:-0}
cd /home/claude; O=meshy_out/${M}_重繪; mkdir -p $O; cp "$HI" $O/hi.glb; cp "$LO" $O/lowpoly.glb
python3 -I tools/glbinfo.py $O/hi.glb $O/lowpoly.glb
python3 -I tools/bake_color.py $O/hi.glb $O/lowpoly.glb $O/${M}_low_baked.glb 2048 > $O/bake_log.txt 2>&1; tail -1 $O/bake_log.txt
l=$(echo $M | tr A-Z a-z); cp $O/hi.glb lab/site/assets/${l}_rig_2k.glb; cp $O/${M}_low_baked.glb lab/site/assets/${l}lb_rig_2k.glb
cd lab
H=$(python3 -c "print($D*0.16)")
for v in "${l}:fit:[[[0,$TY,$D,30,0,$H],[40,$TY,$D,30,0,$H],[180,$TY,$D,30,0,$H],[-140,$TY,$D,30,0,$H]]]" "${l}:side:[[[90,$TY,$D,30],[-90,$TY,$D,30],[20,$TY,$D,32,0,$(python3 -c "print($D*0.6)")],[200,$TY,$D,32,0,$(python3 -c "print($D*0.6)")]]]" "${l}lb:fit:[[[0,$TY,$D,30,0,$H],[40,$TY,$D,30,0,$H],[180,$TY,$D,30,0,$H],[-140,$TY,$D,30,0,$H]]]"; do
 m=${v%%:*}; r=${v#*:}; n=${r%%:*}; s=${r#*:}
 Q="m=$m&bg=c8ccd4" OUT=out/objchk/${m}_$n SETS="$s" timeout 400 node insp.mjs &
done; wait
