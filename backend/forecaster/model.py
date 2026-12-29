"""Hybrid forecaster: One-Way Formula + chaos features -> ML, shrunk to a
random walk according to how much skill it showed on held-out data.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from . import chaos, dunnigan

HORIZONS = (1, 5, 20)
WARMUP = 1000            # data used only to choose the embedding
TRAIN_ROWS = 2500        # ~10 years
MIN_ROWS = WARMUP + 700
COVERAGE = 0.80
FEATURES = ["formula", "swing", "age", "prelim", "analog", "divergence",
            "ret_1", "ret_5", "ret_20", "ret_60", "vol_ratio"]


def ewma_vol(x: np.ndarray, halflife: float = 20) -> np.ndarray:
    """Causal daily volatility of log price x; vol[t] uses returns up to t."""
    r = np.diff(x, prepend=x[0])
    a = 0.5 ** (1 / halflife)
    v = np.empty(len(x))
    # seeded from the first 60 returns, all of which are inside WARMUP
    v[0] = max(np.mean(r[1:61] ** 2), 1e-10)
    for t in range(1, len(x)):
        v[t] = a * v[t - 1] + (1 - a) * r[t] ** 2
    return np.sqrt(np.maximum(v, 1e-10))


def month_cycle(x: np.ndarray, dates: pd.Index, h: int):
    """Volatility cycle of a contract that settles on a monthly average: lively
    early in the month, calm late. Returns (today, ahead): the usual size of the
    move on day t, and root-sum-square size over the next h days, both causal
    and relative to 1. Future days come from the weekday calendar."""
    d = pd.to_datetime(dates)
    n = len(d)
    ahead = pd.bdate_range(d[0], d[-1] + pd.offsets.BDay(h + 1))
    k_of = pd.Series(ahead).groupby(ahead.strftime("%Y-%m")).cumcount().to_numpy() // 2
    at = np.maximum(ahead.searchsorted(d, side="right") - 1, 0)  # weekday slot of each day
    size = np.abs(np.diff(x, prepend=x[0]))
    total, count = np.ones(12), np.ones(12)   # prior: no cycle
    level, today, fwd = max(size[1:61].mean(), 1e-9), np.ones(n), np.ones(n)
    for t in range(n):
        f = total / count
        f[0] = f[1]                            # slot 0 holds the contract switch
        today[t] = f[k_of[at[t]]]
        level += (size[t] / today[t] - level) / 60
        total[k_of[at[t]]] += size[t] / max(level, 1e-9)
        count[k_of[at[t]]] += 1
        f = total / count
        f[0] = f[1]
        fwd[t] = np.sqrt((f[k_of[at[t] + 1: at[t] + h + 1]] ** 2).mean())
    return today, fwd


@dataclass
class Dataset:
    """Causal features for one horizon. Row t uses only data up to t."""
    x: np.ndarray
    vol: np.ndarray
    X: np.ndarray
    y: np.ndarray        # (x[t+h]-x[t]) / scale, NaN where still unknown
    scale: np.ndarray    # vol[t] * sqrt(h)
    h: int
    embedding: tuple
    signals: pd.DataFrame
    z: np.ndarray        # daily returns in volatility units
    r: np.ndarray        # daily log returns, calendar effect removed
    band: np.ndarray     # like scale, but the best guess of the size of the move


def factor_features(dates: pd.Index, factors: dict[str, pd.Series], lag_days: int = 1) -> np.ndarray:
    """1, 5 and 20-day moves of each outside influence, in its own volatility units.

    Only closes dated at least `lag_days` before t are used. Markets close at
    different hours, so a same-date value may postdate the price being forecast
    and would create an edge nobody could trade. Missing history counts as "no move".
    """
    cols = []
    want = (pd.to_datetime(dates) - pd.Timedelta(days=lag_days)).strftime("%Y-%m-%d")
    for close in factors.values():
        x = np.log(close.to_numpy(float))
        vol = ewma_vol(x)
        at = close.index.searchsorted(want, side="right") - 1
        for k in (1, 5, 20):
            move = np.zeros(len(x))
            move[k:] = (x[k:] - x[:-k]) / (vol[k:] * np.sqrt(k))
            cols.append(np.where(at >= 60, move[np.maximum(at, 0)], 0.0))
    return np.clip(np.column_stack(cols), -10, 10) if cols else np.empty((len(dates), 0))


def build(bars: pd.DataFrame, h: int, monthly: bool = False, factors: dict | None = None,
          ranges=None) -> Dataset:
    """bars: high, low, close by date; oldest first; strictly positive.
    monthly: the contract settles on a monthly average (see month_cycle).
    factors: outside influences, name -> daily closes by date.
    ranges: a RangeModel, which sets the width of the forecast range."""
    x = np.log(bars["close"].to_numpy(float))
    n = len(x)
    today, ahead = month_cycle(x, bars.index, h) if monthly else (np.ones(n), np.ones(n))
    # volatility with the calendar effect taken out, then put back for the days ahead
    r = np.diff(x, prepend=x[0]) / today
    vol = ewma_vol(np.cumsum(r))
    # returns scaled by *yesterday's* volatility
    z = np.zeros(n)
    z[1:] = np.clip(np.diff(x) / (vol[:-1] * today[1:]), -6, 6)
    m, tau = chaos.select_embedding(z[1:WARMUP])
    analog, div = chaos.analog_features(z, h, m, tau)
    scale = vol * ahead * np.sqrt(h)

    def mom(k):
        out = np.full(n, np.nan)
        out[k:] = (x[k:] - x[:-k]) / (vol[k:] * np.sqrt(k))
        return out

    y = np.full(n, np.nan)
    y[:-h] = np.clip((x[h:] - x[:-h]) / scale[:-h], -8, 8)
    sig = dunnigan.daily_signals(bars)
    state = sig["state"].to_numpy(float)
    # The formula's own forecast, in volatility units: beta_h * D(t)
    formula = dunnigan.beta(state, y, h) * state
    X = np.column_stack([formula, sig["swing"], state * np.exp(-sig["age"].to_numpy(float) / 20),
                         sig["prelim"], analog / np.sqrt(h), div,
                         mom(1), mom(5), mom(20), mom(60), np.log(vol / ewma_vol(x, 120))])
    X = np.column_stack([np.clip(X.astype(float), -10, 10), factor_features(bars.index, factors or {})])
    ds = Dataset(x, vol, X, y, scale, h, (m, tau), sig, z, r, scale)
    if ranges is not None:
        ds.band = scale * ranges.factor(bars, r, h)
    return ds


YOUNG_ROWS = 400         # least history for a range; below MIN_ROWS there is no direction forecast


def build_young(bars: pd.DataFrame, h: int, ranges=None) -> Dataset:
    """Dataset for a market too new to learn a direction from: trend and volatility only."""
    x = np.log(bars["close"].to_numpy(float))
    r = np.diff(x, prepend=x[0])
    vol = ewma_vol(x)
    scale = vol * np.sqrt(h)
    y = np.full(len(x), np.nan)
    y[:-h] = (x[h:] - x[:-h]) / scale[:-h]
    band = scale * ranges.factor(bars, r, h) if ranges is not None else scale
    return Dataset(x, vol, np.zeros((len(x), len(FEATURES))), y, scale, h, (0, 0),
                   dunnigan.daily_signals(bars), r / vol, r, band)


class RangeOnly:
    """Says "no change" and learns only how wide the range should be."""
    trust = 0.0

    def fit(self, ds: Dataset, T: int) -> "RangeOnly":
        rows = np.arange(60, T - ds.h + 1)[-750:]
        # overlapping h-day outcomes hold few independent ones: allow for that (conformal correction)
        n = len(rows) / ds.h
        level = min((n + 1) * COVERAGE / n, 1.0)
        self.q = float(np.quantile(np.abs(ds.y[rows]) * ds.scale[rows] / ds.band[rows], level))
        return self

    def predict(self, ds: Dataset, t):
        t = np.atleast_1d(t)
        return np.zeros(len(t)), self.q * ds.band[t]

    def chance_up(self, ds: Dataset, t) -> np.ndarray:
        return np.full(len(np.atleast_1d(t)), 0.5)


class Hybrid:
    """fit(ds, T) uses only outcomes already known at time T."""

    def __init__(self, seed: int = 0):
        self.seed = seed

    def _learners(self):
        return [make_pipeline(StandardScaler(), Ridge(alpha=300.0)),
                HistGradientBoostingRegressor(max_depth=3, learning_rate=0.03, max_iter=80,
                                              min_samples_leaf=80, l2_regularization=10.0,
                                              random_state=self.seed)]

    def fit(self, ds: Dataset, T: int) -> "Hybrid":
        h = ds.h
        last = T - h  # newest row whose outcome is known at T
        rows = np.arange(max(WARMUP, last - TRAIN_ROWS + 1), last + 1)
        rows = rows[np.isfinite(ds.X[rows]).all(1) & np.isfinite(ds.y[rows])]
        if len(rows) < 400:
            raise ValueError(f"only {len(rows)} usable training rows, need 400")
        cut = int(len(rows) * 0.7)
        train, held = rows[: cut - h], rows[cut:]  # h-day gap stops overlap leakage

        models = [m.fit(ds.X[train], ds.y[train]) for m in self._learners()]
        p, y = self._raw(models, ds.X[held]), ds.y[held]
        # Trust = held-out regression slope, shrunk by its own uncertainty.
        # No demonstrated skill -> 0 -> the forecast is a random walk.
        spp = (p * p).sum()
        slope = (p * y).sum() / spp if spp > 1e-12 else 0.0
        self.trust = 0.0
        if slope > 0:
            n_eff = max(len(held) / h, 2)
            t2 = slope**2 * spp / np.mean((y - slope * p) ** 2) * n_eff / len(held)
            self.trust = float(np.clip(slope, 0, 1) * max(0.0, 1 - 1 / t2))
        # conformal-style band from held-out errors, in units of the expected move
        self.errors = np.sort(np.abs(y - self.trust * p) * (ds.scale / ds.band)[rows][cut:])
        self.q = float(np.quantile(self.errors, COVERAGE))
        self.models = [m.fit(ds.X[rows], ds.y[rows]) for m in self._learners()]
        return self

    @staticmethod
    def _raw(models, X):
        return np.mean([m.predict(X) for m in models], axis=0)

    def chance_up(self, ds: Dataset, t) -> np.ndarray:
        """Probability that the price is higher h days on: how often held-out errors,
        taken as equally likely either way, would leave the forecast above zero.
        Exactly 50% when the model has shown no skill."""
        t = np.atleast_1d(t)
        move = self.trust * self._raw(self.models, ds.X[t]) * ds.scale[t] / ds.band[t]
        beyond = 1 - np.searchsorted(self.errors, np.abs(move), side="right") / len(self.errors)
        return np.where(move > 0, 1 - beyond / 2, np.where(move < 0, beyond / 2, 0.5))

    def predict(self, ds: Dataset, t):
        """Return (expected log-return, half-width of the band) for row(s) t."""
        t = np.atleast_1d(t)
        return (self.trust * self._raw(self.models, ds.X[t]) * ds.scale[t],
                self.q * ds.band[t])
