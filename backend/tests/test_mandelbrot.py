import numpy as np
import pytest
import pandas as pd

from forecaster import julia, mandelbrot as m, outlook

AHEAD = 20


def bars(x):
    days = pd.bdate_range("2020-01-01", periods=len(x)).strftime("%Y-%m-%d")
    p = np.exp(x)
    return pd.DataFrame({"high": p * 1.002, "low": p * 0.998, "close": p}, index=days)


def test_recovers_its_own_formula_and_c_is_in_the_set():
    u = np.array([[0.95, 0.4, 0.6, 0.3]])
    true = 4 + 0.05 * m._basis(u, m.FIT + AHEAD)[0, :, 0]
    curve, c = m.match(true[:m.FIT], AHEAD)
    assert np.abs(curve - true).max() < 0.002
    z = 0
    for _ in range(2000):
        z = z * z + c
    assert abs(z) < 2


def test_follow_pays_fees_and_only_moves_when_held():
    price = np.array([100.0] * 21 + [110.0] * 20)
    assert m.follow(price, {0: False, 20: False, 40: False}, 0, 0, 20) == 1000
    assert abs(m.follow(price, {0: False, 20: True, 40: True}, 0, 0, 20) - 1100 * 0.998**2) < 1e-9


def test_outlook_uses_only_the_past():
    x = 4 + np.cumsum(np.random.default_rng(3).normal(0, 0.01, 480))
    b, state = bars(x), np.tile(np.r_[np.ones(30), -np.ones(30)], 8)
    a = outlook.report(b, state, False)
    assert len(a["days"]) == len(a["julia"]["fit"]) == len(a["mandelbrot"]["fit"]) == m.FIT and set(a["spans"]) == {"month", "two"}
    later = np.r_[x, x[-1] + np.cumsum(np.full(42, 0.05))]
    for s in a["spans"].values():
        assert len(s["real"]) == s["n"] and all(len(s[k]["votes"]) == s["n"] for k in ("oneway", "mandelbrot", "julia")) and len(s["oneway"]["recent"]) == outlook.RECENT
        f = s["mandelbrot"]
        assert len(f["path"]) == len(f["before"]) == s["h"] and s["low"] < np.exp(x[-1]) < s["high"]
        assert abs(f["path"][-1] / np.exp(x[-1]) - 1 - f["move"]) < 1e-9 and f["state"] == m.state_of(f["move"])
        # The future changes neither today's forecast nor what "one span ago" would now show for today
        h = s["h"]
        again = outlook.report(bars(later[: 480 + h]), np.r_[state, np.ones(h)], False)["spans"]
        same = next(v for v in again.values() if v["h"] == h)
        assert np.allclose(same["mandelbrot"]["before"], f["path"])
        assert abs(same["oneway"]["before"] / (np.exp(x[-1]) * (1 + s["oneway"]["move"])) - 1) < 1e-9
    assert outlook.report(bars(x[:300]), state[:300], False) is None


def test_strategies_retrain_on_the_first_bar_of_a_period():
    days = pd.bdate_range("2024-12-30", "2025-04-02").strftime("%Y-%m-%d")      # Monday to Wednesday
    first = lambda every: [days[i] for i in np.unique(outlook.trained_on(days, every))]
    assert first("month") == ["2024-12-30", "2025-01-01", "2025-02-03", "2025-03-03", "2025-04-01"]
    assert first("quarter") == ["2024-12-30", "2025-01-01", "2025-04-01"]
    assert first("week")[:3] == ["2024-12-30", "2025-01-06", "2025-01-13"]
    assert (outlook.trained_on(days, "day") == np.arange(len(days))).all()


def test_between_retrainings_the_old_path_runs_on():
    x = 4 + np.cumsum(np.random.default_rng(5).normal(0, 0.01, 480))
    b, state = bars(x), np.tile(np.r_[np.ones(30), -np.ones(30)], 8)
    o = outlook.report(b, state, False)
    for every, r in o["every"].items():
        a = b.index.get_loc(r["trained"])
        assert a == outlook.trained_on(b.index, every)[-1] and r["next"] > b.index[-1]
        curve, c = m.match(x[a - m.FIT + 1: a + 1], 120)        # only prices up to that day
        gone = len(x) - 1 - a
        said = r["spans"]["month"]["mandelbrot"]
        assert r["mandelbrot"]["c"] == [c.real, c.imag]
        assert np.allclose(r["mandelbrot"]["fit"], np.exp(curve[gone: gone + m.FIT]))
        assert abs(np.log1p(said["move"]) - (curve[gone + m.FIT - 1 + 21] - curve[gone + m.FIT - 1])) < 1e-9
        # The rules for up and down are the book's: retraining cannot change them
        assert r["spans"]["month"]["oneway"]["votes"] == o["spans"]["month"]["oneway"]["votes"]


def test_julia_finds_a_start_inside_its_set_and_chooses_c_from_the_past():
    j = julia.Julia(julia.c_of(0.98, 36), 60)
    path, inside = julia.orbits(np.array([0.35 + 0.25j]), j.c, m.FIT + 60)
    assert inside[0]
    true = 4 + 0.05 * path[0].real + 0.02 * path[0].imag
    curve, start = j.match(true[: m.FIT], 60)
    assert np.abs(curve - true).max() < 0.002 and julia.orbits(np.array([start]), j.c, 180)[1][0]
    x = 4 + np.cumsum(np.random.default_rng(8).normal(0, 0.01, 500))
    later = np.r_[x[:301], x[301:] + 3]
    assert julia.choose(x, 300, 60).c == julia.choose(later, 300, 60).c


def test_outlook_record_counts_only_days_with_a_direction():
    r = outlook.record(np.log([1.1, 1.0, 0.9]), np.array([1, 0, -1]), np.log([1.2, 1.5, 1.1]))
    assert r["right"] == 0.5 and abs(r["miss"] - (0.1 + 0.5 + 0.2) / 3) < 1e-9


def test_stops_sit_on_the_losing_side_and_only_tighten():
    x = 4 + np.cumsum(np.random.default_rng(5).normal(0, 0.01, m.FIT))
    curve = np.r_[x, x[-1] + np.linspace(0.002, 0.05, AHEAD)]
    for side in (1, -1):
        c = curve if side > 0 else 2 * x[-1] - curve
        fixed, moving = m.stop_paths(x if side > 0 else 2 * x[-1] - x, c, side, 0.01)
        assert side * (x[-1] - fixed[0]) > 0 and np.ptp(fixed) == 0
        assert side * (x[-1] - moving[0]) > 0 and (side * np.diff(moving) >= 0).all()


def test_stop_limits_the_loss_and_a_gap_fills_at_the_close():
    day = np.full(AHEAD, 100.0)
    stop, low = np.full(AHEAD, 95.0), day.copy()
    low[3] = 90
    assert abs(m.trade(day, low, day, 100, 1, stop) + 0.05) < 1e-12
    gone = np.r_[day[:3], np.full(AHEAD - 3, 80.0)]
    assert abs(m.trade(gone, gone, gone, 100, 1, stop) + 0.20) < 1e-12
    assert m.trade(day, low, day, 100, 1, None) == 0


def test_luck_is_small_only_for_calls_with_real_timing():
    rng = np.random.default_rng(3)
    real = rng.normal(size=300)
    assert outlook.luck(np.sign(real), real, 6) < 0.01
    assert np.mean([outlook.luck(rng.choice([-1, 1], 300), real, 6) for _ in range(200)]) > 0.4
    assert outlook.luck(np.zeros(300), real, 6) is None and outlook.luck(np.ones(10), real[:10], 6) is None


def test_livelier_weeks_ahead_widen_only_the_range():
    x = np.cumsum(np.random.default_rng(1).normal(0, 0.01, 600)) + 4
    calm, wild = np.ones(600), np.r_[np.ones(599), 2.0]
    a, b = (outlook.report(bars(x), np.ones(600), False, lambda h, f=f: f)["spans"]["two"] for f in (calm, wild))
    assert np.log(b["high"] / b["low"]) == pytest.approx(2 * np.log(a["high"] / a["low"]))
    assert a["julia"]["move"] == b["julia"]["move"] and a["held"] == b["held"]
