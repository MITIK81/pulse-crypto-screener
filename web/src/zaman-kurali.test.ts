import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { ott, rangeFilter } from './trend4';
import { anaYon, kuralDurumu, kuralSeti, type AnaYon } from './zaman-kurali';

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let p = 100;
const bars = Array.from({ length: 1500 }, (_, i) => { const open = p; p *= 1 + (rnd() - 0.5) * 0.02 + Math.sin(i / 60) * 0.003; return { time: i * 3600, open, close: p, high: Math.max(open, p) * 1.003, low: Math.min(open, p) * 0.997, volume: 1 } as Bar; });
const ana = (yukari: boolean): AnaYon => ({ yukari, puan: 5, olcek: 9, stop: null });

describe('timeframe rule', () => {
  it('names the indicators of each timeframe', () => {
    expect(kuralSeti('1h')).toEqual(['dtt', 'rngf']); expect(kuralSeti('4h')).toEqual(['dtt', 'ott']);
    for (const tf of ['1m', '5m', '15m', '30m', '2h', '1d']) expect(kuralSeti(tf)).toEqual(['dtt']);
  });
  it('gives a side only when the signal and the daily direction agree', () => {
    const fs = [...rangeFilter(bars).donusler.map((f) => ({ id: 'rngf' as const, f })), ...ott(bars).donusler.map((f) => ({ id: 'ott' as const, f }))].filter((x) => x.f.uyum);
    expect(new Set(fs.map((x) => x.id)).size).toBe(2);
    expect(new Set(fs.map((x) => x.f.dir)).size).toBe(2);
    for (const { id, f } of fs) {
      const cut = bars.slice(0, f.i + 1), al = f.dir > 0;
      expect(kuralDurumu(id, cut, ana(al))).toMatchObject({ karar: al ? 'AL' : 'SAT', yas: 0, entry: f.entry });
      expect(kuralDurumu(id, cut, ana(!al)).karar).toBe('BEKLE');
      expect(kuralDurumu(id, cut, null).karar).toBe('BEKLE');
    }
  });
  it('waits once the stop or the target was reached', () => {
    const f = rangeFilter(bars).donusler.find((x) => x.uyum)!, cut = bars.slice(0, f.i + 1), c = f.entry;
    const next = (low: number, high: number) => [...cut, { ...cut.at(-1)!, time: cut.length * 3600, open: c, close: c, low, high } as Bar];
    const lo = Math.min(f.stop, f.target), hi = Math.max(f.stop, f.target);
    expect(kuralDurumu('rngf', next(lo, c), ana(f.dir > 0)).karar).toBe('BEKLE');
    expect(kuralDurumu('rngf', next(c, hi), ana(f.dir > 0)).karar).toBe('BEKLE');
  });
  it('has no daily direction without enough history', () => { expect(anaYon([])).toBeNull(); expect(anaYon(bars.slice(0, 40))).toBeNull(); expect(anaYon(bars)).not.toBeNull(); });
});
