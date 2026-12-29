import { Text, View } from 'react-native';
import type { Report } from './api';
import { useDates } from './dates';
import { pct, useTheme } from './theme';
import { Card, Row } from './ui';

/** The one kind of news whose date is known roughly in advance. It widens the range; it says nothing about up or down. */
export function ResultsDay({ s, next }: { s: NonNullable<Report['results']>; next: string }) {
  const t = useTheme();
  const { day } = useDates();
  return (
    <Card title="Next company results">
      <Text style={{ color: t.text, fontSize: 20, fontWeight: '600' }}>Around {day(next)}</Text>
      {s.usual !== null && s.biggest !== null && (
        <View style={{ marginTop: 8 }}>
          <Row head cells={[`Last ${s.n} results days`, 'Up or down by']} />
          <Row cells={['Usual move', pct(s.usual)]} />
          <Row cells={['Biggest move', pct(s.biggest)]} />
        </View>
      )}
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        The date is a guess from last year’s, so check the company’s own site. The app makes its price ranges wider when results are due inside them.
        Results days do not tell you which way the price will go, and a sudden jump can skip past a stop-loss.
      </Text>
    </Card>
  );
}
