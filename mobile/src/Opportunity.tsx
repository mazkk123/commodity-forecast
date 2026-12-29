import { Text, View } from 'react-native';
import type { Report } from './api';
import { useMoney } from './currency';
import { useDates } from './dates';
import { horizonLabel, pct, signed, trendColor, trendLabel, useTheme } from './theme';
import { Card, Row } from './ui';
import { NEED, strongest, verdict } from './verdict';

/** 0 to 100% with the sell and buy zones marked. */
function Meter({ up }: { up: number }) {
  const t = useTheme();
  const zone = (left: number, width: number, color: string) => (
    <View style={{ position: 'absolute', left: `${left * 100}%`, width: `${width * 100}%`, top: 6, height: 8, backgroundColor: color, borderRadius: 4 }} />
  );
  const mark = { color: t.muted, fontSize: 12 } as const;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Chance of rising ${pct(up, 0)}. Sell at ${pct(1 - NEED, 0)} or lower, buy at ${pct(NEED, 0)} or higher.`}
      style={{ marginTop: 12 }}>
      <View style={{ height: 20 }}>
        {zone(0, 1, t.line)}{zone(0, 1 - NEED, t.down)}{zone(NEED, 1 - NEED, t.up)}
        <View style={{ position: 'absolute', left: `${up * 100}%`, marginLeft: -10, width: 20, height: 20, borderRadius: 10, backgroundColor: t.text, borderWidth: 3, borderColor: t.card }} />
      </View>
      <View style={{ flexDirection: 'row', marginTop: 4 }}>
        <Text style={[mark, { width: '30%' }]}>Sell: 0–{pct(1 - NEED, 0)}</Text>
        <Text style={[mark, { width: '40%', textAlign: 'center' }]}>Wait</Text>
        <Text style={[mark, { width: '30%', textAlign: 'right' }]}>Buy: {pct(NEED, 0)}–100%</Text>
      </View>
    </View>
  );
}

/** Fixed margins and how likely each is to hold: a tighter margin holds less often. */
export function Margins({ r }: { r: Report }) {
  const t = useTheme();
  const sizes = Object.keys(r.forecasts[0].within ?? {}).sort((a, b) => Number(a) - Number(b));
  if (!sizes.length) return null;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const chance = (c: number) => `${c >= 0.8 ? '✓ ' : ''}${c > 0.99 ? '99%+' : pct(c, 0)}`;
  return (
    <Card title="Choose your margin">
      <Text style={[small, { marginBottom: 8 }]}>Chance the price ends this close to today’s price, up or down.</Text>
      <Row head cells={['After', ...sizes.map((m) => `±${m}%`)]} />
      {r.forecasts.map((f) => <Row key={f.h} cells={[horizonLabel(f.h), ...sizes.map((m) => chance(f.within?.[m] ?? 0))]} />)}
      <Text style={[small, { marginTop: 8 }]}>
        ✓ means 80% or more. A smaller margin is less likely to hold, and a shorter time is more likely to. This does not say which way the price will go.
        {r.young ? ' This market is new, so these chances are less reliable.' : ''}
      </Text>
    </Card>
  );
}

/** Is it worth acting on, what could it do to the money, and where to get out. */
export function Opportunity({ r }: { r: Report }) {
  const t = useTheme();
  const { money, code } = useMoney();
  const { day } = useDates();
  const body = { color: t.text, fontSize: 14, lineHeight: 20 } as const;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 } as const;
  const best = strongest(r.forecasts);
  const far = r.forecasts[r.forecasts.length - 1];
  const test = r.backtest[r.backtest.length - 1];
  const say = r.young ? 'Wait' : verdict(best.chance_up);
  const low = far.low / far.price - 1, high = far.high / far.price - 1;
  // "Each 1,000" is an amount in the chosen currency, not a dollar price to convert.
  const worth = (change: number) => Math.round(1000 * (1 + change)).toLocaleString('en-US');
  const p = r.plan;
  return (
    <Card title="Investment opportunity">
      <Text style={{ color: say === 'Buy' ? t.up : say === 'Sell' ? t.down : t.text, fontSize: 24, fontWeight: '700' }}>
        {say === 'Buy' ? '▲ Possible buy' : say === 'Sell' ? '▼ Possible sell' : 'Wait: no clear opportunity'}
      </Text>
      {r.young ? (
        <Text style={[body, { marginTop: 4 }]}>
          There are only {r.days} days of prices, too few to give a chance of rising. New coins and shares can lose much of their value quickly.
        </Text>
      ) : (
        <>
          <Text style={[body, { marginTop: 4 }]}>
            {pct(best.chance_up, 0)} chance of rising over {horizonLabel(best.h)}.
            {Math.abs(best.chance_up - 0.5) < 0.05 ? ' That is a coin flip.' : say === 'Wait' ? ' That is not strong enough to act on.' : ''}
          </Text>
          <Meter up={best.chance_up} />
        </>
      )}

      <View style={{ marginTop: 16 }}>
        <Row head cells={[`Over the next ${horizonLabel(far.h)}`, 'Likely low', 'Likely high']} />
        <Row cells={['Price change', signed(low), signed(high)]} />
        <Row cells={['Price', money(far.low), money(far.high)]} />
        <Row cells={[`1,000 ${code} becomes`, worth(low), worth(high)]} />
      </View>
      <Text style={small}>In {test.n.toLocaleString('en-US')} daily tests{test.since ? ` since ${day(test.since)}` : ''}, the price ended inside its range {pct(test.band_coverage, 0)} of the time. It can go past either one. Fees are not included.</Text>

      <View style={{ marginTop: 12 }}>
        <Row head cells={['One-Way Formula', '']} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderTopWidth: 1, borderTopColor: t.line }}>
          <Text style={{ color: t.text, fontSize: 14 }}>Trend{r.signal.since ? ` since ${day(r.signal.since)}` : ''}</Text>
          <Text style={{ color: trendColor(t, r.signal.state), fontSize: 14, fontWeight: '600' }}>{trendLabel(r.signal.state)}</Text>
        </View>
        {p && p.stop !== null && (
          <Row cells={[`Exit a ${p.side > 0 ? 'buy' : 'sell'} if it ${p.side > 0 ? 'falls' : 'rises'} to`, `${money(p.stop)} (${signed(p.stop / r.price - 1)})`]} />
        )}
        {p?.past && <Row cells={['Past signals that made money', `${pct(p.past.won, 0)} of ${p.past.n}`]} />}
      </View>
      {!!r.signal.prelim && (
        <Text style={[body, { marginTop: 8 }]}>Early warning: the trend may be turning {r.signal.prelim > 0 ? 'up' : 'down'}, not confirmed yet.</Text>
      )}
      <Text style={small}>The trend says where the price has been going, not where it will go. Not financial advice.</Text>
    </Card>
  );
}
