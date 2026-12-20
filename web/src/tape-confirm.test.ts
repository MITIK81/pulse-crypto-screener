import { describe, expect, it } from 'vitest';
import { plan } from './tape-confirm';

const bars = (n: number, base: number) => Array.from({ length: n }, (_, i) => ({ time: i, open: base, high: base + 1, low: base - 1, close: base, volume: 1 }));

describe('tape plan', () => {
  it('long: stop below, targets 1R/2R/3R above', () => {
    const p = plan(1, bars(30, 100), bars(30, 100))!;
    expect(p.stop).toBeLessThan(p.entry);
    expect(p.targets[2] - p.entry).toBeCloseTo(3 * (p.entry - p.stop));
  });
  it('short: mirror', () => {
    const p = plan(-1, bars(30, 100), bars(30, 100))!;
    expect(p.stop).toBeGreaterThan(p.entry);
    expect(p.targets[0]).toBeLessThan(p.entry);
  });
  it('too little data', () => expect(plan(1, bars(5, 1), bars(30, 1))).toBeNull());
});
