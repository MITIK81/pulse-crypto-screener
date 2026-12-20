import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { bosSatir, ekle, kapanmis, rsi2Giris, rsiCikis, sonucR, ucluTetik, type Sinyal } from './olcum';

const bar = (time: number, open: number, high: number, low: number, close: number) => ({ time, open, high, low, close, volume: 1 }) as Bar;
/** a repeatable random walk with waves, so that every rule fires */
function walk(n: number, sec: number, seed = 7, wave = 35): Bar[] {
  let x = seed, p = 100;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, (_, i) => {
    const o = p; p = Math.max(5, p * (1 + (rnd() - 0.5) * 0.02 + Math.sin(i / wave) * 0.004));
    return bar(i * sec, o, Math.max(o, p) * 1.002, Math.min(o, p) * 0.998, p);
  });
}
/** 5m candles gathered into a higher timeframe */
const group = (b: Bar[], k: number): Bar[] => Array.from({ length: Math.floor(b.length / k) }, (_, i) => {
  const g = b.slice(i * k, i * k + k);
  return bar(Number(g[0].time), g[0].open, Math.max(...g.map((q) => q.high)), Math.min(...g.map((q) => q.low)), g.at(-1)!.close);
});

describe('sonucR', () => {
  const s: Sinyal = { i: 0, dir: 1, entry: 100, stop: 90, target: 120 }, cost = 0.014;
  const first = bar(0, 100, 130, 80, 100);
  it('target pays 2R less costs, and the signal candle itself does not count', () => expect(sonucR(s, [first, bar(1, 100, 121, 99, 120)], 5)).toBeCloseTo(2 - cost));
  it('a candle touching both is a stop', () => expect(sonucR(s, [first, bar(1, 100, 121, 89, 120)], 5)).toBeCloseTo(-1 - cost));
  it('closes at the last allowed candle', () => expect(sonucR(s, [first, bar(1, 100, 106, 99, 105)], 1)).toBeCloseTo(0.5 - cost));
  it('an unfinished trade is not counted', () => expect(sonucR(s, [first, bar(1, 100, 106, 99, 105)], 5)).toBeNull());
  it('a short is the mirror', () => expect(sonucR({ i: 0, dir: -1, entry: 100, stop: 110, target: 80 }, [first, bar(1, 100, 101, 79, 80)], 5)).toBeCloseTo(2 - cost));
});

it('kapanmis gives only higher candles that are closed', () => {
  const b = walk(7, 300), h = group(walk(6, 300), 3);
  expect(kapanmis(b, 300, h, 900)).toEqual([-1, -1, 0, 0, 0, 1, 1]);
});

describe('signals do not look ahead', () => {
  const b = walk(3000, 3600), btc = walk(3000, 3600, 99);
  it('RSI exit', () => {
    const all = rsiCikis(b, btc, 3600);
    expect(all.length).toBeGreaterThan(5);
    for (const s of all) expect(rsiCikis(b.slice(0, s.i + 1), btc.slice(0, s.i + 1), 3600).at(-1)).toEqual(s);
  });
  it('RSI-2', () => {
    const all = rsi2Giris(b);
    expect(all.length).toBeGreaterThan(5);
    for (const s of all.slice(0, 40)) expect(rsi2Giris(b.slice(0, s.i + 1)).at(-1)).toEqual(s);
  });
  it('triple trigger', () => {
    // a slow trend that 1h and 15m follow, with dips deep enough to turn 5m and back
      let p = 100;
      const e = Array.from({ length: 9000 }, (_, i) => {
        const o = p; p *= 1 + Math.sin(i / 400) * 0.0012 + Math.sin(i / 9) * 0.0022;
        return bar(i * 300, o, Math.max(o, p) * 1.0005, Math.min(o, p) * 0.9995, p);
      });
      const all = ucluTetik(group(e, 12), group(e, 3), e);
    expect(all.length).toBeGreaterThan(0);
    for (const s of all.slice(0, 20)) {
      const cut = e.slice(0, s.i + 1);
      expect(ucluTetik(group(cut, 12), group(cut, 3), cut).at(-1)).toEqual(s);
    }
  });
});

it('ekle splits by direction and by age', () => {
  const row = bosSatir(), b = walk(3000, 3600);
  ekle(row, rsi2Giris(b), b, 24, 200);
  expect(row.al[0] + row.sat[0]).toBe(row.n);
  expect(row.ilk[0] + row.son[0]).toBe(row.n);
  expect(row.al[1] + row.sat[1]).toBeCloseTo(row.sum);
});
