import { expect, it } from 'vitest';
import { crossText, macdPro } from './macd-pro';

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let p = 100;
const bars = Array.from({ length: 900 }, (_, i) => {
  const o = p; p = Math.max(20, p + (rnd() - 0.5) * 2 + Math.sin(i / 19) * 0.4);
  return { time: i * 3600, open: o, high: Math.max(o, p) + rnd() * 0.5, low: Math.min(o, p) - rnd() * 0.5, close: p, volume: 1e6 };
});
const z = macdPro(bars);

it('each crossing puts the line on the other side, and they alternate', () => {
  expect(z.crosses.length).toBeGreaterThan(10);
  z.crosses.forEach((c, n) => {
    expect(Math.sign(z.line[c.i]! - z.signal[c.i]!)).toBe(c.dir);
    if (n) expect(c.dir).toBe(-z.crosses[n - 1].dir);
  });
});

it('later candles do not move earlier crossings', () => {
  expect(macdPro(bars.slice(0, 500)).crosses).toEqual(z.crosses.filter((c) => c.i < 500));
});

it('a divergence: price and MACD go apart', () => {
  let seen = 0;
  for (let n = 200; n <= 900; n += 50) for (const d of macdPro(bars.slice(0, n)).divs) { seen++; expect(Math.sign(d.toMacd - d.fromMacd)).toBe(-Math.sign(d.toPrice - d.fromPrice)); }
  expect(seen).toBeGreaterThan(0);
});

it('says on which side of zero it crossed', () => {
  expect(crossText({ i: 1, dir: 1, deep: true })).toContain('altında');
  expect(crossText({ i: 1, dir: -1, deep: true })).toContain('üstünde');
  expect(crossText({ i: 1, dir: 1, deep: false })).toContain('üstünde');
  expect(crossText({ i: 1, dir: -1, deep: false })).toContain('altında');
});
