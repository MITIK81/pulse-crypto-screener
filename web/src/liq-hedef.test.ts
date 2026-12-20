import { expect, it } from 'vitest';
import { classOf, liqHedef, liqHtml } from './liq-hedef';
import { balinalar, balinaText } from './balina';
import { bow } from './liq-yol';

const bars = Array.from({ length: 450 }, (_, i) => {
  const p = (k: number) => 100 + Math.sin(k / 11) * 5 + k * 0.03, o = p(i - 1), c = p(i);
  return { time: i * 3600, open: o, high: Math.max(o, c) + 0.3, low: Math.min(o, c) - 0.3, close: c, volume: 1e6 + (i % 9) * 1e5, buy: 5e5 + (i % 9) * 5e4 + (i % 5) * 5e3 };
});

it('puts short clusters above and long clusters below, the target on the side of the trend', () => {
  const h = liqHedef(bars, '1h')!;
  expect(h.ups.length + h.downs.length).toBeGreaterThan(0);
  for (const k of h.ups) expect(k.price).toBeGreaterThan(h.now);
  for (const k of h.downs) expect(k.price).toBeLessThan(h.now);
  if (h.target) expect(h.target.side).toBe(h.dir);
  expect(liqHtml(h, (v) => v.toFixed(2))).not.toMatch(/NaN|undefined/);
  expect([1, 2, 5, 11, 30].map(classOf)).toEqual([0, 1, 2, 3, 4]);
});

it('marks a candle of unusually large one-sided money and no ordinary one', () => {
  expect(balinalar(bars)).toHaveLength(0);
  const b = bars.map((x) => ({ ...x }));
  b[430].volume = 9e6; b[430].buy = 7e6;
  const [d] = balinalar(b);
  expect([d.i, d.dir]).toEqual([430, 1]);
  expect(d.net).toBeCloseTo(5e6);
  expect(balinaText(d)).toContain('alım');
});

it('bow starts and ends at its ends', () => {
  expect(bow([0, 0], [5, 0], [10, 10], 0)).toEqual([0, 0]);
  expect(bow([0, 0], [5, 0], [10, 10], 1)).toEqual([10, 10]);
});
