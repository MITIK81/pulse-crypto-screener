// Günlük hedef (16.12, user's request): today's result of the followed positions against a daily
// target and a daily loss limit, both in percent of the stake. A position counts for the day it
// closed (realized) or, while open, as unrealized. Pulse places no orders: these are the positions
// the user follows in the Fırsatlar view, sized at what the user says they trade with.

import type { Position } from './opportunity';

export interface DayResult {
  day: string;
  realized: number;
  unrealized: number;
  total: number;
  /** percent of the capital */
  pct: number;
  closed: number;
  wins: number;
  losses: number;
  open: number;
  state: 'hedef' | 'limit' | 'sürüyor';
}

export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** prices: the live price of each open position's pair. */
export function dayResult(positions: Position[], prices: Map<string, number>, capital: number, targetPct: number, maxLossPct: number, now = Date.now()): DayResult {
  const day = dayKey(now);
  let realized = 0, unrealized = 0, closed = 0, wins = 0, losses = 0, open = 0;
  for (const p of positions) {
    const stake = p.stake ?? capital;
    // only today's part of the move: from the day's reference price (the entry if opened today)
    const ref = p.dayRef && p.dayRef.day === day ? p.dayRef.price : p.entry;
    const move = (to: number) => ((to - ref) * p.dir / p.entry) * stake;
    if (p.status === 'açık') {
      const price = prices.get(p.symbol);
      if (!price) continue;
      open++;
      unrealized += move(price);
    } else if (p.closedAt && dayKey(p.closedAt) === day && p.exit !== undefined) {
      const v = move(p.exit);
      realized += v;
      closed++;
      if (v > 0) wins++; else if (v < 0) losses++;
    }
  }
  const total = realized + unrealized;
  const pct = capital > 0 ? (total / capital) * 100 : 0;
  // the limit is judged on what is already booked plus what is open: a deep open loss counts too
  const state = pct >= targetPct ? 'hedef' : pct <= -maxLossPct ? 'limit' : 'sürüyor';
  return { day, realized, unrealized, total, pct, closed, wins, losses, open, state };
}
