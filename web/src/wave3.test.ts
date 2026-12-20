import { describe, expect, it } from 'vitest';
import { wave3Start } from './wave3';
import type { Bar } from './indicators';

/** A price path through the given turning points, a gentle wiggle on each leg. */
function path(points: number[], perLeg = 20): Bar[] {
  const bars: Bar[] = [];
  let t = 1_700_000_000;
  for (let k = 0; k < points.length - 1; k++) {
    for (let j = 0; j < perLeg; j++) {
      const a = points[k] + ((points[k + 1] - points[k]) * j) / perLeg;
      const b = points[k] + ((points[k + 1] - points[k]) * (j + 1)) / perLeg;
      bars.push({ time: (t += 300), open: a, high: Math.max(a, b) * 1.001, low: Math.min(a, b) * 0.999, close: b, volume: 1 });
    }
  }
  return bars;
}

describe('wave 3 start', () => {
  it('finds a rally leaving the wave 2 low', () => {
    // lead-in down, wave 1 up 100→150, wave 2 down to 120 (0.6), wave 3 started to 143
    const hit = wave3Start(path([130, 115, 100, 150, 120, 143]));
    expect(hit).not.toBeNull();
    expect(hit!.dir).toBe(1);
    expect(hit!.stage).toBe('Başlıyor');
    expect(hit!.invalidation).toBeCloseTo(100, -1);
  });

  it('says confirmed once a close is above the wave 1 top', () => {
    const hit = wave3Start(path([130, 115, 100, 150, 120, 152]));
    expect(hit?.stage).toBe('Teyit');
  });

  it('drops a break that is several candles old', () => {
    expect(wave3Start(path([130, 115, 100, 150, 120, 165]))).toBeNull();
  });

  it('ignores a move that is already far into wave 3', () => {
    expect(wave3Start(path([130, 115, 100, 150, 120, 220]))).toBeNull();
  });

  it('needs enough history', () => {
    expect(wave3Start(path([100, 110], 20))).toBeNull();
  });
});

import { w3Target } from './wave3';
describe('wave 3 target', () => {
  it('keeps the straight 1.618 extension when it is sensible', () => {
    expect(w3Target(100, 90, 95, -1)).toBeCloseTo(95 - 16.18, 6);
    expect(w3Target(100, 110, 105, 1)).toBeCloseTo(105 + 16.18, 6);
  });
  it('never gives a zero or negative target on a deep drop', () => {
    const t = w3Target(1397, 662, 1000, -1); // straight extension would be about −189
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThan(662);
  });
});
