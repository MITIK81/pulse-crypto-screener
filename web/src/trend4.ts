// Four trend indicators (19.12, user's request), chosen after measuring 19 of them on real candles with costs:
//  dtt   Donchian Trend Topluluğu: nine look-backs (5…360 days), always on DAILY candles, long only
//  rngf  Range Filter (idea: DonovanWall, MPL 2.0), best on 1h
//  ott   Optimized Trend Tracker (Kıvanç Özbilgiç, MPL 2.0), best on 4h
//  emas  EMA 8/21/55 ribbon, 1h, on trial
// All of them read closed candles only and never change the past. rngf / ott / emas count only in the direction of
// EMA 50/200: that is how they were measured. None beat random entries clearly; they are helpers, not signals to trade blindly.
// Walk-forward (19.12, 12 coins, 2024-2026, net): rngf 1h -0.03R, ott 4h +0.03R, emas 1h -0.11R; the first two ranges include zero.

import type { Bar } from './indicators';

export type Trend4Id = 'dtt' | 'rngf' | 'ott' | 'emas';
type Dir = 1 | -1;
export interface Donus { i: number; dir: Dir; /** in the direction of EMA 50/200 */ uyum: boolean; entry: number; stop: number; target: number }
export interface Trend4 { line: number[]; dir: Dir[]; donusler: Donus[]; /** OTT's average */ avg?: number[]; /** the ribbon's fast lines */ e8?: number[]; e21?: number[] }

export const T4_RULE = { stopAtr: 1.5, r: 2, maxBars: 48, warm: 250 };

export function emaOf(x: number[], n: number, a = 2 / (n + 1)): number[] {
  const out: number[] = [];
  x.forEach((v, i) => out.push(i ? out[i - 1] + a * (v - out[i - 1]) : v));
  return out;
}
const atrOf = (b: Bar[], n = 14) => emaOf(b.map((k, i) => (i ? Math.max(k.high - k.low, Math.abs(k.high - b[i - 1].close), Math.abs(k.low - b[i - 1].close)) : k.high - k.low)), n, 1 / n);

/** Flips of a direction series with the plan they were measured with. */
function donusler(bars: Bar[], dir: Dir[]): Donus[] {
  const c = bars.map((b) => b.close), e50 = emaOf(c, 50), e200 = emaOf(c, 200), atr = atrOf(bars), out: Donus[] = [];
  for (let i = T4_RULE.warm; i < bars.length; i++) {
    if (dir[i] === dir[i - 1]) continue;
    const risk = T4_RULE.stopAtr * atr[i];
    out.push({ i, dir: dir[i], uyum: e50[i] > e200[i] === dir[i] > 0, entry: c[i], stop: c[i] - dir[i] * risk, target: c[i] + dir[i] * T4_RULE.r * risk });
  }
  return out;
}

/** Range Filter: the line moves only when price leaves it by more than a smoothed 3 × average candle move. */
export function rangeFilter(bars: Bar[], n = 100, k = 3): Trend4 {
  const c = bars.map((b) => b.close), line: number[] = [], dir: Dir[] = [];
  const size = emaOf(emaOf(c.map((v, i) => (i ? Math.abs(v - c[i - 1]) : 0)), n), 2 * n - 1).map((v) => v * k);
  c.forEach((v, i) => {
    const p = i ? line[i - 1] : v;
    const f = v > p ? Math.max(p, v - size[i]) : Math.min(p, v + size[i]);
    line.push(f); dir.push(f > p ? 1 : f < p ? -1 : dir[i - 1] ?? 1);
  });
  return { line, dir, donusler: donusler(bars, dir) };
}

/** OTT: an adaptive average (VAR) against its own trailing stop, read two candles back as in the original. */
export function ott(bars: Bar[], n = 2, pct = 1.4): Trend4 {
  const c = bars.map((b) => b.close), avg: number[] = [], raw: number[] = [], dir: Dir[] = [];
  c.forEach((v, i) => {
    let up = 0, dn = 0;
    for (let j = Math.max(1, i - 8); j <= i; j++) { const d = c[j] - c[j - 1]; if (d > 0) up += d; else dn -= d; }
    const a = up + dn ? (2 / (n + 1)) * Math.abs((up - dn) / (up + dn)) : 0;
    avg.push(i ? a * v + (1 - a) * avg[i - 1] : v);
  });
  let long = (avg[0] ?? 0) * (1 - pct / 100), short = (avg[0] ?? 0) * (1 + pct / 100), side: Dir = 1;
  for (const m of avg) {
    const f = (m * pct) / 100, pl = long, ps = short;
    long = m > pl ? Math.max(m - f, pl) : m - f;
    short = m < ps ? Math.min(m + f, ps) : m + f;
    if (side === -1 && m > ps) side = 1; else if (side === 1 && m < pl) side = -1;
    const stop = side === 1 ? long : short;
    raw.push((stop * (200 + (m > stop ? pct : -pct))) / 200);
  }
  const line = raw.map((_, i) => raw[Math.max(0, i - 2)]);
  avg.forEach((m, i) => dir.push(i < 2 ? 1 : m > line[i] ? 1 : m < line[i] ? -1 : dir[i - 1]));
  return { line, avg, dir, donusler: donusler(bars, dir) };
}

/** EMA ribbon: turns when the three averages stand in the opposite order. */
export function emaSerit(bars: Bar[]): Trend4 {
  const c = bars.map((b) => b.close), e8 = emaOf(c, 8), e21 = emaOf(c, 21), line = emaOf(c, 55), dir: Dir[] = [];
  c.forEach((_, i) => dir.push(i && e8[i] > e21[i] && e21[i] > line[i] ? 1 : i && e8[i] < e21[i] && e21[i] < line[i] ? -1 : dir[i - 1] ?? 1));
  return { line, e8, e21, dir, donusler: donusler(bars, dir) };
}

export const DTT_GUN = [5, 10, 20, 30, 60, 90, 150, 250, 360];
export interface Donchian {
  /** models that are long, and models with enough history, per day */
  puan: number[]; olcek: number[];
  /** the 20-day model's rising stop while it is in a trade */
  stop: (number | null)[];
  /** 1 = up (two thirds of the models long, until only a third are left) */
  yon: (0 | 1)[];
}

/** Each model buys a close at its n-day high and leaves below a stop that only rises (the channel's middle). */
export function donchian(gun: Bar[]): Donchian {
  const c = gun.map((b) => b.close), N = c.length, puan = Array<number>(N).fill(0), olcek = Array<number>(N).fill(0), stop = Array<number | null>(N).fill(null), yon: (0 | 1)[] = [];
  for (const n of DTT_GUN) {
    let inside = false, st = 0;
    for (let i = n; i < N; i++) {
      let hi = -Infinity, lo = Infinity;
      for (let j = i - n + 1; j <= i; j++) { if (c[j] > hi) hi = c[j]; if (c[j] < lo) lo = c[j]; }
      const mid = (hi + lo) / 2;
      if (inside) { st = Math.max(st, mid); if (c[i] < st) inside = false; }
      if (!inside && c[i] >= hi) { inside = true; st = mid; }
      olcek[i]++;
      if (inside) { puan[i]++; if (n === 20) stop[i] = st; }
    }
  }
  for (let i = 0; i < N; i++) {
    const share = olcek[i] >= 5 ? puan[i] / olcek[i] : 0;
    yon.push(share >= 2 / 3 ? 1 : share <= 1 / 3 ? 0 : yon[i - 1] ?? 0);
  }
  return { puan, olcek, stop, yon };
}

/** For every chart candle, the last daily candle that had already closed when it opened (−1 = none). */
export function gunIndeksi(bars: Bar[], gun: Bar[]): number[] {
  let k = -1;
  return bars.map((b) => { while (k + 1 < gun.length && Number(gun[k + 1].time) + 86_400 <= Number(b.time)) k++; return k; });
}

export interface Sinyal { dir: Dir; price: number; stop: number | null; target: number | null; detay: string }
const hesap = { rngf: rangeFilter, ott, emas: emaSerit };

/** The signal given by the LAST candle of `bars` (closed candles only), or null. */
export function sonSinyal(id: Trend4Id, bars: Bar[]): Sinyal | null {
  const n = bars.length - 1;
  if (id === 'dtt') {
    const d = donchian(bars);
    if (n < 1 || d.olcek[n] < 5 || d.olcek[n - 1] < 5 || d.yon[n] === d.yon[n - 1]) return null;
    return { dir: d.yon[n] ? 1 : -1, price: bars[n].close, stop: d.yon[n] ? d.stop[n] : null, target: null, detay: `trend puanı ${d.puan[n]}/${d.olcek[n]}` };
  }
  const f = hesap[id](bars).donusler.at(-1);
  return f && f.i === n && f.uyum ? { dir: f.dir, price: f.entry, stop: f.stop, target: f.target, detay: 'EMA 50/200 yönünde' } : null;
}
