import { describe, expect, it } from 'vitest';
import type { Bar } from './indicators';
import { paraAkisi, paraText } from './para-akisi';

/** 300 ordinary candles, then 12 with a steady drift and one-sided market orders */
function path(step: number, buyShare: number, known = true): Bar[] {
  let c = 100;
  return Array.from({ length: 312 }, (_, i) => {
    const late = i >= 300, o = c;
    c += late ? step : Math.sin(i * 1.7) * 0.3;
    const b: Bar = { time: i * 3600, open: o, high: Math.max(o, c) + 0.2, low: Math.min(o, c) - 0.2, close: c, volume: 1e6 };
    return known ? { ...b, buy: 1e6 * (late ? buyShare : 0.5 + Math.sin(i * 2.3) * 0.05) } : b;
  });
}

describe('money against price', () => {
  it('rings when buyers pay and the price falls', () => {
    const r = paraAkisi(path(-0.4, 0.62));
    expect(r.last?.div).toBe(1);
    expect(r.signals.at(-1)?.dir).toBe(1);
    expect(paraText(r.last!)).toContain('fiyat iniyor');
  });
  it('rings the other way when sellers hit and the price climbs', () => {
    expect(paraAkisi(path(0.4, 0.38)).last?.div).toBe(-1);
  });
  it('stays quiet when both go the same way', () => {
    const r = paraAkisi(path(0.4, 0.62));
    expect(r.last?.div).toBe(0);
    expect(paraText(r.last!)).toContain('uyumlu');
  });
  it('says nothing without buyer figures', () => {
    expect(paraAkisi(path(-0.4, 0.62, false))).toEqual({ last: null, signals: [] });
  });
  it('does not change a past signal when candles are added', () => {
    const all = path(-0.4, 0.62), s = paraAkisi(all).signals.at(-1)!;
    expect(paraAkisi(all.slice(0, s.i + 1)).signals.at(-1)).toEqual(s);
  });
});
