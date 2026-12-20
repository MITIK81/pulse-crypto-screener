import { describe, expect, it } from 'vitest';
import { fromTape, outcomeStats } from './signal-log';

describe('yerel sinyal kaydı', () => {
  it('maps tape kinds to signal types and directions', () => {
    expect(fromTape({ kind: 'LIQ_LONGS', symbol: 'BTCUSDT', time: 1, price: 100, value: 2e5 }, 1)).toMatchObject({ type: 'LIQUIDATIONS', direction: -1 });
    expect(fromTape({ kind: 'DUMP_5M', symbol: 'BTCUSDT', time: 1, price: 100, value: -3 }, 1)).toMatchObject({ type: 'DUMP', direction: -1, value: 3 });
  });
  it('averages measured outcomes per kind inside the period', () => {
    const now = 10 * 86_400_000;
    const s = (ret: number | null, time = now - 1000) => ({ ...fromTape({ kind: 'PUMP_5M', symbol: 'X', time, price: 1, value: 2 }, time)!, ret5m: ret });
    const stats = outcomeStats([s(1), s(-1), s(2), s(null), s(5, now - 9 * 86_400_000)], 7, now);
    expect(stats).toHaveLength(1);
    expect(stats[0].horizons[0]).toMatchObject({ n: 3, avg: 2 / 3 });
    expect(stats[0].horizons[0].upShare).toBeCloseTo(2 / 3);
  });
});
