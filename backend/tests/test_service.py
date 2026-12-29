import numpy as np
import pandas as pd

from forecaster import data, service
from forecaster.model import factor_features, month_cycle
from forecaster.store import Store


def make(n=1900):
    r = np.random.default_rng(0)
    c = 100 * np.exp(np.cumsum(r.normal(0, 0.015, n)))
    idx = pd.bdate_range("2015-01-01", periods=n).strftime("%Y-%m-%d")
    return pd.DataFrame({"high": c * 1.01, "low": c * 0.99, "close": c}, index=idx)


def test_daily_cycle_revises_retrains_and_scores(tmp_path, monkeypatch):
    monkeypatch.setattr(service, "walk_forward", lambda ds, **_: {"h": ds.h, "n": 100, "errors": np.zeros(100)})
    monkeypatch.setattr(service.chaos, "chaos_test", lambda *a: {})
    factor = lambda t: make()
    store, bars = Store(str(tmp_path / "t.db")), make()
    first = service.refresh(store, "iron-ore", lambda i: (bars[:1870], None), factor)
    assert first["added"] == 1870 and first["revised"] == 0
    for f in first["forecasts"]:
        assert f["low"] < f["median"] < f["high"]

    later = bars.copy()
    later.iloc[1800, 2] *= 1.002     # the exchange corrected an old close
    second = service.refresh(store, "iron-ore", lambda i: (later, None), factor)
    assert (second["added"], second["revised"]) == (30, 1)
    assert store.bars("iron-ore")["close"].iloc[1800] == later["close"].iloc[1800]
    rec = store.track_record("iron-ore", store.bars("iron-ore"))
    assert [r["h"] for r in rec] == [1, 5, 20] and all(r["n"] == 1 for r in rec)


def test_forecasts_are_compared_with_actual_prices():
    bars = make(30)
    c = bars["close"]
    move = float(np.log(c.iloc[15] / c.iloc[10]))
    row = service.with_prices({"recent": [{"i": 10, "forecast": 0.0, "half": abs(move) * 2, "actual": move}]}, bars, 5)["recent"][0]
    assert (row["made"], row["due"]) == (bars.index[10], bars.index[15])
    assert abs(row["actual"] - c.iloc[15]) < 1e-9 and row["forecast"] == c.iloc[10] and row["in_range"]


def test_yahoo_parser_drops_gaps_and_todays_unfinished_bar():
    day, today = 86400, int(pd.Timestamp.now(tz="UTC").timestamp())
    p = {"chart": {"result": [{"meta": {"exchangeTimezoneName": "UTC", "regularMarketPrice": 104.0,
                                             "regularMarketTime": today},
         "timestamp": [today - 3 * day, today - 2 * day, today - day, today],
         "indicators": {"quote": [{"high": [101, None, 103, 105], "low": [99, None, 100, 101],
                                   "close": [100, None, 102, 104]}]}}]}}
    bars, live = data.parse_yahoo(p)
    assert list(bars["close"]) == [100, 102] and live["price"] == 104
    p["chart"]["result"][0]["meta"]["regularMarketTime"] = 1628647552  # frozen quote
    assert data.parse_yahoo(p)[1] is None


def test_csv_parser_drops_negative_prices():
    b = data.parse_csv("Date,Price\n2020-04-17,18.31\n2020-04-20,-36.98\n2020-04-21,8.91\n")
    assert list(b["close"]) == [18.31, 8.91]


def test_contract_switch_jump_is_removed_but_other_returns_kept():
    idx = pd.Index(["2026-01-29", "2026-01-30", "2026-02-02", "2026-02-03"])
    c = np.array([100.0, 101.0, 90.9, 92.718])   # -10% at the switch, then +2%
    b = data.remove_rolls(pd.DataFrame({"high": c, "low": c, "close": c}, index=idx))
    np.testing.assert_allclose(b["close"].pct_change().iloc[1:], [0.01, 0.0, 0.02])
    assert b["close"].iloc[-1] == 92.718


def test_month_cycle_is_learned_without_looking_ahead():
    idx = pd.bdate_range("2012-01-02", periods=2000).strftime("%Y-%m-%d")
    day = pd.to_datetime(idx).day.to_numpy()
    x = np.cumsum(np.random.default_rng(0).normal(0, 1, 2000) * np.where(day <= 15, 0.02, 0.005))
    today, ahead = month_cycle(x, idx, 1)
    late = np.arange(2000) > 1000
    assert today[late & (day > 4) & (day < 12)].mean() > 2.5 * today[late & (day > 22)].mean()
    t2, a2 = month_cycle(x[:1500], idx[:1500], 1)
    np.testing.assert_allclose(today[:1500], t2)
    np.testing.assert_allclose(ahead[:1500], a2)


def test_factors_use_only_earlier_days_and_ignore_the_future():
    f = make(300)["close"]
    dates = f.index[100:200]
    full = factor_features(dates, {"a": f})
    np.testing.assert_allclose(full, factor_features(dates, {"a": f[:200]}))
    bumped = f.copy()
    bumped.iloc[199] *= 1.5            # same day as the last date: must not be seen
    np.testing.assert_allclose(full, factor_features(dates, {"a": bumped}))
    bumped = f.copy()
    bumped.iloc[198] *= 1.5            # the day before: must be seen
    assert not np.allclose(full[-1], factor_features(dates, {"a": bumped})[-1])


def test_factor_feed_failure_falls_back_to_saved_history(tmp_path):
    def down(_):
        raise OSError("feed down")
    store = Store(str(tmp_path / "t.db"))
    service.factor_bars(store, "FXI", lambda t: make(100))
    service._factor_time.clear()
    assert len(service.factor_bars(store, "FXI", down)) == 100


def test_every_factor_is_named():
    assert all(f in data.FACTORS for i in data.INSTRUMENTS.values() for f in i.factors)


def test_new_coin_gets_a_range_but_no_direction(tmp_path):
    r = service.refresh(Store(str(tmp_path / "t.db")), "pump", lambda i: (make(540), None), lambda t: make())
    assert r["young"] and r["chaos"] is None and r["factors"] == []
    for f, test in zip(r["forecasts"], r["backtest"]):
        assert f["low"] < f["price"] == f["median"] < f["high"] and f["raw_up"] == 0.5
        assert not test["beats_random_walk"] and test["reliability"] == []


def test_currency_rates_survive_a_dead_feed(tmp_path):
    store = Store(str(tmp_path / "t.db"))
    gbp = pd.DataFrame({"high": [0.79], "low": [0.77], "close": [0.78]}, index=["2026-12-24"])

    def feed(code):
        if code != "GBP":
            raise OSError("down")
        return gbp
    r = service.rates(store, feed)
    assert r["rates"] == {"USD": 1.0, "GBP": 0.78, "SAR": 3.75, "AED": 3.6725} and set(r["names"]) == set(r["rates"]) and r["date"] == "2026-12-24"
    service._factor_time.clear()

    def dead(code):
        raise OSError("down")
    assert service.rates(store, dead)["rates"]["GBP"] == 0.78


def test_backtest_dates_match_the_bars(tmp_path):
    store = Store(str(tmp_path / "t.db"))
    r = service.refresh(store, "pump", lambda i: (make(540), None), lambda t: make())
    dates = list(store.bars("pump").index)
    for test in r["backtest"]:
        assert dates.index(test["since"]) + test["n"] + test["h"] == 540


def test_wider_margins_hold_more_often_and_jumpy_markets_less():
    errors = np.random.default_rng(0).normal(0, 0.78, 5000)      # 80% fall within the range
    calm, jumpy = service.within(errors, 0.0, 0.05), service.within(errors, 0.0, 0.20)
    assert calm["5"] < calm["10"] <= calm["15"] and all(jumpy[m] < calm[m] for m in calm)
    assert abs(service.within(errors, 0.0, np.log(1.1))["10"] - 0.8) < 0.03
