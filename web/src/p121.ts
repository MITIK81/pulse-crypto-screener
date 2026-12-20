// "121 formasyonu" (17.12, user's request; nxt2017 describes it as: X,A,B,C fixed → D; X→B and B→D nearly identical
// in price and time; 61.8/78.6 % retracement; buy zone at D (bull) / sell zone (bear). Stop and targets not given there,
// filled in here and must be measured). Our rules:
// Bull: X low, A high, B low retracing 0.618-0.786 of XA (so B > X), C high above B (≥ 0.5 of AB back up).
//   D = B + (B − X) in price, expected near t(B) + (t(B) − t(X)) in time → buy zone at D (rising, equal steps).
//   Entry: first candle after C whose low touches D (limit at D), within 1.5× the X→B duration after C; skipped if
//   price closed below D − stop distance first. Stop: D − 0.5 × |XB| (at least 1 ATR). Targets: 0.382 and 0.618 of
//   C→D back, then C. Bear mirrored. Pivots on 3 scales (3, 5, 8 bars each side), used only from pivot+k.

import { atr, ema, type Bar } from './indicators';

// v2 filters (17.12, analyst review): time BD 0.8-1.27× XB; D must stay inside C; confirmation candle at D (closes back
// on the trade side, in its direction) → entry at that close; trend: close on the EMA200 side; C→D leg not impulsive
// (no candle range > 2 ATR); stop structural: B ∓ 0.25 ATR; targets 0.618 of C→D, C, C + 0.272·C→D; H1 must be ≥ 1.5R.
import { fare, type RtSignal } from './rsitrend';

export interface P121 extends RtSignal { x: number; a: number; b: number; c: number; px: number; pa: number; pb: number; pc: number; d: number; td: number; k: number; bRet: number }

type Piv = { i: number; p: number; hi: boolean };
function rawPivots(bars: Bar[], k: number): Piv[] {
  const out: Piv[] = [];
  for (let j = k; j < bars.length - k; j++) {
    let h = true, l = true;
    for (let m = j - k; m <= j + k; m++) {
      if (m === j) continue;
      if (bars[m].high > bars[j].high || (m > j && bars[m].high === bars[j].high)) h = false;
      if (bars[m].low < bars[j].low || (m > j && bars[m].low === bars[j].low)) l = false;
    }
    if (h && !l) out.push({ i: j, p: bars[j].high, hi: true });
    else if (l && !h) out.push({ i: j, p: bars[j].low, hi: false });
  }
  return out;
}
/** alternate: keep the more extreme of consecutive same-side pivots; false = the list did not change */
function addPivot(z: Piv[], q: Piv): boolean {
  const t = z.at(-1);
  if (t && t.hi === q.hi) { if (q.hi ? q.p <= t.p : q.p >= t.p) return false; z[z.length - 1] = q; } else z.push(q);
  return true;
}
function pivots(bars: Bar[], k: number): Piv[] {
  const z: Piv[] = [];
  for (const q of rawPivots(bars, k)) addPivot(z, q);
  return z;
}

export function p121(bars: Bar[], look = 300): P121[] {
  const n = bars.length;
  if (n < 60) return [];
  const at = atr(bars, 14), ema200 = ema(bars.map((b) => b.close), 200), out: P121[] = [], seen = new Set<string>();
  for (const k of [3, 5, 8]) {
    // swings are added as they confirm, so X-A-B-C is what was known at C + k; a later, more extreme C only
    // takes over from its own confirmation on (18.12: it used to erase the earlier count backwards)
    const raw = rawPivots(bars, k), z: Piv[] = [];
    for (let j = 0; j < raw.length; j++) {
      if (!addPivot(z, raw[j]) || z.length < 4) continue;
      const [X, A, B, C] = z.slice(-4);
      let next = n;
      for (let m = j + 1; m < raw.length && raw[m].hi === C.hi; m++) if (C.hi ? raw[m].p > C.p : raw[m].p < C.p) { next = raw[m].i + k; break; }
      const dir: 1 | -1 = X.hi ? -1 : 1;
      const xa = Math.abs(A.p - X.p), ret = Math.abs(A.p - B.p) / xa;
      if (!(xa > 0) || ret < 0.618 || ret > 0.786) continue;
      if ((C.p - B.p) * dir < 0.5 * Math.abs(A.p - B.p)) continue;
      const d = B.p + (B.p - X.p), td = B.i + (B.i - X.i);
      if ((C.p - d) * dir <= 0) continue;
      const w = B.i - X.i, from = Math.max(C.i + k, B.i + Math.round(0.8 * w)), until = Math.min(n - 1, next - 1, B.i + Math.round(1.27 * w) + 2);
      if (from >= n || until < n - look || until < from) continue;
      let i = -1, touched = -1;
      for (let q = Math.max(C.i + 1, from - 0); q <= until; q++) {
        const bq = bars[q];
        if (q < from) { if (dir === 1 ? bq.low <= d : bq.high >= d) break; continue; }
        if (touched < 0 && (dir === 1 ? bq.low <= d : bq.high >= d)) touched = q;
        if (touched >= 0 && q - touched <= 2) {
          if ((dir === 1 ? bq.close < B.p : bq.close > B.p)) break;
          if (dir === 1 ? bq.close > d && bq.close > bq.open : bq.close < d && bq.close < bq.open) { i = q; break; }
        } else if (touched >= 0) break;
      }
      if (i < 0 || i < n - look) continue;
      const e200 = ema200[i];
      if (e200 == null || (bars[i].close - e200) * dir < 0) continue;
      if (bars.slice(C.i + 1, i + 1).some((b, m) => b.high - b.low > 2 * (at[C.i + 1 + m] ?? Infinity))) continue;
      const key = `${X.i}|${B.i}|${C.i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = bars[i].close, stop = B.p - dir * 0.25 * (at[i] ?? 0), R = (entry - stop) * dir, cd = Math.abs(C.p - d);
      const targets = [d + dir * 0.618 * cd, C.p, C.p + dir * 0.272 * cd];
      if (!(R > 0) || (targets[1] - entry) * dir < 1.5 * R) continue;
      const sig: P121 = { i, dir, entry, stop, targets, status: 'açık', x: X.i, a: A.i, b: B.i, c: C.i, px: X.p, pa: A.p, pb: B.p, pc: C.p, d, td, k, bRet: ret };
      fare(sig, bars, Math.min(n - 1, i + 48));
      out.push(sig);
    }
  }
  return out.sort((x, y) => x.i - y.i);
}

/** forming patterns: X,A,B,C done, D not touched yet (waiting zone) — for drawing the pending buy/sell zone */
export function p121Pending(bars: Bar[]): Omit<P121, 'i' | 'status'>[] {
  const n = bars.length, at = atr(bars, 14), out: Omit<P121, 'i' | 'status'>[] = [];
  for (const k of [3, 5, 8]) {
    const z = pivots(bars, k), j = z.length - 1;
    if (j < 3) continue;
    const [X, A, B, C] = [z[j - 3], z[j - 2], z[j - 1], z[j]];
    const dir: 1 | -1 = X.hi ? -1 : 1, xa = Math.abs(A.p - X.p), ret = Math.abs(A.p - B.p) / xa;
    if (!(xa > 0) || ret < 0.618 || ret > 0.786 || (C.p - B.p) * dir < 0.5 * Math.abs(A.p - B.p)) continue;
    const d = B.p + (B.p - X.p);
    if ((C.p - d) * dir <= 0 || C.i + k >= n || n - 1 > B.i + Math.round(1.27 * (B.i - X.i)) + 2) continue;
    if (bars.slice(C.i + 1).some((b) => (dir === 1 ? b.low <= d : b.high >= d))) continue;
    const cd = Math.abs(C.p - d), stop = B.p - dir * 0.25 * (at[n - 1] ?? 0);
    if ((C.p - d) * dir < 1.5 * (d - stop) * dir) continue;
    out.push({ dir, entry: d, stop, targets: [d + dir * 0.618 * cd, C.p, C.p + dir * 0.272 * cd], x: X.i, a: A.i, b: B.i, c: C.i, px: X.p, pa: A.p, pb: B.p, pc: C.p, d, td: B.i + (B.i - X.i), k, bRet: ret });
  }
  return out;
}
