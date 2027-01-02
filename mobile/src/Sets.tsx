import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as Label } from 'react-native-svg';
import type { Every, Outlook, Pair } from './api';
import { useMoney } from './currency';
import { useDates } from './dates';
import { useTheme } from './theme';
import { Card } from './ui';

const COLS = 220, ROWS = 193;
type Frame = { left: number; top: number; size: number };     // size: how much one grid step covers
const MANDEL: Frame = { left: -2.1, top: 1.2, size: 0.0125 };
const JULIA: Frame = { left: -1.254, top: 1.1, size: 0.01145 };

/** The points that never escape, as one bar per run. `path(x, y)` gives the first z and the c of a point. */
const draw = (f: Frame, path: (x: number, y: number) => [number, number, number, number]) => {
  let d = '';
  for (let j = 0; j < ROWS; j++) {
    let from = -1;
    for (let i = 0; i <= COLS; i++) {
      let k = 0;
      if (i < COLS) {
        let [a, b, cr, ci] = path(f.left + i * f.size, f.top - j * f.size);
        while (k < 100 && a * a + b * b <= 4) { [a, b] = [a * a - b * b + cr, 2 * a * b + ci]; k++; }
      }
      if (k === 100 && from < 0) from = i;
      if (k !== 100 && from >= 0) { d += `M${from},${j}h${i - from}v1.05h${from - i}z`; from = -1; }
    }
  }
  return d;
};
let mandel: string | undefined;     // the same for every market, so drawn once

function Picture({ d, f, at, color, label }: { d: string; f: Frame; at: Pair; color: string; label: string }) {
  const t = useTheme();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height={180} viewBox={`0 0 ${COLS} ${ROWS}`}>
        <Path d={d} fill={t.muted} fillOpacity={0.55} />
        <Circle cx={(at[0] - f.left) / f.size} cy={(f.top - at[1]) / f.size} r={4.5} fill={color} stroke={t.card} strokeWidth={1.5} />
      </Svg>
    </View>
  );
}

const H = 200, TOP = 10, BOTTOM = 24, RIGHT = 52;

/** The match the forecast starts from. Touch or drag to read values. */
function Match({ m, name, color }: { m: { days: Outlook['days']; fit: number[] }; name: string; color: string }) {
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
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>{key(t.text, 'Real price')}{key(color, name)}</View>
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
            <Path d={path(m.fit)} stroke={color} strokeWidth={2} strokeLinejoin="round" fill="none" />
            {at !== null && <Line x1={X(at)} x2={X(at)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} strokeDasharray="3 3" />}
            {at !== null && <Circle cx={X(at)} cy={Y(m.fit[at])} r={4.5} fill={color} stroke={t.card} strokeWidth={2} />}
            {at !== null && <Circle cx={X(at)} cy={Y(real[at])} r={4.5} fill={t.text} stroke={t.card} strokeWidth={2} />}
            <Label x={0} y={H - 6} fontSize={11} fill={t.muted}>{day(m.days[0].date)}</Label>
            <Label x={X(n - 1)} y={H - 6} fontSize={11} fill={t.muted} textAnchor="end">{day(m.days[n - 1].date)}</Label>
          </Svg>
        </View>
      )}
    </View>
  );
}

const complex = ([a, b]: Pair) => `${a.toFixed(4)} ${b < 0 ? '−' : '+'} ${Math.abs(b).toFixed(4)}i`;

/** How a set is matched to the price, and where this market sits in it. */
export function HowItWorks({ o, which, every }: { o: Outlook; which: 'mandelbrot' | 'julia'; every: Every }) {
  const t = useTheme();
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const { c, start } = o.julia;
  const d = useMemo(() => (which === 'julia' ? draw(JULIA, (x, y) => [x, y, c[0], c[1]]) : (mandel ??= draw(MANDEL, (x, y) => [0, 0, x, y]))), [which, c[0], c[1]]);
  const isJulia = which === 'julia';
  return (
    <Card title={`How the ${isJulia ? 'Julia' : 'Mandelbrot'} forecast works`}>
      <Match m={{ days: o.days, fit: o[which].fit }} name={isJulia ? 'Julia' : 'Mandelbrot'} color={isJulia ? t.julia : t.formula} />
      <Text style={[small, { marginTop: 8, marginBottom: 12 }]}>
        {isJulia ? `The formula is z → z² + c. At each retraining the app picks the c whose Julia set matched past prices best, now ${complex(c)}. Then it looks for the starting point whose path best matches the last ${o.days.length} days.`
          : `The formula is z → z² + c. At each retraining the app looks for the c whose path best matches the last ${o.days.length} days.`}
        {every === 'day' ? ' It does this every day and lets the path run on.' : ' Until the next retraining that path simply runs on, so it can drift away from the real price.'}
        {' '}A close match to the past does not mean it knows what comes next.
      </Text>
      <Picture d={d} f={isJulia ? JULIA : MANDEL} at={isJulia ? start : o.mandelbrot.c} color={isJulia ? t.julia : t.formula}
        label={isJulia ? 'The Julia set for this c, with a dot at the starting point' : 'The Mandelbrot set, with a dot at this market’s c'} />
      <Text style={[small, { marginTop: 4 }]}>
        {isJulia ? `The Julia set for that c. The dot is the starting point: ${complex(start)}.` : `The Mandelbrot set. The dot is this market’s c: ${complex(o.mandelbrot.c)}.`}
      </Text>
    </Card>
  );
}
