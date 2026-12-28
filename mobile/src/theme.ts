import { useSyncExternalStore } from 'react';
import { Platform, useColorScheme } from 'react-native';

const light = { bg: '#f5f5f5', card: '#ffffff', text: '#191919', muted: '#666666', line: '#e3e3e3', series: '#257de0' };
const dark = { bg: '#0f0f0f', card: '#191919', text: '#efefef', muted: '#9c9c9c', line: '#333333', series: '#338ced' };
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
export const useTheme = (): Theme => {
  const device = useColorScheme();
  return (useSyncExternalStore(watch, forced, forced) ?? device) === 'dark' ? dark : light;
};

// Cents are noise on five-digit prices, and would not fit the tables on a phone.
export const money = (v: number) => {
  const size = Math.abs(v);
  const digits = size >= 10000 ? 0 : size >= 1 || size === 0 ? 2 : 4;
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`;
export const signed = (v: number) => `${v >= 0 ? '+' : '−'}${pct(Math.abs(v), 2)}`;
export const trendLabel = (s: number) => (s > 0 ? '▲ Uptrend' : s < 0 ? '▼ Downtrend' : '– No trend yet');
export const stateLabel = (s: number) => (s > 0 ? '▲ Buy' : s < 0 ? '▼ Sell' : '– Neutral');
export const horizonLabel = (h: number) => (h === 1 ? '1 day' : `${h} days`);
