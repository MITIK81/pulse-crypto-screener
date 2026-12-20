import { describe, expect, it } from 'vitest';
import { ichimoku, ichiTrades, ICHI_BASE, tdSetup } from './ichimoku';

const mk = (f: (i: number) => number) => Array.from({ length: 800 }, (_, i) => { const c = f(i); return { time: i * 3600, open: c, high: c * 1.012, low: c * 0.988, close: c, volume: 100 }; });
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5);
let px = 100;
const walk = Array.from({ length: 800 }, (_, i) => (px *= 1 + rnd() * 0.03 + 0.004 * Math.sin(i / 60)));
const wave = mk((i) => walk[i]);

describe('ichimoku', () => {
  it('compares price with the cloud computed 26 bars earlier', () => {
    const ic = ichimoku(wave);
    const i = 500, a = ic.spanA[i - 26]!, b = ic.spanB[i - 26]!;
    expect(ic.cloudTop[i]).toBe(Math.max(a, b));
    expect(ic.cloudBot[i]).toBe(Math.min(a, b));
  });
  it('has no lookahead: cutting the future never changes earlier trades', () => {
    const full = ichiTrades(wave, ICHI_BASE), cut = ichiTrades(wave.slice(0, 600), ICHI_BASE);
    for (const t of cut) {
      const same = full.find((x) => x.i === t.i);
      expect(same).toBeTruthy();
      expect(same!.dir).toBe(t.dir);
      if (t.exitAt !== null) expect(same!.exitAt).toBe(t.exitAt);
    }
    expect(full.length).toBeGreaterThan(2);
    for (const t of full) expect((t.entry - t.stop) * t.dir).toBeGreaterThan(0);
  });
  it('TD setup counts nine rising closes', () => {
    const td = tdSetup(mk((i) => 100 + i));
    expect(td[12]).toBe(9);
  });
});
