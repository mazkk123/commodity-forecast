"""Build the hosted web version: a page with the list in it, and one file for each market.

    python -m forecaster.publish site [--no-refresh]

Host the page anywhere; run this daily to retrain and replace it.
"""
from __future__ import annotations

import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from multiprocessing import get_context
from pathlib import Path

from . import api, data, service
from .data import INSTRUMENTS
from .store import now

ABOUT = ("Price forecast dashboard for iron ore, copper, gold, silver, oil, Bitcoin, Ethereum and other cryptocurrencies, and large US stocks. Pick one to see "
         "its price chart, forecasts for 30 days and 2 months, One-Way Formula signal and "
         "how the model did in past testing. Clean mobile layout with light and dark themes.")


def start(times: dict, ranges: dict) -> None:
    """Give a worker what is already downloaded and fitted, so none of it is done twice."""
    service._factor_time.update(times)
    service._ranges.update(ranges)


def train(job: tuple) -> tuple[str, str | None]:
    id, got = job

    def fetched(_):
        if isinstance(got, Exception):
            raise got
        return got
    api.run(id, fetched)
    return id, api._errors.get(id)


def download(id: str):
    try:
        got = data.fetch(INSTRUMENTS[id])
        api.store.upsert_bars(id, got[0])
        return id, got
    except Exception as e:
        return id, RuntimeError(f"{type(e).__name__}: {e}")


def refresh_all() -> None:
    """Fetch everything, fit the shared range model once, then train the markets side by side."""
    with ThreadPoolExecutor(4) as pool:
        got = list(pool.map(download, INSTRUMENTS))
    for ref in data.FACTORS:
        try:
            service.factor_bars(api.store, ref)
        except Exception:
            api.log.exception("factor missing: %s", ref)
    service.range_model(api.store)
    # Fresh processes, not copies: the maths libraries can hang in a copied one. One thread each, as all cores are in use
    os.environ["OMP_NUM_THREADS"] = os.environ["OPENBLAS_NUM_THREADS"] = "1"
    with ProcessPoolExecutor(os.cpu_count(), get_context("spawn"), start, (service._factor_time, service._ranges)) as pool:
        api._errors.update({id: e for id, e in pool.map(train, got) if e})


def main(out: str, refresh: bool = True) -> None:
    if refresh:
        refresh_all()
    failed = list(api._errors)
    if all(api.store.report(id) is None for id in INSTRUMENTS):
        sys.exit("No forecasts available; page not built.")
    page = {"/commodities": api.commodities(), "/calls": api.buy_sell_calls(), "/rates": api.currency_rates(), "/indexes": api.indexes()}

    dist = Path(__file__).resolve().parents[2] / "mobile" / "dist"
    html = (dist / "index.html").read_text()
    script = re.search(r'<script src="/(_expo/[^"]+)" defer></script>', html)
    # "<" is escaped so neither data nor code can close the script tag early
    page["/meta"] = {"build": script[1], "made": now()}
    blob = json.dumps(page).replace("<", "\\u003c")
    code = (dist / script[1]).read_text().replace("</script", "<\\/script")
    html = html.replace(script[0], f"<script>window.__FORECASTS__={blob}</script>\n<script>{code}</script>")
    html = html.replace("</title>", f'</title>\n    <meta name="claude:search" content="{ABOUT}" />', 1)
    html = re.sub(r'<link rel="(manifest|apple-touch-icon|icon)" href="/', r'<link rel="\1" href="./', html)
    target = Path(out)
    target.mkdir(parents=True, exist_ok=True)
    (target / "index.html").write_text(html)
    (target / "forecasts.json").write_text(json.dumps(page))    # open pages pick this up without reloading
    (target / "markets").mkdir(exist_ok=True)                   # each market's own page, loaded when it is opened
    for id in INSTRUMENTS:
        (target / "markets" / f"{id}.json").write_text(json.dumps(api.commodity(id)))
    for name in ("apple-touch-icon.png", "icon-512.png", "favicon.ico", "sw.js"):
        (target / name).write_bytes((dist / name).read_bytes())
    manifest = json.loads((dist / "manifest.json").read_text())
    manifest["start_url"] = "./"
    manifest["icons"][0]["src"] = "./icon-512.png"
    (target / "manifest.json").write_text(json.dumps(manifest))
    print(f"Built {target / 'index.html'}" + (f"; kept old results for: {', '.join(failed)}" if failed else ""))


if __name__ == "__main__":
    main(sys.argv[1], "--no-refresh" not in sys.argv)
