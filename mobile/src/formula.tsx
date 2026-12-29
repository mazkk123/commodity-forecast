import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Chips } from './ui';

/** Which formula the trends, filters and market pages follow. */
export type Formula = 'oneway' | 'mandelbrot';
const KEY = 'formula';
const Context = createContext<{ formula: Formula; choose: (f: Formula) => void }>({ formula: 'oneway', choose: () => {} });
export const useFormula = () => useContext(Context);

export function FormulaProvider({ children }: { children: ReactNode }) {
  const [formula, setFormula] = useState<Formula>('oneway');
  useEffect(() => { AsyncStorage.getItem(KEY).then((f) => { if (f === 'mandelbrot') setFormula(f); }).catch(() => {}); }, []);
  const choose = (f: Formula) => { setFormula(f); AsyncStorage.setItem(KEY, f).catch(() => {}); };
  return <Context.Provider value={{ formula, choose }}>{children}</Context.Provider>;
}

export function FormulaSwitch({ onChange }: { onChange?: () => void }) {
  const { formula, choose } = useFormula();
  return (
    <Chips value={formula} onChange={(f) => { choose(f); onChange?.(); }}
      options={[{ id: 'oneway', label: 'One-Way Formula' }, { id: 'mandelbrot', label: 'Mandelbrot' }]} />
  );
}
