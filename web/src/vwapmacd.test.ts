import { describe, expect, it } from 'vitest';
import { vwapMacd } from './vwapmacd';
import { macd } from './indicators';

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
let x = 100;
const bars = Array.from({ length: 900 }, (_, i) => {
  const o = x; x += rnd() * 1.1 + Math.sin(i / 30) * 0.3;
  return { time: 1_700_000_000 - (1_700_000_000 % 86_400) + i * 900, open: o, high: Math.max(o, x) + 0.3, low: Math.min(o, x) - 0.3, close: x, volume: 1000 + (i % 7) * 100 };
});

describe('VWAP + MACD', () => {
  it('signals only where price and MACD agree, with a full plan', () => {
    const t = vwapMacd(bars);
    const m = macd(bars.map((b) => b.close));
    expect(t.signals.some((s) => s.dir === 1) && t.signals.some((s) => s.dir === -1)).toBe(true);
    for (const s of t.signals) {
      expect((bars[s.i].close - t.vwap[s.i]!) * s.dir).toBeGreaterThan(0);
      expect((m.line[s.i]! - m.signal[s.i]!) * s.dir).toBeGreaterThan(0);
      expect((s.entry - s.stop) * s.dir).toBeGreaterThan(0);
      expect((s.stop - t.vwap[s.i]!) * s.dir).toBeLessThan(0);
      expect((s.targets[2] - s.entry) * s.dir).toBeCloseTo(3 * Math.abs(s.entry - s.stop));
    }
  });
  it('bands sit around the VWAP and reset each UTC day', () => {
    const t = vwapMacd(bars);
    for (let i = 0; i < bars.length; i++) if (t.vwap[i] !== null) expect(t.up2[i]! >= t.up1[i]! && t.up1[i]! >= t.vwap[i]! && t.vwap[i]! >= t.dn1[i]!).toBe(true);
    const first = bars.findIndex((b, i) => i > 0 && Math.floor(b.time / 86_400) !== Math.floor(bars[i - 1].time / 86_400));
    expect(t.up1[first]).toBeCloseTo(t.vwap[first]!);
  });
});
