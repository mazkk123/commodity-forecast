"""Tell the owner when a market's One-Way trend has changed.

    python -m forecaster.notify before.json after.json https://the-page/
    python -m forecaster.notify --test https://the-page/

before.json and after.json are the published forecasts.json of the last run and this one.

With nothing set up, a GitHub issue that mentions the repository's owner is made and closed again: the GitHub app shows it
as a notification. ALERT_ABOUT says which markets: stock (the default), commodity, crypto or all.

A phone can get them from this app itself instead. It is then an environment variable, NOTIFY or NOTIFY_2, holding the code the page's Alerts screen makes. A code can only be used to send that
phone a notification. Never print one, nor an error's text: it can hold the phone's address.
"""
from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
from pathlib import Path

PHONES = ("NOTIFY", "NOTIFY_2")
NAMED = 6       # more names than this do not fit


def changes(before: list[dict], after: list[dict]) -> list[dict]:
    """Markets whose trend is now up or down and was not before. A market that is new to the page has not changed."""
    old = {i["id"]: i["summary"]["state"] for i in before if i.get("summary")}
    return [{"id": i["id"], "name": i["name"], "kind": i["kind"], "state": i["summary"]["state"]}
            for i in after if i.get("summary") and i["id"] in old and i["summary"]["state"] not in (0, old[i["id"]])]


def wanted(found: list[dict], phone: dict) -> list[dict]:
    if phone["want"] == "mine":
        return [c for c in found if c["id"] in phone["ids"]]
    return [c for c in found if phone["want"] == "all" or c["kind"] == phone["want"]]


def message(found: list[dict]) -> dict:
    if len(found) == 1:
        c = found[0]
        up = c["state"] > 0
        return {"title": f"{'▲' if up else '▼'} {c['name']}: new {'uptrend' if up else 'downtrend'}",
                "body": f"The One-Way trend turned {'up' if up else 'down'}. It shows the direction so far, not what comes next.", "open": c["id"]}
    lines = []
    for sign, label in ((1, "▲ Now up"), (-1, "▼ Now down")):
        names = [c["name"] for c in found if c["state"] == sign]
        if names:
            more = f" and {len(names) - NAMED} more" if len(names) > NAMED else ""
            lines.append(f"{label}: {', '.join(names[:NAMED])}{more}")
    return {"title": f"{len(found)} trends changed", "body": "\n".join(lines), "open": ""}


def read(code: str) -> dict:
    phone = json.loads(base64.b64decode("".join(code.split())))
    if not phone["sub"]["endpoint"].startswith("https://") or phone["want"] not in ("mine", "stock", "all"):
        raise ValueError("not a code from the Alerts screen")
    return phone


def push(phone: dict, note: dict, page: str) -> None:
    from pywebpush import webpush
    site = "/".join(page.split("/")[:3])        # the sender's name: the library takes a site, not a page on it
    webpush(phone["sub"], json.dumps(note), vapid_private_key=phone["key"], vapid_claims={"sub": site}, ttl=24 * 3600, timeout=20)


def mention(note: dict, page: str) -> None:
    repo = os.environ["GITHUB_REPOSITORY"]
    text = f"@{repo.split('/')[0]} {note['body']}\n\n[Open the app]({page}{'#' + note['open'] if note['open'] else ''})"
    made = subprocess.run(["gh", "issue", "create", "-R", repo, "--title", note["title"], "--body", text], check=True, capture_output=True, text=True)
    subprocess.run(["gh", "issue", "close", made.stdout.strip().splitlines()[-1]], check=True, capture_output=True)      # nothing to do about it


TEST = {"title": "Alerts are working", "body": "You will hear from this app when a trend changes.", "open": ""}


def send(found: list[dict] | None, page: str) -> bool:
    """found: the changes, or None for a test message. False if a phone could not be reached."""
    ok, codes = True, {n: os.environ[n] for n in PHONES if os.environ.get(n, "").strip()}
    if not codes:
        want = os.environ.get("ALERT_ABOUT", "stock")
        mine = [] if found is None else [c for c in found if want in ("all", c["kind"])]
        if found is not None and not mine:
            print("Nothing changed.")
            return True
        try:
            mention(message(mine) if mine else TEST, page)
            print("Sent on GitHub.")
        except (subprocess.CalledProcessError, OSError, KeyError) as e:
            print(f"::warning::The alert could not be made on GitHub: {(getattr(e, 'stderr', '') or type(e).__name__).strip()[:200]}")
            return False
    for name, code in codes.items():
        try:
            phone = read(code)
        except Exception:
            print(f"::warning::{name} is not a complete code. Copy it again from the Alerts screen.")
            ok = False
            continue
        mine = [] if found is None else wanted(found, phone)
        if found is not None and not mine:
            print(f"{name}: nothing changed.")
            continue
        note = message(mine) if mine else TEST
        try:
            push(phone, note, page)
            print(f"{name}: sent.")
        except Exception as e:
            status = getattr(getattr(e, "response", None), "status_code", None)
            why = "alerts were turned off on it. Set them up again and save the new code" if status in (404, 410) else f"{type(e).__name__} {status or ''}"
            print(f"::warning::{name}: the phone could not be reached: {why}.")
            ok = False
    return ok


def main(args: list[str]) -> None:
    if args[0] == "--test":
        sys.exit(0 if send(None, args[1]) else 1)
    try:
        before = json.loads(Path(args[0]).read_text())["/commodities"]
    except (OSError, ValueError, KeyError):
        print("::warning::The last page could not be read, so changes are unknown and no alerts were sent.")
        return
    send(changes(before, json.loads(Path(args[1]).read_text())["/commodities"]), args[2])


if __name__ == "__main__":
    main(sys.argv[1:])
