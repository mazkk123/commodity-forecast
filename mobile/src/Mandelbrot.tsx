import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as Label } from 'react-native-svg';
import type { Report } from './api';
import { useMoney } from './currency';
import { useDates } from './dates';
import { forecastLabel, pct, signed, trendColor, useTheme } from './theme';
import { Card, Row } from './ui';

type Data = NonNullable<Report['mandelbrot']>;

// The set: one bar per run of points that never escape. Same for every market, so drawn once.
const COLS = 220, ROWS = 193, LEFT = -2.1, WIDE = 2.75, TALL = 2.4;
let drawn: string | undefined;
const setPath = () => {
  if (drawn !== undefined) return drawn;
  drawn = '';
  for (let j = 0; j < ROWS; j++) {
    const ci = TALL / 2 - (j / (ROWS - 1)) * TALL;
    let from = -1;
    for (let i = 0; i <= COLS; i++) {
      const cr = LEFT + (i / (COLS - 1)) * WIDE;
      let a = 0, b = 0, k = 0;
      if (i < COLS) while (k < 80 && a * a + b * b <= 4) { [a, b] = [a * a - b * b + cr, 2 * a * b + ci]; k++; }
      if (k === 80 && from < 0) from = i;
      if (k !== 80 && from >= 0) { drawn += `M${from},${j}h${i - from}v1.05h${from - i}z`; from = -1; }
    }
  }
  return drawn;
};

function TheSet({ c }: { c: [number, number] }) {
  const t = useTheme();
  const d = useMemo(setPath, []);
  const x = ((c[0] - LEFT) / WIDE) * COLS, y = ((TALL / 2 - c[1]) / TALL) * ROWS;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="The Mandelbrot set, with a dot at this market's value of c">
      <Svg width="100%" height={180} viewBox={`0 0 ${COLS} ${ROWS}`}>
        <Path d={d} fill={t.muted} fillOpacity={0.55} />
        <Circle cx={x} cy={y} r={4.5} fill={t.formula} stroke={t.card} strokeWidth={1.5} />
      </Svg>
    </View>
  );
}

const H = 200, TOP = 10, BOTTOM = 24, RIGHT = 52;

/** Real price and the formula's curve. Touch or drag to read values. */
function Match({ m }: { m: Data }) {
  const t = useTheme();
  const { money } = useMoney();
  const { day } = useDates();
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const n = m.days.length, total = m.curve.length - 1;
  const real = m.days.map((d) => d.close);
  const lo = Math.min(...real, ...m.curve), hi = Math.max(...real, ...m.curve);
  const X = (i: number) => (i / total) * (width - RIGHT);
  const Y = (v: number) => TOP + ((hi - v) / (hi - lo || 1)) * (H - TOP - BOTTOM);
  const path = (v: number[]) => v.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p).toFixed(1)}`).join('');
  const pick = (x: number) => setAt(Math.max(0, Math.min(total, Math.round((x / (width - RIGHT)) * total))));
  const key = (color: string, text: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: color }} />
      <Text style={{ color: t.text, fontSize: 13 }}>{text}</Text>
    </View>
  );
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>{key(t.series, 'Real price')}{key(t.formula, 'Mandelbrot formula')}</View>
      <Text style={{ color: at === null ? t.muted : t.text, fontSize: 13, marginVertical: 6 }}>
        {at === null ? 'Touch the chart to read values'
          : at < n ? `${day(m.days[at].date)}: real ${money(real[at])}, formula ${money(m.curve[at])}`
            : `${at - n + 1} days ahead: formula ${money(m.curve[at])}`}
      </Text>
      {width > 0 && (
        <View accessible accessibilityRole="image"
          accessibilityLabel={`Real price and formula over ${n} days. The formula then runs on ${m.ahead} days to ${money(m.curve[total])}.`}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => pick(e.nativeEvent.locationX)} onResponderMove={(e) => pick(e.nativeEvent.locationX)}>
          <Svg width={width} height={H} pointerEvents="none">
            {[lo, (lo + hi) / 2, hi].map((v) => <Line key={v} x1={0} x2={width - RIGHT} y1={Y(v)} y2={Y(v)} stroke={t.line} strokeWidth={1} />)}
            {[lo, (lo + hi) / 2, hi].map((v) => <Label key={v} x={width} y={Y(v) + 4} fontSize={11} fill={t.muted} textAnchor="end">{money(v)}</Label>)}
            <Line x1={X(n - 1)} x2={X(n - 1)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} />
            <Path d={path(real)} stroke={t.series} strokeWidth={2} strokeLinejoin="round" fill="none" />
            <Path d={path(m.curve)} stroke={t.formula} strokeWidth={2} strokeLinejoin="round" fill="none" />
            {at !== null && <Line x1={X(at)} x2={X(at)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} strokeDasharray="3 3" />}
            {at !== null && <Circle cx={X(at)} cy={Y(m.curve[at])} r={4.5} fill={t.formula} stroke={t.card} strokeWidth={2} />}
            {at !== null && at < n && <Circle cx={X(at)} cy={Y(real[at])} r={4.5} fill={t.series} stroke={t.card} strokeWidth={2} />}
            <Label x={0} y={H - 6} fontSize={11} fill={t.muted}>{day(m.days[0].date)}</Label>
            <Label x={X(n - 1)} y={H - 6} fontSize={11} fill={t.muted} textAnchor="end">{day(m.days[n - 1].date)}</Label>
          </Svg>
        </View>
      )}
    </View>
  );
}

/** The Mandelbrot iteration matched to the price, with its record. Never feeds the buy or sell verdict. */
export function Mandelbrot({ m, answer }: { m: Data; answer: string }) {
  const t = useTheme();
  const { money } = useMoney();
  const body = { color: t.text, fontSize: 14, lineHeight: 20 } as const;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const end = m.curve[m.curve.length - 1];
  const p = m.past;
  const worse = p.miss >= p.miss_no_change;
  return (
    <Card title="Mandelbrot formula (experiment)">
      <Text style={small}>Forecast for the next {m.ahead} days</Text>
      <Text style={{ color: trendColor(t, m.state), fontSize: 24, fontWeight: '700' }}>{forecastLabel(m.state)}</Text>
      <Text style={[body, { marginBottom: 12 }]}>
        The formula moves {signed(m.move)} and ends at {money(end)}. Its up or down forecasts were right {pct(p.right, 0)} of the time; a coin flip is 50%.{' '}
        {worse ? 'Do not rely on this. In past tests it missed by more than assuming the price stays the same.'
          : 'It missed by a little less than assuming the price stays the same. That can be luck.'}{' '}
        The app’s tested answer is: {answer}.
      </Text>
      <Match m={m} />
      <Text style={[small, { marginTop: 8 }]}>
        The formula z → z² + c is matched to the last {m.days.length} days, then runs on alone after the grey line. A close match to the past does not mean it knows what comes next.
      </Text>
    </Card>
  );
}

/** How the formula did before, and where this market sits in the set. */
export function MandelbrotRecord({ m }: { m: Data }) {
  const t = useTheme();
  const { day } = useDates();
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const p = m.past;
  const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
  const average = p.runs.reduce((a, b) => a + b, 0) / p.runs.length;
  return (
    <Card title="How the Mandelbrot formula did">
      <View>
        <Row head cells={[`${p.n} tests since ${day(p.since)}`, 'Formula', 'No change']} />
        <Row cells={['Average miss', pct(p.miss), pct(p.miss_no_change)]} />
        <Row cells={['Right about up or down', pct(p.right, 0), '–']} />
      </View>
      <View style={{ marginTop: 12 }}>
        <Row head cells={['$1,000 since then', 'Formula', 'Buy and hold']} />
        <Row cells={['Became', usd(average), usd(p.hold)]} />
        <Row cells={['Worst to best run', `${usd(Math.min(...p.runs))} to ${usd(Math.max(...p.runs))}`, '–']} />
      </View>
      <Text style={[small, { marginTop: 8, marginBottom: 12 }]}>
        US dollars. It owned the market when the formula pointed up and held cash when it pointed down, checking every {m.ahead} days, with a 0.2% fee per trade.
        Average of {p.runs.length} runs that began 5 days apart. Sideways means a move of less than 1%.
      </Text>

      <TheSet c={m.c} />
      <Text style={[small, { marginTop: 4 }]}>
        The Mandelbrot set. The dot is this market’s c: {m.c[0].toFixed(4)} {m.c[1] < 0 ? '−' : '+'} {Math.abs(m.c[1]).toFixed(4)}i. The formula does not affect the app’s Buy, Sell or Wait answer.
      </Text>
    </Card>
  );
}
