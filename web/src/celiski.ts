// The rectangular warning on the chart (18.12, user's request): it stands there for as long as the volume says something else than the price.
// Three readings over the last 12 closed candles: net market buying (para-akisi.ts), On-Balance Volume, and how much was traded.

import { atr, type Bar } from './indicators';
import { paraAkisi, usd } from './para-akisi';

export const CELISKI = { window: 12, move: 1, thin: 0.7 };
export type CelTur = 'para' | 'obv' | 'hacim';
/** dir: what the volume leans to, against the price; since: candles it has stood for */
export interface Celiski { dir: 1 | -1; since: number; start: number; price: number; list: Array<{ kind: CelTur; text: string }> }

/** The OBV and thin-volume readings at candle i. */
export function obvHacim(bars: Bar[], range: Array<number | null>, i: number) {
  const W = CELISKI.window, r = range[i], from = i - W;
  if (from < 20 || !r) return null;
  const move = (bars[i].close - bars[from].close) / r, side = Math.sign(move);
  if (Math.abs(move) < CELISKI.move) return { side, move, obv: false, thin: false, sum: 0, ratio: 1 };
  let sum = 0, vol = 0, before = 0;
  for (let k = from + 1; k <= i; k++) { sum += Math.sign(bars[k].close - bars[k - 1].close) * bars[k].volume; vol += bars[k].volume; }
  for (let k = from - 19; k <= from; k++) before += bars[k].volume;
  const ratio = before > 0 ? vol / W / (before / 20) : 1;
  return { side, move, obv: sum * side < 0, thin: ratio < CELISKI.thin, sum, ratio };
}

export function celiski(bars: Bar[]): Celiski | null {
  const n = bars.length - 1, range = atr(bars, 14), now = obvHacim(bars, range, n);
  if (!now) return null;
  const list: Celiski['list'] = [], money = paraAkisi(bars).last, up = now.side > 0;
  if (money && money.div !== 0) list.push({ kind: 'para', text: money.div > 0 ? `Para giriyor (net ${usd(money.net)}) ama fiyat düşüyor` : `Para çıkıyor (net ${usd(money.net)}) ama fiyat yükseliyor` });
  if (now.obv) list.push({ kind: 'obv', text: `OBV ${up ? 'düşüyor' : 'yükseliyor'} ama fiyat ${up ? 'yükseliyor' : 'düşüyor'}` });
  if (now.thin) list.push({ kind: 'hacim', text: `Fiyat ${up ? 'yükseliyor' : 'düşüyor'} ama hacim zayıf: normalin %${Math.round(now.ratio * 100)}'i` });
  if (!list.length) return null;
  let start = n;
  while (start > n - 40) { const b = obvHacim(bars, range, start - 1); if (!b || b.side !== now.side || !(b.obv || b.thin)) break; start--; }
  return { dir: up ? -1 : 1, since: n - start, start, price: (bars[n].close / bars[n - CELISKI.window].close - 1) * 100, list };
}

/** OBV, traded volume and money flow of the last 12 candles in words, whether or not they disagree with the price. */
export function celOku(bars: Bar[]): string[] | null {
  const W = CELISKI.window, n = bars.length - 1, from = n - W;
  if (from < 20) return null;
  let sum = 0, vol = 0, before = 0;
  for (let k = from + 1; k <= n; k++) { sum += Math.sign(bars[k].close - bars[k - 1].close) * bars[k].volume; vol += bars[k].volume; }
  for (let k = from - 19; k <= from; k++) before += bars[k].volume;
  const price = (bars[n].close / bars[from].close - 1) * 100, ratio = before > 0 ? (vol / W / (before / 20)) * 100 : 100, agrees = !sum || !price || Math.sign(sum) === Math.sign(price), money = paraAkisi(bars).last;
  return [
    `📈 Fiyat son ${W} mumda ${price >= 0 ? '+' : '−'}%${Math.abs(price).toFixed(1)}.`,
    `📦 OBV ${sum > 0 ? 'yükseliyor: hacim çıkan mumlarda' : sum < 0 ? 'düşüyor: hacim inen mumlarda' : 'yatay'}, ${agrees ? 'fiyatla uyumlu' : 'fiyatla ters'}.`,
    `📊 Hacim normalin %${Math.round(ratio)}'i: ${ratio < CELISKI.thin * 100 ? 'zayıf' : ratio > 130 ? 'güçlü' : 'olağan'}.`,
    ...(money ? [`💵 Alıcı eksi satıcı: ${usd(money.net)}, ${Math.abs(money.z) < 1 ? 'bu coin için olağan' : money.z > 0 ? 'olağandışı alım' : 'olağandışı satış'}.`] : []),
  ];
}
