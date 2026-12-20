import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { trendKirilim } from './kirilim';

/** a fall, a long climb, then a turn down */
const path = (down: number): Bar[] => {
  let c = 100;
  return Array.from({ length: 130 + down }, (_, i) => {
    const o = c;
    c += (i < 60 ? -0.6 : i < 130 ? 0.8 : -1.2) + Math.sin(i / 2) * 0.5;
    return { time: i * 3600, open: o, high: Math.max(o, c) + 0.1, low: Math.min(o, c) - 0.1, close: c, volume: 1000 };
  });
};

describe('break of the Trend Gücü line', () => {
  it('marks the first close under the line of an uptrend', () => {
    const all = path(15), b = trendKirilim(all).breaks.at(-1)!;
    expect(b.dir).toBe(1);
    expect(b.i).toBeGreaterThanOrEqual(130);
    expect(all[b.i].close).toBeLessThan(b.level);
  });
  it('never moves a mark once later candles come', () => {
    const all = path(25);
    for (const b of trendKirilim(all).breaks) expect(trendKirilim(all.slice(0, b.i + 1)).breaks.at(-1)).toEqual(b);
  });
});
