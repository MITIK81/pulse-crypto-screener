import { describe, expect, it } from 'vitest';
import { qzToolkit } from './qztoolkit';

const mk = (f: (i: number) => number) => Array.from({ length: 900 }, (_, i) => { const c = f(i); return { time: i * 3600, open: c, high: c * 1.004, low: c * 0.996, close: c, volume: 100 + (i % 7) }; });

describe('qzToolkit', () => {
  it('trades both ways on a swinging market, with stops on the right side and finite R', () => {
    const z = qzToolkit(mk((i) => 100 + 20 * Math.sin(i / 40) + (i % 5) * 0.1));
    expect(z.trades.length).toBeGreaterThan(2);
    expect(new Set(z.trades.map((t) => t.dir)).size).toBe(2);
    for (const t of z.trades) {
      expect((t.entry - t.stop) * t.dir).toBeGreaterThan(0);
      expect(t.grade).toBeGreaterThanOrEqual(1);
      expect(t.grade).toBeLessThanOrEqual(4);
      if (t.r !== null) expect(Number.isFinite(t.r)).toBe(true);
    }
  });
  it('trail and zones line up with price', () => {
    const z = qzToolkit(mk((i) => 100 + i * 0.05));
    const last = 899;
    expect(z.trailDir[last]).toBe(1);
    expect(z.trailStop[last]!).toBeLessThan(100 + last * 0.05);
    expect(z.zone.upOut[last]!).toBeGreaterThan(z.zone.upIn[last]!);
    expect(z.zone.dnOut[last]!).toBeLessThan(z.zone.dnIn[last]!);
  });
});
