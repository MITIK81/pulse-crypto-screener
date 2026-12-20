import { describe, expect, it } from 'vitest';
import { teknikYorum } from './yorum';

const make = (step: number, n = 260) => {
  let x = 100;
  return Array.from({ length: n }, (_, i) => {
    const o = x;
    x += step + (i % 3 === 0 ? -0.3 : 0.2);
    return { time: i * 3600, open: o, high: Math.max(o, x) + 0.3, low: Math.min(o, x) - 0.3, close: x, volume: 1000 + (i % 5) * 100 };
  });
};

describe('teknik yorum', () => {
  it('describes an uptrend and flags nothing against a long with BTC agreeing', () => {
    const t = teknikYorum(make(0.4), { dir: 1, btc: 1 });
    expect(t).toContain('Trend yukarı');
    expect(t).toContain('BTC trendi aynı yönde');
    expect(t).toContain('Yatırım tavsiyesi değildir');
  });
  it('warns when the setup runs against the coin trend and BTC', () => {
    const t = teknikYorum(make(0.4), { dir: -1, btc: 1 });
    expect(t).toContain('Dikkat:');
    expect(t).toContain('trendine karşı');
    expect(t).toContain('BTC ters yönde');
  });
  it('stays quiet on too little history', () => {
    expect(teknikYorum(make(0.4, 30), { dir: 1 })).toBe('');
  });
});
