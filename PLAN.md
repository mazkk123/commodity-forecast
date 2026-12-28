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

Not used: the operating plan (stops, splitting capital), which is about risk.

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
