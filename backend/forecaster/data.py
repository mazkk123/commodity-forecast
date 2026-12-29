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
    factors: tuple = ()         # outside influences: keys of FACTORS
    group: str = ""             # heading in the list; shares only, the others follow from their id

    @property
    def heading(self) -> str:
        return self.group or ("Coins" if self.kind == "crypto" else "Oil" if self.source == "csv" else "Metals")

    @property
    def ticker(self) -> str:
        """Short code people know it by: NVDA, BTC, TIO."""
        return self.id.upper() if self.source == "csv" else "PUMP" if self.id == "pump" else self.ref.replace("-USD", "").replace("=F", "")

    @property
    def kind(self) -> str:
        return "crypto" if self.note == _DAILY else "stock" if self.factors == _STOCKS else "commodity"


_EIA = "https://raw.githubusercontent.com/datasets/oil-prices/main/data/{}-daily.csv"
_DAILY = "Spot price, trades every day (UTC close)"
# Outside influences, all daily closes from Yahoo. Chinese steel output and port
# stocks have no free daily feed, so miners, steel and Chinese shares stand in.
FACTORS = {
    "DX-Y.NYB": "US dollar index", "^TNX": "US 10-year yield", "^VIX": "Market fear (VIX)",
    "^GSPC": "US shares (S&P 500)", "^IXIC": "US tech shares (Nasdaq)", "FXI": "Chinese shares (FXI)",
    "SLX": "Steel makers (SLX)", "VALE": "Vale (iron ore miner)", "BHP": "BHP (miner)",
    "XLE": "Oil companies (XLE)", "HG=F": "Copper", "GC=F": "Gold", "BTC-USD": "Bitcoin", "ETH-USD": "Ethereum",
}
_METALS = ("DX-Y.NYB", "^TNX", "^VIX", "^GSPC")
_OIL = ("XLE", "DX-Y.NYB", "^GSPC", "^VIX", "HG=F")
_CRYPTO = ("^IXIC", "DX-Y.NYB", "^VIX", "GC=F")
_STOCKS = ("^GSPC", "^IXIC", "^VIX", "^TNX", "DX-Y.NYB")
_ALTS = ("BTC-USD", "ETH-USD", *_CRYPTO)
_NASDAQ, _NYSE = "Nasdaq", "New York Stock Exchange"
_SHARES = [
    ("Technology", _NASDAQ, [
        ("microsoft", "Microsoft", "MSFT"), ("apple", "Apple", "AAPL"), ("google", "Google (Alphabet)", "GOOGL"), ("amazon", "Amazon", "AMZN"),
        ("meta", "Meta", "META"), ("netflix", "Netflix", "NFLX"), ("adobe", "Adobe", "ADBE"), ("palantir", "Palantir", "PLTR")]),
    ("Technology", _NYSE, [("oracle", "Oracle", "ORCL"), ("salesforce", "Salesforce", "CRM")]),
    ("Chips", _NASDAQ, [("nvidia", "Nvidia", "NVDA"), ("amd", "AMD", "AMD"), ("intel", "Intel", "INTC"), ("broadcom", "Broadcom", "AVGO"), ("arm", "Arm", "ARM")]),
    ("Chips", _NYSE, [("tsmc", "TSMC", "TSM")]),
    # Tencent and Nintendo: their dollar shares, sold directly between US brokers, so every price here is in dollars
    ("Games", "US over-the-counter", [("tencent", "Tencent", "TCEHY"), ("nintendo", "Nintendo", "NTDOY")]),
    ("Games", _NASDAQ, [("take-two", "Take-Two", "TTWO"), ("netease", "NetEase", "NTES")]),
    ("Games", _NYSE, [("roblox", "Roblox", "RBLX")]),
    ("Banks and payments", _NYSE, [
        ("jpmorgan", "JPMorgan Chase", "JPM"), ("bank-of-america", "Bank of America", "BAC"), ("goldman-sachs", "Goldman Sachs", "GS"),
        ("berkshire", "Berkshire Hathaway", "BRK-B"), ("visa", "Visa", "V"), ("mastercard", "Mastercard", "MA")]),
    ("Health", _NYSE, [("eli-lilly", "Eli Lilly", "LLY"), ("johnson-johnson", "Johnson & Johnson", "JNJ"), ("pfizer", "Pfizer", "PFE"), ("unitedhealth", "UnitedHealth", "UNH")]),
    ("Health", _NASDAQ, [("moderna", "Moderna", "MRNA")]),
    ("Shops and brands", _NASDAQ, [("costco", "Costco", "COST")]),
    ("Shops and brands", _NYSE, [("walmart", "Walmart", "WMT"), ("coca-cola", "Coca-Cola", "KO"), ("mcdonalds", "McDonald’s", "MCD"), ("nike", "Nike", "NKE"), ("disney", "Disney", "DIS")]),
    ("Cars, planes and energy", _NASDAQ, [("tesla", "Tesla", "TSLA")]),
    ("Cars, planes and energy", _NYSE, [("boeing", "Boeing", "BA"), ("exxon", "ExxonMobil", "XOM"), ("chevron", "Chevron", "CVX")]),
]
# The strip at the top of the list: how the wider market is doing. All are factors, so already stored.
INDEXES = {"sp500": ("S&P 500", "^GSPC"), "nasdaq": ("Nasdaq", "^IXIC"), "vix": ("Fear index (VIX)", "^VIX"), "dollar": ("US dollar", "DX-Y.NYB")}
INSTRUMENTS = {i.id: i for i in [
    Instrument("iron-ore", "Iron ore 62% Fe", "USD/t", "yahoo", "TIO=F", "CME futures, CFR China", monthly_roll=True,
               factors=("VALE", "BHP", "SLX", "FXI", "HG=F", "DX-Y.NYB")),
    Instrument("copper", "Copper", "USD/lb", "yahoo", "HG=F", "COMEX futures",
               factors=("FXI", "SLX", "DX-Y.NYB", "^GSPC", "^TNX")),
    Instrument("gold", "Gold", "USD/oz", "yahoo", "GC=F", "COMEX futures", factors=_METALS),
    Instrument("silver", "Silver", "USD/oz", "yahoo", "SI=F", "COMEX futures", factors=(*_METALS, "GC=F", "HG=F")),
    Instrument("brent", "Brent crude", "USD/bbl", "csv", _EIA.format("brent"), "EIA spot, daily close", factors=_OIL),
    Instrument("wti", "WTI crude", "USD/bbl", "csv", _EIA.format("wti"), "EIA spot, daily close", factors=_OIL),
    Instrument("bitcoin", "Bitcoin", "USD", "yahoo", "BTC-USD", _DAILY, factors=("ETH-USD", *_CRYPTO)),
    Instrument("ethereum", "Ethereum", "USD", "yahoo", "ETH-USD", _DAILY, factors=("BTC-USD", *_CRYPTO)),
    Instrument("bnb", "BNB", "USD", "yahoo", "BNB-USD", _DAILY, factors=_ALTS),
    Instrument("solana", "Solana", "USD", "yahoo", "SOL-USD", _DAILY, factors=_ALTS),
    Instrument("xrp", "XRP", "USD", "yahoo", "XRP-USD", _DAILY, factors=_ALTS),
    Instrument("cardano", "Cardano", "USD", "yahoo", "ADA-USD", _DAILY, factors=_ALTS),
    Instrument("dogecoin", "Dogecoin", "USD", "yahoo", "DOGE-USD", _DAILY, factors=_ALTS),
    Instrument("pump", "Pump.fun (PUMP)", "USD", "yahoo", "PUMP36507-USD", _DAILY),
    Instrument("litecoin", "Litecoin", "USD", "yahoo", "LTC-USD", _DAILY, factors=_ALTS),
    # Yahoo's closes are adjusted for splits but not for dividends
    *(Instrument(id, name, "USD", "yahoo", ticker, f"{ticker} shares, {market}, without dividends", factors=_STOCKS, group=group)
      for group, market, shares in _SHARES for id, name, ticker in shares),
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


# Display currencies: units of each per US dollar are Yahoo's "<code>=X"
CURRENCIES = {"EUR": "Euro", "GBP": "British pound", "JPY": "Japanese yen", "CNY": "Chinese yuan", "INR": "Indian rupee",
              "CAD": "Canadian dollar", "AUD": "Australian dollar", "NZD": "New Zealand dollar", "CHF": "Swiss franc",
              "SGD": "Singapore dollar", "HKD": "Hong Kong dollar", "AED": "UAE dirham", "SAR": "Saudi riyal",
              "NGN": "Nigerian naira", "ZAR": "South African rand", "BRL": "Brazilian real",
              "MXN": "Mexican peso", "PHP": "Philippine peso", "PLN": "Polish zloty", "SEK": "Swedish krona", "TRY": "Turkish lira"}

# Fixed by their central banks; Yahoo quotes the riyal up to 4% off
PEGGED = {"SAR": 3.75, "AED": 3.6725}


def fetch_currency(code: str) -> pd.DataFrame:
    return fetch(Instrument(code, code, "", "yahoo", f"{code}=X", ""))[0]


def fetch_factor(ticker: str) -> pd.DataFrame:
    return fetch(Instrument(ticker, FACTORS[ticker], "", "yahoo", ticker, ""))[0]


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
