"""Benchmark part (b): every model type retrained on the coded bot's own play, then the same 2-minute
benchmark alongside the coded bot (bench.py). Steps (each skipped if its output exists):

    1. 32 games of two coded bots on training towers 0-3 (sessions/coded/c0_*.jsonl.gz) + feature cache
    2. train on it: BC GRU, plan + chunk (0.5 s goals), JEPA-pretrained style policy, style policy (the
       first stage of the GAIL pipeline: DAgger/GAIL need a person to imitate and 2-3 hours), skill buddy
    3. bench each (b) model, recording tower 4

    python -m buddy_platformer.mimic.bench_b
"""
from __future__ import annotations

import os
import subprocess
import sys

M = "data/mimic/models"
PY = sys.executable


def sh(*args, env=None):
    print("$", " ".join(args), flush=True)
    subprocess.run(args, check=True, env={**os.environ, **(env or {})})


def main():
    from . import dataset
    from .bench import make_coded_data

    if not list((dataset.CACHE.parent / "sessions" / "coded").glob("c0_*.jsonl.gz")):
        print("coded games:", len(make_coded_data(n=12, minutes=1.5)), flush=True)
    sh(PY, "-m", "buddy_platformer.mimic.dataset", "--glob", "sessions/coded/*.jsonl.gz", "--jobs", "6")
    env = {"MIMIC_TRAIN_SPLIT": "c0", "MIMIC_EXTRA_POPS": ""}
    if not os.path.exists(f"{M}/coded_bc_gru.pt"):
        sh(PY, "-c", "import torch; torch.set_num_threads(3);"
           "from buddy_platformer.mimic import experiments as E, models, train as T;"
           "tr,va,_=E.population_splits(); net=models.Policy('gru', tr.d_in);"
           "T.fit(net, tr, va, device=E.DEVICE['gru'], log=E.log, **E.train_cfg('gru', 2000));"
           "torch.save({'kind':'gru','d_in':tr.d_in,'state':net.to('cpu').state_dict()}, 'data/mimic/models/coded_bc_gru.pt')", env=env)
    if not os.path.exists(f"{M}/coded_plan.pt"):
        sh(PY, "-m", "buddy_platformer.mimic.plan", "--tag", "coded_plan", "--horizon", "30", "--steps", "2500", "--max-minutes", "6",
           "--threads", "3", "--no-score", env=env)
    if not os.path.exists(f"{M}/coded_jepa_style.pt"):
        sh(PY, "-m", "buddy_platformer.mimic.jepa", "--tag", "coded_jepa", "--threads", "3", "--no-score", "--jepa-steps", "1000", "--style-steps", "1000", env=env)
    if not os.path.exists(f"{M}/coded_style.pt"):
        sh(PY, "-c", "import torch; torch.set_num_threads(3);"
           "from buddy_platformer.mimic import experiments as E; from buddy_platformer.mimic.style import StylePolicy, fit_style;"
           "from buddy_platformer.mimic.dagger import save_model;"
           "tr,va,_=E.population_splits(); net=StylePolicy('gru', tr.d_in);"
           "fit_style(net, tr, va, steps=1000, device=E.DEVICE['gru'], log=E.log);"
           "from pathlib import Path; save_model(net.to('cpu'), Path('data/mimic/models/coded_style.pt'), tr.d_in)", env=env)
    if not os.path.exists(f"{M}/coded_skills.pkl"):
        sh(PY, "-m", "buddy_platformer.mimic.skills", "--glob", "sessions/coded/*.jsonl.gz", "--sessions", "12",
           "--jobs", "4", "--out", f"{M}/coded_skills.pkl")
    runs = [("b_bc_gru", f"{M}/coded_bc_gru.pt"), ("b_plan", f"{M}/coded_plan.pt"),
            ("b_jepa", f"{M}/coded_jepa_style.pt"), ("b_style", f"{M}/coded_style.pt"),
            ("b_skills", f"{M}/coded_skills.pkl")]
    for i in range(0, len(runs), 2):  # two at a time
        procs = [subprocess.Popen([PY, "-m", "buddy_platformer.mimic.bench", path, "--tag", tag, "--training",
                                   "coded bot", "--video", f"docs/videos/bench_{tag}.mp4"]) for tag, path in runs[i:i + 2]]
        for p in procs:
            p.wait()


if __name__ == "__main__":
    main()
