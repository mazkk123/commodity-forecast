"""Both formulas side by side: where each says the price goes over the next 30 days
and 2 months, and how each did on the same past days, against "no change".

Shown, never used: the Buy/Sell/Wait verdict comes from the tested model alone.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import mandelbrot as m
from .dunnigan import beta
from .model import COVERAGE, ewma_vol

YEARS = 5
WINDOW, LEAST = 750, 100    # past outcomes a range is set from
# Days in 30 calendar days and in 2 months, and how often the past is tested.
# The step divides both spans, so a trade can always be renewed on a tested day.
DAILY, WEEKDAYS = {"month": 30, "two": 60, "step": 5}, {"month": 21, "two": 42, "step": 7}


def half_width(size: np.ndarray, t: int, h: int) -> float:
    """Half the 80% range in volatility units, from moves already finished on day t.
    Overlapping moves hold few independent ones: allow for that (conformal correction)."""
    done = size[60: t - h + 1][-WINDOW:]
    n = len(done) / h
    return float(np.quantile(done, min((n + 1) * COVERAGE / n, 1.0)))


def record(said: np.ndarray, side: np.ndarray, real: np.ndarray) -> dict:
    """Hit rate over days with a direction, and the average miss, as fractions."""
    called = side != 0
    return {"right": float((np.sign(side) == np.sign(real))[called].mean()) if called.any() else None,
            "miss": float(np.abs(np.expm1(said) - np.expm1(real)).mean())}


def report(bars: pd.DataFrame, state: np.ndarray, daily: bool) -> dict | None:
    """state: the One-Way Formula's trend for each bar."""
    x = np.log(bars["close"].to_numpy(float))
    price, last, vol = np.exp(x), len(x) - 1, ewma_vol(x)
    spans = dict(DAILY if daily else WEEKDAYS)
    step, longest = spans.pop("step"), spans["two"]
    since = (pd.Timestamp(bars.index[-1]) - pd.DateOffset(years=YEARS)).strftime("%Y-%m-%d")
    begin = max(m.FIT - 1, int((bars.index < since).sum()))
    if last - begin < 5 * longest:
        return None
    curve, c = m.match(x[-m.FIT:], longest)
    paths = {t: m.match(x[t - m.FIT + 1: t + 1], longest)[0] for t in range(begin, last, step)}
    out = {}
    for name, h in spans.items():
        scale = vol * np.sqrt(h)
        y = np.full(len(x), np.nan)
        y[:-h] = np.clip((x[h:] - x[:-h]) / scale[:-h], -8, 8)
        oneway = beta(state, y, h) * state * scale          # expected log move, known on the day
        cut = {t: p[: m.FIT + h] for t, p in paths.items()}
        due = np.array([t for t in paths if t + h <= last])
        real = x[due + h] - x[due]
        moves = np.array([cut[t][-1] - cut[t][m.FIT - 1] for t in due])
        size = np.abs(x[h:] - x[:-h]) / scale[:-h]
        half = half_width(size, last, h) * scale[-1]
        ranged = [t for t in due if t - h - 60 >= LEAST]
        then = last - h                                     # what each said one span ago
        before = m.match(x[then - m.FIT + 1: then + 1], h)[0]
        follow = lambda up: [m.follow(price, up, begin, begin + k, h) for k in range(0, h, step)]
        now = curve[: m.FIT + h]
        move = float(np.expm1(now[-1] - now[m.FIT - 1]))
        end = pd.Timestamp(bars.index[-1]) + (pd.Timedelta(days=h) if daily else pd.offsets.BDay(h))
        out[name] = {
            "h": h, "end": end.strftime("%Y-%m-%d"), "since": bars.index[begin], "n": len(due),
            "low": float(price[-1] * np.exp(-half)), "high": float(price[-1] * np.exp(half)),
            "held": float(np.mean([abs(x[t + h] - x[t]) <= half_width(size, t, h) * scale[t] for t in ranged])) if ranged else None,
            "no_change": float(np.abs(np.expm1(real)).mean()), "hold": float(1000 * price[-1] / price[begin] * (1 - m.FEE) ** 2),
            "oneway": record(oneway[due], state[due], real) | {
                "state": int(state[-1]), "move": float(np.expm1(oneway[-1])), "before": float(price[then] * np.exp(oneway[then])),
                "runs": follow({t: bool(state[t] > 0) for t in paths})},
            "mandelbrot": record(moves, moves, real) | {
                "state": m.state_of(move), "move": move,
                "path": [float(v) for v in np.exp(x[-1] + now[m.FIT:] - now[m.FIT - 1])],
                "before": [float(v) for v in np.exp(x[then] + before[m.FIT:] - before[m.FIT - 1])],
                "runs": follow({t: bool(p[-1] > p[m.FIT - 1]) for t, p in cut.items()}),
                "stops": m.stop_guide(bars, x, vol, now, cut, h)}}
    return {"days": [{"date": d, "close": float(p)} for d, p in bars["close"].tail(m.FIT).items()],
            "c": [c.real, c.imag], "fit": [float(v) for v in np.exp(curve[: m.FIT])], "spans": out}
