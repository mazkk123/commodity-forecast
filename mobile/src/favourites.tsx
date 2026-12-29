import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text } from 'react-native';
import { useTheme } from './theme';

const KEY = 'favourites';
const Context = createContext<{ ids: string[]; toggle: (id: string) => void }>({ ids: [], toggle: () => {} });
export const useFavourites = () => useContext(Context);

export function FavouritesProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((s) => { const v: unknown = s && JSON.parse(s); if (Array.isArray(v)) setIds(v); }).catch(() => {});
  }, []);
  const toggle = (id: string) => {
    const next = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
    setIds(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  };
  return <Context.Provider value={{ ids, toggle }}>{children}</Context.Provider>;
}

export function Star({ id, name }: { id: string; name: string }) {
  const t = useTheme();
  const { ids, toggle } = useFavourites();
  const on = ids.includes(id);
  return (
    <Pressable onPress={() => toggle(id)} accessibilityRole="button" accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `Remove ${name} from My list` : `Add ${name} to My list`}
      style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: on ? t.series : t.line, backgroundColor: t.card, justifyContent: 'center' }}>
      <Text style={{ color: on ? t.series : t.text, fontSize: 15, fontWeight: '600' }}>{on ? '★ In My list' : '☆ Add'}</Text>
    </Pressable>
  );
}
