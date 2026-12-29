import { Text, View } from 'react-native';
import type { DollarCall } from './api';
import { useDates } from './dates';
import { pct, shortLabel, trendColor, useTheme } from './theme';
import { Card, Row } from './ui';

/** A lead being tested in the open. It has no part in Buy, Sell or Wait. */
export function DollarSignal({ s }: { s: DollarCall }) {
  const t = useTheme();
  const { day, shortDay } = useDates();
  const { past, live } = s;
  const moved = s.state > 0 ? 'fell' : s.state < 0 ? 'rose' : 'did not move';
  return (
    <Card title="Dollar signal (unproven)">
      <Text style={{ color: trendColor(t, s.state), fontSize: 20, fontWeight: '600' }}>{shortLabel(s.state)} by {day(s.end)}</Text>
      <Text style={{ color: t.text, fontSize: 14, lineHeight: 20, marginTop: 4 }}>
        The US dollar {moved}{s.state ? ` ${pct(Math.abs(s.change))}` : ''} over 3 months. Coins have tended to go the other way over the next 9 weeks.
      </Text>
      <View style={{ marginTop: 8 }}>
        <Row head cells={['', 'Old prices', 'Live']} />
        <Row cells={['Right', past ? pct(past.right, 0) : 'Too new', live.right === null ? '–' : pct(live.right, 0)]} />
        <Row cells={['Calls checked', past ? `${past.n}` : '–', `${live.n} of ${live.made}`]} />
        {!!past && <Row cells={['Always saying up', pct(past.always_up, 0), '–']} />}
        {past?.luck != null && <Row cells={['Luck does as well', past.luck < 0.01 ? 'Under 1%' : pct(past.luck, 0), '–']} />}
      </View>
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        {live.first_due && live.n === 0 ? `A call is saved every day. The first can be checked after ${shortDay(live.first_due)}. ` : ''}
        Trust the live column, once it covers many months: this signal was picked from about 40 because it looked good on old prices.
        {' '}Calls close together overlap, and coins move together, so many right calls can be one lucky spell. It does not change Buy, Sell or Wait.
      </Text>
    </Card>
  );
}
