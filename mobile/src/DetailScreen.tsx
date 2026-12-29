import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { isHostedPage, load, requestRefresh, type Detail } from './api';
import { Chart } from './Chart';
import { Scorecard } from './Scorecard';
import { CurrencyButton, RateNote, useMoney } from './currency';
import { horizonLabel, pct, signed, stateLabel, trendColor, trendLabel, useTheme } from './theme';
import { StopGuide } from './StopGuide';
import { Card, CheckForUpdate, Foldout, Row } from './ui';

// The book's pattern codes, in plain words
const PATTERNS: Record<string, string> = {
  ASC: 'Higher low', DES: 'Lower top', P2T: 'Broke 2 tops', P2B: 'Broke 2 lows',
  TOB: 'Low retest', TOT: 'Top retest', BR: 'Low turned', TR: 'Top turned',
};

export function DetailScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const t = useTheme();
  const { money, unit } = useMoney();
  const [d, setD] = useState<Detail | null>(null);
  const [notice, setNotice] = useState('');
  const [pulling, setPulling] = useState(false);

  const reload = useCallback(async () => {
    try {
      const { data, stale } = await load<Detail>(`/commodities/${id}`);
      setD(data);
      setNotice(stale ? 'Server unreachable. Showing the last saved copy.' : data.error ?? '');
    } catch {
      setNotice('Server unreachable, and nothing is saved on this phone yet.');
    }
  }, [id]);

  useEffect(() => { reload(); }, [reload]);
  // While the server is training, check back until it finishes.
  useEffect(() => {
    if (!d?.refreshing) return;
    const timer = setInterval(reload, 3000);
    return () => clearInterval(timer);
  }, [d?.refreshing, reload]);

  const retrain = async () => {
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
  const anyEdge = r?.backtest.some((b) => b.beats_random_walk);
  const far = r?.forecasts[r.forecasts.length - 1]!;
  const farTest = r?.backtest[r.backtest.length - 1]!;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Pressable onPress={onBack} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: t.series, fontSize: 16 }}>‹ All markets</Text>
        </Pressable>
        <CurrencyButton />
      </View>
      {!!notice && <Text style={[small, { marginBottom: 12 }]}>{notice}</Text>}
      {!d && !notice && <ActivityIndicator />}
      {d && !r && <Text style={body}>{d.refreshing ? 'Fetching prices and training…' : 'No forecast yet.'}</Text>}
      {d && r && (
        <>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 22, fontWeight: '700' }}>{d.name}</Text>
          <Text style={{ color: t.text, fontSize: 34, fontWeight: '600', marginTop: 4 }}>
            {money(r.price)} <Text style={{ fontSize: 15, color: t.muted, fontWeight: '400' }}>{unit(d.unit)}  {signed(r.change)}</Text>
          </Text>
          <Text style={[small, { marginBottom: 12 }]}>
            {d.note}. Close of {r.origin}{r.live ? `; live ${money(r.live.price)}` : ''}
          </Text>

          <RateNote />

          <Card title="At a glance">
            <Text style={{ color: trendColor(t, r.signal.state), fontSize: 22, fontWeight: '700' }}>{trendLabel(r.signal.state)}</Text>
            {!!r.signal.since && <Text style={small}>Since {r.signal.since}</Text>}
            {!!r.signal.prelim && (
              <Text style={[body, { marginTop: 4 }]}>Early warning: it may be turning {r.signal.prelim > 0 ? 'up' : 'down'}, not confirmed yet.</Text>
            )}
            <View style={{ marginTop: 8 }}>
              <Row head cells={['Likely price in', horizonLabel(far.h)]} />
              <Row cells={['Between', `${money(far.low)} and ${money(far.high)}`]} />
              {!!r.plan && <Row cells={[`Stop-loss for a ${r.plan.side > 0 ? 'buy' : 'sell'}`, r.plan.stop !== null ? money(r.plan.stop) : 'No open trade']} />}
              <Row cells={['Can we say up or down?', r.young ? 'No, too new' : anyEdge ? 'Slightly' : 'Not reliably']} />
            </View>
            <Text style={[small, { marginTop: 8 }]}>
              In past tests the price ended inside this range {pct(farTest.band_coverage, 0)} of the time. The trend says where the price has been going, not where it will go.
            </Text>
            {r.young && (
              <Text style={[body, { marginTop: 8 }]}>
                Only {r.days} days of prices exist, so this market is less tested than the others, and new coins can lose most of their value quickly.
              </Text>
            )}
          </Card>

          <Card title="Price and 80% forecast range">
            <Chart history={r.history} forecasts={r.forecasts} />
            {d.monthly_roll && (
              <Text style={[small, { marginTop: 8 }]}>
                Range is for the current contract. The charted price can jump at month end, when the feed moves to the next one.
              </Text>
            )}
            <View style={{ marginTop: 12 }}>
              <Row head cells={[d.note.includes('every day') ? 'Days ahead' : 'Trading days', 'Low', 'High', 'Chance up']} />
              {r.forecasts.map((f) => (
                <Row key={f.h} cells={[horizonLabel(f.h), money(f.low), money(f.high), pct(f.chance_up, 0)]} />
              ))}
            </View>
          </Card>

          {!!r.plan && <StopGuide plan={r.plan} monthlyRoll={d.monthly_roll} />}

          <Scorecard tests={r.backtest} />

          <Foldout title="Signals, tests and details">
          <Card title="One-Way Formula signal">
            <Text style={{ color: t.text, fontSize: 20, fontWeight: '600' }}>Main trend: {trendLabel(r.signal.state)}</Text>
            {r.signal.level !== null && (
              <Text style={body}>Last signal at {money(r.signal.level)}</Text>
            )}
            {!!r.signal.prelim && (
              <Text style={body}>Early warning: the trend may be turning {r.signal.prelim > 0 ? 'up' : 'down'}, not confirmed yet.</Text>
            )}
            <View style={{ marginTop: 8 }}>
              <Row head cells={['Date (y-m-d)', 'Signal', 'Type', 'Pattern']} />
              {r.signal.events.map((e) => (
                <Row key={e.date} cells={[e.date.slice(2), stateLabel(e.state), e.event, PATTERNS[e.setup] ?? '–']} />
              ))}
            </View>
          </Card>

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
          </Foldout>

          {r.track_record.length > 0 && (
            <Card title="Live track record">
              <Row head cells={['Horizon', 'Forecasts', 'In range', 'Avg miss', 'No-change miss']} />
              {r.track_record.map((x) => (
                <Row key={x.h} cells={[horizonLabel(x.h), String(x.n), pct(x.in_band, 0), money(x.mae), money(x.random_walk_mae)]} />
              ))}
            </Card>
          )}

          {isHostedPage ? <CheckForUpdate /> : (
            <Pressable onPress={retrain} disabled={d.refreshing} accessibilityRole="button"
              style={{ backgroundColor: t.series, opacity: d.refreshing ? 0.5 : 1, borderRadius: 10, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '600' }}>
                {d.refreshing ? 'Training…' : 'Fetch latest and retrain'}
              </Text>
            </Pressable>
          )}
          <Text style={[small, { marginTop: 12 }]}>
            Trained {new Date(r.updated).toLocaleString()} on {r.days.toLocaleString()} days ({r.added} new, {r.revised} revised).
            {isHostedPage ? ' ' : ' Retrains daily. '}Not financial advice.
          </Text>
        </>
      )}
    </ScrollView>
  );
}
