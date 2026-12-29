import numpy as np
import pandas as pd
import pytest

from forecaster import dollar
from forecaster.store import Store


def daily(close, start="2020-01-01"):
    close = np.asarray(close, float)
    return pd.DataFrame({"high": close, "low": close, "close": close}, index=pd.date_range(start, periods=len(close)).strftime("%Y-%m-%d"))


def test_uses_only_dollar_closes_from_before_the_day():
    usd = daily(np.linspace(100, 90, 300))["close"]
    a = dollar.moves(usd.index[200:250], usd)
    late = usd.copy()
    late.iloc[249:] *= 2                       # the last day itself and later: must not be seen
    np.testing.assert_allclose(a, dollar.moves(usd.index[200:250], late))
    assert a[-1] == pytest.approx(usd.iloc[248] / usd.iloc[248 - dollar.LOOK] - 1)
    assert np.isnan(dollar.moves(usd.index[:50], usd)).all()


def test_calls_are_saved_once_and_scored_only_when_due(tmp_path):
    store = Store(str(tmp_path / "t.db"))
    usd = daily(np.linspace(100, 80, 600))["close"]       # always weaker: always up
    coin = daily(np.r_[np.linspace(10, 20, 400), np.linspace(20, 5, 200)])
    first = dollar.report(store, "bitcoin", coin[:300], usd)
    assert first["state"] == 1 and first["live"] == {"since": coin.index[299], "made": 1, "n": 0, "right": None, "first_due": first["end"]}
    assert first["past"]["right"] == first["past"]["always_up"] == 1
    dollar.report(store, "bitcoin", coin[:300].assign(close=1.0), usd)      # a rerun cannot rewrite the call
    assert store.dollar_calls("bitcoin") == [(coin.index[299], 1, coin["close"].iloc[299])]
    dollar.report(store, "bitcoin", coin[:362], usd)
    assert dollar.score(store, "bitcoin", coin[:362])["n"] == 0
    assert dollar.score(store, "bitcoin", coin[:363]) | {"made": 0} == {"since": coin.index[299], "made": 0, "n": 1, "right": 1.0, "first_due": coin.index[362]}
    dollar.report(store, "bitcoin", coin[:500], usd)
    late = dollar.score(store, "bitcoin", coin)
    assert late["n"] == 3 and late["right"] == pytest.approx(1 / 3)


def test_no_dollar_history_means_no_signal(tmp_path):
    assert dollar.report(Store(str(tmp_path / "t.db")), "bitcoin", daily(np.ones(50) * 3), daily([100.0, 101.0], "2020-02-10")["close"]) is None
