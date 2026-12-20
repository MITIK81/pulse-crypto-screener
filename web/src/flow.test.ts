import { describe, expect, it } from 'vitest';
import { buyShare, pressureBar } from './flow';
describe('alıcı baskısı', () => {
  it('share of taker buys', () => {
    expect(buyShare(1000, 620)).toBeCloseTo(0.62);
    expect(buyShare(0, 0)).toBeNull();
  });
  it('bar text', () => {
    expect(pressureBar(0.62)).toContain('%62 alıcı');
    expect(pressureBar(null)).toContain('veri yok');
  });
});
