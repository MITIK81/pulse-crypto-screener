// "Trend kanalı ve evresi" (18.12, user's request): a zigzag and a channel over the running trend, and whether that trend
// is just starting, going on or possibly ending, with the reasons. The trend is Trend Gücü's; every reason is a plain rule
// on closed candles. It describes, it does not foretell: measured 18.12.2026 (24 coins, 15m/1h/4h), the price went on the
// trend's way over the next 12 candles in 43-54 % of cases in every phase. Not advice.

import { latestDivergence } from './divalarm';
import { atr, TGF, trendPowerFilter, type Bar } from './indicators';
import { paraAkisi } from './para-akisi';
import { pivots } from './patterns';
import { fit } from './regchan';

export type Phase = 'start' | 'run' | 'end';
export const PHASE: Record<Phase, string> = { start: 'TREND BAŞLANGICI', run: 'TREND SÜRÜYOR', end: 'TREND SONU OLABİLİR' };
export interface Evre {
  dir: 1 | -1; phase: Phase;
  /** closed candles since the trend turned */
  age: number; reasons: string[];
  zigzag: Array<{ i: number; p: number; hi: boolean }>;
  /** straight channel from candle `from`; mid at the last candle, half: distance of its edges */
  channel: { from: number; slope: number; mid: number; half: number };
}

export function trendEvre(bars: Bar[], settings = TGF): Evre | null {
  const n = bars.length;
  if (n < 120) return null;
  const g = trendPowerFilter(bars, settings), turn = g.trendFlips.at(-1), range = atr(bars, 14)[n - 1];
  if (!turn || !range) return null;
  const dir = turn.dir, age = n - 1 - turn.i, close = bars.map((b) => b.close);
  // the channel runs from the candle the trend grew out of; the last 3 candles are left out so that a break can show
  const len = Math.min(250, Math.max(20, n - 3 - turn.startIndex)), f = fit(close.slice(0, n - 3), len);
  const channel = { from: n - 3 - len, slope: f.slope, mid: f.mid + 3 * f.slope, half: Math.max(2 * f.sd, range) };
  const zigzag = pivots(bars, 5).filter((p) => p.i >= channel.from - 40), last = (hi: boolean) => zigzag.filter((p) => p.hi === hi).slice(-2);

  const reasons: string[] = [], edge = channel.mid - dir * channel.half;
  if ((close[n - 1] - edge) * dir < 0) reasons.push(`kapanış kanalın ${dir > 0 ? 'altında' : 'üstünde'}`);
  const tips = last(dir > 0);
  if (tips.length === 2 && tips[0].i >= turn.startIndex && (tips[1].p - tips[0].p) * dir < 0) reasons.push(dir > 0 ? 'son tepe öncekinden alçak' : 'son dip öncekinden yüksek');
  const d = latestDivergence(bars);
  if (d && d.ago <= 12 && d.bull !== dir > 0) reasons.push(`RSI ${d.bull ? 'boğa' : 'ayı'} uyumsuzluğu`);
  const money = paraAkisi(bars).signals.at(-1);
  if (money && n - 1 - money.i <= 12 && money.dir !== dir) reasons.push(dir > 0 ? 'fiyat çıkarken para çıkıyor' : 'fiyat düşerken para giriyor');
  if (g.last.falling) reasons.push('trend gücü azalıyor');
  return { dir, age, reasons, zigzag, channel, phase: reasons.length >= 2 ? 'end' : age <= 10 ? 'start' : 'run' };
}

/** Tops and bottoms by turns: of two of a kind in a row only the further one stays. */
/** The trend lines of Trend Gücü + Filtre as one zigzag: each begins where the one before it ended. */
export function tgfZikzak(lines: Array<{ from: number; to: number; fromPrice: number; toPrice: number; dir: 1 | -1 }>): Array<{ i: number; p: number; hi: boolean }> {
  return lines.length ? [{ i: lines[0].from, p: lines[0].fromPrice, hi: lines[0].dir < 0 }, ...lines.map((l) => ({ i: l.to, p: l.toPrice, hi: l.dir > 0 }))] : [];
}

export function zikzak(points: Evre['zigzag']): Evre['zigzag'] {
  const out: Evre['zigzag'] = [];
  for (const q of points) {
    const last = out.at(-1);
    if (last?.hi !== q.hi) out.push(q);
    else if (q.hi ? q.p > last.p : q.p < last.p) out[out.length - 1] = q;
  }
  return out;
}

export const evreTitle = (e: Evre) => `${e.dir > 0 ? '▲' : '▼'} ${PHASE[e.phase]}`;
export const evreText = (e: Evre) => `${e.dir > 0 ? 'Yükseliş' : 'Düşüş'} trendi ${e.age} mumdur sürüyor. ${e.reasons.length ? `Zayıflama işareti: ${e.reasons.join(', ')}.` : 'Zayıflama işareti yok.'}`;
