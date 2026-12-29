"""The Mandelbrot iteration z -> z*z + c matched to recent prices, then run on.

Shown for interest and scored openly. In testing it was worse than assuming no
change, so nothing else in the app uses it.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .model import ewma_vol
from .stops import PF_DAYS

FIT, AHEAD = 120, 20        # days matched, days run on
STEP, YEARS, FEE = 5, 5, 0.002
FLAT = 0.01                 # a smaller move than this counts as sideways
SEEDS, KEEP, ROUNDS = 400, 10, 20


def _start(u: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Unit parameters -> (c, first z). c always lies in the set's main body, where
    the path circles a fixed point once every 15 to 120 days."""
    u = np.clip(u, 0, 1)
    turn = (0.90 + 0.0999 * u[:, 0]) * np.exp(2j * np.pi / (15 + 105 * u[:, 1]))
    return turn / 2 - turn**2 / 4, turn / 2 + 0.35 * u[:, 2] * np.exp(2j * np.pi * u[:, 3])


def _basis(u: np.ndarray, n: int) -> np.ndarray:
    c, z = _start(u)
    path = np.empty((len(u), n), complex)
    for i in range(n):
        path[:, i] = z
        z = z * z + c
        z = np.where(np.abs(z) > 2, 2, z)
    days = np.broadcast_to(np.arange(n) / (FIT - 1), path.shape)
    return np.stack([path.real, path.imag, np.ones(path.shape), days], 2)


def _solve(u: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Best size, level and slope for each candidate, and what is left over."""
    b = _basis(u, FIT)
    bt = b.transpose(0, 2, 1)
    w = np.linalg.solve(bt @ b + 1e-6 * np.eye(4), (bt @ y)[:, :, None])
    return (b @ w)[:, :, 0] - y, w


def match(x: np.ndarray) -> tuple[np.ndarray, complex]:
    """x: the last FIT log prices. Returns the curve (FIT + AHEAD log prices) and c."""
    mean, sd = x.mean(), x.std() + 1e-12
    y = (x - mean) / sd
    u = np.random.default_rng(0).random((SEEDS, 4))
    u = u[np.argsort((_solve(u, y)[0] ** 2).sum(1))[:KEEP]]
    left = _solve(u, y)[0]
    err, damp = (left**2).sum(1), np.full(KEEP, 0.01)
    for _ in range(ROUNDS):     # Levenberg-Marquardt on every candidate at once
        near = np.repeat(u[:, None], 4, 1) + np.eye(4) * 1e-5
        j = (_solve(near.reshape(-1, 4), y)[0].reshape(KEEP, 4, FIT) - left[:, None]) / 1e-5
        a = j @ j.transpose(0, 2, 1)
        a = a + (damp[:, None] * (np.einsum("ijj->ij", a) + 1e-9))[:, :, None] * np.eye(4)
        new = np.clip(u - np.linalg.solve(a, j @ left[:, :, None])[:, :, 0], 0, 1)
        left_new = _solve(new, y)[0]
        err_new = (left_new**2).sum(1)
        ok = err_new < err
        u[ok], left[ok], err[ok] = new[ok], left_new[ok], err_new[ok]
        damp = np.where(ok, damp / 3, damp * 4).clip(1e-9, 1e9)
    best = u[[int(err.argmin())]]
    curve = (_basis(best, FIT + AHEAD) @ _solve(best, y)[1])[0, :, 0] * sd + mean
    return curve, complex(_start(best)[0][0])


def follow(price: np.ndarray, up: dict[int, bool], begin: int, first: int) -> float:
    """1,000 that owns the market while the curve points up and is cash otherwise,
    looking again every AHEAD days from `first`. The last holding is sold."""
    money, held = 1000.0, False
    for t in range(begin, len(price) - 1):
        if t >= first and (t - first) % AHEAD == 0 and up[t] != held:
            money, held = money * (1 - FEE), up[t]
        if held:
            money *= price[t + 1] / price[t]
    return money * (1 - FEE) if held else money


def state_of(curve: np.ndarray) -> int:
    move = np.expm1(curve[-1] - curve[FIT - 1])
    return 0 if abs(move) < FLAT else 1 if move > 0 else -1


def stop_paths(x: np.ndarray, curve: np.ndarray, side: int, vol: float) -> tuple[np.ndarray, np.ndarray]:
    """Stops for each of the next AHEAD days, as log prices.
    Fixed: PF_DAYS typical daily moves from the entry, never changed.
    Predicted: the formula's path drawn from today's price, less the gap that held 9 in
    10 of the days it was matched to (at least 2 typical moves). It only ever tightens."""
    fixed = np.full(AHEAD, np.log1p(-side * min(PF_DAYS * vol, 0.9)) + x[-1])
    gap = max(float(np.quantile(np.abs(curve[:FIT] - x[-FIT:]), 0.9)), 2 * vol)
    path = x[-1] + curve[FIT:] - curve[FIT - 1] - side * gap
    return fixed, side * np.maximum.accumulate(side * path)


def trade(high: np.ndarray, low: np.ndarray, close: np.ndarray, entry: float, side: int, stop: np.ndarray | None) -> float:
    """Result of one trade held for AHEAD days unless its stop is hit first."""
    if stop is not None:
        for h, l, c, s in zip(high, low, close, stop):
            worst, good = (l, h) if side > 0 else (h, l)
            if side * (worst - s) <= 0:
                # If the whole day was beyond the stop, assume the day's close
                return side * ((s if side * (good - s) >= 0 else c) / entry - 1)
    return side * (close[-1] / entry - 1)


def stop_guide(bars: pd.DataFrame, x: np.ndarray, vol: np.ndarray, curve: np.ndarray, paths: dict) -> dict:
    """Both stops for today's forecast, and how each did on every past one."""
    high, low, close = (bars[c].to_numpy(float) for c in ("high", "low", "close"))
    past = {"fixed": [], "predicted": [], "none": []}
    for t, p in paths.items():
        side = state_of(p)
        if t + AHEAD > len(x) - 1 or not side:
            continue
        ahead = slice(t + 1, t + 1 + AHEAD)
        fixed, moving = stop_paths(x[: t + 1], p, side, vol[t])
        for name, s in (("fixed", np.exp(fixed)), ("predicted", np.exp(moving)), ("none", None)):
            past[name].append(trade(high[ahead], low[ahead], close[ahead], close[t], side, s))
    side = state_of(curve)
    fixed, moving = stop_paths(x, curve, side or 1, vol[-1])
    return {"side": side, "entry": float(close[-1]), "fixed": float(np.exp(fixed[0])) if side else None,
            "predicted": [{"day": d, "price": float(np.exp(moving[d - 1]))} for d in (1, 5, 10, AHEAD)] if side else [],
            "past": {"n": len(past["none"])} | {k: {"won": float(np.mean(np.array(v) > 0)), "average": float(np.mean(v)),
                                                    "worst": float(np.min(v))} for k, v in past.items() if v}}


def report(bars: pd.DataFrame) -> dict | None:
    """Today's match, and how the same method did over the last five years."""
    x = np.log(bars["close"].to_numpy(float))
    last = len(x) - 1
    since = (pd.Timestamp(bars.index[-1]) - pd.DateOffset(years=YEARS)).strftime("%Y-%m-%d")
    begin = max(FIT - 1, int((bars.index < since).sum()))
    if last - begin < 10 * AHEAD:
        return None
    curve, c = match(x[-FIT:])
    paths = {t: match(x[t - FIT + 1: t + 1])[0] for t in range(begin, last, STEP)}
    up = {t: bool(p[-1] > p[FIT - 1]) for t, p in paths.items()}
    due = [t for t in paths if t + AHEAD <= last]
    said = np.array([np.expm1(paths[t][-1] - x[t]) for t in due])
    real = np.array([np.expm1(x[t + AHEAD] - x[t]) for t in due])
    price = np.exp(x)
    move = float(np.expm1(curve[-1] - curve[FIT - 1]))      # the curve's own direction, as tested
    return {"move": move, "state": state_of(curve), "stops": stop_guide(bars, x, ewma_vol(x), curve, paths), "c": [c.real, c.imag], "ahead": AHEAD,
            "days": [{"date": d, "close": float(p)} for d, p in bars["close"].tail(FIT).items()],
            "curve": [float(v) for v in np.exp(curve)],
            "past": {"since": bars.index[begin], "n": len(due),
                     "right": float(np.mean([up[t] == (r > 0) for t, r in zip(due, real)])),
                     "miss": float(np.abs(said - real).mean()), "miss_no_change": float(np.abs(real).mean()),
                     "runs": [follow(price, up, begin, begin + k) for k in range(0, AHEAD, STEP)],
                     "hold": float(1000 * price[-1] / price[begin] * (1 - FEE) ** 2)}}
