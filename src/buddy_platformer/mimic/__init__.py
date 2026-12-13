"""Learning to play like a particular person, from their raw key presses.

  session.py   one format for every play log (the data port's replay lines), and replay
  record.py    a data-port listener that saves your games to data/mimic/sessions/
  users.py     synthetic people: a persona bot plus personal motor habits (the population)
  synth.py     generate sessions of synthetic people playing together
  dataset.py   sessions -> per-frame features and key labels (cached)
  models.py    the model families (prior, logistic regression, MLP, CNN, GRU)
  train.py     training with per-frame weights, evaluation metrics
  experiments.py   the experiments (see docs/results/MIMIC.md)
"""
