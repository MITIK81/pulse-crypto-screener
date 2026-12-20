// VWAP + MACD (16.12, user's request): the daily VWAP (from 00:00 UTC) with ±1σ / ±2σ bands
// (volume-weighted spread of the typical price), and AL/SAT where price and momentum agree:
//   AL  = close above VWAP AND MACD line above its signal, on the first bar both are true
//   SAT = close below VWAP AND MACD line below its signal
// The first 3 bars of a UTC day are skipped (VWAP has just reset there). One signal per direction
// until the other side's condition appears. Plan: entry = close, stop = the 5-bar swing beyond the
// entry, at least beyond VWAP, ∓ 0.25 ATR; targets 1R / 2R / 3R. Status as in RSI Trend.

import { atr, macd } from './indicators';
import { fare, type RtBar, type RtSignal } from './rsitrend';

export interface VmBar extends RtBar { time: number; volume: number }
export interface VwapMacd {
  vwap: Array<number | null>;
  up1: Array<number | null>; dn1: Array<number | null>;
  up2: Array<number | null>; dn2: Array<number | null>;
  signals: RtSignal[];
}

export const VM = { skip: 3, swing: 5, atrMult: 0.25 };

export function vwapMacd(bars: VmBar[]): VwapMacd {
  const n = bars.length;
  const vwap: Array<number | null> = new Array(n).fill(null);
  const up1 = [...vwap], dn1 = [...vwap], up2 = [...vwap], dn2 = [...vwap];
  const sinceDay: number[] = new Array(n).fill(0);
  let day = -1, q = 0, b = 0, sq = 0, k = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.floor(bars[i].time / 86_400);
    if (d !== day) { day = d; q = 0; b = 0; sq = 0; k = 0; }
    sinceDay[i] = k++;
    const tp = (bars[i].high + bars[i].low + bars[i].close) / 3;
    if (!(tp > 0)) continue;
    const w = bars[i].volume / tp; // base volume: candle volume is quote (USDT)
    q += w * tp; b += w; sq += w * tp * tp;
    if (b <= 0) continue;
    const v = q / b, sd = Math.sqrt(Math.max(0, sq / b - v * v));
    vwap[i] = v; up1[i] = v + sd; dn1[i] = v - sd; up2[i] = v + 2 * sd; dn2[i] = v - 2 * sd;
  }
  const m = macd(bars.map((x) => x.close));
  const a = atr(bars as never, 14) as Array<number | null>;
  const signals: RtSignal[] = [];
  let last: 1 | -1 | 0 = 0;
  for (let i = 1; i < n; i++) {
    const v = vwap[i], ml = m.line[i], ms = m.signal[i];
    if (v === null || ml === null || ms === null || ml === undefined || ms === undefined) continue;
    const c = bars[i].close;
    const cond: 1 | -1 | 0 = c > v && ml > ms ? 1 : c < v && ml < ms ? -1 : 0;
    if (cond === 0 || cond === last) continue;
    // right after the daily reset VWAP sits on the price: wait, and take the signal once it settles
    if (sinceDay[i] < VM.skip) continue;
    last = cond;
    const win = bars.slice(Math.max(0, i - VM.swing), i + 1);
    const pad = (a[i] ?? 0) * VM.atrMult;
    const stop = cond === 1 ? Math.min(v, ...win.map((x) => x.low)) - pad : Math.max(v, ...win.map((x) => x.high)) + pad;
    const R = Math.abs(c - stop);
    if (!(R > 0)) continue;
    signals.push({ i, dir: cond, entry: c, stop, targets: [1, 2, 3].map((x) => c + cond * x * R), status: 'açık' });
  }
  for (const s of signals) fare(s, bars, n - 1);
  return { vwap, up1, dn1, up2, dn2, signals };
}
