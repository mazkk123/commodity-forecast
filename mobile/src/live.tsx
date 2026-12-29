import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, Text } from 'react-native';
import { isHostedPage, loadLive, takeNewForecasts, type Live } from './api';
import { useDates } from './dates';
import { useTheme } from './theme';

const EVERY = 5 * 60_000;
type State = { version: number; live: Live | null; checked: Date | null; busy: boolean; newApp: boolean; check: () => Promise<void> };
const Context = createContext<State>({ version: 0, live: null, checked: null, busy: false, newApp: false, check: async () => {} });
/** version goes up after each check: load your data again when it changes. */
export const useLive = () => useContext(Context);

export function LiveProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<State, 'check'>>({ version: 0, live: null, checked: null, busy: false, newApp: false });
  const last = useRef(0);
  const check = useCallback(async () => {
    last.current = Date.now();
    setState((s) => ({ ...s, busy: true }));
    const [live, forecasts] = await Promise.allSettled([loadLive(), takeNewForecasts()]);
    setState((s) => ({
      version: s.version + 1, busy: false,
      live: live.status === 'fulfilled' && live.value?.prices ? live.value : s.live,
      checked: live.status === 'fulfilled' || forecasts.status === 'fulfilled' ? new Date() : s.checked,
      newApp: forecasts.status === 'fulfilled' ? forecasts.value : s.newApp,
    }));
  }, []);
  useEffect(() => {
    check();
    const timer = setInterval(check, EVERY);
    // Phones pause timers in the background, so also check on coming back
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && Date.now() - last.current > 60_000) check(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [check]);
  return <Context.Provider value={{ ...state, check }}>{children}</Context.Provider>;
}

/** The latest price, if it is newer than the close the forecast was made from. */
export function useLatest() {
  const { live } = useLive();
  return (id: string, s: { origin: string; price: number; change: number }) => {
    const q = live?.prices[id];
    const newer = q && new Date(q.time * 1000).toISOString().slice(0, 10) > s.origin;
    return newer ? { price: q.price, change: q.price / s.price - 1, time: new Date(q.time * 1000).toISOString() } : { price: s.price, change: s.change, time: null };
  };
}

export function RefreshLine() {
  const t = useTheme();
  const { moment } = useDates();
  const { checked, busy, newApp, check } = useLive();
  const reload = newApp && isHostedPage;
  return (
    <Pressable onPress={() => (reload ? window.location.reload() : check())} disabled={busy} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: t.muted, fontSize: 13, textAlign: 'center' }}>
        {busy ? 'Checking for new prices…' : checked ? `Checked ${moment(checked.toISOString())}. Checks every 5 minutes. ` : 'Could not check for new prices. '}
        {!busy && <Text style={{ color: t.series, fontWeight: '600' }}>{reload ? 'Load the new version' : 'Check now'}</Text>}
      </Text>
    </Pressable>
  );
}
