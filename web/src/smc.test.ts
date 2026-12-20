import { describe, expect, it } from 'vitest';
import { smc, smcTrades } from './smc';
const f = (i: number) => 100 + 12 * Math.sin(i / 23) + 5 * Math.sin(i / 6.7) + 2 * Math.sin(i / 2.3) + i * 0.01;
const bars = Array.from({ length: 900 }, (_, i) => { const o = f(i - 1), c = f(i); return { time: i * 3600, open: o, high: Math.max(o, c) + 0.3, low: Math.min(o, c) - 0.3, close: c, volume: 1 }; });
describe('smc', () => {
  it('finds structure, order blocks and gaps', () => {
    const s = smc(bars);
    expect(s.events.some((e) => !e.internal)).toBe(true);
    expect(s.events.some((e) => e.internal)).toBe(true);
    expect(s.obs.length).toBeGreaterThan(0);
    expect(s.fvgs.length).toBeGreaterThan(0);
  });
  it('has no lookahead: cutting the future keeps earlier events and trades', () => {
    const full = smc(bars), cut = smc(bars.slice(0, 600));
    for (const e of cut.events) expect(full.events.some((x) => x.i === e.i && x.dir === e.dir && x.kind === e.kind)).toBe(true);
    const ft = smcTrades(bars, 'ob'), ct = smcTrades(bars.slice(0, 600), 'ob');
    for (const t of ct) if (t.exitAt !== null) expect(ft.find((x) => x.i === t.i)?.exitAt).toBe(t.exitAt);
  });
});

const walk = (seed: number, n: number) => {
  let s = seed, p = 100;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  return Array.from({ length: n }, (_, i) => { const open = p, close = (p *= 1 + r() * 0.02); return { time: i * 3600, open, high: Math.max(open, close) * (1 + Math.abs(r()) * 0.006), low: Math.min(open, close) * (1 - Math.abs(r()) * 0.006), close, volume: 1 + Math.abs(r()) * 6 }; });
};

describe('smc order block trades', () => {
  it('every trade is already there when the data ends at its bar', () => {
    let n = 0;
    for (const seed of [11, 22, 33]) {
      const b = walk(seed, 900);
      for (const t of smcTrades(b, 'ob')) { n++; expect(smcTrades(b.slice(0, t.i + 1), 'ob').some((x) => x.i === t.i && x.dir === t.dir)).toBe(true); }
    }
    expect(n).toBeGreaterThan(5);
  });
});
