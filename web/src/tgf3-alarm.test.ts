import { describe, expect, it } from 'vitest';
import { sonEtiketler3 } from './tgf3-alarm';
import type { Bar } from './indicators';

// Only the AL / SAT flip of the RSI 3 copy is an alarm label; DİP / TEPE signals must never come out here.
let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5);
let px = 100;
const bars: Bar[] = Array.from({ length: 400 }, (_, i) => {
  const c = (px *= 1 + rnd() * 0.04);
  return { time: i * 14400, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 100 };
});

describe('RSI 3 alarm labels', () => {
  it('only reports labels on the last closed candle', () => {
    for (let n = 50; n < bars.length; n += 37) {
      const labels = sonEtiketler3(bars.slice(0, n));
      for (const e of labels) {
        expect(['AL', 'SAT']).toContain(e.label);
        expect(e.time).toBe(bars[n - 1].time);
      }
    }
  });
  it('is empty for no data', () => {
    expect(sonEtiketler3([])).toEqual([]);
  });
});
