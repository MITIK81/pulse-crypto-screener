// AL/SAT from the clusters of the liquidation heat map (18.12, user's request): the price dips into an estimated long cluster below and the
// candle closes back above it = AL; it rises into a short cluster above and closes back under it = SAT. Clusters come from the candles before
// the signal candle (liqmap.ts model 1, the one drawn by "Likidasyon yolu"), so nothing looks ahead.

import { atr, type Bar } from './indicators';
import { liqMap, topClusters } from './liqmap';

export const KUME = { bars: 400, away: 0.5, stop: 0.25 };
export interface KumeSinyal { dir: 1 | -1; cluster: number; entry: number; stop: number; target: number | null }

/** The signal of the last candle given, all of them closed. */
export function kumeSinyal(closed: Bar[]): KumeSinyal | null {
  if (closed.length < 161) return null;
  const b = closed[closed.length - 1], before = closed.slice(-KUME.bars - 1, -1), prev = before[before.length - 1].close;
  const range = atr(before, 14).at(-1);
  if (!range) return null;
  // the map is the costly part: a candle that did not go half a range away and turn cannot be a signal
  if (prev - b.low < KUME.away * range && b.high - prev < KUME.away * range) return null;
  const map = liqMap(before, 120, 1);
  if (!map) return null;
  const far = (p: number) => Math.abs(p - prev) >= KUME.away * range;
  const longs = topClusters(map, 'long').map((c) => c.price), shorts = topClusters(map, 'short').map((c) => c.price);
  const under = longs.filter((p) => far(p) && b.low <= p && b.close > p), over = shorts.filter((p) => far(p) && b.high >= p && b.close < p);
  if (!under.length === !over.length) return null;
  const dir = under.length ? 1 : -1, cluster = dir > 0 ? Math.min(...under) : Math.max(...over);
  const target = (dir > 0 ? shorts : longs).filter((p) => (p - b.close) * dir > 0).sort((x, y) => (x - y) * dir)[0] ?? null;
  return { dir, cluster, entry: b.close, stop: dir > 0 ? b.low - KUME.stop * range : b.high + KUME.stop * range, target };
}
