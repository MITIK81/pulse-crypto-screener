import { describe, expect, it } from 'vitest';
import { readChart, obvRead } from './chart-yorum';
import type { Bar } from './indicators';

const path = (step: number, n = 300): Bar[] => Array.from({ length: n }, (_, i) => {
  const c = 100 * (1 + step) ** i ** (i / n) * (1 + 0.004 * Math.sin(i / 3));
  return { time: i * 3600, open: c * 0.999, high: c * 1.004, low: c * 0.996, close: c, volume: 1000 } as Bar;
});

describe('automatic comment on the chart', () => {
  it('reads a steady rise as up and a steady fall as down', () => {
    expect(readChart(path(0.002), null)!.dir).toBe(1);
    expect(readChart(path(-0.002), null)!.dir).toBe(-1);
  });
  it('warns when BTC goes the other way, and leaves BTC out when it is the coin', () => {
    expect(readChart(path(0.004), path(-0.002))!.lines.join()).toContain('BTC ters yönde');
    expect(readChart(path(0.002), null)!.lines.join()).not.toContain('BTC');
  });
  it('says nothing from a handful of candles', () => expect(readChart(path(0.002, 40), null)).toBeNull());
});

it('OBV says whether the volume backs the move', () => {
  // twelve small rises against one fall on heavy volume: the price is up, the volume is out
  const bars = Array.from({ length: 13 }, (_, i) => ({ time: i, open: 0, high: 0, low: 0, close: i < 6 ? 100 + i : 99 + i, volume: i === 6 ? 900 : 10 }));
  bars[6].close = 104;
  expect(obvRead(bars)).toEqual({ obv: -1, agrees: false });
  expect(obvRead(bars.slice(0, 5))).toBeNull();
});
