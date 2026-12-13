#!/usr/bin/env bash
# One model-search job, on any machine (made for cloud sessions): set up, regenerate the synthetic data
# exactly (it's deterministic: the same seeds give the same sessions), train one candidate, score it on
# the validation loop. Synthetic data only: no recording of a real person is ever needed here.
#
#   scripts/cloud_job.sh <tag> <command...>
#   scripts/cloud_job.sh plan_h30 python -m buddy_platformer.mimic.plan --tag plan_h30 --steps 16000
#
# Results: data/results/mimic_leaderboard.jsonl (rows appended) and data/mimic/models/<tag>*.pt
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=$1; shift
export PYTHONPATH=src SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy MIMIC_EXTRA_POPS=${MIMIC_EXTRA_POPS:-p2}
J=${JOBS:-$(( $(nproc 2>/dev/null || sysctl -n hw.ncpu) - 1 ))}
if [ -x .venv/bin/python ]; then PY=.venv/bin/python
elif command -v uv >/dev/null; then uv sync -q && PY=.venv/bin/python
else python3 -m venv .venv && .venv/bin/pip install -q -e . && PY=.venv/bin/python; fi
LOG=data/mimic/logs; mkdir -p $LOG
if [ ! -f data/mimic/cache/.complete ]; then
  echo "== data ($J jobs) $(date +%H:%M)"
  $PY -m buddy_platformer.mimic.synth --users 32 --pop-seed 0 --seeds 0-3 --minutes 6 --partners 3 --jobs $J > $LOG/synth0.log 2>&1
  $PY -m buddy_platformer.mimic.synth --users 8 --pop-seed 1 --seeds 4-7 --minutes 6 --partners 4 --jobs $J > $LOG/synth1.log 2>&1
  $PY -m buddy_platformer.mimic.synth --users 64 --pop-seed 2 --seeds 0-3 --minutes 6 --partners 2 --jobs $J > $LOG/synth2.log 2>&1
  $PY -m buddy_platformer.mimic.dataset --jobs $J > $LOG/dataset.log 2>&1
  touch data/mimic/cache/.complete
fi
echo "== $TAG $(date +%H:%M)"
"${@/#python/$PY}" 2>&1 | tee $LOG/$TAG.log | grep -E "^\[|Traceback|Error"
echo "== done $(date +%H:%M)"
