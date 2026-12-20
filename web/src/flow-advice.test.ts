import { describe, expect, it } from 'vitest';
import { adviseFlow } from './flow-advice';
type Bar = { time: number; close: number };

const H = 3_600_000;
const bars = (from: number, to: number): Bar[] =>
  Array.from({ length: 30 }, (_, i) => { const c = from + ((to - from) * i) / 29; return { time: i * H, open: c, high: c, low: c, close: c, volume: 1 }; });
const series = (from: number, to: number) => Array.from({ length: 30 }, (_, i) => ({ time: i * H, value: from + ((to - from) * i) / 29 }));
const all = new Set(['oi', 'ls', 'taker', 'fund']);

describe('pozisyonlanma kartı', () => {
  it('price and OI rising with buyers in charge says ALABİLİRSİN', () => {
    const a = adviseFlow(bars(100, 110), { openInterest: series(1e9, 1.2e9), longShortAccounts: series(1.2, 1.2), longShortTop: series(1.2, 1.2), takerBuySell: series(1.2, 1.2), funding: [{ time: 0, value: 0.01 }] }, all)!;
    expect(a.verdict).toBe('AL');
    expect(a.rows.find((r) => r.id === 'oi')!.text).toContain('GÜÇLÜ YÜKSELİŞ');
  });
  it('price up while OI falls is a weak rise and waits', () => {
    const a = adviseFlow(bars(100, 110), { openInterest: series(1.2e9, 1e9), longShortAccounts: [], longShortTop: [], takerBuySell: [], funding: [] }, new Set(['oi']))!;
    expect(a.verdict).toBe('BEKLE');
    expect(a.rows[0].warn).toBe(true);
  });
  it('falling price, rising OI and sellers says SATABİLİRSİN', () => {
    const a = adviseFlow(bars(110, 100), { openInterest: series(1e9, 1.2e9), longShortAccounts: series(1.3, 1.3), longShortTop: series(1.3, 1.3), takerBuySell: series(0.8, 0.8), funding: [{ time: 0, value: 0.01 }] }, all)!;
    expect(a.verdict).toBe('SAT');
  });
  it('extreme funding against the move is a conflict and waits', () => {
    const a = adviseFlow(bars(100, 110), { openInterest: series(1e9, 1.2e9), longShortAccounts: series(1.2, 1.2), longShortTop: series(1.2, 1.2), takerBuySell: series(1.2, 1.2), funding: [{ time: 0, value: 0.08 }] }, all)!;
    expect(a.verdict).toBe('BEKLE');
  });
});
