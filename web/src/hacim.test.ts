import { expect, it } from 'vitest';
import { baski, hacimDurum, hacimOlay, hacimRenk, pencere } from './hacim';
import type { CandleDto } from './types';

const make = (v: number[], sec = 14_400): CandleDto[] => v.map((volume, i) => ({ time: i * sec, open: 1, high: 1, low: 1, close: 1, volume }));
const flat = (n: number, v: number) => Array<number>(n).fill(v);
const S = 14_400;

it('sees volume grow, dry up and stay', () => {
  expect(hacimDurum(make([...flat(95, 10), ...flat(5, 20)]), S, 100 * S)).toMatchObject({ hiz: 1, hizYon: 1, toplamYon: 1, canli: null, saatine: false });
  expect(hacimDurum(make([...flat(95, 10), ...flat(5, 5)]), S, 100 * S)).toMatchObject({ hiz: -0.5, hizYon: -1, toplamYon: -1 });
  expect(hacimDurum(make(flat(100, 10)), S, 100 * S)).toMatchObject({ hizYon: 0, toplam: 0, toplamYon: 0, sure: 604_800 });
});
it('does not take the candle still open for a fall, only for its pace', () => {
  const b = make([...flat(60, 10), 5]), d = hacimDurum(b, S, 60 * S + S / 2)!;
  expect(d.hizYon).toBe(0);
  expect(d.canli).toBeCloseTo(1);
  expect(hacimRenk(b, S, 60 * S + S / 2).at(-1)).toBe(0);
});
it('does not take the busy hours of every day for growth', () => {
  const day = Array.from({ length: 24 }, (_, h) => (h >= 13 && h < 18 ? 50 : 10)), v = [...Array(5).fill(day).flat(), ...day.slice(0, 18)] as number[];
  expect(hacimDurum(make(v, 3600), 3600, v.length * 3600)).toMatchObject({ hizYon: 0, saatine: true });
  expect(hacimRenk(make(v, 3600), 3600, 1e9).at(-1)).toBe(0);
});
it('gives the total its span by timeframe and shortens it when the history is short', () => {
  expect([60, 300, 3600, 14_400, 86_400].map(pencere)).toEqual([60, 288, 24, 42, 30]);
  expect(hacimDurum(make(flat(40, 1)), S, 40 * S)!.sure).toBe(20 * S);
  expect(hacimDurum(make(flat(20, 1)), S, 0)).toBeNull();
});
it('colours and marks a candle by what was known at that candle', () => {
  const v = [...flat(30, 10), ...flat(5, 30), ...flat(25, 10), ...flat(5, 2)], all = hacimRenk(make(v), S, 1e9);
  expect(all[34]).toBe(1); expect(all.at(-1)).toBe(-1);
  expect(hacimRenk(make(v.slice(0, 35)), S, 1e9)).toEqual(all.slice(0, 35));
  const b = make(flat(40, 10)).map((x) => ({ ...x, high: 1.1, low: 0.9 }));
  b[30].volume = 25;
  b[35] = { ...b[35], close: 1.5, high: 1.6, volume: 5 };
  expect(hacimOlay(b, S, 1e9)).toEqual([{ i: 30, tur: 'emek', dir: 0, kat: 2.5 }, { i: 35, tur: 'kirilim', dir: 1, kat: 0.5 }]);
  expect(hacimOlay(b.slice(0, 36), S, 1e9)).toHaveLength(2);
});
it('says when the buyers pushed for nothing, and is silent without that data', () => {
  const b = make(flat(10, 10)).map((x) => ({ ...x, buy: 7 }));
  expect(baski(b, S, 1e9)).toMatchObject({ pay: expect.closeTo(0.4), bos: 1 });
  expect(baski(make(flat(10, 10)), S, 1e9)).toBeNull();
});
