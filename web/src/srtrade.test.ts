import { describe, expect, it } from 'vitest';
import { srTrade } from './srtrade';

// price swinging in a range between ~95 and ~105, then breaking out
let seed = 5;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const closes = Array.from({ length: 600 }, (_, i) => (i < 450 ? 100 + 5 * Math.sin(i / 12) : 100 + (i - 450) * 0.12 + 5) + rnd() * 0.8);
const bars = closes.map((c, i) => { const o = closes[i - 1] ?? c; return { open: o, high: Math.max(o, c) + 0.4, low: Math.min(o, c) - 0.4, close: c }; });

describe('Destek / Direnç trade', () => {
  it('finds the range edges as levels touched several times', () => {
    const r = srTrade(bars);
    const strong = r.levels.filter((l) => l.touches >= 3);
    expect(strong.some((l) => l.price > 103)).toBe(true);
    expect(strong.some((l) => l.price < 97)).toBe(true);
  });
  it('trades bounces and breaks with a sound plan', () => {
    const r = srTrade(bars);
    expect(r.signals.some((s) => s.kind === 'sıçrama' && s.dir === 1)).toBe(true);
    expect(r.signals.some((s) => s.kind === 'sıçrama' && s.dir === -1)).toBe(true);
    expect(r.signals.some((s) => s.kind === 'kırılım' && s.dir === 1 && s.i >= 450)).toBe(true);
    for (const s of r.signals) {
      expect((s.entry - s.stop) * s.dir).toBeGreaterThan(0);
      expect(s.targets).toHaveLength(3);
      expect((s.targets[0] - s.entry) * s.dir).toBeGreaterThan(0);
      expect((s.targets[1] - s.targets[0]) * s.dir).toBeGreaterThan(0);
      expect((s.targets[2] - s.targets[1]) * s.dir).toBeGreaterThan(0);
    }
  });
});
