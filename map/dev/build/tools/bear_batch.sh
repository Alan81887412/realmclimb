#!/bin/bash
cd /home/claude/lab; T=/home/claude/tools/vid.sh
for g in idle walk trot gallop sprint; do bash $T bear_$g video "&g=$g&m=bear" CYC=2; done
for sc in full turn spin bear_warn bear_slam bear_swipe bear_charge bear_quake bear_hit1 bear_hitHeavy; do bash $T bear_tl_$sc tl "&m=bear" SC=$sc SLOW=1; done
bash $T bear_dL death "&m=bear" DIR=1 SLOW=1; bash $T bear_dR death "&m=bear" DIR=-1 SLOW=1
echo ALLDONE
