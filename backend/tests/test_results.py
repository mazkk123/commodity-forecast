import json

import numpy as np
import pandas as pd

from forecaster import data, results
from forecaster.store import Store


def test_reaction_day_and_extra_filings():
    # 21:05 UTC in January is after the open; 11:30 is before it. Early sales figures give way to the results
    sent = ["2026-01-28T21:05:00", "2025-10-02T13:00:00", "2025-10-30T10:30:00"]
    assert results.days(sent) == ["2025-10-30", "2026-01-29"]
    # this year's early filing alone is not the results yet
    assert results.days([*sent, "2026-10-01T13:00:00"]) == ["2025-10-30", "2026-01-29"]


def test_next_results_are_guessed_from_the_past_only():
    past = ["2025-01-30", "2025-05-01", "2025-07-31", "2025-10-30", "2026-01-29"]
    days = pd.Index(["2025-10-29", "2025-10-30", "2026-01-28", "2026-01-29", "2026-01-30"])
    got = results.expected(days, past)
    np.testing.assert_array_equal(got, [92, 91, 1, 91, 90])      # guesses: 29 January, then 30 April
    np.testing.assert_array_equal(got[:3], results.expected(days, past[:4])[:3])     # later results change nothing earlier
    late = results.expected(pd.Index(["2026-02-05", "2026-03-20"]), past[:4])        # overdue, then on to 30 April
    assert late[0] == 1 and late[1] == 41


def test_range_widens_only_when_results_are_due():
    class Flat:
        def factor(self, bars, r, h):
            return np.ones(len(bars))
    idx = pd.date_range("2026-01-01", periods=60).strftime("%Y-%m-%d")
    past = ["2025-02-05", "2025-05-07", "2025-08-06", "2025-11-05"]      # next guess: 4 February
    f = results.Aware(Flat(), past).factor(pd.DataFrame(index=idx), np.zeros(60), 5)
    assert f[idx.get_loc("2026-01-27")] == 1 and f[idx.get_loc("2026-01-28")] == results.WIDER[5]


def test_dead_feed_uses_saved_dates_and_new_ones_are_kept(tmp_path):
    def down(_):
        raise OSError("down")
    store = Store(str(tmp_path / "t.db"))
    before = results.known(store, "apple", down)
    assert len(before) > 60 and results.known(store, "bitcoin", down) == []
    assert results.known(store, "apple", lambda i: ["2027-01-28T21:30:00"])[-1] == "2027-01-29"
    assert results.known(store, "apple", down)[-1] == "2027-01-29"


def test_every_filer_is_a_stock_with_a_saved_copy():
    saved = json.loads(results.SAVED.read_text())
    assert set(saved) == set(results.FILERS) and all(data.INSTRUMENTS[i].kind == "stock" for i in saved)
