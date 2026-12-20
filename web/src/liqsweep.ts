// "Lik. süpürme · Model 3" indicator (17.12, user's request): dip/tepe entries from the Model 3 liquidation map.
// Zones: the heaviest Model 3 long cluster below the price and short cluster above it (map built on the candles
// BEFORE the signal candle, so no look-ahead). LONG when a candle wicks into the long zone (sweeps those longs) and
// closes back above it on above-average volume; SHORT the mirror at the short zone. Entry = close, stop = wick tip
// ∓ 0.25 ATR (outside the cluster), H1 = 1R, H2 = nearest opposite cluster (else 2R), H3 = heaviest opposite cluster
// (else 3R). Outcome with rsitrend.fare(). `measure` turns the signals into R after costs for the "Ölç" button.

import { atr, type Bar } from './indicators';
import { biggest, liqMap, topClusters, type LiqMap } from './liqmap';
import { fare, type RtSignal } from './rsitrend';

export const LQSW = { look: 300, wickAtr: 0.25, volMult: 1.2, stopAtr: 0.25, maxBars: 48, cost: 0.0014 };

export interface SweepSignal extends RtSignal { zone: number }
export interface SweepResult { signals: SweepSignal[]; longZone: number | null; shortZone: number | null; map: LiqMap | null }

export function liqSweep(bars: Bar[], look = LQSW.look): SweepResult {
  const n = bars.length;
  const empty: SweepResult = { signals: [], longZone: null, shortZone: null, map: null };
  if (n < 160) return empty;
  const a = atr(bars, 14);
  const vols = bars.map((b) => b.volume);
  const signals: SweepSignal[] = [];
  let lastSig = -99;
  for (let i = Math.max(150, n - look); i < n; i++) {
    const b = bars[i], at = a[i] ?? 0;
    if (!at || i - lastSig < 5) continue;
    const lowWick = Math.min(b.open, b.close) - b.low, highWick = b.high - Math.max(b.open, b.close);
    if (lowWick < LQSW.wickAtr * at && highWick < LQSW.wickAtr * at) continue; // no sweep-like wick: skip the costly map
    const avg = vols.slice(Math.max(0, i - 20), i).reduce((s, v) => s + v, 0) / Math.min(20, i);
    if (!(b.volume > LQSW.volMult * avg)) continue;
    const m = liqMap(bars.slice(Math.max(0, i - 400), i), 120, 3);
    if (!m) continue;
    const L = biggest(m, 'long'), S = biggest(m, 'short');
    let dir: 1 | -1 | 0 = 0, zone = 0;
    if (L && lowWick >= LQSW.wickAtr * at && b.low <= L.price && b.close > L.price) { dir = 1; zone = L.price; }
    else if (S && highWick >= LQSW.wickAtr * at && b.high >= S.price && b.close < S.price) { dir = -1; zone = S.price; }
    if (!dir) continue;
    const entry = b.close;
    const stop = dir === 1 ? b.low - LQSW.stopAtr * at : b.high + LQSW.stopAtr * at;
    const R = Math.abs(entry - stop);
    const opp = topClusters(m, dir === 1 ? 'short' : 'long', 3).map((c) => c.price).filter((p) => (p - entry) * dir > R * 1.05).sort((x, y) => (x - y) * dir);
    const far = (dir === 1 ? S : L)?.price;
    const h2 = opp[0] ?? entry + dir * 2 * R;
    const h3c = far !== undefined && (far - h2) * dir > 0 ? far : opp[1];
    const h3 = h3c !== undefined && (h3c - h2) * dir > 0 ? h3c : h2 + dir * R;
    const sig: SweepSignal = { i, dir, entry, stop, targets: [entry + dir * R, h2, h3], status: 'açık', zone };
    fare(sig, bars, Math.min(n - 1, i + LQSW.maxBars));
    signals.push(sig);
    lastSig = i;
  }
  const map = liqMap(bars.slice(-400), 120, 3);
  return { signals, longZone: map ? biggest(map, 'long')?.price ?? null : null, shortZone: map ? biggest(map, 'short')?.price ?? null : null, map };
}

/** R of a finished signal after costs. Position in thirds: one third closes at each target, after H1 the stop of the
 *  rest moves to the entry; what is left after maxBars closes at that bar. Still running → null (not counted).
 *  Walked here bar by bar (18.12): `status` from fare() keeps the first stop, so it credited H2/H3 reached only
 *  after the price had already come back to the entry. Stop before target when one bar touches both. */
export function signalR(s: RtSignal, bars: Bar[]): number | null {
  const R = Math.abs(s.entry - s.stop);
  if (!R) return null;
  const cost = (s.entry * LQSW.cost) / R, total = s.targets.length;
  const end = s.i + LQSW.maxBars;
  let hit = 0, got = 0;
  for (let j = s.i + 1; j <= end && j < bars.length; j++) {
    const b = bars[j], stop = hit ? s.entry : s.stop;
    if (s.dir === 1 ? b.low <= stop : b.high >= stop) return got - (hit ? 0 : 1) - cost;
    while (hit < total && (s.dir === 1 ? b.high >= s.targets[hit] : b.low <= s.targets[hit])) got += Math.abs(s.targets[hit++] - s.entry) / R / total;
    if (hit === total) return got - cost;
  }
  if (end > bars.length - 1) return null;
  return got + ((1 - hit / total) * (bars[end].close - s.entry) * s.dir) / R - cost;
}

export interface SweepStats { n: number; stops: number; h1: number; h2: number; h3: number; avgR: number; win: number }
export function measure(sets: Bar[][]): SweepStats {
  let n = 0, stops = 0, h1 = 0, h2 = 0, h3 = 0, sum = 0, win = 0;
  for (const bars of sets) {
    for (const s of liqSweep(bars, bars.length).signals) {
      const r = signalR(s, bars);
      if (r === null) continue;
      n++; sum += r; if (r > 0) win++;
      if (s.status === 'stop') stops++;
      if (s.status === 'hedef 1') h1++;
      if (s.status === 'hedef 2') h2++;
      if (s.status === 'hedef 3') h3++;
    }
  }
  return { n, stops, h1, h2, h3, avgR: n ? sum / n : 0, win: n ? win / n : 0 };
}
