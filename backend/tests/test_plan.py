import numpy as np
import pandas as pd
import pytest

from forecaster import stops
from forecaster.model import build
from forecaster.ranges import RangeModel


def bars(rows):
    return pd.DataFrame(rows, columns=["high", "low", "close"], index=[f"d{i}" for i in range(len(rows))], dtype=float)


@pytest.mark.parametrize("best,stop", [(0, -1), (0.5, -0.5), (0.8, -0.2), (1.0, 0), (1.2, 0.2), (1.9, 0.2), (2.0, 0.8), (5, 2.0)])
def test_stop_follows_the_books_schedule(best, stop):
    assert stops.stop_at(best) == pytest.approx(stop)


def test_book_example_wheat():
    # page 239: PF 5 cents; after 10 cents of paper profit, protect 4
    b = bars([(200, 199, 200), (206, 200, 205), (210, 206, 209), (209, 203, 204)])
    r = stops.follow(b, 0, 1, 5.0, 3)
    assert (r["open"], r["day"], r["price"]) == (False, 3, 204)


def test_stop_uses_earlier_days_only_and_fills_a_gap_at_the_close():
    b = bars([(100, 99, 100), (112, 96, 111), (90, 80, 85)])   # day 1: big range, stop still at 95
    r = stops.follow(b, 0, 1, 5.0, 2)
    assert (r["day"], r["price"]) == (2, 85)


def test_sell_mirrors_buy():
    r = np.random.default_rng(0).normal(0, 1, (300, 3)).cumsum(0)[:, 0] + 500
    up = bars(np.column_stack([r + 1, r - 1, r]))
    down = bars(np.column_stack([1000 - r + 1, 1000 - r - 1, 1000 - r]))
    a, b = stops.follow(up, 0, 1, 4.0, 299), stops.follow(down, 0, -1, 4.0, 299)
    assert a["day"] == b["day"] and a["price"] == pytest.approx(1000 - b["price"])


def path(seed, n=2600):
    g = np.random.default_rng(seed)
    v = np.zeros(n)
    for t in range(1, n):                        # calm and stormy spells
        v[t] = 0.95 * v[t - 1] + g.normal(0, 0.15)
    c = np.exp(4 + np.cumsum(0.01 * np.exp(v) * g.normal(size=n)))
    return pd.DataFrame({"high": c * 1.004, "low": c / 1.004, "close": c},
                        index=pd.bdate_range("2012-01-02", periods=n).strftime("%Y-%m-%d"))


def test_range_model_never_sees_the_future():
    vix = path(9)["close"]
    lr = lambda b: np.diff(np.log(b["close"]), prepend=np.log(b["close"].iloc[0]))
    a = [path(s) for s in (1, 2)]
    b = [d.copy() for d in a]
    for d in b:
        d.iloc[2300:] *= np.linspace(1.5, 3, 300)[:, None]
    m1, m2 = (RangeModel([(d, lr(d)) for d in s], vix) for s in (a, b))
    f1, f2 = m1.factor(a[0], lr(a[0]), 5), m2.factor(b[0], lr(b[0]), 5)
    np.testing.assert_allclose(f1[:2300], f2[:2300])
    assert f1[:300].tolist() == [1.0] * 300 and f1[1500:2300].std() > 0
    ds = build(a[0], 5, ranges=m1)
    np.testing.assert_allclose(ds.band, ds.scale * f1)
