// Gate.io fallback for the standalone demo: used when Binance cannot be reached from this
// network. Gate's public REST answers browsers (CORS *), so the page polls it instead of
// streaming. Symbols are mapped to Binance's spelling (BTC_USDT -> BTCUSDT) so the rest of
// the app does not notice the swap. No liquidations and no positioning statistics here.

import type { Candle } from './metrics';

export const GATE_REST = 'https://api.gateio.ws/api/v4/futures/usdt';

/** Which exchange the page is reading; set by the feed, read by the chart history. */
export const source = { name: 'binance' as 'binance' | 'gate' };

export const toGate = (symbol: string) => symbol.replace(/USDT$/, '_USDT');
export const fromGate = (contract: string) => contract.replace('_USDT', 'USDT');

export interface GateTicker {
  contract: string;
  last: string;
  change_percentage: string;
  high_24h: string;
  low_24h: string;
  volume_24h_quote: string;
  mark_price: string;
  funding_rate: string;
  total_size: string;
  quanto_multiplier: string;
}

export async function gateJson<T>(path: string, timeoutMs = 12_000): Promise<T> {
  const response = await fetch(`${GATE_REST}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

const INTERVALS: Record<string, string> = { '1m': '1m', '3m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '1h', '4h': '4h', '8h': '8h', '1d': '1d', '1w': '7d' };

export async function gateCandles(symbol: string, interval: string, limit: number): Promise<Candle[]> {
  // Gate has no 2-hour candles: two 1-hour candles make one, aligned to even UTC hours
  if (interval === '2h') {
    const hours = await gateCandles(symbol, '1h', Math.min(limit * 2 + 2, 1999));
    const out: Candle[] = [];
    for (const c of hours) {
      const start = Math.floor(c.openTime / 7_200_000) * 7_200_000;
      const last = out[out.length - 1];
      if (last && last.openTime === start) {
        last.high = Math.max(last.high, c.high);
        last.low = Math.min(last.low, c.low);
        last.close = c.close;
        last.quoteVolume += c.quoteVolume;
      } else out.push({ ...c, openTime: start });
    }
    return out.slice(-limit);
  }
  const rows = await gateJson<Array<{ t: number; o: string; h: string; l: string; c: string; sum: string }>>(
    `/candlesticks?contract=${encodeURIComponent(toGate(symbol))}&interval=${INTERVALS[interval] ?? '1h'}&limit=${Math.min(limit, 1999)}`,
  );
  return rows.map((r) => ({ openTime: r.t * 1000, open: Number(r.o), high: Number(r.h), low: Number(r.l), close: Number(r.c), quoteVolume: Number(r.sum) }));
}

/** Long history (17.12, back-tests): pages of ≤1999 candles with from/to, oldest first. */
const SEC: Record<string, number> = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
export async function gateHistoryPage(symbol: string, interval: string, toSec: number, count: number): Promise<Candle[]> {
  const step = SEC[interval] ?? 3600, n = Math.min(count, 1999);
  const rows = await gateJson<Array<{ t: number; o: string; h: string; l: string; c: string; sum: string }>>(
    `/candlesticks?contract=${encodeURIComponent(toGate(symbol))}&interval=${INTERVALS[interval] ?? '1h'}&from=${toSec - step * (n - 1)}&to=${toSec}`,
  );
  return rows.map((r) => ({ openTime: r.t * 1000, open: Number(r.o), high: Number(r.h), low: Number(r.l), close: Number(r.c), quoteVolume: Number(r.sum) }));
}

export async function gateDepth(symbol: string, multiplier: number) {
  const book = await gateJson<{ bids: Array<{ p: string; s: number }>; asks: Array<{ p: string; s: number }> }>(
    `/order_book?contract=${encodeURIComponent(toGate(symbol))}&limit=300`,
  );
  const side = (levels: Array<{ p: string; s: number }>): Array<[number, number]> => levels.map((l) => [Number(l.p), Number(l.s) * multiplier]);
  return { bids: side(book.bids), asks: side(book.asks) };
}
