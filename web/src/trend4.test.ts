import { describe, expect, it } from 'vitest';
import { alarmKind, alarmTarget } from './alarm-log';
import { alarmStudies } from './alarm-open';
import type { Bar } from './indicators';
import { donchian, emaSerit, gunIndeksi, ott, rangeFilter, sonSinyal } from './trend4';
import { T4, t4Baslik } from './trend4-alarm';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const seri = (n: number, sec = 3600): Bar[] => {
  let p = 100;
  return Array.from({ length: n }, (_, i) => { const open = p; p *= 1 + (rnd() - 0.5) * 0.02 + Math.sin(i / 60) * 0.003; return { time: i * sec, open, close: p, high: Math.max(open, p) * 1.003, low: Math.min(open, p) * 0.997, volume: 1 } as Bar; });
};

describe('four trend indicators', () => {
  const b = seri(900);
  it('never change the past', () => {
    for (const f of [rangeFilter, ott, emaSerit]) { const a = f(b), k = f(b.slice(0, 600)); expect(a.dir.slice(0, 600)).toEqual(k.dir); expect(a.line.slice(0, 600)).toEqual(k.line); expect(a.donusler.filter((d) => d.i < 600)).toEqual(k.donusler); expect(a.donusler.length).toBeGreaterThan(2); }
    const a = donchian(b), k = donchian(b.slice(0, 600));
    for (const key of ['puan', 'stop', 'yon'] as const) expect(a[key].slice(0, 600)).toEqual(k[key]);
  });
  it('signal only on the candle that turned, and only with EMA 50/200', () => {
    for (const [id, f] of [['rngf', rangeFilter], ['ott', ott], ['emas', emaSerit]] as const) {
      for (const d of f(b).donusler) expect(sonSinyal(id, b.slice(0, d.i + 1)) !== null).toBe(d.uyum);
      const d = f(b).donusler.find((x) => x.uyum && !f(b).donusler.some((y) => y.i === x.i + 1))!;
      expect(sonSinyal(id, b.slice(0, d.i + 2))).toBeNull();
      expect((d.target - d.entry) / (d.entry - d.stop)).toBeCloseTo(2);
    }
  });
  it('Donchian: all models long in a steady rise, none after the fall, and the stop only rises', () => {
    const up = Array.from({ length: 400 }, (_, i) => 100 + i), all = [...up, ...Array.from({ length: 300 }, (_, i) => 499 - i * 1.5)];
    const d = donchian(all.map((c, i) => ({ time: i * 86400, open: c, high: c, low: c, close: c, volume: 1 }) as Bar));
    expect([d.puan[399], d.olcek[399], d.yon[399]]).toEqual([9, 9, 1]);
    expect([d.puan[690], d.yon[690]]).toEqual([0, 0]);
    for (let i = 25; i < 400; i++) expect(d.stop[i]!).toBeGreaterThanOrEqual(d.stop[i - 1]!);
  });
  it('a chart candle sees only days that had closed', () => {
    const g = seri(5, 86400), h = seri(60, 3600);
    expect(gunIndeksi(h, g)[23]).toBe(-1); expect(gunIndeksi(h, g)[24]).toBe(0); expect(gunIndeksi(h, g)[48]).toBe(1);
  });
  it('alarm cards are recognised and open their own indicator', () => {
    for (const a of T4) for (const dir of [1, -1]) {
      const text = t4Baslik(a, 'SOLUSDT', dir);
      expect(alarmKind(text)).toBe(a.id); expect(alarmStudies(a.id)).toEqual([a.id]); expect(alarmTarget(text)).toEqual({ symbol: 'SOLUSDT', tf: a.tf });
    }
  });
});
