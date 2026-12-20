import { expect, it } from 'vitest';
import type { Bar } from './indicators';
import { PLAN, rsiPlanTrades, ustYonler } from './rsi-plan';

function series(n: number, step: number, base: number, wave: number, tf: number): Bar[] {
  return Array.from({ length: n }, (_, i) => {
    const c = base + step * i + wave * Math.sin(i / 3.7), o = base + step * (i - 1) + wave * Math.sin((i - 1) / 3.7);
    return { time: i * tf, open: o, high: Math.max(o, c) + 0.4, low: Math.min(o, c) - 0.4, close: c, volume: 1 };
  });
}

it('takes no trade on a flat market', () => {
  const flat = series(300, 0, 100, 0, PLAN.alt);
  expect(rsiPlanTrades(flat, series(150, 0, 100, 0, PLAN.up))).toEqual([]);
});

it('every trade follows the 4h RSI 50 direction and has a finite result', () => {
  const b2 = series(900, 0.05, 100, 6, PLAN.alt);
  const b4 = series(230, 0.1, 100, 9, PLAN.up);
  const yon = ustYonler(b2, b4);
  const trades = rsiPlanTrades(b2, b4);
  for (const t of trades) {
    expect(yon[t.entryIdx]).toBe(t.dir);
    expect(Number.isFinite(t.netR)).toBe(true);
    expect(['stop', 'hedef', 'yon', 'zaman']).toContain(t.outcome);
    expect(t.exitIdx).toBeGreaterThanOrEqual(t.entryIdx);
    expect(t.exitIdx - t.entryIdx).toBeLessThanOrEqual(PLAN.maxBars);
  }
});

it('uses only closed 4h candles for direction', () => {
  const b2 = series(10, 0, 100, 0, PLAN.alt);
  const b4 = series(3, 1, 100, 0, PLAN.up);
  // the 4h candle at index 0 closes at 4h; the 2h candles 0 and 1 close before that, so they see no direction
  expect(ustYonler(b2, b4).slice(0, 2)).toEqual([0, 0]);
});
