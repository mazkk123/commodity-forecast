import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Backtest } from './api';
import { horizonLabel, pct, signed, useTheme } from './theme';
import { useMoney } from './currency';
import { useDates } from './dates';
import { Card, Row } from './ui';

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** Recent past forecasts next to what the price actually did. */
export function Scorecard({ tests }: { tests: Backtest[] }) {
  const t = useTheme();
  const { money } = useMoney();
  const { shortDay } = useDates();
  const [h, setH] = useState(tests[0].h);
  const rows = tests.find((b) => b.h === h)?.recent ?? [];
  const hits = rows.filter((r) => r.in_range).length;
  const miss = rows.length ? mean(rows.map((r) => Math.abs(r.actual - r.forecast))) : 0;
  const still = rows.length ? mean(rows.map((r) => Math.abs(r.actual - r.start))) : 0;
  // How far off a result was, and how far off it was allowed to be on that side
  type Result = (typeof rows)[number];
  const off = (r: Result) => r.actual / r.forecast - 1;
  const margin = (r: Result) => (r.actual >= r.forecast ? r.high / r.forecast - 1 : 1 - r.low / r.forecast);
  return (
    <Card title="Forecast vs actual">
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        {tests.map((b) => (
          <Pressable key={b.h} onPress={() => setH(b.h)} accessibilityRole="button" accessibilityState={{ selected: b.h === h }}
            style={{ flex: 1, minHeight: 44, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
              borderColor: b.h === h ? t.series : t.line }}>
            <Text style={{ color: b.h === h ? t.series : t.muted, fontWeight: b.h === h ? '600' : '400' }}>{horizonLabel(b.h)}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={{ color: t.text, fontSize: 20, fontWeight: '600' }}>{hits} of {rows.length} in range</Text>
      <Text style={{ color: t.text, fontSize: 14, lineHeight: 20, marginBottom: 8 }}>
        Average miss {money(miss)}. Assuming no change would have missed by {money(still)}.
      </Text>
      <Text style={{ color: t.text, fontSize: 14, lineHeight: 20, marginBottom: 8 }}>
        <Text style={{ fontWeight: '600' }}>In</Text>: the real price was off by no more than the margin.{' '}
        <Text style={{ fontWeight: '600' }}>Out</Text>: it was off by more. The margin is wider when prices are jumpy.
      </Text>
      <Row head cells={['Date', 'Actual', 'Off by', 'Margin', 'Result']} />
      {rows.map((r) => (
        <Row key={r.due} cells={[shortDay(r.due), money(r.actual), signed(off(r)), `±${pct(margin(r), 2)}`, r.in_range ? '✓ In' : '✕ Out']} />
      ))}
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        Recreated by testing: each forecast used only prices known on the day it was made. The margin is set so that about 8 in 10 should be In. In and Out judge the forecast; they are not signals to buy or sell.
      </Text>
    </Card>
  );
}
