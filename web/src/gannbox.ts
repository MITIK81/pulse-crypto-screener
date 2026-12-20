// "Gann kutusu (otomatik)" (17.12, user's request, as their friend draws it): when price closes beyond the last swing low
// (structure break down), the box is anchored at the swing high before that low and pulled down to the low (bear);
// mirrored for a break above the last swing high (bull: from the swing low before that high up to the high).
// Levels 0 / 1 / 3 / 3.5 of the box on BOTH axes: price (0 = anchor, 1 = the swing, 3 and 3.5 = targets beyond) and
// time (box width = candles anchor→swing, vertical lines at 1×, 3×, 3.5× from the anchor). Diagonal 0→1 extended.
// Pivots 5/5, used only from pivot+5 (no look-ahead).

import { atr, type Bar } from './indicators';

export const GANN_LEVELS = [0, 1, 3, 3.5];
/** soft extra levels (17.12, analyst's advice): 50% retest, 1.618 and 2 partial targets */
export const GANN_SOFT = [0.5, 1.618, 2];
export const GANN_HIT = [1.618, 2, 3, 3.5];
export interface GannBox { dir: 1 | -1; a: number; b: number; pa: number; pb: number; brk: number; invalid: boolean; price: (k: number) => number; time: (k: number) => number }
const K = 5;

export function gannBox(bars: Bar[]): GannBox | null { return gannBoxes(bars).at(-1) ?? null; }

/** every box, oldest first. Filters (17.12): leg ≥ 1.2 ATR, break close ≥ 0.1 ATR beyond the swing. */
export function gannBoxes(bars: Bar[]): GannBox[] {
  const n = bars.length;
  const hi: number[] = [], lo: number[] = [];
  for (let j = K; j < n - K; j++) {
    let h = true, l = true;
    for (let m = j - K; m <= j + K; m++) {
      if (m === j) continue;
      if (bars[m].high > bars[j].high || (m > j && bars[m].high === bars[j].high)) h = false;
      if (bars[m].low < bars[j].low || (m > j && bars[m].low === bars[j].low)) l = false;
    }
    if (h) hi.push(j);
    if (l) lo.push(j);
  }
  const a = atr(bars, 14), out: GannBox[] = [];
  const consider = (dir: 1 | -1, swing: number, anchors: number[]) => {
    const level = dir === -1 ? bars[swing].low : bars[swing].high;
    let brk = -1;
    for (let i = swing + K; i < n; i++) { const m = 0.1 * (a[i] ?? 0); if (dir === -1 ? bars[i].close < level - m : bars[i].close > level + m) { brk = i; break; } }
    if (brk < 0) return;
    const before = anchors.filter((a) => a < swing).at(-1);
    if (before === undefined) return;
    const pa = dir === -1 ? bars[before].high : bars[before].low, pb = level, w = swing - before;
    if (w < 2 || Math.abs(pb - pa) < 1.2 * (a[swing] ?? 0)) return;
    const invalid = bars.slice(brk + 1).some((b) => (dir === -1 ? b.close > pa : b.close < pa));
    out.push({ dir, a: before, b: swing, pa, pb, brk, invalid, price: (k) => pa + (pb - pa) * k, time: (k) => before + w * k });
  };
  for (const s of lo) consider(-1, s, hi);
  for (const s of hi) consider(1, s, lo);
  return out.sort((x, y) => x.brk - y.brk);
}

/** how far a box went after its break, in box units, before closing beyond 0 (within 3.5× the box width) */
export function gannReach(g: GannBox, bars: Bar[]): number | null {
  const end = Math.round(g.time(3.5));
  if (end >= bars.length) return null;
  let best = 1;
  for (let i = g.brk; i <= end; i++) {
    const b = bars[i], x = g.dir === -1 ? b.low : b.high;
    best = Math.max(best, (x - g.pa) / (g.pb - g.pa));
    if (g.dir === -1 ? b.close > g.pa : b.close < g.pa) break;
  }
  return best;
}
