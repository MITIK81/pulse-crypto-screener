import { describe, expect, it } from 'vitest';
import { patterns, pivots } from './patterns';

const bar = (i: number, o: number, h: number, l: number, c: number, v = 1) => ({ time: i * 3600, open: o, high: h, low: l, close: c, volume: v });

describe('patterns', () => {
  it('quiet market: nothing', () => expect(patterns(Array.from({ length: 200 }, (_, i) => bar(i, 100, 100.5, 99.5, 100))).length).toBe(0));
  it('pivots alternate', () => {
    const bars = Array.from({ length: 120 }, (_, i) => { const c = 100 + 10 * Math.sin(i / 6); return bar(i, c, c + 1, c - 1, c); });
    const p = pivots(bars);
    expect(p.length).toBeGreaterThan(4);
    for (let k = 1; k < p.length; k++) expect(p[k].hi).not.toBe(p[k - 1].hi);
  });
  it('bullish engulfing on volume after a fall', () => {
    const bars = Array.from({ length: 80 }, (_, i) => { const c = 200 - i; return bar(i, c + 0.5, c + 1, c - 1, c); });
    bars.push(bar(80, 120.5, 121, 118, 119));            // red
    bars.push(bar(81, 118.5, 123, 118.2, 122.5, 5));     // green, engulfs, 5× volume
    const s = patterns(bars).find((g) => g.name === 'Yutan boğa');
    expect(s?.dir).toBe(1);
    expect(s!.stop).toBeLessThan(118);
    expect(s!.targets.length).toBe(3);
  });
});

const walk = (seed: number, n: number) => {
  let s = seed, p = 100;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  return Array.from({ length: n }, (_, i) => { const open = p, close = (p *= 1 + r() * 0.02); return { time: i * 3600, open, high: Math.max(open, close) * (1 + Math.abs(r()) * 0.006), low: Math.min(open, close) * (1 - Math.abs(r()) * 0.006), close, volume: 1 + Math.abs(r()) * 6 }; });
};

describe('patterns: no look-ahead', () => {
  it('every signal is already there when the data ends at its bar', () => {
    let n = 0;
    for (const seed of [11, 22, 33]) {
      const b = walk(seed, 500);
      for (const s of patterns(b, b.length).filter((x) => x.i >= 60)) { n++; expect(patterns(b.slice(0, s.i + 1), b.length).some((x) => x.i === s.i && x.name === s.name)).toBe(true); }
    }
    expect(n).toBeGreaterThan(20);
  });
});
