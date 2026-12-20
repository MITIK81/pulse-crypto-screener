import { describe, expect, it } from 'vitest';
import { mainTrend } from './trend-bar';

describe('ana trend', () => {
  it('needs 4h and 1d together', () => {
    expect(mainTrend(1, 1)).toBe(1);
    expect(mainTrend(-1, -1)).toBe(-1);
    expect(mainTrend(1, -1)).toBe(0);
    expect(mainTrend(0, 1)).toBe(0);
  });
});
