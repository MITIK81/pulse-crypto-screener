import { expect, it } from 'vitest';
import { binanceHtml, binanceSatirlari } from './binance-satir';
import { zikzak } from './evre';

const row = { price: 100, funding: 0.05, oi: 5e9, oiCh15m: -2, vol24h: 1e10 };
const pt = (value: number) => [{ time: 1, value }];

it('puts the Binance figures into plain words', () => {
  const s = binanceSatirlari(row, 100.01, { openInterest: [], longShortAccounts: pt(2.36), longShortTop: pt(0.8), takerBuySell: pt(0.9), funding: [] } as never);
  expect(s.map((x) => x.note)).toEqual(['long kalabalık', 'pozisyon kapanıyor', '', 'fiyatla aynı', 'long kalabalık', 'short tarafında', 'satıcı baskın']);
  expect(s[4].value).toBe('2.36 · %70');
});

it('shows a dash, never NaN, before the data is there', () => {
  expect(binanceHtml(binanceSatirlari({ ...row, funding: null, oiCh15m: null }, undefined, null))).not.toMatch(/NaN|undefined|null/);
});

it('a zigzag goes top, bottom, top: of two tops in a row the higher stays', () => {
  const z = zikzak([{ i: 1, p: 10, hi: true }, { i: 3, p: 12, hi: true }, { i: 5, p: 6, hi: false }, { i: 7, p: 7, hi: false }, { i: 9, p: 11, hi: true }]);
  expect(z.map((q) => q.i)).toEqual([3, 5, 9]);
});
