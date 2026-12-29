import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { isHostedPage, load, type Call, type Calls, type Item } from './src/api';
import { DetailScreen } from './src/DetailScreen';
import { CurrencyButton, CurrencyProvider, RateNote, useMoney } from './src/currency';
import { DateButton, DatesProvider, useDates } from './src/dates';
import { verdict } from './src/verdict';
import { horizonLabel, pct, signed, trendColor, trendLabel, useTheme } from './src/theme';
import { Card, CheckForUpdate, Chips } from './src/ui';

const callText = (c: Call) => `${c.side === 'buy' ? '▲ Buy' : '▼ Sell'} ${c.name}`;
const callDetail = (c: Call) => `${pct(c.chance, 0)} chance it ${c.side === 'buy' ? 'rises' : 'falls'} over ${horizonLabel(c.h)}`;

/** Markets whose corrected chance reaches the threshold; otherwise the nearest ones. */
function TopCalls({ data, onOpen }: { data: Calls; onOpen: (id: string) => void }) {
  const t = useTheme();
  const need = pct(data.threshold, 0);
  const found = data.calls.length > 0;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  return (
    <Card title={`Buy or sell now (${need}+ chance)`}>
      {!found && <Text style={{ color: t.text, fontSize: 18, fontWeight: '600' }}>None today</Text>}
      {!found && data.closest.length > 0 && (
        <Text style={[small, { marginTop: 4 }]}>Closest, but not strong enough to act on:</Text>
      )}
      {(found ? data.calls : data.closest).map((c) => (
        <Pressable key={c.id} onPress={() => onOpen(c.id)} accessibilityRole="button"
          style={{ minHeight: 44, justifyContent: 'center', borderTopWidth: 1, borderTopColor: t.line, marginTop: 6, paddingTop: 6 }}>
          <Text style={{ color: t.text, fontSize: found ? 20 : 15, fontWeight: found ? '700' : '400' }}>{found ? callText(c) : c.name}</Text>
          <Text style={{ color: found ? t.text : t.muted, fontSize: 13 }}>{callDetail(c)}</Text>
        </Pressable>
      ))}
      <Text style={[small, { marginTop: 8 }]}>
        A market appears here only when the tested chance reaches {need}. That is rare
        {data.past_claims > 0 ? `: when the model felt that sure in the past, it was right only ${pct(data.past_right / data.past_claims, 0)} of the time.` : '.'} Not financial advice.
      </Text>
    </Card>
  );
}

type Trend = 'all' | 'up' | 'down';
type Kind = 'all' | Item['kind'];
const KINDS = [['all', 'All markets'], ['commodity', 'Commodities'], ['crypto', 'Crypto']] as const;
const inTrend = (i: Item, f: Trend) => f === 'all' || (f === 'up' ? 1 : -1) === Math.sign(i.summary?.state ?? 0);

function ListScreen({ onOpen, trend, setTrend, kind, setKind }: {
  onOpen: (id: string) => void; trend: Trend; setTrend: (f: Trend) => void; kind: Kind; setKind: (k: Kind) => void;
}) {
  const t = useTheme();
  const { money, unit } = useMoney();
  const { day } = useDates();
  const [items, setItems] = useState<Item[]>([]);
  const [calls, setCalls] = useState<Calls | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setBusy(true);
    try {
      const { data, stale } = await load<Item[]>('/commodities');
      setItems(data);
      setCalls((await load<Calls>('/calls')).data);
      setNotice(stale ? 'Server unreachable. Showing the last saved copy.' : '');
    } catch {
      setNotice('Server unreachable. Check that the backend is running, then pull down to retry.');
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    reload();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => sub.remove();
  }, [reload]);

  const ofKind = items.filter((i) => kind === 'all' || i.kind === kind);
  const shown = ofKind.filter((i) => inTrend(i, trend));
  const count = (f: Trend) => ofKind.filter((i) => inTrend(i, f)).length;

  return (
    <FlatList
      initialNumToRender={50} data={shown} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: 16, width: '100%', maxWidth: 720, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={reload} />}
      ListHeaderComponent={
        <View style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 28, fontWeight: '700' }}>Markets</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}><DateButton /><CurrencyButton /></View>
          </View>
          {!!notice && <Text style={{ color: t.muted, fontSize: 14, marginTop: 4 }}>{notice}</Text>}
          <View style={{ height: 12 }} />
          {calls && items.some((i) => i.summary) && <TopCalls data={calls} onOpen={onOpen} />}
          <RateNote />
          <Chips value={kind} onChange={setKind} options={KINDS.map(([id, label]) => ({ id, label }))} />
          <Chips value={trend} onChange={setTrend} options={[
            { id: 'all', label: 'Any trend' }, { id: 'up', label: `▲ Up (${count('up')})` }, { id: 'down', label: `▼ Down (${count('down')})` }]} />
        </View>
      }
      ListEmptyComponent={items.length > 0 ? <Text style={{ color: t.muted, fontSize: 15, marginBottom: 16 }}>No markets match these filters.</Text> : undefined}
      ListFooterComponent={isHostedPage ? <CheckForUpdate /> : undefined}
      renderItem={({ item: i }) => (
        <Pressable onPress={() => onOpen(i.id)} accessibilityRole="button"
          style={{ backgroundColor: t.card, borderRadius: 12, padding: 16, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ flexShrink: 1, paddingRight: 12 }}>
            <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>{i.name}</Text>
            {i.summary ? (
              <>
                <Text style={{ color: trendColor(t, i.summary.state), fontSize: 15, fontWeight: '600', marginTop: 4 }}>{trendLabel(i.summary.state)}</Text>
                {!!i.summary.since && <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>since {day(i.summary.since)}</Text>}
                <Text style={{ color: t.text, fontSize: 14, marginTop: 6 }}>
                  {i.summary.young ? 'Wait · too new to judge' : `${verdict(i.summary.chance_up)} · ${pct(i.summary.chance_up, 0)} chance of rising`}
                </Text>
                {!!i.summary.mandelbrot && (
                  <Text style={{ color: t.muted, fontSize: 13, marginTop: 4 }}>
                    Mandelbrot {['▼ Down', '– Flat', '▲ Up'][i.summary.mandelbrot.state + 1]} ({pct(i.summary.mandelbrot.right, 0)} right)
                  </Text>
                )}
              </>
            ) : (
              <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>{i.refreshing ? 'Fetching and training…' : i.error ?? 'Waiting for first update'}</Text>
            )}
          </View>
          {i.summary && (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: t.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{money(i.summary.price)}</Text>
              <Text style={{ color: t.muted, fontSize: 13, marginTop: 4 }}>{unit(i.unit)}</Text>
              <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>{signed(i.summary.change)} last day</Text>
              <Text style={{ color: t.muted, fontSize: 13, marginTop: 6 }}>±{pct(i.summary.range_20d, 0)} in 20 days</Text>
            </View>
          )}
        </Pressable>
      )}
    />
  );
}

export default function App() {
  const t = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  // Kept here so the filters survive opening a market and coming back
  const [trend, setTrend] = useState<Trend>('all');
  const [kind, setKind] = useState<Kind>('all');
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!open) return false;
      setOpen(null);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <StatusBar style="auto" />
        <DatesProvider><CurrencyProvider>
          {open ? <DetailScreen id={open} onBack={() => setOpen(null)} />
            : <ListScreen onOpen={setOpen} trend={trend} setTrend={setTrend} kind={kind} setKind={setKind} />}
        </CurrencyProvider></DatesProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
