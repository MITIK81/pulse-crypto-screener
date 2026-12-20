import { describe, expect, it } from 'vitest';
import { addTrade, imbalances, rowStep, type FpCandle } from './footprint';

describe('ayak izi', () => {
  it('round row steps', () => {
    expect(rowStep(120)).toBe(10);
    expect(rowStep(0.05)).toBe(0.005);
    expect(rowStep(300)).toBe(20);
  });
  it('bins trades per candle and row, buys and sells apart', () => {
    const cs = new Map<number, FpCandle>();
    addTrade(cs, { t: 1_000_000, price: 105, usdt: 50, buy: true }, 60, 10);
    addTrade(cs, { t: 1_010_000, price: 109, usdt: 20, buy: false }, 60, 10);
    addTrade(cs, { t: 1_090_000, price: 95, usdt: 5, buy: true }, 60, 10);
    expect(cs.size).toBe(2);
    const c = cs.get(960)!;
    expect(c.rows.get(100)).toMatchObject({ buy: 50, sell: 20 });
    expect(c.buy - c.sell).toBe(30);
  });
  it('diagonal imbalance', () => {
    const cs = new Map<number, FpCandle>();
    addTrade(cs, { t: 0, price: 100, usdt: 10, buy: false }, 60, 10);
    addTrade(cs, { t: 0, price: 110, usdt: 40, buy: true }, 60, 10);
    expect(imbalances(cs.get(0)!, 10).get(110)).toBe('buy');
  });
});
