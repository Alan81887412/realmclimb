#!/bin/bash
# vid.sh name mode args [env...]  → out/<name>/ frames → out/<name>.mp4
n=$1; mode=$2; args=$3; shift 3
rm -rf out/$n; mkdir -p out/$n
env "$@" timeout 5000 node cap.mjs out/$n $mode "$args" > out/$n.log 2>&1
ffmpeg -y -loglevel error -framerate 30 -i out/$n/f%04d.png -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p out/$n.mp4 && echo "$n ok $(ls out/$n | wc -l)"
