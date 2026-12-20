import { describe, expect, it } from 'vitest';
import { volumeOk } from './confirm';

const bar = (v: number) => ({ time: 0, open: 1, high: 1, low: 1, close: 1, volume: v });

describe('volumeOk', () => {
  it('true when the last candle is above 1.5x the average', () => expect(volumeOk([...Array(20).fill(0).map(() => bar(100)), bar(200)])).toBe(true));
  it('false on an ordinary candle', () => expect(volumeOk([...Array(20).fill(0).map(() => bar(100)), bar(120)])).toBe(false));
});
