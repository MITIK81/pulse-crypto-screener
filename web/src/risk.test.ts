import { describe, expect, it } from 'vitest';
import { riskFor } from './risk';
import type { SymbolMetrics } from './types';

const row = (o: Partial<SymbolMetrics> = {}): SymbolMetrics => ({
  symbol: 'XUSDT', price: 10, ch1m: 0, ch5m: 0.1, ch15m: 0, ch1h: 0, ch24h: 1, high24h: null, low24h: null,
  vol24h: 500_000_000, surge: null, natr: 1, funding: 0.01, nextFunding: null, oi: null, oiCh15m: 0.5, liq5m: 0, ...o,
});

describe('risk uyarıları', () => {
  it('a calm market is low risk', () => {
    expect(riskFor(1, row())).toMatchObject({ level: 'Düşük', points: 0 });
  });
  it('crowded funding counts against the side that pays it', () => {
    expect(riskFor(1, row({ funding: 0.1 })).warnings[0].key).toBe('fund');
    expect(riskFor(-1, row({ funding: 0.1 })).warnings[0].key).toBe('squeeze');
  });
  it('a late long after a big run, with a tight stop, is high risk', () => {
    const r = riskFor(1, row({ ch24h: 22, natr: 2 }), 0.5);
    expect(r.warnings.map((w) => w.key)).toEqual(expect.arrayContaining(['late', 'tight']));
    expect(r.level).toBe('Yüksek');
  });
  it('funding soon and thin volume', () => {
    const now = 1_000_000;
    const r = riskFor(-1, row({ nextFunding: now + 10 * 60_000, vol24h: 5_000_000 }), null, now);
    expect(r.warnings.map((w) => w.key).sort()).toEqual(['fundSoon', 'thin']);
    expect(r.level).toBe('Orta');
  });
});
