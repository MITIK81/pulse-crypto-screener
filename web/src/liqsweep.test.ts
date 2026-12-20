import { describe, expect, it } from 'vitest';
import { liqSweep, measure, signalR } from './liqsweep';

const flat = (n: number) => Array.from({ length: n }, (_, i) => ({ time: i * 3600, open: 100, high: 100.5, low: 99.5, close: 100, volume: 1 }));

describe('liqSweep', () => {
  it('needs enough candles', () => expect(liqSweep(flat(50)).signals).toEqual([]));
  it('a quiet market gives no sweep', () => expect(liqSweep(flat(400)).signals.length).toBe(0));
  it('measure on nothing is zero', () => expect(measure([flat(400)]).n).toBe(0));
});

describe('signalR', () => {
  const bar = (high: number, low: number, close: number) => ({ time: 0, open: 100, high, low, close, volume: 1 });
  const sig = { i: 0, dir: 1 as const, entry: 100, stop: 90, targets: [110, 120, 130], status: 'hedef 3' as const };
  const cost = (100 * 0.0014) / 10;
  it('after H1 the rest leaves at the entry, even if the price reaches H3 later', () => {
    expect(signalR(sig, [bar(100, 100, 100), bar(111, 101, 110), bar(105, 99, 100), bar(140, 100, 139)])).toBeCloseTo(1 / 3 - cost);
  });
  it('a stop before H1 is a full loss, and an unfinished trade is not counted', () => {
    expect(signalR(sig, [bar(100, 100, 100), bar(101, 89, 90)])).toBeCloseTo(-1 - cost);
    expect(signalR(sig, [bar(100, 100, 100), bar(101, 99, 100)])).toBeNull();
  });
});
