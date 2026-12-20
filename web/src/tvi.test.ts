import { describe, expect, it } from 'vitest';
import { tradeVolumeIndex } from './indicators';

const bar = (close: number, volume: number) => ({ close, volume });

describe('Trade Volume Index', () => {
  it('adds volume on a rise, takes it away on a fall, ignores small moves', () => {
    const v = tradeVolumeIndex([bar(100, 10), bar(101, 5), bar(101.01, 7), bar(99, 4)], 0.0005);
    expect(v[0]).toBeNull();
    expect(v[1]).toBe(5); // +1% rise
    expect(v[2]).toBe(5); // 0.01% move is below the threshold
    expect(v[3]).toBe(1); // fall of 2%: 5 - 4
  });
});
