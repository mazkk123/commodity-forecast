# Commodity Forecast

`backend/` fetches, trains and serves forecasts. `mobile/` is the Expo app.
See [PLAN.md](PLAN.md) for the method, test results and open items.

## Start (needs Python 3.11 or newer)
    python3 start.py          # Windows: py start.py

It installs what it needs, starts the server and prints an address such as
`http://192.168.1.20:8000`. The first run trains 57 markets (30 to 60 minutes, as one after another; the hosted page trains them side by side).
Keep it running: it serves the app and does the daily retraining.

## Host it as a web page
`python -m forecaster.publish site` (run in `backend/`) retrains and writes one
self-contained page to `site/`. `.github/workflows/daily.yml` does this every
day on GitHub's servers and publishes it to GitHub Pages, so no computer of
yours has to stay on. A Pages site is readable by anyone with the address.

## Put it on an iPhone
On the same Wi-Fi, open the printed address in Safari, tap Share, then
Add to Home Screen. The app needs the server to be reachable to open.

## Trend alerts on an iPhone (iOS 16.4 or newer)
Open the app from its Home Screen icon, tap 🔔 and follow the steps. The code it makes is saved as the repository secret `NOTIFY`
(`NOTIFY_2` for a second device). Then run **Actions > Test alert** to check it. Alerts go out after the nightly update.

## Change or build the app (needs Node)
    cd mobile && npm install
    npx expo export --platform web      # rebuild the home-screen version
    EXPO_PUBLIC_API_URL=http://<server>:8000 npx expo run:ios --device --configuration Release

The last line builds a native iPhone app and needs a Mac with Xcode. Change
`bundleIdentifier` in `mobile/app.json` to one of your own first.

The API has no login; add one before exposing it to the internet.

## Test
    cd backend && ../.venv/bin/python -m pytest
    ../.venv/bin/python -m scripts.research prices.csv    # date,close[,high,low]

Forecasts are uncertain and are not financial advice.
