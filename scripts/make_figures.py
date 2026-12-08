"""Figures, tables and paired tests for the report, from the per-puzzle benchmark.

    uv run python scripts/make_figures.py                       # data/results/bench.jsonl of this checkout
    uv run python scripts/make_figures.py --results /path/to/data/results --out docs/report

Reads bench.jsonl with the semantics of buddy_platformer.bench.load(): for each model only rows
of its newest hash are kept, and a re-run (model, mode, seed, k) replaces the earlier row.
Missing models, modes or seeds are fine: everything is computed on what is there, and every
table shows n. Re-run it whenever new rows arrive.

Writes
    <out>/figs/fig1_success_by_mode.{png,pdf}     success rate per model x mode, 95% bootstrap CI over seeds
    <out>/figs/fig2_room_heatmap.{png,pdf}        success rate per model x room
    <out>/figs/fig3_paired_differences.{png,pdf}  planned paired comparisons: difference + CI + Holm p
    <out>/figs/fig4_time_to_clear.{png,pdf}       how long a cleared room took
    <out>/figs/fig5_tower_selfplay.{png,pdf}      the older whole-tower runs (selfplay.jsonl), if present
    <out>/tables/results.md, results.tex, tests.md, tests.tex
Rows in <out>/extra/*.jsonl (same format; e.g. the idle + scripted-partner floor, which bench.py
does not run) are merged in before bench.jsonl.
and prints the markdown tables.

Statistics
    CI          percentile bootstrap, resampling tower seeds (all rooms of a seed stay together)
    tests       exact McNemar on paired trials (same mode, seed, room under both models),
                Holm-corrected over the planned family
    sensitivity the rooms are ~10 templates x mirror, so trials are not independent. The last
                column repeats each test with room x mirror x mode cells as the unit
                (exact sign-flip permutation test on the per-cell mean difference).
"""

from __future__ import annotations

import argparse
import itertools
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]

# -- what is what ---------------------------------------------------------------------------
# (display name, group). Unknown models are shown under their own name in the "learned" group.
MODELS = {
    "idle": ("Idle (floor)", "ref"),
    "goal_boost_v0": ("Spot buddy, player data", "learned"),
    "prior_v0": ("Spot buddy, bot prior", "learned"),
    "prior_v0_noturn": ("Spot buddy, bot prior, no turn-to-throw", "learned"),
    "skill_prior": ("Skill buddy, no memory (boost)", "learned"),
    "skill_none": ("Skill buddy, no-memory net", "learned"),
    "skill_gru_dag1": ("Skill buddy, GRU + DAgger r1", "learned"),
    "skill_gru_dag2": ("Skill buddy, GRU + DAgger r2", "learned"),
    "skill_gru_dag3": ("Skill buddy, GRU + DAgger r3", "learned"),
    "skill_gru_dag4": ("Skill buddy, GRU + DAgger r4", "learned"),
    "skill_gru_dag5": ("Skill buddy, GRU + DAgger r5", "learned"),
    "skill_transformer": ("Skill buddy, transformer", "learned"),
    "skill_gru": ("Skill buddy, GRU", "learned"),
    "oracle": ("Oracle chooser + skill executors", "ref"),
    "scripted": ("Scripted bot (ceiling)", "ref"),
}
ORDER = list(MODELS)
HIDE = {"prior_v0_noturn"}  # ablation rows: in the tables, not in the figures
MODES = ["self", "p0", "p1"]
MODE_LABEL = {"self": "Self-play (model drives both)", "p0": "Model = blue, scripted partner",
              "p1": "Model = orange, scripted partner"}
MODE_SHORT = {"self": "self", "p0": "blue+bot", "p1": "orange+bot"}

# planned comparisons (the Holm family). "idle" is only run in self mode, so those pair on self.
PAIRS = [
    ("skill_gru_dag3", "skill_gru", "DAgger: 3 rounds vs none (GRU)"),
    ("skill_gru", "skill_none", "memory: GRU vs same net without memory"),
    ("skill_none", "skill_prior", "scorer: no-memory net vs boosted trees"),
    ("skill_gru", "skill_prior", "memory: GRU vs memoryless boost"),
    ("skill_gru", "skill_transformer", "architecture: GRU vs transformer"),
    ("skill_gru", "prior_v0", "representation: skill (GRU) vs spot buddy"),
    ("skill_gru", "idle", "GRU vs idle"),
    ("skill_transformer", "idle", "transformer vs idle"),
    ("skill_prior", "idle", "memoryless boost vs idle"),
    ("prior_v0", "idle", "spot buddy vs idle"),
]

# -- style: one palette, used everywhere -------------------------------------------------------
INK, INK2, GRID, AXIS = "#191919", "#666666", "#e7e7e7", "#c2c2c2"
MODE_COLOR = {"self": "#257de0", "p0": "#f47230", "p1": "#00b894"}  # CVD-checked as a set of three
MODE_MARK = {"self": "o", "p0": "s", "p1": "^"}  # shape repeats the colour
SEQ = ["#ffffff", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]  # one hue
NB, RNG_SEED = 10000, 0


def style():
    import matplotlib as mpl

    mpl.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": ["Helvetica Neue", "Helvetica", "Arial", "DejaVu Sans"],
        "font.size": 9, "axes.titlesize": 10, "axes.labelsize": 9,
        "axes.titleweight": "bold", "axes.titlelocation": "left",
        "text.color": INK, "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK,
        "axes.edgecolor": AXIS, "axes.linewidth": 0.8,
        "axes.spines.top": False, "axes.spines.right": False,
        "axes.grid": False, "grid.color": GRID, "grid.linewidth": 0.8,
        "xtick.major.size": 0, "ytick.major.size": 0,
        "legend.frameon": False, "legend.fontsize": 8.5,
        "figure.dpi": 110, "savefig.dpi": 300, "savefig.bbox": "tight", "savefig.facecolor": "white",
        "pdf.fonttype": 42, "ps.fonttype": 42,
    })


def save(fig, out: Path, name: str):
    import matplotlib.pyplot as plt

    out.mkdir(parents=True, exist_ok=True)
    for ext in ("png", "pdf"):
        fig.savefig(out / f"{name}.{ext}")
    plt.close(fig)
    print(f"  wrote {out / name}.png (+ .pdf)")


# -- data ----------------------------------------------------------------------------------
def load(path: Path, latest_only: bool = True, extra=()):
    """bench.load(): the newest model hash wins, then the last row per (model, mode, seed, k).
    extra: more jsonl files in the same format, read first (so bench.jsonl wins a clash)."""
    rows = [json.loads(l) for f in [*extra, path] for l in open(f) if l.strip()]
    if latest_only:
        last = {}
        for r in rows:
            last[r["model"]] = r.get("hash", "-")
        rows = [r for r in rows if r.get("hash", "-") == last[r["model"]]]
    dedup = {}
    for r in rows:
        dedup[(r["model"], r["mode"], r["seed"], r["k"])] = r
    return list(dedup.values())


def name_of(m):
    return MODELS.get(m, (m, "learned"))[0]


def ordered(models):
    known = [m for m in ORDER if m in models]
    extra = sorted(m for m in models if m not in ORDER)
    i = known.index("oracle") if "oracle" in known else (known.index("scripted") if "scripted" in known else len(known))
    return known[:i] + extra + known[i:]


def rate_ci(rows, rng):
    """(rate, lo, hi, n, n_seeds): success rate with a 95% percentile bootstrap over seeds."""
    by = defaultdict(list)
    for r in rows:
        by[r["seed"]].append(bool(r["success"]))
    if not by:
        return (np.nan,) * 3 + (0, 0)
    s = np.array([sum(v) for v in by.values()], float)
    n = np.array([len(v) for v in by.values()], float)
    rate = s.sum() / n.sum()
    if len(s) < 2:
        return rate, np.nan, np.nan, int(n.sum()), len(s)
    idx = rng.integers(0, len(s), (NB, len(s)))
    b = s[idx].sum(1) / n[idx].sum(1)
    lo, hi = np.percentile(b, [2.5, 97.5])
    return rate, lo, hi, int(n.sum()), len(s)


def wilson(k, n, z=1.96):
    if n == 0:
        return np.nan, np.nan
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)


# -- tests ---------------------------------------------------------------------------------
def mcnemar_exact(b, c):
    """Two-sided exact McNemar: b = A only, c = B only (binomial on the discordant pairs)."""
    from scipy.stats import binomtest

    return 1.0 if b + c == 0 else float(binomtest(b, b + c, 0.5).pvalue)


def signflip(d, rng, max_exact=16):
    """Two-sided sign-flip permutation p for mean(d) = 0 (exact when few non-zero cells)."""
    d = np.asarray([x for x in d if x != 0], float)
    if len(d) == 0:
        return 1.0
    obs = abs(d.sum())
    if len(d) <= max_exact:
        signs = np.array(list(itertools.product((1, -1), repeat=len(d))))
        return float((np.abs(signs @ d) >= obs - 1e-12).mean())
    signs = rng.choice((1, -1), (20000, len(d)))
    return float(((np.abs(signs @ d) >= obs - 1e-12).sum() + 1) / 20001)


def holm(ps):
    order = np.argsort(ps)
    out = np.empty(len(ps))
    run = 0.0
    for rank, i in enumerate(order):
        run = max(run, min(1.0, (len(ps) - rank) * ps[i]))
        out[i] = run
    return out


def compare(rows, a, b, rng, modes=None):
    """Paired trials of models a and b (same mode, seed, room). None if nothing is shared."""
    ka = {(r["mode"], r["seed"], r["k"]): r for r in rows if r["model"] == a}
    kb = {(r["mode"], r["seed"], r["k"]): r for r in rows if r["model"] == b}
    keys = sorted(k for k in set(ka) & set(kb) if modes is None or k[0] in modes)
    if not keys:
        return None
    sa = np.array([bool(ka[k]["success"]) for k in keys])
    sb = np.array([bool(kb[k]["success"]) for k in keys])
    seeds = np.array([k[1] for k in keys])
    n10, n01 = int((sa & ~sb).sum()), int((~sa & sb).sum())
    diff = sa.astype(float) - sb.astype(float)
    us = np.unique(seeds)
    if len(us) > 1:  # paired bootstrap over seeds
        tot = np.array([diff[seeds == s].sum() for s in us])
        cnt = np.array([(seeds == s).sum() for s in us], float)
        idx = rng.integers(0, len(us), (NB, len(us)))
        lo, hi = np.percentile(tot[idx].sum(1) / cnt[idx].sum(1), [2.5, 97.5])
    else:
        lo = hi = np.nan
    cells = defaultdict(list)  # room x mirror x mode: the honest unit when rooms are templates
    for k, d in zip(keys, diff):
        r = ka[k]
        cells[(r["puzzle"], r.get("mirror"), k[0])].append(d)
    cd = [float(np.mean(v)) for v in cells.values()]
    return {"a": a, "b": b, "n": len(keys), "modes": sorted({k[0] for k in keys}, key=MODES.index),
            "ra": float(sa.mean()), "rb": float(sb.mean()), "diff": float(diff.mean()), "lo": lo, "hi": hi,
            "n10": n10, "n01": n01, "p": mcnemar_exact(n10, n01),
            "cells": len(cd), "cells_a": sum(x > 0 for x in cd), "cells_b": sum(x < 0 for x in cd),
            "p_cell": signflip(cd, rng)}


def planned_tests(rows, rng):
    present = {r["model"] for r in rows}
    out = []
    for a, b, label in PAIRS:
        if a in present and b in present:
            c = compare(rows, a, b, rng)
            if c:
                c["label"] = label
                out.append(c)
    if out:
        for c, h in zip(out, holm([c["p"] for c in out])):
            c["p_holm"] = float(h)
        for c, h in zip(out, holm([c["p_cell"] for c in out])):
            c["p_cell_holm"] = float(h)
    return out


# -- tables --------------------------------------------------------------------------------
def pct(x):
    return "--" if x is None or np.isnan(x) else f"{100 * x:.0f}"


def fmt_p(p):
    return "<0.001" if p < 0.001 else f"{p:.3f}"


def eq_p(p):
    return "p < 0.001" if p < 0.001 else f"p = {p:.3f}"


def results_table(rows, rng):
    """One line per model x mode: overall rate, CI, n, then one column per room."""
    puzzles = sorted({(r["k"], r["puzzle"]) for r in rows})
    by = defaultdict(list)
    for r in rows:
        by[(r["model"], r["mode"])].append(r)
    lines = []
    for m in ordered({r["model"] for r in rows}):
        for mode in MODES:
            rs = by.get((m, mode))
            if not rs:
                continue
            rate, lo, hi, n, ns = rate_ci(rs, rng)
            per = []
            for k, _ in puzzles:
                sub = [r for r in rs if r["k"] == k]
                per.append(np.mean([r["success"] for r in sub]) if sub else np.nan)
            lines.append({"model": m, "mode": mode, "rate": rate, "lo": lo, "hi": hi, "n": n, "seeds": ns,
                          "k": sum(r["success"] for r in rs), "per": per})
    return puzzles, lines


def write_tables(rows, tests, out: Path, rng):
    out.mkdir(parents=True, exist_ok=True)
    puzzles, lines = results_table(rows, rng)
    pn = [p for _, p in puzzles]
    md = ["| Model | Mode | Cleared | % | 95% CI (seeds) | Seeds | " + " | ".join(pn) + " |",
          "|---|---|---:|---:|---|---:|" + "---:|" * len(pn)]
    tex = ["% generated by scripts/make_figures.py", "\\begin{tabular}{llrrlr" + "r" * len(pn) + "}", "\\toprule",
           "Model & Mode & Cleared & \\% & 95\\% CI & Seeds & " + " & ".join(p.replace("_", "\\_") for p in pn) + " \\\\",
           "\\midrule"]
    for l in lines:
        ci = f"[{pct(l['lo'])}, {pct(l['hi'])}]"
        md.append(f"| {name_of(l['model'])} | {MODE_SHORT[l['mode']]} | {l['k']}/{l['n']} | {pct(l['rate'])} | {ci} | "
                  f"{l['seeds']} | " + " | ".join(pct(x) for x in l["per"]) + " |")
        tex.append(f"{name_of(l['model'])} & {MODE_SHORT[l['mode']]} & {l['k']}/{l['n']} & {pct(l['rate'])} & {ci} & "
                   f"{l['seeds']} & " + " & ".join(pct(x) for x in l["per"]) + " \\\\")
    tex += ["\\bottomrule", "\\end{tabular}"]
    (out / "results.md").write_text("\n".join(md) + "\n")
    (out / "results.tex").write_text("\n".join(tex).replace("%", "\\%").replace("\\\\%", "%", 1) + "\n")

    tm = ["| Comparison (A vs B) | Modes | Pairs | A % | B % | Diff (pp) [95% CI] | A only / B only | McNemar p | Holm p | "
          "Cells A>B / B>A / all | Cell-level p (Holm) |", "|---|---|---:|---:|---:|---|---:|---:|---:|---:|---:|"]
    tt = ["% generated by scripts/make_figures.py", "\\begin{tabular}{llrrrlrrrrr}", "\\toprule",
          "Comparison & Modes & Pairs & A & B & Diff (pp) [95\\% CI] & A/B only & $p$ & Holm $p$ & Cells & Cell $p$ (Holm) \\\\",
          "\\midrule"]
    for c in tests:
        d = f"{100 * c['diff']:+.0f} [{100 * c['lo']:+.0f}, {100 * c['hi']:+.0f}]"
        modes = "+".join(MODE_SHORT[m] for m in c["modes"])
        cells = f"{c['cells_a']} / {c['cells_b']} / {c['cells']}"
        cp = f"{fmt_p(c['p_cell'])} ({fmt_p(c['p_cell_holm'])})"
        tm.append(f"| {c['label']} | {modes} | {c['n']} | {pct(c['ra'])} | {pct(c['rb'])} | {d} | {c['n10']} / {c['n01']} | "
                  f"{fmt_p(c['p'])} | {fmt_p(c['p_holm'])} | {cells} | {cp} |")
        tt.append(f"{c['label']} & {modes} & {c['n']} & {pct(c['ra'])} & {pct(c['rb'])} & {d} & {c['n10']}/{c['n01']} & "
                  f"{fmt_p(c['p'])} & {fmt_p(c['p_holm'])} & {cells} & {cp} \\\\".replace("<", "$<$"))
    tt += ["\\bottomrule", "\\end{tabular}"]
    (out / "tests.md").write_text("\n".join(tm) + "\n")
    (out / "tests.tex").write_text("\n".join(tt) + "\n")
    return "\n".join(md), "\n".join(tm)


# -- figures -------------------------------------------------------------------------------
def fig_success(rows, out, rng):
    import matplotlib.pyplot as plt
    from matplotlib.lines import Line2D

    models = [m for m in ordered({r["model"] for r in rows}) if m not in HIDE]
    by = defaultdict(list)
    for r in rows:
        by[(r["model"], r["mode"])].append(r)
    full = max(len(v) for v in by.values())
    fig, ax = plt.subplots(figsize=(7.2, 0.52 * len(models) + 1.5))
    off = {"self": 0.24, "p0": 0.0, "p1": -0.24}
    partial = False
    for i, m in enumerate(models):
        y0 = len(models) - 1 - i
        if MODELS.get(m, ("", "learned"))[1] == "ref":
            ax.axhspan(y0 - 0.5, y0 + 0.5, color="#f6f6f6", lw=0, zorder=0)
        for mode in MODES:
            rs = by.get((m, mode))
            if not rs:
                continue
            rate, lo, hi, n, ns = rate_ci(rs, rng)
            y = y0 + off[mode]
            col = MODE_COLOR[mode]
            if not np.isnan(lo):
                ax.plot([100 * lo, 100 * hi], [y, y], color=col, lw=2, solid_capstyle="round", zorder=2)
            few = n < 0.5 * min(full, 10 * 6)
            partial |= few
            ax.plot(100 * rate, y, MODE_MARK[mode], ms=7, mfc="white" if few else col, mec=col if few else "white",
                    mew=1.4 if few else 1.2, zorder=3)
            ax.text(min(100 * (hi if not np.isnan(hi) else rate) + 2.2, 103), y, f"{100 * rate:.0f}", va="center",
                    ha="left", fontsize=7.5, color=INK2)
    ax.set_yticks(range(len(models)))
    ax.set_yticklabels([name_of(m) for m in models][::-1])
    ax.set_ylim(-0.6, len(models) - 0.4)
    ax.set_xlim(-3, 108)
    ax.set_xticks(range(0, 101, 20))
    ax.xaxis.grid(True)
    ax.set_axisbelow(True)
    ax.spines["left"].set_visible(False)
    ax.set_xlabel("Rooms cleared within 90 s of game time (%)")
    seeds = sorted({r["seed"] for r in rows})
    ax.set_title("Per-room success by model and seat")
    hs = [Line2D([], [], marker=MODE_MARK[m], color=MODE_COLOR[m], lw=2, ms=6, mec="white", label=MODE_LABEL[m])
          for m in MODES]
    if partial:
        hs.append(Line2D([], [], marker="o", color=INK2, lw=0, ms=6, mfc="white", label="run still incomplete (see n)"))
    ax.legend(handles=hs, loc="upper left", bbox_to_anchor=(-0.02, -0.105), ncol=2, columnspacing=1.6, handlelength=1.8)
    ax.annotate(f"Bars: 95% bootstrap CI over tower seeds ({seeds[0]}-{seeds[-1]}; see the table for n). Numbers: success "
                "rate (%).\nShaded rows are not learned models; oracle and scripted always drive both characters.",
                (0, 0), xycoords="axes fraction", xytext=(-6, -98), textcoords="offset points", fontsize=7.5, color=INK2,
                va="top")
    save(fig, out, "fig1_success_by_mode")


def fig_heatmap(rows, out):
    import matplotlib.pyplot as plt
    from matplotlib.colors import LinearSegmentedColormap

    cmap = LinearSegmentedColormap.from_list("seq_blue", SEQ)
    cmap.set_bad("#f3f3f3")
    models = [m for m in ordered({r["model"] for r in rows}) if m not in HIDE]
    puzzles = sorted({(r["k"], r["puzzle"]) for r in rows})
    panels = [("With a scripted partner (both seats pooled)", ("p0", "p1")), ("Self-play (model drives both)", ("self",))]
    panels = [(t, ms) for t, ms in panels if any(r["mode"] in ms for r in rows)]
    lists = []
    for _, ms in panels:
        lists.append([m for m in models if any(r["model"] == m and r["mode"] in ms for r in rows)])
    h = [0.36 * len(l) + 0.2 for l in lists]
    fig, axes = plt.subplots(len(panels), 1, figsize=(7.4, sum(h) + 1.5), squeeze=False,
                             gridspec_kw={"height_ratios": h, "hspace": 0.22})
    for pi, (ax, (title, ms), ml) in enumerate(zip(axes[:, 0], panels, lists)):
        M = np.full((len(ml), len(puzzles) + 1), np.nan)
        for i, m in enumerate(ml):
            rs = [r for r in rows if r["model"] == m and r["mode"] in ms]
            for j, (k, _) in enumerate(puzzles):
                sub = [r["success"] for r in rs if r["k"] == k]
                if sub:
                    M[i, j] = np.mean(sub)
            M[i, -1] = np.mean([r["success"] for r in rs])
        x = np.r_[np.arange(len(puzzles)), len(puzzles) + 0.35]  # a gap before the "all rooms" column
        for i in range(len(ml)):
            for j in range(M.shape[1]):
                v = M[i, j]
                ax.add_patch(plt.Rectangle((x[j] - 0.48, i - 0.46), 0.96, 0.92, lw=0,
                                           color=cmap(v) if not np.isnan(v) else "#f3f3f3"))
                ax.text(x[j], i, "–" if np.isnan(v) else f"{100 * v:.0f}", ha="center", va="center", fontsize=8,
                        color=INK2 if np.isnan(v) else ("white" if v > 0.55 else INK),
                        fontweight="bold" if j == M.shape[1] - 1 else "normal")
        ax.set_xlim(-0.55, x[-1] + 0.55)
        ax.set_ylim(len(ml) - 0.5, -0.5)
        ax.set_yticks(range(len(ml)))
        ax.set_yticklabels([name_of(m) for m in ml])
        ax.set_xticks(x)
        ax.set_xticklabels([p.replace("_", "\n") for _, p in puzzles] + ["all\nrooms"], fontsize=8, color=INK2)
        ax.xaxis.tick_top()
        if pi:
            ax.set_xticklabels([])
        for s in ax.spines.values():
            s.set_visible(False)
        ax.annotate(title, (0, 1), xycoords="axes fraction", xytext=(0, 36 if pi == 0 else 4),
                    textcoords="offset points", fontsize=9, color=INK, va="bottom", ha="left", fontweight="bold")
    sm = plt.cm.ScalarMappable(cmap=cmap, norm=plt.Normalize(0, 100))
    cb = fig.colorbar(sm, ax=list(axes[:, 0]), orientation="vertical", fraction=0.025, pad=0.02, aspect=22)
    cb.outline.set_visible(False)
    cb.set_label("rooms cleared (%)", fontsize=8)
    cb.ax.tick_params(labelsize=7.5, length=0)
    fig.text(0.02, 0.06, "Success rate (%) by room, in teaching order. Each cell pools the seeds run so far (usually 6 trials per seat); "
             "– = not run yet.", fontsize=7.5, color=INK2, va="top")
    save(fig, out, "fig2_room_heatmap")


def fig_pairs(tests, out):
    import matplotlib.pyplot as plt

    if not tests:
        return
    fig, ax = plt.subplots(figsize=(7.2, 0.5 * len(tests) + 1.3))
    ax.axvline(0, color=AXIS, lw=1, zorder=1)
    for i, c in enumerate(tests):
        y = len(tests) - 1 - i
        sig = c["p_holm"] < 0.05
        col = "#257de0"
        if not np.isnan(c["lo"]):
            ax.plot([100 * c["lo"], 100 * c["hi"]], [y, y], color=col, lw=2, solid_capstyle="round", zorder=2)
        ax.plot(100 * c["diff"], y, "o", ms=7.5, mfc=col if sig else "white", mec="white" if sig else col, mew=1.4,
                zorder=3)
        ax.text(1.02, y, f"{c['n10']} vs {c['n01']} of {c['n']}   {eq_p(c['p_holm'])}", transform=ax.get_yaxis_transform(),
                va="center", fontsize=8, color=INK if sig else INK2)
    ax.text(1.02, len(tests) - 0.35, "A-only vs B-only wins, Holm p", transform=ax.get_yaxis_transform(), fontsize=7.5,
            color=INK2, va="bottom")
    ax.set_yticks(range(len(tests)))
    ax.set_yticklabels([c["label"] for c in tests][::-1])
    ax.set_ylim(-0.6, len(tests) - 0.2)
    lim = max(25, 100 * max(max(abs(c["lo"]), abs(c["hi"])) for c in tests if not np.isnan(c["lo"])) + 5)
    ax.set_xlim(-lim, lim)
    ax.xaxis.grid(True)
    ax.set_axisbelow(True)
    ax.spines["left"].set_visible(False)
    ax.set_xlabel("Difference in rooms cleared, A minus B (percentage points)")
    ax.set_title("Planned paired comparisons")
    fig.text(0.01, -0.06, "Paired on (seat, tower seed, room). Bars: 95% paired bootstrap CI over seeds. "
             "Filled dot: exact McNemar, Holm-corrected p < 0.05.\nTrials share ~10 room templates, so p-values are "
             "optimistic; the cell-level test is in tables/tests.md.", fontsize=7.5, color=INK2, va="top")
    save(fig, out, "fig3_paired_differences")


def fig_time(rows, out):
    import matplotlib.pyplot as plt

    models = [m for m in ordered({r["model"] for r in rows}) if m not in HIDE
              and any(r["success"] for r in rows if r["model"] == m)]
    if not models:
        return
    rng = np.random.default_rng(RNG_SEED)
    fig, ax = plt.subplots(figsize=(7.2, 0.42 * len(models) + 1.3))
    for i, m in enumerate(models):
        y = len(models) - 1 - i
        t = np.array([r["frames"] / 60 for r in rows if r["model"] == m and r["success"]])
        ax.plot(t, y + rng.uniform(-0.16, 0.16, len(t)), "o", ms=3.6, color="#257de0", alpha=0.45, mec="none", zorder=2)
        ax.plot([np.median(t)] * 2, [y - 0.3, y + 0.3], color=INK, lw=1.8, zorder=3)
        ax.text(1.01, y, f"n = {len(t)}", transform=ax.get_yaxis_transform(), va="center", fontsize=8, color=INK2)
    ax.set_yticks(range(len(models)))
    ax.set_yticklabels([name_of(m) for m in models][::-1])
    ax.set_ylim(-0.6, len(models) - 0.4)
    ax.set_xlim(0, 92)
    ax.xaxis.grid(True)
    ax.set_axisbelow(True)
    ax.spines["left"].set_visible(False)
    ax.set_xlabel("Game time to clear the room (s); the trial is cut off at 90 s")
    ax.set_title("Time to clear, cleared rooms only")
    fig.text(0.01, -0.04, "One dot per cleared trial (all seats pooled); black tick = median. Failed trials are not "
             "shown, so compare with Fig. 1.", fontsize=7.5, color=INK2, va="top")
    save(fig, out, "fig4_time_to_clear")


def fig_tower(path: Path, out):
    """The older whole-tower runs: sections reached in 4 minutes (latest row per model, seed)."""
    import matplotlib.pyplot as plt

    if not path.exists():
        return
    by = defaultdict(dict)
    for l in open(path):
        r = json.loads(l)
        by[r["model"]][r["seed"]] = r
    names = {"idle": "Idle", "frame_logreg": "Per-frame keys, logistic reg.", "frame_forest": "Per-frame keys, forest",
             "frame_mlp": "Per-frame keys, MLP", "goal_logreg": "Spot buddy, logistic reg.",
             "goal_forest": "Spot buddy, forest", "goal_boost": "Spot buddy, boosting"}
    show = [m for m in names if m in by and len(by[m]) >= 5]
    if not show:
        return
    rng = np.random.default_rng(RNG_SEED)
    fig, ax = plt.subplots(figsize=(7.2, 0.42 * len(show) + 1.3))
    for i, m in enumerate(show):
        y = len(show) - 1 - i
        v = np.array([r["best_height"] for r in by[m].values()], float)
        b = v[rng.integers(0, len(v), (NB, len(v)))].mean(1)
        lo, hi = np.percentile(b, [2.5, 97.5])
        ax.plot(v, y + rng.uniform(-0.14, 0.14, len(v)), "o", ms=4, color="#257de0", alpha=0.4, mec="none", zorder=2)
        ax.plot([lo, hi], [y, y], color=INK, lw=1.6, zorder=3)
        ax.plot(v.mean(), y, "o", ms=6.5, mfc=INK, mec="white", mew=1.2, zorder=4)
        ax.text(1.01, y, f"{v.mean():.1f}", transform=ax.get_yaxis_transform(), va="center", fontsize=8, color=INK2)
    ax.set_yticks(range(len(show)))
    ax.set_yticklabels([names[m] for m in show][::-1])
    ax.set_ylim(-0.6, len(show) - 0.4)
    ax.set_xlim(left=-1)
    ax.xaxis.grid(True)
    ax.set_axisbelow(True)
    ax.spines["left"].set_visible(False)
    ax.set_xlabel("Best height reached in 4 minutes of self-play (tiles)")
    ax.set_title("Whole-tower self-play (earlier experiment)")
    note = ""
    if "scripted" in by:
        s = np.mean([r["best_height"] for r in by["scripted"].values()])
        note = f" The scripted bot averages {s:.0f} (off the scale)."
    n = len(by[show[0]])
    fig.text(0.01, -0.04, f"Blue dots: {n} towers; black dot and bar: mean and 95% bootstrap CI.{note}\n"
             "No learned model clears the first puzzle, so this metric is censored (the reason for the per-room benchmark).",
             fontsize=7.5, color=INK2, va="top")
    save(fig, out, "fig5_tower_selfplay")


# -- main ----------------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--results", type=Path, default=ROOT / "data" / "results",
                    help="folder with bench.jsonl (and selfplay.jsonl)")
    ap.add_argument("--out", type=Path, default=ROOT / "docs" / "report")
    ap.add_argument("--all-hashes", action="store_true", help="keep rows of older model files too")
    a = ap.parse_args()

    import matplotlib

    matplotlib.use("Agg")
    style()
    extra = sorted((a.out / "extra").glob("*.jsonl"))  # supplementary runs kept with the report
    rows = load(a.results / "bench.jsonl", latest_only=not a.all_hashes, extra=extra)
    for f in extra:
        print(f"+ supplementary rows from {f}")
    rng = np.random.default_rng(RNG_SEED)
    seeds = sorted({r["seed"] for r in rows})
    print(f"{len(rows)} trials, {len({r['model'] for r in rows})} models, seeds {seeds[0]}-{seeds[-1]} "
          f"({a.results / 'bench.jsonl'})\n")
    tests = planned_tests(rows, rng)
    md, tm = write_tables(rows, tests, a.out / "tables", rng)
    print(md + "\n\n" + tm + "\n")
    print("exploratory, per seat (uncorrected):")
    for x, y, label in PAIRS[:3]:
        for mode in MODES:
            c = compare(rows, x, y, rng, modes=(mode,))
            if c:
                print(f"  {label:<44}{MODE_SHORT[mode]:<11} n={c['n']:<4} {pct(c['ra']):>3}% vs {pct(c['rb']):>3}%  "
                      f"A only {c['n10']}, B only {c['n01']}, McNemar {eq_p(c['p'])}")
    print()
    figs = a.out / "figs"
    fig_success(rows, figs, rng)
    fig_heatmap(rows, figs)
    fig_pairs(tests, figs)
    fig_time(rows, figs)
    fig_tower(a.results / "selfplay.jsonl", figs)


if __name__ == "__main__":
    main()
