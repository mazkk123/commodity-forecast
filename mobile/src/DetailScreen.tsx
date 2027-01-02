import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { isHostedPage, load, requestRefresh, type Detail } from './api';
import { Chart } from './Chart';
import { Scorecard } from './Scorecard';
import { RateNote, useMoney } from './currency';
import { horizonLabel, onTrend, pct, signed, stateLabel, trendColor, trendLabel, useTheme } from './theme';
import { useDates } from './dates';
import { RefreshLine, useLatest, useLive } from './live';
import { Settings } from './Settings';
import { Margins, Opportunity } from './Opportunity';
import { FormulaSwitch, NAMES, RetrainChoice, retrained, SpanSwitch, useFormula } from './formula';
import { KeyFigures, PriceChart } from './PriceChart';
import { Star } from './favourites';
import { Finished, StopTable, Thousand } from './Results';
import { DollarSignal } from './DollarSignal';
import { ResultsDay } from './ResultsDay';
import { HowItWorks } from './Sets';
import { Outlook } from './Outlook';
import { PathStops } from './PathStops';
import { strongest, verdict } from './verdict';
import { Trade } from './Trade';
import { StopGuide } from './StopGuide';
import { Card, Foldout, Row } from './ui';

// The book's pattern codes, in plain words
const PATTERNS: Record<string, string> = {
  ASC: 'Higher low', DES: 'Lower top', P2T: 'Broke 2 tops', P2B: 'Broke 2 lows',
  TOB: 'Low retest', TOT: 'Top retest', BR: 'Low turned', TR: 'Top turned',
};

const TABS = ['Overview', 'Forecast', 'Stop-loss', 'Past results'] as const;

export function DetailScreen({ id, onBack }: { id: string; onBack: (() => void) | null }) {
  const t = useTheme();
  const { money, unit } = useMoney();
  const { day, moment } = useDates();
  const [d, setD] = useState<Detail | null>(null);
  const [notice, setNotice] = useState('');
  const [pulling, setPulling] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');

  const reload = useCallback(async () => {
    try {
      const { data, stale } = await load<Detail>(`/commodities/${id}`);
      setD(data);
      setNotice(stale ? 'Server unreachable. Showing the last saved copy.' : data.error ?? '');
    } catch {
      setNotice('Server unreachable, and nothing is saved on this phone yet.');
    }
  }, [id]);

  const { version } = useLive();
  const latest = useLatest();
  useEffect(() => { reload(); }, [reload, version]);
  // While the server is training, check back until it finishes.
  useEffect(() => {
    if (!d?.refreshing) return;
    const timer = setInterval(reload, 3000);
    return () => clearInterval(timer);
  }, [d?.refreshing, reload]);

  const retrainNow = async () => {
    try {
      const r = await requestRefresh(id);
      if (r.started) setD((p) => p && { ...p, refreshing: true });
      else setNotice(r.reason ?? '');
    } catch {
      setNotice('Server unreachable. Try again later.');
    }
  };
  const pull = async () => { setPulling(true); await reload(); setPulling(false); };

  const body = { color: t.text, fontSize: 14, lineHeight: 20 } as const;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const r = d?.report;
  const { shown, span, retrain } = useFormula();
  const seen = r ? latest(id, r) : null;
  const o = r?.outlook ? retrained(r.outlook, retrain) : null;
  const best = r ? strongest(r.forecasts) : undefined;
  const anyEdge = r?.backtest.some((b) => b.beats_random_walk);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        {onBack && (
          <Pressable onPress={onBack} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: t.series, fontSize: 16 }}>‹ Markets</Text>
          </Pressable>
        )}
        <View style={{ flex: 1 }} />
        {d && <Star id={d.id} name={d.name} />}
        <Settings label="Settings" title="Settings" />
      </View>
      {!!notice && <Text style={[small, { marginBottom: 12 }]}>{notice}</Text>}
      {!d && !notice && <ActivityIndicator />}
      {d && !r && <Text style={body}>{d.refreshing ? 'Fetching prices and training…' : 'No forecast yet.'}</Text>}
      {d && r && (
        <>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 22, fontWeight: '700' }}>
            {d.name} <Text style={{ color: t.muted, fontSize: 15, fontWeight: '400' }}>{d.symbol}</Text>
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10, marginTop: 2 }}>
            <Text style={{ color: t.text, fontSize: 34, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{money(seen!.price)}</Text>
            <Text style={{ color: t.muted, fontSize: 14 }}>{unit(d.unit)}</Text>
            <View style={{ borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: trendColor(t, Math.sign(seen!.change)) }}>
              <Text style={{ color: onTrend(t), fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{signed(seen!.change)}</Text>
            </View>
          </View>
          <Text style={[small, { marginTop: 2 }]}>{seen!.time ? `Price at ${moment(seen!.time)}, against the last close` : `Close of ${day(r.origin)}, against the day before`}</Text>

          <RateNote />

          <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: t.line, marginTop: 10, marginBottom: 14 }}>
            {TABS.map((x) => (
              <Pressable key={x} onPress={() => setTab(x)} accessibilityRole="tab" accessibilityState={{ selected: x === tab }}
                style={{ flexGrow: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: x === tab ? t.text : 'transparent' }}>
                <Text style={{ color: x === tab ? t.text : t.muted, fontSize: 15, fontWeight: x === tab ? '600' : '400' }}>{x}</Text>
              </Pressable>
            ))}
          </View>
          {tab !== 'Overview' && <FormulaSwitch />}
          {(tab === 'Stop-loss' || tab === 'Past results') && !(tab === 'Stop-loss' && shown === 'oneway') && <SpanSwitch />}

          {tab === 'Overview' && (
            <>
              <PriceChart r={r} now={seen!} />
              <Opportunity r={r} />
              <Trade id={d.id} name={d.name} r={r} />
              <KeyFigures r={r} price={seen!.price} />
              {!!r.dollar && <DollarSignal s={r.dollar} />}
              {!!r.results?.next && <ResultsDay s={r.results} next={r.results.next} />}
              <Text style={[small, { marginBottom: 12 }]}>{d.note}.</Text>
            </>
          )}

          {tab === 'Forecast' && (
            <>
              {o ? <Outlook o={o!} daily={d.kind === 'crypto'} answer={r.young ? 'Wait. This market is too new to judge' : `${verdict(best!.chance_up)}, with a ${pct(best!.chance_up, 0)} chance of rising`} />
                : <Text style={[body, { marginBottom: 12 }]}>There is no 30-day forecast here yet: too little price history, or the last update failed.</Text>}
              {!!r.outlook && <Card title="Retraining"><RetrainChoice o={r.outlook} /></Card>}
              {(shown === 'mandelbrot' || shown === 'julia') && !!o && <Foldout title="How it works"><HowItWorks o={o} which={shown} every={retrain[shown]} /></Foldout>}
              {shown === 'oneway' && <Foldout title="Signals">
              <Card title="One-Way Formula signal">
                <Text style={{ color: t.text, fontSize: 20, fontWeight: '600' }}>Main trend: {trendLabel(r.signal.state)}</Text>
                {r.signal.level !== null && (
                  <Text style={body}>Last signal at {money(r.signal.level)}</Text>
                )}
                {!!r.signal.prelim && (
                  <Text style={body}>Early warning: the trend may be turning {r.signal.prelim > 0 ? 'up' : 'down'}, not confirmed yet.</Text>
                )}
                <View style={{ marginTop: 8 }}>
                  <Row head cells={['Date', 'Signal', 'Type', 'Pattern']} />
                  {r.signal.events.map((e) => (
                    <Row key={e.date} cells={[day(e.date), stateLabel(e.state), e.event, PATTERNS[e.setup] ?? '–']} />
                  ))}
                </View>
              </Card>
              </Foldout>}
            </>
          )}

          {tab === 'Stop-loss' && (
            <>
              {shown === 'oneway' ? !!r.plan && <StopGuide plan={r.plan} monthlyRoll={d.monthly_roll} />
                : !o ? null : shown === 'all' ? <StopTable r={r} o={o} />
                  : <PathStops name={NAMES[shown]} s={o.spans[span][shown].stops} days={o.spans[span].h} />}
              {!(shown === 'oneway' ? r.plan : o) && <Text style={[body, { marginBottom: 12 }]}>There is no stop-loss guide here yet: too little price history.</Text>}
            </>
          )}

          {tab === 'Past results' && (
            <>
              {!!o && <Finished o={o} />}
              {!!o && <Thousand o={o} />}
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 16, fontWeight: '700', marginTop: 4 }}>The app’s own model</Text>
              <Text style={[small, { marginBottom: 10 }]}>This one decides Buy, Sell or Wait. It does not change with the strategy above.</Text>
                        <Foldout title="Price range, next 20 days">
              <Card title="Price and 80% forecast range">
                <Chart history={r.history} forecasts={r.forecasts} />
                {d.monthly_roll && (
                  <Text style={[small, { marginTop: 8 }]}>
                    Range is for the current contract. The charted price can jump at month end, when the feed moves to the next one.
                  </Text>
                )}
                <View style={{ marginTop: 12 }}>
                  <Row head cells={[d.note.includes('every day') ? 'Days ahead' : 'Trading days', 'Low', 'High', 'Chance of rising']} />
                  {r.forecasts.map((f) => (
                    <Row key={f.h} cells={[horizonLabel(f.h), money(f.low), money(f.high), r.young ? 'Too new' : pct(f.chance_up, 0)]} />
                  ))}
                </View>
                <Text style={[small, { marginTop: 8 }]}>50% is a coin flip. The app calls a buy at 70% or more and a sell at 30% or less.</Text>
              </Card>
              </Foldout>
              <Foldout title="Choose your margin"><Margins r={r} /></Foldout>

              <Foldout title="Model forecasts vs actual"><Scorecard tests={r.backtest} /></Foldout>

              <Foldout title="Tests and details">
              <Card title="Can you rely on the direction?">
                <Text style={body}>
                  {r.young ? 'This market is too new to test a direction on, so only its range is forecast.' : anyEdge
                    ? 'At one or more horizons the model beat “tomorrow equals today” by more than luck would explain in past testing.'
                    : 'Not yet. In past testing the model did not reliably beat “tomorrow equals today”. Rely on the range, not the direction.'}
                </Text>
                <View style={{ marginTop: 8 }}>
                  <Row head cells={['Horizon', 'Error vs no-change', 'In range', 'Proven']} />
                  {r.backtest.map((b) => (
                    <Row key={b.h} cells={[horizonLabel(b.h), signed(b.hybrid.rmse_vs_random_walk - 1),
                      pct(b.band_coverage, 0), b.beats_random_walk ? '✓ Yes' : '✕ No']} />
                  ))}
                </View>
                <Text style={[small, { marginTop: 8 }]}>Below zero is better than no-change. “In range” should be near 80%.</Text>
              </Card>

              {r.factors.length > 0 && <Card title="Outside influences">
                <Text style={small}>The model also learns from these, using only values from before the day it forecasts from.</Text>
                <View style={{ marginTop: 8 }}>
                  <View style={{ flexDirection: 'row', paddingVertical: 7 }}>
                    <Text style={{ flex: 2, fontSize: 12, color: t.muted }}>Influence</Text>
                    <Text style={{ flex: 1, fontSize: 12, color: t.muted, textAlign: 'right' }}>1 day</Text>
                    <Text style={{ flex: 1, fontSize: 12, color: t.muted, textAlign: 'right' }}>20 days</Text>
                  </View>
                  {(r.factors ?? []).map((x) => (
                    <View key={x.name} style={{ flexDirection: 'row', paddingVertical: 7, borderTopWidth: 1, borderTopColor: t.line }}>
                      <Text style={{ flex: 2, fontSize: 14, color: t.text }}>{x.name}</Text>
                      <Text style={{ flex: 1, fontSize: 14, color: t.text, textAlign: 'right' }}>{signed(x.change_1d)}</Text>
                      <Text style={{ flex: 1, fontSize: 14, color: t.text, textAlign: 'right' }}>{signed(x.change_20d)}</Text>
                    </View>
                  ))}
                </View>
              </Card>}

              {r.chaos && <Card title="Chaos check">
                <Text style={body}>
                  {r.chaos.nonlinear_structure && r.chaos.horizon_days
                    ? `Found repeatable non-random structure. It fades after about ${r.chaos.horizon_days.toFixed(1)} days.`
                    : 'No chaotic structure that can be told apart from random noise.'}
                </Text>
                <Text style={small}>Surrogate test p = {r.chaos.p_value.toFixed(2)}; Lyapunov exponent {r.chaos.lyapunov.toFixed(2)} per day</Text>
              </Card>}
              {r.track_record.length > 0 && (
                <Card title="Live track record">
                  <Row head cells={['Horizon', 'Forecasts', 'In range', 'Avg miss', 'No-change miss']} />
                  {r.track_record.map((x) => (
                    <Row key={x.h} cells={[horizonLabel(x.h), String(x.n), pct(x.in_band, 0), money(x.mae), money(x.random_walk_mae)]} />
                  ))}
                </Card>
              )}
              </Foldout>
            </>
          )}

          {isHostedPage ? <RefreshLine /> : (
            <Pressable onPress={retrainNow} disabled={d.refreshing} accessibilityRole="button"
              style={{ backgroundColor: t.series, opacity: d.refreshing ? 0.5 : 1, borderRadius: 10, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '600' }}>
                {d.refreshing ? 'Training…' : 'Fetch latest and retrain'}
              </Text>
            </Pressable>
          )}
          <Text style={[small, { marginTop: 12 }]}>
            Trained {moment(r.updated)} on {r.days.toLocaleString()} days ({r.added} new, {r.revised} revised).
            {isHostedPage ? ' ' : ' Retrains daily. '}Not financial advice.
          </Text>
        </>
      )}
    </ScrollView>
  );
}
