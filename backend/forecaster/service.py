"""Daily cycle: fetch -> store revisions -> retrain -> forecast -> score."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np

from . import chaos, data
from .backtest import walk_forward
from .model import HORIZONS, MIN_ROWS, Hybrid, build
from .store import Store, now

REFRESH_EVERY = timedelta(hours=24)


def refresh(store: Store, id: str, fetch=data.fetch) -> dict:
    inst = data.INSTRUMENTS[id]
    bars, live = fetch(inst)
    added, revised = store.upsert_bars(id, bars)
    bars = store.bars(id)
    if len(bars) < MIN_ROWS:
        raise ValueError(f"{inst.name}: {len(bars)} days of history, need {MIN_ROWS}")

    model_bars = data.remove_rolls(bars) if inst.monthly_roll else bars
    origin, price = bars.index[-1], float(bars["close"].iloc[-1])
    forecasts, tests = [], []
    for h in HORIZONS:
        ds = build(model_bars, h, inst.monthly_roll)
        model = Hybrid().fit(ds, len(bars) - 1)
        mean, half = (float(v[0]) for v in model.predict(ds, len(bars) - 1))
        f = {"h": h, "price": price, "median": price * np.exp(mean), "low": price * np.exp(mean - half),
             "high": price * np.exp(mean + half), "trust": model.trust}
        store.add_forecast(id, origin, h, f)
        forecasts.append(f)
        tests.append(with_prices(walk_forward(ds), bars, h))
    s = ds.signals
    events = s[s["event"] != ""]
    last = s.iloc[-1]
    body = {
        "origin": origin, "price": price, "change": price / float(bars["close"].iloc[-2]) - 1, "live": live,
        "days": len(bars), "added": added, "revised": revised, "forecasts": forecasts,
        "signal": {"state": int(last["state"]),
                   "level": float(last["level"]) if last["state"] else None,
                   "events": [{"date": d, "event": e["event"], "state": int(e["state"]), "setup": e["setup"]}
                              for d, e in events.tail(6).iloc[::-1].iterrows()]},
        "backtest": tests, "chaos": chaos.chaos_test(ds.z[-2000:], *ds.embedding)}
    store.save_report(id, body)
    return body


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
