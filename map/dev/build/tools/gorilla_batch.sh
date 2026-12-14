#!/bin/bash
cd /home/claude/lab; T=/home/claude/tools/vid_long.sh
while ! grep -q ALLDONE out/monkey_batch.log; do sleep 20; done
for g in idle walk trot gallop; do bash $T go_$g video "&g=$g&m=gorilla" CYC=2; done
for sc in full turn spin gorilla_beat gorilla_swat gorilla_slam gorilla_grab gorilla_rock gorilla_hit1 gorilla_hitHeavy; do bash $T go_tl_$sc tl "&m=gorilla" SC=$sc SLOW=1; done
bash $T go_dL death "&m=gorilla" DIR=1 SLOW=1; bash $T go_dR death "&m=gorilla" DIR=-1 SLOW=1
echo ALLDONE
