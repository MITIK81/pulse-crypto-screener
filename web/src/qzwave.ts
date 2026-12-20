// "QZ Dalga + Akış" (17.12): port of the user's QuantZee "Adaptive AI Oscillation Engine v2.0" Pine script (licensed to
// the user for personal use; kept local, not shared). Default inputs: wave 14, adaptive smoothing on, EMA 4, signal EMA 5,
// flow 21 (volume-weighted close location) EMA 5, strong flow 35, turn zone 40 with flow confirmation, divergence pivots 5/3,
// max gap 60. Confirmed bars only (we use closed bars). No "AI" inside: range position + RSI, Kaufman-efficiency smoothing.

import { rsi, type Bar, type Line } from './indicators';

const emaN = (src: number[], len: number): number[] => {
  const k = 2 / (len + 1), out: number[] = [];
  src.forEach((v, i) => out.push(i === 0 ? v : out[i - 1] + k * (v - out[i - 1])));
  return out;
};

export interface QzDiv { a: number; b: number; wa: number; wb: number; bull: boolean }
export interface QzOut { wave: Line; signal: Line; flow: Line; score: number[]; agree: number[]; turns: { i: number; dir: 1 | -1 }[]; divs: QzDiv[] }

export function qzWave(bars: Bar[], L = 14): QzOut {
  const n = bars.length, close = bars.map((b) => b.close), r = rsi(close, L);
  const raw: number[] = [];
  for (let i = 0; i < n; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = Math.max(0, i - L + 1); j <= i; j++) { hi = Math.max(hi, bars[j].high); lo = Math.min(lo, bars[j].low); }
    const pos = hi > lo ? ((close[i] - lo) / (hi - lo)) * 200 - 100 : 0;
    const mom = r[i] == null ? 0 : (r[i]! - 50) * 2;
    raw.push((pos + mom) / 2);
  }
  const fast = 2 / 3, slow = 2 / (L + 1), adapt: number[] = [];
  for (let i = 0; i < n; i++) {
    let eff = 0;
    if (i >= L) { let path = 0; for (let j = i - L + 1; j <= i; j++) path += Math.abs(close[j] - close[j - 1]); eff = path > 0 ? Math.abs(close[i] - close[i - L]) / path : 0; }
    const a = slow + Math.min(eff, 1) * (fast - slow);
    adapt.push(i === 0 ? raw[0] : adapt[i - 1] + a * (raw[i] - adapt[i - 1]));
  }
  const wave = emaN(adapt, 4), signal = emaN(wave, 5);
  // flow: volume-weighted close location over 21 bars, ×2, clamp, EMA 5
  const F = 21, loc = bars.map((b) => (b.high > b.low ? ((b.close - b.low) - (b.high - b.close)) / (b.high - b.low) : 0));
  const rawFlow: number[] = [];
  let sv = 0, sl = 0;
  for (let i = 0; i < n; i++) {
    sv += bars[i].volume; sl += loc[i] * bars[i].volume;
    if (i >= F) { sv -= bars[i - F].volume; sl -= loc[i - F] * bars[i - F].volume; }
    rawFlow.push(Math.max(-100, Math.min(100, (sv > 0 ? (sl / sv) * 100 : 0) * 2)));
  }
  const flow = emaN(rawFlow, 5);
  const sg = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
  const score: number[] = [], agree: number[] = [], turns: QzOut['turns'] = [];
  for (let i = 0; i < n; i++) {
    const w = sg(wave[i]), f = sg(flow[i]);
    score.push(w + f + sg(wave[i] - signal[i]) + (flow[i] > 35 ? 1 : flow[i] < -35 ? -1 : 0));
    agree.push(w === 1 && f === 1 ? 1 : w === -1 && f === -1 ? -1 : 0);
    if (i < 3) continue;
    const up = wave[i - 1] <= signal[i - 1] && wave[i] > signal[i], dn = wave[i - 1] >= signal[i - 1] && wave[i] < signal[i];
    const lo3 = Math.min(wave[i], wave[i - 1], wave[i - 2]), hi3 = Math.max(wave[i], wave[i - 1], wave[i - 2]);
    if (up && lo3 < -40 && flow[i] > flow[i - 3]) turns.push({ i, dir: 1 });
    if (dn && hi3 > 40 && flow[i] < flow[i - 3]) turns.push({ i, dir: -1 });
  }
  // divergences on wave pivots (left 5, right 3), max gap 60
  const divs: QzDiv[] = [], Lp = 5, Rp = 3;
  type Pv = { i: number; w: number; p: number } | null;
  let pk = null as Pv, tr = null as Pv;
  for (let j = Lp; j < n - Rp; j++) {
    let isH = true, isL = true;
    for (let m = j - Lp; m <= j + Rp; m++) { if (m === j) continue; if (wave[m] >= wave[j]) isH = false; if (wave[m] <= wave[j]) isL = false; }
    if (isH) { if (pk && j - pk.i <= 60 && bars[j].high > pk.p && wave[j] < pk.w && wave[j] > 0) divs.push({ a: pk.i, b: j, wa: pk.w, wb: wave[j], bull: false }); pk = { i: j, w: wave[j], p: bars[j].high }; }
    if (isL) { if (tr && j - tr.i <= 60 && bars[j].low < tr.p && wave[j] > tr.w && wave[j] < 0) divs.push({ a: tr.i, b: j, wa: tr.w, wb: wave[j], bull: true }); tr = { i: j, w: wave[j], p: bars[j].low }; }
  }
  return { wave, signal, flow, score, agree, turns, divs };
}

// ---- QZ uyum stratejisi (17.12, user's observation on BTC 1h): trade the agreement band ----
// Entry: the band turns on (wave and flow both cross to one side) → close of that candle, in that direction.
// Stop: last 10 candles' extreme ∓ 0.25 ATR (at least 1 ATR away). Exit: the band switches off (close), a QZ divergence
// against the trade, or the stop; max 100 candles. Result in R after 0.14 % cost. `trend` = close on the EMA200 side.
import { atr as atrQ, ema as emaQ } from './indicators';

export interface QzTrade { i: number; dir: 1 | -1; entry: number; stop: number; exit: number | null; exitAt: number | null; why: 'bant bitti' | 'uyumsuzluk' | 'stop' | 'süre' | 'açık'; r: number | null; trend: boolean }

export function qzTrades(bars: Bar[], q = qzWave(bars)): QzTrade[] {
  const n = bars.length, a = atrQ(bars, 14), e200 = emaQ(bars.map((b) => b.close), 200), out: QzTrade[] = [];
  const divAt = new Map<number, boolean>();
  for (const d of q.divs) divAt.set(d.b + 3, d.bull);
  for (let i = 30; i < n; i++) {
    const s = q.agree[i];
    if (!s || q.agree[i - 1] === s) continue;
    const dir = s as 1 | -1, entry = bars[i].close, at = a[i] ?? 0;
    let ext = dir === 1 ? Infinity : -Infinity;
    for (let j = i - 9; j <= i; j++) ext = dir === 1 ? Math.min(ext, bars[j].low) : Math.max(ext, bars[j].high);
    let stop = ext - dir * 0.25 * at;
    if ((entry - stop) * dir < at) stop = entry - dir * at;
    const risk = (entry - stop) * dir;
    const t: QzTrade = { i, dir, entry, stop, exit: null, exitAt: null, why: 'açık', r: null, trend: e200[i] != null && (entry - e200[i]!) * dir > 0 };
    for (let j = i + 1; j < n; j++) {
      const b = bars[j];
      if (dir === 1 ? b.low <= stop : b.high >= stop) { t.exit = stop; t.exitAt = j; t.why = 'stop'; break; }
      const dv = divAt.get(j);
      if (dv !== undefined && dv === (dir === -1)) { t.exit = b.close; t.exitAt = j; t.why = 'uyumsuzluk'; break; }
      if (q.agree[j] !== dir) { t.exit = b.close; t.exitAt = j; t.why = 'bant bitti'; break; }
      if (j - i >= 100) { t.exit = b.close; t.exitAt = j; t.why = 'süre'; break; }
    }
    if (t.exit !== null && risk > 0) t.r = ((t.exit - entry) * dir - entry * 0.0014) / risk;
    out.push(t);
    if (t.exitAt !== null) i = t.exitAt - 1;
  }
  return out;
}
