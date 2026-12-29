"""HTTP API for the mobile app. Run: uvicorn forecaster.api:app"""
from __future__ import annotations

import logging
import os
import threading
import time
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import calls, live, service
from .data import INSTRUMENTS, remove_rolls
from .store import Store

log = logging.getLogger("forecaster")
store = Store(os.environ.get("FORECAST_DB", "forecast.db"))
COOLDOWN = timedelta(minutes=10)   # a public refresh button must not hammer the feed
RETRY_SECONDS = 1800
FORMULAS = ("oneway", "mandelbrot", "julia")
_lock = threading.Lock()           # one training job at a time
_errors: dict[str, str] = {}
_attempt: dict[str, float] = {}
_running: set[str] = set()


def run(id: str) -> None:
    if id in _running:
        return
    _running.add(id)
    _attempt[id] = time.time()
    try:
        with _lock:
            service.refresh(store, id)
        _errors.pop(id, None)
    except Exception as e:  # one bad feed must not stop the others
        log.exception("refresh failed: %s", id)
        _errors[id] = "Price feed or training failed; showing the last good result." \
            if store.report(id) else f"No data yet ({type(e).__name__})."
    finally:
        _running.discard(id)


def daily_loop(stop: threading.Event) -> None:
    while not stop.is_set():
        for id in INSTRUMENTS:
            if stop.is_set():
                return
            if time.time() - _attempt.get(id, 0) > RETRY_SECONDS and service.is_due(store, id):
                run(id)
        stop.wait(60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    stop = threading.Event()
    if os.environ.get("FORECAST_SCHEDULER", "1") == "1":
        threading.Thread(target=daily_loop, args=(stop,), daemon=True).start()
    yield
    stop.set()


app = FastAPI(title="Commodity forecast", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"])


def head(id: str) -> dict:
    i = INSTRUMENTS.get(id)
    if not i:
        raise HTTPException(404, "Unknown commodity")
    return {"id": id, "name": i.name, "unit": i.unit, "note": i.note, "kind": i.kind, "monthly_roll": i.monthly_roll,
            "refreshing": id in _running, "error": _errors.get(id)}


@app.get("/commodities")
def commodities():
    out, found = [], reports()
    factor = calls.correction(list(found.values()))
    for id, i in INSTRUMENTS.items():
        r = found.get((id, i.name))
        top = calls.strongest(r, factor) if r else None
        s = {k: r[k] for k in ("updated", "origin", "price", "change")} | {
            "state": r["signal"]["state"], "since": r["signal"].get("since"), "young": r.get("young", False),
            "chance_up": top[1] if top else 0.5,
            "range_20d": r["forecasts"][-1]["high"] / r["forecasts"][-1]["median"] - 1,
            "recent": [d["close"] for d in o["days"][-30:]] if (o := r["outlook"]) else [],
            "spans": {k: {"range": s["high"] / r["price"] - 1} | {f: {n: s[f][n] for n in ("state", "move", "right")} for f in FORMULAS}
                      for k, s in o["spans"].items()} if o else {},
        } if r else None
        out.append(head(id) | {"summary": s})
    return out


@app.get("/live")
def live_prices():
    return live.cached()


@app.get("/rates")
def currency_rates():
    return service.rates(store)


def reports() -> dict:
    return {(id, i.name): r for id, i in INSTRUMENTS.items() if (r := saved(id))}


def saved(id: str) -> dict | None:
    r = store.report(id)
    if r and not all(f in s for s in ((r.get("outlook") or {}).get("spans") or {"": {}}).values() for f in FORMULAS):
        r["outlook"] = None      # saved before a formula was added; the next refresh fills it in
    return r


@app.get("/calls")
def buy_sell_calls():
    return calls.summary(reports())


@app.get("/commodities/{id}")
def commodity(id: str):
    h, r = head(id), saved(id)
    if not r:
        return h | {"report": None}
    bars = store.bars(id)
    recent = bars["close"].tail(120)
    factor = calls.correction(list(reports().values()))
    for f in r["forecasts"]:
        f["chance_up"] = calls.corrected(f.get("raw_up", 0.5), factor)
    return h | {"report": r | {"history": [{"date": d, "close": c} for d, c in recent.items()],
                               "track_record": store.track_record(
                                   id, remove_rolls(bars) if INSTRUMENTS[id].monthly_roll else bars)}}


@app.post("/commodities/{id}/refresh", status_code=202)
def refresh(id: str):
    head(id)
    if time.time() - _attempt.get(id, 0) < COOLDOWN.total_seconds():
        return {"started": False, "reason": "Refreshed less than 10 minutes ago"}
    threading.Thread(target=run, args=(id,), daemon=True).start()
    return {"started": True}


# Serve the built app, so a phone can open it and add it to the home screen.
# Mounted last so the API routes above win.
_web = Path(__file__).resolve().parents[2] / "mobile" / "dist"
if _web.is_dir():
    app.mount("/", StaticFiles(directory=_web, html=True))
