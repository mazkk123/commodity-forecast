import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text } from 'react-native';
import { isHostedPage } from './api';
import { useFavourites } from './favourites';
import { useTheme } from './theme';
import { Chips, Group, Sheet } from './ui';

type Want = 'stock' | 'mine' | 'all';
type Saved = { key: string; want: Want };
const KEY = 'alerts';
const GITHUB_APP = 'https://apps.apple.com/app/github/id1477376905';
const SECRET_PAGE = 'https://github.com/mazkk123/commodity-forecast/settings/secrets/actions/new';

const able = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const current = async () => (await navigator.serviceWorker.getRegistration('./'))?.pushManager.getSubscription() ?? null;

/** Ask the phone for an address to send alerts to, locked to a key made here. */
async function subscribe(): Promise<string> {
  await navigator.serviceWorker.register('./sw.js', { scope: './' });
  const reg = await navigator.serviceWorker.ready;
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await crypto.subtle.exportKey('raw', pair.publicKey) });
  return (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!;
}

export function Alerts() {
  const t = useTheme();
  const { ids } = useFavourites();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [want, setWant] = useState<Want>('stock');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState('');
  const possible = Platform.OS === 'web' && isHostedPage;
  useEffect(() => {
    if (!possible || !able()) return;
    (async () => {
      const s = await AsyncStorage.getItem(KEY);
      if (!s || !(await current())) return;
      const v = JSON.parse(s) as Saved;
      setSaved(v);
      setWant(v.want);
    })().catch(() => {});
  }, [possible]);
  if (!possible) return null;

  const keep = (v: Saved | null) => {
    setSaved(v);
    (v ? AsyncStorage.setItem(KEY, JSON.stringify(v)) : AsyncStorage.removeItem(KEY)).catch(() => {});
  };
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem('');
    try { await work(); } catch { setProblem('That did not work. Close the app, open it again and retry.'); }
    setBusy(false);
  };
  const turnOn = () => attempt(async () => {
    if ((await Notification.requestPermission()) !== 'granted') {
      setProblem('Notifications are blocked. On an iPhone, allow them in Settings > Notifications > Commodities.');
      return;
    }
    keep({ key: await subscribe(), want });
  });
  const copy = () => attempt(async () => {
    const sub = await current();
    if (!sub || !saved) { keep(null); return; }
    await navigator.clipboard.writeText(btoa(JSON.stringify({ sub, key: saved.key, want, ids: want === 'mine' ? ids : [] })));
    setCopied(true);
  });
  const turnOff = () => attempt(async () => { await (await current())?.unsubscribe(); keep(null); setCopied(false); });

  const body = { color: t.text, fontSize: 15, lineHeight: 21, marginBottom: 10 } as const;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18, marginBottom: 10 } as const;
  const button = (label: string, onPress: () => void, main = true) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button"
      style={{ minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: main ? t.text : t.line, backgroundColor: main ? t.text : t.card, alignItems: 'center', justifyContent: 'center', marginBottom: 10, opacity: busy ? 0.5 : 1 }}>
      <Text style={{ color: main ? t.bg : t.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Trend alerts"
        style={{ width: 48, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: saved ? t.series : t.line, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18 }}>🔔</Text>
      </Pressable>
      <Sheet title="Trend alerts" open={open} onClose={() => setOpen(false)}>
        <Text style={body}>Get a notification when a stock’s One-Way trend turns up or down. It is checked once a day, after the nightly update.</Text>
        <Text style={body}>1. Install the free GitHub app.{'\n'}2. Sign in with the account that owns this page.{'\n'}3. Allow notifications when it asks.</Text>
        {button('Get the GitHub app', () => { Linking.openURL(GITHUB_APP); })}
        <Text style={small}>That is all: each alert comes as a mention on GitHub.</Text>
        <Pressable onPress={() => setMore(!more)} accessibilityRole="button" accessibilityState={{ expanded: more }} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: t.series, fontSize: 15 }}>{more ? 'Hide the other way' : 'Other way: from this app, with a code'}</Text>
        </Pressable>
        {more && (!able() ? (
          <Text style={body}>On an iPhone or iPad this only works from the Home Screen: in Safari tap Share, then Add to Home Screen. Open the app from its new icon and tap 🔔 again. It needs iOS 16.4 or newer.</Text>
        ) : (
          <>
            <Group title="Alert me about">
              <Chips value={want} onChange={(v) => { setWant(v); setCopied(false); if (saved) keep({ ...saved, want: v }); }}
                options={[{ id: 'stock', label: 'All stocks' }, { id: 'mine', label: '★ My list' }, { id: 'all', label: 'Everything' }]} />
            </Group>
            {want === 'mine' && <Text style={small}>{ids.length ? `${ids.length} on your list now. If you change the list later, copy and save a new code.` : 'Your list is empty. Open a market and tap ☆ Add first.'}</Text>}
            {!saved ? button('1. Allow notifications', turnOn) : (
              <>
                <Text style={body}>✓ Allowed on this device. Now give the nightly update its code, once:</Text>
                {(want !== 'mine' || ids.length > 0) && button(copied ? '✓ Code copied' : '2. Copy the code', copy)}
                {copied && button('3. Open GitHub to save it', () => { Linking.openURL(SECRET_PAGE); })}
                <Text style={small}>On GitHub, type NOTIFY as the name, paste the code as the secret, and tap Add secret. If NOTIFY is already there, edit it instead. For a second device use NOTIFY_2. Keep the code private: anyone who has it could send alerts to this device.</Text>
                {button('Turn alerts off', turnOff, false)}
              </>
            )}
          </>
        ))}
        {!!problem && <Text accessibilityRole="alert" style={[body, { color: t.down }]}>{problem}</Text>}
        <Text style={small}>A trend shows where the price has been going. It does not predict what comes next.</Text>
      </Sheet>
    </>
  );
}
