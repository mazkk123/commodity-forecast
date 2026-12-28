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


# Weekly high,low,close measured from two charts in the 1997 Pitman edition.
SMELTING = """
    37.75,35.375,37.5 37.625,35.25,35.5 36.125,34.875,35.75 36,35,35.375 35.375,32.75,33.75 34.125,32.125,33.75
    33.875,32.125,33.875 34.625,31.125,31.75 32,31.125,31.875 32.375,31.625,31.75 31.75,30.25,31.5 32,31.125,31.875
    33.125,31.625,33 33.5,31.5,32 32.375,31,31.125 31.5,30.75,31 31,28.5,29.25 29.375,28.5,28.875
    29,27,27.5 27.375,25.5,26.5 28,25.875,27.875 28.625,27.5,28.5 28.25,27,27.375 28.625,27.25,28.5
    29,27.75,28.75 29.25,28.125,29.125 30.125,28.5,29.875 29.875,28.25,29.5 29.5,28,28.125 28.25,27.5,28.125
    30.75,28,30.375 30.125,29.5,29.5 30,28.75,29.5 29.5,28.25,28.75 28.75,27.75,28 30.5,27.875,29.5
    30.5,29.25,30 30.875,29.625,30.75 31,30.5,30.75 30.875,29.625,30.375 30.875,30,30.5 30.5,29.5,29.5
    29.625,28.625,29.375 30.625,28.75,30.625 32.625,30,32.125 32,30.75,31.75 32,30.5,31.625 33.625,32.5,33.5
    35.5,33.5,35.25 36,34.75,35.375 35.75,33.25,34.375 35,33.125,34.25 34.75,32.75,34.375 36,34.375,35.25"""   # Fig 1.7, American Smelting 1953-54
RADIATOR = """
    23.5,22.625,23.25 24.75,23.125,24.375 24.625,24,24.5 24.5,23.75,24 25.5,23.75,25.25 27.5,25.125,27
    27.25,25.875,26 26.875,25.625,26.875 27,25.25,26 26.25,25.25,25.5 25.875,25.25,25.375 26,25.25,25.75
    25.5,24.625,24.625 24.75,23.75,24 24.25,23.625,23.875 24.75,23.625,24.75 24.875,23.875,24 24.375,23,24.125
    24.125,23.125,23.5 24.75,23.625,24.625 23.625,21.625,23.25 23.5,22.625,22.75 22.75,21.625,21.875 23.25,21.625,23
    23.125,22.125,22.25 23.625,22.25,23.25 23.75,22.75,23.75 23.875,22.25,22.375 22.75,21.75,22.375 23.5,21.875,22.25
    22.375,21.875,22.25 22.25,21.75,22.125 24.125,22,23.5 23.75,23.125,23.375 23.25,22.5,23 23.875,22,23
    23,21.75,22 22.25,21.5,21.5 22,21.375,21.875 22.5,21.5,22.375 22.875,22,22.625 22.625,22.25,22.375"""   # Fig 1.8, American Radiator 1955


def chart(text):
    return frame([[float(v) for v in bar.split(",")] for bar in text.split()])


def fired(s):
    e = s[s["event"] != ""]
    return list(zip(e["event"], e["setup"], e["level"]))


def test_book_sell_example():
    s = dunnigan.signals(chart(RADIATOR), trend=1)
    assert fired(s) == [("reversal", "DES", 23.25), ("repeat", "TR", 22.375),
                        ("repeat", "TR", 22.25), ("repeat", "TOT", 22.0)]
    assert s["prelim"][19] == -1 and s["state"].iloc[-1] == -1


def test_book_buy_example():
    # The chart also marks a repeat buy at 30 1/2, on a bar inside the previous
    # bar's range. The text (p. 208) rules such bars out, and we follow the text.
    s = dunnigan.signals(chart(SMELTING), trend=-1)
    assert fired(s) == [("reversal", "ASC", 29.5), ("repeat", "TOB", 30.625), ("repeat", "BR", 34.375)]


def test_no_reversal_without_a_preliminary_signal_or_on_a_weak_close():
    s = dunnigan.signals(frame([(110, 106, 107), (112, 107, 111), (114, 109, 113)]))
    assert (s["state"] == 0).all()
    d = chart(RADIATOR)
    d.loc[20, "close"] = d.loc[19, "close"] + 0.125      # first down bar closes higher
    assert dunnigan.signals(d, trend=1)["event"][20] == ""


def test_preliminary_signal_is_nullified():
    d = chart(RADIATOR)[:20]                              # preliminary sell pending
    more = frame([(30, 26, 29), (31, 28, 30), (29, 27, 28)])  # upswing wholly above it
    s = dunnigan.signals(pd.concat([d, more], ignore_index=True), trend=1)
    assert s["prelim"][19] == -1 and s["prelim"].iloc[-1] == 0 and s["state"].iloc[-1] == 1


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
