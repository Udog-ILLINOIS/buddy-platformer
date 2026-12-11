#!/bin/zsh
# Play the v4 tower (endless; the v3 rooms with biome quirks) with the mirroring buddy, using the best mirror model available.
# Usage: scripts/play_buddy.sh [seed] [extra play.py args...]
cd "${0:A:h}/.."
# best held-out log-loss first (it-7 data: mlp 0.522, gru 0.540, logreg 0.548, counts 0.564)
for model in mirror_mlp mirror_gru7 mirror_pilot; do [[ -f data/models/$model.pkl ]] && break; done
seed=${1:-0}; shift 2>/dev/null
echo "buddy: kind (mirror model: $model), tower seed $seed"
PYTHONPATH=src exec .venv.nosync/bin/python -m buddy_platformer.play \
  --rooms v4 --buddy kind --mirror-model $model --seed $seed "$@"
