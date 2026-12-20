import { describe, expect, it } from 'vitest';
import { positionSize } from './opportunity';
describe('pozisyon büyüklüğü', () => {
  it('risk % of capital at the stop', () => {
    const r = positionSize(1100, 1, 1, 100, 96);
    expect(r.size).toBeCloseTo(275);
    expect(r.loss).toBeCloseTo(11);
  });
  it('capped at capital × leverage', () => {
    expect(positionSize(1100, 1, 1, 100, 99.5).size).toBe(1100);
  });
});
