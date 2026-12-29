import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Span, Strategy } from './api';
import { useTheme, type Theme } from './theme';
import { Chips } from './ui';

/** What to show: one strategy, or all of them side by side. Everything on a market's page follows it. */
export type Shown = 'all' | Strategy;
export const STRATEGIES: Strategy[] = ['oneway', 'mandelbrot', 'julia'];
export const NAMES: Record<Shown, string> = { all: 'Side by side', oneway: 'One-Way', mandelbrot: 'Mandelbrot', julia: 'Julia' };
export const SPANS: Record<Span, string> = { month: '30 days', two: '2 months' };
export const strategyColor = (t: Theme, s: Strategy) => ({ oneway: t.series, mandelbrot: t.formula, julia: t.julia })[s];

type Choice = { shown: Shown; picked: Strategy[]; span: Span; choose: (s: Shown) => void; chooseSpan: (s: Span) => void };
const Context = createContext<Choice>({ shown: 'all', picked: STRATEGIES, span: 'month', choose: () => {}, chooseSpan: () => {} });
export const useFormula = () => useContext(Context);

export function FormulaProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown>('all');
  const [span, setSpan] = useState<Span>('month');
  useEffect(() => {
    AsyncStorage.getItem('formula').then((f) => { if (f && f in NAMES) setShown(f as Shown); }).catch(() => {});
    AsyncStorage.getItem('span').then((s) => { if (s === 'two') setSpan(s); }).catch(() => {});
  }, []);
  const choose = (s: Shown) => { setShown(s); AsyncStorage.setItem('formula', s).catch(() => {}); };
  const chooseSpan = (s: Span) => { setSpan(s); AsyncStorage.setItem('span', s).catch(() => {}); };
  return <Context.Provider value={{ shown, picked: shown === 'all' ? STRATEGIES : [shown], span, choose, chooseSpan }}>{children}</Context.Provider>;
}

/** All four choices on one line, even on a small phone. */
export function FormulaSwitch({ onChange }: { onChange?: () => void }) {
  const t = useTheme();
  const { shown, choose } = useFormula();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.line, borderRadius: 12, padding: 3, marginBottom: 12 }}>
      {(Object.keys(NAMES) as Shown[]).map((s) => (
        <Pressable key={s} onPress={() => { choose(s); onChange?.(); }} accessibilityRole="button" accessibilityState={{ selected: s === shown }}
          style={{ flexGrow: 1, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: s === shown ? t.card : 'transparent' }}>
          <Text style={{ color: t.text, fontSize: 14, fontWeight: s === shown ? '700' : '400' }}>{NAMES[s]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SpanSwitch() {
  const { span, chooseSpan } = useFormula();
  return <Chips value={span} onChange={chooseSpan} options={(Object.keys(SPANS) as Span[]).map((id) => ({ id, label: SPANS[id] }))} />;
}
