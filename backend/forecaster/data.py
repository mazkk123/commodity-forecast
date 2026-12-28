"""Price sources. Each returns completed daily bars plus an optional live quote."""
from __future__ import annotations

import io
import time
from dataclasses import dataclass

import httpx
import numpy as np
import pandas as pd

HEADERS = {"User-Agent": "Mozilla/5.0"}
COLUMNS = ["high", "low", "close"]


@dataclass(frozen=True)
class Instrument:
    id: str
    name: str
    unit: str
    source: str   # "yahoo" or "csv"
    ref: str      # ticker or URL
    note: str
    monthly_roll: bool = False  # feed switches to the next contract each month


_EIA = "https://raw.githubusercontent.com/datasets/oil-prices/main/data/{}-daily.csv"
INSTRUMENTS = {i.id: i for i in [
    Instrument("iron-ore", "Iron ore 62% Fe", "USD/t", "yahoo", "TIO=F", "CME futures, CFR China", monthly_roll=True),
    Instrument("copper", "Copper", "USD/lb", "yahoo", "HG=F", "COMEX futures"),
    Instrument("gold", "Gold", "USD/oz", "yahoo", "GC=F", "COMEX futures"),
    Instrument("silver", "Silver", "USD/oz", "yahoo", "SI=F", "COMEX futures"),
    Instrument("bitcoin", "Bitcoin", "USD", "yahoo", "BTC-USD", "Spot price, trades every day (UTC close)"),
    Instrument("ethereum", "Ethereum", "USD", "yahoo", "ETH-USD", "Spot price, trades every day (UTC close)"),
    Instrument("brent", "Brent crude", "USD/bbl", "csv", _EIA.format("brent"), "EIA spot, daily close"),
    Instrument("wti", "WTI crude", "USD/bbl", "csv", _EIA.format("wti"), "EIA spot, daily close"),
]}


def parse_yahoo(payload: dict) -> tuple[pd.DataFrame, dict | None]:
    res = payload["chart"]["result"][0]
    meta, q = res["meta"], res["indicators"]["quote"][0]
    zone = meta.get("exchangeTimezoneName", "UTC")
    stamps = pd.to_datetime(res["timestamp"], unit="s", utc=True).tz_convert(zone)
    bars = pd.DataFrame({c: q[c] for c in COLUMNS}, dtype=float)
    bars.index = stamps.strftime("%Y-%m-%d")
    # today's bar is still moving: never train on it
    bars = bars[bars.index < pd.Timestamp.now(tz=zone).strftime("%Y-%m-%d")]
    live = None
    bars = clean(bars)
    quoted = meta.get("regularMarketTime")
    # Yahoo's iron ore quote froze in 2021: accept only quotes newer than the last bar
    if meta.get("regularMarketPrice") and quoted and len(bars) and \
            pd.Timestamp(quoted, unit="s", tz=zone).strftime("%Y-%m-%d") > bars.index[-1]:
        live = {"price": float(meta["regularMarketPrice"]), "time": quoted}
    return bars, live


def parse_csv(text: str) -> pd.DataFrame:
    d = pd.read_csv(io.StringIO(text))
    d.columns = [c.strip().lower() for c in d.columns]
    d = d.rename(columns={"price": "close"})
    for c in ("high", "low"):
        if c not in d:
            d[c] = d["close"]
    return clean(d.set_index(d["date"].astype(str))[COLUMNS].astype(float))


def clean(bars: pd.DataFrame) -> pd.DataFrame:
    """Sorted, unique, finite and positive (the model works on log prices, so
    e.g. WTI's negative close on 2020-04-20 has to be left out)."""
    bars = bars[np.isfinite(bars).all(axis=1) & (bars > 0).all(axis=1)]
    bars = bars[~bars.index.duplicated(keep="last")].sort_index()
    return bars.assign(high=bars.max(axis=1), low=bars.min(axis=1))


def remove_rolls(bars: pd.DataFrame) -> pd.DataFrame:
    """Undo the jump on the first trading day of each month, when the feed swaps
    contracts. Nobody can earn that jump, but a model will happily "predict" it.
    Older prices are rescaled so returns stay right and the latest price is unchanged."""
    c = bars["close"].to_numpy(float)
    month = bars.index.str[:7].to_numpy()
    jump = np.ones(len(c))
    new = np.flatnonzero(month[1:] != month[:-1]) + 1
    jump[new] = c[new] / c[new - 1]
    after = np.append(np.cumprod(jump[::-1])[::-1][1:], 1.0)  # rolls later than each day
    return bars.mul(after, axis=0)


def fetch(inst: Instrument) -> tuple[pd.DataFrame, dict | None]:
    with httpx.Client(timeout=30, headers=HEADERS, follow_redirects=True) as c:
        if inst.source == "csv":
            r = c.get(inst.ref)
            r.raise_for_status()
            return parse_csv(r.text), None
        # explicit period1/period2: range=max silently returns monthly bars
        r = c.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{inst.ref}",
                  params={"period1": 0, "period2": int(time.time()), "interval": "1d"})
        r.raise_for_status()
        return parse_yahoo(r.json())
