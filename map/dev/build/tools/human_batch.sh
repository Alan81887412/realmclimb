#!/bin/bash
cd /home/claude/lab; T=/home/claude/tools/vid_long.sh
while ! grep -q ALLDONE out/heron_batch.log; do sleep 20; done
for sc in $(grep -o "^  '\?[A-Za-z0-9_]*'\?: {" site/humanclips.js | tr -d " :{'"); do bash $T hm_$sc tl "&m=hero_m&cf=1.4" PAGE=human.html SC=$sc SLOW=1; done
for sc in Idle Running_A 1H_Melee_Attack_Slice_Horizontal Spellcast_Shoot Dodge_Forward Death_A; do bash $T hf_$sc tl "&m=hero_f&cf=1.4" PAGE=human.html SC=$sc SLOW=1; done
echo ALLDONE
