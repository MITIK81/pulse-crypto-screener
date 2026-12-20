import { describe, expect, it } from 'vitest';
import { waveNavigator } from './wavenav';

const path = (pts: number[], step = 15) => {
  const bars = [];
  let t = 0;
  for (let k = 1; k < pts.length; k++) for (let j = 0; j < step; j++) {
    const c = pts[k - 1] + ((pts[k] - pts[k - 1]) * j) / step;
    bars.push({ time: t++, open: c, high: c + 0.5, low: c - 0.5, close: c, volume: 100 });
  }
  return bars;
};

describe('waveNavigator', () => {
  it('finds a valid up impulse in a textbook 0-1-2-3-4-5 path', () => {
    const wn = waveNavigator(path([115, 100, 120, 110, 145, 135, 155, 140]));
    expect(wn.pivots.length).toBeGreaterThanOrEqual(6);
    const imp = wn.patterns.find((p) => p.type === 'IMPULSE' && p.valid && p.dir === 'UP');
    expect(imp).toBeTruthy();
  });
  it('returns nothing on a flat line', () => {
    const wn = waveNavigator(path([100, 100, 100]));
    expect(wn.patterns).toEqual([]);
  });
});

it('names every pivot with its swing and bars', async () => {
  const { pivotEtiket } = await import('./wavenav');
  expect(pivotEtiket([{ i: 3, p: 100, dir: -1 }, { i: 15, p: 112, dir: 1 }], String)).toEqual([{ i: 3, dir: -1, text: 'Pivot Low' }, { i: 15, dir: 1, text: 'Pivot High 12 | 12b' }]);
});
