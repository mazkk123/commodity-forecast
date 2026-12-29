import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as Label } from 'react-native-svg';
import type { Point, Report } from './api';
import { useMoney } from './currency';
import { useDates } from './dates';
import { pct, signed, trendColor, useTheme } from './theme';
import { Card } from './ui';

const H = 210, TOP = 10, BOTTOM = 22, RIGHT = 50;
const SPANS = [['1W', 7], ['1M', 30], ['3M', 91], ['1Y', 365], ['5Y', 1826]] as const;
type Range = (typeof SPANS)[number][0];

const back = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

/** The price and nothing else, over the time you choose. `now`: a price newer than the last close. */
export function PriceChart({ r, now }: { r: Report; now: { price: number; time: string | null } }) {
  const t = useTheme();
  const { money } = useMoney();
  const { day } = useDates();
  const [range, setRange] = useState<Range>('3M');
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const from = back(r.origin, SPANS.find(([k]) => k === range)![1]);
  const points: Point[] = (range === '5Y' ? r.weekly : r.history).filter((p) => p.date >= from);
  if (now.time) points.push({ date: now.time, close: now.price });
  const n = points.length;
  if (n < 2) return null;

  const change = points[n - 1].close / points[0].close - 1;
  const color = trendColor(t, Math.sign(change));
  const values = points.map((p) => p.close), lo = Math.min(...values), hi = Math.max(...values);
  const X = (i: number) => (i / (n - 1)) * (width - RIGHT);
  const Y = (v: number) => TOP + ((hi - v) / (hi - lo || 1)) * (H - TOP - BOTTOM);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.close).toFixed(1)}`).join('');
  const pick = (x: number) => setAt(Math.max(0, Math.min(n - 1, Math.round((x / (width - RIGHT)) * (n - 1)))));
  const seen = at === null ? null : points[Math.min(at, n - 1)];
  // Say so when the market is younger than the time chosen
  const short = back(points[0].date, 10) > from;
  return (
    <Card title="Price">
      <Text style={{ fontSize: 14, lineHeight: 20, color: t.text }}>
        {seen ? `${day(seen.date)}: ${money(seen.close)}` : <><Text style={{ color, fontWeight: '600' }}>{signed(change)}</Text> since {day(points[0].date)}{short ? ', its first day here' : ''}</>}
      </Text>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ marginTop: 6 }}>
        {width > 0 && (
          <View accessible accessibilityRole="image" accessibilityLabel={`Price from ${day(points[0].date)} to ${day(points[n - 1].date)}: ${signed(change)}, between ${money(lo)} and ${money(hi)}`}
            onStartShouldSetResponder={() => true}
            onResponderGrant={(e) => pick(e.nativeEvent.locationX)} onResponderMove={(e) => pick(e.nativeEvent.locationX)}
            onResponderRelease={() => setAt(null)} onResponderTerminate={() => setAt(null)}>
            <Svg width={width} height={H} pointerEvents="none">
              {[lo, (lo + hi) / 2, hi].map((v, k) => <Line key={k} x1={0} x2={width - RIGHT} y1={Y(v)} y2={Y(v)} stroke={t.line} strokeWidth={1} />)}
              {[lo, (lo + hi) / 2, hi].map((v, k) => <Label key={k} x={width} y={Y(v) + 4} fontSize={11} fill={t.muted} textAnchor="end">{money(v)}</Label>)}
              <Path d={`${line}L${X(n - 1)},${H - BOTTOM}L0,${H - BOTTOM}Z`} fill={color} fillOpacity={0.1} />
              <Path d={line} stroke={color} strokeWidth={2} strokeLinejoin="round" fill="none" />
              {seen && at !== null && (
                <>
                  <Line x1={X(at)} x2={X(at)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} strokeDasharray="3 3" />
                  <Circle cx={X(at)} cy={Y(seen.close)} r={4.5} fill={color} stroke={t.card} strokeWidth={2} />
                </>
              )}
              <Label x={0} y={H - 5} fontSize={11} fill={t.muted}>{day(points[0].date)}</Label>
              <Label x={width - RIGHT} y={H - 5} fontSize={11} fill={t.muted} textAnchor="end">{day(points[n - 1].date)}</Label>
            </Svg>
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 8 }}>
        {SPANS.map(([k]) => (
          <Pressable key={k} onPress={() => { setRange(k); setAt(null); }} accessibilityRole="button" accessibilityState={{ selected: k === range }}
            style={{ flex: 1, minHeight: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: k === range ? t.line : 'transparent' }}>
            <Text style={{ color: k === range ? t.text : t.muted, fontSize: 14, fontWeight: k === range ? '700' : '500' }}>{k}</Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

/** The numbers exchanges list beside a price. */
export function KeyFigures({ r, price }: { r: Report; price: number }) {
  const t = useTheme();
  const { money } = useMoney();
  const f = r.figures;
  const low = Math.min(f.low, price), high = Math.max(f.high, price);
  const move = (v: number | null) => (v === null ? { text: '–', color: t.text } : { text: signed(v, 1), color: trendColor(t, Math.sign(v)) });
  const cells = [
    ['1 week', move(f.week)], ['1 month', move(f.month)], ['1 year', move(f.year)], ['5 years', move(f.five)],
    ['Last close', { text: money(r.price), color: t.text }], ['Typical day', { text: `±${pct(f.typical)}`, color: t.text }],
  ] as const;
  return (
    <Card title="Key figures">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
        {cells.map(([name, v]) => (
          <View key={name} style={{ width: '33.33%' }}>
            <Text style={{ color: t.muted, fontSize: 12 }}>{name}</Text>
            <Text style={{ color: v.color, fontSize: 15, fontWeight: '600', marginTop: 2, fontVariant: ['tabular-nums'] }}>{v.text}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: t.muted, fontSize: 12, marginTop: 16 }}>{f.whole_year ? 'Lowest and highest close in a year' : 'Lowest and highest close so far'}</Text>
      <View accessible accessibilityLabel={`Between ${money(low)} and ${money(high)}, now ${money(price)}`} style={{ marginTop: 10, height: 12, justifyContent: 'center' }}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: t.line }} />
        <View style={{ position: 'absolute', left: `${((price - low) / (high - low || 1)) * 100}%`, marginLeft: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: t.text }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ color: t.text, fontSize: 13, fontVariant: ['tabular-nums'] }}>{money(low)}</Text>
        <Text style={{ color: t.text, fontSize: 13, fontVariant: ['tabular-nums'] }}>{money(high)}</Text>
      </View>
    </Card>
  );
}
