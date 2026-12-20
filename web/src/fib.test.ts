import { describe, expect, it } from 'vitest';
import { autoFib } from './fib';

const path = (ps: number[]) => ps.map((p) => ({ high: p + 0.5, low: p - 0.5 }));
const line = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

describe('oto fibonacci', () => {
  it('measures an up swing down from the high, extensions above', () => {
    const f = autoFib(path([...line(100, 150, 40), ...line(150, 130, 20)]))!;
    expect(f.dir).toBe(1);
    const lv = (r: number) => f.levels.find((l) => l.ratio === r)!.price;
    expect(lv(0)).toBeCloseTo(150.5);
    expect(lv(1)).toBeCloseTo(99.5);
    expect(lv(0.618)).toBeCloseTo(150.5 - 51 * 0.618);
    expect(lv(1.618)).toBeCloseTo(99.5 + 51 * 1.618);
    expect(f.golden[0]).toBeGreaterThan(f.golden[1]);
  });
  it('mirrors a down swing', () => {
    const f = autoFib(path([...line(200, 100, 40), ...line(100, 120, 20)]))!;
    expect(f.dir).toBe(-1);
    expect(f.levels.find((l) => l.ratio === 0.5)!.price).toBeCloseTo(150);
    expect(f.levels.find((l) => l.ratio === 1.272)!.price).toBeCloseTo(200.5 - 101 * 1.272);
  });
  it('needs enough candles and a real range', () => {
    expect(autoFib(path(line(100, 110, 10)))).toBeNull();
    expect(autoFib(Array.from({ length: 30 }, () => ({ high: 5, low: 5 })))).toBeNull();
  });
});
