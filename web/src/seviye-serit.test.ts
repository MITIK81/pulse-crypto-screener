import { describe, expect, it } from 'vitest';
import { sadelestir, yakinlar, cizilecek } from './seviye-serit';

const l = (price: number, touches: number) => ({ price, touches, first: 0, last: 0 });
it('close levels become the one touched more, single touches are left out', () =>
  expect(sadelestir([l(100, 2), l(100.3, 5), l(103, 2), l(110, 1)], 1)).toEqual([{ price: 100.3, touches: 5 }, { price: 103, touches: 2 }]));
it('nearest first, and a level changes sides with the price', () => {
  const v = [90, 95, 98, 99, 101, 105].map((price) => ({ price, touches: 2 }));
  const a = yakinlar(v, 100);
  expect(a.destek.map((x) => x.price)).toEqual([99, 98, 95]);
  expect(a.direnc.map((x) => x.price)).toEqual([101, 105]);
  expect(yakinlar(v, 102).destek[0].price).toBe(101);
});

describe('lines drawn by themselves', () => {
  const L = (price: number) => ({ price, touches: 2 }), near = { destek: [L(99), L(95)], direnc: [L(101), L(105)] };
  it('are the nearest on each side, plus what was switched on, minus what was switched off', () => {
    expect([...cizilecek(near, new Set(), new Set())]).toEqual([99, 101]);
    expect([...cizilecek(near, new Set([105]), new Set([99]))]).toEqual([101, 105]);
    expect([...cizilecek({ destek: [], direnc: [] }, new Set(), new Set())]).toEqual([]);
  });
});
