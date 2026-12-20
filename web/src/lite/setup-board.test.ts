import { describe, expect, it } from 'vitest';
import { summarize, toJournal } from './setup-board';

const H = 3_600_000;
const times = Array.from({ length: 10 }, (_, i) => i * H);
const trade = (r: number, open = false) => ({ dir: 1, entryIndex: 2, exitIndex: 6, entry: 100, stop: 98, target: 106, r, open });

describe('yerel setup günlüğü', () => {
  it('names the outcome from the result in R', () => {
    expect(toJournal(trade(2.9), 'X', '1h', H, times, 1).status).toBe('WON');
    expect(toJournal(trade(-1.05), 'X', '1h', H, times, 1).status).toBe('LOST');
    expect(toJournal(trade(0.4), 'X', '1h', H, times, 1).status).toBe('TIMEOUT');
    const o = toJournal(trade(0, true), 'X', '1h', H, times, 1);
    expect(o).toMatchObject({ status: 'OPEN', resultR: null, closedAt: null });
    expect(o.openedAt).toBe(new Date(3 * H).toISOString());
  });
  it('sums trades, wins and R per timeframe', () => {
    const rows = [toJournal(trade(3), 'X', '1h', H, times, 1), toJournal(trade(-1), 'Y', '1h', H, times, 2)];
    expect(summarize(rows).find((s) => s.timeframe === '1h')).toEqual({ timeframe: '1h', trades: 2, wins: 1, netR: 2 });
  });
});
