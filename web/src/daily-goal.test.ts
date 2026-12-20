import { describe, expect, it } from 'vitest';
import { dayResult } from './daily-goal';
import type { Position } from './opportunity';

const now = new Date(2026, 11, 16, 15, 0).getTime();
const base = (o: Partial<Position>): Position => ({ id: 'x', symbol: 'AUSDT', tf: '1h', dir: 1, entry: 100, stop: 95, stop0: 95, targets: [105], hit: [false], at: now, status: 'açık', ...o });

describe('günlük hedef', () => {
  it('adds today\'s closed trades and the open ones, against target and limit', () => {
    const ps = [
      base({ id: 'a', status: 'hedef', exit: 105, closedAt: now - 3600_000, stake: 1100 }),
      base({ id: 'b', status: 'stop', exit: 98, closedAt: now - 1800_000, stake: 1100 }),
      base({ id: 'c', symbol: 'BUSDT', entry: 50, stake: 1100 }),
      // yesterday: not counted
      base({ id: 'd', status: 'stop', exit: 90, closedAt: now - 2 * 86_400_000, stake: 1100 }),
    ];
    const r = dayResult(ps, new Map([['BUSDT', 50.5]]), 1100, 2, 2, now);
    expect(r.closed).toBe(2);
    expect(r.wins).toBe(1);
    expect(r.realized).toBeCloseTo(55 - 22);
    expect(r.unrealized).toBeCloseTo(11);
    expect(r.pct).toBeCloseTo(4);
    expect(r.state).toBe('hedef');
  });
  it('an older position counts only from today\'s reference price', () => {
    const p = base({ symbol: 'BTCUSDT', entry: 50_751.5, stake: 1100, dayRef: { day: '2026-12-16', price: 45_000 } });
    const r = dayResult([p], new Map([['BTCUSDT', 45_450]]), 1100, 2, 2, now);
    expect(r.unrealized).toBeCloseTo((450 / 50_751.5) * 1100);
    expect(r.state).toBe('sürüyor');
  });
  it('hits the loss limit', () => {
    const r = dayResult([base({ status: 'stop', exit: 97, closedAt: now })], new Map(), 1100, 2, 2, now);
    expect(r.state).toBe('limit');
  });
});
