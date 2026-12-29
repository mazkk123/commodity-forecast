"""Walk-forward backtest against the benchmark that matters: a random walk."""
from __future__ import annotations

import math
from itertools import pairwise

import numpy as np

from .data import INSTRUMENTS
from .model import FEATURES, HORIZONS, MIN_ROWS, Dataset, Hybrid


# Every market and horizon is a separate chance to look good by luck, so the usual
# 5% is shared between them (Bonferroni): with 15 markets x 3 horizons, about 0.1%.
PROVEN_P = 0.05 / (len(INSTRUMENTS) * len(HORIZONS))


def diebold_mariano(e_model: np.ndarray, e_base: np.ndarray, h: int) -> tuple[float, float]:
    """One-sided test that the model has lower squared error (HAC, lag h-1)."""
    d = e_base**2 - e_model**2
    n, u = len(d), d - d.mean()
    var = (u @ u) / n
    for lag in range(1, h):
        var += 2 * (1 - lag / h) * (u[lag:] @ u[:-lag]) / n
    if var <= 0:
        return 0.0, 1.0
    t = d.mean() / math.sqrt(var / n)
    return float(t), 0.5 * math.erfc(t / math.sqrt(2))


def score(pred: np.ndarray, actual: np.ndarray, h: int) -> dict:
    t, p = diebold_mariano(actual - pred, actual, h)
    moved = (np.abs(pred) > 1e-12) & (actual != 0)
    return {"rmse_vs_random_walk": float(np.sqrt(np.mean((actual - pred) ** 2) / np.mean(actual**2))),
            "direction_hit_rate": float((np.sign(pred) == np.sign(actual))[moved].mean()) if moved.any() else None,
            "directional_calls": int(moved.sum()), "dm_t": t, "dm_p": p}


def walk_forward(ds: Dataset, refit_every: int = 21, max_test: int = 1250,
                 learner=Hybrid, min_rows: int = MIN_ROWS) -> dict:
    """Refit as time advances; every forecast is out of sample."""
    n, h = len(ds.x), ds.h
    start = max(min_rows, n - h - max_test)
    if start >= n - h - 50:
        raise ValueError("not enough history to backtest")
    pred, half, trust, up = [], [], [], []
    for T in range(start, n - h, refit_every):
        model = learner().fit(ds, T)
        days = np.arange(T, min(T + refit_every, n - h))
        p, w = model.predict(ds, days)
        up.append(model.chance_up(ds, days))
        pred.append(p); half.append(w); trust.append(model.trust)
    pred, half = np.concatenate(pred), np.concatenate(half)
    t = np.arange(start, start + len(pred))
    actual = ds.x[t + h] - ds.x[t]
    out = {"n": len(pred), "h": h, "start_index": int(start),
           "hybrid": score(pred, actual, h),
           "formula_only": score(ds.X[t, 0] * ds.scale[t], actual, h),
           "chaos_only": score(ds.X[t, FEATURES.index("analog")] * ds.scale[t], actual, h),
           "band_coverage": float((np.abs(actual - pred) <= half).mean()),
           "errors": (actual - pred) / half,      # in units of the range's half width
           "mean_trust": float(np.mean(trust))}
    # The latest forecasts that have come due, spaced h days apart so none overlap
    last = len(pred) - 1
    out["recent"] = [{"i": int(t[k]), "forecast": float(pred[k]), "half": float(half[k]), "actual": float(actual[k])}
                     for k in range(last, max(last - 10 * h, -1), -h)]
    up = np.concatenate(up)
    claim, right = np.maximum(up, 1 - up), (up > 0.5) == (actual > 0)
    groups = [(claim > lo) & (claim <= hi) for lo, hi in pairwise((0.5, 0.55, 0.6, 0.65, 0.7, 1.0))]
    out["reliability"] = [{"claimed": float(claim[g].mean()), "n": int(g.sum()), "right": int(right[g].sum())}
                          for g in groups if g.any()]
    s = out["hybrid"]
    out["beats_random_walk"] = bool(s["dm_p"] < PROVEN_P and s["rmse_vs_random_walk"] < 1)
    return out
