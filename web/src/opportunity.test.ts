import { describe, expect, it } from 'vitest';
import { opportunity, step, pnl, type Position } from './opportunity';
import type { Bar } from './indicators';

const bars = (ps: number[]): Bar[] => ps.map((p, i) => ({ time: i * 60, open: p, high: p + 0.3, low: p - 0.3, close: p, volume: 1 }) as Bar);
const line = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

describe('fırsat puanı', () => {
  it('scores a long pullback into the Fibonacci zone and plans the trade', () => {
    const o = opportunity(bars([...line(100, 150, 60), ...line(150, 122, 25), ...line(122, 124, 4)]), 1)!;
    expect(o.dir).toBe(1);
    expect(o.depth).toBeGreaterThan(0.5);
    expect(o.reasons).toContain('BTC aynı yönde');
    expect(o.stop).toBeLessThan(100);
    expect(o.targets[0]).toBeCloseTo(150.3);
    expect(o.targets[2]).toBeGreaterThan(o.targets[1]);
    expect(o.rr).toBeGreaterThan(0.5);
  });
  it('skips a swing with no pullback and one that is undone', () => {
    expect(opportunity(bars(line(100, 150, 80)))).toBeNull();
    expect(opportunity(bars([...line(100, 150, 60), ...line(150, 95, 30)]))).toBeNull();
  });
});

describe('pozisyon takibi', () => {
  const pos = (): Position => ({ id: 'a', symbol: 'X', tf: '1h', dir: 1, entry: 100, stop: 95, stop0: 95, targets: [105, 110, 115], hit: [false, false, false], at: 0, status: 'açık' });
  it('hits targets, moves the stop to the entry, then stops at break-even', () => {
    const p = pos();
    expect(step(p, 106)).toEqual([{ kind: 'tp', n: 1 }]);
    expect(p.stop).toBe(100);
    expect(pnl(p, 106).r).toBeCloseTo(1.2);
    expect(step(p, 99)).toEqual([{ kind: 'stop' }]);
    expect(p.status).toBe('başa baş');
    expect(step(p, 120)).toEqual([]);
  });
  it('a short closes at its last target', () => {
    const p = { ...pos(), dir: -1 as const, stop: 105, stop0: 105, targets: [95, 90, 85] };
    expect(step(p, 84).map((e) => e.kind)).toEqual(['tp', 'tp', 'tp']);
    expect(p.status).toBe('hedef');
    expect(pnl(p, 85).pct).toBeCloseTo(15);
  });
  it('a plain stop', () => {
    const p = pos();
    step(p, 94);
    expect(p.status).toBe('stop');
  });
});
