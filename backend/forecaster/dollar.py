"""Dollar signal for coins: a weaker US dollar over three months says up, a stronger one down.

A lead found by trying about 40 signals on old prices (see PLAN.md), so its past
results flatter it. Every call is saved on the day it is made and scored once its 63 days
are over. That live record is the fair test. Shown only: it never touches Buy/Sell/Wait.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .outlook import luck
from .store import Store

LOOK, AHEAD, STEP = 91, 63, 7     # calendar days; coins trade on all of them
LEAST = 20                        # finished past tests needed before a hit rate is shown
TICKER = "DX-Y.NYB"


def moves(days: pd.Index, dollar: pd.Series) -> np.ndarray:
    """The dollar's change over LOOK days, using only closes from before each day."""
    dates = pd.to_datetime(dollar.index).to_numpy()
    close = dollar.to_numpy(float)
    day = pd.to_datetime(days)

    def at(back: int) -> np.ndarray:
        i = dates.searchsorted((day - pd.Timedelta(days=back)).to_numpy(), side="right") - 1
        return np.where(i >= 0, close[np.maximum(i, 0)], np.nan)
    return at(1) / at(1 + LOOK) - 1


def score(store: Store, id: str, bars: pd.DataFrame) -> dict:
    """How the calls saved so far turned out."""
    close, made = bars["close"], store.dollar_calls(id)
    done = []
    for origin, side, price in made:
        due = (pd.Timestamp(origin) + pd.Timedelta(days=AHEAD)).strftime("%Y-%m-%d")
        i = close.index.searchsorted(due)     # the next day there is, if that one is missing
        if i < len(close):
            done.append(np.sign(close.iloc[i] - price) == side)
    first = made[0][0] if made else None
    return {"since": first, "made": len(made), "n": len(done), "right": float(np.mean(done)) if done else None,
            "first_due": (pd.Timestamp(first) + pd.Timedelta(days=AHEAD)).strftime("%Y-%m-%d") if first else None}


def report(store: Store, id: str, bars: pd.DataFrame, dollar: pd.Series) -> dict | None:
    change = moves(bars.index, dollar)
    if not np.isfinite(change[-1]):
        return None
    side = -np.sign(np.nan_to_num(change))
    origin, price = bars.index[-1], float(bars["close"].iloc[-1])
    if side[-1]:
        store.add_dollar_call(id, origin, int(side[-1]), price)
    x = np.log(bars["close"].to_numpy(float))
    t = np.arange((len(x) - 1 - AHEAD) % STEP, len(x) - AHEAD, STEP) if len(x) > AHEAD else np.array([], int)
    t = t[side[t] != 0]
    real = x[t + AHEAD] - x[t]
    past = {"n": len(t), "since": bars.index[t[0]], "right": float((side[t] == np.sign(real)).mean()),
            "always_up": float((real > 0).mean()), "luck": luck(side[t], real, AHEAD // STEP)} if len(t) >= LEAST else None
    return {"state": int(side[-1]), "change": float(change[-1]), "origin": origin,
            "end": (pd.Timestamp(origin) + pd.Timedelta(days=AHEAD)).strftime("%Y-%m-%d"),
            "past": past, "live": score(store, id, bars)}
