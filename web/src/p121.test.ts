import { describe, expect, it } from 'vitest';
import { p121 } from './p121';

const zig = (pts: [number, number][]) => {
  const out: number[] = [];
  for (let s = 1; s < pts.length; s++) { const [i0, p0] = pts[s - 1], [i1, p1] = pts[s]; for (let i = i0; i < i1; i++) out.push(p0 + ((p1 - p0) * (i - i0)) / (i1 - i0)); }
  out.push(pts.at(-1)![1]);
  return out.map((c, i) => ({ time: i, open: c, high: c + 0.2, low: c - 0.2, close: c, volume: 1 }));
};

describe('p121', () => {
  it('v2 filters: no trade without EMA200 history and a confirmation candle', () => {
    const bars = zig([[0, 110], [10, 100], [20, 120], [30, 106], [40, 125], [50, 111.5], [70, 130]]);
    expect(p121(bars).length).toBe(0);
  });
  it('nothing on few bars', () => expect(p121([])).toEqual([]));
});
