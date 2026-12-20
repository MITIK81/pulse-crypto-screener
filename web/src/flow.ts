// Alıcı / satıcı baskısı (16.12, user's request): the per-coin counterpart of the market breadth bar.
// Binance klines carry the taker-buy quote volume (field 10): what share of the volume came from
// buyers hitting the ask. Gate.io candles do not have it, so in Gate mode there is no data.

import { BINANCE_REST } from './lite/feed';

export interface Pressure { candle: number | null; hour: number | null }

/** share of taker buys in [0,1]; null when there was no volume */
export function buyShare(quoteVol: number, takerBuyQuote: number): number | null {
  return quoteVol > 0 ? Math.min(1, Math.max(0, takerBuyQuote / quoteVol)) : null;
}

type Kline = [number, string, string, string, string, string, number, string, number, string, string, string];
const cache = new Map<string, { at: number; v: number | null }>();

async function share(symbol: string, interval: string, limit: number, ttl: number): Promise<number | null> {
  const key = `${symbol}|${interval}|${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.v;
  const gate = await import('./lite/gate');
  if (gate.source.name === 'gate') return null;
  const r = await fetch(`${BINANCE_REST}/fapi/v1/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const ks = (await r.json()) as Kline[];
  const q = ks.reduce((a, k) => a + Number(k[7]), 0);
  const b = ks.reduce((a, k) => a + Number(k[10]), 0);
  const v = buyShare(q, b);
  cache.set(key, { at: Date.now(), v });
  return v;
}

/** the last candle of the chart's interval and the last hour (12 × 5m) */
export async function pressure(symbol: string, interval: string): Promise<Pressure> {
  const [candle, hour] = await Promise.all([
    share(symbol, interval, 1, 4_000).catch(() => null),
    share(symbol, '5m', 12, 60_000).catch(() => null),
  ]);
  return { candle, hour };
}

/** a small green/red bar like the breadth bar, with the buyer share in percent */
export function pressureBar(v: number | null, label = ''): string {
  if (v === null) return `<span class="pf-bar none" title="Alıcı/satıcı verisi yalnızca Binance'ten gelir; şu an yok">${label}veri yok</span>`;
  const p = Math.round(v * 100);
  const cls = p >= 55 ? 'up' : p <= 45 ? 'down' : '';
  return `<span class="pf-bar" title="Hacmin %${p}'i alıcılardan (piyasa fiyatından alanlar), %${100 - p}'i satıcılardan">${label}<i><b style="width:${p}%"></b></i><em class="${cls}">%${p} alıcı</em></span>`;
}
