import { describe, expect, it } from 'vitest';
import { latestDivergence } from './divalarm';

// a fall to a low, a bounce, then a slower fall to a lower low: RSI makes a higher low
const closes: number[] = [];
let x = 120;
const go = (n: number, d: number) => { for (let i = 0; i < n; i++) closes.push((x += d + (i % 2 ? 0.05 : -0.05))); };
go(40, 0.2); go(25, -1.2); go(12, 0.9); go(30, -0.45); go(6, 0.8);
const bars = closes.map((c, i) => { const o = closes[i - 1] ?? c; return { time: i * 900, open: o, high: Math.max(o, c) + 0.2, low: Math.min(o, c) - 0.2, close: c, volume: 1000 }; });

describe('RSI divergence, latest', () => {
  it('finds the bullish divergence and says how long ago it was confirmed', () => {
    const d = latestDivergence(bars)!;
    expect(d).not.toBeNull();
    expect(d.bull).toBe(true);
    expect(d.priceTo).toBeLessThan(d.priceFrom);
    expect(d.rsiTo).toBeGreaterThan(d.rsiFrom);
    expect(d.ago).toBe(bars.length - 1 - (d.to + 3));
  });
});
