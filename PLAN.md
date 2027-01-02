# Plan

## Goal
A phone app that refreshes commodity prices daily, retrains on new and revised
values, and forecasts 1, 5 and 20 trading days ahead.

## Method
1. **One-Way Formula (William Dunnigan, 1957)** gives a signal `D` of +1, 0 or -1:

       D = +1   main trend up    (preliminary buy, then a confirming up bar)
       D = -1   main trend down  (mirror image)
       ln P(t+h) = ln P(t) + beta_h * D(t) * volatility(t) * sqrt(h)

   The rules for `D` are the book's. The last line is our translation: the book
   gives buy and sell signals, not price forecasts.

2. **Chaos theory**: past prices are rebuilt as a delay-embedded attractor; the
   closest past "twins" of today give a second forecast, and how fast twins
   separate gives a predictability measure. A surrogate test checks that the
   structure is not just noise.
3. **Machine learning** (ridge + gradient boosting) combines both with momentum
   and volatility. Its output is scaled by the skill shown on held-out data; no
   skill means the forecast is "no change" with an honest range.

## Checked against the book (28 Dec 2026)
Rewritten from the 1997 Pitman edition, pages 205-242; `dunnigan.py` lists each
rule with its page. The first version, guessed without the book, was mostly wrong:

| | Guessed | Book |
|---|---|---|
| Turning up | any setup, then a close above the prior high | a higher bottom (ASC) or a close above two tops (P2T), then a downswing, then an up bar that does not close lower |
| Setups | retest, closing reversal, narrow range, inside bar; valid 3 bars | retest (TOB), higher bottom (ASC), closing reversal (BR), for repeat signals only; no time limit |
| Cancelling | goes to neutral | only an unconfirmed early warning can be cancelled; the trend holds until the opposite reversal |
| Repeat signals | any | only at a better price than the last signal |

Tested on bars measured from three of the book's charts (figures 1.6-1.8): 11 of
its 12 marked signals come out at the printed prices. The miss, a repeat buy in
figure 1.7, is on a bar the book's own text says to skip. Figure 1.6 matches only
if one bar's low is a drawing slip; as printed, its first buy comes 5 bars later.
Figures 1.7 and 1.8 are unit tests. "One signal per swing" is inferred from the charts.

The operating plan (stops, splitting capital) is about risk, not prediction; see
"Stop-loss guide".

### Did the real rules forecast better? No.
Same data, up to 2,500 days, 14 markets, 3 horizons. Error relative to "no change":

| Average of 42 cases | Guessed rules | Book's rules |
|---|---|---|
| One-Way signal alone | 1.004 | 1.005 |
| Full model | 0.999 | 1.006 |
| Full model at 1 / 5 / 20 days | 1.000 / 0.999 / 0.999 | 1.002 / 1.000 / 1.016 |
| Trend direction right | 49.6% | 50.4% |
| 80% range held | 80% | 79% |
| Days between reversals | 20 | 73 |

Worst changes: iron ore 20 d 1.005 to 1.104, Brent 20 d 0.934 to 1.041. Best signal
alone: Solana 5 d, 0.994 (p = 0.12), not proven. Raw claims of 70% or more came
right 51% of the time (331 of 654), down from 58%.

This took two runs. The first (average 1.006) included the distance from the last
signal price, our own input, which can now drift for a year. It was dropped on
principle; the average stayed 1.006. We kept the book's rules and stopped there.

## More past data, tested (28 Dec 2026)
Each market was learning alone from at most 10 years. Two tests, with the rules for
adopting them fixed before the results were seen (14 markets, 3 horizons, up to
2,500 days each):

1. **Direction, one shared model: rejected.** Trained on the 14 markets plus 55
   others (381,000 more days: metal, energy and crop funds, miners, currencies,
   share indexes, coins) with six price trends up to a year long, season of the
   year, distance from the yearly high and low, dollar, shares and VIX. Average
   error against "no change" was 1.001 (separate models: 1.006), but it was better
   in only 18 cases and worse in 21, and needed to win both. Nothing proven; best
   p = 0.002 (iron ore, 5 days) against the 0.0012 needed.
2. **Width of the range: adopted.** How big moves will be is predictable. One
   volatility model (`ranges.py`) learns from daily high-low ranges, volatility over
   several spans and the VIX. The version in the app uses only feeds it already
   had. Range score (width plus a penalty for misses) improved in 38 of 42 cases,
   by 1.3% on average and 2-4% for oil; ranges are 1.8% narrower and hold 79.6%.

So more price history of the same kind is not what is missing. Data that might add
something, none of it free in daily form: futures curves with history, Chinese port
stocks and steel output, traders' positions (CFTC, weekly and free, but its site is
blocked from the build machine), shipping rates and exchange inventories.

## New coins and currencies (29 Dec 2026)
Pump.fun (PUMP) has traded since July 2025: 535 days, against the 1,700 the full model
needs. Markets with 400 to 1,700 days get a trend, a range and a stop-loss guide but no
direction forecast, and move to the full model by themselves once they have the history.
Checked on the first 900 days of 14 other coins: 80% ranges held 77% / 77% / 79% at
1 / 5 / 20 days. For PUMP itself 74% / 71% / 79%, over only 115 days.

Prices can be shown in 22 currencies. The model works in dollars; the app converts at
the latest rate, past prices included. Riyal and dirham use their official fixed rates.

## Three strategies, 30 days and 2 months ahead (29 Dec 2026): shown, not used
`outlook.py` draws the One-Way Formula, the Mandelbrot match and the Julia match against the real
price, with what each said one span ago and what it says now. 30 days is 21 market days for
commodities and 2 months is 42. The page shows one strategy or all side by side, and every
section on a market's page follows that choice.

- Mandelbrot looks for a new c every day. Julia keeps one c, chosen from prices before the test
  period, and looks for the starting point inside that c's Julia set. The choice lands on almost
  the same c for every market (about 0.251 + 0.001i, a slow drift).
- All are scored on the same past days over five years, 15 markets and both spans. Right about
  direction, pooled: One-Way 49.6%, Mandelbrot 48.3%, Julia 48.2%, all three agreeing 47.8%.
- Average miss against "no change": One-Way about equal, Julia 3% or more worse, Mandelbrot 25%
  or more worse. The grey 80% range held 79% to 89% (73% to 75% for Pump.fun, which is new).
- None of them touches the Buy/Sell/Wait verdict.

The Mandelbrot and Julia stop guides have a fixed stop (4 typical daily moves) and a predicted one that
follows the formula's path, less the gap that held on 9 in 10 matched days.

## Chaos-in-finance paper and noise tests (29 Dec 2026)
Klioutchnikov, Sigova & Beizerov, *Chaos Theory in Finance* (2017) is a discussion with no formula,
data or test. It concludes that accurate prediction is not possible, and that low-dimensional chaos
has little support in markets. Its references suggest four ideas, tested on 15 markets since 2017
(2020 or later for newer coins), each using only the past. Only search summaries of the references were read.

| Idea | Result |
|---|---|
| Clean the noise: trust each formula only as far as its finished forecasts earned, then average | Trust fell to 0-4%. Error 1.001 to 1.002 against "no change" (Mandelbrot had been 1.62), so harmless but no edge. Not adopted |
| Hurst exponent (Peters): follow the 60-day trend when prices persist, reverse it when not | Right 51.5% / 51.7%; under 50% in 2020-22; error equal to "no change". One lucky-looking result among many tried. Not adopted |
| Multifractal volatility (Mandelbrot; Calvet & Fisher) for the range | Range score 1.4% better at 30 days, none at 2 months. Not adopted |
| The app's own range model, so far used only up to 20 days, for the 30-day and 2-month range | Score 1.7% better in 13 and 11 of 14 markets. **Adopted**: ranges about 10% narrower today, held as often as before |

**Noise test (adopted, shown as "Luck does as well").** Each strategy's calls are slid to every other
start date, which keeps their rhythm and breaks their timing. Over 15 markets, 2 spans and 3
strategies none of the 90 tests came under 5% (about 4 would by chance); the median was 64%.

## Peters, *Chaos and Order in the Capital Markets* (1991) (29 Dec 2026)
Peters says himself that his method "does not yet offer forecasting ability" (chapter 13). His own
evidence is on shares, bonds and currencies. Tested here, past-only:

| Idea | Result |
|---|---|
| Hurst exponent on monthly returns, against the same returns shuffled | Bitcoin is the only one of 14 under 5% (p 0.025), about what chance gives. Longer monthly averages (oil since 1946, gold since 1971, copper and iron ore since 1992) look persistent, but averaging adds some of that |
| Follow the 1, 3, 6, 12 or 48-month trend | 12 months is best: 52.5% to 52.9%, p 0.07 to 0.09. Not adopted |
| Rebuild the "phase space" from detrended prices, 3 dimensions, 48-month cycle | Right 49% to 51%; error 16% to 31% worse than "no change" in all 14 markets. Rejected |
| Vaga's Coherent Market: trade only when the crowd and the fundamentals agree | Right 51% to 54%, p 0.12 or more. Rejected |
| Fundamentals alone: dollar, 10-year yield and Fed rate falling | See below |
| Volatility swings back, and depends on the span | **Adopted**: the range model now has its own 30-day and 2-month targets. Range score better in 11 and 14 of 14 markets (0.2% and 1.0%), held equally often |

**Weaker dollar, coins up: a lead, not proven.** Falling fundamentals looked right 55% over 9 weeks
since 2006, but failed on commodities (51% to 52% at best) and on unused data from 1973 to 2005 (48%).
The coins carried it. For coins, the 3-month change in the US dollar index alone was right 62% over
9 weeks and 56% over 4 weeks, and the combined rule 61% before 2020 and 60% after. It fades smoothly
for shorter and longer looks (52% to 61%) rather than being one lucky setting. Against it: coins
move together, so this is nearly one market with about 70 separate 9-week periods; it was picked from about
40 tries; bitcoin was 44% in 2015 and 49% in 2026; the forecast error improved by 3% for Bitcoin and
Ethereum and hardly at all elsewhere; and owning coins only on the signal made less than holding for
7 of 8 coins. Worth recording live before trusting.

## Stocks (29 Dec 2026)
Microsoft, Amazon, Apple, Nvidia, Oracle, Meta, Moderna, JPMorgan and Arm, from Yahoo:
closes adjusted for splits, not dividends, so "holding" is understated. They use the same model and three
strategies, with the S&P 500, Nasdaq, VIX, 10-year yield and dollar as outside influences. The app knows nothing of
earnings dates. Average over the nine since Dec 2021, right about direction at 30 days / 2 months:
One-Way 50% / 53%, Mandelbrot 51% / 54%, Julia 54% / 55%; none of 54 noise tests came under 5%.
Average miss against "no change": 1.00 / 1.00, 1.39 / 1.43 and 1.13 / 1.21. The range model beat plain
volatility by 2.5% and its ranges held 82%; adding stocks left the other markets' ranges as good as before.
Those averages were taken with Iron Mountain in the list and without Arm, which replaced it the same day. Arm
listed in September 2023, so it gets a range but no chance of rising until it has 1,700 days of prices. Its three
strategies were right 39% to 49% in under 100 overlapping tests, all worse than "no change".

## Dollar signal on the coin pages (29 Dec 2026): shown, being tested live
`dollar.py`: the opposite of the US dollar index's 91-day change, looking 63 days ahead. On weekly tests of
each coin's old prices it was right 57% to 64% (54% for Pump.fun, 67 tests), but it was picked on those same prices.
Each day's call is saved in `dollar_calls`, never rewritten, and scored 63 days later; the first is
due 1 Mar 2027. The record lives in the daily job's cached database, like the forecast record.
It has no part in Buy/Sell/Wait.

## Lyapunov exponents, news and events (29 Dec 2026)
- **"Detecting chaos in financial time series" (Yalamova and others).** Rolling largest Lyapunov exponent (Rosenstein), 1,000
  days, on 27 markets and the S&P 500: the exponent was no higher than that of the same days shuffled in 27 of 28. It
  predicted neither direction (49-51% right), falls, nor the size of moves. Not adopted. The paper calls its own evidence inconclusive.
- **News mood (two US newspaper indexes, Federal Reserve Bank of San Francisco's news sentiment, consumer confidence).** No
  signal was right in the same way before and after 2017 for any group; on size, news made ranges worse for commodities and coins and
  0.4% better for shares. Not adopted.
- **Interest-rate decisions and US jobs days.** Moves are 0.9 to 1.3 times as large; range scores changed by 0.2% or less. Not adopted.
- **Company results: adopted for ranges (`results.py`).** On the day, shares moved 3.9 times as much and the next-day range held 25%
  of the time. Dates are guessed from last year's (half within a day, 91% within a week). Widths measured up to 2016 improved the 2017-2026
  range score by 0.6% to 2.1% at every span, for 8 to 10 of 11 shares. After results the price kept going the same way 49-55% of the
  time, so nothing is said about direction. Tencent, Nintendo, NetEase and Arm have no such filing list here and are unchanged.
- **News tone for each company: not tested.** GDELT's free archive (daily tone since 2017) refused all 45 slow requests, asking for fewer.
- **Product launches: not tested.** No list of past launch dates.
- **EA** left the stock market on 4 August 2026. Tencent and Nintendo use their US dollar shares.

## Choosing how often to retrain (2 Jan 2027)
- Each strategy can be retrained daily (the default), or on the first bar of each week, month or quarter. All four are worked out nightly,
  so the choice is made on the phone. In between, a set's path runs on, and One-Way keeps its size of move (its up and down are rules).
- Julia's c used to be chosen once, from prices before the test period. It is now chosen anew at each retraining.
- On 57 markets and 5 years the interval did not matter: right 49% to 52% of the time for every strategy, interval and span. Mandelbrot
  missed by less when retrained less (1.40 times "no change" daily, 1.26 quarterly, 30 days ahead), but always by more than "no change".
  Choosing Julia's c from the last 750 days only was no better. Buy, Sell or Wait, the ranges and the alerts do not use this setting.

## Trend alerts (30 Dec 2026)
- After the nightly page goes up, `notify.py` compares its One-Way trends with the page it replaced and sends each phone at most one message.
  One-Way was chosen because it changes 8 times a year per market; over two years all 57 gave about 440 changes a year, on about 200 nights.
- By default the alert is a GitHub issue mentioning the owner, closed at once, so there is nothing to set up but the GitHub app.
- For alerts from the app itself there is no server: the phone makes its own signing key, and its address, key and choice of markets are kept as a repository secret.
  So a changed choice or list needs a new code.

## 57 markets and a layout like an exchange (29 Dec 2026)
- **List:** one row per market (name, symbol, what the strategies say, 30-day line, price, coloured change), grouped by sector, with
  sorting, a saved list, symbol search and a strip of indexes. From 1,000 points wide the list and the open market sit side by side.
- **Market page:** four tabs (Overview, Forecast, Stop-loss, Past results). Overview has a price chart from a week to five years and key figures.
- **27 more US-listed shares.** The results-day widths, fixed before these were looked at, improved the range score for 15 to 19 of
  the 25 with a filing list, and the 20-day range held 80% of the time on spans with results in them (72% before). Exxon is left out: its
  results stopped appearing in its list in May 2026. Of filings within 45 days, the last now counts as the results (Tesla files deliveries first).
- **Publishing** trains markets in parallel, and each market is its own file, loaded when opened. Workers are new processes given the
  already fitted range model.

## Live prices
The page checks for new prices and newly published forecasts every 5 minutes. Coins come straight
from Kraken's public price service. Copper, gold and silver come from a file on the `live` branch,
which `live.yml` renews with `live.py`. It asks to run every 10 minutes, but GitHub starts
scheduled jobs late: none ran in the first hour, and one daily run began five hours late. Prices
move; the forecasts are still made once a day. Iron ore and oil have
no live price: Yahoo's iron ore quote is frozen, and the oil forecasts use the EIA spot price.

## Large traders' positions and a fitted chaos curve (29 Dec 2026): tested, not adopted
**CFTC weekly report** (publicreporting.cftc.gov): speculators', funds' and small traders' net
positions and their changes, used only from after publication. 13 markets since 2017 (no iron ore:
its report stopped in 2017; coins used Bitcoin's). Direction for commodities went from 50.6% to
51.6% at 1 day, 49.8% to 51.4% at 5 and 51.1% to 52.0% at 20, on the days the model leaned. Error
beat the current model in 24 of 37 cases, but stayed at 1.000 to 1.002 against "no change".

**Lorenz curve fitted to the price** (120 days, best of 600 starts, then run on for 20 days) on 714
test days for six commodities. It fitted the past well (typically 76% of the wiggles around the
trend) and got direction right 52% / 51% / 50% at 1 / 5 / 20 days, with 1.5 to 3.7 times the error
of "no change". On a true Lorenz series it was right 95% to 100%. Continuing like the 20 most similar past
shapes gave 48% / 49% / 54% and also a larger error than "no change".

## Chaos models trained by backpropagation (29 Dec 2026): tested, not adopted
Three learned maps from delay vectors of recent moves (plus distance from the 60-day average
and a 250-day Hurst exponent) to the next move: a small neural network, a quadratic equation,
and a network whose core is the Mandelbrot iteration z -> z*z + c, with c learned. Refitted
every 250 days, tested on 87,932 unseen forecasts per model for 14 markets since 2017.
Error is against "no change" (below 1 is better), after shrinking by held-out skill.

| Model | Direction right | Error | Better / worse, of 42 |
|---|---|---|---|
| Neural network | 50.8% | 1.006 | 5 / 32 |
| Quadratic equation | 50.3% | 1.006 | 6 / 30 |
| Mandelbrot iteration | 50.7% | 1.006 | 3 / 32 |

The code is sound: on a truly chaotic series (Henon map) the Mandelbrot model's one-step
error was 0.026, and on pure noise it correctly claimed nothing. On market data it matched
past prices (correlation 0.57) but not new ones (0.04), so it memorised rather than learned.

## Fixed margins (29 Dec 2026)
Each market shows the chance of ending within 5%, 10% or 15% of today's price, from how far
its past forecasts were off, scaled to how jumpy it is now. Checked since 2017 using only
earlier results: chances of 60-70% came true 65% of the time, 80-90% came true 83%.
A 10% margin over 20 days held 83% of the time for commodities and 52% for coins.

## Testing back to 2017 (29 Dec 2026)
Tests now start in 2017, or once a market has 1,700 days of history (Bitcoin and Litecoin
2019, most other coins 2022, Solana December 2024). Over 87,932 forecasts for 14 markets the
model leaned up or down in 26% and was right 50.4% of the time; 80% ranges held 79.6%.
No year was above 54%. Claims of 70% or more were right 50% of the time (738).

Training window, on the same 75,899 test forecasts (error against "no change", below 1 is better):
last 2,500 days 1.0015, only 2017 onwards 1.0020, all history 1.0013. Direction right
50.4%, 50.2% and 51.0%. All history beat the current window in 11 of 42 cases and lost
in 12, so the window stays as it is.

## Opportunity summary and trading links (29 Dec 2026)
Each market opens with a verdict (buy at 70% chance of rising or more, sell at 30% or
less, otherwise wait), what 1,000 would likely become over 20 days, and where to exit.
"In" and "Out" now show how far off each forecast was next to the margin it was allowed.

Buy and Sell open that market in Coinbase, Kraken, eToro or TradingView. The page is
public and has no login, so it holds no account keys and places no orders. Placing orders
from inside the app would need a private server, a login and a broker's API.

## Stop-loss guide (28 Dec 2026)
`stops.py` follows the book's plan: lose at most one "profit factor" (PF), tighten
the stop at 0.5, 0.8, 1 and 1.2 PF of profit, then keep 40% of the best profit from
2 PF on; the quick version takes profit at 1 PF. The book sets PF at 30% of the
margin deposit. We have no margin feed, so PF is 4 typical daily moves: our own
stand-in, judged by eye from the book's grain charts and not tuned on results.

Every past signal, held until its stop or the opposite reversal, before costs
(signals in one trend overlap: iron ore's 54 come from about 16 trends; so these are not independent, nor a portfolio return):

| Market | Signals | Made money | Average with stops / without | Worst with / without |
|---|---|---|---|---|
| Iron ore 62% Fe | 54 | 61% | +10.7% / +23.7% | -8.4% / -31.1% |
| Copper | 649 | 33% | -0.4% / -0.3% | -25.0% / -23.3% |
| Gold | 609 | 34% | -0.2% / -0.5% | -9.9% / -16.9% |
| Silver | 701 | 32% | -0.5% / -1.2% | -29.1% / -32.3% |
| Brent crude | 188 | 37% | -0.7% / -1.7% | -27.9% / -104.9% |
| WTI crude | 196 | 37% | -2.1% / -4.5% | -30.7% / -104.3% |
| Bitcoin | 324 | 41% | +9.8% / +16.9% | -29.9% / -53.6% |
| Ethereum | 260 | 42% | +5.2% / +6.4% | -32.3% / -105.4% |
| BNB | 264 | 45% | +4.3% / +11.7% | -52.5% / -51.7% |
| Solana | 211 | 43% | +22.8% / +37.2% | -45.8% / -114.1% |
| XRP | 220 | 32% | +0.9% / -3.7% | -54.3% / -182.2% |
| Cardano | 281 | 36% | +2.6% / +8.4% | -34.5% / -119.7% |
| Dogecoin | 236 | 40% | +1.4% / +10.2% | -67.1% / -403.6% |
| Litecoin | 345 | 37% | +3.1% / +9.9% | -42.4% / -51.5% |

Stops cut the worst loss in 12 of 14 markets (not copper or BNB, where prices jumped
past the stop). They did not turn losing signals into
winning ones: copper, gold, silver, Brent and WTI still lost on average. Crypto gains
come mostly from its long rise.

## Earlier results, with the guessed rules (last ~1,600-2,500 trading days, walk-forward)
Error relative to "no change"; below 1.000 is better.

| | Horizon | One-Way alone | Chaos alone | Combined | p-value | 80% range held |
|---|---|---|---|---|---|---|
| Brent | 1 d | 1.002 | 1.030 | 1.000 | 0.52 | 80% |
| Brent | 5 d | 1.008 | 1.046 | 1.001 | 0.63 | 79% |
| Brent | 20 d | 1.027 | 1.077 | 0.943 | 0.12 | 80% |
| WTI | 1 d | 1.001 | 1.006 | 1.000 | 0.64 | 80% |
| WTI | 5 d | 1.004 | 1.058 | 1.000 | 0.78 | 79% |
| WTI | 20 d | 1.030 | 1.087 | 1.001 | 0.73 | 81% |

| Iron ore | 1 d | 1.002 | 1.029 | 0.994 | 0.19 | 80% |
| Iron ore | 5 d | 1.009 | 1.040 | 0.985 | 0.14 | 80% |
| Iron ore | 20 d | 1.011 | 1.077 | 1.013 | 0.74 | 80% |
| Copper | 1 / 5 / 20 d | 1.000 / 1.001 / 1.000 | 1.022 / 1.026 / 1.034 | 1.000 / 1.000 / 1.000 | 1.00 / 0.86 / 0.91 | 80% |
| Gold | 1 / 5 / 20 d | 1.001 / 1.004 / 1.005 | 1.017 / 1.013 / 1.021 | 1.000 / 1.002 / 1.022 | 0.49 / 0.65 / 0.82 | 79-80% |
| Silver | 1 / 5 / 20 d | 1.000 / 1.002 / 1.001 | 1.033 / 1.025 / 1.041 | 1.000 / 0.999 / 1.001 | 0.60 / 0.16 / 0.75 | 79-80% |
| Bitcoin | 1 / 5 / 20 d | 1.001 / 1.003 / 1.006 | 1.016 / 1.022 / 1.021 | 1.000 / 1.002 / 1.007 | 0.63 / 0.86 / 0.90 | 79-80% |
| Ethereum | 1 / 5 / 20 d | 1.000 / 1.002 / 1.003 | 1.024 / 1.032 / 1.052 | 1.000 / 1.000 / 1.003 | 0.33 / 0.68 / 0.95 | 79-81% |

The table above is prices only. No horizon is a proven improvement, and no commodity passes the
chaos test (iron ore p = 0.32, copper 0.05, gold 0.20, silver 0.18, Brent 0.13,
WTI 0.46, Bitcoin 0.80, Ethereum 0.54). The ranges are dependable; the direction is not.

Iron ore, Brent and WTI feeds have closes only (93% of iron ore days have no
high/low), so the One-Way rules ran on 5-day bars built from closes. Copper, gold,
silver, Bitcoin and Ethereum used true daily highs and lows.

### Outside influences (added 28 Dec 2026)
Each market also learns from daily moves in related markets: the dollar, US
yields, VIX, US and Chinese shares, steel makers, miners, oil companies, copper,
gold, and Bitcoin/Ethereum for the smaller coins. Chinese steel output and port
stocks have no free daily feed, so miners, steel and Chinese shares stand in.

Error relative to "no change" at 1 / 5 / 20 days, before and after:

| Market | Prices only | With outside influences |
|---|---|---|
| iron-ore | 0.994 / 0.985 / 1.013 | 0.994 / 0.974 / 1.005 |
| copper | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 |
| gold | 1.000 / 1.002 / 1.022 | 1.001 / 1.000 / 1.010 |
| silver | 1.000 / 0.999 / 1.001 | 1.000 / 1.001 / 0.998 |
| brent | 1.000 / 1.001 / 0.943 | 1.001 / 1.004 / 0.934 |
| wti | 1.000 / 1.000 / 1.001 | 0.998 / 1.000 / 0.989 |
| bitcoin | 1.000 / 1.002 / 1.007 | 1.000 / 1.001 / 1.004 |
| ethereum | 1.000 / 1.000 / 1.003 | 1.000 / 1.000 / 1.015 |
| bnb | 1.000 / 1.004 / 1.013 | 1.000 / 1.000 / 1.014 |
| solana | 1.001 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 |
| xrp | 1.000 / 1.009 / 1.013 | 1.001 / 1.004 / 1.002 |
| cardano | 1.000 / 1.002 / 1.003 | 1.001 / 1.000 / 1.004 |
| dogecoin | 1.001 / 1.002 / 1.000 | 1.002 / 1.001 / 1.016 |
| litecoin | 1.000 / 1.000 / 1.000 | 1.001 / 1.000 / 1.000 |

Better in 16 of 42 cases, worse in 12, the same in 14; average 1.0005 before and
0.9994 after. Best p-value 0.053 (iron ore, 5 days). "Proven" now needs p < 0.0012, the
usual 5% shared across 42 tests, because otherwise about two would pass by luck.

Factor values are at least a day old on purpose. With same-day values iron ore at
1 day scores 0.974 (p = 0.004), but shares such as Vale close hours after the iron
ore price is set, so nobody could have traded on them. With day-old values: 0.994 (p = 0.24).

### Buy and sell calls at 70% (added 28 Dec 2026)
The model's raw claims were overconfident. Over all 14 markets and 3 horizons,
raw claims of 70% or more were right 58% of the time (355 of 614). By market this
ran from 16% (XRP, 20 days) to 68% (iron ore, 5 days).

`calls.py` scales every claim back by one factor fitted to past results (0.33 on
this data). Fitted on the first half and checked on the second: claims averaging
53% came true 52% of the time, 57% came true 55%, 61% came true 55% (73 cases).
A corrected 70% needs a raw claim of 93%; the highest ever seen was 87%. So "None
today" is the expected answer until the model finds real skill. Lowering the
threshold or removing the correction would produce calls, but not better ones.

### Iron ore traps found
- Raw data seemed to give a proven edge (1 day: 0.977, p = 0.003). It was the
  jump when Yahoo switches contract each month, which cannot be traded. Inside a
  month the model was worse than no change. `remove_rolls` takes the jump out.
- The contract settles on a monthly average, so it calms down through the month.
  Without `month_cycle`, 1-day ranges held 56% of the time early in the month and
  98% late. Now 74% to 86%.
- Yahoo's live iron ore quote has been frozen since August 2021 and is ignored.

## Stages
- [x] 1. Formula, chaos and ML core, with leakage tests
- [x] 2. Walk-forward test on Brent and WTI
- [x] 3. Server: daily refresh, revisions, retraining, forecast track record
- [x] 4. Mobile app
- [x] 5. Verify iron ore, copper, gold and silver on the Yahoo feed
- [x] 6. Correct the rules against the book and re-test
- [x] 7. Host it: retrains daily on GitHub and installs from Safari
- [ ] 7b. App Store build (needs a paid Apple Developer account)
- [ ] 8. Licensed price feed before any public release (Yahoo's feed is unofficial)

Tuning rules repeatedly until a backtest looks good will produce a model that
fails live. Change rules because the book says so, then test once.
