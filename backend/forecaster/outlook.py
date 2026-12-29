"""Three formulas side by side: where each says the price goes over the next 30 days
and 2 months, and how each did on the same past days, against "no change".

Shown, never used: the Buy/Sell/Wait verdict comes from the tested model alone.
"""
from __future__ import annotations

from collections.abc import Callable

import numpy as np
import pandas as pd

from . import julia, mandelbrot as m
from .dunnigan import beta
from .model import COVERAGE, ewma_vol

YEARS = 5
WINDOW, LEAST = 750, 100    # past outcomes a range is set from
RECENT = 8                  # finished forecasts listed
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


def luck(side: np.ndarray, real: np.ndarray, gap: int) -> float | None:
    """Noise test: how often the same calls, slid to other dates, do at least as well.
    Sliding keeps their own rhythm and breaks only the timing. Small means real skill."""
    if not side.any() or len(side) <= 2 * gap:
        return None
    hits = np.array([(np.sign(s) == np.sign(real))[s != 0].mean()
                     for s in (np.roll(side, k) for k in [0, *range(gap, len(side) - gap + 1)])])
    return float((hits >= hits[0]).mean())


def report(bars: pd.DataFrame, state: np.ndarray, daily: bool, livelier: Callable[[int], np.ndarray] | None = None) -> dict | None:
    """state: the One-Way Formula's trend for each bar. livelier: the range model's view of
    how much livelier the next h days will be than the last month; it sets the range only."""
    x = np.log(bars["close"].to_numpy(float))
    price, last, vol = np.exp(x), len(x) - 1, ewma_vol(x)
    spans = dict(DAILY if daily else WEEKDAYS)
    step, longest = spans.pop("step"), spans["two"]
    since = (pd.Timestamp(bars.index[-1]) - pd.DateOffset(years=YEARS)).strftime("%Y-%m-%d")
    begin = max(m.FIT - 1, int((bars.index < since).sum()))
    if last - begin < 5 * longest:
        return None
    fixed = julia.choose(x, begin, longest)
    matchers = {"mandelbrot": m.match, "julia": fixed.match}
    window = lambda t: x[t - m.FIT + 1: t + 1]
    today = {k: f(window(last), longest) for k, f in matchers.items()}
    paths = {k: {t: f(window(t), longest)[0] for t in range(begin, last, step)} for k, f in matchers.items()}
    tested = list(paths["julia"])
    out = {}
    for name, h in spans.items():
        scale = vol * np.sqrt(h)
        y = np.full(len(x), np.nan)
        y[:-h] = np.clip((x[h:] - x[:-h]) / scale[:-h], -8, 8)
        oneway = beta(state, y, h) * state * scale          # expected log move, known on the day
        due = np.array([t for t in tested if t + h <= last])
        real = x[due + h] - x[due]
        band = scale if livelier is None else scale * livelier(h)
        size = np.abs(x[h:] - x[:-h]) / band[:-h]
        half = half_width(size, last, h) * band[-1]
        ranged = [t for t in due if t - h - 60 >= LEAST]
        then = last - h                                     # what each said one span ago
        sides = {"oneway": state[due]}

        def scored(said: np.ndarray, side: np.ndarray, up: dict) -> dict:
            return record(said, side, real) | {
                "luck": luck(side, real, -(-h // step)),
                "runs": [m.follow(price, up, begin, begin + k, h) for k in range(0, h, step)],
                "recent": [{"date": bars.index[t + h], "forecast": float(price[t] * np.exp(f)), "actual": float(price[t + h]),
                            "right": bool(np.sign(s) == np.sign(r)) if s else None}
                           for t, f, s, r in list(zip(due, said, side, real))[-RECENT:][::-1]]}

        end = pd.Timestamp(bars.index[-1]) + (pd.Timedelta(days=h) if daily else pd.offsets.BDay(h))
        span = {
            "h": h, "end": end.strftime("%Y-%m-%d"), "since": bars.index[begin], "n": len(due),
            "low": float(price[-1] * np.exp(-half)), "high": float(price[-1] * np.exp(half)),
            "held": float(np.mean([abs(x[t + h] - x[t]) <= half_width(size, t, h) * band[t] for t in ranged])) if ranged else None,
            "no_change": float(np.abs(np.expm1(real)).mean()), "hold": float(1000 * price[-1] / price[begin] * (1 - m.FEE) ** 2),
            "oneway": scored(oneway[due], state[due], {t: bool(state[t] > 0) for t in tested}) | {
                "state": int(state[-1]), "move": float(np.expm1(oneway[-1])), "before": float(price[then] * np.exp(oneway[then]))}}
        for k, f in matchers.items():
            cut = {t: p[: m.FIT + h] for t, p in paths[k].items()}
            now, before = today[k][0][: m.FIT + h], f(window(then), h)[0]
            moves = {t: float(p[-1] - p[m.FIT - 1]) for t, p in cut.items()}
            said = sides[k] = np.array([moves[t] for t in due])
            move = float(np.expm1(now[-1] - now[m.FIT - 1]))
            span[k] = scored(said, said, {t: v > 0 for t, v in moves.items()}) | {
                "state": m.state_of(move), "move": move,
                "path": [float(v) for v in np.exp(x[-1] + now[m.FIT:] - now[m.FIT - 1])],
                "before": [float(v) for v in np.exp(x[then] + before[m.FIT:] - before[m.FIT - 1])],
                "stops": m.stop_guide(bars, x, vol, now, cut, h)}
        votes = np.sign(np.array(list(sides.values())))
        same = np.abs(votes.sum(0)) == len(votes)           # days when all three pointed one way
        span["agree"] = {"n": int(same.sum()), "right": float((votes[0] == np.sign(real))[same].mean()) if same.any() else None}
        out[name] = span
    point = lambda z: [z.real, z.imag]
    fit = lambda k: [float(v) for v in np.exp(today[k][0][: m.FIT])]
    return {"days": [{"date": d, "close": float(p)} for d, p in bars["close"].tail(m.FIT).items()],
            "mandelbrot": {"c": point(today["mandelbrot"][1]), "fit": fit("mandelbrot")},
            "julia": {"c": point(fixed.c), "start": point(today["julia"][1]), "fit": fit("julia")}, "spans": out}
