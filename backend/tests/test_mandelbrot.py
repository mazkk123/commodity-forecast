import numpy as np
import pandas as pd

from forecaster import mandelbrot as m


def bars(x):
    days = pd.bdate_range("2020-01-01", periods=len(x)).strftime("%Y-%m-%d")
    p = np.exp(x)
    return pd.DataFrame({"high": p * 1.002, "low": p * 0.998, "close": p}, index=days)


def test_recovers_its_own_formula_and_c_is_in_the_set():
    u = np.array([[0.95, 0.4, 0.6, 0.3]])
    true = 4 + 0.05 * m._basis(u, m.FIT + m.AHEAD)[0, :, 0]
    curve, c = m.match(true[:m.FIT])
    assert np.abs(curve - true).max() < 0.002
    z = 0
    for _ in range(2000):
        z = z * z + c
    assert abs(z) < 2


def test_follow_pays_fees_and_only_moves_when_held():
    price = np.array([100.0] * 21 + [110.0] * 20)
    assert m.follow(price, {0: False, 20: False, 40: False}, 0, 0) == 1000
    assert abs(m.follow(price, {0: False, 20: True, 40: True}, 0, 0) - 1100 * 0.998**2) < 1e-9


def test_report_uses_only_the_past():
    x = 4 + np.cumsum(np.random.default_rng(3).normal(0, 0.01, 420))
    a = m.report(bars(x))
    assert len(a["days"]) == m.FIT and len(a["curve"]) == m.FIT + m.AHEAD and len(a["past"]["runs"]) == 4
    assert a["state"] == (0 if abs(a["move"]) < m.FLAT else np.sign(a["move"]))
    later = np.r_[x, x[-1] + np.cumsum(np.full(30, 0.05))]
    assert np.allclose(m.match(later[300:420])[0], np.log(a["curve"]))
    assert m.report(bars(x[:250])) is None


def test_stops_sit_on_the_losing_side_and_only_tighten():
    x = 4 + np.cumsum(np.random.default_rng(5).normal(0, 0.01, m.FIT))
    curve = np.r_[x, x[-1] + np.linspace(0.002, 0.05, m.AHEAD)]
    for side in (1, -1):
        c = curve if side > 0 else 2 * x[-1] - curve
        fixed, moving = m.stop_paths(x if side > 0 else 2 * x[-1] - x, c, side, 0.01)
        assert side * (x[-1] - fixed[0]) > 0 and np.ptp(fixed) == 0
        assert side * (x[-1] - moving[0]) > 0 and (side * np.diff(moving) >= 0).all()


def test_stop_limits_the_loss_and_a_gap_fills_at_the_close():
    day = np.full(m.AHEAD, 100.0)
    stop, low = np.full(m.AHEAD, 95.0), day.copy()
    low[3] = 90
    assert abs(m.trade(day, low, day, 100, 1, stop) + 0.05) < 1e-12
    gone = np.r_[day[:3], np.full(m.AHEAD - 3, 80.0)]
    assert abs(m.trade(gone, gone, gone, 100, 1, stop) + 0.20) < 1e-12
    assert m.trade(day, low, day, 100, 1, None) == 0
