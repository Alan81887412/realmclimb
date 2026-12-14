#!/bin/bash
cd /home/claude/lab; T=/home/claude/tools/vid_long.sh
while ! grep -q ALLDONE out/gorilla_batch.log; do sleep 20; done
for sc in idle walk alert strike takeoff fly land hit1 hitHeavy deathL deathR; do bash $T he_$sc tl "&m=heron&cf=1.4" PAGE=bird.html SC=$sc SLOW=1; done
echo ALLDONE
