import { Text, View } from 'react-native';
import type { Report } from './api';
import { useMoney } from './currency';
import { pct, signed, useTheme } from './theme';
import { Card, Row } from './ui';

type Stops = NonNullable<NonNullable<Report['mandelbrot']>['stops']>;

/** A stop that stays put and one that follows the formula's path, with what each could cost. */
export function MandelStops({ s }: { s: Stops }) {
  const t = useTheme();
  const { money, code } = useMoney();
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const act = s.side > 0 ? 'buy' : 'sell';
  const first = s.predicted[0]?.price;
  // Change in the money on this trade if the price reaches `at`
  const result = (at: number) => s.side * (at / s.entry - 1);
  const worth = (at: number) => Math.round(1000 * (1 + result(at))).toLocaleString('en-US');
  const { fixed: f, predicted: p, none } = s.past;
  return (
    <Card title="Mandelbrot stop-loss guide">
      {s.side === 0 || s.fixed === null || first === undefined ? (
        <Text style={{ color: t.text, fontSize: 14, lineHeight: 20 }}>The forecast is sideways, so there is no trade to protect.</Text>
      ) : (
        <>
          <Row head cells={[`If you ${act} at ${money(s.entry)}`, 'Fixed', 'Predicted']} />
          <Row cells={[`Get out if it ${s.side > 0 ? 'falls' : 'rises'} to`, money(s.fixed), money(first)]} />
          <Row cells={['Loss if hit', signed(result(s.fixed)), signed(result(first))]} />
          <Row cells={[`1,000 ${code} becomes`, worth(s.fixed), worth(first)]} />
          <Text style={[small, { marginTop: 8 }]}>
            Fixed stays at one price: 4 typical daily moves away. Predicted follows the formula’s path and only moves closer. The later days count only if the price has {s.side > 0 ? 'risen' : 'fallen'} as forecast, and both stops are worked out again each day:
          </Text>
          <View style={{ marginTop: 8 }}>
            <Row head cells={['Predicted stop on', 'Price', `1,000 ${code} becomes`]} />
            {s.predicted.map((x) => <Row key={x.day} cells={[`Day ${x.day}`, money(x.price), worth(x.price)]} />)}
          </View>
        </>
      )}
      {f && p && none && (
        <View style={{ marginTop: 12 }}>
          <Row head cells={[`${s.past.n} past forecasts`, 'Fixed', 'Predicted', 'No stop']} />
          <Row cells={['Average result', signed(f.average), signed(p.average), signed(none.average)]} />
          <Row cells={['Worst result', signed(f.worst), signed(p.worst), signed(none.worst)]} />
          <Row cells={['Made money', pct(f.won, 0), pct(p.won, 0), pct(none.won, 0)]} />
          <Text style={[small, { marginTop: 8 }]}>
            Each trade lasted up to 20 days; fees are not included. Stops limit losses. They do not make the forecast more likely to be right, and a sudden jump can go past them.
          </Text>
        </View>
      )}
    </Card>
  );
}
