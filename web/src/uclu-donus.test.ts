import { expect, it } from 'vitest';
import { ucluDonus, ucluOdds, ucluText } from './uclu-donus';
import type { Bar } from './indicators';

/** calm, a fall that speeds up, then a sharp rise; `sign` mirrors it */
const path = (sign: 1 | -1): Bar[] => {
  let c = 100;
  return Array.from({ length: 100 }, (_, i) => {
    const o = c;
    c += sign * (i < 60 ? Math.sin(i) * 0.3 : i < 70 ? -0.4 * (i - 59) : 5);
    return { time: i * 3600, open: o, high: Math.max(o, c) + 0.1, low: Math.min(o, c) - 0.1, close: c, volume: 1 };
  });
};

it('finds the turn where all three signs meet, both ways', () => {
  for (const sign of [1, -1] as const) {
    const d = ucluDonus(path(sign)).find((x) => x.count === 3 && x.i >= 70)!;
    expect(d.dir).toBe(sign);
    expect(d.i).toBeLessThan(76);
    expect(ucluText(d)).not.toContain('✗');
    expect(ucluOdds('4h', d)).toContain('örnekte');
  }
});

it('never changes an event once its candle has closed', () => {
  const bars = path(1), all = ucluDonus(bars);
  for (const n of [66, 72, 85]) expect(ucluDonus(bars.slice(0, n))).toEqual(all.filter((d) => d.i < n));
});
