import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDates } from './dates';
import type { Every, Outlook, Span, Strategy } from './api';
import { pct, useTheme, type Theme } from './theme';
import { Chips, Row } from './ui';

/** What to show: one strategy, or all of them side by side. Everything on a market's page follows it. */
export type Shown = 'all' | Strategy;
export const STRATEGIES: Strategy[] = ['oneway', 'mandelbrot', 'julia'];
export const NAMES: Record<Shown, string> = { all: 'Side by side', oneway: 'One-Way', mandelbrot: 'Mandelbrot', julia: 'Julia' };
export const SPANS: Record<Span, string> = { month: '30 days', two: '2 months' };
export const strategyColor = (t: Theme, s: Strategy) => ({ oneway: t.series, mandelbrot: t.formula, julia: t.julia })[s];

export type Retrain = Record<Strategy, Every>;
export const EVERY: Record<Every, string> = { day: 'Every day', week: 'Every week', month: 'Every month', quarter: 'Every 3 months' };
const SHORT: Record<Every, string> = { day: 'Day', week: 'Week', month: 'Month', quarter: '3 months' };
const DAILY: Retrain = { oneway: 'day', mandelbrot: 'day', julia: 'day' };

type Choice = { shown: Shown; picked: Strategy[]; span: Span; retrain: Retrain; choose: (s: Shown) => void; chooseSpan: (s: Span) => void; chooseRetrain: (r: Partial<Retrain>) => void };
const Context = createContext<Choice>({ shown: 'all', picked: STRATEGIES, span: 'month', retrain: DAILY, choose: () => {}, chooseSpan: () => {}, chooseRetrain: () => {} });
export const useFormula = () => useContext(Context);

export function FormulaProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown>('all');
  const [span, setSpan] = useState<Span>('month');
  const [retrain, setRetrain] = useState<Retrain>(DAILY);
  useEffect(() => {
    AsyncStorage.getItem('formula').then((f) => { if (f && f in NAMES) setShown(f as Shown); }).catch(() => {});
    AsyncStorage.getItem('span').then((s) => { if (s === 'two') setSpan(s); }).catch(() => {});
    AsyncStorage.getItem('retrain').then((s) => {
      const v = s && JSON.parse(s);
      if (v && STRATEGIES.every((k) => v[k] in EVERY)) setRetrain(v);
    }).catch(() => {});
  }, []);
  const choose = (s: Shown) => { setShown(s); AsyncStorage.setItem('formula', s).catch(() => {}); };
  const chooseSpan = (s: Span) => { setSpan(s); AsyncStorage.setItem('span', s).catch(() => {}); };
  const chooseRetrain = (r: Partial<Retrain>) => { const v = { ...retrain, ...r }; setRetrain(v); AsyncStorage.setItem('retrain', JSON.stringify(v)).catch(() => {}); };
  return <Context.Provider value={{ shown, picked: shown === 'all' ? STRATEGIES : [shown], span, retrain, choose, chooseSpan, chooseRetrain }}>{children}</Context.Provider>;
}

/** All four choices on one line, even on a small phone. */
export function FormulaSwitch({ onChange }: { onChange?: () => void }) {
  const t = useTheme();
  const { shown, choose } = useFormula();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.line, borderRadius: 12, padding: 3, marginBottom: 12 }}>
      {(Object.keys(NAMES) as Shown[]).map((s) => (
        <Pressable key={s} onPress={() => { choose(s); onChange?.(); }} accessibilityRole="button" accessibilityState={{ selected: s === shown }}
          style={{ flexGrow: 1, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, backgroundColor: s === shown ? t.card : 'transparent' }}>
          <Text style={{ color: t.text, fontSize: 13, fontWeight: s === shown ? '700' : '400' }}>{NAMES[s]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SpanSwitch() {
  const { span, chooseSpan } = useFormula();
  return <Chips value={span} onChange={chooseSpan} options={(Object.keys(SPANS) as Span[]).map((id) => ({ id, label: SPANS[id] }))} />;
}

/** One way of retraining. A report kept from before this was added has daily only. */
const at = (o: Outlook, e: Every) => (e === 'day' ? o : o.every?.[e] ?? o);

/** A market's strategies as they stand with the chosen retraining, in the shape of daily retraining. */
export function retrained(o: Outlook, r: Retrain): Outlook {
  const from = (k: Strategy) => at(o, r[k]);
  const span = (s: Span) => ({ ...o.spans[s], oneway: from('oneway').spans[s].oneway, mandelbrot: from('mandelbrot').spans[s].mandelbrot, julia: from('julia').spans[s].julia });
  return { ...o, mandelbrot: from('mandelbrot').mandelbrot, julia: from('julia').julia, spans: { month: span('month'), two: span('two') } };
}

/** On how many test days all three pointed one way, and how often that was right. */
export function agreement(s: Outlook['spans'][Span]) {
  const days = [...(s.real ?? '')].map((real, i) => ({ real, said: new Set(STRATEGIES.map((k) => s[k].votes[i])) })).filter((d) => d.said.size === 1 && !d.said.has('0'));
  return { n: days.length, right: days.length ? days.filter((d) => d.said.has(d.real)).length / days.length : null };
}

/** How often each strategy is retrained. With `o`, also when that last happened in this market. */
export function RetrainChoice({ o }: { o?: Outlook }) {
  const t = useTheme();
  const { day } = useDates();
  const { picked, retrain, span, chooseRetrain } = useFormula();
  const all = Object.keys(EVERY) as Every[];
  return (
    <View>
      {picked.map((k) => {
        const e = retrain[k], f = o && at(o, e);
        return (
          <View key={k} style={{ marginBottom: 10 }}>
            <Text style={{ color: t.text, fontSize: 14, fontWeight: '600', marginBottom: 6 }}>{NAMES[k]}</Text>
            <View style={{ flexDirection: 'row', backgroundColor: t.line, borderRadius: 12, padding: 3 }}>
              {all.map((x) => (
                <Pressable key={x} onPress={() => chooseRetrain({ [k]: x })} accessibilityRole="button" accessibilityState={{ selected: x === e }} accessibilityLabel={`Retrain ${NAMES[k]} ${EVERY[x].toLowerCase()}`}
                  style={{ flexGrow: 1, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: x === e ? t.card : 'transparent' }}>
                  <Text style={{ color: t.text, fontSize: 14, fontWeight: x === e ? '700' : '400' }}>{SHORT[x]}</Text>
                </Pressable>
              ))}
            </View>
            {f?.trained && <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 4 }}>Last retrained on the close of {day(f.trained)}. {f.next ? `Next: first close from ${day(f.next)}.` : 'Next: the next close.'}</Text>}
          </View>
        );
      })}
      {o?.every && (
        <>
          <Row head cells={['Right', ...picked.map((k) => NAMES[k])]} />
          {all.map((e) => <Row key={e} cells={[SHORT[e], ...picked.map((k) => { const v = at(o, e).spans[span][k].right; return v === null ? '–' : pct(v, 0); })]} />)}
          <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginTop: 8 }}>
            How often up or down was right over {SPANS[span]}, in the same past tests. Small differences are luck, so do not pick the highest number for that alone.
            {picked.includes('oneway') ? ' One-Way follows fixed rules for up and down, so retraining only changes how big a move it expects.' : ''}
          </Text>
        </>
      )}
    </View>
  );
}
