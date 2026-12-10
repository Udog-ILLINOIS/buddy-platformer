#!/bin/zsh
# Play the v3 tower (endless) with the mirroring buddy, using the best mirror model available.
# Usage: scripts/play_buddy.sh [seed] [extra play.py args...]
cd "${0:A:h}/.."
model=mirror_gru
[[ -f data/models/mirror_gru.pkl ]] || model=mirror_pilot
seed=${1:-0}; shift 2>/dev/null
echo "buddy: kind (mirror model: $model), tower seed $seed"
PYTHONPATH=src exec .venv.nosync/bin/python -m buddy_platformer.play \
  --rooms v3 --buddy kind --mirror-model $model --seed $seed "$@"
