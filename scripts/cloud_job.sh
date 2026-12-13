#!/usr/bin/env bash
# One model-search job, made for cloud sessions: set up, fetch the synthetic sessions (branch
# synthetic-data; no human data anywhere), build the feature cache, train one candidate, score it on the
# validation loop, then push the result to branch cloud/<tag>:
#   data/results/mimic_leaderboard.jsonl (its rows), cloud_models/<tag>*.pt, cloud_reports/<tag>.log
#
#   scripts/cloud_job.sh <tag> <command...>
#   scripts/cloud_job.sh plan_h30 python -m buddy_platformer.mimic.plan --tag plan_h30 --horizon 30
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=$1; shift
export PYTHONPATH=src SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy MIMIC_EXTRA_POPS=${MIMIC_EXTRA_POPS:-p2}
NP=$(nproc 2>/dev/null || sysctl -n hw.ncpu)
J=$(( NP > 1 ? NP - 1 : 1 ))
T0=$(date +%s)
say() { echo "== $* ($(( ($(date +%s) - T0) / 60 )) min)"; }
if [ -x .venv/bin/python ] && .venv/bin/python -c "import numpy, torch, pygame" 2>/dev/null; then PY=.venv/bin/python
elif command -v uv >/dev/null; then uv sync -q && PY=.venv/bin/python
else python3 -m venv .venv && .venv/bin/pip install -q -e . && PY=.venv/bin/python; fi
say "setup done, $NP cores"
S=data/mimic/sessions/synth
if [ "$(ls $S 2>/dev/null | wc -l)" -lt 256 ]; then
  mkdir -p $S /tmp/synth_extract
  git fetch -q origin synthetic-data
  git archive FETCH_HEAD sessions | tar -x -C /tmp/synth_extract
  mv /tmp/synth_extract/sessions/*.jsonl.gz $S/
fi
FP=$(gunzip -c $S/p0_00_0_s0.jsonl.gz | md5sum | cut -d' ' -f1)
[ "$FP" = 78b66bf08177ec48dadf49e345fad8b7 ] || { echo "data fingerprint mismatch: $FP"; exit 1; }
say "data: $(ls $S | wc -l) sessions, fingerprint ok"
LOG=data/mimic/logs; mkdir -p $LOG cloud_models cloud_reports
[ -f data/mimic/cache/.complete ] || { $PY -m buddy_platformer.mimic.dataset --jobs $J > $LOG/dataset.log 2>&1 && touch data/mimic/cache/.complete; }
say "cache built"
cmd=("$@"); [ "${cmd[0]}" = python ] && cmd[0]=$PY
set +e
"${cmd[@]}" --workers $J --threads $NP > cloud_reports/$TAG.log 2>&1
RC=$?
set -e
grep -E "^\[|Traceback|Error" cloud_reports/$TAG.log || true
# nothing is pushed unless the run finished and produced a model and a validation row
[ $RC -eq 0 ] || { say "training failed (exit $RC): not pushing"; exit $RC; }
ls data/mimic/models/${TAG}*.pt >/dev/null 2>&1 || { say "no model produced: not pushing"; exit 1; }
grep -q "\"tag\": \"$TAG" data/results/mimic_leaderboard.jsonl || { say "no validation row: not pushing"; exit 1; }
say "training + validation done"
cp data/mimic/models/${TAG}*.pt cloud_models/
git checkout -q -b cloud/$TAG
git add data/results/mimic_leaderboard.jsonl cloud_models cloud_reports
git -c user.name="Udog-ILLINOIS" -c user.email="187222119+Udog-ILLINOIS@users.noreply.github.com" \
  commit -qm "Cloud job $TAG: model, log, validation row"
git push -q origin cloud/$TAG
say "pushed cloud/$TAG"
