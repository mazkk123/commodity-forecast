"""How wide should the forecast range be? One model of volatility for all markets.

The size of price moves is far more predictable than their direction, and it
behaves alike everywhere, so every stored series trains the same model. It
predicts how much livelier or calmer the coming days will be than the last month.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .model import ewma_vol

FIRST_YEAR = 2008
# horizon -> days over which volatility is measured; the last four are 30 days and 2 months, in market days and in all days
SPANS = {1: 5, 5: 5, 20: 20, 21: 21, 42: 42, 30: 30, 60: 60}
SETTLE = 300                   # rows needed before the inputs mean anything


def inputs(bars: pd.DataFrame, r: np.ndarray, vix: pd.Series) -> np.ndarray:
    """Causal inputs. r: daily log returns. VIX is taken from an earlier date."""
    x = np.cumsum(r)
    vol = ewma_vol(x)
    lv = np.log(vol)
    span = np.log(bars["high"] / bars["low"]).to_numpy(float)
    real = (span > 0).mean() > 0.8       # some feeds have closes only
    ranges = [np.log(np.sqrt(pd.Series(span**2 / (4 * np.log(2))).ewm(halflife=k).mean().to_numpy()) + 1e-6) - lv
              if real else np.zeros(len(r)) for k in (3, 15)]
    want = (pd.to_datetime(bars.index) - pd.Timedelta(days=1)).strftime("%Y-%m-%d")
    at = vix.index.searchsorted(want, side="right") - 1
    fear = np.log(vix.to_numpy(float))
    usual = pd.Series(fear).rolling(250, min_periods=1).mean().to_numpy()
    pick = lambda v: np.where(at >= 0, v[np.maximum(at, 0)], 0.0)
    return np.column_stack([*[np.log(ewma_vol(x, k)) - lv for k in (3, 8, 60, 250)], *ranges,
                            np.minimum(np.abs(r) / vol, 6), lv, pick(fear - usual), pick(fear),
                            np.full(len(r), float(real))])


def target(r: np.ndarray, span: int) -> np.ndarray:
    """log(volatility over the next `span` days / volatility now); NaN if not yet known."""
    total = np.cumsum(r * r)
    out = np.full(len(r), np.nan)
    out[:-span] = np.log(np.sqrt((total[span:] - total[:-span]) / span) + 1e-5) - np.log(ewma_vol(np.cumsum(r)))[:-span]
    return np.clip(out, -3, 3)


class RangeModel:
    """One fit per calendar year, each using only outcomes known when that year began."""

    def __init__(self, series: list[tuple[pd.DataFrame, np.ndarray]], vix: pd.Series):
        self.vix, self.fits = vix, {}
        series = [(b, r) for b, r in series if len(b) > SETTLE + 100]
        X = np.concatenate([inputs(b, r, vix)[SETTLE:] for b, r in series])
        last = int(max(b.index[-1] for b, _ in series)[:4])
        for span in set(SPANS.values()):
            y = np.concatenate([target(r, span)[SETTLE:] for _, r in series])
            due = np.concatenate([np.append(b.index[span:], ["9999"] * span)[SETTLE:] for b, _ in series]).astype("U10")
            for year in range(FIRST_YEAR, last + 1):
                rows = np.flatnonzero((due < f"{year}-01-01") & np.isfinite(y))[::3]   # neighbours overlap
                if len(rows) >= 1000:
                    self.fits[span, year] = [m.fit(X[rows], y[rows]) for m in (
                        make_pipeline(StandardScaler(), Ridge(300.0)),
                        HistGradientBoostingRegressor(max_depth=3, learning_rate=0.03, max_iter=80, min_samples_leaf=200,
                                                      l2_regularization=10.0, random_state=0))]

    def factor(self, bars: pd.DataFrame, r: np.ndarray, h: int) -> np.ndarray:
        """Expected volatility over the next h days, relative to the last month's."""
        X, years, out = inputs(bars, r, self.vix), bars.index.str[:4].astype(int).to_numpy(), np.ones(len(r))
        for year in np.unique(years):
            fits = self.fits.get((SPANS[h], year))
            if fits:
                rows = np.flatnonzero((years == year) & (np.arange(len(r)) >= SETTLE))
                if len(rows):
                    out[rows] = np.exp(np.mean([m.predict(X[rows]) for m in fits], axis=0))
        return out
