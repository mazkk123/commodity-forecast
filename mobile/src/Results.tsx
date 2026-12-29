import { Text, View } from 'react-native';
import type { Outlook, Report, Strategy } from './api';
import { useMoney } from './currency';
import { useDates } from './dates';
import { NAMES, SPANS, useFormula } from './formula';
import { signed, trendColor, useTheme } from './theme';
import { Card, Row } from './ui';

/** The latest finished forecasts of the chosen strategies next to what really happened. */
export function Finished({ o }: { o: Outlook }) {
  const t = useTheme();
  const { money } = useMoney();
  const { shortDay } = useDates();
  const { picked, span } = useFormula();
  const s = o.spans[span], first = s[picked[0]].recent;
  const mark = (right: boolean | null) => (right === null ? '–' : right ? '✓' : '✕');
  const off = (k: Strategy, i: number) => { const r = s[k].recent[i]; return signed(r.actual / r.forecast - 1, picked.length > 1 ? 0 : 1); };
  return (
    <Card title={`Forecasts made ${SPANS[span]} earlier`}>
      {picked.length === 1 ? (
        <>
          <Row head cells={['Date', 'Forecast', 'Real', 'Off by', 'Up/down']} />
          {first.map((r, i) => <Row key={r.date} cells={[shortDay(r.date), money(r.forecast), money(r.actual), off(picked[0], i), mark(r.right)]} />)}
        </>
      ) : (
        <>
          <Row head cells={['Date', 'Real', ...picked.map((k) => NAMES[k])]} />
          {first.map((r, i) => <Row key={r.date} cells={[shortDay(r.date), money(r.actual), ...picked.map((k) => `${mark(s[k].recent[i].right)} ${off(k, i)}`)]} />)}
        </>
      )}
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        ✓ got up or down right, ✕ got it wrong. The percentage is how far the real price was from the forecast. Recreated by testing, using only prices known at the time.
      </Text>
    </Card>
  );
}

export function Thousand({ o }: { o: Outlook }) {
  const t = useTheme();
  const { day } = useDates();
  const { picked, span } = useFormula();
  const s = o.spans[span], runs = picked.map((k) => s[k].runs);
  const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
  return (
    <Card title={`$1,000 since ${day(s.since)}`}>
      <Row head cells={['', ...picked.map((k) => NAMES[k]), 'Holding']} />
      <Row cells={['Average', ...runs.map((v) => usd(v.reduce((a, b) => a + b, 0) / v.length)), usd(s.hold)]} />
      <Row cells={['Worst', ...runs.map((v) => usd(Math.min(...v))), '–']} />
      <Row cells={['Best', ...runs.map((v) => usd(Math.max(...v))), '–']} />
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        US dollars. It owned the market when the forecast pointed up and held cash when it pointed down, looking again every {SPANS[span]}, with a 0.2% fee per trade. Holding means buying once and keeping it.
        {' '}{runs[0].length} runs, each starting a few days after the last. A wide gap between worst and best means the result was mostly luck.
      </Text>
    </Card>
  );
}

/** Where each strategy says to get out today. */
export function StopTable({ r, o }: { r: Report; o: Outlook }) {
  const t = useTheme();
  const { money } = useMoney();
  const { picked, span } = useFormula();
  const p = r.plan;
  const rows = picked.map((k) => {
    if (k === 'oneway') return p && p.stop !== null ? { side: p.side, stop: p.stop, fixed: null } : { side: 0, stop: null, fixed: null };
    const s = o.spans[span][k].stops;
    return { side: s.side, stop: s.predicted[0]?.price ?? null, fixed: s.fixed };
  });
  const price = (v: number | null) => (v === null ? '–' : money(v));
  return (
    <Card title="Stop-loss guide">
      <Row head cells={['', ...picked.map((k) => NAMES[k])]} />
      <View style={{ flexDirection: 'row', paddingVertical: 7, borderTopWidth: 1, borderTopColor: t.line }}>
        <Text style={{ flex: 1, color: t.text, fontSize: 14 }}>If you</Text>
        {rows.map((x, i) => <Text key={i} style={{ flex: 1, textAlign: 'right', fontSize: 14, fontWeight: '600', color: trendColor(t, x.side) }}>{x.side > 0 ? 'Buy' : x.side < 0 ? 'Sell' : 'No trade'}</Text>)}
      </View>
      <Row cells={['Get out at', ...rows.map((x) => price(x.stop))]} />
      <Row cells={['From now', ...rows.map((x) => (x.stop === null ? '–' : signed(x.stop / r.price - 1)))]} />
      <Row cells={['Fixed stop', ...rows.map((x) => price(x.fixed))]} />
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        “Get out at” moves closer as time or profit grows. “Fixed stop” never moves; the One-Way Formula has none. Choose one strategy above for its full guide.
      </Text>
    </Card>
  );
}
