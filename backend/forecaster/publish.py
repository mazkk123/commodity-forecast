"""Build the hosted web version: one self-contained page with the forecasts in it.

    python -m forecaster.publish site [--no-refresh]

Host the page anywhere; run this daily to retrain and replace it.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from . import api, service
from .data import INSTRUMENTS
from .store import now

ABOUT = ("Price forecast dashboard for iron ore, copper, gold, silver, oil, Bitcoin, Ethereum and other cryptocurrencies, and large US stocks. Pick one to see "
         "its price chart, forecasts for 30 days and 2 months, One-Way Formula signal and "
         "how the model did in past testing. Clean mobile layout with light and dark themes.")


def main(out: str, refresh: bool = True) -> None:
    failed = []
    for id in INSTRUMENTS:
        if refresh:
            api.run(id)
            if id in api._errors:
                failed.append(id)
    if all(api.store.report(id) is None for id in INSTRUMENTS):
        sys.exit("No forecasts available; page not built.")
    data = {"/commodities": api.commodities(), "/calls": api.buy_sell_calls(), "/rates": api.currency_rates()} | {f"/commodities/{id}": api.commodity(id) for id in INSTRUMENTS}

    dist = Path(__file__).resolve().parents[2] / "mobile" / "dist"
    html = (dist / "index.html").read_text()
    script = re.search(r'<script src="/(_expo/[^"]+)" defer></script>', html)
    # "<" is escaped so neither data nor code can close the script tag early
    data["/meta"] = {"build": script[1], "made": now()}
    blob = json.dumps(data).replace("<", "\\u003c")
    code = (dist / script[1]).read_text().replace("</script", "<\\/script")
    html = html.replace(script[0], f"<script>window.__FORECASTS__={blob}</script>\n<script>{code}</script>")
    html = html.replace("</title>", f'</title>\n    <meta name="claude:search" content="{ABOUT}" />', 1)
    html = re.sub(r'<link rel="(manifest|apple-touch-icon|icon)" href="/', r'<link rel="\1" href="./', html)
    target = Path(out)
    target.mkdir(parents=True, exist_ok=True)
    (target / "index.html").write_text(html)
    (target / "forecasts.json").write_text(json.dumps(data))    # open pages pick this up without reloading
    for name in ("apple-touch-icon.png", "icon-512.png", "favicon.ico"):
        (target / name).write_bytes((dist / name).read_bytes())
    manifest = json.loads((dist / "manifest.json").read_text())
    manifest["start_url"] = "./"
    manifest["icons"][0]["src"] = "./icon-512.png"
    (target / "manifest.json").write_text(json.dumps(manifest))
    print(f"Built {target / 'index.html'}" + (f"; kept old results for: {', '.join(failed)}" if failed else ""))


if __name__ == "__main__":
    main(sys.argv[1], "--no-refresh" not in sys.argv)
