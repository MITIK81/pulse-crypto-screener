import { describe, expect, it } from 'vitest';
import { gannBox } from './gannbox';

describe('gannBox', () => {
  it('builds a bear box after the last low breaks', () => {
    const path = [...Array(20).keys()].map((i) => 100 + i).concat([...Array(15).keys()].map((i) => 119 - i * 2)).concat([...Array(10).keys()].map((i) => 91 + i)).concat([...Array(15).keys()].map((i) => 100 - i * 2));
    const bars = path.map((c, i) => ({ time: i, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 1 }));
    const g = gannBox(bars)!;
    expect(g.dir).toBe(-1);
    expect(g.price(0)).toBeGreaterThan(g.price(1));
    expect(g.price(3)).toBeLessThan(g.price(1));
  });
  it('nothing on too few bars', () => expect(gannBox([])).toBeNull());
});
