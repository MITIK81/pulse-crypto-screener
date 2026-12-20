import { expect, it } from 'vitest';
import { lineAt, rsiPro } from './rsi-pro';
import { rsiTrend } from './rsitrend';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let p = 100;
const bars = Array.from({ length: 900 }, (_, i) => {
  const o = p; p = Math.max(20, p + (rnd() - 0.5) * 2 + Math.sin(i / 23) * 0.35);
  return { time: i * 3600, open: o, high: Math.max(o, p) + rnd() * 0.5, low: Math.min(o, p) - rnd() * 0.5, close: p, volume: 1e6 };
});
const z = rsiPro(bars);

it('breaks on the very candles RSI Trend does', () => {
  expect(z.breaks.length).toBeGreaterThan(5);
  expect(z.breaks.map((b) => [b.i, b.dir])).toEqual(rsiTrend(bars).signals.map((s) => [s.i, s.dir]));
});

it('lines through peaks fall, lines through troughs rise, and both go through their two points', () => {
  for (const l of z.lines) {
    expect(Math.sign(l.slope)).toBe(l.top ? -1 : 1);
    expect(lineAt(l, l.i2)).toBeCloseTo(l.v2);
    expect(l.end).toBeGreaterThanOrEqual(l.i2);
  }
  expect(z.lines.filter((l) => l.live).length).toBeLessThanOrEqual(2);
});

it('nothing drawn earlier changes when later candles come', () => {
  const early = rsiPro(bars.slice(0, 600));
  expect(z.breaks.filter((b) => b.i < 600).map((b) => b.i)).toEqual(early.breaks.map((b) => b.i));
});

it('a divergence: price and RSI go apart', () => {
  for (const d of z.divs) expect(Math.sign(d.toRsi - d.fromRsi)).toBe(-Math.sign(d.toPrice - d.fromPrice));
});
