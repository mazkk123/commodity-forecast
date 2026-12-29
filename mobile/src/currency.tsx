import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Text } from 'react-native';
import { load, type Rates } from './api';
import { plain, useTheme } from './theme';
import { useDates } from './dates';
import { useLive } from './live';
import { Picker } from './ui';

type Choice = { code: string; rates: Rates; choose: (code: string) => void };
const none: Rates = { date: null, rates: { USD: 1 }, names: { USD: 'US dollar' } };
const Context = createContext<Choice>({ code: 'USD', rates: none, choose: () => {} });
const KEY = 'currency';

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [wanted, setWanted] = useState('USD');
  const [rates, setRates] = useState(none);
  const { version } = useLive();
  useEffect(() => { AsyncStorage.getItem(KEY).then((c) => { if (c) setWanted(c); }).catch(() => {}); }, []);
  useEffect(() => {
    load<Rates>('/rates').then(({ data }) => { if (data?.rates) setRates(data); }).catch(() => {});
  }, [version]);
  const choose = (c: string) => { setWanted(c); AsyncStorage.setItem(KEY, c).catch(() => {}); };
  // Without a rate, stay in dollars rather than show a wrong price.
  const code = rates.rates[wanted] ? wanted : 'USD';
  return <Context.Provider value={{ code, rates, choose }}>{children}</Context.Provider>;
}

/** money: a dollar price in the chosen currency. unit: "USD/t" with that currency's code. */
export function useMoney() {
  const { code, rates } = useContext(Context);
  return {
    code, date: rates.date,
    money: (usd: number) => plain(usd * rates.rates[code]),
    unit: (u: string) => u.replace('USD', code),
  };
}

export function CurrencyButton() {
  const { code, rates, choose } = useContext(Context);
  return (
    <Picker title="Show prices in" label={code} spoken={`Currency: ${rates.names[code]}. Change`} value={code} onChange={choose}
      options={Object.keys(rates.rates).map((c) => ({ id: c, lead: c, text: rates.names[c] }))} />
  );
}

/** Says which rate was used. Nothing to say in dollars. */
export function RateNote() {
  const t = useTheme();
  const { code, date } = useMoney();
  const { day } = useDates();
  if (code === 'USD') return null;
  return (
    <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginBottom: 12 }}>
      Converted from US dollars at the {date ? day(date) : 'latest'} rate, past prices included. Trends and percentages are for the dollar price.
    </Text>
  );
}
