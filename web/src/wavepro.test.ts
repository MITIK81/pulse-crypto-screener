import { describe, expect, it } from 'vitest';
import { wavePro, zigzag } from './wavepro';
const f = (i: number) => 100 + 15 * Math.sin(i / 30) + 6 * Math.sin(i / 9) + 2 * Math.sin(i / 3.1) + i * 0.02;
const bars = Array.from({ length: 1200 }, (_, i) => { const o = f(i - 1), c = f(i); return { time: i * 3600, open: o, high: Math.max(o, c) + 0.4, low: Math.min(o, c) - 0.4, close: c, volume: 1 }; });
describe('wavePro', () => {
  it('pivots are only known after they happen', () => { for (const p of zigzag(bars)) expect(p.at).toBeGreaterThan(p.i); });
  it('has no lookahead in trades', () => {
    const full = wavePro(bars).trades, cut = wavePro(bars.slice(0, 800)).trades;
    for (const t of cut) { const x = full.find((y) => y.i === t.i); expect(x).toBeTruthy(); expect(x!.dir).toBe(t.dir); }
  });
});
