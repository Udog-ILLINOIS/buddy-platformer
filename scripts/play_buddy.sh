#!/usr/bin/env bash
# Play Buddy: the game + the kind buddy (its own process) on the endless v4 tower.
#   scripts/play_buddy.sh [seed] [more play.py options]
cd "$(dirname "$0")/.."
seed=${1:-0}; shift 2>/dev/null
PYTHONPATH=src exec .venv.nosync/bin/python -m buddy_platformer.play --seed "$seed" "$@"
