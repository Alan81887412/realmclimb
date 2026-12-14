#!/bin/bash
cd /home/claude/lab; T=/home/claude/tools/vid_long.sh
for g in idle walk trot gallop sprint; do bash $T mk_$g video "&g=$g&m=monkey" CYC=2; done
for sc in full turn spin monkey_threat monkey_bite monkey_tug monkey_steal monkey_hit1 monkey_hitHeavy; do bash $T mk_tl_$sc tl "&m=monkey" SC=$sc SLOW=1; done
bash $T mk_dL death "&m=monkey" DIR=1 SLOW=1; bash $T mk_dR death "&m=monkey" DIR=-1 SLOW=1
echo ALLDONE
