import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as Label } from 'react-native-svg';
import type { Forecast, Point } from './api';
import { horizonLabel, useTheme } from './theme';
import { useMoney } from './currency';
import { useDates } from './dates';

const H = 220, TOP = 12, BOTTOM = 24, RIGHT = 48;

/** Price history plus the 80% forecast band. Touch or drag to read values. */
export function Chart({ history: year, forecasts }: { history: Point[]; forecasts: Forecast[] }) {
  const history = year.slice(-120);
  const t = useTheme();
  const { money } = useMoney();
  const { day } = useDates();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const n = history.length, last = history[n - 1];
  const total = n - 1 + forecasts[forecasts.length - 1].h;

  const values = [...history.map((p) => p.close), ...forecasts.flatMap((f) => [f.low, f.high])];
  const lo = Math.min(...values), hi = Math.max(...values);
  const X = (i: number) => (i / total) * (width - RIGHT);
  const Y = (v: number) => TOP + ((hi - v) / (hi - lo || 1)) * (H - TOP - BOTTOM);
  const path = (pts: [number, number][]) =>
    pts.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');

  const end: [number, number] = [n - 1, last.close];
  const at = (f: Forecast) => n - 1 + f.h;
  const band = path([end, ...forecasts.map((f): [number, number] => [at(f), f.high]),
    ...[...forecasts].reverse().map((f): [number, number] => [at(f), f.low])]) + 'Z';

  // Snap to a history day, or to the nearest forecast horizon.
  const pick = (x: number) => {
    const i = Math.round((x / (width - RIGHT)) * total);
    if (i <= n - 1) return setPicked(Math.max(0, i));
    setPicked(at(forecasts.reduce((a, b) => (Math.abs(at(b) - i) < Math.abs(at(a) - i) ? b : a))));
  };
  const f = picked !== null && picked > n - 1 ? forecasts.find((q) => at(q) === picked) : undefined;
  const value = f ? f.median : picked !== null ? history[picked]?.close : undefined;
  const readout = f
    ? `${horizonLabel(f.h)} ahead: ${money(f.low)} to ${money(f.high)}, middle ${money(f.median)}`
    : value !== undefined ? `${day(history[picked!].date)}: ${money(value)}` : 'Touch the chart to read values';

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Text style={{ color: value !== undefined ? t.text : t.muted, fontSize: 13, marginBottom: 6 }}>{readout}</Text>
      {width > 0 && (
        <View
          accessible accessibilityRole="image"
          accessibilityLabel={`Price chart ending ${day(last.date)} at ${money(last.close)}. Forecast ranges are in the table below.`}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
          onResponderMove={(e) => pick(e.nativeEvent.locationX)}
        >
          <Svg width={width} height={H} pointerEvents="none">
            {[lo, (lo + hi) / 2, hi].map((v) => (
              <Line key={v} x1={0} x2={width - RIGHT} y1={Y(v)} y2={Y(v)} stroke={t.line} strokeWidth={1} />
            ))}
            {[lo, (lo + hi) / 2, hi].map((v) => (
              <Label key={v} x={width} y={Y(v) + 4} fontSize={11} fill={t.muted} textAnchor="end">{money(v)}</Label>
            ))}
            <Path d={band} fill={t.series} fillOpacity={0.18} />
            <Path d={path([end, ...forecasts.map((q): [number, number] => [at(q), q.median])])}
              stroke={t.series} strokeWidth={2} strokeDasharray="4 4" fill="none" />
            <Path d={path(history.map((p, i): [number, number] => [i, p.close]))}
              stroke={t.series} strokeWidth={2} strokeLinejoin="round" fill="none" />
            {value !== undefined && picked !== null && (
              <>
                <Line x1={X(picked)} x2={X(picked)} y1={TOP} y2={H - BOTTOM} stroke={t.muted} strokeWidth={1} />
                <Circle cx={X(picked)} cy={Y(value)} r={5} fill={t.series} stroke={t.card} strokeWidth={2} />
              </>
            )}
            <Label x={0} y={H - 6} fontSize={11} fill={t.muted}>{day(history[0].date)}</Label>
            <Label x={X(n - 1)} y={H - 6} fontSize={11} fill={t.muted} textAnchor="end">{day(last.date)}</Label>
          </Svg>
        </View>
      )}
    </View>
  );
}
