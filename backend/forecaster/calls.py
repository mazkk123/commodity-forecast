"""Buy and sell calls, using chances corrected for the model's past overconfidence.

In testing, forecasts that claimed 70% or more were right far less often. So the
claim is scaled back by one factor, fitted to how past claims in every market
turned out, and only a corrected chance of at least CALL becomes a call.
"""
from __future__ import annotations

import math

CALL = 0.70


def _logit(p: float) -> float:
    p = min(max(p, 0.001), 0.999)
    return math.log(p / (1 - p))


def correction(reports: list[dict]) -> float:
    """Factor (0 to 1) for the log-odds that best explains past results."""
    past = [(_logit(g["claimed"]), g["n"], g["right"])
            for r in reports for b in r["backtest"] for g in b.get("reliability", [])]

    def fit(s: float) -> float:
        return sum(k * math.log(p) + (n - k) * math.log(1 - p)
                   for x, n, k in past for p in [1 / (1 + math.exp(-s * x))])
    return max((i / 100 for i in range(101)), key=fit) if past else 0.0


def corrected(raw_up: float, factor: float) -> float:
    return 1 / (1 + math.exp(-factor * _logit(raw_up)))


def strongest(r: dict, factor: float) -> tuple[int, float] | None:
    """(horizon, corrected chance of rising) where the chance is furthest from 50%."""
    options = [(f["h"], corrected(f["raw_up"], factor)) for f in r["forecasts"] if "raw_up" in f]
    return max(options, key=lambda o: abs(o[1] - 0.5)) if options else None


def summary(markets: dict[str, dict]) -> dict:
    """markets: name -> report. Best horizon per market, strongest first."""
    factor = correction(list(markets.values()))
    best = []
    for (id, name), r in markets.items():
        if not (top := strongest(r, factor)):
            continue
        h, up = top
        if abs(up - 0.5) >= 0.005:
            best.append({"id": id, "name": name, "h": h, "side": "buy" if up > 0.5 else "sell",
                         "chance": max(up, 1 - up)})
    best.sort(key=lambda c: -c["chance"])
    claims = [g for r in markets.values() for b in r["backtest"] for g in b.get("reliability", []) if g["claimed"] > CALL]
    return {"threshold": CALL, "calls": [c for c in best if c["chance"] >= CALL],
            "closest": [c for c in best if c["chance"] < CALL][:3],
            "past_claims": sum(g["n"] for g in claims), "past_right": sum(g["right"] for g in claims)}
