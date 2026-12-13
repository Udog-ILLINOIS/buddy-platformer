#!/usr/bin/env bash
# The mimic experiments, one after another (each resumes where it stopped: finished rows are kept).
#   scripts/run_mimic.sh [stage ...]     stages: data scratch style watch continual dagger gail report
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONPATH=src SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy
PY=.venv.nosync/bin/python
E="$PY -m buddy_platformer.mimic.experiments"
BASE=${BASE:-gru}
LOGS=data/mimic/logs; mkdir -p "$LOGS"
stages=${*:-"scratch style keyframe watch continual dagger gail report"}
for s in $stages; do
  echo "== $s  $(date +%H:%M)"
  case $s in
    data)
      $PY -m buddy_platformer.mimic.synth --users 32 --pop-seed 0 --seeds 0-3 --minutes 6 --partners 3 --jobs 8
      $PY -m buddy_platformer.mimic.synth --users 8 --pop-seed 1 --seeds 4-7 --minutes 6 --partners 4 --jobs 8
      $PY -m buddy_platformer.mimic.dataset --jobs 8 ;;
    scratch)   $E scratch --seeds 3 --steps 6000 > $LOGS/scratch.log 2>&1 ;;
    style)     $E style --kinds gru,cnn --seeds 2 --steps 6000 > $LOGS/style.log 2>&1 ;;
    keyframe)  $E keyframe --kinds gru --seeds 1 --steps 6000 > $LOGS/keyframe.log 2>&1 ;;
    watch)     $E watch --kinds gru --seeds 1 --steps 6000 > $LOGS/watch.log 2>&1 ;;
    continual) $E continual --kinds $BASE --minutes 10 --k 100 > $LOGS/continual.log 2>&1 ;;
    dagger)    $PY -m buddy_platformer.mimic.dagger --base $BASE --iters 4 > $LOGS/dagger.log 2>&1 ;;
    gail)      $PY -m buddy_platformer.mimic.gail --init data/mimic/models/dagger_${BASE}_it4.pt --tag $BASE \
                 --iters 20 > $LOGS/gail.log 2>&1 ;;
    report)    $E report all ;;
  esac
done
echo "== done $(date +%H:%M)"
