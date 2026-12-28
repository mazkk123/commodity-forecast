import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { isHostedPage, load, type Item } from './src/api';
import { DetailScreen } from './src/DetailScreen';
import { horizonLabel, money, pct, signed, stateLabel, useTheme } from './src/theme';
import { Card, CheckForUpdate } from './src/ui';

/** Names a market only when its forecast has beaten "no change" in testing. */
function Picks({ items }: { items: Item[] }) {
  const t = useTheme();
  const ready = items.flatMap((i) => (i.summary ? [{ ...i, s: i.summary }] : []));
  if (!ready.length) return null;
  const rises = ready.flatMap((i) => i.s.proven.filter((p) => p.move > 0).map((p) => ({ name: i.name, ...p })))
    .sort((a, b) => b.move - a.move);
  const byRisk = [...ready].sort((a, b) => a.s.range_20d - b.s.range_20d);
  const calm = byRisk[0], wild = byRisk[byRisk.length - 1];
  const body = { color: t.text, fontSize: 14, lineHeight: 20 } as const;
  return (
    <Card title="Which one to invest in?">
      {rises.length
        ? rises.map((p) => (
          <Text key={p.name + p.h} style={body}>{p.name}: forecast to rise {pct(p.move, 2)} over {horizonLabel(p.h)}, and its forecasts have beaten “no change” in testing.</Text>
        ))
        : <Text style={body}>No pick today. Nothing here has a rising forecast that has proven better than assuming no change.</Text>}
      {ready.length > 1 && (
        <Text style={[body, { marginTop: 8 }]}>
          Over the next 20 days, {calm.name} has the narrowest likely range (±{pct(calm.s.range_20d, 0)}) and {wild.name} the widest (±{pct(wild.s.range_20d, 0)}).
        </Text>
      )}
      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
        The Buy and Sell labels below are One-Way Formula signals, which did not predict prices better than no change in testing. Not financial advice.
      </Text>
    </Card>
  );
}

function ListScreen({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTheme();
  const [items, setItems] = useState<Item[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setBusy(true);
    try {
      const { data, stale } = await load<Item[]>('/commodities');
      setItems(data);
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

  return (
    <FlatList
      initialNumToRender={50} data={items} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: 16, width: '100%', maxWidth: 720, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={reload} />}
      ListHeaderComponent={
        <View style={{ marginBottom: 12 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 28, fontWeight: '700' }}>Commodities and crypto</Text>
          {!!notice && <Text style={{ color: t.muted, fontSize: 14, marginTop: 4 }}>{notice}</Text>}
          <View style={{ height: 12 }} />
          <Picks items={items} />
        </View>
      }
      ListFooterComponent={isHostedPage ? <CheckForUpdate /> : undefined}
      renderItem={({ item: i }) => (
        <Pressable onPress={() => onOpen(i.id)} accessibilityRole="button"
          style={{ backgroundColor: t.card, borderRadius: 12, padding: 16, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ flexShrink: 1, paddingRight: 12 }}>
            <Text style={{ color: t.text, fontSize: 17, fontWeight: '600' }}>{i.name}</Text>
            <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>
              {i.summary ? `${stateLabel(i.summary.state)} · close of ${i.summary.origin}`
                : i.refreshing ? 'Fetching and training…' : i.error ?? 'Waiting for first update'}
            </Text>
          </View>
          {i.summary && (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: t.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{money(i.summary.price)}</Text>
              <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>{signed(i.summary.change)} {i.unit}</Text>
              <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>20 days: ±{pct(i.summary.range_20d, 0)}</Text>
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
        {open ? <DetailScreen id={open} onBack={() => setOpen(null)} /> : <ListScreen onOpen={setOpen} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
