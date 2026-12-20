// "Ichimoku ufku" (18.12, user's request): what Ichimoku says about 26 candles ahead. The cloud there is already known,
// for it is drawn 26 candles forward. The price there is not: shown is the range that held 80 % of such moves before.

import { UFUK } from './ichi-ufuk-olcum';
import { atr14, ichimoku } from './ichimoku';
import type { Bar } from './indicators';

export const AHEAD26 = 26;
/** 1 / −1: price side, Tenkan/Kijun and the coming cloud all agree; 0: they do not */
export function ichiYon(bars: Bar[], i = bars.length - 1, c = ichimoku(bars)): 1 | -1 | 0 {
  const t = c.tenkan[i], k = c.kijun[i], a = c.spanA[i], b = c.spanB[i];
  if (t === null || k === null || a === null || b === null) return 0;
  const sum = c.side[i] + Math.sign(t - k) + Math.sign(a - b);
  return sum === 3 ? 1 : sum === -3 ? -1 : 0;
}

export interface Ufuk { dir: 1 | -1 | 0; /** the cloud 26 candles ahead */ top: number; bottom: number; low: number; high: number; mid: number; hit: number | null }

export function ichiUfuk(bars: Bar[], tf: string): Ufuk | null {
  const m = UFUK[tf], n = bars.length - 1;
  if (!m || n < 80) return null;
  const c = ichimoku(bars), a = c.spanA[n], b = c.spanB[n], range = atr14(bars)[n];
  if (a === null || b === null || !range) return null;
  const dir = ichiYon(bars, n, c), q = m[dir], at = (k: number) => Math.max(0, bars[n].close + k * range);
  return { dir, top: Math.max(a, b), bottom: Math.min(a, b), low: at(q.lo), mid: at(q.mid), high: at(q.hi), hit: dir ? q.hit : null };
}
