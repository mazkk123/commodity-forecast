import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { load, type Call, type Calls, type Item, type Span, type Strategy } from './src/api';
import { DetailScreen } from './src/DetailScreen';
import { CurrencyProvider, RateNote, useMoney } from './src/currency';
import { DatesProvider } from './src/dates';
import { FormulaProvider, FormulaSwitch, NAMES, SPANS, SpanSwitch, STRATEGIES, useFormula, type Shown } from './src/formula';
import { LiveProvider, RefreshLine, useLatest, useLive } from './src/live';
import { Settings } from './src/Settings';
import { verdict } from './src/verdict';
import { forecastLabel, horizonLabel, pct, shortLabel, signed, trendColor, trendLabel, useIsDark, useTheme } from './src/theme';
import { Card, Chips, Group } from './src/ui';

const callText = (c: Call) => `${c.side === 'buy' ? '▲ Buy' : '▼ Sell'} ${c.name}`;
const callDetail = (c: Call) => `${pct(c.chance, 0)} chance it ${c.side === 'buy' ? 'rises' : 'falls'} over ${horizonLabel(c.h)}`;

/** Markets whose corrected chance reaches the threshold. */
function TopCalls({ data, onOpen }: { data: Calls; onOpen: (id: string) => void }) {
  const t = useTheme();
  const need = pct(data.threshold, 0);
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  return (
    <Card title={`Buy or sell now (${need}+ chance)`}>
      {data.calls.map((c) => (
        <Pressable key={c.id} onPress={() => onOpen(c.id)} accessibilityRole="button"
          style={{ minHeight: 44, justifyContent: 'center', borderTopWidth: 1, borderTopColor: t.line, marginTop: 6, paddingTop: 6 }}>
          <Text style={{ color: t.text, fontSize: 20, fontWeight: '700' }}>{callText(c)}</Text>
          <Text style={{ color: t.text, fontSize: 13 }}>{callDetail(c)}</Text>
        </Pressable>
      ))}
      <Text style={[small, { marginTop: 8 }]}>
        {data.past_claims > 0 ? `When the model felt this sure before, it was right ${pct(data.past_right / data.past_claims, 0)} of the time. ` : ''}Not financial advice.
      </Text>
    </Card>
  );
}

type Trend = 'all' | 'up' | 'down' | 'flat';
type Kind = 'all' | Item['kind'];
const KINDS = [['all', 'All'], ['commodity', 'Commodities'], ['crypto', 'Crypto'], ['stock', 'Stocks']] as const;
const stateOf = (i: Item, s: Strategy, span: Span) => (s === 'oneway' ? i.summary?.state : i.summary?.spans?.[span]?.[s].state);
const WANTED = { up: 1, down: -1, flat: 0 };
/** Side by side, a market counts as up or down only when every strategy says so. */
const inTrend = (i: Item, trend: Trend, shown: Shown, span: Span) =>
  trend === 'all' || (shown === 'all' ? STRATEGIES : [shown]).every((s) => stateOf(i, s, span) === WANTED[trend]);

/** The last 30 closes, as the card's picture. */
function Spark({ values }: { values: number[] }) {
  const t = useTheme();
  if (values.length < 2) return <View style={{ height: 40 }} />;
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(1)},${(38 - ((v - lo) / (hi - lo || 1)) * 36).toFixed(1)}`).join('');
  return (
    <Svg width="100%" height={40} viewBox="0 0 100 40" preserveAspectRatio="none">
      <Path d={d} stroke={t.series} strokeWidth={1.75} strokeLinejoin="round" fill="none" vectorEffect="non-scaling-stroke" />
    </Svg>
  );
}

function MarketCard({ i, onOpen }: { i: Item; onOpen: (id: string) => void }) {
  const t = useTheme();
  const { money } = useMoney();
  const { shown, picked, span } = useFormula();
  const latest = useLatest();
  const s = i.summary;
  const now = s && latest(i.id, s);
  const small = { color: t.muted, fontSize: 12, marginTop: 2 } as const;
  return (
    <Pressable onPress={() => onOpen(i.id)} accessibilityRole="button"
      style={{ backgroundColor: t.card, borderRadius: 14, padding: 12, flexGrow: 1, flexBasis: 150, maxWidth: 230, minWidth: 0 }}>
      {s && <Spark values={s.recent ?? []} />}
      <Text numberOfLines={1} style={{ color: t.text, fontSize: 15, fontWeight: '600', marginTop: 6 }}>{i.name}</Text>
      {s && now ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 2 }}>
            <Text style={{ color: t.text, fontSize: 15, fontVariant: ['tabular-nums'] }}>{money(now.price)}</Text>
            <Text style={{ color: t.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>{signed(now.change)}</Text>
          </View>
          {picked.map((k) => {
            const said = s.spans?.[span]?.[k];
            const state = stateOf(i, k, span);
            if (state === undefined) return <Text key={k} style={small}>{shown === 'all' ? `${NAMES[k]}: no forecast yet` : 'No forecast yet'}</Text>;
            if (shown !== 'all') return (
              <Text key={k} numberOfLines={1} style={{ color: trendColor(t, state), fontSize: 13, fontWeight: '600', marginTop: 4 }}>
                {k === 'oneway' ? trendLabel(state) : `${forecastLabel(state)} ${signed(said!.move)}`}
              </Text>
            );
            return (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 }}>
                <Text style={{ color: t.muted, fontSize: 12 }}>{NAMES[k]}</Text>
                <Text style={{ color: trendColor(t, state), fontSize: 12, fontWeight: '600' }}>{shortLabel(state)}</Text>
              </View>
            );
          })}
          <Text numberOfLines={1} style={small}>{s.young ? 'Wait · too new' : `${verdict(s.chance_up)} · ${pct(s.chance_up, 0)} to rise`}</Text>
        </>
      ) : <Text style={small}>{i.refreshing ? 'Fetching and training…' : i.error ?? 'Waiting for first update'}</Text>}
    </Pressable>
  );
}

type Filters = { trend: Trend; kind: Kind; find: string };

function ListScreen({ onOpen, filters, setFilters }: { onOpen: (id: string) => void; filters: Filters; setFilters: (f: Filters) => void }) {
  const t = useTheme();
  const { shown, span } = useFormula();
  const { version, busy, check } = useLive();
  const { code } = useMoney();
  const [items, setItems] = useState<Item[]>([]);
  const [calls, setCalls] = useState<Calls | null>(null);
  const [notice, setNotice] = useState('');
  const { kind, find } = filters;
  // Only these two can say "flat"; the strategy may have been changed on a market's page
  const trend = filters.trend === 'flat' && shown !== 'mandelbrot' && shown !== 'julia' ? 'all' : filters.trend;

  useEffect(() => {
    (async () => {
      try {
        const { data, stale } = await load<Item[]>('/commodities');
        setItems(data);
        setCalls((await load<Calls>('/calls')).data);
        setNotice(stale ? 'Server unreachable. Showing the last saved copy.' : '');
      } catch {
        setNotice('Server unreachable. Check that the backend is running, then pull down to retry.');
      }
    })();
  }, [version]);

  const word = find.trim().toLowerCase();
  const ofKind = items.filter((i) => (kind === 'all' || i.kind === kind) && `${i.name} ${i.id} ${i.note}`.toLowerCase().includes(word));
  const matching = ofKind.filter((i) => inTrend(i, trend, shown, span));
  const count = (f: Trend) => ofKind.filter((i) => inTrend(i, f, shown, span)).length;
  const set = (f: Partial<Filters>) => setFilters({ ...filters, ...f });
  const found = calls?.calls ?? [];

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, width: '100%', maxWidth: 960, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={check} />}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={find} onChangeText={(v) => set({ find: v })} placeholder="Search markets" placeholderTextColor={t.muted} accessibilityLabel="Search markets"
          autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
          style={{ flex: 1, minWidth: 0, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, fontSize: 16, paddingHorizontal: 18 }} />
        <Settings label={trend === 'all' ? 'Filters' : 'Filters · 1'} title="Filters and settings">
          <Group title="Strategy"><FormulaSwitch onChange={() => set({ trend: 'all' })} /></Group>
          <Group title={shown === 'all' ? 'Trend, where all three agree' : 'Trend'}>
            <Chips value={trend} onChange={(v) => set({ trend: v })} options={[
              { id: 'all', label: 'Any' }, { id: 'up', label: `▲ Up ${count('up')}` }, { id: 'down', label: `▼ Down ${count('down')}` },
              ...(shown === 'mandelbrot' || shown === 'julia' ? [{ id: 'flat' as const, label: `– Flat ${count('flat')}` }] : [])]} />
          </Group>
          <Group title="Look ahead"><SpanSwitch /></Group>
        </Settings>
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 20, marginTop: 4, paddingHorizontal: 6 }}>
        {KINDS.map(([id, label]) => (
          <Pressable key={id} onPress={() => set({ kind: id })} accessibilityRole="tab" accessibilityState={{ selected: id === kind }}
            style={{ minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: id === kind ? t.text : 'transparent' }}>
            <Text style={{ color: id === kind ? t.text : t.muted, fontSize: 15, fontWeight: id === kind ? '600' : '400' }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {!!notice && <Text style={{ color: t.muted, fontSize: 13, marginTop: 8 }}>{notice}</Text>}
      {found.length > 0 ? <TopCalls data={calls!} onOpen={onOpen} /> : (
        <Text style={{ color: t.muted, fontSize: 13, margin: 6, marginTop: 10 }}>
          {[NAMES[shown], shown !== 'oneway' && SPANS[span], trend !== 'all' && `${shown === 'all' ? 'All three ' : ''}${{ up: 'up', down: 'down', flat: 'flat' }[trend]} only`, code,
            calls && 'No strong signal today'].filter(Boolean).join(' · ')}
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        {matching.map((i) => <MarketCard key={i.id} i={i} onOpen={onOpen} />)}
        {/* keeps a last lone card the same width as the others */}
        {matching.length > 0 && Array.from({ length: 5 }, (_, k) => <View key={k} style={{ flexGrow: 1, flexBasis: 150, maxWidth: 230, height: 0 }} />)}
      </View>
      {items.length > 0 && !matching.length && <Text style={{ color: t.text, fontSize: 15, margin: 6 }}>No markets match.</Text>}
      <View style={{ height: 8 }} />
      <RateNote />
      <RefreshLine />
      <Text style={{ color: t.muted, fontSize: 13, textAlign: 'center' }}>Not financial advice.</Text>
    </ScrollView>
  );
}

export default function App() {
  const t = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  // Kept here so the filters survive opening a market and coming back
  const [filters, setFilters] = useState<Filters>({ trend: 'all', kind: 'all', find: '' });
  const dark = useIsDark();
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
        <StatusBar style={dark ? 'light' : 'dark'} />
        <DatesProvider><LiveProvider><FormulaProvider><CurrencyProvider>
          {open ? <DetailScreen id={open} onBack={() => setOpen(null)} />
            : <ListScreen onOpen={setOpen} filters={filters} setFilters={setFilters} />}
        </CurrencyProvider></FormulaProvider></LiveProvider></DatesProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
