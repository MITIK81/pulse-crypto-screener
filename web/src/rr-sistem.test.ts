import { describe, expect, it } from 'vitest';
import { RR_COST, rrSistem } from './rr-sistem';

const wave = Array.from({ length: 900 }, (_, i) => { const f = (k: number) => 100 + 14 * Math.sin(k / 40) + 3 * Math.sin(k / 5) + k * 0.01, o = f(i - 1), c = f(i); return { time: i * 3600, open: o, high: Math.max(o, c) + 0.4, low: Math.min(o, c) - 0.4, close: c, volume: 1 }; });

describe('R:R system', () => {
  const all = rrSistem(wave);
  it('has trades and enters on the open of the candle after the trigger', () => {
    const list = all.flatMap((k) => k.trades);
    expect(list.length).toBeGreaterThan(10);
    for (const t of list) expect(t.entry).toBe(wave[t.i].open);
  });
  it('a failed trade loses one stop and the cost, a trailed one ends past the entry', () => {
    for (const k of all) for (const t of k.trades) {
      if (t.end !== 'TSL') expect(t.r).toBeCloseTo(-1 - RR_COST / (k.kind.stop / 100), 6);
      else expect((t.exit! - t.entry) * k.kind.dir).toBeGreaterThan(0);
      if (t.end === 'FAIL') expect(t.hits[0]).toBeNull();
    }
  });
  it('one trade of a kind at a time, the trailing stop never steps back', () => {
    for (const k of all) {
      k.trades.slice(1).forEach((t, i) => expect(t.i).toBeGreaterThan(k.trades[i].exitAt!));
      for (const t of k.trades) t.path.slice(1).forEach((p, i) => expect((p.p - t.path[i].p) * k.kind.dir).toBeGreaterThanOrEqual(0));
    }
  });
  it('what was known then does not change with later candles', () => {
    const early = rrSistem(wave.slice(0, 700));
    early.forEach((k, i) => expect(all[i].trades.slice(0, k.n)).toEqual(k.trades));
  });
});
