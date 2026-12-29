"""SQLite storage: revisable prices, and an append-only record of forecasts."""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

import pandas as pd

SCHEMA = """
CREATE TABLE IF NOT EXISTS bars(id TEXT, date TEXT, high REAL, low REAL, close REAL,
  PRIMARY KEY(id, date));
CREATE TABLE IF NOT EXISTS forecasts(id TEXT, origin TEXT, h INTEGER, price REAL, median REAL,
  low REAL, high REAL, trust REAL, created TEXT, PRIMARY KEY(id, origin, h));
CREATE TABLE IF NOT EXISTS dollar_calls(id TEXT, origin TEXT, side INTEGER, price REAL, created TEXT, PRIMARY KEY(id, origin));
CREATE TABLE IF NOT EXISTS results(id TEXT, at TEXT, PRIMARY KEY(id, at));
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, created TEXT, body TEXT);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Store:
    def __init__(self, path: str):
        self.path = path
        with self.db() as c:
            c.executescript(SCHEMA)

    @contextmanager
    def db(self):
        c = sqlite3.connect(self.path, timeout=30)
        try:
            with c:
                yield c
        finally:
            c.close()

    def upsert_bars(self, id: str, bars: pd.DataFrame) -> tuple[int, int]:
        """Add new days and overwrite revised ones. Returns (added, revised)."""
        old = self.bars(id)
        both = bars.index.intersection(old.index)
        revised = int(((bars.loc[both] - old.loc[both]).abs() > 1e-9).any(axis=1).sum())
        with self.db() as c:
            c.executemany("INSERT OR REPLACE INTO bars VALUES(?,?,?,?,?)",
                          [(id, d, *map(float, r)) for d, r in
                           zip(bars.index, bars[["high", "low", "close"]].to_numpy())])
        return len(bars) - len(both), revised

    def bars(self, id: str) -> pd.DataFrame:
        with self.db() as c:
            rows = c.execute("SELECT date,high,low,close FROM bars WHERE id=? ORDER BY date", (id,)).fetchall()
        return pd.DataFrame(rows, columns=["date", "high", "low", "close"]).set_index("date")

    def add_forecast(self, id: str, origin: str, h: int, f: dict) -> None:
        """First forecast for a day stands: the track record cannot be rewritten."""
        with self.db() as c:
            c.execute("INSERT OR IGNORE INTO forecasts VALUES(?,?,?,?,?,?,?,?,?)",
                      (id, origin, h, f["price"], f["median"], f["low"], f["high"], f["trust"], now()))

    def track_record(self, id: str, bars: pd.DataFrame) -> list[dict]:
        """Score past live forecasts against what actually happened. `bars` may be
        roll-adjusted, so outcomes are the issue price times the later return."""
        with self.db() as c:
            rows = c.execute("SELECT origin,h,price,median,low,high FROM forecasts WHERE id=?", (id,)).fetchall()
        pos = {d: i for i, d in enumerate(bars.index)}
        close, out = bars["close"].to_numpy(), {}
        for origin, h, price, median, lo, hi in rows:
            i = pos.get(origin)
            if i is None or i + h >= len(close):
                continue
            actual = price * close[i + h] / close[i]
            out.setdefault(h, []).append((lo <= actual <= hi, abs(actual - median), abs(actual - price)))
        return [{"h": h, "n": len(v), "in_band": sum(a for a, _, _ in v) / len(v),
                 "mae": sum(b for _, b, _ in v) / len(v),
                 "random_walk_mae": sum(c for _, _, c in v) / len(v)} for h, v in sorted(out.items())]

    def add_dollar_call(self, id: str, origin: str, side: int, price: float) -> None:
        """First call for a day stands, as for forecasts."""
        with self.db() as c:
            c.execute("INSERT OR IGNORE INTO dollar_calls VALUES(?,?,?,?,?)", (id, origin, side, price, now()))

    def dollar_calls(self, id: str) -> list[tuple[str, int, float]]:
        with self.db() as c:
            return c.execute("SELECT origin,side,price FROM dollar_calls WHERE id=? ORDER BY origin", (id,)).fetchall()

    def add_results(self, id: str, times: list[str]) -> None:
        with self.db() as c:
            c.executemany("INSERT OR IGNORE INTO results VALUES(?,?)", [(id, t) for t in times])

    def results(self, id: str) -> list[str]:
        with self.db() as c:
            return [t for t, in c.execute("SELECT at FROM results WHERE id=? ORDER BY at", (id,))]

    def save_report(self, id: str, body: dict) -> None:
        with self.db() as c:
            c.execute("INSERT OR REPLACE INTO reports VALUES(?,?,?)", (id, now(), json.dumps(body)))

    def report(self, id: str) -> dict | None:
        with self.db() as c:
            r = c.execute("SELECT created,body FROM reports WHERE id=?", (id,)).fetchone()
        return {"updated": r[0], **json.loads(r[1])} if r else None
