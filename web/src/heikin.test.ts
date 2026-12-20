import { describe, expect, it } from 'vitest';
import { heikin, heikinNext } from './heikin';

const bars = [{ time: 1, open: 10, high: 14, low: 8, close: 12 }, { time: 2, open: 12, high: 13, low: 9, close: 10 }, { time: 3, open: 10, high: 11, low: 10, close: 11 }];

describe('Heikin Ashi', () => {
  it('averages the candle and starts from the middle of the one before', () => {
    const [a, b] = heikin(bars);
    expect(a).toEqual({ time: 1, open: 11, high: 14, low: 8, close: 11 });
    expect(b).toEqual({ time: 2, open: 11, high: 13, low: 9, close: 11 });
  });
  it('builds the live candle the same way as the whole row', () => {
    const all = heikin(bars);
    expect(heikinNext(bars[2], all[1])).toEqual(all[2]);
  });
  it('leaves the real candles as they were', () => {
    const copy = JSON.stringify(bars);
    heikin(bars);
    expect(JSON.stringify(bars)).toBe(copy);
  });
});
