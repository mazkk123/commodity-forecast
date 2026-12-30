import json
import re
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from forecaster import api, data


def test_key_figures_use_the_calendar_and_leave_gaps_empty():
    idx = pd.date_range("2024-01-01", periods=800).strftime("%Y-%m-%d")
    f = api.key_figures(pd.Series(np.arange(1.0, 801.0), index=idx))
    assert f["week"] == pytest.approx(800 / 793 - 1) and f["five"] is None and f["whole_year"]
    assert f["high"] == 800 and f["low"] == 800 - 364       # today and the 364 days before it: one year
    young = api.key_figures(pd.Series([2.0, 1.0, 4.0], index=idx[:3]))
    assert young["week"] is None and not young["whole_year"] and (young["low"], young["high"]) == (1, 4)


def test_every_market_has_a_heading_a_symbol_and_a_place_to_trade():
    marks = list(data.INSTRUMENTS.values())
    assert all(i.heading and i.ticker and "=" not in i.ticker for i in marks)
    assert len({i.ticker for i in marks}) == len(marks)
    trade = (Path(__file__).parents[2] / "mobile" / "src" / "Trade.tsx").read_text()
    listed = set(re.findall(r"^  '?([a-z-]+)'?: \[|(?<=\], )'?([a-z-]+)'?: \[", trade, re.M))
    assert {i.id for i in marks} <= {a or b for a, b in listed}


def test_published_page_holds_the_list_and_each_market_its_own_file(tmp_path, monkeypatch):
    from forecaster import publish
    from forecaster.store import Store
    dist = tmp_path / "mobile" / "dist"
    (dist / "_expo").mkdir(parents=True)
    (dist / "_expo" / "a.js").write_text("app()")
    (dist / "index.html").write_text('<title>x</title><script src="/_expo/a.js" defer></script>')
    (dist / "manifest.json").write_text('{"icons": [{}]}')
    for n in ("apple-touch-icon.png", "icon-512.png", "favicon.ico", "sw.js"):
        (dist / n).write_bytes(b"")
    monkeypatch.setattr(publish, "__file__", str(tmp_path / "backend" / "forecaster" / "publish.py"))
    monkeypatch.setattr(api, "store", Store(str(tmp_path / "t.db")))
    monkeypatch.setattr(api, "reports", lambda: {})
    monkeypatch.setattr(api, "currency_rates", lambda: {})
    monkeypatch.setattr(api, "commodity", lambda id: {"id": id, "report": None})
    monkeypatch.setattr(api.store, "report", lambda id: {})
    publish.main(str(tmp_path / "site"), refresh=False)
    page = json.loads((tmp_path / "site" / "forecasts.json").read_text())
    assert len(page["/commodities"]) == len(data.INSTRUMENTS) and not any(k.startswith("/commodities/") for k in page)
    assert json.loads((tmp_path / "site" / "markets" / "tesla.json").read_text())["id"] == "tesla"
