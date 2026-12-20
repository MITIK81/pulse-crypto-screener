import { describe, expect, it } from 'vitest';
import { wallBounce } from './wall-alarm';

const wall = (side: 'BID' | 'ASK', price: number, age = 600) => ({ symbol: 'X', side, price, size: 500_000, distance: 0, multiple: 10, age, eatMinutes: null });
const bar = (open: number, high: number, low: number, close: number) => ({ time: 0, open, high, low, close, volume: 1 });

describe('wallBounce', () => {
  it('long when a green candle turns back off an old bid wall', () => {
    const b = wallBounce(bar(100.5, 101, 100.1, 100.8), [wall('BID', 100)]);
    expect(b?.dir).toBe(1);
    expect(b!.stop).toBeLessThan(100);
    expect(b!.t1).toBeGreaterThan(100.8);
  });
  it('ignores a young wall', () => expect(wallBounce(bar(100.5, 101, 100.1, 100.8), [wall('BID', 100, 60)])).toBeNull());
  it('ignores a candle that broke through', () => expect(wallBounce(bar(100.5, 101, 99.5, 100.8), [wall('BID', 100)])).toBeNull());
  it('short off an ask wall', () => expect(wallBounce(bar(99.5, 99.9, 99, 99.2), [wall('ASK', 100)])?.dir).toBe(-1));
});
