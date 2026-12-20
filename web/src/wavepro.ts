// Wave Navigator Pro (17.12, user request after looking at WaveBasis): adds to Wave Navigator
//  1) sub-wave check: the main leg (W3 of an impulse, C of a correction) must hold ≥ 5 lower-degree swings;
//  2) count tracking: the active count is carried from pivot to pivot, with its invalidation level; it is dropped
//     the moment price closes beyond that level ("bozuldu");
//  3) higher-timeframe agreement: swing structure of the next timeframe (completed candles only).
// Trades exist for measurement: entries only at a pivot confirmation bar, never earlier (no lookahead).
import { atr, rsi, sma, type Bar } from './indicators';
import { detect, targets, WN, type WnPattern, type WnPivot, type WnLevel } from './wavenav';
import { htfFor } from './ichimoku';

export interface ZzPivot extends WnPivot { at: number } // at = bar where the pivot became known
export function zigzag(bars: Bar[], mult = WN.atrMult, minBars = WN.minSwingBars): ZzPivot[] {
  const src = sma(bars.map((b) => (b.high + b.low) / 2), Math.max(1, WN.smoothLen)), thr = atr(bars, WN.atrLen), out: ZzPivot[] = [];
  let lastExt = NaN, lastIdx = 0, dir = 0;
  for (let i = 0; i < bars.length; i++) {
    const s = src[i]; if (s === null) continue;
    if (Number.isNaN(lastExt)) { lastExt = s; lastIdx = i; dir = 0; }
    let up = false;
    if (dir >= 0 && s > lastExt) { lastExt = s; lastIdx = i; dir = 1; up = true; }
    if (dir <= 0 && s < lastExt) { lastExt = s; lastIdx = i; dir = -1; up = true; }
    const t = thr[i];
    if (!up && t !== null && dir !== 0 && Math.abs(s - lastExt) >= mult * t && i - lastIdx >= minBars) {
      out.push({ i: lastIdx, p: lastExt, dir: dir as 1 | -1, at: i });
      lastExt = s; lastIdx = i; dir = -dir;
    }
  }
  return out;
}

/** structure of a pivot list known at time `at`: +1 rising highs and lows, −1 falling, 0 mixed */
function structure(piv: ZzPivot[]): number {
  const H = piv.filter((p) => p.dir === 1).slice(-2), L = piv.filter((p) => p.dir === -1).slice(-2);
  if (H.length < 2 || L.length < 2) return 0;
  if (H[1].p > H[0].p && L[1].p > L[0].p) return 1;
  if (H[1].p < H[0].p && L[1].p < L[0].p) return -1;
  return 0;
}
/** higher-timeframe structure for every bar, from HTF candles that closed before the bar closed */
export function htfStructure(bars: Bar[]): number[] {
  const N = bars.length; if (N < 3) return bars.map(() => 0);
  const sec = htfFor(bars), tf = (bars[1].time as number) - (bars[0].time as number), H: Bar[] = [];
  for (const x of bars) { const t = Math.floor((x.time as number) / sec) * sec, l = H.at(-1); if (l && (l.time as number) === t) { l.high = Math.max(l.high, x.high); l.low = Math.min(l.low, x.low); l.close = x.close; l.volume += x.volume; } else H.push({ ...x, time: t as Bar['time'] }); }
  const hp = zigzag(H, WN.atrMult, 3), out: number[] = [];
  let k = 0;
  for (let i = 0; i < N; i++) {
    const closeT = (bars[i].time as number) + tf;
    const done = Math.floor(closeT / sec) - 1; // last fully closed HTF candle index in time units
    while (k < hp.length && (H[hp[k].at].time as number) / sec <= done - 0 && (H[hp[k].at].time as number) + sec <= closeT) k++;
    out.push(structure(hp.slice(0, k)));
  }
  return out;
}
/** count of lower-degree swings between two bars */
function subSwings(sub: ZzPivot[], from: number, to: number, at: number) { return sub.filter((p) => p.i > from && p.i < to && p.at <= at).length + 1; }

export interface WpState { pattern: WnPattern; pivots: WnPivot[]; at: number; invalid: number; broken: number | null; sub: boolean; levels: WnLevel[] }
export interface WpTrade { i: number; dir: 1 | -1; entry: number; stop: number; target: number; exitAt: number | null; r: number | null; why: string; setup: string; sub: boolean; htf: boolean; conf: number }
export interface WaveProOpts { setups: ('abc' | 'imp5')[]; needSub: boolean; needHtf: boolean; minConf: number }
export const WP_DEFAULT: WaveProOpts = { setups: ['abc', 'imp5'], needSub: false, needHtf: false, minConf: 60 };

export function wavePro(bars: Bar[], o: WaveProOpts = WP_DEFAULT) {
  const N = bars.length, a = atr(bars, 14), mom = rsi(bars.map((b) => b.close), WN.momLen);
  const piv = zigzag(bars), sub = zigzag(bars, 0.75, 3), hs = htfStructure(bars);
  const trades: WpTrade[] = [], states: WpState[] = [];
  let cur: WpState | null = null, open: WpTrade | null = null, k = 0;
  for (let i = 0; i < N; i++) {
    const b = bars[i];
    // manage open trade
    if (open && open.exitAt === null) {
      const d = open.dir, risk = (open.entry - open.stop) * d;
      const fin = (px: number, why: string) => { open!.exitAt = i; open!.r = ((px - open!.entry) * d - 0.0014 * open!.entry) / risk; open!.why = why; };
      if (d === 1 ? b.low <= open.stop : b.high >= open.stop) fin(open.stop, 'stop');
      else if (d === 1 ? b.high >= open.target : b.low <= open.target) fin(open.target, 'hedef');
      else if (i - open.i >= 120) fin(b.close, 'süre');
    }
    // tracking: a live count breaks when price closes beyond its invalidation
    if (cur && cur.broken === null && (b.close - cur.invalid) * (cur.pattern.dir === 'UP' ? 1 : -1) * (cur.pattern.type === 'IMPULSE' ? 1 : -1) < 0 && i > cur.at) cur.broken = i;
    let fresh = false;
    while (k < piv.length && piv[k].at === i) { k++; fresh = true; }
    if (!fresh || k < 6) continue;
    const win = piv.slice(Math.max(0, k - WN.pivotsToKeep), k);
    const pats = detect(win, bars, mom).sort((x, y) => y.confidence - x.confidence);
    const best = pats.find((p) => p.start + p.count === win.length && (p.type === 'IMPULSE' || p.type === 'CORRECTION' || p.type.endsWith('FLAT')));
    if (!best) continue;
    const pts = win.slice(best.start, best.start + best.count), up = best.dir === 'UP' ? 1 : -1;
    const isImp = best.type === 'IMPULSE';
    // sub-waves: impulse → W3 leg (pts 2→3), correction → C leg (last leg)
    const [fa, fb] = isImp ? [pts[2].i, pts[3].i] : [pts[pts.length - 2].i, pts[pts.length - 1].i];
    const subOk = subSwings(sub, fa, fb, i) >= 5;
    const invalid = isImp ? pts[0].p : pts[pts.length - 1].p; // impulse: start; correction: C end must hold
    cur = { pattern: best, pivots: pts, at: i, invalid, broken: null, sub: subOk, levels: targets(best, win) };
    states.push(cur);
    if (open && open.exitAt === null) continue;
    if (best.confidence < o.minConf || !best.valid) continue;
    const setup = isImp ? 'imp5' : 'abc';
    if (!o.setups.includes(setup)) continue;
    // abc: correction done → trade the opposite way of C (trend resumes); imp5: impulse done → fade it
    const dir = (isImp ? -up : best.type === 'CORRECTION' ? -(pts[3].p > pts[2].p ? 1 : -1) : -(pts[pts.length - 1].p > pts[pts.length - 2].p ? 1 : -1)) as 1 | -1;
    const htfOk = hs[i] === dir;
    if (o.needSub && !subOk) continue;
    if (o.needHtf && !htfOk) continue;
    const ext = pts[pts.length - 1].p, A = a[i] ?? 0, st = ext - dir * 0.25 * A, risk = (b.close - st) * dir;
    if (!(risk > 0) || risk > 4 * A) continue;
    open = { i, dir, entry: b.close, stop: st, target: b.close + dir * 2 * risk, exitAt: null, r: null, why: 'açık', setup, sub: subOk, htf: htfOk, conf: best.confidence };
    trades.push(open);
  }
  return { trades, states, last: cur, htf: hs[N - 1] ?? 0, pivots: piv };
}
