import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { lastClosed, latestLabel } from './trend-tarama';

const bars = (closes: number[]) => closes.map((c, i) => ({ time: i * 7200, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 1 })) as Bar[];
// a long fall (RSI under 30), then a long rise (RSI over 70)
const path = [...Array.from({ length: 60 }, (_, i) => 200 - i), ...Array.from({ length: 60 }, (_, i) => 141 + i * 1.5)];

describe('Trend Tarama', () => {
  it('finds the AL label on the very candle it appears, and ages it after', () => {
    const at = path.findIndex((_, i) => i > 60 && latestLabel(bars(path.slice(0, i + 1)))?.dir === 1);
    expect(at).toBeGreaterThan(60);
    const now = latestLabel(bars(path.slice(0, at + 1)))!;
    expect(now.ago).toBe(0);
    expect(now.price).toBe(path[at]);
    // the stop sits under the low the trend started from
    expect(now.stop).toBeLessThan(140.5);
    const later = latestLabel(bars(path.slice(0, at + 6)))!;
    expect(later.ago).toBe(5);
    expect(later.time).toBe(now.time);
  });
  it('mirrors for SAT', () => {
    const l = latestLabel(bars(path.map((c) => 400 - c)))!;
    expect(l.dir).toBe(-1);
    expect(l.stop).toBeGreaterThan(l.price);
  });
  it('knows which candle closed last', () => {
    expect(lastClosed(14_400, 7200)).toBe(7200);
    expect(lastClosed(14_399, 7200)).toBe(0);
  });
});
