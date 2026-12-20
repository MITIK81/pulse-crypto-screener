import { describe, expect, it } from 'vitest';
import { checkBtc } from './btc-signal';

const flat = (n: number) => Array.from({ length: n }, (_, i) => ({ time: i, open: 100, high: 100.5, low: 99.5, close: 100, volume: 1 }));

describe('checkBtc', () => {
  it('too few candles → null', () => expect(checkBtc('1h', flat(20), 1, 0)).toBeNull());
  it('flat market has no trigger', () => expect(checkBtc('1h', flat(300), 1, 0)).toBeNull());
});

import { waveOf } from './btc-signal';
describe('waveOf', () => {
  it('flat market has no count', () => expect(waveOf(flat(300))).toBe(''));
});

import { liquidityRead } from './btc-signal';
describe('liquidityRead', () => {
  it('detects a sweep of the prior low that closes back above', () => {
    const b = flat(40);
    b[37] = { ...b[37], low: 98 };
    b[39] = { ...b[39], close: 100.2 };
    expect(liquidityRead(b, 1).sweep).toBe(true);
    expect(liquidityRead(flat(40), 1).sweep).toBe(false);
  });
});

import { autoFill, coinList } from './btc-signal';
describe('autoFill', () => {
  it('keeps BTC/ETH/SOL and adds top-volume coins, skipping stablecoins', () => {
    const mem = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const rows = [
      { symbol: 'USDCUSDT', vol24h: 9e9, price: 1 }, { symbol: 'XRPUSDT', vol24h: 5e9, price: 2 },
      { symbol: 'BTCUSDT', vol24h: 8e9, price: 1 }, { symbol: 'DOGEUSDT', vol24h: 3e9, price: 0.2 },
    ];
    expect(autoFill(rows)).toBe(true);
    expect(coinList().map((c) => c.name)).toEqual(['BTC', 'ETH', 'SOL', 'XRP', 'DOGE']);
  });
});
