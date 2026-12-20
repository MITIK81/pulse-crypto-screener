// "Dinamik trend kanalı" (17.12, user's request): two linear-regression channels, a big one (main trend) and a small one
// inside it (current trend). Dynamic: recomputed on every candle, and each picks its own length where price fits a
// straight line best (highest |r|): big 300-500 candles, small 50-150. Bands ±1σ / ±2σ of the residuals.
// Trend read: total move over the channel in ATR (≥2 up, ≤−2 down) and fit R² (<0.25 = testere/yatay).

import { atr, type Bar } from './indicators';

export interface Channel { len: number; start: number; slope: number; mid: number; sd: number; r2: number; dir: 1 | -1 | 0; strength: 'güçlü' | 'orta' | 'zayıf'; pos: number }

/** fit the last `len` closes; mid = value at the last candle; pos = where the last close sits in ±2σ (−1 … +1) */
export function fit(close: number[], len: number): { slope: number; mid: number; sd: number; r: number } {
  const n = close.length, x0 = n - len;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let k = 0; k < len; k++) { const y = close[x0 + k]; sx += k; sy += y; sxx += k * k; sxy += k * y; syy += y * y; }
  const vx = sxx - (sx * sx) / len, vy = syy - (sy * sy) / len, cov = sxy - (sx * sy) / len;
  const slope = vx ? cov / vx : 0, b = sy / len - (slope * sx) / len;
  let ss = 0;
  for (let k = 0; k < len; k++) { const e = close[x0 + k] - (b + slope * k); ss += e * e; }
  return { slope, mid: b + slope * (len - 1), sd: Math.sqrt(ss / len), r: vx && vy ? cov / Math.sqrt(vx * vy) : 0 };
}

export function channel(bars: Bar[], min: number, max: number, step = 10): Channel | null {
  const close = bars.map((b) => b.close), n = close.length;
  if (n < min) return null;
  let best: { len: number; f: ReturnType<typeof fit> } | null = null;
  for (let len = min; len <= Math.min(max, n); len += step) {
    const f = fit(close, len);
    if (!best || Math.abs(f.r) > Math.abs(best.f.r)) best = { len, f };
  }
  if (!best) return null;
  const { len, f } = best, at = atr(bars, 14).at(-1) ?? 0;
  const move = at ? (f.slope * len) / at : 0, r2 = f.r * f.r;
  const dir: 1 | -1 | 0 = r2 < 0.25 ? 0 : move >= 2 ? 1 : move <= -2 ? -1 : 0;
  const strength = r2 >= 0.7 && Math.abs(move) >= 6 ? 'güçlü' : r2 >= 0.45 ? 'orta' : 'zayıf';
  const pos = f.sd ? Math.max(-1.5, Math.min(1.5, (close[n - 1] - f.mid) / (2 * f.sd))) : 0;
  return { len, start: n - len, slope: f.slope, mid: f.mid, sd: f.sd, r2, dir, strength, pos };
}

export const chanText = (c: Channel) => {
  const where = c.pos >= 1 ? 'üst bandın dışında (aşırı uzamış)' : c.pos >= 0.5 ? 'üst bantta' : c.pos > -0.5 ? 'ortada' : c.pos > -1 ? 'alt bantta' : 'alt bandın dışında (aşırı düşmüş)';
  return `${c.dir > 0 ? '▲ Yükseliş' : c.dir < 0 ? '▼ Düşüş' : '↔ Yatay / testere'} · ${c.strength} · R² ${c.r2.toFixed(2)} · fiyat ${where}`;
};
