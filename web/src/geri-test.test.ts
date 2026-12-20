import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { geriOlay, geriTest } from './geri-test';

/** a fall, a strong climb, a pullback of `back` candles and a new climb */
const path = (back: number, again: number, step = -0.9): Bar[] => {
  let c = 100;
  return Array.from({ length: 90 + back + again }, (_, i) => {
    const o = c;
    c += i < 60 ? -0.5 : i < 90 ? 0.8 : i < 90 + back ? step : 0.9;
    return { time: i * 3600, open: o, high: Math.max(o, c) + 0.1, low: Math.min(o, c) - 0.1, close: c, volume: 1000 };
  });
};

describe('first pullback of a new trend', () => {
  it('waits, then reports the retest, then its completion', () => {
    expect(geriTest(path(3, 0)).at(-1)?.stage).toBe('bekleniyor');
    expect(geriTest(path(12, 0)).at(-1)?.stage).toBe('yapılıyor');
    const q = geriTest(path(12, 6)).at(-1)!;
    expect([q.dir, q.stage]).toEqual([1, 'tamam']);
    expect(q.done!).toBeGreaterThan(q.touch!);
  });
  it('is cancelled when nearly the whole leg is given back', () => expect(geriTest(path(1, 0, -20.5)).some((q) => q.stage === 'bozuldu')).toBe(true));
  it('rings on the candle itself and only there', () => {
    const all = path(12, 6), q = geriTest(all).at(-1)!;
    expect(geriOlay(all.slice(0, q.touch! + 1))?.stage).toBe('yapılıyor');
    expect(geriOlay(all.slice(0, q.done! + 1))?.stage).toBe('tamam');
    expect(geriOlay(all)).toBeNull();
  });
});
