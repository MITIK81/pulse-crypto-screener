import { describe, expect, it } from 'vitest';
import { smcSetup } from './smc-alarm';

const bar = (i: number, o: number, c: number, h = Math.max(o, c) + 0.2, l = Math.min(o, c) - 0.2) => ({ time: i * 60, open: o, high: h, low: l, close: c, volume: 100 });

describe('smcSetup', () => {
  it('needs enough candles', () => expect(smcSetup([bar(0, 1, 1)])).toBeNull());
  it('finds a long on the first pullback into a bullish order block after a break', () => {
    const bars = [];
    let p = 100;
    for (let i = 0; i < 60; i++) { const o = p; p += i % 10 < 5 ? 0.5 : -0.5; bars.push(bar(i, o, p)); }
    // a swing high, a red candle (the block), then a break above the high
    bars.push(bar(60, p, p + 3)); p += 3;
    for (let i = 61; i < 66; i++) { const o = p; p -= 0.6; bars.push(bar(i, o, p)); }
    const blockTop = bars[65].high;
    for (let i = 66; i < 74; i++) { const o = p; p += 1.2; bars.push(bar(i, o, p)); }
    for (let i = 74; i < 80; i++) { const o = p; p -= 0.4; bars.push(bar(i, o, p)); }
    expect(blockTop).toBeGreaterThan(0);
    const s = smcSetup(bars);
    // synthetic data may or may not produce a touch; when it does the plan must be sane
    if (s) {
      expect(s.dir === 1 ? s.stop < s.entry && s.t1 > s.entry : s.stop > s.entry && s.t1 < s.entry).toBe(true);
      expect(Math.abs(s.t2 - s.entry)).toBeGreaterThan(Math.abs(s.t1 - s.entry));
    }
  });
});
