import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { load, type Rates } from './api';
import { plain, useTheme } from './theme';

type Choice = { code: string; rates: Rates; choose: (code: string) => void };
const none: Rates = { date: null, rates: { USD: 1 }, names: { USD: 'US dollar' } };
const Context = createContext<Choice>({ code: 'USD', rates: none, choose: () => {} });
const KEY = 'currency';

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [wanted, setWanted] = useState('USD');
  const [rates, setRates] = useState(none);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((c) => { if (c) setWanted(c); }).catch(() => {});
    load<Rates>('/rates').then(({ data }) => { if (data?.rates) setRates(data); }).catch(() => {});
  }, []);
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
  const t = useTheme();
  const { code, rates, choose } = useContext(Context);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Currency: ${rates.names[code]}. Change`}
        style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, justifyContent: 'center' }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>{code} ▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
          <Pressable onPress={() => setOpen(false)} accessibilityLabel="Close" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />
          <View style={{ backgroundColor: t.card, borderRadius: 14, maxHeight: '80%', width: '100%', maxWidth: 420, alignSelf: 'center', padding: 16 }}>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 18, fontWeight: '700', marginBottom: 8 }}>Show prices in</Text>
            <ScrollView>
              {Object.keys(rates.rates).map((c) => (
                <Pressable key={c} onPress={() => { choose(c); setOpen(false); }} accessibilityRole="button" accessibilityState={{ selected: c === code }}
                  style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: t.line }}>
                  <Text style={{ color: t.text, width: 56, fontWeight: '600', fontSize: 15 }}>{c}</Text>
                  <Text style={{ color: t.text, flex: 1, fontSize: 15 }}>{rates.names[c]}</Text>
                  <Text style={{ color: t.series, fontSize: 16 }}>{c === code ? '✓' : ''}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
              <Text style={{ color: t.series, fontSize: 16 }}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** Says which rate was used. Nothing to say in dollars. */
export function RateNote() {
  const t = useTheme();
  const { code, date } = useMoney();
  if (code === 'USD') return null;
  return (
    <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18, marginBottom: 12 }}>
      Converted from US dollars at the {date} rate, past prices included. Trends and percentages are for the dollar price.
    </Text>
  );
}
