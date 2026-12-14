#!/bin/bash
# $1 = worker 0/1
cd /home/claude/lab; T=/home/claude/tools/vid_long.sh; i=0
L=$(grep -o "^  '\?[A-Za-z0-9_]*'\?: {" site/humanclips.js | tr -d " :{'")
for sc in $L; do if [ $((i % 2)) = $1 ]; then bash $T hm_$sc tl "&m=hero_m&cf=1.4" PAGE=human.html SC=$sc SLOW=1; fi; i=$((i+1)); done
for sc in Idle Running_A 1H_Melee_Attack_Slice_Horizontal Spellcast_Shoot Dodge_Forward Death_A; do if [ $((i % 2)) = $1 ]; then bash $T hf_$sc tl "&m=hero_f&cf=1.4" PAGE=human.html SC=$sc SLOW=1; fi; i=$((i+1)); done
echo ALLDONE
