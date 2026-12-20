// Destek / Direnç trade (16.12, user's request). Levels come from swing highs/lows (5 bars each
// side, known 5 bars late, so nothing repaints); pivots within 0.3 ATR of each other merge into one
// level, and its touch count is its strength. Only levels touched 2+ times are traded:
//   Sıçrama AL  : the candle dips into a support (low ≤ level + 0.2 ATR), closes above it, and is green
//   Sıçrama SAT : pokes into a resistance, closes below it, and is red
//   Kırılım AL  : first close more than 0.2 ATR above a resistance it was below 3 candles ago
//   Kırılım SAT : closes more than 0.2 ATR below a support
// Plan: entry = close; stop 0.5 ATR beyond the level (for a break: back on the other side);
// targets = the next levels in the trade's direction, filled up with 1R/2R/3R where there are none.
// The same level is not traded again within 10 bars.

import { atr } from './indicators';
import { fare, type RtBar, type RtSignal } from './rsitrend';

export interface SrLevel { price: number; touches: number; first: number; last: number }
export interface SrSignal extends RtSignal { kind: 'sıçrama' | 'kırılım'; level: number; touches: number }
export interface SrResult { levels: SrLevel[]; signals: SrSignal[] }

export const SR = { piv: 5, merge: 0.3, touch: 0.2, stop: 0.5, minTouches: 2, cooldown: 10 };

export function srTrade(bars: RtBar[]): SrResult {
  const n = bars.length, P = SR.piv;
  const a = atr(bars.map((b) => ({ ...b, time: 0, volume: 0 })) as never, 14) as Array<number | null>;
  const levels: SrLevel[] = [];
  const signals: SrSignal[] = [];
  const lastTraded = new Map<SrLevel, number>();
  const add = (price: number, i: number, w: number) => {
    const near = levels.find((l) => Math.abs(l.price - price) <= w * SR.merge);
    if (near) { near.price = (near.price * near.touches + price) / (near.touches + 1); near.touches++; near.last = i; }
    else levels.push({ price, touches: 1, first: i, last: i });
  };
  for (let i = 1; i < n; i++) {
    const w = a[i];
    // the swing P bars back is now known
    const k = i - P;
    if (k >= P && w) {
      let hi = true, lo = true;
      for (let j = k - P; j <= k + P; j++) {
        if (j === k) continue;
        // ties: an equal high/low before the pivot disqualifies it, one after it does not
        if (j < k ? bars[j].high >= bars[k].high : bars[j].high > bars[k].high) hi = false;
        if (j < k ? bars[j].low <= bars[k].low : bars[j].low < bars[k].low) lo = false;
      }
      if (hi) add(bars[k].high, k, w);
      if (lo) add(bars[k].low, k, w);
    }
    if (!w) continue;
    const b = bars[i], pc = bars[i - 1].close;
    for (const l of levels) {
      if (l.touches < SR.minTouches || l.last >= i - P) continue;
      if (i - (lastTraded.get(l) ?? -1e9) < SR.cooldown) continue;
      let dir: 1 | -1 | 0 = 0, kind: SrSignal['kind'] = 'sıçrama', stop = 0;
      if (pc > l.price && b.low <= l.price + SR.touch * w && b.close > l.price && b.close > b.open) { dir = 1; stop = l.price - SR.stop * w; }
      else if (pc < l.price && b.high >= l.price - SR.touch * w && b.close < l.price && b.close < b.open) { dir = -1; stop = l.price + SR.stop * w; }
      else if (pc <= l.price + SR.touch * w && b.close > l.price + SR.touch * w && bars[Math.max(0, i - 3)].close < l.price) { dir = 1; kind = 'kırılım'; stop = l.price - SR.stop * w; }
      else if (pc >= l.price - SR.touch * w && b.close < l.price - SR.touch * w && bars[Math.max(0, i - 3)].close > l.price) { dir = -1; kind = 'kırılım'; stop = l.price + SR.stop * w; }
      if (!dir) continue;
      const entry = b.close, R = Math.abs(entry - stop);
      if (!(R > 0) || (entry - stop) * dir <= 0) continue;
      // next levels the trade's way, at least 0.5R out, then R multiples beyond the last one
      const ahead = levels.filter((o) => o !== l && o.touches >= SR.minTouches && (o.price - entry) * dir >= 0.5 * R)
        .map((o) => o.price).sort((x, y) => (x - y) * dir);
      const targets = ahead.slice(0, 3);
      for (let m = 1; targets.length < 3; m++) {
        const t = entry + dir * m * R;
        if (!targets.length || (t - targets.at(-1)!) * dir > 0) targets.push(t);
      }
      signals.push({ i, dir, entry, stop, targets, status: 'açık', kind, level: l.price, touches: l.touches });
      lastTraded.set(l, i);
      break; // one signal per candle
    }
  }
  for (const s of signals) fare(s, bars, n - 1);
  return { levels, signals };
}
