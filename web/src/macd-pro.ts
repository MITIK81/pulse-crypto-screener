// "MACD Pro" (18.12, user's request): the MACD 12/26/9 with its divergences and clear crossings, shown on the price as well.
// A crossing is the candle whose close puts the MACD line on the other side of its signal line. A divergence joins two price swings
// (pivot 3, known 3 candles late) where price and the MACD line go opposite ways.

import { macd, pivots, type Bar } from './indicators';

/** deep: up while still under zero, down while still over it (a turn against the running side); else with it */
export interface MacdCross { i: number; dir: 1 | -1; deep: boolean }
export interface MacdDiv { from: number; to: number; fromPrice: number; toPrice: number; fromMacd: number; toMacd: number; bull: boolean }
export interface MacdPro { line: Array<number | null>; signal: Array<number | null>; hist: Array<number | null>; crosses: MacdCross[]; divs: MacdDiv[] }

export function macdPro(bars: Bar[]): MacdPro {
  const { line, signal, hist } = macd(bars.map((b) => b.close)), crosses: MacdCross[] = [], divs: MacdDiv[] = [];
  let side = 0;
  for (let i = 0; i < bars.length; i++) {
    const h = hist[i];
    if (h === null || h === 0) continue;
    const now = h > 0 ? 1 : -1;
    if (side && now !== side) crosses.push({ i, dir: now, deep: line[i]! * now < 0 });
    side = now;
  }
  const from = Math.max(40, bars.length - 180), { highs, lows } = pivots(bars, 3, from);
  const span = Math.max(0, ...line.slice(from).map((v) => Math.abs(v ?? 0)));
  for (const bull of [true, false]) {
    const list = bull ? lows : highs, at = (i: number) => (bull ? bars[i].low : bars[i].high), k = bull ? 1 : -1;
    for (let j = list.length - 1, found = 0; j > 0 && found < 3; j--) for (let m = j - 1; m >= 0; m--) {
      const a = list[m], b = list[j], ma = line[a], mb = line[b];
      if (b - a > 70) break;
      if (b - a < 5 || ma === null || mb === null) continue;
      // both swings on the swing's own side of zero, price further out, MACD clearly less far
      if (ma * k < 0 && (at(b) - at(a)) * k < 0 && (mb - ma) * k > span * 0.06) {
        divs.push({ from: a, to: b, fromPrice: at(a), toPrice: at(b), fromMacd: ma, toMacd: mb, bull });
        found++;
        break;
      }
    }
  }
  return { line, signal, hist, crosses, divs };
}

export const crossTitle = (c: MacdCross) => `🔀 MACD kesişimi ${c.dir > 0 ? '▲ yukarı' : '▼ aşağı'}`;
export const crossText = (c: MacdCross) => `MACD çizgisi sinyal çizgisini ${c.dir > 0 ? 'yukarı' : 'aşağı'} kesti, sıfırın ${(c.dir > 0) === c.deep ? 'altında' : 'üstünde'}: ${c.deep ? 'dönüş denemesi olabilir' : 'hareketin yönünde'}.`;
