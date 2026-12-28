"""One-Way Formula, after William Dunnigan (1957), turned into a number.

Rules follow the book (1997 Pitman edition; page numbers in brackets), put in our
own words. [D] marks a choice of ours where the book is silent.

Bars [207]: an up bar has a higher high and a higher low than the bar before, a
    down bar a lower high and a lower low. Closes are ignored here.
Swings [208-210]: a down bar, judged against the bar before or the swing's high
    bar, ends an upswing and makes that high bar a top. Mirrored for bottoms.
    Bars inside an earlier long bar never start a swing. If prices pass a top and
    then make another down bar with no up bar between, the later high is the top.
    Among equal highs or lows, the bar with the longest range counts [210, 221].
Preliminary buy [218-220], sought while the main trend is down:
    ASC  a bottom lying wholly above the main-trend low, or above any later
         bottom with a longer range than that low
    P2T  the high bar of a completed upswing closes above the two tops before it
    It is cancelled if a later bottom lies wholly below the preliminary bottom.
Reversal buy [220-221]: after a preliminary buy, wait for a downswing; the first up
    bar after it turns the main trend up, unless it closes below the bar before.
Repeat buy [222-223], while the main trend is up, only above the last buying price:
    ASC  bottom wholly above the last bottom   \\ on the first up bar, unless it
    TOB  bottom touching either of the last two / closes below the bar before
    BR   the lowest bar of a downswing closes above the bar before: at once
    One signal per swing: inferred from the book's charts, not stated in its text.
Sells mirror buys: DES, P2B, TOT, TR. Commodities use daily bars [235].

[D] The main trend is unknown (0) until the first reversal signal.
[D] The operating plan [224-229, 237-242] (stops, splitting capital in four) says
    how much to risk, not where price goes, so it is not part of the forecast.

The forecast below is our translation; the book itself gives signals, not prices:

    D(t) = +1 while the main trend is up, -1 while it is down
    ln P(t+h) = ln P(t) + beta_h * D(t) * vol(t) * sqrt(h)

beta_h >= 0 is estimated only from outcomes already known at t.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

SELL_NAMES = {"ASC": "DES", "P2T": "P2B", "TOB": "TOT", "BR": "TR"}


def signals(bars: pd.DataFrame, trend: int = 0) -> pd.DataFrame:
    """Run the rules bar by bar. Row i uses only bars up to i.

    Columns: state (D, the main trend), event (reversal|repeat|""), setup (the
    pattern behind it), swing, level (price of the last signal), age (bars since
    it), prelim (+1 preliminary buy pending, -1 sell).
    """
    H, L, C = (bars[c].to_numpy(float) for c in ("high", "low", "close"))
    n = len(C)
    rng = H - L
    # +price for buys and -price for sells, so there is one set of rules.
    # Below, "low", "bottom" and "above" are as seen from side s.
    sides = {1: (H, L, C), -1: (-L, -H, -C)}
    swing, since, price, age = 0, 0, np.nan, 0
    box = cur = 0                    # last bar not inside another; extreme bar of the swing
    bottoms = {1: [], -1: []}        # completed bottoms (for -1: tops), as bar numbers
    prelim = {1: None, -1: None}     # preliminary (bottom or top, pattern) awaiting confirmation
    undo = None                      # prelim before the last turn, if that turn gave no signal
    done = False                     # this swing's extreme has already given a signal
    out = []

    def best(v, bars_):              # highest v, longest range among equals
        return max(bars_, key=lambda j: (v[j], rng[j]))

    def moved(s, i, ref):            # bar i is an up bar as seen from s
        h, l, _ = sides[s]
        return any(h[i] > h[j] and l[i] > l[j] for j in (i - 1, ref))

    for i in range(n):
        event = setup = ""
        inside = i > 0 and H[i] <= H[box] and L[i] >= L[box]
        if not inside:
            box = i
        turn = 0
        if i and not inside and not swing:
            turn = next((s for s in sides if moved(s, i, i - 1)), 0)
        elif i and not inside:
            if moved(-swing, i, cur):
                turn = -swing
            elif bottoms[swing]:
                l, b = sides[swing][1], bottoms[swing][-1]
                j = min(range(b + 1, i), key=lambda k: (l[k], -rng[k]), default=b)
                if l[j] < l[b] and moved(swing, i, j):   # b was only tentative: j is the extreme
                    turn, cur = swing, j
                    bottoms[swing].pop()
                    if undo:
                        prelim = undo

        if turn and not swing:
            swing, cur = turn, i
        elif turn:
            s = turn
            h, l, c = sides[s]
            b, old = cur, bottoms[s][-2:]        # the bottom just completed, and earlier ones
            swing, cur = s, best(h, range(b + 1, i + 1))
            bottoms[s].append(b)
            undo = dict(prelim)
            firm = c[i] >= c[i - 1]
            if trend != s:
                if prelim[s] is not None and h[b] < l[prelim[s][0]]:
                    prelim[s] = None             # nullified
                if prelim[s] is not None and firm:
                    event, setup = "reversal", prelim[s][1]
                elif prelim[s] is None:
                    seen = [j for j in bottoms[s][:-1] if j >= since]
                    if seen:
                        lowest = min(seen, key=lambda j: (l[j], -rng[j]))
                        ref = max((j for j in seen if j >= lowest), key=lambda j: rng[j])
                        if l[b] > h[ref]:
                            prelim[s] = (b, "ASC")
            elif old and firm and not done and c[i] > s * price:
                if l[b] > h[old[-1]]:
                    event, setup = "repeat", "ASC"
                elif any(l[b] <= h[j] and h[b] >= l[j] for j in old):
                    event, setup = "repeat", "TOB"
            # The swing just completed may be a P2B (P2T) for the other side.
            if (not event or event == "repeat") and trend != -s and prelim[-s] is None \
                    and len(old) == 2 and bottoms[-s] and all(c[b] < l[j] for j in old):
                prelim[-s] = (bottoms[-s][-1], "P2T")
            if event:
                undo = None
            done = False
        elif swing:
            cur = best(sides[swing][0], (cur, i))

        if trend and not event and swing == -trend and cur == i and not done:
            c = sides[trend][2]
            if c[i] > c[i - 1] and c[i] > trend * price:
                event, setup, done = "repeat", "BR", True
        if event:
            price, age = C[i], 0
            if event == "reversal":
                trend, since, prelim = turn, i, {1: None, -1: None}
            if trend < 0:
                setup = SELL_NAMES[setup]
        pending = sum(s for s in sides if prelim[s] is not None)
        out.append((trend, event, setup, swing, price, age, pending))
        age += 1
    return pd.DataFrame(out, index=bars.index,
                        columns=["state", "event", "setup", "swing", "level", "age", "prelim"])


def daily_signals(bars: pd.DataFrame, block: int = 5) -> pd.DataFrame:
    """Signals per day. Close-only feeds have no highs/lows, so five closes are
    grouped into one bar and its signal is used only once that bar is complete."""
    if (bars["high"] > bars["low"]).mean() > 0.5:
        return signals(bars)
    n = len(bars) // block * block
    c = bars["close"].to_numpy(float)[:n].reshape(-1, block)
    s = signals(pd.DataFrame({"high": c.max(1), "low": c.min(1), "close": c[:, -1]}))
    s.index = np.arange(block - 1, n, block)
    fired = s.index[s["event"] != ""]
    s = s.reindex(np.arange(len(bars)))
    s[["event", "setup"]] = s[["event", "setup"]].fillna("")
    s[["state", "swing", "level", "age", "prelim"]] = s[["state", "swing", "level", "age", "prelim"]].ffill()
    s[["state", "swing", "age", "prelim"]] = s[["state", "swing", "age", "prelim"]].fillna(0)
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
