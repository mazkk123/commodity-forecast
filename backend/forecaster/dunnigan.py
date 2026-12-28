"""One-Way Formula, after William Dunnigan (1957), turned into a number.

PROVENANCE. The book's text was not available when this was written.
  [S] = rule stated in secondary sources (forum/indicator summaries, Ostgaard)
  [D] = our derivation/choice. CHECK THESE AGAINST THE BOOK, then edit Rules.

[S] up bar: higher high and higher low; down bar: lower high and lower low
[S] inside / outside bars; direction is judged against the most recent bar that
    was not inside or outside
[S] upswing = one or more up bars, its highest price is a top; downswing = one
    or more down bars, its lowest price is a bottom
[S] thrust: an up bar closing above the prior bar's high (mirror for down)
[S] the One-Way Formula descends from the thrust method but whipsaws less
[D] hence a thrust counts only if a *setup* preceded it within `memory` bars:
      test      retest of the previous bottom without a clear break
      reversal  new swing low, but a close above the previous close
      narrow    range at most `narrow` x the swing's largest range
      inside    an inside bar
[D] first signal in a direction = reversal signal; later ones = repeat signals
[D] nullification: a close beyond the swing extreme behind the signal -> neutral

Formula (sell side is the mirror image):

    D(t) = +1 after setup + up-thrust, -1 after setup + down-thrust, 0 if nullified
    ln P(t+h) = ln P(t) + beta_h * D(t) * vol(t) * sqrt(h)

beta_h >= 0 is estimated only from outcomes already known at t.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class Rules:
    memory: int = 3          # bars a setup stays valid
    narrow: float = 0.5      # narrow-range fraction
    test_tol: float = 0.5    # how near a retest must come, in average ranges
    range_window: int = 14   # bars in the average range


def signals(bars: pd.DataFrame, rules: Rules = Rules()) -> pd.DataFrame:
    """Run the rules bar by bar. Row i uses only bars up to i.

    Columns: state (D), event (reversal|repeat|nullified|""), setup, swing,
    level (nullification price), age, strength.
    """
    H, L, C = (bars[c].to_numpy(float) for c in ("high", "low", "close"))
    n = len(C)
    rng = H - L
    avg = pd.Series(rng).rolling(rules.range_window, min_periods=1).mean().to_numpy()
    # Work on +price for buys and -price for sells so there is one set of rules.
    sides = {1: (H, L, C), -1: (-L, -H, -C)}
    state, swing, ref, level, age = 0, 0, 0, np.nan, 0
    # adverse extreme of the current counter-swing, seeded from the first bar
    ext = {s: sides[s][1][0] if n else np.nan for s in sides}
    prior = {1: np.nan, -1: np.nan}       # previous completed bottom (or mirrored top)
    widest = {1: 0.0, -1: 0.0}
    setup = {1: None, -1: None}           # (name, bar index, extreme)
    out = []
    for i in range(n):
        event = used = ""
        strength = 0.0
        if i:
            inside = H[i] <= H[i - 1] and L[i] >= L[i - 1]
            outside = H[i] > H[i - 1] and L[i] < L[i - 1]
            bar = 0
            if not inside and not outside:
                bar = int(H[i] > H[ref] and L[i] > L[ref]) - int(H[i] < H[ref] and L[i] < L[ref])
                if bar:
                    ref = i
            for s, (h, l, c) in sides.items():
                if swing != s:   # counter-swing: track it and look for setups
                    found = ""
                    if swing == 0:
                        pass  # no swing established yet, so nothing to set up
                    elif inside:
                        found = "inside"
                    elif l[i] < ext[s] and c[i] > c[i - 1]:
                        found = "reversal"
                    elif abs(l[i] - prior[s]) <= rules.test_tol * avg[i]:
                        found = "test"
                    elif widest[s] > 0 and rng[i] <= rules.narrow * widest[s]:
                        found = "narrow"
                    ext[s] = min(ext[s], l[i])
                    widest[s] = max(widest[s], rng[i])
                    if found:
                        setup[s] = (found, i, ext[s])
                p = setup[s]
                if p and (i - p[1] > rules.memory or c[i] < p[2]):
                    setup[s] = p = None
                thrust = h[i] > h[i - 1] and l[i] > l[i - 1] and c[i] > h[i - 1]
                if p and thrust and p[1] < i:
                    event, used = ("repeat" if state == s else "reversal"), p[0]
                    strength = s * (c[i] - h[i - 1]) / max(avg[i], 1e-12)
                    state, level, age = s, s * p[2], 0
                    setup[s] = None
            if state and not event and state * C[i] < state * level:
                state, event, level = 0, "nullified", np.nan
            if bar and bar != swing:       # a swing just ended
                # an upswing starting completes a bottom, and vice versa
                prior[bar] = ext[bar]
                l_new = sides[-bar][1]
                ext[-bar], widest[-bar] = l_new[i], rng[i]
                swing = bar
        out.append((state, event, used, swing, level, age, strength))
        age += 1
    return pd.DataFrame(out, index=bars.index,
                        columns=["state", "event", "setup", "swing", "level", "age", "strength"])


def daily_signals(bars: pd.DataFrame, rules: Rules = Rules(), block: int = 5) -> pd.DataFrame:
    """Signals per day. Close-only feeds have no highs/lows, so five closes are
    grouped into one bar and its signal is used only once that bar is complete."""
    if (bars["high"] > bars["low"]).mean() > 0.5:
        return signals(bars, rules)
    n = len(bars) // block * block
    c = bars["close"].to_numpy(float)[:n].reshape(-1, block)
    s = signals(pd.DataFrame({"high": c.max(1), "low": c.min(1), "close": c[:, -1]}), rules)
    s.index = np.arange(block - 1, n, block)
    fired = s.index[s["event"] != ""]
    s = s.reindex(np.arange(len(bars)))
    s[["event", "setup"]] = s[["event", "setup"]].fillna("")
    s["strength"] = s["strength"].fillna(0.0)
    s[["state", "swing", "level", "age"]] = s[["state", "swing", "level", "age"]].ffill()
    s[["state", "swing", "age"]] = s[["state", "swing", "age"]].fillna(0)
    s["age"] = s["age"] * block + (np.arange(len(bars)) + 1) % block
    s.index = bars.index
    return s


def beta(state: np.ndarray, y: np.ndarray, h: int, window: int = 2500) -> np.ndarray:
    """Causal payoff of the signal: regression of y = scaled h-day return on D."""
    known = np.isfinite(y)
    num = np.cumsum(np.where(known, state * np.nan_to_num(y), 0.0))
    den = np.cumsum(np.where(known, state * state, 0.0)).astype(float)

    def roll(c):
        out = c.copy()
        out[window:] -= c[:-window]
        return np.concatenate([np.zeros(h), out[:-h]])  # outcome known h days later

    return np.maximum(roll(num) / (roll(den) + 100.0), 0.0)  # +100 = ridge shrinkage
