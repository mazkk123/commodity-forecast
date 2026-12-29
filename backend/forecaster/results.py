"""Company results days. A share moves about four times as much on them, and they are the
one kind of news whose date can be guessed ahead: about a year after last year's.

Times come from the SEC's public filing lists (form 8-K, item 2.02). results.json holds a
saved copy, so a refused download only means that the newest date is missing.
"""
from __future__ import annotations

import json
import logging
import time
from pathlib import Path

import httpx
import numpy as np
import pandas as pd

from .store import Store

FILERS = {"microsoft": 789019, "amazon": 1018724, "apple": 320193, "nvidia": 1045810, "oracle": 1341439, "meta": 1326801,
          "moderna": 1682852, "jpmorgan": 19617, "google": 1652044, "take-two": 946581, "roblox": 1315098,
           # Left out: Exxon, whose results stopped appearing in its list in May 2026, and foreign companies, which file no 8-K
           "tesla": 1318605, "netflix": 1065280, "amd": 2488, "intel": 50863, "broadcom": 1730168, "adobe": 796343, "salesforce": 1108524,
           "palantir": 1321655, "berkshire": 1067983, "visa": 1403161, "mastercard": 1141391, "bank-of-america": 70858, "goldman-sachs": 886982, "walmart": 104169,
           "costco": 909832, "coca-cola": 21344, "mcdonalds": 63908, "nike": 320187, "disney": 1744489, "johnson-johnson": 200406, "eli-lilly": 59478,
           "pfizer": 78003, "unitedhealth": 731766, "chevron": 93410, "boeing": 12927}
SAVED = Path(__file__).with_name("results.json")
# How much wider the range must be when results are due inside it, by market days ahead.
# Measured on prices up to 2016 only, then checked on 2017-2026 (see PLAN.md).
WIDER = {1: 2.0, 5: 1.9, 20: 1.35, 21: 1.35, 42: 1.2}
YEAR = pd.Timedelta(days=364)    # 52 weeks keeps the day of the week
GAP = 45                        # days between separate sets of results, at least
LATE = 21                    # days past the guess after which it is given up


def fetch(id: str) -> list[str]:
    """When each set of results came out (UTC), newest filings only."""
    r = httpx.get(f"https://data.sec.gov/submissions/CIK{FILERS[id]:010d}.json",
                  headers={"User-Agent": "Mozilla/5.0"}, timeout=30, follow_redirects=True)
    r.raise_for_status()
    f = r.json()["filings"]["recent"]
    return [at[:19] for at, form, items in zip(f["acceptanceDateTime"], f["form"], f["items"]) if form == "8-K" and "2.02" in items]


def days(times: list[str]) -> list[str]:
    """The first day the market could react to each: the next one if they came out after the open.
    Some companies file sales or a warning first: of filings within 45 days, the last is the results."""
    groups: list[list[pd.Timestamp]] = []
    for at in sorted(set(times)):
        t = pd.Timestamp(at, tz="UTC").tz_convert("America/New_York")
        t = (t + pd.Timedelta(days=int(t.hour * 60 + t.minute >= 570))).tz_localize(None).normalize()
        if groups and (t - groups[-1][0]).days <= GAP:
            groups[-1].append(t)
        else:
            groups.append([t])
    out = [g[-1] for g in groups]
    # The newest may be only the early filing, if last year's results came later in the season
    if out and any(10 < (t + YEAR - out[-1]).days <= GAP for t in out[:-1]):
        out.pop()
    return [t.strftime("%Y-%m-%d") for t in out]


def known(store: Store, id: str, get=fetch) -> list[str]:
    if id not in FILERS:
        return []
    times = json.loads(SAVED.read_text()).get(id, []) + store.results(id)
    try:
        new = get(id)
        store.add_results(id, new)
        times += new
        time.sleep(0.2)
    except Exception:
        logging.getLogger("forecaster").exception("results dates failed: %s", id)
    return days(times)


def expected(dates: pd.Index, past: list[str]) -> np.ndarray:
    """Days until the next results as they looked on each date, from earlier results only; inf if no guess."""
    out, when = np.full(len(dates), np.inf), pd.to_datetime(dates)
    done = pd.to_datetime(pd.Index(past))
    for i, n in enumerate(done.searchsorted(when, side="right")):
        if n:
            due = done[max(n - 8, 0):n] + YEAR
            left = (due[due > done[n - 1] + pd.Timedelta(days=GAP)] - when[i]).days
            left = left[left > -LATE]
            if len(left):
                out[i] = max(left[0], 1)
    return out


class Aware:
    """The range model, made wider when results are due within the days ahead."""

    def __init__(self, ranges, past: list[str]):
        self.ranges, self.past = ranges, past

    def factor(self, bars: pd.DataFrame, r: np.ndarray, h: int) -> np.ndarray:
        due = expected(bars.index, self.past) <= np.ceil(h * 7 / 5)
        return self.ranges.factor(bars, r, h) * np.where(due, WIDER[h], 1.0)


def report(bars: pd.DataFrame, past: list[str]) -> dict | None:
    if not past:
        return None
    left = float(expected(bars.index[-1:], past)[0])
    day = pd.Timestamp(bars.index[-1]) + pd.Timedelta(days=left) if np.isfinite(left) else None
    c, i = bars["close"], bars.index.searchsorted(past)
    moves = [abs(c.iloc[k] / c.iloc[k - 1] - 1) for k in i if 0 < k < len(c)][-20:]
    return {"last": past[-1], "next": day.strftime("%Y-%m-%d") if day is not None else None, "n": len(moves),
            "usual": float(np.median(moves)) if moves else None, "biggest": float(max(moves)) if moves else None}
