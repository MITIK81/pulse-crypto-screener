import { describe, expect, it } from 'vitest';
import { biggest, liqMap } from './liqmap';

const bars = (n: number) => Array.from({ length: n }, (_, i) => {
  const c = 100 + Math.sin(i / 7) * 2;
  return { time: i, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 1000 };
});

describe('liqMap', () => {
  it('needs data', () => expect(liqMap(bars(10))).toBeNull());
  it('long clusters below price, short above', () => {
    const m = liqMap(bars(200))!;
    const last = m.bars.at(-1)!.close;
    expect(biggest(m, 'long')!.price).toBeLessThan(last);
    expect(biggest(m, 'short')!.price).toBeGreaterThan(last);
  });
  it('a level price traded through is gone', () => {
    const b = bars(100);
    b.push({ time: 100, open: 100, high: 100, low: 80, close: 100, volume: 1 }); // wick to 80 wipes 10x-100x longs
    const m = liqMap(b)!;
    const last = m.bars.at(-1)!.close;
    const below = [...m.longs].reduce((s, v, k) => s + (m.lo + ((k + 0.5) / 90) * (m.hi - m.lo) < last * 0.98 ? v : 0), 0);
    expect(below).toBeLessThan(1000);
  });
});

describe('liqMap models', () => {
  it('all three give a map', () => {
    for (const m of [1, 2, 3] as const) expect(liqMap(bars(200), 120, m)).not.toBeNull();
  });
});

import { liqComment } from './liqmap';
describe('liqComment', () => {
  it('writes up / down targets and a BTC line', () => {
    const txt = liqComment(liqMap(bars(200))!, -1, 'ETH', false);
    expect(txt).toContain('Olası yukarı hedef');
    expect(txt).toContain('Olası aşağı hedef');
    expect(txt).toContain('BTC');
  });
});

describe('liqComment flow', () => {
  it('mentions buyers, funding and OI', () => {
    const txt = liqComment(liqMap(bars(200))!, 1, 'SOL', false, { buy: 0.62, funding: -0.05, oi15: 2.1 });
    expect(txt).toContain('alıcılar baskın');
    expect(txt).toContain('shortlar kalabalık');
    expect(txt).toContain('açık pozisyon');
  });
});

import { correlation } from './liqmap';
describe('correlation', () => {
  it('a coin moving with BTC is ~1, the mirror ~-1', () => {
    const b = bars(150);
    const same = b.map((x) => ({ ...x, close: x.close * 2 }));
    const mirror = b.map((x) => ({ ...x, close: 300 - x.close }));
    expect(correlation(same, b)!).toBeGreaterThan(0.99);
    expect(correlation(mirror, b)!).toBeLessThan(-0.9);
  });
  it('dominance and correlation lines in the comment', () => {
    const txt = liqComment(liqMap(bars(200))!, -1, 'ETH', false, { buy: null, funding: null, oi15: null, corr: 0.85, dom: { btc: 58.2, trend: 1 } });
    expect(txt).toContain('korelasyon');
    expect(txt).toContain('dominansı');
  });
});
