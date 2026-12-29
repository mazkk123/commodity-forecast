import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Picker } from './ui';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
type Style = { name: string; full: (y: string, m: string, d: string) => string; short: (m: string, d: string) => string };
const word = (m: string) => MONTHS[Number(m) - 1];
const STYLES: Record<string, Style> = {
  words: { name: 'Day and month name', full: (y, m, d) => `${Number(d)} ${word(m)} ${y}`, short: (m, d) => `${Number(d)} ${word(m)}` },
  dmy: { name: 'Day / month / year', full: (y, m, d) => `${d}/${m}/${y}`, short: (m, d) => `${d}/${m}` },
  mdy: { name: 'Month / day / year', full: (y, m, d) => `${m}/${d}/${y}`, short: (m, d) => `${m}/${d}` },
  iso: { name: 'Year-month-day', full: (y, m, d) => `${y}-${m}-${d}`, short: (m, d) => `${m}-${d}` },
};
const KEY = 'dates';
const Context = createContext<{ id: string; choose: (id: string) => void }>({ id: 'words', choose: () => {} });

export function DatesProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState('words');
  useEffect(() => { AsyncStorage.getItem(KEY).then((s) => { if (s && STYLES[s]) setId(s); }).catch(() => {}); }, []);
  const choose = (s: string) => { setId(s); AsyncStorage.setItem(KEY, s).catch(() => {}); };
  return <Context.Provider value={{ id, choose }}>{children}</Context.Provider>;
}

/** Dates arrive as "2026-12-29". day: with the year. shortDay: without. */
export function useDates() {
  const style = STYLES[useContext(Context).id];
  const parts = (s: string) => s.slice(0, 10).split('-') as [string, string, string];
  const day = (s: string) => style.full(...parts(s));
  const two = (n: number) => String(n).padStart(2, '0');
  return {
    day,
    shortDay: (s: string) => { const [, m, d] = parts(s); return style.short(m, d); },
    /** A moment, in this phone's time zone. */
    moment: (s: string) => {
      const t = new Date(s);
      return `${day(`${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}`)}, ${two(t.getHours())}:${two(t.getMinutes())}`;
    },
  };
}

export function DateButton() {
  const { id, choose } = useContext(Context);
  return (
    <Picker title="Show dates as" label={STYLES[id].short('12', '31')} spoken={`Date format: ${STYLES[id].name}. Change`} value={id} onChange={choose}
      options={Object.entries(STYLES).map(([k, s]) => ({ id: k, text: `${s.full('2026', '12', '31')}  (${s.name.toLowerCase()})` }))} />
  );
}
