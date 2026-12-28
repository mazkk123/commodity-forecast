"""Stop-loss guide: Dunnigan's operating plan (1997 edition, pages 224-229, 237-242).

Everything is measured in one unit, the "profit factor" (PF): the most to lose on
a trade. As profit grows the stop tightens, and a second, quicker plan takes its
profit at 1 PF. The book sets PF to 30% of the exchange's margin deposit. We have
no margin feed, so PF is PF_DAYS typical daily moves on the day of the signal,
judged by eye from the stops and bars in the book's own grain charts. This is ours.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

PF_DAYS = 4.0
# best profit so far (in PF) -> where the stop goes, relative to the entry (in PF)
STEPS = ((0.5, -0.5), (0.8, -0.2), (1.0, 0.0), (1.2, 0.2))
TRAIL_FROM, TRAIL_KEEP = 2.0, 0.4


def stop_at(best: float) -> float:
    """Stop relative to the entry, in PF, once the best paper profit was `best` PF."""
    if best >= TRAIL_FROM:
        return TRAIL_KEEP * best
    return max([-1.0] + [s for need, s in STEPS if best >= need])


def follow(bars: pd.DataFrame, t: int, side: int, pf: float, end: int) -> dict:
    """Follow a trade opened at the close of day t until its stop or the close of
    day `end` (opposite reversal, or today). Today's stop uses earlier days only."""
    H, L, C = (bars[c].to_numpy(float) for c in ("high", "low", "close"))
    entry, best = C[t], 0.0
    for i in range(t + 1, end + 1):
        stop = entry + side * stop_at(best) * pf
        worst, good = (L[i], H[i]) if side > 0 else (H[i], L[i])
        if side * (worst - stop) <= 0:
            # If the whole day traded beyond the stop, assume the day's close
            out = stop if side * (good - stop) >= 0 else C[i]
            return {"open": False, "day": i, "price": out, "best": best}
        best = max(best, side * (good - entry) / pf)
    return {"open": True, "day": end, "price": C[end], "best": best}


def guide(bars: pd.DataFrame, sig: pd.DataFrame, vol: np.ndarray) -> dict | None:
    """The plan for the latest signal, and how it did on every earlier one."""
    state, C = sig["state"].to_numpy(int), bars["close"].to_numpy(float)
    fired = np.flatnonzero((sig["event"] != "").to_numpy())
    flips = np.flatnonzero((sig["event"] == "reversal").to_numpy())
    if not len(fired):
        return None
    last, past = len(C) - 1, []
    for t in fired:
        later = flips[flips > t]
        end, side, pf = int(later[0]) if len(later) else last, int(state[t]), PF_DAYS * vol[t] * C[t]
        trade = follow(bars, t, side, pf, end)
        if not trade["open"] or end < last:
            past.append((side * (trade["price"] / C[t] - 1), side * (C[end] / C[t] - 1)))
    t, entry = fired[-1], C[fired[-1]]      # loop leaves side, pf and trade at the latest signal
    got = np.array(past) if past else None
    return {"side": side, "date": bars.index[t], "entry": float(entry), "open": trade["open"],
            "first_stop": float(entry - side * pf), "target": float(entry + side * pf),
            "stop": float(entry + side * stop_at(trade["best"]) * pf) if trade["open"] else None,
            "closed": None if trade["open"] else {"date": bars.index[trade["day"]], "price": float(trade["price"]),
                                                  "result": float(side * (trade["price"] / entry - 1))},
            "past": None if got is None else {
                "n": len(got), "won": float((got[:, 0] > 0).mean()), "average": float(got[:, 0].mean()),
                "worst": float(got[:, 0].min()), "average_no_stop": float(got[:, 1].mean()),
                "worst_no_stop": float(got[:, 1].min())}}
