import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Set EXPO_PUBLIC_API_URL for a deployed server. In development the backend is
// assumed to run on the same computer that serves this app to the phone.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
// The home-screen version is served by the backend itself, so it uses that address.
const served = Platform.OS === 'web' && !__DEV__;
export const API = process.env.EXPO_PUBLIC_API_URL ?? (served ? '' : `http://${devHost}:8000`);

export type Head = {
  id: string; name: string; unit: string; note: string; kind: 'commodity' | 'crypto' | 'stock'; group: string; symbol: string; monthly_roll: boolean;
  refreshing: boolean; error: string | null;
};
/** How far ahead to look: 30 days or 2 months. */
export type Span = 'month' | 'two';
export type Strategy = 'oneway' | 'mandelbrot' | 'julia';
type Said3 = { state: number; move: number; right: number | null };
export type Item = Head & {
  summary: { updated: string; origin: string; price: number; change: number; state: number;
    range_20d: number; chance_up: number; recent?: number[];
    spans?: Partial<Record<Span, { range: number } & Record<Strategy, Said3> & { every?: Record<Exclude<Every, 'day'>, Record<Strategy, Said3>> }>>; since: string | null; young: boolean;
  } | null;
};
export type Forecast = { h: number; price: number; median: number; low: number; high: number; trust: number; chance_up: number; within?: Record<string, number> };
export type Call = { id: string; name: string; h: number; side: 'buy' | 'sell'; chance: number };
export type Calls = { threshold: number; calls: Call[]; closest: Call[]; past_claims: number; past_right: number };
export type Score = { rmse_vs_random_walk: number; direction_hit_rate: number | null; dm_p: number };
export type Backtest = {
  h: number; n: number; since?: string; hybrid: Score; formula_only: Score; chaos_only: Score;
  band_coverage: number; beats_random_walk: boolean;
  recent: { made: string; due: string; start: number; forecast: number; low: number; high: number; actual: number; in_range: boolean }[];
};
export type Index = { id: string; name: string; origin: string; price: number; change: number };
export type Rates = { date: string | null; rates: Record<string, number>; names: Record<string, string> };
export type Point = { date: string; close: number };
/** `votes`: one sign for each test day, as in `real` on the span. */
type Said = { votes: string; state: number; move: number; right: number | null; luck?: number | null; miss: number; runs: number[];
  recent: { date: string; forecast: number; actual: number; right: boolean | null }[] };
type Curve = Said & { before: number[]; path: number[]; stops: Stops };
export type Stops = {
  side: number; entry: number; fixed: number | null; predicted: { day: number; price: number }[];
  past: { n: number; fixed?: StopResult; predicted?: StopResult; none?: StopResult };
};
/** Every strategy over one span. `before` is what each said one span ago; `real` is which way the price really went. */
export type SpanReport = {
  h: number; end: string; since: string; n: number; low: number; high: number; held: number | null; no_change: number; hold: number;
  real: string;
} & Strategies;
type Strategies = { oneway: Said & { before: number }; mandelbrot: Curve; julia: Curve };
/** Coins only: what the US dollar's last three months say about the next nine weeks. */
export type DollarCall = {
  state: number; change: number; origin: string; end: string;
  past: { n: number; since: string; right: number; always_up: number; luck: number | null } | null;
  live: { since: string | null; made: number; n: number; right: number | null; first_due: string | null };
};
export type Pair = [number, number];
/** How often a strategy is retrained. */
export type Every = 'day' | 'week' | 'month' | 'quarter';
/** `next` is the first day of the next period; null when retrained daily. */
type Formulas = { trained: string; next: string | null; mandelbrot: { c: Pair; fit: number[] }; julia: { c: Pair; start: Pair; fit: number[] } };
/** The top level is daily retraining, `every` what the other choices change. */
export type Outlook = { days: Point[]; spans: Record<Span, SpanReport>;
  every: Record<Exclude<Every, 'day'>, Formulas & { spans: Record<Span, Strategies> }> } & Formulas;
export type Live = { checked: number; prices: Record<string, { price: number; time: number }> };
export type StopResult = { won: number; average: number; worst: number };
export type Report = {
  updated: string; origin: string; price: number; change: number; days: number;
  added: number; revised: number; young?: boolean;
  live: { price: number; time: number } | null;
  /** A year of closes, and five years of weekly ones. */
  history: Point[]; weekly: Point[];
  figures: { week: number | null; month: number | null; year: number | null; five: number | null; low: number; high: number; whole_year: boolean; typical: number };
  forecasts: Forecast[]; backtest: Backtest[];
  signal: {
    state: number; level: number | null; prelim?: number; since?: string | null;
    events: { date: string; event: string; state: number; setup: string }[];
  };
  plan?: {
    side: number; date: string; entry: number; open: boolean; first_stop: number; target: number; stop: number | null;
    closed: { date: string; price: number; result: number } | null;
    past: { n: number; won: number; average: number; worst: number; average_no_stop: number; worst_no_stop: number } | null;
  } | null;
  factors: { name: string; date: string; change_1d: number; change_20d: number }[];
  chaos: { lyapunov: number; p_value: number; nonlinear_structure: boolean; horizon_days: number | null } | null;
  outlook?: Outlook | null;
  dollar?: DollarCall | null;
  /** Shares only: company results days, seen from the last price. `next` is a guess. */
  results?: { last: string; next: string | null; n: number; usual: number | null; biggest: number | null } | null;
  track_record: { h: number; n: number; in_band: number; mae: number; random_walk_mae: number }[];
};
export type Detail = Head & { report: Report | null };

/** The hosted page carries its data inside it and has no server to talk to. */
type Published = Record<string, unknown> & { '/meta'?: { build: string; made: string } };
let embedded = (globalThis as { __FORECASTS__?: Published }).__FORECASTS__;
export const isHostedPage = embedded !== undefined;

const getJson = async (url: string) => {
  // Asks the server each time, but a file that has not changed is not downloaded again
  const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Server answered ${r.status}`);
  return r.json();
};

/** Swap in newly published forecasts without reloading. True if the app itself has changed too. */
export async function takeNewForecasts(): Promise<boolean> {
  if (!embedded) return false;
  const next = (await getJson('./forecasts.json')) as Published;
  if (next['/meta']?.build !== embedded['/meta']?.build) return true;
  embedded = next;
  return false;
}

// Kraken's public prices, by the names it answers with. No account or key is involved.
const KRAKEN: Record<string, string> = { XXBTZUSD: 'bitcoin', XETHZUSD: 'ethereum', BNBUSD: 'bnb', SOLUSD: 'solana', XXRPZUSD: 'xrp',
  ADAUSD: 'cardano', XDGUSD: 'dogecoin', PUMPUSD: 'pump', XLTCZUSD: 'litecoin' };
async function coins(): Promise<Live['prices']> {
  const { result } = (await getJson(`https://api.kraken.com/0/public/Ticker?pair=${Object.keys(KRAKEN).join(',')}`)) as { result: Record<string, { c: string[] }> };
  const time = Math.floor(Date.now() / 1000);
  return Object.fromEntries(Object.entries(result).filter(([k, v]) => KRAKEN[k] && Number(v.c[0]) > 0).map(([k, v]) => [KRAKEN[k], { price: Number(v.c[0]), time }]));
}

/** Latest prices between the daily forecasts. The hosted page asks Kraken for coins; the
    file kept by the live.yml job covers metals and stocks, and coins if Kraken does not answer. */
export async function loadLive(): Promise<Live> {
  if (!embedded) return getJson(`${API}/live`);
  const [file, fresh] = await Promise.allSettled([getJson(process.env.EXPO_PUBLIC_LIVE_URL ?? './live.json') as Promise<Live>, coins()]);
  if (file.status === 'rejected' && fresh.status === 'rejected') throw file.reason;
  return { checked: Math.floor(Date.now() / 1000), prices: { ...(file.status === 'fulfilled' ? file.value.prices : {}), ...(fresh.status === 'fulfilled' ? fresh.value : {}) } };
}

/** Fetch JSON; if the server is unreachable, fall back to the last copy. */
export async function load<T>(path: string): Promise<{ data: T; stale: boolean }> {
  if (embedded) {
    // The page holds the list; each market is its own file, fetched once per update
    const from = embedded;
    if (!(path in from)) from[path] = await getJson(`./markets/${path.split('/').pop()}.json`);
    return { data: from[path] as T, stale: false };
  }
  try {
    const r = await fetch(API + path, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`Server answered ${r.status}`);
    const data = (await r.json()) as T;
    await AsyncStorage.setItem(path, JSON.stringify(data)).catch(() => {});
    return { data, stale: false };
  } catch (e) {
    const saved = await AsyncStorage.getItem(path).catch(() => null);
    if (saved) return { data: JSON.parse(saved), stale: true };
    throw e;
  }
}

export async function requestRefresh(id: string): Promise<{ started: boolean; reason?: string }> {
  const r = await fetch(`${API}/commodities/${id}/refresh`, { method: 'POST' });
  if (!r.ok) throw new Error(`Server answered ${r.status}`);
  return r.json();
}
