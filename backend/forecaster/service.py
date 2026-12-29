"""Daily cycle: fetch -> store revisions -> retrain -> forecast -> score."""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

from . import chaos, data, dollar, outlook, results, stops
from .backtest import walk_forward
from .model import HORIZONS, MIN_ROWS, YOUNG_ROWS, Hybrid, RangeOnly, build, build_young, month_cycle
from .ranges import RangeModel
from .store import Store, now

REFRESH_EVERY = timedelta(hours=24)
FACTOR_REUSE = 3600   # seconds; markets share most of their outside influences
_factor_time: dict[tuple, float] = {}
RANGE_REUSE = 6 * 3600   # seconds; its yearly fits only change with newly stored markets or revisions
_ranges: dict[tuple, tuple[float, RangeModel]] = {}


def factor_bars(store: Store, ticker: str, fetch=data.fetch_factor) -> pd.DataFrame:
    """Latest closes of an outside influence; the saved copy if its feed is down."""
    key, seen = f"factor:{ticker}", (store.path, ticker)
    if time.time() - _factor_time.get(seen, 0) > FACTOR_REUSE:
        try:
            store.upsert_bars(key, fetch(ticker))
            _factor_time[seen] = time.time()
        except Exception:
            logging.getLogger("forecaster").exception("factor feed failed: %s", ticker)
    bars = store.bars(key)
    if bars.empty:
        raise ValueError(f"no history for {data.FACTORS[ticker]}")
    return bars


def rates(store: Store, fetch=data.fetch_currency) -> dict:
    """Units of each display currency per US dollar; the saved rate if the feed is down."""
    out, dates = {"USD": 1.0}, []
    for code in data.CURRENCIES:
        if code in data.PEGGED:
            out[code] = data.PEGGED[code]
            continue
        seen = (store.path, f"fx:{code}")
        if time.time() - _factor_time.get(seen, 0) > FACTOR_REUSE:
            _factor_time[seen] = time.time()     # also after a failure: do not hammer the feed
            try:
                store.upsert_bars(f"fx:{code}", fetch(code).tail(5))
            except Exception:
                logging.getLogger("forecaster").exception("currency feed failed: %s", code)
        bars = store.bars(f"fx:{code}")
        if len(bars):
            out[code] = float(bars["close"].iloc[-1])
            dates.append(bars.index[-1])
    return {"date": min(dates) if dates else None, "rates": out,
            "names": {"USD": "US dollar"} | {c: n for c, n in data.CURRENCIES.items() if c in out}}


TEST_FROM = "2017-01-01"      # score every forecast since then, or since a market has enough history


def range_model(store: Store) -> RangeModel | None:
    """Volatility model trained on every stored market and outside influence."""
    traded = {i.ref for i in data.INSTRUMENTS.values()}
    keys = [*data.INSTRUMENTS, *(f"factor:{t}" for t in data.FACTORS if t not in traded)]
    saved = {k: b for k in keys if len(b := store.bars(k))}
    if "factor:^VIX" not in saved:
        return None
    key = (store.path, tuple(saved))
    made, model = _ranges.get(key, (0.0, None))
    if model is None or time.time() - made > RANGE_REUSE:
        series = []
        for k, b in saved.items():
            monthly = k in data.INSTRUMENTS and data.INSTRUMENTS[k].monthly_roll
            b = data.remove_rolls(b) if monthly else b
            x = np.log(b["close"].to_numpy(float))
            series.append((b, np.diff(x, prepend=x[0]) / (month_cycle(x, b.index, 1)[0] if monthly else 1.0)))
        model = RangeModel(series, saved["factor:^VIX"]["close"])
        _ranges.clear()
        _ranges[key] = (time.time(), model)
    return model


def refresh(store: Store, id: str, fetch=data.fetch, fetch_factor=data.fetch_factor, fetch_results=results.fetch) -> dict:
    inst = data.INSTRUMENTS[id]
    bars, live = fetch(inst)
    added, revised = store.upsert_bars(id, bars)
    bars = store.bars(id)
    if len(bars) < YOUNG_ROWS:
        raise ValueError(f"{inst.name}: {len(bars)} days of history, need {YOUNG_ROWS}")
    young = len(bars) < MIN_ROWS      # too new to learn a direction: trend and range only
    learner = RangeOnly if young else Hybrid

    model_bars = data.remove_rolls(bars) if inst.monthly_roll else bars
    factors = {t: factor_bars(store, t, fetch_factor)["close"] for t in inst.factors}
    factor_bars(store, "^VIX", fetch_factor)   # the range model needs it for every market
    ranges = range_model(store)
    company = results.known(store, id, fetch_results)
    if ranges and company:
        ranges = results.Aware(ranges, company)
    origin, price = bars.index[-1], float(bars["close"].iloc[-1])
    forecasts, tests = [], []
    for h in HORIZONS:
        ds = build_young(model_bars, h, ranges) if young else build(model_bars, h, inst.monthly_roll, factors, ranges)
        model = learner().fit(ds, len(bars) - 1)
        mean, half = (float(v[0]) for v in model.predict(ds, len(bars) - 1))
        f = {"h": h, "price": price, "median": price * np.exp(mean), "low": price * np.exp(mean - half),
             "high": price * np.exp(mean + half), "trust": model.trust,
             "raw_up": float(model.chance_up(ds, len(bars) - 1)[0])}
        store.add_forecast(id, origin, h, f)
        forecasts.append(f)
        test = walk_forward(ds, learner=learner, min_rows=YOUNG_ROWS if young else MIN_ROWS,
                            max_test=max(1250, int((bars.index >= TEST_FROM).sum()) - h))
        f["within"] = within(test.pop("errors"), mean, half)
        tests.append(with_prices(test, bars, h) | {"since": bars.index[len(bars) - h - test["n"]]})
    s = ds.signals
    events = s[s["event"] != ""]
    last = s.iloc[-1]
    flips = events.index[events["event"] == "reversal"]
    body = {
        "origin": origin, "price": price, "change": price / float(bars["close"].iloc[-2]) - 1, "live": live,
        "days": len(bars), "young": young, "added": added, "revised": revised, "forecasts": forecasts,
        "signal": {"state": int(last["state"]), "prelim": int(last["prelim"]),
                   "since": flips[-1] if len(flips) else None,
                   "level": float(last["level"]) if last["state"] else None,
                   "events": [{"date": d, "event": e["event"], "state": int(e["state"]), "setup": e["setup"]}
                              for d, e in events.tail(6).iloc[::-1].iterrows()]},
        "plan": stops.guide(model_bars, s, ds.vol),
        "factors": [{"name": data.FACTORS[t], "date": c.index[-1], "change_1d": float(c.iloc[-1] / c.iloc[-2] - 1),
                     "change_20d": float(c.iloc[-1] / c.iloc[-21] - 1)} for t, c in factors.items()],
        "backtest": tests, "chaos": None if young else chaos.chaos_test(ds.z[-2000:], *ds.embedding),
        "outlook": outlook.report(model_bars, s["state"].to_numpy(float), inst.kind == "crypto",
                                  (lambda h: ranges.factor(model_bars, ds.r, h)) if ranges else None)}
    if inst.kind == "crypto":
        body["dollar"] = dollar.report(store, id, bars, factor_bars(store, dollar.TICKER, fetch_factor)["close"])
    body["results"] = results.report(bars, company)
    store.save_report(id, body)
    return body


MARGINS = (5, 10, 15)      # percent


def within(errors: np.ndarray, mean: float, half: float) -> dict[str, float]:
    """Chance of ending within each margin of today's price, from how far past forecasts were off."""
    move = mean + errors * half
    return {str(m): float(((move >= np.log(1 - m / 100)) & (move <= np.log(1 + m / 100))).mean()) for m in MARGINS}


def with_prices(test: dict, bars, h: int) -> dict:
    """Turn the backtest's recent log-returns into dates and prices. Prices start
    from the close on the forecast day, so contract switches are left out."""
    close = bars["close"].to_numpy()
    rows = []
    for r in test.pop("recent", []):
        start = float(close[r["i"]])
        at = {k: start * float(np.exp(v)) for k, v in {
            "forecast": r["forecast"], "low": r["forecast"] - r["half"],
            "high": r["forecast"] + r["half"], "actual": r["actual"]}.items()}
        rows.append({"made": bars.index[r["i"]], "due": bars.index[r["i"] + h], "start": start, **at,
                     "in_range": at["low"] <= at["actual"] <= at["high"]})
    return test | {"recent": rows}


def age(stamp: str) -> timedelta:
    return datetime.now(timezone.utc) - datetime.fromisoformat(stamp)


def is_due(store: Store, id: str) -> bool:
    r = store.report(id)
    return r is None or age(r["updated"]) > REFRESH_EVERY
