import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as Label } from 'react-native-svg';
import type { Outlook } from './api';
import { useMoney } from './currency';
import { useDates } from './dates';
import { SPANS, useFormula } from './formula';
import { useTheme } from './theme';
import { Card, Row } from './ui';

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

/** The match the forecast starts from. Touch or drag to read values. */
function Match({ m }: { m: Outlook }) {
  const t = useTheme();
  const { money } = useMoney();
  const { day } = useDates();
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const n = m.days.length, total = n - 1;
  const real = m.days.map((d) => d.close);
  const lo = Math.min(...real, ...m.fit), hi = Math.max(...real, ...m.fit);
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
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>{key(t.text, 'Real price')}{key(t.formula, 'Mandelbrot formula')}</View>
      <Text style={{ color: at === null ? t.muted : t.text, fontSize: 13, marginVertical: 6 }}>
        {at === null ? 'Touch the chart to read values'
          : `${day(m.days[at].date)}: real ${money(real[at])}, formula ${money(m.fit[at])}`}
      </Text>
      {width > 0 && (
        <View accessible accessibilityRole="image"
          accessibilityLabel={`Real price and the formula matched to it over ${n} days.`}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => pick(e.nativeEvent.locationX)} onResponderMove={(e) => pick(e.nativeEvent.locationX)}>
          <Svg width={width} height={H} pointerEvents="none">
            {[lo, (lo + hi) / 2, hi].map((v) => <Line key={v} x1={0} x2={width - RIGHT} y1={Y(v)} y2={Y(v)} stroke={t.line} strokeWidth={1} />)}
            {[lo, (lo + hi) / 2, hi].map((v) => <Label key={v} x={width} y={Y(v) + 4} fontSize={11} fill={t.muted} textAnchor="end">{money(v)}</Label>)}
            <Path d={path(real)} stroke={t.text} strokeWidth={2} strokeLinejoin="round" fill="none" />
            <Path d={path(m.fit)} stroke={t.formula} strokeWidth={2} strokeLinejoin="round" fill="none" />
            {at !== null && <Line x1={X(at)} x2={X(at)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} strokeDasharray="3 3" />}
            {at !== null && <Circle cx={X(at)} cy={Y(m.fit[at])} r={4.5} fill={t.formula} stroke={t.card} strokeWidth={2} />}
            {at !== null && <Circle cx={X(at)} cy={Y(real[at])} r={4.5} fill={t.text} stroke={t.card} strokeWidth={2} />}
            <Label x={0} y={H - 6} fontSize={11} fill={t.muted}>{day(m.days[0].date)}</Label>
            <Label x={X(n - 1)} y={H - 6} fontSize={11} fill={t.muted} textAnchor="end">{day(m.days[n - 1].date)}</Label>
          </Svg>
        </View>
      )}
    </View>
  );
}

/** The $1,000 test for both formulas, how the Mandelbrot match looks, and where this market sits in the set. */
export function Records({ o }: { o: Outlook }) {
  const t = useTheme();
  const { day } = useDates();
  const { span } = useFormula();
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const s = o.spans[span], runs = [s.oneway.runs, s.mandelbrot.runs];
  const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
  const average = (v: number[]) => usd(v.reduce((a, b) => a + b, 0) / v.length);
  return (
    <>
      <Card title={`$1,000 since ${day(s.since)}`}>
        <Row head cells={['', 'One-Way', 'Mandelbrot', 'Buy and hold']} />
        <Row cells={['Average', ...runs.map(average), usd(s.hold)]} />
        <Row cells={['Worst', ...runs.map((v) => usd(Math.min(...v))), '–']} />
        <Row cells={['Best', ...runs.map((v) => usd(Math.max(...v))), '–']} />
        <Text style={[small, { marginTop: 8 }]}>
          US dollars. It owned the market when the formula pointed up and held cash when it pointed down, looking again every {SPANS[span]}, with a 0.2% fee per trade.
          {' '}{s.oneway.runs.length} runs, each starting a few days after the last. A wide gap between worst and best means the result was mostly luck.
        </Text>
      </Card>
      <Card title="How the Mandelbrot formula is matched">
        <Match m={o} />
        <Text style={[small, { marginTop: 8, marginBottom: 12 }]}>
          The formula z → z² + c is matched to the last {o.days.length} days, then runs on alone. A close match to the past does not mean it knows what comes next.
        </Text>
        <TheSet c={o.c} />
        <Text style={[small, { marginTop: 4 }]}>
          The Mandelbrot set. The dot is this market’s c: {o.c[0].toFixed(4)} {o.c[1] < 0 ? '−' : '+'} {Math.abs(o.c[1]).toFixed(4)}i.
        </Text>
      </Card>
    </>
  );
}
