"""Latest prices between the daily forecasts. Standard library only, so the job that
runs every few minutes has nothing to install:

    python live.py live.json
"""
from __future__ import annotations

import json
import sys
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote as quote_plus

# Kept in step with data.py by a test; this file cannot import it, as that needs packages
SHARES = {"microsoft": "MSFT", "apple": "AAPL", "google": "GOOGL", "amazon": "AMZN", "meta": "META", "netflix": "NFLX",
          "adobe": "ADBE", "palantir": "PLTR", "oracle": "ORCL", "salesforce": "CRM", "nvidia": "NVDA", "amd": "AMD",
          "intel": "INTC", "broadcom": "AVGO", "arm": "ARM", "tsmc": "TSM", "tencent": "TCEHY", "nintendo": "NTDOY",
          "take-two": "TTWO", "netease": "NTES", "roblox": "RBLX", "jpmorgan": "JPM", "bank-of-america": "BAC",
          "goldman-sachs": "GS", "berkshire": "BRK-B", "visa": "V", "mastercard": "MA", "eli-lilly": "LLY",
          "johnson-johnson": "JNJ", "pfizer": "PFE", "unitedhealth": "UNH", "moderna": "MRNA", "costco": "COST",
          "walmart": "WMT", "coca-cola": "KO", "mcdonalds": "MCD", "nike": "NKE", "disney": "DIS", "tesla": "TSLA",
          "boeing": "BA", "exxon": "XOM", "chevron": "CVX"}
INDEXES = {"sp500": "^GSPC", "nasdaq": "^IXIC", "vix": "^VIX", "dollar": "DX-Y.NYB"}
# Not listed: iron ore (its quote froze in 2021) and oil (the forecasts use the EIA
# spot price, and a futures quote is a different price).
TICKERS = {"copper": "HG=F", "gold": "GC=F", "silver": "SI=F", "bitcoin": "BTC-USD", "ethereum": "ETH-USD", "bnb": "BNB-USD",
           "solana": "SOL-USD", "xrp": "XRP-USD", "cardano": "ADA-USD", "dogecoin": "DOGE-USD", "pump": "PUMP36507-USD", "litecoin": "LTC-USD",
           # shares
           **SHARES, **INDEXES}
EVERY = 300
_saved: tuple[float, dict] = (0.0, {})
_lock = threading.Lock()


def quote(ticker: str) -> dict | None:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{quote_plus(ticker)}?range=1d&interval=1d"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20) as r:
            meta = json.load(r)["chart"]["result"][0]["meta"]
        price = float(meta["regularMarketPrice"])
        return {"price": price, "time": int(meta["regularMarketTime"])} if price > 0 else None
    except Exception as e:      # one bad quote must not stop the others
        print(f"{ticker}: {type(e).__name__}", file=sys.stderr)
        return None


def quotes() -> dict:
    with ThreadPoolExecutor(4) as pool:
        found = dict(zip(TICKERS, pool.map(quote, TICKERS.values())))
    return {"checked": int(time.time()), "prices": {k: v for k, v in found.items() if v}}


def cached() -> dict:
    global _saved
    with _lock:
        if time.time() - _saved[0] > EVERY:
            _saved = (time.time(), quotes())
        return _saved[1]


if __name__ == "__main__":
    now = quotes()
    if not now["prices"]:
        sys.exit("No quotes; keeping the last file.")
    with open(sys.argv[1], "w") as f:
        json.dump(now, f)
    print(f"{len(now['prices'])} of {len(TICKERS)} quotes")
