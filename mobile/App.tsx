import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CurrencyProvider } from './src/currency';
import { DatesProvider } from './src/dates';
import { DetailScreen } from './src/DetailScreen';
import { FavouritesProvider } from './src/favourites';
import { FormulaProvider } from './src/formula';
import { ListScreen, START, type Filters } from './src/ListScreen';
import { LiveProvider } from './src/live';
import { useIsDark, useTheme } from './src/theme';

export default function App() {
  const t = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  // Kept here so the filters survive opening a market and coming back
  const [filters, setFilters] = useState<Filters>(START);
  const dark = useIsDark();
  const wide = useWindowDimensions().width >= 1000;      // room for the list and a market side by side
  const seen = open ?? (wide ? 'bitcoin' : null);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!open) return false;
      setOpen(null);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  // A tapped alert names the market to open
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const show = (id: unknown) => { if (typeof id === 'string' && /^[a-z0-9-]+$/.test(id)) setOpen(id); };
    show(window.location.hash.slice(1));
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    const heard = (e: MessageEvent) => show(e.data?.open);
    navigator.serviceWorker?.addEventListener('message', heard);
    return () => navigator.serviceWorker?.removeEventListener('message', heard);
  }, []);

  const list = <ListScreen onOpen={setOpen} chosen={wide ? seen : null} filters={filters} setFilters={setFilters} />;
  const market = seen && <DetailScreen key={seen} id={seen} onBack={wide ? null : () => setOpen(null)} />;
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <DatesProvider><LiveProvider><FormulaProvider><CurrencyProvider><FavouritesProvider>
          {wide ? (
            <View style={{ flex: 1, flexDirection: 'row' }}>
              <View style={{ width: 420, borderRightWidth: 1, borderRightColor: t.line }}>{list}</View>
              <View style={{ flex: 1 }}>{market}</View>
            </View>
          ) : market || list}
        </FavouritesProvider></CurrencyProvider></FormulaProvider></LiveProvider></DatesProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
