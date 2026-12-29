import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform, useColorScheme } from 'react-native';

const light = { bg: '#f5f5f5', card: '#ffffff', text: '#191919', muted: '#666666', line: '#e3e3e3', series: '#257de0', up: '#157f3c', down: '#b3261e', formula: '#eb6834', julia: '#a63d9b' };
const dark = { bg: '#0f0f0f', card: '#191919', text: '#efefef', muted: '#9c9c9c', line: '#333333', series: '#338ced', up: '#5bd08a', down: '#ff8f87', formula: '#d95926', julia: '#c55bb5' };
export type Theme = typeof light;

// A web host may force a theme with data-theme on the page; otherwise follow the device.
const root = Platform.OS === 'web' && typeof document !== 'undefined' ? document.documentElement : null;
const forced = () => root?.dataset.theme;
const watch = (changed: () => void) => {
  if (!root) return () => {};
  const seen = new MutationObserver(changed);
  seen.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  return () => seen.disconnect();
};

/** The user's own choice wins over the page and the device. */
export type Look = 'auto' | 'light' | 'dark';
const LOOK = 'theme';
const isLook = (v: unknown): v is Look => v === 'auto' || v === 'light' || v === 'dark';
let look: Look = 'auto';
const listeners = new Set<() => void>();
const apply = (v: Look) => {
  look = v;
  if (root) root.style.colorScheme = v === 'auto' ? 'light dark' : v;    // scroll bars and the keyboard
  listeners.forEach((f) => f());
};
if (root) {      // read at once on the web, so the page does not flash the wrong colours
  try { const v = window.localStorage.getItem(LOOK); apply(isLook(v) ? v : 'auto'); } catch { apply('auto'); }
} else AsyncStorage.getItem(LOOK).then((v) => { if (isLook(v)) apply(v); }).catch(() => {});
const listen = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useLook = () => useSyncExternalStore(listen, () => look, () => look);
export const chooseLook = (v: Look) => { apply(v); AsyncStorage.setItem(LOOK, v).catch(() => {}); };

export const useIsDark = () => {
  const device = useColorScheme();
  const page = useSyncExternalStore(watch, forced, forced);
  const own = useLook();
  return (own !== 'auto' ? own : page ?? device) === 'dark';
};
export const useTheme = (): Theme => (useIsDark() ? dark : light);

// Use useMoney() from currency.tsx in screens, so the chosen currency applies.
// Cents are noise on five-digit prices, and would not fit the tables on a phone.
export const plain = (v: number) => {
  const size = Math.abs(v);
  if (size > 0 && size < 1) return v.toLocaleString('en-US', { minimumSignificantDigits: 4, maximumSignificantDigits: 4 });
  const digits = size >= 10000 ? 0 : 2;
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`;
export const signed = (v: number, digits = 2) => `${v >= 0 ? '+' : '−'}${pct(Math.abs(v), digits)}`;
/** Text on a filled up or down colour. */
export const onTrend = (t: Theme) => t.bg === light.bg ? '#ffffff' : '#0f0f0f';
export const trendColor = (t: Theme, s: number) => (s > 0 ? t.up : s < 0 ? t.down : t.muted);
export const trendLabel = (s: number) => (s > 0 ? '▲ Uptrend' : s < 0 ? '▼ Downtrend' : '– No trend yet');
export const forecastLabel = (s: number) => (s > 0 ? '▲ Uptrend' : s < 0 ? '▼ Downtrend' : '– Sideways');
/** For narrow tables. */
export const shortLabel = (s: number) => (s > 0 ? '▲ Up' : s < 0 ? '▼ Down' : '– Flat');
export const stateLabel = (s: number) => (s > 0 ? '▲ Buy' : s < 0 ? '▼ Sell' : '– Neutral');
export const horizonLabel = (h: number) => (h === 1 ? '1 day' : `${h} days`);
