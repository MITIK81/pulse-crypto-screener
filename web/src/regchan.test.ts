import { describe, expect, it } from 'vitest';
import { channel, fit } from './regchan';

const bars = (f: (i: number) => number, n = 600) => Array.from({ length: n }, (_, i) => { const c = f(i); return { time: i, open: c, high: c + 1, low: c - 1, close: c, volume: 1 }; });

describe('regchan', () => {
  it('fits a line exactly', () => { const r = fit([1, 2, 3, 4, 5], 5); expect(r.slope).toBeCloseTo(1); expect(r.mid).toBeCloseTo(5); expect(r.sd).toBeCloseTo(0); });
  it('rising market is up', () => expect(channel(bars((i) => 100 + i * 0.5 + Math.sin(i) * 2), 300, 500)?.dir).toBe(1));
  it('falling market is down', () => expect(channel(bars((i) => 500 - i * 0.5 + Math.sin(i) * 2), 50, 150)?.dir).toBe(-1));
  it('sideways noise is flat', () => { let x = 7; const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647); expect(channel(bars(() => 100 + (rnd() - 0.5) * 6), 300, 500)?.dir).toBe(0); });
});
