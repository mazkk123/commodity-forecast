import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as Label } from 'react-native-svg';
import type { Outlook as Data, SpanReport, Strategy } from './api';
import { useMoney } from './currency';
import { useDates } from './dates';
import { agreement, NAMES, SPANS, SpanSwitch, strategyColor, useFormula } from './formula';
import { forecastLabel, pct, shortLabel, signed, trendColor, trendLabel, useTheme } from './theme';
import { Card, Row } from './ui';

const H = 230, TOP = 10, BOTTOM = 24, RIGHT = 52;

/** The date `k` market days after `from`. */
const later = (from: string, k: number, daily: boolean) => {
  const d = new Date(`${from}T00:00:00Z`);
  for (let left = k; left > 0;) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (daily || (d.getUTCDay() !== 0 && d.getUTCDay() !== 6)) left--;
  }
  return d.toISOString().slice(0, 10);
};

/** Real price, what the chosen strategies said one span ago, and what they say now. */
function Graph({ o, s, daily, ago }: { o: Data; s: SpanReport; daily: boolean; ago: string }) {
  const t = useTheme();
  const { money } = useMoney();
  const { day, shortDay } = useDates();
  const { picked } = useFormula();
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);

  const real = o.days.slice(-Math.min(o.days.length, 3 * s.h + 1));
  const now = real.length - 1, then = now - s.h, total = now + s.h;
  const price = real[now].close, old = real[then].close;
  // Each line as [day, price]. The One-Way Formula gives one move, drawn as a steady change.
  const steady = (from: number, a: number, b: number) => Array.from({ length: s.h + 1 }, (_, k): [number, number] => [from + k, a * (b / a) ** (k / s.h)]);
  const run = (from: number, a: number, path: number[]) => [a, ...path].map((v, k): [number, number] => [from + k, v]);
  const lines = picked.map((k) => ({
    k, color: strategyColor(t, k),
    past: k === 'oneway' ? steady(then, old, s.oneway.before) : run(then, old, s[k].before),
    next: k === 'oneway' ? steady(now, price, price * (1 + s.oneway.move)) : run(now, price, s[k].path),
  }));
  const edge = (end: number) => Array.from({ length: s.h + 1 }, (_, k): [number, number] => [now + k, price * (end / price) ** Math.sqrt(k / s.h)]);

  const all = [...real.map((p) => p.close), s.low, s.high, ...lines.flatMap((l) => [...l.past, ...l.next]).map((p) => p[1])];
  const lo = Math.min(...all), hi = Math.max(...all);
  const X = (i: number) => (i / total) * (width - RIGHT);
  const Y = (v: number) => TOP + ((hi - v) / (hi - lo || 1)) * (H - TOP - BOTTOM);
  const path = (pts: [number, number][]) => pts.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  const pick = (x: number) => setAt(Math.max(0, Math.min(total, Math.round((x / (width - RIGHT)) * total))));

  const said = at === null || at < then ? [] : lines.map((l) => ({ ...l, v: at > now ? l.next[at - now][1] : l.past[at - then][1] }));
  const date = at === null ? '' : day(at <= now ? real[at].date : later(real[now].date, at - now, daily));
  const key = (color: string, text: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: color }} />
      <Text style={{ color: t.text, fontSize: 13 }}>{text}</Text>
    </View>
  );
  const dot = (v: number, color: string) => <Circle cx={X(at!)} cy={Y(v)} r={4.5} fill={color} stroke={t.card} strokeWidth={2} />;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 }}>
        {key(t.text, 'Real price')}{lines.map((l) => <View key={l.k}>{key(l.color, NAMES[l.k])}</View>)}
      </View>
      <Text style={{ color: at === null ? t.muted : t.text, fontSize: 13, lineHeight: 18, minHeight: 36, marginTop: 6 }}>
        {at === null ? 'Touch the graph to read values'
          : `${date}: ${[at <= now && `real ${money(real[at].close)}`, ...said.map((l) => `${NAMES[l.k]} ${money(l.v)}`)].filter(Boolean).join(', ')}`}
      </Text>
      {width > 0 && (
        <View accessible accessibilityRole="image"
          accessibilityLabel={`Real price up to ${day(real[now].date)}, then the forecast up to ${day(s.end)}. The values are in the table below.`}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => pick(e.nativeEvent.locationX)} onResponderMove={(e) => pick(e.nativeEvent.locationX)}>
          <Svg width={width} height={H} pointerEvents="none">
            {[lo, (lo + hi) / 2, hi].map((v) => <Line key={v} x1={0} x2={width - RIGHT} y1={Y(v)} y2={Y(v)} stroke={t.line} strokeWidth={1} />)}
            {[lo, (lo + hi) / 2, hi].map((v) => <Label key={v} x={width} y={Y(v) + 4} fontSize={11} fill={t.muted} textAnchor="end">{money(v)}</Label>)}
            <Path d={`${path([...edge(s.high), ...edge(s.low).reverse()])}Z`} fill={t.muted} fillOpacity={0.16} />
            <Line x1={X(now)} x2={X(now)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} />
            {lines.map((l) => <Path key={l.k} d={path(l.past)} stroke={l.color} strokeWidth={2} strokeDasharray="4 4" fill="none" />)}
            <Path d={path(real.map((p, i): [number, number] => [i, p.close]))} stroke={t.text} strokeWidth={2} strokeLinejoin="round" fill="none" />
            {lines.map((l) => <Path key={l.k} d={path(l.next)} stroke={l.color} strokeWidth={2.5} fill="none" />)}
            {at !== null && <Line x1={X(at)} x2={X(at)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} strokeDasharray="3 3" />}
            {at !== null && at <= now && dot(real[at].close, t.text)}
            {said.map((l) => <G key={l.k}>{dot(l.v, l.color)}</G>)}
            <Label x={0} y={H - 6} fontSize={11} fill={t.muted}>{shortDay(real[0].date)}</Label>
            <Label x={X(now)} y={H - 6} fontSize={11} fill={t.muted} textAnchor="middle">{shortDay(real[now].date)}</Label>
            <Label x={X(total)} y={H - 6} fontSize={11} fill={t.muted} textAnchor="end">{shortDay(s.end)}</Label>
          </Svg>
        </View>
      )}
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 6 }}>
        Dashed: the forecast made {ago} ago. Solid: the forecast now. Grey area: where the price ends up {s.held ? `about ${pct(s.held, 0)}` : 'most'} of the time.
      </Text>
    </View>
  );
}

/** The chosen strategies against the real price, 30 days or 2 months ahead. */
export function Outlook({ o, daily, answer }: { o: Data; daily: boolean; answer: string }) {
  const t = useTheme();
  const { money, code } = useMoney();
  const { shortDay, day } = useDates();
  const { shown, picked, span } = useFormula();
  const s = o.spans[span];
  const price = o.days[o.days.length - 1].close;
  const of = (f: (k: Strategy) => string) => picked.map(f);
  const better = picked.filter((k) => s[k].miss < 0.99 * s.no_change).map((k) => NAMES[k]);
  const one = picked.length === 1, agree = agreement(s);
  const label = (k: Strategy) => (one ? (k === 'oneway' ? trendLabel : forecastLabel) : shortLabel)(s[k].state);
  return (
    <Card title={one ? `${NAMES[shown]} forecast` : 'Forecasts side by side'}>
      <SpanSwitch />
      <Graph o={o} s={s} daily={daily} ago={SPANS[span]} />
      <View style={{ marginTop: 10 }}>
        <Row head cells={[`By ${shortDay(s.end)}`, ...of((k) => NAMES[k])]} />
        <View style={{ flexDirection: 'row', paddingVertical: 7, borderTopWidth: 1, borderTopColor: t.line }}>
          <Text style={{ flex: 1, color: t.text, fontSize: 14 }}>Trend</Text>
          {picked.map((k) => <Text key={k} style={{ flex: 1, textAlign: 'right', color: trendColor(t, s[k].state), fontSize: 14, fontWeight: '600' }}>{label(k)}</Text>)}
        </View>
        <Row cells={['Price', ...of((k) => money(price * (1 + s[k].move)))]} />
        <Row cells={['Change', ...of((k) => signed(s[k].move))]} />
        <Row cells={[`1,000 ${code}`, ...of((k) => Math.round(1000 * (1 + s[k].move)).toLocaleString('en-US'))]} />
        <Row cells={['Right before', ...of((k) => (s[k].right === null ? '–' : pct(s[k].right!, 0)))]} />
        <Row cells={['Luck does as well', ...of((k) => (s[k].luck == null ? '–' : pct(s[k].luck!, 0)))]} />
        <Row cells={['Average miss', ...of((k) => pct(s[k].miss))]} />
      </View>
      {!one && agree.right !== null && (
        <Text style={{ color: t.text, fontSize: 14, lineHeight: 20, marginTop: 8 }}>
          When all three agreed on up or down ({agree.n} of {s.n} tests), they were right {pct(agree.right, 0)} of the time.
        </Text>
      )}
      <Text style={{ color: t.text, fontSize: 14, lineHeight: 20, marginTop: 8 }}>The app’s tested answer: {answer}.</Text>
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 4 }}>
        {s.n} tests since {day(s.since)}. A coin flip is right 50% of the time, and assuming the price stays the same missed by {pct(s.no_change)}.{' '}
        “Luck does as well” moves the same calls to random other dates and counts how often they are right at least as often. Under 5% would suggest real skill, though with this many markets a few get there by chance.{' '}
        {better.length ? `${better.join(' and ')} did slightly better than that, which can be luck.`
          : one ? `${NAMES[shown]} did not clearly do better than that, so do not rely on it.` : 'None of them clearly did better than that, so do not rely on them.'}
      </Text>
    </Card>
  );
}
