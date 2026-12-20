import { describe, expect, it } from 'vitest';
import { rsiTrend, lineValues } from './rsitrend';

// a deterministic random walk with waves: realistic enough to have RSI peaks and troughs
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
let x = 100;
const closes = Array.from({ length: 800 }, (_, i) => (x += rnd() * 1.2 + Math.sin(i / 25) * 0.35));
const bars = closes.map((c, i, a) => ({ open: a[i - 1] ?? c, high: Math.max(c, a[i - 1] ?? c) + 0.3, low: Math.min(c, a[i - 1] ?? c) - 0.3, close: c }));

describe('RSI trend', () => {
  it('finds a break of the descending RSI line with a full plan', () => {
    const t = rsiTrend(bars);
    expect(t.signals.some((s) => s.dir === 1)).toBe(true);
    expect(t.signals.some((s) => s.dir === -1)).toBe(true);
    for (const s of t.signals) {
      expect((s.entry - s.stop) * s.dir).toBeGreaterThan(0);
      expect((s.targets[2] - s.entry) * s.dir).toBeCloseTo(3 * Math.abs(s.entry - s.stop));
      // only breaks on the right side of 50
      expect(s.dir === 1 ? t.rsi[s.i]! >= 45 : t.rsi[s.i]! <= 55).toBe(true);
    }
  });
  it('Dow labels: each pivot against the previous one of its kind', () => {
    const t = rsiTrend(bars);
    expect(t.pivots.length).toBeGreaterThan(4);
    for (const v of t.pivots) {
      const prev = [...t.pivots].filter((x) => x.kind === v.kind && x.i < v.i).at(-1);
      if (prev) expect(v.higher).toBe(t.rsi[v.i]! > t.rsi[prev.i]!);
    }
    expect([1, -1, 0]).toContain(t.dow);
  });
  it('Dow trades: entry, stop, 3 targets, closed when the next one opens', () => {
    const t = rsiTrend(bars);
    expect(t.dowSignals.length).toBeGreaterThan(1);
    t.dowSignals.forEach((s, n) => {
      expect((s.entry - s.stop) * s.dir).toBeGreaterThan(0);
      expect((s.targets[0] - s.entry) * s.dir).toBeCloseTo(Math.abs(s.entry - s.stop));
      const next = t.dowSignals[n + 1];
      if (next) { expect(s.exitAt).not.toBeNull(); expect(s.exitAt!).toBeLessThanOrEqual(next.i); }
    });
  });
  it('line values start at the first pivot', () => {
    const v = lineValues({ i1: 2, v1: 60, i2: 6, v2: 52, slope: -2 }, 8);
    expect(v[1]).toBeNull();
    expect(v[7]).toBe(50);
  });
});
