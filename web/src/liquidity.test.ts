import { describe, expect, it } from 'vitest';
import { liquidityLevels } from './liquidity';
import type { Bar } from './indicators';

function path(points: number[], perLeg = 10): Bar[] {
  const bars: Bar[] = [];
  let t = 1_700_000_000;
  for (let k = 0; k < points.length - 1; k++) {
    for (let j = 0; j < perLeg; j++) {
      const a = points[k] + ((points[k + 1] - points[k]) * j) / perLeg;
      const b = points[k] + ((points[k + 1] - points[k]) * (j + 1)) / perLeg;
      bars.push({ time: (t += 3600), open: a, high: Math.max(a, b), low: Math.min(a, b), close: b, volume: 1 });
    }
  }
  return bars;
}

describe('liquidity levels', () => {
  const levels = liquidityLevels(path([100, 120, 105, 120, 95, 110, 102, 108]));

  it('puts equal highs above price as one stronger level', () => {
    const top = levels.find((l) => l.side === 'up' && l.kind.startsWith('Eşit tepe'));
    expect(top?.price).toBeCloseTo(120, 0);
    expect(top?.strength).toBe(2);
  });

  it('keeps only levels on the right side of price, nearest first', () => {
    for (const l of levels) expect(l.side === 'up' ? l.distance > 0 : l.distance < 0).toBe(true);
    const d = levels.map((l) => Math.abs(l.distance));
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it('drops a low that price has already traded through', () => {
    // 105 was undercut by the move to 95
    expect(levels.some((l) => l.side === 'down' && Math.abs(l.price - 105) < 0.5)).toBe(false);
  });

  it('adds estimated liquidations', () => {
    expect(levels.some((l) => l.kind === 'Long lik. 50x')).toBe(true);
    expect(levels.some((l) => l.kind === 'Short lik. 25x')).toBe(true);
  });
});
