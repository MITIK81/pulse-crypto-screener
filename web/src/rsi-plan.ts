// RSI plan (19.12, user's rules): direction from RSI 14 of the 4h candle (above 50 = long only, below 50 = short only);
// entry on the 2h chart when RSI 7 crosses RSI 14 in that direction. Stop = 10-candle swing ∓ 0.25 ATR, 1R takes half and moves
// the stop to entry, 2R closes the rest, a 4h direction flip or 60 candles close the trade. Cost = 0.14% round trip of the entry.
// Simulated on closed candles only; a candle that touches both stop and target counts as the stop (conservative).

import { atr, rsi, type Bar } from './indicators';

export const PLAN = { up: 14_400, alt: 7_200, mid: 50, swing: 10, stopAtr: 0.25, maxBars: 60, cost: 0.0014 } as const;

export interface PlanTrade {
  dir: 1 | -1;
  entryIdx: number;
  exitIdx: number;
  entry: number;
  stop: number;
  r: number;
  outcome: 'stop' | 'hedef' | 'yon' | 'zaman';
  /** R after the round-trip cost */
  netR: number;
}

/** For each 2h candle index, the direction of the last closed 4h candle's RSI 14 (1 above 50, -1 below, 0 unknown). */
export function ustYonler(bars2h: Bar[], bars4h: Bar[]): number[] {
  const r4 = rsi(bars4h.map((b) => b.close), 14);
  const out: number[] = new Array(bars2h.length).fill(0);
  let j = -1;
  for (let i = 0; i < bars2h.length; i++) {
    const close = bars2h[i].time + PLAN.alt;
    while (j + 1 < bars4h.length && bars4h[j + 1].time + PLAN.up <= close) j++;
    const v = j >= 0 ? r4[j] : null;
    out[i] = v === null || v === undefined ? 0 : v > PLAN.mid ? 1 : v < PLAN.mid ? -1 : 0;
  }
  return out;
}

/** filtre = false drops the 4h direction (comparison only) */
export function rsiPlanTrades(bars2h: Bar[], bars4h: Bar[], filtre = true): PlanTrade[] {
  const n = bars2h.length, closes = bars2h.map((b) => b.close);
  const r14 = rsi(closes, 14), r7 = rsi(closes, 7), a = atr(bars2h, 14), yon = ustYonler(bars2h, bars4h);
  const trades: PlanTrade[] = [];
  let i = PLAN.swing + 1;
  while (i < n) {
    const d = yon[i];
    const p7 = r7[i - 1], p14 = r14[i - 1], c7 = r7[i], c14 = r14[i], av = a[i];
    const longCross = p7 !== null && p14 !== null && c7 !== null && c14 !== null && p7 <= p14 && c7 > c14;
    const shortCross = p7 !== null && p14 !== null && c7 !== null && c14 !== null && p7 >= p14 && c7 < c14;
    const dir: 1 | -1 | 0 = !filtre ? (longCross ? 1 : shortCross ? -1 : 0) : d === 1 && longCross ? 1 : d === -1 && shortCross ? -1 : 0;
    if (!dir || av === null || av === undefined || av <= 0) { i++; continue; }

    const entry = closes[i];
    let lows = Infinity, highs = -Infinity;
    for (let k = i - PLAN.swing + 1; k <= i; k++) { lows = Math.min(lows, bars2h[k].low); highs = Math.max(highs, bars2h[k].high); }
    const stop0 = dir > 0 ? lows - PLAN.stopAtr * av : highs + PLAN.stopAtr * av;
    const r = Math.abs(entry - stop0);
    if (!(r > 0)) { i++; continue; }

    let stop = stop0, half = false, gross = 0, rem = 1, outcome: PlanTrade['outcome'] = 'zaman', exit = Math.min(n - 1, i + PLAN.maxBars), exitPrice = closes[exit];
    const R = (p: number) => ((p - entry) * dir) / r;
    for (let j = i + 1; j <= Math.min(n - 1, i + PLAN.maxBars); j++) {
      const b = bars2h[j];
      const hitStop = dir > 0 ? b.low <= stop : b.high >= stop;
      if (hitStop) { gross += rem * R(stop); rem = 0; outcome = 'stop'; exit = j; exitPrice = stop; break; }
      const target2 = dir > 0 ? b.high >= entry + 2 * r : b.low <= entry - 2 * r;
      if (target2) { gross += rem * 2; rem = 0; outcome = 'hedef'; exit = j; exitPrice = dir > 0 ? entry + 2 * r : entry - 2 * r; break; }
      if (!half && (dir > 0 ? b.high >= entry + r : b.low <= entry - r)) {
        gross += 0.5; rem = 0.5; half = true; stop = entry;
      }
      if (filtre && yon[j] !== dir) { gross += rem * R(b.close); rem = 0; outcome = 'yon'; exit = j; exitPrice = b.close; break; }
    }
    if (rem > 0) { gross += rem * R(exitPrice); }
    const costR = (PLAN.cost * entry) / r;
    trades.push({ dir, entryIdx: i, exitIdx: exit, entry, stop: stop0, r, outcome, netR: gross - costR });
    i = Math.max(exit, i) + 1;
  }
  return trades;
}
