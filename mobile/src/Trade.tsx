import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import type { Report } from './api';
import { useMoney } from './currency';
import { pct, signed, useTheme } from './theme';
import { Card, Sheet } from './ui';
import { NAMES, useFormula } from './formula';
import { strongest, verdict } from './verdict';

const COIN = 'You buy or sell the coin itself, so you can only sell what you own there.';
const CFD = 'Usually traded as a CFD: you do not own the metal or oil, borrowed money can be involved, and losses can be fast.';
const SHARE = 'Buying without borrowed money usually gets you the share itself. Selling a share you do not own is a CFD: borrowed money is involved, and losses can be fast.';
type Venue = { app: string; url: string; note: string };
const coinbase = (slug: string): Venue => ({ app: 'Coinbase', url: `https://www.coinbase.com/price/${slug}`, note: COIN });
const kraken = (slug: string): Venue => ({ app: 'Kraken', url: `https://www.kraken.com/prices/${slug}`, note: COIN });
const etoro = (slug: string): Venue => ({ app: 'eToro', url: `https://www.etoro.com/markets/${slug}`, note: CFD });
const share = (ticker: string): Venue => ({ ...etoro(ticker), note: SHARE });

// Each page was checked to exist for that market. Do not guess new ones: some sites list look-alike coins.
const VENUES: Record<string, Venue[]> = {
  'iron-ore': [{ app: 'TradingView', url: 'https://www.tradingview.com/symbols/COMEX-TIO1!/',
    note: 'The everyday investment apps here do not list iron ore. This opens the futures contract, which you can only trade through a futures broker.' }],
  copper: [etoro('copper.fut')], gold: [etoro('gold')], silver: [etoro('silver')], brent: [etoro('eurooil')], wti: [etoro('oil')],
  bitcoin: [coinbase('bitcoin'), kraken('bitcoin')], ethereum: [coinbase('ethereum'), kraken('ethereum')],
  bnb: [coinbase('bnb'), kraken('bnb')], solana: [coinbase('solana'), kraken('solana')], xrp: [coinbase('xrp'), kraken('xrp')],
  cardano: [coinbase('cardano'), kraken('cardano')], dogecoin: [coinbase('dogecoin'), kraken('dogecoin')],
  pump: [coinbase('pump-fun-solana'), kraken('pump')], litecoin: [coinbase('litecoin')],
  microsoft: [share('msft')], amazon: [share('amzn')], apple: [share('aapl')], nvidia: [share('nvda')], oracle: [share('orcl')],
  meta: [share('meta')], moderna: [share('mrna')], jpmorgan: [share('jpm')], arm: [share('arm')],
  google: [share('googl')], nintendo: [share('ntdoy')], 'take-two': [share('ttwo')], roblox: [share('rblx')], netease: [share('ntes')],
  netflix: [share('nflx')], adobe: [share('adbe')], palantir: [share('pltr')], salesforce: [share('crm')], amd: [share('amd')], intel: [share('intc')],
  broadcom: [share('avgo')], tsmc: [share('tsm')], 'bank-of-america': [share('bac')], 'goldman-sachs': [share('gs')], berkshire: [share('brk.b')],
  visa: [share('v')], mastercard: [share('ma')], 'eli-lilly': [share('lly')], 'johnson-johnson': [share('jnj')], pfizer: [share('pfe')], unitedhealth: [share('unh')],
  costco: [share('cost')], walmart: [share('wmt')], 'coca-cola': [share('ko')], mcdonalds: [share('mcd')], nike: [share('nke')], disney: [share('dis')],
  tesla: [share('tsla')], boeing: [share('ba')], exxon: [share('xom')], chevron: [share('cvx')],
  tencent: [{ ...share('0700.hk'), note: `This opens Tencent’s Hong Kong share, priced in Hong Kong dollars. The prices and stop-losses in this app are for its US dollar share, so do not copy them across. ${SHARE}` }],
};

/** Hands over to the user's own investment app. No account details or orders pass through here. */
export function Trade({ id, name, r }: { id: string; name: string; r: Report }) {
  const t = useTheme();
  const { money } = useMoney();
  const [side, setSide] = useState<'Buy' | 'Sell'>('Buy');
  const [open, setOpen] = useState(false);
  const venues = VENUES[id];
  if (!venues) return null;
  const body = { color: t.text, fontSize: 14, lineHeight: 20, marginBottom: 8 } as const;
  const small = { color: t.muted, fontSize: 13, lineHeight: 18 } as const;
  const up = strongest(r.forecasts).chance_up;
  const p = r.plan;
  const { picked, span } = useFormula();
  const matches = side === 'Buy' ? 1 : -1;
  // Selling a coin you own ends the trade, so there is nothing left to protect.
  const closing = side === 'Sell' && venues.every((v) => v.note === COIN);
  const stop = p && p.stop !== null && p.side === matches ? p.stop : null;
  const away = (v: number) => `${money(v)} (${signed(v / r.price - 1)})`;
  return (
    <Card title="Buy or sell">
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['Buy', 'Sell'] as const).map((s) => (
          <Pressable key={s} onPress={() => { setSide(s); setOpen(true); }} accessibilityRole="button" accessibilityLabel={`${s} ${name}`}
            style={{ flex: 1, minHeight: 48, borderRadius: 10, borderWidth: 2, borderColor: s === 'Buy' ? t.up : t.down, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: s === 'Buy' ? t.up : t.down, fontSize: 17, fontWeight: '700' }}>{s}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={[small, { marginTop: 8 }]}>Opens {venues.map((v) => v.app).join(' or ')}. You sign in and confirm the order there.</Text>
      <Sheet title={`${side} ${name}`} open={open} onClose={() => setOpen(false)}>
        <Text style={body}>
          {r.young ? 'This app has no forecast of up or down here. This market is too new.'
            : verdict(up) === side ? `This app sees a possible ${side.toLowerCase()}: ${pct(up, 0)} chance of rising.`
              : `This app does not suggest this now: ${pct(up, 0)} chance of rising.`}
        </Text>
        {!closing && picked.map((k) => {
          const own = k === 'oneway' ? null : r.outlook?.spans[span][k].stops;
          const at = k === 'oneway' ? stop !== null && away(stop)
            : own && own.side === matches && own.fixed !== null && `fixed ${away(own.fixed)}, or predicted ${away(own.predicted[0].price)}`;
          return <Text key={k} style={body}>{at ? `${NAMES[k]} stop-loss to consider: ${at}.` : `${NAMES[k]} gives no stop-loss for a ${side.toLowerCase()} right now.`}</Text>;
        })}
        {!closing && <Text style={[small, { marginBottom: 8 }]}>Measured from the last close. Prices there can differ slightly.</Text>}
        {venues.map((v) => (
          <View key={v.app} style={{ borderTopWidth: 1, borderTopColor: t.line, paddingVertical: 12 }}>
            <Pressable onPress={() => { Linking.openURL(v.url); }} accessibilityRole="link"
              style={{ minHeight: 48, borderRadius: 10, backgroundColor: t.series, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
              <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '600' }}>Open {v.app} ↗</Text>
            </Pressable>
            <Text style={small}>{v.note}</Text>
          </View>
        ))}
        <Text style={small}>This app never sees your account and cannot place orders. Some markets are not offered in every country.</Text>
      </Sheet>
    </Card>
  );
}
