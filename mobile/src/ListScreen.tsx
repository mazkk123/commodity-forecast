import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { load, type Call, type Calls, type Index, type Item, type Span, type Strategy } from './api';
import { Alerts } from './Alerts';
import { RateNote, useMoney } from './currency';
import { useFavourites } from './favourites';
import { FormulaSwitch, NAMES, RetrainChoice, SPANS, SpanSwitch, STRATEGIES, useFormula, type Retrain, type Shown } from './formula';
import { RefreshLine, useLatest, useLive } from './live';
import { Settings } from './Settings';
import { forecastLabel, horizonLabel, onTrend, pct, plain, signed, trendColor, trendLabel, useTheme, type Theme } from './theme';
import { Card, Chips, Group, Picker } from './ui';
import { verdict } from './verdict';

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
type Tab = 'mine' | 'all' | Item['kind'];
type Sort = 'group' | 'rise' | 'fall' | 'name';
export type Filters = { trend: Trend; tab: Tab; group: string; sort: Sort; find: string };
export const START: Filters = { trend: 'all', tab: 'all', group: '', sort: 'group', find: '' };
const TABS = [['mine', '★ My list'], ['all', 'All'], ['stock', 'Stocks'], ['crypto', 'Crypto'], ['commodity', 'Commodities']] as const;
const KINDS: Item['kind'][] = ['stock', 'crypto', 'commodity'];
const SORTS: Record<Sort, string> = { group: 'By type', rise: 'Biggest rise', fall: 'Biggest fall', name: 'A to Z' };

const sayOf = (i: Item, s: Strategy, span: Span, r: Retrain) => { const v = i.summary?.spans?.[span], e = r[s]; return (e === 'day' ? v : v?.every?.[e] ?? v)?.[s]; };
const stateOf = (i: Item, s: Strategy, span: Span, r: Retrain) => (s === 'oneway' ? i.summary?.state : sayOf(i, s, span, r)?.state);
const WANTED = { up: 1, down: -1, flat: 0 };
/** Side by side, a market counts as up or down only when every strategy says so. */
const inTrend = (i: Item, trend: Trend, shown: Shown, span: Span, r: Retrain) =>
  trend === 'all' || (shown === 'all' ? STRATEGIES : [shown]).every((s) => stateOf(i, s, span, r) === WANTED[trend]);

/** What the chosen strategies say, in a few words. */
function says(i: Item, shown: Shown, span: Span, r: Retrain): { state: number; text: string } {
  if (shown !== 'all') {
    const state = stateOf(i, shown, span, r);
    if (state === undefined) return { state: 0, text: 'No forecast yet' };
    return { state, text: shown === 'oneway' ? trendLabel(state) : `${forecastLabel(state)} ${signed(sayOf(i, shown, span, r)!.move, 1)}` };
  }
  const votes = STRATEGIES.map((s) => stateOf(i, s, span, r)).filter((v) => v !== undefined);
  if (votes.length < STRATEGIES.length) return { state: 0, text: 'No forecast yet' };
  const up = votes.filter((v) => v > 0).length, down = votes.filter((v) => v < 0).length;
  if (up === down || Math.max(up, down) < 2) return { state: 0, text: '– Mixed' };
  const n = Math.max(up, down);
  return { state: up - down, text: `${up > down ? '▲' : '▼'} ${n === 3 ? 'All 3' : '2 of 3'} ${up > down ? 'up' : 'down'}` };
}

/** The last 30 closes, green or red by where they ended. */
function Spark({ values }: { values: number[] }) {
  const t = useTheme();
  if (values.length < 2) return <View style={{ width: 64 }} />;
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * 62 + 1).toFixed(1)},${(26 - ((v - lo) / (hi - lo || 1)) * 24).toFixed(1)}`).join('');
  return (
    <Svg width={64} height={28}>
      <Path d={d} stroke={trendColor(t, values[values.length - 1] - values[0])} strokeWidth={1.5} strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Rounded to nothing counts as no change, so 0.00% is never red. */
const direction = (change: number) => (Math.abs(change) < 0.00005 ? 0 : Math.sign(change));

function MarketRow({ i, onOpen, chosen, first }: { i: Item; onOpen: (id: string) => void; chosen: boolean; first: boolean }) {
  const t = useTheme();
  const { money } = useMoney();
  const { shown, span, retrain } = useFormula();
  const latest = useLatest();
  const s = i.summary, now = s && latest(i.id, s);
  const said = says(i, shown, span, retrain), call = s ? verdict(s.chance_up) : 'Wait';
  const way = now ? direction(now.change) : 0;
  const small = { color: t.muted, fontSize: 12, marginTop: 2 } as const;
  return (
    <Pressable onPress={() => onOpen(i.id)} accessibilityRole="button" accessibilityState={{ selected: chosen }}
      accessibilityLabel={now ? `${i.name}, ${money(now.price)}, ${signed(now.change)}. ${said.text}` : i.name}
      style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 6,
        borderTopWidth: first ? 0 : 1, borderTopColor: t.line, borderLeftWidth: 3, borderLeftColor: chosen ? t.series : 'transparent' }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>{i.name}</Text>
        {s ? (
          <Text numberOfLines={1} style={small}>
            {i.symbol}{'  '}<Text style={{ color: trendColor(t, said.state) }}>{said.text}</Text>
            {call !== 'Wait' && <Text style={{ color: t.text, fontWeight: '700' }}>{'  '}{call} {pct(call === 'Buy' ? s.chance_up : 1 - s.chance_up, 0)}</Text>}
          </Text>
        ) : <Text numberOfLines={1} style={small}>{i.refreshing ? 'Fetching and training…' : i.error ?? 'Waiting for first update'}</Text>}
      </View>
      {s && now && (
        <>
          <Spark values={s.recent ?? []} />
          <View style={{ alignItems: 'flex-end', width: 82 }}>
            <Text numberOfLines={1} style={{ color: t.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{money(now.price)}</Text>
            <View style={{ marginTop: 3, minWidth: 68, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: way ? trendColor(t, way) : t.line }}>
              <Text style={{ color: way ? onTrend(t) : t.text, fontSize: 12, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] }}>{signed(now.change)}</Text>
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
}

/** How the wider market is doing. These are not forecast. */
function Indexes({ list }: { list: Index[] }) {
  const t = useTheme();
  const latest = useLatest();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 10 }} contentContainerStyle={{ gap: 8 }}>
      {list.map((x) => {
        const now = latest(x.id, x), way = x.id === 'vix' ? 0 : direction(now.change);    // more fear is not good news
        return (
          <View key={x.id} style={{ backgroundColor: t.card, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 104 }}>
            <Text style={{ color: t.muted, fontSize: 12 }}>{x.name}</Text>
            <Text style={{ color: t.text, fontSize: 14, fontWeight: '600', marginTop: 2, fontVariant: ['tabular-nums'] }}>{plain(now.price)}</Text>
            <Text style={{ color: way ? trendColor(t, way) : t.text, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{signed(now.change)}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

function Pills({ options, value, onChange, theme: t }: { options: string[]; value: string; onChange: (v: string) => void; theme: Theme }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 6 }} contentContainerStyle={{ gap: 8 }}>
      {['', ...options].map((o) => (
        <Pressable key={o} onPress={() => onChange(o)} accessibilityRole="button" accessibilityState={{ selected: o === value }}
          style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: o === value ? t.text : t.card }}>
          <Text style={{ color: o === value ? t.bg : t.text, fontSize: 14 }}>{o || 'All types'}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** `chosen`: the market open beside the list on a wide screen. */
export function ListScreen({ onOpen, chosen, filters, setFilters }: { onOpen: (id: string) => void; chosen: string | null; filters: Filters; setFilters: (f: Filters) => void }) {
  const t = useTheme();
  const { shown, span, retrain } = useFormula();
  const { version, busy, check } = useLive();
  const { code } = useMoney();
  const { ids } = useFavourites();
  const latest = useLatest();
  const [items, setItems] = useState<Item[]>([]);
  const [indexes, setIndexes] = useState<Index[]>([]);
  const [calls, setCalls] = useState<Calls | null>(null);
  const [notice, setNotice] = useState('');
  const { tab, find, group, sort } = filters;
  // Only these two can say "flat"; the strategy may have been changed on a market's page
  const trend = filters.trend === 'flat' && shown !== 'mandelbrot' && shown !== 'julia' ? 'all' : filters.trend;

  useEffect(() => {
    (async () => {
      try {
        const { data, stale } = await load<Item[]>('/commodities');
        setItems(data);
        setCalls((await load<Calls>('/calls')).data);
        setIndexes((await load<Index[]>('/indexes')).data ?? []);
        setNotice(stale ? 'Server unreachable. Showing the last saved copy.' : '');
      } catch {
        setNotice('Server unreachable. Check that the backend is running, then pull down to retry.');
      }
    })();
  }, [version]);

  const word = find.trim().toLowerCase();
  // A search looks everywhere, whichever tab is open
  const inTab = word ? items.filter((i) => `${i.name} ${i.id} ${i.symbol} ${i.group} ${i.note}`.toLowerCase().includes(word))
    : items.filter((i) => (tab === 'mine' ? ids.includes(i.id) : tab === 'all' || i.kind === tab));
  const groups = [...new Set(KINDS.flatMap((k) => inTab.filter((i) => i.kind === k)).map((i) => i.group))];
  const narrow = !word && tab === 'stock' && groups.includes(group) ? group : '';
  const ofKind = inTab.filter((i) => !narrow || i.group === narrow);
  const change = (i: Item) => (i.summary ? latest(i.id, i.summary).change : 0);
  const matching = ofKind.filter((i) => inTrend(i, trend, shown, span, retrain));
  if (sort !== 'group') matching.sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'rise' ? change(b) - change(a) : change(a) - change(b)));
  const sections = sort === 'group' ? groups.map((g) => ({ title: g, rows: matching.filter((i) => i.group === g) })).filter((x) => x.rows.length)
    : matching.length ? [{ title: '', rows: matching }] : [];
  const count = (f: Trend) => ofKind.filter((i) => inTrend(i, f, shown, span, retrain)).length;
  const set = (f: Partial<Filters>) => setFilters({ ...filters, ...f });
  const found = calls?.calls ?? [];
  const head = { color: t.muted, fontSize: 12 } as const;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, width: '100%', maxWidth: 720, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={check} />}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={find} onChangeText={(v) => set({ find: v })} placeholder="Search name or symbol" placeholderTextColor={t.muted} accessibilityLabel="Search markets"
          autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
          style={{ flex: 1, minWidth: 0, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, fontSize: 16, paddingHorizontal: 14 }} />
        <Alerts />
        <Settings label={trend === 'all' ? 'Filters' : 'Filters · 1'} title="Filters and settings">
          <Group title="Strategy"><FormulaSwitch onChange={() => set({ trend: 'all' })} /></Group>
          <Group title={shown === 'all' ? 'Trend, where all three agree' : 'Trend'}>
            <Chips value={trend} onChange={(v) => set({ trend: v })} options={[
              { id: 'all', label: 'Any' }, { id: 'up', label: `▲ Up ${count('up')}` }, { id: 'down', label: `▼ Down ${count('down')}` },
              ...(shown === 'mandelbrot' || shown === 'julia' ? [{ id: 'flat' as const, label: `– Flat ${count('flat')}` }] : [])]} />
          </Group>
          <Group title="Look ahead"><SpanSwitch /></Group>
          <Group title="Retrain on new prices every"><RetrainChoice /></Group>
        </Settings>
      </View>
      {!!notice && <Text style={{ color: t.muted, fontSize: 13, marginTop: 8 }}>{notice}</Text>}
      {indexes.length > 0 && <Indexes list={indexes} />}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={{ flexGrow: 0, marginTop: 6 }} contentContainerStyle={{ gap: 18, paddingHorizontal: 4 }}>
        {TABS.map(([id, label]) => {
          const on = id === tab && !word;
          return (
            <Pressable key={id} onPress={() => set({ tab: id, group: '', find: '' })} accessibilityRole="tab" accessibilityState={{ selected: on }}
              style={{ minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: on ? t.text : 'transparent' }}>
              <Text style={{ color: on ? t.text : t.muted, fontSize: 15, fontWeight: on ? '600' : '400' }}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {tab === 'stock' && !word && <Pills options={groups} value={narrow} onChange={(v) => set({ group: v })} theme={t} />}
      {found.length > 0 && <View style={{ marginTop: 10 }}><TopCalls data={calls!} onOpen={onOpen} /></View>}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8, marginBottom: 6, paddingLeft: 4 }}>
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, flex: 1 }}>
          {calls && !found.length ? 'No strong buy or sell today\n' : ''}
          {['Forecast: ' + (shown === 'all' ? '3 strategies' : NAMES[shown]), shown !== 'oneway' && `${SPANS[span]} ahead`, trend !== 'all' && `${trend} only`, code !== 'USD' && code].filter(Boolean).join(', ')}
        </Text>
        <Picker title="Sort markets" label={SORTS[sort]} spoken={`Sorted: ${SORTS[sort]}. Change`} value={sort} onChange={(v) => set({ sort: v as Sort })}
          options={(Object.keys(SORTS) as Sort[]).map((id) => ({ id, text: SORTS[id] }))} />
      </View>
      {sections.map((x, k) => (
        <View key={x.title} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingLeft: 4, paddingRight: 12, marginBottom: 6 }}>
            <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: t.text, fontSize: 14, fontWeight: '700' }}>{x.title || 'Markets'}</Text>
            {!k && <><Text style={[head, { width: 64 }]}>30 days</Text><Text style={[head, { width: 82, textAlign: 'right' }]}>Price, day</Text></>}
          </View>
          <View style={{ backgroundColor: t.card, borderRadius: 12, overflow: 'hidden' }}>
            {x.rows.map((i, k) => <MarketRow key={i.id} i={i} onOpen={onOpen} chosen={i.id === chosen} first={!k} />)}
          </View>
        </View>
      ))}
      {items.length > 0 && !matching.length && (
        <Text style={{ color: t.text, fontSize: 15, lineHeight: 22, margin: 6, marginBottom: 16 }}>
          {tab === 'mine' && !word && !ids.length ? 'Your list is empty. Open a market and tap ☆ Add to keep it here.' : 'No markets match.'}
        </Text>
      )}
      <RateNote />
      <RefreshLine />
      <Text style={{ color: t.muted, fontSize: 13, textAlign: 'center' }}>Not financial advice.</Text>
    </ScrollView>
  );
}
