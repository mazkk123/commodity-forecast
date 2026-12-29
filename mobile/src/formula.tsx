import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Span } from './api';
import { Chips } from './ui';

/** Which formula the trends, filters and stop-losses follow, and how far ahead to look. */
export type Formula = 'oneway' | 'mandelbrot';
export const FORMULAS: Record<Formula, string> = { oneway: 'One-Way Formula', mandelbrot: 'Mandelbrot' };
export const SPANS: Record<Span, string> = { month: '30 days', two: '2 months' };
type Choice = { formula: Formula; span: Span; choose: (f: Formula) => void; chooseSpan: (s: Span) => void };
const Context = createContext<Choice>({ formula: 'oneway', span: 'month', choose: () => {}, chooseSpan: () => {} });
export const useFormula = () => useContext(Context);

export function FormulaProvider({ children }: { children: ReactNode }) {
  const [formula, setFormula] = useState<Formula>('oneway');
  const [span, setSpan] = useState<Span>('month');
  useEffect(() => {
    AsyncStorage.getItem('formula').then((f) => { if (f === 'mandelbrot') setFormula(f); }).catch(() => {});
    AsyncStorage.getItem('span').then((s) => { if (s === 'two') setSpan(s); }).catch(() => {});
  }, []);
  const choose = (f: Formula) => { setFormula(f); AsyncStorage.setItem('formula', f).catch(() => {}); };
  const chooseSpan = (s: Span) => { setSpan(s); AsyncStorage.setItem('span', s).catch(() => {}); };
  return <Context.Provider value={{ formula, span, choose, chooseSpan }}>{children}</Context.Provider>;
}

const list = <T extends string>(names: Record<T, string>) => (Object.keys(names) as T[]).map((id) => ({ id, label: names[id] }));

export function FormulaSwitch({ onChange }: { onChange?: () => void }) {
  const { formula, choose } = useFormula();
  return <Chips value={formula} onChange={(f) => { choose(f); onChange?.(); }} options={list(FORMULAS)} />;
}

export function SpanSwitch() {
  const { span, chooseSpan } = useFormula();
  return <Chips value={span} onChange={chooseSpan} options={list(SPANS)} />;
}
