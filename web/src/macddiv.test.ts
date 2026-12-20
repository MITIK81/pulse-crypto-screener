import { describe, expect, it } from 'vitest';
import { macdDivs } from './macddiv';

describe('macdDivs', () => {
  it('too few candles', () => expect(macdDivs([])).toEqual([]));
  it('flat market gives nothing', () => expect(macdDivs(Array.from({ length: 400 }, (_, i) => ({ time: i, open: 100, high: 100.5, low: 99.5, close: 100, volume: 1 }))).length).toBe(0));
});
