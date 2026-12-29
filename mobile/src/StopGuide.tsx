import { Text, View } from 'react-native';
import { type Report } from './api';
import { pct, signed, useTheme } from './theme';
import { useMoney } from './currency';
import { useDates } from './dates';
import { Card, Row } from './ui';

/** Dunnigan's operating plan for the latest signal. */
export function StopGuide({ plan: p, monthlyRoll }: { plan: NonNullable<Report['plan']>; monthlyRoll: boolean }) {
  const t = useTheme();
  const { money } = useMoney();
  const { day } = useDates();
  const body = { color: t.text, fontSize: 14, lineHeight: 20 } as const;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 } as const;
  const act = p.side > 0 ? 'Buy' : 'Sell';
  const beyond = p.side > 0 ? 'falls to' : 'rises to';
  return (
    <Card title="Stop-loss guide">
      {p.open && p.stop !== null ? (
        <Text style={{ color: t.text, fontSize: 20, fontWeight: '600' }}>Get out if it {beyond} {money(p.stop)}</Text>
      ) : (
        <Text style={{ color: t.text, fontSize: 20, fontWeight: '600' }}>No open trade</Text>
      )}
      {p.closed && (
        <Text style={body}>
          The last signal hit its stop on {day(p.closed.date)} at {money(p.closed.price)} ({signed(p.closed.result)}). Wait for the next signal.
        </Text>
      )}
      <View style={{ marginTop: 8 }}>
        <Row head cells={['Latest signal', day(p.date)]} />
        <Row cells={[`${act} price`, money(p.entry)]} />
        <Row cells={['First stop', `${money(p.first_stop)} (${signed(-Math.abs(p.first_stop / p.entry - 1))})`]} />
        <Row cells={['Quick profit at', money(p.target)]} />
      </View>
      <Text style={small}>
        These prices are for someone who acted on the signal day. The stop moves closer as profit grows, and later keeps 40% of the best profit.
        The book commits a quarter of the money per signal, adding more only at a better price than the last.
        {monthlyRoll ? ' Prices are in terms of the current contract.' : ''}
      </Text>
      {p.past && (
        <>
          <View style={{ marginTop: 12 }}>
            <Row head cells={[`${p.past.n} past signals`, 'With stops', 'Without']} />
            <Row cells={['Average result', signed(p.past.average), signed(p.past.average_no_stop)]} />
            <Row cells={['Worst result', signed(p.past.worst), signed(p.past.worst_no_stop)]} />
          </View>
          <Text style={small}>
            {pct(p.past.won, 0)} of them made money with stops. Many come from the same trend, so they are not separate wins. Trading costs are not included. Stops limit losses; they do not make a signal more likely to be right.
          </Text>
        </>
      )}
    </Card>
  );
}
