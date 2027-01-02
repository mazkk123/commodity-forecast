"""Three formulas side by side: where each says the price goes over the next 30 days
and 2 months, and how each did on the same past days, against "no change".

Each strategy can be retrained every day, or only at the start of each week, month or
quarter. In between, a formula's path simply runs on, and the One-Way Formula keeps its
size of move; its trend follows the book's rules on every new price either way.

Shown, never used: the Buy/Sell/Wait verdict comes from the tested model alone.
"""
from __future__ import annotations

from collections.abc import Callable
from functools import lru_cache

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

EVERY = {"day": None, "week": "W-SUN", "month": "M", "quarter": "Q"}    # when to retrain: on the first bar of each


def trained_on(index: pd.Index, every: str) -> np.ndarray:
    """For each bar, the bar on which the strategies were last retrained."""
    if EVERY[every] is None:
        return np.arange(len(index))
    period = pd.DatetimeIndex(index).to_period(EVERY[every])
    first = np.r_[True, period[1:] != period[:-1]]
    return np.maximum.accumulate(np.where(first, np.arange(len(index)), 0))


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
    how much livelier the next h days will be than the last month; it sets the range only.
    The top level is daily retraining; `every` holds what differs for the other choices."""
    x = np.log(bars["close"].to_numpy(float))
    price, last, vol = np.exp(x), len(x) - 1, ewma_vol(x)
    spans = dict(DAILY if daily else WEEKDAYS)
    step, longest = spans.pop("step"), spans["two"]
    since = (pd.Timestamp(bars.index[-1]) - pd.DateOffset(years=YEARS)).strftime("%Y-%m-%d")
    begin = max(m.FIT - 1, int((bars.index < since).sum()))
    if last - begin < 5 * longest:
        return None
    reach = longest + (93 if daily else 67)                 # a path must last a whole quarter more
    tested = list(range(begin, last, step))
    anchors = {k: np.maximum(trained_on(bars.index, k), m.FIT - 1) for k in EVERY}
    window = lambda a: x[a - m.FIT + 1: a + 1]
    chosen: dict[int, julia.Julia] = {}

    def spin(a: int) -> tuple[np.ndarray, complex]:
        chosen[a] = julia.choose(x, a, reach)
        return chosen[a].match(window(a), reach)
    matchers = {"mandelbrot": lambda a: m.match(window(a), reach), "julia": spin}
    fits = {k: lru_cache(maxsize=None)(f) for k, f in matchers.items()}

    def path(k: str, every: str, t: int) -> np.ndarray:
        """The last FIT days up to t, then `longest` more, as first drawn on the last retraining day."""
        a = int(anchors[every][t])
        return fits[k](a)[0][t - a: t - a + m.FIT + longest]
    paths = {e: {k: {t: path(k, e, t) for t in tested} for k in matchers} for e in EVERY}
    now = {e: {k: path(k, e, last) for k in matchers} for e in EVERY}
    out, others = {}, {e: {} for e in EVERY if e != "day"}
    for name, h in spans.items():
        scale = vol * np.sqrt(h)
        y = np.full(len(x), np.nan)
        y[:-h] = np.clip((x[h:] - x[:-h]) / scale[:-h], -8, 8)
        pays = beta(state, y, h)                            # known on the day
        due = np.array([t for t in tested if t + h <= last])
        real = x[due + h] - x[due]
        band = scale if livelier is None else scale * livelier(h)
        size = np.abs(x[h:] - x[:-h]) / band[:-h]
        half = half_width(size, last, h) * band[-1]
        ranged = [t for t in due if t - h - 60 >= LEAST]
        then = last - h                                     # what each said one span ago
        up_down = lambda v: "".join("-0+"[int(s) + 1] for s in np.sign(v))

        def scored(said: np.ndarray, side: np.ndarray, up: dict) -> dict:
            return record(said, side, real) | {
                "votes": up_down(side), "luck": luck(side, real, -(-h // step)),
                "runs": [m.follow(price, up, begin, begin + k, h) for k in range(0, h, step)],
                "recent": [{"date": bars.index[t + h], "forecast": float(price[t] * np.exp(f)), "actual": float(price[t + h]),
                            "right": bool(np.sign(s) == np.sign(r)) if s else None}
                           for t, f, s, r in list(zip(due, said, side, real))[-RECENT:][::-1]]}

        def strategies(every: str) -> dict:
            oneway = pays[anchors[every]] * state * scale       # expected log move
            got = {"oneway": scored(oneway[due], state[due], {t: bool(state[t] > 0) for t in tested}) | {
                "state": int(state[-1]), "move": float(np.expm1(oneway[-1])), "before": float(price[then] * np.exp(oneway[then]))}}
            for k in matchers:
                cut = {t: p[: m.FIT + h] for t, p in paths[every][k].items()}
                today, before = now[every][k][: m.FIT + h], path(k, every, then)[: m.FIT + h]
                moves = {t: float(p[-1] - p[m.FIT - 1]) for t, p in cut.items()}
                said = np.array([moves[t] for t in due])
                move = float(np.expm1(today[-1] - today[m.FIT - 1]))
                got[k] = scored(said, said, {t: v > 0 for t, v in moves.items()}) | {
                    "state": m.state_of(move), "move": move,
                    "path": [float(v) for v in np.exp(x[-1] + today[m.FIT:] - today[m.FIT - 1])],
                    "before": [float(v) for v in np.exp(x[then] + before[m.FIT:] - before[m.FIT - 1])],
                    "stops": m.stop_guide(bars, x, vol, today, cut, h)}
            return got

        end = pd.Timestamp(bars.index[-1]) + (pd.Timedelta(days=h) if daily else pd.offsets.BDay(h))
        out[name] = {
            "h": h, "end": end.strftime("%Y-%m-%d"), "since": bars.index[begin], "n": len(due),
            "low": float(price[-1] * np.exp(-half)), "high": float(price[-1] * np.exp(half)),
            "held": float(np.mean([abs(x[t + h] - x[t]) <= half_width(size, t, h) * band[t] for t in ranged])) if ranged else None,
            "no_change": float(np.abs(np.expm1(real)).mean()), "hold": float(1000 * price[-1] / price[begin] * (1 - m.FEE) ** 2),
            "real": up_down(real)} | strategies("day")
        for e in others:
            others[e][name] = strategies(e)
    point = lambda z: [z.real, z.imag]

    def formulas(every: str) -> dict:
        a = int(anchors[every][last])
        fit = lambda k: [float(v) for v in np.exp(now[every][k][: m.FIT])]
        following = None if EVERY[every] is None else (
            pd.Timestamp(bars.index[-1]).to_period(EVERY[every]) + 1).start_time.strftime("%Y-%m-%d")
        return {"trained": bars.index[a], "next": following,
                "mandelbrot": {"c": point(fits["mandelbrot"](a)[1]), "fit": fit("mandelbrot")},
                "julia": {"c": point(chosen[a].c), "start": point(fits["julia"](a)[1]), "fit": fit("julia")}}
    return {"days": [{"date": d, "close": float(p)} for d, p in bars["close"].tail(m.FIT).items()]} | formulas("day") | {
        "spans": out, "every": {e: formulas(e) | {"spans": s} for e, s in others.items()}}
