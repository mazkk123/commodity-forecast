from forecaster import calls


def report(raw_up, claimed=0.75, n=1000, right=750):
    return {"forecasts": [{"h": 5, "raw_up": raw_up}],
            "backtest": [{"reliability": [{"claimed": claimed, "n": n, "right": right}]}]}


def test_honest_claims_are_kept_and_become_calls():
    s = calls.summary({("a", "A"): report(0.8), ("b", "B"): report(0.2), ("c", "C"): report(0.6)})
    assert [(c["id"], c["side"]) for c in s["calls"]] == [("a", "buy"), ("b", "sell")]
    assert [c["id"] for c in s["closest"]] == ["c"]


def test_overconfident_claims_are_scaled_back():
    s = calls.summary({("a", "A"): report(0.75, right=580)})
    assert s["calls"] == [] and abs(s["closest"][0]["chance"] - 0.58) < 0.01


def test_no_track_record_or_no_skill_means_no_call():
    assert calls.summary({("a", "A"): {"forecasts": [{"h": 1, "raw_up": 0.99}], "backtest": [{}]}})["calls"] == []
    assert calls.summary({("a", "A"): report(0.99, right=500)})["calls"] == []


def test_list_and_call_use_the_same_chance():
    r = {"forecasts": [{"h": 1, "raw_up": 0.55}, {"h": 5, "raw_up": 0.2}], "backtest": []}
    assert calls.strongest(r, 1.0)[0] == 5 and abs(calls.strongest(r, 1.0)[1] - 0.2) < 1e-9
    assert calls.strongest({"forecasts": []}, 1.0) is None
