from forecaster import live
from forecaster.data import INDEXES, INSTRUMENTS


def test_live_tickers_match_the_markets_and_bad_quotes_are_left_out(monkeypatch):
    assert live.INDEXES == {k: ref for k, (_, ref) in INDEXES.items()}
    assert all(INSTRUMENTS[k].ref == v for k, v in live.TICKERS.items() if k not in INDEXES)
    assert {k for k, i in INSTRUMENTS.items() if i.kind == "stock"} <= set(live.TICKERS)
    monkeypatch.setattr(live, "quote", lambda t: None if t == "GC=F" else {"price": 1.0, "time": 1})
    got = live.quotes()["prices"]
    assert "gold" not in got and len(got) == len(live.TICKERS) - 1
