// "Geri test" (18.12, user's request): the first pullback of a new trend. When Trend Gücü turns, the leg it grew from is
// known; once the price has given back 38 % of it the retest is under way, and the first close beyond the candle before it,
// the trend's way, completes it. A close past 79 % cancels it. One retest per trend, closed candles only.

import { atr, TGF, trendPowerFilter, type Bar } from './indicators';

export const GERI = { touch: 0.382, cancel: 0.786, maxAge: 80 };
export type Asama = 'bekleniyor' | 'yapılıyor' | 'tamam' | 'bozuldu';
export interface GeriTest {
  dir: 1 | -1; flip: number; stage: Asama;
  /** candle of the first touch and of the close that completed or cancelled it */
  touch: number | null; done: number | null;
  /** the leg: where it began and its furthest point before the pullback */
  start: number; extreme: number;
  /** the zone of the retest and the furthest point of the pullback */
  zone: [number, number]; depth: number;
}

export function geriTest(bars: Bar[], settings = TGF, g = trendPowerFilter(bars, settings)): GeriTest[] {
  return g.trendFlips.map((f, k) => {
    const last = Math.min(bars.length - 1, (g.trendFlips[k + 1]?.i ?? Infinity) - 1, f.i + GERI.maxAge), up = f.dir > 0;
    let extreme = f.startPrice, depth = 0, touch: number | null = null, done: number | null = null, stage: Asama = 'bekleniyor';
    for (let i = f.startIndex; i <= f.i; i++) extreme = up ? Math.max(extreme, bars[i].high) : Math.min(extreme, bars[i].low);
    const at = (part: number) => extreme - (extreme - f.startPrice) * part;
    for (let i = f.i + 1; i <= last && done === null; i++) {
      const b = bars[i], far = up ? b.low : b.high;
      if (touch === null) {
        if ((far - at(GERI.touch)) * f.dir <= 0) { touch = i; depth = far; stage = 'yapılıyor'; }
        else { extreme = up ? Math.max(extreme, b.high) : Math.min(extreme, b.low); continue; }
      }
      depth = up ? Math.min(depth, b.low) : Math.max(depth, b.high);
      if ((b.close - at(GERI.cancel)) * f.dir < 0) { done = i; stage = 'bozuldu'; }
      else if (i > touch && (up ? b.close > bars[i - 1].high : b.close < bars[i - 1].low)) { done = i; stage = 'tamam'; }
    }
    return { dir: f.dir, flip: f.i, stage, touch, done, start: f.startPrice, extreme, zone: [at(GERI.touch), at(GERI.cancel)], depth };
  });
}

/** What happened on exactly the last candle, for the alarm. */
export function geriOlay(bars: Bar[], settings = TGF): GeriTest | null {
  const q = geriTest(bars, settings).at(-1), n = bars.length - 1;
  return q && ((q.stage === 'yapılıyor' && q.touch === n) || (q.stage === 'tamam' && q.done === n)) ? q : null;
}

/** Stop beyond the pullback, as the measurement used it. */
export const geriStop = (q: GeriTest, bars: Bar[]) => q.depth - q.dir * 0.25 * (atr(bars, 14)[q.done ?? bars.length - 1] ?? 0);
/** 18.12.2026, 24 coins, closed retests: share that reached the old extreme before the stop, and the mean result after costs. */
const MEASURED: Record<string, [number, string]> = { '15m': [48, '+0,02R'], '1h': [38, '−0,24R'], '4h': [44, '−0,01R'] };
export const geriText = (q: GeriTest, bars: Bar[], tf: string) => (q.stage === 'tamam'
  ? `Yeni trendin ilk geri çekilmesi bitti. Bozulma: ${num(geriStop(q, bars))}, trend ucu: ${num(q.extreme)}.${MEASURED[tf] ? ` Ölçümde %${MEASURED[tf][0]}'i uca vardı, maliyet sonrası ortalama ${MEASURED[tf][1]}.` : ''}`
  : `Fiyat geri test bölgesine girdi (${num(q.zone[0])} – ${num(q.zone[1])}). Dönüş kapanışı bekleniyor.`);
const num = (v: number) => v.toLocaleString('tr-TR', { maximumSignificantDigits: 6 });
export const geriTitle = (q: GeriTest) => `↩ Geri test ${q.stage === 'tamam' ? 'tamam' : q.stage} ${q.dir > 0 ? '▲' : '▼'}`;
