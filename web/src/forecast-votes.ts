// The analysts' votes behind "Olasılık tahmini" (18.12, user's request: "bütün analiz ajanlarımızın görüşüne ve
// indikatörlere göre"): each method reads the same closed candles and says up (+1), down (−1) or nothing (0).
// Only candles up to the last one given are used, so the same function serves the chart and the measurement.

import { atr, elliottRadar, ema, macd, rsi, sma, supertrend, trendPowerFilter, type Bar } from './indicators';
import { ichimoku } from './ichimoku';
import { patterns, pivots } from './patterns';
import { smc } from './smc';

/** How many closed candles every vote is made from. */
export const LOOK = 400;
export const VOTES = ['trend', 'tgf', 'dow', 'elliott', 'ict', 'ictIn', 'price', 'wyckoff', 'ichi', 'st', 'macd', 'rsi', 'stretch', 'htf', 'tv'] as const;
export type Vote = (typeof VOTES)[number];
export const VOTE_NAME: Record<Vote, string> = {
  trend: 'Ana trend (EMA)', tgf: 'Trend Gücü', dow: 'Dow', elliott: 'Elliott', ict: 'ICT ana yapı', ictIn: 'ICT iç yapı', price: 'Price action', wyckoff: 'Wyckoff',
  ichi: 'Ichimoku', st: 'Supertrend', macd: 'MACD', rsi: 'RSI', stretch: 'Ortalamadan uzaklık', htf: 'Üst zaman dilimi', tv: 'TradingView puanı',
};

const clip = (v: number) => Math.max(-1, Math.min(1, v));
const cross = (c: number[], a: number, b: number) => { const f = ema(c, a).at(-1), s = ema(c, b).at(-1); return f == null || s == null ? 0 : Math.sign(f - s); };

/** Four candles into one, on the clock's own boundaries. */
function higher(bars: Bar[]): number[] {
  const sec = (bars[1].time - bars[0].time) * 4, out = new Map<number, number>();
  for (const b of bars) out.set(Math.floor(b.time / sec), b.close);
  return [...out.values()];
}

/** TradingView's "Technical Rating" worked out here from the same candles by its published idea: moving averages (price
 *  above or below) and oscillators (turning out of an extreme) each average to −1…+1, and the two halves are averaged. */
export function tvRating(bars: Bar[]): number {
  const n = bars.length, c = bars.map((b) => b.close), price = c[n - 1];
  const ma = [10, 20, 30, 50, 100, 200].flatMap((l) => [ema(c, l)[n - 1], sma(c, l)[n - 1]]).filter((v): v is number => v != null).map((v) => Math.sign(price - v));
  const r = rsi(c, 14), m = macd(c), tp = bars.map((b) => (b.high + b.low + b.close) / 3);
  const cci = (k: number) => { const w = tp.slice(k - 19, k + 1), a = w.reduce((x, y) => x + y, 0) / 20, d = w.reduce((x, y) => x + Math.abs(y - a), 0) / 20; return d ? (tp[k] - a) / (0.015 * d) : 0; };
  const stoch = (k: number) => { const w = bars.slice(k - 13, k + 1), h = Math.max(...w.map((b) => b.high)), l = Math.min(...w.map((b) => b.low)); return h > l ? ((c[k] - l) / (h - l)) * 100 : 50; };
  const turn = (now: number, before: number, low: number, high: number) => (now < low && now > before ? 1 : now > high && now < before ? -1 : 0);
  const osc = [
    turn(r[n - 1] ?? 50, r[n - 2] ?? 50, 30, 70), turn(cci(n - 1), cci(n - 2), -100, 100), turn(stoch(n - 1), stoch(n - 2), 20, 80),
    Math.sign(m.hist[n - 1] ?? 0), Math.sign(c[n - 1] - c[n - 11] - (c[n - 2] - c[n - 12])),
  ];
  const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  return (mean(ma) + mean(osc)) / 2;
}

export function castVotes(all: Bar[]): number[] | null {
  if (all.length < LOOK) return null;
  const bars = all.slice(-LOOK), n = bars.length, close = bars.map((b) => b.close), price = close[n - 1];
  const range = atr(bars, 14)[n - 1] || price * 0.001;

  const pv = pivots(bars, 5), hi = pv.filter((p) => p.hi).slice(-2), lo = pv.filter((p) => !p.hi).slice(-2);
  const dow = hi.length < 2 || lo.length < 2 ? 0 : hi[1].p > hi[0].p && lo[1].p > lo[0].p ? 1 : hi[1].p < hi[0].p && lo[1].p < lo[0].p ? -1 : 0;

  // a finished count looks for the way back, an open 1-2 or 1-4 for the next wave
  const ew = elliottRadar(bars), elliott = ew.type === 'NONE' ? 0 : ew.type === 'AMB' || ew.type === 'DEV4' ? Math.sign(ew.dir) : -Math.sign(ew.dir);

  const s = smc(bars), pat = patterns(bars, 60).filter((p) => n - 1 - p.i <= 6).at(-1);

  // Wyckoff: a break of the range that closed back inside (spring, upthrust) in the last 5 candles
  const old = bars.slice(-45, -5), top = Math.max(...old.map((b) => b.high)), low = Math.min(...old.map((b) => b.low)), fresh = bars.slice(-5);
  const wyckoff = price > low && fresh.some((b) => b.low < low) ? 1 : price < top && fresh.some((b) => b.high > top) ? -1 : 0;

  const v: Record<Vote, number> = {
    trend: cross(close, 50, 200), tgf: Math.sign(trendPowerFilter(bars).dir.at(-1) ?? 0), dow, elliott,
    ict: Math.sign(s.swTrend.at(-1) ?? 0), ictIn: Math.sign(s.inTrend.at(-1) ?? 0), price: pat ? pat.dir : 0, wyckoff,
    ichi: ichimoku(bars).side[n - 1] ?? 0, st: Math.sign(supertrend(bars).dir.at(-1) ?? 0),
    macd: Math.sign(macd(close).hist[n - 1] ?? 0), rsi: clip(((rsi(close, 14)[n - 1] ?? 50) - 50) / 25),
    stretch: clip((price - (ema(close, 20)[n - 1] ?? price)) / range / 3), htf: cross(higher(bars), 20, 50), tv: tvRating(bars),
  };
  return VOTES.map((k) => v[k]);
}
