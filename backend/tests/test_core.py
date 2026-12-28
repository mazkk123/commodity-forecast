import math

import numpy as np
import pandas as pd
import pytest

from forecaster import chaos, dunnigan
from forecaster.backtest import walk_forward
from forecaster.model import FEATURES, HORIZONS, Hybrid, build


def logistic(n, x=0.4):
    out = np.empty(n)
    for t in range(n):
        out[t] = x = 4 * x * (1 - x)
    return out


def bars_from(x, seed=9, noise=0.006):
    """OHLC bars around a log-price path."""
    r = np.random.default_rng(seed)
    c = np.exp(x)
    o = np.concatenate([[c[0]], c[:-1]])
    up, dn = np.abs(r.normal(0, noise, (2, len(x))))
    return pd.DataFrame({"high": np.maximum(o, c) * np.exp(up),
                         "low": np.minimum(o, c) * np.exp(-dn), "close": c})


def frame(rows):
    return pd.DataFrame(rows, columns=["high", "low", "close"])


# down, down, inside bar, then an up bar closing above the prior high
BUY = [(120, 115, 116), (108, 104, 105), (106, 101, 102), (105, 102, 104), (108, 103, 107)]


def test_setup_then_thrust_is_a_buy_and_a_break_nullifies():
    s = dunnigan.signals(frame(BUY + [(109, 104, 108), (104, 98, 99)]))
    assert list(s["state"]) == [0, 0, 0, 0, 1, 1, 0]
    assert s["event"][4] == "reversal" and s["setup"][4] == "inside"
    assert s["level"][4] == 101 and s["event"][6] == "nullified"


def test_closing_reversal_then_down_thrust_flips_to_a_sell():
    s = dunnigan.signals(frame(BUY + [(109, 104, 106), (104, 98, 99)]))
    assert s["state"][6] == -1 and s["setup"][6] == "reversal"


def test_thrust_without_setup_is_ignored():
    s = dunnigan.signals(frame([(110, 106, 107), (112, 107, 111), (114, 109, 113)]))
    assert (s["state"] == 0).all()


def test_sell_side_mirrors_buy_side():
    x = np.cumsum(np.random.default_rng(5).normal(0, 1, 800)) + 500
    r = np.abs(np.random.default_rng(6).normal(0, 1, (2, 800)))
    a = pd.DataFrame({"high": x + r[0], "low": x - r[1], "close": x})
    b = pd.DataFrame({"high": 1000 - a["low"], "low": 1000 - a["high"], "close": 1000 - x})
    sa, sb = dunnigan.signals(a), dunnigan.signals(b)
    assert (sa["state"] != 0).any()
    np.testing.assert_array_equal(sa["state"], -sb["state"])


def test_close_only_feed_uses_completed_blocks():
    c = np.exp(np.cumsum(np.random.default_rng(4).normal(0, 0.02, 1003)))
    d = pd.DataFrame({"high": c, "low": c, "close": c})
    full, cut = dunnigan.daily_signals(d), dunnigan.daily_signals(d[:777])
    pd.testing.assert_frame_equal(full[:777], cut)
    assert (full["state"] != 0).any()


def test_lyapunov_of_logistic_map_is_ln2():
    assert chaos.lyapunov(logistic(4000), 2, 1, steps=4) == pytest.approx(math.log(2), rel=0.15)


def test_chaos_test_separates_chaos_from_noise():
    yes = chaos.chaos_test(logistic(1500), 2, 1, 39)
    assert yes["nonlinear_structure"] and yes["horizon_days"] == pytest.approx(1 / math.log(2), rel=0.4)
    noise = np.random.default_rng(3).normal(size=1500)
    no = chaos.chaos_test(noise, 3, 1, 39)
    assert no["lyapunov"] > 0          # the classic trap: noise looks "chaotic"
    assert not no["nonlinear_structure"] and no["horizon_days"] is None


@pytest.mark.parametrize("h", HORIZONS)
def test_features_never_see_the_future(h):
    p = bars_from(np.cumsum(np.random.default_rng(0).normal(0, 0.02, 2200)))
    q = p.copy()
    q.iloc[1901:] *= np.linspace(1.5, 3, len(q) - 1901)[:, None]
    a, b = build(p, h), build(q, h)
    assert a.X.shape[1] == len(FEATURES)
    np.testing.assert_allclose(a.X[:1901], b.X[:1901])
    # and a model fitted at T is unaffected by anything after T
    np.testing.assert_allclose(Hybrid().fit(a, 1900).predict(a, 1900),
                               Hybrid().fit(b, 1900).predict(b, 1900))


def test_no_false_edge_on_random_walk_but_finds_a_real_one():
    e = np.random.default_rng(1).normal(0, 0.02, 3500)
    r = walk_forward(build(bars_from(4 + np.cumsum(e)), 5))
    assert not r["beats_random_walk"]
    assert r["hybrid"]["rmse_vs_random_walk"] < 1.02
    trend = e.copy()                      # returns that genuinely persist
    for t in range(1, len(e)):
        trend[t] += 0.5 * trend[t - 1]
    real = walk_forward(build(bars_from(4 + np.cumsum(trend)), 1))
    assert real["beats_random_walk"]
    assert 0.74 < real["band_coverage"] < 0.86
