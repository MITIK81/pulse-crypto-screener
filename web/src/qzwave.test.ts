import { describe, expect, it } from 'vitest';
import { qzWave } from './qzwave';

describe('qzWave', () => {
  it('rising market → positive wave and flow', () => {
    const bars = Array.from({ length: 200 }, (_, i) => { const c = 100 + i; return { time: i, open: c - 0.8, high: c + 0.2, low: c - 1, close: c, volume: 10 }; });
    const q = qzWave(bars);
    expect(q.wave.at(-1)!).toBeGreaterThan(50);
    expect(q.flow.at(-1)!).toBeGreaterThan(30);
    expect(q.score.at(-1)!).toBeGreaterThanOrEqual(2);
  });
});
