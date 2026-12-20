// RSI Trend (16.12, user's request): trend lines drawn on the RSI itself, the way TGF draws them on
// price. A descending line joins the last two lower RSI peaks, an ascending one the last two higher
// RSI troughs (pivots of 5 bars each side, so a pivot is known 5 bars late; nothing repaints after
// that). RSI closing through the descending line = AL kırılımı, through the ascending one = SAT;
// a break only counts with RSI on the right side of 50 (above 45 for AL, below 55 for SAT) so a
// break deep in oversold/overbought chop is ignored. Each signal gets a plan: entry at the close,
// stop beyond the 10-bar swing ± 0.25 ATR, targets at 1R, 2R and 3R.

import { atr, rsi } from './indicators';

export interface RtBar { open: number; high: number; low: number; close: number }
export interface RtLine { i1: number; v1: number; i2: number; v2: number; slope: number }
export interface RtSignal { i: number; dir: 1 | -1; entry: number; stop: number; targets: number[]; status: 'açık' | 'stop' | 'hedef 1' | 'hedef 2' | 'hedef 3' }
export interface RsiTrend {
  rsi: Array<number | null>;
  res: RtLine | null;
  sup: RtLine | null;
  signals: RtSignal[];
  /** 1 = RSI above 50 and not under a broken support; -1 the opposite; 0 unclear */
  state: 1 | -1 | 0;
  last: number | null;
  /** Dow on the RSI (16.12): every RSI peak/trough against the one before it */
  pivots: Array<{ i: number; kind: 'T' | 'D'; higher: boolean }>;
  /** last peak higher and last trough higher = 1 (yükseliş); both lower = -1 (düşüş); else 0 */
  dow: 1 | -1 | 0;
  /** Dow trades: opened when the RSI makes its 2nd higher (lower) peak+trough pair, closed when that breaks */
  dowSignals: Array<RtSignal & { exitAt: number | null; exitPrice: number | null }>;
}

export const RT = { len: 14, piv: 5, swing: 10, atrMult: 0.25, bull: 45, bear: 55 };

const at = (l: RtLine, i: number) => l.v1 + l.slope * (i - l.i1);

export function rsiTrend(bars: RtBar[]): RsiTrend {
  const closes = bars.map((b) => b.close);
  const r = rsi(closes, RT.len);
  const a = atr(bars.map((b) => ({ ...b, time: 0, volume: 0 })) as never, 14) as Array<number | null>;
  const highs: number[] = [], lows: number[] = [];
  let res: RtLine | null = null, sup: RtLine | null = null;
  const signals: RtSignal[] = [];
  const P = RT.piv;
  for (let i = 0; i < bars.length; i++) {
    // a pivot at k = i - P is known now
    const k = i - P;
    if (k >= P && r[k] !== null) {
      let hi = true, lo = true;
      for (let j = k - P; j <= k + P; j++) {
        if (j === k || r[j] === null) continue;
        if (r[j]! >= r[k]!) hi = false;
        if (r[j]! <= r[k]!) lo = false;
      }
      if (hi) {
        highs.push(k);
        const n = highs.length;
        if (n >= 2 && r[highs[n - 1]]! < r[highs[n - 2]]!) {
          const i1 = highs[n - 2], i2 = highs[n - 1];
          res = { i1, v1: r[i1]!, i2, v2: r[i2]!, slope: (r[i2]! - r[i1]!) / (i2 - i1) };
        }
      }
      if (lo) {
        lows.push(k);
        const n = lows.length;
        if (n >= 2 && r[lows[n - 1]]! > r[lows[n - 2]]!) {
          const i1 = lows[n - 2], i2 = lows[n - 1];
          sup = { i1, v1: r[i1]!, i2, v2: r[i2]!, slope: (r[i2]! - r[i1]!) / (i2 - i1) };
        }
      }
    }
    const v = r[i], pv = r[i - 1];
    if (v === null || pv === null || pv === undefined) continue;
    const plan = (dir: 1 | -1) => {
      const win = bars.slice(Math.max(0, i - RT.swing), i + 1);
      const w = (a[i] ?? 0) * RT.atrMult;
      const entry = bars[i].close;
      const stop = dir === 1 ? Math.min(...win.map((b) => b.low)) - w : Math.max(...win.map((b) => b.high)) + w;
      const R = Math.abs(entry - stop);
      if (!(R > 0)) return;
      signals.push({ i, dir, entry, stop, targets: [1, 2, 3].map((m) => entry + dir * m * R), status: 'açık' });
    };
    if (res && i > res.i2 + P && pv <= at(res, i - 1) && v > at(res, i) && v >= RT.bull) { plan(1); res = null; }
    else if (sup && i > sup.i2 + P && pv >= at(sup, i - 1) && v < at(sup, i) && v <= RT.bear) { plan(-1); sup = null; }
  }
  for (const s of signals) fare(s, bars, bars.length - 1);
  const last = r.at(-1) ?? null;
  const sig = signals.at(-1);
  const recent = sig && bars.length - 1 - sig.i <= 20 ? sig.dir : 0;
  const state: 1 | -1 | 0 = last === null ? 0 : last > 50 && recent !== -1 ? 1 : last < 50 && recent !== 1 ? -1 : 0;
  const pivots: RsiTrend['pivots'] = [];
  highs.forEach((k, n) => { if (n) pivots.push({ i: k, kind: 'T', higher: r[k]! > r[highs[n - 1]]! }); });
  lows.forEach((k, n) => { if (n) pivots.push({ i: k, kind: 'D', higher: r[k]! > r[lows[n - 1]]! }); });
  pivots.sort((x, y) => x.i - y.i);
  // Dow trades: a pivot is known P bars after it; at that bar, if the last peak AND the last trough
  // are both higher (lower), the RSI is in a Dow up (down) trend. A new trend opens a trade at that
  // close, stop beyond the price extreme since the last trough (peak) ∓ 0.25 ATR, targets 1R-3R;
  // the trade is closed (çıkış) at the close of the bar where the Dow trend stops being that way.
  const dowSignals: RsiTrend['dowSignals'] = [];
  let lastT: boolean | null = null, lastD: boolean | null = null, cur: 1 | -1 | 0 = 0;
  for (const v of pivots) {
    if (v.kind === 'T') lastT = v.higher; else lastD = v.higher;
    const conf = v.i + P;
    if (conf >= bars.length) break;
    const now: 1 | -1 | 0 = lastT === null || lastD === null ? 0 : lastT && lastD ? 1 : !lastT && !lastD ? -1 : 0;
    if (now === cur) continue;
    const open = dowSignals.at(-1);
    if (open && open.exitAt === null) { open.exitAt = conf; open.exitPrice = bars[conf].close; }
    cur = now;
    if (now === 0) continue;
    const from = [...pivots].reverse().find((x) => x.i <= v.i && x.kind === (now === 1 ? 'D' : 'T'))!.i;
    const win = bars.slice(Math.max(0, from - 2), conf + 1);
    const w = (a[conf] ?? 0) * RT.atrMult, entry = bars[conf].close;
    const stop = now === 1 ? Math.min(...win.map((b) => b.low)) - w : Math.max(...win.map((b) => b.high)) + w;
    const R = Math.abs(entry - stop);
    if (!(R > 0)) continue;
    dowSignals.push({ i: conf, dir: now, entry, stop, targets: [1, 2, 3].map((m) => entry + now * m * R), status: 'açık', exitAt: null, exitPrice: null });
  }
  for (const s of dowSignals) fare(s, bars, s.exitAt ?? bars.length - 1);
  const lt = [...pivots].reverse().find((v) => v.kind === 'T'), ld = [...pivots].reverse().find((v) => v.kind === 'D');
  const dow: 1 | -1 | 0 = lt && ld ? (lt.higher && ld.higher ? 1 : !lt.higher && !ld.higher ? -1 : 0) : 0;
  return { rsi: r, res, sup, signals, state, last, pivots, dow, dowSignals };
}

/** how a trade has fared from its bar to `end`: stop first, else the highest target reached */
export function fare(s: RtSignal, bars: RtBar[], end: number) {
  for (let j = s.i + 1; j <= end && j < bars.length; j++) {
    const b = bars[j];
    if (s.dir === 1 ? b.low <= s.stop : b.high >= s.stop) { if (s.status === 'açık') s.status = 'stop'; return; }
    const hit = s.targets.filter((t) => (s.dir === 1 ? b.high >= t : b.low <= t)).length;
    const had = s.status.startsWith('hedef') ? Number(s.status.slice(-1)) : 0;
    if (hit > had) s.status = (['hedef 1', 'hedef 2', 'hedef 3'] as const)[hit - 1];
    if (hit === 3) return;
  }
}

/** the line extended over the bars, for drawing (null outside its span) */
export function lineValues(l: RtLine | null, n: number): Array<number | null> {
  // only inside the RSI's own 0-100 range, so the pane's scale stays put
  return Array.from({ length: n }, (_, i) => { if (!l || i < l.i1) return null; const v = at(l, i); return v >= 0 && v <= 100 ? v : null; });
}
