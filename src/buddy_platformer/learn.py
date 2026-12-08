"""Learning buddy: behaviour cloning with live retraining (DAgger-style).

While you play, every frame where a *human* controls a character becomes a training
example (state from that character's point of view -> what the human pressed). Every
~15 s a fresh model is fitted in a background thread and hot-swapped into the buddy.
When the buddy messes up you press Tab, take over its character, and those frames
are exactly the corrections DAgger wants.

  LiveLearner        collects examples, retrains in the background, owns the model
  LearnedBuddy       the Buddy that plays with the current model (idle until one exists)
  dataset_from_sessions(paths)   rebuild examples from saved session logs
"""
from __future__ import annotations

import gzip
import json
import threading
import time
from pathlib import Path

import numpy as np

from .agents import Buddy
from .features import StaticMap, action_targets, flat_features, targets_to_action
from .world import Action

RETRAIN_SECONDS = 15
MIN_EXAMPLES = 300


def make_forest():
    from sklearn.ensemble import RandomForestClassifier

    return RandomForestClassifier(n_estimators=40, max_depth=18, min_samples_leaf=2, n_jobs=-1,
                                  class_weight="balanced_subsample", random_state=0)


class LiveLearner:
    def __init__(self, level, make_model=make_forest, retrain_seconds: float = RETRAIN_SECONDS,
                 background: bool = True, warm: tuple[np.ndarray, np.ndarray] | None = None):
        self.smap = StaticMap(level)
        self.make_model = make_model
        self.retrain_seconds = retrain_seconds
        self.background = background
        self.X: list[np.ndarray] = []
        self.Y: list[tuple] = []
        if warm is not None:
            self.X += list(warm[0])
            self.Y += [tuple(y) for y in warm[1]]
        self.prev = [(0, 0, 0, 0), (0, 0, 0, 0)]
        self.model = None
        self.version = 0
        self.trained_on = 0
        self.last_train = time.time()
        self.training = False
        self.lock = threading.Lock()
        self.log: list[dict] = []

    # data ----------------------------------------------------------------
    def observe(self, state: dict, actions: list[Action], sources: list[str]) -> None:
        for i in (0, 1):
            a = actions[i].to_list()
            if sources[i] == "human":
                self.X.append(flat_features(state, self.smap, i, self.prev[i]))
                self.Y.append(action_targets(a))
            self.prev[i] = tuple(a)

    # training ------------------------------------------------------------
    def maybe_retrain(self, force: bool = False) -> bool:
        due = time.time() - self.last_train >= self.retrain_seconds
        enough = len(self.X) >= MIN_EXAMPLES and len(self.X) > self.trained_on
        if self.training or not enough or not (due or force):
            return False
        self.last_train = time.time()
        X, Y = np.stack(self.X), np.asarray(self.Y, np.int64)
        if self.background and not force:
            self.training = True
            threading.Thread(target=self._fit, args=(X, Y), daemon=True).start()
        else:
            self._fit(X, Y)
        return True

    def _fit(self, X, Y) -> None:
        t = time.time()
        try:
            m = self.make_model()
            m.fit(X, Y)
            if hasattr(m, "n_jobs"):
                m.n_jobs = 1  # one-row predictions are faster without worker threads
            with self.lock:
                self.model = m
                self.version += 1
                self.trained_on = len(X)
            self.log.append({"version": self.version, "examples": len(X), "seconds": round(time.time() - t, 2)})
        finally:
            self.training = False

    def save(self, path) -> None:
        """Keep this session's examples (and the last model) next to the session log."""
        import pickle

        path = Path(path)
        if self.X:
            np.savez_compressed(path / "examples.npz", X=np.stack(self.X), Y=np.asarray(self.Y))
        if self.model is not None:
            with open(path / "model.pkl", "wb") as f:
                pickle.dump(self.model, f)
        with open(path / "training_log.json", "w") as f:
            json.dump(self.log, f)

    def predict(self, x: np.ndarray):
        with self.lock:
            m = self.model
        if m is None:
            return None
        probs = m.predict_proba(x[None, :])  # one array per output head
        return [p[0] for p in probs], [list(c) for c in m.classes_]


class LearnedBuddy(Buddy):
    """Plays with whatever model the learner currently has. Idle until the first one."""

    name = "learned"

    def __init__(self, learner: LiveLearner):
        self.learner = learner
        self.prev = (0, 0, 0, 0)

    def act(self, state: dict, me: int) -> Action:
        x = flat_features(state, self.learner.smap, me, self.prev)
        out = self.learner.predict(x)
        if out is None:
            a = Action()
        else:
            probs, classes = out

            def pick(head, default=0):
                cl, pr = classes[head], probs[head]
                return int(cl[int(np.argmax(pr))]) if len(cl) else default

            move, jump, punch = pick(0, 1), pick(1), pick(2)
            a = targets_to_action(move, jump, punch)
            # input plumbing, not strategy: jumps fire on a fresh press, so re-press
            # (release for one frame) when standing with jump still held
            if a.jump and self.prev[2] and state["players"][me]["on_ground"]:
                a.jump = False
        self.prev = tuple(a.to_list())
        return a


def dataset_from_sessions(paths, smap_for=None):
    """Rebuild (X, Y, meta) from logged sessions: human-controlled frames only."""
    from .levels import Level

    X, Y, meta = [], [], []
    for path in paths:
        path = Path(path)
        f = path / "frames.jsonl.gz" if path.is_dir() else path
        with gzip.open(f, "rt") as fh:
            header = json.loads(fh.readline())
            if header.get("version", 1) < 2:
                continue
            smap = StaticMap(Level(**header["level"]))
            prev = [(0, 0, 0, 0), (0, 0, 0, 0)]
            for line in fh:
                row = json.loads(line)
                if row.get("type") != "frame":
                    continue
                for i in (0, 1):
                    if row["src"][i] == "human":
                        X.append(flat_features(row["state"], smap, i, prev[i]))
                        Y.append(action_targets(row["act"][i]))
                        meta.append((str(path), row["f"], i, row["state"]["players"][i]["chunk"]))
                    prev[i] = tuple(row["act"][i])
    return np.stack(X) if X else np.zeros((0, 0)), np.asarray(Y, np.int64), meta
